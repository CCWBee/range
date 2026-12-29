// One sweep in place of cases: the real stage and Touch, driven by a pretended phone through every order the words of a turn, ENTER,
// the first reading, a pause and a resume can come in, with the gaps between them varied; then scripted plays of what an order of
// those cannot say: a crash and another go, RECENTRE, a second sortie from the menu, readings that stop once begun. Time is
// pretended, never waited for.
//   node tools/hold_sweep.mjs [folder]      runs it on the sources in another folder, such as an earlier version's
// test_stage.mjs runs the part of it with no readings, test_touch.mjs the part with them.
// What must hold after every step and every frame: the hold is one of the screen's two; the turn is odd exactly when the page is not
// the picture's shape; the picture's up on the device moves only with the hold; no tilt frame is lost in flight; a new pair of
// holds is entered at the member nearer the last reading. At rest with the phone level, roll and pitch read under 2 degrees, and
// with readings the picture's up is the phone's.
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const DEG = Math.PI / 180, mod = (a) => ((a % 360) + 360) % 360;
const GAPS = [0, 60, 290, 310, 500, 1900, 2500], FRAME = 100, TURNING = 300, REST = 4500;
// The screen: upright at angle 0, or wide there.
const SCREENS = { phone: { long: 932, short: 430, native: false }, tablet: { long: 1180, short: 820, native: true } };
const wideAt = (screen, angle) => (angle % 180 === 0) === screen.native;
// A reading of a phone whose way up makes this angle in the plane of the screen, with this much of it in that plane.
const readingOf = (angle, inPlane) => { const a = angle * DEG; return { beta: Math.asin(inPlane * Math.cos(a)) / DEG, gamma: Math.atan2(-inPlane * Math.sin(a), Math.sqrt(1 - inPlane * inPlane)) / DEG }; };
const NOTE = 'PORTRAIT LOCK STOPS THE SCREEN TURNING';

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
  const [{ stage, wayUp, apart }, { Touch, tiltFromUp }, { Input }, { Flight }] = await Promise.all(['src/stage.js', 'src/touch.js', 'src/input.js', 'physics.js'].map(load));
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
  let runs = 0, plays = 0, broken = 0;
  const count = (wrong, where) => {
    if (!wrong) return;
    broken++;
    for (const [name, detail] of wrong) { failed[name] = (failed[name] || 0) + 1; examples[name] ||= `${where}: ${detail}`; }
  };

  // A page of the screen, loaded at the angle it says, shaped as it is at another if its two words are not together.
  function pretend(size, angle, shaped = angle) {
    const orientation = Object.assign(new EventTarget(), { angle }), shape = (a) => (wideAt(size, a) ? [size.long, size.short] : [size.short, size.long]);
    const [innerWidth, innerHeight] = shape(shaped), window = Object.assign(new EventTarget(), { innerWidth, innerHeight });
    set('window', window); set('screen', { orientation });
    set('document', Object.assign(new EventTarget(), { getElementById: element, body: { style: {}, classList: { add() {}, remove() {} } }, documentElement: { style: { setProperty() {} }, dataset: {} } }));
    stage.turns = false; stage.listening = false;
    return {
      window,
      sayAngle(a) { orientation.angle = a; orientation.dispatchEvent(new Event('change')); },
      saySize(a) { [window.innerWidth, window.innerHeight] = shape(a); window.dispatchEvent(new Event('resize')); },
    };
  }
  // What `fn` does must not enter a new pair of holds at the member further from the last reading.
  const paired = (lastUp, fail, fn) => {
    const pair = stage.hold % 180;
    fn();
    if (stage.hold % 180 !== pair && lastUp() !== null && apart(lastUp(), stage.hold) > 90) fail('a new pair of holds takes the reading', `hold ${stage.hold}, phone ${Math.round(mod(lastUp()))}`);
  };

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
    clock = 0; timers = [];
    const { window, sayAngle, saySize } = pretend(size, from);

    let touch = null, reading_ = false, frame = null, held_ = null, loaded = false, doubted = false, agreed = null, wrong = null, lastUp = null;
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
    const watched = (fn) => paired(() => lastUp, fail, fn);
    const give = () => {
      const { angle, inPlane } = held();
      lastUp = wayUp({ x: Math.sin(angle * DEG) * inPlane, y: Math.cos(angle * DEG) * inPlane });
      watched(() => touch.onOrientation(readingOf(angle, inPlane)));
    };
    const step = (ms) => {
      clock += ms;
      watched(() => {
        for (let i = 0; i < timers.length; i++) if (timers[i].at <= clock) timers.splice(i--, 1)[0].fn();
        if (loaded) stage.measure();
      });
      if (!loaded) return;
      if (reading_) give();
      touch?.update(ms / 1000, flight);
      check();
    };
    const EVENTS = {
      A() { said.angle = true; watched(() => sayAngle(to)); },
      S() { said.size = true; watched(() => saySize(to)); },
      L() {
        stage.allow(); loaded = true; doubted = said.angle !== said.size && quarter;
        touch = new Touch(new Input(element()), element()); touch.unlockAudio = () => {};
      },
      E() { touch.enter(); touch.input.running = true; touch.input.virtualLock = true; },
      R() { if (read) { reading_ = true; give(); } },
      P() { touch.input.paused = true; },
      U() { touch.input.paused = false; },
    };
    const until = (t) => { while (t - clock > FRAME) step(FRAME); if (t > clock) step(t - clock); };
    for (const e of order) { until(at[e]); EVENTS[e](); check(); }
    until(last + REST);
    if (read) {
      if (stage.hold !== level) fail('at rest the picture\'s up is the phone\'s', `hold ${stage.hold}, phone ${level}`);
      // A lean is settled only in flight, so a flight left paused is taken up again before it is read.
      if (touch.input.paused) { EVENTS.U(); until(clock + REST); }
    }
    for (let i = 0; i < 30; i++) touch.steer(1 / 60, flight);
    if (read) {
      if (!touch.frame) fail('at rest there is a tilt frame', `hold ${stage.hold}`);
      else {
        const { roll, pitch } = tiltFromUp(touch.sample, touch.frame);
        if (Math.abs(roll) >= 2 * DEG) fail('at rest roll reads level', `roll ${(roll / DEG).toFixed(1)}`);
        if (Math.abs(pitch) >= 2 * DEG) fail('at rest pitch reads level', `pitch ${(pitch / DEG).toFixed(1)}`);
      }
    } else if (wideTo && stage.hold !== to) fail('with no reading a wide page is followed', `hold ${stage.hold}, page ${to}`);
    runs++;
    count(wrong, `${screen} from ${from} to ${to}, ${read ? (dip ? 'lean dipping' : 'lean steady') : 'no readings'}, ${order.join('')} with gaps ${gaps.slice(0, order.length - 1).join(' ')}`);
  }

  // One scripted play: a phone held at `up`, on a page loaded at the screen's upright angle unless said otherwise.
  function play(where, size, { angle = size.native ? 90 : 0, shaped = angle, up, inPlane = .8 }, script) {
    clock = 0; timers = [];
    const page = pretend(size, angle, shaped), flight = new Flight();
    flight.onGround = true;
    let wrong = null, sending = false, lastUp = null;
    const fail = (name, detail) => { wrong ||= new Map(); if (!wrong.has(name)) wrong.set(name, `${detail}, at ${Math.round(clock)} ms`); };
    const watched = (fn) => paired(() => lastUp, fail, fn);
    stage.allow();
    const touch = new Touch(new Input(element()), element()); touch.unlockAudio = () => {};
    const input = touch.input;
    const step = () => {
      clock += 50;
      watched(() => {
        for (let i = 0; i < timers.length; i++) if (timers[i].at <= clock) timers.splice(i--, 1)[0].fn();
        stage.measure();
      });
      if (sending) { lastUp = wayUp({ x: Math.sin(up * DEG) * inPlane, y: Math.cos(up * DEG) * inPlane }); watched(() => touch.onOrientation(readingOf(up, inPlane))); }
      touch.update(.05, flight);
      if (input.running && !input.paused) touch.steer(.05, flight);
      const tall = page.window.innerHeight > page.window.innerWidth;
      if ((stage.turn % 180 !== 0) !== tall) fail('the turn is odd exactly when the page is upright', `turn ${stage.turn}`);
    };
    const p = {
      touch, input, fail,
      run(seconds) { for (let i = Math.round(seconds * 20); i > 0; i--) step(); },
      // The phone taken the short way round to another way up, and to another lean.
      move(to, seconds = .3, lean = inPlane) {
        const a = up, b = inPlane, d = mod(to - a + 180) - 180, n = Math.max(1, Math.round(seconds * 20));
        for (let i = 1; i <= n; i++) { up = mod(a + d * i / n); inPlane = b + (lean - b) * i / n; step(); }
      },
      turnPage(a) { watched(() => { page.sayAngle(a); page.saySize(a); }); },
      sayAngle(a) { watched(() => page.sayAngle(a)); },
      send(on) { sending = on; },
      // As the page does them: ENTER (the listener stays from then on), MAIN MENU and FLY AGAIN.
      enter() { touch.enter(); input.running = true; input.virtualLock = true; sending = true; },
      menu() { input.running = false; input.virtualLock = false; touch.active = false; touch.reset(); input.paused = false; },
      again() { touch.reset(); },
      note: () => touch.hint(flight, {}, false).text === NOTE,
      // Roll and pitch as the aircraft is told them, in degrees; no frame reads as no number.
      tilt() { const t = touch.frame ? tiltFromUp(touch.sample, touch.frame) : { roll: NaN, pitch: NaN }; return { roll: t.roll / DEG, pitch: t.pitch / DEG }; },
      reads(name, roll = 0) {
        const t = p.tilt();
        if (!(Math.abs(t.roll - roll) < 2 && Math.abs(t.pitch) < 2)) fail(name, `roll ${t.roll.toFixed(1)} for ${roll}, pitch ${t.pitch.toFixed(1)}`);
      },
      holds(name, hold) { if (stage.hold !== hold) fail(name, `hold ${stage.hold}, not ${hold}`); },
    };
    script(p);
    plays++;
    count(wrong, where);
  }

  function scripted() {
    for (const [screen, size] of Object.entries(SCREENS)) {
      const upright = size.native ? 90 : 0, sides = size.native ? [0, 180] : [90, 270];
      for (const hold of sides) {
        // A crash with the phone banked and pulled, FLY AGAIN, and the phone brought back.
        for (const lock of [false, true]) for (const [bank, lean] of [[40, .8], [-40, .8], [50, .35], [-55, .5]]) {
          play(`${screen} at ${hold}, ${lock ? 'lock on' : 'page wide'}, crashed at ${bank} and ${lean}`, size, { angle: lock ? upright : hold, up: hold }, (p) => {
            p.enter(); p.run(2);
            p.move(mod(hold + bank), .3, lean); p.run(.2); p.again(); p.run(.1);
            p.move(hold, .3, .8); p.run(4);
            p.reads('FLY AGAIN keeps what is level');
          });
        }
        // RECENTRE on a phone held upright under the sideways picture, then banks, a phone turned end for end from there, the menu.
        for (const level of [mod(hold + 90), mod(hold - 90)]) {
          play(`${screen} at ${hold}, RECENTRE with the phone at ${level}`, size, { up: hold }, (p) => {
            // The page starts upright, so the first reading is what says which hold this is.
            p.enter(); p.run(1); const held = hold;
            p.holds('the first reading takes its hold', held);
            p.move(level); p.run(.3); p.touch.recentre(true); p.run(.5);
            for (const bank of [-60, -50, -30, 30, 50, 60]) {
              p.move(mod(level + bank)); p.run(2.5);
              p.holds('a bank after RECENTRE leaves the picture', held);
              p.reads('roll reads from where RECENTRE was pressed', -bank);
              p.move(level); p.run(.5);
              p.reads('roll reads from where RECENTRE was pressed');
            }
            p.input.paused = true;
            for (const bank of [-60, -30, 30, 60]) { p.move(mod(level + bank)); p.run(.5); p.holds('a lean while paused after RECENTRE leaves the picture', held); p.move(level); p.run(.2); }
            p.input.paused = false; p.run(.5); p.reads('a lean while paused after RECENTRE moves no level');
            p.move(mod(level + 180), .6); p.run(2);
            p.holds('turned end for end from where RECENTRE was pressed, the picture turns', mod(held + 180));
            p.reads('and level turns with the picture');
            p.input.paused = true; p.move(level, .6); p.run(.5); p.input.paused = false; p.run(.5);
            p.holds('turned end for end from where RECENTRE was pressed, the picture turns', held);
            p.reads('and level turns with the picture');
            p.menu(); p.move(mod(held + 180)); p.run(.5);
            p.holds('the start screen follows the way up after RECENTRE', mod(held + 180));
          });
        }
        // A second sortie from the menu, the first left with the page upright, and the phone turned wide again on the menu.
        play(`${screen} at ${hold}, second sortie`, size, { angle: hold, up: hold }, (p) => {
          p.enter(); p.run(2); p.input.paused = true; p.move(mod(hold - 90)); p.turnPage(upright); p.run(1);
          p.menu(); p.move(hold); p.turnPage(hold); p.run(2); p.enter(); p.run(.7);
          if (p.note()) p.fail('the portrait lock note says nothing of a turn before the sortie', 'said after ENTER');
          p.run(1); p.turnPage(upright); p.run(.2);
          if (!p.note()) p.fail('the next sortie is still told of the portrait lock', 'not said');
        });
        // FLY AGAIN with the phone lowered to upright: the page turns as it comes back, and only a turn after that is the lock's.
        play(`${screen} at ${hold}, FLY AGAIN with the phone lowered`, size, { angle: hold, up: hold }, (p) => {
          p.enter(); p.run(2); p.move(mod(hold - 90)); p.turnPage(upright); p.run(1); p.again(); p.run(1);
          p.move(mod(hold - 45), .15); p.turnPage(hold); p.move(hold, .15); p.run(.1);
          if (p.note()) p.fail('the portrait lock note says nothing of a turn before the sortie', 'said as the phone came back after FLY AGAIN');
          p.run(1); p.turnPage(upright); p.run(.2);
          if (!p.note()) p.fail('the next sortie is still told of the portrait lock', 'not said after FLY AGAIN');
        });
        // ENTER on an upright phone for a second sortie: the page turns as the phone comes round.
        play(`${screen} at ${hold}, second sortie entered upright`, size, { angle: hold, up: hold }, (p) => {
          p.enter(); p.run(2); p.menu(); p.move(mod(hold - 90)); p.turnPage(upright); p.run(1); p.enter(); p.run(.2);
          p.turnPage(hold); p.run(.1);
          if (p.note()) p.fail('the portrait lock note says nothing of a turn before the sortie', 'said as the phone came round');
        });
        // The phone leans otherwise on the menu than in the first sortie: ENTER takes it as it then is.
        play(`${screen} at ${hold}, second sortie leaning otherwise`, size, { angle: hold, up: hold }, (p) => {
          p.enter(); p.run(2); p.menu(); p.move(hold, .3, .5); p.run(1); p.enter(); p.run(3);
          p.reads('ENTER takes a new frame');
        });
        // The readings stop as the phone comes round to the picture, for as long as the page takes to turn or longer, and come back
        // from where the phone has got to, or from where it was on its way.
        for (const from of [mod(hold + 90), mod(hold - 90)]) for (const turns of [false, true]) for (const silent of [.3, .6, 1, 2]) for (const moved of [true, false]) {
          play(`${screen} at ${hold}, from ${from}, readings silent ${silent} s${turns ? ' as the page turns' : ''}, back ${moved ? 'moved on' : 'as they were'}`, size, { up: from }, (p) => {
            p.enter(); p.run(1);
            p.move(mod(from + .7 * (mod(hold - from + 180) - 180)), .35, .35); p.send(false); if (turns) p.turnPage(hold);
            p.run(silent);
            if (moved) p.move(hold, .05, .8);
            p.send(true);
            if (!moved) { p.run(.05); p.move(hold, .2, .8); }
            p.run(4);
            p.reads('a silence is not a lean kept still');
          });
        }
        // Paused just after the frame is taken, the phone laid down and taken up again.
        for (const late of [0, .2]) play(`${screen} at ${hold}, paused and laid down, resumed ${late} s before it is taken up`, size, { up: mod(hold - 90) }, (p) => {
          p.enter(); p.run(1); p.move(hold); p.run(.2); p.input.paused = true; p.move(hold, .3, .05); p.run(3);
          if (!late) p.move(hold, .3, .8);
          p.input.paused = false;
          if (late) { p.run(late); p.move(hold, .3, .8); }
          p.run(4);
          p.reads('a lean while paused is not taken');
        });
      }
      // Loaded between the two words of a turn, so that the pair of holds is the wrong one, and one reading before it is put right.
      play(`${screen}, loaded as the page turned, one reading`, size, { angle: mod(upright + 90), shaped: upright, up: sides[1] }, (p) => {
        p.sayAngle(upright); p.enter(); p.run(.1); p.send(false); p.run(3);
        p.holds('a new pair of holds takes the reading', sides[1]);
      });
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
    if (readings.includes(true)) scripted();
  } finally {
    stage.turns = false; stage.onchange = null; stage.listening = false;
    for (const [k, d] of Object.entries(saved)) { if (d) Object.defineProperty(globalThis, k, d); else delete globalThis[k]; }
  }
  return { runs, plays, broken, failed, examples, exempt };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const began = Date.now(), result = await sweep(path.resolve(process.argv[2] || path.join(path.dirname(fileURLToPath(import.meta.url)), '..')), { each: Number(process.argv[3]) || undefined });
  console.log(JSON.stringify(result, null, 1), `\n${((Date.now() - began) / 1000).toFixed(1)} s`);
  process.exit(result.broken ? 1 : 0);
}
