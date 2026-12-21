// One sortie, any frame rate. Run: node tools/test_sim.mjs (chained from test_flight.mjs).
// The fixed-step clock (src/sim.js) flies the same script at 30, 60, 120 and 144 frames a second and
// on an uneven clock, and every outcome must be the same: where the aircraft is, how many rounds went,
// what was hit, when it died, where the bomb fell. Then the parts that run on the frame's own time (the
// camera, the sprites, the drawn position) are held to the 120 frame answer within a stated tolerance.
import assert from 'node:assert/strict';
import * as THREE from '../vendor/three.module.js';
import { Flight } from '../physics.js';
import { Instructor } from '../control.js';
import { Effects } from '../src/effects.js';
import { Engagement } from '../src/engagement.js';
import { ChaseCamera } from '../src/camera.js';
import { Sim, STEP } from '../src/sim.js';
import { Touch, upFromOrientation, calibrate } from '../src/touch.js';

const V3 = (...v) => new THREE.Vector3(...v);
const pass = (name, data = {}) => console.log('PASS', name, JSON.stringify(data));
const r2 = (v) => +v.toFixed(2);
// Each clock returns the time of frame i. The uneven one is a 60 Hz screen that stutters.
const CLOCKS = {
  30: () => 1 / 30, 60: () => 1 / 60, 120: () => 1 / 120, 144: () => 1 / 144,
  uneven: (i) => i % 7 === 3 ? 0.045 : i % 3 ? 0.0155 : 0.0184,
};

function world(airframe) {
  const scene = new THREE.Scene(), library = { has: () => true, asset: () => new THREE.Group() };
  const effects = new Effects(library, scene, new THREE.PlaneGeometry(1, 1), null);
  const flight = new Flight(); flight.airframe = airframe; flight.reset();
  const store = () => flight.position.clone();
  const aircraft = { resetMissiles() {}, resetRockets() {}, resetStores() {}, releaseMissile: store, releaseRocket: store, releaseStore: store };
  const engagement = new Engagement(library, scene, effects, aircraft, null);
  flight.gear = false; flight.gearPosition = 0; flight.onGround = flight.grounded = false; flight.airborneTime = 30;
  flight.throttle = flight.spool = 0.8;
  return { flight, effects, engagement, aircraft, instructor: new Instructor(), scene };
}

// A strafing dive on the first range pad, a store let go on the way, then a pull-out and a climbing
// turn. Decisions are taken on the simulation's own step count, as a hand on a key would be.
function sortie(airframe, clock) {
  const w = world(airframe), { flight, effects, engagement } = w;
  const pad = effects.targets[0], hit = pad.position.clone().add(V3(0, 1, 0));
  flight.position.copy(hit).add(airframe === 'wyvern' ? V3(0, 220, 860) : V3(0, 420, 1500));
  const down = hit.clone().sub(flight.position).normalize();
  flight.velocity.copy(down).multiplyScalar(airframe === 'wyvern' ? 130 : 190);
  flight.attitude.setFromUnitVectors(V3(0, 0, -1), down);
  const sim = new Sim(), aim = { active: true, direction: down.clone() };
  const log = { fired: 0, killedAt: null, impactAt: null };
  let step = 0, t = 0, dropped = false;
  const fire = effects.fireGun.bind(effects);
  effects.fireGun = (f) => { const n = f.rounds; const ok = fire(f); log.fired += n - f.rounds; return ok; };
  for (let i = 0; t < 14 - 1e-9; i++) {
    const dt = clock(i); t += dt;
    sim.advance(dt, { ...w, aim,
      steer: () => {
        step++;
        const time = step * STEP;
        aim.direction = time < 4 ? hit.clone().sub(flight.position).normalize() : V3(0.5, 0.35, -0.8).normalize();
        if (time >= 5 && !dropped) { dropped = true; if (airframe === 'wyvern') engagement.launchRocket(flight); else effects.dropBomb(flight, w.aircraft); }
        if (pad.destroyed && log.killedAt === null) log.killedAt = step;
        if (dropped && log.impactAt === null && !effects.bombs.length && !engagement.missiles.length) log.impactAt = step;
      },
      commands: () => ({ throttle: 0 }), firing: () => step * STEP < 4 && step * STEP > 0.5 });
    effects.draw(dt, flight, null, (1 - sim.blend) * STEP);
    sim.present(flight, engagement.airTargets, engagement.missiles, effects.bombs); sim.restore(flight);
    if (step >= 13 * 120) break;
  }
  // Compared at one step, whatever frame it fell in.
  return { step, log, hp: effects.targets.map((x) => x.hp), rounds: flight.rounds, load: flight.load, position: flight.position.clone(), sim, w };
}

