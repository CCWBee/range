// Everything that stands on the ground or flies: models from the kit, the aircraft, houses built from their
// footprints, plants, pavement and lamps.
import * as THREE from '../../vendor/three.module.js';
import { material, SEA } from './glsl.js';

const V3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const clamp = THREE.MathUtils.clamp;

// ---- kit -------------------------------------------------------------------------------------------
const SURFACE_VERTEX = `
attribute vec3 color;varying vec3 wp,wn,shade,lp,ln;varying vec2 uvp;
void main(){vec4 w=modelMatrix*vec4(position,1.);wp=w.xyz;wn=mat3(modelMatrix)*normal;lp=position;ln=normal;shade=color;uvp=uv;gl_Position=projectionMatrix*viewMatrix*w;}`;
const SURFACE_FRAGMENT = `
varying vec3 wp,wn,shade,lp,ln;varying vec2 uvp;
uniform vec3 base,seat;uniform float metal,rough,painted,tinted,power,throat,opacity,lamp,facade;uniform sampler2D map;
void main(){
 vec3 N=normalize(wn),V=normalize(wp-cameraPosition);if(dot(N,V)>0.)N=-N;
 vec3 c=base,jp=lp+seat;float ao=shade.r,ro=rough;
 if(tinted>.5){c*=lin(shade);ao=1.;c*=1.+.16*fbm(vec2(wp.x+wp.z,wp.y)*.9,3)*sat(1.6-distance(wp,cameraPosition)*pixel*3.)-.14*sat(1.-abs(N.y))*sat(.5+fbm(vec2((wp.x-wp.z)*1.6,wp.y*.13),3));}
 if(painted>.5){
  // Two plans of the aircraft, one from above and one from the side, laid on by which way the skin faces.
  vec3 n=normalize(ln);float v=(jp.z+8.8)/16.4;vec4 a=texture2D(map,vec2((jp.x+5.7)/22.8,v)),b=texture2D(map,vec2(.5+(jp.y+1.7)/11.4,v)),t=mix(b,a,smoothstep(.48,.62,abs(n.y)));
  c*=lin(t.rgb);ro=mix(rough,t.a,.8);
 }
 vec3 light=fill(N)*mix(.30,1.,ao);
 vec3 R=reflect(V,N);float F=mix(mix(.045,.085,painted),.55,metal);F+=(1.-F)*pow(1.-sat(-dot(V,N)),5.)*(1.-.75*ro);
 float lod=mix(1.5,7.6,sat(ro*1.25));
 vec3 s=mix(vec3(.028,.032,.036),skyAt(normalize(vec3(R.x,max(R.y,.01),R.z)),lod),smoothstep(-.25,.18,R.y));
 vec3 o=c*light*(1.-metal*.75)+s*F*mix(vec3(1),c*2.2,metal)*mix(.25,1.,ao*ao);
 if(throat>.5){
  // Hottest at the flame holder, falling off along the walls to the lip.
  float deep=smoothstep(.62,-.42,lp.z),lip=length(lp.xy)/.44;
  o=o*.30+power*mix(vec3(1.1,.24,.035),vec3(2.7,1.25,.42),deep*deep)*(.20+1.45*deep*deep)*(.80+.20*noise(vec2(atan(lp.y,lp.x)*5.,time*7.)));
  if(abs(ln.z)>.5&&lp.z<-.5)o+=power*vec3(4.2,2.7,1.35)*exp(-lip*lip*.8);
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

export function surface({ fog = null, colour = [0.5, 0.5, 0.5], metal = 0, rough = .7, map = null, throat = 0, tinted = 0, seat = [0, 0, 0], opacity = 1, lamp = 0, facade = 0 }) {
  return material({
    side: THREE.FrontSide,
    vertexShader: SURFACE_VERTEX, fragmentShader: SURFACE_FRAGMENT, transparent: opacity < 1, depthWrite: opacity === 1,
    uniforms: {
      ...(fog ? { veil: fog } : {}), base: { value: V3(...colour) }, metal: { value: metal }, rough: { value: rough }, map: { value: map }, painted: { value: map ? 1 : 0 }, tinted: { value: tinted }, seat: { value: V3(...seat) },
      throat: { value: throat }, power: { value: 0 }, opacity: { value: opacity }, lamp: { value: lamp }, facade: { value: facade },
    },
  });
}

export async function loadKit(base, name = 'kit') {
  const [manifest, buffer] = await Promise.all([fetch(`${base}${name}.json`).then((r) => r.json()), fetch(`${base}${name}.bin`).then((r) => r.arrayBuffer())]);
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
  constructor(scene, kit, made, paint) {
    this.root = new THREE.Group(); scene.add(this.root); this.hinges = {}; this.pipes = []; this.fog = { value: 0 };
    const cache = {}, fog = this.fog;
    const pick = (m, name) => {
      const pivot = kit.pivots[name], key = m === 'skin' ? name : m; if (cache[key]) return cache[key];
      if (m === 'skin') return cache[key] = surface({ fog, colour: [1.12, 1.12, 1.12], rough: .52, map: paint, seat: pivot?.point });
      if (m === 'pipe') return cache[key] = surface({ fog, colour: [.13, .122, .115], metal: .55, rough: .42 });
      if (m === 'throat') { const s = cache[key] = surface({ fog, colour: [.03, .027, .025], metal: .2, rough: .8, throat: 1 }); this.pipes.push(s); return s; }
      if (m === 'black') return cache[key] = surface({ fog, colour: [.008, .009, .01], rough: .9 });
      if (m === 'canopy') return cache[key] = surface({ fog, colour: [.018, .022, .026], rough: .06, opacity: .92 });
      const d = kit.materials[m]; return cache[key] = surface({ fog, colour: d.c, metal: d.m * .6, rough: d.r });
    };
    const wheels = ['jet_gear_nose', 'jet_gear_main_l', 'jet_gear_main_r'], from = (name) => made.parts[name] ? made : kit;
    for (const name of new Set([...Object.keys(kit.parts), ...Object.keys(made.parts)])) {
      if (!name.startsWith('jet_')) continue;
      const seat = name.replace(/throat|holder/, 'nozzle'), part = assemble(from(name), name, pick), pivot = kit.pivots[seat];
      if (pivot) {
        const hinge = new THREE.Group(); hinge.position.set(...pivot.point); hinge.add(part); this.root.add(hinge);
        this.hinges[name] = { hinge, part, axis: V3(...pivot.axis).normalize(), range: pivot.range, leg: wheels.indexOf(name) };
      } else this.root.add(part);
    }
    for (const [x, y, z] of [[-2.4, -1.036, .75], [2.4, -1.036, .75], [-3.55, -.981, 1.85], [3.55, -.981, 1.85]]) { const b = assemble(kit, 'bomb', pick); b.position.set(x, y, z); this.root.add(b); (this.stores ||= []).push(b); }
    for (const s of [-1, 1]) { const a = assemble(kit, 'asraam', pick); a.position.set(s * 4.65, -.857, 2.8); this.root.add(a); }
    this.loose = assemble(kit, 'bomb', (m, name) => { const d = kit.materials[m]; return cache['bomb ' + m] ||= surface({ fog, colour: [.32, .26, .12].map((a, i) => a + d.c[i] * .9 + (d.c[0] + d.c[1] + d.c[2]) * .12), rough: .5 }); }); this.loose.visible = false; scene.add(this.loose);
    // Drawn over the cloud, which has already been laid on everything behind.
    for (const o of [this.root, this.loose]) o.traverse((q) => { if (q.isMesh) q.renderOrder = 20; });
    // Reheat: a cone of light marched in its own space.
    const cone = new THREE.CylinderGeometry(.62, .40, 1, 20, 1, false); cone.rotateX(Math.PI / 2); cone.translate(0, 0, .5);
    this.plumes = [-.576, .576].map((x) => {
      const m = new THREE.Mesh(cone, material({
        transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.FrontSide,
        uniforms: { eye: { value: V3() }, power: { value: 0 } },
        vertexShader: 'varying vec3 lp;void main(){lp=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: PLUME,
      }));
      m.position.set(x, -.023, 6.12); m.renderOrder = 22; this.root.add(m);
      m.onBeforeRender = (r, s, camera) => { m.material.uniforms.eye.value.copy(camera.position); m.worldToLocal(m.material.uniforms.eye.value); m.material.uniformsNeedUpdate = true; };
      return m;
    });
  }

  hinge(name, angle) { const h = this.hinges[name]; if (h) h.hinge.quaternion.setFromAxisAngle(h.axis, angle); }

  update(flight, dt) {
    this.root.position.copy(flight.position); this.root.quaternion.copy(flight.attitude);
    const s = flight.surfaces, gear = flight.gearPosition;
    this.hinge('jet_canard_l', s.canardL); this.hinge('jet_canard_r', s.canardR); this.hinge('jet_elevon_l', s.elevonL); this.hinge('jet_elevon_r', s.elevonR);
    this.hinge('jet_rudder', s.rudder);
    for (const [name, h] of Object.entries(this.hinges)) {
      if (/gear|door/.test(name)) { const f = clamp(name.includes('door') ? gear * 1.15 : gear, 0, 1); this.hinge(name, h.range[0] + (h.range[1] - h.range[0]) * f); }
      if (h.leg >= 0) h.hinge.visible = gear > .02;
      if (h.leg >= 0) h.part.position.y = clamp(flight.legs[h.leg].compression * .35, 0, .28);
      if (/nozzle|throat|holder/.test(name)) h.part.scale.set(1 - .18 * (1 - s.nozzle), 1 - .18 * (1 - s.nozzle), 1);
    }
    const power = flight.crashed ? 0 : flight.reheat, warm = Math.max(power, clamp(flight.spool - .5, 0, 1) * .22);
    for (const n of this.pipes) n.uniforms.power.value = warm;
    for (const m of this.plumes) { m.visible = power > .02; m.material.uniforms.power.value = power; m.scale.set(1, 1, 8.5 * (.7 + .3 * power)); }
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
// Open ground: the airfield's north side is grazed and windswept, with trees only here and there.
const cleared = (x, z, kind, dice) => (x > -420 && x < 40 && z > -2150 && z < -150 && kind < 4 && dice % 100 < 72) || (x > -150 && x < -60 && z > -1650 && z < -1360) || Math.min(Math.hypot(x - 178, z - 74), Math.hypot(x + 272, z - 102), Math.hypot(x + 820, z - 150)) < 46;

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
 vec3 c=lin(t.rgb);float g=dot(c,vec3(.25,.6,.15));
 // Wind-bitten olive and brown; one in thirty has turned.
 c=mix(vec3(g),c,mix(.50,.95,step(.968,tint)))*mix(vec3(.50,.55,.50),vec3(.74,.70,.62),fract(tint*7.3))*(.75+.5*fract(tint*13.));
 gl_FragColor=grade(air(c,wp),sat(a));}`,
  });
  for (const [i, j, first, count, lo, hi] of index) {
    const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', corner); g.setIndex([0, 1, 2, 0, 2, 3]);
    // Stored as x, z, y, code; read as x, y, z, code.
    const s = new Uint16Array(data, first * 8, count * 4), t = new Uint16Array(count * 4), X = -7000 + i * 1250, Z = -14000 + j * 1250; let kept = 0;
    for (let k = 0; k < count; k++) {
      const px = X + s[k * 4] / 65535 * 1250, pz = Z + s[k * 4 + 1] / 65535 * 1250; if (cleared(px, pz, s[k * 4 + 3] >> 12, s[k * 4])) continue;
      t[kept * 4] = s[k * 4]; t[kept * 4 + 1] = s[k * 4 + 2]; t[kept * 4 + 2] = s[k * 4 + 1]; t[kept * 4 + 3] = s[k * 4 + 3]; kept++;
    }
    g.setAttribute('spot', new THREE.InstancedBufferAttribute(t, 4, true)); g.instanceCount = Math.floor(kept * share);
    const x = -7000 + i * 1250, z = -14000 + j * 1250; g.boundingSphere = new THREE.Sphere(V3(x + 625, (lo + hi) / 2, z + 625), 900);
    const mesh = new THREE.Mesh(g, m({ value: new THREE.Vector2(x, z) })); mesh.matrixAutoUpdate = false; mesh.renderOrder = 2.5; group.add(mesh); cells.push({ mesh, x: x + 625, z: z + 625, count: g.instanceCount });
  }
  scene.add(group);
  return { group, update(eye) { for (const c of cells) { const d = Math.max(0, Math.hypot(c.x - eye.x, c.z - eye.z, eye.y + 40) - 884); c.mesh.visible = d < reach[0]; c.mesh.geometry.instanceCount = Math.floor(c.count * (d < 1500 ? 1 : clamp(1.35 - d / reach[0], .35, 1))); } } };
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
  add(2224.4, -72.2 + 20.6, 2592.4, 'white', 5.5);
  for (const [x, y, z, k] of street) add(x, y, z, k === 2 ? 'cool' : 'warm', .85);
  const quad = new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3);
  const make = (list, mirrored) => {
    const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', quad); g.setIndex([0, 1, 2, 0, 2, 3]);
    const at = new Float32Array(list.length * 4), tone = new Float32Array(list.length * 3);
    list.forEach((s, i) => { at.set([s[0], s[1], s[2], s[6]], i * 4); tone.set(s.slice(3, 6), i * 3); });
    g.setAttribute('at', new THREE.InstancedBufferAttribute(at, 4)); g.setAttribute('tone', new THREE.InstancedBufferAttribute(tone, 3)); g.instanceCount = list.length;
    const m = material({
      transparent: false, depthWrite: false, blending: THREE.AdditiveBlending,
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

export function buildAirfield(scene, kit, made, groundAt, { rows = [] } = {}) {
  const cache = {}, pick = (m) => cache[m] ||= m === 'tint' ? surface({ colour: [1, 1, 1], rough: .72, tinted: 1 }) : m === 'ribbed' ? surface({ colour: [1, 1, 1], metal: .25, rough: .5, tinted: 1 }) : m === 'cloth' ? surface({ colour: [1, 1, 1], rough: .95, tinted: 1 })
    : m === 'lantern' ? surface({ colour: [.95, .80, .52], rough: .1, opacity: .85, lamp: .9 }) : surface({ colour: kit.materials[m].c.map((v) => v * .8), metal: kit.materials[m].m * .4, rough: kit.materials[m].r, facade: m === 'airport_render' ? 1 : 0 });
  const put = (from, name, x, y, z, turn = 0) => { const g = assemble(from, name, pick); g.position.set(x, y, z); g.rotation.y = -turn * Math.PI / 180; g.updateMatrixWorld(true); g.traverse((o) => { o.matrixAutoUpdate = false; }); scene.add(g); };
  for (const [name, x, z, turn] of [['tower', 370, -1175, 0], ['fire_station', 153, -1050, 180], ['fuel_tank', 395, -850, 0], ['fuel_tank', 410, -850, 0], ['jersey_airport', 0, 0, 0]]) put(kit, name, x, 0, z, turn);
  for (const name of ['light', 'light_glass']) put(made, name, 2224.4, -72.2, 2592.4, 35);
  put(made, 'sock', -30, 0, -520, 60); put(made, 'yard', 0, 0, 0);
  for (const [x, z, turn] of [[-108, -1415, 84], [-110, -1500, 84], [-112, -1585, 84]]) put(made, 'shelter', x, groundAt(x, z) - .4, z, turn);
  for (const [x, z] of [[178, 74], [-272, 102], [-820, 150]]) put(made, 'target', x, groundAt(x, z), z, 6);
}

// ---- granite ---------------------------------------------------------------------------------------
// Broken rock along the reef and the foot of the cliffs: eight blocks, turned, sized and sunk each its own way. Near
// ones are drawn in full and the rest from a lighter cut of the same block.
export function buildRocks(scene, made, data, { reach = 2600, close = 380 } = {}) {
  const f = new Float32Array(data), n = f.length / 6, m = material({
    vertexShader: `attribute vec3 color;attribute vec4 spot;attribute float turn;varying vec3 wp,wn,q;varying float ao,seed;
void main(){float c=cos(turn),s=sin(turn);vec3 p=position,k=normal;p.xz=mat2(c,s,-s,c)*p.xz;k.xz=mat2(c,s,-s,c)*k.xz;seed=fract(turn*3.7);float tall=.75+.55*seed;p.y*=tall;k=normalize(vec3(k.x,k.y/tall,k.z));wp=spot.xyz+p*spot.w;wn=k;q=position*spot.w+seed*70.;ao=color.r;gl_Position=projectionMatrix*viewMatrix*vec4(wp,1.);}`,
    fragmentShader: `varying vec3 wp,wn,q;varying float ao,seed;
void main(){
 vec3 N=normalize(wn),V=wp-cameraPosition;float d=length(V);V/=d;float foot=d*pixel;vec3 w=abs(N);w=w*w*w;w/=w.x+w.y+w.z;
 // Seen square on from whichever side a face looks, so nothing is drawn out down a wall.
 vec2 u=w.x>w.y&&w.x>w.z?q.zy:w.y>w.z?q.xz:q.xy;
 float big=fbmOver(u*.55+seed*9.,4,foot*.55),grain=fbmOver(u*4.3,4,foot*4.3),joint=1.-smoothstep(.015,.05+foot*1.5,abs(noise(u*vec2(.42,.9)+3.)+.25*big))*1.;
 float high=wp.y-SEA,tide=high+.9*big;
 vec3 c=mix(vec3(.150,.132,.124),vec3(.215,.188,.172),sat(.5+big))*(1.+.42*grain)*(1.-.50*joint*sat(1.5-foot*4.));
 c=mix(c,vec3(.175,.160,.098),smoothstep(.10,.45,big+.3*grain)*smoothstep(5.,9.,tide)*sat(N.y)*.55);
 float wet=smoothstep(4.6,1.6,tide);c*=mix(1.,.30,wet);c=mix(c,vec3(.022,.026,.018),smoothstep(2.0,.7,tide)*.7);
 vec3 n=normalize(N+(vec3(grain,big,-grain)*.28)*sat(1.4-foot*3.));
 vec3 o=c*fill(n)*mix(.16,1.,ao*ao)*2.1;
 vec3 R=reflect(V,n);float F=.03+.6*pow(1.-sat(-dot(V,n)),4.);o+=skyAt(normalize(vec3(R.x,abs(R.y)+.05,R.z)),mix(6.4,4.4,wet))*F*mix(.18,.85,wet)*ao;
 gl_FragColor=grade(air(o,wp),1.);}`,
  }), sets = [];
  for (let k = 0; k < 8; k++) for (const tag of ['a', 'b']) {
    const from = made.parts[`rock${k}${tag}`][0].geometry, g = new THREE.InstancedBufferGeometry(); g.setIndex(from.index); for (const a of ['position', 'normal', 'color']) g.setAttribute(a, from.attributes[a]);
    const spot = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4), turn = new THREE.InstancedBufferAttribute(new Float32Array(n), 1); spot.setUsage(THREE.DynamicDrawUsage); turn.setUsage(THREE.DynamicDrawUsage); g.setAttribute('spot', spot); g.setAttribute('turn', turn); g.instanceCount = 0;
    const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false; mesh.renderOrder = 1.5; scene.add(mesh); sets.push({ g, mesh, spot, turn, n: 0 });
  }
  const was = V3(1e9), look = V3();
  return { update(eye, forward) {
    if (was.distanceToSquared(eye) < 400 && look.dot(forward) > .985) return; was.copy(eye); look.copy(forward); for (const s of sets) s.n = 0;
    for (let i = 0; i < n; i++) {
      const o = i * 6, x = f[o] - eye.x, y = f[o + 1] - eye.y, z = f[o + 2] - eye.z, size = f[o + 3], d = Math.hypot(x, y, z); if (d > reach * Math.min(1, size / 6) || (x * forward.x + y * forward.y + z * forward.z) < d * .30 - 40) continue;
      const s = sets[f[o + 5] * 2 + (d < close * Math.min(1.2, size / 6) ? 0 : 1)]; s.spot.array.set([f[o], f[o + 1], f[o + 2], size], s.n * 4); s.turn.array[s.n++] = f[o + 4];
    }
    for (const s of sets) { s.g.instanceCount = s.n; s.mesh.visible = s.n > 0; for (const [a, k] of [[s.spot, 4], [s.turn, 1]]) { a.clearUpdateRanges(); a.addUpdateRange(0, s.n * k); a.needsUpdate = true; } }
  } };
}

// Field walls: dry granite, waist high, following the ground.
export function buildWalls(scene, data) {
  const s = new Int16Array(data), cells = new Map();
  for (let i = 0; i < s.length;) {
    const n = s[i++], key = `${Math.floor(s[i] / 6000)},${Math.floor(s[i + 1] / 6000)}`; if (!cells.has(key)) cells.set(key, { p: [], x: [], u: [] }); const c = cells.get(key); let run = 0;
    for (let k = 0; k < n; k++) {
      const q = i + k * 3, x = s[q] / 4, z = s[q + 1] / 4, y = s[q + 2] / 128, a = i + Math.max(0, k - 1) * 3, b = i + Math.min(n - 1, k + 1) * 3, dx = s[b] - s[a], dz = s[b + 1] - s[a + 1], l = Math.hypot(dx, dz) || 1, nx = -dz / l, nz = dx / l, h = 1.15 + .22 * Math.sin(x * .7 + z * .4), o = c.p.length / 3;
      if (k) run += Math.hypot(x - s[q - 3] / 4, z - s[q - 2] / 4);
      c.p.push(x + nx * .38, y - .8, z + nz * .38, x + nx * .24, y + h, z + nz * .24, x - nx * .24, y + h, z - nz * .24, x - nx * .38, y - .8, z - nz * .38); c.u.push(run, -.8, run, h, run, h + .4, run, -.8);
      if (k) { const w = o - 4; for (let e = 0; e < 3; e++) c.x.push(w + e, w + e + 1, o + e, w + e + 1, o + e + 1, o + e); }
    }
    i += n * 3;
  }
  const m = material({ side: THREE.DoubleSide, vertexShader: 'attribute vec2 along;varying vec3 wp;varying vec2 u;void main(){wp=position;u=along;gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);}',
    fragmentShader: `varying vec3 wp;varying vec2 u;void main(){vec3 N=normalize(cross(dFdx(wp),dFdy(wp))),V=wp-cameraPosition;float foot=length(V)*pixel;if(dot(N,V)>0.)N=-N;
 vec2 g=u*vec2(1.7,3.1);g.x+=.5*floor(g.y);vec2 id=floor(g),e=abs(fract(g)-.5);float near=sat(1.5-foot*5.),gap=smoothstep(.36,.48,max(e.x,e.y))*near;
 vec3 c=mix(vec3(.105,.095,.088),vec3(.175,.158,.142),mix(.5,hash(id+4.),near)+.4*fbmOver(wp.xz*.5,3,foot*.5));c=mix(c,vec3(.075,.080,.045),smoothstep(.05,.5,noise(wp.xz*.31))*.6);
 gl_FragColor=grade(air(c*(1.-.6*gap)*fill(N)*2.1*mix(.45,1.,sat(u.y+.3)),wp),1.);}` }), group = new THREE.Group();
  for (const c of cells.values()) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(c.p, 3)); g.setAttribute('along', new THREE.Float32BufferAttribute(c.u, 2)); g.setIndex(c.x); g.computeBoundingSphere(); const mesh = new THREE.Mesh(g, m); mesh.matrixAutoUpdate = false; mesh.renderOrder = 1.6; group.add(mesh); }
  scene.add(group); return group;
}
export { SEA };
