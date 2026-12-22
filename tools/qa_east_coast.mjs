// Inspect both mapped landmarks from plan, harbour and sea approaches in the built renderer.
//   node tools/qa_east_coast.mjs [bundle] [out-dir/]   (both relative to tools/)
import { mkdirSync, writeFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
// The design library's browser tools: beside this tree, or at JFD_DESIGN_QA on a runner.
const { launch, sleep } = await import(process.env.JFD_DESIGN_QA
  ? new URL('cdp.mjs', pathToFileURL(process.env.JFD_DESIGN_QA + '/')).href
  : '../../design/tools/qa/cdp.mjs');
const out=new URL(process.argv[3]||'../_archive/east-coast-qa/',import.meta.url);mkdirSync(out,{recursive:true});
const chrome=await launch({width:1400,height:900,gpu:true});
try {
  const page=await chrome.page({width:1400,height:900});
  await page.goto(new URL(process.argv[2]||'../dist/index.html',import.meta.url).href);
  for(let i=0;i<180&&!await page.eval('!!window.range');i++)await sleep(500);
  await page.eval('range.stage("cloud");range.input.devCamera=true;range.input.keys.clear()');
  const frames={
    'gorey-harbour':[[2430,115,-11630],[2178,-44,-11855]],
    'gorey-north':[[1900,110,-12070],[2178,-44,-11855]],
    'gorey-plan':[[2180,360,-11849],[2180,-40,-11850]],
    'catherine-aerial':[[-530,230,-12600],[-40,-77,-12400]],
    'catherine-sea':[[330,-55,-12850],[30,-77,-12550]],
  };
  for(const [name,[eye,target]] of Object.entries(frames)) {
    await page.eval(`(()=>{const r=range;r.input.devPosition=r.flight.position.clone().set(${eye});r.camera.position.copy(r.input.devPosition);r.camera.up.set(0,1,0);r.camera.rotation.order='YXZ';r.camera.lookAt(r.flight.position.clone().set(${target}));r.input.devLook={x:r.camera.rotation.y,y:r.camera.rotation.x};r.renderOnce(0);})()`);
    await sleep(100);writeFileSync(new URL(name+'.png',out),await page.screenshot());
  }
  const errors=page.logs.filter(l=>l.startsWith('EXC')||l.startsWith('error'));
  assert.equal(errors.length,0,errors.join('\n'));
  console.log('PASS east-coast renders:',Object.keys(frames));
} finally {await chrome.close();}
