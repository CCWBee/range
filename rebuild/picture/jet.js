// The aircraft: its skin, its moving parts, its levels of detail and its flames.
import * as THREE from '../../vendor/three.module.js';
import { GLOWING, material, shared } from './glsl.js';
import { COVER, inCloud } from './clouds.js';
import { loadKit } from './models.js';
export { loadKit };
import { MOUNTS } from './mounts.js';

const V3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), clamp = THREE.MathUtils.clamp, smooth = THREE.MathUtils.smoothstep;

// ---- its surface -----------------------------------------------------------------------------------
const HULL_VERTEX = `
attribute vec3 color;varying vec3 wp,lp,ln,shade;varying vec2 uvp;
void main(){vec4 w=modelMatrix*vec4(position,1.);wp=w.xyz;lp=position;ln=normal;shade=color;uvp=uv;gl_Position=projectionMatrix*viewMatrix*w;}`;
const HULL_FRAGMENT = `
varying vec3 wp,lp,ln,shade;varying vec2 uvp;
uniform mat4 modelMatrix;uniform vec3 base;uniform float metal,rough,power,craft,opacity;uniform sampler2D paint,bent,worn,glow;
void main(){
 vec3 n=normalize(ln),V=normalize(wp-cameraPosition),c=base;float ao=1.,ro=rough,bare=metal;
#ifdef PAINTED
 // The way the picture runs over the skin is read off the screen, in the part's own space, where the numbers are small.
 vec3 e1=dFdx(lp),e2=dFdy(lp),x1=cross(e2,n),x2=cross(n,e1);vec2 a=dFdx(uvp),b=dFdy(uvp);vec3 along=x1*a.x+x2*b.x,down=x1*a.y+x2*b.y;
 vec2 lean=texture2D(bent,uvp).rg*2.-1.;float reach=inversesqrt(max(1e-20,max(dot(along,along),dot(down,down))));
 vec4 skin=texture2D(paint,uvp),wear=texture2D(worn,uvp);
 n=normalize((along*lean.x-down*lean.y)*reach*BEND+n*sqrt(max(.05,1.-dot(lean,lean))));
 ao=wear.r;ro=wear.g;bare=wear.b;
 // The paint is painted a mid grey. At this dusk it is wanted paler and bluer, and what is lettered on it faded towards it; bare metal is left.
 vec3 coat=lin(skin.rgb);coat=mix(mix(vec3(dot(coat,vec3(.25,.6,.15))),coat,.42)*vec3(1.60,1.79,2.03),coat,smoothstep(.2,.7,bare));coat/=1.+1.1*max(0.,coat.g-.39);
 c*=coat*shade;
#endif
 mat3 turn=mat3(modelMatrix);vec3 N=normalize(turn*n),G=normalize(turn*ln),R=reflect(V,N);
 float open_=ao*ao,facing=sat(-dot(V,N)),hollow=mix(.25,1.,open_);
#ifdef GLASS
 // Its own faint tint, and the sky in it: the more it is seen along itself the more sky and the less cockpit.
 DayLight pane=dayLight(c,N,G,-V,ro,0.,1.);float cover=mix(opacity,1.,pow(1.-facing,4.)*.8);
 gl_FragColor=vec4(sent(pane.diffuse*opacity+pane.specular,vec3(0.),wp).rgb,cover);
#endif
#ifndef GLASS
 DayLight day=dayLight(min(c,vec3(.95)),N,G,-V,ro,bare,mix(.16,1.,open_));
 // The aircraft is what the eye is on: more of the day is let fall on it than on the ground, mostly from the two openings in
 // the cloud, so the side that looks to neither stays dark; and a little greyer than the sky sends it.
 const vec3 EAST=vec3(.386,.309,-.869),WEST=vec3(-.904,.309,.294);
 float e=sat(dot(N,EAST)*.8+.2),w=sat(dot(N,WEST)*.8+.2);
 vec3 falls=fill(N)*.80+.72*(skyAt(normalize(vec3(EAST.x,.045,EAST.z)),6.2)*e*e*1.05+skyAt(normalize(vec3(WEST.x,.045,WEST.z)),6.2)*w*w*.70);
 falls*=mix(.16,1.,open_)*(1.+1.05*sat(.35+.75*N.y));falls=mix(vec3(dot(falls,vec3(.25,.6,.15)))*vec3(.82,.93,1.12),falls,.26);
 // A bomb let go is small and dark, and is told from the ground by its lit top, black belly and pale nose. The aircraft itself
 // takes less of the day up among the cloud than low down in front of the openings.
 if(craft<.9){falls*=mix(.26,2.9,smoothstep(-.25,.85,N.y));c=mix(c,vec3(.34,.33,.29),(1.-smoothstep(-1.02,-.98,lp.z))*.9);}
 else falls*=mix(1.,.66,smoothstep(450.,850.,wp.y));
 vec3 o=min(c,vec3(.95))*falls*(1.-bare*.75)+day.specular*(1.+.9*bare),own=vec3(0.);
#ifdef PAINTED
 // Matt paint has a broad sheen, widest where it looks towards an opening.
 vec3 wide=skyAt(normalize(vec3(R.x,abs(R.y)*.55+.03,R.z)),5.6);wide=mix(vec3(dot(wide,vec3(.25,.6,.15))),wide,.6)*vec3(.92,.98,1.06);
 o+=wide*(.05+.50*pow(1.-facing,2.4))*(1.25-.75*ro)*smoothstep(-.5,.2,N.y+.3)*.65*ro*hollow*(1.-bare);
#endif
#ifdef BURNER
 // The inside of the pipe, lit by its own picture. Held to a few times white, so that its edge still blends over its samples.
 own=lin(texture2D(glow,uvp).rgb)*7.*power*power;own/=1.+.22*max(own.r,max(own.g,own.b));
#endif
 gl_FragColor=sent(o,own,wp);
#endif
}`;

