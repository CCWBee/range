// QA for the shell, the controls and the render loop (audit batch 3, R04 R08 R09 R29 R30 R31 R37):
//   - the controls sheet clears the systems readout at 1440x810 and 1280x720;
//   - a paused frame with a still camera skips both shadow passes (renderer.info draw calls), and a
//     stepping frame does not;
//   - with no WebGL 2 the page says so with no RELOAD button;
//   - the M key and the SOUND buttons share one state, and a running sortie asks before leaving;
//   - a fixed frame is pixel-identical with the light gate on and off (?lightgate=0);
//   - a slow live loop drops the desktop's MSAA from four to two samples before it touches the pixel
//     ratio, without blanking the frame;
//   - with --perf, frame times for the light gate, for four against two samples and for a paused
//     tick against a stepping one (a real GPU only: pass --angle d3d11; under SwiftShader the
//     milliseconds mean nothing).
// Pages run with requestAnimationFrame and Math.random pinned, so the boot leaves elapsed at zero
// and every frame is driven by hand (range.tick, range.renderOnce).
// Run: node tools/qa_shell.mjs [--tag name] [--check] [--perf] [--angle swiftshader|d3d11]
// Writes out/shell/<tag>.json and PNGs beside it. Without --check it only measures (the base run).
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const arg = (name, fallback) => { const i = process.argv.indexOf(name); return i > -1 ? process.argv[i + 1] : fallback; };
const flag = (name) => process.argv.includes(name);
const tag = arg('--tag', 'run'), angle = arg('--angle', 'swiftshader'), check = flag('--check'), perf = flag('--perf');
const out = new URL('../out/shell/', import.meta.url); mkdirSync(out, { recursive: true });
const dist = (file) => new URL(`../dist/${file}`, import.meta.url).href;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const cdpDir = process.env.JFD_DESIGN_QA
  ? pathToFileURL(path.resolve(process.env.JFD_DESIGN_QA)).href + '/'
  : new URL('../../design/tools/qa/', import.meta.url).href;
const { chromePath } = await import(cdpDir + 'cdp.mjs');

// A small launcher of our own, because the shared one fixes SwiftShader and a frame-time number
// needs the machine's GPU.
const GL = angle === 'd3d11'
  ? ['--use-gl=angle', '--use-angle=d3d11', '--ignore-gpu-blocklist', '--enable-webgl', '--enable-gpu-rasterization']
  : ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-webgl'];
const profile = mkdtempSync(path.join(tmpdir(), 'range-shell-'));
const child = spawn(chromePath(), ['--headless=new', '--hide-scrollbars', '--force-color-profile=srgb', '--remote-debugging-port=0',
  `--user-data-dir=${profile}`, '--window-size=1500,900', '--disk-cache-size=1', '--no-first-run', '--no-default-browser-check',
  '--disable-background-networking', '--disable-sync', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows',
  ...GL, 'about:blank'], { stdio: 'ignore' });
let exited = null; child.on('exit', (c) => { exited = c; });
let wsUrl;
for (const stop = Date.now() + 90000; Date.now() < stop && !wsUrl;) {
  if (exited !== null) throw new Error(`chrome exited with ${exited}`);
  const file = path.join(profile, 'DevToolsActivePort');
  // Chrome may still hold the file open as it writes it (EBUSY on Miner1): read it again next turn.
  let lines = null;
  if (existsSync(file)) { try { lines = readFileSync(file, 'utf8').split('\n'); } catch (error) { if (error.code !== 'EBUSY' && error.code !== 'EPERM') throw error; } }
  if (lines && lines[0] && lines[1]) wsUrl = `ws://127.0.0.1:${lines[0].trim()}${lines[1].trim()}`;
  await sleep(100);
}
if (!wsUrl) throw new Error('chrome did not open a debugging port');
const ws = new WebSocket(wsUrl);
await new Promise((res, rej) => { ws.onopen = res; ws.onerror = () => rej(new Error('could not attach')); });
let nextId = 0; const pending = new Map(), listeners = [];
ws.onmessage = (ev) => {
  const msg = JSON.parse(ev.data);
  if (msg.id && pending.has(msg.id)) { const { res, rej } = pending.get(msg.id); pending.delete(msg.id); msg.error ? rej(new Error(msg.error.message)) : res(msg.result); }
  else if (msg.method) for (const l of [...listeners]) l(msg);
};
const send = (method, params = {}, sessionId) => new Promise((res, rej) => { const id = ++nextId; pending.set(id, { res, rej }); ws.send(JSON.stringify({ id, method, params, sessionId })); });
const waitFor = (method, sessionId, ms = 120000) => new Promise((res, rej) => {
  const timer = setTimeout(() => { drop(); rej(new Error('timeout waiting for ' + method)); }, ms);
  const drop = () => { const i = listeners.indexOf(l); if (i > -1) listeners.splice(i, 1); };
  const l = (m) => { if (m.method === method && (!sessionId || m.sessionId === sessionId)) { clearTimeout(timer); drop(); res(m.params); } };
  listeners.push(l);
});

