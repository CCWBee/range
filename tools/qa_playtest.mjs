// The test version proved on this machine: built, served by `wrangler dev` with its database, flown at phone size by the scripted pilot, and its
// records read back and held against what the page was seen to do.
//   node tools/release_playtest.mjs && node tools/qa_playtest.mjs --out DIR [--parts refuse,link,notice,sortie,turn,ended,cost,cut] [--sortie-parts vehicle,mig,crash,landing] [--break words]
// Browser job, about fifteen minutes. Nothing leaves this machine: the database and the limits are wrangler's own local ones. Writes
// report.json, session.html (tools/playtest.mjs) and the sortie's pictures. The sortie's own checks are told apart from the recorder's.
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, openSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { openGame } from './game_page.mjs';
import { ask, CONFIG, ENV, joined, pageOf, recordsOf, WRANGLER, wrangler } from './playtest.mjs';
import { compare } from './playtest_witness.mjs';

const flag = (n, d = null) => { const i = process.argv.indexOf(n); return i < 0 ? d : process.argv[i + 1]; }, root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), out = path.resolve(flag('--out', 'out/playtest-qa')), parts = flag('--parts', 'refuse,link,notice,sortie,turn,ended,cost,cut').split(','), angle = flag('--angle', 'd3d11'), sleep = (ms) => new Promise((r) => setTimeout(r, ms)), middle = (list) => [...list].sort((a, b) => a - b)[list.length >> 1];
const KEY = 'c0ffee00'.repeat(4), PORT = 8790 + Math.floor(Math.random() * 200), HOME = `https://127.0.0.1:${PORT}`, state = path.join(out, 'state'), local = { local: state }, report = { checks: [] }; let failed = 0; mkdirSync(out, { recursive: true }); rmSync(state, { recursive: true, force: true });
const check = (name, ok, data = {}) => { if (!ok) failed++; report.checks.push({ name, ok: !!ok, data }); console.log(ok ? 'PASS' : 'FAIL', name, JSON.stringify(data).slice(0, 700)); writeFileSync(path.join(out, 'report.json'), JSON.stringify(report, null, 1)); };
process.env.NODE_TLS_REJECT_UNAUTHORIZED = '0'; process.removeAllListeners('warning');

let server = null;
async function serve() {
  const log = openSync(path.join(out, 'wrangler.log'), 'a'); server = spawn(`${WRANGLER} dev --local --var KEY:${KEY} --port ${PORT} --ip 127.0.0.1 --local-protocol https --test-scheduled --persist-to "${state}"`, { cwd: CONFIG, shell: true, stdio: ['ignore', log, log], env: ENV });
  for (const stop = Date.now() + 180000; Date.now() < stop;) { try { if ((await fetch(`${HOME}/`)).ok) return; } catch { /* not up yet */ } await sleep(1000); } throw new Error(`wrangler did not start: ${readFileSync(path.join(out, 'wrangler.log'), 'utf8').slice(-900)}`);
}
const stop = async () => { if (server) spawnSync('taskkill', ['/PID', String(server.pid), '/T', '/F'], { stdio: 'ignore' }); server = null; await sleep(2500); };
const count = () => ask('SELECT COUNT(*) AS n FROM records', local)[0].n, open = (more = {}) => openGame({ phone: true, angle, live: true, address: `${HOME}#key=${KEY}`, query: '&tier=phone&touch=1', ...more });