for (const airframe of ['typhoon', 'wyvern']) {
  // Every clock stops on the frame that contains step 1,560, so run each to the same step.
  const at = (clock) => {
    const run = sortie(airframe, clock);
    return run;
  };
  const reference = at(CLOCKS[120]);
  assert(reference.log.fired > 0 && reference.log.killedAt, `${airframe}: the strafe kills the pad: ${JSON.stringify(reference.log)}`);
  assert(reference.log.impactAt, `${airframe}: the store lands`);
  const report = {};
  for (const [name, clock] of Object.entries(CLOCKS)) {
    const run = at(clock);
    assert.deepEqual(run.log, reference.log, `${airframe} at ${name}: rounds, kill and impact on the same step`);
    assert.deepEqual(run.hp, reference.hp, `${airframe} at ${name}: the same damage`);
    assert.equal(run.rounds, reference.rounds, `${airframe} at ${name}: the same rounds left`);
    // A frame of several steps may end a few steps later: allow the distance flown in them, no more.
    const extra = (run.step - reference.step) * STEP * run.w.flight.velocity.length();
    const gap = run.position.distanceTo(reference.position);
    assert(Math.abs(gap - extra) < 0.05 + extra * 0.02, `${airframe} at ${name}: ${gap} m from the reference, ${extra} flown`);
    report[name] = { fired: run.log.fired, killedAt: r2(run.log.killedAt * STEP), impactAt: r2(run.log.impactAt * STEP), hp: run.hp[0] };
  }
  pass(`${airframe}: the same sortie at 30, 60, 120, 144 and an uneven clock`, report);
}

// --- What is drawn moves evenly ----------------------------------------------------------------
{
  const spread = (blended, hz) => {
    const w = world('typhoon'); w.flight.position.set(-3000, 1500, 3000); w.flight.velocity.set(0, 0, -200);
    const sim = new Sim(), aim = { active: true, direction: V3(0, 0, -1) }, moves = [];
    let last = null;
    for (let i = 0; i < 300; i++) {
      // A real screen's timestamps are a fraction of a millisecond early or late.
      const dt = 1 / hz + (i % 2 ? 1 : -1) * 0.0001;
      sim.advance(dt, { ...w, aim, commands: () => ({}), firing: () => false });
      if (blended) sim.present(w.flight, w.engagement.airTargets);
      if (last && i > 30) moves.push(last.distanceTo(w.flight.position) / (dt * w.flight.velocity.length()));
      last = w.flight.position.clone();
      sim.restore(w.flight);
    }
    return Math.max(...moves) - Math.min(...moves);
  };
  const report = {};
  for (const hz of [30, 60, 90, 144]) {
    const stepped = spread(false, hz), blended = spread(true, hz);
    assert(blended < 0.01, `at ${hz} Hz the drawn aircraft moves evenly: ${blended}`);
    report[hz] = { stepped: r2(stepped), blended: +blended.toFixed(4) };
  }
  assert(report[144].stepped > 0.9, 'drawing whole steps at 144 Hz stands still on some frames, so the check can fail');
  pass('the drawn aircraft covers the ground evenly at 30, 60, 90 and 144 Hz', report);
}
{
  // restore() gives the simulation its own positions back, and a placed aircraft is drawn where it is.
  const w = world('typhoon'), sim = new Sim(), aim = { active: true, direction: V3(0, 0, -1) };
  w.flight.position.set(-3000, 1500, 3000); w.flight.velocity.set(0, 0, -200);
  sim.present(w.flight); sim.restore(w.flight);
  assert.deepEqual(w.flight.position.toArray(), [-3000, 1500, 3000], 'nothing to blend before the first step');
  sim.advance(0.0125, { ...w, aim, commands: () => ({}), firing: () => false });
  const target = w.engagement.airTargets[0], flightAt = w.flight.position.clone(), targetAt = target.position.clone();
  sim.present(w.flight, w.engagement.airTargets);
  assert(w.flight.position.distanceTo(flightAt) > 0.1 && target.position.distanceTo(targetAt) > 0.1, 'the drawn pose lies between the steps');
  sim.restore(w.flight);
  assert(w.flight.position.equals(flightAt) && target.position.equals(targetAt), 'and the simulation gets its own back');
  w.flight.position.set(500, 900, 500);
  sim.present(w.flight);
  assert.deepEqual(w.flight.position.toArray(), [500, 900, 500], 'an aircraft that was placed is not smeared from where it was');
  sim.restore(w.flight);
  pass('the drawn pose is put back, and a placed aircraft is drawn in place', {});
}

