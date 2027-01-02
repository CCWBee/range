// Six presses in one pass, with keys, touch and a controller. Check the next mark, each allocation and each hit, that no two marks stand in one place,
// and that the scorch marks of six burning targets lie still. Then a salvo, one press for every boxed target: the mode it starts in,
// when the circle is drawn, the boxes, the launch as the usual view has it, the hits, the one notice and the view that follows.
//   node tools/qa_strike.mjs --out DIR [--tier phone] [--screen 667x375] [--height 700|1400] [--over DIR, an earlier version's files, which must fail] [--parts strike,drive,burns,salvo,mode]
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
window.__pass=(height,back=2100+height*.5,climb=0,ready=true)=>{if(r.input.running)r.returnToMenu();r.touch?.enter();r.stage('cloud');r.input.keys.clear();r.input.virtualLock=true;r.input.setPaused(false);__all.clear();
  const a=climb*Math.PI/180,way=new V(0,Math.sin(a),-Math.cos(a));f.position.set(-960,height,-4170+back);f.velocity.copy(way).multiplyScalar(190);f.attitude.identity().setFromAxisAngle(new V(1,0,0),a);f.setThrottle(.7);f.spool=.7;f.gear=false;r.input.worldAim=way.clone();r.input.returningLook=false;if(ready)r.engagement.agm=0;return __go(.4)};
// A salvo. The boxes as drawn; the diamonds they become; and what of a launch the camera has: each missile lit, ahead of where it
// hung, in the picture, outside the aircraft and apart from the others. Then the notice, and whatever of a target's mark lies on it.
const shown=(e)=>e&&e.getAttribute('visibility')!=='hidden'&&e.getAttribute('display')!=='none',box=(e)=>e.getBoundingClientRect(),meet=(a,b)=>a.left<b.right&&a.right>b.left&&a.top<b.bottom&&a.bottom>b.top;
const marked=()=>[...r.hud.targetMarks].filter(([,g])=>g.getAttribute('visibility')==='visible');
window.__boxes=()=>{const all=marked().filter(([,g])=>g.children[5]?.getAttribute('visibility')==='inherit'),old=[...document.querySelectorAll('.salvo-box[visibility="visible"]')];
  const drawn=all.length?all.map(([t,g])=>[t.name,box(g.children[5])]):old.map((g,i)=>[r.engagement.boxed[i]?.name,box(g)]),text=marked().flatMap(([,g])=>[g.children[1],g.children[2]]).filter(shown).map(box).filter((b)=>b.width);
  return{names:r.engagement.boxed.map((t)=>t.name),at:Object.fromEntries(drawn.map(([n,b])=>[n,[(b.left+b.right)/2,(b.top+b.bottom)/2]])),count:drawn.length,
    touching:drawn.flatMap(([n,a],i)=>drawn.slice(i+1).filter(([,b])=>meet(a,b)).map(([m])=>n+' and '+m)),named:drawn.filter(([,b])=>text.some((t)=>meet(b,t))).map(([n])=>n),
    circle:document.getElementById('salvoRing').getAttribute('visibility')==='visible'}};
window.__diamonds=()=>Object.fromEntries(marked().filter(([,g])=>g.children[3].getAttribute('visibility')==='inherit').map(([t,g])=>{const b=box(g.children[3]);return[t.name,[(b.left+b.right)/2,(b.top+b.bottom)/2]]}));
window.__launch=()=>{const q=f.attitude.clone().invert(),project=(p)=>{const s=p.clone().project(r.camera);return s.z>-1&&s.z<1?[(s.x+1)/2*innerWidth,(1-s.y)/2*innerHeight]:null};
  const jet=[[0,0,-8],[-5.5,0,3],[5.5,0,3],[0,3,6],[0,-.6,7]].map((p)=>project(new V(...p).applyQuaternion(f.attitude).add(f.position))).filter(Boolean),xs=jet.map((p)=>p[0]),ys=jet.map((p)=>p[1]);
  const seen=r.effects.bombs.filter((b)=>b.burning&&b.position.clone().sub(f.position).applyQuaternion(q).z<-4).map((b)=>project(b.position)).filter((p)=>p&&p[0]>4&&p[0]<innerWidth-4&&p[1]>4&&p[1]<innerHeight-4&&!(p[0]>Math.min(...xs)&&p[0]<Math.max(...xs)&&p[1]>Math.min(...ys)&&p[1]<Math.max(...ys)));
  let apart=1e4;for(let i=0;i<seen.length;i++)for(let j=0;j<i;j++)apart=Math.min(apart,Math.hypot(seen[i][0]-seen[j][0],seen[i][1]-seen[j][1]));
  const all=r.effects.bombs.map((b)=>{const l=b.position.clone().sub(f.position).applyQuaternion(q);return[+b.age.toFixed(2),!!b.burning,+l.x.toFixed(1),+l.y.toFixed(1),+l.z.toFixed(1),(project(b.position)||[]).map(Math.round)]});
  return{seen:seen.length,apart:Math.round(apart),all,jet:[Math.min(...xs),Math.max(...xs),Math.min(...ys),Math.max(...ys)].map(Math.round)}};
