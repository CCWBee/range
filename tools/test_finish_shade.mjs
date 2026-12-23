// The shade part, called and measured.
//   node tools/test_finish_shade.mjs                       the shadow's shape and the interface, without a browser
//   node tools/test_finish_shade.mjs --page [--out DIR]    also the drawn factor on the test scene, and its pictures
//     [--angle swiftshader|d3d11] [--width 1280 --height 720] [--time] [--only check,check] [--views a,b] [--no-pictures]
// Every line prints PASS or FAIL; the exit code is 1 if any failed. Times mean something only with --angle d3d11 on a real card.
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import * as THREE from '../vendor/three.module.js';
import { bake, trianglesOf, SLICES, SIZE, SPREAD, WIDEST } from '../rebuild/shared/finish/shade/cast.js';
import { Shade, LEVELS } from '../rebuild/shared/finish/shade/shade.js';

const arg = (n, d) => { const i = process.argv.indexOf(n); return i > -1 ? process.argv[i + 1] : d; }, flag = (n) => process.argv.includes(n);
let failed = 0; const check = (ok, text, detail) => { if (!ok) failed++; console.log(`${ok ? 'PASS' : 'FAIL'} ${text}${detail === undefined ? '' : '  ' + (typeof detail === 'string' ? detail : JSON.stringify(detail))}`); };
const throws = (f) => { try { f(); return false; } catch (e) { return e.message; } };

// ---- without a browser -----------------------------------------------------------------------------
{
  // A square slab 4 m across, 2 m above the ground, against the exact figure for a square under an even sky.
  const root = new THREE.Group(), slab = new THREE.Mesh(new THREE.BoxGeometry(4, .02, 4), new THREE.MeshBasicMaterial()); slab.position.y = .01; root.add(slab);
  const glow = new THREE.Mesh(new THREE.BoxGeometry(30, .02, 30), new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false })); root.add(glow);
  const off = new THREE.Mesh(new THREE.BoxGeometry(30, .02, 30), new THREE.MeshBasicMaterial()); off.visible = false; root.add(off);
  const wheel = new THREE.Mesh(new THREE.BoxGeometry(.3, .3, .3), new THREE.MeshBasicMaterial()); wheel.position.y = -1.85; wheel.name = 'wheel'; root.add(wheel);
  root.position.set(100, 50, -30); root.rotation.y = .7;
  const tri = trianglesOf(root), b = bake(tri); check(tri.length === 2 * 12 * 9, 'glows and hidden parts cast nothing', tri.length / 9 + ' triangles');
  check(Math.abs(b.first - 2) < 1e-4 && b.half < 2.3, 'the shape is read in its own space', { first: b.first, half: b.half });
  const at = (s, x, z) => { const H = b.first * b.ratio ** s, E = b.half + SPREAD * Math.min(H, WIDEST), i = Math.floor((x / E * .5 + .5) * SIZE), j = Math.floor((z / E * .5 + .5) * SIZE); return b.slices[(s * SIZE + j) * SIZE + i]; };
  // Four corner figures: (2/pi) (a/sqrt(a^2+h^2)) atan(a/sqrt(a^2+h^2)), a and h being half the side and the height.
  const exact = (h) => { const q = 2 / Math.hypot(2, h); return 4 / (2 * Math.PI) * 2 * q * Math.atan(q); };
  for (const s of [3, 5]) { const h = b.first * b.ratio ** s; check(Math.abs(at(s, .05, .05) - exact(h)) < .035, `a slab hides what it should from ${h.toFixed(1)} m below`, { got: +at(s, .05, .05).toFixed(3), exact: +exact(h).toFixed(3) }); }
  let edge = 0, falling = true, high = 0; for (let s = 0; s < SLICES; s++) { for (let i = 0; i < SIZE; i++) edge = Math.max(edge, b.slices[(s * SIZE) * SIZE + i], b.slices[(s * SIZE + i) * SIZE]); if (s > 1 && at(s, .05, .05) > at(s - 1, .05, .05)) falling = false; } for (const v of b.slices) high = Math.max(high, v);
  check(edge < .002, 'nothing is left at the edge of a picture', edge); check(falling && high <= 1, 'fainter with every step of height', { high });
  check(!!throws(() => bake(new Float32Array(0))), 'an object with nothing solid is refused'); check(trianglesOf(root, (o) => o.name === 'wheel').length === 12 * 9, 'a part can be left out');
  const shade = new Shade({ level: 'off' }); check(shade.render(null, {}) === shade.blank, 'switched off, it draws nothing and returns white'); check(!!throws(() => shade.setLevel('best')) && !!throws(() => new Shade({ skyShare: 'x' })), 'an unknown setting is refused');
  shade.setLevel('high'); check(!!throws(() => shade.render({}, { camera: new THREE.PerspectiveCamera() })), 'a missing depth is refused'); check(Object.keys(LEVELS).join() === 'high,normal,phone,off', 'the levels are there'); shade.dispose();
}
if (!flag('--page')) { console.log('The drawn factor was not measured: add --page.'); process.exit(failed ? 1 : 0); }

