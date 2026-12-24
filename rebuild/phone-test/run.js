// The phone test: opens the picture at its phone level in a frame, flies the fixed route twice through the
// picture's own loop, and shows what the frames came to. Nothing is sent anywhere.
import { buildRoute, stateAt, place } from './route.js';
import { figures, heat, SLOWER } from './figures.js';

const $ = (id) => document.getElementById(id);
const PICTURE = '../picture/index.html?tier=phone', MARK = 'range-phone-test', LAPS = ['First lap', 'Second lap'], LOADING_LIMIT = 180000;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const errors = [], notes = { lost: [], sizes: [] };
let frame = null, win = null, route = null, running = false, over = false, where = '', report = '', lock = null;
const laps = LAPS.map(() => ({ legs: [], cloud: [] }));

// What the last visit was doing, if it never finished: a browser that runs out of memory reloads the page.
const mark = (value) => { try { if (value) localStorage.setItem(MARK, value); else localStorage.removeItem(MARK); } catch { /* storage is switched off */ } };
const left = (() => { try { return localStorage.getItem(MARK); } catch { return null; } })();
mark(null);

const note = (kind, value) => {
  const text = `${kind}: ${String(value?.stack || value?.message || value).slice(0, 300)}${where ? ` (${where})` : ''}`;
  if (errors.length < 30 && !errors.includes(text)) errors.push(text);
};
addEventListener('error', (e) => note('error', e.error || e.message));
addEventListener('unhandledrejection', (e) => note('error', e.reason));

// The frame's window is new once its page arrives, so it is watched for from the start and listened to at once.
function watch() {
  const inside = frame?.contentWindow;
  if (!inside || over) return;
  try {
    if (!inside.phoneTestHeard && inside.location.pathname.endsWith('/picture/index.html')) {
      inside.phoneTestHeard = true;
      for (const kind of ['error', 'warn']) { const own = inside.console[kind].bind(inside.console); inside.console[kind] = (...a) => { note(kind === 'warn' ? 'warning' : 'error', a.map((v) => v?.stack || v?.message || v).join(' ')); own(...a); }; }
      inside.addEventListener('error', (e) => note('error', e.error || e.message || `could not load ${e.target?.src || e.target?.href}`), true);
      inside.addEventListener('unhandledrejection', (e) => note('error', e.reason));
    }
    const canvas = inside.document.getElementById('view');
    if (inside.phoneTestHeard && canvas && !canvas.phoneTestHeard) {
      canvas.phoneTestHeard = true;
      canvas.addEventListener('webglcontextlost', () => notes.lost.push({ where: where || 'while loading', at: performance.now(), back: null }));
    }
    if (canvas?.phoneTestHeard) return;
  } catch { /* between one page and the next */ }
  setTimeout(watch, 0);
}

async function load() {
  frame = document.createElement('iframe'); frame.title = 'Flight'; frame.src = PICTURE; $('flight').append(frame); watch();
  const stop = performance.now() + LOADING_LIMIT;
  for (;;) {
    await sleep(200);
    const slice = frame.contentWindow?.slice;
    if (slice?.ready) return frame.contentWindow;
    const said = frame.contentDocument?.getElementById('say')?.textContent || '';
    if (/could not be|needs WebGL/.test(said)) throw new Error(said);
    if (performance.now() > stop) throw new Error(`The flight had not loaded after ${LOADING_LIMIT / 1000} seconds.`);
  }
}

// How often the screen is refreshed, counted while the picture is held still. A phone saving power halves it.
function refresh(inside) {
  return new Promise((resolve) => {
    const times = [], next = (t) => { times.push(t); if (times.length < 61) inside.requestAnimationFrame(next); else { const gaps = times.slice(1).map((v, i) => v - times[i]).sort((a, b) => a - b); resolve(Math.round(1000 / gaps[gaps.length >> 1])); } };
    inside.requestAnimationFrame(next);
  });
}

