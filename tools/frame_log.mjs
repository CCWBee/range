// The sums behind tools/play_frames.mjs: raw frames in, rows and tables out. No page, no browser and nothing imported.
//
// A run is one sortie of one version: { version: 'old' | 'new', pair, start: 'cold' | 'warm', tier, card, refresh (ms between
// two refreshes of the screen), uses (times in ms since ENTER of the first use of each thing, and of every explosion),
// frames: { t, gap, scale, phase, flags, every } }, one entry per drawn frame in each column. `t` is ms since ENTER, `gap` ms since
// the draw before, `scale` the drawing scale, `phase` an index into PHASES, `flags` the bits of FLAG and `every` how many
// refreshes the version means to leave between draws.

export const PHASES = ['start', 'take-off', 'climb', 'gun', 'bomb', 'missile', 'weapon view', 'look back', 'turn', 'landing', 'second take-off', 'town', 'crash', 'other'];
export const FLAG = { view: 1, back: 2, paused: 4, hidden: 8, lost: 16, ground: 32, turn: 64, rays: 128 };
const OUT = FLAG.paused | FLAG.hidden | FLAG.lost;
export const FIRST = 2000, FEW = 300, SCALE_APART = .02;
// A hitch is a frame of a budget and a half or more. A stop is one of two and a half budgets or more that is also twice the middle
// gap of its window. A window is a second of an unbroken stretch, and holds frames enough to have a middle.
export const HITCH = 1.5, STOP = 2.5, OUT_OF_STEP = 2, WINDOW = 1000, WINDOW_FRAMES = 5;
const NEARLY = 1e-6;
// These three are not stages of the sortie: they are cut from the whole flight by a flag, and their frames stay in their stages too.
const CUT = { 'weapon view': FLAG.view, 'look back': FLAG.back, turn: FLAG.turn };
// Rows kept even when empty, so that a stage that never flew is seen to be missing.
const NAMED = PHASES.slice(0, 11);
const USED = { 'take-off': 'takeoff', gun: 'gun', bomb: 'bomb', missile: 'missile', 'weapon view': 'view' };

// The nearest frame at or above the share asked for: always a time that was really seen.
const rank = (sorted, q) => sorted[Math.max(0, Math.ceil(q * sorted.length - 1e-9) - 1)];

// Time lost over one unbroken stretch: `behind` is what being slow cost, early and late frames cancelling inside a window, and
// `stops` what the frames that stood far out from their window cost, which goes there and nowhere else.
function stretch(gaps, budgets) {
  const windows = []; let from = 0, time = 0, behind = 0, stops = 0;
  for (let i = 0; i < gaps.length; i++) {
    time += gaps[i];
    if (time >= WINDOW - NEARLY && i + 1 - from >= WINDOW_FRAMES) { windows.push([from, i + 1]); from = i + 1; time = 0; }
  }
  if (from < gaps.length) {
    if (gaps.length - from < WINDOW_FRAMES && windows.length) windows[windows.length - 1][1] = gaps.length;
    else windows.push([from, gaps.length]);
  }
  for (const [a, b] of windows) {
    const middle = rank(gaps.slice(a, b).sort((x, y) => x - y), .5); let sum = 0;
    for (let i = a; i < b; i++) {
      const gap = gaps[i], over = gap - budgets[i];
      if (gap >= STOP * budgets[i] - NEARLY && gap >= OUT_OF_STEP * middle - NEARLY) stops += over; else sum += over;
    }
    if (sum > NEARLY) behind += sum;
  }
  return { behind, stops };
}

