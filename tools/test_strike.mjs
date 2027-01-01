// One press, one missile, one target, and the next press takes the next target: from each way of flying, low and high, straight and
// turning, and with the targets standing or driving.
// Then a salvo, one press for every boxed target: how it leaves, what is seen of it from behind the aircraft and from behind its
// last missile, and that nothing is left owed.
//   node tools/test_strike.mjs [folder]   a folder with an earlier src, physics.js and vendor, which should fail
//   --trace   where every missile of the passes came down
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const args = process.argv.slice(2), trace = args.includes('--trace'); if (trace) args.splice(args.indexOf('--trace'), 1);
const from = args[0] ? pathToFileURL(resolve(args[0]) + '/') : new URL('..', import.meta.url), load = (path) => import(new URL(path, from).href);
globalThis.window ||= Object.assign(new EventTarget(), { innerWidth: 1920, innerHeight: 1080 }); globalThis.document ||= new EventTarget();
const THREE = await load('vendor/three.module.js'), { Effects } = await load('src/effects.js'), { Engagement, BRIMSTONE } = await load('src/engagement.js'), { Flight, groundHeight, bombStep } = await load('physics.js'), { STEP } = await load('src/sim.js'), { ChaseCamera, MunitionCamera } = await load('src/camera.js'), { releaseBomb = (e, effects, flight, craft) => effects.dropBomb(flight, craft) } = await load('src/touch.js');
const V3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), UP = V3(0, 1, 0), DEG = Math.PI / 180, round = (v, d = 1) => +v.toFixed(d);
let failed = 0; const check = (name, run) => { try { const said = run(); console.log('PASS', name, said === undefined ? '' : JSON.stringify(said)); } catch (error) { failed++; console.log('FAIL', name, String(error.message).split('\n')[0]); } };

