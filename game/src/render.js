// Rendering: chase-view 3D projection onto a 1280x720 canvas. Draws sky, mountains, terrain grid,
// runway, target rings, the player's aircraft, and a flight HUD. No external assets.

import { VIEW, CAMERA, PLANE, RUNWAY, RING, WORLD, PALETTE, FONT } from './config.js';
import { terrainHeight, clamp, lerp } from './world.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_OVER = 'over';

function cached(prefix, digits) {
  let value = NaN;
  let text = '';
  return function fmt(next) {
    const v = digits === 0 ? Math.round(next) : Math.round(next * 10) / 10;
    if (v !== value) { value = v; text = prefix + (digits === 0 ? String(v) : v.toFixed(digits)); }
    return text;
  };
}

export function createRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  const view = { scale: 1, x: 0, y: 0, dpr: 1 };

  function resize() {
    const ratio = window.devicePixelRatio || 1;
    const width = Math.round(window.innerWidth * ratio);
    const height = Math.round(window.innerHeight * ratio);
    canvas.width = width;
    canvas.height = height;
    view.scale = Math.min(width / VIEW.width, height / VIEW.height);
    view.x = (width - VIEW.width * view.scale) / 2;
    view.y = (height - VIEW.height * view.scale) / 2;
    view.dpr = ratio;
  }

  function setFont(size, weight) {
    ctx.font = `${weight || 400} ${size}px ${FONT}`;
  }

  function text(value, x, y, size, color, align, baseline, weight) {
    setFont(size, weight);
    ctx.fillStyle = color;
    ctx.textAlign = align || 'left';
    ctx.textBaseline = baseline || 'alphabetic';
    ctx.fillText(value, x, y);
  }

  // Camera basis from plane state.
  function cameraFor(plane) {
    const cosH = Math.cos(plane.heading);
    const sinH = Math.sin(plane.heading);
    const cosP = Math.cos(plane.pitch * 0.5);
    const sinP = Math.sin(plane.pitch * 0.5);
    const back = CAMERA.back;
    const up = CAMERA.up;
    const cx = plane.x - sinH * back * cosP;
    const cz = plane.z - cosH * back * cosP;
    const cy = plane.y + up - sinP * back * 0.4;
    // look-at point ahead of plane
    const lx = plane.x + sinH * CAMERA.lookAhead;
    const lz = plane.z + cosH * CAMERA.lookAhead;
    const ly = plane.y + sinP * CAMERA.lookAhead * 0.4 + 10;
    return { x: cx, y: Math.max(cy, terrainHeight(cx, cz) + 25), z: cz, lx, ly, lz, cosH, sinH };
  }

  function project(wx, wy, wz, cam) {
    // Translate to camera
    const dx = wx - cam.x;
    const dy = wy - cam.y;
    const dz = wz - cam.z;
    // Rotate by camera heading (camera looks along +heading)
    const rx = dx * cam.cosH - dz * cam.sinH;
    const rz = dx * cam.sinH + dz * cam.cosH;
    // Pitch camera slightly toward look point
    const pitchCam = Math.atan2(cam.ly - cam.y, CAMERA.lookAhead + CAMERA.back);
    const cosC = Math.cos(-pitchCam);
    const sinC = Math.sin(-pitchCam);
    const ry = dy * cosC - rz * sinC;
    const rz2 = dy * sinC + rz * cosC;
    if (rz2 <= VIEW.near) return null;
    const scale = VIEW.fov / rz2;
    return { x: VIEW.width / 2 + rx * scale, y: VIEW.height * 0.52 - ry * scale, z: rz2, scale };
  }

  function drawSkyAndGround(cam) {
    // Sky gradient
    const g = ctx.createLinearGradient(0, 0, 0, VIEW.height);
    g.addColorStop(0, PALETTE.skyTop);
    g.addColorStop(0.55, PALETTE.skyBottom);
    g.addColorStop(0.551, PALETTE.groundFar);
    g.addColorStop(1, PALETTE.groundNear);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, VIEW.width, VIEW.height);

    // Distant mountains silhouette
    ctx.fillStyle = PALETTE.mountainFar;
    ctx.beginPath();
    ctx.moveTo(0, VIEW.height * 0.56);
    for (let sx = 0; sx <= VIEW.width; sx += 24) {
      const worldX = cam.x + (sx - VIEW.width / 2) * 4 + cam.sinH * 3500;
      const worldZ = cam.z + cam.cosH * 3500 + (sx - VIEW.width / 2) * cam.sinH * 0.5;
      const h = 70 + Math.max(0, Math.sin(worldX * 0.0012) * 90 + Math.cos(worldZ * 0.001) * 70);
      const sy = VIEW.height * 0.56 - h * 0.45;
      ctx.lineTo(sx, sy);
    }
    ctx.lineTo(VIEW.width, VIEW.height * 0.56);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = PALETTE.mountain;
    ctx.beginPath();
    ctx.moveTo(0, VIEW.height * 0.58);
    for (let sx = 0; sx <= VIEW.width; sx += 20) {
      const worldX = cam.x + (sx - VIEW.width / 2) * 2.2 + cam.sinH * 1800;
      const worldZ = cam.z + cam.cosH * 1800;
      const h = 40 + Math.max(0, Math.sin(worldX * 0.002 + 1.2) * 55 + Math.cos(worldZ * 0.0016 + 0.4) * 45);
      const sy = VIEW.height * 0.58 - h * 0.35;
      ctx.lineTo(sx, sy);
    }
    ctx.lineTo(VIEW.width, VIEW.height * 0.58);
    ctx.closePath();
    ctx.fill();
  }

  function drawTerrain(cam) {
    // Ground grid in perspective: sample points ahead of camera.
    const stepZ = 160;
    const stepX = 160;
    const forward = 2600;
    const side = 1400;
    const baseZ = Math.floor(cam.z / stepZ) * stepZ;
    const baseX = Math.floor(cam.x / stepX) * stepX;
    ctx.lineWidth = 1;
    // Draw far to near for nicer overdraw.
    for (let gz = baseZ + forward; gz >= baseZ - 200; gz -= stepZ) {
      for (let gx = baseX - side; gx < baseX + side; gx += stepX) {
        const y00 = terrainHeight(gx, gz);
        const y10 = terrainHeight(gx + stepX, gz);
        const y01 = terrainHeight(gx, gz + stepZ);
        const p00 = project(gx, y00, gz, cam);
        const p10 = project(gx + stepX, y10, gz, cam);
        const p01 = project(gx, y01, gz + stepZ, cam);
        if (!p00 || !p10 || !p01) continue;
        // simple quad shading by height
        const avgY = (y00 + y10 + y01) / 3;
        const green = clamp(110 - avgY * 0.15, 55, 125);
        const red = clamp(70 + avgY * 0.08, 60, 110);
        ctx.fillStyle = `rgb(${red|0},${green|0},${58})`;
        ctx.strokeStyle = PALETTE.grid;
        ctx.beginPath();
        ctx.moveTo(p00.x, p00.y);
        ctx.lineTo(p10.x, p10.y);
        ctx.lineTo(p01.x, p01.y);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        // second triangle of cell
        const y11 = terrainHeight(gx + stepX, gz + stepZ);
        const p11 = project(gx + stepX, y11, gz + stepZ, cam);
        if (p11) {
          ctx.fillStyle = `rgb(${(red-6)|0},${(green-8)|0},${52})`;
          ctx.beginPath();
          ctx.moveTo(p10.x, p10.y);
          ctx.lineTo(p11.x, p11.y);
          ctx.lineTo(p01.x, p01.y);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
        }
      }
    }
  }

  function drawRunway(cam) {
    const y = 0.5;
    const hw = RUNWAY.width / 2;
    const corners = [
      [RUNWAY.x - hw, y, RUNWAY.z - 60],
      [RUNWAY.x + hw, y, RUNWAY.z - 60],
      [RUNWAY.x + hw, y, RUNWAY.z + RUNWAY.length],
      [RUNWAY.x - hw, y, RUNWAY.z + RUNWAY.length],
    ].map(([x, yy, z]) => project(x, yy, z, cam));
    if (corners.some((p) => !p)) return;
    ctx.fillStyle = PALETTE.runway;
    ctx.beginPath();
    ctx.moveTo(corners[0].x, corners[0].y);
    for (let i = 1; i < 4; i += 1) ctx.lineTo(corners[i].x, corners[i].y);
    ctx.closePath();
    ctx.fill();
    // center marks
    ctx.strokeStyle = PALETTE.runwayMark;
    ctx.lineWidth = 3;
    for (let z = RUNWAY.z; z < RUNWAY.z + RUNWAY.length; z += 80) {
      const a = project(RUNWAY.x, y + 0.2, z + 10, cam);
      const b = project(RUNWAY.x, y + 0.2, z + 50, cam);
      if (a && b) { ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke(); }
    }
    // threshold
    const t1 = project(RUNWAY.x - hw + 6, y + 0.2, RUNWAY.z + 20, cam);
    const t2 = project(RUNWAY.x + hw - 6, y + 0.2, RUNWAY.z + 20, cam);
    if (t1 && t2) { ctx.strokeStyle = '#fff'; ctx.lineWidth = 4; ctx.beginPath(); ctx.moveTo(t1.x, t1.y); ctx.lineTo(t2.x, t2.y); ctx.stroke(); }
  }

  function drawRing(ring, cam, index, nextIndex) {
    const p = project(ring.x, ring.y, ring.z, cam);
    if (!p || p.z > 5000) return;
    const r = ring.radius * p.scale;
    if (r < 2 || r > 800) return;
    const isNext = index === nextIndex;
    ctx.save();
    ctx.strokeStyle = ring.passed ? PALETTE.ringDone : (isNext ? PALETTE.ringActive : PALETTE.ring);
    ctx.lineWidth = Math.max(2, (ring.passed ? 5 : 7) * p.scale * 0.08);
    ctx.globalAlpha = ring.passed ? 0.35 : 0.95;
    ctx.beginPath();
    ctx.ellipse(p.x, p.y, r, r * 0.85, 0, 0, Math.PI * 2);
    ctx.stroke();
    // inner glow / crosshair
    if (!ring.passed) {
      ctx.globalAlpha = isNext ? 0.25 : 0.12;
      ctx.lineWidth = Math.max(1, 2 * p.scale * 0.08);
      ctx.beginPath();
      ctx.moveTo(p.x - r * 0.25, p.y);
      ctx.lineTo(p.x + r * 0.25, p.y);
      ctx.moveTo(p.x, p.y - r * 0.25);
      ctx.lineTo(p.x, p.y + r * 0.25);
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawRings(state, cam) {
    // draw far to near
    const nextIndex = state.rings.findIndex((r) => !r.passed && !r.missed);
    const indices = [];
    for (let i = 0; i < state.rings.length; i += 1) indices.push(i);
    indices.sort((a, b) => {
      const da = (state.rings[a].x - cam.x) ** 2 + (state.rings[a].z - cam.z) ** 2;
      const db = (state.rings[b].x - cam.x) ** 2 + (state.rings[b].z - cam.z) ** 2;
      return db - da;
    });
    for (const i of indices) drawRing(state.rings[i], cam, i, nextIndex);
  }

  function drawPlane(plane) {
    // Chase view: draw a stylized plane near center-bottom of screen.
    // The plane shifts slightly with roll/turn and pitch for feel.
    const cx = VIEW.width / 2;
    const cy = VIEW.height * 0.62;
    const bank = clamp(plane.headingRateVisual || 0, -0.6, 0.6);
    const pitchOffset = clamp(plane.pitch, -0.5, 0.5) * 55;
    ctx.save();
    ctx.translate(cx, cy + pitchOffset);
    ctx.rotate(-bank);

    // shadow hint
    ctx.fillStyle = PALETTE.shadow;
    ctx.beginPath();
    ctx.ellipse(0, 72, 70, 12, 0, 0, Math.PI * 2);
    ctx.fill();

    // fuselage
    ctx.fillStyle = PALETTE.plane;
    ctx.beginPath();
    ctx.moveTo(0, -58); // nose
    ctx.lineTo(16, -20);
    ctx.lineTo(18, 42);
    ctx.lineTo(8, 58);
    ctx.lineTo(-8, 58);
    ctx.lineTo(-18, 42);
    ctx.lineTo(-16, -20);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = PALETTE.planeDark;
    ctx.lineWidth = 2;
    ctx.stroke();

    // wings
    ctx.fillStyle = PALETTE.planeAccent;
    ctx.beginPath();
    ctx.moveTo(-18, 8);
    ctx.lineTo(-118, 34);
    ctx.lineTo(-118, 44);
    ctx.lineTo(-18, 30);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(18, 8);
    ctx.lineTo(118, 34);
    ctx.lineTo(118, 44);
    ctx.lineTo(18, 30);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // tail wings
    ctx.fillStyle = PALETTE.plane;
    ctx.beginPath();
    ctx.moveTo(-10, 40); ctx.lineTo(-46, 58); ctx.lineTo(-44, 64); ctx.lineTo(-8, 54); ctx.closePath();
    ctx.fill(); ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(10, 40); ctx.lineTo(46, 58); ctx.lineTo(44, 64); ctx.lineTo(8, 54); ctx.closePath();
    ctx.fill(); ctx.stroke();

    // vertical stabilizer
    ctx.fillStyle = PALETTE.planeAccent;
    ctx.beginPath();
    ctx.moveTo(0, 26); ctx.lineTo(-6, 58); ctx.lineTo(0, 70); ctx.lineTo(6, 58); ctx.closePath();
    ctx.fill(); ctx.stroke();

    // cockpit canopy
    ctx.fillStyle = PALETTE.cockpit;
    ctx.beginPath();
    ctx.ellipse(0, -10, 8, 18, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#7fd0ff';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    // engine glow
    ctx.fillStyle = '#ffcf7a';
    ctx.beginPath();
    ctx.ellipse(0, 60, 5, 4, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }

  const altLabel = cached('ALT ', 0);
  const spdLabel = cached('SPD ', 0);
  const hdgLabel = cached('HDG ', 0);
  const scoreLabel = cached('SCORE ', 0);
  const ringLabel = (a, b) => `RINGS ${a}/${b}`;

  function drawHud(state) {
    const p = state.plane;
    const pad = 18;
    // HUD panel left
    ctx.fillStyle = PALETTE.hud;
    roundRect(18, 16, 250, 112, 10);
    ctx.fill();
    ctx.strokeStyle = 'rgba(180,230,255,0.25)';
    ctx.lineWidth = 1;
    ctx.stroke();

    text(altLabel(Math.max(0, Math.round(p.y))), 34, 42, 24, PALETTE.hudLine, 'left', 'alphabetic', '700');
    text('m', 170, 42, 14, PALETTE.muted, 'left', 'alphabetic');
    text(spdLabel(Math.round(p.speed)), 34, 72, 24, PALETTE.hudLine, 'left', 'alphabetic', '700');
    text('km/h', 170, 72, 14, PALETTE.muted, 'left', 'alphabetic');
    const hdg = ((Math.round((p.heading * 180 / Math.PI) % 360) + 360) % 360);
    text(hdgLabel(hdg), 34, 102, 24, PALETTE.hudLine, 'left', 'alphabetic', '700');
    text('deg', 170, 102, 14, PALETTE.muted, 'left', 'alphabetic');

    // HUD panel right
    ctx.fillStyle = PALETTE.hud;
    roundRect(VIEW.width - 268, 16, 250, 82, 10);
    ctx.fill();
    ctx.strokeStyle = 'rgba(180,230,255,0.25)';
    ctx.stroke();
    text(scoreLabel(state.score), VIEW.width - 252, 44, 24, PALETTE.text, 'left', 'alphabetic', '700');
    text(ringLabel(state.passed, state.total), VIEW.width - 252, 74, 20, PALETTE.muted, 'left', 'alphabetic');

    // Throttle bar
    const bx = VIEW.width - 52;
    const by = 130;
    const bh = 180;
    ctx.fillStyle = PALETTE.hud;
    roundRect(bx - 18, by - 10, 52, bh + 44, 8);
    ctx.fill();
    text('THR', bx + 8, by - 14, 12, PALETTE.muted, 'center', 'alphabetic');
    ctx.fillStyle = 'rgba(255,255,255,0.12)';
    ctx.fillRect(bx, by, 16, bh);
    const th = clamp(p.throttle, 0, 1);
    ctx.fillStyle = th > 0.85 ? '#7dff9a' : '#7fd0ff';
    ctx.fillRect(bx, by + bh * (1 - th), 16, bh * th);
    ctx.strokeStyle = 'rgba(180,230,255,0.4)';
    ctx.strokeRect(bx, by, 16, bh);
    text(`${Math.round(th * 100)}%`, bx + 8, by + bh + 20, 12, PALETTE.text, 'center', 'alphabetic');

    // Mini heading compass
    const cx = VIEW.width / 2;
    const cy = 48;
    ctx.fillStyle = PALETTE.hud;
    roundRect(cx - 130, 16, 260, 44, 10);
    ctx.fill();
    ctx.strokeStyle = 'rgba(180,230,255,0.25)';
    ctx.stroke();
    const dirs = ['N','NE','E','SE','S','SW','W','NW'];
    const deg = ((p.heading * 180 / Math.PI) % 360 + 360) % 360;
    for (let i = -3; i <= 3; i += 1) {
      const d = (Math.round(deg / 15) * 15 + i * 15 + 360) % 360;
      const x = cx + i * 36;
      const isCard = d % 45 === 0;
      const label = isCard ? dirs[((d / 45) % 8 + 8) % 8] : String(d);
      text(label, x, cy, isCard ? 16 : 12, i === 0 ? PALETTE.ringActive : PALETTE.muted, 'center', 'middle', i === 0 ? '700' : '400');
    }
    ctx.strokeStyle = PALETTE.ringActive;
    ctx.beginPath();
    ctx.moveTo(cx, 58); ctx.lineTo(cx - 6, 68); ctx.lineTo(cx + 6, 68); ctx.closePath();
    ctx.fillStyle = PALETTE.ringActive;
    ctx.fill();

    // center crosshair
    ctx.strokeStyle = 'rgba(180,230,255,0.35)';
    ctx.lineWidth = 1.5;
    const hx = VIEW.width / 2;
    const hy = VIEW.height * 0.52;
    ctx.beginPath();
    ctx.moveTo(hx - 18, hy); ctx.lineTo(hx - 6, hy);
    ctx.moveTo(hx + 6, hy); ctx.lineTo(hx + 18, hy);
    ctx.moveTo(hx, hy - 12); ctx.lineTo(hx, hy + 12);
    ctx.stroke();

    // message
    if (state.message && state.messageAge < 1.8) {
      const alpha = state.messageAge < 1.3 ? 1 : (1.8 - state.messageAge) / 0.5;
      ctx.globalAlpha = clamp(alpha, 0, 1);
      text(state.message, VIEW.width / 2, VIEW.height - 90, 28, PALETTE.ringActive, 'center', 'middle', '700');
      ctx.globalAlpha = 1;
    }
  }

  function roundRect(x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  function drawPanel(title, lines, prompt) {
    const w = 700;
    const h = 150 + lines.length * 34;
    const x = (VIEW.width - w) / 2;
    const y = (VIEW.height - h) / 2;
    ctx.fillStyle = 'rgba(10, 20, 30, 0.72)';
    roundRect(x, y, w, h, 16);
    ctx.fill();
    ctx.strokeStyle = 'rgba(180,230,255,0.25)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    text(title, VIEW.width / 2, y + 68, 54, PALETTE.text, 'center', 'alphabetic', '700');
    for (let i = 0; i < lines.length; i += 1) {
      text(lines[i], VIEW.width / 2, y + 120 + i * 34, 24, PALETTE.muted, 'center', 'alphabetic');
    }
    text(prompt, VIEW.width / 2, y + h - 36, 24, PALETTE.ringActive, 'center', 'alphabetic', '700');
  }

  function draw(state, screen, best) {
    resize();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.setTransform(view.scale, 0, 0, view.scale, view.x, view.y);

    const cam = cameraFor(state.plane);
    drawSkyAndGround(cam);
    drawTerrain(cam);
    drawRunway(cam);
    drawRings(state, cam);
    // Visual bank for plane rendering.
    state.plane.headingRateVisual = state._turnVisual || 0;
    drawPlane(state.plane);

    if (screen === SCREEN_TITLE) {
      drawPanel('SKY RUNNER', [
        'Fly the chase cam through every target ring.',
        'W/S or Up/Down: pitch   A/D or Left/Right: turn',
        'Shift/Ctrl or E/Q: throttle   P: pause',
        `Best score: ${best}`,
      ], 'Press Space / Enter / Click to take off');
      return;
    }

    drawHud(state);

    if (screen === SCREEN_PAUSED) {
      drawPanel('Paused', ['Your plane is holding position.', `Score: ${state.score}   Best: ${best}`], 'Press P or Space to resume');
    } else if (screen === SCREEN_OVER) {
      const reason = state.crashed ? 'You clipped the terrain.' : 'Course complete!';
      drawPanel(state.crashed ? 'Flight Over' : 'Mission Complete', [
        reason,
        `Rings: ${state.passed}/${state.total}   Score: ${state.score}`,
        `Best score: ${Math.max(best, state.score)}`,
      ], 'Press Space / Enter to fly again');
    }
  }

  resize();
  window.addEventListener('resize', resize);
  return { draw };
}
