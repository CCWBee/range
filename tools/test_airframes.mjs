// The airframe table (src/airframes.js) and what reads it. Run: node tools/test_airframes.mjs
// (chained from test_flight.mjs). Two kinds of check. The Typhoon's pinned figures were measured on
// the code from before the table existed (commit 533a470, where physics.js compared
// `airframe === 'wyvern'`), by flying it through the public Flight API, so they show that no change
// since has touched it. The Wyvern has its own figures now: tools/test_wyvern.mjs checks those
// against the published aircraft. The rest call the table's own functions and assert what they return.
import assert from 'node:assert/strict';
import * as THREE from '../vendor/three.module.js';
import { Flight, MASS_FULL } from '../physics.js';
import { AIRPORT } from '../src/airport.js';
import { Effects } from '../src/effects.js';
import { Engagement } from '../src/engagement.js';
import { SPECS, DEFAULT_AIRFRAME, specOf, massWith } from '../src/airframes.js';

const dt = 1 / 120;
const pass = (name, data) => console.log('PASS', name, JSON.stringify(data));
const r4 = (v) => +v.toFixed(4), r5 = (v) => +v.toFixed(5);

const made = (airframe) => { const f = new Flight(); if (airframe) { f.airframe = airframe; f.reset(); } return f; };

// A full-power take-off run, then pull, and a 20 s climb with the bombs gone: between them the
// engine, reheat, mass, drag, thrust and airbrake paths of the flight model.
function fly(airframe) {
  const f = made(airframe);
  const start = { bombs: f.bombs, rounds: f.rounds, mass: f.mass, stall: f.stallSpeed };
  f.setThrottle(5); const maxThrottle = f.throttle; f.setThrottle(-1); const minThrottle = f.throttle;
  f.reset();
  for (let i = 0; i < 12 * 120; i++) f.step(dt, { throttle: 1, pitch: i > 8 * 120 ? 0.5 : 0 });
  const run = { x: r4(f.position.x), y: r4(f.position.y), z: r4(f.position.z), v: r4(f.velocity.length()), mass: f.mass, spool: r5(f.spool), reheat: r5(f.reheat), throttle: r5(f.throttle) };
  const g = made(airframe);
  g.position.set(AIRPORT.spawn[0], 1500, -500); g.velocity.set(0, 0, -230);
  g.attitude.setFromEuler(new THREE.Euler(0.04, 0, 0, 'YXZ')); g.gear = false; g.gearPosition = 0; g.bombs = 0;
  g.onGround = g.grounded = false; g.throttle = g.spool = 1.1;
  for (let i = 0; i < 20 * 120; i++) g.step(dt, { throttle: 0, pitch: 0.1, roll: i > 600 ? 0.3 : 0, airbrake: i > 1500 });
  const climb = { x: r4(g.position.x), y: r4(g.position.y), z: r4(g.position.z), v: r4(g.velocity.length()), mass: g.mass, mach: r5(g.mach), reheat: r5(g.reheat), alpha: r5(g.alpha) };
  return { start, maxThrottle, minThrottle, run, climb };
}

// `run` was measured again when the nose wheel moved back under the drawn one: 0.45 m higher and 0.8 m shorter after the
// same time. Everything else is as it was.
const PINNED = {
  typhoon: {
    start: { bombs: 4, rounds: 150, mass: 15200, stall: 64.58264757151831 }, maxThrottle: 1.12, minThrottle: 0,
    run: { x: 11.3, y: 18.4176, z: -838.5728, v: 79.3169, mass: 15200, spool: 1.11783, reheat: 0.97119, throttle: 1.12 },
    climb: { x: 391.2565, y: 1634.7124, z: -6304.1002, v: 297.147, mass: 14200, mach: 0.89056, reheat: 0.83333, alpha: -0.00735 },
  },
};

assert.deepEqual(fly('typhoon'), PINNED.typhoon, 'the Typhoon flies the figures measured before the table');
pass('typhoon flight figures match the pre-table model', PINNED.typhoon.climb);
assert.deepEqual(fly(undefined), PINNED.typhoon, 'a Flight with no airframe set flies as the Typhoon');
pass('a Flight with no airframe set flies as the Typhoon', {});

// The table itself.
assert.deepEqual(Object.keys(SPECS), ['typhoon', 'wyvern']);
assert.equal(DEFAULT_AIRFRAME, 'typhoon');
assert.equal(specOf('typhoon'), SPECS.typhoon);
assert.equal(specOf('wyvern'), SPECS.wyvern);
assert.equal(specOf('mosquito'), SPECS.typhoon, 'a name the table does not know is the Typhoon');
assert.equal(specOf(undefined), SPECS.typhoon);
assert.equal(specOf('constructor'), SPECS.typhoon, 'a name the table merely inherits is not an airframe');
const f = new Flight();
assert.equal(f.spec, SPECS.typhoon);
f.airframe = 'wyvern';
assert.equal(f.spec, SPECS.wyvern, 'flight.spec follows flight.airframe');
pass('flight.spec follows the airframe, and the Typhoon is the default', {});

