// The rebuilt game's plain buttons and its weapon caps, played with real touches and keys and read off the page's own styles.
// Until the aircraft is well away MUTE, RECENTRE and PAUSE (on the desktop, its row of buttons) stand on a button's ground, which
// then fades; nothing moves as it does. A cap with its weapon in the air says to hold it, a hold follows that weapon and a tap
// does what a press did before.
//   node tools/qa_buttons.mjs --out DIR [--parts phone,fingers,desktop,shots] [--over DIR] [--site DIR]
//   python tools/contrast.py DIR/contrast --check      (afterwards, over what `shots` wrote)
// `phone` flies off and uses the caps, `fingers` puts two fingers on them, presses slowly and reads the missile's cap as a tap
// changes it, `desktop` flies off with the key, `shots` photographs each state at every size with the notch on either side. `--over` serves an earlier version's files in place of this one's, to show the checks fail on them.
// Browser job. The pictures still have to be looked at.
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { openGame } from './game_page.mjs';

const flag = (n, d = null) => { const i = process.argv.indexOf(n); return i < 0 ? d : process.argv[i + 1]; };
const out = path.resolve(flag('--out', 'out/buttons')), parts = flag('--parts', 'phone,fingers,wyvern,desktop,shots').split(','), over = flag('--over'), site = flag('--site');
mkdirSync(path.join(out, 'contrast'), { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let failed = 0; const check = (name, ok, data = '') => { if (!ok) failed++; console.log(ok ? 'PASS' : 'FAIL', name, JSON.stringify(data).slice(0, 600)); };
setTimeout(() => { console.log('FAIL no end after 12 minutes'); process.exit(1); }, 720000).unref();

const PLAIN = { phone: ['soundTouch', 'recentre', 'pauseTouch'], desktop: ['sound', 'helpToggle', 'pauseButton'] };

async function open(phone) {
  const page = await openGame({ phone, live: true, over, site, query: site ? `&tier=${phone ? 'phone' : 'desktop'}&touch=${phone ? 1 : 0}` : '', size: phone ? { width: 844, height: 390, dsf: 2 } : { width: 1440, height: 810 } });
  const { run, send } = page;
  // The phone is held on its side, level, from before ENTER, so that the page takes that for its hold.
  const hold = (gamma) => send('DeviceOrientation.setDeviceOrientationOverride', { alpha: 0, beta: 0, gamma });
  if (phone) await hold(-50);
  const box = (id) => run(`(()=>{const b=document.getElementById('${id}')?.getBoundingClientRect();return b&&b.width?{x:b.left,y:b.top,w:b.width,h:b.height,cx:b.left+b.width/2,cy:b.top+b.height/2}:null})()`);
  // A time given to a touch is the time the page reads off it, in seconds since 1970.
  const down = async (id, finger = 1, timestamp) => { const b = await box(id); if (!b) throw new Error(`there is no #${id} to press`); await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ id: finger, x: b.cx, y: b.cy }], timestamp }); };
  const up = (timestamp) => send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [], timestamp });
  // A tap is on the glass for 60 ms however long the page takes to hear of it.
  const tap = async (id) => { const at = Date.now() / 1000; await down(id, 1, at); await sleep(60); await up(at + .06); };
  const click = async (id) => { const b = await box(id); for (const type of ['mouseMoved', 'mousePressed', 'mouseReleased']) await send('Input.dispatchMouseEvent', { type, x: b.cx, y: b.cy, button: type === 'mouseMoved' ? 'none' : 'left', clickCount: 1 }); };
  const key = (type, code, k, vk) => send('Input.dispatchKeyEvent', { type, code, key: k, windowsVirtualKeyCode: vk });
  const shot = async () => Buffer.from((await send('Page.captureScreenshot', { format: 'png' })).data, 'base64');
  const painted = () => run('new Promise((r)=>requestAnimationFrame(()=>requestAnimationFrame(r)))');
  // The page draws when it draws, and on a slow machine that is late: a state is waited for, up to six seconds, then drawn
  // once more, and whether it came is left to the check that reads it.
  const come = async (expression) => { await page.until(expression, 6); await painted(); };
  // Each plain button's ground, as the browser has it now, and where the button and its words stand.
  const grounds = () => run(`${JSON.stringify(PLAIN[phone ? 'phone' : 'desktop'])}.map((id)=>{const e=document.getElementById(id),s=getComputedStyle(e,'::before'),b=e.getBoundingClientRect(),r=document.createRange();r.selectNodeContents(e);const t=r.getBoundingClientRect(),c=getComputedStyle(e);
    return{id,ground:s.content!=='none'&&s.backgroundImage!=='none'?(s.visibility==='hidden'?0:+s.opacity):0,duration:s.transitionDuration,at:[b.left,b.top,b.width,b.height,t.left,t.top,t.width,t.height].map((v)=>Math.round(v*10)/10).join(),font:c.fontSize+' '+c.letterSpacing+' '+c.color}})`);
  return { ...page, phone, box, down, up, tap, click, key, shot, painted, grounds, hold, come };
}

