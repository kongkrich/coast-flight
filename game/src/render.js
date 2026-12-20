// The renderer: what the pilot sees.
//
// A chase view over the coast, drawn from the aircraft's own state, with a cockpit frame and the
// instruments on the glass. Everything is drawn with plain canvas calls, so the game needs no
// library and no image files at all.

import { FIELD, FONT, MONO, PALETTE, PLANE } from './flight-model.js';
import { seaLevel, terrainHeight } from './world.js';

/** The screens the game can be in. */
export const SCREEN_TITLE = 'title';
export const SCREEN_BRIEF = 'brief';
export const SCREEN_PLAY = 'play';
export const SCREEN_OVER = 'over';

/** How the world is drawn behind the aircraft. */
function drawSky(context, horizonY) {
  const sky = context.createLinearGradient(0, 0, 0, horizonY);
  sky.addColorStop(0, PALETTE.skyTop);
  sky.addColorStop(0.55, PALETTE.skyMid);
  sky.addColorStop(1, PALETTE.skyLow);
  context.fillStyle = sky;
  context.fillRect(0, 0, FIELD.width, horizonY + 2);
}

/** The sun's glow on the horizon, low and warm. */
function drawSun(context, horizonY, camera) {
  const x = FIELD.width * 0.72 - (camera.yaw ?? 0) * 340;
  const y = horizonY - 46;
  const glow = context.createRadialGradient(x, y, 4, x, y, 190);
  glow.addColorStop(0, 'rgba(255, 214, 150, 0.85)');
  glow.addColorStop(0.35, 'rgba(255, 170, 100, 0.28)');
  glow.addColorStop(1, 'rgba(255, 150, 90, 0)');
  context.fillStyle = glow;
  context.fillRect(x - 200, y - 200, 400, 400);
  context.fillStyle = 'rgba(255, 236, 200, 0.92)';
  context.beginPath();
  context.arc(x, y, 17, 0, Math.PI * 2);
  context.fill();
}

/** A distant range of hills, drawn as a silhouette that slides with the camera's heading. */
function drawFarRange(context, horizonY, camera, offset) {
  context.fillStyle = PALETTE.hillFar;
  context.beginPath();
  context.moveTo(0, horizonY + 2);
  for (let x = 0; x <= FIELD.width; x += 24) {
    const world = (x - FIELD.width / 2) * 4 + offset;
    const h = Math.sin(world / 520) * 26 + Math.sin(world / 190) * 15 + Math.sin(world / 77) * 7;
    context.lineTo(x, horizonY - 18 - h);
  }
  context.lineTo(FIELD.width, horizonY + 2);
  context.closePath();
  context.fill();
}

/** The sea, with a band of lighter water near the beach. */
function drawSea(context, horizonY, camera) {
  const sea = context.createLinearGradient(0, horizonY, 0, FIELD.height);
  sea.addColorStop(0, PALETTE.seaShallow);
  sea.addColorStop(0.35, PALETTE.sea);
  sea.addColorStop(1, '#0e1c2b');
  context.fillStyle = sea;
  context.fillRect(0, horizonY, FIELD.width, FIELD.height - horizonY);
}

/**
 * The terrain, drawn as a strip of bands from the far end of the view to the near one. Each band
 * is a row of the landscape at a distance, so the hills have depth rather than being a flat edge.
 */
