// Shade from depth: occlusion, contact shadow and the soft shadow under aircraft, as one factor for sky light.
// See NOTES.md for how to use it. Holds no history and draws nothing but its own targets.
import * as THREE from '../../../../vendor/three.module.js';
import { bake, trianglesOf, texturesOf, HIGHEST, SPREAD, WIDEST } from './cast.js';
import { VERTEX, HALVE, SEARCH, SMOOTH, ENLARGE, CAST, CAST_VERTEX } from './passes.js';

export const LEVELS = {
  high: { slices: 3, steps: 5, rays: 3, march: 14, reach: [170, 90] },
  normal: { slices: 2, steps: 4, rays: 1, march: 12, reach: [140, 70] },
  phone: { slices: 1, steps: 4, rays: 1, march: 8, reach: [70, 40] },
  off: null,
};

// Multiplies the part of a colour that came from the sky; the factor already spares the rest.
export const SHADE_GLSL = 'vec3 shaded(vec3 radiance,sampler2D shade,vec2 uv){return radiance*texture(shade,uv).r;}';

const V3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);

export class Shade {
  constructor({ level = 'high', skyShare = 'alpha', white = 1 } = {}) {
    if (!['alpha', 'colour'].includes(skyShare)) throw new Error(`skyShare is 'alpha' or 'colour', not '${skyShare}'.`);
    this.skyShare = skyShare; this.white = white;
    this.opening = V3(0, .25, -1);
    this.strength = { occlusion: .8, contact: .5, aircraft: .8 };
    this.radius = 1.5; this.run = 1.8; this.thickness = .4;
    this.casters = new Set();
    this.blank = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1); this.blank.needsUpdate = true;
    this.texture = this.blank;
    this.eye = { depth: { value: null }, lens: { value: new THREE.Vector2() }, ray: { value: new THREE.Vector4() }, size: { value: new THREE.Vector2(1, 1) }, halfSize: { value: new THREE.Vector2(1, 1) }, halved: { value: null }, colour: { value: null }, white: { value: 1 }, reach: { value: new THREE.Vector2() }, parts: { value: new THREE.Vector2() } };
    this.camera = new THREE.Camera(); this.scene = new THREE.Scene(); this.scene.matrixWorldAutoUpdate = false;
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
    this.sheet = new THREE.Mesh(g); this.sheet.frustumCulled = false; this.scene.add(this.sheet);
    this.block = new THREE.BoxGeometry(2, 2, 2);
    this.setLevel(level);
  }

  setLevel(level) {
    if (!(level in LEVELS)) throw new Error(`The levels are ${Object.keys(LEVELS).join(', ')}, not '${level}'.`);
    if (level === this.level) return; this.level = level; this.release();
    const l = LEVELS[level]; if (!l) return;
    const make = (fragmentShader, uniforms = {}, defines = {}) => new THREE.ShaderMaterial({ vertexShader: VERTEX, fragmentShader, uniforms: { ...this.eye, ...uniforms }, defines, depthTest: false, depthWrite: false, toneMapped: false });
    this.passes = {
      halve: make(HALVE),
      search: make(SEARCH, { toward: { value: V3() }, upward: { value: V3() }, radius: { value: 1 }, most: { value: 1 }, back: { value: 1 }, run: { value: 1 }, spread: { value: 1.1 }, zoom: { value: 1 } }, { SLICES_: l.slices, STEPS_: l.steps, RAYS_: l.rays, MARCH_: l.march }),
      smooth: make(SMOOTH, { raw: { value: null }, way: { value: new THREE.Vector2() }, far: { value: Math.max(...l.reach) * 1.1 } }),
      enlarge: make(ENLARGE, { raw: { value: null } }, { SPARE_: 0 }),
    };
    this.eye.reach.value.set(...l.reach);
  }

  // Makes `object` cast the soft shadow for as long as it stays visible and until the function returned is called. The shape is read once, now,
  // with its parts as they stand, so call it with the wheels down. `skip(part)` leaves a part out.
  cast(object, { skip } = {}) {
    const baked = bake(trianglesOf(object, skip)), tex = texturesOf(baked);
    const material = new THREE.ShaderMaterial({
      vertexShader: CAST_VERTEX, fragmentShader: CAST, defines: { SPARE_: 0 }, side: THREE.BackSide, depthTest: false, depthWrite: false, toneMapped: false, transparent: true,
      blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.ZeroFactor, blendDst: THREE.SrcColorFactor,
      uniforms: {
        ...this.eye, pool: { value: tex.pool }, under: { value: tex.map }, box: { value: new THREE.Matrix4() }, eye: { value: new THREE.Matrix4() }, back: { value: new THREE.Matrix4() }, shape: { value: new THREE.Vector4(baked.centre[0], baked.centre[1], baked.half, baked.first) }, lean: { value: baked.ratio },
        opening: { value: V3() }, upLocal: { value: V3() }, deep: { value: 1 }, lowest: { value: 0 }, share: { value: .3 },
      },
    });
    const mesh = new THREE.Mesh(this.block, material); mesh.frustumCulled = false;
    const caster = { object, baked, tex, material, mesh, dispose: () => { tex.pool.dispose(); tex.map.dispose(); material.dispose(); } };
    this.casters.add(caster);
    return () => { if (this.casters.delete(caster)) caster.dispose(); };
  }

  fit(renderer, w, h) {
    if (this.targets && this.width === w && this.height === h) return;
    this.freeTargets(); this.width = w; this.height = h;
    const a = Math.ceil(w / 2), b = Math.ceil(h / 2), base = { depthBuffer: false, stencilBuffer: false, generateMipmaps: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter };
    const fine = renderer.extensions.has('EXT_color_buffer_float'); if (!fine) throw new Error('This card cannot draw into float textures (EXT_color_buffer_float), so set the shade level to off.');
    const pair = { ...base, format: THREE.RGBAFormat, type: THREE.HalfFloatType };
    this.targets = { halved: new THREE.WebGLRenderTarget(a, b, { ...base, format: THREE.RedFormat, type: THREE.FloatType }), one: new THREE.WebGLRenderTarget(a, b, pair), two: new THREE.WebGLRenderTarget(a, b, pair), out: new THREE.WebGLRenderTarget(w, h, { ...base, format: THREE.RedFormat, type: THREE.UnsignedByteType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter }) };
    this.eye.size.value.set(w, h); this.eye.halfSize.value.set(a, b); this.eye.halved.value = this.targets.halved.texture;
  }

  // Draws the factor for one frame and returns it as a texture the size of `depth`: 1 is untouched, less is shaded.
  render(renderer, { colour = null, depth, camera }) {
    const s = this.strength, own = s.occlusion > 0 || s.contact > 0, casting = s.aircraft > 0 ? [...this.casters].filter((c) => { for (let o = c.object; o; o = o.parent) if (!o.visible) return false; return true; }) : [];
    if (!this.passes || (!own && !casting.length)) return this.texture = this.blank;
    if (!depth?.isDepthTexture) throw new Error('The shade needs the depth texture of the scene target.');
    this.fit(renderer, depth.image.width, depth.image.height);
    const { targets: t, passes: p, eye: u } = this, P = camera.projectionMatrix.elements, w = this.width, h = this.height;
    u.depth.value = depth; u.colour.value = colour; u.white.value = this.white; u.lens.value.set((P[10] - 1) / P[14], 2 / P[14]);
    u.ray.value.set(2 / P[0], 2 / P[5], (P[8] - 1) / P[0], (P[9] - 1) / P[5]); u.parts.value.set(s.occlusion, s.contact);
    const spare = !colour ? 0 : this.skyShare === 'alpha' ? 1 : 2; for (const m of [p.enlarge, ...casting.map((c) => c.material)]) if (m.defines.SPARE_ !== spare) { m.defines.SPARE_ = spare; m.needsUpdate = true; }

    const was = { target: renderer.getRenderTarget(), face: renderer.getActiveCubeFace(), mip: renderer.getActiveMipmapLevel(), clear: renderer.autoClear, reset: renderer.info.autoReset, shadow: renderer.shadowMap.autoUpdate };
    renderer.autoClear = false; renderer.info.autoReset = false; renderer.shadowMap.autoUpdate = false;
    const draw = (material, target) => { this.sheet.material = material; renderer.setRenderTarget(target); renderer.render(this.scene, this.camera); };
    try {
      if (own) {
        const f = p.search.uniforms, turn = camera.matrixWorldInverse;
        f.upward.value.set(0, 1, 0).transformDirection(turn); f.toward.value.copy(this.opening).normalize().transformDirection(turn);
        f.radius.value = this.radius; f.run.value = this.run; f.back.value = this.thickness; f.zoom.value = P[5] * h / 4; f.most.value = h * .05;
        draw(p.halve, t.halved); draw(p.search, t.one);
        p.smooth.uniforms.raw.value = t.one.texture; p.smooth.uniforms.way.value.set(1, 0); draw(p.smooth, t.two);
        p.smooth.uniforms.raw.value = t.two.texture; p.smooth.uniforms.way.value.set(0, 1); draw(p.smooth, t.one);
        p.enlarge.uniforms.raw.value = t.one.texture; draw(p.enlarge, t.out);
      } else {
        const c = renderer.getClearColor(new THREE.Color()), a = renderer.getClearAlpha(); renderer.setClearColor(0xffffff, 1); renderer.setRenderTarget(t.out); renderer.clear(true, false, false); renderer.setClearColor(c, a);
      }
      for (const c of casting) this.drop(renderer, c, camera);
    } finally {
      this.scene.clear(); this.scene.add(this.sheet);
      renderer.setRenderTarget(was.target, was.face, was.mip); renderer.autoClear = was.clear; renderer.info.autoReset = was.reset; renderer.shadowMap.autoUpdate = was.shadow;
    }
    return this.texture = t.out.texture;
  }

  drop(renderer, c, camera) {
    const f = c.material.uniforms, m = c.object.matrixWorld, b = c.baked, at = V3(b.centre[0], 0, b.centre[1]).applyMatrix4(m), side = b.half * 1.2 + SPREAD * WIDEST;
    let lowest = Infinity; const v = V3(); for (const e of b.extremes) lowest = Math.min(lowest, v.copy(e).applyMatrix4(m).y);
    const box = new THREE.Matrix4().makeScale(side, HIGHEST / 2 + 1, side).setPosition(at.x, at.y - HIGHEST / 2 + 1, at.z), view = new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    if (!new THREE.Frustum().setFromProjectionMatrix(view).intersectsBox(new THREE.Box3(V3(at.x - side, at.y - HIGHEST, at.z - side), V3(at.x + side, at.y + 2, at.z + side)))) return;
    f.box.value.multiplyMatrices(view, box); f.eye.value.copy(camera.matrixWorld); f.back.value.copy(m).invert(); f.lowest.value = lowest; f.deep.value = this.strength.aircraft;
    f.upLocal.value.set(0, 1, 0).transformDirection(f.back.value);
    // The opening's light is taken as coming from thirty degrees up, the middle of the bright part of the sky and not its edge.
    f.opening.value.set(this.opening.x, 0, this.opening.z).normalize().multiplyScalar(1.7).applyMatrix3(new THREE.Matrix3().setFromMatrix4(f.back.value));
    this.scene.clear(); this.scene.add(c.mesh); renderer.render(this.scene, this.camera);
  }

  freeTargets() { if (this.targets) for (const t of Object.values(this.targets)) t.dispose(); this.targets = null; this.texture = this.blank; }
  release() { if (this.passes) for (const m of Object.values(this.passes)) m.dispose(); this.passes = null; this.freeTargets(); }
  dispose() { this.release(); for (const c of this.casters) c.dispose(); this.casters.clear(); this.blank.dispose(); this.sheet.geometry.dispose(); this.block.dispose(); this.level = null; }
}
