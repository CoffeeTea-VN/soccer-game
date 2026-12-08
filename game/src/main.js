// Golden Boot Cup — game loop, screen flow (menu → kick-off → play → full time),
// menu clicks, sound triggers and the scripted self-test (?selftest=1).

import { VIEW_W, VIEW_H, SHOT_CHARGE_MAX, PITCH, GOAL_Y } from './config.js';
import {
  createMatch, startMatch, updateMatch, controlledPlayer, passBall,
  shootBall, bestPassTarget, PHASE, formatClock, manOfTheMatch,
} from './world.js';
import { createInput, attachInput, tickInput, endFrameInput } from './input.js';
import { drawGame, MENU_BUTTON, AGAIN_BUTTON, DIFF_BUTTONS } from './render.js';
import { applyShot } from './shots.js';
import {
  initAudio, setCrowdLevel, playWhistle, playKick, playPass,
  playCheer, playClick, playBounce, playSave,
} from './audio.js';

const params = new URLSearchParams(location.search);
const seed = Number(params.get('seed') || 7) || 7;
const shotName = params.get('shot');
const selftest = params.get('selftest') === '1';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
canvas.width = VIEW_W;
canvas.height = VIEW_H;
const statusEl = document.getElementById('status');

const match = createMatch(seed);
const input = createInput();
let time = 0;
let lastTime = performance.now();
let seenEvents = 0;
let shotFrozen = false;

function fitCanvas() {
  const scale = Math.min(window.innerWidth / VIEW_W, window.innerHeight / VIEW_H);
  canvas.style.width = `${Math.floor(VIEW_W * scale)}px`;
  canvas.style.height = `${Math.floor(VIEW_H * scale)}px`;
  canvas.style.left = `${Math.floor((window.innerWidth - VIEW_W * scale) / 2)}px`;
  canvas.style.top = `${Math.floor((window.innerHeight - VIEW_H * scale) / 2)}px`;
}
window.addEventListener('resize', fitCanvas);
fitCanvas();

attachInput(input, canvas, () => initAudio());

function logicalClick() {
  if (input.clickX === null) return null;
  const rect = canvas.getBoundingClientRect();
  return {
    x: (input.clickX / rect.width) * VIEW_W,
    y: (input.clickY / rect.height) * VIEW_H,
  };
}

function inside(click, box) {
  return click && click.x >= box.x && click.x <= box.x + box.w
    && click.y >= box.y && click.y <= box.y + box.h;
}

function announce(text) {
  if (statusEl) statusEl.textContent = text;
  document.title = `Golden Boot Cup — ${text}`;
}

// Play the right sound for each new match event.
function drainEvents() {
  while (seenEvents < match.events.length) {
    const ev = match.events[seenEvents++];
    if (ev.kind === 'kickoff' || ev.kind === 'play') playWhistle('kickoff');
    else if (ev.kind === 'goal') { playCheer(); setCrowdLevel(1); }
    else if (ev.kind === 'shot') playKick(true);
    else if (ev.kind === 'pass') playPass();
    else if (ev.kind === 'post') playBounce();
    else if (ev.kind === 'save') playSave();
    else if (ev.kind === 'shootout') playWhistle();
    else if (ev.kind === 'fulltime') playWhistle('fulltime');
    announce(ev.text);
  }
  if (match.phase === PHASE.PLAY) setCrowdLevel(0.35 + match.crowdExcite * 0.65);
  else if (match.phase === PHASE.GOAL || match.phase === PHASE.FULLTIME || match.phase === PHASE.SHOOTOUT) setCrowdLevel(1);
  else setCrowdLevel(0.1);
}

function handleMenuInput() {
  const click = logicalClick();
  if (match.phase === PHASE.MENU) {
    // Difficulty first: a pill click or keys 1 / 2 / 3 pick the level.
    if (input.diffPressed) {
      match.difficulty = input.diffPressed;
      playClick();
    }
    for (const btn of DIFF_BUTTONS) {
      if (inside(click, btn) && match.difficulty !== btn.key) {
        match.difficulty = btn.key;
        playClick();
      }
    }
    if (inside(click, MENU_BUTTON) || input.passPressed) {
      playClick();
      startMatch(match);
      seenEvents = match.events.length;
    }
  } else if (match.phase === PHASE.FULLTIME && match.winner !== null) {
    if (inside(click, AGAIN_BUTTON) || input.passPressed) {
      playClick();
      startMatch(match);
      seenEvents = match.events.length;
    }
  }
}

