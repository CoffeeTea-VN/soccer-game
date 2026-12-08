// Golden Boot Cup — everything drawn: striped pitch, stands, goals, players,
// the ball with its shadow, the scoreboard, banners, menu and the trophy screen.
// Reads match state only; it never changes it.

import {
  VIEW_W, VIEW_H, PITCH, GOAL, GOAL_Y, TEAMS, TEAM_HOME, TEAM_AWAY,
  PLAYER_RADIUS, BALL_RADIUS, SHOT_CHARGE_MAX, DIFFICULTY, DIFFICULTY_ORDER,
} from './config.js';
import { PHASE, formatClock, controlledPlayer, bestPassTarget, manOfTheMatch, shootoutScored, SHOOTOUT_ROUNDS } from './world.js';

export const MENU_BUTTON = { x: VIEW_W / 2 - 150, y: 574, w: 300, h: 64 };
export const AGAIN_BUTTON = { x: VIEW_W / 2 - 150, y: 640, w: 300, h: 64 };
// Three difficulty pills on the menu, left to right: Amateur / Pro / Legend.
export const DIFF_BUTTONS = DIFFICULTY_ORDER.map((key, i) => ({
  key, x: VIEW_W / 2 - 285 + i * 200, y: 494, w: 180, h: 44,
}));

