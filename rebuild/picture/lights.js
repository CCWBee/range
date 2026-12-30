// Every lamp in the picture: the airfield's, the streets', the rooms', the cars' and the ones for shipping. They all pass
// through one rule from candela to brightness, so a lamp looks right beside any other at any distance.
import * as THREE from '../../vendor/three.module.js';
import { lampsOf } from '../shared/ground/lights.mjs';
import { seaLight, streakAt } from '../shared/town/reference.mjs';
import { material, OVER, LAST, SEA } from './glsl.js';

const QUAD = () => { const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3)); g.setIndex([0, 1, 2, 0, 2, 3]); return g; };
const inst = (g, name, array, size, normal = false) => { const a = new THREE.InstancedBufferAttribute(array, size, normal); g.setAttribute(name, a); return a; };

// What the eye gets of a lamp: the illuminance it casts there, squeezed the way a picture squeezes it, as a point that grows
// a little with its strength. `bulb` is its own size in metres, for when the eye is close enough to see it.
const SEEN = `
varying vec2 q;varying vec3 c;uniform float pixel;uniform vec2 resolution;
const float DARK=1500.;float lying=0.,small=1.;
vec4 seen(vec3 o,vec3 tone,float candela,float bulb){
 float d=distance(o,cameraPosition),s=candela*exp(-d/11000.)/max(d*d,60.)*DARK,strength=pow(s,.39);
 float px=d*pixel*max(1.,resolution.y/1080.),r=max(bulb,px*small*(1.5+min(5.5,.85*log2(1.+s))));
 c=tone*min(1.9,strength);q=position.xy*2.6;
 // The lower half of a lamp set in open ground stands in front of ground that is nearer than the lamp, and far more so when it is
 // seen along the ground, and so does every lamp a long way off: it is brought forward by what its own size takes up there.
 float forward=max(min(6.,d*.02),max(lying,smoothstep(600.,2500.,d))*min(min(d*.14,120.),1.4*r*d/max(1.,abs(cameraPosition.y-o.y))));
 vec4 p=viewMatrix*vec4(o,1.);p.xy+=position.xy*r;vec4 e=projectionMatrix*vec4(p.xy,p.z+forward,1.);e.z=e.z/max(e.w,1e-3);vec4 k=projectionMatrix*p;k.z=e.z*k.w;
 return strength<.012?vec4(2.,2.,2.,1.):k;}`;
const GLOW = 'varying vec2 q;varying vec3 c;void main(){float r=length(q),top=max(max(c.r,c.g),c.b),pure=1.-min(min(c.r,c.g),c.b)/max(top,1e-4);vec3 o=c*exp(-r*r*mix(2.,3.2,pure))+vec3(1.,.93,.82)*max(max(c.r,c.g),c.b)*exp(-r*r*8.)*.8+c*.09*max(0.,1.-r/2.6);gl_FragColor=glowing(shine(o));}';
const lamps = (options) => material({ depthWrite: false, ...OVER, fragmentShader: GLOW, ...options });
// Lamps go into `points`, a scene of their own that is drawn last of all, or stay among the solid things if that is what is given.
const bulbs = (scene, points, options) => lamps({ ...(points === scene ? OVER : LAST), ...options });
const add = (scene, g, m, order) => { const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false; mesh.matrixAutoUpdate = false; mesh.renderOrder = order; scene.add(mesh); return mesh; };

