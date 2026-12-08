// Golden Boot Cup — match state, ball/player physics, AI and restarts.
// Everything the match does lives here; rendering only reads this state.

import {
  PITCH, GOAL, GOAL_Y, MATCH_SECONDS, TEAM_HOME, TEAM_AWAY, TEAMS,
  PLAYER_NAMES, FORMATION, PLAYER_RADIUS, BALL_RADIUS, WALK_SPEED, SPRINT_SPEED,
  SPRINT_DRAIN, STAMINA_REGEN, BALL_FRICTION, BALL_BOUNCE, GRAVITY,
  PASS_SPEED, SHOT_SPEED, SHOT_CHARGE_MAX, KICKOFF_COUNTDOWN,
  GOAL_CELEBRATION, DIFFICULTY, makeRng,
} from './config.js';

export const PHASE = {
  MENU: 'menu', COUNTDOWN: 'countdown', PLAY: 'play',
  GOAL: 'goal', SHOOTOUT: 'shootout', FULLTIME: 'fulltime',
};

// The shootout: five rounds each, then sudden death. A kick's aim is one of
// three zones across the mouth (0 = left, 1 = centre, 2 = right, as the
// shooter sees it); the keeper dives at one zone too.
export const SHOOTOUT_ROUNDS = 5;
const SHOOTOUT_SPOTS = [3, 4, 1, 2, 0]; // who takes each kick, formation order

export function createMatch(seed = 7) {
  const rng = makeRng(seed);
  const players = [];
  for (let team = 0; team < 2; team++) {
    FORMATION.forEach(([role, fx, fy], i) => {
      const home = team === TEAM_HOME;
      const x = home ? PITCH.x + fx * PITCH.w : PITCH.x + (1 - fx) * PITCH.w;
      players.push({
        id: team * 5 + i, team, role, number: i + 1,
        name: PLAYER_NAMES[team][i],
        homeX: x, homeY: PITCH.y + fy * PITCH.h,
        x, y: PITCH.y + fy * PITCH.h, vx: 0, vy: 0, stamina: 100, sprinting: false,
        kickCooldown: 0, decideIn: 0, // countdown to the AI's next shoot/pass decision
        holdT: 0, // how long a goalkeeper has held the ball (he clears it, see goalkeeperAI)
      });
    });
  }
  return {
    seed, rng, players,
    ball: { x: PITCH.x + PITCH.w / 2, y: GOAL_Y, z: 0, vx: 0, vy: 0, vz: 0, lastTouch: TEAM_HOME },
    score: [0, 0],
    clock: MATCH_SECONDS,
    shootout: null, // built by startShootout when a match ends tied
    phase: PHASE.MENU,
    phaseTime: 0,
    kickoffTeam: TEAM_HOME,
    goalScorer: null,
    goalMessage: '',
    shake: 0,
    confetti: [],
    crowdExcite: 0,
    restartBanner: null, // {text, t} — the big "Corner / Goal kick / Throw-in" label, shown briefly
    events: [], // {kind, text, at} — the match log the HUD and selftest read
    crowd: buildCrowd(rng),
    winner: null,
    difficulty: 'pro', // menu pick: 'amateur' | 'pro' | 'legend' — scales the away AI
    // Match stats for the full-time screen: shots, passes and possession
    // seconds per team, plus goals and shots per player (for Man of the Match).
    stats: {
      shots: [0, 0], passes: [0, 0], poss: [0, 0],
      playerShots: {}, playerGoals: {},
    },
  };
}

// A fixed, deterministic crowd: coloured dots in the stands around the pitch.
function buildCrowd(rng) {
  const dots = [];
  const palette = ['#ff5a5a', '#ffd23f', '#4fc3f7', '#ffffff', '#ff9f43', '#7ee081', '#f78fb3'];
  for (let i = 0; i < 440; i++) {
    const side = Math.floor(rng() * 4);
    let x, y;
    if (side === 0) { x = 20 + rng() * (PITCH.x - 30); y = 30 + rng() * (PITCH.h + 60); }
    else if (side === 1) { x = PITCH.x + PITCH.w + 10 + rng() * 70; y = 30 + rng() * (PITCH.h + 60); }
    else if (side === 2) { x = 20 + rng() * 1240; y = 22 + rng() * 62; }
    else { x = 20 + rng() * 1240; y = PITCH.y + PITCH.h + 12 + rng() * 62; }
    dots.push({ x, y, c: palette[Math.floor(rng() * palette.length)], s: 2.0 + rng() * 2.2, ph: rng() * 6.28 });
  }
  return dots;
}

export function logEvent(match, kind, text) {
  match.events.push({ kind, text, at: Math.max(0, match.clock) });
  if (match.events.length > 24) match.events.shift();
}

