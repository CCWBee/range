// The weapon camera after a hit: it stops where the hit was, turns to keep the target in the picture, and gives the view back.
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
  // One missile a press.
  engagement.salvo = false;
  const [mig, bear, hind] = engagement.airTargets;
  const w = { scene, effects, engagement, flight, mig, bear, hind, pad: effects.targets.find((t) => !t.ship), ship: effects.targets.find((t) => t.ship),
    camera: new THREE.PerspectiveCamera(54, 16 / 9, .8, 65000), view: null, sim: new Sim(), hz, held: true, weapon: null };
  w.watch = (over = surface) => new cameras.MunitionCamera(over, () => [...engagement.airTargets, ...effects.targets]); w.view = w.watch();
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
// A Brimstone as the game lets it go, followed on a phone's screen: how many pixels long it is drawn.
function followedLength() {
  const w = world(), { flight, effects, engagement, camera, view, sim } = w, width = 844, height = 390;
  camera.aspect = width / height; camera.fov = 58; camera.updateProjectionMatrix();
  flight.reset(); flight.position.set(-1000, 600, -1500); flight.velocity.set(0, 0, -190); flight.attitude.identity();
  flight.onGround = flight.grounded = false; flight.gear = false; flight.gearPosition = 0; flight.airborneTime = 30; flight.throttle = flight.spool = .8;
  engagement.seek(flight); assert(effects.dropBomb(flight, engagement.aircraft), engagement.refused);
  const weapon = effects.lastMunition, sizes = [];
  for (let i = 1; i <= 180; i++) {
    sim.advance(1 / 60, { flight, engagement, effects, aim: { active: false }, instructor: { update: () => ({ pitch: 0, roll: 0, yaw: 0, throttle: 0 }) }, commands: () => ({}), firing: () => false });
    effects.draw(1 / 60, flight, null);
    sim.present(flight, engagement.airTargets, engagement.missiles, effects.bombs);
    view.update(camera, weapon, true, 1 / 60); camera.updateMatrixWorld(true);
    if (!weapon.expired && i % 12 === 0) {
      const along = weapon.velocity.clone().normalize(), px = (k) => { const p = weapon.position.clone().addScaledVector(along, k).project(camera); return [(p.x + 1) / 2 * width, (1 - p.y) / 2 * height]; };
      const a = px(.93), b = px(-.87), middle = px(0);
      sizes.push({ long: Math.hypot(a[0] - b[0], a[1] - b[1]), off: Math.hypot(middle[0] - width / 2, middle[1] - height / 2), eye: camera.position.distanceTo(weapon.position) });
    }
    sim.restore(flight);
  }
  return sizes;
}
check('a Brimstone followed on a phone is seen as a missile', () => {
  const sizes = followedLength(), least = Math.min(...sizes.map((s) => s.long)), off = Math.max(...sizes.map((s) => s.off));
  assert(sizes.length >= 10, `${sizes.length} looks`);
  assert(least >= 30, `drawn ${least.toFixed(1)} px long at the least, from ${Math.max(...sizes.map((s) => s.eye)).toFixed(0)} m`);
  assert(off < 40, `in the middle of the picture: ${off.toFixed(0)} px off`);
  return { least: +least.toFixed(1), most: +Math.max(...sizes.map((s) => s.long)).toFixed(1) };
});
function missileAt(w, target, { back = 260, rocket = false } = {}) {
  const along = target.velocity.lengthSq() > 1 ? target.velocity.clone().normalize() : V3(0, 0, -1);
  const mesh = new THREE.Group(); mesh.position.copy(target.position).addScaledVector(along, -back).add(V3(0, rocket ? 1.5 : 4, 0)); w.scene.add(mesh);
  const m = { mesh, position: mesh.position, velocity: along.multiplyScalar(500), age: 1, target: rocket ? undefined : target, trail: 0, rocket };
  w.engagement.missiles.push(m); w.weapon = w.effects.lastMunition = m;
  return m;
}
// A missile that meets its target `seconds` from now, from an angle off its tail: 0 is a chase, half a turn is head on.
function missileFrom(w, target, angle, { seconds = 1.2, speed = 600, climb = 0 } = {}) {
  const u = target.velocity.clone(), along = u.clone().normalize().applyAxisAngle(V3(0, 1, 0), angle); along.y += climb; along.normalize();
  const mesh = new THREE.Group(); mesh.position.copy(target.position).addScaledVector(u, seconds).addScaledVector(along, -speed * seconds); w.scene.add(mesh);
  const m = { mesh, position: mesh.position, velocity: along.multiplyScalar(speed), age: 6.5, target, trail: 0 };
  w.engagement.missiles.push(m); w.weapon = w.effects.lastMunition = m;
  return m;
}
// One that has lost its target and comes down on the ground or the sea at a place.
function strayAt(w, x, z) {
  const along = V3(.5, -.6, -.62).normalize(), mesh = new THREE.Group(); mesh.position.set(x, surface(x, z), z).addScaledVector(along, -700); w.scene.add(mesh);
  const m = { mesh, position: mesh.position, velocity: along.multiplyScalar(560), age: 7, target: null, trail: 0 };
  w.engagement.missiles.push(m); w.weapon = w.effects.lastMunition = m;
  return m;
}
function bombAt(w, target, offset = V3(), torpedo = false) {
  const mesh = new THREE.Group(); w.scene.add(mesh);
  const b = { mesh, turned: !!offset.lengthSq(), target: offset.lengthSq() ? { destroyed: true, position: target.position.clone().add(offset) } : target, position: mesh.position, velocity: torpedo ? V3(21, 0, 0) : V3(60, -140, 0), guided: !torpedo, torpedo, inWater: torpedo, age: 2 };
  if (torpedo) mesh.position.copy(target.position).add(V3(-60, 0, 0)).setY(JERSEY.seaLevel - .5);
  else mesh.position.copy(target.position).add(offset).add(V3(-60, 145, 0));
  w.effects.bombs.push(b); w.weapon = w.effects.lastMunition = b;
  return b;
}
// How far off the middle of the picture a point is: 1 is the edge.
const offCentre = (w, point) => { const p = point.clone().project(w.camera); return p.z < 1 ? Math.max(Math.abs(p.x), Math.abs(p.y)) : 9; };
// Every kind of hold there is, each staged from its own weapon.
const HOLDS = {
  'MiG from behind': (w) => (missileFrom(w, w.mig, 0), w.mig), 'MiG crossing': (w) => (missileFrom(w, w.mig, Math.PI / 2), w.mig), 'MiG crossing the other way': (w) => (missileFrom(w, w.mig, -Math.PI / 2, { climb: .3 }), w.mig),
  'MiG coming at the eye': (w) => (missileFrom(w, w.mig, Math.PI), w.mig), 'MiG coming at the eye from above': (w) => (missileFrom(w, w.mig, 2.8, { climb: .4 }), w.mig),
  'Tu-95 killed': (w) => { w.bear.hp = 6; missileFrom(w, w.bear, .4); return w.bear; }, 'Tu-95 hurt': (w) => (missileFrom(w, w.bear, .4), w.bear), 'Tu-95 hurt head on': (w) => (missileFrom(w, w.bear, 2.9), w.bear),
  'Mi-24': (w) => (missileFrom(w, w.hind, 1), w.hind), 'Mi-24 by rocket': (w) => (missileAt(w, w.hind, { rocket: true }), w.hind),
  ship: (w) => (bombAt(w, w.ship, V3(), true), w.ship), 'ship by Brimstone': (w) => (bombAt(w, w.ship), w.ship), vehicle: (w) => (bombAt(w, w.pad), w.pad), 'vehicle that drives': (w) => { const { target } = w.effects.convoy.movers[2]; w.effects.step(1 / 120, w.flight); bombAt(w, target, target.velocity.clone()).target = target; return target; },
  'miss on land': (w) => { const b = bombAt(w, w.pad, V3(900, 0, 0)); b.position.y = surface(b.position.x + 60, b.position.z) + 145; return null; }, 'miss at sea': (w) => (strayAt(w, 3400, -4300), null), 'missile into the land': (w) => (strayAt(w, -900, -3900), null),
};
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

