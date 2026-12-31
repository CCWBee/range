// What the simulation asks of a library of models, without the models: which there are, how large they are, and how high the
// buildings stand for the weapon camera. Its meshes are empty, since here only their places and turns are read; what is seen
// of them is drawn by fight.js. The files are written by tools/game_pack.mjs.
import * as THREE from '../../vendor/three.module.js';
import { unpack } from '../picture/town.js';
import { loadLandmarkHeads } from '../picture/landmarks.js';

export class QuietLibrary {
  constructor(manifest, heights) { this.manifest = manifest; this.heights = heights; this.textures = {}; }
  has(name) { return name === 'brimstone' || Object.hasOwn(this.manifest.assets, name); }
  parts() { return []; }
  texture() { return null; }
  pivot() { return null; }
  asset(name) { const g = new THREE.Group(); g.name = name; return g; }
  bounds(name) { if (!Object.hasOwn(this.manifest.assets, name)) return null; const b = this.manifest.assets[name][0].bounds; return new THREE.Box3(new THREE.Vector3(b[0], b[1], b[2]), new THREE.Vector3(b[3], b[4], b[5])); }
  // The grid src/rooftops.js would read off the building itself, or nothing where it has none. Tenths of a metre.
  roofs(name) {
    if (this.own?.has(name)) return this.own.get(name); if (!Object.hasOwn(this.manifest.roofs, name)) return null; const [from, columns, count] = this.manifest.roofs[name];
    return { columns, tops: Float32Array.from(this.heights.subarray(from, from + count), (v) => (v === -32768 ? -Infinity : v / 10)) };
  }
}

export async function openLibrary(base = new URL('./data/', import.meta.url).href) {
  const [manifest, heights] = await Promise.all([fetch(`${base}sim.json`).then((r) => { if (!r.ok) throw new Error(`sim.json did not arrive (${r.status})`); return r.json(); }), unpack(`${base}roofs.bin.gz`)]);
  return new QuietLibrary(manifest, new Int16Array(heights));
}

// The landmarks of the picture (rebuild/picture/landmarks.js) stand in the library with their own sizes and roofs, in the place
// of the older shapes they name, so that the weapon camera clears what is drawn.
export function withLandmarks(library, heads) {
  const assets = { ...library.manifest.assets }; library.own = new Map();
  for (const name of heads.flatMap((h) => h.removes)) delete assets[name];
  heads.forEach((head, i) => head.sites.forEach((s, k) => {
    const name = `landmark_drawn_${i}_${k}`; assets[name] = [{ bounds: [...s.at, ...s.at.map((v, c) => v + s.size[c])] }];
    library.own.set(name, { columns: s.roof.columns, tops: Float32Array.from(s.roof.tops, (v) => (v === null ? -Infinity : v / 10)) });
  }));
  library.manifest = { ...library.manifest, assets }; return library;
}
export const openDrawnLibrary = async () => withLandmarks(...await Promise.all([openLibrary(), loadLandmarkHeads(new URL('../picture/data/', import.meta.url).href)]));