window.__notice=()=>{const n=document.getElementById('killConfirmation');if(n.hidden)return{text:'',over:[]};const at=box(n);
  return{text:n.textContent,over:marked().filter(([,g])=>[...g.children].some((c)=>shown(c)&&box(c).width&&meet(box(c),at))).map(([t])=>t.name)}};
// An aircraft of the traffic put where the notice is, as one flying there would be, and drawn without a step.
window.__under=()=>{const at=box(document.getElementById('killConfirmation')),t=r.engagement.airTargets.find((o)=>!o.destroyed),way=new V((at.left+at.width*.35)/innerWidth*2-1,1-(at.top+at.height/2)/innerHeight*2,.5).unproject(r.camera).sub(r.camera.position).normalize();
  t.position.copy(r.camera.position).addScaledVector(way,2000);t.mesh.position.copy(t.position);t._sightAt=undefined;r.renderOnce(0);r.renderOnce(0);return __notice()};
// The diamonds as the page places them, and the next target's bracket. Two diamonds that overlap, or a diamond inside another target's bracket, share a place.
// Those that only touch are 14 apart, which the places as written, to a tenth, can add up to a hair under.
window.__shared=()=>{const at=(e)=>{const m=/[(]([-0-9.]+),([-0-9.]+)[)]/.exec(e.getAttribute('transform')||'');return m?[+m[1],+m[2]]:null},worn=[],faults=[];
  for(const [t,g] of r.hud.targetMarks)if(g.getAttribute('visibility')==='visible'&&g.children[3]?.getAttribute('visibility')==='inherit')worn.push({t,name:t.name,p:at(g)});
  const aim=document.getElementById('nextMark'),next=aim.getAttribute('visibility')==='visible'?at(aim):null;
  worn.forEach((a,i)=>{for(const b of worn.slice(i+1))if(Math.abs(a.p[0]-b.p[0])+Math.abs(a.p[1]-b.p[1])<13.95)faults.push({pair:[a.name,b.name],at:[a.p,b.p]});if(next&&a.t!==r.engagement.next&&Math.abs(a.p[0]-next[0])<14&&Math.abs(a.p[1]-next[1])<14)faults.push({pair:['next',a.name],at:[next,a.p]})});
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

// The first press of a page just opened. The browser builds a shader of its own the first time it draws something new, and the
// picture waits behind that: ENTER is to find the faces of the caps already drawn. Counted from the browser's own record.
if (parts.includes('salvo') && phone) {
  const record = [], hear = (m) => { if (m.method === 'Tracing.dataCollected') record.push(...m.params.value); if (m.method === 'Tracing.tracingComplete') record.done?.(); };
  const p = await openGame({ phone, live: true, before: BEFORE, hear, over: flag('--over'), size: { width: wide, height: tall, dsf: 2 } });
  await sleep(2500); await p.run("range.engagement.salvo=true;document.getElementById('start').click();1"); await sleep(1500);
  await p.run(`(()=>{const r=range,f=r.flight,V=r.camera.position.constructor;f.position.set(-960,400,-1900);f.velocity.set(0,0,-190);f.attitude.identity();f.setThrottle(.7);f.spool=.7;f.gear=false;f.onGround=f.grounded=false;f.airborneTime=30;r.input.worldAim=new V(0,0,-1);r.engagement.agm=0;return 1})()`); await sleep(1500);
  const cap = await p.run(`(()=>{const b=document.getElementById('bombButton').getBoundingClientRect();return{x:b.left+b.width/2,y:b.top+b.height/2}})()`);
  await p.browser('Tracing.start', { transferMode: 'ReportEvents', traceConfig: { recordMode: 'recordAsMuchAsPossible', includedCategories: ['toplevel', 'blink.user_timing'], excludedCategories: ['*'] } }); await sleep(400);
  const boxed = await p.run("performance.mark('press'),range.engagement.boxed.length");
  await p.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ id: 1, ...cap }] }); await sleep(60); await p.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await sleep(1500);
  const done = new Promise((f) => { record.done = f; }); await p.browser('Tracing.end'); await Promise.race([done, sleep(60000)]);
  const sent = await p.run('range.effects.bombs.length'), from = record.find((e) => e.name === 'press')?.ts, built = record.filter((e) => e.name === 'DawnPlatformImpl::RunWorkerTask' && e.ph === 'X'), after = built.filter((e) => e.ts > from - 2e4 && e.ts < from + 1e6);
  // A card or a driver that keeps no such record cannot say either way. A browser that draws this way keeps one, and an empty one is then the answer.
  const way = (await p.browser('SystemInfo.getInfo'))?.gpu?.featureStatus?.skia_graphite || '';
  if (!from || !built.length && !way.startsWith('enabled')) console.log('NOT JUDGED', `${tier}: the shaders the browser builds at the first press (no record of any)`);
  else check('the first press of a page finds the shaders the browser draws it with already built', boxed >= 5 && sent >= 5 && !after.length, { boxed, sent, way, built: after.length, ms: Math.round(after.reduce((n, e) => n + e.dur, 0) / 1000) });
  await p.close();
}

