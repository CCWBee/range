// Burnt ground: a patch laid on the land where something went off or came down. Soot and thrown earth with a torn edge, a
// hollow in the middle where a bomb went in, and the light of the fire that stands on it. All are made before the first frame.
import * as THREE from '../../vendor/three.module.js';
import { groundHeight } from '../../physics.js';
import { material } from '../picture/glsl.js';

const SIDE = 16;
const VERTEX = `varying vec3 wp;varying vec2 q;void main(){q=position.xz;vec4 w=modelMatrix*vec4(position,1.);wp=w.xyz;gl_Position=projectionMatrix*viewMatrix*w;}`;
const FRAGMENT = `varying vec3 wp;varying vec2 q;uniform vec4 kind,blaze;
void main(){
 float r=length(q);if(r>.995)discard;vec2 way=q/max(r,1e-3);
 // Thrown out in spokes, further one way than another, and broken up at the edge.
 float spokes=fbm(way*2.6+kind.x,3),grain=fbm(q*7.+kind.x,4),fine=noise(q*31.+kind.x),torn=r*(1.-.42*spokes)+.16*grain,far_=1.-smoothstep(.72,.98,r);
 float soot=1.-smoothstep(.20,.66,torn),earth=(1.-smoothstep(.34,.80,torn))*smoothstep(-.25,.30,grain+.3*fine+.25*spokes);
 // The hollow and the lip round it, as a slope for the light to fall on.
 float rim=.27+.05*spokes,slope=kind.y*(r<rim?1.5*r/rim:-1.7*exp(-(r-rim)*16.));vec3 N=normalize(vec3(-way.x*slope+.35*grain,1.,-way.y*slope+.35*fine));
 float lip=kind.y*smoothstep(rim-.10,rim,r)*(1.-smoothstep(rim+.05,rim+.24,r+.1*grain));
 vec3 c=mix(vec3(.050,.041,.032),vec3(.011,.010,.0095),soot*(1.-.55*lip))*(1.+.7*grain+.25*fine);
 float cover=sat(max(soot*.96,max(earth*.80,lip*.95)))*far_;
 // The fire over it lights the ash and the grass past it.
 vec3 to=blaze.xyz-wp;float near_=dot(to,to),falls=blaze.w*(.2+.8*sat(dot(N,to)*inversesqrt(near_+.01)))/(1.+near_*.055);
 vec3 own=vec3(1.,.40,.12)*falls*mix(vec3(.052,.056,.026)*(1.+grain),c+.012,cover)*(1.-smoothstep(.6,.995,r));
 own+=vec3(1.,.18,.02)*kind.z*soot*smoothstep(.30,.95,noise(q*29.+kind.x+2.)+.5*noise(q*83.))*(1.-smoothstep(.1,.5,r))*.10;
 vec3 T=airThrough(cameraPosition,wp);gl_FragColor=vec4(sent(c*fill(N),vec3(0.),wp).rgb*cover+own*T,cover);}`;

export class Burns {
  // `high(x, z)` is the land as it is drawn, or null where it is not there yet.
  constructor(scene, high, { most = 8 } = {}) {
    this.high = high; this.turn = 0; this.stamp = 0;
    this.pool = Array.from({ length: most }, () => {
      const g = new THREE.PlaneGeometry(2, 2, SIDE, SIDE).rotateX(-Math.PI / 2); g.deleteAttribute('uv'); g.deleteAttribute('normal');
      const mesh = new THREE.Mesh(g, material({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -6, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
        vertexShader: VERTEX, fragmentShader: FRAGMENT, uniforms: { kind: { value: new THREE.Vector4() }, blaze: { value: new THREE.Vector4() } } }));
      mesh.visible = false; mesh.frustumCulled = false; mesh.renderOrder = 2; scene.add(mesh); return { mesh, key: null, seen: 0 };
    });
  }
  // The patch lies on the land corner by corner, a hand's breadth over it.
  lay({ mesh }) { const a = mesh.geometry.attributes.position, { x, z } = mesh.position, s = mesh.scale.x; for (let i = 0; i < a.count; i++) { const u = x + a.getX(i) * s, v = z + a.getZ(i) * s; a.setY(i, (this.high(u, v) ?? groundHeight(u, v)) - mesh.position.y + .07); } a.needsUpdate = true; }
  // Every frame, for as long as it is to lie there. `size` is its radius in metres and `hollow` how deep the pit looks.
  mark(key, at, size, hollow = 0) {
    let p = this.pool.find((o) => o.key === key); if (!p) { p = this.pool.find((o) => !o.key) || this.pool.reduce((a, b) => (a.born < b.born ? a : b)); p.key = key; p.born = ++this.stamp; p.mesh.position.set(at.x, groundHeight(at.x, at.z), at.z); p.mesh.scale.set(size, 1, size); p.mesh.material.uniforms.kind.value.set((this.stamp * 7.31) % 50, hollow, 0, 0); this.lay(p); }
    p.seen = this.frame; p.mesh.visible = true; p.mesh.material.uniforms.blaze.value.w = 0; p.mesh.material.uniforms.kind.value.z = 0; return p;
  }
  // A fire over a patch: where, how strong, and how far its ash still glows.
  light(p, x, y, z, strength, embers = 0) { p.mesh.material.uniforms.blaze.value.set(x, y, z, strength); p.mesh.material.uniforms.kind.value.z = embers; }
  begin() { this.frame = (this.frame || 0) + 1; }
  // The land sharpens as the eye comes near, so one patch in turn is laid again.
  end() { for (const p of this.pool) if (p.key && p.seen !== this.frame) { p.key = null; p.mesh.visible = false; } if (this.frame % 12 === 0) { const p = this.pool[this.turn = (this.turn + 1) % this.pool.length]; if (p.key) this.lay(p); } }
  hide() { for (const p of this.pool) { p.key = null; p.mesh.visible = false; } }
  // Out of sight for a while, and found again as they lay. None is laid afresh in the first pictures after it, while the land they lie on is brought back.
  cover() { for (const p of this.pool) p.mesh.visible = false; this.frame -= (this.frame || 0) % 12; }
}
