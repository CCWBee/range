// RANGE cameras: the one behind the aircraft and the one that follows a weapon.
//
// The camera is aligned to the aircraft's path, not to the mouse. Its offset is filtered in the
// aircraft's own frame, so a roll swings the camera and it settles back, while forward speed never
// stretches the distance. Load factor and buffet move it, and it never drops below 2.7 m of ground.
import * as THREE from '../vendor/three.module.js';
import { groundHeight } from '../physics.js';
import { JERSEY } from './jersey.js';

const V3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const clamp = THREE.MathUtils.clamp;
const lerp = THREE.MathUtils.lerp;
const WORLD_UP = V3(0, 1, 0);

// The highest thing the weapon camera must stay above at a point: the ground or the sea. A page that has buildings
// passes a function that knows them too.
export const openSurface = (x, z) => Math.max(JERSEY.seaLevel, groundHeight(x, z));

// Seconds the picture stays on a target that was hit, and on the place where a weapon hit nothing.
const HOLD_HIT = 4, HOLD_MISS = 1;
const wrap = (angle) => Math.atan2(Math.sin(angle), Math.cos(angle));
const ease = (t) => { const k = clamp(t, 0, 1); return k * k * k * (k * (k * 6 - 15) + 10); };
// Across the longest side, in metres. A target that knows its own size says so in `span`.
const spanOf = (target) => target.span || (target.ship ? 61 : target.kind === 'air' ? 12 : 7);

// A value that eases to a goal from rest and cannot overshoot, solved exactly over the frame (a critically damped spring).
class Eased {
  start(value) { this.value = value; this.speed = 0; }
  to(goal, rate, dt) {
    const away = this.value - goal, drive = this.speed + rate * away, decay = Math.exp(-rate * dt);
    this.speed = (this.speed - rate * drive * dt) * decay;
    this.value = goal + (away + drive * dt) * decay;
    return this.value;
  }
}

// The view of a weapon in flight, then of what it hit.
//
//   update(camera, weapon, held, dt, taken)
//                                      true while this camera has the view. `weapon` is the one to follow if none is
//                                      followed yet, `held` the key or cap, `dt` simulated seconds (0 while paused),
//                                      `taken` whether something else has the view, which is not a release
//   weapon.expired, weapon.strike      set by the simulation when it goes off: { target, position }, target null for a miss
//   target                             the weapon being followed or whose hit is being watched, else null
//   watched                            during the hold on a target, { point, target }, else null
//   over                               the hold has ended; nothing is followed until `held` has been false
//
// The aircraft camera continues updating underneath, so giving the view back restores its current mode at once.
export class MunitionCamera {
  constructor(surface = openSurface) {
    this.surface = surface;
    this.target = null; this.hold = null; this.over = false;
    this.direction = V3(); this.offset = V3();
    this.position = V3(); this.rotation = new THREE.Quaternion();
    this.lens = this.plain = 0;
    this.azimuth = new Eased(); this.elevation = new Eased(); this.distance = new Eased(); this.zoom = new Eased(); this.lift = new Eased();
    this.scratch = { eye: V3(), look: V3(), pose: new THREE.Object3D() };
  }

  get watched() { return this.hold?.target ? this.hold : null; }

  drop() { this.target = null; this.hold = null; return false; }

