// Builds every part of the slice in node from the baked data, without a browser, and checks it:
// no NaN in the geometry, indices in range, and every shader compiles. Without a validator it fails, since a broken shader would pass unseen.
//   node tools/picture_check.mjs path/to/glslang     (or --no-shaders, which leaves them unchecked and says so)
import { readFileSync, writeFileSync, mkdtempSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { tmpdir } from 'node:os';
import path from 'node:path';

globalThis.fetch = async (u) => { const b = readFileSync(fileURLToPath(u)); return { ok: true, arrayBuffer: async () => b.buffer.slice(b.byteOffset, b.byteOffset + b.length), json: async () => JSON.parse(b), blob: async () => b }; };
globalThis.createImageBitmap ||= async () => ({ width: 1, height: 1 });
const here = new URL('../rebuild/picture/', import.meta.url), data = new URL('data/', here).href;
const THREE = await import('../vendor/three.module.js'), M = await import('../rebuild/picture/models.js'), J = await import('../rebuild/picture/jet.js'), S = await import('../rebuild/picture/sea.js'), L = await import('../rebuild/picture/land.js'), C = await import('../rebuild/picture/clouds.js'), G = await import('../rebuild/picture/ground.js'), T = await import('../rebuild/picture/town.js'), I = await import('../rebuild/picture/lights.js'), P = await import('../rebuild/picture/paving.js'), F = await import('../rebuild/picture/frame.js'), { sets } = await import('../rebuild/picture/glsl.js'), { materialsGLSL } = await import('../rebuild/shared/finish/materials/materials.js');
sets.glsl = materialsGLSL(JSON.parse(readFileSync(new URL('../rebuild/shared/finish/materials/materials.json', import.meta.url))).sets);
let bad = 0; const ok = (name, pass, note = '') => { console.log(`${pass ? 'PASS' : 'FAIL'} ${name} ${note}`); if (!pass) bad++; };
const scene = new THREE.Scene(), buf = async (f) => (await fetch(data + f)).arrayBuffer(), place = await (await fetch(data + 'place.json')).json();
S.buildSky(scene); S.buildSea(scene, null, null); const kit = await M.loadKit(data), made = await M.loadKit(data, 'made'), near = await M.loadKit(data, 'jet_near'), craft = await M.loadKit(data, 'jet'); Object.assign(craft.parts, near.parts); const jet = new J.Jet(scene, scene, { kit: craft, skin: {} }); M.buildAirfield(scene, kit, made, () => 0); const rocks = M.buildRocks(scene, made, await buf('rocks.bin')); rocks.update(new THREE.Vector3(2375, -20, 2960), new THREE.Vector3(-.7, 0, -.7)); M.buildWalls(scene, await buf('walls.bin')); const field = new URL('../rebuild/shared/ground/', import.meta.url).href, paving = await new P.Paving(field, { near: 1, mid: 1 }).start({ initTexture() {} }, async () => null); const paved = G.buildPavement(scene, place, null, paving, {}); G.buildGrass(scene, place, null); C.buildSpray(scene, null);
const { Flight, groundHeight } = await import('../physics.js'), flight = new Flight(); jet.update(flight, 0); flight.gearPosition = 0; flight.reheat = 1; jet.update(flight, 0);
const shared = new URL('../rebuild/shared/town/', import.meta.url).href, town = await T.loadTown(data, shared), houses = T.buildHouses(scene, town), traffic = await T.loadTraffic(data, shared, town.all, town.head), table = await (await fetch(field + 'lights.json')).json();
T.buildLandmarks(scene, town); I.buildFieldLamps(scene, table); const lamps = I.buildTownLamps(scene, { ...town, rooms: houses.rooms }); lamps.update(new THREE.Vector3(0, 100, 0), 1); const masts = I.buildMasts(scene, town).geometry; let short = 0; for (let i = 0; i < masts.instanceCount; i++) { const p = masts.attributes.at.array; if (p[i * 3 + 1] - 22 > groundHeight(p[i * 3], p[i * 3 + 2])) short++; } ok('every floodlight stands on a mast that reaches the ground', masts.instanceCount > 0 && !short, `${masts.instanceCount} masts, ${short} short`); I.buildCars(scene, traffic.rows, traffic.roads, 3000); I.buildBoats(scene, town.berths); I.buildStreaks(scene, town.streaks);
const used = traffic.rows.start.reduce((n, v, i) => Math.max(n, v + traffic.rows.count[i]), 0); let low = 0; for (let i = 0; i < used; i++) if (traffic.roads[i * 4 + 1] / 256 - 100 < -83) low++; ok('no car drives under the sea', !low, `${low} of ${used} road points`);
const clouds = new C.Clouds(null); scene.add(clouds.lay, clouds.walk, clouds.fill, clouds.find); ok('the approach is clear of cloud', clouds.thickness(new THREE.Vector3(11, 460, 900)) === 0); ok('the left-hand bank is solid', clouds.thickness(new THREE.Vector3(-1250, 960, 8250)) > 0);
// The engines' glow in cloud follows this from frame to frame at 200 m/s, so it may not jump.
let leap = 0, thick = 0; for (let i = 0, was = null; i < 900; i++) { const t = i / 60 * 200, k = clouds.thickness(new THREE.Vector3(-300 - t * .17, 800 + t * .06, 10600 - t)); if (was !== null) leap = Math.max(leap, Math.abs(k - was)); was = k; thick = Math.max(thick, k); }
ok('cloud thickens by degrees round the aircraft', thick > .01 && leap < thick * .06, `most in a frame ${leap.toFixed(5)} of ${thick.toFixed(4)}`);
const { loadBlasts } = await import('../rebuild/picture/blast.js'), blasts = await loadBlasts(scene, field), eye = new THREE.PerspectiveCamera(); eye.position.set(0, 10, 60); eye.updateMatrixWorld();
for (const n of ['fuel', 'soil', 'water']) { blasts.start(n, new THREE.Vector3(), 0); blasts.update(eye, 1); ok(`${n} blast has puffs`, blasts.mesh.visible, `${blasts.mesh.geometry.instanceCount}`); blasts.update(eye, 60); ok(`${n} blast ends`, !blasts.mesh.visible); }
const land = new L.Land(scene, new URL('land/', here).href);
{ const was = scene.children.length; T.buildHarbour(scene, await buf('harbour.bin'), land.lamplight); ok('the harbour is built', scene.children.length > was && scene.children.at(-1).geometry.index.count > 3000, `${scene.children.at(-1).geometry?.index?.count / 3} triangles`); }
let triangles = 0; const materials = new Map();
scene.traverse((o) => {
  if (!o.isMesh) return; const g = o.geometry, n = g.attributes.position.count, x = g.index?.array || []; let top = 0, nan = 0;
  for (const i of x) if (i > top) top = i; for (const v of g.attributes.position.array) if (!Number.isFinite(v)) nan++;
  if (top >= n || nan) ok('geometry ' + (o.name || o.parent.name), false, `${top} of ${n}, ${nan} not numbers`);
  triangles += x.length / 3 * (g.isInstancedBufferGeometry ? g.instanceCount : 1); materials.set(JSON.stringify(o.material.defines || {}) + o.material.fragmentShader + o.material.vertexShader, o.material);
});
ok('geometry is finite and indexed in range', !bad, `${Math.round(triangles)} triangles in all`);
ok('the aprons have a surface to mirror things in', paved.mirrors.length > 0); for (const [, m] of paved.mirrors) materials.set('mirror ' + m.fragmentShader, m);
land.finish({ tile: { key: '7_1_1', used: 0 }, h: new Float32Array(65 * 65 + 260), image: { width: 1 }, L: 7 }, { initTexture() {} }); land.group.traverse((o) => o.isMesh && materials.set('land', o.material));
for (const m of Object.values(new F.Frame({ extensions: { has: () => true } }).passes)) materials.set(m.fragmentShader, m);
// The language leaves a step with its edges the wrong way round undefined, and drivers differ on it.
const backwards = []; for (const m of materials.values()) for (const code of [m.vertexShader, m.fragmentShader]) for (const q of code.matchAll(/smoothstep\(\s*(-?[\d.]+)\s*,\s*(-?[\d.]+)\s*,/g)) if (+q[1] >= +q[2]) backwards.push(q[0]);
ok('no step runs from a high edge to a low one', !backwards.length, [...new Set(backwards)].join(' '));
// A slope taken inside a branch, or a picture read there without a stated size, is undefined along the edge of that branch.
const branched = []; for (const m of materials.values()) { const code = m.fragmentShader.replace(/\/\/[^\n]*/g, ''), open = [], fixed = new Set(['if', 'else']);
  // A branch on nothing but uniforms goes the same way for every pixel, and is safe.
  for (const u of code.matchAll(/uniform\s+(?:highp\s+)?\w+\s+([^;]+);/g)) for (const n of u[1].split(',')) fixed.add(n.trim().split('[')[0]);
  const splits = (s) => /\b(?:if|for|while|else)\b/.test(s) && !(/\bif\b/.test(s) && (s.match(/[A-Za-z_]\w*/g) || []).every((w) => fixed.has(w)));
  for (const q of code.matchAll(/[{}]|\b(?:dFdx|dFdy|fwidth|texture2D|texture)\s*\(/g)) { const lead = code.slice(0, q.index).split(/[;{}]/).pop();
    if (q[0] === '{') open.push(splits(lead)); else if (q[0] === '}') open.pop(); else if (open.some(Boolean) || splits(lead)) branched.push(code.slice(q.index, q.index + 50).replace(/\s+/g, ' ')); } }
ok('no slope is taken inside a branch', !branched.length, [...new Set(branched)].join(' | '));
const glslang = process.argv[2];
if (glslang === '--no-shaders') console.log('NOT CHECKED: the shaders were not compiled');
else if (!glslang) ok('the shaders are compiled', false, 'give the path to glslang, or --no-shaders to go without');
else {
  const dir = mkdtempSync(path.join(tmpdir(), 'glsl-')); let k = 0;
  const head = { vert: '#version 300 es\nprecision highp float;precision highp int;precision highp sampler2DArray;\n#define attribute in\n#define varying out\n#define texture2D texture\nuniform mat4 modelMatrix,modelViewMatrix,projectionMatrix,viewMatrix;uniform mat3 normalMatrix;uniform vec3 cameraPosition;in vec3 position,normal;in vec2 uv;\n',
    frag: '#version 300 es\nprecision highp float;precision highp int;precision highp sampler2DArray;\n#define varying in\n#define texture2D texture\nlayout(location=0) out highp vec4 pc_fragColor;\n#define gl_FragColor pc_fragColor\nuniform mat4 viewMatrix;uniform vec3 cameraPosition;\n' };
  for (const m of materials.values()) for (const [ext, code] of [['vert', m.vertexShader], ['frag', m.fragmentShader]]) {
    const own = m.glslVersion && ext === 'frag';
    const f = path.join(dir, `${k++}.${ext}`); writeFileSync(f, (own ? head[ext].split('\n').filter((l) => !/pc_fragColor/.test(l)).join('\n') : head[ext]) + Object.entries(m.defines || {}).map(([k, v]) => `#define ${k} ${v}\n`).join('') + code);
    try { execFileSync(glslang, [f], { encoding: 'utf8' }); } catch (e) { ok(`shader ${f}`, false, '\n' + String(e.stdout).slice(0, 700)); }
  }
  ok('shaders checked', true, String(k));
}
process.exit(bad ? 1 : 0);
