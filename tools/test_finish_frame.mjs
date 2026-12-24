// The finished frame's tests. Alone it checks the sums that need no graphics card, which any machine can do:
//   node tools/test_finish_frame.mjs [--glslang PATH]
// With --browser it opens the proof page and runs the frame itself: every check, both with several samples and
// without, then the pictures. Through the job runner only.
//   node tools/test_finish_frame.mjs --browser --out out/finish/frame/NAME [--angle d3d11] [--width 1280 --height 720]
//     [--only tone,cut] [--no-album] [--times]
import { spawn, execFileSync } from 'node:child_process';
import { createServer } from 'node:http';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const arg = (n, d) => { const i = process.argv.indexOf(n); return i > -1 ? process.argv[i + 1] : d; }, flag = (n) => process.argv.includes(n);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let bad = 0; const ok = (name, pass, note = '') => { console.log(`${pass ? 'PASS' : 'FAIL'} ${name} ${note}`); if (!pass) bad++; };
const near = (a, b, e = 1e-6) => Math.abs(a - b) <= e;

if (!flag('--browser')) {
  const M = await import('../rebuild/shared/finish/frame/maths.js'), THREE = await import('../vendor/three.module.js'), { Frame } = await import('../rebuild/shared/finish/frame/frame.js'), S = await import('../rebuild/shared/finish/frame/shaders.js');
  // The camera's shifts.
  const s = M.SHIFTS, sum = s.reduce((a, b) => [a[0] + b[0], a[1] + b[1]], [0, 0]);
  ok('the shifts stay inside a pixel and balance', s.every((v) => v.every((x) => Math.abs(x) <= .5)) && sum.every((v) => Math.abs(v / s.length) < .05), `mean ${sum.map((v) => (v / s.length).toFixed(3))}`);
  ok('no two shifts are alike', new Set(s.map(String)).size === s.length);
  // Tone: what the materials did, up to the shoulder.
  const old = (c) => { c = Math.min(c * 1.05, 9); return c * (1 + c * .12) / (1 + c * .24); }; let last = -1, rising = true, same = 0;
  for (let c = 0; c < 60; c += .01) { const t = M.tone(c); if (t < last) rising = false; last = t; if (old(c) < M.HOLD) same = Math.max(same, Math.abs(t - old(c))); }
  ok('the curve is the present one through the mid-tones', same < 1e-12); ok('it never falls and never passes white', rising && M.tone(1e4) <= 1); ok('lamps ten times white still differ from white', M.grade([1, 1, 1])[1] < .97 && M.grade([10, 10, 10])[1] > .999, M.grade([1, 1, 1])[1].toFixed(3));
  const slope = (c) => (M.tone(c + 1e-4) - M.tone(c - 1e-4)) / 2e-4, knee = [...Array(1000)].map((_, i) => i / 1000).find((c) => M.tone(c) >= M.HOLD); ok('the shoulder joins without a corner', near(slope(knee - .002), slope(knee + .002), .02));
  // Sizes.
  for (const [w, h] of [[1920, 1080], [1266, 585], [301, 203], [1, 1]]) { const c = M.halvings(w, h, 6); ok(`the halvings of ${w} by ${h} hold`, c.length > 0 && c.every(([a, b], i) => a >= 1 && b >= 1 && (!i || Math.min(a, b) >= 8)), c.map((v) => v.join('x')).join(' ')); }
  ok('the blur never looks past its blocks', [360, 585, 1080, 2160].every((h) => M.block(h) * 4 >= M.reach(h)));
  // Cuts.
  const eye = { x: 0, y: 0, z: 0, fx: 0, fy: 0, fz: -1, wide: 2 };
  ok('fast flight is not a cut', !M.jumped(eye, { ...eye, z: -300 / 30 }, 1 / 30) && !M.jumped(eye, { ...eye, z: -40 }, .1)); ok('a jump, a swing and a new lens are', M.jumped(eye, { ...eye, x: 90 }, 1 / 60) && M.jumped(eye, { ...eye, fx: .8, fz: -.6 }, 1 / 60) && M.jumped(eye, { ...eye, wide: 3 }, 1 / 60));
  // The class on a stand-in renderer that records what is drawn where.
  const heard = {}, log = []; let target = null, w = 1920, h = 1080, lost = false; const renderer = { autoClear: true, extensions: { has: () => true }, domElement: { addEventListener: (n, f) => { heard[n] = f; }, removeEventListener: (n) => { delete heard[n]; } }, getContext: () => ({ isContextLost: () => lost }), getDrawingBufferSize: (v) => v.set(w, h), getClearColor: (c) => c, getClearAlpha: () => 1, setClearColor() {}, getRenderTarget: () => target, setRenderTarget(t) { target = t; }, clear() {}, render(s2, c) { if (s2 === frame.movers) s2.children.forEach((m) => m.visible && m.onBeforeRender()); log.push({ s: s2, target, p: c.projectionMatrix.elements.slice(), share: s2 === frame.flat ? frame.sheet.material.uniforms.share?.value : undefined, m: s2 === frame.flat ? Object.keys(frame.passes).find((k) => frame.passes[k] === frame.sheet.material) : '' }); } };
  const sky = { code: 'vec3 frameSky(vec3 n,vec3 d,float r,float foot){return vec3(.1);}', uniforms: {} }, frame = new Frame(renderer, { sky }), scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(50, 16 / 9, 1.2, 95000), jet = new THREE.Group(), body = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial()), pond = new THREE.Mesh(new THREE.PlaneGeometry(), new THREE.MeshBasicMaterial()); jet.add(body); pond.position.z = -10; scene.add(jet, pond);
  frame.add(jet, { player: true }); frame.add(pond, { surface: new THREE.ShaderMaterial() });
  const go = (more = {}) => { log.length = 0; scene.updateMatrixWorld(true); frame.render({ scene, camera, dt: 1 / 60, ...more }); return log; }, names = () => log.map((l) => (l.s === scene ? 'scene' : l.s === frame.movers ? 'movers' : l.s === frame.mirrors ? 'mirrors' : l.m)); const settle = () => log.find((l) => l.m === 'settle')?.share;
  const plain = camera.projectionMatrix.elements.slice(), back = camera.projectionMatrixInverse.elements.slice(); go(); go();
  ok('the order is the contract\'s', names().filter((n, i, a) => a.indexOf(n) === i).join(' ') === 'scene distance movers mirrors near4 tracep joinr settle speed fastest around smear first halve grow finishp', names().join(' '));
  pond.position.z = 10; go(); ok('a mirror behind the camera costs nothing', !names().includes('mirrors') && !names().includes('tracep'), names().join(' ')); pond.position.z = -10; go();
  ok('the drawn camera is shifted and handed back as it was', log[0].p[8] !== plain[8] && camera.projectionMatrix.elements.every((v, i) => v === plain[i]) && camera.projectionMatrixInverse.elements.every((v, i) => v === back[i]) && renderer.autoClear);
  ok('the history builds up', settle() < 1, String(settle())); frame.cut(); go(); ok('a cut clears it', settle() === 1 && !names().includes('smear')); go(); w = 1000; go(); ok('a resize clears it in the same frame', settle() === 1 && frame.made.scene.width === 1000);
  go(); lost = true; go(); ok('nothing is drawn while the context is lost', !log.length); lost = false; heard.webglcontextrestored(); go(); ok('a context given back starts afresh', settle() === 1 && log.length > 5); go(); camera.position.x = 500; go(); ok('a jump of the camera clears it unasked', settle() === 1);
  // Where a point was: the shader's sums done here on a known move.
  const at = new THREE.Vector3(3, 2, -40), one = () => { camera.updateMatrixWorld(); return at.clone().project(camera); }; camera.position.set(0, 1, 0); go(); go(); const a = one(), was = { view: camera.matrixWorldInverse.clone() }; camera.position.set(.4, 1.2, -1.5); camera.rotation.y = .02; const b = one(); go();
  const v = at.clone().applyMatrix4(camera.matrixWorldInverse).applyMatrix4(frame.now.step), P = plain, got = [(P[0] * v.x / -v.z - P[8]), (P[5] * v.y / -v.z - P[9])]; ok('a still point is found where it was', near(got[0], a.x, 1e-6) && near(got[1], a.y, 1e-6) && !near(a.x, b.x, 1e-3) && !!was.view, `${got.map((x) => x.toFixed(5))} for ${a.x.toFixed(5)},${a.y.toFixed(5)}`);
  // A solid body's own move.
  go(); const m0 = body.matrixWorld.clone(); jet.position.x = 2; go(); const stand = frame.parts.find((p) => p.was); ok('a mover knows where it stood', near(stand.was.elements[12], 2) && near(stand.mesh.material.uniforms.frameWasView.value.elements[12] - new THREE.Matrix4().multiplyMatrices(camera.matrixWorldInverse, m0).elements[12], 0, 1e-6));
  jet.visible = false; go(); ok('a hidden part is not drawn', !stand.mesh.visible); jet.visible = true; jet.position.x = 50; go(); ok('one that comes back brings no old place with it', near(stand.mesh.material.uniforms.frameWasView.value.elements[12], new THREE.Matrix4().multiplyMatrices(frame.was.view, body.matrixWorld).elements[12], 1e-6));
  // Lamps come after the history, with the camera as it was given; what stirs is drawn only while the camera is still.
  const lights = new THREE.Scene(); log.length = 0; frame.render({ scene, camera, lights, dt: 1 / 60 }); const order = log.map((l) => (l.s === lights ? 'lights' : l.m)); ok('lamps are laid on after the history, unshifted, and before the blur', order.indexOf('settle') < order.indexOf('lights') && order.indexOf('lights') < order.indexOf('smear0') && log.find((l) => l.s === lights).p[8] === plain[8], order.join(' '));
  const tide = new THREE.Mesh(new THREE.PlaneGeometry(), new THREE.ShaderMaterial()); scene.add(tide); frame.add(tide, { stirs: true }); const stirred = frame.parts.at(-1).mesh; camera.position.x += .1; go(); const flying = stirred.visible; go(); go(); go(); ok('what stirs says so while the camera is still, and not in flight', !flying && stirred.visible); frame.remove(tide); scene.remove(tide);
  // Levels and switches.
  const phone = frame.set({ level: 'phone' }); ok('the phone drops history, blur and screen reflections', !phone.temporal && !phone.blur && !phone.reflect && phone.bloom); go(); ok('and finishes without the record of what moved', names().includes('finishb') && !names().includes('finishp')); ok('and makes no picture for them', !frame.made.held && !frame.made.traced && !frame.made.smeared && log.every((l) => l.p.length));
  ok('the phone\'s camera is not shifted', log[0].p[8] === plain[8]); const none = frame.set({ level: 'high', reflect: false, temporal: false, blur: false, bloom: false }); go(); ok('with all off it is scene, distance, join, finish', names().join(' ') === 'scene distance movers join finish'.replace('movers ', ''), names().join(' ')); ok('switches answer with what is on', !none.reflect && !none.bloom);
  let said = 0; for (const f of [() => frame.set({ level: 'best' }), () => frame.set({ dirt: true }), () => new Frame(renderer).add(pond, { surface: new THREE.ShaderMaterial() })]) try { f(); } catch { said++; } ok('wrong names and a missing sky are said, not swallowed', said === 3);
  frame.remove(jet); ok('what is taken out is gone', !frame.movers.children.length); frame.set({ reflect: true, temporal: true, blur: true, bloom: true }); go(); frame.dispose(); ok('nothing listens after it is put away', !heard.webglcontextrestored);
  // The shaders, when a validator is given.
  const tool = arg('--glslang'); if (tool) {
    const dir = mkdtempSync(path.join(tmpdir(), 'frame-')), D = (o) => Object.entries({ FAR: '1000000.0', ...o }).map(([k, x]) => `#define ${k} ${x}\n`).join('');
    const head = { frag: '#version 300 es\nprecision highp float;precision highp int;\n#define varying in\n#define texture2D texture\nlayout(location=0) out highp vec4 pc_fragColor;\n#define gl_FragColor pc_fragColor\n', vert: '#version 300 es\nprecision highp float;precision highp int;\n#define attribute in\n#define varying out\nuniform mat4 modelViewMatrix,projectionMatrix;in vec3 position;\n' };
    const list = { full: ['vert', S.FULL], distance: ['frag', S.DISTANCE], nearest: ['frag', S.NEAREST], trace: ['frag', S.TRACE, { WALK: 56 }], join: ['frag', S.JOIN('')], joinsr: ['frag', S.JOIN(sky.code), { SHADE: 1, GATHER: 8 }], settle: ['frag', S.SETTLE], speed: ['frag', S.SPEED], fastest: ['frag', S.FASTEST, { BLOCK: 5 }], around: ['frag', S.AROUND], smear: ['frag', S.SMEAR, { TAPS: 12, AGED: 1 }], smear0: ['frag', S.SMEAR, { TAPS: 12 }], first: ['frag', S.HALVE, { FIRST: 1 }], halve: ['frag', S.HALVE], grow: ['frag', S.GROW], copy: ['frag', S.COPY], stir: ['frag', S.STIR], finish: ['frag', S.FINISH, { BLOOM: 1 }], finishp: ['frag', S.FINISH, { BLOOM: 1, PLAYER: 1 }], mover: ['vert', S.MOVER.vertexShader], moverf: ['frag', S.MOVER.fragmentShader] };
    for (const [n, [ext, code, d]] of Object.entries(list)) { const f = path.join(dir, `${n}.${ext}`); writeFileSync(f, head[ext] + D(d || {}) + code); let why = ''; try { execFileSync(tool, [f], { encoding: 'utf8' }); } catch (e) { why = String(e.stdout).slice(0, 600); } ok(`shader ${n}`, !why, why); }
  }
  console.log(bad ? `FAIL ${bad} in all` : 'PASS every sum'); process.exit(bad ? 1 : 0);
}