function fly(inside) {
  const slice = inside.slice, flight = slice.flight, canvas = inside.document.getElementById('view');
  flight.reset();
  const parked = flight.legs.map((l) => l.compression), turn = flight.attitude.clone(), UP = { x: 0, y: 1, z: 0 }, RIGHT = { x: 1, y: 0, z: 0 }, BACK = { x: 0, y: 0, z: 1 };
  route = buildRoute(flight.position.y);
  let lap = 0, t = 0, index = -1, tag = null;

  const label = () => `${LAPS[lap].toLowerCase()}, ${route[index].name.toLowerCase()}`;
  const set = (s, dt, jump) => {
    flight.position.set(...s.pos); flight.velocity.set(...s.vel);
    flight.attitude.setFromAxisAngle(UP, -s.heading).multiply(turn.setFromAxisAngle(RIGHT, s.pitch)).multiply(turn.setFromAxisAngle(BACK, -s.bank));
    flight.ias = s.speed; flight.throttle = flight.spool = s.power;
    flight.reheat = jump ? s.reheat : flight.reheat + (s.reheat - flight.reheat) * (1 - Math.exp(-dt / .6));
    flight.gear = !!s.gear; flight.gearPosition = jump ? s.gear : flight.gearPosition + Math.max(-dt / 2.6, Math.min(dt / 2.6, s.gear - flight.gearPosition));
    flight.onGround = flight.grounded = s.ground; flight.airborneTime = s.ground ? 0 : 5;
    flight.legs.forEach((l, i) => { l.compression = s.ground ? parked[i] : 0; l.spin = s.ground ? s.speed / .31 : 0; });
    flight.surfaces.nozzle = Math.min(1, s.power); flight.surfaces.canardL = flight.surfaces.canardR = s.ground ? -.35 : -.06;
    flight.elapsed += dt;
  };

  return new Promise((resolve) => {
    // The picture's loop calls this in place of the flight model, so its camera, instruments and drawing run as in play.
    flight.step = (dt) => {
      if (over) return;
      t += dt;
      let at = place(route, t);
      if (!at) {
        if (lap === LAPS.length - 1) { tag = null; running = false; resolve(); return; }
        lap++; t = dt; index = -1; at = place(route, t);
      }
      const leg = route[at.index], entered = at.index !== index, jump = entered && leg.lead > 0;
      // A jump starts the picture afresh: the camera goes straight to its place and nothing is carried over.
      if (jump) slice.restart();
      if (entered) { index = at.index; where = label(); $('now').textContent = `${LAPS[lap]}, ${leg.name.toLowerCase()}`; mark(where); }
      set(stateAt(leg, at.u), dt, jump);
      tag = { lap, index, counted: at.counted };
    };

    let before = null, was = null;
    const measure = (now) => {
      if (!running) return;
      inside.requestAnimationFrame(measure);
      const shown = canvas.style.visibility !== 'hidden', lost = notes.lost.at(-1);
      if (lost && lost.back === null && shown && !slice.renderer.getContext().isContextLost()) lost.back = performance.now() - lost.at;
      const size = `${canvas.width} x ${canvas.height}`;
      if (notes.sizes.at(-1) !== size) notes.sizes.push(size);
      // An interval belongs to the frame drawn at its start. Nothing is drawn while the graphics context is gone, so
      // those intervals would read as fast frames and are left out.
      const good = shown && (!lost || lost.back !== null);
      if (good && was?.counted && tag?.counted && was.lap === tag.lap && was.index === tag.index) {
        (laps[was.lap].legs[was.index] ||= []).push(now - before);
        if (slice.clouds.thickness(slice.camera.position) > 0) laps[was.lap].cloud[was.index] = (laps[was.lap].cloud[was.index] || 0) + (now - before) / 1000;
      }
      before = now; was = good ? tag : null;
    };
    running = true; $('now').hidden = false; $('shield').hidden = false;
    slice.resume(); inside.requestAnimationFrame(measure);
  });
}

