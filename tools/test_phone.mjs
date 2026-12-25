// The phone test: its route, its figures and the server that carries it to a phone.
//   node tools/test_phone.mjs                          the route, the figures and the server, on this computer alone
//   node tools/test_phone.mjs --browser [--out DIR]    also flies the whole test in headless Chrome at phone size (about six minutes)
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { request } from 'node:http';
import { connect } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { gunzipSync } from 'node:zlib';
import { buildRoute, stateAt, place, lapSeconds } from '../rebuild/phone-test/route.js';
import { figures, heat, rate } from '../rebuild/phone-test/figures.js';
import { serve, find, options, homeAddresses, ROOT, LIFE } from './phone_serve.mjs';
import { groundHeight, onPavement, restPose } from '../physics.js';
import { SPECS } from '../src/airframes.js';

const pass = (name, data = {}) => console.log('PASS', name, JSON.stringify(data));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const near = (a, b, by, what) => assert.ok(Math.abs(a - b) <= by, `${what}: ${a} against ${b}`);

// ---- the route -------------------------------------------------------------------------------------
{
  const rest = restPose(SPECS.typhoon).height, route = buildRoute(rest), { SEA } = await import('../rebuild/picture/glsl.js');
  assert.deepEqual(route.map((l) => l.name), ['Ramp', 'Take-off', 'Climb into cloud', 'Hard turn', 'Low along the coast', 'Landing']);
  const flown = route.reduce((n, l) => n + l.seconds, 0);
  assert.ok(flown >= 85 && flown <= 100, `a lap counts ${flown} s`);
  const { Clouds } = await import('../rebuild/picture/clouds.js'), clouds = new Clouds(null), rows = [];
  let last = null;
  for (const leg of route) {
    let low = Infinity, fastest = 0, cloudy = 0, was = null;
    for (let u = -leg.lead; u <= leg.seconds; u += 1 / 30) {
      const s = stateAt(leg, u), ground = groundHeight(s.pos[0], s.pos[2]);
      assert.ok([...s.pos, ...s.vel, s.heading, s.pitch, s.bank].every(Number.isFinite), `${leg.name} at ${u}: not a number`);
      assert.ok(s.pos[1] >= Math.max(ground + rest - .5, SEA + 8), `${leg.name} at ${u.toFixed(1)}: in the ground or the sea (${s.pos[1].toFixed(1)} over ${ground.toFixed(1)})`);
      if (s.ground) { near(s.pos[1], rest, 1e-6, `${leg.name} on its wheels`); assert.ok(onPavement(s.pos[0], s.pos[2]), `${leg.name} at ${u.toFixed(1)}: on its wheels off the pavement`); }
      if (was) assert.ok(Math.hypot(...s.pos.map((v, i) => v - was[i])) <= 330 / 30, `${leg.name} at ${u.toFixed(1)}: jumps within the leg`);
      was = s.pos; fastest = Math.max(fastest, s.speed); low = Math.min(low, s.pos[1] - Math.max(ground, SEA));
      if (u >= 0 && clouds.thickness({ x: s.pos[0], y: s.pos[1], z: s.pos[2] }) > 0) cloudy += 1 / 30;
    }
    // A leg with no jump takes up exactly where the one before it ends.
    if (!leg.lead) {
      const a = stateAt(last, last.seconds), b = stateAt(leg, 0);
      a.pos.forEach((v, i) => near(v, b.pos[i], 1, `${last.name} to ${leg.name}, place`));
      near(Math.cos(a.heading - b.heading), 1, .01, `${last.name} to ${leg.name}, heading`);
    }
    rows.push({ leg: leg.name, fastest: Math.round(fastest), lowest: +low.toFixed(1), cloud: +cloudy.toFixed(1) }); last = leg;
  }
  // The cloud legs are only worth their names while the banks lie where the route goes.
  assert.ok(rows[2].cloud + rows[3].cloud >= 5, `the climb and the turn spend ${rows[2].cloud + rows[3].cloud} s in cloud: the route or the banks have moved`);
  pass('the route stays out of the ground, joins up and goes through cloud', { counted: flown, lap: lapSeconds(route), rows });

  assert.deepEqual(place(route, 0), { index: 0, u: -2.5, counted: false });
  assert.equal(place(route, 2.5).counted, true);
  assert.equal(place(route, lapSeconds(route)), null);
  const second = place(route, 2.5 + 8 + .5);
  assert.deepEqual([second.index, second.counted], [1, true]);
  pass('the clock places each moment in one leg and counts none of the lead in');
}