// A line that stood idle while the database was read may have been closed at the other end; then it is asked once more.
const get = (url, how) => fetch(url, how).catch(() => fetch(url, how));
async function refuse() {
  const post = async (body, headers = {}, method = 'POST') => (await (body instanceof ReadableStream ? fetch : get)(`${HOME}/record`, { method, ...(method === 'POST' ? { body, duplex: 'half' } : {}), headers: { origin: HOME, 'content-type': 'application/json', 'x-record-key': KEY, ...headers } })).status, good = (seq, id = 'feedfeedfeedfeed') => JSON.stringify({ v: 1, id, seq, sent: 1 }), stream = (kb) => new ReadableStream({ start(c) { for (let i = 0; i < kb; i++) c.enqueue(new Uint8Array(1024).fill(32)); c.close(); } });
  const before = count(), said = { 'not JSON': [await post('{'), 400], 'a name that is not known': [await post('{"v":1,"id":"feedfeedfeedfeed","seq":0,"sent":1,"name":"x"}'), 400], 'a number out of range': [await post('{"v":1,"id":"feedfeedfeedfeed","seq":99999,"sent":1}'), 400], 'too large': [await post(good(0) + ' '.repeat(20000)), 413], 'too large with no length given': [await post(stream(64)), 413], 'from another page': [await post(good(0), { origin: 'https://elsewhere.example' }), 403], 'without the key': [await post(good(0), { 'x-record-key': '' }), 403], 'with another key': [await post(good(0), { 'x-record-key': 'f'.repeat(32) }), 403], 'another kind of body': [await post(good(0), { 'content-type': 'text/plain' }), 415], reading: [await post(null, {}, 'GET'), 405], deleting: [await post(null, {}, 'DELETE'), 405] };
  check('bad and oversized records are refused and nothing is kept', Object.values(said).every(([got, want]) => got === want) && count() === before, { ...Object.fromEntries(Object.entries(said).map(([k, [v]]) => [k, v])), kept: count() - before });
  // One record over and over is kept once and charged once.
  const day = () => ask('SELECT COALESCE(SUM(bytes), 0) AS n FROM days', local)[0].n, was = day(); const same = []; for (let i = 0; i < 8; i++) same.push(await post(good(100, 'abadcafeabadcafe'))); const charged = day() - was;
  check('the same record sent again costs the day nothing', same.every((s) => s === 204) && charged === good(100, 'abadcafeabadcafe').length, { sent: same.length, charged }); await sleep(61000);
  const start = count(); const flood = []; for (let i = 0; i < 60; i++) flood.push(await post(good(i))); const taken = flood.filter((s) => s === 204).length, turned = flood.filter((s) => s === 429).length; check('records that come too often are refused', taken > 0 && taken <= 60 && turned >= 25 && taken + turned === 60 && count() - start === taken, { sent: 60, taken, turned, kept: count() - start });
  const old = Date.now() - 30 * 86400000 - 60000; ask(`INSERT INTO records VALUES ('aaaaaaaaaaaaaaaa', 0, ${old}, '{}'), ('bbbbbbbbbbbbbbbb', 0, ${old + 86400000}, '{}')`, local); await (await get(`${HOME}/__scheduled?cron=17+3+*+*+*`)).text(); const left = ask("SELECT session FROM records WHERE session IN ('aaaaaaaaaaaaaaaa', 'bbbbbbbbbbbbbbbb')", local).map((r) => r.session[0]).join(''); check('the daily sweep takes a record of thirty days and leaves one of twenty-nine', left === 'b', { left });
  const page = await get(`${HOME}/`), file = await fetch(`${HOME}/${(await page.clone().text()).match(/src="(rebuild\/playtest\/[^"]+)"/)[1].replace(/^/, 'game/')}`), lost = await fetch(`${HOME}/nothing`); check('every answer asks search engines to leave it out', [page, file, lost].every((r) => r.headers.get('x-robots-tag') === 'noindex, nofollow') && lost.status === 404 && file.status === 200, { page: page.status, recorder: file.status, nothing: lost.status });
  await sleep(61000);
}

