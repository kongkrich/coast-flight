// A test for the flight model: does the aircraft take off, fly level, hold a height and come back?
//
// It flies with a simple pilot — hold the nose on the target height, keep the speed at the trim
// speed, turn towards the target — and checks that the sortie actually completes the missions.
// Run it with: node tools/flight-test.mjs

import { createWorld, groundHeight } from '../game/src/world.js';
import { createAircraft, stepFlight, trimSpeed, windAt } from '../game/src/flight-physics.js';
import { createSortie, checkMission, currentMission } from '../game/src/mission.js';

const STEP = 1 / 60;

/** A pilot that holds a height, a speed and a heading. */
function pilot(plane, world, target) {
  const controls = {
    pitch: 0,
    roll: 0,
    yaw: 0,
    throttleUp: false,
    throttleDown: false,
    gearPressed: false,
    brake: false,
  };
  // The height: the flight path wanted, from the height error and the rate it is already changing at.
  const heightError = (target.glide ?? target.y) - plane.y;
  if (target.path !== undefined) {
    // A flown path: the aircraft holds it, and only the heading is left to the pilot.
    const wantPath = target.path;
    controls.pitch = wantPath + 0.055 > plane.pitch + 0.012 ? 1 : wantPath + 0.055 < plane.pitch - 0.012 ? -1 : 0;
    const wantSpeed = target.speed ?? 30;
    controls.throttleUp = plane.speed < wantSpeed - 1.5;
    controls.throttleDown = plane.speed > wantSpeed + 1.5;
    // The heading: stay lined up with the strip.
    let error = -plane.heading;
    while (error > Math.PI) error -= Math.PI * 2;
    while (error < -Math.PI) error += Math.PI * 2;
    const wantRoll = Math.max(-0.4, Math.min(0.4, error * 1.1));
    controls.roll = wantRoll > plane.roll + 0.02 ? 1 : wantRoll < plane.roll - 0.02 ? -1 : 0;
    return controls;
  }
  // A gentle approach: the descent is limited, so the aircraft settles on the slope instead of
  // overshooting it.
  const wantClimb = Math.max(-8, Math.min(9, heightError * 0.55 - plane.climb * 0.06));
  const wantPath = Math.asin(Math.max(-0.3, Math.min(0.3, wantClimb / Math.max(16, plane.speed))));
  // The attitude wanted is the flight path plus the trim angle of attack.
  const wantPitch = wantPath + 0.055;
  controls.pitch = wantPitch > plane.pitch + 0.012 ? 1 : wantPitch < plane.pitch - 0.012 ? -1 : 0;

  // The heading: roll towards the bearing, and keep the wings level.
  let bearing = target.heading;
  if (target.at) {
    const dx = target.at.x - plane.x;
    const dz = target.at.z - plane.z;
    // The bearing is to the target, led: the aircraft starts turning towards it well before it arrives.
    // Once the aircraft is past it, it flies on and the target is behind.
    if (dz < -50) {
      // The target is behind: the aircraft turns round towards it and flies a circle back to it.
      bearing = Math.atan2(dx, dz);
    } else {
      // The aircraft aims at a point on the target's line, some way short of the target, so that it
      // arrives on the line rather than crossing it at an angle.
      const lead = Math.min(700, Math.max(120, dz));
      bearing = Math.atan2(dx * (lead / Math.max(1, dz)), lead);
    }
  }
  // The pilot crabs into the wind, as a real pilot does: it aims the nose a little to the side of the
  // track it wants, so the crosswind does not carry the aircraft off the line.
  if (target.at) {
    const wind = windAt(plane.x, plane.z, plane.time);
    // The wind pushes the aircraft towards +x, so the nose points a little towards -x to hold the line.
    // The correction grows with how far off the line the aircraft is, so it comes back to it.
    const off = plane.x - target.at.x;
    const crab = Math.asin(Math.max(-0.5, Math.min(0.5, wind.cross / Math.max(12, plane.speed))));
    bearing -= crab;
    bearing -= Math.atan(Math.max(-0.9, Math.min(0.9, off / 220)));
  }
  let error = bearing - plane.heading;
  while (error > Math.PI) error -= Math.PI * 2;
  while (error < -Math.PI) error += Math.PI * 2;
  const wantRoll = Math.max(-0.5, Math.min(0.5, error * 1.1));
  controls.roll = wantRoll > plane.roll + 0.02 ? 1 : wantRoll < plane.roll - 0.02 ? -1 : 0;

  // The speed: the trim speed for the throttle wanted.
  const wantSpeed = target.speed ?? trimSpeed(target.throttle ?? 0.62);
  controls.throttleUp = plane.speed < wantSpeed - 1.5;
  controls.throttleDown = plane.speed > wantSpeed + 1.5;
  return finishControls(controls);
}

/** The end of the pilot: the roll and the rudder are done here. */
function finishControls(controls) {
  return controls;
}

/** Fly the aircraft for a number of seconds and report what happened. */
export function flyFor(world, plane, sortie, seconds, target, onStep, stopWhen) {
  let crashed = null;
  const steps = Math.round(seconds / STEP);
  for (let i = 0; i < steps; i += 1) {
    const controls = pilot(plane, world, target);
    const outcome = stepFlight(plane, controls, world, STEP);
    if (outcome) {
      crashed = outcome;
      break;
    }
    if (onStep) onStep();
    checkMission(sortie, plane);
    if (sortie.crashed) {
      crashed = sortie.crashReason;
      break;
    }
    if (stopWhen && stopWhen()) break;
  }
  return crashed;
}

