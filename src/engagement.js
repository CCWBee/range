// Small sortie mechanics. Public names and silhouettes, deliberately simplified game dynamics.
// The seeker and steering are tuned for readable gameplay, not a real weapon performance model.
import * as THREE from '../vendor/three.module.js';
import { groundHeight, bombStep, MAX_GROUND } from '../physics.js';
import { TRAFFIC, trafficPose } from './traffic.js';
import { JERSEY } from './jersey.js';
import { targetRadius } from './damage.js';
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
  // Exact: an air-to-air ray skips the loop, and a laser ray from a falling bomb to the ground tests
  // its last few samples rather than all 27 (the impact predictor runs it every step, ten times a
  // second).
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

export function guidedBombStep(b, laser, dt, sees = clearSight) {
  b.age=(b.age||0)+dt;
  if(laser?.active && b.guided && b.age>.6 && b.velocity.length()>35 && sees(b.position,laser.point)) {
    const desired=laser.point.clone().sub(b.position).normalize();
    const path=b.velocity.clone().normalize();
    if(path.dot(desired)>.35) {
      const distance=b.position.distanceTo(laser.point);
      const gain=Math.max(48,b.velocity.lengthSq()/Math.max(40,distance)*3);
      const steer=desired.addScaledVector(path,-desired.dot(path)).multiplyScalar(gain);
      // Compensate the component of gravity across the flight path. Pure pursuit alone keeps
      // steepening the descent and makes even a well-centred release land short of the spot.
      steer.addScaledVector(V3(0,1,0).addScaledVector(path,-path.y),9.81);
      if(steer.length()>20)steer.setLength(20);
      b.velocity.addScaledVector(steer,dt);
    }
  }
  return bombStep(b,dt);
}

// Use a bounded prediction, but never label an airborne timeout as an impact. A climbing release
// can stay aloft far longer than a level drop at the same altitude. `aim(b, seconds)` moves the laser's
// point on as the bomb falls, for a target that drives. That, and whether the point is in sight, are most of
// the work, so both are asked five times a second. `b.age` ends as the time it takes to fall.
export function predictBombImpact(position, velocity, laser, aim = null, age = 0) {
  const b = { position: position.clone(), velocity: velocity.clone(), guided: true, age };
  let i = 0, seen = null; const sees = (from, to) => seen ??= clearSight(from, to);
  for (; i < 1200; i++) { if (i % 6 === 0) { seen = null; aim?.(b, i / 30); } if (guidedBombStep(b, laser, 1 / 30, sees)) { b.position.seconds = i / 30; return b.position; } }
  return null;
}

// Where a bomb has to steer to meet a target: a metre up it, where it will stand once the bomb has come that far. `later` is how
// long from now the bomb is where `b` says.
function meeting(b, target, later, out) {
  const speed=Math.max(35,b.velocity.length());ahead(target,later,out);
  for(let n=0;n<2;n++)ahead(target,later+out.distanceTo(b.position)/speed,out);
  out.y+=1;return out;
}

const LASER_ON='LASER ON';
// How far the designator reaches, how far off the aim a target may lie and still be in view, and how near a bomb must come to
// one it is said to hit. A target's own size is added to the last.
const REACH=6500,IN_VIEW=Math.cos(45*DEG),CLOSE=9;
// How much nearer the aim another target must lie before a mark that nobody put by hand goes over to it, so that it never flickers.
const NEARER=1*DEG;