const whole = (v) => Math.round(v);
const cell = (tag, text, more = {}) => Object.assign(document.createElement(tag), { textContent: text, ...more });

// The result, on the page and as plain text. `failure` is why the run is not a whole one, if it is not.
function show(facts, failure) {
  const results = route ? laps.map((lap) => route.map((_, i) => figures(lap.legs[i] || []))) : [];
  const flown = results.some((lap) => lap.some(Boolean));
  const table = $('table'); table.textContent = ''; table.hidden = !flown;
  if (flown) {
    const head = table.createTHead(), upper = head.insertRow(), lower = head.insertRow(), body = table.createTBody();
    upper.append(cell('th', ''), ...LAPS.map((name) => cell('th', name, { colSpan: 2, scope: 'colgroup' })));
    lower.append(cell('th', ''), ...LAPS.flatMap(() => [cell('th', 'Usual', { scope: 'col' }), cell('th', 'Slowest 1 in 20', { scope: 'col' })]));
    route.forEach((leg, i) => {
      const row = body.insertRow();
      row.append(cell('th', leg.name, { scope: 'row' }), ...results.flatMap((lap) => [cell('td', lap[i] ? whole(lap[i].usual) : 'none'), cell('td', lap[i] ? whole(lap[i].slow) : 'none')]));
    });
  }

  const lines = [];
  let longest = null;
  results.forEach((lap, l) => lap.forEach((r, i) => { if (r && (!longest || r.longest > longest.ms)) longest = { ms: r.longest, where: `${LAPS[l].toLowerCase()}, ${route[i].name.toLowerCase()}` }; }));
  if (longest) lines.push(`Longest frame: ${whole(longest.ms)} ms, ${longest.where}.`);
  const warm = route && !failure ? heat(laps[0].legs, laps[1].legs) : null;
  if (warm) lines.push(`Average: ${whole(warm.first)} on the first lap, ${whole(warm.second)} on the second. ${warm.slowed ? `It slowed by ${whole(-warm.change * 100)} per cent, which points to heat.` : `No slowing of more than ${SLOWER * 100} per cent.`}`);
  if (facts.drawn) lines.push(`Drawn at ${facts.drawn} on a ${facts.screen} screen.`);
  if (notes.sizes.length > 1) lines.push(`The drawing size changed during the run: ${notes.sizes.join(', then ')}.`);
  if (facts.rate) lines.push(facts.rate < 45 ? `The screen refreshed only ${facts.rate} times a second, so no figure can be higher. Turn off Low Power Mode and run it again.` : `The screen refreshes ${facts.rate} times a second.`);
  lines.push(notes.lost.length ? notes.lost.map((l) => `Graphics context lost (${l.where}), ${l.back === null ? 'and it did not come back' : `back after ${(l.back / 1000).toFixed(1)} s`}.`).join(' ') : 'The graphics context was not lost.');
  lines.push(errors.length ? `${errors.length === 1 ? 'One error or warning' : `${errors.length} errors or warnings`}:` : 'No errors.');
  lines.push(...errors);

  const text = ['RANGE phone test', ...(failure ? [failure] : [])];
  if (flown) {
    text.push('', 'Each leg: usual frames a second (median frame), slowest 1 in 20 (95th percentile frame), longest frame, frames counted, seconds in cloud');
    results.forEach((lap, l) => { text.push(LAPS[l]); lap.forEach((r, i) => text.push(`  ${route[i].name}: ${r ? `${whole(r.usual)}, ${whole(r.slow)}, ${whole(r.longest)} ms, ${r.frames}, ${(laps[l].cloud[i] || 0).toFixed(1)} s` : 'none'}`)); });
    text.push('The start of each leg reached by a jump is flown but not counted.');
  }
  text.push('', ...lines, '');
  if (facts.loaded) text.push(`Loaded in ${facts.loaded} s.`);
  if (facts.graphics) text.push(`Graphics: ${facts.graphics}`);
  text.push(`Browser: ${navigator.userAgent}`);
  report = text.join('\n');

  $('head').textContent = failure || 'Frames a second';
  const copy = cell('button', 'Copy the result', { type: 'button', id: 'copy' });
  copy.addEventListener('click', () => give(copy));
  // On the page a number stays on the same line as its unit.
  $('notes').replaceChildren(...lines.map((line) => cell('p', line.replace(/(\d) (ms|s)\b/g, '$1\u00a0$2'))), copy);
  $('start').hidden = true; $('now').hidden = true; $('shield').hidden = true; $('result').hidden = false;
}

