// The phone's pace and drawing size (src/pace.js), driven by a pretended clock and a pretended amount of work.
// Run: node tools/test_pace.mjs (chained from test_flight.mjs).
import assert from 'node:assert/strict';
import { DeskSizes, Pace, Sizes, WorkClock, refreshOf, SIZES } from '../src/pace.js';

const pass = (name, data = {}) => console.log('PASS', name, JSON.stringify(data));

// A screen and a phone: refreshes come at `rate`, and after a picture that takes `cost(size)` ms the next frame can start no
// sooner than the refresh after it is done. `whole` reports times in whole milliseconds, as one browser does.
function phone({ rate, cost = () => 5, seconds = 60, whole = false, pace = new Pace(), sizes = new Sizes(), change = null, read = true }) {
  let tick = 0, period = 1000 / rate, now = 0; const draws = [], steps = [];
  while (now < seconds * 1000) {
    if (change && now > change.at * 1000 && period !== 1000 / change.rate) period = 1000 / change.rate;
    now += period; const dt = pace.next(whole ? Math.floor(now) : now);
    if (!dt) continue;
    const ms = cost(sizes.size, now / 1000); draws.push({ at: now, dt, size: sizes.size, missed: pace.missed });
    if (read && ++tick % 15 === 0) sizes.work(ms);
    const before = sizes.size; if (sizes.next(pace.missed > 0, dt)) steps.push({ at: +(now / 1000).toFixed(1), from: before, to: sizes.size });
    // The refreshes that pass while the picture is still being made bring no frame.
    now += Math.floor(ms / period * .9999) * period;
  }
  return { draws, steps, pace, sizes };
}

// Every rate gives even draws, each standing for the time it was up.
for (const [rate, every] of [[30, 1], [60, 2], [80, 3], [90, 3], [120, 4], [144, 5]]) for (const whole of [false, true]) {
  const { draws, pace } = phone({ rate, whole, seconds: 20 }), gaps = new Set(draws.slice(1).map((d, i) => Math.round((d.at - draws[i].at) * rate / 1000)));
  assert.deepEqual([...gaps], [every], `${rate} a second is drawn every ${every}, not ${[...gaps]}`); assert.equal(pace.every, every);
  const flown = draws.reduce((s, d) => s + d.dt, 0), real = (draws.at(-1).at - draws[0].at) / 1000 + every / rate;
  assert(Math.abs(flown - real) / real < .005, `${rate}: ${flown} s flown in ${real}`);
  assert(Math.max(...draws.map((d) => d.dt)) - Math.min(...draws.map((d) => d.dt)) < 2e-4, 'each picture stands for the same time'); assert(draws.every((d) => !d.missed));
}
pass('30, 60, 80, 90, 120 and 144 refreshes a second each give even draws', { eighty: 80 / 3 });

