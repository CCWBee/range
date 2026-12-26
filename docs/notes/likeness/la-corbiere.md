# La Corbière: lighthouse, rock, causeway, keepers' house

R is read, M is measured, E is estimated. Widths and lengths are real metres; the game draws plan sizes at .85 of them and heights in full. Photographs are on `https://commons.wikimedia.org/wiki/File:` plus the name, unless a full address is given. The watch tower above has its own page, `corbiere-watch-tower.md`.

## Where the shapes live, and how they reach the page

- The lighthouse is not one of the landmark sites. It is in `tools/picture_models.py`, lines 60 to 77, under the heading "La Corbiere: rock top is y 0, tower on the origin". Line 62 is the plinth, 63 the shaft, 64 the lantern's wall, 65 the dome, 66 the glass, 67 to 69 the bars and the gallery rail, 70 and 71 the house, 72 to 75 the windows, 76 and 77 the round retaining wall and the 14 stepped boxes.
- `add('light', ...)` nine times and `add('light_glass', ...)` once. `python tools/picture_models.py OUTDIR` bakes the sky's shade into them and writes every made model, not only this one, to `made.json` and `made.bin`; the page's copies are in `rebuild/picture/data`.
- `rebuild/picture/picture.js` line 72 loads them (`loadKit(data, 'made')`) and line 86 hands them to `buildAirfield`. `rebuild/picture/models.js` line 134 puts both at (2224.4, -72.2, 2592.4), turned 35 degrees, with no scale. y -72.2 is 10.4 m above the page's sea, which is the drawn ground there.
- They are joined by material and drawn at every distance, on desktop and phone alike. There are no levels.
- The light itself is separate: `rebuild/picture/lights.js` line 73 moves the sea light to (2224.4, -51.6, 2592.4), 31.0 m above the page's sea. **It must move with the lantern.** `rebuild/shared/town` holds its rhythm.
- The rock and the causeway are only ground. The bake raises rock round the light through `rl` and `cor` in `ground()`, `tools/picture_land.py` from line 49. `tools/picture_place.py` line 17 keeps loose rocks 17 units off the tower, `tools/picture_town.py` line 25 keeps the town's stand-in off it, and `tools/picture_vectors.py` line 108 sets the kind of shore.
- `overlay.py look` cannot draw it, since it is not a site. If it becomes one (a west module, which would also give it levels), take the ten parts out of `picture_models.py`, `light` and `light_glass` out of `models.js` line 134, and put the lantern's height in `lights.js`. That moves its weight into the west pack.

## Photographs

| Side | Address | What it shows |
|---|---|---|
| From the sea, west | `Corbiere lighthouse.jpg` | nearly square on: the whole tower, plinth, white annexe, brown block, rock to the water |
| From the sea, south-west, far off | `View of Jersey 10.jpg` | the whole rock in outline: tail, tower, saddle with hut, second crag |
| From the sea, north-west | `View of Jersey 08.jpg` | lighthouse and watch tower in one frame |
| Close, landward, looking up | `La Corbiere Jersey 2014 01.jpg` | the shaft's shape, cornice, door, windows, stairs, plinth (detail only, not heights) |
| Along the causeway | `Corbiere Lighthouse - panoramio.jpg` | jagged crag on the left, saddle, hut, causeway bending up |
| At the head of the causeway | `Corbiere Lighthouse - panoramio (1).jpg` | concrete store, wall and benches under the rock |
| Back to the land | `Causeway path, La Corbiere lighthouse - geograph.ci - 287.jpg` | the causeway from the rock, the watch tower on the skyline |
| From the headland | `Jersey - panoramio (1).jpg` | rock, causeway and reefs together |
| From the air | https://www.flickr.com/search/?text=corbiere%20lighthouse%20aerial | small views only: from straight above and from every side. Plinth, stair down the ridge, hut, crag |
| From the air, far off | `La Corbiere from the Air, Jersey, CI - geograph.ci - 18.jpg` | the rock at the end of its reef |
| Keepers' house | `La Corbiere Jersey 2014 03.jpg` | the house at the landward end |

## Plan over the satellite and the heights

- The mapped tower (499612356, 8.5 m across) sits on the bright rock at high water. No offset can be claimed: the search needs more than ten metre squares give for a shape this small.
- At high water the rock that shows runs about 90 m west and 130 m east-south-east of the tower, and little to its north. The map's rock (499612352) is 210 by 141 m.
- The drawn ground is a round hill centred on the tower, 10.4 m high there and 12.9 m at most, with a second lump to the north-west that the satellite does not show above high water. The east-south-east half is missing or low.
- The held surface heights read 6 m at the tower. A 30 m grid cannot hold a crag this narrow, so they are no evidence here.
- Bearings from the tower on the map: service building 260 degrees at 14 m; stairs leave at 117 degrees and end 47 m off at 111; causeway's landward end 61 degrees, about 395 m. The causeway is 50 m plus 319 m long, tagged 2.5 m wide.
- Ours, from its turn of 35 degrees: the house stands at about 28 degrees and the steps leave at about 208. **Both are on the wrong sides.**

## Ratios

