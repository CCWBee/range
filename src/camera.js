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
// The eye begins to brake this long before the hit it can foresee, and has stopped this long after it.
const LEAD = .36, RUN_ON = .3;
// How far under its launcher's belly the eye starts behind a missile, and the missile's ages between which it comes up above it.
const UNDER = 3.2, CLEAR = [.6, 1.15];
// Degrees up and down the lens never closes past, and the metres the eye may be raised to see over something.
const LONGEST = 2.6, HIGHEST = 70;
const ease = (t) => { const k = clamp(t, 0, 1); return k * k * k * (k * (k * 6 - 15) + 10); };
// Across the longest side, in metres. A target that knows its own size says so in `span`, and in `view` how much room its burst needs.
const spanOf = (target) => target.span || (target.ship ? 61 : target.kind === 'air' ? 12 : 7);
const roomOf = (target) => target?.view || (target?.ship ? 80 : target?.kind === 'air' ? 36 : 55);
const motionOf = (target) => target?.kind === 'air' ? (target.destroyed ? target.fall : target.velocity) : STILL;
const STILL = V3();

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
//   surface(x, z)                      the height the eye must stay above
//   targets()                          everything a weapon may hit, so that the eye can stop in time
//   update(camera, weapon, held, dt, taken)
//                                      true while this camera has the view. `weapon` is the one to follow if none is
//                                      followed yet, `held` the key or cap, `dt` simulated seconds (0 while paused),
//                                      `taken` whether something else has the view, which is not a release
//   weapon.expired, weapon.strike      set by the simulation when it goes off: { target, position }, target null for a miss
//   target                             the weapon being followed or whose hit is being watched, else null
//   watched                            during the hold on a target, { point, target }, else null
//   over                               the hold has ended; nothing is followed until `held` has been false
//
// The eye flies behind the weapon, brakes as the hit comes, and stops at one point in the world on the last of the weapon's
// path. From there it only turns, and closes its lens as the target draws away.
//
// The aircraft camera continues updating underneath, so giving the view back restores its current mode at once.
export class MunitionCamera {
  constructor(surface = openSurface, targets = () => []) {
    this.surface = surface; this.targets = targets;
    this.target = null; this.hold = null; this.stand = null; this.over = false;
    this.direction = V3(); this.offset = V3();
    this.position = V3(); this.rotation = new THREE.Quaternion(); this.spin = V3();
    this.lens = this.plain = 0; this.zoom = new Eased();
    this.scratch = { eye: V3(), look: V3(), pose: new THREE.Object3D(), turn: new THREE.Quaternion(), axis: V3() };
  }

  get watched() { return this.hold?.target ? this.hold : null; }

  drop() { this.target = null; this.hold = null; this.stand = null; return false; }

