// The shape of an aircraft's shadow under an even sky, worked out once from its own triangles.
// For a point on the ground a flat piece of aircraft of area A, d above it and r to the side, hides
// A d^2 / (pi (d^2 + r^2)^2) of the light from an even sky. Summing that over the underside, for ten heights
// above the ground, gives ten small pictures that turn from the aircraft's outline into one faint pool.
import * as THREE from '../../../../vendor/three.module.js';

export const SLICES = 10, SIZE = 64, MAP = 96, HIGHEST = 26, SPREAD = 1.3, WIDEST = 9;
const CELLS = 48, NONE = 1000;

// Every triangle that is drawn solid, in the space of `object`, nine numbers each.
export function trianglesOf(object, skip = () => false) {
  object.updateWorldMatrix(true, true);
  const back = object.matrixWorld.clone().invert(), toLocal = new THREE.Matrix4(), v = new THREE.Vector3(), out = [];
  const visit = (o) => {
    if (o !== object && (!o.visible || skip(o))) return;
    const m = Array.isArray(o.material) ? o.material[0] : o.material;
    if (o.isMesh && o.geometry?.attributes.position && !(m?.transparent && !m.depthWrite)) {
      const p = o.geometry.attributes.position, index = o.geometry.index, n = index ? index.count : p.count;
      toLocal.multiplyMatrices(back, o.matrixWorld);
      for (let i = 0; i < n - n % 3; i++) { v.fromBufferAttribute(p, index ? index.getX(i) : i).applyMatrix4(toLocal); out.push(v.x, v.y, v.z); }
    }
    for (const c of o.children) visit(c);
  };
  visit(object);
  return new Float32Array(out);
}

// The lowest height of the shape over each cell of a square of `n` by `n`, NONE where there is no shape.
function underside(tri, centre, half, n) {
  const low = new Float32Array(n * n).fill(NONE), k = n / (2 * half);
  for (let t = 0; t < tri.length; t += 9) {
    const ax = (tri[t] - centre[0] + half) * k - .5, az = (tri[t + 2] - centre[1] + half) * k - .5, bx = (tri[t + 3] - centre[0] + half) * k - .5, bz = (tri[t + 5] - centre[1] + half) * k - .5, cx = (tri[t + 6] - centre[0] + half) * k - .5, cz = (tri[t + 8] - centre[1] + half) * k - .5;
    const put = (x, z, y) => { const i = Math.round(z) * n + Math.round(x); if (x > -.5 && z > -.5 && x < n - .5 && z < n - .5 && y < low[i]) low[i] = y; };
    // The corners are always put in, so that nothing thinner than a cell is lost.
    put(ax, az, tri[t + 1]); put(bx, bz, tri[t + 4]); put(cx, cz, tri[t + 7]);
    const area = (bx - ax) * (cz - az) - (cx - ax) * (bz - az); if (Math.abs(area) < 1e-6) continue;
    for (let z = Math.max(0, Math.ceil(Math.min(az, bz, cz))); z <= Math.min(n - 1, Math.floor(Math.max(az, bz, cz))); z++)
      for (let x = Math.max(0, Math.ceil(Math.min(ax, bx, cx))); x <= Math.min(n - 1, Math.floor(Math.max(ax, bx, cx))); x++) {
        const v = ((x - ax) * (cz - az) - (cx - ax) * (z - az)) / area, w = ((bx - ax) * (z - az) - (x - ax) * (bz - az)) / area;
        if (v >= 0 && w >= 0 && v + w <= 1) put(x, z, tri[t + 1] * (1 - v - w) + tri[t + 4] * v + tri[t + 7] * w);
      }
  }
  return low;
}

const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

