// The finished frame. It owns every picture between the drawn scene and the screen and the order they are made in:
// scene, shade, reflections, smoke and flame, temporal anti-aliasing, motion blur, bloom and tone.
// How to use it is in NOTES.md; nothing here has to be read for that.
import * as THREE from '../../../../vendor/three.module.js';
import { LEVELS, EFFECTS, LOOK, SHIFTS, halvings, reach, block, jumped } from './maths.js';
import * as S from './shaders.js';

export { LEVELS, EFFECTS, LOOK } from './maths.js';
export { SURFACE, MOTION } from './shaders.js';

const M4 = () => new THREE.Matrix4(), V4 = () => new THREE.Vector4(), black = new THREE.Color(0);

export class Frame {
  constructor(renderer, { level = 'high', sky = null, look = {}, samples } = {}) {
    this.renderer = renderer; this.look = { ...LOOK, ...look }; this.sky = sky; this.asked = samples;
    this.off = new Set(); this.size = new THREE.Vector2(); this.made = null; this.parts = []; this.all = false;
    // The larger float needs an extension that some phones lack.
    this.fine = renderer.extensions.has('EXT_color_buffer_float'); this.far = this.fine ? 1e6 : 6e4;
    this.was = { view: M4(), lens: V4(), projection: M4() }; this.now = { lens: V4(), plain: V4(), projection: M4(), step: M4() };
    // Frames since anything in view, or the camera, last moved.
    this.count = 0; this.quiet = 0; this.fresh = true; this.passes = {};
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
    this.sheet = new THREE.Mesh(g); this.sheet.frustumCulled = false; this.flat = new THREE.Scene(); this.flat.add(this.sheet); this.flat.matrixWorldAutoUpdate = false; this.eye = new THREE.Camera();
    this.movers = new THREE.Scene(); this.mirrors = new THREE.Scene(); this.movers.matrixWorldAutoUpdate = this.mirrors.matrixWorldAutoUpdate = false;
    this.view = { renderer, dt: 0, size: this.size };
    this.common = { f_depth: { value: null }, f_motion: { value: null }, f_lens: { value: this.now.lens }, f_now: { value: this.now.plain }, f_was: { value: this.was.lens }, f_step: { value: this.now.step }, f_size: { value: this.size }, f_view: { value: null }, turn: { value: 0 }, drawn: { value: null }, surface: { value: null } };
    // Everything on the card goes with a lost context. It is let go of there and then, since the context that comes back
    // refuses to delete what it did not make, and made again when the next frame needs it.
    this.gone = () => { this.free(); this.cut(); }; this.back = () => this.cut();
    renderer.domElement.addEventListener('webglcontextlost', this.gone); renderer.domElement.addEventListener('webglcontextrestored', this.back);
    this.set({ level });
  }

  // `level` is high, normal or phone; the effects by name take true or false. Returns what is now drawn.
  set({ level, samples, ...effects } = {}) {
    if (level !== undefined) { if (!LEVELS[level]) throw new Error(`No level called ${level}. The levels are ${Object.keys(LEVELS).join(', ')}.`); this.level = level; }
    if (samples !== undefined) this.asked = samples;
    for (const [name, on] of Object.entries(effects)) { if (!EFFECTS.includes(name)) throw new Error(`No effect called ${name}. The effects are ${EFFECTS.join(', ')}.`); if (on) this.off.delete(name); else this.off.add(name); }
    const l = LEVELS[this.level]; this.figures = { ...l, samples: this.asked ?? l.samples };
    this.on = Object.fromEntries(EFFECTS.map((n) => [n, l[n] && !this.off.has(n)])); this.release(); this.cut(); return { level: this.level, samples: this.figures.samples, ...this.on };
  }

  // Forgets what came before: call it when the camera changes place or the world is set again.
  cut() { this.fresh = true; }

