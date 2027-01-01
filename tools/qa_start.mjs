// ENTER in the rebuilt page: the eye goes round from the first screen to its place behind the aircraft, every frame of it written down.
//   node tools/qa_start.mjs --out DIR [--tier phone] [--parts move,round,again,asked,reduced,film] [--over DIR] [--break cut|aim|panel|still|across|resume]
//   move     a real press with the power on at once: no jump, the whole aircraft in the picture, the panel gone as it goes, and the aircraft flown by the view behind it from the first frame
//   round    looked round in on the way by a finger or with C held, to the end on either side: the eye goes with it and never cuts across the aircraft
//   again    a new sortie from the screen or the key begins behind the aircraft at once, a pause in the middle of the move takes it up again, and the menu's ENTER makes it once more
//   asked    on a phone that asks before it gives its tilt, the eye stands still under the question, and the whole move is seen after the answer
//   reduced  with no movement wanted there is none, and a short fade in its place
//   film     the move at thirty pictures a second, as film-000.jpg and so on
// `--break` spoils the page and must fail: `cut` puts the eye there at once, `aim` flies by the eye on its way, `panel` leaves the panel up, `still` moves it with no movement wanted, `across` turns by the shorter way in every frame (with `--parts round`), `resume` moves the move on by a fifth of a second as a pause ends (with `--parts again`). Browser job, through the oracle only.
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { openGame } from './game_page.mjs';

const flag = (n, d = null) => { const i = process.argv.indexOf(n); return i < 0 ? d : process.argv[i + 1]; }, out = path.resolve(flag('--out', 'out/start')), phone = flag('--tier') === 'phone', broken = flag('--break'), over = flag('--over');
const parts = flag('--parts', 'move,round,again,asked,reduced').split(','), sleep = (ms) => new Promise((r) => setTimeout(r, ms)); mkdirSync(out, { recursive: true });
let failed = 0; const check = (name, ok, data = '') => { if (!ok) failed++; console.log(ok ? 'PASS' : 'FAIL', name, JSON.stringify(data).slice(0, 1500)); };
const SPOIL = { resume: [['src/camera.js', '? 0 : dt, 0, ENTRY);', '? 0 : dt + (dt && entry.held ? .2 : 0), 0, ENTRY), held = entry.held = !dt && entry.time > 0;']], across: [['src/camera.js', 'const on = b - a - entry.round;', 'entry.round = 0; const on = b - a;']], cut: [['src/main.js', 'chase.enter(stood, flight);', ';']], aim: [['src/main.js', 'input.aim(chase.pilot)', 'input.aim(camera)'], ['src/main.js', '  input.worldAim = camera.getWorldDirection(V3());\n', '']], panel: [['src/main.js', "document.body.classList.add('entering');", ';']], still: [['src/main.js', "!matchMedia('(prefers-reduced-motion: reduce)').matches", 'true']] };
const rewrite = broken && ((name, text) => { for (const [file, was, now] of SPOIL[broken]) if (file === name) { text = text.replace(/\r\n/g, '\n'); if (!text.includes(was)) throw new Error(`nothing to spoil in ${file}`); text = text.replace(was, now); } return text; });
const errorsOf = (g) => g.logs.filter((l) => /^(error|assert)/.test(l));
// Written down after every animation frame: when, where the eye stands from the aircraft, where it looks, its lens, how far the aircraft reaches to the edge, the panel, where the hand points, and for a
// paced view the time the picture worked out in this frame stands for (0 where there was none, null where nothing paces).
const WATCH = `(()=>{const w=window.__eye=[],T=range.camera.position.constructor,P=range.pace;let pic=[0,0];if(P){const next=P.next.bind(P);P.next=(at)=>{const s=next(at);pic=[at,s*1000];return s}}const go=(now)=>{const c=range.camera,f=range.flight,o=c.position,p=f.position,q=c.quaternion;let edge=0;for(const x of[-5.5,5.5])for(const y of[-1.9,3.4])for(const z of[-8,8]){const v=new T(x,y,z).applyQuaternion(f.attitude).add(p).project(c);edge=Math.max(edge,Math.abs(v.x),Math.abs(v.y),v.z<1?0:9)}
 const i=document.getElementById('intro'),s=getComputedStyle(i),a=range.input.worldAim;w.push([now,o.x-p.x,o.y-p.y,o.z-p.z,q.x,q.y,q.z,q.w,c.fov,edge,s.display==='none'?0:+s.opacity,f.velocity.length(),range.input.running?1:0,a?a.x:null,a?a.z:null,P?(pic[0]===now?pic[1]:0):null]);if(w.length<4000)requestAnimationFrame(go)};requestAnimationFrame(go);return 0})()`;
