// Six presses in one pass, with keys, touch and a controller. Check the next mark, each allocation and each hit, that no two marks stand in one place,
// and that the scorch marks of six burning targets lie still.


//   node tools/qa_strike.mjs --out DIR [--tier phone] [--height 700|1400] [--over DIR, an earlier version's files, which must fail] [--parts strike,drive,burns]
// Browser job. The clock is the tool's own, so a slow machine flies the same pass. The pictures are to be looked at.
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { openGame } from './game_page.mjs';

const args = process.argv.slice(2), flag = (n, d = null) => { const i = args.indexOf(n); return i < 0 ? d : args[i + 1]; };
const out = path.resolve(flag('--out', 'out/strike-page')), phone = flag('--tier') === 'phone', tier = phone ? 'phone' : 'desktop', parts = (flag('--parts') || 'strike,drive').split(','); mkdirSync(out, { recursive: true });
const [wide, tall] = (flag('--screen') || '844x390').split('x').map(Number);   // the phone's screen
let failed = 0; const check = (name, ok, data = '') => { if (!ok) failed++; console.log(ok ? 'PASS' : 'FAIL', `${tier}: ${name}`, JSON.stringify(data).slice(0, 600)); }, sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const BEFORE = `(()=>{const pad={id:'Xbox Wireless Controller',index:0,connected:true,mapping:'standard',axes:[0,0,0,0],buttons:Array.from({length:17},()=>({pressed:false,value:0}))};let there=false;
  Object.defineProperty(navigator,'getGamepads',{configurable:true,value:()=>[there?pad:null,null,null,null]});window.__pad=pad;window.__there=(on)=>{there=on;dispatchEvent(new Event(on?'gamepadconnected':'gamepaddisconnected'));return true};
  for(const type of ['deviceorientation','devicemotion'])addEventListener(type,(e)=>{if(e.isTrusted)e.stopImmediatePropagation()},true)})()`;
