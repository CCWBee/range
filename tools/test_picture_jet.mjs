// The aircraft as the picture draws it: built from its packed files with the picture's own class, posed by the flight
// model, and read back from the corners of its triangles.   node tools/test_picture_jet.mjs
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const kept = globalThis.fetch;
globalThis.fetch = async (u) => { const b = readFileSync(fileURLToPath(u)); return { ok: true, arrayBuffer: async () => b.buffer.slice(b.byteOffset, b.byteOffset + b.length), json: async () => JSON.parse(b) }; };
const THREE = await import('../vendor/three.module.js'), { Jet, loadKit, LEVELS, PREFIX } = await import('../rebuild/picture/jet.js'), { Flight } = await import('../physics.js'), { MOUNTS } = await import('../rebuild/picture/mounts.js');
let bad = 0; const ok = (name, pass, note = '') => { console.log(`${pass ? 'PASS' : 'FAIL'} ${name} ${note}`); if (!pass) bad++; };
const data = new URL('../rebuild/picture/data/', import.meta.url).href, kit = await loadKit(data, 'jet'), near = await loadKit(data, 'jet_near'); Object.assign(kit.parts, near.parts); globalThis.fetch = kept;
const jet = new Jet(new THREE.Scene(), new THREE.Group(), { kit, skin: {} }), v = new THREE.Vector3(), f3 = (n) => n.toFixed(3);

// Every corner of a part of one level, in the aircraft's own axes.
function corners(level, name, material = null) {
  jet.root.updateMatrixWorld(true); const back = jet.root.matrixWorld.clone().invert(), out = [];
  jet.levels[level].body.traverse((o) => { if (o.name !== name) return; for (const m of o.children) { if (!m.isMesh || (material && !material.test(m.name))) continue; const p = m.geometry.attributes.position, to = back.clone().multiply(m.matrixWorld); for (let i = 0; i < p.count; i++) out.push(v.fromBufferAttribute(p, i).applyMatrix4(to).clone()); } });
  if (!out.length) throw new Error(`${level} has no ${name}`); return out;
}
const mean = (list, k) => list.reduce((n, p) => n + p[k], 0) / list.length, least = (list, k) => list.reduce((n, p) => Math.min(n, p[k]), 1e9), most = (list, k) => list.reduce((n, p) => Math.max(n, p[k]), -1e9);
const back = (list, k) => { const z = most(list, 'z'); return mean(list.filter((p) => p.z > z - .12), k); }, front = (list, k) => { const z = least(list, 'z'); return mean(list.filter((p) => p.z < z + .12), k); };
const flight = new Flight(); flight.reset(); const still = { ...flight.surfaces, canardL: 0, canardR: 0, elevonL: 0, elevonR: 0, rudder: 0, airbrake: 0 };
const pose = (level, surfaces = {}, gear = 0) => { jet.held = true; jet.show(level); Object.assign(flight.surfaces, still, surfaces); flight.gearPosition = gear; jet.update(flight); };
const legs = ['jet_gear_nose', 'jet_gear_main_l', 'jet_gear_main_r'];

