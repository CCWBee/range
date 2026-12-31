// The vehicles that drive round the range: ten minutes of every way, on the simulation's own step, against the ground as each
// picture level draws it and everything solid that the picture stands on it.
//   node tools/test_convoy.mjs [folder]   a folder with an earlier src and physics.js, which should fail
//   --spoil way|pace|ground               a game made wrong on purpose; each must fail
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { gunzipSync, inflateSync } from 'node:zlib';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const args = process.argv.slice(2), spoil = args.includes('--spoil') ? args.splice(args.indexOf('--spoil'), 2)[1] : '';
const here = new URL('..', import.meta.url), from = args[0] ? pathToFileURL(resolve(args[0]) + '/') : here, load = (path) => import(new URL(path, from).href);
const THREE = await load('vendor/three.module.js'), { Effects } = await load('src/effects.js'), { Engagement } = await load('src/engagement.js'), { STEP } = await load('src/sim.js'), { Flight } = await load('physics.js');
const V3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), data = (path) => readFileSync(new URL('rebuild/' + path, here)), json = (path) => JSON.parse(data(path));
const pass = (name, detail) => console.log('PASS', name, detail === undefined ? '' : JSON.stringify(detail));
let failed = 0; const check = (name, run) => { try { pass(name, run()); } catch (error) { failed++; console.log('FAIL', name, String(error.message).split('\n')[0]); } };
const round = (v, d = 1) => +v.toFixed(d);

const scene = new THREE.Scene(), library = { has: () => true, asset: () => new THREE.Group() };
const effects = new Effects(library, scene, new THREE.PlaneGeometry(1, 1), null), engagement = new Engagement(library, scene, effects, {}, null);
const flight = new Flight(); flight.reset?.(); flight.position.set(0, 3000, 0); flight.onGround = false;
const vehicles = effects.targets.filter((t) => !t.ship);
if (spoil === 'pace') for (const m of effects.convoy.movers) for (let i = 0; i < m.way.when.length; i++) m.way.when[i] *= .6;
if (spoil === 'way') { const { way } = effects.convoy.movers[0]; for (let i = 0; i < way.x.length; i++) way.x[i] += 14; }

// Everything solid the picture stands on the ground within reach: trees and bushes, houses, garden walls, street lamps, rocks and
// the landmarks. Each is points no more than a metre apart, in boxes of 20 m.
const BOX = [-1500, 1900, -4900, -2600], cells = new Map(), key = (x, z) => Math.floor(x / 20) * 100000 + Math.floor(z / 20);
const solid = (x, z) => { if (x < BOX[0] || x > BOX[1] || z < BOX[2] || z > BOX[3]) return; const k = key(x, z); if (!cells.has(k)) cells.set(k, []); cells.get(k).push(x, z); };
const line = (x0, z0, x1, z1) => { const n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, z1 - z0))); for (let i = 0; i <= n; i++) solid(x0 + (x1 - x0) * i / n, z0 + (z1 - z0) * i / n); };
const ring = (p) => p.forEach(([x, z], i) => line(x, z, ...p[(i + 1) % p.length]));
{
  const b = data('picture/data/plants.bin'), at = new Uint16Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length));
  for (const [i, j, first, count] of json('picture/data/place.json').plants) for (let k = first; k < first + count; k++) solid(-7000 + (i + at[k * 4] / 65535) * 1250, -14000 + (j + at[k * 4 + 1] / 65535) * 1250);
  const town = gunzipSync(data('picture/data/town.bin.gz')), t = json('picture/data/town.json'), floats = (o, n) => new Float32Array(town.buffer.slice(town.byteOffset + o, town.byteOffset + o + n * 4));
  const HOUSES = 10684, houses = floats(0, HOUSES * 10), outlines = floats(t.outlines.at, 21167 * 2), lamps = floats(t.lamps.at, 5879 * 4);
  for (let k = 0; k < HOUSES; k++) {
    const [x, z, turn, long, wide, , , , n, first] = houses.subarray(k * 10, k * 10 + 10); if (x < BOX[0] - 60 || x > BOX[1] + 60 || z < BOX[2] - 60 || z > BOX[3] + 60) continue;
    if (n) ring(Array.from({ length: n }, (_, i) => [outlines[(first + i) * 2], outlines[(first + i) * 2 + 1]]));
    else { const c = Math.cos(turn), s = Math.sin(turn); ring([[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([u, v]) => [x + u * long / 2 * c - v * wide / 2 * s, z + u * long / 2 * s + v * wide / 2 * c])); }
  }
  for (let k = 0; k < lamps.length; k += 4) solid(lamps[k], lamps[k + 2]);
  const w = data('picture/data/walls.bin'); for (let o = 0; o < w.length;) { const n = w.readInt16LE(o); o += 2; for (let i = 0; i + 1 < n; i++) line(w.readInt16LE(o + i * 6) / 4, w.readInt16LE(o + i * 6 + 2) / 4, w.readInt16LE(o + i * 6 + 6) / 4, w.readInt16LE(o + i * 6 + 8) / 4); o += n * 6; }
  const rocks = data('picture/data/rocks.bin'); for (let o = 0; o < rocks.length; o += 24) { const x = rocks.readFloatLE(o), z = rocks.readFloatLE(o + 8), r = rocks.readFloatLE(o + 12) * .6; ring(Array.from({ length: 8 }, (_, i) => [x + r * Math.cos(i * Math.PI / 4), z + r * Math.sin(i * Math.PI / 4)])); }
  for (const side of ['west', 'east']) for (const { at: [x, , z], size: [wide, , long] } of json(`picture/data/landmarks_${side}.json`).sites) if (wide < 400) ring([[x, z], [x + wide, z], [x + wide, z + long], [x, z + long]]);
}
// The cars' own rounds, which are not solid but come by.
const cars = new Map();
{
  const b = gunzipSync(data('picture/data/roads.bin.gz')), n = json('picture/data/town.json').roads.shape[2]; let x = 0, z = 0;
  for (let i = 0; i < n; i++) { x = x + b[i] + b[4 * n + i] * 256 & 65535; z = z + b[2 * n + i] + b[6 * n + i] * 256 & 65535; const at = [x / 65535 * 20000 - 7000, z / 65535 * 20000 - 14000], k = key(...at); if (!cars.has(k)) cars.set(k, []); cars.get(k).push(...at); }
}
const nearest = (map, x, z) => { let best = 400; for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) { const a = map.get(key(x + i * 20, z + j * 20)); if (a) for (let k = 0; k < a.length; k += 2) best = Math.min(best, (a[k] - x) ** 2 + (a[k + 1] - z) ** 2); } return Math.sqrt(best); };

