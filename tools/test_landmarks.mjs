// The landmarks of the rebuilt picture (tools/landmarks, rebuild/picture/landmarks.js): their packs hold together at every
// level, stand in the ground on both, keep to their share of the download, and take the older things they replace away.
// Run: node tools/test_landmarks.mjs [--data DIR] [--land DIR] [--trace] (chained from test_flight.mjs). An empty pack passes. The folders are
// earlier packs and an earlier ground, to see it fail on them; a file the first one lacks is taken from the tree.
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { gunzipSync, gzipSync, inflateSync } from 'node:zlib';
import { PACKS, planes, clearing, bareAt, rocksLeft, buildLandmarkSites } from '../rebuild/picture/landmarks.js';
import { QuietLibrary, withLandmarks } from '../rebuild/game/library.js';
import { Rooftops } from '../src/rooftops.js';
import * as THREE from '../vendor/three.module.js';

const pass = (name, data = {}) => console.log('PASS', name, JSON.stringify(data));
const folder = (flag, usual) => { const i = process.argv.indexOf(flag); return i < 0 ? new URL(usual, import.meta.url) : pathToFileURL(path.resolve(process.argv[i + 1]) + path.sep); };
const own = new URL('../rebuild/picture/data/', import.meta.url), data = folder('--data', '../rebuild/picture/data/'), land = folder('--land', '../rebuild/picture/land/'), read = (n) => readFileSync(new URL(n, existsSync(new URL(n, data)) ? data : own));
const SEA = -82.6, KINDS = 15, SHARE = { desktop: 900e3, phone: 260e3 }, heads = [];

// The ground as the page draws it, read out of its tiles down to a level.
const tiles = new Map();
const tile = (k, i, j) => {
  const key = `${k}_${i}_${j}`; if (tiles.has(key)) return tiles.get(key); const p = new URL(`${key}.tile`, land); let h = null;
  if (existsSync(p)) { const b = readFileSync(p), raw = inflateSync(b.subarray(12, 12 + b.readUInt32LE(0))), d = new Int16Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + 65 * 65 * 2)); h = new Float64Array(65 * 65); let first = 0; for (let r = 0; r < 65; r++) { first += d[r * 65]; let v = first; h[r * 65] = (v & 65535) / 256 - 100; for (let c = 1; c < 65; c++) { v += d[r * 65 + c]; h[r * 65 + c] = (v & 65535) / 256 - 100; } } }
  tiles.set(key, h); return h;
};
const ground = (x, z, deepest) => {
  for (let k = deepest; k >= 0; k--) { const s = 20000 / 2 ** k, i = Math.floor((x + 7000) / s), j = Math.floor((z + 14000) / s), h = tile(k, i, j); if (!h) continue; const u = (x + 7000 - i * s) / s * 64, v = (z + 14000 - j * s) / s * 64, a = Math.min(63, Math.floor(u)), b = Math.min(63, Math.floor(v)), p = u - a, q = v - b; return (h[b * 65 + a] * (1 - p) + h[b * 65 + a + 1] * p) * (1 - q) + (h[b * 65 + 65 + a] * (1 - p) + h[b * 65 + 66 + a] * p) * q; }
  return -Infinity;
};
// The very triangle drawn there, for a level that asks for tiles this fine and makes one square of so many. The phone's are 39 m wide on a tile of 625 m.
const mesh = (x, z, [deepest, step]) => {
  for (let k = deepest; k >= 0; k--) {
    const s = 20000 / 2 ** k, i = Math.floor((x + 7000) / s), j = Math.floor((z + 14000) / s), h = tile(k, i, j); if (!h) continue;
    const w = step === 4 && k >= 6 ? 2 : step, u = (x + 7000 - i * s) / s * 64 / w, v = (z + 14000 - j * s) / s * 64 / w, a = Math.min(64 / w - 1, Math.floor(u)), b = Math.min(64 / w - 1, Math.floor(v)), m = u - a, n = v - b, at = (c, d) => h[(b + d) * w * 65 + (a + c) * w];
    return m + n <= 1 ? at(0, 0) + (at(1, 0) - at(0, 0)) * m + (at(0, 1) - at(0, 0)) * n : at(1, 1) + (at(0, 1) - at(1, 1)) * (1 - m) + (at(1, 0) - at(1, 1)) * (1 - n);
  }
  return -Infinity;
};