{ // Two frames lost: the picture after them stands for all the time that went by, and is counted late once.
  const pace = new Pace(); let now = 0, dt = 0; for (let i = 0; i < 40; i++) pace.next(now += 1000 / 60);
  while (!(dt = pace.next(now += 1000 / 60))); pace.next(now += 1000 / 60); dt = pace.next(now += 3000 / 60);
  assert(Math.abs(dt - 4 / 60) < 1e-3, `${dt}`); assert.equal(pace.missed, 2); pass('missed refreshes are added to the picture that follows', { dt });
}
{ // A busy machine, whose refreshes come at anything from one to one and a half of the usual: a second is still a second.
  const pace = new Pace(); let now = 0, from = 0, flown = 0, k = 1; for (let i = 0; i < 3000; i++) { now += 1000 / 60 * (1 + .45 * ((k = k * 16807 % 2147483647) / 2147483647) ** 2); const dt = pace.next(now); if (dt) { if (from) flown += dt; else from = now; } }
  const real = (now - from) / 1000; assert(Math.abs(flown - real) / real < .01, `${flown} of ${real}`); pass('an uneven screen keeps the time', { flown, real });
}
{ const { draws } = phone({ rate: 60, seconds: 10, pace: new Pace({ cap: false }) }); assert(Math.abs(draws.at(-1).dt - 1 / 60) < 1e-4); pass('without the cap every refresh is drawn'); }
for (const [from, to] of [[60, 30], [30, 60], [60, 120], [120, 60]]) { // A phone that saves power, or stops saving it, in the middle of a flight.
  const { draws } = phone({ rate: from, change: { at: 10, rate: to }, seconds: 30 }), late = draws.filter((d) => d.at > 13000);
  const flown = late.slice(1).reduce((s, d) => s + d.dt, 0), real = (late.at(-1).at - late[0].at) / 1000; assert(Math.abs(flown - real) / real < .02, `${from} to ${to}: ${flown} of ${real}`);
}
pass('a screen that changes its rate is noticed, and time stays true');
assert(Math.abs(1 / refreshOf(Array.from({ length: 60 }, (_, i) => Math.floor((i + 1) * 1000 / 60) - Math.floor(i * 1000 / 60))) - 60) < .3); pass('whole milliseconds average out');

// ---- the drawing size
{ const { steps, sizes } = phone({ rate: 60, cost: () => 12, seconds: 120 }); assert.deepEqual(steps, []); assert.equal(sizes.size, 1.5); pass('light work keeps the largest size'); }
{ // 30 ms at the largest size, falling with the pixels.
  const { steps, sizes, draws } = phone({ rate: 60, cost: (s) => 30 * (s / 1.5) ** 2, seconds: 600 });
  assert(steps[0].from === 1.5 && steps[0].to === 1.3 && steps[0].at < 12, JSON.stringify(steps)); assert(steps.length <= 4, `it swings: ${JSON.stringify(steps)}`);
  assert.notEqual(sizes.size, 1.5); assert(new Set(draws.slice(-3000).map((d) => d.size)).size === 1); pass('heavy work goes down and does not swing', { steps });
}
{ // Heavy for half a minute, as in cloud, then light again.
  const { steps, sizes } = phone({ rate: 60, cost: (s, t) => (t > 10 && t < 40 ? 38 : 14) * (s / 1.5) ** 2, seconds: 200 });
  assert(Math.min(...steps.map((s) => s.to)) < 1.5); assert.equal(sizes.size, 1.5, JSON.stringify(steps)); pass('it comes back when the work does', { steps });
}
{ // No readings to be had: the late draws alone decide.
  const { steps } = phone({ rate: 60, cost: (s) => (s > 1.2 ? 40 : 15), seconds: 60, read: false }); assert.equal(steps[1].to, 1.15, JSON.stringify(steps)); pass('late draws alone are enough to go down', { steps }); }
for (const rate of [30, 60, 80, 120]) for (let ms = 10; ms <= 60; ms += 2.5) { // Whatever the work, it settles.
  const { steps } = phone({ rate, cost: (s) => ms * (s / 1.5) ** 2, seconds: 900 }); for (let i = 1; i < steps.length; i++) assert(steps[i].at - steps[i - 1].at >= 3.9, 'at least four seconds apart');
  assert(steps.every((s) => s.at < 500), `${rate} at ${ms} ms still moves: ${JSON.stringify(steps.slice(-3))}`); assert(steps.length <= 12);
}
pass('no amount of work leaves it swinging between two sizes');
assert.deepEqual(new Sizes({ most: 1 }).list, [1]); assert.deepEqual(new Sizes({ hold: 1.5 }).list, [1.5]); assert.deepEqual(new Sizes({ most: 3 }).list, SIZES); pass('a size can be held, and none is larger than the screen');