const g = await openGame({ phone, live: true, before: BEFORE, over: flag('--over'), size: phone ? { width: wide, height: tall, dsf: 2 } : { width: 1600, height: 900 } }); console.log(g.gpu);
const { run, send } = g, picture = async (name) => writeFileSync(path.join(out, `${tier}-${name}.png`), Buffer.from((await send('Page.captureScreenshot', { format: 'png' })).data, 'base64'));
const KEYS = { f: ['KeyF', 70], t: ['KeyT', 84], l: ['KeyL', 76], 2: ['Digit2', 50] }, key = async (k) => { for (const type of ['keyDown', 'keyUp']) await send('Input.dispatchKeyEvent', { type, key: k, code: KEYS[k][0], windowsVirtualKeyCode: KEYS[k][1] }); };
const tap = async (id) => { const b = await run(`(()=>{const b=document.getElementById('${id}').getBoundingClientRect();return{x:b.left+b.width/2,y:b.top+b.height/2}})()`), at = Date.now() / 1000; await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ id: 1, ...b }], timestamp: at }); await run('__go(1/60)'); await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [], timestamp: at + .06 }); await run('__go(1/60)'); };
const press = async (n) => { await run(`(()=>{Object.assign(__pad.buttons[${n}],{pressed:true,value:1});return __go(2/60)})()`); await run(`(()=>{Object.assign(__pad.buttons[${n}],{pressed:false,value:0});return __go(1/60)})()`); };
await run(HELPERS);
const settle = async () => { let last = -1, same = 0; for (let i = 0; i < 80 && same < 6; i++) { const n = await run('(()=>{for(let i=0;i<3;i++)r.renderOnce(0);return r.renderer.info.memory.textures*1e5+r.renderer.info.memory.geometries})()'); same = n === last ? same + 1 : 0; last = n; await sleep(90); } };