const LATE = phone ? 100 : 60; // milliseconds
const middle = (g, id) => g.run(`(()=>{const b=document.getElementById('${id}').getBoundingClientRect();return[b.left+b.width/2,b.top+b.height/2]})()`);
async function press(g, id) {
  const [x, y] = await middle(g, id);
  if (phone) { await g.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] }); await sleep(40); await g.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); return; }
  for (const type of ['mousePressed', 'mouseReleased']) await g.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1 });
}
const photo = async (g, name) => writeFileSync(path.join(out, `${name}.jpg`), Buffer.from((await g.send('Page.captureScreenshot', { format: 'jpeg', quality: 86 })).data, 'base64'));
const open = (more = {}) => openGame({ phone, live: true, over, rewrite, before: "addEventListener('deviceorientation',(e)=>{if(e.isTrusted)e.stopImmediatePropagation()},true)", ...more });
const rowsOf = async (g) => (await g.run('window.__eye')).map((r) => ({ t: r[0], at: r.slice(1, 4), turn: r.slice(4, 8), lens: r[8], edge: r[9], panel: r[10], speed: r[11], on: r[12], aim: r[13], ahead: r[14], stands: r[15] }));
const far = (a, b) => Math.hypot(...a.at.map((v, i) => v - b.at[i])), angle = (a, b) => 2 * Math.acos(Math.min(1, Math.abs(a.turn.reduce((s, v, i) => s + v * b.turn[i], 0)))) * 180 / Math.PI;
// The part of the record from ENTER on, and what a two second move may do between two of its frames.
function judge(name, rows) {
  // The game's own clock goes no further than LATE in one frame, however late the frame, so on a slow machine the move takes longer to watch.
  const k = rows.findIndex((r) => r.on), f = rows.slice(Math.max(0, k - 1)), jumps = []; let edge = 0; f.forEach((r, i) => { r.game = i ? f[i - 1].game + Math.min(LATE, r.t - f[i - 1].t) : 0; });
  for (let i = 1; i < f.length && f[i].game < 3500; i++) { const dt = (f[i].t - f[i - 1].t) / 1000, away = far(f[i], f[i - 1]), turn = angle(f[i], f[i - 1]), lens = Math.abs(f[i].lens - f[i - 1].lens); edge = Math.max(edge, f[i].edge); if (away > 16 * dt + .35 || turn > 40 * dt + 1.2 || lens > 7 * dt + .3) jumps.push([Math.round(f[i].t - f[0].t), +(dt * 1000).toFixed(0), +away.toFixed(2), +turn.toFixed(1), +lens.toFixed(2)]); }
  check(`${name}: the eye goes round with no jump`, !jumps.length, { jumps, frames: f.length }); check(`${name}: the whole aircraft is in the picture`, edge < .95, { edge: +edge.toFixed(2) });
  const last = f.findLast((r) => r.game < 3500), there = f.find((r) => far(r, last) < .6); const ms = there.game - f[1].game;
  check(`${name}: it takes about two seconds`, far(f[0], last) > 9 && ms > 1200 && ms < 2300, { ms: Math.round(ms), metres: +far(f[0], last).toFixed(1) });
  return f;
}

