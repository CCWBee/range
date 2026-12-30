// The cars in the town's four road tunnels: under the ground where the road is, at its height at both mouths, and never on top of the hill.
// Also what is drawn of them there, by the page's own shaders, the ground round the cuttings, and the street lamps by the harbour.
// Run: node tools/test_tunnels.mjs [--data DIR --land DIR] (chained from test_flight.mjs). The folders are an older town and ground, to see it fail on them.
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { gunzipSync, inflateSync } from 'node:zlib';
import { pathToFileURL } from 'node:url';
import { Land } from '../rebuild/picture/land.js';
import { buildCars } from '../rebuild/picture/lights.js';
import { column } from '../rebuild/shared/town/reference.mjs';
import { terrainHeight } from '../physics.js';
import * as THREE from '../vendor/three.module.js';
import { shader } from './glsl_run.mjs';

const flag = (n) => { const i = process.argv.indexOf(n); return i < 0 ? null : process.argv[i + 1]; }, folder = (n, own) => (flag(n) ? pathToFileURL(path.resolve(flag(n)) + path.sep) : new URL(own, import.meta.url));
const data = folder('--data', '../rebuild/picture/data/'), base = folder('--land', '../rebuild/picture/land/'), town = new URL('../rebuild/shared/town/', import.meta.url);
let failed = 0; const check = (name, ok, said) => { if (!ok) failed++; console.log(ok ? 'PASS' : 'FAIL', name, JSON.stringify(said)); };
const SEA = -82.6, N = 65;

// The rounds the cars drive, as the page unpacks them.
const head = JSON.parse(readFileSync(new URL('town.json', data))), all = JSON.parse(readFileSync(new URL('town.json', town))), b = gunzipSync(readFileSync(new URL('roads.bin.gz', data))), n = head.roads.shape[2], raw = new Uint16Array(n * 4);
for (let c = 0; c < 4; c++) { let v = 0; for (let i = 0; i < n; i++) { v = v + b[c * n + i] + b[(4 + c) * n + i] * 256 & 65535; raw[i * 4 + c] = v; } }
const row = (i) => ({ x: raw[i * 4] / 65535 * 20000 - 7000, y: raw[i * 4 + 1] / 256 - 100, z: raw[i * 4 + 2] / 65535 * 20000 - 14000, h: raw[i * 4 + 3] / 65535 * Math.PI * 2 });
const table = gunzipSync(readFileSync(new URL('traffic.bin.gz', town))), rows = table.buffer.slice(table.byteOffset, table.byteOffset + table.length), start = column(all.traffic, rows, 'start'), count = column(all.traffic, rows, 'count');
const rounds = new Map(); start.forEach((s, i) => rounds.set(s, count[i]));
const cars = { start, count, ...Object.fromEntries(['phase', 'kind', 'lamp'].map((f) => [f, column(all.traffic, rows, f)])) };

