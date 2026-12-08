// Golden Boot Cup — match state, ball/player physics, AI and restarts.
// Everything the match does lives here; rendering only reads this state.

import {
  PITCH, GOAL, GOAL_Y, MATCH_SECONDS, TEAM_HOME, TEAM_AWAY, TEAMS,
  FORMATION, PLAYER_RADIUS, BALL_RADIUS, WALK_SPEED, SPRINT_SPEED,
  SPRINT_DRAIN, STAMINA_REGEN, BALL_FRICTION, BALL_BOUNCE, GRAVITY,
  PASS_SPEED, SHOT_SPEED, SHOT_CHARGE_MAX, KICKOFF_COUNTDOWN,
  GOAL_CELEBRATION, DIFFICULTY, makeRng,
} from './config.js';

export const PHASE = {
  MENU: 'menu', COUNTDOWN: 'countdown', PLAY: 'play',
  GOAL: 'goal', FULLTIME: 'fulltime',
};

export function createMatch(seed = 7) {
  const rng = makeRng(seed);
  const players = [];
  for (let team = 0; team < 2; team++) {
    FORMATION.forEach(([role, fx, fy], i) => {
      const home = team === TEAM_HOME;
      const x = home ? PITCH.x + fx * PITCH.w : PITCH.x + (1 - fx) * PITCH.w;
      players.push({
        id: team * 5 + i, team, role, number: i + 1,
        homeX: x, homeY: PITCH.y + fy * PITCH.h,
        x, y: PITCH.y + fy * PITCH.h, vx: 0, vy: 0, stamina: 100, sprinting: false,
        kickCooldown: 0, decideIn: 0, // countdown to the AI's next shoot/pass decision
      });
    });
  }
  return {
    seed, rng, players,
    ball: { x: PITCH.x + PITCH.w / 2, y: GOAL_Y, z: 0, vx: 0, vy: 0, vz: 0, lastTouch: TEAM_HOME },
    score: [0, 0],
    clock: MATCH_SECONDS,
    goldenGoal: false,
    phase: PHASE.MENU,
    phaseTime: 0,
    kickoffTeam: TEAM_HOME,
    goalScorer: null,
    goalMessage: '',
    shake: 0,
    confetti: [],
    crowdExcite: 0,
    events: [], // {kind, text, at} — the match log the HUD and selftest read
    crowd: buildCrowd(rng),
    winner: null,
    difficulty: 'pro', // menu pick: 'amateur' | 'pro' | 'legend' — scales the away AI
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
  match.goldenGoal = false;
  match.winner = null;
  match.goalScorer = null;
  match.confetti = [];
  match.crowdExcite = 0;
  resetPositions(match, TEAM_HOME);
  match.phase = PHASE.COUNTDOWN;
  match.phaseTime = KICKOFF_COUNTDOWN;
  logEvent(match, 'kickoff', 'Kick-off! Saigon Stars get us underway.');
}

function attackDirection(team) { return team === TEAM_HOME ? 1 : -1; }
function ownGoalX(team) { return team === TEAM_HOME ? PITCH.x : PITCH.x + PITCH.w; }
function targetGoalX(team) { return team === TEAM_HOME ? PITCH.x + PITCH.w : PITCH.x; }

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

export function passBall(match, from) {
  const b = match.ball;
  const best = bestPassTarget(match, from);
  if (!best) return false;
  const dx = best.x - b.x, dy = best.y - b.y;
  const d = Math.hypot(dx, dy);
  const lead = Math.min(26, d * 0.12); // lead the receiver slightly
  const speed = Math.min(PASS_SPEED, 300 + d * 0.9);
  b.vx = (dx / d) * speed; b.vy = (dy / d) * speed;
  b.vz = 90; b.z = 2;
  b.lastTouch = from.team;
  from.kickCooldown = 0.35;
  // Nudge the receiver toward the pass so it lands at their feet.
  moveToward(best, b.x + (dx / d) * lead, b.y + (dy / d) * lead, WALK_SPEED, 0);
  logEvent(match, 'pass', `${TEAMS[from.team].short} #${from.number} passes to #${best.number}.`);
  return true;
}

export function shootBall(match, from, charge) {
  const b = match.ball;
  const gx = targetGoalX(from.team);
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
  logEvent(match, 'shot', `${TEAMS[from.team].short} #${from.number} shoots!`);
  return true;
}

// --- AI --------------------------------------------------------------------

function goalkeeperAI(match, gk, dt) {
  const b = match.ball;
  const gx = ownGoalX(gk.team);
  const dir = gk.team === TEAM_HOME ? 1 : -1;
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
      passBall(match, p);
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
  match.goalMessage = `${TEAMS[scoringTeam].name} SCORE!`;
  match.phase = PHASE.GOAL;
  match.phaseTime = GOAL_CELEBRATION;
  match.crowdExcite = 1;
  match.shake = 10;
  spawnConfetti(match);
  logEvent(match, 'goal', `${TEAMS[scoringTeam].name} score — ${match.score[0]}-${match.score[1]}.`);
  if (match.goldenGoal) {
    match.winner = scoringTeam;
    match.phase = PHASE.FULLTIME;
    match.phaseTime = 0;
    logEvent(match, 'fulltime', `Golden Goal! ${TEAMS[scoringTeam].name} win the Cup!`);
  }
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
}

function checkBallOut(match) {
  const b = match.ball;
  const leftGoal = PITCH.x, rightGoal = PITCH.x + PITCH.w;
  const inMouth = Math.abs(b.y - GOAL_Y) < GOAL.halfWidth;
  // A goal: the ball crosses the line inside the mouth, low enough to be under the bar.
  if (b.z < 130) {
    if (b.x < leftGoal - 4 && inMouth) { awardGoal(match, TEAM_AWAY); return true; }
    if (b.x > rightGoal + 4 && inMouth) { awardGoal(match, TEAM_HOME); return true; }
  }
  // Out of play: behind the goal line, or over a touchline.
  if (b.x < leftGoal - GOAL.depth - 6 || b.x > rightGoal + GOAL.depth + 6) {
    if (!inMouth) {
      const crossedLeft = b.x < leftGoal;
      const last = b.lastTouch;
      // The team that did NOT touch it last takes the restart.
      if ((crossedLeft && last === TEAM_HOME) || (!crossedLeft && last === TEAM_AWAY)) {
        restartAfterOut(match, 'corner', crossedLeft ? TEAM_AWAY : TEAM_HOME);
      } else {
        restartAfterOut(match, 'goalkick', crossedLeft ? TEAM_AWAY : TEAM_HOME);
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
    logEvent(match, 'fulltime', `Full time! ${TEAMS[match.winner].name} win ${match.score[0]}-${match.score[1]}.`);
  } else {
    // Tied: show the full-time screen for 3 seconds first — the Golden
    // Goal restart below waits for phaseTime to run out (v1 restarted on
    // the very next frame, so the tied screen was never seen).
    match.phaseTime = 3;
    match.winner = null;
    logEvent(match, 'fulltime', `Full time, ${match.score[0]}-${match.score[1]} — Golden Goal extra time!`);
  }
}

// --- Main update ------------------------------------------------------------

export function updateMatch(match, input, dt) {
  match.phaseTime = Math.max(0, match.phaseTime - dt);
  match.shake = Math.max(0, match.shake - dt * 22);
  match.crowdExcite = Math.max(0, match.crowdExcite - dt * 0.25);

  if (match.phase === PHASE.COUNTDOWN) {
    if (match.phaseTime <= 0) { match.phase = PHASE.PLAY; logEvent(match, 'play', 'We are underway!'); }
    return;
  }
  if (match.phase === PHASE.GOAL) {
    updateConfetti(match, dt);
    if (match.phaseTime <= 0) {
      resetPositions(match, 1 - match.goalScorer);
      match.phase = PHASE.COUNTDOWN;
      match.phaseTime = 1.2;
    }
    return;
  }
  if (match.phase === PHASE.FULLTIME) {
    updateConfetti(match, dt);
    // Golden Goal: a tied full-time match restarts once its screen has
    // had its 3 seconds, instead of ending.
    if (match.winner === null && !match.goldenGoal && match.phaseTime <= 0) {
      match.goldenGoal = true;
      match.clock = 60;
      resetPositions(match, TEAM_AWAY);
      match.phase = PHASE.COUNTDOWN;
      match.phaseTime = 1.2;
      logEvent(match, 'goldengoal', 'Golden Goal — next goal wins the Cup!');
    }
    return;
  }
  if (match.phase !== PHASE.PLAY) return;

  // Clock runs only while the ball is in play.
  match.clock -= dt;
  if (match.clock <= 0) { match.clock = 0; endMatch(match); return; }

  const owner = ballOwner(match);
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
      if (input.passPressed) passBall(match, ctrl);
      else if (input.shootReleased) shootBall(match, ctrl, input.shootCharge);
    }
  }

  // --- Everyone else --------------------------------------------------------
  for (const p of match.players) {
    if (p === ctrl) continue;
    if (p.role === 'GK') goalkeeperAI(match, p, dt);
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
  if (owner && b.z <= 26) {
    // The ball sticks to its owner's feet and follows them.
    const dir = Math.hypot(owner.vx, owner.vy);
    const ox = dir > 10 ? (owner.vx / dir) * 24 : 20;
    const oy = dir > 10 ? (owner.vy / dir) * 24 : 0;
    b.x = owner.x + ox; b.y = owner.y + oy; b.z = 0;
    b.vx = owner.vx * 0.9; b.vy = owner.vy * 0.9; b.vz = 0;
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
