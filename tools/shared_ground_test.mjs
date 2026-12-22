// Checks on the shared runway, shore and smoke data: each rule is tried on the stored files and then on a copy with
// one thing broken, which it must refuse.   node tools/shared_ground_test.mjs [lights|waves|smoke]
import { readFileSync, existsSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { fileURLToPath, pathToFileURL } from 'node:url';

const home = fileURLToPath(new URL('../rebuild/shared/ground/', import.meta.url));
const load = (name) => import(pathToFileURL(home + name).href), json = (name) => JSON.parse(readFileSync(home + name, 'utf8'));
const only = process.argv[2]; let failed = 0;
const say = (ok, name, note = '') => { if (!ok) failed++; console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${note !== '' ? ` (${note})` : ''}`); };
/** `rule(data)` returns '' when the data keeps it, or what is wrong. */
function hold(name, rule, good, breaks) {
  const wrong = rule(good); say(!wrong, name, wrong);
  for (const [how, bad] of Object.entries(breaks)) say(!!rule(bad), `  refuses ${how}`);
}

if (!only || only === 'lights') {
  const { lampsOf, lampSeen } = await load('lights.mjs');
  const table = json('lights.json'), site = json('../../../assets/airport_geometry.json').airport;
  const copy = (change) => { const t = structuredClone(table); change(t); return t; };
  const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], far = mid(site.runway[0], site.runway[1]), near = mid(site.runway[2], site.runway[3]);
  const L = Math.hypot(far[0] - near[0], far[1] - near[1]), dir = [(far[0] - near[0]) / L, (far[1] - near[1]) / L];
  const su = (l) => { const x = l.x - near[0], z = l.z - near[1]; return [x * dir[0] + z * dir[1], -x * dir[1] + z * dir[0]]; };
  const thr08 = 57 * .85, thr26 = L - 91 * .85, half = 45 * .85 / 2;
  const of = (t, kind) => lampsOf(t, { all: true }).filter((l) => l.kind.name === kind);
  const index = (t, kind) => t.kinds.findIndex((k) => k.name === kind);
  const nudge = (kind, dx, dz) => copy((t) => { const r = t.rows.filter((q) => q[0] === index(t, kind))[7]; r[1] += dx; r[3] += dz; });

  hold('centreline lamps lie on the centreline, 12.75 m apart', (t) => {
    const s = of(t, 'centre').map(su); if (s.some(([, u]) => Math.abs(u) > .02)) return 'a lamp is off the line';
    const a = s.map((v) => v[0]).sort((p, q) => p - q); return a.slice(1).some((v, i) => Math.abs(v - a[i] - 12.75) > .02) ? 'uneven' : '';
  }, table, { 'a lamp half a metre aside': nudge('centre', .5, 0), 'a lamp two metres on': nudge('centre', 0, 2) });
  hold('edge lamps stand in pairs beside the pavement, 51 m apart', (t) => {
    const s = of(t, 'edge').map(su); if (s.some(([, u]) => Math.abs(u) < half || Math.abs(u) > half + 3)) return 'a lamp is off the edge';
    for (const side of [-1, 1]) { const a = s.filter((v) => v[1] * side > 0).map((v) => v[0]).sort((p, q) => p - q); if (a.length !== 28 || a.slice(1).some((v, i) => Math.abs(v - a[i] - 51) > .02)) return 'uneven'; } return '';
  }, table, { 'a lamp on the runway': nudge('edge', 4, 0), 'a lamp ten metres on': nudge('edge', 0, 10) });
  hold('threshold and wing bars are on the drawn thresholds', (t) => {
    const s = [...of(t, 'threshold'), ...of(t, 'wingbar')].map(su);
    return s.length === 52 && s.every(([a]) => Math.min(Math.abs(a - thr08), Math.abs(a - thr26)) < .02) ? '' : 'a bar is off its threshold';
  }, table, { 'bars at the pavement end': nudge('threshold', 0, 48) });
  hold('approach: 777 m and five bars before 26, 140 m and one bar before 08', (t) => {
    const s = of(t, 'approach').map(su), a = s.filter((v) => v[0] > thr26).map((v) => [v[0] - thr26, v[1]]), b = s.filter((v) => v[0] < thr08).map((v) => [thr08 - v[0], v[1]]);
    const bars = (q) => new Set(q.filter((v) => Math.abs(v[1]) > 4).map((v) => Math.round(v[0] / 3))).size;
    const long = (q) => Math.max(...q.map((v) => v[0]));
    return Math.abs(long(a) - 776.9) < .1 && Math.abs(long(b) - 140.25) < .1 && bars(a) === 5 && bars(b) === 1 ? '' : `${long(a)} ${bars(a)} ${long(b)} ${bars(b)}`;
  }, table, { 'a missing bar': copy((t) => { const k = index(t, 'approach'); t.rows = t.rows.filter((r) => r[0] !== k || Math.abs(r[3] + 1763.2 + 776.9 / 6) > 2); }) });
  hold('no lamp but a flush one stands on the pavement of the runway', (t) => {
    const l = lampsOf(t, { all: true }).filter((q) => { const [s, u] = su(q); return s > .1 && s < L - .1 && Math.abs(u) < half - .1; });
    return l.every((q) => q.y <= .02) ? '' : 'a raised lamp is in the way';
  }, table, { 'a mast on the runway': copy((t) => { t.rows.find((r) => r[0] === index(t, 'centre'))[2] = 1; }) });
  hold('whatever the source does not list is off', (t) => (t.kinds.every((k) => k.on === (k.listed !== 'none')) ? '' : 'a guess is lit'),
    table, { 'a guess switched on': copy((t) => { t.kinds.find((k) => k.name === 'runway guard').on = true; }) });
  // What an aircraft sees on a three degree approach to each end.
  const papi = (t, runway, slope) => {
    const [at, way] = runway === '08' ? [thr08 + 325 * .85, 1] : [thr26 - 306 * .85, -1];
    const back = 3000, y = .9 + Math.tan(slope * Math.PI / 180) * back, s = at - way * back, eye = [near[0] + dir[0] * s, y, near[1] + dir[1] * s];
    return of(t, 'slope').filter((l) => Math.abs(su(l)[0] - at) < 1).map((l) => lampSeen(l, eye)).filter((q) => q.candela > 1).map((q) => (q.rgb[1] > .5 ? 'W' : 'R')).sort().join('');
  };
  const slopes = (t) => [papi(t, '08', 3), papi(t, '08', 2), papi(t, '08', 4), papi(t, '26', 3)].join(' ');
  hold('slope lamps: two white and two red on three degrees, all red below, all white above', (t) => (slopes(t) === 'RRRRWWWW RRRRRRRR WWWWWWWW RRWW' ? '' : slopes(t)),
    table, { 'units set a degree high': copy((t) => { for (const r of t.rows) if (r[0] === index(t, 'slope')) r[7] += 1; }) });
  hold('centreline turns red for the last 255 m, each way', (t) => {
    const see = (way) => of(t, 'centre').filter((l) => { const left = way > 0 ? L - su(l)[0] : su(l)[0] - thr08; return left > .5 && left < 250; })
      .map((l) => lampSeen(l, [l.x - dir[0] * way * 200, 12, l.z - dir[1] * way * 200])).filter((q) => q.candela > 100).every((q) => q.rgb[1] < .2);
    return see(1) && see(-1) ? '' : 'a lamp near the end is not red';
  }, table, { 'white at the end': copy((t) => { for (const r of t.rows) if (r[0] === index(t, 'centre')) r[5] = 0; }) });
  const edge = of(table, 'edge')[20], along = lampSeen(edge, [edge.x, 10, edge.z + 200]).candela, aside = lampSeen(edge, [edge.x + 200, 10, edge.z]).candela;
  say(along > 100 * aside && aside > 0, 'an edge lamp is bright along the runway and dim from the side', `${along.toFixed(0)} and ${aside.toFixed(0)} cd`);
}

if (!only || only === 'waves') {
  const { unpackWaves, shoreAt, waveAt, texelsOf } = await load('waves.mjs'), info = json('waves.json');
  // What a half float keeps of a number: eleven bits.
  const half = (v) => { if (!v) return 0; const step = 2 ** (Math.max(-14, Math.floor(Math.log2(Math.abs(v)))) - 10); return Math.round(v / step) * step; };
  for (const tide of Object.keys(info.tides)) {
    const field = unpackWaves(info, tide, gunzipSync(readFileSync(`${home}waves/${tide}.bin.gz`))), { side } = field, n = side * side;
    const copy = (key, change) => { const f = { ...field, [key]: field[key].slice() }; change(f[key]); return f; };
    const at = (i, j) => [info.origin[0] + (i + .5) * info.step, info.origin[1] + (j + .5) * info.step];
    // Cells picked evenly over the strip: every wave there must have come from open water, over water all the way.
    const starts = []; for (const [i, j] of info.tides[tide].tiles) for (let k = 0; k < 9; k++) starts.push(at(i * 64 + 7 + (k % 3) * 24, j * 64 + 9 + Math.floor(k / 3) * 23));
    const wet = starts.filter(([x, z]) => { const s = shoreAt(field, x, z); return s && s.depth > .3 && s.survives > .2 && s.growth > .02; });
    hold(`${tide}: every wave runs back along its own way to deeper water and never over land`, (f) => {
      let bad = 0, out = 0; for (const [x0, z0] of wet) {
        let x = x0, z = z0, s = shoreAt(f, x, z), last = s.arrival; const first = s.depth;
        for (let k = 0; k < 600; k++) { x -= s.dir[0] * 3; z -= s.dir[1] * 3; const q = shoreAt(f, x, z); if (!q) { out++; break; } if (q.depth < -.05 || q.arrival > last + .25) { bad++; break; } last = Math.min(last, q.arrival); s = q; }
      } return bad > wet.length * .02 || out < wet.length * .9 ? `${bad} of ${wet.length} cross land or run backwards, ${out} reach the open sea` : '';
    }, field, { 'waves turned about': { ...copy('dirX', (a) => a.forEach((v, k) => { a[k] = 256 - v; })), dirZ: field.dirZ.map((v) => 256 - v) }, 'arrival that does not follow the seabed': copy('arrival', (a) => a.forEach((v, k) => { a[k] = 40000 - v / 2; })) });
    hold(`${tide}: nothing stands on dry land above the run-up`, (f) => { for (let k = 0; k < f.depth.length; k++) if (f.survives[k] && f.depth[k] < 1000 - 62) return `cell ${k}`; return ''; },
      field, { 'a wave on a hill': copy('survives', (a) => { a[field.depth.findIndex((d) => d < 900)] = 20; }) });
    hold(`${tide}: no wave stands higher than its depth can hold`, (f) => { let bad = 0, all = 0; for (let k = 0; k < f.depth.length; k++) { const d = (f.depth[k] - 1000) / 100; if (d < 1 || !f.survives[k] || f.survives[k] === 255) continue; all++; if (f.survives[k] * info.units.survives > .78 * d + 1.2) bad++; } return bad > all * .01 ? `${bad} of ${all}` : ''; },
      field, { 'twice the height': copy('survives', (a) => a.forEach((v, k) => { a[k] = Math.min(254, v * 3); })) });
    hold(`${tide}: tiles agree where they meet`, (f) => {
      for (const [i, j] of info.tides[tide].tiles) { const b = field.index.get(`${i + 1},${j}`), a = field.index.get(`${i},${j}`); if (b === undefined) continue; for (let r = 0; r < side; r++) if (f.arrival[a * n + r * side + 65] !== f.arrival[b * n + r * side + 1]) return `${i},${j}`; } return '';
    }, field, { 'one tile a second late': copy('arrival', (a) => { for (let k = 30 * n; k < 31 * n; k++) a[k] += 100; }) });
    // The textures the notes ask for give back every stored value, where half floats would not.
    const uploaded = texelsOf?.(field);
    hold(`${tide}: arrival and depth come back exactly from the textures a renderer is told to make`, (read) => {
      let time = 0, deep = 0; for (let k = 0; k < field.arrival.length; k++) { const [a, d] = read(k); time = Math.max(time, Math.abs(a - field.arrival[k] * info.units.arrival)); deep = Math.max(deep, Math.abs(d - (field.depth[k] - info.units.depth.zero) * info.units.depth.scale)); }
      return time < .005 && deep < .005 ? '' : `out by ${time.toFixed(3)} s and ${deep.toFixed(3)} m`;
    }, (k) => [uploaded.timing[2 * k] * info.units.arrival, (uploaded.timing[2 * k + 1] - info.units.depth.zero) * info.units.depth.scale],
    { 'two half floats': (k) => [half(field.arrival[k] * info.units.arrival), half((field.depth[k] - info.units.depth.zero) * info.units.depth.scale)] });
    say(uploaded.shape.every((v, i) => v === [side, side, info.tides[tide].tiles.length][i]) && uploaded.shape[2] <= 256 && uploaded.shape.every((v) => v > 0) && [0, 1, 2, 3].every((c) => uploaded.rest[4 * 12345 + c] === [field.dirX, field.dirZ, field.growth, field.survives][c][12345]), `${tide}: one layer a tile, within the 256 every device has`, `${uploaded.shape[2]} layers`);
    // The reference function: smooth in time, foam only where something breaks, crests that move towards the shore.
    let jump = 0, foamAtSea = 0, foamAshore = 0, tallest = 0, most = 0; for (const [x, z] of wet) { const s = shoreAt(field, x, z); let before = waveAt(field, x, z, 100); for (let t = 100.05; t < 125; t += .05) { const w = waveAt(field, x, z, t); jump = Math.max(jump, Math.abs(w.height - before.height)); tallest = Math.max(tallest, w.height); most = Math.max(most, w.foam); if (s.depth > 14) foamAtSea = Math.max(foamAtSea, w.foam); if (s.depth < 2 && w.foam > .4) foamAshore++; before = w; } }
    say(jump < .45 && tallest > 1 && tallest < 7 && most <= 1, `${tide}: the surface never jumps`, `${jump.toFixed(2)} m in a twentieth of a second at most, crest ${tallest.toFixed(1)} m`);
    say(foamAtSea < .02 && foamAshore > 500, `${tide}: foam lies in the shallows and never in deep water`, `${foamAtSea.toFixed(3)} at sea`);
    let onward = 0, tried = 0; for (const [x, z] of wet) { const s = shoreAt(field, x, z), q = shoreAt(field, x + s.dir[0] * 8, z + s.dir[1] * 8); if (!q || q.depth < .3) continue; tried++; if (q.arrival > s.arrival) onward++; }
    say(onward > tried * .98, `${tide}: a crest gets to the shoreward side later`, `${onward} of ${tried}`);
  }
}

if (!only || only === 'smoke') {
  const { puffsAt, lastsOf = () => NaN, lightShares, toPuff, coverOf } = await load('smoke.mjs'), info = json('smoke.json');
  const names = Object.keys(info.blasts); say(['fuel', 'soil', 'masonry', 'gun', 'missile', 'water'].every((n) => names.includes(n)), 'the six blasts are there');
  const copy = (change) => { const t = structuredClone(info); change(t); return t; }, every = (i, n, f, share = 1) => { for (let t = 0; t <= i.blasts[n].lasts + .001; t += .05) f(puffsAt(i, n, t, { share }), t); };
  hold('no blast has more than 80 puffs at once, or 24 on a phone', (i) => { for (const n of names) for (const [share, most] of [[1, 80], [.3, 24]]) { let m = 0; every(i, n, (p) => { m = Math.max(m, p.length); }, share); if (m > most) return `${n} ${m}`; } return ''; },
    info, { 'three times the smoke': copy((i) => { i.blasts.fuel.parts[1].count *= 3; }) });
  // Whoever draws a blast may drop it at `lasts`, so nothing may be left by then, whatever the seed or the share.
  hold('each blast begins at once, and nothing of it is left when it says it is over', (i) => {
    for (const n of names) {
      if (!puffsAt(i, n, .04).length) return `${n} has no start`;
      for (const share of [1, .3]) for (let seed = 1; seed <= 40; seed++) for (const after of [0, .05, .5, 3, 9]) { const left = puffsAt(i, n, i.blasts[n].lasts + after, { seed, share }).length; if (left) return `${n}: ${left} puffs ${after} s after its ${i.blasts[n].lasts} s, seed ${seed}, share ${share}`; }
    } return '';
  }, info, { 'a part that starts late': copy((i) => { for (const p of i.blasts.gun.parts) p.when = [1, 1.1]; }), 'a blast that says it is over early': copy((i) => { i.blasts.fuel.lasts -= 2; }) });
  hold('the same moment always gives the same puffs, and a moment later nearly the same', (i) => { for (const n of names) { if (JSON.stringify(puffsAt(i, n, .7)) !== JSON.stringify(puffsAt(i, n, .7))) return n; for (let t = .1; t < 8; t += .3) { const a = puffsAt(i, n, t), b = new Map(puffsAt(i, n, t + .001).map((p, k) => [p.id ?? k, p])); for (const [k, p] of a.entries()) { const q = b.get(p.id ?? k), most = .08 + (p.axis ? i.blasts[n].speed * .0011 : 0); if (q && q.part === p.part && Math.hypot(p.x - q.x, p.y - q.y, p.z - q.z) > most) return `${n} jumps at ${t}`; } } } return ''; },
    info, { 'a throw at the speed of sound': copy((i) => { i.blasts.soil.parts[1].speed = [340, 340]; }) });
  const high = (n, part, t) => Math.max(...puffsAt(info, n, t).filter((p) => p.part === part).map((p) => p.y), -99);
  say(high('water', 'dome', .1) > 0 && high('water', 'column', .08) === -99 && high('water', 'column', 1.6) > high('water', 'column', .5) && high('water', 'falling curtain', 2.8) > high('water', 'falling curtain', 4.6), 'water: a dome, then a column that climbs, then a curtain that falls');
  // The jets, not the mist, must cover the lowest 10 m without a break. A puff's solid middle is taken as 0.45 of its
  // length either side of its centre.
  hold('the water column stands on the water until it falls, on a phone as well', (i) => {
    for (const share of [1, .3]) for (let seed = 1; seed <= 20; seed++) for (let t = .3; t <= 2.8; t += .1) {
      const jets = puffsAt(i, 'water', t, { share, seed }).filter((p) => p.part !== 'base mist' && p.part !== 'dome').map((p) => [p.y - p.size * p.stretch * .45, p.y + p.size * p.stretch * .45]).sort((a, b) => a[0] - b[0]);
      let reach = .5; for (const [low, high] of jets) { if (low > reach) break; reach = Math.max(reach, high); }
      const top = Math.max(...jets.map((j) => j[1]));
      if (reach < Math.min(top, 10)) return `broken at ${reach.toFixed(1)} m, ${t.toFixed(1)} s, seed ${seed}, share ${share}`;
    } return '';
  }, info, { 'jets thrown with nothing left at the foot': copy((i) => { i.blasts.water.parts = i.blasts.water.parts.filter((p) => p.name !== 'stem'); }) });
  // A missile's own flight: six seconds of burn at 900 m/s through a turn of 2.5 km radius.
  const bend = (s) => [2500 * Math.sin(.36 * s), 100 + 20 * s, 2500 * (1 - Math.cos(.36 * s))], burn = 6;
  const flown = (i, t, share, seed = 1) => puffsAt(i, 'missile', t, { share, seed, path: bend, burn });
  hold('the motor light rides the missile all through its burn, on a phone as well', (i) => {
    for (const share of [1, .3]) for (let t = .01; t < burn; t += .013) {
      const head = bend(t), lit = flown(i, t, share).some((p) => p.fire >= 10 && Math.hypot(p.x - head[0], p.y - head[1], p.z - head[2]) <= p.size * p.stretch * .6 + .5);
      if (!lit) return `dark at ${t.toFixed(2)} s, share ${share}`;
    }
    for (let t = burn + .2; t < burn + 6; t += .1) if (flown(i, t, 1).some((p) => p.fire > 1)) return `still alight at ${t.toFixed(1)} s`; return '';
  }, info, { 'a motor that stops early': copy((i) => { i.blasts.missile.parts = i.blasts.missile.parts.filter((p) => !p.ride); }) });
  // The trail: from where the oldest smoke was laid to where the missile is, every point of the flight lies inside the
  // solid middle of some puff, which is a line along the puff's own axis.
  const holed = (i, t, share) => {
    const puffs = flown(i, t, share).filter((p) => p.part === 'trail'); if (!puffs.length) return t < burn + 3 ? 'no trail' : '';
    const from = Math.min(...puffs.map((p) => p.born ?? 0)), to = Math.min(t, burn);
    for (let s = from; s <= to; s += 6 / 900) {
      const q = bend(s), near = puffs.some((p) => {
        const a = p.axis ?? [1, 0, 0], d = [q[0] - p.x, q[1] - p.y, q[2] - p.z], along = d[0] * a[0] + d[1] * a[1] + d[2] * a[2], half = p.size * p.stretch * .65;
        const [back, ahead] = p.ends ?? [-half, half], past = Math.max(0, Math.max(back, -half) - along, along - Math.min(ahead, half)), aside = Math.sqrt(Math.max(0, d[0] * d[0] + d[1] * d[1] + d[2] * d[2] - along * along)); return Math.hypot(past, aside) <= 5;
      });
      if (!near) return `a hole where the missile was at ${s.toFixed(2)} s, seen at ${t.toFixed(2)} s, share ${share}`;
    } return '';
  };
  hold('the trail has no gap from its old end to the missile, on a phone as well', (i) => {
    for (const share of [1, .3]) for (let t = .05; t < burn + 3.5; t += .097) { const wrong = holed(i, t, share); if (wrong) return wrong; } return '';
  }, info, { 'puffs shorter than the ground they have to cover': copy((i) => { i.blasts.missile.parts[1].reach = 3; }), 'smoke that dies out of order': copy((i) => { i.blasts.missile.parts[1].life = [1, 4]; }) });
  // Smoke and flame are drawn only where the missile has been: not ahead of it, not behind where it was launched.
  hold('nothing of the trail or flame is drawn past the missile or back past the launch, on a phone as well', (cut) => {
    for (const share of [1, .3]) for (let t = .02; t < burn + 3.5; t += .097) {
      const flownTo = Math.min(t, burn), way = []; for (let s = 0; s < flownTo; s += 6 / 900) way.push(bend(s)); way.push(bend(flownTo));
      for (const p of flown(info, t, share).map(cut)) {
        const half = p.size * p.stretch, [back, ahead] = p.ends ?? [-half, half];
        for (const a of [Math.max(back, -.85 * half), Math.min(ahead, .85 * half)]) {
          const x = p.x + p.axis[0] * a, y = p.y + p.axis[1] * a, z = p.z + p.axis[2] * a, off = Math.min(...way.map((q) => Math.hypot(x - q[0], y - q[1], z - q[2])));
          if (off > 8) return `${p.part} drawn ${off.toFixed(0)} m from anywhere the missile has been, at ${t.toFixed(2)} s, share ${share}`;
        }
      }
    } return '';
  }, (p) => p, { 'long puffs with no cut at the missile': (p) => ({ ...p, ends: undefined }) });
  hold('a motor that stops early leaves nothing behind after its trail has had its time', (i) => {
    const over = lastsOf(i, 'missile', 2); if (!(over < i.blasts.missile.lasts)) return `${over}`;
    for (const share of [1, .3]) if (puffsAt(i, 'missile', over, { share, burn: 2 }).length) return `still there at ${over} s`; return '';
  }, info, { 'a trail that outlives it': copy((i) => { i.blasts.missile.lasts -= 2; }) });
  hold('the shares of the six lights add up to one, whichever way the light comes', (f) => { for (let k = 0; k < 500; k++) { const a = k * 2.4, y = 1 - (k + .5) / 250, r = Math.sqrt(1 - y * y), v = toPuff([Math.cos(a) * r, y, Math.sin(a) * r], [1, 0, 0], [0, 1, 0], [0, 0, -1], k * .37, k % 2 === 1), s = f(v); if (Math.abs(s.reduce((p, q) => p + q, 0) - 1) > 1e-9 || s.some((q) => q < 0)) return `${k}`; } return ''; },
    lightShares, { 'shares that are not squared': ([x, y, z]) => [Math.max(0, -x), Math.max(0, x), Math.max(0, y), Math.max(0, -y), Math.max(0, -z), Math.max(0, z)] });
  const turned = lightShares(toPuff([1, 0, 0], [1, 0, 0], [0, 1, 0], [0, 0, -1], Math.PI / 2, false)); say(Math.abs(turned[3] - 1) < 1e-9 && lightShares(toPuff([1, 0, 0], [1, 0, 0], [0, 1, 0], [0, 0, -1], 0, true))[0] === 1, 'a puff that is turned or mirrored is still lit from the right side of the world', turned.map((v) => v.toFixed(1)).join(' '));
  let worse = false; for (let c = 0; c <= 1; c += .02) for (let w = 0; w < 1; w += .05) { const a = coverOf(info, c, 1.5, w); if (coverOf(info, c, 1.5, w + .05) > a || a < 0 || a > 1) worse = true; } say(!worse && coverOf(info, 0, 2, 0) === 0, 'wear only ever thins a puff');
}

if (failed) { console.log(`${failed} failed`); process.exit(1); }