export function resetPositions(match, kickoffTeam) {
  for (const p of match.players) {
    p.x = p.homeX; p.y = p.homeY; p.vx = 0; p.vy = 0; p.kickCooldown = 0;
  }
  match.ball.x = PITCH.x + PITCH.w / 2;
  match.ball.y = GOAL_Y;
  match.ball.z = 0; match.ball.vx = 0; match.ball.vy = 0; match.ball.vz = 0;
  match.ball.lastTouch = kickoffTeam;
  match.kickoffTeam = kickoffTeam;
}

export function startMatch(match) {
  match.score = [0, 0];
  match.clock = MATCH_SECONDS;
  match.shootout = null;
  match.winner = null;
  match.goalScorer = null;
  match.confetti = [];
  match.crowdExcite = 0;
  match.restartBanner = null;
  match.stats = {
    shots: [0, 0], passes: [0, 0], poss: [0, 0],
    playerShots: {}, playerGoals: {},
  };
  resetPositions(match, TEAM_HOME);
  match.phase = PHASE.COUNTDOWN;
  match.phaseTime = KICKOFF_COUNTDOWN;
  logEvent(match, 'kickoff', 'Kick-off! Saigon Stars get us underway.');
}

function attackDirection(team) { return team === TEAM_HOME ? 1 : -1; }
function ownGoalX(team) { return team === TEAM_HOME ? PITCH.x : PITCH.x + PITCH.w; }
function targetGoalX(team) { return team === TEAM_HOME ? PITCH.x + PITCH.w : PITCH.x; }

// Man of the Match: most goals, then most shots, then the first to do it.
export function manOfTheMatch(match) {
  let best = null; let bestGoals = -1; let bestShots = -1;
  for (const p of match.players) {
    const goals = match.stats.playerGoals[p.id] || 0;
    const shots = match.stats.playerShots[p.id] || 0;
    if (goals > bestGoals || (goals === bestGoals && shots > bestShots)) {
      best = p; bestGoals = goals; bestShots = shots;
    }
  }
  return bestGoals > 0 || bestShots > 0 ? best : null;
}

export function shootoutScored(match, team) {
  if (!match.shootout) return 0;
  return (team === TEAM_HOME ? match.shootout.home : match.shootout.away)
    .filter((k) => k === 'goal').length;
}

export function controlledPlayer(match) {
  // The outfield player of the home team nearest the ball is the one you drive.
  let best = null; let bestD = Infinity;
  for (const p of match.players) {
    if (p.team !== TEAM_HOME || p.role === 'GK') continue;
    const d = (p.x - match.ball.x) ** 2 + (p.y - match.ball.y) ** 2;
    if (d < bestD) { bestD = d; best = p; }
  }
  return best;
}

function nearestPlayer(match, x, y, team, excludeRole) {
  let best = null; let bestD = Infinity;
  for (const p of match.players) {
    if (team !== undefined && p.team !== team) continue;
    if (excludeRole && p.role === excludeRole) continue;
    const d = (p.x - x) ** 2 + (p.y - y) ** 2;
    if (d < bestD) { bestD = d; best = p; }
  }
  return best;
}

function ballOwner(match) {
  const b = match.ball;
  if (b.z > 26) return null; // a ball in the air cannot be trapped
  let best = null; let bestD = Infinity;
  for (const p of match.players) {
    if (p.kickCooldown > 0.15) continue; // a player who just kicked cannot instantly re-trap the ball
    const d = Math.hypot(p.x - b.x, p.y - b.y);
    if (d < bestD) { bestD = d; best = p; }
  }
  return bestD < PLAYER_RADIUS + BALL_RADIUS + 4 ? best : null;
}

function moveToward(p, tx, ty, speed, dt) {
  const dx = tx - p.x, dy = ty - p.y;
  const d = Math.hypot(dx, dy);
  if (d < 2) { p.vx *= 0.8; p.vy *= 0.8; return; }
  p.vx = (dx / d) * speed; p.vy = (dy / d) * speed;
}

// --- Kicks -----------------------------------------------------------------

// The teammate a pass from `from` would go to: best placed ahead of the
// ball, biased toward the attack. The HUD draws this as the pass hint, and
// passBall kicks toward it — one function, so the hint never lies.
export function bestPassTarget(match, from) {
  const b = match.ball;
  let best = null; let bestScore = -Infinity;
  const dir = attackDirection(from.team);
  for (const p of match.players) {
    if (p.team !== from.team || p === from) continue;
    const dx = p.x - b.x, dy = p.y - b.y;
    const dist = Math.hypot(dx, dy);
    if (dist < 30) continue;
    const ahead = (dx * dir) / Math.max(1, dist);
    const score = ahead * 2 - dist / 420 + (p.role === 'FW' ? 0.25 : 0);
    if (score > bestScore) { bestScore = score; best = p; }
  }
  return best;
}