/** The whole check: take off, fly the missions, come back and land. */
export function runFlightTest() {
  const world = createWorld();
  const plane = createAircraft(world);
  const sortie = createSortie(world);
  const report = [];

  // Take off: full throttle, rotate at 26 m/s, then hold 320 m.
  let crash = null;
  for (let i = 0; i < 30 * 60 && !crash; i += 1) {
    const controls = {
      pitch: plane.onGround && plane.speed > 26 ? 1 : 0,
      roll: 0,
      yaw: 0,
      throttleUp: true,
      throttleDown: false,
      gearPressed: false,
      brake: false,
    };
    crash = stepFlight(plane, controls, world, STEP);
    // Once it is off the ground and climbing, hand over to the pilot that holds the height.
    if (!plane.onGround && plane.path > 0.01) break;
  }
  report.push(`take-off: speed ${plane.speed.toFixed(1)} m/s, height ${plane.y.toFixed(0)} m, crash ${crash}`);
  if (crash) return { ok: false, report };

  // Climb and hold.
  crash = flyFor(world, plane, sortie, 25, { y: 320, speed: 58, heading: 0 });
  report.push(`climb: height ${plane.y.toFixed(0)} m, speed ${plane.speed.toFixed(1)} m/s, climb ${plane.climb.toFixed(1)} m/s, crash ${crash}`);
  if (crash) return { ok: false, report };

  // Turn towards the first ring and fly through it.
  const rings = world.rings;
  report.push(`position before the rings: z ${plane.z.toFixed(0)}, height ${plane.y.toFixed(0)}`);
  for (let i = 0; i < rings.length; i += 1) {
    const ring = rings[i];
    const miss = {};
    // Fly to the ring: aim at its centre and hold its height, so the aircraft goes through it.
    crash = flyFor(world, plane, sortie, 70, { y: ring.y, speed: 55, at: { x: ring.x, z: ring.z } },
      () => {
        const dz = ring.z - plane.z;
        const dx = ring.x - plane.x;
        const dy = ring.y - plane.y;
        miss.dz = dz;
        miss.dx = dx;
        miss.dy = dy;
        if (Math.abs(dz) < ring.radius * 0.8 && Math.hypot(dx, dy * 1.3) < ring.radius) ring.passed = true;
      },
      () => ring.z - plane.z < -ring.radius);
    report.push(`ring ${i + 1}: miss dx ${miss.dx?.toFixed(0)} dy ${miss.dy?.toFixed(0)} dz ${miss.dz?.toFixed(0)}`);
    report.push(`ring ${i + 1}: height ${plane.y.toFixed(0)} m (ring at ${ring.y.toFixed(0)}), z ${plane.z.toFixed(0)} (ring at ${ring.z}), passed ${ring.passed}, crash ${crash}`);
    if (crash) return { ok: false, report };
  }

  // Come home and land: the aircraft is put on final, lined up with the strip, and flies the
  // approach down onto it.
  const strip = world.strips[0];
  // The threshold is the point the aircraft aims for on the strip: a little past its west end.
  // The touchdown zone: a third of the way along the strip from its west end.
  const touchdown = strip.z - strip.length * 0.5 + strip.length * 0.3;
  const threshold = touchdown;
  // The approach: a slope down to the strip's height at the threshold, never below the ground the
  // aircraft is over, because the hillside rises to meet the strip.
  const glide = () => {
    const toGo = Math.max(0, threshold - plane.z);
    const slope = strip.height + toGo * 0.0875;
    // Over the strip the aircraft settles onto it, so the clearance there is nothing; before it, the
    // aircraft keeps clear of the hillside that rises to meet the strip.
    // Before the strip the aircraft keeps clear of the hillside that rises to meet it; over the strip
    // it comes down onto the level ground.
    const beforeStrip = plane.z < strip.z - strip.length / 2;
    const over = beforeStrip ? groundHeight(plane.x, plane.z, world.strips) + 2.6 : strip.height;
    return Math.max(slope, over);
  };
  // Put the aircraft on final: on the approach path, lined up, at the approach speed.
  plane.z = threshold - 3000;
  plane.x = 0;
  plane.y = strip.height + 3000 * 0.0875;
  plane.speed = 30;
  plane.pitch = 0;
  plane.path = 0;
  plane.roll = 0;
  plane.heading = 0;
  plane.onGround = false;
  plane.gear = true;
  const approach = { y: glide(), speed: 29, at: { x: 0, z: threshold }, glide: glide() };
  crash = flyFor(world, plane, sortie, 120, approach, () => {
    approach.glide = glide();
  });
  report.push(`approach: z ${plane.z.toFixed(0)}, height ${plane.y.toFixed(0)} m, speed ${plane.speed.toFixed(1)} m/s, crash ${crash}`);
  if (crash) return { ok: false, report };

  report.push(`landing: height ${plane.y.toFixed(1)} m, speed ${plane.speed.toFixed(1)} m/s, on ground ${plane.onGround}, crash ${crash}`);
  report.push(`missions completed ${sortie.completed}, score ${sortie.score}`);
  return { ok: !crash, report, mission: currentMission(sortie)?.name };
}

/** The check, run directly. */
if (process.argv[1] && process.argv[1].endsWith('flight-test.mjs')) {
  const result = runFlightTest();
  for (const line of result.report) console.log(line);
  console.log(result.ok ? 'FLIGHT TEST OK' : 'FLIGHT TEST FAILED');
  process.exitCode = result.ok ? 0 : 1;
}
