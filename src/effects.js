// RANGE effects: what is dropped and its impact craters, the gun and its tracers, explosions and the smoke
// that follows them, wheel spray and tyre smoke, and the range targets and their wrecks.
//
// Everything that can be many at once is one instanced billboard mesh with a per-instance alpha,
// so a busy frame still costs one draw call per effect class.
import * as THREE from '../vendor/three.module.js';
import { terrainHeight, groundHeight, MAX_GROUND } from '../physics.js';
import { NOISE_GLSL } from './noise.js';
import { JERSEY } from './jersey.js';
import { inject } from './loader.js';
import { BRIMSTONE, brimstoneStep, carry, leaveBy, proximityPass } from './engagement.js';
import { Convoy } from './convoy.js';
import { STORES, blastDamage, targetRadius } from './damage.js';

const V3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const clamp = THREE.MathUtils.clamp;
const lerp = THREE.MathUtils.lerp;
// A constant read-only lerp target for the smoke drift, hoisted out of the per-particle step so the
// smoke pool does not allocate a Vector3 per particle per frame.
const SMOKE_DRIFT = new THREE.Vector3(2, 4, 1);

const between = ([low, high]) => low + Math.random() * (high - low);
const STILL = new THREE.Vector3(), _from = new THREE.Vector3(), _ahead = new THREE.Vector3();
// Where a range vehicle and the ship burn, from their own centres, and how large the flames are.
const VEHICLE_FIRE = { flame: .55, fires: [[0, 1.6, 0], [.6, 1.2, 1.6], [-.5, 1.3, -1.5]] };
const SHIP_FIRE = { flame: 1.5, fires: [[0, 1, -14], [1, 1, 1], [0, 6, 16]] };

// Seconds from the last of the heavy stores going to the racks being full again.
export const STORE_RELOAD = 25;
// Seconds between one missile of a salvo leaving and the next.
const RIPPLE = .06;

export const RANGE_PADS = [[-950, -3900], [-1090, -4050], [-800, -4170], [-1040, -4300], [-1220, -4190], [-860, -4430]];

const BILLBOARD_VERTEX = `
attribute float alpha;
varying vec2 uvp;
varying float vAlpha;
void main(){
 uvp=position.xy+.5;
 vec4 centre=modelViewMatrix*instanceMatrix*vec4(0.,0.,0.,1.);
 vec2 size=vec2(instanceMatrix[0].x,instanceMatrix[1].y);
 // A sprite the camera is about to pass through thins out instead of filling the picture.
 vAlpha=alpha*smoothstep(.3,1.1,-centre.z/max(size.x,size.y));
 vec2 corner=position.xy*size;
 // A streak lies along its own velocity, which it carries in the matrix's third column; every other sprite stands upright.
 vec2 along=(modelViewMatrix*vec4(instanceMatrix[2].xyz,0.)).xy;float moving=length(along);
 if(moving>.01){along/=moving;corner=vec2(along.y,-along.x)*corner.x+along*corner.y;}
 gl_Position=projectionMatrix*(centre+vec4(corner,0.,0.));
}`;

// A pool of billboarded sprites, drawn in one call, with a soft noisy edge.
class SpritePool {
  constructor(scene, quadGeometry, count, fragment, options = {}) {
    this.count = count;
    this.live = [];
    this.alpha = new Float32Array(count);
    const geometry = quadGeometry.clone();
    geometry.setAttribute('alpha', new THREE.InstancedBufferAttribute(this.alpha, 1));
    this.material = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide,
      blending: options.flame ? THREE.CustomBlending : options.additive ? THREE.AdditiveBlending : THREE.NormalBlending,
      // Flame covers part of what is behind it as well as adding its light: added alone it turned pink and white on a bright sky.
      ...(options.flame && { blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor }),
      uniforms: { tint: { value: new THREE.Color(options.tint || 0xffffff) } },
      vertexShader: BILLBOARD_VERTEX, fragmentShader: fragment,
    });
    this.mesh = new THREE.InstancedMesh(geometry, this.material, count);
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
    this.matrix = new THREE.Matrix4();
    scene.add(this.mesh);
  }

  // A full pool gives up its faintest sprite: dropping the new one instead left a kill without its smoke whenever
  // something else had been burning for a while.
  spawn(particle) {
    if (this.live.length < this.count) { this.live.push(particle); return; }
    let faintest = 0;
    for (let i = 1; i < this.live.length; i++) if (this.live[i].alpha < this.live[faintest].alpha) faintest = i;
    this.live[faintest] = this.live[this.live.length - 1];
    this.live[this.live.length - 1] = particle;
  }

  clear() { this.live.length = 0; this.mesh.count = 0; }

  // step(particle, dt) returns false when the particle is done.
  update(dt, step) {
    const was = this.mesh.count;
    for (let i = this.live.length - 1; i >= 0; i--) {
      if (!step(this.live[i], dt)) this.live.splice(i, 1);
    }
    const n = Math.min(this.live.length, this.count);
    for (let i = 0; i < n; i++) {
      const p = this.live[i];
      this.matrix.makeScale(p.size * (p.width || 1), p.size, 1);
      this.matrix.setPosition(p.position.x, p.position.y, p.position.z);
      const e = this.matrix.elements, streak = p.streak ? p.velocity : STILL;
      e[8] = streak.x; e[9] = streak.y; e[10] = streak.z;
      this.mesh.setMatrixAt(i, this.matrix);
      this.alpha[i] = p.rise ? p.alpha * p.shown : p.alpha;
    }
    this.mesh.count = n;
    // An empty pool neither draws nor uploads: it still bound its program every frame before, and
    // re-sent its whole instance buffer. Upload only while something is, or has just stopped being,
    // alive, so the last frame's instances are cleared.
    this.mesh.visible = n > 0;
    if (n > 0 || was > 0) {
      this.mesh.instanceMatrix.needsUpdate = true;
      this.mesh.geometry.attributes.alpha.needsUpdate = true;
    }
  }
}

