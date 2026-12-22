// Everything that stands on the ground or flies: models from the kit, the aircraft, houses built from their
// footprints, plants, pavement and lamps.
import * as THREE from '../../vendor/three.module.js';
import { material, seeded, SEA } from './glsl.js';

const V3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const clamp = THREE.MathUtils.clamp;

// ---- kit -------------------------------------------------------------------------------------------
const SURFACE_VERTEX = `
attribute vec3 color;varying vec3 wp,wn,shade,lp,ln;varying vec2 uvp;
void main(){vec4 w=modelMatrix*vec4(position,1.);wp=w.xyz;wn=mat3(modelMatrix)*normal;lp=position;ln=normal;shade=color;uvp=uv;gl_Position=projectionMatrix*viewMatrix*w;}`;
const SURFACE_FRAGMENT = `
varying vec3 wp,wn,shade,lp,ln;varying vec2 uvp;
uniform vec3 base;uniform float metal,rough,mapped,power,nozzle,opacity,lamp,facade;uniform sampler2D map;
void main(){
 vec3 N=normalize(wn),V=normalize(wp-cameraPosition);if(dot(N,V)>0.)N=-N;
 vec3 c=base;if(mapped>.5){vec4 t=texture2D(map,uvp);c*=lin(t.rgb);}
 float ao=shade.r;
 // Rain has streaked the paint along the airflow, and the metal is a little uneven.
 float grime=.5+.5*fbm(vec2(lp.x*5.,lp.z*.55+lp.y*2.),4);c*=mix(1.,.84+.28*grime,mapped);
 vec3 light=fill(N)*mix(.35,1.,ao);
 vec3 R=reflect(V,N);float F=mix(.045,.55,metal);F+=(1.-F)*pow(1.-sat(-dot(V,N)),5.)*(1.-.75*rough);
 float lod=mix(1.5,7.6,sat(rough*1.25));
 vec3 s=mix(vec3(.028,.032,.036),skyAt(normalize(vec3(R.x,max(R.y,.01),R.z)),lod),smoothstep(-.25,.18,R.y));
 vec3 o=c*light*(1.-metal*.75)+s*F*mix(vec3(1),c*2.2,metal)*mix(.3,1.,ao);
 if(nozzle>.5){
  float r=length(lp.xy),inner=gl_FrontFacing&&dot(ln.xy,lp.xy)>0.?0.:step(.12,r);
  float ring=.55+.45*sin(atan(lp.y,lp.x)*18.);
  o*=mix(.62,.16,inner);
  o+=power*inner*mix(vec3(1.3,.26,.035),vec3(1.9,.72,.20),smoothstep(.3,-.5,lp.z))*(.45+.75*ring*smoothstep(.62,-.2,lp.z));
 }
 if(facade>.5&&abs(N.y)<.4){
  // Rows of glazing between bands of wall, a few rooms lit.
  float run=abs(N.x)>abs(N.z)?wp.z:wp.x,foot=distance(wp,cameraPosition)*pixel;vec2 g=vec2(run/3.4,(wp.y-.4)/3.9),id=floor(g),u=fract(g);vec2 aa=foot/vec2(3.4,3.9)+.01;
  float w=smoothstep(.05,.05+aa.x,u.x)*smoothstep(.95,.95-aa.x,u.x)*smoothstep(.26,.26+aa.y,u.y)*smoothstep(.80,.80-aa.y,u.y);
  o*=1.-.22*smoothstep(.88,.98,u.y);float lit=step(.70,hash(id+7.));
  o=mix(o,skyAt(normalize(vec3(R.x,abs(R.y)+.1,R.z)),4.)*.35+lit*vec3(.80,.52,.26)*(.5+.6*hash(id*3.)),w*.92);}
 o+=lamp*base*3.;
 gl_FragColor=grade(air(o,wp),opacity);
}`;

export function surface({ colour = [0.5, 0.5, 0.5], metal = 0, rough = .7, map = null, nozzle = false, opacity = 1, lamp = 0, facade = 0 }) {
  return material({
    side: nozzle ? THREE.DoubleSide : THREE.FrontSide,
    vertexShader: SURFACE_VERTEX, fragmentShader: SURFACE_FRAGMENT, transparent: opacity < 1, depthWrite: opacity === 1,
    uniforms: {
      base: { value: V3(...colour) }, metal: { value: metal }, rough: { value: rough }, map: { value: map }, mapped: { value: map ? 1 : 0 },
      nozzle: { value: nozzle ? 1 : 0 }, power: { value: 0 }, opacity: { value: opacity }, lamp: { value: lamp }, facade: { value: facade },
    },
  });
}

export async function loadKit(base) {
  const [manifest, buffer] = await Promise.all([fetch(base + 'kit.json').then((r) => r.json()), fetch(base + 'kit.bin').then((r) => r.arrayBuffer())]);
  const spread = (offset, count, stride, lo, hi) => {
    const q = new Uint16Array(buffer, offset, count * stride), out = new Float32Array(count * stride);
    for (let i = 0; i < out.length; i++) { const k = i % stride; out[i] = lo[k] + q[i] / 65535 * (hi[k] - lo[k]); }
    return out;
  };
  const parts = {};
  for (const [name, list] of Object.entries(manifest.assets)) parts[name] = list.map((p) => {
    const g = new THREE.BufferGeometry(), n = p.n;
    g.setAttribute('position', new THREE.BufferAttribute(spread(p.p, n, 3, p.b.slice(0, 3), p.b.slice(3)), 3));
    g.setAttribute('normal', new THREE.BufferAttribute(new Int8Array(buffer, p.no, n * 3), 3, true));
    g.setAttribute('uv', new THREE.BufferAttribute(p.uv != null ? spread(p.uv, n, 2, p.ub.slice(0, 2), p.ub.slice(2)) : new Float32Array(n * 2), 2));
    g.setAttribute('color', new THREE.BufferAttribute(p.c != null ? new Uint8Array(buffer, p.c, n * 3) : new Uint8Array(n * 3).fill(255), 3, true));
    g.setIndex(new THREE.BufferAttribute(p.ib === 2 ? new Uint16Array(buffer, p.x, p.i) : new Uint32Array(buffer, p.x, p.i), 1));
    return { geometry: g, material: p.m };
  });
  return { parts, materials: manifest.materials, pivots: manifest.pivots };
}

