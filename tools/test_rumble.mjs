// The rumble of src/rumble.js with pretended motors that write down what they are asked: each feeling's shape and length, the ceilings,
// silence in level flight, what is sent and how often at 30, 60 and 144 frames a second, every way it must stop, controllers that refuse, throw,
// answer late or have no motors, and the whole sortie of tools/sortie_pilot.mjs. Then spoiled copies of the module, each of which must fail.
//   node tools/test_rumble.mjs [--out DIR]     DIR gets the sortie's record, which tools/rumble_chart.py draws. Chained.
// What any of it feels like only a hand can say.
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import * as THREE from '../vendor/three.module.js';
import { Flight } from '../physics.js';
import * as real from '../src/rumble.js';
import { dryCockpit } from './sortie_dry.mjs';
import { Pilot } from './sortie_pilot.mjs';

const RATES = [30, 60, 144], loose = [], hear = (reason) => loose.push(String(reason)), turn = () => new Promise((r) => setTimeout(r, 0));
process.on('unhandledRejection', hear);

// Motors as Chromium's: one effect at a time, ended early by the next with `preempted`.
function motors(calls, clock, how = '') {
  let playing = null;
  return { effects: ['dual-rumble'],
    playEffect(type, p) {
      calls.push({ t: clock.t, strong: p.strongMagnitude, weak: p.weakMagnitude, length: p.duration, type, delay: p.startDelay });
      if (how === 'throws') throw new TypeError('no'); if (how === 'rejects') return Promise.reject(new Error('no')); if (how === 'invalid') return Promise.resolve('invalid-parameter');
      if (how === 'silent') return undefined; playing?.('preempted'); return new Promise((done) => { playing = done; });
    },
    reset() { calls.push({ t: clock.t, stop: true }); playing?.('preempted'); playing = null; return how === 'rejects' ? Promise.reject(new Error('gone')) : Promise.resolve('complete'); } };
}
// A world that stands still until a check moves it, and the module over it.
function stand(m, { hz = 60, how = '', make } = {}) {
  const V = (...v) => new THREE.Vector3(...v), clock = { t: 1000 }, calls = [], pad = { connected: true, index: 0, vibrationActuator: make ? make(calls, clock) : motors(calls, clock, how) };
  const flight = { elapsed: 5, crashed: false, onGround: false, legs: [{ contact: false }, { contact: false }, { contact: false }], reheat: 0, gearPosition: 0, bombs: 4, rounds: 150, velocity: V(0, 0, -200), position: V(0, 700, 0), impact: 0, alpha: .03, alphaShift: 0, ias: 200, brake: false };
  const world = { flight, effects: { targets: [{ position: V(0, 0, -900), destroyed: false }] }, engagement: { seeker: { locked: false }, remaining: 2, rocketsRemaining: 16, airTargets: [{ position: V(0, 700, -4000), destroyed: false }] } };
  const s = { world, flight, calls, clock, pad, inUse: pad, flying: true, lost: false }; s.r = new m.Rumble(world, () => s.inUse, () => clock.t); s.r.gun = false;
  s.frame = (ms = 1000 / hz) => { clock.t += ms; if (s.flying) flight.elapsed += ms / 1000; s.r.update(s.flying, s.lost); };
  s.run = (seconds, each) => { const n = calls.length; for (let i = 0, e = Math.round(seconds * hz); i < e; i++) { each?.(i); s.frame(); } return calls.slice(n); };
  s.run(.1); return s;
}
const plays = (calls) => calls.filter((c) => !c.stop);
// What the hand has at each moment of a record: an effect holds until the next call or its own end.
const felt = (calls, t) => { let c = null; for (const n of calls) if (n.t <= t) c = n; return !c || c.stop || t >= c.t + c.length ? { strong: 0, weak: 0 } : c; };

