// Render cost and same-pose captures, for before and after comparisons of the world code.
//
//   node tools/qa_render_counts.mjs --out out/batch1/before            counts and captures, both tiers
//   node tools/qa_render_counts.mjs --out out/x --tier mobile --poses coast,open350   a subset
//   node tools/qa_render_counts.mjs --compare out/batch1/before out/batch1/after
//   node tools/qa_render_counts.mjs --out out/x --stress   the same, after range.stress(true)
//
// For each tier it loads the built bundle (dist/index.html, dist/mobile.html?touch=1) in headless
// Chrome, stages each pose, draws one frame through the post chain with the wave phase pinned, and
// reads renderer.info (triangles and draw calls) with autoReset off, so the count is the whole
// frame: the main pass, both shadow passes and the post quads. The framebuffer is read back as raw
// RGBA and stored gzipped, so --compare can say how many pixels differ rather than guess from a
// screenshot. Each pose is drawn twice and the two frames compared first: a capture that is not
// identical to itself cannot show that a change left the picture alone.
//
// Triangles and draw calls do not depend on the pixel ratio, so --stress (pixel ratio 2, as the
// benchmark uses) leaves the counts as they are and only changes the size of the frames; the default
// is the unstressed ratio. Pixel comparisons are only between runs made with the same flag.
//
// Headless runs on SwiftShader, so a triangle or call count is real and a frame time is not: this
// reports no times. Run it through the runner (--machine browser) rather than on this PC.
import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { gzipSync, gunzipSync } from 'node:zlib';
import { pathToFileURL, fileURLToPath } from 'node:url';
import path from 'node:path';

const args = process.argv.slice(2);
const flag = (name) => { const i = args.indexOf(name); return i < 0 ? null : args[i + 1]; };
const root = fileURLToPath(new URL('../', import.meta.url));

if (args.includes('--compare')) {
  const [a, b] = [args[args.indexOf('--compare') + 1], args[args.indexOf('--compare') + 2]];
  const A = JSON.parse(readFileSync(path.join(a, 'counts.json'), 'utf8'));
  const B = JSON.parse(readFileSync(path.join(b, 'counts.json'), 'utf8'));
  const rows = [];
  for (const tier of Object.keys(A)) {
    for (const pose of Object.keys(A[tier])) {
      const x = A[tier][pose], y = B[tier]?.[pose];
      if (!y) continue;
      const fa = path.join(a, `${tier}-${pose}.rgba.gz`), fb = path.join(b, `${tier}-${pose}.rgba.gz`);
      let diff = null;
      if (existsSync(fa) && existsSync(fb)) {
        const p = gunzipSync(readFileSync(fa)), q = gunzipSync(readFileSync(fb));
        if (p.length !== q.length) diff = { sizeMismatch: [p.length, q.length] };
        else {
          let pixels = 0, worst = 0;
          for (let i = 0; i < p.length; i += 4) {
            const d = Math.max(Math.abs(p[i] - q[i]), Math.abs(p[i + 1] - q[i + 1]), Math.abs(p[i + 2] - q[i + 2]));
            if (d) { pixels++; if (d > worst) worst = d; }
          }
          diff = { differingPixels: pixels, of: p.length / 4, worstChannelDelta: worst };
        }
      }
      rows.push({ tier, pose, triangles: [x.triangles, y.triangles], calls: [x.calls, y.calls], diff });
    }
  }
  for (const r of rows) console.log(JSON.stringify(r));
  process.exit(0);
}

const out = path.resolve(flag('--out') || 'out/render-counts');
mkdirSync(out, { recursive: true });
const qa = process.env.JFD_DESIGN_QA ? path.join(process.env.JFD_DESIGN_QA, 'cdp.mjs') : path.join(root, '../../design/tools/qa/cdp.mjs');
const fallback = 'E:/claude-projects/design/tools/qa/cdp.mjs';
const { launch, sleep } = await import(pathToFileURL(existsSync(qa) ? qa : fallback).href);
const waterPoses = readFileSync(path.join(root, 'tools/check_water.js'), 'utf8');