function assemble(kit, name, pick) {
  const group = new THREE.Group(); group.name = name;
  for (const p of kit.parts[name] || []) { const m = new THREE.Mesh(p.geometry, pick(p.material, name)); m.renderOrder = 1; m.name = p.material; group.add(m); }
  return group;
}

// ---- the aircraft ----------------------------------------------------------------------------------
const PLUME = `
varying vec3 lp;uniform vec3 eye;uniform float power;
void main(){
 vec3 ray=normalize(lp-eye);float sum=0.,hot=0.;
 float jitter=hash(gl_FragCoord.xy+fract(time)*17.);
 for(int i=0;i<18;i++){
  vec3 s=lp+ray*(float(i)+jitter)*mix(.09,.55,abs(ray.z));
  if(s.z<0.||s.z>1.)continue;
  float t=s.z,r=length(s.xy)/(.30+.16*t);
  float flick=1.+.22*sin(t*41.-time*63.+s.x*9.)+.15*sin(t*23.-time*47.);
  float e=exp(-r*r*3.2)*pow(1.-t,1.6)*flick;sum+=e;hot+=e*exp(-t*13.)*(1.+.8*pow(max(0.,cos(t*58.)),6.));
 }
 vec3 c=vec3(1.0,.30,.075)*sum*.042+vec3(1.4,.80,.42)*hot*.10;
 gl_FragColor=vec4(pow(c*power,vec3(1./1.8)),1.);
}`;

export class Jet {
  constructor(scene, kit, skin) {
    this.root = new THREE.Group(); scene.add(this.root); this.hinges = {}; this.nozzles = [];
    const cache = {};
    const pick = (m, name) => {
      if (name.startsWith('jet_nozzle')) { const s = surface({ colour: [.15, .14, .135], metal: .25, rough: .6, nozzle: true }); this.nozzles.push(s); return s; }
      if (cache[m]) return cache[m];
      const d = kit.materials[m];
      if (m === 'raf_airframe') return cache[m] = surface({ colour: [3.85, 3.45, 3.12], metal: 0, rough: 1, map: skin });
      if (m === 'canopy') return cache[m] = surface({ colour: [.02, .025, .03], metal: 0, rough: .08, opacity: .86 });
      return cache[m] = surface({ colour: d.c, metal: d.m * .6, rough: d.r });
    };
    const wheels = ['jet_gear_nose', 'jet_gear_main_l', 'jet_gear_main_r'];
    for (const name of Object.keys(kit.parts)) {
      if (!name.startsWith('jet_')) continue;
      const part = assemble(kit, name, pick), pivot = kit.pivots[name];
      if (pivot) {
        const hinge = new THREE.Group(); hinge.position.set(...pivot.point); hinge.add(part); this.root.add(hinge);
        this.hinges[name] = { hinge, part, axis: V3(...pivot.axis).normalize(), range: pivot.range, leg: wheels.indexOf(name) };
      } else this.root.add(part);
    }
    for (const [x, y, z] of [[-2.4, -1.036, .75], [2.4, -1.036, .75], [-3.55, -.981, 1.85], [3.55, -.981, 1.85]]) { const b = assemble(kit, 'bomb', pick); b.position.set(x, y, z); this.root.add(b); (this.stores ||= []).push(b); }
    for (const s of [-1, 1]) { const a = assemble(kit, 'asraam', pick); a.position.set(s * 4.65, -.857, 2.8); this.root.add(a); }
    this.loose = assemble(kit, 'bomb', pick); this.loose.visible = false; scene.add(this.loose);
    // Reheat: a cone of light marched in its own space, and the disc of flame seen up the pipe.
    const cone = new THREE.CylinderGeometry(.62, .42, 1, 20, 1, false); cone.rotateX(Math.PI / 2); cone.translate(0, 0, .5);
    this.plumes = [-.576, .576].map((x) => {
      const m = new THREE.Mesh(cone, material({
        transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.FrontSide,
        uniforms: { eye: { value: V3() }, power: { value: 0 } },
        vertexShader: 'varying vec3 lp;void main(){lp=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: PLUME,
      }));
      m.position.set(x, -.023, 6.12); m.renderOrder = 12; this.root.add(m);
      m.onBeforeRender = (r, s, camera) => { m.material.uniforms.eye.value.copy(camera.position); m.worldToLocal(m.material.uniforms.eye.value); m.material.uniformsNeedUpdate = true; };
      const disc = new THREE.Mesh(new THREE.CircleGeometry(.40, 24), material({
        transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { power: { value: 0 } },
        vertexShader: 'varying vec2 q;void main(){q=position.xy/.40;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
        fragmentShader: `varying vec2 q;uniform float power;void main(){float r=length(q),a=atan(q.y,q.x);
 float f=.75+.25*sin(a*9.+noise(q*4.+time*9.)*2.);float core=exp(-r*r*2.6);
 vec3 c=mix(vec3(1.,.36,.08),vec3(1.,.90,.68),core)*(.35+1.7*core)*f*smoothstep(1.,.86,r);gl_FragColor=vec4(c*power,1.);}`,
      }));
      disc.position.set(x, -.023, 5.62); disc.renderOrder = 11; this.root.add(disc);
      return { m, disc };
    });
  }

  hinge(name, angle) { const h = this.hinges[name]; if (h) h.hinge.quaternion.setFromAxisAngle(h.axis, angle); }

  update(flight, dt) {
    this.root.position.copy(flight.position); this.root.quaternion.copy(flight.attitude);
    const s = flight.surfaces, gear = flight.gearPosition;
    this.hinge('jet_canard_l', s.canardL); this.hinge('jet_canard_r', s.canardR); this.hinge('jet_elevon_l', s.elevonL); this.hinge('jet_elevon_r', s.elevonR);
    this.hinge('jet_rudder', s.rudder); this.hinge('jet_airbrake', s.airbrake * .9);
    for (const [name, h] of Object.entries(this.hinges)) {
      if (/gear|door/.test(name)) { const f = clamp(name.includes('door') ? gear * 1.15 : gear, 0, 1); this.hinge(name, h.range[0] + (h.range[1] - h.range[0]) * f); }
      if (h.leg >= 0) h.part.position.y = clamp(flight.legs[h.leg].compression * .35, 0, .28);
      if (name.includes('nozzle')) h.part.scale.set(1 - .18 * (1 - s.nozzle), 1 - .18 * (1 - s.nozzle), 1);
    }
    const power = flight.crashed ? 0 : flight.reheat, warm = Math.max(power, clamp(flight.spool - .5, 0, 1) * .22);
    for (const n of this.nozzles) n.uniforms.power.value = warm;
    for (const { m, disc } of this.plumes) { m.visible = power > .02; m.material.uniforms.power.value = power; m.scale.set(1, 1, 8.5 * (.7 + .3 * power)); disc.visible = warm > .02; disc.material.uniforms.power.value = warm; }
  }
}