// Once stopped, the eye may be lifted once over ground that would hide the target; nothing else moves it.
const STOPPED = .45;
check('the eye stops where the hit was and stays at that one point until the hold ends', () => {
  const report = {}, wrong = [];
  for (const [name, stage] of Object.entries(HOLDS)) for (const hz of [30, 60, 144]) {
    const w = world(hz); stage(w); strikeWith(w); assert(w.on, `${name}: the view is kept`);
    const at = w.weapon.position.clone(); let held = 1 / hz, stop = null, travel = 0, frames = 0;
    while (w.frame()) { held += 1 / hz; if (held < STOPPED) continue; stop ||= w.camera.position.clone(); travel = Math.max(travel, w.camera.position.distanceTo(stop)); frames++; }
    if (!(travel < .05)) wrong.push(`${name} at ${hz} Hz moved ${travel.toFixed(2)} m`); assert(frames > .4 * hz, name);
    if (!(stop.distanceTo(at) < 150)) wrong.push(`${name} stopped ${stop.distanceTo(at).toFixed(0)} m from the hit`);
    if (hz === 60) report[name] = [+travel.toFixed(3), Math.round(stop.distanceTo(at))];
  }
  assert(!wrong.length, wrong.join(', '));
  return report;
});

check('it turns to keep the target in the middle half, smoothly, and the lens follows without pumping', () => {
  const report = {}, wrong = [];
  for (const [name, stage] of Object.entries(HOLDS)) for (const hz of [30, 60, 144]) {
    const w = world(hz), target = stage(w), say = (what) => wrong.push(`${name} at ${hz} Hz: ${what}`); let q = null, was = null, eye = null, drift = null, jolt = 0, seen = 0;
    const see = () => { const p = w.camera.position, went = eye && p.clone().sub(eye).multiplyScalar(hz); if (went && drift && ++seen > 8) jolt = Math.max(jolt, went.distanceTo(drift) / hz); drift = went; eye = p.clone(); };
    assert(w.until(() => { see(); if (w.weapon.expired) return true; q = w.camera.quaternion.clone(); return false; }));
    let turned = w.camera.quaternion.angleTo(q) * hz, fastest = turned, sharpest = 0, off = 0, nearest = 1e9, tilt = 1, held = 1 / hz, wide = 0, turns = 0, sense = 0, size = 0; q = w.camera.quaternion.clone(); was = w.camera.fov; const span = target ? target.span || (target.ship ? 61 : 7) : 0;
    if (turned > 2) say(`the picture jumps by ${turned.toFixed(1)} rad/s at the hit`);
    while (w.frame()) {
      held += 1 / hz; see(); const now = w.camera.quaternion.angleTo(q) * hz; sharpest = Math.max(sharpest, Math.abs(now - turned) / Math.max(1, hz / 60)); turned = now; fastest = Math.max(fastest, now); q = w.camera.quaternion.clone();
      const point = target ? target.position : w.weapon.position; off = Math.max(off, offCentre(w, point)); tilt = Math.min(tilt, V3(0, 1, 0).applyQuaternion(q).y);
      const d = w.camera.position.distanceTo(point); if (target) nearest = Math.min(nearest, d); size = span / (2 * d * Math.tan(w.camera.fov * Math.PI / 360));
      const step = w.camera.fov - was; if (Math.abs(step) * hz > 1.5) { const s = Math.sign(step); if (sense && s !== sense) turns++; sense = s; } was = w.camera.fov;
      if (w.camera.position.y < surface(w.camera.position.x, w.camera.position.z) + 1.9) say('under the ground');
      for (const p of w.effects.fire.live) if (p.position.distanceTo(w.camera.position) < p.size * .5) { say(`inside the fire at ${held.toFixed(2)} s`); break; }
    }
    if (off > .5) say(`the target is ${off.toFixed(2)} off the middle`); if (fastest > 6) say(`turns at ${fastest.toFixed(1)} rad/s`); if (tilt < .25) say(`tilts to ${tilt.toFixed(2)}`); if (turns > 0) say(`the lens changes its mind ${turns} times`);
    if (target?.kind === 'air' && nearest < span * .5 + 14) say(`${nearest.toFixed(0)} m from it`); if (target && size < (name.startsWith('Tu-95 hurt') ? .6 : .1)) say(`only ${size.toFixed(2)} of the picture at the end`); if (jolt > 2.5 * (60 / hz) ** 2) say(`the eye is jolted by ${jolt.toFixed(1)} m in a frame`);
    if (hz === 60) report[name] = { off: +off.toFixed(2), nearest: Math.round(nearest), fastest: +fastest.toFixed(1), jolt: +jolt.toFixed(1), size: +size.toFixed(2), lens: +was.toFixed(1), tilt: +tilt.toFixed(2) };
  }
  for (const [name, r] of Object.entries(report)) console.log('  ', name, JSON.stringify(r));
  assert(!wrong.length, wrong.join(', '));
});

