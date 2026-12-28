// The rebuilt game as a site to put on a server: every file its page asks for on either level, and nothing else.
//   node tools/release.mjs [--out dist/site] [--root FOLDER]
//
// Nothing here lists the game's files. The scripts are found by following the page's own imports, the pictures, faces and other pages by
// what its markup names, and the data by loading the picture and the fight on both levels and writing down each request
// (tools/release_requests.mjs). The land and the pavement are brought in as the aircraft flies, so those come from the two tables the
// page itself reads them by (STREAMS). A file that is named or asked for and is not there fails the build. One file is made here and is in no
// folder: the map data the credits page offers (tools/map_data.mjs).
//
// index.html, mobile.html and the page's other pages stand at the top; everything else is under game/ with part of its hash in its
// name, so that it can be kept for a year. The scripts still name each other by their old names: the page's import map leads each to
// its new one, and a small script does the same for what is fetched.
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { FILES, mapData, NAME as MAP } from './map_data.mjs';

const HERE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), ENTRY = 'rebuild/game/index.html', FIRST = 'index.html';
export const APP = 'app.webmanifest';
const TEXT = /\.(html|js|mjs|json|css|svg|txt|webmanifest)$/, MOST = 25 * 1024 * 1024, COUNT = 20000;
export const LEVELS = ['desktop', 'phone'];

// What is brought in on the way, by the table that names it.
export const STREAMS = [
  { table: 'rebuild/picture/land/index.json', files: (t) => Object.keys(t).map((k) => `rebuild/picture/land/${k}.tile`), of: /^rebuild\/picture\/land\/\d+_\d+_\d+\.tile$/ },
  { table: 'rebuild/shared/ground/pave.json', files: (t) => { const pages = new Set(t.cells.map(([c, r]) => `${Math.floor(c / 2)}_${Math.floor(r / 4)}`)); return Object.keys(t.sizes).flatMap((s) => [...pages].flatMap((p) => ['colour', 'data'].map((n) => `rebuild/shared/ground/pave/${s}/${p}.${n}.webp`))); }, of: /^rebuild\/shared\/ground\/pave\/\d+\/\d+_\d+\.\w+\.webp$/ },
];

export const SECURITY = {
  'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'strict-origin-when-cross-origin', 'X-Frame-Options': 'DENY',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=(), usb=(), accelerometer=(self), gyroscope=(self)', 'Strict-Transport-Security': 'max-age=0',
};

export const digest = (data, n = 10) => createHash('sha256').update(data).digest('hex').slice(0, n);
// a/roads.bin.gz becomes a/roads.<hash>.bin.gz
export const renamed = (name, hash) => name.replace(/([^/.]*)(\.[^/]*)$/, `$1.${hash}$2`);
// Text is sent with one kind of line end, so that a build is the same on any machine.
const source = (root) => (name) => { const b = readFileSync(path.join(root, name)); return TEXT.test(name) ? Buffer.from(b.toString('utf8').replaceAll('\r\n', '\n')) : b; };

