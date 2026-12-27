// What alpha means in the picture's solid materials, read back from the card: how much of the light came from the sky.
// Runs in the page, on the slice it is given. Every check is also run on a material broken on purpose, which has to fail.
import * as THREE from '../vendor/three.module.js';
import { material } from '../rebuild/picture/glsl.js';
import { MOUNTS } from '../rebuild/picture/mounts.js';

export async function proof(slice) {
  const { renderer, scene, jet } = slice, said = [], ok = (name, pass, note) => said.push([name, !!pass, String(note)]);
  const target = new THREE.WebGLRenderTarget(64, 64, { type: THREE.HalfFloatType }), px = new Uint16Array(64 * 64 * 4), was = renderer.getRenderTarget();
  const read = (what, camera) => {
    renderer.setRenderTarget(target); const colour = renderer.getClearColor(new THREE.Color()), alpha = renderer.getClearAlpha(); renderer.setClearColor(0, 0); renderer.clear(); renderer.render(what, camera); renderer.setClearColor(colour, alpha);
    renderer.readRenderTargetPixels(target, 0, 0, 64, 64, px); renderer.setRenderTarget(was);
    return Array.from({ length: 64 * 64 }, (_, i) => THREE.DataUtils.fromHalfFloat(px[i * 4 + 3]));
  };
  const swap = (m, from, to) => { const c = new THREE.ShaderMaterial({ uniforms: m.uniforms, defines: m.defines, side: m.side, vertexShader: m.vertexShader, fragmentShader: m.fragmentShader.replace(from, to) }); if (c.fragmentShader === m.fragmentShader) throw new Error('nothing to break in ' + from); return c; };
  // One flat surface a metre away, lit by the sky alone, by a lamp alone, and by as much of each.
  const eye = new THREE.PerspectiveCamera(40, 1, .1, 10), flat = new THREE.Scene(), sheet = new THREE.Mesh(new THREE.PlaneGeometry(4, 4)); sheet.frustumCulled = false; flat.add(sheet); eye.position.set(0, 100, 1); sheet.position.y = 100; eye.updateMatrixWorld();
  const cases = [['sky alone', '.4', '0.', 1], ['a lamp alone', '0.', '.4', 0], ['half of each', '.2', '.2', .5]];
  // A broken copy has its alpha set to 1 after everything else, whatever the shared lines above it say.
  const flats = (broken) => cases.map(([name, day, own, want]) => {
    const m = material({ vertexShader: 'varying vec3 wp;void main(){vec4 w=modelMatrix*vec4(position,1.);wp=w.xyz;gl_Position=projectionMatrix*viewMatrix*w;}', fragmentShader: `varying vec3 wp;void main(){gl_FragColor=sent(vec3(${day}),vec3(${own}),wp);${broken ? 'gl_FragColor.a=1.;' : ''}}` });
    sheet.material = m; const got = read(flat, eye)[32 * 64 + 32]; sheet.material.dispose(); return [name, got, Math.abs(got - want) < .02];
  });
  for (const [name, got, pass] of flats(false)) ok(`alpha of a surface lit by ${name}`, pass, got.toFixed(3));
  ok('and the check fails when alpha is always 1', flats(true).some((f) => !f[2]), '');
  // The real thing: skin under the sky, and the glowing pipe behind it, with the reheat lit.
  await slice.pose('takeoff'); jet.update(slice.flight);
  const look = (from, at, fov) => { const c = new THREE.PerspectiveCamera(fov, 1, .05, 100); c.position.copy(from); c.up.set(0, 1, 0); c.lookAt(at); c.updateMatrixWorld(); return c; };
  const alone = (root, camera, share, broken) => {
    // Only what hangs from the one part is drawn: the rest of the scene is hidden while the picture is taken.
    const hidden = [], kept = [], path = new Set(); for (let o = root; o; o = o.parent) path.add(o);
    for (let o = root; o.parent; o = o.parent) for (const c of o.parent.children) if (!path.has(c) && c.visible) { c.visible = false; hidden.push(c); }
    if (broken) root.traverse((o) => { const at = o.isMesh && [['gl_FragColor=sent(o,own,wp);', 'gl_FragColor=vec4(air(o+own,wp),1.);'], ['gl_FragColor=sent(vec3(0.),base*3.*light.z,wp);', 'gl_FragColor=vec4(air(base*3.*light.z,wp),1.);']].find(([from]) => o.material.fragmentShader.includes(from)); if (at) { kept.push([o, o.material]); o.material = swap(o.material, ...at); } });
    const a = read(scene, camera); for (const [o, m] of kept) { o.material.dispose(); o.material = m; } for (const o of hidden) o.visible = true; return share(a);
  };
  const root = jet.root; root.updateMatrixWorld(true); const aft = root.localToWorld(new THREE.Vector3(...MOUNTS.pipes[0]).add(new THREE.Vector3(0, .2, 6))), mouth = root.localToWorld(new THREE.Vector3(...MOUNTS.pipes[0]).add(new THREE.Vector3(0, 0, -1)));
  const middle = (a) => { let n = 0; for (let y = 28; y < 36; y++) for (let x = 28; x < 36; x++) n += a[y * 64 + x] / 64; return n; }, pipe = look(aft, mouth, 14), fire = (b) => alone(root, pipe, middle, b);
  ok('the lit pipe is told as light of its own', fire(false) < .3, fire(false).toFixed(3)); ok('and the check fails on an opaque aircraft', !(fire(true) < .3), fire(true).toFixed(3));
  const above = look(root.localToWorld(new THREE.Vector3(3, 9, 2)), root.localToWorld(new THREE.Vector3(3, 0, 2)), 6), skin = alone(root, above, middle, false); ok('the skin under the sky is told as the sky\'s', skin > .95, skin.toFixed(3));
  // La Corbiere's lens, seen from the south, clear of the red panes towards the land.
  const lantern = scene.getObjectByName('La Corbi\u00e8re lighthouse'), lens = new THREE.Vector3(2224.4, -45, 2592.4);
  if (lantern) {
    lantern.visible = true; const near = look(lens.clone().add(new THREE.Vector3(6, 0, 0)), lens, 10), glow = (b) => alone(lantern, near, middle, b);
    ok('the lantern\'s light is told as its own', glow(false) < .6, glow(false).toFixed(3)); ok('and the check fails on an opaque lantern', !(glow(true) < .6), glow(true).toFixed(3));
  } else ok('the lantern is found', false, '');
  target.dispose(); return said;
}
