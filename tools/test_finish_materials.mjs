// The surface sets' tests. Alone it checks the stored files and the figures handed to the shader, on any machine:
//   node tools/test_finish_materials.mjs
// With --browser it opens the page that shows the sets, runs the shader on chosen places and reads the numbers back, and takes
// the pictures. Through the job runner only.
//   node tools/test_finish_materials.mjs --browser --out out/finish/materials/NAME [--angle d3d11] [--width 1920 --height 1080]
//     [--shots grass,view-grass-2-wet] [--no-check] [--times] [--size 512] [--query "&light=simple"]
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createServer } from 'node:http';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { gunzipSync } from 'node:zlib';

const arg = (n, d) => { const i = process.argv.indexOf(n); return i > -1 ? process.argv[i + 1] : d; }, flag = (n) => process.argv.includes(n);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), home = path.join(root, 'rebuild/shared/finish/materials'), map = JSON.parse(readFileSync(path.join(home, 'materials.json'), 'utf8'));
let bad = 0; const ok = (name, pass, note = '') => { console.log(`${pass ? 'PASS' : 'FAIL'} ${name} ${note}`); if (!pass) bad++; };
const NAMES = ['concrete', 'asphalt', 'granite', 'sand', 'heath', 'grass', 'slate', 'render', 'metal'], mean = (a) => a.reduce((x, y) => x + y, 0) / a.length;