// Puts the aircraft where a picture or a press needs it. The page's loop goes on from there.
const RUNWAY = 'runway', SKY = 'sky';
const put = (p, where) => p.run(`(()=>{const r=range,f=r.flight,D=Math.PI/180;r.input.virtualLock=true;r.reset();r.input.setPaused(false);
  const air=${where === SKY};if(air){f.position.set(-300,700,-1500);f.attitude.setFromEuler(new r.camera.rotation.constructor(3*D,14*D,0,'YXZ'));f.onGround=f.grounded=false;f.airborneTime=30;f.gear=false;f.gearPosition=0;const h=-14*D;f.velocity.set(Math.sin(h),.05,-Math.cos(h)).multiplyScalar(190)}
  f.setThrottle(air?1:0);f.spool=f.throttle;if(r.touch){r.touch.throttle=f.throttle;r.touch.renderThrottle();if(air){r.touch.sensors=false;r.touch.sample=null}}r.input.worldAim=air?f.velocity.clone().normalize():null;r.input.pendingMouse.set(0,0);return true})()`);

const CAPS = `(()=>Object.fromEntries(['bombButton','seekerButton'].map((id)=>{const e=document.getElementById(id),ring=e.querySelector('.ring .fill'),s=ring&&getComputedStyle(ring);
  return[id,{say:((q)=>q&&getComputedStyle(q).display!=='none'?q.textContent:'')(e.querySelector('.say')),name:e.querySelector('.name').textContent,value:e.querySelector('.value').textContent,lit:e.classList.contains('lit'),locked:e.classList.contains('locked'),pressed:e.classList.contains('pressed'),eye:!!e.querySelector('.eye')&&getComputedStyle(e.querySelector('.eye')).display!=='none',
  ring:!s||getComputedStyle(ring.closest('svg')).display==='none'?null:s.visibility==='hidden'||+s.opacity===0?0:1-parseFloat(s.strokeDashoffset)/parseFloat(s.strokeDasharray)}]})))()`;
const named = (id, name) => `document.getElementById('${id}').querySelector('.name').textContent==='${name}'`;
// The cap offers the weapon it has in the air, whatever word it reads.
const offering = (id) => `document.getElementById('${id}').classList.contains('watch')`;
// What the missile's cap reads and shows, whether it all stands inside the cap, and what it says aloud.
const CUE = `(()=>{const e=document.getElementById('seekerButton'),n=e.querySelector('.name'),say=e.querySelector('.say'),c=e.getBoundingClientRect(),
  seen=(x)=>!!x&&getComputedStyle(x).display!=='none'&&x.getBoundingClientRect().width>0;
  return{name:n.textContent,say:seen(say)?say.textContent:'',eye:seen(e.querySelector('.eye')),lit:e.classList.contains('lit'),locked:e.classList.contains('locked'),ink:getComputedStyle(n).color,spoken:e.getAttribute('aria-label')||'',
  fits:[...e.querySelectorAll('.name,.say,.eye,.value')].filter(seen).every((x)=>{const b=x.getBoundingClientRect();return b.left>=c.left&&b.right<=c.right&&b.top>=c.top&&b.bottom<=c.bottom})}})()`;
const tagged = (id, held = false) => `!document.getElementById('${id}').hidden&&document.getElementById('${id}').classList.contains('held')===${held}`;
// A button's ground has finished fading.
const faded = (id) => `getComputedStyle(document.getElementById('${id}'),'::before').visibility==='hidden'`;
const LOOK = `({bombs:range.flight.bombs,missiles:range.engagement.remaining,flying:range.effects.bombs.length,rockets:range.engagement.missiles.length,following:!!range.followingMunition,seeker:range.engagement.seeker.enabled,
  agl:Math.round(range.flight.position.y),ground:range.flight.onGround,crashed:range.flight.crashed,hint:document.getElementById('hint').textContent,notice:range.engagement.notice,paused:range.paused})`;
// Behind the bomber, so that the seeker finds it for itself and finds it again after a launch.
const behind = "(()=>{const r=range,f=r.flight,t=r.engagement.airTargets.find((a)=>a.name.includes('TU-95')),p=t.position;f.position.set(p.x,p.y,p.z+3200);f.attitude.identity();f.velocity.set(0,0,-190);r.input.worldAim=f.velocity.clone().normalize();r.engagement.seeker.enabled=true;return true})()";
// The changes made to the buttons and caps over a second in which nothing about them changes.
const writes = (p, ids) => p.run(`new Promise((done)=>{const seen=[],o=new MutationObserver((l)=>{for(const m of l)seen.push((m.target.id||m.target.parentElement?.id||m.target.nodeName)+(m.attributeName?'@'+m.attributeName:''))});
  for(const id of ${JSON.stringify(ids)})o.observe(document.getElementById(id),{subtree:true,attributes:true,childList:true,characterData:true});setTimeout(()=>{o.disconnect();done(seen)},1000)})`);
const loosed = "(()=>{const r=range,e=r.engagement,t=e.airTargets[0];Object.assign(e.seeker,{enabled:true,warm:1,locked:true,target:t});return e.launch(r.flight)})()";
// The seeker on and not yet able to lock, for as long as it takes to warm.
const WARMING = 'Object.assign(range.engagement.seeker,{enabled:true,warm:0,dwell:0,locked:false,target:null});true';