  // A new sortie, which has not seen the end of any hold.
  reset() { this.over = false; this.drop(); }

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
    if (!this.hold && this.target?.expired && this.target.strike) this.begin(this.target, dt);
    if (this.hold) return this.watch(camera, dt);
    const target = this.target || weapon;
    if (target.expired || !target.mesh?.parent) return this.drop();
    const fresh = this.target !== target, eye = this.scratch.eye;
    this.target = target;
    const path = target.velocity.clone().normalize();
    if (fresh) this.direction.copy(path);
    else this.direction.lerp(path, 1 - Math.exp(-dt * 3)).normalize();
    // A Brimstone is under two metres long: the eye stays close behind it and a little to one side, or it is only a speck.
    const small = !!target.guided, way = this.direction;
    const offset = way.clone().multiplyScalar(small ? -5 : -30);
    // By the aircraft that sent it, five metres behind is inside that aircraft: the eye keeps under its belly, whichever way
    // that faces, and comes up over the missile once it has gone ahead.
    const clear = small && target.carrier ? THREE.MathUtils.smoothstep(target.age, CLEAR[0], CLEAR[1]) : 1;
    offset.y += (small ? 2 : 9) * clear;
    if (clear < 1) offset.addScaledVector(V3(0, 1, 0).applyQuaternion(target.carrier.attitude), -UNDER * (1 - clear));
    if (small) offset.add(V3(-way.z, 0, way.x).setLength(1.6));
    if (fresh) { this.offset.copy(offset); this.zoom.start(0); }
    else if (!this.stand) this.offset.lerp(offset, 1 - Math.exp(-dt * (clear < 1 ? 12 : 4)));
    eye.copy(target.position).add(this.offset);
    if (!this.stand) { const hit = this.foresee(target); if (hit) this.stand = this.settle(eye, target.velocity, hit); }
    else this.stand.time += dt;
    if (this.stand) {
      this.walk(eye); this.offset.copy(eye).sub(target.position);
      // It went by after all: the eye goes after it again.
      if (this.stand.time > this.stand.due + RUN_ON) this.stand = null;
    }
    eye.y = Math.max(eye.y, this.surface(eye.x, eye.z) + 2);
    camera.position.copy(eye); camera.up.copy(WORLD_UP);
    camera.lookAt(target.position);
    if (fresh || !(dt > 0)) this.spin.set(0, 0, 0);
    else this.turning(this.rotation, camera.quaternion, this.spin).divideScalar(dt);
    const next = this.stand?.target; this.focus(camera, next?.kind === 'air' ? next : null, this.stand?.near, dt);
    this.position.copy(eye); this.rotation.copy(camera.quaternion);
    return true;
  }

  // The turn that brings one attitude's line of sight on to another's, as an axis times an angle.
  turning(from, to, out) {
    const a = this.scratch.look.set(0, 0, -1).applyQuaternion(from), b = this.scratch.axis.set(0, 0, -1).applyQuaternion(to);
    const angle = a.angleTo(b); out.crossVectors(a, b); const length = out.length();
    return length > 1e-9 ? out.multiplyScalar(angle / length) : out.set(0, 0, 0);
  }

  // Whether the weapon is about to arrive: when, where, and at what. A target counts if the weapon will pass near enough to set
  // it off, and otherwise the ground or the sea does.
  foresee(weapon) {
    const speed = weapon.velocity.length(); let hit = null; const reach = weapon.torpedo ? 25 : weapon.rocket ? 6 : 18;
    if (speed < 1) return null;
    if (!weapon.guided) for (const t of this.targets()) {
      if (t.destroyed) continue;
      const u = motionOf(t), closing = weapon.velocity.clone().sub(u), away = t.position.clone().sub(weapon.position), pace = Math.max(1, closing.length());
      const nearest = away.dot(closing) / (pace * pace), due = nearest - (weapon.rocket ? 0 : reach) / pace;
      if (nearest <= 0 || due > LEAD || (hit && due > hit.due)) continue;
      if (away.addScaledVector(closing, -nearest).length() > reach * (weapon.target === t ? 1.6 : 1)) continue;
      hit = { due: Math.max(0, due), target: t, place: t.position.clone().addScaledVector(u, Math.max(0, due)) };
    }
    if (!weapon.inWater) for (let k = 1; k <= 9; k++) {
      const due = LEAD * k / 9; if (hit && due > hit.due) break;
      const place = weapon.position.clone().addScaledVector(weapon.velocity, due), floor = this.surface(place.x, place.z);
      if (place.y > floor) continue;
      place.y = floor; let target = null;
      for (const t of this.targets()) if (!t.destroyed && t.kind !== 'air' && t.position.distanceTo(place) < 40) target = t;
      if (target) place.copy(target.position);
      hit = { due, target, place }; break;
    }
    return hit;
  }

  // Where the target will be so many seconds after the hit: it flies on, falling if it was brought down, and stops at the ground.
  track(hit, seconds, out) {
    const u = motionOf(hit.target); out.copy(hit.place).addScaledVector(u, seconds);
    if (hit.target?.kind === 'air') { if (hit.falls) out.y -= 4.9 * seconds * seconds; out.y = Math.max(out.y, this.surface(out.x, out.z) + 2); }
    return out;
  }

  // How far the eye has to be raised to see the target, over whatever stands between, for as long as the hold lasts.
  hidden(eye, hit, from = 0) {
    const p = V3(), air = hit.target?.kind === 'air'; let raise = 0;
    for (let s = from; s <= HOLD_HIT; s += .5) {
      this.track(hit, s, p);
      for (let i = 1; i < (air ? 19 : 16); i++) {
        const k = i / 20, blocked = this.surface(lerp(eye.x, p.x, k), lerp(eye.z, p.z, k)) + 2 - lerp(eye.y, p.y, k), need = blocked / (1 - k);
        if (need > raise && need < HIGHEST) raise = need;
      }
      if (!air) break;
    }
    return raise;
  }

  // Chooses where to stop, from places round the end of the weapon's path: clear of the burst and of the way the target will come,
  // far enough aside of it that the turn can keep up, and near otherwise. The eye goes there on one curve that ends at rest.
  settle(eye, velocity, { due, target, place }) {
    const hit = { target, place, falls: target?.hp <= 10 || !!target?.destroyed }, speed = velocity.length(), along = velocity.clone().normalize(), aside = V3(along.z, 0, -along.x);
    if (aside.lengthSq() < 1e-4) aside.set(1, 0, 0); aside.normalize();
    const room = roomOf(target), left = V3(), p = V3(), times = [], way = [], air = target?.kind === 'air';
    for (let s = 0; s <= HOLD_HIT; s += s < 1.2 && air ? .05 : .4) { times.push(s); way.push(this.track(hit, s, V3())); }
    let best = null, least = Infinity;
    const reachable = eye.distanceTo(place);
    for (const back of [.7, 1, 1.4, 1.9, 2.5]) for (const side of [-1.3, -.85, -.45, 0, .45, .85, 1.3]) for (const up of [-.3, 0, .3, .7]) {
      p.copy(place).addScaledVector(along, -back * room).addScaledVector(aside, side * room); p.y += up * room;
      p.y = Math.max(p.y, this.surface(p.x, p.z) + 6);
      const gone = p.clone().sub(eye), onward = gone.dot(along), wide = Math.sqrt(Math.max(0, gone.lengthSq() - onward * onward));
      // A curve that ends at rest without running past its end takes no longer than three times the way at the first speed.
      const time = Math.min(due + RUN_ON, 2.7 * onward / Math.max(1, speed));
      if (onward < 0 || time < .05) continue;
      let cost = 2.5 * (1 - time / (due + RUN_ON)) + .5 * Math.abs(side) ** 2 + .3 * Math.abs(up) + Math.max(0, wide / Math.max(20, onward) - .5) * 2 + Math.max(0, gone.length() / (speed * time + 5) - 1.2) * 6;
      let nearest = Infinity, near = Infinity, fastest = 0, far = 0;
      for (let i = 0; i < way.length; i++) {
        const now = way[i], d = p.distanceTo(now); nearest = Math.min(nearest, d); if (times[i] >= .2 || !air) near = Math.min(near, d); far += Math.log(Math.max(1, d / room)) / way.length;
        if (i) { const step = left.copy(way[i - 1]).sub(p).angleTo(V3().copy(now).sub(p)) / (times[i] - times[i - 1]); fastest = Math.max(fastest, step); }
        cost += 1.5 * Math.max(0, Math.abs(now.y - p.y) / d - .8) / way.length * 4;
      }
      cost += 9 * Math.max(0, 1 - nearest / room) + 1.1 * Math.max(0, fastest - 2.5) + .7 * far;
      if (cost < least) { least = cost; best = { to: p.clone(), length: time, near }; }
    }
    // Nowhere ahead: it stops as short as it can.
    best ||= { to: eye.clone().addScaledVector(along, Math.min(speed * .1, reachable * .3) / 3), length: Math.min(.1, reachable * .3 / Math.max(1, speed)) };
    best.near ||= best.to.distanceTo(place);
    best.to.y += this.hidden(best.to, hit); best.to.y = Math.max(best.to.y, this.surface(best.to.x, best.to.z) + 4);
    return { ...best, from: eye.clone(), speed: velocity.clone(), time: 0, due, target };
  }

  walk(out) {
    const s = this.stand, k = clamp(s.time / s.length, 0, 1);
    return out.copy(s.to).addScaledVector(this.scratch.axis.copy(s.from).sub(s.to), 1 - k * k * (3 - 2 * k)).addScaledVector(s.speed, s.length * k * (1 - k) * (1 - k));
  }

  // How fast it goes on that curve now.
  going(out) {
    const s = this.stand, k = clamp(s.time / s.length, 0, 1);
    return out.copy(s.from).sub(s.to).multiplyScalar(6 * k * (k - 1) / s.length).addScaledVector(s.speed, (1 - k) * (1 - 3 * k));
  }

  begin(weapon, dt) {
    const { target, position } = weapon.strike, point = (target ? target.position : position).clone(), u = motionOf(target);
    const hit = { target, place: point, falls: !!target?.destroyed };
    this.stand ||= this.settle(this.position, weapon.velocity, { due: 0, target, place: point });
    this.hold = { target, point, time: 0, limit: target ? HOLD_HIT : HOLD_MISS, destroyed: false, gone: false, leaving: false, last: Infinity,
      lift: 0, lifted: 0, off: V3(), drift: V3() };
    // What the turn is out by as the target takes over from the weapon, and how fast: both die away together.
    const { look, pose } = this.scratch, was = look.copy(point).addScaledVector(u, -dt).sub(this.position), d2 = Math.max(1, was.lengthSq());
    const carried = V3(), eyes = this.going(V3());
    carried.copy(u).sub(eyes); this.hold.drift.crossVectors(was, carried).divideScalar(d2).negate().add(this.spin);
    pose.position.copy(this.position); pose.up.copy(WORLD_UP); this.aim(pose, point.clone().addScaledVector(u, -dt).setY(point.y - u.y * dt + (target && target.kind !== 'air' ? 1 : 0)));
    this.turning(pose.quaternion, this.rotation, this.hold.off);
    if (this.hold.drift.length() > 6) this.hold.drift.setLength(6);
    const need = target ? this.hidden(this.stand.to, hit) : 0; if (need > 1) this.hold.lift = need;
  }

  // Object3D.lookAt points +Z at the target and a camera looks down its -Z, so the pose looks the other way.
  aim(pose, at) { pose.lookAt(at.sub(pose.position).negate().add(pose.position)); }

  watch(camera, dt) {
    const h = this.hold, t = h.target, { eye, look, pose, turn, axis } = this.scratch;
    h.time += dt; this.stand.time += dt;
    if (h.time >= h.limit - 1e-6) { this.over = true; return this.drop(); }
    if (t && !h.gone) {
      // Back in one piece is another life somewhere else: stay where this one ended.
      if (h.destroyed && !t.destroyed) h.gone = true;
      else { h.destroyed = !!t.destroyed; h.point.copy(t.position); }
    }
    this.walk(eye);
    eye.y += h.lift * ease(h.time / .6);
    eye.y = Math.max(eye.y, this.surface(eye.x, eye.z) + 2);

    look.copy(h.point); if (t && t.kind !== 'air') look.y += 1;
    const distance = eye.distanceTo(look);
    pose.position.copy(eye); pose.up.copy(WORLD_UP); this.aim(pose, look);
    const rate = 14, k = Math.exp(-rate * h.time);
    axis.copy(h.off).multiplyScalar(1 + rate * h.time).addScaledVector(h.drift, h.time).multiplyScalar(k);
    const angle = axis.length();
    if (angle > 1e-6) {
      // Turned off the line to the target by what is left, and level again.
      turn.setFromAxisAngle(axis.divideScalar(angle), angle);
      look.set(0, 0, 1).applyQuaternion(pose.quaternion).applyQuaternion(turn).negate().multiplyScalar(100).add(eye); this.aim(pose, look);
    }
    camera.position.copy(eye); camera.up.copy(WORLD_UP); camera.quaternion.copy(pose.quaternion);

    // Until the target is on its way out the lens is set for the nearest it will come, so that it only ever closes.
    if (this.stand.time >= this.stand.length && distance > h.last) h.leaving = true;
    h.last = distance;
    this.focus(camera, t, h.leaving ? distance : this.stand.near, dt);
    return true;
  }

  // Closes the lens on the target as it draws away, and opens it again when there is none.
  focus(camera, target, distance, dt) {
    // Over whatever lens the aircraft camera has set for this frame; one it has not set again is still the last frame's.
    if (camera.fov !== this.lens) this.plain = camera.fov;
    let zoom = 0; const air = target?.kind === 'air';
    if (target) {
      // An aircraft fills over half the height of the picture while it is near, and less of it the further it has gone. One on the
      // ground is given room for its burst to stand in. One that is hurt and flies on goes furthest, behind its own smoke, so it fills more as it goes.
      const away = distance / roomOf(target), onward = air && this.hold && !target.destroyed ? .36 * ease((away - 1.5) / 6) : 0;
      const share = air ? .42 + .2 * Math.min(1, 1 / away) + onward : .28, wanted = 2 * Math.atan(spanOf(target) / (2 * distance * share)) * 180 / Math.PI;
      zoom = Math.log(clamp(wanted, LONGEST, this.plain) / this.plain);
    }
    this.lens = camera.fov = this.plain * Math.exp(this.zoom.to(zoom, target && !air ? 1.8 : 3.6, dt));
    camera.updateProjectionMatrix();
  }
}