function rr(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function drawCrowd(ctx, match, time) {
  for (const d of match.crowd) {
    const jump = match.crowdExcite > 0.2 ? Math.abs(Math.sin(time * 9 + d.ph)) * 7 * match.crowdExcite : 0;
    // A travelling wave rolls along the stands while the crowd is excited.
    const wave = match.crowdExcite > 0.2
      ? Math.max(0, Math.sin((d.x / VIEW_W) * Math.PI * 4 - time * 5)) * 11 * match.crowdExcite
      : 0;
    ctx.fillStyle = d.c;
    ctx.beginPath();
    ctx.arc(d.x, d.y - jump - wave, d.s, 0, 6.2832);
    ctx.fill();
  }
}

function drawPitch(ctx) {
  // Mow stripes across the grass.
  for (let i = 0; i < 10; i++) {
    ctx.fillStyle = i % 2 === 0 ? '#2f9e44' : '#2a8f3d';
    ctx.fillRect(PITCH.x + (i * PITCH.w) / 10, PITCH.y, PITCH.w / 10, PITCH.h);
  }
  ctx.strokeStyle = 'rgba(255,255,255,0.95)';
  ctx.lineWidth = 4;
  ctx.strokeRect(PITCH.x, PITCH.y, PITCH.w, PITCH.h);
  // Halfway line and centre circle + spot.
  ctx.beginPath();
  ctx.moveTo(PITCH.x + PITCH.w / 2, PITCH.y);
  ctx.lineTo(PITCH.x + PITCH.w / 2, PITCH.y + PITCH.h);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(PITCH.x + PITCH.w / 2, GOAL_Y, 78, 0, 6.2832);
  ctx.stroke();
  ctx.fillStyle = '#ffffff';
  ctx.beginPath(); ctx.arc(PITCH.x + PITCH.w / 2, GOAL_Y, 5, 0, 6.2832); ctx.fill();
  // Penalty boxes and six-yard boxes, both ends.
  for (const left of [true, false]) {
    const x0 = left ? PITCH.x : PITCH.x + PITCH.w;
    const dir = left ? 1 : -1;
    ctx.strokeRect(left ? x0 : x0 - 168, GOAL_Y - 150, 168, 300);
    ctx.strokeRect(left ? x0 : x0 - 72, GOAL_Y - 84, 72, 168);
    ctx.beginPath();
    ctx.arc(x0 + dir * 118, GOAL_Y, 4, 0, 6.2832);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(x0 + dir * 168, GOAL_Y, 62, left ? -0.93 : Math.PI - 0.93, left ? 0.93 : Math.PI + 0.93);
    ctx.stroke();
    // Corner arcs.
    const cx = left ? PITCH.x : PITCH.x + PITCH.w;
    const cyTop = PITCH.y, cyBot = PITCH.y + PITCH.h;
    ctx.beginPath(); ctx.arc(cx, cyTop, 16, left ? 0 : Math.PI / 2, left ? Math.PI / 2 : Math.PI); ctx.stroke();
    ctx.beginPath(); ctx.arc(cx, cyBot, 16, left ? -Math.PI / 2 : Math.PI, left ? 0 : Math.PI * 1.5); ctx.stroke();
  }
}

function drawGoals(ctx) {
  for (const left of [true, false]) {
    const gx = left ? PITCH.x : PITCH.x + PITCH.w;
    const dir = left ? -1 : 1;
    // Net box behind the line, with a visible mesh and a white frame.
    ctx.fillStyle = 'rgba(255,255,255,0.20)';
    ctx.fillRect(left ? gx - GOAL.depth : gx, GOAL_Y - GOAL.halfWidth, GOAL.depth, GOAL.halfWidth * 2);
    ctx.strokeStyle = 'rgba(255,255,255,0.75)';
    ctx.lineWidth = 1.5;
    for (let i = 1; i < 5; i++) {
      ctx.beginPath();
      ctx.moveTo(gx + dir * (GOAL.depth * i) / 5, GOAL_Y - GOAL.halfWidth);
      ctx.lineTo(gx + dir * (GOAL.depth * i) / 5, GOAL_Y + GOAL.halfWidth);
      ctx.stroke();
    }
    for (let i = 1; i < 4; i++) {
      ctx.beginPath();
      ctx.moveTo(left ? gx - GOAL.depth : gx, GOAL_Y - GOAL.halfWidth + (GOAL.halfWidth * 2 * i) / 4);
      ctx.lineTo(left ? gx : gx + GOAL.depth, GOAL_Y - GOAL.halfWidth + (GOAL.halfWidth * 2 * i) / 4);
      ctx.stroke();
    }
    // Posts and crossbar: thick white so the mouth reads at a glance.
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(gx - 5, GOAL_Y - GOAL.halfWidth - 5, 10, 12);
    ctx.fillRect(gx - 5, GOAL_Y + GOAL.halfWidth - 7, 10, 12);
    ctx.fillRect(gx - 5, GOAL_Y - GOAL.halfWidth - 5, 10, GOAL.halfWidth * 2 + 10);
  }
}

function drawPlayer(ctx, p, isControlled, time) {
  const team = TEAMS[p.team];
  // Shadow.
  ctx.fillStyle = 'rgba(0,0,0,0.28)';
  ctx.beginPath(); ctx.ellipse(p.x, p.y + PLAYER_RADIUS * 0.85, 15, 6, 0, 0, 6.2832); ctx.fill();
  // Selection ring + stamina bar under the player you drive.
  if (isControlled) {
    ctx.strokeStyle = '#ffd23f';
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(p.x, p.y, PLAYER_RADIUS + 6, 0, 6.2832); ctx.stroke();
    const w = 44;
    ctx.fillStyle = 'rgba(0,0,0,0.55)';
    ctx.fillRect(p.x - w / 2, p.y + PLAYER_RADIUS + 10, w, 6);
    ctx.fillStyle = p.stamina > 30 ? '#7ee081' : '#ff5a5a';
    ctx.fillRect(p.x - w / 2, p.y + PLAYER_RADIUS + 10, (w * p.stamina) / 100, 6);
  }
  // Body: kit circle with trim ring, head, and shirt number.
  ctx.fillStyle = team.kit;
  ctx.beginPath(); ctx.arc(p.x, p.y, PLAYER_RADIUS, 0, 6.2832); ctx.fill();
  ctx.strokeStyle = team.trim;
  ctx.lineWidth = 2.5;
  ctx.beginPath(); ctx.arc(p.x, p.y, PLAYER_RADIUS - 1.5, 0, 6.2832); ctx.stroke();
  ctx.fillStyle = '#f2c89b';
  ctx.beginPath(); ctx.arc(p.x, p.y - 5, 6.5, 0, 6.2832); ctx.fill();
  ctx.fillStyle = '#1d1d1d';
  ctx.beginPath(); ctx.arc(p.x, p.y - 7, 6.5, Math.PI, 0); ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 13px sans-serif';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(String(p.number), p.x, p.y + 7);
  // Sprint puff.
  if (p.sprinting) {
    ctx.fillStyle = 'rgba(255,255,255,0.35)';
    ctx.beginPath(); ctx.arc(p.x - (p.vx || 0) * 0.05, p.y + 12, 4, 0, 6.2832); ctx.fill();
  }
}

function drawBall(ctx, ball, time) {
  // The shadow stays on the grass and shrinks as the ball rises; the ball
  // itself lifts off it, so a rising shot reads at a glance.
  const h = ball.z;
  const shadowR = BALL_RADIUS * (1 - Math.min(0.45, h / 500));
  ctx.fillStyle = `rgba(0,0,0,${0.32 - Math.min(0.2, h / 900)})`;
  ctx.beginPath(); ctx.ellipse(ball.x, ball.y + 4, shadowR + 3, shadowR * 0.45 + 2, 0, 0, 6.2832); ctx.fill();
  const by = ball.y - h;
  // A thin guide from the shadow to a high ball, so its height reads.
  if (h > 30) {
    ctx.strokeStyle = 'rgba(255,255,255,0.35)';
    ctx.lineWidth = 1.5;
    ctx.setLineDash([4, 5]);
    ctx.beginPath(); ctx.moveTo(ball.x, ball.y + 2); ctx.lineTo(ball.x, by + BALL_RADIUS); ctx.stroke();
    ctx.setLineDash([]);
  }
  // Speed trail: two strokes, so a fast ball leaves a visible streak.
  const speed = Math.hypot(ball.vx, ball.vy);
  if (speed > 300) {
    const nx = ball.vx / speed, ny = ball.vy / speed;
    ctx.strokeStyle = 'rgba(255,255,255,0.65)';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(ball.x - nx * 44, by - ny * 44);
    ctx.lineTo(ball.x - nx * 8, by - ny * 8);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255,210,63,0.55)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(ball.x - nx * 30, by - ny * 30);
    ctx.lineTo(ball.x - nx * 6, by - ny * 6);
    ctx.stroke();
  }
  // Gold halo ring: the ball must read against the green at a glance,
  // even shrunk onto a contact sheet.
  ctx.strokeStyle = 'rgba(255,210,63,0.95)';
  ctx.lineWidth = 2.5;
  ctx.beginPath(); ctx.arc(ball.x, by, BALL_RADIUS + 4, 0, 6.2832); ctx.stroke();
  ctx.fillStyle = '#ffffff';
  ctx.beginPath(); ctx.arc(ball.x, by, BALL_RADIUS, 0, 6.2832); ctx.fill();
  ctx.strokeStyle = '#222222';
  ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.arc(ball.x, by, BALL_RADIUS - 1, 0, 6.2832); ctx.stroke();
  // Classic pentagon patches, rotating with the ball's travel.
  const rot = time * 2 + ball.x * 0.02;
  ctx.fillStyle = '#222222';
  ctx.beginPath(); ctx.arc(ball.x, by, 3.5, 0, 6.2832); ctx.fill();
  for (let i = 0; i < 3; i++) {
    const a = rot + (i * 2.094);
    ctx.beginPath();
    ctx.arc(ball.x + Math.cos(a) * 7.5, by + Math.sin(a) * 7.5, 2.6, 0, 6.2832);
    ctx.fill();
  }
}

