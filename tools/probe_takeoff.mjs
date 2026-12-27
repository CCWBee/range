// What holds the first take-off up. Each run is a fresh page: ENTER, then full power down the runway, with every long gap between two frames
// written down beside its time since ENTER, what changed in it and the calls to the graphics card that did not come back at once.
//   node tools/probe_takeoff.mjs [--tier phone] [--runs plain,dry,trace,draws,unfinished] [--starts 4] [--over DIR,...] [--out DIR] [--card "GTX 1660"] [--angle d3d11]      browser job
// `trace` also records the browser's own processes and names what each long task held. `draws` waits for the graphics card after every draw and
// names the slow ones; it is slow itself. With `--over` every start is done once from the tree and once from each folder, in turns.
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { openGame } from './game_page.mjs';

const args = process.argv.slice(2), arg = (n, d) => { const i = args.indexOf(n); return i < 0 ? d : args[i + 1]; }, phone = arg('--tier') === 'phone', sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const out = arg('--out'), overs = ['', ...(arg('--over', '') || '').split(',').filter(Boolean)], LIMIT = 100; if (out) mkdirSync(out, { recursive: true });
// Before the page's own scripts: how long each call to the card, and each call that starts the sound, keeps the page. Nothing waits that did not before.
const CALLS = `(()=>{const P=WebGL2RenderingContext.prototype,L=window.__calls=[],code=new Map(),last=new Map();let program=null;const src=P.shaderSource,att=P.attachShader;P.shaderSource=function(s,t){code.set(s,t);return src.call(this,s,t)};P.attachShader=function(p,s){const t=code.get(s)||'';if(!/gl_Position/.test(t))last.set(p,t);return att.call(this,p,s)};
 const over=(o,k,tag='')=>{const f=o[k];if(typeof f!=='function')return;o[k]=function(...a){if(k==='useProgram')program=a[0];const t=performance.now(),r=f.apply(this,a),ms=performance.now()-t;if(ms>8)L.push({at:t,ms:Math.round(ms),call:tag+k,args:a.filter(v=>typeof v==='number').slice(0,8),size:a.find(v=>v&&v.width)?.width,code:tag?undefined:(last.get(program)||'').replace(/[\\n ]+/g,' ').slice(-90)});return r}};
 for(const k of Object.getOwnPropertyNames(P)){const d=Object.getOwnPropertyDescriptor(P,k);if(typeof d.value==='function'&&k!=='constructor'&&k!=='shaderSource'&&k!=='attachShader')over(P,k)}
 if(window.AudioContext){const C=AudioContext;window.AudioContext=function(...a){const t=performance.now(),c=new C(...a),ms=performance.now()-t;if(ms>8)L.push({at:t,ms:Math.round(ms),call:'new AudioContext'});for(const k of ['createPanner','createBuffer','createOscillator','createGain','createBufferSource','resume'])over(c,k,'sound: ');return c}}})();`;
const WATCH = `(()=>{const P=range.view.picture,F=P.finish,f=range.flight,seen=()=>({kmh:Math.round(f.velocity.length()*3.6),reheat:+f.reheat.toFixed(2),ratio:+range.renderer.getPixelRatio().toFixed(2),passes:Object.values(F.passes||{}).map(m=>m.id).join(),programs:range.renderer.info.programs.map(p=>p.id).join(),textures:range.renderer.info.memory.textures,shapes:range.renderer.info.memory.geometries,tiles:P.land.loaded,script:+P.cost.scene.toFixed(1),land:+P.cost.land.toFixed(1)});
 window.__long=[];new PerformanceObserver(l=>{for(const e of l.getEntries())__long.push([Math.round(e.startTime-(window.__enter||e.startTime)),Math.round(e.duration)])}).observe({entryTypes:['longtask']});
 document.getElementById('start').addEventListener('click',()=>{window.__enter=performance.now();performance.mark('enter')},{capture:true});
 window.__gaps=[];window.__every=[];let last=performance.now(),was=seen();const tick=()=>{const t=performance.now(),now=seen(),d=t-last;if(window.__enter){__every.push(d);if(d>70){const change={};for(const k in now)if(now[k]!==was[k])change[k]=k==='passes'||k==='programs'?now[k].split(',').filter(x=>!was[k].split(',').includes(x)):[was[k],now[k]];__gaps.push({since:Math.round(last-__enter),ms:Math.round(d),at:now.kmh,reheat:now.reheat,script:now.script,change,held:__calls.filter(c=>c.at>=last-2&&c.at<t).map(c=>({...c,at:Math.round(c.at-__enter)}))})}}last=t;was=now;requestAnimationFrame(tick)};requestAnimationFrame(tick);return 1})()`;
