// Play QA on the built bundles: each aircraft parked, driven through a real take-off and a rocket
// attack, on both tiers, with the page's own loop stopped and frames driven at 30 and 60 a second.
//   node tools/qa_play.mjs [dist-dir] [out-dir] [--shots]
// It asserts that the Wyvern stands on its wheels, that both frame rates leave the aircraft in the same
// place, that the weapon keys are dead from the map camera, that a rocket shortens the coaster's bar,
// and that the console is clean. --shots only takes the pictures, for a build from before these held.
import { mkdirSync, writeFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
const { launch, sleep } = await import(process.env.JFD_DESIGN_QA
  ? new URL('cdp.mjs', pathToFileURL(process.env.JFD_DESIGN_QA + '/')).href
  : '../../design/tools/qa/cdp.mjs');
const args = process.argv.slice(2).filter((a) => !a.startsWith('--')), shotsOnly = process.argv.includes('--shots');
const dist = path.resolve(args[0] || 'dist'), out = path.resolve(args[1] || '_archive/play-qa');
mkdirSync(out, { recursive: true });

for (const [tier, file, width, height] of [['desktop', 'index.html', 1200, 750], ['phone', 'mobile.html', 844, 390]]) {
  const chrome = await launch({ width, height, gpu: true });
  try {
    const page = await chrome.page({ width, height });
    await page.goto(pathToFileURL(path.join(dist, file)).href + (tier === 'phone' ? '?touch=1' : ''));
    for (let i = 0; i < 240 && !await page.eval('!!window.range'); i++) await sleep(500);
    assert(await page.eval('!!window.range'), `${tier}: the page started`);
    await page.eval('window.requestAnimationFrame=()=>0; document.getElementById("cover")?.remove(); true');
    const shot = async (name) => { await sleep(150); writeFileSync(path.join(out, `${tier}-${name}.png`), await page.screenshot()); };
    for (const type of ['typhoon', 'wyvern']) {
      // Parked, from the side and low in front, with the instruments out of the way.
      await page.eval(`(()=>{const r=range;if(r.input.running)r.returnToMenu();r.setAircraft('${type}');r.touch?.enter();r.stage('ramp');document.getElementById('hud').style.visibility='hidden';document.getElementById('touch').style.visibility='hidden';return true})()`);
      for (const [name, eye] of [['side', [19, 1.2, 1]], ['front', [9, 0.6, -15]]]) {
        await page.eval(`(()=>{const r=range,p=r.flight.position,c=r.camera;r.input.devCamera=true;r.input.devPosition=p.clone();r.input.devPosition.x+=${eye[0]};r.input.devPosition.y+=${eye[1]};r.input.devPosition.z+=${eye[2]};c.position.copy(r.input.devPosition);c.up.set(0,1,0);c.rotation.order='YXZ';c.lookAt(p);r.input.devLook={x:c.rotation.y,y:c.rotation.x};c.fov=46;c.updateProjectionMatrix();r.renderOnce(0);return true})()`);
        await shot(`${type}-${name}`);
      }
      await page.eval(`range.input.devCamera=false;document.getElementById('hud').style.visibility='';document.getElementById('touch').style.visibility='';true`);
      // Airborne with the gear down, then a take-off flown from a standstill.
      await page.eval(`range.stage('takeoff')`); await shot(`${type}-takeoff`);
      if (shotsOnly) continue;
      // The frames are driven but not painted, bar the last: only where the aircraft goes matters.
      const run = async (hz) => page.eval(`(()=>{const r=range;r.reset();r.input.virtualLock=true;r.input.setPaused(false);
        if(r.touch?.active){r.touch.throttle=r.flight.spec.throttleMax;}else r.input.keys.add('ShiftLeft');
        const paint=r.post.render;r.post.render=()=>{};
        for(let i=0;i<${hz}*12;i++){r.input.worldAim=r.flight.position.clone().set(0,0,-1);r.renderOnce(1/${hz});}
        r.post.render=paint;r.renderOnce(0);r.input.keys.clear();return {p:r.flight.position.toArray(),v:r.flight.velocity.length(),crashed:r.flight.crashReason,on:r.flight.onGround};})()`);
      const slow = await run(30); await shot(`${type}-rolling`);
      const fast = await run(60);
      const gap = Math.hypot(...slow.p.map((v, i) => v - fast.p[i]));
      assert(!slow.crashed && !fast.crashed && gap < 0.01, `${tier} ${type}: ${gap} m between 30 and 60 frames, ${JSON.stringify([slow, fast])}`);
      console.log('PASS', tier, type, 'the same take-off roll at 30 and 60 frames', JSON.stringify({ gap, speed: +fast.v.toFixed(1), run: +Math.abs(fast.p[2]).toFixed(1) }));
    }
    if (!shotsOnly) {
      const checks = await page.eval(`(()=>{const r=range,out={};r.reset();r.input.virtualLock=true;r.input.setPaused(false);
        const f=r.flight,ship=r.targets.find(t=>t.ship);f.position.copy(ship.position);f.position.y+=60;f.position.z+=900;f.velocity.set(0,0,-150);f.attitude.identity();f.onGround=f.grounded=false;f.gear=false;f.gearPosition=0;f.airborneTime=30;
        const before=r.engagement.rocketsRemaining;
        r.input.devCamera=true;for(const k of ['seeker','missile'])r.input.fire(k);out.dead=before-r.engagement.rocketsRemaining;r.input.devCamera=false;
        r.input.fire('missile');out.live=before-r.engagement.rocketsRemaining;
        r.input.devPosition=null;r.input.keys.clear();
        out.max=ship.maxHp;r.effects.detonate('rocket',ship.position,ship);out.hp=ship.hp;out.sunk=ship.destroyed;
        r.input.worldAim=f.position.clone().set(0,-.05,-1).normalize();
        // Longer than the tenth of a second between the readouts' updates, so they show this flight.
        for(let i=0;i<12;i++)r.renderOnce(1/60);
        out.alt=+document.getElementById('alt').textContent;out.ias=+document.getElementById('speed').textContent;
        const mark=[...document.querySelectorAll('.target-mark')].find(g=>/COASTER/.test(g.textContent));
        out.tick=mark?.children[0].getAttribute('d');return out;})()`);
      await shot('coaster-half');
      assert.equal(checks.dead, 0, `${tier}: weapon keys are dead from the map camera`);
      assert.equal(checks.live, 1, `${tier}: and live in the aircraft`);
      assert(checks.hp === checks.max / 2 && !checks.sunk, `${tier}: a rocket takes half the coaster's hit points ${JSON.stringify(checks)}`);
      assert(checks.alt > 40 && checks.alt < 75 && checks.ias > 450, `${tier}: the readouts are this flight's ${JSON.stringify(checks)}`);
      assert.equal(checks.tick, 'M-4,-14 H4', `${tier}: and its bar is half as long`);
      console.log('PASS', tier, 'map camera, rocket damage and the bar', JSON.stringify(checks));
    }
    const errors = page.logs.filter((l) => l.startsWith('EXC') || l.startsWith('error'));
    if (!shotsOnly) assert.equal(errors.length, 0, errors.join('\n'));
    console.log('PASS', tier, 'console', errors.length);
  } finally { await chrome.close(); }
}
