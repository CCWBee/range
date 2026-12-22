// RANGE post pipeline: render to an offscreen buffer, pull a bloom from the bright parts at a
// third resolution (a box downsample, then two blurs), then grade and tone map to the canvas. Spec section 5.8: the targets are sized
// from the renderer's drawing buffer, not from innerWidth, so the stress mode at pixel ratio 2
// measures the real render, and the scene target carries four samples so alpha-tested clutter
// still resolves cleanly.
import * as THREE from '../vendor/three.module.js';

const POST_VERTEX = `
varying vec2 uvp;
void main() {
  uvp = position.xy + 0.5;
  gl_Position = vec4(position.xy * 2.0, 0.0, 1.0);
}`;

// One overflowing or NaN pixel must not become a black square. A half-float target stores +Inf
// above 65504 (an explosion light a metre from glossy paint gets there), the blur spreads it over
// 17 x 17 bloom texels, and the tone map turns Inf/Inf into NaN, which prints as black. So every
// read is scrubbed first: NaN to zero where the language can test for it (GLSL ES 3.00; older
// compilers skip the test and still get the clamp), and the value clamped to a finite 64, which the
// tone map already renders as full white, so nothing visible changes below it.
const SCRUB_GLSL = `
vec3 scrub(vec3 c) {
#if __VERSION__ >= 300
  c = mix(c, vec3(0.0), isnan(c)); // the bvec form selects; a float weight would give NaN * 0 = NaN
#endif
  return clamp(c, 0.0, 64.0);
}`;

// The bloom is made in three passes: a box downsample of the bright part of the scene, then a horizontal and a vertical
// blur. Every tap of each pass averages the texels it spans. A tap that skips texels is a
// point sample: a source brighter than the threshold and smaller than the gap (the tail light on the fin, a glint on the
// canopy) is seen by some taps and not others, and comes out as a grid of soft dots. The
// downsample below reads every source pixel under a bloom texel, and the blur taps sit on the boundaries between texels
// (half a texel off the centre) so each bilinear fetch averages two neighbours and no texel is skipped.
const DOWN_FRAGMENT = `
varying vec2 uvp;
uniform sampler2D image;
uniform vec2 texel;
uniform float spread;
uniform float threshold;
${SCRUB_GLSL}
vec3 bright(vec2 offset) {
  return max(vec3(0.0), scrub(texture2D(image, uvp + offset * texel * spread).rgb) - vec3(threshold));
}
void main() {
  // Four bilinear taps a quarter of the footprint either side of the centre: each averages two pixels a side, so
  // together they cover the 3 x 3 (desktop) or 4 x 4 (phone) pixels that lie under one bloom texel.
  vec3 col = bright(vec2(-1.0, -1.0)) + bright(vec2(1.0, -1.0)) + bright(vec2(-1.0, 1.0)) + bright(vec2(1.0, 1.0));
  gl_FragColor = vec4(col * 0.25, 1.0);
}`;

const BLUR_FRAGMENT = `
varying vec2 uvp;
uniform sampler2D image;
uniform vec2 direction;
void main() {
  // Four taps a side at 0.5, 2.5, 4.5 and 6.5 texels: each fetch lands between two texels and takes both, so the
  // blur covers 7 texels either way without gaps, and its weights add to one (so a blur neither brightens nor dims).
  vec3 col = vec3(0.0);
  col += (texture2D(image, uvp + direction * 0.5).rgb + texture2D(image, uvp - direction * 0.5).rgb) * 1.0;
  col += (texture2D(image, uvp + direction * 2.5).rgb + texture2D(image, uvp - direction * 2.5).rgb) * 0.84;
  col += (texture2D(image, uvp + direction * 4.5).rgb + texture2D(image, uvp - direction * 4.5).rgb) * 0.68;
  col += (texture2D(image, uvp + direction * 6.5).rgb + texture2D(image, uvp - direction * 6.5).rgb) * 0.52;
  gl_FragColor = vec4(col / 6.08, 1.0);
}`;

const FINAL_FRAGMENT = `
varying vec2 uvp;
uniform sampler2D image;
uniform sampler2D bloom;
uniform float time;
uniform float flash;
${SCRUB_GLSL}
void main() {
  vec3 col = scrub(texture2D(image, uvp).rgb) + scrub(texture2D(bloom, uvp).rgb) * 0.4;
  col = mix(col, vec3(dot(col, vec3(0.2126, 0.7152, 0.0722))), 0.12);
  // Dusk split-tone: warm the shadows and midtones toward the low sun and leave the highlights
  // slightly cool, instead of a flat cool lift, so the golden-hour cast carries across the frame.
  float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));
  col *= mix(vec3(1.06, 0.99, 0.86), vec3(0.98, 1.0, 1.04), smoothstep(0.15, 0.7, luma));
  float vignette = 1.0 - 0.21 * pow(length((uvp - 0.5) * 1.3), 2.0);
  col *= vignette;
  col += flash * 0.025;
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  float grain = fract(sin(dot(uvp + time, vec2(12.9898, 78.233))) * 43758.5453);
  gl_FragColor.rgb += (grain - 0.5) * 0.012;
}`;