// The Typhoon's figures, byte for byte.
const T = SPECS.typhoon, W = SPECS.wyvern;
assert.equal(T.throttleMax, 1.12); assert.equal(W.throttleMax, 1);
assert.equal(T.bombs, 4); assert.equal(W.bombs, 1);
assert.equal(T.rounds, 150); assert.equal(W.rounds, 400);
assert.equal(T.cd0, 0.021); assert.equal(W.cd0, 0.0275);
assert.equal(T.gun.period, 0.065); assert.equal(W.gun.period, 0.08);
assert.equal(T.gun.speed, 1020); assert.equal(W.gun.speed, 840);
assert.deepEqual(T.gun.muzzles, [0]); assert.deepEqual(W.gun.muzzles, [-2.55, -2, 2, 2.55]);
assert.equal(MASS_FULL, 15200, 'the exported full mass is the Typhoon table entry at four bombs');
for (let b = 0; b <= 4; b++) assert.equal(massWith(T, b), 15200 - 250 * (4 - b), `Typhoon mass with ${b} bombs`);
for (let b = 0; b <= 1; b++) assert.equal(massWith(W, b), 9500 + 850 * b, `Wyvern mass with ${b} bombs`);
pass('masses, stores, rounds and drag are the pre-table figures', { typhoon: massWith(T, 4), wyvern: massWith(W, 1) });

// The thrust functions, against the expressions physics.js carried before the table.
for (const spool of [0, 0.3, 0.9, 1, 1.12]) for (const reheat of [0, 0.5, 1]) for (const speed of [0, 30, 40, 80, 250]) for (const mach of [0, 0.4, 0.9]) {
  const scale = Math.pow(0.8, 0.75);
  assert.equal(T.thrust(spool, reheat, speed, mach, scale),
    120000 * (0.04 + 0.96 * Math.min(spool, 1)) * scale * (1 + 0.25 * mach) + 60000 * reheat * scale * (1 + 0.4 * mach));
  assert.equal(W.thrust(spool, reheat, speed, mach, scale), W.thrust(spool, 0, speed, 0, scale), 'no reheat and no ram effect on the propeller');
}
pass("the Typhoon's thrust matches the pre-table expression over a grid", {});

// Every entry has every field, so a third airframe cannot be added half-described.
const SHAPE = ['throttleMax', 'reheat', 'propeller', 'bombs', 'rounds', 'mass', 'cd0', 'aero', 'inertia', 'limits', 'gear', 'tips', 'thrust', 'gun', 'store', 'designator', 'rockets', 'separateModel', 'keepInPicture', 'skins', 'gearSpeed', 'help', 'text'];
for (const [name, spec] of Object.entries(SPECS)) {
  for (const key of SHAPE) assert(key in spec, `${name} lacks ${key}`);
  assert.deepEqual(Object.keys(spec).sort(), [...SHAPE].sort(), `${name} carries only the documented fields`);
  assert.deepEqual(Object.keys(spec.aero).sort(), Object.keys(T.aero).sort(), `${name} has every coefficient`);
  assert(Object.values(spec.aero).every(Number.isFinite), `${name}'s coefficients are numbers`);
  assert.equal(spec.gear.legs.length, 3); assert(spec.tips.length >= 3, `${name}'s nose and wingtips can strike`);
  assert(Math.abs(spec.gear.legs.reduce((s, l) => s + l.share, 0) - 1) < 1e-9, `${name}'s legs share the whole weight`);
  assert(spec.gun.muzzles.length > 0 && spec.gun.period > 0 && spec.gun.speed > 0, `${name}'s gun`);
  assert.equal(typeof spec.thrust(1, 0, 100, 0.3, 1), 'number');
  for (const key of ['gun', 'bomb', 'missile']) assert.equal(typeof spec.help[key], 'string', `${name} help.${key}`);
  assert(spec.help.seeker === null || typeof spec.help.seeker === 'string', `${name} help.seeker`);
  // Above 1.3 times the clean-weight stalling speed with the wheels down.
  const stall = Math.sqrt(2 * massWith(spec, spec.bombs) * 9.81 / (1.225 * spec.aero.area * (spec.aero.clMax + spec.aero.flapLift)));
  assert(spec.gearSpeed > 1.3 * stall * 3.6, `${name}'s gear speed leaves a margin over the stall`);
  assert(spec.designator || typeof spec.text.noDesignator === 'string', `${name} says why it has no designator`);
  assert(!spec.store.torpedo || typeof spec.store.away === 'string', `${name}'s torpedo has a release notice`);
}
pass('every airframe carries every field', { airframes: Object.keys(SPECS) });

