// Everything a player reads or presses in the game page (rebuild/game/index.html), photographed over the bright runway, the open sky
// and the inside of a cloud, with the backdrop of every piece of text beside it for tools/contrast.py, and the page's own cost.
//   node tools/qa_panel.mjs --out DIR [--sizes 1920x1080,1440x810,844x390] [--places runway,sky,cloud] [--angle d3d11|swiftshader]
//   node tools/qa_panel.mjs --out DIR --time [--against rebuild/game/other.html]
//   node tools/qa_panel.mjs --out DIR --still     (the start screen's view alone, which the page shows while it loads)
//   python tools/contrast.py DIR --check      (afterwards, where there is Python)
// Browser job. A size under 1000 wide is the phone level with its touch layer. Fails on a console error, on text that runs over its
// box or off the screen, and on a control that does not do what it says. The pictures still have to be looked at.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const arg = (n, d) => { const i = process.argv.indexOf(n); return i > -1 ? process.argv[i + 1] : d; }, has = (n) => process.argv.includes(n);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), out = path.resolve(root, arg('--out', 'out/panel')); mkdirSync(out, { recursive: true });
const sizes = arg('--sizes', '1920x1080,1440x810,844x390').split(',').map((s) => s.split('x').map(Number)), places = arg('--places', 'runway,sky,cloud').split(','), angle = arg('--angle', 'd3d11');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.webp': 'image/webp', '.png': 'image/png', '.svg': 'image/svg+xml', '.jpg': 'image/jpeg', '.mp4': 'video/mp4', '.woff2': 'font/woff2' };
const missing = [], server = createServer((q, r) => {
  const p = path.join(root, decodeURIComponent(new URL(q.url, 'http://x').pathname));
  if (!p.startsWith(root) || !existsSync(p) || !path.extname(p)) { if (!q.url.includes('favicon.ico')) missing.push(q.url); r.writeHead(404); r.end(); return; }
  r.writeHead(200, { 'content-type': TYPES[path.extname(p)] || 'application/octet-stream', 'cache-control': 'no-store' }); r.end(readFileSync(p));
});
await new Promise((r) => server.listen(0, '127.0.0.1', r)); const home = `http://127.0.0.1:${server.address().port}/`;
const { chromePath } = await import(process.env.JFD_DESIGN_QA ? new URL('cdp.mjs', pathToFileURL(process.env.JFD_DESIGN_QA + '/')).href : new URL('../../../../design/tools/qa/cdp.mjs', import.meta.url).href);
const GL = angle === 'd3d11' ? ['--use-gl=angle', '--use-angle=d3d11'] : ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'];
let child, exited, address;
for (let go = 0; go < 4 && !address; go++) {
  const profile = mkdtempSync(path.join(tmpdir(), 'panel-')); exited = null;
  // A new profile makes Chrome try one logon with an empty password; ten of those lock the Windows account. This skips it.
  writeFileSync(path.join(profile, 'Local State'), JSON.stringify({ password_manager: { os_password_blank: false, os_password_last_changed: '90000000000000000' } }));
  child = spawn(chromePath(), ['--headless=new', '--hide-scrollbars', '--force-color-profile=srgb', '--remote-debugging-port=0', `--user-data-dir=${profile}`, '--window-size=1920,1080', '--no-first-run', '--no-default-browser-check', '--no-proxy-server',
    '--disable-background-networking', '--disable-sync', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows', '--ignore-gpu-blocklist', '--enable-webgl', '--mute-audio', '--autoplay-policy=no-user-gesture-required',
    ...(has('--time') ? ['--disable-frame-rate-limit', '--disable-gpu-vsync'] : []), ...GL, 'about:blank'], { stdio: 'ignore' });
  child.on('exit', (c) => { exited = c; });
  for (const stop = Date.now() + 90000; Date.now() < stop && !address && exited === null;) {
    try { const l = readFileSync(path.join(profile, 'DevToolsActivePort'), 'utf8').split('\n'); if (l[1]) address = `ws://127.0.0.1:${l[0].trim()}${l[1].trim()}`; } catch { /* not written yet */ }
    await sleep(100);
  }
}
if (!address) throw new Error('no browser');
const ws = new WebSocket(address); await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
let id = 0; const pending = new Map(), logs = [];
ws.onmessage = (ev) => {
  const m = JSON.parse(ev.data);
  if (m.id && pending.has(m.id)) { const { res, rej } = pending.get(m.id); pending.delete(m.id); m.error ? rej(new Error(m.error.message)) : res(m.result); return; }
  if (m.method === 'Runtime.consoleAPICalled') logs.push(m.params.type + ': ' + m.params.args.map((a) => a.value ?? a.description ?? '').join(' ').slice(0, 900));
  if (m.method === 'Runtime.exceptionThrown') logs.push('error: ' + (m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text).slice(0, 900));
  if (m.method === 'Log.entryAdded' && m.params.entry.level === 'error') logs.push('error: ' + m.params.entry.text + ' ' + (m.params.entry.url || ''));
  if (m.method === 'Page.javascriptDialogOpening') raw('Page.handleJavaScriptDialog', { accept: true }, m.sessionId).catch(() => {});
};
function raw(method, params = {}, sessionId) { return new Promise((res, rej) => { const n = ++id; pending.set(n, { res, rej }); ws.send(JSON.stringify({ id: n, method, params, sessionId })); }); }