function frame(now) {
  const dt = Math.min(0.05, (now - lastTime) / 1000 || 0.016);
  lastTime = now;
  time += dt;
  tickInput(input, dt);
  handleMenuInput();
  if (!shotFrozen) updateMatch(match, input, dt);
  drainEvents();
  drawGame(ctx, match, input, time);
  endFrameInput(input);
  requestAnimationFrame(frame);
}

// --- Scripted self-test -----------------------------------------------------
// Drives a whole match through the real update loop: kick-off, a pass, a shot
// on goal, the clock running out, and the full-time screen. Reports to the
// console and to document.title so a headless run can read the verdict.

function stepMatch(seconds, drive) {
  const steps = Math.ceil(seconds * 60);
  const blank = {
    up: false, down: false, left: false, right: false, sprint: false,
    passPressed: false, shootHeld: false, shootCharge: 0, shootReleased: false,
  };
  for (let i = 0; i < steps; i++) {
    if (drive) drive(blank, i);
    updateMatch(match, blank, 1 / 60);
    endFrameInput(blank);
    if (match.phase === PHASE.FULLTIME && match.winner !== null) break;
  }
}

function runSelftest() {
  const log = [];
  const check = (name, ok) => { log.push(`${ok ? 'PASS' : 'FAIL'} ${name}`); return ok; };
  let ok = true;
  try {
    startMatch(match);
    ok = check('match starts in countdown', match.phase === PHASE.COUNTDOWN) && ok;
    stepMatch(3.5);
    ok = check('countdown reaches play', match.phase === PHASE.PLAY) && ok;

    // Difficulty: switching levels never breaks the match, and the pass
    // hint always names a teammate.
    match.difficulty = 'legend';
    stepMatch(0.5);
    ok = check('difficulty legend runs', match.phase === PHASE.PLAY && match.difficulty === 'legend') && ok;
    match.difficulty = 'amateur';
    stepMatch(0.5);
    ok = check('difficulty amateur runs', match.phase === PHASE.PLAY && match.difficulty === 'amateur') && ok;
    match.difficulty = 'pro';
    const hintTarget = bestPassTarget(match, controlledPlayer(match));
    ok = check('pass hint names a teammate', !!hintTarget && hintTarget.team === 0 && hintTarget !== controlledPlayer(match)) && ok;

    // Pass: put the ball at the controlled player's feet, pass, let it travel.
    const ctrl = controlledPlayer(match);
    match.ball.x = ctrl.x + 20; match.ball.y = ctrl.y;
    match.ball.vx = 0; match.ball.vy = 0; match.ball.z = 0;
    const before = match.events.length;
    passBall(match, ctrl);
    stepMatch(1.2);
    ok = check('pass travels to a teammate', match.events.length > before) && ok;

    // Regression 7 (v3 bug): a pass or shot issued during LIVE play used
    // to die on the kick frame — the dribble glue snapped the ball back to
    // the kicker's feet, so no live pass ever flew and no live shot ever
    // reached the goal. Both must fly now.
    const liveCtrl = controlledPlayer(match);
    liveCtrl.kickCooldown = 0;
    match.ball.x = liveCtrl.x + 20; match.ball.y = liveCtrl.y;
    match.ball.vx = 0; match.ball.vy = 0; match.ball.z = 0;
    const liveStart = { x: match.ball.x, y: match.ball.y };
    const livePass = {
      up: false, down: false, left: false, right: false, sprint: false,
      passPressed: true, shootHeld: false, shootCharge: 0, shootReleased: false,
    };
    updateMatch(match, livePass, 1 / 60);
    const livePassSpeed = Math.hypot(match.ball.vx, match.ball.vy);
    ok = check('live pass leaves the passer’s feet', livePassSpeed > 250 && match.ball.z > 0) && ok;
    stepMatch(0.8);
    ok = check('live pass travels toward the receiver',
      Math.hypot(match.ball.x - liveStart.x, match.ball.y - liveStart.y) > 80) && ok;
    const shooter = match.players[3]; // Quang, as in the shot loop below
    shooter.x = 950; shooter.y = GOAL_Y; shooter.kickCooldown = 0;
    match.ball.x = shooter.x + 20; match.ball.y = shooter.y;
    match.ball.vx = 0; match.ball.vy = 0; match.ball.z = 0;
    const liveShot = {
      up: false, down: false, left: false, right: false, sprint: false,
      passPressed: false, shootHeld: false, shootCharge: SHOT_CHARGE_MAX, shootReleased: true,
    };
    updateMatch(match, liveShot, 1 / 60);
    const liveShotSpeed = Math.hypot(match.ball.vx, match.ball.vy);
    ok = check('live shot flies at the goal', liveShotSpeed > 500) && ok;

    // Shot: place a forward close to goal and strike; repeat until a goal lands.
    let scored = false;
    for (let attempt = 0; attempt < 4 && !scored; attempt++) {
      const fw = match.players[3]; // home forward #4
      fw.x = 950 + attempt * 20; fw.y = 400 - attempt * 30; fw.kickCooldown = 0;
      match.ball.x = fw.x + 20; match.ball.y = fw.y;
      match.ball.vx = 0; match.ball.vy = 0; match.ball.z = 0;
      match.ball.lastTouch = 0;
      shootBall(match, fw, SHOT_CHARGE_MAX);
      stepMatch(2.5);
      if (match.score[0] > 0) scored = true;
      if (match.phase === PHASE.GOAL) stepMatch(3.5); // let the celebration finish
      if (match.phase === PHASE.COUNTDOWN) stepMatch(1.5);
    }
    ok = check('shot scores a goal', scored && match.score[0] > 0) && ok;

    // Through ball: hold C (sprint) while passing and the ball is lofted
    // into space ahead of the receiver, not at their feet.
    const ctrl2 = controlledPlayer(match);
    match.ball.x = ctrl2.x + 20; match.ball.y = ctrl2.y;
    match.ball.vx = 0; match.ball.vy = 0; match.ball.z = 0;
    const passBefore = match.events.length;
    passBall(match, ctrl2, true);
    ok = check('through ball is lofted into space',
      match.events.length > passBefore
      && match.events[match.events.length - 1].text.includes('through ball')
      && match.ball.vz > 150) && ok;
    stepMatch(1.0);

    // Stats: the shots and passes above were counted, and the scorer leads
    // the Man of the Match race.
    ok = check('stats count shots and passes',
      match.stats.shots[0] > 0 && match.stats.passes[0] > 0) && ok;
    ok = check('man of the match names the scorer',
      manOfTheMatch(match) !== null && manOfTheMatch(match).name === 'Quang') && ok;

    // Regression 3 (v3 bug): confetti from the goal above used to freeze
    // mid-air once play resumed — it must keep falling while the match runs.
    const confettiY0 = match.confetti.reduce((s, c) => s + c.y, 0);
    const confettiN0 = match.confetti.length;
    stepMatch(1.0);
    ok = check('confetti keeps falling during play',
      confettiN0 > 0
      && (match.confetti.reduce((s, c) => s + c.y, 0) > confettiY0
        || match.confetti.length < confettiN0)) && ok;

    // Regression 1 (v2 bug): the ball goes out behind the LEFT line off an
    // away touch — the goal kick must go to Saigon, who defend that goal.
    match.ball.x = PITCH.x - 10; match.ball.y = GOAL_Y + 200;
    match.ball.z = 0; match.ball.vx = -300; match.ball.vy = 0; match.ball.vz = 0;
    match.ball.lastTouch = 1;
    stepMatch(1.0);
    ok = check('goal kick goes to the defending team',
      match.events[match.events.length - 1].text === 'Goal kick to SAIGON STARS.') && ok;

    // Regression 2 (v2 bug): a shot over the bar, inside the mouth, used to
    // drop below the bar behind the line and count as a phantom goal.
    const scoreBefore = match.score[0] + match.score[1];
    match.ball.x = PITCH.x + 40; match.ball.y = GOAL_Y;
    match.ball.z = 150; match.ball.vx = -900; match.ball.vy = 0; match.ball.vz = 0;
    match.ball.lastTouch = 0;
    stepMatch(2.0);
    ok = check('over-the-bar shot is a goal kick, not a goal',
      match.score[0] + match.score[1] === scoreBefore
      && match.events.some((e) => e.kind === 'restart' && e.text.includes('Goal kick'))) && ok;

    // Regression 4 (v3 bug): a still ball behind the goal line, outside the
    // mouth, used to stay in play in the strip between the line and the
    // back of the net. It is out at once now — a corner off the home touch.
    match.ball.x = PITCH.x - 20; match.ball.y = GOAL_Y + 200;
    match.ball.z = 0; match.ball.vx = 0; match.ball.vy = 0; match.ball.vz = 0;
    match.ball.lastTouch = 0;
    stepMatch(0.1);
    ok = check('ball at rest behind the goal line is out at once',
      match.events[match.events.length - 1].text === 'Corner to HANOI HAWKS.') && ok;

    // Regression 5 (v3 bug): a goalkeeper who trapped the ball used to
    // stand on it forever. He holds it for a beat, then punts it upfield.
    const awayGk = match.players[5];
    match.ball.x = awayGk.x + 10; match.ball.y = awayGk.y;
    match.ball.z = 0; match.ball.vx = 0; match.ball.vy = 0; match.ball.vz = 0;
    match.ball.lastTouch = 1;
    stepMatch(1.5);
    ok = check('goalkeeper distributes a trapped ball',
      match.events.some((e) => e.kind === 'pass' && e.text.includes('Tuan'))) && ok;

    // Run the clock out on a tied match: park the ball at the centre and
    // keep everyone from kicking, so nothing can change the 1-1 scoreline.
    match.score = [1, 1];
    match.ball.x = PITCH.x + PITCH.w / 2; match.ball.y = GOAL_Y;
    match.ball.z = 0; match.ball.vx = 0; match.ball.vy = 0; match.ball.vz = 0;
    for (const p of match.players) p.kickCooldown = 5;
    match.clock = 1.5;
    for (let i = 0; i < 12 && match.phase !== PHASE.FULLTIME; i++) stepMatch(1);
    ok = check('clock reaches full time', match.phase === PHASE.FULLTIME) && ok;
    ok = check('tied full time shows the draw screen',
      match.phase === PHASE.FULLTIME && match.winner === null) && ok;
    stepMatch(3.5); // the draw screen gets its 3 seconds
    ok = check('tie goes to a penalty shootout', match.phase === PHASE.SHOOTOUT) && ok;
    // Regression 6 (v3 bug): a shootout kick that is never taken used to
    // wait forever once its 30s aim timer ran out — it is taken for the
    // player now, with the aim as it stands.
    stepMatch(31);
    ok = check('shootout auto-kicks after the aim timer',
      match.shootout && match.shootout.home.length >= 1) && ok;
    // Drive the shootout to a decision: strike whenever it is our kick.
    const driveShootout = (blank) => {
      if (match.phase === PHASE.SHOOTOUT && match.shootout
        && match.shootout.stage === 'aim' && match.shootout.turn === 0) {
        blank.shootReleased = true;
      }
    };
    let decided = false;
    for (let i = 0; i < 100 && !decided; i++) {
      stepMatch(0.5, driveShootout);
      if (match.phase === PHASE.FULLTIME && match.winner !== null) decided = true;
    }
    ok = check('shootout decides a winner', decided) && ok;
    ok = check('shootout tally is recorded',
      match.shootout && match.shootout.home.length + match.shootout.away.length >= 5) && ok;
    ok = check('no phase is stuck', ['menu', 'countdown', 'play', 'goal', 'shootout', 'fulltime'].includes(match.phase)) && ok;
  } catch (err) {
    log.push(`FAIL exception: ${err && err.message}`);
    ok = false;
  }
  const summary = `SELFTEST ${ok ? 'PASS' : 'FAIL'} score=${match.score[0]}-${match.score[1]} phase=${match.phase} events=${match.events.length} | ${log.join(' | ')}`;
  console.log(summary);
  document.title = summary;
  drawGame(ctx, match, input, 1.234);
}

// --- Boot -------------------------------------------------------------------

if (shotName) {
  // A screenshot scene: build it once, freeze the clock, render one frame.
  const known = applyShot(match, shotName);
  seenEvents = match.events.length;
  shotFrozen = true;
  time = 1.234;
  drawGame(ctx, match, input, time);
  document.title = known ? `Golden Boot Cup — shot ${shotName}` : 'Golden Boot Cup — unknown shot';
  if (!known) console.error(`unknown shot: ${shotName}`);
} else if (selftest) {
  runSelftest();
} else {
  match.phase = PHASE.MENU;
  announce('press Space or click Kick Off');
  requestAnimationFrame(frame);
}
