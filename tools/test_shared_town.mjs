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
  for (const f of meta.fields) out[f.name === 'count' ? 'count_' : f.name] = ref.column(meta, buffer, f.name);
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
  if (!(t.flags[i] & 4) || t.flags[i] & 3 || !['house', 'flats', 'office', 'shop', 'hotel'].includes(town.buildings.uses[t.use[i]])) return false;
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
  const some = bright.filter((_, i) => i % 97 === 0), far = [100, 500, 600, 650, 900, 1700, 1900, 2100, 2500, 6000];
  test(`light leaving ${some.length} buildings is the same from 100 m to 6 km as windows merge`, ({ light }) => say(some.filter((b) => far.some((d) => {
    const bay = b.wall / b.columns, rise = b.height / b.storeys, n = 20, m = 25; let sum = 0;
    for (let c = 0; c < b.columns; c++) for (let s = 0; s < b.storeys; s++) for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) sum += light(b, (c + (i + 0.5) / n) * bay, (s + (j + 0.5) / m) * rise, d);
    return Math.abs(sum * bay / n * rise / m / (b.glow * unit) - 1) > 0.002;
  })).length, 'buildings that brighten or dim'), { light: (b, a, u, d) => ref.wallLight(b, a, u, d, merge, unit) },
  () => ({ light: (b, a, u, d) => ref.wallLight(b, a, u, d, merge, unit) * (d > 600 ? 1.05 : 1) }));
}
test('garages, bunkers and ruins show no light', ({ list }) => say(list.filter((b) => town.buildings.uses[b.use] === 'dark' && b.glow).length, 'dark buildings lit'), { list: every }, () => ({ list: every.map((b) => ({ ...b, glow: b.glow + 1 })) }));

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

console.log(failed ? `${failed} failed` : 'All shared town checks passed');
process.exit(failed ? 1 : 0);
