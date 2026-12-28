// The release build: it holds what the page asks for on both levels and nothing else, a missing file of any kind stops it, it is the same
// twice, and its hosting answers every page it has. Nothing is written and no server is started.
//   node tools/test_release.mjs      (chained from test_flight.mjs)
import assert from 'node:assert/strict';
import path from 'node:path';
import { crc32, gunzipSync } from 'node:zlib';
import { FILES, NAME as MAP } from './map_data.mjs';
import { APP, gather, importsOf, release, renamed } from './release.mjs';
import { firstOf, workerOf } from './release_serve.mjs';
import { faults } from './test_words.mjs';

const pass = (name, data = {}) => console.log('PASS', name, JSON.stringify(data)), r = await release({ write: false }), text = (n) => r.site.get(n).toString('utf8');
assert.deepEqual(importsOf("// import x from './no.js';\nimport * as A from './a.js';\nimport { b,\n  c } from \"../b.js\";\nimport './c.js';\nexport { d } from './d.js';\nconst e = await import('./e.js'), f = important(1);"), ['./a.js', '../b.js', './d.js', './c.js', './e.js']);
assert.throws(() => importsOf('import(`./${name}.js`)'), /cannot be followed/); assert.equal(renamed('a.b/roads.bin.gz', 'ff'), 'a.b/roads.ff.bin.gz');