export class Effects {
  // options.tier: 'mobile' keeps three of the sprite noise's five octaves and one blast light.
  constructor(library, scene, quadGeometry, audio, options = {}) {
    this.tier = options.tier || 'desktop';
    this.library = library;
    this.scene = scene;
    this.quadGeometry = quadGeometry;
    this.audio = audio;
    this.bombs = [];
    // Those of a salvo still on the racks, the count of presses, and the press whose launch was last heard.
    this.leaving = []; this.volleys = 0; this.lit = 0; this.rack = null;
    this.shots = [];
    this.blasts = [];
    this.pits = [];
    this.targets = [];
    this.killEvents = [];
    this.hitFlash = 0;
    this.rangeHit = 0;
    this.craterCount = 0;

    this.buildTargets();
    this.buildTracers();
    this.convoy = new Convoy(this.targets);
    this.buildCraters();
    // Smoke, spray, fire and dust ran a five-octave fbm per fragment, layered deep in a smoke column.
    // The phone keeps the same fbm's first three octaves, rotation and all, rescaled to its range:
    // the two dropped octaves are finer than a pixel at sprite size. (Two taps of unrotated value
    // noise were tried first and drew the lattice as visible squares.) The define gets a line of
    // its own: SPRITE_NOISE follows a declaration on the same line.
    const SPRITE_NOISE = `${this.tier === 'mobile' ? '\n#define SPRITE_LO\n' : ''}${NOISE_GLSL}
float spriteNoise(vec2 p){
#ifdef SPRITE_LO
 float f=0.;float a=.5;for(int i=0;i<3;i++){f+=a*noise(p);p=mat2(1.6,1.2,-1.2,1.6)*p+13.4;a*=.5;}
 return f*1.1071; // .96875/.875, the five-octave sum over the three-octave one
#else
 return fbm(p);
#endif
}`;
    this.smoke = new SpritePool(scene, quadGeometry, this.tier === 'mobile' ? 280 : 420, `
varying vec2 uvp;varying float vAlpha;uniform vec3 tint;${SPRITE_NOISE}
void main(){
 float d=length(uvp-.5)*2.;
 float n=spriteNoise(uvp*8.);
 float a=smoothstep(.96,.18,d+n*.25)*smoothstep(.22,.6,n)*vAlpha;
 vec3 shade=mix(vec3(.012,.014,.018),vec3(.12,.13,.14),uvp.y*.65+n*.4);
 gl_FragColor=vec4(shade,a);
}`, { tint: 0x30383d });
    this.spray = new SpritePool(scene, quadGeometry, 160, `
varying vec2 uvp;varying float vAlpha;uniform vec3 tint;${SPRITE_NOISE}
void main(){
 float d=length(uvp-.5)*2.;
 float n=spriteNoise(uvp*6.+.5);
 // An alpha over one is thick white water: solid, and as much brighter than the haze this pool otherwise draws.
 gl_FragColor=vec4(tint*(.8+n*.5)*max(1.,vAlpha),min(1.,smoothstep(1.,.05,d)*(.35+n*.65)*vAlpha));
}`, { tint: 0x9aa6ab });
    this.fire = new SpritePool(scene,quadGeometry,192,`
varying vec2 uvp;varying float vAlpha;uniform vec3 tint;${SPRITE_NOISE}
void main(){vec2 q=(uvp-.5)*2.;float n=spriteNoise(uvp*11.+vAlpha*1.5);
 float edge=1.-length(q);float a=smoothstep(.03,.45,edge)*smoothstep(.25,.63,n)*vAlpha;
 vec3 c=mix(vec3(1.1,.09,.01),vec3(3.8,1.2,.17),smoothstep(.46,.8,n)*vAlpha);
 gl_FragColor=vec4(c*a,a*.95);}`,{flame:true});
    this.rocketGlow=new SpritePool(scene,quadGeometry,48,`
varying vec2 uvp;varying float vAlpha;
void main(){float r=length((uvp-.5)*2.);float core=exp(-r*r*18.);
 gl_FragColor=vec4(mix(vec3(3.,.75,.12),vec3(7.,5.,2.8),core),pow(max(0.,1.-r),2.)*vAlpha);}`,{additive:true});
    this.sparks = new SpritePool(scene,quadGeometry,400,`
varying vec2 uvp;varying float vAlpha;uniform vec3 tint;
void main(){vec2 q=abs(uvp-.5)*2.;float a=pow(max(0.,1.-q.x),2.)*max(0.,1.-q.y)*vAlpha;
 gl_FragColor=vec4(vec3(5.,1.6,.23),a);}`,{additive:true});
    this.dust = new SpritePool(scene,quadGeometry,160,`
varying vec2 uvp;varying float vAlpha;uniform vec3 tint;${SPRITE_NOISE}
void main(){float n=spriteNoise(uvp*8.);float d=length((uvp-.5)*2.);
 gl_FragColor=vec4(mix(vec3(.09,.08,.065),vec3(.28,.27,.23),uvp.y+n*.2),smoothstep(1.,.1,d+n*.18)*vAlpha);}`);
    // Keep the light count fixed so detonations never recompile scene materials. Every lit fragment
    // pays for each point light even at intensity zero, so the phone keeps one.
    this.blastLights=Array.from({length:this.tier==='mobile'?1:2},()=>{const l=new THREE.PointLight(0xff963d,0,150,2);scene.add(l);return l;});
    this.debris=[];
    this.smokeShadow=this.buildSmokeShadow();
  }

  buildTargets() {
    if (!this.library.has('target')) return;
    for (const [x, z] of RANGE_PADS) {
      const mesh = this.library.asset('target');
      mesh.position.set(x, terrainHeight(x, z), z);
      mesh.rotation.y = Math.sin(x) * 0.7;
      mesh.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
      this.scene.add(mesh);
      this.targets.push({ mesh, position: mesh.position.clone(), hp: 3, destroyed: false, wreck: null });
    }
  }

  buildTracers() {
    if(this.library.has('practice_ship')) {
      const mesh=this.library.asset('practice_ship');mesh.position.set(4400,JERSEY.seaLevel,-4300);
      mesh.traverse(o=>{if(o.isMesh){o.castShadow=true;o.receiveShadow=true;}});this.scene.add(mesh);
      this.targets.push({mesh,position:mesh.position.clone().add(V3(0,4,0)),home:mesh.position.clone(),name:'PRACTICE COASTER',ship:true,hp:12,maxHp:12,destroyed:false,wreck:null});
    }
    const geometry = new THREE.CylinderGeometry(0.16, 0.16, 9, 6);
    this.tracerMesh = new THREE.InstancedMesh(
      geometry, new THREE.MeshBasicMaterial({ color: 0xffe7a1, toneMapped: false, transparent: true, opacity: 0.95, depthWrite: false }), 64);
    this.tracerMesh.frustumCulled = false;
    this.tracerMesh.count = 0;
    this.scene.add(this.tracerMesh);
  }

  // Craters left by bomb impacts. They stay for the rest of the sortie.
  buildCraters() {
    const geometry = new THREE.PlaneGeometry(1, 1);
    geometry.rotateX(-Math.PI / 2);
    const material = new THREE.MeshBasicMaterial({
      color: 0x1a1613, transparent: true, opacity: 0.85, depthWrite: false,
      polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3,
    });
    material.onBeforeCompile = (shader) => {
      shader.vertexShader = inject(shader.vertexShader, [
        ['#include <common>', '#include <common>\nvarying vec2 uvp;'],
        ['#include <begin_vertex>', '#include <begin_vertex>\nuvp=position.xz+.5;'],
      ], 'crater vertex shader');
      shader.fragmentShader = inject(shader.fragmentShader, [
        ['#include <common>', '#include <common>\nvarying vec2 uvp;'],
        ['#include <dithering_fragment>', '#include <dithering_fragment>\ngl_FragColor.a*=smoothstep(1.,.35,length(uvp-.5)*2.);'],
      ], 'crater fragment shader');
    };
    this.craterMesh = new THREE.InstancedMesh(geometry, material, 32);
    this.craterMesh.frustumCulled = false;
    this.craterMesh.count = 0;
    this.scene.add(this.craterMesh);
  }

  addCrater(position, size) {
    this.pits.push({ position: position.clone(), size });
    // No crater on water: the sea bed is below a surface that writes no depth, so a disc there
    // showed through the sea as a permanent dark blot.
    if (this.craterCount >= 32 || terrainHeight(position.x, position.z) < JERSEY.seaLevel + 0.2) return;
    const matrix = new THREE.Matrix4();
    matrix.makeScale(size, 1, size);
    matrix.setPosition(position.x, terrainHeight(position.x, position.z) + 0.05, position.z);
    this.craterMesh.setMatrixAt(this.craterCount, matrix);
    this.craterCount++;
    this.craterMesh.count = this.craterCount;
    this.craterMesh.instanceMatrix.needsUpdate = true;
  }