  // Tells the frame about something with more to it than its colour. `moves`: it goes through the world as a solid
  // body. `player`: the same, and never blurred. `surface`: a material that writes frameSurface(), for wet ground and sea.
  // `reach`: how far off, in metres, its reflections are still worth drawing. `stirs`: it stays where it is and moves inside
  // its own vertex or fragment shader, as water does, so nothing of it is kept while the camera stands still.
  add(object, { moves = false, player = false, stirs = false, surface = null, material = null, reach = Infinity } = {}) {
    if (surface && !this.sky) throw new Error('Reflections need the sky they stand in for: give the frame `sky` when it is made.');
    object.traverse((source) => {
      if (!source.isMesh) return;
      if (stirs) { const { vertexShader, uniforms, side, defines } = source.material; this.stand(source, object, this.movers, this.ready(new THREE.ShaderMaterial({ vertexShader, uniforms, side, defines, fragmentShader: S.STIR }))).stirs = true; return; }
      if (surface) { this.stand(source, object, this.mirrors, this.ready(surface)).reach = reach; if (!source.geometry.boundingSphere) source.geometry.computeBoundingSphere(); }
      if (moves || player || !surface) {
        const m = material || new THREE.ShaderMaterial({ ...S.MOVER, uniforms: {} });
        Object.assign(m.uniforms, { frameWas: { value: this.was.projection }, frameNow: { value: this.now.projection }, frameWasView: { value: M4() }, framePlayer: { value: player ? 1 : 0 } });
        const side = [source.material].flat()[0]?.side; if (side !== undefined && !material) m.side = side;
        const p = this.stand(source, object, this.movers, this.ready(m)); p.was = M4(); p.fresh = true;
        p.mesh.onBeforeRender = () => { m.uniforms.frameWasView.value.multiplyMatrices(this.was.view, p.was); m.uniformsNeedUpdate = true; };
      }
    });
    return object;
  }
  remove(object) { this.parts = this.parts.filter((p) => { if (p.object !== object) return true; p.mesh.parent.remove(p.mesh); if (p.was || p.stirs) p.mesh.material.dispose(); return false; }); }
  ready(m) { m.depthWrite = false; m.depthTest = true; m.transparent = false; m.blending = THREE.NoBlending; m.polygonOffset = true; m.polygonOffsetFactor = -1.5; m.polygonOffsetUnits = -8; return m; }
  stand(source, object, scene, material) {
    const mesh = source.isInstancedMesh ? new THREE.InstancedMesh(source.geometry, material, 0) : new THREE.Mesh(source.geometry, material);
    if (source.isInstancedMesh) { mesh.instanceMatrix = source.instanceMatrix; }
    mesh.matrixAutoUpdate = false; mesh.matrixWorld = source.matrixWorld; mesh.frustumCulled = false; scene.add(mesh);
    const part = { source, object, mesh }; this.parts.push(part); return part;
  }