function hull({ colour = [1, 1, 1], metal = 0, rough = 1, skin = null, burner = false, opacity = 1, craft = 1 }) {
  const glass = opacity < 1;
  return material({
    side: THREE.FrontSide, defines: { BEND: '1.', ...(skin && !glass ? { PAINTED: 1 } : {}), ...(burner ? { BURNER: 1 } : {}), ...(glass ? { GLASS: 1 } : {}) },
    vertexShader: HULL_VERTEX, fragmentShader: HULL_FRAGMENT, transparent: glass, depthWrite: !glass,
    ...(glass ? { blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor } : {}),
    uniforms: {
      base: { value: V3(...colour) }, metal: { value: metal }, rough: { value: rough }, power: { value: 0 }, craft: { value: craft }, opacity: { value: opacity },
      paint: { value: skin?.paint ?? null }, bent: { value: skin?.bent ?? null }, worn: { value: skin?.worn ?? null }, glow: { value: skin?.glow ?? null },
    },
  });
}

// ---- its files -------------------------------------------------------------------------------------
// `picture` fetches one picture and sends it to the card. A phone takes the half-size ones and never the nearest level.
export async function loadJet(base, picture, { phone = false } = {}) {
  const store = new URL('../../assets/typhoon/', import.meta.url).href, half = phone ? '_half' : '';
  const [kit, near, paint, bent, worn, glow] = await Promise.all([
    loadKit(base, 'jet'), phone ? null : loadKit(base, 'jet_near'),
    // It has been raining, so the wet set. Two numbers are enough for the way the skin leans.
    picture(`${base}jet_paint${half}.webp`), picture(`${store}typhoon_normal${half}.webp`, { two: true }), picture(`${store}typhoon_orm_wet${half}.webp`), picture(`${store}typhoon_glow.webp`),
  ]);
  if (near) Object.assign(kit.parts, near.parts);
  return { kit, skin: { paint, bent, worn, glow } };
}

// ---- its flames ------------------------------------------------------------------------------------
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

