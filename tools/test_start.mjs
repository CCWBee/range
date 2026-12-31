// ENTER: the eye goes from the first screen to its place behind the aircraft in one move (ChaseCamera.enter in src/camera.js), while the
// aircraft is already being flown. No page here: tools/qa_start.mjs has the page.
// Run: node tools/test_start.mjs [folder]   (chained from test_flight.mjs; a folder with an earlier src, physics.js, control.js and vendor must fail)
import assert from 'node:assert/strict';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const base = process.argv[2] && process.argv[1].endsWith('test_start.mjs') ? pathToFileURL(path.resolve(process.argv[2]) + path.sep).href : new URL('../', import.meta.url).href, from = (p) => import(new URL(p, base).href);
const THREE = await from('vendor/three.module.js'), { Flight, groundHeight } = await from('physics.js'), { Instructor } = await from('control.js'), { ChaseCamera } = await from('src/camera.js'), { Sim } = await from('src/sim.js');
const pass = (name, data = {}) => console.log('PASS', name, JSON.stringify(data)), DEG = 180 / Math.PI, V3 = (...v) => new THREE.Vector3(...v);
const still = { airTargets: [], missiles: [], update() {} }, quiet = { bombs: [], step() {}, stepShots() {} };
// A box round the whole of the aircraft: 11 m across, 16 long, 5 high.
const CORNERS = [-5.5, 5.5].flatMap((x) => [-1.9, 3.4].flatMap((y) => [-8, 8].map((z) => [x, y, z])));

// Four seconds from ENTER with full power at once, or with the brakes on, drawn so many times a second. `long` puts one late frame in.
function enter(hz, { power = true, aspect = 16 / 9, long = 0 } = {}) {
  const flight = new Flight(), instructor = new Instructor(), chase = new ChaseCamera(aspect), sim = new Sim(), { camera } = chase, rows = [], aim = { active: true, direction: V3(0, 0, -1) };
  chase.update(1 / 60, flight, null, false, true); const stood = camera.clone();
  const note = (t, dt) => {
    camera.updateMatrixWorld(true); const box = CORNERS.map((c) => V3(...c).applyQuaternion(flight.attitude).add(flight.position)), seen = box.map((c) => c.project(camera));
    const near = V3().copy(camera.position).sub(flight.position).applyQuaternion(flight.attitude.clone().invert());
    rows.push({ t, dt, at: camera.position.clone().sub(flight.position), eye: camera.position.clone(), turn: camera.quaternion.clone(), lens: camera.fov, edge: Math.max(...seen.map((c) => Math.max(Math.abs(c.x), Math.abs(c.y)))), front: seen.every((c) => c.z < 1), near, over: camera.position.y - groundHeight(camera.position.x, camera.position.z) });
  };
  note(0, 0); chase.update(1 / 60, flight, null, true, true); chase.enter?.(stood, flight); note(0, 1 / hz);
  for (let t = 0, n = 0; t < 4; n++) {
    const dt = long && n === 12 ? long : 1 / hz; t += dt;
    sim.advance(dt, { flight, instructor, engagement: still, effects: quiet, aim, steer: null, commands: () => ({ throttle: power ? 1 : 0, pitch: 0, roll: 0, yaw: 0, brake: !power }), firing: () => false, after: null });
    sim.present(flight, [], [], []); chase.update(dt, flight, aim, true, false); note(t, dt); sim.restore(flight);
  }
  return { rows, chase, flight, stood };
}

