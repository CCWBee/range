// The gun's rate of fire must not depend on the frame rate (audit R42). Run: node tools/test_gun.mjs
// The test drives src/gun.js's advanceGun the way frame() does, one call per frame with the trigger
// held, and counts the shots over two seconds at the frame rates a desktop or an adaptive phone hits.
import assert from 'node:assert/strict';
import { advanceGun } from '../src/gun.js';
import { SPECS } from '../src/airframes.js';

// Each airframe's shot interval is in the airframe table.
const GUN_PERIOD = { typhoon: SPECS.typhoon.gun.period, wyvern: SPECS.wyvern.gun.period };

const pass = (name, data) => console.log('PASS', name, JSON.stringify(data));

// Two seconds of a held trigger at `fps`, as whole frames of exactly 1 / fps.
function shotsOver(seconds, fps, period, firing = () => true) {
  let timer = 0, shots = 0;
  const frames = Math.round(seconds * fps);
  for (let i = 0; i < frames; i++) {
    const step = advanceGun(timer, 1 / fps, firing(i), period);
    timer = step.timer; shots += step.shots;
  }
  return shots;
}

{
  const rates = [24, 40, 50, 60, 144];
  const typhoon = rates.map((fps) => shotsOver(2, fps, GUN_PERIOD.typhoon));
  // The nominal 2 / 0.065 is 30.8: a held trigger fires at once, so 30 or 31 whatever the rate.
  for (const [i, n] of typhoon.entries()) assert(n === 30 || n === 31, `Typhoon at ${rates[i]} fps fired ${n} in 2 s`);
  pass('Typhoon rounds over 2 s at five frame rates', Object.fromEntries(rates.map((fps, i) => [fps, typhoon[i]])));

  const wyvern = [24, 30, 60].map((fps) => shotsOver(2, fps, GUN_PERIOD.wyvern));
  for (const [i, n] of wyvern.entries()) assert(n === 25 || n === 26, `Wyvern at ${[24, 30, 60][i]} fps fired ${n} bursts in 2 s`);
  pass('Wyvern bursts over 2 s at 24, 30 and 60 fps', wyvern);
}

{
  // A frame longer than the period fires more than once, and the sum still comes out.
  const step = advanceGun(0, 0.2, true, GUN_PERIOD.typhoon);
  assert.equal(step.shots, 4, 'a 0.2 s frame at a 0.065 s period fires four times');
  assert(step.timer > 0 && step.timer <= GUN_PERIOD.typhoon, `the timer lands inside the next period: ${step.timer}`);
  // The cap stops a corrupt dt from emptying the magazine in one frame.
  assert.equal(advanceGun(0, 100, true, GUN_PERIOD.typhoon).shots, 4, 'the guard caps shots per frame');
  assert(advanceGun(0, 100, true, GUN_PERIOD.typhoon).timer >= 0, 'and leaves a valid timer');
  pass('a long frame fires several times, a corrupt one is capped', {});
}

{
  // Idle time is not banked: a second with the trigger up, then a press, fires one shot on that
  // frame and the next shot a period later, not a burst.
  let timer = 0, shots = 0;
  for (let i = 0; i < 60; i++) { const s = advanceGun(timer, 1 / 60, false, GUN_PERIOD.typhoon); timer = s.timer; shots += s.shots; }
  assert.equal(shots, 0, 'no shots with the trigger up');
  assert.equal(timer, 0, 'the timer rests at zero, ready');
  const press = advanceGun(timer, 1 / 60, true, GUN_PERIOD.typhoon);
  assert.equal(press.shots, 1, 'the first frame of a press fires once');
  assert(press.timer > GUN_PERIOD.typhoon - 1 / 60 - 1e-9 && press.timer <= GUN_PERIOD.typhoon, 'and waits out the rest of the period');
  // Letting go mid-period then pressing again must not fire before the period is up.
  let t = press.timer;
  const release = advanceGun(t, 1 / 60, false, GUN_PERIOD.typhoon);
  const again = advanceGun(release.timer, 1 / 60, true, GUN_PERIOD.typhoon);
  assert.equal(again.shots, 0, 'a quick release and press does not beat the period');
  pass('idle time is not banked and a quick re-press waits its period', {});
}

