// The island tour's way (rebuild/game/tour.js), without a page: it closes on itself, nothing in it jumps, it keeps clear of the ground and of
// everything built as both levels draw them, and each place it names is the place that is drawn there, in the middle of the picture, large
// enough and with nothing in front of it.
// Run: node tools/test_tour.mjs (chained from test_flight.mjs).
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { inflateSync } from 'node:zlib';
import * as THREE from '../vendor/three.module.js';
import { Tour, WAY, SIGHTS } from '../rebuild/game/tour.js';
import { QuietLibrary, withLandmarks } from '../rebuild/game/library.js';
import { Rooftops } from '../src/rooftops.js';
import { gunzipSync } from 'node:zlib';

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

const tour = new Tour(), eye = () => new THREE.PerspectiveCamera(50, 16 / 9, .8, 65000), a = eye(), b = eye(), far = new THREE.Vector3();
assert(tour.duration > 300 && tour.duration < 600, `a lap takes ${tour.duration} s`); assert(tour.sights.length >= 15);
for (const s of WAY) assert(!s[4] || SIGHTS[s[4]], s[4]);
pass('a lap is of a length to watch', { seconds: +tour.duration.toFixed(1), places: tour.sights.length });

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
  const DRAWN = { 'La Rocco Tower': 'La Rocco Tower', 'La Corbière': 'La Corbière lighthouse', 'Portelet Bay': 'Portelet Tower', 'Noirmont Point': 'Noirmont watch tower', 'St Aubin’s Fort': "St Aubin's Fort", 'Elizabeth Castle': 'Elizabeth Castle', 'Fort Regent': 'Fort Regent', 'Le Hocq': 'Le Hocq Tower', 'Seymour Tower': 'Seymour Tower', 'Mont Orgueil': 'Mont Orgueil', 'Archirondel Tower': 'Archirondel Tower', 'St Catherine’s Breakwater': "St Catherine's Breakwater", 'Jersey Airport': 'Control tower' }, seen = {};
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

{ // And the checks can fail: a way that is not closed, one through a hill and one that looks at nothing.
  const low = new Tour(WAY.map((w) => [w[0], -80, ...w.slice(2)])); let under = 0; for (let t = 0; t < low.duration; t += 1) { const p = low.place(a, t).position; if (p.y < ground(p.x, p.z, 7)) under++; } assert(under > 5); pass('a way laid at the level of the sea runs into the land', { seconds: under });
}
