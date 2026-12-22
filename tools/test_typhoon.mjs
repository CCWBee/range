// The Typhoon's moving parts go the way the aircraft does, and its elevons settle when it is held back near
// the stall. Run: node tools/test_typhoon.mjs (chained from test_flight.mjs). Its flight figures are pinned
// in test_airframes.mjs; this file flies it through the instructor and draws the real packed model.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from '../vendor/three.module.js';
import { Flight } from '../physics.js';
import { Instructor, aimFromAngles } from '../control.js';
import { SPECS } from '../src/airframes.js';
import { Library, buildMaterials, buildGeometries } from '../src/loader.js';
import { Aircraft } from '../src/aircraft.js';

const dt = 1 / 120, DEG = 180 / Math.PI;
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

check('the Typhoon holds a hard pull near the stall without slamming its elevons', () => {
  // Out of a dive, with the key held or the mouse alone, and from level flight with the mouse thrown up.
  const report = {}, up = V3(0, 0.35, -0.94), high = V3(0, Math.sin(0.8), -Math.cos(0.8)), level = V3(0, 0, -1);
  for (const bombs of [0, 4]) for (const [name, dive, keys, aim] of [['key', 0.5, { pitch: 1 }, () => up], ['mouse', 0.5, {}, () => up], ['thrown', 0, {}, (i) => i < 120 ? level : high]]) {
    report[`${name} ${bombs}`] = [65, 75, 85, 95].map((V) => {
      const f = airborne(V, { dive, bombs }), ins = new Instructor();
      let last = 0, from = 0, going = 0, count = 0;
      for (let i = 0; i < 8 * 120; i++) {
        f.step(dt, ins.update(dt, f, { direction: aim(i), active: true }, keys));
        const g = Math.sign(f.elevon - last);
        if (g && going && g !== going) { if (i > 240 && Math.abs(last - from) * DEG > 5) count++; from = last; }
        if (g) going = g;
        last = f.elevon;
      }
      assert(!f.crashed);
      return count;
    });
  }
  // Two at most: a recovery from the stall is one push and one pull.
  assert(Object.values(report).flat().every((n) => n <= 2), `the elevons swing by more than five degrees this often in six seconds: ${JSON.stringify(report)}`);
  return report;
});

check('the limit that settles the elevons leaves the rest of the flying alone', () => {
  const aero = SPECS.typhoon.aero, set = aero.pullArrest;
  // The take-off comes nearest to the stall, so it is held to a hand's breadth and the rest to the last digit.
  const flown = (arrest) => {
    aero.pullArrest = arrest;
    try {
      const out = {}, state = (f) => [...f.position.toArray(), ...f.velocity.toArray(), ...f.attitude.toArray()];
      for (const V of [150, 180, 220]) for (const [name, az, el] of [['turn', 1.4, 0], ['climb', 0, 0.6]]) {
        const f = airborne(V, { throttle: 1 }), ins = new Instructor();
        const aim = { active: true, direction: V3(Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el)) };
        for (let i = 0; i < 12 * 120; i++) f.step(dt, ins.update(dt, f, aim, {}));
        out[`${name} at ${V}`] = state(f);
      }
      const f = new Flight(), ins = new Instructor();
      while (f.position.y < 200 && f.elapsed < 40) {
        if (f.position.y > 15) f.gear = false;
        f.step(dt, ins.update(dt, f, { active: true, direction: aimFromAngles(f, 0, f.ias > 1.12 * f.stallSpeed ? 0.12 : 0) }, { throttle: 1 }));
      }
      assert(f.position.y >= 200, 'it takes off');
      return { out, takeOff: [...state(f).slice(0, 6), f.elapsed] };
    } finally { aero.pullArrest = set; }
  };
  assert(set > 0, 'the Typhoon has the limit');
  const now = flown(set), without = flown(0);
  assert.deepEqual(now.out, without.out);
  now.takeOff.forEach((v, i) => assert(Math.abs(v - without.takeOff[i]) < 0.1, `the take-off moved from ${without.takeOff} to ${now.takeOff}`));
  return { flown: ['turn', 'climb', 'take-off'] };
});

if (failures.length) { console.error(`${failures.length} failed: ${failures.join('; ')}`); process.exit(1); }