// ---- the airfield ----------------------------------------------------------------------------------
// Each kind is turned down from its full strength, as a tower does at dusk: at full they are meant for fog. A filament
// turned down goes yellow.
const TURNED = { edge: .065, centre: .004, threshold: .008, wingbar: .008, end: .10, extremity: .5, 'west area': 1, approach: .012, slope: .02, identifier: .01, 'taxi centre': .28, 'taxi edge': 3, 'stop bar': .5 };
export function buildFieldLamps(scene, table, points = scene) {
  const list = lampsOf(table), n = list.length, at = new Float32Array(n * 4), beam = new Float32Array(n * 4), way = new Float32Array(n * 4), front = new Float32Array(n * 3), back = new Float32Array(n * 4);
  list.forEach((l, i) => {
    const k = TURNED[l.kind.name] ?? .1, b = l.kind.beam, yaw = l.yaw * Math.PI / 180, warm = k < .2 && l.front.name === 'white' ? [1, .66, .34] : l.front.rgb;
    at.set([l.x, l.y, l.z, (l.kind.omni + (b && !l.back ? 8 : 0)) * k], i * 4); beam.set(b ? [b[0] * k, b[1] * 1.6, b[2] * 1.6, b[3]] : [0, 1, 1, 0], i * 4);
    way.set([Math.sin(yaw), -Math.cos(yaw), l.kind.name === 'slope' ? 2 : l.back ? 1 : 0, l.kind.name === 'slope' ? l.angle : l.kind.flash ? -1 : 0], i * 4); front.set(warm, i * 3); back.set([...(l.back?.rgb || [0, 0, 0]), /taxi|stop/.test(l.kind.name) ? .10 : .16], i * 4);
  });
  const geometry = (keep) => { const g = QUAD(), pick = (a, size) => { const o = new Float32Array(keep.length * size); keep.forEach((k, i) => o.set(a.subarray(k * size, k * size + size), i * size)); return o; }; inst(g, 'at', pick(at, 4), 4); inst(g, 'beam', pick(beam, 4), 4); inst(g, 'way', pick(way, 4), 4); inst(g, 'front', pick(front, 3), 3); inst(g, 'back', pick(back, 4), 4); g.instanceCount = keep.length; return g; };
  const TOWARDS = `attribute vec4 at,beam,way,back;attribute vec3 front;uniform float time;${SEEN}
float towards(vec3 eye,out vec3 tone){
 vec3 e=eye-at.xyz;float flat_=length(e.xz),up=degrees(atan(e.y,flat_)),ahead=dot(e.xz,way.xy),side=degrees(atan(e.x*-way.y+e.z*way.x,abs(ahead)));tone=front;
 if(way.w<-.5&&fract(time)>.06)return 0.;
 if(way.z>1.5){if(ahead<=0.)return 0.;float w=clamp((up-way.w)/.05+.5,0.,1.);tone=front*w+back.rgb*(1.-w);return beam.x*exp(-.693*(side*side/(beam.y*beam.y)+(up-3.)*(up-3.)/(beam.z*beam.z)));}
 bool to=ahead>=0.||way.z<.5;if(!to)tone=back.rgb;
 return at.w+(ahead>=0.||way.z>.5?beam.x*exp(-.693*(side*side/(beam.y*beam.y)+(up-beam.w)*(up-beam.w)/(beam.z*beam.z))):0.);}`;
  const all = list.map((_, i) => i), wet = all.filter((i) => !/approach|slope|identifier|centre/.test(list[i].kind.name));
  add(points, geometry(all), bulbs(scene, points, { vertexShader: `${TOWARDS}\nvoid main(){lying=1.;small=.77;vec3 tone;float k=towards(cameraPosition,tone);gl_Position=seen(at.xyz,tone,k,back.w);}` }), 10);
  // The same lamps in the wet: drawn out below the mirrored lamp by the roughness of the ground.
  add(scene, geometry(wet), lamps({
    vertexShader: `${TOWARDS}
void main(){
 vec3 tone,o=at.xyz,e=cameraPosition;float k=towards(e,tone),d=distance(o,e),graze=1.-abs(normalize(o-e).y),h=max(o.y,.3);
 float s=k/max(d*d,60.)*DARK,power=pow(s,.52);c=tone*min(1.,power)*(.05+.60*pow(graze,8.));
 vec3 hit=mix(o,e,h/(h+e.y));vec4 base=projectionMatrix*viewMatrix*vec4(hit+vec3(0.,.05,0.),1.),p=viewMatrix*vec4(o.x,-h,o.z,1.);
 float r=max(.10,d*pixel*1.8);p.xy+=vec2(position.x*r,position.y*r*(1.+7.*graze)-r*3.2*graze);q=position.xy;
 vec4 t=projectionMatrix*p;t.z=(base.z/base.w-.00002)*t.w;gl_Position=power<.03||d>1500.||e.y<.2?vec4(2.,2.,2.,1.):t;}`,
    fragmentShader: 'varying vec2 q;varying vec3 c;void main(){float a=exp(-q.x*q.x*4.)*(1.-smoothstep(0.,1.,abs(q.y)))*(.75+.25*sin(q.y*21.+time));gl_FragColor=glowing(shine(c*a));}',
  }), 4);
}

