// The game page's settings: the slider and what is remembered of it, the tilt it scales, and the detail switch.
// Run: node tools/test_settings.mjs (chained from test_input.mjs)
import assert from 'node:assert/strict';
import * as THREE from '../vendor/three.module.js';
import { Flight } from '../physics.js';
import { Touch, calibrate, upFromOrientation, AZIMUTH_MAX } from '../src/touch.js';
import { bindSettings, sensible } from '../rebuild/game/settings.js';
import { stage } from '../src/stage.js';

const pass = (name, data = {}) => console.log('PASS', name, JSON.stringify(data)), kept = globalThis.document;
function page(kind, saved = null, blocked = false, rumble = undefined, rumbled = null) {
  const made = {}, element = (id) => made[id] ||= { id, value: '', on: {}, attributes: {}, turned: false, addEventListener(t, f) { this.on[t] = f; }, setAttribute(n, v) { this.attributes[n] = v; }, get classList() { return { toggle: (n, v) => { this.turned = v; } }; } };
  globalThis.document = { getElementById: element }; const box = { [`range.sensitivity`]: saved, 'range.rumble': rumbled }, asked = [], input = { sensitivity: 1 };
  bindSettings({ input, view: { mobile: kind === 'phone' }, setLevel: (t) => asked.push(t), rumble }, () => { if (blocked) throw new Error('refused'); return { getItem: (k) => box[k], setItem: (k, v) => { box[k] = v; } }; });
  return { made, input, asked, box, slide: (v) => { made.sensitivity.value = v; made.sensitivity.on.input(); }, click: (id) => made.detailSwitch.on.click({ target: { id } }) };
}
for (const [saved, want] of [[null, 1], ['1.4', 1.4], ['9', 1], ['', 1], ['fast', 1]]) assert.equal(page('desktop', saved).input.sensitivity, want, `${saved}`);
{ const p = page('desktop'); p.slide('1.6'); assert.equal(p.input.sensitivity, 1.6); assert.equal(p.box['range.sensitivity'], '1.6'); }
{ const p = page('desktop', null, true); p.slide('0.7'); assert.equal(p.input.sensitivity, .7, 'a browser that remembers nothing still obeys'); } assert.equal(sensible(.5), .5);
pass('the slider sets the sensitivity and a later visit finds it');

{ // In a picture turned a quarter the slider runs down the page, and a finger is followed along the picture.
  const p = page('phone'), s = p.made.sensitivity, at = (x, id = 1) => ({ pointerId: id, clientX: 430 - 262, clientY: x });
  // The slider from 400 to 580 along the picture, which in the page is 400 to 580 down it.
  s.getBoundingClientRect = () => ({ left: 146, top: 400, right: 190, bottom: 580, width: 44, height: 180 });
  const spot = (value) => 411 + 158 * (value - .5) / 1.5, drag = (value) => { s.on.pointerdown?.(at(spot(1))); s.on.pointermove?.(at(spot(value))); s.on.pointerup?.(at(spot(value))); };
  drag(1.6); assert.equal(p.input.sensitivity, 1, 'where the page is not turned the slider is left to the browser');
  Object.assign(stage, { turns: true, quarter: 90, W: 430, H: 932 });
  try {
    drag(1.6); assert.equal(p.input.sensitivity, 1.6, 'a drag along the turned picture sets it'); assert.equal(p.box['range.sensitivity'], '1.6', 'and it is remembered');
    s.on.pointermove(at(spot(.5))); assert.equal(p.input.sensitivity, 1.6, 'a finger that has lifted moves nothing');
    s.on.pointerdown(at(spot(1))); s.on.pointermove(at(spot(.5), 2)); assert.equal(p.input.sensitivity, 1.6, 'nor does another one');
    s.on.pointermove(at(0)); assert.equal(p.input.sensitivity, .5); s.on.pointermove(at(900)); assert.equal(p.input.sensitivity, 2);
  } finally { Object.assign(stage, { turns: false, quarter: 0, W: 0, H: 0 }); }
  pass('in a turned picture the slider is dragged along the picture');
}

{ // The rumble's switch: there only with motors to switch, on at first, and found again as it was left.
  const motors = (able = true) => ({ able, wanted: null, set(on) { this.wanted = on; } });
  for (const [saved, want] of [[null, true], ['on', true], ['off', false], ['maybe', true]]) { const r = motors(), p = page('desktop', null, false, r, saved); assert.equal(r.wanted, want, `${saved}`); assert.equal(p.made.rumbleSwitch.attributes['aria-checked'], String(want)); assert.equal(p.made.rumbleState.textContent, want ? 'ON' : 'OFF'); assert.equal(p.made.rumbleSwitch.hidden, false); }
  const r = motors(false), p = page('desktop', null, false, r), b = p.made.rumbleSwitch; assert.equal(b.hidden, true, 'no motors, no switch'); r.onAble(true); assert.equal(b.hidden, false); r.onAble(false); assert.equal(b.hidden, true);
  b.on.click(); assert.equal(r.wanted, false); assert.equal(p.box['range.rumble'], 'off'); assert.equal(b.attributes['aria-checked'], 'false'); b.on.click(); assert.equal(r.wanted, true); assert.equal(p.box['range.rumble'], 'on');
  const shut = motors(), q = page('desktop', null, true, shut); assert.equal(shut.wanted, true); q.made.rumbleSwitch.on.click(); assert.equal(shut.wanted, false, 'a browser that remembers nothing still obeys');
  pass('the rumble switch is shown with motors and remembered');
}

for (const [kind, other, same, there] of [['desktop', 'detailLow', 'detailHigh', 'phone'], ['phone', 'detailHigh', 'detailLow', 'desktop']]) {
  const p = page(kind); assert.equal(p.made.detailSwitch.turned, kind === 'phone'); assert.equal(p.made[same].attributes['aria-checked'], 'true'); p.click(same); assert.deepEqual(p.asked, [], 'what it already is loads nothing'); p.click(other); p.click('track'); assert.deepEqual(p.asked, [there, there]);
}
globalThis.document = kept; pass('the detail switch loads the other level and only the other');

{ // The same tilt asks for more at a higher setting, never for more than the limit, and the default is what it always was.
  const turn = (sensitivity, degrees) => { const t = Object.create(Touch.prototype), flight = new Flight(), aside = new THREE.Vector3(0, 0, 1); Object.assign(t, { active: true, sensors: true, frame: calibrate(upFromOrientation(0, -50)), roll: 0, pitch: 0, throttle: 0, input: { sensitivity, pendingMouse: new THREE.Vector2() } }); t.sample = upFromOrientation(0, -50).applyAxisAngle(aside, degrees * Math.PI / 180); for (let i = 0; i < 240; i++) t.steer(1 / 120, flight); return Math.abs(t.azimuth); };
  const [slow, plain, fast] = [.5, 1, 2].map((s) => turn(s, 15)); assert(slow < plain && plain < fast, `${slow} ${plain} ${fast}`); assert.equal(turn(undefined, 15), plain); assert(turn(2, 60) <= AZIMUTH_MAX + 1e-9); pass('tilt follows the setting inside its limits', { slow: +slow.toFixed(3), plain: +plain.toFixed(3), fast: +fast.toFixed(3) });
}