const DO = {
  lock: (s) => { s.world.engagement.seeker.locked = true; }, missile: (s) => { s.world.engagement.remaining--; }, rocket: (s) => { s.world.engagement.rocketsRemaining--; }, bomb: (s) => { s.flight.bombs--; },
  reheat: (s) => { s.flight.reheat = .5; }, gear: (s) => { s.flight.gearPosition = .5; s.frame(); s.flight.gearPosition = 1; },
  touchdown: (s) => { s.flight.impact = 5.5; s.flight.legs[1].contact = true; }, kill: (s) => { s.world.effects.targets[0].destroyed = true; s.world.effects.targets[0].position.copy(s.flight.position); }, crash: (s) => { s.flight.crashed = true; },
};
// The stretches with anything in the hand, from one moment to another, in steps of a millisecond.
const stretches = (calls, from, to) => { const all = []; let on = 0; for (let t = from; t <= to; t++) { const f = felt(calls, t), is = f.strong > 0 || f.weak > 0; if (is) on++; if ((!is || t === to) && on) { all.push(on); on = 0; } } return all; };
// Frames of `low` to `high` ms, by chance but the same each time.
const uneven = (seed, low, high) => () => { seed = seed * 16807 % 2147483647; return low + (high - low) * seed / 2147483647; };
// How each must come out: the most each motor reaches, whether it is there in the first frame, and the longest it may last.
const SHAPE = {
  lock: { strong: [0, 0], weak: [.4, .7], most: .25 }, missile: { strong: [.8, .95], weak: [.6, .8], most: .8 }, rocket: { strong: [.4, .7], weak: [.6, .9], most: .12 }, bomb: { strong: [.6, .85], weak: [0, 0], most: .25 },
  reheat: { strong: [.3, .5], weak: [.1, .3], most: 1, late: true }, gear: { strong: [.25, .45], weak: [0, 0], most: .15 }, touchdown: { strong: [.8, .95], weak: [.3, .5], most: .25 }, kill: { strong: [.7, .9], weak: [0, 0], most: .5 }, crash: { strong: [1, 1], weak: [1, 1], most: .3 },
};

