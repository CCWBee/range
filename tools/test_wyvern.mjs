// The Wyvern flies on its own figures and stands on its own wheels. Run: node tools/test_wyvern.mjs
// (chained from test_flight.mjs). The published figures are for the S.4: 355 sq ft, 44 ft, 383 mph
// (616 km/h) at sea level and 380 mph at 10,000 ft. The stalls are assumed, near 115 kt clean and 105 kt with the
// flaps and wheels down at 21,200 lb. The rest flies it through the instructor as a player does, and
// stands the real packed model on the runway.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from '../vendor/three.module.js';
import { Flight } from '../physics.js';
import { Instructor, aimFromAngles } from '../control.js';
import { AIRPORT } from '../src/airport.js';
import { SPECS } from '../src/airframes.js';
import { Library, buildMaterials, buildGeometries } from '../src/loader.js';
import { Aircraft } from '../src/aircraft.js';
import { ChaseCamera } from '../src/camera.js';
import { WYVERN_MOUNTS } from '../src/wyvern.js';

const dt = 1 / 120, DEG = 180 / Math.PI, KT = 0.514444;
const V3 = (...v) => new THREE.Vector3(...v), clamp = THREE.MathUtils.clamp;
const pass = (name, data = {}) => console.log('PASS', name, JSON.stringify(data));
const r1 = (v) => +v.toFixed(1), r2 = (v) => +v.toFixed(2);
const pitch = (f) => Math.asin(f.basis().forward.y) * DEG;
const bank = (f) => { const b = f.basis(); return Math.atan2(-b.right.y, b.up.y) * DEG; };
const made = () => { const f = new Flight(); f.airframe = 'wyvern'; f.reset(); return f; };
function airborne({ y = 1500, V = 120, gear = 0, bombs = 0, throttle = 0.7, x = 0, z = 0 } = {}) {
  const f = made();
  f.position.set(x, y, z); f.velocity.set(0, 0, -V); f.attitude.identity();
  f.gear = !!gear; f.gearPosition = gear; f.bombs = bombs; f.throttle = f.spool = throttle;
  f.onGround = f.grounded = f.stopped = false; f.airborneTime = 30;
  f.legs.forEach((l) => { l.contact = false; l.compression = 0; l.load = 0; });
  return f;
}
const ahead = V3(0, 0, -1);

// --- Parked -------------------------------------------------------------------------------
{
  const f = made();
  assert.equal(f.mass, 10350, 'it starts at its own mass, not the Typhoon\'s');
  const from = f.position.clone(), nose = pitch(f);
  for (let i = 0; i < 30 * 120; i++) f.step(dt, { brake: true });
  assert(!f.crashed && f.grounded && f.stopped, `parked: ${f.crashReason}`);
  assert(f.position.distanceTo(from) < 0.02, `it does not drop, jump or creep: ${f.position.distanceTo(from)}`);
  assert(pitch(f) > 7 && pitch(f) < 11 && Math.abs(pitch(f) - nose) < 0.1, `it sits tail down, ${pitch(f)}`);
  assert(f.legs.every((l) => l.contact), 'on all three wheels');
  pass('Wyvern parks on its tail wheel', { pitch: r1(pitch(f)), height: r2(f.position.y), tailShare: r2(f.legs[0].load / (f.mass * 9.81)) });
}

// --- Level top speed ------------------------------------------------------------------------
{
  const speeds = {};
  for (const [name, y] of [['seaLevel', 100], ['tenThousandFeet', 3048]]) {
    const f = airborne({ y, V: 150, throttle: 1 }), ins = new Instructor();
    for (let t = 0; t < 200; t += dt) {
      f.position.x = -9000; f.position.z = 0; // hold it over open sea
      const e = clamp((y - f.position.y) * 0.002 - f.velocity.y * 0.006, -0.2, 0.2);
      f.step(dt, ins.update(dt, f, { direction: V3(0, Math.sin(e), -Math.cos(e)), active: true }, {}));
    }
    speeds[name] = f.velocity.length() * 3.6;
    assert(!f.crashed && Math.abs(f.position.y - y) < 5, `level at ${y}`);
  }
  assert(Math.abs(speeds.seaLevel - 616) < 616 * 0.03, `sea level ${speeds.seaLevel} km/h`);
  assert(Math.abs(speeds.tenThousandFeet - 610) < 610 * 0.03, `10,000 ft ${speeds.tenThousandFeet} km/h`);
  pass('Wyvern top speed is the S.4\'s', { seaLevel: r1(speeds.seaLevel), tenThousandFeet: r1(speeds.tenThousandFeet) });
}

