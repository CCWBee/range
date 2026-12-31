// The sortie of tools/qa_sortie.mjs flown on the rebuilt game's page with every drawn frame kept, for one version or for an old and a
// new one by turns. The sums are in tools/frame_log.mjs.
//   node tools/play_frames.mjs --out DIR [--tier desktop|phone] [--over DIR] [--pairs 2] [--size 1] [--starts cold,warm] [--parts take-off,mig,...]
//                              [--card "NAME"] [--why] [--stall 800]
//   node tools/play_frames.mjs --sum DIR          the tables again from the files of a run, with no browser
// Browser job. `--over` is a folder in the tree holding an earlier version's files: that is `old`, the tree as it stands is `new`, and they
// take turns in the opposite order every second pair. A `cold` start is a new browser profile; a `warm` one is the same page opened again in
// it. Each run writes DIR/frames-<version>-<pair>-<start>.json.gz as it ends; the tables are printed and written to DIR/tables.txt.
// `--why` also notes long tasks, slow calls to the graphics card, files arriving and sounds starting, lists them beside the longest gaps and
// stamps every line NOT A TIMING. `--stall` puts a stop of that many ms into the first take-off through the page's own script, fails
// unless it comes out in take-off (the gap that holds it, less the wait from the draw before to the moment it began, is its length
// within 20 ms, and it is counted among take-off's stops) and stamps every line with it. With `--card` it stops with exit 3 on any
// other graphics card. With `--size` the drawing scale is held there, also in a version that would step it by its frame times, and the
// run fails if any frame is drawn at another. `--out` must not already hold frames.
// Fails where the pilot fails a check of the sortie, on a console error and on a missing file; the frames up to there are kept.
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { gunzipSync, gzipSync } from 'node:zlib';
import { FLAG, PHASES, holds, middle, stallFound, stamp, tables } from './frame_log.mjs';

const args = process.argv.slice(2), arg = (n, d = null) => { const i = args.indexOf(n); return i < 0 ? d : args[i + 1]; }, has = (n) => args.includes(n), sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const wrong = (why) => { console.log(`FAIL ${why}`); process.exit(2); };

// Each level's runs have their own tables.
function report(runs, dir) {
  const lines = ['desktop', 'phone'].flatMap((tier) => { const set = runs.filter((r) => r.tier === tier); return set.length ? [...tables(set), ''] : []; });
  writeFileSync(path.join(dir, 'tables.txt'), lines.join('\n')); console.log(lines.join('\n'));
}
const framesIn = (dir) => readdirSync(dir).filter((f) => /^frames-.*\.json\.gz$/.test(f)).sort();
if (has('--sum')) {
  const dir = path.resolve(arg('--sum')), files = framesIn(dir);
  if (!files.length) wrong(`no frames in ${dir}`);
  report(files.map((f) => JSON.parse(gunzipSync(readFileSync(path.join(dir, f))))), dir); process.exit(0);
}

// The sortie's own parts in the order they are flown, each with the stage its frames belong to. `town` is this tool's own leg.
const PARTS = { 'take-off': 'take-off', vehicle: 'bomb', 'strafe-ship': 'gun', 'strafe-vehicle': 'gun', 'strafe-hind': 'gun', ship: 'bomb', miss: 'bomb', mig: 'missile', 'hurt-bear': 'missile', bear: 'missile', hind: 'missile', town: 'town', crash: 'crash', again: 'second take-off', pause: 'other', context: 'other', landing: 'landing' };
const phone = arg('--tier') === 'phone', tier = phone ? 'phone' : 'desktop', over = arg('--over'), pairs = +arg('--pairs', 2), size = arg('--size'), starts = arg('--starts', 'cold,warm').split(','), why = has('--why'), stall = +arg('--stall', 0), card = arg('--card');
const asked = arg('--parts', 'take-off,vehicle,strafe-ship,mig,town,crash,again,landing').split(','), wanted = new Set(['take-off', ...asked, ...(asked.includes('landing') ? ['crash', 'again'] : [])]);
for (const name of wanted) if (!PARTS[name]) wrong(`no such part: ${name}`);
if (!starts.length || starts.some((s) => s !== 'cold' && s !== 'warm')) wrong('--starts takes cold, warm or both');
if (size !== null && !(+size > 0)) wrong('--size takes a drawing scale');
if (!arg('--out')) wrong('--out DIR is wanted');
const out = path.resolve(arg('--out')); mkdirSync(out, { recursive: true });
if (framesIn(out).length) wrong(`${out} already holds the frames of another run, which would be summed with these`);

