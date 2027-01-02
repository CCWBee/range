// The built release on an iPhone's screen, as near as a desktop browser can come: opened from the Home Screen, where the page has the whole
// screen with a notch and a home indicator over it, and in the browser with bars on two sides. What is asked for at ENTER and in what order,
// that nothing pressed or read stands under the notch, the indicator or another control, and that the picture fills the screen after a turn
// whose new size comes late. Then the picture held to the phone: a phone held sideways whose page is upright (`upright`, and the other
// way round in `upright-other`), and a wide page that turns upright in flight and back (`banked`). There every box is taken from the
// page's points back through the body's own transform into the picture's, and so are the page's edges less its insets.
//   node tools/release.mjs && node tools/qa_phone_screen.mjs --out DIR [--site dist/site] [--only home,tall,bars,low,small,late,manifest,upright,upright-other,banked]
//   ... --break hold|late|manifest      (a copy whose hold follows the page, one that trusts the word of a new size, or whose policy
//                                        forgets the manifest: `banked`, `late` or `manifest` must fail)
// Browser job. The pictures go in DIR and still have to be looked at. What it cannot show is in MAINTENANCE.md, "On an iPhone".
import { cpSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { openGame } from './game_page.mjs';

const flag = (n, d = null) => { const i = process.argv.indexOf(n); return i < 0 ? d : process.argv[i + 1]; }, out = path.resolve(flag('--out', 'out/phone-screen')), broken = flag('--break'), only = broken ? [{ hold: 'banked', late: 'late', manifest: 'manifest' }[broken]] : flag('--only')?.split(','), sleep = (ms) => new Promise((r) => setTimeout(r, ms)); mkdirSync(out, { recursive: true });
let failed = 0; const check = (name, ok, data = '') => { if (!ok) failed++; console.log(ok ? 'PASS' : 'FAIL', name, JSON.stringify(data).slice(0, 900)); };
setTimeout(() => { console.log('FAIL no end after 20 minutes'); process.exit(1); }, 1200000).unref();
let site = path.resolve(flag('--site', 'dist/site'));
if (broken) {
  const copy = path.join(mkdtempSync(path.join(tmpdir(), 'spoiled-')), 'site'), from = site; cpSync(from, copy, { recursive: true }); site = copy;
  // What each break writes wrong, and in which files.
  const hashed = (stem) => readdirSync(path.join(copy, 'game/src')).filter((n) => n.startsWith(`${stem}.`)).map((n) => `game/src/${n}`);
  const [names, was, now] = {
    hold: [hashed('stage'), /^ {4}const quarter = turnOf.*$/m, '    this.held = wide ? angle : (angle + 90) % 360; const quarter = turnOf(this.held, page);'],
    late: [hashed('main'), /^ {2}screenStage\.measure\(\);\n {2}if \(fitted !== .*$/m, ''],
    manifest: [['index.html', 'mobile.html'], " manifest-src 'self';", ''],
  }[broken];
  if (!names.length) throw new Error(`nothing to spoil for ${broken}`);
  for (const n of names) { const text = readFileSync(path.join(copy, n), 'utf8'), spoilt = text.replace(was, now); if (spoilt === text) throw new Error(`nothing to spoil in ${n}`); writeFileSync(path.join(copy, n), spoilt); }
}

// A browser window shorter than the page hands a touch below its edge to the page as one that cannot be cancelled, which no phone
// does: the window is made larger than any page here.
const ROOMY = ['--window-size=1400,1400'];
// Sizes in the page's own pixels, landscape. The insets are the phone's: the same on both sides, whichever way it is turned.
const SCREENS = {
  home: { width: 852, height: 393, home: true, insets: { top: 0, left: 59, right: 59, bottom: 21 } },
  tall: { width: 932, height: 430, home: true, insets: { top: 0, left: 59, right: 59, bottom: 21 } },
  small: { width: 667, height: 375, home: true, insets: { top: 0, left: 0, right: 0, bottom: 0 } },
  bars: { width: 734, height: 286, home: false, insets: { top: 0, left: 59, right: 0, bottom: 21 } },
  low: { width: 700, height: 256, home: false, insets: { top: 0, left: 59, right: 0, bottom: 21 } },
};
// An iPhone has the tilt question, and no full screen for a page. Each call is written down in turn. `late` swallows the word of a new size
// and of a new angle. The tilt sensor of the machine that runs this is kept from the page: the readings here are the ones the tool sends.
// __m is the turn the browser has drawn the body with, __pic a page box in the picture through it, and __page the way back for a point.
const phoneOf = (home, late, tilts = 'granted') => `(()=>{const w=window.__asked=[];Object.defineProperty(navigator,'standalone',{value:${home}});
  DeviceOrientationEvent.requestPermission=()=>{w.push(['tilt',navigator.userActivation.isActive]);return Promise.resolve('${tilts}')};
  Element.prototype.requestFullscreen=function(){w.push(['fullscreen',navigator.userActivation.isActive]);return Promise.reject(new TypeError('not here'))};
  addEventListener('deviceorientation',(e)=>{if(e.isTrusted)e.stopImmediatePropagation()},true);
  window.__m=()=>{const t=getComputedStyle(document.body).transform;return t==='none'?new DOMMatrix():new DOMMatrix(t)};
  window.__pic=(b)=>{const i=__m().inverse(),p=i.transformPoint({x:b.left,y:b.top}),q=i.transformPoint({x:b.right,y:b.bottom});return[Math.min(p.x,q.x),Math.min(p.y,q.y),Math.max(p.x,q.x),Math.max(p.y,q.y)].map(Math.round)};
  window.__page=(x,y)=>{const p=__m().transformPoint({x,y});return[p.x,p.y]};
  ${late ? "addEventListener('resize',(e)=>e.stopImmediatePropagation(),true);screen.orientation.addEventListener('change',(e)=>e.stopImmediatePropagation(),true);" : ''}})()`;
const READY = "document.body.classList.contains('ready')&&!!window.range";
const PRESSED = ['quadrant', 'seekerButton', 'bombButton', 'gunButton', 'soundTouch', 'recentre', 'pauseTouch'], READ = ['brand', 'telemetry', 'hint'];
const boxes = (names) => `(()=>{const o={};for(const n of ${JSON.stringify(names)}){const e=document.getElementById(n),b=e.getBoundingClientRect();if(b.width&&getComputedStyle(e).visibility!=='hidden'&&!(n==='hint'&&!e.textContent.trim()))o[n]=[b.left,b.top,b.right,b.bottom].map(Math.round)}return o})()`;
// The three words at the top line up with the caps by their letters, and the box that takes the tap is wider: the word has to be clear, and 44 px of the box.
const WORDS = `(()=>{const o={};for(const n of ['soundTouch','recentre','pauseTouch']){const e=document.getElementById(n),r=document.createRange();r.selectNodeContents(e);const w=r.getBoundingClientRect(),b=e.getBoundingClientRect();o[n]={word:[w.left,w.top,w.right,w.bottom].map(Math.round),box:[b.left,b.top,b.right,b.bottom].map(Math.round)}}return o})()`;
const FILLS = "(()=>{const c=range.renderer.domElement,b=c.getBoundingClientRect();return{css:[b.left,b.top,b.width,b.height].map(Math.round),window:[innerWidth,innerHeight],shape:+(c.width/c.height-innerWidth/innerHeight).toFixed(3),eye:+(range.camera.aspect-innerWidth/innerHeight).toFixed(3),scrolled:[scrollX,scrollY]}})()";
const filled = (f, w, h) => f.css[0] === 0 && f.css[1] === 0 && f.css[2] === w && f.css[3] === h && Math.abs(f.shape) < .02 && Math.abs(f.eye) < .001 && !f.scrolled[0] && !f.scrolled[1];
// The page as the system has turned it: its size, its angle, and the notch and home indicator where they then are.
const UPRIGHT = { width: 430, height: 932, angle: 0, insets: { top: 59, left: 0, right: 0, bottom: 34 } }, wide = (angle) => ({ width: 932, height: 430, angle, insets: { top: 0, left: 59, right: 59, bottom: 21 } });
const TYPE = { 0: 'portraitPrimary', 90: 'landscapePrimary', 270: 'landscapeSecondary' };
const metrics = async (send, s) => { await send('Emulation.setSafeAreaInsetsOverride', { insets: s.insets }); await send('Emulation.setDeviceMetricsOverride', { width: s.width, height: s.height, deviceScaleFactor: 2, mobile: true, screenOrientation: { type: TYPE[s.angle], angle: s.angle } }); };
const pose = async (g, s) => { await metrics(g.send, s); await sleep(1500); };
const open = (s, before) => openGame({ phone: true, live: true, site, wait: false, flags: ROOMY, size: { width: s.width, height: s.height, dsf: 2 }, before, first: ({ send }) => metrics(send, s) });
const photo = async (g, name) => writeFileSync(path.join(out, `${name}.png`), Buffer.from((await g.send('Page.captureScreenshot', { format: 'png' })).data, 'base64'));
const tap = async (g, id) => { const [x, y] = await g.run(`(()=>{const b=document.getElementById('${id}').getBoundingClientRect();return[b.left+b.width/2,b.top+b.height/2]})()`); await g.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] }); await sleep(60); await g.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); };
const errorsOf = (g) => g.logs.filter((l) => /^(error|assert)/.test(l));
const clear = (all, s, words = {}) => {
  const wrong = [], edge = s.edge || { left: s.insets.left, right: s.width - s.insets.right, top: s.insets.top, bottom: s.height - s.insets.bottom }, list = Object.entries(all);
  for (const [n, { box }] of Object.entries(words)) if (Math.min(box[2], edge.right) - Math.max(box[0], edge.left) < 44) wrong.push(`${n} leaves less than 44 px`);
  for (const [n, [l, t, r, b]] of list.map(([n, box]) => [n, words[n]?.word || box])) if (l < edge.left || r > edge.right || t < edge.top || b > edge.bottom) wrong.push(`${n} under an edge`);
  list.forEach(([n, a], i) => list.slice(i + 1).forEach(([m, b]) => { if (Math.min(a[2], b[2]) - Math.max(a[0], b[0]) > 1 && Math.min(a[3], b[3]) - Math.max(a[1], b[1]) > 1) wrong.push(`${n} over ${m}`); })); return wrong;
};