const HELPERS = `var r=range,f=r.flight,V=r.camera.position.constructor;{const paint=requestAnimationFrame;window.requestAnimationFrame=(q)=>q.name==='loop'?0:paint(q)}
var clock=performance.now();window.__go=(seconds)=>{for(let n=Math.round(seconds*60);n>0;n--){r.tick(clock+=1000/60);for(const b of r.effects.bombs)__all.add(b);if(window.__seen&&n%3===0)__seen.take()}return true};window.__all=new Set();
window.__pass=(height)=>{if(r.input.running)r.returnToMenu();r.touch?.enter();r.stage('cloud');r.input.keys.clear();r.input.virtualLock=true;r.input.setPaused(false);__all.clear();
  f.position.set(-960,height,-4170+2100+height*.5);f.velocity.set(0,0,-190);f.attitude.identity();f.setThrottle(.7);f.spool=.7;f.gear=false;r.input.worldAim=new V(0,0,-1);r.input.returningLook=false;return __go(.4)};
// The diamonds as the page places them, and the next target's bracket. Two diamonds that overlap, or a diamond inside another target's bracket, share a place.
window.__shared=()=>{const at=(e)=>{const m=/[(]([-0-9.]+),([-0-9.]+)[)]/.exec(e.getAttribute('transform')||'');return m?[+m[1],+m[2]]:null},worn=[],faults=[];
  for(const [t,g] of r.hud.targetMarks)if(g.getAttribute('visibility')==='visible'&&g.children[3]?.getAttribute('visibility')==='inherit')worn.push({t,name:t.name,p:at(g)});
  const aim=document.getElementById('nextMark'),next=aim.getAttribute('visibility')==='visible'?at(aim):null;
  worn.forEach((a,i)=>{for(const b of worn.slice(i+1))if(Math.abs(a.p[0]-b.p[0])+Math.abs(a.p[1]-b.p[1])<14)faults.push({pair:[a.name,b.name],at:[a.p,b.p]});if(next&&a.t!==r.engagement.next&&Math.abs(a.p[0]-next[0])<14&&Math.abs(a.p[1]-next[1])<14)faults.push({pair:['next',a.name],at:[next,a.p]})});
  return{worn:worn.length,faults}};
window.__watchMarks=()=>{window.__seen={most:0,looks:0,faults:[],take(){const s=__shared();this.looks++;this.most=Math.max(this.most,s.worn);if(s.faults.length&&this.faults.length<60)this.faults.push({time:+r.engagement.elapsed.toFixed(2),...s.faults[0]})}};return true};
window.__landed=()=>[...__all].filter(b=>b.strike).map(b=>({name:b.strike.target?.name,drives:!!b.strike.target?.mover}));
window.__marks=()=>[...document.querySelectorAll('.target-mark')].flatMap((g,i)=>{const t=r.targets[i],own=r.effects.bombs.some((b)=>b.target===t);return t?.kind==='ground'&&g.getAttribute('visibility')==='visible'?[{name:t.name,own,wears:g.children[3]?.getAttribute('visibility')==='inherit'}]:[]});
window.__said=()=>({bombs:f.bombs,impact:document.getElementById('nextMark').getAttribute('visibility')==='visible',sent:new Set(r.effects.bombs.map((b)=>b.target).filter(Boolean)).size,marked:__marks().filter((m)=>m.own&&m.wears).length,
  missing:r.targets.filter(t=>(t===r.engagement.next||r.engagement.taken(t))&&!__marks().some(m=>m.name===t.name)).map(t=>[t.name,t.mesh.position.clone().project(r.camera).toArray().map(x=>+x.toFixed(2)),t._sight])});
// The names as the page sets them: none on the next mark or the aircraft, and no line to a name through letters or across the aircraft.
window.__print=()=>{const box=(e)=>e.getBoundingClientRect(),over=(a,b)=>a.left<b.right&&a.right>b.left&&a.top<b.bottom&&a.bottom>b.top,faults=[],aim=document.getElementById('nextMark'),jet=r.hud.jetRect,plane={left:jet.x0,right:jet.x1,top:jet.y0,bottom:jet.y1};
  const labels=[...document.querySelectorAll('.target-mark')].filter((g)=>g.getAttribute('visibility')==='visible'&&g.children[1].getAttribute('display')!=='none'),mark=aim.getAttribute('visibility')==='visible'?box(aim):null,words=labels.flatMap((g)=>[box(g.children[1]),box(g.children[2])]);
  for(const g of labels){const name=g.children[1].textContent,lead=g.children[4];
    for(const t of [box(g.children[1]),box(g.children[2])]){if(mark&&over(t,mark))faults.push(name+' on the next mark');if(over(t,plane))faults.push(name+' on the aircraft')}
    if(lead.getAttribute('visibility')==='hidden')continue;const m=lead.getScreenCTM(),long=lead.getTotalLength();
    for(let i=0;i<=40;i++){const p=lead.getPointAtLength(long*i/40).matrixTransform(m),on=(b)=>p.x>b.left&&p.x<b.right&&p.y>b.top&&p.y<b.bottom;if(on(plane)){faults.push(name+': its line crosses the aircraft');break}if(words.some(on)){faults.push(name+': its line crosses letters');break}}}
  return{named:labels.length,marked:!!mark,faults}};true`;