export const LEVELS = ['near', 'mid', 'far'], PREFIX = { near: '', mid: 'mid_', far: 'far_' };
// How wide a pixel may be at the aircraft, in metres, before the next level takes over, and by how much it has to pass that.
const WIDE = [.032, .11], SLACK = .12, LEGS = ['jet_gear_nose', 'jet_gear_main_l', 'jet_gear_main_r'];
const share = ([from, to], x) => clamp((x - from) / (to - from), 0, 1);

export class Jet {
  // Its solid parts go into `scene` and its flames into `air`, which is drawn after the cloud.
  constructor(scene, air, { kit, skin }) {
    this.root = new THREE.Group(); scene.add(this.root); this.fire = new THREE.Group(); air.add(this.fire);
    this.kit = kit; this.pipes = []; this.shown = null; this.slat = 0; this.levels = {};
    const cache = {}, pick = (m) => {
      const d = kit.materials[m]; if (cache[m]) return cache[m];
      const made = cache[m] = hull({ colour: d.c, metal: d.m, rough: d.r, opacity: d.o, skin: /typhoon/.test(m) ? skin : null, burner: m === 'typhoon_burner' });
      if (m === 'typhoon_burner') this.pipes.push(made); return made;
    };
    const assemble = (name, choose = pick) => { const g = new THREE.Group(); g.name = name; for (const p of kit.parts[name] || []) { const m = new THREE.Mesh(p.geometry, choose(p.material)); m.renderOrder = 1; m.name = p.material; m.userData.shut = p.shut; g.add(m); } return g; };
    this.stores = MOUNTS.bombs.map((p) => { const g = new THREE.Group(); g.position.set(...p); this.root.add(g); return g; });
    const rails = MOUNTS.missiles.map((p) => { const g = new THREE.Group(); g.position.set(...p); this.root.add(g); return g; });
    for (const level of LEVELS) {
      const pre = PREFIX[level]; if (!kit.parts[pre + 'bomb']) continue;
      const body = new THREE.Group(), hinges = {}, morphs = [], legs = [], drawn = [body]; body.name = level; this.root.add(body);
      const names = level === 'far' ? ['jet_far'] : Object.keys(kit.parts).filter((n) => n.startsWith(pre + 'jet_') && n !== 'jet_far');
      // What hangs on a leg comes after the legs.
      for (const name of names.sort((a, b) => !!kit.pivots[a]?.parent - !!kit.pivots[b]?.parent)) {
        const part = assemble(name), pivot = kit.pivots[name], bare = name.slice(level === 'far' ? 0 : pre.length);
        for (const m of part.children) if (m.userData.shut) morphs.push({ geometry: m.geometry, open: m.geometry.attributes.position.array.slice(), shut: m.userData.shut, at: 0 });
        if (!pivot) { body.add(part); continue; }
        const hinge = new THREE.Group(), on = pivot.parent && hinges[pivot.parent.slice(pre.length)], at = V3(...pivot.point); if (on) at.sub(V3(...kit.pivots[pivot.parent].point));
        hinge.position.copy(at); hinge.add(part); (on ? on.hinge : body).add(hinge); hinges[bare] = { hinge, axis: V3(...pivot.axis).normalize(), range: pivot.range };
        if (LEGS.includes(bare)) legs[LEGS.indexOf(bare)] = { travel: 0, parts: part.children.map((m) => ({ geometry: m.geometry, long: m.geometry.attributes.position.array.slice() })) };
      }
      this.stores.forEach((g) => { const b = assemble(pre + 'bomb'); g.add(b); drawn.push(b); }); rails.forEach((g) => { const b = assemble(pre + 'asraam'); g.add(b); drawn.push(b); });
      this.levels[level] = { body, hinges, morphs, legs, drawn };
    }
    this.show(this.levels.near ? 'near' : 'mid');
    const bomb = {}; this.loose = assemble(this.levels.near ? 'bomb' : 'mid_bomb', (m) => bomb[m] ||= hull({ colour: [.21, .21, .19], skin, craft: .7 })); this.loose.visible = false; scene.add(this.loose);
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

  // Draws one level and hides the others.
  show(level) { if (this.shown === level) return; this.shown = level; for (const [n, l] of Object.entries(this.levels)) for (const o of l.drawn) o.visible = n === level; }

  // The level for a pixel so many metres wide at the aircraft. The furthest has its wheels folded into it and no fire in its pipes.
  choose(wide, whole) {
    const have = LEVELS.filter((n) => this.levels[n] && !(n === 'far' && whole)), now = LEVELS.indexOf(this.shown);
    let k = 0; for (const [i, w] of WIDE.entries()) if (wide > w * (now > i ? 1 - SLACK : 1 + SLACK)) k = i + 1;
    return have.find((n) => LEVELS.indexOf(n) >= k) || have.at(-1);
  }

  update(flight, dt = 0, camera = null) {
    this.root.position.copy(flight.position); this.root.quaternion.copy(flight.attitude);
    this.fire.position.copy(this.root.position); this.fire.quaternion.copy(this.root.quaternion); this.fire.visible = this.root.visible;
    const s = flight.surfaces, gear = flight.gearPosition, { travel } = this.kit, legs = share(travel.legs, gear), doors = share(travel.doors, gear);
    if (camera && !this.held) this.show(this.choose(camera.position.distanceTo(this.root.position) * shared.pixel.value, gear > .002 || flight.reheat > .02 || flight.spool > .52));
    // The slats come out as the wing is asked for more: slow with the wheels down, or pulling hard.
    const slow = flight.onGround ? 0 : gear * .5, want = Math.max(slow, smooth(flight.alpha, .14, .26)); this.slat = dt > 0 ? this.slat + clamp(want - this.slat, -dt * .9, dt * .9) : want;
    // The rudder's axis stands up, so a positive turn takes its trailing edge to the right; the flight's own count is to the left.
    const turns = { jet_canard_l: s.canardL, jet_canard_r: s.canardR, jet_elevon_l: s.elevonL, jet_elevon_r: s.elevonR, jet_rudder: -s.rudder, jet_airbrake: s.airbrake * .9, jet_slat_l: this.slat * .42, jet_slat_r: this.slat * .42 };
    const now = this.levels[this.shown];
    for (const [name, h] of Object.entries(now.hinges)) {
      if (/nozzle/.test(name)) continue;
      // A stowed leg stays drawn: the panel that closes the wing under it is part of it.
      const part = /gear|door_side/.test(name) ? legs : doors;
      h.hinge.quaternion.setFromAxisAngle(h.axis, name in turns ? turns[name] : h.range[0] + (h.range[1] - h.range[0]) * part);
    }
    // The petals close by moving every corner between its two places, and a strut slides up into its own sleeve with the wheel
    // left round. Both are written into the shape itself, so whatever else draws it draws the same shape.
    const shut = Math.round((1 - s.nozzle) * 200) / 200;
    for (const m of now.morphs) if (m.at !== shut) { m.at = shut; const p = m.geometry.attributes.position; for (let i = 0; i < p.array.length; i++) p.array[i] = m.open[i] + (m.shut[i] - m.open[i]) * shut; p.needsUpdate = true; }
    now.legs.forEach((leg, i) => {
      const up = clamp(flight.legs[i].compression * .35, 0, .35); if (Math.abs(up - leg.travel) < .001 && (up || !leg.travel)) return; leg.travel = up;
      for (const { geometry, long } of leg.parts) { const p = geometry.attributes.position; for (let v = 1; v < long.length; v += 3) p.array[v] = long[v] + up * smooth(-long[v], .30, .95); p.needsUpdate = true; }
    });
    const power = flight.crashed ? 0 : flight.reheat, warm = Math.max(power, clamp(flight.spool - .5, 0, 1) * .22);
    for (const m of this.pipes) m.uniforms.power.value = warm;
    for (const m of this.plumes) { m.visible = power > .02; m.material.uniforms.power.value = power; m.scale.set(1, 1, m.material.uniforms.long_.value = 8.5 * (.7 + .3 * power)); }
  }
}