export function passBall(match, from, through = false) {
  const b = match.ball;
  const best = bestPassTarget(match, from);
  if (!best) return false;
  match.stats.passes[from.team]++;
  const dir = attackDirection(from.team);
  const dx = best.x - b.x, dy = best.y - b.y;
  const d = Math.hypot(dx, dy);
  if (through) {
    // A through ball: played into the space ahead of the receiver, harder
    // and lofted, so a forward can run onto it behind the defence.
    const tx = best.x + dir * 130, ty = best.y + (best.y > GOAL_Y ? 40 : -40);
    const tdx = tx - b.x, tdy = ty - b.y;
    const td = Math.hypot(tdx, tdy);
    const speed = Math.min(740, 380 + td * 1.05);
    b.vx = (tdx / td) * speed; b.vy = (tdy / td) * speed;
    b.vz = 210; b.z = 2;
    moveToward(best, tx, ty, SPRINT_SPEED, 0);
    logEvent(match, 'pass', `${TEAMS[from.team].short} #${from.number} ${from.name} plays a through ball for #${best.number} ${best.name}.`);
  } else {
    const lead = Math.min(26, d * 0.12); // lead the receiver slightly
    const speed = Math.min(PASS_SPEED, 300 + d * 0.9);
    b.vx = (dx / d) * speed; b.vy = (dy / d) * speed;
    b.vz = 90; b.z = 2;
    // Nudge the receiver toward the pass so it lands at their feet.
    moveToward(best, b.x + (dx / d) * lead, b.y + (dy / d) * lead, WALK_SPEED, 0);
    logEvent(match, 'pass', `${TEAMS[from.team].short} #${from.number} ${from.name} passes to #${best.number} ${best.name}.`);
  }
  b.lastTouch = from.team;
  from.kickCooldown = 0.35;
  return true;
}

export function shootBall(match, from, charge) {
  const b = match.ball;
  const gx = targetGoalX(from.team);
  match.stats.shots[from.team]++;
  match.stats.playerShots[from.id] = (match.stats.playerShots[from.id] || 0) + 1;
  const power = 0.55 + 0.45 * Math.min(1, charge / SHOT_CHARGE_MAX);
  // Aim at the far corner from the shooter, with a little spread.
  const aimY = GOAL_Y + (from.y > GOAL_Y ? -1 : 1) * GOAL.halfWidth * 0.62;
  const dx = gx - b.x, dy = aimY - b.y;
  const d = Math.hypot(dx, dy);
  const speed = SHOT_SPEED * power;
  b.vx = (dx / d) * speed; b.vy = (dy / d) * speed;
  b.vz = 140 + 220 * power; // a hard shot rises off the grass, but stays under the bar
  b.z = 2;
  b.lastTouch = from.team;
  from.kickCooldown = 0.5;
  match.shake = 5 + 7 * power;
  logEvent(match, 'shot', `${TEAMS[from.team].short} #${from.number} ${from.name} shoots!`);
  return true;
}

// --- AI --------------------------------------------------------------------

function goalkeeperAI(match, gk, dt, owner) {
  const b = match.ball;
  const gx = ownGoalX(gk.team);
  const dir = gk.team === TEAM_HOME ? 1 : -1;
  // A keeper who traps the ball must distribute it: hold it for a beat,
  // then punt it long upfield. Without this the keeper used to stand on
  // the ball forever while the user (the designated presser) was elsewhere.
  if (owner === gk) {
    gk.holdT = (gk.holdT || 0) + dt;
    if (gk.holdT > 0.7) {
      gk.holdT = 0;
      passBall(match, gk, true);
      return;
    }
    gk.vx *= 0.8; gk.vy *= 0.8;
    return;
  }
  gk.holdT = 0;
  // On higher difficulties the away keeper reads shots sooner and dives
  // further; the home keeper always plays at Pro level.
  const diff = gk.team === TEAM_AWAY ? DIFFICULTY[match.difficulty] : DIFFICULTY.pro;
  // Stay on the line between the ball and the centre of the goal, ready to dive.
  const t = Math.min(1, Math.max(0, (b.x - gx) / (PITCH.w * 0.55)));
  const guardX = gx + dir * (14 + 26 * (1 - t));
  const guardY = GOAL_Y + (b.y - GOAL_Y) * 0.32;
  const ballSpeed = Math.hypot(b.vx, b.vy);
  if (ballSpeed > diff.gkReact && Math.abs(b.x - gx) < diff.gkRange && b.z < 60) {
    // The shot is coming in — dive at where it will cross the line.
    const timeToLine = Math.abs((gx - b.x) / (b.vx || 1));
    const crossY = b.y + b.vy * timeToLine;
    moveToward(gk, gx + dir * 10, Math.max(GOAL_Y - 70, Math.min(GOAL_Y + 70, crossY)), SPRINT_SPEED, dt);
  } else {
    moveToward(gk, guardX, guardY, WALK_SPEED * 0.9, dt);
  }
}