// ---- the town --------------------------------------------------------------------------------------
// Street lamps, strings of coloured bulbs, rooms seen from too far off to be windows, and the lights for shipping, in one draw.
export function buildTownLamps(scene, { lamps: spots, tones, rooms, sea }, points = scene) {
  const n = spots.length / 4, m = rooms.length, total = n + m + sea.lights.length, at = new Float32Array(total * 4), tone = new Uint8Array(total * 4);
  at.set(spots); tone.set(tones);
  rooms.forEach((r, i) => { at.set(r.slice(0, 4), (n + i) * 4); tone.set([...r.slice(4, 7).map((v) => v * 255), 9], (n + i) * 4); });
  const first = n + m; sea.lights.forEach((l, i) => { at.set([...l.position, 0], (first + i) * 4); tone[(first + i) * 4 + 3] = 10; });
  // La Corbiere's row gives the rhythm; its lamp is in the lantern of the tower that is drawn.
  const own = sea.lights.map((l) => (Math.hypot(l.position[0] - 2224.4, l.position[2] - 2592.4) < 60 ? { ...l, position: [2224.4, -45, 2592.4] } : l));
  own.forEach((l, i) => at.set(l.position, (first + i) * 4));
  const g = QUAD(), places = inst(g, 'at', at, 4), colours = inst(g, 'tone', tone, 4, true); g.instanceCount = total;
  add(points, g, bulbs(scene, points, { vertexShader: `attribute vec4 at,tone;${SEEN}
void main(){float kind=floor(tone.a*255.+.5),d=distance(at.xyz,cameraPosition),k=at.w;
 // A room is a window near by and a point far off.
 if(kind==9.)k*=smoothstep(520.,1000.,d);
 // Floodlights on masts are aimed down, so little of them is seen from the side.
 if(kind==4.||kind==7.)k*=.12;
 // Each coloured bulb stands for the three or four of its kind that hang between it and the next.
 if(kind==8.)k*=4.;
 gl_Position=seen(at.xyz,tone.rgb,k,kind==8.?.09:kind==9.?.3:.16);}` }), 10);
  let last = -1;
  return { update(eye, time) {
    const tick = Math.floor(time * 20); if (tick === last) return; last = tick;
    own.forEach((l, i) => { const s = seaLight(l, eye.x, eye.z, time), k = (first + i) * 4; at[k + 3] = s ? Math.min(s.candela, 30000) * .5 : 0; if (s) for (let c = 0; c < 3; c++) tone[k + c] = s.rgb[c] * 255; });
    for (const [a] of [[places], [colours]]) { a.clearUpdateRanges(); a.addUpdateRange(first * 4, own.length * 4); a.needsUpdate = true; }
  } };
}

// What the floodlights of the aprons and the quays stand on: a post down to the ground and a bar across the top of it.
export function buildMasts(scene, { lamps: spots, tones }) {
  const at = []; for (let i = 0; i < spots.length / 4; i++) if (tones[i * 4 + 3] === 4 || tones[i * 4 + 3] === 7) at.push(spots[i * 4], spots[i * 4 + 1], spots[i * 4 + 2]);
  const g = new THREE.InstancedBufferGeometry(), p = [], x = [], box = (w, d, a, b) => { const s = p.length / 3; for (const y of [a, b]) p.push(-w, y, -d, w, y, -d, w, y, d, -w, y, d); for (const [i, j, k, l] of [[0, 4, 5, 1], [1, 5, 6, 2], [2, 6, 7, 3], [3, 7, 4, 0], [4, 7, 6, 5]]) x.push(s + i, s + j, s + k, s + i, s + k, s + l); };
  box(.13, .13, -22, .1); box(1.3, .16, .1, .5); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setIndex(x); inst(g, 'at', new Float32Array(at), 3); g.instanceCount = at.length / 3;
  // A post narrower than a pixel is drawn a pixel wide.
  return add(scene, g, material({ side: THREE.DoubleSide, vertexShader: `attribute vec3 at;uniform float pixel;varying vec3 wp;void main(){float d=distance(at,cameraPosition);vec3 o=position;o.xz*=max(1.,d*pixel*.3/.13*step(abs(o.x),.2)+step(.2,abs(o.x)));wp=at+o;gl_Position=d>4000.?vec4(2.,2.,2.,1.):projectionMatrix*viewMatrix*vec4(wp,1.);}`,
    fragmentShader: 'varying vec3 wp;void main(){vec3 n=normalize(cross(dFdx(wp),dFdy(wp)));if(dot(n,cameraPosition-wp)<0.)n=-n;DayLight day=dayLight(vec3(.13,.135,.14),n,n,normalize(cameraPosition-wp),.5,0.,1.);gl_FragColor=sent(day.diffuse+day.specular,vec3(0.),wp);}' }), 1);
}

