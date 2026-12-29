// Behaviour checks for the connected sortie, independent of the graphics driver.
import assert from 'node:assert/strict';
import * as THREE from '../vendor/three.module.js';
import { Flight, bombStep, groundHeight } from '../physics.js';
import { Instructor } from '../control.js';
import { Input } from '../src/input.js';
import { ChaseCamera, MunitionCamera } from '../src/camera.js';
import { AAM, Engagement, heatSignature, missileStep, guidedBombStep, predictBombImpact, proximityPass, timeToHit } from '../src/engagement.js';
import { Effects } from '../src/effects.js';
import { Hud } from '../src/hud.js';
import { Aircraft } from '../src/aircraft.js';
import { JERSEY } from '../src/jersey.js';
import { releaseBomb } from '../src/touch.js';

const V3=(...v)=>new THREE.Vector3(...v), dt=1/120;
const pass=(name,data={})=>console.log('PASS',name,JSON.stringify(data));
function airborne(direction=V3(0,0,-1)) {
  const f=new Flight(); f.position.set(0,2200,0);f.velocity.copy(direction).multiplyScalar(250);
  f.attitude.setFromUnitVectors(V3(0,0,-1),direction);f.gear=false;f.gearPosition=0;
  f.onGround=false;f.grounded=false;f.airborneTime=30;f.throttle=f.spool=1.1;return f;
}

globalThis.window=Object.assign(new EventTarget(),{innerWidth:1920,innerHeight:1080});
globalThis.document=new EventTarget();
{
  const canvas=new EventTarget();document.pointerLockElement=canvas;
  const input=new Input(canvas),camera=new THREE.PerspectiveCamera(54,16/9);
  const initial=input.aim(camera).direction.clone();
  const radiansPerPixel=2*Math.tan(camera.fov*Math.PI/360)/window.innerHeight;
  input.pendingMouse.x=Math.PI/radiansPerPixel;
  assert(input.aim(camera).direction.dot(initial)<-.999,'Mouse must reach behind the aircraft');
  assert(input.aimBehind&&input.aimOffscreen,'Behind-camera aim needs an edge marker');
  input.pendingMouse.x=Math.PI/radiansPerPixel;
  assert(input.aim(camera).direction.distanceTo(initial)<1e-8,'Mouse must complete 360 degrees');
  input.pendingMouse.y=-Math.PI/2/radiansPerPixel;
  assert(input.aim(camera).direction.y>.999,'Mouse must reach straight up');
  for(const [code,axis,expected] of [['KeyW','pitch',-1],['KeyS','pitch',1],['KeyA','roll',-1],['KeyD','roll',1],['KeyQ','yaw',-1],['KeyE','yaw',1]]) {
    input.keys=new Set([code]);const commands=input.commands();assert.equal(commands[axis],expected);assert.equal(commands.throttle,0);
  }
  input.keys=new Set(['ControlLeft']);
  assert(input.commands({throttle:0,gearPosition:1}).brake);
  assert(!input.commands({throttle:.2,gearPosition:1}).brake);
  assert(!input.commands({throttle:0,gearPosition:0}).brake);
  assert(!input.commands({throttle:0,gearPosition:1}).airbrake);
  pass('360 degree mouse, WASDQE axes and Ctrl idle brakes');
  input.keys.clear();input.centreCursor();const f=airborne(),chase=new ChaseCamera(16/9);
  chase.update(dt,f,null,true,true,input);const aim=input.aim(chase.camera),saved=aim.direction.clone();
  const before=chase.camera.position.clone();input.keys.add('KeyC');input.look.set(1,.3);input.returningLook=true;
  chase.update(dt,f,aim,true,false,input);
  assert(chase.camera.position.distanceTo(before)>10,'C must visibly orbit the aircraft');
  assert(input.aim(chase.camera).direction.distanceTo(saved)<1e-9,'Free look must preserve the flight target');
  input.keys.clear();for(let i=0;i<180;i++)chase.update(dt,f,aim,true,false,input);
  assert(!input.returningLook&&input.look.length()===0,'C release must return to flight view');
  pass('C free look preserves aim and returns');
  input.running=true;
  let instructorToggles=0;input.on('instructor',()=>instructorToggles++);
  window.dispatchEvent(Object.assign(new Event('keydown'),{code:'KeyU',repeat:false}));
  assert(input.keys.has('KeyU')&&instructorToggles===0,'U must be held camera input, never an instructor toggle');
  document.dispatchEvent(Object.assign(new Event('mousemove'),{movementX:100,movementY:100}));
  assert.equal(input.pendingMouse.lengthSq(),0,'Munition-view mouse movement must not redirect the aircraft');
  input.keys.clear();input.keys.add('KeyC');
  document.dispatchEvent(Object.assign(new Event('mousemove'),{movementX:10,movementY:10}));
  assert(input.look.x>0&&input.look.y<0,'Only vertical freelook direction must be inverted');
  input.keys.clear();
  canvas.dispatchEvent(Object.assign(new Event('mousedown'),{button:2}));
  chase.update(dt,f,aim,true,true,input);assert.equal(chase.camera.fov,26);
  window.dispatchEvent(Object.assign(new Event('mouseup'),{button:2}));
  chase.update(dt,f,aim,true,true,input);assert(chase.camera.fov>45);
  pass('U preserves instructor, vertical-only freelook inversion, held right-mouse zoom');
}
delete globalThis.window;delete globalThis.document;

