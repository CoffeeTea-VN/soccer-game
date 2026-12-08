// Golden Boot Cup — pitch, team and match constants (one place for every number).
export const VIEW_W = 1280;
export const VIEW_H = 800;

// Pitch rectangle (the grass), goals sit on its left and right edges.
export const PITCH = { x: 90, y: 100, w: 1100, h: 600 };
export const GOAL = { halfWidth: 62, depth: 30 }; // mouth half-width and net depth, in px
export const GOAL_Y = PITCH.y + PITCH.h / 2;

export const MATCH_SECONDS = 180; // a 3-minute match, then a shootout if tied
export const TEAM_HOME = 0; // Saigon Stars, red — attacks to the right
export const TEAM_AWAY = 1; // Hanoi Hawks, blue — attacks to the left

export const TEAMS = [
  { name: 'SAIGON STARS', short: 'SGN', kit: '#d92626', trim: '#ffffff', dark: '#7d1010' },
  { name: 'HANOI HAWKS', short: 'HAN', kit: '#1d5fd6', trim: '#ffffff', dark: '#0d2f73' },
];

// Shirt names, in formation order (GK, DF, DF, FW, FW) — the event log,
// the goal banner and the Man of the Match line all use them.
export const PLAYER_NAMES = [
  ['Bao', 'Duc', 'Hai', 'Quang', 'Minh'],   // Saigon Stars
  ['Tuan', 'Nam', 'Phuc', 'An', 'Viet'],     // Hanoi Hawks
];

// Formation: [role, x fraction across the pitch, y fraction down it], home side.
// GK, two defenders, two forwards — mirrored for the away team.
export const FORMATION = [
  ['GK', 0.06, 0.50],
  ['DF', 0.24, 0.28],
  ['DF', 0.24, 0.72],
  ['FW', 0.55, 0.32],
  ['FW', 0.55, 0.68],
];

export const PLAYER_RADIUS = 17;
export const BALL_RADIUS = 11;

// Difficulty: picked on the menu, it scales the away team's AI — how hard
// they press, how tightly they mark, and how fast the keeper reacts.
// The home side (your team) plays the same on every level.
export const DIFFICULTY_ORDER = ['amateur', 'pro', 'legend'];
export const DIFFICULTY = {
  amateur: { label: 'AMATEUR', blurb: 'Relaxed defending', press: 0.78, mark: 0.72, gkReact: 640, gkRange: 190, aiShoot: 0.45 },
  pro: { label: 'PRO', blurb: 'A real contest', press: 0.92, mark: 0.9, gkReact: 520, gkRange: 260, aiShoot: 0.75 },
  legend: { label: 'LEGEND', blurb: 'Relentless pressing', press: 1.06, mark: 1.02, gkReact: 410, gkRange: 340, aiShoot: 1.0 },
};
export const WALK_SPEED = 250; // px per second
export const SPRINT_SPEED = 345;
export const SPRINT_DRAIN = 34; // stamina per second while sprinting
export const STAMINA_REGEN = 16; // stamina per second while not sprinting
export const BALL_FRICTION = 0.62; // ground friction, per second
export const BALL_BOUNCE = 0.45; // how much vertical speed survives a bounce
export const GRAVITY = 1500; // px/s^2 pulling the ball back down
export const PASS_SPEED = 560;
export const SHOT_SPEED = 920;
export const SHOT_CHARGE_MAX = 0.9; // seconds held to reach full power

export const KICKOFF_COUNTDOWN = 3; // seconds of "Ready..." before play
export const GOAL_CELEBRATION = 3.2; // seconds the GOAL! banner stays up

// Deterministic pseudo-random generator (mulberry32) so screenshots are reproducible.
export function makeRng(seed) {
  let a = seed >>> 0;
  return function rng() {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
