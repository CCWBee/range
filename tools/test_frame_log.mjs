// The sums of tools/frame_log.mjs on made-up frames. Each sum is then broken on purpose, in a copy, and the same tests must fail on it.
// Run: node tools/test_frame_log.mjs (chained from test_flight.mjs).
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import * as real from './frame_log.mjs';

const SIXTIETH = 1000 / 60;
// A made-up run: each frame is [gap, { phase, flags, scale, every }]. The clock runs on by the gaps.
function made(sums, frames, rest = {}) {
  const columns = { t: [], gap: [], scale: [], phase: [], flags: [], every: [] }; let t = 0;
  for (const [gap, { phase = 'gun', flags = 0, scale = 1, every = 1 } = {}] of frames) {
    t += gap; columns.t.push(t); columns.gap.push(gap); columns.scale.push(scale); columns.phase.push(sums.PHASES.indexOf(phase)); columns.flags.push(flags); columns.every.push(every);
  }
  return { version: 'new', pair: 1, start: 'cold', tier: 'desktop', card: 'ANGLE (Maker, Card Nine Direct3D11 vs_5_0, D3D11)', refresh: SIXTIETH, uses: {}, events: [], frames: columns, ...rest };
}
const even = (n, gap = SIXTIETH, of = {}) => Array.from({ length: n }, () => [gap, of]);
const row = (sums, runs, name) => sums.rowsOf(runs).find((r) => r.name === name);
const close = (a, b, say) => assert(Math.abs(a - b) < 1e-6, `${say}: ${a} is not ${b}`);

// A minute of play: every frame the same, or two by turns, with or without one of them standing for a stop.
const minute = (sums, gaps, { every = 1, stop = 0 } = {}) => {
  const n = Math.round(60000 * gaps.length / gaps.reduce((a, b) => a + b, 0)), frames = Array.from({ length: n }, (_, i) => [gaps[i % gaps.length], { every }]);
  if (stop) frames[n >> 1] = [stop, { every }];
  return row(sums, [made(sums, frames)], 'gun');
};
// Hitch excess, whole deficit, behind and stops, to the ms.
const lost = (r) => [r.hitch, r.deficit, r.behind, r.stops].map((v) => Math.round(v) + 0);
const MINUTES = {
  'constant 20 is behind by what it is slow': [[20], {}, [0, 10000, 10000, 0]],
  'constant 24 is behind, though no frame of it is a hitch': [[24], {}, [0, 18333, 18333, 0]],
  'constant 25 is behind and all hitches': [[25], {}, [20000, 20000, 20000, 0]],
  '8.3 and 25 in turns are hitches that lose no time': [[SIXTIETH / 2, 25], {}, [15000, 0, 0, 0]],
  'on time with one stop of 800 loses it to stops': [[SIXTIETH], { stop: 800 }, [783, 783, 0, 783]],
  'constant 24 with one stop of 800 keeps the two apart': [[24], { stop: 800 }, [783, 19109, 18326, 783]],
  'constant 33.3 at two refreshes loses nothing': [[2 * SIXTIETH], { every: 2 }, [0, 0, 0, 0]],
  'constant 48 at two refreshes is behind': [[48], { every: 2 }, [0, 18333, 18333, 0]],
  'constant 50 at two refreshes is behind and all hitches': [[50], { every: 2 }, [20000, 20000, 20000, 0]],
};

