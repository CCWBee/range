// The phone's controls in six moments of the rebuilt page, at two screens, and how much of the picture their surfaces cover.
//   node tools/look_clear.mjs --out DIR [--before DIR]
// Writes DIR/SIZE-MOMENT.png, DIR/coverage.json, further states in DIR/extra, and cells for `python tools/contrast.py DIR/contrast
// --check`. `--before` is a folder in the tree holding an earlier version's files, which is then staged the same way, into DIR/before,
// with its cells in DIR/contrast-before.
// Browser job. The clock is the tool's own once flying. The pictures still have to be looked at.
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { openGame } from './game_page.mjs';

const flag = (n, d = null) => { const i = process.argv.indexOf(n); return i < 0 ? d : process.argv[i + 1]; };
const out = path.resolve(flag('--out', 'out/clear')), before = flag('--before');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let failed = 0; const check = (name, ok, data = '') => { if (!ok) failed++; console.log(ok ? 'PASS' : 'FAIL', name, JSON.stringify(data).slice(0, 700)); };
setTimeout(() => { console.log('FAIL no end after 22 minutes'); process.exit(1); }, 1320000).unref();

const SIZES = [{ w: 844, h: 390, insets: { '--sal': '47px', '--sab': '21px' } }, { w: 667, h: 375, insets: {} }];
const TARGETS = '#quadrant,#touchWeapons .key,#touchTop button';

const HELPERS = `var r=range,f=r.flight,D=Math.PI/180;{const paint=requestAnimationFrame;window.requestAnimationFrame=(q)=>q.name==='loop'?0:paint(q)}
var clock=performance.now();window.__go=(seconds)=>{for(let n=Math.round(seconds*60);n>0;n--)r.tick(clock+=1000/60);return true};
window.__put=({at,yaw=0,pitch=0,throttle=.75,salvo=true})=>{r.reset();r.input.virtualLock=true;r.input.setPaused(false);r.engagement.salvo=salvo;r.engagement.agm=0;
  f.position.set(...at);f.attitude.setFromEuler(new r.camera.rotation.constructor(pitch*D,yaw*D,0,'YXZ'));f.onGround=f.grounded=false;f.airborneTime=30;f.gear=false;f.gearPosition=0;
  f.velocity.set(0,0,-1).applyQuaternion(f.attitude).multiplyScalar(190);f.setThrottle(throttle);f.spool=f.throttle;
  r.touch.throttle=f.throttle;r.touch.renderThrottle();r.touch.sensors=false;r.touch.sample=null;r.touch.fallbackNoted=true;
  r.input.worldAim=f.velocity.clone().normalize();r.input.pendingMouse.set(0,0);r.input.returningLook=false;return __go(1/60)};true`;
// Every transition run to its end.
const DONE = "document.getAnimations().forEach((a)=>a.transitionProperty&&a.finish());true";

// What the controls draw that is not a letter: each box with a film, a fill, a shadow or a blur behind it, on the element or on the
// layer behind it, as the share of the picture their union covers.
const COVER = `(()=>{const W=innerWidth,H=innerHeight,all=new Uint8Array(W*H),parts={};
  const surface=(s)=>s.visibility!=='hidden'&&+s.opacity>.02&&(s.backgroundImage!=='none'||s.backgroundColor!=='rgba(0, 0, 0, 0)'||s.boxShadow!=='none'||!!s.backdropFilter&&s.backdropFilter!=='none');
  const paint=(part,b)=>{const g=parts[part]||=new Uint8Array(W*H);for(let y=Math.max(0,Math.round(b.top));y<Math.min(H,Math.round(b.bottom));y++)for(let x=Math.max(0,Math.round(b.left));x<Math.min(W,Math.round(b.right));x++)g[y*W+x]=all[y*W+x]=1};
  const shown=(e)=>e.checkVisibility({visibilityProperty:true,opacityProperty:true,checkOpacity:true,checkVisibilityCSS:true});
  const look=(part,selector,layer,own=true)=>{for(const e of document.querySelectorAll(selector)){if(!shown(e))continue;const b=e.getBoundingClientRect();if(!b.width)continue;
    if(own&&surface(getComputedStyle(e)))paint(part,b);
    if(layer){const s=getComputedStyle(e,layer);if(s.content!=='none'&&surface(s))paint(part,{left:b.left+(parseFloat(s.left)||0),right:b.right-(parseFloat(s.right)||0),top:b.top+(parseFloat(s.top)||0),bottom:b.bottom-(parseFloat(s.bottom)||0)})}}};
  look('throttle','#quadrant','::before');look('throttle','#throttleSlot,#throttleLever');
  look('weapons','#gunButton,#bombButton,#seekerButton','::before');look('selector','#salvoMode','::before');
  // Where each half of the switch has its film on a layer inside it, that layer is counted: the half's own box reaches past the
  // switch and carries only the line between the words. A version with the film on the half itself is counted there.
  for(const e of document.querySelectorAll('#salvoMode span')){const layered=getComputedStyle(e,'::after').content!=='none';e.setAttribute('data-look',layered?'layer':'own')}
  look('selector','#salvoMode span[data-look=layer]','::after',false);look('selector','#salvoMode span[data-look=own]');
  for(const e of document.querySelectorAll('#salvoMode span'))e.removeAttribute('data-look');
  look('top','#touchTop button','::before');
  const share=(g)=>+(100*g.reduce((n,v)=>n+v,0)/(W*H)).toFixed(2);
  return{total:share(all),...Object.fromEntries(Object.entries(parts).map(([k,g])=>[k,share(g)]))}})()`;
