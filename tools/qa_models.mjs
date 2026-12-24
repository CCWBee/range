// The models as the page draws them: fixed poses at the coast's landmarks, the sea wall, the traffic and
// the Typhoon's gear, with each frame's triangles and draw calls, on both tiers.
//
//   node tools/qa_models.mjs --out out/models-qa/after [--dist dist] [--tier desktop|mobile] [--poses mp1,...]
//
// Fails on a console error or an asset the pose asks for that is not in the scene. Counts are whole
// frames (both shadow passes included). Run it through the runner (--machine browser), which sets
// JFD_DESIGN_QA; captures of two builds are comparable only from one job.
import { mkdirSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import path from 'node:path';

const args = process.argv.slice(2);
const flag = (name, fallback = null) => { const i = args.indexOf(name); return i < 0 ? fallback : args[i + 1]; };
const out = path.resolve(flag('--out', 'out/models-qa'));
mkdirSync(out, { recursive: true });
const cdp = process.env.JFD_DESIGN_QA ? pathToFileURL(path.join(process.env.JFD_DESIGN_QA, 'cdp.mjs')).href : new URL('../../design/tools/qa/cdp.mjs', import.meta.url).href;
const { launch, sleep } = await import(cdp);

// Eye and target in world metres, or an object to look at and the eye's offset from it.
const POSES = {
  'noirmont': { eye: [4390, -48, -2470], at: [4110, -58, -2235] },
  'noirmont-tower': { eye: [4290, -71, -2262], at: [4236, -72, -2288] },
  'mp1': { eye: [4155, -52, -2130], at: [4085, -56, -2196] },
  'battery-gun': { eye: [3912, -22, -2325], at: [3892, -28, -2302] },
  'fort-henry': { eye: [3420, -58, -10840], at: [3332, -72, -10750] },
  'wall-granite': { eye: [-330, -72, 760], at: [-150, -79, 672] },
  'wall-concrete': { eye: [330, -73, 800], at: [520, -79, 772] },
  'wall-south': { eye: [830, -70, 1010], at: [960, -76, 940] },
  'kempt-tower': { eye: [-1600, -66, 840], at: [-1500, -73, 720] },
  'fort-regent': { eye: [3420, 45, -6060], at: [3190, -25, -6329] },
  'elizabeth-castle': { eye: [3750, -20, -5330], at: [3480, -72, -5070] },
  'castle-keep': { eye: [3440, -42, -4900], at: [3550, -60, -4980] },
  'st-aubins-fort': { eye: [2590, -52, -3010], at: [2499, -70, -2932] },
  'crash-tender': { eye: [158, 4, -1052], at: [170, 1.5, -1040] },
  'tug': { eye: [237, 3, -927], at: [245, 1, -920] },
  'control-tower': { eye: [440, 14, -1130], at: [362, 17, -1200] },
  'bowser': { eye: [283, 3, -931], at: [270, 1.3, -940] },
  'power-unit': { eye: [281, 3, -991], at: [268, 1.2, -1000] },
  'coaster': { eye: [4466, -66, -4366], at: [4400, -74, -4304] },
  'hind': { air: 'hind', from: [-13, 4, -15] },
  'mig': { air: 'mig15', from: [-9, 4, -11] },
  'bear': { air: 'tu95', from: [-32, 12, -40] },
  'gear-side': { jet: [-8.5, -.5, -3], gear: 1 },
  'gear-front': { jet: [-4, -1.0, -11], gear: 1 },
  // The nose two degrees down about the point the flight model rolls the nose wheel on, as in braking.
  'gear-nose-down': { jet: [-1.9, -1.2, -7.2], look: [0, -1.75, -3.4], gear: 1, pitch: -2, about: [0, -1.83, -3.24] },
  'gear-up-below': { jet: [-7, -7, -9], gear: 0, air: true },
};
const TIERS = {
  desktop: { page: 'index.html', size: { width: 1280, height: 720 }, options: {} },
  mobile: { page: 'mobile.html?touch=1', size: { width: 932, height: 430 }, options: { dsf: 2, mobile: true } },
};
const HELPERS = `
window.requestAnimationFrame = () => 0;
window.__pose = (p) => {
  const r = range, V = r.camera.position.constructor, f = r.flight;
  r.stage(p.jet && p.gear ? 'ramp' : 'cloud'); r.input.keys.clear(); r.input.devCamera = true;
  if (p.pitch) {
    const pivot = new V(...p.about).applyQuaternion(f.attitude).add(f.position), Q = f.attitude.constructor;
    f.attitude.multiply(new Q().setFromAxisAngle(new V(1, 0, 0), p.pitch * Math.PI / 180));
    f.position.copy(pivot).sub(new V(...p.about).applyQuaternion(f.attitude));
  }
  if (p.jet) { f.gearPosition = p.gear; f.gearTarget = p.gear; r.aircraft.update(0, f, r.camera, 0); }
  let eye, at;
  if (p.jet) { at = new V(...(p.look || [0, 0, 0])).applyQuaternion(f.attitude).add(f.position); eye = new V(...p.jet).applyQuaternion(f.attitude).add(f.position); }
  else if (p.air) { const t = r.engagement.airTargets.find((t) => t.route.asset === p.air); if (!t) throw new Error(p.air + ' is not flying');
    t.mesh.updateMatrixWorld(true); at = t.mesh.position.clone(); eye = t.mesh.localToWorld(new V(...p.from)); }
  else { eye = new V(...p.eye); at = new V(...p.at); }
  r.camera.up.set(0, 1, 0); r.camera.rotation.order = 'YXZ'; r.camera.position.copy(eye); r.camera.lookAt(at);
  r.input.devPosition = eye.clone(); r.input.devLook = { x: r.camera.rotation.y, y: r.camera.rotation.x };
  r.renderOnce(0);
  if (p.jet) { f.gearPosition = p.gear; r.aircraft.update(0, f, r.camera, 0); }
  const info = r.renderer.info; info.autoReset = false; info.reset();
  r.world.oceanMaterial.uniforms.time.value = 40; r.post.render(r.scene, r.camera, 40, 0);
  info.autoReset = true;
  return { triangles: info.render.triangles, calls: info.render.calls, eye: r.camera.position.toArray().map(Math.round) };
};`;
const only = flag('--poses')?.split(',');
const report = {};
let failed = false;
for (const [tier, spec] of Object.entries(TIERS)) {
  if (flag('--tier') && flag('--tier') !== tier) continue;
  const chrome = await launch({ ...spec.size, gpu: true, timeout: 120000 });
  try {
    const page = await chrome.page({ ...spec.size, ...spec.options });
    await page.goto(pathToFileURL(path.resolve(flag('--dist', 'dist'))).href + '/' + spec.page);
    for (let i = 0; i < 480 && !await page.eval('!!window.range'); i++) await sleep(250);
    await page.eval(HELPERS);
    await sleep(800);
    await page.eval(`(()=>{const s=document.createElement('style');s.textContent='#hud,#touch,#status,#fps,#intro{visibility:hidden!important}';document.head.append(s);})()`);
    report[tier] = {};
    for (const [name, pose] of Object.entries(POSES)) {
      if (only && !only.includes(name)) continue;
      const got = await page.eval(`(()=>{try{return window.__pose(${JSON.stringify(pose)});}catch(e){return {error:String(e&&e.stack||e)};}})()`);
      if (got.error) failed = true;
      else writeFileSync(path.join(out, `${tier}-${name}.png`), await page.screenshot());
      report[tier][name] = got;
      console.log(JSON.stringify({ tier, pose: name, ...got }));
    }
    const errors = page.logs.filter((l) => l.startsWith('EXC') || l.startsWith('error'));
    console.log(JSON.stringify({ tier, consoleErrors: errors.slice(0, 4) }));
    if (errors.length) failed = true;
  } finally { await chrome.close(); }
}
writeFileSync(path.join(out, 'counts.json'), JSON.stringify(report, null, 1));
process.exit(failed ? 1 : 0);