{
  // The rule before the fix, kept as a reference so the audit's numbers can be reproduced: the timer
  // went back to the full period after each shot, so the leftover of a frame was thrown away and the
  // rate followed the frame rate (24, 27, 25, 30 and 29 rounds over 2 s at 24, 40, 50, 60 and 144).
  const oldRule = (seconds, fps, period) => {
    let timer = 0, shots = 0;
    for (let i = 0, n = Math.round(seconds * fps); i < n; i++) {
      timer -= 1 / fps;
      if (timer <= 0) { shots++; timer = period; }
    }
    return shots;
  };
  const rates = [24, 40, 50, 60, 144];
  const before = rates.map((fps) => oldRule(2, fps, GUN_PERIOD.typhoon));
  const after = rates.map((fps) => shotsOver(2, fps, GUN_PERIOD.typhoon));
  assert.deepEqual(before, [24, 27, 25, 30, 29], 'the old rule reproduces the audit numbers');
  assert(Math.max(...before) - Math.min(...before) >= 5, 'and it spread by five rounds or more across frame rates');
  assert(Math.max(...after) - Math.min(...after) <= 1, 'the carried-over timer holds the spread to one round');
  pass('the old rule spread by frame rate, the new one does not', { before, after });
}
{
  // The sound: each airframe's loop repeats at its own rate of fire, played at its own pitch.
  const node = () => ({ connect(to) { return to; }, disconnect() {}, start() {}, stop() {}, setPosition() {}, setOrientation() {},
    ...Object.fromEntries(['gain', 'frequency', 'playbackRate', 'Q'].map((k) => [k, { value: 1, setTargetAtTime() {}, setValueAtTime() {} }])) });
  globalThis.window = { AudioContext: class {
    constructor() { Object.assign(this, { sampleRate: 48000, currentTime: 0, destination: node(), listener: node() }); }
    resume() {}
    createBuffer(channels, length, sampleRate) { const data = new Float32Array(length); return { length, sampleRate, duration: length / sampleRate, getChannelData: () => data }; }
    createGain() { return node(); } createOscillator() { return node(); } createBiquadFilter() { return node(); }
    createBufferSource() { return node(); } createPanner() { return node(); }
  } };
  const { Audio } = await import('../src/audio.js'), { SPECS } = await import('../src/airframes.js');
  // The context is made while the page loads, since that holds the page; a gesture then only resumes it, however often it is asked.
  let made = 0, woken = 0; const Real = globalThis.window.AudioContext; globalThis.window.AudioContext = class extends Real { constructor() { super(); made++; } resume() { woken++; } };
  const audio = new Audio(); audio.open(); audio.open(); assert.deepEqual([made, woken, audio.context], [1, 0, null], 'loading makes the context and leaves it silent');
  audio.start(); audio.start(); assert.deepEqual([made, woken], [1, 2], 'the gesture makes no other and wakes it');
  console.log('PASS', 'the sound is opened while loading and only woken at ENTER', JSON.stringify({ made, woken }));
  const heard = {};
  for (const name of ['typhoon', 'wyvern', 'typhoon']) {
    audio.setGun(true, { spec: SPECS[name] });
    const { buffer, playbackRate } = audio.cannon;
    assert.equal(playbackRate.value, 1, `${name}: the reports keep their pitch`);
    assert(Math.abs(buffer.duration / 16 - SPECS[name].gun.period) < 1e-4, `${name}: and come at the gun's rate`);
    heard[name] = +(buffer.duration / 16).toFixed(4);
    audio.setGun(false);
  }
  console.log('PASS', 'the gun is heard at its own rate and at one pitch', JSON.stringify(heard));
}
{
  // The sound's own thread is told only what changed. Every value is followed as the browser would play it, against one told at every frame.
  let now = 0; const order = [], follow = () => { const p = { from: 0, to: 0, at: 0, time: 1, sent: 0 }; p.setTargetAtTime = (to, at, time) => { p.from = p.heard(at); Object.assign(p, { to, at, time }); p.sent++; }; p.heard = (t) => p.to + (p.from - p.to) * Math.exp(-(t - p.at) / p.time); p.setValueAtTime = () => {}; return p; };
  const node = (name) => ({ connect(to) { return to; }, disconnect() {}, start() { order.push('start'); }, stop() {}, setPosition() { order.push(name); }, setOrientation() {}, gain: follow(), frequency: follow(), Q: {} });
  globalThis.window = { AudioContext: class { constructor() { Object.assign(this, { sampleRate: 8000, destination: node(), listener: node('listener') }); } get currentTime() { return now; } resume() {}
    createBuffer(c, length) { const d = new Float32Array(length); return { getChannelData: () => d }; } createGain() { return node(); } createOscillator() { return node(); } createBiquadFilter() { return node(); } createBufferSource() { return node(); } createPanner() { return node('gun'); } } };
  const THREE = await import('../vendor/three.module.js'), { Audio } = await import('../src/audio.js'), { SPECS } = await import('../src/airframes.js'), audio = new Audio(); audio.start(); order.length = 0;
  const plain = [follow(), follow(), follow()], flight = { spool: 0, crashed: false, velocity: new THREE.Vector3(), position: new THREE.Vector3(), basis: () => ({ forward: new THREE.Vector3(0, 0, -1) }), spec: SPECS.typhoon }, camera = new THREE.PerspectiveCamera(); let worst = 0;
  for (let i = 0; i < 60 * 40; i++) {
    now = i / 60; flight.spool = Math.min(1, now / 6); flight.velocity.z = -Math.min(220, now * 14); if (i === 2300) flight.crashed = true; const v = flight.velocity.length(), off = flight.crashed;
    audio.update(flight, false); plain[0].setTargetAtTime(28 + flight.spool * 68 + v * .06, now, .2); plain[1].setTargetAtTime(off ? 0 : .012 + flight.spool * .045, now, .15); plain[2].setTargetAtTime(off ? 0 : .04 + flight.spool * .18 + v * .0003, now, .2);
    [audio.engine.frequency, audio.engineGain.gain, audio.noiseGain.gain].forEach((p, k) => { if (i > 90) worst = Math.max(worst, Math.abs(p.heard(now) - plain[k].heard(now)) / [100, .057, .286][k]); });
    audio.setGun(false, flight, camera); if (i === 1800) audio.sentBefore = audio.engine.frequency.sent; if (i === 2200) assert.equal(audio.engine.frequency.sent, audio.sentBefore, 'steady flight sends nothing');
  }
  assert(worst < .002, `the engine is ${worst} off`); assert.deepEqual(order, [], 'a silent gun is not placed');
  audio.setGun(true, flight, camera); assert.deepEqual(order.slice(0, 3), ['gun', 'listener', 'start'], 'the gun is placed before it is heard'); order.length = 0; now += .05; audio.setGun(false, flight, camera); assert.equal(order.length, 2, 'and until it has died away'); now += .2; audio.setGun(false, flight, camera); assert.equal(order.length, 2);
  // An aircraft that has not moved yet is heard faintly, whatever was heard before it.
  const gains = () => [audio.engineGain.gain, audio.noiseGain.gain].map((p) => +p.heard(now + 3).toFixed(4));
  audio.glide(100); assert(gains()[0] === 0 && gains()[1] > .05, 'the air alone'); audio.update(flight, true); assert.deepEqual(gains(), [0, 0], 'and silence'); audio.stand(); assert.deepEqual(gains(), [.005, .03], 'an aircraft that stands is heard');
  console.log('PASS', 'the sound is told only what changed', JSON.stringify({ worst: +worst.toFixed(5), sent: audio.engine.frequency.sent, frames: 2400 }));
}
