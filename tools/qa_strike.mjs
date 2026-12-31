// Four bombs in one pass over the rebuilt page, with real keys, real touches and a pretended controller: each must hit a target of its
// own, and no target may be hit twice; with the keys also when the laser goes on only after the first is away. All the while the picture says where the
// next would land and which targets have a bomb on the way. Then the vehicles that drive, near to, with their wheels measured against the ground as this level draws it.
//   node tools/qa_strike.mjs --out DIR [--tier phone] [--over DIR, an earlier version's files, which must fail] [--parts strike,drive]
// Browser job. The clock is the tool's own, so a slow machine flies the same pass. The pictures are to be looked at.
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { openGame } from './game_page.mjs';

const args = process.argv.slice(2), flag = (n, d = null) => { const i = args.indexOf(n); return i < 0 ? d : args[i + 1]; };
const out = path.resolve(flag('--out', 'out/strike-page')), phone = flag('--tier') === 'phone', tier = phone ? 'phone' : 'desktop', parts = (flag('--parts') || 'strike,drive').split(','); mkdirSync(out, { recursive: true });
let failed = 0; const check = (name, ok, data = '') => { if (!ok) failed++; console.log(ok ? 'PASS' : 'FAIL', `${tier}: ${name}`, JSON.stringify(data).slice(0, 600)); }, sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const BEFORE = `(()=>{const pad={id:'Xbox Wireless Controller',index:0,connected:true,mapping:'standard',axes:[0,0,0,0],buttons:Array.from({length:17},()=>({pressed:false,value:0}))};let there=false;
  Object.defineProperty(navigator,'getGamepads',{configurable:true,value:()=>[there?pad:null,null,null,null]});window.__pad=pad;window.__there=(on)=>{there=on;dispatchEvent(new Event(on?'gamepadconnected':'gamepaddisconnected'));return true};
  for(const type of ['deviceorientation','devicemotion'])addEventListener(type,(e)=>{if(e.isTrusted)e.stopImmediatePropagation()},true)})()`;
const HELPERS = `var r=range,f=r.flight,V=r.camera.position.constructor;{const paint=requestAnimationFrame;window.requestAnimationFrame=(q)=>q.name==='loop'?0:paint(q)}
var clock=performance.now();window.__go=(seconds)=>{for(let n=Math.round(seconds*60);n>0;n--){r.tick(clock+=1000/60);for(const b of r.effects.bombs)__all.add(b)}return true};window.__all=new Set();
window.__pass=(height)=>{if(r.input.running)r.returnToMenu();r.touch?.enter();r.stage('cloud');r.input.keys.clear();r.input.virtualLock=true;r.input.setPaused(false);__all.clear();
  f.position.set(-960,height,-4170+2100+height*.5);f.velocity.set(0,0,-190);f.attitude.identity();f.setThrottle(.7);f.spool=.7;f.gear=false;r.input.worldAim=new V(0,0,-1);r.input.returningLook=false;return __go(.4)};
window.__landed=()=>[...__all].filter((b)=>b.strike).map((b)=>{const near=r.targets.map((t)=>({name:t.name,d:Math.hypot(t.position.x-b.strike.position.x,t.position.z-b.strike.position.z),drives:!!t.mover})).sort((p,q)=>p.d-q.d)[0];return{name:near.name,off:+near.d.toFixed(1),drives:near.drives}});
window.__marks=()=>[...document.querySelectorAll('.target-mark')].flatMap((g,i)=>{const t=r.targets[i],own=r.effects.bombs.some((b)=>b.target===t);return t?.kind==='ground'&&g.getAttribute('visibility')==='visible'?[{name:t.name,own,wears:g.children[3]?.getAttribute('visibility')==='inherit'}]:[]});
window.__said=()=>({bombs:f.bombs,impact:document.getElementById('bombAim').getAttribute('visibility')==='visible',sent:new Set(r.effects.bombs.map((b)=>b.target).filter(Boolean)).size,marked:__marks().filter((m)=>m.own&&m.wears).length});true`;

