// Runs the reference functions over a grid for the preview.   node tools/shared_ground_dump.mjs OUT TIDE X Z STEP NX NZ T...
import { readFileSync, writeFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
const home = new URL('../rebuild/shared/ground/', import.meta.url), { unpackWaves, waveAt, shoreAt } = await import(new URL('waves.mjs', home));
const [out, tide, ...rest] = process.argv.slice(2), [x0, z0, step, nx, nz, ...times] = rest.map(Number);
const info = JSON.parse(readFileSync(new URL('waves.json', home))), field = unpackWaves(info, tide, gunzipSync(readFileSync(new URL(`waves/${tide}.bin.gz`, home))));
const data = new Float32Array(nx * nz * (2 * times.length + 7)); let k = 0;
for (const t of times) for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { const w = waveAt(field, x0 + i * step, z0 + j * step, t); data[k++] = w.height; data[k++] = w.foam; }
for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { const s = shoreAt(field, x0 + i * step, z0 + j * step); data.set(s ? [s.arrival, s.depth, ...s.dir, s.growth, s.survives, 1] : [0, 0, 0, 0, 0, 0, 0], k); k += 7; }
writeFileSync(out, data);
