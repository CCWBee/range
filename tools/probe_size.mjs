// What the desktop's drawing size does in play at the screen's own pace: a real take-off from ENTER, a minute's flying in a wide turn, then seven seconds in
// which something else keeps the page busy, and two minutes of the same turn afterwards. Every change of size is written down with what led to it.
//   node tools/probe_size.mjs --out DIR [--runs free,held,over] [--rounds 2] [--over DIR, an earlier version's files] [--card "GTX 1660"] [--wide 3840x2160]      browser job
// `free` is this version as it is played, `held` the same at a fixed size of 1, and `over` the earlier version as it is played. The runs take turns, in the opposite order
// every second round. `wide` and `wide-held` are the same two in a page of --wide points and without the busy spell, so that it is the graphics card that falls behind.
// At the end each free run stands beside the held one of its round: the seconds spent below full size, the late frames and the frames a second. A free run fails if it is not at its full size
// before the busy spell, within RECOVER seconds of the spell's end and at the end, and a wide one if it is no quicker for its smaller size or goes on changing it. Where the held run says that
// the card is behind in the plain page, or keeps up in the wide one, nothing is judged. With --card nothing is timed on any other graphics card.
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { openGame } from './game_page.mjs';

const args = process.argv.slice(2), arg = (n, d) => { const i = args.indexOf(n); return i < 0 ? d : args[i + 1]; }, sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const out = path.resolve(arg('--out', 'out/size')), runs = arg('--runs', 'free,held').split(','), over = arg('--over'), report = []; mkdirSync(out, { recursive: true }); let failed = false;
const PARTS = [['take-off', 0, 20], ['flying', 20, 65], ['busy', 65, 72], ['after', 72, 190]], WIDE = [['take-off', 0, 20], ['flying', 20, 60], ['settled', 60, 120]], RECOVER = 12, wide = arg('--wide', '3840x2160').split('x').map(Number);
const watch = (busy) => `(()=>{const r=range,f=r.flight,V=r.camera.position.constructor,R=Math.PI/180,S=r.sizes,P=window.__p={frames:[],sizes:[],why:[]};let last=0,near=null,was=null;
 const mid=(l)=>l.length?[...l].sort((a,b)=>a-b)[l.length>>1]:null,draw=r.view.draw;r.view.draw=function(...a){if(P.busy){const until=performance.now()+34;while(performance.now()<until);}return draw.apply(this,a)};
 const state=()=>S?{late:S.draws.filter(Boolean).length,of:S.draws.length,work:mid(S.works)&&+mid(S.works).toFixed(1),calm:+S.calm?.toFixed(1),failed:[...S.failed].join(),arriving:r.view.arriving}:null;
 const go=()=>{const now=performance.now(),t=(now-P.enter)/1000;if(last)P.frames.push([+t.toFixed(3),+(now-last).toFixed(1)]);last=now;const s=r.renderer.getPixelRatio();if(near!==s){P.sizes.push([+t.toFixed(1),s,was]);near=s}was=state();if(!P.why.length||t-P.why.at(-1)[0]>=2)P.why.push([+t.toFixed(1),s,was]);
  P.busy=${busy}&&t>65&&t<72;const v=f.velocity.length(),up=f.position.y;if(v>78)r.input.worldAim=t<20?new V(0,Math.sin(9*R),-Math.cos(9*R)):new V(Math.sin(5*R*(t-20)),up<420?.1:up>520?-.06:0,-Math.cos(5*R*(t-20))).normalize();if(up>60&&f.gear&&!f.onGround)f.gear=false;if(t>30&&v>210)f.setThrottle(.6);requestAnimationFrame(go)};
 P.enter=performance.now();requestAnimationFrame(go);document.getElementById('start').click();r.input.virtualLock=true;f.setThrottle(1.12);return 1})()`;
