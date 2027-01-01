// The keyboard layer's shell behaviour: the M key and the sound state (audit R37), and the leave-page
// prompt while a sortie runs (audit R30). Run: node tools/test_input.mjs
// A stand-in window records the listeners the real Input registers and the test calls them, so the
// real Input, Audio and bindSound run; only the DOM is faked.
import assert from 'node:assert/strict';
import * as THREE from '../vendor/three.module.js';
import { Input } from '../src/input.js';
import { Audio } from '../src/audio.js';
import { bindSound } from '../src/sound.js';

const pass = (name, data) => console.log('PASS', name, JSON.stringify(data));

function stage() {
  const listeners = {};
  const target = () => ({
    addEventListener(type, fn) { (listeners[type] ||= []).push(fn); },
    removeEventListener(type, fn) { listeners[type] = (listeners[type] || []).filter((f) => f !== fn); },
  });
  globalThis.window = { ...target(), innerWidth: 1280, innerHeight: 720 };
  globalThis.document = { ...target(), pointerLockElement: null };
  const canvas = target();
  const send = (type, event = {}) => {
    const e = { type, defaultPrevented: false, preventDefault() { this.defaultPrevented = true; }, ...event };
    for (const fn of listeners[type] || []) fn(e);
    return e;
  };
  return { canvas, send, listeners, input: new Input(canvas) };
}
const button = (text) => ({ textContent: text, setAttribute() { assert.fail('the sound button carries no pressed state'); }, onclick: null });

{
  const { input, send } = stage();
  const audio = new Audio(), desktop = button('MUTE'), phone = button('MUTE');
  bindSound(audio, input, [desktop, phone]);
  input.running = true;
  assert.equal(audio.muted, false);
  const both = (text, why) => { for (const b of [desktop, phone]) assert.equal(b.textContent, text, why); };

  send('keydown', { code: 'KeyM' });
  assert.equal(audio.muted, true, 'M mutes');
  both('UNMUTE', 'muted, both buttons offer to unmute');
  send('keydown', { code: 'KeyM' });
  assert.equal(audio.muted, false, 'M again unmutes');
  both('MUTE');

  // The buttons drive the same state, and the key sees what a click did.
  phone.onclick();
  assert.equal(audio.muted, true, 'the phone cap mutes');
  both('UNMUTE', 'and the desktop button follows');
  send('keydown', { code: 'KeyM' });
  assert.equal(audio.muted, false, 'M undoes a click');
  desktop.onclick();
  assert.equal(audio.muted, true, 'the desktop button mutes');
  both('UNMUTE', 'and the phone cap follows');

  // A held key repeating must not flicker the state.
  send('keydown', { code: 'KeyM', repeat: true });
  assert.equal(audio.muted, true, 'a repeat event does nothing');
  pass('the M key and both buttons share one sound state, each saying what a press does', {});
}

{
  // The key is the sortie's: on the intro it does nothing, as every other action key.
  const { input, send } = stage();
  const audio = new Audio();
  bindSound(audio, input, [button('MUTE')]);
  send('keydown', { code: 'KeyM' });
  assert.equal(audio.muted, false, 'M on the intro does not mute');
  pass('M is ignored before the sortie runs', {});
}

{
  const { input, send } = stage();
  assert.equal(send('beforeunload').defaultPrevented, false, 'leaving the intro asks nothing');
  input.running = true;
  const asked = send('beforeunload');
  assert.equal(asked.defaultPrevented, true, 'leaving a running sortie asks first');
  assert.equal(asked.returnValue, '', 'with the legacy returnValue set too');
  input.setPaused(true);
  assert.equal(send('beforeunload').defaultPrevented, true, 'a paused sortie is still a sortie');
  input.allowLeave();
  assert.equal(send('beforeunload').defaultPrevented, false, 'a deliberate reload clears the prompt');
  input.leaveGuard = true;
  input.running = false;
  assert.equal(send('beforeunload').defaultPrevented, false, 'and back at the menu it is off again');
  pass('the leave prompt guards a running sortie only', {});
}