async function screen(name) {
  const s = SCREENS[name], g = await openGame({ phone: true, live: true, site, wait: false, flags: ROOMY, size: { width: s.width, height: s.height, dsf: 2 }, before: phoneOf(s.home), first: ({ send }) => send('Emulation.setSafeAreaInsetsOverride', { insets: s.insets }) });
  try {
    const ready = await g.until(READY, 200); await sleep(1500); await photo(g, `${name}-enter`); const start = await g.run(boxes(['start', 'menuTour', 'introTouch', 'credits'])); check(`${name}: the start screen is clear of the edges`, ready && start.start && start.menuTour && !clear(start, s).length, { start, wrong: clear(start, s) });
    await tap(g, 'start'); await sleep(2500); await photo(g, `${name}-flying`);
    const asked = await g.run('__asked'), state = await g.run('({running:range.input.running,paused:range.paused})');
    check(`${name}: ENTER flies, asks for tilt first and inside the tap, then for the full screen`, state.running && !state.paused && asked[0]?.[0] === 'tilt' && asked.every((a) => a[1]) && asked[1]?.[0] === 'fullscreen' && asked.length === 2, { asked, ...state });
    const all = await g.run(boxes([...PRESSED, ...READ])), wrong = clear(all, s, await g.run(WORDS)), small = PRESSED.filter((n) => !all[n] || all[n][2] - all[n][0] < 44 || all[n][3] - all[n][1] < 44);
    check(`${name}: every control and reading stands clear of the notch, the home indicator and the others`, !wrong.length && !small.length && READ.slice(0, 2).every((n) => all[n]), { wrong, small, all });
    const f = await g.run(FILLS); check(`${name}: the picture fills the screen`, filled(f, s.width, s.height), f);
    await tap(g, 'pauseTouch'); await sleep(700); await photo(g, `${name}-paused`); const cap = await g.run("(()=>{const l=[...document.querySelectorAll('#status .key')].map((e)=>{const b=e.getBoundingClientRect();return[b.left,b.top,b.right,b.bottom].map(Math.round)});return l})()"), under = clear(Object.fromEntries(cap.map((b, i) => [`button ${i + 1}`, b])), s);
    check(`${name}: the pause screen's buttons are clear of the edges`, cap.length > 0 && !under.length, { cap, under });
    const still = await g.run("(()=>{const o={},put=(n,e)=>{const b=e.getBoundingClientRect();if(b.width)o[n]=[b.left,b.top,b.right,b.bottom].map(Math.round)};put('title',(()=>{const r=document.createRange();r.selectNode(document.getElementById('status').firstChild);return r})());document.querySelectorAll('#status .key').forEach((e,i)=>put('button '+(i+1),e));put('the word of the setting',document.querySelector('#settings label'));put('setting',document.getElementById('sensitivity'));for(const n of ['telemetry','brand','quadrant','soundTouch','recentre','seekerButton','bombButton','gunButton'])put(n,document.getElementById(n));return o})()"), over = clear(still, s, await g.run(WORDS)).filter((w) => !/pauseTouch/.test(w));
    check(`${name}: nothing on the pause screen stands over anything else`, !!still.setting && !!still.title && !over.length, { over, still }); check(`${name}: no error and no missing file`, !g.missing.length && !errorsOf(g).length, { missing: g.missing, errors: errorsOf(g) });
  } finally { await g.close(); }
}