// In the page, before ENTER. One entry for each drawn frame goes into arrays that are already there; nothing is said to the browser
// for a frame, and the arrays are read out once, at the end.
function recorder(cfg) {
  const r = window.range, flight = r.flight, engagement = r.engagement, effects = r.effects, view = r.view, input = r.input, renderer = r.renderer, { room, flag, stage } = cfg;
  const R = window.__rec = { n: 0, dropped: 0, enter: 0, phase: stage.start, answered: -1, held: 0, stalled: -1, lead: 0, rays: !!r.rays, events: [],
    t: new Float64Array(room), gap: new Float64Array(room), scale: new Float32Array(room), phases: new Uint8Array(room), flags: new Uint8Array(room), every: new Uint8Array(room),
    uses: new Float64Array(6).fill(-1), booms: new Float64Array(512), boomCount: 0, again: 0 };
  // The running figures: 0 the draw before, 1 the height at the start, 2 to 4 the way flown a quarter of a second ago, 5 when that was, 6 the rate of turn.
  const K = new Float64Array(7); K[5] = -1;
  let rounds = flight.rounds, bombs = flight.bombs, missiles = engagement.remaining, boom = null;
  document.getElementById('start').addEventListener('click', () => { R.enter ||= performance.now(); }, { capture: true });
  // A gap that spans a pause, a hidden page, a lost context or a picture left standing is not a stop: the draw after it is left out.
  const watch = () => { if (R.enter) R.held |= r.contextLost ? flag.lost : document.hidden ? flag.hidden : r.paused ? flag.paused : 0; requestAnimationFrame(watch); };
  requestAnimationFrame(watch);
  document.addEventListener('visibilitychange', () => { R.held |= flag.hidden; });
  if (view.still) { const still = view.still; view.still = function (seen) { const stands = still.call(this, seen); if (stands && R.enter) R.held |= flag.paused; return stands; }; }

  function record() {
    const now = performance.now(); R.enter ||= now;
    const i = R.n; if (i >= room) { R.dropped++; return; }
    const t = now - R.enter, v = flight.velocity, speed = Math.sqrt(v.x * v.x + v.y * v.y + v.z * v.z), time = engagement.elapsed, look = input.look, viewed = !!r.followingMunition;
    R.t[i] = t; R.gap[i] = now - (K[0] || R.enter); K[0] = now;
    if (speed < 20) { K[5] = -1; K[6] = 0; } else if (K[5] < 0 || time < K[5] || time - K[5] >= .25) {
      K[6] = K[5] >= 0 && time > K[5] ? Math.acos(Math.max(-1, Math.min(1, (v.x * K[2] + v.y * K[3] + v.z * K[4]) / speed))) / (time - K[5]) : 0;
      K[2] = v.x / speed; K[3] = v.y / speed; K[4] = v.z / speed; K[5] = time;
    }
    let bits = R.held; R.held = 0;
    if (r.paused) bits |= flag.paused; if (document.hidden) bits |= flag.hidden; if (r.contextLost) bits |= flag.lost;
    if (viewed) bits |= flag.view; if (look.x * look.x + look.y * look.y > .01) bits |= flag.back; if (flight.onGround) bits |= flag.ground;
    if (K[6] > 8 * Math.PI / 180) bits |= flag.turn; if (r.rays && r.rays.on) bits |= flag.rays;
    // How many of the screen's refreshes the version means to leave between draws, by its own count of them where it paces.
    const meant = r.pace ? Math.max(1, Math.round(r.pace.every * r.pace.refresh * 1000 / cfg.refresh)) : 1;
    R.flags[i] = bits; R.scale[i] = renderer.getPixelRatio(); R.every[i] = meant; R.phases[i] = R.phase; R.n = i + 1;
    // First uses, seen in the frame they happen.
    if (R.uses[1] < 0 && flight.rounds < rounds) R.uses[1] = t; rounds = flight.rounds;
    if (R.uses[2] < 0 && flight.bombs < bombs) R.uses[2] = t; bombs = flight.bombs;
    if (R.uses[3] < 0 && engagement.remaining < missiles) R.uses[3] = t; missiles = engagement.remaining;
    if (R.uses[4] < 0 && viewed) R.uses[4] = t;
    const newest = effects.blasts[effects.blasts.length - 1];
    if (newest && newest !== boom && newest.age < .25) { boom = newest; if (R.boomCount < R.booms.length) R.booms[R.boomCount++] = t; }
    // The stages that no one has to call: the start ends with the first frame the controls answer, the second take-off begins when the
    // new sortie has them, and each take-off ends with its climb, at the same height.
    const up = () => !flight.onGround && flight.position.y > K[1] + 45;
    if (R.again && !flight.crashed && flight.onGround && input.locked && !r.paused) { R.again = 0; R.phase = stage.second; K[1] = flight.position.y; }
    else if (R.phase === stage.start) { if (input.locked && !r.paused) { R.answered = t; R.phase = stage.takeOff; K[1] = flight.position.y; } }
    else if (R.phase === stage.takeOff) { if (R.uses[0] < 0 && flight.throttle > .05) R.uses[0] = t; if (up()) R.phase = stage.climb; }
    else if (R.phase === stage.second) { if (R.uses[5] < 0 && flight.throttle > .05) R.uses[5] = t; if (up()) R.phase = stage.secondClimb; }
  }
  const draw = view.draw; view.draw = function (seen) { const done = draw.call(this, seen); if (input.running) record(); return done; };

  // The stop of known length, put in ahead of one drawn frame of the take-off roll.
  window.__stallNow = () => {
    if (!cfg.stall || R.stalled >= 0 || R.phase !== stage.takeOff || flight.velocity.length() < 30) return;
    const from = performance.now(), until = from + cfg.stall; R.stalled = R.n; R.lead = from - (K[0] || from); while (performance.now() < until);
  };
  if (cfg.why) {
    new PerformanceObserver((list) => { for (const e of list.getEntries()) R.events.push({ at: e.startTime, ms: e.duration, what: 'long task' }); }).observe({ type: 'longtask' });
    new PerformanceObserver((list) => { for (const e of list.getEntries()) R.events.push({ at: e.responseEnd, ms: 0, what: `file ${e.name.split('/').pop()} arrived` }); }).observe({ type: 'resource' });
  }
  return true;
}
// The time of a use is rounded as the time of its frame is, so that the two stay equal.
const READ_OUT = `(()=>{const R=__rec,n=R.n,tenth=(v)=>Math.round(v*10)/10,some=(a,d)=>Array.from(a.subarray(0,n),(v)=>Math.round(v*d)/d),use=(k)=>R.uses[k]<0?null:tenth(R.uses[k]),since=(at)=>tenth(at-R.enter);
  const events=[...R.events.map(e=>({...e,at:since(e.at)})),...(window.__calls||[]).map(c=>({at:since(c.at),ms:c.ms,what:'call '+c.call+(c.size?' '+c.size+' px':'')})),...(window.__sounds||[]).map(s=>({at:since(s.at),ms:0,what:'sound started ('+s.kind+')'}))].filter(e=>e.at+e.ms>=0);
  return {frames:{t:some(R.t,10),gap:some(R.gap,100),scale:some(R.scale,1000),phase:some(R.phases,1),flags:some(R.flags,1),every:some(R.every,1)},
    uses:{takeoff:use(0),gun:use(1),bomb:use(2),missile:use(3),view:use(4),takeoff2:use(5),explosion:Array.from(R.booms.subarray(0,R.boomCount),tenth)},
    answered:R.answered<0?null:R.answered,dropped:R.dropped,stalled:R.stalled,lead:Math.round(R.lead*100)/100,rays:R.rays,events:window.__calls?events:[]}})()`;

