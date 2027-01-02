// Small sortie mechanics. Public names and silhouettes, deliberately simplified game dynamics.
// The seeker and steering are tuned for readable gameplay, not a real weapon performance model.
import * as THREE from '../vendor/three.module.js';
import { groundHeight, MAX_GROUND } from '../physics.js';
import { TRAFFIC, trafficPose } from './traffic.js';
import { JERSEY } from './jersey.js';
import { STORES, targetRadius } from './damage.js';
import { ahead } from './convoy.js';

const V3=(x=0,y=0,z=0)=>new THREE.Vector3(x,y,z);
const clamp=THREE.MathUtils.clamp;
const DEG=Math.PI/180;
// Scratch vectors for the 120 Hz step. None is held across a call, and no function that uses one
// calls another that does, so one set serves the module.
const _relative=V3(),_travel=V3(),_motion=V3(),_probe=V3(),_toward=V3(),_rear=V3();
const _forward=V3(),_right=V3(),_up=V3(),_back=V3(),_axisToTarget=V3(),_before=V3(),_end=V3();
const _basis=new THREE.Matrix4(),WORLD_UP=V3(0,1,0);

// Public identity: MBDA, 2023 ASRAAM datasheet (88 kg, 2.9 m, 166 mm).
// https://www.mbda-systems.com/sites/mbda/files/2024-06/2023%20ASRAAM%20datasheet.pdf
// Everything below is a deliberately simplified game envelope, not engineering data.
export const AAM = Object.freeze({ name:'ASRAAM', burn:6, life:36, acquisition:12000,
  threshold:.075, cone:28, trackingCone:65 });

// Closest approach of two moving points during one simulation step. The fuse is independent
// of seeker lock: a seeker losing the target beside the nose must not disable the warhead.
export function proximityPass(a0, a1, b0, b1, radius = 18) {
  const relative = _relative.copy(a0).sub(b0);
  const travel = _travel.copy(a1).sub(a0).sub(_motion.copy(b1).sub(b0));
  const time = clamp(-relative.dot(travel) / Math.max(1e-12, travel.lengthSq()), 0, 1);
  return relative.addScaledVector(travel, time).lengthSq() <= radius * radius ? time : null;
}

export function clearSight(a,b) {
  // No sample above every piece of ground can be blocked, so only the low ones query the terrain.
  // Exact: an air-to-air ray skips the loop, and one to the ground tests its last few samples rather
  // than all 27.
  if (Math.min(a.y, b.y) > MAX_GROUND + .5) return true;
  const p=_probe;
  for(let i=1;i<28;i++) {p.lerpVectors(a,b,i/28);if(p.y<=MAX_GROUND+.5&&p.y<groundHeight(p.x,p.z)+.5)return false;}
  return true;
}

export function heatSignature(target, observer) {
  if(target.destroyed || !target.engine) return 0;
  const toward=_toward.copy(observer).sub(target.position),distance=toward.length();
  toward.normalize();
  const rear=_rear.copy(target.velocity).normalize().negate();
  const aspect=.15+.85*Math.pow(Math.max(0,rear.dot(toward)),1.6);
  const throttle=clamp(target.throttle ?? target.engine,0,1);
  // The MiG-15 has no afterburner. Other aircraft may explicitly declare one.
  const power=(.25+.75*throttle*throttle)*(target.afterburner ? 3.2 : 1);
  const atmosphere=Math.exp(-distance/Math.max(1000,target.visibility ?? 28000));
  return target.engine*power*aspect*atmosphere/(1+Math.pow(distance/2900,2));
}