// What is on each screen of the held picture, by where it is found. `|first` takes the words ahead of the buttons.
const INTRO = { title: '#intro h1', start: '#start', menuTour: '#menuTour', introTouch: '#introTouch', credits: '#credits', aircraft: '#aircraftSwitch', skins: '#skinSwitch' };
const CAPS = Object.fromEntries(PRESSED.map((n) => [n, `#${n}`])), FLYING = { ...CAPS, brand: '#brand', telemetry: '#telemetry', hint: '#hint' };
const STOPPED = { ...CAPS, title: '#status|first', resume: '#resume', startTour: '#startTour', returnMenu: '#returnMenu', setting: '#settings label', sensitivity: '#sensitivity', telemetry: '#telemetry', brand: '#brand' };
const TOUR = { tourName: '#tourName', endTour: '#endTour', tourBack: '#tourBack', tourOn: '#tourOn' };
// The boxes, the words at the top (their box for a finger is wider than they are), the edges, what a finger on the middle of each control would not reach, and any text off the page or out of its button.
const SEEN = (names, pressed, s) => `(()=>{const vis=(e)=>e.checkVisibility({visibilityProperty:true,opacityProperty:true}),words=(e)=>{const r=document.createRange();r.selectNodeContents(e);return r.getBoundingClientRect()},boxes={},said={},wrong=[];
  for(const[n,w]of Object.entries(${JSON.stringify(names)})){const[q,part]=w.split('|'),e=document.querySelector(q);if(!e||!vis(e)||(n==='hint'&&!e.textContent.trim()))continue;const r=document.createRange();if(part)r.selectNode(e.firstChild);const b=part?r.getBoundingClientRect():e.getBoundingClientRect();if(!b.width)continue;boxes[n]=__pic(b);if(['soundTouch','recentre','pauseTouch','endTour'].includes(n))said[n]={word:__pic(words(e)),box:boxes[n]}}
  for(const n of ${JSON.stringify(pressed)}){const e=document.querySelector(${JSON.stringify(names)}[n]),b=said[n]?words(e):e.getBoundingClientRect(),hit=document.elementFromPoint(b.left+b.width/2,b.top+b.height/2);if(!hit||!e.contains(hit))wrong.push(n+' is not what a finger reaches: '+(hit?.id||hit?.tagName));if(e.tagName==='BUTTON'&&(e.scrollWidth>e.clientWidth+1||e.scrollHeight>e.clientHeight+1))wrong.push(n+' cuts its words')}
  const walk=document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT);for(let t;(t=walk.nextNode());){const e=t.parentElement;if(!t.textContent.trim()||/^(SCRIPT|STYLE)$/.test(e.tagName)||!vis(e))continue;const r=document.createRange();r.selectNodeContents(t);for(const q of r.getClientRects())if(q.width&&(q.left<-.5||q.top<-.5||q.right>innerWidth+.5||q.bottom>innerHeight+.5))wrong.push(t.textContent.trim().slice(0,30)+' runs off the page')}
  return{boxes,said,wrong,edge:__pic({left:${s.insets.left},top:${s.insets.top},right:${s.width - s.insets.right},bottom:${s.height - s.insets.bottom}})}})()`;