// The watcher of the graphics card's calls and the reading the pilot is given are each taken from the tool that has them, so that
// there is one of each. Those tools run as soon as they are imported, so their text is read instead.
const taken = (file, pattern) => {
  const found = pattern.exec(readFileSync(new URL(file, import.meta.url), 'utf8').replace(/\r/g, ''));
  if (!found) wrong(`${file} no longer holds what is taken from it`);
  return Function(`return (${found[1]})`)();
};
const snapshot = taken('./qa_sortie.mjs', /^(function snapshot\(r\) \{[\s\S]*?^\})/m);
const READY = "(()=>{const look=()=>{const b=document.getElementById('start');if(b&&!b.disabled&&window.range){window.__ready=performance.now();return}setTimeout(look,10)};setTimeout(look,10)})();";
const SOUNDS = "(()=>{const L=window.__sounds=[];for(const C of [window.AudioScheduledSourceNode,window.AudioBufferSourceNode]){const P=C&&C.prototype;if(!P||!Object.hasOwn(P,'start'))continue;const start=P.start;P.start=function(...a){L.push({at:performance.now(),kind:this.constructor.name});return start.apply(this,a)}}})();";
const before = READY + (why ? taken('./probe_takeoff.mjs', /^const CALLS = (`[\s\S]*?`);$/m) + SOUNDS : '');