const g = await openGame({ phone, live: true, before: BEFORE, over: flag('--over'), size: phone ? { width: 844, height: 390, dsf: 2 } : { width: 1600, height: 900 } }); console.log(g.gpu);
const { run, send } = g, picture = async (name) => writeFileSync(path.join(out, `${tier}-${name}.png`), Buffer.from((await send('Page.captureScreenshot', { format: 'png' })).data, 'base64'));
const KEYS = { t: ['KeyT', 84], l: ['KeyL', 76], 2: ['Digit2', 50] }, key = async (k) => { for (const type of ['keyDown', 'keyUp']) await send('Input.dispatchKeyEvent', { type, key: k, code: KEYS[k][0], windowsVirtualKeyCode: KEYS[k][1] }); };
const tap = async (id) => { const b = await run(`(()=>{const b=document.getElementById('${id}').getBoundingClientRect();return{x:b.left+b.width/2,y:b.top+b.height/2}})()`), at = Date.now() / 1000; await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ id: 1, ...b }], timestamp: at }); await run('__go(1/60)'); await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [], timestamp: at + .06 }); await run('__go(1/60)'); };
const press = async (n) => { await run(`(()=>{Object.assign(__pad.buttons[${n}],{pressed:true,value:1});return __go(2/60)})()`); await run(`(()=>{Object.assign(__pad.buttons[${n}],{pressed:false,value:0});return __go(1/60)})()`); };
await run(HELPERS);
const settle = async () => { let last = -1, same = 0; for (let i = 0; i < 80 && same < 6; i++) { const n = await run('(()=>{for(let i=0;i<3;i++)r.renderOnce(0);return r.renderer.info.memory.textures*1e5+r.renderer.info.memory.geometries})()'); same = n === last ? same + 1 : 0; last = n; await sleep(90); } };

