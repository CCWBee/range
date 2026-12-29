// The card for the game's sound in the built release, on an emulated phone: the name after ENTER, the seconds until a real missile hits, the pictures under
// the page's own policy, the sound stopped while the page is away and heard again after it, and the card's pause button. The
// page is hidden by the browser itself, with another tab brought to the front, and the browser lets sound start only after a tap.
//   node tools/release.mjs && node tools/qa_card.mjs --out DIR [--site dist/site] [--break suspend] [--only missile]
// `--break suspend` serves a copy that never suspends its sound: the leaving checks must fail.
// Browser job. DIR/pictures.png has each picture at 512 px and at 60 px, to be looked at. What only a phone can show is not here:
// that the picture stands in the island, and that the card goes when the game is left.
import { cpSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { openGame } from './game_page.mjs';

const flag = (n, d = null) => { const i = process.argv.indexOf(n); return i < 0 ? d : process.argv[i + 1]; }, out = path.resolve(flag('--out', 'out/card')), broken = flag('--break'), sleep = (ms) => new Promise((r) => setTimeout(r, ms));
mkdirSync(out, { recursive: true });
let failed = 0; const check = (name, ok, data = '') => { if (!ok) failed++; console.log(ok ? 'PASS' : 'FAIL', name, JSON.stringify(data).slice(0, 900)); };
setTimeout(() => { console.log('FAIL no end after 14 minutes'); process.exit(1); }, 840000).unref();

let site = path.resolve(flag('--site', 'dist/site'));
if (broken) {
  const copy = path.join(mkdtempSync(path.join(tmpdir(), 'spoiled-')), 'site'); cpSync(site, copy, { recursive: true }); site = copy;
  const name = `game/src/${readdirSync(path.join(copy, 'game/src')).find((n) => /^card\.\w+\.js$/.test(n))}`, was = readFileSync(path.join(copy, name), 'utf8'), now = was.replace('quietly(() => context.suspend()); ', '');
  if (broken !== 'suspend' || now === was) throw new Error('nothing to spoil');
  writeFileSync(path.join(copy, name), now);
}

// Written down from the start: every sound context, what is asked of it, and anything the page's policy turns away.
const BEFORE = `(()=>{const made=window.__contexts=[],asked=window.__asked=[];window.__refused=[];
  addEventListener('securitypolicyviolation',(e)=>__refused.push(e.violatedDirective+' '+String(e.blockedURI).slice(0,60)));
  const Context=window.AudioContext;window.AudioContext=class extends Context{constructor(...a){super(...a);made.push(this)}suspend(){if(this===made.at(-1))asked.push('suspend');return super.suspend()}resume(){if(this===made.at(-1))asked.push('resume');return super.resume()}}})()`;
const READY = "document.body.classList.contains('ready')&&!!window.range";
const SOUND = '__contexts.at(-1)?.state';
const CARD = "(()=>{const m=navigator.mediaSession.metadata;return m&&{title:m.title,artist:m.artist,artwork:m.artwork.map((a)=>({head:a.src.slice(0,22),length:a.src.length,sizes:a.sizes,type:a.type}))}})()";
const SCREEN = "({state:__contexts.at(-1)?.state,paused:window.range?.paused,tour:!!window.range?.tour,running:window.range?.input.running,seen:document.visibilityState,status:document.getElementById('status').innerText.split('\\n')[0]})";
const errorsOf = (g) => g.logs.filter((l) => /^(error|assert)/.test(l));

const g = await openGame({ phone: true, live: true, site, at: '/mobile.html', wait: false, size: { width: 844, height: 390, dsf: 2 }, before: BEFORE, flags: ['--autoplay-policy=document-user-activation-required'] });
let other = null, way = 'another tab in front';
const seen = (v) => g.until(`document.visibilityState==='${v}'`, 4);
const hide = async () => {
  await g.send('Emulation.setFocusEmulationEnabled', { enabled: false });
  other = (await g.browser('Target.createTarget', { url: 'about:blank' })).targetId; await g.browser('Target.activateTarget', { targetId: other });
  if (!await seen('hidden')) { way = 'the window minimised'; const { windowId } = await g.browser('Browser.getWindowForTarget', { targetId: g.target }); await g.browser('Browser.setWindowBounds', { windowId, bounds: { windowState: 'minimized' } }); }
  return seen('hidden');
};
const show = async () => {
  if (way === 'the window minimised') { const { windowId } = await g.browser('Browser.getWindowForTarget', { targetId: g.target }); await g.browser('Browser.setWindowBounds', { windowId, bounds: { windowState: 'normal' } }); }
  await g.browser('Target.activateTarget', { targetId: g.target }); await g.browser('Target.closeTarget', { targetId: other });
  await g.send('Emulation.setFocusEmulationEnabled', { enabled: true });
  const there = await seen('visible'); await sleep(900); return there;
};
const touchAt = async (x, y) => { await g.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] }); await sleep(60); await g.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); };
const tap = async (id) => { const [x, y] = await g.run(`(()=>{const b=document.getElementById('${id}').getBoundingClientRect();return[b.left+b.width/2,b.top+b.height/2]})()`); await touchAt(x, y); await sleep(1200); };
// The loudest of the game's own output over half a second, and that the context's clock goes on.
const heard = () => g.run(`(async()=>{const a=range.audio;if(window.__ear?.context!==a.context){window.__ear=a.context.createAnalyser();a.master.connect(window.__ear)}const data=new Float32Array(__ear.fftSize),from=a.context.currentTime;let loud=0;for(let i=0;i<10;i++){await new Promise((r)=>setTimeout(r,50));__ear.getFloatTimeDomainData(data);loud=Math.max(loud,Math.sqrt(data.reduce((s,v)=>s+v*v,0)/data.length))}return{state:a.context.state,loud:+loud.toFixed(4),seconds:+(a.context.currentTime-from).toFixed(2)}})()`);
const audible = (h) => h.state === 'running' && h.loud > .002 && h.seconds > .2;

