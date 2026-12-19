// Flight game tuning and palette. World units are meters-like: x east, y altitude, z forward.
// The camera sits behind and above the plane (chase view) and projects the world to a 1280x720 view.

export const VIEW = { width: 1280, height: 720, fov: 620, near: 40 };

/** Fixed simulation step: 60 updates per second. */
export const STEP = 1 / 60;

export const PLANE = {
  startX: 0,
  startY: 120,
  startZ: 0,
  startSpeed: 160,
  minSpeed: 80,
  maxSpeed: 320,
  throttleStep: 90,
  pitchRate: 0.9,       // radians per second at full input
  turnRate: 1.1,        // radians per second at full input
  maxPitch: 0.55,
  minPitch: -0.55,
  lift: 52,             // altitude gain factor per speed/pitch
  gravity: 18,
  radius: 18,
};

export const CAMERA = {
  back: 140,
  up: 42,
  lookAhead: 220,
};

export const WORLD = {
  groundY: 0,
  maxAlt: 900,
  // Terrain: rolling hills. height = sum of waves.
};

export const RING = {
  radius: 55,
  thickness: 10,
  count: 18,
  spacing: 900,
  startZ: 900,
  points: 100,
};

export const RUNWAY = {
  x: 0,
  z: 0,
  length: 900,
  width: 90,
};

export const PALETTE = {
  skyTop: '#1a6fb5',
  skyBottom: '#b9dff7',
  haze: '#cfe7f5',
  groundFar: '#7a9b62',
  groundNear: '#5f8448',
  grid: 'rgba(255,255,255,0.08)',
  mountain: '#6b7f63',
  mountainFar: '#8ea08a',
  snow: '#eef5f8',
  runway: '#3f444a',
  runwayMark: '#e8edf2',
  ring: '#ffb347',
  ringActive: '#ffd36a',
  ringDone: '#6ad38a',
  plane: '#e7edf2',
  planeDark: '#8a97a6',
  planeAccent: '#ff6b4a',
  cockpit: '#1f2a33',
  text: '#eef4f8',
  muted: '#c9d7e3',
  hud: 'rgba(10, 20, 30, 0.45)',
  hudLine: 'rgba(180, 230, 255, 0.85)',
  warn: '#ff6b6b',
  shadow: 'rgba(0,0,0,0.25)',
};

export const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';
export const BEST_KEY = 'sky-runner.best';