const said = {};
for (const hz of [30, 60, 144]) for (const power of [true, false]) {
  const { rows, stood } = enter(hz, { power }), a = rows[0], b = rows.at(-1), way = Math.hypot(a.at.x - b.at.x, a.at.z - b.at.z), swing = a.turn.angleTo(b.turn), lens = Math.abs(b.lens - a.lens);
  let step = 0, turn = 0, zoom = 0, jerk = 0, spin = 0, edge = 0;
  for (let i = 1; i < rows.length; i++) {
    const p = rows[i - 1], r = rows[i]; if (!r.dt) continue;
    step = Math.max(step, r.at.distanceTo(p.at) / r.dt); turn = Math.max(turn, p.turn.angleTo(r.turn) / r.dt); zoom = Math.max(zoom, Math.abs(r.lens - p.lens) / r.dt); edge = Math.max(edge, r.edge); assert(r.front);
    if (i > 2) { const o = rows[i - 2]; jerk = Math.max(jerk, r.at.clone().add(o.at).addScaledVector(p.at, -2).length() / r.dt ** 2); spin = Math.max(spin, Math.abs(p.turn.angleTo(r.turn) - o.turn.angleTo(p.turn)) / r.dt ** 2); }
    assert(Math.hypot(r.near.x, r.near.z) > 17, `${hz}: the eye comes to ${Math.hypot(r.near.x, r.near.z).toFixed(1)} m`); assert(r.over > 2.6, `${hz}: ${r.over} m over the ground`);
  }
  // A two second move that eases both ends goes at most 1.9 times as fast as an even one, and a circle is a little longer than its chord.
  const most = 1.9 / 2;
  assert(step < way * 1.15 * most + 3, `${hz} frames: the eye goes ${step.toFixed(1)} m/s round the aircraft, over ${way.toFixed(1)} m`);
  assert(turn < swing * 1.15 * most + .06, `${hz} frames: it turns ${(turn * DEG).toFixed(0)} degrees a second, over ${(swing * DEG).toFixed(0)}`);
  assert(zoom < lens * 1.2 * most + 2, `${hz} frames: the lens changes ${zoom.toFixed(1)} degrees a second`);
  assert(jerk < way * 6 / 4 * 1.2 + 6, `${hz} frames: pulled at ${jerk.toFixed(1)} m/s2`); assert(spin < swing * 6 / 4 * 1.2 + .12, `${hz} frames: twisted at ${spin.toFixed(2)}`);
  assert(edge < Math.max(a.edge, b.edge) + .03 && edge < .93, `${hz} frames: the aircraft reaches ${edge.toFixed(2)} of the way to the edge`); assert(rows[1].eye.distanceTo(stood.position) < 1e-6 && rows[1].turn.angleTo(stood.quaternion) < 1e-6 && rows[1].lens === stood.fov, 'it does not begin where the eye stood');
  said[`${hz}${power ? '' : ' held'}`] = { step: +step.toFixed(1), turn: +(turn * DEG).toFixed(0), zoom: +zoom.toFixed(1), jerk: +jerk.toFixed(1), edge: +edge.toFixed(2) };
}
pass('ENTER takes the eye round to the aircraft in one smooth move, at 30, 60 and 144 frames, the whole aircraft in the picture', said);

{ // Its end is the view behind the aircraft and no other, reached in about two seconds, at any rate and after a late frame.
  const plain = (hz) => { const flight = new Flight(), chase = new ChaseCamera(16 / 9); chase.update(1 / 60, flight, null, true, true); for (let i = 0; i < 4 * hz; i++) chase.update(1 / hz, flight, null, true); return chase.camera; };
  const { rows } = enter(60, { power: false }), end = plain(60), last = rows.at(-1); assert(last.eye.distanceTo(end.position) < .15 && last.turn.angleTo(end.quaternion) < .008, `it ends ${last.eye.distanceTo(end.position).toFixed(2)} m off`);
  const there = rows.find((r) => r.t > 0 && r.at.distanceTo(last.at) < .05).t; assert(there > 1.5 && there < 2.2, `there after ${there.toFixed(2)} s`);
  const late = enter(60, { long: .06 }).rows; for (let i = 2; i < late.length; i++) assert(late[i].at.distanceTo(late[i - 1].at) < 8 * late[i].dt * 1.9, 'a late frame is no jump');
  const wide = enter(60, { aspect: 844 / 390 }).rows; assert(Math.max(...wide.map((r) => r.edge)) < .93);
  pass('it ends in the view behind the aircraft, in about two seconds, and a late frame is no jump', { seconds: +there.toFixed(2) });
}

