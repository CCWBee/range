// Where a level's time and memory go. Opens the picture in headless Chrome, at a phone's size or with --tier desktop at 1920 x 1080, and writes report.json.
// The game's own page, with its fight, script, litter and idle work, is tools/game_costs.mjs.
//   node tools/phone_costs.mjs --out out/NAME [--card "GTX 1660"] [--tier phone|desktop] [--do counts,paced,over,times,split,script,bytes,blocks] [--angle d3d11|swiftshader]
//     [--poses takeoff,landing] [--count 60] [--rounds 3] [--pause 4] [--only "clouds off;glow off"] [--query "&x=1"] [--width 932 --height 430 --dsf 3]
// counts: calls, triangles, passes, programs, memory, bytes and stalls, with every drawing call watched, so no times are taken there.
// times: the whole frame and each part off or halved, by the card's own timer, over a view that moves (--still holds it). split: the frame cut into its
// stretches. paced: sixty frames a second, each waited for, which is what a budget for the page is set in. over: how often each part is drawn over. script: a minute's flight.
// bytes: what the full level fetches, for comparison. blocks: packs the ground into blocks and compares it with the plain picture;
// a software card takes ETC2, which most desktop cards do not. With --card, nothing is timed on any other graphics card.
import { spawn, spawnSync } from 'node:child_process';
import { createServer } from 'node:http';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { gzipSync } from 'node:zlib';
import { watch, poses as all } from './phone_costs_page.js';

const arg = (n, d) => { const i = process.argv.indexOf(n); return i > -1 ? process.argv[i + 1] : d; }, sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), out = path.resolve(root, arg('--out', 'out/phone')); mkdirSync(out, { recursive: true });
const jobs = arg('--do', 'counts,times,split,script,bytes').split(','), tier = arg('--tier', 'phone'), big = tier === 'desktop', angle = arg('--angle', 'd3d11'), card = arg('--card'), width = +arg('--width', big ? 1920 : 932), height = +arg('--height', big ? 1080 : 430), dense = +arg('--dsf', big ? 1 : 3);
const poses = all.filter((p) => !arg('--poses') || arg('--poses').split(',').includes(p));

