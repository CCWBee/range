// The game page's settings: the slider and what is remembered of it, the tilt it scales, and the detail switch.
// Run: node tools/test_settings.mjs (chained from test_input.mjs)
import assert from 'node:assert/strict';
import * as THREE from '../vendor/three.module.js';
import { Flight } from '../physics.js';
import { Touch, calibrate, upFromOrientation, AZIMUTH_MAX } from '../src/touch.js';
import { bindSettings, sensible } from '../rebuild/game/settings.js';

const pass = (name, data = {}) => console.log('PASS', name, JSON.stringify(data)), kept = globalThis.document;
function page(kind, saved = null, blocked = false) {
  const made = {}, element = (id) => made[id] ||= { id, value: '', on: {}, attributes: {}, turned: false, addEventListener(t, f) { this.on[t] = f; }, setAttribute(n, v) { this.attributes[n] = v; }, get classList() { return { toggle: (n, v) => { this.turned = v; } }; } };
  globalThis.document = { getElementById: element }; const box = { [`range.sensitivity`]: saved }, asked = [], input = { sensitivity: 1 };
  bindSettings({ input, view: { mobile: kind === 'phone' }, setLevel: (t) => asked.push(t) }, () => { if (blocked) throw new Error('refused'); return { getItem: (k) => box[k], setItem: (k, v) => { box[k] = v; } }; });
  return { made, input, asked, box, slide: (v) => { made.sensitivity.value = v; made.sensitivity.on.input(); }, click: (id) => made.detailSwitch.on.click({ target: { id } }) };
}
for (const [saved, want] of [[null, 1], ['1.4', 1.4], ['9', 1], ['', 1], ['fast', 1]]) assert.equal(page('desktop', saved).input.sensitivity, want, `${saved}`);
{ const p = page('desktop'); p.slide('1.6'); assert.equal(p.input.sensitivity, 1.6); assert.equal(p.box['range.sensitivity'], '1.6'); }
{ const p = page('desktop', null, true); p.slide('0.7'); assert.equal(p.input.sensitivity, .7, 'a browser that remembers nothing still obeys'); } assert.equal(sensible(.5), .5);
pass('the slider sets the sensitivity and a later visit finds it');

for (const [kind, other, same, there] of [['desktop', 'detailLow', 'detailHigh', 'phone'], ['phone', 'detailHigh', 'detailLow', 'desktop']]) {
  const p = page(kind); assert.equal(p.made.detailSwitch.turned, kind === 'phone'); assert.equal(p.made[same].attributes['aria-checked'], 'true'); p.click(same); assert.deepEqual(p.asked, [], 'what it already is loads nothing'); p.click(other); p.click('track'); assert.deepEqual(p.asked, [there, there]);
}
globalThis.document = kept; pass('the detail switch loads the other level and only the other');

{ // The same tilt asks for more at a higher setting, never for more than the limit, and the default is what it always was.
  const turn = (sensitivity, degrees) => { const t = Object.create(Touch.prototype), flight = new Flight(), aside = new THREE.Vector3(0, 0, 1); Object.assign(t, { active: true, sensors: true, frame: calibrate(upFromOrientation(0, -50)), roll: 0, pitch: 0, throttle: 0, input: { sensitivity, pendingMouse: new THREE.Vector2() } }); t.sample = upFromOrientation(0, -50).applyAxisAngle(aside, degrees * Math.PI / 180); for (let i = 0; i < 240; i++) t.steer(1 / 120, flight); return Math.abs(t.azimuth); };
  const [slow, plain, fast] = [.5, 1, 2].map((s) => turn(s, 15)); assert(slow < plain && plain < fast, `${slow} ${plain} ${fast}`); assert.equal(turn(undefined, 15), plain); assert(turn(2, 60) <= AZIMUTH_MAX + 1e-9); pass('tilt follows the setting inside its limits', { slow: +slow.toFixed(3), plain: +plain.toFixed(3), fast: +fast.toFixed(3) });
}
