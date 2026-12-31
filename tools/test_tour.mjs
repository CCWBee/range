// The island tour's way (rebuild/game/tour.js), without a page: it closes on itself, nothing in it jumps, it keeps clear of the ground and of
// everything built as both levels draw them, and each place it names is the place that is drawn there, in the middle of the picture, large
// enough and with nothing in front of it.
// The best of the places are gone about: half a circle or more, level, steady, as far off all the way and unhidden. Looking round is left where nothing
// is seen from inside and comes back by itself, and going quickly from place to place keeps to the same way.
// Run: node tools/test_tour.mjs [folder] (chained from test_flight.mjs). A folder with an earlier rebuild/game/tour.js and vendor should fail.
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { inflateSync } from 'node:zlib';
import * as THREE from '../vendor/three.module.js';
import { QuietLibrary, withLandmarks } from '../rebuild/game/library.js';
import { Rooftops } from '../src/rooftops.js';
import { gunzipSync } from 'node:zlib';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const { Tour, WAY, SIGHTS, LOOK } = await import(process.argv[2] ? pathToFileURL(path.resolve(process.argv[2], 'rebuild/game/tour.js')).href : '../rebuild/game/tour.js');

const pass = (name, data = {}) => console.log('PASS', name, JSON.stringify(data)), SEA = -82.6, DEG = 180 / Math.PI;
const read = (p) => readFileSync(new URL(p, import.meta.url)), heads = ['west', 'east'].map((s) => JSON.parse(read(`../rebuild/picture/data/landmarks_${s}.json`))), sites = heads.flatMap((h) => h.sites);

// The ground as the page draws it, read out of its tiles down to a level: the desktop's is the seventh and the phone's the sixth.
const tiles = new Map();
const tile = (k, i, j) => {
  const key = `${k}_${i}_${j}`; if (tiles.has(key)) return tiles.get(key); const p = new URL(`../rebuild/picture/land/${key}.tile`, import.meta.url); let h = null;
  if (existsSync(p)) { const b = readFileSync(p), raw = inflateSync(b.subarray(12, 12 + b.readUInt32LE(0))); h = new Float64Array(65 * 65); let first = 0; for (let r = 0; r < 65; r++) { first += raw.readInt16LE(r * 130); let v = first; h[r * 65] = (v & 65535) / 256 - 100; for (let c = 1; c < 65; c++) { v += raw.readInt16LE((r * 65 + c) * 2); h[r * 65 + c] = (v & 65535) / 256 - 100; } } }
  tiles.set(key, h); return h;
};
const ground = (x, z, deepest) => {
  for (let k = deepest; k >= 0; k--) { const s = 20000 / 2 ** k, i = Math.floor((x + 7000) / s), j = Math.floor((z + 14000) / s), h = tile(k, i, j); if (!h) continue; const u = (x + 7000 - i * s) / s * 64, v = (z + 14000 - j * s) / s * 64, a = Math.min(63, Math.floor(u)), b = Math.min(63, Math.floor(v)); return Math.max(SEA, h[b * 65 + a], h[b * 65 + a + 1], h[b * 65 + 65 + a], h[b * 65 + 66 + a]); }
  return SEA;
};
const packed = gunzipSync(read('../rebuild/game/data/roofs.bin.gz')), library = withLandmarks(new QuietLibrary(JSON.parse(read('../rebuild/game/data/sim.json')), new Int16Array(packed.buffer.slice(packed.byteOffset, packed.byteOffset + packed.length))), heads), roofs = new Rooftops(library, 'desktop');

const DRAWN = { 'La Rocco Tower': 'La Rocco Tower', 'La Corbière': 'La Corbière lighthouse', 'Portelet Bay': 'Portelet Tower', 'Noirmont Point': 'Noirmont watch tower', 'St Aubin’s Fort': "St Aubin's Fort", 'Elizabeth Castle': 'Elizabeth Castle', 'Fort Regent': 'Fort Regent', 'Le Hocq': 'Le Hocq Tower', 'Seymour Tower': 'Seymour Tower', 'Mont Orgueil': 'Mont Orgueil', 'Archirondel Tower': 'Archirondel Tower', 'St Catherine’s Breakwater': "St Catherine's Breakwater", 'Jersey Airport': 'Control tower' };
const tour = new Tour(), eye = () => new THREE.PerspectiveCamera(50, 16 / 9, .8, 65000), a = eye(), b = eye(), far = new THREE.Vector3();
assert(tour.duration > 300 && tour.duration < 654, `a lap takes ${tour.duration} s`); assert(tour.sights.length >= 15);
for (const s of WAY) assert(!s[4] || SIGHTS[s[4]], s[4]);
pass('a lap is of a length to watch', { seconds: +tour.duration.toFixed(1), places: tour.sights.length });

