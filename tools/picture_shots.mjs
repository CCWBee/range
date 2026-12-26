// Serves the tree, opens the slice in headless Chrome and photographs it.
//   node tools/picture_shots.mjs --out out/NAME [--angle swiftshader|d3d11] [--tier desktop|phone]
//     [--query "&finish=off"] [--each light,shade,... [--still] [--moving]] [--trial landing,takeoff [--pairs 2] [--length 120]] [--probe takeoff] [--parts takeoff [--pairs 2]] [--pace takeoff,landing] [--poses ramp,takeoff] [--views name:x:y:z:heading:tilt[:fov],...] [--rolls name:z:speed,...] [--sortie] [--blast] [--strip takeoff,swing [--frames 6]] [--rough] [--alpha, which --check brings with it] [--no-float] [--fly 60 [--hold 300]] [--width 1920 --height 1080] [--check]
// `--hold 300 --hold-views` holds the views given to --views and times them, in place of the page's own.
// Writes one PNG a view and report.json: errors, sizes, triangles, calls, the bytes sent before the first
// frame, and with --fly the frame times on the plain path, the hard one and each fixed view held. Times mean something only with --angle d3d11 on a real GPU.
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { gzipSync } from 'node:zlib';

const arg = (n, d) => { const i = process.argv.indexOf(n); return i > -1 ? process.argv[i + 1] : d; }, flag = (n) => process.argv.includes(n);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), out = path.resolve(root, arg('--out', 'out/picture')); mkdirSync(out, { recursive: true });
const angle = arg('--angle', 'swiftshader'), width = +arg('--width', 1920), height = +arg('--height', 1080), tier = arg('--tier', 'desktop');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.webp': 'image/webp', '.png': 'image/png', '.svg': 'image/svg+xml' };
// `--over DIR` serves a file from there instead when it holds one of the same name, so that two versions are compared in one job.
// The runner does not ship `out/`, so the folder has to stand elsewhere in the tree; the report says how many files came from it.
const over = arg('--over') && path.resolve(root, arg('--over')); if (over && !existsSync(over)) throw new Error('--over: no folder ' + over); let sent = 0, swapped = 0, asked = 0; const lost = [], files = [], squeezed = new Map();
// The page's watcher asks for this the moment the first frame is drawn, so what the server had sent by then is its own count.
let atFirst = null;
const server = createServer((q, r) => {
  if (q.url === '/first-frame') { atFirst ??= sent; r.writeHead(204); r.end(); return; }
  let p = path.join(root, decodeURIComponent(new URL(q.url, 'http://x').pathname)); asked++; if (over && existsSync(path.join(over, path.relative(root, p)))) { p = path.join(over, path.relative(root, p)); swapped++; } if (!p.startsWith(root) || !existsSync(p)) { lost.push(q.url); r.writeHead(404); r.end(); return; }
  const ext = path.extname(p); let body = squeezed.get(p); if (!body) { body = readFileSync(p); if (/html|js|json|svg|bin/.test(ext)) body = gzipSync(body); squeezed.set(p, body); }
  const zip = /html|js|json|svg|bin/.test(ext); sent += body.length; files.push([path.relative(root, p), body.length]);
  r.writeHead(200, { 'content-type': TYPES[ext] || 'application/octet-stream', 'content-length': body.length, 'cache-control': 'no-store', ...(zip ? { 'content-encoding': 'gzip' } : {}) }); r.end(body);
});
await new Promise((r) => server.listen(0, '127.0.0.1', r)); const base = `http://127.0.0.1:${server.address().port}/rebuild/picture/index.html?tier=${tier}${arg('--query', '')}`;