// ---- in the page -----------------------------------------------------------------------------------
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), out = path.resolve(root, arg('--out', 'out/finish/shade')); mkdirSync(out, { recursive: true });
const width = +arg('--width', 1280), height = +arg('--height', 720), angle = arg('--angle', 'swiftshader'), sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.webp': 'image/webp', '.png': 'image/png' };
const server = createServer((q, r) => { const p = path.join(root, decodeURIComponent(new URL(q.url, 'http://x').pathname)); if (!p.startsWith(root) || !existsSync(p)) { r.writeHead(404); r.end(); return; } r.writeHead(200, { 'content-type': TYPES[path.extname(p)] || 'application/octet-stream', 'cache-control': 'no-store' }); r.end(readFileSync(p)); });
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const tools = process.env.JFD_DESIGN_QA ? pathToFileURL(path.resolve(process.env.JFD_DESIGN_QA)).href + '/' : new URL('../../../../design/tools/qa/', import.meta.url).href, { chromePath } = await import(tools + 'cdp.mjs');
const GL = angle === 'd3d11' ? ['--use-gl=angle', '--use-angle=d3d11', '--ignore-gpu-blocklist'] : ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'];
const profile = mkdtempSync(path.join(tmpdir(), 'shade-'));
// A new profile makes Chrome try one logon with an empty password; ten of those lock the Windows account. This skips it.
writeFileSync(path.join(profile, 'Local State'), JSON.stringify({ password_manager: { os_password_blank: false, os_password_last_changed: '90000000000000000' } }));
const child = spawn(chromePath(), ['--headless=new', '--hide-scrollbars', '--force-color-profile=srgb', '--remote-debugging-port=0', `--user-data-dir=${profile}`, '--no-first-run', '--no-proxy-server', '--no-default-browser-check', '--disable-background-networking', '--disable-sync', '--disable-gpu-watchdog', ...GL, 'about:blank'], { stdio: 'ignore' });
let gone = null, address; child.on('exit', (c) => { gone = c; });
for (const stop = Date.now() + 90000; Date.now() < stop && !address;) { if (gone !== null) throw new Error(`the browser exited with ${gone}`); try { const l = readFileSync(path.join(profile, 'DevToolsActivePort'), 'utf8').split('\n'); if (l[1]) address = `ws://127.0.0.1:${l[0].trim()}${l[1].trim()}`; } catch { /* not written yet */ } await sleep(100); }
const ws = new WebSocket(address); await new Promise((a, b) => { ws.onopen = a; ws.onerror = b; });
let id = 0; const pending = new Map(), logs = [];
ws.onmessage = (ev) => { const m = JSON.parse(ev.data); if (m.id && pending.has(m.id)) { const { a, b } = pending.get(m.id); pending.delete(m.id); m.error ? b(new Error(m.error.message)) : a(m.result); } if (m.method === 'Runtime.consoleAPICalled' && /error|warning/.test(m.params.type)) logs.push(m.params.args.map((x) => x.value ?? x.description ?? '').join(' ').slice(0, 2500)); if (m.method === 'Runtime.exceptionThrown') logs.push('exception: ' + (m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text).slice(0, 1500)); };
const send = (method, params = {}, sessionId) => new Promise((a, b) => { const n = ++id; pending.set(n, { a, b }); ws.send(JSON.stringify({ id: n, method, params, sessionId })); });
const { targetId } = await send('Target.createTarget', { url: 'about:blank' }), { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true }); await send('Page.enable', {}, sessionId); await send('Runtime.enable', {}, sessionId);
const run = async (expression) => { const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }, sessionId); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text); return r.result.value; };
const report = { angle, width, height, checks: {}, times: [], logs };
const JUDGE = {
  untouched: (r) => Object.entries(r).forEach(([v, n]) => check(n.bad === 0 && n.sky + n.far > 1000, `sky and distance are left alone: ${v}`, n)),
  bare: (r) => r.forEach((n) => check(n.lowest > .985, `bare ground stays bare from ${n.y} m up, tilted ${n.tilt}`, n)),
  contact: (r) => { check(r.tyre !== null && r.tyre < .72, 'dark at the foot of a tyre', r.tyre); check(r.box !== null && r.box < .72, 'dark at the foot of a box', r.box); check(r.contactAway !== null && r.contactToward !== null && r.contactAway < r.contactToward - .1, 'the contact shadow lies away from the opening', { away: r.contactAway, toward: r.contactToward }); },
  foot: (r) => Object.entries(r).forEach(([v, n]) => check(n.columns > 40 && n.steps[0] < n.steps[3] + .015 && n.steps[1] < n.steps[4], `no light line along the foot of a wall: ${v}`, n)),
  halo: (r) => Object.entries(r).forEach(([v, n]) => check(n.pixels > 100 && n.lowest >= .97, `no halo on what lies behind an outline: ${v}`, n)),
  crawl: (r) => Object.entries(r).forEach(([v, n]) => check(n.points > 60 && n.mean < .004 && n.p99 < .03 && n.worst < .2, `the shade holds still as the camera creeps: ${v}`, n)),
  strip: (r) => Object.entries(r).forEach(([v, n]) => check(n.points > 1000 && n.mean < .016 && n.p99 < .08, `the foot of a wall crawls little: ${v}`, n)),
  blades: (r) => check(r.on < r.off * 1.7, 'grass flickers little more than it does by itself', r),
  banding: (r) => Object.entries(r).forEach(([v, n]) => check(n.pixels > 2000 && n.range > 8 && n.levels >= n.range - 1 && n.p999 <= 2, `the broad shadow has no steps: ${v}`, n)),
  aircraft: (r) => { check(r.turn.every((n) => n.seen > 1 && n.spread < .02), 'the aircraft shadow is the same from every side', r.turn); const h = r.heights; check(h[0].darkest > .18 && h[0].darkest < .6, 'parked, it is dark but not black', h[0]); check(h.every((n, i) => !i || n.darkest > h[i - 1].darkest), 'fainter with height', h.map((n) => [n.h, n.darkest])); check(h[4].darkest === 1, 'gone at 27 m', h[4].darkest); check(r.lean.every((n) => n.away !== null && n.toward !== null && n.away < n.toward - .005), 'it leans away from the opening', r.lean); check(r.skin.touched / r.skin.skin < .002, "the aircraft's own skin takes none of it", r.skin); },
  lamp: (r) => { check(r.bulb > 50 && r.lowest > .99, 'a lamp keeps its light', r); check(r.lit > 500 && r.spared < .6 && r.mean < .006 && r.worst < .02, 'what a lamp lights is shaded by the share of the sky alone', r); },
  housekeeping: (r) => { const s = [r['641x361'], r['1600x900'], r[`${width}x${height}`]]; check(s.every((n) => n[0] < .75) && s[0][1] === 641 && s[1][2] === 900, 'it follows a change of size', s); check([r.normal, r.phone, r.high].every((n) => n < .8 && Math.abs(n - r.high) < .15), 'the three levels agree', { normal: r.normal, phone: r.phone, high: r.high }); check(r.off && r.zero && r.castAlone, 'each part switches off alone', { off: r.off, zero: r.zero, castAlone: r.castAlone }); check(Math.abs(r.plain - r.high) < .06, 'a target without samples gives the same', r.plain); check(r.kept, "the renderer's state is put back"); check(r.uncast && r.hidden, 'a caster can be removed or hidden', { uncast: r.uncast, hidden: r.hidden }); },
};
const wanted = (n, d) => (arg(n) === undefined ? d : arg(n).split(',').filter((v) => v && v !== 'none'));
try {
  await send('Page.navigate', { url: `http://127.0.0.1:${server.address().port}/rebuild/shared/finish/shade/proof.html?w=${width}&h=${height}` }, sessionId);
  const began = Date.now(); for (const stop = Date.now() + 360000; !(await run('!!window.proof?.ready'));) { if (Date.now() > stop || logs.some((l) => l.startsWith('exception'))) throw new Error('the page was not ready: ' + logs.join('\n')); await sleep(200); }
  report.ready = (Date.now() - began) / 1000; report.card = await run('(()=>{const g=proof.renderer.getContext(),e=g.getExtension("WEBGL_debug_renderer_info");return e&&g.getParameter(e.UNMASKED_RENDERER_WEBGL)})()'); console.log(report.card, `ready in ${report.ready} s`);
  if (!flag('--no-pictures')) for (const v of wanted('--views', await run('proof.views'))) for (const [tag, o] of [['off', '{on:false}'], ['on', '{}'], ['factor', '{mode:1}'], ...(flag('--levels') ? [['normal', "{mode:1,level:'normal'}"], ['phone', "{mode:1,level:'phone'}"], ['normal-on', "{level:'normal'}"], ['phone-on', "{level:'phone'}"]] : [])]) writeFileSync(path.join(out, `${v}-${tag}.png`), Buffer.from((await run(`proof.grab('${v}',${o})`)).split(',')[1], 'base64'));
  for (const c of wanted('--only', await run('proof.checks'))) { const t = Date.now(); try { report.checks[c] = await run(`proof.run('${c}')`); JUDGE[c](report.checks[c]); } catch (e) { check(false, c, String(e.message)); } report.checks[c + ' s'] = (Date.now() - t) / 1000; }
  if (flag('--time')) for (const l of ['high', 'normal', 'phone']) for (const v of ['ramp', 'still', 'posts', 'grass', 'landing']) { report.times.push(await run(`proof.time('${l}','${v}')`)); console.log('time', JSON.stringify(report.times.at(-1))); }
} catch (e) { check(false, 'the page ran', String(e.stack || e)); }
check(!logs.length, 'no errors or warnings from the page', logs.length ? logs.slice(0, 4).join('\n') : undefined);
writeFileSync(path.join(out, 'report.json'), JSON.stringify(report, null, 1)); ws.close(); child.kill(); server.close(); setTimeout(() => process.exit(failed ? 1 : 0), 500);