export class Engagement {
  constructor(library,scene,effects,aircraft,audio) {
    this.library=library;this.scene=scene;this.effects=effects;this.aircraft=aircraft;this.audio=audio;
    this.airTargets=[];this.missiles=[];this.selected=null;this.elapsed=0;this.remaining=2;
    // `held` is a mark put there by hand, which stays until its bomb is away; `chosen` is the target picked with the key.
    this.laser={active:false,point:V3(),target:null,held:false};this.chosen=null;this.sought=0;
    this.seeker={enabled:false,warm:0,dwell:0,target:null,locked:false,direction:V3(0,0,-1)};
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
  toggleSeeker(flight=null){if(flight?.crashed)return;const s=this.seeker;s.enabled=!s.enabled;s.warm=0;s.dwell=0;s.target=null;s.locked=false;}
  // Off says nothing of its own; a notice still saying it is on goes with it.
  laserOff(){if(this.selected!==this.chosen)this.selected=null;this.laser.active=false;this.laser.held=false;if(this.notice===LASER_ON)this.noticeTime=0;}
  select(flight,aim){
    const axis=aim?.direction||flight.basis().forward;
    const choices=[...this.airTargets,...this.effects.targets].filter(t=>!t.destroyed&&clearSight(flight.position,t.position));
    choices.sort((a,b)=>axis.dot(b.position.clone().sub(flight.position).normalize())-axis.dot(a.position.clone().sub(flight.position).normalize()));
    this.selected=this.chosen=choices[0]||null;this.message(this.selected?`${this.selected.name} SELECTED`:'NO VISIBLE TARGET');
    // With the laser on, the mark goes to the one picked.
    if(this.laser.active&&this.selected?.kind==='ground'&&this.sighted(this.selected,flight))this.mark(this.selected,true);
  }

  // Each bomb goes to the target it was dropped at, wherever that drives, so the mark is free for the next one.
  taken(target){return this.effects.bombs.some(b=>b.target===target);}
  sighted(target,flight){return target.position.distanceTo(flight.position)<=REACH&&clearSight(flight.position,target.position);}
  inView(target,flight,aim){return this.bearing(target,flight,aim)>IN_VIEW;}
  bearing(target,flight,aim){return (aim?.direction||_forward.set(0,0,-1).applyQuaternion(flight.attitude)).dot(_toward.copy(target.position).sub(flight.position).normalize());}
  angle(target,flight,aim){return Math.acos(clamp(this.bearing(target,flight,aim),-1,1));}
  mark(target,held){Object.assign(this.laser,{active:true,target,held});this.laser.point.copy(target.position);this.laser.point.y+=1;this.selected=target;}

  // Where a bomb let go now would land, going for a target or, with none, falling. `hits` says that it gets there, and the point
  // is then given where the target stands now and not where the two will meet.
  impact(flight,target){
    const up=flight.basis().up;return this.foresee(flight.position.clone().addScaledVector(up,-.7),flight.velocity.clone().addScaledVector(up,-2),target);
  }
  foresee(position,velocity,target,age=0){
    const laser={active:!!target,point:V3()},point=predictBombImpact(position,velocity,laser,target?(b,later)=>meeting(b,target,later,laser.point):null,age);
    if(!point||!target)return {point,target,hits:false};
    const there=ahead(target,point.seconds,_end),hits=point.distanceTo(there)<CLOSE+targetRadius(target);
    if(hits)point.sub(there).add(target.position);
    return {point,target,hits};
  }
  nearest(flight,aim,free=true){
    return this.effects.targets.filter(t=>!t.destroyed&&this.inView(t,flight,aim)&&!(free&&this.taken(t))&&this.sighted(t,flight))
      .sort((a,b)=>this.bearing(b,flight,aim)-this.bearing(a,flight,aim));
  }
  // The standing target nearest the aim. With `now`, for a bomb about to be let go, the nearest that it would reach, if it would
  // reach any.
  pick(flight,aim,free=true,now=true){
    const near=this.nearest(flight,aim,free);
    if(!now)return near.length?{target:near[0]}:null;
    let first=null;
    for(const t of near.slice(0,3)){const found=this.impact(flight,t);if(found.hits)return found;first||=found;}
    return first;
  }
  // What the bomb's one button would do now: with the laser off it marks what is ahead before it lets go.
  prospect(flight){
    if(this.laser.active)return this.impact(flight,this.laser.target);
    return this.oneButton?.()&&(this.own(flight)||this.pick(flight,this.aim)||this.effects.bombs.length&&this.pick(flight,this.aim,false))||this.impact(flight,null);
  }
  own(flight){const t=this.chosen;return t?.kind==='ground'&&!t.destroyed&&this.inView(t,flight,this.aim)&&this.sighted(t,flight)?this.impact(flight,t):null;}

  // Told of every guided bomb let go. It keeps the target under the mark, and the mark moves on.
  dropped(bomb,flight){
    bomb.target=this.laser.active?this.laser.target:null;if(bomb.target)this.given(bomb.target,flight);
  }
  given(target,flight){
    if(this.chosen===target)this.chosen=null;
    if(this.laser.target===target){this.laser.held=false;this.moveOn(flight);}
  }
  // The laser switched on with bombs already falling free: each takes a target of its own, the one under the mark first, and then
  // whichever is nearest the aim of those without a bomb that it can still reach.
  bringIn(flight){
    const {target}=this.laser,free=this.effects.bombs.filter(b=>b.guided&&!b.target);
    for(const b of free){
      const reaches=t=>this.foresee(b.position,b.velocity,t,b.age).hits;
      b.target=this.chosen===target||!this.taken(target)&&reaches(target)?target:this.nearest(flight,this.aim).find(t=>t!==target&&reaches(t))||target;
      if(this.chosen===b.target)this.chosen=null;
    }
    if(free.some(b=>b.target===target))this.given(target,flight);
  }
  moveOn(flight){const next=this.own(flight)||this.pick(flight,this.aim);if(next)this.mark(next.target,false);return !!next;}
  // A mark that moved there by itself is not left where the player cannot see it, nor on a target that already has its bomb while
  // another has none, and it goes with the aim to another that a bomb would reach. On the one button it goes out when the bombs are
  // down, and the next press marks what is ahead then.
  tend(dt,flight){
    if(!this.laser.active||this.laser.held||(this.sought+=dt)<.25)return;
    this.sought=0;
    if(this.oneButton?.()&&!this.effects.bombs.length){this.laserOff();return;}
    const {target}=this.laser;if(this.taken(target)||!this.inView(target,flight,this.aim)){this.moveOn(flight);return;}
    const off=this.angle(target,flight,this.aim)-NEARER;
    const better=this.own(flight)?.target||this.nearest(flight,this.aim).slice(0,3).find(t=>t!==target&&this.angle(t,flight,this.aim)<off&&this.impact(flight,t).hits);
    if(better)this.mark(better,false);
  }
  // What a falling bomb steers for. Its target gone, it takes the nearest one standing that it can reach, one without a bomb before
  // one with, or goes on to where the last one stood.
  steer(bomb){
    const mark=(bomb.mark||={active:false,point:V3()});mark.active=!!bomb.target;if(!bomb.target)return mark;
    if(bomb.target.destroyed&&bomb.lost!==bomb.target){
      const gone=bomb.lost=bomb.target;
      const next=this.effects.targets.filter(t=>!t.destroyed&&t.position.distanceTo(gone.position)<REACH)
        .sort((a,b)=>this.taken(a)-this.taken(b)||a.position.distanceTo(gone.position)-b.position.distanceTo(gone.position))
        .find(t=>this.foresee(bomb.position,bomb.velocity,t,bomb.age).hits);
      if(next)bomb.target=next;
    }
    meeting(bomb,bomb.target,0,mark.point);return mark;
  }
  // `button` is the one button, which marks what is ahead for itself; else it is the laser's own key.
  designate(flight,aim,button=false){
    if(!flight.spec.designator){this.laser.active=false;this.message(flight.spec.text.noDesignator);return;}
    if(this.laser.active){this.laserOff();return;}
    this.aim=aim;
    let target=button?this.own(flight)?.target:this.selected?.kind==='ground'&&!this.selected.destroyed?this.selected:null;
    if(!target)target=(this.pick(flight,aim,true,button)||this.pick(flight,aim,false,button))?.target;
    if(!target)target=this.effects.targets.filter(t=>!t.destroyed&&this.bearing(t,flight,aim)>(button?IN_VIEW:0)).sort((a,b)=>this.bearing(b,flight,aim)-this.bearing(a,flight,aim))[0];
    const refused=!target?'NO TARGET':target.position.distanceTo(flight.position)>REACH?'OUT OF LASER RANGE':
      !clearSight(flight.position,target.position)?'TARGET HIDDEN':null;
    if(refused){this.message(refused);return;}
    this.mark(target,!button);
    // The laser switched on after a bomb was let go without it still brings that bomb in.
    if(!button)this.bringIn(flight);
    this.message(LASER_ON);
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
    // A destroyed target frees the designator for the next one, and is not still the chosen one when it comes back.
    if(this.selected?.destroyed)this.selected=null;
    if(this.chosen?.destroyed)this.chosen=null;
    if(this.laser.active&&this.laser.target?.destroyed)this.laserOff();
    this.tend(dt,flight);
    if(this.laser.active){
      if(this.laser.target){this.laser.point.copy(this.laser.target.position);this.laser.point.y+=1;}
      const lost=flight.position.distanceTo(this.laser.point)>7000?'OUT OF RANGE':clearSight(flight.position,this.laser.point)?null:'TARGET HIDDEN';
      if(lost){this.laserOff();this.message(`LASER LOST: ${lost}`);}
    }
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
    this.remaining=2;this.selected=this.chosen=null;this.elapsed=0;Object.assign(this.laser,{active:false,target:null,held:false});
    Object.assign(this.seeker,{enabled:false,warm:0,dwell:0,target:null,locked:false,status:''});
    for(const m of this.missiles)this.scene.remove(m.mesh);this.missiles.length=0;
    for(const t of this.airTargets){t.destroyed=false;t.hp=t.maxHp;t.engine=t.route.heat;t.mesh.visible=true;t.age=0;t.impacted=false;this.effects.mend(t);trafficPose(t,0);}
    this.aircraft.resetMissiles?.();this.notice='';this.noticeTime=0;
  }
}