async function sortie() {
  const dir = path.join(out, 'sortie'), only = flag('--sortie-parts'), child = spawn(process.execPath, [path.join(root, 'tools/qa_sortie.mjs'), '--out', dir, '--tier', 'phone', '--angle', angle, '--address', `${HOME}#key=${KEY}`, '--witness', ...(only ? ['--parts', only] : [])], { stdio: ['ignore', 'pipe', 'inherit'] }); let said = ''; child.stdout.on('data', (d) => { said += d; process.stdout.write(String(d).replace(/^/gm, '  | ')); }); const code = await new Promise((r) => child.on('exit', r));
  report.sortie = { code, failed: said.split('\n').filter((l) => l.startsWith('FAIL')) }; console.log(code ? 'NOTE' : 'PASS', 'the sortie by its own checks', JSON.stringify(report.sortie.failed).slice(0, 700));
  if (!existsSync(path.join(dir, 'witness.json'))) { check('the sortie was witnessed', false, { code }); return; }
  const w = JSON.parse(readFileSync(path.join(dir, 'witness.json'), 'utf8')), records = recordsOf(w.recorder.id, local), s = joined(records); writeFileSync(path.join(out, 'session.json'), JSON.stringify({ records, s })); writeFileSync(path.join(out, 'session.html'), pageOf(s));
  for (const c of compare(s, w)) check(`read back and matched: ${c.name}`, c.ok, c.data);
  const again = s.events.filter((e) => e.k === 'restart').length, lost = s.events.filter((e) => e.k === 'view lost').length; if (!only) check('the restart, the lost view and its return are there', again === 1 && lost === 1 && s.events.some((e) => e.k === 'view back'), { again, lost });
  const minutes = w.to / 60000, { spent } = w.recorder; check('sending is small', spent.sent / minutes < 20000 && spent.posts / minutes < 12, { minutes: +minutes.toFixed(1), posts: spent.posts, bytes: spent.sent, bytesAMinute: Math.round(spent.sent / minutes), postsAMinute: +(spent.posts / minutes).toFixed(1), betweenFramesMs: +spent.sums.toFixed(1), longestMs: +spent.longest.toFixed(2) });
  check('the longest work between frames is under two milliseconds in the middle case', spent.sums / (s.rows.length + spent.posts) < 2, { each: +(spent.sums / (s.rows.length + spent.posts)).toFixed(3), longest: +spent.longest.toFixed(2) });
}

// What only a phone can answer, asked of a real browser: the screen at the start and after the system turns the page under a flight, the tilt's
// readings by the second, and what the lock and the sound said. The readings are made in the page, for a phone held on its side.
async function turn() {
  const g = await open(), id = await g.run('playtest.id'); await g.run("document.getElementById('start').click();1"); await sleep(1500);
  await g.run("(()=>{window.__tilt=setInterval(()=>dispatchEvent(new DeviceOrientationEvent('deviceorientation',{beta:0,gamma:-50})),40);return 1})()"); await sleep(12000);
  await g.run("(()=>{const s=document.documentElement.style;s.setProperty('--sat','47px');s.setProperty('--sab','34px');return 1})()");
  await g.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 3, mobile: true, screenOrientation: { type: 'portraitPrimary', angle: 0 } }); await sleep(6000);
  const held = await g.run('({hold:range.picture.hold,turn:range.picture.turn})'), shot = await g.send('Page.captureScreenshot', { format: 'png' }); writeFileSync(path.join(out, 'turned.png'), Buffer.from(shot.data, 'base64'));
  await g.run('clearInterval(window.__tilt);1'); await g.send('Page.navigate', { url: 'about:blank' }); await sleep(4000); await g.close();
  const s = joined(recordsOf(id, local)), turns = s.turns, first = turns[0], last = turns.at(-1), seconds = s.tilt.flatMap((x) => x.n), said = (k) => s.events.filter((e) => e.k === k).map((e) => e.what);
  writeFileSync(path.join(out, 'turn.json'), JSON.stringify(s, null, 1)); writeFileSync(path.join(out, 'turn.html'), pageOf(s));
  check('the start says whether it came from the Home Screen and has a lock', s.about.home === false && s.about.lock === true, { home: s.about.home, lock: s.about.lock });
  check('the screen at the start', !!first && first.inner.join() === '844,390' && first.angle === 90 && first.insets.join() === '0,0,0,0' && first.screen.every((v) => v > 0), first);
  check('a page the system turns in flight: its size, insets and angle, the hold, the turn and the longest picture after', !!last && last.inner.join() === '390,844' && last.angle === 0 && last.insets.join() === '47,0,34,0' && last.hold === held.hold && last.turn === held.turn && held.turn === 90 && last.worst > 0, { turns, held });
  check('the tilt by the second', seconds.length >= 10 && middle(seconds) >= 15 && middle(seconds) <= 27 && s.tilt.every((x) => x.gap >= 0), { seconds, gaps: s.tilt.map((x) => x.gap) });
  check('the lock and the sound are said in their words', said('lock').length === 1 && said('sound').length > 0, { lock: said('lock'), sound: said('sound') });
}