async function phonePart() {
  const p = await open(true); const { run } = p;
  await p.tap('start'); await p.until('range.input.running', 20); await sleep(300);
  const at = await p.grounds(), look = await run(LOOK);
  check('at ENTER the three stand on a button\'s ground', at.every((g) => g.ground === 1), at);
  // The fade is timed by the page's own two events, since a reading taken from here can come well after it has begun.
  await run("(()=>{const e=document.getElementById('recentre');window.__fade={};for(const k of ['transitionstart','transitionend'])e.addEventListener(k,(v)=>{if(v.pseudoElement==='::before'&&v.propertyName==='opacity')__fade[k]=v.timeStamp});return true})()");
  // Flies off: full throttle by a finger on the lever's slot, and the phone drawn back once it is fast enough.
  const slot = await p.box('throttleSlot'); await p.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ id: 2, x: slot.cx, y: slot.y + 1 }] }); await p.up();
  const seen = []; let pulled = false;
  for (const stop = Date.now() + 90000; Date.now() < stop;) {
    const s = await run(`({y:range.flight.position.y,ground:range.flight.onGround,crashed:range.flight.crashed,ias:range.flight.ias,t:performance.now()})`), g = (await p.grounds())[0].ground;
    if (!pulled && s.ias > 74) { pulled = true; await p.hold(-61); }
    seen.push({ ...s, g });
    if (s.crashed || (s.y > 260 && (g === 0 || s.y > 600))) break; await sleep(60);
  }
  const top = seen.at(-1);
  check('it takes off', !top.crashed && top.y > 260, { y: Math.round(top.y), crashed: top.crashed });
  check('the grounds stand through the roll and the first of the climb', seen.filter((s) => s.y < 80).every((s) => s.g === 1) && seen.some((s) => !s.ground && s.y < 80), { low: seen.filter((s) => s.y < 80 && s.g < 1).length });
  const took = await run('__fade.transitionend-__fade.transitionstart');
  check('and fade once it is well away, over about a second and a half', took > 1300 && took < 2100 && seen.some((s) => s.g > .25 && s.g < .75), { ms: Math.round(took), from: Math.round(seen.find((s) => s.g < 1)?.y ?? -1) });
  const after = await p.grounds();
  check('nothing has moved or changed size', after.every((g, i) => g.at === at[i].at && g.font === at[i].font), after.map((g, i) => [at[i].at, g.at]));
  check('the touch areas are 44 px high as they were', after.every((g) => +g.at.split(',')[3] >= 44), after.map((g) => g.at));
  check('the older words are not at the foot', !/TO FOLLOW/.test(look.hint), look.hint);

  // The weapon caps, at height.
  await put(p, SKY); await sleep(900); let c = await run(CAPS);
  check('with nothing in the air the caps are plain', c.bombButton.name === 'PAVEWAY' && !c.bombButton.eye && c.bombButton.ring === null, c);
  // A press that releases: the bomb goes as the finger lands, and held, it is followed.
  await p.down('bombButton'); await sleep(40); let s = await run(LOOK); await p.come(named('bombButton', 'HOLD')); c = await run(CAPS);
  check('a press with nothing in the air releases as the finger lands', s.bombs === 3 && s.flying === 1, s);
  check('the cap says to hold it, lit, with the eye and its number', c.bombButton.name === 'HOLD' && c.bombButton.lit && c.bombButton.eye && c.bombButton.value === '3', c.bombButton);
  await sleep(600); s = await run(LOOK); c = await run(CAPS);
  check('held, the view follows and the ring is full', s.following && s.bombs === 3 && c.bombButton.ring > .98 && c.bombButton.pressed, { ...s, cap: c.bombButton });
  check('the line at the foot has lost its second half', !/FOLLOW/.test(s.hint + s.notice), [s.hint, s.notice]);
  await p.up(); await sleep(150); await p.come('!range.followingMunition'); s = await run(LOOK); c = await run(CAPS);
  check('let go with it still in the air, the view returns and the cap offers it again', !s.following && s.flying === 1 && c.bombButton.name === 'HOLD' && c.bombButton.ring === 0, { ...s, cap: c.bombButton });
  const still = await writes(p, ['touchWeapons', 'touchTop']);
  check('nothing is written to the caps while nothing changes', still.length === 0, still.slice(0, 8));
  // A hold on that cap follows what is in the air and releases nothing.
  await p.down('bombButton'); await sleep(500); await p.come('!!range.followingMunition'); s = await run(LOOK);
  check('a hold on the offering cap follows that bomb and drops no other', s.following && s.bombs === 3 && s.flying === 1, s);
  await p.up(); await sleep(250); s = await run(LOOK);
  check('and lifting it drops none either', s.bombs === 3 && !s.following, s);
  // A tap does what a press did: the second bomb. The page is kept busy while the finger is down, as slow frames keep a
  // phone, so that the frames count far longer than the finger was on the glass.
  const late = 'new Promise((r)=>{const end=performance.now()+200;while(performance.now()<end);requestAnimationFrame(()=>requestAnimationFrame(r))})';
  const pressedAt = Date.now() / 1000;
  await p.down('bombButton', 1, pressedAt); for (let i = 0; i < 3; i++) await run(late); await p.up(pressedAt + .06);
  await sleep(100); await p.come("document.getElementById('bombButton').querySelector('.value').textContent==='2'"); s = await run(LOOK); c = await run(CAPS);
  check('a tap drops the second bomb, late as the page is with it, without taking the view', s.bombs === 2 && s.flying === 2 && !s.following && c.bombButton.value === '2', { ...s, cap: c.bombButton });
  // The hold on a hit, and the cap once it is over with the finger still down.
  await put(p, SKY); await sleep(600); await run('range.flight.position.y=260;range.flight.velocity.y=0;true'); await p.down('bombButton'); await sleep(600);
  await p.until('range.effects.bombs.length===0', 30); await sleep(1200); s = await run(LOOK); c = await run(CAPS);
  check('gone off, the cap stays held through the hold on the hit', s.following && c.bombButton.name === 'HOLD' && c.bombButton.ring > .98, { ...s, cap: c.bombButton });
  await p.until('!range.followingMunition', 20); await p.come(named('bombButton', 'PAVEWAY')); c = await run(CAPS);
  check('and is a plain cap again once that is over', c.bombButton.name === 'PAVEWAY' && c.bombButton.ring === null && !c.bombButton.eye, c.bombButton);
  await p.up();
  // The missile's cap.
  await put(p, SKY); await sleep(600); const gone = await run(loosed); await p.come(offering('seekerButton')); c = await run(CAPS); s = await run(LOOK);
  check('the missile\'s cap says to hold it too, under what the seeker is doing', gone && c.seekerButton.say === 'HOLD' && c.seekerButton.eye && c.seekerButton.value === '1' && c.seekerButton.lit && c.bombButton.name === 'PAVEWAY', { gone, cap: c.seekerButton, s });
  await p.down('seekerButton'); await sleep(400); await p.come('!!range.followingMunition'); const t = await run(LOOK);
  check('held, the view follows the missile and the seeker is left as it was', t.following && t.seeker === s.seeker && t.missiles === s.missiles, t);
  // The seeker may have found a target again by now, and a tap would then fire: it is set warming, so that the tap switches it.
  await p.up(); await sleep(200); await run(WARMING); await p.tap('seekerButton'); await p.come(`range.engagement.seeker.enabled===${!t.seeker}`); s = await run(LOOK);
  check('a tap on it still switches the seeker', s.seeker === !t.seeker && !s.following, s);
  // The seeker finds its target again moments after a launch: the offer stays, in the lock's colour.
  await put(p, SKY); await run(behind); await p.come('range.engagement.seeker.locked'); await p.come(named('seekerButton', 'FIRE'));
  await p.tap('seekerButton'); await p.come('range.engagement.missiles.length===1'); await p.come('range.engagement.seeker.locked'); await p.come(offering('seekerButton'));
  c = await run(CAPS); s = await run(LOOK);
  check('with a lock found again the cap reads FIRE and still says to hold the one in the air', s.missiles === 1 && c.seekerButton.name === 'FIRE' && c.seekerButton.say === 'HOLD' && c.seekerButton.locked && c.seekerButton.eye, { s, cap: c.seekerButton });
  writeFileSync(path.join(out, 'phone-hold-locked.png'), await p.shot());
  await p.down('seekerButton'); await sleep(400); await p.come('!!range.followingMunition'); s = await run(LOOK);
  check('a hold then follows that one and fires nothing', s.following && s.missiles === 1 && s.rockets === 1, s);
  await p.up(); await p.come('!range.followingMunition&&range.engagement.seeker.locked'); await p.tap('seekerButton'); await p.come('range.engagement.remaining===0'); s = await run(LOOK);
  check('and a tap sends the second', s.missiles === 0 && !s.following, s);
  // Every sortie starts with the grounds, and reduced motion changes them without the fade.
  await put(p, RUNWAY); await sleep(400); let g = await p.grounds();
  check('the next sortie starts with them again', g.every((x) => x.ground === 1), g.map((x) => x.ground));
  await run(`range.flight.position.y=400;range.flight.onGround=range.flight.grounded=false;range.flight.velocity.set(0,0,-150);true`); await p.come(faded('recentre'));
  await run(`range.flight.position.y=2;range.flight.onGround=range.flight.landed=true;range.flight.velocity.set(0,0,0);true`); await sleep(600); g = await p.grounds();
  check('and they do not come back on landing', g.every((x) => x.ground === 0), g.map((x) => x.ground));
  await p.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
  await put(p, RUNWAY); await sleep(300); const calm = [(await p.grounds())[0].ground];
  await put(p, SKY); await p.until("+getComputedStyle(document.getElementById('recentre'),'::before').opacity<1", 5);
  g = await p.grounds(); calm.push(g[0].ground);
  check('with reduced motion they go at once, with no fade', calm[0] === 1 && calm[1] === 0, { calm, duration: g[0].duration });
  check('no console errors', !p.logs.some((l) => /^(error|assert)/.test(l)), p.logs.filter((l) => /^(error|assert)/.test(l)).slice(0, 5));
  await p.close();
}

