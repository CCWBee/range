// RANGE input: the keyboard map, the pointer lock, the mouse cursor and the pause state.
//
// The lock is the single source of truth for whether the sim runs. A mousedown while unlocked only
// asks for the lock and is never a gun event; leaving the lock (which is what Esc does, in the
// browser, not here) pauses; a click while paused asks for the lock again and the game stays paused
// until it is granted, because Chrome refuses the request for about a second after an Esc exit.
import * as THREE from '../vendor/three.module.js';
import { stage } from './stage.js';

const V3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);

const HELD = new Set([
  'KeyW', 'KeyS', 'KeyA', 'KeyD', 'KeyQ', 'KeyE', 'KeyX', 'KeyC', 'KeyZ', 'KeyU', 'KeyB', 'Space',
  'ShiftLeft', 'ShiftRight', 'ControlLeft', 'ControlRight',
  'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight',
]);

// One-shot keys and the action each fires.
const ACTIONS = {
  KeyF: 'mode', Digit2: 'bomb', Digit3: 'bomb', KeyG: 'gear', KeyV: 'camera', KeyR: 'restart',
  Digit5: 'missile', Slash: 'missile',
  End: 'target', Digit6: 'target', KeyT: 'target',
  KeyH: 'help', KeyI: 'help', KeyP: 'pause', KeyM: 'mute', Backquote: 'devCamera',
};

export class Input {
  constructor(canvas) {
    this.canvas = canvas;
    this.keys = new Set();
    // Every key under a finger, which a pause does not forget. `stale`: those that were already down when a
    // sortie began, which do nothing in it until they are let go and pressed again.
    this.down = new Set();
    this.stale = new Set();
    this.cursor = new THREE.Vector2();
    this.gunHeld = false;
    this.paused = false;
    this.running = false;
    this.manual = false;
    this.sensitivity = 1.0;
    this.handlers = {};
    this.ray = new THREE.Raycaster();
    this.worldAim = null;
    this.pendingMouse = new THREE.Vector2();
    this.look = new THREE.Vector2();
    this.returningLook = false;
    this.aimState = { direction: null, active: false };
    // Touch mode: the sim runs under a virtual lock, since phones have no pointer lock.
    this.virtualLock = false;
    // A game controller holds the sim the same way while it flies, and a mouse click still takes the real lock from it.
    // `byPad` is true while one of its buttons presses a page button. `watchHeld`: its button for following a weapon.
    this.padLock = false;
    this.byPad = false;
    this.watchHeld = false;
    // Set by the controller's side when the keys, the mouse or a finger take the aircraft from it, cleared when it takes it.
    this.padLet = false;
    // While the view is unavailable a click must not take the controls back.
    this.suspended = false;
    // A stop screen with buttons has the cursor. `released`: the page gave the lock back itself, so
    // the sortie runs on. `stopScreen`: a click on the view takes no lock while the buttons stand.
    this.released = false;
    this.stopScreen = false;
    // While a sortie runs, leaving the page asks first. Ctrl is the throttle-down and brake key and
    // W lowers the nose, so a landing hand holds exactly the chord a browser reads as close tab, and
    // no page can cancel that one with preventDefault. The prompt is the only thing a page can do.
    // A deliberate reload (the RELOAD buttons) clears it first with allowLeave().
    this.leaveGuard = true;
    this.attach();
  }

  on(name, handler) { this.handlers[name] = handler; }

  fire(name, value) { if (this.handlers[name]) this.handlers[name](value); }

  get pointerHeld() { return document.pointerLockElement === this.canvas; }
  get locked() { return this.virtualLock || this.padLock || this.pointerHeld; }
  // The mouse flying on the controller's hold with no pointer lock: past the edge of the screen it gives no more movement.
  get clickWanted() { return this.padLet && this.padLock && !this.virtualLock && !this.pointerHeld; }
  // C on the desktop; on the phone the touch layer sets touchLook for as long as a finger drags.
  get freeLook() { return this.keys.has('KeyC') || !!this.touchLook; }