for (const level of ['near', 'mid']) {
  const at = (n) => PREFIX[level] + n; pose(level);
  const rest = Object.fromEntries(['jet_elevon_l', 'jet_elevon_r', 'jet_rudder', 'jet_canard_l', 'jet_canard_r', 'jet_airbrake'].map((n) => [n, corners(level, at(n))]));
  pose(level, { elevonL: .3, elevonR: .3, rudder: .3, canardL: .3, canardR: .3, airbrake: 1 });
  const moved = (n, k, end) => end(corners(level, at(n)), k) - end(rest[n], k);
  // What each does to the aircraft is asked of the flight model itself, so the drawing cannot agree only with a comment.
  for (const n of ['jet_elevon_l', 'jet_elevon_r']) ok(`${level} ${n} lowers its back edge`, moved(n, 'y', back) < -.05, f3(moved(n, 'y', back)));
  for (const n of ['jet_canard_l', 'jet_canard_r']) ok(`${level} ${n} lifts its front edge`, moved(n, 'y', front) > .05, f3(moved(n, 'y', front)));
  ok(`${level} rudder swings its back edge to the left`, moved('jet_rudder', 'x', back) < -.05, f3(moved('jet_rudder', 'x', back)));
  ok(`${level} airbrake rises`, most(corners(level, at('jet_airbrake')), 'y') - most(rest.jet_airbrake, 'y') > .3);

  // Wheels: down and hanging, and pushed up as far as the runway pushes them.
  for (const press of [0, .2]) {
    for (const l of flight.legs) l.compression = press / .35; pose(level, {}, 1);
    legs.forEach((n, i) => { const tyre = corners(level, at(n), /rubber|tyre/), leg = flight.spec.gear.legs[i], x = (least(tyre, 'x') + most(tyre, 'x')) / 2, y = least(tyre, 'y'), z = (least(tyre, 'z') + most(tyre, 'z')) / 2, off = [x - leg.x, y - leg.y - press, z - leg.z];
      ok(`${level} ${n} stands where the flight model has it, pushed up ${press} m`, Math.abs(off[0]) < .06 && Math.abs(off[1]) < .02 && Math.abs(off[2]) < .06, off.map(f3).join(' ')); });
  }
  for (const l of flight.legs) l.compression = 0; pose(level, {}, 0);
  const belly = corners(level, at('jet_body')), low = least(belly, 'y');
  for (const n of legs) { const y = least(corners(level, at(n)), 'y'); ok(`${level} ${n} is inside when it is up, and still drawn`, y > low - .002 && jet.levels[level].hinges[n].hinge.visible, `${f3(y)} against ${f3(low)}`); }
}
// The panel under the wing is part of the leg: with the wheels up there is skin across the well.
{ const shape = (gear) => { pose('near', {}, gear); const p = corners('near', legs[2], /typhoon/).filter((p) => p.x > 1.35); return { wide: p.length ? most(p, 'x') - 1.35 : 0, tall: p.length ? most(p, 'y') - least(p, 'y') : 0, at: p.length ? mean(p, 'y') : 0 }; }, up = shape(0), down = shape(1);
  ok('the well under the wing is closed when the wheels are up', up.wide > .5 && up.tall < .25 && down.tall > .5, `up ${f3(up.wide)} wide, ${f3(up.tall)} deep; down ${f3(down.tall)} deep`); }

// The flight model's own answer to the same surfaces.
{ const f = new Flight(); f.reset(); f.position.set(0, 2000, 0); f.velocity.set(0, 0, -180); f.gear = false; f.gearPosition = 0; f.throttle = .6; let r = 0; const nose = () => { const w = f.basis().forward; return Math.atan2(w.x, -w.z); }, from = nose(); for (let i = 0; i < 90; i++) { f.step(1 / 120, { yaw: 1, throttle: .6 }); if (Math.abs(f.surfaces.rudder) > Math.abs(r)) r = f.surfaces.rudder; }
  jet.show('near'); Object.assign(flight.surfaces, still, { rudder: r }); jet.update(flight); const x = back(corners('near', 'jet_rudder'), 'x'); ok('right pedal turns the nose right and draws the rudder to the right', nose() > from && x > .02, `nose ${f3(nose() - from)}, edge ${f3(x)}`);
  const g = new Flight(); g.reset(); g.position.set(0, 2000, 0); g.velocity.set(0, 0, -180); g.gear = false; g.gearPosition = 0; for (let i = 0; i < 20; i++) g.step(1 / 120, { pitch: 1, throttle: .6 }); ok('a pull starts with the elevons up', g.surfaces.elevonL < 0 && g.surfaces.elevonR < 0, `${f3(g.surfaces.elevonL)} ${f3(g.surfaces.elevonR)}`);
  const h = new Flight(); h.reset(); h.position.set(0, 2000, 0); h.velocity.set(0, 0, -180); h.gear = false; h.gearPosition = 0; for (let i = 0; i < 20; i++) h.step(1 / 120, { roll: 1, throttle: .6 }); ok('a roll to the right starts with the left elevon lower than the right', h.surfaces.elevonL > h.surfaces.elevonR, `${f3(h.surfaces.elevonL)} ${f3(h.surfaces.elevonR)}`); }

