// What the shell needs of whatever draws the game, held to both views: the first one's (src/view.js) and the rebuilt picture's
// (rebuild/game). No browser is opened; the simulation is flown over the rebuilt picture's own aircraft and library.
// Run: node tools/test_game_view.mjs (chained from test_flight.mjs).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const pass = (name, data = {}) => console.log('PASS', name, JSON.stringify(data));
const read = (p) => readFileSync(new URL(p, import.meta.url)), kept = globalThis.fetch;
globalThis.fetch = async (u) => { const b = readFileSync(fileURLToPath(u)); return { ok: true, arrayBuffer: async () => b.buffer.slice(b.byteOffset, b.byteOffset + b.length), json: async () => JSON.parse(b) }; };
const THREE = await import('../vendor/three.module.js'), { View: First } = await import('../src/view.js'), { View } = await import('../rebuild/game/view.js');
const { QuietLibrary, openLibrary } = await import('../rebuild/game/library.js'), { Airframe } = await import('../rebuild/game/airframe.js'), { Fight, loadFight } = await import('../rebuild/game/fight.js');
const { Library, buildMaterials, buildGeometries } = await import('../src/loader.js'), { Aircraft } = await import('../src/aircraft.js'), { Rooftops } = await import('../src/rooftops.js');
const { Jet, loadKit } = await import('../rebuild/picture/jet.js'), { MOUNTS } = await import('../rebuild/picture/mounts.js');
const { Flight } = await import('../physics.js'), { Instructor } = await import('../control.js'), { Sim } = await import('../src/sim.js'), { Effects } = await import('../src/effects.js'), { Engagement } = await import('../src/engagement.js');

const members = (c) => Object.getOwnPropertyNames(c.prototype).sort();
assert.deepEqual(members(First).filter((n) => !members(View).includes(n)), []); pass('both views have the same calls', { calls: members(First).filter((n) => n !== 'constructor') });

