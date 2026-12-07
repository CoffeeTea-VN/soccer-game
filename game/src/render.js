// Golden Boot Cup — everything drawn: striped pitch, stands, goals, players,
// the ball with its shadow, the scoreboard, banners, menu and the trophy screen.
// Reads match state only; it never changes it.

import {
  VIEW_W, VIEW_H, PITCH, GOAL, GOAL_Y, TEAMS, PLAYER_RADIUS,
  BALL_RADIUS, SHOT_CHARGE_MAX,
} from './config.js';
import { PHASE, formatClock, controlledPlayer } from './world.js';

export const MENU_BUTTON = { x: VIEW_W / 2 - 150, y: 560, w: 300, h: 64 };
export const AGAIN_BUTTON = { x: VIEW_W / 2 - 150, y: 640, w: 300, h: 64 };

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
    ctx.fillStyle = d.c;
    ctx.beginPath();
    ctx.arc(d.x, d.y - jump, d.s, 0, 6.2832);
    ctx.fill();
  }
}

function drawPitch(ctx) {
  // Mow stripes across the grass.
  for (let i = 0; i < 10; i++) {
    ctx.fillStyle = i % 2 === 0 ? '#2f9e44' : '#2a8f3d';
    ctx.fillRect(PITCH.x + (i * PITCH.w) / 10, PITCH.y, PITCH.w / 10, PITCH.h);
  }
  ctx.strokeStyle = 'rgba(255,255,255,0.9)';
  ctx.lineWidth = 3;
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
    // Net box behind the line.
    ctx.fillStyle = 'rgba(255,255,255,0.16)';
    ctx.fillRect(left ? gx - GOAL.depth : gx, GOAL_Y - GOAL.halfWidth, GOAL.depth, GOAL.halfWidth * 2);
    ctx.strokeStyle = 'rgba(255,255,255,0.55)';
    ctx.lineWidth = 1;
    for (let i = 1; i < 4; i++) {
      ctx.beginPath();
      ctx.moveTo(gx + dir * (GOAL.depth * i) / 4, GOAL_Y - GOAL.halfWidth);
      ctx.lineTo(gx + dir * (GOAL.depth * i) / 4, GOAL_Y + GOAL.halfWidth);
      ctx.stroke();
    }
    // Posts and crossbar.
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(gx - 3, GOAL_Y - GOAL.halfWidth - 3, 6, 8);
    ctx.fillRect(gx - 3, GOAL_Y + GOAL.halfWidth - 5, 6, 8);
    ctx.fillRect(gx - 3, GOAL_Y - GOAL.halfWidth - 3, 6, GOAL.halfWidth * 2 + 6);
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
  ctx.fillStyle = '#ffffff';
  ctx.beginPath(); ctx.arc(ball.x, by, BALL_RADIUS, 0, 6.2832); ctx.fill();
  ctx.strokeStyle = '#222222';
  ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.arc(ball.x, by, BALL_RADIUS - 1, 0, 6.2832); ctx.stroke();
  // Classic pentagon patches, rotating with the ball's travel.
  const rot = time * 2 + ball.x * 0.02;
  ctx.fillStyle = '#222222';
  ctx.beginPath(); ctx.arc(ball.x, by, 3, 0, 6.2832); ctx.fill();
  for (let i = 0; i < 3; i++) {
    const a = rot + (i * 2.094);
    ctx.beginPath();
    ctx.arc(ball.x + Math.cos(a) * 6.5, by + Math.sin(a) * 6.5, 2.2, 0, 6.2832);
    ctx.fill();
  }
  // Speed trail.
  const speed = Math.hypot(ball.vx, ball.vy);
  if (speed > 420) {
    ctx.strokeStyle = 'rgba(255,255,255,0.55)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(ball.x - (ball.vx / speed) * 34, by - (ball.vy / speed) * 34);
    ctx.lineTo(ball.x, by);
    ctx.stroke();
  }
}