// Waits for the card after each draw. A program is told by the first words of its own part of the shader and by what it draws.
const DRAWS = `(()=>{const gl=range.renderer.getContext();window.__slow=[];for(const n of ['drawElements','drawArrays','drawElementsInstanced','drawArraysInstanced','texSubImage2D','texImage2D','texStorage2D','compressedTexSubImage2D','bufferData','generateMipmap','linkProgram','blitFramebuffer','clear']){const real=gl[n];gl[n]=function(...a){const t=performance.now(),r=real.apply(gl,a);gl.finish();const ms=performance.now()-t;if(ms>60){const p=gl.getParameter(gl.CURRENT_PROGRAM),s=p&&(gl.getAttachedShaders(p)||[]).map(x=>gl.getShaderSource(x)||'').find(x=>/gl_FragColor|pc_fragColor/.test(x))||'';__slow.push({call:n,ms:Math.round(ms),reheat:range.flight.reheat,args:a.filter(x=>typeof x==='number'),code:s.slice(-260)})}return r}}return 1})()`;

// The browser's own record: every task over 50 ms after ENTER in any of its processes, with what it spent the time in, longest first.
const KINDS = ['toplevel', 'gpu', 'gpu.angle', 'viz', 'v8', 'blink', 'blink.user_timing', 'devtools.timeline', 'webaudio', 'disabled-by-default-v8.gc', 'disabled-by-default-v8.cpu_profiler'];
function told(events) {
  const names = new Map(), enter = events.find((e) => e.name === 'enter' && /user_timing/.test(e.cat))?.ts; if (!enter) return { error: 'no mark in the record', events: events.length };
  for (const e of events) if (e.ph === 'M' && (e.name === 'thread_name' || e.name === 'process_name')) names.set(`${e.name}:${e.pid}:${e.name === 'thread_name' ? e.tid : ''}`, e.args.name);
  const threads = new Map(), profile = new Map();
  for (const e of events) {
    if (e.ph === 'X' && e.dur > 3000 && e.ts + e.dur > enter) { const k = `${e.pid}:${e.tid}`; if (!threads.has(k)) threads.set(k, []); threads.get(k).push(e); }
    if (e.name !== 'Profile' && e.name !== 'ProfileChunk') continue;
    const k = `${e.pid}:${e.id}`, p = profile.get(k) || { nodes: new Map(), at: 0, list: [] }, d = e.args.data; profile.set(k, p); if (e.name === 'Profile') { p.at = d.startTime; continue; }
    for (const n of d.cpuProfile?.nodes || []) p.nodes.set(n.id, n); (d.cpuProfile?.samples || []).forEach((s, i) => { p.at += d.timeDeltas[i]; p.list.push([p.at, s]); });
  }
  const ms = (us) => +(us / 1000).toFixed(1), rows = [], top = (o, n) => Object.entries(o).sort((a, b) => b[1] - a[1]).slice(0, n).map(([w, v]) => `${ms(v)} ${w}`);
  const where = (c) => c ? `${c.functionName || '?'} ${(c.url || '').split('/').slice(-2).join('/')}:${(c.lineNumber ?? 0) + 1}` : '?';
  for (const [k, list] of threads) {
    const [pid] = k.split(':'), who = `${names.get(`process_name:${pid}:`) || pid} / ${names.get(`thread_name:${k}`) || k}`; list.sort((a, b) => a.ts - b.ts || b.dur - a.dur);
    let end = 0; for (const e of list) {
      if (e.dur < 50000 || e.ts < enter || e.ts < end || /ThreadController active|ThreadPool_RunTask|Wait/.test(e.name)) continue; end = e.ts + e.dur;
      const within = {}, code = {}; for (const i of list) if (i !== e && i.ts >= e.ts && i.ts + i.dur <= end + 50) within[i.name] = Math.max(within[i.name] || 0, i.dur);
      if (/CrRendererMain/.test(who)) for (const p of profile.values()) { let was = null; for (const [at, s] of p.list) { if (was !== null && at > e.ts && at <= end) { const w = where(p.nodes.get(s)?.callFrame); code[w] = (code[w] || 0) + at - was; } was = at; } }
      rows.push({ who, since: ms(e.ts - enter), ms: ms(e.dur), task: e.name, args: JSON.stringify(e.args).slice(0, 160), within: top(within, 10), code: top(code, 8) });
    }
  }
  return rows.sort((a, b) => a.since - b.since).slice(0, 40);
}