  // Draws one frame. `scene` is everything solid, `air` everything laid over it that has no depth of its own; either
  // may be a function that draws. `lights` are lamps too small for a pixel, which the running picture would average away: they
  // are drawn after it, over the solid depth and with no shift, each dimmed by the alpha it finds: the cloud and smoke in
  // front of it. `shade` gives back a picture to multiply the sky's light by. `dt` is in seconds.
  render({ scene, camera, air = null, lights = null, shade = null, dt = 1 / 60, clock = 0, target = null }) {
    const r = this.renderer, gl = r.getContext(); if (gl.isContextLost()) return;
    if (target) this.sized = new THREE.Vector2(target.width, target.height); else r.getDrawingBufferSize(this.sized ||= new THREE.Vector2());
    if (this.sized.x < 1 || this.sized.y < 1) return;
    if (!this.made || !this.sized.equals(this.size)) { this.size.copy(this.sized); this.make(); }
    const held = { clear: r.autoClear, colour: r.getClearColor(new THREE.Color()), alpha: r.getClearAlpha(), target: r.getRenderTarget() };
    const { made, on, common: u, now, was, figures, look } = this;
    camera.updateMatrixWorld(); this.follow(camera, dt); if (dt > .5) this.fresh = true;
    if (this.fresh) { this.count = 0; was.view.copy(camera.matrixWorldInverse); was.projection.copy(camera.projectionMatrix); }
    // Jitter: both the projection and its inverse, so that what is found from a pixel agrees with what is drawn there.
    const plain = now.projection.copy(camera.projectionMatrix), plainBack = (this.plainBack ||= M4()).copy(camera.projectionMatrixInverse), P = camera.projectionMatrix.elements;
    now.plain.set(P[0], P[5], P[8], P[9]); if (this.fresh) was.lens.copy(now.plain);
    if (on.temporal) { const [x, y] = this.shift = SHIFTS[this.count % SHIFTS.length]; P[8] += 2 * x / this.size.x; P[9] += 2 * y / this.size.y; camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert(); }
    now.lens.set(P[0], P[5], P[8], P[9]); now.step.multiplyMatrices(was.view, camera.matrixWorld);
    u.f_view.value = camera.matrixWorldInverse; u.turn.value = on.temporal ? this.count % 64 : 0;
    const view = Object.assign(this.view, { camera, dt, clock, colour: made.scene.texture, depth: made.distance.texture, solid: made.depth, sky: this.far, fresh: this.fresh, all: this.all });
    try {
      r.autoClear = false;
      // 1. Everything solid, in one go, since a target with several samples keeps nothing between two.
      r.setRenderTarget(view.target = made.scene); r.setClearColor(black, 1); r.clear(true, true, false); this.draw(scene, view);
      r.setClearColor(black, 0);
      this.pass('distance', made.distance, { solid: made.depth, f_range: [P[10], P[14]] }, S.DISTANCE);
      u.f_depth.value = made.distance.texture; u.drawn.value = made.scene.texture;
      const mirrors = on.reflect && this.list(this.mirrors, camera), moving = made.motion && this.list(this.movers);
      if (made.motion) { r.setRenderTarget(made.motion); r.clear(true, false, false); if (moving) r.render(this.movers, camera); u.f_motion.value = made.motion.texture; }
      // 2. Shade from depth.
      const shaded = on.shade && shade ? shade(view) : null;
      // 3. Reflections, joined with the shade.
      if (mirrors) {
        r.setRenderTarget(made.surface); r.clear(true, false, false); r.render(this.mirrors, camera); u.surface.value = made.surface.texture;
        this.pass('near4', made.near[0], { from: made.distance.texture }, S.NEAREST); this.pass('near4', made.near[1], { from: made.near[0].texture }, S.NEAREST); this.pass('near4', made.near[2], { from: made.near[1].texture }, S.NEAREST);
        this.pass(made.motion ? 'tracep' : 'trace', made.traced, { near4: made.near[0].texture, near16: made.near[1].texture, near64: made.near[2].texture, thick: [.2, .01] }, S.TRACE, { WALK: figures.walk, ...(made.motion && { PLAYER: 1 }) });
      }
      const defines = {}; if (shaded) defines.SHADE = 1; if (mirrors) defines.GATHER = figures.gather;
      this.pass(`join${shaded ? 's' : ''}${mirrors ? 'r' : ''}`, made.lit, { shade: shaded, traced: made.traced?.texture ?? null }, this.joinCode ||= S.JOIN(this.sky?.code ?? ''), defines, mirrors ? this.sky.uniforms : {});
      // 4. Cloud, spray and fire, over the solid depth.
      if (air) { view.colour = made.lit.texture; r.setRenderTarget(view.target = made.lit); this.draw(air, view); }
      let picture = made.lit.texture;
      // 5. The running picture.
      if (on.temporal) {
        const [to, from] = this.count & 1 ? [made.held[1], made.held[0]] : [made.held[0], made.held[1]];
        this.pass('settle', to, { fresh_: picture, held: from.texture, share: this.fresh ? 1 : Math.max(look.fresh, 1 / (this.count + 1)), still: this.quiet > 1 ? 1 : 0, quick: look.quick, shift: this.shift }, S.SETTLE); picture = to.texture;
      }
      if (lights) {
        if (picture !== made.lit.texture) { this.pass('copy', made.lit, { from: picture }, S.COPY); picture = made.lit.texture; }
        camera.projectionMatrix.copy(plain); camera.projectionMatrixInverse.copy(plainBack); r.setRenderTarget(view.target = made.lit); this.draw(lights, view);
      }
      // 6. Motion blur.
      if (on.blur && !this.fresh && dt > 0) {
        const side = block(this.size.y, look);
        this.pass('speed', made.speed, { open_: Math.min(1.5, look.shutter / dt), most: reach(this.size.y, look), near_: look.near }, S.SPEED);
        this.pass('fastest', made.fastest, { from: made.speed.texture, block: side }, S.FASTEST); this.pass('around', made.around, { from: made.fastest.texture }, S.AROUND);
        const aged = on.temporal && !lights; this.pass(aged ? 'smear' : 'smear0', made.smeared, { from: picture, speed: made.speed.texture, around: made.around.texture, tile: side * 4 }, S.SMEAR, aged ? { TAPS: figures.taps, AGED: 1 } : { TAPS: figures.taps }); picture = made.smeared.texture;
      }
      // 7. Bloom, and once, for everything, the grade.
      if (on.bloom) {
        const h = made.halves; let from = { texture: picture, width: this.size.x, height: this.size.y };
        h.forEach((to, i) => { this.pass(i ? 'halve' : 'first', to, { from: from.texture, px: [1 / from.width, 1 / from.height], bright: [look.from, look.knee] }, S.HALVE, i ? {} : { FIRST: 1 }); from = to; });
        for (let i = h.length - 2; i >= 0; i--) this.pass('grow', h[i], { from: h[i + 1].texture, px: [1 / h[i + 1].width, 1 / h[i + 1].height], spread: look.spread }, S.GROW, {}, {}, true);
      }
      const own = on.bloom && made.motion; this.pass(own ? 'finishp' : on.bloom ? 'finishb' : 'finish', target, { from: picture, glow: made.halves[0]?.texture ?? null, strength: look.strength, edge: [look.corners, look.grain], clock }, S.FINISH, on.bloom ? { BLOOM: 1, ...(own && { PLAYER: 1 }) } : {});
    } finally {
      camera.projectionMatrix.copy(plain); camera.projectionMatrixInverse.copy(plainBack);
      r.autoClear = held.clear; r.setClearColor(held.colour, held.alpha); r.setRenderTarget(held.target);
    }
    // What the next frame looks back at.
    was.view.copy(camera.matrixWorldInverse); was.projection.copy(plain); was.lens.copy(now.plain);
    for (const p of this.parts) if (p.was) { p.was.copy(p.source.matrixWorld); p.fresh = !p.mesh.visible; }
    this.fresh = false; this.count++;
  }