const shared = process.env.JFD_DESIGN_QA ? pathToFileURL(path.resolve(process.env.JFD_DESIGN_QA)).href + '/' : new URL('../../../../design/tools/qa/', import.meta.url).href;
const { chromePath } = await import(shared + 'cdp.mjs');
const GL = angle === 'd3d11' ? ['--use-gl=angle', '--use-angle=d3d11', '--ignore-gpu-blocklist', '--enable-webgl', '--enable-gpu-rasterization'] : ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-webgl'];
const profile = mkdtempSync(path.join(tmpdir(), 'picture-'));
// A new profile makes Chrome try one logon with an empty password; ten of those lock the Windows account. This skips it.
writeFileSync(path.join(profile, 'Local State'), JSON.stringify({ password_manager: { os_password_blank: false, os_password_last_changed: '90000000000000000' } }));
const child = spawn(chromePath(), ['--headless=new', '--hide-scrollbars', '--force-color-profile=srgb', '--remote-debugging-port=0', `--user-data-dir=${profile}`, `--window-size=${width},${height}`, '--no-first-run', '--enable-precise-memory-info', '--no-proxy-server', '--no-default-browser-check', '--disable-background-networking', '--disable-sync', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows', ...GL, 'about:blank'], { stdio: 'ignore' });
let exited = null; child.on('exit', (c) => { exited = c; });
let address; for (const stop = Date.now() + 90000; Date.now() < stop && !address;) {
  if (exited !== null) throw new Error(`chrome exited with ${exited}`);
  try { const l = readFileSync(path.join(profile, 'DevToolsActivePort'), 'utf8').split('\n'); if (l[1]) address = `ws://127.0.0.1:${l[0].trim()}${l[1].trim()}`; } catch { /* not written yet */ }
  await sleep(100);
}
const ws = new WebSocket(address); await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
let id = 0; const pending = new Map(), logs = [];
ws.onmessage = (ev) => {
  const m = JSON.parse(ev.data);
  if (m.id && pending.has(m.id)) { const { res, rej } = pending.get(m.id); pending.delete(m.id); m.error ? rej(new Error(m.error.message)) : res(m.result); return; }
  if (m.method === 'Runtime.consoleAPICalled') logs.push(m.params.type + ': ' + m.params.args.map((a) => a.value ?? a.description ?? '').join(' ').slice(0, 1500));
  if (m.method === 'Runtime.exceptionThrown') logs.push('exception: ' + (m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text).slice(0, 1500));
  if (m.method === 'Log.entryAdded' && m.params.entry.level === 'error') logs.push('error: ' + m.params.entry.text + ' ' + (m.params.entry.url || ''));
};
const send = (method, params = {}, sessionId) => new Promise((res, rej) => { const n = ++id; pending.set(n, { res, rej }); ws.send(JSON.stringify({ id: n, method, params, sessionId })); });
const { targetId } = await send('Target.createTarget', { url: 'about:blank' }), { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
for (const d of ['Page', 'Runtime', 'Log']) await send(`${d}.enable`, {}, sessionId);
await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: +arg('--dsf', 1), mobile: false }, sessionId);
if (flag('--no-webgl')) await send('Page.addScriptToEvaluateOnNewDocument', { source: 'HTMLCanvasElement.prototype.getContext=()=>null;' }, sessionId);
await send('Page.addScriptToEvaluateOnNewDocument', { source: "(()=>{const f=()=>{if(window.slice&&window.slice.first)fetch('/first-frame');else setTimeout(f,4);};f();})();" }, sessionId);
if (flag('--no-float')) await send('Page.addScriptToEvaluateOnNewDocument', { source: "for(const c of [WebGL2RenderingContext]){const g=c.prototype.getExtension;c.prototype.getExtension=function(n){return /color_buffer_float/.test(n)?null:g.call(this,n)}}" }, sessionId);
if (flag('--no-webgpu')) await send('Page.addScriptToEvaluateOnNewDocument', { source: 'delete Navigator.prototype.gpu;' }, sessionId);
const run = async (expression) => { const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }, sessionId); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text); return r.result.value; };
const report = { angle, tier, logs, views: {} }, save = () => writeFileSync(path.join(out, 'report.json'), JSON.stringify(report, null, 1));
const png = (name, url) => writeFileSync(path.join(out, name + (url.startsWith('data:image/jpeg') ? '.jpg' : '.png')), Buffer.from(url.split(',')[1], 'base64'));
let failed = false;
try {
  report.reach = await fetch(base).then((r) => r.status, (e) => String(e)); sent = 0; asked = 0; files.length = 0; report.went = [];
  // Opens the page, and says why if the browser cannot reach it.
  for (let k = 0; k < 4; k++) {
    const answer = await Promise.race([send('Page.navigate', { url: base.replace('127.0.0.1', k % 2 ? 'localhost' : '127.0.0.1') }, sessionId), sleep(40000).then(() => ({ errorText: 'no answer in 40 s' }))]); await sleep(3000);
    const at = await Promise.race([run('location.href+" "+document.readyState+" "+document.title').catch((e) => String(e.message)), sleep(20000).then(() => 'the page did not answer')]);
    report.went.push({ error: answer.errorText, at, asked }); console.log('open', JSON.stringify(report.went.at(-1))); save(); if (at.startsWith('http') || sent > 100000) break;
  }
  if (!sent) throw new Error('the page could not be opened');
  if (flag('--no-webgl')) { await sleep(6000); report.message = await run('document.getElementById("say").textContent'); }
  else {
    const stop = Date.now() + 300000; let first = null;
    while (Date.now() < stop) {
      if (!first && await run('!!window.slice?.first')) { first = report.first = { ...(await run('window.slice.first')), serverBytes: sent, files: [...files].sort((a, b) => b[1] - a[1]).slice(0, 14) }; }
      if (await run('!!window.slice?.ready')) break; if (Date.now() > stop - 1000) throw new Error('the page was not ready in time: ' + await run('document.getElementById("say")?.textContent ?? document.body.innerText.slice(0,300)')); if (logs.some((l) => l.startsWith('exception'))) break; await sleep(150);
    }
    report.first.serverBytesAtFirstFrame = atFirst;
    report.ready = { serverBytes: sent, gpu: await run('(()=>{const g=slice.renderer.getContext(),e=g.getExtension("WEBGL_debug_renderer_info");return e&&g.getParameter(e.UNMASKED_RENDERER_WEBGL)})()'), webgpu: await run('"gpu" in navigator') }; save();
    if (flag('--drive') || angle === 'd3d11') {
      await sleep(2500); const { data } = await send('Page.captureScreenshot', { format: 'png' }, sessionId); png('page', 'data:image/png;base64,' + data);
      // Gaps between the page's own animation frames while it is flown by keys, with none of the timing code running.
      await run('(()=>{window.gaps=[];let was=performance.now();const n=(t)=>{const now=performance.now();gaps.push(now-was);was=now;if(window.gaps)requestAnimationFrame(n)};requestAnimationFrame(n);})()');
      const key = (type, code, k) => send('Input.dispatchKeyEvent', { type, code, key: k }, sessionId);
      await key('keyDown', 'ShiftLeft', 'Shift'); await sleep(14000); await key('keyDown', 'KeyS', 's'); await sleep(9000); await key('keyUp', 'KeyS', 's'); await sleep(3000);
      report.live = await run('(()=>{const g=window.gaps.slice(5).sort((a,b)=>a-b);const q=(p)=>+g[Math.min(g.length-1,g.length*p|0)].toFixed(1);window.gaps=[];return{frames:g.length,median:q(.5),p95:q(.95),p99:q(.99),worst:g.slice(-6).map((v)=>+v.toFixed(1)),over50:g.filter((v)=>v>50).length};})()'); console.log('live', JSON.stringify(report.live));
      report.drive = await run('({x:slice.flight.position.x,y:slice.flight.position.y,z:slice.flight.position.z,ias:slice.flight.ias,crashed:slice.flight.crashed,why:slice.flight.crashReason,air:slice.flight.airborneTime})');
      const shot = await send('Page.captureScreenshot', { format: 'png' }, sessionId); png('drive', 'data:image/png;base64,' + shot.data); await key('keyUp', 'ShiftLeft', 'Shift');
      // A bomb let go by key, watched to its burst, then the nose held down into the ground or the sea.
      const look = async (name) => png(name, 'data:image/png;base64,' + (await send('Page.captureScreenshot', { format: 'png' }, sessionId)).data);
      if (flag('--sortie')) {
        await key('keyDown', 'KeyF', 'f'); await key('keyUp', 'KeyF', 'f'); await sleep(700); report.sortie = { released: await run('slice.jet.loose.visible') }; await look('release');
        for (const stop = Date.now() + 40000; Date.now() < stop && await run('slice.jet.loose.visible');) await sleep(100); await sleep(500); report.sortie.burst = await run('!slice.jet.loose.visible&&slice.blasts.going>0');
        await key('keyDown', 'KeyW', 'w'); for (const stop = Date.now() + 60000; Date.now() < stop && !await run('slice.flight.crashed');) await sleep(100); await key('keyUp', 'KeyW', 'w'); await sleep(900);
        Object.assign(report.sortie, await run('({crashed:slice.flight.crashed,why:slice.flight.crashReason,fire:slice.blasts.mesh.visible})')); await look('crash');
        await key('keyDown', 'KeyR', 'r'); await key('keyUp', 'KeyR', 'r'); await sleep(500); report.sortie.again = await run('!slice.flight.crashed&&slice.flight.onGround');
        console.log('sortie', JSON.stringify(report.sortie)); if (!(report.sortie.released && report.sortie.burst && report.sortie.crashed && report.sortie.fire && report.sortie.again)) failed = true; save();
      }
    }
    // The follow camera behind the aircraft on the runway: name:z:speed in m/s, reheat lit.
    for (const v of arg('--rolls', '').split(',').filter(Boolean)) {
      const [name, z, speed] = v.split(':'); try { report.views[name] = await run(`slice.follow({at:[11.3,0,${+z}],heading:0,speed:${+speed},pitch:3,gear:1,power:1.12,swing:0})`); png(name, await run('slice.grab("image/jpeg",.93)')); console.log(name, JSON.stringify(report.views[name])); } catch (e) { report.views[name] = { error: String(e.message) }; failed = true; } save();
    }
    for (const name of (arg('--poses', 'ramp,takeoff,cloud,bomb,landing,coast-low,town-far,apron')).split(',').filter((n) => n && n !== 'none')) {
      try { report.views[name] = await run(`slice.pose(${JSON.stringify(name)})`); png(name, await run('slice.grab()')); console.log(name, JSON.stringify(report.views[name])); } catch (e) { report.views[name] = { error: String(e.message) }; failed = true; } save();
    }
    for (const v of (arg('--views', '')).split(',').filter(Boolean)) {
      const [name, ...n] = v.split(':'); try { report.views[name] = await run(`slice.view(${n.join(',')})`); png(name, await run('slice.grab("image/jpeg",.93)')); console.log(name, JSON.stringify(report.views[name])); } catch (e) { report.views[name] = { error: String(e.message) }; failed = true; } save();
    }
    // A bomb's burst and a fuel fire part way through, so that their material is drawn at least once.
    if (flag('--blast')) { png('blast', await run('(async()=>{await slice.view(700,-30,250,-96,-8,40);slice.blasts.start("fuel",{x:560,y:-60,z:262},slice.clock(),2.4);slice.blasts.start("soil",{x:590,y:-60,z:215},slice.clock(),1.2);slice.draw();slice.draw();return slice.grab("image/jpeg",.93)})()')); report.blast = await run('slice.blasts.mesh.visible&&slice.blasts.mesh.geometry.instanceCount'); console.log('blast', report.blast); if (!report.blast) failed = true; save(); }
    // The same views with each effect off by itself, standing still and as the last frame of a flight.
    const each = arg('--each', '').split(',').filter(Boolean), swing = { at: [11.3, 3.2, -1300], heading: 1, pitch: 4, speed: 80, gear: 1, power: 1.12, swing: 62 };
    if (each.length) {
      const views = [...arg('--poses', 'ramp,takeoff,cloud,bomb,landing,coast-low,town-far').split(',').filter((n) => n && n !== 'none').map((n) => [n, n]), ...arg('--views', '').split(',').filter(Boolean).map((v) => { const [n, ...k] = v.split(':'); return [n, k.map(Number)]; }), ...(flag('--swing') ? [['swing', swing]] : [])];
      for (const [name, at] of views) {
        const still = typeof at === 'string' ? `slice.pose('${at}')` : Array.isArray(at) ? `slice.view(${at})` : `slice.follow(${JSON.stringify(at)})`;
        for (const off of ['', ...each]) {
          try {
            if (off) await run(`slice.set({${off}:false})`);
            if (flag('--still')) { await run(still); png(`${name}-still${off && '-no-' + off}`, await run('slice.grab("image/jpeg",.95)')); }
            if (flag('--moving')) { await run(`slice.film(${JSON.stringify(at)})`); png(`${name}-moving${off && '-no-' + off}`, await run('slice.last')); }
            if (off) await run(`slice.set({${off}:true})`);
          } catch (e) { report.views[`${name} ${off}`] = { error: String(e.message) }; failed = true; }
        }
        console.log('each', name); save();
      }
    }
    // Frames that follow one another in a flown view, as they were drawn.
    for (const name of arg('--strip', '').split(',').filter(Boolean)) {
      const n = +arg('--frames', 6), at = name === 'swing' ? swing : name === 'turn' ? { at: [2300, -20, 2900], heading: -46, pitch: 3, bank: -35, speed: 150, gear: 0, power: 1.12, swing: 25, turning: 40 } : name;
      try { await run(`(async()=>{slice.strip=[];const c=slice.renderer.domElement;await slice.film(${JSON.stringify(at)},${30 + n},60,(i)=>{if(i>=30)slice.strip.push(c.toDataURL('image/jpeg',.95))})})()`); for (let i = 0; i < n; i++) png(`${name}-frame-${i}`, await run(`slice.strip[${i}]`)); console.log('strip', name); } catch (e) { report.views[`strip ${name}`] = { error: String(e.message) }; failed = true; } save();
    }
    // What alpha means, read back from surfaces and from the aircraft's and the lighthouse's own materials.
    if (flag('--alpha') || (flag('--check') && !flag('--no-float'))) { report.alpha = await run("import('/tools/picture_alpha.js').then((m)=>m.proof(slice))"); for (const [name, pass, note] of report.alpha) { console.log(`${pass ? 'PASS' : 'FAIL'} ${name} ${note}`); if (!pass) failed = true; } save(); }
    // Changes of size and a lost graphics context: how light the picture is on the first frames after each, against before.
    if (flag('--rough')) {
      const light = async () => run(`(()=>{const c=document.createElement('canvas');c.width=96;c.height=54;const x=c.getContext('2d');slice.draw(1/60);x.drawImage(slice.renderer.domElement,0,0,96,54);const d=x.getImageData(0,0,96,54).data;let n=0;for(let i=0;i<d.length;i+=4)n+=d[i]+d[i+1]+d[i+2];return +(n/d.length*4/3).toFixed(2)})()`);
      const size = async (w, h) => { await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: false }, sessionId); await sleep(400); };
      await run("slice.pose('takeoff')"); png('before', await run('slice.grab()')); const r = report.rough = { before: await light(), sizes: [] };
      for (const [w, h] of [[960, 540], [1600, 900], [1, 1], [width, height]]) { await size(w, h); r.sizes.push([w, h, await light(), await light()]); }
      // Places whose textures and buffers all have to be sent again: each is compared with its own picture from before the loss.
      const places = { harbour: 'await slice.view(2850,-30,-5500,60,-10,55)', road: 'await slice.view(354,-59,108,167,-13,50)', shore: 'await slice.view(2420,-52,2960,-52,-11,50)', blast: 'await slice.view(700,-30,250,-96,-8,40);slice.blasts.start("fuel",{x:560,y:-60,z:262},slice.clock(),2.4)', ramp: "await slice.pose('ramp')" };
      await run('window.keep=async(name)=>{slice.photograph();const c=document.createElement("canvas"),s=slice.renderer.domElement;c.width=s.width;c.height=s.height;const x=c.getContext("2d",{willReadFrequently:true});slice.draw();x.drawImage(s,0,0);const d=x.getImageData(0,0,c.width,c.height).data,was=(window.held||={})[name];window.held[name]=d;if(!was)return null;let sum=0,far=0;for(let i=0;i<d.length;i+=4){const e=Math.max(Math.abs(d[i]-was[i]),Math.abs(d[i+1]-was[i+1]),Math.abs(d[i+2]-was[i+2]));sum+=e;if(e>12)far++;}return{mean:+(sum/d.length*4).toFixed(3),far:+(400*far/d.length).toFixed(3)}}');
      r.places = {}; for (const [name, go] of Object.entries(places)) { const at = () => run(`(async()=>{${go};return keep('${name}')})()`); await at(); r.places[name] = { same: await at() }; }
      await run("slice.pose('takeoff')");
      await run(`(async()=>{const e=slice.renderer.getContext().getExtension('WEBGL_lose_context');const c=slice.renderer.domElement,s=document.createElement('canvas');s.width=96;s.height=54;const x=s.getContext('2d',{willReadFrequently:true}),seen=window.seen=[];
        const read=()=>{const shown=getComputedStyle(c).visibility!=='hidden';let n=0;if(shown){x.drawImage(c,0,0,96,54);const d=x.getImageData(0,0,96,54).data;for(let i=0;i<d.length;i+=4)n+=d[i]+d[i+1]+d[i+2];n=+(n/d.length*4/3).toFixed(1)}seen.push([Math.round(performance.now()-began),shown,n])};
        const began=performance.now();e.loseContext();await new Promise(r=>setTimeout(r,300));slice.draw(1/60);read();e.restoreContext();
        for(let after=0;after<60&&performance.now()-began<30000;){await new Promise(r=>requestAnimationFrame(r));slice.draw(1/60);read();if(seen.at(-1)[1])after++;}})()`);
      const shown = (await run('seen')).filter((v) => v[1]); r.back = { hidden: (await run('seen')).length - shown.length, firstShown: shown[0], shown: shown.length, darkest: Math.min(...shown.map((v) => v[2])), lightest: Math.max(...shown.map((v) => v[2])) };
      if (!shown.length || r.back.darkest < r.before - 4) { failed = true; console.log('FAIL a frame after a lost context is dark'); }
      r.restored = [await light(), await light()]; await run("slice.pose('takeoff')"); r.settled = await light(); png('restored', await run('slice.grab()'));
      for (const [name, go] of Object.entries(places)) {
        const p = r.places[name]; p.after = await run(`(async()=>{${go};return keep('${name}')})()`); png('restored-' + name, await run('slice.grab("image/jpeg",.93)'));
        if (p.after.mean > p.same.mean + .5 || p.after.far > p.same.far + .5) { failed = true; console.log('FAIL', name, 'does not come back as it was after a lost context'); }
      }
       console.log('rough', JSON.stringify(r)); save();
      if (r.sizes.some(([w, , a, b]) => w > 1 && (Math.abs(a - r.before) > 4 || Math.abs(b - r.before) > 4))) { failed = true; console.log('FAIL a change of size changes the light of the picture'); }
    }
    // Where the page's own time goes in the slow frames of a view held still: every drawing call timed under the pass that makes it.
    // The second round waits for the card to be idle before each frame, so time spent only on waiting for it leaves the passes.
    for (const name of arg('--probe', '').split(',').filter(Boolean)) {
      (report.probe ||= {})[name] = await run(`(async()=>{
        const f=slice.finish,gl=slice.renderer.getContext(),own=f.render,pass=f.pass,part=f.draw,kept={},px=new Uint8Array(4),said={};let now='',row=null,rows=[],drain=false;
        for(const k in gl)if(typeof gl[k]==='function'){const g=gl[k];kept[k]=g;gl[k]=function(...a){const t=performance.now(),r=g.apply(gl,a),d=performance.now()-t;if(row&&d>0){const n=now+' '+k;row.parts[n]=(row.parts[n]||0)+d;}return r;};}
        f.pass=function(n,...a){const was=now;now=n;const r=pass.call(f,n,...a);now=was;return r;};
        f.draw=function(what,view){const was=now;now=typeof what==='function'?'air':what===slice.scene?'solid':'lamps';const r=part.call(f,what,view);now=was;return r;};
        f.render=function(v){let before=0;if(drain){const t=performance.now();kept.readPixels.call(gl,0,0,1,1,gl.RGBA,gl.UNSIGNED_BYTE,px);before=performance.now()-t;}now='rest';row={before,parts:{},ms:0};const t=performance.now();const r=own.call(f,v);row.ms=performance.now()-t;rows.push(row);row=null;return r;};
        for(const way of ['plain','drained']){drain=way==='drained';rows=[];const h=await slice.hold(${JSON.stringify(name)},300);rows=rows.slice(-300);const by=[...rows].sort((a,b)=>b.ms-a.ms),mean=(l)=>{const o={};for(const r of l)for(const k in r.parts)o[k]=(o[k]||0)+r.parts[k]/l.length;return Object.entries(o).sort((a,b)=>b[1]-a[1]).slice(0,10).map(([k,v])=>[k,+v.toFixed(2)]);},av=(l,k)=>+(l.reduce((n,r)=>n+r[k],0)/l.length).toFixed(2);
          said[way]={median:h.median,p95:h.p95,cpuMedian:h.cpuMedian,cpuP95:h.cpuP95,over16:h.over16,slow:{ms:av(by.slice(0,30),'ms'),before:av(by.slice(0,30),'before'),parts:mean(by.slice(0,30))},rest:{ms:av(by.slice(30),'ms'),before:av(by.slice(30),'before'),parts:mean(by.slice(30))}};}
        for(const k in kept)delete gl[k];delete f.render;delete f.pass;delete f.draw;return said;})()`); console.log('probe', name, JSON.stringify(report.probe[name])); save();
    }
    // Is a tail of long frames the view's own, or what any view gets once it fills the sixtieth of a second it is given? The same
    // view at several paces, without its dearest parts and never shown on the page, beside a cheaper view given idle work for the card.
    if (arg('--pace')) {
      const [dear, cheap] = arg('--pace').split(','); report.pace = [];
      await run(`(async()=>{const T=await import('/vendor/three.module.js'),f=slice.finish,r=slice.renderer,to=new T.WebGLRenderTarget(960,540,{depthBuffer:false}),m=new T.ShaderMaterial({uniforms:{n:{value:1}},vertexShader:'void main(){gl_Position=vec4(position.xy,0.,1.);}',fragmentShader:'uniform float n;void main(){float a=gl_FragCoord.x;for(float i=0.;i<n;i++)a=fract(sin(a)*43.7+i);gl_FragColor=vec4(a);}',depthTest:false}),
        scene=new T.Scene(),mesh=new T.Mesh(f.sheet.geometry,m);mesh.frustumCulled=false;scene.add(mesh);const own=f.render,unseen=new T.WebGLRenderTarget(1920,1080,{depthBuffer:false});
        window.paced={load:(n)=>()=>{m.uniforms.n.value=n;r.setRenderTarget(to);r.render(scene,f.eye);r.setRenderTarget(null);},hide:(on)=>{if(on)f.render=function(v){return own.call(f,{...v,target:unseen});};else delete f.render;}};})()`);
      const go = async (label, expression) => { const h = await run(expression); const row = { label, median: h.median, p95: h.p95, p99: h.p99, over16: h.over16, cpuMedian: h.cpuMedian, cpuP95: h.cpuP95 }; report.pace.push(row); console.log('pace', JSON.stringify(row)); save(); return row; };
      for (let k = 0; k < +arg('--pairs', 2); k++) {
        for (const pace of [0, 15.5, 16.667, 17.5, 18.5, 20, 25, 33.333]) await go(`${dear} every ${pace.toFixed(1)} ms`, `slice.hold('${dear}',300,{pace:${pace}})`);
        await go(`${dear} never shown`, `(async()=>{paced.hide(true);try{return await slice.hold('${dear}',300)}finally{paced.hide(false)}})()`);
        for (const off of ['blur', 'temporal', 'shade']) await go(`${dear} without ${off}`, `(async()=>{slice.set({${off}:false});try{return await slice.hold('${dear}',300)}finally{slice.set({${off}:true})}})()`);
        for (const n of [0, 800, 1400, 2000, 2600]) await go(`${cheap} and load ${n}`, `slice.hold('${cheap}',300,{also:paced.load(${n})})`);
      }
    }
    if (arg('--trial')) { report.trial = []; for (const name of arg('--trial').split(',')) { report.trial.push(await run(`slice.trial('${name}',{pairs:${+arg('--pairs', 2)},frames:${+arg('--length', 120)}})`)); console.log('trial', JSON.stringify(report.trial.at(-1))); save(); } }
    // One held view over and over, whole and without each of the things that only a burning jet near the ground draws, turn and turn about.
    if (arg('--parts')) {
      const name = arg('--parts'); report.parts = [];
      const marks = "const m=[];slice.scene.traverse((o)=>{if(o.isMesh&&o.parent?.name==='landmarks')m.push(o)});return stop(m,'visible',false)";
      const off = flag('--landmarks') ? { all: '', landmarks: marks } : { all: '', spray: "const m=[];slice.aloft.traverse((o)=>{if(o.renderOrder===13&&o.material?.uniforms?.aft)m.push(o)});return stop(m,'visible',false)", flames: "return stop(slice.jet.plumes,'visible',false)", haze: "return stop([slice.jet.engines.haze],'visible',false)", fire: "const m=new Set();slice.scene.traverse((o)=>{if(o.material?.uniforms?.yardside)m.add(o.material.uniforms.power)});return stop([...m],'value',0)" };
      for (let k = 0; k < +arg('--pairs', 2); k++) for (const [label, js] of Object.entries(off)) {
        const h = await run(`(async()=>{const stop=(l,k,v)=>{if(!l.length)throw new Error('nothing to leave out');for(const o of l){const was=o[k];o['was_'+k]=was;Object.defineProperty(o,k,{get:()=>v,set(){},configurable:true,enumerable:true});}return ()=>{for(const o of l){delete o[k];o[k]=o['was_'+k];}};};await slice.pose('${name}');const back=(()=>{${js}})();try{return await slice.hold('${name}',${+arg('--hold', 300)})}finally{back?.()}})()`);
        report.parts.push({ without: label, median: h.median, p95: h.p95, over16: h.over16, cpuMedian: h.cpuMedian }); console.log('parts', JSON.stringify(report.parts.at(-1))); save();
      }
    }
    // The same page with nothing to draw: gaps here are the machine holding the browser back, not the page.
    if (arg('--fly')) { report.idle = await run(`(async()=>{const g=[];const t0=performance.now();let n=0;while(performance.now()-t0<30000){const s=performance.now();while(performance.now()-s<7);const d=performance.now()-s;n++;if(d>16)g.push(Math.round(d));await new Promise(r=>setTimeout(r,8));}return{frames:n,over16:g};})()`); console.log('idle', JSON.stringify(report.idle)); }
    if (arg('--fly')) { report.blank = await run('slice.blank(3600)'); console.log('blank', JSON.stringify(report.blank)); save(); }
    if (arg('--fly')) { report.fly = []; for (let i = 0; i < +arg('--repeat', 1); i++) { for (const path of ['plain', 'hard']) { report.fly.push(await run(`slice.fly(${+arg('--fly')},{path:'${path}'})`)); console.log('fly', JSON.stringify(report.fly.at(-1))); save(); } } }
    // Named views held still and timed, as many times over as asked.
    if (arg('--stay')) { report.stay = []; for (const v of arg('--stay').split(',')) { const [name, ...n] = v.split(':'), at = n.length ? `[${n}]` : `'${name}'`, r = await run(`slice.hold(${at},${+arg('--frames', 200)})`); report.stay.push({ ...r, name, slow: undefined }); console.log('stay', name, r.median, r.p95, r.triangles, r.calls); save(); } }
    if (arg('--fly') || arg('--hold')) { report.hold = []; const own = flag('--hold-views') ? arg('--views', '').split(',').filter(Boolean).map((v) => v.split(':')) : null; for (const [name, ...at] of own || (await run('slice.poses')).map((n) => [n])) { report.hold.push({ ...await run(`slice.hold(${at.length ? `[${at}]` : `'${name}'`},${+arg('--hold', 300)})`), name }); console.log('hold', JSON.stringify({ ...report.hold.at(-1), slow: undefined })); save(); } }
  }
} catch (e) { report.failure = String(e.stack || e); failed = true; }
if (over) { report.swapped = swapped; console.log('from --over', swapped); if (!swapped) { report.failure ??= 'nothing was served from --over'; failed = true; } } report.sent = sent; report.asked = asked; report.lost = lost; save(); console.log(JSON.stringify({ first: report.first, ready: report.ready, message: report.message, drive: report.drive, failure: report.failure, asked, lost, logs: logs.slice(0, 12) }, null, 1));
const errors = logs.filter((l) => /^(error|exception)/.test(l)); console.log(failed ? 'FAIL the run did not finish' : errors.length ? 'FAIL console errors ' + errors.length : 'PASS no console errors');
ws.close(); child.kill(); server.close(); setTimeout(() => process.exit(flag('--check') && (failed || errors.length) ? 1 : 0), 500);