const { openGame } = await import('./game_page.mjs'), { pageCockpit } = await import('./sortie_page.mjs'), { Pilot } = await import('./sortie_pilot.mjs'), { refreshOf } = await import('../src/pace.js');
const scratch = mkdtempSync(path.join(tmpdir(), 'frames-')), runs = []; let failed = 0, gpu = '';
const say = (...words) => console.log(words.join(' ') + stamp({ tier, card: gpu, why, stall }));
const check = (name, ok, data) => { if (!ok) failed++; say(ok ? 'PASS' : 'FAIL', name, data === undefined ? '' : JSON.stringify(data).slice(0, 420)); };

// The stop goes in at the head of the game's frame, in whichever version is served. A drawing scale asked for is put where the game
// would otherwise size itself by the screen and step by its frame times.
const HOLDS = [['let pixelRatio = sizes ? sizes.size : basePixelRatio();', `let pixelRatio = sizes ? sizes.size : ${+size};`], ['function adaptResolution(dt) {', 'function adaptResolution(dt) { return;']];
let changed = false; const held = new Set();
const rewrite = stall || size ? (file, text) => {
  if (!file.endsWith('src/main.js')) return text;
  if (size) HOLDS.forEach(([from, to], k) => { text = text.replace(from, () => { held.add(k); return to; }); });
  return stall ? text.replace(/function frame\(dt, stepSim[^)]*\) \{/, (head) => { changed = true; return `${head} window.__stallNow?.();`; }) : text;
} : null;

async function open(version) {
  changed = false; held.clear();
  const g = await openGame({ phone, live: true, over: version === 'old' ? over : null, query: size ? `&size=${size}` : '', card, before, rewrite });
  if (stall && !changed) { await g.close(); throw new Error('there is no frame to put the stop in'); }
  if (size && held.size < HOLDS.length) { await g.close(); throw new Error('there is no drawing scale to hold'); }
  // A screenshot holds the page up: the sortie's are answered without one being taken. Where the mouse is, is noted for the look back.
  const send = g.send; g.mouse = { x: g.size.width / 2, y: g.size.height / 2 };
  g.send = (method, params) => {
    if (method === 'Page.captureScreenshot') return Promise.resolve({ data: '' });
    if (method === 'Input.dispatchMouseEvent') g.mouse = { x: params.x, y: params.y };
    return send(method, params);
  };
  return g;
}
// The same page again in the same browser, which keeps its shaders.
async function reopen(g) {
  const url = await g.run('range.input.allowLeave();window.__stale=1;location.href'); await g.send('Page.navigate', { url });
  for (const stop = Date.now() + 420000; Date.now() < stop; await sleep(250)) if (await g.run("!window.__stale&&!!window.range&&!document.getElementById('start').disabled").catch(() => false)) return sleep(1200);
  throw new Error('the page did not open again');
}