// Returns { centre, half, first, ratio, slices, map, extremes }: `slices` is SLICES pictures of SIZE by SIZE holding the
// share of sky hidden, `map` the lowest height over each cell of MAP by MAP, `extremes` the points that can touch first.
export function bake(tri) {
  if (!tri.length) throw new Error('This object has no solid triangles to cast a shadow from.');
  const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
  for (let i = 0; i < tri.length; i++) { const a = i % 3; if (tri[i] < lo[a]) lo[a] = tri[i]; if (tri[i] > hi[a]) hi[a] = tri[i]; }
  const centre = [(lo[0] + hi[0]) / 2, (lo[2] + hi[2]) / 2], half = Math.max(hi[0] - lo[0], hi[2] - lo[2]) / 2 * 1.06;
  const fine = CELLS * 3, low = underside(tri, centre, half, fine);
  // The shape in squares `wide` samples on a side: small for the ground close below, larger further down.
  const cut = (wide) => {
    const n = fine / wide, cell = 2 * half / n, pieces = [];
    for (let z = 0; z < n; z++) for (let x = 0; x < n; x++) {
      let k = 0, y = 0; for (let j = 0; j < wide * wide; j++) { const h = low[(z * wide + (j / wide | 0)) * fine + x * wide + j % wide]; if (h < NONE) { k++; y += h; } }
      if (k) pieces.push((x + .5) * cell - half, (z + .5) * cell - half, y / k, k / (wide * wide) * cell * cell / Math.PI);
    }
    return { cell, pieces };
  }, cuts = [cut(3), cut(6), cut(12)];
  const first = Math.max(.3, -lo[1]), ratio = Math.pow(Math.max(HIGHEST, first * 2) / first, 1 / (SLICES - 1)), slices = new Float32Array(SLICES * SIZE * SIZE);
  for (let s = 0; s < SLICES; s++) {
    const H = first * ratio ** s, E = half + SPREAD * Math.min(H, WIDEST), { cell, pieces } = cuts[s < 2 ? 0 : s < 5 ? 1 : 2];
    for (let z = 0; z < SIZE; z++) for (let x = 0; x < SIZE; x++) {
      const px = ((x + .5) / SIZE * 2 - 1) * E, pz = ((z + .5) / SIZE * 2 - 1) * E; let hidden = 0;
      for (let i = 0; i < pieces.length; i += 4) {
        const d = Math.max(H + pieces[i + 2], cell * .6), a = pieces[i] - px, b = pieces[i + 1] - pz, q = d * d + a * a + b * b; hidden += pieces[i + 3] * d * d / (q * q);
      }
      // Brought to nothing at the edge of the picture, so that the edge cannot be seen.
      slices[(s * SIZE + z) * SIZE + x] = Math.min(1, hidden) * smooth(1, .72, Math.max(Math.abs(px), Math.abs(pz)) / E);
    }
  }
  // Widened by a cell, so the skin's own edge is never taken for ground just below it.
  const raw = underside(tri, centre, half, MAP), map = new Float32Array(raw);
  for (let z = 0; z < MAP; z++) for (let x = 0; x < MAP; x++) for (let j = -1; j < 2; j++) for (let i = -1; i < 2; i++) {
    const a = x + i, b = z + j; if (a >= 0 && b >= 0 && a < MAP && b < MAP) map[z * MAP + x] = Math.min(map[z * MAP + x], raw[b * MAP + a]);
  }
  // Only the outermost of the points in each of a coarse set of cells is tried, which finds the same ones much sooner.
  const extremes = [], few = new Map();
  for (let i = 0; i < tri.length; i += 3) { const key = Math.round(tri[i] * 4) * 1e6 + Math.round(tri[i + 2] * 4) * 1e3 + (tri[i + 1] > 0 ? 1 : 0), was = few.get(key); if (was === undefined || Math.abs(tri[i + 1]) > Math.abs(tri[was + 1])) few.set(key, i); }
  const tried = [...few.values()];
  for (let x = -1; x < 2; x++) for (let y = -1; y < 2; y++) for (let z = -1; z < 2; z++) for (const lean of [.18, .6, 1.6]) {
    if (!x && !y && !z) continue; let best = -1e9, at = 0;
    for (const i of tried) { const d = tri[i] * x * lean + tri[i + 1] * y + tri[i + 2] * z * lean; if (d > best) { best = d; at = i; } }
    if (!extremes.some((e) => e.x === tri[at] && e.y === tri[at + 1] && e.z === tri[at + 2])) extremes.push(new THREE.Vector3(tri[at], tri[at + 1], tri[at + 2]));
  }
  return { centre, half, first, ratio, slices, map, extremes };
}

export function texturesOf(baked) {
  const half = new Uint16Array(baked.slices.length); for (let i = 0; i < half.length; i++) half[i] = THREE.DataUtils.toHalfFloat(baked.slices[i]);
  const pool = new THREE.DataArrayTexture(half, SIZE, SIZE, SLICES);
  pool.format = THREE.RedFormat; pool.type = THREE.HalfFloatType; pool.minFilter = pool.magFilter = THREE.LinearFilter; pool.needsUpdate = true;
  const map = new THREE.DataTexture(baked.map, MAP, MAP, THREE.RedFormat, THREE.FloatType); map.minFilter = map.magFilter = THREE.NearestFilter; map.needsUpdate = true;
  return { pool, map };
}