// The ground as each level draws it: the very triangles, with the pieces that stand in for squares.
const level = (coarse, L = 6) => {
  const land = new Land(new THREE.Scene(), base.href, { coarse }), made = new Map(); land.index = JSON.parse(readFileSync(new URL('index.json', base)));
  const tile = (key) => {
    if (made.has(key)) return made.get(key); const f = readFileSync(new URL(`${key}.tile`, base)), d = inflateSync(f.subarray(12, 12 + f.readUInt32LE(0))), h = new Float32Array(N * N + 4 * N); let first = 0;
    for (let j = 0; j < N; j++) { first = first + d.readInt16LE(j * N * 2) & 65535; let v = first; h[j * N] = v / 256 - 100; for (let i = 1; i < N; i++) { v = v + d.readInt16LE((j * N + i) * 2) & 65535; h[j * N + i] = v / 256 - 100; } }
    const cut = land.cut?.(key, L), q = (cut ? cut.position : land.position).array, x = (cut ? cut.index : coarse ? L > 5 ? land.middle : land.rough : land.fine).array, heights = [...h, ...(cut?.h ?? [])], cells = new Map();
    for (let t = 0; t < x.length; t += 3) {
      const p = [0, 1, 2].map((k) => [q[x[t + k] * 3] * 64, q[x[t + k] * 3 + 2] * 64, heights[x[t + k]]]); if (p.some((_, k) => x[t + k] >= N * N && x[t + k] < N * N + 4 * N)) continue;
      const lo = [0, 1].map((k) => Math.floor(Math.min(...p.map((c) => c[k])) + 1e-3)), hi = [0, 1].map((k) => Math.floor(Math.max(...p.map((c) => c[k])) - 1e-3));
      for (let i = lo[0]; i <= hi[0]; i++) for (let j = lo[1]; j <= hi[1]; j++) { const k = j * 64 + i; if (!cells.has(k)) cells.set(k, []); cells.get(k).push(p); }
    }
    made.set(key, cells); return cells;
  };
  return (x, z) => {
    const s = 20000 / 2 ** L, i = Math.floor((x + 7000) / s), j = Math.floor((z + 14000) / s), u = (x + 7000 - i * s) / s * 64, v = (z + 14000 - j * s) / s * 64; let best = null, near = -1e-3;
    for (const [a, c, e] of tile(`${L}_${i}_${j}`).get(Math.min(63, Math.floor(v)) * 64 + Math.min(63, Math.floor(u))) || []) {
      const d = (c[0] - a[0]) * (e[1] - a[1]) - (c[1] - a[1]) * (e[0] - a[0]), m = ((u - a[0]) * (e[1] - a[1]) - (v - a[1]) * (e[0] - a[0])) / d, k = ((c[0] - a[0]) * (v - a[1]) - (c[1] - a[1]) * (u - a[0])) / d, w = Math.min(m, k, 1 - m - k);
      if (w > near) { near = w; best = a[2] + m * (c[2] - a[2]) + k * (e[2] - a[2]); }
    }
    return best;
  };
};
const desktop = level(false), phone = level(true), levels = { desktop, phone }, far = { ...levels, 'desktop from afar': level(false, 5), 'phone from afar': level(true, 5) }, round2 = (v) => +v.toFixed(2);

// The line of each tunnel on the map.
const TUNNELS = { 'Fort Regent': [[3174.24, -6213.65], [3288.63, -6393.28]], 'the harbour road west': [[2938.38, -5906.96], [2975.59, -5959.19]], 'the harbour road east': [[2981.23, -5955.65], [2942.69, -5903.41]], 'the Esplanade': [[2858.17, -5862.01], [2866.64, -5835.74]] };
const frame = ([a, c]) => { const long = Math.hypot(c[0] - a[0], c[1] - a[1]), u = [(c[0] - a[0]) / long, (c[1] - a[1]) / long]; return { long, to: (p) => ({ t: (p.x - a[0]) * u[0] + (p.z - a[1]) * u[1], s: -(p.x - a[0]) * u[1] + (p.z - a[1]) * u[0], way: Math.abs(Math.cos(p.h) * u[0] + Math.sin(p.h) * u[1]) }), at: (t, s) => [a[0] + u[0] * t - u[1] * s, a[1] + u[1] * t + u[0] * s] }; };
const follow = (f, see) => { for (const [from, many] of rounds) for (let i = 0; i < many; i++) { const p = row(from + i), q = row(from + (i + 1) % many), at = f.to(p); see(p, at, q, f.to(q), from + i); } };