for (const side of PACKS) {
  const text = read(`landmarks_${side}.json`), head = JSON.parse(text); heads.push(head);
  for (const tier of ['desktop', 'phone']) {
    const packed = read(`landmarks_${side}${tier === 'phone' ? '_phone' : ''}.bin.gz`), raw = gunzipSync(packed), a = planes(head, raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length), tier);
    assert.equal(a.end, raw.length, `${side} ${tier}: the file is as long as its head says`); const bytes = packed.length + gzipSync(text, { level: 9 }).length; assert(bytes <= SHARE[tier], `${side} ${tier}: ${bytes} bytes`);
    for (const s of head.sites) {
      const { first, corners, ranges } = s.tiers[tier], say = `${s.name}, ${tier}`; assert.equal(ranges.length, tier === 'phone' ? 2 : 3); assert(ranges.at(-1)[1] > 0, `${say}: there is something to draw far off`); let foot = Infinity;
      for (const [from, count] of ranges) for (let i = from; i < from + count; i += 3) {
        const at = [0, 1, 2].map((k) => { const v = a.index[i + k]; assert(v < corners, `${say}: a triangle asks for a corner of another site`); return [0, 1, 2].map((c) => s.at[c] + a.p[(first + v) * 3 + c] / 65535 * s.size[c]); });
        // Each triangle faces the way its corners say, or the page draws a hole.
        const [p, q, r] = at, u = q.map((v, c) => v - p[c]), w = r.map((v, c) => v - p[c]), f = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]], size = Math.hypot(...f); if (size < .02) continue;
        const n = [0, 1, 2].map((c) => [0, 1, 2].reduce((t, k) => t + a.normal[(first + a.index[i + k]) * 3 + c], 0)); assert(n[0] * f[0] + n[1] * f[1] + n[2] * f[2] > 0, `${say}: a face is the wrong way round near ${p.map((v) => v.toFixed(1))}`);
      }
      for (let i = first; i < first + corners; i++) { assert(a.kind[i * 4] < KINDS, `${say}: a kind the page does not know`); const x = s.at[0] + a.p[i * 3] / 65535 * s.size[0], z = s.at[2] + a.p[i * 3 + 2] / 65535 * s.size[2], y = s.at[1] + a.p[i * 3 + 1] / 65535 * s.size[1]; foot = Math.min(foot, y - Math.max(SEA, ground(x, z, tier === 'phone' ? 6 : 7))); }
      // Something of it is under the ground, or under the sea, as this level draws it. That no corner of it floats is for the eye.
      assert(foot < -.3, `${say}: its lowest corner stands ${foot.toFixed(2)} m clear of the ground`);
      const middle = s.reach; assert(middle[0] < middle[1] && middle[1] < middle[2], `${say}: levels in order`);
    }
    // The page's own build of them, without a card: levels follow the distance and end at the last reach.
    const scene = new THREE.Scene(), built = buildLandmarkSites(scene, { packs: [{ head, data: raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length) }], tier }); assert.equal(built.sites.length, head.sites.length);
    for (const s of built.sites) { const [x, y, z] = s.middle, drawn = []; for (const d of [0, ...s.reach.map((r) => r + 1)]) { built.update(new THREE.Vector3(x + d, y, z)); drawn.push(s.mesh.visible ? s.mesh.geometry.drawRange.count : 0); } assert.deepEqual(drawn, [...s.ranges.map((r) => r[1]), 0]); 
      // Coming back, a level is held a little inside the reach where it began, and the finer one is drawn again soon after.
      const at = (d) => { built.update(new THREE.Vector3(x + d, y, z)); return s.level; };
      for (const [k, r] of s.reach.entries()) { assert.equal(at(r + 1), k + 1); assert.equal(at(r * .97), k + 1, 'held just inside'); assert.equal(at(r * .92), k, 'let go further in'); assert.equal(at(r - 1), k, 'and not taken again before the reach'); } }
    pass(`landmarks, ${side}, ${tier}`, { sites: head.sites.length, kB: Math.round(bytes / 1000) });
  }
}