function outfieldAI(match, p, dt, owner) {
  const b = match.ball;
  const teamHasBall = owner && owner.team === p.team;
  const dir = attackDirection(p.team);
  // The away side's press and marking scale with the menu difficulty; the
  // home side (your teammates) always plays at Pro level.
  const diff = p.team === TEAM_AWAY ? DIFFICULTY[match.difficulty] : DIFFICULTY.pro;
  if (teamHasBall && owner === p) {
    // With the ball: dribble upfield, away from the nearest presser.
    const presser = nearestPlayer(match, p.x, p.y, 1 - p.team);
    let tx = p.x + dir * 90;
    let ty = p.y;
    if (presser && Math.hypot(presser.x - p.x, presser.y - p.y) < 90) {
      ty += (p.y > presser.y ? 1 : -1) * 70;
    }
    moveToward(p, tx, Math.max(PITCH.y + 30, Math.min(PITCH.y + PITCH.h - 30, ty)), WALK_SPEED * 0.92, dt);
    // AI shoots when close, passes when pressed. The shoot decision is
    // re-rolled twice a second, so a lower aiShoot (Amateur) really means
    // the AI passes up chances instead of striking at once.
    const distToGoal = Math.abs(targetGoalX(p.team) - b.x);
    if (distToGoal < 300 && Math.abs(b.y - GOAL_Y) < 130 && p.kickCooldown <= 0) {
      p.decideIn -= dt;
      if (p.decideIn <= 0) {
        p.decideIn = 0.5;
        if (match.rng() < diff.aiShoot) shootBall(match, p, 0.6 + match.rng() * 0.4);
      }
    } else if (presser && Math.hypot(presser.x - p.x, presser.y - p.y) < 55 && p.kickCooldown <= 0) {
      // On Legend the away side sometimes slips a through ball behind the defence.
      const through = p.team === TEAM_AWAY && match.difficulty === 'legend' && match.rng() < 0.3;
      passBall(match, p, through);
    }
  } else if (teamHasBall) {
    // Off the ball: run into space ahead of the carrier to receive a pass.
    const lane = p.role === 'FW' ? 0.72 : 0.45;
    const tx = PITCH.x + (p.team === TEAM_HOME ? lane : 1 - lane) * PITCH.w;
    const ty = p.homeY + (b.y - GOAL_Y) * 0.25;
    moveToward(p, tx, ty, WALK_SPEED * 0.8, dt);
  } else {
    // Defending: the nearest player presses the carrier, the rest mark and cover.
    const presser = nearestPlayer(match, b.x, b.y, p.team, 'GK');
    if (presser === p) {
      moveToward(p, b.x, b.y, SPRINT_SPEED * 0.92 * diff.press, dt);
    } else {
      // Drop goal-side of your home spot and shadow the ball.
      const gx = ownGoalX(p.team);
      const coverX = p.homeX + (gx - p.homeX) * 0.25 + (b.x - (PITCH.x + PITCH.w / 2)) * 0.12;
      moveToward(p, coverX, p.homeY + (b.y - GOAL_Y) * 0.2, WALK_SPEED * 0.85 * diff.mark, dt);
    }
  }
}

// --- Restarts, goals, clock -----------------------------------------------

function awardGoal(match, scoringTeam) {
  match.score[scoringTeam]++;
  match.goalScorer = scoringTeam;
  // Credit the goal to the scorer's nearest player — usually the shooter —
  // so the banner, the log and Man of the Match all name the same hero.
  const scorer = nearestPlayer(match, match.ball.x, match.ball.y, scoringTeam);
  if (scorer) {
    match.stats.playerGoals[scorer.id] = (match.stats.playerGoals[scorer.id] || 0) + 1;
    match.goalMessage = `#${scorer.number} ${scorer.name} scores for ${TEAMS[scoringTeam].name}!`;
  } else {
    match.goalMessage = `${TEAMS[scoringTeam].name} SCORE!`;
  }
  match.phase = PHASE.GOAL;
  match.phaseTime = GOAL_CELEBRATION;
  match.crowdExcite = 1;
  match.shake = 10;
  spawnConfetti(match);
  logEvent(match, 'goal', `${match.goalMessage} ${match.score[0]}-${match.score[1]}.`);
}

function spawnConfetti(match) {
  const rng = match.rng;
  match.confetti = [];
  const colors = ['#ffd23f', '#d92626', '#1d5fd6', '#ffffff', '#7ee081', '#ff9f43'];
  for (let i = 0; i < 160; i++) {
    match.confetti.push({
      x: 200 + rng() * 880, y: -20 - rng() * 200,
      vx: (rng() - 0.5) * 60, vy: 60 + rng() * 140,
      c: colors[Math.floor(rng() * colors.length)],
      s: 5 + rng() * 7, rot: rng() * 6.28, vr: (rng() - 0.5) * 6,
    });
  }
}