// A second finger on the other cap while one is held, a thumb that takes its time, and the missile's cap as a tap changes it.
async function fingersPart() {
  const p = await open(true); const { run } = p;
  await p.tap('start'); await p.until('range.input.running', 20); await sleep(300);
  const dropped = async () => { await put(p, SKY); await sleep(500); await run('range.dropBomb();true'); await p.come(offering('bombButton')); };
  const launched = async () => { await put(p, SKY); await sleep(500); await run(loosed); await p.come(offering('seekerButton')); };
  // A finger that lands with another already down: both are on the glass.
  const second = async (held, id) => { const a = await p.box(held), b = await p.box(id); await p.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ id: 1, x: a.cx, y: a.cy }, { id: 2, x: b.cx, y: b.cy }] }); };

  await dropped(); await p.down('bombButton'); await sleep(900); await p.come('!!range.followingMunition'); let s = await run(LOOK);
  await second('bombButton', 'seekerButton'); await sleep(300); await p.up(); await sleep(300); let t = await run(LOOK);
  check('a finger on the seeker while the bomb\'s cap is held switches the seeker and drops no bomb', s.following && t.bombs === s.bombs && t.flying === s.flying && t.seeker === !s.seeker, { s, t });
  await launched(); await p.down('seekerButton'); await sleep(900); await p.come('!!range.followingMunition'); s = await run(LOOK);
  await second('seekerButton', 'bombButton'); await sleep(300); await p.up(); await sleep(300); t = await run(LOOK);
  check('a finger on the bomb while the missile\'s cap is held drops that bomb and leaves the seeker and the missiles', s.following && t.bombs === s.bombs - 1 && t.seeker === s.seeker && t.missiles === s.missiles && t.rockets === s.rockets, { s, t });
  // The second finger lands at once, before the first has said which it is, and the first then stays.
  await dropped(); s = await run(LOOK); await p.down('bombButton'); await second('bombButton', 'seekerButton'); await sleep(900); await p.up(); await sleep(300); t = await run(LOOK);
  check('a second finger landing early does not press for a finger that then stays', t.bombs === s.bombs && t.flying === s.flying && t.seeker === !s.seeker, { s, t });

  // How long the thumb was on the glass is what the two events say.
  const press = async (id, ms) => { const at = Date.now() / 1000; await p.down(id, 1, at); await sleep(ms); await p.up(at + ms / 1000); await sleep(400); };
  await dropped(); const counts = [(await run(LOOK)).bombs];
  for (const ms of [200, 260, 450]) { await press('bombButton', ms); counts.push((await run(LOOK)).bombs); }
  check('a press of 200 or 260 ms on the offering cap drops a bomb, and one of 450 ms is a hold', counts.join() === '3,2,1,1', counts);
  // The ring takes as long as the press has to be to count as a hold.
  const ring = "getComputedStyle(document.querySelector('#bombButton .ring .fill')).animationDuration";
  await p.down('bombButton'); await p.painted(); const waiting = await run(ring); await p.up(); await sleep(300);
  await put(p, SKY); await sleep(500); await p.down('bombButton'); await p.come(offering('bombButton')); const fresh = await run(ring); await p.up();
  check('the ring fills in the time the hold takes: 0.3 s on an offering cap, 0.18 s after a release', waiting === '0.3s' && fresh === '0.18s', { waiting, fresh });

  await launched(); await run(WARMING); await p.come(named('seekerButton', 'WARMING')); const on = await run(CUE);
  check('with the seeker on, its cap reads what the seeker is doing and says to hold under it', on.name === 'WARMING' && on.say === 'HOLD' && on.eye && on.lit && on.fits && /Tap to switch the seeker off/.test(on.spoken), on);
  await run(WARMING); await p.tap('seekerButton'); await p.come('!range.engagement.seeker.enabled'); await p.painted(); const off = await run(CUE); await cell(p, '844x390-seeker-off');
  await run('range.engagement.seeker.enabled=true;true'); await p.come(named('seekerButton', 'SEARCH')); await cell(p, '844x390-seeker-searching');
  check('a tap that switches it off shows on the cap', off.name === 'SEEKER' && off.say === 'HOLD' && off.eye && off.fits && off.ink !== on.ink && /Tap to switch the seeker on/.test(off.spoken), { on, off });
  await put(p, SKY); await run(behind); await p.until('range.engagement.seeker.locked', 30); await p.tap('seekerButton');
  await p.come('range.engagement.missiles.length===1'); await p.until('range.engagement.seeker.locked', 30); await p.come(offering('seekerButton'));
  const locked = await run(CUE); await cell(p, '844x390-seeker-locked');
  check('with a lock found again it reads FIRE and says to hold under it', locked.name === 'FIRE' && locked.say === 'HOLD' && locked.eye && locked.locked && locked.fits && /Tap to fire/.test(locked.spoken), locked);
  check('no console errors with two fingers', !p.logs.some((l) => /^(error|assert)/.test(l)), p.logs.filter((l) => /^(error|assert)/.test(l)).slice(0, 5));
  await p.close();
}