  buildSmokeShadow(){
    const g=this.quadGeometry.clone();g.rotateX(-Math.PI/2);
    const material=new THREE.ShaderMaterial({transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-3,polygonOffsetUnits:-3,
      vertexShader:'varying vec2 uvp;void main(){uvp=position.xz+.5;gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);}',
      fragmentShader:'varying vec2 uvp;void main(){float a=pow(max(0.,1.-length((uvp-.5)*2.)),1.7);gl_FragColor=vec4(.015,.02,.027,a*.26);}'});
    const mesh=new THREE.InstancedMesh(g,material,12);mesh.count=0;mesh.frustumCulled=false;this.scene.add(mesh);return mesh;
  }

  // `share` is how much of the velocity of what they came off the sparks keep.
  sparksAt(position,inherited=V3(),count=26,share=.15){
    for(let i=0;i<count;i++)this.sparks.spawn({position:position.clone(),velocity:V3((Math.random()-.5)*45,8+Math.random()*30,(Math.random()-.5)*45).addScaledVector(inherited,share),size:1.3+Math.random()*2,width:.08,streak:true,alpha:1,life:.4+Math.random()*1.4});
  }

  // `size` is how large the motor is beside the air-to-air missile's.
  missileLaunch(position,velocity,forward,size=1,loud=1) {
    // Ignition is visible from the aircraft camera even before the missile clears the wing.
    this.audio?.missileLaunch?.(loud);
    const nozzle=position.clone().addScaledVector(forward,-1.45*size);
    this.rocketGlow.spawn({position:nozzle,velocity:velocity.clone().addScaledVector(forward,-35),size:2.1*size,alpha:1,life:.18});
    this.launchGlow={position:position.clone(),age:0};
    for(let i=0;i<7;i++)this.spray.spawn({position:nozzle.clone().addScaledVector(forward,-i*.6),
      velocity:velocity.clone().multiplyScalar(.12),size:(1.1+i*.28)*size,alpha:.62,life:.7+i*.12});
  }

  missilePlume(m,dt,size=1,smoky=false) {
    // Sample along the path, rather than leaving isolated puffs at low phone frame rates.
    const forward=m.velocity.clone().normalize();
    while(m.trail>=.025){
      m.trail-=.025;
      const nozzle=m.position.clone().addScaledVector(m.velocity,-m.trail).addScaledVector(forward,-1.45*size);
      this.spray.spawn({position:nozzle.clone(),velocity:V3(1,1,0),size:(smoky ? 1.85 : 1.5)*size,alpha:smoky ? .76 : .62,life:2});
      this.rocketGlow.spawn({position:nozzle,velocity:m.velocity.clone().multiplyScalar(.75),size:1.7*size,alpha:.9,life:.075});
    }
  }

  // `inherited` is the velocity of what blew up: the flash, the fire and the smoke set off with it and fall behind.
  explosion(position, strength = 1, inherited = V3()) {
    const ground=groundHeight(position.x,position.z),water=ground<JERSEY.seaLevel;
    const near=position.y-Math.max(ground,JERSEY.seaLevel)<12,surface=near&&!water;
    this.blasts.push({position:position.clone(),age:0,strength,velocity:inherited.clone()});
    // Near the ground the flash stands on it, or the ground would cut it off along a line.
    const flash=position.clone();if(surface)flash.y=Math.max(flash.y,ground+24*strength*.42);
    this.rocketGlow.spawn({position:flash,velocity:inherited.clone(),size:24*strength,alpha:1,life:.09});
    if(near&&water)this.splash(position,strength);
    this.hitFlash = 0.18;
    if (this.audio) this.audio.burst();
    this.sparksAt(position,inherited,Math.round(26*strength),.8);
    // Water smothers most of the fire.
    const heat=near&&water?.6:1;
    for(let i=0;i<16;i++){
      const a=Math.random()*Math.PI*2,r=Math.random()*8*strength;
      if(heat===1||i<8)
      this.fire.spawn({position:position.clone().add(V3(Math.cos(a)*r,Math.random()*7,Math.sin(a)*r)),velocity:V3(Math.cos(a)*7,8+Math.random()*18,Math.sin(a)*7).add(inherited),size:(8+Math.random()*10)*strength*heat,alpha:1,life:.3+Math.random()*.6,drag:.3,floor:surface?ground:undefined});
      if(surface)this.dust.spawn({position:V3(position.x+Math.cos(a)*9*strength,ground+.4,position.z+Math.sin(a)*9*strength),velocity:V3(Math.cos(a)*(15+Math.random()*25),1+Math.random()*5,Math.sin(a)*(15+Math.random()*25)),size:5+Math.random()*8,width:1.6,alpha:.55,life:3+Math.random()*3,floor:ground});
    }
    // The slower fire inside the burst reddens as the smoke comes through it.
    for(let i=0;i<8*heat;i++){
      const a=Math.random()*Math.PI*2,r=Math.random()*5*strength;
      this.fire.spawn({position:position.clone().add(V3(Math.cos(a)*r,Math.random()*5,Math.sin(a)*r)),velocity:V3(Math.cos(a)*4,4+Math.random()*9,Math.sin(a)*4).add(inherited),size:(6+Math.random()*5)*strength*heat,alpha:.8,life:.8+Math.random()*.8,cool:1.7,drag:.3,floor:surface?ground:undefined});
    }
    const spread=Math.max(.6,strength);
    for (let i = 0; i < 18; i++) {
      this.smoke.spawn({
        position: position.clone().add(V3((Math.random() - 0.5) * 10 * spread, Math.random() * 9 + 2, (Math.random() - 0.5) * 10 * spread)),
        velocity: V3((Math.random() - 0.5) * 12, 6 + Math.random() * 15, (Math.random() - 0.5) * 12).add(inherited),
        size: (6 + Math.random()*11) * spread, alpha: .65+Math.random()*.2, life: 7+Math.random()*8, wait: .04 + i * .02, rise: .4,
      });
    }
    if(this.library.has('debris'))for(let i=0;i<12 && this.debris.length<72;i++){
      const mesh=this.library.asset('debris');mesh.position.copy(position);mesh.scale.setScalar(.4+Math.random()*Math.max(1,strength*1.5));mesh.traverse(o=>{if(o.isMesh)o.castShadow=true;});this.scene.add(mesh);
      this.debris.push({mesh,velocity:V3((Math.random()-.5)*35,12+Math.random()*30,(Math.random()-.5)*35).add(inherited),spin:V3(Math.random()*7,Math.random()*6,Math.random()*8),life:30,burn:i<2+strength?1+Math.random()*2.5:0});
    }
    if(this.world?.blastImpulse)this.world.blastImpulse.value.set(position.x,position.z,0,80*strength);
  }

  // A strike on water: a column thrown straight up that falls back, and a ring of spray running out from its foot.
  splash(position, strength = 1) {
    const at = V3(position.x, JERSEY.seaLevel + .5, position.z);
    for (let i = 0; i < 22; i++) {
      const a = Math.random() * Math.PI * 2, r = Math.random() * 4 * strength, up = (12 + i * 1.6) * Math.sqrt(strength);
      this.spray.spawn({ position: at.clone().add(V3(Math.cos(a) * r, 0, Math.sin(a) * r)), velocity: V3(Math.cos(a) * 3, up, Math.sin(a) * 3),
        size: (5 + Math.random() * 4) * strength, alpha: 2.1, life: 2.4 + Math.random() * 1.6, gravity: 11 });
    }
    for (let i = 0; i < 16; i++) {
      const a = (i + Math.random()) / 16 * Math.PI * 2, out = (12 + Math.random() * 9) * Math.sqrt(strength);
      this.spray.spawn({ position: at.clone(), velocity: V3(Math.cos(a) * out, 3 + Math.random() * 3, Math.sin(a) * out),
        size: (3 + Math.random() * 2) * strength, width: 1.5, alpha: 1.3, life: 1.6 + Math.random(), gravity: 4 });
    }
  }

