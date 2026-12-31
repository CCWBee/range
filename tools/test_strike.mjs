// Several bombs in one pass, each at a target of its own, whether that stands or drives.
//   node tools/test_strike.mjs [folder]   a folder with an earlier src, physics.js and vendor, which should fail
//   --trace   where every bomb of the passes came down
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const args = process.argv.slice(2), trace = args.includes('--trace'); if (trace) args.splice(args.indexOf('--trace'), 1);
const from = args[0] ? pathToFileURL(resolve(args[0]) + '/') : new URL('..', import.meta.url), load = (path) => import(new URL(path, from).href);
globalThis.window ||= Object.assign(new EventTarget(), { innerWidth: 1920, innerHeight: 1080 }); globalThis.document ||= new EventTarget();
const THREE = await load('vendor/three.module.js'), { Effects } = await load('src/effects.js'), { Engagement } = await load('src/engagement.js'), { Flight } = await load('physics.js'), { STEP } = await load('src/sim.js'), { releaseBomb } = await load('src/touch.js');
const V3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), round = (v, d = 1) => +v.toFixed(d);
let failed = 0; const check = (name, run) => { try { const said = run(); console.log('PASS', name, said === undefined ? '' : JSON.stringify(said)); } catch (error) { failed++; console.log('FAIL', name, String(error.message).split('\n')[0]); } };

function world({ at, towards, height, speed = 190 }) {
  const scene = new THREE.Scene(), library = { has: () => true, asset: () => new THREE.Group() }, effects = new Effects(library, scene, new THREE.PlaneGeometry(1, 1), null);
  const flight = new Flight(), away = towards.clone().setY(0).normalize(), store = () => flight.position.clone().addScaledVector(flight.basis().up, -.7);
  const craft = { resetMissiles() {}, resetRockets() {}, resetStores() {}, releaseStore: store }, engagement = new Engagement(library, scene, effects, craft, null);
  flight.reset(); flight.onGround = flight.grounded = false; flight.airborneTime = 60; flight.gear = false; flight.bombs = 4; flight.crashed = false;
  flight.position.copy(at).setY(height); flight.velocity.copy(away).multiplyScalar(speed); flight.attitude.setFromUnitVectors(V3(0, 0, -1), away);
  const w = { effects, engagement, flight, craft, aim: { direction: away.clone(), active: true }, time: 0, landed: [] };
  // Level flight on rails: only the bombs are being judged. `landed` has, for each that came down, how near it was to every target then.
  w.step = (seconds) => { for (let n = Math.round(seconds / STEP); n > 0; n--) {
    flight.position.addScaledVector(flight.velocity, STEP); engagement.update(STEP, flight, w.aim); const falling = [...effects.bombs]; effects.step(STEP, flight); w.time += STEP;
    for (const b of falling) if (b.strike) w.landed.push({ bomb: b, near: effects.targets.map((t) => ({ t, d: Math.hypot(t.position.x - b.strike.position.x, t.position.z - b.strike.position.z) })).sort((p, q) => p.d - q.d)[0] });
  } };
  w.finish = () => { for (let n = 0; effects.bombs.length && n < 60; n++) w.step(1); };
  return w;
}
// The three ways of flying, as the shell joins them to the weapons.
const WAYS = {
  keys: { ready: (w) => { w.engagement.select(w.flight, w.aim); if (w.engagement.selected?.kind !== 'ground') w.engagement.selected = null; w.engagement.designate(w.flight, w.aim); }, drop: (w) => w.effects.dropBomb(w.flight, w.craft) },
  phone: { ready: (w) => { w.engagement.touch = true; w.engagement.oneButton = () => true; }, drop: (w) => releaseBomb(w.engagement, w.effects, w.flight, w.craft, w.aim) },
  controller: { ready: (w) => { w.engagement.oneButton = () => true; }, drop: (w) => releaseBomb(w.engagement, w.effects, w.flight, w.craft, w.aim) },
};
const RANGE = V3(-960, 0, -4170), pass = (from, back, height) => world({ at: RANGE.clone().addScaledVector(from, -back), towards: from, height });

