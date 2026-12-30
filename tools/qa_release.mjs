// The built release opened at every address it has, on both levels: the right level, no request without an answer, nothing the page's own
// rules refuse, and nothing in the build that no level fetches. Playing it is tools/qa_sortie.mjs --site.
//   node tools/release.mjs && node tools/qa_release.mjs --out DIR [--site dist/site] [--angle d3d11|swiftshader]
// Browser job. `--break FILE` serves the site without the first file whose name holds FILE, and must fail.
import { mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { openGame } from './game_page.mjs';

const flag = (n, d = null) => { const i = process.argv.indexOf(n); return i < 0 ? d : process.argv[i + 1]; }, out = path.resolve(flag('--out', 'out/release')), site = flag('--site', 'dist/site'), report = { opened: [] }; mkdirSync(out, { recursive: true });
setTimeout(() => { console.log('FAIL no end after 25 minutes'); process.exit(1); }, 1500000).unref(); let failed = 0; const check = (name, ok, data = '') => { if (!ok) failed++; console.log(ok ? 'PASS' : 'FAIL', name, typeof data === 'string' ? data : JSON.stringify(data).slice(0, 900)); };
const walk = (d) => readdirSync(path.join(site, d), { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(`${d}${e.name}/`) : [`${d}${e.name}`])), files = walk(''), fetched = new Set();
// The address, whether the hand is a finger, and the level it must open at. A mouse is said in the address, as a browser with no screen may
// call its pointer a finger; a finger is found out by the page.
// What the credits page must lead to: the map files, both licences and the way back to the game.
const BEHIND = [/map-data\.[^/]*zip$/, /THREE-LICENSE\./, /OFL-BarlowCondensed\./, /\/(index\.html)?$/];
const WAYS = [['/', false, false], ['/', true, true], ['/index.html', false, false], ['/mobile.html', true, true], ['/mobile.html', false, true], ['/mobile.html', false, false, '&tier=desktop'], ['/index.html', true, false, '&desktop=1']], only = flag('--ways')?.split(',').map(Number);
for (const [i, [at, phone, low, query = '']] of WAYS.entries()) {
  if (only && !only.includes(i)) continue; const name = `${at}${query && '?' + query.slice(1)} ${phone ? 'on a phone' : 'with a mouse'}`; let g;
  try { g = await openGame({ phone, angle: flag('--angle', 'd3d11'), live: true, site, at, query: (phone ? '' : '&touch=0') + query, absent: flag('--break') }); } catch (error) { check(name, false, String(error.message).slice(0, 700)); continue; }
  try {
  const now = await g.run(`(async()=>{range.input.allowLeave?.();const settled=await range.view.picture.settle();for(const stop=performance.now()+120000;range.view.arriving&&performance.now()<stop;)await new Promise(r=>setTimeout(r,100));const a=document.getElementById('credits'),b=a.getBoundingClientRect(),hit=document.elementFromPoint(b.left+b.width/2,b.top+b.height/2);return{low:range.view.mobile,settled:settled&&!range.view.arriving,touch:document.body.classList.contains('touch'),credits:a.href,box:[b.left,b.top,b.width,b.height].map(Math.round),hit:hit===a,inside:b.bottom<=innerHeight&&b.right<=innerWidth,failed:(range.view.picture.land.failed||0)+(range.view.picture.paving.failed||0)}})()`);
  const { data } = await g.send('Page.captureScreenshot', { format: 'png' }); writeFileSync(path.join(out, `start-${i}.png`), Buffer.from(data, 'base64'));
  // From the start screen to the credits, and the licences and map files behind them.
  await g.send('Page.navigate', { url: now.credits }); await new Promise((r) => setTimeout(r, 1500)); const page = await g.run(`(async()=>{await document.fonts.ready;const mine=[...document.links].map(a=>a.href).filter(h=>h.startsWith(location.origin));return{title:document.title,wide:document.documentElement.scrollWidth<=innerWidth,face:document.fonts.check("20px 'Barlow Condensed'"),behind:await Promise.all(mine.map(async h=>[new URL(h).pathname,(await fetch(h)).status]))}})()`).catch((e) => ({ error: String(e) }));
  const shot = await g.send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true }); writeFileSync(path.join(out, `credits-${i}.png`), Buffer.from(shot.data, 'base64'));
  const errors = g.logs.filter((l) => /^(error|assert|warning)/.test(l)); for (const n of Object.keys(g.bytes)) fetched.add(n || 'index.html'); const bytes = Object.values(g.bytes).reduce((s, b) => s + b, 0), row = { name, ...now, page, bytes, requests: Object.keys(g.bytes).length, missing: g.missing, errors, gpu: g.gpu }; report.opened.push(row); await g.close();
  check(name, now.low === low && now.touch === phone && now.settled && !now.failed && !g.missing.length && !errors.length, { low: now.low, settled: now.settled, requests: row.requests, bytes, missing: g.missing, errors, gpu: g.gpu });
  check(`the credits from ${name}`, now.hit && now.inside && now.box[3] >= 44 && page.title === 'Credits · RANGE' && page.wide && page.face && BEHIND.every((n) => page.behind?.some(([at]) => n.test(at))) && page.behind.every(([, s]) => s === 200), { box: now.box, hit: now.hit, page });
  } catch (error) { check(name, false, String(error.message).slice(0, 700)); await g.close(); }
}
// Land and pavement are fetched on the way, and the large icon only by a phone that keeps the page; everything else must have been wanted by one level or the other by now.
if (!only && !flag('--break')) { const idle = files.filter((n) => !fetched.has(n) && !/\.tile$|\/pave\/\d+\/|^social\/|^_headers$|^game\/assets\/icon\/icon-512|^apple-touch-icon|^game\/assets\/icon\/apple-touch-icon/.test(n)); report.idle = idle; check('nothing in the build that no level fetches', !idle.length, idle); }
writeFileSync(path.join(out, 'report.json'), JSON.stringify(report, null, 1)); console.log(failed ? `FAIL the release, ${failed}` : 'PASS the release opens at every address'); process.exit(failed ? 1 : 0);