const WAYS = phone ? { cap: { drop: () => tap('bombButton') } } : { keys: { ready: async () => { await key('t'); await run('__go(1/60)'); if (await run("r.engagement.selected?.kind!=='ground'")) await run('r.engagement.selected=null;1'); await key('l'); await run('__go(1/60)'); }, drop: () => key('2') } };
if (!phone) { let first = true; WAYS.late = { ready: async () => { first = true; }, drop: async () => { await key('2'); if (first) { await run('__go(.3)'); await key('l'); } first = false; } }; }
WAYS.controller = { ready: () => run('__there(true)&&__go(.1)'), drop: () => press(2) };
if (parts.includes('strike')) for (const [name, way] of Object.entries(WAYS)) for (const height of [700, 1400]) {
  try {
    await run(`__pass(${height})`); await settle(); await run('__go(1/60)'); await way.ready?.(); if (name === 'controller') await press(5); await run('__go(.2)'); await picture(`${name}-${height}-0`);
    const from = await run('r.engagement.elapsed'); let last = 0; const marks = [], said = [await run('__said()')];
    for (let n = 1; n <= 4; n++) { await way.drop(); await run('__go(1/60)'); last = await run('r.engagement.elapsed') - from; marks.push(...await run('__marks()')); said.push(await run('__said()')); if (n < 4) await run('__go(.75)'); if (n === 2 || n === 4) { await run('__go(.15)'); await picture(`${name}-${height}-${n}`); } }
    const left = await run('f.bombs'); await run('(()=>{let n=0;while(r.effects.bombs.length&&n++<200)__go(.25);return 1})()'); const landed = await run('__landed()'), own = new Set(landed.filter((l) => l.off < 6).map((l) => l.name));
    check(`${name}, ${height} m: four presses in ${last.toFixed(1)} s let four bombs go`, left === 0 && last < 3.3, { left }); check(`${name}, ${height} m: four targets hit, two of them driving`, own.size === 4 && landed.filter((l) => l.drives).length >= 2, landed);
    check(`${name}, ${height} m: the marks in view say which targets have a bomb on its way`, marks.some((m) => m.wears) && marks.every((m) => m.wears === m.own), marks);
    check(`${name}, ${height} m: at every press the picture shows where the next would land and every target that has a bomb`, said.every((s) => (s.impact || !s.bombs) && s.marked === s.sent), said); if (name === 'controller') await run('__there(false)&&__go(.1)');
  } catch (error) { check(`${name}, ${height} m`, false, String(error.stack || error)); }
}
if (parts.includes('drive')) {
  // Beside each in turn, and from above, with the land given the time to come.
  await run(`__pass(1400);r.input.devCamera=true;window.__beside=(t,off)=>{const m=t.mesh,p=new V(...off).applyQuaternion(m.quaternion).add(m.position),d=m.position.clone().add(new V(0,1,0)).sub(p).normalize();(r.input.devPosition||=new V()).copy(p);r.input.devLook={x:Math.atan2(-d.x,-d.z),y:Math.asin(d.y)}};window.__hold=()=>{f.position.set(-960,1400,-2500);f.velocity.set(0,0,-190)};1`);
  const movers = await run('r.targets.map((t,i)=>t.mover?i:-1).filter((i)=>i>=0)'); check('four of them drive', movers.length === 4, movers);
  for (const i of movers) {
    for (const [k, off, on] of [['side', [9, 2.6, -5], 0], ['behind', [-6, 4, 13], 7]]) {
      await run(`(()=>{for(let n=0;n<${on * 60};n++){__hold();r.tick(clock+=1000/60)}__beside(r.targets[${i}],${JSON.stringify(off)});return 1})()`); await settle(); await run(`(()=>{for(let n=0;n<12;n++){__hold();__beside(r.targets[${i}],${JSON.stringify(off)});r.tick(clock+=1000/60)}return 1})()`); await picture(`drive-${i + 1}-${k}`);
    }
    // Every wheel of what is drawn, for twenty seconds, against the land that is drawn under it.
    const wheels = await run(`(async()=>{const {drawnGround}=await import('/rebuild/game/bodies.js'),t=r.targets[${i}],s=r.view.fight.bodies.stands.find((o)=>o.target===t);let off=0,seen=0,jump=0,last=null;for(let n=0;n<1200;n++){__hold();__beside(t,[-6,4,13]);r.tick(clock+=1000/60);if(n%40===0)await new Promise((d)=>setTimeout(d,30));
      const now=s.whole.position.clone();if(last)jump=Math.max(jump,now.distanceTo(last)*60);last=now;for(const x of[-1.6,1.6])for(const z of[-1.9,1.4,2.4]){const w=new V(x,0,z).applyQuaternion(s.whole.quaternion).add(s.whole.position),g=drawnGround(r.view.picture.land,w.x,w.z);if(g!==null){seen++;off=Math.max(off,Math.abs(w.y-g))}}}return{off:+off.toFixed(2),seen,most:+(jump*3.6).toFixed(0)}})()`);
    check(`TARGET ${i + 1} drives with its wheels on the ground as drawn`, wheels.seen > 7000 && wheels.off <= .4 && wheels.most > 18 && wheels.most < 55, wheels);
  }
  await run('r.input.devPosition.set(-960,330,-3350);r.input.devLook={x:0,y:-.42};1'); await settle(); await run('__hold();r.tick(clock+=1000/60)'); await picture('range-from-above');
}
const errors = [...new Set(g.logs.filter((l) => /^(error|assert)/.test(l)))].concat(g.missing); check('no console error and nothing missing', !errors.length, errors.slice(0, 5));
await g.close(); console.log(failed ? `FAIL ${failed} checks` : 'PASS four bombs and the vehicles that drive'); process.exit(failed ? 1 : 0);
