// The scorch marks of the rebuilt picture when more is asked for than can lie at once: burns before cold pits and the nearest to
// the eye first, none is laid again while the picture does not call for it, and none flickers or changes its shape. When the ground as drawn changes
// under them, every corner is over it again within a few frames. A folder with an earlier version must fail.
//   node tools/test_burns.mjs [folder]        (chained from test_flight.mjs)
import assert from 'node:assert/strict';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const root = path.resolve(process.argv[1]?.endsWith('test_burns.mjs') && process.argv[2] ? process.argv[2] : path.join(import.meta.dirname, '..'));
const pass = (name, data = {}) => console.log('PASS', name, JSON.stringify(data));
const THREE = await import(pathToFileURL(path.join(root, 'vendor', 'three.module.js')).href);
const { Burns } = await import(pathToFileURL(path.join(root, 'rebuild', 'game', 'ground.js')).href);
const { drawnGround, drawnOver } = await import(pathToFileURL(path.join(root, 'rebuild', 'game', 'bodies.js')).href);
const V3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const failures = [];
const check = (name, fn) => { try { pass(name, fn() || {}); } catch (error) { failures.push(error); console.log('FAIL', name, '·', error.message.split('\n')[0]); } };

// A pool of its own, with every laying counted. `frame` asks for what is given, as the fight does: a shared place is handed over
// and written over, a patch is lit after it is asked for, and the eye is where the picture is taken from.
function ground(most) {
  const burns = new Burns(new THREE.Scene(), () => 0, { most }), lay = burns.lay, at = V3(), t = { burns, lays: 0, eye: V3(0, 300, 0) };
  burns.lay = function (p) { t.lays++; return lay.call(this, p); };
  t.frame = (things) => { burns.begin(); for (const o of things) { const p = burns.mark(o, at.copy(o.position), o.size, o.hollow || 0); if (o.fire) burns.light(p, o.position.x, 3, o.position.z, o.fire, .5); } at.set(1e9, 0, 1e9); burns.end(t.eye); };
  t.lying = () => new Map(burns.pool.filter((p) => p.key && p.mesh.visible).map((p) => [p.key, p]));
  t.names = () => [...t.lying().keys()].map((k) => k.name).sort().join(' ');
  t.shapes = () => [...t.lying()].map(([k, p]) => `${k.name}:${p.mesh.material.uniforms.kind.value.x.toFixed(3)}:${p.mesh.position.x},${p.mesh.position.z}`).sort().join(' ');
  return t;
}
const wreck = (name, x, z, fire = 0) => ({ name, position: V3(x, 0, z), size: 9, fire });
const pit = (name, x, z) => ({ name, position: V3(x, 0, z), size: 5.6, hollow: 1 });
const row = (n, step = 90) => Array.from({ length: n }, (_, i) => wreck(`w${i}`, 0, -i * step, 1 + i));

check('with more asked for than the pool holds, the nearest lie and are laid once', () => {
  const t = ground(5), things = row(8).reverse();
  t.frame(things);
  assert.equal(t.names(), 'w0 w1 w2 w3 w4', 'the nearest to the eye');
  assert.equal(t.lays, 5, `the first frame lays one each: ${t.lays}`);
  const shapes = t.shapes(); t.lays = 0;
  for (let i = 0; i < 240; i++) { t.frame(things); assert.equal(t.shapes(), shapes, `they changed at frame ${i}`); }
  assert(t.lays <= 20, `${t.lays} laid in 240 frames, and only one in twelve may be, to follow the land`);
  return { lays: t.lays };
});

check('each has the light of its own fire, and none where there is no fire', () => {
  const t = ground(5), things = row(8);
  things[1].fire = 0;
  for (let i = 0; i < 3; i++) t.frame(things);
  for (const [o, p] of t.lying()) { const u = p.mesh.material.uniforms; assert.deepEqual([u.blaze.value.w, u.kind.value.z, o.fire ? u.blaze.value.z : 0], [o.fire, o.fire ? .5 : 0, o.fire ? o.position.z : 0], o.name); }
});

check('the eye that goes on takes the places with it, and none goes and comes back', () => {
  const t = ground(5), things = row(14);
  let had = new Set(), lost = new Set(), back = [];
  for (let z = 100; z > -1400; z -= 4) {
    t.eye.set(0, 200, z); t.frame(things);
    const now = new Set([...t.lying().keys()].map((k) => k.name));
    assert.equal(now.size, 5);
    for (const n of now) if (!had.has(n) && lost.has(n)) back.push(n);
    for (const n of had) if (!now.has(n)) lost.add(n);
    had = now;
  }
  assert.deepEqual(back, []);
  assert([...had].includes('w13') && !had.has('w0'), `at the far end the far ones lie: ${[...had]}`);
  assert(t.lays <= 14 + 40, `${t.lays} laid`);
  return { lays: t.lays };
});

