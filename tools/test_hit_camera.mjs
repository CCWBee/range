// The weapon camera after a hit: it holds on the target, goes with it, and gives the view back.
// Chained from tools/test_engagement.mjs. The weapons are flown into their targets by the engagement's and the
// effects' own steps, on the simulation's clock, and the camera is driven as the page drives it. Every case is
// tried even when an earlier one fails, so one run lists them all.
import assert from 'node:assert/strict';
import * as THREE from '../vendor/three.module.js';
import { Flight, groundHeight } from '../physics.js';
import * as cameras from '../src/camera.js';
import { Engagement } from '../src/engagement.js';
import { Effects } from '../src/effects.js';
import { JERSEY } from '../src/jersey.js';
import { Rooftops } from '../src/rooftops.js';
import { Sim } from '../src/sim.js';

const V3 = (...v) => new THREE.Vector3(...v);
const surface = (x, z) => Math.max(JERSEY.seaLevel, groundHeight(x, z));
const failures = [];
function check(name, run) {
  try { console.log('PASS', name, JSON.stringify(run() || {})); }
  catch (error) { failures.push(name); console.log('FAIL', name, '·', error.message.split('\n')[0]); }
}

function world(hz = 60) {
  const scene = new THREE.Scene(), library = { has: () => true, asset: () => new THREE.Group() };
  const effects = new Effects(library, scene, new THREE.PlaneGeometry(1, 1), null);
  const flight = new Flight(); flight.reset();
  flight.position.set(0, 3000, 6000); flight.velocity.set(0, 0, 200);
  flight.attitude.setFromUnitVectors(V3(0, 0, -1), V3(0, 0, 1));
  flight.onGround = flight.grounded = false; flight.gear = false; flight.gearPosition = 0; flight.airborneTime = 30;
  flight.throttle = flight.spool = .8;
  const at = () => flight.position.clone();
  const aircraft = { resetMissiles() {}, resetRockets() {}, resetStores() {}, releaseMissile: at, releaseRocket: at, releaseStore: at };
  const engagement = new Engagement(library, scene, effects, aircraft, null);
  const [mig, bear, hind] = engagement.airTargets;
  const w = { scene, effects, engagement, flight, mig, bear, hind, pad: effects.targets.find((t) => !t.ship), ship: effects.targets.find((t) => t.ship),
    camera: new THREE.PerspectiveCamera(54, 16 / 9, .8, 65000), view: new cameras.MunitionCamera(), sim: new Sim(), hz, held: true, weapon: null };
  // One frame as the page runs it. Returns whether the weapon camera has the view.
  w.frame = (dt = 1 / w.hz) => {
    if (dt) w.sim.advance(dt, { flight, engagement, effects, aim: { active: false }, instructor: { update: () => ({ pitch: 0, roll: 0, yaw: 0, throttle: 0 }) },
      commands: () => ({}), firing: () => false });
    effects.draw(dt, flight, null);
    w.sim.present(flight, engagement.airTargets, engagement.missiles, effects.bombs);
    w.on = w.view.update(w.camera, w.weapon, w.held, dt, !!w.taken, !!w.still);
    w.camera.updateMatrixWorld(true);
    w.sim.restore(flight);
    return w.on;
  };
  w.until = (condition, seconds = 8) => {
    for (let i = 0; i < seconds * w.hz; i++) { w.frame(); if (condition()) return true; }
    return false;
  };
  return w;
}
function missileAt(w, target, { back = 260, rocket = false } = {}) {
  const along = target.velocity.lengthSq() > 1 ? target.velocity.clone().normalize() : V3(0, 0, -1);
  const mesh = new THREE.Group(); mesh.position.copy(target.position).addScaledVector(along, -back).add(V3(0, rocket ? 1.5 : 4, 0)); w.scene.add(mesh);
  const m = { mesh, position: mesh.position, velocity: along.multiplyScalar(500), age: 1, target: rocket ? undefined : target, trail: 0, rocket };
  w.engagement.missiles.push(m); w.weapon = w.effects.lastMunition = m;
  return m;
}
function bombAt(w, target, offset = V3(), torpedo = false) {
  const mesh = new THREE.Group(); w.scene.add(mesh);
  const b = { mesh, position: mesh.position, velocity: torpedo ? V3(21, 0, 0) : V3(60, -140, 0), guided: !torpedo, torpedo, inWater: torpedo, age: 2 };
  if (torpedo) mesh.position.copy(target.position).add(V3(-60, 0, 0)).setY(JERSEY.seaLevel - .5);
  else mesh.position.copy(target.position).add(offset).add(V3(-60, 145, 0));
  w.effects.bombs.push(b); w.weapon = w.effects.lastMunition = b;
  return b;
}
// How far off the middle of the picture a point is: 1 is the edge.
const offCentre = (w, point) => { const p = point.clone().project(w.camera); return p.z < 1 ? Math.max(Math.abs(p.x), Math.abs(p.y)) : 9; };
const strikeWith = (w) => assert(w.until(() => w.weapon.expired), 'the weapon arrives');

