// The Typhoon file loads through the page's own loader and assembles in the page's own aircraft: every
// part found, on its hinge, nothing left of the present aircraft, the main tyres on the points the flight model
// rolls on, and an update run through the gear, nozzle and airbrake travel. Run: node tools/test_typhoon_model.mjs [folder]
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import * as THREE from '../vendor/three.module.js';
import { Library, buildMaterials, buildGeometries } from '../src/loader.js';
import { Aircraft } from '../src/aircraft.js';
import { Flight } from '../physics.js';
import { SPECS } from '../src/airframes.js';

const root = new URL('../', import.meta.url);
const folder = process.argv[2] ? new URL(pathToFileURL(resolve(process.argv[2])).href + '/') : new URL('assets/typhoon/', root);
const read = (base, name) => new Library(JSON.parse(readFileSync(fileURLToPath(new URL(`${name}.json`, base)), 'utf8')),
  new Uint8Array(readFileSync(fileURLToPath(new URL(`${name}.bin`, base)))));
const pass = (name, data = {}) => console.log('PASS', name, JSON.stringify(data));

const blank = new THREE.DataTexture(new Uint8Array(4), 1, 1);
const typhoon = read(folder, 'typhoon');
typhoon.texture = () => blank;
buildMaterials(typhoon, null);
buildGeometries(typhoon);
for (const key of ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap']) assert(typhoon.materials.typhoon[key], `the skin has its ${key}`);
pass('the loader reads the file', { assets: Object.keys(typhoon.geometries).length, triangles: typhoon.triangles });

// Laid over the page's library, as a page would do it: same names, new geometry, pivots and materials.
const library = read(new URL('assets/', root), 'library');
library.texture = () => blank;
buildMaterials(library, null);
buildGeometries(library);
for (const parts of Object.values(typhoon.geometries)) for (const part of parts) part.geometry.userData.typhoon = true;
Object.assign(library.geometries, typhoon.geometries);
// An asset with no parts leaves no entry in the new file's geometries, so the old one has to be taken out by hand.
delete library.geometries.jet_detail;
Object.assign(library.materials, typhoon.materials);
Object.assign(library.pivots, typhoon.pivots);
Object.assign(library.manifest.assets, typhoon.manifest.assets);
const said = [], warn = console.warn, log = console.log;
console.warn = (...a) => said.push(a.join(' '));
console.log = () => {};
globalThis.document ||= { createElement: () => ({ getContext: () => new Proxy({}, { get: () => () => {}, set: () => true }) }) };
const aircraft = new Aircraft(library, new THREE.Scene(), new THREE.PlaneGeometry(1, 1));
console.warn = warn; console.log = log;
assert.deepEqual(said, [], 'the aircraft asks for nothing that is missing');
const hinged = ['jet_canard_l', 'jet_canard_r', 'jet_elevon_l', 'jet_elevon_r', 'jet_rudder', 'jet_airbrake', 'jet_nozzle_l', 'jet_nozzle_r',
  'jet_gear_nose', 'jet_gear_main_l', 'jet_gear_main_r', 'jet_door_nose', 'jet_door_main_l', 'jet_door_main_r'];
assert.deepEqual(Object.keys(aircraft.pivoted).sort(), [...hinged].sort(), 'every moving part is on a hinge');
assert.equal(aircraft.stores.length, 6);
assert.equal(aircraft.missileStores.length, 2);
assert(aircraft.wheels[0] && aircraft.wheels[1] && aircraft.wheels[2], 'each leg has a tyre that spins');
const drawn = [], foreign = [];
aircraft.root.traverse((m) => {
  if (!m.isMesh || m.material.isShaderMaterial) return;     // the lamps, vapour and flames are the page's own
  (m.geometry.userData.typhoon ? drawn : foreign).push(m.name || m.parent?.name || 'unnamed');
});
assert(drawn.length > 20, 'the aircraft draws the new parts');
assert.deepEqual(foreign.sort(), [...Array(6).fill('brimstone'), 'triple rack', 'triple rack'],
  'only the new stores and their racks are built separately');
pass('the page assembles the packed aircraft with its two racks', { hinged: hinged.length, meshes: drawn.length });

const flight = (gear, extra = {}) => {
  const f = new Flight();
  f.position.set(0, 0, 0);
  f.attitude.identity();
  f.gearPosition = gear;
  Object.assign(f.surfaces, { canardL: 0, canardR: 0, elevonL: 0, elevonR: 0, rudder: 0, airbrake: 0, nozzle: 1 }, extra);
  for (const leg of f.legs) leg.compression = 0;
  return f;
};
const foot = (name) => {
  aircraft.root.updateMatrixWorld(true);
  const box = new THREE.Box3();
  aircraft.pivoted[name].group.traverse((m) => { if (m.isMesh && /rubber/.test(m.name)) box.expandByObject(m, true); });
  return [(box.min.x + box.max.x) / 2, box.min.y, (box.min.z + box.max.z) / 2];
};
aircraft.update(0, flight(1), null, 0);
const legs = SPECS.typhoon.gear.legs;
const at = (leg) => leg.isVector3 ? leg : (leg.position || leg.contact || leg);
const report = {};
for (const [i, name] of ['jet_gear_nose', 'jet_gear_main_l', 'jet_gear_main_r'].entries()) {
  const f = foot(name), want = at(legs[i]);
  assert(Math.abs(f[0] - want.x) < .012 && Math.abs(f[1] - want.y) < .012, `${name} foot ${f} against ${want.x}, ${want.y}`);
  // The nose wheel stands where the real one does, behind the point the flight model rolls it on.
  assert(Math.abs(f[2] - want.z) < .012, `${name} foot ${f} against ${want.z}`);
  report[name] = { foreAndAftFromContact: Number((f[2] - want.z).toFixed(3)) };
}
pass('all three tyres stand on their contact points', report);

const extent = (name) => { aircraft.root.updateMatrixWorld(true); return new THREE.Box3().setFromObject(aircraft.pivoted[name].hinge, true); };
const down = extent('jet_gear_main_r').min.y;
aircraft.update(0, flight(0, { airbrake: 1, elevonL: .3, nozzle: 0 }), null, 0);
assert(extent('jet_gear_main_r').min.y > -.62 && down < -1.8, 'the main leg folds up into the belly');
assert(extent('jet_gear_nose').min.y > -.62, 'the nose leg folds up into the belly');
assert(extent('jet_airbrake').max.y > 1.9, 'the airbrake rises');
assert(extent('jet_elevon_l').min.y < -.5, 'a positive flaperon angle lowers its trailing edge');
pass('gear, airbrake and flaperons travel the right way');
