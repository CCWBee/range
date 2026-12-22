// The seven fixed views, and what the aircraft does to the ground under it.
import * as THREE from '../../vendor/three.module.js';
import { SEA } from './glsl.js';

const V3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), clamp = THREE.MathUtils.clamp, rad = THREE.MathUtils.degToRad;

// Aircraft: place, heading, pitch and bank in degrees, speed. Camera: distance, how far above the tail line,
// its own tilt, swing round the aircraft, field of view, step to the right.
export const POSES = {
  ramp: { at: [11.3, 0, -476.3], heading: 0, speed: 0, gear: 1, power: 0, cam: [20.5, 21, -9.8, 0, 50] },
  takeoff: { at: [11.3, 3.6, -900], heading: 1, pitch: 9, bank: 0, speed: 92, gear: 1, power: 1.12, cam: [23.5, 10.5, -3.8, -4, 50] },
  cloud: { at: [130, 880, 9500], heading: -1, pitch: 5, bank: 0, speed: 200, gear: 0, power: 1.12, cam: [23.5, 16.5, -6, 0, 50] },
  bomb: { at: [900, 270, 430], heading: -96, pitch: 1, bank: -8, speed: 155, gear: 0, power: .96, cam: [31, 21.5, -14, -5, 50], loose: [1.4, -4.6, 1] },
  landing: { at: [11.3, 32, -100], heading: 0, pitch: 6, speed: 84, gear: 1, power: .5, cam: [19.6, 21.5, -11.8, 0, 50] },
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
// The aircraft's shade and glow on the wet ground, and the water its jet pipes throw up.
export function wetWork(flight, clock, pavement, spray) {
  const p = flight.position, u = pavement.material.uniforms; euler.setFromQuaternion(flight.attitude);
  u.jet.value.set(p.x, p.y, p.z, -euler.y); u.power.value = flight.reheat;
  for (const [i, x] of [-.576, .576].entries()) u.fires.value[i].set(x, -.1, 7.4).applyQuaternion(flight.attitude).add(p);
  // Water thrown up off the runway by the jet pipes at low height.
  const low = clamp(1 - (p.y - 2) / 22, 0, 1) * clamp((flight.reheat - .1) * 2, 0, 1) * (p.x > -40 && p.x < 60 && p.z < -380 && p.z > -1850 ? 1 : .0), n = spray.puffs.length;
  spray.mesh.visible = low > .01;
  if (low > .01) spray.puffs.forEach((q, i) => {
    const life = (i / n + clock * .9) % 1, side = Math.sin(i * 12.9898) , lift = Math.abs(Math.sin(i * 78.233)), back = 9 + 34 * life + 4 * lift;
    const at = V3(side * (1.2 + 9 * life), 0, back).applyAxisAngle(V3(0, 1, 0), euler.y);
    q[0] = p.x + at.x; q[1] = .4 + lift * (1 + 5.5 * life); q[2] = p.z + at.z; q[3] = 2.6 + 7 * life; q[4] = 8 + i % 8; q[5] = i; q[6] = low * .85 * Math.sin(Math.PI * Math.min(1, life * 1.05)) ** .7; q[7] = 1.4;
  });
}