async function layout(g, s, what, names, pressed, { sized = [], there = pressed } = {}) {
  const seen = await g.run(SEEN(names, pressed, s)), [left, top, right, bottom] = seen.edge;
  // PAUSE lies under the pause screen, which has its own buttons.
  const wrong = [...clear(seen.boxes, { edge: { left, top, right, bottom } }, seen.said).filter((w) => names !== STOPPED || !/pauseTouch/.test(w)), ...seen.wrong];
  const small = sized.filter((n) => !seen.boxes[n] || seen.boxes[n][2] - seen.boxes[n][0] < 44 || seen.boxes[n][3] - seen.boxes[n][1] < 44), gone = there.filter((n) => !seen.boxes[n]);
  check(`${what}: nothing pressed or read is under an edge, another control or off the page`, !wrong.length && !small.length && !gone.length, { wrong, small, gone, edge: seen.edge, boxes: seen.boxes });
}
// The canvas over the whole page, the picture wider than high whatever the page is, and drawn at that shape.
const HELD = "(()=>{const c=range.renderer.domElement,b=c.getBoundingClientRect(),odd=Math.abs(__m().b)>.5,W=odd?innerHeight:innerWidth,H=odd?innerWidth:innerHeight,drawn=document.getElementById('markers').getBoundingClientRect();return{css:[b.left,b.top,b.width,b.height].map(Math.round),window:[innerWidth,innerHeight],picture:[W,H],body:[document.body.offsetWidth,document.body.offsetHeight],marks:drawn.width?__pic(drawn):null,shape:+(c.width/c.height-W/H).toFixed(3),eye:+(range.camera.aspect-W/H).toFixed(3),scrolled:[scrollX,scrollY],scale:visualViewport.scale}})()";
// The picture's up on the device: the angle of the page, and the turn the browser has drawn within it.
const upOn = async (g, s) => (s.angle + await g.run('Math.round(Math.atan2(__m().b,__m().a)*180/Math.PI)') + 360) % 360;
async function stands(g, s, hold, what) {
  const f = await g.run(HELD), up = await upOn(g, s), [W, H] = f.picture;
  check(`${what}: the picture fills the page`, f.css.join() === `0,0,${s.width},${s.height}` && f.window.join() === `${s.width},${s.height}` && W > H && f.body.join() === f.picture.join() && (!f.marks || f.marks.join() === `0,0,${W},${H}`) && Math.abs(f.shape) < .02 && Math.abs(f.eye) < .001 && !f.scrolled[0] && !f.scrolled[1] && f.scale < 1.01, f);
  check(`${what}: its up is the phone's, ${hold} degrees on the device`, up === hold, { up, page: s.angle });
}
// The reading of a phone whose way up makes this angle in the plane of the screen: 90 is its top edge to the left, 270 to the right.
const tilt = async (g, angle) => {
  const D = Math.PI / 180, beta = Math.asin(.8 * Math.cos(angle * D)) / D, gamma = Math.atan2(-.8 * Math.sin(angle * D), .6) / D;
  await g.run(`(dispatchEvent(new DeviceOrientationEvent('deviceorientation',{alpha:0,beta:${beta},gamma:${gamma}})),0)`); await sleep(400);
};
// In the air over the sea by the airport, with something on every cap.
const ALOFT = "(()=>{const r=range,f=r.flight;f.position.set(-300,700,900);f.attitude.identity();f.velocity.set(0,0,-190);f.gear=false;f.gearPosition=0;f.onGround=f.grounded=false;f.airborneTime=30;f.throttle=f.spool=.9;r.touch.throttle=.9;r.touch.renderThrottle();return 0})()";
// A finger in the picture's own coordinates.
const finger = async (g, type, x, y) => { const points = type === 'touchEnd' ? [] : [await g.run(`__page(${x},${y})`).then(([px, py]) => ({ x: px, y: py }))]; await g.send('Input.dispatchTouchEvent', { type, touchPoints: points }); await sleep(150); };
const picOf = (g, id) => g.run(`__pic(document.getElementById('${id}').getBoundingClientRect())`);