// A frame read straight back from the canvas in the task that drew it. The pose is staged by name
// ('cloud', 'takeoff', 'landing': range.stage; 'open80', 'coast', ...: check_water.js seaPose), or
// placed by hand ([x, y, z, heading, pitch], the same convention as seaPose).
const HELPERS = `
// Freeze what would make two runs differ: the page's own animation loop (it advances the clock the
// sky, trees and sprites read), and Math.random (the take-off spray is scattered with it).
window.requestAnimationFrame = () => 0;
window.__seed = () => { let a = 12345; Math.random = () => { a = (Math.imul(a, 1664525) + 1013904223) >>> 0; return a / 4294967296; }; };
window.__eye = (p) => { const r = range, f = r.flight; const [x, y, z, h, pitch] = p;
  if (document.body.classList.contains('touch')) r.touchDemo('cloud'); else r.stage('cloud');
  f.position.set(x, y, z);
  const e = new (r.camera.rotation.constructor)(pitch * Math.PI / 180, -h * Math.PI / 180, 0, 'YXZ');
  f.attitude.copy(new f.attitude.constructor().setFromEuler(e));
  f.velocity.set(0, 0, -200).applyQuaternion(f.attitude);
  for (let i = 0; i < 90; i++) r.renderOnce(1 / 60); };
window.__shot = (pose, own) => {
  window.__seed();
  const r = range, touch = document.body.classList.contains('touch');
  if (own) window.__eye(own);
  else if (window.seaPose && ['open80', 'open350', 'open1000', 'coast'].includes(pose)) window.seaPose(pose);
  else if (touch) r.touchDemo(pose); else r.stage(pose);
  const info = r.renderer.info; info.autoReset = false;
  const draw = () => { r.world.oceanMaterial.uniforms.time.value = 40; info.reset(); r.post.render(r.scene, r.camera, 40, 0); };
  const read = () => { const gl = r.renderer.getContext(), w = gl.drawingBufferWidth, h = gl.drawingBufferHeight, px = new Uint8Array(w * h * 4);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px); return px; };
  draw(); const calls = info.render.calls, triangles = info.render.triangles, a = read();
  draw(); const b = read();
  let self = 0; for (let i = 0; i < a.length; i += 4) if (a[i] !== b[i] || a[i + 1] !== b[i + 1] || a[i + 2] !== b[i + 2]) self++;
  let bin = ''; for (let i = 0; i < a.length; i += 0x8000) bin += String.fromCharCode.apply(null, a.subarray(i, i + 0x8000));
  return { calls, triangles, selfDiffPixels: self, size: [r.renderer.getContext().drawingBufferWidth, r.renderer.getContext().drawingBufferHeight], rgba: btoa(bin) };
};`;

const TIERS = {
  desktop: { bundle: 'dist/index.html', query: '', size: { width: 1280, height: 720 }, page: {} },
  mobile: { bundle: 'dist/mobile.html', query: '?touch=1', size: { width: 932, height: 430 }, page: { dsf: 2, mobile: true } },
};
const POSES = [
  ['cloud'], ['takeoff'], ['landing'],
  ['open350'], ['coast'],
  ['island', [-6000, 500, -3000, 90, -6]],     // inland from the west: woodland, fields, the airfield
  ['woods', [-2500, 220, -6500, 0, -10]],      // low over the north-west, trees and clutter in the middle distance
];
const only = flag('--tier');
const onlyPoses = flag('--poses')?.split(',');
const counts = {};
let failed = false;
for (const [tier, spec] of Object.entries(TIERS)) {
  if (only && only !== tier) continue;
  const chrome = await launch({ ...spec.size, gpu: true, timeout: 90000 });
  try {
    const page = await chrome.page({ ...spec.size, ...spec.page });
    await page.goto(pathToFileURL(path.join(root, spec.bundle)).href + spec.query);
    for (let i = 0; i < 480 && !await page.eval('!!window.range'); i++) await sleep(250);
    await page.eval(waterPoses);
    await page.eval(HELPERS);
    if (args.includes('--stress')) await page.eval('range.stress(true)');
    await sleep(1500); // let the loop's last scheduled frame run out
    counts[tier] = {};
    for (const [pose, own] of POSES) {
      if (onlyPoses && !onlyPoses.includes(pose)) continue;
      const shot = await page.eval(`(()=>{try{return window.__shot(${JSON.stringify(pose)}, ${JSON.stringify(own || null)});}catch(e){return {error:String(e&&e.stack||e)};}})()`);
      if (shot.error) { console.log(`ERROR ${tier} ${pose}: ${shot.error}`); failed = true; continue; }
      const { rgba, ...rest } = shot;
      writeFileSync(path.join(out, `${tier}-${pose}.rgba.gz`), gzipSync(Buffer.from(rgba, 'base64')));
      writeFileSync(path.join(out, `${tier}-${pose}.png`), await page.screenshot());
      counts[tier][pose] = rest;
      console.log(JSON.stringify({ tier, pose, ...rest }));
    }
    const errors = page.logs.filter((l) => l.startsWith('EXC') || l.startsWith('error'));
    counts[tier].__consoleErrors = errors.slice(0, 6);
    console.log(JSON.stringify({ tier, consoleErrors: errors.length }));
    if (errors.length) failed = true;
  } finally { await chrome.close(); }
}
writeFileSync(path.join(out, 'counts.json'), JSON.stringify(counts, null, 1));
process.exit(failed ? 1 : 0);