// Lamps of the harbours drawn out over the water towards the eye.
export function buildStreaks(scene, rows) {
  const g = QUAD(), n = rows.length, from = new Float32Array(n * 4), to = new Float32Array(n * 4), a = inst(g, 'from', from, 4), b = inst(g, 'to', to, 4); g.instanceCount = 0;
  const mesh = add(scene, g, lamps({
    vertexShader: `attribute vec4 from,to;varying vec2 q;varying vec3 c,wp;varying float own;uniform float pixel;
void main(){vec3 e=cameraPosition,o=mix(from.xyz,vec3(to.x,from.y,to.y),position.y*.5+.5);float d=distance(o,e);vec2 way=normalize(to.xy-from.xz),side=vec2(-way.y,way.x);
 o.xz+=side*position.x*max(1.1,d*pixel*1.6);o.y+=.25;q=position.xy;c=vec3(1.,.62,.26)*min(.55,from.w)*mix(vec3(1.),vec3(1.,1.25,1.7),to.z);own=fract(sin(dot(from.xz,vec2(12.9898,78.233)))*43758.5453);wp=vec3(o.x,distance(o,e),o.z);gl_Position=projectionMatrix*viewMatrix*vec4(o,1.);}`,
    // The waves break each one up: long unbroken pieces close to the lamp, scattered glints towards the eye.
    fragmentShader: `varying vec2 q;varying vec3 c,wp;varying float own;void main(){float t=q.y*.5+.5,foot=wp.y*pixel,g=noise(wp.xz*.55+vec2(time*.5,own*40.))+.6*noise(wp.xz*1.7-vec2(own*9.,time*.9))*sat(1.5-foot);
 float x=q.x+.5*noise(vec2(t*17.+own*30.,time*.7)),a=exp(-x*x*3.4)*smoothstep(0.,.12,t)*pow(1.-t,.6+1.8*own)*smoothstep(mix(-.7,.15,t),mix(.2,.75,t),g+.25)*(.35+.95*own*own);gl_FragColor=glowing(shine(c*a));}`,
  }), 4.2);
  const was = new THREE.Vector3(1e9, 0, 0), e = [0, 0, 0], found = { point: [0, 0, 0], from: 0, to: 0 };
  return { update(eye) {
    const near = Math.hypot(eye.x - 3000, eye.z + 5000) < 9000; mesh.visible = near && eye.y - SEA < 900; if (!mesh.visible || was.distanceToSquared(eye) < 9) return; was.copy(eye);
    let k = 0; eye.toArray(e);
    for (const s of rows) {
      const p = streakAt(s, SEA, e, found); if (!p) continue; const dx = e[0] - s.x, dz = e[2] - s.z, l = Math.sqrt(dx * dx + dz * dz), up = eye.y - SEA, d = Math.sqrt(l * l + up * up), light = Math.pow(s.intensity * 1500 / Math.max(d * d, 60), .52) * .5 * Math.max(0, 1 - (eye.y - SEA) / 900); if (light < .02) continue;
      const i = k++ * 4; from[i] = s.x + dx / l * p.from; from[i + 1] = SEA; from[i + 2] = s.z + dz / l * p.from; from[i + 3] = light;
      to[i] = s.x + dx / l * p.to; to[i + 1] = s.z + dz / l * p.to; to[i + 2] = s.colour[2] > .5 ? 1 : 0; to[i + 3] = 0;
    }
    g.instanceCount = k; mesh.visible = k > 0; a.needsUpdate = b.needsUpdate = true;
  } };
}

