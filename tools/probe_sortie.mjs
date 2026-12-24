// A scripted sortie with a measurement for each thing the eye would catch: taxi, take-off, hard turns, a stall,
// a dive, rockets, the torpedo and a landing, through the page's own clock, instructor, stores, camera and model.
//
//   node tools/probe_sortie.mjs [typhoon|wyvern] [--hz 60] [--verbose]
//
// It prints one line a phase. `reverse` counts how often a control surface changes direction each second by more than half
// a degree, `jerk` is the greatest change of turn rate in a tenth of a second (deg/s), `frameX` and `frameY` are the furthest the
// aircraft's middle goes from the middle of the picture (1 is the edge), `size` the least and most of the picture's
// height it fills, `jump` the furthest it moves on the picture between two frames.
import { readFileSync } from 'node:fs';
import * as THREE from '../vendor/three.module.js';
import { Flight, groundHeight } from '../physics.js';
import { Instructor, aimFromAngles } from '../control.js';
import { AIRPORT } from '../src/airport.js';
import { JERSEY } from '../src/jersey.js';
import { Library, buildMaterials, buildGeometries } from '../src/loader.js';
import { Aircraft } from '../src/aircraft.js';
import { Effects } from '../src/effects.js';
import { Engagement } from '../src/engagement.js';
import { ChaseCamera } from '../src/camera.js';
import { Sim, STEP } from '../src/sim.js';

const type = process.argv[2]?.startsWith('--') || !process.argv[2] ? 'wyvern' : process.argv[2];
const option = (name, fallback) => { const i = process.argv.indexOf(name); return i < 0 ? fallback : +process.argv[i + 1]; };
const HZ = option('--hz', 60), DEG = 180 / Math.PI, verbose = process.argv.includes('--verbose');
const V3 = (...v) => new THREE.Vector3(...v), r = (v, d = 2) => +v.toFixed(d);
console.warn = () => {}; const say = console.log; console.log = () => {};

const read = (p) => readFileSync(new URL(p, import.meta.url));
const library = new Library(JSON.parse(read('../assets/library.json')), new Uint8Array(read('../assets/library.bin')));
buildMaterials(library, null); buildGeometries(library);
const scene = new THREE.Scene(), aircraft = new Aircraft(library, scene, new THREE.PlaneGeometry(1, 1));
const effects = new Effects(library, scene, new THREE.PlaneGeometry(1, 1), null);
const engagement = new Engagement(library, scene, effects, aircraft, null);
const flight = new Flight(); flight.airframe = type; flight.reset(); aircraft.setType(type);
const instructor = new Instructor(), chase = new ChaseCamera(16 / 9), sim = new Sim();
const aim = { active: true, direction: V3(0, 0, -1) }, box = new THREE.Box3(), size = new THREE.Vector3();
const bank = () => { const b = flight.basis(); return Math.atan2(-b.right.y, b.up.y) * DEG; };
const nose = () => Math.asin(flight.basis().forward.y) * DEG;