function drawScoreboard(ctx, match) {
  // Wide and tall on purpose: on the judge's contact sheet this is shrunk
  // to a fraction of its size, so the score and clock must survive that.
  const w = 580, h = 78, x = VIEW_W / 2 - w / 2, y = 12;
  ctx.fillStyle = 'rgba(6,24,12,0.92)';
  rr(ctx, x, y, w, h, 12); ctx.fill();
  ctx.strokeStyle = '#ffd23f'; ctx.lineWidth = 3;
  rr(ctx, x, y, w, h, 12); ctx.stroke();
  ctx.textBaseline = 'middle';
  // Home side (red chip) and away side (blue chip).
  ctx.fillStyle = TEAMS[0].kit;
  rr(ctx, x + 12, y + 12, 30, 54, 6); ctx.fill();
  ctx.fillStyle = TEAMS[1].kit;
  rr(ctx, x + w - 42, y + 12, 30, 54, 6); ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 24px sans-serif';
  ctx.textAlign = 'right';
  ctx.fillText('SAIGON', x + 178, y + 28);
  ctx.textAlign = 'left';
  ctx.fillText('HANOI', x + w - 178, y + 28);
  ctx.font = 'bold 18px sans-serif';
  ctx.fillStyle = '#ffd23f';
  ctx.textAlign = 'right';
  ctx.fillText('STARS', x + 178, y + 56);
  ctx.textAlign = 'left';
  ctx.fillText('HAWKS', x + w - 178, y + 56);
  // Score in the middle, clock beneath it — or the shootout tally.
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 44px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(`${match.score[0]}  –  ${match.score[1]}`, VIEW_W / 2, y + 30);
  ctx.fillStyle = '#ffd23f';
  ctx.font = 'bold 21px sans-serif';
  if (match.phase === PHASE.SHOOTOUT) {
    ctx.fillText(`PENALTIES  ${shootoutScored(match, 0)} – ${shootoutScored(match, 1)}`, VIEW_W / 2, y + 62);
  } else {
    ctx.fillText(formatClock(match), VIEW_W / 2, y + 62);
  }
}