// A page the browser ends says nothing; the next one in that tab says it for it.
async function ended() {
  const g = await open(), first = await g.run('playtest.id'), shot = await g.send('Page.captureScreenshot', { format: 'png' }); writeFileSync(path.join(out, 'start.png'), Buffer.from(shot.data, 'base64'));
  const seen = await g.run("(()=>{const b=document.getElementById('recorded').getBoundingClientRect(),c=document.getElementById('credits').getBoundingClientRect();return{box:[b.left,b.top,b.width,b.height].map(Math.round),inside:b.bottom<=innerHeight&&b.right<=innerWidth,apart:b.top>=c.bottom,robots:document.querySelector('meta[name=robots]').content,text:document.getElementById('recorded').textContent}})()"); check('the start screen says that it records', seen.inside && seen.apart && /noindex/.test(seen.robots), seen);
  await g.send('Page.crash').catch(() => {}); await sleep(3000); const ready = async () => { for (let i = 0; i < 400; i++) { if (await g.run("!!window.range&&!document.getElementById('start').disabled").catch(() => false)) return; await sleep(500); } throw new Error('the page did not come back'); };
  await g.send('Page.navigate', { url: `${HOME}/?tier=phone&touch=1#key=${KEY}` }); await ready(); const second = await g.run('playtest.id'); await sleep(2000); await g.send('Page.navigate', { url: `${HOME}/?tier=phone&touch=1&again=1#key=${KEY}` }); await sleep(3000); await ready(); const third = await g.run('playtest.id'); await sleep(2000); await g.close();
  const after = (id) => joined(recordsOf(id, local)).about?.after, a = after(second), b = after(third); check('a page the browser ended is told from one that was left', a?.id === first && a.how === 'open' && b?.id === second && b.how === 'left', { afterACrash: a, afterLeaving: b });
}

// The key as it stands in a link: without it nothing is recorded and the page says so, and it outlives the address being filled in.
async function link() {
  const before = count(), look = "({text:document.getElementById('recorded').textContent,recorder:!!window.playtest,at:location.pathname+location.search})", bare = await openGame({ phone: true, angle, live: true, address: HOME, query: '&tier=phone&touch=1' }), said = await bare.run(look), shot = await bare.send('Page.captureScreenshot', { format: 'png' }); writeFileSync(path.join(out, 'no-key.png'), Buffer.from(shot.data, 'base64')); await sleep(17000); await bare.close();
  check('without the key nothing is recorded, and the start screen says so', !said.recorder && said.text === 'Nothing is being recorded.' && count() === before, { ...said, records: count() - before });
  const g = await open({ at: '/mobile.html', query: '' }), kept = await g.run(look); await sleep(2000); await g.close(); check('the link records at an address that fills in its level', kept.recorder && /tier=phone/.test(kept.at) && count() > before, { at: kept.at, records: count() - before });
}

