// The flying itself: lift, drag, thrust, the stall, the gear, and the fuel.
//
// The model is the standard two-degree-of-freedom point-mass model, so it is stable and it behaves
// like an aeroplane rather than like a number that happened to come out of a spreadsheet:
//
//   the speed follows the thrust less the drag;
//   the flight path angle follows the lift along the path less the weight along the path;
//   the pitch attitude is what the pilot commands through the elevator, and the angle of attack is
//   the difference between the attitude and the flight path.
//
// Nothing is tuned to a screenshot: the aircraft flies the same way at any speed, and the numbers in
// flight-model.js are a real aeroplane's (cruise at 60 m/s, stall at 25 m/s, 92 m/s at full throttle).

import { FIELD, PLANE, STEP, THRUST_MAX, WIND, WORLD } from './flight-model.js';
import { groundHeight, seaLevel } from './world.js';

/** The wind at a point: a headwind that grows along the coast and a crosswind that swings slowly. */
export function windAt(x, z, time) {
  const swing = Math.sin((time / WIND.period) * Math.PI * 2);
  const along = Math.sin((z / 1000) * WIND.gradient);
  return {
    /** The wind's push along the world, in metres per second: the headwind pushes against +z. */
    head: -WIND.headMax * swing * along,
    /** The wind's push across the world, in metres per second. */
    cross: WIND.crossMax * Math.cos((time / WIND.period) * Math.PI * 2),
  };
}

/** The lift coefficient at an angle of attack, with the stall past the limit. */
function liftCoefficient(alpha) {
  const limit = PLANE.stallAngle;
  const magnitude = Math.abs(alpha);
  if (magnitude <= limit) return PLANE.liftSlope * alpha;
  // Past the stall the wing stops working and the lift falls away.
  const over = Math.min(1, (magnitude - limit) / limit);
  const peak = PLANE.liftSlope * limit;
  const stalled = peak * PLANE.stallLiftFactor + (peak - peak * PLANE.stallLiftFactor) * (1 - over);
  return Math.sign(alpha) * stalled;
}

/** The drag coefficient at an angle of attack. */
function dragCoefficient(alpha) {
  return PLANE.dragConstant * (1 + PLANE.dragInduced * alpha * alpha);
}

/** The aircraft, in its own state. */
export function createAircraft(world) {
  return {
    /** The position along the world, in metres. */
    z: world.startZ,
    /** The height above the sea, in metres. */
    y: world.startY,
    /** The sideways offset from the centre of the world, in metres. */
    x: world.startX,
    /** The heading, in radians: 0 is along the world, positive is to the right. */
    heading: world.startHeading,
    /** The pitch attitude, in radians: positive is nose up. */
    pitch: 0,
    /** The flight path angle, in radians: positive is climbing. */
    path: 0,
    /** The roll, in radians: positive is right wing down. */
    roll: 0,
    /** The speed along the flight path, in metres per second. */
    speed: 0,
    /** The rate of climb, in metres per second. */
    climb: 0,
    /** The hours flown, which the wind swings with. */
    time: 0,
    /** The elevator, from -1 (nose down) to 1 (nose up). */
    elevator: 0,
    /** The aileron, from -1 (roll left) to 1 (roll right). */
    aileron: 0,
    /** The rudder, from -1 (yaw left) to 1 (yaw right). */
    rudder: 0,
    /** The throttle, from 0 to 1. */
    throttle: 0,
    /** Whether the landing gear is down. */
    gear: false,
    /** The fuel left, in kilograms. */
    fuel: PLANE.fuelStart,
    /** Whether the engine is running. */
    engine: true,
    /** True while the wing is stalled. */
    stalled: false,
    /** Whether the aircraft is on its wheels. */
    onGround: true,
    /** The ground impact, if the aircraft has just hit something. */
    crash: null,
  };
}

/**
 * One step of flight. `controls` holds the keys the pilot is holding: pitch (up or down), roll
 * (left or right), yaw, throttle up or down, and the gear.
 */
