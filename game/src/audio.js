// Golden Boot Cup — all sound is synthesised with WebAudio. No audio files.
// Whistle (two tones), kick thump, crowd cheer (filtered noise swell),
// goal fanfare (little trumpet arpeggio) and the referee's full-time peeps.

let ctx = null;
let master = null;
let crowdGain = null;
let crowdOn = false;

export function initAudio() {
  try {
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = 0.5;
      master.connect(ctx.destination);
      // A looping crowd bed: brown-ish noise through a lowpass, kept quiet
      // until the match starts and louder while the crowd is excited.
      const len = ctx.sampleRate * 2;
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = buf.getChannelData(0);
      let last = 0;
      for (let i = 0; i < len; i++) {
        const white = Math.random() * 2 - 1;
        last = (last + 0.02 * white) / 1.02;
        data[i] = last * 3.2;
      }
      const src = ctx.createBufferSource();
      src.buffer = buf; src.loop = true;
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass'; filter.frequency.value = 420;
      crowdGain = ctx.createGain();
      crowdGain.gain.value = 0;
      src.connect(filter); filter.connect(crowdGain); crowdGain.connect(master);
      src.start();
    }
    if (ctx.state === 'suspended') void ctx.resume();
  } catch {
    // Audio is decoration: a headless or muted browser must never break the game.
  }
}

export function setCrowdLevel(level) {
  if (!ctx || !crowdGain) return;
  try {
    crowdGain.gain.setTargetAtTime(0.015 + level * 0.05, ctx.currentTime, 0.4);
    crowdOn = level > 0;
  } catch { /* ignore */ }
}

function tone(freq, dur, type, vol, when = 0, slideTo) {
  if (!ctx || !master) return;
  try {
    const t0 = ctx.currentTime + when;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type; osc.frequency.setValueAtTime(freq, t0);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(vol, t0 + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g); g.connect(master);
    osc.start(t0); osc.stop(t0 + dur + 0.05);
  } catch { /* ignore */ }
}

function noiseBurst(dur, vol, freq) {
  if (!ctx || !master) return;
  try {
    const len = Math.floor(ctx.sampleRate * dur);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass'; filter.frequency.value = freq; filter.Q.value = 0.7;
    const g = ctx.createGain();
    g.gain.value = vol;
    src.connect(filter); filter.connect(g); g.connect(master);
    src.start();
  } catch { /* ignore */ }
}

export function playWhistle(kind) {
  if (kind === 'kickoff') { tone(2350, 0.28, 'square', 0.16); tone(2350, 0.5, 'square', 0.16, 0.32); }
  else if (kind === 'fulltime') { tone(2350, 0.22, 'square', 0.16); tone(2350, 0.22, 'square', 0.16, 0.26); tone(2350, 0.55, 'square', 0.18, 0.52); }
  else { tone(2350, 0.3, 'square', 0.15); }
}

export function playKick(hard) {
  noiseBurst(0.09, hard ? 0.5 : 0.28, hard ? 300 : 480);
  tone(hard ? 130 : 170, 0.1, 'sine', hard ? 0.5 : 0.3, 0, 60);
}

export function playPass() {
  noiseBurst(0.06, 0.18, 700);
  tone(220, 0.07, 'sine', 0.18, 0, 110);
}

export function playCheer() {
  noiseBurst(1.6, 0.5, 900);
  noiseBurst(1.1, 0.35, 1400);
  // A little goal fanfare: C–E–G–C arpeggio on a square "trumpet".
  const notes = [523, 659, 784, 1047];
  notes.forEach((f, i) => tone(f, 0.34, 'square', 0.11, 0.12 + i * 0.13));
}

export function playClick() { tone(880, 0.06, 'sine', 0.15); }
export function playBounce() { tone(140, 0.06, 'sine', 0.12, 0, 70); }
export function playSave() { tone(320, 0.28, 'sawtooth', 0.1, 0, 110); tone(520, 0.16, 'sine', 0.12, 0.1); }