check('a hit holds the view, and it comes back at four seconds with the key still down', () => {
  const report = {};
  for (const hz of [30, 60, 144]) {
    const w = world(hz); missileAt(w, w.mig); strikeWith(w);
    assert(w.mig.destroyed, 'the missile kills the MiG');
    assert(w.on, 'the frame of the hit still belongs to the weapon camera');
    let seconds = 1 / hz;
    while (w.frame() && seconds < 9) seconds += 1 / hz;
    assert(Math.abs(seconds - 4) < 2.1 / hz, `${seconds} s at ${hz} Hz`);
    const next = missileAt(w, w.bear);
    for (let i = 0; i < 10; i++) assert(!w.frame() && !next.expired, 'the key still down does not take the next weapon');
    w.held = false; w.frame(); w.held = true;
    assert(w.frame(), 'pressed again, it does');
    report[hz] = +seconds.toFixed(3);
  }
  return report;
});

check('the view goes with a falling aircraft, frames it, and keeps clear of the fire', () => {
  const report = {};
  for (const name of ['mig', 'bear', 'hind']) {
    const w = world(), target = w[name];
    if (name === 'bear') target.hp = 6;
    missileAt(w, target); strikeWith(w);
    const from = target.position.clone(); let worst = 0, nearest = 1e9, furthest = 0, seconds = 0, tilt = 1;
    let last = w.camera.position.clone().sub(target.position), swing = 0;
    while (w.frame()) {
      seconds += 1 / 60;
      const away = w.camera.position.clone().sub(target.position), distance = away.length();
      if (seconds > 1) { worst = Math.max(worst, offCentre(w, target.position)); furthest = Math.max(furthest, distance); }
      nearest = Math.min(nearest, distance); swing = Math.max(swing, away.angleTo(last) * 60); last = away;
      tilt = Math.min(tilt, V3(0, 1, 0).applyQuaternion(w.camera.quaternion).y);
      assert(w.camera.position.y > surface(w.camera.position.x, w.camera.position.z) + 1.9, 'above the ground');
      for (const p of w.effects.fire.live) assert(p.position.distanceTo(w.camera.position) > p.size * .5, `outside the fire at ${seconds.toFixed(2)} s`);
    }
    assert(seconds > 3.8, `held for ${seconds} s`);
    assert(target.position.distanceTo(from) > 100, 'the wreck has flown on');
    const span = { mig: 10, bear: 50, hind: 17 }[name];
    assert(worst < .12, `the ${name} stays in the middle: ${worst}`);
    assert(nearest > 13 && furthest < 30 + span * 1.6, `${name} from ${nearest} to ${furthest} m`);
    assert(tilt > .3, `never turns over: ${tilt}`);
    assert(swing < 1.6, `turns about the ${name} no faster than ${swing} rad/s`);
    report[name] = { nearest: +nearest.toFixed(1), furthest: +furthest.toFixed(1), swing: +swing.toFixed(2) };
  }
  return report;
});