  // Only ever called from a user gesture on the canvas, never from start() or stage().
  requestLock() {
    if (this.virtualLock || this.suspended) return;
    // A controller has no pointer to give: what its button asked for is only the game going on.
    if (this.byPad) { this.setPaused(false); return; }
    let result;
    try { result = this.canvas.requestPointerLock(); } catch { this.setPaused(true); }
    if (result && typeof result.catch === 'function') {
      result.catch(() => { this.setPaused(true); });
    }
  }

  exitLock() { if (!this.virtualLock && this.pointerHeld) document.exitPointerLock(); }

  // Give the cursor back for a screen with buttons, without pausing: the wreck goes on falling.
  release() {
    this.released = true;
    this.stopScreen = true;
    this.gunHeld = false;
    this.zoomHeld = false;
    this.exitLock();
  }

  // The stop screen is answered: a new sortie, or the menu.
  restore() { this.released = false; this.stopScreen = false; }

  // A new sortie takes no order from a key or button that was held in the last one.
  letGo() {
    this.stale = new Set(this.down);
    this.keys.clear();
    this.gunHeld = false;
    this.zoomHeld = false;
    this.watchHeld = false;
  }

  // Idempotent: calling it with the state it is already in does nothing.
  setPaused(value) {
    if (this.paused === value) return;
    this.paused = value;
    // The weapon's view goes on after a pause if its key never came up; the aircraft's keys are pressed again.
    if (value) this.keys.clear();
    else if (this.down.has('KeyU') && !this.stale.has('KeyU')) this.keys.add('KeyU');
    this.fire('pause', value);
  }

  // True while leaving the page would lose a sortie in progress.
  get leaving() { return this.running && this.leaveGuard; }

  allowLeave() { this.leaveGuard = false; }

  // The leave prompt's listener is on the page only while a sortie runs: in Firefox any beforeunload
  // listener keeps a page out of the back/forward cache, and the menu has nothing to lose.
  get running() { return this._running; }
  set running(value) {
    this._running = !!value;
    if (this._running === !!this.onLeave) return;
    if (this._running) {
      this.onLeave = (event) => {
        if (!this.leaving) return;
        // The standard way to ask, and the legacy returnValue some browsers still read.
        event.preventDefault();
        event.returnValue = '';
      };
      window.addEventListener('beforeunload', this.onLeave);
    } else {
      window.removeEventListener('beforeunload', this.onLeave);
      this.onLeave = null;
    }
  }

