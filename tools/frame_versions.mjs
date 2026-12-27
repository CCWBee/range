// Two or more versions of the picture against each other in one job: the card's time for each view, how far their pictures lie apart, and how much each flickers in motion.
//   node tools/frame_versions.mjs --out DIR --versions _versions/before,.  [--tier phone] [--poses takeoff,cloud] [--films takeoff,cloud] [--rounds 2] [--count 60] [--card "GTX 1660"] [--angle swiftshader] [--no-times] [--no-pictures] [--paced] [--clear in-cloud,cloud] [--lost takeoff,in-cloud] [--fly 20]
// A version is a folder in the tree that holds only the files which differ; `.` is the tree itself. The first is what the others are held against. The versions take turns, in the
// opposite order every second round, each on a fresh page, so no two are ever held in memory together. Browser job. `--paced` adds each view with a frame begun every sixtieth of a second and waited for.
// `--clear` compares the first six moving frames after a cut, a new window size, a jump and a pause with the same frames where every ray of cloud is walked, in the last version. `--lost` compares
// a view before the graphics context is lost and after it has come back. With --card nothing is timed on any other graphics card.
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const arg = (n, d) => { const i = process.argv.indexOf(n); return i > -1 ? process.argv[i + 1] : d; }, flag = (n) => process.argv.includes(n), sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), out = path.resolve(root, arg('--out', 'out/versions')); mkdirSync(out, { recursive: true });
const versions = arg('--versions', '.').split(','), phone = arg('--tier') === 'phone', [width, height, dense] = phone ? [932, 430, 3] : [1920, 1080, 1], poses = arg('--poses', 'takeoff,landing,coast-low,town,cloud,in-cloud').split(','), films = arg('--films', '').split(',').filter(Boolean), rounds = +arg('--rounds', 2), count = +arg('--count', 60), card = arg('--card');
for (const v of versions) if (!existsSync(path.join(root, v))) throw new Error('no folder ' + v);
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.webp': 'image/webp', '.png': 'image/png', '.svg': 'image/svg+xml' }, pictures = new Map(), own = versions.map(() => 0), lost = [];
const server = createServer((q, r) => {
  const at = decodeURIComponent(new URL(q.url, 'http://x').pathname); if (at.startsWith('/kept/')) { r.writeHead(200, { 'content-type': 'image/png' }); r.end(pictures.get(at.slice(6))); return; } if (at === '/blank') { r.writeHead(200, { 'content-type': 'text/html' }); r.end('<!doctype html><title>held</title>'); return; }
  const m = /^\/v(\d+)(\/.*)$/.exec(at); let p = m && path.join(root, versions[m[1]], m[2]); if (m && versions[m[1]] !== '.' && existsSync(p)) own[m[1]]++; else if (m) p = path.join(root, m[2]);
  if (!p || !p.startsWith(root) || !existsSync(p)) { lost.push(q.url); r.writeHead(404); r.end(); return; } r.writeHead(200, { 'content-type': TYPES[path.extname(p)] || 'application/octet-stream', 'cache-control': 'no-store' }); r.end(readFileSync(p));
});
await new Promise((r) => server.listen(0, '127.0.0.1', r)); const site = `http://127.0.0.1:${server.address().port}`;