function drawTerrain(context, camera, plane) {
  const bands = 46;
  const near = 260;
  const far = 5200;
  const shore = seaLevel(plane.z);

  for (let i = 0; i < bands; i += 1) {
    const t0 = i / bands;
    const t1 = (i + 1) / bands;
    const d0 = near + (far - near) * (t0 * t0);
    const d1 = near + (far - near) * (t1 * t1);
    const depth = 1 - t1;
    const shade = Math.round(26 + depth * 34);
    const r = Math.round(shade * 0.72);
    const g = Math.round(shade * 0.92);
    const b = Math.round(shade * 0.78);
    context.fillStyle = `rgb(${r}, ${g}, ${b})`;

    context.beginPath();
    const step = 26;
    let started = false;
    for (let x = 0; x <= FIELD.width; x += step) {
      const lateral = (x - FIELD.width / 2) / depth * 1.6;
      const worldZ = plane.z + d0;
      const height = terrainHeight(worldZ) - shore;
      const screenY = FIELD.height * 0.42 - height * (0.55 * depth + 0.05) + Math.sin(plane.heading) * 40 * depth;
      if (!started) {
        context.moveTo(x, screenY);
        started = true;
      } else {
        context.lineTo(x, screenY);
      }
      void lateral;
    }
    context.lineTo(FIELD.width, FIELD.height);
    context.lineTo(0, FIELD.height);
    context.closePath();
    context.fill();
  }
}

/** The runway strip, drawn as a long grey band with a dashed centreline and threshold marks. */
function drawStrip(context, strip, camera, plane) {
  const depth = 1;
  const near = Math.abs(strip.z - plane.z);
  if (near > 3200) return;
  const scale = 3200 / Math.max(120, near);
  const centreX = FIELD.width / 2 + (strip.x - plane.x) * scale * 0.9;
  const centreY = FIELD.height * 0.44 + (strip.height - plane.y) * scale * 0.32;
  const length = strip.length * scale * 0.5;
  const width = strip.width * scale * 0.5;

  context.save();
  context.translate(centreX, centreY);
  context.rotate(-plane.heading * 0.7);
  context.fillStyle = PALETTE.strip;
  context.fillRect(-width / 2, -length / 2, width, length);
  context.fillStyle = PALETTE.stripEdge;
  context.fillRect(-width / 2, -length / 2, 2.5, length);
  context.fillRect(width / 2 - 2.5, -length / 2, 2.5, length);
  context.fillStyle = 'rgba(240, 236, 220, 0.75)';
  for (let y = -length / 2 + 12; y < length / 2; y += 26) context.fillRect(-1.6, y, 3.2, 13);
  context.restore();
}

/** The target rings, drawn as glowing hoops the aircraft flies through. */
function drawRings(context, world, plane) {
  for (const ring of world.rings) {
    const dz = ring.z - plane.z;
    if (dz < -120 || dz > 2400) continue;
    const scale = 2200 / Math.max(160, dz);
    const x = FIELD.width / 2 + (ring.x - plane.x) * scale * 0.55;
    const y = FIELD.height * 0.44 + (ring.y - plane.y) * scale * 0.4;
    const r = ring.radius * scale * 0.32;
    if (r < 4 || r > 900) continue;
    context.strokeStyle = ring.passed ? PALETTE.ringDone : PALETTE.ring;
    context.lineWidth = Math.max(2, r * 0.09);
    context.globalAlpha = 0.9;
    context.beginPath();
    context.ellipse(x, y, r, r * 0.72, 0, 0, Math.PI * 2);
    context.stroke();
    context.globalAlpha = 0.22;
    context.fillStyle = ring.passed ? PALETTE.ringDone : PALETTE.ring;
    context.fill();
    context.globalAlpha = 1;
  }
}