export function missileStep(m, target, dt) {
  m.age+=dt;
  const speed=Math.max(1,m.velocity.length());
  const forward=m.velocity.clone().divideScalar(speed);
  let steer=V3();
  if(target && !target.destroyed && m.age>.18) {
    const delta=target.position.clone().sub(m.position);
    const los=delta.clone().normalize();
    if(forward.dot(los)>Math.cos(AAM.trackingCone*DEG) && clearSight(m.position,target.position)) {
      const closing=Math.max(150,speed-target.velocity.dot(los));
      const lead=target.velocity.clone().multiplyScalar(clamp(delta.length()/closing,0,8)*.95);
      const desired=delta.add(lead).normalize();
      steer.copy(desired).addScaledVector(forward,-desired.dot(forward));
      const demand=steer.length();
      const authority=45*9.81*clamp(Math.pow(speed/650,2),0,1);
      if(demand>0)steer.multiplyScalar(Math.min(authority,demand*speed*3.1)/demand);
    } else { m.target=null; m.lost=true; }
  }
  // Finite motor burn, drag, gravity and limited steering make a poor launch miss naturally.
  const thrust=m.age<1.5 ? 330 : m.age<AAM.burn ? 180 : 0;
  const turnLoss=steer.lengthSq()/(Math.max(150,speed)*35);
  const nextSpeed=Math.max(0,speed+(thrust-speed*speed*.000095-turnLoss)*dt);
  // Rotate the flight path without accidentally adding kinetic energy with lateral steering.
  m.velocity.addScaledVector(steer,dt).normalize().multiplyScalar(nextSpeed);
  m.velocity.y-=9.81*dt;
  m.position.addScaledVector(m.velocity,dt);
  // Detonate at the sea surface, not the DEM sea floor 12 m below it, as rockets and bombs do.
  return m.age>AAM.life || m.position.y<Math.max(JERSEY.seaLevel,groundHeight(m.position.x,m.position.z));
}

// Seconds until a missile's fuse reaches its target, or null for one that will not: its motor, its drag and the speed the
// target draws away at, along the line between them.
export function timeToHit(m, target) {
  if(!target||target.destroyed)return null;
  const los=_relative.copy(target.position).sub(m.position),away=target.velocity.dot(los)/Math.max(1,los.length());
  let gap=los.length()-18,speed=m.velocity.length(),age=m.age;
  for(const dt=.05;gap>0;age+=dt) {
    if(age>AAM.life)return null;
    speed+=((age<1.5?330:age<AAM.burn?180:0)-speed*speed*.000095)*dt;gap-=(speed-away)*dt;
  }
  return Math.max(0,age-m.age);
}

// The missile for targets on the ground, as the game has it: it falls clear for `drop` seconds, burns for `burn` at `thrust` metres
// a second squared, and coasts against `drag`. It turns at no more than `turn` metres a second squared, keeps to a height over
// its target that falls away as it nears, up to `top`, and gives up after `life`. Game figures, not a weapon's.
// All of a salvo leave alike for `alike` seconds, and then the last takes what is left of its motor at `last` of the thrust and so
// for longer: it falls behind, that whoever follows it sees the others go off ahead of it, and it reaches as far as they do.
export const BRIMSTONE = Object.freeze({ drop:.15, burn:2.6, thrust:95, alike:1, last:.18, drag:.00013, turn:260, top:210, life:45 });
// How it leaves: for up to `FAN` seconds it goes ahead on a line of its own, out to its side of the aircraft, and only then comes
// round on to its target, so that several let go together are seen apart. The lines, in degrees out and up, are for the first,
// second and third pair off the racks. A target within `NO_FAN` metres is gone for at once, and one further off after the whole
// of `FAN`.
// The ages between which a missile sent a long way stops holding about level and dives, and the slope it holds until then.
const HOLD_LEVEL=[2.6,3.4],HOLD_SLOPE=-.04;
// The missile's ages between which it may leave its own line, and between which the aircraft's hold on it lets go.
const CLEAR_OF=[.2,.45],CARRIED=[.3,.55],_turn=new THREE.Quaternion(),_still=new THREE.Quaternion();
const FAN=1.1,NO_FAN=900,ALL_FAN=2400,LANES=[[5,1.4],[10,2.8],[15,4.2]];
// `velocity` is the aircraft's, `index` the place on the racks: even ones hang on the left, odd ones on the right.
export function leaveBy(missile,flight,target,index) {
  const {velocity,attitude}=flight;
  missile.carrier=flight;missile.held={attitude:attitude.clone(),velocity:velocity.clone()};
  const [out,up]=LANES[Math.floor(index/2)%LANES.length],side=index%2?1:-1;
  const to=_relative.copy(target.position).sub(missile.position),flat=Math.hypot(to.x,to.z),speed=velocity.length();
  const off=Math.acos(clamp(to.dot(velocity)/Math.max(1,to.length()*speed),-1,1));
  // Well off the aircraft's way it has no time to spare on going ahead first.
  missile.fan=FAN*clamp((flat-NO_FAN)/(ALL_FAN-NO_FAN),0,1)*clamp(1-(off-25*DEG)/(25*DEG),0,1);
  const lane=(missile.lane||=V3()).copy(velocity).divideScalar(Math.max(1,speed));
  // Out and up are the aircraft's own, so that a line leads away from it however it is banked.
  lane.addScaledVector(_right.set(1,0,0).applyQuaternion(attitude),side*Math.tan(out*DEG));
  lane.addScaledVector(_right.set(0,1,0).applyQuaternion(attitude),Math.tan(up*DEG)).normalize();
}
// Where it can reach from: how far, how far off the way the aircraft is going, and how much room it needs to come round. A target
// nearer than `near`, or inside the circle it would turn in, is too close.
const REACH=8500,WIDEST=80*DEG,NEAR=420,ROOM=1150;
// What a target's distance counts for beside its angle off the aircraft's way when the next is chosen, in radians a metre, and
// how much better another has to be before the mark leaves the one it is on.
const FARTHER=2.5*DEG/1000,BETTER=1.5*DEG;