// The other aircraft's rockets and torpedo, on the phone's caps and beside the desktop's rows. Its rockets go one to a press,
// so a tap with one in the air must still send the next.
async function wyvernPart() {
  const p = await open(true); const { run } = p, stores = "({torpedoes:range.flight.bombs,rockets:range.engagement.rocketsRemaining,flying:range.effects.bombs.length,away:range.engagement.missiles.length,following:!!range.followingMunition})";
  check('wyvern: it is chosen on the first screen', await run("range.setAircraft('wyvern')"));
  await p.tap('start'); await p.until('range.input.running', 20); await put(p, SKY); await sleep(900); let c = await run(CAPS);
  check('wyvern: with nothing in the air the caps name its weapons', c.bombButton.name === 'TORPEDO' && c.seekerButton.name === 'ROCKET' && !c.bombButton.eye && !c.seekerButton.eye, c);
  await p.tap('seekerButton'); await p.come(offering('seekerButton')); let s = await run(stores); c = await run(CAPS); const cue = await run(CUE);
  check('wyvern: a rocket away, its cap says to hold it, with what is left', s.rockets === 15 && s.away === 1 && c.seekerButton.name === 'HOLD' && c.seekerButton.eye && c.seekerButton.value === '15' && cue.fits, { s, cap: c.seekerButton, cue });
  writeFileSync(path.join(out, 'wyvern-rocket.png'), await p.shot());
  await p.tap('seekerButton'); await p.come('range.engagement.rocketsRemaining===14'); s = await run(stores);
  check('wyvern: a tap with that one in the air sends the next', s.rockets === 14 && !s.following, s);
  await p.down('seekerButton'); await sleep(400); await p.come('!!range.followingMunition'); s = await run(stores);
  check('wyvern: a hold follows the rocket and sends none', s.following && s.rockets === 14, s);
  await p.up(); await p.come('!range.followingMunition'); await p.until('range.engagement.missiles.length===0', 60); await p.come(named('seekerButton', 'ROCKET')); c = await run(CAPS);
  check('wyvern: the cap is plain again once they have gone', c.seekerButton.name === 'ROCKET' && !c.seekerButton.eye, c.seekerButton);
  await put(p, SKY); await sleep(600); const before = (await run(stores)).torpedoes; await p.tap('bombButton'); await p.come(offering('bombButton')); s = await run(stores); c = await run(CAPS);
  check('wyvern: the torpedo away, its cap says to hold it', s.flying === 1 && s.torpedoes === before - 1 && c.bombButton.name === 'HOLD' && c.bombButton.eye && c.seekerButton.name === 'ROCKET', { s, cap: c.bombButton });
  await p.down('bombButton'); await sleep(400); await p.come('!!range.followingMunition'); s = await run(stores);
  check('wyvern: and a hold follows it', s.following, s); writeFileSync(path.join(out, 'wyvern-torpedo.png'), await p.shot()); await p.up();
  check('wyvern: no console errors', !p.logs.some((l) => /^(error|assert)/.test(l)), p.logs.filter((l) => /^(error|assert)/.test(l)).slice(0, 5));
  await p.close();
  const d = await open(false); await d.run("range.setAircraft('wyvern')"); await d.click('start'); await d.until('range.input.running', 20); await put(d, SKY); await sleep(600);
  const beside = `Object.fromEntries(['bombWatch','missileWatch'].map((id)=>{const e=document.getElementById(id);return[id,e.getBoundingClientRect().width?e.textContent.trim().replace(/\\s+/g,' '):'']}))`;
  await d.run("range.input.fire('missile');true"); await d.come(tagged('missileWatch')); const rocket = await d.run(beside);
  await d.run("range.input.fire('bomb');true"); await d.come(tagged('bombWatch')); const torpedo = await d.run(beside);
  check('wyvern: on the desktop HOLD U stands beside whichever went last', rocket.missileWatch === 'HOLD U' && !rocket.bombWatch && torpedo.bombWatch === 'HOLD U' && !torpedo.missileWatch, { rocket, torpedo });
  await d.close();
}

