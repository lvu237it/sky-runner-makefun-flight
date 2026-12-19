// Staged scenes for screenshots. The URL ?shot=start|play|end&seed=N drives this: main.js
// builds the world with that seed, calls stageShot, paints it twice and sets window.__shotReady.

import { SCREEN_OVER, SCREEN_PLAY, SCREEN_TITLE } from './render.js';
import { terrainHeight } from './world.js';

/** Advance the sim n fixed steps with a constant control. */
function advance(world, steps, control, idle) {
  for (let i = 0; i < steps; i += 1) world.step(1 / 60, control, idle);
}

const SCENES = {
  start(world) {
    world.reset();
    world.state.plane.z = -260;
    world.state.plane.y = 170;
    world.state.plane.x = -40;
    world.state.plane.heading = 0.08;
    world.state.plane.pitch = 0.03;
    world.state.plane.speed = 165;
    world.state._turnVisual = 0.05;
    // settle the title demo a bit
    advance(world, 40, { turn: 0, pitch: 0, throttle: 0 }, true);
    return { screen: SCREEN_TITLE, best: 700 };
  },

  play(world) {
    world.reset();
    world.state._turnVisual = 0;
    // Take off and fly toward first ring with a gentle turn so terrain/ring are visible.
    advance(world, 90, { turn: 0, pitch: 0.18, throttle: 1 }, false);
    advance(world, 120, { turn: 0.18, pitch: 0.04, throttle: 0.6 }, false);
    advance(world, 80, { turn: -0.05, pitch: -0.02, throttle: 0.2 }, false);
    // Make sure we have a nice score/moment and the plane is still flying.
    world.state.crashed = false;
    world.state.finished = false;
    world.state.score = 200;
    world.state.passed = 2;
    world.state.rings[0].passed = true;
    world.state.rings[1].passed = true;
    world.state.message = 'Ring 2/18 +100';
    world.state.messageAge = 0.4;
    world.state._turnVisual = -0.08;
    // Keep the plane safely above terrain for the screenshot frame.
    const ground = terrainHeight(world.state.plane.x, world.state.plane.z);
    if (world.state.plane.y < ground + 120) world.state.plane.y = ground + 160;
    return { screen: SCREEN_PLAY, best: 700 };
  },

  end(world) {
    world.reset();
    // Simulate a short flight then crash.
    advance(world, 100, { turn: 0, pitch: 0.15, throttle: 1 }, false);
    advance(world, 120, { turn: 0.25, pitch: -0.15, throttle: 0.2 }, false);
    world.state.crashed = true;
    world.state.score = 400;
    world.state.passed = 4;
    for (let i = 0; i < 4 && i < world.state.rings.length; i += 1) world.state.rings[i].passed = true;
    world.state.message = 'Crashed!';
    world.state.messageAge = 0.5;
    world.state._turnVisual = 0.1;
    return { screen: SCREEN_OVER, best: 900 };
  },
};

/**
 * Put the world into a named screenshot scene and return { screen, best } for the renderer.
 * Unknown names fall back to the start screen.
 */
export function stageShot(name, world) {
  const build = SCENES[name] || SCENES.start;
  return build(world);
}