{ // The long breakwater comes ashore. The ground of its narrow neck is lost between the phone's wide squares, so what is walked on here is
  // the landmark or the ground, whichever is higher, on each level's own triangles near and far.
  const head = heads[PACKS.indexOf('east')], s = head.sites.find((q) => /Breakwater/.test(q.name)), faults = [], said = {};
  // From the arm to the hill: by the sea wall, by the car park, and down the bay's side. Then the slip.
  const WAYS = [
    [[-143.7, -12262.3], [-162, -12236], [-189, -12193], [-194, -12135], [-192.5, -12115], [-222, -12057], [-230, -12040], [-237, -12012]],
    [[-137, -12258], [-156, -12231], [-182, -12190], [-184, -12148], [-184, -12121], [-172, -12105], [-160, -12084], [-150, -12064], [-134, -12028]],
    [[-174.5, -12165], [-173, -12139], [-168, -12119], [-161, -12105], [-146.5, -12078], [-138, -12050]],
  ];
  const SLIP = [[-173.4, -12150], [-175, -12165], [-172.5, -12180], [-168.5, -12193]], GROUNDS = { desktop: [[[7, 1]], [[7, 1], [4, 2]], [[4, 2]]], phone: [[[6, 4], [4, 4]], [[4, 4]]] };
  const along = (line) => line.slice(1).flatMap((q, i) => { const p = line[i], n = Math.ceil(Math.hypot(q[0] - p[0], q[1] - p[1]) / .5); return Array.from({ length: n }, (_, k) => [p[0] + (q[0] - p[0]) * k / n, p[1] + (q[1] - p[1]) * k / n]); });
  const minus = (a, b) => a.map((v, c) => v - b[c]), area = ([p, q, r]) => { const u = minus(q, p), v = minus(r, p); return Math.hypot(u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]) / 2; };
  for (const tier of ['desktop', 'phone']) {
    const raw = gunzipSync(read(`landmarks_east${tier === 'phone' ? '_phone' : ''}.bin.gz`)), a = planes(head, raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length), tier), { first, ranges } = s.tiers[tier];
    const corner = (v) => [0, 1, 2].map((c) => s.at[c] + a.p[(first + v) * 3 + c] / 65535 * s.size[c]);
    for (const [k, [from, count]] of ranges.entries()) for (const seen of GROUNDS[tier][k]) {
      const name = `${tier}, level ${k + 1}, ground in squares of ${Math.round(20000 / 2 ** Math.min(5, seen[0]) / 64 * seen[1])} m`, cells = new Map(), sides = new Map();
      for (let i = from; i < from + count; i += 3) {
        const t = [0, 1, 2].map((c) => corner(a.index[i + c])), [p, q, r] = t; if (Math.min(p[2], q[2], r[2]) > -11990 || Math.max(p[2], q[2], r[2]) < -12270) continue;
        for (const [u, v] of [[p, q], [q, r], [r, p]]) { const w = [u, v].map((c) => c.map((n) => Math.round(n * 12)).join()).sort().join(' '); sides.set(w, [...(sides.get(w) || []), [u, v, t]]); }
        if (Math.abs((q[0] - p[0]) * (r[2] - p[2]) - (q[2] - p[2]) * (r[0] - p[0])) < .02) continue;
        for (let i = Math.floor(Math.min(p[0], q[0], r[0]) / 4); i <= Math.max(p[0], q[0], r[0]) / 4; i++) for (let j = Math.floor(Math.min(p[2], q[2], r[2]) / 4); j <= Math.max(p[2], q[2], r[2]) / 4; j++) { const c = `${i},${j}`; if (!cells.has(c)) cells.set(c, []); cells.get(c).push(t); }
      }
      const stone = (x, z) => {
        let best = -Infinity;
        for (const [p, q, r] of cells.get(`${Math.floor(x / 4)},${Math.floor(z / 4)}`) || []) {
          const d = (q[0] - p[0]) * (r[2] - p[2]) - (q[2] - p[2]) * (r[0] - p[0]), m = ((x - p[0]) * (r[2] - p[2]) - (z - p[2]) * (r[0] - p[0])) / d, n = ((q[0] - p[0]) * (z - p[2]) - (q[2] - p[2]) * (x - p[0])) / d;
          if (m > -1e-3 && n > -1e-3 && m + n < 1.001) best = Math.max(best, p[1] + m * (q[1] - p[1]) + n * (r[1] - p[1]) - SEA);
        }
        return best;
      };
      const soil = (x, z) => mesh(x, z, seen) - SEA, top = (x, z) => Math.max(0, soil(x, z), stone(x, z)); let lowest = Infinity, step = 0, over = -Infinity, open = 0; const where = [];
      for (const line of WAYS) { let last = null; for (const [x, z] of along(line)) { const y = top(x, z); lowest = Math.min(lowest, y); if (last !== null && Math.abs(y - last) > step) { step = Math.abs(y - last); where[0] = ['step', x, z, last, y].map((v) => v.toFixed?.(1) ?? v); } last = y; } }
      for (const [x, z] of along(SLIP)) over = Math.max(over, soil(x, z) - Math.max(-9, stone(x, z)));
      // An edge that belongs to one face only, out of the ground and the sea, with nothing beyond it at its height: a shell cut off in the open.
      for (const same of sides.values()) {
        if (same.length > 1) continue; const [[p, q, t]] = same, [x, up, z] = p.map((v, c) => (v + q[c]) / 2), y = up - SEA, long = Math.hypot(...minus(p, q)); if (area(t) < 1.5 || long < .6 || z < -12262 || y < .3 || y < soil(x, z) + .3) continue; let held = 0;
        for (let n = 0; n < 8; n++) if (top(x + .35 * Math.cos(n * Math.PI / 4), z + .35 * Math.sin(n * Math.PI / 4)) > y - .3) held++;
        if (held < 7) { open += long; where.push([x, z, y, long].map((v) => +v.toFixed(1))); }
      }
      said[name] = [lowest, step, over, open].map((v) => +v.toFixed(2)); if (process.argv.includes('--trace')) console.log(name, said[name], JSON.stringify(where.slice(0, 30)));
      if (!(lowest > 2.5)) faults.push(`${name}: ${lowest.toFixed(1)} m above the sea at the lowest on the way ashore`);
      if (!(step < .3)) faults.push(`${name}: a step of ${step.toFixed(1)} m on the way ashore`);
      if (!(over < -.2)) faults.push(`${name}: the ground stands ${over.toFixed(1)} m over the slip`);
      if (!(open < .1)) faults.push(`${name}: ${open.toFixed(1)} m of edges cut off in the open`);
    }
  }
  assert(!faults.length, `the breakwater does not meet the shore. ${faults.join('; ')}`); pass('the breakwater runs on to the land', { 'lowest, highest step, ground over the slip, open edges, m': said });
}