// Every script's imports lead, through the page's map, to a file of the build, and so does everything either level asked for.
const pages = [...r.site.keys()].filter((n) => /^[^/]+\.html$/.test(n)), map = JSON.parse(text('index.html').match(/<script type="importmap">(.*?)<\/script>/)[1]).imports, game = (n) => `game/${path.posix.normalize(n)}`;
for (const n of r.modules) for (const s of importsOf(text(`game/${r.at.get(n)}`))) { const to = map[`./${path.posix.join(path.posix.dirname(n), s)}`]; assert(to && r.site.has(game(to)), `${n} imports ${s}`); }
const named = new Function('document', 'DefaultLoadingManager', 'globalThis', `${text([...r.site.keys()].find((n) => /^game\/names\./.test(n))).replace(/^import .*$/m, '').replace('export function', 'function').replace('import.meta.url', "'https://x.test/game/names.js'")}\nreturn named;`)({ baseURI: 'https://x.test/game/' }, { setURLModifier() {} }, { fetch() {} });
for (const level of Object.keys(r.asked)) for (const n of [...r.asked[level], ...r.streams]) { const to = named(`https://x.test/game/${n}`); assert(r.site.has(new URL(to).pathname.slice(1)), `${level} asks for ${n}`); }
for (const u of ['https://x.test/game/nothing.webp', 'https://elsewhere.test/game/a.webp', 'data:image/png;base64,AA']) assert.equal(named(u), u);
// The enemies' paint is left until the game can be entered, so a build that only watched the page load would miss it.
for (const [level, half] of [['desktop', ''], ['phone', '_half']]) for (const n of ['mig15', 'tu95', 'mi24'].flatMap((e) => [`${e}_colour${half}`, `${e}_normal${half}`, `${e}_orm_wet${half}`, `${e}_glow`, `${e}_scorched`])) assert(r.asked[level].includes(`assets/enemies/${n}.webp`), `${level} never asked for ${n}`);
for (const [level, has, not] of [['desktop', 'plants.bin', 'plants_phone.bin'], ['phone', 'plants_phone.bin', 'plants.bin']]) assert(r.asked[level].includes(`rebuild/picture/data/${has}`) && !r.asked[level].includes(`rebuild/picture/data/${not}`), level);
for (const p of pages) for (const m of text(p).matchAll(/\b(?:src|href|poster)="(?!https:|data:|#|game\/")([^"]+)"/g)) assert(r.site.has(path.posix.join('game', m[1])), `${p} names ${m[1]}`);
for (const n of ['og:image', 'og:video', 'twitter:image']) assert(text('index.html').slice(0, 4000).includes(`"${n}"`)); assert(!text('credits.html').includes('og:'));
pass('every script, picture and data file either level asks for is in the build', { files: r.files, bytes: r.bytes, scripts: r.scripts, desktop: r.asked.desktop.length, phone: r.asked.phone.length, streamed: r.streamed });

// Nothing else: no note, tool, test or plan, and no word that must not ship. A licence keeps its own dates.
const known = new Set([...r.at.values()].map((n) => `game/${n}`)), rest = [...r.site.keys()].filter((n) => !known.has(n) && !pages.includes(n) && !/^social\/og-[\w-]+\.(jpg|mp4)$/.test(n) && !/^game\/names\.\w{10}\.js$/.test(n)); assert.deepEqual(rest.sort(), ['_headers', APP, 'apple-touch-icon.png'].sort());
const odd = [...r.site.keys()].filter((n) => /\.(md|py|toml|npy|blend|yml)$|(^|\/)(docs|tools|out|concepts|source|deploy|phone-test)\/|test|proof/i.test(n)); assert.deepEqual(odd, []);
const said = [...r.site].filter(([n]) => /\.(html|js|mjs|json|svg|txt|webmanifest)$/.test(n)).flatMap(([n, b]) => faults(b.toString('utf8'), /[.](json|txt)$/.test(n)).map((f) => `${n}:${f.line} ${f.what}: ${f.text}`)); assert.deepEqual(said, []);
pass('it holds no note, tool, test or plan, and no name, path or dated decision');
for (const p of pages) assert(/connect-src 'self'/.test(text(p)) && !/unsafe-eval|script-src[^;]*unsafe-inline/.test(text(p))); pass('each page says what may run in it and talks to its own address only');

// Opened from a Home Screen. A policy that does not name the manifest blocks it, and nothing on the page shows it.
{
  const m = JSON.parse(text(APP)); assert.deepEqual([m.start_url, m.scope, m.id, m.display, m.orientation], ['/', '/', '/', 'fullscreen', 'landscape']);
  for (const p of ['index.html', 'mobile.html']) assert(text(p).includes(`<link rel="manifest" href="../${APP}">`) && /manifest-src 'self'/.test(text(p)) && /name="apple-mobile-web-app-capable" content="yes"/.test(text(p)) && /viewport-fit=cover/.test(text(p)), p);
  for (const i of m.icons) { const b = r.site.get(i.src.slice(1)); assert(b, i.src); assert.equal(`${b.readUInt32BE(16)}x${b.readUInt32BE(20)}`, i.sizes); } assert(m.icons.some((i) => i.sizes === '512x512' && i.purpose === 'maskable'));
  const worker = await workerOf(), asked = await worker.fetch(new Request(`https://x.test/${APP}`), { ASSETS: { fetch: async (q) => new Response(r.site.get(new URL(q.url).pathname.slice(1))) } });
  assert.equal(asked.status, 200); assert.equal(asked.headers.get('content-type'), 'application/manifest+json'); assert.equal(asked.headers.get('cache-control'), 'no-cache'); assert(firstOf().includes(`/${APP}`)); assert(text('credits.html').includes('href="../index.html"'));
  pass('for the Home Screen of a phone the manifest, its icons, the policy and the server agree, and the credits lead back', { icons: m.icons.length });
}

// The map data the credits page offers: a whole zip, each file as it stands in the tree, its licence with it and nothing of ours but the README.
{
  const at = text('credits.html').match(/href="(rebuild\/game\/map-data\.\w{10}\.zip)"/), z = r.site.get(`game/${at[1]}`), end = z.length - 22, held = new Map(); assert.equal(z.readUInt32LE(end), 0x06054b50); let p = z.readUInt32LE(end + 16);
  for (let i = 0; i < z.readUInt16LE(end + 10); i++) { assert.equal(z.readUInt32LE(p), 0x02014b50); const size = z.readUInt32LE(p + 24), n = z.readUInt16LE(p + 28), o = z.readUInt32LE(p + 42), name = z.toString('utf8', p + 46, p + 46 + n); assert.equal(z.readUInt32LE(o), 0x04034b50); assert.equal(z.toString('utf8', o + 30, o + 30 + n), name); const data = z.subarray(o + 30 + n, o + 30 + n + size); assert.equal(crc32(data), z.readUInt32LE(p + 16), name); held.set(name, data); p += 46 + n; }
  assert.equal(p, end); const { read } = await gather(); assert.deepEqual([...held.keys()], ['README.txt', ...Object.keys(FILES)]); for (const [to, from] of Object.entries(FILES)) assert(held.get(to).equals(read(from)), to);
  const about = held.get('README.txt').toString('utf8'); for (const t of ['© OpenStreetMap contributors', 'openstreetmap.org/copyright', 'Open Database Licence 1.0', 'opendatacommons.org/licenses/odbl']) assert(about.includes(t), t); assert.deepEqual(faults(about), []); assert(!/github/i.test(about));
  // Streets and buildings of the map have people's names; no tool, path or address of ours is in it.
  const odd = [...held].filter(([n]) => /[.]json/.test(n)).flatMap(([n, b]) => faults((/[.]gz$/.test(n) ? gunzipSync(b) : b).toString('latin1'), true).filter((f) => f.what !== "a person's name").map((f) => `${n} ${f.what}: ${f.text}`)); assert.deepEqual(odd, []); await assert.rejects(gather(undefined, { absent: ['assets/shore.json'] }), (e) => e.message.includes(MAP));
  pass('the credits page offers the map data, whole and under its licence', { files: held.size, bytes: z.length });
}

// One of each kind gone: a script, a picture the markup names, a face, a page, a file one level alone asks for, a picture that comes late, a tile, a sheet of the pavement.
const deep = r.streams.find((n) => /land\/6_/.test(n)), sheet = r.streams.find((n) => /pave\/10\//.test(n));
for (const gone of ['src/pace.js', 'rebuild/game/loading.webp', 'assets/fonts/BarlowCondensed-Medium.woff2', 'rebuild/game/credits.html', 'vendor/THREE-LICENSE.txt']) await assert.rejects(gather(undefined, { absent: [gone] }), (e) => e.message.includes(gone), gone);
await assert.rejects(gather(undefined, { absent: ['rebuild/picture/data/lanes.webp', 'rebuild/picture/data/jet_paint_half.webp', 'assets/enemies/tu95_scorched.webp', deep, sheet] }), (e) => ['lanes.webp (the desktop', 'jet_paint_half.webp (the phone', 'tu95_scorched.webp', deep, sheet].every((n) => e.message.includes(n)));
pass('a missing file of any kind stops the build and is named');
assert.equal((await release({ write: false })).version, r.version); pass('the same tree gives the same build', { version: r.version });

// The hosting: each page goes through the Worker, which knows its address; http goes to https.
const worker = await workerOf(), first = firstOf(), asked = [], env = { ASSETS: { fetch: async (q) => { const p = new URL(q.url).pathname; asked.push(p); return r.site.has(p.slice(1)) ? new Response(r.site.get(p.slice(1))) : new Response(null, { status: 404 }); } } };
for (const p of pages) { assert(first.includes(`/${p}`), `${p} is not in run_worker_first`); const a = await worker.fetch(new Request(`https://range.test/${p}?touch=1`), env); assert.equal(a.status, 200, p); assert.equal(a.headers.get('cache-control'), 'no-cache'); assert(Buffer.from(await a.arrayBuffer()).equals(r.site.get(p))); }
for (const [p, n] of [['/', 'index.html'], ['/mobile', 'mobile.html']]) assert(Buffer.from(await (await worker.fetch(new Request(`https://range.test${p}`), env)).arrayBuffer()).equals(r.site.get(n)));
for (const q of [new Request('http://range.test/mobile.html?a=1'), new Request('https://range.test/mobile.html?a=1', { headers: { 'cf-visitor': '{"scheme":"http"}' } })]) { const a = await worker.fetch(q, env); assert.equal(a.status, 301); assert.equal(a.headers.get('location'), 'https://range.test/mobile.html?a=1'); assert.equal(a.headers.get('x-frame-options'), 'DENY'); }
asked.length = 0; for (const p of ['/game/nothing.js', '/constructor', '/_headers']) { const a = await worker.fetch(new Request(`https://range.test${p}`), env); assert.equal(a.status, 404); assert.equal(a.headers.get('cache-control'), 'no-store'); } assert.deepEqual(asked, []); pass('the hosting answers every page and refuses the rest', { pages });