// ---- the desktop's drawing size: a screen drawn to on every refresh, and `hitch` in so many frames held up by something other than the picture
function desk({ rate = 60, cost, seconds = 120, hitch = 0, read = true, most = 1, arriving = () => false, restart = null }) {
  const sizes = new DeskSizes({ most }), period = 1000 / rate, steps = [], spent = {}; let now = 0, gap = period, n = 0;
  while (now < seconds * 1000) {
    const from = sizes.size; if (restart && now >= restart * 1000) { sizes.again?.(); restart = null; } if (sizes.next(gap / 1000, arriving(now / 1000))) steps.push({ at: +(now / 1000).toFixed(1), from, to: sizes.size });
    const ms = cost(sizes.size, now / 1000); if (read && ++n % 15 === 0) sizes.work(ms); else if (!read) n++;
    gap = Math.max(1, Math.ceil(ms / period - 1e-6)) * period + (hitch && n % hitch === 0 ? 40 : 0); now += gap; spent[sizes.size] = (spent[sizes.size] || 0) + gap / 1000;
  }
  return { steps, sizes, spent };
}
assert.deepEqual(new DeskSizes({ most: 1 }).list, [1, .9, .81, .75]); assert.deepEqual(new DeskSizes({ most: .7 }).list, [.7]); assert.deepEqual(new DeskSizes({ hold: 1 }).list, [1]);
for (const rate of [60, 75, 120, 144]) for (const ms of [5, 11, 14.5, 16.5]) for (const hitch of [0, 20, 7]) assert.deepEqual(desk({ rate, cost: () => ms, hitch, seconds: 300 }).steps, [], `${ms} ms at ${rate} with a hitch in ${hitch}`);
pass('a desktop whose work fits a sixtieth never changes its size, whatever else holds a frame up');
{ // As played on a card that keeps up: the readings hold the wait behind the frame before, one frame in twelve comes late, and a smaller picture changes neither.
  const play = (from) => { const s = new DeskSizes(), reads = [17, 29, 18, 33, 14, 18, 31, 27]; s.at = from; s.clear(); for (let i = 1; i < 14000; i++) { s.next(i % 12 ? 1 / 60 : .0236); if (i % 15 === 0) s.work(reads[i / 15 % 8]); } return s.size; };
  assert.equal(play(0), 1); assert.equal(play(3), 1); pass('a card that keeps up is not taken for one that is behind, however long its work reads, and gets its size back'); }
{ const { steps, sizes, spent } = desk({ cost: (s) => 4 + 17 * s * s, seconds: 600 }); assert.equal(steps[0].to, .9); assert(steps[0].at < 12); assert.equal(sizes.size, .9); assert(spent[1] < 45 && steps.length <= 11, JSON.stringify(steps)); pass('a little behind takes one step, and tries the size above ever more seldom', { steps: steps.map((s) => s.at), spent }); }
{ const { steps, sizes } = desk({ cost: (s) => 45 * s * s, seconds: 60 }); assert.equal(steps[0].to, .81); assert.equal(sizes.size, .75); pass('a long way behind takes two at once', { steps }); }
{ const { steps, sizes } = desk({ cost: (s, t) => (t > 10 && t < 40 ? 24 : 9) * s * s, seconds: 200 }); assert(Math.min(...steps.map((s) => s.to)) < 1); assert.equal(sizes.size, 1, JSON.stringify(steps)); pass('it comes back when the work does', { steps }); }
{ const { steps } = desk({ cost: (s) => 30 * s * s, read: false, seconds: 60 }); assert(steps[0].to === .9); assert.deepEqual(desk({ cost: () => 12, read: false, hitch: 10 }).steps, []); pass('late frames decide only where the work cannot be read, and only when there are many'); }
for (const rate of [60, 144]) for (let ms = 10; ms <= 60; ms += 2.5) { const { steps } = desk({ rate, cost: (s) => ms * s * s, seconds: 900, most: 1.5 }); assert(steps.length <= 24 && steps.filter((s) => s.at > 500).length <= 4, `${rate} at ${ms}: ${JSON.stringify(steps)}`); }
pass('and it settles whatever the work');
{ // A machine kept busy by something else for a while, twice: the readings and the gaps are both long, and nothing is left of it afterwards.
  const busy = (t) => (t > 20 && t < 26) || (t > 90 && t < 96), { steps, sizes, spent } = desk({ cost: (s, t) => busy(t) ? 34 : 9, seconds: 300 }), back = steps.at(-1);
  assert(steps.some((s) => s.to < 1), 'it was behind'); assert.equal(sizes.size, 1, JSON.stringify(steps)); assert(back.at < 190, JSON.stringify(steps)); assert(spent[1] > 180, JSON.stringify(spent)); pass('two busy spells do not cost the size for good', { steps }); }
{ // The first seconds after the start, while files arrive: long frames there are not judged, but a card that is behind all along still is, and files that never come do not hide it.
  const start = (t) => (t < 9 ? 30 : 9); assert.deepEqual(desk({ cost: (s, t) => start(t), arriving: (t) => t < 9.5, seconds: 60 }).steps, []);
  const { steps } = desk({ cost: (s) => 45 * s * s, arriving: () => true, seconds: 60 }); assert(steps.length && steps[0].at > 14 && steps[0].at < 22, JSON.stringify(steps)); pass('the first seconds are not judged, and no longer than that', { steps }); }
{ // A new sortie: the opening is let pass again and what failed before is forgotten.
  const s = new DeskSizes(); s.failed[0] = 4; s.at = 1; s.again(); assert.equal(s.failed[0], 0); assert.equal(s.size, .9);
  const { steps } = desk({ cost: (z, t) => (t > 60 && t < 64 ? 34 : 9), restart: 60, seconds: 90 }); assert.deepEqual(steps, []); pass('a new sortie begins afresh'); }

