// Everything that stands on the ground or flies: models from the kit, the aircraft, plants, rocks and walls.
import * as THREE from '../../vendor/three.module.js';
import { material, GLOWING, SEA } from './glsl.js';
import { COVER, inCloud } from './clouds.js';
import { MOUNTS } from './mounts.js';

const V3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const clamp = THREE.MathUtils.clamp;

// ---- kit -------------------------------------------------------------------------------------------
const SURFACE_VERTEX = `
attribute vec3 color;varying vec3 wp,wn,shade,lp,ln;varying vec2 uvp;
void main(){vec4 w=modelMatrix*vec4(position,1.);wp=w.xyz;wn=mat3(modelMatrix)*normal;lp=position;ln=normal;shade=color;uvp=uv;gl_Position=projectionMatrix*viewMatrix*w;}`;
const SURFACE_FRAGMENT = `
varying vec3 wp,wn,shade,lp,ln;varying vec2 uvp;
uniform vec3 base,seat;uniform float metal,rough,painted,tinted,power,throat,opacity,lamp,facade,ringed;uniform sampler2D map;
void main(){
 vec3 N=normalize(wn),V=normalize(wp-cameraPosition),G=N;if(!gl_FrontFacing)N=G=-N;
 vec3 c=base,jp=lp+seat;float ao=shade.r,ro=rough;
 if(tinted>.5){c*=lin(shade);ao=1.;c*=1.+.16*fbm(vec2(wp.x+wp.z,wp.y)*.9,3)*sat(1.6-distance(wp,cameraPosition)*pixel*3.)-.14*sat(1.-abs(N.y))*sat(.5+fbm(vec2((wp.x-wp.z)*1.6,wp.y*.13),3));}
 if(painted>.5){
  // Two plans of the aircraft, one from above and one from the side, laid on by which way the skin faces.
  vec3 n=normalize(ln);float v=(jp.z+8.8)/16.4;vec4 a=texture2D(map,vec2((jp.x+5.7)/22.8,v)),b=texture2D(map,vec2(.5+(jp.y+1.7)/11.4,v)),t=mix(b,a,smoothstep(.48,.62,abs(n.y)));
  c*=lin(t.rgb);ro=mix(rough,t.a,.8);
 }
 float bare=metal;
 // Bare metal in rings, some worn bright and some burnt, across the length of a pipe.
 if(ringed>.5){float at=lp.z*4.1+.35*sin(lp.z*5.),k=smoothstep(.27,.44,abs(fract(at)-.5));c*=mix(.70+.45*hash(vec2(floor(at),3.)),1.45,k);ro=mix(ro,.27,k);}
#ifdef SKIN
 // The paint's own grain, its scuffs and where it has gone.
 {Surface m=matRound(MAT_METAL,lp,normalize(ln));if(laid>.5){m=matOver(m,MAT_METAL,c,ro*.8);c=mix(c,m.base,.25);ro=mix(ro*.62,matRough(m),.2);bare=.15*m.metal;}else ro*=.66;}
#endif
 vec3 R=reflect(V,N);DayLight day=dayLight(min(c,vec3(.95)),N,G,-V,ro,bare,mix(.30,1.,ao));
 // The aircraft is what the eye is on, and a little more of the day is let fall on it than on the ground.
 vec3 light=fill(N)*mix(.30,1.,ao),o=day.diffuse*(1.+.62*painted)+day.specular*(1.+1.9*painted)*(1.+.7*ringed),own=vec3(0.);
 if(throat>.5){
  // Hottest at the flame holder deep inside, with the ring of the holder and its spokes against it; the walls glow in
  // orange ribs that die away before the lip, so the mouth itself is dark metal.
  float deep=1.-smoothstep(-.42,.50,lp.z),lip=length(lp.xy)/.44,round_=atan(lp.y,lp.x),flick=.86+.14*noise(vec2(round_*4.,time*9.)+lp.z*3.);
  if(abs(ln.z)>.5&&lp.z<-.5){
   float ring=exp(-pow((lip-.52)/.10,2.)),spoke=pow(abs(cos(round_*4.)),24.)*smoothstep(.10,.25,lip)*(1.-smoothstep(.75,.95,lip));
   o*=.2;own=power*flick*(vec3(4.2,1.9,.62)*exp(-lip*lip*11.)+vec3(1.9,.44,.065)*(.55*exp(-lip*lip*2.6)+.55*ring+.22*spoke));
  }else{
   float rib=.55+.45*smoothstep(-.3,.6,cos(round_*18.));
   o*=.35;own=power*flick*mix(vec3(.60,.095,.012),vec3(1.9,.47,.075),deep)*deep*deep*rib;
  }
  // Held to a few times white, so that the edge of the pipe still blends over its samples.
  own/=1.+.22*max(own.r,max(own.g,own.b));
 }
 if(facade>.5&&abs(N.y)<.4){
  vec2 t=normalize(vec2(-N.z,N.x));float run=dot(wp.xz,t),foot=distance(wp,cameraPosition)*pixel;vec3 sheen=skyAt(normalize(vec3(R.x,abs(R.y)+.1,R.z)),4.)*.35;
  if(facade<1.5){
   // Windows in a rendered wall, two storeys to a floor of eight metres, a few rooms lit.
   vec2 k=vec2(3.2,3.7),g=vec2(run,wp.y-.2)/k,id=floor(g),u=fract(g),aa=vec2(foot)/k*.7+.01;vec2 e=(1.-smoothstep(vec2(.30,.24)-aa,vec2(.30,.24)+aa,abs(u-vec2(.5,.52))));
   float lit=step(.74,hash(id+floor(t*3.)))*(.35+.8*hash(id*3.));float w=e.x*e.y*.94;o=mix(o,sheen,w);own+=lit*vec3(.95,.60,.28)*w;
  }else{
   // Glass from floor to eaves with the lights on behind it: brightest at the ceiling, broken by posts and by what stands inside.
   vec2 k=vec2(1.7,2.7),g=vec2(run,wp.y)/k,u=fract(g),aa=vec2(foot)/k*.7;float bar=min(smoothstep(.0,.05+aa.x,min(u.x,1.-u.x)),smoothstep(.0,.045+aa.y,min(u.y,1.-u.y)));bar=mix(bar,.86,sat(foot*1.2-.5));
   float bay=hash(vec2(floor(run/6.8),floor(t.x*3.)+2.)),low=sat(1.-wp.y/2.3)*step(.45,noise(vec2(run*.7,wp.y*.4))+.5),in_=(.10+.34*bay+.20*step(.66,bay))*mix(1.,.35,low)*mix(.7,1.25,fract(wp.y/5.4));
   o=mix(vec3(.07,.075,.08)*light,sheen*.8,bar);own+=in_*mix(vec3(1.,.70,.40),vec3(.92,.90,.80),bay)*bar;
  }}
 own+=lamp*base*3.;
 gl_FragColor=sent(o,own,wp);if(opacity<1.)gl_FragColor.a=opacity;
}`;