Heights use the published 19 m (R) from the foot of the plinth to the top of the dome as the bar, on the first photograph (14.4 pixels a metre). The same bar gives a gallery deck 13.3 m up, and a 9 ft platform and 35 ft tower, read in a search extract (its page was not opened), come to 13.4 m, so the two agree. On `View of Jersey 10` the same bar gives the whole rock 210 m long, which is the map's figure.

| | Photograph | Ours now |
|---|---|---|
| Plinth foot to dome top | 19.0 m (R) | 24.2 m |
| Plinth height | 2.4 to 2.7 m (M) | 2.0 m |
| Shaft, plinth to gallery | 10.7 to 10.9 m (M) | 16.0 m |
| Gallery to dome top | 5.6 m (M) | 6.2 m |
| Shaft foot, width | 5.8 to 6.7 m (M) | 8.2 m |
| Shaft neck, width | 5.1 m (M) | 6.2 m |
| Gallery, width | 6.3 m (M) | 8.5 m |
| Plinth, width | 9.8 to 10.4 m (M); the map's outline is 8.5 | 14.6 to 15.2 m |
| Shaft height to foot width | 1.6 to 1.85 (M) | 1.95 |
| Neck to foot | .84 to .88 (M) | .75 |
| Glass width to gallery width | .53 (M) | .50 |
| Rock under the plinth to the tower's height | 1.15 to 1.3 (M) | .43 |
| Rock top above the water | 22 to 25 m in two photographs (M), at an unknown tide | 10.4 m above the page's sea |
| Lamp | 36 m above high water of spring tides (R) | 31.0 m above the page's sea |
| Second crag | 80 m from the tower as seen, its top level with the tower's rock (M) | none |
| Saddle between them | about 10 m above the water, 45 per cent of the rock (M) | none |
| West tail | 60 m long, 8 to 10 m high (M) | none of its own |

The tide in each photograph and what the page's sea stands for are not known, so do not read the lamp's figure as "5 m short". The rock's height against the tower's does not depend on either: ours is about a third to 40 per cent of what it should be, and the tall tower has been hiding it.

## What a local knows it by

1. A short, stout white tower with a heavy rounded cornice, on a wide white drum, high on a red-brown crag.
2. The jagged second crag beside it, as high as the tower's own rock.
3. The pale causeway bending over weed and pools to the rock.
4. The stair climbing the ridge from the saddle, with the white glazed hut at its foot.
5. The white annexe and the brown flat-roofed block stepping down on the west side.

## Faults in order

Ground, for the ground agent:
1. The rock is far too low against the tower. The rule: the lamp is 36 m above high water of spring tides (R) and about 16 m above the plinth's foot (M), so the rock's top is about 20 m above that high water, plus however far the page's sea lies below it. Settle that level first. Take 22 m above the page's sea as the least, since the tide is drawn low; the photographs allow 25. Steep on the seaward sides. The sea light follows the lantern.
2. Wrong shape: a ridge about 210 m long running roughly west to east-south-east, with a tail in the west, the tower's crag, a saddle about 35 to 45 m east-south-east, and the second crag 80 to 100 m from the tower, on the south side of the causeway's head (E for its exact bearing, about 110 to 140 degrees). Take away the round hill and the lump to the north-west.
3. The causeway is under the drawn sea for most of its length: its points read 0.9, -2.1, -4.3, -2.5, -2.4, -5.5, -0.6 and 7.0 m. It must be a continuous pale strip, about 3 m wide on top (tagged 2.5), along 230930644 and 8590985, with a few metres of rise at both ends. The tide on the page is drawn low, so it should be dry.
4. The reef on both sides of the causeway should be dark weed and pools, not bare lumps higher than the path.

Shapes, for the builder:
1. Tower a quarter too tall and too slender: make it 19 m, to the widths above.
2. The cornice is a plain cone. The real one is a deep round moulding with a smaller one below it, about 1 m in all.
3. The shaft's foot is a separate drum about 2.5 m high, slightly wider than the shaft, with a moulded top edge; the door is in it, reached by a flight of steps with a rail. The shaft curves in, faster near the foot.
4. Dome and rails are dark. The dome is white with a round vent cap, a weather vane, and one whip aerial beside it. The gallery rail and the plinth's rail are white. The glass has a visible lens; its bars are thin and white.
5. The house is wrong in form, colour and side. Real: a two-storey white annexe about 4 m square, touching the plinth on the west; then a brown rendered block with a flat roof, about 10 m long, on the crag's edge with a brick-red rounded end; and a low white box with one window on the plinth's south side.
6. The round grey wall 22 m across and the straight run of boxes do not exist. Take them out. The stair follows the ridge east-south-east, about 45 m, with parapets.
7. The hut at the saddle: white, flat-roofed, a band of dark glass, about 7 by 5 m (E), beside a concrete store and walls.
8. The keepers' house at the causeway's landward end, on a granite terrace wall: two storeys, brown granite, white quoins, dark slate gables, three stone chimneys with red pots, a white flat-roofed glazed wing. About 14 by 11 m (M, from the map if it is 210756952). **That id is a likely match by place and size, not confirmed**; the longer building next to it is 210756953. The town now stands generic houses there.
9. Colours: rock red-pink to brown above, near black in the lowest 5 m or so; causeway sandy grey.