// `breaks` are the places in `gaps` where a new unbroken stretch begins.
export function stats(gaps, budgets, scales, breaks = []) {
  const n = gaps.length;
  if (!n) return { frames: 0 };
  const sorted = [...gaps].sort((a, b) => a - b);
  let time = 0, hitch = 0, scaled = 0, meant = 0, over22 = 0, over33 = 0, over50 = 0, over100 = 0, behind = 0, stops = 0;
  for (let i = 0; i < n; i++) {
    const gap = gaps[i], budget = budgets[i];
    time += gap; scaled += scales[i] * gap; meant += budget * gap;
    if (gap >= HITCH * budget - NEARLY) hitch += gap - budget;
    if (gap > 22) over22++; if (gap > 33) over33++; if (gap > 50) over50++; if (gap > 100) over100++;
  }
  const edges = [0, ...breaks.filter((k) => k > 0 && k < n), n];
  for (let k = 1; k < edges.length; k++) {
    const part = stretch(gaps.slice(edges[k - 1], edges[k]), budgets.slice(edges[k - 1], edges[k]));
    behind += part.behind; stops += part.stops;
  }
  const deficit = Math.max(0, time - budgets.reduce((a, b) => a + b, 0)), minute = 60000 / time;
  return {
    frames: n, time, p50: rank(sorted, .5), p75: rank(sorted, .75), p95: rank(sorted, .95), p99: n < FEW ? null : rank(sorted, .99),
    longest: n < FEW ? sorted.slice(-5).reverse() : null, worst: sorted[n - 1], over22, over33, over50, over100,
    behind, stops, lost: behind + stops, hitch, deficit,
    behindMin: behind * minute, stopsMin: stops * minute, lostMin: (behind + stops) * minute, hitchMin: hitch * minute, deficitMin: deficit * minute,
    scale: scaled / time, budget: meant / time,
  };
}

// The frames that count, from several runs, as { run, i }: none drawn while paused, hidden or without a graphics context.
function counted(runs) {
  const list = [];
  for (const run of runs) for (let i = 0; i < run.frames.gap.length; i++) if (!(run.frames.flags[i] & OUT)) list.push({ run, i });
  return list;
}
// A stretch is broken where the next frame of the list is not the next frame drawn.
const summed = (list) => stats(
  list.map(({ run, i }) => run.frames.gap[i]),
  list.map(({ run, i }) => run.frames.every[i] * run.refresh),
  list.map(({ run, i }) => run.frames.scale[i]),
  list.map(({ run, i }, k) => (k && list[k - 1].run === run && list[k - 1].i === i - 1 ? 0 : k)),
);

const within = (t, from) => from !== null && from !== undefined && from >= 0 && t >= from && t < from + FIRST;

// Every row for these runs, pooled: each phase, then for what has a first use the two seconds after it and the rest.
export function rowsOf(runs) {
  const all = counted(runs), rows = [];
  const add = (name, list) => rows.push({ name, ...summed(list) });
  const explosions = () => {
    const first = [], later = [];
    for (const f of all) {
      const at = f.run.uses.explosion || [], t = f.run.frames.t[f.i];
      if (within(t, at[0])) first.push(f);
      else if (at.slice(1).some((from) => within(t, from))) later.push(f);
    }
    add('explosion · first use', first); add('explosion · rest', later);
  };
  PHASES.forEach((name, number) => {
    const of = all.filter(({ run, i }) => (CUT[name] ? run.frames.flags[i] & CUT[name] : run.frames.phase[i] === number));
    if (of.length || NAMED.includes(name)) add(name, of);
    const use = USED[name];
    if (use) {
      const first = ({ run, i }) => within(run.frames.t[i], run.uses[use]);
      // The first two seconds are taken by the clock, whatever stage the sortie has got to; the rest is what else the phase holds.
      add(`${name} · first use`, all.filter(first));
      add(`${name} · rest`, of.filter((f) => !first(f)));
    }
    if (name === 'missile') explosions();
  });
  return rows;
}

const alike = (a, b) => !a.frames || !b.frames || Math.abs(a.scale - b.scale) <= SCALE_APART + 1e-9;
const lean = (differences) => {
  if (!differences.length) return 'no pair';
  if (differences.every((d) => d < -NEARLY)) return 'new lower in every pair';
  if (differences.every((d) => d > NEARLY)) return 'new higher in every pair';
  return differences.every((d) => Math.abs(d) <= NEARLY) ? 'the same in every pair' : 'mixed';
};

