// The game played with a controller, in the rebuilt page on both levels: navigator.getGamepads is pretended, everything else is the
// page's own. Every button, the menus, taking over from the mouse, the keys and a finger and giving back, the controller's sheet and
// words, and a controller that goes away. Browser job.
//   node tools/qa_pad.mjs --out DIR [--tier desktop|phone] [--over DIR]
// `--over` serves an earlier version's files from a folder in the tree: its checks must fail. The pictures are to be looked at.
// What only a real controller shows is not here (docs/notes/controller.md).
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { openGame } from './game_page.mjs';

const flag = (n, d = null) => { const i = process.argv.indexOf(n); return i < 0 ? d : process.argv[i + 1]; };
const out = path.resolve(flag('--out', 'out/pad')), over = flag('--over'), only = flag('--tier');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
mkdirSync(out, { recursive: true });
let failed = 0;
const check = (name, ok, data = '') => { if (!ok) failed++; console.log(ok ? 'PASS' : 'FAIL', name, JSON.stringify(data).slice(0, 700)); };
setTimeout(() => { console.log('FAIL no end after 14 minutes'); process.exit(1); }, 840000).unref();

const AT = { a: 0, b: 1, x: 2, y: 3, lb: 4, rb: 5, lt: 6, rt: 7, view: 8, menu: 9, up: 12, down: 13, left: 14, right: 15 };
const BEFORE = `(()=>{
  const pad={id:'Xbox Wireless Controller Extended Gamepad',index:0,connected:true,mapping:'standard',axes:[0,0,0,0],buttons:Array.from({length:17},()=>({pressed:false,value:0}))};
  let there=false;
  Object.defineProperty(navigator,'getGamepads',{configurable:true,value:()=>[there?pad:null,window.__second||null,null,null]});
  window.__pad=pad;
  // Where a browser asks leave for the tilt, it gives it only to the player's own hand.
  window.__asked=[];
  if(window.DeviceOrientationEvent)DeviceOrientationEvent.requestPermission=()=>{const hand=navigator.userActivation.isActive;__asked.push(hand);return hand?Promise.resolve('granted'):Promise.reject(new Error('NotAllowedError'))};
  window.__there=(on)=>{there=on;dispatchEvent(new Event(on?'gamepadconnected':'gamepaddisconnected'));return true};
  // No reading from a sensor the machine itself may have: the picture is held as the emulated phone stands.
  for(const type of ['deviceorientation','devicemotion'])addEventListener(type,(e)=>{if(e.isTrusted)e.stopImmediatePropagation()},true);
  // The time the game has been given, as it counts it: a slow machine draws few frames a second and the sim goes by its frames.
  let last=0;window.__flown=0;
  const count=(now)=>{if(last)window.__flown+=Math.min((now-last)/1000,.06);last=now;requestAnimationFrame(count)};requestAnimationFrame(count);
})()`;
const STATE = `(()=>{const i=range.input,f=range.flight,e=range.engagement,body=document.body.classList,basis=f.basis(),at=document.activeElement,hidden=(id)=>document.getElementById(id).classList.contains('hidden');
  return {pad:body.contains('pad'),padfly:body.contains('padfly'),padLock:!!i.padLock,locked:i.locked,pointer:!!document.pointerLockElement,paused:i.paused,running:!!i.running,
    focus:at?.id||at?.tagName,outline:at?getComputedStyle(at).outlineStyle:'none',bank:Math.atan2(-basis.right.y,basis.up.y)*180/Math.PI,climb:Math.asin(f.velocity.y/Math.max(1,f.velocity.length()))*180/Math.PI,
    throttle:f.throttle,rounds:f.rounds,bombs:f.bombs,gear:f.gear,ground:f.onGround,crashed:f.crashed,gun:!!i.gunHeld,zoom:!!i.zoomHeld,watch:!!i.watchHeld,following:!!range.followingMunition,
    look:i.look.x,seeker:e.seeker.enabled,marked:!!e.next,fov:range.camera.fov,away:range.camera.position.distanceTo(f.position),lever:range.touch?.throttle,
    hint:document.getElementById('hint').textContent,status:document.getElementById('status').innerText,help:!hidden('help'),tour:!!range.tour,level:document.getElementById('sensitivity').value,
    v:[f.velocity.x,f.velocity.y,f.velocity.z]}})()`;
// Up and away from the field, level at 200 m/s heading down the runway's line.
// SINGLE comes with it: a press here is one button for one store, whatever the circle holds. A salvo's press and hold are qa_strike's.
const ALOFT = `(()=>{const f=range.flight;range.engagement.salvo=false;f.position.set(-1000,900,2000);f.velocity.set(0,0,-200);f.attitude.identity();
  Object.assign(f,{onGround:false,grounded:false,gear:false,gearPosition:0,airborneTime:30,throttle:.7,crashed:false});range.instructor.stallLatched=false;return true})()`;
