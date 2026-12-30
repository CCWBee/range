# The tunnel under Fort Regent

The owner, 30 December 2026: "The tunnel between fort regent isn't there so traffic amusingly mounts the hill".

- The map has it. `rebuild/shared/town/extract.json.gz` tags four driven roads `tunnel=yes`: **Route du Fort 112342623** from (3174, -6214) to (3289, -6393), the one under the fort; two short pieces of Route de la Liberation (479323254, 479323257) and the Esplanade Underpass (1290076849).
- `tools/picture_town.py` ("the road each car follows, lifted to the drawn ground") lays every point of a car's round on the ground, so cars, their lamps and the light they throw go over the hill. `loadTraffic` in `rebuild/picture/town.js` and `buildCars` in `rebuild/picture/lights.js` read it.
- The painted road and its street lamps have to be looked at too: nothing may cross the hill that does not in life, and the approach roads must meet the mouths.

What it must do:
1. Cars drive in at one mouth and out of the other, at the right heights, and are not seen, nor their lamps, nor their light on the ground, in between. The same for the other three tunnels if they are visible faults. No car floats, sinks or jumps at a mouth.
2. **A mouth at each end that can be seen for what it is**: a retaining wall, a dark opening of the right width and height, lit from inside as it is at dusk, and the cutting it stands in, so that the drawn ground does not close over the opening. Find what the real portals look like from the map, public photographs and written descriptions looked at for shape only (nothing downloaded into the project; sources noted in `rebuild/shared/town/SOURCES.md` or the landmarks' notes as the project already does), and say what is an estimate. The style and method are the landmarks' (`tools/landmarks/README.md`); it must stand up to the island tour's pass over Fort Regent and to a low flight.
3. Physics: an aircraft still meets the hill as it is. Flying through is not asked for.
4. Rebake only what must change and show what else moved: the new files against the old, byte for byte outside the tunnel. If a bake input is not in this worktree, look in `.worktrees/notes/out/bake`, `picture/out/bake`, `fourth-ground/out/bake` (copy, never change them); if it cannot be repeated exactly, patch the packed rows with a small script of their own instead, kept in `tools/`.

Checks: a node test, chained, that follows every car on every round through the four tunnels and fails on 19dba05 (a car above the ground of the hill between the mouths); `tools/test_shared_town.mjs` and `tools/test_landmarks.mjs`; pictures before and after from the west, the east, above and the tour's own eye (`tools/qa_tour.mjs --parts stills`), on both levels; the cost in bytes and draw calls.
