// Tests the shared light. Run: node tools/test_finish_light.mjs
//   With --browser [--out DIR] [--angle swiftshader|d3d11] [--turns N] [--cost] [--quick] it also opens the proof page in headless
//   Chrome, holds the shared function to the reference made of rays, and writes the pictures and report.json.
// Without it: the files unpack to what light.json says, the opening is many times brighter than the deck, diffuse light and each
// roughness level agree with sums over the sharpest one, and the split-sum table agrees with its integral.
import { createServer } from 'node:http';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { gunzipSync } from 'node:zlib';
import { spawn } from 'node:child_process';
import * as THREE from '../vendor/three.module.js';
import { GLSL, halves, unpackLight } from '../rebuild/shared/finish/light/light.js';

const arg = (n, d) => { const i = process.argv.indexOf(n); return i > -1 ? process.argv[i + 1] : d; }, flag = (n) => process.argv.includes(n);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), folder = path.join(root, 'rebuild/shared/finish/light');
let failed = 0; const check = (ok, text) => { console.log(`${ok ? 'PASS' : 'FAIL'} ${text}`); if (!ok) failed++; };
const grey = (c) => c[0] * .2126 + c[1] * .7152 + c[2] * .0722, half = THREE.DataUtils.fromHalfFloat;

// ---- the files ------------------------------------------------------------------------------------------------------
const facts = JSON.parse(readFileSync(path.join(folder, 'light.json'), 'utf8')), raw = gunzipSync(readFileSync(path.join(folder, 'light.bin.gz'))), { levels, table } = unpackLight(raw, facts);
const FACES = [(s, t) => [1, -t, -s], (s, t) => [-1, -t, s], (s, t) => [s, 1, t], (s, t) => [s, -1, -t], (s, t) => [s, -t, 1], (s, t) => [-s, -t, -1]];
function texels(level) {
  const n = level.size, out = [];
  level.faces.forEach((words, f) => { const h = halves(words); for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const d = FACES[f]((i + .5) / n * 2 - 1, (j + .5) / n * 2 - 1), r = Math.hypot(...d), k = (j * n + i) * 4; out.push({ d: d.map((v) => v / r), size: 4 / (n * n) / r ** 3, c: [half(h[k]), half(h[k + 1]), half(h[k + 2])] }); } });
  return out;
}
const sets = levels.map(texels), sharp = sets[1];
check(levels.length === 5 && levels[0].size === 128 && sets.every((s) => s.every((t) => t.c.every((v) => v > 0 && v < 20))), 'every roughness level unpacks to finite light above nothing');
check(Math.abs(sets[0].reduce((n, t) => n + t.size, 0) / (4 * Math.PI) - 1) < 1e-3, 'the cube covers the whole sphere');
let refused = false; try { unpackLight(raw.subarray(8), facts); } catch { refused = true; } check(refused, 'a file of the wrong length is refused');

const deck = sets[0].filter((t) => t.d[1] > Math.sin(20 / 57.3)).map((t) => grey(t.c)).sort((a, b) => a - b), middle = deck[deck.length >> 1], most = Math.max(...sets[0].map((t) => grey(t.c)));
check(facts.measured.ratio > 5 && most / middle > 2.5, `the opening is ${facts.measured.ratio} times the deck in the sharp sky and ${(most / middle).toFixed(1)} times at roughness 0.2`);
const bearing = (t) => (Math.atan2(t.d[0], -t.d[2]) * 57.2958 + 360) % 360, near = (a, b) => Math.abs((a - b + 540) % 360 - 180) < 14, low = (h) => { const q = sets[0].filter((t) => near(bearing(t), h) && t.d[1] > .02 && t.d[1] < .07); return q.reduce((n, t) => n + grey(t.c), 0) / q.length; };
check(low(24) > 2 * low(330) && low(24) > 2 * low(110) && low(262) > 2 * low(110), `the light stands right of the runway and out to the west: ${[24, 262, 330, 110].map((h) => `${h} deg ${low(h).toFixed(2)}`).join(', ')}`);