// One page at one size, with the helpers a check needs.
async function open(width, height, { dsf = width < 1000 ? 2 : 1, file = 'rebuild/game/index.html', query = '', boot = true, before = null } = {}) {
  const phone = width < 1000, { targetId } = await raw('Target.createTarget', { url: 'about:blank' }), { sessionId } = await raw('Target.attachToTarget', { targetId, flatten: true });
  const send = (m, p) => raw(m, p, sessionId); for (const d of ['Page', 'Runtime', 'Log']) await send(`${d}.enable`);
  const shape = (w, h) => send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: dsf, mobile: phone, screenOrientation: phone ? { type: w > h ? 'landscapePrimary' : 'portraitPrimary', angle: w > h ? 90 : 0 } : undefined });
  await shape(width, height); if (phone) await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
  // A laptop's own tilt sensor is kept from the page. The page's own frames can be held still, so a picture and its blanked twin show the same moment.
  await send('Page.addScriptToEvaluateOnNewDocument', { source: `(()=>{window.felt=0;addEventListener('deviceorientation',(e)=>{felt++;e.stopImmediatePropagation()},true);const real=window.requestAnimationFrame.bind(window);let held=null,still=false;window.requestAnimationFrame=(f)=>still?(held=f,0):real(f);
    window.hold=(on)=>{if(on===still)return;still=on;if(!on&&held){const f=held;held=null;real(f)}};window.painted=()=>new Promise((r)=>real(()=>real(r)));})();${before || ''}` });
  const run = async (expression) => { const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text); return r.result.value; };
  const until = async (expression, what, seconds = 60) => { for (const stop = Date.now() + seconds * 1000; Date.now() < stop;) { if (await run(expression).catch(() => false)) return; await sleep(50); } assert.fail(`${width}x${height}: ${what}`); };
  const shot = async () => Buffer.from((await send('Page.captureScreenshot', { format: 'png' })).data, 'base64');
  const at = async (x, y) => { if (phone) { await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] }); await sleep(60); await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); } else for (const type of ['mouseMoved', 'mousePressed', 'mouseReleased']) await send('Input.dispatchMouseEvent', { type, x, y, button: type === 'mouseMoved' ? 'none' : 'left', clickCount: 1 }); };
  const box = (which) => run(`(()=>{const b=document.getElementById('${which}')?.getBoundingClientRect();return b&&b.width?{x:b.left,y:b.top,w:b.width,h:b.height}:null})()`);
  const press = async (which) => { const b = await box(which); assert(b, `no #${which} to press`); await at(b.x + b.w / 2, b.y + b.h / 2); };
  const page = { phone, width, height, send, run, until, shot, at, box, press, shape, close: () => raw('Target.closeTarget', { targetId }) };
  for (let k = 0, there = false; k < 5 && !there; k++) {
    await Promise.race([send('Page.navigate', { url: `${home}${file}?tier=${phone ? 'phone' : 'desktop'}&touch=${phone ? 1 : 0}${query}` }), sleep(40000)]);
    for (let i = 0; i < 40 && !there; i++) { there = await Promise.race([run("!!document.getElementById('start')").catch(() => false), sleep(5000).then(() => false)]); if (!there) await sleep(300); }
    if (!there && k === 4) assert.fail('the page did not open');
  }
  if (boot) await until("(()=>{const e=document.getElementById('error');if(!e.classList.contains('hidden')&&!window.range)window.stuck=e.textContent;return !!window.stuck})()||!!window.range&&!document.getElementById('start').disabled", 'the page did not load', 420), assert(boot === false || !await run('window.stuck'), 'the page failed to start');
  return page;
}

