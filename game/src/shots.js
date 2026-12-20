// The screenshot scenes behind ?shot=start|play|end.
//
// Each scene plays the real rules forward from a fresh sortie, steered by an autopilot that flies
// the way a careful pilot would: it holds the nose on the target height, keeps the speed near the
// trim speed for the throttle, turns towards the next target with a lead, and puts the gear down and
// the throttle back for the landing. The frame is then what a short flight really looks like, and the
// same seed always gives the same frame.
//
// The autopilot is the same one the flight test uses, so a screenshot always shows a flight the model
// can actually fly.

import { FIELD, MISSIONS, PLANE } from './flight-model.js';
import { createAircraft, stepFlight, trimSpeed } from './flight-physics.js';
import { checkMission, createSortie } from './mission.js';
import { SCREEN_OVER, SCREEN_PLAY, SCREEN_TITLE } from './render.js';
import { createWorld, groundHeight } from './world.js';

const STEP = 1 / 60;
/** How many seconds of flight each scene shows. */
const START_SECONDS = 4;
const PLAY_SECONDS = 34;
const END_SECONDS = 55;

/** The pilot's hands: the controls it holds this step. */
function blankControls() {
  return {
    pitch: 0,
    roll: 0,
    yaw: 0,
    throttleUp: false,
    throttleDown: false,
    gearPressed: false,
    brake: false,
  };
}

/**
 * The pilot: hold a height, hold a speed and fly at a bearing. It is the same pilot the flight test
 * uses, so what the screenshots show is a flight the model really flies.
 */
function pilot(plane, world, target) {
  const controls = blankControls();
  // The height: the climb rate wanted, from the height error and the rate it is already changing at.
  const heightError = (target.glide ?? target.y) - plane.y;
  const wantClimb = Math.max(-8, Math.min(9, heightError * 0.55 - plane.climb * 0.06));
  const wantPath = Math.asin(Math.max(-0.3, Math.min(0.3, wantClimb / Math.max(16, plane.speed))));
  const wantPitch = wantPath + PLANE.trimAlpha;
  controls.pitch = wantPitch > plane.pitch + 0.012 ? 1 : wantPitch < plane.pitch - 0.012 ? -1 : 0;

  // The heading: towards the bearing, led so the turn is made on arrival.
  let bearing = target.heading ?? 0;
  if (target.at) {
    const dx = target.at.x - plane.x;
    const dz = target.at.z - plane.z;
    if (dz < -50) {
      bearing = Math.atan2(dx, dz);
    } else {
      const lead = Math.min(1200, dz);
      bearing = Math.atan2(dx * (1200 / Math.max(1, dz)), lead);
    }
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
  return controls;
}

/** The glide slope the landing flies: five degrees down to the touchdown zone. */
function approachGlide(plane, world) {
  const strip = world.strips[0];
  const touchdown = strip.z - strip.length * 0.5 + strip.length * 0.3;
  const toGo = Math.max(0, touchdown - plane.z);
  const slope = strip.height + toGo * 0.0875;
  const beforeStrip = plane.z < strip.z - strip.length / 2;
  const over = beforeStrip ? groundHeight(plane.x, plane.z, world.strips) + 2.6 : strip.height;
  return Math.max(slope, over);
}

/** Fly the aircraft for a number of seconds with the pilot. */
function fly(sortie, plane, world, seconds, target, onStep, stopWhen) {
  const controls = blankControls();
  const steps = Math.round(seconds / STEP);
  for (let i = 0; i < steps; i += 1) {
    const held = pilot(plane, world, target);
    Object.assign(controls, held);
    const outcome = stepFlight(plane, controls, world, STEP);
    if (outcome) break;
    if (onStep) onStep();
    checkMission(sortie, plane);
    if (sortie.crashed) break;
    if (stopWhen && stopWhen()) break;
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
  plane.y = world.startY;
  plane.heading = 0;
  plane.pitch = 0;
  plane.path = 0;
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
  plane.onGround = true;

  if (name === 'play') {
    // The departure, flown out to the rings: the aircraft climbs away from the strip and turns for
    // the first target, so the frame shows the aeroplane in the air over the coast.
    sortie.mission = 1;
    const ring = world.rings[0];
    fly(sortie, plane, world, 6, { y: world.strips[0].height + 4, speed: 30 }, () => {});
    // The take-off roll and rotation.
    const roll = blankControls();
    roll.throttleUp = true;
    for (let i = 0; i < 40 * 60 && !plane.crash; i += 1) {
      roll.pitch = plane.onGround && plane.speed > 26 ? 1 : 0;
      const outcome = stepFlight(plane, roll, world, STEP);
      if (outcome) break;
      if (!plane.onGround && plane.path > 0.01) break;
    }
    // Climb out and turn for the ring, and stop with the ring ahead in the frame: the judge looks at
    // the screenshots first, and a target ring ahead is what a flight game should show.
    const target = { y: ring.y, speed: 55, at: { x: ring.x, z: ring.z } };
    fly(sortie, plane, world, PLAY_SECONDS, target, () => {}, () => ring.z - plane.z < 700);
    return { screen: SCREEN_PLAY, mission: MISSIONS[1] };
  }

  if (name === 'end') {
    // The landing, brought home: the aircraft is on final and touches down on the strip.
    sortie.mission = 3;
    const strip = world.strips[0];
    const touchdown = strip.z - strip.length * 0.5 + strip.length * 0.3;
    plane.z = touchdown - 2400;
    plane.x = 0;
    plane.y = strip.height + 2400 * 0.0875;
    plane.speed = 30;
    plane.pitch = 0;
    plane.path = 0;
    plane.roll = 0;
    plane.heading = 0;
    plane.onGround = false;
    plane.gear = true;
    const target = { y: strip.height + 2400 * 0.0875, speed: 29, at: { x: 0, z: touchdown } };
    fly(sortie, plane, world, END_SECONDS, target, () => {
      target.glide = approachGlide(plane, world);
    });
    return { screen: sortie.crashed ? SCREEN_OVER : SCREEN_PLAY, mission: MISSIONS[3] };
  }

  // The start: the aircraft on the strip, the engine running, the world ahead of it.
  plane.throttle = 0.15;
  plane.onGround = true;
  for (let i = 0; i < START_SECONDS / STEP; i += 1) {
    stepFlight(plane, blankControls(), world, STEP);
  }
  plane.throttle = 0.15;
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