check('a hit that could not be foreseen is still held from one point, with the target in the picture', () => {
  const report = {};
  for (const [name, angle] of [['chase', 0], ['crossing', Math.PI / 2], ['head on', Math.PI]]) {
    const w = world(); missileFrom(w, w.mig, angle); w.view = new cameras.MunitionCamera(surface); strikeWith(w); assert(w.on, 'the view is kept');
    let held = 1 / 60, stop = null, off = 0, nearest = 1e9;
    while (w.frame()) { held += 1 / 60; nearest = Math.min(nearest, w.camera.position.distanceTo(w.mig.position)); if (held < STOPPED) continue; stop ||= w.camera.position.clone(); assert(w.camera.position.distanceTo(stop) < .05, 'it stays'); off = Math.max(off, offCentre(w, w.mig.position)); }
    assert(off < .5, `${name}: ${off} off the middle`); report[name] = { off: +off.toFixed(2), nearest: Math.round(nearest) };
  }
  return report;
});

check('a weapon that goes by after the eye has braked for it is followed again', () => {
  const w = world(), m = missileFrom(w, w.mig, .3); assert(w.until(() => w.view.stand), 'it brakes'); m.target = null; m.position.y += 40; w.mig.position.y -= 40;
  const eye = w.camera.position.clone(); let step = 0, last = eye.clone(), far = 0;
  for (let i = 0; i < 150; i++) { assert(w.frame() && !m.expired, 'still followed'); if (i > 1) step = Math.max(step, w.camera.position.distanceTo(last)); last.copy(w.camera.position); far = Math.max(far, last.distanceTo(m.position)); }
  assert(!w.view.stand && last.distanceTo(m.position) < 45, `${last.distanceTo(m.position)} m behind it after two and a half seconds`); assert(step < 2500 / 60, `${step} m in a frame`);
  return { fellBack: Math.round(far), fastest: Math.round(step * 60) };
});