// The phone's weapon cap, held to follow what it released, or what it has in the air already. A press that releases a weapon
// takes the view after a moment. A press on a cap that offers one in the air does its own work only if it proves a tap, and a
// thumb that presses with purpose stays down longer than that moment, so it is given longer and takes the view no sooner.
const HOLD_TAKES = .18, TAP_TAKES = .3;
export class WeaponCap {
  constructor() { this.weapon = null; this.age = 0; this.takes = HOLD_TAKES; this.waiting = {}; }
  // A finger lands on a cap. The view is for this press to ask for, and nothing is still owed to an earlier press of this cap.
  start(cap) { this.weapon = null; delete this.waiting[cap]; }
  press(weapon) { this.weapon = weapon; this.age = 0; this.takes = HOLD_TAKES; }
  // A press on a cap that offers a weapon in the air: nothing is done yet. `tap` is what the press does if it proves to be one.
  wait(weapon, cap, tap) { this.press(weapon); this.takes = TAP_TAKES; this.waiting[cap] = tap; }
  // The finger leaves a cap, or the system takes it back (`tapped` false). Returns what a tap has still to do. Each cap is judged
  // by its own finger, so a press on one does nothing for a finger still on the other. `held` is that finger's time on the cap
  // in seconds, since frames that come late must not make a hold of a tap.
  lift(cap, tapped = true, held = this.age) {
    const tap = this.waiting[cap];
    this.weapon = null; delete this.waiting[cap];
    return tapped && held < TAP_TAKES && tap || null;
  }
  release() { this.weapon = null; this.waiting = {}; }
  // Seconds of real time. Returns whether the cap now asks for the weapon's view.
  update(dt) { this.age += dt; return !!this.weapon && this.age >= this.takes; }
}