// ---- the figures -----------------------------------------------------------------------------------
{
  const steady = figures([...Array(19).fill(16), 100]);
  assert.deepEqual([steady.frames, steady.usual, steady.slow, steady.longest], [20, 62.5, 62.5, 100]);
  assert.equal(figures([...Array(18).fill(16), 40, 40]).slow, 25, 'two slow frames in twenty show');
  assert.equal(figures([10, 30]).usual, 50, 'the median of two');
  assert.equal(figures([]), null);
  const lap = (ms) => [Array(100).fill(ms), Array(100).fill(ms)];
  assert.equal(heat(lap(16), lap(16)).slowed, false);
  assert.equal(heat(lap(16), lap(16.5)).slowed, false, 'three per cent is not a slowing');
  const hot = heat(lap(16), lap(20));
  assert.equal(hot.slowed, true); near(hot.change, -.2, 1e-9, 'a fifth slower');
  const one = heat([Array(10).fill(16), Array(10).fill(50)], [Array(10).fill(16)]);
  near(one.change, 0, 1e-9, 'a leg only one lap has is left out of both');
  assert.equal(heat([], []), null);
  const loading = heat([[...Array(98).fill(16), 900, 900]], [Array(100).fill(20)]);
  assert.equal(loading.slowed, true, 'waits for loading on the first lap do not hide a slowing');
  // Refreshes as a browser gives them that rounds its clock down to the millisecond.
  for (const hz of [30, 60, 80, 120]) assert.equal(rate(Array.from({ length: 61 }, (_, i) => Math.floor(7.3 + i * 1000 / hz))), hz, `a screen at ${hz}`);
  const rounded = (hz, late = 0) => { let t = 7.3, was = 7; return figures(Array.from({ length: 600 }, (_, i) => { t += 1000 / hz * (late && i % late === 0 ? 2 : 1); const gap = Math.floor(t) - was; was += gap; return gap; })); };
  for (const hz of [30, 60, 120]) { const f = rounded(hz); assert.deepEqual([Math.round(f.usual), Math.round(f.slow)], [hz, hz], `a steady ${hz} reads as ${f.usual} and ${f.slow}`); }
  const late = rounded(30, 15); assert.deepEqual([Math.round(late.usual), Math.round(late.slow)], [30, 15], 'one frame in fifteen late still shows');
  assert.equal(rate([0, 16, 33, 50, 300, 316, 333, 350, 366, 383]), 60, 'one long wait is not the screen');
  pass('the figures follow from the intervals');
}

// ---- the server ------------------------------------------------------------------------------------
// The request line is sent as written: fetch would tidy away the very paths being tried.
const ask = (port, asked, { method = 'GET', headers = {} } = {}) => new Promise((resolve, reject) => {
  const q = request({ host: '127.0.0.1', port, path: asked, method, headers, agent: false }, (r) => { const parts = []; r.on('data', (d) => parts.push(d)); r.on('end', () => resolve({ status: r.statusCode, headers: r.headers, body: Buffer.concat(parts) })); });
  q.on('error', reject); q.end();
});

