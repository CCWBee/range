// One sweep in place of cases: the real stage and Touch, driven by a pretended phone through every order the words of a turn, ENTER,
// the first reading, a pause and a resume can come in, with the gaps between them varied. Time is pretended, never waited for.
//   node tools/hold_sweep.mjs [folder]      runs it on the sources in another folder, such as an earlier version's
// test_stage.mjs runs the part of it with no readings, test_touch.mjs the part with them.
// What must hold after every step and every frame: the hold is one of the screen's two; the turn is odd exactly when the page is not
// the picture's shape; the picture's up on the device moves only with the hold; no tilt frame is lost in flight. At rest with the
// phone level, roll and pitch read under 2 degrees, and with readings the picture's up is the phone's.
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const DEG = Math.PI / 180, mod = (a) => ((a % 360) + 360) % 360;
const GAPS = [0, 60, 290, 310, 500, 1900, 2500], FRAME = 100, TURNING = 300, REST = 4500;
// The screen: upright at angle 0, or wide there.
const SCREENS = { phone: { long: 932, short: 430, native: false }, tablet: { long: 1180, short: 820, native: true } };
const wideAt = (screen, angle) => (angle % 180 === 0) === screen.native;

// Every order of the events in which what must come first does: a page is loaded before ENTER, readings and the pause button come
// with ENTER, and only a paused flight is resumed. The two words of the turn come anywhere.
function orders(events) {
  const before = { E: 'L', R: 'E', P: 'E', U: 'P' }, out = [];
  const go = (done, left) => {
    if (!left.length) out.push(done);
    for (const e of left) if (!before[e] || !events.includes(before[e]) || done.includes(before[e])) go([...done, e], left.filter((x) => x !== e));
  };
  go([], events);
  return out;
}
// Gaps in which every pair of places takes every pair of values once: 49 patterns over up to seven places.
const pattern = (n) => Array.from({ length: 7 }, (_, i) => GAPS[(n % 7 + Math.floor(n / 7) * i) % 7]);

const element = () => ({ classList: { add() {}, remove() {}, toggle() {} }, style: {}, textContent: '', querySelector: element, setAttribute() {}, removeAttribute() {}, addEventListener() {}, getBoundingClientRect: () => ({ top: 0, height: 100 }) });

