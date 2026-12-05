// Fixed-camera captures for a build-weight change: St Helier from the air, the airframe's gear doors
// and the heritage skin close up, plus renderer.info and the uv bytes the scene's geometry holds.
//   node tools/qa_weight.mjs --out <dir> [--tier desktop|mobile] [--dist dist]
// Against the bundle in dist/. The sea's clock is pinned and the HUD hidden before each capture
// (the way tools/check_water.js pins the wave phase), so two builds of the same art give the same
// pixels wherever nothing else moves. Run one dist twice to see what still does.
import { mkdirSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import path from 'node:path';
const args = process.argv.slice(2);
const arg = (name, fallback) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : fallback; };
const mobile = arg('--tier', 'desktop') === 'mobile';
const outDir = path.resolve(arg('--out', 'out/capture'));
mkdirSync(outDir, { recursive: true });
const cdpUrl = process.env.JFD_DESIGN_QA
  ? pathToFileURL(path.join(process.env.JFD_DESIGN_QA, 'cdp.mjs')).href
  : new URL('../../design/tools/qa/cdp.mjs', import.meta.url).href;
const { launch, sleep } = await import(cdpUrl);
const size = mobile ? { width: 932, height: 430 } : { width: 1280, height: 720 };
const bundle = new URL(`../${arg('--dist', 'dist')}/${mobile ? 'mobile.html?touch=1' : 'index.html'}`, import.meta.url).href;
const chrome = await launch({ ...size, gpu: true, timeout: 90000 });
const report = { tier: mobile ? 'mobile' : 'desktop', shots: [] };
try {
  const page = await chrome.page(mobile ? { ...size, dsf: 2, mobile: true } : size);
  await page.goto(bundle);
  for (let i = 0; i < 480 && !await page.eval('!!window.range'); i++) await sleep(250);
  // Stop the page's own loop (one frame may still land), so only the frames drawn here reach the screenshot.
  await page.eval('window.requestAnimationFrame=()=>0;');
  await sleep(400);
  await page.eval(`(()=>{const s=document.createElement('style');s.textContent='#hud,#touch,#status,#fps{visibility:hidden!important}';document.head.append(s);})()`);
  const pose = (eye, tgt) => `(()=>{const r=range;r.input.devCamera=true;r.camera.position.set(${eye});r.camera.up.set(0,1,0);r.camera.lookAt(${tgt});r.input.devLook={x:r.camera.rotation.y,y:r.camera.rotation.x};})()`;
  // The whole scene's uv bytes and the draw cost of one frame.
  const probe = `(()=>{const r=range;r.renderOnce(0.05);r.renderer.info.autoReset=false;r.renderer.info.reset();r.renderOnce(0);
    let uv=0,meshes=0;const seen=new Set();r.scene.traverse(o=>{if(!o.geometry||seen.has(o.geometry))return;seen.add(o.geometry);
      meshes++;const a=o.geometry.attributes.uv;if(a)uv+=a.array.byteLength;});
    const i=r.renderer.info;const o={calls:i.render.calls,triangles:i.render.triangles,geometries:i.memory.geometries,textures:i.memory.textures,uvBytes:uv,geometriesInScene:meshes};
    r.renderer.info.autoReset=true;return o;})()`;
  const shot = async (name, setup) => {
    await page.eval(setup);
    const info = await page.eval(probe);
    await page.eval(`(()=>{const r=range;r.world.oceanMaterial.uniforms.time.value=40;r.post.render(r.scene,r.camera,40,0);})()`);
    writeFileSync(path.join(outDir, `${name}.png`), await page.screenshot());
    report.shots.push({ name, ...info });
  };
  await page.eval('range.stage("cloud"); range.input.keys.clear();');
  await shot('helier-high', pose('2300,520,-4700', '3000,0,-6500'));
  await shot('helier-low', pose('2500,160,-5500', '3000,10,-6600'));
  await shot('town-east', pose('800,300,-1700', '1700,0,-2700'));
  // The airframe close up: left side with the gear doors, then the heritage skin.
  const jet = (skin) => `(()=>{const r=range;r.setSkin('${skin}');r.stage('ramp');r.input.devCamera=true;const p=r.flight.position;
    r.camera.position.set(p.x-9,p.y+0.5,p.z-6);r.camera.up.set(0,1,0);r.camera.lookAt(p.x,p.y-0.6,p.z+1);r.input.devLook={x:r.camera.rotation.y,y:r.camera.rotation.x};})()`;
  await shot('jet-grey', jet('grey'));
  await shot('jet-heritage', jet('heritage'));
  report.errors = page.logs.filter((l) => l.startsWith('EXC') || l.startsWith('error')).slice(0, 6);
} finally { await chrome.close(); }
writeFileSync(path.join(outDir, 'report.json'), JSON.stringify(report, null, 1));
console.log(JSON.stringify(report));
