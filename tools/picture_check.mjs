// Builds every part of the slice in node from the baked data, without a browser, and checks it:
// no NaN in the geometry, indices in range, and every shader compiles when a validator is given.
//   node tools/picture_check.mjs [path to glslang]
import { readFileSync, writeFileSync, mkdtempSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { tmpdir } from 'node:os';
import path from 'node:path';

globalThis.fetch = async (u) => { const b = readFileSync(fileURLToPath(u)); return { ok: true, arrayBuffer: async () => b.buffer.slice(b.byteOffset, b.byteOffset + b.length), json: async () => JSON.parse(b) }; };
const here = new URL('../rebuild/picture/', import.meta.url), data = new URL('data/', here).href;
const THREE = await import('../vendor/three.module.js'), M = await import('../rebuild/picture/models.js'), S = await import('../rebuild/picture/sea.js'), L = await import('../rebuild/picture/land.js'), C = await import('../rebuild/picture/clouds.js'), G = await import('../rebuild/picture/ground.js');
let bad = 0; const ok = (name, pass, note = '') => { console.log(`${pass ? 'PASS' : 'FAIL'} ${name} ${note}`); if (!pass) bad++; };
const scene = new THREE.Scene(), buf = async (f) => (await fetch(data + f)).arrayBuffer(), place = await (await fetch(data + 'place.json')).json();
S.buildSky(scene); S.buildSea(scene, null, null); const kit = await M.loadKit(data), made = await M.loadKit(data, 'made'), jet = new M.Jet(scene, kit, made, null); M.buildAirfield(scene, kit, made, () => 0); const rocks = M.buildRocks(scene, made, await buf('rocks.bin')); rocks.update(new THREE.Vector3(2375, -20, 2960), new THREE.Vector3(-.7, 0, -.7)); M.buildWalls(scene, await buf('walls.bin')); G.buildPavement(scene, place, null, null); G.buildGrass(scene, place, null); C.buildSpray(scene, null);
const { Flight } = await import('../physics.js'), flight = new Flight(); jet.update(flight, 0); flight.gearPosition = 0; flight.reheat = 1; jet.update(flight, 0);
const houses = M.buildHouses(scene, await buf('houses.bin')); M.buildLamps(scene, place, houses.lamps); const plants = M.buildPlants(scene, place.plants, await buf('plants.bin'), null); plants.update(new THREE.Vector3(0, 100, 0));
const clouds = new C.Clouds(scene, null); clouds.lay.parent.add(clouds.walk); ok('the approach is clear of cloud', clouds.thickness(new THREE.Vector3(11, 460, 900)) === 0); ok('the left-hand bank is solid', clouds.thickness(new THREE.Vector3(-900, 890, 8560)) > 0);
const land = new L.Land(scene, new URL('land/', here).href);
let triangles = 0; const materials = new Map();
scene.traverse((o) => {
  if (!o.isMesh) return; const g = o.geometry, n = g.attributes.position.count, x = g.index?.array || []; let top = 0, nan = 0;
  for (const i of x) if (i > top) top = i; for (const v of g.attributes.position.array) if (!Number.isFinite(v)) nan++;
  if (top >= n || nan) ok('geometry ' + (o.name || o.parent.name), false, `${top} of ${n}, ${nan} not numbers`);
  triangles += x.length / 3 * (g.isInstancedBufferGeometry ? g.instanceCount : 1); materials.set(o.material.fragmentShader + o.material.vertexShader, o.material);
});
ok('geometry is finite and indexed in range', !bad, `${Math.round(triangles)} triangles in all, ${houses.group.children.length} house cells`);
land.finish({ tile: { key: '7_1_1', used: 0 }, h: new Float32Array(65 * 65 + 260), image: { width: 1 }, L: 7 }, { initTexture() {} }); land.group.traverse((o) => o.isMesh && materials.set('land', o.material));
const glslang = process.argv[2];
if (glslang) {
  const dir = mkdtempSync(path.join(tmpdir(), 'glsl-')); let k = 0;
  const head = { vert: '#version 300 es\nprecision highp float;precision highp int;\n#define attribute in\n#define varying out\n#define texture2D texture\nuniform mat4 modelMatrix,modelViewMatrix,projectionMatrix,viewMatrix;uniform mat3 normalMatrix;uniform vec3 cameraPosition;in vec3 position,normal;in vec2 uv;\n',
    frag: '#version 300 es\nprecision highp float;precision highp int;\n#define varying in\n#define texture2D texture\nlayout(location=0) out highp vec4 pc_fragColor;\n#define gl_FragColor pc_fragColor\nuniform mat4 viewMatrix;uniform vec3 cameraPosition;\n' };
  for (const m of materials.values()) for (const [ext, code] of [['vert', m.vertexShader], ['frag', m.fragmentShader]]) {
    const f = path.join(dir, `${k++}.${ext}`); writeFileSync(f, head[ext] + code);
    try { execFileSync(glslang, [f], { encoding: 'utf8' }); } catch (e) { ok(`shader ${f}`, false, '\n' + String(e.stdout).slice(0, 700)); }
  }
  ok('shaders checked', true, String(k));
}
process.exit(bad ? 1 : 0);