const WAYS = phone ? { cap: { drop: () => tap('bombButton') } } : { keys: { drop: () => key('2') } };
if (!phone) WAYS.selected = { ready: () => key('t'), drop: WAYS.keys.drop };
WAYS.controller = { ready: () => run('__there(true)&&__go(.1)'), drop: () => press(2) };
const fire = async () => { if (phone) await tap('bombButton'); else { await key('2'); await run('__go(2/60)'); } };
// The picture turned against its page: the browser stays upright, the picture is held to each landscape in turn by what the phone
// says of the way up, and the switch is touched at page coordinates. Everything is measured in the picture's own axes.
async function turned() {
  const D = Math.PI / 180;
  await run("for(const t of ['deviceorientation','devicemotion'])addEventListener(t,(e)=>{if(e.isTrusted)e.stopImmediatePropagation()},true);1");
  await send('Emulation.setDeviceMetricsOverride', { width: tall, height: wide, deviceScaleFactor: 2, mobile: true, screenOrientation: { type: 'portraitPrimary', angle: 0 } });
  await sleep(900);
  const pose = async (hold) => {
    const beta = Math.asin(.8 * Math.cos(hold * D)) / D, gamma = Math.atan2(-.8 * Math.sin(hold * D), .6) / D;
    await run(`(async()=>{window.__stage=(await import('/src/stage.js')).stage;r.input.setPaused(true);dispatchEvent(new DeviceOrientationEvent('deviceorientation',{alpha:0,beta:${beta},gamma:${gamma}}));r.input.setPaused(false);return __go(4/60)})()`);
  };
  const AREAS = `(()=>{const s=__stage,q=(e,id)=>{const b=s.box(e);return{id,left:b.left,top:b.top,right:b.left+b.width,bottom:b.top+b.height,w:b.width,h:b.height}};
    return{turn:document.documentElement.dataset.turn,hold:s.hold,W:innerWidth,H:innerHeight,cap:q(document.getElementById('salvoMode'),'cap'),words:[...document.querySelectorAll('#salvoMode span')].map((e,i)=>q(e,i?'SALVO':'SINGLE')),
      others:[...document.querySelectorAll('#quadrant,#touchWeapons .key:not(#salvoMode),#touchTop button')].filter((e)=>e.getBoundingClientRect().width).map((e)=>q(e,e.id))}})()`;
  const STATE = "({salvo:r.engagement.salvo,switched:document.getElementById('salvoMode').classList.contains('multiple'),stores:[f.bombs,f.rounds,r.engagement.remaining,r.effects.bombs.length,+f.throttle.toFixed(3)],view:[+r.input.look.x.toFixed(3),+r.input.look.y.toFixed(3),!!r.input.touchLook],paused:r.input.paused})";
  for (const hold of [90, 270]) {
    await run('__pass(400,2300);f.airborneTime=30;r.engagement.salvo=true;__go(.2)'); await pose(hold);
    await run("r.touch.sensors=false;r.touch.sample=null;__go(.2)");
    const at = await run(AREAS), name = `${tall}x${wide} turned ${hold}`;
    check(`${name}: the picture is turned within its page`, at.turn === String(hold) && at.hold === hold && at.W === tall && at.H === wide, { turn: at.turn, hold: at.hold, W: at.W, H: at.H });
    const page = ({ x, y }) => (hold === 90 ? { x: at.W - y, y: x } : { x: y, y: at.H - x });
    // The outer end of each word's area, which is past the cap.
    const ends = at.words.map((w, i) => ({ x: (w.left + w.right) / 2, y: i ? w.bottom - 1 : w.top + 1 }));
    const own = await run(`${JSON.stringify(ends.map(page))}.map((p)=>[...document.querySelectorAll('#salvoMode span')].indexOf(document.elementFromPoint(p.x,p.y)?.closest('#salvoMode span')))`);
    check(`${name}: each word is touched past the switch, at its outer end`, ends.length === 2 && ends[0].y < at.cap.top && ends[1].y > at.cap.bottom && own.join() === '0,1', { ends, cap: at.cap, own });
    const taps = [], before = await run(STATE);
    // SINGLE, the word now lit again, SALVO, the word now lit again.
    for (const [word, want] of [[0, false], [0, false], [1, true], [1, true]]) {
      const p = page(ends[word]);
      await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ id: 1, x: p.x, y: p.y }], timestamp: Date.now() / 1000 }); await run('__go(1/60)');
      const pressed = await run("[...document.querySelectorAll('.pressed')].map((e)=>e.id).join()");
      await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [], timestamp: Date.now() / 1000 }); await run('__go(1/60)');
      const now = await run(STATE), words = (await run(AREAS)).words;
      taps.push({ word, want, pressed, ...now, moved: JSON.stringify(words) !== JSON.stringify(at.words) });
    }
    check(`${name}: a tap takes the word it lands on, and one on the lit word changes nothing`, taps.every((t) => t.salvo === t.want && t.switched === t.want), taps.map((t) => [t.word, t.salvo, t.switched]));
    check(`${name}: no tap moves a word, spends a store, touches the throttle, drags the view or presses a neighbour`,
      taps.every((t) => t.pressed === 'salvoMode' && !t.moved && !t.paused && JSON.stringify([t.stores, t.view]) === JSON.stringify([before.stores, before.view])), { before, taps });
    const areas = [...at.words, ...at.others], bad = [];
    for (let i = 0; i < areas.length; i++) {
      const a = areas[i]; if (i < 2 && (a.w < 43.9 || a.h < 43.9)) bad.push(`${a.id} is ${a.w}x${a.h}`);
      for (const b of areas.slice(i + 1)) if (i < 2 && a.left < b.right - .6 && a.right > b.left + .6 && a.top < b.bottom - .6 && a.bottom > b.top + .6) bad.push(`${a.id} over ${b.id}`);
    }
    check(`${name}: each word has 44 px or more each way and meets no neighbour`, at.words.length === 2 && at.others.length >= 6 && !bad.length, bad.length ? bad : at.words);
    await picture(`selector-turned-${hold}`);
  }
  // The page is turned back and the phone is held as before, for what follows.
  await send('Emulation.setDeviceMetricsOverride', { width: wide, height: tall, deviceScaleFactor: 2, mobile: true, screenOrientation: { type: 'landscapePrimary', angle: 90 } });
  await sleep(900); await pose(90); await run('r.touch.sensors=false;r.touch.sample=null;__go(.2)');
}
if (parts.includes('mode') || parts.includes('salvo')) {
  // Stage an established drag flight. The one-off missing sensor notice on a
  // new phone otherwise takes priority while the first picture is saved.
  await run('if(r.touch)r.touch.fallbackNoted=true;__pass(400,2300,0,false);f.airborneTime=30;__go(.2)'); await settle();
  const read = () => run(`(()=>{
    const cap=document.getElementById('salvoMode'),key=document.getElementById('modeKey');
    const a=(r.touch?cap:key).getBoundingClientRect(), b=document.getElementById('bombButton').getBoundingClientRect();
    const fits=a.width>0&&a.left>=0&&a.top>=0&&a.right<=innerWidth&&a.bottom<=innerHeight&&
      (!r.touch||a.right+6<=b.left&&a.width>=44&&a.height>=44);
    return {fits,salvo:r.engagement.salvo,pressed:cap.getAttribute('aria-pressed'),left:f.bombs,paused:r.input.paused};
  })()`);
  // On a phone the switch is two words, SINGLE over SALVO, and a tap chooses the one under it. The middle of each one's letters.
  const words = () => run("[...document.querySelectorAll('#salvoMode span')].map((e)=>{const t=document.createRange();t.selectNodeContents(e);const b=t.getBoundingClientRect();return{x:b.left+b.width/2,y:b.top+b.height/2,left:+b.left.toFixed(2),top:+b.top.toFixed(2),w:+b.width.toFixed(2),h:+b.height.toFixed(2)}})");
  const touch = (type, at) => send('Input.dispatchTouchEvent', { type, touchPoints: at ? [{ id: 1, x: at.x, y: at.y }] : [], timestamp: Date.now() / 1000 });
  const tapAt = async (at) => { await touch('touchStart', at); await run('__go(1/60)'); await touch('touchEnd'); await run('__go(1/60)'); };
  const change = async () => { if(phone) await tapAt((await words())[await run('r.engagement.salvo') ? 0 : 1]); else await key('f'); await run('__go(.15)'); };
  const hint = () => run("document.getElementById('hint').textContent");
  const cold=await run('__boxes()');
  await fire(); const warming=await run('r.engagement.agm>0 && f.bombs===6 && !__boxes().circle');
  await fire(); const ready=await run('__go(.5);__boxes()');
  check('first press arms without firing and an early tap never queues a shot',!cold.circle&&!cold.count&&warming&&ready.circle&&ready.count>1&&(await read()).left===6,{cold,warming,ready});
  const first=await read(), multiHint=await hint();await picture('selector-salvo');
  if (phone) {
    const done = () => run("document.getAnimations().forEach((a)=>a.transitionProperty&&a.finish());1");
    const drawn = async (aloft) => { await run(`document.body.classList.toggle('aloft',${aloft});1`); await done(); };
    const places = async () => (await words()).map(({ left, top, w, h }) => [left, top, w, h]);
    // At ENTER, well away, under a thumb on the lit word, and with the other mode chosen.
    await drawn(false); const seen = { enter: await places() };
    await drawn(true); seen.aloft = await places();
    await touch('touchStart', (await words())[1]); await run('__go(1/60)'); await done(); seen.pressed = await places(); await picture('selector-pressed'); await touch('touchEnd'); await run('__go(1/60)');
    await change(); await done(); seen.single = await places(); await change(); await done(); seen.salvo = await places();
    check('the two words do not move with the fade, a press or a change of mode', seen.enter.length === 2 && Object.values(seen).every((v) => JSON.stringify(v) === JSON.stringify(seen.enter)), seen);
    // A tap on the lit word does nothing at all: the boxes are left as they are, so one put among them is still there after it.
    const at = await words(); await run('r.engagement.boxed.push(window.__left={});1'); await touch('touchStart', at[1]); await touch('touchEnd');
    const lit = await run('({salvo:r.engagement.salvo,kept:r.engagement.boxed.includes(__left)})'); await run('r.engagement.boxed.splice(r.engagement.boxed.indexOf(__left),1);__go(1/60)&&1');
    check('a tap on the lit word changes nothing', lit.salvo && lit.kept, lit);
    // Each word's area as a finger finds it: walked out from its letters until the answer is no longer that word, with the notch
    // on either side. No other control's box may meet one.
    for (const [notch, insets] of [['left', { '--sal': '47px', '--sar': '0px' }], ['right', { '--sal': '0px', '--sar': '47px' }]]) {
      await run(`(()=>{const s=document.documentElement.style;for(const [n,v] of Object.entries(${JSON.stringify(insets)}))s.setProperty(n,v);dispatchEvent(new Event('resize'));return __go(2/60)})()`);
      const areas = await run(`(()=>{const others=[...document.querySelectorAll('#quadrant,#touchWeapons .key:not(#salvoMode),#touchTop button')].filter((e)=>e.getBoundingClientRect().width).map((e)=>[e.id,e.getBoundingClientRect()]);
        return[...document.querySelectorAll('#salvoMode span')].map((e,i)=>{const t=document.createRange();t.selectNodeContents(e);const b=t.getBoundingClientRect(),x=b.left+b.width/2,y=b.top+b.height/2,own=(px,py)=>document.elementFromPoint(px,py)?.closest('#salvoMode span')===e;
          const reach=(dx,dy)=>{let n=0;while(n<120&&own(x+dx*(n+.25),y+dy*(n+.25)))n+=.25;return n};const left=x-reach(-1,0),right=x+reach(1,0),top=y-reach(0,-1),foot=y+reach(0,1);
          return{word:i?'SALVO':'SINGLE',w:right-left,h:foot-top,top,foot,inside:left>=0&&top>=0&&right<=innerWidth&&foot<=innerHeight,meets:others.filter(([,o])=>left<o.right&&right>o.left&&top<o.bottom&&foot>o.top).map(([id])=>id)}})})()`);
      check(`notch ${notch}: each word is touched over 44 px or more, the two meet at one line and neither meets another control`, areas.length === 2 && areas.every((a) => a.w >= 43.5 && a.h >= 43.5 && a.inside && !a.meets.length) && Math.abs(areas[0].foot - areas[1].top) <= .6, areas);
    }
    await run("(()=>{const s=document.documentElement.style;s.removeProperty('--sal');s.removeProperty('--sar');dispatchEvent(new Event('resize'));return __go(2/60)})()");
  }
  await change(); const single=await read(), singleHint=await hint();await picture('selector-single');
  check('the firing hint follows the switch',/boxed targets/.test(multiHint)&&/each target|pick its target/.test(singleHint),{multiHint,singleHint});
  await run('__pass(400,2300)'); const kept=await read();await change(); const back=await read();
  const boxed = await run('r.engagement.boxed.length');
  await fire(); const burst = await run('__go(.95);6-f.bombs');
  await run('__pass(400,2300)'); await change(); await fire(); const one = await run('__go(.95);6-f.bombs');
  check('the next press follows the selected mode',boxed>1&&burst===boxed&&one===1,{boxed,burst,one});
  await run('__pass(400,2300)'); await change();
  const states=[first,single,kept,back];
  check('in-flight selector keeps the choice without firing or pausing',states.every((s,i)=>s.fits&&!s.paused&&s.left===6&&s.salvo===(i===0||i===3)&&s.pressed===String(s.salvo)),states);
  await run('__there(true)&&__go(.1)');await press(14);const pad=await read();await press(14);const restored=await read();
  check('D-pad left changes mode without spending a store',!pad.salvo&&restored.salvo&&restored.left===6,{pad,restored});
  await run('__there(false)&&__go(.1)');
  if (phone) await turned();
}
if (parts.includes('salvo')) {
  const size = phone ? String(wide) : 'desktop', screen = phone ? wide : 1600;
  const shot = (name, at) => picture(`salvo-${name}-t${String(Math.round(at * 100)).padStart(4, '0')}`);
  const LOOKS = { low: [400, 2300, 0], high: [1400, 4500, 0], dive: [900, 3000, -10], six: [400, 2300, 0] }, ring = () => run(`document.getElementById('salvoRing').getAttribute('visibility')==='visible'`);
  const hold = async (on) => {
    if (phone) { if (on) { const b = await run(`(()=>{const b=document.getElementById('bombButton').getBoundingClientRect();return{x:b.left+b.width/2,y:b.top+b.height/2}})()`); await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ id: 1, ...b }], timestamp: Date.now() / 1000 }); } else await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [], timestamp: Date.now() / 1000 }); }
    else { if (on) await key('2'); await send('Input.dispatchKeyEvent', { type: on ? 'keyDown' : 'keyUp', key: 'u', code: 'KeyU', windowsVirtualKeyCode: 85 }); }
    await run('__go(2/60)');
  };
  try {
    await run('__pass(400,2300)'); await settle();
    const there = await ring(); await run(`(()=>{f.velocity.set(0,0,190);f.attitude.setFromAxisAngle(new V(0,1,0),Math.PI);r.input.worldAim=new V(0,0,1);return __go(.5)})()`); const away = await ring();
    await run('__pass(400,2300)'); await run('f.bombs=0;r.effects.reload.bombs=0;__go(.2)&&1'); const spent = await ring();
    check('the circle is drawn with a target ahead, and not flying away or with none left', there && !away && !spent, { there, away, spent });
  } catch (error) { check('the mode and the circle', false, String(error.stack || error).slice(0, 600)); }
  for (const [name, look] of Object.entries(LOOKS)) {
    try {
      // A version that starts on SINGLE is asked for a salvo, so that the rest of it is judged too.
      await run(`__pass(${look});r.engagement.salvo=true;1`);
      // The sixth vehicle, which stands far off, brought among the others: all six racks then empty.
      if (name === 'six') await run(`(()=>{const t=r.targets[5],c=r.effects.convoy;window.__sixth=[t,c,c.movers,t.position.clone()];c.movers=c.movers.filter((m)=>m.target!==t);t.position.set(-900,r.targets[0].position.y,-4250);t.mesh.position.copy(t.position);return __go(.3)})()`);
      await settle(); await run('__go(1/60)');
      const before = await run('__boxes()'); await shot(name, 0);
      check(`${name}: a box on each of at least five, none touching another or a name`, before.circle && before.count >= (name === 'six' ? 6 : 5) && before.count === before.names.length && !before.touching.length && !before.named.length, before);
      await fire(); const after = await run('__diamonds()'), jumps = Object.entries(before.at).map(([n, p]) => [n, after[n] ? Math.round(Math.hypot(after[n][0] - p[0], after[n][1] - p[1])) : null]);
      check(`${name}: each box becomes a diamond where it stood`, jumps.length === before.count && jumps.every(([, d]) => d !== null && d <= 8), jumps);
      let at = .06, best = { seen: 0, apart: 0 }, last; const marks = [.2, .4, .6, .8, 1, 1.5, 2, 2.5, 3];
      for (let t = .1; t <= 1.001; t += .05) { await run(`__go(${(t - at).toFixed(3)})`); at = t; const now = await run('__launch()'); last = now; if (now.seen > best.seen || now.seen === best.seen && now.apart > best.apart) best = { ...now, at: +t.toFixed(2) }; if (marks.length && t >= marks[0] - .001) await shot(name, marks.shift()); }
      const sent = await run('({left:f.bombs,away:r.effects.bombs.length})');
      check(`${name}: one press sends one to each box`, sent.away === before.count && sent.left === 6 - before.count, sent);
      check(`${name}: within a second every missile is seen at once, ahead of the aircraft and apart`, best.seen === before.count && best.apart >= screen * .03, { seen: best.seen, apart: best.apart, at: best.at });
      if (best.seen !== before.count) console.log('at', at.toFixed(2), JSON.stringify(last));
      for (const t of marks) { await run(`__go(${(t - at).toFixed(3)})`); at = t; await shot(name, t); }
      let killed = 0, said = []; const over = new Set();
      for (let n = 0; n < 100 && await run('r.effects.bombs.length'); n++) {
        await run('__go(.25)'); at += .25; const now = await run('r.targets.filter((t)=>t.destroyed).length'), notice = await run('__notice()'); notice.over.forEach((v) => over.add(v));
        if (now !== killed) { killed = now; said.push([now, notice.text]); await shot(name, at); }
      }
      const hits = await run('__landed()');
      check(`${name}: every missile reaches its boxed target`, hits.length === before.count && new Set(hits.map((h) => h.name)).size === before.count && hits.every((h) => before.names.includes(h.name)), hits);
      check(`${name}: one notice counts them as they go off`, said.every(([n, text]) => text === (n > 1 ? `${n} GROUND TARGETS DESTROYED!` : 'GROUND TARGET DESTROYED!')) && said.at(-1)?.[0] === before.count, said);
      const under = await run('__under()');
      check(`${name}: nothing is written over the notice`, under.text && !under.over.length && !over.size, { under, over: [...over] });
    } catch (error) { check(`salvo, ${name}`, false, String(error.stack || error).slice(0, 600)); }
  }
  try {
    await run(`__pass(${LOOKS.low});r.engagement.salvo=true;1`); await settle(); await run('__go(1/60)'); await hold(true);
    let at = .06, killed = 0; const steps = [];
    // The first half second, when the eye is nearest the aircraft.
    for (const t of [.16, .31]) { await run(`__go(${(t - at).toFixed(3)})`); at = t; await shot('follow', t); }
    for (let n = 0; n < 200 && (at < 1 || await run('r.effects.bombs.length')); n++) { await run('__go(.25)'); at += .25; const now = await run('r.targets.filter((t)=>t.destroyed).length'); if (now !== killed || [.56, .81, 3.06, 5.06].some((t) => Math.abs(at - t) < .01)) { killed = now; steps.push([+at.toFixed(2), now]); await shot('follow', at); } }
    for (const t of [.5, 1.5]) { await run(`__go(${t})`); at += t; await shot('follow', at); }
    await hold(false);
  } catch (error) { check('the view that follows', false, String(error.stack || error).slice(0, 600)); }
  // The sixth goes back to its way, for what is looked at after.
  await run('(()=>{if(window.__sixth){const[t,c,movers,at]=__sixth;c.movers=movers;t.position.copy(at);t.mesh.position.copy(at)}return 1})()');
  console.log('pictures', size);
}
if (parts.includes('strike')) for (const [name, way] of Object.entries(WAYS)) for (const height of flag('--height') ? [Number(flag('--height'))] : [700, 1400]) {
  try {
    await run(`__pass(${height});r.engagement.salvo=false;1`); await settle(); await run('__go(1/60)'); await way.ready?.(); if (name === 'controller') await press(5); await run('__watchMarks()&&__go(.2)'); await picture(`${name}-${height}-0`);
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
      if (load === 1) { await run('__pass(700);r.engagement.salvo=false;1'); await settle(); await run('__go(1/60)'); }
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