const turned = (a, b) => Math.acos(Math.min(1, (a[0] * b[0] + a[1] * b[1] + a[2] * b[2]) / (Math.hypot(...a) * Math.hypot(...b)))) * 180 / Math.PI;

// A missile let go at the first enemy.
const LOOSED = "(()=>{const r=range,e=r.engagement;Object.assign(e.seeker,{enabled:true,warm:1,locked:true,target:e.airTargets[0]});return e.launch(r.flight)})()";
// What says to follow a weapon in the air: the button it names, a key or a second button beside it, and whether that lies over another word of its cap.
const FOLLOWS = `(()=>{const seen=(e)=>!!e&&!!e.getClientRects().length&&getComputedStyle(e).visibility!=='hidden',name=(e)=>e.querySelector('svg')?.getAttribute('aria-label')??e.textContent;
  if(!document.body.classList.contains('touch'))return[...document.querySelectorAll('.follow')].filter(seen).map((e)=>({at:e.id,button:name(e.querySelector('.watchKey')),other:false,over:false}));
  return['bombButton','seekerButton'].map((id)=>document.getElementById(id)).filter((e)=>e.classList.contains('watch')).map((e)=>{const tag=e.querySelector('.padWatch'),t=tag.getBoundingClientRect();
    const words=[...e.querySelectorAll('.name,.say,.value')].filter(seen).map((w)=>{const range=document.createRange();range.selectNodeContents(w);return range.getBoundingClientRect()});
    return{at:e.id,button:seen(tag)?name(tag):'',other:seen(e.querySelector('.padName')),over:words.some((w)=>Math.min(w.bottom,t.bottom)-Math.max(w.top,t.top)>1&&Math.min(w.right,t.right)-Math.max(w.left,t.left)>0),
      inside:((c)=>t.left>=c.left&&t.right<=c.right&&t.top>=c.top&&t.bottom<=c.bottom)(e.getBoundingClientRect())}})})()`;

