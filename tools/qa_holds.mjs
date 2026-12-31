// Whole holds of the hit camera in the rebuilt game's page, frame by frame: from just before the hit until the view goes back, for each
// kind of target and for two misses. Every weapon is released by the game and flown by it; only the start is placed.
//   node tools/qa_holds.mjs --out DIR [--tier desktop|phone] [--scenes a,b] [--hz 30] [--over DIR, an earlier version's files] [--angle d3d11|swiftshader]
// Browser job. Fails on an eye that moves after it has stopped, a target outside the middle half of the picture, a hold of the wrong length,
// a lens that opens again, a picture started afresh as the eye stops or after it, a shader first built in it, or a console error. How it looks is judged from tools/hold_sheet.py.
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { openGame } from './game_page.mjs';

const args = process.argv.slice(2), flag = (n, d = null) => { const i = args.indexOf(n); return i < 0 ? d : args[i + 1]; };
const phone = flag('--tier') === 'phone', hz = +flag('--hz', 60), out = path.resolve(flag('--out', 'out/holds')), only = flag('--scenes')?.split(','); mkdirSync(out, { recursive: true });
// `off` is the angle of the shot from the target's tail, in degrees; `hp` what it has left before the hit.
const SCENES = {
  'mig-chase': { air: 0, off: 0 }, 'mig-crossing': { air: 0, off: 90 }, 'mig-crossing-back': { air: 0, off: -80 }, 'mig-head-on': { air: 0, off: 178 }, 'mig-quarter-on': { air: 0, off: 145 },
  'bear-killed': { air: 1, off: 25, hp: 10 }, 'bear-hurt': { air: 1, off: 25, lives: true }, 'bear-hurt-head-on': { air: 1, off: 165, lives: true }, hind: { air: 2, off: 20 }, 'hind-crossing': { air: 2, off: 100 },
  ship: { bomb: 'ship' }, vehicle: { bomb: 'pad' }, 'miss-land': { bomb: 'pad', wide: true }, 'miss-sea': { stray: [3400, -4300] },
};
const TIMES = [.02, .1, .2, .3, .4, .55, .7, .9, 1.15, 1.45, 1.8, 2.2, 2.6, 3, 3.45, 3.95];
const HELPERS = `
var r = range, f = r.flight, V = r.camera.position.constructor;
// A picture taken with the clock stopped is not a frame of the flight, so the view's memory of the last one is put back.
window.__draw = () => { const seen = r.view.seen; r.view.draw({ dt: 0, elapsed: 100, flight: f, camera: r.camera, stepped: false, lag: 0, hitFlash: 0 }); r.view.seen = seen; };
var place = (p, d, speed) => { f.position.copy(p); f.velocity.copy(d).multiplyScalar(speed); f.attitude.setFromUnitVectors(new V(0, 0, -1), d); r.input.worldAim = d.clone(); r.aircraft.update(0, f); };
window.__cuts = 0; { const cut = r.view.picture.cut; r.view.picture.cut = () => { window.__cuts++; cut(); }; }
window.__arm = (s) => {
  if (r.input.running) r.returnToMenu(); r.touch?.enter(); r.stage('cloud'); r.input.devCamera = false; r.input.keys.clear(); r.input.virtualLock = true; r.input.setPaused(false);
  const E = r.engagement; E.update(1 / 120, f, null);
  const release = (cap, direct) => { if (r.touch) r.touch.fire(cap); else { direct(); r.input.keys.add('KeyU'); } };
  let t = window.__target = null;
  if (s.bomb) {
    t = r.targets.find((x) => !!x.ship === (s.bomb === 'ship')); place(t.position.clone().add(new V(-1500, 700, 300)), new V(1, 0, -.2).normalize(), 190); for (let i = 0; i < 20; i++) r.renderOnce(1 / 60);
    if (!s.wide) { Object.assign(E.laser, { active: true, target: t }); E.laser.point.copy(t.position).add(new V(0, 1, 0)); } else E.designate = () => {}; // the one button marks what is ahead, and this bomb is to miss
    release('bomb', r.dropBomb); delete E.designate;
  } else {
    t = E.airTargets[s.air ?? 0]; const u = t.velocity.clone(), along = u.clone().setY(0).normalize().applyAxisAngle(new V(0, 1, 0), (s.off || 0) * Math.PI / 180), start = new V();
    const away = s.off > 120 || s.off < -120 ? 3 : 4.2; start.copy(t.position).addScaledVector(u, away).addScaledVector(along, s.off ? -1700 : -2300).add(new V(0, 50, 0));
    if (s.stray) { along.set(.75, -.45, -.5).normalize(); start.set(s.stray[0], -82.6, s.stray[1]).addScaledVector(along, -2200); }
    if (s.hp) t.hp = s.hp; place(start, along, 240); f.throttle = f.spool = .9;
    Object.assign(E.seeker, { enabled: true, warm: 1, dwell: 1, target: t, locked: true }); release('seeker', () => E.launch(f));
    if (s.stray) r.effects.lastMunition.target = null;
  }
  window.__weapon = r.effects.lastMunition; if (!window.__weapon) throw new Error('nothing released: ' + E.notice); window.__target = s.wide || s.stray ? null : t; window.__floor = s.wide ? t.position.y : null;
  window.__paused = 0; window.__held = 0; window.__log = []; window.__stop = null; return true;
};
window.__near = () => { const w = __weapon, at = __target ? __target.position : null, d = at ? w.position.distanceTo(at) : 1e9, down = w.velocity.y < 0 ? (w.position.y - (__floor ?? -82.6)) / -w.velocity.y : 1e9; return w.expired || d < 330 || down < .6; };
window.__step = () => {
  if (!r.touch) r.input.keys.add('KeyU'); if (r.input.paused) { window.__paused = (window.__paused || 0) + 1; r.input.setPaused(false); }
  r.renderOnce(1 / ${hz}); const w = __weapon; if (!w.expired) return; if (!r.followingMunition) return;
  __held += 1 / ${hz}; const c = r.camera; let move = 0; if (__held >= .45) { __stop ||= c.position.clone(); move = c.position.distanceTo(__stop); }
  const at = (__target ? __target.position : w.strike.position), p = at.clone().project(c);
  __log.push([+__held.toFixed(3), +move.toFixed(3), +Math.max(Math.abs(p.x), Math.abs(p.y)).toFixed(3), +c.fov.toFixed(2), +c.position.distanceTo(at).toFixed(1), __cuts]);
};
window.__to = (t) => { while (__held < t - 1 / ${hz * 2} && (!__weapon.expired || r.followingMunition)) __step(); return __say(); };
window.__say = () => { const l = __log[__log.length - 1] || []; return { t: +__held.toFixed(2), off: l[2], fov: l[3], metres: l[4], following: !!r.followingMunition }; };
true`;
const g = await openGame({ phone, angle: flag('--angle', 'd3d11'), over: flag('--over') }), report = { gpu: g.gpu, tier: phone ? 'phone' : 'desktop', scenes: {} }; let failed = false;
const fail = (...said) => { failed = true; console.log('FAIL', ...said); }; await g.run(HELPERS); console.log(g.gpu);
// Half the canvas's size is enough to judge by, and quicker to send.
const shot = async (file) => { const [value, data] = await g.run(`(()=>{__draw();const from=r.renderer.domElement,c=window.__small||=document.createElement('canvas');c.width=960;c.height=Math.round(960*from.height/from.width);c.getContext('2d').drawImage(from,0,0,c.width,c.height);return [__say(),c.toDataURL('image/jpeg',.9)]})()`); writeFileSync(path.join(out, file), Buffer.from(data.split(',')[1], 'base64')); return value; };
// The land arrives on the page's own time and the clock is held here, so each picture is given a moment for it.
const settle = async (n = 3) => { for (let i = 0; i < n; i++) { await g.run('(()=>{__draw();__draw();return 1})()'); await new Promise((d) => setTimeout(d, 60)); } };
for (const [name, s] of Object.entries(SCENES)) {
  if (only && !only.includes(name)) continue; const frames = [];
  try {
    await g.run(`__arm(${JSON.stringify(s)})`); await g.run('(()=>{let n=0;while(!__near()&&n++<2400)__step();__cuts=0;return 1})()'); await settle(20);
    for (let k = 0; k < 30 && !await g.run('!!__weapon.expired'); k++) { const file = `${name}-a${String(k).padStart(2, '0')}.jpg`; frames.push({ file, ...await shot(file), before: true }); await g.run('(()=>{for(let i=0;i<5&&!__weapon.expired;i++)__step();return 1})()'); }
    const built = await g.run('(()=>{window.__built=new Set(r.renderer.info.programs);return 1})()'), limit = s.wide || s.stray ? 1 : 4;
    for (const [i, t] of TIMES.entries()) { if (t > limit) break; await g.run(`(()=>{__to(${t});return 1})()`); await settle(2); const file = `${name}-h${String(i).padStart(2, '0')}.jpg`; frames.push({ file, ...await shot(file) }); }
    const end = await g.run('(()=>{let n=0;while(r.followingMunition&&n++<600)__step();return {held:__held,paused:__paused,log:__log,hit:__weapon.strike?.target?.name??(__weapon.strike?.target?"ground":null),mine:__target?__weapon.strike?.target===__target:!__weapon.strike?.target,dead:!!__target?.destroyed}})()');
    const late = built && await g.run('r.renderer.info.programs.filter(p=>!__built.has(p)).length'), moved = Math.max(...end.log.map((l) => l[1])), off = Math.max(...end.log.map((l) => l[2])), cuts = Math.max(...end.log.map((l) => l[5]));
    let opened = 0, least = 1e9; if (s.air != null) for (const l of end.log) { least = Math.min(least, l[3]); opened = Math.max(opened, l[3] / least - 1); }
    if (opened > .02) fail(name, `the lens opened again by ${(opened * 100).toFixed(0)} per cent`);
    if (!end.mine || (!s.lives && !!__dead(s) !== end.dead)) fail(name, `it hit ${end.hit}, destroyed ${end.dead}`);
    if (Math.abs(end.held - limit) > .05) fail(name, `held ${end.held.toFixed(2)} s`); if (moved > .05) fail(name, `the eye moved ${moved} m after it stopped`); if (off > .5) fail(name, `the target went ${off} off the middle`); if (cuts) fail(name, `the picture started afresh ${cuts} times`); if (late) fail(name, `${late} shaders built late`);
    report.scenes[name] = { frames, moved, off, cuts, late, held: +end.held.toFixed(2), log: end.log }; console.log(name, JSON.stringify({ moved, off, cuts, late, opened: +opened.toFixed(3), held: +end.held.toFixed(2), paused: end.paused, dead: end.dead, lens: end.log.filter((l, i) => i % 24 === 0).map((l) => [l[0], l[3], l[4]]) }));
  } catch (e) { fail(name, String(e.stack || e).slice(0, 600)); }
  writeFileSync(path.join(out, 'report.json'), JSON.stringify(report));
}
function __dead(s) { return !(s.wide || s.stray); }
const errors = [...new Set(g.logs.filter((l) => /^(error|assert)/.test(l)))].concat(g.missing); if (errors.length) fail('console', errors.slice(0, 6).join('\n')); await g.close();
console.log(failed ? 'FAIL the holds' : 'PASS the holds'); process.exit(failed ? 1 : 0);