check('the picture moves on from the weapon to the target without a cut', () => {
  const report = {};
  for (const [name, arm] of [['missile', (w) => missileAt(w, w.mig)], ['paveway', (w) => bombAt(w, w.pad)], ['torpedo', (w) => bombAt(w, w.ship, V3(), true)]]) {
    const w = world(120); arm(w);
    let before = null;
    assert(w.until(() => { if (w.weapon.expired) return true; before = { position: w.camera.position.clone(), rotation: w.camera.quaternion.clone(), fov: w.camera.fov }; return false; }));
    assert(w.on, `${name}: the view is kept`);
    const turned = w.camera.quaternion.angleTo(before.rotation), moved = w.camera.position.distanceTo(before.position);
    assert(turned < .05 && moved < 6, `${name}: turned ${turned} rad and moved ${moved} m in the frame of the hit`);
    let last = w.camera.quaternion.clone(), fastest = 0;
    while (w.frame()) { fastest = Math.max(fastest, w.camera.quaternion.angleTo(last) * 120); last = w.camera.quaternion.clone(); }
    assert(fastest < 2.2, `${name}: turns at up to ${fastest} rad/s`);
    report[name] = { turned: +turned.toFixed(4), moved: +moved.toFixed(2), fastest: +fastest.toFixed(2) };
  }
  return report;
});

check('a strike on the ground inside the hold keeps the view on the impact', () => {
  const w = world(); missileAt(w, w.hind);
  assert(w.until(() => w.hind.destroyed));
  w.hind.position.y = surface(w.hind.position.x, w.hind.position.z) + 45; w.hind.fall.set(20, -25, 0);
  let impact = null, held = 0;
  while (w.frame()) { if (w.hind.impacted) { impact ||= w.hind.position.clone(); held += 1 / 60; } }
  assert(impact && held > 1, `held ${held} s after the impact`);
  assert(w.hind.position.distanceTo(impact) < .01);
  return { secondsOnTheImpact: +held.toFixed(2) };
});

check('releasing the key returns at once, and pressing it again does not go back to the hit', () => {
  const w = world(); missileAt(w, w.mig); strikeWith(w);
  for (let i = 0; i < 30; i++) assert(w.frame(), 'held for half a second');
  w.held = false; assert(!w.frame(), 'released');
  w.held = true; assert(!w.frame(), 'a spent weapon is not followed again');
});

check('a hit that does not destroy holds on the target as it flies on', () => {
  const w = world(); missileAt(w, w.bear); strikeWith(w);
  assert(!w.bear.destroyed && w.bear.hp < w.bear.maxHp, 'hurt, not killed');
  let seconds = 0; while (w.frame()) seconds += 1 / 60;
  assert(seconds > 3.8, `held ${seconds} s`);
  assert(offCentre(w, w.bear.position) < .15);
});

check('a weapon that hits nothing holds for a second where it went off', () => {
  const w = world(), b = bombAt(w, w.pad, V3(900, 0, 0)); b.position.y = surface(b.position.x + 60, b.position.z) + 145;
  strikeWith(w); assert(w.on, 'the view is kept');
  const at = b.position.clone(), eye = w.camera.position.clone(); let seconds = 1 / 60;
  while (w.frame()) { seconds += 1 / 60; assert(w.camera.position.distanceTo(eye) < 3, 'it stays where it is'); assert(offCentre(w, at) < .3); }
  assert(Math.abs(seconds - 1) < .1, `held ${seconds} s`);
  return { seconds: +seconds.toFixed(2) };
});