// Where it has to steer to meet a target: a metre up it, where it will stand once the missile has come that far.
function meeting(m,target,out) {
  const speed=Math.max(230,m.velocity.length());out.copy(target.position);
  for(let n=0;n<2;n++)ahead(target,out.distanceTo(m.position)/speed,out);
  out.y+=1;return out;
}

const _way=V3(),_across=V3(),_line=V3(),_shift=V3();
// For its first moments a missile keeps its place beside the aircraft that sent it, however that rolls, pulls or gathers
// speed, so that nothing of the airframe comes round into it. Called once a step, after the aircraft has moved.
export function carry(m,flight,dt) {
  const h=m.held,share=1-THREE.MathUtils.smoothstep(m.age,CARRIED[0],CARRIED[1]);
  if(!h||share<=0||flight.crashed)return;
  const turn=_turn.copy(h.attitude).invert().premultiply(flight.attitude).slerp(_still.identity(),1-share);
  const from=_relative.copy(m.position).sub(flight.position);
  m.position.add(_shift.copy(from).applyQuaternion(turn).sub(from));
  m.position.addScaledVector(_shift.copy(flight.velocity).sub(h.velocity),share*dt);
  m.velocity.sub(h.velocity).applyQuaternion(turn).add(h.velocity);m.lane.applyQuaternion(turn);
  h.attitude.copy(flight.attitude);
}

// One step of its flight towards a point. Its lift carries its weight once the motor is lit, so only climbing slows it.
export function brimstoneStep(m,point,dt) {
  const {drop,burn,alike}=BRIMSTONE,share=m.push??1;
  m.age+=dt;m.burning=m.age>=drop&&m.age<alike+(drop+burn-alike)/share;
  if(m.age<BRIMSTONE.drop)m.velocity.y-=9.81*dt;
  else {
    const speed=Math.max(1,m.velocity.length()),forward=_way.copy(m.velocity).divideScalar(speed);
    const to=_across.copy(point).sub(m.position),far=Math.max(1,Math.hypot(to.x,to.z));
    // The slope to the target itself, or up to the height it keeps for as long as it is under that.
    let slope=to.y/far;const under=point.y+Math.min(BRIMSTONE.top,Math.max(0,far-300)*.32)-m.position.y;
    if(under>0&&far>300)slope=Math.max(slope,Math.min(.42,under/450));
    // Over ground that rises ahead it goes up in time.
    let least=-Infinity;
    if(far>500&&m.position.y<MAX_GROUND+45)for(const on of [120,320]) {
      const floor=groundHeight(m.position.x+to.x/far*on,m.position.z+to.z/far*on)+35;least=Math.max(least,(floor-m.position.y)/on);
    }
    // A long way out it holds about level for its first seconds and dives after, so that a launch stays in the picture.
    const held=(1-THREE.MathUtils.smoothstep(m.age,HOLD_LEVEL[0],HOLD_LEVEL[1]))*clamp((far-1200)/900,0,1);
    slope+=Math.max(0,HOLD_SLOPE-slope)*held;
    slope=Math.max(slope,least);
    to.y=slope*far;to.normalize();
    // Still going out on its own line, and coming round over the last part of that time. Every one holds that line until it
    // is clear of the aircraft, however near its target or far off the way.
    const lit=m.age-BRIMSTONE.drop,out=Math.max(m.fan>lit?1-THREE.MathUtils.smoothstep(lit,m.fan*.65,m.fan):0,1-THREE.MathUtils.smoothstep(lit,CLEAR_OF[0],CLEAR_OF[1]));
    if(out>0) {
      const line=_line.copy(m.lane);line.y=Math.max(line.y,least);
      to.lerp(line.normalize(),out).normalize();
    }
    const steer=to.addScaledVector(forward,-to.dot(forward)),demand=steer.length();
    if(demand>0)steer.multiplyScalar(Math.min(BRIMSTONE.turn*clamp(speed*speed/62500,.15,1),demand*speed*4)/demand);
    const pace=Math.max(60,speed+((m.burning?BRIMSTONE.thrust*(m.age>alike?share:1):0)-speed*speed*BRIMSTONE.drag-9.81*forward.y)*dt);
    m.velocity.addScaledVector(steer,dt).normalize();
    // Ease into the last part of the arcade animation. A fast pass can otherwise
    // carry the model past its marker and make it loop back across the camera.
    const blend=clamp(1-m.position.distanceTo(point)/700,0,1);
    if(blend>0)m.velocity.lerp(_way.copy(point).sub(m.position).normalize(),1-Math.exp(-10*blend*dt)).normalize();
    m.velocity.multiplyScalar(pace);
  }
  m.position.addScaledVector(m.velocity,dt);
  return m.age>BRIMSTONE.life||m.position.y<=MAX_GROUND&&m.position.y<=Math.max(JERSEY.seaLevel,groundHeight(m.position.x,m.position.z));
}

