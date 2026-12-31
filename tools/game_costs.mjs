// What the game's own page costs to run, beside tools/phone_costs.mjs, which times the picture alone.
//   node tools/game_costs.mjs --out DIR [--tier phone|desktop] [--do boot,named,fight,script,litter,idle] [--card "GTX 1660"] [--only "smoke off;..."] [--over DIR, an earlier version's files]
// boot: waits for shaders, uploads and files before ENTER. named: every picture, target and shape on the card by name. fight: a MiG's kill in the hit camera and a burning
// vehicle close by, part by part. script and litter: 600 frames of a real climb, milliseconds and bytes by function. idle: what is done each second on the start screen,
// in flight, paused, and with the tab hidden. Browser job. With --card nothing is timed on any other graphics card.
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { openGame } from './game_page.mjs';
import { watch } from './phone_costs_page.js';

const arg = (n, d) => { const i = process.argv.indexOf(n); return i > -1 ? process.argv[i + 1] : d; }, sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const phone = arg('--tier', 'desktop') === 'phone', out = path.resolve(arg('--out', 'out/game-costs')), jobs = arg('--do', 'boot,named,fight,script,litter,idle').split(','), card = arg('--card'); mkdirSync(out, { recursive: true });
const size = phone ? { width: 932, height: 430, dsf: 1.5 } : { width: 1920, height: 1080, dsf: 1 }, report = { tier: phone ? 'phone' : 'desktop', size }; let failed = false;
const say = (k, v) => { report[k] = v; writeFileSync(path.join(out, 'report.json'), JSON.stringify(report, null, 1)); console.log(k, JSON.stringify(v)); };
const attempt = async (what, f) => { try { await f(); } catch (e) { failed = true; console.log('FAIL', what, String(e.stack || e).slice(0, 900)); } };
const open = async (o = {}) => { const g = await openGame({ phone, size, card, over: arg('--over') || null, ...o }); report.gpu = g.gpu; return g; };
const kindOf = (f) => /\.tile$/.test(f) ? 'ground tiles' : f.includes('/pave/') ? 'pavement pages' : f.includes('finish/materials') ? 'surface sets' : /assets.enemies|mig15|mi24|tu95/.test(f) ? 'enemies' : f.includes('landmarks_') ? 'landmarks' : f.endsWith('.js') ? 'scripts' : f;
const seat = 'range.input.virtualLock=true;range.input.setPaused(false);range.touch?.enter?.();';

// The picture's switches work on `slice`, so the game's picture is given that shape. A scene is flown to by the game itself and then held, eye and all, as the hit camera holds it.
const STAGE = `window.ready=async()=>{const r=range,P=r.view.picture,F=r.view.fight,theirs=new Set(),look=(o,deep)=>{if(!o||typeof o!=='object'||deep>4||ArrayBuffer.isView(o))return;if(o.isObject3D){theirs.add(o);return}if(o.isMaterial||o.isTexture||o.isBufferGeometry||o===P||o===F.game||o===F.models)return;for(const v of o instanceof Map?o.values():Object.values(o))look(v,deep+1)};for(const k of ['enemies','bodies','smoke','flames','glints','burns','pieces'])look(F[k],0);
 let clock=100;const slice=window.slice={...P,theirs,still:true,flight:r.flight,camera:r.camera,draw:(dt=1/60)=>r.view.draw({dt,elapsed:clock,flight:r.flight,camera:r.camera,stepped:false,lag:0,hitFlash:0}),grab:(t,q)=>{slice.draw();return P.renderer.domElement.toDataURL(t,q)},pose:async(n)=>{if(window.__staged!==n){await window.__stage(n);window.__staged=n}return{settled:await P.settle(20000)}}};slice.land=P.land;
 const m=await import('/tools/phone_costs_page.js');window.costs=await m.setup(slice);return costs.found};
window.__stage=async(n)=>{const r=range,f=r.flight,V=r.camera.position.constructor,F=r.view.fight,E=r.engagement,step=(k=1)=>{for(let i=0;i<k;i++){window.__watch?.();r.renderOnce(1/60)}},place=(p,d,s)=>{f.position.copy(p);f.velocity.copy(d).multiplyScalar(s);f.attitude.setFromUnitVectors(new V(0,0,-1),d);r.input.worldAim=d.clone();r.aircraft.update(0,f)};
 window.__watch=null;if(r.input.running)r.returnToMenu();r.touch?.enter();r.stage('cloud');r.input.devCamera=false;r.input.devPosition=null;r.input.keys.clear();r.input.virtualLock=true;r.input.setPaused(false);E.update(1/120,f,null);
 if(n==='smoke'){const pad=r.targets.find(t=>!t.ship);place(pad.position.clone().add(new V(1500,700,1500)),new V(0,0,-1),200);window.__watch=()=>{const at=pad.position.clone().add(new V(0,3,0)),p=at.clone().add(new V(17,6,13)),d=at.sub(p).normalize();r.input.devCamera=true;(r.input.devPosition||=new V()).copy(p);r.input.devLook={x:Math.atan2(-d.x,-d.z),y:Math.asin(d.y)}};step(60);await r.view.picture.settle(20000);r.detonate('brimstone',pad.position.clone());step(60);return}
 const t=E.airTargets[0],along=()=>t.velocity.clone().normalize(),behind=()=>place(t.position.clone().addScaledVector(along(),-1500).add(new V(0,60,0)),along(),240);behind();f.throttle=f.spool=.9;step(20);behind();Object.assign(E.seeker,{enabled:true,warm:1,dwell:1,target:t,locked:true});if(r.touch)r.touch.fire('seeker');else{E.launch(f);r.input.keys.add('KeyU')}
 const w=r.effects.lastMunition;if(!w)throw new Error('nothing released: '+E.notice);let k=0;while(!w.expired&&k++<2400)step();if(!t.destroyed)throw new Error('it was not hit');step(30)};1`;