// ---- every drop is a trial. Frames here take what they take or are held to whole refreshes (`whole`), the work wavers, and the readings are one to three gaps long, as played.
function trial({ rate = 60, whole = false, ms, seconds, hitch = 0, most = 1, seed = 1, wobble = .12, restart = null }) {
  const sizes = new DeskSizes({ most }), period = 1000 / rate, steps = [], frames = []; let now = 0, gap = period, n = 0, k = seed, below = 0; const some = () => (k = k * 16807 % 2147483647) / 2147483647;
  while (now < seconds * 1000) {
    const from = sizes.size, at = +(now / 1000).toFixed(1); if (restart && now >= restart * 1000) { sizes.again(); restart = null; } if (sizes.next(gap / 1000)) steps.push({ at, from, to: sizes.size });
    const took = ms(sizes.size, now / 1000) * (1 - wobble / 2 + wobble * some()); gap = (whole ? Math.max(1, Math.ceil(took / period - 1e-6)) * period : Math.max(period, took)) + (hitch && ++n % hitch === 0 ? 40 : 0);
    if (frames.length % 15 === 14) sizes.work(gap * (1 + 2 * some())); now += gap; frames.push({ at: now / 1000, gap, size: sizes.size }); if (sizes.size < most) below += gap / 1000;
  }
  return { steps, frames, below, size: sizes.size, last: steps.at(-1)?.at ?? 0 };
}
const card = (full) => (s) => full * (.15 + .85 * s * s), within = (from, to) => (t) => t > from && t < to, light = card(9);
{ // The page's own script is slow, at any size, for two to fourteen seconds. The longest waits come of a spell that ends just as a size is being tried.
  const back = [], below = []; for (const rate of [60, 75, 120, 144]) for (const whole of [false, true]) for (const hitch of [0, 41]) for (let long = 2; long <= 14; long += .5) for (const seed of [1, 2, 3]) {
    const busy = within(20, 20 + long), r = trial({ rate, whole, hitch, seed, seconds: 80, ms: (s, t) => (busy(t) ? 34 : light(s)) }); assert.equal(r.size, 1, `${long} s at ${rate}: ${JSON.stringify(r.steps)}`); back.push(Math.max(0, r.last - 20 - long)); below.push(r.below);
  }
  for (const l of [back, below]) l.sort((a, b) => a - b); const nine = (l) => l[Math.floor(l.length * .9)];
  assert(back.at(-1) < 9 && nine(back) < 3, `back after ${nine(back)} and ${back.at(-1)} s`); assert(below.at(-1) < 9 && nine(below) < 5, `below for ${nine(below)} and ${below.at(-1)} s`);
  pass('a busy page has its full size again within seconds, and is seldom below it', { spells: back.length, back: [nine(back), back.at(-1)], below: [nine(below), below.at(-1)] });
}
{ const { steps, below, size } = trial({ seconds: 200, ms: (s, t) => (t > 20 && t < 140 ? 34 : light(s)) }); assert.equal(size, 1, JSON.stringify(steps)); assert(below < 6 && steps.length <= 6, JSON.stringify(steps)); pass('a page busy for two minutes is tried twice and otherwise left at full size', { below, steps: steps.map((s) => s.at) }); }
{ // Two busy spells, from one to fifteen seconds apart.
  let longest = 0; for (const rest of [1, 2, 3, 5, 8, 15]) for (let long = 3; long <= 9; long += .5) {
    const one = within(20, 20 + long), two = within(20 + long + rest, 20 + 2 * long + rest), r = trial({ seconds: 100, ms: (s, t) => (one(t) || two(t) ? 34 : light(s)) }), back = r.last - 20 - 2 * long - rest;
    assert(r.size === 1 && back < 9 && r.below < 12, `${long} s, ${rest} apart: ${JSON.stringify(r.steps)}`); longest = Math.max(longest, back);
  }
  pass('two busy spells close together are both got over within seconds', { longest });
}
{ // The card is what is slow: it ends at a smaller size with more frames than at full size, and each try upwards that fails is over in a second or so.
  const seen = {}; for (const rate of [60, 144]) for (const full of [23, 26, 28, 32, 36, 45, 60]) {
    const { steps, frames, size } = trial({ rate, seconds: 400, ms: card(full) }), end = frames.filter((f) => f.at > 200), mean = end.reduce((a, f) => a + f.gap, 0) / end.length, name = `${full} ms at ${rate}: ${JSON.stringify(steps)}`;
    for (let i = 1; i < steps.length; i++) if (steps[i - 1].to > steps[i - 1].from && steps[i].to < steps[i].from) assert(steps[i].at - steps[i - 1].at < 1.6, `a failed try too long, ${name}`);
    assert(size < 1 && mean < .87 * full, name); assert(steps.length <= 16 && steps.filter((s) => s.at > 200).length <= 2, name); seen[full] = size;
  }
  pass('a card truly behind settles at a smaller size, and a try that fails is short', seen);
}
for (const full of [130, 360]) { // A card so slow that every frame takes over a tenth of a second.
  const { steps, frames, size } = trial({ seconds: 600, ms: card(full) }), end = frames.filter((f) => f.at > 300), mean = end.reduce((a, f) => a + f.gap, 0) / end.length;
  assert(size === .75 && mean < .7 * full && steps.length <= 6, `${full} ms: ${JSON.stringify(steps)}`); pass('a card a very long way behind gets the smallest size', { full, mean });
}
{ // The card is behind only for a while: the early try gives the size back after a short one, and the usual climb after the rest.
  const back = [], short = []; for (const full of [26, 32, 40]) for (let long = 4; long <= 60; long += 4) { const r = trial({ seconds: long + 200, seed: long, ms: (s, t) => (t > 20 && t < 20 + long ? card(full)(s) : light(s)) }); assert.equal(r.size, 1, `${full} ms for ${long} s: ${JSON.stringify(r.steps)}`); (long <= 8 ? short : back).push(Math.max(0, r.last - 20 - long)); }
  back.sort((a, b) => a - b); const middle = back[back.length >> 1]; assert(Math.max(...short) < 8, `back after ${short} s`); assert(middle < 35, `back after ${middle} s`); pass('a card behind only for a while gets its size back', { short: Math.max(...short), middle, longest: back.at(-1) });
}
{ // The card falls behind while the page is busy, so the frames come no slower for it: the drop that was refused is tried again in time.
  const { steps, size, frames } = trial({ seconds: 200, ms: (s, t) => (t < 20 ? light(s) : Math.max(t < 45 ? 34 : 0, card(34)(s))) }), end = frames.filter((f) => f.at > 150);
  assert(steps[2]?.to === 1 && size < 1, JSON.stringify(steps)); assert(end.reduce((a, f) => a + f.gap, 0) / end.length < 25); pass('a refused drop is not refused for good', { steps });
}
{ const { steps } = trial({ seconds: 60, restart: 23, ms: (s, t) => (t > 20 && t < 23 ? 34 : light(s)) }); assert(steps.length === 2 && steps[0].at < 23 && steps[1].to === 1 && steps[1].at < 23.2, JSON.stringify(steps)); pass('a new sortie ends a trial at the size it began from', { steps }); }
{ // A card on the edge of a size, where chance alone brings late frames now and then.
  let most = 0; for (const whole of [false, true]) for (let full = 20; full <= 36; full++) for (const seed of [1, 5]) most = Math.max(most, trial({ whole, seed, most: 1.5, seconds: 900, ms: card(full) }).steps.length); assert(most <= 36, `${most} steps`); pass('and one on the edge of a size is not sent up and down', { most }); }