const g = await openGame({ phone, live: true, before: BEFORE, over: flag('--over'), size: phone ? { width: wide, height: tall, dsf: 2 } : { width: 1600, height: 900 } }); console.log(g.gpu);
const { run, send } = g, picture = async (name) => writeFileSync(path.join(out, `${tier}-${name}.png`), Buffer.from((await send('Page.captureScreenshot', { format: 'png' })).data, 'base64'));
const KEYS = { t: ['KeyT', 84], l: ['KeyL', 76], 2: ['Digit2', 50] }, key = async (k) => { for (const type of ['keyDown', 'keyUp']) await send('Input.dispatchKeyEvent', { type, key: k, code: KEYS[k][0], windowsVirtualKeyCode: KEYS[k][1] }); };
const tap = async (id) => { const b = await run(`(()=>{const b=document.getElementById('${id}').getBoundingClientRect();return{x:b.left+b.width/2,y:b.top+b.height/2}})()`), at = Date.now() / 1000; await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ id: 1, ...b }], timestamp: at }); await run('__go(1/60)'); await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [], timestamp: at + .06 }); await run('__go(1/60)'); };
const press = async (n) => { await run(`(()=>{Object.assign(__pad.buttons[${n}],{pressed:true,value:1});return __go(2/60)})()`); await run(`(()=>{Object.assign(__pad.buttons[${n}],{pressed:false,value:0});return __go(1/60)})()`); };
await run(HELPERS);
const settle = async () => { let last = -1, same = 0; for (let i = 0; i < 80 && same < 6; i++) { const n = await run('(()=>{for(let i=0;i<3;i++)r.renderOnce(0);return r.renderer.info.memory.textures*1e5+r.renderer.info.memory.geometries})()'); same = n === last ? same + 1 : 0; last = n; await sleep(90); } };