// ---- before ENTER, counted and named ----
if (jobs.includes('boot') || jobs.includes('named')) await attempt('boot', async () => {
  const g = await open({ before: `(${watch})();window.__long=[];new PerformanceObserver(l=>{for(const e of l.getEntries())__long.push([Math.round(e.startTime),Math.round(e.duration)])}).observe({entryTypes:['longtask']});`, flags: ['--enable-precise-memory-info'] });
  const late = new Set(await g.run(`performance.getEntriesByType('resource').filter(e=>e.startTime>(range.bootTimes?.fetched??1e9)-1).map(e=>new URL(e.name).pathname.slice(1))`)); // asked for once the game could be entered
  const bytes = {}; let total = 0; for (const [f, n] of Object.entries(g.bytes)) { if (late.has(f.split(path.sep).join('/'))) continue; const e = bytes[kindOf(f)] ||= [0, 0]; e[0]++; e[1] += n; total += n; }
  say('bytes', { total, by: Object.entries(bytes).sort((a, b) => b[1][1] - a[1][1]).slice(0, 45) });
  say('boot', await g.run(`(()=>{const by={},w=watched;for(const s of w.slow){const k=/Program|Shader|Uniform/i.test(s.call)?'shaders: '+s.call:s.call;const e=by[k]||=[0,0,0];e[0]++;e[1]=Math.round(e[1]+s.ms);e[2]=Math.max(e[2],s.ms)}
   const progs=w.slow.filter(s=>/Program|Shader|Uniform|^draw/.test(s.call)).sort((a,b)=>b.ms-a.ms).slice(0,16).map(s=>[s.at,s.call,Math.round(s.ms),s.program.slice(-60)]),r=performance.getEntriesByType('resource');
   return {times:range.bootTimes,ready:Math.round(performance.now()-1200),waits:Object.entries(by).sort((a,b)=>b[1][1]-a[1][1]),longest:progs,long:{n:__long.length,ms:__long.reduce((n,l)=>n+l[1],0),worst:[...__long].sort((a,b)=>b[1]-a[1]).slice(0,12)},files:{n:r.length,last:Math.round(Math.max(...r.map(e=>e.responseEnd))),late:r.sort((a,b)=>b.responseEnd-a.responseEnd).slice(0,8).map(e=>[Math.round(e.startTime),Math.round(e.responseEnd),e.name.split('/').pop()])},made:w.made,programs:w.programs}})()`));
  await g.run(STAGE); await g.run('ready()'); const m = await g.run('costs.memory()'); say('memory', { textureMB: m.textureMB, renderbufferMB: m.renderbufferMB, bufferMB: m.bufferMB, peakMB: m.peakMB }); say('named', m.named); say('shapes', m.shapes); say('images', m.images);
  await g.send('HeapProfiler.enable'); await g.send('HeapProfiler.collectGarbage'); say('heap', await g.send('Runtime.getHeapUsage')); await g.close();
});

