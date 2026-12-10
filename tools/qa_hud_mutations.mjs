// Counts the DOM mutations the HUD makes over a fixed drive of frames, so a change to how the HUD
// writes can be compared before and after. The page's own loop is stopped and the frames are
// driven with range.renderOnce at a steady 60 Hz from the cloud pose. renderOnce steps the sim
// whenever a sortie is running, where tick also needs the pointer lock a headless page never has,
// and the report carries how far the aircraft flew, so a drive that stood still shows as one.
// Run: node tools/qa_hud_mutations.mjs [--page dist/mobile.html?touch=1] [--frames 300] [--out out/hud/name.json]
// Through the runner only (--machine browser): it drives headless Chrome.
import { pathToFileURL } from 'node:url';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
const { launch, sleep } = await import(process.env.JFD_DESIGN_QA
  ? new URL('cdp.mjs', pathToFileURL(process.env.JFD_DESIGN_QA + '/')).href
  : '../../design/tools/qa/cdp.mjs');

const arg = (name, fallback) => { const i = process.argv.indexOf(name); return i > 0 ? process.argv[i + 1] : fallback; };
const target = arg('--page', 'dist/mobile.html?touch=1'), frames = Number(arg('--frames', 300)), outPath = arg('--out', null);
const touch = target.includes('touch=1');
const chrome = await launch({ width: 932, height: 430, gpu: true });
try {
  const page = await chrome.page({ width: 932, height: 430 });
  await page.goto(new URL('../' + target, import.meta.url).href);
  for (let i = 0; i < 180 && !await page.eval('!!window.range'); i++) await sleep(500);
  const result = await page.eval(`(()=>{
    const r=range;window.requestAnimationFrame=()=>0;
    ${touch ? "r.touchDemo('cloud');" : "r.stage('cloud');"}
    r.renderOnce(0);const start=r.flight.position.clone();
    const counts={attributes:0,characterData:0,childList:0},byTarget={};
    const count=(m)=>{counts[m.type]++;
      const key=(m.target.id||m.target.parentElement?.id||m.target.nodeName)+(m.attributeName?'@'+m.attributeName:'');byTarget[key]=(byTarget[key]||0)+1;};
    const observer=new MutationObserver((records)=>records.forEach(count));
    for(const id of ['hud','markers','killConfirmation'])observer.observe(document.getElementById(id),{subtree:true,attributes:true,characterData:true,childList:true});
    for(let i=0;i<${frames};i++)r.renderOnce(1/60);
    observer.takeRecords().forEach(count);
    observer.disconnect();
    const total=counts.attributes+counts.characterData+counts.childList;
    return {page:${JSON.stringify(target)},frames:${frames},flown:Math.round(r.flight.position.distanceTo(start)),
      crashed:r.flight.crashed,total,perFrame:total/${frames},counts,
      top:Object.entries(byTarget).sort((a,b)=>b[1]-a[1]).slice(0,25)};
  })()`);
  const errors = page.logs.filter((l) => l.startsWith('EXC') || l.startsWith('error'));
  result.errors = errors;
  if (outPath) { mkdirSync(dirname(outPath), { recursive: true }); writeFileSync(outPath, JSON.stringify(result, null, 2)); }
  console.log(JSON.stringify(result));
  if (errors.length) { console.error(errors.join(' | ')); process.exitCode = 1; }
  if (!(result.flown > 100) || !(result.total > 0)) { console.error('The drive did not fly or wrote nothing: not a measurement'); process.exitCode = 1; }
} finally { await chrome.close(); }