// The flames begin at the pipes, and the stores hang where the packed model wants them.
for (const [i, [x, y, z]] of MOUNTS.pipes.entries()) { pose('near'); const p = corners('near', i ? 'jet_nozzle_r' : 'jet_nozzle_l'), c = [(least(p, 'x') + most(p, 'x')) / 2, (least(p, 'y') + most(p, 'y')) / 2, most(p, 'z')], off = [c[0] - x, c[1] - y, c[2] - z]; ok(`flame ${i} sits in its pipe`, Math.hypot(off[0], off[1]) < .06 && Math.abs(off[2]) < .15, off.map(f3).join(' ')); }
for (const kind of ['bombs', 'missiles']) { const key = (p) => p.map((n) => n.toFixed(2)).join(' '), want = kit.mounts[kind].map(key).sort(), have = MOUNTS[kind].map(key).sort(); ok(`the ${kind} hang where the packed model has them`, want.join() === have.join(), have.join(', ')); }
// One level hands over to the next once and does not flicker about the line.
{ jet.held = false; const seen = []; for (const wide of [.01, .03, .034, .037, .034, .03, .027, .2, .11, .09]) { jet.show(jet.choose(wide, false)); seen.push(jet.shown); } ok('levels hold on to their place near the line', seen.join(' ') === 'near near near mid mid mid near far far mid', seen.join(' ')); ok('the furthest is kept for wheels up and no fire', jet.choose(1, true) === 'mid' && jet.choose(1, false) === 'far');
  const box = (l) => { jet.show(l); const b = new THREE.Box3(); pose(l); for (const n of l === 'far' ? ['jet_far'] : [PREFIX[l] + 'jet_body', PREFIX[l] + 'jet_wing_l', PREFIX[l] + 'jet_wing_r'].filter((n) => kit.parts[n])) for (const p of corners(l, n)) b.expandByPoint(p); return b; }; const a = box('near'), b = box('mid'); ok('near and mid are the same size', a.min.distanceTo(b.min) < .03 && a.max.distanceTo(b.max) < .03, `${f3(a.min.distanceTo(b.min))} ${f3(a.max.distanceTo(b.max))}`); }
// The engines: what may take the flame's light, and how the heat and the flame follow the lever.
{ const E = jet.engines, lit = new Set();
  for (const level of ['near', 'mid']) for (const o of jet.levels[level].drawn) o.traverse((m) => { const s = m.geometry?.attributes.seen; if (!s) return; for (let i = 0; i < s.count; i++) if (s.getX(i) > 0) { let p = m; while (p && !p.name.includes('jet_')) p = p.parent; lit.add(`${level} ${p?.name.replace(PREFIX[level], '')}`); break; } });
  ok('the body and the rudder take the light of the flame, the nozzles do not', ['near', 'mid'].every((l) => lit.has(`${l} jet_body`) && lit.has(`${l} jet_rudder`)) && ![...lit].some((n) => /nozzle|canard|gear/.test(n)), [...lit].join(', '));
  const f = new Flight(); f.reset(); f.position.set(0, 2000, 0); f.velocity.set(0, 0, -180); f.spool = .9; f.reheat = 0; E.update(f, 0); const cold = { ...E.heat };
  f.reheat = 1; E.update(f, 1 / 60); ok('the holder lights before the pipe round it', E.heat.holder - cold.holder > 3 * (E.heat.liner - cold.liner), `${f3(E.heat.holder - cold.holder)} and ${f3(E.heat.liner - cold.liner)}`);
  E.update(f, 0); const reach = () => E.plumes[0].material.uniforms.long_.value, long = reach(); f.reheat = .5; E.update(f, 0); ok('at half reheat the flame is shorter', reach() < long * .75 && reach() > 1, `${f3(reach())} m against ${f3(long)}`);
  f.reheat = 1; E.update(f, 0); f.reheat = 0; f.spool = 0; for (let i = 0; i < 30; i++) E.update(f, 1 / 60); ok('half a second after it goes out the flame is gone and the pipe still glows', !E.plumes[0].visible && E.heat.liner > .5, f3(E.heat.liner));
  E.update(f, 0); ok('stopped, the pipes are dark', E.heat.liner === 0 && E.heat.holder === 0); }
if (bad) { console.error(`${bad} failed`); process.exit(1); }