// --- Stall ----------------------------------------------------------------------------------
{
  const at = (gear) => { const f = made(); return f.stallAt(9616, gear) / KT; };
  assert(Math.abs(at(0) - 115) < 2 && Math.abs(at(1) - 105) < 2, `predicted ${at(0)} and ${at(1)} kt`);
  const flown = {};
  for (const gear of [0, 1]) {
    const f = airborne({ V: 90, gear, throttle: 0 }), y0 = f.position.y;
    let stall = null;
    for (let t = 0; t < 80 && stall === null; t += dt) {
      f.step(dt, { pitch: clamp(-0.6 * f.velocity.y - 0.02 * (f.position.y - y0), -1, 1) });
      if (f.velocity.y < -3) stall = f.ias;
    }
    assert(Math.abs(stall - f.stallSpeed) < 5, `flown stall ${stall} against ${f.stallSpeed}`);
    flown[gear ? 'dirtyKt' : 'cleanKt'] = r1(stall / KT);
  }
  pass('Wyvern stalls at the assumed speeds', { predictedClean: r1(at(0)), predictedDirty: r1(at(1)), ...flown });
}

// --- Take-off through the instructor, straight down the runway --------------------------------
{
  const f = made(), ins = new Instructor();
  let off = null, drift = 0, propLow = Infinity;
  for (let t = 0; t < 45 && !f.crashed; t += dt) {
    const Vr = 1.12 * f.stallSpeed;
    f.step(dt, ins.update(dt, f, { direction: aimFromAngles(f, 0, f.ias >= Vr ? 0.12 : 0), active: true }, { throttle: 1 }));
    if (f.onGround) { drift = Math.max(drift, Math.abs(f.position.x - AIRPORT.spawn[0])); propLow = Math.min(propLow, V3(0, -1.98, -4.92).applyQuaternion(f.attitude).y + f.position.y); }
    if (!off && !f.onGround) off = { t: r1(t), kmh: Math.round(f.ias * 3.6), run: Math.round(AIRPORT.spawn[1] - f.position.z) };
  }
  assert(!f.crashed && off && off.run < 1000 && drift < 1 && f.position.y > 60, `take-off ${JSON.stringify({ off, drift, y: f.position.y, why: f.crashReason })}`);
  assert(propLow > 0.2, `the propeller clears the runway by ${propLow} m`);
  pass('Wyvern takes off from its tail wheel', { ...off, propClearance: r2(propLow) });
}

