// The keyboard layer's shell behaviour: the M key and the sound state (audit R37), and the leave-page
// prompt while a sortie runs (audit R30). Run: node tools/test_input.mjs
// A stand-in window records the listeners the real Input registers and the test calls them, so the
// real Input, Audio and bindSound run; only the DOM is faked.
import assert from 'node:assert/strict';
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
const button = (text) => {
  const attributes = {};
  return { textContent: text, attributes, setAttribute(name, value) { attributes[name] = value; }, onclick: null };
};

{
  const { input, send } = stage();
  const audio = new Audio(), desktop = button('SOUND ON'), phone = button('SOUND ON');
  bindSound(audio, input, [desktop, phone]);
  input.running = true;
  assert.equal(audio.muted, false);

  send('keydown', { code: 'KeyM' });
  assert.equal(audio.muted, true, 'M mutes');
  for (const b of [desktop, phone]) {
    assert.equal(b.attributes['aria-pressed'], 'false', 'aria-pressed follows the sound, false when muted');
    assert.equal(b.textContent, 'SOUND OFF', 'both buttons carry the state in words');
  }
  send('keydown', { code: 'KeyM' });
  assert.equal(audio.muted, false, 'M again unmutes');
  assert.equal(desktop.attributes['aria-pressed'], 'true');
  assert.equal(phone.attributes['aria-pressed'], 'true');
  assert.equal(phone.textContent, 'SOUND ON');

  // The buttons drive the same state, and the key sees what a click did.
  phone.onclick();
  assert.equal(audio.muted, true, 'the phone cap mutes');
  assert.equal(desktop.attributes['aria-pressed'], 'false', 'and the desktop button follows');
  send('keydown', { code: 'KeyM' });
  assert.equal(audio.muted, false, 'M undoes a click');
  desktop.onclick();
  assert.equal(audio.muted, true, 'the desktop button mutes');
  assert.equal(phone.textContent, 'SOUND OFF', 'and the phone cap follows');

  // A held key repeating must not flicker the state.
  send('keydown', { code: 'KeyM', repeat: true });
  assert.equal(audio.muted, true, 'a repeat event does nothing');
  pass('the M key and both buttons share one sound state, with aria-pressed', {});
}

{
  // The key is the sortie's: on the intro it does nothing, as every other action key.
  const { input, send } = stage();
  const audio = new Audio();
  bindSound(audio, input, [button('SOUND ON')]);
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
