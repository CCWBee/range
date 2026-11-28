// The adaptive loop's decision for resolution and MSAA (audit R09). Run: node tools/test_quality.mjs
// nextPixelRatio's own ladder is covered in tools/test_touch.mjs; this is the joint decision. The
// light gate (audit R04) is here too: it is a render-cost change with the same A/B in a browser.
import assert from 'node:assert/strict';
import { nextQuality, nextPixelRatio, MIN_SAMPLES } from '../src/quality.js';
import { gateChunk, installLightGate } from '../src/lightgate.js';
import * as THREE from '../vendor/three.module.js';

const pass = (name, data) => console.log('PASS', name, JSON.stringify(data));
const window120 = (ms, tail = 0, tailMs = 0) => Array.from({ length: 120 }, (_, i) => (tail && i % tail === 0 ? tailMs : ms));

{
  const slow = window120(40);
  assert.deepEqual(nextQuality(slow, 1.5, 1.5, 0.6, 4), { ratio: 1.5, samples: 2 },
    'a slow window at 1.5 and 4 samples drops the samples and leaves the ratio');
  assert.deepEqual(nextQuality(slow, 1.5, 1.5, 0.6, 2), { ratio: 1.4, samples: 2 },
    'at the minimum samples the same window steps the ratio instead');
  assert.deepEqual(nextQuality(window120(8.3, 12, 25), 1.5, 1.5, 0.6, 4), { ratio: 1.5, samples: 2 },
    'a slow tail does the same');
  pass('a slow window gives up samples before ratio', {});
}

{
  // At the ratio floor nothing is left to step, but the window is still slow: the samples go.
  assert.deepEqual(nextQuality(window120(40), 0.6, 1.5, 0.6, 4), { ratio: 0.6, samples: 2 },
    'a slow window on the floor still drops the samples');
  assert.deepEqual(nextQuality(window120(40), 0.6, 1.5, 0.6, 2), { ratio: 0.6, samples: 2 },
    'and then holds');
  pass('samples drop on the ratio floor too', {});
}

{
  // A healthy window never touches the samples, and recovery is the ratio's alone.
  assert.deepEqual(nextQuality(window120(16.7), 1.5, 1.5, 0.6, 4), { ratio: 1.5, samples: 4 }, 'healthy at base holds');
  assert.deepEqual(nextQuality(window120(16.7), 1.2, 1.5, 0.6, 2), { ratio: 1.3, samples: 2 }, 'healthy below base steps the ratio up');
  assert.deepEqual(nextQuality(Array(59).fill(40), 1.5, 1.5, 0.6, 4), { ratio: 1.5, samples: 4 }, 'fewer than 60 samples decide nothing');
  pass('a healthy window leaves the samples alone', {});
}

{
  // Nothing ever returns zero samples, and the ratio decision is unchanged where samples are not
  // involved: over a spread of windows, ratios and sample counts.
  let calls = 0;
  for (const times of [window120(8.3), window120(16.7), window120(40), window120(16.7, 10, 33.4), window120(8.3, 12, 25), Array(10).fill(50)]) {
    for (const ratio of [0.6, 0.7, 1, 1.4, 1.5, 2]) {
      for (const samples of [4, 3, 2]) {
        const q = nextQuality(times, ratio, Math.max(ratio, 1.5), 0.6, samples);
        calls++;
        assert(q.samples >= MIN_SAMPLES, `samples ${q.samples} under the minimum for ${samples} at ${ratio}`);
        assert(q.samples <= samples, 'samples never go up');
        if (q.samples === samples) assert.equal(q.ratio, nextPixelRatio(times, ratio, Math.max(ratio, 1.5), 0.6), 'the ratio rule is the old one when samples hold');
        else assert.equal(q.ratio, ratio, 'the ratio is untouched on a sample drop');
      }
    }
  }
  assert.equal(MIN_SAMPLES, 2, 'the floor is two, because zero breaks the contact shadow');
  pass('never zero samples, never up, the old ratio rule otherwise', { calls });
}

{
  // The light gate patches the real r160 chunk: two of its three RE_Direct calls (the point and the
  // spot loop) gain the visibility test, the directional one does not, and any other count throws.
  const original = THREE.ShaderChunk.lights_fragment_begin;
  const gated = gateChunk(original);
  const count = (text, needle) => text.split(needle).length - 1;
  const CALL = 'RE_Direct( directLight, geometryPosition,';
  assert.equal(count(original, CALL), 3, 'r160 has three RE_Direct calls in the chunk');
  assert.equal(count(gated, CALL), 3, 'the gate adds no call and removes none');
  assert.equal(count(gated, 'if ( directLight.visible ) ' + CALL), 2, 'the point and spot calls are gated');
  assert(gated.lastIndexOf(CALL) > gated.lastIndexOf('if ( directLight.visible ) ' + CALL) + 20, 'the last call, the directional light, is not');
  assert(gated.indexOf('if ( directLight.visible ) ' + CALL) < gated.indexOf('NUM_SPOT_LIGHTS'), 'the first gate sits in the point loop, before the spot block');
  assert.throws(() => gateChunk('RE_Direct( nothing like it );'), /expected 3 RE_Direct calls/, 'a chunk that moved fails loudly');
  assert.throws(() => gateChunk(original + original), /found 6/, 'and so does one with extra calls');
  // installLightGate writes the chunk once and then leaves it.
  const chunks = { lights_fragment_begin: original };
  assert.equal(installLightGate(chunks), true, 'the first install patches');
  assert.equal(chunks.lights_fragment_begin, gated);
  assert.equal(installLightGate(chunks), false, 'the second finds the patch and does nothing');
  assert.equal(chunks.lights_fragment_begin, gated, 'the text is unchanged by a second install');
  pass('the light gate patches exactly the point and spot loops', { chunkBytes: original.length, added: gated.length - original.length });
}
