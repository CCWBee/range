// The sums behind tools/play_frames.mjs: raw frames in, rows and tables out. No page, no browser and nothing imported.
//
// A run is one sortie of one version: { version: 'old' | 'new', pair, start: 'cold' | 'warm', tier, card, refresh (ms between
// two refreshes of the screen, as this run counted it), size (the drawing scale asked for, or null), why, stall (ms of a stop put in),
// uses (times in ms since ENTER of the first use of each thing, and of every explosion),
// frames: { t, gap, scale, phase, flags, every } }, one entry per drawn frame in each column. `t` is ms since ENTER, `gap` ms since
// the draw before, `scale` the drawing scale, `phase` an index into PHASES, `flags` the bits of FLAG and `every` how many
// refreshes the version means to leave between draws.

export const PHASES = ['start', 'take-off', 'climb', 'gun', 'bomb', 'missile', 'weapon view', 'look back', 'turn', 'landing', 'second take-off', 'town', 'crash', 'other', 'second climb'];
export const FLAG = { view: 1, back: 2, paused: 4, hidden: 8, lost: 16, ground: 32, turn: 64, rays: 128 };
const OUT = FLAG.paused | FLAG.hidden | FLAG.lost;
export const FIRST = 2000, FEW = 300, SCALE_APART = .02;
// Time lost rests on the budget: no verdict on it where the counts of the refresh, or what two versions meant, are this share apart.
// A browser with no screen keeps time by a timer that runs a few per cent slow, by an amount that moves with the work it is given,
// so counts nearer than this are one screen, and how far apart they are is the least difference that means anything.
export const REFRESH_APART = .05, BUDGET_APART = .01;
// A hitch is a frame of a budget and a half or more. A stop is one of two and a half budgets or more that is also twice the middle
// gap of its window. A window is a second of an unbroken stretch, and holds frames enough to have a middle.
export const HITCH = 1.5, STOP = 2.5, OUT_OF_STEP = 2, WINDOW = 1000, WINDOW_FRAMES = 5;
const NEARLY = 1e-6;
// These three are not stages of the sortie: they are cut from the whole flight by a flag, and their frames stay in their stages too.
const CUT = { 'weapon view': FLAG.view, 'look back': FLAG.back, turn: FLAG.turn };
// Rows kept even when empty, so that a stage that never flew is seen to be missing.
const NAMED = PHASES.slice(0, 11);
const USED = { 'take-off': 'takeoff', 'second take-off': 'takeoff2', gun: 'gun', bomb: 'bomb', missile: 'missile', 'weapon view': 'view' };

// The nearest frame at or above the share asked for: always a time that was really seen.
const rank = (sorted, q) => sorted[Math.max(0, Math.ceil(q * sorted.length - 1e-9) - 1)];

