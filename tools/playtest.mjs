// What the test version recorded, for the owner: the sessions there are, one of them as a page, and taking the whole thing down.
//   node tools/playtest.mjs list                       the sessions of the last thirty days
//   node tools/playtest.mjs page SESSION [--out FILE]  one session as a page, in out/playtest/ unless told otherwise
//   node tools/playtest.mjs key ADDRESS                makes a new key and the link that has it; an older link stops recording
//   node tools/playtest.mjs down --yes                 the address, and then every record, are deleted
// It reads as whoever is logged in to wrangler; the address itself gives nothing back. `--local DIR` reads what `wrangler dev` kept there.
import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { STEP } from '../rebuild/playtest/recorder.js';

const HERE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), DATABASE = 'range-playtest', DAYS = 30;
export const CONFIG = path.join(HERE, 'deploy/playtest'), WRANGLER = 'npx --yes wrangler@4.105.0', ENV = { ...process.env, WRANGLER_SEND_METRICS: 'false' };
export function wrangler(args, { quiet = true, input = null } = {}) {
  if (args.some((a) => /["%$`]/.test(a))) throw new Error('an argument the shell would change');
  const r = spawnSync(`${WRANGLER} ${args.map((a) => (/^[\w./:@=-]+$/.test(a) ? a : `"${a}"`)).join(' ')}`, { cwd: CONFIG, shell: true, encoding: 'utf8', maxBuffer: 1 << 28, ...(input === null ? {} : { input }), stdio: [input === null ? 'ignore' : 'pipe', quiet ? 'pipe' : 'inherit', quiet ? 'pipe' : 'inherit'], env: ENV });
  return { ok: r.status === 0, out: r.stdout || '', said: r.stderr || '' };
}
export function ask(sql, { local = null } = {}) {
  const r = wrangler(['d1', 'execute', DATABASE, ...(local ? ['--local', '--persist-to', path.resolve(local)] : ['--remote']), '--json', '--command', sql]);
  if (!r.ok) throw new Error(`the database did not answer: ${(r.said + r.out).slice(-600)}`); return JSON.parse(r.out.slice(r.out.indexOf('['))).at(-1).results;
}
const since = () => Date.now() - DAYS * 86400000;
export const recordsOf = (session, how) => { if (!/^[0-9a-f]{16}$/.test(session)) throw new Error('a session is sixteen letters and figures'); return ask(`SELECT seq, at, body FROM records WHERE session = '${session}' AND at >= ${since()} ORDER BY seq`, how); };

// The records of one session put together again.
export function joined(records) {
  const all = records.map((r) => ({ ...JSON.parse(r.body), at: r.at })), get = (k) => all.flatMap((r) => r[k] || []).sort((a, b) => a.t - b.t), first = all[0], seqs = new Set(all.map((r) => r.seq));
  let missing = 0; for (let i = 0; i <= Math.max(...seqs); i++) if (!seqs.has(i)) missing++;
  return { id: first.id, began: first.at - first.sent * 1000, about: all.find((r) => r.about)?.about, ready: all.find((r) => r.ready)?.ready, rows: get('rows'), events: get('events'), errors: get('errors'), turns: get('turns'), tilt: get('tilt'), missing, lost: all.reduce((s, r) => s + (r.lost || 0), 0) };
}

// The time that a share of all the pictures in these windows took no longer than, from the counts by length: right to one part in twenty.
export function within(rows, share) {
  const counts = new Map(); let all = 0; for (const r of rows) for (const [k, n] of r.bins) { counts.set(k, (counts.get(k) || 0) + n); all += n; } if (!all) return null;
  let left = Math.min(all - 1, Math.floor(all * share)); for (const [k, n] of [...counts].sort((a, b) => a[0] - b[0])) { if (left < n) return Math.min(STEP.from * STEP.by ** (k - .5), Math.max(...rows.map((r) => r.most))); left -= n; }
}

// ---- one session as a page
const safe = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`), SEA = -82.6;
let places; const placesOf = () => (places ??= ['west', 'east'].flatMap((s) => JSON.parse(readFileSync(path.join(HERE, `rebuild/picture/data/landmarks_${s}.json`))).sites.map((x) => [x.name, x.at[0], x.at[2]])).concat([['the runway', 11, -1116]]));
export const nearest = ([x, , z]) => { const [name, off] = placesOf().map(([n, a, b]) => [n, Math.hypot(a - x, b - z)]).sort((a, b) => a[1] - b[1])[0]; return off < 400 ? `at ${name}` : `${(off / 1609.34).toFixed(1)} miles from ${name}`; };
const clockOf = (at) => new Date(at).toLocaleTimeString('en-GB', { hour: 'numeric', minute: '2-digit', hour12: true, timeZone: 'Europe/London' }).replace(/\s/g, '').toLowerCase(), dayOf = (at) => new Date(at).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/London' });
const mark = (t) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`, middle = (list) => { const s = [...list].sort((a, b) => a - b); return s.length ? s[s.length >> 1] : null; }, feet = (y) => Math.max(0, Math.round((y - SEA) * 3.281 / 10) * 10).toLocaleString('en-GB');
const EVENTS = { enter: 'entered the aircraft', menu: 'back to the menu', pause: 'paused', resume: 'resumed', 'take-off': 'took off', landing: 'landed', crash: 'crashed', restart: 'started again', gun: 'fired the gun', bomb: 'dropped a bomb', missile: 'fired a missile', hit: 'hit', kill: 'destroyed', 'view lost': 'the browser lost the view', 'view back': 'the view came back', hidden: 'page out of sight', seen: 'page back in sight', lock: 'the screen lock was asked for and answered', sound: 'sound' };
export const saying = (e) => `${EVENTS[e.k]}${e.k === 'gun' ? `, ${e.n} rounds` : e.k === 'landing' ? `, ${e.n} m/s down` : e.what ? ` ${e.k === 'crash' ? `(${e.what})` : e.what}` : ''}`;
const ENDED = { open: 'The page before this one was ended by the browser while it was on show', hidden: 'The page before this one was ended while it was out of sight', left: 'The page before this one was left or reloaded by hand' };

function chart({ title, unit, series, rows, marks = [], lines = [] }) {
  const W = 900, H = 230, L = 44, R = 12, T = 26, B = 24, begin = Math.max(0, rows[0].t - rows[0].d / 1000), end = Math.max(begin + 1, rows.at(-1).t), top = Math.max(1, ...lines.map((l) => l.at), ...rows.flatMap((r) => series.map((s) => s.of(r) ?? 0))) * 1.12, x = (t) => L + (t - begin) / (end - begin) * (W - L - R), y = (v) => H - B - v / top * (H - T - B);
  const step = [1, 2, 5, 10, 15, 20, 50, 100, 200, 250, 500, 1000, 2000, 5000].find((s) => top / s <= 5) || 10000, across = [10, 30, 60, 120, 300, 600, 1200, 3600].find((s) => (end - begin) / s <= 9) || 7200; let g = '';
  for (let v = 0; v <= top; v += step) g += `<line class="grid" x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}"/><text x="${L - 8}" y="${y(v) + 4}" text-anchor="end">${v.toLocaleString('en-GB')}</text>`;
  for (let t = Math.ceil(begin / across) * across; t <= end; t += across) g += `<text x="${Math.min(W - R - 12, x(t))}" y="${H - 6}" text-anchor="middle">${mark(t)}</text>`;
  for (const m of marks) g += `<line class="mark" x1="${x(m.t)}" x2="${x(m.t)}" y1="${T - 12}" y2="${T - 3}"/>`;
  for (const l of lines) g += `<line class="aim" x1="${L}" x2="${W - R}" y1="${y(l.at)}" y2="${y(l.at)}"/><text x="${W - R}" y="${y(l.at) - 5}" text-anchor="end">${l.name}</text>`;
  series.forEach((s, i) => { let d = '', last = null; for (const r of rows) { const v = s.of(r); if (v == null) { last = null; continue; } const at = r.t - r.d / 2000; d += `${last !== null && at - last < 15 ? 'L' : 'M'}${x(at).toFixed(1)} ${y(v).toFixed(1)}`; last = at; } g += `<path class="s${i + 1}" d="${d}"/>`; });
  const points = rows.map((r) => [+x(r.t - r.d / 2000).toFixed(1), `${mark(r.t)} · ${series.map((s) => `${s.name.toLowerCase()} ${s.of(r) == null ? 'not known' : `${Math.round(s.of(r) * 10) / 10} ${unit}`}`).join(', ')}`]);
  return `<figure><figcaption>${title}${series.length > 1 ? `<span class="key">${series.map((s, i) => `<i class="k${i + 1}"></i>${s.name}`).join('')}</span>` : ''}</figcaption><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${title}" data-points="${safe(JSON.stringify(points))}">${g}<line class="hair" y1="${T}" y2="${H - B}" x1="-9" x2="-9"/></svg><output></output></figure>`;
}

// The screen at the start and at each change, and the tilt's readings. The last second of a count that the page going out of sight cut short is not a whole one.
function phone(s, table) {
  const turns = s.turns || [], tilt = s.tilt || [], seconds = tilt.flatMap((x) => x.n);
  return `${turns.length ? `<h2>The screen, at the start and at each change</h2>${table(['When', 'Page', 'Screen', 'Insets: top, right, bottom, left', 'Angle', 'Picture held at', 'Turned in the page', 'Longest picture in the second after'], turns.map((x) => [mark(x.t), x.inner.join(' × '), x.screen.join(' × '), x.insets.join(', '), `${x.angle}°`, x.hold == null ? '' : `${x.hold}°`, x.turn == null ? '' : `${x.turn}°`, x.worst == null ? '' : `${Math.round(x.worst)} ms`]))}` : ''}
${tilt.length ? `<h2>Tilt readings</h2><p>${middle(seconds)} a second in the usual second, ${Math.min(...seconds)} in the fewest. The longest gap was ${Math.round(Math.max(...tilt.map((x) => x.gap)))} ms.</p><details><summary>Every second</summary>${table(['From', 'Readings in each second', 'Longest gap'], tilt.map((x) => [mark(x.t), x.n.join(', '), `${Math.round(x.gap)} ms`]))}</details>` : ''}`;
}

export function pageOf(s) {
  // While the view is lost nothing is drawn, so its time makes no rate.
  const flying = s.rows.filter((r) => r.s === 'flying'), long = flying.filter((r) => r.d >= 2500), usual = long.length ? long : flying, rate = (r) => (r.s === 'lost' ? null : 1000 * r.n / r.sum), tile = (name, value, more = '') => `<div><dt>${name}</dt><dd>${value}</dd>${more ? `<dd class="more">${more}</dd>` : ''}</div>`, about = s.about, ready = s.ready;
  const worst = [...flying].sort((a, b) => b.most - a.most).slice(0, 8), before = (t) => s.events.filter((e) => e.t <= t + .3 && t - e.t < 4).slice(-2).map(saying).join('; ');
  const first = flying.filter((r) => r.t < flying[0].t + 300), last = flying.filter((r) => r.t > flying.at(-1).t - 300), heat = flying.length && flying.at(-1).t - flying[0].t > 600;
  const table = (head, rows) => `<div class="wide"><table><thead><tr>${head.map((h) => `<th>${h}</th>`).join('')}</tr></thead><tbody>${rows.map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`, lit = (o) => ({ aircraft: 'the aircraft', weapon: 'a weapon', map: 'the map camera' })[o];
  const marks = s.events.filter((e) => ['take-off', 'landing', 'crash', 'restart', 'kill', 'bomb', 'missile', 'gun', 'view lost'].includes(e.k)), after = about?.after;
  const noteworthy = [after && `${ENDED[after.how]}, ${after.ago} seconds before (session ${after.id}).`, s.missing && `${s.missing} of its records never arrived.`, s.lost && `${s.lost} items were thrown away on the page before they could be sent.`, !ready && 'The game never got as far as the start screen.'].filter(Boolean);
  return `<!doctype html><html lang="en-GB"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'"><title>Session ${s.id} · RANGE</title><style>
:root{color-scheme:light;--ground:#fff;--ink:#191919;--quiet:#666;--line:#e4e4e4;--one:#257de0;--two:#00b894}
@media (prefers-color-scheme:dark){:root{color-scheme:dark;--ground:#191919;--ink:#efefef;--quiet:#9c9c9c;--line:#333;--one:#338ced;--two:#00a888}}
body{margin:0 auto;padding:32px 20px 64px;max-width:940px;background:var(--ground);color:var(--ink);font:15px/1.5 system-ui,sans-serif}h1{font-size:26px;font-weight:600;margin:0 0 4px}h2{font-size:18px;font-weight:600;margin:40px 0 8px}p{margin:0 0 6px}.quiet{color:var(--quiet)}
dl{display:flex;flex-wrap:wrap;gap:18px 40px;margin:24px 0 8px}dt{color:var(--quiet);font-size:13px}dd{margin:0;font-size:24px;font-weight:600}dd.more{font-size:13px;font-weight:400;color:var(--quiet)}
figure{margin:28px 0 0}figcaption{font-weight:600}.key{font-weight:400;margin-left:16px;color:var(--quiet)}.key i{display:inline-block;width:14px;height:3px;margin:0 6px 4px 12px}.k1{background:var(--one)}.k2{background:var(--two)}
svg{display:block;width:100%;height:auto;touch-action:pan-y}svg text{font-size:11px;fill:var(--quiet)}.grid{stroke:var(--line)}.mark,.hair{stroke:var(--quiet)}.aim{stroke:var(--quiet);stroke-width:1.5;stroke-dasharray:6 4}path{fill:none;stroke-width:2;stroke-linejoin:round;stroke-linecap:round}.s1{stroke:var(--one)}.s2{stroke:var(--two)}output{display:block;min-height:1.5em;font-size:13px;color:var(--quiet)}
.wide{overflow-x:auto}table{border-collapse:collapse;font-size:13px;width:100%}th{text-align:left;font-weight:600;border-bottom:1px solid var(--line)}th,td{padding:5px 14px 5px 0;vertical-align:top}td{font-variant-numeric:tabular-nums}summary{cursor:pointer;margin:32px 0 8px;font-weight:600}
</style></head><body><h1>${dayOf(s.began)}, ${clockOf(s.began)}</h1>
<p>${ready ? `${ready.level === 'phone' ? 'Phone' : 'Desktop'} level on ${safe(ready.gpu) || 'a graphics chip the browser did not name'}` : 'The level is not known'}${about ? `, a ${about.screen[0]} × ${about.screen[1]} window at ${about.screen[2]} pixels to the point` : ''}.</p>${about?.home == null ? '' : `<p>${about.home ? 'Run from the Home Screen' : 'Run in the browser'}, which ${about.lock ? 'has' : 'has no'} screen lock.</p>`}<p class="quiet">Build ${safe(about?.build || 'not known')} · session ${s.id}</p>${noteworthy.map((n) => `<p>${n}</p>`).join('')}
<dl>${flying.length ? tile('Usual rate in flight', `${Math.round(1000 / middle(usual.map((r) => r.mid)))} a second`) + tile('Slowest twentieth', `${Math.round(1000 / middle(usual.map((r) => r.slow)))} a second`, 'or slower, in the usual five seconds') + tile('Longest stop in flight', `${Math.round(worst[0].most)} ms`, `at ${mark(worst[0].worst.t)}`) : ''}${ready ? tile('Ready to fly after', `${ready.t.toFixed(1)} s`, `${(ready.kb / 1024).toFixed(1)} MB in ${ready.files} files`) : ''}${s.rows.length ? tile('Fetched in all', `${(s.rows.at(-1).kb / 1024).toFixed(1)} MB`) : ''}</dl>
${s.rows.length > 1 ? chart({ title: 'Pictures a second', unit: 'a second', series: [{ name: 'All pictures', of: rate }, { name: 'Slowest twentieth', of: (r) => (r.s === 'lost' ? null : 1000 / r.slow) }], rows: s.rows, marks, lines: ready?.level === 'phone' ? [{ at: 30, name: 'what a phone aims for, 30' }] : [] }) + '<p class="quiet">The short strokes along the top are shots, hits, take-offs, landings and crashes, listed below.</p>' : ''}
${s.rows.filter((r) => r.work != null).length > 1 ? chart({ title: 'Time to make one picture', unit: 'ms', series: [{ name: 'Work', of: (r) => r.work }], rows: s.rows, lines: [{ at: 33.3, name: 'most there is time for, 33 ms' }] }) : ''}
${s.rows.length > 1 ? chart({ title: 'Height the picture is drawn at', unit: 'pixels', series: [{ name: 'Height', of: (r) => r.size[1] }], rows: s.rows }) : ''}
${flying.length ? `<h2>From one picture to the next, in flight</h2>${table(['', 'The whole flight', 'The usual five seconds'], [['Half within', .5, (r) => r.mid], ['Three quarters within', .75, (r) => r.tail[0]], ['95 in 100 within', .95, (r) => r.slow], ['99 in 100 within', .99, (r) => r.tail[1]], ['The longest', 1, (r) => r.most]].map(([name, q, of]) => [name, `${q === 1 ? Math.round(worst[0].most) : within(flying, q).toFixed(1)} ms`, `${middle(usual.map(of))} ms`]))}<p class="quiet">The whole flight counts all ${flying.reduce((n, r) => n + r.n, 0).toLocaleString('en-GB')} pictures together, to within one part in twenty. The usual five seconds is the middle one of ${usual.length}.</p>` : ''}
${heat ? `<h2>From the first five minutes to the last</h2>${table(['', 'First', 'Last'], [['Pictures a second', ...[first, last].map((l) => Math.round(middle(l.map(rate))))], ['Slowest twentieth', ...[first, last].map((l) => `${Math.round(middle(l.map((r) => r.slow)))} ms`)], ['Time to make one', ...[first, last].map((l) => { const w = middle(l.map((r) => r.work).filter((v) => v != null)); return w == null ? 'not known' : `${w} ms`; })], ['Height drawn at', ...[first, last].map((l) => `${middle(l.map((r) => r.size[1]))} pixels`)]])}` : ''}
${worst.length ? `<h2>The worst moments in flight</h2>${table(['When', 'Stop', 'Where', 'On screen', 'Just before'], worst.map((r) => [mark(r.worst.t), `${Math.round(r.most)} ms`, `${safe(nearest(r.worst.at))}, ${feet(r.worst.at[1])} ft above the sea, heading ${String(r.worst.way).padStart(3, '0')}°`, `following ${lit(r.worst.view)}, ${r.worst.calls} draw calls, ${(r.worst.tris / 1e6).toFixed(2)} million triangles${r.smoke ? `, ${r.smoke} puffs of smoke and flame` : ''}`, safe(before(r.worst.t))]))}` : ''}
${phone(s, table)}
<h2>Errors</h2>${s.errors.length ? table(['When', 'What the page said'], s.errors.map((e) => [mark(e.t), safe(e.text)])) : '<p>None.</p>'}
<h2>What happened</h2>${s.events.length ? table(['When', ''], s.events.map((e) => [mark(e.t), safe(saying(e))])) : '<p>Nothing was recorded.</p>'}
<details><summary>Every five seconds</summary>${table(['Until', 'State', 'Pictures', 'A second', 'Middle', 'Three quarters within', 'Slowest twentieth', '99 in 100 within', 'Longest', 'Work', 'Drawn at', 'Where', 'Speed', 'Draw calls', 'Triangles', 'Enemies out', 'Smoke'], s.rows.map((r) => [mark(r.t), r.s, r.n, rate(r)?.toFixed(1) ?? '', `${r.mid} ms`, `${r.tail[0]} ms`, `${r.slow} ms`, `${r.tail[1]} ms`, `${r.most} ms`, r.work == null ? '' : `${r.work} ms`, r.size.join(' × '), safe(nearest(r.at)), `${Math.round(r.speed * 2.237)} mph`, r.calls, r.tris.toLocaleString('en-GB'), r.enemies, r.smoke]))}</details>
<script>for(const s of document.querySelectorAll('svg')){const p=JSON.parse(s.dataset.points),h=s.querySelector('.hair'),o=s.parentNode.querySelector('output');s.onpointermove=e=>{const b=s.getBoundingClientRect(),x=(e.clientX-b.left)/b.width*900;let n=p[0];for(const q of p)if(Math.abs(q[0]-x)<Math.abs(n[0]-x))n=q;h.setAttribute('x1',n[0]);h.setAttribute('x2',n[0]);o.textContent=n[1]};s.onpointerleave=()=>{h.setAttribute('x1',-9);h.setAttribute('x2',-9);o.textContent=''}}</script></body></html>`;
}

// A record is taken only with the key in the link. The key is handed to the Worker and kept in the link's own file, and is never printed.
export function newKey(address, { run = (args, input) => wrangler(args, { quiet: false, input }), write = writeFileSync, to = path.join(HERE, 'out/playtest/link.txt') } = {}) {
  let home; try { home = new URL(address); } catch { /* said below */ } if (home?.protocol !== 'https:') return { ok: false, said: 'Give the address the deploy printed, with https:// in front.' };
  const key = randomBytes(16).toString('hex'); if (!run(['secret', 'put', 'KEY'], key).ok) return { ok: false, said: 'The key was not taken, and any older link is as it was.' };
  mkdirSync(path.dirname(to), { recursive: true }); write(to, `${home.origin}/#key=${key}\n`); return { ok: true, said: `The link that records is in ${to}` };
}

// The address first, so that nothing new arrives, and then the records: with the address gone nothing else would ever delete them.
export function down(run = (args) => wrangler(args, { quiet: false })) {
  if (!run(['delete', '--force']).ok) return { ok: false, said: 'The address is still up, and nothing was deleted.' };
  return run(['d1', 'delete', DATABASE, '--skip-confirmation']).ok ? { ok: true, said: 'The address and every record are gone.' } : { ok: false, said: `The address is gone but the records are not. Run: npx wrangler d1 delete ${DATABASE}` };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [what, session] = process.argv.slice(2), flag = (n) => { const i = process.argv.indexOf(n); return i < 0 ? null : process.argv[i + 1]; }, how = { local: flag('--local') };
  if (what === 'list') {
    const all = ask(`SELECT session, MIN(at) AS began, MAX(at) AS ended, COUNT(*) AS records, SUM(LENGTH(body)) AS bytes FROM records WHERE at >= ${since()} GROUP BY session ORDER BY began DESC LIMIT 200`, how);
    for (const s of all) console.log(`${s.session}  ${dayOf(s.began)}, ${clockOf(s.began)} to ${clockOf(s.ended)}  ${s.records} records, ${Math.ceil(s.bytes / 1024)} kB`); if (!all.length) console.log('no sessions');
  } else if (what === 'page') {
    const records = recordsOf(session || '', how); if (!records.length) throw new Error('no such session'); const to = path.resolve(flag('--out') || path.join(HERE, `out/playtest/${session}.html`)); mkdirSync(path.dirname(to), { recursive: true }); writeFileSync(to, pageOf(joined(records))); console.log(to);
  } else if (what === 'key') {
    const r = newKey(session); console.log(r.said); process.exit(r.ok ? 0 : 1);
  } else if (what === 'down') {
    if (!process.argv.includes('--yes')) { console.log('This deletes the test address and every record. Make the pages you want to keep first, then: node tools/playtest.mjs down --yes'); process.exit(1); }
    const r = down(); console.log(r.said); process.exit(r.ok ? 0 : 1);
  } else { console.log(readFileSync(fileURLToPath(import.meta.url), 'utf8').split('\n').slice(0, 6).join('\n')); process.exit(1); }
}
