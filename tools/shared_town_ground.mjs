// Reads float64 (x, z) pairs on standard input and writes five float32 for each: the physics height, the drawn
// terrain on the desktop and on the phone, 1 on the land side of the coastline, 1 on airfield or range pavement.
import { readFileSync } from 'node:fs';
import { drawnGround } from './ground_at.mjs';
import { terrainHeight, onPavement } from '../physics.js';
import { shoreSample } from '../src/shore.js';

const raw = readFileSync(0);
const at = new Float64Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength));
const desktop = drawnGround('desktop'), phone = drawnGround('mobile');
const out = new Float32Array(at.length / 2 * 5);
for (let i = 0; i < at.length / 2; i++) {
  const x = at[i * 2], z = at[i * 2 + 1];
  out.set([terrainHeight(x, z), desktop(x, z), phone(x, z), shoreSample(x, z).land ? 1 : 0, onPavement(x, z) ? 1 : 0], i * 5);
}
process.stdout.write(Buffer.from(out.buffer));
