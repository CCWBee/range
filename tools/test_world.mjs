// The world's built geometry, in node: the terrain mesh drops the triangles the sea hides and keeps
// the shore's lighting, and the woodland is bucketed into cells that can be culled one by one.
// Run: node tools/test_world.mjs (chained from test_flight.mjs)
import assert from 'node:assert/strict';
import * as THREE from '../vendor/three.module.js';
import { JERSEY } from '../src/jersey.js';
import { terrainGeometry } from '../src/world.js';

const pass = (name, data = {}) => console.log('PASS', name, JSON.stringify(data));

// --- Terrain: the wet triangles are dropped and nothing else changes ------------------------
for (const tier of ['desktop', 'mobile']) {
  const { geometry, nx, nz, quads, triangles } = terrainGeometry(tier);
  const position = geometry.getAttribute('position'), normal = geometry.getAttribute('normal');
  const index = geometry.getIndex().array;
  const cut = +(JERSEY.seaLevel + 0.2).toFixed(2);
  assert.equal(index.length, triangles * 3, 'the reported count is the index');

  // Every triangle of the full grid, in the mesh's own winding, against the kept index.
  const kept = new Set();
  for (let t = 0; t < index.length; t += 3) kept.add(index[t] + ',' + index[t + 1] + ',' + index[t + 2]);
  const full = [];
  for (let j = 0; j < nz - 1; j++) for (let i = 0; i < nx - 1; i++) {
    const a = j * nx + i, b = a + 1, c = a + nx, d = c + 1;
    full.push([a, c, b], [b, c, d]);
  }
  assert.equal(full.length, quads * 2);
  const y = (v) => position.getY(v);
  let droppedAbove = 0, keptWet = 0;
  for (const tri of full) {
    const isKept = kept.has(tri.join(','));
    if (!isKept && !tri.every((v) => y(v) < cut)) droppedAbove++;   // dropped but a corner stands above the cut
    if (isKept && tri.every((v) => y(v) < cut - 0.01)) keptWet++;   // kept though wholly under it
  }
  assert.equal(droppedAbove, 0, 'no triangle with a corner above the cut is dropped');
  assert.equal(keptWet, 0, 'no triangle wholly under the cut is kept');
  assert(triangles < full.length * 0.3, `about three quarters of the grid is sea bed: kept ${triangles} of ${full.length}`);

  // The shore's lighting is the whole grid's: normals equal those of the unfiltered mesh.
  const reference = new THREE.BufferGeometry();
  reference.setAttribute('position', position);
  reference.setIndex(full.flat());
  reference.computeVertexNormals();
  const expected = reference.getAttribute('normal');
  let worst = 0;
  for (let v = 0; v < normal.count; v++) {
    worst = Math.max(worst, Math.abs(normal.getX(v) - expected.getX(v)), Math.abs(normal.getY(v) - expected.getY(v)), Math.abs(normal.getZ(v) - expected.getZ(v)));
  }
  assert(worst < 1e-6, `normals match the unfiltered mesh, worst ${worst}`);
  pass(`${tier} terrain keeps only triangles the sea does not hide`, { triangles, of: full.length, worstNormalDelta: worst });
}
