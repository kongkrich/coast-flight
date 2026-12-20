// The game loop: the screens, the fixed-step simulation and the drawing.
//
// The screens are: the title, the briefing before each mission, the flight, and the end of the
// sortie. The simulation runs at a fixed 60 steps a second whatever the display's rate, so the
// flying is the same on every machine.

import { FIELD, STEP } from './flight-model.js';
import { createControls, bindInput } from './input.js';
import { createAircraft, stepFlight } from './flight-physics.js';
import { checkMission, createSortie, currentMission, sortieScore, startMission } from './mission.js';
import { SCREEN_BRIEF, SCREEN_OVER, SCREEN_PLAY, SCREEN_TITLE, render } from './render.js';
import { createWorld } from './world.js';
import { makeShotState } from './shots.js';

/** Where the best score is kept between visits (this browser only). */
const BEST_KEY = 'coast-flight.best';

/** The game itself. */
export function createGame(canvas) {
  const context = canvas.getContext('2d');
  const controls = createControls();
  const world = createWorld();
  const plane = createAircraft(world);
  const sortie = createSortie(world);

  let screen = SCREEN_TITLE;
  let best = 0;
  let accumulator = 0;
  let last = 0;
  let running = false;
  let camera = { yaw: 0, pitch: 0 };

  try {
    best = Number(window.localStorage.getItem(BEST_KEY) ?? '0') || 0;
  } catch {
    best = 0;
  }

  /** Put the aircraft back on the strip and begin the next mission. */
  const restart = () => {
    plane.z = world.startZ;
    plane.x = world.startX;
    plane.y = world.startY + 1.2;
    plane.heading = world.startHeading;
    plane.pitch = 0;
    plane.roll = 0;
    plane.speed = 0;
    plane.climb = 0;
    plane.elevator = 0;
    plane.aileron = 0;
    plane.rudder = 0;
    plane.throttle = 0;
    plane.gear = false;
    plane.fuel = 42;
    plane.engine = true;
    plane.stalled = false;
    plane.crash = null;
    plane.onGround = false;
    for (const ring of world.rings) ring.passed = false;
    sortie.phase = 'briefing';
    sortie.crashed = false;
    sortie.crashReason = '';
    screen = SCREEN_BRIEF;
  };

  /** One simulation step. */
  const step = () => {
    if (screen !== SCREEN_PLAY) return;
    const outcome = stepFlight(plane, controls, world, STEP);
    if (outcome) {
      sortie.crashed = true;
      sortie.crashReason = outcome;
      screen = SCREEN_OVER;
      return;
    }
    if (checkMission(sortie, plane)) {
      if (sortie.crashed) {
        screen = SCREEN_OVER;
        return;
      }
      sortie.completed += 1;
      sortie.score = sortieScore(sortie, plane);
      if (sortie.completed >= 4) {
        screen = SCREEN_OVER;
        return;
      }
      sortie.mission += 1;
      startMission(sortie);
      screen = SCREEN_BRIEF;
    }
  };

  /** The frame: draw everything, and run the simulation for the time that has passed. */
  const frame = (now) => {
    if (!running) return;
    schedule();
    const seconds = last === 0 ? 0 : (now - last) / 1000;
    last = now;
    accumulator += Math.min(0.25, seconds);
    while (accumulator >= STEP) {
      accumulator -= STEP;
      step();
    }
    camera.yaw = controls.lookYaw;
    camera.pitch = controls.lookPitch;
    camera.lookYaw = controls.lookYaw;
    camera.lookPitch = controls.lookPitch;
    sortie.score = sortieScore(sortie, plane);
    render(context, {
      plane,
      world,
      sortie,
      mission: currentMission(sortie),
      screen,
      best,
      camera,
    });
    if (screen === SCREEN_OVER && sortie.score > best) {
      best = sortie.score;
      try {
        window.localStorage.setItem(BEST_KEY, String(best));
      } catch {
        /* the browser may refuse; the run still stands */
      }
    }
  };

  // The next frame: the browser's own when it runs it, and a timer when it does not (a hidden page,
  // or a headless browser that never paints).
  let scheduled = false;
  const schedule = () => {
    if (scheduled) return;
    scheduled = true;
    let ran = false;
    window.requestAnimationFrame((now) => {
      ran = true;
      scheduled = false;
      frame(now);
    });
    window.setTimeout(() => {
      if (ran) return;
      scheduled = false;
      frame(performance.now());
    }, 16);
  };

  const onKey = (code) => {
    if (screen === SCREEN_TITLE) {
      restart();
      return;
    }
    if (screen === SCREEN_BRIEF) {
      screen = SCREEN_PLAY;
      return;
    }
    if (screen === SCREEN_OVER) {
      sortie.mission = 0;
      sortie.completed = 0;
      sortie.totalTime = 0;
      sortie.log = [];
      restart();
      return;
    }
    void code;
  };

  bindInput(controls, canvas, onKey);

  return {
    /** Start the loop. */
    start() {
      if (running) return;
      running = true;
      schedule();
    },
    /** The state the screenshot scenes drive. */
    state: { plane, world, sortie, controls, camera },
    setScreen(next) {
      screen = next;
    },
  };
}

/** Boot the game. */
export function boot() {
  const canvas = document.getElementById('game');
  if (!canvas) return;
  const ratio = window.devicePixelRatio || 1;
  canvas.width = FIELD.width * ratio;
  canvas.height = FIELD.height * ratio;
  const context = canvas.getContext('2d');
  context.setTransform(ratio, 0, 0, ratio, 0, 0);

  // The screenshot mode: ?shot=start|play|end stages one frame of a real flight and draws it.
  const shot = new URLSearchParams(window.location.search).get('shot');
  if (shot) {
    const { world, plane, sortie, screen, mission } = makeShotState(shot);
    render(context, {
      plane,
      world,
      sortie,
      mission,
      screen,
      best: 0,
      camera: { yaw: 0, pitch: 0, lookYaw: 0, lookPitch: 0 },
    });
    document.getElementById('status').textContent = `Coast Flight screenshot: ${shot}.`;
    return;
  }

  const game = createGame(canvas);
  game.start();
}

// The game starts when the page loads.
boot();