{
  // A beforeunload listener keeps a page out of Firefox's back/forward cache, so the menu has none.
  const { input, listeners } = stage();
  const count = () => (listeners.beforeunload || []).length;
  assert.equal(count(), 0, 'no listener on the intro');
  input.running = true;
  input.running = true;
  assert.equal(count(), 1, 'one listener while a sortie runs, however often it is set');
  input.running = false;
  assert.equal(count(), 0, 'none again at the menu');
  input.running = true;
  assert.equal(count(), 1, 'and one for the next sortie');
  pass('the leave listener is on the page only while a sortie runs', {});
}

{
  // A click on a paused view asks for the lock and changes nothing until it is granted: the pause
  // screen and the silence must not blink when the browser refuses it.
  const { canvas, input, send } = stage();
  const edges = [];
  input.on('pause', (value) => edges.push(value));
  input.running = true;
  input.setPaused(true);
  let ask = () => undefined, asked = 0;
  canvas.requestPointerLock = () => { asked++; return ask(); };
  send('mousedown', { button: 0 });
  assert.equal(asked, 1, 'the click asks for the lock');
  assert.equal(input.paused, true, 'and the sortie stays paused until it is granted');
  ask = () => { throw new Error('refused'); };
  send('mousedown', { button: 0 });
  assert.equal(input.paused, true, 'a request that throws leaves it paused');
  ask = () => Promise.reject(new Error('refused'));
  send('mousedown', { button: 0 });
  await Promise.resolve(); await Promise.resolve();
  assert.deepEqual(edges, [true], 'no refusal is seen or heard as a resume');
  document.pointerLockElement = canvas;
  send('pointerlockchange');
  assert.equal(input.paused, false, 'the grant resumes');
  assert.equal(input.gunHeld, false, 'and the click was never the gun');
  // With the graphics gone there is nothing to take the controls of.
  document.pointerLockElement = null;
  send('pointerlockchange');
  input.suspended = true; asked = 0;
  send('mousedown', { button: 0 });
  assert.equal(asked, 0, 'a click asks for nothing while the view is unavailable');
  // Nor does a lock that was already on its way end the pause.
  document.exitPointerLock = () => { document.pointerLockElement = null; send('pointerlockchange'); };
  document.pointerLockElement = canvas;
  send('pointerlockchange');
  assert.equal(document.pointerLockElement, null, 'a late grant is handed back');
  assert.equal(input.paused, true, 'and the sortie stays paused');
  pass('a pause ends when the lock is granted, not when it is asked for', {});
}

{
  // The steering direction survives a pause, whatever the camera did meanwhile.
  const { canvas, input, send } = stage();
  const camera = new THREE.PerspectiveCamera(54, 16 / 9);
  input.running = true;
  document.pointerLockElement = canvas;
  input.aim(camera);
  send('mousemove', { movementX: 300, movementY: -80 });
  const asked = input.aim(camera).direction.clone();
  document.pointerLockElement = null;
  send('pointerlockchange');
  const idle = input.aim(camera);
  assert(!idle.active && idle.direction === null, 'paused, the instructor is given nothing');
  camera.rotation.set(0.1, 0.2, 0);
  document.pointerLockElement = canvas;
  send('pointerlockchange');
  assert(input.aim(camera).direction.distanceTo(asked) < 1e-9, 'resumed, it is the direction asked for before');
  input.centreCursor();
  assert(input.aim(camera).direction.distanceTo(asked) > 0.1, 'a new sortie starts from the view');
  pass('the steering direction outlives a pause', {});
}

{
  // Under the touch layer's lock a mouse is read as a pointer, so its movement must not steer as well.
  const { input, send } = stage();
  input.running = true;
  input.virtualLock = true;
  send('mousemove', { movementX: 50, movementY: 20 });
  assert.equal(input.pendingMouse.lengthSq(), 0);
  pass('a mouse over the touch layer steers only by dragging', {});
}