// Long enough recorded: three and a half seconds of the game's clock since ENTER, and the aircraft rolling.
const MOVED = `(()=>{const w=window.__eye;let s=0;for(let i=w.findIndex((r)=>r[12]);i>0&&i<w.length;i++)s+=Math.min(${LATE},w[i][0]-w[i-1][0]);return s>3600})()&&range.flight.velocity.length()>3.2`;
async function move() {
  const g = await open(); try {
    await photo(g, 'move-before'); await g.run(WATCH); await sleep(300); if (!phone) await g.run('range.input.virtualLock=true;0'); // no mouse is given to a page nobody sits at
    await press(g, 'start'); if (phone) await g.run('range.touch.throttle=1;0'); else await g.until('range.input.running', 5), await g.send('Input.dispatchKeyEvent', { type: 'keyDown', code: 'ShiftLeft', key: 'Shift', windowsVirtualKeyCode: 16 }); await sleep(600); await photo(g, 'move-middle'); await sleep(2000); await g.until(MOVED, 40); await sleep(300); await photo(g, 'move-after');
    const rows = await rowsOf(g), f = judge('ENTER', rows), t = f[0].t, seen = f.filter((r) => r.t > t + 60 && r.t < t + 600), after = f.find((r) => r.t > t + 1100); if (seen.length < 5) console.log('NOT JUDGED how the panel fades: too few frames in the time', seen.length); check('the panel is gone after a second', after.panel === 0); if (seen.length >= 5) check('the panel fades as it goes, and is gone', seen.some((r) => r.panel > .05 && r.panel < .95) && after.panel === 0, { seen: seen.slice(0, 12).map((r) => +r.panel.toFixed(2)), after: after.panel });
    // Read when the game has flown for its time and not at the last frame written. Nobody is at the stick: with the throttle open it
    // flies level into the hill past the runway in about 37 s of the game, and a step here can take a slow machine that long.
    const flown = f.find((r) => r.game > 3600);
    check('it can be flown at once', !!flown && flown.speed > 3, { speed: flown?.speed, game: flown && Math.round(flown.game) });
    if (!phone) { const hand = f.find((r) => r.on && r.aim !== null); check('the hand points where the aircraft does from the first frame, and it runs straight', !!hand && Math.abs(hand.aim) < .05 && hand.ahead < -.9, hand && { aim: hand.aim, ahead: hand.ahead }); }
    check('the panel takes no press and no focus afterwards', await g.run("document.getElementById('intro').classList.contains('hidden')&&!document.body.classList.contains('entering')")); check('move: no error and no missing file', !errorsOf(g).length && !g.missing.length, { errors: errorsOf(g), missing: g.missing });
  } finally { await g.close(); }
}

// The hand is sent from inside the page, once a frame and by the game's own clock, so that where the look has got to and where the eye stands are known for every frame, on a slow machine too.
async function round() {
  for (const side of [1, -1]) {
    const g = await open(); try {
      /* a finger looks round only while the tilt flies */ await g.run(phone ? 'window.__held=setInterval(()=>range.touch.simulate(0,-50),30);0' : 'range.input.virtualLock=true;0'); await press(g, 'start'); await g.until('range.input.running', 5);
      const rows = await g.run(`(async()=>{const c=range.renderer.domElement,I=range.input,W=${g.size.width},H=${g.size.height},rows=[],frame=()=>new Promise(requestAnimationFrame);c.setPointerCapture=()=>{};const x0=${side}>0?W*.2:W*.95,far=${phone ? 520 : 760};let was=x0,game=0,last=0;
        const finger=(k,x)=>c.dispatchEvent(new PointerEvent(k,{pointerId:77,pointerType:'touch',clientX:x,clientY:H*.4,bubbles:true,cancelable:true,isPrimary:true})),mouse=(x)=>document.dispatchEvent(new MouseEvent('mousemove',{movementX:x-was,movementY:0,bubbles:true}));
        last=await frame();${phone ? '' : "Object.defineProperty(I,'pointerHeld',{get:()=>true});I.virtualLock=false;"}${phone ? "finger('pointerdown',x0)" : "document.dispatchEvent(new KeyboardEvent('keydown',{code:'KeyC',key:'c',bubbles:true}))"};
        for(const began=last;game<3000&&last-began<60000;){const now=await frame();game+=Math.min(${LATE},now-last);last=now;const x=x0+${side}*far*Math.min(1,game/800);if(x!==was){${phone ? "finger('pointermove',x)" : 'mouse(x)'};was=x}const p=range.camera.position,f=range.flight.position;rows.push([game,I.look.x,p.x-f.x,p.y-f.y,p.z-f.z])}
        ${phone ? "finger('pointerup',was)" : "document.dispatchEvent(new KeyboardEvent('keyup',{code:'KeyC',key:'c',bubbles:true}))"};return rows})()`);
      const name = side > 0 ? 'looked round to the right' : 'looked round to the left', cuts = []; let most = 0;
      // A frame drawn turns by what the hand did since the one before, and by what the move may do in the time: the hand of this frame may only show in the next.
      const drawn = rows.filter((r, i) => !i || Math.hypot(r[2] - rows[i - 1][2], r[4] - rows[i - 1][4]) > 1e-9); for (let i = 1; i < drawn.length; i++) { const a = drawn[i - 1], b = drawn[i], o = drawn[Math.max(0, i - 2)], d = Math.atan2(b[2], b[4]) - Math.atan2(a[2], a[4]), went = Math.abs(Math.atan2(Math.sin(d), Math.cos(d))) * 180 / Math.PI, may = Math.abs(b[1] - o[1]) * 57.3 + 200 * (b[0] - a[0] + 17) / 1000 + 2; most = Math.max(most, went); if (went > may) cuts.push([Math.round(b[0]), +b[1].toFixed(2), +went.toFixed(0), +Math.hypot(b[2] - a[2], b[3] - a[3], b[4] - a[4]).toFixed(1)]); }
      const turned = Math.max(...rows.map((r) => r[1] * side)); check(`${name} on the way: the look goes to its end`, turned > 2.7 && rows.at(-1)[0] >= 3000, { turned: +turned.toFixed(2) }); check(`${name} on the way: the eye never cuts across the aircraft`, drawn.length > 8 && !cuts.length, { cuts, frames: drawn.length, most: +most.toFixed(1) }); check(`${name}: no error`, !errorsOf(g).length, errorsOf(g));
    } finally { await g.close(); }
  }
}