// ---- houses ----------------------------------------------------------------------------------------
const HOUSE_VERTEX = `
attribute vec4 info;varying vec3 wp,wn;varying vec4 f;
void main(){wp=position;wn=normal;f=info;gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);}`;
const HOUSE_FRAGMENT = `
varying vec3 wp,wn;varying vec4 f;
void main(){
 vec3 N=normalize(wn),V=wp-cameraPosition;float d=length(V);V/=d;float seed=floor(f.w),part=fract(f.w)*10.;
 float a=hash(vec2(seed,1.)),b=hash(vec2(seed,2.)),foot=d*pixel;vec3 c;vec3 glow=vec3(0.);float wet=0.;
 vec3 light=fill(N);
 if(part<2.5){
  c=a<.42?vec3(.40,.40,.385):a<.62?vec3(.36,.33,.27):a<.86?vec3(.17,.145,.125):vec3(.25,.26,.27);
  c*=.80+.35*b;
  float big=step(1.5,part);
  c=mix(c,vec3(.22,.235,.25)*(.7+.6*b),big);
  if(a>.62&&a<.86&&big<.5)c*=1.+.30*noise(vec2(f.x*2.2,f.y*4.))*sat(1.5-foot*3.);
  if(big>.5)c*=1.-.12*sat(1.4-foot*3.)*step(.5,fract(f.x*1.4));
  c*=1.+.10*noise(vec2(f.x*.6,f.y*.5)+seed)-.16*sat(1.-f.y*.5);
  vec2 g=vec2(f.x/2.9,(f.y-.15)/2.65),id=floor(g),u=fract(g)-.5;
  float has=step(.24,hash(id+seed*1.7))*step(f.y,f.z-.35)*step(.3,f.y)*(1.-big*.75);
  vec2 half_=vec2(.19,.23);vec2 aa=vec2(foot/2.9,foot/2.65)*.7+.012;
  vec2 e=smoothstep(half_+aa,half_-aa,abs(u-vec2(0.,.04)));float win=e.x*e.y*has;
  vec2 e2=smoothstep(half_+.045+aa,half_+.045-aa,abs(u-vec2(0.,.04)));float frame=e2.x*e2.y*has-win;
  float lit=step(.83,hash(id*3.1+seed));
  vec3 R=reflect(V,N);vec3 pane=skyAt(normalize(vec3(R.x,abs(R.y)+.12,R.z)),4.)*.30+vec3(.006);
  c=mix(c,vec3(.42),sat(frame)*.6);
  light*=mix(.62,1.,sat(f.y/2.2))*mix(.80,1.,sat((f.z-f.y)*1.8));
  c=c*light;c=mix(c,pane,win*.9);
  glow=win*lit*mix(vec3(.95,.50,.17),vec3(.80,.62,.38),hash(id+seed))*(.6+.6*hash(id*5.+seed));
 }else if(part<4.5){
  c=b<.70?vec3(.052,.056,.066):b<.88?vec3(.105,.062,.046):vec3(.075,.074,.072);
  c*=.8+.5*hash(vec2(seed,3.));
  if(part>3.5)c=vec3(.085,.09,.096)*(.7+.7*b);
  float rows=sat(1.4-foot*7.);c*=1.+.16*rows*sin(f.y*17.)+.22*noise(vec2(f.x*.7,f.y*.7)+seed)*sat(1.5-foot);
  c*=light;
  vec3 R=reflect(V,N);float F=.04+.6*pow(1.-sat(-dot(V,N)),4.);c+=skyAt(normalize(vec3(R.x,abs(R.y)+.05,R.z)),5.6)*F*.55;
 }else c=vec3(.13,.09,.07)*(.7+.6*b)*light;
 gl_FragColor=grade(air(c+glow,wp),1.);
}`;