// ---- traffic ---------------------------------------------------------------------------------------
// Every car is a row that says which round it drives and how far along it began; its place is read from the table of roads.
const DRIVE = `
uniform highp usampler2D roads;uniform float time;attribute vec4 car;
vec4 road(float i){uvec4 t=texelFetch(roads,ivec2(int(mod(i,512.)),int(floor(i/512.))),0);return vec4(float(t.x)/65535.*20000.-7000.,float(t.y)/256.-100.,float(t.z)/65535.*20000.-14000.,float(t.w)/65535.*6.2831853);}
vec4 drive(){float s=mod(car.z*car.y+time*2.,car.y),i=min(floor(s),car.y-1.),f=s-i;vec4 a=road(car.x+i),b=road(car.x+mod(i+1.,car.y));float turn=b.w-a.w;turn-=floor(turn/6.2831853+.5)*6.2831853;return vec4(mix(a.xyz,b.xyz,f),a.w+turn*f);}
// The tunnel under the fort. A lamp is drawn a little nearer than it is, and so would shine through the hill: from inside, it is seen only by an
// eye that looks in at a mouth, and no further in than the road there is lit. Below nought is a car past that.
uniform vec4 boreAt,boreSize,boreHigh;
float inside(vec3 o){vec2 p=o.xz-boreAt.xy;float t=dot(p,boreAt.zw);return abs(dot(p,vec2(-boreAt.w,boreAt.z)))<boreSize.y&&o.y<boreHigh.z?min(t,boreSize.x-t):-1.;}
float shown(vec3 o){
 float deep=inside(o);if(deep<=0.)return 1.;if(deep>boreSize.w)return 0.;
 vec2 p=o.xz-boreAt.xy,way=boreAt.zw,side=vec2(-way.y,way.x);vec3 e=cameraPosition-o;bool west=dot(p,way)<boreSize.x*.5;float out_=dot(e.xz,way)*(west?-1.:1.);if(out_<=deep)return 0.;
 vec3 at=o+e*deep/out_;return abs(dot(at.xz-boreAt.xy,side))<boreSize.y&&at.y<(west?boreHigh.x:boreHigh.y)+boreSize.z?1.-smoothstep(boreSize.w*.6,boreSize.w,deep):0.;}`;
