// The test version and its records, with no page and no server: only the test build carries the recorder; the receiving end keeps what is
// right and refuses the rest; the recorder writes down what a flight did and gives up quietly; a session becomes a page.
//   node tools/test_playtest.mjs      (chained from test_flight.mjs)
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import { APP, release } from './release.mjs';
import { RECORDER, SAYS, withRecorder } from './release_playtest.mjs';
import { faults } from './test_words.mjs';
import { down, joined, newKey, pageOf, within } from './playtest.mjs';
import { Recorder } from '../rebuild/playtest/recorder.js';
import { MOST, read } from '../deploy/playtest/record.js';
import worker, { asker } from '../deploy/playtest/worker.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), pass = (name, data = {}) => console.log('PASS', name, JSON.stringify(data)), file = (n) => readFileSync(path.join(root, n), 'utf8');

// ---- which build has it
{
  const live = await release({ write: false }), test = withRecorder(live), texts = (site) => [...site].filter(([n]) => /\.(html|js|mjs|json|svg|txt)$|^_headers$/.test(n)).map(([n, b]) => [n, b.toString('utf8')]), marks = /recorder|playtest|data-build|['"`]\/record|Recording began|noindex|X-Robots-Tag/i;
  assert.deepEqual(texts(live.site).filter(([n, t]) => marks.test(t) || marks.test(n)).map(([n]) => n), [], 'the live build carries something of the recorder');
  assert(!live.modules.includes(RECORDER) && !Object.values(live.asked).flat().includes(RECORDER)); for (const n of ['deploy/site/worker.js', 'deploy/site/wrangler.toml']) assert(!marks.test(file(n)), n);
  // The same marks are found in the test build, or their absence above would say nothing.
  const found = texts(test.site).filter(([n, t]) => marks.test(t) || marks.test(n)).map(([n]) => n).sort(); assert.deepEqual(found, ['_headers', test.recorder, 'index.html', 'mobile.html'].sort());
  for (const [n, b] of live.site) if (!['_headers', 'index.html', 'mobile.html', 'credits.html', APP].includes(n) && !n.startsWith('social/')) assert(test.site.get(n)?.equals(b), `${n} is not the release's own`);
  // Opened from a Home Screen by a manifest the page would lose its key, so the test version offers none.
  assert(!test.site.has(APP)); for (const p of ['index.html', 'mobile.html']) assert(!test.site.get(p).includes('rel="manifest"'), p);
  // Nor does its credits page lead back to the game, for the same reason; it is the release's own otherwise.
  assert.equal(test.site.get('credits.html').toString(), live.site.get('credits.html').toString().replace('<p><a href="../index.html">Play RANGE</a></p>\n', '')); assert(!test.site.get('credits.html').includes('index.html'));
  for (const n of ['index.html', 'mobile.html']) { const t = test.site.get(n).toString('utf8'); assert(t.includes(SAYS) && t.includes(`data-build="${live.version}"`) && /data-build/.test(t.match(/<script type=.module. [^>]*>/)[0])); assert(!/og:|twitter:/.test(t)); }
  assert(![...test.site.keys()].some((n) => n.startsWith('social/'))); assert.deepEqual(texts(test.site).filter(([n]) => found.includes(n)).flatMap(([n, t]) => faults(t).map((f) => `${n}: ${f.text}`)), []); assert.deepEqual(['deploy/playtest/worker.js', 'deploy/playtest/record.js'].flatMap((n) => faults(file(n))), []);
  const names = ['deploy/site', 'deploy/worker', 'deploy/playtest'].map((d) => file(`${d}/wrangler.toml`)), nameOf = (t) => t.match(/^name = "(.*)"/m)[1]; assert.notEqual(nameOf(names[2]), nameOf(names[0])); assert.notEqual(nameOf(names[2]), nameOf(names[1])); assert(!/^routes|custom_domain|pattern/m.test(names[2]), 'the test address must not touch the live one');
  pass('only the test build carries the recorder, and the game in it is the release', { build: live.version, recorder: test.site.get(test.recorder).length });
}

// ---- the receiving end, over a database of the same kind
const db = new DatabaseSync(':memory:'); db.exec(file('deploy/playtest/migrations/0001_records.sql'));
const D1 = { prepare: (sql) => ({ go: db.prepare(sql.replace(/[?]([0-9]+)/g, ':p$1')), args: {}, bind(...a) { this.args = Object.fromEntries(a.map((v, i) => [`p${i + 1}`, v])); return this; }, async first() { return this.go.get(this.args) ?? null; }, async run() { return this.go.run(this.args); } }), async batch(list) { for (const s of list) await s.run(); } };
let let_in = Infinity; const KEY = '0123456789abcdef0123456789abcdef', env = { KEY, RECORDS: D1, RATE: { limit: async ({ key }) => { assert.equal(key, '192.0.2.7'); return { success: let_in-- > 0 }; } }, ASSETS: { fetch: async () => new Response('page') } }, count = () => db.prepare('SELECT COUNT(*) AS n FROM records').get().n;
const HOME = 'https://test.example', post = (body, { headers = {}, method = 'POST' } = {}) => worker.fetch(new Request(`${HOME}/record`, { method, ...(method === 'POST' ? { body, duplex: 'half' } : {}), headers: { origin: HOME, 'content-type': 'application/json', 'cf-connecting-ip': '192.0.2.7', 'user-agent': 'a browser', 'x-record-key': KEY, ...headers } }), env);
const good = () => ({ v: 1, id: '0123456789abcdef', seq: 0, sent: 12.5, about: { build: 'd5dbf5d7779c', screen: [844, 390, 3], touch: true }, rows: [{ t: 12, d: 5000, s: 'flying', n: 150, sum: 5000, mid: 33.3, slow: 40, most: 120, tail: [35, 90], bins: [[26, 149], [39, 1]], work: 12, size: [1266, 585], at: [1, 2, 3], speed: 200, calls: 300, tris: 900000, enemies: 3, smoke: 0, kb: 19000, worst: { t: 11, at: [1, 2, 3], way: 90, view: 'aircraft', calls: 301, tris: 900001 } }], events: [{ t: 9, k: 'gun', n: 30 }], errors: [{ t: 3, text: 'a fault' }] });
{
  assert.equal((await post(JSON.stringify(good()))).status, 204); assert.equal(count(), 1); assert.deepEqual(JSON.parse(db.prepare('SELECT body FROM records').get().body), good());
  assert.equal((await post(JSON.stringify(good()))).status, 204); assert.equal(count(), 1, 'a record sent twice is kept once');
  const charged = () => db.prepare('SELECT SUM(bytes) AS n FROM days').get().n, once = JSON.stringify(good()).length; assert.equal(charged(), once, 'and charged once');
  let asks = 0; const limit = env.RATE.limit; env.RATE.limit = async () => { asks++; return { success: true }; }; for (const key of ['', KEY.slice(1), `${KEY}0`, 'f'.repeat(32)]) assert.equal((await post(JSON.stringify(good()), { headers: { 'x-record-key': key } })).status, 403); assert.equal(asks, 0, 'a stranger uses up nobody\'s allowance'); env.RATE.limit = limit;
  env.KEY = undefined; assert.equal((await post(JSON.stringify(good()))).status, 503); assert.equal((await post(JSON.stringify(good()), { headers: { 'x-record-key': 'undefined' } })).status, 503); env.KEY = KEY;
  for (const [ip, who] of [['192.0.2.7', '192.0.2.7'], [null, 'none'], ['2001:db8:1:2:3:4:5:6', '2001:db8:1:2'], ['2001:db8:1:2::6', '2001:db8:1:2'], ['2001:0DB8:0001:0002:ffff::', '2001:db8:1:2'], ['2001:db8::6', '2001:db8:0:0'], ['::1', '0:0:0:0']]) assert.equal(asker(ip), who, ip);
  const spoil = (f) => { const g = good(); f(g); return JSON.stringify(g); }, refused = {
    'not JSON': ['{', 400], nothing: ['', 400], 'a list': ['[]', 400], 'a name that is not known': [spoil((g) => { g.address = '192.0.2.7'; }), 400], 'one deeper in': [spoil((g) => { g.rows[0].email = 'a'; }), 400], 'a word off the list': [spoil((g) => { g.events[0].k = 'other'; }), 400], 'a number as text': [spoil((g) => { g.rows[0].n = '5'; }), 400],
    'a number out of range': [spoil((g) => { g.rows[0].speed = 1e9; }), 400], 'too many rows': [spoil((g) => { g.rows = Array(21).fill(g.rows[0]); }), 400], 'too long an error': [spoil((g) => { g.errors[0].text = 'x'.repeat(241); }), 400], 'a session of its own making': [spoil((g) => { g.id = "' OR 1=1 --"; }), 400], 'a record too many': [spoil((g) => { g.seq = 1500; }), 400],
    'an angle out of range': [spoil((g) => { g.turns = [{ t: 1, inner: [1, 1], screen: [1, 1], insets: [0, 0, 0, 0], angle: 360 }]; }), 400], 'a turn with a name of its own': [spoil((g) => { g.turns = [{ t: 1, inner: [1, 1], screen: [1, 1], insets: [0, 0, 0, 0], angle: 0, beta: 4 }]; }), 400], 'a second too many': [spoil((g) => { g.tilt = [{ t: 1, n: [1, 1, 1, 1, 1, 1], gap: 1 }]; }), 400],
    'a lock that says something else': [spoil((g) => { g.events = [{ t: 1, k: 'lock', what: 'at main.js' }]; }), 400], 'a sound that says nothing': [spoil((g) => { g.events = [{ t: 1, k: 'sound' }]; }), 400], 'a proto': ['{"__proto__":1,"v":1,"id":"0123456789abcdef","seq":0,"sent":1}', 400],
    'too large': [JSON.stringify(good()) + ' '.repeat(MOST), 413], 'too large, and saying it is small': [new ReadableStream({ start(c) { for (let i = 0; i < 20; i++) c.enqueue(new Uint8Array(1024).fill(32)); c.close(); } }), 413, { 'content-length': '10' }], 'from another page': [JSON.stringify(good()), 403, { origin: 'https://elsewhere.example' }], 'another kind': [JSON.stringify(good()), 415, { 'content-type': 'text/plain' }],
  };
  for (const [what, [body, status, headers]] of Object.entries(refused)) assert.equal((await post(body, { headers })).status, status, what); assert.equal(count(), 1);
  const a = await post('', { method: 'GET' }); assert.equal(a.status, 405); assert.equal(await a.text(), ''); assert.equal(a.headers.get('x-robots-tag'), 'noindex, nofollow'); const page = await worker.fetch(new Request(`${HOME}/`), env); assert.equal(page.status, 200); assert.equal(page.headers.get('x-robots-tag'), 'noindex, nofollow'); const lost = await worker.fetch(new Request(`${HOME}/records`), env), words = await lost.text(); assert.equal(lost.status, 404);
  assert(/There is nothing at this address/.test(words) && /<a href="\/">/.test(words) && !/charlesbee|https?:/.test(words), 'the page for a wrong address sends nobody to another one');
  let_in = 2; const said = []; for (let i = 1; i < 5; i++) said.push((await post(spoil((g) => { g.seq = i; }))).status); assert.deepEqual(said, [204, 204, 429, 429]); assert.equal(count(), 3); let_in = Infinity;
  // A day that is full takes no more, and the next day does.
  const full = db.prepare('SELECT bytes FROM days').get().bytes; db.exec('UPDATE days SET bytes = 11999900'); assert.equal((await post(spoil((g) => { g.seq = 9; }))).status, 429); assert.equal(count(), 3); assert.equal((await post(spoil((g) => { g.seq = 1; }))).status, 204, 'one that is there already is answered on a full day too'); db.exec(`UPDATE days SET bytes = ${full}`);
  // Nothing of the asker is in the database.
  const held = JSON.stringify([db.prepare('SELECT * FROM records').all(), db.prepare('SELECT * FROM days').all()]); assert(!/192\.0\.2\.7|a browser|test\.example|0123456789abcdef0123/.test(held));
  pass('the receiving end keeps a right record and refuses the rest', { refused: Object.keys(refused).length, status: said });
  const day = 86400000, now = Date.now(); db.prepare('INSERT INTO records VALUES (?, 0, ?, ?)').run('a'.repeat(16), now - 30 * day - 1000, '{}'); db.prepare('INSERT INTO records VALUES (?, 0, ?, ?)').run('b'.repeat(16), now - 29 * day, '{}'); db.prepare('DELETE FROM days WHERE day < ?').run(Math.floor(now / day)); db.prepare('INSERT INTO days VALUES (?, 5)').run(Math.floor(now / day) - 40);
  await worker.scheduled({ scheduledTime: now }, env); assert.deepEqual(db.prepare('SELECT session FROM records WHERE seq = 0 ORDER BY session').all().map((r) => r.session[0]), ['0', 'b']); assert.equal(db.prepare('SELECT COUNT(*) AS n FROM days').get().n, 1);
  assert(/^crons = \["\d+ \d+ \* \* \*"\]/m.test(file('deploy/playtest/wrangler.toml'))); pass('a record goes after thirty days and not before');
}

// ---- the recorder over a pretended game
const game = () => {
  const V = (x, y, z) => ({ x, y, z, length: () => Math.hypot(x, y, z) }), target = { name: 'MIG-15', hp: 6, destroyed: false }, calls = [];
  const flight = { position: V(3298, -40, -5206), velocity: V(200, 0, 0), rounds: 150, bombs: 4, crashed: false, crashReason: null, airborneTime: 0, onGround: true, impact: 0 }, view = Object.create({ still: (how) => how === 'stays', draw(how) { calls.push(how); return 'drawn'; }, changed(anew) { calls.push(anew); } }), sizes = Object.create({ work(ms) { calls.push(ms); } });
  view.mobile = true; view.fight = { enemies: { a: { root: { visible: true } } }, smoke: { geometry: { instanceCount: 7 } } };
  return { calls, target, range: { view, flight, sizes, engagement: { airTargets: [target], remaining: 2 }, effects: { targets: [] }, input: { running: false, devCamera: false }, hud: { end: null }, renderer: { info: { render: { calls: 200, triangles: 5e5 } }, domElement: { width: 1266, height: 585 } }, bootTimes: { settle: 12000.4 }, contextLost: false, paused: false, followingMunition: null } };
};
const sent = [], answers = []; const recorder = (store = null) => { const r = new Recorder({ build: 'd5dbf5d7779c', store, send: async (body) => { sent.push(JSON.parse(body)); assert.deepEqual(read(body)[1], '', body); assert(body.length < MOST); const a = answers.shift() ?? 204; if (!a) throw new Error('no line'); return { status: a }; } }); let t = 1000; r.open({ innerWidth: 844, innerHeight: 390, devicePixelRatio: 3, document: { timeline: { get currentTime() { return t; } } } }); r.step = (ms) => { t += ms; }; return r; };
{
  const r = recorder(), { range, target, calls } = game(), { flight, engagement, view, sizes } = range, fly = (n, ms = 33) => { for (let i = 0; i < n; i++) { r.step(ms); assert.equal(view.draw('how'), 'drawn'); } };
  await r.send(); assert(sent[0].about.build && !sent[0].ready); r.start(range, { gpu: 'Pretended \u00e9 chip' }); fly(3); range.input.running = true; fly(10);
  flight.onGround = false; flight.airborneTime = 1.5; fly(1); flight.rounds = 140; fly(3); flight.rounds = 128; target.hp = 5; fly(2); target.hp = 3; fly(30); flight.bombs = 3; engagement.remaining = 1; fly(1); target.hp = 0; target.destroyed = true; fly(1, 180); sizes.work(14.5);
  target.hp = 6; target.destroyed = false; fly(2); flight.onGround = true; flight.airborneTime = 0; flight.impact = 1.24; fly(2); flight.onGround = false; flight.airborneTime = 2; fly(2); flight.crashed = true; flight.crashReason = 'water'; range.hud.end = 'lost'; fly(2);
  view.changed(true); flight.crashed = false; range.hud.end = null; flight.rounds = 150; flight.bombs = 4; flight.onGround = true; flight.airborneTime = 0; fly(4); r.error('Fault at https://192.0.2.7:8443/game/src/main.js?tier=phone:10:5'); r.error('Fault at https://192.0.2.7:8443/game/src/main.js?tier=phone:10:5'); r.close(); await r.send();
  const s = joined(sent.map((b, i) => ({ seq: b.seq, at: Date.now() + i, body: JSON.stringify(b) }))); assert.deepEqual(s.events.map((e) => [e.k, e.what ?? e.n]), [['enter', undefined], ['take-off', undefined], ['gun', 22], ['hit', 'MIG-15'], ['bomb', undefined], ['missile', undefined], ['kill', 'MIG-15'], ['landing', 1.2], ['take-off', undefined], ['crash', 'water'], ['restart', undefined]]);
  assert.deepEqual(s.events.filter((e) => ['hit', 'kill'].includes(e.k)).map((e) => e.n), [3, 3]); assert.deepEqual(s.rows.map((x) => [x.s, x.n]), [['menu', 2], ['flying', 55], ['over', 1], ['flying', 4]]); const flown = s.rows[1]; assert(flown.mid === 33 && flown.most === 180 && flown.work === 14.5 && flown.enemies === 1 && flown.smoke === 7 && flown.sum === 54 * 33 + 180 && flown.worst.calls === 200, JSON.stringify(flown));
  assert.equal(s.errors.length, 1); assert.equal(s.errors[0].text, 'Fault at main.js'); assert.equal(s.ready.gpu, 'Pretended chip'); assert(calls.includes(14.5) && calls.includes(true));
  // What an error may say: the last name of an address, nothing that was asked of it, and nothing of what else runs in the browser.
  const said = (e) => { const q = recorder(); q.error(e); return q.errors[0]?.text; }; for (const [e, want] of [['x at https://h/game/a.js:10:5', 'x at a.js:10:5'], ['https://h/p?q=1:2&name=bob end', 'p end'], ['see https://h/?token=abc#frag', 'see'], ['blob:https://h/1-2', '1-2'], ["at f (https://h/a.js?n=o'brien:1:2)", 'at f (a.js'], ['at C:/Users/someone/a.js', 'at a.js'], ['at C:\\Users\\some one\\a.js:3', 'at a.js:3'], ['at \\\\server\\share\\a.js', 'at a.js'], ['bad link #key=0123456789abcdef0123456789abcdef here', 'bad link here'], ['12 m/s', '12 m/s'],
    ...['chrome-extension://nkbihfbe/inpage.js:1:2', 'moz-extension://1-2/a.js', 'safari-web-extension://A-B/a.js', 'webkit-masked-url://hidden/', `${'x'.repeat(300)} chrome-extension://a/b.js`].map((a) => [`Error: x at ${a}`, undefined])]) assert.equal(said(e)?.trim(), want, e);
  // Out of sight for a minute is not a picture that took a minute.
  r.shown = -1; r.clear(); fly(1, 60000); fly(5); r.close(); assert.equal(r.rows.at(-1).most, 33);
  // Nor is a picture that stayed on the screen through a pause; one that did not stay is timed as ever.
  range.paused = true; fly(5); r.step(120000); assert.equal(view.still('stays'), true); range.paused = false; fly(5); r.close(); assert.deepEqual(r.rows.slice(-2).map((x) => [x.s, x.most]), [['paused', 33], ['flying', 33]]);
  fly(2); r.step(400); assert.equal(view.still('moves'), false); fly(2); r.close(); assert.equal(r.rows.at(-1).most, 433);
  const { work, ...unworked } = s.rows[1], blind = pageOf({ ...s, rows: [...s.rows, { ...unworked, s: 'lost', t: s.rows.at(-1).t + 5, sum: 0, n: 1 }] }); assert(!/undefined|NaN|null|Infinity/.test(blind));
  const page = pageOf(s); assert(page.includes('at Elizabeth Castle') && page.includes('MIG-15') && page.includes('180 ms') && !/undefined|NaN|\[object/.test(page)); const evil = { ...s, errors: [{ t: 1, text: '</script><img src=x onerror=alert(1)>' }] }; assert(!pageOf(evil).includes('<img')); pass('a pretended flight is written down as it went, and becomes a page', { events: s.events.length, rows: s.rows.length });

  // Known times: what each window says, and what they say together, which is neither window's own.
  const run = (...of) => { range.paused = false; range.input.running = true; r.shown = -1; r.clear(); r.state = r.now(); fly(1); for (const [n, ms] of of) fly(n, ms); r.close(); return r.rows.at(-1); };
  const one = run([70, 10], [20, 20], [8, 40], [2, 300]), two = run([300, 10]), three = (w) => [w.mid, w.tail[0], w.slow, w.tail[1], w.most]; assert.deepEqual([three(one), three(two)], [[10, 20, 40, 300, 300], [10, 10, 10, 10, 10]]); assert.equal(one.bins.reduce((n, [, m]) => n + m, 0), 100);
  for (const [q, want] of [[.5, 10], [.75, 10], [.95, 20], [.99, 40]]) assert(Math.abs(within([one, two], q) / want - 1) <= .05, `${q}: ${within([one, two], q)}`); assert.equal(within([], .5), null);
  // ENTER, and paused at once: the stop at ENTER is flight, and so is one that ends in the pause.
  range.input.running = false; r.shown = -1; r.clear(); r.state = r.now(); fly(3, 16); let from = r.rows.length; range.input.running = true; fly(1, 800); range.paused = true; fly(1, 16); fly(2, 16); r.close(); assert.deepEqual(r.rows.slice(from).map((x) => [x.s, x.n, x.most]), [['menu', 2, 16], ['flying', 2, 800], ['paused', 2, 16]]);
  range.paused = false; fly(4, 16); r.close(); from = r.rows.length; range.paused = true; fly(1, 700); r.close(); assert.deepEqual(r.rows.slice(from).map((x) => [x.s, x.n, x.most, x.tail[1]]), [['flying', 1, 700, 700]]); range.paused = false; fly(1); r.rows.length = 0; r.clear();
  // The most a record can come to is still less than the most that is taken; `recorder` holds every one it sends to that.
  for (let i = 0; i < 12; i++) run(...Array.from({ length: 50 }, (_, k) => [1, 2.9 * 1.1 ** k])); assert(r.rows.every((x) => x.bins.length >= 49)); for (let i = 0; i < 40; i++) r.event('kill', { what: 'A NAME OF TWENTY-FOUR CH', n: 99999.5 }); r.said.clear(); for (let i = 0; i < 5; i++) r.error(`${i}${'x'.repeat(239)}`);
  for (let i = 0; i < 14; i++) { r.turns.push({ t: 999999.99, inner: [9999, 9999], screen: [9999, 9999], insets: [999, 999, 999, 999], angle: 270, hold: 270, turn: 270, worst: 999999.9 }); r.tilt.push({ t: 999999.99, n: [999, 999, 999, 999, 999], gap: 999999 }); }
  await r.send(); const big = sent.at(-1); assert(big.rows.length === 12 && big.events.length === 40 && big.errors.length === 5 && big.turns.length === 12 && big.tilt.length === 12); const most = JSON.stringify(big).length; assert(most > 9000 && most < MOST);
  pass('known times come back, by the window and all together, and a stop at ENTER or into a pause is kept', { together: [.5, .75, .95, .99].map((q) => +within([one, two], q).toFixed(1)), largestRecord: most });

  // Failed sending: kept, sent again as it was, and nothing reaches the game.
  sent.length = 0; answers.push(0, 503, 429, 204); const n = r.seq; for (let i = 0; i < 4; i++) await r.send(); assert.deepEqual(sent.map((b) => b.seq), [n, n, n, n]); assert.equal(r.stuck, null); assert.equal(r.wait, 15000);
  for (let i = 0; i < 400; i++) r.event('seen'); assert(r.events.length <= 240 && r.lost > 100); answers.push(400); await r.send(); assert(!r.over && r.lost > 0);
  let ended = 0; r.ended = () => { ended++; }; answers.push(404); await r.send(); assert(r.over && ended === 1 && !Object.hasOwn(view, 'draw') && !Object.hasOwn(view, 'still') && !Object.hasOwn(view, 'changed') && !Object.hasOwn(sizes, 'work')); const before = sent.length; r.event('seen'); await r.send(); fly(3); assert.equal(sent.length, before); pass('a record that fails waits, and an address that is gone ends the recording and gives the game back its own calls');
}
// ---- the screen, the tilt and the sound, over a pretended phone
{
  // A page that hears what is added to it, a screen with a lock, insets read through whatever element asks, and a sound context.
  const heard = () => { const on = new Map(); return { addEventListener: (k, f) => on.set(k, [...(on.get(k) || []), f]), removeEventListener: (k, f) => on.set(k, (on.get(k) || []).filter((g) => g !== f)), say: (k, e) => (on.get(k) || []).forEach((f) => f(e)), listening: () => [...on.values()].reduce((n, l) => n + l.length, 0) }; };
  let t = 1000, answer = () => Promise.resolve(); const insets = { paddingTop: '59px', paddingRight: '0px', paddingBottom: '34px', paddingLeft: '0px' }, asked = [];
  const orientation = { ...heard(), angle: 0 }; Object.setPrototypeOf(orientation, { lock(way) { asked.push(way); return answer(); } });
  const page = { ...heard(), innerWidth: 430, innerHeight: 932, devicePixelRatio: 3, screen: { width: 430, height: 932, orientation }, navigator: { standalone: true }, getComputedStyle: () => ({ ...insets }), document: { createElement: () => ({ style: {} }), documentElement: { appendChild() {} }, timeline: { get currentTime() { return t; } } } };
  const got = [], r = new Recorder({ build: 'd5dbf5d7779c', send: async (body) => { assert.deepEqual(read(body)[1], '', body); assert(body.length < MOST); got.push(JSON.parse(body)); return { status: 204 }; } }); r.ms = () => t; r.open(page);
  const all = (k) => got.flatMap((b) => b[k] || []), events = (k) => all('events').filter((e) => e.k === k).map((e) => e.what), turn = () => new Promise((done) => setTimeout(done, 5));
  await r.send(); assert.deepEqual([got[0].about.home, got[0].about.lock, got[0].about.screen], [true, true, [430, 932, 3]]); assert.deepEqual(got[0].turns.map(({ t: _, ...x }) => x), [{ inner: [430, 932], screen: [430, 932], insets: [59, 0, 34, 0], angle: 0 }], 'the screen at the start');

  // The game comes, holding its picture at 90 on an upright page.
  const { range } = game(), picture = { turns: true, hold: 90, turn: 90 }, context = { ...heard(), state: 'suspended' }, felt = [], tilted = (event) => felt.push(event), touch = { onOrientation: tilted }; Object.assign(range, { picture, audio: { context }, touch });
  assert.equal(page.listening() + orientation.listening(), 3, 'the page is heard for its turns, and no tilt is listened for ahead of the game');
  r.start(range, { gpu: 'Pretended chip' }); const { view } = range, fly = (n, ms = 16) => { for (let i = 0; i < n; i++) { t += ms; view.draw('how'); } };
  range.input.running = true; await r.send(); assert(!all('turns').some((x) => x.hold !== undefined), 'a change waits its second'); fly(70); await r.send(); assert.deepEqual([all('turns')[1].hold, all('turns')[1].turn, all('turns')[1].worst], [90, 90, 16]);

  // The system turns the page under the flight: one long picture, and the insets arrive late. The entry says both, a second on and not before.
  Object.assign(page, { innerWidth: 932, innerHeight: 430 }); orientation.angle = 90; picture.turn = 0; fly(1, 420); Object.assign(insets, { paddingTop: '0px', paddingRight: '59px', paddingBottom: '21px', paddingLeft: '59px' }); fly(30); await r.send(); assert.equal(all('turns').length, 2);
  fly(40); await r.send(); const { t: _, ...turned } = all('turns')[2]; assert.deepEqual(turned, { inner: [932, 430], screen: [430, 932], insets: [0, 59, 21, 59], angle: 90, hold: 90, turn: 0, worst: 420 }); fly(70); await r.send(); assert.equal(all('turns').length, 3, 'nothing changed, nothing written');
  // In a pause nothing is drawn: a page turned by -90, and a hold that changes end for end, are still seen.
  range.paused = true; orientation.angle = -90; picture.turn = 180; t += 100; view.still('stays'); picture.hold = 270; picture.turn = 0; t += 100; touch.onOrientation({ beta: 0, gamma: 50 }); t += 1100; view.still('stays'); await r.send();
  assert.deepEqual(all('turns').slice(3).map((x) => [x.angle, x.hold, x.turn, x.worst]), [[270, 90, 180, undefined], [270, 270, 0, undefined]]); range.paused = false;
  // Before the next look is due the page's own word of a turn is enough.
  orientation.angle = 90; picture.turn = 180; page.say('resize'); await turn(); r.due(true); await r.send(); assert.deepEqual([all('turns').at(-1).angle, all('turns').at(-1).turn], [90, 180]);
  pass('the screen is written down at the start and at each change, with the longest picture in the second after', { turns: all('turns').length });

  // Fifty readings a second for five seconds, two seconds of none, three more of them and then four of none; what a reading said is nowhere.
  r.hush(); await r.send(); const from = all('tilt').length, readings = (n) => { for (let i = 0; i < n; i++) { touch.onOrientation({ alpha: 12.345, beta: 41.117, gamma: -63.219 }); t += 20; } };
  readings(250); t += 2000; readings(150); t += 4000; r.close(); r.hush(); await r.send();
  const counted = all('tilt').slice(from); assert.deepEqual(counted.map((x) => Object.keys(x).sort()), counted.map(() => ['gap', 'n', 't']));
  assert.deepEqual(counted.map((x) => [x.n, x.gap]), [[[50, 50, 50, 50, 50], 20], [[0, 0, 50, 50, 50], 2020], [[0, 0, 0, 0], 4020]]);
  assert(!/41\.117|63\.219|12\.345/.test(JSON.stringify(got)), 'what the sensor said is not kept'); touch.onOrientation({ beta: null, gamma: null }); assert.equal(felt.length, 1 + 250 + 150 + 1, 'the game hears every reading');
  // Out of sight: the count is put down, its last second cut short, and the time away is no gap.
  r.hush(); await r.send(); const before = all('tilt').length; t += 60000; r.close(); readings(90); r.leave(); await turn(); assert.deepEqual(all('tilt').slice(before).map((x) => [x.n, x.gap]), [[[50, 40], 20]]);
  pass('the tilt is counted by the second, with the longest gap, and no reading is kept', { entries: counted.length });

  for (const state of ['running', 'interrupted', 'something new']) { context.state = state; context.say('statechange'); context.say('statechange'); }
  await r.send(); assert.deepEqual(events('sound'), ['suspended', 'running', 'interrupted', 'other']);
  // The lock answers as it did to the game: the same promise, or the same throw.
  const taken = answer = () => Promise.resolve('held'); assert.equal(await orientation.lock('landscape'), 'held'); const no = Object.assign(new Error('not here'), { name: 'NotSupportedError' }); answer = () => Promise.reject(no); await assert.rejects(orientation.lock('landscape'), (e) => e === no);
  answer = () => { throw Object.assign(new Error('odd'), { name: 'OddError' }); }; assert.throws(() => orientation.lock('landscape'), /odd/); answer = taken; await turn(); await r.send(); assert.deepEqual(events('lock'), ['taken', 'NotSupportedError', 'other']); assert.deepEqual(asked, ['landscape', 'landscape', 'landscape']);
  pass('the sound\'s states and the lock\'s answers are written down in a few words', { sound: events('sound'), lock: events('lock') });

  const s = joined(got.map((b, i) => ({ seq: b.seq, at: Date.now() + i, body: JSON.stringify(b) }))), made = pageOf(s); assert(made.includes('Run from the Home Screen, which has screen lock') && made.includes('The screen, at the start and at each change') && made.includes('Tilt readings') && made.includes('answered NotSupportedError') && made.includes('420 ms') && !/undefined|NaN|\[object/.test(made));
  r.stop(); assert(touch.onOrientation === tilted && !Object.hasOwn(orientation, 'lock') && !Object.hasOwn(view, 'draw') && !Object.hasOwn(view, 'still') && page.listening() + orientation.listening() + context.listening() === 0, 'the page is given back as it was'); const sent_ = got.length; r.reading({ beta: 1, gamma: 1 }); r.look(); r.close(); await r.send(); assert.equal(got.length, sent_);
  pass('the session page says what the phone did, and an ended recording gives the page back its own calls');
}
{
  // How the page before ended, from what the tab kept.
  const kept = new Map(), store = { getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => kept.set(k, v) }, a = recorder(store); assert.equal(a.about.after, undefined); const b = recorder(store); assert.deepEqual([b.about.after.id, b.about.after.how], [a.id, 'open']); b.mark('left'); assert.equal(recorder(store).about.after.how, 'left'); assert.notEqual(a.id, b.id);
  kept.set('range.playtest', JSON.stringify({ id: a.id, how: 'open', at: Date.now() - 3600000 })); assert.equal(recorder(store).about.after, undefined); kept.set('range.playtest', 'rubbish'); assert.equal(recorder(store).about.after, undefined); pass('a page the browser ended is told from one that was left, for half an hour');
}
{
  { const q = recorder(); answers.push(403); await q.send(); assert(q.over, 'a link whose key is no longer right stops recording at once'); }
  { const wrote = [], ran = [], go = (address, ok = true) => newKey(address, { to: path.join(root, 'out/playtest/link.txt'), run: (args, input) => { ran.push([args.join(' '), input]); return { ok }; }, write: (to, t) => wrote.push(t) }); const a = go('https://test.example/x'); assert(a.ok && ran[0][0] === 'secret put KEY' && /^[0-9a-f]{32}$/.test(ran[0][1]) && wrote[0] === `https://test.example/#key=${ran[0][1]}\n` && !a.said.includes(ran[0][1])); assert(!go('test.example').ok && !go('http://test.example').ok && ran.length === 1); assert(!go('https://test.example', false).ok && wrote.length === 1); pass('a new key goes to the address and into the link, and is not said'); }
  const ran = [], with_ = (...ok) => down((args) => { ran.push(args.join(' ')); return { ok: ok.shift() }; }); assert.equal(with_(true, true).ok, true); assert.deepEqual(ran, ['delete --force', 'd1 delete range-playtest --skip-confirmation']);
  ran.length = 0; assert.equal(with_(false).ok, false); assert.equal(ran.length, 1); assert(/records are not/.test(with_(true, false).said)); pass('taking it down deletes the address and then the records, and says so if either stays');
}