function restartAfterOut(match, kind, team) {
  // kind: 'throw' | 'corner' | 'goalkick'. `team` takes the restart.
  const b = match.ball;
  const dir = attackDirection(team);
  if (kind === 'corner') {
    b.x = team === TEAM_HOME ? PITCH.x + PITCH.w - 24 : PITCH.x + 24;
    b.y = team === TEAM_HOME
      ? (b.y < GOAL_Y ? PITCH.y + 18 : PITCH.y + PITCH.h - 18)
      : (b.y < GOAL_Y ? PITCH.y + 18 : PITCH.y + PITCH.h - 18);
  } else if (kind === 'goalkick') {
    b.x = ownGoalX(team) + dir * 120;
    b.y = GOAL_Y + (b.y < GOAL_Y ? -60 : 60);
  } else {
    b.x = Math.max(PITCH.x + 20, Math.min(PITCH.x + PITCH.w - 20, b.x));
    b.y = b.y < GOAL_Y ? PITCH.y + 16 : PITCH.y + PITCH.h - 16;
  }
  b.z = 0; b.vx = 0; b.vy = 0; b.vz = 0;
  b.lastTouch = team;
  // Set the taker beside the ball, everyone else back to shape.
  const taker = nearestPlayer(match, b.x, b.y, team, 'GK');
  if (taker) { taker.x = b.x - dir * 26; taker.y = b.y; taker.vx = 0; taker.vy = 0; }
  for (const p of match.players) {
    if (p === taker) continue;
    p.x = p.homeX; p.y = p.homeY; p.vx = 0; p.vy = 0;
  }
  const label = kind === 'corner' ? 'Corner' : kind === 'goalkick' ? 'Goal kick' : 'Throw-in';
  logEvent(match, 'restart', `${label} to ${TEAMS[team].name}.`);
  match.restartBanner = { text: `${label} — ${TEAMS[team].name}`, t: 1.6 };
}

function checkBallOut(match) {
  const b = match.ball;
  const leftGoal = PITCH.x, rightGoal = PITCH.x + PITCH.w;
  const inMouth = Math.abs(b.y - GOAL_Y) < GOAL.halfWidth;
  // The ball crosses a goal line inside the mouth: a goal when it is low
  // enough to be under the bar, a goal kick when it flies over it. The
  // height is judged at the crossing frame — a high ball used to drop
  // below the bar behind the line and count as a phantom goal.
  if (inMouth) {
    if (b.x < leftGoal - 4) {
      if (b.z < 130) { awardGoal(match, TEAM_AWAY); return true; }
      restartAfterOut(match, 'goalkick', TEAM_HOME);
      return true;
    }
    if (b.x > rightGoal + 4) {
      if (b.z < 130) { awardGoal(match, TEAM_HOME); return true; }
      restartAfterOut(match, 'goalkick', TEAM_AWAY);
      return true;
    }
  }
  // Out of play behind a goal line, outside the mouth: a corner when the
  // defending team touched it last, else a goal kick to the defending team.
  // Any crossing of the line counts at once — the old code waited until the
  // ball had travelled the net depth past the line, so a slow ball could
  // come to rest behind the line and stay in play there.
  if (b.x < leftGoal || b.x > rightGoal) {
    if (!inMouth) {
      const crossedLeft = b.x < leftGoal;
      const last = b.lastTouch;
      // The team that did NOT touch it last takes the restart.
      if ((crossedLeft && last === TEAM_HOME) || (!crossedLeft && last === TEAM_AWAY)) {
        restartAfterOut(match, 'corner', crossedLeft ? TEAM_AWAY : TEAM_HOME);
      } else {
        restartAfterOut(match, 'goalkick', crossedLeft ? TEAM_HOME : TEAM_AWAY);
      }
      return true;
    }
  }
  if (b.y < PITCH.y - 4 || b.y > PITCH.y + PITCH.h + 4) {
    restartAfterOut(match, 'throw', 1 - b.lastTouch);
    return true;
  }
  return false;
}

function endMatch(match) {
  match.phase = PHASE.FULLTIME;
  if (match.score[0] !== match.score[1]) {
    match.phaseTime = 0;
    match.winner = match.score[0] > match.score[1] ? TEAM_HOME : TEAM_AWAY;
    spawnConfetti(match);
    logEvent(match, 'fulltime', `Full time! ${TEAMS[match.winner].name} win ${match.score[0]}-${match.score[1]}.`);
  } else {
    // Tied: show the full-time screen for 3 seconds first — the shootout
    // below waits for phaseTime to run out (v2 restarted Golden Goal on
    // the very next frame, so the tied screen was never seen).
    match.phaseTime = 3;
    match.winner = null;
    logEvent(match, 'fulltime', `Full time, ${match.score[0]}-${match.score[1]} — a penalty shootout decides the Cup!`);
  }
}

// --- Penalty shootout -------------------------------------------------------

function shootoutKicker(match) {
  const s = match.shootout;
  const kicks = s.turn === TEAM_HOME ? s.home.length : s.away.length;
  return match.players[s.turn * 5 + SHOOTOUT_SPOTS[kicks % SHOOTOUT_SPOTS.length]];
}

function shootoutKeeper(match) {
  return match.players[(1 - match.shootout.turn) * 5 + 0];
}