// ---- the fight, part by part ----
if (jobs.includes('fight')) await attempt('fight', async () => {
  const g = await open(); await g.run(STAGE); say('found', await g.run('ready()')); report.fight = [];
  for (const n of ['smoke', 'kill']) await attempt(n, async () => {
    const only = arg('--only'), r = await g.run(`costs.costs('${n}',{count:${+arg('--count', 30)},rounds:${+arg('--rounds', 2)},warm:8,only:${JSON.stringify(only ? only.split(';') : null)}})`);
    writeFileSync(path.join(out, `pose-${n}.jpg`), Buffer.from((await g.run("slice.grab('image/jpeg',.9)")).split(',')[1], 'base64')); say(`fight ${n}`, { whole: r.whole, drift: r.drift, rows: Object.fromEntries(Object.entries(r.rows).map(([k, v]) => [k, [v.saves, v.between, v.gpu, v.fewerTriangles]])) });
    say(`fight ${n} split`, await g.run(`costs.split('${n}',60)`)); say(`fight ${n} over`, await g.run(`costs.overdraw('${n}')`)); say(`fight ${n} paced`, [await g.run(`costs.paced('${n}',180)`), await g.run(`costs.paced('${n}',180)`)]);
  });
  await g.close();
});

// ---- the page's own work in a real climb: its loop's `tick`, driven at an even sixty with nothing of this tool in the frame ----
const FLY = `window.__fly=async(n,wait)=>{const r=range,g=r.renderer.getContext(),px=new Uint8Array(4);let at=performance.now()+1e6;const ms=[],heap=[];let was=0;const bell=new MessageChannel();let woken;bell.port1.onmessage=()=>woken();
 for(let i=0;i<n;i++){const t=performance.now();at+=1000/60;r.tick(at);if(wait)ms.push(performance.now()-t);g.readPixels(0,0,1,1,g.RGBA,g.UNSIGNED_BYTE,px);if(wait){const h=performance.memory.usedJSHeapSize;heap.push(h-was);was=h}await new Promise(r=>{woken=r;bell.port2.postMessage(0)})}
 const q=(l,k)=>[...l].sort((a,b)=>a-b)[l.length*k|0],up=heap.slice(1).filter(v=>v>=0);return{n,height:Math.round(r.flight.position.y),crashed:r.flight.crashed||null,ms:wait&&[q(ms,.5),q(ms,.95),q(ms,.999)].map(v=>+v.toFixed(2)),heapKB:wait&&Math.round(up.reduce((a,b)=>a+b,0)/up.length/1024),cleared:heap.slice(1).filter(v=>v<0).length}};1`;
const flying = async (g) => { await g.run(`range.start();range.stage('takeoff');${seat}1`); await g.run(FLY); await g.run('__fly(240,false)'); };
const table = (rows, n, k) => Object.entries(rows).sort((a, b) => b[1] - a[1]).slice(0, 60).map(([w, v]) => [w, +(v / n).toFixed(k)]);
const where = (c) => `${c.functionName || '(unnamed)'} ${c.url.split('/').slice(-2).join('/')}:${c.lineNumber + 1}`;
if (jobs.includes('script')) await attempt('script', async () => {
  const g = await open({ flags: ['--enable-precise-memory-info'] }); await flying(g); say('frames', [await g.run('__fly(600,true)'), await g.run('__fly(300,true)')]);
  await g.send('Profiler.enable'); await g.send('Profiler.setSamplingInterval', { interval: 100 }); await g.send('Profiler.start'); const n = 600; await g.run(`__fly(${n},false)`);
  const { profile: p } = await g.send('Profiler.stop'), by = {}, files = {}, names = new Map(p.nodes.map((e) => [e.id, e.callFrame])); p.samples.forEach((s, i) => { const c = names.get(s), ms = p.timeDeltas[i] / 1000; by[where(c)] = (by[where(c)] || 0) + ms; const f = c.url.split('/').pop() || c.functionName; files[f] = (files[f] || 0) + ms; });
  say('script, ms a frame by function', table(by, n, 3)); say('script, ms a frame by file', table(files, n, 3)); await g.close();
});
if (jobs.includes('litter')) await attempt('litter', async () => {
  const g = await open(); await flying(g); await g.send('HeapProfiler.enable'); const n = 600;
  await g.send('HeapProfiler.startSampling', { samplingInterval: 2048, includeObjectsCollectedByMajorGC: true, includeObjectsCollectedByMinorGC: true }); await g.run(`__fly(${n},false)`);
  const { profile } = await g.send('HeapProfiler.stopSampling'), by = {}, files = {}, callers = {}; let total = 0;
  // A function of three.js or of the browser is charged to the nearest of the page's own functions as well.
  const walk = (e, own) => { const c = e.callFrame, k = where(c), ours = c.url && !/three\.module/.test(c.url) ? k : own; by[k] = (by[k] || 0) + e.selfSize; const f = c.url.split('/').pop() || '(browser)'; files[f] = (files[f] || 0) + e.selfSize; callers[ours] = (callers[ours] || 0) + e.selfSize; total += e.selfSize; for (const x of e.children) walk(x, ours); };
  walk(profile.head, '(none)'); const kb = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, v / 1024]));
  say('litter, KB a frame', +(total / 1024 / n).toFixed(1)); say('litter, KB a frame by function', table(kb(by), n, 2)); say('litter, KB a frame by file', table(kb(files), n, 2)); say('litter, KB a frame by the page\'s own caller', table(kb(callers), n, 2)); await g.close();
});

