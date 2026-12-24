// The Wyvern in the built page: eight angles, the gear going down, the stores, beside the Typhoon, and the chase
// camera in flight, on both tiers, with the draw calls and triangles the aircraft adds to a frame.
//
//   node tools/qa_wyvern.mjs --out DIR [--dist DIR] [--tier desktop|mobile] [--poses a,b] [--measure] [--angle d3d11 --frames 200]
//
// Fails on a console error, and on a shader that is first built after the aircraft is chosen, as the throttle opens;
// --measure prints that count for an older build without failing on it. --frames takes no pictures and times the
// chase view with the aircraft and without it, which means something only on a GPU (--angle d3d11). Captures of two builds are comparable only from one job; run it through a runner
// that sets JFD_DESIGN_QA.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { pathToFileURL } from 'node:url';
import path from 'node:path';

const args = process.argv.slice(2);
const flag = (name, fallback = null) => { const i = args.indexOf(name); return i < 0 ? fallback : args[i + 1]; };
const out = path.resolve(flag('--out', 'out/wyvern-qa')), only = flag('--poses')?.split(',');
mkdirSync(out, { recursive: true });
let cdp = process.env.JFD_DESIGN_QA ? pathToFileURL(path.join(process.env.JFD_DESIGN_QA, 'cdp.mjs')) : new URL('../../design/tools/qa/cdp.mjs', import.meta.url);
if (flag('--angle')) { // the shared harness draws in software: a copy of it that asks for the GPU
  const text = readFileSync(cdp, 'utf8'), gpu = text.replace('--use-angle=swiftshader', '--use-angle=' + flag('--angle')).replace("'--enable-unsafe-swiftshader', ", '');
  if (gpu === text) throw new Error('the harness no longer names its renderer');
  const copy = path.join(tmpdir(), `range-cdp-${process.pid}.mjs`);
  writeFileSync(copy, gpu); cdp = pathToFileURL(copy);
}
cdp = cdp.href;
const { launch, sleep } = await import(cdp);

