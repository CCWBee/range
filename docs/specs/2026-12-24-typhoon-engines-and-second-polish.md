# The new Typhoon, its engines, and the second round on the scene

## Why

The joined scene (`b8ece5d`) was checked on 24 December 2026 and is ready for the aircraft. The aircraft in it is a stand-in, and so are its engines. The scene still falls short of the concept frames in places listed below. Two lines of work run side by side and are then merged.

Sources: the checker's findings and both fixers' open lists are in `out/rebuild/whole-check-findings.json` of the main checkout. The sheet beside the concepts is `out/rebuild/whole-against-concept-2026-12-24.jpg` there.

## The owner's notes on the joined pictures, 24 December (these come before the lists below)

- "Runways fine for now": the runway is accepted. No further work on its water or concrete in this round beyond what is already committed; a fault that the new aircraft causes there is still fixed.
- Clouds "do need love they're lumpy not fluffy clouds whispy": clouds are now the first job of the scene line, before fields and sky. See "Clouds" below.
- Reheat "doesn't get those diamonds and it's kinda opaque when it should be clearer": see "Seen in the joined scene" in the engine spec.
- It is "meant to be an optimised game that can run fine on desktop or mobile", with the mobile version at about 30 frames a second on an iPhone 15 Pro Max. So every new effect in this round has a phone version when it is built, and its cost is reported at both levels.

### Clouds

Now: closed, rounded masses with a hard skin, like rock. Wanted: fluffy bodies whose edges come apart into thin wisps.

- Density falls off gradually from the core to nothing. No surface: at any outline the sky behind shows through a band of thin cloud before the body closes.
- Edges are eaten away by finer noise the nearer they are to the outside, and that noise is pulled into strands by a swirling offset, so the fringe is torn and drawn out and not a row of round bumps. Bases are flatter and ragged, tops billow softly.
- Loose scraps and thin veils stand between and below the main masses. Sizes vary; no two neighbours alike.
- Light passes through the thin parts: bright, warm fringes towards the sunset, soft grey inside, no dark outline.
- Flying in, the picture whitens gradually, with streaming wisps, and never crosses a wall.
- Judge at three distances and in consecutive frames against the concept frames. Wispiness must not turn to grain, shimmer or banding.
- Cost: no more on the GTX 1660 than the clouds cost now at the normal level. Prefer detail held in the noise volume to more steps. The phone level keeps the same soft outline with fewer steps.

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