  // The same moment drawn until it has settled, for a still photograph: no blur.
  still(view, frames = 24) { this.cut(); for (let i = 0; i < frames; i++) this.render({ ...view, dt: 0 }); }

  dispose() { this.free(); this.renderer.domElement.removeEventListener('webglcontextlost', this.gone); this.renderer.domElement.removeEventListener('webglcontextrestored', this.back); }

  // ---- inside --------------------------------------------------------------------------------------
  draw(what, view) { if (typeof what === 'function') what(view); else this.renderer.render(what, view.camera); }

  follow(camera, dt) {
    const e = camera.matrixWorld.elements, to = { x: e[12], y: e[13], z: e[14], fx: -e[8], fy: -e[9], fz: -e[10], wide: camera.projectionMatrix.elements[5] };
    if (this.seen && jumped(this.seen, to, dt)) this.fresh = true;
    this.quiet = this.seen && Object.keys(to).every((k) => Math.abs(to[k] - this.seen[k]) < 1e-5) ? this.quiet + 1 : 0; this.seen = to;
  }

  // Brings the stand-ins into line with what they stand for; false when none can be seen.
  list(scene, camera = null) {
    // `all` draws every stand-in, in view or not, to have its shaders built.
    let any = false; const ball = this.ball ||= new THREE.Sphere(), sides = this.sides ||= new THREE.Frustum();
    if (camera) sides.setFromProjectionMatrix((this.clip ||= M4()).multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    for (const p of this.parts) {
      if (p.mesh.parent !== scene) continue; if (this.all) { any = true; p.mesh.visible = true; p.mesh.matrixWorld = p.source.matrixWorld; if (p.source.isInstancedMesh) p.mesh.count = Math.max(1, p.source.count); continue; }
      if (p.stirs && this.quiet < 2) { p.mesh.visible = false; continue; } let shown = true; const before = p.mesh.visible; for (let o = p.source; o; o = o.parent) if (!o.visible) { shown = false; break; }
      // Nothing is reflected in what is out of the picture or too far off to show it.
      if (shown && camera && !p.source.isInstancedMesh) { ball.copy(p.source.geometry.boundingSphere).applyMatrix4(p.source.matrixWorld); shown = ball.distanceToPoint(camera.position) < p.reach && sides.intersectsSphere(ball); }
      p.mesh.visible = shown; if (p.was && (shown !== before || (shown && !p.was.equals(p.source.matrixWorld)))) this.quiet = 0; if (!shown) continue; any = true; p.mesh.matrixWorld = p.source.matrixWorld; if (p.source.isInstancedMesh) p.mesh.count = p.source.count;
      if (p.was && (p.fresh || this.fresh)) { p.was.copy(p.source.matrixWorld); p.fresh = false; }
    }
    return any;
  }

  pass(name, target, values, code, defines = {}, extra = {}, add = false) {
    let m = this.passes[name];
    if (!m || m.wants !== JSON.stringify(defines)) {
      m?.dispose(); m = this.passes[name] = new THREE.ShaderMaterial({ defines: { ...defines, FAR: this.far.toFixed(1) }, uniforms: { ...extra, ...this.common }, vertexShader: S.FULL, fragmentShader: code, depthTest: false, depthWrite: false, toneMapped: false, blending: add ? THREE.CustomBlending : THREE.NoBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor });
      m.wants = JSON.stringify(defines);
      for (const [k, v] of Object.entries(values)) m.uniforms[k] = { value: Array.isArray(v) ? v.length === 2 ? new THREE.Vector2() : V4() : v };
    }
    for (const [k, v] of Object.entries(values)) if (Array.isArray(v)) m.uniforms[k].value.fromArray(v); else m.uniforms[k].value = v;
    m.uniformsNeedUpdate = true; this.sheet.material = m; this.renderer.setRenderTarget(target); this.renderer.render(this.flat, this.eye);
  }

  make() {
    this.release(); const { x: w, y: h } = this.size, { on, figures } = this, made = this.made = { all: [] };
    const to = (width, height, options = {}) => { const t = new THREE.WebGLRenderTarget(Math.max(1, width), Math.max(1, height), { type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false, depthBuffer: false, ...options }); t.texture.colorSpace = THREE.NoColorSpace; made.all.push(t); return t; };
    const depth = made.depth = new THREE.DepthTexture(w, h, THREE.UnsignedIntType); depth.minFilter = depth.magFilter = THREE.NearestFilter;
    const onto = { depthBuffer: true, depthTexture: depth }, point = { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter };
    const single = { ...point, format: THREE.RedFormat, type: this.fine ? THREE.FloatType : THREE.HalfFloatType };
    made.scene = to(w, h, { ...onto, samples: figures.samples }); made.distance = to(w, h, single); made.lit = to(w, h, onto);
    if (on.temporal || on.blur) made.motion = to(w, h, { ...onto, ...point });
    if (on.reflect) { made.surface = to(w, h, { ...onto, ...point, type: THREE.UnsignedByteType }); made.near = [4, 16, 64].map((n) => to(Math.ceil(w / n), Math.ceil(h / n), single)); made.traced = to(Math.ceil(w / 2), Math.ceil(h / 2), point); }
    if (on.temporal) made.held = [to(w, h), to(w, h)];
    if (on.blur) { const a = [Math.ceil(w / 4), Math.ceil(h / 4)], n = block(h, this.look), b = a.map((v) => Math.ceil(v / n)); made.speed = to(...a); made.fastest = to(...b, point); made.around = to(...b, point); made.smeared = to(w, h); }
    made.halves = on.bloom ? halvings(w, h, figures.halvings).map((s) => to(...s)) : [];
    this.cut();
  }
  free() { this.release(); for (const m of Object.values(this.passes)) m.dispose(); this.passes = {}; for (const p of this.parts) if (p.was || p.stirs) p.mesh.material.dispose(); this.sheet.geometry.dispose(); }
  release() { if (this.made) for (const t of this.made.all) t.dispose(); this.made = null; }
}