// ---- the frame itself, in a browser ------------------------------------------------------------------
const out = path.resolve(root, arg('--out', 'out/finish/frame/run')); mkdirSync(out, { recursive: true });
const width = +arg('--width', 1280), height = +arg('--height', 720), angle = arg('--angle', 'swiftshader'), sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const TYPES = { '.html': 'text/html', '.js': 'text/javascript' };
const server = createServer((q, r) => { const p = path.join(root, decodeURIComponent(new URL(q.url, 'http://x').pathname)); if (!p.startsWith(root) || !existsSync(p)) { r.writeHead(404); r.end(); return; } r.writeHead(200, { 'content-type': TYPES[path.extname(p)] || 'application/octet-stream', 'cache-control': 'no-store' }); r.end(readFileSync(p)); });
await new Promise((r) => server.listen(0, '127.0.0.1', r)); const url = `http://127.0.0.1:${server.address().port}/rebuild/shared/finish/frame/proof.html?w=${width}&h=${height}`;
const shared = process.env.JFD_DESIGN_QA ? pathToFileURL(path.resolve(process.env.JFD_DESIGN_QA)).href + '/' : new URL('../../../../design/tools/qa/', import.meta.url).href, { chromePath } = await import(shared + 'cdp.mjs');
const GL = angle === 'd3d11' ? ['--use-gl=angle', '--use-angle=d3d11', '--ignore-gpu-blocklist'] : ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'];
const profile = mkdtempSync(path.join(tmpdir(), 'frame-'));
// A new profile makes the browser try one logon with an empty password, which can lock an account. This skips it.
writeFileSync(path.join(profile, 'Local State'), JSON.stringify({ password_manager: { os_password_blank: false, os_password_last_changed: '90000000000000000' } }));
const child = spawn(chromePath(), ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`, `--window-size=${width},${height}`, '--force-color-profile=srgb', '--no-first-run', '--no-default-browser-check', '--no-proxy-server', '--disable-background-networking', '--disable-sync', '--disable-renderer-backgrounding', '--disable-gpu-watchdog', ...GL, 'about:blank'], { stdio: 'ignore' });
let address; for (const stop = Date.now() + 90000; Date.now() < stop && !address;) { try { const l = readFileSync(path.join(profile, 'DevToolsActivePort'), 'utf8').split('\n'); if (l[1]) address = `ws://127.0.0.1:${l[0].trim()}${l[1].trim()}`; } catch { /* not written yet */ } await sleep(100); }
const ws = new WebSocket(address); await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; }); let id = 0; const waiting = new Map(), logs = [];
ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id && waiting.has(m.id)) { const { res, rej } = waiting.get(m.id); waiting.delete(m.id); m.error ? rej(new Error(m.error.message)) : res(m.result); return; } if (m.method === 'Runtime.consoleAPICalled' && m.params.type !== 'log') logs.push(m.params.type + ': ' + m.params.args.map((a) => a.value ?? a.description ?? '').join(' ').slice(0, 1800)); if (m.method === 'Runtime.exceptionThrown') logs.push('exception: ' + (m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text).slice(0, 1500)); if (m.method === 'Log.entryAdded') logs.push(m.params.entry.level + ': ' + m.params.entry.text); };
const send = (method, params = {}, sessionId) => new Promise((res, rej) => { const n = ++id; waiting.set(n, { res, rej }); ws.send(JSON.stringify({ id: n, method, params, sessionId })); });
const { targetId } = await send('Target.createTarget', { url: 'about:blank' }), { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true }); for (const d of ['Page', 'Runtime', 'Log']) await send(`${d}.enable`, {}, sessionId);
const run = async (expression) => { const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }, sessionId); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text); return r.result.value; };
const report = { angle, width, height, checks: {} }, keep = async () => { for (const n of await run('Object.keys(proof.shots)')) writeFileSync(path.join(out, n + '.png'), Buffer.from((await run(`(()=>{const s=proof.shots[${JSON.stringify(n)}];delete proof.shots[${JSON.stringify(n)}];return s})()`)).split(',')[1], 'base64')); };
try {
  await send('Page.navigate', { url }, sessionId); for (const stop = Date.now() + 240000; !(await run('!!window.proof?.ready').catch(() => false));) { if (Date.now() > stop) throw new Error('the page did not start in four minutes: ' + logs.join('\n')); await sleep(100); }
  const all = await run('Object.keys(proof.checks)'), only = arg('--only') === 'none' ? [] : arg('--only') ? arg('--only').split(',') : flag('--times') ? [] : all;
  for (const n of only) { const was = Date.now(); let r; try { r = await run(`(async()=>await proof.checks[${JSON.stringify(n)}]())()`); } catch (e) { r = { ok: false, why: String(e.message).slice(0, 900) }; } report.checks[n] = r; ok(n, r.ok, `${Date.now() - was} ms ${JSON.stringify(r)}`); await keep(); }
  if (!flag('--no-album') && !flag('--times')) { await run('proof.album()'); await keep(); }
  if (flag('--times')) { report.times = await run(`proof.times(${+arg('--frames', 150)})`); console.log(JSON.stringify(report.times, null, 1)); }
} catch (e) { ok('the run', false, String(e.stack)); }
// A lost context is said by the browser itself; anything else on the console is a fault.
report.logs = logs; const faults = logs.filter((l) => !/CONTEXT_LOST_WEBGL|Context Lost|GPU stall due to ReadPixels/i.test(l)); ok('nothing on the console', !faults.length, [...new Set(faults)].slice(0, 6).join('\n'));
writeFileSync(path.join(out, 'report.json'), JSON.stringify(report, null, 1)); ws.close(); child.kill(); server.close(); setTimeout(() => process.exit(bad ? 1 : 0), 500);