export function buildHouses(scene, data, { chimneys = true } = {}) {
  const [count, outline] = new Uint32Array(data, 0, 2), H = new Float32Array(data, 8, count * 10), P = new Float32Array(data, 8 + count * 40, outline * 2);
  const cells = new Map(), lamps = [];
  const cellOf = (x, z) => { const k = `${Math.floor(x / 2500)},${Math.floor(z / 2500)}`; if (!cells.has(k)) cells.set(k, { p: [], n: [], f: [], x: [] }); return cells.get(k); };
  const quad = (o, pts, n, uv, top, code) => {
    const s = o.p.length / 3; pts.forEach((q, i) => { o.p.push(...q); o.n.push(n[0] * 127, n[1] * 127, n[2] * 127); o.f.push(uv[i][0], uv[i][1], top, code); });
    o.x.push(s, s + 1, s + 2); if (pts.length === 4) o.x.push(s, s + 2, s + 3);
  };
  for (let i = 0; i < count; i++) {
    const [x, z, turn, L, W, tall, base, drop, n, first] = H.subarray(i * 10, i * 10 + 10), o = cellOf(x, z), seed = i % 997;
    const ca = Math.cos(turn), sa = Math.sin(turn), at = (u, v, y) => [x + u * ca - v * sa, y, z + u * sa + v * ca], dir = (u, v, y = 0) => [u * ca - v * sa, y, u * sa + v * ca];
    const floor = base - 1.2, ground = base + Math.min(drop, 1.5);
    if (n) {
      const top = ground + tall, ring = []; for (let k = 0; k < n; k++) ring.push([P[(first + k) * 2], P[(first + k) * 2 + 1]]);
      let run = 0;
      for (let k = 0; k < n; k++) {
        const a = ring[k], b = ring[(k + 1) % n], dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz); if (l < .05) continue;
        quad(o, [[a[0], floor, a[1]], [a[0], top, a[1]], [b[0], top, b[1]], [b[0], floor, b[1]]], [-dz / l * -1, 0, dx / l * -1], [[run, floor - ground], [run, tall], [run + l, tall], [run + l, floor - ground]], tall, seed + .1); run += l;
      }
      const shape = ring.map(([a, b]) => new THREE.Vector2(a, b)), s = o.p.length / 3;
      for (const [a, b] of ring) { o.p.push(a, top, b); o.n.push(0, 127, 0); o.f.push(a - x, b - z, 0, seed + .4); }
      for (const t of THREE.ShapeUtils.triangulateShape(shape, [])) { const A = ring[t[0]], B = ring[t[1]], C = ring[t[2]]; const up = (B[1] - A[1]) * (C[0] - A[0]) - (B[0] - A[0]) * (C[1] - A[1]) > 0; o.x.push(s + t[0], s + (up ? t[1] : t[2]), s + (up ? t[2] : t[1])); }
    } else {
      const shed = L * W > 420, rise = shed ? Math.min(3, W * .10) : Math.min(3.4, W * .40), eaves = Math.max(2.3, tall - rise * .75), a = L / 2, b = W / 2, y0 = floor, y1 = ground + eaves, y2 = y1 + rise, h = eaves, code = seed + (shed ? .2 : .1), lap = shed ? .2 : .35;
      quad(o, [at(-a, b, y0), at(-a, b, y1), at(a, b, y1), at(a, b, y0)].reverse(), dir(0, 1), [[0, y0 - ground], [0, h], [L, h], [L, y0 - ground]].reverse(), h, code);
      quad(o, [at(a, -b, y0), at(a, -b, y1), at(-a, -b, y1), at(-a, -b, y0)].reverse(), dir(0, -1), [[0, y0 - ground], [0, h], [L, h], [L, y0 - ground]].reverse(), h, code);
      for (const e of [1, -1]) {
        quad(o, [at(e * a, e * b, y0), at(e * a, e * b, y1), at(e * a, -e * b, y1), at(e * a, -e * b, y0)].reverse(), dir(e, 0), [[0, y0 - ground], [0, h], [W, h], [W, y0 - ground]].reverse(), h, code);
        quad(o, [at(e * a, e * b, y1), at(e * a, 0, y2), at(e * a, -e * b, y1)].reverse(), dir(e, 0), [[0, h], [b, h + rise], [W, h]].reverse(), h, code);
        const m = Math.hypot(b, rise), over = lap * rise / b, slope = m + lap;
        const roof = [at(-a - lap, e * (b + lap), y1 - over), at(-a - lap, 0, y2 + .02), at(a + lap, 0, y2 + .02), at(a + lap, e * (b + lap), y1 - over)], uv = [[0, 0], [0, slope], [L, slope], [L, 0]];
        quad(o, e > 0 ? roof.reverse() : roof, dir(0, e * rise / m, b / m), e > 0 ? uv.reverse() : uv, 0, seed + (shed ? .4 : .3));
      }
      if (chimneys && !shed && L > 6) for (const e of (i % 3 ? [1] : [1, -1])) {
        const c = e * (a - .5), t = y2 + 1.1, s = .42; const q = [[c - s, -s], [c + s, -s], [c + s, s], [c - s, s]];
        for (let k = 0; k < 4; k++) { const A = q[k], B = q[(k + 1) % 4]; quad(o, [at(A[0], A[1], y2 - 1), at(A[0], A[1], t), at(B[0], B[1], t), at(B[0], B[1], y2 - 1)], dir([0, 1, 0, -1][k], [-1, 0, 1, 0][k]), [[0, 0], [0, 1], [1, 1], [1, 0]], 0, seed + .5); }
        quad(o, q.map(([u, v]) => at(u, v, t)).reverse(), [0, 1, 0], [[0, 0], [0, 1], [1, 1], [1, 0]], 0, seed + .5);
      }
    }
    if (i % 5 === 0) lamps.push([...at(L / 2 + 5, W / 2 + 6, ground + 5.2), i % 15 ? 1 : 2]);
  }
  const m = material({ vertexShader: HOUSE_VERTEX, fragmentShader: HOUSE_FRAGMENT, side: THREE.DoubleSide }), group = new THREE.Group();
  for (const o of cells.values()) {
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(o.p, 3)); g.setAttribute('normal', new THREE.BufferAttribute(new Int8Array(o.n), 3, true));
    g.setAttribute('info', new THREE.Float32BufferAttribute(o.f, 4)); g.setIndex(o.x); g.computeBoundingSphere();
    const mesh = new THREE.Mesh(g, m); mesh.matrixAutoUpdate = false; mesh.renderOrder = 1; group.add(mesh);
  }
  scene.add(group); return { group, lamps };
}