{ // Ten minutes over town and sea by turns, or under a load that swells and falls, on a card at the edge of keeping up: the size may follow, but not in bursts that can be seen.
  const loads = { 'turns of 12 s': (full, t) => (t % 24 < 12 ? full : full / 2), 'turns of 40 s': (full, t) => (t % 80 < 40 ? full : full / 2), 'a slow swell': (full, t) => full * (1 + .25 * Math.sin(t / 9)), steady: (full) => full };
  let minute = 0, most = 0, runs = 0, all = 0; for (const [name, load] of Object.entries(loads)) for (const rate of [60, 75, 120, 144]) for (const whole of [false, true]) for (const wobble of [.12, .4]) for (const full of [19, 22, 28, 38]) {
    const { steps } = trial({ rate, whole, wobble, seed: 11, seconds: 600, ms: (s, t) => card(load(full, t))(s) }), said = `${name}, ${full} ms at ${rate}, whole ${whole}, wobble ${wobble}: ${steps.map((s) => `${s.at}:${s.to}`)}`;
    const worst = Math.max(0, ...steps.map((a) => steps.filter((b) => b.at >= a.at && b.at < a.at + 60).length)); assert(worst <= 9 && steps.length <= 26, `${worst} in a minute, ${steps.length} in all, ${said}`); minute = Math.max(minute, worst); most = Math.max(most, steps.length); all += steps.length; runs++;
  }
  pass('a load that keeps changing does not pump the size', { runs, minute, most, mean: +(all / runs).toFixed(1) });
}