function setupShootoutKick(match) {
  const s = match.shootout;
  const kicker = shootoutKicker(match);
  const keeper = shootoutKeeper(match);
  const dir = attackDirection(s.turn);
  const gx = targetGoalX(s.turn);
  // Everyone back to the halfway line, then the two actors take their marks.
  resetPositions(match, s.turn);
  for (const p of match.players) {
    if (p === kicker || p === keeper) continue;
    // The rest wait in two lines at halfway, clear of the tally rows.
    const idx = match.players.indexOf(p);
    p.x = PITCH.x + PITCH.w / 2 + (p.team === TEAM_HOME ? -130 : 130);
    p.y = GOAL_Y - 170 + idx * 45;
    p.vx = 0; p.vy = 0;
  }
  const spotX = gx - dir * 118; // the penalty spot, 118px out from the goal
  kicker.x = spotX - dir * 26; kicker.y = GOAL_Y; kicker.vx = 0; kicker.vy = 0;
  keeper.x = gx + (s.turn === TEAM_HOME ? 6 : -6); keeper.y = GOAL_Y;
  keeper.vx = 0; keeper.vy = 0;
  const b = match.ball;
  b.x = spotX; b.y = GOAL_Y; b.z = 0; b.vx = 0; b.vy = 0; b.vz = 0;
  b.lastTouch = s.turn;
  s.kicker = kicker; s.keeper = keeper;
  s.stage = 'aim';
  s.stageTime = s.turn === TEAM_HOME ? 30 : 0.9; // your kick waits for you; the AI strikes in under a second
  s.aim = 1; s.dive = 1; s.result = null; s.aimCooldown = 0;
  s.message = s.turn === TEAM_HOME
    ? `${kicker.name} to shoot — aim with ← →, strike with Space`
    : `${TEAMS[s.turn].name} to shoot — ${kicker.name} steps up`;
}

export function startShootout(match) {
  match.shootout = {
    round: 1, home: [], away: [], turn: TEAM_HOME,
    stage: 'aim', stageTime: 0, aim: 1, dive: 1, result: null,
    kicker: null, keeper: null, aimCooldown: 0, message: '',
  };
  match.phase = PHASE.SHOOTOUT;
  match.phaseTime = 0;
  match.crowdExcite = 1;
  logEvent(match, 'shootout', 'Penalty shootout! Five kicks each, then sudden death.');
  setupShootoutKick(match);
}

// The keeper guesses the shooter's zone: a higher difficulty guesses right
// more often (the home keeper always dives at Pro level).
function pickDive(match, aim, keeperTeam) {
  const p = keeperTeam === TEAM_AWAY
    ? (match.difficulty === 'amateur' ? 0.25 : match.difficulty === 'legend' ? 0.55 : 0.4)
    : 0.4;
  if (match.rng() < p) return aim;
  const others = [0, 1, 2].filter((z) => z !== aim);
  return others[Math.floor(match.rng() * others.length)];
}

function takeShootoutKick(match) {
  const s = match.shootout;
  const kicker = s.kicker;
  const keeper = s.keeper;
  const aim = s.turn === TEAM_HOME ? s.aim : Math.floor(match.rng() * 3);
  const dive = pickDive(match, aim, 1 - s.turn);
  s.aim = aim; s.dive = dive;
  // The keeper dives visibly toward the zone he picked.
  const gx = targetGoalX(s.turn);
  const dir = attackDirection(s.turn);
  keeper.x = gx + dir * 8;
  keeper.y = GOAL_Y + (dive - 1) * 52;
  const b = match.ball;
  let outcome;
  if (match.rng() < 0.07) {
    outcome = 'miss'; // skied over the bar
    b.x = gx + dir * 16; b.y = GOAL_Y + (aim - 1) * 44; b.z = 150;
  } else if (dive === aim && match.rng() < 0.8) {
    outcome = 'saved'; // read it and got there
    b.x = keeper.x - dir * 10; b.y = keeper.y; b.z = 4;
  } else {
    outcome = 'goal'; // in off the post, or the wrong way entirely
    b.x = gx + dir * 16; b.y = GOAL_Y + (aim - 1) * 44; b.z = 2;
  }
  s.result = outcome;
  if (s.turn === TEAM_HOME) s.home.push(outcome); else s.away.push(outcome);
  s.stage = 'result';
  s.stageTime = 1.6;
  const label = `${TEAMS[s.turn].short} #${kicker.number} ${kicker.name}`;
  if (outcome === 'goal') {
    match.crowdExcite = 1;
    logEvent(match, 'goal', `${label} scores in the shootout!`);
    s.message = `GOAL! ${kicker.name} scores!`;
  } else if (outcome === 'saved') {
    logEvent(match, 'save', `${label} is denied — the keeper saves!`);
    s.message = `SAVED! ${keeper.name} reads it!`;
  } else {
    logEvent(match, 'miss', `${label} blazes it over the bar!`);
    s.message = `MISS! ${kicker.name} skies it over!`;
  }
}