// Imports, static ones and those written import('./x.js').
export function importsOf(text) {
  const bare = text.replace(/^\s*\/\/.*$/gm, ''), found = [];
  for (const m of bare.matchAll(/^\s*(?:import|export)\b[^;'"`]*?\bfrom\s*['"]([^'"]+)['"]/gm)) found.push(m[1]);
  for (const m of bare.matchAll(/^\s*import\s*['"]([^'"]+)['"]/gm)) found.push(m[1]);
  for (const m of bare.matchAll(/(?<![\w.$])import\s*\(\s*([^)]*)\)/g)) { const s = m[1].match(/^['"]([^'"]+)['"]\s*$/); assert(s, `an import that cannot be followed: ${m[0]}`); found.push(s[1]); }
  return found;
}
const MARKUP = /\b(src|href|poster)="([\w./-]+\.\w+)"/g, STYLE = /url\(\s*(['"]?)([\w./-]+\.\w+)\1\s*\)/g;

// One page of the site: what it names, and the scripts that follow from it.
function openPage(name, read, there) {
  const html = read(name).toString('utf8'), base = html.match(/<base href="([^"]+)">/), map = html.match(/<script type="importmap">([\s\S]*?)<\/script>/);
  assert(base && path.posix.join(path.posix.dirname(name), base[1], '.') === '.', `${name} must name its files from the top of the tree`);
  const lead = Object.fromEntries(Object.entries(map ? JSON.parse(map[1]).imports : {}).map(([from, to]) => [path.posix.normalize(from), path.posix.normalize(to)]));
  const named = [...html.matchAll(MARKUP)].map((m) => m[2]).concat([...html.matchAll(STYLE)].map((m) => m[2])).map((n) => path.posix.normalize(n));
  const entries = [...html.matchAll(/<script type="module" src="([^"]+)">/g)].map((m) => path.posix.normalize(m[1])), modules = new Set(), queue = entries.map((n) => [n, name]);
  while (queue.length) {
    const [asked, by] = queue.pop(), n = lead[asked] || asked; if (modules.has(n)) continue; there(n, by); modules.add(n);
    for (const s of importsOf(read(n).toString('utf8'))) { assert(/^\.{1,2}\//.test(s), `${n} imports ${s}, which is no file`); queue.push([path.posix.join(path.posix.dirname(n), s), n]); }
  }
  // What a phone reads when the game is put on its Home Screen, and the icons that names.
  const app = named.find((n) => n.endsWith('.webmanifest')); if (app) { there(app, name); for (const i of JSON.parse(read(app)).icons) named.push(path.posix.join(path.posix.dirname(app), i.src)); }
  for (const n of named) there(n, name);
  return { app, name, html, map: map?.[0], lead, entries, modules: [...modules].sort(), named: [...new Set(named)] };
}

// `absent` names files to treat as not there, for the test that a missing one is noticed.
export async function gather(root = HERE, { absent = [] } = {}) {
  const kept = source(root), missing = new Map(), is = (n) => !absent.includes(n) && (n === MAP ? Object.values(FILES).every((f) => is(f)) : existsSync(path.join(root, n)) && statSync(path.join(root, n)).isFile());
  let map; const read = (n) => (n === MAP ? (map ??= mapData(kept)) : kept(n));
  const there = (n, by) => { if (!is(n)) { missing.set(n, by); throw new Error(`${n} is missing, which ${by} asks for`); } };
  const pages = [], queue = [ENTRY]; while (queue.length) { const n = queue.shift(); if (pages.some((p) => p.name === n)) continue; there(n, 'the build'); const p = openPage(n, read, there); pages.push(p); queue.push(...p.named.filter((q) => q.endsWith('.html'))); }
  const asked = {}; const run = promisify(execFile);
  await Promise.all(LEVELS.map(async (level) => {
    const { stdout } = await run(process.execPath, [path.join(HERE, 'tools/release_requests.mjs'), root, level], { maxBuffer: 1 << 26, timeout: 240000 }), r = JSON.parse(stdout.trim().split('\n').pop());
    for (const n of r.missing) missing.set(n, `the ${level} level`); for (const n of r.asked) if (!is(n)) missing.set(n, `the ${level} level`); asked[level] = r.asked; assert(r.asked.length > 50, `the ${level} level asked for next to nothing`);
  }));
  const data = new Set(Object.values(asked).flat()), streamed = new Set();
  for (const s of STREAMS) {
    assert(data.has(s.table), `${s.table} is not read any more: STREAMS in tools/release.mjs has to say how its files are named now`);
    const files = s.files(JSON.parse(read(s.table))); assert(files.length, `${s.table} names no files`); const set = new Set(files);
    const odd = [...data].filter((n) => s.of.test(n)); assert(odd.length, `nothing was asked for from ${s.table}`); for (const n of odd) assert(set.has(n), `${n} is not in ${s.table}`);
    for (const n of files) { if (!is(n)) missing.set(n, s.table); streamed.add(n); }
  }
  assert.equal(missing.size, 0, `missing: ${[...missing].slice(0, 8).map(([n, by]) => `${n} (${by})`).join(', ')}`);
  const first = pages[0], modules = [...new Set(pages.flatMap((p) => p.modules))].sort(), named = [...new Set(pages.flatMap((p) => p.named))].filter((n) => !/\.(html|webmanifest)$/.test(n) && !modules.includes(n) && !Object.hasOwn(first.lead, n));
  return { pages, modules, named, data: [...data].sort(), streamed: [...streamed].sort(), asked, read };
}

export const inline = (html) => [...html.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g)].map((m) => `'sha256-${createHash('sha256').update(m[1]).digest('base64')}'`);
// The scripts are the page's own files and the ones written in it; nothing is sent anywhere but home.
const policy = (html) => `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'self' ${inline(html).join(' ')}; style-src 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self'; connect-src 'self'; media-src 'self' blob:; manifest-src 'self'; base-uri 'self'; form-action 'none'">`;

// The level an address stands for, where the address does not name one: mobile.html is the phone's, and ?desktop=1 is an older way to
// ask for the other.
const levelled = (first) => `<script>(function(){var q=new URLSearchParams(location.search);if(q.has('tier'))return;var t=q.get('desktop')==='1'?'desktop':'${first ? '' : 'phone'}';if(t){q.set('tier',t);history.replaceState(null,'',location.pathname+'?'+q+location.hash)}})()</script>`;

export async function release({ root = HERE, out = path.join(HERE, 'dist/site'), absent = [], write = true } = {}) {
  const g = await gather(root, { absent }), site = new Map(), at = new Map(), put = (name, data) => { assert(data.length <= MOST, `${name} is ${data.length} bytes, over the 25 MiB a file may have`); site.set(name, Buffer.from(data)); };
  for (const n of [...g.modules, ...g.named, ...g.data, ...g.streamed]) if (!at.has(n)) { const data = g.read(n), to = renamed(n, digest(data)); at.set(n, to); put(`game/${to}`, data); }

  // What is fetched, by folder: the names it goes by and the part of the hash each has now.
  const folders = {}; for (const n of [...new Set([...g.data, ...g.streamed])].sort()) { const i = n.lastIndexOf('/') + 1, to = at.get(n); (folders[n.slice(0, i)] ||= {})[n.slice(i)] = to.slice(i).split('.')[1]; }
  const names = Buffer.from(`// Where each fetched file is kept: its hash is part of its name.
import { DefaultLoadingManager } from './vendor/three.module.js';
const FILES = ${JSON.stringify(folders)};
const home = new URL('./', import.meta.url).href, plain = globalThis.fetch;
export function named(url) {
  const whole = new URL(url, document.baseURI).href; if (!whole.startsWith(home)) return url;
  const name = whole.slice(home.length), i = name.lastIndexOf('/') + 1, hash = FILES[name.slice(0, i)]?.[name.slice(i)];
  return hash ? home + name.slice(0, i) + name.slice(i).replace('.', \`.\${hash}.\`) : url;
}
globalThis.fetch = (url, options) => plain.call(globalThis, typeof url === 'string' || url instanceof URL ? named(url) : url, options);
DefaultLoadingManager.setURLModifier(named);
`), namesAt = renamed('names.js', digest(names)); put(`game/${namesAt}`, names);

  const top = g.read('index.html').toString('utf8'), card = [...top.matchAll(/^<meta (?:property="og:|name="twitter:)[^>]*>$/gm)].map((m) => m[0]).join('\n');
  for (const p of ['og:image', 'og:video']) { const m = card.match(new RegExp(`property="${p}" content="https://[^"]*/social/([^"]+)"`)); assert(m && existsSync(path.join(root, 'social', m[1])), `${p} names no file in social/`); }
  const pageAt = (n) => (n === ENTRY ? FIRST : path.posix.basename(n)); assert.equal(new Set(g.pages.map((p) => pageAt(p.name)).concat('mobile.html')).size, g.pages.length + 1, 'two pages would stand at one address');
  const make = (p, first = true) => {
    const swap = (whole, _, n) => { const key = path.posix.normalize(n); return whole.replace(n, key.endsWith('.html') ? `../${pageAt(key)}` : key === p.app ? `../${APP}` : at.get(p.lead[key] || key)); };
    let html = p.html.replace(MARKUP, swap).replace(STYLE, swap).replace(/<base href="[^"]+">/, '<base href="game/">');
    let head = ''; const game = p.name === ENTRY; if (game) head += `\n${card}\n${levelled(first)}`;
    if (p.modules.length) {
      const imports = Object.fromEntries([...p.modules.map((n) => [`./${n}`, `./${at.get(n)}`]), ...Object.entries(p.lead).map(([from, to]) => [`./${from}`, `./${at.get(to)}`])].sort(([a], [b]) => (a < b ? -1 : 1)));
      html = p.map ? html.replace(p.map, '') : html;
      head += `\n<script type="importmap">${JSON.stringify({ imports })}</script>\n${[namesAt, ...p.modules.map((n) => at.get(n))].map((n) => `<link rel="modulepreload" href="${n}">`).join('')}`;
      html = html.replace(/<script type="module" src=/, `<script type="module" src="${namesAt}"></script>\n$&`);
    }
    html = html.replace('<base href="game/">', () => `<base href="game/">${head}`); assert(html.includes('<meta charset="utf-8">'), `${p.name} does not say how it is written`);
    html = html.replace('<meta charset="utf-8">', () => `<meta charset="utf-8">${policy(html)}`);
    if (game) for (const n of ['og:image', 'og:video']) assert(Buffer.from(html).subarray(0, 4096).includes(`property="${n}"`), `${n} must stand in the first 4096 bytes`);
    return Buffer.from(html);
  };
  for (const p of g.pages) put(pageAt(p.name), make(p)); put('mobile.html', make(g.pages[0], false));

  // What others link to by a name that must not change. The manifest opens the game at its own address, whichever page it was read from.
  const { app } = g.pages[0]; assert(app, 'the game names no manifest'); const home = { ...JSON.parse(g.read(app)), id: '/', start_url: '/', scope: '/' };
  for (const i of home.icons) i.src = `/game/${at.get(path.posix.join(path.posix.dirname(app), i.src))}`; put(APP, Buffer.from(`${JSON.stringify(home, null, 1)}\n`));
  put('apple-touch-icon.png', g.read('assets/icon/apple-touch-icon.png')); for (const n of readdirSync(path.join(root, 'social')).sort()) put(`social/${n}`, g.read(`social/${n}`));
  put('_headers', Buffer.from(`/game/*\n${Object.entries({ ...SECURITY, 'Cache-Control': 'public, max-age=31536000, immutable' }).map(([k, v]) => `  ${k}: ${v}\n`).join('')}`));
  assert(site.size <= COUNT, `${site.size} files, over the ${COUNT} a site may have`);

  const bytes = [...site.values()].reduce((s, b) => s + b.length, 0), version = digest([...site].sort(([a], [b]) => (a < b ? -1 : 1)).map(([n, b]) => `${n} ${digest(b, 64)}`).join('\n'), 12);
  const made = { version, files: site.size, bytes, scripts: g.modules.length, streamed: g.streamed.length, data: g.data.length, asked: g.asked, modules: g.modules, streams: g.streamed, site, at }; if (!write) return made;

  return { ...made, out: writeSite(site, out) };
}

// Only what changed is written, and what is left of the build before goes.
export function writeSite(site, out) {
  const full = path.resolve(out), walk = (d) => (existsSync(d) ? readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)])) : []), old = walk(full).map((f) => path.relative(full, f).split(path.sep).join('/'));
  assert(!old.length || old.includes('_headers'), `${full} holds something that is not a build`);
  for (const n of old) if (!site.has(n)) rmSync(path.join(full, n));
  for (const [n, data] of site) { const f = path.join(full, n); if (existsSync(f) && readFileSync(f).equals(data)) continue; mkdirSync(path.dirname(f), { recursive: true }); writeFileSync(f, data); }
  return full;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const flag = (n) => { const i = process.argv.indexOf(n); return i < 0 ? undefined : path.resolve(process.argv[i + 1]); };
  const { version, files, bytes, scripts, data, streamed, out, site } = await release({ root: flag('--root'), out: flag('--out') }), largest = [...site].sort((a, b) => b[1].length - a[1].length)[0];
  console.log('built', JSON.stringify({ version, files, bytes, scripts, data, streamed, largest: [largest[0], largest[1].length], out }));
}