export function stepFlight(plane, controls, world, dt = STEP) {
  if (plane.crash) return plane.crash;

  // The controls move towards what the pilot is asking for, and spring back when released.
  const towards = (current, wanted, rate, min, max) => {
    const step = rate * dt;
    if (wanted > current) return Math.min(max, current + step);
    if (wanted < current) return Math.max(min, current - step);
    return current;
  };
  plane.elevator = towards(plane.elevator, controls.pitch, controls.pitch ? PLANE.controlRate : PLANE.controlReturn, PLANE.elevatorMin, PLANE.elevatorMax);
  plane.aileron = towards(plane.aileron, controls.roll, controls.roll ? PLANE.controlRate : PLANE.controlReturn, -1, 1);
  plane.rudder = towards(plane.rudder, controls.yaw, controls.yaw ? PLANE.controlRate : PLANE.controlReturn, -1, 1);
  if (controls.throttleUp) plane.throttle = Math.min(PLANE.throttleMax, plane.throttle + PLANE.throttleRate * dt);
  if (controls.throttleDown) plane.throttle = Math.max(PLANE.throttleMin, plane.throttle - PLANE.throttleRate * dt);
  if (controls.gearPressed) plane.gear = !plane.gear;

  // The engine: thrust along the nose, less when the fuel runs out.
  const thrust = plane.engine && plane.fuel > 0 ? plane.throttle * THRUST_MAX : 0;
  if (plane.engine && plane.fuel > 0) {
    plane.fuel = Math.max(0, plane.fuel - (PLANE.fuelBurnMax * plane.throttle + (plane.gear ? PLANE.gearFuelCost : 0)) * dt);
    if (plane.fuel <= 0) plane.engine = false;
  }

  const ground = Math.max(seaLevel(plane.z), groundHeight(plane.x, plane.z, world.strips));
  const wasOnGround = plane.onGround;
  // The clock runs on every step, on the ground as well as in the air.
  plane.time += dt / 3600;
  const onGround = plane.y <= ground + 0.1;
  const weight = PLANE.mass * PLANE.gravity;

  if (onGround) {
    // Whether the aircraft was already on the ground: one that was flying has just arrived.
    return stepOnGround(plane, controls, world, ground, thrust, dt, !wasOnGround);
  }

  // The wind at the aircraft: a headwind that grows along the coast and a crosswind that swings slowly.
  const wind = windAt(plane.x, plane.z, plane.time);
  // The wind's push, in world axes: along the world and across it.
  const windZ = wind.head;
  const windX = wind.cross;
  // The airspeed is the speed through the air: the ground speed less the wind's push along the nose.
  const alongWind = windZ * Math.cos(plane.heading) + windX * Math.sin(plane.heading);
  const airspeed = Math.max(0.1, plane.speed - alongWind);

  // In the air: the angle of attack is the attitude minus the flight path.
  const alpha = plane.pitch - plane.path;
  plane.stalled = airspeed < PLANE.stallSpeed || Math.abs(alpha) > PLANE.stallAngle;

  const q = 0.5 * PLANE.density * airspeed * airspeed;
  const cl = liftCoefficient(alpha);
  const cd = dragCoefficient(alpha) * (plane.gear ? 1 + PLANE.gearDragFactor : 1);
  const lift = q * PLANE.wingArea * cl;
  const drag = q * PLANE.wingArea * cd;

  // The speed: the thrust along the nose less the drag.
  plane.speed += ((thrust * Math.cos(plane.pitch) - drag) / PLANE.mass) * dt;
  plane.speed = Math.max(0, plane.speed);

  // The flight path: the lift along the path less the weight along it.
  const pathRate = (lift * Math.cos(plane.pitch) - weight * Math.cos(plane.path)) / (PLANE.mass * airspeed);
  plane.path += pathRate * dt;
  plane.path = Math.max(-1.3, Math.min(1.3, plane.path));

  // The climb rate follows from the flight path.
  plane.climb = plane.speed * Math.sin(plane.path);

  // The pitch attitude: the elevator's command, at a rate the pilot can manage.
  const authority = PLANE.pitchRate + (PLANE.pitchRateFast - PLANE.pitchRate) * Math.min(1, airspeed / PLANE.maxSpeed);
  const wantedPitch = PLANE.trimAlpha + plane.elevator * authority * PLANE.pitchTrim;
  const pitchRate = (wantedPitch - plane.pitch) * 2.6;
  plane.pitch += pitchRate * dt;

  // The roll: the ailerons, with the wing's own spiral stability pulling it level.
  const rollAuthority = PLANE.rollRate * Math.min(1, airspeed / 20);
  plane.roll += (plane.aileron * rollAuthority - plane.roll * 3.2) * dt;

  // The yaw: the rudder, and the bank. A banked aircraft turns because the lift's horizontal component
  // turns it: the rate of turn is the lift divided by the weight, times the sine of the bank.
  const turnRate = (lift / Math.max(1, weight)) * Math.sin(plane.roll);
  const rudderTurn = plane.rudder * PLANE.yawRate * Math.min(1, airspeed / 16);
  plane.heading += (turnRate + rudderTurn) * dt;

  // The position: the aircraft's own motion, plus the wind's push.
  const along = plane.speed * Math.cos(plane.path);
  plane.z += (along * Math.cos(plane.heading) + windZ) * dt;
  plane.x += (along * Math.sin(plane.heading) + windX) * dt;
  plane.y += plane.climb * dt;

  // The ground: the aircraft must not go below the terrain or the sea.
  if (plane.y <= ground) {
    plane.y = ground;
    plane.onGround = true;
    return stepOnGround(plane, controls, world, ground, thrust, dt, true);
  }
  plane.onGround = false;
  return null;
}

