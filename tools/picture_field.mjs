// Samples the flight model's own ground on a regular grid for the land painter, so that what is drawn
// is what the wheels and the crash test meet. Writes heights and signed shore distance (land positive).
// Run: node tools/picture_field.mjs OUTDIR
import { mkdirSync, writeFileSync } from 'node:fs';
import { terrainHeight } from '../physics.js';
import { shoreSample } from '../src/shore.js';
const out = process.argv[2] || 'out/bake';
mkdirSync(out, { recursive: true });
const N = 4097, step = 20000 / 4096;
const h = new Float32Array(N * N), s = new Float32Array(N * N);
for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
  const x = -7000 + i * step, z = -14000 + j * step;
  h[j * N + i] = terrainHeight(x, z);
  const r = shoreSample(x, z);
  s[j * N + i] = r.distance === Infinity ? NaN : r.land ? r.distance : -r.distance;
}
writeFileSync(`${out}/h.f32`, Buffer.from(h.buffer));
writeFileSync(`${out}/s.f32`, Buffer.from(s.buffer));
console.log('done', h[0], h[2048 * N + 1436]);