{ // The fence: pretended, signalled 18 ms after it is laid.
  let laid = 0, freed = 0, at = 0; const seen = [], real = [], gl = { ALREADY_SIGNALED: 1, TIMEOUT_EXPIRED: 2, CONDITION_SATISFIED: 3, WAIT_FAILED: 4, isContextLost: () => false, fenceSync() { laid++; at = performance.now(); return {}; }, flush() {}, deleteSync() { freed++; }, clientWaitSync: () => (performance.now() - at > 18 ? 3 : 2) };
  const work = new WorkClock(gl, (ms) => { seen.push(ms); real.push(performance.now() - at);  /* a busy machine is late to ask */ }); for (let i = 0; i < 31; i++) { work.begin(); work.end(); await new Promise((r) => setTimeout(r, i % 15 ? 0 : 40)); }
  assert.equal(laid, 2); assert.equal(freed, 2); assert(seen.every((ms, i) => ms >= 18 && ms < real[i] + 2), `${seen} against ${real}`);
  gl.clientWaitSync = () => 4; const count = seen.length; for (let i = 0; i < 90; i++) { work.begin(); work.end(); await new Promise((r) => setTimeout(r, 0)); }
  assert.equal(seen.length, count); assert.equal(laid, 5); work.bell.port1.close(); pass('one draw in fifteen is timed, and a fence that cannot be read is given up', { ms: seen.map(Math.round) });
}