const WAYS = phone ? { cap: { drop: () => tap('bombButton') } } : { keys: { drop: () => key('2') } };
if (!phone) WAYS.selected = { ready: () => key('t'), drop: WAYS.keys.drop };
WAYS.controller = { ready: () => run('__there(true)&&__go(.1)'), drop: () => press(2) };
if (parts.includes('salvo')) {
  await run('__pass(400)'); await settle();
  const mode = await run(`(()=>{
    r.input.setPaused(true);
    const button=document.getElementById('salvoMode');
    const single=button.textContent.includes('SINGLE')&&button.getAttribute('aria-pressed')==='false';
    button.click();
    const salvo=document.getElementById('salvoMode');
    const fits=[...document.querySelectorAll('#status button')].every(b=>{
      const rect=b.getBoundingClientRect();return rect.left>=0&&rect.right<=innerWidth&&rect.bottom<=innerHeight;
    });
    const active=salvo.textContent.includes('SALVO')&&salvo.getAttribute('aria-pressed')==='true';
    r.input.virtualLock=true;r.input.setPaused(false);__go(.1);
    return {single,active,fits};
  })()`);
  check('pause switches from single to salvo',mode.single&&mode.active&&mode.fits,mode);
  const boxes=await run(`(()=>({names:r.engagement.boxed.map(t=>t.name),shown:document.querySelectorAll('.salvo-box[visibility="visible"]').length,ring:document.getElementById('salvoRing').getAttribute('visibility')}))()`);
  check('each lock has a box',boxes.names.length>=2&&boxes.shown===boxes.names.length&&boxes.ring==='visible',boxes);
  await picture('salvo-boxes');
  const before=await run(`(()=>{
    const boxes=[...document.querySelectorAll('.salvo-box[visibility="visible"]')].map(b=>b.getBoundingClientRect());
    const text=[...document.querySelectorAll('.target-mark[visibility="visible"] text')].map(t=>t.getBoundingClientRect()).filter(t=>t.width);
    const clear=!boxes.some(b=>text.some(t=>b.left<t.right&&b.right>t.left&&b.top<t.bottom&&b.bottom>t.top));
    return {clear, count:boxes.length};
  })()`);
  check('target names leave the salvo boxes clear',before.clear,before);
  await (phone?tap('bombButton'):key('2'));await run('__go(.1)');
  const shot=await run(`(()=>({names:r.effects.bombs.map(b=>b.target.name),left:f.bombs,diamonds:__said().marked}))()`);
  check('one press sends one per box',shot.left===6-boxes.shown&&shot.diamonds===boxes.shown&&new Set(shot.names).size===boxes.shown&&shot.names.every(n=>boxes.names.includes(n)),shot);
  await run('__go(.6)');await picture('salvo-flight');
  await run('(()=>{let n=0;while(r.effects.bombs.length&&n++<80)__go(.25);return true})()');
  const hits=await run('__landed()');
  check('the salvo reaches the boxed vehicles',hits.length===boxes.shown&&hits.every(h=>boxes.names.includes(h.name)),hits);
}
if (parts.includes('strike')) for (const [name, way] of Object.entries(WAYS)) for (const height of flag('--height') ? [Number(flag('--height'))] : [700, 1400]) {
  try {
    await run(`__pass(${height})`); await settle(); await run('__go(1/60)'); await way.ready?.(); if (name === 'controller') await press(5); await run('__watchMarks()&&__go(.2)'); await picture(`${name}-${height}-0`);
    const from = await run('r.engagement.elapsed'); let last = 0; const marks = [], said = [await run('__said()')], print = [await run('__print()')];
    for (let n = 1; n <= 6; n++) { await way.drop(); await run('__go(1/60)'); last = await run('r.engagement.elapsed') - from; marks.push(...await run('__marks()')); said.push(await run('__said()')); print.push(await run('__print()')); if (n < 6) await run('__go(.4)'); if (n === 2 || n === 6) { await run('__go(.15)'); await run('__seen.take()'); await picture(`${name}-${height}-${n}`); } }
    console.log('print', JSON.stringify(await run('[r.hud.print,r.hud.edge]')));
    const left = await run('f.bombs'); await run('(()=>{let n=0;while(r.effects.bombs.length&&n++<200)__go(.25);return 1})()'); const landed = await run('__landed()'), own = new Set(landed.filter((l) => l.name).map((l) => l.name)), seen = await run('(()=>{const s=__seen;window.__seen=null;return{most:s.most,looks:s.looks,faults:s.faults}})()');
    check(`${name}, ${height} m: each target with a missile coming has a mark of its own, and no two share a place`, seen.most >= 4 && !seen.faults.length, { most: seen.most, looks: seen.looks, count: seen.faults.length, faults: seen.faults.slice(0, 4) });
    check(`${name}, ${height} m: six presses in ${last.toFixed(1)} s let six missiles go`, left === 0 && last < 3.3, { left }); check(`${name}, ${height} m: six targets hit, two of them driving`, own.size === 6 && landed.filter((l) => l.drives).length >= 2, landed);
    check(`${name}, ${height} m: the marks in view say which targets have a bomb on its way`, marks.some((m) => m.wears) && marks.every((m) => m.wears === m.own), marks);
    check(`${name}, ${height} m: at every press the picture shows where the next would land and every target that has a bomb`, said.every((s) => (s.impact || !s.bombs) && s.marked === s.sent), said);
    check(`${name}, ${height} m: no name on the next mark or the aircraft, and no line through letters or across the aircraft`, print.some((p) => p.marked && p.named) && print.every((p) => !p.faults.length), [...new Set(print.flatMap((p) => p.faults))]); if (name === 'controller') await run('__there(false)&&__go(.1)');
  } catch (error) { check(`${name}, ${height} m`, false, String(error.stack || error)); }
}
// Six burning targets, and six more after they are back: what lies on the ground is laid once and stays, whatever the eye does.
const BURNS = `(()=>{const B=r.view.fight.burns,lay=B.lay;window.__lays=0;B.lay=function(p){__lays++;return lay.call(this,p)};
  const name=(k)=>k?(k.name||'pit '+r.effects.pits.indexOf(k)):null;
  window.__lie=()=>B.pool.map((p)=>p.key&&p.mesh.visible?name(p.key)+' '+p.mesh.material.uniforms.kind.value.x.toFixed(3):null);
  window.__hold=()=>{f.position.set(-960,1400,-2500);f.velocity.set(0,0,-190)};
  // Frames with the eye held or going, and what lay on the ground at each.
  window.__burn=(frames,from,to,pitch)=>{const rows=[];r.input.devCamera=true;__lays=0;for(let n=0;n<frames;n++){const k=frames>1?n/(frames-1):0;(r.input.devPosition||=new V()).set(from[0]+(to[0]-from[0])*k,from[1]+(to[1]-from[1])*k,from[2]+(to[2]-from[2])*k);r.input.devLook={x:0,y:pitch};__hold();r.tick(clock+=1000/60);rows.push(__lie())}return{lays:__lays,rows}};
  // Time passed with nothing drawn, to wait for the racks and for the targets to come back.
  window.__wait=(seconds)=>{const draw=r.view.draw;r.view.draw=()=>{};for(let n=Math.round(seconds*60);n>0;n--){__hold();r.tick(clock+=1000/60)}r.view.draw=draw;return true};
  window.__burning=()=>r.targets.filter((t)=>!t.ship&&t.destroyed).map((t)=>({name:t.name,has:B.pool.some((p)=>p.key===t&&p.mesh.visible)}));
  return B.pool.length})()`;