// requestAnimationFrame goes nowhere (the loop is driven by hand; the boot's own waits fall back to
// their timers) and Math.random is a fixed sequence, so two loads of one build agree frame for frame.
const PIN = '(()=>{window.requestAnimationFrame=()=>0;let s=12345;Math.random=()=>{s=(s*1664525+1013904223)>>>0;return s/4294967296;};})();';
async function open(file, { width, height, dsf = 1, mobile = false, init = '' }) {
  const { browserContextId } = await send('Target.createBrowserContext');
  const { targetId } = await send('Target.createTarget', { url: 'about:blank', browserContextId });
  const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
  await send('Page.enable', {}, sessionId); await send('Runtime.enable', {}, sessionId);
  await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: dsf, mobile }, sessionId);
  if (mobile) await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 }, sessionId);
  await send('Page.addScriptToEvaluateOnNewDocument', { source: PIN + init }, sessionId);
  const logs = [];
  listeners.push((m) => {
    if (m.sessionId !== sessionId) return;
    if (m.method === 'Runtime.consoleAPICalled') logs.push(m.params.type + ': ' + m.params.args.map((a) => a.value ?? a.description ?? '').join(' '));
    if (m.method === 'Runtime.exceptionThrown') logs.push('EXC: ' + (m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text));
  });
  const page = {
    logs,
    async eval(expression) {
      const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }, sessionId);
      if (r.exceptionDetails) throw new Error('eval: ' + (r.exceptionDetails.exception?.description ?? r.exceptionDetails.text));
      return r.result.value;
    },
    // A real touch, so the browser makes the click a finger would: not an element's .click().
    async tap(x, y) {
      await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] }, sessionId);
      await sleep(60);
      await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }, sessionId);
      await sleep(150);
    },
    async resize(w, h) { await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: dsf, mobile }, sessionId); await sleep(300); },
    async shot(name) { const { data } = await send('Page.captureScreenshot', { format: 'png' }, sessionId); writeFileSync(new URL(`${tag}-${name}.png`, out), Buffer.from(data, 'base64')); },
    async close() { await send('Target.closeTarget', { targetId }); await send('Target.disposeBrowserContext', { browserContextId }); },
  };
  const load = waitFor('Page.loadEventFired', sessionId);
  await send('Page.navigate', { url: dist(file) }, sessionId);
  await load;
  return page;
}
// The boot's waits run on their 100 ms fallbacks with rAF pinned, so allow it time.
async function ready(page) {
  for (let i = 0; i < 1200; i++) {
    if (await page.eval('!!window.range && !document.getElementById("start").disabled')) return true;
    if (await page.eval('!window.range && !!document.querySelector("#error:not(.hidden)")')) return false;
    await sleep(250);
  }
  return false;
}
// A section that throws is a failed check, not the end of the run: the base build lacks parts of what
// the later sections look for, and its numbers are wanted all the same.
async function section(name, fn) { try { await fn(); } catch (error) { ok(name, false, String(error.message ?? error).slice(0, 300)); } }
const errorsOf = (page) => page.logs.filter((l) => l.startsWith('EXC') || l.startsWith('error'));
const report = { tag, angle, checks: [], notes: {} };
const ok = (name, pass, detail) => { report.checks.push({ name, pass: !!pass, detail }); console.log(pass ? 'PASS' : 'FAIL', name, JSON.stringify(detail ?? '')); };

// A frame read straight after it is drawn, in the same task. Returns a hash and the mean luminance.
const READ = `window.__frame=(dt)=>{const r=range;r.renderOnce(dt);const gl=r.renderer.getContext();
  const w=gl.drawingBufferWidth,h=gl.drawingBufferHeight,px=new Uint8Array(w*h*4);
  gl.bindFramebuffer(gl.FRAMEBUFFER,null);gl.readPixels(0,0,w,h,gl.RGBA,gl.UNSIGNED_BYTE,px);
  let hash=2166136261,sum=0,black=0;for(let i=0;i<px.length;i++){hash=Math.imul(hash^px[i],16777619)>>>0;}
  for(let i=0;i<px.length;i+=4){const s=px[i]+px[i+1]+px[i+2];sum+=s;if(s<9)black++;}
  return {hash,w,h,luma:+(sum/(3*w*h)).toFixed(2),black:+(black/(w*h)).toFixed(5)};}`;