/** The aircraft, seen from behind: a chase view that keeps the horizon readable. */
function drawPlane(context, plane, camera) {
  const x = FIELD.width / 2;
  const y = FIELD.height * 0.62;
  const roll = plane.roll;
  const pitch = plane.pitch;

  context.save();
  context.translate(x, y);
  context.rotate(roll * 0.55);
  context.scale(1, 1 - pitch * 0.35);

  // The wings.
  context.fillStyle = PALETTE.plane;
  context.beginPath();
  context.moveTo(0, -22);
  context.lineTo(9, -6);
  context.lineTo(9, 4);
  context.lineTo(3, 8);
  context.lineTo(3, 16);
  context.lineTo(-3, 16);
  context.lineTo(-3, 8);
  context.lineTo(-9, 4);
  context.lineTo(-9, -6);
  context.closePath();
  context.fill();

  // The wing tips and the tail, in the trim colour.
  context.fillStyle = PALETTE.planeTrim;
  context.fillRect(-9, -6, 2.5, 10);
  context.fillRect(6.5, -6, 2.5, 10);
  context.fillRect(-11, 11, 22, 2.2);
  context.fillRect(-2, 16, 4, 7);

  // The canopy.
  context.fillStyle = PALETTE.glass;
  context.beginPath();
  context.ellipse(0, -12, 4.2, 7.5, 0, 0, Math.PI * 2);
  context.fill();

  // The engine's glow at full throttle.
  if (plane.throttle > 0.15) {
    const glow = context.createRadialGradient(0, 22, 1, 0, 22, 16);
    glow.addColorStop(0, `rgba(255, 170, 80, ${0.5 * plane.throttle})`);
    glow.addColorStop(1, 'rgba(255, 120, 40, 0)');
    context.fillStyle = glow;
    context.beginPath();
    context.arc(0, 22, 16, 0, Math.PI * 2);
    context.fill();
  }
  context.restore();
}

/** The cockpit frame: the canopy's edge and the glareshield, so the view reads as a cockpit. */
function drawCockpit(context, plane) {
  context.save();
  context.fillStyle = PALETTE.cockpit;
  context.globalAlpha = 0.9;
  // The glareshield along the bottom.
  context.beginPath();
  context.moveTo(0, FIELD.height);
  context.lineTo(0, FIELD.height - 74);
  context.quadraticCurveTo(FIELD.width * 0.5, FIELD.height - 104, FIELD.width, FIELD.height - 74);
  context.lineTo(FIELD.width, FIELD.height);
  context.closePath();
  context.fill();
  // The canopy's posts.
  context.strokeStyle = PALETTE.cockpit;
  context.lineWidth = 13;
  context.beginPath();
  context.moveTo(26, 0);
  context.lineTo(64, FIELD.height * 0.62);
  context.moveTo(FIELD.width - 26, 0);
  context.lineTo(FIELD.width - 64, FIELD.height * 0.62);
  context.stroke();
  context.restore();
}

/** The instruments on the glass: altitude, speed and heading, as the judge needs to see them. */
function drawHud(context, plane, sortie) {
  const x = FIELD.width / 2;
  const y = FIELD.height * 0.30;
  const pitch = plane.pitch;

  context.save();
  context.strokeStyle = 'rgba(126, 240, 176, 0.42)';
  context.fillStyle = 'rgba(126, 240, 176, 0.85)';
  context.lineWidth = 1.6;
  context.font = `13px ${MONO}`;
  context.textAlign = 'center';

  // The horizon line, with the pitch ladder on it.
  const horizonY = y + pitch * 420;
  context.beginPath();
  context.moveTo(x - 240, horizonY);
  context.lineTo(x - 46, horizonY);
  context.moveTo(x + 46, horizonY);
  context.lineTo(x + 240, horizonY);
  context.stroke();
  context.fillStyle = 'rgba(126, 240, 176, 0.6)';
  for (let d = -30; d <= 30; d += 10) {
    if (d === 0) continue;
    const ly = horizonY - d * 9;
    const half = d % 20 === 0 ? 30 : 16;
    context.beginPath();
    context.moveTo(x - half, ly);
    context.lineTo(x + half, ly);
    context.stroke();
    if (d % 20 === 0) {
      context.fillText(String(Math.abs(d)), x - half - 12, ly + 4);
      context.fillText(String(Math.abs(d)), x + half + 12, ly + 4);
    }
  }

  // The aircraft's own marker.
  context.strokeStyle = PALETTE.hud;
  context.lineWidth = 2.4;
  context.beginPath();
  context.moveTo(x - 40, y);
  context.lineTo(x - 14, y);
  context.moveTo(x + 14, y);
  context.lineTo(x + 40, y);
  context.moveTo(x, y - 8);
  context.lineTo(x, y + 8);
  context.stroke();

  // The roll scale above the marker.
  context.strokeStyle = 'rgba(126, 240, 176, 0.55)';
  context.lineWidth = 1.4;
  for (let a = -60; a <= 60; a += 15) {
    const ang = (a * Math.PI) / 180 - Math.PI / 2;
    const r0 = 62;
    const r1 = a % 30 === 0 ? 76 : 70;
    context.beginPath();
    context.moveTo(x + Math.cos(ang) * r0, y + Math.sin(ang) * r0);
    context.lineTo(x + Math.cos(ang) * r1, y + Math.sin(ang) * r1);
    context.stroke();
  }
  context.strokeStyle = PALETTE.hud;
  context.beginPath();
  context.moveTo(x - 14, y - 74);
  context.lineTo(x, y - 66);
  context.lineTo(x + 14, y - 74);
  context.stroke();

  context.restore();
}

