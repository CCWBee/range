// St Ouen's, St Brelade's and St Aubin's bays are open sand: in the data the page loads, nothing seaward of the shore may stand
// above low water in them but sand at the beach's own slope and rock the map has. Reads the painted tiles' heights at every depth
// of the tree and the broken blocks. tools/test_bays.py reads the shore maps, which are pictures.
//   node tools/test_bays.mjs [folder with land/ and data/]      (chained from tools/test_flight.mjs)
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { gunzipSync, inflateSync } from 'node:zlib';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { terrainHeight } from '../physics.js';
import { shoreSample } from '../src/shore.js';
import { OPEN_BAYS } from '../rebuild/picture/sea.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), given = process.argv[1]?.endsWith('test_bays.mjs') && process.argv[2], from = given ? path.resolve(given) : path.join(root, 'rebuild/picture');
const SEA = -82.6, LOW = SEA - .6, N = 65, { bays, tower, deep, haven } = JSON.parse(readFileSync(path.join(root, 'tools/bays.json')));
const inside = (p, x, z) => { let odd = false; for (let i = 0, j = p.length - 1; i < p.length; j = i++) if ((p[i][1] > z) !== (p[j][1] > z) && x < (p[j][0] - p[i][0]) * (z - p[i][1]) / (p[j][1] - p[i][1]) + p[i][0]) odd = !odd; return odd; };
const off = (p, x, z) => { let best = Infinity; for (let i = 0, j = p.length - 1; i < p.length; j = i++) { const [ax, az] = p[j], dx = p[i][0] - ax, dz = p[i][1] - az, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / Math.max(1e-9, dx * dx + dz * dz))); best = Math.min(best, Math.hypot(x - ax - t * dx, z - az - t * dz)); } return best; };
const bayOf = (x, z) => Object.keys(bays).find((k) => inside(bays[k].edge, x, z));
// Rock the map has: each small closed coastline, by its number.
const mapped = []; for (const f of JSON.parse(gunzipSync(readFileSync(path.join(root, 'rebuild/shared/town/extract.json.gz')))).land) if (f.t.natural === 'coastline' && f.closed) { const p = Array.isArray(f.p[0][0]) ? f.p[0] : f.p, xs = p.map((q) => q[0]), zs = p.map((q) => q[1]); if (Math.max(...xs) - Math.min(...xs) < 1000 && p.some(([x, z]) => bayOf(x, z))) mapped.push({ id: f.id, p, box: [Math.min(...xs) - 40, Math.min(...zs) - 40, Math.max(...xs) + 40, Math.max(...zs) + 40] }); }
// Why something may stand here: it is the last few steps of the mapped land itself (a pier's edge), the mapped rock it belongs
// to, the tower's rock, or the foot of a cliff. Nothing otherwise.
function reason(x, z, e) {
  if (e < 8) return 'edge';
  if (Math.hypot(x - tower[0], z - tower[1]) < 82) return 'tower';
  for (const m of mapped) if (x > m.box[0] && z > m.box[1] && x < m.box[2] && z < m.box[3] && (inside(m.p, x, z) || off(m.p, x, z) < 40)) return m.id;
  if (e < 45) for (let a = 0; a < 16; a++) { const u = x + 62 * Math.cos(a * Math.PI / 8), v = z + 62 * Math.sin(a * Math.PI / 8); if (terrainHeight(u, v) > SEA + 8) return 'cliff'; }
  return null;
}
// The forts' islets are drawn to the map's own line, so what stands of them is counted inside it.
const FORTS = [2957283, 2957292], stands = {};
const wrong = {}, kept = {}; let seen = 0;
// Before the walls of the big harbour nothing stands at all, not even sand; in the small one no pit is cut into the bed beside a pier.
let slab = 0, pits = 0, bed = 0; const where = {}, fromPier = (x, z) => Math.min(...haven.piers.map((p) => off([p[0], p[1], p[0]], x, z)));
const look = (what, x, z, y) => {
  if (inside(deep.edge, x, z) && y > LOW) { slab++; where.slab = [Math.round(x), Math.round(z), +(y - SEA).toFixed(1)]; }
  if (what !== 'block' && +what.slice(6) > 4 && inside(haven.edge, x, z) && fromPier(x, z) < 40) { bed++; if (y < SEA + .3) { pits++; where.pit = [Math.round(x), Math.round(z), +(y - SEA).toFixed(1)]; } }
  if (what === 'level 5' && y > SEA + 1) for (const m of mapped) if (FORTS.includes(m.id) && x > m.box[0] && z > m.box[1] && x < m.box[2] && z < m.box[3] && inside(m.p, x, z)) stands[m.id] = (stands[m.id] || 0) + 1;
  const bay = bayOf(x, z); if (!bay) return; const s = shoreSample(x, z), e = s.distance; if (s.land && e < 1e4) return; seen++;
  if (y < LOW || what !== 'block' && e < 200 && y < SEA + 3.0 - .025 * e) return;
  // The survey itself stands high along some of the shore, on the sea's side of the mapped line.
  if (what !== 'block' && y < terrainHeight(x, z) + 1) return;
  const why = reason(x, z, e); if (why) { kept[why] = (kept[why] || 0) + 1; return; }
  const w = (wrong[bay] ||= {})[what] ||= { n: 0, most: -Infinity }; w.n++; if (y - SEA > w.most) { w.most = +(y - SEA).toFixed(1); w.at = [Math.round(x), Math.round(z)]; }
};
const land = path.join(from, 'land'); let tiles = 0;
for (const f of readdirSync(land)) {
  const m = /^(\d)_(\d+)_(\d+)\.tile$/.exec(f); if (!m) continue;
  const s = 20000 / (1 << m[1]), x0 = -7000 + m[2] * s, z0 = -14000 + m[3] * s; if (!Object.values(bays).some(({ edge }) => edge.some(([x]) => x >= x0) && edge.some(([x]) => x <= x0 + s) && edge.some(([, z]) => z >= z0) && edge.some(([, z]) => z <= z0 + s))) continue;
  tiles++; const b = readFileSync(path.join(land, f)), raw = inflateSync(b.subarray(12, 12 + b.readUInt32LE(0))), row = new Uint16Array(N);
  for (let j = 0, first = 0; j < N; j++) { first = first + raw.readInt16LE(j * N * 2) & 65535; let v = first; for (let i = 0; i < N; i++) { if (i) v = v + raw.readInt16LE((j * N + i) * 2) & 65535; look(`level ${m[1]}`, x0 + i / 64 * s, z0 + j / 64 * s, v / 256 - 100); } }
}
const file = path.join(from, 'data/rocks.bin'), r = existsSync(file) && readFileSync(file); assert(r, 'the blocks are there'); for (let i = 0; i < r.length; i += 24) look('block', r.readFloatLE(i), r.readFloatLE(i + 8), r.readFloatLE(i + 4) + r.readFloatLE(i + 12) * .4);
assert(tiles > 40 && seen > 1e5, `enough was read: ${tiles} tiles, ${seen} points`);
console.log(`${Object.keys(wrong).length ? 'FAIL' : 'PASS'} no unmapped rock above low water in the three bays`, JSON.stringify({ tiles, points: seen, kept }), Object.keys(wrong).length ? JSON.stringify(wrong) : '');
assert.deepEqual(wrong, {}, 'unmapped rock in an open bay');
assert(bed > 100, `the bed by the piers was read: ${bed}`); console.log(`${slab || pits ? 'FAIL' : 'PASS'} deep water before the harbour walls, and a whole bed round the piers`, JSON.stringify({ slab, pits, bed, ...where })); assert(!slab && !pits, 'the ground by the harbour walls');
// The sea is told where the bays are by a box each: it has to hold the whole of its bay.
for (const [k, [x, z, a, b]] of Object.keys(bays).map((k, i) => [k, OPEN_BAYS[i]])) for (const [u, v] of bays[k].edge) assert(Math.abs(u - x) < a + 60 && Math.abs(v - z) < b + 60, `the sea's box for ${k} misses ${u}, ${v}`);
console.log('PASS the sea knows the three bays');
assert(kept.tower > 20 && FORTS.every((id) => stands[id] > 40), `the mapped rocks are still there: ${JSON.stringify(stands)}`); console.log('PASS the mapped rocks are still there', JSON.stringify(stands));