const ENTRY = 2; // seconds from the first screen to the view behind the aircraft

export class ChaseCamera {
  constructor(aspect) {
    this.camera = new THREE.PerspectiveCamera(51, aspect, 0.8, 65000);
    this.behind = this.camera.clone(); // where the eye belongs while it is still on its way there
    this.entry = null;
    this.mode = 0;
    this.fov = 51; // its own, so a camera that borrows the lens leaves nothing behind
    this.smoothForward = V3(0, 0, -1);
    this.localOffset = V3(0, 6.5, 24);
    this.localVelocity = V3();
    this.lookDirection = V3(0, 0, -1);
    this.viewForward = V3(0, 0, -1);
    this.noisePhase = 0;
    this.waits = false;
    this.scratch = { desired: V3(), local: V3(), look: V3(), up: V3(), drive: V3() };
  }

  toggle() { this.mode = 1 - this.mode; }

  // The eye goes from where the camera is given as standing to its place behind the aircraft in one move, round the aircraft. The aircraft may be
  // flown meanwhile: the move is made about it, and its end is wherever the view behind it has got to. It does not set out while `waits` is true.
  enter(stood, flight) {
    this.entry = { time: 0, round: 0, offset: stood.position.clone().sub(flight.position), lens: stood.fov };
    this.approach(0, flight);
  }

