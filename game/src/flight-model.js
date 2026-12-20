// The flight model: an aircraft that flies with lift and drag, trimmed for a speed, and a world
// of terrain it flies over.
//
// Every number the flight feels like lives here, so the rest of the game can be about the flying
// rather than about arithmetic.

/** The simulation's fixed step, in seconds: 60 updates a second whatever the display's rate. */
export const STEP = 1 / 60;

/** The logical playfield. The renderer scales it to the window. */
export const FIELD = { width: 1280, height: 720 };

/** The aircraft, in its own units. */
export const PLANE = {
  /** Nose-to-tail length, in world units. */
  length: 26,
  /** Wingspan, in world units. */
  span: 24,
  /** Mass, in kilograms. */
  mass: 1150,
  /** Wing area, in square metres: with the numbers here, the aircraft cruises at 60 m/s,
   *  stalls at 25 m/s and tops out at 88 m/s at full throttle. */
  wingArea: 19.68,
  /** Air density at sea level, in kilograms per cubic metre. */
  density: 1.225,
  /** Gravitational pull, in metres per second squared. */
  gravity: 9.81,
  /** How hard the wing bites at a given angle of attack. */
  liftSlope: 5.2,
  /** The best lift-to-drag ratio the wing can reach. */
  maxLiftToDrag: 9.5,
  /** How much attitude the elevator commands, as a fraction of its authority: the elevator trims the
   *  aircraft out at a small angle, so a full pull is about fourteen degrees of nose up. */
  pitchTrim: 0.3,
  /** The angle of attack the aircraft trims to, in radians: the one that balances its weight in
   *  level flight. The pilot's elevator works against this. */
  trimAlpha: 0.055,
  /** The angle of attack at which the wing stalls, in radians. */
  stallAngle: 0.29,
  /** How much lift the wing keeps after the stall, as a fraction of its best. */
  stallLiftFactor: 0.42,
  /** How much the drag grows with the angle of attack: the induced drag. */
  dragInduced: 4.5,
  /** The drag constant: how hard the air pushes back at a given speed. */
  dragConstant: 0.0683,
  /** The rate the nose turns with full elevator, in radians per second at low speed. */
  pitchRate: 0.62,
  /** The rate the nose turns with full elevator, in radians per second at high speed. */
  pitchRateFast: 0.34,
  /** The rate the nose yaws with full rudder, in radians per second. */
  yawRate: 0.42,
  /** The rate the aircraft rolls with full aileron, in radians per second. */
  rollRate: 1.5,
  /** How far the elevator is deflected per second of holding the key. */
  controlRate: 3.2,
  /** How fast the controls return to centre when released. */
  controlReturn: 4.4,
  /** The minimum and maximum the elevator may be deflected to. */
  elevatorMin: -1,
  elevatorMax: 1,
  /** The maximum the throttle may be set to, and its range. */
  throttleMin: 0,
  throttleMax: 1,
  /** Throttle changes per second of holding the key. */
  throttleRate: 0.75,
  /** Fuel burned per second at full throttle, in kilograms. */
  fuelBurnMax: 0.42,
  /** The aircraft's starting fuel, in kilograms. */
  fuelStart: 42,
  /** The extra fuel a full landing gear down costs per second. */
  gearFuelCost: 0.06,
  /** How much drag the gear adds, as a fraction of the base drag. */
  gearDragFactor: 0.16,
  /** The stall speed, in metres per second: below it the wing cannot hold the aircraft up. */
  stallSpeed: 26,
  /** The best glide speed, in metres per second. */
  bestGlideSpeed: 44,
  /** The maximum speed the aircraft can reach in level flight. */
  maxSpeed: 92,
};

/** The engine's thrust, in newtons, at full throttle and sea level. */
export const THRUST_MAX = 6400;

/** The world the aircraft flies over. */
export const WORLD = {
  /** How far ahead the terrain is built, in metres. */
  viewDistance: 5200,
  /** The height of the terrain's hills above the sea, in metres. */
  relief: 260,
  /** The wavelength of the hills, in metres. */
  hillWavelength: 1900,
  /** The wavelength of the smaller hills, in metres. */
  hillWavelengthFine: 620,
  /** How tall the smaller hills are, in metres. */
  reliefFine: 52,
  /** How much the sea's level changes over the whole world, in metres. */
  seaSlope: 18,
  /** How many runway strips the world holds. */
  runwayCount: 3,
};

/** The wind, in metres per second: a slow headwind and a slow crosswind, both varying with the
 *  hour and the place, so the pilot has to keep correcting for them. */
export const WIND = {
  /** The strongest the headwind gets, in metres per second. */
  headMax: 4.5,
  /** The strongest the crosswind gets, in metres per second. */
  crossMax: 1.6,
  /** How long the wind takes to swing from one side to the other, in hours. */
  period: 90,
  /** How much the wind changes over the ground, in metres per second per kilometre. */
  gradient: 0.7,
};

/** The missions, in the order they are flown. */
export const MISSIONS = [
  {
    id: 'departure',
    name: 'Departure',
    brief: 'Take off from the strip, climb to 300 m and hold it.',
    goal: 'reach 300 m',
  },
  {
    id: 'ring',
    name: 'Target Ring',
    brief: 'Fly through the three target rings, in order.',
    goal: 'fly through 3 rings',
  },
  {
    id: 'circuit',
    name: 'Circuit',
    brief: 'Fly the circuit: past the beacon, then back to the strip.',
    goal: 'complete the circuit',
  },
  {
    id: 'landing',
    name: 'Landing',
    brief: 'Land on the strip: on the centreline, under 4 m/s down, on the wheels.',
    goal: 'land safely',
  },
];

/** The palette: a dawn over water and dark hills. */
export const PALETTE = {
  skyTop: '#2b4a7a',
  skyMid: '#5d86b8',
  skyLow: '#e8a870',
  sea: '#2c4d70',
  seaShallow: '#3d6a90',
  hillFar: '#4a6178',
  hillNear: '#33485c',
  ground: '#4e6440',
  strip: '#4a4f56',
  stripEdge: '#c8c2a8',
  plane: '#d8dde3',
  planeTrim: '#c8442f',
  cockpit: '#1e2530',
  glass: '#7fb3d5',
  hud: '#7ef0b0',
  hudWarn: '#ffb648',
  hudBad: '#ff5a52',
  panel: '#10141b',
  text: '#eef3f8',
  muted: '#8fa0b4',
  ring: '#ffd166',
  ringDone: '#7ef0b0',
  beacon: '#ff5a52',
};

/** The font stack: only fonts a browser already has, so nothing is loaded over the network. */
export const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';

/** The monospace stack, for the instrument readouts. */
export const MONO = 'ui-monospace, "Cascadia Mono", "Consolas", monospace';