const late = [];   // what is measured of the way is said all at once, so that an earlier way shows everything that is wrong with it
const hold = (name, good, data) => { if (good) pass(name, data); else late.push(`${name} ${JSON.stringify(data)}`); };
{ // Nothing is named for no longer than this anywhere, the join of two laps included.
  let longest = [0]; const last = tour.sights.at(-1).to - .3; for (let t = last, from = last; t < last + tour.duration; t += .1) { if (tour.named(t)) from = t; else if (t - from > longest[0]) longest = [t - from, from % tour.duration]; }
  hold('there is always a place in view again within 25 seconds', longest[0] < 25, { longest: +longest[0].toFixed(1), from: +longest[1].toFixed(1) });
}

{ // The whole breakwater, from its head to where it comes ashore, is in the picture all round its circle, on a wide screen, a nearly square one and a phone.
  const s = tour.sights.find((o) => o.name === 'St Catherine’s Breakwater'), arm = sites.find((o) => o.name === "St Catherine's Breakwater"), [x, , z] = arm.at, [long, , wide] = arm.size, y = SEA + 8, out = {};
  const ends = [[x, y, z + wide], [x + 30, y, z + wide], [x + long, y, z], [x + long - 30, y, z + 20]].map((p) => new THREE.Vector3(...p));
  for (const [name, aspect] of [['16:9', 16 / 9], ['16:10', 1.6], ['phone', 844 / 390]]) { a.aspect = aspect; a.updateProjectionMatrix(); out[name] = [0, 1, 2, 3, 4].map((k) => { tour.place(a, s.round[0] + (s.round[1] - s.round[0]) * k / 4); return +Math.max(...ends.map((p) => { const q = p.clone().project(a); return q.z < 1 ? Math.max(Math.abs(q.x), Math.abs(q.y)) : 9; })).toFixed(2); }); }
  a.aspect = 16 / 9; a.updateProjectionMatrix(); hold('the whole breakwater is inside the picture at every quarter of its circle', Object.values(out).flat().every((v) => v < .94), out);
}

{ // The foot of Mont Orgueil on the eye's side, 35 to 65 m from its middle, at each quarter of its circle and on until its name goes: how much of it the ground and the roofs in front of it hide.
  const s = tour.sights.find((o) => o.name === 'Mont Orgueil'), [cx, , cz] = SIGHTS['Mont Orgueil'], to = new THREE.Vector3(), p = new THREE.Vector3(), out = [];
  for (const t of [...[0, 1, 2, 3, 4].map((k) => s.round[0] + (s.round[1] - s.round[0]) * k / 4), (s.round[1] + s.to - .4) / 2, s.to - .4]) {
    const e = tour.place(a, t).position, w = Math.atan2(e.z - cz, e.x - cx); let gone = 0;
    for (const far of [35, 50, 65]) for (const side of [-50, -30, -10, 10, 30, 50]) {
      const x = cx + far * Math.cos(w) - side * Math.sin(w), z = cz + far * Math.sin(w) + side * Math.cos(w); to.set(x, ground(x, z, 7) + 3, z); const d = e.distanceTo(to);
      for (let q = 1; q < d / 4; q++) { p.copy(e).lerp(to, q * 4 / d); if (p.distanceTo(to) < 14) break; if (p.y < Math.max(ground(p.x, p.z, 7), roofs.height(p.x, p.z)) - .3) { gone++; break; } }
    }
    out.push(gone);
  }
  hold('the foot of Mont Orgueil is in the open for as long as it is named', Math.max(...out) <= 8, { hidden: out, of: 18 });
}
assert(!late.length, late.join('; '));