// ---- plants ----------------------------------------------------------------------------------------
export function buildPlants(scene, index, data, atlas, { share = 1, reach = [5200, 1900] } = {}) {
  const corner = new THREE.BufferAttribute(new Float32Array([-.5, 0, 0, .5, 0, 0, .5, 1, 0, -.5, 1, 0]), 3), group = new THREE.Group(), cells = [];
  const m = (place) => material({
    uniforms: { atlas: { value: atlas }, place, reach: { value: new THREE.Vector2(...reach) } }, side: THREE.DoubleSide, alphaToCoverage: true,
    vertexShader: `attribute vec4 spot;uniform vec2 place;uniform vec2 reach;varying vec3 wp;varying vec3 q;varying float tint,fade;
void main(){
 vec3 o=vec3(place.x+spot.x*1250.,spot.y*65535./256.-100.,place.y+spot.z*1250.);float code=floor(spot.w*65535.+.5),kind=floor(code/4096.),size=mod(code,4096.)/200.;
 vec3 e=cameraPosition-o;float d=length(e);e/=d;
 float far=kind<3.5?reach.x:reach.y;fade=smoothstep(far,far*.8,d);
 vec3 side=normalize(vec3(e.z,0.,-e.x)+vec3(1e-5,0.,0.)),up=normalize(cross(e,side));if(up.y<0.)up=-up;
 float el=degrees(asin(clamp(e.y,0.,1.))),row=el<10.?0.:el<28.?1.:el<49.?2.:el<74.?3.:4.;
 float cy=kind<3.5?.5:kind<6.5?.32:.22,ext=kind<3.5?.54:.56,unit=size/(kind<3.5?1.:.72);
 float flip=fract(spot.x*917.)<.5?-1.:1.;
 vec2 c=vec2(position.x,position.y-.5)*2.*ext*unit*(fade>0.?1.:0.);
 wp=o+vec3(0.,cy*unit-.15,0.)+side*c.x*flip+up*c.y;
 q=vec3((kind+position.x+.5)/8.,(row+1.-position.y)/5.,0.);tint=fract(spot.z*431.);
 gl_Position=projectionMatrix*viewMatrix*vec4(wp,1.);}`,
    fragmentShader: `varying vec3 wp;varying vec3 q;varying float tint,fade;uniform sampler2D atlas;
void main(){vec4 t=texture2D(atlas,q.xy);float a=t.a*fade;a=(a-.42)/max(fwidth(a),.0001)+.5;if(a<.03)discard;
 vec3 c=lin(t.rgb)*mix(vec3(.52,.56,.57),vec3(.86,.78,.72),tint);
 gl_FragColor=grade(air(c,wp),sat(a));}`,
  });
  for (const [i, j, first, count, lo, hi] of index) {
    const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', corner); g.setIndex([0, 1, 2, 0, 2, 3]);
    // Stored as x, z, y, code; read as x, y, z, code.
    const s = new Uint16Array(data, first * 8, count * 4), t = new Uint16Array(count * 4); for (let k = 0; k < count; k++) { t[k * 4] = s[k * 4]; t[k * 4 + 1] = s[k * 4 + 2]; t[k * 4 + 2] = s[k * 4 + 1]; t[k * 4 + 3] = s[k * 4 + 3]; }
    g.setAttribute('spot', new THREE.InstancedBufferAttribute(t, 4, true)); g.instanceCount = Math.floor(count * share);
    const x = -7000 + i * 1250, z = -14000 + j * 1250; g.boundingSphere = new THREE.Sphere(V3(x + 625, (lo + hi) / 2, z + 625), 900);
    const mesh = new THREE.Mesh(g, m({ value: new THREE.Vector2(x, z) })); mesh.matrixAutoUpdate = false; mesh.renderOrder = 2.5; group.add(mesh); cells.push({ mesh, x: x + 625, z: z + 625, count: g.instanceCount });
  }
  scene.add(group);
  return { group, update(eye) { for (const c of cells) { const d = Math.max(0, Math.hypot(c.x - eye.x, c.z - eye.z, eye.y + 40) - 884); c.mesh.visible = d < reach[0]; c.mesh.geometry.instanceCount = Math.floor(c.count * (d < 1500 ? 1 : clamp(1.35 - d / reach[0], .35, 1))); } } };
}

