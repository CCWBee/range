// What a hand on the phone gets for what it asks: how far a lean turns the aircraft and what that costs, whether more hand is more
// aircraft, whether anything takes a lean or a firm push away again, and how soon the aircraft moves. Every hand here is in degrees of
// phone and goes through the layer's own steering. Chained from tools/test_flight.mjs; the figures come from docs/notes/feel.md.
//   node tools/test_feel.mjs [folder with control.js, physics.js, src and vendor]      an older version, which should fail
//   node tools/test_feel.mjs --record FILE before=DIR live=DIR new=DIR                  writes the flights feel_chart.py draws
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { load, phoneLayer } from './landing_pilot.mjs';
import { JERSEY } from '../src/jersey.js';

const own = process.argv[1]?.endsWith('test_feel.mjs'), record = own && process.argv[2] === '--record' ? process.argv[3] : null;
const DEG = Math.PI / 180, dt = 1 / 120, r1 = (x) => Math.round(x * 10) / 10, shown = (o) => JSON.stringify(o).replace(/"/g, '');
const bankOf = (f) => { const { up, right } = f.basis(); return Math.atan2(-right.y, up.y) / DEG; }, pathOf = (f) => Math.asin(f.velocity.y / Math.max(1, f.velocity.length())) / DEG;

function airborne(game, { airframe = 'typhoon', speed = 200, height = 1500, x = -3000, z = 3000, power = 1, gear = false, bank = 0, climb = 0, bombs = null, sink = 0 } = {}) {
  const { Flight, THREE } = game, f = new Flight(); f.airframe = airframe; f.reset(); if (bombs !== null) f.bombs = bombs;
  f.position.set(x, height, z); f.velocity.set(0, speed * Math.sin(climb * DEG) - sink, -speed * Math.cos(climb * DEG)); f.gear = gear; f.gearPosition = gear ? 1 : 0; f.onGround = f.grounded = false; f.airborneTime = 60; f.throttle = f.spool = power; f.ias = speed * .95;
  f.attitude.setFromEuler(new THREE.Euler(climb * DEG, 0, -bank * DEG, 'YXZ')); return f;
}
// A hand on one flight. `hand` is a phone's [roll, pull] in degrees, a controller's stick or a mouse's aim, by `by`.
// `setting` is the player's own for how much of the phone's lean counts.
function pilot(game, f, by = 'tilt', setting = 1) {
  const { Instructor, THREE } = game, ins = new Instructor(), layer = by === 'tilt' ? phoneLayer(game, f.throttle) : null, pad = by === 'pad' ? new game.StickFlight() : null, aim = { active: true, direction: null }; if (layer) layer.input.sensitivity = setting;
  return { ins, layer, step(x, y) {
    let keys = {};
    if (layer) { layer.hold(x, y); layer.steer(dt, f); aim.direction = layer.input.worldAim; keys = layer.commands(f); }
    else if (pad) { pad.roll = game.curve(x); pad.pitch = game.curve(y); const way = pad.steer(dt, f, ins.stallLatched); aim.active = !!way; if (way) aim.direction = way; keys = pad.commands(f); }
    else { const h = Math.atan2(f.velocity.x, -f.velocity.z) + x * DEG, c = Math.cos(y * DEG); aim.direction = new THREE.Vector3(Math.sin(h) * c, Math.sin(y * DEG), -Math.cos(h) * c); }
    f.step(dt, ins.update(dt, f, aim, keys));
  } };
}
// A lean held for `seconds` after one of level flight: what it did, with a row twenty times a second.
function lean(game, roll, pull, { seconds = 10, power = 1, ...start } = {}) {
  const f = airborne(game, { power, ...start }), p = pilot(game, f), out = { rows: [], turned: 0, load: 0, roll: 0, low: 0 }; let was = 0, from = 0;
  for (let i = -120; i < seconds * 120 && !f.crashed; i++) {
    if (i === 0) from = f.position.y; p.step(i < 0 ? 0 : roll, i < 0 ? 0 : pull); const h = Math.atan2(f.velocity.x, -f.velocity.z); if (i >= 0) out.turned += Math.atan2(Math.sin(h - was), Math.cos(h - was)) / DEG; was = h; if (i < 0) continue;
    out.load = Math.max(out.load, f.load); out.roll = Math.max(out.roll, Math.abs(f.omega.z) / DEG); out.low = Math.min(out.low, f.position.y - from);
    if (i % 6 === 0) out.rows.push([i * dt, bankOf(f), out.turned, f.position.y - from, f.velocity.length(), f.load]);
  }
  return Object.assign(out, { bank: Math.abs(bankOf(f)), up: f.position.y - from, speed: f.velocity.length(), path: pathOf(f), crashed: f.crashReason });
}

if (record) {
  const versions = {}; for (const pair of process.argv.slice(4)) { const [name, dir] = pair.split('='), game = await load(dir); versions[name] = Object.fromEntries([10, 20, 40].map((roll) => [roll, lean(game, roll, 0).rows])); }
  writeFileSync(record, JSON.stringify(versions)); process.exit(0);
}

const folder = (own && process.argv[2]) || fileURLToPath(new URL('..', import.meta.url)), game = await load(folder), failures = [];
const check = (name, body) => { const wrong = [], data = body((ok, what) => { if (!ok) wrong.push(what); }); if (wrong.length) { failures.push(name); console.error('FAIL', name, `${wrong.length}:`, wrong.slice(0, 6).join('; ')); } else console.log('PASS', name, JSON.stringify(data ?? {})); };

// Slow, the wing has no more to give than this: 135 degrees in ten seconds at 140 m/s would take all of its lift and leave none to hold it up.
const SPEEDS = [[140, 120, 55], [200, 135, 55], [265, 130, 45]];
check('a lean alone is a turn: all of it the hardest the wing keeps up, fifteen degrees of phone a good one, and neither sinks', (expect) => {
  const out = {};
  for (const [speed, full, some] of SPEEDS) for (const way of [1, -1]) {
    const all = lean(game, 40 * way, 0, { speed }), part = lean(game, 15 * way, 0, { speed });
    expect(way * all.turned >= full && all.low > -60 && !all.crashed, shown({ speed, lean: 40 * way, turned: Math.round(all.turned), sank: Math.round(-all.low), end: all.crashed })); expect(way * part.turned >= some && part.low > -60, shown({ speed, lean: 15 * way, turned: Math.round(part.turned), sank: Math.round(-part.low) }));
    if (way > 0) out[speed] = { full: [Math.round(all.turned), Math.round(all.low)], fifteen: [Math.round(part.turned), Math.round(part.low)], speedAfter: Math.round(all.speed) };
  }
  return out;
});
check('a phone held five degrees forward turns nearly as far, at once as well as in the end', (expect) => {
  const out = {};
  for (const [speed] of SPEEDS) for (const roll of [15, 25, 40]) for (const seconds of [4, 10]) { const flat = lean(game, roll, 0, { speed, seconds }), tired = lean(game, roll, -5, { speed, seconds }), share = tired.turned / flat.turned; expect(share >= (seconds === 4 ? .75 : .85), shown({ speed, roll, seconds, flat: Math.round(flat.turned), forward: Math.round(tired.turned) })); if (seconds === 10) out[`${speed} ${roll}`] = Math.round(share * 100); }
  return out;
});
check('every five degrees of lean is more bank and more of a turn, with no step of it too steep', (expect) => {
  const out = {};
  for (const [speed] of SPEEDS) {
    const runs = [5, 10, 15, 20, 25, 30, 35, 40].map((roll) => { const r = lean(game, roll, 0, { speed, seconds: 6 }), at = r.rows[Math.round(5 * 20)]; return { roll, bank: at[1], turned: r.turned }; });
    out[speed] = runs.map((r) => `${Math.round(r.bank)}/${Math.round(r.turned)}`).join(' ');
    // The first degree past the dead zone is felt: fine aim is made of leans that small.
    const least = lean(game, 3, 0, { speed, seconds: 4 }).bank; expect(least > 4 && least < 9, shown({ speed, roll: 3, bank: r1(least) }));
    runs.forEach((r, i) => { if (!i) { expect(r.bank < 20, shown({ speed, roll: r.roll, bank: r1(r.bank) })); return; } const b = r.bank - runs[i - 1].bank, t = r.turned - runs[i - 1].turned; expect(b > .8 && b < 34 && t > 1.5, shown({ speed, roll: r.roll, moreBank: r1(b), moreTurn: r1(t) })); });
  }
  return out;
});
check('a little push or pull with a lean changes the height and not the turn, and a firm push goes down', (expect) => {
  const out = {};
  for (const [speed] of SPEEDS) for (const roll of [20, 40]) {
    const flat = lean(game, roll, 0, { speed, seconds: 6 }), pulled = lean(game, roll, 7, { speed, seconds: 6 }), pushed = lean(game, roll, -7, { speed, seconds: 6 }), firm = lean(game, roll, -18, { speed, seconds: 6 });
    expect(pulled.turned > .9 * flat.turned && pulled.up > flat.up + 8, shown({ speed, roll, pulled: [Math.round(pulled.turned), Math.round(pulled.up)], flat: [Math.round(flat.turned), Math.round(flat.up)] }));
    expect(pushed.turned > .8 * flat.turned && pushed.up < flat.up - 40, shown({ speed, roll, pushed: [Math.round(pushed.turned), Math.round(pushed.up)], flat: [Math.round(flat.turned), Math.round(flat.up)] }));
    expect((roll < 40 || firm.turned > .5 * flat.turned) && firm.up < pushed.up - 20 && firm.path < -9, shown({ speed, roll, firm: [Math.round(firm.turned), Math.round(firm.up), Math.round(firm.path)], flat: Math.round(flat.turned) })); out[`${speed} ${roll}`] = [pulled, flat, pushed, firm].map((r) => `${Math.round(r.turned)}/${Math.round(r.up)}`).join(' ');
  }
  return out;
});

check('from one side to the other and back, again and again, it stays about as high as it was', (expect) => {
  const out = {};
  for (const [airframe, speed] of [['typhoon', 140], ['typhoon', 200], ['typhoon', 265], ['wyvern', 110]]) {
    const f = airborne(game, { airframe, speed }), p = pilot(game, f), from = f.position.y; let low = 0, high = 0; for (let i = 0; i < 2400 && !f.crashed; i++) { p.step(i % 600 < 300 ? 30 : -30, 0); low = Math.min(low, f.position.y - from); high = Math.max(high, f.position.y - from); }
    expect(low > -60 && high < 180 && !f.crashed, shown({ airframe, speed, lost: Math.round(-low), gained: Math.round(high) })); out[`${airframe} ${speed}`] = [Math.round(low), Math.round(high)];
  }
  return out;
});

// Flown by `hand`, which gives the phone's [roll, pull] at a time, with a row twenty times a second from `from` on.
function flown(game, start, seconds, hand, { from = 0, setting = 1 } = {}) {
  const f = airborne(game, start), p = pilot(game, f, 'tilt', setting), rows = [];
  for (let i = 0; i < seconds * 120 && !f.crashed; i++) { p.step(...hand(i * dt)); if (i * dt >= from && i % 6 === 0) rows.push({ bank: bankOf(f), roll: Math.abs(f.omega.z) / DEG, path: pathOf(f), y: f.position.y }); }
  const banks = rows.map((r) => r.bank); return { rows, least: Math.min(...banks), most: Math.max(...banks), roll: Math.max(...rows.map((r) => r.roll)), gained: Math.max(...rows.map((r) => r.y)) - rows[0].y, crashed: f.crashReason };
}
check('a phone that nods, or lets go of a pull, does not rock the wings of a steady lean', (expect) => {
  const out = {};
  for (const [airframe, speed, roll] of [['typhoon', 200, 10], ['typhoon', 200, 15], ['typhoon', 200, 20], ['typhoon', 265, 15], ['typhoon', 140, 15], ['wyvern', 120, 15]]) {
    const r = flown(game, { airframe, speed }, 16, (t) => [roll, 4 * Math.sin(2 * t)], { from: 4 }), still = flown(game, { airframe, speed }, 16, () => [roll, 0], { from: 4 }), off = r.rows.map((row, i) => row.bank - still.rows[i].bank), swing = Math.max(...off) - Math.min(...off); expect(swing < 5 && r.roll < 8, shown({ airframe, speed, roll, swing: r1(swing), rate: r1(r.roll) })); out[`${airframe} ${speed} ${roll}`] = [r1(swing), r1(r.roll)];
  }
  const r = flown(game, {}, 16, (t) => [15, t < 5 ? 10 : 0], { from: 4 }); expect(r.most - r.least < 5 && r.roll < 10, shown({ letGo: true, from: r1(r.least), to: r1(r.most), rate: r1(r.roll) })); out.letGo = [r1(r.most - r.least), r1(r.roll)]; return out;
});
check('a lean made in a climb levels off, and a push brings it down', (expect) => {
  // The pull and for how long, the lean and the push after it, the most height gained after, and how far up the path may be ten seconds on.
  const out = {};
  for (const [speed, pull, seconds, roll, push, most, path] of [[200, 14, 5, 15, 0, 110, 2], [200, 10, 5, 15, 0, 55, 2], [200, 15, 3, 15, 0, 180, 2], [200, 25, 2, 40, 0, 450, 3], [200, 25, 3, 40, 0, 1000, 14], [140, 15, 3, 40, 0, 150, 2], [200, 25, 2, 40, -18, 450, -12], [200, 25, 2, 25, -25, 450, -12]]) {
    const r = flown(game, { speed }, seconds + 10.1, (t) => (t < seconds ? [0, pull] : [roll, push]), { from: seconds }), at = r.rows[200].path; expect(r.gained < most && at < path, shown({ speed, pull, seconds, roll, push, gained: Math.round(r.gained), path: Math.round(at) })); out[`${speed} ${pull}x${seconds} ${roll}/${push}`] = [Math.round(r.gained), Math.round(at)];
    // A part of a lean is no more of a bank for having been climbing.
    if (roll === 15) expect(r.most < 75, shown({ speed, pull, roll, bank: Math.round(r.most) }));
  }
  return out;
});
check('low over the sea a lean puts no wingtip in the water', (expect) => {
  let count = 0;
  for (const height of [12, 15, 20, 30]) for (const [airframe, speeds] of [['typhoon', [110, 170, 200, 235]], ['wyvern', [110, 140]]]) for (const speed of speeds) for (const roll of [15, 25, -40]) for (const power of [.3, .6, 1]) {
    const r = flown(game, { airframe, speed, power, x: -9000, height: JERSEY.seaLevel + height }, 14, (t) => [t < .5 ? 0 : roll, 0]); count++; expect(!r.crashed, shown({ airframe, height, speed, roll, power, end: r.crashed }));
  }
  return { flown: count };
});

// The runway's middle line is x = 11 and its near end z = -391. A twin flies the same hand six hundred metres higher, at the same indicated speed
// with its wheels where the first one's are and from the same bank as the lean begins; nothing near the ground touches it.
const HIGHER = 600, SPOTS = [
  ['3 km out', { z: 2600, height: 190, speed: 100 }], ['1.5 km out', { z: 1100, height: 110, speed: 92 }], ['off to the side', { x: 180, z: 1100, height: 110, speed: 95 }], ['500 m out', { z: 110, height: 55, speed: 88 }],
  ['over the runway', { z: -600, height: 60, speed: 110 }], ['low over it', { z: -500, height: 28, speed: 95 }], ['a fast pass', { z: 200, height: 60, speed: 180 }], ['past the far end', { z: -1700, height: 70, speed: 110 }]];
check('near the runway a lean of ten degrees or more is the bank it is at height, and is kept while it is held', (expect) => {
  let flown = 0, most = 0, compared = 0;
  for (const [spot, at] of SPOTS) for (const gear of [true, false]) for (const power of [0, .4, .7, 1.1]) for (const roll of [10, 15, 20, 30, -12, -25]) for (const already of [0, 2]) {
    // Leaning at once, or after two seconds of level flight in which the help has taken hold.
    const start = { x: 11, power, gear, sink: 2, ...at }, f = airborne(game, start), twin = airborne(game, { ...start, height: at.height + HIGHER }), p = pilot(game, f), q = pilot(game, twin); let worst = 0, when = 0; flown++;
    for (let i = 0; i < (already + 6) * 120 && !f.crashed; i++) {
      const t = i * dt - already, x = t < 0 ? 0 : roll; if (i === already * 120) { twin.attitude.copy(f.attitude); twin.velocity.copy(f.velocity); twin.omega.copy(f.omega); } p.step(x, 0); if (f.crashed || f.onGround) break; game.autoGear(f); q.step(x, 0);
      twin.gear = f.gear; twin.gearPosition = f.gearPosition; twin.velocity.multiplyScalar(f.ias / twin.ias); if (t < 1) continue;
      const tip = f.position.y - game.groundHeight(f.position.x, f.position.z) + 1.2 * f.velocity.y - 5.4 * Math.abs(Math.sin(bankOf(twin) * DEG)); if (tip < 4 || f.stallSpeed * 1.12 > f.ias) continue;
      const off = Math.abs(bankOf(f) - bankOf(twin)); compared++; if (off > worst) { worst = off; when = t; }
    }
    most = Math.max(most, worst); expect(worst < 5, shown({ spot, wheels: gear ? 'down' : 'up', power, roll, already, off: r1(worst), at: r1(when) }));
  }
  return { flown, compared, furthestOff: r1(most) };
});
check('on the way in every degree of the phone is a little more bank, kept while it is held, and a wavering hand is not thrown about', (expect) => {
  const final = { x: 11, z: 2600, height: 200, speed: 88, power: .4, gear: true, climb: -3 }, banks = {}; let was = null, widest = 0, quickest = 0;
  for (let roll = 5; roll <= 12; roll++) {
    const { rows } = flown(game, final, 6.1, () => [roll, 0]), early = rows[30].bank, late = rows[120].bank; banks[roll] = Math.round(late); expect(late > early - 2, shown({ roll, bank: r1(early), then: r1(late) }));
    if (was !== null) { widest = Math.max(widest, late - was); expect(late - was > .5 && late - was < 8, shown({ roll, step: r1(late - was) })); } was = late;
  }
  for (const middle of [7.5, 8.5, 10]) { const hand = (t) => [middle + 1.5 * Math.sin(2.5 * t), 0], low = flown(game, final, 8, hand, { from: 1.5 }), high = flown(game, { ...final, height: 900 }, 8, hand, { from: 1.5 }); quickest = Math.max(quickest, low.roll); expect(low.most - low.least < high.most - high.least + 8 && low.roll < 30, shown({ middle, swing: r1(low.most - low.least), atHeight: r1(high.most - high.least), roll: Math.round(low.roll) })); }
  return { banks, widest: r1(widest), roll: Math.round(quickest) };
});
check('the player\'s own setting does not bring the help back against a lean', (expect) => {
  let most = 0;
  for (const setting of [.5, 2]) for (const roll of [10, 12, 14, 17, -20]) for (const [z, height] of [[2600, 190], [1100, 110]]) {
    const start = { x: 11, z, height, speed: 95, power: .4, gear: true, sink: 2 }, near = flown(game, start, 6, () => [roll, 0], { from: 1, setting }), twin = flown(game, { ...start, height: height + HIGHER }, 6, () => [roll, 0], { from: 1, setting });
    const off = Math.max(...near.rows.map((r, i) => Math.abs(r.bank - twin.rows[i].bank))); most = Math.max(most, off); expect(off < 5, shown({ setting, roll, z, off: r1(off) }));
  }
  return { furthestOff: r1(most) };
});
check('the wheels moving by themselves change nothing the hand is doing', (expect) => {
  let most = 0, came = 0;
  // Over the runway, put down by the game's own rule and then for certain after two seconds, beside the same flight with them up.
  for (const roll of [12, 20, 35]) for (const power of [.4, .7]) for (const z of [600, -500]) {
    const [kept, worked] = [false, true].map((moves) => { const f = airborne(game, { x: 11, z, height: 170, speed: 105, power }), p = pilot(game, f), banks = []; let down = false; for (let i = 0; i < 960 && f.position.y - game.groundHeight(f.position.x, f.position.z) > 40; i++) { p.step(roll, 0); if (moves) { game.autoGear(f); if (i > 240) f.gear = true; } down ||= f.gearPosition > .9; banks.push(bankOf(f)); } return { banks, down }; });
    const off = Math.max(...worked.banks.map((b, i) => Math.abs(b - (kept.banks[i] ?? b)))); came += worked.down; most = Math.max(most, off); expect(off < 5, shown({ z, power, roll, off: r1(off) }));
  }
  expect(came > 6, shown({ cameDown: came }));
  for (const roll of [12, 20, 35]) for (const speed of [110, 140]) { const runs = [false, true].map((moves) => { const f = airborne(game, { speed, power: .8 }), p = pilot(game, f), banks = []; for (let i = 0; i < 960; i++) { p.step(roll, 0); if (i === 360 && moves) f.gear = true; if (i > 240) banks.push(bankOf(f)); } return banks; }); const off = Math.max(...runs[0].map((b, i) => Math.abs(b - runs[1][i]))); most = Math.max(most, off); expect(off < 5, shown({ roll, speed, off: r1(off) })); }
  return { most: r1(most) };
});
check('a firm push over the runway or on the way in goes down by every hand, until the ground is seconds away', (expect) => {
  const out = {};
  for (const [by, y, x] of [['tilt', -18, 0], ['tilt', -18, 15], ['mouse', -20, 0], ['pad', -1, 0]]) for (const [spot, at] of [['on the way in', { z: 1500, height: 145, speed: 95 }], ['over the runway', { z: -500, height: 145, speed: 100 }]]) for (const gear of [true, false]) {
    const f = airborne(game, { x: 11, power: .6, gear, ...at }), p = pilot(game, f, by); let steepest = 0; for (let i = 0; i < 420 && !f.crashed; i++) { p.step(i < 120 ? 0 : x, i < 120 ? 0 : y); if (by !== 'mouse') game.autoGear(f); if (f.position.y - game.groundHeight(f.position.x, f.position.z) > 60) steepest = Math.min(steepest, pathOf(f)); }
    expect(steepest < (x ? -10 : by === 'pad' ? -14.5 : -11), shown({ by, x, spot, wheels: gear ? 'down' : 'up', steepest: r1(steepest) })); out[`${by}${x ? ' leaning' : ''}`] = Math.min(out[`${by}${x ? ' leaning' : ''}`] ?? 0, r1(steepest));
  }
  return out;
});

check('a firm push made low over the runway and let go is flown out of', (expect) => {
  // In level flight the ground looks for ever away until the dive has begun, and then it is too late.
  let sink = 0;
  for (const height of [30, 45, 60]) for (const push of [-17, -18]) for (const seconds of [1.5, 2.5]) {
    const f = airborne(game, { x: 11, z: -450, height, speed: 82, power: .02, gear: true }), p = pilot(game, f); let most = 0; for (let i = 0; i < 960 && !f.crashed && !f.onGround; i++) { p.step(0, i * dt < seconds ? push : 6); most = Math.max(most, -f.velocity.y); }
    sink = Math.max(sink, most); expect(!f.crashed, shown({ height, push, seconds, sink: Math.round(most), end: f.crashReason }));
  }
  return { fastestDown: r1(sink) };
});

// The published load limit is nine. The rate of roll is the airframe's own with what it carries, under the 200 degrees a second taken for one that is clean.
check('it is still a heavy jet: load, rate of roll, and what a hard turn costs', (expect) => {
  let load = 0, roll = 0, spent = 0;
  const full = airborne(game, {}).bombs;   // the store's whole load, however many it is carried as
  for (const speed of [140, 200, 265, 290]) for (const [x, y] of [[40, 0], [-40, 0], [40, 10], [40, 25], [25, 25], [40, -5], [40, -20], [15, 15]]) for (const bombs of [full, 0]) { const r = lean(game, x, y, { speed, bombs, seconds: 6 }); load = Math.max(load, r.load); roll = Math.max(roll, r.roll); expect(!r.crashed && r.load <= 9 && r.roll <= (bombs ? 125 : 200), shown({ speed, x, y, bombs, load: r1(r.load), roll: Math.round(r.roll), end: r.crashed })); }
  // A long pull with little or no lean, fast, level or in a dive, and a full push with a lean, which is where the wings roll quickest.
  let pulled = 0; for (const speed of [265, 300, 330]) for (const climb of [0, -40]) for (const x of [0, 8]) for (const bombs of [full, 0]) { const r = lean(game, x, 25, { speed, climb, bombs, height: 3000, power: 1.1, seconds: 6 }); pulled = Math.max(pulled, r.load); expect(r.load <= 9 && r.load > 7.5, shown({ speed, climb, x, bombs, pull: 25, load: r1(r.load) })); }
  for (const speed of [265, 330]) for (const x of [10, 20]) for (const y of [-14, -25]) { const r = lean(game, x, y, { speed, bombs: 0, height: 3000, power: 1.1, seconds: 8 }); roll = Math.max(roll, r.roll); expect(r.roll <= 200, shown({ speed, x, y, roll: Math.round(r.roll) })); }
  const hard = lean(game, 40, 0), easy = lean(game, 0, 0); spent = easy.speed - hard.speed; expect(spent > 40, shown({ spent: Math.round(spent) }));
  // From one side to the other, by a hand that takes a quarter of a second, the load neither snaps off nor on.
  let quickest = 0; for (const roll of [30, 40]) { const f = airborne(game, {}), p = pilot(game, f), loads = [], over = (s) => { const x = Math.min(1, s / .25); return x * x * (3 - 2 * x); }; for (let i = 0; i < 1200; i++) { const s = (i % 600) / 120; p.step(roll * (s < 2.5 ? (i < 300 ? over(s) : 2 * over(s) - 1) : 1 - 2 * over(s - 2.5)), 0); loads.push(f.load); if (i > 84) quickest = Math.max(quickest, Math.abs(f.load - loads[i - 24]) / .2); } }
  expect(quickest < 10.5, shown({ gASecond: r1(quickest) }));
  // Out of a full lean the wings come level with no swing past it.
  for (const speed of [140, 200, 265]) { const f = airborne(game, { speed }), p = pilot(game, f); let past = 0; for (let i = 0; i < 720; i++) { p.step(i < 360 ? 40 : 0, 0); if (i > 360) past = Math.min(past, bankOf(f)); } expect(past > -4 && Math.abs(bankOf(f)) < 2, shown({ speed, past: r1(past) })); }
  return { load: r1(load), pulled: r1(pulled), gASecond: r1(quickest), roll: Math.round(roll), spent: Math.round(spent) };
});

check('the hand is heard at once and its tremble is not', (expect) => {
  // The layer's own share of the wait: until half of a quick lean of 20 degrees has come through. Then the shake of a steady hand, a
  // fifth of a degree nine times a second round a lean of 12.
  const f = airborne(game, {}), layer = phoneLayer(game, 1); layer.hold(0, 0); for (let i = 0; i < 60; i++) layer.steer(dt, f); let half = null; for (let i = 0; i < 120 && half === null; i++) { layer.hold(20, 0); layer.steer(dt, f); if (layer.roll > 10 * DEG) half = (i + 1) * dt; }
  const g = airborne(game, {}), p = pilot(game, g), rates = []; for (let i = 0; i < 1200; i++) { p.step(12 + .2 * Math.sin(2 * Math.PI * 9 * i * dt), 0); if (i > 720) rates.push(g.omega.z / DEG); }
  const middle = rates.reduce((a, b) => a + b, 0) / rates.length, shake = Math.max(...rates.map((r) => Math.abs(r - middle))); expect(half !== null && half <= .035, shown({ half: r1(half * 1000) })); expect(shake < 1.2, shown({ shake: r1(shake) })); return { halfWayMs: Math.round(half * 1000), shakeDegreesASecond: Math.round(shake * 100) / 100 };
});

if (failures.length) { console.error(`${failures.length} failed: ${failures.join('; ')}`); process.exit(1); }