export class Post {
  // options: samples (MSAA on the scene target, 4 on desktop, 2 on the mobile tier) and
  // bloomDivisor (the bloom runs at a third on desktop, a quarter on the mobile tier).
  constructor(renderer, quadGeometry, options = {}) {
    this.renderer = renderer;
    this.samples = options.samples ?? 4;
    this.divisor = options.bloomDivisor || 3;
    const size = renderer.getDrawingBufferSize(new THREE.Vector2());
    this.sceneTarget = new THREE.WebGLRenderTarget(size.x, size.y, {
      type: THREE.HalfFloatType, samples: this.samples,
    });
    this.bloomA = new THREE.WebGLRenderTarget(Math.max(1, Math.floor(size.x / this.divisor)), Math.max(1, Math.floor(size.y / this.divisor)), {
      type: THREE.HalfFloatType, depthBuffer: false,
    });
    this.bloomB = this.bloomA.clone();
    this.scene = new THREE.Scene();
    this.camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 2);
    this.camera.position.z = 1;
    this.down = new THREE.ShaderMaterial({
      depthTest: false, depthWrite: false,
      uniforms: {
        image: { value: this.sceneTarget.texture },
        texel: { value: new THREE.Vector2(1 / size.x, 1 / size.y) },
        spread: { value: this.divisor / 4 },
        threshold: { value: 1.05 },
      },
      vertexShader: POST_VERTEX, fragmentShader: DOWN_FRAGMENT,
    });
    this.blur = new THREE.ShaderMaterial({
      depthTest: false, depthWrite: false,
      uniforms: {
        image: { value: this.bloomA.texture },
        direction: { value: new THREE.Vector2(1 / this.bloomA.width, 0) },
      },
      vertexShader: POST_VERTEX, fragmentShader: BLUR_FRAGMENT,
    });
    this.final = new THREE.ShaderMaterial({
      depthTest: false, depthWrite: false,
      uniforms: {
        image: { value: this.sceneTarget.texture },
        bloom: { value: this.bloomA.texture },
        time: { value: 0 },
        flash: { value: 0 },
      },
      vertexShader: POST_VERTEX, fragmentShader: FINAL_FRAGMENT,
    });
    this.quad = new THREE.Mesh(quadGeometry, this.final);
    this.quad.frustumCulled = false;
    this.scene.add(this.quad);
  }

  // Called on resize and whenever the pixel ratio changes, so the buffers always match the canvas.
  resize() {
    const size = this.renderer.getDrawingBufferSize(new THREE.Vector2());
    this.sceneTarget.setSize(Math.max(1, size.x), Math.max(1, size.y));
    const w = Math.max(1, Math.floor(size.x / this.divisor));
    const h = Math.max(1, Math.floor(size.y / this.divisor));
    this.bloomA.setSize(w, h);
    this.bloomB.setSize(w, h);
    this.down.uniforms.texel.value.set(1 / Math.max(1, size.x), 1 / Math.max(1, size.y));
  }

  render(scene, camera, elapsed, flash) {
    const renderer = this.renderer;
    renderer.setRenderTarget(this.sceneTarget);
    renderer.render(scene, camera);

    // Downsample the bright part into bloomA, blur it across into bloomB, then down again back into bloomA.
    this.quad.material = this.down;
    this.down.uniforms.image.value = this.sceneTarget.texture;
    renderer.setRenderTarget(this.bloomA);
    renderer.render(this.scene, this.camera);

    this.quad.material = this.blur;
    this.blur.uniforms.image.value = this.bloomA.texture;
    this.blur.uniforms.direction.value.set(1 / this.bloomA.width, 0);
    renderer.setRenderTarget(this.bloomB);
    renderer.render(this.scene, this.camera);

    this.blur.uniforms.image.value = this.bloomB.texture;
    this.blur.uniforms.direction.value.set(0, 1 / this.bloomA.height);
    renderer.setRenderTarget(this.bloomA);
    renderer.render(this.scene, this.camera);

    this.quad.material = this.final;
    this.final.uniforms.time.value = elapsed;
    this.final.uniforms.flash.value = flash;
    renderer.setRenderTarget(null);
    renderer.render(this.scene, this.camera);
  }
}