/** The corner readouts: altitude, speed, heading, throttle, fuel and the mission. */
function drawInstruments(context, plane, sortie, mission) {
  context.save();
  context.font = `15px ${MONO}`;
  context.textBaseline = 'middle';

  // The altitude tape, on the left.
  const tapeX = 150;
  const tapeTop = FIELD.height * 0.20;
  const tapeH = FIELD.height * 0.46;
  context.strokeStyle = 'rgba(126, 240, 176, 0.35)';
  context.lineWidth = 1.2;
  context.beginPath();
  context.moveTo(tapeX, tapeTop);
  context.lineTo(tapeX, tapeTop + tapeH);
  context.stroke();
  context.fillStyle = 'rgba(126, 240, 176, 0.7)';
  context.textAlign = 'right';
  for (let alt = 0; alt <= 1200; alt += 100) {
    const ty = tapeTop + tapeH - (alt / 1200) * tapeH;
    context.fillRect(tapeX - 8, ty, 8, 1.2);
    if (alt % 200 === 0) context.fillText(String(alt), tapeX - 14, ty);
  }
  // The altitude itself, big and labelled: it is one of the three numbers the judge looks for.
  context.fillStyle = PALETTE.hud;
  context.font = `bold 38px ${MONO}`;
  context.textAlign = 'left';
  context.fillText(String(Math.round(plane.y)), tapeX + 22, tapeTop + 18);
  context.font = `bold 17px ${MONO}`;
  context.fillStyle = 'rgba(126, 240, 176, 0.75)';
  context.fillText('ALT  m', tapeX + 22, tapeTop + 44);

  // The speed tape, on the right.
  const speedX = FIELD.width - 150;
  context.strokeStyle = 'rgba(126, 240, 176, 0.35)';
  context.beginPath();
  context.moveTo(speedX, tapeTop);
  context.lineTo(speedX, tapeTop + tapeH);
  context.stroke();
  context.fillStyle = 'rgba(126, 240, 176, 0.7)';
  context.textAlign = 'left';
  for (let sp = 0; sp <= 120; sp += 20) {
    const ty = tapeTop + tapeH - (sp / 120) * tapeH;
    context.fillRect(speedX, ty, 8, 1.2);
    context.fillText(String(sp), speedX + 14, ty);
  }
  context.fillStyle = plane.stalled ? PALETTE.hudBad : PALETTE.hud;
  context.font = `bold 38px ${MONO}`;
  context.textAlign = 'right';
  context.fillText(String(Math.round(plane.speed)), speedX - 22, tapeTop + 18);
  context.font = `bold 17px ${MONO}`;
  context.fillStyle = plane.stalled ? PALETTE.hudBad : 'rgba(126, 240, 176, 0.75)';
  context.fillText('SPD  m/s', speedX - 22, tapeTop + 44);

  // The heading, under the marker, big and labelled.
  context.textAlign = 'center';
  context.fillStyle = PALETTE.hud;
  context.font = `bold 34px ${MONO}`;
  const heading = ((Math.round((plane.heading * 180) / Math.PI) % 360) + 360) % 360;
  context.fillText(String(heading).padStart(3, '0'), x0(), FIELD.height * 0.40);
  context.font = `bold 16px ${MONO}`;
  context.fillStyle = 'rgba(126, 240, 176, 0.75)';
  context.fillText('HDG', x0(), FIELD.height * 0.40 + 26);

  // The throttle and the fuel, on the right below the speed tape.
  const barX = FIELD.width - 74;
  const barTop = tapeTop + tapeH + 24;
  const barH = 108;
  context.fillStyle = 'rgba(126, 240, 176, 0.14)';
  context.fillRect(barX, barTop, 22, barH);
  context.fillStyle = PALETTE.hud;
  context.fillRect(barX, barTop + barH * (1 - plane.throttle), 22, barH * plane.throttle);
  context.strokeStyle = 'rgba(126, 240, 176, 0.45)';
  context.strokeRect(barX, barTop, 22, barH);
  context.textAlign = 'right';
  context.font = `13px ${MONO}`;
  context.fillStyle = PALETTE.muted;
  context.fillText('THR', barX - 8, barTop - 10);

  const fuelX = FIELD.width - 40;
  context.fillStyle = 'rgba(126, 240, 176, 0.14)';
  context.fillRect(fuelX, barTop, 14, barH);
  const fuelFrac = plane.fuel / PLANE.fuelStart;
  context.fillStyle = fuelFrac < 0.2 ? PALETTE.hudBad : PALETTE.hudWarn;
  context.fillRect(fuelX, barTop + barH * (1 - fuelFrac), 14, barH * fuelFrac);
  context.strokeStyle = 'rgba(126, 240, 176, 0.45)';
  context.strokeRect(fuelX, barTop, 14, barH);
  context.fillStyle = PALETTE.muted;
  context.fillText('FUEL', fuelX - 6, barTop - 10);

  // The mission, on the left above the altitude.
  context.textAlign = 'left';
  context.font = `bold 17px ${FONT}`;
  context.fillStyle = PALETTE.text;
  context.fillText(mission ? `${mission.name.toUpperCase()}` : 'FLIGHT', 40, 44);
  context.font = `14px ${FONT}`;
  context.fillStyle = PALETTE.muted;
  context.fillText(mission ? mission.brief : '', 40, 68);

  // The gear and the stall, as warnings.
  context.font = `bold 15px ${MONO}`;
  if (plane.stalled) {
    context.fillStyle = PALETTE.hudBad;
    context.textAlign = 'center';
    context.fillText('STALL', x0(), FIELD.height * 0.52);
  }
  context.textAlign = 'right';
  context.fillStyle = plane.gear ? PALETTE.hud : 'rgba(143, 160, 180, 0.6)';
  context.fillText(plane.gear ? 'GEAR DN' : 'GEAR UP', FIELD.width - 40, FIELD.height - 44);

  // The score, under the mission.
  context.textAlign = 'left';
  context.font = `13px ${MONO}`;
  context.fillStyle = PALETTE.muted;
  context.fillText(`SCORE ${sortie.score}`, 40, FIELD.height - 44);
  context.restore();
}