async function desktopPart() {
  const p = await open(false); const { run } = p;
  await p.click('start'); await p.until('range.input.running', 20); await run('range.input.virtualLock=true;true'); await sleep(600);
  const at = await p.grounds();
  check('desktop: at ENTER the row of buttons stands on a button\'s ground', at.every((g) => g.ground === 1), at);
  await put(p, SKY); await p.come(faded('pauseButton')); const after = await p.grounds();
  check('desktop: and it fades once well away, nothing moved', after.every((g, i) => g.ground === 0 && g.at === at[i].at && g.font === at[i].font), after.map((g, i) => [g.ground, at[i].at, g.at]));
  const TAG = `(()=>{const q=(id)=>{const e=document.getElementById(id),r=e&&e.getBoundingClientRect();return e&&r.width?{text:e.textContent.trim().replace(/\\s+/g,' '),key:e.querySelector('kbd')?.textContent,held:e.classList.contains('held'),x:r.left,right:r.right,cy:r.top+r.height/2}:null};
    const row=(id)=>{const e=document.getElementById(id),r=e&&e.getBoundingClientRect();return r&&r.width?{x:r.left,cy:r.top+r.height/2,text:e.textContent}:null};return{bomb:q('bombWatch'),missile:q('missileWatch'),bombRow:row('bombRow'),missileRow:row('missileRow'),following:!!range.followingMunition,hint:document.getElementById('hint').textContent,notice:range.engagement.notice}})()`;
  let t = await run(TAG); check('desktop: nothing beside the weapons with nothing in the air', !t.bomb && !t.missile, t);
  await run('range.dropBomb();true'); await p.come(tagged('bombWatch')); t = await run(TAG);
  check('desktop: HOLD and the key U stand beside the Paveway\'s row', t.bomb?.key === 'U' && /^HOLD U$/.test(t.bomb.text) && !t.bomb.held && !t.missile && !!t.bombRow && t.bomb.right <= t.bombRow.x + 1 && Math.abs(t.bomb.cy - t.bombRow.cy) < 4, t);
  check('desktop: the line at the foot has lost its second half', !/FOLLOW/.test(t.hint + t.notice) && /PAVEWAY AWAY/.test(t.notice), [t.hint, t.notice]);
  const still = await writes(p, ['weapons', 'buttons']);
  check('desktop: nothing is written there while nothing changes', still.length === 0, still.slice(0, 8));
  await p.key('rawKeyDown', 'KeyU', 'u', 85); await sleep(300); await p.come(tagged('bombWatch', true)); t = await run(TAG);
  writeFileSync(path.join(out, 'desktop-held.png'), await p.shot());
  check('desktop: held, the view follows and the key shows it', t.following && t.bomb?.held, t);
  await p.key('keyUp', 'KeyU', 'u', 85); await p.come(`!range.followingMunition&&${tagged('bombWatch')}`); t = await run(TAG);
  check('desktop: let go, the view returns and the key stands again', !t.following && !!t.bomb && !t.bomb.held, t);
  await run(loosed); await p.come(tagged('missileWatch')); t = await run(TAG);
  check('desktop: the key moves to the weapon released last', !t.bomb && t.missile?.key === 'U' && !!t.missileRow && Math.abs(t.missile.cy - t.missileRow.cy) < 4, t);
  // A missile that meets nothing flies for 36 seconds.
  await p.until('range.engagement.missiles.length===0', 90); await p.come("document.getElementById('missileWatch').hidden"); t = await run(TAG);
  check('desktop: and it goes when the weapon has', !t.missile && !t.bomb, t);
  check('desktop: no console errors', !p.logs.some((l) => /^(error|assert)/.test(l)), p.logs.filter((l) => /^(error|assert)/.test(l)).slice(0, 5));
  await p.close();
}

