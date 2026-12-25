// What the rebuilt game needs of the first one's packed library and of the traffic models, without the rest of them:
//   rebuild/game/data/sim.json      the name and the size of every asset, which is all the simulation asks of most
//   rebuild/game/data/roofs.bin.gz  how high the buildings stand, for the weapon camera, in tenths of a metre
//   rebuild/game/data/things.*      what is flown at on the ground and at sea, in the library's own format
//   rebuild/game/data/<name>_phone.*  each traffic aircraft without its nearest level
// Run it again after either changes: node tools/game_pack.mjs   (tools/test_game_view.mjs compares)
import { readFileSync, writeFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { Library, buildGeometries, buildMaterials } from '../src/loader.js';
import { Rooftops } from '../src/rooftops.js';

const at = (p) => new URL(`../${p}`, import.meta.url), manifest = JSON.parse(readFileSync(at('assets/library.json'))), binary = readFileSync(at('assets/library.bin'));
const save = (name, data) => { writeFileSync(at(`rebuild/game/data/${name}`), data); console.log(name, data.length, gzipSync(data).length); };
const round = (o) => JSON.stringify(o);

// Parts picked out of a packed file, in the same format with a binary of their own.
const BYTES = { position: 6, normal: 3, uv: 4, color: 3 };
function pick(from, bin, names) {
  const assets = {}, chunks = []; let end = 0;
  const put = (start, length) => { const pad = (4 - length % 4) % 4, was = end; chunks.push(bin.subarray(start, start + length), Buffer.alloc(pad)); end += length + pad; return was; };
  for (const name of names) assets[name] = from.assets[name].map((p) => {
    const o = { ...p }; for (const [key, size] of Object.entries(BYTES)) if (p[key] != null) o[key] = put(p[key], p.vertexCount * size);
    o.index = put(p.index, p.indexCount * p.indexBytes); return o;
  });
  return [assets, Buffer.concat(chunks)];
}

const full = new Library(manifest, new Uint8Array(binary)); const say = console.log; console.log = () => {}; buildMaterials(full, null); buildGeometries(full); console.log = say;
const LEFT = ['bear_prop', 'hind_rotor'], sizes = {};
for (const name of Object.keys(manifest.assets)) if (!LEFT.includes(name)) { const b = full.bounds(name); sizes[name] = [{ bounds: [...b.min.toArray(), ...b.max.toArray()] }]; }

const roofs = {}, grids = []; let cells = 0;
const roofed = new Set(); for (const tier of ['desktop', 'mobile']) for (const block of new Rooftops(full, tier).blocks) {
  if (roofed.has(block.name)) continue; roofed.add(block.name);
  const { columns, tops } = new Rooftops(full, tier).read(block); roofs[block.name] = [cells, columns, tops.length]; cells += tops.length;
  // Rounded up, so that nothing stands higher than it is said to.
  grids.push(Int16Array.from(tops, (v) => (Number.isFinite(v) ? Math.ceil(v * 10) : -32768)));
}
const all = new Int16Array(cells); let n = 0; for (const g of grids) { all.set(g, n); n += g.length; }
save('sim.json', round({ version: 3, assets: sizes, roofs })); save('roofs.bin.gz', gzipSync(Buffer.from(all.buffer), { level: 9 }));

const [things, thingBytes] = pick(manifest, binary, ['target', 'wreck', 'practice_ship']);
const used = new Set(Object.values(things).flat().map((p) => p.material));
save('things.json', round({ version: 3, assets: things, materials: Object.fromEntries([...used].map((m) => [m, { colour: manifest.materials[m].colour, metallic: manifest.materials[m].metallic ?? 0, roughness: manifest.materials[m].roughness ?? .7 }])) })); save('things.bin', thingBytes);
for (const name of ['mig15', 'mi24', 'tu95']) {
  const from = JSON.parse(readFileSync(at(`assets/enemies/${name}.json`))), near = new Set(from.levels.near), keep = Object.keys(from.assets).filter((k) => !near.has(k));
  const [assets, bytes] = pick(from, readFileSync(at(`assets/enemies/${name}.bin`)), keep), only = (o) => Object.fromEntries(Object.entries(o).filter(([k]) => !near.has(k)));
  save(`${name}_phone.json`, round({ version: 3, name, assets, attachments: from.attachments, levels: { far: from.levels.far, middle: from.levels.middle }, materials: from.materials, parts: only(from.parts), pivots: only(from.pivots), scorched: from.scorched })); save(`${name}_phone.bin`, bytes);
}