function shootoutDecided(match) {
  const s = match.shootout;
  const h = shootoutScored(match, TEAM_HOME);
  const a = shootoutScored(match, TEAM_AWAY);
  const hk = s.home.length, ak = s.away.length;
  if (hk <= SHOOTOUT_ROUNDS && ak <= SHOOTOUT_ROUNDS) {
    // Still in the first five rounds: decided when the trailer cannot
    // catch up with the kicks they have left.
    if (h > a + (SHOOTOUT_ROUNDS - ak)) return TEAM_HOME;
    if (a > h + (SHOOTOUT_ROUNDS - hk)) return TEAM_AWAY;
    if (hk === SHOOTOUT_ROUNDS && ak === SHOOTOUT_ROUNDS) return h === a ? null : (h > a ? TEAM_HOME : TEAM_AWAY);
    return null;
  }
  // Sudden death: decided as soon as a pair of kicks leaves a leader.
  if (hk === ak && h !== a) return h > a ? TEAM_HOME : TEAM_AWAY;
  return null;
}

function advanceShootout(match) {
  const s = match.shootout;
  const decided = shootoutDecided(match);
  if (decided !== null) {
    const h = shootoutScored(match, TEAM_HOME);
    const a = shootoutScored(match, TEAM_AWAY);
    match.winner = decided;
    match.phase = PHASE.FULLTIME;
    match.phaseTime = 0;
    spawnConfetti(match);
    match.crowdExcite = 1;
    logEvent(match, 'fulltime', `${TEAMS[decided].name} win the shootout ${h}-${a} and lift the Cup!`);
    return;
  }
  // Next kick: the other team shoots; a new round starts on Saigon's kick.
  s.turn = 1 - s.turn;
  if (s.turn === TEAM_HOME) s.round++;
  setupShootoutKick(match);
}

function updateShootout(match, input, dt) {
  const s = match.shootout;
  if (!s) return;
  s.stageTime = Math.max(0, s.stageTime - dt);
  s.aimCooldown = Math.max(0, s.aimCooldown - dt);
  match.crowdExcite = Math.max(0.6, match.crowdExcite - dt * 0.1);
  if (s.stage === 'aim') {
    if (s.turn === TEAM_HOME) {
      // Aim with the arrow keys; strike with Space or Shift. If the player
      // walks away, the kick is taken for them when the timer runs out —
      // the shootout used to wait here forever.
      if (s.aimCooldown <= 0) {
        if (input.left && s.aim > 0) { s.aim--; s.aimCooldown = 0.18; }
        else if (input.right && s.aim < 2) { s.aim++; s.aimCooldown = 0.18; }
      }
      if (input.shootReleased || input.passPressed) takeShootoutKick(match);
      else if (s.stageTime <= 0) takeShootoutKick(match);
    } else if (s.stageTime <= 0) {
      takeShootoutKick(match);
    }
  } else if (s.stage === 'result') {
    if (s.stageTime <= 0) advanceShootout(match);
  }
}

// --- Main update ------------------------------------------------------------

