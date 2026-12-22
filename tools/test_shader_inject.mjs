// Shader chunk injection (audit R26). Run: node tools/test_shader_inject.mjs (chained from
// test_flight.mjs). Every material hook that splices GLSL into a three.js chunk goes through
// loader.js's inject(), which throws when the chunk is not there. Two parts: inject() itself, and
// the real hooks, which this builds the way the page does (the packed library, the world, the
// effects, the aircraft), runs over the real shader sources of three.js r160 for each material
// type, and then runs again over sources whose chunks have been renamed, which must throw.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as THREE from '../vendor/three.module.js';
import { Library, buildMaterials, buildGeometries, inject } from '../src/loader.js';
import { World } from '../src/world.js';
import { Effects } from '../src/effects.js';
import { Aircraft } from '../src/aircraft.js';

const pass = (name, data = {}) => console.log('PASS', name, JSON.stringify(data));

// --- inject() ------------------------------------------------------------------------------
{
  const source = 'a\n#include <common>\nb\n#include <begin_vertex>\nc';
  assert.equal(inject(source, [['#include <common>', '#include <common>\nvarying vec2 uv;']]),
    'a\n#include <common>\nvarying vec2 uv;\nb\n#include <begin_vertex>\nc', 'the text replaces the include line');
  assert.equal(inject(source, [['#include <common>', 'X'], ['#include <begin_vertex>', 'Y']]), 'a\nX\nb\nY\nc', 'pairs apply in order');
  assert.equal(inject(source, []), source, 'no pairs leaves the source alone');
  assert.equal(inject('#include <common>#include <common>', [['#include <common>', 'X']]), 'X#include <common>', 'only the first match, as String.replace did');
  assert.equal(inject(source, [['#include <common>', "$& $' $1 $$"]]), "a\n$& $' $1 $$\nb\n#include <begin_vertex>\nc", 'the text goes in as written, with no $ patterns');
  // A later pair sees the earlier one's text, as the chained .replace calls did.
  assert.equal(inject('#include <common>', [['#include <common>', '#include <map_fragment>'], ['#include <map_fragment>', 'Z']]), 'Z');
  assert.throws(() => inject(source, [['#include <worldpos_vertex>', 'X']], 'terrain vertex shader'),
    (e) => e instanceof Error && e.message.includes('#include <worldpos_vertex>') && e.message.includes('terrain vertex shader'), 'a missing chunk throws, naming it and the shader');
  assert.throws(() => inject(source, [['#include <common>', 'X'], ['#include <nope>', 'Y']]), /nope/, 'a missing chunk in a later pair throws too');
  assert.throws(() => inject(source, [['#include <common>', ''], ['#include <common>', 'Y']]), /common/, 'the first pair consumed the chunk');
  pass('inject replaces a chunk, applies pairs in order and throws on a missing one');
}

// --- the real hooks ------------------------------------------------------------------------
const hooks = [];
const proto = THREE.Material.prototype;
const original = Object.getOwnPropertyDescriptor(proto, 'onBeforeCompile');
const documentBefore = Object.getOwnPropertyDescriptor(globalThis, 'document');
try {
  // Record every material that gets a hook, without touching its behaviour.
  Object.defineProperty(proto, 'onBeforeCompile', {
    configurable: true,
    get() { return this._hook || (() => {}); },
    set(fn) { this._hook = fn; hooks.push(this); },
  });
  // The terrain paints its masks on 2D canvases; node has none, and the masks do not matter here.
  Object.defineProperty(globalThis, 'document', { configurable: true, writable: true, value: { createElement: () => ({ getContext: () => new Proxy({}, { get: () => () => {}, set: () => true }) }) } });
  const root = new URL('../', import.meta.url);
  const manifest = JSON.parse(readFileSync(fileURLToPath(new URL('assets/library.json', root)), 'utf8'));
  const binary = new Uint8Array(readFileSync(fileURLToPath(new URL('assets/library.bin', root))));
  const library = new Library(manifest, binary);
  const blank = new THREE.DataTexture(new Uint8Array(4), 1, 1);
  library.texture = () => blank; // every texture present, so the grime hook is installed
  const log = console.log; console.log = () => {};
  try {
    buildMaterials(library, null);
    buildGeometries(library);
    // Both tiers: the phone's sea and scenery take their own paths through the same chunks.
    for (const tier of ['desktop', 'mobile']) {
      const world = new World(null, library, { tier });
      // The sky stage needs a renderer; every other stage that installs a hook runs.
      for (const stage of ['buildOcean', 'buildTerrain', 'buildPavement', 'buildAirportSurface', 'buildTyreMarks', 'buildScenery', 'buildLamps', 'buildClutter', 'buildWoodland']) world[stage]();
    }
    new Effects(library, new THREE.Scene(), new THREE.PlaneGeometry(1, 1), null);
    new Aircraft(library, new THREE.Scene(), new THREE.PlaneGeometry(1, 1)).prepare('wyvern');
  } finally { console.log = log; }
} finally {
  if (original) Object.defineProperty(proto, 'onBeforeCompile', original); else delete proto.onBeforeCompile;
  if (documentBefore) Object.defineProperty(globalThis, 'document', documentBefore); else delete globalThis.document;
}
const LIB = { MeshStandardMaterial: 'standard', MeshBasicMaterial: 'basic', MeshLambertMaterial: 'lambert', MeshPhongMaterial: 'phong' };
const sources = (material) => { const lib = THREE.ShaderLib[LIB[material.type]]; return { uniforms: {}, vertexShader: lib.vertexShader, fragmentShader: lib.fragmentShader }; };
assert(hooks.length >= 18, `the page installs its shader hooks: ${hooks.length}`);

let injected = 0;
for (const material of hooks) {
  const shader = sources(material), before = { v: shader.vertexShader, f: shader.fragmentShader };
  material._hook(shader);
  assert(shader.vertexShader !== before.v || shader.fragmentShader !== before.f, `${material.type} ${material.name} hook changes a shader`);
  injected++;
}
pass('every hook splices its GLSL into the real three.js sources', { hooks: injected });

// Rename `common` (every hook injects there) and each hook must throw rather than compile unpatched.
let threw = 0;
for (const material of hooks) {
  const shader = sources(material);
  shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common_renamed>');
  shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common_renamed>');
  assert.throws(() => material._hook(shader), /#include <common>/, `${material.type} ${material.name} throws when a chunk is renamed`);
  threw++;
}
pass('every hook throws when a chunk it injects into is renamed', { hooks: threw });

// And a later chunk: the terrain material's map_fragment, where land cover is painted.
{
  // The terrain is the hook that hands the shader its land cover mask.
  const terrain = hooks.find((m) => { const probe = sources(m); m._hook(probe); return !!probe.uniforms.coverMap; });
  assert(terrain, 'the terrain hook is among those installed');
  const shader = sources(terrain);
  shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>', '#include <map_fragment_renamed>');
  assert.throws(() => terrain._hook(shader), /#include <map_fragment>/, 'land cover is not silently dropped');
  pass('a renamed map_fragment fails the terrain loudly');
}
