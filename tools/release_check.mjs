// A served copy of the release against the build it came from: every file byte for byte, and each address, header, range and refusal.
//   node tools/release_check.mjs https://127.0.0.1:8799 [--site dist/site] [--pages]
// Before a release, against `wrangler dev`; after one, against the real address. It only reads. `--pages` leaves the game's own files
// out, for a quick look. A certificate made for this machine is taken as it is, and no other.
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';

const flag = (n, d) => { const i = process.argv.indexOf(n); return i < 0 ? d : process.argv[i + 1]; }, home = new URL(process.argv[2]), site = path.resolve(flag('--site', 'dist/site'));
if (['127.0.0.1', 'localhost'].includes(home.hostname)) { process.env.NODE_TLS_REJECT_UNAUTHORIZED = '0'; process.removeAllListeners('warning'); }
let bad = 0; const check = (what, ok, seen = '') => { if (!ok) bad++; if (!ok || !what.startsWith('=')) console.log(ok ? 'PASS' : 'FAIL', what, ok ? '' : seen); };
const get = (p, init) => fetch(new URL(p, home), { redirect: 'manual', ...init }), body = async (r) => Buffer.from(await r.arrayBuffer()), file = (n) => readFileSync(path.join(site, n));
const walk = (d) => readdirSync(path.join(site, d), { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(`${d}${e.name}/`) : [`${d}${e.name}`])), files = walk('').filter((n) => n !== '_headers'), year = 'public, max-age=31536000, immutable';
const SAFE = { 'x-content-type-options': 'nosniff', 'referrer-policy': 'strict-origin-when-cross-origin', 'x-frame-options': 'DENY', 'permissions-policy': 'camera=(), microphone=(), geolocation=(), payment=(), usb=(), accelerometer=(self), gyroscope=(self)', 'strict-transport-security': 'max-age=0' };
const safe = (r) => Object.entries(SAFE).every(([k, v]) => r.headers.get(k) === v);

const pages = files.filter((n) => n.endsWith('.html')), etags = new Map();
for (const [p, n] of [['/', 'index.html'], ...pages.map((n) => [`/${n}`, n]), ['/mobile', 'mobile.html'], ['/?touch=1', 'index.html']]) {
  const r = await get(p), b = await body(r); etags.set(p, r.headers.get('etag'));
  check(`${p} is ${n}`, r.status === 200 && b.equals(file(n)) && /^text\/html/.test(r.headers.get('content-type')), `${r.status}, ${b.length} bytes`); check(`${p} has its headers and is asked about on every visit`, safe(r) && /no-cache|max-age=0/.test(r.headers.get('cache-control')), JSON.stringify([...r.headers]));
}
{ const r = await get('/', { headers: { 'if-none-match': etags.get('/') || '""' } }); if (etags.get('/')) check('a page that has not changed is a 304', r.status === 304 && safe(r), String(r.status)); else { const same = r.status === 200 && (await body(r)).equals(file('index.html')); check('a page that has not changed is sent again whole, as the address gives no tag to ask by', same, String(r.status)); } }

let seen = 0, bytes = 0; const before = bad, queue = files.filter((n) => !pages.includes(n) && (!process.argv.includes('--pages') || !n.startsWith('game/')));
await Promise.all(Array.from({ length: 12 }, async () => { for (let n; (n = queue.pop());) {
  const r = await get(`/${n}`), b = await body(r); seen++; bytes += b.length; const held = r.headers.get('cache-control');
  check(`= ${n}`, r.status === 200 && b.equals(file(n)) && safe(r) && (!/^(game|social)\//.test(n) || held === year), `${r.status}, ${b.length} bytes, ${held}, ${[...r.headers.keys()]}`);
  if (/\.m?js$/.test(n)) check(`= ${n} is a script`, /javascript/.test(r.headers.get('content-type')), r.headers.get('content-type'));
} })); check(`every other file is served as it was built and kept for a year (${seen} files, ${bytes} bytes)`, seen > 0 && bad === before);

const film = files.find((n) => /^social\/.*\.mp4$/.test(n)), whole = file(film).length, card = files.find((n) => /^social\/.*\.jpg$/.test(n));
{ const r = await get(`/${film}`, { headers: { range: 'bytes=0-1' } }), b = await body(r); check('two bytes of the film are a 206 of two bytes', r.status === 206 && b.equals(file(film).subarray(0, 2)) && r.headers.get('content-range') === `bytes 0-1/${whole}`, `${r.status}, ${b.length}`); }
{ const r = await get(`/${film}`, { headers: { range: `bytes=${whole - 1000}-` } }), b = await body(r); check('the end of the film can be asked for', r.status === 206 && b.equals(file(film).subarray(-1000)), String(r.status)); }
{ const r = await get(`/${film}`, { headers: { range: `bytes=${whole + 5}-` } }); check('a range past the end is a 416 that is not kept', r.status === 416 && r.headers.get('cache-control') === 'no-store', String(r.status)); }
{ const r = await get('/app.webmanifest'), b = await body(r); check('the manifest is one, and is asked about on every visit', r.status === 200 && b.equals(file('app.webmanifest')) && /^application\/manifest\+json/.test(r.headers.get('content-type')) && /no-cache|max-age=0/.test(r.headers.get('cache-control')) && safe(r), JSON.stringify([...r.headers])); }
{ const r = await get(`/${card}`); await body(r); check('the preview picture may be read from anywhere', r.headers.get('access-control-allow-origin') === '*' && r.headers.get('content-type') === 'image/jpeg'); }
{ const r = await get(`/${film}`, { method: 'HEAD' }); check('a HEAD on the film offers ranges', r.status === 200 && r.headers.get('accept-ranges') === 'bytes'); }
for (const p of ['/nothing', '/game/src/main.js', '/game/nothing.0123456789.js', '/social/nothing.mp4', '/_headers', '/worker.js', '/docs/', '/.git/config']) { const r = await get(p), t = (await body(r)).toString(); check(`${p} is a 404 that is not kept`, r.status === 404 && r.headers.get('cache-control') === 'no-store' && safe(r) && t.includes('There is nothing at this address'), `${r.status}, ${r.headers.get('cache-control')}`); }
for (const method of ['POST', 'PUT', 'DELETE']) for (const p of ['/', '/game/nothing.js']) { const r = await get(p, { method }); check(`${method} ${p} is refused`, r.status === 405 && r.headers.get('allow') === 'GET, HEAD' && safe(r), String(r.status)); }
console.log(bad ? `${bad} failed` : 'all PASS'); process.exit(bad ? 1 : 0);