const PLACES = `[...document.querySelectorAll('${TARGETS}')].filter((e)=>e.getBoundingClientRect().width).map((e)=>{const b=e.getBoundingClientRect();return{id:e.id,x:+b.left.toFixed(1),y:+b.top.toFixed(1),w:+b.width.toFixed(1),h:+b.height.toFixed(1)}})`;

// The words the controls print, for tools/contrast.py: the picture, the same with the ink taken away, and where each word is. A word
// on the view keeps its dark halo and loses its glow; a word on glass is judged against the glass alone.
const PROBE = `(()=>{const boxes=[];for(const root of document.querySelectorAll('#touch,#brand'))for(const el of [root,...root.querySelectorAll('*')]){
  if(![...el.childNodes].some((n)=>n.nodeType===3&&n.textContent.trim()))continue;
  if(!el.checkVisibility({visibilityProperty:true,opacityProperty:true,checkOpacity:true,checkVisibilityCSS:true}))continue;
  const range=document.createRange();range.selectNodeContents(el);const r=range.getBoundingClientRect(),cs=getComputedStyle(el);if(!r.width)continue;
  const text=el.textContent.trim().replace(/\\s+/g,' ');
  const host=el.closest('.key,#quadrant'),glass=!!host&&getComputedStyle(host,'::before').visibility!=='hidden';
  boxes.push({id:el.id||el.closest('[id]').id,text,x:r.left,y:r.top,w:r.width,h:r.height,color:cs.color,opacity:1,fontSize:parseFloat(cs.fontSize),fontWeight:cs.fontWeight,offscreen:r.right>innerWidth+.5||r.left<-.5||r.bottom>innerHeight+.5||r.top<-.5,overflow:false});
  el.setAttribute('data-ink',glass?'glass':'bare')}
  for(const el of document.querySelectorAll('[data-ink]')){for(const q of ['color','-webkit-text-fill-color'])el.style.setProperty(q,'transparent','important');
    if(el.closest('.key,#quadrant'))el.style.setProperty('text-shadow',el.dataset.ink==='glass'?'none':'var(--halo)','important')}
  return boxes})()`;
const UNPROBE = "for(const el of document.querySelectorAll('[data-ink]')){for(const q of ['color','-webkit-text-fill-color','text-shadow'])el.style.removeProperty(q);el.removeAttribute('data-ink')}true";