// Every control of the flight, by a real finger, each judged by what it does.
async function controls(g, s, name, hold) {
  await layout(g, s, `${name} flying`, FLYING, PRESSED, { sized: PRESSED });
  const state = () => g.run("({rounds:range.flight.rounds,bombs:range.flight.bombs,seeker:!!range.engagement.seeker.enabled,sound:document.getElementById('soundTouch').textContent,frame:!!range.touch.frame})");
  const was = await state(); const [gl, gt, gr, gb] = await picOf(g, 'gunButton'); await finger(g, 'touchStart', (gl + gr) / 2, (gt + gb) / 2); await sleep(600); await finger(g, 'touchEnd');
  await tap(g, 'bombButton'); await sleep(600); await tap(g, 'bombButton'); await sleep(500); await tap(g, 'seekerButton'); await sleep(500); const armed = await state();
  check(`${name}: GUN fires, AGM launches and SEEKER turns on`, armed.rounds < was.rounds && armed.bombs < was.bombs && armed.seeker !== was.seeker, { was, armed });
  await tap(g, 'soundTouch'); await sleep(300); const muted = (await state()).sound; await tap(g, 'soundTouch'); await sleep(300);
  check(`${name}: MUTE answers both ways`, was.sound === 'MUTE' && muted === 'UNMUTE' && (await state()).sound === 'MUTE', { muted });
  await tap(g, 'recentre'); await sleep(300); const dropped = !(await state()).frame; await tilt(g, hold);
  check(`${name}: RECENTRE drops the tilt frame, and the next reading makes one`, was.frame && dropped && (await state()).frame, { had: was.frame, dropped });
  // The lever under a finger along its slot, and a finger strayed sideways off the panel moves nothing.
  const [l, t, r, b] = await picOf(g, 'throttleSlot'), x = (l + r) / 2, seen = []; await finger(g, 'touchStart', x, b - 4);
  for (const [part, aside] of [[.25, 0], [.8, 0], [.8, 90], [.45, 0]]) { const y = b - part * (b - t); await finger(g, 'touchMove', x + aside, y); const at = await picOf(g, 'throttleLever'); seen.push({ part, aside, throttle: +(await g.run('range.touch.throttle')).toFixed(3), lever: (at[1] + at[3]) / 2, finger: Math.round(y) }); }
  await finger(g, 'touchEnd'); check(`${name}: the lever follows a finger along its slot`, b - t > r - l && seen.every((v) => Math.abs(v.throttle - v.part * 1.12) < .03 && Math.abs(v.lever - v.finger) <= 16), { slot: [l, t, r, b], seen });
  // A drag on the view looks about, along the picture's axes.
  const look = () => g.run('({x:+range.input.look.x.toFixed(3),y:+range.input.look.y.toFixed(3)})'), [W, H] = (await g.run(HELD)).picture, px = W * .6, py = H * .4;
  await finger(g, 'touchStart', px, py); await finger(g, 'touchMove', px + 80, py); const along = await look(); await finger(g, 'touchMove', px + 80, py + 60); const down = await look(); await finger(g, 'touchEnd');
  check(`${name}: a drag looks along the picture's axes`, along.x > .3 && Math.abs(along.y) < .05 && down.y < -.2 && Math.abs(down.x - along.x) < .05, { along, down });
}