for (const [name, line] of Object.entries(TUNNELS)) {
  const f = frame(line), fort = name === 'Fort Regent', most = { over: -99, step: 0, apart: { desktop: 0, phone: 0 } }; let inside = 0, before = 0, along = 0, thin = 99;
  follow(f, (p, a, q, c) => {
    const reach = fort ? 60 : 20; if (a.t < -reach || a.t > f.long + reach || (fort && a.way < (a.t > 0 && a.t < f.long ? .9 : .75)) || Math.abs(a.s) > (fort && a.t > 0 && a.t < f.long ? 3.2 : 9)) return; if (a.way > .9 && a.t > 0 && a.t < f.long && Math.abs(a.s) < 3.2) along++;
    const far = Math.hypot(q.x - p.x, q.z - p.z); if (far > .5) most.step = Math.max(most.step, (Math.abs(q.y - p.y) - .1) / far);
    // The road goes in at a face, which stands a few metres out from the map's line at the east end.
    const under = a.t > 0 && a.t < f.long, near = !under && !(fort && a.t > f.long && a.t < f.long + 5);
    if (under) { inside++; if (fort) thin = Math.min(thin, desktop(p.x, p.z) - p.y, phone(p.x, p.z) - p.y); }
    if (near || !fort) { before++; for (const [k, g] of Object.entries(levels)) { const d = p.y - g(p.x, p.z); if (Math.abs(d) > Math.abs(most.apart[k])) most.apart[k] = d; } }
  });
  if (fort) check('every car under Fort Regent has the hill over its roof, from one mouth to the other', inside > 800 && thin > 6.4, { points: inside, 'least hill over the road, m': round2(thin) });
  check(`cars at the mouths of ${name} stand on the ground that is drawn`, before > 20 && Object.values(most.apart).every((d) => Math.abs(d) < .35), { points: before, 'of them along it': along, 'furthest off it, m': { desktop: round2(most.apart.desktop), phone: round2(most.apart.phone) } });
  check(`no car jumps on its way through ${name}`, most.step < .13, { 'steepest step': round2(most.step) });
}

{ // The roads round the harbour, whose ground was drawn lower than the survey they were measured on. Its quays are paved a little above the ground.
  // A few points stand on a slope so steep that a hand's breadth along it is a metre up.
  let seen = 0, high = 0, most = 0, low = 0;
  for (const [from, many] of rounds) for (let i = 0; i < many; i++) { const p = row(from + i); if (p.x < 2880 || p.x > 3910 || p.z < -6180 || p.z > -5800) continue; seen++; const g = desktop(p.x, p.z), d = p.y - Math.max(g, Math.min(p.y, SEA + 3.46)); most = Math.max(most, d); if (d > .35) high++; if (g - p.y > .35) low++; }
  check('the cars round the harbour stand on what is drawn', seen > 2500 && high < 12 && most < 1.7 && low < 6, { points: seen, 'over it': high, 'most, m': round2(most), 'under it': low });
}

{ // The mouths are open, the hill is whole behind them, and the aircraft still meets it.
  const f = frame(TUNNELS['Fort Regent']), closed = [], bare = [], through = [];
  for (const [face, out] of [[0, -1], [217, 1]]) for (const [k, g] of Object.entries(far)) {
    const road = g(...f.at(face + out * 3, 0));
    for (let o = .3; o < 24; o += 1.7) for (let s = -3.9; s < 4; s += 1.3) { const y = g(...f.at(face + out * o, s)); if (Math.abs(y - road) > 1) closed.push([k, face, round2(o), round2(s), round2(y - road)]); }
    for (let s = -4; s < 4.1; s += 1) if (!(g(...f.at(face - out * .3, s)) - road > 6.4)) bare.push([k, face, s, round2(g(...f.at(face - out * .3, s)) - road)]);
  }
  check('nothing stands in front of either mouth on either level, close to or from afar', !closed.length, { closed: closed.length, first: closed[0] });
  check('the hill is whole over the arch of each', !bare.length, { bare: bare.length, first: bare[0] });
  for (let t = 5; t < 212; t += 5) { const [x, z] = f.at(t, 0); if (terrainHeight(x, z) < 5 + SEA + t / 217 * 16) through.push(t); }
  check('the aircraft meets the hill over the whole of the road', !through.length, { through });
}

