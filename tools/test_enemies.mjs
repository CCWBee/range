// Holds every aircraft in assets/enemies to what its own file promises: true size, two matching sides, a skin with no
// holes that faces outward, parts that come away, budgets, and files that are the ones its last build wrote.
// Reads the geometry through the page's own loader. Each aircraft is found by its .json, and what it is held to is the
// `check` entry in that file, so adding one needs no change here.
//   node tools/test_enemies.mjs [name] [--folder DIR] [--prove]
// --prove spoils a copy in memory once for each check, and requires that check, and no copy left whole, to fail.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as THREE from '../vendor/three.module.js';
import { Library, buildMaterials, buildGeometries } from '../src/loader.js';

const root = fileURLToPath(new URL('../', import.meta.url));
// Chained from another script, the arguments are that script's and not for this one.
const mine = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
const args = mine ? process.argv.slice(2) : [];
const prove = args.includes('--prove');
const folderAt = args.indexOf('--folder');
const folder = folderAt >= 0 ? resolve(args[folderAt + 1]) : join(root, 'assets/enemies');
const only = args.find((a, i) => !a.startsWith('--') && (folderAt < 0 || i !== folderAt + 1));
const WELD = 2.5e-4;            // parts of one asset are packed on grids of their own, so one corner can sit twice

const pass = (name, data = {}) => console.log('PASS', name, JSON.stringify(data));
const blank = new THREE.DataTexture(new Uint8Array(4), 1, 1);

function open(at, name) {
  const library = new Library(JSON.parse(readFileSync(join(at, `${name}.json`), 'utf8')), new Uint8Array(readFileSync(join(at, `${name}.bin`))));
  library.texture = () => blank;
  buildMaterials(library, null);
  buildGeometries(library);
  return library;
}

// Every corner of an asset, nine numbers a triangle, placed on its pivot, with the material and normals beside it.
function soup(library, asset) {
  const at = library.pivots[asset]?.point || [0, 0, 0], P = [], N = [], part = [];
  library.geometries[asset].forEach(({ geometry }, k) => {
    const { position, normal } = geometry.attributes;
    for (const i of geometry.index.array) {
      P.push(position.getX(i) + at[0], position.getY(i) + at[1], position.getZ(i) + at[2]);
      N.push(normal.getX(i), normal.getY(i), normal.getZ(i));
    }
    while (part.length < P.length / 9) part.push(k);
  });
  return { P: Float64Array.from(P), N: Float64Array.from(N), part };
}

const roots = (n) => {
  const up = Int32Array.from({ length: n }, (_, i) => i);
  const find = (i) => { while (up[i] !== i) i = up[i] = up[up[i]]; return i; };
  return { find, tie: (a, b) => { a = find(a); b = find(b); if (a !== b) up[Math.max(a, b)] = Math.min(a, b); } };
};

// A grid of points that answers "what is within `reach` of here".
class Near {
  constructor(P, reach) {
    this.P = P; this.reach = reach; this.cells = new Map();
    for (let i = 0; i < P.length / 3; i++) {
      const key = this.key(...[0, 1, 2].map((k) => Math.floor(P[i * 3 + k] / reach)));
      const cell = this.cells.get(key);
      if (cell) cell.push(i); else this.cells.set(key, [i]);
    }
  }
  key(x, y, z) { return `${x},${y},${z}`; }
  * around(x, y, z) {
    const [i, j, k] = [x, y, z].map((v) => Math.floor(v / this.reach));
    for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) for (let c = -1; c < 2; c++) {
      for (const n of this.cells.get(this.key(i + a, j + b, k + c)) || []) {
        const d = Math.hypot(this.P[n * 3] - x, this.P[n * 3 + 1] - y, this.P[n * 3 + 2] - z);
        if (d <= this.reach) yield [n, d];
      }
    }
  }
}

