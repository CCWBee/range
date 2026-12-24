// The seven fixed views, and what the aircraft does to the ground under it.
import * as THREE from '../../vendor/three.module.js';
import { SEA } from './glsl.js';
import { MOUNTS } from './mounts.js';

const V3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), clamp = THREE.MathUtils.clamp, rad = THREE.MathUtils.degToRad;

// Aircraft: place, heading, pitch and bank in degrees, speed. Camera: distance, how far above the tail line,
// its own tilt, swing round the aircraft, field of view, step to the right.
export const POSES = {
  ramp: { at: [11.3, 0, -403], heading: 0, speed: 0, gear: 1, power: 0, cam: [23, 18.3, -9.2, 0, 50] },
  takeoff: { at: [11.3, 2.35, -1450], heading: 1, pitch: 5, bank: 0, speed: 92, gear: 1, power: 1.12, cam: [25, 9.5, -5.2, -6, 50] },
  cloud: { at: [130, 880, 9500], heading: -1, pitch: 5, bank: 0, speed: 200, gear: 0, power: 1.12, cam: [23.5, 16.5, -6, 0, 50] },
  bomb: { at: [880, 180, 235], heading: -95, pitch: 1, bank: 7, speed: 155, gear: 0, power: .96, cam: [35, 17, -13.5, -6, 50, .7], loose: [2.4, -3.5, 7] },
  landing: { at: [11.3, 12, -382], heading: 0, pitch: -.5, speed: 84, gear: 1, power: .5, cam: [25, 13.8, -9.2, 0, 41] },
  apron: { at: [336, 0, -905], heading: 0, speed: 0, gear: 1, power: 0, cam: [23, 5.5, -3.5, -9, 50] },
  'landing-old': { at: [11.3, 18, -315], heading: 0, pitch: 3.5, speed: 84, gear: 1, power: .5, cam: [21, 9, -6.2, 0, 50] },
  'coast-low': { at: [2375, SEA + 60, 2960], heading: -46, pitch: 2, bank: -7, speed: 150, gear: 0, power: .9, cam: [30, 9, -4.5, 4, 52, 10] },
  'town-far': { at: [2500, SEA + 900, 1500], heading: 4, pitch: 2, bank: 0, speed: 180, gear: 0, power: .85, cam: [30, 14, -7.5, 0, 50] },
};

export function stage(flight, p) {
  flight.reset(); const h = rad(p.heading);
  flight.position.set(p.at[0], p.at[1] || flight.position.y, p.at[2]);
  flight.attitude.setFromEuler(new THREE.Euler(rad(p.pitch || 0), -h, -rad(p.bank || 0), 'YXZ'));
  flight.velocity.set(Math.sin(h), 0, -Math.cos(h)).multiplyScalar(p.speed); flight.gear = !!p.gear; flight.gearPosition = p.gear; flight.throttle = flight.spool = p.power; flight.reheat = p.power > 1 ? 1 : 0;
  flight.surfaces.nozzle = clamp(p.power, 0, 1); if (p.speed) { flight.grounded = flight.onGround = false; flight.airborneTime = 5; for (const l of flight.legs) l.compression = 0; flight.surfaces.canardL = flight.surfaces.canardR = -.06; }
}
export function frame(camera, flight, p) {
  const [distance, above, tilt, swing, fov, aside = 0] = p.cam, h = rad(p.heading), a = rad(above), s = h + rad(swing);
  camera.position.set(flight.position.x - Math.sin(s) * Math.cos(a) * distance, flight.position.y + .4 + Math.sin(a) * distance, flight.position.z + Math.cos(s) * Math.cos(a) * distance);
  camera.position.x += Math.cos(s) * aside; camera.position.z += Math.sin(s) * aside;
  camera.rotation.set(rad(tilt), -h - rad(swing) * .55, 0, 'YXZ'); camera.fov = fov; camera.updateProjectionMatrix();
}

const euler = new THREE.Euler(0, 0, 0, 'YXZ');
// The aircraft's glow on the wet ground, and the water its jet pipes throw up.
export function wetWork(flight, clock, pavement, spray) {
  const p = flight.position, u = pavement.uniforms; euler.setFromQuaternion(flight.attitude);
  // The fire's streaks on the wet have gone by the time it is some twenty metres up.
  u.power.value = flight.reheat * (1 - THREE.MathUtils.smoothstep(p.y, 9, 21)); u.jet.value.set(p.x, p.y, p.z, -euler.y);
  for (const [i, at] of MOUNTS.pipes.entries()) u.fires.value[i].set(...at).applyQuaternion(flight.attitude).add(p);
  u.aft.value.set(0, 0, 1).applyQuaternion(flight.attitude);
  // Water thrown up off the runway by the jet pipes at low height.
  const low = clamp(1 - (p.y - 2) / 22, 0, 1) * clamp((flight.reheat - .1) * 2, 0, 1) * (p.x > -40 && p.x < 60 && p.z < -380 && p.z > -1850 ? 1 : 0);
  spray.visible = low > .01; spray.material.uniforms.power.value = low; spray.position.set(p.x, 0, p.z); spray.rotation.y = euler.y;
  spray.updateMatrixWorld(); for (const i of [0, 1]) spray.worldToLocal(spray.material.uniforms.fires.value[i].copy(u.fires.value[i])); spray.material.uniforms.aft.value.set(0, 0, 1).applyQuaternion(flight.attitude).transformDirection(spray.matrixWorld.clone().invert());
}
