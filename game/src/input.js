// The pilot's hands: the keyboard and the mouse.
//
// Keyboard flies the aircraft (pitch, roll, yaw, throttle, gear, brakes). The mouse holds the
// camera's look-around, and it never takes the controls away from the keyboard.

const KEY_MAP = {
  ArrowUp: 'pitch',
  KeyW: 'pitch',
  ArrowDown: 'negPitch',
  KeyS: 'negPitch',
  ArrowLeft: 'roll',
  KeyA: 'roll',
  ArrowRight: 'negRoll',
  KeyD: 'negRoll',
  KeyQ: 'yaw',
  KeyE: 'yaw',
  KeyR: 'throttleUp',
  KeyF: 'throttleDown',
  KeyG: 'gear',
  KeyB: 'brake',
  ShiftLeft: 'throttleUp',
  ShiftRight: 'throttleUp',
  ControlLeft: 'throttleDown',
  ControlRight: 'throttleDown',
};

/** The controls the flight model reads. */
export function createControls() {
  return {
    pitch: 0,
    roll: 0,
    yaw: 0,
    throttleUp: false,
    throttleDown: false,
    gearPressed: false,
    brake: false,
    /** The mouse's look, in radians, and where it is on the screen. */
    lookYaw: 0,
    lookPitch: 0,
    mouseX: 0,
    mouseY: 0,
    /** Any key at all, for the title and the game-over screens. */
    anyPressed: false,
  };
}

/** Wire the browser's keyboard and mouse to a controls object. */
export function bindInput(controls, canvas, onKey) {
  const held = new Set();

  const update = () => {
    const pitchUp = held.has('pitch');
    const pitchDown = held.has('negPitch');
    const rollLeft = held.has('roll');
    const rollRight = held.has('negRoll');
    controls.pitch = (pitchUp ? 1 : 0) - (pitchDown ? 1 : 0);
    controls.roll = (rollLeft ? 1 : 0) - (rollRight ? 1 : 0);
    controls.yaw = (held.has('yaw') ? 1 : 0);
    controls.throttleUp = held.has('throttleUp');
    controls.throttleDown = held.has('throttleDown');
    controls.brake = held.has('brake');
  };

  const onKeyDown = (event) => {
    const action = KEY_MAP[event.code];
    if (!action) {
      if (onKey) onKey(event.code, event);
      return;
    }
    event.preventDefault();
    controls.anyPressed = true;
    if (action === 'gear') {
      controls.gearPressed = true;
      return;
    }
    held.add(action);
    update();
  };

  const onKeyUp = (event) => {
    const action = KEY_MAP[event.code];
    if (!action) return;
    event.preventDefault();
    held.delete(action);
    update();
  };

  const onMouseMove = (event) => {
    const rect = canvas.getBoundingClientRect();
    controls.mouseX = event.clientX - rect.left;
    controls.mouseY = event.clientY - rect.top;
    // The look follows the mouse, but only a little: it is a glance, not a camera on a string.
    const nx = (controls.mouseX / rect.width) * 2 - 1;
    const ny = (controls.mouseY / rect.height) * 2 - 1;
    controls.lookYaw = nx * 0.42;
    controls.lookPitch = -ny * 0.26;
  };

  const onBlur = () => {
    held.clear();
    update();
  };

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', onBlur);
  canvas.addEventListener('mousemove', onMouseMove);

  return () => {
    window.removeEventListener('keydown', onKeyDown);
    window.removeEventListener('keyup', onKeyUp);
    window.removeEventListener('blur', onBlur);
    canvas.removeEventListener('mousemove', onMouseMove);
  };
}
