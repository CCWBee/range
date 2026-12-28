// The built release on an iPhone's screen, as near as a desktop browser can come: opened from the Home Screen, where the page has the whole
// screen with a notch and a home indicator over it, and in the browser with bars on two sides. What is asked for at ENTER and in what order,
// that nothing pressed or read stands under the notch, the indicator or another control, and that the picture fills the screen after a turn
// whose new size comes late.
//   node tools/release.mjs && node tools/qa_phone_screen.mjs --out DIR [--site dist/site] [--only home,tall,bars,low,small,late,manifest]
//   ... --break late|manifest      (a copy that trusts the word of a new size, or whose policy forgets the manifest: the part must fail)
// Browser job. The pictures go in DIR and still have to be looked at. What it cannot show is in MAINTENANCE.md, "On an iPhone".
import { cpSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { openGame } from './game_page.mjs';

const flag = (n, d = null) => { const i = process.argv.indexOf(n); return i < 0 ? d : process.argv[i + 1]; }, out = path.resolve(flag('--out', 'out/phone-screen')), broken = flag('--break'), only = (broken || flag('--only'))?.split(','), sleep = (ms) => new Promise((r) => setTimeout(r, ms)); mkdirSync(out, { recursive: true });
let failed = 0; const check = (name, ok, data = '') => { if (!ok) failed++; console.log(ok ? 'PASS' : 'FAIL', name, JSON.stringify(data).slice(0, 900)); };
setTimeout(() => { console.log('FAIL no end after 12 minutes'); process.exit(1); }, 720000).unref();
let site = path.resolve(flag('--site', 'dist/site'));
if (broken) {
  const copy = path.join(mkdtempSync(path.join(tmpdir(), 'spoiled-')), 'site'), from = site; cpSync(from, copy, { recursive: true }); site = copy;
  const names = broken === 'late' ? readdirSync(path.join(copy, 'game/src')).filter((n) => /^main\./.test(n)).map((n) => `game/src/${n}`) : ['index.html', 'mobile.html'];
  for (const n of names) { const was = readFileSync(path.join(copy, n), 'utf8'), now = broken === 'late' ? was.replace(/^ {2}if \(fitted !== .*$/m, '') : was.replace(" manifest-src 'self';", ''); if (now === was) throw new Error(`nothing to spoil in ${n}`); writeFileSync(path.join(copy, n), now); }
}

// Sizes in the page's own pixels, landscape. The insets are the phone's: the same on both sides, whichever way it is turned.
const SCREENS = {
  home: { width: 852, height: 393, home: true, insets: { top: 0, left: 59, right: 59, bottom: 21 } },
  tall: { width: 932, height: 430, home: true, insets: { top: 0, left: 59, right: 59, bottom: 21 } },
  small: { width: 667, height: 375, home: true, insets: { top: 0, left: 0, right: 0, bottom: 0 } },
  bars: { width: 734, height: 286, home: false, insets: { top: 0, left: 59, right: 0, bottom: 21 } },
  low: { width: 700, height: 256, home: false, insets: { top: 0, left: 59, right: 0, bottom: 21 } },
};
// An iPhone has the tilt question, and no full screen for a page. Each call is written down in turn. `late` swallows the word of a new size.
const phoneOf = (home, late) => `(()=>{const w=window.__asked=[];Object.defineProperty(navigator,'standalone',{value:${home}});
  DeviceOrientationEvent.requestPermission=()=>{w.push(['tilt',navigator.userActivation.isActive]);return Promise.resolve('granted')};
  Element.prototype.requestFullscreen=function(){w.push(['fullscreen',navigator.userActivation.isActive]);return Promise.reject(new TypeError('not here'))};
  ${late ? "addEventListener('resize',(e)=>e.stopImmediatePropagation(),true);" : ''}})()`;
const READY = "document.body.classList.contains('ready')&&!!window.range";
const PRESSED = ['quadrant', 'seekerButton', 'bombButton', 'gunButton', 'soundTouch', 'recentre', 'pauseTouch'], READ = ['brand', 'telemetry', 'hint'];
const boxes = (names) => `(()=>{const o={};for(const n of ${JSON.stringify(names)}){const e=document.getElementById(n),b=e.getBoundingClientRect();if(b.width&&getComputedStyle(e).visibility!=='hidden'&&!(n==='hint'&&!e.textContent.trim()))o[n]=[b.left,b.top,b.right,b.bottom].map(Math.round)}return o})()`;
// The three words at the top line up with the caps by their letters, and the box that takes the tap is wider: the word has to be clear, and 44 px of the box.
const WORDS = `(()=>{const o={};for(const n of ['soundTouch','recentre','pauseTouch']){const e=document.getElementById(n),r=document.createRange();r.selectNodeContents(e);const w=r.getBoundingClientRect(),b=e.getBoundingClientRect();o[n]={word:[w.left,w.top,w.right,w.bottom].map(Math.round),box:[b.left,b.top,b.right,b.bottom].map(Math.round)}}return o})()`;
const FILLS = "(()=>{const c=range.renderer.domElement,b=c.getBoundingClientRect();return{css:[b.left,b.top,b.width,b.height].map(Math.round),window:[innerWidth,innerHeight],shape:+(c.width/c.height-innerWidth/innerHeight).toFixed(3),eye:+(range.camera.aspect-innerWidth/innerHeight).toFixed(3),scrolled:[scrollX,scrollY]}})()";
const filled = (f, w, h) => f.css[0] === 0 && f.css[1] === 0 && f.css[2] === w && f.css[3] === h && Math.abs(f.shape) < .02 && Math.abs(f.eye) < .001 && !f.scrolled[0] && !f.scrolled[1];
const shape = (g, width, height) => g.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 2, mobile: true, screenOrientation: width > height ? { type: 'landscapePrimary', angle: 90 } : { type: 'portraitPrimary', angle: 0 } });
const photo = async (g, name) => writeFileSync(path.join(out, `${name}.png`), Buffer.from((await g.send('Page.captureScreenshot', { format: 'png' })).data, 'base64'));
const tap = async (g, id) => { const [x, y] = await g.run(`(()=>{const b=document.getElementById('${id}').getBoundingClientRect();return[b.left+b.width/2,b.top+b.height/2]})()`); await g.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] }); await sleep(60); await g.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); };
const errorsOf = (g) => g.logs.filter((l) => /^(error|assert)/.test(l));
const clear = (all, s, words = {}) => {
  const wrong = [], edge = { left: s.insets.left, right: s.width - s.insets.right, top: s.insets.top, bottom: s.height - s.insets.bottom }, list = Object.entries(all);
  for (const [n, { box }] of Object.entries(words)) if (Math.min(box[2], edge.right) - Math.max(box[0], edge.left) < 44) wrong.push(`${n} leaves less than 44 px`);
  for (const [n, [l, t, r, b]] of list.map(([n, box]) => [n, words[n]?.word || box])) if (l < edge.left || r > edge.right || t < edge.top || b > edge.bottom) wrong.push(`${n} under an edge`);
  list.forEach(([n, a], i) => list.slice(i + 1).forEach(([m, b]) => { if (Math.min(a[2], b[2]) - Math.max(a[0], b[0]) > 1 && Math.min(a[3], b[3]) - Math.max(a[1], b[1]) > 1) wrong.push(`${n} over ${m}`); })); return wrong;
};