const checks = {
  async 'each feeling has its shape and its length'(m) {
    assert.deepEqual(Object.keys(m.FEEL).sort(), Object.keys(SHAPE).sort());
    for (const hz of RATES) for (const [name, want] of Object.entries(SHAPE)) {
      const s = stand(m, { hz }), from = s.calls.length; DO[name](s); s.frame(); const first = s.calls.at(-1), at = s.clock.t, frame = 1000 / hz; s.run(1.5); const got = s.calls.slice(from), told = `${name} at ${hz}`;
      if (!want.late) assert(first && !first.stop && first.t === at, `${told}: it comes in the frame it happens in`);
      for (const motor of ['strong', 'weak']) { const most = Math.max(...plays(got).map((c) => c[motor])); assert(most >= want[motor][0] - 1e-9 && most <= want[motor][1] + 1e-9, `${told}: ${motor} ${most}`); }
      assert(got.at(-1).stop && got.at(-1).t - at <= want.most * 1000 + frame + 1, `${told}: over in ${got.at(-1).t - at} ms`);
    }
    // Told apart: a lock is two, a missile runs on in the weak motor after the strong has gone, a bomb has no weak motor in it.
    const s = stand(m), n = s.calls.length; DO.lock(s); s.run(1); assert.deepEqual(s.calls.slice(n).map((c) => (c.stop ? 0 : 1)), [1, 0, 1, 0], 'a lock is two ticks');
    const k = stand(m), at = k.clock.t; DO.missile(k); k.run(1); const late = felt(k.calls, at + 420); assert(late.strong === 0 && late.weak > .2, 'the kick runs out along the motor');
    const landing = (sink) => { const l = stand(m); l.flight.impact = sink; l.flight.legs[1].contact = true; l.frame(); return l.calls.at(-1).strong; }; assert(landing(.5) < landing(2) && landing(2) < landing(5) && landing(.5) > .15, 'a landing is as hard as it was');
    const kill = (far) => { const l = stand(m); l.world.engagement.airTargets[0].position.set(0, 700, -far); l.world.engagement.airTargets[0].destroyed = true; l.frame(); return l.calls.at(-1).strong; }; assert(kill(400) > kill(2000) && kill(2000) > kill(3900) && kill(9000) > .15, 'a kill is lighter from far away');
  },
  async 'a lock is two ticks with a rest between them however late the frames come'(m) {
    for (const [low, high] of [[7, 7], [16.7, 16.7], [50, 50], [70, 70], [100, 100], [140, 140], [200, 200], [30, 70], [20, 80], [10, 200]]) for (let seed = 1; seed < 60; seed++) {
      const s = stand(m), next = uneven(seed, low, high), n = s.calls.length, at = s.clock.t; DO.lock(s); for (let t = 0; t < 1200;) { const ms = next(); s.frame(ms); t += ms; }
      const got = stretches(s.calls.slice(n), at, s.clock.t), told = `frames of ${low} to ${high} ms, ${seed}`; assert.equal(got.length, 2, `${told}: ${got.length} ticks`); assert(got.every((ms) => ms >= 55), `${told}: ${got}`);
      const c = s.calls.slice(n); assert(c.length >= 4 && c[2].t - c[1].t >= 60, `${told}: a rest of ${c[2]?.t - c[1]?.t}`);
    }
  },
  async 'a held gun has no hole in it on a slow picture'(m) {
    for (const [low, high] of [[66, 66], [83, 83], [71, 95], [100, 100], [88, 112], [100, 200], [200, 200], [16, 200]]) for (let seed = 1; seed < 9; seed++) {
      const s = stand(m), next = uneven(seed, low, high), from = s.clock.t; s.r.gun = true; while (s.clock.t < from + 5000) s.frame(next());
      const first = s.calls.find((c) => c.t > from).t, got = stretches(s.calls, Math.ceil(first), Math.floor(s.clock.t)); assert.equal(got.length, 1, `frames of ${low} to ${high} ms: ${got.length} pieces`);
      s.r.gun = false; s.frame(); assert(s.calls.at(-1).stop && s.calls.at(-1).t === s.clock.t);
    }
  },
  async 'the runway is felt joint by joint, and the brakes stay under the warning of a stall'(m) {
    const roll = (hz, v, brake) => { const s = stand(m, { hz }); s.flight.onGround = true; s.flight.legs[1].contact = true; s.run(1); s.flight.brake = brake; s.flight.velocity.set(0, 0, -v); s.run(.5); const from = s.clock.t, c = s.run(4); return { c, on: stretches(s.calls, Math.ceil(from), Math.floor(s.clock.t)) }; };
    for (const v of [30, 50, 70, 90]) { const beats = RATES.map((hz) => roll(hz, v, true).on.length); assert(Math.max(...beats) - Math.min(...beats) <= 1 && Math.abs(beats[1] - 4 * v / 20) <= 1.5, `${v} m/s: ${beats} beats in four seconds`); }
    for (const hz of RATES) for (const v of [30, 60, 90]) for (const brake of [false, true]) {
      const { c, on } = roll(hz, v, brake), told = `${v} m/s at ${hz}${brake ? ', braked' : ''}`; assert(on.every((ms) => ms < 600), `${told}: ${on}`); assert(on.reduce((a, b) => a + b, 0) < 2600, `${told}: ${on.reduce((a, b) => a + b, 0)} ms of 4000`); assert(c.length / 4 <= 24, `${told}: ${c.length}`);
    }
    const strong = (v) => Math.max(0, ...plays(roll(60, v, true).c).map((c) => c.strong)), words = stand(m); words.flight.alpha = .28; const warning = Math.max(...plays(words.run(1)).map((c) => c.strong));
    assert(strong(80) > .1 && strong(80) < warning, `the brakes ${strong(80)}, the warning ${warning}`); assert(strong(30) < strong(60) * .6, 'and they fade as it slows');
  },
  async 'no lasting level passes a third, and no two feelings add up to a roar'(m) {
    const names = Object.keys(m.FEEL).filter((n) => n !== 'crash'), event = (name, age) => ({ name, age, force: 1 }), full = { gun: true, buffet: 1, runway: 1, brakes: 1 };
    for (let t = 0; t < 1; t += .01) { const o = m.mix([], { ...full, time: t }); assert(o.strong <= .35 && o.weak <= .35, `the levels alone: ${JSON.stringify(o)}`); }
    for (const a of names) for (const b of names) for (let t = 0; t < 1; t += .02) { const o = m.mix([event(a, t), event(b, t)], { ...full, time: t }); assert(o.strong <= .9 + 1e-9 && o.weak <= .8 + 1e-9, `${a} and ${b}: ${JSON.stringify(o)}`); }
    // The buffet: a trace in a turn, well under the gun, begun before the words are written at an angle of .28, and growing.
    const at = (alpha) => { const s = stand(m); s.flight.alpha = alpha; const c = plays(s.run(1)); return c.length ? Math.max(...c.map((x) => x.strong)) : 0; }, grow = [.235, .255, .27, .29, .31, .34].map(at);
    assert.equal(grow[0], 0, 'nothing below the edge'); for (let i = 1; i < grow.length; i++) assert(grow[i] > grow[i - 1], `it grows: ${grow}`); assert(grow[1] <= .13 && grow[2] <= .16 && grow.at(-1) > .3, `faint first: ${grow}`);
    const slow = stand(m); slow.flight.alpha = .36; slow.flight.ias = 45; assert(Math.max(...plays(slow.run(1)).map((c) => c.strong)) > .3, 'a slow stall is felt as well as a fast one');
    const roll = (v, brake) => { const s = stand(m); s.flight.onGround = true; s.flight.legs[1].contact = true; s.run(1); s.flight.brake = brake; s.flight.velocity.set(0, 0, -v); const c = plays(s.run(1)), most = (k) => Math.max(0, ...c.map((x) => x[k])); return { strong: most('strong'), weak: most('weak') }; };
    assert.equal(roll(0, false).weak, 0); assert(roll(25, false).weak < roll(70, false).weak && roll(70, false).strong === 0 && roll(70, true).strong > .1, 'the runway by its speed, the brakes over it');
  },
  async 'level flight is silent, and so is an engine that only runs'(m) {
    for (const hz of RATES) {
      const flight = new Flight(); flight.reset(); flight.position.set(-9000, 900, 2000); flight.velocity.set(0, 0, -210); flight.onGround = flight.grounded = false; flight.airborneTime = 30; flight.gear = false; flight.gearPosition = 0; flight.setThrottle(.62); flight.spool = .62;
      const clock = { t: 0 }, calls = [], r = new m.Rumble({ flight, effects: { targets: [] }, engagement: { seeker: {}, airTargets: [] } }, () => ({ index: 0, vibrationActuator: motors(calls, clock) }), () => clock.t);
      for (let i = 0; i < 20 * hz; i++) { for (let k = 0; k < 120 / hz; k++) flight.step(1 / 120, { pitch: 0, roll: 0, yaw: 0, throttle: 0 }); clock.t += 1000 / hz; r.update(true); }
      assert(!flight.crashed && flight.velocity.length() > 150); assert.equal(calls.length, 0, `${hz} frames: ${JSON.stringify(calls.slice(0, 3))}`);
    }
    const s = stand(m); s.flight.reheat = 1; s.run(1.5); assert.equal(s.run(5).length, 0, 'reheat that stays lit is silent');
  },
  async 'a held gun has no hole in it, is not sent too often and is gone in a frame'(m) {
    for (const hz of [...RATES, 'uneven']) {
      const s = stand(m, { hz: hz === 'uneven' ? 60 : hz }), n = s.calls.length, from = s.clock.t; s.r.gun = true; let seed = 7;
      if (hz === 'uneven') for (let i = 0; i < 200; i++) { seed = seed * 16807 % 2147483647; s.frame(seed % 5 ? 16.7 : 16.7 + seed % 40); } else s.run(3);
      const held = s.calls.slice(n), end = s.clock.t; assert(held.length > 5 && held.every((c) => !c.stop && c.weak > .25 && c.type === 'dual-rumble' && c.delay === 0 && c.length <= 5000));
      for (let t = from + 40; t < end; t += 5) assert(felt(s.calls, t).weak > .25, `${hz}: a hole ${t - from} ms in`);
      assert(held.length / ((end - from) / 1000) <= 20.5, `${hz}: ${held.length} in ${end - from} ms`);
      s.r.gun = false; s.frame(); assert(s.calls.at(-1).stop && s.calls.at(-1).t === s.clock.t, `${hz}: gone at once`); assert.equal(s.run(1).length, 0, 'one stop and then nothing');
    }
    // The busiest there is: a shuddering wing, the gun and a store every half second.
    for (const hz of RATES) { const s = stand(m, { hz }); s.flight.alpha = .33; s.r.gun = true; const c = s.run(5, (i) => { if (i % Math.round(hz / 2) === 0) s.flight.bombs--; }); let most = 0; for (const a of c) most = Math.max(most, c.filter((b) => b.t >= a.t && b.t < a.t + 1000).length); assert(most <= 24, `${hz}: ${most} in a second`); }
  },
  async 'it stops for a pause, the tour, the switch, a lost controller and another hand, and says no more'(m) {
    const ways = {
      'a pause between frames': (s) => { s.r.stop(); s.flying = false; }, 'a pause, the tour or a lost view': (s) => { s.flying = false; s.frame(); }, 'the switch': (s) => { s.r.set(false); }, 'another hand': (s) => { s.inUse = null; s.frame(); },
      unplugged: (s) => { s.pad.connected = false; s.inUse = null; s.frame(); }, 'a new sortie': (s) => { s.flight.elapsed = 0; s.r.gun = false; s.frame(); },
    };
    for (const hz of RATES) for (const [name, go] of Object.entries(ways)) {
      const s = stand(m, { hz }); DO.missile(s); s.r.gun = true; s.run(.2); assert(!s.calls.at(-1).stop); const n = s.calls.length, t = s.clock.t; go(s); s.run(1);
      const after = s.calls.slice(n); assert(after.length === 1 && after[0].stop && after[0].t - t <= 100, `${name} at ${hz}: ${JSON.stringify(after)}`);
    }
    // What happens meanwhile is not felt when it goes on, and a new sortie is no landing and no set of weapons.
    const s = stand(m); s.flying = false; s.run(.2); DO.bomb(s); DO.kill(s); s.flight.legs[1].contact = true; s.run(.2); s.flying = true; assert.equal(s.run(1).length, 0);
    const a = stand(m); a.flight.elapsed = 0; a.flight.bombs = 3; a.flight.gearPosition = 1; a.flight.legs[1].contact = true; a.world.engagement.remaining = 1; assert.equal(a.run(1).length, 0, 'a new sortie begins in silence');
  },
  async 'a crash is ended by its screen and is the largest of the great knocks'(m) {
    // How much of the strong motor a feeling has: its level by its time, as it was sent.
    const much = (name, hz, delay) => { const s = stand(m, { hz }), n = s.calls.length; DO[name](s); s.frame(); const at = s.clock.t; let sum = 0, shown = 0; while (s.clock.t < at + 1200) { if (name === 'crash' && !shown && s.clock.t + 1000 / hz >= at + delay - .01) { s.lost = true; shown = s.clock.t + 1000 / hz; } s.frame(); } const c = s.calls.slice(n); for (let t = at; t < s.clock.t; t++) sum += felt(c, t).strong / 1000; return { sum, c, at, shown }; };
    for (const hz of RATES) {
      const others = ['missile', 'rocket', 'bomb', 'touchdown', 'kill'].map((name) => much(name, hz).sum);
      for (const delay of [100, 117, 150]) { const { sum, c, at, shown } = much('crash', hz, delay), told = `screen after ${delay} ms at ${hz}`; assert(sum > Math.max(...others), `${told}: ${sum.toFixed(3)} beside ${others.map((v) => v.toFixed(3))}`); assert(c.at(-1).stop && c.at(-1).t - shown <= 101 && c.filter((x) => x.stop).length === 1, `${told}: ${c.at(-1).t - shown} ms after the screen, ${c.at(-1).t - at} in all`); }
    }
  },
  async 'a crash is felt alone, once'(m) {
    for (const hz of RATES) {
      const s = stand(m, { hz }); DO.missile(s); s.r.gun = true; s.run(.1); const n = s.calls.length, t = s.clock.t; s.flight.crashed = true; s.flight.brake = true; s.flight.onGround = true; s.frame(); DO.kill(s); s.world.engagement.airTargets[0].destroyed = true; s.run(.1); s.lost = true; s.run(3);
      const after = s.calls.slice(n); assert(after[0].strong === 1 && after[0].weak === 1); assert(after.at(-1).stop && after.at(-1).t - t <= 200 + 2000 / hz, `over in ${after.at(-1).t - t}`); assert.equal(after.filter((c) => c.stop).length, 1); assert(plays(after).every((c) => c.strong === 1));
    }
  },
  async 'motors that refuse, throw, never answer or are not there do no harm'(m) {
    for (const how of ['throws', 'rejects', 'invalid']) {
      const s = stand(m, { how }), told = []; s.r.onAble = (v) => told.push(v); assert.equal(s.r.able, true); s.r.gun = true; s.frame(); await turn(); await turn(); s.run(1); await turn();
      assert.equal(plays(s.calls).length, 1, `${how}: asked once`); assert.equal(s.r.able, false); assert.deepEqual(told, [false]);
    }
    const quiet = stand(m, { how: 'silent' }); quiet.r.gun = true; assert(plays(quiet.run(1)).length > 5, 'no answer at all is no matter');
    for (const make of [() => null, () => undefined, () => ({}), () => ({ type: 'vibration', pulse() {} }), () => ({ effects: ['trigger-rumble'], playEffect() { assert.fail('asked for what it has not'); } }), () => ({ canPlayEffectType: () => false, playEffect() { assert.fail('asked for what it has not'); } })]) {
      const s = stand(m, { make }); s.r.gun = true; s.run(.5); s.r.stop(); assert.equal(s.calls.length, 0); assert.equal(s.r.able, false);
    }
    // One that has no way to stop but a new effect.
    const old = stand(m, { make: (calls, clock) => { const all = motors(calls, clock); return { playEffect: all.playEffect }; } }); old.r.gun = true; old.run(.5); old.r.gun = false; old.run(.5); assert(old.calls.at(-1).strong === 0 && old.calls.at(-1).weak === 0 && old.calls.at(-1).length <= 100);
    // A refusal that comes after another controller has been taken up is about the first.
    let refuse; const late = stand(m, { make: () => ({ playEffect: () => new Promise((_, no) => { refuse ??= no; }) }) }); late.r.gun = true; late.frame(); const calls = []; late.inUse = { index: 1, vibrationActuator: motors(calls, late.clock) }; late.run(.2); refuse(new Error('late')); await turn(); late.run(1);
    assert(plays(calls).length > 5 && late.r.able && !calls.some((c) => c.stop), 'a late refusal does not silence the next controller');
    const none = stand(m); none.inUse = null; none.run(.1); const n = none.calls.length; none.r.gun = true; DO.bomb(none); none.run(1); assert.equal(none.calls.length, n, 'none in use, nothing sent');
    await turn(); assert.deepEqual(loose, [], 'no refusal is left unhandled');
  },
  async 'the controller in use is the one that moved last, until another hand'(m) {
    const kept = [globalThis.window, Object.getOwnPropertyDescriptor(globalThis, 'navigator')], on = {}, pad = (index) => ({ index, connected: true, axes: [0, .02], buttons: [{ value: 0 }, { value: 0 }] }), pads = [pad(0), null, pad(2)]; let asked = 0;
    globalThis.window = { addEventListener: (type, f) => { (on[type] ||= []).push(f); } }; Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { getGamepads: () => { asked++; return pads; } } });
    try {
      const use = m.padInUse(), send = (type, event = {}) => on[type].forEach((f) => f(event)); assert.equal(use(), null); assert.equal(asked, 0, 'nothing is asked for before one is there'); send('gamepadconnected'); assert.equal(use(), null, 'one that lies still is not in use');
      pads[0].axes[1] = .06; assert.equal(use(), null, 'nor one whose stick only trembles'); pads[2].buttons[1].value = 1; assert.equal(use(), pads[2]); assert.equal(use(), pads[2]); pads[0].axes[0] = .5; assert.equal(use(), pads[0]);
      send('mousemove', { movementX: 1, movementY: 0 }); assert.equal(use(), pads[0], 'a knocked table is no hand'); send('mousemove', { movementX: 9, movementY: 3 }); assert.equal(use(), null); pads[0].axes[0] = -.5; assert.equal(use(), pads[0]);
      send('keydown'); assert.equal(use(), null); pads[0].axes[0] = .5; use(); send('touchstart'); assert.equal(use(), null); pads[0].axes[0] = 0; use(); pads[0].connected = false; assert.equal(use(), null); pads[0] = null; assert.equal(use(), null);
      const held = pads[2] = pad(2), fresh = m.padInUse(); held.buttons[0].value = 1; on.gamepadconnected.at(-1)(); assert.equal(fresh(), held, 'the button that makes one known takes it up');
    } finally { globalThis.window = kept[0]; if (kept[1]) Object.defineProperty(globalThis, 'navigator', kept[1]); else delete globalThis.navigator; }
  },
};

