// What is fetched before the game can be entered: the phone's own file of plants, and the ground in sight before the ground behind.
// Run: node tools/test_loading.mjs (chained from test_flight.mjs).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from '../vendor/three.module.js';
import { cells, wanted, SHARE } from './phone_plants.mjs';
import { unthinned } from '../rebuild/picture/models.js';
import { Land } from '../rebuild/picture/land.js';
import { Refused } from '../rebuild/picture/refused.js';

const pass = (name, data = {}) => console.log('PASS', name, JSON.stringify(data));
{ const file = readFileSync(new URL('../rebuild/picture/data/plants_phone.bin', import.meta.url)); assert(file.equals(wanted()), 'plants_phone.bin is out of date: node tools/phone_plants.mjs');
  const all = cells(), few = unthinned(file.buffer.slice(file.byteOffset, file.byteOffset + file.length), all.length); let plants = 0;
  all.forEach((c, i) => { const n = Math.floor(c.length / 4 * SHARE); assert.deepEqual(few[i], c.slice(0, n * 4)); plants += n; }); assert(plants > 50000); pass('a phone gets the plants it draws and no others', { plants }); }

// The ground's own choice, with tiles that arrive as they are asked for.
const index = JSON.parse(readFileSync(new URL('../rebuild/picture/land/index.json', import.meta.url)));
for (const [tier, options] of [['desktop', { deepest: 7, detail: 1, round: 900 }], ['phone', { deepest: 6, detail: .62, round: 220 }]]) {
  const land = () => Object.assign(Object.create(Land.prototype), { index, box: new THREE.Box3(), frustum: new THREE.Frustum(), tiles: new Map(), refused: new Refused(), frame: 1, first: false, ...options });
  const look = (l, camera) => { l.frustum.setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)); return l.choose(camera.position); };
  const fill = (l, camera) => { for (;;) { const { want, draw } = look(l, camera); if (!want.length) return draw.map((t) => t.key).sort(); for (const [key] of want) l.tiles.set(key, { key, mesh: {} }); } };
  let some = 0, every = 0, seen = 0;
  for (const [x, y, z, heading, tilt] of [[24.3, 6.1, -455, 31, -14], [11, 8, -450, 0, -3], [900, 300, 1500, 200, -20], [-2000, 60, -3000, 90, 5]]) {
    const camera = new THREE.PerspectiveCamera(46, 16 / 9, .3, 60000); camera.position.set(x, y, z); camera.rotation.set(THREE.MathUtils.degToRad(tilt), THREE.MathUtils.degToRad(-heading), 0, 'YXZ'); camera.updateMatrixWorld();
    const first = land(), whole = land(); first.first = true; const drawn = fill(first, camera); assert.deepEqual(drawn, fill(whole, camera), 'what is in sight is drawn as finely without the rest'); seen += drawn.length;
    some += first.tiles.size; every += whole.tiles.size; first.first = false; assert(look(first, camera).want.length === whole.tiles.size - first.tiles.size, 'and the rest is asked for afterwards');
    assert.deepEqual(look(first, camera).draw.map((t) => t.key).sort(), drawn, 'without the picture going coarse meanwhile');
    // The eye turns round before the rest has come: the coarse ground stands in for it, and what is now in sight goes first.
    camera.rotateY(Math.PI); camera.updateMatrixWorld(); const { want, draw } = look(first, camera); assert(draw.length && (y > 20 || draw.every((t) => +t.key[0] >= 2)), 'on the runway no tile of ten kilometres stands in for the land behind');
    assert(first.lacking > 0); const sent = []; first.finish = ({ tile }) => { sent.push(tile.key); tile.mesh = {}; }; const [ahead] = want, last = want.at(-1), tiles = [last, ahead].map(([key]) => ({ tile: { key, mesh: null, seen: key === ahead[0] } }));
    for (const t of tiles) first.tiles.set(t.tile.key, t.tile); first.ready = tiles; first.active = 10; first.matrix = new THREE.Matrix4(); first.trim = () => {}; first.group = null; first.update(camera, null, 1); assert.deepEqual(sent, [ahead[0]], 'the card gets what is in sight first');
  }
  assert(seen > 60 && some < every * .75); pass(`the ground in sight comes first, ${tier}`, { some, every });
}
