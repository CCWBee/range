# Models survey, 21 and 22 December 2026

Every family in the packed library against the spec's list (`docs/specs/2026-12-21-models.md`: proportion,
missing parts, scale, faceting, holes, flipped faces, floating or buried bases, texture density), worst
first as it was on `master`. Sources: the ten sheets from `tools/model_sheet.py` (back faces painted
magenta, no textures) and, for paint and glass, the built pages captured by `tools/qa_models.mjs`.

## Families, worst first

| | family | what was wrong on `master` | now |
| --- | --- | --- | --- |
| 1 | forts | Noirmont absent. Fort Henry a crenellated slab with no keep. 262 mapped bunkers, gun pits and towers drawn as houses, some with pitched roofs and chimneys | all built; the small pits and slabs are plain |
| 2 | sea walls | St Ouen's wall buried by the drawn ground at 9 of 73 stations and standing free elsewhere, one material throughout, open joints between lengths | on the ground, granite and concrete lengths; left out over 440 m at the south end |
| 3 | landmarks | Fort Regent's roof faced down, so it was missing from the air. Elizabeth Castle a small invented enclosure on a site 347 m long, St Aubin's Fort a square keep in a square wall. Holes behind Mont Orgueil's curtain | repaired or rebuilt; Corbière was sound |
| 4 | traffic | MiG-15 with a straight trailing edge, slab wings and fences seen from behind; Tu-95 without probe, tail guns or engine detail; Mi-24 with no tail rotor or wing stores | redrawn |
| 5 | airport | the terminal roof faced down; one box at five sizes for the tug, Land Rover, crash tender, bowser and ground power unit; the control tower a box on a box | roof, tug, Land Rover, crash tender and ground power unit done; the rest under "Still open" |
| 6 | aircraft | see the Typhoon and the Wyvern below | under "Still open" |
| 7 | ship | the coaster a wedge with a block on it, the deck overhanging the bow | redrawn |
| 8 | stores | two of the ASRAAM's four fins had no thickness; Paveway, Sidewinder, RP-3 and torpedo sound | repaired |
| 9 | generic buildings | flat roofs without parapets; footprints and ridges sound | unchanged, under "Still open" |
| 10 | harbour | quays and St Catherine's breakwater are plain solids on their mapped lines, no steps, fenders or bollards; nothing floats or gapes | unchanged |

## The Typhoon's gear, pylons and canopy

- **Nose gear**: hung in the open ahead of the intake, joined to nothing. Moved 1.2 m aft, behind the
  intake lip. The physics contact did not move: see `STATE.md`, "Typhoon nose wheel".
- **Main gear**: the drag stays ended in the air, and the doors hung 11 cm below the belly. Both repaired.
- **Gear doors**: plain plates in the older tiled panel material (`airframe`, 627 texels a metre) against
  the airframe's own skin (98 texels a metre), so they read as a different, paler paint.
- **Pylons**: six plain trapezoid slabs with a square rail, 144 triangles in all, position and size right for
  the stores. The fault is the paint: one flat untextured colour (`pylon_grey`) that the page shows nearly
  white against a weathered grey wing, on both tiers. The worst thing left on the aircraft at chase
  distance.
- **Canopy**: sound. One smooth shell of 364 triangles with a windscreen bow, the pilot and the head-up
  display showing through it, no holes and no flipped faces from outside. The glass draws its front faces
  only, so it has no thickness at the frame; nothing at chase distance shows it.

## The Wyvern

The main legs and the tail leg are bare tubes with a wheel on the end. The rest is in proportion.

## Still open, worst first

1. The Typhoon's pylons and gear doors: paint, as above.
2. The Wyvern's legs. `feat/play-quality` moves and stretches the same meshes at run time, so they wait
   for it.
3. The control tower: a plain block 17 m to its roof.
4. The bowser: the old box cab.
5. Flat roofs in town. A parapet on the 1,569 flat roofs over 200 m² is about 66,000 triangles on the
   desktop (the whole library is 346,000) and 20,000 on the phone, whose settlement has 173,000 bytes
   left in its budget. It needs a cheaper method than geometry, and `feat/look-merge` owns the facade
   shader that would carry one.
6. The Land Rover is in the library but nothing places it.