// Three seconds looking behind, as a player does it: C held with the mouse swung round, or a finger dragged across the view.
async function lookBack(g, cockpit, where) {
  await cockpit.trigger(false); await cockpit.hold(false); let turned;
  if (phone) {
    const x = Math.round(g.size.width * .3), y = Math.round(g.size.height * .35), touch = (type, at) => g.send('Input.dispatchTouchEvent', { type, touchPoints: at === null ? [] : [{ id: 9, x: at, y }] });
    await touch('touchStart', x); for (let k = 1; k <= 6; k++) { await touch('touchMove', x + 75 * k); await sleep(30); }
    await sleep(3000); turned = await g.run('range.input.look.x'); await touch('touchEnd', null);
  } else {
    const key = { key: 'c', code: 'KeyC', windowsVirtualKeyCode: 67 }, from = g.mouse, move = async (k) => { await g.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: from.x + 115 * k, y: from.y, button: 'none' }); await sleep(30); };
    await g.send('Input.dispatchKeyEvent', { type: 'keyDown', ...key, text: 'c' }); for (let k = 1; k <= 6; k++) await move(k);
    await sleep(3000); turned = await g.run('range.input.look.x');
    // Back while C is still held: moved after it is let go, the mouse would steer.
    for (let k = 5; k >= 0; k--) await move(k); await g.send('Input.dispatchKeyEvent', { type: 'keyUp', ...key });
  }
  check(`the view looks back ${where}`, Math.abs(turned) > 2, { turned: +turned.toFixed(2) });
}

// The parts of tools/qa_sortie.mjs, flown by the same pilot on the same cockpit.
async function sortie(g, cockpit, page, notes) {
  const pilot = new Pilot(cockpit, { check, phone });
  // The script that reads the game for the pilot, timed alone: fifty readings back to back. The frame they hold up is left out.
  const sample = async () => {
    const got = await g.run(`(()=>{__rec.held|=${FLAG.paused};const from=performance.now();let bytes=0;for(let k=0;k<50;k++)bytes=JSON.stringify(__look(range)).length;return{ms:(performance.now()-from)/50,bytes}})()`);
    notes.read ||= { all: [] }; notes.read.all.push(got.ms); notes.read.bytes = got.bytes; notes.read.ms = middle(notes.read.all);
  };
  const part = async (name, go) => {
    if (!wanted.has(name)) return;
    // The first take-off follows on from the start by itself, and the second begins when the new sortie has the controls.
    if (name === 'again') await g.run('__rec.again=1;1');
    else if (name !== 'take-off') await g.run(`__rec.again=0;__rec.phase=${PHASES.indexOf(PARTS[name])};1`);
    try { await go(); } catch (error) { check(name, false, String(error.message || error)); if ((await pilot.look()).crashed) throw new Error('lost before its time'); }
    await sample();
  };
  await part('take-off', async () => {
    await pilot.takeOff();
    await lookBack(g, cockpit, 'in the climb');
  });
  await part('vehicle', () => pilot.bomb('vehicle', { picture: 'brimstone-vehicle' }));
  await part('strafe-ship', () => pilot.gun('ship'));
  await part('strafe-vehicle', () => pilot.gun('vehicle'));
  await part('strafe-hind', () => pilot.gun('HIND'));
  await part('ship', () => pilot.bomb('ship', { keep: 1.2, picture: 'brimstone-ship' }));
  await part('miss', () => pilot.miss());
  await part('mig', () => pilot.missile('MIG', { picture: 'missile-mig' }));
  await part('hurt-bear', () => pilot.missile('BEAR', { kills: false, picture: 'missile-bear-hurt' }));
  await part('bear', () => pilot.missile('BEAR', { picture: 'missile-bear' }));
  await part('hind', () => pilot.missile('HIND', { picture: 'missile-hind' }));
  await part('town', async () => {
    const [x, z] = [2500, -4900];
    await pilot.until((s) => Math.hypot(s.p.x - x, s.p.z - z) < 900, (s) => { const to = s.p.clone().set(x - s.p.x, 0, z - s.p.z).normalize(); to.y = Math.max(-.2, Math.min(.25, (350 - s.p.y) / 900)); return to; }, 'the way to the town', { speed: 220 });
    await lookBack(g, cockpit, 'near the town');
  });
  await part('crash', async () => { await pilot.crash(); await page.lost(); });
  await part('again', async () => { await page.again(); await pilot.takeOff(); });
  await part('pause', () => page.pause(pilot));
  await part('context', () => page.context(pilot));
  await part('landing', async () => { await pilot.land(); await page.landed(); });
}

