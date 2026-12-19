// Flight simulation. The plane flies forward through a valley of hills, through target rings.
// The world is deterministic for a given seed: ring placement uses the seeded random.
// Coordinates: x east/west, y altitude up, z forward.

import { PLANE, WORLD, RING, RUNWAY } from './config.js';

export const EVENT_RING = 1;
export const EVENT_CRASH = 2;
export const EVENT_FINISH = 4;

export function clamp(value, min, max) {
  return value < min ? min : value > max ? max : value;
}

export function lerp(a, b, t) {
  return a + (b - a) * t;
}

/** Terrain height at world (x,z). Gentle hills plus a few ridges, flat near the runway. */
export function terrainHeight(x, z) {
  // Keep the runway area flat.
  const dz = Math.abs(z - RUNWAY.z);
  const dx = Math.abs(x - RUNWAY.x);
  const runwayFlat = dz < RUNWAY.length * 0.7 && dx < RUNWAY.width * 2.5;
  if (runwayFlat) return 0;
  const base = 18
    + Math.sin(z * 0.0022) * 28
    + Math.cos(x * 0.0031 + z * 0.0013) * 24
    + Math.sin(x * 0.0017 - z * 0.0028) * 18;
  const ridge = Math.max(0, Math.sin(z * 0.0011 + 0.7) * 70 + Math.cos(x * 0.0024) * 30 - 20);
  const bump = Math.max(0, Math.sin(x * 0.006 + z * 0.004) * 18);
  // Fade in away from runway.
  const fade = clamp((dz - RUNWAY.length * 0.4) / 800, 0, 1);
  return Math.max(0, (base + ridge * 0.55 + bump) * fade);
}

function makeRings(rand) {
  const rings = [];
  for (let i = 0; i < RING.count; i += 1) {
    const z = RING.startZ + i * RING.spacing;
    // A gentle S-course with rising/falling altitude.
    const lane = Math.sin(i * 0.55) * 260 + (rand() - 0.5) * 80;
    const y = 140 + (i % 3) * 45 + Math.sin(i * 0.7) * 50;
    const minY = terrainHeight(lane, z) + 90;
    rings.push({
      x: lane,
      y: Math.max(minY, y),
      z,
      radius: RING.radius,
      passed: false,
      missed: false,
    });
  }
  return rings;
}

export function createWorld(rand) {
  const state = {
    plane: { x: 0, y: 0, z: 0, heading: 0, pitch: 0, speed: 0, throttle: 0 },
    rings: [],
    score: 0,
    passed: 0,
    total: RING.count,
    time: 0,
    crashed: false,
    finished: false,
    message: '',
    messageAge: 99,
  };

  function reset() {
    const p = state.plane;
    p.x = PLANE.startX;
    p.y = PLANE.startY;
    p.z = PLANE.startZ;
    p.heading = 0;
    p.pitch = 0.02;
    p.speed = PLANE.startSpeed;
    p.throttle = 0.62;
    state.rings = makeRings(rand);
    state.score = 0;
    state.passed = 0;
    state.total = RING.count;
    state.time = 0;
    state.crashed = false;
    state.finished = false;
    state.message = '';
    state.messageAge = 99;
  }

  function emit(message) {
    state.message = message;
    state.messageAge = 0;
  }

  /**
   * Advance one fixed step. control: {turn,pitch,throttle} each in [-1,1].
   * idle=true drifts the plane gently (title screen). Returns EVENT_* flags.
   */
  function step(dt, control, idle) {
    let events = 0;
    const p = state.plane;
    state.time += dt;
    state.messageAge += dt;

    const turnInput = idle ? Math.sin(state.time * 0.35) * 0.25 : control.turn;
    const pitchInput = idle ? Math.sin(state.time * 0.6) * 0.18 : control.pitch;
    const throttleInput = idle ? 0 : control.throttle;

    // Throttle and speed.
    p.throttle = clamp(p.throttle + throttleInput * dt * 0.55, 0, 1);
    const targetSpeed = PLANE.minSpeed + (PLANE.maxSpeed - PLANE.minSpeed) * p.throttle;
    p.speed += clamp(targetSpeed - p.speed, -40 * dt, 40 * dt);

    // Attitude.
    p.pitch = clamp(p.pitch + pitchInput * PLANE.pitchRate * dt, PLANE.minPitch, PLANE.maxPitch);
    // Gentle auto-level when no input.
    if (pitchInput === 0 && !idle) p.pitch *= (1 - 0.8 * dt);
    p.heading += turnInput * PLANE.turnRate * dt * (0.7 + 0.3 * (p.speed / PLANE.maxSpeed));

    // Movement.
    const climb = Math.sin(p.pitch) * p.speed * 0.55;
    const forward = Math.cos(p.pitch) * p.speed;
    p.x += Math.sin(p.heading) * forward * dt;
    p.z += Math.cos(p.heading) * forward * dt;
    p.y += climb * dt;
    // Natural lift/drag feel: too slow loses altitude.
    const lift = (p.speed - 120) * 0.06;
    p.y += lift * dt;
    p.y = clamp(p.y, 1, WORLD.maxAlt);

    if (!idle) {
      // Ring checks.
      for (let i = 0; i < state.rings.length; i += 1) {
        const ring = state.rings[i];
        if (ring.passed || ring.missed) continue;
        const dz = ring.z - p.z;
        // Count when the plane crosses the ring plane.
        if (dz < -20) {
          const dx = p.x - ring.x;
          const dy = p.y - ring.y;
          const dist = Math.sqrt(dx * dx + dy * dy);
          if (dist < ring.radius + PLANE.radius) {
            ring.passed = true;
            state.passed += 1;
            state.score += RING.points;
            events |= EVENT_RING;
            emit(`Ring ${state.passed}/${state.total} +${RING.points}`);
          } else if (Math.abs(dz) < 180) {
            ring.missed = true;
          }
        } else if (dz < 0 && Math.abs(p.x - ring.x) > ring.radius + 120) {
          ring.missed = true;
        }
      }

      if (state.passed >= state.total && !state.finished) {
        state.finished = true;
        events |= EVENT_FINISH;
        emit('Course complete!');
      }

      // Terrain / ground collision.
      const ground = terrainHeight(p.x, p.z);
      if (p.y <= ground + 8) {
        p.y = ground + 8;
        // Hard crash unless gently touching near runway start at low pitch.
        const nearRunway = Math.abs(p.x - RUNWAY.x) < RUNWAY.width && p.z < RUNWAY.length && p.z > -120;
        const gentle = p.speed < 140 && Math.abs(p.pitch) < 0.25;
        if (!(nearRunway && gentle)) {
          state.crashed = true;
          events |= EVENT_CRASH;
          emit('Crashed!');
        } else {
          // settle on runway
          p.y = Math.max(p.y, 10);
          p.pitch = Math.max(p.pitch, 0);
        }
      }
    } else {
      // Idle demo: keep above terrain.
      const ground = terrainHeight(p.x, p.z);
      if (p.y < ground + 120) p.y = ground + 120;
    }

    return events;
  }

  reset();
  // Place the plane nicely for the title/demo.
  state.plane.y = 180;
  state.plane.z = -200;
  state.plane.speed = 170;

  return { state, step, reset };
}