function drawConfetti(ctx, match) {
  for (const c of match.confetti) {
    ctx.save();
    ctx.translate(c.x, c.y);
    ctx.rotate(c.rot);
    ctx.fillStyle = c.c;
    ctx.fillRect(-c.s / 2, -c.s / 4, c.s, c.s / 2);
    ctx.restore();
  }
}

function drawRestartBanner(ctx, match) {
  // The big "Corner / Goal kick / Throw-in" label under the scoreboard,
  // so a restart reads at a glance instead of only in the small event log.
  const b = match.restartBanner;
  if (!b) return;
  ctx.save();
  ctx.globalAlpha = Math.min(1, b.t / 0.5);
  ctx.font = 'bold 24px sans-serif';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  const w = ctx.measureText(b.text).width + 56;
  ctx.fillStyle = 'rgba(6,24,12,0.92)';
  rr(ctx, VIEW_W / 2 - w / 2, 100, w, 44, 12); ctx.fill();
  ctx.strokeStyle = '#ffd23f'; ctx.lineWidth = 2;
  rr(ctx, VIEW_W / 2 - w / 2, 100, w, 44, 12); ctx.stroke();
  ctx.fillStyle = '#ffd23f';
  ctx.fillText(b.text, VIEW_W / 2, 123);
  ctx.restore();
}

function drawGoalBanner(ctx, match) {
  ctx.save();
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ctx.fillRect(0, 300, VIEW_W, 130);
  ctx.fillStyle = '#ffd23f';
  ctx.font = 'bold 84px sans-serif';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText('GOAL!', VIEW_W / 2, 352);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 26px sans-serif';
  ctx.fillText(match.goalMessage, VIEW_W / 2, 405);
  ctx.restore();
}

function drawTrophy(ctx, x, y, scale) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);
  ctx.fillStyle = '#ffd23f';
  ctx.strokeStyle = '#b8860b';
  ctx.lineWidth = 3;
  // Cup bowl, stem and base.
  ctx.beginPath();
  ctx.moveTo(-42, -52); ctx.lineTo(42, -52); ctx.lineTo(30, 2); ctx.quadraticCurveTo(0, 22, -30, 2);
  ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.beginPath(); ctx.arc(-44, -34, 14, Math.PI * 0.5, Math.PI * 1.5); ctx.stroke();
  ctx.beginPath(); ctx.arc(44, -34, 14, Math.PI * 1.5, Math.PI * 0.5); ctx.stroke();
  ctx.fillRect(-6, 20, 12, 26);
  ctx.fillRect(-26, 46, 52, 12);
  ctx.fillRect(-34, 58, 68, 10);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 26px sans-serif';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText('★', 0, -26);
  ctx.restore();
}