export function surface({ colour = [0.5, 0.5, 0.5], metal = 0, rough = .7, map = null, throat = 0, tinted = 0, seat = [0, 0, 0], opacity = 1, lamp = 0, facade = 0, ringed = 0 }) {
  return material({
    side: THREE.FrontSide, surfaced: !!map, defines: map ? { SKIN: 1 } : {},
    vertexShader: SURFACE_VERTEX, fragmentShader: SURFACE_FRAGMENT, transparent: opacity < 1, depthWrite: opacity === 1,
    uniforms: {
      base: { value: V3(...colour) }, metal: { value: metal }, rough: { value: rough }, map: { value: map }, painted: { value: map ? 1 : 0 }, tinted: { value: tinted }, seat: { value: V3(...seat) },
      throat: { value: throat }, power: { value: 0 }, opacity: { value: opacity }, lamp: { value: lamp }, facade: { value: facade }, ringed: { value: ringed },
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
${COVER}
varying vec3 lp,wp;uniform vec3 eye;uniform float power,long_;
void main(){
 vec3 ray=normalize(lp-eye);float sum=0.,hot=0.;
 // The stretch of the ray that lies inside a tube round the flame, so that every sample falls where there is flame.
 float A=dot(ray.xy,ray.xy)+1e-6,B=dot(eye.xy,ray.xy),C=dot(eye.xy,eye.xy)-.384,D=max(0.,B*B-A*C),q=sqrt(D);
 float t0=max(0.,(-B-q)/A),t1=(-B+q)/A;if(abs(ray.z)>1e-5){float a=-eye.z/ray.z,b=(1.-eye.z)/ray.z;t0=max(t0,min(a,b));t1=min(t1,max(a,b));}if(t1<=t0)discard;
 float run=(t1-t0)/18.,metres=run*length(ray*vec3(1.,1.,long_));
 for(int i=0;i<18;i++){
  vec3 s=eye+ray*(t0+(float(i)+.5)*run);
  float t=s.z,r=length(s.xy)/(.27+.20*t);
  float torn=noise(vec2(t*9.-time*21.,atan(s.y,s.x)*1.3+t*3.)),flick=1.+.25*torn+.15*sin(t*23.-time*47.);
  float e=exp(-r*r*3.4)*pow(1.-t,1.7)*flick*metres;sum+=e;hot+=e*exp(-t*9.)*(.55+1.3*pow(max(0.,cos(t*50.)),4.));
 }
 vec3 c=vec3(1.0,.27,.055)*sum*.20+vec3(1.4,.70,.30)*hot*.20;
 gl_FragColor=glowing(shine(pow(c*power,vec3(1./1.8)))*unclouded(distance(wp,cameraPosition)));
}`;

export class Jet {
  // Its solid parts go into `scene` and its flames into `air`, which is drawn after the cloud.
  constructor(scene, air, kit, made, paint) {
    this.root = new THREE.Group(); scene.add(this.root); this.fire = new THREE.Group(); air.add(this.fire); this.hinges = {}; this.pipes = [];
    const cache = {};
    const pick = (m, name) => {
      const pivot = kit.pivots[name], key = m === 'skin' ? name : m; if (cache[key]) return cache[key];
      if (m === 'skin') return cache[key] = surface({ colour: [1.12, 1.12, 1.12], rough: .52, map: paint, seat: pivot?.point });
      if (m === 'pipe') return cache[key] = surface({ colour: [.34, .325, .31], metal: .8, rough: .36, ringed: 1 });
      if (m === 'throat') { const s = cache[key] = surface({ colour: [.03, .027, .025], metal: .2, rough: .8, throat: 1 }); this.pipes.push(s); return s; }
      if (m === 'black') return cache[key] = surface({ colour: [.008, .009, .01], rough: .9 });
      if (m === 'canopy') return cache[key] = surface({ colour: [.018, .022, .026], rough: .06, opacity: .92 });
      const d = kit.materials[m]; return cache[key] = surface({ colour: d.c, metal: d.m * .6, rough: d.r });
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
    for (const p of MOUNTS.bombs) { const b = assemble(kit, 'bomb', pick); b.position.set(...p); this.root.add(b); (this.stores ||= []).push(b); }
    for (const p of MOUNTS.missiles) { const a = assemble(kit, 'asraam', pick); a.position.set(...p); this.root.add(a); }
    this.loose = assemble(kit, 'bomb', (m, name) => { const d = kit.materials[m]; return cache['bomb ' + m] ||= surface({ colour: [.32, .26, .12].map((a, i) => a + d.c[i] * .9 + (d.c[0] + d.c[1] + d.c[2]) * .12), rough: .5 }); }); this.loose.visible = false; scene.add(this.loose);
    // Reheat: a cone of light marched in its own space.
    const cone = new THREE.CylinderGeometry(.62, .40, 1, 20, 1, false); cone.rotateX(Math.PI / 2); cone.translate(0, 0, .5);
    this.plumes = MOUNTS.pipes.map(([x, y, z]) => {
      const m = new THREE.Mesh(cone, material({
        transparent: true, depthWrite: false, ...GLOWING, side: THREE.FrontSide,
        uniforms: { ...inCloud, eye: { value: V3() }, power: { value: 0 }, long_: { value: 1 } },
        vertexShader: 'varying vec3 lp,wp;void main(){lp=position;wp=(modelMatrix*vec4(position,1.)).xyz;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: PLUME,
      }));
      m.position.set(x, y, z + MOUNTS.flame); m.renderOrder = 22; this.fire.add(m);
      m.onBeforeRender = (r, s, camera) => { m.material.uniforms.eye.value.copy(camera.position); m.worldToLocal(m.material.uniforms.eye.value); m.material.uniformsNeedUpdate = true; };
      return m;
    });
  }

  hinge(name, angle) { const h = this.hinges[name]; if (h) h.hinge.quaternion.setFromAxisAngle(h.axis, angle); }

  update(flight, dt) {
    this.root.position.copy(flight.position); this.root.quaternion.copy(flight.attitude);
    this.fire.position.copy(this.root.position); this.fire.quaternion.copy(this.root.quaternion); this.fire.visible = this.root.visible;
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
    for (const m of this.plumes) { m.visible = power > .02; m.material.uniforms.power.value = power; m.scale.set(1, 1, m.material.uniforms.long_.value = 8.5 * (.7 + .3 * power)); }
  }
}

// ---- plants ----------------------------------------------------------------------------------------
// Open ground: the airfield's north side is grazed and windswept, with trees only here and there.
const cleared = (x, z, kind, dice) => {
  if (Math.min(Math.hypot(x - 178, z - 74), Math.hypot(x + 272, z - 102), Math.hypot(x + 820, z - 150)) < 46) return true;
  // Open grass and heath along the field: next to nothing stands by the runway, then odd low scrub, then the country's own hedges.
  const off = Math.hypot(Math.max(-60 - x, 0, x - 620), Math.max(-2250 - z, 0, z + 60)); if (off > 900) return false;
  return dice % 1000 > (off < 1 ? 6 : off < 300 ? 14 + off * .10 : 44 + (off - 300) * 1.5) || (kind < 4 && off < 420 && dice % 7 > 0);
};

export function buildPlants(scene, index, data, atlas, { share = 1, reach = [5200, 1900] } = {}) {
  const corner = new THREE.BufferAttribute(new Float32Array([-.5, 0, 0, .5, 0, 0, .5, 1, 0, -.5, 1, 0]), 3), group = new THREE.Group(), cells = [];
  const m = (place) => material({
    uniforms: { atlas: { value: atlas }, place, reach: { value: new THREE.Vector2(...reach) } }, side: THREE.DoubleSide, alphaToCoverage: true,
    vertexShader: `attribute vec4 spot;uniform vec2 place;uniform vec2 reach;varying vec3 wp;varying vec3 q;varying float tint,fade;
void main(){
 vec3 o=vec3(place.x+spot.x*1250.,spot.y*65535./256.-100.,place.y+spot.z*1250.);float code=floor(spot.w*65535.+.5),kind=floor(code/4096.),size=mod(code,4096.)/200.;
 vec3 e=cameraPosition-o;float d=length(e);e/=d;
 float far=kind<3.5?reach.x:reach.y;fade=(1.-smoothstep(far*.8,far,d));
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
 gl_FragColor=vec4(air(c,wp),sat(a));}`,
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

// ---- the airfield's buildings -----------------------------------------------------------------------
export function buildAirfield(scene, kit, made, groundAt, { rows = [] } = {}) {
  const cache = {}, pick = (m) => cache[m] ||= m === 'tint' ? surface({ colour: [1, 1, 1], rough: .72, tinted: 1 }) : m === 'ribbed' ? surface({ colour: [1, 1, 1], metal: .25, rough: .5, tinted: 1 }) : m === 'cloth' ? surface({ colour: [1, 1, 1], rough: .95, tinted: 1 })
    : m === 'lantern' ? surface({ colour: [.95, .80, .52], rough: .1, opacity: .85, lamp: .9 }) : surface({ colour: kit.materials[m].c.map((v) => v * .8), metal: kit.materials[m].m * .4, rough: kit.materials[m].r });
  cache.render = surface({ colour: [1, 1, 1], rough: .8, tinted: 1, facade: 1 }); cache.glazed = surface({ colour: [1, 1, 1], rough: .3, tinted: 1, facade: 2 });
  // What stands still is joined by place and by material, so that a whole site costs a handful of draws.
  const sites = new Map(), put = (from, name, x, y, z, turn = 0, site = 'airfield') => {
    const m = new THREE.Matrix4().makeRotationY(-turn * Math.PI / 180).setPosition(x, y, z), parts = sites.get(site) || sites.set(site, new Map()).get(site);
    for (const p of from.parts[name] || []) { if (!parts.has(p.material)) parts.set(p.material, []); parts.get(p.material).push([p.geometry, m]); }
  };
  for (const [name, x, z, turn] of [['tower', 370, -1175, 0], ['fire_station', 153, -1050, 180], ['fuel_tank', 395, -850, 0], ['fuel_tank', 410, -850, 0]]) put(kit, name, x, 0, z, turn);
  for (const name of ['light', 'light_glass']) put(made, name, 2224.4, -72.2, 2592.4, 35, 'light');
  put(made, 'sock', -30, 0, -520, 60); put(made, 'yard', 0, 0, 0); put(made, 'terminal', 0, 0, 0);
  for (const [x, z, turn] of [[-108, -1415, 84], [-110, -1500, 84], [-112, -1585, 84]]) put(made, 'shelter', x, groundAt(x, z) - .4, z, turn);
  for (const [x, z] of [[178, 74], [-272, 102], [-820, 150]]) put(made, 'target', x, groundAt(x, z), z, 6, 'range');
  for (const [site, parts] of sites) for (const [name, list] of parts) { const mesh = new THREE.Mesh(joined(list), pick(name)); mesh.name = `${site} ${name}`; mesh.renderOrder = 1; mesh.matrixAutoUpdate = false; scene.add(mesh); }
}
function joined(list) {
  const n = list.reduce((k, [g]) => k + g.attributes.position.count, 0), at = new Float32Array(n * 3), face = new Int8Array(n * 3), tone = new Uint8Array(n * 3), uv = new Float32Array(n * 2), index = []; let k = 0;
  for (const [g, m] of list) {
    const p = g.attributes.position.clone().applyMatrix4(m), q = g.attributes.normal, turn = new THREE.Vector3(), count = p.count;
    at.set(p.array, k * 3); tone.set(g.attributes.color.array, k * 3); uv.set(g.attributes.uv.array, k * 2);
    for (let i = 0; i < count; i++) { turn.fromBufferAttribute(q, i).transformDirection(m); for (let c = 0; c < 3; c++) face[(k + i) * 3 + c] = turn.getComponent(c) * 127; }
    for (const i of g.index.array) index.push(i + k); k += count;
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(at, 3)); g.setAttribute('normal', new THREE.BufferAttribute(face, 3, true)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setAttribute('color', new THREE.BufferAttribute(tone, 3, true)); g.setIndex(index); return g;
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
 vec3 qx=dFdx(q),qy=dFdy(q);bool ax=w.x>w.y&&w.x>w.z,ay=!ax&&w.y>w.z;
 Surface g=matMean(MAT_GRANITE);if(laid>.5&&foot<.16){vec3 X=normalize(vec3(N.z,0.,-N.x)+vec3(1e-4,0.,0.));g=matAt(MAT_GRANITE,u,ax?qx.zy:ay?qx.xz:qx.xy,ax?qy.zy:ay?qy.xz:qy.xy,X,cross(N,X));}
 float big=fbmOver(u*.55+seed*9.,4,foot*.55),grain=(laid>.5?.55:1.)*fbmOver(u*4.3,4,foot*4.3),joint=1.-smoothstep(.015,.05+foot*1.5,abs(noise(u*vec2(.42,.9)*(.75+.7*seed)+3.)+.25*big));
 float high=wp.y-SEA,tide=high+.9*big;
 vec3 c=mix(vec3(.150,.132,.124),vec3(.215,.188,.172),sat(.5+big))*(1.+.42*grain)*(1.-.34*joint*sat(1.5-foot*4.));
 c=mix(c,vec3(.175,.160,.098),smoothstep(.10,.45,big+.3*grain)*smoothstep(5.,9.,tide)*sat(N.y)*.55);
 float wet=(1.-smoothstep(1.6,4.6,tide));c*=mix(1.,.30,wet);c=mix(c,vec3(.022,.026,.018),(1.-smoothstep(.7,2.0,tide))*.7);
 vec3 n=normalize(N+(vec3(grain,big,-grain)*.28)*sat(1.4-foot*3.));
 g.base=mix(MAT_MEAN[MAT_GRANITE].rgb,g.base,.62);g.occ=mix(1.,g.occ,.65);g=matWet(matOver(g,MAT_GRANITE,min(c*2.5,vec3(.9)),.85),MAT_GRANITE,.35*wet,n);n=matNormal(g,n);
 DayLight day=dayLight(g.base,n,N,-V,matRough(g),0.,g.occ*mix(.16,1.,ao*ao));
 gl_FragColor=sent(day.diffuse+day.specular,vec3(0.),wp);}`, surfaced: true,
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
  const m = material({ side: THREE.DoubleSide, surfaced: true, vertexShader: 'attribute vec2 along;varying vec3 wp;varying vec2 u;void main(){wp=position;u=along;gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);}',
    fragmentShader: `varying vec3 wp;varying vec2 u;void main(){vec3 N=normalize(cross(dFdx(wp),dFdy(wp))),V=wp-cameraPosition;float foot=length(V)*pixel;V=normalize(V);if(dot(N,V)>0.)N=-N;vec2 ux=dFdx(u),uy=dFdy(u);
 vec2 g=u*vec2(1.7,3.1);g.x+=.5*floor(g.y);vec2 id=floor(g),e=abs(fract(g)-.5);float near=sat(1.5-foot*5.),gap=smoothstep(.36,.48,max(e.x,e.y))*near;
 vec3 c=mix(vec3(.105,.095,.088),vec3(.175,.158,.142),mix(.5,hash(id+4.),near)+.4*fbmOver(wp.xz*.5,3,foot*.5));c=mix(c,vec3(.075,.080,.045),smoothstep(.05,.5,noise(wp.xz*.31))*.6);
 c*=1.7*(1.-.6*gap);Surface s=matMean(MAT_GRANITE);if(laid>.5&&foot<.04){vec3 X=normalize(vec3(N.z,0.,-N.x)+vec3(1e-4,0.,0.));s=matAt(MAT_GRANITE,u,ux,uy,X,cross(N,X));}
 s=matOver(s,MAT_GRANITE,c,.85);DayLight day=dayLight(s.base,matNormal(s,N),N,-V,matRough(s),0.,s.occ*mix(.45,1.,sat(u.y+.3)));
 gl_FragColor=sent(day.diffuse+day.specular,vec3(0.),wp);}` }), group = new THREE.Group();
  for (const c of cells.values()) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(c.p, 3)); g.setAttribute('along', new THREE.Float32BufferAttribute(c.u, 2)); g.setIndex(c.x); g.computeBoundingSphere(); const mesh = new THREE.Mesh(g, m); mesh.matrixAutoUpdate = false; mesh.renderOrder = 1.6; group.add(mesh); }
  scene.add(group); return group;
}
export { SEA };
