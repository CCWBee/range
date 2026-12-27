/* Compare tile selection and page requests against a local revision, without a GPU.
   Run from the repository root with node tools/bench_streaming.mjs [revision]. */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import * as THREE from '../vendor/three.module.js';
import { Land } from '../rebuild/picture/land.js';
import { Paving } from '../rebuild/picture/paving.js';

const base = process.argv[2] || '35a7e7f';
async function previous(name) {
  const file = 'rebuild/picture/' + name + '.js';
  const source = execFileSync('git', ['show', base + ':' + file], { encoding: 'utf8' })
    .replace(/from '([^']+)'/g, (_, path) => "from '" + new URL(path, new URL('../' + file, import.meta.url)) + "'");
  return import('data:text/javascript;base64,' + Buffer.from(source).toString('base64'));
}
const old = await previous('land'), earlier = await previous('paving');
const index = JSON.parse(readFileSync('rebuild/picture/land/index.json'));
const map = JSON.parse(readFileSync('rebuild/shared/ground/pave.json'));
const renderer = { initTexture() {} };
async function make(Terrain, Pages, phone) {
  const land = new Terrain(new THREE.Scene(), '', phone ? { deepest: 6, detail: .62, round: 220 } : {});
  land.index = index;
  const paving = new Pages('', phone ? { near: 0, mid: 6 } : {});
  const saved = globalThis.fetch;
  globalThis.fetch = async () => ({ json: () => map });
  try { await paving.start(renderer, async () => null); } finally { globalThis.fetch = saved; }
  paving.mark = () => {};
  paving.bring = (set, slot, key) => { slot.key = key; slot.here = true; };
  return { land, paving };
}
const views = Array.from({ length: 360 }, (_, i) => {
  const c = new THREE.PerspectiveCamera(55 + i % 23, i % 2 ? 16 / 9 : 2, .2, 26000);
  c.position.set(1550 * Math.cos(i / 40), 3 + (i % 130) ** 2 / 10, 700 * Math.sin(i / 30));
  c.rotation.set(-.12, i / 20, 0); c.updateMatrixWorld(); return c;
});
function choose(land, camera) {
  land.frustum.setFromProjectionMatrix(land.matrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
  return land.choose(camera.position);
}
function time(run, samples = views) {
  const ms = [];
  for (let i = 0; i < 7; i++) {
    const start = performance.now(); for (const camera of samples) run(camera);
    ms.push(performance.now() - start);
  }
  return +ms.sort((a, b) => a - b)[3].toFixed(2);
}
for (const phone of [false, true]) {
  const pair = [await make(old.Land, earlier.Paving, phone), await make(Land, Paving, phone)];
  for (const fill of [0, 2, 3]) {
    for (const { land } of pair) Object.keys(index).forEach((key, i) => {
      if (i % 3 < fill) land.tiles.set(key, { key, mesh: {} });
    });
    for (const camera of views) {
      const [a, b] = pair.map(({ land, paving }) => {
        paving.update(camera, renderer);
        const { draw, want } = choose(land, camera);
        return [draw.map(t => t.key), want, paving.sets.map(s => s.slots.map(q => q.key))];
      });
      assert.deepEqual(b, a);
    }
  }
  console.log(phone ? 'phone' : 'desktop', '1080 matched selections, median ms per 360 views, baseline then current', pair.map(({ land, paving }) => ({
    land: time(c => choose(land, c)), paving: time(c => paving.update(c, renderer)),
  })));
}

// After the last fetch a stationary view can reuse the selection, until the lens or view changes.
const { land, paving } = await make(Land, Paving, false);
for (const key of Object.keys(index)) land.tiles.set(key, { key, mesh: {} });
const camera = views[0].clone();
land.keep = land.tiles.size;
land.update(camera, renderer);
const first = land.drawn;
land.update(camera, renderer);
assert.equal(land.drawn, first);
camera.fov += 5; camera.updateProjectionMatrix();
land.update(camera, renderer);
assert.notEqual(land.drawn, first);
const second = land.drawn;
camera.rotateY(Math.PI); camera.updateMatrixWorld();
land.update(camera, renderer);
assert.notEqual(land.drawn, second);
land.lost();
assert.equal(land.lastView, null);

// Three arriving pages are six texture writes but only two mip chains.
const set = paving.sets[0], mips = [];
let bound, uploaded = 0;
const gl = { generateMipmap() { mips.push(bound); } };
const gpu = { getContext: () => gl, properties: { get: t => ({ __webglTexture: t }) },
  state: { bindTexture(target, texture) { bound = texture; } } };
paving.send = () => uploaded++;
paving.ready.push({ set }, { set }, { set });
paving.update(camera, gpu, 3);
assert.equal(uploaded, 3); assert.deepEqual(mips, set.maps);
const before = paving.ahead.clone();
camera.rotateY(Math.PI); camera.updateMatrixWorld();
paving.update(camera, gpu);
assert(before.distanceTo(paving.ahead) > 90);
console.log('PASS stationary camera, lens, turn, context loss and batched mipmaps');

// Compare every visible instance in source order, including both detail levels.
const original = await previous('models'), current = await import('../rebuild/picture/models.js');
const data = new Float32Array(new Uint8Array(readFileSync('rebuild/picture/data/rocks.bin')).buffer);
const geometry = new THREE.BufferGeometry(), parts = {};
for (let k = 0; k < 8; k++) for (const tag of ['a', 'b']) parts['rock' + k + tag] = [{ geometry }];
for (const phone of [false, true]) {
  const runs = [original, current].map(module => {
    const scene = new THREE.Scene(), look = new THREE.Vector3();
    const rocks = module.buildRocks(scene, { parts }, data, phone ? { reach: 1300, close: 130 } : {});
    const update = camera => rocks.update(camera.position, camera.getWorldDirection(look));
    const bytes = scene.children.reduce((sum, mesh) => {
      const { spot, turn } = mesh.geometry.attributes;
      return sum + spot.array.byteLength + turn.array.byteLength;
    }, 0);
    return { scene, update, bytes };
  });
  // Follow the coast rather than the runway. Close and distant models must both be exercised.
  const coast = views.map((view, i) => {
    const camera = view.clone(), offset = (i * 137 % (data.length / 6)) * 6;
    const rock = new THREE.Vector3().fromArray(data, offset);
    camera.position.copy(rock).add(new THREE.Vector3(0, 10, i % 2 ? 30 : 460));
    camera.lookAt(rock);
    return camera;
  });
  let seen = 0;
  for (const camera of coast) {
    for (const run of runs) run.update(camera);
    for (let k = 0; k < 16; k++) {
      const [a, b] = runs.map(run => run.scene.children[k].geometry);
      assert.equal(a.instanceCount, b.instanceCount); seen += b.instanceCount;
      for (const key of ['spot', 'turn']) {
        const n = a.instanceCount * a.attributes[key].itemSize;
        assert.deepEqual(a.attributes[key].array.subarray(0, n), b.attributes[key].array.subarray(0, n));
      }
    }
  }
  assert(seen > 0);
  console.log('PASS rocks', { phone, seen, results: runs.map(r => ({ bytes: r.bytes, ms: time(r.update, coast) })) });
}