for (const [name, way] of Object.entries(WAYS)) check(`four bombs in three seconds hit four targets, two of them driving: ${name}`, () => {
  const report = [];
  for (const height of [700, 1100, 1500]) for (const [side, along] of [['north', V3(0, 0, -1)], ['west', V3(-1, 0, 0)], ['north-east', V3(.7, 0, -.7)]]) for (const wait of [0, 40]) {
    const w = pass(along, 2100 + height * .5, height); w.effects.convoy?.movers.forEach((m) => { m.time += wait; }); w.step(.3); way.ready(w); w.step(.2);
    let last = 0; for (let n = 0; n < 4; n++) { assert(way.drop(w), 'a bomb goes'); last = w.time; w.step(n < 3 ? .9 : .02); } assert(last < 3.3);
    w.finish(); const own = new Set(w.landed.filter((l) => l.near.d < 6).map((l) => l.near.t)), driving = [...own].filter((t) => t.mover).length;
    if (trace) console.log('  ', name, height, side, wait, w.landed.map((l) => `${l.near.t.name} ${round(l.near.d)}`).join(', '));
    assert.equal(own.size, 4, `${own.size} of 4 targets hit from ${height} m going ${side}, ${w.landed.map((l) => `${l.near.t.name} ${round(l.near.d)} m`).join(', ')}`); report.push(driving);
  }
  assert(report.some((n) => n >= 2), 'two of the four drive'); return { passes: report.length, driving: report.join(' ') };
});

