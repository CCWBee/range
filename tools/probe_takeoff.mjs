// What holds the first take-off up. Each run is a fresh page: ENTER, then full power down the runway, with every frame's gap written
// down beside what changed in it. `draws` waits for the graphics card after every draw and names the slow ones; it is slow itself.
//   node tools/probe_takeoff.mjs [--tier phone] [--runs plain,dry,draws,unfinished] [--angle d3d11]      browser job
import { openGame } from './game_page.mjs';

const args = process.argv.slice(2), arg = (n, d) => { const i = args.indexOf(n); return i < 0 ? d : args[i + 1]; }, phone = arg('--tier') === 'phone', sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const WATCH = `(()=>{const P=range.view.picture,F=P.finish,f=range.flight,seen=()=>({kmh:Math.round(f.velocity.length()*3.6),reheat:+f.reheat.toFixed(2),ratio:+range.renderer.getPixelRatio().toFixed(2),passes:Object.values(F.passes).map(m=>m.id).join(),programs:range.renderer.info.programs.map(p=>p.id).join(),textures:range.renderer.info.memory.textures,shapes:range.renderer.info.memory.geometries,script:+P.cost.scene.toFixed(1),land:+P.cost.land.toFixed(1)});
 window.__long=[];new PerformanceObserver(l=>{for(const e of l.getEntries())__long.push(Math.round(e.duration))}).observe({entryTypes:['longtask']});
 window.__gaps=[];let last=performance.now(),was=seen();const tick=()=>{const t=performance.now(),now=seen(),d=t-last;if(d>70){const change={};for(const k in now)if(now[k]!==was[k])change[k]=k==='passes'||k==='programs'?now[k].split(',').filter(x=>!was[k].split(',').includes(x)):[was[k],now[k]];__gaps.push({ms:Math.round(d),at:now.kmh,reheat:now.reheat,script:now.script,change})}last=t;was=now;requestAnimationFrame(tick)};requestAnimationFrame(tick);return 1})()`;
// Waits for the card after each draw. A program is told by the first words of its own part of the shader and by what it draws.
const DRAWS = `(()=>{const gl=range.renderer.getContext();window.__slow=[];for(const n of ['drawElements','drawArrays','drawElementsInstanced','drawArraysInstanced','texSubImage2D','texImage2D','texStorage2D','compressedTexSubImage2D','bufferData','generateMipmap','linkProgram','blitFramebuffer','clear']){const real=gl[n];gl[n]=function(...a){const t=performance.now(),r=real.apply(gl,a);gl.finish();const ms=performance.now()-t;if(ms>60){const p=gl.getParameter(gl.CURRENT_PROGRAM),s=p&&(gl.getAttachedShaders(p)||[]).map(x=>gl.getShaderSource(x)||'').find(x=>/gl_FragColor|pc_fragColor/.test(x))||'';__slow.push({call:n,ms:Math.round(ms),reheat:range.flight.reheat,args:a.filter(x=>typeof x==='number'),code:s.slice(-260)})}return r}}return 1})()`;

for (const kind of arg('--runs', 'plain,dry,draws,unfinished').split(',')) {
  const g = await openGame({ phone, angle: arg('--angle', 'd3d11'), live: true, query: kind === 'unfinished' ? '&finish=off' : '' }), { run, send } = g;
  await run(WATCH.replace('F.passes', '(F.passes||{})')); if (kind === 'draws') await run(DRAWS);
  await run("document.getElementById('start').click();1"); await sleep(400);
  if (!phone && !await run('range.input.locked')) for (const type of ['mousePressed', 'mouseReleased']) await send('Input.dispatchMouseEvent', { type, x: 800, y: 700, button: 'left', clickCount: 1 });
  await sleep(1500); await run('__gaps.length=__long.length=0;1');
  const lever = (t) => run(phone ? `range.touch.throttle=${t};1` : `range.flight.setThrottle(${t});1`); await lever(kind === 'dry' ? 1 : 1.12);
  for (const stop = Date.now() + (kind === 'draws' ? 60000 : 16000); Date.now() < stop && await run('range.flight.velocity.length()<75&&!range.flight.crashed');) await sleep(100);
  console.log(`== ${kind}`, g.gpu, JSON.stringify(await run('({gaps:__gaps,long:__long,slow:window.__slow||null,kmh:Math.round(range.flight.velocity.length()*3.6),reheat:range.flight.reheat,boot:range.bootTimes})'), null, 1)); await g.close();
}
process.exit(0);
