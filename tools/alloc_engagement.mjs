// Heap allocated by Engagement.update over 7,200 steps (60 s at 120 Hz) with the traffic flying and
// the seeker on, and the sequence of seeker targets and locks it produced. A change that is only a
// saving must leave the sequence identical and the bytes lower.
//   node --expose-gc --min-semi-space-size=128 --max-semi-space-size=128 tools/alloc_engagement.mjs
// The wide semi-space stops the scavenger running inside the window, so heapUsed rises by exactly
// what was allocated; the script reports how many collections it saw so a run that was disturbed
// says so. The aircraft is moved by hand on a loop through the traffic rather than stepped, so the
// physics allocates nothing the engagement is blamed for.
import { createHash } from 'node:crypto';
import { PerformanceObserver } from 'node:perf_hooks';
import * as THREE from '../vendor/three.module.js';
import { Flight } from '../physics.js';
import { Engagement } from '../src/engagement.js';
import { Effects } from '../src/effects.js';

if (typeof gc !== 'function') { console.error('run with node --expose-gc'); process.exit(2); }
const V3 = (...v) => new THREE.Vector3(...v), dt = 1 / 120, STEPS = 7200;
const scene = new THREE.Scene(), library = { has: () => true, asset: () => new THREE.Group() };
const effects = new Effects(library, scene, new THREE.PlaneGeometry(1, 1), null);
const aircraft = { releaseMissile: () => V3(), resetMissiles() {}, resetRockets() {} };
const engagement = new Engagement(library, scene, effects, aircraft, null);
const f = new Flight();
f.onGround = false; f.grounded = false; f.gear = false; f.gearPosition = 0; f.airborneTime = 30;
engagement.toggleSeeker();

// One lap of a 3 km circle round the middle of the traffic in 60 s, nose along the path.
const centre = V3(-700, 1050, -4400), radius = 3000, forward = V3(), up = V3(0, 1, 0), from = V3(0, 0, -1);
function place(step) {
  const a = (step / STEPS) * Math.PI * 2;
  f.position.set(centre.x + Math.cos(a) * radius, centre.y, centre.z + Math.sin(a) * radius);
  forward.set(-Math.sin(a), 0, Math.cos(a));
  f.velocity.copy(forward).multiplyScalar(200);
  f.attitude.setFromUnitVectors(from, forward);
}

let collections = 0;
const observer = new PerformanceObserver((list) => { collections += list.getEntries().length; });
observer.observe({ entryTypes: ['gc'] });

const hash = createHash('sha256');
let changes = 0, lockedSteps = 0, previous = '';
place(0); engagement.update(dt, f, null); // first step outside the window: lazy pools, first-use shapes
gc(); await new Promise((r) => setTimeout(r, 50)); collections = 0;
const before = process.memoryUsage().heapUsed;
for (let i = 0; i < STEPS; i++) {
  place(i);
  engagement.update(dt, f, null);
  const s = engagement.seeker, state = `${s.target ? s.target.name : '-'}${s.locked ? '!' : ''}`;
  if (state !== previous) { hash.update(`${i}:${state};`); previous = state; changes++; }
  if (s.locked) lockedSteps++;
}
const bytes = process.memoryUsage().heapUsed - before;
await new Promise((r) => setTimeout(r, 50));
console.log(JSON.stringify({
  steps: STEPS, heapBytes: bytes, perSecond: Math.round(bytes / (STEPS * dt)),
  collectionsInWindow: collections, seekerChanges: changes, lockedSteps, sequence: hash.digest('hex').slice(0, 16),
}));