// Old beside new, row by row, with which way each pair leans. Lower is better for every measure: the 75th, the 99th, and behind
// and stops together. Where the two were drawn
// at different scales there is no verdict.
export function compare(oldRuns, newRuns) {
  const pairs = [...new Set(oldRuns.map((r) => r.pair))].filter((p) => newRuns.some((r) => r.pair === p)).sort((a, b) => a - b);
  const of = (runs, pair) => rowsOf(runs.filter((r) => r.pair === pair));
  const olds = rowsOf(oldRuns.filter((r) => pairs.includes(r.pair))), news = rowsOf(newRuns.filter((r) => pairs.includes(r.pair)));
  const each = pairs.map((p) => [of(oldRuns, p), of(newRuns, p)]), named = (rows, name) => rows.find((r) => r.name === name) || { frames: 0 };
  const names = [...new Set([...olds, ...news].map((r) => r.name))];
  return names.map((name) => {
    const old = named(olds, name), fresh = named(news, name), both = each.map(([o, n]) => [named(o, name), named(n, name)]).filter(([o, n]) => o.frames && n.frames);
    const like = alike(old, fresh) && both.every(([o, n]) => alike(o, n)), row = { name, old, new: fresh, pairs: both.length, like, verdict: null };
    if (!like || !both.length) return row;
    // A pair too short for a 99th percentile is held to its longest frame.
    const full = both.every(([o, n]) => o.p99 !== null && n.p99 !== null), tail = full ? 'p99' : 'worst';
    const way = (key) => lean(both.map(([o, n]) => n[key] - o[key]));
    row.verdict = { p75: way('p75'), [tail]: way(tail), lost: way('lostMin') }; row.stop = way('worst');
    return row;
  });
}

const ms = (v) => (v === null || v === undefined ? '-' : v.toFixed(1));
const columns = (cells, widths) => cells.map((c, k) => (k ? String(c).padStart(widths[k]) : String(c).padEnd(widths[k]))).join(' ');
const WIDE = [28, 7, 7, 7, 7, 7, 5, 5, 5, 5, 8, 6, 6];
const HEAD = ['', 'frames', 'p50', 'p75', 'p95', 'p99', '>22', '>33', '>50', '>100', 'worst', 'scale', 'budget'];
const line = (row) => (row.frames
  ? columns([row.name, row.frames, ms(row.p50), ms(row.p75), ms(row.p95), ms(row.p99), row.over22, row.over33, row.over50, row.over100, ms(row.worst), row.scale.toFixed(2), ms(row.budget)], WIDE)
    + (row.longest ? `  ${row.frames} frames, five longest: ${row.longest.map(ms).join(' ')}` : '')
  : `${row.name.padEnd(WIDE[0])} no frames`);
const SUMS = [28, 10, 9, 10, 9, 10, 9, 11, 9, 8];
const SUMS_HEAD = ['', 'behind/min', 'behind', 'stops/min', 'stops', 'hitch/min', 'hitch', 'deficit/min', 'deficit', 's flown'];
const sumsLine = (row) => (row.frames
  ? columns([row.name, ms(row.behindMin), ms(row.behind), ms(row.stopsMin), ms(row.stops), ms(row.hitchMin), ms(row.hitch), ms(row.deficitMin), ms(row.deficit), (row.time / 1000).toFixed(1)], SUMS)
  : `${row.name.padEnd(SUMS[0])} no frames`);

