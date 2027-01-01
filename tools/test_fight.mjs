// The fight as the rebuilt picture draws it, without a browser: the real models, smoke tables and simulation, and what each
// weapon and each kill puts into the scenes. Shaders are compiled when given a validator.
//   node tools/test_fight.mjs [path/to/glslang]        (chained from test_flight.mjs)
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const pass = (name, data = {}) => console.log('PASS', name, JSON.stringify(data)), kept = [globalThis.fetch, globalThis.createImageBitmap], bytes = {};
globalThis.fetch = async (u) => { const b = readFileSync(fileURLToPath(u)); bytes[path.basename(fileURLToPath(u))] = b.length; return { ok: true, blob: async () => ({}), arrayBuffer: async () => b.buffer.slice(b.byteOffset, b.byteOffset + b.length), json: async () => JSON.parse(b) }; }; globalThis.createImageBitmap = async () => ({ width: 4, height: 4 });
const THREE = await import('../vendor/three.module.js'), { loadFight } = await import('../rebuild/game/fight.js'), { openLibrary } = await import('../rebuild/game/library.js'), { Airframe } = await import('../rebuild/game/airframe.js');
const { Jet, loadKit } = await import('../rebuild/picture/jet.js'), { Flight, groundHeight } = await import('../physics.js'), { Sim } = await import('../src/sim.js'), { Effects } = await import('../src/effects.js'), { Engagement } = await import('../src/engagement.js');
const { shared, SEA } = await import('../rebuild/picture/glsl.js'); const V3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z); shared.pixel.value = 2 * Math.tan(27 * Math.PI / 180) / 1080;
const library = await openLibrary(), kit = await loadKit(new URL('../rebuild/picture/data/', import.meta.url).href, 'jet'), sheets = { a: { value: {} }, b: { value: {} } };