// Fly until `until` says so. `steer(t)` may move the aim, and returns the keys and the trigger.
function phase(name, seconds, steer, until = () => false, extra = () => ({})) {
  const m = { reversals: 0, rates: [], frameX: 0, frameY: 0, small: 9, big: 0, jump: 0, g: [9, -9], bank: 0, alpha: 0, low: 1e9 };
  const last = {}, going = {}; let t = 0, frames = 0, seen = null, keys = {}, blend = 0;
  while (t < seconds && !flight.crashed && !until(t)) {
    sim.advance(1 / HZ, { flight, instructor, engagement, effects, aim,
      steer: () => {
        keys = steer(t) || {}; t += STEP;
        for (const [k, v] of Object.entries({ elevator: flight.elevon, aileron: flight.aileron, rudder: flight.rudderAngle })) {
          const turn = (last[k] ??= { v, peak: v }); const d = Math.sign(v - turn.v); turn.v = v;
          if (d && going[k] && d !== going[k]) { if (Math.abs(v - turn.peak) >= 0) { if (Math.abs((turn.from ?? v) - turn.peak) > .5 / DEG) { m.reversals++; if (verbose) say('   ', r(t), k, r(turn.from * DEG, 1), r(turn.peak * DEG, 1)); } turn.from = turn.peak; } }
          if (d) { going[k] = d; turn.peak = v; }
        }
        m.rates.push(flight.omega.clone());
        if (flight.elapsed) { m.g[0] = Math.min(m.g[0], flight.load); m.g[1] = Math.max(m.g[1], flight.load); }
        m.bank = Math.max(m.bank, Math.abs(bank())); m.alpha = Math.max(m.alpha, flight.alpha * DEG);
        m.low = Math.min(m.low, flight.position.y - groundHeight(flight.position.x, flight.position.z));
      }, commands: () => keys, firing: () => !!keys.fire });
    effects.draw(1 / HZ, flight, null, (1 - sim.blend) * STEP);
    sim.present(flight, engagement.airTargets, engagement.missiles, effects.bombs);
    chase.update(1 / HZ, flight, aim, true, frames === 0 && blend++ === 0 && phase.fresh);
    aircraft.update(1 / HZ, flight, chase.camera, t);
    // Where the aircraft stands in the picture, in halves of its width and height.
    const at = flight.position.clone().project(chase.camera), away = chase.camera.position.distanceTo(flight.position);
    const tall = 2 * Math.atan(3.2 / away) / (chase.camera.fov / DEG); // the height of an aircraft 6.4 m through its props
    if (seen) m.jump = Math.max(m.jump, Math.hypot((at.x - seen.x) * 16 / 9, at.y - seen.y));
    seen = at.clone();
    m.frameX = Math.max(m.frameX, Math.abs(at.x)); m.frameY = Math.max(m.frameY, Math.abs(at.y));
    m.small = Math.min(m.small, tall); m.big = Math.max(m.big, tall);
    sim.restore(flight); frames++;
    if (verbose && frames % HZ === 0) say(' ', r(t, 0), 'kmh', r(flight.ias * 3.6, 0), 'y', r(flight.position.y, 0), 'bank', r(bank(), 0), 'nose', r(nose(), 0), 'g', r(flight.load), 'aoa', r(flight.alpha * DEG, 1), instructor.state.regime);
  }
  phase.fresh = false;
  let jerk = 0; const gap = Math.round(.1 / STEP);
  for (let i = gap; i < m.rates.length; i++) jerk = Math.max(jerk, m.rates[i].distanceTo(m.rates[i - gap]) * DEG);
  say(name.padEnd(12), JSON.stringify({ s: r(t, 1), kmh: r(flight.ias * 3.6, 0), reverse: r(m.reversals / t), jerk: r(jerk, 1), g: m.g.map((v) => r(v, 1)), bank: r(m.bank, 0), aoa: r(m.alpha, 1),
    frameX: r(m.frameX), frameY: r(m.frameY), size: [r(m.small), r(m.big)], jump: r(m.jump, 3), ...extra(m), ...(flight.crashed ? { crashed: flight.crashReason } : {}) }));
}
function place(x, y, z, speed, { gear = 0, throttle = .8, dir = V3(0, 0, -1) } = {}) {
  flight.position.set(x, y, z); flight.velocity.copy(dir).multiplyScalar(speed); flight.attitude.setFromUnitVectors(V3(0, 0, -1), dir); flight.omega.set(0, 0, 0);
  flight.gear = !!gear; flight.gearPosition = gear; flight.onGround = flight.grounded = flight.stopped = false; flight.airborneTime = 30; flight.crashed = false;
  flight.throttle = flight.spool = throttle; flight.landed = false; flight.elevon = flight.aileron = 0; flight._pitchIntegral = 0;
  instructor.stallLatched = false; aim.direction.copy(dir); sim.reset(); phase.fresh = true;
}
// Move the aim as a hand moves the mouse: towards a direction at no more than 100 degrees a second.
function drag(to) {
  const angle = aim.direction.angleTo(to), most = 100 / DEG * STEP;
  if (angle <= most) aim.direction.copy(to);
  else aim.direction.applyQuaternion(new THREE.Quaternion().slerp(new THREE.Quaternion().setFromUnitVectors(aim.direction, to), most / angle)).normalize();
}
const angles = (az, el) => V3(Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el));