// Every script the two pages load, found by following their imports.
function loaded() {
  const seen = new Set(), walk = (name) => {
    if (seen.has(name)) return; seen.add(name);
    const code = readFileSync(path.join(ROOT, name), 'utf8');
    for (const m of code.matchAll(/(?:from\s+|import\s*\(\s*|import\s+|src=)['"](\.[^'"]+)['"]/g)) walk(path.posix.join(path.posix.dirname(name), m[1]));
  };
  walk('rebuild/picture/index.html'); walk('rebuild/phone-test/index.html');
  return [...seen, 'rebuild/picture/main.js'];
}

{
  const running = await serve({ port: 0 }), { port } = running;
  try {
    assert.equal(running.address, '127.0.0.1');
    const scripts = loaded(), data = ['vendor/three.module.min.js', 'assets/icon/favicon.svg', 'rebuild/picture/data/place.json', 'rebuild/picture/data/sky.webp', 'rebuild/picture/land/index.json', 'rebuild/shared/town/town.json', 'rebuild/shared/ground/lights.json', 'assets/typhoon/typhoon_normal_half.webp', 'assets/typhoon/typhoon_orm_wet_half.webp', 'assets/typhoon/typhoon_glow.webp'];
    assert.ok(scripts.includes('physics.js') && scripts.includes('src/shore-data.js') && scripts.length > 30, `only ${scripts.length} scripts found`);
    for (const name of [...scripts, ...data]) assert.equal((await ask(port, '/' + name)).status, 200, `${name} is needed and refused`);
    pass('every file the pages import is served', { scripts: scripts.length });

    const packed = await ask(port, '/physics.js', { headers: { 'accept-encoding': 'gzip' } }), own = readFileSync(path.join(ROOT, 'physics.js'));
    assert.equal(packed.headers['content-encoding'], 'gzip'); assert.ok(gunzipSync(packed.body).equals(own));
    assert.equal(packed.headers['content-type'], 'text/javascript'); assert.equal(packed.headers['cache-control'], 'no-store');
    const tile = await ask(port, '/rebuild/shared/town/buildings.bin.gz', { headers: { 'accept-encoding': 'gzip' } });
    assert.equal(tile.headers['content-encoding'], undefined, 'a file that is already packed is sent as it is');
    const root = await ask(port, '/'); assert.deepEqual([root.status, root.headers.location], [302, '/rebuild/phone-test/']);
    assert.equal((await ask(port, '/rebuild/phone-test/')).status, 200);
    const head = await ask(port, '/physics.js', { method: 'HEAD' }); assert.deepEqual([head.status, head.body.length, +head.headers['content-length']], [200, 0, own.length]);
    assert.equal((await ask(port, '/physics.js', { method: 'POST' })).status, 405);
    pass('packing, the short address and the methods');

    const refused = [
      '/CLAUDE.md', '/README.md', '/index.html', '/tools/phone_serve.mjs', '/assets/library.json', '/.git/config', '/.gitignore', '/out/', '/src', '/src/',
      '/rebuild/picture/PLAN.md', '/rebuild/shared/finish/JOINING.md', '/rebuild/picture-other/x.js', '/physics.js.bak', '/vendor/', '/rebuild/',
      '/src/../CLAUDE.md', '/src/%2e%2e/CLAUDE.md', '/src%2f..%2fCLAUDE.md', '/src/..%5cCLAUDE.md', '/src\\..\\CLAUDE.md', '/vendor/%2e%2e/%2e%2e/%2e%2e/Windows/win.ini',
      '/../../../../Windows/win.ini', '//physics.js', '/C:/Windows/win.ini', '/%43%3a/Windows/win.ini', '/physics.js%00.png', '/%zz', '/physics.js.', '/physics.js%20', '/physics.js::$DATA', 'http://example.com/physics.js',
    ];
    for (const asked of refused) { const r = await ask(port, asked); assert.equal(r.status, 404, `${asked} gave ${r.status}`); assert.equal(r.body.length, 0, asked); }
    pass('paths outside are refused', { tried: refused.length });
  } finally { await running.close(); }
}

// A link inside an allowed folder that leads out of it is refused.
{
  const base = mkdtempSync(path.join(tmpdir(), 'phone-')), root = path.join(base, 'root'), outside = path.join(base, 'outside'), link = path.join(root, 'src', 'out'), open = path.join(root, 'src', 'open');
  mkdirSync(path.join(root, 'src'), { recursive: true }); mkdirSync(outside); writeFileSync(path.join(outside, 'kept.js'), 'kept'); writeFileSync(path.join(root, 'src', 'ours.js'), 'ours');
  symlinkSync(outside, link, 'junction');
  try {
    assert.ok(find(root, '/src/ours.js'));
    assert.ok(existsSync(path.join(link, 'kept.js')));
    assert.equal(find(root, '/src/out/kept.js'), null);
    // Links that stay inside, to a hidden folder and to a kind of file that is not sent.
    mkdirSync(path.join(root, 'src', '.hidden')); writeFileSync(path.join(root, 'src', '.hidden', 'kept.js'), 'kept');
    symlinkSync(path.join(root, 'src', '.hidden'), open, 'junction'); assert.ok(existsSync(path.join(open, 'kept.js')));
    assert.equal(find(root, '/src/open/kept.js'), null, 'a link to a hidden folder');
    writeFileSync(path.join(root, 'src', 'NOTES.md'), 'kept'); let linked = true;
    try { symlinkSync(path.join(root, 'src', 'NOTES.md'), path.join(root, 'src', 'page.js')); } catch { linked = false; }
    if (linked) assert.equal(find(root, '/src/page.js'), null, 'a link to notes');
    // Windows may give a long name a short one too, with its ending cut to three letters.
    writeFileSync(path.join(root, 'src', 'private-notes.binary'), 'kept');
    const short = existsSync(path.join(root, 'src', 'PRIVAT~1.bin'));
    if (short) assert.equal(find(root, '/src/PRIVAT~1.bin'), null, 'a short name for a kind of file that is not sent');
    pass('a link or a short name is judged by the file it leads to', { linked, short });
  } finally { for (const l of [link, open]) if (existsSync(l)) { if (process.platform === 'win32') rmdirSync(l); else rmSync(l); } rmSync(base, { recursive: true }); }
}

{
  assert.equal(LIFE, 3600000, 'an hour');
  const short = await serve({ port: 0, life: 300 }), open = connect(short.port, '127.0.0.1');
  open.on('error', () => {});
  await new Promise((r) => open.once('connect', r));
  const began = Date.now(), ended = await Promise.race([short.done.then(() => true), sleep(5000).then(() => false)]);
  assert.ok(ended, 'still running with a connection held open'); assert.ok(Date.now() - began < 2000);
  await assert.rejects(ask(short.port, '/physics.js'));
  open.destroy();
  pass('the server stops by itself, with a connection still open');
}

{
  const computer = {
    lo: [{ family: 'IPv4', internal: true, address: '127.0.0.1' }], 'vEthernet (WSL)': [{ family: 'IPv4', internal: false, address: '192.168.200.1' }],
    'Wi-Fi': [{ family: 'IPv6', internal: false, address: 'fe80::1' }, { family: 'IPv4', internal: false, address: '192.168.1.20' }],
    Ethernet: [{ family: 'IPv4', internal: false, address: '203.0.113.5' }],
  };
  assert.equal(options([], computer).host, '127.0.0.1', 'closed to the network unless asked');
  assert.equal(options(['--port', '9000'], computer).host, '127.0.0.1');
  assert.deepEqual(homeAddresses(computer).map((f) => f.address), ['192.168.1.20', '192.168.200.1']);
  assert.equal(options(['--lan'], computer).host, '192.168.1.20');
  assert.equal(options(['--lan', '192.168.200.1'], computer).host, '192.168.200.1');
  assert.throws(() => options(['--lan', '203.0.113.5'], computer), /not a private address/);
  assert.throws(() => options(['--lan', '0.0.0.0'], computer), /not a private address/);
  assert.throws(() => options(['--lan'], { lo: computer.lo }), /no address/);
  assert.throws(() => options(['-lan'], computer), /Unknown argument/);
  pass('the network is opened only when asked, and to one private address');

  // The command as it is typed, with no flag for the network.
  const child = spawn(process.execPath, [path.join(ROOT, 'tools', 'phone_serve.mjs'), '--port', '0'], { stdio: ['ignore', 'pipe', 'inherit'] });
  try {
    let said = ''; child.stdout.on('data', (d) => { said += d; });
    for (const stop = Date.now() + 10000; Date.now() < stop && !/stops by itself/.test(said);) await sleep(50);
    const [, host, port] = said.match(/http:\/\/([\d.]+):(\d+)\//) || [];
    assert.equal(host, '127.0.0.1', said); assert.match(said, /stops by itself at \d{1,2}:\d\d\s?[ap]m/i);
    assert.equal((await ask(+port, '/physics.js')).status, 200);
    pass('run as typed, it listens to this computer alone and says when it stops');
  } finally { child.kill(); }
}

// ---- the whole test in a browser -------------------------------------------------------------------
if (process.argv.includes('--browser')) {
  const arg = (n, d) => { const i = process.argv.indexOf(n); return i > -1 ? process.argv[i + 1] : d; };
  const out = path.resolve(ROOT, arg('--out', 'out/phone-test')); mkdirSync(out, { recursive: true });
  const refused = []; let sent = 0;
  const running = await serve({ port: 0, seen: (status, method, url, bytes) => { sent += bytes; if (status >= 400) refused.push(`${status} ${url}`); } });
  const shared = process.env.JFD_DESIGN_QA ? pathToFileURL(path.resolve(process.env.JFD_DESIGN_QA)).href + '/' : new URL('../../../../design/tools/qa/', import.meta.url).href;
  const { chromePath } = await import(shared + 'cdp.mjs');
  const profile = mkdtempSync(path.join(tmpdir(), 'phone-chrome-'));
  // A new profile makes Chrome try one logon with an empty password; ten of those lock the account. This skips it.
  writeFileSync(path.join(profile, 'Local State'), JSON.stringify({ password_manager: { os_password_blank: false, os_password_last_changed: '90000000000000000' } }));
  const GL = process.platform === 'win32' ? ['--use-gl=angle', '--use-angle=d3d11', '--ignore-gpu-blocklist', '--enable-webgl', '--enable-gpu-rasterization'] : ['--ignore-gpu-blocklist', '--enable-webgl'];
  const child = spawn(chromePath(), ['--headless=new', '--hide-scrollbars', '--remote-debugging-port=0', `--user-data-dir=${profile}`, '--window-size=932,932', '--no-first-run', '--no-proxy-server', '--no-default-browser-check', '--disable-background-networking', '--disable-sync', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows', ...GL, 'about:blank'], { stdio: 'ignore' });
  let ws = null;
  try {
    let address; for (const stop = Date.now() + 90000; Date.now() < stop && !address;) { try { const l = readFileSync(path.join(profile, 'DevToolsActivePort'), 'utf8').split('\n'); if (l[1]) address = `ws://127.0.0.1:${l[0].trim()}${l[1].trim()}`; } catch { /* not written yet */ } await sleep(100); }
    ws = new WebSocket(address); await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
    let id = 0, served = ''; const pending = new Map(), logs = [];
    ws.onmessage = (ev) => {
      const m = JSON.parse(ev.data);
      if (m.id && pending.has(m.id)) { const { res, rej } = pending.get(m.id); pending.delete(m.id); m.error ? rej(new Error(m.error.message)) : res(m.result); return; }
      if (m.method === 'Fetch.requestPaused') send('Fetch.fulfillRequest', { requestId: m.params.requestId, responseCode: 200, responseHeaders: [{ name: 'Content-Type', value: 'text/javascript; charset=utf-8' }], body: Buffer.from(served).toString('base64') }, m.sessionId).catch((e) => logs.push('fetch: ' + e.message));
      if (m.method === 'Runtime.exceptionThrown') logs.push('exception: ' + (m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text).slice(0, 600));
      if (m.method === 'Runtime.consoleAPICalled' && /error|warn/.test(m.params.type)) logs.push(m.params.type + ': ' + m.params.args.map((a) => a.value ?? a.description ?? '').join(' ').slice(0, 600));
    };
    const send = (method, params = {}, sessionId) => new Promise((res, rej) => { const n = ++id; pending.set(n, { res, rej }); ws.send(JSON.stringify({ id: n, method, params, sessionId })); });
    const { targetId } = await send('Target.createTarget', { url: 'about:blank' }), { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
    for (const d of ['Page', 'Runtime']) await send(`${d}.enable`, {}, sessionId);
    const run = async (expression) => { const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true, userGesture: true }, sessionId); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text); return r.result.value; };
    const size = async (width, height) => { await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 3, mobile: true }, sessionId); await sleep(500); };
    await send('Emulation.setTouchEmulationEnabled', { enabled: true }, sessionId);
    // A phone on plain http has neither a clipboard nor a wake lock.
    await send('Page.addScriptToEvaluateOnNewDocument', { source: "Object.defineProperty(Navigator.prototype,'clipboard',{get:()=>undefined});Object.defineProperty(Navigator.prototype,'wakeLock',{get:()=>undefined});" }, sessionId);
    const shot = async (name) => writeFileSync(path.join(out, name + '.jpg'), Buffer.from((await send('Page.captureScreenshot', { format: 'jpeg', quality: 85 }, sessionId)).data, 'base64'));
    // The insets of a large phone, upright and on its side.
    const insets = (top, right, bottom, left) => run(`for(const [k,v] of Object.entries({sat:${top},sar:${right},sab:${bottom},sal:${left}}))document.documentElement.style.setProperty('--'+k,v+'px')`);
    // Smallest text on show, and whether anything reaches past the side of the screen or under the insets.
    const layout = () => run(`(()=>{const sheet=[...document.querySelectorAll('.sheet')].find(s=>!s.hidden),seen=[...sheet.querySelectorAll('h1,p,th,td,button,textarea')].filter(e=>e.getClientRects().length&&(e.textContent||e.value)),css=getComputedStyle(document.documentElement),inset=n=>parseFloat(css.getPropertyValue('--'+n))||0;
      const boxes=seen.map(e=>e.getBoundingClientRect());return{smallest:Math.min(...seen.map(e=>parseFloat(getComputedStyle(e).fontSize))),wide:sheet.scrollWidth>sheet.clientWidth,left:Math.min(...boxes.map(b=>b.left))-inset('sal'),right:innerWidth-inset('sar')-Math.max(...boxes.map(b=>b.right)),tall:sheet.scrollHeight,screen:innerHeight}})()`);
    const fits = (l, what) => { assert.ok(l.smallest >= 14, `${what}: text at ${l.smallest}px`); assert.ok(!l.wide, `${what}: wider than the screen`); assert.ok(l.left >= -.5 && l.right >= -.5, `${what}: under the inset, ${JSON.stringify(l)}`); };
    const open = async () => { await send('Page.navigate', { url: running.url }, sessionId); for (const stop = Date.now() + 30000; Date.now() < stop;) { await sleep(200); if (await run('!!window.phoneTest').catch(() => false)) return; } throw new Error('the test page did not open'); };
    const until = async (expression, limit, what) => { for (const stop = Date.now() + limit; Date.now() < stop;) { if (await run(expression)) return; await sleep(200); } throw new Error(`timed out waiting for ${what}: ${await run('document.body.innerText.slice(0,600)')} ${logs.slice(-5).join(' | ')}`); };

    const before = () => run("document.getElementById('before').textContent");
    await size(430, 932); await open(); await insets(59, 0, 34, 0); await shot('start-upright'); fits(await layout(), 'start, upright');
    assert.equal(await run("document.querySelector('iframe')"), null, 'nothing is drawn before the start');
    assert.match(await before(), /turn the phone on its side and set Auto-Lock to Never/);
    await size(932, 430); await insets(0, 59, 21, 59); await shot('start-side'); fits(await layout(), 'start, on its side');
    assert.match(await before(), /^Before starting, set Auto-Lock to Never\./);
    // Hidden part way, the run says it is not a whole one. A fault raised while the picture is still loading is heard too.
    served = "console.warn('early fault');\n" + readFileSync(path.join(ROOT, 'rebuild/picture/main.js'), 'utf8');
    await send('Fetch.enable', { patterns: [{ urlPattern: '*/rebuild/picture/main.js' }] }, sessionId);
    await size(932, 430); await open(); await run("document.getElementById('go').click()");
    await until("window.phoneTest.where==='first lap, take-off'", 240000, 'the first visit'); await sleep(2000);
    await run("Object.defineProperty(document,'hidden',{get:()=>true,configurable:true});document.dispatchEvent(new Event('visibilitychange'))"); await sleep(500);
    assert.match(await run("document.getElementById('head').textContent"), /^Not complete: the page was hidden during the first lap, take-off\./); await shot('hidden');
    assert.doesNotMatch(await run('window.phoneTest.report'), /Average:/, 'a part run says nothing about heat');
    assert.match(await run('window.phoneTest.report'), /warning: early fault/);
    await send('Fetch.disable', {}, sessionId);
    pass('a hidden page ends the run and says so, and a fault while loading is kept');

    // Gone part way with no word to the page, as when a browser runs out of memory, the next visit says where it got to.
    await size(932, 430); await open(); await run("document.getElementById('go').click()"); await until("window.phoneTest.where==='first lap, ramp'", 240000, 'the second visit');
    await run("addEventListener('visibilitychange',e=>e.stopImmediatePropagation(),true)");
    await open(); assert.match(await before(), /did not finish\. It stopped during: first lap, ramp\./); await shot('after-reload');
    pass('a reload part way is reported on the next visit');
    // A picture that cannot load says so on the result, in place of figures.
    await send('Network.enable', {}, sessionId); await send('Network.setBlockedURLs', { urls: ['*/rebuild/picture/main.js'] }, sessionId);
    await run("document.getElementById('go').click()"); await until('window.phoneTest.over', 60000, 'the failed load');
    assert.match(await run("document.getElementById('head').textContent"), /^The test did not run to the end\. The flight could not be loaded\./);
    assert.equal(await run("document.getElementById('table').hidden"), true); await shot('not-loaded');
    await send('Network.setBlockedURLs', { urls: [] }, sessionId);
    pass('a picture that will not load is reported');

    await open();
    sent = 0; const began = Date.now();
    await run("document.getElementById('go').click()");
    await until("window.phoneTest.where.startsWith('first lap')", 240000, 'the flight to start');
    console.log('loaded and flying after', ((Date.now() - began) / 1000).toFixed(1), 's,', (sent / 1e6).toFixed(1), 'MB sent');
    // A picture of each leg of the first lap, part way through it.
    for (const [leg, wait, name] of [['ramp', 6000, 'leg1-ramp'], ['take-off', 9000, 'leg2-takeoff'], ['climb into cloud', 16000, 'leg3-climb'], ['hard turn', 7000, 'leg4-turn'], ['low along the coast', 12000, 'leg5-coast'], ['landing', 9000, 'leg6-landing']]) {
      await until(`window.phoneTest.where==='first lap, ${leg}'||window.phoneTest.over`, 60000, leg); await sleep(wait); await shot(name);
      console.log(name, await run("(()=>{const w=document.querySelector('iframe').contentWindow,s=w.slice,p=s.flight.position;return JSON.stringify({at:[p.x,p.y,p.z].map(Math.round),ias:Math.round(s.flight.ias),size:[s.renderer.domElement.width,s.renderer.domElement.height],cloud:+s.clouds.thickness(s.camera.position).toFixed(3)})})()"));
    }
    // In the second lap, an error and a lost graphics context are planted, to be found in the result.
    await until("window.phoneTest.where==='second lap, ramp'", 60000, 'the second lap'); await sleep(3000);
    await run("(()=>{const w=document.querySelector('iframe').contentWindow;w.console.error('planted fault');const e=w.slice.renderer.getContext().getExtension('WEBGL_lose_context');e.loseContext();setTimeout(()=>e.restoreContext(),1000);})()");
    await until('window.phoneTest.over', 180000, 'the end of the run'); await sleep(800);

    const report = await run('window.phoneTest.report'), counts = await run('window.phoneTest.laps.map(l=>l.legs.map(f=>f?.length||0))');
    writeFileSync(path.join(out, 'result.txt'), report); console.log(report);
    await insets(0, 59, 21, 59); await shot('result-side'); const side = await layout(); fits(side, 'result, on its side');
    await size(430, 932); await insets(59, 0, 34, 0); await shot('result-upright'); const upright = await layout(); fits(upright, 'result, upright');
    await run("document.getElementById('copy').click()"); await sleep(500); await shot('result-copied');
    const copied = await run("({button:document.getElementById('copy').textContent,box:document.getElementById('copied')?.value,shown:!document.getElementById('copied')?.hidden})");
    assert.equal(copied.box, report, 'what is selected for copying is the result');
    assert.ok(copied.button === 'Copied' || copied.shown, JSON.stringify(copied));
    console.log('layout', JSON.stringify({ side, upright, copy: copied.button }));

    assert.equal(counts.length, 2);
    for (const [i, lap] of counts.entries()) { assert.equal(lap.length, 6, `lap ${i + 1} has ${lap.length} legs`); for (const [k, n] of lap.entries()) assert.ok(n > (i === 1 && k === 0 ? 0 : 60), `lap ${i + 1}, leg ${k + 1}: ${n} frames`); }
    // The leg with the planted loss keeps only what was drawn before and after it, however long the card takes to come back.
    const gap = await run('({longest:Math.max(...window.phoneTest.laps[1].legs[0]),lost:window.phoneTest.notes.lost[0].back})');
    assert.ok(gap.lost >= 1000 && gap.longest < gap.lost, `the time without a graphics context was counted as a frame: ${JSON.stringify(gap)}`);
    assert.match(report, /Drawn at 1398 x 645 on a 932 x 430 point, 3x screen\./);
    assert.match(report, /The screen (refreshes \d+|refreshed only \d+) times a second/);
    assert.match(report, /planted fault \(second lap, ramp\)/);
    assert.match(report, /Graphics context lost \(second lap, ramp\), back after \d+\.\d s\./);
    assert.match(report, /Average: \d+ on the first lap, \d+ on the second, without the slowest 1 in 20\./);
    assert.match(report, /Longest frame: \d+ ms, (first|second) lap, /);
    assert.deepEqual(refused.filter((r) => !r.includes('favicon.ico')), [], 'the pages asked for something the server will not give');
    assert.equal(await run("document.querySelector('iframe')"), null, 'the picture is let go once the run is over');
    pass('the whole test flies and reports', { counts });
  } finally {
    if (refused.length) console.log('refused', JSON.stringify(refused));
    ws?.close(); child.kill(); await running.close();
  }
}