const TESTS = {
  ...Object.fromEntries(Object.entries(MINUTES).map(([name, [gaps, how, want]]) => [name, (sums) => assert.deepEqual(lost(minute(sums, gaps, how)), want, name)])),
  'jitter alone gives no hitch excess and next to nothing behind'(sums) {
    // Each gap up to so many ms either side of a sixtieth, from a fixed seed.
    for (const [either, least, most] of [[1, 40, 200], [4, 200, 700]]) {
      let seed = 7; const chance = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
      const r = row(sums, [made(sums, Array.from({ length: 3600 }, () => [SIXTIETH + either * (2 * chance() - 1)]))], 'gun');
      assert.equal(r.hitch, 0); assert.equal(r.stops, 0); assert(r.behindMin > least && r.behindMin < most, `${either} ms either way left ${r.behindMin} behind`);
    }
  },
  'a single 800 ms stop is one worst frame and the right stops'(sums) {
    const frames = even(599); frames.splice(300, 0, [800, {}]);
    const r = row(sums, [made(sums, frames)], 'gun');
    close(r.worst, 800, 'worst'); close(r.stops, 800 - SIXTIETH, 'stops'); close(r.stopsMin, (800 - SIXTIETH) * 60000 / (599 * SIXTIETH + 800), 'a minute'); assert.equal(Math.round(r.behind), 0);
    assert.deepEqual([r.over22, r.over33, r.over50, r.over100], [1, 1, 1, 1]); close(r.p99, SIXTIETH, 'the 99th');
  },
  'a long frame is a stop only where it is out of step with its second'(sums) {
    // Short of two and a half budgets is not a stop, and a second of frames all as long is being slow.
    const near = row(sums, [made(sums, [...even(100), [40, {}], ...even(100)])], 'gun'); assert.equal(near.stops, 0);
    const slow = row(sums, [made(sums, even(100, 100))], 'gun'); assert.equal(slow.stops, 0); close(slow.behind, 100 * (100 - SIXTIETH), 'all behind');
    // A stop of more than a second is still a stop, with the frames after it for its neighbours.
    const long = row(sums, [made(sums, [[2000, {}], ...even(100)])], 'gun'); close(long.stops, 2000 - SIXTIETH, 'a long stop');
  },
  'late in one stretch does not cancel early in another'(sums) {
    // Ten late frames of the gun, a bomb between, ten early frames of the gun: two stretches.
    const frames = [...even(10, 20), ...even(5, 20, { phase: 'bomb' }), ...even(10, SIXTIETH * 2 - 20)];
    close(row(sums, [made(sums, frames)], 'gun').behind, 10 * (20 - SIXTIETH), 'behind');
  },
  'the percentiles are times that were seen'(sums) {
    const frames = Array.from({ length: 400 }, (_, i) => [i + 1]), r = row(sums, [made(sums, frames)], 'gun');
    assert.deepEqual([r.p50, r.p75, r.p95, r.p99, r.worst, r.frames], [200, 300, 380, 396, 400, 400]);
    assert.deepEqual([r.over22, r.over33, r.over50, r.over100], [378, 367, 350, 300]);
  },
  'under 300 frames there is no 99th percentile, and the five longest stand in its place'(sums) {
    const r = row(sums, [made(sums, Array.from({ length: 120 }, (_, i) => [i + 1]))], 'gun');
    assert.equal(r.p99, null); assert.deepEqual(r.longest, [120, 119, 118, 117, 116]); assert.equal(r.frames, 120);
    const full = row(sums, [made(sums, even(300))], 'gun'); assert.notEqual(full.p99, null); assert.equal(full.longest, null);
    assert.match(sums.tables([made(sums, even(120, 20))]).join('\n'), /120 frames, five longest: 20\.0 20\.0 20\.0 20\.0 20\.0/);
  },
  'paused, hidden and lost frames change nothing'(sums) {
    const frames = even(400, SIXTIETH, {}), noisy = [...frames];
    for (const flags of [sums.FLAG.paused, sums.FLAG.hidden, sums.FLAG.lost]) noisy.splice(100, 0, [5000, { flags }], [5000, { flags: flags | sums.FLAG.view }]);
    assert.deepEqual(sums.rowsOf([made(sums, noisy)]), sums.rowsOf([made(sums, frames)]));
  },
  'a phone drawing evenly every 33.3 ms loses nothing'(sums) {
    const r = row(sums, [made(sums, even(400, 2 * SIXTIETH, { every: 2 }), { tier: 'phone' })], 'gun');
    assert.deepEqual(lost(r), [0, 0, 0, 0]); close(r.budget, 2 * SIXTIETH, 'budget');
    // The same frames where one refresh was meant have lost half their time.
    close(row(sums, [made(sums, even(400, 2 * SIXTIETH))], 'gun').behind, 400 * SIXTIETH, 'one refresh meant');
  },
  'two versions at different scales give no verdict'(sums) {
    const at = (version, pair, scale, gap) => made(sums, even(400, gap, { scale }), { version, pair });
    const apart = sums.compare([at('old', 1, 1, 20), at('old', 2, 1, 20)], [at('new', 1, .9, 17), at('new', 2, .9, 17)]).find((r) => r.name === 'gun');
    assert.equal(apart.like, false); assert.equal(apart.verdict, null);
    assert.match(sums.tables([at('old', 1, 1, 20), at('new', 1, .9, 17)]).join('\n'), /gun\n.*\n.*\n\s+NOT LIKE FOR LIKE/);
    const near = sums.compare([at('old', 1, 1, 20), at('old', 2, 1, 20)], [at('new', 1, .99, 17), at('new', 2, .99, 17)]).find((r) => r.name === 'gun');
    assert.equal(near.like, true); assert.equal(near.pairs, 2); assert.equal(near.verdict.p99, 'new lower in every pair');
  },
  'a lead needs every pair to lean the same way'(sums) {
    const at = (version, pair, gap) => made(sums, even(100, gap), { version, pair });
    const row = sums.compare([at('old', 1, 30), at('old', 2, 30)], [at('new', 1, 40), at('new', 2, 20)]).find((r) => r.name === 'gun');
    assert.equal(row.verdict.p75, 'mixed'); assert.equal(row.verdict.worst, 'mixed'); assert.equal(row.verdict.lost, 'mixed'); assert.equal(row.verdict.p99, undefined);
  },
  'the verdict and the ranking go by behind and stops, not by hitches'(sums) {
    // Old hitches on every other frame and loses no time; new is a little slow all the time.
    const turns = (n, of) => Array.from({ length: n }, (_, i) => [i % 2 ? 25 : SIXTIETH / 2, of]);
    const old = made(sums, turns(600, {}), { version: 'old' }), fresh = made(sums, even(600, 20));
    assert.equal(sums.compare([old], [fresh]).find((r) => r.name === 'gun').verdict.lost, 'new higher in every pair');
    const lines = sums.tables([made(sums, [...even(300, 20, { phase: 'bomb' }), ...turns(300, { phase: 'gun' })])]), first = lines.indexOf('cold start, ranked by behind and stops together, in all:');
    assert.match(lines[first + 2], / 1\. bomb /);
  },
  'the two seconds after a first use are their own row, beside the rest'(sums) {
    // A second of climbing, then the gun: 100 ms frames for three seconds, the first use one second in.
    const frames = [...even(10, 100, { phase: 'climb' }), ...even(30, 100)], run = made(sums, frames, { uses: { gun: 1050 } });
    // The last of them begins inside the two seconds and ends after them.
    assert.equal(row(sums, [run], 'gun · first use').frames, 21); assert.equal(row(sums, [run], 'gun · rest').frames, 9);
    assert.equal(row(sums, [run], 'gun').frames, 30); assert.equal(row(sums, [run], 'climb').frames, 10);
  },
  'explosions: the first apart from the later ones'(sums) {
    const run = made(sums, even(100, 100), { uses: { explosion: [50, 5050] } });
    assert.equal(row(sums, [run], 'explosion · first use').frames, 21); assert.equal(row(sums, [run], 'explosion · rest').frames, 21);
  },
  'weapon view, look back and turn are cut from every stage and stay in their stages'(sums) {
    const { view, back, turn } = sums.FLAG;
    const run = made(sums, [...even(5, 20, { phase: 'climb', flags: back }), ...even(3, 20, { phase: 'bomb', flags: view }), ...even(2, 20, { phase: 'missile', flags: view | turn }), ...even(4, 20, { phase: 'landing', flags: turn })]);
    for (const [name, frames] of [['climb', 5], ['bomb', 3], ['missile', 2], ['landing', 4], ['weapon view', 5], ['look back', 5], ['turn', 6]]) assert.equal(row(sums, [run], name).frames, frames, name);
  },
  'the scale is weighted by time'(sums) {
    close(row(sums, [made(sums, [[10, { scale: 1 }], [30, { scale: .8 }]])], 'gun').scale, .85, 'scale');
  },
  'every line of a phone level, and of a watched run, says so'(sums) {
    const phone = sums.tables([made(sums, even(10), { tier: 'phone' })]).filter(Boolean);
    assert(phone.every((l) => l.endsWith(' · phone level on Card Nine, not a phone')), phone.join('\n'));
    const watched = made(sums, [...even(10), [500, {}]], { why: true, events: [{ at: 300, ms: 400, what: 'long task' }] }), lines = sums.tables([watched]).filter(Boolean);
    assert(lines.every((l) => l.endsWith(' · NOT A TIMING'))); assert.match(lines.join('\n'), /500\.0 ms ending {4}0\.67 s, gun: long task 400 ms/);
  },
  'the frame in which a first use happens is in its first-use row, whatever the fraction of a millisecond'(sums) {
    // The page keeps frame times to a tenth of a millisecond; the first runs kept the time of a use in full, a hair later.
    for (const hair of [0, 4e-8, .03]) {
      const run = made(sums, [...even(5, 100), [3000, {}], ...even(40, 100)], { uses: { gun: 3500 + hair, explosion: [3500 + hair] } });
      for (const name of ['gun · first use', 'explosion · first use']) assert.equal(row(sums, [run], name).worst, 3000, `${name}, ${hair} late`);
    }
  },
  'a long stop straight after a first use is in its row'(sums) {
    const run = made(sums, [...even(10, 100), [2500, {}], ...even(40, 100)], { uses: { gun: 1000, explosion: [1000] } });
    for (const name of ['gun · first use', 'explosion · first use']) { const r = row(sums, [run], name); assert.equal(r.worst, 2500, name); assert.equal(r.frames, 2, name); }
    assert.equal(row(sums, [run], 'gun · rest').worst, 100);
    assert.match(sums.tables([run]).join('\n'), /goes to the phase it ends in[\s\S]*gap overlaps the two seconds/);
  },
  'every run is held to one refresh, and time lost has no verdict where the counts of it disagree'(sums) {
    const at = (version, pair, refresh) => made(sums, even(600, 18.04), { version, pair, refresh });
    const found = (one, other) => sums.compare([at('old', 1, one), at('old', 2, one)], [at('new', 1, other), at('new', 2, other)]).find((r) => r.name === 'gun');
    // The same frames against two counts of one screen.
    const near = found(18.044, 17.99); close(near.old.lostMin, near.new.lostMin, 'one budget for both'); assert.equal(near.verdict.lost, 'the same in every pair');
    const far = found(18.044, 16); close(far.old.lostMin, far.new.lostMin, 'one budget for both, counts apart'); assert.equal(far.verdict.lost, null); assert.equal(far.verdict.p75, 'the same in every pair');
    const lines = sums.tables([at('old', 1, 18.044), at('new', 1, 16)]).join('\n');
    assert.match(lines, /no verdict on time lost: the counts of the refresh disagree/); assert.match(lines, /behind and stops: no verdict, the counts/); assert.doesNotMatch(lines, /lost a minute|behind and stops new/);
    assert.match(lines, /refresh 18\.0;[\s\S]*refresh 16\.0;/);
  },
  'what the clock alone could have done is too close to call, and more than that is a lean'(sums) {
    const at = (version, pair, refresh, gap) => made(sums, even(600, gap), { version, pair, refresh });
    const found = (old, fresh) => sums.compare([at('old', 1, 18.04, old), at('old', 2, 17.99, old)], [at('new', 1, 17.6, fresh), at('new', 2, 17.7, fresh)]).find((r) => r.name === 'gun').verdict;
    // Each version drawing on every refresh its own browser gave it.
    assert.deepEqual(found(18.04, 17.6), { p75: 'too close to call', p99: 'too close to call', lost: 'too close to call' });
    assert.deepEqual(found(24, 20), { p75: 'new lower in every pair', p99: 'new lower in every pair', lost: 'new lower in every pair' });
    assert.deepEqual(found(20, 24), { p75: 'new higher in every pair', p99: 'new higher in every pair', lost: 'new higher in every pair' });
    assert.match(sums.tables([at('old', 1, 18.04, 18.04), at('new', 1, 17.6, 17.6)]).join('\n'), /from 17\.60 to 18\.04 ms[\s\S]*too close to call/);
  },
  'where the two mean different times between draws there is no verdict on time lost'(sums) {
    const old = made(sums, even(300, 2 * SIXTIETH, { every: 2 }), { version: 'old' }), fresh = made(sums, even(500, 20));
    const r = sums.compare([old], [fresh]).find((x) => x.name === 'gun');
    assert.equal(r.verdict.lost, null); assert.equal(r.verdict.p75, 'new lower in every pair');
    assert.match(sums.tables([old, fresh]).join('\n'), /no verdict on time lost: the two meant different times between draws/);
    // A frame or two out of several hundred is not a different meaning.
    const boost = made(sums, [...even(2, SIXTIETH), ...even(400, 2 * SIXTIETH, { every: 2 })]);
    assert.notEqual(sums.compare([old], [boost]).find((x) => x.name === 'gun').verdict.lost, null);
  },
  'a scale that changes part way through a phase is not like for like, and one stray frame is'(sums) {
    const old = made(sums, even(400, 20, { scale: .8 }), { version: 'old' }), found = (frames) => sums.compare([old], [made(sums, frames)]).find((r) => r.name === 'gun');
    const half = found([...even(200, 20, { scale: 1 }), ...even(200, 20, { scale: .6 })]); close(half.new.scale, .8, 'the mean is the same'); assert.equal(half.like, false); assert.equal(half.verdict, null);
    assert.equal(found([...even(399, 20, { scale: .8 }), [20, { scale: 1 }]]).like, true);
  },
  'mixed runs are marked on every line and given no verdict, whichever of them is the odd one'(sums) {
    const old = made(sums, even(400, 20), { version: 'old' });
    for (const [rest, mark] of [[{ why: true }, ' · NOT A TIMING'], [{ stall: 800, stalled: 3 }, ' · A STOP WAS PUT IN, 800 ms'], [{ stalled: 3 }, ' · A STOP WAS PUT IN']]) {
      const fresh = made(sums, even(400, 30), rest);
      for (const set of [[old, fresh], [fresh, old]]) {
        const lines = sums.tables(set).filter(Boolean);
        assert(lines.every((l) => l.endsWith(mark)), `not every line ends${mark}`); assert.doesNotMatch(lines.join('\n'), /in every pair \(/); assert.match(lines.join('\n'), /MIXED runs: no verdict/);
      }
      assert.equal(sums.compare([old], [fresh]).find((r) => r.name === 'gun').verdict, null);
    }
    // Alike in every one of those is not mixed.
    const lines = sums.tables([old, made(sums, even(400, 30))]).join('\n'); assert.doesNotMatch(lines, /MIXED/); assert.match(lines, /new higher in every pair/);
  },
  'the header says a scale was held only where every run held it'(sums) {
    const at = (version, frames) => made(sums, frames, { version, size: 1 }), header = (runs) => sums.tables(runs).find((l) => l.startsWith('Drawing scale'));
    assert.match(header([at('old', even(10)), at('new', even(10))]), /^Drawing scale held at 1\./);
    assert.match(header([at('old', [...even(10), ...even(30, 20, { scale: .75 })]), at('new', even(10))]), /^Drawing scale asked for 1, and not every run held it\./);
  },
  'the cost of a reading is the median of its samples, and named as the script alone'(sums) {
    const lines = sums.tables([made(sums, even(10), { read: { ms: .2, all: [.1, .2, .9] } }), made(sums, even(10), { read: { ms: .3 } })]).join('\n');
    assert.match(lines, /takes about 0\.25 ms in the page \(median of 4 samples\)/); assert.match(lines, /the script alone\. Not measured/);
  },
  'the second take-off has rows of its own for its first use and the rest, and the climb after it apart'(sums) {
    const run = made(sums, [...even(10, 100, { phase: 'second take-off' }), ...even(30, 100, { phase: 'second take-off' }), ...even(7, 100, { phase: 'second climb' })], { uses: { takeoff2: 1100 } });
    assert.equal(row(sums, [run], 'second take-off · first use')?.frames, 21); assert.equal(row(sums, [run], 'second take-off · rest').frames, 19);
    assert.equal(row(sums, [run], 'second climb').frames, 7); assert.equal(row(sums, [run], 'climb').frames, 0);
  },
  'a stop put into a run is found in take-off, at its length and among the stops'(sums) {
    const takeOff = { phase: 'take-off' }, put = (gap, usual) => made(sums, [...even(60, usual, takeOff), [gap, takeOff], ...even(60, usual, takeOff)], { stalled: 60, stall: 800, lead: 8 });
    const good = sums.stallFound(put(808, SIXTIETH), 800); assert.equal(good.ok, true, JSON.stringify(good.seen)); close(good.seen.addedToStops, Math.round((808 - SIXTIETH) * 10) / 10, 'added to the stops');
    // Where every frame is so long that the stop is not out of step, it is not among the stops, however well its length comes out.
    assert.equal(sums.stallFound(put(808, 500), 800).ok, false);
    assert.equal(sums.stallFound(put(850, SIXTIETH), 800).ok, false, 'wrong length');
    assert.equal(sums.stallFound({ ...put(808, SIXTIETH), stalled: -1 }, 800).ok, false, 'never put in');
  },
};

for (const [name, test] of Object.entries(TESTS)) { test(real); console.log('PASS', name); }

// One line of the sums spoiled at a time. Each spoiled copy must fail the test named for it. The first two are the sum as it was
// first written, when only hitches counted as time lost.
const BREAKS = [
  ['constant 24 is behind, though no frame of it is a hitch', 'behind, stops, lost: behind + stops,', 'behind: hitch, stops, lost: hitch + stops,'],
  ['constant 48 at two refreshes is behind', 'behind, stops, lost: behind + stops,', 'behind: hitch, stops, lost: hitch + stops,'],
  ['jitter alone gives no hitch excess and next to nothing behind', 'HITCH = 1.5,', 'HITCH = 1,'],
  ['a single 800 ms stop is one worst frame and the right stops', 'stops += over; else', 'stops += gap; else'],
  ['a long frame is a stop only where it is out of step with its second', 'OUT_OF_STEP = 2,', 'OUT_OF_STEP = 1,'],
  ['8.3 and 25 in turns are hitches that lose no time', 'if (sum > NEARLY) behind += sum;', 'for (let i = a; i < b; i++) behind += Math.max(0, gaps[i] - budgets[i]);'],
  ['late in one stretch does not cancel early in another', 'k > 0 && k < n', 'false'],
  ['the verdict and the ranking go by behind and stops, not by hitches', 'n.lostMin - o.lostMin', 'n.hitchMin - o.hitchMin'],
  ['the percentiles are times that were seen', 'sorted.length - 1e-9) - 1)', 'sorted.length - 1e-9))'],
  ['under 300 frames there is no 99th percentile, and the five longest stand in its place', 'FEW = 300,', 'FEW = 100,'],
  ['paused, hidden and lost frames change nothing', 'const OUT = FLAG.paused | FLAG.hidden | FLAG.lost;', 'const OUT = 0;'],
  ['a phone drawing evenly every 33.3 ms loses nothing', 'run.frames.every[i] * refresh', 'refresh'],
  ['two versions at different scales give no verdict', 'SCALE_APART = .02;', 'SCALE_APART = 9;'],
  ['a lead needs every pair to lean the same way', 'differences.every((d, k) => d < -over(k))) return', 'differences.some((d, k) => d < -over(k))) return'],
  ['the two seconds after a first use are their own row, beside the rest', 'FIRST = 2000,', 'FIRST = 3000,'],
  ['weapon view, look back and turn are cut from every stage and stay in their stages', 'CUT[name] ? run.frames.flags[i] & CUT[name] :', ''],
  ['the scale is weighted by time', 'scaled += scales[i] * gap;', 'scaled += scales[i] * time / (i + 1);'],
  // The rest put back the line as it was, or take out the guard.
  ['the frame in which a first use happens is in its first-use row, whatever the fraction of a millisecond', 'tenth(t) >= tenth(from)', 't >= from'],
  ['the frame in which a first use happens is in its first-use row, whatever the fraction of a millisecond', 'tenth(t) >= tenth(from)', 'tenth(t) > tenth(from)'],
  ['a long stop straight after a first use is in its row', 't - gap < from + FIRST - NEARLY', 't < from + FIRST'],
  ['every run is held to one refresh, and time lost has no verdict where the counts of it disagree', 'run.frames.every[i] * refresh', 'run.frames.every[i] * run.refresh'],
  ['every run is held to one refresh, and time lost has no verdict where the counts of it disagree', 'REFRESH_APART = .05,', 'REFRESH_APART = 9,'],
  ['what the clock alone could have done is too close to call, and more than that is a lean', '(slack[k] || 0) + NEARLY', 'NEARLY'],
  ['what the clock alone could have done is too close to call, and more than that is a lean', 'one === other ? one : CLOSE', 'one === other ? one : other === CLOSE ? one : [one, other].find((x) => x !== CLOSE && !x.startsWith("the same")) || one'],
  ['where the two mean different times between draws there is no verdict on time lost', 'BUDGET_APART = .01;', 'BUDGET_APART = 9;'],
  ['a scale that changes part way through a phase is not like for like, and one stray frame is', 'apart(a, b) <= SCALE_APART', 'Math.abs(a.scale - b.scale) <= SCALE_APART'],
  ['mixed runs are marked on every line and given no verdict, whichever of them is the odd one', 'why: watched,', 'why: head.why,'],
  ['mixed runs are marked on every line and given no verdict, whichever of them is the odd one', 'unlike = mixed(job)', 'unlike = false'],
  ['mixed runs are marked on every line and given no verdict, whichever of them is the odd one', 'stall ? `A STOP WAS PUT IN', 'null ? `A STOP WAS PUT IN'],
  ['the header says a scale was held only where every run held it', 'runs.every((r) => holds(r, head.size))', 'true'],
  ['the cost of a reading is the median of its samples, and named as the script alone', 'r.read.all || [r.read.ms]', '[r.read.ms]'],
  ['the second take-off has rows of its own for its first use and the rest, and the climb after it apart', "'second take-off': 'takeoff2', ", ''],
  ['a stop put into a run is found in take-off, at its length and among the stops', ' && seen.addedToStops >= seen.gap - budget - 20', ''],
];
const source = readFileSync(new URL('./frame_log.mjs', import.meta.url), 'utf8'), folder = mkdtempSync(path.join(tmpdir(), 'sums-'));
for (const [k, [name, line, spoiled]] of BREAKS.entries()) {
  assert(source.includes(line), `there is no line to break for: ${name}`);
  const file = path.join(folder, `broken-${k}.mjs`); writeFileSync(file, source.replace(line, () => spoiled));
  const broken = await import(pathToFileURL(file).href);
  assert.throws(() => TESTS[name](broken), assert.AssertionError, `a broken sum went unnoticed: ${name}`);
  console.log('PASS fails when broken:', name);
}
rmSync(folder, { recursive: true, force: true });