async function again() {
  const g = await open(); try {
    await g.run(WATCH); await press(g, 'start'); await sleep(700); await g.run('range.setPaused(true)'); await sleep(500); const a = await g.run('range.camera.position.toArray()'); await sleep(700); const b = await g.run('range.camera.position.toArray()'); check('paused on its way, it stands', Math.hypot(...a.map((v, i) => v - b[i])) < 1e-6);
    // The eye as it stood under the pause is kept, so that the first picture back is measured from it.
    await g.run('window.__eye.splice(0,window.__eye.length-1);range.setPaused(false)'); await sleep(500); await g.until('window.__eye.length>40', 30); await sleep(1500); const all = await rowsOf(g), on = all.filter((r, i) => !i || far(r, all[i - 1]) > 1e-9);
    // A step is held against the time its picture stands for: a paced view works one out on some animation frames only, each for all the time since the last; elsewhere every frame has one of its own.
    const jumps = all.slice(1).map((r, i) => [Math.round(r.t - all[0].t), Math.round(r.stands ?? r.t - all[i].t), +far(r, all[i]).toFixed(2)]).filter(([, ms, away]) => away > .016 * Math.min(ms, LATE) + .35); check('and goes on from there', !jumps.length && far(on[0], on.at(-1)) > 2, { frames: on.length, jumps });
    await g.run('window.__eye.length=0;range.reset()'); await sleep(900); const now = (await rowsOf(g)).slice(2); check('a new sortie begins behind the aircraft at once', now.length > 1 && now.every((r) => far(r, on.at(-1)) < 1.5), { off: now.slice(0, 4).map((r) => +far(r, on.at(-1)).toFixed(2)) });
    await g.run('range.setPaused(true)'); await sleep(600); await press(g, 'returnMenu'); await sleep(1500); const menu = await g.run("(()=>{const i=document.getElementById('intro'),s=getComputedStyle(i);return{shown:s.display!=='none',opacity:+s.opacity,inert:i.inert,focus:document.activeElement?.id}})()"); check('the first screen comes back whole', menu.shown && menu.opacity === 1 && !menu.inert, menu);
    await g.run('window.__eye.length=0;0'); await sleep(200); await press(g, 'start'); await sleep(1500); await g.until(MOVED.replace(/&&.*/, ''), 40); judge('ENTER once more', await rowsOf(g)); check('again: no error and no missing file', !errorsOf(g).length && !g.missing.length, { errors: errorsOf(g), missing: g.missing });
  } finally { await g.close(); }
}