async function screen(name) {
  const s = SCREENS[name], g = await openGame({ phone: true, live: true, site, wait: false, size: { width: s.width, height: s.height, dsf: 2 }, before: phoneOf(s.home), first: ({ send }) => send('Emulation.setSafeAreaInsetsOverride', { insets: s.insets }) });
  try {
    const ready = await g.until(READY, 200); await sleep(1500); await photo(g, `${name}-enter`); const start = await g.run(boxes(['start', 'introTouch', 'credits'])); check(`${name}: the start screen is clear of the edges`, ready && start.start && !clear(start, s).length, { start, wrong: clear(start, s) });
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

// Opened upright and turned, then turned over and back in flight, on a phone whose word of the new size never comes.
async function late() {
  const s = SCREENS.home, g = await openGame({ phone: true, live: true, site, wait: false, size: { width: s.height, height: s.width, dsf: 2 }, before: phoneOf(true, true) });
  try {
    await g.until(READY, 200); await shape(g, s.width, s.height); await sleep(1500); let f = await g.run(FILLS); await photo(g, 'late-turned'); check('late: turned on the start screen, the picture fills it', filled(f, s.width, s.height), f);
    await tap(g, 'start'); await sleep(1500); await shape(g, s.height, s.width); await sleep(1200); const held = await g.run("({paused:range.paused,asks:getComputedStyle(document.getElementById('rotate')).display!=='none'})"); await photo(g, 'late-upright'); check('late: turned upright in flight, it pauses and asks to be turned', held.paused && held.asks, held);
    await shape(g, s.width, s.height); await sleep(1500); f = await g.run(FILLS); await photo(g, 'late-back'); check('late: turned back, the picture fills it again', filled(f, s.width, s.height), f); check('late: no error', !errorsOf(g).length, errorsOf(g));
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

for (const n of only || [...Object.keys(SCREENS), 'late', 'manifest']) { try { await (n === 'late' ? late() : n === 'manifest' ? manifest() : screen(n)); } catch (error) { check(n, false, String(error.stack || error).slice(0, 700)); } }
console.log(failed ? 'FAIL' : 'PASS', 'phone screen,', failed, 'failed'); process.exit(failed ? 1 : 0);
