// The fight in the rebuilt game's page: each aircraft near and far, the weapons as the player and the weapon camera see them, every
// kind of burst, and whole kills held by the hit camera, frame by frame. The weapons are released and flown by the game itself; only the start is placed.
//   node tools/qa_fight.mjs --out DIR [--tier desktop|phone] [--scenes a,b] [--angle d3d11|swiftshader] [--time] [--off] [--idle] [--over DIR, an earlier version's files] [--break smoke]
// Browser job. Fails on a console error, a weapon that is not drawn, smoke whose picture is not there when the game can be entered, a hold that is not four seconds, or a shader first built in flight.
// `--off` leaves the fight out of the page, `--idle` never fires and `--break smoke` sends smoke with an empty picture, and all three must fail.
// `--time` draws one moment of each scene over and over with the fight shown and hidden by turns, and says what it adds in milliseconds.
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { openGame } from './game_page.mjs';

const args = process.argv.slice(2), flag = (n, d = null) => { const i = args.indexOf(n); return i < 0 ? d : args[i + 1]; };
const out = path.resolve(flag('--out', 'out/fight')), only = flag('--scenes')?.split(','), phone = flag('--tier') === 'phone', timing = args.includes('--time'); mkdirSync(out, { recursive: true });
const screen = flag('--screen')?.split('x').map(Number);   // the phone's screen, where not the usual one
const HOLD = [0, .1, .25, .5, .9, 1.4, 2.0, 2.7, 3.3, 3.9], HARD = 12; // levels of brightness between neighbouring pixels
const SCENES = {
  mig: { look: 0, off: [-9, 2.2, -11], far: 260 }, bear: { look: 1, off: [-36, 9, -46], far: 900 }, hind: { look: 2, off: [-13, 3, -15], far: 420 }, coaster: { place: 'ship', off: [-55, 16, -50] }, range: { place: 'pad', off: [12, 4.5, 9] },
  gun: { gun: true }, launch: { launch: true }, missile: { kill: 0, follow: [.4, 1.2, 2.2] },
  'kill-mig': { kill: 0, hold: true }, 'kill-bear': { kill: 1, hp: 10, hold: true }, 'kill-hind': { kill: 2, hold: true }, 'hurt-bear': { hurt: 1, off: [-60, 12, 70] },
  brimstone: { bomb: 'pad', follow: [.2, 1.5, 3], hold: true }, 'follow-light': { bomb: 'pad', lights: true }, 'bomb-ship': { bomb: 'ship', hold: true }, 'bomb-sea': { burst: 'sea', off: [-70, 14, 60] }, 'bomb-land': { burst: 'land', off: [-60, 12, 50] },
  'strike-land': { kill: 2, down: 50, hold: true }, 'strike-sea': { kill: 2, down: 50, elapsed: 62, hold: true }, burnt: { burnt: true, off: [17, 6, 13] }, crash: { crash: [-900, 160, -2900] }, 'crash-sea': { crash: [3400, 60, -3500] }, takeoff: { ramp: true },
  belly: { slide: [11.3, false, 0], off: [-13, 3.2, 11] }, 'belly-grass': { slide: [150, false, 0], off: [-13, 3.2, 11] }, tip: { slide: [11.3, true, 26], off: [11, 2.6, 13] }, 'wheels-grass': { slide: [150, true, 0], off: [-13, 3.2, 11] },  relit: { kill: 0, relight: true, hold: true },
};
const HELPERS = `
var r = range, f = r.flight, V = r.camera.position.constructor, F = r.view.fight;
window.__step = (n = 1) => { for (let i = 0; i < n; i++) { if (window.__watch) window.__watch(); r.renderOnce(1 / 60); } return true; };
window.__watch = null;
window.__draw = () => r.view.draw({ dt: 0, elapsed: 100, flight: f, camera: r.camera, stepped: false, lag: 0, hitFlash: 0 });
var place = (p, d, speed) => { f.position.copy(p); f.velocity.copy(d).multiplyScalar(speed); f.attitude.setFromUnitVectors(new V(0, 0, -1), d); r.input.worldAim = d.clone(); r.aircraft.update(0, f); };
// The free camera, kept beside something as it moves.
var beside = (at, off, turn = null) => { window.__watch = () => { const o = new V(...off); if (turn) o.applyQuaternion(turn()); const p = at().clone().add(o); p.y = Math.max(p.y, -74); const d = at().clone().sub(p).normalize(); r.input.devCamera = true; (r.input.devPosition ||= new V()).copy(p); r.input.devLook = { x: Math.atan2(-d.x, -d.z), y: Math.asin(d.y) }; }; };
window.__arm = (s) => {
  window.__watch = null; if (r.input.running) r.returnToMenu(); r.touch?.enter(); r.stage(s.ramp ? 'takeoff' : 'cloud'); r.input.devCamera = false; r.input.devPosition = null; r.input.keys.clear(); r.input.gunHeld = false; r.input.virtualLock = true; r.input.setPaused(false);
  const E = r.engagement, air = E.airTargets, pad = r.targets.find((t) => !t.ship), ship = r.targets.find((t) => t.ship); if (s.elapsed) E.elapsed = s.elapsed;
  E.salvo = false; E.agm = 0;   // a scene fires at a named target
  E.update(1 / 120, f, null); window.__weapon = null; window.__target = null;
  const release = (cap, direct) => { if (r.touch) r.touch.fire(cap); else { direct(); r.input.keys.add('KeyU'); } };
  if (s.look != null || s.hurt != null) { const t = window.__target = air[s.look ?? s.hurt]; place(t.position.clone().add(new V(2500, 300, 2500)), new V(0, 0, -1), 200); if (s.hurt != null) t.hp = t.maxHp * .4; beside(() => t.mesh.position, s.off, () => t.mesh.quaternion); __step(s.hurt != null ? 200 : 40); return { name: t.name }; }
  if (s.place) { const t = window.__target = s.place === 'ship' ? ship : pad; place(t.position.clone().add(new V(1500, 700, 1500)), new V(0, 0, -1), 200); beside(() => t.mesh.position.clone().add(new V(0, 1, 0)), s.off); __step(90); return {}; }
  if (s.gun) { place(new V(-2200, 420, 900), new V(-.1, -.03, -1).normalize(), 210); f.throttle = f.spool = .8; __step(30); if (!s.idle) { r.input.gunHeld = true; r.input.keys.add('Space'); } return {}; }
  if (s.burst) { const p = s.burst === 'sea' ? new V(3400, -82.6, -4300) : new V(-1000, 0, -4120); place(p.clone().add(new V(1500, 700, 1500)), new V(0, 0, -1), 200); beside(() => p.clone().add(new V(0, 12, 0)), s.off); __step(90); window.__fire = () => { r.detonate('brimstone', p.clone()); return true; }; return {}; }
  if (s.burnt) { window.__target = pad; place(pad.position.clone().add(new V(1500, 700, 1500)), new V(0, 0, -1), 200); beside(() => pad.position.clone().add(new V(0, 3, 0)), s.off); __step(60); r.detonate('brimstone', pad.position.clone()); return {}; }
  if (s.crash) { place(new V(...s.crash), new V(0, -.3, -1).normalize(), 250); beside(() => f.position.clone(), [-34, 14, 30]); return {}; }
  // An arrival on the runway or the grass beside it, a moment before it touches.
  if (s.slide) { const [x, gear, bank] = s.slide; place(new V(x, bank ? 3.1 : gear ? 1.9 : 1.2, -700), new V(0, 0, -1), 72); f.velocity.y = -2.5; f.attitude.setFromEuler(new r.camera.rotation.constructor(.06, 0, -bank * Math.PI / 180, 'YXZ')); f.gear = gear; f.gearPosition = gear ? 1 : 0; f.onGround = f.grounded = f.landed = false; f.airborneTime = 60; f.throttle = f.spool = 0; if (r.touch) r.touch.throttle = 0; f.legs.forEach((l) => { l.contact = false; }); r.input.worldAim = null; beside(() => f.position.clone(), s.off); return {}; }
  if (s.ramp) return {};
  if (s.bomb) { const t = window.__target = s.bomb === 'ship' ? ship : pad; place(t.position.clone().add(new V(-1500, 700, 300)), new V(1, 0, -.2).normalize(), 190); __step(20); E.chosen = t; E.seek(f); if (s.first) r.dropBomb(); if (!s.idle) release('bomb', r.dropBomb); }
  else {
    const t = window.__target = air[s.kill ?? 0], along = () => t.velocity.clone().normalize(), behind = () => place(t.position.clone().addScaledVector(along(), -1500).add(new V(0, 60, 0)), along(), 240); if (s.hp) t.hp = s.hp; behind(); f.throttle = f.spool = .9; __step(20); behind();
    Object.assign(E.seeker, { enabled: true, warm: 1, dwell: 1, target: t, locked: true }); if (s.idle) return {}; if (s.launch) E.launch(f); else release('seeker', () => E.launch(f));
  }
  window.__weapon = r.effects.lastMunition; if (!window.__weapon && !s.idle) throw new Error('nothing released: ' + E.notice); window.__down = s.down; return {};
};
// Rounds as they are drawn, by their colour and their length; whatever the lamps and sparks add is not counted.
window.__rounds = () => { if (!F.glints) return 0; const { tint, tail } = F.glints.at; let n = 0; for (let i = 0; i < F.glints.geometry.instanceCount; i++) if (tint.array[i * 4] > 2.5 && Math.hypot(tail.array[i * 4], tail.array[i * 4 + 1], tail.array[i * 4 + 2]) > 5) n++; return n; };
// The engines' two lights by themselves, with nothing solid before them, over a grey about as bright as the land at dusk: a large
// step in brightness between two neighbouring pixels is a hard edge in the light. Nothing else in the picture can make one here.
window.__lights = async () => {
  const T = await import('/vendor/three.module.js'), gl = r.renderer, E = r.view.picture.jet.engines, size = gl.getDrawingBufferSize(new T.Vector2()), w = size.x, h = size.y;
  const far = new T.DataTexture(new Float32Array(w * h).fill(1e5), w, h, T.RedFormat, T.FloatType), to = new T.WebGLRenderTarget(w, h, { type: T.FloatType }); far.needsUpdate = true;
  const was = gl.getClearColor(new T.Color()), alpha = gl.getClearAlpha(), auto = gl.autoClear, target = gl.getRenderTarget(), px = new Float32Array(w * h * 4);
  E.behind(far, r.camera); gl.setRenderTarget(to); gl.setClearColor(new T.Color(.03, .03, .03), 1); gl.clear(); gl.autoClear = false; gl.render(E.group, r.camera); gl.readRenderTargetPixels(to, 0, 0, w, h, px);
  gl.autoClear = auto; gl.setRenderTarget(target); gl.setClearColor(was, alpha); to.dispose(); far.dispose();
  const seen = (v) => 255 * Math.pow(v / (1 + v), 1 / 2.2), lum = new Float32Array(w * h), ground = seen(.03); for (let i = 0; i < w * h; i++) lum[i] = seen(Math.max(px[i * 4], px[i * 4 + 1], px[i * 4 + 2]));
  let step = 0, edge = 0, lit = 0; for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i++) { const v = lum[i], d = Math.max(x + 1 < w ? Math.abs(lum[i + 1] - v) : 0, y + 1 < h ? Math.abs(lum[i + w] - v) : 0); if (v > ground + 3) lit++; if (d > step) step = d; if (d > 8) edge++; }
  return { step: +step.toFixed(1), edge, lit: +(lit / (w * h)).toFixed(3) };
};
window.__cuts = 0; { const cut = r.view.picture.cut; r.view.picture.cut = () => { window.__cuts++; cut(); }; }
window.__say = () => { const t = window.__target, fired = r.effects.shots.length, cuts = window.__cuts; window.__cuts = 0; return { fired, rounds: __rounds(), bombs: F.bodies?.bombs.filter((o) => o.visible).length || 0, missiles: F.bodies?.missiles.filter((o) => o.visible).length || 0, cuts, smoke: F.smoke?.geometry.instanceCount, flames: F.flames?.geometry.instanceCount, glints: F.glints?.geometry.instanceCount, level: t && F.enemies?.[t.route?.asset]?.shown, calls: r.renderer.info.render.calls, metres: t && +r.camera.position.distanceTo(t.position).toFixed(1), fov: +r.camera.fov.toFixed(1), following: !!r.followingMunition }; };
true`;
const g = await openGame({ phone, size: screen ? { width: screen[0], height: screen[1], dsf: 1.5 } : null, over: flag('--over'), angle: flag('--angle', 'd3d11'), query: args.includes('--off') ? '&fight=off' : '', rewrite: flag('--break') === 'smoke' ? (file, text) => { if (!file.endsWith('picture/blast.js')) return text; const cut = 'createImageBitmap(await r.blob(), '; if (!text.includes(cut)) throw new Error('nothing was broken'); return text.replace(cut, cut + '0, 0, 1, 1, '); } : null }); const report = { gpu: g.gpu, tier: phone ? 'phone' : 'desktop', scenes: {}, times: {} }; let failed = false; const fail = (...said) => { failed = true; console.log('FAIL', ...said); };
console.log(g.gpu); await g.run(HELPERS);
// Puffs can be counted and still show nothing, so the picture they are cut from is asked for as well, before anything else is done.
if (!args.includes('--off')) { report.smoke = await g.run('(()=>{const u=F.smoke.mesh.material.uniforms,b=r.view.picture.blasts.mesh.material.uniforms;return [u.a.value,u.b.value,b.a.value,b.b.value].map((t)=>t?.image?.width||0)})()'); console.log('smoke pictures, pixels across', report.smoke.join()); if (report.smoke.slice(2).some((w) => w < 64)) fail('smoke', 'its picture is not there when the game can be entered'); }
const total = Object.values(g.bytes).reduce((a, b) => a + b, 0), ours = Object.entries(g.bytes).filter(([n]) => /assets.enemies|rebuild.game.data|game.(fight|smoke|enemies|bodies|library).js|assets.library/.test(n)); report.bytes = { total, fight: ours.reduce((a, [, b]) => a + b, 0), files: Object.fromEntries(ours) };
report.textureMB = await g.run('+(range.view.picture.textures.filter(t=>/^(mig15|mi24|tu95)_/.test(t[0])).reduce((n,t)=>n+t[1],0)/1048576).toFixed(1)'); console.log('bytes', total, 'fight', report.bytes.fight, 'texture MB', report.textureMB);
// Milliseconds with the picture shown and hidden, by turns, at one moment of the scene.
const TIMER = `(()=>{const gl=r.renderer.getContext(),of={on:[],off:[]},p=new Uint8Array(4);let c=100;
const one=()=>{const t=performance.now();r.view.draw({dt:1/60,elapsed:c+=1/60,flight:f,camera:r.camera,stepped:false,lag:0,hitFlash:0});gl.readPixels(0,0,1,1,gl.RGBA,gl.UNSIGNED_BYTE,p);return performance.now()-t};
for(let k=0;k<8;k++)for(const w of k%2?['on','off']:['off','on']){F.off=w==='off';for(let i=0;i<16;i++){const t=one();if(i>3)of[w].push(t)}}F.off=false;one();
const q=(a,s)=>+a.sort((x,y)=>x-y)[Math.floor(a.length*s)].toFixed(2);return{on:[q(of.on,.5),q(of.on,.95)],off:[q(of.off,.5),q(of.off,.95)],adds:+(q(of.on,.5)-q(of.off,.5)).toFixed(2),adds95:+(q(of.on,.95)-q(of.off,.95)).toFixed(2)}})()`;
// The land arrives as the camera asks for it, and a staged view asks for all of it at once: it is given the time, with the clock stopped.
const settle = async () => { let last = -1, same = 0; for (let i = 0; i < 60 && same < 6; i++) { const n = await g.run('(()=>{for(let i=0;i<3;i++)__draw();return r.renderer.info.memory.textures*1e5+r.renderer.info.memory.geometries})()'); same = n === last ? same + 1 : 0; last = n; await new Promise((d) => setTimeout(d, 90)); } };
const time = async (name) => { if (!timing) return; report.times[name] = await g.run(TIMER); console.log('time', name, JSON.stringify(report.times[name])); };
for (const [name, s] of Object.entries(SCENES)) {
  if (only && !only.includes(name)) continue; const frames = report.scenes[name] = [], built = await g.run('(()=>{window.__built=new Set(range.renderer.info.programs);return 1})()');
  const snap = async (k, code, still = false) => { if (still) { await g.run(`(()=>{${code};return 1})()`); await settle(); code = '__draw()'; } const v = await g.shot(path.join(out, `${name}-${k}.jpg`), `(()=>{${code};return __say()})()`); frames.push({ k, ...v }); return v; };
  try {
    await g.run(`__arm(${JSON.stringify({ ...s, idle: args.includes('--idle') })})`);
    // The graphics card loses everything in flight, gets it back, and the kill that follows must look as it did.
    if (s.relight) { await g.run(`(()=>{const paint=(f)=>setTimeout(()=>f(performance.now()),16);window.requestAnimationFrame=(f)=>f.name==='loop'?0:paint(f);window.__ext=r.renderer.getContext().getExtension('WEBGL_lose_context');__ext.loseContext();return 1})()`); await new Promise((d) => setTimeout(d, 1500)); await g.run('__ext.restoreContext()'); for (let i = 0; i < 240 && (await g.run('r.contextLost') || !await g.run(`/PAUSED/i.test(document.getElementById('status').innerText)`)); i++) await new Promise((d) => setTimeout(d, 250)); console.log('relit:', await g.run(`document.getElementById('status').innerText`)); await g.run('r.input.virtualLock=true;r.input.setPaused(false);if(!r.touch)r.input.keys.add("KeyU");1'); }
    if (s.look != null) {
      await snap('near', '__step(1)', true); await time(`${name} near`); const go = (off) => g.run(`(()=>{const t=__target;beside(()=>t.mesh.position,${JSON.stringify(off)},()=>t.mesh.quaternion);return __step(30)})()`), long = Math.hypot(...s.off);
      await go(s.off.map((v) => v / long * s.far)); await snap('far', '__step(1)'); await go([-s.off[0] * 1.1, -s.off[1] * 1.6, -s.off[2] * 1.1]); await snap('below', '__step(1)');
    } else if (s.lights) {
      // The eye that follows a missile from either rack, through its first second: no light may show a hard edge from any place it goes.
      for (const first of [false, true]) {
        if (first) await g.run(`__arm(${JSON.stringify({ ...s, first, idle: args.includes('--idle') })})`);
        let flown = 0; for (const t of [.02, .1, .2, .3, .4, .5, .6, .8, 1]) {
          const at = `${first ? 'right' : 'left'} rack ${t} s`, code = `__step(${Math.round((t - flown) * 60)})`; flown = t;
          if ([.02, .2, .3, .5, .8].includes(t)) await snap(`${first ? 'right' : 'left'}-${t}`, code); else await g.run(code);
          const v = await g.run('__lights()'), followed = await g.run('!!r.followingMunition'); frames.push({ at, ...v }); console.log(name, at, JSON.stringify(v));
          if (!followed) { if (t >= .3) fail(name, `the weapon camera does not follow at ${at}`); continue; }   // until the hold is taken for one, this is the view from behind
          if (v.step > HARD) fail(name, `a hard edge in the engines' light at ${at}: a step of ${v.step} levels, ${v.edge} pixels`);
        }
      }
    } else if (s.hurt != null || s.place) { const v = await snap('a', '__step(1)', s.hurt == null); if (s.hurt != null && !(v.smoke > (phone ? 3 : 8) && v.flames)) fail(name, 'no trail'); } else if (s.gun) {
      for (const k of [3, 9, 30]) { const v = await snap(k, `__step(${k})`); if (!v.fired || v.rounds < Math.max(1, v.fired - 2)) fail(name, `${v.fired} rounds in the air and ${v.rounds} drawn`); } await time(name);
    } else if (s.launch) { for (const k of [2, 6, 14, 30, 70]) { const v = await snap(k, `__step(${k})`); if (!v.flames || !v.missiles) fail(name, 'no missile and its motor are drawn'); } await time(name); } else if (s.burst || s.burnt) {
      if (s.burst) await g.run('__fire()'); let at = 0; for (const t of s.burst ? [.05, .2, .5, 1, 2, 3.5, 5] : [1, 6, 15, 30]) { await snap(t, `__step(${Math.round((t - at) * 60)})`, true); at = t; if (t === 1 || t === 6) await time(`${name} ${t}s`); }
    } else if (s.crash) {
      const t = await g.run('(()=>{let n=0;while(!f.crashed&&n++<900){f.velocity.y=Math.min(f.velocity.y,-70);__step();}return n})()'); if (t >= 900) fail(name, 'it never crashed'); for (const k of [2, 14, 30, 60, 120, 240]) await snap(k, `(()=>{for(let i=0;i<${k};i++){__watch();r.tick(performance.now())}})()`);
    } else if (s.slide) {
      let at = 0; for (const k of [20, 50, 100, 200, 420]) { await snap(k, `__step(${k - at})`); at = k; const v = await g.run('({crashed:f.crashReason,sparks:F.sparks.length,turf:F.smoke.live.filter(q=>q.p.fall===5).length,ground:f.onGround,gear:f.gearPosition,speed:f.velocity.length()})'); frames.push(v); console.log(name, k, JSON.stringify(v)); const [x, wheels] = s.slide;
        if (v.crashed) fail(name, v.crashed); if (k === 50 && !(x > 100 ? v.turf : wheels ? true : v.sparks)) fail(name, 'nothing comes off the ground'); if (!wheels && v.gear) fail(name, 'the wheels came through the belly'); }
    } else if (s.ramp) { await snap('a', '__step(20)'); await time(name); } else {
      let flown = 0; for (const t of s.follow || []) { const v = await snap('fly' + t, `__step(${Math.round((t - flown) * 60)})`); flown = t; if (!v.following) fail(name, 'the weapon camera does not follow'); if (v.cuts > 6) fail(name, `the picture started afresh ${v.cuts} times`); if (!(s.bomb ? v.bombs : v.missiles)) fail(name, 'the weapon is not drawn at ' + t + ' s'); if (s.kill != null) await time(`${name} in flight ${t}s`); }
      if (s.hold) {
        const hit = await g.run('(()=>{let n=0;while(!__weapon.expired&&n++<2400)__step();if(__down)__target.fall.y=-__down;window.__held=1/60;return{flown:n/60,struck:__weapon.strike?.target===__target,destroyed:__target.destroyed}})()'); if (!hit.struck || !hit.destroyed) fail(name, JSON.stringify(hit));
        for (const [i, t] of HOLD.entries()) { const v = await snap(i, i ? `while(__held<${t}-1/120){__step();__held+=1/60}` : '__draw()', !!(s.bomb || s.down)); if (!v.following) fail(name, `the hold ended by ${t} s`); if (i === 2 || i === 5) await time(`${name} ${t}s`); }
        const seconds = await g.run('(()=>{while(r.followingMunition&&__held<9){__step();__held+=1/60}return __held})()'); if (Math.abs(seconds - 4) > .05) fail(name, `held for ${seconds} s`); frames.push({ held: +seconds.toFixed(2) });
      }
    }
  } catch (e) { fail(name, String(e.stack || e).slice(0, 700)); }
  const late = await g.run('range.renderer.info.programs.filter(p=>!__built.has(p)).map(p=>p.type+" "+(range.renderer.getContext().getShaderSource(p.fragmentShader)||"").slice(-260))'); if (built && late.length) { report.late = { ...report.late, [name]: late.length }; if (s.relight) console.log('NOTE', name, `${late.length} shaders built again for the new context`); else if (s.ramp) console.log('NOTE', name, `${late.length} shaders built late; the same number are with --off, so they are not the fight's`); else fail(name, `${late.length} shaders built late`, late.join(' | ')); } console.log(name, JSON.stringify(frames)); writeFileSync(path.join(out, 'report.json'), JSON.stringify(report, null, 1));
}
const errors = [...new Set(g.logs.filter((l) => /^(error|assert)/.test(l)))].concat(g.missing); if (errors.length) fail('console', errors.slice(0, 6).join('\n')); report.errors = errors; writeFileSync(path.join(out, 'report.json'), JSON.stringify(report, null, 1)); await g.close();
console.log(failed ? 'FAIL the fight in the page' : 'PASS the fight in the page'); process.exit(failed ? 1 : 0);