  // A store going off: the explosion, the full damage to the target it hit, if it hit one, and the
  // blast to everything else near enough, in the air or on the ground. explosion() alone is only the
  // picture and hurts nothing. Returns the target it hurt, the one hit or else the one hurt most, or null.
  detonate(name, position, direct = null) {
    const store = STORES[name];
    let struck = null, most = 0;
    this.explosion(position, store.flash, direct?.kind === 'air' ? direct.velocity : STILL);
    const near = (target) => {
      if (target.destroyed) return;
      const amount = target === direct ? store.damage : blastDamage(store, target.position.distanceTo(position), targetRadius(target));
      if (amount > most || (amount > 0 && target === direct)) { struck = target; most = target === direct ? Infinity : amount; }
      this.damage(target, amount, target.position, true);
    };
    this.targets.forEach(near);
    this.engagement?.airTargets.forEach(near);
    return struck;
  }

  // The one place hit points are taken, from any target by any store. `blast` says an explosion is
  // already being drawn there, so a ground target does not need one of its own.
  damage(target, amount, point, blast = false) {
    if (target.destroyed || !(amount > 0)) return;
    target.hp = Math.max(0, target.hp - amount);
    if (target.kind === 'air') this.sparksAt(point, target.velocity, 10);
    else this.smoke.spawn({ position: point.clone(), velocity: V3(0, 3, 0), size: 3, alpha: 0.5, life: 1.2 });
    if (target.hp > 1e-6) return;
    target.hp = 0;
    if (target.kind === 'air') this.explosion(target.position, target.route?.death?.burst || 1, target.velocity);
    else if (!blast) this.explosion(target.position, 0.35);
    this.destroyTarget(target);
  }

  destroyTarget(target) {
    if (target.destroyed) return;
    target.destroyed = true;
    this.confirmKill(target);
    if (target.kind === 'air') {
      // It falls from where it was hit; the engagement flies the wreck down and brings it back.
      target.engine = 0; target.fall.copy(target.velocity); target.age = 0; target.impacted = false;
      // No two fall alike: which way it rolls, how fast, what comes off, and whether something in it goes up on the way.
      const death = target.route?.death || { roll: [.4, .9], yaw: [0, 0], drop: [.1, .3], settle: 1 };
      const way = Math.random() < .5 ? -1 : 1;
      target.spin = { roll: way * between(death.roll), yaw: way * between(death.yaw), drop: between(death.drop), settle: death.settle };
      target.cookOff = death.again || Math.random() < .7 ? 1 + Math.random() * (death.again ? .9 : 1.8) : null;
      this.scorch(target); this.shed(target);
      return;
    }
    target.respawnTime=0;
    this.rangeHit++;
    if (target.ship) { target.smokeSource=true;target.sinkTime=0;return; }
    target.mesh.visible = false;
    if (this.library.has('wreck')) {
      const wreck = this.library.asset('wreck');
      wreck.position.copy(target.position); wreck.quaternion.copy(target.mesh.quaternion);
      wreck.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
      this.scene.add(wreck);
      target.wreck = wreck;
    }
    target.smokeSource = true;
  }

  // Burnt paint: every material on the airframe is swapped for a dark copy of itself until it is mended.
  scorch(target) {
    this.burnt ||= new Map(); target.paint ||= new Map();
    target.mesh.traverse((o) => {
      if (!o.isMesh || target.paint.has(o)) return;
      let burnt = this.burnt.get(o.material);
      if (!burnt) {
        burnt = o.material.clone();
        burnt.onBeforeCompile = o.material.onBeforeCompile; burnt.customProgramCacheKey = o.material.customProgramCacheKey;
        burnt.color?.multiplyScalar(.18);
        if (burnt.metalness !== undefined) { burnt.metalness *= .3; burnt.roughness = 1; }
        this.burnt.set(o.material, burnt);
      }
      target.paint.set(o, o.material); o.material = burnt;
    });
  }

  // Up to three of the parts a model marks with `userData.breakaway` come off whole and burning. The part is hidden on the
  // airframe and a copy of it thrown from the same place, so a model needs nothing but the mark.
  shed(target) {
    const parts = [];
    target.mesh.traverse((o) => { if (o.userData.breakaway && o.visible) parts.push(o); });
    target.lost ||= [];
    for (let n = 1 + Math.floor(Math.random() * 3); n > 0 && parts.length; n--) {
      const part = parts.splice(Math.floor(Math.random() * parts.length), 1)[0];
      part.updateWorldMatrix(true, true);
      const piece = part.clone(true);
      part.matrixWorld.decompose(piece.position, piece.quaternion, piece.scale);
      part.visible = false; target.lost.push(part); this.scene.add(piece);
      const out = piece.position.clone().sub(target.position).normalize().multiplyScalar(9);
      this.debris.push({ mesh: piece, velocity: target.velocity.clone().multiplyScalar(.93).add(out).add(V3(0, 5 + Math.random() * 8, 0)),
        spin: V3(Math.random() * 3, Math.random() * 3, 2 + Math.random() * 5), life: 20, burn: 2 + Math.random() * 3 });
    }
  }

  // The airframe whole again, for its next life.
  mend(target) {
    if (target.paint) { for (const [mesh, material] of target.paint) mesh.material = material; target.paint.clear(); }
    if (target.lost) { for (const part of target.lost) part.visible = true; target.lost.length = 0; }
    target.burnTimer = 0;
  }

  confirmKill(target) {
    // `volley` is the press that did it, for one notice to count all that it hit.
    this.killEvents.push({ kind: target.ship ? 'naval' : target.kind === 'air' ? 'air' : 'ground', volley: this.volley });
    this.audio?.confirmKill?.();
  }

  // Lets go of the next store under the wing. One that finds its own target goes at the target marked, and stays where it is when
  // there is none, with a word on why.
  pressStore(flight, aircraft) {
    const e = this.engagement;
    if (!flight.spec.store.torpedo && !flight.crashed && !flight.onGround && flight.bombs > 0) {
      if (e.agm === null) {
        if (e.seeker.enabled) e.toggleSeeker(flight);
        e.agm = .35;
        e.message('AGM WARMING');
        e.noticeTime = e.agm;
        return false;
      }
      if (e.agm > 0) return false;
    }
    return this.dropBomb(flight, aircraft);
  }

  dropBomb(flight, aircraft) {
    const e = this.engagement, store = flight.spec.store, torpedo = store.torpedo;
    if (flight.crashed) return false;
    if (flight.onGround) { e?.message('LAUNCH INHIBITED'); return false; }
    if (flight.bombs <= 0) { if (!torpedo) e?.message(`${store.name} RELOADING`); return false; }
    if (!torpedo && e.salvo) return this.dropSalvo(flight, aircraft);
    // What a salvo has still to send is spoken for.
    if (!torpedo && flight.bombs <= this.leaving.length) return false;
    const target = torpedo ? null : e.take(flight);
    if (!torpedo && !target) { e.message(e.refused); return false; }
    this.releaseStore(flight, aircraft, target, { volley: ++this.volleys });
    if (!torpedo) this.sayRelease(e, store.name + ' AWAY');
    return true;
  }