// Corner numbers with corners in one place sharing a number.
function welded(P) {
  const seen = new Map(), at = [], id = new Int32Array(P.length / 3);
  for (let i = 0; i < id.length; i++) {
    const key = `${P[i * 3].toFixed(6)},${P[i * 3 + 1].toFixed(6)},${P[i * 3 + 2].toFixed(6)}`;
    if (!seen.has(key)) { seen.set(key, at.length / 3); at.push(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]); }
    id[i] = seen.get(key);
  }
  const near = new Near(at, WELD), sets = roots(at.length / 3);
  for (let i = 0; i < at.length / 3; i++) for (const [n] of near.around(at[i * 3], at[i * 3 + 1], at[i * 3 + 2])) sets.tie(i, n);
  return id.map((i) => sets.find(i));
}

// How far a point is from a triangle, given as nine numbers from `at` in P.
const [A, B, C, P0] = [0, 0, 0, 0].map(() => new THREE.Vector3()), flat = new THREE.Triangle(), on = new THREE.Vector3();
function offFace(x, y, z, P, at) {
  flat.set(A.fromArray(P, at), B.fromArray(P, at + 3), C.fromArray(P, at + 6));
  return flat.closestPointToPoint(P0.set(x, y, z), on).distanceTo(P0);
}

// The closed pieces of an asset that touch nothing on the way back to its largest: each as the middle of its box. A wire
// may hang from a piece but holds nothing up, so a post at its far end does not count as fixed.
function adrift(P, id, find, reach = .02) {
  const shells = new Map();
  for (let f = 0; f < P.length / 9; f++) {
    const key = find(id[f * 3]);
    if (!shells.has(key)) shells.set(key, { faces: [], lo: [9e9, 9e9, 9e9], hi: [-9e9, -9e9, -9e9] });
    const s = shells.get(key);
    s.faces.push(f);
    for (let i = f * 9; i < f * 9 + 9; i++) { s.lo[i % 3] = Math.min(s.lo[i % 3], P[i]); s.hi[i % 3] = Math.max(s.hi[i % 3], P[i]); }
  }
  const all = [...shells.values()].sort((a, b) => Math.hypot(...b.hi.map((v, k) => v - b.lo[k])) - Math.hypot(...a.hi.map((v, k) => v - a.lo[k])));
  for (const s of all) {
    let volume = 0;
    for (const f of s.faces) { const q = P.subarray(f * 9, f * 9 + 9); volume += (q[0] * (q[4] * q[8] - q[5] * q[7]) - q[1] * (q[3] * q[8] - q[5] * q[6]) + q[2] * (q[3] * q[7] - q[4] * q[6])) / 6; }
    const long = Math.hypot(...s.hi.map((v, k) => v - s.lo[k]));
    s.wire = long > .8 && Math.abs(volume) / long < 1e-4;
  }
  const sets = roots(all.length), meets = (a, b) => a.lo.every((v, k) => v <= b.hi[k] + reach && b.lo[k] <= a.hi[k] + reach);
  const touches = (a, b) => {
    const faces = b.faces.filter((f) => [0, 1, 2].every((k) => Math.min(P[f * 9 + k], P[f * 9 + 3 + k], P[f * 9 + 6 + k]) <= a.hi[k] + reach && Math.max(P[f * 9 + k], P[f * 9 + 3 + k], P[f * 9 + 6 + k]) >= a.lo[k] - reach));
    if (!faces.length) return false;
    for (const f of a.faces) for (let e = 0; e < 3; e++) {
      const p = P.subarray(f * 9 + e * 3, f * 9 + e * 3 + 3), q = P.subarray(f * 9 + (e + 1) % 3 * 3, f * 9 + (e + 1) % 3 * 3 + 3);
      const steps = Math.ceil(Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]) / reach);
      for (let s = 0; s < Math.max(steps, 1); s++) {
        const [x, y, z] = [0, 1, 2].map((k) => p[k] + (q[k] - p[k]) * s / Math.max(steps, 1));
        if ([x, y, z].some((v, k) => v < b.lo[k] - reach || v > b.hi[k] + reach)) continue;
        if (faces.some((g) => offFace(x, y, z, P, g * 9) <= reach)) return true;
      }
    }
    return false;
  };
  for (let i = 1; i < all.length; i++) for (let j = 0; j < i; j++) if (!all[i].wire && !all[j].wire && sets.find(i) !== sets.find(j) && meets(all[i], all[j]) && (touches(all[i], all[j]) || touches(all[j], all[i]))) sets.tie(i, j);
  const held = all.filter((s, i) => !s.wire && sets.find(i) === sets.find(0));
  return all.filter((s, i) => (s.wire ? !held.some((h) => meets(s, h) && (touches(s, h) || touches(h, s))) : sets.find(i) !== sets.find(0))).map((s) => s.lo.map((v, k) => +((v + s.hi[k]) / 2).toFixed(2)));
}

