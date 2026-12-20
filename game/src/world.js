// The world the aircraft flies over: a long coast of hills, a sea, and the strips of runway
// scattered along it.
//
// The terrain is a pure function of distance along the world, so it can be read at any point
// without keeping a mesh: hills from two sine trains, a beach where the land meets the sea, and
// a gentle rise of the sea level along the coast.

import { WORLD } from './flight-model.js';

/** A small deterministic hash, so the world is the same every time it is built. */
function hash(n) {
  let x = Math.imul(n ^ 0x9e3779b9, 0x85ebca6b);
  x ^= x >>> 13;
  x = Math.imul(x, 0xc2b2ae35);
  x ^= x >>> 16;
  return (x >>> 0) / 4294967295;
}

/** A smooth noise in one dimension, from hashed control points. */
function noise(x, seed) {
  const i = Math.floor(x);
  const f = x - i;
  const a = hash(i + seed * 7919);
  const b = hash(i + 1 + seed * 7919);
  const t = f * f * (3 - 2 * f);
  return a + (b - a) * t;
}

/** The height of the sea's surface, in metres, at a distance along the world. */
export function seaLevel(z) {
  return (z / WORLD.viewDistance) * WORLD.seaSlope;
}

/**
 * The height of the land, in metres, at a distance along the world. The land runs beside the sea:
 * it is the sea's level plus the hills, and it drops to nothing where the coast is.
 */
export function terrainHeight(z) {
  const base = seaLevel(z);
  const hills = Math.sin(z / WORLD.hillWavelength) * WORLD.relief * 0.55;
  const fine = (noise(z / WORLD.hillWavelengthFine, 3) - 0.5) * 2 * WORLD.reliefFine;
  const ridge = (noise(z / 260, 11) - 0.5) * 34;
  const coast = Math.sin(z / 3400 + 1.2);
  // The coast line: where the land is high the hills stand well inland of the beach.
  const inland = Math.max(0, coast);
  return base + (hills + fine + ridge) * inland * 1.4;
}

/** The runway strips, placed along the world at fixed distances. */
export function buildRunways() {
  const strips = [];
  const spacing = 5200;
  for (let i = 0; i < WORLD.runwayCount; i += 1) {
    const z = 900 + i * spacing;
    const height = seaLevel(z) + 18;
    strips.push({
      id: i,
      z,
      height,
      /** The strip runs along the world, so the aircraft lands heading along it. */
      heading: 0,
      length: 1400,
      width: 45,
    });
  }
  return strips;
}

/** The height of the ground under a point, with the strips' level shelves cut into it. */
export function groundHeight(x, z, strips) {
  let height = terrainHeight(z);
  for (const strip of strips) {
    // The shelf runs the length of the strip and a good way beyond each end, so an aircraft on final
    // has level ground under it before it reaches the threshold.
    const reach = strip.length / 2 + 1600;
    if (Math.abs(z - strip.z) < reach) {
      const edge = Math.abs(z - strip.z) - strip.length / 2;
      const blend = edge <= 0 ? 1 : Math.max(0, 1 - edge / 1600);
      height = height * (1 - blend) + strip.height * blend;
    }
  }
  return height;
}

/** The beacons and target rings of the circuit mission. */
export function buildRings(strips) {
  const rings = [];
  const base = strips[0] ? strips[0].z : 900;
  const offsets = [2400, 3600, 4900];
  for (let i = 0; i < offsets.length; i += 1) {
    const z = base + offsets[i];
    rings.push({
      id: i,
      z,
      // The rings are near the flight path, so a pilot can line up on them: a small sideways offset
      // and a height that descends gently with the terrain.
      x: Math.sin(i * 2.1) * 110,
      // The rings sit between the ground and the cruise height, so they are reachable on the way out.
      y: Math.max(terrainHeight(z) + 90, seaLevel(z) + 150),
      radius: 120,
      passed: false,
    });
  }
  return rings;
}

/** The whole world, built once. */
export function createWorld() {
  const strips = buildRunways();
  return {
    strips,
    rings: buildRings(strips),
    /** The aircraft's starting place: on the first strip, at the west end, at a slow taxi speed. */
    startZ: strips[0].z - strips[0].length * 0.3,
    startX: 0,
    startY: strips[0].height,
    startHeading: 0,
  };
}