// The land's own tiles, drawn as each level draws them.
const { drawnHeight } = existsSync(new URL('src/convoy.js', from)) ? await load('rebuild/game/bodies.js') : {};
const tiles = new Map(), SPAN = 20000;
function tile(level, i, j) {
  const name = `${level}_${i}_${j}`; if (tiles.has(name)) return tiles.get(name);
  const path = new URL(`rebuild/picture/land/${name}.tile`, here); let h = null;
  if (existsSync(path)) { const b = readFileSync(path), raw = inflateSync(b.subarray(12, 12 + b.readUInt32LE(0))); h = new Float32Array(65 * 65); let first = 0; for (let r = 0; r < 65; r++) { let v = first += raw.readInt16LE(r * 130); h[r * 65] = (v & 65535) / 256 - 100; for (let c = 1; c < 65; c++) { v += raw.readInt16LE((r * 65 + c) * 2); h[r * 65 + c] = (v & 65535) / 256 - 100; } } }
  tiles.set(name, h); return h;
}
const drawn = (coarse, deepest) => (x, z) => {
  for (let level = deepest; level >= 0; level--) {
    const size = SPAN / 2 ** level, i = Math.floor((x + 7000) / size), j = Math.floor((z + 14000) / size), h = tile(level, i, j); if (!h) continue;
    return drawnHeight(h, coarse ? (level >= 6 ? 2 : 4) : level >= 5 ? 1 : 2, (x + 7000 - i * size) / size * 64, (z + 14000 - j * size) / size * 64);
  }
};
const LEVELS = { desktop: drawn(false, 7), phone: drawn(true, 6), 'phone from afar': drawn(true, 4) }, PLACED = { 'phone from afar': 6 };

// Ten minutes, looked at ten times a second, which is every 1.4 m at the most.
const seen = vehicles.map(() => []);
for (let i = 0; i < 600 / STEP; i++) {
  effects.step(STEP, flight);
  if (i % 12 === 0) vehicles.forEach((t, k) => seen[k].push({ at: t.mesh.position.clone(), nose: V3(0, 0, -1).applyQuaternion(t.mesh.quaternion), mark: t.position.clone(), before: t.previousPosition?.clone() }));
}
const driving = seen.map((way, k) => ({ name: vehicles[k].name, way })).filter(({ way }) => way[0].at.distanceTo(way[300].at) > 1 || way[0].at.distanceTo(way[777].at) > 1);