// `eye` and `at` are in the aircraft's own frame. `gear` 0 to 1, `spool` turns the propellers.
const POSES = {
  'front': { eye: [0, 1.2, -17] }, 'front-quarter': { eye: [11, 3.2, -12] }, 'side': { eye: [17, 1, 0.5] },
  'rear-quarter': { eye: [11, 4.5, 14] }, 'rear': { eye: [0, 3, 18] }, 'above': { eye: [3, 17, 3] },
  'below': { eye: [6, -13, -8] }, 'nose': { eye: [6, 1.6, -8.5], at: [0, 0.3, -2.8] },
  'cockpit': { eye: [4.2, 3.4, -4], at: [0, 1.1, -0.2] },
  'ramp-side': { eye: [16, 0.6, 1], gear: 1, ramp: true, spool: 0 }, 'ramp-front': { eye: [7.5, -0.6, -12], gear: 1, ramp: true, spool: 0 },
  'ramp-gear': { eye: [5.6, -1.2, -7], at: [0.6, -0.9, -0.6], gear: 1, ramp: true, spool: 0 },
  'gear-100': { eye: [5, -5, -12], gear: 1 }, 'gear-070': { eye: [5, -5, -12], gear: 0.7 }, 'gear-045': { eye: [5, -5, -12], gear: 0.45 },
  'gear-020': { eye: [5, -5, -12], gear: 0.2 }, 'gear-000': { eye: [5, -5, -12], gear: 0 },
  // Straight up at the wing, wheels away and nothing hung on it: no well may show.
  'wells-shut': { eye: [0.4, -9, 0.4], at: [0, 0, 0.3], bare: true }, 'wells-shut-quarter': { eye: [5, -5, -7], at: [0, 0, 0], bare: true },
  // The changeover from blades to blur, and full power.
  'spool-006': { eye: [6, 1.6, -9.5], at: [0, 0, -4.2], spool: .06 }, 'spool-009': { eye: [6, 1.6, -9.5], at: [0, 0, -4.2], spool: .09 },
  'spool-011': { eye: [6, 1.6, -9.5], at: [0, 0, -4.2], spool: .11 }, 'spool-030': { eye: [6, 1.6, -9.5], at: [0, 0, -4.2], spool: .3 },
  'spool-100': { eye: [6, 1.6, -9.5], at: [0, 0, -4.2], spool: 1 },
  'controls': { eye: [9, 7, 13], controls: { elevon: -0.3, aileron: 0.3, rudderAngle: -0.35 } },
  'beside': { eye: [14, 5, -24], at: [-7, 0, 1], beside: [-15, 0, 0] },
  'beside-ramp': { eye: [13, 2.2, -20], at: [-7, -0.4, 1], beside: [-15, 0, 0], gear: 1, ramp: true, spool: 0 },
  'beside-rear': { eye: [16, 7, 22], at: [-7, 0, 1], beside: [-15, 0, 0] },
};
const TIERS = {
  desktop: { page: 'index.html', size: { width: 1280, height: 720 }, options: {} },
  mobile: { page: 'mobile.html?touch=1', size: { width: 932, height: 430 }, options: { dsf: 2, mobile: true } },
};
const HELPERS = `
window.requestAnimationFrame = () => 0;
window.__ui = (on) => { for (const id of ['hud','touch','status','fps','intro']) { const e = document.getElementById(id); if (e) e.style.visibility = on ? '' : 'hidden'; } };
// The aircraft can only be changed from the menu.
window.__choose = (type) => { const r = range; if (r.input.running) r.returnToMenu(); r.setAircraft(type); if ((r.aircraft.type || 'typhoon') !== type) throw new Error('the page kept the ' + r.aircraft.type); };
window.__pose = (p) => {
  const r = range, V = r.camera.position.constructor, f = r.flight;
  window.__beside?.removeFromParent(); window.__beside = null;
  const stand = (type) => {
    window.__choose(type); r.stage(p.ramp ? 'ramp' : 'cloud'); r.input.keys.clear(); r.input.devCamera = true;
    if (!p.ramp) f.attitude.identity();
    f.gearPosition = p.gear || 0; f.spool = p.spool ?? .75; f.reheat = 0; Object.assign(f, p.controls || { elevon: 0, aileron: 0, rudderAngle: 0 });
    const w = r.aircraft.wyvern;
    if (w?.torpedo) { r.aircraft.resetStores(); r.aircraft.resetRockets(); if (p.bare) { w.torpedo.visible = false; for (const m of w.rockets) m.visible = false; } }
    r.aircraft.update(1/60, f, r.camera, 0);
  };
  if (p.beside) {
    stand('typhoon');
    const copy = r.aircraft.root.clone(true);
    stand('wyvern');
    // The Typhoon on its own wheels or, in the air, level with the Wyvern.
    copy.position.x = f.position.x + p.beside[0]; copy.position.z = f.position.z + p.beside[2]; if (!p.ramp) copy.position.y = f.position.y;
    r.scene.add(copy); window.__beside = copy;
  } else stand('wyvern');
  const place = (v) => new V(...v).applyQuaternion(f.attitude).add(f.position);
  const at = place(p.at || [0, 0.3, 0.6]), eye = place(p.eye);
  if (p.ramp) eye.y = Math.max(eye.y, 0.35);
  r.camera.up.set(0, 1, 0); r.camera.rotation.order = 'YXZ'; r.camera.position.copy(eye); r.camera.lookAt(at);
  r.input.devPosition = eye.clone(); r.input.devLook = { x: r.camera.rotation.y, y: r.camera.rotation.x };
  r.renderOnce(0);
  const again = () => { f.gearPosition = p.gear || 0; f.spool = p.spool ?? .75; Object.assign(f, p.controls || {}); r.aircraft.update(0, f, r.camera, 0); };
  const info = r.renderer.info, count = () => { again(); info.autoReset = false; info.reset(); r.renderer.shadowMap.needsUpdate = true; r.post.render(r.scene, r.camera, 40, 0); info.autoReset = true; return [info.render.calls, info.render.triangles]; };
  r.world.oceanMaterial.uniforms.time.value = 40;
  r.aircraft.root.visible = false; const without = count(); r.aircraft.root.visible = true; const all = count();
  return { calls: all[0] - without[0], triangles: all[1] - without[1], frameCalls: all[0] };
};
// Waits for the frame just drawn: reading a pixel back does, where finish() only sends the work off.
window.__drawn = () => { const gl = range.renderer.getContext(); gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4)); };
// The shader programs at the end of loading, once the aircraft is chosen, parked at idle and as the throttle opens, with
// the time each of those frames took.
window.__programs = () => {
  const r = range, f = r.flight, count = () => r.renderer.info.programs.length, out = { loaded: count() };
  const frame = (name) => { window.__drawn(); const from = count(), t = performance.now(); r.renderOnce(0); window.__drawn(); out[name] = { ms: Math.round(performance.now() - t), built: r.renderer.info.programs.slice(from).map((p) => p.name) }; };
  r.input.running && r.returnToMenu(); frame('menu'); r.setAircraft('wyvern'); frame('chosen'); r.stage('ramp'); frame('parked');
  for (const spool of [.05, .12, 1]) { f.spool = spool; f.throttle = spool; frame('spool' + spool); }
  out.late = ['parked', 'spool0.05', 'spool0.12', 'spool1'].flatMap((k) => out[k].built);
  return out;
};
window.__time = (frames) => {
  const r = range; window.__fly(0, 1); r.input.setPaused(true); r.input.devCamera = false; const gl = r.renderer.getContext();
  const run = (on) => { (r.aircraft.wyvern.root || r.aircraft.wyvern).visible = on; const t = []; for (let i = 0; i < frames + 20; i++) { r.renderer.shadowMap.needsUpdate = true; const t0 = performance.now(); r.post.render(r.scene, r.camera, 40, 0); window.__drawn(); if (i >= 20) t.push(performance.now() - t0); } t.sort((a, b) => a - b); return +t[t.length >> 1].toFixed(2); };
  const g = gl.getExtension('WEBGL_debug_renderer_info');
  const out = { with: [], without: [], gpu: g ? gl.getParameter(g.UNMASKED_RENDERER_WEBGL) : '?' };
  for (let k = 0; k < 3; k++) { out.with.push(run(true)); out.without.push(run(false)); }
  return out;
};
// Flown by the page itself for a few seconds towards an aim, then drawn from its own camera.
window.__fly = (turn, seconds) => {
  const r = range, f = r.flight; window.__beside?.removeFromParent(); window.__beside = null;
  window.__choose('wyvern'); r.stage('cloud'); r.input.devCamera = false; r.input.devPosition = null; r.input.keys.clear();
  r.input.virtualLock = true; r.input.setPaused(false); f.throttle = f.spool = .9;
  const from = f.velocity.clone().normalize(), paint = r.post.render; r.post.render = () => {};
  for (let i = 0; i < seconds * 60; i++) { r.input.worldAim = from.clone().applyAxisAngle(new r.camera.position.constructor(0, 1, 0), -Math.min(1, i / 60) * turn); r.renderOnce(1 / 60); }
  r.post.render = paint; r.renderOnce(1 / 60);
  return { kmh: Math.round(f.ias * 3.6), crashed: f.crashReason };
};`;
const report = {};
let failed = false;
for (const [tier, spec] of Object.entries(TIERS)) {
  if (flag('--tier') && flag('--tier') !== tier) continue;
  const chrome = await launch({ ...spec.size, gpu: true, timeout: 120000 });
  try {
    const page = await chrome.page({ ...spec.size, ...spec.options });
    await page.goto(pathToFileURL(path.resolve(flag('--dist', 'dist'))).href + '/' + spec.page);
    for (let i = 0; i < 1600 && !await page.eval('!!window.range'); i++) await sleep(250);
    await page.eval(HELPERS); await sleep(800);
    await page.eval(`document.getElementById('cover')?.remove(); true`);
    report[tier] = {};
    const programs = report[tier].programs = await page.eval('window.__programs()');
    console.log(JSON.stringify({ tier, programs }));
    if (programs.late.length && !args.includes('--measure')) { failed = true; console.log(`FAIL ${tier}: shaders first built in play: ${programs.late}`); }
    if (flag('--frames')) {
      report[tier].time = await page.eval(`window.__time(${+flag('--frames')})`);
      console.log(JSON.stringify({ tier, medianFrameMs: report[tier].time })); continue;
    }
    const shoot = async (name, code, ui) => {
      const got = await page.eval(`(()=>{try{window.__ui(${ui});return ${code};}catch(e){return {error:String(e&&e.stack||e)};}})()`);
      if (got.error) failed = true;
      await sleep(120);
      writeFileSync(path.join(out, `${tier}-${name}.png`), await page.screenshot());
      report[tier][name] = got; console.log(JSON.stringify({ tier, pose: name, ...got }));
    };
    for (const [name, pose] of Object.entries(POSES)) if (!only || only.includes(name)) await shoot(name, `window.__pose(${JSON.stringify(pose)})`, false);
    for (const [name, turn, seconds] of [['chase', 0, 2.5], ['chase-turn', 1.2, 2.4]]) if (!only || only.includes(name)) await shoot(name, `window.__fly(${turn}, ${seconds})`, true);
    const errors = page.logs.filter((l) => l.startsWith('EXC') || l.startsWith('error'));
    console.log(JSON.stringify({ tier, consoleErrors: errors.slice(0, 4) }));
    if (errors.length) failed = true;
  } finally { await chrome.close(); }
}
writeFileSync(path.join(out, 'counts.json'), JSON.stringify(report, null, 1));
console.log(failed ? 'FAIL the Wyvern in the built page' : 'PASS the Wyvern in the built page');
process.exit(failed ? 1 : 0);