{
  // A stop screen takes the cursor without pausing, and a click on the view leaves it alone.
  const { canvas, input, send } = stage();
  const edges = [];
  input.on('pause', (value) => edges.push(value));
  input.running = true;
  let asked = 0;
  canvas.requestPointerLock = () => { asked++; document.pointerLockElement = canvas; send('pointerlockchange'); };
  document.exitPointerLock = () => { document.pointerLockElement = null; send('pointerlockchange'); };
  input.requestLock(); asked = 0;
  // In flight Ctrl is the throttle, so a hand holding it still changes the weapon's mode and never opens the browser's search.
  let modes = 0; input.on('mode', () => modes++);
  assert.equal(send('keydown', { code: 'KeyF', ctrlKey: true }).defaultPrevented, true);
  assert.equal(modes, 1, 'F changes the mode with Ctrl held');
  input.gunHeld = true;
  input.release();
  assert.equal(input.locked, false, 'the cursor is back');
  assert.equal(input.paused, false, 'and the sortie runs on');
  assert.equal(input.gunHeld, false, 'with the trigger let go');
  send('mousedown', { button: 0 });
  assert.equal(asked, 0, 'a click that misses a button takes no lock');
  // Space and Tab are the buttons' while the screen has the cursor.
  assert.equal(send('keydown', { code: 'Tab' }).defaultPrevented, false);
  assert.equal(send('keydown', { code: 'Space' }).defaultPrevented, false);
  // Ctrl is the wheel brake, so a landing hand may still hold it: R must not reach the browser as a reload.
  assert.equal(send('keydown', { code: 'KeyR', ctrlKey: true }).defaultPrevented, true);
  assert.equal(send('keydown', { code: 'KeyF', ctrlKey: true }).defaultPrevented, false, 'the browser keeps its search under a stop screen');
  // The brake holds with nothing pressed, and an open throttle lets it go.
  const parked = { onGround: true, throttle: 0, gearPosition: 1 };
  assert.equal(input.commands(parked).brake, true);
  assert.equal(input.commands({ ...parked, throttle: .3 }).brake, false);
  // The answer: a new sortie, then the controls.
  input.restore(); input.requestLock();
  assert(input.locked && !input.released && !input.stopScreen && !input.paused);
  assert.deepEqual(edges, [], 'no pause was seen or heard');
  // With the lock ordinary again, losing it pauses.
  document.exitPointerLock();
  assert.equal(input.paused, true);
  // A refused lock after FLY AGAIN lands on the pause screen, which has RESUME.
  input.setPaused(false); input.release(); input.restore();
  canvas.requestPointerLock = () => Promise.reject(new Error('refused'));
  input.requestLock(); await Promise.resolve(); await Promise.resolve();
  assert.equal(input.paused, true, 'refused, it pauses');
  pass('a stop screen gives the cursor back and takes the controls again when answered', {});
}

{
  // A key held through a restart belongs to the sortie before it, repeats and all, until it is pressed again.
  const { canvas, input, send } = stage();
  input.running = true; document.pointerLockElement = canvas;
  const flight = { onGround: true, throttle: 0, gearPosition: 1 };
  send('keydown', { code: 'Space' }); send('keydown', { code: 'ShiftLeft' }); send('mousedown', { button: 0 });
  assert(input.gunFiring() && input.commands(flight).throttle === 1);
  input.letGo();
  assert(!input.gunFiring() && input.commands(flight).throttle === 0, 'nothing is held in the new sortie');
  for (let i = 0; i < 3; i++) { send('keydown', { code: 'Space', repeat: true }); send('keydown', { code: 'ShiftLeft', repeat: true }); }
  assert(!input.gunFiring() && input.commands(flight).throttle === 0, 'nor once the keyboard repeats them');
  send('keyup', { code: 'Space' }); send('keydown', { code: 'Space' });
  assert(input.gunFiring(), 'pressed again, it fires'); assert.equal(input.commands(flight).throttle, 0, 'and the other still waits');
  // A release the page never heard of, its window having lost the keyboard, does not cost the next press.
  send('keydown', { code: 'ShiftLeft' });
  assert.equal(input.commands(flight).throttle, 1);
  pass('a new sortie takes no order from a key held in the last one', {});
}