{ // The street lamps round the harbour stand on what is drawn, or on the quays' paving, as the cars do. On a slope a lamp may be as high as the ground a stride from it.
  const at = (n) => new URL(n, data), file = at('town.bin.gz'), there = existsSync(file), t = gunzipSync(readFileSync(new URL(all.lamps.file, town))), q = t.buffer.slice(t.byteOffset, t.byteOffset + t.length), [x, z, tall] = ['x', 'z', 'height'].map((k) => column(all.lamps, q, k)); let seen = 0, apart = 0, strays = 0, most = 0;
  if (there) {
    const packed = gunzipSync(readFileSync(file)), lamp = new Float32Array(packed.buffer.slice(packed.byteOffset + head.lamps.at, packed.byteOffset + head.lamps.at + head.lamps.shape[0] * 16));
    for (let i = 0; i < x.length; i++) {
      if (Math.hypot(lamp[i * 4] - x[i], lamp[i * 4 + 2] - z[i]) > .01) { apart++; continue; } if (x[i] < 2860 || x[i] > 3930 || z[i] < -6300 || z[i] > -5780) continue;
      seen++; const foot = lamp[i * 4 + 1] - tall[i], g = [-1.2, 0, 1.2].flatMap((dx) => [-1.2, 0, 1.2].map((dz) => desktop(x[i] + dx, z[i] + dz))), d = foot - Math.max(Math.min(...g), Math.min(foot, Math.max(...g, SEA + 3.46))); if (Math.abs(d) > .35) strays++; if (Math.abs(d) > Math.abs(most)) most = d;
    }
  }
  check('the street lamps round the harbour stand on what is drawn', there && !apart && seen > 150 && !strays, { lamps: seen, 'off it': strays, 'most, m': round2(most), 'not where the town has them': apart, ...(there ? {} : { missing: 'town.bin.gz' }) });
}

{ // Where the ground is cut, its squares and the pieces laid in their place cover the tile once, all face up: no hole, no double, nothing turned over.
  const index = JSON.parse(readFileSync(new URL('index.json', base))), torn = []; let tiles = 0, squares = 0;
  for (const coarse of [false, true]) {
    const land = new Land(new THREE.Scene(), base.href, { coarse }); land.index = index;
    for (const key of Object.keys(index)) {
      const cut = land.cut?.(key, +key[0]); if (!cut) continue; tiles++; const q = cut.position.array, x = cut.index.array, area = new Float64Array(64 * 64);
      for (let t = 0; t < x.length; t += 3) {
        const p = [0, 1, 2].map((k) => [q[x[t + k] * 3] * 64, q[x[t + k] * 3 + 2] * 64]); if (p.some((_, k) => x[t + k] >= N * N && x[t + k] < N * N + 4 * N)) continue;
        const [i, j] = [0, 1].map((k) => Math.min(63, Math.floor((p[0][k] + p[1][k] + p[2][k]) / 3))); area[j * 64 + i] -= ((p[1][0] - p[0][0]) * (p[2][1] - p[0][1]) - (p[1][1] - p[0][1]) * (p[2][0] - p[0][0])) / 2;
      }
      area.forEach((a, k) => { squares++; if (Math.abs(a - 1) > .01) torn.push([key, k % 64, k >> 6, round2(a)]); });
    }
  }
  check('the ground round the cuttings has no hole in it', tiles >= 4 && !torn.length, { tiles, squares, torn: torn.length, first: torn[0] });
}