// --- Landings, with and without the torpedo, straight and drifting ----------------------------
{
  const report = [];
  for (const [V, bombs, side] of [[70, 0, 0], [64, 1, 0], [66, 0, 1.5], [66, 1, -1.5]]) {
    const f = airborne({ x: AIRPORT.spawn[0] - side * 20, y: 210, z: 3560, V, gear: 1, bombs, throttle: 0.4 }), ins = new Instructor();
    f.velocity.set(side, -V * Math.sin(3 / DEG), -V * Math.cos(3 / DEG));
    const threshold = V3(AIRPORT.spawn[0], 0, -440);
    let flare = false, down = null, bounces = 0, was = false, worstBank = 0, swing = 0;
    for (let t = 0; t < 120 && !f.crashed && !f.stopped; t += dt) {
      if (f.position.y < 12) flare = true;
      const aim = { active: true, direction: flare ? ahead : threshold.clone().sub(f.position).normalize() };
      f.step(dt, ins.update(dt, f, aim, { throttle: flare ? -1 : f.ias > V + 1 ? -1 : f.ias < V - 1 ? 1 : 0, brake: !!down }));
      if (!down && f.onGround) down = { vy: r2(f.impact), kmh: Math.round(f.ias * 3.6), z: f.position.z };
      if (was && !f.onGround) bounces++;
      was = f.onGround;
      if (down) {
        worstBank = Math.max(worstBank, Math.abs(bank(f)));
        const b = f.basis().forward; swing = Math.max(swing, Math.abs(Math.atan2(b.x, -b.z)) * DEG);
      }
    }
    assert(!f.crashed && f.stopped && f.landed, `landing at ${V} with ${bombs}: ${f.crashReason} ${JSON.stringify(down)}`);
    assert(f.position.z > -1765 && Math.abs(f.position.x - AIRPORT.spawn[0]) < 19, `it stops on the runway: ${f.position.x}, ${f.position.z}`);
    assert(bounces <= 1 && worstBank < 6 && swing < 8, `no bounce, tip or ground loop: ${bounces} ${worstBank} ${swing}`);
    assert(pitch(f) > 7 && f.legs.every((l) => l.contact), 'and ends tail down on three wheels');
    report.push({ approach: V, bombs, sink: down.vy, touchdownKmh: down.kmh, roll: Math.round(down.z - f.position.z), bounces, swing: r1(swing) });
  }
  pass('Wyvern lands and stops on its three wheels', report);
}

// --- Ground handling: nothing tips it over, noses it over or swings it round ----------------------
{
  const report = [];
  for (const V of [5, 20]) {
    const f = made(); f.velocity.set(0, 0, -V);
    let worst = 0;
    for (let t = 0; t < 8 && !f.crashed; t += dt) { f.step(dt, { yaw: 1, throttle: 0.15 }); worst = Math.max(worst, Math.abs(bank(f))); }
    const b = f.basis().forward, turned = Math.atan2(b.x, -b.z) * DEG;
    assert(worst < 10 && f.crashReason !== 'attitude', `taxi turn at ${V}: ${worst} ${f.crashReason}`);
    report.push({ speed: V, bank: r1(worst), heading: r1(turned) });
  }
  { // Right pedal turns it right, though the wheel that steers is at the back.
    const f = made(); f.velocity.set(0, 0, -8);
    for (let t = 0; t < 1.5; t += dt) f.step(dt, { yaw: 1 });
    const b = f.basis().forward; assert(Math.atan2(b.x, -b.z) * DEG > 5, 'right pedal turns right');
  }
  { // Full brakes at speed lift the tail a little at most.
    const f = made(); f.velocity.set(0, 0, -50); f.stopped = false;
    let lowest = 90;
    for (let t = 0; t < 30 && !f.stopped && !f.crashed; t += dt) { f.step(dt, { brake: true }); lowest = Math.min(lowest, pitch(f)); }
    assert(!f.crashed && f.stopped && lowest > 2, `braking: nose down to ${lowest} ${f.crashReason}`);
    report.push({ brakingLowestPitch: r1(lowest) });
  }
  pass('Wyvern taxis, brakes and steers without going over', report);
}

