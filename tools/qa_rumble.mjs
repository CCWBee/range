// Rumble in the built page, with a pretended controller whose motors only write down what they are asked: silence with none in use and in
// cruising flight, each feeling a page can be made to give, every way it must stop and how soon, the RUMBLE switch, and motors that refuse.
//   node tools/release.mjs && node tools/qa_rumble.mjs --out DIR [--site dist/site] [--break stop|gun|refuse|short|skip]
// `--break` serves a spoiled copy and must fail: `stop` never stops a motor, `gun` never hears of the trigger, `refuse` leaves a refusal unhandled,
// `short` has effects that a slow picture outlasts, `skip` lets a frame pass over a tick.
// Browser job, about a minute and a half. What it feels like only a hand can say.
import { cpSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { openGame } from './game_page.mjs';

const flag = (n, d = null) => { const i = process.argv.indexOf(n); return i < 0 ? d : process.argv[i + 1]; }, out = path.resolve(flag('--out', 'out/rumble')), broken = flag('--break'), sleep = (ms) => new Promise((r) => setTimeout(r, ms));
mkdirSync(out, { recursive: true });
let failed = 0; const report = [], check = (name, ok, data = '') => { if (!ok) failed++; report.push({ name, ok: !!ok, data }); console.log(ok ? 'PASS' : 'FAIL', name, JSON.stringify(data).slice(0, 700)); };
setTimeout(() => { console.log('FAIL no end after 10 minutes'); process.exit(1); }, 600000).unref();

let site = path.resolve(flag('--site', 'dist/site'));
if (broken) {
  const [file, was, now] = { stop: ['rumble', '    this.sounding = false;', '    return;'], gun: ['main', 'rumble.gun = ', ''], refuse: ['rumble', 'answer?.then?.(this.heard, this.failed)', 'answer?.then?.(this.heard)'], short: ['rumble', 'length: 300', 'length: 160'], skip: ['rumble', 'if (step > e.age && step < age)', 'if (false)'] }[broken];
  const copy = path.join(mkdtempSync(path.join(tmpdir(), 'spoiled-')), 'site'); cpSync(site, copy, { recursive: true }); site = copy;
  const name = path.join(copy, 'game/src', readdirSync(path.join(copy, 'game/src')).find((n) => new RegExp(`^${file}\\.\\w+\\.js$`).test(n))), text = readFileSync(name, 'utf8');
  if (!text.includes(was)) throw new Error('nothing to spoil'); writeFileSync(name, text.replace(was, now));
}

// A controller as a browser on a computer gives it. A new effect ends the one playing with `preempted`, and one left alone ends with `complete`.
const BEFORE = `(()=>{const calls=window.__calls=[],pad={id:'Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 09cc)',index:0,connected:true,mapping:'standard',timestamp:0,axes:[0,0,0,0],buttons:Array.from({length:17},()=>({pressed:false,touched:false,value:0}))};
  let playing=null;const end=(how)=>{if(playing){clearTimeout(playing.timer);playing.done(how);playing=null}};
  const motors={type:'dual-rumble',effects:['dual-rumble'],playEffect(type,p){calls.push({t:performance.now(),type,s:p.strongMagnitude,w:p.weakMagnitude,d:p.duration});if(window.__refuse==='throws')throw new TypeError('no motors');if(window.__refuse==='rejects')return Promise.reject(new DOMException('no motors','NotSupportedError'));
    end('preempted');return new Promise((done)=>{playing={done,timer:setTimeout(()=>end('complete'),p.duration)}})},reset(){calls.push({t:performance.now(),stop:true});end('preempted');return Promise.resolve('complete')}};
  pad.vibrationActuator=motors;window.__there=false;navigator.getGamepads=()=>[window.__there?pad:null,null,null,null];
  const say=(type)=>{const e=new Event(type);e.gamepad=pad;dispatchEvent(e)};
  window.__plug=(on)=>{window.__there=pad.connected=on;say(on?'gamepadconnected':'gamepaddisconnected')};
  window.__motors=(on)=>{pad.vibrationActuator=on?{...motors}:null};
  // Taken up by a new press on a button that does nothing in the game: any other would also fire, steer or switch something.
  window.__hand=()=>{const b=pad.buttons[10];b.pressed=false;b.value=0;requestAnimationFrame(()=>requestAnimationFrame(()=>{b.pressed=true;b.value=1}))};
  document.addEventListener('visibilitychange',()=>{if(document.hidden)window.__hidden=performance.now()},true);document.addEventListener('webglcontextlost',()=>{window.__lost=performance.now()},true);
  window.__gap=0;window.__slow=0;window.__beat=0;window.__stops=[];{let last=0;const beat=(t)=>{if(last)window.__gap=Math.max(window.__gap,t-last);last=t;const from=performance.now();if(window.__beat&&from-window.__beat>200)window.__stops.push([window.__beat,from]);window.__beat=from;while(performance.now()-from<window.__slow);requestAnimationFrame(beat)};requestAnimationFrame(beat)}
  window.__loose=[];addEventListener('unhandledrejection',(e)=>__loose.push(String(e.reason)));
})()`;
const g = await openGame({ live: true, site, query: '&tier=desktop&touch=0&size=.35', before: BEFORE });
const photo = async (name) => { const { data } = await g.send('Page.captureScreenshot', { format: 'jpeg', quality: 90 }); writeFileSync(path.join(out, `${name}.jpg`), Buffer.from(data, 'base64')); };
const since = (t) => g.run(`__calls.filter((c)=>c.t>=${t}).map((c)=>({...c,t:Math.round(c.t-${t})}))`), now = () => g.run('performance.now()');
// A slow card's stops are the picture's affair: what follows waits until frames come evenly, and times are judged beside the longest frame of the moment.
const steady = async (under = 70, wait = 1000) => { let gap = 0; for (let i = 0; i < 60; i++) { await g.run('__gap=0'); await sleep(wait); gap = await g.run('Math.max(__gap,performance.now()-__beat)'); if (gap < under) break; } return Math.round(gap); }, frame = async () => Math.round(await g.run('__gap'));
// What was asked of the motors while `code` was done and for some time after.
const during = async (code, ms) => { const t = await g.run(`(()=>{const t=performance.now();${code};return t})()`); await sleep(ms); return since(t); };
const click = async (x, y) => { for (const type of ['mouseMoved', 'mousePressed', 'mouseReleased']) await g.send('Input.dispatchMouseEvent', { type, x, y, button: type === 'mouseMoved' ? 'none' : 'left', clickCount: 1 }); };
const box = (id) => g.run(`(()=>{const b=document.getElementById('${id}')?.getBoundingClientRect();return b&&b.width?{x:b.left+b.width/2,y:b.top+b.height/2}:null})()`), press = async (id) => { const b = await box(id); if (b) await click(b.x, b.y); return !!b; };
// How long each effect of a held level had to last before the next, since `from`, and the holes: those that ran out first. A frame of up to 200 ms
// must leave none; a hole in which the page stood still for longer is told apart.
const held = async (from) => g.run(`(()=>{const c=__calls.filter((c)=>c.t>=${from}&&!c.stop),gaps=[],holes=[],stood=[];for(let i=1;i<c.length;i++){const a=c[i-1],n=c[i].t-a.t;gaps.push(Math.round(n));if(n>=a.d)(__stops.some(([p,q])=>p<c[i].t&&q>a.t)?stood:holes).push(Math.round(n))}return{gaps,holes,stood}})()`);
// The switch as the page has it, once a frame has had the time to put it so.
const switched = (as) => g.until(`(()=>{const e=document.getElementById('rumbleSwitch'),b=e?.getBoundingClientRect();return !!(${as})})()`, 3);
// Level and steady over the sea at 700 m, well away from everything, wheels up, half power, with the controller in the hand.
const LEVEL = `(()=>{const r=range,f=r.flight;r.input.virtualLock=true;r.reset();r.input.setPaused(false);f.position.set(-9000,700,2000);f.attitude.set(0,0,0,1);f.velocity.set(0,0,-210);f.gear=false;f.gearPosition=0;f.onGround=f.grounded=false;f.airborneTime=30;f.setThrottle(.62);f.spool=.62;r.input.worldAim=null;if(__there)__hand()})()`;
// What the page does after the tour or a lost context can hold it for seconds, so a check begins once frames come again, at whatever rate.
const fly = async () => { await steady(250, 400); await g.run(LEVEL); await sleep(700); await g.run('__gap=0'); };
// The trigger is held and felt; then `cause` happens, and the motors must be told to stop within a tenth of a second and be left alone after.
async function stops(name, cause, { limit = 100, wait = 700 } = {}) {
  // However long the page takes to feel the trigger, nothing is judged before it has, and then it is held a moment longer.
  const pulled = await g.run('(()=>{range.input.gunHeld=true;return performance.now()})()'); let felt = false;
  for (const end = Date.now() + 15000; !felt && Date.now() < end;) { await sleep(50); felt = await g.run(`(()=>{const c=__calls.at(-1);return !!c&&c.t>=${pulled}&&!c.stop&&c.w>.2})()`); }
  await sleep(300); const from = await now(); const late = typeof cause === 'string' ? await g.run(`(()=>{const t=performance.now();${cause};return t})()`) : (await cause()) ?? from;
  // Counted from the moment the page hears of it; a browser that takes the window away first may have let go of the trigger before that.
  await sleep(wait); const cut = typeof cause === 'string' && /loseContext/.test(cause) ? await g.run('__lost') : late, all = await since(from), after = all.map((c) => ({ ...c, t: Math.round(c.t + from - cut) })), at = after.findIndex((c) => c.stop); await g.run('range.input.gunHeld=false');
  const gap = await frame(); check(`${name}: the motors stop`, felt && at >= 0 && after[at].t <= limit + (/lost|mouse|unplugged/.test(name) ? gap : 0) && after.length === at + 1, { felt, frame: gap, ms: after[at]?.t, after: after.slice(-3) });
}

try {
  console.log(g.gpu);
  check('ENTER is pressed', await press('start')); await sleep(600); await g.run(LEVEL);
  let calls = await during('range.input.gunHeld=true', 500); await g.run('range.input.gunHeld=false'); check('no controller: nothing is asked of any motor', !calls.length, calls.length);
  await g.run('__plug(true)'); await sleep(300); await fly(); console.log('  longest frame in a second once it is steady', await steady(), 'ms'); await fly(); check('the controller is taken up', await g.run('!!range.rumble?.able'));
  calls = await during('', 2000); check('level flight: the hand feels nothing', !calls.length && !(await g.run('range.flight.crashed')), calls.slice(0, 4));

  // The trigger: a tight buzz, never over a third, renewed for as long as it is held, and kept to its rate.
  let from = await now(); calls = await during('range.input.gunHeld=true', 1500); let plays = calls.filter((c) => !c.stop), lasted = await held(from), longest = await frame();
  check('the gun buzzes in the frame it fires and is renewed before it runs out', plays.length > 5 && plays[0].t < 30 + longest && plays.every((c) => c.w > .2 && c.w <= .35 && c.s <= .35 && c.type === 'dual-rumble') && !lasted.holes.length, { frame: longest, first: plays[0], longest: Math.max(...lasted.gaps), sent: plays.length, holes: lasted.holes, stood: lasted.stood });
  calls = await during('range.input.gunHeld=false', 600); check('and is gone when it is let go', calls.length === 1 && calls[0].stop && calls[0].t <= 30 + await frame(), calls);

  // Dry: the last rounds go while the trigger is still down.
  calls = await during('range.flight.rounds=4;range.input.gunHeld=true', 900); check('it is gone when the gun runs dry, with the trigger still held', calls.at(-1)?.stop && calls.at(-1).t < 450 + longest, calls.slice(-2)); await g.run('range.input.gunHeld=false;range.flight.rounds=150');

  // A target ahead: the seeker finds it by itself.
  const lock = async (slow) => {
    await steady(250, 400); await g.run(LEVEL);
    await g.run(`(()=>{const r=range,f=r.flight,e=r.engagement,t=e.airTargets.slice().sort((a,b)=>b.position.y-a.position.y)[0],on=t.velocity.clone().normalize();f.position.copy(t.position).addScaledVector(on,-2200);f.velocity.copy(on).multiplyScalar(230);f.attitude.setFromUnitVectors(on.clone().set(0,0,-1),on);Object.assign(e.seeker,{enabled:true,warm:1});window.__gap=0;window.__slow=${slow}})()`);
    const clean = await now(); await g.until('range.engagement.seeker.locked', 15); await sleep(slow ? 1500 : 700); const all = await since(clean), gap = await frame(); await g.run('__slow=0');
    // On, still, on, still. A tick may be sent twice while it lasts, but the hand must have rest between the two.
    const parts = all.map((c) => (c.w > .2 ? '|' : '.')).join('').replace(/[|]+/g, '|').replace(/[.]+/g, '.').replace(/^[.]/, ''), ons = all.filter((c) => c.w > .2);
    return { ok: parts === '|.|.' && ons.every((c) => c.s < .1) && ons.at(-1).t - ons[0].t < 300 + 4 * gap, parts, frame: gap, calls: all };
  };
  let seen = await lock(175); check('a lock is two light ticks on a picture so slow that a frame is longer than a tick', seen.ok && seen.frame > 140, seen);
  await fly(); await g.run('__slow=175'); await sleep(500); from = await now(); calls = await during('window.__gap=0;range.input.gunHeld=true', 2500); lasted = await held(from); longest = await frame(); await g.run('__slow=0;range.input.gunHeld=false');
  check('and the held gun has no hole in it at frames of up to 200 ms', lasted.gaps.length > 5 && calls.every((c) => !c.stop) && !lasted.holes.length && lasted.stood.length < lasted.gaps.length / 2, { frame: longest, lasts: calls[0]?.d, ...lasted });
  seen = await lock(0); check('a lock is two light ticks', seen.ok, seen);
  // A slow frame moves the times of a weapon by its own length and no more.
  calls = await during("window.__gap=0;range.input.fire('missile')", 1400); longest = await frame(); check('a missile kicks and runs out', calls[0]?.s > .6 && calls[0].t < 60 + longest && calls.filter((c) => c.s > .3).at(-1).t < 300 + 2 * longest && calls.filter((c) => c.w > .1).at(-1)?.t > 400 && calls.at(-1).stop, [`frame ${longest}`, ...calls.map((c) => (c.stop ? 'stop' : [c.t, +c.s.toFixed(2), +c.w.toFixed(2)]))]);
  await fly(); await g.run('(()=>{range.flight.position.set(-960,700,-1400);return true})()'); await sleep(500);
  calls = await during("range.engagement.agm=0;window.__gap=0;range.input.fire('bomb')", 1400); longest = await frame(); check('an AGM kicks and runs out, as a missile does', calls[0]?.s > .6 && calls[0].t < 60 + longest && calls.filter((c) => c.w > .1).at(-1)?.t > 400 && calls.at(-1).stop, { frame: longest, calls });

  // Every way out.
  await fly(); await stops('PAUSE', 'range.setPaused(true)');
  check('with a controller in use the pause screen has the switch, on', await switched("b?.width>0&&e.getAttribute('aria-checked')==='true'")); await photo('pause-on');
  await fly(); await stops('the page hidden', async () => {
    await g.send('Emulation.setFocusEmulationEnabled', { enabled: false }); const { targetId } = await g.browser('Target.createTarget', { url: 'about:blank' }); await g.browser('Target.activateTarget', { targetId }); let way = 'another tab';
    if (!await g.until("document.visibilityState==='hidden'", 2)) { way = 'minimised'; const { windowId } = await g.browser('Browser.getWindowForTarget', { targetId: g.target }); await g.browser('Browser.setWindowBounds', { windowId, bounds: { windowState: 'minimized' } }); await g.until("document.visibilityState==='hidden'", 3); g.minimised = windowId; }
    g.other = targetId; console.log('  hidden by', way); return g.run('__hidden');
  }); await (async () => { if (g.minimised) await g.browser('Browser.setWindowBounds', { windowId: g.minimised, bounds: { windowState: 'normal' } }); await g.browser('Target.activateTarget', { targetId: g.target }); await g.browser('Target.closeTarget', { targetId: g.other }); await g.send('Emulation.setFocusEmulationEnabled', { enabled: true }); await g.until("document.visibilityState==='visible'", 4); await sleep(500); })();
  await fly(); await stops('the controller unplugged', '__plug(false)'); await g.run('__plug(true)');
  await fly(); await stops('put down for the mouse', async () => { const t = await now(); await g.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 700, y: 300, button: 'none' }); await g.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 760, y: 330, button: 'none' }); return t; }, { limit: 130 });
  await fly(); calls = await during('range.input.gunHeld=true;range.audio.toggleMute()', 600); check('the sound turned off does not stop it', calls.filter((c) => c.w > .2).length > 2 && !calls.some((c) => c.stop), calls.length); await g.run('range.input.gunHeld=false;range.audio.toggleMute()');
  await fly(); await g.run('range.setPaused(true)'); await sleep(300); calls = await during('range.startTour();range.input.gunHeld=true', 900); check('the tour: nothing', await g.run('!!range.tour') && !calls.length, calls); await g.run('range.input.gunHeld=false;range.endTour()');
  await fly(); await stops('a lost graphics context', "(window.__card=range.renderer.getContext().getExtension('WEBGL_lose_context')).loseContext()"); await g.run('__card.restoreContext()'); await g.until('!range.contextLost', 30); await sleep(800);

  // Lost: everything, once, and then nothing, however long the screen stands.
  await fly(); await g.run("window.__screen=0;window.__gap=0;new MutationObserver(()=>{if(!window.__screen&&range.hud.end)window.__screen=performance.now()}).observe(document.getElementById('status'),{childList:true,subtree:true})");
  const crashed = await g.run('(()=>{range.input.gunHeld=true;range.flight.crash("water");return performance.now()})()'); await sleep(2500); calls = await since(crashed); const screen = await g.run(`Math.round(__screen-${crashed})`), gap = Math.round(await g.run('__gap')), stop = calls.find((c) => c.stop);
  check('a crash is everything once, over within a tenth of a second of its screen, then nothing', calls.some((c) => c.s === 1 && c.w === 1) && calls.at(-1)?.stop && calls.filter((c) => c.stop).length === 1 && stop.t <= screen + 100 + gap, { screen, frame: gap, calls });
  { const hit = calls.find((c) => c.s === 1)?.t; check('and it is felt for longer than a tenth of a second', stop?.t - hit >= 150, { from: hit, to: stop?.t }); } await g.run('range.input.gunHeld=false');

  // The switch: off by a click, kept over a new load, and gone with motors that are not there.
  await fly(); await g.run('range.setPaused(true)'); await switched('b?.width>0'); const there = await press('rumbleSwitch'); await switched("e?.getAttribute('aria-checked')==='false'");
  check('a click turns it off and it is remembered', there && await g.run("document.getElementById('rumbleSwitch').getAttribute('aria-checked')==='false'&&localStorage.getItem('range.rumble')==='off'&&range.paused")); await photo('pause-off');
  await fly(); calls = await during("range.input.gunHeld=true;range.input.fire('bomb')", 500); check('off, nothing is asked of the motors', !calls.length, calls.length); await g.run('range.input.gunHeld=false');
  await g.run('range.setPaused(true);__motors(false);__hand()'); check('a controller with no motors: no switch', await switched('!!e&&!b.width')); await photo('pause-no-motors');
  await g.run('__motors(true);__hand()'); await switched('b?.width>0'); await press('rumbleSwitch'); check('back on by a click', await g.until("localStorage.getItem('range.rumble')==='on'", 3));
  for (const how of ['throws', 'rejects']) {
    await g.run(`__motors(true);window.__refuse='${how}'`); await fly(); calls = await during('range.input.gunHeld=true', 900); await g.run("range.input.gunHeld=false;range.setPaused(true);window.__refuse=''");
    check(`motors whose playEffect ${how}: asked once and the switch goes`, calls.filter((c) => !c.stop).length === 1 && await switched('!!e&&!b.width'), calls);
  }
  // The most asked for in any one second of all this.
  const most = await g.run('(()=>{let most=0;for(const c of __calls){const n=__calls.filter((d)=>d.t>=c.t&&d.t<c.t+1000).length;if(n>most)most=n}return most})()'), types = await g.run('[...new Set(__calls.filter((c)=>!c.stop).map((c)=>c.type+" "+c.d))]'); check('about twenty effects a second at the most', most > 5 && most <= 24, { most, types });
  const loose = await g.run('__loose'), errors = g.logs.filter((l) => /^(error|assert)/.test(l)); check('no promise left unhandled, no console error and no missing file', !loose.length && !errors.length && !g.missing.length, { loose, errors, missing: g.missing });
} catch (error) { check('the run', false, String(error.stack || error).slice(0, 700)); } finally { await g.close(); }