if (parts.includes('burns')) {
  try {
    const pool = await run(BURNS), way = phone ? WAYS.cap : WAYS.keys;
    for (const load of [1, 2]) {
      const name = load === 1 ? 'first load' : 'second load';
      if (load === 1) { await run('__pass(700)'); await settle(); await run('__go(1/60)'); }
      else await run(`(()=>{__wait(62);r.input.devCamera=false;r.input.devPosition=null;f.position.set(-960,700,-4170+2100+350);f.velocity.set(0,0,-190);f.attitude.identity();r.input.worldAim=new V(0,0,-1);return __go(.4)})()`);
      for (let n = 1; n <= 6; n++) { await way.drop(); await run('__go(.3)'); }
      await run('(()=>{let n=0;while(r.effects.bombs.length&&n++<200)__go(.25);return __go(3)})()');
      const above = [-960, 330, -3350], wrecks = await run('__burning()'), pits = await run('r.effects.pits.length');
      await run(`__burn(30,[${above}],[${above}],-.42)&&1`); await settle();
      const still = await run(`__burn(240,[${above}],[${above}],-.42)`); await picture(`burns-${load}-above-a`);
      await run(`__burn(31,[${above}],[${above}],-.42)&&1`); await picture(`burns-${load}-above-b`);
      const moved = still.rows.slice(1).reduce((n, row, i) => n + row.filter((v, k) => v !== still.rows[i][k]).length, 0);
      check(`${name}: six targets burn, each with its scorch mark`, wrecks.length === 6 && wrecks.every((w) => w.has), { wrecks: wrecks.filter((w) => !w.has), burning: wrecks.length, pits, pool, lie: still.rows.at(-1) });
      check(`${name}: with the eye still, no scorch mark is laid again but for the one in twelve frames that follows the land`, still.lays <= 21 && !moved, { lays: still.lays, frames: 240, changed: moved, lie: still.rows.at(-1) });
      const over = await run(`__burn(360,[-960,330,-3000],[-960,330,-4800],-.42)`), lost = new Set(), back = []; let had = new Set(over.rows[0].filter(Boolean));
      for (const row of over.rows.slice(1)) { const now = new Set(row.filter(Boolean)); for (const v of now) if (!had.has(v) && lost.has(v)) back.push(v); for (const v of had) if (!now.has(v)) lost.add(v); had = now; }
      check(`${name}: flown over, none goes and comes back`, !back.length && over.lays <= 30 + pits, { lays: over.lays, frames: 360, back: back.slice(0, 8), lost: lost.size });
      for (const [view, at, pitch] of [['near', [-960, 140, -3750], -.42], ['high', [-960, 750, -3050], -.62], ['far', [-960, 700, -1900], -.3]]) { await run(`__burn(20,[${at}],[${at}],${pitch})&&1`); await settle(); await run(`__burn(2,[${at}],[${at}],${pitch})&&1`); await picture(`burns-${load}-${view}`); }
    }
  } catch (error) { check('the scorch marks', false, String(error.stack || error).slice(0, 600)); }
  await run('r.input.devCamera=false;r.input.devPosition=null;1');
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
await g.close(); console.log(failed ? `FAIL ${failed} checks` : 'PASS six missiles and the vehicles that drive'); process.exit(failed ? 1 : 0);