async function asked() {
  if (!phone) { console.log('SKIP asked: only a phone asks'); return; }
  const g = await openGame({ phone, live: true, over, rewrite, before: "addEventListener('deviceorientation',(e)=>{if(e.isTrusted)e.stopImmediatePropagation()},true);DeviceOrientationEvent.requestPermission=()=>new Promise((yes)=>{window.__answer=()=>yes('granted')})" }); try {
    await g.run(WATCH); await sleep(300); await press(g, 'start'); await g.until('!!window.__answer', 5); await sleep(3000); await photo(g, 'asked-waits');
    const says = await g.run('document.body.innerText'); check('and nothing says there is no tilt while it is being asked for', !/TILT UNAVAILABLE/i.test(says), says.replace(/\s+/g, ' ').slice(0, 300));
    const f = await rowsOf(g), k = f.findIndex((r) => r.on), wait = f.slice(k), off = Math.max(...wait.map((r) => far(r, f[Math.max(0, k - 1)])));
    check('under the question the eye stands where it stood', wait.length > 5 && off < .1, { frames: wait.length, metres: +off.toFixed(3) });
    await g.run('window.__eye.length=0;window.__answer();0'); await sleep(2000); await g.until(MOVED.replace(/&&.*/, ''), 40); judge('after the answer', await rowsOf(g)); check('asked: no error', !errorsOf(g).length, errorsOf(g));
  } finally { await g.close(); }
}

async function reduced() {
  const g = await open({ first: ({ send }) => send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] }) }); try {
    await g.run("document.addEventListener('animationstart',(e)=>{(window.__comes||=[]).push([e.target.id,e.animationName,getComputedStyle(e.target).animationDuration])},true);0"); await g.run(WATCH); await sleep(200); await press(g, 'start'); await sleep(2500);
    const f = await rowsOf(g), k = f.findIndex((r) => r.on), rest = f.slice(k + 1), last = f.at(-1), fades = await g.run('window.__comes||[]'); check('with no movement wanted the eye is there at once', rest.length > 1 && rest.every((r) => far(r, last) < 1.5), { off: rest.slice(0, 5).map((r) => +far(r, last).toFixed(2)) });
    check('and the view comes up in a short fade', fades.some(([id, name]) => id === 'view' && name === 'comes'), fades); check('reduced: the panel is gone', f.find((r) => r.t > f[k].t + 900).panel === 0); check('reduced: no error', !errorsOf(g).length, errorsOf(g));
  } finally { await g.close(); }
}

async function film() {
  const g = await openGame({ phone, over, rewrite }); try {
    // The page's clock stands: every picture is asked for, and the fades are put where they would be.
    await photo(g, 'film-000'); await g.run("(()=>{const real=window.setTimeout;window.__late=[];window.setTimeout=(f,ms,...a)=>ms===700?(window.__late.push(f),0):real(f,ms,...a);range.start();window.setTimeout=real;return 0})()");
    for (let n = 1; n <= 90; n++) { const t = n * 1000 / 30; await g.run(`(()=>{if(${n}===1)range.flight.throttle=1;range.input.keys.add('ShiftLeft');range.renderOnce(1/30);for(const a of document.getAnimations()){a.pause();a.currentTime=Math.min(${t},(a.effect.getComputedTiming().endTime||0)-.01)}if(${t}>=700)while(window.__late.length)window.__late.pop()();return 0})()`); await photo(g, `film-${String(n).padStart(3, '0')}`); }
    check('film', !errorsOf(g).length, errorsOf(g));
  } finally { await g.close(); }
}

setTimeout(() => { console.log('FAIL no end after 15 minutes'); process.exit(1); }, 900000).unref();
for (const n of parts) { try { await { move, round, again, asked, reduced, film }[n](); } catch (error) { check(n, false, String(error.stack || error).slice(0, 900)); } }
console.log(failed ? 'FAIL' : 'PASS', 'start,', failed, 'failed'); process.exit(failed ? 1 : 0);