export class Engagement {
  constructor(library,scene,effects,aircraft,audio) {
    this.library=library;this.scene=scene;this.effects=effects;this.aircraft=aircraft;this.audio=audio;
    this.airTargets=[];this.missiles=[];this.selected=null;this.elapsed=0;this.remaining=2;
    // `next` is the target the next press takes, `refused` why there is none, and `chosen` the one picked with the key.
    this.next=null;this.refused='';this.chosen=null;this.sought=0;
    this.seeker={enabled:false,warm:0,dwell:0,target:null,locked:false,direction:V3(0,0,-1)};
    // One press for every boxed target, which is how Brimstone fires unless SINGLE is chosen. The choice outlives a sortie.
    this.salvo=true;
    this.notice='';this.noticeTime=0;
    for(const route of TRAFFIC) if(library.has(route.asset)) {
      const mesh=library.asset(route.asset);scene.add(mesh);
      mesh.traverse(o=>{if(o.isMesh){o.castShadow=true;o.receiveShadow=true;}});
      // A library whose models bring their own blades has none apart.
      const rotors=[];
      if(route.asset==='tu95'&&library.has('bear_prop')) for(const x of [-14,-7,7,14]) for(const sign of [-1,1]) {
        const rotor=library.asset('bear_prop');rotor.userData.breakaway=true;rotor.position.set(x,.2,(Math.abs(x)>10?-4:-8.5)+sign*.35);mesh.add(rotor);rotors.push({mesh:rotor,axis:'z',sign});
      }
      if(route.asset==='hind'&&library.has('hind_rotor')) {
        const rotor=library.asset('hind_rotor');rotor.userData.breakaway=true;rotor.position.set(0,2.1,-.5);mesh.add(rotor);rotors.push({mesh:rotor,axis:'y',sign:1});
      }
      this.airTargets.push({route,rotors,span:route.span,view:route.view,kind:'air',name:route.name,mesh,position:mesh.position,velocity:V3(),engine:route.heat,throttle:.9,afterburner:false,hp:route.hp,maxHp:route.hp,destroyed:false,age:0,fall:V3()});
    }
    effects.engagement=this;
    for(const [i,t] of effects.targets.entries())Object.assign(t,{kind:'ground',name:t.name||`TARGET ${i+1}`,maxHp:t.maxHp||3});
    this.reset();
  }