const pass = (name, data = {}) => console.log('PASS', name, JSON.stringify(data));
for (const [name, check] of Object.entries(checks)) { await check(real); pass(name); }

// Spoiled copies: [what is changed, into what, the check that must notice].
const source = readFileSync(new URL('../src/rumble.js', import.meta.url), 'utf8').replace(/\r/g, ''), SPOILED = {
  'a crash that goes on': ['strong: [[1, 0, 0, .3, 0]]', 'strong: [[1, 0, 0, .6, 0]]', 'each feeling has its shape and its length'], 'a crash that does not hear of its screen': ['time - this.shown >= AFTER * 1000', 'false', 'a crash is ended by its screen and is the largest of the great knocks'], 'a crash of a tenth of a second': ['strong: [[1, 0, 0, .3, 0]]', 'strong: [[1, 0, 0, .1, 0]]', 'a crash is ended by its screen and is the largest of the great knocks'],
  'a tick passed over by a late frame': ['if (step > e.age && step < age)', 'if (false)', 'a lock is two ticks with a rest between them however late the frames come'], 'an effect too short for a slow picture': ['length: 300, ', 'length: 160, ', 'a held gun has no hole in it on a slow picture'], 'a runway with no rest in it': ['const joint = Math.max(0, Math.cos(2 * Math.PI * (levels.rolled || 0) / L.runway.slab));', 'const joint = 1;', 'the runway is felt joint by joint, and the brakes stay under the warning of a stall'], 'brakes louder than the warning': ['strong: .14, fast: 60', 'strong: .2, fast: 25', 'the runway is felt joint by joint, and the brakes stay under the warning of a stall'],
  'one tick for a lock': [', [.6, .13, 0, .06, 0]', '', 'each feeling has its shape and its length'], 'a gun over the ceiling': ['ceiling: .34', 'ceiling: .6', 'no lasting level passes a third, and no two feelings add up to a roar', ['weak: .33', 'weak: .5']],
  'feelings that add up': ['strong = Math.max(strong, e.force * most(f.strong, e.age))', 'strong += e.force * most(f.strong, e.age)', 'no lasting level passes a third, and no two feelings add up to a roar'], 'a buffet that fades with the air': ['flight.ias > 30', 'flight.ias > 60', 'no lasting level passes a third, and no two feelings add up to a roar'], 'a hum of the reheat': ['if (!strong && !weak)', 'if (this.reader.world.flight.reheat > .5) this.out.weak = .2; if (!this.out.weak && !strong && !weak)', 'level flight is silent, and so is an engine that only runs', ['const { strong, weak } = mix(', 'let { strong, weak } = mix('], ['const sharp', 'if (this.reader.world.flight.reheat > .5) weak = .2; const sharp']],
  'a level sent only when it changes': ['since < SEND.renew && ', '', 'a held gun has no hole in it, is not sent too often and is gone in a frame'], 'a level sent every frame': ['if (this.sounding && !sharp && since < SEND.renew', 'if (false && since < SEND.renew', 'a held gun has no hole in it, is not sent too often and is gone in a frame'], 'a stop that is never sent': ['if (!this.sounding) return;', 'return;', 'it stops for a pause, the tour, the switch, a lost controller and another hand, and says no more'], 'a pause that is not heard': ['this.say : null) || !go)', 'this.say : null))', 'it stops for a pause, the tour, the switch, a lost controller and another hand, and says no more'],
  'a new sortie taken for a landing': ['if (this.reader.look(go ? this.say : null) || !go)', 'this.reader.look(go ? this.say : null); if (!go)', 'it stops for a pause, the tour, the switch, a lost controller and another hand, and says no more'], 'a wreck that still rumbles': ["if (name === 'crash')", "if (name === '')", 5], 'a refusal left loose': ['answer?.then?.(this.heard, this.failed)', 'answer?.then?.(this.heard)', 'motors that refuse, throw, never answer or are not there do no harm'], 'a throw let through': ["catch { this.failed(); }", 'catch (e) { throw e; }', 'motors that refuse, throw, never answer or are not there do no harm'],
  'a late answer that hits the next': ['if (motors === this.motors) this.halt(); if (motors === this.last) this.setAble(false);', 'this.refused.add(this.motors); this.setAble(false);', 'motors that refuse, throw, never answer or are not there do no harm'], 'a first press that is missed': ['pad.buttons.map(() => 0)', 'pad.buttons.map((b) => b.value)', 'the controller in use is the one that moved last, until another hand'], 'a mouse that is not noticed': ["['mousemove', ", '[', 'the controller in use is the one that moved last, until another hand'],
};
for (const [name, [was, now, which, ...more]] of Object.entries(SPOILED)) {
  let text = source; for (const [a, b] of [[was, now], ...more]) { assert(text.includes(a), `nothing to spoil for ${name}: ${a}`); text = text.replace(a, b); }
  const m = await import(`data:text/javascript,${encodeURIComponent(text)}`); let caught = null; try { await checks[which](m); await turn(); if (loose.length) throw new Error(loose[0]); } catch (error) { caught = error; } loose.length = 0;
  assert(caught, `${name} is not noticed by "${which}"`);
}
pass('each of the spoiled copies is noticed', { copies: Object.keys(SPOILED).length });