// Every piece of text on the buttons, the caps and beside the weapons, for tools/contrast.py: the picture, the same picture with
// the ink taken away and the halo left, and where each word is.
async function cell(p, name) {
  const probe = `(()=>{const boxes=[];for(const host of document.querySelectorAll('#touchTop button,#buttons button,#touchWeapons .key,.follow'))for(const el of [host,...host.querySelectorAll('*')]){
    if(!el.checkVisibility({visibilityProperty:true})||![...el.childNodes].some((n)=>n.nodeType===3&&n.textContent.trim()))continue;const range=document.createRange();range.selectNodeContents(el);const r=range.getBoundingClientRect(),cs=getComputedStyle(el);if(!r.width)continue;
    boxes.push({id:el.id||host.id||el.className,text:el.textContent.trim().replace(/\\s+/g,' '),x:r.left,y:r.top,w:r.width,h:r.height,color:cs.color,opacity:1,fontSize:parseFloat(cs.fontSize),fontWeight:cs.fontWeight,offscreen:r.right>innerWidth+.5||r.left<-.5||r.bottom>innerHeight+.5||r.top<-.5,overflow:false});
    el.setAttribute('data-ink','1');if(el.closest('.key'))el.setAttribute('data-lamp','1')}
    for(const el of document.querySelectorAll('[data-ink]'))for(const q of ['color','-webkit-text-fill-color'])el.style.setProperty(q,'transparent','important');
    for(const el of document.querySelectorAll('[data-lamp]'))el.style.setProperty('text-shadow','none','important');return boxes})()`;
  await p.painted(); const frame = await p.shot(), found = await p.run(probe); await p.painted(); const bare = await p.shot();
  await p.run(`for(const el of document.querySelectorAll('[data-ink]')){for(const q of ['color','-webkit-text-fill-color','text-shadow'])el.style.removeProperty(q);el.removeAttribute('data-ink');el.removeAttribute('data-lamp')}true`);
  const dsf = await p.run('devicePixelRatio'), dir = path.join(out, 'contrast');
  writeFileSync(path.join(dir, `${name}.png`), frame); writeFileSync(path.join(dir, `${name}-backdrop.png`), bare);
  writeFileSync(path.join(dir, `${name}.json`), JSON.stringify({ name, boxes: found.map((b) => ({ ...b, x: b.x * dsf, y: b.y * dsf, w: b.w * dsf, h: b.h * dsf })) }));
  return found;
}