// --- In the air, on the mouse ------------------------------------------------------------------
{
  const report = [];
  for (const [V, gear] of [[80, 1], [110, 0], [150, 0]]) { // a held level turn keeps its height
    const f = airborne({ V, gear, y: 600, throttle: 0.6 }), ins = new Instructor();
    let low = Infinity, high = 0, worst = 0;
    for (let t = 0; t < 60; t += dt) {
      const h = V3(f.velocity.x, 0, f.velocity.z).normalize().applyAxisAngle(V3(0, 1, 0), -8 / DEG);
      f.step(dt, ins.update(dt, f, { direction: h, active: true }, { throttle: f.ias > V + 3 ? -1 : f.ias < V - 3 ? 1 : 0 }));
      low = Math.min(low, f.position.y); high = Math.max(high, f.position.y); worst = Math.max(worst, Math.abs(bank(f)));
    }
    assert(!f.crashed && low > 540 && high < 660 && worst < 60, `level turn at ${V}: ${low} to ${high}, bank ${worst} ${f.crashReason}`);
    report.push({ turn: V, height: [Math.round(low), Math.round(high)], bank: r1(worst) });
  }
  for (const direction of [V3(1, 0, 0), V3(0.05, 0, 1).normalize(), V3(0, 0.6, -0.8)]) { // hard requests
    const f = airborne({ y: 2200, V: 150, throttle: 1 }), ins = new Instructor();
    let g = 0, alpha = 0, error = 180;
    for (let t = 0; t < 40; t += dt) {
      f.step(dt, ins.update(dt, f, { direction, active: true }, {}));
      g = Math.max(g, f.load); alpha = Math.max(alpha, f.alpha); error = Math.min(error, f.velocity.angleTo(direction) * DEG);
    }
    assert(!f.crashed && error < 5, `it catches ${direction.toArray()}: ${error} ${f.crashReason}`);
    assert(g > 2.5 && g < 8.5 && alpha < SPECS.wyvern.aero.alphaStall + 0.02, `${g} g at ${alpha} rad`);
    report.push({ error: r1(error), peakG: r1(g), peakAlpha: r2(alpha) });
  }
  { // Full stick across the speed range breaks nothing and never departs.
    for (const V of [80, 120, 170, 210]) for (const p of [1, -1]) {
      const f = airborne({ y: 3000, V, throttle: 1 });
      for (let t = 0; t < 4; t += dt) f.step(dt, { pitch: p });
      assert(!f.crashed, `full ${p > 0 ? 'pull' : 'push'} at ${V}: ${f.crashReason}`);
    }
  }
  const f = airborne({ V: 120, throttle: 0.8 });
  let roll = 0;
  for (let t = 0; t < 2; t += dt) { f.step(dt, { roll: 1 }); roll = Math.max(roll, -f.omega.z); }
  assert(roll > 1 && roll < 2.2, `it rolls like a big propeller aircraft: ${roll} rad/s`);
  report.push({ rollDegPerSecond: Math.round(roll * DEG) });
  pass('Wyvern answers the mouse without stalling, breaking or losing height', report);
}

// --- A hard turn: the nose does not swing after it, and the picture does not lose the aircraft ------------
{
  const f = airborne({ x: -9000, y: 1200, V: 140, throttle: 1 }), ins = new Instructor(), chase = new ChaseCamera(16 / 9);
  const aim = { active: true, direction: V3(0, 0, -1) };
  let turn = 0, off = 0, low = 0, high = 0;
  for (let i = 0; i < 25 * 120; i++) {
    turn = Math.min(1.6, turn + 100 / DEG * dt); // the mouse goes round at 100 degrees a second
    aim.direction.set(Math.sin(turn), 0, -Math.cos(turn));
    f.step(dt, ins.update(dt, f, aim, {}));
    if (i / 120 > 1.5) { low = Math.min(low, f.beta * DEG); high = Math.max(high, f.beta * DEG); }
    if (i % 2) continue;
    chase.update(1 / 60, f, aim, true, i === 0);
    off = Math.max(off, Math.abs(f.position.clone().project(chase.camera).y));
  }
  assert(high - low < 5, `the nose swings ${r1(low)} to ${r1(high)} degrees off the path after the roll`);
  assert(off < 0.92, `its middle stays in the picture: ${r2(off)} of the way to the edge`);
  pass('Wyvern turns hard without wagging its tail or leaving the picture', { swing: [r1(low), r1(high)], picture: r2(off) });
}
{ // The tilt that does it is the Wyvern's alone: the Typhoon's camera looks along its own view line, however hard the turn.
  const f = new Flight(); f.reset(); f.position.set(-9000, 1200, 0); f.velocity.set(0, 0, -250); f.throttle = f.spool = 1;
  f.gear = false; f.gearPosition = 0; f.onGround = f.grounded = f.stopped = false; f.airborneTime = 30;
  const ins = new Instructor(), chase = new ChaseCamera(16 / 9), aim = { active: true, direction: V3(0, 0, -1) }, looks = V3();
  let turn = 0, tilt = 0;
  for (let i = 0; i < 12 * 120; i++) {
    turn = Math.min(2.8, turn + 200 / DEG * dt);
    aim.direction.set(Math.sin(turn) * .8, .6, -Math.cos(turn) * .8);
    f.step(dt, ins.update(dt, f, aim, {}));
    if (i % 2) continue;
    chase.update(1 / 60, f, aim, true, i === 0);
    tilt = Math.max(tilt, chase.camera.getWorldDirection(looks).angleTo(chase.lookDirection) * DEG);
  }
  assert(tilt < 1e-3, `the Typhoon's view is tilted by ${tilt} degrees`);
  pass('the Typhoon keeps its own view in a hard turn', { tilt: +tilt.toFixed(6) });
}

