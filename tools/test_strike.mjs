// One press, one missile, one target, and the next press takes the next target: from each way of flying, low and high, straight and
// turning, and with the targets standing or driving.
//   node tools/test_strike.mjs [folder]   a folder with an earlier src, physics.js and vendor, which should fail
//   --trace   where every missile of the passes came down
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const args = process.argv.slice(2), trace = args.includes('--trace'); if (trace) args.splice(args.indexOf('--trace'), 1);
const from = args[0] ? pathToFileURL(resolve(args[0]) + '/') : new URL('..', import.meta.url), load = (path) => import(new URL(path, from).href);
globalThis.window ||= Object.assign(new EventTarget(), { innerWidth: 1920, innerHeight: 1080 }); globalThis.document ||= new EventTarget();
const THREE = await load('vendor/three.module.js'), { Effects } = await load('src/effects.js'), { Engagement } = await load('src/engagement.js'), { Flight, groundHeight, bombStep } = await load('physics.js'), { STEP } = await load('src/sim.js'), { releaseBomb = (e, effects, flight, craft) => effects.dropBomb(flight, craft) } = await load('src/touch.js');
const V3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), UP = V3(0, 1, 0), DEG = Math.PI / 180, round = (v, d = 1) => +v.toFixed(d);
let failed = 0; const check = (name, run) => { try { const said = run(); console.log('PASS', name, said === undefined ? '' : JSON.stringify(said)); } catch (error) { failed++; console.log('FAIL', name, String(error.message).split('\n')[0]); } };

// `turn` is how fast the aircraft goes round, in degrees a second, banked as it would be; `climb` the angle of its path.
function world({ at, towards, height, speed = 190, turn = 0, climb = 0, ship = true }) {
  const scene = new THREE.Scene(), library = { has: (n) => ship || n !== 'practice_ship', asset: () => new THREE.Group() }, effects = new Effects(library, scene, new THREE.PlaneGeometry(1, 1), null);
  const flight = new Flight(), away = towards.clone().setY(0).normalize(), store = () => flight.position.clone().addScaledVector(flight.basis().up, -.7), rate = turn * DEG, bank = Math.atan(speed * rate / 9.81);
  const craft = { resetMissiles() {}, resetRockets() {}, resetStores() {}, releaseStore: store }, engagement = new Engagement(library, scene, effects, craft, null);
  flight.reset(); flight.onGround = flight.grounded = false; flight.airborneTime = 60; flight.gear = false; flight.crashed = false;
  const w = { effects, engagement, flight, craft, aim: { direction: away.clone(), active: true }, time: 0, landed: [], sent: [] };
  w.fly = (path) => {
    const flat = path.clone().setY(0).normalize(), right = flat.clone().cross(UP), go = flat.clone().multiplyScalar(Math.cos(climb * DEG)).addScaledVector(UP, Math.sin(climb * DEG));
    flight.velocity.copy(go).multiplyScalar(speed); w.aim.direction.copy(go);
    const back = go.clone().negate(), level = right.clone().cross(go), over = level.clone().multiplyScalar(Math.cos(bank)).addScaledVector(right, -Math.sin(bank)).normalize(), side = over.clone().cross(back).normalize();
    flight.attitude.setFromRotationMatrix(new THREE.Matrix4().makeBasis(side, over, back));
  };
  flight.position.copy(at).setY(height); w.fly(away);
  // On rails: only the weapons are being judged. `landed` has, for each that came down, how near it was to every target then.
  w.step = (seconds) => { for (let n = Math.round(seconds / STEP); n > 0; n--) {
    if (rate) w.fly(flight.velocity.clone().applyAxisAngle(UP, rate * STEP));
    flight.position.addScaledVector(flight.velocity, STEP); engagement.update(STEP, flight, w.aim); const falling = [...effects.bombs]; effects.step(STEP, flight); w.time += STEP;
    for (const b of falling) if (b.strike) w.landed.push({ bomb: b, at: w.time, near: effects.targets.map((t) => ({ t, d: Math.hypot(t.position.x - b.strike.position.x, t.position.z - b.strike.position.z) })).sort((p, q) => p.d - q.d)[0] });
  } };
  w.finish = () => { for (let n = 0; effects.bombs.length && n < 60; n++) w.step(1); };
  return w;
}
// The three ways of flying, as the shell joins them to the weapons. On the keys the laser of an earlier game is switched on first.
const WAYS = {
  keys: { ready: (w) => w.engagement.designate?.(w.flight, w.aim), drop: (w) => w.effects.dropBomb(w.flight, w.craft) },
  phone: { ready: (w) => { w.engagement.touch = true; w.engagement.oneButton = () => true; }, drop: (w) => releaseBomb(w.engagement, w.effects, w.flight, w.craft, w.aim) },
  controller: { ready: (w) => { w.engagement.oneButton = () => true; }, drop: (w) => releaseBomb(w.engagement, w.effects, w.flight, w.craft, w.aim) },
};
const RANGE = V3(-960, 0, -4170), pass = (from, back, height, more) => world({ at: RANGE.clone().addScaledVector(from, -back), towards: from, height, ...more });
// Six presses, each when the finger can be back. `reach` is how near a weapon came down for its target to have been hit.
const hitOf = (l) => l.bomb.strike.target === l.near.t || l.near.d < 6;
const NORTH = V3(0, 0, -1), WEST = V3(-1, 0, 0), EAST = V3(1, 0, 0), NORTH_EAST = V3(.7, 0, -.7);
const six = (w, way, gap = .35) => { const went = []; for (let n = 0; n < 6; n++) { const sent = way.drop(w); went.push(sent ? w.effects.lastMunition : null); w.step(gap); } return went; };