// `turn` is how fast the aircraft goes round, in degrees a second, banked as it would be; `climb` the angle of its path.
function world({ at, towards, height, speed = 190, turn = 0, climb = 0, ship = true, roll = 0 }) {
  const scene = new THREE.Scene(), library = { has: (n) => ship || n !== 'practice_ship', asset: () => new THREE.Group() }, effects = new Effects(library, scene, new THREE.PlaneGeometry(1, 1), null);
  const flight = new Flight(), away = towards.clone().setY(0).normalize(), store = () => flight.position.clone().addScaledVector(flight.basis().up, -.7), rate = turn * DEG, bank = Math.atan(speed * rate / 9.81);
  const craft = { resetMissiles() {}, resetRockets() {}, resetStores() {}, releaseStore: store }, engagement = new Engagement(library, scene, effects, craft, null);
  // One press, one missile, until a check asks for the salvo.
  engagement.salvo = false;
  flight.reset(); flight.onGround = flight.grounded = false; flight.airborneTime = 60; flight.gear = false; flight.crashed = false;
  const w = { effects, engagement, flight, craft, aim: { direction: away.clone(), active: true }, time: 0, landed: [], sent: [] };
  w.fly = (path) => {
    const flat = path.clone().setY(0).normalize(), right = flat.clone().cross(UP), go = flat.clone().multiplyScalar(Math.cos(climb * DEG)).addScaledVector(UP, Math.sin(climb * DEG));
    flight.velocity.copy(go).multiplyScalar(speed); w.aim.direction.copy(go);
    const back = go.clone().negate(), level = right.clone().cross(go), over = level.clone().multiplyScalar(Math.cos(bank)).addScaledVector(right, -Math.sin(bank)).normalize(), side = over.clone().cross(back).normalize();
    flight.attitude.setFromRotationMatrix(new THREE.Matrix4().makeBasis(side, over, back));
    if (roll) flight.attitude.multiply(new THREE.Quaternion().setFromAxisAngle(V3(0, 0, 1), roll * DEG));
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
check('a salvo is how it fires from the start, and the choice outlives a sortie', () => {
  const scene = new THREE.Scene(), library = { has: () => true, asset: () => new THREE.Group() }, effects = new Effects(library, scene, new THREE.PlaneGeometry(1, 1), null), e = new Engagement(library, scene, effects, {}, null);
  assert(e.salvo, 'SALVO from the start'); e.salvo = false; e.reset(); assert(!e.salvo, 'SINGLE is kept'); e.salvo = true; e.reset(); assert(e.salvo);
});
// Every target it could box, and the racks as they hang: even places on the left, odd ones on the right.
const salvo = (w) => { w.engagement.salvo = true; w.engagement.boxed.length = 0; w.engagement.boxed.push(...w.effects.targets.filter((t) => !t.destroyed && t.position.x < 0 && !w.engagement.outOf(t, w.flight.position, w.flight.velocity))); return w.engagement.boxed.length; };
const racks = (w) => { w.craft.releaseStore = (i) => V3(i % 2 ? 2.4 : -2.4, -.9, .75).applyQuaternion(w.flight.attitude).add(w.flight.position); return w; };
const LOOKS = [['level at 400 m', 2300, 400, 0], ['level at 1400 m', 4500, 1400, 0], ['in a shallow dive', 3000, 900, -10]];
const press = (w) => w.effects.dropBomb(w.flight, w.craft), out = (w) => w.effects.bombs.length + (w.effects.leaving?.length || 0);
check('a salvo spends only what is boxed, and never one twice', () => {
  const w = pass(NORTH, 3000, 500), { flight, effects, engagement: e } = w;
  w.step(.1); e.salvo = true;
  assert(!press(w) && flight.bombs === 6, 'nothing boxed, nothing spent'); assert.match(e.notice, /NO BOXED/);
  const [a, b, c] = effects.targets;
  e.boxed.push(a, b, b, c); b.destroyed = true;
  assert(press(w)); w.step(.6);
  assert.deepEqual(effects.bombs.map((m) => m.target.name).sort(), [a.name, c.name].sort()); assert.equal(flight.bombs, 4);
  assert(!press(w), 'an immediate repeat cannot reuse the boxes');
  e.boxed.push(a, c); assert(!press(w), 'no second shot at an occupied target');
  flight.bombs = 1; e.boxed.push(...effects.targets.slice(3)); assert(press(w) && flight.bombs === 0 && effects.bombs.length === 3);
  e.boxed.push(effects.targets[4]); assert(!press(w)); assert.match(e.notice, /RELOADING/);
  e.reset(); assert(!e.boxed.length);
});
check('they leave one after another, from one side and then the other, the farthest last, and every one hits', () => {
  const said = [];
  for (const [what, back, height, climb] of LOOKS) {
    const w = racks(pass(NORTH, back, height, { climb })), { flight, effects } = w; w.step(.1); const n = salvo(w); assert(n >= 5, `${n} boxed ${what}`);
    const far = [...w.engagement.boxed].sort((p, q) => q.position.distanceTo(flight.position) - p.position.distanceTo(flight.position))[0];
    let sounds = []; effects.audio = new Proxy({ missileLaunch: (loud) => sounds.push(loud ?? 1) }, { get: (own, name) => own[name] || (() => {}) });
    const left = [], seen = new Set(), start = w.time; assert(press(w)); const followed = effects.lastMunition; assert.equal(followed.target, far, `the one to follow is for the farthest ${what}`);
    const note = () => { for (const b of effects.bombs) if (!seen.has(b)) { seen.add(b); left.push({ b, at: w.time - start, side: Math.sign(b.position.clone().sub(flight.position).applyQuaternion(flight.attitude.clone().invert()).x) }); } };
    for (note(); w.time - start < .7; ) { w.step(STEP); note(); }
    assert.equal(left.length, n, `${left.length} of ${n} away ${what}`); assert.equal(left.at(-1).b, followed, 'and it leaves last'); assert.equal(effects.lastMunition, followed);
    for (let i = 1; i < left.length; i++) { assert(left[i].at > left[i - 1].at + .02, `two together ${what}`); assert.equal(left[i].side, -left[i - 1].side, `the same side twice ${what}`); }
    assert(left.at(-1).at <= .55, `the last leaves after ${round(left.at(-1).at, 2)} s`);
    assert(sounds.length === n && sounds[0] === 1 && sounds.slice(1).every((v) => v < .5), `heard as ${sounds}`);
    const targets = left.map((l) => l.b.target); w.finish(); assert(targets.every((t) => t.destroyed), `${targets.filter((t) => !t.destroyed).length} of ${n} missed ${what}`); said.push(n);
  }
  return said;
});
check('over the whole of the reach every missile of a salvo reaches its target', () => {
  let asked = 0, sent = 0, hit = 0; const missed = [];
  for (const height of [90, 300, 1100, 2200]) for (const back of [1500, 3000, 5000]) for (const turn of [0, 5, -5]) for (const off of [0, 30]) {
    const w = racks(pass(NORTH, back, height, { turn })); w.fly(NORTH.clone().applyAxisAngle(UP, off * DEG)); w.step(.3); w.effects.convoy?.movers.forEach((m) => { m.time += height / 20; });
    const n = salvo(w); if (!n) continue; asked += n; if (!press(w)) continue; w.step(.7); const bombs = [...w.effects.bombs]; sent += bombs.length; const targets = bombs.map((b) => b.target); w.finish();
    for (const [i, t] of targets.entries()) if (t.destroyed) hit++; else missed.push(`${height} m up, ${back} m, turning ${turn}, ${off} off: ${t.name} ${bombs[i].strike ? round(bombs[i].strike.position.distanceTo(t.position)) : '?'} m`);
  }
  assert(sent === asked && sent > 300, `${sent} of ${asked} sent`); assert(hit === sent, `${sent - hit} of ${sent} missed: ${missed.slice(0, 4).join('; ')}`); return { sent, hit };
});
// What of the aircraft a missile may not pass through: the body, the wing and the fin, as boxes in its own frame.
const AIRFRAME = [[-.9, .9, -.9, 1, -8, 8], [-5.5, 5.5, -.25, .15, 0, 4], [-.2, .2, 0, 3, 3, 7]], SHAPE = [[0, 0, -8], [-5.5, 0, 3], [5.5, 0, 3], [0, 3, 6], [0, -.6, 7]];
check('in the usual view every missile is seen at once, lit, ahead and clear of the others, and none passes through the aircraft', () => {
  const said = [];
  for (const six of [false, true]) for (const [what, back, height, climb] of LOOKS) for (const [wide, tall] of [[844, 390], [667, 375], [1600, 900]]) {
    const w = racks(pass(NORTH, back, height, { climb })), { flight, effects } = w, chase = new ChaseCamera(wide / tall), { camera } = chase; chase.update(1 / 60, flight, w.aim, true, true); w.step(.1);
    // The sixth vehicle, which stands far off, is brought among the others: all six racks then empty.
    if (six) { const t = effects.targets[5]; effects.convoy.movers = effects.convoy.movers.filter((m) => m.target !== t); t.position.set(-900, effects.targets[0].position.y, -4250); }
    const n = salvo(w); assert(!six || n === 6, `${n} boxed of six`); assert(press(w)); let best = null, clear = Infinity; const start = w.time;
    const project = (p) => { const q = p.clone().project(camera); return q.z > -1 && q.z < 1 ? [(q.x * .5 + .5) * wide, (.5 - q.y * .5) * tall] : null; };
    for (let frame = 1; frame <= 60; frame++) {
      // The aircraft gathering speed, as it does with its reheat lit, which is the harder case for getting ahead of it.
      flight.velocity.addScaledVector(flight.basis().forward, 7 * 2 * STEP);
      w.step(2 * STEP); chase.update(2 * STEP, flight, w.aim, true); camera.updateMatrixWorld(true);
      const jet = SHAPE.map((p) => project(V3(...p).applyQuaternion(flight.attitude).add(flight.position))).filter(Boolean), xs = jet.map((p) => p[0]), ys = jet.map((p) => p[1]);
      const seen = effects.bombs.filter((b) => {
        const local = b.position.clone().sub(flight.position).applyQuaternion(flight.attitude.clone().invert());
        for (const [x0, x1, y0, y1, z0, z1] of AIRFRAME) clear = Math.min(clear, Math.hypot(Math.max(0, x0 - local.x, local.x - x1), Math.max(0, y0 - local.y, local.y - y1), Math.max(0, z0 - local.z, local.z - z1)));
        return b.burning && local.z < -4 && project(b.position);
      }).map((b) => project(b.position)).filter(([x, y]) => x > 4 && x < wide - 4 && y > 4 && y < tall - 4 && !(x > Math.min(...xs) && x < Math.max(...xs) && y > Math.min(...ys) && y < Math.max(...ys)));
      let apart = Infinity; for (let i = 0; i < seen.length; i++) for (let j = 0; j < i; j++) apart = Math.min(apart, Math.hypot(seen[i][0] - seen[j][0], seen[i][1] - seen[j][1]));
      if (!best || seen.length > best.seen || seen.length === best.seen && apart > best.apart) best = { seen: seen.length, apart, at: w.time - start };
    }
    assert(clear > .3, `one passes ${round(clear, 2)} m from the aircraft ${what}`);
    assert(best.seen === n && best.apart >= wide * .022, `${what} at ${wide}x${tall}: ${best.seen} of ${n} seen at once, ${Math.round(best.apart)} px apart`); if (wide === 844) said.push(`${best.seen} ${Math.round(best.apart)}px at ${round(best.at)}s`);
  }
  return said;
});
check('whoever holds on the last sees the others go off ahead of it', () => {
  const said = [];
  for (const [what, back, height, climb] of [...LOOKS, ['low', 2600, 120, 0], ['high', 5000, 2200, 0], ['close', 1600, 500, 0]]) for (const [wide, tall] of [[844, 390], [667, 375]]) {
    const w = racks(pass(NORTH, back, height, { climb })), { effects } = w; w.step(.1); const n = salvo(w); assert(press(w)); const followed = effects.lastMunition;
    const camera = new THREE.PerspectiveCamera(52, wide / tall, .5, 40000), view = new MunitionCamera((x, z) => Math.max(0, groundHeight(x, z)), () => effects.targets), done = new Set(); let others = 0, seen = 0;
    for (let k = 0; k < 60 / STEP && out(w); k++) {
      const flying = [...effects.bombs]; w.step(STEP); const on = view.update(camera, followed, true, STEP);
      for (const b of flying) if (b.strike && !done.has(b)) { done.add(b); if (b === followed) continue; others++; camera.updateMatrixWorld(true); const p = b.strike.position.clone().add(V3(0, 3, 0)).project(camera), on_ = followed.strike ? 0 : 1; if (on && on_ && p.z < 1 && Math.abs(p.x) < .95 && Math.abs(p.y) < .9) seen++; }
    }
    assert(others === n - 1 && seen === others, `${seen} of ${n - 1} others seen ${what} at ${wide}x${tall}`); if (wide === 844) said.push(seen);
  }
  return said;
});
// The aircraft as the rebuilt page draws it, without what it carries, its skin sorted into half-metre cells: how near a point is to it.
const skin = await (async () => {
  const { readFileSync } = await import('node:fs'), { fileURLToPath } = await import('node:url'), kept = globalThis.fetch;
  globalThis.fetch = async (u) => { const b = readFileSync(fileURLToPath(u)); return { ok: true, arrayBuffer: async () => b.buffer.slice(b.byteOffset, b.byteOffset + b.length), json: async () => JSON.parse(b) }; };
  const drawn = await import('../vendor/three.module.js'), { Jet, loadKit } = await import('../rebuild/picture/jet.js'), data = new URL('../rebuild/picture/data/', import.meta.url).href, kit = await loadKit(data, 'jet'), fine = await loadKit(data, 'jet_near');
  Object.assign(kit.parts, fine.parts); globalThis.fetch = kept;
  const jet = new Jet(new drawn.Scene(), new drawn.Group(), { kit, skin: {} }); jet.held = true; jet.show('near');
  // As it flies: wheels up and every surface at rest.
  const { Flight: Drawn } = await import('../physics.js'), still = new Drawn(); still.reset(); still.position.set(0, 0, 0); still.attitude.identity(); still.gear = false; still.gearPosition = 0; jet.update(still); jet.root.position.set(0, 0, 0); jet.root.quaternion.identity(); jet.root.updateMatrixWorld(true);
  const seats = jet.stores.map((g) => { const p = g.getWorldPosition(new drawn.Vector3()); return [p.x, p.y, p.z]; }), cells = new Map(), corner = new drawn.Vector3(), CELL = .5, of = (x) => Math.floor(x / CELL);
  jet.levels.near.body.traverse((o) => {
    if (!o.isMesh || o.name === 'brimstone' || /asraam/.test(o.parent?.name)) return; const p = o.geometry.attributes.position, index = o.geometry.index, n = index ? index.count : p.count;
    for (let i = 0; i < n; i += 3) {
      const t = new THREE.Triangle(...[0, 1, 2].map((k) => { corner.fromBufferAttribute(p, index ? index.getX(i + k) : i + k).applyMatrix4(o.matrixWorld); return V3(corner.x, corner.y, corner.z); })), box = new THREE.Box3().setFromPoints([t.a, t.b, t.c]);
      for (let x = of(box.min.x); x <= of(box.max.x); x++) for (let y = of(box.min.y); y <= of(box.max.y); y++) for (let z = of(box.min.z); z <= of(box.max.z); z++) { const key = `${x},${y},${z}`; if (!cells.has(key)) cells.set(key, []); cells.get(key).push(t); }
    }
  });
  const q = V3();
  return { seats: seats.map((s) => V3(...s)), near(at) { let best = CELL; for (let x = -1; x <= 1; x++) for (let y = -1; y <= 1; y++) for (let z = -1; z <= 1; z++) for (const t of cells.get(`${of(at.x) + x},${of(at.y) + y},${of(at.z) + z}`) || []) { const d = t.closestPointToPoint(at, q).distanceTo(at); if (d < best) best = d; } return best; } };
})();
const onTheRacks = (w) => { w.craft.releaseStore = (i) => skin.seats[i].clone().applyQuaternion(w.flight.attitude).add(w.flight.position); return w; };
check('however the aircraft is banked, turning or rolling, no missile comes through what is drawn of it', () => {
  const said = {};
  for (const [what, opts, rolling] of [['level', {}], ['banked 60', { roll: 60 }], ['banked 90 right', { roll: 90 }], ['banked 90 left', { roll: -90 }], ['on its back', { roll: 180 }], ['turning hard', { turn: 12 }], ['rolling right', {}, 3.5], ['rolling left', {}, -3.5], ['rolling off its back', { roll: 180 }, 3.5]]) for (const single of [false, true]) {
    const w = onTheRacks(pass(NORTH, 2700, 700, opts)), { flight, effects } = w; w.step(.3);
    if (!single) salvo(w); const first = press(w); assert(first); if (single) for (let i = 0; i < 5; i++) { w.step(.06); press(w); }
    let clear = Infinity, sent = 0;
    for (let f = 0; f < 1.4 / STEP; f++) {
      if (rolling && f * STEP < .8) flight.attitude.multiply(new THREE.Quaternion().setFromAxisAngle(V3(0, 0, 1), rolling * STEP));
      w.step(STEP); sent = Math.max(sent, effects.bombs.length); const back = flight.attitude.clone().invert();
      for (const b of effects.bombs) {
        const at = b.position.clone().sub(flight.position).applyQuaternion(back); if (b.age > 1.3 || at.length() > 12) continue;
        const nose = b.velocity.clone().normalize().applyQuaternion(back);
        // The length of it, nose to tail.
        for (const s of [-.85, -.45, 0, .45, .9]) clear = Math.min(clear, skin.near(at.clone().addScaledVector(nose, s)));
      }
    }
    assert(sent >= 5, `${sent} sent ${what}`); assert(clear > .1, `${single ? 'one of six presses' : 'one of a salvo'} comes to ${round(clear, 2)} m ${what}`); said[what] = Math.min(said[what] ?? 9, round(clear, 2));
  }
  return said;
});
check('the eye that follows a missile from the press is outside the aircraft all the way out, whichever way up that is', () => {
  const said = [];
  for (const [what, back, height, climb, roll] of [...LOOKS.map((l) => [...l, 0]), ['on its back', 2700, 700, 0, 180], ['banked', 2700, 700, 0, 75]]) for (const single of [false, true]) {
    const w = onTheRacks(pass(NORTH, back, height, { climb, roll })), { flight, effects } = w; w.step(.3); if (!single) salvo(w); assert(press(w));
    const followed = effects.lastMunition, camera = new THREE.PerspectiveCamera(52, 844 / 390, .8, 40000), view = new MunitionCamera((x, z) => Math.max(0, groundHeight(x, z)), () => effects.targets);
    let clear = Infinity, frames = 0;
    for (let f = 0; f < 1.6 / STEP; f++) {
      flight.velocity.addScaledVector(flight.basis().forward, 7 * STEP); w.step(STEP); if (!view.update(camera, followed, true, STEP)) continue; frames++;
      const eye = camera.position.clone().sub(flight.position).applyQuaternion(flight.attitude.clone().invert());
      for (const [x0, x1, y0, y1, z0, z1] of AIRFRAME) clear = Math.min(clear, Math.hypot(Math.max(0, x0 - eye.x, eye.x - x1), Math.max(0, y0 - eye.y, eye.y - y1), Math.max(0, z0 - eye.z, eye.z - z1)));
      clear = Math.min(clear, skin.near(eye) < .5 ? skin.near(eye) : Infinity);
    }
    // The lens cuts away whatever is nearer than 0.8 m.
    assert(frames > 100, `${frames} frames followed ${what}`); assert(clear > 1, `the eye comes to ${round(clear, 2)} m ${what}${single ? ', one of a salvo' : ''}`); said.push(round(clear, 1));
  }
  return said;
});
check('from high up and in a dive, every missile of a salvo is still in the picture three seconds after the press', () => {
  const said = [];
  for (const [what, back, height, climb] of LOOKS.slice(1)) for (const [wide, tall] of [[844, 390], [667, 375], [1600, 900]]) {
    const w = racks(pass(NORTH, back, height, { climb })), { flight, effects } = w, chase = new ChaseCamera(wide / tall), { camera } = chase; chase.update(1 / 60, flight, w.aim, true, true); w.step(.1);
    const n = salvo(w); assert(press(w));
    for (let frame = 1; frame <= 180; frame++) { flight.velocity.addScaledVector(flight.basis().forward, 7 * 2 * STEP); w.step(2 * STEP); chase.update(2 * STEP, flight, w.aim, true); }
    camera.updateMatrixWorld(true);
    const seen = effects.bombs.filter((b) => { const p = b.position.clone().project(camera); return p.z > -1 && p.z < 1 && Math.abs(p.x) < .99 && Math.abs(p.y) < .99; }).length;
    assert(seen === n, `${seen} of ${n} in the picture after three seconds ${what} at ${wide}x${tall}`); if (wide === 844) said.push(seen);
  }
  return said;
});
check('a target that goes before its missile has left keeps it on the rack, and nothing is left owed by a second press, a pause, a crash or a new sortie', () => {
  const begin = () => { const w = racks(pass(NORTH, 3000, 500)); w.step(.1); const n = salvo(w); assert(press(w)); assert(w.effects.leaving?.length, 'all are away at the press: nothing waits its turn'); return { w, n }; };
  { const { w, n } = begin(), { flight, effects, engagement: e } = w; const followed = effects.lastMunition, gone = effects.leaving[0].target; gone.destroyed = true; w.step(.7); assert.equal(flight.bombs, 6 - (n - 1), 'it stays on the rack'); assert(effects.bombs.every((b) => b.target !== gone)); assert.equal(effects.lastMunition, followed); }
  { const { w } = begin(), { effects } = w, last = effects.leaving.at(-1), before = effects.lastMunition; assert.equal(before, last); last.target.destroyed = true; w.step(.7); assert(last.cancelled && effects.lastMunition !== last && effects.bombs.includes(effects.lastMunition), 'the one to follow is one that flies'); }
  { const { w, n } = begin(), { flight, effects, engagement: e } = w; const had = effects.leaving.length; salvo(w); assert.equal(press(w), false); assert.equal(effects.leaving.length, had); w.step(.7); assert.equal(flight.bombs, 6 - n); assert.equal(new Set(effects.bombs.map((b) => b.target)).size, effects.bombs.length, 'one each'); }
  { const { w } = begin(), { flight, effects } = w; const followed = effects.lastMunition; effects.holdFire(); assert(followed.cancelled); w.step(1); assert.equal(flight.bombs, 5, 'a pause ends the launch'); assert.equal(effects.bombs.length, 1); assert.equal(effects.lastMunition, effects.bombs[0]); assert(!w.engagement.taken(followed.target), 'and what was not sent is free'); }
  { const { w } = begin(), { flight, effects } = w; flight.crashed = true; effects.step(STEP, flight); assert.equal(effects.leaving.length, 0); assert.equal(flight.bombs, 5); }
  { const { w } = begin(), { effects } = w; effects.reset(); assert(!effects.leaving.length && !effects.bombs.length && !effects.lastMunition); }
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
  const top = Math.max(...seen.map((s) => s.y)), burnt = seen.filter((s) => s.burning); assert(clear > 1.2, `${round(clear ?? 0)} m under when it lights`); assert(burnt[0].age > .1 && burnt.at(-1).age < 4 && burnt.length > 60, 'it burns for a while and goes out');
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
check('what is said to be in reach is hit, over the whole of the reach, by a single one and by the last of a salvo', () => {
  let asked = 0, sent = 0, hit = 0; const missed = [];
  for (const push of [1, BRIMSTONE?.last ?? 1])
  for (const height of [60, 150, 500, 1500, 3000, 5000]) for (const climb of [-25, 0, 20]) for (const speed of [90, 170, 300]) for (const off of [0, 25, 50, 75]) for (const back of [500, 900, 1400, 2200, 4000, 7000]) {
    if (climb < 0 && height < 500) continue; asked++;
    const w = world({ at: V3(), towards: NORTH, height, speed, climb }), t = w.effects.targets[asked % 6]; for (const o of w.effects.targets) if (o !== t) o.destroyed = true;
    const go = V3(Math.sin(asked), 0, Math.cos(asked)); const start = w.flight.position.copy(t.position).addScaledVector(go, -back);
    // Height above the ground under the aircraft. The target can be on lower ground across the island.
    start.y = height + groundHeight(start.x, start.z);
    w.fly(go.clone().applyAxisAngle(UP, off * DEG * (asked % 2 ? 1 : -1))); w.step(.02);
    if (!WAYS.keys.drop(w)) continue; sent++; w.effects.lastMunition.push = push; w.finish(); if (t.destroyed) hit++; else missed.push(`${height} m up, ${climb} degrees, ${speed} m/s, ${off} off, ${back} m`);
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
