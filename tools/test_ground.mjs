// The ground takes a hit: a touch is judged by how hard it is. Bellies, wingtips, tails, bounces, the grass beside the runway and a hill
// at speed, on the bare flight model and with the instructor steering. Chained from tools/test_flight.mjs.
//   node tools/test_ground.mjs [folder with control.js, physics.js, src and vendor]      an older version, which should fail
import { fileURLToPath } from 'node:url';
import { load } from './landing_pilot.mjs';

const own = process.argv[1]?.endsWith('test_ground.mjs'), folder = (own && process.argv[2]) || fileURLToPath(new URL('..', import.meta.url));
const game = await load(folder), { Flight, Instructor, THREE, RUNWAY, restPose, groundHeight, onPavement } = game, { Sim } = await import(new URL('../src/sim.js', import.meta.url).href);
const DEG = Math.PI / 180, dt = 1 / 120, V3 = (...v) => new THREE.Vector3(...v), failures = [], r1 = (x) => Math.round(x * 10) / 10, shown = (o) => JSON.stringify(o).replace(/"/g, '');
const check = (name, body) => { const wrong = [], data = body((ok, what) => { if (!ok) wrong.push(what); }); if (wrong.length) { failures.push(name); console.error('FAIL', name, `${wrong.length}:`, wrong.slice(0, 6).join('; ')); } else console.log('PASS', name, JSON.stringify(data ?? {})); };
const PLACES = { tarmac: [RUNWAY.x, -1000], grass: [150, -900] }, TYPES = ['typhoon', 'wyvern'], speedOf = (f) => f.velocity.length(), upOf = (f) => f.basis().up.y;

// An aircraft about to touch: its lowest point `gap` above the ground, coming down at `sink`.
function arriving({ airframe = 'typhoon', at = PLACES.tarmac, speed = airframe === 'wyvern' ? 62 : 80, sink = 2, gear = true, pitch = 5, bank = 0, gap = .3, side = 0 } = {}) {
  const f = new Flight(); f.airframe = airframe; f.reset(); const spec = f.spec; f.attitude.setFromEuler(new THREE.Euler(pitch * DEG, 0, -bank * DEG, 'YXZ'));
  const points = [...spec.gear.legs.map((l) => [l.x, gear ? l.y : l.belly, l.z]), ...spec.tips.filter((t) => t.length < 4)], lowest = Math.min(...points.map((p) => V3(...p.slice(0, 3)).applyQuaternion(f.attitude).y));
  f.position.set(at[0], groundHeight(...at) + gap - lowest, at[1]); f.velocity.set(side, -sink, -speed); f.gear = gear; f.gearPosition = gear ? 1 : 0; f.onGround = f.grounded = false; f.airborneTime = 60; f.throttle = f.spool = 0; f.ias = speed;
  for (const l of f.legs) { l.contact = false; l.compression = l.load = 0; } return f;
}
// Hands off, the lever shut, until it stops or is lost.
function runOut(f, { seconds = 60, watch = null, keys = {}, aim = null } = {}) { const ins = new Instructor(); let t = 0; for (; t < seconds && !f.crashed && !(f.onGround && speedOf(f) < .5); t += dt) { f.step(dt, ins.update(dt, f, aim?.(f), keys)); watch?.(f, t); } return t; }

check('on its belly it slides and stops, at 1 to 6 m/s, on tarmac and grass, and the wheels stay in', (expect) => {
  const out = {};
  for (const airframe of TYPES) for (const [place, at] of Object.entries(PLACES)) for (const sink of [1, 2, 3, 4, 5, 6]) for (const bank of [0, 6]) {
    const f = arriving({ airframe, at, sink, bank, gear: false }), z = f.position.z; let shows = 0, still = 0; const t = runOut(f, { watch: (g) => { shows = Math.max(shows, g.gearPosition); } });
    expect(!f.crashed && speedOf(f) < .5 && f.landed && f.onGround && !shows && upOf(f) > .95, shown({ airframe, place, sink, bank, end: f.crashReason || r1(speedOf(f)), landed: f.landed, shows, up: r1(upOf(f)) })); if (f.crashed) continue;
    const p = f.position.clone(); for (let i = 0; i < 600; i++) f.step(dt, {}); still = f.position.distanceTo(p); expect(still < .3 && f.position.y - groundHeight(f.position.x, f.position.z) > .5, shown({ airframe, place, sink, creeps: still, y: f.position.y }));
    if (sink === 3 && !bank) out[`${airframe} ${place}`] = `${Math.round(z - f.position.z)} m, ${r1(t)} s`;
  }
  return out;
});
check('wheels on their way down when it touches are pushed back in', (expect) => {
  for (const at of [.1, .4, .7, .85]) { const f = arriving({ gear: false, gap: at > .8 ? .1 : 1 }); f.gear = true; f.gearPosition = at; let through = 0; runOut(f, { watch: (g) => { for (const l of g.spec.gear.legs) { const w = V3(l.x, l.belly + (l.y - l.belly) * g.gearPosition, l.z).applyQuaternion(g.attitude).add(g.position); if (g.onGround && g.gearPosition < .9) through = Math.max(through, groundHeight(w.x, w.z) - w.y); } } }); expect(!f.crashed && f.onGround && f.gearPosition === 0 && through < .3, shown({ at, end: f.crashReason, gear: f.gearPosition, through: r1(through) })); }
});
check('a firm arrival on the wheels bounces, settles and stops', (expect) => {
  const out = {};
  for (const airframe of TYPES) for (const sink of [3, 5, 7, 9, 11]) for (const speed of [70, 90, 115]) {
    const f = arriving({ airframe, sink, speed: airframe === 'wyvern' ? speed * .85 : speed, pitch: 4 }), rest = restPose(f.spec).height; let hops = 0, top = 0, was = false, touched = false; runOut(f, { seconds: 90, keys: { brake: true }, aim: () => ({ active: true, direction: V3(0, 0, -1) }), watch: (g) => { if (g.onGround) touched = true; if (touched && was && !g.onGround) hops++; if (touched) top = Math.max(top, g.position.y - rest - groundHeight(g.position.x, g.position.z)); was = g.onGround; } });
    expect(!f.crashed && speedOf(f) < .5 && f.gearPosition === 1 && hops <= 6 && top < sink * sink / 19.6 + 1.2, shown({ airframe, sink, speed, end: f.crashReason || r1(speedOf(f)), hops, top: r1(top) })); if (speed === 90) out[`${airframe} ${sink}`] = `${hops} hops, ${r1(top)} m`;
  }
  return out;
});
check('a wingtip or a tail that scrapes swings the aircraft and does not end it', (expect) => {
  const out = {};
  for (const airframe of TYPES) for (const [name, o] of Object.entries({ 'left tip': { bank: airframe === 'wyvern' ? -34 : -24 }, 'right tip': { bank: airframe === 'wyvern' ? 34 : 24 }, 'tip, wheels up': { bank: 20, gear: false }, tail: { pitch: 18, speed: 66 }, crabbed: { side: 9 } })) {
    const f = arriving({ airframe, sink: 2, gap: .1, ...o }); let scraped = false, swung = 0; runOut(f, { keys: { brake: true }, watch: (g) => { scraped ||= !!g.scrapes?.slice(3).some((s) => s.contact); const w = g.basis().forward; swung = Math.max(swung, Math.abs(Math.atan2(w.x, -w.z)) / DEG); } });
    expect(!f.crashed && speedOf(f) < .5 && upOf(f) > .9 && (name === 'crabbed' || (airframe === 'wyvern' && name === 'tail') || scraped) && (!/tip/.test(name) || swung > .5), shown({ airframe, name, end: f.crashReason || r1(speedOf(f)), scraped, swung: r1(swung), up: r1(upOf(f)) })); out[`${airframe} ${name}`] = r1(swung);
  }
  return out;
});
// Rolling along the runway's edge and off it.
function leaving({ airframe = 'typhoon', kmh, angle, at = [RUNWAY.x, -900] }) {
  const f = new Flight(); f.airframe = airframe; f.reset(); const V = kmh / 3.6, a = angle * DEG, tilt = f.attitude.clone(); f.position.x = at[0]; f.position.z = at[1]; f.velocity.set(V * Math.sin(a), 0, -V * Math.cos(a)); f.attitude.setFromAxisAngle(V3(0, 1, 0), -a).multiply(tilt); f.ias = V; return f;
}
check('off the side of the runway at 90 to 290 km/h by 5, 10 and 20 degrees, the aircraft survives', (expect) => {
  const out = {}; let rough = 0;
  for (const airframe of TYPES) for (const kmh of [90, 150, 220, 290]) for (const angle of [5, 10, 20]) for (const lever of [0, .5]) {
    const f = leaving({ airframe, kmh, angle, at: [RUNWAY.x + 14, -900] }), ins = new Instructor(), way = f.velocity.clone().normalize(); let t = 0, off = false, shook = []; f.throttle = f.spool = lever;
    for (; t < 25 && !f.crashed && speedOf(f) > 1; t += dt) { if (t > 6) f.throttle = 0; f.step(dt, ins.update(dt, f, { active: true, direction: way }, { brake: t > 6 })); if (f.onGround && !onPavement(f.position.x, f.position.z)) { off = true; shook.push(f.legs[1].load); } }
    const mean = shook.reduce((a, b) => a + b, 0) / shook.length, spread = Math.sqrt(shook.reduce((a, b) => a + (b - mean) ** 2, 0) / shook.length) / mean; expect(!f.crashed && off, shown({ airframe, kmh, angle, lever, end: f.crashReason, after: r1(t), off })); rough = Math.max(rough, spread); if (kmh === 290 && !lever) out[`${airframe} ${angle}`] = `${r1(t)} s`;
  }
  expect(rough > .05, `the grass is felt in the springs: ${rough}`); return out;
});
check('the grass is slow, and the aircraft can be steered back on to the runway', (expect) => {
  const roll = (at) => { const f = leaving({ kmh: 150, angle: 0, at }); f.position.y += groundHeight(...at); for (let i = 0; i < 480; i++) f.step(dt, {}); return 150 / 3.6 - speedOf(f); }, grass = roll([150, -900]), tarmac = roll([RUNWAY.x, -900]); expect(grass > tarmac + 3, shown({ grass, tarmac }));
  const out = {}; for (const airframe of TYPES) for (const kmh of [90, 150, 200]) { const f = leaving({ airframe, kmh, angle: 8 }), ins = new Instructor(); let off = null, back = null; f.throttle = f.spool = .5;
    for (let t = 0; t < 30 && !f.crashed && back === null; t += dt) { const on = onPavement(f.position.x, f.position.z); if (off === null) { if (!on) off = t; } else if (on && Math.abs(f.position.x - RUNWAY.x) < 20 && t > off + .5) back = t - off; f.step(dt, ins.update(dt, f, { active: true, direction: off === null ? f.velocity.clone().normalize() : V3((RUNWAY.x - f.position.x) / 120, 0, -1).normalize() }, {})); }
    expect(!f.crashed && back !== null, shown({ airframe, kmh, off, back, end: f.crashReason, x: r1(f.position.x), v: r1(speedOf(f)) })); out[`${airframe} ${kmh}`] = back && r1(back); }
  return { lost: [r1(tarmac), r1(grass)], ...out };
});
check('leaving the tarmac on the take-off run and going on, it takes off', (expect) => {
  for (const airframe of TYPES) { const f = leaving({ airframe, kmh: 150, angle: 6 }), ins = new Instructor(), way = f.velocity.clone().normalize(); f.throttle = f.spool = f.spec.throttleMax; let t = 0; for (; t < 30 && !f.crashed && f.position.y < 40; t += dt) f.step(dt, ins.update(dt, f, { active: true, direction: V3(way.x, f.ias > f.stallSpeed * 1.12 ? .16 : 0, way.z).normalize() }, { throttle: 1 })); expect(!f.crashed && f.position.y >= 40, shown({ airframe, end: f.crashReason, y: r1(f.position.y), v: r1(speedOf(f)) })); }
});
check('what is met too hard still loses it: a hill, a dive, the nose first, over on its back, the sea', (expect) => {
  const out = {}, lost = (name, f, keys = {}, aim = null) => { const t = runOut(f, { seconds: 30, keys, aim }); expect(f.crashed, shown({ name, end: 'survived', after: r1(t), v: r1(speedOf(f)) })); out[name] = f.crashReason; };
  // Up a slope of about one in one, and one of one in four, on the wheels and just above it.
  for (const kmh of [90, 150, 220, 290]) for (const [hill, x, z] of [['cliff', -3700, -6060], ['bank', 1160, -2820]]) { const g = V3(groundHeight(x + 8, z) - groundHeight(x - 8, z), 0, groundHeight(x, z + 8) - groundHeight(x, z - 8)).normalize(), f = leaving({ kmh, angle: 0, at: [x - g.x * 25, z - g.z * 25] }), V = kmh / 3.6; f.velocity.copy(g).multiplyScalar(V); f.attitude.setFromAxisAngle(V3(0, 1, 0), Math.atan2(-g.x, -g.z)); f.position.y = groundHeight(f.position.x, f.position.z) + 2.2; f.onGround = false; if (hill === 'cliff' || kmh > 150) lost(`${hill} ${kmh}`, f); }
  for (const airframe of TYPES) {
    const nose = arriving({ airframe, speed: 96, sink: 55.5, pitch: -30, gap: 30 }); lost(`${airframe} nose first`, nose);
    // From 300 m, going down at the runway and left so.
    for (const gear of [true, false]) { const high = arriving({ airframe, speed: 95, sink: 26, pitch: -12, gap: 300, gear }), way = high.velocity.clone().normalize(); high.throttle = high.spool = .4; lost(`${airframe} from 300 m, wheels ${gear ? 'down' : 'up'}`, high, {}, () => ({ active: true, direction: way })); }
    lost(`${airframe} on its back`, arriving({ airframe, bank: 175, gear: false, sink: 3 })); lost(`${airframe} on its side`, arriving({ airframe, bank: 80, gear: false, sink: 3 })); lost(`${airframe} belly at 11`, arriving({ airframe, gear: false, sink: 11 })); lost(`${airframe} wheels at 14`, arriving({ airframe, sink: 14 }));
    const sea = arriving({ airframe, at: [5000, -3000], gear: false }); sea.position.y = -80; lost(`${airframe} the sea`, sea);
  }
  return out;
});
// Raised a second after lift-off and let down again: it used to stop on its belly with nothing said and nothing left to press.
check('settling back on its belly just after take-off ends as a landing does', (expect) => {
  for (const airframe of TYPES) {
    const f = new Flight(), ins = new Instructor(); f.airframe = airframe; f.reset(); f.throttle = f.spec.throttleMax; let off = null;
    for (let t = 0; t < 90 && !f.crashed && !(off !== null && f.onGround && speedOf(f) < .5); t += dt) { f.step(dt, ins.update(dt, f, { active: true, direction: V3(0, off !== null ? -.03 : f.ias > f.stallSpeed * 1.12 ? .08 : 0, -1).normalize() }, { throttle: off !== null ? -1 : 0 })); if (f.airborneTime > 1 && off === null) { off = t; f.gear = false; } }
    expect(!f.crashed && f.onGround && f.landed && f.gearPosition === 0, shown({ airframe, end: f.crashReason, landed: f.landed, onGround: f.onGround, gear: f.gearPosition, v: r1(speedOf(f)) }));
  }
});
// The work the ground does on the aircraft is what its springs take in and give back: it never ends with more than it came with.
check('no contact adds energy, whatever touches first', (expect) => {
  let most = -Infinity, drops = 0;
  for (const airframe of TYPES) for (const gear of [true, false]) for (const [pitch, bank] of [[0, 0], [8, 0], [-6, 0], [3, 15], [0, -28], [14, 6]]) for (const sink of [1, 3, 5, 7]) for (const speed of [0, 20]) for (const at of Object.values(PLACES)) {
    // Slow enough that the wing does nothing, and dropped: the top of each bounce is below the last.
    const f = arriving({ airframe, gear, pitch, bank, sink, speed, at, gap: .05 }), floor = groundHeight(...at), energy = () => { const I = f.spec.inertia, w = f.omega; return .5 * f.mass * f.velocity.lengthSq() + f.mass * 9.81 * (f.position.y - floor) + .5 * (I.pitch * w.x ** 2 + I.yaw * w.y ** 2 + I.roll * w.z ** 2); }; const first = energy(); let peak = 0, was = false;
    const drive = () => f.spec.thrust(f.spool, 0, speedOf(f), 0, 1); let given = 0; for (let t = 0; t < 6 && !f.crashed; t += dt) { given += drive() * speedOf(f) * dt; f.step(dt, { brake: true }); if (was && !f.legs.some((l) => l.contact) && !f.scrapes?.some((s) => s.contact)) peak = Math.max(peak, energy() - given - first); was = f.onGround || !!f.scrapes?.some((s) => s.contact); }
    drops++; most = Math.max(most, peak); expect(!f.crashed || Math.abs(bank) > 20 || sink > 6, shown({ airframe, gear, pitch, bank, sink, speed, end: f.crashReason })); expect(peak <= 0, shown({ airframe, gear, pitch, bank, sink, speed, more: Math.round(peak) }));
  }
  return { drops };
});
check('a belly landing comes out the same at 30, 60, 120 and 144 frames a second', (expect) => {
  const quiet = { update() {}, step() {} }, ends = [30, 60, 120, 144].map((hz) => { const f = arriving({ sink: 4, bank: 8, gear: false }), sim = new Sim(), aim = { active: false, direction: null }, ins = new Instructor(); for (let i = 0; i < hz * 20; i++) sim.advance(1 / hz, { flight: f, instructor: ins, engagement: quiet, effects: quiet, aim, commands: () => ({}), firing: () => false }); return f; });
  for (const f of ends) expect(!f.crashed && f.position.distanceTo(ends[2].position) < .05, shown({ end: f.crashReason, apart: f.position.distanceTo(ends[2].position) }));
});
check('parked, it stands as still as it did', (expect) => {
  for (const airframe of TYPES) { const f = new Flight(); f.airframe = airframe; f.reset(); for (let i = 0; i < 240; i++) f.step(dt, { brake: true }); const p = f.position.clone(), q = f.attitude.clone(); let moved = 0; for (let i = 0; i < 2400; i++) { f.step(dt, { brake: true }); moved = Math.max(moved, f.position.distanceTo(p)); } expect(moved < .007 && f.attitude.angleTo(q) < 1e-3 && f.stopped && f.gear, shown({ airframe, moved, turned: f.attitude.angleTo(q) })); }
});

if (failures.length) { console.error(`${failures.length} failed: ${failures.join('; ')}`); process.exit(1); }