// The words are read off the page while it loads, and at the moment of the first record; then the loading screen and a failed load are put back up
// at more sizes, with a notch and without. `--break words` hides them until the game is ready, as they once were, and must fail.
async function notice() {
  const boxes = "(()=>{const seen=(n)=>{const e=document.getElementById(n);if(!e)return null;const s=getComputedStyle(e),b=e.getBoundingClientRect();return b.width&&s.visibility==='visible'&&+s.opacity===1?[b.left,b.top,b.right,b.bottom].map(Math.round):null};return{ready:document.body.classList.contains('ready'),words:seen('recorded'),gauge:seen('loading'),error:seen('error'),title:(()=>{const b=document.querySelector('h1').getBoundingClientRect();return[b.left,b.top,b.right,b.bottom].map(Math.round)})(),wide:innerWidth,high:innerHeight}})()";
  const apart = (a, b) => !b || a[2] <= b[0] || b[2] <= a[0] || a[3] <= b[1] || b[3] <= a[1], clear = (s) => !!s.words && s.words[0] >= 0 && s.words[2] <= s.wide && s.words[3] <= s.high && [s.gauge, s.error, s.title].every((b) => apart(s.words, b));
  const before = `(()=>{const w=window.__words={load:[],sent:null},look=()=>${boxes},post=window.fetch;window.fetch=function(to){if(!w.sent&&String(to)==='/record')w.sent=look();return post.apply(this,arguments)};const id=setInterval(()=>{if(!document.getElementById('error'))return;${flag('--break') === 'words' ? "if(!w.hid)w.hid=document.head.appendChild(Object.assign(document.createElement('style'),{textContent:'body:not(.ready) #intro #recorded{visibility:hidden!important}'}));" : ''}const s=look();if(s.ready)clearInterval(id);else w.load.push(s)},100)})()`;
  for (const phone of [true, false]) {
    const level = phone ? 'phone' : 'desktop', g = await openGame({ phone, angle, live: true, address: `${HOME}#key=${KEY}`, query: phone ? '&tier=phone&touch=1' : '&tier=desktop&touch=0', before }), { load, sent } = await g.run('__words'), bad = load.filter((s) => !clear(s));
    check(`${level}: the words can be read all the while the game loads`, load.length > 5 && load.some((s) => s.gauge) && !bad.length, { looks: load.length, bad: bad.length, first: bad[0] ?? load[0] }); check(`${level}: and when the first record goes`, !!sent && !sent.ready && clear(sent), sent);
    for (const [width, height, notch] of phone ? [[844, 390, true], [844, 390, false], [667, 375, false], [844, 340, true]] : [[1600, 900, false], [1280, 720, false]]) {
      await g.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: phone ? 3 : 1, mobile: phone }); await g.run(`(()=>{const s=document.documentElement.style;for(const [k,v] of [['--sal',47],['--sar',47],['--sab',21]])${notch}?s.setProperty(k,v+'px'):s.removeProperty(k);return 1})()`);
      for (const stage of ['ready', 'loading', 'failed']) {
        await g.run(`(()=>{const c=(n,k,on)=>(n==='body'?document.body:document.getElementById(n)).classList.toggle(k,on);c('body','ready',${stage === 'ready'});c('error','hidden',true);if(${stage === 'failed'})RANGE_FAILURE('A script did not load.');c('loading','hidden',${stage !== 'loading'});return 1})()`); await sleep(900);
        const s = await g.run(boxes), shot = await g.send('Page.captureScreenshot', { format: 'png' }), name = `${level}-${width}x${height}${notch ? '-notch' : ''}-${stage}`; writeFileSync(path.join(out, `notice-${name}.png`), Buffer.from(shot.data, 'base64')); check(`the words are clear of everything: ${name}`, clear(s) && (stage !== 'loading' || !!s.gauge) && (stage !== 'failed' || !!s.error), s);
      }
    }
    await g.close();
  }
}