// The width and height a .webp gives in its first bytes.
function webpSize(b) {
  const kind = b.toString('latin1', 12, 16);
  if (kind === 'VP8X') return [b.readUIntLE(24, 3) + 1, b.readUIntLE(27, 3) + 1];
  if (kind === 'VP8L') { const v = b.readUInt32LE(21); return [(v & 0x3fff) + 1, (v >>> 14 & 0x3fff) + 1]; }
  return [b.readUInt16LE(26) & 0x3fff, b.readUInt16LE(28) & 0x3fff];
}

// Megabytes on the graphics card with their smaller copies, for the sets a page loads: one roughness set at a time, the
// half sheets on a phone where there are any, and the burnt ones only once something burns.
function memoryOf(name, sizes) {
  const sum = (files) => files.reduce((s, f) => s + sizes[f][0] * sizes[f][1] * 4 * 4 / 3, 0) / 1e6;
  const all = Object.keys(sizes).map((f) => f.slice(name.length + 1, -5)), file = (f) => `${name}_${f}.webp`;
  const dry = all.filter((f) => !f.endsWith('_half') && !f.startsWith('scorched') && f !== 'orm_wet');
  return { desktop: sum(dry.map(file)), phone: sum(dry.map((f) => file(all.includes(`${f}_half`) ? `${f}_half` : f))), burnt: sum(all.filter((f) => f.startsWith('scorched')).map(file)) };
}