async function world(phone = false) {
  const scene = new THREE.Scene(), followed = new Set(), picture = { renderer: { initTexture() {} }, scene, aloft: new THREE.Scene(), points: new THREE.Scene(), textures: [], finish: { add(o) { o.traverse((m) => m.isMesh && followed.add(m)); } }, jet: null, blasts: { mesh: { material: { uniforms: sheets } } } };
  picture.jet = new Jet(scene, picture.aloft, { kit, skin: {} }); const fight = await loadFight(picture, { phone }); const hidden = new THREE.Scene(), effects = new Effects(library, hidden, new THREE.PlaneGeometry(1, 1), null), aircraft = new Airframe(picture.jet), engagement = new Engagement(library, hidden, effects, aircraft, null), flight = new Flight(), sim = new Sim(), camera = new THREE.PerspectiveCamera(54, 16 / 9, 1.2, 95000);
  // One missile a press.
  engagement.salvo = false;
  fight.reset(); effects.reset(); engagement.reset(); fight.begin({ effects, engagement, flight, aircraft }); flight.reset(); flight.position.set(0, 1500, 4000); flight.velocity.set(0, 0, -200); flight.onGround = flight.grounded = false; flight.gear = false; flight.gearPosition = 0; flight.airborneTime = 30; flight.throttle = flight.spool = .8;
  const w = { picture, fight, effects, engagement, flight, aircraft, sim, camera, followed, clock: 0, firing: false, look: null };
  w.frame = (dt = 1 / 60, stepped = true) => {
    if (stepped) { sim.advance(dt, { flight, engagement, effects, aim: { active: false }, instructor: { update: () => ({ pitch: 0, roll: 0, yaw: 0, throttle: 0 }) }, commands: () => ({}), firing: () => w.firing }); }
    sim.present(flight, engagement.airTargets, engagement.missiles, effects.bombs); if (stepped) effects.draw(dt, flight, null);
    if (w.look) { camera.position.copy(w.look.position).add(V3(25, 8, 30)); camera.lookAt(w.look.position); } camera.updateMatrixWorld(true); aircraft.update(0, flight); w.clock += dt;
    fight.frame({ stepped, lag: 0, hitFlash: effects.hitFlash }); fight.update({ flight, camera, dt, clock: w.clock }); sim.restore(flight);
  };
  w.run = (seconds) => { for (let i = 0; i < seconds * 60; i++) w.frame(); }; return w;
}
const seen = (o) => { for (let p = o; p; p = p.parent) if (!p.visible) return false; return true; }, count = (w) => ({ smoke: w.fight.smoke.geometry.instanceCount, flames: w.fight.flames.geometry.instanceCount, glints: w.fight.glints.geometry.instanceCount });
const finite = (w) => { for (const d of [w.fight.smoke, w.fight.flames, w.fight.glints]) for (const a of Object.values(d.at)) for (let i = 0; i < d.geometry.instanceCount * 4; i++) assert(Number.isFinite(a.array[i])); };
for (const phone of [false, true]) {
  const w = await world(phone), { flight, aircraft, effects, fight, picture: { jet } } = w;
  flight.position.set(-960,700,-1170); w.frame();
  assert.equal(jet.stores.length,6);
  assert.equal(new Set(jet.stores.map(s=>s.parent)).size,2);
  assert.equal(new Set(jet.stores.map(s=>s.getWorldPosition(V3()).toArray().join())).size,6);
  for (const level of Object.keys(jet.levels)) {
    jet.show(level);
    for (const seat of jet.stores) assert.equal(seat.children.filter(seen).length,1);
  }
  for (let i=0;i<6;i++) {
    assert(effects.dropBomb(flight,aircraft));
    assert.equal(jet.stores.filter(seen).length,5-i);
  }
  assert.equal(new Set(effects.bombs.map(b=>b.target)).size,6);
  w.frame(); assert.equal(fight.bodies.bombs.filter(seen).length,6);
  assert(effects.bombs.every(b=>!b.burning && !fight.trails.has(b)));
  w.run(.6); finite(w);
  assert(effects.bombs.every(b=>b.burning && fight.trails.has(b)));
  effects.reload.bombs=24.99; w.frame();
  assert.equal(jet.stores.filter(seen).length,6);
  fight.reset(); assert.equal(fight.trails.size,0); assert(!fight.bodies.bombs.some(seen));
  pass('six separate stores, smoke after ignition and a clean reload',{phone});
}

for (const phone of [false, true]) {
  // The racks refill while the first six are still on their way, so twelve can be in the air, and every one is drawn.
  const w = await world(phone), { flight, aircraft, effects, fight, engagement } = w;
  flight.position.set(-960,700,-1170); w.frame();
  for (let i=0;i<6;i++) assert(effects.dropBomb(flight,aircraft), engagement.refused);
  effects.reload.bombs=24.999; w.frame();
  assert.equal(flight.bombs,6,'the racks are full again');
  for (let i=0;i<6;i++) assert(effects.dropBomb(flight,aircraft), engagement.refused);
  w.frame();
  const drawn = fight.bodies.bombs.filter(seen).length;
  assert.equal(effects.bombs.length,12);
  assert.equal(drawn,12,`${drawn} of 12 in the air are drawn`);
  for (const b of effects.bombs) assert(fight.bodies.bombs.some((o)=>seen(o) && o.position.distanceTo(b.position)<4));
  fight.reset(); assert(!fight.bodies.bombs.some(seen));
  pass('twelve in the air are twelve drawn',{phone});
}