const report = { angle, cells: [], checks: {}, logs, missing }, save = () => writeFileSync(path.join(out, 'index.json'), JSON.stringify(report, null, 1));

// Every visible piece of text, then its ink taken away and its halo left, so the next picture is what the eye reads it against.
function probe() {
  // In a picture turned a quarter the words run down the page, so what is beside them in the picture is above and below them here.
  const side = Number(document.documentElement.dataset.turn || 0) % 180 !== 0;
  const boxes = [], help = document.getElementById('help').getBoundingClientRect(), under = (r) => r.right > help.left && r.left < help.right && r.bottom > help.top && r.top < help.bottom;
  for (const el of document.querySelectorAll('body *')) {
    if (['SCRIPT', 'STYLE', 'TITLE'].includes(el.tagName) || !el.checkVisibility({ opacityProperty: true, visibilityProperty: true }) || ![...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())) continue;
    const cs = getComputedStyle(el), svg = el instanceof SVGElement, rects = svg ? [el.getBoundingClientRect()] : [...el.childNodes].filter((n) => n.nodeType === 3 && n.textContent.trim()).flatMap((n) => { const range = document.createRange(); range.selectNodeContents(n); return [...range.getClientRects()]; }).filter((q) => q.width > 0);
    if (!rects.length) continue; const r = new DOMRect(Math.min(...rects.map((q) => q.left)), Math.min(...rects.map((q) => q.top))); r.width = Math.max(...rects.map((q) => q.right)) - r.x; r.height = Math.max(...rects.map((q) => q.bottom)) - r.y;
    if (r.width < 1 || r.height < 1 || r.right <= 0 || r.bottom <= 0 || r.left >= innerWidth || r.top >= innerHeight) continue;
    const scroller = el.closest('#help'), s = scroller?.getBoundingClientRect(); if (s && (r.bottom > s.bottom || r.top < s.top)) continue;
    let opacity = 1; for (let e = el; e && e.nodeType === 1; e = e.parentElement) opacity *= parseFloat(getComputedStyle(e).opacity);
    const parent = el.closest('button,#help,#error,#settings')?.getBoundingClientRect();
    boxes.push({ sheet: !!scroller || !document.querySelector('#help:not(.hidden)') || !under(r), id: el.id || (typeof el.className === 'string' && el.className) || el.getAttribute('class') || el.tagName.toLowerCase(), text: el.textContent.trim().replace(/\s+/g, ' ').slice(0, 60), x: r.left, y: r.top, w: r.width, h: r.height,
      color: svg ? cs.fill : cs.color, opacity, fontSize: parseFloat(cs.fontSize), fontWeight: cs.fontWeight, offscreen: r.right > innerWidth + .5 || r.left < -.5 || r.bottom > innerHeight + .5 || r.top < -.5, overflow: !!parent && (side ? r.bottom > parent.bottom + .5 || r.top < parent.top - .5 : r.right > parent.right + .5 || r.left < parent.left - .5) });
    el.setAttribute('data-ink', '1'); if (el.closest('.key')) el.setAttribute('data-lamp', '1');
  }
  for (const el of document.querySelectorAll('[data-ink]')) for (const p of ['color', '-webkit-text-fill-color', ...(el instanceof SVGElement ? ['fill'] : [])]) el.style.setProperty(p, 'transparent', 'important');
  // A cap's glow is its own lamp, not what it is read against.
  for (const el of document.querySelectorAll('[data-lamp]')) el.style.setProperty('text-shadow', 'none', 'important');
  // Text that prints over other text. A target's words under the help sheet are behind its glass.
  const over = []; for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) { const a = boxes[i], b = boxes[j], w = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x), h = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y); if (w > (side ? 3 : 2) && h > (side ? 2 : 3) && a.sheet === b.sheet && !a.text.includes(b.text) && !b.text.includes(a.text)) over.push(`${a.id} "${a.text}" / ${b.id} "${b.text}"`); }
  return { boxes, over };
}
const unprobe = () => { for (const el of document.querySelectorAll('[data-ink]')) { for (const p of ['color', '-webkit-text-fill-color', 'fill', 'text-shadow']) el.style.removeProperty(p); el.removeAttribute('data-ink'); el.removeAttribute('data-lamp'); } };
async function cell(page, name) {
  const full = `${page.width}x${page.height}-${name}`; await page.run('hold(true);painted()'); const frame = await page.shot(), found = await page.run(`(${probe})()`); await page.run('painted()'); const bare = await page.shot(); await page.run(`(${unprobe})();painted()`);
  writeFileSync(path.join(out, full + '.png'), frame); writeFileSync(path.join(out, full + '-backdrop.png'), bare);
  const dsf = await page.run('devicePixelRatio'), boxes = found.boxes.map((b) => ({ ...b, x: b.x * dsf, y: b.y * dsf, w: b.w * dsf, h: b.h * dsf })); writeFileSync(path.join(out, full + '.json'), JSON.stringify({ name: full, boxes }, null, 1));
  const bad = [...found.boxes.filter((b) => b.overflow || b.offscreen).map((b) => `${b.id} "${b.text}" ${b.offscreen ? 'off the screen' : 'over its box'}`), ...found.over.map((o) => 'overprint ' + o)]; report.cells.push({ name: full, boxes: boxes.length, bad }); save(); console.log(full, boxes.length, bad.join(' | '));
}