phase.fresh = true;
phase('parked', 6, () => ({ brake: true }), undefined, () => ({ height: r(flight.position.y), nose: r(nose(), 1) }));
{
  const from = flight.position.clone();
  phase('taxi', 16, (t) => ({ throttle: flight.velocity.length() < 9 ? (flight.throttle < .3 ? .5 : 0) : -.5, yaw: t < 7 ? 0 : t < 11 ? .5 : -.5 }), undefined,
    () => ({ moved: r(flight.position.distanceTo(from), 0), heading: r(Math.atan2(flight.basis().forward.x, -flight.basis().forward.z) * DEG, 0) }));
}
flight.reset(); instructor.stallLatched = false; aim.direction.set(0, 0, -1); sim.reset(); phase.fresh = true;
{
  let off = null, lifted = null;
  phase('take-off', 45, () => { if (!off && !flight.onGround) off = { offAt: r(flight.elapsed, 1), offKmh: r(flight.ias * 3.6, 0), run: r(AIRPORT.spawn[1] - flight.position.z, 0) };
    if (off && flight.position.y > 15 && lifted === null) { flight.gear = false; lifted = r(nose(), 1); }
    aim.direction = aimFromAngles(flight, 0, flight.ias > 1.12 * flight.stallSpeed ? .12 : 0); return { throttle: 1 }; }, () => flight.position.y > 200, () => ({ ...off, climb: r(flight.velocity.y, 1) }));
}
for (const [name, az] of [['turn right', 1.6], ['turn left', -1.6]]) {
  place(-9000, 1200, 0, 140, { throttle: 1 });
  let at45 = null, there = null, over = 0;
  phase(name, 25, (t) => { drag(angles(az, 0)); if (at45 === null && Math.abs(bank()) > 45) at45 = r(t);
    const h = Math.atan2(flight.velocity.x, -flight.velocity.z) / az; if (there === null && h > .97) there = r(t, 1); over = Math.max(over, (h - 1) * 1.6 * DEG); return {}; }, undefined,
  () => ({ bank45: at45, there, over: r(over, 1), lost: r(1200 - flight.position.y, 0) }));
}
{
  place(-9000, 1500, 0, 95, { throttle: 0 });
  let buffet = 0, drop = 0, floor = 1500, warned = null;
  phase('stall', 40, (t) => { aim.active = true; drag(angles(0, .35)); buffet = Math.max(buffet, flight.buffet); if (flight.stall && warned === null) warned = r(t, 1); floor = Math.min(floor, flight.position.y); drop = Math.max(drop, -flight.velocity.y);
    return t > 22 ? { throttle: 1 } : { pitch: 1 }; }, undefined, () => ({ buffet: r(buffet), stallAt: warned, sink: r(drop, 1), lost: r(1500 - floor, 0) }));
}
{
  // Down on a range pad: guns, then all sixteen rockets one after another, and away.
  const pad = effects.targets.find((t) => !t.ship) || effects.targets[0], hit = pad.position.clone(), from = hit.clone().add(V3(0, 1100, 2300)), dir = hit.clone().sub(from).normalize();
  place(from.x, from.y, from.z, 130, { throttle: .6, dir });
  let next = 3, fired = 0, fast = 0, gap = 9;
  phase('dive', 30, (t) => {
    const near = flight.position.distanceTo(hit);
    drag(near > 900 && t < 14 ? hit.clone().sub(flight.position).normalize() : angles(0, .5));
    if (t > next && fired < 16 && near > 900 && flight.spec.rockets) { next = t + .3; if (engagement.launchRocket(flight)) { fired++; const m = engagement.missiles.at(-1); if (m) gap = Math.min(gap, m.position.distanceTo(flight.position)); } }
    fast = Math.max(fast, flight.ias); return { fire: near > 900 && t > 2 }; }, undefined, () => ({ fast: r(fast * 3.6, 0), rockets: fired, pad: pad.hp, startsFrom: r(gap), recovered: r(flight.position.y, 0), closest: undefined }));
}
{
  const ship = effects.targets.find((t) => t.ship);
  place(ship.position.x, JERSEY.seaLevel + 45, ship.position.z + 1500, 110, { throttle: .7 });
  flight.bombs = flight.spec.bombs; let away = false, before = null, kick = 0;
  phase('torpedo', 14, (t) => { aim.direction = angles(0, 0); if (t > 3 && !away) { away = true; before = flight.load; if (flight.spec.store.torpedo) { effects.dropBomb(flight, aircraft); } }
    if (away && t < 4) kick = Math.max(kick, Math.abs(flight.load - before)); return {}; }, undefined, () => ({ kick: r(kick), stillOn: aircraft.wyvern?.torpedo.visible, height: r(flight.position.y - JERSEY.seaLevel, 0) }));
}
{
  const dir = V3(0, -Math.sin(3 / DEG), -Math.cos(3 / DEG));
  place(AIRPORT.spawn[0], 210, 3560, 68, { gear: 1, throttle: .4, dir });
  const threshold = V3(AIRPORT.spawn[0], 0, -440); let down = null, bounce = 0, was = false, flare = false;
  phase('landing', 120, () => {
    if (flight.position.y < 12) flare = true;
    aim.direction = flare ? V3(0, 0, -1) : threshold.clone().sub(flight.position).normalize();
    if (!down && flight.onGround) down = { sink: r(flight.impact), kmh: r(flight.ias * 3.6, 0) };
    if (was && !flight.onGround) bounce++; was = flight.onGround;
    return { throttle: flare ? -1 : flight.ias > 69 ? -1 : flight.ias < 67 ? 1 : 0, brake: !!down };
  }, () => flight.stopped && flight.landed, () => ({ down, bounce, nose: r(nose(), 1) }));
}