// Exercise the same sequence as the live loop, including idle, acceleration and falling back.
for (const hz of [60, 90, 120, 144]) {
  const pace = new Pace(), sizes = new Sizes(), normal = Math.round(hz / 30);
  let time = 0, flown = 0, draws = 0;
  function play(seconds, active, ms) {
    const begin = draws;
    for (let i = 0; i < hz * seconds; i++) {
      const dt = pace.next(time += 1000 / hz);
      if (!dt) continue;
      draws++; flown += dt;
      pace.budget(active, sizes, dt);
      if (active && !pace.boost) sizes.next(pace.missed > 0, dt);
      if (active && draws % 15 === 0) sizes.work(ms);
    }
    return (draws - begin) / seconds;
  }
  const idle = play(3, false, 0); assert(idle <= 16);
  play(10, true, 5);
  const rate = play(3, true, 5);
  assert(pace.boost && Math.abs(rate - hz / Math.ceil(hz / 61)) < 1);
  play(1, true, 36);
  assert(!pace.boost && pace.every === normal && sizes.size === 1.5);
  play(12, true, 5); assert(!pace.boost);
  assert(Math.abs(flown - time / 1000) < .65);
  pass('idle savings and faster flight with headroom, then fallback before resizing', { hz, idle, rate });
}
{
  const pace = new Pace(), sizes = new Sizes();
  for (let i = 0; i < 500; i++) pace.budget(true, sizes, 1 / 30);
  assert(!pace.boost);
  sizes.works = Array(8).fill(5); sizes.at = 1;
  for (let i = 0; i < 500; i++) pace.budget(true, sizes, 1 / 30);
  assert(!pace.boost);
  pass('no faster cadence with missing timings or reduced resolution');
}

{
  const pace = new Pace(), sizes = new Sizes();
  sizes.works = [17, 18, 16, 21, 17, 18, 16, 20];
  for (let i = 0; i < 100; i++) pace.budget(true, sizes, 1 / 30);
  assert.equal(pace.every, 1);
  for (const missed of [1, 0, 1, 0, 1]) {
    pace.missed = missed;
    pace.budget(true, sizes, 1 / 60);
  }
  assert.equal(pace.every, 2);
  assert.equal(sizes.size, 1.5);
  assert(pace.rest > 29);
  pass('a faster trial falls back on missed frames before changing resolution');
}