check('a target that comes back during the hold does not take the view with it', () => {
  for (const [name, arm, again] of [['mig', (w) => missileAt(w, w.mig), (t) => { t.age = 44.999; }], ['pad', (w) => bombAt(w, w.pad), (t) => { t.respawnTime = 59.999; }]]) {
    const w = world(); arm(w); strikeWith(w);
    for (let i = 0; i < 60; i++) assert(w.frame(), 'held');
    again(w[name]); const eye = w.camera.position.clone();
    for (let i = 0; i < 90; i++) {
      assert(w.frame(), 'still held');
      const step = w.camera.position.distanceTo(eye); eye.copy(w.camera.position);
      assert(step < 5, `${name}: the view moved ${step} m in a frame`);
    }
    assert(!w[name].destroyed, 'it did come back');
  }
});

check('a target hidden by its wreck is still held', () => {
  const w = world(); bombAt(w, w.pad); strikeWith(w);
  assert(w.pad.destroyed && !w.pad.mesh.visible);
  let seconds = 0; while (w.frame()) { seconds += 1 / 60; if (seconds > 1.2) assert(offCentre(w, w.pad.position) < .3); }
  assert(seconds > 3.8, `held ${seconds} s`);
});

check('a stopped game keeps the view whatever the hand does, and it goes on for the time it had left', () => {
  const still = (w, held) => { w.still = true; w.held = held; const on = w.frame(0); w.still = false; return on; };
  for (const [name, after, held] of [['in the hold', 60, true], ['let go while stopped', 60, false]]) {
    const w = world(); missileAt(w, w.mig); strikeWith(w);
    for (let i = 0; i < after; i++) w.frame();
    const eye = w.camera.position.clone(), look = w.camera.quaternion.clone();
    // A stop clears the keys, so the view is told that nothing is held.
    for (let i = 0; i < 300; i++) assert(still(w, false), `${name}: the view stands`);
    assert(w.camera.position.distanceTo(eye) < 1e-6 && w.camera.quaternion.angleTo(look) < 1e-6, `${name}: and does not move`);
    w.held = held; let seconds = after / 60; while (w.frame()) seconds += 1 / 60;
    if (held) assert(Math.abs(seconds - 4) < .1, `${seconds} s of simulation in all`); else assert(seconds < after / 60 + .02, 'gone once the game goes on');
  }
  const w = world(); missileAt(w, w.mig); for (let i = 0; i < 5; i++) w.frame();
  assert(!w.weapon.expired && still(w, false), 'a weapon on its way is stood by as well');
  w.held = false; w.frame(); assert(!still(w, true), 'a stopped game starts no view');
  w.view.drop(); assert(!w.view.update(w.camera, w.weapon, true, 0, true, true), 'and a crash or the map camera takes it all the same');
});

check('a pause stops the clock and the picture', () => {
  const w = world(); missileAt(w, w.mig); strikeWith(w);
  for (let i = 0; i < 60; i++) w.frame();
  const eye = w.camera.position.clone(), look = w.camera.quaternion.clone();
  for (let i = 0; i < 600; i++) assert(w.frame(0), 'still held while paused');
  assert(w.camera.position.distanceTo(eye) < 1e-6 && w.camera.quaternion.angleTo(look) < 1e-6, 'nothing moved');
  let seconds = 1; while (w.frame()) seconds += 1 / 60;
  assert(Math.abs(seconds - 4) < .1, `${seconds} s of simulation in all`);
});

check('a reset ends the hold, key down or not', () => {
  const w = world(); missileAt(w, w.mig); strikeWith(w); assert(w.frame(), 'held');
  w.effects.reset(); w.engagement.reset(); w.weapon = w.effects.lastMunition;
  assert(!w.frame() && !w.view.target, 'the view is given back');
  missileAt(w, w.mig); assert(w.frame(), 'and the next weapon is followed');
});