// The whole sortie at sixty frames a second, on the desktop level, with every call kept.
{
  const snapshot = Function(`return (${/^(function snapshot\(r\) \{[\s\S]*?^\})/m.exec(readFileSync(new URL('./qa_sortie.mjs', import.meta.url), 'utf8').replace(/\r/g, ''))[1]})`)();
  const clock = { t: 0 }, calls = [], events = [], parts = [], pad = { index: 0, connected: true, vibrationActuator: motors(calls, clock) }; let r = null, frames = 0, still = 0, quiet = 0, guns = 0, shots = 0, wrecked = 0;
  const each = (world, hands) => {
    if (!r) { r = new real.Rumble(world, () => pad, () => clock.t); const say = r.say; r.say = (name, force) => { events.push({ t: clock.t, name, force }); say(name, force); }; }
    const { flight } = world; clock.t += 1000 / 60; frames++; r.gun = hands.gun && flight.rounds > 0 && !flight.crashed; if (!flight.crashed) wrecked = clock.t; r.update(true, clock.t - wrecked > 100); if (r.gun) shots++; if (r.gun && r.sounding) guns++;
    // Steady flight: no hard turn, no trigger, nothing just happened.
    if (!flight.onGround && !flight.crashed && flight.alpha - flight.alphaShift < .235 && !r.gun && !r.events.some((e) => e.name)) { quiet++; if (r.sounding) still++; }
  };
  const cockpit = await dryCockpit(snapshot, { each }), pilot = new Pilot(cockpit, { check: (name, ok) => assert(ok, name) }), part = (name) => parts.push({ t: clock.t, name });
  part('take-off'); await pilot.takeOff(); part('bomb'); await pilot.bomb('vehicle'); part('gun'); await pilot.gun('ship'); part('missile'); await pilot.missile('MIG'); part('landing'); await pilot.land(); const landed = clock.t; cockpit.again(); await pilot.look(); part('again, and a crash'); await pilot.takeOff(); await pilot.crash(); await cockpit.tick(); for (let i = 0; i < 60; i++) await cockpit.tick();
  const count = (name) => events.filter((e) => e.name === name).length, last = calls.at(-1), crash = events.find((e) => e.name === 'crash');
  assert.equal(calls.filter((c) => c.t > landed - 200 && c.t < parts.at(-1).t && !c.stop && c.strong > .4).length, 0, 'a new sortie begins in silence');
  assert(count('bomb') >= 1 && count('missile') >= 1 && count('lock') >= count('missile') && count('kill') >= 3 && count('touchdown') >= 1 && count('reheat') >= 1 && count('gear') >= 2 && count('crash') === 1, JSON.stringify(events.map((e) => e.name)));
  assert(shots > 0 && guns === shots, 'the gun is felt in every frame it fires'); assert.equal(still, 0, `steady flight is silent, ${still} frames of ${quiet}`); assert(quiet > frames / 4);
  assert(last.stop && last.t - crash.t <= 217, `after the crash nothing: ${last.t - crash.t}`); assert(calls.every((c) => c.stop || (c.strong <= 1 && c.weak <= 1 && c.length <= 5000)));
  let most = 0; for (let i = 0, k = 0; i < calls.length; i++) { while (calls[i].t - calls[k].t >= 1000) k++; most = Math.max(most, i - k + 1); } assert(most <= 24, `${most} calls in a second`);
  // The landing, from the first touch until it stands: the hand rests all the way along it.
  const touch = events.filter((e) => e.name === 'touchdown' && e.t < landed).at(-1), roll = Math.max(...stretches(calls, Math.round(touch.t) + 300, Math.floor(landed))); assert(roll < 1200, `the landing roll is felt for ${roll} ms without a rest`);
  let on = 0; for (let t = 0, i = 0, c = null; t < clock.t; t += 10) { while (i < calls.length && calls[i].t <= t) c = calls[i++]; if (c && !c.stop && t < c.t + c.length) on += 10; }
  const said = Object.fromEntries([...new Set(events.map((e) => e.name))].map((n) => [n, count(n)])); pass('a whole sortie', { seconds: Math.round(clock.t / 1000), felt: +(on / clock.t).toFixed(3), calls: calls.length, most, roll, ...said });
  const at = process.argv.indexOf('--out'); if (at > 0 && /test_rumble/.test(process.argv[1])) { const out = path.resolve(process.argv[at + 1]); mkdirSync(out, { recursive: true }); writeFileSync(path.join(out, 'sortie.json'), JSON.stringify({ end: clock.t, parts, events, calls })); }
}
process.off('unhandledRejection', hear);