// ---- a screen that drops to a whole fraction of its rate in flight, in the game's own order: every gap is a whole number of old refreshes
function live({ parts, every = 15 }) {
  const pace = new Pace(), sizes = new Sizes(), draws = [], cuts = []; let now = 0, n = 0;
  for (const { hz, seconds, ms = 3, read = ms, uneven = false } of parts) for (let i = 0, end = now + seconds * 1000; now < end; i++) {
    now += (uneven && i % 3 ? 2 : 1) * 1000 / hz; const dt = pace.next(now); if (!dt) continue;
    pace.budget(true, sizes, dt); draws.push({ at: now, dt, late: pace.missed > 0 });
    if (!pace.boost && sizes.next(pace.missed > 0, dt)) cuts.push(sizes.size); if (read !== null && ++n % every === 0) sizes.work(read);
  }
  const from = (t) => draws.filter((d) => d.at > t * 1000); return { pace, sizes, draws, cuts, from };
}
const ratios = [[90, 45], [144, 72], [144, 48], [120, 40], [80, 40], [60, 30], [120, 60], [120, 30], [90, 30]];
for (const warm of [2, 6, 12]) for (const [hz, to] of ratios) { // Before the faster cadence is on, and after.
  const { pace, sizes, cuts, from } = live({ parts: [{ hz, seconds: warm }, { hz: to, seconds: 60 }] }), name = `${hz} to ${to} after ${warm} s`, late = from(warm + 50), all = from(warm);
  assert.deepEqual(cuts, [], `${name}: the size was cut`); assert.equal(sizes.size, 1.5); assert(Math.abs(1 / pace.refresh - to) < .5, `${name}: ${1 / pace.refresh} believed`); assert(late.every((d) => !d.late), name);
  assert.equal(new Set(late.slice(1).map((d, i) => Math.round((d.at - late[i].at) * to / 1000))).size, 1, `${name}: uneven draws`);
  const flown = all.slice(1).reduce((s, d) => s + d.dt, 0), real = (all.at(-1).at - all[0].at) / 1000; assert(Math.abs(flown - real) / real < .01, `${name}: ${flown} s flown in ${real}`);
  assert(all.slice(1).every((d, i) => d.at - all[i].at < 101), `${name}: a picture was held back while the rate was counted`);
}
pass('a screen that drops to a whole fraction of its rate keeps its size, with even draws and true time', { pairs: ratios.length });
for (const [hz, to] of [[90, 45], [144, 72], [144, 48], [120, 40], [80, 40]]) {
  assert(live({ parts: [{ hz, seconds: 2 }, { hz: to, seconds: 12, ms: 40 }] }).sizes.size < 1.5, `${hz} to ${to}: 40 ms of work is too much, not a slower screen`);
  assert(live({ parts: [{ hz, seconds: 2, read: null }, { hz: to, seconds: 12, read: null }] }).sizes.size < 1.5, `${hz} to ${to}: with nothing read, late draws decide`);
}
pass('the same gaps from too much work, or with nothing read, still bring the size down');
{ // Something beside the picture holds the page up: the readings are low, the gaps uneven, and draws come late.
  assert(live({ parts: [{ hz: 90, seconds: 2 }, { hz: 45, seconds: 20, uneven: true }] }).sizes.size < 1.5); pass('low readings alone are no proof of room');
}
for (const seconds of [.3, .7]) { const { pace, sizes, from } = live({ parts: [{ hz: 90, seconds: 6 }, { hz: 45, seconds }, { hz: 90, seconds: 10 }] }); assert(Math.abs(1 / pace.refresh - 90) < 1); assert.equal(sizes.size, 1.5); assert(from(8 + seconds).every((d) => !d.late)); }
{ const { pace, sizes } = live({ parts: [{ hz: 90, seconds: 4 }, { hz: 45, seconds: 20 }, { hz: 90, seconds: 20 }] }); assert(Math.abs(1 / pace.refresh - 90) < 1, `${1 / pace.refresh}`); assert.equal(sizes.size, 1.5); }
pass('a few slow frames are no new rate, and a screen that speeds up again is noticed');
for (const make of [() => new Sizes(), () => new DeskSizes()]) { // What is known of the size goes back exactly, whatever came between.
  const s = make(); for (let i = 0; i < 400; i++) { s.work(9); s instanceof DeskSizes ? s.next(1 / 60) : s.next(false, 1 / 30); } const was = JSON.stringify(s), back = s.keep();
  s.again(); let least = 9; for (let i = 0; i < 3000; i++) { s.work(60); s instanceof DeskSizes ? s.next(1 / 12) : s.next(true, 1 / 30); least = Math.min(least, s.size); } assert(least < s.list[0]); assert.notEqual(JSON.stringify(s), was); back(); assert.equal(JSON.stringify(s), was);
}
pass('the size and all that was tried can be put by and taken up again');