export async function sweep(folder, { each = 21, readings = [true, false] } = {}) {
  const load = (file) => import(pathToFileURL(path.join(folder, file)).href);
  const [{ stage }, { Touch, tiltFromUp }, { Input }, { Flight }] = await Promise.all(['src/stage.js', 'src/touch.js', 'src/input.js', 'physics.js'].map(load));
  const names = ['window', 'document', 'screen', 'matchMedia', 'setTimeout', 'performance'];
  const saved = Object.fromEntries(names.map((k) => [k, Object.getOwnPropertyDescriptor(globalThis, k)]));
  const set = (k, value) => Object.defineProperty(globalThis, k, { value, configurable: true, writable: true });
  let clock = 0, timers = [];
  set('performance', { now: () => clock });
  set('setTimeout', (fn, ms = 0) => { timers.push({ at: clock + ms, fn }); return 0; });
  set('matchMedia', () => ({ matches: false, addEventListener() {} }));
  const flight = new Flight(), failed = {}, examples = {};
  // How many of the checks made were set aside, by why.
  const exempt = { 'of checks': 0, 'the two holds were in doubt': 0, 'the page could not be guessed': 0 };
  let runs = 0, broken = 0;

  function run({ screen, from, way, read, dip }, order, gaps) {
    const size = SCREENS[screen], to = mod(from + 90 * way), wideTo = wideAt(size, to), quarter = wideTo !== wideAt(size, from);
    // Where the player holds the phone when all is done: the page's new angle if that is a wide one, else the one it started wide at.
    const level = wideTo ? to : from;
    const at = {}; { let t = 1000; order.forEach((e, i) => { if (i) t += gaps[i - 1]; at[e] = t; }); }
    const turned = Math.min(at.A, at.S), last = at[order[order.length - 1]], back = last + 400;
    // How the phone is held at a moment: its way up in the screen's plane, and how much of it is in that plane.
    const held = () => {
      let angle = from, inPlane = .8;
      // A phone started upright is read on its way round; one held wide is taken as it is, so it is not read half way.
      const s = wideAt(size, from) ? +(clock >= turned) : Math.min(1, Math.max(0, (clock - turned + TURNING) / TURNING));
      angle = from + 90 * way * s;
      if (dip) inPlane -= .45 * Math.sin(Math.PI * s);
      if (!wideTo && clock > back) {
        const r = Math.min(1, (clock - back) / TURNING);
        angle = to - 90 * way * r; inPlane = .8 - (dip ? .45 * Math.sin(Math.PI * r) : 0);
      }
      return { angle, inPlane };
    };
    const reading = () => {
      const { angle, inPlane } = held(), a = angle * DEG;
      return { beta: Math.asin(inPlane * Math.cos(a)) / DEG, gamma: Math.atan2(-inPlane * Math.sin(a), Math.sqrt(1 - inPlane * inPlane)) / DEG };
    };

    clock = 0; timers = [];
    const orientation = Object.assign(new EventTarget(), { angle: from }), shape = (angle) => (wideAt(size, angle) ? [size.long, size.short] : [size.short, size.long]);
    const [innerWidth, innerHeight] = shape(from), window = Object.assign(new EventTarget(), { innerWidth, innerHeight });
    set('window', window); set('screen', { orientation });
    set('document', Object.assign(new EventTarget(), { getElementById: element, body: { style: {}, classList: { add() {}, remove() {} } }, documentElement: { style: { setProperty() {} }, dataset: {} } }));
    stage.turns = false; stage.listening = false;

    let touch = null, reading_ = false, frame = null, held_ = null, loaded = false, doubted = false, agreed = null, wrong = null;
    const said = { angle: false, size: false };
    const fail = (name, detail) => { wrong ||= new Map(); if (!wrong.has(name)) wrong.set(name, `${detail}, at ${Math.round(clock)} ms`); };
    const check = () => {
      if (!loaded) return;
      const hold = stage.hold, turn = stage.turn, tall = window.innerHeight > window.innerWidth;
      const both = said.angle === said.size || !quarter;
      // A page loaded between its two words gives the screen the wrong shape, and a word more than 2 s behind the other cannot be
      // told from that. Either is put right once the two have agreed for 2 s.
      if (!both && clock - turned >= 2000) doubted = true;
      if (both && (said.angle || !quarter) && agreed === null) agreed = clock;
      const known = !doubted || (agreed !== null && clock - agreed >= 2000 + FRAME);
      exempt['of checks']++;
      if (!known) exempt['the two holds were in doubt']++;
      if (known && (hold % 180 === 0) !== size.native) fail('the hold is one of the screen\'s two', `hold ${hold}`);
      if ((turn % 180 !== 0) !== tall) fail('the turn is odd exactly when the page is upright', `turn ${turn}`);
      // The page is where its size puts it: the new size is the new page, and a turn end for end has no new size. A new size that
      // comes before its angle leaves the page to be guessed, and a guess of the far landscape or of upside down cannot be right.
      const real = (quarter ? said.size : said.angle) ? to : from;
      const guessed = quarter && said.size && !said.angle && real !== (wideAt(size, to) ? hold : size.native ? 90 : 0);
      if (known && guessed) exempt['the page could not be guessed']++;
      if (known && !guessed && mod(real + turn) !== hold) fail('the picture\'s up moves only with the hold', `up ${mod(real + turn)}, hold ${hold}, page ${real}`);
      const flying = touch && touch.input.running && !touch.input.paused;
      if (flying && frame && !touch.frame) fail('no frame is lost in flight', `hold ${held_} then ${hold}`);
      frame = touch?.frame ?? null; held_ = hold;
    };
    const step = (ms) => {
      clock += ms;
      for (let i = 0; i < timers.length; i++) if (timers[i].at <= clock) timers.splice(i--, 1)[0].fn();
      if (!loaded) return;
      stage.measure();
      if (reading_) touch.onOrientation(reading());
      touch?.update(ms / 1000, flight);
      check();
    };
    const EVENTS = {
      A() { said.angle = true; orientation.angle = to; orientation.dispatchEvent(new Event('change')); },
      S() { said.size = true; [window.innerWidth, window.innerHeight] = shape(to); window.dispatchEvent(new Event('resize')); },
      L() {
        stage.allow(); loaded = true; doubted = said.angle !== said.size && quarter;
        touch = new Touch(new Input(element()), element()); touch.unlockAudio = () => {};
      },
      E() { touch.input.running = true; touch.input.virtualLock = true; touch.reset(); touch.enter(); },
      R() { if (read) { reading_ = true; touch.onOrientation(reading()); } },
      P() { touch.input.paused = true; },
      U() { touch.input.paused = false; },
    };
    const until = (t) => { while (t - clock > FRAME) step(FRAME); if (t > clock) step(t - clock); };
    for (const e of order) { until(at[e]); EVENTS[e](); check(); }
    until(last + REST);
    for (let i = 0; i < 30; i++) touch.steer(1 / 60, flight);
    if (read) {
      if (stage.hold !== level) fail('at rest the picture\'s up is the phone\'s', `hold ${stage.hold}, phone ${level}`);
      if (!touch.frame) fail('at rest there is a tilt frame', `hold ${stage.hold}`);
      else {
        const { roll, pitch } = tiltFromUp(touch.sample, touch.frame);
        if (Math.abs(roll) >= 2 * DEG) fail('at rest roll reads level', `roll ${(roll / DEG).toFixed(1)}`);
        if (Math.abs(pitch) >= 2 * DEG) fail('at rest pitch reads level', `pitch ${(pitch / DEG).toFixed(1)}`);
      }
    } else if (wideTo && stage.hold !== to) fail('with no reading a wide page is followed', `hold ${stage.hold}, page ${to}`);
    runs++;
    if (wrong) {
      broken++;
      for (const [name, detail] of wrong) { failed[name] = (failed[name] || 0) + 1; examples[name] ||= `${screen} from ${from} to ${to}, ${read ? (dip ? 'lean dipping' : 'lean steady') : 'no readings'}, ${order.join('')} with gaps ${gaps.slice(0, order.length - 1).join(' ')}: ${detail}`; }
    }
  }

  try {
    const withReadings = orders(['A', 'S', 'L', 'E', 'R', 'P', 'U']), without = orders(['A', 'S', 'L', 'E', 'P', 'U']);
    let scene = 0;
    for (const screen of Object.keys(SCREENS)) {
      const size = SCREENS[screen], upright = size.native ? 90 : 0, sides = size.native ? [0, 180] : [90, 270];
      for (const from of [upright, ...sides]) for (const way of [1, -1]) for (const [read, dip] of [[true, false], [true, true], [false, false]]) {
        scene++;
        if (!readings.includes(read)) continue;
        // Each order takes `each` of the 49 patterns, a different run of them in each set-up, so that between them all are taken.
        (read ? withReadings : without).forEach((order, i) => { for (let k = 0; k < each; k++) run({ screen, from, way, read, dip }, order, pattern((scene * each + i * 3 + k * Math.floor(49 / each)) % 49)); });
      }
    }
  } finally {
    stage.turns = false; stage.onchange = null; stage.listening = false;
    for (const [k, d] of Object.entries(saved)) { if (d) Object.defineProperty(globalThis, k, d); else delete globalThis[k]; }
  }
  return { runs, broken, failed, examples, exempt };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const began = Date.now(), result = await sweep(path.resolve(process.argv[2] || path.join(path.dirname(fileURLToPath(import.meta.url)), '..')), { each: Number(process.argv[3]) || undefined });
  console.log(JSON.stringify(result, null, 1), `\n${((Date.now() - began) / 1000).toFixed(1)} s`);
  process.exit(result.broken ? 1 : 0);
}
