// The Typhoon's moving parts go the way the aircraft does, on the real packed model. Run:
// node tools/test_typhoon.mjs (chained from test_flight.mjs). Its flight figures are pinned in test_airframes.mjs.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from '../vendor/three.module.js';
import { Flight } from '../physics.js';
import { Library, buildMaterials, buildGeometries } from '../src/loader.js';
import { Aircraft } from '../src/aircraft.js';

const dt = 1 / 120;
const V3 = (...v) => new THREE.Vector3(...v);
const failures = [];
function check(name, run) {
  try { console.log('PASS', name, JSON.stringify(run() ?? {})); } catch (error) { failures.push(name); console.log('FAIL', name, error.message); }
}
function airborne(V, { dive = 0, bombs = 0, throttle = 0.6 } = {}) {
  const f = new Flight(), path = V3(0, -Math.sin(dive), -Math.cos(dive));
  f.position.set(-9000, 1500, 0); f.velocity.copy(path).multiplyScalar(V); f.attitude.setFromUnitVectors(V3(0, 0, -1), path);
  f.gear = false; f.gearPosition = 0; f.bombs = bombs; f.throttle = f.spool = throttle;
  f.onGround = f.grounded = f.stopped = false; f.airborneTime = 30;
  f.legs.forEach((l) => { l.contact = false; l.compression = 0; l.load = 0; });
  return f;
}

const read = (p) => readFileSync(new URL(p, import.meta.url));
const library = new Library(JSON.parse(read('../assets/library.json')), new Uint8Array(read('../assets/library.bin')));
buildMaterials(library, null); buildGeometries(library);
const log = console.log;
console.log = () => {};
const aircraft = new Aircraft(library, new THREE.Scene(), new THREE.PlaneGeometry(1, 1));
aircraft.setType('typhoon');
console.log = log;

check('the Typhoon rudder goes the way the nose does', () => {
  // How far the trailing edge stands to the right of the aircraft's middle, in metres.
  const edge = (f) => {
    aircraft.update(0, f, null, 0); aircraft.root.updateMatrixWorld(true);
    const points = [], v = V3();
    aircraft.pivoted.jet_rudder.group.traverse((o) => {
      if (!o.isMesh) return;
      const p = o.geometry.getAttribute('position');
      for (let i = 0; i < p.count; i++) points.push(aircraft.root.worldToLocal(v.fromBufferAttribute(p, i).applyMatrix4(o.matrixWorld)).clone());
    });
    const back = Math.max(...points.map((p) => p.z)), last = points.filter((p) => p.z > back - 0.12);
    return last.reduce((s, p) => s + p.x, 0) / last.length;
  };
  const rest = edge(airborne(130)), report = {};
  for (const [side, yaw] of [['right', 1], ['left', -1]]) {
    const f = airborne(130);
    for (let i = 0; i < 24; i++) f.step(dt, { yaw });
    const nose = -f.omega.y * yaw, moved = (edge(f) - rest) * yaw;
    assert(nose > 0, `the pedal turns the nose ${side}`);
    assert(moved > 0.05, `the trailing edge stands ${moved.toFixed(3)} m to the ${side} as the nose turns ${side}`);
    report[side] = +moved.toFixed(3);
  }
  return report;
});

check('the Typhoon wheels roll forwards', () => {
  const f = new Flight();
  for (let i = 0; i < 4 * 120; i++) f.step(dt, { throttle: 1 });
  assert(f.legs.every((l) => l.contact) && f.velocity.z < -5, 'it rolls along the runway on all three wheels');
  aircraft.update(0, f, null, 0);
  // A mark above each axle: on a tyre rolling forwards it goes towards the nose, which is -z.
  const top = (wheel) => { aircraft.root.updateMatrixWorld(true); return aircraft.root.worldToLocal(wheel.localToWorld(V3(0, 0.2, 0))).z; };
  const went = aircraft.wheels.map((wheel) => { wheel.rotation.x = 0; return top(wheel); });
  aircraft.update(dt, f, null, 0);
  aircraft.wheels.forEach((wheel, i) => { went[i] -= top(wheel); });
  assert.equal(went.length, 3);
  assert(went.every((d) => d > 0), `the tops of the tyres go ${went.map((d) => d.toFixed(3))} m towards the nose`);
  return { went: went.map((d) => +d.toFixed(3)) };
});

if (failures.length) { console.error(`${failures.length} failed: ${failures.join('; ')}`); process.exit(1); }
