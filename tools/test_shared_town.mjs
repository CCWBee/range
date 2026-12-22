// Acceptance tests for rebuild/shared/town: node tools/test_shared_town.mjs
// Every check runs on the packed files through reference.mjs, then again on data with one thing spoiled, and has to
// notice: a line reads PASS only when the good data passes and the spoiled data does not.
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';
import * as ref from '../rebuild/shared/town/reference.mjs';
import { terrainHeight, onPavement } from '../physics.js';

const DIR = fileURLToPath(new URL('../rebuild/shared/town/', import.meta.url));
const unzip = (name) => { const b = gunzipSync(readFileSync(DIR + name)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength); };
const town = JSON.parse(readFileSync(DIR + 'town.json', 'utf8'));
const map = JSON.parse(Buffer.from(unzip('extract.json.gz')).toString('utf8'));
const table = (name) => {
  const meta = town[name], buffer = unzip(meta.file), out = { count: meta.count, meta, buffer };
  for (const f of meta.fields) out[['count', 'length'].includes(f.name) ? f.name + '_' : f.name] = ref.column(meta, buffer, f.name);
  return out;
};
const copy = (t) => Object.fromEntries(Object.entries(t).map(([k, v]) => [k, ArrayBuffer.isView(v) ? v.slice() : v]));

