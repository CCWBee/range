// The bare simulation behind the pilot of tools/qa_sortie.mjs: no page, no picture, and the controls answer a fifteenth of a second late,
// and every reading and every answer another `wait` sixtieths later, as on a machine that is slow to reach the page.
import * as THREE from '../vendor/three.module.js';
import { Flight, groundHeight } from '../physics.js';
import { Instructor } from '../control.js';
import { Effects } from '../src/effects.js';
import { Engagement } from '../src/engagement.js';
import { ChaseCamera, MunitionCamera } from '../src/camera.js';
import { Sim, STEP } from '../src/sim.js';
import { aimFromTilt, autoGear, pressGear, seekerPress, throttleCommands } from '../src/touch.js';
import { watchHold } from './sortie_pilot.mjs';

export async function dryCockpit(snapshot, { phone = false, trace = false, wait = 0, each = null } = {}) {
  const V3 = (...v) => new THREE.Vector3(...v), scene = new THREE.Scene(), library = { has: (n) => !/prop|rotor/.test(n), asset: () => new THREE.Group() };
  const effects = new Effects(library, scene, new THREE.PlaneGeometry(1, 1), null), flight = new Flight(), store = () => flight.position.clone().add(V3(0, -1, 0)); flight.reset();
  const aircraft = { resetMissiles() {}, resetRockets() {}, resetStores() {}, releaseMissile: store, releaseRocket: store, releaseStore: store }, engagement = new Engagement(library, scene, effects, aircraft, null), instructor = new Instructor(), sim = new Sim();
  const chase = new ChaseCamera(16 / 9), camera = chase.camera, watch = new MunitionCamera((x, z) => Math.max(-82.6, groundHeight(x, z)), () => [...engagement.airTargets, ...effects.targets]); engagement.touch = phone; engagement.oneButton = () => phone;
  // The pilot sends one missile at one target it names, so it flies with the single press.
  engagement.salvo = false;
  const hands = { aim: V3(0, 0, -1), lever: 0, brake: false, gun: false, view: false }, aim = { active: true, direction: V3(0, 0, -1) }, world = { flight, effects, engagement, followingMunition: null }; const kept = {}; let next = { ...hands }, clock = 0, said = 0;
  const run = (frames) => {
    for (let i = 0; i < frames; i++) {
      const v = flight.velocity, from = flight.basis().forward, ref = v.length() > 40 ? v : from, az = Math.max(-.87, Math.min(.87, Math.atan2(Math.sin(Math.atan2(hands.aim.x, -hands.aim.z) - Math.atan2(ref.x, -ref.z)), Math.cos(Math.atan2(hands.aim.x, -hands.aim.z) - Math.atan2(ref.x, -ref.z))))), el = Math.max(-.96, Math.min(.436, Math.asin(hands.aim.y)));
      if (!phone && !(hands.view && !watch.over)) aim.direction = hands.aim.clone();
      sim.advance(1 / 60, { flight, effects, engagement, instructor, aim, steer: () => { if (phone) { aim.direction = aimFromTilt(flight, az, el); flight.setThrottle(hands.lever); } }, firing: () => hands.gun, after: () => autoGear(flight),
        commands: () => (phone ? throttleCommands(hands.lever, flight) : { throttle: Math.abs(hands.lever - flight.throttle) < (hands.lever ? .03 : 1e-4) ? 0 : Math.sign(hands.lever - flight.throttle), brake: hands.brake && flight.throttle < .001 }) });
      effects.draw(1 / 60, flight, camera, 0); watch.update(camera, effects.lastMunition, hands.view, 1 / 60, !!flight.crashed); world.followingMunition = watch.target; watchHold(world, kept); each?.(world, hands);
    }
  };
  return {
    look: async () => (run(wait), { ...snapshot(world), hold: { from: kept.from, to: kept.to } }), picture: async () => {},
    steer: async (d) => { next.aim = V3(...d); if (wait) { run(wait); hands.aim = next.aim; } }, lever: async (x) => { next.lever = x; }, brake: async (on) => { next.brake = on; }, trigger: async (on) => { next.gun = on; }, hold: async (on) => { hands.view = next.view = on; },
    press: async (name) => {
      // As on the page: a weapon's cap that is still held swallows the next press on the caps.
      if (phone && hands.view) throw new Error('a weapon cap is still held: the press would not be read');
      if (name === 'gear') pressGear(flight); else if (name === 'target') engagement.select(flight, aim); else if (name === 'seeker') engagement.toggleSeeker(flight);
      else if (phone) { hands.view = next.view = true; if (name === 'bomb') effects.dropBomb(flight, aircraft); else seekerPress(engagement, flight); } else if (name === 'bomb') effects.dropBomb(flight, aircraft); else engagement.launch(flight);
    },
    again: () => { flight.reset(); effects.reset(); engagement.reset(); instructor.mode = 'assist'; instructor.stallLatched = false; sim.reset(); watch.reset(); Object.assign(hands, next = { aim: V3(0, 0, -1), lever: 0, brake: false, gun: false, view: false }); },
    tick: async () => {
      Object.assign(hands, next); next = { ...hands };
      run(4);
      clock += 4 / 60; if (trace && clock - said > 4) { said = clock; console.log('   ', clock.toFixed(0), flight.position.toArray().map(Math.round).join(' '), 'v', Math.round(flight.velocity.length()), 'lever', flight.throttle.toFixed(2)); }
    },
  };
}