// A ranked table, old beside new where both ran, in the order of the last of the versions that has the row.
function ranked(sets, verdicts, key, title, head, cells, width, way) {
  const versions = Object.keys(sets), both = versions.length > 1, named = (rows, name) => rows.find((r) => r.name === name && r.frames);
  const rows = [...new Set(versions.flatMap((v) => sets[v].filter((r) => r.frames).map((r) => r.name)))].map((name) => ({ name, at: versions.map((v) => named(sets[v], name)) }));
  const of = (row) => [...row.at].reverse().find(Boolean)[key];
  rows.sort((a, b) => of(b) - of(a));
  const widths = [28, ...versions.flatMap(() => head.map(() => width))], heads = versions.flatMap((v) => (both ? head.map((h) => `${v} ${h}`) : head));
  return [title, `      ${columns(['', ...heads], widths)}${both ? '  which way the pairs lean' : ''}`, ...rows.map((row, k) => {
    const found = verdicts?.find((r) => r.name === row.name);
    const said = !both ? '' : !found?.pairs ? '  no pair with both' : !found.like ? '  NOT LIKE FOR LIKE: no verdict' : `  ${way(found)} (${found.pairs} pair${found.pairs === 1 ? '' : 's'})`;
    return `  ${String(k + 1).padStart(2)}. ${columns([row.name, ...row.at.flatMap((r) => (r ? cells(r) : head.map(() => '-')))], widths)}${said}`;
  })];
}

// The thirty longest gaps of a run, each with what was seen to happen while it lasted.
export function causes(run, most = 30) {
  const f = run.frames;
  return counted([run]).sort((a, b) => f.gap[b.i] - f.gap[a.i]).slice(0, most).map(({ i }) => {
    const end = f.t[i], begin = end - f.gap[i], during = (run.events || []).filter((e) => e.at < end && e.at + e.ms >= begin);
    const told = during.sort((a, b) => b.ms - a.ms).slice(0, 6).map((e) => `${e.what}${e.ms ? ` ${Math.round(e.ms)} ms` : ''}`);
    return `  ${ms(f.gap[i]).padStart(8)} ms ending ${(end / 1000).toFixed(2).padStart(7)} s, ${PHASES[f.phase[i]]}${during.length ? `: ${told.join('; ')}` : ': nothing seen'}${during.length > 6 ? ` (and ${during.length - 6} more)` : ''}`;
  });
}

