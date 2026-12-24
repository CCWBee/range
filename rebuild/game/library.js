// The packed models the simulation still reads: what is flown at, thrown and thrown off, and the roofs its weapon camera keeps
// clear of. None of them is drawn here, so no texture is fetched, and each is unpacked only when something first asks for it.
import { Library, buildMaterials, buildGeometries } from '../../src/loader.js';
import * as THREE from '../../vendor/three.module.js';

const MAPS = /Map$|^map$/;
export class QuietLibrary extends Library {
  constructor(manifest, binary) {
    const plain = Object.fromEntries(Object.entries(manifest.materials || {}).map(([name, m]) => [name, Object.fromEntries(Object.entries(m).filter(([key]) => !MAPS.test(key)))]));
    super({ ...manifest, materials: plain }, binary); this.packed = this.manifest.assets || {}; buildMaterials(this, null);
  }
  has(name) { return Object.hasOwn(this.packed, name); }
  parts(name) {
    if (!this.geometries[name] && this.has(name)) { const all = this.manifest.assets; this.manifest.assets = { [name]: this.packed[name] }; buildGeometries(this); this.manifest.assets = all; }
    return super.parts(name);
  }
  // Read off the packing, so that asking how large something is does not unpack it.
  bounds(name) {
    if (!this.has(name)) return super.bounds(name);
    const box = new THREE.Box3(); for (const { bounds: b } of this.packed[name]) box.union(new THREE.Box3(new THREE.Vector3(b[0], b[1], b[2]), new THREE.Vector3(b[3], b[4], b[5]))); return box;
  }
}

export async function openLibrary(base = new URL('../../assets/', import.meta.url).href) {
  const get = async (name) => { const r = await fetch(base + name); if (!r.ok) throw new Error(`${name} did not arrive (${r.status})`); return r; };
  const [manifest, binary] = await Promise.all([get('library.json').then((r) => r.json()), get('library.bin').then((r) => r.arrayBuffer())]);
  return new QuietLibrary(manifest, new Uint8Array(binary));
}