// The pause screen, its slider, the island tour, RESUME and the way back to the start screen, each by a real finger.
async function stopped(g, s, name, hold) {
  await tap(g, 'pauseTouch'); await sleep(800); await photo(g, `${name}-paused`); check(`${name}: PAUSE pauses`, await g.run('range.paused'));
  await layout(g, s, `${name} paused`, STOPPED, ['resume', 'startTour', 'returnMenu', 'sensitivity'], { sized: ['resume', 'startTour', 'returnMenu'] });
  const [l, t, r, b] = await picOf(g, 'sensitivity'), y = (t + b) / 2, value = () => g.run('range.input.sensitivity'), was = await value();
  await finger(g, 'touchStart', l + .85 * (r - l), y); await finger(g, 'touchEnd'); const high = await value();
  await finger(g, 'touchStart', l + .85 * (r - l), y); for (const part of [.6, .4, .1]) await finger(g, 'touchMove', l + part * (r - l), y); await finger(g, 'touchEnd'); const low = await value();
  check(`${name}: the sensitivity slider takes a tap and a drag along the picture`, r - l > b - t && high > was && low < was && await g.run('range.paused'), { was, high, low });
  await tap(g, 'startTour'); const opened = await g.until("!!range.tour&&range.tour.open&&getComputedStyle(document.getElementById('tour'),'::before').opacity<.05", 30); await sleep(2500); await photo(g, `${name}-tour`);
  check(`${name}: ISLAND TOUR begins`, opened); await stands(g, s, hold, `${name} tour`); await layout(g, s, `${name} tour`, TOUR, ['endTour', 'tourBack', 'tourOn'], { sized: ['endTour', 'tourBack', 'tourOn'], there: ['tourName', 'endTour', 'tourBack', 'tourOn'] });
  await tap(g, 'endTour'); await sleep(800); check(`${name}: END TOUR comes back to the pause screen`, await g.run('!range.tour&&range.paused'));
  await tap(g, 'resume'); await sleep(500); check(`${name}: RESUME flies on`, await g.run('!range.paused&&range.input.running'));
  await tap(g, 'pauseTouch'); await sleep(600); await tap(g, 'returnMenu'); await sleep(900); check(`${name}: the way back to the start screen answers`, await g.run("!range.input.running&&!document.getElementById('intro').classList.contains('hidden')"));
}