  // One press for every boxed target. They leave one after another, and since the racks empty left and right by turns, from one
  // side and then the other. The nearest target's goes first and the farthest's last, and the last is the one to follow.
  dropSalvo(flight, aircraft) {
    const e = this.engagement, far = (t) => t.position.distanceToSquared(flight.position);
    // Only what was last shown boxed, and never an unmarked target in the place of one.
    const targets = [...new Set(e.boxed)].filter((t) => !t.destroyed && !e.taken(t) && !e.outOf(t, flight.position, flight.velocity))
      .slice(0, Math.max(0, flight.bombs - this.leaving.length)).sort((a, b) => far(a) - far(b));
    e.boxed.length = 0;
    if (!targets.length) { if (!this.leaving.length) e.message('NO BOXED TARGETS'); return false; }
    const volley = ++this.volleys, after = this.leaving.length ? this.leaving[this.leaving.length - 1].wait + RIPPLE : 0;
    // Each is made now, so that a hold can be for the last before it has left.
    targets.forEach((target, i) => this.leaving.push({ target, volley, wait: after + i * RIPPLE, guided: true, torpedo: false,
      push: i && i === targets.length - 1 ? BRIMSTONE.last : 1 }));
    this.lastMunition = this.leaving[this.leaving.length - 1];
    this.rack = aircraft;
    this.sayRelease(e, targets.length + ' AWAY');
    this.leave(flight, 0);
    return true;
  }

  // Sends those whose moment has come. One whose target has gone meanwhile stays on the rack.
  leave(flight, dt) {
    const queue = this.leaving;
    if (flight.crashed || flight.onGround) { this.holdFire(); return; }
    for (const one of queue) one.wait -= dt;
    while (queue.length && queue[0].wait <= 1e-9) {
      const one = queue.shift();
      if (one.target.destroyed || flight.bombs <= 0) { this.unsend(one); continue; }
      const follow = this.lastMunition;
      this.releaseStore(flight, this.rack, one.target, one);
      if (queue.length) this.lastMunition = follow;
    }
  }

  // Nothing is owed to a press: what has not left stays on the rack.
  holdFire() {
    while (this.leaving.length) this.unsend(this.leaving.pop());
  }

  unsend(one) {
    one.cancelled = true;
    if (this.lastMunition === one) this.lastMunition = this.leaving[this.leaving.length - 1] || this.bombs[this.bombs.length - 1] || null;
  }