  // Whole seconds until the next missile hits, nine at the most and 0 for none. A missile's number never goes up again. It
  // changes a little early, for the time a phone takes to turn the picture over.
  countdown(){
    let next=0;
    for(const m of this.missiles){
      const time=m.rocket?null:timeToHit(m,m.target);
      if(time===null)continue;
      m.count=Math.min(m.count??Infinity,Math.max(1,Math.ceil(time-.15)));
      if(m.count<10&&(!next||m.count<next))next=m.count;
    }
    return next;
  }
  message(text){this.notice=text;this.noticeTime=3;}
  // How to follow a munition on this tier: hold U on a keyboard, keep holding the cap on the phone. Nothing where the weapon's
  // own control says it (watchSaid). main.js sets both; notices are upper case on both tiers.
  followHint(){return this.watchSaid?'':this.touch?'HOLD THE CAP TO FOLLOW':'HOLD U TO FOLLOW';}
  away(said){this.message([said,this.followHint()].filter(Boolean).join(' · '));}
  toggleSeeker(flight=null){if(flight?.crashed)return;const s=this.seeker;s.enabled=!s.enabled;if(s.enabled){this.agm=null;this.boxed.length=0;}s.warm=0;s.dwell=0;s.target=null;s.locked=false;}
  select(flight,aim){
    const axis=aim?.direction||flight.basis().forward;
    const choices=[...this.airTargets,...this.effects.targets].filter(t=>!t.destroyed&&clearSight(flight.position,t.position));
    choices.sort((a,b)=>axis.dot(b.position.clone().sub(flight.position).normalize())-axis.dot(a.position.clone().sub(flight.position).normalize()));
    this.selected=this.chosen=choices[0]||null;this.message(this.selected?`${this.selected.name} SELECTED`:'NO VISIBLE TARGET');
    this.seek(flight);
  }