async function fly(g, version, pair, start) {
  const began = Date.now(), from = { logs: g.logs.length, missing: g.missing.length }, notes = {};
  // The screen's refresh, counted on the start screen with nothing drawn: a card busy with the picture would be read as a slow screen.
  const refresh = refreshOf(await g.run('new Promise(done=>{const view=range.view,draw=view.draw;view.draw=()=>{};const gaps=[];let last=0;const go=(t)=>{if(last)gaps.push(t-last);last=t;if(gaps.length<90){requestAnimationFrame(go);return}view.draw=draw;view.changed?.();done(gaps)};requestAnimationFrame(go)})')) * 1000;
  const ready = await g.run('window.__ready');
  await g.run(`(${recorder})(${JSON.stringify({ room: 200000, flag: FLAG, stage: { start: PHASES.indexOf('start'), takeOff: PHASES.indexOf('take-off'), climb: PHASES.indexOf('climb'), second: PHASES.indexOf('second take-off'), secondClimb: PHASES.indexOf('second climb') }, stall, why, refresh })})`);
  try {
    const { cockpit, page } = await pageCockpit(g, { snapshot, phone, out: scratch, check, report: { checks: [], pictures: [], stages: {} } });
    // The cockpit's own list of frame times is not used here, and would grow with every refresh.
    await g.run('window.__gaps={push(){},splice:()=>[],length:0};1');
    await sortie(g, cockpit, page, notes);
  } catch (error) { check('the sortie', false, String(error.stack || error)); }
  // Whatever was flown is kept.
  const got = await g.run(READ_OUT), errors = [...new Set(g.logs.slice(from.logs).filter((l) => /^(error|assert)/.test(l)))].concat(g.missing.slice(from.missing));
  check('no console error and no missing file', !errors.length, errors.slice(0, 6));
  const run = { version, pair, start, tier, card: g.gpu, size: size ? +size : null, why, stall: stall || null, refresh, ready, seconds: Math.round((Date.now() - began) / 1000), ...notes, ...got };
  writeFileSync(path.join(out, `frames-${version}-${pair}-${start}.json.gz`), gzipSync(JSON.stringify(run))); runs.push(run);
  say(`${version} pair ${pair} ${start}: took ${run.seconds} s, ${run.frames.gap.length} frames kept, refresh ${refresh.toFixed(1)} ms, open to ENTER ready ${Math.round(ready)} ms, ENTER to the first frame answering a control ${run.answered === null ? 'never' : `${Math.round(run.answered)} ms`}`);
  if (notes.read) say(`the script of one of the pilot's readings takes ${notes.read.ms.toFixed(2)} ms in the page (median of ${notes.read.all.length}), ${notes.read.bytes} bytes; the browser's own part of a reading is on top`);
  if (size) check(`every frame is drawn at the scale asked for, ${size}`, holds(run, +size), { seen: [...new Set(run.frames.scale)] });
  if (stall) {
    const { ok, seen } = stallFound(run, stall);
    check(`a stop of ${stall} ms put into the page comes out in take-off at its length within 20 ms, and among its stops`, ok, seen);
  }
}

const versions = over ? ['old', 'new'] : ['new'];
for (let k = 0; k < pairs; k++) for (const version of k % 2 ? [...versions].reverse() : versions) {
  let g = null;
  try {
    g = await open(version); gpu = g.gpu; say(`${version}, pair ${k + 1}, on ${g.gpu}`);
    say('the local server sends no-store, so files are fetched again in a warm start too');
    for (const start of ['cold', 'warm']) {
      if (!starts.includes(start)) continue;
      if (start === 'warm') await reopen(g);
      await fly(g, version, k + 1, start);
    }
  } catch (error) { check(`${version}, pair ${k + 1}`, false, String(error.stack || error)); } finally { await g?.close(); }
}
rmSync(scratch, { recursive: true, force: true });
if (runs.length) report(runs, out); else check('a run was made', false);
say(failed ? `FAIL the frames, ${failed} checks failed` : `PASS the frames of ${runs.length} run${runs.length === 1 ? '' : 's'} kept`);
process.exit(failed ? 1 : 0);