for (let k = 0; k < +arg('--rounds', 2); k++) for (const kind of k % 2 ? [...runs].reverse() : runs) {
  const large = kind.startsWith('wide'), parts = large ? WIDE : PARTS, g = await openGame({ live: true, card: arg('--card'), size: { width: large ? wide[0] : 1920, height: large ? wide[1] : 1080, dsf: 1 }, over: kind === 'over' ? over : null, query: kind.endsWith('held') ? '&size=1' : '' });
  await g.run(watch(!large)); await sleep(1000 * parts.at(-1)[2] + 1000); const p = await g.run('__p'), end = await g.run('({crashed:range.flight.crashed,reason:range.flight.crashReason,up:Math.round(range.flight.position.y)})'), row = { kind, round: k, gpu: g.gpu, end, sizes: p.sizes, parts: {} };
  for (const [name, a, b] of parts) {
    const l = p.frames.filter(([t]) => t >= a && t < b).map(([, ms]) => ms).sort((x, y) => x - y), at = (q) => l[Math.min(l.length - 1, Math.floor(l.length * q))], spent = {};
    p.sizes.forEach(([t, s], i) => { const from = Math.max(a, t), to = Math.min(b, p.sizes[i + 1]?.[0] ?? 1e9); if (to > from) spent[s] = +((spent[s] || 0) + to - from).toFixed(1); });
    row.parts[name] = { fps: +(1000 * l.length / l.reduce((x, y) => x + y, 0)).toFixed(1), median: at(.5), p95: at(.95), longest: l.at(-1), late: l.filter((ms) => ms > 22).length, of: l.length, secondsAt: spent, below: +Object.entries(spent).reduce((n, [s, t]) => n + (+s < p.sizes[0][1] - .001 ? t : 0), 0).toFixed(1) };
  }
  console.log(kind, k, g.gpu, JSON.stringify(end)); for (const n in row.parts) console.log('  ', n.padEnd(9), JSON.stringify(row.parts[n])); console.log('   sizes, seconds since ENTER', JSON.stringify(row.sizes));
  report.push({ ...row, why: p.why, frames: p.frames }); writeFileSync(path.join(out, 'report.json'), JSON.stringify(report)); await g.close();
}
for (const row of report.filter((r) => r.kind !== 'held' && r.kind !== 'wide-held')) {
  const large = row.kind === 'wide', held = report.find((r) => r.round === row.round && r.kind === (large ? 'wide-held' : 'held')), full = row.sizes[0][1], share = (r, n) => r.parts[n].late / r.parts[n].of; console.log(`${row.kind} ${row.round} beside the same flight at a fixed size of 1, on ${row.gpu}`);
  for (const n in row.parts) { const a = row.parts[n], b = held?.parts[n]; console.log('  ', n.padEnd(9), `below full size ${a.below} s`.padEnd(28), `late ${a.late} of ${a.of}`.padEnd(20), b ? `held ${b.late} of ${b.of}`.padEnd(20) : '', `${a.fps} a second`, b ? `held ${b.fps}` : ''); }
  let good, said; if (row.end.crashed || held?.end.crashed) { good = false; said = 'the flight did not last'; } else if (large) {
    if (!held || share(held, 'settled') < .25) { console.log('NOT JUDGED: the card keeps up with the wide page, or there is no held run to say'); continue; }
    good = row.parts.settled.fps > 1.05 * held.parts.settled.fps && row.sizes.filter(([t]) => t > 60).length <= 4; said = 'a card that is behind settles at a smaller size and draws more for it';
  } else {
    if (held && share(held, 'flying') > .25) { console.log('NOT JUDGED: the card is behind without the busy spell'); continue; }
    const back = row.sizes.filter(([t]) => t > 65), late = back.length ? Math.max(0, +(back.at(-1)[0] - 72).toFixed(1)) : 0; if (row.kind === 'over') { console.log(`   last change of size ${late} s after the busy spell`); continue; }
    good = row.sizes.filter(([t]) => t < 65).length === 1 && row.sizes.at(-1)[1] === full && late < RECOVER; said = `full size through the take-off and the flying, and again for good ${late} s after the busy spell`;
  }
  if (!good) failed = true; console.log(good ? 'PASS' : 'FAIL', said);
}
process.exit(failed ? 1 : 0);
