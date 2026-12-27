// The island's landmarks: castles, towers, the breakwater and the like, each at three levels. They come in two packs, one
// for each side of the island, written by tools/landmarks/build.py; its README says how to add one. A pack also says which
// ordinary buildings, plants and rocks give way to its landmarks, and which small lights it brings.
import * as THREE from '../../vendor/three.module.js';
import { material, GRANITE } from './glsl.js';
import { LAMPLIGHT } from './land.js';
import { unpack } from './town.js';

export const PACKS = ['west', 'east'];
const STAY = .94;
const get = async (url) => { const r = await fetch(url); if (!r.ok) throw new Error(`${url} answered ${r.status}`); return r.json(); };
export const loadLandmarkHeads = (data) => Promise.all(PACKS.map((p) => get(`${data}landmarks_${p}.json`)));
export async function loadLandmarks(data, { phone = false } = {}) {
  const heads = await loadLandmarkHeads(data), packs = await Promise.all(PACKS.map((p, i) => heads[i].sites.length ? unpack(`${data}landmarks_${p}${phone ? '_phone' : ''}.bin.gz`) : null));
  return { tier: phone ? 'phone' : 'desktop', packs: heads.map((head, i) => ({ head, data: packs[i] })), clear: heads.flatMap((h) => h.clear), bare: heads.flatMap((h) => h.bare), lamps: heads.flatMap((h) => h.lamps) };
}

// One pack's planes, laid out as the build script writes them.
export function planes(head, data, tier) {
  const { corners: n, indices } = head.tiers[tier]; let at = 0;
  const take = (Kind, count) => { const a = new Kind(data, at, count); at += a.byteLength; return a; };
  const p = take(Uint16Array, n * 3), uv = take(Int16Array, n * 2), kind = take(Uint8Array, n * 4), normal = take(Int8Array, n * 3), tint = take(Uint8Array, n * 3); at += at % 2;
  return { p, uv, kind, normal, tint, index: take(Uint16Array, indices), end: at };
}

// Which ordinary buildings give way: true for the middle of one of them.
export function clearing(clear) {
  const cells = new Map(); for (const [x, z] of clear) { const k = `${Math.floor(x / 4)},${Math.floor(z / 4)}`; if (!cells.has(k)) cells.set(k, []); cells.get(k).push([x, z]); }
  return (x, z) => { if (!cells.size) return false; for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) for (const [a, b] of cells.get(`${Math.floor(x / 4) + i},${Math.floor(z / 4) + j}`) || []) if (Math.hypot(a - x, b - z) < .6) return true; return false; };
}
export const bareAt = (bare) => (x, z) => bare.some(([a, b, r]) => (a - x) ** 2 + (b - z) ** 2 < r * r);
// The loose rocks, less those that lie where a landmark brings its own.
export function rocksLeft(data, bare) {
  if (!bare.length) return data; const f = new Float32Array(data), out = new Float32Array(f.length), gone = bareAt(bare); let n = 0;
  for (let i = 0; i < f.length; i += 6) if (!gone(f[i], f[i + 2])) { out.set(f.subarray(i, i + 6), n); n += 6; } return out.slice(0, n).buffer;
}