// The phone is held sideways all the while, its top edge to the player's left (90) or right (270), and the page is what the system makes of it.
async function held(name) {
  const hold = name === 'upright' ? 90 : 270, begun = name === 'banked' ? wide(hold) : UPRIGHT, g = await open(begun, phoneOf(true));
  const same = () => g.run('!!__frame&&range.touch.frame===__frame'), mark = () => g.run('(window.__frame=range.touch.frame,0)');
  const turned = async (to, what) => { await pose(g, to); await stands(g, to, hold, what); await photo(g, what.replaceAll(' ', '-')); };
  try {
    check(`${name}: the start screen comes`, await g.until(READY, 200)); await sleep(1500); await photo(g, `${name}-start`);
    // With no reading yet, an upright page is drawn with the phone's top to the left.
    await stands(g, begun, begun === UPRIGHT ? 90 : hold, `${name} start`); await layout(g, begun, `${name} start`, INTRO, ['start', 'menuTour', 'credits'], { sized: ['start', 'menuTour'] });
    // CREDITS opens another view: the tap is caught here, and the page stays.
    await g.run("(document.getElementById('credits').addEventListener('click',(e)=>{e.preventDefault();window.__credits=1}),0)"); await tap(g, 'credits'); await sleep(300); check(`${name}: CREDITS answers a tap`, await g.run('window.__credits===1'));
    await tap(g, 'start'); await sleep(800); await tilt(g, hold); await sleep(1500);
    check(`${name}: ENTER flies, and there is a tilt frame`, await g.run('range.input.running&&!range.paused&&!!range.touch.frame'));
    // From here to the pause that is asked for, no picture may find the flight paused.
    await g.run('(()=>{window.__paused=0;const f=()=>{if(range.paused)__paused++;requestAnimationFrame(f)};f();return 0})()'); await g.run(ALOFT); await sleep(1500);
    await stands(g, begun, hold, `${name} flying`); await photo(g, `${name}-flying`); await mark();
    let at = begun;
    if (name === 'banked') {
      // Banked far enough that the system turns the page upright, then on round to the other landscape and back.
      await tilt(g, hold + 70); await turned(UPRIGHT, 'banked upright'); at = UPRIGHT;
      const bank = await g.run("({roll:+range.touch.roll.toFixed(3),hint:document.getElementById('hint').textContent})");
      check('banked: the bank still steers, against the same tilt frame', Math.abs(bank.roll) > .5 && await same(), bank);
      check('banked: the portrait lock is named', bank.hint === 'PORTRAIT LOCK STOPS THE SCREEN TURNING', bank);
      await layout(g, UPRIGHT, 'banked upright, with the note', FLYING, PRESSED, { sized: PRESSED, there: [...PRESSED, 'hint'] });
      await turned(wide(90), 'banked other landscape'); await layout(g, wide(90), 'banked other landscape', FLYING, PRESSED, { sized: PRESSED }); await turned(UPRIGHT, 'banked upright again');
      await tilt(g, hold); await sleep(600); check('banked: held level again, it flies level', Math.abs(await g.run('range.touch.roll')) < .05 && await same()); await g.run(ALOFT);
      await controls(g, at, name, hold); await mark();
      await turned(wide(hold), 'banked back'); at = wide(hold);
    } else {
      await controls(g, at, name, hold); await mark();
      // The page turns under the flight and back.
      for (const [to, what] of [[wide(hold), 'turned wide'], [wide((hold + 180) % 360), 'turned other'], [UPRIGHT, 'turned back']]) { await turned(to, `${name} ${what}`); await layout(g, to, `${name} ${what}`, FLYING, PRESSED, { sized: PRESSED }); at = to; }
    }
    const paused = await g.run('__paused'); check(`${name}: the flight never paused and the tilt was never recentred by the page`, paused === 0 && await same(), { paused });
    // Paused on a turned picture, then the start screen it leads back to.
    if (at !== UPRIGHT) await turned(UPRIGHT, `${name} before the pause`);
    await stopped(g, UPRIGHT, name, hold); await photo(g, `${name}-menu`); await stands(g, UPRIGHT, hold, `${name} menu`); await layout(g, UPRIGHT, `${name} menu`, INTRO, ['start', 'menuTour', 'credits'], { sized: ['start', 'menuTour'] });
    // Nothing is flying: a phone turned end for end is answered at once.
    await tilt(g, hold + 180); await sleep(400); await stands(g, UPRIGHT, (hold + 180) % 360, `${name} menu, the phone turned end for end`);
    check(`${name}: no error and no missing file`, !g.missing.length && !errorsOf(g).length, { missing: g.missing, errors: errorsOf(g) });
  } finally { await g.close(); }
}