function faultsOf(data) {
  const { check, levels, parts, pivots, materials, used, soups, old } = data, faults = [], fail = (kind, text) => faults.push({ kind, text });
  const size = {}, whole = (level) => levels[level].filter((n) => ['always', 'still'].includes(parts[n].show));
  for (const level of Object.keys(levels)) {
    const lo = [9e9, 9e9, 9e9], hi = [-9e9, -9e9, -9e9];
    // `measure` names the parts the size is of, where a rotor reaches past the body; `far` gives the far level its own.
    const sized = level !== 'far' && check.measure ? whole(level).filter((n) => check.measure.some((p) => n.endsWith(`${data.name}_${p}`))) : whole(level);
    const want = { ...check, ...(level === 'far' ? check.far : {}) };
    for (const n of sized) soups[n].P.forEach((v, i) => { lo[i % 3] = Math.min(lo[i % 3], v); hi[i % 3] = Math.max(hi[i % 3], v); });
    size[level] = { length: hi[2] - lo[2], span: hi[0] - lo[0], height: hi[1] - lo[1] };
    // The far level may lose a little at its tips.
    const slack = level === 'far' ? Math.max(check.tolerance, .004 * check.length) : check.tolerance;
    for (const k of ['length', 'span', 'height']) if (want[k] && Math.abs(size[level][k] - want[k]) > slack) fail('size', `${level}: ${k} is ${size[level][k].toFixed(3)} m, not ${want[k]}`);
    // A second published size, of the aircraft without whatever lies in the boxes.
    for (const { what, axis, size: wanted, without } of level === 'far' ? [] : check.also || []) {
      let [a, b] = [9e9, -9e9];
      for (const n of whole(level)) for (let i = 0, P = soups[n].P; i < P.length; i += 3) {
        if (without.some(([l, h]) => l.every((v, k) => P[i + k] >= v && P[i + k] <= h[k]))) continue;
        a = Math.min(a, P[i + axis]); b = Math.max(b, P[i + axis]);
      }
      if (Math.abs(b - a - wanted) > slack) fail('also', `${level}: ${what} is ${(b - a).toFixed(3)} m, not ${wanted}`);
    }
    const count = levels[level].reduce((s, n) => s + soups[n].P.length / 9, 0), draws = levels[level].reduce((s, n) => s + used[n].length, 0);
    if (count > check.budget[level]) fail('budget', `${level}: ${count} triangles against ${check.budget[level]}`);
    if (draws > check.draws[level]) fail('budget', `${level}: ${draws} draws against ${check.draws[level]}`);
    size[level].triangles = count; size[level].draws = draws;
  }
  for (const [name, { P, N }] of Object.entries(soups)) {
    const faces = P.length / 9, id = welded(P), sets = roots(P.length / 3), short = name.replace(/^(mid|far)_/, '').replace(`${data.name}_`, '');
    let turned = 0;
    const volume = new Map(), edges = new Map();
    for (let f = 0; f < faces; f++) {
      const c = [0, 3, 6].map((k) => [P[f * 9 + k], P[f * 9 + k + 1], P[f * 9 + k + 2]]);
      const u = c[1].map((v, k) => v - c[0][k]), w = c[2].map((v, k) => v - c[0][k]);
      const face = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]], area = Math.hypot(...face);
      const mean = [0, 1, 2].map((k) => N[f * 9 + k] + N[f * 9 + 3 + k] + N[f * 9 + 6 + k]);
      // A sliver thinner than the packing grid can be turned by its rounding; it cannot be seen.
      const long = Math.max(Math.hypot(...u), Math.hypot(...w), Math.hypot(...u.map((v, k) => v - w[k])));
      if (area > long * .0006 && (face[0] * mean[0] + face[1] * mean[1] + face[2] * mean[2]) / area < -.2) turned++;
      for (let k = 0; k < 3; k++) {
        const a = id[f * 3 + k], b = id[f * 3 + (k + 1) % 3];
        sets.tie(a, b);
        if (a !== b) { const key = a < b ? `${a},${b}` : `${b},${a}`; edges.set(key, (edges.get(key) || 0) + (a < b ? 1 : -1)); }
      }
    }
    if (turned) fail('outward', `${name}: ${turned} faces are lit from behind`);
    if (check.open.includes(short)) continue;
    const loose = [...edges.values()].filter(Boolean).length;
    if (loose) fail('closed', `${name}: ${loose} edges with nothing on their other side`);
    for (let f = 0; f < faces; f++) {
      const q = [...P.subarray(f * 9, f * 9 + 9)], shell = sets.find(id[f * 3]);
      volume.set(shell, (volume.get(shell) || 0) + (q[0] * (q[4] * q[8] - q[5] * q[7]) - q[1] * (q[3] * q[8] - q[5] * q[6]) + q[2] * (q[3] * q[7] - q[4] * q[6])) / 6);
    }
    // Once the parts are gone, nothing may be left standing in the air.
    if (!name.startsWith('far_') && !parts[name].away && parts[name].show === 'always') {
      const gone = adrift(P, id, sets.find);
      if (gone.length) fail('adrift', `${name}: ${gone.length} pieces touch nothing, the first at ${gone.slice(0, 40).join(' | ')}`);
    }
    const inside = [...volume.values()].filter((v) => v < -1e-6);
    if (inside.length) fail('outward', `${name}: ${inside.length} shells are inside out`);
  }
  // The two sides match, but for what the file says is on one side only.
  for (const level of ['near', 'middle', 'far']) {
    const all = Float64Array.from(whole(level).flatMap((n) => [...soups[n].P])), near = new Near(all, .004);
    const apart = (x, y, z) => check.oneSided.some(([lo, hi]) => [x, y, z].every((v, k) => v >= lo[k] && v <= hi[k]) || [-x, y, z].every((v, k) => v >= lo[k] && v <= hi[k]));
    let odd = 0, where = null, tried = 0;
    for (let i = 0; i < all.length; i += 3) {
      const [x, y, z] = all.subarray(i, i + 3);
      if (apart(x, y, z)) continue;
      tried++;
      if (near.around(-x, y, z).next().done) { odd++; where ||= [x, y, z].map((v) => +v.toFixed(3)); }
    }
    if (odd) fail('symmetry', `${level}: ${odd} corners have no twin, the first at ${where}`);
    if (tried < all.length / 3 * .4) fail('symmetry', `${level}: the exceptions cover most of the aircraft`);
  }
  // What comes away has a hinge on itself and a way to go, near and middle alike.
  for (const [level, before] of [['near', ''], ['middle', 'mid_']]) for (const part of check.away) {
    const n = `${before}${data.name}_${part}`;
    if (!levels[level].includes(n)) { fail('away', `${n} is missing`); continue; }
    if (!pivots[n] || !parts[n].away) { fail('away', `${n} has no pivot or no way to go`); continue; }
    if (new Near(soups[n].P, .6).around(...pivots[n].point).next().done) fail('away', `${n}: the pivot is off the part`);
  }
  if (!levels.near.some((n) => used[n].some((m) => materials[m].emissiveMap && materials[m].emissiveIntensity > 0))) fail('lights', 'nothing on it gives light');
  for (const [m, d] of [...Object.entries(materials), ...Object.entries(data.scorched)]) for (const k of ['map', 'normalMap', 'ormMap', 'emissiveMap']) {
    if (d[k] && !data.files[`${d[k]}.webp`]) fail('files', `${m} asks for ${d[k]}.webp, which its build did not write`);
  }
  for (const m of new Set(levels.near.flatMap((n) => used[n]))) if (!data.scorched[m]) fail('files', `${m} has no scorched version`);
  for (const [f, sum] of Object.entries(data.files)) if (data.found[f] !== sum) fail('files', `${f} is ${data.found[f] ? 'not the one its build wrote' : 'missing'}`);
  for (const f of Object.keys(data.found)) if (!data.files[f]) fail('files', `${f} is left over from another build`);
  const memory = memoryOf(data.name, data.sheets);
  for (const [k, most] of Object.entries(check.memory)) if (memory[k] > most) fail('memory', `${k}: ${memory[k].toFixed(1)} MB of textures against ${most}`);
  size.memory = memory;
  if (!(data.viewing?.hit > check.length && data.viewing.far > data.viewing.hit)) fail('viewing', 'no distance for the hit camera that clears the aircraft, or none for the far level');
  if (old.length) {
    const near = new Near(old, .0005), all = levels.near.flatMap((n) => [...soups[n].P]);
    let same = 0;
    for (let i = 0; i < all.length; i += 3) if (!near.around(all[i], all[i + 1], all[i + 2]).next().done) same++;
    if (same / (all.length / 3) > .002) fail('new', `${same} corners sit on corners of the model it replaces`);
  }
  return { faults, size };
}