const VERTEX = `attribute vec4 kind;attribute vec3 tint;varying vec3 wp,wn,base,light;varying vec2 u;flat varying int what;
void main(){vec4 w=modelMatrix*vec4(position,1.);wp=w.xyz;wn=normal;u=uv/64.;base=tint*tint;what=int(kind.x+.5);light=kind.yzw/255.;gl_Position=projectionMatrix*viewMatrix*w;}`;
// A crag seen close to: upright joints with ledges across them, blocks of uneven size with worn edges, and stains that run down. The joints
// themselves are dark lines only from a few steps off; further away the leaning faces tell the blocks apart. It bends the shape's normal,
// gives the bare colour, and in the fourth number how wet it is, as the ground's own granite does.
const CRAG = `
vec4 crag(vec3 p,inout vec3 n,float foot){
 vec3 a=abs(n),across,along;vec2 u,s0,s1;
 if(a.y>.72){across=vec3(1,0,0);along=vec3(0,0,1);u=mat2(.86,.51,-.51,.86)*p.xz;s0=vec2(6.8,2.7);s1=vec2(2.2,.95);}
 else{along=vec3(0,1,0);if(a.x>a.z){across=vec3(0,0,1);u=p.zy;}else{across=vec3(1,0,0);u=p.xy;}u.x+=.22*u.y;s0=vec2(2.9,9.);s1=vec2(1.05,2.7);}
 float big=fbmOver(p.xz*.11+p.y*.07,3,foot*.11),grain=fbmOver(u*2.6,3,foot*2.6),run=noise(u*vec2(.55,.10)/s1+3.);vec2 bent=u+vec2(big+.5*run,2.6*noise(u*.17+9.))*1.2;
 float k0=1.-smoothstep(.35,1.6,foot),k1=1.-smoothstep(.07,.32,foot),lines=1.-smoothstep(.02,.10,foot);vec4 b0=vec4(.5),b1=vec4(.5);
 if(k0>0.)b0=blocks(bent/s0);if(k1>0.)b1=blocks((bent+31.)/s1);
 float worn0=smoothstep(0.,.30,b0.w),worn1=smoothstep(0.,.34,b1.w),crack=(1.-.16*k0*(1.-worn0))*(1.-.20*k1*(1.-worn1))*(1.-.42*lines*(1.-smoothstep(.0,.07,min(b0.w,b1.w+.02)))),high=p.y-SEA+2.2*big+.8*grain;
 vec3 c=mix(vec3(.120,.112,.108),vec3(.200,.176,.160),sat(.5+big*1.2))*(1.+.40*grain)*(1.+(b0.z-.5)*.34*k0+(b1.z-.5)*.26*k1+.20*run);
 c=mix(c,vec3(.150,.135,.078),smoothstep(.05,.40,grain+.5*big)*smoothstep(6.,10.,high)*sat(n.y)*.55);
 float wet=1.-smoothstep(3.2,6.2,high),near_=1.-smoothstep(.18,1.0,foot);c=mix(c,mix(vec3(.046,.044,.043),vec3(.100,.098,.097),near_)*(1.+.6*grain),wet*.90);c=mix(c,mix(vec3(.036,.032,.016),vec3(.076,.070,.046),near_)*(1.+.8*grain),(1.-smoothstep(1.0,2.6,high))*.85);
 c*=crack*1.62;
 vec2 t=(b0.xy-.5)*vec2(1.25,.8)*k0*(.35+.65*worn0)+(b1.xy-.5)*vec2(.85,.55)*k1*(.35+.65*worn1)+vec2(grain,-grain)*.30*sat(1.4-foot*3.);n=normalize(n+across*t.x+along*t.y);
 return vec4(c,wet*(.6+.4*grain));}
`;
const FRAGMENT = `${GRANITE}${CRAG}${LAMPLIGHT}varying vec3 wp,wn,base,light;varying vec2 u;flat varying int what;uniform float flood;
// The sky's light on weathered stone, slate and turf: all of it scattered, with no lobe looked up for a mirror this dull. A castle can fill the view.
DayLight matt(vec3 c,vec3 N,float open_){vec3 fall=dayFall(N)*open_;DayLight o;o.diffuse=c*.94*fall;o.specular=.05*fall;return o;}
void main(){
 vec3 N=normalize(wn),V=wp-cameraPosition;float d=length(V),foot=d*pixel,y=wp.y-SEA,near=sat(1.5-foot*4.);V/=d;vec2 dx=dFdx(u),dy=dFdy(u);
 if(what==14){gl_FragColor=sent(vec3(0.),base*3.*light.z,wp);return;}
 vec3 n=N,c=base,own=vec3(0.),pane=vec3(0.);float ao=light.x,rough=.85,glass=0.,damp=0.;int set=MAT_RENDER;
 if(what==2){vec4 g=crag(wp,n,foot);c=g.rgb*2.1*base;damp=g.a;}
 else if(what>=11){
  vec3 R=reflect(V,N);glass=what==12?0.:.9;pane=skyAt(normalize(vec3(R.x,abs(R.y)+.12,R.z)),4.)*.30+vec3(.006);rough=.4;
  if(what==13){c=vec3(.03);float h=hash(floor(u*vec2(.8,.5))+floor(wp.xz*.2));own=base*light.z*1.5*(.55+.6*h)*(.75+.35*noise(u*vec2(2.3,1.6)))*(1.-smoothstep(520.,1000.,d));}
 }else{
  // Long slow stains, and streaks down whatever stands upright.
  float slow=fbmOver(wp.xz*.09+wp.y*.05,3,foot*.09),streak=abs(N.y)<.5?noise(vec2(u.x*.9,u.y*.10))*sat(1.5-foot*2.):0.;
  if(what==0){
   vec2 k=vec2(.86,.38),q=u/k;q.x+=.5*mod(floor(q.y),2.)+.3*hash(vec2(floor(q.y),3.));vec2 id=floor(q),e=(.5-abs(fract(q)-.5))*k;float joint=(1.-smoothstep(.008+foot*.4,.022+foot,min(e.x,e.y)))*near;
   c*=mix(1.,mix(.78,1.20,hash(id)),near)*(1.-.42*joint);n=normalize(N+(vec3(hash(id+3.),hash(id+5.),hash(id+9.))-.5)*.12*near);set=MAT_GRANITE;
  }else if(what==1){
   vec4 b=vec4(.5);if(near>0.)b=blocks(u*vec2(2.3,3.6)+31.);c*=mix(1.,mix(.72,1.24,b.x),near)*(1.-.38*(1.-smoothstep(.02,.11,b.w))*sat(1.5-foot*7.));n=normalize(N+vec3(b.y-.5,b.z-.5,b.x-.5)*.38*near);set=MAT_GRANITE;
  }else if(what==4)set=MAT_CONCRETE;
  else if(what==5||what==6){set=MAT_SLATE;rough=.6;c*=1.+.16*sat(1.4-foot*7.)*sin(u.y*17.);}
  else if(what==7){set=MAT_METAL;rough=.5;}
  else if(what==8){set=MAT_ASPHALT;vec2 q=u/1.2,e=(.5-abs(fract(q)-.5))*1.2;c*=mix(1.,.86+.28*hash(floor(q)),near)*(1.-.3*(1.-smoothstep(.01+foot*.4,.03+foot,min(e.x,e.y)))*near);}
  else if(what==9)set=MAT_GRASS;
  else if(what==10){c*=1.-.35*smoothstep(.40,.5,abs(fract(u.x*5.)-.5))*sat(1.4-foot*8.);}
  c*=1.+.34*slow-.20*max(0.,streak);if(N.y<-.3)c*=.6;
  // Below the reach of the tide weed grows, and above it the splash keeps the wall dark.
  float line=1.-smoothstep(1.2,2.3,y+.5*slow),splash=(1.-smoothstep(3.,6.,y+1.5*slow))*.35;c*=1.-splash;c=mix(c,vec3(.060,.062,.034)*(1.+.8*slow),line);damp=max(line*.6,splash);rough=mix(rough,.35,damp);
 }
 Surface s=matMean(set);if(what!=2&&what<11&&laid>.5&&foot<.05){vec3 X=normalize(vec3(N.z,0.,-N.x)+vec3(1e-4,0.,0.));if(abs(N.y)>.989)s=matAt(set,u,dx,dy,vec3(1.,0.,0.),vec3(0.,0.,1.));else s=matAt(set,u,dx,dy,X,cross(N,X));}
 s=matOver(s,set,min(c,vec3(.95)),rough);bool bare=what==2||what>=11;if(bare){s.base=min(c,vec3(.95));s.occ=1.;}
 DayLight day=matt(s.base,bare?n:matNormal(s,n),s.occ*mix(.16,1.,ao*(.5+.5*ao)));
 // Wet roofs, walks and lead give back the low sky where they are seen along themselves.
 if(N.y>.25&&what!=2&&what<11){vec3 R=reflect(V,N);day.specular=max(day.specular,skyAt(normalize(vec3(R.x,abs(R.y)+.05,R.z)),5.6)*(.04+.6*pow(1.-sat(-dot(V,N)),4.))*.55*ao);}
 // Its own floodlights, baked, and the street's lamps on the wall that faces them.
 vec3 lamp=vec3(1.,.72,.42)*light.y*light.y*flood*luxBox.w;if(d<2600.&&N.y<.5)lamp+=lamplight(wp.xz+N.xz*2.5)*luxBox.w*1.6*exp(-max(0.,y-6.)*.03)*ao*(1.-smoothstep(1500.,2600.,d));
 own+=(s.base*.9+.004)*lamp*(1.-glass);gl_FragColor=sent(mix(day.diffuse+day.specular,pane,glass),own,wp);
}`;