// What the page draws of a car, asked of its own shaders with the numbers it gives them.
const drawn = (many) => {
  const scene = new THREE.Scene(), made = buildCars(scene, cars, raw, many, scene, head.bore), [lamp, pool, body] = scene.children, texelFetch = (map, [i, j]) => [0, 1, 2, 3].map((c) => map.image.data[(j * 512 + i) * 4 + c]), camera = new THREE.PerspectiveCamera(54, 16 / 9, .5, 30000);
  const page = [lamp, pool, body].map((m) => shader(m.material.vertexShader, { texelFetch, time: 0, resolution: [1920, 1080], pixel: 2 * Math.tan(27 * Math.PI / 180) / 1080, ...Object.fromEntries(['roads', 'boreAt', 'boreSize', 'boreHigh'].map((n) => { const v = m.material.uniforms[n].value; return [n, v.isVector4 ? v.toArray() : v]; })), projectionMatrix: camera.projectionMatrix, viewMatrix: camera.matrixWorldInverse, position: m === body ? [0, .9, 0] : [0, 0, 0], part: 0 }));
  return { made, body, page, look(eye, i, y) {
    const p = row(i); camera.position.set(...eye); camera.lookAt(p.x, y ?? p.y, p.z); camera.updateMatrixWorld();
    return page.map((s) => { s.set({ cameraPosition: eye, car: [i, 1, 0, 0] }); const at = s.main().gl_Position; return at[0] !== 2 || at[1] !== 2; });
  } };
};
{ // Only a car in the tunnel is hidden, and from there it is seen by nobody but an eye before its own mouth, and no further in than the bore is built.
  const f = frame(TUNNELS['Fort Regent']), built = 27, page = drawn(1); let missed = 0, taken = 0, streets = 0, hidden = 0, lost = 0; const deep = [], through = [], dark = [], seen = [0, 0, 0];
  const over = (t, s, up) => { const [x, z] = f.at(t, s); return [x, desktop(x, z) + up, z]; }, [, , body] = page.page;
  const before = [0, 217].flatMap((face) => [[10, 0, 2], [40, 1, 3], [150, -2, 6]].map(([out, s, up]) => { const [x, z] = f.at(face + (face ? out : -out), s); return { face, eye: [x, SEA + (face ? 20.9 : 5) + up, z] }; }));
  const away = [over(108, 0, 60), over(108, 0, 400), over(108, 150, 30), over(108, -150, 30), over(15, 0, 10), over(202, 0, 10), over(-10, 0, 60), over(227, 0, 60)];
  follow(f, (p, a, q, c, i) => {
    if (a.t < 0 || a.t > f.long || Math.abs(a.s) > 4) return; const at = [p.x, p.y, p.z], under = p.y < desktop(p.x, p.z) - 6, inside = body.call('inside', at) > 0;
    if (!under) { streets++; if (inside) taken++; if (!page.look(over(a.t, a.s, 60), i).every(Boolean)) lost++; return; }
    hidden++; if (!inside && a.t > .1) missed++; const depth = Math.min(a.t, 217 - a.t);
    for (const { face, eye } of before) { const own = (face ? 217 - a.t : a.t) === depth, parts = page.look(eye, i); if (depth > built && parts.some(Boolean)) deep.push([round2(a.t), ...parts]); if (own && depth > 3 && depth < 10) parts.forEach((v, k) => { if (v) seen[k]++; else dark.push([round2(a.t), k]); }); }
    for (const [k, eye] of away.entries()) { const parts = page.look(eye, i); if (depth > built && parts.some(Boolean)) deep.push([round2(a.t), ...parts]); if (depth > 5 && parts[0]) through.push([round2(a.t), k]); }
  });
  check('the page knows which cars are in the tunnel, and which are on the streets over it', !missed && !taken && !lost && hidden > 800 && streets > 0, { hidden, missed, streets, taken, 'not drawn on the streets': lost });
  check('no lamp, light or body is drawn further into the tunnel than it is built', hidden > 800 && !deep.length, { drawn: deep.length, first: deep[0] });
  check('no lamp in the tunnel shines through the hill', hidden > 800 && !through.length, { through: through.length, first: through[0] });
  check('a car just inside a mouth is seen from before it, with its lamps and their light', !dark.length && seen.every((n) => n > 50), { seen, dark: dark.length, first: dark[0] });
}

{ // Every car near enough to be seen as one has a body under its lamps, however many there are.
  const f = frame(TUNNELS['Fort Regent']), bare = {}; let near = 0, most = 0;
  for (const many of [3000, 1500]) {
    const { made, body } = drawn(many), slot = body.geometry.attributes.car; bare[many] = 0;
    for (const [t, s] of [[-38, 1], [256, -3], [-400, 0]]) for (let time = 40; time < 160; time += 10) {
      const [x, z] = f.at(t, s); for (let k = 0; k < 20; k++) made.update({ x, y: SEA + 10, z }, time);
      const has = new Set(); for (let k = 0; k < body.geometry.instanceCount; k++) has.add([0, 1, 2, 3].map((c) => slot.array[k * 4 + c]).join()); most = Math.max(most, has.size);
      for (let i = 0; i < many; i++) { const p = row(start[i] + Math.floor((cars.phase[i] * count[i] + time * 2) % count[i])); if (Math.abs(p.x - x) > 690 || Math.abs(p.z - z) > 690) continue; near++; if (!has.has([start[i], count[i], Math.fround(cars.phase[i]), Math.fround(cars.lamp[i] + cars.kind[i] * 2)].join())) bare[many]++; }
    }
  }
  check('no lamps drive by without a car', near > 5000 && !bare[3000] && !bare[1500], { near, 'most at once': most, 'lamps with no car': bare });
}
assert.equal(failed, 0, `${failed} failed`);