// The recorder's price: the same views drawn with it and without it in turn, and its own time apart.
async function cost() {
  const g = await open(); await g.run('window.__raf=requestAnimationFrame;window.requestAnimationFrame=()=>0;1'); await sleep(500);
  const views = {}; for (const stage of ['takeoff', 'cloud']) views[stage] = await g.run(`(async()=>{const v=range.view,p=playtest,on={draw:v.draw,changed:v.changed};p.stamp=()=>performance.now();const set=(w)=>{if(w)Object.assign(v,on);else{delete v.draw;delete v.changed}},one=(w)=>{set(true);range.stage('${stage}');set(w);const r=range.benchmark(150);return[r.meanMs,r.p95Ms]};one(true);one(false);const with_=[],without=[];for(let k=0;k<6;k++){const first=k%2===0;for(const w of [first,!first]){(w?with_:without).push(one(w));await new Promise(r=>setTimeout(r,60))}}set(true);return{with_,without}})()`);
  const own = await g.run(`(()=>{const p=playtest;p.close();const t0=performance.now();for(let i=0;i<20000;i++)p.frame();const each=(performance.now()-t0)/20000;p.clear();for(let i=0;i<300;i++){p.frame();p.times[p.n]=16+Math.random()*9;p.n++}const t1=performance.now();p.close();return{frameMicros:each*1000,closeMs:performance.now()-t1}})()`), middle = (l) => [...l].sort((a, b) => a - b)[l.length >> 1], figures = {}; await g.close();
  for (const [stage, { with_, without }] of Object.entries(views)) { const a = with_.map((r) => r[0]), b = without.map((r) => r[0]), spread = (l) => Math.max(...l) - Math.min(...l); figures[stage] = { with: +middle(a).toFixed(3), without: +middle(b).toFixed(3), difference: +(middle(a) - middle(b)).toFixed(3), spreadOfOneBuild: +Math.max(spread(a), spread(b)).toFixed(3), p95With: +middle(with_.map((r) => r[1])).toFixed(2), p95Without: +middle(without.map((r) => r[1])).toFixed(2) }; }
  report.cost = { views: figures, own, gpu: g.gpu, raw: views }; check('recording costs less than the same build differs from itself', Object.values(figures).every((f) => Math.abs(f.difference) <= f.spreadOfOneBuild), { ...figures, gpu: g.gpu }); check('its own time in a frame is under a twentieth of a millisecond', own.frameMicros < 50, own);
}

// The server goes away in the middle of a flight, and comes back.
async function cut() {
  const g = await open(), id = await g.run('playtest.id'); await g.run("document.getElementById('start').click();1"); await sleep(3000); const held = () => count(), before = held(); await stop();
  const frames = () => g.run('range.renderer.info.render.frame'), a = await frames(); await g.run("playtest.event('seen');playtest.send();1"); await sleep(8000); const away = await g.run('({stuck:!!playtest.stuck,over:playtest.over,wait:playtest.wait,status:document.getElementById("status").textContent})'), b = await frames(), errors = g.logs.filter((l) => /^error/.test(l) && !/ERR_CONNECTION|Failed to load resource/.test(l));
  check('with nothing to send to, the game goes on and the record waits', b > a + 20 && away.stuck && !away.over && !errors.length, { drawn: b - a, ...away, errors: errors.slice(0, 3) });
  await serve(); await g.run('playtest.send().then(()=>1)'); await sleep(500); const s = joined(recordsOf(id, local)); check('it arrives when there is', !s.missing && s.events.some((e) => e.k === 'seen') && held() > before && !await g.run('!!playtest.stuck'), { records: held() - before, missing: s.missing }); await g.close();
}

setTimeout(() => { console.log('FAIL no end after 40 minutes'); if (server) spawnSync('taskkill', ['/PID', String(server.pid), '/T', '/F']); process.exit(1); }, 2400000).unref();
try {
  const made = wrangler(['d1', 'migrations', 'apply', 'range-playtest', '--local', '--persist-to', state]); if (!made.ok) throw new Error(`no database: ${(made.said + made.out).slice(-600)}`); await serve();
  for (const [name, go] of Object.entries({ refuse, link, notice, sortie, turn, ended, cost, cut })) if (parts.includes(name)) { console.log('--', name); try { await go(); } catch (error) { check(name, false, { error: String(error.stack || error).slice(0, 900) }); if (!server) await serve(); } }
} catch (error) { check('the server', false, { error: String(error.stack || error).slice(0, 1200) }); }
await stop(); console.log(failed ? `FAIL the test version, ${failed} of ${report.checks.length}` : `PASS the test version, ${report.checks.length} checks`); process.exit(failed ? 1 : 0);