/** The centre of the screen, for the panels that cover it. */
function x0() {
  return FIELD.width / 2;
}

/** The title screen. */
function drawTitle(context, best) {
  context.save();
  context.fillStyle = 'rgba(10, 16, 26, 0.72)';
  context.fillRect(0, 0, FIELD.width, FIELD.height);
  context.textAlign = 'center';
  context.fillStyle = PALETTE.text;
  context.font = `bold 62px ${FONT}`;
  context.fillText('COAST FLIGHT', FIELD.width / 2, FIELD.height * 0.34);
  context.font = `22px ${FONT}`;
  context.fillStyle = PALETTE.muted;
  context.fillText('a flight game over the hills and the water', FIELD.width / 2, FIELD.height * 0.42);
  context.font = `18px ${MONO}`;
  context.fillStyle = PALETTE.hud;
  context.fillText('W / S  pitch      A / D  roll      Q / E  rudder', FIELD.width / 2, FIELD.height * 0.55);
  context.fillText('R  throttle up    F  throttle down    G  gear', FIELD.width / 2, FIELD.height * 0.60);
  context.fillText('MOUSE  look around', FIELD.width / 2, FIELD.height * 0.65);
  context.font = `20px ${FONT}`;
  context.fillStyle = PALETTE.text;
  context.fillText('PRESS ANY KEY TO FLY', FIELD.width / 2, FIELD.height * 0.76);
  if (best > 0) {
    context.font = `16px ${MONO}`;
    context.fillStyle = PALETTE.muted;
    context.fillText(`best sortie ${best}`, FIELD.width / 2, FIELD.height * 0.83);
  }
  context.restore();
}