  attach() {
    const canvas = this.canvas;
    canvas.addEventListener('mousedown', (event) => {
      // Under the virtual lock the touch layer owns the view, and a tap is never a gun event.
      if (!this.running || this.virtualLock) return;
      if (!this.locked || (this.padLock && !this.pointerHeld)) {
        // The click that takes the lock back is not a gun event, and the pause ends when the lock is
        // granted: a browser that refuses it leaves the pause screen and the silence as they were.
        if (!this.stopScreen) this.requestLock();
        return;
      }
      if (event.button === 0) this.gunHeld = true;
      if (event.button === 2) this.zoomHeld = true;
    });
    canvas.addEventListener('contextmenu', event => event.preventDefault());
    window.addEventListener('mouseup', (event) => { if (event.button === 0) this.gunHeld = false; if (event.button === 2) this.zoomHeld = false; });
    document.addEventListener('mousemove', (event) => {
      // Under the controller's hold with no pointer lock the page hears the mouse while paused as well, which aims nothing.
      if (!this.locked || (this.padLock && this.paused)) return;
      if (this.devCamera) {
        this.devLook ||= new THREE.Vector2();
        this.devLook.x -= (event.movementX || 0) * .003;
        this.devLook.y = THREE.MathUtils.clamp(this.devLook.y - (event.movementY || 0) * .003, -1.5, 1.5);
        return;
      }
      // The touch layer reads the pointer itself, a mouse included.
      if (this.virtualLock) return;
      // Weapon view must not redirect the aircraft using the munition camera's axes.
      if (this.keys.has('KeyU') && !this.weaponViewOver) return;
      if (this.freeLook) {
        this.look.x = THREE.MathUtils.clamp(this.look.x + (event.movementX || 0) * .004, -2.9, 2.9);
        this.look.y = THREE.MathUtils.clamp(this.look.y - (event.movementY || 0) * .004, -1.1, 1.1);
        this.returningLook = true;
        return;
      }
      if (this.returningLook) return;
      this.pendingMouse.x += (event.movementX || 0) * this.sensitivity;
      this.pendingMouse.y += (event.movementY || 0) * this.sensitivity;
    });
    document.addEventListener('pointerlockchange', () => {
      // A lock asked for just before the view was lost is handed back: the pause stays until a click.
      // The real lock and no other: the controller's hold outlives an Esc.
      const held = this.pointerHeld;
      if (held && this.suspended) this.exitLock();
      else if (held) { this.released = false; this.setPaused(false); }
      else if (this.running) {
        this.gunHeld = false; this.zoomHeld = false;
        if (!this.released) this.setPaused(true);
      }
    });
    document.addEventListener('pointerlockerror', () => { this.setPaused(true); });

    window.addEventListener('keydown', (event) => {
      // Keys are the aircraft's only while it flies: on the intro and the stop screens Tab must move
      // focus and Space must press the focused control.
      const flying = this.running && !this.paused && this.locked;
      // Ctrl is the throttle in flight, so F is the aircraft's there with Ctrl held, and the browser's own search anywhere else.
      if (!flying && event.code === 'KeyF' && (event.ctrlKey || event.metaKey || event.altKey)) return;
      if (flying && (HELD.has(event.code) || ACTIONS[event.code] || event.code === 'Tab' || event.altKey)) event.preventDefault();
      // Under a stop screen they still are, but for the buttons' own: with Ctrl held for the brakes, R is not a reload.
      else if (this.running && this.released && !this.paused && event.code !== 'Space' && (HELD.has(event.code) || ACTIONS[event.code])) event.preventDefault();
      this.down.add(event.code);
      if (!event.repeat) this.stale.delete(event.code);
      if (HELD.has(event.code) && !this.stale.has(event.code)) this.keys.add(event.code);
      if (event.repeat) return;
      if (!this.running) { if (event.code === 'Enter') this.fire('start'); return; }
      if (event.altKey && event.code === 'KeyX') { this.fire('seeker'); return; }
      // Escape is the browser leaving the pointer lock. It is not bound here, and pausing
      // happens through pointerlockchange so the two can never disagree. With no lock to leave, it pauses here.
      if (event.code === 'Escape' && this.padLock && !this.pointerHeld && !this.paused && !this.stopScreen) { this.setPaused(true); return; }
      const action = ACTIONS[event.code];
      // The end screens have their own two buttons, and nothing is left to pause under them.
      if (action === 'pause') {
        if (this.stopScreen) return;
        if (this.paused) this.requestLock(); else { this.setPaused(true); this.exitLock(); }
        return;
      }
      if (action) this.fire(action);
    });
    window.addEventListener('keyup', (event) => { for (const set of [this.keys, this.down, this.stale]) set.delete(event.code); });
    window.addEventListener('blur', () => { this.keys.clear(); this.down.clear(); this.gunHeld = false; this.zoomHeld = false; });
    document.addEventListener('visibilitychange', () => {
      if (document.hidden && this.running) { this.exitLock(); this.setPaused(true); }
    });
  }

  // Only the displayed marker is bounded. The saved direction can turn through the full sphere.
  clampCursor() {
    const scale = Math.max(1, Math.abs(this.cursor.x) / Math.max(1, stage.width / 2 - 38),
      Math.abs(this.cursor.y) / Math.max(1, stage.height / 2 - 120));
    this.aimOffscreen = scale > 1 || this.aimBehind;
    this.cursor.divideScalar(scale);
  }

