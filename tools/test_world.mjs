// The world's built geometry, in node: the terrain mesh drops the triangles the sea hides and keeps
// the shore's lighting, and the woodland is bucketed into cells that can be culled one by one.
// Run: node tools/test_world.mjs (chained from test_flight.mjs)
import assert from 'node:assert/strict';
import * as THREE from '../vendor/three.module.js';
import { JERSEY } from '../src/jersey.js';
import { terrainGeometry, woodlandPositions, bucketByCell, placements, World } from '../src/world.js';
import { RANGE_PADS } from '../src/effects.js';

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

// --- Woodland and clutter: instanced in cells, each with a bounding sphere of its own ----------
{
  // A library with one tree part and nothing else, so World builds the woodland and the clutter in
  // node and the meshes it adds to the scene can be inspected.
  const tree = { geometry: new THREE.BoxGeometry(1, 8, 1), material: new THREE.MeshBasicMaterial() };
  const library = { geometries: {}, texture: () => null, has: (name) => name === 'jersey_tree', parts: () => [tree] };
  for (const tier of ['desktop', 'mobile']) {
    const world = new World(null, library, { tier });
    world.buildWoodland();
    const trees = world.scene.children.filter((o) => o.isInstancedMesh);
    const expected = woodlandPositions(tier).length;
    assert.equal(trees.reduce((n, m) => n + m.count, 0), expected, 'every tree is in exactly one cell');
    assert.equal(expected, tier === 'mobile' ? 1200 : 3600, 'the tree count is the budget, as it was');
    assert(trees.length >= 10 && trees.length <= 50, `${trees.length} tree meshes: cells, not one island-wide mesh`);
    const widest = Math.max(...trees.map((m) => m.boundingSphere.radius));
    assert(widest < 1300, `a tree cell's bounding sphere spans its cell, not the island: radius ${widest.toFixed(0)}`);
    // The near shadow frustum is a 70 m box on the aircraft: it should meet the cells under it, not all of them.
    const near = new THREE.Sphere(new THREE.Vector3(11, 1.6, -500), 100);
    const meetNear = trees.filter((m) => m.boundingSphere.intersectsSphere(near)).length;
    assert(meetNear <= 2, `${meetNear} tree meshes meet the aircraft's shadow frustum on the runway`);
    // Open sea east of the island holds no trees, so no tree mesh may claim it.
    const sea = new THREE.Sphere(new THREE.Vector3(6000, -80, -3000), 200);
    assert.equal(trees.filter((m) => m.boundingSphere.intersectsSphere(sea)).length, 0, 'no tree mesh reaches the open sea');
    // Grass and gorse only receive shadows: cells for the main pass, never casters.
    const before = world.scene.children.length;
    world.windTime = { value: 0 };
    world.buildClutter();
    const clutter = world.scene.children.slice(before).filter((o) => o.isInstancedMesh);
    assert.equal(clutter.reduce((n, m) => n + m.count, 0), tier === 'mobile' ? 8250 : 16500, 'every tuft and bush is in a cell');
    assert(clutter.length >= 8 && clutter.length <= 40, `${clutter.length} clutter meshes`);
    assert(clutter.every((m) => !m.castShadow && m.boundingSphere.radius < 3200), 'clutter casts no shadow and each cell is bounded');
    pass(`${tier} woodland is built in cells`, { trees: expected, meshes: trees.length, clutterMeshes: clutter.length, widestRadius: Math.round(widest), meetingRunway: meetNear });
  }
  // Cells hold their members in order, and a cell key is the square the point stands in.
  const cells = bucketByCell([{ x: 10, z: 10 }, { x: 1990, z: 5 }, { x: 2010, z: 5 }, { x: -1, z: 5 }], 2000);
  assert.deepEqual([...cells.values()].map((c) => c.length), [2, 1, 1]);
  pass('bucketByCell groups by square', { cells: cells.size });
}
{
  // The old wrecks: one for each pad, out of the close view of its vehicle and not inside a container.
  const places = (name) => placements().find((p) => p.asset === name).places;
  const hulks = places('target_hulk'), others = [...places('container'), ...places('hesco')];
  assert.equal(hulks.length, RANGE_PADS.length);
  const from = (list, x, z) => Math.min(...list.map((p) => Math.hypot(p[0] - x, p[1] - z)));
  const vehicle = Math.min(...hulks.map(([x, z]) => from(RANGE_PADS, x, z))), clear = Math.min(...hulks.map(([x, z]) => from(others, x, z)));
  assert(vehicle > 30, `a wreck stands ${vehicle.toFixed(1)} m from a vehicle`);
  assert(clear > 6, `a wreck stands ${clear.toFixed(1)} m from a container or a wall`);
  pass('the old wrecks stand clear of the range vehicles', { vehicle: +vehicle.toFixed(1), clear: +clear.toFixed(1) });
}