async function level(tier) {
  const phone = tier === 'phone';
  const g = await openGame({ phone, live: true, before: BEFORE, over });
  const say = (name, ok, data) => check(`${tier}: ${name}`, ok, data);
  const state = () => g.run(STATE);
  const set = (name, down) => g.run(`(()=>{const b=__pad.buttons[${AT[name]}];b.pressed=${down};b.value=${down ? 1 : 0};return true})()`);
  // Enough frames for the game to have read the controller, and `fly` enough of them for it to have had that many seconds.
  const frames = (n = 4) => g.run(`new Promise((r)=>{let n=${n};const f=()=>(--n>0?requestAnimationFrame(f):r(true));requestAnimationFrame(f)})`);
  const fly = (seconds) => g.run(`new Promise((r)=>{const end=__flown+${seconds};const f=()=>(__flown>=end?r(true):requestAnimationFrame(f));requestAnimationFrame(f)})`);
  const press = async (name, hold = 100) => { await set(name, true); await frames(); await sleep(hold); await set(name, false); await frames(); await sleep(hold); };
  const sticks = (lx = 0, ly = 0, rx = 0, ry = 0) => g.run(`(__pad.axes=[${lx},${ly},${rx},${ry}],true)`);
  const picture = async (name) => { const { data } = await g.send('Page.captureScreenshot', { format: 'jpeg', quality: 85 }); writeFileSync(path.join(out, `${tier}-${name}.jpg`), Buffer.from(data, 'base64')); };
  const box = (selector) => g.run(`[...document.querySelectorAll('${selector}')].filter((e)=>e.getClientRects().length).map((e)=>{const r=e.getBoundingClientRect();return{id:e.id||e.tagName,x:r.left,y:r.top,r:r.right,b:r.bottom,sh:e.scrollHeight,ch:e.clientHeight}})`);
  // `panels`: the throttle, the weapons and the readings too, which a paused phone still shows.
  const clear = async (name, panels = false) => {
    const boxes = await box(`#status button, #settings${panels ? ', #quadrant, #touchWeapons .key, #telemetry' : ''}`), size = await g.run('[innerWidth,innerHeight]');
    const over = boxes.flatMap((a, i) => boxes.slice(i + 1).filter((b) => a.x < b.r - 1 && b.x < a.r - 1 && a.y < b.b - 1 && b.y < a.b - 1).map((b) => `${a.id} over ${b.id}`));
    const out_ = boxes.filter((a) => a.x < 0 || a.y < 0 || a.r > size[0] || a.b > size[1]).map((a) => a.id);
    say(`${name}: the buttons stand on the screen and clear of each other`, boxes.length > 1 && !over.length && !out_.length, { over, off: out_, size });
  };
  // Moves the focus with the D-pad until it is on `id`, trying each way.
  const to = async (id) => {
    for (const way of ['up', 'left', 'down', 'right']) for (let i = 0; i < 12; i++) {
      const s = await state();
      if (s.focus === id) return true;
      if (!s.pad) return false;
      await press(way, 40);
    }
    return (await state()).focus === id;
  };
  // A presses only what the focus was brought to.
  const go = async (id) => { const there = await to(id); if (there) await press('a'); return there; };
  const top = () => g.run("['helpToggle','pauseButton'].map((id)=>document.getElementById(id).textContent).join(' / ')");
  // What each cap shows above its name: a word, or the shape drawn there.
  // Read as it is with nothing of its own in the air, when it names the button that follows that.
  const caps = () => g.run("['gunButton','bombButton','seekerButton'].map((id)=>{const e=document.getElementById(id),t=e.querySelector('.padName'),up=e.classList.contains('watch');e.classList.remove('watch');const said=!t||!t.getClientRects().length?'':t.querySelector('svg')?.getAttribute('aria-label')??t.textContent;if(up)e.classList.add('watch');return said})");
  // The drawn shapes under a selector: each one's width and height as a share of the type it stands in.
  const sizes = (selector) => g.run(`[...document.querySelectorAll('${selector} svg.shape')].filter((s)=>s.getClientRects().length).map((s)=>{const r=s.getBoundingClientRect(),f=parseFloat(getComputedStyle(s.parentElement).fontSize);return [r.width/f,r.height/f]})`);
  const inLine = (list) => list.length > 0 && list.flat().every((n) => n > .6 && n < 1.4);
  // Which of these are on the screen.
  const shown = (...ids) => g.run(`${JSON.stringify(ids)}.filter((id)=>document.getElementById(id)?.getClientRects().length).join()`);
  const tap = async (x, y) => { await g.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] }); await sleep(60); await g.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await sleep(250); };

  try {
    let s = await state();
    say('with no controller the page is as it was', !s.pad && !s.padLock, s);
    const lines = await shown('introKeys', 'introTouch', 'introPad');
    say('and its first screen says only how to fly it without one', lines === (phone ? 'introTouch' : 'introKeys'), lines);
    // A browser shows a controller to a page at its first press, with the button still down.
    await set('a', true);
    await g.run('__there(true)'); await frames(); await set('a', false); await frames(); await sleep(150);
    s = await state();
    say('the first press shows the controller to the page and starts nothing', s.pad && !s.running && s.focus === 'start' && s.outline !== 'none', s);
    await picture('intro');

    // Menus: the D-pad and the stick move a focus that can be seen, from ENTER to the island tour first.
    await press('down');
    const moved = (await state()).focus;
    say('D-pad down moves the focus off ENTER to the island tour', moved === 'menuTour', { moved });
    await press('up');
    say('and up is on ENTER', (await state()).focus === 'start');
    await sticks(0, .9); await frames(); await sticks(); await frames(); await sleep(150);
    const stick = (await state()).focus;
    say('the stick moves it as the D-pad does, a step at a time', stick === moved && stick !== 'BODY', { stick, moved });
    await go('start'); await sleep(900);
    s = await state();
    say('A on ENTER begins the sortie, held by the controller with no pointer lock', s.running && s.padLock && s.locked && !s.pointer && s.padfly && !s.paused, s);
    await picture('ramp');

    // Flying.
    await set('rb', true); await fly(.9); await set('rb', false);
    s = await state();
    say('the right shoulder opens the throttle', s.throttle > .3, s);
    const open = (await state()).throttle;
    await set('lb', true); await fly(1.8); await set('lb', false); await frames();
    say('the left shoulder closes it', open > .3 && (await state()).throttle < .1, { open });
    await g.run(ALOFT); await fly(.5);
    await picture('flight');
    await sticks(.9, 0); await fly(.7);
    s = await state();
    say('the stick right rolls right', s.bank > 40, s);
    const banked = s.bank;
    await sticks(); await fly(2.6);
    s = await state();
    say('let go, it rolls upright and stays level', banked > 40 && Math.abs(s.bank) < 8 && Math.abs(s.climb) < 4, s);
    await sticks(0, .8); await fly(.9); await sticks(); await fly(1.5);
    s = await state();
    say('stick back is nose up, and the climb is kept', s.climb > 4 && Math.abs(s.bank) < 8, s);
    await g.run(ALOFT); await fly(.3);

    const before = await state();
    await set('rt', true); await fly(.5);
    s = await state();
    await set('rt', false); await frames();
    say('the right trigger fires the gun, and lets go', s.gun && s.rounds < before.rounds && !(await state()).gun, { before: before.rounds, held: s });
    await press('up'); await fly(.3);
    const chosen = await g.run('({selected:range.engagement.selected?.name??null,notice:range.engagement.notice})');
    say('D-pad up selects a target', !!chosen.selected || /TARGET/.test(chosen.notice), chosen);
    await press('a'); await fly(.3);
    say('A switches the seeker on', (await state()).seeker);
    await press('x'); await fly(.3);
    s = await state();
    say('X releases a bomb', s.bombs === before.bombs - 1, { before: before.bombs, bombs: s.bombs });
    await set('b', true); await fly(.5);
    s = await state();
    say('B held watches the weapon', s.watch && s.following, s);
    const watched = s.following;
    await set('b', false); await fly(.4);
    say('and let go gives the view back', watched && !(await state()).following);
    const near = (await state()).away;
    await press('y'); await fly(.9);
    say('Y changes the camera distance', (await state()).away > near + 6, { near, far: (await state()).away });
    await press('y');
    const gear = (await state()).gear;
    await press('down'); await fly(1.2);
    say('D-pad down works the gear, and it stays so', (await state()).gear === !gear, { gear });
    await press('down'); await fly(.3);
    const wide = (await state()).fov;
    await set('lt', true); await fly(.7);
    s = await state(); await set('lt', false);
    say('the left trigger zooms', s.zoom && s.fov < wide - 8, { wide, narrow: s.fov });
    await sticks(0, 0, .9, 0); await fly(.7);
    s = await state();
    await picture('look');
    await sticks(); await fly(1.2);
    say('the right stick looks round, and the view comes back', s.look > 1.5 && Math.abs((await state()).look) < .05, { looked: s.look });

    // Words.
    await g.run(ALOFT); await g.run('range.flight.velocity.set(0,0,-55);true'); await fly(.5);
    s = await state();
    say('the stall is told for a stick', /LEFT STICK|LOWER THE NOSE/.test(s.hint) && !/TILT/.test(s.hint), { hint: s.hint });
    await g.run(ALOFT); await fly(.4);

    // The sheet.
    await press('view'); await sleep(300);
    s = await state();
    const sheet = await g.run("(()=>{const e=(id)=>document.getElementById(id),shows=(id)=>e(id)?getComputedStyle(e(id)).display:'';return{pad:shows('padList'),keys:shows('keyList'),shown:e('help').getClientRects().length,text:e('padList')?.innerText.slice(0,80)}})()");
    say('View shows the controller\'s own sheet', s.help && sheet.shown && sheet.pad === 'grid' && sheet.keys === 'none', sheet);
    if (!phone) say('the buttons at the top name the controller\'s', await top() === 'HIDE CONTROLS · VIEW / PAUSE · MENU', await top());
    await picture('sheet');
    const [help] = await box('#help'), size = await g.run('[innerWidth,innerHeight]');
    say('the sheet stands on the screen with nothing to scroll', !!help && help.x >= 0 && help.y >= 0 && help.r <= size[0] && help.b <= size[1] && help.sh <= help.ch + 1, { help, size });
    const opened = (await state()).help;
    await press('view'); await sleep(300);
    say('and View puts it away', opened && !(await state()).help);

    if (phone) {
      const names = await caps();
      say('the caps step back and name their buttons', names.join() === 'RT,X,A' && Number(await g.run("getComputedStyle(document.getElementById('touchWeapons')).opacity")) < .8, names);
    }

    // A PlayStation controller taken up in its place: its own names, the face buttons drawn.
    const sonyId = phone ? 'DUALSHOCK 4 Wireless Controller Extended Gamepad' : 'Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 09cc)';
    await g.run(ALOFT); await g.run(`__pad.id='${sonyId}';true`); await frames(); await sleep(200);
    await g.run("range.engagement.message('MISSILE AWAY · HOLD U TO FOLLOW');true"); await fly(.4);
    const line = await g.run("({html:document.getElementById('hint').innerHTML,text:document.getElementById('hint').textContent})");
    say('a PlayStation pad taken up in flight: the watch words draw the circle', /aria-label="Circle"/.test(line.html) && /HOLD +TO FOLLOW/.test(line.text), line);
    const drawn = await sizes('#hint');
    say('and the circle is drawn at the size of its words', inLine(drawn), drawn);
    await picture('sony-line');
    if (phone) {
      const names = await caps();
      say('the caps name R2, the square and the cross', names.join() === 'R2,Square,Cross', names);
      const onCaps = await sizes('#touchWeapons');
      say('its shapes on the caps are at the size of their words', onCaps.length === 2 && inLine(onCaps), onCaps);
      // A cap that is showing its weapon in the air names the button that follows it.
      await g.run("document.getElementById('bombButton').classList.add('watch');true"); await frames();
      const watching = await g.run("['.padName','.padWatch'].map((c)=>{const t=document.querySelector('#bombButton '+c);return !t||!t.getClientRects().length?'':t.querySelector('svg')?.getAttribute('aria-label')??t.textContent})");
      say('a cap in its watching state names the circle and not the square', watching.join() === ',Circle', watching);
      await g.run("document.getElementById('bombButton').classList.remove('watch');true"); await frames();
    } else {
      say('the buttons at the top say SHARE and OPTIONS', await top() === 'CONTROLS · SHARE / PAUSE · OPTIONS', await top());
      // The seeker's own line, held at a lock.
      await g.run("(()=>{const s=range.engagement.seeker;window.__seeker=[s.enabled,s.status,s.locked];for(const [k,v] of [['enabled',true],['status','LOCKED. PRESS 5 TO FIRE.'],['locked',true]])Object.defineProperty(s,k,{get:()=>v,set(){},configurable:true,enumerable:true});return true})()");
      await frames(8); await sleep(200);
      const lock = await g.run("({html:document.getElementById('weaponState').innerHTML,text:document.getElementById('weaponState').textContent})"), size = await sizes('#weaponState');
      say('the seeker\'s lock line draws the cross', /aria-label="Cross"/.test(lock.html) && /PRESS +TO FIRE/.test(lock.text) && inLine(size), { lock, size });
      await picture('sony-lock');
      await g.run("(()=>{const s=range.engagement.seeker;['enabled','status','locked'].forEach((k,i)=>Object.defineProperty(s,k,{value:__seeker[i],writable:true,configurable:true,enumerable:true}));return true})()");
      await frames(8);
    }
    // A real missile and a real bomb in the air: each weapon's own place says which button follows it.
    await g.run(ALOFT); await g.run(LOOSED); await press('x'); await frames(12); await sleep(250);
    const cue = await g.run(FOLLOWS);
    say(phone ? 'the caps with a weapon in the air name the circle, clear of their other words' : 'the readouts with a weapon in the air say to hold the circle', cue.length === (phone ? 2 : 1) && cue.every((c) => c.button === 'Circle' && !c.other && !c.over && c.inside !== false), cue);
    await picture('sony-follow');
    await press('view'); await sleep(300);
    const sony = await g.run("[...document.querySelectorAll('#padList dt')].map((e)=>[...e.querySelectorAll('svg')].map((s)=>s.getAttribute('aria-label')).join('')||e.textContent).join()");
    say('its sheet draws the four shapes and names L1, R1, L2, R2 and Options', ['Cross', 'Circle', 'Square', 'Triangle', 'R1 / L1', 'R2', 'L2', 'Options', 'Share'].every((n) => sony.includes(n)) && !/\bRB\b|\bRT\b|Menu/.test(sony), sony);
    const onSheet = await sizes('#padList');
    say('the sheet\'s shapes are at the size of its words', inLine(onSheet), onSheet);
    await picture('sony-sheet');
    await press('view'); await sleep(300);
    await g.run("__pad.id='Xbox Wireless Controller Extended Gamepad';true"); await frames(); await sleep(200);

    // Pause and its screen.
    await press('menu'); await sleep(400);
    s = await state();
    say('Menu pauses, with the focus on RESUME', s.paused && s.focus === 'resume' && /RESUME/.test(s.status) && /CONTROLS/.test(s.status), s);
    await picture('pause');
    await clear('paused', true);
    say('the focus moves to CONTROLS', await to('padSheet'));
    await press('a'); await sleep(300);
    say('A opens the sheet from the pause screen', (await state()).help);
    await picture('pause-sheet');
    await press('b'); await sleep(300);
    s = await state();
    say('B closes it and leaves the game paused', !s.help && s.paused, s);
    say('the focus reaches the sensitivity', await to('sensitivity'));
    const was = (await state()).level;
    await press('right'); await sleep(200);
    say('where right moves the slider', Number((await state()).level) > Number(was), { was, now: (await state()).level });
    await press('left');
    await press('b'); await sleep(600);
    s = await state();
    say('B goes back to the game', !s.paused && s.locked && s.padfly, s);
    await press('menu'); await sleep(300);
    const halted = (await state()).paused;
    await press('menu'); await sleep(500);
    say('Menu pauses and resumes', halted && !(await state()).paused);

    // The island tour, in and out.
    await press('menu'); await sleep(300);
    await go('startTour'); await sleep(2500);
    say('A begins the island tour', (await state()).tour);
    await press('b'); await sleep(700);
    s = await state();
    say('B ends it at the pause screen', !s.tour && s.paused, s);
    await go('resume'); await sleep(600);

    // The last thing touched has the aircraft.
    await g.run(ALOFT); await fly(.6);
    let then = await state();
    if (!phone) {
      for (let i = 0; i < 5; i++) { await g.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 500 + i * 12, y: 400 }); await sleep(30); }
      await sleep(350);
      s = await state();
      say('a mouse moved takes the aircraft back', then.padfly && !s.padfly && !s.pad && s.locked && !s.paused, s);
      say('and the buttons at the top name the keys again', then.padfly && /CONTROLS · I \/ PAUSE · P$/.test(await top()), await top());
      say('and nothing jumps', then.padfly && turned(then.v, s.v) < 8 && Math.abs(s.throttle - then.throttle) < .02, { turned: turned(then.v, s.v), throttle: [then.throttle, s.throttle] });
      say('and the line by a weapon in the air names its key', await g.run("[...document.querySelectorAll('.watchKey')].map((e)=>e.textContent).join()") === 'U,U');
      await picture('mouse');
      await g.run("document.getElementById('helpToggle').click();true"); await frames(); await sleep(300);
      const lists = await shown('keyList', 'padList');
      say('and the sheet has the keys on it and nothing of a controller', lists === 'keyList', lists);
      await picture('keys-sheet');
      await g.run("document.getElementById('helpToggle').click();true"); await frames(); await sleep(300);
    } else {
      await g.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 420, y: 200 }] });
      for (let i = 1; i <= 5; i++) { await g.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: 420 + i * 5, y: 200 }] }); await sleep(30); }
      await g.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      await sleep(350);
      s = await state();
      say('a finger dragged takes the aircraft back', then.padfly && !s.padfly && !s.pad && !s.paused, s);
      say('and nothing jumps, the lever standing where the throttle is', then.padfly && turned(then.v, s.v) < 8 && Math.abs(s.throttle - then.throttle) < .03 && Math.abs(s.lever - s.throttle) < .03, { turned: turned(then.v, s.v), throttle: [then.throttle, s.throttle], lever: s.lever });
      await picture('finger');
    }
    then = await state();
    await sticks(.7, 0); await fly(.25);
    s = await state();
    say('the stick takes it again', s.padfly && s.pad && s.padLock, s);
    say('and again nothing jumps', s.padfly && turned(then.v, s.v) < 8 && Math.abs(s.throttle - then.throttle) < .03, { turned: turned(then.v, s.v) });
    await sticks(); await fly(1.5);
    if (!phone) {
      const held = (await state()).padfly;
      await g.send('Input.dispatchKeyEvent', { type: 'keyDown', code: 'ShiftLeft', key: 'Shift' });
      await sleep(150);
      s = await state();
      await g.send('Input.dispatchKeyEvent', { type: 'keyUp', code: 'ShiftLeft', key: 'Shift' });
      say('a key takes it back', held && !s.padfly && !s.pad, s);
      // With the mouse holding the real lock, a touch of the stick still takes over.
      await g.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: 700, y: 450, button: 'left', clickCount: 1 });
      await g.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: 700, y: 450, button: 'left', clickCount: 1 });
      await sleep(700);
      s = await state();
      await sticks(0, .5); await fly(.3); await sticks(); await fly(.4);
      const after = await state();
      say('a click takes the real lock, and the stick takes over from the mouse all the same', after.padfly && after.locked && !after.paused, { lock: s.pointer, after });
    } else {
      const held = (await state()).padfly;
      const [recentre] = await box('#recentre');
      if (recentre) await tap((recentre.x + recentre.r) / 2, (recentre.y + recentre.b) / 2);
      s = await state();
      say('RECENTRE takes it back', held && !s.padfly && !s.pad, s);
      await sticks(.7, 0); await fly(.25); await sticks(); await fly(1.2);
    }

    // Going away.
    await g.run(ALOFT); await fly(.6);
    await set('rt', true); await frames();
    await g.run('__there(false)'); await frames(); await sleep(500);
    s = await state();
    say('a controller gone in flight pauses, lets go and says so', s.paused && !s.gun && !s.pad && !s.padLock && /Controller disconnected\./.test(s.status), s);
    await picture('gone');
    await clear('gone');
    await set('rt', false);
    await set('a', true);
    await g.run('__there(true)'); await frames(); await set('a', false); await frames(); await sleep(400);
    s = await state();
    say('it comes back at a press, which leaves the pause standing', s.pad && s.paused, s);
    await press('a'); await sleep(600);
    s = await state();
    say('and the next press resumes from the same screen', s.pad && !s.paused && s.running, s);

    // Crashed: the end screen's buttons, and out to the aircraft choice.
    await g.run(ALOFT); await fly(.2); await sticks(.5, 0); await fly(.35);
    s = await state();
    say('after all that the stick still takes the aircraft', s.padfly && s.locked && !s.paused, s);
    await sticks();
    await g.run('range.flight.position.y=range.flight.position.y-2000;true'); await sleep(2500);
    s = await state();
    say('the end screen puts the focus on FLY AGAIN', s.crashed && s.focus === 'flyAgain', s);
    await picture('lost');
    await clear('lost');
    await press('a'); await sleep(900);
    s = await state();
    say('A flies again, still in the controller\'s hand', !s.crashed && s.running && s.padfly && s.ground, s);
    await press('menu'); await sleep(300);
    await go('returnMenu'); await sleep(900);
    s = await state();
    say('CHANGE AIRCRAFT leads back to the start, with the focus on ENTER', !s.running && s.focus === 'start' && !s.padfly && !s.padLock, s);

    if (phone) {
      // The smallest screen the pause row has to fit.
      await g.send('Emulation.setDeviceMetricsOverride', { width: 667, height: 375, deviceScaleFactor: 2, mobile: true, screenOrientation: { type: 'landscapePrimary', angle: 90 } });
      await sleep(700);
      await press('a'); await sleep(900); await g.run(ALOFT); await fly(.5);
      await picture('small-flight');
      await press('menu'); await sleep(500);
      for (const mode of ['', ', the other Brimstone mode']) {
        await picture(`small-pause${mode ? '-2' : ''}`); await clear(`667 wide, paused${mode}`, true);
        await g.run("document.getElementById('salvoMode')?.click();true"); await sleep(400);
      }
      await press('view'); await sleep(400);
      await picture('small-sheet');
      const [small] = await box('#help'), view = await g.run('[innerWidth,innerHeight]');
      say('667 wide: the sheet fits with nothing to scroll', !!small && small.x >= 0 && small.r <= view[0] && small.b <= view[1] && small.sh <= small.ch + 1, { small, view });
    }
    // The browser refuses a buzz to a page no finger has touched, and no finger has: the pretended controller is no tap.
    const errors = g.logs.filter((l) => /^(error|assert)/.test(l) && !/navigator\.vibrate/.test(l));
    say('no error from the page', !errors.length, errors.slice(0, 4));
  } catch (error) {
    say('the run reached its end', false, String(error.stack || error));
    await picture('broke').catch(() => {});
  } finally {
    await g.close();
  }
}

