// The view after a hit, photographed in the built page: eight frames over the four seconds for a missile on each of
// the three aircraft, a Paveway on a range vehicle and a torpedo on the ship. The weapons are released and flown by
// the game itself with the key held down; only the start is placed.
//
//   node tools/qa_hit_camera.mjs --out DIR [--dist DIR] [--tier desktop|mobile] [--scenes mig,bear,...]
//
// Fails on a console error, a hold that is not four seconds, or a shader first built during a kill. Run it through
// the oracle, which sets JFD_DESIGN_QA.
import { mkdirSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import path from 'node:path';

const args = process.argv.slice(2);
const flag = (name, fallback = null) => { const i = args.indexOf(name); return i < 0 ? fallback : args[i + 1]; };
const out = path.resolve(flag('--out', 'out/hit-camera')), only = flag('--scenes')?.split(',');
mkdirSync(out, { recursive: true });
const { launch, sleep } = await import(process.env.JFD_DESIGN_QA
  ? pathToFileURL(path.join(process.env.JFD_DESIGN_QA, 'cdp.mjs')).href : new URL('../../design/tools/qa/cdp.mjs', import.meta.url).href);

// `hp` is set before the shot: the Tu-95 takes two missiles, so one of its two scenes starts it with one already in it.
const SCENES = {
  mig: { target: 0 }, bear: { target: 1, hp: 10 }, hind: { target: 2 }, 'bear-survives': { target: 1 },
  paveway: { ground: true }, torpedo: { ship: true },
  // The Mi-24 thrown down at once, so that it strikes inside the hold, over land and then over the bay.
  'strike-land': { target: 2, down: 50 }, 'strike-sea': { target: 2, down: 50, elapsed: 62 },
};
const TIMES = [0, .15, .45, .9, 1.5, 2.2, 3, 3.85];
const TIERS = {
  desktop: { page: 'index.html', size: { width: 1280, height: 720 }, options: {} },
  mobile: { page: 'mobile.html?touch=1', size: { width: 932, height: 430 }, options: { mobile: true } },
};
const HELPERS = `
window.__beat = window.requestAnimationFrame.bind(window); window.requestAnimationFrame = () => 0;
window.__paint = range.post.render;
window.__step = () => { range.post.render = () => {}; try { range.renderOnce(1 / 60); } finally { range.post.render = window.__paint; } };
window.__arm = (scene) => {
  const r = range, f = r.flight, V = r.camera.position.constructor, Q = f.attitude.constructor;
  if (r.input.running) r.returnToMenu();
  r.setAircraft(scene.ship ? 'wyvern' : 'typhoon'); r.touch?.enter(); r.stage('cloud'); r.input.devCamera = false; r.input.keys.clear();
  r.input.virtualLock = true; r.input.setPaused(false);
  const place = (position, direction, speed) => {
    f.position.copy(position); f.velocity.copy(direction).multiplyScalar(speed);
    f.attitude.setFromUnitVectors(new V(0, 0, -1), direction); r.input.worldAim = direction.clone();
    r.aircraft.update(1 / 60, f, r.camera, 0); r.aircraft.root.updateMatrixWorld(true); // the stores leave from the drawn mounts
  };
  // The phone's own caps release the weapon and are held; the desktop holds the key.
  const release = (cap, direct) => { if (r.touch) r.touch.fire(cap); else { direct(); r.input.keys.add('KeyU'); } };
  let t; if (scene.elapsed) r.engagement.elapsed = scene.elapsed;
  if (scene.ship) {
    t = r.targets.find((x) => x.ship); place(t.home.clone().add(new V(-330, 22, 6)), new V(1, 0, 0), 105); f.throttle = f.spool = .7;
    release('bomb', r.dropBomb); r.input.worldAim = new V(.6, .5, .6).normalize();
  } else if (scene.ground) {
    t = r.targets.find((x) => !x.ship); place(t.position.clone().add(new V(-1500, 700, 300)), new V(1, 0, -.2).normalize(), 190);
    Object.assign(r.engagement.laser, { active: true, target: t }); r.engagement.laser.point.copy(t.position).add(new V(0, 1, 0));
    release('bomb', r.dropBomb);
  } else {
    r.engagement.update(1 / 120, f, null);
    t = r.engagement.airTargets[scene.target]; if (scene.hp) t.hp = scene.hp;
    const along = t.velocity.clone().normalize();
    place(t.position.clone().addScaledVector(along, -1500).add(new V(0, 60, 0)), along, 240); f.throttle = f.spool = .9;
    Object.assign(r.engagement.seeker, { enabled: true, warm: 1, dwell: 1, target: t, locked: true });
    release('seeker', () => r.engagement.launch(f));
  }
  window.__weapon = r.effects.lastMunition; window.__target = t;
  if (!window.__weapon) throw new Error('nothing released: ' + r.engagement.notice);
  let steps = 0; while (!window.__weapon.expired && steps++ < 2400) window.__step();
  if (!window.__weapon.expired) throw new Error('the weapon never arrived');
  window.__held = 1 / 60; if (scene.down) t.fall.y = -scene.down;
  return { flownSeconds: steps / 60, struck: window.__weapon.strike?.target === t, destroyed: t.destroyed, following: !!r.followingMunition };
};
window.__to = (seconds) => {
  const r = range;
  while (window.__held < seconds - 1 / 120 && r.followingMunition) { window.__step(); window.__held += 1 / 60; }
  r.renderer.info.reset(); r.post.render(r.scene, r.camera, 40, r.effects.hitFlash);
  const t = window.__target, p = t.position.clone().project(r.camera);
  return { t: +window.__held.toFixed(2), metres: +r.camera.position.distanceTo(t.position).toFixed(1), fov: +r.camera.fov.toFixed(1), x: +p.x.toFixed(2), y: +p.y.toFixed(2),
    impacted: !!t.impacted, following: !!r.followingMunition, calls: r.renderer.info.render.calls };
};
window.__rest = () => { while (range.followingMunition && window.__held < 9) { window.__step(); window.__held += 1 / 60; } return +window.__held.toFixed(2); };
`;
const report = {}; let failed = false;
for (const [tier, spec] of Object.entries(TIERS)) {
  if (flag('--tier') && flag('--tier') !== tier) continue;
  const chrome = await launch({ ...spec.size, gpu: true, timeout: 180000 });
  try {
    const page = await chrome.page({ ...spec.size, ...spec.options });
    await page.goto(pathToFileURL(path.resolve(flag('--dist', 'dist'))).href + '/' + spec.page);
    for (let i = 0; i < 1600 && !await page.eval('!!window.range'); i++) await sleep(250);
    await page.eval(`${HELPERS} document.getElementById('cover')?.remove(); true`); // A frame asked for before that still runs, on the clock's time, and must be over before the first hold is counted.
    await page.screenshot(); await page.eval('new Promise((r) => { __beat(() => __beat(() => r(true))); setTimeout(() => r(false), 3000); })'); await sleep(300);
    report[tier] = {};
    const safely = (code) => page.eval(`(()=>{try{return ${code};}catch(e){return {error:String(e&&e.stack||e)};}})()`);
    for (const [name, scene] of Object.entries(SCENES)) {
      if (only && !only.includes(name)) continue;
      const start = await safely(`window.__arm(${JSON.stringify(scene)})`), frames = [];
      const built = await page.eval('range.renderer.info.programs.length');
      if (!start.error) for (const [i, time] of TIMES.entries()) {
        frames.push(await safely(`window.__to(${time || 1 / 60})`)); await sleep(100);
        writeFileSync(path.join(out, `${tier}-${name}-${i}.png`), await page.screenshot());
      }
      const seconds = start.error ? 0 : await page.eval('window.__rest()'), late = await page.eval('range.renderer.info.programs.length') - built;
      const wrong = start.error || frames.some((f) => f.error) || !start.struck || !start.following || Math.abs(seconds - 4) > .04 || late > 0;
      if (wrong) failed = true;
      report[tier][name] = { start, frames, seconds, late };
      console.log(wrong ? 'FAIL' : 'ok', tier, name, JSON.stringify(report[tier][name]));
    }
    const errors = page.logs.filter((l) => l.startsWith('EXC') || l.startsWith('error'));
    if (errors.length) { failed = true; console.log('FAIL console', tier, errors.slice(0, 4).join('\n')); }
  } finally { await chrome.close(); }
}
writeFileSync(path.join(out, 'frames.json'), JSON.stringify(report, null, 1));
console.log(failed ? 'FAIL the hit camera in the built page' : 'PASS the hit camera in the built page');
process.exit(failed ? 1 : 0);
