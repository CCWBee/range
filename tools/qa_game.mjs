// The real shell over the rebuilt picture (rebuild/game/index.html), driven as a player does: ENTER, take off, weapons, pause,
// resume, a lost graphics context while paused and while flying, a turned or resized window, a new sortie, the menu and the
// other level. Real keys, mouse, taps and drags; nothing is staged.
//   node tools/qa_game.mjs --out DIR [--tier desktop|phone] [--angle d3d11|swiftshader] [--time] [--over DIR, an earlier version's files]
// Browser job; writes a picture of each step and report.json, and fails on any console error. `--time` adds the frame times of a
// straight flight, which mean something only on a real graphics card.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { gzipSync } from 'node:zlib';

const arg = (n, d) => { const i = process.argv.indexOf(n); return i > -1 ? process.argv[i + 1] : d; };
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), out = path.resolve(root, arg('--out', 'out/game')); mkdirSync(out, { recursive: true });
const phone = arg('--tier', 'desktop') === 'phone', angle = arg('--angle', 'd3d11'), size = phone ? { width: 844, height: 390, dsf: 3 } : { width: 1600, height: 900, dsf: 1 };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.webp': 'image/webp', '.png': 'image/png', '.svg': 'image/svg+xml', '.jpg': 'image/jpeg' };
const over = arg('--over', null) && path.resolve(root, arg('--over')), missing = [], bytes = {}; const server = createServer((q, r) => {
  const asked = decodeURIComponent(new URL(q.url, 'http://x').pathname), was = over && path.join(over, asked), p = was && existsSync(was) && path.extname(was) ? was : path.join(root, asked);
  if (!p.startsWith(root) || !existsSync(p) || !path.extname(p)) { if (!q.url.includes('favicon.ico')) missing.push(q.url); r.writeHead(404); r.end(); return; }
  const ext = path.extname(p), zip = /html|js|svg|bin/.test(ext); let body = readFileSync(p); if (zip) body = gzipSync(body); bytes[path.relative(root, p)] = body.length;
  r.writeHead(200, { 'content-type': TYPES[ext] || 'application/octet-stream', 'cache-control': 'no-store', ...(zip ? { 'content-encoding': 'gzip' } : {}) }); r.end(body);
});
await new Promise((r) => server.listen(0, '127.0.0.1', r)); const page = `http://127.0.0.1:${server.address().port}/rebuild/game/index.html`;