// The hands in each other's way, on a page of its own: a stick that rests off the centre, the mouse left with no pointer lock, one
// controller listed twice, a second one lying there, and on a phone the undercarriage and the leave for the tilt.
async function hands(tier) {
  const phone = tier === 'phone';
  const g = await openGame({ phone, live: true, before: BEFORE, over });
  const say = (name, ok, data) => check(`${tier}: ${name}`, ok, data);
  const state = () => g.run(STATE);
  const frames = (n = 4) => g.run(`new Promise((r)=>{let n=${n};const f=()=>(--n>0?requestAnimationFrame(f):r(true));requestAnimationFrame(f)})`);
  const fly = (seconds) => g.run(`new Promise((r)=>{const end=__flown+${seconds};const f=()=>(__flown>=end?r(true):requestAnimationFrame(f));requestAnimationFrame(f)})`);
  const set = (name, down) => g.run(`(()=>{const b=__pad.buttons[${AT[name]}];b.pressed=${down};b.value=${down ? 1 : 0};return true})()`);
  const press = async (name) => { await set(name, true); await frames(); await sleep(80); await set(name, false); await frames(); await sleep(80); };
  const sticks = (lx = 0, ly = 0) => g.run(`(__pad.axes=[${lx},${ly},0,0],true)`);
  const picture = async (name) => { const { data } = await g.send('Page.captureScreenshot', { format: 'jpeg', quality: 85 }); writeFileSync(path.join(out, `${tier}-${name}.jpg`), Buffer.from(data, 'base64')); };
  const middle = (id) => g.run(`(()=>{const r=document.getElementById('${id}')?.getBoundingClientRect();return r&&r.width?{x:r.x+r.width/2,y:r.y+r.height/2}:null})()`);
  const tap = async (x, y) => { await g.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] }); await sleep(60); await g.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await sleep(300); };
  const drag = async () => {
    await g.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 420, y: 200 }] });
    for (let i = 1; i <= 5; i++) { await g.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: 420 + i * 8, y: 200 }] }); await sleep(30); }
    await g.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await sleep(350);
  };
  const click = async (x, y) => { for (const type of ['mousePressed', 'mouseReleased']) await g.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1 }); await sleep(600); };
  const view = () => g.run("({hint:document.getElementById('hint').textContent,cursor:getComputedStyle(document.querySelector('canvas')).cursor})");
  try {
    if (!phone) {
      // A worn stick: it rests off the centre, and nobody has touched it.
      await g.run('__pad.axes=[.14,0,0,0];__there(true)'); await frames(10); await sleep(200);
      let s = await state();
      const lines = await g.run("['introKeys','introPad'].filter((id)=>document.getElementById(id).getClientRects().length).join()");
      say('a stick resting off the centre and not touched is not in the hand', !s.pad && lines === 'introKeys', { pad: s.pad, lines });
      await press('a'); await sleep(600);
      s = await state();
      say('a press on ENTER begins the sortie for it', s.running && s.padfly && s.padLock && !s.pointer, s);
      await g.run(ALOFT); await fly(3);
      s = await state();
      say('hands off, it flies straight though the stick rests off the centre', Math.abs(s.bank) < 5, { bank: s.bank });
      await sticks(1, 0); await fly(.8); const banked = (await state()).bank;
      await sticks(.14, 0); await fly(3.5);
      s = await state();
      say('let go to where it rests, it comes upright', banked > 40 && Math.abs(s.bank) < 8, { banked, bank: s.bank });

      // The mouse takes over with no pointer lock.
      await g.run(ALOFT); await fly(.5);
      const held = await view();
      say('while the controller flies there is no cursor and no line about one', held.cursor === 'none' && !/Click the view/.test(held.hint), held);
      for (let i = 0; i < 5; i++) { await g.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 500 + i * 12, y: 400 }); await sleep(30); }
      await sleep(400); await frames(10);
      s = await state();
      const loose = await view();
      say('the mouse has it, the game runs on, the cursor shows and the line asks for a click', !s.padfly && !s.pointer && !s.paused && s.locked && loose.cursor !== 'none' && /^Click the view to take the controls/.test(loose.hint), { ...loose, paused: s.paused });
      await picture('loose-mouse');
      await click(700, 450); await frames(10);
      s = await state();
      const taken = await view();
      say('the click takes the lock, and both are gone', s.pointer && taken.cursor === 'none' && !/Click the view/.test(taken.hint), { ...taken, pointer: s.pointer });

      // One controller listed twice, as a program that remaps it leaves it.
      await g.run(`document.exitPointerLock();true`); await sleep(400);
      await g.run(`window.__second={id:'Xbox 360 Controller (XInput STANDARD GAMEPAD)',index:1,connected:true,mapping:'standard',axes:__pad.axes,buttons:__pad.buttons};true`);
      await frames(20); await sleep(300);
      await press('a'); await sleep(500);
      s = await state();
      say('two entries, one controller: A on the pause screen resumes', !s.paused && s.running, s);
      await g.run(ALOFT); await fly(.5);
      const rounds = (await state()).rounds;
      await set('rt', true); await fly(.5);
      s = await state();
      await set('rt', false); await frames();
      say('and the trigger fires and stays fired while held', s.gun && s.rounds < rounds, { gun: s.gun, fired: rounds - s.rounds });
      await press('menu'); await sleep(300);
      say('and Menu pauses', (await state()).paused);
      await g.run('window.__second=null;true'); await frames(); await press('a'); await sleep(500);

      // A second one lying untouched, and the one in use goes.
      await g.run(`window.__second={id:'Xbox 360 Controller (XInput STANDARD GAMEPAD)',index:1,connected:true,mapping:'standard',axes:[0,0,0,0],buttons:Array.from({length:17},()=>({pressed:false,value:0}))};true`);
      await g.run(ALOFT); await sticks(.6, 0); await fly(.4); await sticks(); await fly(.6);
      await g.run('__there(false)'); await frames(); await sleep(500);
      s = await state();
      say('the one in use goes while another lies there: paused, and said', s.paused && !s.padfly && /Controller disconnected\./.test(s.status), s);
    } else {
      // A sortie begun by a button has had no tap to ask for the tilt with.
      await g.run('__there(true)'); await frames(); await press('a'); await sleep(900);
      const gesture = () => g.run('__asked.filter(Boolean).length');
      let s = await state();
      say('a sortie begun by a button has had no hand to ask for the tilt with', s.running && s.padfly && (await gesture()) === 0, { s, asked: await g.run('__asked') });
      await g.run(ALOFT); await sticks(.6, 0); await fly(.4); await sticks(); await fly(.4);
      await drag();
      s = await state();
      say('a drag alone asks for it', !s.padfly && (await gesture()) > 0, { asked: await g.run('__asked'), padfly: s.padfly });
      // A browser counts a touch as the player's hand for a few seconds after it: the next sortie begins once that is over.
      await sleep(5500);

      // Out to the aircraft choice and in again by a button, then the pause screen's RESUME under a finger.
      await press('menu'); await sleep(400);
      for (let i = 0; i < 6 && (await state()).focus !== 'returnMenu'; i++) await press('down');
      await press('a'); await sleep(900);
      await press('a'); await sleep(900);
      const before = await gesture();
      await press('menu'); await sleep(400);
      const resume = await middle('resume');
      if (resume) await tap(resume.x, resume.y);
      s = await state();
      say('in another, RESUME by a finger asks for it', s.running && !s.paused && !!resume && (await gesture()) > before, { before, asked: await g.run('__asked'), paused: s.paused });

      // The sensors answer a sample of the run's own, so that the tilt flies.
      await g.run('range.touch.simulate(0,-50);true'); await g.run(ALOFT); await fly(.3);
      await drag();
      // On the way in: low and slow a kilometre beside the runway used to bring the wheels down too, and is a pass now.
      const LOW = '(()=>{const f=range.flight;f.attitude.identity();f.position.set(11,70,1200);f.velocity.set(0,-6,-75);f.gear=false;f.gearPosition=0;f.throttle=.4;f.airborneTime=30;return true})()';
      await g.run(LOW); await fly(.3);
      say('low, slow and coming down under the tilt, the wheels come down by themselves', (await state()).gear === true);
      await g.run(ALOFT); await fly(.3); await press('down'); await press('down'); await drag();
      await g.run(LOW); await fly(.3);
      s = await state();
      say('and still do after D-pad down was pressed on the controller put down', !s.padfly && s.gear === true, { gear: s.gear, padfly: s.padfly });
      await picture('gear-after');
    }
    const errors = g.logs.filter((l) => /^(error|assert)/.test(l) && !/navigator\.vibrate|NotAllowedError/.test(l));
    say('no error from the page in all that', !errors.length, errors.slice(0, 4));
  } catch (error) {
    say('the run of the hands reached its end', false, String(error.stack || error));
    await picture('broke-hands').catch(() => {});
  } finally {
    await g.close();
  }
}

for (const tier of ['desktop', 'phone']) if (!only || only === tier) { await level(tier); await hands(tier); }
console.log(failed ? `FAIL ${failed} checks` : 'PASS the controller on both levels');
process.exit(failed ? 1 : 0);