const old = !(await import('node:fs')).existsSync(new URL('src/convoy.js', from));
if (old) console.log('no more to ask of a game whose targets all stand still');
else {
  check('a bomb hits a target that drives across at 50 km/h', () => {
    const report = [];
    for (const height of [700, 1500]) for (const side of [1, -1]) {
      const w = world({ at: V3(), towards: V3(0, 0, -1), height }), m = w.effects.convoy.movers[2], t = m.target, i = m.way.speed.reduce((best, v, k, a) => Math.min(...a.slice(k, k + 60)) > Math.min(...a.slice(best, best + 60)) && k < a.length - 200 ? k : best, 0);
      m.way.speed.fill(13.9); for (let k = 0; k < m.way.when.length; k++) m.way.when[k] = k * m.way.gap / 13.9; m.way.lap = m.way.when.at(-1); m.time = m.way.when[i]; w.effects.convoy.place(m);
      const across = V3(Math.cos(m.now.turn) * side, 0, -Math.sin(m.now.turn) * side); w.flight.position.copy(t.position).addScaledVector(across, -2200).setY(height); w.flight.velocity.copy(across).multiplyScalar(190); w.flight.attitude.setFromUnitVectors(V3(0, 0, -1), across); w.aim.direction.copy(across);
      w.engagement.chosen = w.engagement.selected = t; w.step(.1); w.engagement.designate(w.flight, w.aim); w.effects.dropBomb(w.flight, w.craft); const kmh = t.velocity.length() * 3.6; w.finish();
      assert(w.landed[0].near.t === t && w.landed[0].near.d < 4, `${round(w.landed[0].near.d)} m from ${w.landed[0].near.t.name}`); assert(kmh > 49, `it was doing ${round(kmh)}`); report.push(round(w.landed[0].near.d, 2));
    }
    return { off: report };
  });
  const ready = (way = 'keys', along = V3(0, 0, -1)) => { const w = pass(along, 2700, 1100); w.step(.3); WAYS[way].ready(w); return w; }, still = (w) => w.effects.targets.filter((t) => !t.mover && !t.ship);
  check('the mark moves on at once, to the nearest the aim without a bomb, and none has two', () => {
    const w = ready(), { engagement: e, effects } = w, first = e.laser.target, seen = [];
    for (let n = 0; n < 4; n++) { const t = e.laser.target; seen.push(t.name); assert(!e.taken(t)); w.effects.dropBomb(w.flight, w.craft); assert(effects.lastMunition.target === t && e.taken(t)); assert(e.laser.active && e.laser.target !== t, 'moved in the same press'); assert(e.selected === e.laser.target); w.step(.3); }
    assert.equal(new Set(seen).size, 4); assert.equal(seen[0], first.name); return seen;
  });
  check('with none left in view a further bomb goes at the last mark', () => {
    const w = ready(), { engagement: e, effects } = w, [a, b] = still(w); for (const t of effects.targets) if (t !== a && t !== b) t.destroyed = true;
    e.laserOff(); e.chosen = e.selected = a; e.designate(w.flight, w.aim); effects.dropBomb(w.flight, w.craft); assert.equal(e.laser.target, b); effects.dropBomb(w.flight, w.craft); assert.equal(e.laser.target, b); effects.dropBomb(w.flight, w.craft);
    assert.deepEqual(effects.bombs.map((o) => o.target.name), [a.name, b.name, b.name]);
  });
  check('one the player picked comes first, on the keys and on the controller', () => {
    for (const way of ['keys', 'controller']) {
      const w = ready(way), { engagement: e, effects } = w, far = [...effects.targets].filter((t) => !t.ship && t !== e.laser.target && e.inView(t, w.flight, w.aim)).sort((p, q) => e.bearing(p, w.flight, w.aim) - e.bearing(q, w.flight, w.aim))[0];
      w.engagement.select(w.flight, { direction: far.position.clone().sub(w.flight.position).normalize() }); assert.equal(e.chosen, far); if (way === 'keys') assert.equal(e.laser.target, far, 'the mark goes to it'); WAYS[way].drop(w); assert.equal(effects.lastMunition.target, far); assert.equal(e.chosen, null);
      WAYS[way].drop(w); assert.notEqual(effects.lastMunition.target, far);
    }
  });
  check('let go without the laser it falls free, and the laser switched on then brings it in', () => {
    const w = ready(), { engagement: e, effects } = w; e.laserOff(); effects.dropBomb(w.flight, w.craft); const free = effects.lastMunition; assert.equal(free.target, null); w.step(1); assert.equal(e.steer(free).active, false);
    const twin = pass(V3(0, 0, -1), 2700, 1100); twin.step(.3); twin.effects.dropBomb(twin.flight, twin.craft); twin.step(1); assert(free.position.distanceTo(twin.effects.lastMunition.position) < 1e-6);
    e.designate(w.flight, w.aim); assert(free.target && e.taken(free.target)); w.finish(); assert(w.landed[0].near.t === free.target && w.landed[0].near.d < 6);
  });
  check('bombs let go before the laser and after it each have a target of their own', () => {
    const report = [];
    for (const height of [700, 1100, 1500]) for (const early of [1, 2, 3]) {
      const w = pass(V3(0, 0, -1), 2100 + height * .5, height), { engagement: e, effects } = w; w.step(.3);
      for (let n = 0; n < 4; n++) { if (n === early) { e.designate(w.flight, w.aim); w.step(.3); } effects.dropBomb(w.flight, w.craft); w.step(n < early ? .4 : .6); }
      w.finish(); const own = new Set(w.landed.filter((l) => l.near.d < 6).map((l) => l.near.t.name));
      assert.equal(own.size, 4, `${early} before the laser from ${height} m: ${w.landed.map((l) => `${l.near.t.name} ${round(l.near.d)} m`).join(', ')}`); report.push(own.size);
    }
    return { hit: report.join(' ') };
  });
  check('one the player picked goes to the first bomb the laser brings in, and to no other', () => {
    const w = ready(), { engagement: e, effects } = w; e.laserOff(); effects.dropBomb(w.flight, w.craft); w.step(.3); effects.dropBomb(w.flight, w.craft); w.step(.3);
    const t = still(w)[1]; e.select(w.flight, { direction: t.position.clone().sub(w.flight.position).normalize() }); assert.equal(e.chosen, t); e.designate(w.flight, w.aim);
    assert.equal(effects.bombs[0].target, t); assert.notEqual(effects.bombs[1].target, t); assert(!e.taken(e.laser.target) && e.chosen === null);
  });
  check('the next mark goes with the aim to another target a bomb would reach, in every way of flying', () => {
    const report = [];
    for (const way of Object.keys(WAYS)) for (const back of [2650, 3400]) for (let i = 0; i < 6; i++) {
      const w = pass(V3(0, 0, -1), back, 1100), { engagement: e, effects } = w, t = effects.targets[i]; w.step(.3); WAYS[way].ready(w); WAYS[way].drop(w); if (e.taken(t)) continue;
      for (let n = 0; n < 10; n++) { w.aim.direction.copy(t.position).sub(w.flight.position).normalize(); w.step(.1); } if (!e.impact(w.flight, t).hits) continue;
      const said = e.prospect(w.flight).target; WAYS[way].drop(w); const { target } = effects.lastMunition; assert.equal(target.name, t.name, `${way}, from ${back} m, the aim on ${t.name}`); assert.equal(said, target); report.push(t.name);
    }
    assert(report.length > 15 && new Set(report).size >= 4); return report.length;
  });
  check('a mark put by hand, or on one the player picked, stays whatever the aim does, and one between two does not flicker', () => {
    const w = ready(), { engagement: e, effects } = w, at = (t) => t.position.clone().sub(w.flight.position).normalize(); e.laserOff(); e.chosen = e.selected = null; e.designate(w.flight, w.aim); const first = e.laser.target, other = still(w).find((t) => t !== first); assert(e.impact(w.flight, other).hits);
    for (let n = 0; n < 10; n++) { w.aim.direction.copy(at(other)); w.step(.1); } assert.equal(e.laser.target, first, 'put by hand');
    w.aim.direction.copy(at(other)); effects.dropBomb(w.flight, w.craft); const free = effects.targets.filter((t) => !t.ship && !e.taken(t)), [a, b] = free; e.select(w.flight, { direction: at(a) }); assert.equal(e.laser.target, a);
    for (let n = 0; n < 10; n++) { w.aim.direction.copy(at(b)); w.step(.1); } assert.equal(e.laser.target, a, 'picked');
    for (const t of effects.targets) if (t !== a && t !== b && !e.taken(t)) t.destroyed = true; e.chosen = null; e.laser.held = false; let moves = 0, last = null; for (let n = 0; n < 8; n++) { w.aim.direction.copy(at(a)).add(at(b)).normalize().addScaledVector(at(a).sub(at(b)).normalize(), n % 2 ? .004 : -.004).normalize(); w.step(.3); if (last && last !== e.laser.target) moves++; last = e.laser.target; } assert(moves <= 1, `${moves} moves with the aim between two`);
  });
  check('the laser switched off does not lose a bomb on its way', () => { const w = ready(), t = w.engagement.laser.target; w.effects.dropBomb(w.flight, w.craft); w.step(2); w.engagement.laserOff(); w.finish(); assert(w.landed[0].near.t === t && w.landed[0].near.d < 6); });
  check('its target gone, a bomb takes the nearest standing one it can reach, or goes on to the place', () => {
    const w = ready(), { engagement: e, effects } = w, t = e.laser.target; effects.dropBomb(w.flight, w.craft); const b = effects.lastMunition; w.step(3); const place = t.position.clone(); effects.damage(t, 99, t.position); w.step(.1);
    const nearest = effects.targets.filter((o) => !o.destroyed).sort((p, q) => p.position.distanceTo(place) - q.position.distanceTo(place))[0]; assert.equal(b.target, nearest); w.finish(); assert(w.landed[0].near.t === nearest && w.landed[0].near.d < 6, `${round(w.landed[0].near.d)} m off`);
    const v = ready(), s = v.engagement.laser.target; v.effects.dropBomb(v.flight, v.craft); v.step(3); for (const o of v.effects.targets) o.destroyed = true; v.finish(); const { position } = v.landed[0].bomb.strike; assert(position.distanceTo(s.position) < 6, `${round(position.distanceTo(s.position))} m from where it stood`);
  });
  check('the impact mark sits where the bomb goes, before it is let go, in every way of flying', () => {
    const report = {};
    for (const [name, way] of Object.entries(WAYS)) { const w = ready(name); w.step(.2); const said = w.engagement.prospect(w.flight); assert(said.hits && said.point.distanceTo(said.target.position) < 6); way.drop(w); assert.equal(w.effects.lastMunition.target, said.target, 'and it goes at that one'); report[name] = said.target.name; }
    const w = ready(); w.engagement.laserOff(); const { point, target } = w.engagement.prospect(w.flight); assert.equal(target, null); w.effects.dropBomb(w.flight, w.craft); w.finish(); assert(point.distanceTo(w.landed[0].bomb.strike.position) < 12, 'and on the keys with the laser off, where it falls'); return report;
  });
  check('on the one button the mark goes out when the bombs are down, and the next pass takes what is ahead', () => {
    const w = ready('phone'), { engagement: e } = w; WAYS.phone.drop(w); assert(e.laser.active); w.finish(); w.step(.5); assert(!e.laser.active && !e.selected);
    const k = ready(); k.effects.dropBomb(k.flight, k.craft); k.flight.velocity.multiplyScalar(.2); k.finish(); k.step(.5); assert(k.engagement.laser.active, 'the keys leave the switch to the player');
  });
  check('with nothing ahead the one button lets a bomb fall and says why', () => { const w = ready('phone'); w.aim.direction.set(0, 0, 1); w.step(.02); WAYS.phone.drop(w); assert(!w.engagement.laser.active && w.effects.lastMunition.target === null); assert.match(w.engagement.notice, /NO TARGET/); return w.engagement.notice; });
  check('the gun and rockets hit a target that drives', () => {
    const w = ready(), t = w.effects.convoy.movers[2].target; w.step(1); const at = t.position.clone().add(V3(0, 1, 0)), up = V3(0, 1, 0); w.effects.shots.push({ position: at.clone().addScaledVector(t.velocity, .05).addScaledVector(up, 40), velocity: V3(0, -800, 0), age: 0 }); w.step(.1); assert.equal(t.hp, 2);
    const mesh = new THREE.Group(); mesh.position.copy(t.position).addScaledVector(t.velocity, .1).add(V3(0, 40, 0)); w.engagement.missiles.push({ mesh, position: mesh.position, velocity: V3(0, -400, 0), age: 2, rocket: true, trail: 0 }); w.step(.3); assert(t.destroyed);
  });
}
if (failed) { console.log(`${failed} failed`); process.exitCode = 1; }