{ // The town's own buildings, the plants and the rocks give way where a pack says so, and nowhere else.
  const gone = clearing([[10, 10], [-3.9, 7]]); assert(gone(10.3, 10) && gone(-4.1, 7.1)); assert(!gone(12, 10) && !clearing([])(0, 0)); assert(bareAt([[0, 0, 5]])(3, 3) && !bareAt([[0, 0, 5]])(4, 4));
  const rocks = new Float32Array([1, 0, 1, 2, 0, 3, 9, 0, 9, 2, 0, 4]).buffer; assert.deepEqual([...new Float32Array(rocksLeft(rocks, [[0, 0, 5]]))], [9, 0, 9, 2, 0, 4]); assert.equal(rocksLeft(rocks, []), rocks);
  const head = JSON.parse(read('town.json')).houses, raw = gunzipSync(read('town.bin.gz')), h = new Float32Array(raw.buffer.slice(raw.byteOffset + head.at, raw.byteOffset + head.at + head.shape[0] * 40)); let missing = 0;
  for (const [x, z] of heads.flatMap((p) => p.clear)) { const at = clearing([[x, z]]); let hit = false; for (let i = 0; i < h.length && !hit; i += 10) hit = at(h[i], h[i + 1]); if (!hit) missing++; } assert.equal(missing, 0, 'every building a landmark clears is still in the town: build the pack again'); pass('ordinary buildings give way', { cleared: heads.flatMap((p) => p.clear).length });
}

{ // The weapon camera is told of the new roofs and not of the old ones they replace.
  const old = () => new QuietLibrary({ assets: { landmark_0: [{ bounds: [0, -80, 0, 12, -60, 12] }], landmark_9: [{ bounds: [100, -80, 0, 112, -60, 12] }] }, roofs: { landmark_0: [0, 5, 25], landmark_9: [0, 5, 25] } }, new Int16Array(25).fill(-600));
  const pretend = { removes: ['landmark_0'], sites: [{ at: [0, -82, 0], size: [6, 30, 6], roof: { columns: 4, tops: Array(16).fill(-520) } }] }, roofs = new Rooftops(withLandmarks(old(), [pretend]));
  assert.equal(roofs.height(3, 3), -52); assert.equal(roofs.height(106, 6), -60); assert.equal(new Rooftops(old()).height(3, 3), -60);
  for (const h of heads) { const r = new Rooftops(withLandmarks(new QuietLibrary({ assets: {}, roofs: {} }, new Int16Array(0)), [h])); for (const s of h.sites) { let top = -Infinity; for (let i = 0; i <= 40; i++) for (let j = 0; j <= 40; j++) top = Math.max(top, r.height(s.at[0] + s.size[0] * i / 40, s.at[2] + s.size[2] * j / 40)); assert(top > s.at[1] + s.size[1] - 1.5, `${s.name}: the weapon camera is told of its top`); } }
  const sim = JSON.parse(readFileSync(new URL('../rebuild/game/data/sim.json', import.meta.url))); for (const n of heads.flatMap((h) => h.removes)) assert(Object.hasOwn(sim.assets, n), `${n} is one of the older shapes`);
  pass('the weapon camera clears what is drawn');
}