function drawScoreboard(ctx, match) {
  const w = 460, h = 62, x = VIEW_W / 2 - w / 2, y = 14;
  ctx.fillStyle = 'rgba(6,24,12,0.88)';
  rr(ctx, x, y, w, h, 12); ctx.fill();
  ctx.strokeStyle = '#ffd23f'; ctx.lineWidth = 2;
  rr(ctx, x, y, w, h, 12); ctx.stroke();
  ctx.textBaseline = 'middle';
  // Home side (red chip) and away side (blue chip).
  ctx.fillStyle = TEAMS[0].kit;
  rr(ctx, x + 10, y + 10, 26, 42, 6); ctx.fill();
  ctx.fillStyle = TEAMS[1].kit;
  rr(ctx, x + w - 36, y + 10, 26, 42, 6); ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 19px sans-serif';
  ctx.textAlign = 'right';
  ctx.fillText('SAIGON', x + 148, y + 24);
  ctx.textAlign = 'left';
  ctx.fillText('HANOI', x + w - 148, y + 24);
  ctx.font = 'bold 15px sans-serif';
  ctx.fillStyle = '#ffd23f';
  ctx.textAlign = 'right';
  ctx.fillText('STARS', x + 148, y + 46);
  ctx.textAlign = 'left';
  ctx.fillText('HAWKS', x + w - 148, y + 46);
  // Score in the middle, clock beneath it.
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 34px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(`${match.score[0]}  –  ${match.score[1]}`, VIEW_W / 2, y + 24);
  ctx.fillStyle = match.goldenGoal ? '#ff5a5a' : '#ffd23f';
  ctx.font = 'bold 17px sans-serif';
  ctx.fillText(match.goldenGoal ? `GOLDEN GOAL  ${formatClock(match)}` : formatClock(match), VIEW_W / 2, y + 50);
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
  ctx.fillText('Move: WASD / Arrows    •    Pass: Space    •    Shoot: hold Shift, release to strike    •    Sprint: C', VIEW_W / 2, 668);
  ctx.fillText('First to lead at full time lifts the Cup. Tied at 90 seconds? Golden Goal decides it.', VIEW_W / 2, 700);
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

function drawFulltime(ctx, match, time) {
  ctx.fillStyle = 'rgba(4,20,9,0.78)';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  if (match.winner !== null && match.winner !== undefined) {
    drawTrophy(ctx, VIEW_W / 2, 240, 1.15 + Math.sin(time * 2) * 0.04);
    ctx.fillStyle = '#ffd23f';
    ctx.font = 'bold 56px sans-serif';
    ctx.fillText('CHAMPIONS!', VIEW_W / 2, 350);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 34px sans-serif';
    ctx.fillText(`${TEAMS[match.winner].name}  WIN  THE  GOLDEN BOOT CUP`, VIEW_W / 2, 408);
  } else {
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 56px sans-serif';
    ctx.fillText('FULL TIME', VIEW_W / 2, 300);
  }
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 64px sans-serif';
  ctx.fillText(`SAIGON  ${match.score[0]}  –  ${match.score[1]}  HANOI`, VIEW_W / 2, 500);
  ctx.fillStyle = '#d7ffd7';
  ctx.font = '22px sans-serif';
  const last = match.events.filter((e) => e.kind === 'goal').slice(-3);
  last.forEach((e, i) => ctx.fillText(e.text, VIEW_W / 2, 552 + i * 28));
  // Play-again button.
  ctx.fillStyle = '#ffd23f';
  rr(ctx, AGAIN_BUTTON.x, AGAIN_BUTTON.y, AGAIN_BUTTON.w, AGAIN_BUTTON.h, 14);
  ctx.fill();
  ctx.fillStyle = '#1a1a1a';
  ctx.font = 'bold 28px sans-serif';
  ctx.fillText('↻  PLAY AGAIN', VIEW_W / 2, AGAIN_BUTTON.y + AGAIN_BUTTON.h / 2 + 1);
  ctx.fillStyle = '#9fd6a8';
  ctx.font = '16px sans-serif';
  ctx.fillText('Click PLAY AGAIN or press Space', VIEW_W / 2, 730);
}

function drawHints(ctx, match, input) {
  ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
  ctx.font = '16px sans-serif';
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  const ctrl = controlledPlayer(match);
  const hint = ctrl
    ? 'You: #' + ctrl.number + '  •  Space pass   •   Shift shoot   •   C sprint'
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
  drawBall(ctx, match.ball, time);
  drawConfetti(ctx, match);
  ctx.restore();

  drawScoreboard(ctx, match);
  if (match.phase === PHASE.MENU) drawMenu(ctx, match, time);
  else if (match.phase === PHASE.COUNTDOWN) drawCountdown(ctx, match);
  else if (match.phase === PHASE.GOAL) drawGoalBanner(ctx, match);
  else if (match.phase === PHASE.FULLTIME) drawFulltime(ctx, match, time);
  if (match.phase === PHASE.PLAY || match.phase === PHASE.COUNTDOWN) drawHints(ctx, match, input);
}