const { chromePath } = await import((process.env.JFD_DESIGN_QA ? pathToFileURL(path.resolve(process.env.JFD_DESIGN_QA)).href + '/' : new URL('../../../../design/tools/qa/', import.meta.url).href) + 'cdp.mjs');
const GL = arg('--angle', 'd3d11') === 'd3d11' ? ['--use-angle=d3d11', '--enable-gpu-rasterization'] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'], profile = mkdtempSync(path.join(tmpdir(), 'versions-'));
// A new profile makes Chrome try one logon with an empty password; ten of those lock the Windows account. This skips it.
writeFileSync(path.join(profile, 'Local State'), JSON.stringify({ password_manager: { os_password_blank: false, os_password_last_changed: '90000000000000000' } }));
const child = spawn(chromePath(), ['--headless=new', '--hide-scrollbars', '--force-color-profile=srgb', '--remote-debugging-port=0', `--user-data-dir=${profile}`, `--window-size=${width},${height}`, '--no-first-run', '--no-proxy-server', '--no-default-browser-check', '--disable-background-networking', '--disable-sync', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows', '--ignore-gpu-blocklist', '--enable-webgl', '--use-gl=angle', ...GL, 'about:blank'], { stdio: 'ignore' });
let gone = null, address; child.on('exit', (c) => { gone = c; });
for (const stop = Date.now() + 90000; Date.now() < stop && !address;) { if (gone !== null) throw new Error(`the browser ended with ${gone}`); try { const l = readFileSync(path.join(profile, 'DevToolsActivePort'), 'utf8').split('\n'); if (l[1]) address = `ws://127.0.0.1:${l[0].trim()}${l[1].trim()}`; } catch { /* not written yet */ } await sleep(100); }
const ws = new WebSocket(address); await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; }); let id = 0; const pending = new Map(), logs = [];
ws.onmessage = (ev) => {
  const m = JSON.parse(ev.data); if (m.id && pending.has(m.id)) { const { res, rej } = pending.get(m.id); pending.delete(m.id); m.error ? rej(new Error(m.error.message)) : res(m.result); return; }
  if (m.method === 'Runtime.consoleAPICalled' && m.params.type !== 'log') logs.push(m.params.type + ': ' + m.params.args.map((a) => a.value ?? a.description ?? '').join(' ').slice(0, 1200)); if (m.method === 'Runtime.exceptionThrown') logs.push('exception: ' + (m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text).slice(0, 1200));
};
const send = (method, params = {}, sessionId) => new Promise((res, rej) => { const n = ++id; pending.set(n, { res, rej }); ws.send(JSON.stringify({ id: n, method, params, sessionId })); });
async function open(url) {
  const { targetId } = await send('Target.createTarget', { url: 'about:blank' }), { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true }); for (const d of ['Page', 'Runtime']) await send(`${d}.enable`, {}, sessionId);
  await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: dense, mobile: false }, sessionId); await send('Page.navigate', { url: site + url }, sessionId);
  const run = async (e) => { const r = await send('Runtime.evaluate', { expression: e, awaitPromise: true, returnByValue: true }, sessionId); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text); return r.result.value; };
  return { run, close: () => send('Target.closeTarget', { targetId }) };
}
const end = (code) => { try { ws.close(); } catch { /* gone */ } child.kill(); server.close(); setTimeout(() => process.exit(code), 500); }, gpu = "(()=>{const g=document.createElement('canvas').getContext('webgl2'),e=g&&g.getExtension('WEBGL_debug_renderer_info');return e?g.getParameter(e.UNMASKED_RENDERER_WEBGL):'no graphics card'})()";
const judge = await open('/blank'), report = { gpu: await judge.run(gpu), versions, tier: phone ? 'phone' : 'desktop', times: {}, apart: {}, flicker: {}, flown: {}, logs, lost }, save = () => writeFileSync(path.join(out, 'report.json'), JSON.stringify(report, null, 1)); let failed = false;
if (card && !report.gpu.includes(card)) { console.log(`NOT TIMED: this is for ${card} and here is ${report.gpu}`); end(3); await sleep(5000); }
const CLEAR = `window.clearing=async(n)=>{const s=slice,c=s.renderer.domElement,crowd=s.clouds.crowd,rows={},pics={},made=new OffscreenCanvas(c.width,c.height).getContext('2d',{willReadFrequently:true}),size=[c.width,c.height];
 const events={nothing(){},cut(){s.finish.cut()},'new size'(){s.renderer.setSize(size[0]*.8/s.renderer.getPixelRatio(),size[1]*.8/s.renderer.getPixelRatio(),false)},jump(){s.flight.position.x+=400},pause(){for(let i=0;i<60;i++)s.draw(1/60)}};
 const take=async(what,plain)=>{const l=[];s.clouds.crowd=plain?()=>0:crowd;const seen=[];
  await s.film(costs.places[n],40,60,(i)=>{if(i===33)events[what]();if(i>33){seen.push(!!s.clouds.sparing);made.clearRect(0,0,size[0],size[1]);made.drawImage(c,0,0);l.push(made.getImageData(0,0,c.width,c.height).data);if(i===34)(pics[what]||=[]).push(c.toDataURL('image/png'))}});s.clouds.crowd=crowd;s.renderer.setSize(size[0]/s.renderer.getPixelRatio(),size[1]/s.renderer.getPixelRatio(),false);return{l,seen}};
 for(const what in events){const a=await take(what,true),b=await take(what,false);rows[what]={sparing:[a.seen.join(),b.seen.join()],frames:a.l.map((p,k)=>{const q=b.l[k];let sum=0,far=0;for(let i=0;i<p.length;i+=4){const d=Math.max(Math.abs(p[i]-q[i]),Math.abs(p[i+1]-q[i+1]),Math.abs(p[i+2]-q[i+2]));sum+=d;if(d>12)far++}return[+(sum/p.length*4).toFixed(3),+(400*far/p.length).toFixed(3)]})}}
 return{rows,pics}};
window.losing=async(n)=>{const s=slice,g=s.renderer.getContext(),e=g.getExtension('WEBGL_lose_context'),c=s.renderer.domElement;await costs.hold(n);s.photograph();const before=s.grab();s.photograph();const again=s.grab();const gone=new Promise(r=>c.addEventListener('webglcontextlost',r,{once:true}));e.loseContext();await gone;await new Promise(r=>setTimeout(r,500));e.restoreContext();
 for(let k=0;k<600&&(g.isContextLost()||c.style.visibility==='hidden');k++)await new Promise(r=>setTimeout(r,100));const back=!g.isContextLost()&&c.style.visibility!=='hidden';await costs.hold(n);await new Promise(r=>setTimeout(r,2000));await costs.hold(n);s.photograph();return{back,before,again,after:s.grab()}};1`;
