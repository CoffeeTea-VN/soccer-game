// Golden Boot Cup — keyboard and mouse input, one shared state object.
// Keys: WASD / arrows to move, Space or J to pass, Shift or K to shoot
// (hold to charge, release to strike), C or L to sprint. Mouse clicks menu buttons.

export function createInput() {
  return {
    up: false, down: false, left: false, right: false,
    sprint: false,
    passPressed: false, // consumed by the game loop each frame
    shootHeld: false,
    shootCharge: 0,
    shootReleased: false, // consumed by the game loop each frame
    diffPressed: null, // 'amateur' | 'pro' | 'legend' — consumed by the menu each frame
    mouseX: 0, mouseY: 0,
    clickX: null, clickY: null, // consumed by the game loop each frame
  };
}

const KEYMAP = {
  KeyW: 'up', ArrowUp: 'up',
  KeyS: 'down', ArrowDown: 'down',
  KeyA: 'left', ArrowLeft: 'left',
  KeyD: 'right', ArrowRight: 'right',
  KeyC: 'sprint', KeyL: 'sprint',
};

const DIFF_KEYS = { Digit1: 'amateur', Digit2: 'pro', Digit3: 'legend' };

function isShootKey(code) { return code === 'ShiftLeft' || code === 'ShiftRight' || code === 'KeyK'; }

export function attachInput(input, canvas, onFirstGesture) {
  let gestureFired = false;
  const fireGesture = () => {
    if (!gestureFired) { gestureFired = true; onFirstGesture(); }
  };

  window.addEventListener('keydown', (e) => {
    fireGesture();
    const field = KEYMAP[e.code];
    if (field) { input[field] = true; e.preventDefault(); return; }
    if (DIFF_KEYS[e.code]) {
      if (!e.repeat) input.diffPressed = DIFF_KEYS[e.code];
      e.preventDefault();
      return;
    }
    if (e.code === 'Space' || e.code === 'KeyJ') {
      if (!e.repeat) input.passPressed = true;
      e.preventDefault();
    }
    if (isShootKey(e.code)) {
      if (!e.repeat) { input.shootHeld = true; input.shootCharge = 0; }
      e.preventDefault();
    }
  });

  window.addEventListener('keyup', (e) => {
    const field = KEYMAP[e.code];
    if (field) { input[field] = false; return; }
    if (isShootKey(e.code)) {
      if (input.shootHeld) { input.shootReleased = true; input.shootHeld = false; }
    }
  });

  canvas.addEventListener('pointerdown', (e) => {
    fireGesture();
    const rect = canvas.getBoundingClientRect();
    input.mouseX = e.clientX - rect.left;
    input.mouseY = e.clientY - rect.top;
    input.clickX = input.mouseX;
    input.clickY = input.mouseY;
  });
  canvas.addEventListener('pointermove', (e) => {
    const rect = canvas.getBoundingClientRect();
    input.mouseX = e.clientX - rect.left;
    input.mouseY = e.clientY - rect.top;
  });
}

// Per-frame bookkeeping: grow the shot charge while the shoot key is held.
export function tickInput(input, dt) {
  if (input.shootHeld) input.shootCharge = Math.min(0.9, input.shootCharge + dt);
}

// Clear the one-frame flags after the game loop has read them.
export function endFrameInput(input) {
  input.passPressed = false;
  input.shootReleased = false;
  input.diffPressed = null;
  input.clickX = null;
  input.clickY = null;
}
