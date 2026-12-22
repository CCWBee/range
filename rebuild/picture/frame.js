// One picture from start to finish, in linear light until its last step: everything solid into a target of half floats
// whose depth can be read, then what hangs in the air laid over it, then once for the whole of it the grade that a
// screen needs. A material gives back the light it sends to the eye and nothing else.
import * as THREE from '../../vendor/three.module.js';
import { shared } from './glsl.js';

const FULL = 'varying vec2 q;void main(){q=position.xy*.5+.5;gl_Position=vec4(position.xy,0.,1.);}', black = new THREE.Color(0);
export const FAR = 60000;
// Metres along the camera's own axis; FAR where there is nothing.
const DISTANCE = `uniform highp sampler2D solid;uniform vec2 range;
void main(){float d=texelFetch(solid,ivec2(gl_FragCoord.xy),0).r;gl_FragColor=vec4(d>=1.?${FAR.toFixed(1)}:min(${FAR.toFixed(1)},range.y/(d*2.-1.+range.x)),0.,0.,1.);}`;
const COPY = 'uniform sampler2D from;void main(){gl_FragColor=max(texelFetch(from,ivec2(gl_FragCoord.xy),0),0.);}';
const FINISH = `varying vec2 q;uniform sampler2D from;uniform float time;
float hash(vec2 p){vec3 v=fract(vec3(p.xyx)*.1031);v+=dot(v,v.yzx+33.33);return fract((v.x+v.y)*v.z);}
void main(){
 vec3 c=max(vec3(0.),texelFetch(from,ivec2(gl_FragCoord.xy),0).rgb);vec2 e=q-.5;
 c*=1.-.20*smoothstep(.30,1.,length(e*vec2(1.12,.95)));
 c=min(c*1.05,vec3(9.));c=c*(1.+c*.12)/(1.+c*.24);
 float l=dot(c,vec3(.25,.6,.15));c=mix(vec3(l),c,1.05)*mix(vec3(.98,1.,1.03),vec3(1.),clamp(l*3.2,0.,1.));
 c=pow(clamp(c,0.,1.),vec3(1./2.2));c=mix(c,c*c*(3.-2.*c),.42);
 gl_FragColor=vec4(c+(hash(gl_FragCoord.xy+fract(time)*61.)-.5)*.010,1.);}`;

export class Frame {
  constructor(renderer, { samples = 4 } = {}) {
    this.renderer = renderer; this.samples = samples; this.size = new THREE.Vector2(); this.sized = new THREE.Vector2(); this.view = { renderer, sky: FAR };
    // The larger float needs an extension that some phones lack.
    this.fine = renderer.extensions.has('EXT_color_buffer_float');
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
    const pass = (code, uniforms) => new THREE.ShaderMaterial({ vertexShader: FULL, fragmentShader: code, uniforms, depthTest: false, depthWrite: false, blending: THREE.NoBlending });
    this.passes = { distance: pass(DISTANCE, { solid: { value: null }, range: { value: new THREE.Vector2() } }), copy: pass(COPY, { from: { value: null } }), finish: pass(FINISH, { from: { value: null }, time: shared.time }) };
    this.sheet = new THREE.Mesh(g); this.sheet.frustumCulled = false; this.flat = new THREE.Scene(); this.flat.add(this.sheet); this.eye = new THREE.Camera();
  }

  make() {
    this.dispose(); const { x: w, y: h } = this.size, nearest = { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter };
    const to = (o) => new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false, depthBuffer: false, ...o });
    const depth = new THREE.DepthTexture(w, h, THREE.UnsignedIntType); depth.minFilter = depth.magFilter = THREE.NearestFilter;
    this.made = { depth, scene: to({ depthBuffer: true, depthTexture: depth, samples: this.samples }), lit: to({ depthBuffer: true, depthTexture: depth }), distance: to({ ...nearest, format: THREE.RedFormat, type: this.fine ? THREE.FloatType : THREE.HalfFloatType }) };
    // Worked out from the sizes: the samples, the two pictures, the depth and the distance.
    this.bytes = w * h * (this.samples * 12 + 8 + 8 + 4 + (this.fine ? 4 : 2));
  }
  dispose() { if (this.made) for (const t of [this.made.scene, this.made.lit, this.made.distance]) t.dispose(); this.made = null; }

  pass(name, target) { this.sheet.material = this.passes[name]; this.renderer.setRenderTarget(target); this.renderer.render(this.flat, this.eye); }

  // `scene` is everything solid, drawn in one go, since a target with several samples keeps nothing between two. `air`
  // is called with the view and draws into `view.target`; it may read `view.depth`, never the depth that is attached.
  render({ scene, camera, air = null, target = null }) {
    const r = this.renderer; if (target) this.sized.set(target.width, target.height); else r.getDrawingBufferSize(this.sized); if (this.sized.x < 1 || this.sized.y < 1) return;
    if (!this.made || !this.sized.equals(this.size)) { this.size.copy(this.sized); this.make(); }
    const { made, passes, view } = this, P = camera.projectionMatrix.elements, clearing = r.autoClear; r.autoClear = false;
    r.setRenderTarget(made.scene); r.setClearColor(black, 1); r.clear(true, true, false); r.render(scene, camera);
    passes.distance.uniforms.solid.value = made.depth; passes.distance.uniforms.range.value.set(P[10], P[14]); this.pass('distance', made.distance);
    passes.copy.uniforms.from.value = made.scene.texture; this.pass('copy', made.lit);
    if (air) { Object.assign(view, { camera, target: made.lit, colour: made.scene.texture, depth: made.distance.texture, size: this.size }); air(view); }
    passes.finish.uniforms.from.value = made.lit.texture; this.pass('finish', target); r.setRenderTarget(null); r.autoClear = clearing;
  }
}