export function buildCars(scene, rows, roads, count, points = scene, bore = null) {
  const map = new THREE.DataTexture(roads, 512, roads.length / 2048, THREE.RGBAIntegerFormat, THREE.UnsignedShortType); map.internalFormat = 'RGBA16UI'; map.needsUpdate = true;
  const car = new Float32Array(count * 4); for (let i = 0; i < count; i++) car.set([rows.start[i], rows.count[i], rows.phase[i], rows.lamp[i] + rows.kind[i] * 2], i * 4);
  const g = QUAD(); inst(g, 'car', car, 4); g.instanceCount = count; const uniforms = { roads: { value: map }, boreAt: { value: new THREE.Vector4(...(bore?.at ?? [])) }, boreSize: { value: new THREE.Vector4(...(bore?.size ?? [])) }, boreHigh: { value: new THREE.Vector4(...(bore?.high ?? [])) } };
  const lights = add(points, g, bulbs(scene, points, { uniforms, vertexShader: `${DRIVE}${SEEN}
void main(){vec4 p=drive();vec2 way=vec2(cos(p.w),sin(p.w)),e=cameraPosition.xz-p.xz;float flat_=max(1.,length(e)),ahead=dot(e,way)/flat_,lamp=mod(car.w,2.);
 float white=step(0.,ahead);vec3 tone=mix(vec3(1.,.05,.02),mix(vec3(1.,.74,.44),vec3(.92,.95,1.),lamp),white);
 vec3 o=p.xyz+vec3(way.x,0.,way.y)*(white*4.-2.)+vec3(0.,.75,0.);
 gl_Position=seen(o,tone,(white>.5?90.+2600.*pow(ahead,10.):42.)*shown(o),.22);}` }), 10);
  // The road each one lights ahead of itself.
  const pool = add(scene, g, lamps({ uniforms, vertexShader: `${DRIVE}varying vec2 q;varying float k;
void main(){vec4 p=drive();vec2 way=vec2(cos(p.w),sin(p.w)),side=vec2(-way.y,way.x);float d=distance(p.xyz,cameraPosition);q=position.xy;k=(1.-smoothstep(700.,1800.,d))*(1.-smoothstep(boreSize.w*.4,boreSize.w*.8+1e-3,inside(p.xyz)));vec3 o=p.xyz;o.xz+=way*(12.+position.y*11.)+side*position.x*4.;o.y+=.35+d*.0012;gl_Position=k<=0.?vec4(2.,2.,2.,1.):projectionMatrix*viewMatrix*vec4(o,1.);}`,
    fragmentShader: 'varying vec2 q;varying float k;void main(){float t=q.y*.5+.5;float a=exp(-q.x*q.x*4./(.12+t))*smoothstep(0.,.12,t)*pow(1.-t,1.4);gl_FragColor=glowing(shine(vec3(1.,.80,.55)*a*k*.16));}' }), 3.9);
  // A body for every one near enough to be seen, so that no lamps go by without a car: a low block with a cabin.
  const p = [], x = [], box = (a, b, c, d, e, f, w) => { const s = p.length / 4; for (const [X, Y, Z] of [[a, b, c], [d, b, c], [d, b, f], [a, b, f], [a * w, e, c * w], [d * w, e, c * w], [d * w, e, f * w], [a * w, e, f * w]]) p.push(X, Y, Z, w < 1 ? 1 : 0); for (const [i, j, k, l] of [[0, 4, 5, 1], [1, 5, 6, 2], [2, 6, 7, 3], [3, 7, 4, 0], [4, 7, 6, 5]]) x.push(s + i, s + j, s + k, s + i, s + k, s + l); };
  box(-2, .3, -.85, 2, .95, .85, 1); box(-1.35, .95, -.78, 1.05, 1.5, .78, .82);
  const b = new THREE.InstancedBufferGeometry(), v = new Float32Array(p.length / 4 * 3), part = new Float32Array(p.length / 4); for (let i = 0; i < part.length; i++) { v.set(p.slice(i * 4, i * 4 + 3), i * 3); part[i] = p[i * 4 + 3]; }
  b.setAttribute('position', new THREE.BufferAttribute(v, 3)); b.setAttribute('part', new THREE.BufferAttribute(part, 1)); b.setIndex(x); const near = new Float32Array(count * 4), slot = inst(b, 'car', near, 4); b.instanceCount = 0;
  const body = add(scene, b, material({ uniforms, side: THREE.DoubleSide, vertexShader: `${DRIVE}attribute float part;varying vec3 wp;varying vec2 t;
void main(){vec4 p=drive();vec2 w=vec2(cos(p.w),sin(p.w));float kind=floor(car.w/2.);vec3 o=position*vec3(kind>1.5?2.4:kind>.5?1.25:1.,kind>1.5?1.9:kind>.5?1.45:1.,kind>.5?1.15:1.);wp=p.xyz+vec3(w.x*o.x-w.y*o.z,o.y+.1,w.y*o.x+w.x*o.z);t=vec2(part,fract(car.z*517.));gl_Position=inside(p.xyz)>boreSize.w+4.?vec4(2.,2.,2.,1.):projectionMatrix*viewMatrix*vec4(wp,1.);}`,
    fragmentShader: 'varying vec3 wp;varying vec2 t;void main(){vec3 n=normalize(cross(dFdx(wp),dFdy(wp)));if(dot(n,cameraPosition-wp)<0.)n=-n;vec3 c=t.y<.3?vec3(.30):t.y<.55?vec3(.04):t.y<.75?vec3(.15,.16,.17):t.y<.88?vec3(.05,.08,.16):vec3(.20,.03,.03);if(t.x>.5&&n.y<.8)c=vec3(.02);DayLight day=dayLight(c,n,n,normalize(cameraPosition-wp),.28,0.,1.);gl_FragColor=sent(day.diffuse+day.specular,vec3(0.),wp);}' }), 1);
  let turn = 0;
  return { mesh: lights, body, update(eye, time) {
    pool.visible = eye.y < 900; if (turn++ % 20) return; let k = 0;
    for (let i = 0; i < count; i++) {
      const c = i * 4, s = Math.floor((car[c + 2] * car[c + 1] + time * 2) % car[c + 1]), a = (car[c] + s) * 4;
      const X = roads[a] / 65535 * 20000 - 7000, Z = roads[a + 2] / 65535 * 20000 - 14000; if (Math.abs(X - eye.x) < 700 && Math.abs(Z - eye.z) < 700) near.set(car.subarray(c, c + 4), k++ * 4);
    }
    b.instanceCount = k; body.visible = k > 0; if (k) slot.needsUpdate = true;
  } };
}

