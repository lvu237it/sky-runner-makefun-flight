// Keyboard and pointer input. Held keys steer the plane; one-shot presses (start/restart, pause)
// are queued as bit flags and consumed once by the loop so a press between frames is never lost.

export const ACTION_CONFIRM = 1;
export const ACTION_PAUSE = 2;

const LEFT = new Set(['ArrowLeft', 'KeyA']);
const RIGHT = new Set(['ArrowRight', 'KeyD']);
const UP = new Set(['ArrowUp', 'KeyW']);
const DOWN = new Set(['ArrowDown', 'KeyS']);
const FASTER = new Set(['ShiftLeft', 'ShiftRight', 'KeyE']);
const SLOWER = new Set(['ControlLeft', 'ControlRight', 'KeyQ']);
const CONFIRM = new Set(['Space', 'Enter', 'KeyN']);
const PAUSE = new Set(['KeyP', 'Escape']);

export function createInput(target) {
  let left = false;
  let right = false;
  let up = false;
  let down = false;
  let faster = false;
  let slower = false;
  let actions = 0;
  let pointerDir = 0;

  window.addEventListener('keydown', (event) => {
    if (LEFT.has(event.code)) left = true;
    else if (RIGHT.has(event.code)) right = true;
    else if (UP.has(event.code)) up = true;
    else if (DOWN.has(event.code)) down = true;
    else if (FASTER.has(event.code)) faster = true;
    else if (SLOWER.has(event.code)) slower = true;
    else if (CONFIRM.has(event.code)) { if (!event.repeat) actions |= ACTION_CONFIRM; }
    else if (PAUSE.has(event.code)) { if (!event.repeat) actions |= ACTION_PAUSE; }
    else return;
    event.preventDefault();
  });
  window.addEventListener('keyup', (event) => {
    if (LEFT.has(event.code)) left = false;
    else if (RIGHT.has(event.code)) right = false;
    else if (UP.has(event.code)) up = false;
    else if (DOWN.has(event.code)) down = false;
    else if (FASTER.has(event.code)) faster = false;
    else if (SLOWER.has(event.code)) slower = false;
  });
  // A key released while the tab is hidden never sends keyup: clear everything on blur.
  window.addEventListener('blur', () => {
    left = false; right = false; up = false; down = false; faster = false; slower = false; pointerDir = 0;
  });
  target.addEventListener('pointerdown', (event) => {
    actions |= ACTION_CONFIRM;
    const rect = target.getBoundingClientRect();
    const x = (event.clientX - rect.left) / Math.max(1, rect.width);
    pointerDir = x < 0.35 ? -1 : x > 0.65 ? 1 : 0;
  });
  target.addEventListener('pointerup', () => { pointerDir = 0; });
  target.addEventListener('pointerleave', () => { pointerDir = 0; });

  return {
    /** -1 left, 1 right. */
    turn() { return (right ? 1 : 0) - (left ? 1 : 0) || pointerDir; },
    /** -1 pitch down (dive), 1 pitch up (climb). */
    pitch() { return (up ? 1 : 0) - (down ? 1 : 0); },
    /** -1 slower, 1 faster. */
    throttle() { return (faster ? 1 : 0) - (slower ? 1 : 0); },
    /** One-shot presses since the last call, as ACTION_* flags. */
    takeActions() { const taken = actions; actions = 0; return taken; },
  };
}