// ---- pavement --------------------------------------------------------------------------------------
export function buildPavement(scene, place, shade) {
  const p = [], kind = [], index = [];
  const lay = (polygons, y, k) => {
    for (const [outer, ...holes] of polygons) {
      const v = (r) => r.slice(0, -1).map(([a, b]) => new THREE.Vector2(a, b)), a = v(outer), h = holes.map(v), all = [a, ...h].flat(), s = p.length / 3;
      for (const q of all) { p.push(q.x, y, q.y); kind.push(k); }
      for (const t of THREE.ShapeUtils.triangulateShape(a, h)) { const [A, B, C] = t.map((i) => all[i]); const up = (B.y - A.y) * (C.x - A.x) - (B.x - A.x) * (C.y - A.y) > 0; index.push(s + t[0], s + (up ? t[1] : t[2]), s + (up ? t[2] : t[1])); }
    }
  };
  lay(place.shoulder, .010, 1); lay(place.pave, .022, 0);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('kind', new THREE.Float32BufferAttribute(kind, 1)); g.setIndex(index);
  const [, , c, d] = place.runway, [a, b] = place.runway, south = [(c[0] + d[0]) / 2, (c[1] + d[1]) / 2], north = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], length = Math.hypot(north[0] - south[0], north[1] - south[1]);
  const m = material({
    polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -40,
    uniforms: {
      start: { value: new THREE.Vector2(...south) }, axis: { value: new THREE.Vector2((north[0] - south[0]) / length, (north[1] - south[1]) / length) }, size: { value: new THREE.Vector2(Math.abs(b[0] - a[0]) / 2, length) },
      shade: { value: shade }, jet: { value: new THREE.Vector4(0, 1e5, 0, 0) }, fires: { value: [V3(0, 1e5, 0), V3(0, 1e5, 0)] }, power: { value: 0 },
    },
    vertexShader: 'attribute float kind;varying vec3 wp;varying float k;void main(){wp=position;k=kind;gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);}',
    fragmentShader: `varying vec3 wp;varying float k;uniform vec2 start,axis,size;uniform sampler2D shade;uniform vec4 jet;uniform vec3 fires[2];uniform float power;
float box(float x,float a,float b,float w){return sat((x-a)/w+.5)*sat((b-x)/w+.5);}
void main(){
 vec3 V=wp-cameraPosition;float d=length(V);V/=d;float fx=d*pixel,fz=fx/max(.02,-V.y);
 vec2 r=wp.xz-start;float z=dot(r,axis),x=dot(r,vec2(-axis.y,axis.x));bool runway=abs(x)<size.x+.3&&z>-1.&&z<size.y+1.&&k<.5;
 vec2 g=runway?vec2(x,z):wp.xz;vec2 bay=runway?vec2(4.78,6.1):vec2(5.6,5.6);
 vec2 cell=g/bay,id=floor(cell),u=(fract(cell)-.5)*bay;
 float slab=hash(id+3.),slab2=hash(id+17.);float detail=sat(1.6-fz*1.2),fine=sat(1.5-fz*14.);
 float n1=fbm(wp.xz*.055,4),n2=fbm(wp.xz*vec2(.62,.40)+9.,4),n3=fine>0.?noise(wp.xz*23.)*fine+.6*noise(wp.xz*61.)*sat(1.5-fz*40.):0.;
 vec3 c=mix(vec3(.037,.037,.040),vec3(.060,.060,.065),sat(.5+.55*(slab-.5)+n1*.6+.35*n2));
 if(k>.5)c=vec3(.023,.024,.027)*(1.+.5*n2);
 c*=1.+.20*n3;
 // Joints between the slabs, dark and holding water, with the odd patch and crack.
 vec2 e=bay*.5-abs(u);float jw=.028;vec2 jf=vec2(fx,fz)*.7+.012;
 float joint=max(box(e.x,-1.,jw,jf.x)*sat(jw*2.2/jf.x),box(e.y,-1.,jw,jf.y)*sat(jw*2.2/jf.y))*step(k,.5);
 c*=1.-.62*joint;
 float crack=(1.-smoothstep(.0,.03+fz*.4,abs(n2+.35*n1-.06)))*step(.80,slab2)*sat(1.3-fz*8.);c*=1.-.4*crack;
 // Rubber where the wheels touch, darkest at each end.
 if(runway){float ends=exp(-pow((z-210.)/170.,2.))+.8*exp(-pow((size.y-z-210.)/170.,2.));float lanes=exp(-pow((abs(x)-2.6)/1.7,2.))+.35*exp(-pow(x/5.,2.));c*=1.-.55*sat(ends*lanes*(.8+.5*n2));}
 // Water: it lies in the low slabs and thins to a sheen elsewhere.
 float low=n1*1.15+.42*n2+.26*(slab-.5)+.05-.10*(k>.5?.5:0.)+.05*n3;
 float pool=smoothstep(.20,.34,low)*mix(.34,1.,sat(1.25-fz*.18)),sheen=smoothstep(-.42,.22,low);
 float paint=0.;vec3 pc=vec3(.42,.43,.42);
 if(runway){
  float w=fx*1.1+.01,wz=fz*1.1+.02,ax=abs(x),e0=min(z,size.y-z);
  paint=max(paint,box(ax,size.x-1.7,size.x-.9,w)*step(6.,e0));
  if(e0>70.)paint=max(paint,box(ax,-1.,.42,w)*box(abs(mod(z,48.)-24.),-1.,14.,wz));
  float bar=fract((ax-1.6)/2.9)*2.9;paint=max(paint,box(bar,.45,2.25,w)*box(ax,1.6,1.6+2.9*5.,w)*box(e0,9.,36.,wz));
  paint=max(paint,box(e0,5.4,6.6,wz)*step(ax,size.x-.9));
  paint=max(paint,box(ax,4.6,8.8,w)*box(e0,255.,292.,wz));
  for(int i=0;i<2;i++){float t=140.+float(i)*250.;paint=max(paint,box(ax,5.,5.+1.8,w)*box(e0,t,t+19.,wz)+box(ax,7.6,9.4,w)*box(e0,t,t+19.,wz)*step(float(i),.5));}
  paint*=.62+.5*fbm(wp.xz*vec2(3.1,1.3),3)*detail+.12;paint*=1.-.35*sat(-n1);
 }
 c=mix(c,pc*vec3(.62,.64,.67),sat(paint)*.80);
 float occ=1.;
 {vec2 q=wp.xz-jet.xz;float cs=cos(jet.w),sn=sin(jet.w);q=vec2(q.x*cs+q.y*sn,-q.x*sn+q.y*cs);vec2 uvj=q/22.+.5;
  if(jet.y<30.&&min(min(uvj.x,uvj.y),min(1.-uvj.x,1.-uvj.y))>0.){vec3 s=texture2D(shade,uvj).rgb;occ=1.-mix(s.g*.95,s.b*.9,sat((jet.y-1.6)/5.))*exp(-max(0.,jet.y-1.6)/7.);}}
 c*=mix(vec3(1.),vec3(.62,.64,.68),sheen)*fill(vec3(0,1,0))*4.6*occ;
 // The mirror: ruffled a little in the pools, scattered on the damp concrete.
 vec3 N=vec3(0.,1.,0.);N.xz+=(vec2(noise(wp.xz*2.1+time*.35),noise(wp.xz*2.1+40.-time*.3))*.0035)*pool*detail+vec2(n2,n1)*.012*(1.-pool);N=normalize(N);
 vec3 R=reflect(V,N);R.y=max(R.y,.004);float cosine=max(.02,-dot(V,N)),F=.024+.976*pow(1.-cosine,5.);
 vec3 clear=skyAt(R,2.6),dull=.5*skyAt(normalize(R+vec3(0,.10,0)),5.)+.5*skyAt(normalize(R+vec3(0,.34,0)),6.4);
 float gloss=mix(.10,.42,sheen);gloss=mix(gloss,1.,pool);gloss*=mix(1.,.35,joint*(1.-pool));
 float lift=mix(1.,1.7,1.-cosine);
 c=c*(1.-F*gloss)+mix(dull,clear,pool)*min(1.,F*gloss*lift)*mix(.45,1.,occ);
 // Reheat on the wet: a broad warmth and a long streak under the pipes.
 if(power>.01)for(int i=0;i<2;i++){
  vec3 q=fires[i]-wp;float r2=dot(q,q);c+=power*vec3(1.,.40,.04)*c*9./(3.+r2);
  vec3 im=vec3(fires[i].x,-fires[i].y,fires[i].z)-cameraPosition;float len=length(im);im/=len;
  float side=dot(cross(vec3(0,1,0),normalize(vec3(im.x,0.,im.z))),V),rise=V.y-im.y;
  float s=exp(-pow(side/(.80/len*mix(1.6,1.,pool)),2.))*exp(-pow(rise/(rise<0.?.115:.15),2.));
  float hot=power*s*(.75+.45*n2);c*=mix(vec3(1.),vec3(1.1,.62,.40),sat(hot*1.6));c+=hot*vec3(1.,.33,.03)*(.32+.85*gloss);
 }
 gl_FragColor=grade(air(c,wp),1.);
}`,
  });
  const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false; mesh.renderOrder = 2.2; scene.add(mesh); return mesh;
}

