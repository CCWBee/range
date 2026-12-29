// The first visit to the built release over an ordinary line, from the first moment to the first seconds of flight: what the loading screen shows
// and for how long the gauge stands still, a file that is missing, a line that goes dead, the window turned and resized, and a reload.
//   node tools/release.mjs && node tools/qa_loading.mjs --out DIR [--parts desktop,phone,turned,missing,dead] [--angle d3d11|swiftshader]
// Browser job. Pictures of each stage go in DIR; how it looks is judged from them.
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { openGame } from './game_page.mjs';

const flag = (n, d = null) => { const i = process.argv.indexOf(n); return i < 0 ? d : process.argv[i + 1]; }, out = path.resolve(flag('--out', 'out/loading')), parts = flag('--parts', 'desktop,phone,turned,missing,dead').split(','), angle = flag('--angle', 'd3d11'), report = {}, sleep = (ms) => new Promise((r) => setTimeout(r, ms)); mkdirSync(out, { recursive: true });
setTimeout(() => { console.log('FAIL no end after 25 minutes'); process.exit(1); }, 1500000).unref(); let failed = 0; const check = (name, ok, data = '') => { if (!ok) failed++; console.log(ok ? 'PASS' : 'FAIL', name, JSON.stringify(data).slice(0, 1200)); };
const line = (megabits, wait) => ({ offline: false, latency: wait, downloadThroughput: megabits * 125000, uploadThroughput: megabits * 40000 }), HOME = line(30, 40), AWAY = line(12, 70);
// Written down in the page itself, ten times a second: the gauge, what the page says, and whether the failure box or ENTER is there.
const WATCH = `(()=>{const w=window.__load=[];let was='';const id=setInterval(()=>{const b=document.getElementById('loading');if(!b)return;const e=document.getElementById('error'),s=[+b.getAttribute('aria-valuenow'),document.getElementById('loadingStage')?.textContent||'',e&&!e.classList.contains('hidden')?1:0,document.body.classList.contains('ready')?1:0],k=s.join('|');if(k!==was){was=k;w.push([Math.round(performance.now()),...s])}if(s[3])clearInterval(id)},100)})()`;
const open = (net, { then = null, ...more } = {}) => openGame({ angle, live: true, site: flag('--site', 'dist/site'), wait: false, before: more.phone ? `${WATCH};${PHONE}` : WATCH, first: async ({ send }) => { await send('Network.enable'); await send('Network.emulateNetworkConditions', net); await then?.(send); }, ...more });
const photo = async (g, name) => { const { data } = await g.send('Page.captureScreenshot', { format: 'png' }); writeFileSync(path.join(out, `${name}.png`), Buffer.from(data, 'base64')); };
// The tilt sensor of the machine that runs this is kept from the page, and every picture drawn while the page is upright and its own
// words lie along it, not across, is counted.
const PHONE = `(()=>{addEventListener('deviceorientation',(e)=>{if(e.isTrusted)e.stopImmediatePropagation()},true);window.__along=0;const f=()=>{if(document.getElementById('intro')&&innerHeight>innerWidth&&getComputedStyle(document.body).transform==='none')__along++;if(!document.body?.classList.contains('ready'))requestAnimationFrame(f)};requestAnimationFrame(f)})()`;
// How the body is turned within the page, its size, and whether the title and the gauge stand on the page whole.
const STANDS = "(()=>{const t=getComputedStyle(document.body).transform,m=t==='none'?new DOMMatrix():new DOMMatrix(t),on=(q)=>{const e=document.querySelector(q),b=e.getBoundingClientRect();return!!b.width&&b.left>=0&&b.top>=0&&b.right<=innerWidth&&b.bottom<=innerHeight};return{turn:Math.round(Math.atan2(m.b,m.a)*180/Math.PI+360)%360,page:[innerWidth,innerHeight],picture:[document.body.offsetWidth,document.body.offsetHeight],title:on('#intro h1'),start:on('#start')}})()";
const READY = "document.body.classList.contains('ready')&&!!window.range", errorsOf = (g) => g.logs.filter((l) => /^(error|assert)/.test(l));
const sums = (seen) => { const at = (v) => seen.find((s) => s[1] >= v)?.[0] ?? null; let still = 0, where = 0; seen.forEach((s, i) => { const gap = i ? s[0] - seen[i - 1][0] : s[0]; if (gap > still) { still = gap; where = i ? seen[i - 1][1] : 0; } }); return { shown: seen[0]?.[0], quarter: at(25), half: at(50), threeQuarters: at(75), ready: seen.find((s) => s[4])?.[0] ?? null, longestStill: still, stillAt: where, steps: seen.length, said: [...new Set(seen.map((s) => s[2]))] }; };

