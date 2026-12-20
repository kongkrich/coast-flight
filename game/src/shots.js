// The screenshot scenes behind ?shot=start|play|end.
//
// Each scene plays the real rules forward from a fresh sortie, steered by an autopilot that flies
// the way a careful pilot would: it holds the nose on the horizon, keeps the speed near the trim
// speed for the throttle, turns towards the next target, and puts the gear down and the throttle
// back for the landing. The frame is then what a short flight really looks like, and the same seed
// always gives the same frame.

import { FIELD, MISSIONS, PLANE } from './flight-model.js';
import { createAircraft, stepFlight, trimSpeed } from './flight-physics.js';
import { checkMission, createSortie, currentMission } from './mission.js';
import { SCREEN_OVER, SCREEN_PLAY, SCREEN_TITLE } from './render.js';
import { createWorld } from './world.js';

const STEP = 1 / 60;
/** How many seconds of flight each scene shows. */
const START_SECONDS = 3;
const PLAY_SECONDS = 26;
const END_SECONDS = 40;

/** The autopilot's hands: the controls it holds this step. */
function fly(sortie, plane, world, seconds, mode) {
  const controls = {
    pitch: 0,
    roll: 0,
    yaw: 0,
    throttleUp: false,
    throttleDown: false,
    gearPressed: false,
    brake: false,
  };
  const steps = Math.round(seconds / STEP);
  for (let i = 0; i < steps; i += 1) {
    // The target height: the climb for the departure, then the height of the rings.
    let wantY = 320;
    if (mode === 'end') wantY = 90;
    if (mode === 'play') {
      const rings = world.rings.filter((ring) => !ring.passed);
      if (rings.length) wantY = rings[0].y;
    }
    // The target along the world: the next ring, or the strip for the landing.
    let wantZ = plane.z + 900;
    if (mode === 'end') {
      const strip = world.strips[0];
      wantZ = strip.z + 400;
    } else if (mode === 'play') {
      const rings = world.rings.filter((ring) => !ring.passed);
      if (rings.length) wantZ = rings[0].z;
    }

    const heightError = wantY - plane.y;
    const wantPitch = Math.max(-0.22, Math.min(0.26, heightError * 0.0055 - plane.climb * 0.035));
    controls.pitch = wantPitch > plane.pitch + 0.02 ? 1 : wantPitch < plane.pitch - 0.02 ? -1 : 0;

    // The heading: turn towards the target, and roll into the turn.
    let wantHeading = 0;
    if (mode === 'play') {
      const rings = world.rings.filter((ring) => !ring.passed);
      if (rings.length) wantHeading = Math.atan2(rings[0].x - plane.x, rings[0].z - plane.z);
    }
    let headingError = wantHeading - plane.heading;
    while (headingError > Math.PI) headingError -= Math.PI * 2;
    while (headingError < -Math.PI) headingError += Math.PI * 2;
    const wantRoll = Math.max(-0.6, Math.min(0.6, headingError * 1.4));
    controls.roll = wantRoll > plane.roll + 0.03 ? 1 : wantRoll < plane.roll - 0.03 ? -1 : 0;
    controls.yaw = 0;

    // The throttle: the trim speed for the climb, and idle for the landing.
    const target = mode === 'end' ? 34 : trimSpeed(mode === 'play' ? 0.72 : 0.62);
    const tooFast = plane.speed > target + 2;
    const tooSlow = plane.speed < target - 2;
    controls.throttleUp = tooSlow && plane.throttle < 0.98;
    controls.throttleDown = tooFast && plane.throttle > 0.02;
    if (mode === 'end') {
      // The approach: the gear down and the throttle back.
      if (plane.z > world.strips[0].z - 700 && !plane.gear) controls.gearPressed = true;
      if (plane.gear && plane.z > world.strips[0].z - 300) {
        plane.throttle = Math.min(plane.throttle, 0.28);
        controls.throttleUp = false;
      }
    }

    const outcome = stepFlight(plane, controls, world, STEP);
    if (outcome) break;
    checkMission(sortie, plane);
    if (sortie.crashed) break;
  }
}

/**
 * Set the game up for the named scene (start, play or end; any other name is start) and return the
 * screen to draw over it.
 */
export function stageShot(name, world, plane, sortie) {
  world.rings.forEach((ring) => {
    ring.passed = false;
  });
  sortie.mission = 0;
  sortie.completed = 0;
  sortie.totalTime = 0;
  sortie.time = 0;
  sortie.crashed = false;
  sortie.crashReason = '';
  sortie.log = [];
  plane.z = world.startZ;
  plane.x = world.startX;
  plane.y = world.startY + 1.2;
  plane.heading = 0;
  plane.pitch = 0;
  plane.roll = 0;
  plane.speed = 0;
  plane.climb = 0;
  plane.elevator = 0;
  plane.aileron = 0;
  plane.rudder = 0;
  plane.throttle = 0;
  plane.gear = false;
  plane.fuel = PLANE.fuelStart;
  plane.engine = true;
  plane.stalled = false;
  plane.crash = null;
  plane.onGround = false;

  if (name === 'play') {
    // The departure, flown to the rings.
    sortie.mission = 1;
    fly(sortie, plane, world, PLAY_SECONDS, 'play');
    return { screen: SCREEN_PLAY, mission: MISSIONS[1] };
  }
  if (name === 'end') {
    // The landing, brought home.
    sortie.mission = 3;
    fly(sortie, plane, world, END_SECONDS, 'end');
    return { screen: sortie.crashed ? SCREEN_OVER : SCREEN_PLAY, mission: MISSIONS[3] };
  }
  // The start: the aircraft on the strip, the engine running.
  plane.throttle = 0.2;
  for (let i = 0; i < START_SECONDS / STEP; i += 1) {
    stepFlight(plane, { pitch: 0, roll: 0, yaw: 0, throttleUp: false, throttleDown: false, gearPressed: false, brake: false }, world, STEP);
  }
  return { screen: SCREEN_TITLE, mission: MISSIONS[0] };
}

/** Build a fresh world, aircraft and sortie for a screenshot. */
export function makeShotState(name) {
  const world = createWorld();
  const plane = createAircraft(world);
  const sortie = createSortie(world);
  const staged = stageShot(name, world, plane, sortie);
  return { world, plane, sortie, ...staged };
}

/** The field size, so the screenshot code can size its canvas. */
export const FIELD_SIZE = FIELD;
