// Golden Boot Cup — fixed scenes for screenshots (?shot=menu|match|goal|final).
// Each scene is built from the same match state the real game uses, with a
// fixed seed and a frozen clock, so the same URL always renders the same frame.

import { PITCH, GOAL_Y } from './config.js';
import { PHASE, resetPositions, startShootout } from './world.js';

function place(match, team, idx, x, y) {
  const p = match.players[team * 5 + idx];
  p.x = x; p.y = y; p.vx = 0; p.vy = 0;
}

export function applyShot(match, name) {
  resetPositions(match, 0);
  match.confetti = [];
  match.crowdExcite = 0;
  match.shake = 0;

  if (name === 'menu') {
    match.phase = PHASE.MENU;
    match.score = [0, 0];
    match.clock = 180;
    return true;
  }

  if (name === 'match') {
    // Mid-match: Saigon lead 1-0, 01:23 left, their forward driving at goal.
    match.phase = PHASE.PLAY;
    match.phaseTime = 0;
    match.score = [1, 0];
    match.clock = 83;
    const cx = PITCH.x + PITCH.w / 2;
    place(match, 0, 3, cx + 130, GOAL_Y - 90);
    place(match, 0, 4, cx + 260, GOAL_Y + 110);
    place(match, 0, 1, cx - 120, GOAL_Y - 160);
    place(match, 0, 2, cx - 60, GOAL_Y + 170);
    place(match, 0, 0, PITCH.x + 60, GOAL_Y);
    place(match, 1, 1, cx + 210, GOAL_Y - 40);
    place(match, 1, 2, cx + 180, GOAL_Y + 150);
    place(match, 1, 3, cx + 420, GOAL_Y - 60);
    place(match, 1, 4, cx + 380, GOAL_Y + 90);
    place(match, 1, 0, PITCH.x + PITCH.w - 60, GOAL_Y);
    match.ball.x = cx + 156; match.ball.y = GOAL_Y - 88;
    match.ball.z = 0; match.ball.vx = 520; match.ball.vy = 60; match.ball.vz = 0;
    match.ball.lastTouch = 0;
    match.events.push({ kind: 'goal', text: 'Saigon Stars score — 1-0.', at: 83 });
    return true;
  }

  if (name === 'goal') {
    // The moment after a goal: ball in the right-hand net, GOAL! banner,
    // confetti falling and the crowd on its feet.
    match.phase = PHASE.GOAL;
    match.phaseTime = 3.2;
    match.score = [2, 1];
    match.clock = 47;
    match.goalScorer = 0;
    match.goalMessage = '#4 Quang scores for SAIGON STARS!';
    match.crowdExcite = 1;
    const cx = PITCH.x + PITCH.w / 2;
    place(match, 0, 3, PITCH.x + PITCH.w - 130, GOAL_Y - 70);
    place(match, 0, 4, PITCH.x + PITCH.w - 220, GOAL_Y + 60);
    place(match, 0, 1, cx + 200, GOAL_Y - 120);
    place(match, 0, 2, cx + 140, GOAL_Y + 140);
    place(match, 1, 0, PITCH.x + PITCH.w - 70, GOAL_Y + 30);
    place(match, 1, 3, PITCH.x + PITCH.w - 300, GOAL_Y - 40);
    match.ball.x = PITCH.x + PITCH.w + 18; match.ball.y = GOAL_Y - 18;
    match.ball.z = 6; match.ball.vx = 0; match.ball.vy = 0; match.ball.vz = 0;
    match.ball.lastTouch = 0;
    match.events.push({ kind: 'goal', text: 'Saigon Stars score — 2-1.', at: 47 });
    // A fixed confetti burst (deterministic: built from the match rng).
    const rng = match.rng;
    const colors = ['#ffd23f', '#d92626', '#1d5fd6', '#ffffff', '#7ee081', '#ff9f43'];
    for (let i = 0; i < 160; i++) {
      match.confetti.push({
        x: 200 + rng() * 880, y: 40 + rng() * 420,
        vx: (rng() - 0.5) * 40, vy: 0,
        c: colors[Math.floor(rng() * colors.length)],
        s: 5 + rng() * 7, rot: rng() * 6.28, vr: 0,
      });
    }
    return true;
  }

  if (name === 'shootout') {
    // A penalty shootout: 1-1 at full time, Saigon to take the first kick,
    // aiming at the right-hand zone of the goal.
    match.phase = PHASE.SHOOTOUT;
    match.score = [1, 1];
    match.clock = 0;
    startShootout(match);
    match.shootout.aim = 2;
    return true;
  }

  if (name === 'draw') {
    // Full time, tied 1-1: the draw screen shown for 3 seconds before the
    // shootout (no PLAY AGAIN button here — the shootout is coming).
    match.phase = PHASE.FULLTIME;
    match.phaseTime = 3;
    match.score = [1, 1];
    match.clock = 0;
    match.winner = null;
    match.crowdExcite = 0.6;
    match.stats.shots = [7, 8];
    match.stats.passes = [21, 19];
    match.stats.poss = [88, 92];
    match.stats.playerGoals = { 3: 1, 8: 1 };
    match.stats.playerShots = { 3: 4, 8: 5, 4: 2 };
    match.events.push({ kind: 'goal', text: 'Saigon Stars score — 1-1.', at: 0 });
    match.events.push({ kind: 'fulltime', text: 'Full time, 1-1 — a penalty shootout decides the Cup!', at: 0 });
    return true;
  }

  if (name === 'final') {
    // Full time: Saigon win 3-2 and lift the Cup.
    match.phase = PHASE.FULLTIME;
    match.phaseTime = 0;
    match.score = [3, 2];
    match.clock = 0;
    match.winner = 0;
    match.crowdExcite = 1;
    // A real stat line for the full-time screen: shots, possession,
    // passes, and Quang (home forward #4) as Man of the Match with 2 goals.
    match.stats.shots = [9, 6];
    match.stats.passes = [24, 18];
    match.stats.poss = [96, 84];
    match.stats.playerGoals = { 3: 2, 4: 1, 8: 1, 9: 1 };
    match.stats.playerShots = { 3: 5, 4: 3, 8: 4, 9: 3, 2: 1 };
    match.events.push({ kind: 'goal', text: 'Saigon Stars score — 3-2.', at: 0 });
    match.events.push({ kind: 'fulltime', text: 'Full time! Saigon Stars win 3-2.', at: 0 });
    const rng = match.rng;
    const colors = ['#ffd23f', '#d92626', '#1d5fd6', '#ffffff', '#7ee081', '#ff9f43'];
    for (let i = 0; i < 120; i++) {
      match.confetti.push({
        x: 200 + rng() * 880, y: 30 + rng() * 500,
        vx: 0, vy: 0,
        c: colors[Math.floor(rng() * colors.length)],
        s: 5 + rng() * 7, rot: rng() * 6.28, vr: 0,
      });
    }
    return true;
  }

  return false;
}
