// Packs real ground tiles into blocks on whichever graphics card this is, draws them back and says how far each kind is from the paint.
//   node tools/qa_blocks.mjs [--angle d3d11|swiftshader] [--card "GTX 1660"] [--must]      browser job, under a minute
// The page is the game's with its script changed for one that only packs. A card whose own check turns the blocks down is no failure:
// the page keeps plain pictures there. One that passes the check and still draws the ground wrong is.
// `--must` leaves with 3 where the finer kind is turned down, ahead of a comparison that needs it.
import { openGame } from './game_page.mjs';

const i = process.argv.indexOf('--angle'), angle = i < 0 ? 'd3d11' : process.argv[i + 1], c = process.argv.indexOf('--card'), card = c < 0 ? null : process.argv[c + 1], tiles = ['7_42_85', '6_20_41', '5_9_19', '4_5_9', '3_2_0'];
const stub = `import * as THREE from '../vendor/three.module.js';import { Squeeze } from '../rebuild/picture/squeeze.js';
const renderer = new THREE.WebGLRenderer({ canvas: document.createElement('canvas') });window.range = { renderer };document.getElementById('start').disabled = false;
window.blocks = async (names) => {
  const out = [], gl = renderer.getContext(), scene = new THREE.Scene(), camera = new THREE.Camera(), target = new THREE.WebGLRenderTarget(512, 512, { depthBuffer: false }), got = new Uint8Array(512 * 512 * 4), want = got.slice();
  const m = new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, depthTest: false, blending: THREE.NoBlending, uniforms: { map: { value: null } }, vertexShader: 'in vec3 position;void main(){gl_Position=vec4(position,1.);}', fragmentShader: 'precision highp float;uniform sampler2D map;out vec4 seen;void main(){seen=texelFetch(map,ivec2(gl_FragCoord.xy),0);}' });
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), m); quad.frustumCulled = false; scene.add(quad);
  const read = (t, into) => { m.uniforms.map.value = t; renderer.setRenderTarget(target); renderer.render(scene, camera); renderer.readRenderTargetPixels(target, 0, 0, 512, 512, into); renderer.setRenderTarget(null); };
  for (const close of [true, false]) {
    const t0 = performance.now(), squeeze = Squeeze.on(renderer, { close }), row = { kind: close ? 'fine' : 'plain', on: !!squeeze, made: Math.round(performance.now() - t0), format: squeeze?.format.toString(16), check: squeeze?.off, tiles: [] }; out.push(row); if (!squeeze) continue;
    for (const name of names) {
      const data = await fetch('../../rebuild/picture/land/' + name + '.tile').then((r) => r.arrayBuffer()), image = await createImageBitmap(new Blob([new Uint8Array(data, 12 + new DataView(data).getUint32(0, true))], { type: 'image/webp' }), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
      const plain = new THREE.Texture(image), packed = new THREE.Texture(); plain.flipY = packed.flipY = false; plain.needsUpdate = true; plain.colorSpace = packed.colorSpace = THREE.NoColorSpace; const t = performance.now(); squeeze.fill(packed, image); gl.finish(); const ms = performance.now() - t; read(plain, want); if (out.length === 1 && name === names[0]) { const slow = new THREE.Texture(); slow.flipY = false; const sent = await squeeze.send(image, () => new Promise((r) => setTimeout(r, 1)), 100); squeeze.fill(slow, image, sent); read(slow, got); let off = 0; for (let k = 0; k < got.length; k++) off += Math.abs(got[k] - want[k]) / got.length; row.strips = +off.toFixed(2); }
      read(packed, got);
      const off = [0, 0, 0, 0]; let most = 0; for (let k = 0; k < got.length; k++) { const d = Math.abs(got[k] - want[k]); off[k & 3] += d / 262144; most = Math.max(most, d); } row.tiles.push([name, off.map((v) => +v.toFixed(2)), most, +ms.toFixed(1)]); plain.dispose();
    }
  }
  return { out, error: gl.getError() };
};`;
const g = await openGame({ angle, card, rewrite: (file, text) => (file === 'src/main.js' ? stub : text) }); let failed = false, fine = false;
try {
  const { out, error } = await g.run(`blocks(${JSON.stringify(tiles)})`); console.log(g.gpu); if (error) failed = true; console.log('error', error);
  fine = out[0].on; for (const r of out) { console.log(JSON.stringify(r)); if (r.strips > 5) { failed = true; console.log('FAIL a picture sent in strips is drawn wrong'); } if (r.tiles.some(([, off]) => Math.max(...off) > 5)) { failed = true; console.log(`FAIL the ${r.kind} blocks are drawn wrong`); } }
  if (g.logs.length) console.log(g.logs.slice(0, 6));
} finally { await g.close(); }
console.log(failed ? 'FAIL' : 'PASS blocks as painted'); process.exit(failed ? 1 : process.argv.includes('--must') && !fine ? 3 : 0);