const all = []; let wrong = false;
for (let start = 0; start < +arg('--starts', 1); start++) for (const kind of arg('--runs', 'plain,dry,draws,unfinished').split(',')) for (const over of start % 2 ? [...overs].reverse() : overs) {
  const record = [], hear = (m) => { if (m.method === 'Tracing.dataCollected') for (const e of m.params.value) record.push(e); if (m.method === 'Tracing.tracingComplete') record.done?.(); };
  const g = await openGame({ phone, angle: arg('--angle', 'd3d11'), live: true, before: CALLS, card: arg('--card'), over: over || null, query: (kind === 'unfinished' ? '&finish=off' : '') + arg('--query', ''), hear }), { run, send } = g;
  // The start screen first, where next to nothing is drawn: stops there are the machine's own.
  await sleep(3000); const before = await run(`new Promise(done=>{const from=performance.now(),l=[];let last=from;const go=t=>{t=performance.now();if(t-last>70)l.push(Math.round(last-from)+':'+Math.round(t-last));last=t;t-from<6000?requestAnimationFrame(go):done(l)};requestAnimationFrame(go)})`); console.log('before ENTER', over || 'tree', 'stops over 70 ms in 6 s:', before.join(' ') || 'none');
  await run(WATCH); if (kind === 'draws') await run(DRAWS);
  if (kind === 'trace') await g.browser('Tracing.start', { transferMode: 'ReportEvents', traceConfig: { recordMode: 'recordAsMuchAsPossible', includedCategories: KINDS, excludedCategories: ['*'] } });
  await run("document.getElementById('start').click();1"); await sleep(400);
  if (!phone && !await run('range.input.locked')) for (const type of ['mousePressed', 'mouseReleased']) await send('Input.dispatchMouseEvent', { type, x: 800, y: 700, button: 'left', clickCount: 1 });
  await sleep(600);
  const lever = (t) => run(phone ? `range.touch.throttle=${t};1` : `range.flight.setThrottle(${t});1`); await lever(kind === 'dry' ? 1 : 1.12);
  for (const stop = Date.now() + (kind === 'draws' ? 60000 : 20000); Date.now() < stop && await run('range.flight.velocity.length()<75&&!range.flight.crashed');) await sleep(100);
  const r = await run('(()=>{const e=[...__every].sort((a,b)=>a-b);return{longest:Math.round(e.at(-1)),middle:+e[e.length>>1].toFixed(1),frames:e.length,gaps:__gaps,long:__long,slow:window.__slow,kmh:Math.round(range.flight.velocity.length()*3.6),boot:range.bootTimes}})()');
  if (kind === 'trace') { const done = new Promise((f) => { record.done = f; }); await g.browser('Tracing.end'); await Promise.race([done, sleep(60000)]); r.told = told(record); if (out) writeFileSync(path.join(out, `trace-${start}${over ? '-over' : ''}.json`), JSON.stringify(record.filter((e) => e.ph !== 'X' || e.dur > 1000))); }
  console.log(`== ${start} ${kind} ${over || 'tree'}`, g.gpu, JSON.stringify(r)); all.push({ start, kind, from: over || 'tree', longest: r.longest, over100: r.gaps.filter((e) => e.ms > LIMIT).map((e) => `${e.ms} at ${e.since}`), kmh: r.kmh }); if (r.kmh < 250) wrong = true; await g.close();
}
console.log('SUMMARY', phone ? 'phone' : 'desktop'); for (const r of all) console.log(JSON.stringify(r)); if (out) writeFileSync(path.join(out, 'summary.json'), JSON.stringify(all, null, 1));
process.exit(wrong ? 1 : 0);
