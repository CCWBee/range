// The sound of a launch: its noise is made once, while the sound is opened, and a launch only plays it. What is heard is the same
// burst through the same falling filter and fade as before. A folder with an earlier version must fail.
//   node tools/test_audio.mjs [folder]        (chained from test_flight.mjs)
import assert from 'node:assert/strict';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const root = path.resolve(process.argv[1]?.endsWith('test_audio.mjs') && process.argv[2] ? process.argv[2] : path.join(import.meta.dirname, '..'));
const pass = (name, data = {}) => console.log('PASS', name, JSON.stringify(data));
const RATE = 48000, LENGTH = Math.ceil(RATE * .85);

// A stand-in context that keeps what it is asked to make and what each thing is told.
const made = { buffers: [], sources: [], filters: [], gains: [] };
const param = () => { const p = { value: 1, told: [] }; for (const how of ['setValueAtTime', 'exponentialRampToValueAtTime', 'setTargetAtTime']) p[how] = (...v) => p.told.push([how, ...v]); return p; };
const node = (extra = {}) => ({ started: [], to: null, connect(to) { this.to = to; return to; }, disconnect() { this.gone = true; }, start(at) { this.started.push(at); }, stop() {}, setPosition() {}, setOrientation() {}, gain: param(), frequency: param(), Q: {}, playbackRate: param(), ...extra });
const list = (kind, extra) => { const n = node(extra); made[kind].push(n); return n; };
const kept = globalThis.window, random = Math.random;
globalThis.window = { AudioContext: class {
  constructor() { Object.assign(this, { sampleRate: RATE, currentTime: 0, destination: node(), listener: node() }); }
  resume() {}
  createBuffer(channels, length, sampleRate) { const data = new Float32Array(length), b = { channels, length, sampleRate, getChannelData: () => data }; made.buffers.push(b); return b; }
  createBufferSource() { return list('sources'); } createBiquadFilter() { return list('filters'); } createGain() { return list('gains'); }
  createOscillator() { return node(); } createPanner() { return node(); }
} };

try {
  const { Audio } = await import(pathToFileURL(path.join(root, 'src', 'audio.js')).href);
  let draws = 0;
  Math.random = () => { draws++; return .75; };
  const audio = new Audio();
  audio.open();
  const launches = made.buffers.filter((b) => b.length === LENGTH);
  assert.equal(launches.length, 1, `opening the sound makes the noise of a launch, once: ${made.buffers.length} buffers`);
  const data = launches[0].getChannelData(0), expected = (i) => .5 * Math.exp(-(i / RATE) * 4) + Math.sin(2 * Math.PI * 95 * (i / RATE)) * Math.exp(-(i / RATE) * 20) * .45;
  for (const i of [0, 1, 100, 1000, 5000, 20000, LENGTH - 1]) assert(Math.abs(data[i] - expected(i)) < 1e-6, `sample ${i} is ${data[i]} and not ${expected(i)}`);
  assert(made.sources.every((s) => !s.started.length), 'and nothing is played by it');
  pass('the noise of a launch is made while the sound is opened', { samples: LENGTH });

  audio.start();
  const before = { buffers: made.buffers.length, draws };
  const heard = [];
  for (const now of [1, 1.3, 7]) {
    audio.context.currentTime = now;
    audio.missileLaunch();
    const source = made.sources.at(-1), filter = made.filters.at(-1), gain = made.gains.at(-1);
    assert.equal(source.buffer, launches[0], 'every launch plays that noise');
    assert.deepEqual(source.started, [now]);
    assert(source.to === filter && filter.to === gain && gain.to === audio.master && filter.type === 'lowpass', 'through a low filter and a level of its own');
    assert.deepEqual(filter.frequency.told, [['setValueAtTime', 2800, now], ['exponentialRampToValueAtTime', 450, now + .85]]);
    assert.deepEqual(gain.gain.told, [['setValueAtTime', .6, now], ['exponentialRampToValueAtTime', .001, now + .85]]);
    source.onended();
    assert(source.gone && filter.gone && gain.gone, 'and is put away when it has played');
    heard.push(now);
  }
  assert.deepEqual({ buffers: made.buffers.length, draws }, before, 'no launch works out any noise');
  pass('a launch only plays the noise that was made', { launches: heard.length });

  // A page that reaches its first gesture without having opened the sound still has it at the first launch.
  const late = new Audio(), count = made.buffers.length;
  late.start(); late.missileLaunch();
  assert.equal(made.buffers.slice(count).filter((b) => b.length === LENGTH).length, 1);
  assert.equal(made.sources.at(-1).buffer.length, LENGTH);
  pass('the sound started at the gesture alone has the noise too');
} finally { Math.random = random; globalThis.window = kept; }