  releaseStore(flight, aircraft, target, record = {}) {
    const e = this.engagement, store = flight.spec.store, torpedo = store.torpedo;
    const index = flight.spec.bombs - flight.bombs;
    const origin = aircraft.releaseStore(index);
    flight.bombs--;
    // Remembered past the reload, so the way home does not turn back to the range half way.
    if (flight.bombs === 0) this.bombsSpent = true;
    const mesh = !torpedo && aircraft.storePaint ? aircraft.stores[index].children[0].clone() : this.library.has(store.asset)
      ? this.library.asset(store.asset)
      : new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 2, 8), new THREE.MeshStandardMaterial({ color: 0x2c2f2c }));
    mesh.position.copy(origin);
    mesh.quaternion.copy(flight.attitude);
    mesh.traverse((o) => { if (o.isMesh) o.castShadow = true; });
    this.scene.add(mesh);
    this.bombs.push(Object.assign(record, {
      mesh, position: mesh.position,
      velocity: flight.velocity.clone().addScaledVector(flight.basis().up, torpedo ? -2 : -5),
      guided: !torpedo, torpedo, age: 0, trail: 0,
    }));
    this.lastMunition = record;
    if (torpedo) { e?.message(store.away); return true; }
    leaveBy(record, flight, target, index);
    e.dropped(record, target, flight);
  }

  // One notice for the whole press, with the follow hint once a flight.
  sayRelease(e, said) {
    if (this.followTold) e.message(said); else e.away(said);
    this.followTold = true;
  }

  fireGun(flight) {
    if (flight.rounds <= 0 || flight.crashed) return false;
    const forward = flight.basis().forward;
    const gun = flight.spec.gun;
    for (const [i, x] of gun.muzzles.entries()) {
    if (flight.rounds <= 0) break;
    flight.rounds--;
    const position = gun.wing
      ? V3(...(gun.ports?.[i]||[x,-.08,-2.8])).applyQuaternion(flight.attitude).add(flight.position)
      : flight.position.clone().addScaledVector(forward,8);
    const direction = gun.wing
      ? flight.position.clone().addScaledVector(forward,400).sub(position).normalize() : forward;
    this.shots.push({
      position,
      velocity: flight.velocity.clone().addScaledVector(direction, gun.speed),
      age: 0,
    });
    this.hitFlash = 0.025;
    this.fire.spawn({position:position.clone(),velocity:flight.velocity.clone(),size:1.2,alpha:1,life:.045});
    }
    return true;
  }

  // Fire and smoke off something burning. `how` places the fires on it and sizes them: flames that stay with the airframe as
  // it turns over, flames torn off behind them, and the smoke. Something fast lays its smoke closer in time, so that the trail stays whole.
  burningTrail(source, velocity, dt, how = null) {
    const every = velocity.lengthSq() > 3600 ? .025 : .04, flame = how?.flame || 1;
    const floor = this.fireFloor(source.position);
    source.burnTimer = (source.burnTimer || 0) + dt;
    while (source.burnTimer >= every) {
      source.burnTimer -= every;
      const position = source.position.clone().addScaledVector(velocity, -source.burnTimer);
      if (how) {
        // The flames go round the fires in turn; the smoke all comes from the first, or it would break up into beads.
        source.burnTurn = ((source.burnTurn || 0) + 1) % how.fires.length;
        const lick = position.clone().add(V3(...how.fires[source.burnTurn]).applyQuaternion(source.mesh.quaternion));
        position.add(V3(...how.fires[0]).applyQuaternion(source.mesh.quaternion));
        this.fire.spawn({position:lick,velocity:velocity.clone().multiplyScalar(.95).add(V3(Math.random()-.5,2.5,Math.random()-.5)),size:(2+Math.random()*2.2)*flame,alpha:1,life:.35+Math.random()*.3,cool:2.4,floor});
      }
      this.smoke.spawn({position:position.clone(),velocity:velocity.clone().multiplyScalar(.18).add(V3(1+Math.random()*2,4+Math.random()*2,Math.random()*2)),size:(4+Math.random()*3)*Math.max(1,flame)*(every<.04?1.35:1),alpha:.9,life:18,rise:how?.05:0});
      this.fire.spawn({position,velocity:velocity.clone().multiplyScalar(how?.72:.55).add(V3(0,2,0)),size:(3+Math.random()*4)*flame,alpha:1,life:how?(every<.04?.3*Math.min(1,flame):.45):.6,floor});
    }
  }

  // The ground under a fire close to it, for its flames to stand on; nothing in the air or over water.
  fireFloor(position) {
    if (position.y > MAX_GROUND + 12) return undefined;
    const ground = groundHeight(position.x, position.z);
    return ground >= JERSEY.seaLevel && position.y - ground < 12 ? ground : undefined;
  }

  // Smoke and a lick of flame from an aircraft that has been hit hard and flies on. The puffs are drawn out along the path and
  // laid by the distance flown, half a puff apart, so that they close up into one trail at any speed.
  damageTrail(target, dt) {
    const death = target.route.death, large = Math.max(1, (death?.flame || 1) * .85), every = 3 * large / Math.max(40, target.velocity.length());
    target.smokeTimer = (target.smokeTimer || 0) + dt;
    while (target.smokeTimer >= every) {
      target.smokeTimer -= every;
      const position = target.position.clone().addScaledVector(target.velocity, -target.smokeTimer);
      // From the last of its fires, the one nearest the middle, which shows from either side.
      if (death) position.add(V3(...death.fires.at(-1)).applyQuaternion(target.mesh.quaternion));
      this.fire.spawn({ position: position.clone(), velocity: target.velocity.clone().multiplyScalar(.96), size: (1 + Math.random() * .9) * large, alpha: .95, life: .22 });
      position.y += (Math.random() - .5) * .9 * large;
      this.smoke.spawn({ position, velocity: target.velocity.clone().multiplyScalar(.2), size: (5.4 + Math.random() * 2.4) * large, width: .45 + Math.random() * .15, streak: true, alpha: .7, life: 2.6 });
    }
  }

  // One step and its picture together, for a staged frame.
  update(dt, flight, camera, elapsed) {
    this.step(dt, flight);
    this.draw(dt, flight, camera);
  }

  // What happens: targets coming back, reloads, wrecks, bombs, torpedoes, gun rounds, debris and what
  // the wheels and fires throw up. Called with the simulation's fixed step, never the frame's time.
  step(dt, flight) {
    this.hitFlash = Math.max(0, this.hitFlash - dt);
    this.convoy.step(dt);
    for(const t of this.targets)if(t.destroyed){
      t.respawnTime=(t.respawnTime||0)+dt;
      if(t.respawnTime>=60){
        t.destroyed=false;t.hp=t.maxHp||3;t.smokeSource=false;t.mesh.visible=true;t.respawnTime=0;
        if(t.wreck){this.scene.remove(t.wreck);t.wreck=null;}
        if(t.ship){t.mesh.position.copy(t.home);t.mesh.rotation.set(0,0,0);t.position.copy(t.home).add(V3(0,4,0));t.sinkTime=0;}
      }
    }
    this.reload ||= { bombs: 0, rounds: 0 };
    if (!flight.crashed) for (const [kind, capacity, seconds] of [['bombs',flight.spec.bombs,STORE_RELOAD],['rounds',flight.spec.rounds,12]]) {
      if (flight[kind] === 0) {
        this.reload[kind] += dt;
        if (this.reload[kind] >= seconds) {
          flight[kind] = capacity; this.reload[kind] = 0;
          if (kind === 'bombs') this.engagement?.aircraft.resetStores();
        }
      } else this.reload[kind] = 0;
    }
    for(const target of this.targets)if(target.ship&&target.destroyed){
      target.sinkTime+=dt;target.mesh.rotation.z=Math.min(.20,target.sinkTime*.006);
      target.mesh.position.y=target.home.y-Math.min(2.5,target.sinkTime*.07);
      this.burningTrail(target,STILL,dt,SHIP_FIRE);
    } else if(target.destroyed&&target.respawnTime<20)this.burningTrail(target,STILL,dt*.6,VEHICLE_FIRE);
    if (flight.crashed) {
      if (!this.playerWreck) {
        this.playerWreck = {position:flight.position,velocity:flight.wreckVelocity?.clone() || V3(),age:0};
        this.explosion(flight.position,1.3,this.playerWreck.velocity);
        // Torn metal goes on ahead of it.
        for(const p of this.debris.slice(-12))p.velocity.addScaledVector(this.playerWreck.velocity,-.45);
      }
      const wreck = this.playerWreck;
      wreck.age += dt;
      wreck.velocity.y -= 9.81 * dt;
      wreck.position.addScaledVector(wreck.velocity,dt);
      const ground = groundHeight(wreck.position.x,wreck.position.z), wet = ground < JERSEY.seaLevel;
      const floor = wet ? JERSEY.seaLevel-.2 : ground+1;
      if (!wreck.sinking && wreck.position.y < floor) {
        // The first touch takes a good part of its speed, and it never leaps up again from a steep one.
        if (!wreck.down) { wreck.velocity.x *= .7; wreck.velocity.z *= .7; }
        wreck.down = true;
        wreck.position.y = floor;
        wreck.velocity.y = Math.min(4,Math.abs(wreck.velocity.y)*.12);
      }
      wreck.wet = wet && wreck.position.y < floor+4;
      // Once it is down it drags along the ground, small hops and all, and the sea stops it twice as soon.
      const along = Math.hypot(wreck.velocity.x,wreck.velocity.z);
      if (wreck.down && wreck.position.y < floor+4) {
        const slow = Math.exp(-dt*(wreck.wet ? 2.8 : 1.5))*Math.max(0,1-dt*(wreck.wet ? 4 : 7)/Math.max(along,.01));
        wreck.velocity.x *= slow; wreck.velocity.z *= slow;
      }
      if (wreck.wet && along > 20) {
        wreck.spray = (wreck.spray ?? .1)+dt;
        if (wreck.spray >= .16) { wreck.spray = 0; this.splash(wreck.position,Math.min(1,along/130)); }
      }
      if (wreck.wet && wreck.down && along < 12) wreck.sinking = true;
      // It settles by the tail and is gone from sight in a few seconds.
      if (wreck.sinking) wreck.velocity.y = -.8-Math.min(1.4,wreck.age*.12);
      const spin = Math.min(1,along/40);
      flight.attitude.multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(dt*.35*spin,dt*.2*spin,dt*.65*spin))).normalize();
      // What lies on the ground lies on its belly or its back, near enough; it does not come to rest on its nose.
      if (wreck.down && (along < 90 || wreck.sinking)) {
        const {forward,up} = flight.basis(), yaw = Math.atan2(-forward.x,-forward.z);
        const rest = new THREE.Quaternion().setFromEuler(new THREE.Euler(wreck.sinking ? .28 : .03,yaw,(up.y < 0 ? Math.PI : 0)+.16,'YXZ'));
        flight.attitude.slerp(rest,1-Math.exp(-dt*(wreck.sinking ? .8 : 3))).normalize();
      }
      // The sea puts the fire out.
      if (!wreck.wet) this.burningTrail(wreck,wreck.velocity,dt);
    }
    // What was dropped: the mesh points along its velocity.
    if (this.leaving.length) this.leave(flight, dt);
    for (let i = this.bombs.length - 1; i >= 0; i--) {
      const bomb = this.bombs[i];
      (bomb.previousPosition ||= V3()).copy(bomb.position);
      let impact, struck = null;
      if(bomb.torpedo){
        bomb.age+=dt;
        if(!bomb.inWater){
          bomb.velocity.y-=9.81*dt;bomb.position.addScaledVector(bomb.velocity,dt);
          if(bomb.position.y<=JERSEY.seaLevel){
            const valid=terrainHeight(bomb.position.x,bomb.position.z)<JERSEY.seaLevel&&Math.abs(bomb.velocity.y)<48&&bomb.velocity.length()<150;
            if(valid){bomb.inWater=true;bomb.velocity.y=0;bomb.velocity.setLength(21);bomb.position.y=JERSEY.seaLevel-.5;}
            else impact=true;
          } else if(bomb.position.y<=groundHeight(bomb.position.x,bomb.position.z))impact=true;
        }else{
          bomb.position.addScaledVector(bomb.velocity,dt);
          if(terrainHeight(bomb.position.x,bomb.position.z)>JERSEY.seaLevel-.6||bomb.age>100)impact=true;
          bomb.wake=(bomb.wake||0)+dt;
          if(bomb.wake>=.1){bomb.wake-=.1;this.spray.spawn({position:bomb.position.clone().setY(JERSEY.seaLevel+.2),velocity:V3(0,.1,0),size:2,alpha:.6,life:2});}
          for(const t of this.targets)if(t.ship&&!t.destroyed&&t.position.distanceTo(bomb.position)<25){struck=t;impact=true;}
        }
      } else {
        carry(bomb,flight,dt);
        const lit=bomb.burning,before=_from.copy(bomb.position);
        impact=brimstoneStep(bomb,this.engagement.steer(bomb),dt);
        if(bomb.burning){
          if(!lit){
            // One press is heard as one launch and a ripple after it: the whole noise six times over would clip.
            this.missileLaunch(bomb.position,bomb.velocity,_ahead.copy(bomb.velocity).normalize(),.6,bomb.volley===this.lit?.34:1);
            this.lit=bomb.volley;
          }
          bomb.trail+=dt;this.missilePlume(bomb,dt,.55,true);
        }
        const {target:t}=bomb;
        if(!t.destroyed&&proximityPass(before,bomb.position,t.previousPosition||t.position,t.position,t.ship?8:2.5)!==null){struck=t;impact=true;}
      }
      if (impact) {
        bomb.expired = true;
        this.volley = bomb.volley;
        const victim = this.detonate(bomb.torpedo ? 'torpedo' : 'brimstone', bomb.position, struck);
        this.volley = undefined;
        bomb.strike = { target: victim, position: bomb.position.clone() };
        this.addCrater(bomb.position, bomb.torpedo ? 16 : 9);
        this.scene.remove(bomb.mesh);
        this.bombs.splice(i, 1);
      } else if (bomb.velocity.lengthSq() > 1e-6) {
        bomb.mesh.quaternion.setFromUnitVectors(V3(0, 0, -1), bomb.velocity.clone().normalize());
      }
    }

    // Gun: tracers travel, check the targets they pass, and raise dust where they hit the ground.
    const line = (this._shotLine ||= new THREE.Line3());
    const closest = (this._closest ||= V3());
    // Ground targets have moved for this step already, so lift their gun-collision centres out of the
    // per-shot loop: one reused Vector3 per target, not two allocated per shot-per-target per step.
    const centres = (this._gunCentres ||= []);
    for (let ti = 0; ti < this.targets.length; ti++) (centres[ti] ||= V3()).copy(this.targets[ti].position).y += 1;
    const prevShot = (this._prevShot ||= V3()), targetStart = (this._targetStart ||= V3());
    for (let i = this.shots.length - 1; i >= 0; i--) {
      const shot = this.shots[i];
      prevShot.copy(shot.position);
      shot.velocity.y -= 9.81 * dt;
      shot.position.addScaledVector(shot.velocity, dt);
      shot.age += dt;
      let hit = false;
      line.set(prevShot, shot.position);
      for (let ti = 0; ti < this.targets.length; ti++) {
        const target = this.targets[ti];
        if (target.destroyed) continue;
        const centre = centres[ti];
        line.closestPointToPoint(centre, true, closest);
        if (closest.distanceTo(centre) < targetRadius(target)) {
          this.damage(target, STORES.round.damage, closest);
          hit = true;
          break;
        }
      }
      if(!hit && this.engagement)for(const target of this.engagement.airTargets){
        if(target.destroyed)continue;
        // The target moves while the round flies, so it is swept over the same step as the round:
        // from where the step found it to where it is now, not tested at its end position alone.
        if(target.previousPosition)targetStart.copy(target.previousPosition);
        else targetStart.copy(target.position).addScaledVector(target.velocity,-dt);
        const time=proximityPass(prevShot,shot.position,targetStart,target.position,targetRadius(target));
        if(time!==null){this.damage(target,STORES.round.damage,closest.lerpVectors(prevShot,shot.position,time));hit=true;break;}
      }
      // Above every piece of ground there is nothing to hit, so only low rounds ask for the terrain.
      const ground = hit || shot.position.y > MAX_GROUND ? -Infinity : groundHeight(shot.position.x, shot.position.z);
      if (shot.position.y < ground) {
        this.spray.spawn({
          position: V3(shot.position.x, ground + 0.6, shot.position.z),
          velocity: V3((Math.random() - 0.5) * 4, 4, (Math.random() - 0.5) * 4),
          size: 2.4, alpha: 0.5, life: 0.8,
        });
        hit = true;
      }
      if (hit || shot.age > 3) this.shots.splice(i, 1);
    }
    for(let i=this.debris.length-1;i>=0;i--){const p=this.debris[i];p.life-=dt;p.velocity.y-=9.81*dt;p.mesh.position.addScaledVector(p.velocity,dt);p.mesh.rotation.x+=p.spin.x*dt;p.mesh.rotation.y+=p.spin.y*dt;
      if(p.burn>0){
        p.burn-=dt;p.trail=(p.trail||0)+dt;const floor=this.fireFloor(p.mesh.position);
        while(p.trail>=.05){p.trail-=.05;const at=p.mesh.position.clone().addScaledVector(p.velocity,-p.trail);
          this.fire.spawn({position:at,velocity:p.velocity.clone().multiplyScalar(.94),size:.8+Math.random()*.9,alpha:.9,life:.25,floor});
          this.smoke.spawn({position:at.clone(),velocity:p.velocity.clone().multiplyScalar(.2),size:1+Math.random(),alpha:.5,life:2.5});}
      }
      const ground=groundHeight(p.mesh.position.x,p.mesh.position.z);
      if(ground<JERSEY.seaLevel&&p.mesh.position.y<JERSEY.seaLevel){p.life=0;this.spray.spawn({position:p.mesh.position.clone().setY(JERSEY.seaLevel+.4),velocity:V3(0,7,0),size:1.8,alpha:.7,life:.9,gravity:11});}
      else if(p.mesh.position.y<ground+.1){p.mesh.position.y=ground+.1;p.velocity.y=Math.abs(p.velocity.y)*.22;p.velocity.multiplyScalar(.65);}
      if(p.life<=0){this.scene.remove(p.mesh);this.debris.splice(i,1);}}

    // Wheel spray and tyre smoke.
    const groundSpeed = Math.hypot(flight.velocity.x, flight.velocity.z), main = flight.spec.gear.legs[2];
    if (flight.onGround && groundSpeed > 25 && !flight.crashed) {
      const { forward, right } = flight.basis();
      this.sprayTimer = (this.sprayTimer || 0) + dt;
      while (this.sprayTimer > 0.02) {
        this.sprayTimer -= 0.02;
        for (const side of [-1, 1]) {
          const at = flight.position.clone()
            .addScaledVector(right, side * main.x)
            .addScaledVector(forward, -main.z);
          at.y = groundHeight(at.x, at.z) + 0.35;
          this.spray.spawn({
            position: at,
            velocity: flight.velocity.clone().multiplyScalar(-0.10).add(V3((Math.random() - 0.5) * 4, 1.6 + Math.random() * 2, (Math.random() - 0.5) * 4)),
            size: 1.6, alpha: clamp((groundSpeed - 25) / 55, 0, 1) * 0.7, life: 0.9,
          });
        }
      }
    }
    const touching = flight.legs.some((leg) => leg.contact);
    if (touching && !this.wasTouching && groundSpeed > 30) {
      const { right } = flight.basis();
      for (const side of [-1, 1]) {
        for (let i = 0; i < 6; i++) {
          const at = flight.position.clone().addScaledVector(right, side * main.x);
          at.y = groundHeight(at.x, at.z) + 0.3;
          this.smoke.spawn({
            position: at,
            velocity: V3((Math.random() - 0.5) * 8, 2 + Math.random() * 3, (Math.random() - 0.5) * 8),
            size: 2 + i * 0.6, alpha: 0.55, life: 1.6,
          });
        }
      }
      if (this.audio) this.audio.touchdown(flight.impact);
    }
    this.wasTouching = touching;

    // Smoke columns from the wrecks on the range.
    this.columnTimer = (this.columnTimer || 0) + dt;
    if (this.columnTimer >= 0.35) {
      this.columnTimer -= 0.35;
      for (const target of this.targets) {
        if (!target.smokeSource) continue;
        this.smoke.spawn({
          position: target.position.clone().add(V3(0, 3, 0)),
          velocity: V3(1.4, 5.5, 0.7), size: 7, alpha: 0.45, life: 9,
        });
        this.fire.spawn({position:target.position.clone().add(V3((Math.random()-.5)*4,1,0)),velocity:V3(0,3,0),size:3,alpha:.65,life:.6,floor:this.fireFloor(target.position)});
        this.sparksAt(target.position,V3(),2);
      }
    }
  }

  // The picture for one frame: tracers, lights, and every sprite moved on by the frame's time. `lag`
  // is how far behind the last step the frame is, in seconds, so a tracer is drawn where it is now.
  draw(dt, flight, camera, lag = 0) {
    const matrix = (this._matrix ||= new THREE.Matrix4()), quaternion = (this._quaternion ||= new THREE.Quaternion());
    const at = (this._at ||= V3()), along = (this._along ||= V3()), up = (this._up ||= V3(0, 1, 0)), unit = (this._unit ||= V3(1, 1, 1));
    let tracerCount = 0;
    for (let i = this.shots.length - 1; i >= 0 && tracerCount < 64 && camera; i--) {
      const shot = this.shots[i];
      quaternion.setFromUnitVectors(up, along.copy(shot.velocity).normalize());
      matrix.compose(at.copy(shot.position).addScaledVector(shot.velocity, -lag), quaternion, unit);
      this.tracerMesh.setMatrixAt(tracerCount++, matrix);
    }
    if (tracerCount || this.tracerMesh.count) this.tracerMesh.instanceMatrix.needsUpdate = true;
    this.tracerMesh.count = tracerCount;

    // The flash illuminates nearby surfaces briefly; smoke and debris remain after it dies.
    for(const light of this.blastLights)light.intensity=0;
    if(this.launchGlow){
      const glow=this.launchGlow;glow.age+=dt;
      if(glow.age<.22){const light=this.blastLights[0];light.position.copy(glow.position);light.intensity=75*Math.exp(-glow.age*20);}
      else this.launchGlow=null;
    }
    for (let i = this.blasts.length - 1; i >= 0; i--) {
      const blast = this.blasts[i];
      blast.age += dt; blast.position.addScaledVector(blast.velocity,dt);
      const light=this.blastLights[i%this.blastLights.length];
      light.position.copy(blast.position).add(V3(0,3,0));
      light.intensity=Math.max(light.intensity,22000*blast.strength*Math.exp(-blast.age*10));
      if(blast.age>1.5)this.blasts.splice(i,1);
    }

    const step = (p, delta) => {
      p.life -= delta;
      if (p.life <= 0) return false;
      // The distance covered while the drag slows it, so a puff goes as far at 30 frames as at 120.
      const slowed = Math.exp(-delta * 0.8);
      p.position.addScaledVector(p.velocity, (1 - slowed) / 0.8);
      p.velocity.multiplyScalar(slowed); if (p.gravity) p.velocity.y -= p.gravity * delta;
      p.size += delta * 3.5;
      p.alpha *= Math.exp(-delta * 0.55);
      return p.alpha > 0.01;
    };
    this.smoke.update(dt, (p,d) => {
      p.life -= d;
      if (p.rise) { p.old = (p.old || 0) + d; p.shown = clamp((p.old - (p.wait || 0)) / p.rise, 0, 1); }
      p.position.addScaledVector(p.velocity,d);
      p.velocity.x += Math.sin(p.life*1.7+p.position.z*.03)*d*1.2;
      p.velocity.z += Math.cos(p.life*1.3+p.position.x*.03)*d*1.2;
      p.velocity.lerp(SMOKE_DRIFT,1-Math.exp(-d*.35));
      p.size += d*2.1;
      p.alpha *= Math.exp(-d*.12);
      return p.life>0 && p.alpha>.015;
    });
    this.spray.update(dt, step);
    this.rocketGlow.update(dt,(p,d)=>{p.life-=d;p.position.addScaledVector(p.velocity,d);p.alpha=Math.min(1,p.life*16);return p.life>0;});
    // A sprite with a floor rides up as it grows, so the ground does not cut its lower half off in a straight line.
    const stand=(p)=>{if(p.floor!==undefined)p.position.y=Math.max(p.position.y,p.floor+p.size*.42);};
    this.dust.update(dt,(p,d)=>{const alive=step(p,d);stand(p);return alive;});
    this.fire.update(dt,(p,d)=>{p.life-=d;p.position.addScaledVector(p.velocity,d);p.size+=d*7;p.alpha*=Math.exp(-d*(p.cool||3.8));if(p.drag)p.velocity.multiplyScalar(Math.exp(-d*p.drag));stand(p);return p.life>0;});
    this.sparks.update(dt,(p,d)=>{p.life-=d;p.velocity.y-=9.81*d;p.velocity.multiplyScalar(Math.exp(-d*.35));p.position.addScaledVector(p.velocity,d);p.alpha=Math.min(1,p.life*2);return p.life>0&&p.position.y>groundHeight(p.position.x,p.position.z);});
    let shadows=0;const shadowMatrix=new THREE.Matrix4();
    for(const target of this.targets){if(!target.destroyed)continue;shadowMatrix.makeScale(26,1,32);shadowMatrix.setPosition(target.position.x+5,groundHeight(target.position.x,target.position.z)+.08,target.position.z+7);this.smokeShadow.setMatrixAt(shadows++,shadowMatrix);}
    if(shadows||this.smokeShadow.count)this.smokeShadow.instanceMatrix.needsUpdate=true;
    this.smokeShadow.count=shadows;
  }

  reset() {
    this.lastMunition = null;
    this.launchGlow = null;
    this.rocketGlow.clear();
    this.reload = { bombs: 0, rounds: 0 };
    this.playerWreck = null;
    for (const bomb of this.bombs) this.scene.remove(bomb.mesh);
    this.bombs.length = 0;
    this.leaving.length = 0;
    this.lit = 0;
    this.shots.length = 0;
    this.blasts.length = 0;
    for(const p of this.debris)this.scene.remove(p.mesh);this.debris.length=0;
    for(const l of this.blastLights)l.intensity=0;
    this.fire.clear();this.dust.clear();this.sparks.clear();this.smokeShadow.count=0;
    this.smoke.clear();
    this.spray.clear();
    this.tracerMesh.count = 0;
    this.craterCount = 0;
    this.pits.length = 0;
    this.craterMesh.count = 0;
    this.rangeHit = 0;
    this.bombsSpent = false;
    this.followTold = false;
    this.hitFlash = 0;
    this.killEvents.length = 0;
    for (const target of this.targets) {
      target.destroyed = false;
      target.smokeSource = false;
      target.hp = target.maxHp || 3;
      target.mesh.visible = true;
      if(target.ship){target.mesh.position.copy(target.home);target.mesh.rotation.set(0,0,0);target.sinkTime=0;}
      if (target.wreck) { this.scene.remove(target.wreck); target.wreck = null; }
    }
    this.convoy.reset();
  }
}