const keep = (key, url) => { const b = Buffer.from(url.split(',')[1], 'base64'); pictures.set(key, b); writeFileSync(path.join(out, key.replace(/[^a-z0-9.-]+/gi, '-') + '.png'), b); }, middle = (l) => { const s = [...l].sort((a, b) => a - b), k = s.length >> 1; return s.length % 2 ? s[k] : (s[k - 1] + s[k]) / 2; };
// Mean and largest difference in levels of 255, and the share of pixels, in hundredths, that lie over 4 and over 12 apart.
await judge.run(`window.data=async(k)=>{const i=new Image();i.src='/kept/'+k;await i.decode();const c=document.createElement('canvas');c.width=i.width;c.height=i.height;const x=c.getContext('2d',{willReadFrequently:true});x.drawImage(i,0,0);return x.getImageData(0,0,c.width,c.height).data};
window.flat=async(k)=>{const p=await data(k);for(let i=4;i<p.length;i++)if(p[i]!==p[i%4])return false;return true};
window.apart=async(a,b)=>{const p=await data(a),q=await data(b);let sum=0,most=0,four=0,twelve=0;for(let i=0;i<p.length;i+=4){let e=0;for(let c=0;c<3;c++){const d=Math.abs(p[i+c]-q[i+c]);sum+=d;if(d>e)e=d;}if(e>most)most=e;if(e>4)four++;if(e>12)twelve++;}const n=p.length/4;return{mean:+(sum/n/3).toFixed(3),most,over4:+(100*four/n).toFixed(3),over12:+(100*twelve/n).toFixed(3)}};true`);