check('an eye that goes to and fro between two does not swap them', () => {
  const t = ground(2), things = [wreck('near', 0, 0), wreck('left', -200, 0), wreck('right', 200, 0)];
  for (let i = 0; i < 200; i++) { t.eye.set(i % 2 ? 30 : -30, 150, 0); t.frame(things); }
  assert(t.lays <= 2 + 17, `${t.lays} laid`);
  const names = t.names();
  for (let i = 0; i < 400; i++) { t.eye.set(Math.sin(i / 7) * 40, 150, 0); t.frame(things); assert.equal(t.names(), names, `at frame ${i}`); }
});

check('craters that come later take only what is free or much nearer', () => {
  const t = ground(5), things = Array.from({ length: 5 }, (_, i) => pit(`q${i}`, 0, -i * 90));
  t.frame(things);
  const shapes = t.shapes();
  const far = Array.from({ length: 30 }, (_, i) => pit(`p${i}`, 60, -600 - i * 20));
  for (let i = 0; i < 60; i++) t.frame([...far.slice(0, i >> 1), ...things]);
  assert.equal(t.shapes(), shapes, 'thirty farther craters move nothing');
  t.lays = 0;
  const close = pit('close', 40, 20);
  for (let i = 0; i < 24; i++) t.frame([...far, ...things, close]);
  assert.equal(t.names(), 'close q0 q1 q2 q3', 'a nearer one takes the farthest place');
  assert(t.lays <= 1 + 2, `${t.lays} laid for it`);
  assert(shapes.split(' ').slice(0, 4).every((s) => t.shapes().includes(s)), 'and the others lie as they did');
});

check('burning ground has its place before cold pits, however near they are', () => {
  const t = ground(4), pits = Array.from({ length: 6 }, (_, i) => pit(`q${i}`, 40, -i * 40)), fires = Array.from({ length: 3 }, (_, i) => wreck(`w${i}`, -600, -600 - i * 90, 1));
  t.frame(pits);
  t.frame([...pits, ...fires]);
  assert.equal(t.names(), 'q0 w0 w1 w2', 'each fire takes the place of a pit, and the nearest pit keeps the one left');
  const shapes = t.shapes(); t.lays = 0;
  for (let i = 0; i < 120; i++) { t.frame([...pits, ...fires]); assert.equal(t.shapes(), shapes, `they changed at frame ${i}`); }
  assert(t.lays <= 10, `${t.lays} laid`);
  t.frame(pits);
  assert.equal(t.names(), 'q0 q1 q2 q3', 'and the pits come back when the fires are out');
});

check('a crater under a wreck that has its own patch needs none, and shows when the wreck has gone', () => {
  const t = ground(5), own = wreck('w', 0, -50), under = pit('under', 3, -52), beside = pit('beside', 30, -50);
  t.frame([under, own, beside]);
  assert.equal(t.names(), 'beside w');
  t.lays = 0;
  for (let i = 0; i < 11; i++) t.frame([under, own, beside]);
  assert(t.lays <= 1, `${t.lays} laid`);
  t.frame([under, beside]);
  assert.equal(t.names(), 'beside under');
});

check('a patch that had to give up its place comes back the shape it was', () => {
  const t = ground(1), a = wreck('a', 0, 0), b = wreck('b', 0, -900);
  t.eye.set(0, 100, 50); t.frame([a, b]);
  const first = t.shapes();
  t.eye.set(0, 100, -950); t.frame([a, b]); assert.equal(t.names(), 'b');
  t.eye.set(0, 100, 50); t.frame([a, b]);
  assert.equal(t.shapes(), first);
});

check('looked away from and back, they are found as they lay, and a new sortie clears them', () => {
  const t = ground(5), things = row(8);
  for (let i = 0; i < 30; i++) t.frame(things);
  const shapes = t.shapes(); t.lays = 0;
  for (let i = 0; i < 50; i++) t.burns.cover();
  assert.equal(t.lying().size, 0, 'nothing is drawn while away');
  for (let i = 0; i < 11; i++) t.frame(things);
  assert.equal(t.shapes(), shapes); assert.equal(t.lays, 0, `${t.lays} laid in the first pictures after`);
  t.burns.hide();
  assert(!t.burns.pool.some((p) => p.mesh.visible || p.key), 'none is left');
  t.frame(things.slice(0, 2)); assert.equal(t.names(), 'w0 w1');
});