const shared = process.env.JFD_DESIGN_QA ? pathToFileURL(path.resolve(process.env.JFD_DESIGN_QA)).href + '/' : new URL('../../../../design/tools/qa/', import.meta.url).href;
const { chromePath } = await import(shared + 'cdp.mjs');
const GL = angle === 'd3d11' ? ['--use-gl=angle', '--use-angle=d3d11'] : ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'];
// A browser that closes again as it starts, as one does while it is being updated, is started afresh.
let child, exited, address;
for (let go = 0; go < 4 && !address; go++) {
  const profile = mkdtempSync(path.join(tmpdir(), 'game-')); exited = null;
  // A new profile makes Chrome try one logon with an empty password; ten of those lock the Windows account. This skips it.
  writeFileSync(path.join(profile, 'Local State'), JSON.stringify({ password_manager: { os_password_blank: false, os_password_last_changed: '90000000000000000' } }));
  child = spawn(chromePath(), ['--headless=new', '--hide-scrollbars', '--force-color-profile=srgb', '--remote-debugging-port=0', `--user-data-dir=${profile}`, `--window-size=${size.width},${size.height}`, '--no-first-run', '--no-default-browser-check',
    '--no-proxy-server', '--disable-background-networking', '--disable-sync', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows', '--ignore-gpu-blocklist', '--enable-webgl', '--mute-audio', ...GL, 'about:blank'], { stdio: 'ignore' });
  child.on('exit', (c) => { exited = c; });
  for (const stop = Date.now() + 90000; Date.now() < stop && !address && exited === null;) {
    try { const l = readFileSync(path.join(profile, 'DevToolsActivePort'), 'utf8').split('\n'); if (l[1]) address = `ws://127.0.0.1:${l[0].trim()}${l[1].trim()}`; } catch { /* not written yet */ }
    await sleep(100);
  }
  if (!address) { console.log('chrome did not start', exited); await sleep(5000); }
}
if (!address) throw new Error('no browser');
const ws = new WebSocket(address); await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
let id = 0; const pending = new Map(), logs = [], asked = [];
ws.onmessage = (ev) => {
  const m = JSON.parse(ev.data);
  if (m.id && pending.has(m.id)) { const { res, rej } = pending.get(m.id); pending.delete(m.id); m.error ? rej(new Error(m.error.message)) : res(m.result); return; }
  if (m.method === 'Runtime.consoleAPICalled') logs.push(m.params.type + ': ' + m.params.args.map((a) => a.value ?? a.description ?? '').join(' ').slice(0, 900));
  if (m.method === 'Runtime.exceptionThrown') logs.push('error: ' + (m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text).slice(0, 900));
  if (m.method === 'Log.entryAdded' && m.params.entry.level === 'error') logs.push('error: ' + m.params.entry.text + ' ' + (m.params.entry.url || ''));
  if (m.method === 'Page.javascriptDialogOpening') { asked.push(m.params.type); send('Page.handleJavaScriptDialog', { accept: true }).catch(() => {}); }
};
const { targetId } = await raw('Target.createTarget', { url: 'about:blank' }), { sessionId } = await raw('Target.attachToTarget', { targetId, flatten: true });
function raw(method, params = {}, session) { return new Promise((res, rej) => { const n = ++id; pending.set(n, { res, rej }); ws.send(JSON.stringify({ id: n, method, params, sessionId: session })); }); }
function send(method, params) { return raw(method, params, sessionId); }
for (const d of ['Page', 'Runtime', 'Log']) await send(`${d}.enable`);
const shape = (width, height) => send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: size.dsf, mobile: phone, screenOrientation: phone ? { type: 'landscapePrimary', angle: 90 } : undefined });
await shape(size.width, size.height); if (phone) await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
const run = async (expression) => { const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text); return r.result.value; };

