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
export const FIRST = 2000, FEW = 300, FULL = 1.5, SCALE_APART = .02;
// These three are not stages of the sortie: they are cut from the whole flight by a flag, and their frames stay in their stages too.
const CUT = { 'weapon view': FLAG.view, 'look back': FLAG.back, turn: FLAG.turn };
// Rows kept even when empty, so that a stage that never flew is seen to be missing.
const NAMED = PHASES.slice(0, 11);
const USED = { 'take-off': 'takeoff', gun: 'gun', bomb: 'bomb', missile: 'missile', 'weapon view': 'view' };

// The nearest frame at or above the share asked for: always a time that was really seen.
const rank = (sorted, q) => sorted[Math.max(0, Math.ceil(q * sorted.length - 1e-9) - 1)];

export function stats(gaps, budgets, scales) {
  const n = gaps.length;
  if (!n) return { frames: 0 };
  const sorted = [...gaps].sort((a, b) => a - b);
  let time = 0, excess = 0, scaled = 0, meant = 0, over22 = 0, over33 = 0, over50 = 0, over100 = 0;
  for (let i = 0; i < n; i++) {
    const gap = gaps[i], budget = budgets[i];
    time += gap; scaled += scales[i] * gap; meant += budget * gap;
    // Less than a budget and a half over is the clock's own jitter.
    if (gap >= FULL * budget) excess += gap - budget;
    if (gap > 22) over22++; if (gap > 33) over33++; if (gap > 50) over50++; if (gap > 100) over100++;
  }
  return {
    frames: n, time, p50: rank(sorted, .5), p75: rank(sorted, .75), p95: rank(sorted, .95), p99: n < FEW ? null : rank(sorted, .99),
    longest: n < FEW ? sorted.slice(-5).reverse() : null, worst: sorted[n - 1], over22, over33, over50, over100,
    excess, perMinute: excess * 60000 / time, scale: scaled / time, budget: meant / time,
  };
}

// The frames that count, from several runs, as { run, i }: none drawn while paused, hidden or without a graphics context.
function counted(runs) {
  const list = [];
  for (const run of runs) for (let i = 0; i < run.frames.gap.length; i++) if (!(run.frames.flags[i] & OUT)) list.push({ run, i });
  return list;
}
const summed = (list) => stats(
  list.map(({ run, i }) => run.frames.gap[i]),
  list.map(({ run, i }) => run.frames.every[i] * run.refresh),
  list.map(({ run, i }) => run.frames.scale[i]),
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
  if (differences.every((d) => d < 0)) return 'new lower in every pair';
  if (differences.every((d) => d > 0)) return 'new higher in every pair';
  return differences.every((d) => d === 0) ? 'the same in every pair' : 'mixed';
};

// Old beside new, row by row, with which way each pair leans. Lower is better for all three measures. Where the two were drawn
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
    row.verdict = { p75: lean(both.map(([o, n]) => n.p75 - o.p75)), [tail]: lean(both.map(([o, n]) => n[tail] - o[tail])), perMinute: lean(both.map(([o, n]) => n.perMinute - o.perMinute)) };
    return row;
  });
}