// --- The camera swings the same -----------------------------------------------------------------
{
  // A hard roll and pull, watched by the chase camera: its place relative to the aircraft at the same
  // moments, against a 480 frame reference.
  const watch = (hz) => {
    const camera = new ChaseCamera(16 / 9), f = new Flight(), out = [];
    f.position.set(0, 2000, 0); f.velocity.set(0, 0, -220);
    camera.update(1 / 60, f, null, true, true);
    for (let i = 1; i <= hz * 3; i++) {
      const t = i / hz;
      f.position.set(0, 2000, -220 * t);
      f.attitude.setFromEuler(new THREE.Euler(0.3 * Math.sin(t * 2), 0, -1.2 * Math.sin(t * 1.5)));
      f.load = 1 + 4 * Math.max(0, Math.sin(t * 2));
      camera.update(1 / hz, f, null, true);
      if (i % (hz / 15) === 0) out.push(camera.camera.position.clone().sub(f.position));
    }
    return out;
  };
  const reference = watch(480), report = {};
  for (const hz of [30, 60, 120]) {
    report[hz] = r2(Math.max(...watch(hz).map((p, i) => p.distanceTo(reference[i]))));
  }
  assert(report[30] < 0.8 && report[60] < 0.4, `the chase camera at 30 and 60 frames follows the same path: ${JSON.stringify(report)}`);
  // One 60 ms frame must settle towards the aircraft, not lag behind by a clamped step.
  const settle = (dt) => { const c = new ChaseCamera(1), f = new Flight(); f.position.set(0, 2000, 0); f.velocity.set(0, 0, -220); c.update(dt, f, null, true, true); const home = c.localOffset.clone(); c.localOffset.y += 5; for (let t = 0; t < 0.6 - 1e-9; t += dt) c.update(dt, f, null, true); return c.localOffset.distanceTo(home); };
  assert(Math.abs(settle(0.06) - settle(1 / 120)) < 0.05, `0.6 s of settling: ${settle(0.06)} m left at 17 frames, ${settle(1 / 120)} at 120`);
  pass('the chase camera follows the same path at 30, 60 and 120 frames', { worstMetres: report, settleAt17: r2(settle(0.06)), settleAt120: r2(settle(1 / 120)) });
}

// --- The phone's tilt steers the same --------------------------------------------------------------
{
  const fly = (hz) => {
    const w = world('typhoon'), sim = new Sim();
    w.flight.position.set(-3000, 1500, 3000); w.flight.velocity.set(0, 0, -160);
    // The layer's own steering, on a stand-in that skips the page.
    const layer = Object.assign(Object.create(Touch.prototype), { active: true, sensors: true, throttle: 0.7, roll: 0, pitch: 0,
      frame: calibrate(upFromOrientation(0, -50), 90), sample: upFromOrientation(25, -50),
      input: { worldAim: null, pendingMouse: new THREE.Vector2() } });
    const aim = { active: true, direction: V3(0, 0, -1) };
    for (let i = 0; i < hz * 6; i++) sim.advance(1 / hz, { ...w, aim,
      steer: (dt) => { layer.steer(dt, w.flight); aim.direction = layer.input.worldAim; }, commands: () => ({}), firing: () => false });
    return w.flight;
  };
  const reference = fly(120);
  const turned = Math.abs(Math.atan2(reference.velocity.x, -reference.velocity.z));
  assert(turned > 0.3, `the tilt turns the aircraft (${turned} rad)`);
  const report = { turnedDegrees: r2(turned * 180 / Math.PI) };
  for (const hz of [30, 60]) { const gap = fly(hz).position.distanceTo(reference.position); assert(gap < 0.01, `at ${hz}: ${gap} m apart after six seconds`); report[hz] = gap; }
  pass('a held tilt flies the same turn at 30, 60 and 120 frames', report);
}

// --- Sprites and the gun's flash --------------------------------------------------------------------
{
  const drift = (hz) => {
    const { effects, flight } = world('typhoon');
    effects.spray.spawn({ position: V3(0, 500, 0), velocity: V3(30, 5, 0), size: 1, alpha: 1, life: 4 });
    effects.smoke.spawn({ position: V3(0, 500, 0), velocity: V3(20, 15, 0), size: 5, alpha: 1, life: 9 });
    for (let i = 0; i < hz * 2; i++) effects.draw(1 / hz, flight, null);
    return [effects.spray.live[0].position.clone(), effects.smoke.live[0].position.clone()];
  };
  const [spray, smoke] = drift(120), at30 = drift(30);
  const gaps = [spray.distanceTo(at30[0]), smoke.distanceTo(at30[1])];
  assert(gaps[0] < 0.01 && gaps[1] < 0.5, `spray and smoke end in the same place: ${gaps}`);
  // The muzzle flash lights the same share of the time however long a frame is.
  const lit = (hz) => {
    const w = world('typhoon'), sim = new Sim(), aim = { active: true, direction: V3(0, 0, -1) };
    w.flight.position.set(-3000, 1500, 3000); w.flight.velocity.set(0, 0, -200);
    let frames = 0; const n = hz * 4;
    for (let i = 0; i < n; i++) { sim.advance(1 / hz, { ...w, aim, commands: () => ({}), firing: () => true }); if (w.effects.hitFlash > 0) frames++; }
    return frames / n;
  };
  const share = Object.fromEntries([30, 60, 120].map((hz) => [hz, r2(lit(hz))]));
  assert(Math.max(...Object.values(share)) - Math.min(...Object.values(share)) < 0.12 && share[30] > 0.2, `the gun flash shows at every rate: ${JSON.stringify(share)}`);
  pass('spray, smoke and the gun flash look the same at 30 and 120 frames', { sprayMetres: r2(gaps[0]), smokeMetres: r2(gaps[1]), flashShare: share });
}
