// Heights near the pavement, against the plain way of working them out: every edge of every pavement measured. They must be the
// same number to the last bit, or a flight on record would come out differently.
import assert from 'node:assert/strict';
import { onPavement, terrainHeight, naturalHeight, PAVEMENT } from '../physics.js';
import { AIRPORT } from '../src/airport.js';
import { JERSEY } from '../src/jersey.js';
import { shoreHeight } from '../src/shore.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), smooth = (x, a, b) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const inside = (x, z, ring) => { let hit = false; for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) { const a = ring[i], b = ring[j]; if ((a[1] > z) !== (b[1] > z) && x < (b[0] - a[0]) * (z - a[1]) / (b[1] - a[1]) + a[0]) hit = !hit; } return hit; };
const upon = (x, z, p) => inside(x, z, p.points) && !p.holes.some((h) => inside(x, z, h));
const paved = (x, z) => PAVEMENT.some((r) => x >= r.x0 && x <= r.x1 && z >= r.z0 && z <= r.z1) || AIRPORT.pavement.some((p) => { const [x0, z0, x1, z1] = p.bounds; return x >= x0 && x <= x1 && z >= z0 && z <= z1 && upon(x, z, p); });
function away(x, z) {
  let best = Infinity;
  for (const p of AIRPORT.pavement) {
    if (upon(x, z, p)) return 0;
    for (const ring of [p.points, ...p.holes]) for (let i = 0; i < ring.length; i++) { const a = ring[i], b = ring[(i + 1) % ring.length], dx = b[0] - a[0], dz = b[1] - a[1], t = clamp(((x - a[0]) * dx + (z - a[1]) * dz) / Math.max(1e-9, dx * dx + dz * dz), 0, 1); best = Math.min(best, Math.hypot(x - a[0] - dx * t, z - a[1] - dz * t)); }
  }
  for (const r of PAVEMENT) best = Math.min(best, Math.hypot(Math.max(r.x0 - x, 0, x - r.x1), Math.max(r.z0 - z, 0, z - r.z1)));
  return best;
}
const height = (x, z) => { const d = away(x, z); if (d === 0) return 0; const field = Math.hypot(Math.max(-35 - x, 0, x - 450), Math.max(-1880 - z, 0, z + 350)), h = -.34 + (shoreHeight(x, z, naturalHeight(x, z), JERSEY.seaLevel) + .34) * smooth(field, 0, 140); return d >= 120 ? h : h * smooth(d, 0, 120); };

let seed = 7, points = 0, near = 0, wrong = 0; const random = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
const look = (x, z) => { points++; const d = away(x, z); if (d > 0 && d < 120) near++; if (!Object.is(terrainHeight(x, z), height(x, z)) || onPavement(x, z) !== paved(x, z)) { if (!wrong++) console.log('differs at', x, z, terrainHeight(x, z), height(x, z), onPavement(x, z), paved(x, z), d); } };
for (let i = 0; i < 40000; i++) look(-1700 + random() * 2700, -5000 + random() * 5800);
for (let i = 0; i < 5000; i++) look(-7000 + random() * 20000, -14000 + random() * 20000);
// Along every edge and every hole's edge, on it and at small and large distances to both sides, and either side of 120 m.
const beside = (a, b) => { const dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz) || 1; for (const t of [0, .003, .31, .5, .77, 1]) for (const o of [0, 1e-9, .001, .4, 7, 61, 119.999999, 120, 120.000001, 131]) for (const s of [-1, 1]) look(a[0] + dx * t - dz / l * o * s, a[1] + dz * t + dx / l * o * s); };
for (const p of AIRPORT.pavement) for (const ring of [p.points, ...p.holes]) ring.forEach((a, i) => beside(a, ring[(i + 1) % ring.length]));
for (const r of PAVEMENT) { const c = [[r.x0, r.z0], [r.x1, r.z0], [r.x1, r.z1], [r.x0, r.z1]]; c.forEach((a, i) => beside(a, c[(i + 1) % 4])); }
assert.equal(wrong, 0, `${wrong} of ${points} points differ`); assert.ok(near > 10000, 'too few points near the pavement');
console.log(`PASS the ground near the pavement is the same to the last bit at ${points} points, ${near} of them within 120 m of an edge`);