{ // Round the join of two laps, and everywhere else, one hundredth of a second is like the next.
  const h = .01; let speed = 0, pull = 0, turn = 0, twist = 0, roll = 0, zoom = 0; const at = [0, 1, 2].map(() => ({ p: new THREE.Vector3(), q: new THREE.Quaternion(), f: 0 })), e = new THREE.Euler();
  const look = (t, into) => { tour.place(a, t); into.p.copy(a.position); into.q.copy(a.quaternion); into.f = a.fov; return into; };
  for (let t = -3; t < tour.duration + 3; t += t > 3 && t < tour.duration - 3 ? .05 : .01) {
    const [x, y, z] = at.map((o, i) => look(t + (i - 1) * h, o)); speed = Math.max(speed, x.p.distanceTo(y.p) / h); pull = Math.max(pull, far.copy(x.p).add(z.p).addScaledVector(y.p, -2).length() / h / h);
    const one = x.q.angleTo(y.q) / h, two = y.q.angleTo(z.q) / h; turn = Math.max(turn, one * DEG); twist = Math.max(twist, Math.abs(one - two) / h * DEG); zoom = Math.max(zoom, Math.abs(y.f - x.f) / h); roll = Math.max(roll, Math.abs(e.setFromQuaternion(y.q, 'YXZ').z) * DEG); assert(Number.isFinite(y.p.length() + y.f));
  }
  assert(speed < 300, `${speed} m/s`); assert(pull < 30, `${pull} m/s2`); assert(turn < 30, `${turn} degrees a second`); assert(twist < 40, `${twist} degrees a second, each second`); assert(roll > 3 && roll < 9, `${roll} degrees over`); assert(zoom < 6);
  tour.place(a, 5); tour.place(b, 5 + 7 * tour.duration); assert(a.position.distanceTo(b.position) < 1e-3 && a.quaternion.angleTo(b.quaternion) < 1e-3); pass('it goes round without a jump or a jerk, and the next lap is the same', { speed: +speed.toFixed(0), pull: +pull.toFixed(1), turn: +turn.toFixed(1), twist: +twist.toFixed(1), roll: +roll.toFixed(1), zoom: +zoom.toFixed(1) });
}

{ // Over all of it, at both levels, with the ground a little to each side as well.
  let least = [Infinity], close = [Infinity];
  for (let t = 0; t < tour.duration; t += .1) {
    const p = tour.place(a, t).position; for (const [dx, dz] of [[0, 0], [12, 0], [-12, 0], [0, 12], [0, -12]]) { const x = p.x + dx, z = p.z + dz, top = Math.max(ground(x, z, 7), ground(x, z, 6), roofs.height(x, z)); if (p.y - top < least[0]) least = [p.y - top, t]; }
    for (const s of sites) { const d = Math.hypot(...['x', 'y', 'z'].map((c, i) => Math.max(s.at[i] - p[c], 0, p[c] - s.at[i] - s.size[i]))); if (d < close[0]) close = [d, t, s.name]; }
  }
  assert(least[0] > 15, `${least[0]} m over what is under it at ${least[1]} s`); assert(close[0] > 40, `${close[0]} m from ${close[2]}`); pass('it stays clear of the ground and of all that is built', { over: least.map((v) => +v.toFixed(1)), nearest: close[2], metres: +close[0].toFixed(0) });
}