const mean = (list) => (list.length ? list.reduce((a, b) => a + b, 0) / list.length : null);
const cardName = (card) => /ANGLE \([^,]*, (.*?)(?: \(0x| Direct3D|,|\)$)/.exec(card || '')?.[1] || card || 'an unknown card';

// The words every line must carry: a phone level on a desktop card is not a phone, and a watched run is not a timing.
export function stamp(run) {
  return [run.tier === 'phone' ? `phone level on ${cardName(run.card)}, not a phone` : null, run.why ? 'NOT A TIMING' : null].filter(Boolean).map((s) => ` · ${s}`).join('');
}

// All that is said about a set of runs, as lines. The runs are of one level.
export function tables(runs) {
  if (!runs.length) return ['no runs'];
  const out = [], say = (...lines) => out.push(...lines), head = runs[0];
  say(`Frame times by phase, ${head.tier} level on ${cardName(head.card)}. All times in milliseconds.`);
  if (new Set(runs.map((r) => `${r.tier} ${r.card} ${r.size} ${!!r.why}`)).size > 1) say('MIXED: these runs differ in level, card, drawing size or watching, and are not to be compared.');
  say(head.size ? `Drawing scale held at ${head.size}. The scale column is what was seen, weighted by time.` : 'Drawing scale left free. The scale column is what was seen, weighted by time.');
  say('The local server sends no-store, so files are fetched again in a warm start too; what a warm start keeps is the compiled shaders.');
  const reads = runs.filter((r) => r.read).map((r) => r.read.ms);
  say(`The pilot reads the game through the browser every 30 to 40 ms; one read costs about ${reads.length ? mean(reads).toFixed(2) : '?'} ms in the page, and that is inside these frame times.`);
  say('Screenshots the sortie asks for are answered without being taken.');
  say('Weapon view, look back and turn are cut from the whole flight by their flags; their frames are also in the rows of their stages.');
  say('Time lost is in ms, a minute of the row and in all.');
  say('Behind: lost by being slow. Gap less budget is added over each second of an unbroken stretch and counted where that comes above nothing.');
  say('Stops: frames of two and a half budgets or more and twice the middle gap of their second. Their gap less budget is counted here and nowhere else.');
  say('Hitch excess: gap less budget over frames of a budget and a half or more. It counts hitches and is never the ranking.');
  say('Whole deficit: the time of the row less its budgets, never below nothing, as a check on the other sums.');
  say('Jitter leaves a little behind (about 0.1 s a minute at 1 ms either way, 0.4 s at 4 ms), so a small figure is not a finding.');
  if (head.why) say('NOT A TIMING: the watcher behind the causes costs time of its own.');
  say('', 'Runs:');
  for (const r of runs) {
    const out_ = r.frames.flags.filter((v) => v & OUT).length;
    say(`  ${r.version} pair ${r.pair} ${r.start}: took ${r.seconds ?? '?'} s, ${r.frames.gap.length} frames, ${out_} left out (paused, standing still, hidden or no context)${r.dropped ? `, ${r.dropped} NOT KEPT for want of room` : ''}; refresh ${ms(r.refresh)}; open to ENTER ready ${ms(r.ready)}; ENTER to the first frame answering a control ${ms(r.answered)}${r.rays ? `; every cloud ray walked in ${r.frames.flags.filter((v) => v & FLAG.rays).length} frames` : '; this version has no flag for the cloud rays'}`);
  }
  const starts = [...new Set(runs.map((r) => r.start))], versions = ['old', 'new'].filter((v) => runs.some((r) => r.version === v));
  for (const start of starts) {
    const of = (v) => runs.filter((r) => r.start === start && r.version === v), sets = {};
    for (const version of versions.filter((v) => of(v).length)) {
      sets[version] = rowsOf(of(version));
      const title = `${version}, ${start} start, ${of(version).length} run${of(version).length > 1 ? 's' : ''} pooled`;
      say('', `${title}, frame times:`, columns(HEAD, WIDE), ...sets[version].map(line));
      say('', `${title}, time lost:`, columns(SUMS_HEAD, SUMS), ...sets[version].map(sumsLine));
    }
    const rows = Object.keys(sets).length > 1 ? compare(of('old'), of('new')) : null;
    say('', ...ranked(sets, rows, 'lost', `${start} start, ranked by behind and stops together, in all:`,
      ['behind', 'stops', 'together', 'a minute'], (r) => [ms(r.behind), ms(r.stops), ms(r.lost), ms(r.lostMin)], 13, (r) => `lost a minute ${r.verdict.lost}`));
    say('', ...ranked(sets, rows, 'worst', `${start} start, ranked by longest stop:`, ['longest'], (r) => [ms(r.worst)], 13, (r) => `longest ${r.stop}`));
    if (!rows) continue;
    const pairs = Math.max(0, ...rows.map((r) => r.pairs));
    say('', `old beside new, ${start} start, ${pairs} pair${pairs === 1 ? '' : 's'}. Two pairs leaning one way is a lead, not proof.`);
    for (const r of rows) {
      if (!r.old.frames && !r.new.frames) continue;
      const pick = (s) => (s.frames ? `p50 ${ms(s.p50)} p75 ${ms(s.p75)} p95 ${ms(s.p95)} p99 ${ms(s.p99)} worst ${ms(s.worst)} behind and stops a minute ${ms(s.lostMin)} scale ${s.scale.toFixed(2)} frames ${s.frames}` : 'no frames');
      const verdict = !r.like ? `NOT LIKE FOR LIKE, the scales differ by more than ${SCALE_APART}: no verdict` : !r.verdict ? 'no pair with both: no verdict' : `${Object.entries(r.verdict).map(([k, v]) => `${k === 'lost' ? 'behind and stops' : k} ${v}`).join(', ')} (${r.pairs} pair${r.pairs === 1 ? '' : 's'})`;
      say(`  ${r.name}`, `    old ${pick(r.old)}`, `    new ${pick(r.new)}`, `    ${verdict}`);
    }
  }
  if (runs.some((r) => r.why)) for (const r of runs.filter((r) => r.why)) say('', `${r.version} pair ${r.pair} ${r.start}, the thirty longest gaps and what was seen in each:`, ...causes(r));
  const tail = stamp(head);
  return tail ? out.map((l) => (l ? l + tail : l)) : out;
}
