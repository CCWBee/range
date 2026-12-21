// RANGE simulation clock: everything that decides what happens (the controls, the flight model, the
// traffic, the gun, every store and every hit) runs here in fixed steps, so a sortie comes out the
// same at any frame rate. Kept out of main.js because main.js awaits the library at the top level and
// node cannot import it: tools/test_sim.mjs flies the same sortie at 30, 60 and 120 frames a second.
//
// A frame rarely ends on a step, so what is drawn is placed between the last two steps (`present`)
// and put back afterwards (`restore`). Without that a frame moves the aircraft by a whole number of
// steps, one here and none there, and the ground shudders under it.
import * as THREE from '../vendor/three.module.js';
import { advanceGun } from './gun.js';

export const STEP = 1 / 120;
const MAX_STEPS = 40;
// Anything further than this in one step was placed there, not flown there, and is drawn as it is.
const TELEPORT = 20;

export class Sim {
  constructor() {
    this.accumulator = 0;
    this.gunTimer = 0;
    this.from = { position: new THREE.Vector3(), attitude: new THREE.Quaternion() };
    this.now = { position: new THREE.Vector3(), attitude: new THREE.Quaternion() };
    this.stepped = false;
    this.moved = [];
  }

  // A new sortie: nothing to blend from, and no part of a step or a gun period carried over.
  reset() { this.accumulator = 0; this.gunTimer = 0; this.stepped = false; }

  // How far the frame is between the last step's start (0) and its end (1).
  get blend() { return Math.min(1, Math.max(0, this.accumulator / STEP)); }

  // One frame's worth of steps. `world` holds the modules and the live controls:
  //   flight, instructor, engagement, effects
  //   aim       the aim state the instructor follows; steer may change its direction
  //   steer     optional, called each step before the controls are read (the phone's tilt)
  //   commands  returns the keyboard's or the slider's demands
  //   firing    returns whether the trigger is held
  //   after     optional, called after the flight model has moved (the phone's automatic gear)
  advance(dt, world) {
    const { flight, instructor, engagement, effects, aim } = world;
    this.accumulator += dt;
    let steps = 0;
    while (this.accumulator >= STEP - 1e-9 && steps < MAX_STEPS) {
      this.from.position.copy(flight.position); this.from.attitude.copy(flight.attitude);
      this.stepped = true;
      world.steer?.(STEP);
      flight.step(STEP, instructor.update(STEP, flight, aim, world.commands()));
      world.after?.();
      engagement.update(STEP, flight, aim);
      const gun = advanceGun(this.gunTimer, STEP, world.firing() && !flight.crashed, flight.spec.gun.period);
      this.gunTimer = gun.timer;
      for (let i = 0; i < gun.shots; i++) effects.fireGun(flight);
      effects.step(STEP, flight);
      this.accumulator -= STEP;
      steps++;
    }
    if (steps >= MAX_STEPS) this.accumulator = 0;
    return steps;
  }

  // Put the aircraft, and every object in the lists that knows its previousPosition, where they are
  // at this frame's moment. Always followed by restore() before the next step.
  present(flight, ...lists) {
    this.moved.length = 0;
    if (!this.stepped) return;
    const k = this.blend;
    this.now.position.copy(flight.position); this.now.attitude.copy(flight.attitude);
    this.presented = true;
    if (this.from.position.distanceToSquared(flight.position) < TELEPORT * TELEPORT) {
      flight.position.lerpVectors(this.from.position, this.now.position, k);
      flight.attitude.slerpQuaternions(this.from.attitude, this.now.attitude, k);
    }
    for (const list of lists) for (const object of list) {
      const from = object.previousPosition;
      if (!from || from.distanceToSquared(object.position) > TELEPORT * TELEPORT) continue;
      (object.steppedPosition ||= new THREE.Vector3()).copy(object.position);
      object.position.lerpVectors(from, object.steppedPosition, k);
      this.moved.push(object);
    }
  }

  restore(flight) {
    if (!this.presented) return;
    this.presented = false;
    flight.position.copy(this.now.position); flight.attitude.copy(this.now.attitude);
    for (const object of this.moved) object.position.copy(object.steppedPosition);
    this.moved.length = 0;
  }
}
