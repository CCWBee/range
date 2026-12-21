// The shapes in the packed library, as the page draws them: faces look outwards, landmarks and sea
// walls stand on the ground the tiers draw, the Typhoon's gear is joined on and folds away, and
// nothing the code no longer places is still shipped.
// Run: node tools/test_models.mjs [library.json]  (chained from tools/test_library.mjs)
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as THREE from '../vendor/three.module.js';
import { Library, buildMaterials, buildGeometries } from '../src/loader.js';
import { LANDMARKS } from '../src/landmarks.js';
import { shoreSample } from '../src/shore.js';
import { drawnGround } from './ground_at.mjs';

const path = process.argv[2]?.endsWith('.json') ? process.argv[2] : fileURLToPath(new URL('../assets/library.json', import.meta.url));
const library = new Library(JSON.parse(readFileSync(path, 'utf8')), new Uint8Array(readFileSync(path.replace(/json$/, 'bin'))));
buildMaterials(library, null);
buildGeometries(library);
const SEA = -82.6;
const failures = [];
function check(name, run) {
  try { console.log('PASS', name, JSON.stringify(run() ?? {})); } catch (error) { failures.push(name); console.log('FAIL', name, error.message); }
}

// Every triangle of an asset in its own frame, hinge included, as [a, b, c, material].
function triangles(name) {
  const at = library.pivot(name)?.point ?? { x: 0, y: 0, z: 0 };
  return library.geometries[name].flatMap(({ geometry, materialName }) => {
    const p = geometry.getAttribute('position'), index = geometry.getIndex(), out = [];
    const v = (i) => [p.getX(i) + at.x, p.getY(i) + at.y, p.getZ(i) + at.z];
    for (let i = 0; i < index.count; i += 3) out.push([v(index.getX(i)), v(index.getX(i + 1)), v(index.getX(i + 2)), materialName]);
    return out;
  });
}
const cross = ([a, b, c]) => {
  const u = b.map((v, i) => v - a[i]), w = c.map((v, i) => v - a[i]);
  return [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
};
// Height of a triangle's plane over a plan point inside it, or null.
function heightOver([a, b, c], x, z) {
  const d = (b[0] - a[0]) * (c[2] - a[2]) - (c[0] - a[0]) * (b[2] - a[2]);
  if (Math.abs(d) < 1e-9) return null;
  const u = ((x - a[0]) * (c[2] - a[2]) - (c[0] - a[0]) * (z - a[2])) / d, w = ((b[0] - a[0]) * (z - a[2]) - (x - a[0]) * (b[2] - a[2])) / d;
  return u < -1e-6 || w < -1e-6 || u + w > 1 + 1e-6 ? null : a[1] + u * (b[1] - a[1]) + w * (c[1] - a[1]);
}

// Drawn from both sides at run time, or not a solid at all.
const TWO_SIDED = /^(hangar|has$|sky|quad|flame|blast$|ocean|debris|pavement)/;
check('no asset shows the back of a face to a viewer above it', () => {
  const bad = {};
  let down = 0;
  for (const name of Object.keys(library.geometries)) {
    if (TWO_SIDED.test(name)) continue;
    // Packing to 16 bits (0.2 m on the asset that runs round the coast) can turn over a sliver, so on
    // the ground a face counts once it is 0.3 m wide.
    const least = /^(settlement|mobile|coastal|landmark|jersey)/.test(name) ? .3 : 0;
    const all = triangles(name), cell = 12, bins = new Map();
    const keys = (t) => {
      const xs = t.slice(0, 3).map((v) => Math.floor(v[0] / cell)), zs = t.slice(0, 3).map((v) => Math.floor(v[2] / cell)), out = [];
      for (let i = Math.min(...xs); i <= Math.max(...xs); i++) for (let j = Math.min(...zs); j <= Math.max(...zs); j++) out.push(`${i},${j}`);
      return out;
    };
    for (const t of all) for (const k of keys(t)) (bins.get(k) || bins.set(k, []).get(k)).push(t);
    for (const t of all) {
      const n = cross(t), size = Math.hypot(...n);
      const longest = Math.max(...[[0, 1], [1, 2], [2, 0]].map(([i, j]) => Math.hypot(...t[i].map((v, k) => v - t[j][k]))));
      if (size < 1e-3 || size / longest < least || n[1] > -0.35 * size) continue;
      down++;
      const x = (t[0][0] + t[1][0] + t[2][0]) / 3, z = (t[0][2] + t[1][2] + t[2][2]) / 3, y = (t[0][1] + t[1][1] + t[2][1]) / 3;
      const covered = bins.get(`${Math.floor(x / cell)},${Math.floor(z / cell)}`).some((o) => o !== t && (heightOver(o, x, z) ?? -Infinity) > y + 1e-4);
      if (!covered) bad[name] = (bad[name] || 0) + 1;
    }
  }
  assert.deepEqual(bad, {}, `faces seen from behind: ${JSON.stringify(bad)}`);
  return { downwardFaces: down };
});

const desktop = drawnGround('desktop'), mobile = drawnGround('mobile');
const latlon = (x, z) => {
  const a = 82.8 * Math.PI / 180;
  return [49.2080555556 + (-x * Math.sin(a) - (z + 1100) * Math.cos(a)) / (111320 * .85), -2.1955555556 + (x * Math.cos(a) - (z + 1100) * Math.sin(a)) / (73000 * .85)];
};

check('Noirmont and Fort Henry stand on their mapped sites', () => {
  for (const [asset, name, box] of [['landmark_7', 'Noirmont', [49.1645, 49.1716, -2.1712, -2.1665]], ['landmark_4', 'Fort Henry', [49.1854, 49.1864, -2.0353, -2.0338]]]) {
    assert(LANDMARKS.some((l) => l.asset === asset && l.name === name), `${name} is placed`);
    assert(library.has(asset), `${name} is in the library`);
    for (const t of triangles(asset)) for (const v of t.slice(0, 3)) {
      const [lat, lon] = latlon(v[0], v[2]);
      assert(lat > box[0] && lat < box[1] && lon > box[2] && lon < box[3], `${name} has a corner at ${lat.toFixed(5)}, ${lon.toFixed(5)}`);
    }
  }
  const height = (asset, x, z) => Math.max(...triangles(asset).map((t) => heightOver(t, x, z) ?? -Infinity));
  // The keep's roof well over the curtain; the Martello tower's top on its rock; MP1 level with the hill.
  const keep = height('landmark_4', 3337.9, -10764) - desktop(3337.9, -10764);
  assert(keep > 9 && keep < 13, `the keep stands ${keep.toFixed(1)} m`);
  const tower = height('landmark_7', 4232.5, -2288.4) - SEA;
  assert(tower > 14 && tower < 18, `La Tour de Vinde's platform is ${tower.toFixed(1)} m above the sea`);
  const mp1 = height('landmark_7', 4087.3, -2185.3) - SEA;
  assert(Math.abs(mp1 - desktop(4071, -2214) + SEA) < 5, `MP1's roof is at ${mp1.toFixed(1)} m`);
  return { keep: +keep.toFixed(1), tower: +tower.toFixed(1), mp1: +mp1.toFixed(1) };
});

check('no bunker or Martello tower is drawn as a house', () => {
  const features = new Map(JSON.parse(readFileSync(fileURLToPath(new URL('../assets/settlement.json', import.meta.url)), 'utf8')).features.map((f) => [f.id, f]));
  const listed = JSON.parse(readFileSync(fileURLToPath(new URL('../assets/bunkers.json', import.meta.url)), 'utf8'));
  const corners = new Map();
  for (const name of Object.keys(library.geometries)) {
    if (!name.includes('settlement_')) continue;
    for (const { geometry } of library.geometries[name]) {
      const p = geometry.getAttribute('position');
      for (let i = 0; i < p.count; i++) corners.set(`${Math.round(p.getX(i) * 4)},${Math.round(p.getZ(i) * 4)}`, name);
    }
  }
  const near = ([x, z]) => { for (const i of [-1, 0, 1]) for (const j of [-1, 0, 1]) if (corners.has(`${Math.round(x * 4) + i},${Math.round(z * 4) + j}`)) return true; return false; };
  const houses = listed.filter(({ id }) => features.get(id).points.every(near)).map(({ id }) => features.get(id).name || id);
  assert.equal(houses.length, 0, `${houses.length} of ${listed.length}, first ${houses.slice(0, 3).join('; ')}`);
  return { listed: listed.length };
});

check("the St Ouen's sea wall follows the coastline and shows above the drawn ground on both tiers", () => {
  const { walls } = JSON.parse(readFileSync(fileURLToPath(new URL('../assets/shore.json', import.meta.url)), 'utf8'));
  const coast = triangles('coastal_defences').filter((t) => /seawall/.test(t[3]) && latlon(t[0][0], t[0][2])[1] < -2.22);
  let stations = 0, buried = 0, off = 0, gaps = 0, worst = Infinity;
  for (const way of walls) {
    const [lat, lon] = latlon(...way.points[way.points.length >> 1]);
    if (!['sea', 'seawall'].includes(way.tags.wall) || lon > -2.22) continue;
    for (let i = 1; i < way.points.length; i++) {
      const [a, b] = [way.points[i - 1], way.points[i]], x = (a[0] + b[0]) / 2, z = (a[1] + b[1]) / 2;
      if (Math.max(desktop(x, z), mobile(x, z)) > SEA + 9 || lat < 49.189 || shoreSample(x, z).distance > 3) continue;   // the line runs up the headland there
      stations++;
      let top = -Infinity, foot = Infinity;
      for (const t of coast) {
        if (Math.abs(t[0][0] - x) > 60 || Math.abs(t[0][2] - z) > 60) continue;
        for (const [dx, dz] of [[0, 0], [.5, 0], [-.5, 0], [0, .5], [0, -.5]]) { const h = heightOver(t, x + dx, z + dz); if (h !== null) { top = Math.max(top, h); foot = Math.min(foot, h); } }
      }
      if (top === -Infinity) { gaps++; continue; }
      const above = top - Math.max(desktop(x, z), mobile(x, z));
      worst = Math.min(worst, above);
      if (above < .3) buried++;
    }
  }
  for (const t of coast) for (const v of t.slice(0, 3)) if (shoreSample(v[0], v[2]).distance > 13) off++;
  assert(stations > 60, `${stations} stations sampled`);
  assert.equal(gaps, 0, `${gaps} of ${stations} stations have no wall`);
  assert.equal(buried, 0, `${buried} of ${stations} stations are under the ground, worst ${worst.toFixed(1)} m`);
  return { stations, leastAboveGround: +worst.toFixed(2) };
});

check('the Typhoon gear hangs from the airframe and folds inside it', () => {
  const body = triangles('jet_body');
  const skin = (x, z) => body.map((t) => heightOver(t, x, z)).filter((h) => h !== null);
  const report = {};
  for (const name of ['jet_gear_nose', 'jet_gear_main_l', 'jet_gear_main_r', 'jet_door_nose', 'jet_door_main_l', 'jet_door_main_r']) {
    const { point, axis, range } = library.pivot(name);
    const over = skin(point.x, point.z);
    const under = Math.min(...over);
    if (name.includes('gear')) assert(over.length && under < point.y && Math.max(...over) > point.y, `${name} is hinged at y ${point.y.toFixed(2)}, outside the skin (${under.toFixed(2)})`);
    else assert(Math.abs(under - point.y) < .04, `${name} is hinged ${(under - point.y).toFixed(2)} m off the belly`);
    // Turned to its stowed angle, how far the part stands out below the skin over it.
    const turn = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(axis.x, axis.y, axis.z).normalize(), range[0]);
    let proud = 0;
    for (const t of triangles(name)) for (const v of t.slice(0, 3)) {
      const p = new THREE.Vector3(v[0] - point.x, v[1] - point.y, v[2] - point.z).applyQuaternion(turn).add(point);
      const h = skin(p.x, p.z);
      proud = Math.max(proud, h.length ? Math.min(...h) - p.y : 9);
    }
    report[name.slice(4)] = +proud.toFixed(3);
    assert(proud < .06, `${name} stands ${proud.toFixed(2)} m out of the skin when stowed`);
  }
  return report;
});

check('retired headland rocks and groynes are out of the library', () => {
  const left = ['rock_1', 'rock_2', 'rock_3', 'groyne'].filter((n) => library.has(n));
  assert.deepEqual(left, []);
});

assert.equal(failures.length, 0, `${failures.length} model checks fail: ${failures.join('; ')}`);
console.log('ALL MODEL CHECKS PASS');