// Land as the picture draws it: square pieces, each with its place and 65 by 65 heights, read by what the game itself reads it with.
const heights = (place, high) => { const h = new Float32Array(65 * 65); for (let j = 0; j < 65; j++) for (let i = 0; i < 65; i++) h[j * 65 + i] = high(place.x + i / 64 * place.z, place.y + j / 64 * place.z); return h; };
const piece = (x, z, size, high) => { const place = V3(x, z, size); return { mesh: { material: { uniforms: { place: { value: place } } }, geometry: { index: {}, attributes: { h: { array: heights(place, high) } } } } }; };
const land = { drawn: [], rough: {}, middle: {} };
const whole = (lift) => [piece(-320, -320, 640, () => lift)];
const quarters = (lift) => [0, 1, 2, 3].map((n) => piece(-320 + 320 * (n % 2), -320 + 320 * (n >> 1), 320, (x, z) => lift + .004 * x + .002 * z + .3 * (n % 2)));
// How many corners of what lies are under the ground as drawn, mark by mark.
const under = (burns) => new Map(burns.pool.filter((p) => p.key && p.mesh.visible).map((p) => {
  const a = p.mesh.geometry.attributes.position, { x, y, z } = p.mesh.position, s = p.mesh.scale.x; let n = 0;
  for (let i = 0; i < a.count; i++) { const g = drawnGround(land, x + a.getX(i) * s, z + a.getZ(i) * s); if (g !== null && y + a.getY(i) < g) n++; }
  return [p.key.name, n];
}));
const sum = (m) => [...m.values()].reduce((a, b) => a + b, 0);

check('when the ground under them is drawn anew every corner is soon over it again, the nearest first, and no frame lays many', () => {
  const burns = new Burns(new THREE.Scene(), (x, z, among) => drawnGround(land, x, z, among), { most: 9, over: drawnOver && ((x, z, reach, out) => drawnOver(land, x, z, reach, out)) });
  const lay = burns.lay, things = Array.from({ length: 9 }, (_, i) => wreck(`w${i}`, (i % 3 - 1) * 4, -120 + i * 30)), eye = V3(0, 100, -200);
  let lays = 0; burns.lay = function (p) { lays++; return lay.call(this, p); };
  const frame = () => { lays = 0; burns.begin(); for (const o of things) burns.mark(o, o.position, o.size); burns.end(eye); return lays; };
  // Frames until every corner is over the ground, and the most laid in one of them.
  const settle = (what) => {
    const was = sum(under(burns)); let most = 0, n = 0, first = null;
    do { most = Math.max(most, frame()); first ??= under(burns); } while (sum(under(burns)) && ++n < 200);
    assert(!sum(under(burns)) && n < 6, `${what}: ${was} corners under, right after ${n + 1} frames`);
    assert(most <= 2, `${what}: ${most} laid in one frame`);
    return { was, frames: n + 1, most, first };
  };
  // What is laid over two seconds in which nothing is drawn anew, looked at once all the rest has held.
  const idle = [], still = (what) => { let n = 0; for (let i = 0; i < 120; i++) n += frame(); idle.push([what, n]); };

  land.drawn = whole(0); frame(); assert.equal(under(burns).size, 9); assert.equal(sum(under(burns)), 0, 'laid on what is drawn'); still('at first');
  // The eye comes near: finer pieces, higher here, take the place of the one.
  land.drawn = quarters(2); assert([...under(burns).values()].every((n) => n > 0), 'every mark is under the finer ground');
  const near = settle('finer'); assert.equal(near.first.get('w0'), 0, 'the nearest to the eye is right after one frame'); still('finer');
  // And away again, to a coarse piece that lies higher still.
  land.drawn = whole(5); const far = settle('coarser'); still('coarser');
  // A piece of land let go of hands what it is made of to another place, as the picture's own pieces do.
  const reused = land.drawn[0], { place } = reused.mesh.material.uniforms, { h } = reused.mesh.geometry.attributes;
  place.value.set(-200, -200, 400); h.array.set(heights(place.value, () => 7)); const moved = settle('a piece used again');
  // What goes out of view draws nothing, and nothing is laid for it.
  land.drawn = []; still('out of view');
  // What is laid while nothing is drawn under it, as while the eye looks elsewhere, takes the simulation's height, and is put right when the ground comes.
  burns.hide(); frame(); land.drawn = whole(500); assert([...under(burns).values()].every((n) => n > 0), 'every mark is under ground drawn for the first time'); const come = settle('drawn for the first time');
  assert.deepEqual(idle.filter(([, n]) => n), [], 'laid with nothing drawn anew');
  return { finer: near.frames, coarser: far.frames, again: moved.frames, first: come.frames, under: near.was };
});

if (failures.length) throw failures[0];