// What the renderer modules do with the table: the real Effects and Engagement, a stub library
// and aircraft, one Flight per airframe.
{
  const library = { has: () => true, asset: () => new THREE.Group() }, scene = new THREE.Scene();
  const fx = new Effects(library, scene, new THREE.PlaneGeometry(1, 1), null);
  const released = [];
  const aircraft = { resetMissiles() {}, resetRockets() {}, resetStores() {}, releaseRocket: () => new THREE.Vector3(), releaseStore(i) { released.push(i); return new THREE.Vector3(); } };
  const engagement = new Engagement(library, scene, fx, aircraft, null);
  fx.engagement = engagement;
  const inAir = (name) => { const f = made(name); f.onGround = f.grounded = false; f.crashed = false; f.position.set(0, 800, 0); f.velocity.set(0, 0, -150); return f; };

  // Guns: the barrels, the rounds spent and the muzzle speed come from the table.
  for (const name of ['typhoon', 'wyvern']) {
    const f = inAir(name), gun = SPECS[name].gun, before = f.rounds;
    fx.shots.length = 0;
    assert(fx.fireGun(f));
    assert.equal(fx.shots.length, gun.muzzles.length, `${name} fires one shot a barrel`);
    assert.equal(f.rounds, before - gun.muzzles.length);
    for (const shot of fx.shots) assert(Math.abs(shot.velocity.clone().sub(f.velocity).length() - gun.speed) < 1e-6, `${name} muzzle speed`);
  }
  pass('fireGun reads the gun from the table', {});

  // Stores: the release index counts up from the airframe's own capacity, and the notice is its own.
  const t = inAir('typhoon');
  released.length = 0;
  assert(fx.dropBomb(t, aircraft));
  assert.equal(released[0], 0); assert.equal(t.bombs, 3);
  assert.equal(engagement.notice, 'PAVEWAY AWAY · PRESS L FOR THE LASER · HOLD U TO FOLLOW');
  // L is asked for only while the laser is off; the follow tip is for the first drop of a flight.
  engagement.laser.active = true; fx.dropBomb(t, aircraft);
  assert.equal(engagement.notice, 'PAVEWAY AWAY');
  engagement.laser.active = false; engagement.touch = true; fx.dropBomb(t, aircraft);
  assert.equal(engagement.notice, 'PAVEWAY AWAY', 'the phone has no L');
  engagement.touch = false; fx.reset(); fx.dropBomb(inAir('typhoon'), aircraft);
  assert.match(engagement.notice, /HOLD U TO FOLLOW$/, 'a new flight is told again');
  t.bombs = 3;
  assert.equal(fx.lastMunition.guided, true);
  // Where the weapon's own control says to hold it, the line says only what was released.
  engagement.watchSaid = true; fx.reset(); fx.dropBomb(inAir('typhoon'), aircraft);
  assert.equal(engagement.notice, 'PAVEWAY AWAY · PRESS L FOR THE LASER', 'the second half is gone');
  engagement.touch = true; fx.reset(); fx.dropBomb(inAir('typhoon'), aircraft);
  assert.equal(engagement.notice, 'PAVEWAY AWAY');
  engagement.touch = false; engagement.watchSaid = false; fx.reset();
  const w = inAir('wyvern');
  released.length = 0;
  assert(fx.dropBomb(w, aircraft));
  assert.equal(released[0], 0); assert.equal(w.bombs, 0);
  assert.equal(engagement.notice, 'TORPEDO AWAY');
  assert.equal(fx.lastMunition.torpedo, true); assert.equal(fx.lastMunition.guided, false);
  pass('dropBomb takes the store, its index and its notice from the table', {});

  // Reload: the capacity comes from the table, and the counts are all that say so.
  for (const name of ['typhoon', 'wyvern']) {
    const f = inAir(name); f.bombs = 0; f.rounds = SPECS[name].rounds; fx.reload = { bombs: 0, rounds: 0 };
    engagement.message('');
    fx.update(26, f, null, 0);
    assert.equal(f.bombs, SPECS[name].bombs); assert.equal(engagement.notice, '');
    f.rounds = 0; fx.update(13, f, null, 0);
    assert.equal(f.rounds, SPECS[name].rounds); assert.equal(engagement.notice, '');
  }
  pass("reload refills the airframe's own capacity without a notice", {});

  // The designator: only the Typhoon has one.
  { const f = inAir('wyvern'); engagement.laser.active = true; engagement.designate(f, null);
    assert.equal(engagement.laser.active, false); assert.equal(engagement.notice, SPECS.wyvern.text.noDesignator); }
  { const f = inAir('typhoon'); engagement.laser.active = true; engagement.designate(f, null);
    assert.equal(engagement.laser.active, false, 'L again switches it off'); }
  // The missile key: a rocket on the Wyvern, the heat-seeking missile on the Typhoon.
  { const f = inAir('wyvern'); engagement.rocketsRemaining = 16; assert(engagement.launch(f)); assert.equal(engagement.rocketsRemaining, 15); }
  { const f = inAir('typhoon'); engagement.rocketsRemaining = 16; assert(!engagement.launch(f)); assert.equal(engagement.rocketsRemaining, 16, 'no rocket on the Typhoon'); }
  pass("designate and launch follow the airframe's designator and rockets", {});
}