// Where the aircraft is put, then flown for a moment so that the camera, the marks and the instruments are real.
const PLACES = { runway: { at: [11.3, null, -760], pitch: 0, heading: 0, speed: 48 }, sky: { at: [-300, 420, -1500], pitch: 7, heading: -14, speed: 210 }, cloud: { at: [130, 880, 9500], pitch: 5, heading: -1, speed: 200 } };
async function put(page, name) {
  const p = PLACES[name];
  await page.run(`(()=>{const r=range,f=r.flight,D=Math.PI/180;hold(false);r.input.virtualLock=true;r.reset();r.input.setPaused(false);const p=${JSON.stringify(p)},h=p.heading*D,ground=p.at[1]===null;
    f.position.set(p.at[0],ground?f.position.y:p.at[1],p.at[2]);if(!ground){f.attitude.setFromEuler(new r.camera.rotation.constructor(p.pitch*D,-h,0,'YXZ'));f.onGround=f.grounded=false;f.airborneTime=30;f.gear=false;f.gearPosition=0}
    const s=p.pitch*D;f.velocity.set(Math.sin(h)*Math.cos(s),Math.sin(s),-Math.cos(h)*Math.cos(s)).multiplyScalar(p.speed);f.setThrottle(ground?.6:1);f.spool=f.throttle;if(r.touch){r.touch.throttle=f.throttle;r.touch.renderThrottle()}
    r.input.worldAim=f.velocity.clone().normalize();r.input.pendingMouse.set(0,0);return true})()`);
  await page.until('range.view.picture.land.settled&&range.view.picture.paving.settled', 'the ground did not arrive', 60).catch((e) => console.log(e.message)); await sleep(name === 'runway' ? 900 : 1600); await page.run('hold(true);painted()');
  const where = await page.run(`({y:range.flight.position.y,z:range.flight.position.z,v:range.flight.velocity.length(),crashed:range.flight.crashed,cloud:range.view.picture.clouds.thickness(range.camera.position),marks:[...document.querySelectorAll('.target-mark[visibility=visible]')].map(g=>g.textContent),hint:document.getElementById('hint').textContent})`); report.checks[`${page.width}-${name}`] = where; console.log('  at', JSON.stringify(where)); assert(!where.crashed, name);
}
// The page's writing for a state of the weapons, over the picture that stands.
const write = (page, change) => page.run(`(()=>{const r=range,f=r.flight,e=r.engagement,x=r.effects;${change};const o=r.touch?.active?(()=>{const h=r.touch.hint(f,x,false,r.instructor,false);return{paused:false,touch:true,hint:h.text,hintVoice:h.voice}})():{paused:false,onEnd(){}};
  r.hud.update(f,r.camera,r.input,r.instructor,x,o);r.hud.updateMarkers(f,r.camera,r.input,x,false);r.hud.updateEngagement(f,r.camera,r.input,e,false,null,null);r.hud.updateKillConfirmation(0,x);if(r.touch?.active)r.touch.render(f,x,e);return painted()})()`);