{ // Looked round in on the way, to either end and back: the eye follows the hand by its own move and never goes over to the other side of the aircraft.
  const flat = (v) => Math.atan2(v.x, v.z), short = (x) => Math.atan2(Math.sin(x), Math.cos(x)), found = {};
  for (const hz of [30, 60, 144]) for (const side of [1, -1]) for (const begin of [0, .2, .6, 1.2]) for (const took of [.4, .8, 1.2]) for (const back of [false, true]) {
    const run = (move) => {
      const flight = new Flight(), chase = new ChaseCamera(844 / 390), input = { look: new THREE.Vector2(), freeLook: false, returningLook: false, keys: new Set() }, rows = [];
      chase.update(1 / 60, flight, null, false, true); const stood = chase.camera.clone(); chase.update(1 / 60, flight, null, true, true); if (move) chase.enter(stood, flight);
      for (let n = 0; n < 3.4 * hz; n++) {
        const t = n / hz, k = (t - begin) / took; input.freeLook = t >= begin; input.look.x = side * 2.9 * Math.max(0, Math.min(1, k, back ? 2.2 - k : 1)); chase.update(1 / hz, flight, null, true, false, input);
        const at = chase.camera.position.clone().sub(flight.position); rows.push({ t, look: input.look.x, at, turn: chase.camera.quaternion.clone() });
      }
      return rows;
    };
    const on = run(true), plain = run(false), end = on.length - 1; let most = 0;
    for (let n = 1; n < on.length; n++) {
      // As far as the hand turned it, and as fast as the move may go over half a circle and what lay between.
      const a = on[n - 1], b = on[n], went = Math.abs(short(flat(b.at) - flat(a.at))), may = Math.abs(b.look - a.look) + (2.9 + .6) * 1.9 / 2 * 1.05 / hz + .01; most = Math.max(most, went * DEG);
      assert(went < may, `looked round ${side > 0 ? 'right' : 'left'} at ${hz} frames, the eye goes ${(went * DEG).toFixed(0)} degrees about the aircraft, ${b.at.distanceTo(a.at).toFixed(1)} m, in one frame at ${b.t.toFixed(2)} s`); assert(Math.hypot(b.at.x, b.at.z) > 17);
    }
    assert(on[end].at.distanceTo(plain[end].at) < 1e-6 && on[end].turn.angleTo(plain[end].turn) < 1e-6, 'it does not end where the hand looks'); found[hz] = Math.max(found[hz] || 0, +most.toFixed(1));
  }
  pass('looked round in on the way, it never cuts across to the other side of the aircraft', { degreesInAFrame: found });
}

{ // A question over the page holds the eye where it stood, and the whole move is seen once that is answered.
  const flight = new Flight(), chase = new ChaseCamera(844 / 390); chase.update(1 / 60, flight, null, false, true); const stood = chase.camera.clone(); chase.update(1 / 60, flight, null, true, true); chase.waits = true; chase.enter(stood, flight);
  for (let i = 0; i < 300; i++) { chase.update(1 / 60, flight, null, true); assert(chase.camera.position.distanceTo(stood.position) < 1e-6, `the eye left ${(i / 60).toFixed(2)} s into the question`); }
  chase.waits = false; let frames = 0, step = 0, was = chase.camera.position.clone(); while (chase.entry && frames < 600) { chase.update(1 / 60, flight, null, true); frames++; step = Math.max(step, chase.camera.position.distanceTo(was)); was = chase.camera.position.clone(); }
  assert(frames > 100 && frames < 140, `the move took ${frames} frames`); assert(step < 1.2, `${step.toFixed(2)} m in one frame`);
  pass('a question over the page is answered before the eye sets out, and then the whole move is seen', { seconds: +(frames / 60).toFixed(2), metresInAFrame: +step.toFixed(2) });
}

{ // The hand flies by the view behind the aircraft from the first moment, and a new sortie or a crash waits for no move.
  const { chase, flight } = enter(60), stand = chase.camera.clone(); stand.position.copy(flight.position).add(V3(13, 4.2, 21)); stand.lookAt(flight.position);
  chase.update(1 / 60, flight, null, true, true); chase.enter(stand, flight); const ahead = chase.pilot.getWorldDirection(V3()), eye = chase.camera.getWorldDirection(V3()); assert(ahead.angleTo(flight.basis().forward) < .1 && eye.angleTo(ahead) > .3, 'what is flown by is not the view behind');
  chase.update(1 / 60, flight, null, true, true); assert(!chase.entry && chase.pilot === chase.camera, 'a new sortie begins behind the aircraft'); chase.enter(stand, flight); flight.crashed = 'terrain'; chase.update(1 / 60, flight, null, true); assert(!chase.entry);
  pass('the aircraft is flown by the view behind it meanwhile, and a new sortie begins there at once');
}