const ms = (v) => (v === null || v === undefined ? '-' : v.toFixed(1));
const columns = (cells, widths) => cells.map((c, k) => (k ? String(c).padStart(widths[k]) : String(c).padEnd(widths[k]))).join(' ');
const WIDE = [28, 7, 7, 7, 7, 7, 5, 5, 5, 5, 8, 9, 9, 6, 6];
const HEAD = ['', 'frames', 'p50', 'p75', 'p95', 'p99', '>22', '>33', '>50', '>100', 'worst', 'lost/min', 'lost all', 'scale', 'budget'];
const line = (row) => (row.frames
  ? columns([row.name, row.frames, ms(row.p50), ms(row.p75), ms(row.p95), ms(row.p99), row.over22, row.over33, row.over50, row.over100, ms(row.worst), ms(row.perMinute), ms(row.excess), row.scale.toFixed(2), ms(row.budget)], WIDE)
    + (row.longest ? `  ${row.frames} frames, five longest: ${row.longest.map(ms).join(' ')}` : '')
  : `${row.name.padEnd(WIDE[0])} no frames`);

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
  say('Lost: the sum of gap less budget over frames that took a budget and a half or more, per minute of the row and in all.');
  if (head.why) say('NOT A TIMING: the watcher behind the causes costs time of its own.');
  say('', 'Runs:');
  for (const r of runs) {
    const out_ = r.frames.flags.filter((v) => v & OUT).length;
    say(`  ${r.version} pair ${r.pair} ${r.start}: took ${r.seconds ?? '?'} s, ${r.frames.gap.length} frames, ${out_} left out (paused, standing still, hidden or no context)${r.dropped ? `, ${r.dropped} NOT KEPT for want of room` : ''}; refresh ${ms(r.refresh)}; open to ENTER ready ${ms(r.ready)}; ENTER to the first frame answering a control ${ms(r.answered)}${r.rays ? `; every cloud ray walked in ${r.frames.flags.filter((v) => v & FLAG.rays).length} frames` : '; this version has no flag for the cloud rays'}`);
  }
  const starts = [...new Set(runs.map((r) => r.start))], versions = ['old', 'new'].filter((v) => runs.some((r) => r.version === v));
  for (const start of starts) for (const version of versions) {
    const set = runs.filter((r) => r.start === start && r.version === version); if (!set.length) continue;
    const rows = rowsOf(set), some = rows.filter((r) => r.frames), title = `${version}, ${start} start, ${set.length} run${set.length > 1 ? 's' : ''} pooled`;
    say('', `${title}:`, columns(HEAD, WIDE), ...rows.map(line));
    say('', `${title}, ranked by total lost time:`, ...[...some].sort((a, b) => b.excess - a.excess).map((r, k) => `  ${String(k + 1).padStart(2)}. ${r.name.padEnd(28)} ${ms(r.excess).padStart(10)} ms lost, ${ms(r.perMinute)} a minute, over ${(r.time / 1000).toFixed(1)} s flown`));
    say('', `${title}, ranked by longest stop:`, ...[...some].sort((a, b) => b.worst - a.worst).map((r, k) => `  ${String(k + 1).padStart(2)}. ${r.name.padEnd(28)} ${ms(r.worst).padStart(10)} ms`));
  }
  if (versions.length > 1) for (const start of starts) {
    const of = (v) => runs.filter((r) => r.start === start && r.version === v), rows = compare(of('old'), of('new'));
    const pairs = Math.max(0, ...rows.map((r) => r.pairs));
    say('', `old beside new, ${start} start, ${pairs} pair${pairs === 1 ? '' : 's'}. Two pairs leaning one way is a lead, not proof.`);
    for (const r of rows) {
      if (!r.old.frames && !r.new.frames) continue;
      const pick = (s) => (s.frames ? `p50 ${ms(s.p50)} p75 ${ms(s.p75)} p95 ${ms(s.p95)} p99 ${ms(s.p99)} worst ${ms(s.worst)} lost/min ${ms(s.perMinute)} scale ${s.scale.toFixed(2)} frames ${s.frames}` : 'no frames');
      const verdict = !r.like ? `NOT LIKE FOR LIKE, the scales differ by more than ${SCALE_APART}: no verdict` : !r.verdict ? 'no pair with both: no verdict' : `${Object.entries(r.verdict).map(([k, v]) => `${k === 'perMinute' ? 'lost/min' : k} ${v}`).join(', ')} (${r.pairs} pair${r.pairs === 1 ? '' : 's'})`;
      say(`  ${r.name}`, `    old ${pick(r.old)}`, `    new ${pick(r.new)}`, `    ${verdict}`);
    }
  }
  if (runs.some((r) => r.why)) for (const r of runs.filter((r) => r.why)) say('', `${r.version} pair ${r.pair} ${r.start}, the thirty longest gaps and what was seen in each:`, ...causes(r));
  const tail = stamp(head);
  return tail ? out.map((l) => (l ? l + tail : l)) : out;
}