const SIZES = [[844, 390], [932, 430], [667, 375]], NOTCHES = { flat: {}, 'notch-left': { '--sal': '47px', '--sab': '21px' }, 'notch-right': { '--sar': '47px', '--sab': '21px' } };
// The fades of the grounds, stopped part way or run to their end. The page's own flashing is left alone.
const fades = (p, ms) => p.run(`document.getAnimations().filter((a)=>a.transitionProperty).forEach((a)=>{${ms === null ? 'a.finish()' : `a.pause();a.currentTime=${ms}`}});true`);

async function states(p, key) {
  const phone = p.phone, run = p.run, picture = async (state) => { await p.painted(); writeFileSync(path.join(out, `${key}-${state}.png`), await p.shot()); };
  await put(p, RUNWAY); await sleep(700); await picture('1-start');
  await cell(p, `${key}-runway-ground`);
  await run("document.body.classList.add('aloft');true"); await fades(p, null); await cell(p, `${key}-runway-plain`);
  await run("document.body.classList.remove('aloft');true");
  await put(p, SKY); await run('range.setPaused(false);true');
  await p.until("document.body.classList.contains('aloft')||+getComputedStyle(document.getElementById('" + (phone ? 'recentre' : 'pauseButton') + "'),'::before').opacity<1", 8);
  await fades(p, 750); await picture('2-fading'); await fades(p, null); await sleep(900); await picture('3-after');
  await cell(p, `${key}-sky-plain`);
  await run("document.body.classList.remove('aloft');range.hud.aloft=true;true"); await cell(p, `${key}-sky-ground`); await run("document.body.classList.add('aloft');true"); await fades(p, null);
  await run(loosed); await run('range.engagement.seeker.enabled=false;true'); await p.come(phone ? offering('seekerButton') : tagged('missileWatch')); await sleep(300); await picture('4-missile'); await cell(p, `${key}-sky-offered`);
  if (phone) await p.down('seekerButton'); else await p.key('rawKeyDown', 'KeyU', 'u', 85);
  await sleep(400); await p.come('!!range.followingMunition'); await sleep(150); await picture('5-held'); await cell(p, `${key}-sky-held`);
  if (phone) await p.up(); else await p.key('keyUp', 'KeyU', 'u', 85);
}

async function shotsPart() {
  const p = await open(true);
  await p.tap('start'); await p.until('range.input.running', 20); await sleep(300); await p.until('range.view.picture.land.settled&&range.view.picture.paving.settled', 60);
  for (const [w, h] of SIZES) {
    await p.send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 2, mobile: true, screenOrientation: { type: 'landscapePrimary', angle: 90 } }); await sleep(900);
    for (const [notch, insets] of Object.entries(NOTCHES)) {
      await p.run(`(()=>{const s=document.documentElement.style;for(const n of ['--sal','--sar','--sab'])s.removeProperty(n);for(const [n,v] of Object.entries(${JSON.stringify(insets)}))s.setProperty(n,v);return true})()`); await sleep(200);
      await states(p, `${w}x${h}-${notch}`); console.log('photographed', `${w}x${h}`, notch);
      // No ground and no cap runs into another, or under the notch.
      const hit = await p.run(`(()=>{const l=parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--sal'))||0,r=parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--sar'))||0,seen=(e)=>{const b=e.getBoundingClientRect(),s=e.closest('#touchTop')&&getComputedStyle(e,'::before');return s?{left:b.left+parseFloat(s.left),right:b.right-parseFloat(s.right),top:b.top+parseFloat(s.top),bottom:b.bottom-parseFloat(s.bottom)}:b},b=[...document.querySelectorAll('#touchTop button,#touchWeapons .key')].map((e)=>[e.id,seen(e)]),bad=[];
        for(let i=0;i<b.length;i++){const [a,q]=b[i];if(q.left<l||q.right>innerWidth-r)bad.push(a+' under the notch');for(let j=i+1;j<b.length;j++){const [c,s]=b[j];if(q.left<s.right&&q.right>s.left&&q.top<s.bottom&&q.bottom>s.top)bad.push(a+' over '+c)}}return bad})()`);
      check(`${w}x${h} ${notch}: the buttons and caps stand clear of each other and the notch`, hit.length === 0, hit);
    }
  }
  check('phone: no console errors while photographing', !p.logs.some((l) => /^(error|assert)/.test(l)), p.logs.filter((l) => /^(error|assert)/.test(l)).slice(0, 5));
  await p.close();
  const d = await open(false);
  await d.click('start'); await d.until('range.input.running', 20); await d.run('range.input.virtualLock=true;true'); await d.until('range.view.picture.land.settled&&range.view.picture.paving.settled', 60);
  await states(d, '1440x810'); console.log('photographed 1440x810'); await d.close();
}

for (const [name, part] of [['phone', phonePart], ['fingers', fingersPart], ['wyvern', wyvernPart], ['desktop', desktopPart], ['shots', shotsPart]]) if (parts.includes(name)) {
  try { await part(); } catch (error) { check(`${name}: the run came to its end`, false, String(error.stack || error).slice(0, 500)); }
}
console.log(failed ? `FAIL ${failed} checks` : 'PASS the buttons and the caps'); process.exit(failed ? 1 : 0);
