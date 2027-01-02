// Compare the first press with an identically staged pass without firing.
// node tools/qa_launch.mjs --tier desktop --runs 3 --out out/launch
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { openGame } from './game_page.mjs';
const args = process.argv.slice(2), flag = (n, d = null) => { const i = args.indexOf(n); return i < 0 ? d : args[i + 1]; };
const out = path.resolve(flag('--out', 'out/zz-first')), phone = flag('--tier', 'phone') === 'phone'; mkdirSync(out, { recursive: true });
const runs=Number(flag('--runs',3)), sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const BEFORE = `for(const type of ['deviceorientation','devicemotion'])addEventListener(type,(e)=>{if(e.isTrusted)e.stopImmediatePropagation()},true)`;
const modes=['idle','one','six'];
for(let n=0;n<runs;n++) for(let i=0;i<3;i++){
  const kind=modes[(i+n)%3];
  const record = [], hear = (m) => { if (m.method === 'Tracing.dataCollected') for (const e of m.params.value) record.push(e); if (m.method === 'Tracing.tracingComplete') record.done?.(); };
  const g = await openGame({ phone, live: true, before: BEFORE, hear, over: flag('--over'), card: flag('--card') }), { run, send } = g;
  await sleep(2500);
  const single = kind === 'one';
  await run(`range.engagement.salvo=${!single};document.getElementById('start').click();1`); await sleep(1500);
  // Over the range with the targets ahead, as a pass stands: six in the circle by bringing the far one in among the others.
  await run(`(()=>{const r=range,f=r.flight,V=r.camera.position.constructor;if(!r.touch){r.input.virtualLock=true;r.input.setPaused(false)}const t=r.targets[5],c=r.effects.convoy;c.movers=c.movers.filter((m)=>m.target!==t);t.position.set(-900,r.targets[0].position.y,-4250);t.mesh.position.copy(t.position);
    f.position.set(-960,400,-1900);f.velocity.set(0,0,-190);f.attitude.identity();f.setThrottle(.7);f.spool=.7;f.gear=false;f.onGround=f.grounded=false;f.airborneTime=30;r.engagement.agm=0;r.input.worldAim=new V(0,0,-1);return 1})()`);
  await sleep(1500);
  const at = await run(`(()=>{const b=document.getElementById('bombButton').getBoundingClientRect();return{x:b.left+b.width/2,y:b.top+b.height/2}})()`);
  await run(`window.__f=[];(()=>{const go=()=>{__f.push(performance.now());if(__f.length<4000)requestAnimationFrame(go)};requestAnimationFrame(go)})();1`);
  await g.browser('Tracing.start', { transferMode: 'ReportEvents', traceConfig: { recordMode: 'recordAsMuchAsPossible', includedCategories: ['toplevel', 'gpu', 'blink.user_timing'], excludedCategories: ['*'] } });
  await sleep(400);
  const boxed = await run('range.engagement.boxed.length');
  const press = await run("performance.mark('press'),performance.now()");
  if (kind==='idle') await sleep(60);
  else if (phone) { await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ id: 1, ...at }] }); await sleep(60); await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); }
  else await run('range.dropBomb();1');
  await sleep(1500);
  const done = new Promise((f) => { record.done = f; }); await g.browser('Tracing.end'); await Promise.race([done, sleep(60000)]);
  const r = await run(`(()=>{let longest=0,when=0;for(let i=1;i<__f.length;i++){const s=__f[i-1]-${press};if(s<-20||s>1000)continue;const gap=__f[i]-__f[i-1];if(gap>longest){longest=gap;when=s}}return{longest:+longest.toFixed(1),at:Math.round(when),flying:range.effects.bombs.length}})()`);
  const mark = record.find((e) => e.name === 'press'), t0 = mark?.ts ?? 0;
  const near = (name, least = 0) => record.filter((e) => e.name === name && e.ph === 'X' && t0 && e.ts - t0 > -20000 && e.ts - t0 < 1000000 && e.dur > least).map((e) => [Math.round((e.ts - t0) / 1000), Math.round(e.dur / 1000)]);
  const built = near('DawnPlatformImpl::RunWorkerTask'), whole = record.filter((e) => e.name === 'DawnPlatformImpl::RunWorkerTask').length;
  const spent = await run('6-range.flight.bombs');
  const frames = await run('window.__f');
  const gaps=frames.slice(1).map((v,i)=>[frames[i]-press,v-frames[i]]).filter(([t])=>t>=-20&&t<=1000).map(([,d])=>d).sort((a,b)=>a-b);
  const q=p=>+gaps[Math.floor(p*gaps.length)]?.toFixed(1);
  const long = record.filter(e=>e.dur>100000 && e.ts>=t0-20000 && e.ts<t0+1e6).map(e=>[e.name,e.args?.src_file,Math.round(e.dur/1000)]);
  const errors=g.logs.filter(l=>/^(error|assert)/.test(l)).concat(g.missing);
  console.log(JSON.stringify({kind,n,boxed,spent,frames:gaps.length,p50:q(.5),p95:q(.95),...r,built:built.length,inTrace:whole,long:long.slice(0,12),errors}));
  writeFileSync(path.join(out,kind+'-'+n+'.json'),JSON.stringify(record.filter(e=>e.ph!=='X'||e.dur>2000)));
  if(!n&&!i)console.log(g.gpu);
  await g.close();
  if(!mark||!gaps.length||errors.length||spent!==({idle:0,one:1,six:6})[kind])throw Error('Incomplete sample: '+kind);
}
process.exit(0);
