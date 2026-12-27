// Writes the plants a phone draws, rebuild/picture/data/plants_phone.bin, from the whole island's: run it after plants.bin, place.json or
// the landmarks' cleared ground change.   node tools/phone_plants.mjs [--check]
import { readFileSync, writeFileSync } from 'node:fs';
import { standing, thinned } from '../rebuild/picture/models.js';
import { PACKS, bareAt } from '../rebuild/picture/landmarks.js';

export const SHARE = .45;
const read = (n) => readFileSync(new URL(`../rebuild/picture/data/${n}`, import.meta.url)), json = (n) => JSON.parse(read(n)), whole = read('plants.bin');
export const cells = () => standing(json('place.json').plants, whole.buffer.slice(whole.byteOffset, whole.byteOffset + whole.length), bareAt(PACKS.flatMap((p) => json(`landmarks_${p}.json`).bare)));
export const wanted = () => Buffer.from(thinned(cells(), SHARE).buffer);
if (process.argv[1]?.endsWith('phone_plants.mjs')) {
  const w = wanted(); if (process.argv.includes('--check')) { if (!w.equals(read('plants_phone.bin'))) { console.log('FAIL plants_phone.bin is out of date'); process.exit(1); } } else writeFileSync(new URL('../rebuild/picture/data/plants_phone.bin', import.meta.url), w);
  console.log('PASS', w.length, 'bytes of', whole.length);
}