async function run(version, over, size) {
  const key = `${size.w}x${size.h}`, dir = version === 'after' ? out : path.join(out, 'before');
  const cells = path.join(out, version === 'after' ? 'contrast' : 'contrast-before');
  for (const d of [dir, cells, path.join(out, 'extra')]) mkdirSync(d, { recursive: true });
  const p = await openGame({ phone: true, live: true, over, size: { width: size.w, height: size.h, dsf: 2 },
    before: "for(const t of ['deviceorientation','devicemotion'])addEventListener(t,(e)=>{if(e.isTrusted)e.stopImmediatePropagation()},true)" });
  const { send } = p, js = p.run;
  const painted = () => js('new Promise((r)=>requestAnimationFrame(()=>requestAnimationFrame(r)))');
  const shot = async () => Buffer.from((await send('Page.captureScreenshot', { format: 'png' })).data, 'base64');
  const box = (selector) => js(`(()=>{const b=document.querySelector('${selector}').getBoundingClientRect();return{x:b.left+b.width/2,y:b.top+b.height/2,top:b.top,w:b.width,h:b.height}})()`);
  const down = (at, timestamp) => send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ id: 1, x: at.x, y: at.y }], timestamp });
  const up = (timestamp) => send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [], timestamp });
  const tap = async (selector) => { const at = Date.now() / 1000; await down(await box(selector), at); await js('__go(1/60)'); await up(at + .06); await js('__go(1/60)'); };
  const settle = async () => { let last = -1, same = 0; for (let i = 0; i < 80 && same < 5; i++) { const n = await js('(()=>{for(let i=0;i<3;i++)range.renderOnce(0);return range.renderer.info.memory.textures*1e5+range.renderer.info.memory.geometries})()'); same = n === last ? same + 1 : 0; last = n; await sleep(90); } };
  const covers = {}, places = {};
  const cell = async (name) => {
    await painted(); const frame = await shot(), boxes = await js(PROBE);
    // The switch's words change their colour over a moment, which would leave some of the ink behind.
    await js(DONE); await painted(); const bare = await shot(); await js(UNPROBE); await js(DONE);
    const at = path.join(cells, `${key}-${name}`);
    writeFileSync(`${at}.png`, frame); writeFileSync(`${at}-backdrop.png`, bare);
    writeFileSync(`${at}.json`, JSON.stringify({ name: `${key}-${name}`, boxes: boxes.map((b) => ({ ...b, x: b.x * 2, y: b.y * 2, w: b.w * 2, h: b.h * 2 })) }));
  };
  const take = async (moment, extra = false) => {
    await js(DONE); await painted();
    writeFileSync(path.join(extra ? path.join(out, 'extra') : dir, `${key}-${moment}.png`), await shot());
    if (!extra) { covers[moment] = await js(COVER); places[moment] = await js(PLACES); await cell(moment); }
  };
  const state = () => js(`(()=>({aloft:document.body.classList.contains('aloft'),salvo:range.engagement.salvo,switched:document.getElementById('salvoMode').classList.contains('multiple'),boxed:range.engagement.boxed.length,bombs:range.flight.bombs,flying:range.effects.bombs.length,
    watch:document.getElementById('bombButton').classList.contains('watch'),reheat:document.getElementById('quadrant').classList.contains('reheat'),sliding:document.getElementById('quadrant').classList.contains('sliding'),paused:range.paused}))()`);
  const staged = async (moment, ok) => { const s = await state(); check(`${version} ${key} ${moment} is staged`, ok(s) && s.switched === s.salvo, s); };
  // The middle of the letters of each word of the switch, SINGLE first.
  const words = () => js("[...document.querySelectorAll('#salvoMode span')].map((e)=>{const r=document.createRange();r.selectNodeContents(e);const b=r.getBoundingClientRect();return{x:b.left+b.width/2,y:b.top+b.height/2,left:+b.left.toFixed(2),top:+b.top.toFixed(2)}})");
  const stood = {};
  const still = async (moment) => { if (version !== 'after') return; const now = await words(); check(`${key} ${moment}: the two words stand where they did at ENTER`, now.every((w, i) => w.left === stood.enter[i].left && w.top === stood.enter[i].top), { enter: stood.enter, now }); };

  await js(`(()=>{const s=document.documentElement.style;for(const [n,v] of Object.entries(${JSON.stringify(size.insets)}))s.setProperty(n,v);dispatchEvent(new Event('resize'));return true})()`);
  await send('DeviceOrientation.setDeviceOrientationOverride', { alpha: 0, beta: 0, gamma: -50 });
  { const at = Date.now() / 1000; await down(await box('#start'), at); await sleep(60); await up(at + .06); }
  await p.until('range.input.running', 20); await p.until('range.view.picture.land.settled&&range.view.picture.paving.settled', 90); await sleep(3500);
  await js('range.touch.fallbackNoted=true;true');
  await take('1-enter'); await staged('1-enter', (s) => !s.aloft);
  stood.enter = await words();
  // The switch's two halves: SALVO, which is chosen, lit and SINGLE not.
  await js(DONE); const lit = await js("[...document.querySelectorAll('#salvoMode span')].map((e)=>getComputedStyle(e).color)");
  check(`${version} ${key} the chosen half of the switch is the lit one`, lit[1] === 'rgb(189, 246, 212)' && lit[0] !== lit[1], lit);
  await js(HELPERS);

  const range = '{at:[-960,400,-1870]}';
  let clear;
  const pose = async (where, seconds = 1.2) => { await js(`__put(${where})`); await js('__go(.2)'); await settle(); await js(`__go(${seconds})`); };

  // The traffic moves, so the heading is the first of these with nothing ahead to box.
  for (const yaw of [-62, -95, -130, 160, 100, 55]) { clear = `{at:[-300,700,-1500],yaw:${yaw},pitch:1}`; await pose(clear); if (!(await state()).boxed) break; }
  await take('2-clear'); await staged('2-clear', (s) => s.aloft && !s.boxed && !s.flying && !s.reheat); await still('2-clear');
  await pose(range, .5); await take('3-salvo'); await staged('3-salvo', (s) => s.aloft && s.salvo && s.boxed > 1); await still('3-salvo');
  const at = Date.now() / 1000; await down(stood.enter[0], at); await js('__go(1/60)');
  if (version === 'after') { await take('selector-pressed', true); await still('selector pressed'); }
  await up(at + .06); await js('__go(.3)'); await take('4-single'); await staged('4-single', (s) => s.aloft && !s.salvo && s.bombs === 6 && !s.flying && !s.paused); await still('4-single');
  await tap('#bombButton'); await js('__go(.5)'); await take('5-hold'); await staged('5-hold', (s) => !s.salvo && s.watch && s.flying === 1 && s.bombs === 5);
  // Back to SALVO by the switch itself, which is the one thing that changes what the switch says.
  await pose(clear.replace('}', ',salvo:false}'));
  { const at = Date.now() / 1000; await down(stood.enter[1], at); await js('__go(1/60)'); await up(at + .06); await js('__go(1)'); }
  const slot = await box('#throttleSlot'); await down({ x: slot.x, y: slot.top + 1 }, Date.now() / 1000); await js('__go(.6)');
  await take('6-throttle'); await staged('6-throttle', (s) => s.aloft && s.salvo && s.reheat && s.sliding); await still('6-throttle');
  await up(Date.now() / 1000); await js('__go(.2)');

  // On a still white view and a still black one, the switch each way round. An earlier version is measured on the same. The
  // canvas itself is turned flat, so that the page is put together as it is in flight: over a bare page with the canvas hidden
  // some words are drawn with coloured subpixel edges, which a phone does not do and which read lower.
  const flat = async () => {
    for (const [name, filter, salvo] of [['white', 'brightness(0) invert(1)', true], ['white-single', 'brightness(0) invert(1)', false], ['black', 'brightness(0)', true]]) {
      // The switch is repainted as a sortie is reset, so the mode is set before the pose and not only by it.
      await js(`range.engagement.salvo=${salvo};true`);
      await pose(clear.replace('}', `,salvo:${salvo}}`)); await staged(name, (s) => s.aloft && s.salvo === salvo);
      await js(`range.renderer.domElement.style.filter='${filter}';true`);
      if (version === 'after') await take(name, true); else { await js(DONE); await painted(); }
      await cell(name);
      await js("range.renderer.domElement.style.filter='';true");
    }
  };
  if (version !== 'after') await flat();

  if (version === 'after') {
    // Full reheat with nothing on the lever: no panel, no gate legends, the slot with its own edge and its lit band.
    await pose(clear.replace('}', ',throttle:1.12}')); await js(DONE);
    await take('reheat', true); await cell('reheat');
    const lever = await js("(()=>{const q=document.getElementById('quadrant'),s=(e,p)=>getComputedStyle(e,p);return{reheat:q.classList.contains('reheat'),sliding:q.classList.contains('sliding'),panel:s(q,'::before').visibility,gates:[...q.querySelectorAll('.gate')].map((e)=>s(e).opacity),value:s(document.getElementById('throttleValue')).opacity,lamp:s(document.getElementById('throttleReheat')).boxShadow}})()");
    check(`${key} full reheat with no thumb on the lever brings back no panel and no legend, and the band is lit`, lever.reheat && !lever.sliding && lever.panel === 'hidden' && lever.gates.every((o) => o === '0') && lever.value === '0' && lever.lamp !== 'none', lever);
    // Bright cloud, dark land, and past either: a white and a black view.
    await pose('{at:[-300,1500,-1500],yaw:14,pitch:38}', .4); await take('sky', true); await cell('sky');
    await pose('{at:[-2500,1100,-1200],yaw:60,pitch:-34}', .4); await take('land', true); await cell('land');
    await flat();
    // The fade part of the way through, from a new sortie's glass.
    await js(`__put(${clear})`); await painted(); await js("document.getAnimations().forEach((a)=>{if(a.transitionProperty){a.pause();a.currentTime=750}});true"); await painted();
    writeFileSync(path.join(out, 'extra', `${key}-mid-fade.png`), await shot()); await js(DONE);
    // Controls with something to say: a lock, a store reloading and the gun firing.
    await pose(clear);
    await js("(()=>{const r=range,f=r.flight,t=r.engagement.airTargets.find((a)=>a.name.includes('TU-95')),p=t.position;f.position.set(p.x,p.y,p.z+3200);f.attitude.identity();f.velocity.set(0,0,-190);r.input.worldAim=f.velocity.clone().normalize();r.engagement.seeker.enabled=true;f.bombs=0;return true})()");
    await js('__go(3)'); await settle(); const gun = Date.now() / 1000; await down(await box('#gunButton'), gun); await js('__go(.2)');
    await take('speaking', true); await cell('speaking'); await up(Date.now() / 1000); await js('__go(.1)');
    const moments = Object.keys(places);
    const moved = moments.flatMap((m) => places[m].filter((q) => { const was = places['2-clear'].find((o) => o.id === q.id); return !was || Math.abs(was.x - q.x) > .1 || Math.abs(was.y - q.y) > .1 || was.w !== q.w || was.h !== q.h; }).map((q) => [m, q]));
    check(`${key} every touch area stands where it did, at the same size, in all six`, moved.length === 0, moved.slice(0, 5));
    // The switch is touched as two words, each from the line between them to past the switch's top or foot.
    const halves = await js("[...document.querySelectorAll('#salvoMode span')].map((e,i)=>{const b=e.getBoundingClientRect(),x=b.left+b.width/2,own=(y)=>document.elementFromPoint(x,y)?.closest('#salvoMode span')===e;return{id:i?'SALVO':'SINGLE',x:+b.left.toFixed(1),y:+b.top.toFixed(1),w:+b.width.toFixed(1),h:+b.height.toFixed(1),own:own(b.top+1)&&own(b.bottom-1)}})");
    check(`${key} each word's touch area answers from end to end`, halves.length === 2 && halves.every((h) => h.own), halves);
    const all = [...places['2-clear'].filter((q) => q.id !== 'salvoMode'), ...halves], bad = [];
    for (let i = 0; i < all.length; i++) {
      const a = all[i]; if (a.w < 43.9 || a.h < 43.9) bad.push(`${a.id} is ${a.w}x${a.h}`);
      for (const b of all.slice(i + 1)) if (a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y) bad.push(`${a.id} over ${b.id}`);
    }
    check(`${key} every touch area is 44 px or more and none overlaps`, bad.length === 0, bad);
  }
  check(`${version} ${key} no console errors`, !p.logs.some((l) => /^(error|assert)/.test(l)), p.logs.filter((l) => /^(error|assert)/.test(l)).slice(0, 5));
  await p.close();
  return { covers, places };
}