async function visit(name, net, how) {
  const g = await open(net, how), touch = !!how.phone;
  try {
    for (const [i, ms] of [300, 1500, 4000, 6000, 8000].entries()) { await sleep(ms); if (await g.run(READY).catch(() => false)) break; await photo(g, `${name}-${i}`); }
    const ready = await g.until(READY, 300), seen = await g.run('__load'), s = report[name] = { ...sums(seen), gpu: await g.run("(()=>{const c=range.renderer.getContext(),e=c.getExtension('WEBGL_debug_renderer_info');return e?c.getParameter(e.UNMASKED_RENDERER_WEBGL):''})()"), megabytes: +(Object.values(g.bytes).reduce((a, b) => a + b, 0) / 1048576).toFixed(1), seen };
    const { seen: _, ...said } = s; await sleep(1200); await photo(g, `${name}-ready`); check(`${name}: it gets to ENTER with nothing missing`, ready && !g.missing.length && !errorsOf(g).length, { ...said, missing: g.missing, errors: errorsOf(g) });
    check(`${name}: the gauge does not stand still for more than eight seconds`, s.longestStill <= 8000, { longestStill: s.longestStill, at: s.stillAt });
    // ENTER, by hand, and then the stick: how long until the aircraft answers, and the longest wait between pictures in the first seconds.
    const box = await g.run("(()=>{const b=document.getElementById('start').getBoundingClientRect();return[b.left+b.width/2,b.top+b.height/2]})()"); await g.run("(()=>{const w=window.__enter={gaps:[],click:0,flying:0};let last=performance.now();addEventListener('pointerup',()=>{w.click||=performance.now()},true);const f=(t)=>{const n=performance.now();if(w.click){w.gaps.push(Math.round(n-last));if(!w.flying&&range.input.running)w.flying=n}last=n;requestAnimationFrame(f)};requestAnimationFrame(f)})()");
    if (touch) { await g.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: box[0], y: box[1] }] }); await g.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); } else for (const type of ['mousePressed', 'mouseReleased']) await g.send('Input.dispatchMouseEvent', { type, x: box[0], y: box[1], button: 'left', clickCount: 1 });
    await sleep(6000); const e = await g.run('({after:Math.round(__enter.flying-__enter.click),longest:Math.max(...__enter.gaps),pictures:__enter.gaps.length,running:range.input.running,paused:range.paused})'); report[`${name} enter`] = e; await photo(g, `${name}-flying`); check(`${name}: ENTER starts the flight`, e.running && !e.paused && e.after < 1500, e);
    // The window changed in flight: the picture fills it again.
    const [w, h] = touch ? [780, 360] : [1120, 700]; await g.send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: g.size.dsf, mobile: touch, ...(touch ? { screenOrientation: { type: 'landscapePrimary', angle: 90 } } : {}) }); await sleep(2500);
    const fit = await g.run("(()=>{const c=range.renderer.domElement,b=c.getBoundingClientRect();return{css:[Math.round(b.width),Math.round(b.height)],window:[innerWidth,innerHeight],shape:+(c.width/c.height-innerWidth/innerHeight).toFixed(3),eye:+(range.camera.aspect-innerWidth/innerHeight).toFixed(3)}})()"); await photo(g, `${name}-resized`); check(`${name}: a resized window is filled`, fit.css[0] === w && fit.css[1] === h && Math.abs(fit.shape) < .02 && Math.abs(fit.eye) < .02, fit);
    // And again from the top, with what the browser kept.
    await g.run('range.input.allowLeave?.(),true'); await g.send('Page.reload'); await sleep(1500); const back = await g.until(READY, 200), again = await g.run('__load'); report[`${name} again`] = sums(again); check(`${name}: a reload comes back`, back, report[`${name} again`]);
  } finally { await g.close(); }
}

// Held upright while it loads: the picture is drawn sideways from the first it shows, which asks for the phone to be turned. Turned, it
// stands as the page does and goes on to ENTER, and on an upright page again it is still there.
async function turned() {
  const page = (send, width, height, a) => send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 2, mobile: true, screenOrientation: { type: a ? 'landscapePrimary' : 'portraitPrimary', angle: a } });
  const g = await open(AWAY, { phone: true, size: { width: 390, height: 844, dsf: 2 }, then: (send) => page(send, 390, 844, 0) });
  const sideways = (s) => s.turn === 90 && s.picture.join() === '844,390' && s.title, level = (s) => s.turn === 0 && s.picture.join() === '844,390' && s.title;
  try {
    await sleep(400); await photo(g, 'upright-first'); await sleep(2100); await photo(g, 'upright-loading'); const early = await g.run(STANDS), along = await g.run('__along');
    check('upright it loads drawn sideways, from the first picture', sideways(early) && along === 0, { ...early, along });
    await page(g.send, 844, 390, 90); await sleep(1200); await photo(g, 'turned-loading'); const held = await g.run(STANDS); check('turned, it stands as the page does', level(held), held);
    const ready = await g.until(READY, 300); await sleep(1200); await photo(g, 'turned-ready'); const there = await g.run(STANDS); check('and goes on to ENTER', ready && level(there) && there.start, { ready, ...there });
    await page(g.send, 390, 844, 0); await sleep(1500); await photo(g, 'upright-ready'); const back = await g.run(STANDS); check('upright again, ENTER is there, drawn sideways', sideways(back) && back.start, back);
    check('turned: no error and no missing file', !errorsOf(g).length && !g.missing.length, { errors: errorsOf(g), missing: g.missing });
  } finally { await g.close(); }
}