const NEAREST = "const t=e.airTargets.filter(t=>!t.destroyed).map(t=>[t,t.position.clone().project(r.camera)]).filter(([,p])=>p.z<1&&Math.abs(p.x)<.8&&Math.abs(p.y)<.7).map(([t])=>t)[0]||e.airTargets[0]";

async function screens(width, height) {
  // While it loads: the gauge part way, with nothing arriving behind it.
  const early = await open(width, height, { boot: false, before: "window.fetch=()=>new Promise(()=>{});" }); await sleep(2500); await early.run("RANGE_GAUGE(.46)"); await cell(early, 'loading');
  await early.run("RANGE_FAILURE('TypeError: Failed to fetch dynamically imported module')"); await cell(early, 'failure'); await early.run("RANGE_FAILURE('No WebGL 2','This browser cannot run RANGE. Turn on hardware acceleration in its settings, or try another browser.',false);document.querySelector('#error details').open=true"); await cell(early, 'failure-webgl'); await early.close();

  const page = await open(width, height); await sleep(1200); await cell(page, 'start'); const { phone } = page;
  await page.run('hold(false)'); await page.press('start'); await page.until('range.input.running', 'ENTER does not start');
  const hull = await page.run(`(()=>{const r=range.hud.aircraftRect(range.aircraft,range.camera);return r&&{...r,points:range.hud.hull.length}})()`); report.checks[`${width}-jet`] = hull; console.log('  jet', JSON.stringify(hull)); assert(hull && hull.points === 26 && hull.x1 - hull.x0 > width * .05, 'the aircraft has no outline for the labels to keep clear of');
  for (const place of places) {
    await put(page, place); await cell(page, `${place}-flying`);
    await write(page, `${NEAREST};e.selected=t;Object.assign(e.seeker,{enabled:true,warm:1,locked:true,target:t,status:'LOCKED. PRESS 5 TO FIRE.'});e.seeker.direction.copy(t.position).sub(f.position).normalize();e.laser.active=true;e.laser.point.copy(x.targets[0].position);e.message('LASER ON · KEEP THE TARGET IN SIGHT');x.killEvents.push({kind:'air'})`); await cell(page, `${place}-locked`);
    await write(page, `r.hud.killTime=0;r.hud.killQueue=[];e.noticeTime=0;e.seeker.locked=false;e.seeker.status='WEAK HEAT SIGNAL. GET CLOSER OR FLY BEHIND THE TARGET.';f.rounds=0;f.bombs=0;e.remaining=0;e.reloadTime=5;x.reload={rounds:5,bombs:13};f.stall=true;f.onGround=false;const h=document.getElementById('hint');h.style.animation='none';h.style.opacity=.72`); await cell(page, `${place}-stall`);
    await page.run("document.getElementById('hint').removeAttribute('style');range.flight.stall=false");
    if (!phone) { await page.run('range.hud.toggleHelp(true)'); await cell(page, `${place}-help`); await page.run('range.hud.toggleHelp(false)'); }
    await put(page, place); await page.run('hold(false);range.setPaused(true)'); await sleep(400); await cell(page, `${place}-paused`);
    if (place === places[0]) await controls(page);
    for (const [end, set] of [['lost', "f.crashed=true;f.crashReason='impact'"], ['landed', 'f.landed=f.onGround=true;f.velocity.set(0,0,0)']]) { await put(page, place); await page.run('range.hud.reset()'); await write(page, set); await cell(page, `${place}-${end}`); }
    if (place !== 'sky') continue;
    await page.run("range.hud.setStatus('GRAPHICS RESET<small>Restoring the view.</small>')"); await cell(page, 'reset'); await page.run(`range.hud.setStatus('GRAPHICS LOST<small>The browser did not restore the view.</small><button type="button" class="key" id="reloadView">RELOAD</button>')`); await cell(page, 'gone'); await page.run("range.hud.setStatus('')");
  }
  // A phone's page turned upright: the picture draws itself sideways in it and stays as wide as it was.
  if (phone) {
    await page.shape(height, width); await sleep(700); const stands = await page.run('({turn:document.documentElement.dataset.turn,aspect:range.camera.aspect,picture:[document.body.offsetWidth,document.body.offsetHeight]})'); console.log('  upright', JSON.stringify(stands));
    assert(stands.turn === '90' && stands.aspect > 1 && stands.picture.join() === `${width},${height}`, 'the picture does not turn within an upright page'); await cell(page, 'upright'); await page.shape(width, height); await sleep(700);
    assert.equal(await page.run('document.documentElement.dataset.turn'), '0', 'and does not turn back with the page');
  }
  await page.close();
}