export function buildLandmarkSites(scene, { packs, tier }, { lit = {} } = {}) {
  const sites = [], group = new THREE.Group(); group.name = 'landmarks';
  for (const { head, data } of packs) {
    if (!head.sites.length) continue;
    const a = planes(head, data, tier), m = material({ surfaced: true, vertexShader: VERTEX, fragmentShader: FRAGMENT, uniforms: { ...lit, flood: { value: head.lux } } });
    for (const s of head.sites) {
      const { first, corners: n, ranges } = s.tiers[tier], part = (from, size) => from.subarray(first * size, (first + n) * size), g = new THREE.BufferGeometry(), low = ranges[0][0], end = ranges.at(-1)[0] + ranges.at(-1)[1];
      g.setAttribute('position', new THREE.BufferAttribute(part(a.p, 3), 3, true)); g.setAttribute('uv', new THREE.BufferAttribute(part(a.uv, 2), 2)); g.setAttribute('kind', new THREE.BufferAttribute(part(a.kind, 4), 4));
      g.setAttribute('normal', new THREE.BufferAttribute(part(a.normal, 3), 3, true)); g.setAttribute('tint', new THREE.BufferAttribute(part(a.tint, 3), 3, true)); g.setIndex(new THREE.BufferAttribute(a.index.subarray(low, end), 1));
      g.boundingSphere = new THREE.Sphere(new THREE.Vector3(.5, .5, .5), .8661);
      const mesh = new THREE.Mesh(g, m); mesh.name = s.name; mesh.position.set(...s.at); mesh.scale.set(...s.size); mesh.updateMatrix(); mesh.matrixAutoUpdate = false; mesh.renderOrder = 1; group.add(mesh);
      // A phone holds the middle and far levels alone, and goes over to the far one sooner.
      sites.push({ mesh, middle: s.at.map((v, i) => v + s.size[i] / 2), reach: tier === 'phone' ? [s.reach[1] * .7, s.reach[2]] : s.reach, ranges: ranges.map(([from, count]) => [from - low, count]), level: -1 });
    }
  }
  scene.add(group);
  // A coarser level, once taken, is kept until the eye is a little nearer than where it took over, so that flying along the edge does not flicker.
  return { group, sites, update(eye) { for (const s of sites) {
    const d = Math.hypot(eye.x - s.middle[0], eye.y - s.middle[1], eye.z - s.middle[2]); let k = 0; while (k < s.reach.length && d > s.reach[k] * (k < s.level ? STAY : 1)) k++;
    if (k === s.level) continue; s.level = k; s.mesh.visible = k < s.ranges.length; if (s.mesh.visible) s.mesh.geometry.setDrawRange(...s.ranges[k]);
  } } };
}