// The phone level's own pause screen, for a phone whose browser does move a controller's motors.
if (!broken) {
  const p = await openGame({ phone: true, live: true, site, at: '/mobile.html', before: BEFORE });
  try {
    await p.run("document.getElementById('start').click();__plug(true)"); await sleep(1200); await p.run('__hand()'); await sleep(200); await p.run('range.setPaused(true)'); await sleep(600);
    const at = await p.run("(()=>{const o={};for(const [n,s] of [['settings','#settings'],['rumble','#rumbleSwitch'],['throttle','#quadrant'],['seeker','#seekerButton'],['speed','#telemetry'],['buttons','#status .actions']]){const b=document.querySelector(s)?.getBoundingClientRect();o[n]=b&&[b.left,b.top,b.right,b.bottom].map(Math.round)}return o})()"), over = (a, b) => a && b && a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3];
    check('on the phone level the switch stands clear of the rest and is big enough for a finger', !!at.rumble && at.rumble[3] - at.rumble[1] >= 44 && at.rumble[3] <= p.size.height && !['throttle', 'seeker', 'speed', 'buttons'].some((n) => over(at.rumble, at[n])), at);
    const { data } = await p.send('Page.captureScreenshot', { format: 'jpeg', quality: 90 }); writeFileSync(path.join(out, 'pause-phone.jpg'), Buffer.from(data, 'base64'));
  } catch (error) { check('the phone level', false, String(error.stack || error).slice(0, 500)); } finally { await p.close(); }
}
writeFileSync(path.join(out, 'report.json'), JSON.stringify(report, null, 1));
console.log(failed ? `FAIL rumble, ${failed} of ${report.length} checks` : `PASS rumble, ${report.length} checks`); process.exit(failed ? 1 : 0);