// ---- diffuse light --------------------------------------------------------------------------------------------------
const H = facts.harmonics, fall = (n) => { const [x, y, z] = n, b = [.282095, .488603 * y, .488603 * z, .488603 * x, 1.092548 * x * y, 1.092548 * y * z, .315392 * (3 * z * z - 1), 1.092548 * x * z, .546274 * (x * x - y * y)]; return [0, 1, 2].map((q) => b.reduce((s, v, i) => s + v * H[i][q], 0)); };
let worst = 0, least = 1, mean = 0, count = 0;
for (const { d } of sets[4]) { const sum = [0, 0, 0]; for (const t of sharp) { const c = d[0] * t.d[0] + d[1] * t.d[1] + d[2] * t.d[2]; if (c > 0) for (let q = 0; q < 3; q++) sum[q] += c * t.size * t.c[q] / Math.PI; } const got = fall(d); worst = Math.max(worst, Math.abs(grey(got) - grey(sum))); least = Math.min(least, ...got); mean += grey(sum); count++; }
check(worst / (mean / count) < .10 && least > 0, `diffuse light from nine numbers is within ${(worst / (mean / count) * 100).toFixed(1)} per cent of the mean of a full sum, and never below nothing (${least.toFixed(4)})`);

// ---- the levels -----------------------------------------------------------------------------------------------------
// Blurring a blurred sky again is not one blur, but for wide lobes the narrow one behind it hardly counts.
for (const i of [3, 4]) {
  const a2 = facts.rough[i] ** 4; let off = 0, n = 0, total = 0;
  for (const { d, c } of sets[i].filter((_, k) => k % (i === 3 ? 7 : 1) === 0)) { let w = 0, s = 0; for (const t of sharp) { const x = d[0] * t.d[0] + d[1] * t.d[1] + d[2] * t.d[2]; if (x > 0) { const q = (1 + x) / 2 * (a2 - 1) + 1, k = x * t.size / (q * q * (x + Math.sqrt(x * x * (1 - a2) + a2))); w += k; s += k * grey(t.c); } } off += Math.abs(grey(c) - s / w); total += grey(c); n++; }
  check(off / total < .04, `the level for roughness ${facts.rough[i]} is the GGX lobe over the sky, within ${(off / total * 100).toFixed(1)} per cent`);
}

