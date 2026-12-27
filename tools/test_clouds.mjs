// When cloud is walked in full and when most of it is kept from the frame before (rebuild/picture/clouds.js), through the real finish on a stand-in renderer.
// Nothing here looks at a picture. Run: node tools/test_clouds.mjs (chained from test_flight.mjs).
import assert from 'node:assert/strict';
import * as THREE from '../vendor/three.module.js';
import { Clouds } from '../rebuild/picture/clouds.js';
import { Frame } from '../rebuild/shared/finish/frame/frame.js';

const pass = (name) => console.log('PASS', name);
const heard = {}; let target = null, w = 1920, h = 1080, drawn = [];
const clouds = new Clouds(null), renderer = {
  autoClear: true, extensions: { has: () => true }, domElement: { addEventListener: (n, f) => { heard[n] = f; }, removeEventListener() {} }, getContext: () => ({ isContextLost: () => false }), getDrawingBufferSize: (v) => v.set(w, h),
  getClearColor: (c) => c, getClearAlpha: () => 1, setClearColor() {}, getRenderTarget: () => target, setRenderTarget(t) { target = t; }, clear() {},
  render(s) { if (s === clouds.stage) drawn.push(target === clouds.few ? 'a quarter' : 'all'); else if (s === clouds.filling) { assert.notEqual(clouds.sheet, clouds.last); assert.equal(target, clouds.sheet); assert.equal(clouds.fill.material.uniforms.old.value, clouds.last.texture[0], 'it is filled from the sheet before'); drawn.push('filled'); } },
};
const frame = new Frame(renderer, { sky: { code: 'vec3 frameSky(vec3 n,vec3 d,float r,float foot){return vec3(.1);}', uniforms: {} } }), scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(50, 16 / 9, 1.2, 95000);
const inside = new THREE.Vector3(-900, 890, 8540), outside = new THREE.Vector3(2500, 60, 1500);
const go = (more = {}) => { drawn = []; frame.render({ scene, camera, dt: 1 / 60, air: (v) => clouds.render(v), ...more }); return drawn.join(' '); };
const still = () => clouds.fill.material.uniforms.still.value;

camera.position.copy(outside); go(); assert.equal(go(), 'all'); pass('away from cloud every ray is walked');
camera.position.copy(inside); assert.equal(go(), 'all', 'the first frame after a jump keeps nothing'); assert.equal(go(), 'a quarter filled'); pass('inside a bank one in four is, from the second frame');
{ const seen = new Set(); for (let i = 0; i < 4; i++) { camera.position.z -= 3; go(); const { y, z } = clouds.walk.material.uniforms.lane.value; seen.add(`${y},${z}`); assert.equal(still(), 0); } assert.equal(seen.size, 4); pass('four frames walk every place once'); }
go(); assert.equal(still(), 1); camera.position.z -= 3; go(); assert.equal(still(), 0); camera.fov = 40; camera.updateProjectionMatrix(); go(); assert.equal(still(), 0); pass('it stands still only when neither the eye nor the lens has moved');
for (const [name, what] of [
  ['a cut', () => frame.cut()], ['a new window size', () => { w = 1100; h = 800; }], ['a context given back', () => { heard.webglcontextlost({ preventDefault() {} }); heard.webglcontextrestored(); }],
  ['a jump of the eye', () => { camera.position.x += 400; }], ['a turn too quick to follow', () => { camera.rotation.y += Math.PI / 2; }], ['a long stop', () => 1],
]) { camera.position.copy(inside); camera.rotation.set(0, 0, 0); go(); go(); assert.equal(go(), 'a quarter filled'); const long = what() === 1; assert.equal(go(long ? { dt: .8 } : {}), 'all', name); pass(`${name} keeps nothing of the frame before`); }
assert.equal(clouds.sheet.width, Math.ceil(1100 * clouds.part)); assert.equal(clouds.few.width, Math.ceil(clouds.sheet.width / 2)); assert.equal(clouds.lay.geometry.instanceCount, clouds.held.width * clouds.held.height); pass('every sheet follows the window');
camera.position.copy(inside); go(); go(); frame.cut(); frame.all = true; assert.equal(go(), 'a quarter filled all'); frame.all = false; assert.equal(go(), 'a quarter filled'); pass('the first frame of a context given back draws both ways and shows the whole walk');
{ // On the edge of the measure it does not change over from frame to frame.
  const crowd = clouds.crowd; let k = 0, last = null, turns = 0; clouds.crowd = () => .2 + .03 * (k++ % 2 ? 1 : -1); camera.position.copy(inside); go(); for (let i = 0; i < 40; i++) { const now = go(); if (last && now !== last) turns++; last = now; } clouds.crowd = crowd; assert(turns <= 1, `${turns}`); pass('it does not change over and back at the edge of a bank'); }