  // `still`: the game is stopped. The view stands where it was, whatever the hand does meanwhile, and no other begins.
  update(camera, weapon, held, dt, taken = false, still = false) {
    if (still && !taken) {
      if (!this.target && !this.hold) return false;
      weapon = this.target; held = true; dt = 0;
    }
    // No weapon at all is a new sortie: nothing has been released since the reset.
    if (!held || !weapon) { this.over = false; return this.drop(); }
    if (taken) { this.over ||= !!this.hold; return this.drop(); }
    if (this.over) return false;
    if (!this.hold && this.target?.expired && this.target.strike) this.begin(this.target.strike);
    if (this.hold) return this.watch(camera, dt);
    const target = this.target || weapon;
    if (target.expired || !target.mesh?.parent) return this.drop();
    const fresh = this.target !== target;
    this.target = target;
    const path = target.velocity.clone().normalize();
    if (fresh) this.direction.copy(path);
    else this.direction.lerp(path, 1 - Math.exp(-dt * 3)).normalize();
    const bomb = !!target.guided;
    const offset = this.direction.clone().multiplyScalar(bomb ? -42 : -30).add(V3(0, bomb ? 18 : 9, 0));
    if (fresh) this.offset.copy(offset);
    else this.offset.lerp(offset, 1 - Math.exp(-dt * 4));
    camera.position.copy(target.position).add(this.offset);
    camera.position.y = Math.max(camera.position.y, this.surface(camera.position.x, camera.position.z) + 2);
    camera.up.copy(WORLD_UP);
    camera.lookAt(target.position);
    this.position.copy(camera.position); this.rotation.copy(camera.quaternion);
    return true;
  }

  // Everything during the hold is kept in the target's own frame, so a target moving at 200 m/s sits as still in the
  // picture as a parked one. It starts from the last pose drawn of the weapon.
  begin(strike) {
    const target = strike.target, point = (target ? target.position : strike.position).clone();
    const away = this.position.clone().sub(point), distance = Math.max(1, away.length());
    this.hold = { target, point, time: 0, limit: target ? HOLD_HIT : HOLD_MISS, destroyed: false, gone: false, side: 0, heading: 0,
      from: this.rotation.clone(), span: target ? spanOf(target) : 0, view: target?.view };
    this.azimuth.start(Math.atan2(away.x, away.z));
    this.elevation.start(Math.asin(clamp(away.y / distance, -1, 1)));
    this.distance.start(distance); this.zoom.start(1); this.lift.start(0);
  }

  watch(camera, dt) {
    const h = this.hold, t = h.target, { eye, look, pose } = this.scratch;
    h.time += dt;
    if (h.time >= h.limit - 1e-6) { this.over = true; return this.drop(); }
    if (t && !h.gone) {
      // Back in one piece is another life somewhere else: stay where this one ended.
      if (h.destroyed && !t.destroyed) h.gone = true;
      else { h.destroyed = !!t.destroyed; h.point.copy(t.position); }
    }
    const flying = t?.kind === 'air', down = flying && (!!t.impacted || h.gone);
    let azimuth = this.azimuth.value, elevation = this.elevation.value, distance = this.distance.value, zoom = 1;
    if (t) {
      // Near enough to fill the picture and never inside the burst, with the lens making up the rest for a small target.
      const near = h.view || Math.max(30, h.span * 1.1);
      zoom = clamp(2 * Math.atan(h.span / (1.4 * near)) / (54 * Math.PI / 180), .5, 1);
      elevation = clamp(elevation, .16, .5); distance = near;
      if (flying) {
        const motion = t.destroyed ? t.fall : t.velocity;
        if (!down && Math.hypot(motion.x, motion.z) > 8) {
          // From the side and a little behind, clear of the fire and smoke that stream back along the path.
          const tail = Math.atan2(-motion.x, -motion.z), off = wrap(azimuth - tail);
          h.side ||= off < 0 ? -1 : 1;
          h.heading = tail + h.side * clamp(Math.abs(wrap(this.azimuth.value - tail)), 1.15, 1.75);
          h.turning = true;
        }
        if (h.turning) azimuth = this.azimuth.value + wrap(h.heading - this.azimuth.value);
        elevation = down ? .34 : .22;
        if (down) { distance = near + 16; zoom = Math.max(zoom, .8); }
      } else if (h.time < .9) { distance = Math.max(distance, this.distance.value); zoom = 1; } // the burst first, then closer
    }
    this.azimuth.to(azimuth, 2.2, dt); this.elevation.to(elevation, 2, dt);
    this.distance.to(distance, 1.9, dt); this.zoom.to(zoom, 1.8, dt);

    const level = Math.cos(this.elevation.value) * this.distance.value;
    eye.set(Math.sin(this.azimuth.value) * level, Math.sin(this.elevation.value) * this.distance.value, Math.cos(this.azimuth.value) * level).add(h.point);
    // Raised, ahead of time, over whatever it is about to pass or that stands between it and the target.
    let need = 0;
    const motion = flying && !down ? (t.destroyed ? t.fall : t.velocity) : null;
    for (let i = 0; i < 4; i++) {
      const ahead = motion ? i * .25 : 0;
      if (i && !motion) break;
      const x = eye.x + (motion ? motion.x * ahead : 0), z = eye.z + (motion ? motion.z * ahead : 0);
      need = Math.max(need, this.surface(x, z) + 4 - (eye.y + (motion ? motion.y * ahead : 0)));
    }
    for (let i = 1; i < 16; i++) {
      const k = i / 20, blocked = this.surface(lerp(eye.x, h.point.x, k), lerp(eye.z, h.point.z, k)) + 2 - lerp(eye.y, h.point.y, k);
      if (blocked > 0) need = Math.max(need, blocked / (1 - k));
    }
    eye.y += this.lift.to(Math.min(need, this.distance.value * 1.5), 5, dt);
    eye.y = Math.max(eye.y, this.surface(eye.x, eye.z) + 2);

    look.copy(h.point); if (t && !flying) look.y += 1;
    pose.position.copy(eye); pose.up.copy(WORLD_UP);
    // Object3D.lookAt points +Z at the target and a camera looks down its -Z, so the pose looks the other way.
    pose.lookAt(look.sub(eye).negate().add(eye));
    camera.position.copy(eye); camera.up.copy(WORLD_UP);
    camera.quaternion.copy(h.from).slerp(pose.quaternion, ease(h.time / .8));
    // Over whatever lens the aircraft camera has set for this frame; one it has not set again is still the last frame's.
    if (camera.fov !== this.lens) this.plain = camera.fov;
    this.lens = camera.fov = this.plain * this.zoom.value;
    camera.updateProjectionMatrix();
    return true;
  }
}