const report = { tier: phone ? 'phone' : 'desktop', angle, steps: {}, logs, missing }, save = () => writeFileSync(path.join(out, 'report.json'), JSON.stringify(report, null, 1));
const until = async (expression, what, seconds = 60) => { for (const stop = Date.now() + seconds * 1000; Date.now() < stop;) { if (await run(expression)) return; await sleep(50); } assert.fail(`${what} (status "${await run("document.getElementById('status').textContent")}", ${JSON.stringify(await run('window.range&&range.flight&&{at:range.flight.position.toArray().map(Math.round),size:range.renderer.getPixelRatio(),frames:range.renderer.info.render.frame,y:range.flight.position.y,v:range.flight.velocity.length(),paused:range.paused,crashed:range.flight.crashed}'))})`); };
// The picture, and its mean brightness and spread, so that a black or empty one fails by itself.
async function picture(name) {
  const { data } = await send('Page.captureScreenshot', { format: 'png' }); writeFileSync(path.join(out, name + '.png'), Buffer.from(data, 'base64'));
  const seen = await run(`(async()=>{const i=new Image();i.src='data:image/png;base64,${data}';await i.decode();const c=document.createElement('canvas');c.width=160;c.height=90;const g=c.getContext('2d');g.drawImage(i,0,0,160,90);const d=g.getImageData(0,0,160,90).data,l=[];for(let k=0;k<d.length;k+=4)l.push((d[k]*.2126+d[k+1]*.7152+d[k+2]*.0722)/255);const m=l.reduce((a,b)=>a+b,0)/l.length;return{mean:m,spread:Math.sqrt(l.reduce((a,b)=>a+(b-m)**2,0)/l.length),dark:l.filter(v=>v<.01).length/l.length,cells:l.map(v=>Math.round(v*255))}})()`);
  const { cells, ...rest } = seen; report.steps[name] = { ...(report.steps[name] || {}), ...rest }; save(); console.log(name, JSON.stringify(rest)); assert(rest.dark < .3 && rest.spread > .02, `${name} is black or empty: ${JSON.stringify(rest)}`); return cells;
}
const apart = (a, b) => a.reduce((s, v, i) => s + Math.abs(v - b[i]), 0) / a.length;
const CODES = { p: ['KeyP', 80], r: ['KeyR', 82], g: ['KeyG', 71], s: ['KeyS', 83], Shift: ['ShiftLeft', 16], ' ': ['Space', 32], 3: ['Digit3', 51], 5: ['Digit5', 53], 6: ['Digit6', 54] };
const down = (k) => send('Input.dispatchKeyEvent', { type: 'keyDown', key: k, code: CODES[k][0], windowsVirtualKeyCode: CODES[k][1], ...(k.length === 1 ? { text: k } : {}) });
const up = (k) => send('Input.dispatchKeyEvent', { type: 'keyUp', key: k, code: CODES[k][0], windowsVirtualKeyCode: CODES[k][1] }), key = async (k, held = 30) => { await down(k); await sleep(held); await up(k); };
const fingers = new Map(), touch = async (type) => send('Input.dispatchTouchEvent', { type, touchPoints: [...fingers].map(([n, p]) => ({ id: n, ...p })) });
const lay = async (n, x, y) => { fingers.set(n, { x, y }); await touch('touchStart'); }, slide = async (n, x, y) => { fingers.set(n, { x, y }); await touch('touchMove'); }, lift = async (n) => { fingers.delete(n); await touch('touchEnd'); };
const at = async (x, y) => { if (phone) { await lay(1, x, y); await sleep(60); await lift(1); } else for (const type of ['mouseMoved', 'mousePressed', 'mouseReleased']) await send('Input.dispatchMouseEvent', { type, x, y, button: type === 'mouseMoved' ? 'none' : 'left', clickCount: 1 }); };
const box = (which) => run(`(()=>{const e=document.getElementById('${which}'),b=e&&e.getBoundingClientRect();return b&&b.width?{x:b.left+b.width/2,y:b.top+b.height/2,top:b.top,bottom:b.bottom}:null})()`);
const press = async (which) => { let b; for (let i = 0; i < 100 && !(b = await box(which)); i++) await sleep(50); assert(b, `no #${which} to press`); await at(b.x, b.y); };
const status = "document.getElementById('status').textContent", state = () => run('({y:range.flight.position.y,z:range.flight.position.z,v:range.flight.velocity.length(),ground:range.flight.onGround,gear:range.flight.gear,shots:range.flight.rounds,bombs:range.flight.bombs,ratio:range.renderer.getPixelRatio(),drawn:range.view.picture.finish?.taken??null})');
const flying = `range.input.running&&!range.paused&&!range.flight.crashed&&${status}===''&&range.input.locked${phone ? '' : '&&!!document.pointerLockElement'}`;
const take = async () => { if (!phone) { await sleep(300); if (!await run('!!document.pointerLockElement')) await at(size.width / 2, size.height * .8); } await until(flying, 'the controls were not taken'); };