{
  const report=[];
  for(const direction of [V3(1,0,0),V3(.05,0,1).normalize(),V3(0,.8,-.6)]) {
    const f=airborne(),instructor=new Instructor();let peakG=0;
    for(let i=0;i<4800;i++){f.step(dt,instructor.update(dt,f,{active:true,direction},{}));peakG=Math.max(peakG,f.load);}
    const error=f.velocity.angleTo(direction)*180/Math.PI;
    assert(!f.crashed&&error<5&&peakG>5&&peakG<11,`Large mouse requests must pull hard and catch the direction: error ${error}, peak ${peakG}`);
    report.push({errorDegrees:+error.toFixed(2),peakG:+peakG.toFixed(2)});
  }
  pass('hard mouse pull and reversal',report);
}

{
  const target={position:V3(0,1000,-1000),velocity:V3(0,0,-200),engine:1,destroyed:false};
  const rear=heatSignature(target,V3(0,1000,0)),front=heatSignature(target,V3(0,1000,-2000));
  assert(rear>front*5);target.destroyed=true;assert.equal(heatSignature(target,V3()),0);
  const times=[];
  for(const step of [1/60,1/120]) {
    const t={position:V3(0,1000,-1800),velocity:V3(0,0,-200)},m={position:V3(0,1000,0),velocity:V3(0,0,-230),age:0,target:t};
    let closest=1e9,maxSpeed=0,time=0;
    for(;time<22;time+=step){t.position.addScaledVector(t.velocity,step);const before=m.position.clone();if(missileStep(m,m.target,step))break;
      closest=new THREE.Line3(before,m.position).closestPointToPoint(t.position,true,V3()).distanceTo(t.position);
      maxSpeed=Math.max(maxSpeed,m.velocity.length());if(closest<11)break;
    }
    assert(closest<11&&time<10&&maxSpeed<1000,'Extended motor must reach an intercept');times.push(time);
  }
  assert(Math.abs(times[0]-times[1])<.06,'Missile intercept must be stable at 60 and 120 Hz');
  const coastTest={position:V3(0,5000,0),velocity:V3(0,0,-700),age:AAM.burn+.1};
  missileStep(coastTest,null,.1);
  assert(coastTest.velocity.length()<700,'Motor must stop accelerating after its finite burn');
  const lost={position:V3(0,1000,0),velocity:V3(0,0,-300),age:1,target:{position:V3(0,1000,1000),velocity:V3()}};
  missileStep(lost,lost.target,dt);assert(lost.lost&&lost.target===null,'Target behind the seeker must break tracking');
  pass('heat aspect, finite motor, interception and lock loss',{rear,front,interceptSeconds:times});
}

{
  const report=[];
  for(const active of [false,true])for(const step of [1/60,1/120]) {
    const b={position:V3(-1000,600,-2600),velocity:V3(0,-2,-180),guided:true,age:0};
    const laser={active,point:V3(-850,1,-4400)};
    let t=0;for(;t<30;t+=step)if(guidedBombStep(b,laser,step))break;
    const miss=b.position.distanceTo(laser.point);
    assert(active?miss<8:miss>140,'Laser must correct a release that misses ballistically');
    report.push({laser:active,step,missMetres:+miss.toFixed(2)});
  }
  const b={position:V3(0,500,0),velocity:V3(0,-2,-180),guided:true,age:2};
  const reference={position:b.position.clone(),velocity:b.velocity.clone()};
  for(let i=0;i<120;i++){guidedBombStep(b,{active:false,point:V3(400,0,-1000)},dt);bombStep(reference,dt);}
  assert(b.position.distanceTo(reference.position)<1e-9,'Laser off must return to pure ballistics');
  pass('laser correction, ballistics and frame independence',report);
}