// The phone's weapon cap, held to follow what it released. A tap shorter than a moment only releases the weapon.
export class WeaponCap {
  constructor() { this.weapon = null; this.age = 0; }
  press(weapon) { this.weapon = weapon; this.age = 0; }
  release() { this.weapon = null; }
  // Seconds of real time. Returns whether the cap now asks for the weapon's view.
  update(dt) { this.age += dt; return !!this.weapon && this.age >= .18; }
}

export class ChaseCamera {
  constructor(aspect) {
    this.camera = new THREE.PerspectiveCamera(51, aspect, 0.8, 65000);
    this.mode = 0;
    this.fov = 51; // its own, so a camera that borrows the lens leaves nothing behind
    this.smoothForward = V3(0, 0, -1);
    this.localOffset = V3(0, 6.5, 24);
    this.localVelocity = V3();
    this.lookDirection = V3(0, 0, -1);
    this.viewForward = V3(0, 0, -1);
    this.noisePhase = 0;
    this.scratch = { desired: V3(), local: V3(), look: V3(), up: V3(), drive: V3() };
  }

  toggle() { this.mode = 1 - this.mode; }

  // running false holds the pre-start pose: a low three-quarter view of the parked aircraft.
  update(dt, flight, aim, running, snap = false, input = null) {
    const camera = this.camera;
    const { forward, up } = flight.basis();
    const speed = flight.velocity.length();
    const s = this.scratch;
    // The smoothed state feeds itself, and the zero-length guards below are false for NaN, so one
    // bad frame would otherwise latch a NaN camera (a black view) until a reset. Snap back instead.
    const state = this.smoothForward.x + this.viewForward.x + this.localOffset.x + this.localVelocity.x;
    if (!Number.isFinite(state)) {
      this.smoothForward.set(0, 0, -1); this.viewForward.set(0, 0, -1);
      this.localOffset.set(0, 6.5, 24); this.localVelocity.set(0, 0, 0);
      snap = true;
    }

    // Smoothed path direction: the velocity above 40 m/s, the nose below it.
    const target = speed >= 40 ? flight.velocity.clone().divideScalar(speed) : forward.clone();
    if (snap) this.smoothForward.copy(target);
    else this.smoothForward.lerp(target, 1 - Math.exp(-dt / 0.35));
    if (this.smoothForward.lengthSq() < 1e-6) this.smoothForward.copy(forward);
    this.smoothForward.normalize();
    const fs = this.smoothForward;
    let viewTarget = fs.clone();
    if (aim?.direction && !input?.freeLook && !input?.returningLook) {
      const angle = fs.angleTo(aim.direction);
      const weight = lerp(.15, .88, THREE.MathUtils.smoothstep(angle, .25, 1.1));
      const orbit = new THREE.Quaternion().setFromUnitVectors(fs, aim.direction);
      orbit.slerp(new THREE.Quaternion(), 1 - weight);
      viewTarget.applyQuaternion(orbit);
    }
    if (snap) this.viewForward.copy(viewTarget);
    else {
      const rotation = new THREE.Quaternion().setFromUnitVectors(this.viewForward, viewTarget);
      rotation.slerp(new THREE.Quaternion(), Math.exp(-dt * 7));
      this.viewForward.applyQuaternion(rotation).normalize();
    }

    if (!running) {
      camera.position.copy(flight.position).add(V3(13, 4.2, 21));
      s.look.copy(flight.position).add(V3(0, 0.6, 0));
      camera.up.copy(WORLD_UP);
      camera.lookAt(s.look);
      camera.fov = this.fov = 46;
      camera.updateProjectionMatrix();
      this.localVelocity.set(0, 0, 0);
      return;
    }

    // Once the aircraft is lost the view no longer turns with it: it draws back and up along the way it came, keeps the
    // horizon level, and stays over the ground and the sea whatever the wreck does.
    if (flight.crashed && !snap) {
      if (!this.wreckOffset) {
        this.wreckOffset = V3().copy(camera.position).sub(flight.position);
        this.wreckBack = V3(-fs.x, 0, -fs.z); if (this.wreckBack.lengthSq() < .01) this.wreckBack.set(-forward.x, 0, -forward.z);
        this.wreckBack.normalize();
      }
      const ease = 1 - Math.exp(-dt * 1.8);
      s.desired.copy(this.wreckBack).multiplyScalar(33).addScaledVector(WORLD_UP, 12);
      if (this.wreckOffset.length() > 90) this.wreckOffset.copy(s.desired); // the view was away with a weapon
      this.wreckOffset.lerp(s.desired, ease);
      camera.position.copy(flight.position).add(this.wreckOffset);
      camera.position.y = Math.max(camera.position.y, openSurface(camera.position.x, camera.position.z) + 5);
      s.look.copy(flight.position); s.look.y = Math.max(s.look.y, openSurface(s.look.x, s.look.z) + 1.5);
      this.lookDirection.lerp(s.look.sub(camera.position).normalize(), 1 - Math.exp(-dt * 6)).normalize();
      camera.up.lerp(WORLD_UP, 1 - Math.exp(-dt * 4)).normalize();
      camera.lookAt(s.look.copy(camera.position).add(this.lookDirection));
      camera.fov = this.fov = lerp(this.fov, 51, ease);
      camera.updateProjectionMatrix();
      camera.updateMatrixWorld(true);
      return;
    }
    this.wreckOffset = null;

    const distance = (this.mode ? 38 : 24) + 4 * clamp(speed / 300, 0, 1);
    const height = this.mode ? 8 : 4.8;
    s.desired.copy(this.viewForward).multiplyScalar(-distance).addScaledVector(WORLD_UP, height);
    // Load factor pulls the camera down and back, 0.35 m per g beyond one.
    const pull = clamp(flight.load - 1, -3, 8) * 0.35;
    s.desired.addScaledVector(WORLD_UP, -pull).addScaledVector(fs, -pull);
    // Buffet: a 12 Hz shake of 0.06 m per unit.
    if (flight.buffet > 0.001) {
      this.noisePhase += dt * 12 * Math.PI * 2;
      const shake = flight.buffet * 0.06;
      s.desired.x += Math.sin(this.noisePhase) * shake;
      s.desired.y += Math.sin(this.noisePhase * 1.7 + 1.3) * shake;
    }

    // Filter in the aircraft's frame: translation stays rigid, rotation lags.
    s.local.copy(s.desired).applyQuaternion(flight.attitude.clone().invert());
    if (snap) {
      this.localOffset.copy(s.local);
      this.localVelocity.set(0, 0, 0);
    } else {
      // A critically damped spring towards the wanted offset, solved exactly over the frame, so the
      // camera swings and settles the same at any frame rate and cannot overshoot on a long one.
      const omega = 6, decay = Math.exp(-omega * dt);
      const away = this.localOffset.sub(s.local), drive = s.drive.copy(this.localVelocity).addScaledVector(away, omega);
      this.localVelocity.addScaledVector(drive, -omega * dt).multiplyScalar(decay);
      away.addScaledVector(drive, dt).multiplyScalar(decay).add(s.local);
    }
    camera.position.copy(this.localOffset).applyQuaternion(flight.attitude).add(flight.position);
    const floor = groundHeight(camera.position.x, camera.position.z) + 2.7;
    if (camera.position.y < floor) camera.position.y = floor;

    // The view follows large mouse requests around the aircraft, while the aircraft still has
    // to turn under its own lift. Small corrections keep the familiar view down the flight path.
    this.lookDirection.copy(this.viewForward);
    // Keep the optical axis on the requested direction. Looking at a point ahead of the
    // aircraft from an elevated camera introduces a permanent downward aiming error.
    s.look.copy(camera.position).addScaledVector(this.lookDirection, 1000);
    s.up.copy(WORLD_UP).lerp(up, 0.3);
    if (s.up.lengthSq() < 1e-6) s.up.copy(WORLD_UP);
    camera.up.copy(s.up).normalize();
    camera.lookAt(s.look);
    // A hard turn can swing the view faster than a slow-turning aircraft follows it. For an airframe that asks for it,
    // tilt just enough to hold it inside the top and bottom of the ordinary picture; the zoom may still look past it.
    const place = s.local.copy(flight.position).sub(camera.position).applyQuaternion(camera.quaternion.clone().invert());
    const rise = Math.atan2(place.y, Math.max(1, -place.z)), edge = lerp(50, 58, clamp(speed / 300, 0, 1)) * Math.PI / 360;
    const over = Math.abs(rise) - edge * .8;
    if (flight.spec.keepInPicture && over > 0) camera.rotateX(Math.sign(rise) * (over - edge * .08 * (1 - Math.exp(-over / (edge * .08)))));

    // C orbits the view without changing the instructor's saved world direction.
    if (input) {
      if (!input.freeLook) input.look.multiplyScalar(Math.exp(-dt * 9));
      if (input.look.length() < .002) { input.look.set(0,0); input.returningLook=false; }
      if (input.look.lengthSq() > 0) {
        const orbit = camera.position.clone().sub(flight.position);
        orbit.applyAxisAngle(WORLD_UP, -input.look.x);
        const right = WORLD_UP.clone().cross(orbit).normalize();
        orbit.applyAxisAngle(right, input.look.y);
        camera.position.copy(flight.position).add(orbit);
        camera.position.y=Math.max(camera.position.y,groundHeight(camera.position.x,camera.position.z)+2.7);
        camera.up.copy(WORLD_UP);
        camera.lookAt(flight.position.clone().addScaledVector(fs,3));
      }
    }

    const fov = (input?.keys.has('KeyZ') || input?.zoomHeld) ? 26 : lerp(50, 58, clamp(speed / 300, 0, 1));
    camera.fov = this.fov = snap ? fov : lerp(this.fov, fov, 1 - Math.exp(-dt * 8));
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld(true);
  }
}