// The controls themselves: what each one says it does, done with real presses.
async function controls(page) {
  const { phone } = page, state = "document.getElementById('status').textContent"; await page.run('hold(false)'); if (!phone) await page.run('range.input.virtualLock=false');
  report.checks[`${page.width}-buttons`] = await page.run(`[...document.querySelectorAll('#status button')].map(b=>b.textContent)`); console.log('  buttons', JSON.stringify(report.checks[`${page.width}-buttons`]));
  // The context runs, and mute takes the sound down and gives it back.
  const mute = phone ? 'soundTouch' : 'sound', sound = await page.run('({state:range.engagement.audio?.context?.state,gain:range.engagement.audio?.master?.gain.value})'); report.checks[`${page.width}-sound`] = sound;
  await page.press(mute); assert.equal(await page.run(`document.getElementById('${mute}').textContent`), 'UNMUTE'); await page.press(mute); assert.equal(await page.run(`document.getElementById('${mute}').textContent`), 'MUTE');
  if (await page.box('sensitivity')) {
    const b = await page.box('sensitivity'), was = await page.run('range.input.sensitivity'); await page.at(b.x + b.w * .85, b.y + b.h / 2); const now = await page.run('range.input.sensitivity'); assert(now > was, `the slider moves the sensitivity: ${was} ${now}`); assert(await page.run('range.paused'), 'and leaves the game paused');
    await cell(page, 'paused-moved'); await page.run('hold(false)'); await page.at(b.x + b.w / 3, b.y + b.h / 2); report.checks[`${page.width}-sensitivity`] = { was, now, after: await page.run('range.input.sensitivity') };
  }
  if (phone) { await page.at(page.width / 2, page.height * .22); await page.until(`!range.paused&&${state}===''`, 'a tap does not resume'); }
  else { await page.press('resume'); await page.until('!range.paused&&!!document.pointerLockElement', 'RESUME does not take the controls'); await page.run('document.exitPointerLock()'); await page.until('range.paused', 'giving up the pointer does not pause'); }
  if (phone) { // A tilt to the right banks to the right, and the caps answer a finger.
    // Each way is given the same time by the game's own clock, and judged by how far the wings went from where they began.
    report.checks.tilt = {}; for (const [way, beta] of [['right', 20], ['left', -20]]) {
      await put(page, 'sky'); const look = '({azimuth:range.touch.azimuth,wing:range.flight.basis().right.y,time:range.engagement.elapsed,sensor:felt})', was = await page.run(look); await page.run(`hold(false);range.touch.recentre();range.touch.simulate(0,-50);range.touch.simulate(${beta},-50)`);
      await page.until(`range.engagement.elapsed>=${was.time}+.9`, `nine tenths of a second of the game did not pass in 20 with a tilt to the ${way}`, 20); const now = await page.run(look), sign = beta > 0 ? 1 : -1, banked = sign * (was.wing - now.wing); report.checks.tilt[way] = { was, now, banked }; console.log('  tilt', way, JSON.stringify(report.checks.tilt[way]));
      assert(sign * now.azimuth > .1 && banked > .1, `a tilt to the ${way} does not bank the aircraft that way`);
    }
    await page.run('range.touch.sensors=false;range.touch.sample=null'); const shots = await page.run('range.flight.rounds'), g = await page.box('gunButton'); await page.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: g.x + 30, y: g.y + 30 }] }); await sleep(500); await cell(page, 'firing'); await page.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); assert(await page.run('range.flight.rounds') < shots, 'the gun cap does not fire'); await page.run('hold(false)');
    await page.press('pauseTouch'); await page.until('range.paused', 'PAUSE does not pause');
  }
  await page.press('returnMenu'); await page.until("!range.input.running&&!document.getElementById('intro').classList.contains('hidden')", 'the second button does not lead to the start screen'); await sleep(300);
  if (page.phone === false) await page.run('range.input.virtualLock=false'); await page.press('start'); await page.until('range.input.running', 'ENTER does not start again');
}