export function updateMatch(match, input, dt) {
  match.phaseTime = Math.max(0, match.phaseTime - dt);
  match.shake = Math.max(0, match.shake - dt * 22);
  match.crowdExcite = Math.max(0, match.crowdExcite - dt * 0.25);
  // Confetti and the restart banner keep falling/fading in every phase:
  // they used to freeze mid-air as soon as play resumed after a goal.
  updateConfetti(match, dt);
  if (match.restartBanner) {
    match.restartBanner.t -= dt;
    if (match.restartBanner.t <= 0) match.restartBanner = null;
  }

  if (match.phase === PHASE.COUNTDOWN) {
    if (match.phaseTime <= 0) { match.phase = PHASE.PLAY; logEvent(match, 'play', 'We are underway!'); }
    return;
  }
  if (match.phase === PHASE.GOAL) {
    if (match.phaseTime <= 0) {
      resetPositions(match, 1 - match.goalScorer);
      match.phase = PHASE.COUNTDOWN;
      match.phaseTime = 1.2;
    }
    return;
  }
  if (match.phase === PHASE.FULLTIME) {
    // A tied full-time match goes to a penalty shootout once its screen
    // has had its 3 seconds, instead of ending.
    if (match.winner === null && match.phaseTime <= 0) startShootout(match);
    return;
  }
  if (match.phase === PHASE.SHOOTOUT) {
    updateShootout(match, input, dt);
    return;
  }
  if (match.phase !== PHASE.PLAY) return;

  // Clock runs only while the ball is in play.
  match.clock -= dt;
  if (match.clock <= 0) { match.clock = 0; endMatch(match); return; }

  const owner = ballOwner(match);
  if (owner) match.stats.poss[owner.team] += dt;
  const ctrl = controlledPlayer(match);

  // --- The player you drive -------------------------------------------------
  if (ctrl) {
    const mx = (input.right ? 1 : 0) - (input.left ? 1 : 0);
    const my = (input.down ? 1 : 0) - (input.up ? 1 : 0);
    const wantSprint = input.sprint && ctrl.stamina > 1 && (mx !== 0 || my !== 0);
    const speed = wantSprint ? SPRINT_SPEED : WALK_SPEED;
    if (mx !== 0 || my !== 0) {
      const len = Math.hypot(mx, my);
      ctrl.vx = (mx / len) * speed;
      ctrl.vy = (my / len) * speed;
    } else { ctrl.vx *= 0.75; ctrl.vy *= 0.75; }
    ctrl.sprinting = wantSprint;
    if (wantSprint) ctrl.stamina = Math.max(0, ctrl.stamina - SPRINT_DRAIN * dt);
    else ctrl.stamina = Math.min(100, ctrl.stamina + STAMINA_REGEN * dt);
    if (owner === ctrl && ctrl.kickCooldown <= 0) {
      // Hold C (sprint) while passing to slip a through ball instead.
      if (input.passPressed) passBall(match, ctrl, input.sprint);
      else if (input.shootReleased) shootBall(match, ctrl, input.shootCharge);
    }
  }

  // --- Everyone else --------------------------------------------------------
  for (const p of match.players) {
    if (p === ctrl) continue;
    if (p.role === 'GK') goalkeeperAI(match, p, dt, owner);
    else outfieldAI(match, p, dt, owner);
    p.stamina = Math.min(100, p.stamina + STAMINA_REGEN * 0.6 * dt);
  }

  // --- Move players, keep them on the pitch --------------------------------
  for (const p of match.players) {
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.x = Math.max(PITCH.x - 24, Math.min(PITCH.x + PITCH.w + 24, p.x));
    p.y = Math.max(PITCH.y - 24, Math.min(PITCH.y + PITCH.h + 24, p.y));
    p.kickCooldown = Math.max(0, p.kickCooldown - dt);
  }

  // --- Ball: dribble, friction, height, walls ------------------------------
  const b = match.ball;
  // Who has the ball NOW, after this frame's kicks: the `owner` above was
  // read before anyone kicked, and a player who just passed or shot is on
  // a kick cooldown, so they cannot re-trap it. Using the stale owner here
  // used to glue every live pass and shot back to the kicker's feet — the
  // ball never flew, shots never reached the goal, and the keeper's
  // distribution never left his feet either.
  const carrier = ballOwner(match);
  if (carrier && b.z <= 26) {
    // The ball sticks to its owner's feet and follows them.
    const dir = Math.hypot(carrier.vx, carrier.vy);
    const ox = dir > 10 ? (carrier.vx / dir) * 24 : 20;
    const oy = dir > 10 ? (carrier.vy / dir) * 24 : 0;
    b.x = carrier.x + ox; b.y = carrier.y + oy; b.z = 0;
    b.vx = carrier.vx * 0.9; b.vy = carrier.vy * 0.9; b.vz = 0;
  } else {
    b.x += b.vx * dt;
    b.y += b.vy * dt;
    b.z += b.vz * dt;
    if (b.z > 0) b.vz -= GRAVITY * dt;
    if (b.z <= 0) { b.z = 0; if (b.vz < -80) b.vz = -b.vz * BALL_BOUNCE; else b.vz = 0; }
    const fr = Math.max(0, 1 - BALL_FRICTION * dt * (b.z > 0 ? 0.15 : 1));
    b.vx *= fr; b.vy *= fr;
    if (Math.abs(b.vx) < 4) b.vx = 0;
    if (Math.abs(b.vy) < 4) b.vy = 0;
  }

  // Ball against the touchlines is handled by checkBallOut; the goal frame
  // blocks a low ball that hits the post area outside the mouth.
  if (b.z < 130) {
    const nearLeft = Math.abs(b.x - PITCH.x) < BALL_RADIUS;
    const nearRight = Math.abs(b.x - (PITCH.x + PITCH.w)) < BALL_RADIUS;
    if ((nearLeft || nearRight) && Math.abs(b.y - GOAL_Y) > GOAL.halfWidth && Math.abs(b.y - GOAL_Y) < GOAL.halfWidth + 14) {
      b.vx = -b.vx * 0.6; // off the post
      b.x = nearLeft ? PITCH.x + BALL_RADIUS : PITCH.x + PITCH.w - BALL_RADIUS;
      logEvent(match, 'post', 'Off the woodwork!');
    }
  }

  checkBallOut(match);
}

function updateConfetti(match, dt) {
  for (const c of match.confetti) {
    c.y += c.vy * dt; c.x += c.vx * dt + Math.sin(c.y * 0.05) * 18 * dt;
    c.rot += c.vr * dt;
  }
  match.confetti = match.confetti.filter((c) => c.y < 860);
}

export function formatClock(match) {
  const t = Math.max(0, Math.ceil(match.clock));
  const m = Math.floor(t / 60);
  const s = t % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}