/** The aircraft on its wheels: rolling along, and rotating for take-off. */
function stepOnGround(plane, controls, world, ground, thrust, dt, arriving) {
  const sink = -plane.climb;
  const onStrip = world.strips.some((strip) => Math.abs(plane.z - strip.z) < strip.length / 2 && Math.abs(plane.x) < strip.width);

  if (arriving) {
    // The aircraft has just touched down. A landing is good when it is on the strip, with the gear
    // down, slow, level and not sinking fast.
    if (plane.gear && onStrip && sink < 4.5 && plane.speed < PLANE.stallSpeed * 1.9 && Math.abs(plane.pitch) < 0.18) {
      plane.y = ground;
      plane.path = 0;
      plane.climb = 0;
      plane.pitch = 0;
      plane.onGround = true;
      // The brakes: the aircraft slows on the strip and stops.
      plane.speed = Math.max(0, plane.speed - (controls.brake ? 40 : 22) * dt);
      return null;
    }
    // Rolling out past the end of the strip is not a crash, as long as the ground there is level.
    const level = Math.abs(ground - world.strips[0].height) < 1.5;
    if (plane.gear && !onStrip && level && plane.speed < PLANE.stallSpeed * 1.6 && Math.abs(plane.pitch) < 0.14) {
      plane.y = ground;
      plane.path = 0;
      plane.climb = 0;
      plane.pitch = 0;
      plane.onGround = true;
      plane.speed = Math.max(0, plane.speed - 12 * dt);
      return null;
    }
    plane.crash = onStrip ? 'landed hard' : 'hit the ground';
    return plane.crash;
  }

  plane.y = ground;
  plane.climb = 0;
  plane.path = 0;
  plane.roll *= 0.9;
  plane.onGround = true;

  // The elevator rotates the nose for take-off.
  const rotation = plane.elevator * 1.1 * Math.min(1, plane.speed / 20);
  plane.pitch = Math.max(0, Math.min(0.3, plane.pitch + rotation * dt - 0.3 * dt));

  if (plane.speed < PLANE.stallSpeed * 1.4 && Math.abs(plane.heading) < 0.35 && onStrip) {
    // Rolling: the wheels carry the weight and the throttle pushes the aircraft along.
    plane.speed += (thrust * 0.75 / PLANE.mass) * dt;
    plane.speed = Math.max(0, plane.speed - 0.5 * dt);
    plane.z += plane.speed * dt;
    if (plane.pitch > 0.07 && plane.speed > PLANE.stallSpeed * 1.2) {
      // The nose is up and the aircraft is flying: leave the ground.
      plane.y = ground + 0.15;
      plane.onGround = false;
      plane.path = Math.max(0.02, plane.pitch - PLANE.trimAlpha);
    }
    return null;
  }
  if (plane.speed < 6 && Math.abs(plane.heading) < 0.4 && onStrip) {
    // Taxiing.
    plane.speed += (thrust * 0.6 / PLANE.mass) * dt;
    plane.speed = Math.max(0, plane.speed - 0.4 * dt);
    plane.z += plane.speed * dt;
    return null;
  }
  plane.crash = onStrip ? 'landed hard' : 'hit the ground';
  return plane.crash;
}

/** The speed the aircraft would settle at in level flight at a given throttle, in metres per second. */
export function trimSpeed(throttle) {
  const thrust = throttle * THRUST_MAX;
  const v2 = (2 * thrust) / (PLANE.density * PLANE.wingArea * PLANE.dragConstant);
  return Math.sqrt(Math.max(0, v2));
}

/** How far the aircraft is from the strip it is heading for, in metres. */
export function distanceToStrip(plane, strip) {
  return Math.hypot(plane.z - strip.z, plane.x);
}

/** The world bounds the aircraft is kept inside. */
export const BOUNDS = { halfWidth: FIELD.width * 6, minZ: -2000, maxZ: WORLD.viewDistance * 4 };