// The page the shell runs in has everything the shell looks up in the first one.
const ids = (t) => new Set([...t.replace(/<script[\s\S]*?<\/script>|<style>[\s\S]*?<\/style>/g, '').matchAll(/\bid="([^"]+)"/g)].map((m) => m[1]));
const here = ids(String(read('../rebuild/game/index.html'))), there = ids(String(read('../index.html'))); assert.deepEqual([...there].filter((id) => !here.has(id)), []); pass('the new page has every element of the first', { elements: here.size });

const quiet = await openLibrary(), data = new URL('../rebuild/picture/data/', import.meta.url).href, kit = await loadKit(data, 'jet'); globalThis.fetch = kept;
assert(quiet instanceof QuietLibrary); assert.equal(Object.keys(quiet.geometries).length, 0, 'nothing is unpacked before it is asked for');
const log = console.log; console.log = () => {}; const full = new Library(JSON.parse(read('../assets/library.json')), new Uint8Array(read('../assets/library.bin'))); buildMaterials(full, null); buildGeometries(full); console.log = log;
for (const name of Object.keys(full.geometries)) assert(quiet.has(name) && quiet.bounds(name).equals(full.bounds(name)), name);
for (const name of ['target', 'tu95', 'practice_ship', 'asraam']) { const [a, b] = [quiet, full].map((l) => l.parts(name)); assert.equal(a.length, b.length); a.forEach((p, i) => { assert.equal(p.materialName, b[i].materialName); assert.deepEqual(p.geometry.attributes.position.array, b[i].geometry.attributes.position.array); }); }
assert(!quiet.has('constructor')); const unpacked = Object.keys(quiet.geometries).length; assert.equal(unpacked, 4);
const roofs = new Rooftops(quiet), other = new Rooftops(full); assert.equal(Object.keys(quiet.geometries).length, unpacked, 'asking for roofs unpacks no town'); { const { box } = roofs.blocks.at(-1), x = (box.min.x + box.max.x) / 2, z = (box.min.z + box.max.z) / 2; assert.equal(roofs.height(x, z), other.height(x, z)); }
pass('the library that draws nothing has the same shapes', { assets: Object.keys(full.geometries).length });

// A sortie over the rebuilt picture's aircraft.
const jet = new Jet(new THREE.Scene(), new THREE.Group(), { kit, skin: {} }), aircraft = new Airframe(jet), flight = new Flight(), scene = new THREE.Scene();
const effects = new Effects(quiet, scene, new THREE.PlaneGeometry(1, 1), null), engagement = new Engagement(quiet, scene, effects, aircraft, null), sim = new Sim(), instructor = new Instructor();
const calls = members(Aircraft).filter((n) => /^(release|reset)|^(update|prepare|setType|setSkin)$/.test(n)); for (const n of calls) assert.equal(typeof aircraft[n], 'function', n);
const picture = { scene, aloft: new THREE.Group(), points: new THREE.Group() }, fight = await loadFight(picture); fight.reset(); fight.begin({ effects, engagement, flight, aircraft });
assert(fight instanceof Fight); assert(effects.targets.length >= 6 && engagement.airTargets.length === 3); effects.world = { blastImpulse: { value: new THREE.Vector4() } };
flight.position.set(0, 900, -2500); flight.velocity.set(0, 0, -180); flight.attitude.identity(); flight.gear = false; flight.gearPosition = 0; flight.onGround = flight.grounded = false; flight.airborneTime = 30; flight.throttle = flight.spool = .8;
aircraft.update(0, flight); const near = (p, m) => p.distanceTo(new THREE.Vector3(...m).applyQuaternion(flight.attitude).add(flight.position)) < 1e-6;
const world = { flight, instructor, engagement, effects, aim: { active: false, direction: new THREE.Vector3(0, 0, -1) }, commands: () => ({}), firing: () => false };
sim.advance(.1, world); aircraft.update(0, flight); assert(effects.dropBomb(flight, aircraft)); assert(near(effects.bombs[0].position, MOUNTS.bombs[0]), 'the bomb starts where it hung'); assert(!jet.stores[0].visible && jet.stores[1].visible);
assert(near(aircraft.releaseMissile(1), MOUNTS.missiles[1])); assert(!jet.rails[1].visible && jet.rails[0].visible);
let struck = 0; for (let i = 0; i < 60 * 40 && !struck; i++) { sim.advance(1 / 60, world); sim.present(flight, engagement.airTargets, engagement.missiles, effects.bombs); fight.frame({ stepped: true, lag: 0, hitFlash: 0 }); fight.update({ flight, camera: null, dt: 1 / 60, clock: i / 60 }); sim.restore(flight); if (!effects.bombs.length) struck = i / 60; }
assert(struck > 5, 'the bomb falls and goes off'); assert(effects.world.blastImpulse.value.w > 0); aircraft.resetStores(); aircraft.resetMissiles(); assert(jet.stores.every((s) => s.visible) && jet.rails.every((s) => s.visible));
assert.equal(aircraft.setType('wyvern'), false); assert.equal(aircraft.setType('typhoon'), true); pass('a sortie runs over the rebuilt aircraft', { struck: +struck.toFixed(1), aircraft: calls });

{ // Flying and turning keep the history of the picture; a view that changes over, however near, drops it.
  const view = Object.create(View.prototype); let cuts = 0; view.picture = { cut: () => cuts++ }; view.camera = new THREE.PerspectiveCamera(); const fly = { velocity: new THREE.Vector3(0, 0, -300) }, count = (dt = 1 / 30) => { cuts = 0; view.follow(dt, fly); return cuts; };
  let begun = 0, cleared = 0; Object.assign(view, { picture: { ...view.picture, begin: () => begun++ }, fight: { reset: () => cleared++ } }); view.changed(); assert.deepEqual([begun, cleared, cuts], [0, 0, 0], 'a pause keeps the picture'); view.changed(true); assert.deepEqual([begun, cleared], [1, 1], 'a new sortie clears what the fight left');
  count(); for (let i = 0; i < 20; i++) { view.camera.position.z -= 10; view.camera.position.x += .5; view.camera.rotateY(.1); assert.equal(count(), 0); }
  assert.equal(count(), 0, 'a pause is no change of view'); view.camera.position.x += 20; assert.equal(count(), 1); view.camera.rotateY(.5); assert.equal(count(), 1); pass('a view that changes over starts the picture afresh');
}