if (!flag('--browser')) {
  ok('the nine sets are there, in order', NAMES.join() === map.sets.map((s) => s.name).join());
  const wrong = Object.entries(map.files).filter(([f, [n, sum]]) => { const b = readFileSync(path.join(home, f)); return b.length !== n || createHash('sha256').update(f.endsWith('.gz') ? gunzipSync(b) : b).digest('hex').slice(0, 16) !== sum; });
  ok('every file is the one the list names', !wrong.length && Object.keys(map.files).length === 37, wrong.map((w) => w[0]).join(' '));
  const texels = (n) => { let t = 0; for (; n >= 1; n >>= 1) t += n * n; return t; };
  ok('the bytes in memory are two arrays of four bytes a texel with every level', map.bytes.full.memory === texels(1024) * 8 * 9 && map.bytes.half.memory === texels(512) * 8 * 9, `${(map.bytes.full.memory / 1e6).toFixed(1)} and ${(map.bytes.half.memory / 1e6).toFixed(1)} MB`);
  ok('the bytes on disk are the files\'', map.bytes.full.disk === Object.values(map.files).reduce((n, f) => n + f[0], 0), `${(map.bytes.full.disk / 1e6).toFixed(2)} and ${(map.bytes.half.disk / 1e6).toFixed(2)} MB`);
  // The small levels are stored whole, so what one level loses can be worked out here and looked for in the next.
  const raw = gunzipSync(readFileSync(path.join(home, 'small.bin.gz'))), each = texels(map.small), light = (v) => (v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4);
  map.sets.forEach((s, k) => {
    const plane = (p, from, n) => raw.subarray((k * 8 + p) * each + from, (k * 8 + p) * each + from + n * n), slope = (v) => (v / 255 - 128 / 255) * 2 * s.tilt; let from = 0, off = 0, tint = 0, gain = 0;
    for (let n = map.small; n > 1; n >>= 1) {
      const next = from + n * n, m = n >> 1, x = plane(4, from, n), y = plane(5, from, n), r = plane(6, from, n), after = plane(6, next, m);
      for (let j = 0; j < m; j++) for (let i = 0; i < m; i++) {
        const at = [0, 1, n, n + 1].map((d) => (j * 2) * n + i * 2 + d), sx = at.map((q) => slope(x[q])), sy = at.map((q) => slope(y[q])), lost = mean(sx.map((v) => v * v)) - mean(sx) ** 2 + mean(sy.map((v) => v * v)) - mean(sy) ** 2;
        if (at.some((q) => r[q] === 255)) continue; // Held at the most a level can say, while the sum behind it went on.
        const own = mean(at.map((q) => (r[q] / 255) ** 4)); off = Math.max(off, Math.abs(Math.min(1, own + lost) ** .25 - after[j * m + i] / 255)); gain += lost;
      }
      for (let c = 0; c < 3; c++) tint = Math.max(tint, Math.abs(mean([...plane(c, from, n)].map((v) => light(v / 255))) / s.mean[c] - 1)); from = next;
    }
    ok(`${s.name}: slopes lost between levels come back as roughness`, off < .02, `worst ${off.toFixed(4)}`); ok(`${s.name}: every small level keeps the mean colour`, tint < .03, tint.toFixed(4));
    const f = s.facts; ok(`${s.name}: spread and lost height only grow from level to level`, f.length === 11 && f.every((v, i) => !i || (v[0] >= f[i - 1][0] - 1e-6 && v[1] >= f[i - 1][1] - 1e-6)));
  });
  const { materialsGLSL } = await import('../rebuild/shared/finish/materials/materials.js'), some = materialsGLSL([map.sets[5], map.sets[0]]);
  ok('a page that holds two sets numbers them from 0', /#define MAT_GRASS 0\n#define MAT_CONCRETE 1\n/.test(some) && some.includes('MAT_FACT[22]') && !some.includes('MAT_SAND'));
  // The loader, on a stand-in card that records what it is sent.
  const { Materials } = await import('../rebuild/shared/finish/materials/materials.js'), sent = [], drawn = []; let least = null, moved = 0, target = null;
  const gl = new Proxy({ texSubImage3D: (t, level, x, y, layer, w, h, d, f, k, data) => sent.push([level, layer, w, data.length]), texParameterf: (t, p, v) => { if (p === 'TEXTURE_MIN_LOD') least = v; }, texParameteri: (t, p) => { if (/_LEVEL$/.test(p)) moved++; } }, { get: (o, n) => (n in o ? o[n] : /^[A-Z_0-9]+$/.test(n) ? n : () => {}) });
  const renderer = { getContext: () => gl, getRenderTarget: () => null, setRenderTarget: (t, layer, level) => { target = t && [layer, level, t.viewport.z]; }, render: () => drawn.push([...target, least]), state: { bindTexture() {} }, properties: { get: () => ({}) }, autoClear: true };
  const fetched = globalThis.fetch, made = globalThis.createImageBitmap; globalThis.fetch = async (u) => new Response(readFileSync(fileURLToPath(u))); globalThis.createImageBitmap = async () => ({ width: 1, height: 1, close() {} });
  for (const [size, most] of [[1024, 0], [512, 1]]) {
    sent.length = drawn.length = 0; const m = await Materials.load(renderer, { size, only: ['sand', 'metal'] }), first = m.uniforms.matLevel.value, top = Math.log2(size); ok(`at ${size} a page can draw from the small levels at once`, first === 4 && sent.length === 2 * 2 * 7 && sent.every(([l, , w]) => w === size >> l));
    ok('and the sharp ones follow', await m.whole && m.uniforms.matLevel.value === most && least === 0 && drawn.length === 2 * 2 * (top - 6) && drawn.every(([, l, w]) => w === size >> l), `${drawn.length} passes, ${(m.bytes / 1e6).toFixed(1)} MB for two sets`);
    ok('no unfilled level can be read, and the texture is never made over', drawn.every((d) => d[1] < d[3]) && !moved);
  }
  globalThis.fetch = async (u) => (String(u).includes('half') ? new Response('', { status: 404 }) : new Response(readFileSync(fileURLToPath(u)))); const warn = console.warn; let said = ''; console.warn = (...a) => { said = a.join(' '); };
  const m = await Materials.load(renderer, {}); ok('a sheet that does not come leaves the small levels in use and says so', !(await m.whole) && m.uniforms.matLevel.value === 4 && /404/.test(said)); console.warn = warn; globalThis.fetch = fetched; globalThis.createImageBitmap = made;
  console.log(bad ? `FAIL ${bad} checks` : 'PASS surface sets'); process.exit(bad ? 1 : 0);
}

// ---- in the browser ------------------------------------------------------------------------------------------------
const out = path.resolve(root, arg('--out', 'out/finish/materials/run')); mkdirSync(out, { recursive: true });
const width = +arg('--width', 1920), height = +arg('--height', 1080), angle = arg('--angle', 'swiftshader'), sleep = (ms) => new Promise((r) => setTimeout(r, ms)), logs = [], lost = [];
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.webp': 'image/webp', '.svg': 'image/svg+xml' };
const server = createServer((q, r) => { const p = path.join(root, decodeURIComponent(new URL(q.url, 'http://x').pathname)); if (!p.startsWith(root) || !existsSync(p)) { lost.push(q.url); r.writeHead(404); r.end(); return; } r.writeHead(200, { 'content-type': TYPES[path.extname(p)] || 'application/octet-stream', 'cache-control': 'no-store' }); r.end(readFileSync(p)); });
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const { chromePath } = await import((process.env.JFD_DESIGN_QA ? pathToFileURL(path.resolve(process.env.JFD_DESIGN_QA)).href + '/' : new URL('../../../../design/tools/qa/', import.meta.url).href) + 'cdp.mjs');
const profile = mkdtempSync(path.join(tmpdir(), 'finish-')); // The recorded answer stops a new profile trying an empty password on the account.
writeFileSync(path.join(profile, 'Local State'), JSON.stringify({ password_manager: { os_password_blank: false, os_password_last_changed: '90000000000000000' } }));
const child = spawn(chromePath(), ['--headless=new', '--hide-scrollbars', '--force-color-profile=srgb', '--remote-debugging-port=0', `--user-data-dir=${profile}`, `--window-size=${width},${height}`, '--no-first-run', '--no-proxy-server', '--no-default-browser-check', '--disable-background-networking', '--disable-sync', '--disable-renderer-backgrounding', '--ignore-gpu-blocklist', '--enable-webgl', '--use-gl=angle', `--use-angle=${angle}`, ...(angle === 'swiftshader' ? ['--enable-unsafe-swiftshader'] : ['--enable-gpu-rasterization']), 'about:blank'], { stdio: 'ignore' });
let at; for (const stop = Date.now() + 90000; Date.now() < stop && !at;) { try { const l = readFileSync(path.join(profile, 'DevToolsActivePort'), 'utf8').split('\n'); if (l[1]) at = `ws://127.0.0.1:${l[0].trim()}${l[1].trim()}`; } catch { /* not written yet */ } await sleep(100); }
const ws = new WebSocket(at); await new Promise((a, b) => { ws.onopen = a; ws.onerror = b; }); let id = 0; const waiting = new Map();
ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id) { const w = waiting.get(m.id); waiting.delete(m.id); m.error ? w[1](new Error(m.error.message)) : w[0](m.result); return; } if (m.method === 'Runtime.consoleAPICalled') logs.push(m.params.type + ': ' + m.params.args.map((a) => a.value ?? a.description ?? '').join(' ').slice(0, 1500)); if (m.method === 'Log.entryAdded' && !/favicon/.test(m.params.entry.url || '')) logs.push(m.params.entry.level + ': ' + m.params.entry.text.slice(0, 600)); if (m.method === 'Runtime.exceptionThrown') logs.push('error: ' + (m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text).slice(0, 1500)); };
const send = (method, params = {}, sessionId) => new Promise((a, b) => { waiting.set(++id, [a, b]); ws.send(JSON.stringify({ id, method, params, sessionId })); });
const { targetId } = await send('Target.createTarget', { url: 'about:blank' }), { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true }); for (const d of ['Page', 'Runtime', 'Log']) await send(`${d}.enable`, {}, sessionId);
await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false }, sessionId);
const run = async (expression) => { const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }, sessionId); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text); return r.result.value; };
const report = {}, save = () => writeFileSync(path.join(out, 'report.json'), JSON.stringify({ ...report, logs, lost }, null, 1));
try {
  await send('Page.navigate', { url: `http://127.0.0.1:${server.address().port}/rebuild/shared/finish/materials/index.html?quiet&size=${arg('--size', 1024)}${arg('--query', '')}` }, sessionId);
  for (const stop = Date.now() + 180000; !(await Promise.race([run('!!window.slice?.ready'), sleep(20000)])); await sleep(250)) if (Date.now() > stop || logs.some((l) => l.startsWith('error'))) throw new Error(`the page was not ready: ${await Promise.race([run('String(window.stages)'), sleep(5000).then(() => 'busy, and does not answer')])} ${logs.join('\n')}`);
  console.log('ready:', await run('String(window.stages)'));
  report.card = await run('(()=>{const g=slice.renderer.getContext(),e=g.getExtension("WEBGL_debug_renderer_info");return e&&g.getParameter(e.UNMASKED_RENDERER_WEBGL)})()'); report.light = await run('slice.light'); console.log(report.card, '| light:', report.light, '| bytes', await run('slice.sets.bytes'));
  const probe = async (kind, body, count = 4096) => { const v = await run(`Array.from(slice.probe(${JSON.stringify(kind)},${JSON.stringify(body)},${count}))`), n = v.length / 4; return [0, 1, 2, 3].map((c) => mean(Array.from({ length: n }, (_, i) => v[i * 4 + c]))); };
  const lay = (level) => `float w=MAT_FORM[KIND].x/1024.*exp2(float(${level}));Surface s=matAt(KIND,p,vec2(w,0),vec2(0,w),vec3(1,0,0),vec3(0,0,1));`, UP = 'vec3(0,1,0)', SIDE = 'vec3(0,0,1)';
  if (!flag('--no-check')) for (const s of map.sets) {
    const near = await probe(s.name, lay(1) + 'o=vec4(s.base,s.rough4);'), far = await probe(s.name, lay(6) + 'o=vec4(s.base,s.rough4);'), drift = Math.max(...[0, 1, 2].map((c) => Math.abs(near[c] / s.mean[c] - 1)));
    ok(`${s.name}: placed at random it keeps its mean colour near and far`, drift < .08 && [0, 1, 2].every((c) => Math.abs(far[c] / s.mean[c] - 1) < .05), `${drift.toFixed(3)}`);
    ok(`${s.name}: roughness grows with distance as the slopes are lost`, far[3] >= near[3] - .005 && Math.abs(far[3] - s.facts[6][2] ** 4) < .04, `${near[3] ** .25} to ${far[3] ** .25}`.replace(/(\.\d{3})\d+/g, '$1'));
    const over = await probe(s.name, lay(9.8) + 's=matOver(s,KIND,vec3(.11,.07,.05),.7);o=vec4(s.base,s.rough4);'), most = Math.min(1, .7 ** 4 + s.facts[10][1]); ok(`${s.name}: over a painted map nothing but the paint is left far off`, [.11, .07, .05].every((v, c) => Math.abs(over[c] - v) < 1e-3) && Math.abs(over[3] - most) < .004);
    const wet = []; for (const w of [0, .25, .5, .75, 1]) wet.push(await probe(s.name, lay(1) + `s=matWet(s,KIND,${w.toFixed(2)},${UP});o=vec4(dot(s.base,vec3(1.)),matRough(s),s.water,length(s.grad));`));
    ok(`${s.name}: rain makes it darker, smoother and flatter, and fills it from the lowest part`, wet.every((v, i) => !i || [v[0] - wet[i - 1][0], v[1] - wet[i - 1][1], wet[i - 1][2] - v[2], v[3] - wet[i - 1][3]].every((d) => (i < 3 ? d < 0 : d < 1e-4))) && wet[0][2] === 0 && wet[4][2] > .3, `water ${wet.map((v) => v[2].toFixed(2))} rough ${wet.map((v) => v[1].toFixed(2))}`);
    const high = await probe(s.name, lay(1) + `float h=s.height;s=matWet(s,KIND,.45,${UP});float k=step(.5,s.water);o=vec4(k*h,k,(1.-k)*h,1.-k);`); if (high[1] > .01) ok(`${s.name}: what stands under water is lower than what does not`, high[0] / high[1] < high[2] / high[3]);
    const pool = await probe(s.name, lay(6) + `s=matWet(s,KIND,.5,${UP});o=vec4(s.water);`); ok(`${s.name}: far off the same share of it is water`, Math.abs(pool[0] - wet[2][2]) < .12, `${wet[2][2].toFixed(2)} near, ${pool[0].toFixed(2)} far`);
    ok(`${s.name}: no water stands on a wall`, (await probe(s.name, lay(1) + `s=matWet(s,KIND,1.,${SIDE});o=vec4(s.water);`))[0] === 0);
    // The slope it gives is the slope of its own height, turned patches and all.
    const [a, b, c] = await probe(s.name, `float e=MAT_FORM[KIND].x/1024.;vec2 d=vec2(e,0),q=vec2(0,e);vec3 X=vec3(1,0,0),Y=vec3(0,0,1);Surface s=matAt(KIND,p,d,q,X,Y);vec2 g=vec2(matAt(KIND,p+d,d,q,X,Y).height-matAt(KIND,p-d,d,q,X,Y).height,matAt(KIND,p+q,d,q,X,Y).height-matAt(KIND,p-q,d,q,X,Y).height)/(2.*e);o=vec4(dot(g,s.grad.xz),dot(g,g),dot(s.grad.xz,s.grad.xz),0.);`);
    ok(`${s.name}: its slopes agree with its heights`, a / Math.sqrt(b * c) > .65, (a / Math.sqrt(b * c)).toFixed(2));
    const twin = await run(`[slice.repeat(${JSON.stringify(s.name)},${s.size * 5}),slice.repeat(${JSON.stringify(s.name)},${s.size * 5},'MAT_PLAIN_TILES')]`); report[s.name] = { twin }; ok(`${s.name}: no likeness at the width of its square`, twin[0].at < twin[0].beside + .12 && twin[1].at > twin[0].at + .3, `${twin[0].at} there, ${twin[0].beside} elsewhere; plain tiles ${twin[1].at}`);
    // A lamp's glint on damp ground, seen by a pixel 32 texels wide: the mean of 256 looks at the sharp surface inside it, and what the
    // one look gives with the lost slopes and without. Without them the glint is the wrong strength and jumps from pixel to pixel.
    const seen = await probe(s.name, `
#define GLINT(q) (q.rough4/pow(1.+(q.rough4-1.)*pow(max(dot(matNormal(q,N),H),0.),2.),2.))
     vec3 N=vec3(0,1,0),X=vec3(1,0,0),Z=vec3(0,0,1),H=normalize(vec3(.17,1.,.25));float w=MAT_FORM[KIND].x/1024.,sharp=0.;for(int k=0;k<256;k++){vec2 q=(vec2(float(k%16),float(k/16))-7.5)*2.*w;Surface t=matWet(matAt(KIND,p+q,vec2(2.*w,0),vec2(0,2.*w),X,Z),KIND,.2,N);sharp+=GLINT(t)/256.;}
     Surface a=matAt(KIND,p,vec2(32.*w,0),vec2(0,32.*w),X,Z),b=a;b.rough4=max(b.rough4-b.spread,.0004);b.spread=0.;a=matWet(a,KIND,.2,N);b=matWet(b,KIND,.2,N);float u=GLINT(a),v=GLINT(b);o=vec4(sharp,u,v,abs(u-sharp)-abs(v-sharp));`, 1024);
    report[s.name].glint = seen; ok(`${s.name}: far off, a lamp's glint is the one the sharp surface gives`, Math.abs(seen[1] / seen[0] - 1) < .25, `${(seen[1] / seen[0]).toFixed(2)} of it, ${(seen[2] / seen[0]).toFixed(2)} without the lost slopes`);
    const shine = await run(`[slice.sparkle(${JSON.stringify(s.name)},3,.42),slice.sparkle(${JSON.stringify(s.name)},3,.42,'MAT_NO_SPREAD')]`); report[s.name].shine = shine; if (shine[1].mean < .2) console.log(`NOTE ${s.name}: sparkle not measured, the software card hardly changes its picture for so small a move; --times on a real card does it`); else ok(`${s.name}: it sparkles no more along the ground with the lost slopes than without`, shine[0].mean <= shine[1].mean * 1.05 + .001, `${shine[0].mean} levels a pixel, ${shine[1].mean} without`); save();
  }
  if (!flag('--no-check')) {
    const share = async (k, level) => (await probe('grass', lay(level) + `float v=MAT_FORM[MAT_ASPHALT].x/1024.*exp2(float(${level}));Surface a=matAt(MAT_ASPHALT,p,vec2(v,0),vec2(0,v),vec3(1,0,0),vec3(0,0,1));a.metal=0.;s.metal=1.;o=vec4(matBlend(a,s,${k.toFixed(2)}).metal);`))[0], near = [], far = [];
    for (const k of [0, .25, .5, .75, 1]) { near.push(await share(k, 1)); far.push(await share(k, 7)); } ok('grass over asphalt grows from none to all, alike near and far', near[0] === 0 && near[4] === 1 && near.every((v, i) => (!i || v > near[i - 1]) && Math.abs(v - far[i]) < .15), `${near.map((v) => v.toFixed(2))} near, ${far.map((v) => v.toFixed(2))} far`);
  }
  for (const name of arg('--shots', '').split(',').filter(Boolean)) try { await run(`slice.pose(${JSON.stringify(name)})`); const { data } = await send('Page.captureScreenshot', { format: 'png' }, sessionId); writeFileSync(path.join(out, name + '.png'), Buffer.from(data, 'base64')); } catch (e) { ok(`the picture ${name}`, false, String(e).slice(0, 600)); }
  if (flag('--times')) {
    for (const kind of ['grass', 'heath', 'slate']) { const s = await run(`[slice.sparkle('${kind}',3,.42),slice.sparkle('${kind}',3,.42,'MAT_NO_SPREAD')]`); report[`${kind} sparkle`] = s; ok(`${kind}: moved a third of a pixel, fewer than a quarter as many pixels jump as without the lost slopes`, s[1].over24 > 1000 && s[0].over24 < s[1].over24 / 4, JSON.stringify(s)); }
    report.times = {}; for (const kind of map.sets.map((s) => s.name)) for (const i of [0, 1, 2, 3]) { const t = [await run(`slice.time('${kind}',${i},.45,'BARE')`), await run(`slice.time('${kind}',${i},.45)`)]; report.times[`${kind} ${i}`] = t; console.log(kind, i, 'mean only', JSON.stringify(t[0]), 'whole', JSON.stringify(t[1])); save(); }
    for (const p of ['field-0', 'field-1', 'field-2', 'land-0', 'land-1', 'shape-granite']) { const t = []; for (const f of p.startsWith('shape') ? [''] : ['-BARE', '']) t.push(await run(`slice.pose('${p}${f}').then(()=>slice.again())`)); report.times[p] = t; console.log(p, JSON.stringify(t)); save(); }
  }
  if (flag('--lose')) {
    const was = await probe('sand', lay(1) + 'o=vec4(s.base,s.rough4);'); await run('new Promise((r)=>{const c=slice.renderer.domElement,e=slice.renderer.getContext().getExtension("WEBGL_lose_context");c.addEventListener("webglcontextrestored",()=>setTimeout(r,50),{once:true});c.addEventListener("webglcontextlost",()=>setTimeout(()=>e.restoreContext(),50),{once:true});e.loseContext();})');
    ok('a lost context given back is filled again', await run('slice.sets.fill().then(()=>slice.sets.whole)') && was[0] > 0 && (await probe('sand', lay(1) + 'o=vec4(s.base,s.rough4);')).every((v, i) => Math.abs(v - was[i]) < 1e-3));
  }
} catch (e) { ok('the run finished', false, String(e.stack || e)); }
const heard = logs.filter((l) => !/GPU stall due to ReadPixels/.test(l)); // Said of the reading back this test does itself.
ok('nothing failed in the console', !heard.some((l) => /^(error|warning)/.test(l) && !/simple light/.test(l)) && !lost.filter((u) => !/favicon|finish\/light/.test(u)).length, [...heard.slice(0, 8), ...lost].join('\n')); if (report.light !== 'shared') console.log('NOTE lit by the simple light, not the shared one'); save();
ws.close(); child.kill(); server.close(); console.log(bad ? `FAIL ${bad} checks` : 'PASS surface sets in the browser'); setTimeout(() => process.exit(bad ? 1 : 0), 500);