{
  // Real gameplay objects with mesh-only stand-ins: release, damage, wrecks and reset together.
  const scene=new THREE.Scene(),library={has:()=>true,asset:()=>new THREE.Group()};
  const effects=new Effects(library,scene,new THREE.PlaneGeometry(1,1),null);
  let released=0;const f=airborne(V3(1,0,0));f.position.set(-2500,1050,-2300);
  const aircraft={releaseMissile:()=>{released++;return f.position.clone();},resetMissiles:()=>{released=0;}};
  const e=new Engagement(library,scene,effects,aircraft,null);e.toggleSeeker();
  assert(!e.launch(f)&&released===0,'Launch without lock must keep the store attached');
  for(let i=0;i<260;i++)e.update(dt,f,null);
  assert(e.seeker.locked,'Rear-aspect target must acquire after warm-up and dwell');
  assert(e.launch(f)&&released===1&&e.remaining===1,'Launch must consume one visible store');
  for(let i=0;i<1800&&!e.airTargets[0].destroyed;i++)e.update(dt,f,null);
  assert(e.airTargets[0].destroyed&&e.airTargets[0].engine===0,'Missile must kill the looping air target and its heat signature');
  const ground=effects.targets[0];effects.detonate('paveway',ground.position);
  assert(ground.destroyed&&ground.wreck&&!ground.mesh.visible&&effects.rangeHit===1,'Blast must leave a persistent ground wreck');
  e.update(2,f,null);assert(e.airTargets[0].destroyed,'Air target must stay destroyed');
  e.reset();effects.reset();assert(e.remaining===2&&released===0&&!ground.destroyed&&!e.airTargets[0].destroyed);
  pass('connected seeker, release, looping target kill, ground wreck and reset');
  const ship=effects.targets.find(t=>t.ship);
  effects.detonate('paveway',ship.position);effects.update(.1,f,new THREE.PerspectiveCamera(),0);
  assert(ship.destroyed&&ship.mesh.visible&&ship.smokeSource&&ship.mesh.position.y<ship.home.y,'Ship must retain its burning, settling hull');
  // The designator lets go of a target once it is destroyed, so the next release can take another.
  effects.reset();e.reset();
  const dead=effects.targets[0],next=effects.targets[1],overhead=airborne();
  overhead.position.copy(dead.position).add(V3(0,900,600));
  e.selected=dead;e.designate(overhead,null);
  assert(e.laser.active&&e.laser.target===dead);
  effects.detonate('paveway',dead.position,dead);e.update(dt,overhead,null);
  assert(!e.laser.active,'A destroyed target must not hold the laser');
  assert.equal(e.noticeTime,0,'and the notice that said it was on goes with it');
  e.designate(overhead,{direction:next.position.clone().sub(overhead.position).normalize()});
  assert(e.laser.active&&e.laser.target===next,'and one press designates the next target');
  // A minute later it stands again, and it must not draw the laser away from what is aimed at now.
  e.laserOff();dead.destroyed=false;dead.hp=dead.maxHp;
  e.selected=dead;effects.detonate('paveway',dead.position,dead);e.update(dt,overhead,null);dead.destroyed=false;dead.hp=dead.maxHp;
  e.designate(overhead,{direction:next.position.clone().sub(overhead.position).normalize()});
  assert.equal(e.laser.target,next,'a target killed and back again is no longer the selected one');
  // The phone has no key that selects, so its cap always asks for what is ahead.
  e.laserOff();e.selected=dead;const load=effects.dropBomb;effects.dropBomb=()=>true;
  releaseBomb(e,effects,Object.assign(overhead,{bombs:4}),{},{direction:next.position.clone().sub(overhead.position).normalize()});effects.dropBomb=load;
  assert.equal(e.laser.target,next,'PAVEWAY on the phone takes the target ahead, not the last one designated');
  // A lost aircraft's seeker goes quiet and cannot be switched on again.
  const tones=[];e.audio={seeker:(on)=>tones.push(on)};
  e.toggleSeeker(overhead);e.update(dt,overhead,null);assert.equal(tones.at(-1),true);
  overhead.crashed=true;e.update(dt,overhead,null);
  assert(!e.seeker.enabled&&tones.at(-1)===false,'A crash must silence the seeker');
  e.toggleSeeker(overhead);assert(!e.seeker.enabled,'and a wreck cannot warm it again');
  e.audio=null;
  pass('the laser leaves a destroyed target and a crash silences the seeker');
  // The last bomb away is remembered past the reload, until the next sortie.
  aircraft.releaseStore=()=>overhead.position.clone();overhead.crashed=false;overhead.bombs=2;effects.reset();
  assert(effects.dropBomb(overhead,aircraft)&&!effects.bombsSpent);assert(effects.dropBomb(overhead,aircraft)&&effects.bombsSpent);
  overhead.bombs=4;assert(effects.bombsSpent,'a reload does not clear it');effects.reset();assert(!effects.bombsSpent,'a new sortie does');
  pass('the last bomb away is remembered until the next sortie');
  let bombReloads=0;aircraft.resetStores=()=>bombReloads++;
  f.bombs=0;f.rounds=0;e.remaining=0;
  for(let i=0;i<110;i++){effects.update(.1,f,null,0);e.update(.1,f,null);}
  assert.equal(f.rounds,0);assert.equal(f.bombs,0);assert.equal(e.remaining,0);
  for(let i=0;i<150;i++){effects.update(.1,f,null,0);e.update(.1,f,null);}
  assert.equal(f.rounds,150);assert.equal(f.bombs,4);assert.equal(e.remaining,2);assert.equal(bombReloads,1);
  effects.reset();assert(!ship.destroyed&&ship.mesh.position.equals(ship.home));
  pass('burning ship target, empty-store reload timers and reset');
}
{
  const grey=new THREE.Texture({width:2048,height:2048}),heritage=new THREE.Texture({width:1254,height:1254}),original=grey.image;
  const material={map:grey},aircraft={library:{texture:name=>name==='raf_typhoon_skin'?grey:heritage,materials:{raf_airframe:material}}};
  for(let i=0;i<5;i++){
    Aircraft.prototype.setSkin.call(aircraft,'heritage');assert.equal(material.map.image,heritage.image);assert.notEqual(material.map.source,grey.source);
    Aircraft.prototype.setSkin.call(aircraft,'grey');assert.equal(material.map.image,original);
  }
  pass('different-sized skin atlases retain independent image storage');
}
{
  for (const step of [1/30,1/60,1/120]) {
    const a=V3(-1200*step/2,0,0),b=V3(1200*step/2,0,0);
    assert(proximityPass(a,b,V3(0,17,-300*step/2),V3(0,17,300*step/2))!==null);
    assert.equal(proximityPass(a,b,V3(0,19,0),V3(0,19,0)),null);
  }
  pass('moving-target proximity fuse catches crossings and rejects outside-radius misses');
}
{
  globalThis.window=Object.assign(new EventTarget(),{innerWidth:1920,innerHeight:1080});
  globalThis.document=new EventTarget();
  const canvas=new EventTarget();document.pointerLockElement=canvas;
  const input=new Input(canvas),chase=new ChaseCamera(16/9),flight=airborne();
  chase.update(dt,flight,null,true,true,input);input.aim(chase.camera);
  const saved=input.worldAim.clone(),projector={scratch:V3()};
  input.keys.add('KeyZ');input.keys.add('KeyC');input.look.set(.7,.3);
  for(let i=0;i<120;i++)chase.update(dt,flight,input.aimState,true,false,input);
  assert(chase.camera.fov<27,'Held zoom must smoothly reach the narrow field of view');
  const target=flight.position.clone().add(V3(20,30,-1000));
  const p=Hud.prototype.project.call(projector,target,chase.camera);
  const expected=target.clone().project(chase.camera);
  if(p)assert(Math.abs(p.x-(expected.x*.5+.5)*window.innerWidth)<1e-7);
  input.keys.clear();input.look.set(0,0);input.returningLook=false;
  chase.update(dt,flight,input.aimState,true,true,input);input.projectAim(chase.camera);
  const axis=saved.clone().applyQuaternion(chase.camera.quaternion.clone().invert());
  const px=axis.x/-axis.z*window.innerHeight/(2*Math.tan(chase.camera.fov*Math.PI/360));
  assert(Math.abs(input.cursor.x-px)<1e-6,'Steering marker must use final camera pose');
  assert(input.worldAim.distanceTo(saved)<1e-9,'Zoom and freelook must never alter steering');
  pass('zoom and freelook preserve steering and final-camera projections');
}
{
  const scene=new THREE.Scene(),library={has:()=>true,asset:()=>new THREE.Group()};
  const effects=new Effects(library,scene,new THREE.PlaneGeometry(1,1),null),f=airborne();
  f.position.set(0,20,0);f.velocity.set(80,-40,0);f.crash('impact');
  const before=f.position.clone();
  for(let i=0;i<600;i++)effects.update(dt,f,null,i*dt);
  assert(f.position.distanceTo(before)>20,'Player wreck must retain impact momentum');
  assert(effects.fire.live.length>0&&effects.smoke.live.length>0,'Wreck must still burn five seconds after impact');
  assert(effects.debris.length>0,'Detached debris should outlast the initial flash');
  assert(Number.isFinite(f.position.y)&&Number.isFinite(f.attitude.w));
  effects.reset();assert.equal(effects.playerWreck,null);
  // How far it goes, on land and at sea, and what is left burning.
  const fall=(x,z,y,v,down=30)=>{const g=airborne();effects.reset();g.position.set(x,y,z);g.velocity.set(v,-down,0);g.crash('impact');const from=g.position.clone(),seen=[];let first=0;
    for(let i=0;i<1200;i++){effects.update(dt,g,null,i*dt);if(i===599)first=effects.fire.live.length;if(i%120===0)seen.push(Math.round(effects.playerWreck.velocity.length()));}
    return{far:Math.hypot(g.position.x-from.x,g.position.z-from.z),y:g.position.y,burning:first,wreck:effects.playerWreck,up:Math.abs(g.basis().up.y),seen};};
  const land=fall(-1000,-4200,groundHeight(-1000,-4200)+4,320),sea=fall(-9000,3000,JERSEY.seaLevel+4,300);
  assert(groundHeight(-9000,3000)<JERSEY.seaLevel,'the second one is over the sea');
  assert(land.far>60&&land.far<260&&land.wreck.velocity.length()<1,`stops within 260 m of a Mach 1 impact: ${land.far}, ${land.seen}`);
  assert(land.burning>0&&land.up>.85,`and burns lying flat: ${land.burning}, ${land.up}`);
  assert(sea.far<150&&sea.y<JERSEY.seaLevel-3,`stops sooner at sea and goes under: ${sea.far}, ${sea.y}`);
  assert.equal(sea.burning,0,'with its fire out');
  const steep=fall(-9000,3000,JERSEY.seaLevel+4,265,140);assert(steep.far<260&&steep.wreck.velocity.length()<3,`from a steep dive too: ${steep.far}, ${steep.seen}`);
  effects.reset();
  { // The view of it: level, over the sea, with the wreck in the picture, however the wreck lies.
    const g=airborne(),chase=new ChaseCamera(16/9),{camera}=chase;g.position.set(-9000,JERSEY.seaLevel+3,3000);g.velocity.set(200,-120,60);g.attitude.setFromEuler(new THREE.Euler(-.4,-1.2,1.9,'YXZ'));chase.update(dt,g,null,true,true);g.crash('impact');
    for(let i=0;i<900;i++){effects.update(dt,g,null,i*dt);chase.update(dt,g,null,true);assert(camera.position.y>JERSEY.seaLevel+2.5,'the eye stays over the water');
      if(i>240){const p=g.position.clone().project(camera),right=new THREE.Vector3(1,0,0).applyQuaternion(camera.quaternion);assert(Math.abs(p.x)<.4&&p.y<.5&&p.y>-.95&&p.z<1,`the wreck is in the picture: ${p.toArray()}`);assert(Math.abs(right.y)<.02,'and the horizon is level');}}
    g.reset();chase.update(dt,g,null,true,true);assert.equal(chase.wreckOffset,null);effects.reset();
  }
  pass('player crash momentum, continued burning, debris and reset');
}
{
  // Ray-cast back from the HUD pixel to a stationary target during an orbit. This catches
  // stale camera matrices and world offsets that only appear wrong during freelook.
  globalThis.window=Object.assign(new EventTarget(),{innerWidth:1600,innerHeight:900});
  const camera=new THREE.PerspectiveCamera(55,16/9,.8,65000);
  const target=V3(120,400,-900),projector={scratch:V3()};
  const ray=new THREE.Raycaster();
  let samples=0;
  for(const fov of [26,55]) for(let i=0;i<24;i++) {
    const angle=i*Math.PI/12;
    camera.position.copy(target).add(V3(Math.sin(angle)*300,80,Math.cos(angle)*300));
    camera.lookAt(target);camera.rotateZ(.3*Math.sin(angle));
    camera.fov=fov;camera.updateProjectionMatrix();
    // Deliberately leave matrixWorld stale, as it is before renderer.render.
    const p=Hud.prototype.project.call(projector,target,camera);
    assert(p,'Target being looked at must remain visible throughout the orbit');
    ray.setFromCamera(new THREE.Vector2(p.x/1600*2-1,1-p.y/900*2),camera);
    assert(ray.ray.distanceToPoint(target)<1e-7,'Marker ray must intersect its world anchor');
    const behind=camera.position.clone().add(camera.getWorldDirection(V3()).negate());
    assert.equal(Hud.prototype.project.call(projector,behind,camera),null);
    samples++;
  }
  pass('world marker stays anchored through full orbit, roll and zoom',{samples});
}
{
  const t={position:V3(0,3000,0),velocity:V3(0,0,-200),engine:1,throttle:1};
  const rear=V3(0,3000,6000),front=V3(0,3000,-6000);
  assert(heatSignature(t,rear)>AAM.threshold,'Hot military rear aspect should acquire at 6 km');
  assert(heatSignature(t,front)<AAM.threshold,'Same-distance frontal aspect should be weaker');
  t.afterburner=true;
  assert(heatSignature(t,V3(0,3000,10000))>AAM.threshold,'Reheat rear aspect should acquire at 10 km');
  t.afterburner=false;t.throttle=.25;
  assert(heatSignature(t,rear)<AAM.threshold,'Low power should reduce acquisition range');
  t.destroyed=true;assert.equal(heatSignature(t,rear),0);
  const camera=new THREE.PerspectiveCamera(),follow=new MunitionCamera(),scene=new THREE.Scene();
  const m={position:V3(0,1000,0),velocity:V3(0,0,-500),mesh:new THREE.Group()};scene.add(m.mesh);
  assert(follow.update(camera,m,true,dt));
  const offset=camera.position.clone().sub(m.position);m.velocity.set(500,0,0);
  follow.update(camera,m,true,dt);
  assert(camera.position.clone().sub(m.position).distanceTo(offset)<3,'Direction changes must be damped');
  assert(!follow.update(camera,m,false,dt),'Release immediately relinquishes the camera');
  m.expired=true;assert(!follow.update(camera,m,true,dt),'Impact ends held follow');
  m.expired=false;scene.remove(m.mesh);assert(!follow.update(camera,m,true,dt),'Despawn ends held follow');
  pass('WVR signature envelope and damped munition camera lifetime');
}
{
  const results=[];
  for(const [name,position,velocity,expected] of [
    ['5 km rear',V3(0,3000,-5000),V3(0,0,-200),true],
    ['crossing',V3(2500,3000,-3000),V3(-200,0,0),true],
    ['12 km fast retreat',V3(0,3000,-12000),V3(0,0,-400),false],
    ['outside tracking cone',V3(0,3000,2000),V3(0,0,200),false],
  ]){
    const target={position,velocity},m={position:V3(0,3000,0),velocity:V3(0,0,-250),target,age:0};
    let hit=false;const said=[];
    for(let i=0;i<4320;i++){
      if(i%12===0)said.push([m.age,timeToHit(m,m.target)]);
      const a=m.position.clone(),b=target.position.clone();target.position.addScaledVector(velocity,dt);
      if(missileStep(m,m.target,dt))break;
      if(proximityPass(a,m.position,b,target.position)!==null){hit=true;break;}
    }
    assert.equal(hit,expected,name);
    // The seconds it gives on the way are the seconds it takes: within a quarter of one over the last five.
    const off=hit?Math.max(...said.filter(([age])=>m.age-age<5).map(([age,time])=>Math.abs((time??99)-(m.age-age)))):null;
    if(hit)assert(off<.25,`${name}: the count is ${off} s out`);
    results.push({name,hit,countOff:off&&+off.toFixed(2),seconds:+m.age.toFixed(2),speed:+m.velocity.length().toFixed(1)});
  }
  { // The number shown: whole seconds, the missile that hits first, never up again, and nothing for a miss, a rocket or a wreck.
    const at=(z,more={})=>({position:V3(0,1000,0),velocity:V3(0,0,-900),age:6,target:{position:V3(0,1000,z),velocity:V3()},...more});
    const count=(...missiles)=>Engagement.prototype.countdown.call({missiles});
    const one=at(-3000),first=count(one);assert(first>=3&&first<=5);
    one.target.position.z=-6000;assert.equal(count(one),first,'a number does not go up again');
    assert.equal(count(at(-3000),at(-900)),1);assert.equal(count(at(-60000)),0);assert.equal(count(at(-3000,{rocket:true})),0);
    assert.equal(count(at(-3000,{target:null})),0);const wreck=at(-3000);wreck.target.destroyed=true;assert.equal(count(wreck),0);assert.equal(count(),0);
  }
  const scene=new THREE.Scene(),library={has:()=>true,asset:()=>new THREE.Group()};
  let launches=0;
  const fx=new Effects(library,scene,new THREE.PlaneGeometry(1,1),{missileLaunch(){launches++;}});
  fx.missileLaunch(V3(0,1000,0),V3(0,0,-200),V3(0,0,-1));
  assert.equal(launches,1);assert(fx.rocketGlow.live.length>0&&fx.spray.live.length>0);
  fx.reset();assert.equal(fx.rocketGlow.live.length,0);assert.equal(fx.launchGlow,null);
  pass('ASRAAM good and poor launch outcomes, ignition and reset',results);
}
{
  const scene=new THREE.Scene(),library={has:()=>true,asset:()=>new THREE.Group()};
  let chimes=0;
  const fx=new Effects(library,scene,new THREE.PlaneGeometry(1,1),{confirmKill(){chimes++;},burst(){}});
  const ground=fx.targets.find(t=>!t.ship),ship=fx.targets.find(t=>t.ship);
  fx.destroyTarget(ground);fx.destroyTarget(ground);fx.destroyTarget(ship);fx.destroyTarget(ship);
  const aircraft={resetMissiles(){}};
  const engagement=new Engagement(library,scene,fx,aircraft,null),target=engagement.airTargets[0];
  // A non-fatal hit is not a kill. Repeated damage to an existing wreck must not repeat feedback.
  fx.damage(target,1,target.position);assert.equal(chimes,2);
  fx.damage(target,10,target.position);fx.damage(target,10,target.position);
  assert.deepEqual(fx.killEvents.map(e=>e.kind),['ground','naval','air']);
  assert.equal(chimes,3);
  fx.reset();assert.equal(fx.killEvents.length,0);
  pass('one confirmation per destroyed air, ground and naval target, cleared on restart');
}
{
  for (const vy of [0, 80]) {
    const position=V3(6000,1590,-4000),velocity=V3(0,vy,-200);
    const impact=predictBombImpact(position,velocity,null);
    const actual={position:position.clone(),velocity:velocity.clone(),guided:true,age:0};
    let landed=false;
    for(let i=0;i<7200;i++) if(guidedBombStep(actual,null,1/120)){landed=true;break;}
    assert(landed && impact && impact.y < -82,'prediction must reach the sea');
    assert(impact.distanceTo(actual.position)<12,'bounded prediction agrees with flight integration');
    assert.equal(position.y,1590,'predictor must not mutate the aircraft');
  }
  assert.equal(predictBombImpact(V3(6000,1590,-4000),V3(0,600,-200),null),null,'hide a prediction that times out');
  pass('climbing bomb prediction reaches impact or hides, never marks a point in the air');
}
{
  // Gunnery against moving air traffic: the target is swept over the same frame as the round, so
  // what is hit does not depend on the frame length. The MiG's 200 m/s is 6.7 m a frame at 30 fps,
  // more than the 5.2 m hit radius, so a test at the end position alone misses a round that crossed
  // its path early in the frame.
  const scene=new THREE.Scene(),library={has:()=>true,asset:()=>new THREE.Group()};
  const fx=new Effects(library,scene,new THREE.PlaneGeometry(1,1),null);
  const aircraft={resetMissiles(){},resetRockets(){}};
  const engagement=new Engagement(library,scene,fx,aircraft,null),target=engagement.airTargets[0];
  const flight=airborne(V3(0,0,1));flight.position.set(0,1500,2500);
  const report=[];
  for(const frame of [1/30,1/60]) for(const [name,offsetY,crossing,hits] of [
    ['crossing early in the frame',0,.1,true],['crossing late in the frame',0,.9,true],['a near miss beside the end position',8,.1,false]]) {
    target.destroyed=false;target.hp=target.maxHp;target.position.set(0,1000,-1000);target.velocity.set(0,0,-200);
    fx.shots.length=0;
    // The round crosses the target's path at `crossing` of the way through the frame.
    const along=target.position.clone().addScaledVector(target.velocity,-frame*(1-crossing));
    fx.shots.push({position:V3(-900*frame*crossing,1000+offsetY,along.z),velocity:V3(900,0,0),age:0});
    fx.update(frame,flight,null,0);
    assert.equal(target.hp===target.maxHp-1,hits,`${name} at ${Math.round(1/frame)} Hz: hp ${target.hp}`);
    assert.equal(fx.shots.length,hits?0:1,`${name} at ${Math.round(1/frame)} Hz: the round is spent only on a hit`);
    report.push({frame:Math.round(1/frame),name,hit:hits});
  }
  pass('a gun round hits air traffic crossed mid-frame and misses beside it, at 30 and 60 Hz',report);
}
{
  // The datum is JERSEY.seaLevel, not a number typed at each site: move it and the torpedo
  // follows it into the water.
  const saved=JERSEY.seaLevel;
  try {
    JERSEY.seaLevel=-80;
    const scene=new THREE.Scene(),library={has:()=>true,asset:()=>new THREE.Group()};
    const fx=new Effects(library,scene,new THREE.PlaneGeometry(1,1),null);
    const flight=airborne(V3(0,0,1));flight.position.set(0,1500,2500);
    const torpedo={mesh:new THREE.Group(),position:V3(6000,-79.5,-4000),velocity:V3(0,-20,-100),torpedo:true,age:0};
    torpedo.mesh.position.copy(torpedo.position);torpedo.position=torpedo.mesh.position;
    fx.bombs.push(torpedo);
    fx.update(1/30,flight,null,0);
    assert(torpedo.inWater,'a torpedo that reaches the datum enters the water');
    assert(Math.abs(torpedo.position.y+80.5)<.01,`and runs half a metre under it, got ${torpedo.position.y}`);
    // Its wake sprays 0.2 m above the datum.
    torpedo.wake=1;fx.spray.live.length=0;
    fx.update(1/30,flight,null,0);
    assert(fx.spray.live.length>0&&Math.abs(fx.spray.live.at(-1).position.y+79.8)<.05,`the wake sprays just above the datum, got ${fx.spray.live.at(-1)?.position.y}`);
    // A rocket is spent at the datum: half a metre under it is spent, half a metre over it flies on.
    const engagement=new Engagement(library,scene,fx,{resetMissiles(){}},null);
    const rocketAt=(y)=>({rocket:true,age:2,position:V3(6000,y,-4000),velocity:V3(0,0,-1),mesh:new THREE.Group(),trail:0,target:null});
    engagement.missiles.push(rocketAt(-79.5));engagement.update(dt,flight,null);
    assert.equal(engagement.missiles.length,1,'a rocket above the datum flies on');
    engagement.missiles.length=0;engagement.missiles.push(rocketAt(-80.5));engagement.update(dt,flight,null);
    assert.equal(engagement.missiles.length,0,'a rocket under the datum is spent');
    pass('the torpedo enters the water at the configured sea level',{seaLevel:-80,y:+torpedo.position.y.toFixed(2)});
  } finally { JERSEY.seaLevel=saved; }
}
{
  // The seeker's one pass over the air targets: the hottest candidate wins, the first of equals, and
  // the status names the stage that stopped the rest. Stationary targets (rate 0) keep their place.
  const scene=new THREE.Scene(),library={has:()=>false,asset:()=>new THREE.Group()};
  const fx=new Effects(library,scene,new THREE.PlaneGeometry(1,1),null);
  const aircraft={resetMissiles(){}};
  const engagement=new Engagement(library,scene,fx,aircraft,null);
  const flight=airborne(V3(0,0,-1));flight.position.set(0,1000,0);
  const post=(name,x,y,z,engine=1)=>({
    name,mesh:new THREE.Group(),rotors:[],position:V3(x,y,z),velocity:V3(),engine,throttle:1,destroyed:false,hp:1,maxHp:1,
    route:{rate:0,phase:0,radius:0,centre:[x,y,z],heat:engine,bank:0},
  });
  const settle=(targets)=>{
    engagement.airTargets=targets;engagement.seeker.target=null;engagement.seeker.dwell=0;engagement.seeker.warm=1;
    engagement.seeker.enabled=true;
    engagement.update(dt,flight,null);
    return engagement.seeker;
  };
  const left=post('left',-150,1000,-1500),right=post('right',150,1000,-1500);
  assert.equal(heatSignature(left,flight.position),heatSignature(right,flight.position),'the pair is of equal heat');
  assert.equal(settle([left,right]).target,left,'of equal heat the first listed is picked');
  assert.equal(settle([right,left]).target,right,'and the order decides, not the name or the side');
  const hotter=post('hotter',0,1000,-1500,1);hotter.throttle=1;
  const cooler=post('cooler',0,1000,-1500,.8);
  assert.equal(settle([cooler,hotter]).target,hotter,'a hotter target later in the list beats a cooler one before it');
  assert.equal(engagement.seeker.status,'LOCKING');
  const far=post('far',0,1000,-13000);
  const WEAK='WEAK HEAT SIGNAL. GET CLOSER OR FLY BEHIND THE TARGET.';
  assert.equal(settle([far]).status,WEAK,'in the cone, in sight and beyond acquisition range reads too weak');
  assert.equal(engagement.seeker.target,null);
  const buried=post('buried',0,-500,-4000);
  assert.equal(settle([buried]).status,'TARGET HIDDEN','in the cone and behind the ground reads masked');
  const behind=post('behind',0,1000,1500);
  assert.equal(settle([behind]).status,'NO TARGET','a target behind the seeker is no contact');
  const cold=post('cold',0,1000,-1500,0);
  assert.equal(settle([cold]).status,WEAK,'a target with no engine heat is too weak');
  assert.equal(settle([left,right]).target,left,'and the seeker takes the next pair again after the change');
  pass('the one-pass seeker keeps the first of equal heats and reports each stage that stops a target');
}
{
  // The notices say which of the reasons it was, and name a key only where it would work.
  const scene=new THREE.Scene(),library={has:()=>true,asset:()=>new THREE.Group()};
  const fx=new Effects(library,scene,new THREE.PlaneGeometry(1,1),null);
  const e=new Engagement(library,scene,fx,{resetMissiles(){}},null);
  assert.deepEqual(fx.targets.filter((t)=>!t.ship).map((t)=>t.name).slice(0,3),['TARGET 1','TARGET 2','TARGET 3']);
  const target=fx.targets[0],f=airborne(V3(0,0,-1));
  const above=(dy,dz)=>f.position.copy(target.position).add(V3(0,dy,dz));
  const designate=()=>{e.message('');e.selected=target;e.designate(f,null);return e.notice;};
  above(900,7000);assert.equal(designate(),'OUT OF LASER RANGE');
  above(-600,600);assert.equal(designate(),'TARGET HIDDEN');
  above(900,600);assert.equal(designate(),'LASER ON · KEEP THE TARGET IN SIGHT');
  e.designate(f,null);assert(!e.laser.active&&e.noticeTime===0,'switched off, it says nothing and the old notice goes');
  designate();above(900,7600);e.update(dt,f,null);assert.equal(e.notice,'LASER LOST: OUT OF RANGE');
  above(900,600);designate();above(-600,600);e.update(dt,f,null);assert.equal(e.notice,'LASER LOST: TARGET HIDDEN');
  for(const t of fx.targets)t.destroyed=true;
  above(900,600);assert.equal(designate(),'NO TARGET');
  for(const t of fx.targets)t.destroyed=false;
  // The lock names the fire key only on a keyboard, airborne, fast enough and with a missile to fire.
  const bandit={name:'post',mesh:new THREE.Group(),rotors:[],position:V3(0,1000,-900),velocity:V3(),engine:1,throttle:1,destroyed:false,hp:1,maxHp:1,
    route:{rate:0,phase:0,radius:0,centre:[0,1000,-900],heat:1,bank:0}};
  e.airTargets=[bandit];
  const lock=(set={})=>{
    const own=airborne(V3(0,0,-1));own.position.set(0,1000,0);Object.assign(own,set);
    e.seeker.enabled=true;e.seeker.warm=1;e.seeker.dwell=1;e.seeker.target=bandit;
    e.update(dt,own,null);
    return e.seeker.status;
  };
  assert.equal(lock(),'LOCKED. PRESS 5 TO FIRE.');
  e.touch=true;assert.equal(lock(),'LOCKED');e.touch=false;
  assert.equal(lock({onGround:true}),'LOCKED');
  assert.equal(lock({velocity:V3(0,0,-20)}),'LOCKED');
  e.remaining=0;e.reloadTime=0;assert.equal(lock(),'LOCKED');
  e.launch(airborne(V3(0,0,-1)));assert.equal(e.notice,'MISSILES RELOADING');
  // Back again, the weapons say nothing: the counts show it.
  e.message('');e.noticeTime=0;e.reloadTime=19.999;e.update(dt,f,null);
  assert(e.remaining===2&&e.notice==='','a reload is silent');
  e.toggleSeeker(f);e.toggleSeeker(f);assert.equal(e.notice,'','and so is the seeker switch');
  pass('laser and lock notices name their reason, and keys only where they work');
}
await import('./test_hit_camera.mjs');
console.log('ALL ENGAGEMENT CHECKS PASS');