// ---- standing still ----
if (jobs.includes('idle')) await attempt('idle', async () => {
  const g = await open({ live: true, dropped: ['--disable-renderer-backgrounding'], before: `window.__draws=0;window.__asked=0;for(const k of ['drawElements','drawArrays','drawElementsInstanced','drawArraysInstanced']){const f=WebGL2RenderingContext.prototype[k];WebGL2RenderingContext.prototype[k]=function(...a){__draws++;return f.apply(this,a)}}{const f=requestAnimationFrame;window.requestAnimationFrame=(g)=>f.call(window,(t)=>{__asked++;g(t)})}` }), rows = [];
  await g.send('Emulation.setFocusEmulationEnabled', { enabled: false }); await g.send('Performance.enable');
  const cpu = async () => Object.fromEntries((await g.browser('SystemInfo.getProcessInfo')).processInfo.reduce((m, p) => m.set(p.type, (m.get(p.type) || 0) + p.cpuTime), new Map()));
  const load = (s) => new Promise((done) => { const l = [], c = spawn('nvidia-smi', ['--query-gpu=utilization.gpu,power.draw', '--format=csv,noheader,nounits', '-lms', '500']); c.on('error', () => {}); c.stdout.on('data', (d) => { for (const v of String(d).split('\n')) if (/\d+, /.test(v)) l.push(v.split(',').map(Number)); }); setTimeout(() => { c.kill(); const mean = (i) => +(l.reduce((n, v) => n + v[i], 0) / l.length).toFixed(1); done(l.length ? { percent: mean(0), watts: mean(1) } : null); }, s * 1000); });
  const look = async (name) => {
    await sleep(2500); const read = async () => ({ ...(await g.run('({draws:__draws,asked:__asked,frames:range.view.picture.finish.count,seen:document.visibilityState,paused:range.paused,size:[range.renderer.domElement.width,range.renderer.domElement.height].join("x")})')), m: Object.fromEntries((await g.send('Performance.getMetrics')).metrics.map((e) => [e.name, e.value])), cpu: await cpu(), at: Date.now() });
    const a = await read(), gpu = await load(8), b = await read(), s = (b.at - a.at) / 1000, r = { name, seen: b.seen, paused: b.paused, size: b.size, 'frames asked a second': +((b.asked - a.asked) / s).toFixed(1), 'draw calls a second': Math.round((b.draws - a.draws) / s), 'page ms a second': Math.round((b.m.TaskDuration - a.m.TaskDuration) / s * 1000), 'graphics process ms a second': Math.round(((b.cpu.GPU || 0) - (a.cpu.GPU || 0)) / s * 1000), 'all page processes ms a second': Math.round(((b.cpu.renderer || 0) - (a.cpu.renderer || 0)) / s * 1000), card: gpu };
    rows.push(r); say('idle', rows);
  };
  // Another tab put in front, and if that does not hide this one, the window put away.
  const hide = async () => { const { targetId } = await g.browser('Target.createTarget', { url: 'about:blank' }); await g.browser('Target.activateTarget', { targetId }); await sleep(1500); if (await g.run('document.visibilityState') === 'hidden') return () => g.browser('Target.closeTarget', { targetId }).then(() => g.browser('Target.activateTarget', { targetId: g.target })); await g.browser('Target.closeTarget', { targetId }); const { windowId } = await g.browser('Browser.getWindowForTarget', { targetId: g.target }); await g.browser('Browser.setWindowBounds', { windowId, bounds: { windowState: 'minimized' } }); await sleep(1500); return () => g.browser('Browser.setWindowBounds', { windowId, bounds: { windowState: 'normal' } }); };
  await look('start screen'); let show = await hide(); await look('start screen, tab hidden'); await show(); await sleep(1000);
  await g.run(`range.start();range.stage('takeoff');${seat}1`); await look('flying'); show = await hide(); await look('flying, tab hidden'); await show(); await sleep(1000);
  await g.run('range.input.setPaused(true);1'); await look('paused'); show = await hide(); await look('paused, tab hidden'); await show(); await g.close();
});
console.log(failed ? 'FAIL some of it did not run' : 'PASS'); process.exit(failed ? 1 : 0);