// ---- lamps -----------------------------------------------------------------------------------------
const TONES = { white: [1, .86, .62], amber: [1, .55, .22], warm: [1, .66, .34], cool: [.85, .90, 1], green: [.22, 1, .55], red: [1, .14, .07], blue: [.18, .38, 1] };
export function buildLamps(scene, place, street) {
  const spots = [], [a, b, c, d] = place.runway;
  const add = (x, y, z, tone, size, wet = 0) => spots.push([x, y, z, ...TONES[tone], size, wet]);
  const along = (p, q, t) => [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t];
  for (let i = 0; i <= 28; i++) { const t = i / 28, p = along(d, a, t), q = along(c, b, t), tone = i > 22 ? 'amber' : 'white'; add(p[0] - 1.2, .32, p[1], tone, 1, 1); add(q[0] + 1.2, .32, q[1], tone, 1, 1); }
  for (let i = 0; i <= 10; i++) { const p = along(d, c, i / 10), q = along(a, b, i / 10); add(p[0], .25, p[1] + 2, 'green', .8, 1); add(q[0], .25, q[1] - 2, 'red', .8, 1); }
  for (let k = 1; k <= 6; k++) for (let i = -2; i <= 2; i++) add(10.5 + i * 3, -.2, -389 + 60 * k, 'white', .8);
  for (let i = 0; i < 4; i++) add(-22 - i * 6, .8, -690, i < 2 ? 'white' : 'red', 1.1, 1);
  for (const [outer] of place.pave) { let run = 0; for (let i = 1; i < outer.length; i++) { const p = outer[i - 1], q = outer[i], l = Math.hypot(q[0] - p[0], q[1] - p[1]); for (; run < l; run += 61) { const s = along(p, q, run / l); if (s[0] > 42) add(s[0], .3, s[1], 'blue', .5, 1); } run -= l; } }
  for (const [x, y, z, k] of street) add(x, y, z, k === 2 ? 'cool' : 'warm', .85);
  const quad = new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3);
  const make = (list, mirrored) => {
    const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', quad); g.setIndex([0, 1, 2, 0, 2, 3]);
    const at = new Float32Array(list.length * 4), tone = new Float32Array(list.length * 3);
    list.forEach((s, i) => { at.set([s[0], s[1], s[2], s[6]], i * 4); tone.set(s.slice(3, 6), i * 3); });
    g.setAttribute('at', new THREE.InstancedBufferAttribute(at, 4)); g.setAttribute('tone', new THREE.InstancedBufferAttribute(tone, 3)); g.instanceCount = list.length;
    const m = material({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: `attribute vec4 at;attribute vec3 tone;varying vec2 q;varying vec3 c;uniform float pixel,veil;
void main(){vec3 o=at.xyz;float d=distance(o,cameraPosition),lost=exp(-d/9000.-d*veil);
 vec4 p=viewMatrix*vec4(o,1.);float px=d*pixel,r=max(.17*at.w,px*1.9);float power=min(1.,pow(.75*at.w/(px*2.1),.8));
 ${mirrored ? `vec3 e=cameraPosition;float t=o.y/(o.y+e.y);vec3 hit=mix(o,e,t);
 vec4 base=projectionMatrix*viewMatrix*vec4(hit+vec3(0.,.05,0.),1.);p=viewMatrix*vec4(o.x,-o.y,o.z,1.);
 float graze=1.-abs(normalize(o-e).y);p.xy+=position.xy*vec2(r*.62,r*(1.+5.5*graze))-vec2(0.,r*2.2*graze);c=tone*power*lost*(.10+.42*pow(graze,6.));
 q=position.xy;vec4 s=projectionMatrix*p;s.z=(base.z/base.w-.00002)*s.w;gl_Position=s;}`
    : 'p.xy+=position.xy*r*2.6;c=tone*power*lost;q=position.xy*2.6;vec4 s=projectionMatrix*p;s.z-=.0004*s.w;gl_Position=s;}'}`,
      fragmentShader: `varying vec2 q;varying vec3 c;void main(){float r=length(q);${mirrored ? 'float a=exp(-q.x*q.x*4.)*smoothstep(1.,.0,abs(q.y));vec3 o=c*a;' : 'vec3 o=c*exp(-r*r*2.2)*1.3+vec3(1.,.95,.85)*max(max(c.r,c.g),c.b)*exp(-r*r*9.)*.9+c*.10*max(0.,1.-r/2.6);'}gl_FragColor=vec4(o,1.);}`,
    });
    const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false; mesh.renderOrder = mirrored ? 4 : 10; scene.add(mesh); return mesh;
  };
  return [make(spots, false), make(spots.filter((s) => s[7]), true)];
}

// ---- cloud banks -----------------------------------------------------------------------------------
export class Banks {
  constructor(scene, a, b, puffs) {
    this.puffs = puffs; const n = puffs.length; this.at = new Float32Array(n * 4); this.look = new Float32Array(n * 4); this.order = puffs.map((_, i) => i); this.depth = new Float32Array(n);
    const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
    this.a = new THREE.InstancedBufferAttribute(this.at, 4); this.b = new THREE.InstancedBufferAttribute(this.look, 4); this.a.setUsage(THREE.DynamicDrawUsage); this.b.setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('at', this.a); g.setAttribute('look', this.b); this.geometry = g;
    const m = material({
      transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      uniforms: { mapA: { value: a }, mapB: { value: b } },
      vertexShader: `attribute vec4 at,look;varying vec2 q;varying vec3 wp,right,up,toward;varying float fade,spin;
void main(){
 vec3 e=cameraPosition-at.xyz;float d=length(e);toward=e/d;
 right=vec3(viewMatrix[0][0],viewMatrix[1][0],viewMatrix[2][0]);up=vec3(viewMatrix[0][1],viewMatrix[1][1],viewMatrix[2][1]);
 right=normalize(mix(right,normalize(cross(vec3(0.,1.,0.),toward)+1e-4),.92*(1.-abs(toward.y))));up=normalize(cross(toward,right));
 float c=cos(look.y),s=sin(look.y);vec2 k=position.xy*vec2(look.w,1.);vec2 t=mat2(c,s,-s,c)*k;
 wp=at.xyz+(right*t.x+up*t.y)*at.w;spin=look.y;
 fade=look.z*smoothstep(.10,.62,d/at.w);
 float cell=look.x;q=(vec2(mod(cell,4.),floor(cell/4.))+vec2(position.x*.5+.5,.5-position.y*.5))/4.;
 gl_Position=projectionMatrix*viewMatrix*vec4(wp,1.);}`,
      fragmentShader: `varying vec2 q;varying vec3 wp,right,up,toward;varying float fade,spin;uniform sampler2D mapA,mapB;
void main(){
 vec4 a=texture2D(mapA,q),b=texture2D(mapB,q);float cover=a.a*fade;if(cover<.004)discard;
 cover*=smoothstep(SEA-10.,SEA+160.,wp.y)*.5+.5;
 // From above no sky shines through: the top is lit from the front, and the thin parts stack up.
 float over=smoothstep(.10,.55,toward.y);cover=1.-pow(1.-cover,1.+1.6*over);
 float c=cos(spin),s=sin(spin);vec3 rx=right*c+up*s,ry=up*c-right*s;
 vec3 o=a.r*fill(-rx)+a.g*fill(rx)+a.b*fill(ry)*1.7+b.r*fill(-ry)+b.g*skyAt(normalize(-toward+vec3(0,.12,0)),6.6)*1.1*(1.-.92*over)+(b.b*(1.+1.5*over)+.35*over)*fill(toward);
 o*=.185;o*=mix(1.10,.78,cover);
 gl_FragColor=grade(air(o,wp),1.)*cover;gl_FragColor.a=cover;
}`,
    });
    this.mesh = new THREE.Mesh(g, m); this.mesh.frustumCulled = false; this.mesh.renderOrder = 13; scene.add(this.mesh);
  }