// Leaves from where the game is, and comes back. `alone` is whether its sound should come back without a tap.
async function leave(name, alone) {
  const before = await g.run('__asked.length');
  const gone = await hide(); await sleep(900);
  const away = await g.run('({state:__contexts.at(-1)?.state,asked:__asked.slice(' + before + ')})');
  check(`${name}: left, the page is hidden and its sound suspended, once`, gone && away.state === 'suspended' && away.asked.filter((a) => a === 'suspend').length === 1, { gone, way, ...away });
  const back = await show(), now = await g.run(SCREEN);
  check(`${name}: back, the sound ${alone ? 'returns by itself' : 'waits for the tap'}`, back && now.state === (alone ? 'running' : 'suspended'), now);
  return now;
}

try {
  const whole = flag('--only') !== 'missile';
  // Left while the game is still loading, once its sound context has been made.
  await g.until('__contexts.length>0', 120);
  const early = await g.run('({ready:!!window.range,contexts:__contexts.length})');
  if (whole) await leave('while loading', false);
  check('it was asked before the game was ready', !early.ready, early);
  check('the game loads and can be entered', await g.until(`${READY}&&!document.getElementById('start').disabled`, 300));
  check('before ENTER the card is empty and no sound runs', await g.run(`navigator.mediaSession.metadata===null&&${SOUND}==='suspended'`));
  if (whole) await leave('at the start screen', false);

  await tap('start'); await sleep(1500);
  const first = await g.run(CARD);
  check('after ENTER the card has its plain picture and the name of the Typhoon', first?.title === 'RANGE' && first.artist === 'Eurofighter Typhoon' && first.artwork.length === 1 && first.artwork[0].head === 'data:image/png;base64,' && first.artwork[0].sizes === '512x512' && first.artwork[0].type === 'image/png', first);
  if (whole) {
  let h = await heard(); check('after ENTER the game is heard', audible(h), h);

  // In flight.
  const flown = await leave('in flight', false);
  check('left in flight, it is paused', flown.paused && flown.status === 'PAUSED', flown);
  await tap('resume'); h = await heard(); check('after RESUME the game flies and is heard again', audible(h) && !(await g.run('range.paused')), h);

  // Paused, twice quickly.
  await tap('pauseTouch');
  await leave('paused', false); await leave('paused, a second time', false);
  await tap('resume'); h = await heard(); check('after leaving twice, RESUME brings the sound back', audible(h), h);

  // The card's pause button: the sound stopped with the game asking for nothing.
  await g.run('__contexts.at(-1).suspend()'); await sleep(900);
  let now = await g.run(SCREEN); check('the sound stopped in flight pauses the game', now.paused && now.status === 'PAUSED', now);
  await tap('resume'); h = await heard(); now = await g.run(SCREEN); check('RESUME after it starts the sound again and stays flying', audible(h) && !now.paused, { ...h, ...now });

  // Muted.
  await tap('soundTouch'); await tap('pauseTouch'); await leave('muted', false); await tap('resume');
  check('muted, RESUME still starts the sound context', await g.run(`${SOUND}==='running'&&range.audio.muted`)); await tap('soundTouch');

  // The tour.
  await tap('pauseTouch'); await tap('startTour'); await sleep(1500);
  now = await g.run(SCREEN); check('the tour runs with its sound', now.tour && now.state === 'running', now);
  now = await leave('on the tour', true); check('the tour goes on', now.tour, now);
  await g.run('__contexts.at(-1).suspend()'); await sleep(900); now = await g.run(SCREEN); check('the sound stopped on the tour leaves the tour as it is', now.tour, now);
  await touchAt(420, 200); await sleep(1500); now = await g.run(SCREEN); check('a tap ends the tour and starts the sound', !now.tour && now.state === 'running', now);

  // A lost sortie.
  await tap('resume');
  await g.run("(()=>{const f=range.flight;f.position.y=-200;f.velocity.set(0,-120,-60)})()"); await sleep(2500);
  now = await g.run('({crashed:!!range.flight.crashed,status:document.getElementById("status").innerText})'); check('the sortie is lost', now.crashed, now);
  await leave('after a lost sortie', false);
  await tap('flyAgain'); h = await heard(); check('FLY AGAIN brings the sound back', audible(h), h);

  // The start screen after a sortie.
  await tap('pauseTouch'); await tap('returnMenu'); await sleep(900);
  check('back at the start screen', await g.run('!range.input.running'));
  await leave('at the start screen after a sortie', true);
  await tap('start'); h = await heard(); check('ENTER again flies with sound', audible(h), h);
  check('the card was not set again', JSON.stringify(await g.run(CARD)) === JSON.stringify(first));

  }

  // A real missile, let go behind a real target, with every change of the card written down until some time after the hit.
  const seen = await g.run(`(async()=>{const e=range.engagement,f=range.flight,t=e.airTargets.filter((x)=>!x.destroyed).sort((a,b)=>b.position.y-a.position.y)[0],on=t.velocity.clone().normalize();
    f.position.copy(t.position).addScaledVector(on,-2600);f.velocity.copy(on).multiplyScalar(240);f.attitude.setFromUnitVectors(on.clone().set(0,0,-1),on);f.onGround=false;await new Promise((r)=>setTimeout(r,150));f.onGround=false;
    Object.assign(e.seeker,{enabled:true,warm:1,locked:true,target:t});const went=e.launch(f),list=[],start=performance.now();let last='',hit=0;
    while(performance.now()-start<14000&&(!hit||performance.now()-hit<1500)){const n=range.card.number,src=navigator.mediaSession.metadata.artwork[0].src;
      if(src!==last){last=src;list.push([n,Math.round(performance.now()-start),src===range.card.pictures[n]])}if(!hit&&range.effects.lastMunition?.strike?.target===t)hit=performance.now();await new Promise((r)=>setTimeout(r,20))}
    return{went,at:t.name,hit:hit&&Math.round(hit-start),list,silent:range.card.second?.state}})()`);
  const shown = seen.list.map((x) => x[0]).filter(Boolean), one = seen.list.find((x) => x[0] === 1);
  check('a missile that hits is counted down to 1, each second once, and the card is plain again', seen.went && seen.hit > 0 && shown.length >= 3 && shown.every((n, k) => n === shown[0] - k) && shown.at(-1) === 1
    && seen.list.at(-1)[0] === 0 && seen.list.every((x) => x[2]), seen);
  check('1 comes about a second before the hit', !!one && Math.abs(seen.hit - one[1] - 1150) < 350, one && seen.hit - one[1]);
  const pictures = await g.run('range.card.pictures.filter((x,n)=>[0,1,4,8].includes(n))');
  const sheet = await g.run(`(async()=>{const list=${JSON.stringify(pictures)},c=document.createElement('canvas');c.width=680;c.height=540*list.length;const k=c.getContext('2d');k.fillStyle='#000';k.fillRect(0,0,c.width,c.height);k.imageSmoothingQuality='high';for(const[n,src]of list.entries()){const i=new Image();i.src=src;await i.decode();k.drawImage(i,14,n*540+14,512,512);const small=await createImageBitmap(i,{resizeWidth:60,resizeHeight:60,resizeQuality:'high'});k.save();k.beginPath();k.roundRect(570,n*540+240,60,60,13);k.clip();k.drawImage(small,570,n*540+240);k.restore()}return c.toDataURL('image/png')})()`);
  writeFileSync(path.join(out, 'pictures.png'), Buffer.from(sheet.split(',')[1], 'base64'));

  const refused = await g.run('__refused'); check('the policy turned nothing away', !refused.length, refused);
  check('no console error and no missing file', !errorsOf(g).length && !g.missing.length, { errors: errorsOf(g), missing: g.missing });
} catch (error) { check('the run', false, String(error.stack || error).slice(0, 700)); } finally { await g.close(); }
console.log(failed ? 'FAIL' : 'PASS', 'sound card,', failed, 'failed'); process.exit(failed ? 1 : 0);