export const middle = (list) => { const s = [...list].sort((a, b) => a - b), n = s.length; return n ? (s[(n - 1) >> 1] + s[n >> 1]) / 2 : null; };
// One refresh for every run of a job: each run counts its own, and two counts of one screen would give two budgets.
export const refreshFor = (runs) => middle(runs.map((r) => r.refresh));
const ends = (runs) => { const counts = runs.map((r) => r.refresh); return [Math.min(...counts), Math.max(...counts)]; };
const countsApart = (runs) => { const [least, most] = ends(runs); return most - least > REFRESH_APART * refreshFor(runs); };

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
  const shares = new Map(); for (let i = 0; i < n; i++) shares.set(scales[i], (shares.get(scales[i]) || 0) + gaps[i] / time);
  return {
    scales: [...shares].sort((a, b) => a[0] - b[0]),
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
const summed = (list, refresh) => stats(
  list.map(({ run, i }) => run.frames.gap[i]),
  list.map(({ run, i }) => run.frames.every[i] * refresh),
  list.map(({ run, i }) => run.frames.scale[i]),
  list.map(({ run, i }, k) => (k && list[k - 1].run === run && list[k - 1].i === i - 1 ? 0 : k)),
);

// Frame times are kept to a tenth of a millisecond, so a use is held to its frame no finer.
const tenth = (v) => Math.round(v * 10) / 10;
// A frame is in the two seconds from a use when the time its gap covers overlaps them.
const within = (t, gap, from) => from !== null && from !== undefined && from >= 0 && tenth(t) >= tenth(from) && t - gap < from + FIRST - NEARLY;

// Every row for these runs, pooled: each phase, then for what has a first use the two seconds after it and the rest.
export function rowsOf(runs, refresh = refreshFor(runs)) {
  const all = counted(runs), rows = [];
  const add = (name, list) => rows.push({ name, ...summed(list, refresh) });
  const explosions = () => {
    const first = [], later = [];
    for (const f of all) {
      const at = f.run.uses.explosion || [], t = f.run.frames.t[f.i], gap = f.run.frames.gap[f.i];
      if (within(t, gap, at[0])) first.push(f);
      else if (at.slice(1).some((from) => within(t, gap, from))) later.push(f);
    }
    add('explosion · first use', first); add('explosion · rest', later);
  };
  PHASES.forEach((name, number) => {
    const of = all.filter(({ run, i }) => (CUT[name] ? run.frames.flags[i] & CUT[name] : run.frames.phase[i] === number));
    if (of.length || NAMED.includes(name)) add(name, of);
    const use = USED[name];
    if (use) {
      const first = ({ run, i }) => within(run.frames.t[i], run.frames.gap[i], run.uses[use]);
      // The first two seconds are taken by the clock, whatever stage the sortie has got to; the rest is what else the phase holds.
      add(`${name} · first use`, all.filter(first));
      add(`${name} · rest`, of.filter((f) => !first(f)));
    }
    if (name === 'missile') explosions();
  });
  return rows;
}

// How far apart two rows were drawn: the share of time at each scale is laid out in order and compared all the way along. Where each
// row held one scale this is the difference of the two, and a change part way does not cancel out of it as it does out of a mean.
function apart(a, b) {
  const steps = [...a.scales, ...b.scales.map(([scale, share]) => [scale, -share])].sort((x, y) => x[0] - y[0]); let over = 0, far = 0;
  for (let k = 0; k + 1 < steps.length; k++) { over += steps[k][1]; far += Math.abs(over) * (steps[k + 1][0] - steps[k][0]); }
  return far;
}
const alike = (a, b) => !a.frames || !b.frames || apart(a, b) <= SCALE_APART + 1e-9;
const sameBudget = (a, b) => Math.abs(a.budget - b.budget) <= BUDGET_APART * Math.max(a.budget, b.budget);
const stallOf = (r) => r.stall || (r.stalled >= 0 ? 'put in' : 0);
// Whether runs differ in something that must be the same for any of them to be compared.
export const mixed = (runs) => new Set(runs.map((r) => JSON.stringify([r.tier, r.card, r.size || null, !!r.why, stallOf(r)]))).size > 1;
// Whether a version's runs held the drawing scale asked for, in every frame that counts.
export const holds = (run, size) => run.frames.scale.every((scale, i) => run.frames.flags[i] & OUT || Math.abs(scale - size) <= .005);
// `slack` is the difference, pair by pair, that the browser's own clock could have made.
const CLOSE = 'too close to call';
const lean = (differences, slack = []) => {
  const over = (k) => (slack[k] || 0) + NEARLY;
  if (!differences.length) return 'no pair';
  if (differences.every((d, k) => d < -over(k))) return 'new lower in every pair';
  if (differences.every((d, k) => d > over(k))) return 'new higher in every pair';
  if (differences.every((d) => Math.abs(d) <= NEARLY)) return 'the same in every pair';
  return differences.every((d, k) => Math.abs(d) <= over(k)) ? CLOSE : 'mixed';
};

// Old beside new, row by row, with which way each pair leans. Lower is better for every measure: the 75th, the 99th, and behind
// and stops together. `job` is every run of the job, which gives the one refresh and says whether verdicts can be given at all.
// There is none where the runs are mixed or the two were drawn at different scales, and none on time lost where the counts of the
// refresh disagree or the two meant different times between draws. A lean in time lost must be there by the least count and by the
// most, and a lean in a frame time must be more than those two are apart.
export function compare(oldRuns, newRuns, job = [...oldRuns, ...newRuns]) {
  const pairs = [...new Set(oldRuns.map((r) => r.pair))].filter((p) => newRuns.some((r) => r.pair === p)).sort((a, b) => a - b);
  const refresh = refreshFor(job), unlike = mixed(job), unsure = countsApart(job), [least, most] = ends(job);
  const of = (runs, pair, by = refresh) => rowsOf(runs.filter((r) => r.pair === pair), by);
  const olds = rowsOf(oldRuns.filter((r) => pairs.includes(r.pair)), refresh), news = rowsOf(newRuns.filter((r) => pairs.includes(r.pair)), refresh);
  const each = pairs.map((p) => [of(oldRuns, p), of(newRuns, p)]), named = (rows, name) => rows.find((r) => r.name === name) || { frames: 0 };
  const names = [...new Set([...olds, ...news].map((r) => r.name))];
  const byEnds = [least, most].map((by) => pairs.map((p) => [of(oldRuns, p, by), of(newRuns, p, by)]));
  const lost = (name) => {
    const [one, other] = byEnds.map((sets) => lean(sets.map(([o, n]) => [named(o, name), named(n, name)]).filter(([o, n]) => o.frames && n.frames).map(([o, n]) => n.lostMin - o.lostMin)));
    return one === other ? one : CLOSE;
  };
  return names.map((name) => {
    const old = named(olds, name), fresh = named(news, name), both = each.map(([o, n]) => [named(o, name), named(n, name)]).filter(([o, n]) => o.frames && n.frames);
    const like = alike(old, fresh) && both.every(([o, n]) => alike(o, n)), row = { name, old, new: fresh, pairs: both.length, like, mixed: unlike, verdict: null, noLost: null };
    if (unlike || !like || !both.length) return row;
    if (unsure) row.noLost = 'the counts of the refresh disagree';
    else if (![[old, fresh], ...both].every(([o, n]) => sameBudget(o, n))) row.noLost = 'the two meant different times between draws';
    // A pair too short for a 99th percentile is held to its longest frame.
    const full = both.every(([o, n]) => o.p99 !== null && n.p99 !== null), tail = full ? 'p99' : 'worst';
    const slack = both.map(([o, n]) => (most - least) * Math.max(o.budget, n.budget) / refresh), way = (key) => lean(both.map(([o, n]) => n[key] - o[key]), slack);
    row.verdict = { p75: way('p75'), [tail]: way(tail), lost: row.noLost ? null : lost(name) }; row.stop = way('worst');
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
    const said = !both ? '' : !found?.pairs ? '  no pair with both' : found.mixed ? '  MIXED runs: no verdict' : !found.like ? '  NOT LIKE FOR LIKE: no verdict' : `  ${way(found)} (${found.pairs} pair${found.pairs === 1 ? '' : 's'})`;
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

const cardName = (card) => /ANGLE \([^,]*, (.*?)(?: \(0x| Direct3D|,|\)$)/.exec(card || '')?.[1] || card || 'an unknown card';

// The words every line must carry: a phone level on a desktop card is not a phone, a watched run is not a timing, and a stop that
// was put in is not the game's.
export function stamp(run) {
  const stall = stallOf(run);
  return [run.tier === 'phone' ? `phone level on ${cardName(run.card)}, not a phone` : null, run.why ? 'NOT A TIMING' : null, stall ? `A STOP WAS PUT IN${run.stall ? `, ${run.stall} ms` : ''}` : null].filter(Boolean).map((s) => ` · ${s}`).join('');
}

// A stop of known length put into the first take-off: whether it came out there at its length, and among the stops. `lead` is the
// wait measured from the draw before to the moment it began, since an ordinary gap is no guide to it: the card catches up while the
// page is held.
export function stallFound(run, stall) {
  const i = run.stalled, f = run.frames;
  if (!(i >= 0 && i < f.gap.length)) return { ok: false, seen: { stalled: i } };
  const budget = f.every[i] * run.refresh, takeOff = (of) => rowsOf([of]).find((r) => r.name === 'take-off'), row = takeOff(run);
  const without = takeOff({ ...run, frames: { ...f, gap: f.gap.map((gap, k) => (k === i ? budget : gap)) } });
  const seen = { gap: f.gap[i], waited: run.lead, stage: PHASES[f.phase[i]], usual: row.p50, worstOfTakeOff: row.worst, addedToStops: Math.round((row.stops - without.stops) * 10) / 10 };
  return { ok: seen.stage === 'take-off' && Math.abs(seen.gap - seen.waited - stall) <= 20 && row.worst >= seen.gap && seen.addedToStops >= seen.gap - budget - 20, seen };
}

// All that is said about a set of runs, as lines. The runs are of one level.
export function tables(runs) {
  if (!runs.length) return ['no runs'];
  const out = [], say = (...lines) => out.push(...lines), head = runs[0];
  say(`Frame times by phase, ${head.tier} level on ${cardName(head.card)}. All times in milliseconds.`);
  const refresh = refreshFor(runs), watched = runs.some((r) => r.why);
  if (mixed(runs)) say('MIXED: these runs differ in level, card, drawing size, watching or a stop put in: no verdict is given on them.');
  const held = !head.size ? 'left free' : runs.every((r) => holds(r, head.size)) ? `held at ${head.size}` : `asked for ${head.size}, and not every run held it`;
  say(`Drawing scale ${held}. The scale column is what was seen, weighted by time.`);
  say(`Budgets are counted in one refresh for all the runs: ${refresh.toFixed(2)} ms, the median of ${runs.length} count${runs.length === 1 ? '' : 's'}. Each run's own count is listed with it.`);
  say(`The counts run from ${ends(runs).map((v) => v.toFixed(2)).join(' to ')} ms. A frame time that differs by less than that, or time lost that leans one way by the least count and not by the most, is ${CLOSE}.`);
  if (countsApart(runs)) say(`The counts are more than ${REFRESH_APART * 100} per cent apart, so no verdict is given on time lost.`);
  say('The local server sends no-store, so files are fetched again in a warm start too; what a warm start keeps is the compiled shaders.');
  const reads = runs.flatMap((r) => (r.read ? r.read.all || [r.read.ms] : []));
  say(`The script that reads the game for the pilot takes about ${reads.length ? middle(reads).toFixed(2) : '?'} ms in the page (median of ${reads.length} sample${reads.length === 1 ? '' : 's'}).`);
  say('That is the script alone. Not measured: the evaluate and reply of the browser, the second call for the mouse on most desktop ticks, and the mouse and key events.');
  say('The pilot reads every 30 to 40 ms, and all of this is inside these frame times.');
  say('Screenshots the sortie asks for are answered without being taken.');
  say('Weapon view, look back and turn are cut from the whole flight by their flags; their frames are also in the rows of their stages.');
  say('A frame goes to the phase it ends in, so a stop that crosses from one phase into the next counts in the second.');
  say('A frame is in a first-use row when its gap overlaps the two seconds from the use.');
  say('Second take-off runs from the controls of the new sortie to the height that ends the first; what follows is second climb.');
  say('Time lost is in ms, a minute of the row and in all.');
  say('Behind: lost by being slow. Gap less budget is added over each second of an unbroken stretch and counted where that comes above nothing.');
  say('Stops: frames of two and a half budgets or more and twice the middle gap of their second. Their gap less budget is counted here and nowhere else.');
  say('Hitch excess: gap less budget over frames of a budget and a half or more. It counts hitches and is never the ranking.');
  say('Whole deficit: the time of the row less its budgets, never below nothing, as a check on the other sums.');
  say('Jitter leaves a little behind (about 0.1 s a minute at 1 ms either way, 0.4 s at 4 ms), so a small figure is not a finding.');
  if (watched) say('NOT A TIMING: the watcher behind the causes costs time of its own.');
  say('', 'Runs:');
  for (const r of runs) {
    const out_ = r.frames.flags.filter((v) => v & OUT).length;
    say(`  ${r.version} pair ${r.pair} ${r.start}: took ${r.seconds ?? '?'} s, ${r.frames.gap.length} frames, ${out_} left out (paused, standing still, hidden or no context)${r.dropped ? `, ${r.dropped} NOT KEPT for want of room` : ''}; refresh ${ms(r.refresh)}; open to ENTER ready ${ms(r.ready)}; ENTER to the first frame answering a control ${ms(r.answered)}${r.rays ? `; every cloud ray walked in ${r.frames.flags.filter((v) => v & FLAG.rays).length} frames` : '; this version has no flag for the cloud rays'}`);
  }
  const starts = [...new Set(runs.map((r) => r.start))], versions = ['old', 'new'].filter((v) => runs.some((r) => r.version === v));
  for (const start of starts) {
    const of = (v) => runs.filter((r) => r.start === start && r.version === v), sets = {};
    for (const version of versions.filter((v) => of(v).length)) {
      sets[version] = rowsOf(of(version), refresh);
      const title = `${version}, ${start} start, ${of(version).length} run${of(version).length > 1 ? 's' : ''} pooled`;
      say('', `${title}, frame times:`, columns(HEAD, WIDE), ...sets[version].map(line));
      say('', `${title}, time lost:`, columns(SUMS_HEAD, SUMS), ...sets[version].map(sumsLine));
    }
    const rows = Object.keys(sets).length > 1 ? compare(of('old'), of('new'), runs) : null;
    say('', ...ranked(sets, rows, 'lost', `${start} start, ranked by behind and stops together, in all:`,
      ['behind', 'stops', 'together', 'a minute'], (r) => [ms(r.behind), ms(r.stops), ms(r.lost), ms(r.lostMin)], 13, (r) => (r.noLost ? `no verdict on time lost: ${r.noLost}` : `lost a minute ${r.verdict.lost}`)));
    say('', ...ranked(sets, rows, 'worst', `${start} start, ranked by longest stop:`, ['longest'], (r) => [ms(r.worst)], 13, (r) => `longest ${r.stop}`));
    if (!rows) continue;
    const pairs = Math.max(0, ...rows.map((r) => r.pairs));
    say('', `old beside new, ${start} start, ${pairs} pair${pairs === 1 ? '' : 's'}. Two pairs leaning one way is a lead, not proof.`);
    for (const r of rows) {
      if (!r.old.frames && !r.new.frames) continue;
      const pick = (s) => (s.frames ? `p50 ${ms(s.p50)} p75 ${ms(s.p75)} p95 ${ms(s.p95)} p99 ${ms(s.p99)} worst ${ms(s.worst)} behind and stops a minute ${ms(s.lostMin)} scale ${s.scale.toFixed(2)} frames ${s.frames}` : 'no frames');
      const said = ([k, v]) => (k !== 'lost' ? `${k} ${v}` : v ? `behind and stops ${v}` : `behind and stops: no verdict, ${r.noLost}`);
      const verdict = r.mixed ? 'MIXED runs: no verdict' : !r.like ? `NOT LIKE FOR LIKE, the time spent at each scale is more than ${SCALE_APART} apart: no verdict` : !r.verdict ? 'no pair with both: no verdict' : `${Object.entries(r.verdict).map(said).join(', ')} (${r.pairs} pair${r.pairs === 1 ? '' : 's'})`;
      say(`  ${r.name}`, `    old ${pick(r.old)}`, `    new ${pick(r.new)}`, `    ${verdict}`);
    }
  }
  if (watched) for (const r of runs.filter((r) => r.why)) say('', `${r.version} pair ${r.pair} ${r.start}, the thirty longest gaps and what was seen in each:`, ...causes(r));
  // Marked if any run was watched or had a stop put in, not only the first.
  const marked = runs.find(stallOf);
  const tail = stamp({ tier: head.tier, card: head.card, why: watched, stall: marked?.stall, stalled: marked?.stalled });
  return tail ? out.map((l) => (l ? l + tail : l)) : out;
}