// --- Held back near the stall: the elevators settle -------------------------------------------------
{
  const swings = [];
  for (const V of [65, 75, 90, 120]) {
    const f = airborne({ x: -9000, V, throttle: 0.6 }), ins = new Instructor(), down = V3(0, -Math.sin(0.5), -Math.cos(0.5));
    f.velocity.copy(down).multiplyScalar(V); f.attitude.setFromUnitVectors(ahead, down);
    let last = 0, from = 0, going = 0, count = 0;
    for (let i = 0; i < 8 * 120; i++) {
      f.step(dt, ins.update(dt, f, { direction: V3(0, 0.35, -0.94), active: true }, { pitch: 1 }));
      const g = Math.sign(f.elevon - last);
      if (g && going && g !== going) { if (i > 240 && Math.abs(last - from) * DEG > 5) count++; from = last; }
      if (g) going = g;
      last = f.elevon;
    }
    swings.push(count);
  }
  assert(swings.every((n) => n <= 1), `the elevators swing by more than five degrees ${swings} times in six seconds`);
  pass('Wyvern holds a hard pull near the stall without slamming its elevators', { swings });
}

// --- The packed model stands on those wheels ----------------------------------------------------
{
  const read = (p) => readFileSync(new URL(p, import.meta.url));
  const library = new Library(JSON.parse(read('../assets/library.json')), new Uint8Array(read('../assets/library.bin')));
  buildMaterials(library, null); buildGeometries(library);
  const scene = new THREE.Scene(), log = console.log;
  console.log = () => {};
  const aircraft = new Aircraft(library, scene, new THREE.PlaneGeometry(1, 1));
  console.log = log;
  // Built while the page loads and out of sight, so that every shader it needs is compiled before a sortie: choosing
  // it and opening the throttle bring in no material that was not there.
  aircraft.prepare('wyvern');
  const materials = () => { const all = new Set(); scene.traverse((o) => { if (o.material) all.add(o.material); }); return all; };
  const loaded = materials(), lights = () => { let n = 0; scene.traverseVisible((o) => { if (o.isLight) n++; }); return n; }, lit = lights();
  assert(!aircraft.wyvern.root.visible && aircraft.type === undefined && aircraft.typhoonChildren.every((o) => o.visible || aircraft.flames?.includes(o)), 'loading it leaves the Typhoon on show');
  aircraft.setType('wyvern');
  { const h = airborne(); h.spool = 1; aircraft.update(dt, h, null, 0); }
  assert.deepEqual([...materials()].filter((m) => !loaded.has(m)).map((m) => m.name || m.type), [], 'materials first met in play');
  assert(lit > 0 && lights() === lit, `the scene keeps its lights, ${lit} and then ${lights()}, or every lit shader is built again`);
  assert(aircraft.landingLight.intensity === 0 && !(aircraft.reheatLight?.intensity > 0), 'with the Typhoon left dark');
  const f = made();
  for (let i = 0; i < 120; i++) f.step(dt, { brake: true });
  const lowest = (object) => { object.updateWorldMatrix(true, true); return new THREE.Box3().setFromObject(object, true).min.y; };
  aircraft.update(dt, f, null, 0);
  aircraft.root.updateMatrixWorld(true);
  const wheels = aircraft.wyvern.legs.map((leg) => lowest(leg.wheel.group));
  for (const [i, y] of wheels.entries()) assert(Math.abs(y) < 0.03, `wheel ${i} is ${y} m off the runway`);
  const propeller = Math.min(...aircraft.wyvern.props.map((p) => lowest(p.group))), torpedo = lowest(aircraft.wyvern.torpedo);
  assert(propeller > 0.3, `the propeller disc clears the runway by ${propeller}`);
  assert(torpedo > 0.05, `the torpedo clears it by ${torpedo}`);
  assert(aircraft.contactShadow.visible, 'and it has a contact shadow, as the Typhoon has');
  // In the air with the wheels down the oleos hang free, on the points the flight model tests.
  const g = airborne({ gear: 1 });
  aircraft.update(dt, g, null, 0);
  const hang = aircraft.wyvern.legs.map((leg, i) => lowest(leg.wheel.group) - g.position.y - SPECS.wyvern.gear.legs[i].y);
  assert(hang.every((d) => Math.abs(d) < 0.03), `hanging wheels are off their contact points by ${hang}`);
  g.gearPosition = 0; aircraft.update(dt, g, null, 0);
  assert(aircraft.wyvern.legs.every((leg) => !leg.slider.group.visible), 'the wheels are away when they are up');
  assert(aircraft.wyvern.legs.slice(1).every((leg) => leg.upper.group.visible), 'and the doors on the main legs close the wing');
  // Rolling, the tyre turns with the ground under it: a point on its top goes forwards.
  const roll = airborne({ gear: 1 }), main = aircraft.wyvern.legs[1];
  roll.legs[1].spin = 10; aircraft.update(0, roll, null, 0);
  const mark = () => { aircraft.root.updateMatrixWorld(true); return main.wheel.group.localToWorld(V3(0, main.radius, 0)); };
  main.wheel.group.rotation.x = 0; const top = mark(); aircraft.update(dt, roll, null, 0);
  const went = top.z - mark().z;
  assert(Math.abs(went - 10 * 0.31 * dt) < 1e-3, `the top of the tyre goes forwards at the speed of the ground: ${went}`);
  // Steering to the right swings the tail wheel's own front to the left, as it stands behind.
  roll.surfaces.steering = 0.4; aircraft.update(dt, roll, null, 0);
  assert(V3(0, 0, -1).applyQuaternion(aircraft.wyvern.legs[0].slider.group.quaternion).x < -0.3, 'the tail wheel steers');
  // A rocket leaves from its own rail, and the next load is back on all of them.
  const from = aircraft.releaseRocket(0).sub(g.position);
  assert(from.distanceTo(V3(...WYVERN_MOUNTS.rockets[0])) < 1e-6 && aircraft.wyvern.rockets.every((m) => m.count === 15), 'one round goes, fifteen stay');
  aircraft.resetRockets(); assert(aircraft.wyvern.rockets.every((m) => m.count === 16));
  aircraft.releaseStore(0); assert(!aircraft.wyvern.torpedo.visible); aircraft.resetStores(); assert(aircraft.wyvern.torpedo.visible);
  // Blades while they can be followed, a disc once they cannot.
  g.spool = 0; aircraft.update(dt, g, null, 0);
  assert(aircraft.wyvern.props.every((p) => !p.disc.visible && p.blade.every((b) => b.geometry.drawRange.count === b.all)), 'blades at idle');
  g.spool = 0.9; aircraft.update(dt, g, null, 0);
  assert(aircraft.wyvern.props.every((p) => p.disc.visible && p.blade.every((b) => b.geometry.drawRange.count === b.boss && b.boss > 0 && b.boss < b.all)), 'a disc and the spinner in flight');
  pass('the Wyvern model stands on its own wheels', { wheels: wheels.map(r2), propeller: r2(propeller), torpedo: r2(torpedo) });
}