const library = open(join(root, 'assets'), 'library');

function gather(name) {
  const own = open(folder, name), m = own.manifest;
  const found = Object.fromEntries(readdirSync(folder).filter((f) => (f === `${name}.bin` || f.startsWith(`${name}_`)))
    .map((f) => [f, createHash('sha256').update(readFileSync(join(folder, f))).digest('hex')]));
  const sheets = Object.fromEntries(Object.keys(found).filter((f) => f.endsWith('.webp')).map((f) => [f, webpSize(readFileSync(join(folder, f)))]));
  return { name, sheets, viewing: m.attachments.viewing, check: m.check, levels: m.levels, parts: m.parts, pivots: m.pivots, materials: m.materials, scorched: m.scorched, files: m.files, found,
    soups: Object.fromEntries(Object.keys(own.geometries).map((a) => [a, soup(own, a)])),
    used: Object.fromEntries(Object.entries(own.geometries).map(([a, p]) => [a, p.map((x) => x.materialName)])),
    old: Float64Array.from(m.check.replaces.flatMap((n) => { assert(library.has(n), `${name} replaces ${n}, which the page's library does not have`); return [...soup(library, n).P]; })) };
}

// One way to spoil the aircraft for each kind of fault.
const spoil = {
  size: (d) => { for (const s of Object.values(d.soups)) for (let i = 2; i < s.P.length; i += 3) s.P[i] *= 1.01; },
  budget: (d) => { d.check.budget.near = 0; },
  closed: (d) => { const s = d.soups[d.levels.near[0]]; s.P = s.P.slice(9); s.N = s.N.slice(9); },
  outward: (d) => { const s = d.soups[d.levels.near[0]]; for (const a of [s.P, s.N]) for (let i = 0; i < a.length; i += 9) for (let k = 0; k < 3; k++) [a[i + k], a[i + 3 + k]] = [a[i + 3 + k], a[i + k]]; },
  symmetry: (d) => { const s = d.soups[d.check.away.length ? `${d.name}_${d.check.away[0]}` : d.levels.near[0]]; for (let i = 1; i < s.P.length; i += 3) s.P[i] += .01; },
  away: (d) => { delete d.pivots[`${d.name}_${d.check.away[0]}`]; },
  lights: (d) => { for (const m of Object.values(d.materials)) delete m.emissiveMap; },
  adrift: (d) => {
    const s = d.soups[`${d.name}_body`], box = [[0, 0, 0], [0, 0, .1], [0, .1, 0], [.1, 0, 0]], put = (a, v) => Float64Array.from([...a, ...v]);
    const faces = [[0, 1, 2], [0, 2, 3], [0, 3, 1], [1, 3, 2]].flat();
    s.P = put(s.P, faces.flatMap((i) => box[i].map((v, k) => v + [0, 40, 0][k])));
    s.N = put(s.N, faces.flatMap(() => [0, 0, 0]));
  },
  memory: (d) => { d.sheets[`${d.name}_colour.webp`] = [4096, 4096]; },
  viewing: (d) => { d.viewing.hit = 1; },
  also: (d) => { d.check.also = (d.check.also || [{ what: 'length', axis: 2, size: d.check.length, without: [] }]).map((a) => ({ ...a, size: a.size + .5 })); },
  files: (d) => { d.found[Object.keys(d.found)[0]] = 'x'; },
  new: (d) => { d.old = d.soups[d.levels.near[0]].P.slice(0, 90000); },
};

const names = existsSync(folder) ? readdirSync(folder).filter((f) => f.endsWith('.json')).map((f) => f.slice(0, -5)) : [];
assert(names.length, `no aircraft in ${folder}`);
if (only) assert(names.includes(only), `no ${only} in ${folder}: ${names.join(', ')}`);
for (const name of only ? [only] : names) {
  const { faults, size } = faultsOf(gather(name));
  assert.deepEqual(faults.map((f) => f.text), [], `${name} is not what its file promises`);
  const round = Object.fromEntries(Object.entries(size).map(([k, v]) => [k, Object.fromEntries(Object.entries(v).map(([a, b]) => [a, +b.toFixed(3)]))]));
  pass(`${name}: size, sides, closed skin, outward faces, loose pieces, breaks, lights, budgets, texture memory and files`, round);
  if (!prove) continue;
  for (const [kind, act] of Object.entries(spoil)) {
    const d = structuredClone(gather(name));
    act(d);
    const caught = faultsOf(d).faults;
    assert(caught.some((f) => f.kind === kind), `${name}: spoiled for "${kind}" and nothing noticed`);
    pass(`${name}: a copy spoiled for "${kind}" fails`, { said: caught.find((f) => f.kind === kind).text });
  }
}