// The clipboard is closed to a page served over plain http, so there the text is selected and copied by hand.
function give(button) {
  const said = () => { button.textContent = 'Copied'; };
  const select = () => {
    let box = $('copied');
    if (!box) { box = cell('textarea', '', { id: 'copied', readOnly: true }); box.setAttribute('aria-label', 'Result'); button.after(box); }
    box.value = report; box.hidden = false; box.focus(); box.setSelectionRange(0, report.length);
    let done = false; try { done = document.execCommand('copy'); } catch { /* left selected */ }
    if (done) { box.hidden = true; said(); } else button.textContent = 'Press and hold the text to copy';
  };
  if (navigator.clipboard?.writeText) navigator.clipboard.writeText(report).then(said, select); else select();
}

const facts = {};
function finish(failure) {
  if (over) return;
  over = true; running = false;
  show(facts, failure);
  // The picture is let go, so that the phone stops drawing and cools.
  frame?.remove(); frame = win = null;
  lock?.release().catch(() => {}); mark(null);
}

async function start() {
  const button = $('go'); button.disabled = true; button.textContent = 'Loading'; started = true; $('before').hidden = true;
  lock = await navigator.wakeLock?.request('screen').catch(() => null) ?? null;
  const began = performance.now(); mark('loading');
  try {
    win = await load();
    facts.loaded = ((performance.now() - began) / 1000).toFixed(1);
    $('start').hidden = true;
    const slice = win.slice, canvas = win.document.getElementById('view');
    where = 'on the ramp before the start'; mark(where);
    await slice.pose('ramp');
    facts.rate = await refresh(win);
    facts.screen = `${innerWidth} x ${innerHeight} point, ${devicePixelRatio}x`;
    const gl = slice.renderer.getContext(), names = gl.getExtension('WEBGL_debug_renderer_info');
    facts.graphics = names ? gl.getParameter(names.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
    facts.drawn = `${canvas.width} x ${canvas.height}`; notes.sizes.push(facts.drawn);
    await fly(win);
    finish(null);
  } catch (error) {
    note('error', error);
    finish(`The test did not run to the end. ${error.message || error}`);
  }
}

// A hidden page is given no frames, so a run that was hidden part way says nothing about speed.
document.addEventListener('visibilitychange', () => {
  if (document.hidden && running) finish(`Not complete: the page was hidden during the ${where}. Set Auto-Lock to Never, then reload and run it again.`);
});
// What has to be known before starting: how the last visit ended, and what only the person holding the phone can do.
// Play is on the phone's side, and a screen that cannot be held awake from the page has to be told to stay on.
let started = false;
function advise() {
  if (started) return;
  const first = [innerHeight > innerWidth && 'turn the phone on its side', !navigator.wakeLock && 'set Auto-Lock to Never'].filter(Boolean);
  const words = [
    left && `The last run did not finish. It stopped during: ${left}. If the page reloaded by itself, the browser ran out of memory.`,
    first.length && `Before starting, ${first.join(' and ')}. It runs for about four minutes.`,
  ].filter(Boolean);
  $('before').textContent = words.join(' '); $('before').hidden = !words.length;
}
addEventListener('resize', advise); advise();
$('go').addEventListener('click', start, { once: true });
window.phoneTest = { get over() { return over; }, get where() { return where; }, get report() { return report; }, laps, errors, notes };