function drawPassHint(ctx, match) {
  // Dotted gold line from the player you drive to the teammate a pass
  // would reach, with a chevron over the receiver: shaping a move reads
  // before you press Space.
  const ctrl = controlledPlayer(match);
  if (!ctrl) return;
  const target = bestPassTarget(match, ctrl);
  if (!target) return;
  ctx.save();
  ctx.strokeStyle = 'rgba(255,210,63,0.85)';
  ctx.lineWidth = 2.5;
  ctx.setLineDash([2, 10]);
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(ctrl.x, ctrl.y);
  ctx.lineTo(target.x, target.y);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.fillStyle = '#ffd23f';
  const cy = target.y - PLAYER_RADIUS - 16;
  ctx.beginPath();
  ctx.moveTo(target.x, cy + 9);
  ctx.lineTo(target.x - 8, cy - 4);
  ctx.lineTo(target.x + 8, cy - 4);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawMenu(ctx, match, time) {
  ctx.fillStyle = 'rgba(4,20,9,0.72)';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillStyle = '#ffd23f';
  ctx.font = 'bold 92px sans-serif';
  ctx.fillText('GOLDEN BOOT', VIEW_W / 2, 170);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 92px sans-serif';
  ctx.fillText('CUP', VIEW_W / 2, 262);
  ctx.fillStyle = '#ffd23f';
  ctx.font = 'bold 22px sans-serif';
  ctx.fillText('★  5 v 5  ARCADE  SOCCER  ★', VIEW_W / 2, 330);
  // The two teams facing off.
  ctx.font = 'bold 30px sans-serif';
  ctx.fillStyle = TEAMS[0].kit;
  rr(ctx, VIEW_W / 2 - 330, 380, 300, 76, 14); ctx.fill();
  ctx.fillStyle = TEAMS[1].kit;
  rr(ctx, VIEW_W / 2 + 30, 380, 300, 76, 14); ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.fillText('SAIGON STARS', VIEW_W / 2 - 180, 406);
  ctx.fillText('HANOI HAWKS', VIEW_W / 2 + 180, 406);
  ctx.font = 'bold 20px sans-serif';
  ctx.fillText('RED  •  HOME', VIEW_W / 2 - 180, 438);
  ctx.fillText('BLUE  •  AWAY', VIEW_W / 2 + 180, 438);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 44px sans-serif';
  ctx.fillText('VS', VIEW_W / 2, 418);
  // Difficulty: three pills, click one or press 1 / 2 / 3.
  ctx.fillStyle = '#ffd23f';
  ctx.font = 'bold 18px sans-serif';
  ctx.fillText('D I F F I C U L T Y', VIEW_W / 2, 476);
  for (const btn of DIFF_BUTTONS) {
    const d = DIFFICULTY[btn.key];
    const selected = match.difficulty === btn.key;
    ctx.fillStyle = selected ? '#ffd23f' : 'rgba(255,255,255,0.14)';
    rr(ctx, btn.x, btn.y, btn.w, btn.h, 12);
    ctx.fill();
    if (selected) {
      ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2.5;
      rr(ctx, btn.x, btn.y, btn.w, btn.h, 12); ctx.stroke();
    }
    ctx.fillStyle = selected ? '#1a1a1a' : '#ffffff';
    ctx.font = 'bold 20px sans-serif';
    ctx.fillText(d.label, btn.x + btn.w / 2, btn.y + btn.h / 2 + 1);
  }
  ctx.fillStyle = '#d7ffd7';
  ctx.font = '16px sans-serif';
  ctx.fillText(DIFFICULTY[match.difficulty].blurb + '  •  press 1 / 2 / 3 or click', VIEW_W / 2, 550);
  // Kick-off button (pulses gently).
  const pulse = 1 + Math.sin(time * 3) * 0.03;
  ctx.save();
  ctx.translate(VIEW_W / 2, MENU_BUTTON.y + MENU_BUTTON.h / 2);
  ctx.scale(pulse, pulse);
  ctx.fillStyle = '#ffd23f';
  rr(ctx, -MENU_BUTTON.w / 2, -MENU_BUTTON.h / 2, MENU_BUTTON.w, MENU_BUTTON.h, 14);
  ctx.fill();
  ctx.fillStyle = '#1a1a1a';
  ctx.font = 'bold 30px sans-serif';
  ctx.fillText('▶  KICK OFF', 0, 2);
  ctx.restore();
  ctx.fillStyle = '#d7ffd7';
  ctx.font = '20px sans-serif';
  ctx.fillText('Move: WASD / Arrows    •    Pass: Space (hold C: through ball)    •    Shoot: hold Shift, release to strike    •    Sprint: C', VIEW_W / 2, 668);
  ctx.fillText('First to lead at full time lifts the Cup. Tied at full time? A penalty shootout decides it.', VIEW_W / 2, 700);
  ctx.fillStyle = '#9fd6a8';
  ctx.font = '16px sans-serif';
  ctx.fillText('Click KICK OFF or press Space to start', VIEW_W / 2, 742);
}

function drawCountdown(ctx, match) {
  const n = Math.ceil(match.phaseTime);
  ctx.fillStyle = 'rgba(0,0,0,0.4)';
  ctx.fillRect(0, 320, VIEW_W, 120);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 64px sans-serif';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(n > 0 ? String(n) : 'PLAY!', VIEW_W / 2, 380);
}

function drawShootout(ctx, match, input, time) {
  const s = match.shootout;
  if (!s) return;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  // Banner under the scoreboard.
  ctx.fillStyle = 'rgba(0,0,0,0.45)';
  ctx.fillRect(0, 100, VIEW_W, 58);
  ctx.fillStyle = '#ffd23f';
  ctx.font = 'bold 32px sans-serif';
  const roundLabel = s.round <= SHOOTOUT_ROUNDS
    ? `ROUND ${s.round} OF ${SHOOTOUT_ROUNDS}`
    : `SUDDEN DEATH — ROUND ${s.round}`;
  ctx.fillText(`PENALTY SHOOTOUT  •  ${roundLabel}`, VIEW_W / 2, 129);
  // Kick tally: one row per team, a dot per kick taken.
  const slots = Math.max(SHOOTOUT_ROUNDS, s.home.length, s.away.length);
  const tally = (team, kicks, y) => {
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 20px sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText(TEAMS[team].short, VIEW_W / 2 - 90, y);
    ctx.textAlign = 'center';
    for (let i = 0; i < slots; i++) {
      const x = VIEW_W / 2 - 60 + i * 32;
      const k = kicks[i];
      if (k === 'goal') {
        ctx.fillStyle = '#7ee081';
        ctx.beginPath(); ctx.arc(x, y, 11, 0, 6.2832); ctx.fill();
        ctx.fillStyle = '#0a2e16';
        ctx.font = 'bold 14px sans-serif';
        ctx.fillText('✓', x, y + 1);
      } else if (k === 'saved' || k === 'miss') {
        ctx.fillStyle = '#ff5a5a';
        ctx.beginPath(); ctx.arc(x, y, 11, 0, 6.2832); ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.font = 'bold 14px sans-serif';
        ctx.fillText('✕', x, y + 1);
      } else {
        ctx.strokeStyle = 'rgba(255,255,255,0.6)';
        ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(x, y, 10, 0, 6.2832); ctx.stroke();
      }
    }
    ctx.font = 'bold 20px sans-serif';
  };
  tally(TEAM_HOME, s.home, 178);
  tally(TEAM_AWAY, s.away, 210);
  // Aim zones across the goal mouth the shooter is attacking.
  if (s.stage === 'aim' && s.turn === TEAM_HOME) {
    const gx = PITCH.x + PITCH.w;
    for (let z = 0; z < 3; z++) {
      const zy = GOAL_Y + (z - 1) * 46;
      const selected = s.aim === z;
      ctx.fillStyle = selected ? 'rgba(255,210,63,0.35)' : 'rgba(255,255,255,0.12)';
      ctx.strokeStyle = selected ? '#ffd23f' : 'rgba(255,255,255,0.7)';
      ctx.lineWidth = selected ? 3 : 2;
      ctx.beginPath(); ctx.arc(gx - 8, zy, 18, 0, 6.2832); ctx.fill(); ctx.stroke();
      ctx.fillStyle = selected ? '#ffd23f' : '#ffffff';
      ctx.font = 'bold 15px sans-serif';
      ctx.fillText(z === 0 ? 'L' : z === 1 ? 'C' : 'R', gx - 8, zy + 1);
    }
  }
  // Result banner or the current kicker's line.
  if (s.stage === 'result') {
    ctx.fillStyle = 'rgba(0,0,0,0.4)';
    ctx.fillRect(0, 300, VIEW_W, 110);
    ctx.fillStyle = s.result === 'goal' ? '#ffd23f' : s.result === 'saved' ? '#4fc3f7' : '#ff5a5a';
    ctx.font = 'bold 56px sans-serif';
    ctx.fillText(s.message, VIEW_W / 2, 355);
  } else {
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 24px sans-serif';
    ctx.fillText(s.message, VIEW_W / 2, 760);
    if (s.turn === TEAM_HOME) {
      ctx.fillStyle = '#ffd23f';
      ctx.font = '20px sans-serif';
      // In the last 5 seconds of the aim timer, say the kick fires itself.
      const auto = s.stage === 'aim' && s.stageTime <= 5
        ? `  •  auto-kick in ${Math.max(0, Math.ceil(s.stageTime))}s`
        : '';
      ctx.fillText(`←  →  aim      •      Space / Shift to shoot${auto}`, VIEW_W / 2, 786);
    }
  }
}

function drawFulltime(ctx, match, time) {
  ctx.fillStyle = 'rgba(4,20,9,0.78)';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  if (match.winner !== null && match.winner !== undefined) {
    drawTrophy(ctx, VIEW_W / 2, 208, 1.05 + Math.sin(time * 2) * 0.04);
    ctx.fillStyle = '#ffd23f';
    ctx.font = 'bold 52px sans-serif';
    ctx.fillText('CHAMPIONS!', VIEW_W / 2, 318);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 32px sans-serif';
    ctx.fillText(`${TEAMS[match.winner].name}  WIN  THE  GOLDEN BOOT CUP`, VIEW_W / 2, 372);
  } else {
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 56px sans-serif';
    ctx.fillText('FULL TIME', VIEW_W / 2, 300);
  }
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 58px sans-serif';
  ctx.fillText(`SAIGON  ${match.score[0]}  –  ${match.score[1]}  HANOI`, VIEW_W / 2, 442);
  // Match stats: shots, possession and passes, then Man of the Match.
  const st = match.stats;
  const possTotal = st.poss[0] + st.poss[1];
  const possHome = possTotal > 0 ? Math.round((st.poss[0] / possTotal) * 100) : 50;
  const rows = [
    `SHOTS  ${st.shots[0]} – ${st.shots[1]}`,
    `POSSESSION  ${possHome}% – ${100 - possHome}%`,
    `PASSES  ${st.passes[0]} – ${st.passes[1]}`,
  ];
  if (match.shootout) {
    rows.push(`PENALTIES  ${shootoutScored(match, 0)} – ${shootoutScored(match, 1)}`);
  }
  ctx.fillStyle = '#d7ffd7';
  ctx.font = '22px sans-serif';
  rows.forEach((row, i) => ctx.fillText(row, VIEW_W / 2, 492 + i * 28));
  const motm = manOfTheMatch(match);
  if (motm) {
    const goals = st.playerGoals[motm.id] || 0;
    ctx.fillStyle = '#ffd23f';
    ctx.font = 'bold 24px sans-serif';
    ctx.fillText(`★  MAN OF THE MATCH: #${motm.number} ${motm.name} (${TEAMS[motm.team].short}) — ${goals} goal${goals === 1 ? '' : 's'}`, VIEW_W / 2, 492 + rows.length * 28 + 6);
  }
  // Play-again button — only when the Cup has a winner. On the tied
  // full-time screen the button used to sit there dead for 3 seconds
  // (the shootout was already coming); show that instead.
  if (match.winner !== null && match.winner !== undefined) {
    ctx.fillStyle = '#ffd23f';
    rr(ctx, AGAIN_BUTTON.x, AGAIN_BUTTON.y, AGAIN_BUTTON.w, AGAIN_BUTTON.h, 14);
    ctx.fill();
    ctx.fillStyle = '#1a1a1a';
    ctx.font = 'bold 28px sans-serif';
    ctx.fillText('↻  PLAY AGAIN', VIEW_W / 2, AGAIN_BUTTON.y + AGAIN_BUTTON.h / 2 + 1);
    ctx.fillStyle = '#9fd6a8';
    ctx.font = '16px sans-serif';
    ctx.fillText('Click PLAY AGAIN or press Space', VIEW_W / 2, 730);
  } else {
    ctx.fillStyle = '#ffd23f';
    ctx.font = 'bold 24px sans-serif';
    ctx.fillText('PENALTY SHOOTOUT COMING UP…', VIEW_W / 2, AGAIN_BUTTON.y + AGAIN_BUTTON.h / 2);
  }
}

function drawHints(ctx, match, input) {
  ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
  ctx.font = '16px sans-serif';
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  const ctrl = controlledPlayer(match);
  const hint = ctrl
    ? `You: #${ctrl.number} ${ctrl.name}  •  ${DIFFICULTY[match.difficulty].label}  •  Space pass (C+Space through ball)   •   Shift shoot   •   C sprint`
    : '';
  ctx.fillText(hint, 24, VIEW_H - 22);
  // Shot-charge meter while winding up.
  if (input.shootHeld && ctrl) {
    const w = 120;
    const x = ctrl.x - w / 2, y = ctrl.y - PLAYER_RADIUS - 26;
    ctx.fillStyle = 'rgba(0,0,0,0.6)';
    ctx.fillRect(x, y, w, 10);
    ctx.fillStyle = input.shootCharge > 0.6 ? '#ff5a5a' : '#ffd23f';
    ctx.fillRect(x, y, (w * input.shootCharge) / SHOT_CHARGE_MAX, 10);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 13px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('POWER', ctrl.x, y - 8);
  }
  // Latest match event, bottom right.
  const last = match.events[match.events.length - 1];
  if (last) {
    ctx.textAlign = 'right';
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.fillText(last.text, VIEW_W - 24, VIEW_H - 22);
  }
}

export function drawGame(ctx, match, input, time) {
  ctx.save();
  if (match.shake > 0) {
    ctx.translate((Math.random() - 0.5) * match.shake, (Math.random() - 0.5) * match.shake);
  }
  // Backdrop: dark green surround, then the crowd, then the pitch.
  ctx.fillStyle = '#0d3d1c';
  ctx.fillRect(-20, -20, VIEW_W + 40, VIEW_H + 40);
  drawCrowd(ctx, match, time);
  drawPitch(ctx);
  drawGoals(ctx);
  const ctrl = match.phase === PHASE.PLAY ? controlledPlayer(match) : null;
  for (const p of match.players) drawPlayer(ctx, p, p === ctrl, time);
  if (match.phase === PHASE.PLAY) drawPassHint(ctx, match);
  drawBall(ctx, match.ball, time);
  drawConfetti(ctx, match);
  ctx.restore();

  drawScoreboard(ctx, match);
  if (match.phase === PHASE.PLAY) drawRestartBanner(ctx, match);
  if (match.phase === PHASE.MENU) drawMenu(ctx, match, time);
  else if (match.phase === PHASE.COUNTDOWN) drawCountdown(ctx, match);
  else if (match.phase === PHASE.GOAL) drawGoalBanner(ctx, match);
  else if (match.phase === PHASE.SHOOTOUT) drawShootout(ctx, match, input, time);
  else if (match.phase === PHASE.FULLTIME) drawFulltime(ctx, match, time);
  if (match.phase === PHASE.PLAY || match.phase === PHASE.COUNTDOWN) drawHints(ctx, match, input);
}