// A player who refused the tilt question has no reading at all: the flight must still keep its hold when the page turns.
async function unread() {
  const g = await open(wide(270), phoneOf(true, false, 'denied'));
  try {
    await g.until(READY, 200); await sleep(1500); await tap(g, 'start'); await sleep(1000); await g.run(ALOFT); await sleep(1000); await stands(g, wide(270), 270, 'no tilt, flying');
    await pose(g, UPRIGHT); await stands(g, UPRIGHT, 270, 'no tilt, the page turned upright in flight'); await photo(g, 'unread-upright'); check('no tilt: the flight goes on', await g.run('range.input.running&&!range.paused'));
    // Only turning the phone puts a page on the other landscape, and with no reading nothing else would right the picture.
    await pose(g, wide(90)); await stands(g, wide(90), 90, 'no tilt, the other landscape in flight'); await photo(g, 'unread-other'); await pose(g, wide(270)); await stands(g, wide(270), 270, 'no tilt, back again in flight'); await pose(g, UPRIGHT);
    await tap(g, 'pauseTouch'); await sleep(800); await stands(g, UPRIGHT, 270, 'no tilt, then paused'); await photo(g, 'unread-paused');
    await pose(g, wide(90)); await stands(g, wide(90), 90, 'no tilt, paused and the page turned'); check('no tilt: no error', !errorsOf(g).length, errorsOf(g));
  } finally { await g.close(); }
}

// Opened upright and turned, then turned over and back in flight, on a phone whose word of the new size never comes.
async function late() {
  const s = SCREENS.home, up = { width: s.height, height: s.width, angle: 0, insets: { top: 59, left: 0, right: 0, bottom: 34 } }, over = { ...s, angle: 90 }, g = await open(up, phoneOf(true, true));
  try {
    await g.until(READY, 200); await pose(g, over); let f = await g.run(FILLS); await photo(g, 'late-turned'); check('late: turned on the start screen, the picture fills it', filled(f, s.width, s.height), f);
    await tap(g, 'start'); await sleep(1500); await pose(g, up); await photo(g, 'late-upright'); await stands(g, up, 90, 'late: turned upright in flight'); check('late: turned upright in flight, it flies on', await g.run('range.input.running&&!range.paused'));
    await pose(g, over); f = await g.run(FILLS); await photo(g, 'late-back'); check('late: turned back, the picture fills it again', filled(f, s.width, s.height), f); check('late: no error', !errorsOf(g).length, errorsOf(g));
  } finally { await g.close(); }
}

// Read by the browser itself, under the page's own policy.
async function manifest() {
  for (const at of ['/', '/mobile.html']) {
    const g = await openGame({ phone: true, live: true, site, at, wait: false }); try {
      const m = await g.send('Page.getAppManifest'), d = m.data ? JSON.parse(m.data) : {}, icons = [];
      for (const i of d.icons || []) icons.push(await g.run(`(async()=>{const i=new Image();i.src=${JSON.stringify(i.src)};await i.decode();return i.naturalWidth+'x'+i.naturalHeight===${JSON.stringify(i.sizes)}})()`).catch(() => false));
      const cannot = (await g.send('Page.getInstallabilityErrors')).installabilityErrors.map((e) => e.errorId);
      check(`${at}: the browser reads the manifest, finds each icon at its size and would install it`, !m.errors.length && d.start_url === '/' && d.display === 'fullscreen' && icons.length > 1 && icons.every(Boolean) && !cannot.length, { url: m.url, errors: m.errors, icons, cannot });
    } finally { await g.close(); }
  }
}

const PARTS = { ...Object.fromEntries(Object.keys(SCREENS).map((n) => [n, () => screen(n)])), late, manifest, upright: () => held('upright'), 'upright-other': () => held('upright-other'), banked: async () => { await held('banked'); await unread(); } };
for (const n of only || Object.keys(PARTS)) { try { await PARTS[n](); } catch (error) { check(n, false, String(error.stack || error).slice(0, 700)); } }
console.log(failed ? 'FAIL' : 'PASS', 'phone screen,', failed, 'failed'); process.exit(failed ? 1 : 0);
