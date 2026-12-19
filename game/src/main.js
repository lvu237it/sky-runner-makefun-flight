// Boot and frame loop. Input is read each frame, the flight sim advances in fixed 1/60 s steps,
// and the chase camera renders the scene. Screens: title, play, paused, game over.
//
// ?seed=N fixes the ring course. ?shot=start|play|end (with &seed=N) stages that scene,
// paints it twice and sets window.__shotReady for a screenshot.
import { STEP, BEST_KEY } from './config.js';
import { createRandom } from './random.js';
import { createWorld, EVENT_CRASH, EVENT_FINISH, EVENT_RING } from './world.js';
import { ACTION_CONFIRM, ACTION_PAUSE, createInput } from './input.js';
import { createRenderer, SCREEN_OVER, SCREEN_PAUSED, SCREEN_PLAY, SCREEN_TITLE } from './render.js';
import { stageShot } from './shots.js';

/** Longest frame to catch up; a longer stall (hidden tab) is dropped, not replayed. */
const MAX_FRAME = 0.25;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const world = createWorld(createRandom(seed));
const renderer = createRenderer(canvas);

function readBest() {
  try { return Number.parseInt(window.localStorage.getItem(BEST_KEY) ?? '0', 10) || 0; } catch { return 0; }
}
function saveBest(value) {
  try { window.localStorage.setItem(BEST_KEY, String(value)); } catch { /* storage may be unavailable */ }
}

function runShot(name) {
  const scene = stageShot(name, world);
  let painted = 0;
  function paint() {
    renderer.draw(world.state, scene.screen, scene.best);
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

function runGame() {
  const input = createInput(canvas);
  let screen = SCREEN_TITLE;
  let best = readBest();
  let accumulator = 0;
  let last = performance.now();
  let turnVisual = 0;

  function announce(message) { status.textContent = message; }

  function startGame() {
    world.reset();
    accumulator = 0;
    turnVisual = 0;
    world.state._turnVisual = 0;
    screen = SCREEN_PLAY;
    announce('Flying. Follow the rings. W/S pitch, A/D turn, Shift/Ctrl throttle.');
  }

  function endGame(reason) {
    screen = SCREEN_OVER;
    if (world.state.score > best) {
      best = world.state.score;
      saveBest(best);
    }
    announce(`${reason} Score ${world.state.score}. Best ${best}.`);
  }

  function handleActions() {
    const actions = input.takeActions();
    if (actions & ACTION_CONFIRM && (screen === SCREEN_TITLE || screen === SCREEN_OVER)) startGame();
    else if (actions & ACTION_PAUSE && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    } else if (actions & (ACTION_PAUSE | ACTION_CONFIRM) && screen === SCREEN_PAUSED) {
      screen = SCREEN_PLAY;
      announce('Resumed.');
    }
  }

  function step() {
    const control = { turn: input.turn(), pitch: input.pitch(), throttle: input.throttle() };
    // Smooth visual bank for the chase-plane model.
    turnVisual += (clamp(control.turn, -1, 1) * 0.55 - turnVisual) * 0.12;
    world.state._turnVisual = turnVisual;

    if (screen === SCREEN_TITLE) {
      world.step(STEP, { turn: 0, pitch: 0, throttle: 0 }, true);
      return;
    }
    const events = world.step(STEP, control, false);
    if (events & EVENT_CRASH) endGame('Crashed.');
    else if (events & EVENT_FINISH) endGame('Course complete.');
    else if (events & EVENT_RING) announce(`Ring ${world.state.passed} of ${world.state.total}. Score ${world.state.score}.`);
  }

  function clamp(v, min, max) { return v < min ? min : v > max ? max : v; }

  function frame(now) {
    requestAnimationFrame(frame);
    accumulator += Math.min((now - last) / 1000, MAX_FRAME);
    last = now;
    handleActions();
    if (screen === SCREEN_TITLE || screen === SCREEN_PLAY) {
      while (accumulator >= STEP && (screen === SCREEN_TITLE || screen === SCREEN_PLAY)) {
        step();
        accumulator -= STEP;
      }
    } else {
      accumulator = 0;
      // keep visual settled when paused/over
      world.state._turnVisual = turnVisual * 0.9;
    }
    renderer.draw(world.state, screen, best);
  }

  document.addEventListener('visibilitychange', () => {
    if (document.hidden && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    }
  });

  announce('Sky Runner. Press Space or Enter to take off.');
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();
