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

// A patch that has a place keeps it until something waiting is this much nearer the eye, so that two do not change places to and fro
// while the eye goes between them.
const NEARER = .8, SPARE = 20;
// How many that lie on ground since drawn anew are laid again in one frame. Laying every one every frame costs a frame too much.
const AGAIN = 2;
// Which of two the eye looks for first: the ground round a fire before a cold pit, however near, and of two alike the nearer.
const before = (a, b) => (a.hollow > 0) === (b.hollow > 0) ? a.far < b.far : b.hollow > 0;

export class Burns {
  // `high(x, z, among)` is the land as it is drawn, or null where it is not there yet, and `over(x, z, reach, out)` puts into `out` the pieces of it in view
  // under a square: each a mesh with its place and size, which `high` is then asked to read among.
  constructor(scene, high, { most = 8, over = () => [] } = {}) {
    this.high = high; this.over = over; this.found = []; this.stamp = 0; this.shapes = 0; this.frame = 0;
    // What has been asked for, by what asked, and this frame's list of it.
    this.records = new WeakMap(); this.asked = []; this.asking = 0;
    this.pool = Array.from({ length: most }, () => {
      const g = new THREE.PlaneGeometry(2, 2, SIDE, SIDE).rotateX(-Math.PI / 2); g.deleteAttribute('uv'); g.deleteAttribute('normal');
      const mesh = new THREE.Mesh(g, material({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -6, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
        vertexShader: VERTEX, fragmentShader: FRAGMENT, uniforms: { kind: { value: new THREE.Vector4() }, blaze: { value: new THREE.Vector4() } } }));
      mesh.visible = false; mesh.frustumCulled = false; mesh.renderOrder = 2; scene.add(mesh); return { mesh, key: null, of: null, born: 0, on: [] };
    });
  }
  // The patch lies on the land corner by corner, a hand's breadth over it, and keeps note of which pieces of land that was.
  lay({ mesh, on }) {
    const a = mesh.geometry.attributes.position, { x, z } = mesh.position, s = mesh.scale.x, among = this.over(x, z, s, this.found);
    on.length = 0; for (const t of among) { const q = t.mesh.material.uniforms.place.value; on.push(q.x, q.y, q.z); }
    for (let i = 0; i < a.count; i++) { const u = x + a.getX(i) * s, v = z + a.getZ(i) * s; a.setY(i, (this.high(u, v, among) ?? groundHeight(u, v)) - mesh.position.y + .07); } a.needsUpdate = true;
  }
  // Whether a piece of land is drawn under the patch that it was not laid on, so that it may lie under the ground. A piece that has only gone from view changes nothing.
  stale({ mesh, on }) {
    for (const t of this.over(mesh.position.x, mesh.position.z, mesh.scale.x, this.found)) {
      const q = t.mesh.material.uniforms.place.value; let i = 0; while (i < on.length && !(on[i] === q.x && on[i + 1] === q.y && on[i + 2] === q.z)) i += 3;
      if (i === on.length) return true;
    }
    return false;
  }
  // Every frame, for as long as it is to lie there. `size` is its radius in metres and `hollow` how deep the pit looks. What is
  // returned is lit by `light`; whether there is room for it is settled by `end`, when everything has been asked for.
  mark(key, at, size, hollow = 0) {
    let r = this.records.get(key);
    if (!r) this.records.set(key, r = { key, at: new THREE.Vector3(), size: 0, hollow: 0, shape: 0, blaze: new THREE.Vector4(), embers: 0, place: null, far: 0, under: false, asked: -1 });
    // A burn keeps its torn edge for as long as it goes on being asked for; one that had gone out begins a new one.
    if (r.asked < this.frame - 1 || !r.shape) r.shape = (++this.shapes * 7.31) % 50;
    r.at.copy(at); r.size = size; r.hollow = hollow; r.blaze.w = 0; r.embers = 0; r.asked = this.frame; this.asked[this.asking++] = r;
    return r;
  }
  // A fire over a patch: where, how strong, and how far its ash still glows.
  light(r, x, y, z, strength, embers = 0) { r.blaze.set(x, y, z, strength); r.embers = embers; }
  begin() { this.frame++; this.asking = 0; }
  // Whether a pit lies under a burn that has no hollow and covers it, which is then all that is seen of it.
  covered(r) {
    for (let i = 0; i < this.asking; i++) { const o = this.asked[i]; if (!o.hollow && (o.at.x - r.at.x) ** 2 + (o.at.z - r.at.z) ** 2 < (o.size * .6) ** 2) return true; }
    return false;
  }
  take(p, r) {
    p.of = r; p.key = r.key; p.born = ++this.stamp; r.place = p;
    p.mesh.position.set(r.at.x, groundHeight(r.at.x, r.at.z), r.at.z); p.mesh.scale.set(r.size, 1, r.size); p.mesh.material.uniforms.kind.value.set(r.shape, r.hollow, 0, 0); this.lay(p);
  }
  leave(p) { if (p.of) p.of.place = null; p.of = p.key = null; p.mesh.visible = false; }
  // The places are shared out, burns first and the nearest first: a free one is taken by the first that waits, and when none is
  // free a burn puts out a cold pit, and otherwise only a much nearer one the farthest. One that stays is laid again only when
  // the land under it is drawn anew, as it is when the eye comes near: the nearest of those first, and few in a frame.
  end(eye) {
    const { asked, asking, pool } = this;
    for (const p of pool) if (p.of && p.of.asked !== this.frame) this.leave(p);
    for (let i = 0; i < asking; i++) {
      const r = asked[i]; r.far = eye ? r.at.distanceTo(eye) : 0; r.under = r.hollow > 0 && this.covered(r);
      if (r.under && r.place) this.leave(r.place);
    }
    for (;;) {
      let near = null;
      for (let i = 0; i < asking; i++) { const r = asked[i]; if (!r.place && !r.under && (!near || before(r, near))) near = r; }
      if (!near) break;
      let free = null, last = null;
      for (const p of pool) { if (!p.of) { free = p; break; } if (!last || before(last.of, p.of)) last = p; }
      if (!free) {
        const alike = (near.hollow > 0) === (last.of.hollow > 0);
        if (!before(near, last.of) || alike && !(near.far < last.of.far * NEARER - SPARE)) break;
        this.leave(last); free = last;
      }
      this.take(free, near);
    }
    for (const p of pool) if (p.of) { const u = p.mesh.material.uniforms; u.blaze.value.copy(p.of.blaze); u.kind.value.z = p.of.embers; p.mesh.visible = true; }
    for (let n = 0; n < AGAIN; n++) {
      let near = null; for (const p of pool) if (p.key && (!near || p.of.far < near.of.far) && this.stale(p)) near = p;
      if (!near) break;
      this.lay(near);
    }
  }
  hide() { for (const p of this.pool) this.leave(p); this.asking = 0; }
  // Out of sight for a while, and found again as they lay.
  cover() { for (const p of this.pool) p.mesh.visible = false; }
}