// Times f() over n runs after 20 warm-ups, finishing the GL work each time.
const RUN = `window.__run=(f,n)=>{const gl=range.renderer.getContext();const ts=[];for(let i=0;i<n+20;i++){const t0=performance.now();f();gl.finish();if(i>=20)ts.push(performance.now()-t0);}
  ts.sort((a,b)=>a-b);return {p50:+ts[ts.length>>1].toFixed(3),mean:+(ts.reduce((a,b)=>a+b,0)/ts.length).toFixed(3),p95:+ts[Math.floor(ts.length*.95)].toFixed(3)};};`;

try {
  // ---- the desktop bundle -----------------------------------------------------------------
  let page = await open('index.html', { width: 1440, height: 810 });
  if (!await ready(page)) throw new Error('the desktop page did not start: ' + page.logs.join(' | '));
  await page.eval(READ); await page.eval(RUN);
  report.notes.glRenderer = await page.eval(`(()=>{const gl=range.renderer.getContext(),e=gl.getExtension('WEBGL_debug_renderer_info');return e?gl.getParameter(e.UNMASKED_RENDERER_WEBGL):'unknown';})()`);
  console.log('GL', report.notes.glRenderer);

  // A fixed frame: the cloud pose, no time passing, nothing random.
  await page.eval('range.stage("cloud")');
  report.frame = await page.eval('__frame(0)');
  ok('the fixed frame is not black', report.frame.black < 0.02 && report.frame.luma > 5, report.frame);

  // R08: draw calls of a paused frame with a still camera, and of a stepping frame.
  await page.eval('window.__t=performance.now();range.tick(window.__t+=17);range.tick(window.__t+=17);range.tick(window.__t+=17);');
  report.paused = await page.eval(`(()=>{range.tick(window.__t+=17);const i=range.renderer.info.render;return {calls:i.calls,triangles:i.triangles};})()`);
  report.stepping = await page.eval(`(()=>{range.renderOnce(1/60);const i=range.renderer.info.render;return {calls:i.calls,triangles:i.triangles};})()`);
  console.log('paused', JSON.stringify(report.paused), 'stepping', JSON.stringify(report.stepping));
  ok('a paused frame draws fewer calls than a stepping one (the shadow passes are skipped)', report.paused.calls < report.stepping.calls, { paused: report.paused.calls, stepping: report.stepping.calls });
  // A paused frame whose camera moves updates the shadows again.
  // The chase camera rewrites its own position every frame, so the move goes through the map camera
  // (the backquote key), which frame() obeys: devCamera on, devPosition moved 40 m along x.
  await page.eval('range.input.devCamera=true;range.input.devPosition=range.camera.position.clone();range.input.devPosition.x+=40;');
  report.cameraMoved = await page.eval(`(()=>{range.tick(window.__t+=17);const calls=range.renderer.info.render.calls;range.input.devCamera=false;range.tick(window.__t+=17);return calls;})()`);
  ok('a moving camera brings the shadow passes back while paused', report.cameraMoved > report.paused.calls, { calls: report.cameraMoved, paused: report.paused.calls });

  // R31, R37, R30 on the real page.
  await page.eval('range.hud.toggleHelp(true)');
  await sleep(300);
  const geometry = `(()=>{const r=(id)=>{const b=document.getElementById(id).getBoundingClientRect();return {top:Math.round(b.top),bottom:Math.round(b.bottom),left:Math.round(b.left),height:Math.round(b.height)};};return {help:r('help'),systems:r('systems'),vh:innerHeight};})()`;
  report.help = {};
  for (const [w, h] of [[1440, 810], [1280, 720]]) {
    await page.resize(w, h);
    const g = await page.eval(geometry);
    report.help[`${w}x${h}`] = g;
    ok(`the controls sheet ends above the systems readout at ${w}x${h}`, g.help.bottom < g.systems.top, g);
    await page.shot(`help-${w}x${h}`);
  }
  await page.resize(1440, 810);
  await page.eval('range.hud.toggleHelp(false)');

  const read = `(()=>{const g=(id)=>{const e=document.getElementById(id);return e?{text:e.textContent,pressed:e.getAttribute('aria-pressed')}:null;};return {sound:g('sound'),touch:g('soundTouch')};})()`;
  const press = `window.dispatchEvent(new KeyboardEvent('keydown',{code:'KeyM'}));`;
  report.soundKey = { before: await page.eval(read) };
  await page.eval(press); report.soundKey.muted = await page.eval(read);
  await page.eval(press); report.soundKey.again = await page.eval(read);
  const s = report.soundKey;
  ok('the M key toggles the sound state and aria-pressed on both buttons',
    s.before.sound.pressed === 'true' && s.muted.sound.pressed === 'false' && s.muted.touch?.pressed === 'false' && s.muted.sound.text === 'SOUND OFF'
    && s.again.sound.pressed === 'true' && s.again.sound.text === 'SOUND ON', s);
  report.leave = await page.eval(`(()=>{const e=new Event('beforeunload',{cancelable:true});window.dispatchEvent(e);return {prevented:e.defaultPrevented,running:range.input.running};})()`);
  ok('a running sortie asks before the page is left', report.leave.running && report.leave.prevented, report.leave);

  // R09: a slow live loop on the desktop, driven by hand at a small size so SwiftShader keeps up.
  await page.resize(640, 360);
  await page.eval(`(()=>{const r=range;r.input.virtualLock=true;r.setPaused(false);window.__samples=[r.post.samples];window.__ratio=[r.renderer.getPixelRatio()];window.__t=performance.now();
    window.__order={afterDraw:0,sizes:0};let drawn=false;const R=r.renderer,P=r.post;const setSize=R.setSize.bind(R),render=P.render.bind(P);
    R.setSize=(...a)=>{__order.sizes++;if(drawn)__order.afterDraw++;return setSize(...a);};P.render=(...a)=>{const x=render(...a);drawn=true;return x;};
    window.__drive=(n)=>{for(let i=0;i<n;i++){drawn=false;window.__t+=100;r.tick(window.__t);if(r.post.samples!==__samples[__samples.length-1]){__samples.push(r.post.samples);__ratio.push(r.renderer.getPixelRatio());}}};})()`);
  for (let i = 0; i < 12; i++) await page.eval('__drive(10)');
  report.adapt = await page.eval(`({stepping:range.input.running&&range.input.locked&&!range.paused,samples:__samples,ratios:__ratio,endSamples:range.post.samples,endRatio:range.renderer.getPixelRatio(),afterDraw:__order.afterDraw,metrics:range.metrics().msaa})`);
  const f = await page.eval('__frame(0.001)');
  ok('a slow loop gives up MSAA (4 to 2) at an unchanged ratio before any resolution',
    report.adapt.stepping && report.adapt.samples[0] === 4 && report.adapt.samples[1] === 2 && report.adapt.ratios[1] === report.adapt.ratios[0], report.adapt);
  ok('the frame is not blank after the sample change, and nothing resized after a draw', f.black < 0.02 && f.luma > 5 && report.adapt.afterDraw === 0, { frame: f, afterDraw: report.adapt.afterDraw });
  ok('metrics() reports the sample count', report.adapt.metrics === report.adapt.endSamples, { metrics: report.adapt.metrics });
  ok('no console errors on the desktop page', errorsOf(page).length === 0, errorsOf(page).slice(0, 3));

  if (perf) await section('the frame-time runs', async () => {
    // Paused ticks against stepping frames, then MSAA four against two on this page, alternating.
    await page.resize(1440, 810);
    await page.eval('range.input.virtualLock=false;range.stress(false);range.stage("cloud");');
    report.perf = {};
    for (const round of [1, 2]) {
      report.perf[`paused${round}`] = await page.eval('__run(()=>range.tick(window.__t+=17),200)');
      report.perf[`stepping${round}`] = await page.eval('__run(()=>range.renderOnce(1/60),200)');
    }
    if (await page.eval('typeof range.post.setSamples === "function"')) for (const [name, samples] of [['samples4a', 4], ['samples2a', 2], ['samples4b', 4], ['samples2b', 2]]) {
      await page.eval(`range.post.setSamples(${samples});range.renderOnce(0);`);
      report.perf[name] = await page.eval('__run(()=>range.renderOnce(1/60),200)');
    }
    console.log('perf', JSON.stringify(report.perf));
  });
  await page.close();

  // ---- the light gate against none: one build, two loads --------------------------------------
  await section('the light gate comparison', async () => {
    const loads = {};
    const variants = [['gateOn', 'index.html'], ['gateOff', 'index.html?lightgate=0']];
    if (perf) variants.push(['gateOn2', 'index.html'], ['gateOff2', 'index.html?lightgate=0']);
    for (const [name, file] of variants) {
      const p = await open(file, { width: 1440, height: 810 });
      if (!await ready(p)) { loads[name] = { error: p.logs.join(' | ') }; await p.close(); continue; }
      await p.eval(READ); await p.eval(RUN);
      await p.eval('range.stage("cloud")');
      loads[name] = await p.eval('__frame(0)');
      if (perf) loads[name].bench = await p.eval('__run(()=>range.renderOnce(1/60),240)');
      await p.close();
    }
    report.gate = loads;
    ok('a fixed frame is pixel-identical with the light gate on and off', loads.gateOn?.hash !== undefined && loads.gateOn.hash === loads.gateOff?.hash, loads);
    ok("the fixed frame also equals the first page's", report.frame.hash === loads.gateOn?.hash, { first: report.frame.hash, gateOn: loads.gateOn?.hash });
  });

  // ---- the phone bundle: the SOUND cap beside RECENTRE and PAUSE -----------------------------------
  await section('the phone page', async () => {
    page = await open('mobile.html?touch=1', { width: 932, height: 430, dsf: 2, mobile: true });
    if (!await ready(page)) throw new Error('the mobile page did not start: ' + page.logs.join(' | '));
    await page.eval('range.touchDemo("cloud")');
    const probe = `(()=>{const q=(id)=>{const e=document.getElementById(id),b=e.getBoundingClientRect();return {text:e.textContent,pressed:e.getAttribute('aria-pressed'),left:Math.round(b.left),right:Math.round(b.right),top:Math.round(b.top),w:Math.round(b.width),h:Math.round(b.height),cx:b.left+b.width/2,cy:b.top+b.height/2};};
      return {sound:q('soundTouch'),desktop:q('sound'),recentre:q('recentre'),pause:q('pauseTouch'),paused:range.paused,vw:innerWidth};})()`;
    await page.eval('range.resume()');
    report.touch = { before: await page.eval(probe) };
    await page.tap(report.touch.before.sound.cx, report.touch.before.sound.cy);
    report.touch.afterTap = await page.eval(probe);
    // Paused, a tap on the cap must toggle the sound and leave the sortie paused: the layer's own
    // tap-to-continue lives on the canvas and must not see it.
    await page.eval('range.setPaused(true)');
    await page.tap(report.touch.before.sound.cx, report.touch.before.sound.cy);
    report.touch.afterPausedTap = await page.eval(probe);
    const t = report.touch;
    ok('the SOUND cap sits left of RECENTRE and is at least a 44 px target', t.before.sound.right <= t.before.recentre.left + 1 && t.before.sound.h >= 44, t.before);
    ok('a real tap on the SOUND cap mutes both buttons', t.afterTap.sound.pressed === 'false' && t.afterTap.sound.text === 'SOUND OFF' && t.afterTap.desktop.pressed === 'false', t.afterTap);
    ok('a tap on the cap while paused toggles the sound and does not resume', t.afterPausedTap.sound.pressed === 'true' && t.afterPausedTap.paused === true, t.afterPausedTap);
    await page.shot('touch-932x430');
    ok('no console errors on the phone page', errorsOf(page).length === 0, errorsOf(page).slice(0, 3));
    await page.close();
  });

  // ---- no WebGL 2 -------------------------------------------------------------------------------
  await section('the no WebGL 2 page', async () => {
    page = await open('index.html', { width: 1440, height: 810, init: 'HTMLCanvasElement.prototype.getContext=function(){return null;};' });
    await sleep(2500);
    report.webgl = await page.eval(`(()=>{const e=document.getElementById('error');return {hidden:e.classList.contains('hidden'),text:e.textContent,buttons:e.querySelectorAll('button').length,loadingHidden:document.getElementById('loading').classList.contains('hidden')};})()`);
    await page.shot('no-webgl');
    ok('with no WebGL 2 the page says so, with no RELOAD button',
      !report.webgl.hidden && /needs WebGL 2/.test(report.webgl.text) && report.webgl.buttons === 0 && !/could not start/.test(report.webgl.text), report.webgl);
    await page.close();
  });
} finally {
  try { ws.close(); } catch { /* already closed */ }
  spawn('taskkill', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
  await sleep(1500);
  try { rmSync(profile, { recursive: true, force: true }); } catch { /* the profile outlives a slow exit */ }
}
writeFileSync(new URL(`${tag}.json`, out), JSON.stringify(report, null, 1));
const failed = report.checks.filter((c) => !c.pass);
console.log(failed.length ? `${failed.length} check(s) did not pass` : 'all checks passed');
process.exit(check && failed.length ? 1 : 0);