  // Each missile keeps the target it was sent at, wherever that drives.
  taken(target){return !target.destroyed&&(this.effects.bombs.some(b=>b.target===target)||!!this.effects.leaving?.some(b=>b.target===target));}
  // Why something at `position`, going at `velocity`, cannot reach a target, or nothing when it can.
  outOf(target,position,velocity){
    const to=_relative.copy(target.position).sub(position),far=to.length();
    if(far>REACH)return 'far';
    const off=Math.acos(clamp(to.dot(velocity)/Math.max(1,far*velocity.length()),-1,1));
    if(off>WIDEST)return 'wide';
    return far<NEAR+ROOM*Math.sin(off)?'near':'';
  }
  // How far a target is from where the aircraft is going, as an angle, with something added for its distance. In level flight all of
  // them are below the way ahead and only the side counts; in a dive the height does as well.
  rank(target,flight){
    const {velocity:v,position:p}=flight,side=Math.hypot(v.x,v.z),x=target.position.x-p.x,y=target.position.y-p.y,z=target.position.z-p.z,over=Math.hypot(x,z);
    const turn=side*over>1?Math.acos(clamp((v.x*x+v.z*z)/(side*over),-1,1)):0,fall=Math.atan2(v.y,side),lift=Math.atan2(y,over)-fall;
    return Math.hypot(turn,lift*clamp(-fall/(8*DEG)-.5,0,1))+Math.hypot(over,y)*FARTHER;
  }
  // Settles which target the next press takes: the one the player picked, or of those that no other missile has the one nearest to
  // where the aircraft is going. A second goes to the one that needs it most, and only once every one standing has its first.
  seek(flight){
    const was=this.next,standing=this.effects.targets.filter(t=>!t.destroyed);this.next=null;this.refused='';this.sought=0;
    if(flight.spec.store.torpedo||flight.crashed||flight.onGround)return null;
    const outOf=t=>this.outOf(t,flight.position,flight.velocity);
    if(this.chosen?.kind==='ground'){
      if(this.chosen.destroyed||this.taken(this.chosen))this.chosen=null;
      else if(!outOf(this.chosen))return this.next=this.chosen;
    }
    const free=standing.filter(t=>!this.taken(t)),near=free.filter(t=>!outOf(t));
    if(near.length){
      const rank=t=>this.rank(t,flight)-(t===was?BETTER:0);
      return this.next=near.reduce((a,b)=>rank(b)<rank(a)?b:a);
    }
    if(!standing.length)this.refused='NO TARGETS LEFT';
    else if(!free.length){
      const all=standing.filter(t=>!outOf(t)),left=t=>t.hp-STORES.brimstone.damage*this.effects.bombs.filter(b=>b.target===t).length;
      if(all.length)return this.next=all.reduce((a,b)=>left(b)>left(a)||left(b)===left(a)&&this.rank(b,flight)<this.rank(a,flight)?b:a);
      this.refused='NO TARGET IN REACH';
    } else if(standing.some(t=>!outOf(t)))this.refused='EACH TARGET AHEAD HAS ONE';
    else{const why=free.map(outOf);this.refused=why.includes('near')?'TARGET TOO CLOSE':why.includes('far')&&!why.includes('wide')?'TARGETS TOO FAR':'NO TARGET AHEAD';}
    return null;
  }
  // The press: the target that is marked, if it still stands and can still be reached.
  take(flight){
    const t=this.next;if(!t||t.destroyed||this.taken(t)||this.outOf(t,flight.position,flight.velocity))this.seek(flight);
    return this.next;
  }
  // Told of each one that has gone: it keeps its target and the mark goes to another.
  dropped(missile,target,flight){missile.target=target;if(this.chosen===target)this.chosen=null;if(this.selected===target)this.selected=null;this.seek(flight);}
  // What one in the air steers for. Its target gone, it takes the nearest standing one that no other has and that it can reach,
  // once, or goes on to where the last one stood.
  steer(missile){
    const mark=(missile.mark||=V3());
    if(missile.target.destroyed&&!missile.turned){
      const gone=missile.target;missile.turned=true;
      const next=this.effects.targets.filter(t=>!t.destroyed&&!this.taken(t)&&!this.outOf(t,missile.position,missile.velocity))
        .sort((a,b)=>a.position.distanceTo(gone.position)-b.position.distanceTo(gone.position))[0];
      if(next){missile.first||=gone;missile.target=next;}
    }
    return meeting(missile,missile.target,mark);
  }
  launch(flight){
    if(flight.spec.rockets)return this.launchRocket(flight);
    const s=this.seeker;
    if(flight.onGround||flight.crashed||flight.velocity.length()<45){this.message('LAUNCH INHIBITED');return false;}
    if(this.remaining<=0){this.message('MISSILES RELOADING');return false;}
    if(!s.locked||!s.target){this.message('NO LOCK');return false;}
    const mesh=this.library.asset('asraam');
    const position=this.aircraft.releaseMissile(2-this.remaining);mesh.position.copy(position);mesh.quaternion.copy(flight.attitude);this.scene.add(mesh);
    this.missiles.push({mesh,position:mesh.position,velocity:flight.velocity.clone().addScaledVector(flight.basis().forward,30),target:s.target,age:0,trail:0});
    this.effects.lastMunition=this.missiles[this.missiles.length-1];
    this.effects.missileLaunch?.(position,flight.velocity,flight.basis().forward);
    this.remaining--;s.locked=false;s.dwell=0;this.away('MISSILE AWAY');return true;
  }
  launchRocket(flight){
    if(flight.onGround||flight.crashed||this.rocketsRemaining<=0)return false;
    const mesh=this.library.asset('rp3');mesh.position.copy(this.aircraft.releaseRocket(16-this.rocketsRemaining));
    mesh.quaternion.copy(flight.attitude);this.scene.add(mesh);
    const rocket={mesh,position:mesh.position,velocity:flight.velocity.clone().addScaledVector(flight.basis().forward,25),age:0,rocket:true,trail:0};
    this.missiles.push(rocket);this.effects.lastMunition=rocket;this.rocketsRemaining--;
    this.effects.missileLaunch?.(rocket.position,rocket.velocity,flight.basis().forward);
    this.away('ROCKET AWAY');return true;
  }
  update(dt,flight,aim){
    // Null is off. Count down in game time so pausing freezes the warm-up.
    if(flight.onGround || flight.crashed || flight.bombs<=0)this.agm=null;
    else if(this.agm>0)this.agm=Math.max(0,this.agm-dt);
    this.aim=aim;
    if(flight.spec.rockets&&this.rocketsRemaining===0&&!flight.crashed){
      this.rocketReload=(this.rocketReload||0)+dt;
      if(this.rocketReload>=20){this.rocketsRemaining=16;this.rocketReload=0;this.aircraft.resetRockets();}
    }
    if (this.remaining === 0 && !flight.crashed) {
      this.reloadTime = (this.reloadTime || 0) + dt;
      if (this.reloadTime >= 20) { this.remaining=2; this.reloadTime=0; this.aircraft.resetMissiles(); }
    }
    this.elapsed+=dt;this.noticeTime=Math.max(0,this.noticeTime-dt);
    for(const target of this.airTargets) {
      (target.previousPosition ||= V3()).copy(target.position);
      if(target.destroyed){
        target.age+=dt;
        if(target.age>=45){
          target.destroyed=false;target.hp=target.maxHp;target.engine=target.route.heat;target.impacted=false;target.age=0;target.mesh.visible=true;
          this.effects.mend(target);
          // A previous missile must not acquire this new life through a stale object reference.
          for(const m of this.missiles)if(m.target===target)m.target=null;
          if(this.seeker.target===target){this.seeker.target=null;this.seeker.locked=false;this.seeker.dwell=0;}
          trafficPose(target,this.elapsed);target.previousPosition.copy(target.position);
          this.message(`${target.name.toUpperCase()} BACK ON THE RANGE`);
          continue;
        }
        if (!target.impacted) {
          target.fall.y-=9.81*dt;target.fall.multiplyScalar(Math.exp(-dt*.04));
          target.position.addScaledVector(target.fall,dt);
          this.tumble(target,dt);
          if(target.cookOff!==null&&target.age>=target.cookOff){target.cookOff=null;this.effects.explosion(target.position,target.route.death.again||.4,target.fall);if(target.route.death.again)this.effects.shed(target);}
          // Over the sea the wreck stops at the surface and goes under after its splash, rather
          // than settling on the sea bed where it drew, still burning, through the water.
          const ground=groundHeight(target.position.x,target.position.z),sea=ground<JERSEY.seaLevel;
          if(target.position.y<=(sea?JERSEY.seaLevel:ground+2)){
            target.position.y=sea?JERSEY.seaLevel:ground+2;target.impacted=true;target.fall.set(0,0,0);
            this.effects.detonate('wreckage',target.position);
            if(sea)target.mesh.visible=false;else this.effects.addCrater(target.position,13);
          }
        }
        if(target.mesh.visible)this.effects.burningTrail(target,target.fall,dt,target.route.death);
        continue;
      }
      trafficPose(target,this.elapsed);
      for(const rotor of target.rotors)rotor.mesh.rotation[rotor.axis]+=dt*35*rotor.sign;
      const forward=_forward.copy(target.velocity).normalize(),right=_right.copy(forward).cross(WORLD_UP).normalize(),up=_up.copy(right).cross(forward);
      _basis.makeBasis(right,up,_back.copy(forward).negate());target.mesh.quaternion.setFromRotationMatrix(_basis);target.mesh.rotateZ(target.route.bank);
      // One that has lost most of its hit points flies on trailing smoke.
      if(target.hp<target.maxHp*.5)this.effects.damageTrail(target,dt);
    }
    const s=this.seeker;
    // A lost aircraft's seeker is dead, and so is its tone.
    if(flight.crashed)Object.assign(s,{enabled:false,warm:0,dwell:0,target:null,locked:false,status:''});
    if(s.enabled){
      s.warm=Math.min(1,s.warm+dt/1.4);
      const axis=flight.basis().forward;
      // The small circle is the seeker head; the larger circle is the acquisition envelope.
      s.direction.copy(axis);
      // One pass: the cone, then line of sight, then range and heat, keeping the hottest candidate
      // (the first of equals, as the stable sort it replaces did) and counting each stage for the status.
      const coneCos=Math.cos(AAM.cone*DEG);
      let inCone=0,visible=0,target=null,hottest=-Infinity;
      for(const t of this.airTargets){
        if(t.destroyed)continue;
        if(!(axis.dot(_axisToTarget.copy(t.position).sub(flight.position).normalize())>coneCos))continue;
        inCone++;
        if(!clearSight(flight.position,t.position))continue;
        visible++;
        if(!(t.position.distanceTo(flight.position)<AAM.acquisition))continue;
        const heat=heatSignature(t,flight.position);
        if(heat>AAM.threshold&&heat>hottest){hottest=heat;target=t;}
      }
      if(target!==s.target)s.dwell=0;
      s.target=target;s.dwell=target&&s.warm===1?Math.min(1,s.dwell+dt/.65):0;s.locked=s.dwell===1;
      // The key is named only where there is one and pressing it would fire.
      const fires=!this.touch&&!flight.onGround&&this.remaining>0&&flight.velocity.length()>=45;
      s.status=s.warm<1?'SEEKER WARMING':s.locked?(fires?'LOCKED. PRESS 5 TO FIRE.':'LOCKED'):target?'LOCKING':
        visible?'WEAK HEAT SIGNAL. GET CLOSER OR FLY BEHIND THE TARGET.':inCone?'TARGET HIDDEN':'NO TARGET';
      if(target)s.direction.copy(target.position).sub(flight.position).normalize();
    }
    // A destroyed target is not still the selected one when it comes back.
    if(this.selected?.destroyed)this.selected=null;
    if(this.chosen?.destroyed)this.chosen=null;
    if((this.sought+=dt)>=.1||this.next?.destroyed)this.seek(flight);
    for(let i=this.missiles.length-1;i>=0;i--){
      const m=this.missiles[i],before=_before.copy(m.position);
      (m.previousPosition ||= V3()).copy(before);
      let expired;
      if(m.rocket){
        m.age+=dt;
        if(m.age<1.1)m.velocity.addScaledVector(m.velocity.clone().normalize(),220*dt);
        m.velocity.multiplyScalar(Math.exp(-dt*.018));m.velocity.y-=9.81*dt;m.position.addScaledVector(m.velocity,dt);
        expired=m.age>18||m.position.y<=Math.max(JERSEY.seaLevel,groundHeight(m.position.x,m.position.z));
      } else expired=missileStep(m,m.target,dt);
      m.mesh.quaternion.setFromUnitVectors(V3(0,0,-1),m.velocity.clone().normalize());
      m.trail+=dt;
      if(m.age<(m.rocket?1.1:AAM.burn)) this.effects.missilePlume?.(m,dt);
      let hit = null;
      if (m.age > .2) for (const target of this.airTargets) {
        if (target.destroyed) continue;
        const time = proximityPass(before, m.position, target.previousPosition || target.position, target.position,m.rocket?targetRadius(target):18);
        if (time !== null) { hit = target; m.position.lerpVectors(before, _end.copy(m.position), time); break; }
      }
      if(m.rocket&&!hit)for(const t of this.effects.targets)if(!t.destroyed&&proximityPass(before,m.position,t.position,t.position,t.ship?20:7)!==null){hit=t;break;}
      if(expired||hit){
        m.expired=true;
        // It goes off on whatever it reached, the ground included; a missile that ran out of time does not.
        const victim=hit||m.rocket||m.age<=AAM.life?this.effects.detonate(m.rocket?'rocket':'missile',m.position,hit):null;
        m.strike={target:victim,position:m.position.clone()};
        this.scene.remove(m.mesh);this.missiles.splice(i,1);
      }
    }
    this.audio?.seeker?.(s.enabled,s.locked,!!s.target);
  }
  // How a wreck turns as it falls. Only its attitude: the path is the fall's own.
  tumble(target,dt){
    const spin=target.spin,build=1-Math.exp(-target.age/spin.settle);
    target.mesh.rotateY(spin.yaw*build*dt);target.mesh.rotateX(-spin.drop*build*dt);target.mesh.rotateZ(spin.roll*build*dt);
    for(const rotor of target.rotors)rotor.mesh.rotation[rotor.axis]+=dt*35*rotor.sign*Math.exp(-target.age*.6);
  }
  reset(){
    this.rocketsRemaining=16;this.rocketReload=0;this.aircraft.resetRockets?.();
    this.reloadTime=0;
    this.boxed=[];this.agm=null;
    this.remaining=2;this.selected=this.chosen=null;this.elapsed=0;this.next=null;this.refused='';this.sought=0;
    Object.assign(this.seeker,{enabled:false,warm:0,dwell:0,target:null,locked:false,status:''});
    for(const m of this.missiles)this.scene.remove(m.mesh);this.missiles.length=0;
    for(const t of this.airTargets){t.destroyed=false;t.hp=t.maxHp;t.engine=t.route.heat;t.mesh.visible=true;t.age=0;t.impacted=false;this.effects.mend(t);trafficPose(t,0);}
    this.aircraft.resetMissiles?.();this.notice='';this.noticeTime=0;
  }
}