for (const [name, way] of Object.entries(WAYS)) check(`six quick presses go to six targets, and at least five hit: ${name}`, () => {
  const report = [];
  for (const height of [90, 300, 1100, 2200]) for (const [side, along, back] of [['north', NORTH, 3000], ['east', EAST, 3200], ['north-east', NORTH_EAST, 3000]]) for (const turn of [0, 5, -5]) {
    const w = pass(along, back, height, { turn }); w.effects.convoy?.movers.forEach((m) => { m.time += height / 20; }); w.step(.3); way.ready(w); w.step(.2);
    const went = six(w, way), what = `from ${height} m going ${side}${turn ? `, turning ${turn}` : ''}`; w.finish();
    const aimed = new Set(went.map((b) => b?.first || b?.target).filter(Boolean)), own = new Set(w.landed.filter(hitOf).map((l) => l.near.t));
    if (trace) console.log('  ', name, what, w.landed.map((l) => `${l.near.t.name} ${round(l.near.d)}`).join(', '));
    assert.equal(went.filter(Boolean).length, 6, `${went.filter(Boolean).length} of 6 presses sent one ${what}, at ${own.size} targets`); assert.equal(aimed.size, 6, `${aimed.size} targets for 6 ${what}`);
    assert(own.size >= 5, `${own.size} of 6 hit ${what}: ${w.landed.map((l) => `${l.near.t.name} ${round(l.near.d)} m`).join(', ')}`); report.push(own.size);
  }
  return { passes: report.length, hit: report.join(' ') };
});
check('the first that is sent goes where the aircraft is going, whether the target is near that line low or high', () => {
  let n = 0;
  for (const height of [90, 700, 1500]) for (const i of [0, 1, 3, 4]) {
    const w = world({ at: V3(), towards: NORTH, height }), t = w.effects.targets[i], away = V3(Math.sin(i * 1.7), 0, -Math.cos(i * 1.7));
    // Only the one it is flown at and two well to the side of it stand.
    const wide = away.clone().cross(UP); for (const [k, o] of w.effects.targets.entries()) if (o !== t) { if (k === 5 || k === 6) o.destroyed = true; else if (Math.abs(o.position.clone().sub(t.position).setY(0).dot(wide)) < 60) o.destroyed = true; }
    w.flight.position.copy(t.position).addScaledVector(away, -3000).setY(height); w.fly(away); w.step(.2); WAYS.keys.ready(w); assert(WAYS.keys.drop(w)); assert.equal(w.effects.lastMunition.target?.name, t.name, `from ${height} m at ${t.name}`); n++;
  }
  return n;
});
check('salvo spends only displayed boxes, even if a target disappears before the press', () => {
  const w = pass(NORTH, 3000, 500), { flight, effects, engagement: e } = w;
  w.step(.1);
  const drop = () => effects.dropBomb(flight, w.craft);
  assert(!e.salvo);
  e.salvo = true;
  assert(!drop() && flight.bombs === 6);
  const [a,b,c] = effects.targets;
  e.boxed.push(a,b,b,c);
  b.destroyed = true;
  assert(drop());
  assert.deepEqual(effects.bombs.map(m=>m.target.name),[a.name,c.name]);
  assert.equal(effects.lastMunition.target,c);
  let sounds = 0;
  effects.audio = { missileLaunch(){ sounds++; } };
  w.step(.6);
  assert.equal(sounds,1);
  assert(effects.bombs.every(m=>m.burning));
  assert.equal(flight.bombs,4);
  assert(!drop(), 'an immediate repeat cannot reuse the boxes');
  e.boxed.push(a,c);
  assert(!drop(), 'no second shot at an occupied target');
  flight.bombs=1;
  e.boxed.push(...effects.targets.slice(3));
  assert(drop() && flight.bombs===0 && effects.bombs.length===3);
  assert(!drop() && e.notice==='BRIMSTONE RELOADING');
  e.reset();
  assert(!e.salvo && !e.boxed.length);
});
check('with nothing it can reach the press spends nothing and says why', () => {
  const said = {};
  for (const [name, way] of Object.entries(WAYS)) {
    const none = (what, w, pattern) => { w.step(.3); w.effects.audio = { missileLaunch() { throw new Error('it is heard'); } }; const had = w.flight.bombs; w.engagement.message(''); const gone = way.drop(w); assert(!gone && w.flight.bombs === had && !w.effects.bombs.length, `${name}: one is spent with ${what}`); assert.match(w.engagement.notice, pattern, what); said[what] = w.engagement.notice; };
    // pass() always points towards the range. Fly away for this case.
    const behind = pass(NORTH, 3000, 700); behind.fly(NORTH.clone().negate());
    none('all behind', behind, /NO TARGET AHEAD/);
    none('all too far', pass(NORTH, 14000, 700), /TOO FAR/);
    const near = pass(NORTH, 3000, 700); for (const t of near.effects.targets.slice(1)) t.destroyed = true; near.flight.position.copy(near.effects.targets[0].position).add(V3(0, 90, 150)); none('one under the nose', near, /TOO CLOSE/);
    const empty = pass(NORTH, 3000, 700); for (const t of empty.effects.targets) t.destroyed = true; none('none standing', empty, /NO TARGETS? LEFT/);
    const spent = pass(NORTH, 3000, 700); spent.flight.bombs = 0; none('none left on the racks', spent, /RELOADING/);
    const parked = pass(NORTH, 3000, 700); parked.flight.onGround = true; none('the wheels on the ground', parked, /INHIBITED/);
  }
  assert(Object.values(said).every((s) => s.split(' ').length <= 5)); return said;
});
check('a target that drives across at 50 km/h is hit', () => {
  const report = [];
  for (const height of [120, 700, 1500]) for (const side of [1, -1]) {
    const w = world({ at: V3(), towards: NORTH, height }), m = w.effects.convoy.movers[2], t = m.target, i = m.way.speed.reduce((best, v, k, a) => Math.min(...a.slice(k, k + 60)) > Math.min(...a.slice(best, best + 60)) && k < a.length - 200 ? k : best, 0);
    m.way.speed.fill(13.9); for (let k = 0; k < m.way.when.length; k++) m.way.when[k] = k * m.way.gap / 13.9; m.way.lap = m.way.when.at(-1); m.time = m.way.when[i]; w.effects.convoy.place(m);
    const across = V3(Math.cos(m.now.turn) * side, 0, -Math.sin(m.now.turn) * side); w.flight.position.copy(t.position).addScaledVector(across, -2400).setY(height); w.fly(across);
    w.engagement.chosen = w.engagement.selected = t; w.step(.1); WAYS.keys.ready(w); assert(WAYS.keys.drop(w)); const kmh = t.velocity.length() * 3.6; w.finish();
    assert(w.landed[0].near.t === t && t.destroyed && w.landed[0].near.d < 4, `${round(w.landed[0].near.d)} m from ${w.landed[0].near.t.name}, from ${height} m`); assert(kmh > 49, `it was doing ${round(kmh)}`); report.push(round(w.landed[0].near.d, 2));
  }
  return { off: report };
});
check('it is there sooner than a bomb and later than the missile for aircraft', () => {
  const w = pass(NORTH, 3000, 700); w.step(.3); WAYS.keys.ready(w); assert(WAYS.keys.drop(w)); const start = w.time, b = w.effects.lastMunition, far = b.target.position.distanceTo(b.position); w.finish(); const took = w.landed[0].at - start;
  // The bomb falls the height; the other missile runs the same way with its motor and its drag.
  const bomb = { position: V3(0, 700, 0), velocity: V3(0, 0, -190) }; let falls = 0; while (bomb.position.y > 0) { bombStep(bomb, STEP); falls += STEP; }
  let gone = 0, v = 220, flies = 0; while (gone < far) { v += ((flies < 1.5 ? 330 : 180) - v * v * .000095) * STEP; gone += v * STEP; flies += STEP; }
  assert(took < falls && took > flies * 1.25, `${round(took)} s against ${round(falls)} and ${round(flies)}`); return { took: round(took), bomb: round(falls), 'air to air': round(flies), metres: Math.round(far) };
});
check('it drops clear with its motor out, climbs a little from low down, and comes down on its target', () => {
  const w = pass(NORTH, 3000, 90); w.step(.3); WAYS.keys.ready(w); assert(WAYS.keys.drop(w)); const b = w.effects.lastMunition, seen = []; let clear = null;
  for (let n = 0; n < 2400 && !b.strike; n++) { w.step(STEP); if (clear === null && b.burning) clear = w.flight.position.y - b.position.y; seen.push({ y: b.position.y, down: b.velocity.y / b.velocity.length(), burning: !!b.burning, age: b.age }); }
  const top = Math.max(...seen.map((s) => s.y)), burnt = seen.filter((s) => s.burning); assert(clear > 2.5, `${round(clear ?? 0)} m under when it lights`); assert(burnt[0].age > .2 && burnt.at(-1).age < 4 && burnt.length > 60, 'it burns for a while and goes out');
  assert(top > 120 && top < 420, `it goes up to ${round(top)} m`); assert(seen.at(-4).down < -.2, `it comes down at ${round(Math.asin(seen.at(-4).down) / DEG)} degrees`); return { under: round(clear), top: round(top), lands: round(Math.asin(seen.at(-4).down) / DEG), burns: round(burnt.at(-1).age - burnt[0].age) };
});
check('what is marked is what the press takes, and the mark is on another before the next press', () => {
  let n = 0;
  for (const [name, way] of Object.entries(WAYS)) for (const turn of [0, 6]) { const w = pass(NORTH, 3000, 700, { turn }); w.step(.3); way.ready(w); for (let k = 0; k < 6; k++) { const t = w.engagement.next; assert(t && !w.engagement.taken(t), `${name}: a free target is marked`); assert(way.drop(w)); assert.equal(w.effects.lastMunition.target, t); assert.notEqual(w.engagement.next, t, 'at once'); w.step(.05 + .11 * k); n++; } }
  return n;
});
check('one between two does not flicker, and the mark goes with the aircraft', () => {
  const w = pass(NORTH, 2600, 700), { engagement: e, effects } = w, [a, b] = effects.targets; for (const t of effects.targets) if (t !== a && t !== b) t.destroyed = true;
  const at = (t) => t.position.clone().sub(w.flight.position).setY(0).normalize(), here = w.flight.position.clone(); let moves = 0, last = null;
  for (let n = 0; n < 40; n++) { w.flight.position.copy(here); w.fly(at(a).add(at(b)).normalize().addScaledVector(at(a).sub(at(b)).normalize(), n % 2 ? .004 : -.004)); w.step(.12); if (last && last !== e.next) moves++; last = e.next; } assert(moves <= 1, `${moves} moves between two`);
  w.flight.position.copy(here); w.fly(at(a)); w.step(.2); assert.equal(e.next, a); w.flight.position.copy(here); w.fly(at(b)); w.step(.2); assert.equal(e.next, b);
});
check('one the player picked is first, in every way of flying, and only once', () => {
  for (const [name, way] of Object.entries(WAYS)) {
    const w = pass(NORTH, 3000, 700), { engagement: e, effects } = w; w.step(.3); way.ready(w); const far = effects.targets.slice(0, 5).filter((t) => t !== e.next).at(-1), at = far.position.clone().sub(w.flight.position).normalize();
    e.select(w.flight, { direction: at }); assert.equal(e.chosen, far, name); assert.equal(e.next, far, 'the mark goes to it'); w.step(.4); assert.equal(e.next, far, 'and stays'); assert(way.drop(w)); assert.equal(effects.lastMunition.target, far); assert.equal(e.chosen, null);
    e.select(w.flight, { direction: far.position.clone().sub(w.flight.position).normalize() });
    assert.notEqual(e.next, far, 'selecting the same target again cannot steal the next round');
    assert(way.drop(w)); assert.notEqual(effects.lastMunition.target, far);
  }
});
check('a second goes to the one that needs it most, and only when each that stands has one', () => {
  const w = pass(NORTH, 3000, 700), { engagement: e, effects } = w, [a, b, c] = effects.targets; for (const t of effects.targets) if (t !== a && t !== b && t !== c) t.destroyed = true; w.step(.2); const drop = () => WAYS.keys.drop(w);
  assert(drop()); w.step(.4); assert(drop()); w.step(.4); assert.equal(e.targetsWithout?.() ?? new Set(effects.bombs.map((o) => o.target)).size, 1 + Number(!e.targetsWithout)); assert(drop()); assert.equal(new Set(effects.bombs.map((o) => o.target)).size, 3);
  // The one with most left once those on their way are in: here it is made hard enough to need two.
  c.hp = c.maxHp = 40; assert(drop()); assert.equal(effects.lastMunition.target, c); 
  // One that stands out of reach keeps the rest from being spent on what has one already.
  const v = pass(NORTH, 3000, 700); for (const [i, t] of v.effects.targets.entries()) if (i > 1) t.destroyed = true; const out = v.effects.targets[1]; v.step(.2); v.engagement.chosen = v.effects.targets[0]; assert(WAYS.keys.drop(v)); out.position.set(9000, 0, 9000); const had = v.flight.bombs;
  assert(!WAYS.keys.drop(v) && v.flight.bombs === had, 'not a second with another standing'); return v.engagement.notice;
});
check('its target gone, it takes another that has none, once, and else goes on to the place', () => {
  const w = pass(NORTH, 3000, 700), { engagement: e, effects } = w; w.step(.3); assert(WAYS.keys.drop(w)); const b = effects.lastMunition, t = b.target; assert(WAYS.keys.drop(w)); const taken = effects.lastMunition.target; w.step(3);
  effects.damage(t, 99, t.position); w.step(.1); const second = b.target; assert(second !== t && second !== taken && !second.destroyed, 'one without'); w.finish(); assert(second.destroyed && w.landed.some((l) => l.bomb === b && l.near.t === second), 'and hits it');
  const v = pass(NORTH, 3000, 700); v.step(.3); assert(WAYS.keys.drop(v)); const m = v.effects.lastMunition; v.step(2); v.effects.damage(m.target, 99, m.target.position); v.step(.1); const last = m.target, place = last.position.clone(); v.effects.damage(last, 99, last.position); v.step(.1); assert.equal(m.target, last, 'once only'); v.finish(); assert(m.strike.position.distanceTo(place) < 8, `${round(m.strike.position.distanceTo(place))} m from where it stood`);
  assert(v.effects.targets.filter((o) => o.destroyed).length === 2, 'and nothing else is lost');
});
check('what is said to be in reach is hit, over the whole of the reach', () => {
  let asked = 0, sent = 0, hit = 0; const missed = [];
  for (const height of [60, 150, 500, 1500, 3000, 5000]) for (const climb of [-25, 0, 20]) for (const speed of [90, 170, 300]) for (const off of [0, 25, 50, 75]) for (const back of [500, 900, 1400, 2200, 4000, 7000]) {
    if (climb < 0 && height < 500) continue; asked++;
    const w = world({ at: V3(), towards: NORTH, height, speed, climb }), t = w.effects.targets[asked % 6]; for (const o of w.effects.targets) if (o !== t) o.destroyed = true;
    const go = V3(Math.sin(asked), 0, Math.cos(asked)); const start = w.flight.position.copy(t.position).addScaledVector(go, -back);
    // Height above the ground under the aircraft. The target can be on lower ground across the island.
    start.y = height + groundHeight(start.x, start.z);
    w.fly(go.clone().applyAxisAngle(UP, off * DEG * (asked % 2 ? 1 : -1))); w.step(.02);
    if (!WAYS.keys.drop(w)) continue; sent++; w.finish(); if (t.destroyed) hit++; else missed.push(`${height} m up, ${climb} degrees, ${speed} m/s, ${off} off, ${back} m`);
  }
  assert(sent > asked * .55, `${sent} of ${asked} in reach`); assert(hit === sent, `${sent - hit} of ${sent} missed: ${missed.slice(0, 4).join('; ')}`); return { asked, sent, hit };
});
check('it brings down whatever one bomb did: every vehicle, and the ship', () => {
  const w = pass(NORTH, 3000, 700), ship = w.effects.targets.find((t) => t.ship); for (const t of w.effects.targets) if (t !== ship) t.destroyed = true; w.flight.position.copy(ship.position).add(V3(0, 500, 3500)); w.fly(NORTH); w.step(.2); WAYS.keys.ready(w); assert(WAYS.keys.drop(w)); w.finish(); assert(ship.destroyed && w.landed.length === 1);
});
check('the choosing costs next to nothing', () => { const w = pass(NORTH, 3000, 700); w.step(.3); const t = performance.now(); for (let n = 0; n < 2000; n++) w.engagement.seek(w.flight); const ms = (performance.now() - t) / 2000; assert(ms < .3, `${round(ms, 2)} ms`); return { ms: round(ms, 4) }; });
check('the gun and rockets hit a target that drives', () => {
  const w = pass(NORTH, 2700, 1100), t = w.effects.convoy.movers[2].target; w.step(1); const at = t.position.clone().add(V3(0, 1, 0)), up = V3(0, 1, 0); w.effects.shots.push({ position: at.clone().addScaledVector(t.velocity, .05).addScaledVector(up, 40), velocity: V3(0, -800, 0), age: 0 }); w.step(.1); assert.equal(t.hp, 2);
  const mesh = new THREE.Group(); mesh.position.copy(t.position).addScaledVector(t.velocity, .1).add(V3(0, 40, 0)); w.engagement.missiles.push({ mesh, position: mesh.position, velocity: V3(0, -400, 0), age: 2, rocket: true, trail: 0 }); w.step(.3); assert(t.destroyed);
});
if (failed) { console.log(`${failed} failed`); process.exitCode = 1; }