  // What the hand flies by: the view behind the aircraft, whether or not the eye has reached it.
  get pilot() { return this.entry ? this.behind : this.camera; }

  approach(dt, flight) {
    const { camera, behind, entry } = this, at = flight.position, w = THREE.MathUtils.smootherstep(entry.time += this.waits && !entry.time ? 0 : dt, 0, ENTRY);
    if (w >= 1) { this.entry = null; return; }
    behind.position.copy(camera.position); behind.quaternion.copy(camera.quaternion); behind.fov = camera.fov; behind.updateMatrixWorld(true);
    const from = entry.offset, to = V3().copy(camera.position).sub(at), a = Math.atan2(from.x, from.z), b = Math.atan2(to.x, to.z);
    // Which way round is settled as it sets out. From then on the end is followed as it turns, past half a circle too, where the shorter way would change sides.
    const on = b - a - entry.round; entry.round += Math.atan2(Math.sin(on), Math.cos(on));
    const turn = a + entry.round * w, out = lerp(Math.hypot(from.x, from.z), Math.hypot(to.x, to.z), w);
    camera.position.set(at.x + Math.sin(turn) * out, at.y + lerp(from.y, to.y, w), at.z + Math.cos(turn) * out);
    camera.position.y = Math.max(camera.position.y, groundHeight(camera.position.x, camera.position.z) + 2.7);
    // It looks at the aircraft as it goes, and by as much as the view at the end looks past it, more and more.
    camera.up.copy(WORLD_UP); const past = camera.quaternion.clone(), eye = camera.position.clone();
    camera.position.copy(behind.position); camera.lookAt(at.x, at.y + .6, at.z); past.premultiply(camera.quaternion.invert());
    camera.position.copy(eye); camera.lookAt(at.x, at.y + .6, at.z); camera.quaternion.multiply(new THREE.Quaternion().slerp(past, w));
    camera.fov = lerp(entry.lens, behind.fov, w); camera.updateProjectionMatrix(); camera.updateMatrixWorld(true);
  }

  update(dt, flight, aim, running, snap = false, input = null) {
    if (snap || flight.crashed || !running) this.entry = null;
    this.follow(dt, flight, aim, running, snap, input);
    if (this.entry) this.approach(dt, flight);
  }

  // running false holds the pre-start pose: a low three-quarter view of the parked aircraft.
  follow(dt, flight, aim, running, snap = false, input = null) {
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
