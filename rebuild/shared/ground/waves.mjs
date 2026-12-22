// The swell at a point and a time, from waves.json and waves/<tide>.bin.gz. A shader does the same sums on the same
// fields; this is the plain version to read and to test against.

/** Undo the stored differences. `bytes` is the unzipped file. Returns tiles by "column,row". */
export function unpackWaves(info, tideName, bytes) {
  const tide = info.tides[tideName], side = info.tile + 2, n = side * side, count = tide.tiles.length, planes = [];
  for (let p = 0; p < 8; p++) planes.push(bytes.subarray(p * n * count, (p + 1) * n * count));
  const wide = (low, high) => {
    const out = new Uint16Array(n * count);
    for (let t = 0; t < count; t++) for (let j = 0; j < side; j++) for (let i = 0; i < side; i++) {
      const k = t * n + j * side + i, before = i ? out[k - 1] : j ? out[k - side] : 0; out[k] = before + (low[k] | high[k] << 8);
    } return out;
  };
  const byte = (d) => { const out = new Uint8Array(n * count); for (let k = 0; k < out.length; k++) out[k] = (k % side ? out[k - 1] : 0) + d[k]; return out; };
  return { info, tide, side, index: new Map(tide.tiles.map(([i, j], t) => [`${i},${j}`, t])),
    arrival: wide(planes[0], planes[1]), depth: wide(planes[2], planes[3]), dirX: byte(planes[4]), dirZ: byte(planes[5]), growth: byte(planes[6]), survives: byte(planes[7]) };
}

/** The fields as two texture arrays, one layer a tile. `timing` is RG16UI, arrival and depth exactly as stored: read it
 *  with texelFetch and blend the four cells in the shader, as `shoreAt` does. A half float holds arrival only to a quarter
 *  of a second past 256 s, and these run to 486 s. `rest` is RGBA8: dir x, dir z, growth, survives, and may be filtered. */
export function texelsOf(field) {
  const n = field.arrival.length, timing = new Uint16Array(2 * n), rest = new Uint8Array(4 * n);
  for (let k = 0; k < n; k++) {
    timing[2 * k] = field.arrival[k]; timing[2 * k + 1] = field.depth[k];
    rest[4 * k] = field.dirX[k]; rest[4 * k + 1] = field.dirZ[k]; rest[4 * k + 2] = field.growth[k]; rest[4 * k + 3] = field.survives[k];
  }
  return { timing, rest, shape: [field.side, field.side, n / (field.side * field.side)] };
}

/** Every stored value at a point, blended between four cells; null outside the strip. */
export function shoreAt(field, x, z) {
  const { info, side } = field, u = (x - info.origin[0]) / info.step - .5, v = (z - info.origin[1]) / info.step - .5;
  const ti = Math.floor(u / info.tile), tj = Math.floor(v / info.tile), t = field.index.get(`${ti},${tj}`); if (t === undefined) return null;
  const a = u - ti * info.tile + 1, b = v - tj * info.tile + 1, i = Math.floor(a), j = Math.floor(b), fx = a - i, fz = b - j, k = t * side * side + j * side + i;
  const mix = (p) => (p[k] * (1 - fx) + p[k + 1] * fx) * (1 - fz) + (p[k + side] * (1 - fx) + p[k + side + 1] * fx) * fz, s = info.units;
  const dx = mix(field.dirX) - s.dir.zero, dz = mix(field.dirZ) - s.dir.zero, m = Math.hypot(dx, dz) || 1;
  return { arrival: mix(field.arrival) * s.arrival, depth: (mix(field.depth) - s.depth.zero) * s.depth.scale, dir: [dx / m, dz / m], growth: mix(field.growth) * s.growth, survives: mix(field.survives) * s.survives };
}

const fract = (v) => v - Math.floor(v), clamp = (v, a, b) => Math.min(b, Math.max(a, v)), smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const hash = (i, j) => { let n = (Math.imul(i, 374761393) + Math.imul(j, 668265263)) >>> 0; n = Math.imul(n ^ (n >>> 13), 1103515245) >>> 0; return ((n ^ (n >>> 16)) >>> 0) / 4294967296; };
function noise(x, y) { const i = Math.floor(x), j = Math.floor(y), a = x - i, b = y - j, u = a * a * (3 - 2 * a), v = b * b * (3 - 2 * b); return (hash(i, j) * (1 - u) + hash(i + 1, j) * u) * (1 - v) + (hash(i, j + 1) * (1 - u) + hash(i + 1, j + 1) * u) * v; }

export const SWELL = { height: 2.4, trains: [{ period: 11, share: 1, seed: 3 }, { period: 7.3, share: .5, seed: 71 }], foamLife: 5.5 };

/** Crest height in metres above still water, and foam from 0 to 1, at a point and a time in seconds. */
export function waveAt(field, x, z, time, swell = SWELL) {
  const s = shoreAt(field, x, z); if (!s || s.survives <= 0) return { height: 0, foam: 0, breaking: 0, dir: s?.dir ?? [0, 0], depth: s?.depth ?? 0 };
  // Along the crests of the open sea, so that each front varies from end to end and no two are alike.
  const from = field.info.from * Math.PI / 180, turn = 82.8 * Math.PI / 180, along = x * Math.cos(from - turn) + z * Math.sin(from - turn);
  let height = 0, foam = 0, breaking = 0;
  for (const { period, share, seed } of swell.trains) {
    const late = (noise(x / 210 + seed, z / 210) - .5) * .55 * period, p = (time - s.arrival - late) / period + 1000, n = Math.floor(p), f = p - n;
    const size = (m) => swell.height * share * s.growth * (.45 + .85 * noise(along / 170 + seed * 9.1, m * 1.7));
    // It breaks where it is offered more height than can stand here, and stops once the water behind a bar deepens.
    const shoal = smooth(.35, .7, s.survives / (.78 * Math.max(s.depth, .1))), broken = (m) => shoal * smooth(.7, 1.15, size(m) / (s.survives + 1e-3));
    const stands = (m) => Math.min(size(m), s.survives), peaked = (m) => 1 + 1.6 * clamp(stands(m) / Math.max(s.depth, .3) / .78, 0, 1), low = (m) => stands(m) / (1 + peaked(m));
    const now = broken(n), crest = .5 - .33 * now, rising = f < crest, way = rising ? f / crest : (f - crest) / (1 - crest);
    // The front of a breaking wave is short and steep and its back is long. It rises until `crest` and then falls, and
    // each trough lies halfway between the troughs of the waves either side of it.
    const trough = rising ? (low(n - 1) + low(n)) / 2 * (1 - way) + low(n) * way : low(n) * (1 - way) + (low(n) + low(n + 1)) / 2 * way;
    height += stands(n) * ((1 - Math.cos((rising ? way : 1 - way) * Math.PI)) / 2) ** peaked(n) - trough;
    const since = f < crest ? (f + 1 - crest) * period : (f - crest) * period, left = f < crest ? broken(n - 1) : now;
    foam += share ** .5 * (left * Math.exp(-since / swell.foamLife) * .75 + (now * smooth(crest * .55, crest, f) * (f < crest ? 1 : Math.exp(-(f - crest) * period / .9))) * .7);
    breaking = Math.max(breaking, now * share ** .5);
  }
  return { height, foam: clamp(foam, 0, 1), breaking, dir: s.dir, depth: s.depth };
}