check('two stand on their pads and the rest drive', () => { assert.equal(vehicles.length, 6); assert.equal(driving.length, 4, `${driving.length} of ${vehicles.length} drive`); });
if (driving.length) {
  check('each drives at 20 to 50 km/h, nose along its way, and turns gently', () => driving.map(({ name, way }) => {
    let slow = 999, fast = 0, turn = 0, side = 0, pull = 0;
    for (let i = 1; i < way.length; i++) {
      const go = way[i].at.clone().sub(way[i - 1].at).setY(0), speed = go.length() * 36, nose = way[i].nose.clone().setY(0).normalize(), last = way[i - 1].nose.clone().setY(0).normalize();
      slow = Math.min(slow, speed); fast = Math.max(fast, speed); turn = Math.max(turn, nose.angleTo(last) * 10 * 180 / Math.PI); side = Math.max(side, go.angleTo(nose) * 180 / Math.PI);
      assert(way[i].mark.distanceTo(way[i].at) < .01, `${name}: its mark is left behind`); assert(way[i].before && way[i].before.distanceTo(way[i].at) < .2, `${name}: no place a step ago to draw it from`);
      if (i > 1) pull = Math.max(pull, Math.abs(speed - way[i - 1].speed) / 3.6 * 10); way[i].speed = speed;
    }
    assert(slow > 19.5 && fast < 50.5, `${name}: ${round(slow)} to ${round(fast)} km/h`); assert(side < 5, `${name}: goes ${round(side)} degrees off its nose`); assert(turn < 22, `${name}: turns ${round(turn)} degrees a second`); assert(pull < 2, `${name}: ${round(pull)} m/s2 along`);
    return { name, kmh: `${round(slow)}-${round(fast)}`, turn: round(turn), side: round(side) };
  }));
  check('nothing solid comes within 6 m of one, nor a road with cars, the runway or the sea', () => driving.map(({ name, way }) => {
    let clear = 99, road = 99, low = 99, where, wet; for (const { at } of way) { const d = nearest(cells, at.x, at.z); if (d < clear) { clear = d; where = at; } road = Math.min(road, nearest(cars, at.x, at.z)); const dry = Math.min(LEVELS.desktop(at.x, at.z), LEVELS.phone(at.x, at.z)) + 82.6; if (dry < low) { low = dry; wet = at; } assert(Math.abs(at.x) > 150 || at.z < -2000, `${name}: on the airfield`); }
    assert(clear >= 6, `${name}: ${round(clear)} m from something at ${round(where.x, 0)}, ${round(where.z, 0)}`); assert(road >= 6, `${name}: ${round(road)} m from a road's cars`); assert(low > .6, `${name}: ${round(low)} m above the sea at ${round(wet.x, 0)}, ${round(wet.z, 0)}`);
    return { name, clear: round(clear), road: round(road), sea: round(low) };
  }));
  check('no two of them come near each other', () => {
    let near = 1e9, who; for (let i = 0; i < seen[0].length; i++) for (let a = 0; a < seen.length; a++) for (let b = a + 1; b < seen.length; b++) { const d = seen[a][i].at.distanceTo(seen[b][i].at); if (d < near) { near = d; who = `${vehicles[a].name} and ${vehicles[b].name}`; } }
    assert(near > 12, `${who}: ${round(near)} m`); return { nearest: round(near), who };
  });
  const { stand } = await load('src/convoy.js'), at = V3(), set = new THREE.Quaternion(), wheel = V3();
  for (const [level, ground] of Object.entries(LEVELS)) check(`every wheel is on the ground as drawn: ${level}`, () => driving.map(({ name, way }) => {
    let off = 0, lean = 0, where, lift = 0;
    for (const { at: p, nose } of way) {
      if (spoil === 'ground') { at.copy(p); set.setFromUnitVectors(V3(0, 0, -1), nose); } else stand(ground, p.x, p.z, Math.atan2(-nose.x, -nose.z), at, set); lift = Math.max(lift, Math.abs(at.y - p.y));
      lean = Math.max(lean, V3(0, 1, 0).applyQuaternion(set).angleTo(V3(0, 1, 0)) * 180 / Math.PI);
      for (const side of [-1.6, 1.6]) for (const along of [-1.9, 1.4, 2.4]) { wheel.set(side, 0, along).applyQuaternion(set).add(at); const gap = Math.abs(wheel.y - ground(wheel.x, wheel.z)); if (gap > off) { off = gap; where = p; } }
    }
    assert(off <= .4, `${name}: a wheel ${round(off, 2)} m off at ${round(where.x, 0)}, ${round(where.z, 0)}`); assert(lean <= 17, `${name}: leans ${round(lean)} degrees`); assert(lift < (PLACED[level] || 3), `${name}: drawn ${round(lift)} m from where it is hit`);
    return { name, off: round(off, 2), lean: round(lean), lift: round(lift) };
  }));
  check('a destroyed one stops where it was hit, and comes back on its way', () => {
    const t = effects.convoy.movers[0].target; effects.damage(t, 99, t.position); const at = t.position.clone();
    for (let i = 0; i < 120 * 59; i++) effects.step(STEP, flight); assert(t.destroyed && t.position.distanceTo(at) < 1e-9 && t.wreck.position.distanceTo(at) < 1e-9 && t.velocity.length() === 0);
    let most = 0; for (let i = 0; i < 120 * 5; i++) { const last = t.position.clone(); effects.step(STEP, flight); most = Math.max(most, t.position.distanceTo(last)); } assert(!t.destroyed && t.mesh.visible && t.position.distanceTo(at) > 15 && most < .13, 'it drives on from there');
    effects.reset(); assert(t.position.distanceTo(seen[2][0].at) < .2, 'and a new sortie starts it again');
  });
}
void engagement;
if (failed) { console.log(`${failed} failed`); process.exitCode = 1; }