// One file of each kind the start needs is not there: the page says so soon, and the button brings it back once the file is.
async function missing() {
  for (const absent of flag('--absent', 'smoke.,place,plants,/mig').split(',')) {
    const g = await open(HOME, { absent }); try { const said = await g.until("!document.getElementById('error').classList.contains('hidden')", 90), ready = await g.run(READY), seen = await g.run('__load'), text = await g.run("document.getElementById('error').innerText"); await sleep(400); await photo(g, `missing-${absent.replace(/\W/g, '')}`); check(`without ${absent} the page says so, or flies without it`, g.missing.length > 0 && (said || ready || await g.until(READY, 120)), { missing: g.missing.slice(0, 2), said, at: seen.find((s) => s[3])?.[0], text: text.slice(0, 200) }); } finally { await g.close(); }
  }
}

// The line goes dead part of the way, comes back, and RELOAD is pressed.
async function dead() {
  const g = await open(HOME, {});
  try {
    await g.until("+document.getElementById('loading').getAttribute('aria-valuenow')>=8", 60); await g.send('Network.emulateNetworkConditions', { ...HOME, offline: true }); const said = await g.until("!document.getElementById('error').classList.contains('hidden')", 60); await sleep(400); await photo(g, 'dead-offline'); check('a line that is cut is said', said, await g.run('__load.at(-1)'));
    await g.send('Network.emulateNetworkConditions', HOME); if (said) { const b = await g.run("(()=>{const b=document.getElementById('reloadPage').getBoundingClientRect();return[b.left+b.width/2,b.top+b.height/2]})()"); for (const type of ['mousePressed', 'mouseReleased']) await g.send('Input.dispatchMouseEvent', { type, x: b[0], y: b[1], button: 'left', clickCount: 1 }); } else await g.send('Page.reload');
    await sleep(1500); check('and RELOAD brings the game', await g.until(READY, 240), await g.run('__load.at(-1)'));
    // Not cut but silent: nothing arrives and nothing fails.
    await g.send('Network.setCacheDisabled', { cacheDisabled: true }); await g.run('range.input.allowLeave?.(),true'); await g.send('Page.reload'); await g.until("+document.getElementById('loading').getAttribute('aria-valuenow')>=8", 60); await g.send('Network.emulateNetworkConditions', { ...HOME, downloadThroughput: 20 }); await sleep(45000); await photo(g, 'dead-silent'); const now = await g.run("({gauge:document.getElementById('loading').getAttribute('aria-valuenow'),says:document.getElementById('loadingStage').textContent,box:document.getElementById('error').classList.contains('hidden')?'':document.getElementById('error').innerText})"); report.silent = now; check('a line that goes silent is said within 45 seconds', !!now.box || !/^Loading$/.test(now.says), now);
    const offered = await g.until("!document.getElementById('error').classList.contains('hidden')", 30), text = await g.run("document.getElementById('error').innerText"); await sleep(400); await photo(g, 'dead-stopped'); check('and after a minute it offers RELOAD', offered && /RELOAD/.test(text), text.slice(0, 160));
    await g.send('Network.emulateNetworkConditions', HOME); const on = await g.until(READY, 200), left = await g.run("({box:document.getElementById('error').classList.contains('hidden'),part:document.getElementById('loadingPart').textContent})"); await sleep(1200); await photo(g, 'dead-back'); check('and when the line comes back it goes on by itself, and takes the offer away', on && left.box, { on, ...left });
  } finally { await g.close(); }
}

const all = { desktop: () => visit('desktop', HOME, { size: { width: 1440, height: 810 } }), phone: () => visit('phone', AWAY, { phone: true }), turned, missing, dead };
for (const p of parts) { try { await all[p](); } catch (error) { check(p, false, String(error.stack || error).slice(0, 700)); } }
writeFileSync(path.join(out, 'report.json'), JSON.stringify(report, null, 1)); console.log(failed ? 'FAIL' : 'PASS', 'loading,', failed, 'failed'); process.exit(failed ? 1 : 0);