for (let k = 0; k < rounds; k++) for (const v of k % 2 ? [...versions.keys()].reverse() : versions.keys()) {
  const name = versions[v]; try {
    const p = await open(`/v${v}/rebuild/picture/index.html?tier=${phone ? 'phone' : 'desktop'}`); let ready = false;
    for (const stop = Date.now() + 600000; Date.now() < stop && !ready;) { ready = await p.run('!!window.slice?.ready').catch(() => false); const broken = logs.find((l) => l.startsWith('exception')); if (broken) throw new Error(broken); await sleep(200); }
    if (!ready) throw new Error('the page was not ready in time'); await sleep(1500); await p.run(`import('/v${v}/tools/phone_costs_page.js').then(async(m)=>{window.costs=await m.setup(slice)})`);
    if (!flag('--no-times')) for (const n of k % 2 ? [...poses].reverse() : poses) {
      const r = await p.run(`(async()=>{const held=await costs.hold('${n}');await costs.frames(4,30);const r=await costs.frames(${count});r.settled=held.settled;return r})()`), list = r.gpu.length ? r.gpu : r.ms, row = (report.times[n] ||= {})[name] ||= { gpu: [], p95: [], wait: [], script: [], triangles: r.triangles, calls: r.calls }, s = [...list].sort((a, b) => a - b);
      row.gpu.push(+middle(list).toFixed(3)); row.p95.push(+s[Math.floor(s.length * .95)].toFixed(3)); row.wait.push(+middle(r.ms).toFixed(2)); row.script.push(+middle(r.cpu).toFixed(2)); row.triangles = r.triangles; row.calls = r.calls; row.size = await p.run('[slice.renderer.domElement.width,slice.renderer.domElement.height]'); if (!r.settled) row.unsettled = true;
      if (flag('--paced')) (row.paced ||= []).push(await p.run(`costs.paced('${n}',180).then(r=>[...r.frame.slice(0,2),r.over16])`));
    }
    if (k === 0 && v === versions.length - 1) {
      if (arg('--clear') || arg('--lost')) await p.run(CLEAR);
      for (const n of (arg('--clear') || '').split(',').filter(Boolean)) { const c = await p.run(`clearing('${n}')`); (report.clearing ||= {})[n] = c.rows; for (const w in c.pics) c.pics[w].forEach((u, i) => keep(`clear-${n}-${w}-${i ? 'kept' : 'walked'}`, u)); for (const w in c.rows) { const most = Math.max(...c.rows[w].frames.map((f) => f[0])), ok = most < 1; if (!ok) failed = true; console.log(ok ? 'PASS' : 'FAIL', 'first frames after', w, n, JSON.stringify(c.rows[w])); } }
      for (const n of (arg('--lost') || '').split(',').filter(Boolean)) { const c = await p.run(`losing('${n}')`); keep(`lost-${n}-before`, c.before); keep(`lost-${n}-again`, c.again); keep(`lost-${n}-after`, c.after); const r = await judge.run(`apart('lost-${n}-before','lost-${n}-after')`), same = await judge.run(`apart('lost-${n}-before','lost-${n}-again')`), ok = c.back && r.mean < 1; (report.lostContext ||= {})[n] = { back: c.back, apart: r, itself: same }; if (!ok) failed = true; console.log(ok ? 'PASS' : 'FAIL', 'context lost and back', n, JSON.stringify(report.lostContext[n])); }
    }
    if (arg('--fly')) { const f = await p.run(`slice.fly(${+arg('--fly')},{path:'hard'})`); (report.flown[name] ||= []).push({ median: f.median, p95: f.p95, p99: f.p99, legs: f.legs, over16: f.over16, over50: f.over50 }); console.log('flown', name, JSON.stringify(report.flown[name].at(-1))); }
    // The still views come in the first two rounds, so that one version is also held against itself; the films in the first.
    if (!flag('--no-pictures') && k < 2 && (k === 0 || v === 0)) for (const n of poses) { await p.run(`costs.hold('${n}')`); keep(`${n}--${v}${k ? '-again' : ''}`, await p.run('slice.photograph(),slice.grab()')); }
    if (k < 1) for (const n of films) { await p.run(`(async()=>{window.strip=[];const c=slice.renderer.domElement;await slice.film(costs.places['${n}'],40,60,(i)=>{if(i>=34)strip.push(c.toDataURL('image/png'))})})()`); for (let i = 0; i < 6; i++) keep(`${n}-film-${i}--${v}`, await p.run(`strip[${i}]`)); }
    if (await p.run('slice.renderer.getContext().isContextLost()')) throw new Error('the graphics context was lost, so what was taken here is worth nothing');
    await p.close(); console.log('round', k + 1, name, own[v]); save();
  } catch (e) { failed = true; console.log('FAIL', name, String(e.stack || e).slice(0, 1500)); save(); }
}
for (const n in report.times) { const a = report.times[n][versions[0]]; for (const v of versions) { const b = report.times[n][v]; if (b) console.log(n.padEnd(10), v.padEnd(24), 'gpu', JSON.stringify(b.gpu), '95th', JSON.stringify(b.p95), 'wait', JSON.stringify(b.wait), 'script', JSON.stringify(b.script), b.paced ? 'paced ' + JSON.stringify(b.paced) : '', b.size.join('x'), b.triangles, b.calls, a && b !== a ? 'saves ' + (middle(a.gpu) - middle(b.gpu)).toFixed(2) : '', b.unsettled ? 'UNSETTLED' : ''); } }
if (!flag('--no-pictures')) for (const n of poses) for (let v = 0; v < versions.length; v++) { const other = v ? `${n}--${v}` : `${n}--0-again`; if (!pictures.has(other) || !pictures.has(`${n}--0`)) continue; const r = await judge.run(`apart('${n}--0','${other}')`); (report.apart[n] ||= {})[v ? versions[v] : 'itself'] = r; console.log('apart', n.padEnd(10), (v ? versions[v] : 'itself').padEnd(24), JSON.stringify(r)); }
// How far each frame of a film lies from the one before it: a version that crawls or shimmers lies further.
for (const n of films) for (let v = 0; v < versions.length; v++) { if (!pictures.has(`${n}-film-5--${v}`)) continue; const step = [], off = []; for (let i = 0; i < 6; i++) { if (i) step.push(await judge.run(`apart('${n}-film-${i - 1}--${v}','${n}-film-${i}--${v}')`)); if (v) off.push(await judge.run(`apart('${n}-film-${i}--0','${n}-film-${i}--${v}')`)); } const of = (l) => l.length ? { mean: +(l.reduce((s, r) => s + r.mean, 0) / l.length).toFixed(3), over12: +(l.reduce((s, r) => s + r.over12, 0) / l.length).toFixed(3) } : null; (report.flicker[n] ||= {})[versions[v]] = { step: of(step), off: of(off) }; console.log('film', n.padEnd(10), versions[v].padEnd(24), 'frame to frame', JSON.stringify(of(step)), 'from the first version', JSON.stringify(of(off))); }
for (const k of pictures.keys()) if (await judge.run(`flat('${k}')`)) { failed = true; console.log('FAIL', k, 'is one flat colour'); }
save(); const bad = logs.filter((l) => /^(error|exception)|shader|INVALID/i.test(l)); console.log(report.gpu, failed || bad.length ? 'FAIL ' + bad.slice(0, 5).join('\n') : 'PASS', JSON.stringify(lost.slice(0, 5))); end(failed || bad.length ? 1 : 0);