// From a standstill on the runway to a climb, with the player's own controls.
async function takeOff() {
  const start = await state(); assert(start.ground && start.v < 2, `it starts parked: ${JSON.stringify(start)}`);
  if (phone) { const t = await box('quadrant'); await lay(2, t.x, t.bottom - 25); for (let i = 1; i <= 8; i++) { await slide(2, t.x, t.bottom - 25 - (t.bottom - t.top - 30) * i / 8); await sleep(30); } await lift(2); }
  else { await down('Shift'); await until('range.flight.throttle>1.1', 'the throttle did not open'); await up('Shift'); }
  await until('range.flight.velocity.length()>62', 'it did not gather speed', 90);
  if (phone) { for (let k = 0; k < 8 && await run('range.flight.onGround&&!range.flight.crashed'); k++) { await lay(1, 420, 120); for (let i = 1; i <= 12; i++) { await slide(1, 420, 120 - 8 * i); await sleep(16); } await lift(1); await sleep(500); } }
  else await down('s');
  await until('!range.flight.onGround&&range.flight.position.y>45', 'it did not leave the ground', 60); if (!phone) await up('s');
}

let failed = null;
try {
  await send('Page.addScriptToEvaluateOnNewDocument', { source: `
    window.gaugeSteps = [];
    new MutationObserver(records => {
      for (const { target } of records) if (target.id === 'loading') {
        const v = Number(target.getAttribute('aria-valuenow'));
        if (v !== gaugeSteps.at(-1)) gaugeSteps.push(v);
      }
    }).observe(document, { attributes: true, subtree: true, attributeFilter: ['aria-valuenow'] });
  ` });
  // Some machines leave the first try unanswered, so the page is asked for again until its own document is there.
  let there = false; for (let k = 0; k < 6 && !there; k++) {
    await Promise.race([send('Page.navigate', { url: `${k % 2 ? page.replace('127.0.0.1', 'localhost') : page}?tier=${report.tier}&touch=${phone ? 1 : 0}` }), sleep(40000)]);
    for (let i = 0; i < 40 && !there; i++) { there = await Promise.race([run("!!document.getElementById('start')").catch(() => false), sleep(5000).then(() => false)]); if (!there) await sleep(500); }
    if (!there) console.log('the page did not open', k);
  }
  assert(there, 'the page could not be opened');
  await until("!!window.range&&!document.getElementById('start').disabled", 'the page did not load', 420);
  const steps = await run('window.gaugeSteps');
  console.log('gauge', JSON.stringify(steps));
  assert(steps.length >= 12 && steps[0] < 15 && steps.at(-1) === 100 && steps.every((v, i) => !i || v > steps[i - 1]), 'measured loading progress');
  report.load = await run('({...range.bootTimes,took:Math.round(performance.now()),mobile:range.view.mobile,paced:range.view.paced,ratio:range.renderer.getPixelRatio(),canvas:[range.renderer.domElement.width,range.renderer.domElement.height],gpu:(()=>{const g=range.renderer.getContext(),e=g.getExtension("WEBGL_debug_renderer_info");return e?g.getParameter(e.UNMASKED_RENDERER_WEBGL):""})()})');
  report.load.bytes = Object.values(bytes).reduce((a, b) => a + b, 0); report.load.library = Object.entries(bytes).filter(([n]) => /assets.library/.test(n)).reduce((a, [, b]) => a + b, 0); console.log('load', JSON.stringify(report.load)); assert.equal(report.load.mobile, phone);
  await picture('menu');

  await press('start'); await until('range.input.running', 'the sortie did not start'); await take(); await sleep(800); const first = await picture('runway');
  await takeOff(); await sleep(400); await picture('climb'); report.steps.climb.state = await state();
  if (phone) assert.equal((await state()).gear, false, 'the gear comes up by itself'); else { await key('g'); await until('!range.flight.gear', 'G did not raise the gear'); }

  // The weapons do their work, whatever is drawn of them. A bomb leaves the wing it hung on.
  const armed = await state(); if (phone) { const g = await box('gunButton'); if (g) { await lay(3, g.x, g.y); await sleep(700); await lift(3); } } else await key(' ', 700);
  await until(`range.flight.rounds<${armed.shots}`, 'the gun did not fire', 10); if (phone) await press('bombButton'); else await key('3');
  await until('range.flight.bombs===3&&range.view.picture.jet.stores.filter(s=>!s.visible).length===1', 'no bomb left the wing', 10); await sleep(1500); await picture('flight'); report.steps.flight.state = await state();

  if (phone) { // An even pace: every picture is up for the same number of refreshes.
    report.pace = await run(`new Promise(done=>{const at=[],tick=range.view.draw.bind(range.view);let n=0;range.view.draw=(o)=>{at.push([performance.now(),o.dt,range.pace.every]);return tick(o)};const f=()=>{n++;requestAnimationFrame(f)};f();setTimeout(()=>{range.view.draw=tick;const g=at.slice(1).map((a,i)=>a[0]-at[i][0]).sort((a,b)=>a-b);done({refreshes:n/6,draws:at.length/6,every:range.pace.every,expected:at.reduce((s,a)=>s+a[2],0)/6,flown:at.reduce((s,a)=>s+a[1],0),median:g[g.length>>1],p95:g[Math.floor(g.length*.95)],size:range.sizes.size})},6000)})`);
    console.log('pace', JSON.stringify(report.pace)); // The game counts at most a tenth of a second a draw, so where draws take longer its time falls behind on purpose.
    const slow = report.pace.p95 > 95 || report.pace.draws < 24; if (slow) { report.unjudged = ['the pace']; console.log(`NOT JUDGED: the pace, on a machine that draws ${report.pace.draws.toFixed(1)} a second with one draw in twenty over ${Math.round(report.pace.p95)} ms (${report.load.gpu})`); }
    if (angle === 'd3d11' && !slow) { assert(Math.abs(report.pace.expected / report.pace.refreshes - 1) < .08, `one in ${report.pace.every} refreshes: ${JSON.stringify(report.pace)}`); assert(Math.abs(report.pace.flown - 6) < .3, `time stays true: ${report.pace.flown}`); }
  }
  if (process.argv.includes('--time')) { report.times = await run('new Promise(done=>{const g=[];let l=performance.now(),n=0;const f=()=>{const t=performance.now();g.push(t-l);l=t;if(++n<400)requestAnimationFrame(f);else{g.sort((a,b)=>a-b);done({median:g[200],p95:g[380],worst:g[399],ratio:range.renderer.getPixelRatio()})}};requestAnimationFrame(f)})'); report.times.gpu = await run("(()=>{const g=range.renderer.getContext(),e=g.getExtension('WEBGL_debug_renderer_info');return e&&g.getParameter(e.UNMASKED_RENDERER_WEBGL)})()"); report.times.sizes = await run('({size:range.sizes?.size,of:range.sizes?.list,works:range.sizes?.works.map(Math.round)})'); report.times.work = await run('range.benchmark(60)').catch((e) => String(e)); console.log('times', JSON.stringify(report.times)); }

  const pause = async () => { if (phone) await press('pauseTouch'); else await key('p'); await until(`range.paused&&${status}.startsWith('PAUSED')`, 'no pause screen'); };
  const resume = async () => { if (phone) await at(420, 80); else await press('resume'); await take(); };
  await pause(); const held = await state(); await sleep(1200); const still = await state(); assert.equal(held.z, still.z, 'the flight stands still while paused'); const before = await picture('paused');

  // The graphics context goes, and comes back to the same picture.
  const lose = () => run('(()=>{window.__gl=range.renderer.getContext().getExtension("WEBGL_lose_context")||window.__gl;window.__gl.loseContext()})()'), give = () => run('window.__gl.restoreContext()');
  await lose(); await until(`range.contextLost&&${status}.startsWith('GRAPHICS RESET')`, 'a lost context says nothing', 10); await sleep(700); let from = Date.now(); await give();
  await until(`!range.contextLost&&${status}.startsWith('PAUSED')`, 'the picture did not come back', 120); await sleep(1500); const after = await picture('paused-restored');
  report.steps['paused-restored'].apart = apart(before, after); report.steps['paused-restored'].ms = Date.now() - from - 1500; console.log('apart', report.steps['paused-restored'].apart); assert(apart(before, after) < 6, `the restored picture is another one: ${apart(before, after)}`);
  await resume(); const on = await state(); await sleep(700); assert(Math.abs((await state()).z - on.z) > 5, 'it flies on after the restore');

  // Again in flight, and a second time before the first is mended.
  await lose(); await until('range.contextLost&&range.paused', 'a loss in flight does not pause', 10); await sleep(400); await give(); await sleep(250); await lose(); await sleep(500); from = Date.now(); await give();
  await until(`!range.contextLost&&${status}.startsWith('PAUSED')`, 'the picture did not come back after two losses', 120); await sleep(600); await resume(); await sleep(900); await picture('flying-restored'); report.steps['flying-restored'].state = await state();

  // The window changes shape.
  if (phone) await shape(932, 430); else await shape(1100, 800); await sleep(1200); await picture('resized');
  const fits = await run('({canvas:[range.renderer.domElement.width,range.renderer.domElement.height],page:[innerWidth,innerHeight],ratio:range.renderer.getPixelRatio(),aspect:range.camera.aspect})'); report.steps.resized.fits = fits; assert(Math.abs(fits.canvas[0] - fits.page[0] * fits.ratio) <= 1 && Math.abs(fits.aspect - fits.page[0] / fits.page[1]) < .01, JSON.stringify(fits)); await shape(size.width, size.height); await sleep(500);

  // A new sortie: back on the runway with everything hung on it again.
  if (phone) { await pause(); await press('returnMenu'); await until("!document.getElementById('intro').classList.contains('hidden')", 'no menu'); await press('start'); await take(); } else await key('r');
  await until('range.flight.onGround&&range.flight.velocity.length()<2&&range.flight.bombs===4&&range.view.picture.jet.stores.every(s=>s.visible)', 'no new sortie'); const back = Date.now(); assert(await run('range.view.picture.jet.engines.heat.liner<.05'), 'the engines start cold');
  await until('range.view.picture.land.settled&&range.view.picture.paving.settled', 'the ground at the runway did not arrive', 20); report.ground = Date.now() - back; await sleep(700); const again = await picture('restarted'); report.steps.restarted.apart = apart(first, again); console.log('ground', report.ground, 'apart', report.steps.restarted.apart); await takeOff(); await picture('second-climb');
  if (!phone) { await pause(); await press('returnMenu'); await until("!range.input.running&&!document.getElementById('intro').classList.contains('hidden')", 'no menu'); await sleep(500); await picture('menu-again'); await press('start'); await take(); }

  // The other level, from the middle of a flight.
  const other = phone ? 'desktop' : 'phone'; await run(`range.setLevel('${other}')`).catch(() => {}); await sleep(1500);
  await until(`!!window.range&&location.search.includes('tier=${other}')&&!document.getElementById('start').disabled`, 'the other level did not load', 420); assert.equal(await run('range.view.mobile'), !phone); assert.deepEqual(asked, [], 'a chosen level asks nothing');
  await press('start'); await until('range.input.running', 'the other level does not start'); await sleep(1500); await picture('other-level');
} catch (error) { failed = error; report.failed = String(error.stack || error); await picture('failed').catch(() => {}); }
const errors = logs.filter((l) => /^(error|assert)/.test(l)); report.errors = errors; save();
console.log('console', JSON.stringify([...new Set(logs)].slice(0, 12))); console.log('missing', JSON.stringify(missing));
try { ws.close(); } catch { /* gone */ } spawn('taskkill', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore' }); await sleep(1500); server.close();
if (failed || errors.length || missing.length) { console.log('FAIL', failed ? failed.message : errors.concat(missing).join('\n')); process.exit(1); }
console.log('PASS the shell flies the new picture', report.tier, report.unjudged ? `(not judged: ${report.unjudged})` : ''); process.exit(0);