let failed = 0;
function test(name, check, good, spoil) {
  const wrong = check(good), noticed = check(spoil(copy(good)));
  const ok = wrong === '' && noticed !== '';
  if (!ok) failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${wrong ? `: ${wrong}` : noticed ? ` (spoiled: ${noticed})` : ': spoiled data went unnoticed'}`);
}

// ---- The map, asked independently of the scripts that built the files ----
const CELL = 32, key = (i, j) => i * 100003 + j;
function lineIndex(lines) {
  const cells = new Map();
  for (const { p, half = 0, id } of lines) for (let k = 1; k < p.length; k++) {
    const [ax, az] = p[k - 1], [bx, bz] = p[k], s = { ax, az, bx, bz, half, id };
    for (let i = Math.floor((Math.min(ax, bx) - 24) / CELL); i <= Math.floor((Math.max(ax, bx) + 24) / CELL); i++)
      for (let j = Math.floor((Math.min(az, bz) - 24) / CELL); j <= Math.floor((Math.max(az, bz) + 24) / CELL); j++) {
        const c = key(i, j); if (!cells.has(c)) cells.set(c, []); cells.get(c).push(s);
      }
  }
  // Every segment within 24 m, as (distance, segment).
  return (x, z, visit) => {
    for (const s of cells.get(key(Math.floor(x / CELL), Math.floor(z / CELL))) || []) {
      const dx = s.bx - s.ax, dz = s.bz - s.az, t = Math.max(0, Math.min(1, ((x - s.ax) * dx + (z - s.az) * dz) / (dx * dx + dz * dz || 1)));
      visit(Math.hypot(x - s.ax - t * dx, z - s.az - t * dz), s);
    }
  };
}
const inRing = (x, z, p) => {
  let inside = false;
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) if ((p[i][1] > z) !== (p[j][1] > z) && x < (p[j][0] - p[i][0]) * (z - p[i][1]) / (p[j][1] - p[i][1]) + p[i][0]) inside = !inside;
  return inside;
};
function ringIndex(list) {
  const cells = new Map();
  for (const f of list) {
    const xs = f.p.map((q) => q[0]), zs = f.p.map((q) => q[1]);
    for (let i = Math.floor(Math.min(...xs) / 64); i <= Math.floor(Math.max(...xs) / 64); i++)
      for (let j = Math.floor(Math.min(...zs) / 64); j <= Math.floor(Math.max(...zs) / 64); j++) { const c = key(i, j); if (!cells.has(c)) cells.set(c, []); cells.get(c).push(f); }
  }
  return (x, z) => (cells.get(key(Math.floor(x / 64), Math.floor(z / 64))) || []).find((f) => inRing(x, z, f.p) && !(f.holes || []).some((h) => inRing(x, z, h)));
}
const WIDTH = { trunk: 8.4, primary: 7, secondary: 6, tertiary: 5.4, residential: 4.8, unclassified: 4.2, living_street: 4.2, service: 3.2, pedestrian: 4, trunk_link: 5, primary_link: 5, tertiary_link: 5 };
const inBuilding = ringIndex(map.buildings);
const roadsNear = lineIndex(map.roads.map((r) => ({ p: r.p, half: (WIDTH[r.t.highway] || 1.4) / 2, id: r })));
const coastNear = lineIndex(map.land.filter((f) => f.t.natural === 'coastline').map((f) => ({ p: f.p })));
const pierNear = ringIndex(map.land.filter((f) => ['pier', 'breakwater', 'quay'].includes(f.t.man_made) && f.t.floating !== 'yes' && f.closed));
// The coastline ways joined into rings, for a plain inside test.
const coastRings = (() => {
  const ways = map.land.filter((f) => f.t.natural === 'coastline').map((f) => f.p.slice()), rings = [];
  const same = (a, b) => a[0] === b[0] && a[1] === b[1];
  while (ways.length) {
    const ring = ways.pop();
    while (!same(ring[0], ring.at(-1))) {
      const i = ways.findIndex((w) => same(w[0], ring.at(-1)));
      if (i < 0) break;
      ring.push(...ways.splice(i, 1)[0].slice(1));
    }
    rings.push({ p: ring });
  }
  return ringIndex(rings);
})();
const dry = (x, z) => Boolean(coastRings(x, z) || pierNear(x, z));
const count = (n, bad) => { let c = 0; for (let i = 0; i < n; i++) if (bad(i)) c++; return c; };
const say = (n, what) => (n ? `${n} ${what}` : '');

// ---- Lamps ----
const lamps = table('lamps'), kinds = town.lamps.kinds;
const roadside = new Set(['street', 'main road', 'path'].map((k) => kinds.indexOf(k)));
test('lamps by the road stand within 1.2 m of a kerb', (t) => say(count(t.count, (i) => {
  if (!roadside.has(t.kind[i])) return false;
  let best = 99; roadsNear(t.x[i], t.z[i], (d, s) => { best = Math.min(best, d - s.half); });
  return best > 1.2;
}), 'lamps off the road'), lamps, (t) => { t.x[lamps.kind.findIndex((k) => roadside.has(k))] += 9; return t; });
test('no lamp stands in a carriageway', (t) => say(count(t.count, (i) => {
  let hit = false; roadsNear(t.x[i], t.z[i], (d, s) => { if (s.id.t.highway in WIDTH && s.id.t.highway !== 'pedestrian' && !(s.id.t.tunnel && s.id.t.tunnel !== 'no') && !(s.id.t.covered && s.id.t.covered !== 'no') && d < s.half - 0.02) hit = true; });
  return hit && t.kind[i] !== kinds.indexOf('mapped');
}), 'lamps in the road'), lamps, (t) => { const r = map.roads.find((q) => q.t.highway === 'primary').p[1]; [t.x[0], t.z[0]] = r; return t; });
test('every lamp is on land or a pier', (t) => say(count(t.count, (i) => !dry(t.x[i], t.z[i])), 'lamps in the sea'), lamps, (t) => { t.x[5] = 3500; t.z[5] = -4000; return t; });
test('no lamp is inside a building', (t) => say(count(t.count, (i) => inBuilding(t.x[i], t.z[i])), 'lamps indoors'), lamps, (t) => { t.x[5] = 2889; t.z[5] = -5813; return t; });
test('no lamp stands on airfield pavement', (t) => say(count(t.count, (i) => onPavement(t.x[i], t.z[i])), 'lamps on pavement'), lamps, (t) => { t.x[5] = 11; t.z[5] = -900; return t; });
test('lamp ground heights are the game\'s ground', (t) => say(count(t.count, (i) => Math.abs(t.ground[i] - terrainHeight(t.x[i], t.z[i])) > 0.02), 'lamps off the ground'), lamps, (t) => { t.ground[7] += 0.5; return t; });
test('roads tagged unlit have no lamp of their own', (t) => {
  // A lamp whose nearest kerb belongs to an unlit road, with no lit candidate within reach of it.
  return say(count(t.count, (i) => {
    if (!roadside.has(t.kind[i])) return false;
    const near = []; roadsNear(t.x[i], t.z[i], (d, s) => { if (d - s.half < 1.2) near.push(s.id.t); });
    return near.length > 0 && near.every((r) => r.lit === 'no');
  }), 'lamps on unlit roads');
}, lamps, (t) => {
  const r = map.roads.find((q) => q.t.lit === 'no' && q.t.highway === 'residential').p, [a, b] = r, m = Math.hypot(b[0] - a[0], b[1] - a[1]);
  t.x[lamps.kind.findIndex((k) => roadside.has(k))] = (a[0] + b[0]) / 2 + (b[1] - a[1]) / m * 2.6; t.z[lamps.kind.findIndex((k) => roadside.has(k))] = (a[1] + b[1]) / 2 - (b[0] - a[0]) / m * 2.6; return t;
});
test('all eighteen mapped lamps are kept where they were mapped', (t) => {
  const at = new Set(); for (let i = 0; i < t.count; i++) if (t.flags[i] & 1) at.add(`${t.x[i].toFixed(1)} ${t.z[i].toFixed(1)}`);
  return say(map.lamps.filter((m) => !at.has(`${Math.fround(m.p[0]).toFixed(1)} ${Math.fround(m.p[1]).toFixed(1)}`)).length, 'mapped lamps missing') || (at.size === 18 ? '' : `${at.size} flagged as mapped`);
}, lamps, (t) => { t.flags.fill(0); return t; });

// ---- Night light map ----
const maps = { light4: { meta: town.light4, buffer: unzip(town.light4.file) }, light8: { meta: town.light8, buffer: unzip(town.light8.file) } };
const readLight = (name) => (x, z) => ref.lightAt(maps[name].meta, maps[name].buffer, x, z);
// A lamp standing alone gives the closed form under its head: lumens / (2 pi h squared), averaged over a texel.
const alone = [];
for (let i = 0; i < lamps.count && alone.length < 60; i++) {
  if (lamps.kind[i] !== 1) continue;
  let near = 1e9; for (let j = 0; j < lamps.count; j++) if (j !== i) near = Math.min(near, Math.hypot(lamps.x[i] - lamps.x[j], lamps.z[i] - lamps.z[j]));
  if (near > 62) alone.push(i);
}
test(`light under ${alone.length} lone lamps is what their lumens give`, (f) => {
  if (alone.length < 20) return 'too few lone lamps';
  return say(alone.filter((i) => {
    const h = lamps.height[i], c = 2 * Math.PI, m = maps.light4.meta;
    // The same texel mean, worked out here from the formula.
    const u = Math.floor((lamps.x[i] - m.origin[0]) / 4), v = Math.floor((lamps.z[i] - m.origin[1]) / 4), cx = m.origin[0] + (u + 0.5) * 4, cz = m.origin[1] + (v + 0.5) * 4;
    let want = 0;
    for (const a of [-1, 1]) for (const b of [-1, 1]) {
      const dx = cx + a - lamps.x[i], dz = cz + b - lamps.z[i], d = Math.hypot(dx, dz), turn = lamps.facing[i] * 2 * Math.PI;
      want += lamps.lumens[i] / c * h / (h * h + d * d) ** 1.5 * (1 + lamps.beam[i] * (dx * Math.cos(turn) + dz * Math.sin(turn)) / d) / 4;
    }
    return Math.abs(f.read(cx, cz) / want - 1) > 0.03;
  }).length, 'lamps too bright or too dim');
}, { read: readLight('light4') }, (f) => ({ read: (x, z) => f.read(x + 4, z) }));
test('the light map is dark far from any lamp and never negative', (f) => {
  let bad = 0;
  for (let k = 0; k < 4000; k++) {
    const x = -5600 + (k * 7919 % 11000), z = -13000 + (k * 6607 % 16500);
    let near = 1e9; for (let j = 0; j < lamps.count; j++) near = Math.min(near, Math.hypot(x - lamps.x[j], z - lamps.z[j]));
    const e = f.read(x, z); if (!(e >= 0) || (near > 120 && e > 0)) bad++;
  }
  return say(bad, 'places wrong');
}, { read: readLight('light4') }, (f) => ({ read: (x, z) => f.read(x, z) + 0.05 }));
{
  // Behind a wall: for a lamp and a building, a texel the whole building hides from every lamp has to be dark.
  const walls = lineIndex(map.buildings.filter((b) => !['roof', 'canopy', 'no', 'bunker', 'ruins', 'collapsed'].includes(b.t.building)).map((b) => ({ p: [...b.p, b.p[0]], id: b })));
  const cross = (ax, az, bx, bz, s) => {
    const d = (bx - ax) * (s.bz - s.az) - (bz - az) * (s.bx - s.ax); if (Math.abs(d) < 1e-9) return false;
    const t = ((s.ax - ax) * (s.bz - s.az) - (s.az - az) * (s.bx - s.ax)) / d, u = ((s.ax - ax) * (bz - az) - (s.az - az) * (bx - ax)) / d;
    return t > 0 && t < 1 && u >= 0 && u <= 1;
  };
  const hidden = (x, z, i) => {
    let hits = 0; const n = Math.ceil(Math.hypot(x - lamps.x[i], z - lamps.z[i]) / 12);
    for (let k = 0; k <= n && !hits; k++) walls(x + (lamps.x[i] - x) * k / n, z + (lamps.z[i] - z) * k / n, (d, s) => { if (cross(x, z, lamps.x[i], lamps.z[i], s)) hits++; });
    return hits > 0;
  };
  const shaded = [];
  for (let k = 0; k < 60000 && shaded.length < 150; k++) {
    const x = -6144 + 4 * Math.floor((2300 + k * 131 % 1500 + 6144) / 4) + 2, z = -13312 + 4 * Math.floor((-7200 + k * 97 % 1500 + 13312) / 4) + 2;
    const near = []; for (let i = 0; i < lamps.count; i++) if (Math.hypot(x - lamps.x[i], z - lamps.z[i]) < lamps.height[i] * 6.5 + 3) near.push(i);
    const spots = [[-4, -4], [4, -4], [4, 4], [-4, 4], [0, 0], [-4, 0], [4, 0], [0, -4], [0, 4]];
    if (near.length && spots.every(([a, b]) => !inBuilding(x + a, z + b)) && near.every((i) => spots.every(([a, b]) => hidden(x + a, z + b, i)))) shaded.push([x, z, near]);
  }
  test(`${shaded.length} open places hidden from every lamp are dark`, (f) => (shaded.length < 40 ? 'too few places' : say(shaded.filter(([x, z]) => f.read(x, z) > 0.05).length, 'places lit through a wall')),
    { read: readLight('light4') }, () => ({ read: (x, z) => shaded.find((s) => s[0] === x && s[1] === z)[2].reduce((e, i) => { const h = lamps.height[i]; return e + lamps.lumens[i] / 6.283 * h / (h * h + (x - lamps.x[i]) ** 2 + (z - lamps.z[i]) ** 2) ** 1.5; }, 0) }));
}
test('the phone map holds the same light as the desktop map', (f) => {
  const total = (name, read) => { let e = 0; const s = town[name].step; for (let x = 1200; x < 4000; x += s) for (let z = -7200; z < -4800; z += s) e += read(x + s / 2, z + s / 2) * s * s; return e; };
  const r = total('light8', f.read) / total('light4', readLight('light4'));
  return Math.abs(r - 1) < 0.06 ? '' : `ratio ${r.toFixed(3)}`;
}, { read: readLight('light8') }, (f) => ({ read: (x, z) => f.read(x, z) * 1.1 }));

// ---- Districts ----
const districts = JSON.parse(readFileSync(DIR + 'districts.json', 'utf8')), houses = table('buildings');
const rowOf = new Map();
for (let i = 0; i < houses.count; i++) rowOf.set(houses.id[i], i);
const parishRings = map.parishes.find((p) => p.name === 'St Helier').rings;
const holding = (list, x, z) => list.flatMap((d, k) => (d.polygons.some((p) => inRing(x, z, p.outline) && !p.holes.some((h) => inRing(x, z, h))) ? [k] : []));
test('each building in the parish is in one district, the one its row names', (d) => {
  let inside = 0, wrong = 0;
  for (let i = 0; i < houses.count; i++) {
    const x = houses.x[i], z = houses.z[i]; if (!parishRings.some((r) => inRing(x, z, r))) continue;
    inside++; const at = holding(d.list, x, z); if (at.length !== 1 || at[0] !== houses.district[i] || !(houses.flags[i] & 4)) wrong++;
  }
  return inside < 2000 ? `only ${inside} buildings` : say(wrong, 'buildings in no district, or two');
}, { list: districts.districts }, (d) => ({ list: d.list.map((q, k) => (k === 5 ? d.list[6] : q)) }));
test('ordinary buildings keep to the storeys and walls of their district', (t) => say(count(t.count, (i) => {
  if (!(t.flags[i] & 4) || t.flags[i] & 11 || !['house', 'flats', 'office', 'shop', 'hotel'].includes(town.buildings.uses[t.use[i]])) return false;
  const d = districts.districts[t.district[i]], top = Math.max(...Object.keys(d.storeys).map(Number));
  return t.storeys[i] > top || !(town.districts.walls[t.colour[i]] in d.walls);
}), 'buildings out of character'), houses, (t) => { t.storeys[houses.flags.findIndex((f, i) => f === 4 && town.buildings.uses[houses.use[i]] === 'shop')] = 9; return t; });
test('heights from the published list reach the table', (t) => say(districts.tall.filter((q) => { const i = rowOf.get(q.id); return i === undefined || Math.abs(t.height[i] - q.height) > 0.13 || t.storeys[i] !== q.storeys; }).length, 'tall buildings wrong'),
  houses, (t) => { t.height[rowOf.get(districts.tall[0].id)] = 9; return t; });
test('building ground heights are the ground of the game', (t) => say(count(t.count, (i) => Math.abs(t.ground[i] - terrainHeight(t.x[i], t.z[i])) > 0.05), 'buildings off the ground'), houses, (t) => { t.ground[9] -= 1; return t; });

// ---- Windows ----
const storeyLight = new Uint16Array(unzip(town.storeys.file)), { merge, unit } = town.buildings;
const building = (i) => ({ ...Object.fromEntries(town.buildings.fields.map((f) => [f.name, houses[f.name][i]])), storeyLight: storeyLight.subarray(houses.first[i], houses.first[i] + houses.storeys[i]) });
const every = Array.from({ length: houses.count }, (_, i) => building(i));
const bright = every.filter((b) => b.glow > 0);
test('panes add up to the packed storeys, and storeys to the glow, exactly', ({ list }) => say(list.filter((b) => {
  let whole = 0;
  for (let s = 0; s < b.storeys; s++) { let sum = 0; for (let c = 0; c < b.columns; c++) sum += ref.pane(b, s, c); if (sum !== b.storeyLight[s]) return true; whole += sum; }
  return whole !== b.glow;
}).length, 'buildings whose sums differ'), { list: every }, () => ({ list: every.map((b) => ({ ...b, glow: Math.round(b.columns * (b.lit0 * b.level0 + (b.storeys - 1) * b.lit * b.level) / 256) })) }));
{
  // Walk over the wall of a spread of buildings, adding up its luminance, from 100 m to 6 km.
  const some = bright.filter((_, i) => i % 97 === 0), far = [100, 500, 600, 650, 900, 950, 1000, 1050, 1700, 1900, 2100, 2500, 6000];
  test(`light leaving ${some.length} buildings is the same from 100 m to 6 km as windows merge`, ({ light }) => say(some.filter((b) => far.some((d) => {
    const bay = b.wall / b.columns, rise = b.height / b.storeys, n = 20, m = 25; let sum = 0;
    for (let c = 0; c < b.columns; c++) for (let s = 0; s < b.storeys; s++) for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) sum += light(b, (c + (i + 0.5) / n) * bay, (s + (j + 0.5) / m) * rise, d);
    return Math.abs(sum * bay / n * rise / m / (b.glow * unit) - 1) > 0.002;
  })).length, 'buildings that brighten or dim'), { light: (b, a, u, d) => ref.wallLight(b, a, u, d, merge, unit) },
  () => ({ light: (b, a, u, d) => ref.wallLight(b, a, u, d, merge, unit) * (d > 600 ? 1.05 : 1) }));
  test('the same holds with the phone\'s shorter fade', ({ light }) => say(some.filter((b) => far.some((d) => {
    const bay = b.wall / b.columns, rise = b.height / b.storeys, n = 20, m = 25; let sum = 0;
    for (let c = 0; c < b.columns; c++) for (let s = 0; s < b.storeys; s++) for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) sum += light(b, (c + (i + 0.5) / n) * bay, (s + (j + 0.5) / m) * rise, d);
    return Math.abs(sum * bay / n * rise / m / (b.glow * unit) - 1) > 0.002;
  })).length, 'buildings that brighten or dim'), { light: (b, a, u, d) => ref.wallLight(b, a, u, d, merge.phone || merge, unit) },
  () => ({ light: (b, a, u, d) => ref.wallLight(b, a, u, d, merge, unit) * (d > 600 ? 1.05 : 1) }));
}
{
  // Which rows must be dark, and which the game already draws, are worked out from the game's own lists and the mapped
  // tags, not from the table's own columns.
  const asset = (name) => JSON.parse(readFileSync(new URL(`../assets/${name}.json`, import.meta.url), 'utf8'));
  const bunkers = new Set(asset('bunkers').map((b) => b.id));
  const tags = new Map(map.buildings.map((b) => [b.id, b.t]));
  const shut = (t) => ['garage', 'garages', 'shed', 'bunker', 'ruins', 'collapsed', 'roof', 'canopy', 'construction'].includes(t.building) || t.military === 'bunker' || 'bunker_type' in t;
  test('garages, bunkers and ruins show no light', ({ list }) => say(list.filter((b) => b.glow && (bunkers.has(b.id) || shut(tags.get(b.id)))).length, 'of them lit'),
    { list: every }, () => ({ list: every.map((b) => ({ ...b, glow: b.glow + 1 })) }));

  // The game leaves these out of its houses because it has models for them: the airport, the wartime structures, the
  // Noirmont battery, the buildings inside Elizabeth Castle, and everything close round six landmarks.
  const airport = new Set(asset('airport_geometry').buildings.map((b) => b.id));
  const castle = new Set([179261396, 193299238, 211387417, 211387418, 211387419, 211387420, 211387421, 211387422, 211387423, 211387424, 211387425, 211387426, 211387427, 211387428, 211387610, 211388801, 296679217, 296684427]);
  const reach = { "Saint Aubin's Fort": 30, 'Elizabeth Castle': 80, 'Mont Orgueil Castle': 46, 'Corbière Lighthouse': 20, 'Fort Henry': 30, 'Fort Regent': 135 };
  const sites = asset('landmarks'), round = Object.entries(reach).map(([name, r]) => [sites.find((s) => s.name === name).point, r]);
  const footprint = new Map(asset('settlement').features.filter((f) => f.kind === 'building').map((f) => [f.id, f.points]));
  const theirs = (b) => {
    const p = footprint.get(b.id);
    const x = p ? p.reduce((a, q) => a + q[0], 0) / p.length : b.x, z = p ? p.reduce((a, q) => a + q[1], 0) / p.length : b.z;
    if (airport.has(b.id) || bunkers.has(b.id) || castle.has(b.id) || (p && x > 3790 && x < 4110 && z > -2360 && z < -2150)) return true;
    return round.some(([at, r]) => Math.hypot(x - at[0], z - at[1]) < r);
  };
  // A landmark of this data standing inside one of those circles is still this data's to draw.
  const drawn = every.filter((b) => !(b.flags & 8) && theirs(b));
  test(`${drawn.length} buildings the game draws itself are marked and unlit`, ({ list }) => (list.length < 250 ? `only ${list.length} found` : say(list.filter((b) => !(b.flags & 16) || b.glow || b.columns).length, 'lit or unmarked')),
    { list: drawn }, () => ({ list: drawn.map((b, i) => (i ? b : { ...b, flags: b.flags & ~16 })) }));
  test('no other building is marked as drawn by the game', ({ list }) => say(list.filter((b) => b.flags & 16 && (b.flags & 8 || !theirs(b))).length, 'marked wrongly'),
    { list: every }, () => ({ list: every.map((b, i) => (i ? b : { ...b, flags: b.flags | 16 })) }));
}

// ---- Traffic ----
const cars = table('traffic'), paths = new Float32Array(unzip(town.paths.file)), tick = town.paths.step;
const times = [0, 1.37, 59.99, 611.25, 3600.1, 86400.4];
const car = (i) => ({ start: cars.start[i], count: cars.count_[i], phase: cars.phase[i] });
const DRIVEN = ['trunk', 'primary', 'secondary', 'tertiary', 'unclassified', 'residential', 'living_street', 'trunk_link', 'primary_link', 'tertiary_link'];
const carriageways = lineIndex(map.roads.filter((r) => DRIVEN.includes(r.t.highway)).map((r) => ({ p: r.p, half: WIDTH[r.t.highway] / 2, id: r })));
const places = (f, list = times) => list.flatMap((t) => Array.from({ length: town.traffic.count }, (_, i) => f.at(car(i), t)));
const drivenBy = { at: (c, t) => ref.carAt(c, paths, tick, t) };
test('every car is on a carriageway, between samples as well as on them', (f) => say(places(f).filter(([x, , z]) => {
  let best = 99; carriageways(x, z, (d, s) => { best = Math.min(best, d - s.half); }); return best > 0;
}).length, 'cars off the road'), drivenBy, () => ({ at: (c, t) => { const p = ref.carAt(c, paths, tick, t); return [p[0] + 4, p[1], p[2], p[3]]; } }));
test('no car is in the sea or indoors', (f) => say(places(f, [0, 611.25]).filter(([x, , z]) => !dry(x, z) || (() => {
  const b = inBuilding(x, z); if (!b) return false;
  let under = false; carriageways(x, z, (d, s) => { if (d < s.half + 1 && (s.id.t.tunnel || s.id.t.covered)) under = true; });
  return !under;
})()).length, 'cars in the sea or indoors'), drivenBy, () => ({ at: (c, t) => { const p = ref.carAt(c, paths, tick, t); return [p[0] + 60, p[1], p[2], p[3]]; } }));
test('cars keep left on two-way roads', (f) => {
  let seen = 0, right = 0;
  for (const [x, , z, h] of places(f)) {
    // Only where one road is near, so that the side is not in doubt at a junction.
    const near = new Set(); let best = 99, seg = null;
    carriageways(x, z, (d, s) => { if (d < 14) near.add(s.id); if (d < best) { best = d; seg = s; } });
    if (near.size !== 1 || seg.id.t.oneway || seg.id.t.junction) continue;
    const m = Math.hypot(seg.bx - seg.ax, seg.bz - seg.az), sx = (seg.bx - seg.ax) / m, sz = (seg.bz - seg.az) / m, fx = Math.cos(h), fz = Math.sin(h);
    if (Math.abs(sx * fx + sz * fz) < 0.94) continue;
    seen++; // up cross forward is left: (fz, -fx)
    if ((x - seg.ax) * -sz * Math.sign(sx * fx + sz * fz) + (z - seg.az) * sx * Math.sign(sx * fx + sz * fz) > -0.1) right++;
  }
  return seen < 4000 ? `only ${seen} cars to judge` : say(right, `of ${seen} cars on the wrong side`);
}, drivenBy, () => ({ at: (c, t) => { const p = ref.carAt(c, paths, tick, -t); return [p[0], p[1], p[2], p[3] + Math.PI]; } }));
test('on the bay road a car heading for St Aubin is on the seaward side', (f) => {
  // West along the shore of the bay is towards +z, and the sea is towards +x.
  let seen = 0, wrong = 0;
  const road = lineIndex(map.roads.filter((r) => r.t.highway === 'trunk' && r.t.name === 'Route de la Haule' && !r.t.oneway).map((r) => ({ p: r.p })));
  for (const [x, , z, h] of places(f)) {
    if (z < -3420 || z > -3250) continue;
    let best = 99, seg; road(x, z, (d, s) => { if (d < best) { best = d; seg = s; } });
    if (best > 4) continue;
    seen++; const onLine = seg.ax + (seg.bx - seg.ax) * (z - seg.az) / (seg.bz - seg.az);
    if ((x > onLine) !== (Math.sin(h) > 0)) wrong++;
  }
  return seen < 20 ? `only ${seen} cars seen` : say(wrong, `of ${seen} cars on the landward side`);
}, drivenBy, () => ({ at: (c, t) => { const p = ref.carAt(c, paths, tick, t); return [p[0], p[1], p[2], p[3] + Math.PI]; } }));
{
  // Follow one car of each round right round, a frame at a time, across the place where the round closes.
  const rounds = new Map(); for (let i = 0; i < town.traffic.count; i++) if (!rounds.has(cars.start[i])) rounds.set(cars.start[i], i);
  const frame = 1 / 20;
  test(`no car on any of ${rounds.size} rounds stops, jumps or shows a seam`, (f) => {
    let bad = 0;
    for (const i of rounds.values()) {
      const c = car(i), lap = c.count * tick; let last = f.at(c, 0), slow = 99, fast = 0;
      for (let t = frame; t < lap + 2; t += frame) { const p = f.at(c, t), v = Math.hypot(p[0] - last[0], p[2] - last[2]) / frame; slow = Math.min(slow, v); fast = Math.max(fast, v); last = p; }
      if (slow < 2 || fast > 17 * 0.85 * 1.05) bad++;
    }
    return say(bad, 'rounds with a stop or a jump');
  }, drivenBy, () => ({ at: (c, t) => ref.carAt({ ...c, count: c.count - 20 }, paths, tick, t) }));
}
test('car heights are on the ground', (f) => say(places(f, [0, 611.25]).filter(([x, y, z]) => Math.abs(y - terrainHeight(x, z)) > 1.2).length, 'cars off the ground'), drivenBy, () => ({ at: (c, t) => { const p = ref.carAt(c, paths, tick, t); return [p[0], p[1] + 2, p[2], p[3]]; } }));
{
  const lengths = {}; for (const r of map.roads) if (DRIVEN.includes(r.t.highway)) for (let k = 1; k < r.p.length; k++) lengths[r.t.highway] = (lengths[r.t.highway] || 0) + Math.hypot(r.p[k][0] - r.p[k - 1][0], r.p[k][1] - r.p[k - 1][1]);
  const flowOf = (f, n) => { // cars a kilometre of drawn road, for the first n rows
    const on = {}; for (const t of times) for (let i = 0; i < n; i++) { const [x, , z] = f.at(car(i), t); let best = 99, kind; carriageways(x, z, (d, s) => { if (d - s.half < best) { best = d - s.half; kind = s.id.t.highway; } }); on[kind] = (on[kind] || 0) + 1; }
    return ['trunk', 'primary', 'secondary', 'tertiary', 'unclassified', 'residential'].map((k) => on[k] / times.length / lengths[k] * 1000 * town.traffic.count / n);
  };
  let shown;
  test('busier classes of road carry more cars', (f) => { const v = flowOf(f, 3000); shown = shown || v; return v.every((q, i) => i === 0 || q < v[i - 1]) ? '' : `cars a kilometre ${v.map((q) => q.toFixed(1))}`; }, drivenBy,
    () => ({ at: (c, t) => { const p = map.roads.filter((r) => r.t.highway === 'residential')[c.start % 700].p[0]; return [p[0], 0, p[1], 0]; } }));
  console.log(`     cars a kilometre, trunk to residential: ${shown.map((q) => q.toFixed(1)).join(', ')}`);
  test('the first half of the cars is a fair half for the phone', (f) => { const a = flowOf(f, 3000), b = flowOf(f, 1500); return a.slice(0, 3).every((q, i) => Math.abs(b[i] / q - 1) < 0.15) ? '' : `halves differ: ${a.map((q, i) => (b[i] / q).toFixed(2))}`; }, drivenBy,
    () => ({ at: (c, t) => ref.carAt({ ...c, start: 0, count: 200 }, paths, tick, t).map((v, k) => (c.phase < 0.5 && k === 0 ? v + 500 : v)) }));
}

// ---- Lights for shipping, streaks and berths ----
const sea = JSON.parse(readFileSync(DIR + 'sealights.json', 'utf8')), named = (n) => sea.lights.find((l) => l.name === n);
const swap = (f) => { const c = JSON.parse(JSON.stringify(sea)); f(c); return c; };
// Eyes at a true bearing from a light, through the game's own way of laying out the compass: north is -x turned 7.2 degrees.
const seenFrom = (l, bearing, t, away = 9000) => { // where a ship that sees the light on `bearing` stands
  const a = (bearing + 180) * Math.PI / 180, e = Math.sin(a), n = Math.cos(a), k = 82.8 * Math.PI / 180;
  return ref.seaLight(l, l.position[0] + away * (e * Math.cos(k) - n * Math.sin(k)), l.position[2] + away * (-e * Math.sin(k) - n * Math.cos(k)), t - l.offset);
};
const isRed = (s) => s && s.rgb[0] > 5 * s.rgb[1];
test('Corbière is 5 seconds on and 5 off, white to the north-west and red over the reefs', (d) => {
  const l = d.lights.find((q) => q.name === 'La Corbiere'); const at = (b, t) => seenFrom(l, b, t);
  // Bearings from seaward: white 247 to 294, red to 328, white to 148, red to 247.
  const right = at(270, 1) && !isRed(at(270, 1)) && isRed(at(310, 4.9)) && !isRed(at(50, 0)) && at(50, 0) && isRed(at(200, 2)) && !at(270, 5.1) && !at(200, 9.9) && at(270, 10.1);
  return right ? '' : 'wrong colour or time';
}, sea, () => swap((c) => { for (const s of c.lights.find((q) => q.name === 'La Corbiere').sectors) s.from += Math.PI; }));
test('Noirmont gives four flashes every 12 seconds', (d) => {
  const l = d.lights.find((q) => q.name === 'Noirmont Point'); let up = 0, last = false;
  for (let t = 0.01; t < 24; t += 0.02) { const on = !!ref.seaLight(l, 9000, 0, t); if (on && !last) up++; last = on; }
  return Math.abs(up - 8) <= 1 && Math.abs(l.sectors[0].period - 12) < 1e-6 ? '' : `${up} flashes in 24 s`;
}, sea, () => swap((c) => { c.lights.find((q) => q.name === 'Noirmont Point').sectors[0].cycle = [1, 11]; }));
test("St Aubin's north pier shows a steady white sector beside its flashing red light", (d) => {
  // On a bearing of 254 degrees the directional light is white, whatever the all-round light above it is doing.
  const rows = d.lights.filter((l) => l.id === 1543875521);
  const shows = rows.map((l) => Array.from({ length: 40 }, (_, k) => { const s = seenFrom(l, 254, 0.05 + k / 10); return !s ? 'dark' : isRed(s) ? 'red' : 'white'; }));
  const count = (list, what) => list.filter((v) => v === what).length;
  const steady = shows.some((v) => count(v, 'white') === 40), flashing = shows.some((v) => count(v, 'red') === 20 && count(v, 'dark') === 20);
  return steady && flashing ? '' : `${rows.length} row, ${shows.map((v) => `white ${count(v, 'white')} red ${count(v, 'red')} dark ${count(v, 'dark')} of 40`).join('; ')}`;
}, sea, () => swap((c) => { for (const l of c.lights) if (l.id === 1543875521) for (const s of l.sectors) if (s.colour === 'white') s.cycle = [2, 2]; }));
test('every rhythm adds up to its period and is marked for checking', (d) => say(d.lights.filter((l) => !l.needsCurrentList || !l.sectors.length || l.sectors.some((s) => Math.abs(s.cycle.reduce((a, b) => a + b, 0) - s.period) > 1e-6 || s.cycle.length % 2 || s.cycle.some((v) => v < 0) || !['mapped', 'assumed'].includes(s.rhythm))).length, 'lights wrong'),
  sea, () => swap((c) => { delete c.lights[3].needsCurrentList; }));
test('lights stand clear of the ground and shine over water', (d) => say(d.lights.filter((l) => {
  const [x, y, z] = l.position; if (y < d.sea + 1 || (dry(x, z) && y < terrainHeight(x, z) + 1)) return true;
  return !l.sectors.every((s) => { const a = (s.from ?? 0) + (s.sweep ?? 0) / 2; return [500, 1500, 3000, 6000, 9000].some((r) => !dry(x + r * Math.cos(a), z + r * Math.sin(a))) || s.from === undefined; });
}).length, 'lights buried or shining inland'), sea, () => swap((c) => { c.lights[0].position[1] = -90; }));
const boats = table('berths'), mirrors = table('streaks');
const corners = (t, i) => { const c = Math.cos(t.heading[i]), s = Math.sin(t.heading[i]), l = t.length_[i] / 2, b = t.beam[i] / 2; return [[l, b], [l, -b], [-l, -b], [-l, b]].map(([u, v]) => [t.x[i] + u * c - v * s, t.z[i] + u * s + v * c]); };
const marinas = map.land.filter((f) => f.t.leisure === 'marina' && f.closed);
test('boats float, inside the harbour they are listed under', (t) => say(count(t.count, (i) => {
  const at = corners(t, i); if (at.some(([x, z]) => dry(x, z))) return true;
  const name = town.berths.marinas[t.marina[i]], ring = marinas.find((m) => m.t.name === name);
  // St Aubin has no mapped outline: its pool lies between the shore and the two piers.
  if (name === 'St Aubin Harbour') return at.some(([x, z]) => !inRing(x, z, [[2134, -2418], [2134, -2512], [2208, -2604], [2222, -2628], [2306, -2556], [2332, -2489], [2222, -2424], [2165, -2415]]));
  return ring ? at.some(([x, z]) => !inRing(x, z, ring.p)) : false;
}), 'boats aground or outside'), boats, (t) => { t.x[4] = 2800; t.z[4] = -6300; return t; });
test('no two boats overlap', (t) => {
  let bad = 0; const q = Array.from({ length: t.count }, (_, i) => corners(t, i));
  const apart = (a, b) => [a, b].some((r) => [0, 1].some((k) => { const n = [r[k + 1][1] - r[k][1], r[k][0] - r[k + 1][0]], p = (s) => s.map((c) => c[0] * n[0] + c[1] * n[1]); return Math.max(...p(a)) < Math.min(...p(b)) || Math.max(...p(b)) < Math.min(...p(a)); }));
  for (let i = 0; i < t.count; i++) for (let j = i + 1; j < t.count; j++) if (Math.hypot(t.x[i] - t.x[j], t.z[i] - t.z[j]) < (t.length_[i] + t.length_[j]) / 2 + 2 && !apart(q[i], q[j])) bad++;
  return say(bad, 'pairs overlap');
}, boats, (t) => { t.x[8] = t.x[9]; t.z[8] = t.z[9]; return t; });
{
  // Eyes all round each lamp at many heights and distances, then a ring of eyes round the main harbour. Wherever a
  // streak is given, its middle and the whole stretch it is drawn along have to be water, on the line to the eye.
  const row = (t, i) => Object.fromEntries(mirrors.meta.fields.map((f) => [f.name, f.count > 1 ? t[f.name].subarray(i * f.count, (i + 1) * f.count) : t[f.name][i]]));
  const judge = (t, eyes) => {
    let seen = 0, land = 0, off = 0, long = 0;
    for (let i = 0; i < t.count; i++) {
      const s = row(t, i);
      for (const eye of eyes(s)) {
        const found = ref.streakAt(s, sea.sea, eye); if (!found) continue;
        const [x, , z] = found.point || found, dx = eye[0] - s.x, dz = eye[2] - s.z, way = Math.hypot(dx, dz), d = Math.hypot(x - s.x, z - s.z);
        seen++;
        // Never longer than the streak at the mirror point would be, 0.55 to 1.9 of its distance and 14 m.
        if (found.to - found.from > 1.35 * s.height / (s.height + eye[1] - sea.sea) * way + 14.01) long++;
        if (Math.abs((x - s.x) * dz - (z - s.z) * dx) / way > 0.01 || d > way || (x - s.x) * dx + (z - s.z) * dz < 0) off++;
        const along = found.point ? [d, found.from, found.to, ...[1, 2, 3, 4, 5, 6, 7].map((k) => found.from + (found.to - found.from) * k / 8)] : [d];
        if (along.some((r) => dry(s.x + dx / way * r, s.z + dz / way * r))) land++;
      }
    }
    return { seen, land, off, long };
  };
  const report = ({ seen, land, off, long }, least) => (seen < least ? `only ${seen} streaks` : land || off || long ? `${land} of ${seen} streaks reach land, ${off} off the line to the eye, ${long} stretched` : '');
  const round = (s) => Array.from({ length: 48 }, (_, k) => {
    const a = (k + 0.37) * Math.PI / 24;
    return [[10, 60], [10, 400], [30, 250], [100, 600], [100, 1500], [300, 1500], [300, 3000], [900, 3000]].map(([up, away]) => [s.x + away * Math.cos(a), sea.sea + up, s.z + away * Math.sin(a)]);
  }).flat();
  test('a streak stays on open water, on the line from its lamp to the eye, from all round', (t) => report(judge(t, round), 5000), mirrors,
    (t) => { if (t.far) t.far.fill(600); else t.open.fill(65535); return t; });
  const harbourEyes = Array.from({ length: 72 }, (_, k) => [[5, 300], [100, 1500], [300, 1500], [300, 3000], [900, 3000]].map(([up, away]) => [3300 + away * Math.cos(k * Math.PI / 36), sea.sea + up, -5850 + away * Math.sin(k * Math.PI / 36)])).flat();
  test('streaks seen from eyes round the harbour stay on the water', (t) => report(judge(t, () => harbourEyes), 5000), mirrors,
    (t) => { if (t.near) t.near.fill(0); else t.shore.fill(0); return t; });
}

// ---- Landmarks ----
const marks = JSON.parse(readFileSync(DIR + 'landmarks.json', 'utf8')), body = town.landmarks;
{
  const raw = unzip(body.file), view = new DataView(raw), index = new Uint16Array(raw, body.indexOffset);
  const corner = (s, k) => { const at = (index[s.firstIndex + k] + s.baseVertex) * body.stride; return [0, 4, 8].map((o) => view.getFloat32(at + o, true)).concat([12, 13, 14].map((o) => view.getInt8(at + o) / 127)); };
  const good = { corner };
  test('every face of a landmark looks outwards', ({ corner: at }) => {
    // Along each edge two faces run opposite ways, and the solid they bound has a positive volume.
    const wrong = [];
    for (const s of marks.sites) for (const p of s.pieces) {
      let volume = 0; const edges = new Map(), first = at(s, p.first);
      for (let k = p.first; k < p.first + p.count; k += 3) {
        const [a, b, c] = [0, 1, 2].map((i) => at(s, k + i)), u = [0, 1, 2].map((i) => b[i] - a[i]), v = [0, 1, 2].map((i) => c[i] - a[i]);
        const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
        volume += n[0] * (a[0] - first[0]) + n[1] * (a[1] - first[1]) + n[2] * (a[2] - first[2]);
        if (n[0] * a[3] + n[1] * a[4] + n[2] * a[5] <= 0) wrong.push(`${s.name} ${p.name} normal`);
        for (const [q, r] of [[a, b], [b, c], [c, a]]) { const key = [q, r].map((w) => w.slice(0, 3).map((x) => x.toFixed(3)).join()).join('|'); edges.set(key, (edges.get(key) || 0) + 1); }
      }
      if ([...edges.values()].some((e) => e > 1)) wrong.push(`${s.name} ${p.name} edge`);
      if (volume <= 0 && !['parapet'].includes(p.name)) wrong.push(`${s.name} ${p.name} inside out`);
    }
    return wrong.length ? `${wrong.length}: ${[...new Set(wrong)].slice(0, 5).join('; ')}` : '';
  }, good, () => ({ corner: (s, k) => corner(s, k % 3 === 1 ? k + 1 : k % 3 === 2 ? k - 1 : k) }));
  test('landmarks have their stated height, stand on the ground and replace mapped buildings', ({ corner: at }) => {
    // `height` is the top of the building as its source gives it. A plant room may stand above that, and then `top`
    // says how high the whole thing reaches.
    const wrong = marks.sites.filter((s) => {
      let top = -99, bare = -99, low = 99;
      for (const p of s.pieces) for (let k = p.first; k < p.first + p.count; k++) { const y = at(s, k)[1]; top = Math.max(top, y); low = Math.min(low, y); if (p.name !== 'plant') bare = Math.max(bare, y); }
      return !(Math.abs(bare - s.height) <= 0.2 && Math.abs(top - (s.top ?? s.height)) <= 0.2) || low > -1 || Math.abs(s.position[1] - terrainHeight(s.position[0], s.position[2])) > 5 || !s.replaces.every((id) => houses.flags[rowOf.get(id)] & 8);
    });
    return say(wrong.length, 'landmarks wrong');
  }, good, () => ({ corner: (s, k) => corner(s, k).map((v, i) => (i === 1 ? v * 1.2 : v)) }));
  test('landmarks keep within 20,000 triangles', (d) => (d.triangles <= 20000 && marks.sites.reduce((n, s) => n + s.indices / 3, 0) === body.triangles ? '' : `${d.triangles} triangles`), { triangles: body.triangles }, () => ({ triangles: 20001 }));
}

test('the windows of a landmark fit its own walls', ({ t }) => say(marks.sites.reduce((n, s) => n + s.replaces.filter((id) => {
  const i = rowOf.get(id), wall = s.walls[id];
  if (!wall) return t.columns[i] !== 0 || t.glow[i] !== 0;
  const raw = unzip(body.file), view = new DataView(raw), index = new Uint16Array(raw, body.indexOffset);
  const tops = s.pieces.filter((p) => ['walls', 'parapet'].includes(p.name)).map((p) => { let y = -99; for (let k = p.first; k < p.first + p.count; k++) y = Math.max(y, view.getFloat32((index[s.firstIndex + k] + s.baseVertex) * body.stride + 4, true)); return y; });
  return Math.abs(t.height[i] - wall[0]) > 0.13 || t.storeys[i] !== wall[1] || !tops.some((y) => Math.abs(y - wall[0]) < 0.1);
}).length, 0), 'landmark walls and window rows disagree'), { t: houses }, () => { const c = copy(houses); c.height[rowOf.get(177466803)] = 14; return { t: c }; });

console.log(failed ? `${failed} failed` : 'All shared town checks passed');
process.exit(failed ? 1 : 0);