// ---- the table ------------------------------------------------------------------------------------------------------
function split(nv, r) {                                            // The same integral walked on a grid of light directions, not by drawing facets.
  const a2 = r ** 4, v = [Math.sqrt(1 - nv * nv), 0, nv], N = 400; let A = 0, B = 0;
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const nl = (j + .5) / N, s = Math.sqrt(1 - nl * nl), p = (i + .5) / N * Math.PI, l = [s * Math.cos(p), s * Math.sin(p), nl], h = [l[0] + v[0], l[1] + v[1], l[2] + v[2]], m = Math.hypot(...h), nh = h[2] / m, vh = (v[0] * h[0] + v[2] * h[2]) / m;
    const q = nh * nh * (a2 - 1) + 1, d = a2 / (Math.PI * q * q), g = .5 / (nl * Math.sqrt(nv * nv * (1 - a2) + a2) + nv * Math.sqrt(nl * nl * (1 - a2) + a2)), w = d * g * nl * 2 * Math.PI / (N * N), f = (1 - vh) ** 5; A += (1 - f) * w; B += f * w;
  }
  return [A, B];
}
let far = 0; const T = facts.table; for (const j of [25, 40, 63]) for (const i of [6, 20, 45, 63]) { const [a, b] = split((i + .5) / T, (j + .5) / T), k = (j * T + i) * 2; far = Math.max(far, Math.abs(half(table[k]) - a), Math.abs(half(table[k + 1]) - b)); }
check(far < .01, `the split-sum table agrees with its integral to ${far.toFixed(4)}`);
let over = 0; for (let k = 0; k < T * T; k++) over = Math.max(over, half(table[k * 2]) + half(table[k * 2 + 1])); check(over < 1.003, `no roughness sends back more than it is given (${over.toFixed(4)})`);
check(!/\b(sat|lin|hash|noise|fill|sky|air)\s*\(/.test(GLSL.replace(/\/\/.*/g, '')) && [...GLSL.matchAll(/^(?:float|vec2|vec3|DayLight) (\w+)\(/gm)].every((m) => m[1].startsWith('day')), 'every function in the shared code has its own prefix');

// ---- the page -------------------------------------------------------------------------------------------------------
if (flag('--browser')) {
  const out = path.resolve(root, arg('--out', 'out/finish/light/page')), angle = arg('--angle', 'swiftshader'), width = +arg('--width', 1600), height = +arg('--height', 900), turns = +arg('--turns', 128); mkdirSync(out, { recursive: true });
  const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.webp': 'image/webp', '.png': 'image/png' };
  const server = createServer((q, r) => { const p = path.join(root, decodeURIComponent(new URL(q.url, 'http://x').pathname)); if (!p.startsWith(root) || !existsSync(p)) { r.writeHead(404); r.end(); return; } r.writeHead(200, { 'content-type': TYPES[path.extname(p)] || 'application/octet-stream', 'cache-control': 'no-store' }); r.end(readFileSync(p)); });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const { chromePath } = await import((process.env.JFD_DESIGN_QA ? pathToFileURL(path.resolve(process.env.JFD_DESIGN_QA)).href + '/' : new URL('../../../../design/tools/qa/', import.meta.url).href) + 'cdp.mjs');
  const card = angle === 'd3d11' ? ['--use-gl=angle', '--use-angle=d3d11'] : ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'], profile = mkdtempSync(path.join(tmpdir(), 'light-'));
  // A new profile makes Chrome try one logon with an empty password; enough of those lock the account. This skips it.
  writeFileSync(path.join(profile, 'Local State'), JSON.stringify({ password_manager: { os_password_blank: false, os_password_last_changed: '90000000000000000' } }));
  const child = spawn(chromePath(), ['--headless=new', '--hide-scrollbars', '--force-color-profile=srgb', '--remote-debugging-port=0', `--user-data-dir=${profile}`, `--window-size=${width},${height}`, '--no-first-run', '--no-proxy-server', '--no-default-browser-check', '--disable-background-networking', '--disable-sync', '--disable-gpu-watchdog', '--ignore-gpu-blocklist', '--enable-webgl', ...card, 'about:blank'], { stdio: 'ignore' });
  const report = { angle, width, height, turns, logs: [] }, save = () => writeFileSync(path.join(out, 'report.json'), JSON.stringify(report, null, 1));
  try {
    let address; for (const stop = Date.now() + 90000; Date.now() < stop && !address;) { try { const l = readFileSync(path.join(profile, 'DevToolsActivePort'), 'utf8').split('\n'); if (l[1]) address = `ws://127.0.0.1:${l[0].trim()}${l[1].trim()}`; } catch { /* not written yet */ } await new Promise((r) => setTimeout(r, 100)); }
    const ws = new WebSocket(address); await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
    let id = 0; const waiting = new Map(); ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id) { const w = waiting.get(m.id); waiting.delete(m.id); m.error ? w.rej(new Error(m.error.message)) : w.res(m.result); return; }
      if (m.method === 'Runtime.consoleAPICalled') report.logs.push(m.params.type + ': ' + m.params.args.map((a) => a.value ?? a.description ?? '').join(' ').slice(0, 3000)); if (m.method === 'Log.entryAdded' && m.params.entry.level === 'error') report.logs.push('error: ' + m.params.entry.text + ' ' + (m.params.entry.url || '')); if (m.method === 'Runtime.exceptionThrown') report.logs.push('exception: ' + (m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text).slice(0, 2000)); };
    const send = (method, params = {}, sessionId) => new Promise((res, rej) => { waiting.set(++id, { res, rej }); ws.send(JSON.stringify({ id, method, params, sessionId })); });
    const { targetId } = await send('Target.createTarget', { url: 'about:blank' }), { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true }); for (const d of ['Page', 'Runtime', 'Log']) await send(`${d}.enable`, {}, sessionId);
    const run = async (expression) => { const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }, sessionId); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text); return r.result.value; };
    const open = async (more = '') => {
      const url = `http://127.0.0.1:${server.address().port}/rebuild/shared/finish/light/spheres.html?test=1&width=${width}&height=${height}&turns=${turns}${more}`, start = Date.now(); let again = false; await send('Page.navigate', { url }, sessionId);
      for (; ; await new Promise((r) => setTimeout(r, 200))) {
        if (await run('!!window.proof?.ready').catch(() => false)) return; const spent = Date.now() - start;
        // Once in a while the page's script never starts. Say what had arrived, and load it once more.
        if (!again && spent > 60000 && await run('!window.stage').catch(() => false)) { again = true; console.log('the script had not started after a minute; loading again. Arrived:', await run("performance.getEntriesByType('resource').map((e) => e.name.split('/').pop() + ' ' + e.responseStatus).join(', ')").catch(String)); await send('Page.navigate', { url }, sessionId); continue; }
        if (spent > 300000 || report.logs.some((l) => l.startsWith('exception'))) throw new Error(`the page was not ready: ${await run('window.stage || document.readyState').catch(String)}`);
      }
    };
    const shot = async (name, call) => { await run(call); writeFileSync(path.join(out, name + '.png'), Buffer.from((await run('proof.grab()')).split(',')[1], 'base64')); };
    await open(); report.bytes = await run('proof.light.bytes'); report.gpu = await run('proof.gpu'); console.log('drawn by', report.gpu);
    report.furnace = await run('proof.furnace()'); console.log('furnace', JSON.stringify(report.furnace)); save();
    check(Math.max(Math.abs(report.furnace.least), Math.abs(report.furnace.most)) < 1.5, `under an even white sky a white surface sends back all it gets, ${report.furnace.least} to ${report.furnace.most} per cent off`);
    report.dome = await run('proof.dome()'); console.log('dome', JSON.stringify(report.dome)); check([...report.dome.steel, ...report.dome.paint, ...report.dome.both].every((v) => Math.abs(v - 1) < .03), 'under a dome of equal lamps a white surface sends back all it gets');
    for (const view of flag('--quick') ? ['towards'] : ['towards', 'away', 'above', 'across']) {
      const n = report[view] = await run(`proof.numbers('${view}')`), mean = (l, k) => l.reduce((s, o) => s + Math.abs(o[k]), 0) / l.length; save();
      console.log(view, `mean off ${mean(n.fresh, 'off').toFixed(1)} (before ${mean(n.old, 'off').toFixed(1)}), spread ${mean(n.fresh, 'spread').toFixed(1)} (before ${mean(n.old, 'spread').toFixed(1)})`);
      for (const o of n.fresh) if (Math.abs(o.off) > 6 || o.spread > 18) console.log('   ', JSON.stringify(o));
      check([...n.fresh, ...n.old].length === 80 && n.fresh.every((o) => Number.isFinite(o.off) && Number.isFinite(o.spread)), `${view}: every sphere gave a number`);
      check(mean(n.fresh, 'off') < 5 && mean(n.fresh, 'spread') < 14 && mean(n.fresh, 'spread') < mean(n.old, 'spread'), `${view}: the spheres match the rays, within ${mean(n.fresh, 'off').toFixed(1)} per cent in brightness on average`);
      await shot(`${view}-halves`, `proof.show('${view}','halves')`);
    }
    for (const [name, kind] of [['towards', 'fresh'], ['towards', 'truth'], ['towards', 'old'], ['bumps', 'bare'], ['bumps', 'fresh'], ['bumps', 'truth'], ['chase', 'old'], ['chase', 'fresh'], ['chase', 'truth'], ['side', 'old'], ['side', 'fresh'], ['west', 'old'], ['west', 'fresh'], ['under', 'fresh']]) await shot(`${name}-${kind}`, `proof.show('${name}','${kind}')`);
    report.off = await run("(async()=>{proof.light.reflect=false;await proof.show('chase','fresh');return proof.light.reflect})()"); const plain = await run('proof.grab()'), was = readFileSync(path.join(out, 'chase-fresh.png')); writeFileSync(path.join(out, 'chase-without.png'), Buffer.from(plain.split(',')[1], 'base64')); await run('proof.light.reflect=true'); await shot('chase-again', "proof.show('chase','fresh')");
    check(report.off === false && !was.equals(readFileSync(path.join(out, 'chase-without.png'))) && was.equals(readFileSync(path.join(out, 'chase-again.png'))), 'reflections switch off, and on again to the same picture');
    report.lost = await run('proof.lose()'); check(report.lost.worst < .02 && report.lost.mean > .01, `the light comes back after the graphics context is lost (worst ${report.lost.worst.toFixed(4)})`);
    if (flag('--cost')) { report.cost = await run('proof.cost()'); console.log('cost', JSON.stringify(report.cost)); }
    await open('&tier=phone'); await shot('phone-towards-halves', "proof.show('towards','halves')"); report.phoneBytes = await run('proof.light.bytes');
    const bad = report.logs.filter((l) => /^(error|exception|warning)/.test(l)); check(!bad.length, `the page has nothing to say in its console${bad.length ? ': ' + bad[0].slice(0, 1500) : ''}`);
  } catch (e) { check(false, String(e.stack || e)); for (const l of report.logs.slice(0, 6)) console.log(l); } finally { save(); child.kill(); server.close(); }
}
console.log(failed ? `${failed} failed` : 'all passed'); process.exit(failed ? 1 : 0);