{
  // The weapon's view key goes on through a pause if it stays down, and not if it came up meanwhile.
  const { canvas, input, send } = stage();
  input.running = true; document.pointerLockElement = canvas;
  for (const up of [false, true]) {
    send('keydown', { code: 'KeyU' }); send('keydown', { code: 'ShiftLeft' });
    input.setPaused(true); assert(!input.keys.has('KeyU'));
    if (up) send('keyup', { code: 'KeyU' });
    input.setPaused(false);
    assert.equal(input.keys.has('KeyU'), !up); assert(!input.keys.has('ShiftLeft'), 'the aircraft\'s keys are pressed again');
    send('keyup', { code: 'KeyU' }); send('keyup', { code: 'ShiftLeft' });
  }
  pass('the weapon\'s view key outlives a pause while it is held', {});
}

{
  // P pauses and resumes, and has nothing to do under an end screen.
  const { canvas, input, send } = stage();
  let asked = 0; canvas.requestPointerLock = () => { asked++; document.pointerLockElement = canvas; send('pointerlockchange'); };
  document.exitPointerLock = () => { document.pointerLockElement = null; send('pointerlockchange'); };
  input.running = true; document.pointerLockElement = canvas;
  send('keydown', { code: 'KeyP' }); assert(input.paused && !input.locked);
  send('keydown', { code: 'KeyP' }); assert(!input.paused && input.locked && asked === 1);
  input.release(); send('keydown', { code: 'KeyP' });
  assert(!input.paused && !input.locked && asked === 1);
  pass('P pauses, resumes, and leaves an end screen alone', {});
}

{
  // A controller holds the sim with no pointer lock: its button's RESUME asks for none, Esc still pauses, a click still takes
  // the real lock, and leaving that lock still pauses although the hold remains.
  const { canvas, input, send } = stage();
  let asked = 0; canvas.requestPointerLock = () => { asked++; document.pointerLockElement = canvas; send('pointerlockchange'); };
  document.exitPointerLock = () => { document.pointerLockElement = null; send('pointerlockchange'); };
  input.running = true; input.padLock = true;
  assert(input.locked, 'the sim runs under the hold of a controller');
  send('keydown', { code: 'Escape' });
  assert(input.paused, 'Esc pauses with no lock to leave');
  send('mousemove', { movementX: 50, movementY: 0 });
  assert.equal(input.pendingMouse.x, 0, 'a mouse moved on the pause screen aims nothing');
  input.byPad = true; input.requestLock(); input.byPad = false;
  assert(!input.paused && asked === 0, 'RESUME pressed by a controller asks for no lock');
  assert(!input.clickWanted, 'no click is asked for while the controller has it');
  input.padLet = true;
  assert(input.clickWanted, 'the mouse flying with no lock wants a click');
  send('mousedown', { button: 0 });
  assert(!input.clickWanted, 'and not once it has the lock');
  assert(asked === 1 && input.pointerHeld && !input.gunHeld, 'a click takes the real lock and is no shot');
  input.exitLock();
  assert(input.paused, 'leaving the real lock pauses, hold or no hold');
  input.setPaused(false); input.watchHeld = true; input.letGo();
  assert(!input.watchHeld, 'a new sortie takes no held button');
  pass('a controller flies with no pointer lock, and the mouse and the keys keep their ways in and out', {});
}

await import('./test_settings.mjs');