  centreCursor() { this.cursor.set(0, 0); this.worldAim = null; this.pendingMouse.set(0, 0); this.look.set(0,0); this.returningLook=false; }

  // The flight demands the keyboard contributes. Throttle is a rate; brake and airbrake are held.
  commands(flight = null) {
    const k = this.keys;
    const down = (...codes) => codes.some((code) => k.has(code));
    const manualRoll = this.manual ? (down('ArrowRight') ? 1 : 0) - (down('ArrowLeft') ? 1 : 0) : 0;
    return {
      throttle: (down('ShiftLeft', 'ShiftRight') ? 1 : 0) - (down('ControlLeft', 'ControlRight') ? 1 : 0),
      // Arrow down pulls, as it did before.
      pitch: (down('KeyS', 'ArrowDown') ? 1 : 0) - (down('KeyW', 'ArrowUp') ? 1 : 0),
      roll: Math.max(-1, Math.min(1, (down('KeyD') ? 1 : 0) - (down('KeyA') ? 1 : 0) + manualRoll)),
      yaw: (down('KeyE') ? 1 : 0) - (down('KeyQ') ? 1 : 0),
      // Stopped under the landed screen the hand is on the mouse: the brake holds until the throttle opens.
      brake: down('KeyB') || (this.stopScreen && !!flight && flight.onGround && flight.throttle <= .001) || (down('ControlLeft', 'ControlRight') && !!flight && flight.throttle <= .001 && flight.gearPosition > .95),
      airbrake: down('KeyB'),
    };
  }

  gunFiring() { return this.gunHeld || this.keys.has('Space'); }

  // The world direction of the camera ray through the cursor. Inactive without the lock, which is
  // the instructor's signal to take its hands off. The saved direction outlives a pause, so a turn
  // goes on as it was; centreCursor clears it.
  aim(camera) {
    if (!this.locked) {
      this.aimState.direction = null; this.aimState.active = false;
      this.pendingMouse.set(0, 0);
      return this.aimState;
    }
    camera.updateMatrixWorld();
    if (!this.worldAim) this.worldAim = camera.getWorldDirection(V3());
    // Rotate a world direction, rather than clamping a ray to a disc on the screen. The mouse
    // can ask for a reversal or a loop, including targets behind the current camera.
    if (this.pendingMouse.lengthSq() > 0) {
      const radiansPerPixel = 2 * Math.tan(camera.fov * Math.PI / 360) / stage.height;
      const cameraUp = V3(0, 1, 0).applyQuaternion(camera.quaternion);
      const cameraRight = V3(1, 0, 0).applyQuaternion(camera.quaternion);
      this.worldAim.applyAxisAngle(cameraUp, -this.pendingMouse.x * radiansPerPixel);
      this.worldAim.applyAxisAngle(cameraRight, -this.pendingMouse.y * radiansPerPixel).normalize();
      this.pendingMouse.set(0, 0);
    }
    this.projectAim(camera);
    this.aimState.direction = this.worldAim;
    this.aimState.active = true;
    return this.aimState;
  }

  // Display the saved steering direction using this frame's final camera, including zoom.
  projectAim(camera) {
    if (!this.worldAim) return;
    const local = this.worldAim.clone().applyQuaternion(camera.quaternion.clone().invert());
    this.aimBehind = local.z >= 0;
    const focal = stage.height / (2 * Math.tan(camera.fov * Math.PI / 360));
    this.cursor.set(local.x, -local.y).multiplyScalar(focal / Math.max(.01, Math.abs(local.z)));
    if (this.aimBehind) {
      if (this.cursor.lengthSq() < 1) this.cursor.set(stage.width, 0);
      else this.cursor.setLength(Math.max(stage.width, stage.height) * 2);
    }
    this.clampCursor();
  }

  // Where the reticle sits on screen, in pixels from the top left.
  cursorScreen() {
    return V3(stage.width / 2 + this.cursor.x, stage.height / 2 + this.cursor.y, 0);
  }
}