// What the page over the picture costs: the same flight with all of it shown and with none of it, by turns, and the script alone.
async function times(width, height, file, name) {
  const page = await open(width, height, { file, query: page_query }); const row = { file, size: [width, height] };
  row.gpu = await page.run("(()=>{const g=range.renderer.getContext(),e=g.getExtension('WEBGL_debug_renderer_info');return e?g.getParameter(e.UNMASKED_RENDERER_WEBGL):''})()"); await page.press('start'); await page.until('range.input.running', 'no start');
  for (const place of places) {
    await put(page, place); await page.run('hold(false)');
    // Held on its place, so that every turn draws the same picture.
    row[place] = await page.run(`(async()=>{const r=range,f=r.flight,at=f.position.clone(),turn=f.attitude.clone(),fast=f.velocity.clone(),keep=()=>{f.position.copy(at);f.attitude.copy(turn);f.velocity.copy(fast);f.crashed=false;r.input.worldAim=fast.clone().normalize()};
      const parts=['hud','buttons','touch'].map(i=>document.getElementById(i)),show=(on)=>parts.forEach(p=>p.style.display=on?'':'none');const got={on:[],off:[]},script=[];
      const names=['update','updateMarkers','updateEngagement','updateKillConfirmation'],real={};let spent=0;for(const n of names){real[n]=r.hud[n];r.hud[n]=function(...a){const t=performance.now(),v=real[n].apply(this,a);spent+=performance.now()-t;return v}}
      if(r.touch){real.render=r.touch.render;r.touch.render=function(...a){const t=performance.now(),v=real.render.apply(this,a);spent+=performance.now()-t;return v}}
      for(let k=0;k<16;k++){const on=k%4===0||k%4===3;show(on);let last=0,n=0;await new Promise(done=>{const step=(t)=>{keep();const now=performance.now();if(n>20)got[on?'on':'off'].push(now-last);if(on&&n>20)script.push(spent);spent=0;last=now;if(++n<170)requestAnimationFrame(step);else done()};requestAnimationFrame(step)})}
      show(true);for(const n of names)delete r.hud[n];if(r.touch)delete r.touch.render;const say=(a)=>{a.sort((x,y)=>x-y);const q=(p)=>+a[Math.floor(a.length*p)].toFixed(3);return{mean:+(a.reduce((x,y)=>x+y,0)/a.length).toFixed(3),median:q(.5),p95:q(.95),n:a.length}};return{on:say(got.on),off:say(got.off),script:say(script)}})()`);
    console.log(name, `${width}x${height}`, place, JSON.stringify(row[place])); report.checks[`time-${name}-${width}-${place}`] = row[place]; save();
  }
  report.checks[`gpu-${name}-${width}`] = row.gpu; console.log(row.gpu); await page.close();
}
const page_query = '&pace=off&size=1.5';