check('the map camera or a crash is not a release: the key still down does not take the next weapon', () => {
  for (const when of ['after the hold', 'during it']) {
    const w = world(); missileAt(w, w.mig); strikeWith(w);
    for (let i = 0; i < 60; i++) assert(w.frame(), 'held');
    if (when === 'after the hold') while (w.frame());
    missileAt(w, w.bear, { back: 4000 });
    w.taken = true; for (let i = 0; i < 5; i++) assert(!w.frame(), 'the other camera has the view');
    w.taken = false; for (let i = 0; i < 5; i++) assert(!w.frame(), `${when}: not without a new press`);
    w.held = false; w.frame(); w.held = true; assert(w.frame(), 'pressed again, it follows');
  }
  // In flight, before any hit, the weapon is picked up again as it was.
  const w = world(); missileAt(w, w.mig, { back: 2000 }); assert(w.frame());
  w.taken = true; assert(!w.frame()); w.taken = false; assert(w.frame(), 'back to the weapon');
});

check('with several weapons in the air it holds on the hit of the one it followed', () => {
  const w = world(), first = missileAt(w, w.mig); w.frame();
  missileAt(w, w.hind, { back: 2500 });
  assert(w.until(() => first.expired) && w.on);
  for (let i = 0; i < 120; i++) assert(w.frame(), 'held');
  assert(offCentre(w, w.mig.position) < .12, 'on the first one\'s target');
});

check('on the phone, holding the cap follows and holds, and letting go returns', () => {
  assert(cameras.WeaponCap, 'the held cap is a part of the camera module');
  const w = world(), cap = new cameras.WeaponCap(), m = missileAt(w, w.mig, { back: 500 });
  const frame = () => { w.held = !!cap.update(1 / 60); w.weapon = cap.weapon; return w.frame(); };
  cap.press(m);
  assert(!frame(), 'a tap does not take the view');
  for (let i = 0; i < 14; i++) frame();
  assert(w.on, 'a held cap does');
  for (let i = 0; i < 300 && !m.expired; i++) frame();
  let seconds = 0; while (frame() && seconds < 9) seconds += 1 / 60;
  assert(Math.abs(seconds - 4) < .1, `held ${seconds} s with the cap down`);
  cap.release(); assert(!frame());
  const second = missileAt(w, w.hind, { back: 700 }); cap.press(second);
  for (let i = 0; i < 20; i++) frame();
  assert(w.on, 'the next press follows the next weapon');
  cap.release(); assert(!frame(), 'let go, the view returns at once');
});

check('buildings: the view stays above the roofs it passes and sees over what stands in the way', () => {
  const block = new THREE.BoxGeometry(40, 60, 40); block.translate(0, 30, 0); block.computeBoundingBox();
  const library = { manifest: { assets: { settlement_0_0: 1, mobile_settlement_0_0: 1, tree: 1 } }, bounds: () => block.boundingBox, parts: () => [{ geometry: block }] };
  const roofs = new Rooftops(library);
  assert(roofs.blocks.length === 1 && roofs.height(0, 0) === 60 && roofs.height(15, -15) === 60 && roofs.height(90, 0) === -Infinity);
  const w = world(), at = w.pad.position;
  // A tower between the view and the vehicle, on the side the bomb comes from.
  const tower = (x, z) => Math.abs(x - at.x + 24) < 6 && Math.abs(z - at.z) < 40 ? at.y + 14 : surface(x, z);
  w.view = new cameras.MunitionCamera(tower); bombAt(w, w.pad); strikeWith(w);
  let held = 0, sighted = 0;
  while (w.frame()) {
    held += 1 / 60;
    const eye = w.camera.position; assert(eye.y > tower(eye.x, eye.z) + 1.9, 'above the roof');
    if (w.view.hold.time < 2) continue;
    for (let k = .05; k < .75; k += .05) { const p = eye.clone().lerp(at, k); assert(p.y > tower(p.x, p.z), `sight at ${k}`); }
    sighted++;
  }
  assert(held > 3.9 && sighted > 110, `held ${held} s, ${sighted} frames with the sight tested`);
  return { held: +held.toFixed(2), sighted };
});

if (failures.length) throw new Error(`${failures.length} hit camera checks failed: ${failures.join('; ')}`);
console.log('ALL HIT CAMERA CHECKS PASS');