check('a hill that will hide the target is risen over once, early, and never again', () => {
  // A ridge across the way the wreck will fall, which the eye cannot see over from where it would stand.
  const w = world(); w.hind.hp = 1; missileFrom(w, w.hind, 0); const u = w.hind.velocity.clone().normalize(), from = w.hind.position.clone();
  const ridge = (x, z) => { const s = (x - from.x) * u.x + (z - from.z) * u.z; return s > 60 && s < 75 ? from.y - 12 : surface(x, z); };
  w.view = w.watch(ridge); strikeWith(w); let held = 1 / 60, stop = null, sighted = 0;
  while (w.frame()) {
    held += 1 / 60; const eye = w.camera.position; if (held < 1.2) continue; stop ||= eye.clone(); assert(eye.distanceTo(stop) < .05, `still moving at ${held.toFixed(2)} s`);
    let clear = true; for (let k = .05; k < .95; k += .05) { const p = eye.clone().lerp(w.hind.position, k); clear &&= p.y > ridge(p.x, p.z); } sighted += clear;
  }
  assert(sighted > 150, `${sighted} frames with the sight clear`);
  return { sighted, above: +(stop.y - from.y).toFixed(1) };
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
  const w = world(), b = bombAt(w, w.pad, V3(900, 0, 0)); b.position.y = surface(b.position.x + 60, b.position.z) + 145; b.age = 3; // its motor out
  strikeWith(w); assert(w.on, 'the view is kept');
  const at = b.position.clone(), eye = w.camera.position.clone(); let seconds = 1 / 60;
  while (w.frame()) { seconds += 1 / 60; assert(w.camera.position.distanceTo(eye) < 25, 'it stops short of it'); assert(offCentre(w, at) < .3); }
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
      assert(step < .05, `${name}: the view moved ${step} m in a frame`);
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

check('a weapon released in the first frame of a new sortie is followed, though the last hold ended with the key down', () => {
  const w = world(); missileAt(w, w.mig); strikeWith(w); while (w.frame()); assert(w.view.over, 'the hold ran out');
  w.view.reset(); missileAt(w, w.bear); assert(w.frame(), 'the new weapon is followed');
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

check('a cap that offers a weapon in the air does nothing until the finger says which: held follows it, let go at once does the press', () => {
  const w = world(), cap = new cameras.WeaponCap(), m = missileAt(w, w.mig, { back: 900 });
  assert.equal(typeof cap.wait, 'function', 'a cap can wait before its press does anything');
  const frame = () => { w.held = !!cap.update(1 / 60); w.weapon = cap.weapon; return w.frame(); };
  let taps = 0; const tap = () => taps++;
  cap.wait(m, 'seeker', tap); assert(!frame(), 'not at once');
  cap.lift('seeker', true)?.(); assert.equal(taps, 1, 'a tap does the press'); assert(!frame());
  cap.wait(m, 'seeker', tap); for (let i = 0; i < 20; i++) frame();
  assert(w.on, 'held, it follows the weapon in the air'); cap.lift('seeker', true)?.(); assert.equal(taps, 1, 'and nothing is pressed'); assert(!frame());
  cap.wait(m, 'seeker', tap); cap.lift('seeker', false)?.(); assert.equal(taps, 1, 'a finger the system takes back presses nothing');
  cap.wait(m, 'seeker', tap); cap.lift('bomb', true)?.(); assert.equal(taps, 1, 'and another cap does not press it');
  cap.start?.('seeker'); cap.press(m); assert.equal(cap.lift('seeker', true), null, 'a press that released a weapon has nothing left to do');
  // Frames that come late while a finger is down count for more than the finger was there: the finger's own time decides.
  cap.wait(m, 'seeker', tap); cap.update(.1); cap.update(.1); cap.lift('seeker', true, .06)?.(); assert.equal(taps, 2, 'a tap is a tap when the page is late with it');
  cap.wait(m, 'seeker', tap); cap.update(1 / 60); cap.lift('seeker', true, .5)?.(); assert.equal(taps, 2, 'and a long press is not one, however few frames were drawn');
});

check('an offering cap gives a tap longer than a release takes the view, and the view is not taken while it could still be a tap', () => {
  const w = world(), cap = new cameras.WeaponCap(), m = missileAt(w, w.mig, { back: 900 });
  const frames = (n) => { for (let i = 0; i < n; i++) { w.held = !!cap.update(1 / 60); w.weapon = cap.weapon; w.frame(); } };
  let taps = 0; const tap = () => taps++;
  cap.wait(m, 'seeker', tap); frames(15); assert(!w.on, 'at a quarter of a second it has not taken the view');
  cap.lift('seeker', true, .26)?.(); assert.equal(taps, 1, 'and lifted then, it presses'); frames(1); assert(!w.on);
  cap.wait(m, 'seeker', tap); frames(20); assert(w.on, 'at a third of a second it has');
  cap.lift('seeker', true, .33)?.(); assert.equal(taps, 1, 'and lifting presses nothing'); frames(1);
});

check('a second cap does not press for a finger still on the first: each is judged when its own finger leaves', () => {
  const w = world(), cap = new cameras.WeaponCap(), m = missileAt(w, w.mig, { back: 900 });
  assert.equal(typeof cap.start, 'function', 'a cap says when a finger lands on it');
  let bombs = 0, missiles = 0;
  const offered = (name) => { cap.start(name); cap.wait(m, name, () => (name === 'bomb' ? bombs++ : missiles++)); };
  const off = (name, held) => cap.lift(name, true, held)?.();
  // Held well past a tap, and the other cap tapped.
  offered('bomb'); for (let i = 0; i < 60; i++) cap.update(1 / 60); offered('seeker'); off('seeker', .06); off('bomb', 1.2); assert.deepEqual([bombs, missiles], [0, 1]);
  // The other cap lands early, and the first finger then stays.
  offered('bomb'); offered('seeker'); off('seeker', .06); off('bomb', 1); assert.deepEqual([bombs, missiles], [0, 2]);
  // Two quick taps that overlap are both taps.
  offered('bomb'); offered('seeker'); off('bomb', .12); off('seeker', .08); assert.deepEqual([bombs, missiles], [1, 3]);
  // A press that releases, landing over a quick tap, leaves it owed.
  offered('bomb'); cap.start('seeker'); cap.press(m); off('bomb', .1); off('seeker', .05); assert.deepEqual([bombs, missiles], [2, 3]);
  // Leaving the page drops everything.
  offered('bomb'); cap.release(); off('bomb', .05); assert.equal(bombs, 2);
});

check('buildings: the view stays above the roofs it passes and sees over what stands in the way', () => {
  const block = new THREE.BoxGeometry(40, 60, 40); block.translate(0, 30, 0); block.computeBoundingBox();
  const library = { manifest: { assets: { settlement_0_0: 1, mobile_settlement_0_0: 1, tree: 1 } }, bounds: () => block.boundingBox, parts: () => [{ geometry: block }] };
  const roofs = new Rooftops(library);
  assert(roofs.blocks.length === 1 && roofs.height(0, 0) === 60 && roofs.height(15, -15) === 60 && roofs.height(90, 0) === -Infinity);
  const w = world(), at = w.pad.position;
  // A tower between the view and the vehicle, on the side the bomb comes from.
  const tower = (x, z) => Math.abs(x - at.x + 24) < 6 && Math.abs(z - at.z) < 40 ? at.y + 14 : surface(x, z);
  w.view = w.watch(tower); bombAt(w, w.pad); strikeWith(w);
  let held = 0, sighted = 0;
  while (w.frame()) {
    held += 1 / 60;
    const eye = w.camera.position; assert(eye.y > tower(eye.x, eye.z) + 1.9, 'above the roof');
    if (w.view.hold.time < 1.2) continue;
    for (let k = .05; k < .75; k += .05) { const p = eye.clone().lerp(at, k); assert(p.y > tower(p.x, p.z), `sight at ${k}`); }
    sighted++;
  }
  assert(held > 3.9 && sighted > 160, `held ${held} s, ${sighted} frames with the sight tested`);
  return { held: +held.toFixed(2), sighted };
});

if (failures.length) throw new Error(`${failures.length} hit camera checks failed: ${failures.join('; ')}`);
console.log('ALL HIT CAMERA CHECKS PASS');