// The detail switch, by a real click each way: the page comes back at the other level with the switch on it. The mouse then asks for more at a higher sensitivity.
async function detail(width, height) {
  const page = await open(width, height), look = "({mobile:range.view.mobile,paced:!!range.view.paced,low:document.getElementById('detailLow').getAttribute('aria-checked'),high:document.getElementById('detailHigh').getAttribute('aria-checked'),knob:document.querySelector('#detailSwitch .switchKnob').getBoundingClientRect().left})";
  const seen = [await page.run(look)];
  for (const [id, mobile] of [['detailLow', true], ['detailHigh', false]]) {
    await page.press(id); await page.until(`!!window.range&&document.body.classList.contains('ready')&&range.view.mobile===${mobile}`, `${id} does not change the level`, 120); await sleep(1500);
    seen.push(await page.run(look)); await cell(page, `start-after-${id}`); await page.run('hold(false)');
  }
  assert.deepEqual(seen.map((s) => [s.mobile, s.low, s.high]), [[false, 'false', 'true'], [true, 'true', 'false'], [false, 'false', 'true']]); assert(seen[1].knob > seen[0].knob + 10 && Math.abs(seen[2].knob - seen[0].knob) < 1, 'the knob stands at the level in use');
  await page.press('start'); await page.until('range.input.running', 'ENTER does not start'); await sleep(300); if (!await page.run('!!document.pointerLockElement')) await page.at(width / 2, height * .8); await page.until('!!document.pointerLockElement', 'a click does not take the pointer');
  const moved = await page.run("[.5,1,2].map(s=>{const i=range.input;i.sensitivity=s;i.freeLook=i.returningLook=false;i.pendingMouse.x=0;document.dispatchEvent(new MouseEvent('mousemove',{movementX:40}));return i.pendingMouse.x})");
  assert(moved[0] > 0 && Math.abs(moved[2] / moved[0] - 4) < .01, `the mouse follows the sensitivity: ${moved}`); report.checks.detail = { seen, moved }; console.log('  detail', JSON.stringify(report.checks.detail)); await page.close();
}

let failed = null;
try {
  if (has('--still')) { const page = await open(2520, 1080); await sleep(2500); await page.run("for(const i of ['intro','veil'])document.getElementById(i).style.display='none';hold(true);painted()"); writeFileSync(path.join(out, 'still.png'), await page.shot()); await page.close(); }
  else if (has('--time')) for (const [w, h] of sizes) { const other = arg('--against'); for (const [f, n] of [['rebuild/game/index.html', 'this'], ...(other ? [[other, 'against'], [other, 'against-2'], ['rebuild/game/index.html', 'this-2']] : [])]) await times(w, h, f, n); }
  else if (has('--detail')) await detail(1440, 810);
  else { for (const [w, h] of sizes) await screens(w, h); await detail(1440, 810); }
} catch (error) { failed = error; report.failed = String(error.stack || error); console.log(report.failed); }
const errors = logs.filter((l) => /^(error|assert)/.test(l)), bad = report.cells.filter((c) => c.bad.length); save();
console.log('console', JSON.stringify([...new Set(errors)].slice(0, 8)), 'missing', JSON.stringify(missing));
try { ws.close(); } catch { /* gone */ } spawn('taskkill', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore' }); await sleep(1500); server.close();
if (failed || errors.length || missing.length || bad.length) { console.log('FAIL', failed ? failed.message : [...errors, ...missing, ...bad.map((c) => `${c.name}: ${c.bad.join(' | ')}`)].join('\n')); process.exit(1); }
console.log('PASS the page over the picture', report.cells.length); process.exit(0);