{ // Each place for long enough, steady, in the middle, large enough and in the open. A bay or a town is not one thing, so its size is not asked.
  const seen = {};
  for (const s of tour.sights) {
    const point = far.set(...SIGHTS[s.name]).clone(), site = DRAWN[s.name] && sites.find((o) => o.name === DRAWN[s.name]); assert(!DRAWN[s.name] || site, s.name);
    if (site) assert([0, 1, 2].every((c) => point.getComponent(c) > site.at[c] - 40 && point.getComponent(c) < site.at[c] + site.size[c] + 40), `${s.name} is not where it is drawn`);
    let steady = 0, open = 0, tall = 0; const wide = site ? Math.max(...site.size) : 0;
    for (let t = s.from; t < s.to; t += .1) {
      tour.place(a, t); const d = a.position.distanceTo(point), n = point.clone().project(a), mid = Math.abs(n.x) < .3 && Math.abs(n.y) < .3 && n.z < 1; if (!mid) continue; steady += .1;
      let clear = true; for (let k = 1; k < 40 && clear; k++) { const p = a.position.clone().lerp(point, k / 40); if (d * (1 - k / 40) > wide * .7 + 30 && p.y < ground(p.x, p.z, 7) - .5) clear = false; } if (clear) open += .1;
      if (site) tall = Math.max(tall, Math.max(site.size[1], Math.max(site.size[0], site.size[2]) * .4) / d / 2 / Math.tan(a.fov / DEG / 2));
    }
    assert(steady >= 4, `${s.name} is in the middle for ${steady.toFixed(1)} s`); assert(open > steady * .9, `${s.name} is hidden for ${(steady - open).toFixed(1)} of ${steady.toFixed(1)} s`); if (site) assert(tall > .05, `${s.name} fills ${(tall * 100).toFixed(1)} per cent of the height`); seen[s.name] = [+steady.toFixed(1), Math.round(tall * 100)];
    const mid = (s.from + s.to) / 2; assert.equal(tour.named(mid), s.name); assert.equal(tour.named(mid + 3 * tour.duration), s.name);
  }
  pass('every place is held in the middle, in the open', seen);
}

{ // Gone about. All of it is measured from where the eye is and looks, and nothing is taken from how the way was written down.
  const ABOUT = ['La Corbière', 'St Aubin’s Fort', 'Elizabeth Castle', 'Fort Regent', 'Mont Orgueil', 'St Catherine’s Breakwater'], seen = {};
  // Whether anything stands between the eye and a point, but for what is within `near` of the point.
  const hidden = (from, to, near) => { const d = from.distanceTo(to), n = Math.ceil(d / 8); for (let k = 1; k < n; k++) { if (d * (1 - k / n) < near) return false; const p = from.clone().lerp(to, k / n); if (p.y < Math.max(ground(p.x, p.z, 7), roofs.height(p.x, p.z)) - .5) return true; } return false; };
  for (const name of ABOUT) {
    const s = tour.sights.find((o) => o.name === name), point = new THREE.Vector3(...SIGHTS[name]), rows = [];
    for (let t = s.from; t < s.to; t += .1) { tour.place(a, t); const n = point.clone().project(a), p = a.position; rows.push({ t, d: Math.hypot(p.x - point.x, p.z - point.z), y: p.y, way: Math.atan2(p.z - point.z, p.x - point.x) * DEG, mid: Math.abs(n.x) < .06 && Math.abs(n.y) < .1 && n.z < 1 }); }
    for (let i = 1; i < rows.length; i++) rows[i].way += 360 * Math.round((rows[i - 1].way - rows[i].way) / 360);
    const usual = rows.map((r) => r.d).sort((p, q) => p - q)[Math.floor(rows.length * .4)]; let best = [], run = [];
    for (const r of rows) { if (r.mid && Math.abs(r.d / usual - 1) < .025) { run.push(r); if (run.length > best.length) best = run; } else run = []; }
    const swept = best.length ? Math.abs(best.at(-1).way - best[0].way) : 0, inner = best.slice(20, -20), rate = inner.slice(1).map((r, i) => Math.abs(r.way - inner[i].way) * 10), low = Math.min(...rate), high = Math.max(...rate);
    assert(swept >= 180, `${name} is gone about by ${swept.toFixed(0)} degrees in the middle and as far off all the way`); assert(high < 8 && high < low * 1.15, `${name}: from ${low.toFixed(1)} to ${high.toFixed(1)} degrees a second`);
    const height = inner.map((r) => r.y); assert(Math.max(...height) - Math.min(...height) < 2, `${name}: up and down by ${(Math.max(...height) - Math.min(...height)).toFixed(1)} m`);
    const site = sites.find((o) => o.name === DRAWN[name]), wide = Math.hypot(site.size[0], site.size[2]) / 2, top = new THREE.Vector3(site.at[0] + site.size[0] / 2, site.at[1] + site.size[1] * .8, site.at[2] + site.size[2] / 2);
    const shut = best.filter((r) => hidden(tour.place(a, r.t).position, name === 'Fort Regent' || name === 'Mont Orgueil' ? top : point, wide + 12)); assert(!shut.length, `${name} is hidden at ${shut[0]?.t.toFixed(1)} s, for ${(shut.length / 10).toFixed(1)} s`);
    const fills = Math.max(...best.filter((_, i) => !(i % 20)).map((r) => { tour.place(a, r.t); const xs = [0, 1].flatMap((i) => [0, 1].map((j) => new THREE.Vector3(site.at[0] + site.size[0] * i, site.at[1] + site.size[1] / 2, site.at[2] + site.size[2] * j).project(a).x)); return (Math.max(...xs) - Math.min(...xs)) / 2; })); assert(fills > .28, `${name} takes ${(fills * 100).toFixed(0)} per cent of the width at the most`);
    seen[name] = { degrees: Math.round(swept), seconds: Math.round(best.length / 10), metres: Math.round(usual), rate: +high.toFixed(1), width: Math.round(fills * 100) };
  }
  pass('six places are gone about, half a circle or more, level and steady, in the middle and in the open', seen);

  // What each of two circles is there to show: both mouths of the tunnel under the fort, and where the breakwater comes ashore.
  const shown = (points, name) => points.map(([what, x, y, z, near]) => { const s = tour.sights.find((o) => o.name === name), p = new THREE.Vector3(x, y, z); let n = 0; for (let t = s.from; t < s.to; t += .1) { tour.place(a, t); const q = p.clone().project(a); if (Math.abs(q.x) < .85 && Math.abs(q.y) < .85 && q.z < 1 && !hidden(a.position, p, near)) n += .1; } return [what, +n.toFixed(1)]; });
  const mouth = (name) => { const s = sites.find((o) => o.name === name); return [name, s.at[0] + s.size[0] / 2, s.at[1] + s.size[1] * .7, s.at[2] + s.size[2] / 2, 45]; }, arm = sites.find((o) => o.name === "St Catherine's Breakwater");
  const both = shown([mouth('Fort Regent tunnel, harbour end'), mouth('Fort Regent tunnel, Green Street end')], 'Fort Regent'), ends = shown([['the shore end', arm.at[0] + 30, SEA + 8, arm.at[2] + arm.size[2], 60], ['the head', arm.at[0] + arm.size[0] - 30, SEA + 8, arm.at[2] + 20, 60]], 'St Catherine’s Breakwater');
  for (const [what, n] of [...both, ...ends]) assert(n > 5, `${what} is seen for ${n} s`); pass('the tunnel’s two mouths and both ends of the breakwater are seen', Object.fromEntries([...both, ...ends]));
}