for (const phone of [false, true]) {
  const w = await world(phone), { fight, engagement, effects, flight } = w, objects = () => { let n = 0; for (const s of [w.picture.scene, w.picture.aloft, w.picture.points]) s.traverse((o) => { if (o.isMesh) n++; }); return n; };
  w.look = engagement.airTargets[0]; w.frame(); const made = objects(), report = {};
  for (const t of engagement.airTargets) {
    const e = fight.enemies[t.route.asset], sizes = {}; assert(e, t.name); w.look = t;
    for (const level of Object.keys(e.levels)) { const box = new THREE.Box3(); for (const g of Object.values(e.levels[level].pieces)) { g.visible = true; g.quaternion.identity(); } e.root.position.set(0, 0, 0); e.root.quaternion.identity(); e.root.updateMatrixWorld(true); box.setFromObject(e.levels[level].body); sizes[level] = box.max.x - box.min.x; }
    for (const s of Object.values(sizes)) assert(Math.abs(s - sizes.far) < .06 * sizes.far, `${t.name} is one size at every level: ${JSON.stringify(sizes)}`); w.frame(); assert(seen(e.root) && e.root.position.distanceTo(t.position) < 3); assert(e.stems.length >= 4); report[t.route.asset] = +sizes.far.toFixed(1);
    if (phone) assert(!e.levels.near); w.camera.position.copy(t.position).add(V3(4000, 0, 0)); e.update(t, w.camera, 0, false); assert.equal(e.shown, 'far'); e.update(t, w.camera, 0, true); assert.notEqual(e.shown, 'far', 'one that is hit can come apart');
  }
  pass(`${phone ? 'phone' : 'desktop'}: the three aircraft stand where the simulation has them, whole at every level`, report);

  // The gun, a missile, and a bomb each show from the moment they go. This is what fails where a weapon does not fire.
  const tracers = () => { const { tint, tail } = fight.glints.at; let n = 0; for (let i = 0; i < count(w).glints; i++) if (tint.array[i * 4] > 2.2 && Math.hypot(...tail.array.slice(i * 4, i * 4 + 3)) > 5) n++; return n; }; w.look = flight; w.frame(); assert.equal(tracers(), 0); w.firing = true; w.run(.3); assert(effects.shots.length > 2 && tracers() >= effects.shots.length - 1, 'every round in the air is drawn'); w.firing = false; w.run(3.2); assert.equal(effects.shots.length, 0);
  assert(effects.dropBomb(flight, w.aircraft)); w.frame(); assert.equal(fight.bodies.bombs.filter(seen).length, 1); assert(fight.bodies.bombs[0].position.distanceTo(effects.bombs[0].position) < 4);
  const mig = engagement.airTargets[0], seeker = engagement.seeker; flight.position.copy(mig.position).add(V3(0, 0, 900)); Object.assign(seeker, { enabled: true, warm: 1, dwell: 1, locked: true, target: mig }); assert(engagement.launch(flight)); w.look = engagement.missiles[0]; w.run(.5); assert.equal(fight.bodies.missiles.filter(seen).length, 1); assert(count(w).flames > 0 && count(w).smoke > 0 && fight.smoke.live.length > 4, 'a burning motor and its trail'); finite(w);

  // A kill of each: it burns, chars, sheds parts that are drawn, and is whole again afterwards.
  for (const t of engagement.airTargets) {
    const e = fight.enemies[t.route.asset]; w.look = t; w.run(.1); effects.detonate('missile', t.position.clone(), t); effects.damage(t, 99, t.position); w.frame(); assert(t.lost.length > 0, `${t.name} loses a part`); const out = Object.values(e.loose).filter((g) => g.visible); assert.equal(out.length, t.lost.length); assert(fight.flashes.length > 0 && fight.sparks.length > 0);
    for (const part of t.lost) { const g = Object.entries(e.levels[e.shown].pieces).find(([n]) => n.endsWith(part.name)); assert(!g[1].visible, 'what came off is gone from the aircraft'); }
    w.run(1); const c = count(w); assert(c.flames >= 3 && c.smoke >= (phone ? 8 : 25), `${t.name} burns: ${JSON.stringify(c)}`); assert.equal(e.state.burnt.value, 1); finite(w);
    const before = [fight.time, fight.smoke.live.length, fight.smoke.live[0].age]; w.frame(1 / 60, false); w.frame(1 / 60, false); assert.deepEqual([fight.time, fight.smoke.live.length, fight.smoke.live[0].age], before, 'a pause holds it still');
    t.age = 44.99; w.run(.1); assert(!t.destroyed && e.state.burnt.value === 0 && Object.values(e.marks).every((m) => m.visible)); for (const g of Object.values(e.levels[e.shown].pieces).slice(0, 1)) assert(g.visible);
  }
  // With no room left, what goes is the puff nearest its end. Taking the oldest took a bomb's dust in its first second while older kills smoked on.
  { const s = fight.smoke, soil = (l) => l.filter((q) => q.p.name === 'thrown earth' || q.p.name === 'hanging dust').length; s.clear(); s.burst('soil', V3(0, 50, 0)); const thrown = soil(s.live), filler = { ...s.info.blasts.soil.parts.at(-1), name: 'filler', life: [.5, .5] }; s.step(.2);
    while (s.live.length < s.most * 1.25) s.puff(filler, V3(0, 50, 0)); s.step(.3); for (let i = 0; i < 40; i++) s.puff(filler, V3(0, 50, 0)); assert(thrown > 10 && s.live.length >= s.most * 1.25 && soil(s.live) === thrown, `a fresh burst keeps its dust when the smoke is full: ${soil(s.live)} of ${thrown}`); s.clear(); }
  // On the ground and at sea.
  const pad = effects.targets.find((t) => !t.ship), ship = effects.targets.find((t) => t.ship); w.look = pad; effects.detonate('brimstone', pad.position.clone(), pad); w.run(2); const stand = fight.bodies.stands.find((s) => s.target === pad); assert(!seen(stand.whole) && seen(stand.wreck)); assert(count(w).flames >= 4 && fight.bodies.shards.some(seen)); assert(fight.smoke.live.some((s) => s.p.name === 'thrown earth' || s.p.name === 'hanging dust'));
  fight.smoke.clear(); w.look = ship; effects.detonate('brimstone', ship.position.clone().add(V3(60, 0, 0)).setY(SEA)); w.frame(); w.run(.2); assert(fight.smoke.live.some((s) => s.p.name === 'column'), 'water goes up'); effects.damage(ship, 99, ship.position); w.run(2); assert(seen(fight.bodies.stands.find((s) => s.target === ship).whole)); assert(count(w).flames >= 3);
  assert.equal(objects(), made, 'nothing is made once the game runs'); const u = new Set(); w.picture.scene.traverse((o) => { if (o.isMesh && !o.material.depthWrite) u.add(o); }); assert(![...u].some((m) => w.followed.has(m)), 'a disc of blades is not followed as if it were solid');
  fight.reset(); effects.reset(); engagement.reset(); w.look = flight; flight.position.set(0, 1500, 4000); w.frame(); const c = count(w); assert(c.smoke === 0 && c.flames === 0, `a new sortie is clean: ${JSON.stringify(c)}`); fight.off = true; w.frame(); assert(![fight.smoke, fight.flames, fight.glints].some((d) => d.mesh.visible)); assert(!w.picture.scene.children.some((o) => /mig|mi24|target|ship/.test(o.name) && o.visible));
  pass(`${phone ? 'phone' : 'desktop'}: gun, missile, bomb, three kills, a vehicle and the ship are drawn, and a new sortie is clean`, { meshes: made });
}
for (const sea of [false, true]) { // The player's own aircraft: burnt black, in pieces, down soon, and whole again for the next sortie.
  const w = await world(), { fight, flight, effects, picture } = w, [x, z] = sea ? [-9000, 3000] : [-1000, -4200], floor = sea ? SEA : groundHeight(x, z), rudder = () => Object.values(picture.jet.levels).filter((l) => l.hinges.jet_rudder).every((l) => l.hinges.jet_rudder.hinge.visible);
  w.look = flight; flight.position.set(x, floor + 3, z); flight.velocity.set(300, -30, 0); w.frame(); assert(rudder() && picture.jet.scorched.singed.value === 0); flight.crash('impact'); w.run(.15); assert(!rudder() && fight.pieces.length >= 4 && (sea || fight.pieces.every((p) => p.body.visible)), 'parts come off it'); const parts = new Set(fight.smoke.live.map((s) => s.p.name)); assert(parts.has(sea ? 'column' : 'fireball'), [...parts].join());
  w.run(6); assert.equal(picture.jet.scorched.singed.value, 1); const c = count(w), burn = fight.burns.pool.filter((p) => p.mesh.visible).length; finite(w); if (sea) assert(c.flames === 0 && burn === 0 && fight.pieces.every((p) => !p.body.visible), JSON.stringify(c)); else assert(c.flames >= 5 && burn >= 1, `it burns on burnt ground: ${c.flames} ${burn}`);
  fight.reset(); effects.reset(); flight.reset(); w.frame(); assert(rudder() && picture.jet.scorched.singed.value === 0 && fight.pieces.every((p) => !p.body.visible) && !fight.burns.pool.some((p) => p.mesh.visible), 'and it is whole again'); pass(`a lost aircraft ${sea ? 'goes into the sea with its fire out' : 'burns where it stops'}`, { flames: c.flames });
}
for (const phone of [false, true]) { // Along the ground: skin on tarmac throws sparks, skin or wheels on grass throw up turf, and rolling on the runway does neither.
  const w = await world(phone), { fight, flight } = w, slide = (gear, x, bank) => {
    fight.reset(); w.effects.reset(); flight.reset(); w.look = flight; flight.position.set(x, groundHeight(x, -900) + (gear ? 1.66 : .9), -900); flight.velocity.set(0, -.5, -60); flight.attitude.setFromEuler(new THREE.Euler(0, 0, -bank * Math.PI / 180, 'YXZ')); flight.gear = gear; flight.gearPosition = gear ? 1 : 0; flight.throttle = flight.spool = 0;
    let sparks = 0, turf = 0; for (let i = 0; i < 45; i++) { w.frame(); sparks = Math.max(sparks, fight.sparks.length); turf = Math.max(turf, fight.smoke.live.filter((s) => s.p.fall === 5).length); } finite(w); assert(!flight.crashed, flight.crashReason); return { sparks, turf }; };
  const belly = slide(false, 11.3, 0), grass = slide(false, 150, 0), rolling = slide(true, 11.3, 0), rough = slide(true, 150, 0), few = phone ? 6 : 20;
  assert(belly.sparks > few && !belly.turf, `belly on tarmac: ${JSON.stringify(belly)}`); assert(grass.turf > 8 && !grass.sparks, `belly on grass: ${JSON.stringify(grass)}`);
  assert(!rolling.sparks && !rolling.turf, `wheels on tarmac: ${JSON.stringify(rolling)}`); assert(rough.turf > 8 && !rough.sparks, `wheels on grass: ${JSON.stringify(rough)}`);
  fight.reset(); assert.equal(fight.sparks.length, 0); pass(`${phone ? 'phone' : 'desktop'}: a slide throws sparks from the tarmac and turf from the grass`, { belly, grass, rough });
}
{ // The coaster stands where the simulation has one: as long, as wide and as deep in the water, her skin facing outwards.
  const { coaster, wreckOf } = await import('../rebuild/game/shapes.js'), box = new THREE.Box3(); let n = 0; for (const p of coaster()) { p.geometry.computeBoundingBox(); box.union(p.geometry.boundingBox); n += p.geometry.index.count / 3; for (const v of p.geometry.attributes.normal.array) assert(Number.isFinite(v)); }
  assert(box.min.z > -36 && box.min.z < -32 && box.max.z > 26 && box.max.z < 29 && box.max.x > 6.8 && box.max.x < 7.3 && Math.abs(box.min.y + 3) < .01, JSON.stringify(box)); const hull = coaster().find((p) => p.material === 'boot').geometry, at = hull.attributes.position.array, nn = hull.attributes.normal.array; let out = 0, sides = 0; for (let i = 0; i < at.length; i += 3) if (Math.abs(at[i]) > 3 && Math.abs(at[i + 2]) < 15) { sides++; if (nn[i] * at[i] > 0) out++; } assert(sides > 50 && out === sides, `${out} of ${sides}`);
  const w = await world(), left = new THREE.Box3(); for (const o of w.fight.bodies.stands.find((s) => !s.target.ship).wreck.children) { o.geometry.computeBoundingBox(); left.union(o.geometry.boundingBox); } assert(left.max.y < 2.4 && left.max.y > .8 && left.min.y > -.6, 'what is left of a vehicle is lower than it was'); pass('the coaster and the wreck of a vehicle', { triangles: n, wreckHigh: +left.max.y.toFixed(2) });
}
{ // Rounds that strike the ground throw it up where they struck.
  const w = await world(); w.look = w.flight; const g = groundHeight(-900, -3800); w.flight.position.set(-900, g + 120, -3300); w.flight.attitude.setFromEuler(new THREE.Euler(-.25, 0, 0)); w.flight.velocity.set(0, 0, -200).applyQuaternion(w.flight.attitude); w.frame(); w.firing = true; w.run(.2); w.firing = false; w.run(.45); const spurts = w.fight.smoke.live.filter((s) => s.p.name === 'spurt' || s.p.name === 'puff'); assert(spurts.length > 2); for (const s of spurts) assert(Math.abs(s.y - groundHeight(s.x, s.z)) < 2.5); pass('rounds spurt where they strike', { puffs: spurts.length });
}
{ const w = await world(), codes = new Map(); for (const s of [w.picture.scene, w.picture.aloft, w.picture.points]) s.traverse((o) => { if (o.isMesh && /BURNS|spokes|singed|kindled|OCTAVES|pixelWide|charred|tail\.xyz/.test(o.material.fragmentShader + o.material.vertexShader)) codes.set(JSON.stringify(o.material.defines || {}) + o.material.fragmentShader, o.material); });
  const back = []; for (const m of codes.values()) for (const q of (m.vertexShader + m.fragmentShader).matchAll(/smoothstep\(\s*(-?[\d.]+)\s*,\s*(-?[\d.]+)\s*,/g)) if (+q[1] >= +q[2]) back.push(q[0]); assert.deepEqual(back, [], 'no step runs from a high edge to a low one'); const tool = process.argv[2];
  if (tool) { const dir = mkdtempSync(path.join(tmpdir(), 'fight-')); let k = 0; const start = '#version 300 es\nprecision highp float;precision highp int;\n#define texture2D texture\n', head = { vert: `${start}#define attribute in\n#define varying out\nuniform mat4 modelMatrix,modelViewMatrix,projectionMatrix,viewMatrix;uniform mat3 normalMatrix;uniform vec3 cameraPosition;in vec3 position,normal;in vec2 uv;\n`, frag: `${start}#define varying in\nlayout(location=0) out highp vec4 pc_fragColor;\n#define gl_FragColor pc_fragColor\nuniform mat4 viewMatrix;uniform vec3 cameraPosition;\n` };
    for (const m of codes.values()) for (const [ext, code] of [['vert', m.vertexShader], ['frag', m.fragmentShader]]) { const f = path.join(dir, `${k++}.${ext}`); writeFileSync(f, head[ext] + Object.entries(m.defines || {}).map(([n, v]) => `#define ${n} ${v}\n`).join('') + code); try { execFileSync(tool, [f], { encoding: 'utf8' }); } catch (e) { assert.fail(`${Object.keys(m.defines || {})} ${ext}\n${String(e.stdout).slice(0, 900)}`); } } }
  pass(tool ? 'the shaders compile' : 'the shaders are made (not compiled without a validator)', { kinds: codes.size });
}
[globalThis.fetch, globalThis.createImageBitmap] = kept;