const result = {};
for (const size of SIZES) for (const [version, over] of [['after', null], ...(before ? [['before', before]] : [])]) {
  const key = `${size.w}x${size.h}`;
  try { (result[key] ||= {})[version] = await run(version, over, size); console.log('photographed', version, key); }
  catch (error) { check(`${version} ${key}`, false, String(error.stack || error)); }
}
for (const [key, r] of Object.entries(result)) {
  for (const moment of Object.keys(r.after?.covers || {})) console.log('COVER', key, moment, 'before', JSON.stringify(r.before?.covers[moment]), 'after', JSON.stringify(r.after.covers[moment]));
  if (r.before && r.after) {
    const differ = r.after.places['2-clear'].filter((q) => { const was = r.before.places['2-clear'].find((o) => o.id === q.id); return !was || was.x !== q.x || was.y !== q.y || was.w !== q.w || was.h !== q.h; });
    check(`${key} every touch area is where the earlier version had it`, differ.length === 0, differ);
  }
}
writeFileSync(path.join(out, 'coverage.json'), JSON.stringify(Object.fromEntries(Object.entries(result).map(([k, r]) => [k, Object.fromEntries(Object.entries(r).map(([v, x]) => [v, x.covers]))])), null, 1));
console.log(failed ? `${failed} FAILED` : 'ALL LOOKS STAGED');
process.exit(failed ? 1 : 0);