{ // Looking round, from every second of the lap and every way it can be turned: the near corners of the picture are inside nothing.
  const look = tour.look(), corner = new THREE.Vector3(); let least = [Infinity]; a.near = .8; a.aspect = 2.4;
  for (let t = 0; t < tour.duration; t += 1) for (let i = -4; i <= 4; i++) for (const up of [-1, -.5, 0, .5, 1]) {
    look.turn(i / 4 * LOOK.round, up * LOOK.up); tour.place(a, t, look); const e = new THREE.Euler().setFromQuaternion(a.quaternion, 'YXZ'); assert(Math.abs(e.x) < 1.5 && Math.abs(e.z) < .16, `${t} s: turned over`);
    for (const [x, y] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      corner.set(x, y, -1).unproject(a); const over = corner.y - Math.max(ground(corner.x, corner.z, 7), ground(corner.x, corner.z, 6), roofs.height(corner.x, corner.z)); if (over < least[0]) least = [over, t];
      for (const s of sites) assert(['x', 'y', 'z'].some((c, k) => corner[c] < s.at[k] - 5 || corner[c] > s.at[k] + s.size[k] + 5), `${t} s: inside ${s.name}`);
    }
  }
  assert(least[0] > 12, `${least[0].toFixed(1)} m over what is under it at ${least[1]} s`); a.aspect = 16 / 9; a.updateProjectionMatrix();
  // Turned to the end each way and let go: it stands a moment, comes back with no jump at any rate of frames, and ends exactly where the tour looks.
  let quick = 0; for (const hz of [30, 60, 144]) for (const [x, y] of [[9, 9], [-9, -9], [.3, -.2], [-2, 1]]) {
    const l = tour.look(); l.held = true; l.turn(x, y); const from = [l.x, l.y]; for (let i = 0; i < hz * 3; i++) l.step(1 / hz); assert.deepEqual([l.x, l.y], from, 'it comes back while it is held'); l.held = false; let was = l.x, t = 0, stood = 0;
    for (; t < 6 && (l.x || l.y); t += 1 / hz) { l.step(1 / hz); if (l.x === from[0]) stood = t; quick = Math.max(quick, Math.abs(l.x - was) * hz); was = l.x; } assert(stood > .8 && stood < 2, `let go, it stands ${stood.toFixed(2)} s`); assert(t < 3.5 && l.x === 0 && l.y === 0, 'it is left turned');
    l.lean(1, 0, .5); l.step(.1); const turned = l.x; assert(turned > 2); l.step(2); const back = l.x; assert(back > 0 && back < turned); l.drag(10, 0, false, 54); const taken = l.x; l.step(.5); assert(l.x === taken && Math.abs(taken - back - .04) < 1e-9, 'taken hold of again on the way back it goes on from there');
  }
  assert(quick < 3.4, `${quick.toFixed(1)} radians a second`); const one = tour.look(); one.drag(100, 0, true, 54); assert(Math.abs(one.x - .6) < 1e-9 && LOOK.round === 2.9 && LOOK.up === 1.1, 'a finger turns it as in flight'); one.drag(0, -100, true, 27); assert(Math.abs(one.y - .3) < 1e-9, 'through a lens half as wide, half as far, and up is up');
  tour.place(a, 100); const ahead = a.getWorldDirection(new THREE.Vector3()); tour.place(a, 100, Object.assign(tour.look(), { x: .3 })); const right = a.getWorldDirection(new THREE.Vector3()); assert(ahead.cross(right).y < 0, 'to the right is to the right');
  pass('looking round shows the inside of nothing, and comes back by itself', { over: +least[0].toFixed(1), at: least[1], quickest: +quick.toFixed(1) });
}