// ---- the server ----
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.webp': 'image/webp', '.png': 'image/png', '.svg': 'image/svg+xml' };
let sent = 0, files = []; const packed = new Map(), lost = [];
const server = createServer((q, r) => {
  const p = path.join(root, decodeURIComponent(new URL(q.url, 'http://x').pathname));
  if (!p.startsWith(root) || !existsSync(p)) { lost.push(q.url); r.writeHead(404); r.end(); return; }
  const ext = path.extname(p), zip = /html|js|json|svg|bin/.test(ext); let body = packed.get(p);
  if (!body) { body = readFileSync(p); if (zip) body = gzipSync(body); packed.set(p, body); }
  sent += body.length; files.push([path.relative(root, p).split(path.sep).join('/'), body.length]);
  r.writeHead(200, { 'content-type': TYPES[ext] || 'application/octet-stream', 'content-length': body.length, 'cache-control': 'no-store', ...(zip ? { 'content-encoding': 'gzip' } : {}) }); r.end(body);
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const site = `http://127.0.0.1:${server.address().port}/rebuild/picture/index.html?tier=`;

// ---- the browser ----
const shared = process.env.JFD_DESIGN_QA ? pathToFileURL(path.resolve(process.env.JFD_DESIGN_QA)).href + '/' : new URL('../../../../design/tools/qa/', import.meta.url).href;
const { chromePath } = await import(shared + 'cdp.mjs');
const GL = angle === 'd3d11' ? ['--use-gl=angle', '--use-angle=d3d11', '--enable-gpu-rasterization'] : ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'];
const profile = mkdtempSync(path.join(tmpdir(), 'phone-'));
// A new profile makes Chrome try one logon with an empty password; ten of those lock the Windows account. This skips it.
writeFileSync(path.join(profile, 'Local State'), JSON.stringify({ password_manager: { os_password_blank: false, os_password_last_changed: '90000000000000000' } }));
const child = spawn(chromePath(), ['--headless=new', '--hide-scrollbars', '--force-color-profile=srgb', '--remote-debugging-port=0', `--user-data-dir=${profile}`, `--window-size=${width},${height}`, '--no-first-run', '--enable-precise-memory-info', '--no-proxy-server', '--no-default-browser-check', '--disable-background-networking', '--disable-sync', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows', '--ignore-gpu-blocklist', '--enable-webgl', ...GL, 'about:blank'], { stdio: 'ignore' });
let gone = null; child.on('exit', (c) => { gone = c; });
let address;
for (const stop = Date.now() + 90000; Date.now() < stop && !address;) {
  if (gone !== null) throw new Error(`the browser ended with ${gone}`);
  try { const l = readFileSync(path.join(profile, 'DevToolsActivePort'), 'utf8').split('\n'); if (l[1]) address = `ws://127.0.0.1:${l[0].trim()}${l[1].trim()}`; } catch { /* not written yet */ }
  await sleep(100);
}
const ws = new WebSocket(address); await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
let id = 0; const pending = new Map(), logs = [];
ws.onmessage = (ev) => {
  const m = JSON.parse(ev.data);
  if (m.id && pending.has(m.id)) { const { res, rej } = pending.get(m.id); pending.delete(m.id); m.error ? rej(new Error(m.error.message)) : res(m.result); return; }
  if (m.method === 'Runtime.consoleAPICalled' && m.params.type !== 'log') logs.push(m.params.type + ': ' + m.params.args.map((a) => a.value ?? a.description ?? '').join(' ').slice(0, 900));
  if (m.method === 'Runtime.exceptionThrown') logs.push('exception: ' + (m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text).slice(0, 900));
};
const send = (method, params = {}, sessionId) => new Promise((res, rej) => { const n = ++id; pending.set(n, { res, rej }); ws.send(JSON.stringify({ id: n, method, params, sessionId })); });

// Another card is told at once, before anything is loaded.
if (card) {
  const { targetId } = await send('Target.createTarget', { url: 'about:blank' }), { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true }), { result } = await send('Runtime.evaluate', { expression: "(()=>{const g=document.createElement('canvas').getContext('webgl2'),e=g&&g.getExtension('WEBGL_debug_renderer_info');return e?g.getParameter(e.UNMASKED_RENDERER_WEBGL):'no graphics card'})()", returnByValue: true }, sessionId); await send('Target.closeTarget', { targetId });
  if (!String(result.value).includes(card)) { console.log(`NOT TIMED: this is for ${card} and here is ${result.value}`); ws.close(); child.kill(); server.close(); process.exit(3); }
}

const report = { size: [width, height, dense], logs, lost }, save = () => writeFileSync(path.join(out, 'report.json'), JSON.stringify(report, null, 1)); let failed = false;
const jpg = (name, url) => writeFileSync(path.join(out, name.replace(/[^a-z0-9.-]+/gi, '-') + '.jpg'), Buffer.from(url.split(',')[1], 'base64'));
const attempt = async (what, f) => { try { await f(); } catch (e) { failed = true; (report.errors ||= []).push([what, String(e.stack || e).slice(0, 900)]); console.log('FAIL', what, String(e.message || e).slice(0, 300)); } save(); };

// What was fetched, with the many small files of a kind added together: how many, and how many bytes.
const kinds = () => Object.entries(files.reduce((o, [f, n]) => {
  const k = f.includes('/land/') ? 'ground tiles' : f.includes('/pave/') ? 'pavement pages' : f.includes('materials/half') ? 'surface sets' : f.endsWith('js') ? 'scripts' : f;
  const e = o[k] ||= [0, 0]; e[0]++; e[1] += n; return o;
}, {})).sort((a, b) => b[1][1] - a[1][1]);

// A fresh page each time, so that what one job switched or watched is not in the next.
async function page(tier, { watched = false } = {}) {
  const { targetId } = await send('Target.createTarget', { url: 'about:blank' }), { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
  for (const d of ['Page', 'Runtime']) await send(`${d}.enable`, {}, sessionId);
  await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: dense, mobile: false }, sessionId);
  if (watched) await send('Page.addScriptToEvaluateOnNewDocument', { source: `(${watch})();` }, sessionId);
  const ask = (m, p) => send(m, p, sessionId), run = async (e) => { const r = await ask('Runtime.evaluate', { expression: e, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text); return r.result.value; };
  sent = 0; files = []; await ask('Page.navigate', { url: site + tier + arg('--query', '') }); const load = {};
  for (const stop = Date.now() + 600000; Date.now() < stop;) {
    const [first, ready] = await run('[window.slice?.first??null,!!window.slice?.ready]').catch(() => [null, false]);
    if (first && !load.first) load.first = { ...first, sent, files: files.length };
    if (ready) { load.ready = { ms: await run('Math.round(performance.now())'), sent, files: files.length }; break; }
    const broken = logs.find((l) => l.startsWith('exception')); if (broken) throw new Error(broken); await sleep(25);
  }
  if (!load.ready) throw new Error('the page was not ready in time: ' + await run('document.getElementById("say")?.textContent'));
  load.gpu = await run('(()=>{const g=slice.renderer.getContext(),e=g.getExtension("WEBGL_debug_renderer_info");return e&&g.getParameter(e.UNMASKED_RENDERER_WEBGL)})()');
  await sleep(4000); load.settled = { sent, files: files.length }; load.list = kinds();
  await run("import('/tools/phone_costs_page.js').then(async(m)=>{window.costs=await m.setup(slice);})");
  return { run, ask, load, close: () => send('Target.closeTarget', { targetId }) };
}

// The memory of the browser's own processes, as the system counts it.
async function processes() {
  const { processInfo } = await send('SystemInfo.getProcessInfo');
  const r = spawnSync('powershell', ['-NoProfile', '-Command', `Get-Process -Id ${processInfo.map((p) => p.id).join(',')} -ErrorAction SilentlyContinue | Select-Object Id,WorkingSet64,PrivateMemorySize64,PeakWorkingSet64 | ConvertTo-Json`], { encoding: 'utf8' });
  try {
    const rows = [JSON.parse(r.stdout)].flat(), mb = (n) => Math.round(n / 1048576);
    return processInfo.map((p) => { const e = rows.find((x) => x.Id === p.id); return e && { type: p.type, workingMB: mb(e.WorkingSet64), privateMB: mb(e.PrivateMemorySize64), peakMB: mb(e.PeakWorkingSet64) }; }).filter(Boolean);
  } catch { return null; }
}

// The card's own clock and load, as its driver gives them, through the whole run.
let clocks = null; const beats = [];
if (['times', 'paced', 'split'].some((j) => jobs.includes(j))) {
  clocks = spawn('nvidia-smi', ['--query-gpu=clocks.gr,clocks.mem,pstate,utilization.gpu,temperature.gpu,memory.used', '--format=csv,noheader,nounits', '-lms', '1000']); clocks.on('error', () => { clocks = null; });
  let rest = ''; clocks.stdout.on('data', (d) => { const lines = (rest + d).split('\n'); rest = lines.pop(); for (const l of lines) if (l.trim()) beats.push([Date.now(), ...l.split(',').map((v) => v.trim())]); });
}
const clocked = (from) => {
  const l = beats.filter((b) => b[0] >= from); if (!l.length) return null;
  const q = (i, k) => { const s = l.map((b) => +b[i]).sort((a, b) => a - b); return s[Math.min(s.length - 1, s.length * k | 0)]; };
  return { samples: l.length, core: [q(1, .05), q(1, .5), q(1, .95)], memory: [q(2, .05), q(2, .5)], states: [...new Set(l.map((b) => b[3]))], load: q(4, .5), usedMB: q(6, 1) };
};

// ---- the jobs ----
if (jobs.includes('counts')) await attempt('counts', async () => {
  const p = await page(tier, { watched: true }), { run, ask } = p;
  report.phone = p.load; report.gpu = p.load.gpu; report.found = await run('costs.found'); report.atReady = await run('costs.memory()'); report.programsAtReady = await run('[watched.programs,watched.made]'); save();
  console.log('phone page', JSON.stringify({ first: p.load.first, ready: p.load.ready, gpu: p.load.gpu, found: report.found }));
  report.limits = await run('({extensions:slice.renderer.getContext().getSupportedExtensions(),squeeze:slice.land.squeeze&&slice.land.squeeze.format})');
  report.counts = [];
  for (const n of poses) await attempt('counts ' + n, async () => {
    const c = await run(`costs.counts('${n}')`); report.counts.push(c); jpg('pose-' + n, await run("slice.grab('image/jpeg',.9)"));
    console.log('counts', n, JSON.stringify({ by: c.by, api: c.apiTotal, held: c.held, calls: c.calls, triangles: c.triangles, passes: c.passes.length, programs: c.programs, tex: c.textureMB, rb: c.renderbufferMB, buf: c.bufferMB }));
  });
  await ask('HeapProfiler.enable'); await ask('HeapProfiler.collectGarbage'); report.heap = await ask('Runtime.getHeapUsage'); report.processes = await processes(); save();
  { const m = await run('costs.memory()'); console.log('named', JSON.stringify(m.named)); console.log('shapes', JSON.stringify(m.shapes)); console.log('images', JSON.stringify(m.images)); console.log('passes', JSON.stringify(report.counts[0]?.passes)); }
  if (process.argv.includes('--no-flight')) { report.slow = await run('watched.slow'); await p.close(); return; }
  const before = await run('[watched.made,Math.round(performance.now())]'), flown = await run("slice.fly(60,{path:'plain'})");
  report.flown = { made: await run('watched.made') - before[0], from: before[1], ...(await run('({peakMB:+(watched.peak/1048576).toFixed(1),programs:watched.programs})')), frames: flown.frames, over50: flown.over50 };
  report.slow = await run('watched.slow'); report.afterFlight = await run('costs.memory()'); report.processesAfter = await processes(); await p.close();
});

if (['times', 'paced', 'over', 'split', 'script'].some((j) => jobs.includes(j))) await attempt('times', async () => {
  const p = await page(tier), { run, ask } = p; report.gpu = p.load.gpu;
  if (card && !String(p.load.gpu).includes(card)) throw new Error(`these times are for ${card} only and this is ${p.load.gpu}`);
  report.plainLoad = { first: p.load.first, ready: p.load.ready }; report.timer = await run('costs.clock');
  if (jobs.includes('times')) report.steps = await run("(async()=>{await costs.hold('landing');const r=await costs.frames(60);return r.gpu.slice(0,40)})()");
  report.times = []; report.split = []; report.held = [];
  if (process.argv.includes('--still')) await run('slice.still=true');
  report.paced = []; report.overdraw = []; if (jobs.includes('paced')) await attempt('floor', async () => { report.floor = await run('slice.blank(240)'); delete report.floor.slow; console.log('floor', JSON.stringify(report.floor)); });
  if (jobs.includes('paced')) for (let k = 0; k < 2; k++) for (const n of k ? [...poses].reverse() : poses) await attempt('paced ' + n, async () => { const from = Date.now(), r = await run(`costs.paced('${n}')`); r.card = clocked(from); report.paced.push(r); console.log('paced', JSON.stringify(r)); });
  for (const n of poses) {
    if (jobs.includes('over')) await attempt('over ' + n, async () => { const r = await run(`costs.overdraw('${n}')`); report.overdraw.push(r); jpg('over-' + n, await run("slice.grab('image/jpeg',.85)")); console.log('over', JSON.stringify(r)); });
    const from = Date.now(), shots = ['takeoff', 'coast-low'].includes(n), only = arg('--only');
    if (jobs.includes('times')) await attempt('times ' + n, async () => {
      await run('window.shots={}');
      const r = await run(`costs.costs('${n}',{count:${+arg('--count', 60)},rounds:${+arg('--rounds', 3)},warm:${+arg('--warm', 16)},pause:${+arg('--pause', 4)},only:${JSON.stringify(only ? only.split(';') : null)},seen:${shots ? "(k)=>{shots[k]=slice.grab('image/jpeg',.8)}" : 'null'}})`);
      r.card = clocked(from); report.times.push(r); console.log('times', n, JSON.stringify({ whole: r.whole, drift: r.drift, card: r.card, same: r.sameCounts }));
      for (const k in r.rows) console.log('  ', k, JSON.stringify([r.rows[k].saves, r.rows[k].between, r.rows[k].gpu]));
      if (shots) for (const k of await run('Object.keys(shots)')) jpg(`${n}--${k}`, await run(`shots[${JSON.stringify(k)}]`));
    });
    if (jobs.includes('split')) await attempt('split ' + n, async () => { report.split.push(await run(`costs.split('${n}')`)); console.log('split', JSON.stringify(report.split.at(-1))); });
    // The same view at the page's own pace, sixty a second, as the older tables have it.
    if (jobs.includes('held') && ['takeoff', 'landing', 'coast-low', 'cloud'].includes(n)) await attempt('held ' + n, async () => { const h = await run(`slice.hold('${n}',240)`); delete h.slow; report.held.push(h); });
  }
  if (!jobs.includes('script')) { await p.close(); return; }
  await ask('Profiler.enable'); await ask('Profiler.setSamplingInterval', { interval: 200 }); await ask('Profiler.start');
  const f = await run("slice.fly(30,{path:'plain'})"), { profile: seen } = await ask('Profiler.stop'), by = {}, names = new Map(seen.nodes.map((n) => [n.id, n.callFrame]));
  seen.samples.forEach((s, i) => { const c = names.get(s), k = `${c.functionName || '(unnamed)'} ${c.url.split('/').slice(-2).join('/')}:${c.lineNumber + 1}`; by[k] = (by[k] || 0) + seen.timeDeltas[i] / 1000; });
  report.script = { frames: f.frames, median: f.cpuMedian, p95: f.cpuP95, worst: f.worst, over16: f.over16, slow: f.slow, msAFrame: Object.entries(by).sort((a, b) => b[1] - a[1]).slice(0, 45).map(([k, v]) => [k, +(v / (f.frames + 40)).toFixed(3)]) };
  await p.close();
});

if (jobs.includes('bytes')) await attempt('bytes', async () => { const p = await page('desktop'); report.desktop = p.load; await p.close(); });

if (jobs.includes('blocks')) await attempt('blocks', async () => {
  const p = await page('phone'), { run } = p;
  report.blocks = { gpu: p.load.gpu, ...(await run(`(async()=>{
    const g=slice.renderer.getContext(),land=slice.land,read=()=>{slice.draw();const w=g.drawingBufferWidth,h=g.drawingBufferHeight,d=new Uint8Array(w*h*4);g.readPixels(0,0,w,h,g.RGBA,g.UNSIGNED_BYTE,d);return d};
    const apart=(a,b)=>{let sum=0,far=0;for(let i=0;i<a.length;i+=4){const e=Math.max(Math.abs(a[i]-b[i]),Math.abs(a[i+1]-b[i+1]),Math.abs(a[i+2]-b[i+2]));sum+=e;if(e>16)far++;}return{mean:sum/a.length*4,far:far/a.length*4}};
    const etc=!!g.getExtension('WEBGL_compressed_texture_etc'),format=land.squeeze?land.squeeze.format:null;while(g.getError());
    await slice.pose('landing');const error=g.getError(),a=read(),again=apart(a,read());window.packedShot=slice.grab('image/jpeg',.92);
    land.squeeze=null;land.lost();land.group.clear();land.spare.length=0;await slice.pose('landing');const b=read();window.plainShot=slice.grab('image/jpeg',.92);
    return{etc,format,error,again,apart:apart(a,b),tiles:land.drawn.length,extensions:g.getSupportedExtensions()}})()`)) };
  jpg('blocks-packed', await run('packedShot')); jpg('blocks-plain', await run('plainShot')); await p.close(); console.log('blocks', JSON.stringify(report.blocks));
});

clocks?.kill(); report.failed = failed; save();
console.log(failed ? 'FAIL some of it did not run' : 'PASS', JSON.stringify(report.errors || []), JSON.stringify(logs.slice(0, 6)));
ws.close(); child.kill(); server.close(); setTimeout(() => process.exit(failed ? 1 : 0), 500);