  // Far to near, and how thick the cloud is round the eye.
  update(eye, forward) {
    const { puffs, depth, order } = this; let thick = 0;
    for (let i = 0; i < puffs.length; i++) { const p = puffs[i], x = p[0] - eye.x, y = p[1] - eye.y, z = p[2] - eye.z, d = Math.hypot(x, y * 1.4, z); depth[i] = x * forward.x + y * forward.y + z * forward.z; if (d < p[3] * .62) thick += p[6] * (1 - d / (p[3] * .62)) * (p[4] < 8 ? 1 : .45); }
    order.sort((i, j) => depth[j] - depth[i]);
    let n = 0;
    for (const i of order) { const p = puffs[i]; if (depth[i] < -p[3] * .3) break; this.at.set([p[0], p[1], p[2], p[3]], n * 4); this.look.set([p[4], p[5], p[6], p[7]], n * 4); n++; }
    this.geometry.instanceCount = n; this.a.needsUpdate = this.b.needsUpdate = true;
    return Math.min(.02, thick * .0022);
  }
}

// Banks are laid by hand where a picture needs one and scattered elsewhere, clear of the approach.
export function layBanks() {
  const r = seeded(9), puffs = [];
  const bank = (x, y, z, lx, ly, lz, n, size, scud = .3, thick = 1) => {
    for (let i = 0; i < n; i++) {
      const u = r() * 2 - 1, v = r() * 2 - 1, w = r() * 2 - 1, k = Math.sqrt(Math.max(.05, 1 - u * u * .7 - w * w * .5)), row = r() < scud ? 2 + Math.floor(r() * 2) : Math.floor(r() * 2);
      puffs.push([x + u * lx, y + v * ly * k, z + w * lz, size * (.6 + .75 * r()) * (.7 + .4 * k), row * 4 + Math.floor(r() * 4), (r() - .5) * .7, thick * (row > 1 ? .66 : .95) * (.65 + .35 * r()), 1.25 + .5 * r()]);
    }
  };
  // The break the climb comes out of: a tall wall to the left, a shelf over it, rags below and to the right.
  bank(-960, 980, 8350, 330, 260, 760, 30, 290, .1); bank(-600, 760, 9000, 190, 170, 260, 22, 165, .3, .95); bank(-2100, 1150, 6400, 700, 150, 700, 18, 380, .2);
  bank(-190, 690, 9200, 80, 60, 110, 14, 75, .8, .8); bank(330, 715, 9150, 110, 26, 140, 16, 75, .85, .8); bank(1500, 470, 7600, 420, 30, 300, 12, 150, .75, .8);
  bank(1150, 1330, 7300, 420, 60, 380, 13, 210, .3, .95); bank(-100, 1420, 7000, 600, 50, 400, 12, 220, .4, .85);
  // Another over the bay, on the way in.
  bank(-1650, 960, 3950, 420, 180, 700, 22, 290, .2); bank(1900, 900, 2300, 600, 90, 500, 14, 280, .5, .85);
  // Elsewhere, scattered low banks and rags under the deck.
  for (let k = 0; k < 34; k++) {
    const a = r() * 6.283, d = 2600 + 9000 * Math.sqrt(r()), x = 600 + Math.cos(a) * d, z = -2600 + Math.sin(a) * d;
    if (Math.abs(x - 11) < 1300 + Math.max(0, z) * .35 && z > -2600) continue;
    const y = 640 + r() * 560, big = .6 + r();
    bank(x, y, z, 820 * big, 40 + 34 * big, 640 * big, Math.round(9 + 9 * big), 170 + 120 * big, .7, .8);
  }
  return puffs;
}

export function buildAirfield(scene, kit, place) {
  const cache = {}, pick = (m) => cache[m] ||= surface({ colour: kit.materials[m].c.map((v, i) => v * (m === 'landmark_white' ? [1.7, 1.55, 1.42][i] : .8)), metal: kit.materials[m].m * .4, rough: kit.materials[m].r, lamp: m === 'landmark_window' ? 1 : 0, facade: m === 'airport_render' ? 1 : 0 });
  for (const [name, x, z, turn] of [['tower', 370, -1175, 0], ['fire_station', 153, -1050, 180], ['fuel_tank', 395, -850, 0], ['fuel_tank', 410, -850, 0], ['windsock', -30, -520, 0], ['jersey_airport', 0, 0, 0], ['landmark_3', 0, 0, 0]]) {
    if (!kit.parts[name]) continue;
    const g = assemble({ ...kit, parts: { [name]: kit.parts[name].filter((p) => p.material !== 'landmark_rock') } }, name, pick);
    g.position.set(x, 0, z); g.rotation.y = -turn * Math.PI / 180; g.updateMatrixWorld(true); g.traverse((o) => { o.matrixAutoUpdate = false; }); scene.add(g);
  }
}
export { SEA };