// ---- boats -----------------------------------------------------------------------------------------
export function buildBoats(scene, rows) {
  const p = [], part = [], x = [], ring = (y, w, s, bow) => [[-.5, y, -.42 * w], [.05, y, -.5 * w], [.5 * bow, y, 0], [.05, y, .5 * w], [-.5, y, .42 * w]].map(([a, b, c]) => { p.push(a, b, c); part.push(s); return p.length / 3 - 1; });
  const low = ring(-.02, .72, 0, .86), high = ring(1, 1, 0, 1), deck = ring(1, .96, 1, .97);
  for (let i = 0; i < 5; i++) { const j = (i + 1) % 5; x.push(low[i], high[i], high[j], low[i], high[j], low[j]); } for (let i = 1; i < 4; i++) x.push(deck[0], deck[i + 1], deck[i]);
  const block = (a, d, w, y0, y1, s) => { const k = p.length / 3; for (const [X, Y, Z] of [[a, y0, -w], [d, y0, -w], [d, y0, w], [a, y0, w], [a, y1, -w], [d, y1, -w], [d, y1, w], [a, y1, w]]) { p.push(X, Y, Z); part.push(s); } for (const [i, j, m, l] of [[0, 4, 5, 1], [1, 5, 6, 2], [2, 6, 7, 3], [3, 7, 4, 0], [4, 7, 6, 5]]) x.push(k + i, k + j, k + m, k + i, k + m, k + l); };
  block(-.18, .20, .30, 1, 2.1, 2); block(.02, .035, .012, 1, 2, 3);
  const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('part', new THREE.Float32BufferAttribute(part, 1)); g.setIndex(x);
  const n = rows.x.length, seat = new Float32Array(n * 4), size = new Float32Array(n * 4); for (let i = 0; i < n; i++) { seat.set([rows.x[i], rows.z[i], rows.heading[i], rows.seed[i] / 65535], i * 4); size.set([rows.length[i], rows.beam[i], rows.mast[i], rows.kind[i]], i * 4); }
  inst(g, 'seat', seat, 4); inst(g, 'size', size, 4); g.instanceCount = n;
  const mesh = add(scene, g, material({ side: THREE.DoubleSide, vertexShader: `attribute float part;attribute vec4 seat,size;varying vec3 wp;varying vec3 t;uniform float time;
void main(){float board=size.w>2.5?9.:.55+size.x*.055;vec3 o=position*vec3(size.x,board,size.y);if(part==2.&&size.w>2.5)o.y=board+(position.y-1.)*11.;
 if(part==3.){o.y=board+(position.y-1.)*size.z;o.xz=(position.xz-vec2(.0275,0.))*vec2(6.,6.)*max(1.,distance(vec3(seat.x,SEAY,seat.y),cameraPosition)*.0055)+vec2(.03*size.x,0.);if(size.z<.5)o*=0.;}
 float roll=.03*sin(time*1.1+seat.w*40.);o.z+=o.y*roll;vec2 w=vec2(cos(seat.z),sin(seat.z));wp=vec3(seat.x+w.x*o.x-w.y*o.z,SEAY+o.y+.05*sin(time*.9+seat.w*60.),seat.y+w.y*o.x+w.x*o.z);t=vec3(part,seat.w,size.w);
 gl_Position=distance(wp,cameraPosition)>5200.?vec4(2.,2.,2.,1.):projectionMatrix*viewMatrix*vec4(wp,1.);}`.replaceAll('SEAY', SEA.toFixed(1)),
    fragmentShader: 'varying vec3 wp;varying vec3 t;void main(){vec3 n=normalize(cross(dFdx(wp),dFdy(wp)));if(dot(n,cameraPosition-wp)<0.)n=-n;vec3 c=t.x<.5?(t.y<.72?vec3(.55,.56,.56):t.y<.86?vec3(.05,.08,.16):vec3(.16,.05,.04)):t.x<1.5?vec3(.34,.31,.26):t.x<2.5?vec3(.50):vec3(.30);if(t.x==2.&&n.y<.6)c*=.45;DayLight day=dayLight(c,n,n,normalize(cameraPosition-wp),.4,0.,1.);gl_FragColor=sent(day.diffuse+day.specular,vec3(0.),wp);}' }), 3.5);
  return { mesh, update(eye) { mesh.visible = eye.y < 1500; } };
}