{ // From place to place. All of them come round in turn either way, and what is flown quickly keeps to the way and ends at the usual pace.
  const names = tour.sights.map((s) => s.name), n = names.length; for (const [way, list] of [[1, names], [-1, [...names].reverse()]]) { let at = tour.sights[0].at + .1, k = 0; const got = [names[0]]; for (let i = 1; i < n; i++) { k = tour.beside(at, way); at = tour.comes(at, k) + .1; got.push(names[k]); assert.equal(tour.named(at), names[k], `set down at ${names[k]}, it says ${tour.named(at)}`); } const first = list.indexOf(names[0]); assert.deepEqual(got, [...list.slice(first), ...list.slice(0, first)]); }
  for (const s of tour.sights) { tour.place(a, s.at); const q = new THREE.Vector3(...SIGHTS[s.name]).project(a); assert(Math.abs(q.x) < .3 && q.z < 1, `${s.name} is not in view where one is set down`); }
  assert.equal(tour.beside(tour.sights[3].at, 1, 5), 6); assert.equal(tour.beside(tour.sights[3].at, -1, 0), n - 1);
  const between = (tour.sights[3].to + tour.sights[4].from) / 2; assert.equal(tour.beside(between, 1), 4); assert.equal(tour.beside(between, -1), 3, 'between two places the one before is the last seen');
  let flown = 0, dark = 0, longest = 0, speed = 0, turn = 0, change = 0; const p = new THREE.Vector3(), q = new THREE.Quaternion();
  for (let t = 0; t < tour.duration; t += 2.3) {
    const to = tour.beside(t, 1), trip = tour.trip(t, to); if (!trip) { dark++; continue; } flown++; longest = Math.max(longest, trip.long); let was = t, rate = 1; tour.place(a, t); p.copy(a.position); q.copy(a.quaternion);
    for (let k = 0; k < 400 && !trip.done; k++) { const now = trip.step(1 / 60); assert(now > was, 'it goes back'); const r = (now - was) * 60; change = Math.max(change, Math.abs(r - rate)); rate = r; was = now; tour.place(a, now); speed = Math.max(speed, a.position.distanceTo(p) * 60); turn = Math.max(turn, a.quaternion.angleTo(q) * 60 * DEG); p.copy(a.position); q.copy(a.quaternion); }
    assert(Math.abs(rate - 1) < .1 && Math.abs(was - tour.comes(t, to)) < .05, `it ends at ${rate.toFixed(2)} of the usual pace, ${(was - tour.comes(t, to)).toFixed(2)} s off`);
  }
  assert(flown > 20 && dark > 20, `${flown} flown and ${dark} through the dark`); assert(longest <= 5.01 && speed < 440 && turn < 50 && change < .9, `${longest} s, ${speed.toFixed(0)} m/s, ${turn.toFixed(0)} degrees a second, a change of ${change.toFixed(2)} in a frame`);
  // Asked again on the way, on or back, it goes on from the rate it has, as every frame of it shows. `presses` are the seconds between one press and the next, and which way each asks.
  const played = (start, presses) => {
    let t = start, to = -1, trip = null, rate = 1, jerk = 0; const asked = [];
    for (const [wait, way] of [...presses, [6, 0]]) {
      if (way) { to = tour.beside(t, way, to); const next = tour.trip(t, to, trip?.rate); asked.push({ next, had: trip?.rate ?? 1, left: tour.comes(t, to) - t, to }); if (!next) break; trip = next; }
      for (let k = 0; k < wait * 60; k++) { const was = t; if (trip) { t = trip.step(1 / 60); if (trip.done) { if (!way) asked.push({ ended: t }); trip = null; to = -1; } } else t += 1 / 60; const r = (t - was) * 60; jerk = Math.max(jerk, Math.abs(r - rate)); rate = r; }
    }
    return { asked, jerk };
  };
  const portelet = names.indexOf('Portelet Bay'), near = played(tour.sights[portelet].at + 5, [[.7, 1], [.1, 1]]); assert(near.asked[0].next && near.asked[0].to === portelet + 1, 'Portelet Bay to Noirmont Point is not flown');
  let again = 0, short = 0, past = 0, jerk = 0; for (let start = 0; start < tour.duration; start += .7) for (const first of [.2, .4, .7, 1, 1.5, 2]) for (const [way, second] of [[1, .2], [1, .4], [1, .7], [1, 1], [-1, .3]]) {
    const { asked, jerk: most } = played(start, [[first, 1], [second, way], [.1, -1]]), later = asked.slice(1).filter((a) => a.next), ended = asked.find((a) => a.ended)?.ended; if (!later.length) continue; jerk = Math.max(jerk, most);
    for (const { next, had, left, to } of later) { again++; assert(Math.abs(next.rateAt(0) - had) < 1e-9, `asked again ${left.toFixed(2)} s before ${names[to]}, it goes from ${had.toFixed(2)} of the usual pace to ${next.rateAt(0).toFixed(2)} at once`); if (Math.abs(had - 1) > .3 && left < 1) short++; }
    const last = asked.filter((a) => a.to !== undefined).at(-1); if (last.next && ended) { past = Math.max(past, last.next.far - last.left); assert.equal(tour.named(ended), names[last.to], 'it does not end at the place asked for'); }
  }
  assert(again > 100 && short > 5, `${again} asked again, ${short} of them just before the place`); assert(jerk < .5, `a change of ${jerk.toFixed(2)} in a frame`); pass('asked again on the way it goes on from the rate it has, however near the place is', { again, short, change: +jerk.toFixed(2), past: +past.toFixed(1) });
  pass('from place to place: near ones quickly along the way, far ones through the dark', { flown, dark, longest: +longest.toFixed(1), speed: Math.round(speed), turn: Math.round(turn) });
}

{ // And the ground can be hit: the same way at the level of the sea.
  const low = new Tour(WAY.map((w) => [w[0], -80, ...w.slice(2)])); let under = 0; for (let t = 0; t < low.duration; t += 1) { const p = low.place(a, t).position; if (p.y < ground(p.x, p.z, 7)) under++; } assert(under > 5); pass('a way laid at the level of the sea runs into the land', { seconds: under });
}
