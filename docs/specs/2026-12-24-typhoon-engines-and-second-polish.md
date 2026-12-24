# The new Typhoon, its engines, and the second round on the scene

## Why

The joined scene (`b8ece5d`) was checked on 24 December 2026 and is ready for the aircraft. The aircraft in it is a stand-in, and so are its engines. The scene still falls short of the concept frames in places listed below. Two lines of work run side by side and are then merged.

Sources: the checker's findings and both fixers' open lists are in `out/rebuild/whole-check-findings.json` of the main checkout. The sheet beside the concepts is `out/rebuild/whole-against-concept-2026-12-24.jpg` there.

## Line one, branch `rebuild/typhoon-in`

1. **The aircraft.** Bring in `feat/typhoon` as a squash, never with its history. Follow "wiring it in" in `docs/notes/typhoon-sources.md`. National markings go on: the owner decided that. The credit for the lettering font goes in with it. Three levels of detail, the wet surface set in the rain, gear that folds, moving surfaces, and the stand-in taken out. The landing view shows the wheels down, as the concept does.
2. **Nose wheel.** The contact moves from z -4.35 to -3.24, where the wheel is drawn. Rerun every ground-handling test; the aircraft must sit level, rotate and roll out as before.
3. **Metal and paint at dusk.** Judge the aircraft in the scene's own light beside the concept: a pale grey, worn, wet aircraft whose panel lines are quiet and whose roundels are muted.
4. **Engines.** `2026-12-23-engine-pass.md`, all of it, except the Wyvern, which is not in this scene yet. The pale centre line between the two reflections belongs here: near the pipes the glow crosses the paint.

## Line two, branch `rebuild/whole`

1. **Runway water.** Brightness is right and must stay. The shape is wrong: broad flat white sheets with blobby edges, wriggling far away. The concept has fine, straight, broken silver streaks 0.3 to 1 m wide with dark concrete between them, cut by the slab joints.
2. **Long frames at take-off.** Find the cause by measurement before changing anything (17.2 ms at the 95th percentile, median 14.4).
3. **Concrete tones** at landing (too dark on the left) and take-off (too light on the right).
4. **Inland fields**: out of mustard towards grey olive, no near-black patches, outlines softened with distance. Leave the moor by the bay alone.
5. **Sky above eight degrees**: rounder, fewer breaks, less blue, closer to the ramp and cloud concepts. The landing quarter does not move. Bake the light again.
6. **Clouds**: soft torn edges like the concept's, not solid lumps; no orange patch at the left mass; masses must not form out of clear air in a few seconds of flight.
7. **Sea under the gold band**: the warm light comes back, and the pale column goes.
8. **Near rock, pools and road edges** if time allows, in that order.

## Proof

- One browser job on the GTX 1660 with every view, flown legs and timings, before and after together.
- A sheet: concept, `b8ece5d`, now.
- The flight chain, the finish tests and the picture check pass on the merged commit.
- A short run of consecutive frames for the climb into cloud and for reheat lighting and going out.
