// A new version goes up while the game is open: every file of the old one is taken away under a page in flight, which is the worst it can meet.
// It must ask for little, say so once, fly on, and keep the ground it had through a lost view.
//   node tools/release.mjs && node tools/qa_moved.mjs --out DIR [--site dist/site] [--angle d3d11|swiftshader]
// Browser job, about five minutes. The files are put back at the end.
import { existsSync, mkdirSync, renameSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { openGame } from './game_page.mjs';

const flag = (n, d = null) => { const i = process.argv.indexOf(n); return i < 0 ? d : process.argv[i + 1]; }, out = path.resolve(flag('--out', 'out/moved')), site = path.resolve(flag('--site', 'dist/site')), game = path.join(site, 'game'), away = path.join(site, '..', 'game-away'), sleep = (ms) => new Promise((r) => setTimeout(r, ms));
mkdirSync(out, { recursive: true }); let failed = 0; const check = (name, ok, data = {}) => { if (!ok) failed++; console.log(ok ? 'PASS' : 'FAIL', name, JSON.stringify(data).slice(0, 900)); }, back = () => { if (existsSync(away)) renameSync(away, game); }; back();
setTimeout(() => { console.log('FAIL no end after 20 minutes'); back(); process.exit(1); }, 1200000).unref();
const PLACES = [[0, 300, -3000], [6000, 400, -2000], [9000, 500, 2000], [-5000, 300, -6000], [2000, 300, 3000]];
for (const phone of [true, false]) {
  const level = phone ? 'phone' : 'desktop'; let g;
  try {
    g = await openGame({ phone, angle: flag('--angle', 'd3d11'), live: true, site, at: '/', query: phone ? '' : '&touch=0' });
    const shot = async (n) => { const { data } = await g.send('Page.captureScreenshot', { format: 'png' }); writeFileSync(path.join(out, `${level}-${n}.png`), Buffer.from(data, 'base64')); };
    const [x, y] = await g.run("(()=>{const b=document.getElementById('start').getBoundingClientRect();return[b.left+b.width/2,b.top+b.height/2]})()");
    if (phone) { await g.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] }); await g.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); } else { const click = async (x, y) => { for (const type of ['mousePressed', 'mouseReleased']) await g.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1 }); await sleep(1000); }; await click(x, y); for (let k = 0; k < 5 && !await g.run('!!document.pointerLockElement'); k++) await click(g.size.width / 2, g.size.height * .8); }
    await sleep(2000); check(`${level}: it is being flown`, await g.run('range.input.running&&!range.paused&&range.input.locked')); const go = (p) => g.run(`(()=>{const f=range.flight;f.position.set(${p});f.velocity.set(0,0,-150);f.onGround=false;f.crashed=false;return true})()`);
    // What is said, each time it is said.
    await g.run("(()=>{const e=range.engagement,m=e.message;window.__said=[];e.message=function(t){window.__said.push(t);return m.call(this,t)};return true})()");
    renameSync(game, away); const from = g.missing.length, seen = []; let pictured = false;
    for (const p of PLACES) { await go(p); for (let k = 0; k < 16; k++) { await sleep(500); if (!pictured && await g.run("window.__said.some(t=>t.startsWith('NEW VERSION'))&&range.engagement.noticeTime>1")) { await shot('said'); pictured = true; } } seen.push(g.missing.length - from); }
    const now = await g.run("({drawn:range.view.picture.land.drawn.length,settled:range.view.picture.land.settled,outdated:range.view.outdated,said:window.__said.filter(t=>t.startsWith('NEW VERSION')).length,frame:range.renderer.info.render.frame})");
    check(`${level}: next to nothing is asked for once the files are gone`, seen.at(-1) > 0 && seen.at(-1) <= 60, { refusedAfterEachPlace: seen }); check(`${level}: the player is told, once`, now.outdated && now.said === 1 && pictured, now); check(`${level}: the ground it has is drawn`, now.drawn > 0, now);
    await go(PLACES[0]); await sleep(1500); const before = g.missing.length, had = await g.run('range.view.picture.land.drawn.length');
    await g.run("(()=>{const e=range.renderer.getContext().getExtension('WEBGL_lose_context');e.loseContext();setTimeout(()=>e.restoreContext(),500);return true})()"); await sleep(25000); await shot('restored');
    const then = await g.run("({lost:range.contextLost,drawn:range.view.picture.land.drawn.length,status:document.getElementById('status').innerText,frame:range.renderer.info.render.frame})"); check(`${level}: a lost view comes back with its ground, and asks for little`, !then.lost && then.drawn > 0 && g.missing.length - before <= 30, { had, ...then, refused: g.missing.length - before });
    const errors = g.logs.filter((l) => /^error/.test(l) && !/Failed to load resource/.test(l)); check(`${level}: no error`, !errors.length, errors.slice(0, 3));
  } catch (error) { check(level, false, { error: String(error.stack || error).slice(0, 700) }); }
  back(); await g?.close();
}
console.log(failed ? `FAIL ${failed}` : 'PASS a page left open over a release'); process.exit(failed ? 1 : 0);