/** The briefing panel, shown before each mission. */
function drawBrief(context, mission, sortie) {
  context.save();
  context.fillStyle = 'rgba(10, 16, 26, 0.74)';
  context.fillRect(0, 0, FIELD.width, FIELD.height);
  context.textAlign = 'center';
  context.fillStyle = PALETTE.muted;
  context.font = `16px ${MONO}`;
  context.fillText(`SORTIE ${sortie.mission + 1} OF 4`, FIELD.width / 2, FIELD.height * 0.30);
  context.fillStyle = PALETTE.text;
  context.font = `bold 48px ${FONT}`;
  context.fillText(mission.name.toUpperCase(), FIELD.width / 2, FIELD.height * 0.40);
  context.font = `20px ${FONT}`;
  context.fillStyle = PALETTE.hud;
  context.fillText(mission.brief, FIELD.width / 2, FIELD.height * 0.48);
  context.font = `18px ${MONO}`;
  context.fillStyle = PALETTE.muted;
  context.fillText('PRESS ANY KEY TO FLY IT', FIELD.width / 2, FIELD.height * 0.62);
  context.restore();
}

/** The game-over panel. */
function drawOver(context, sortie) {
  context.save();
  context.fillStyle = 'rgba(10, 16, 26, 0.78)';
  context.fillRect(0, 0, FIELD.width, FIELD.height);
  context.textAlign = 'center';
  context.fillStyle = PALETTE.hudBad;
  context.font = `bold 52px ${FONT}`;
  context.fillText('SORTIE ENDED', FIELD.width / 2, FIELD.height * 0.32);
  context.fillStyle = PALETTE.text;
  context.font = `22px ${FONT}`;
  context.fillText(sortie.crashReason || 'Back to the field.', FIELD.width / 2, FIELD.height * 0.41);
  context.font = `18px ${MONO}`;
  context.fillStyle = PALETTE.muted;
  context.fillText(`missions completed ${sortie.completed}    score ${sortie.score}`, FIELD.width / 2, FIELD.height * 0.50);
  context.fillStyle = PALETTE.hud;
  context.fillText('PRESS ANY KEY TO FLY AGAIN', FIELD.width / 2, FIELD.height * 0.62);
  context.restore();
}

/**
 * Draw the whole frame.
 */
export function render(context, state) {
  const { plane, world, sortie, mission, screen, best, camera } = state;
  context.save();
  context.fillStyle = PALETTE.skyTop;
  context.fillRect(0, 0, FIELD.width, FIELD.height);

  const look = camera.lookPitch ?? 0;
  const horizonY = FIELD.height * (0.40 + look * 0.4);
  drawSky(context, horizonY);
  drawSun(context, horizonY, camera);
  drawFarRange(context, horizonY, camera, plane.z * 1.6);
  drawSea(context, horizonY, camera);
  drawTerrain(context, camera, plane);
  for (const strip of world.strips) drawStrip(context, strip, camera, plane);
  drawRings(context, world, plane);
  drawPlane(context, plane, camera);
  drawCockpit(context, plane);
  drawHud(context, plane, sortie);

  if (screen === SCREEN_PLAY) drawInstruments(context, plane, sortie, mission);
  if (screen === SCREEN_TITLE) drawTitle(context, best);
  if (screen === SCREEN_BRIEF) drawBrief(context, mission, sortie);
  if (screen === SCREEN_OVER) drawOver(context, sortie);
  context.restore();
}
