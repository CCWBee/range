# La Corbière: lighthouse, rock, causeway, keepers' house

R is read, M is measured, E is estimated. Widths and lengths are real metres; the game draws plan sizes at .85 of them and heights in full. Photographs are on `https://commons.wikimedia.org/wiki/File:` plus the name, unless a full address is given. The watch tower above has its own page, `corbiere-watch-tower.md`.

## Where the shapes live, and how they reach the page

- Since 26 December 2026 the lighthouse is a landmark site: `tools/landmarks/sites/corbiere.py`, on the west side, with three sites so that each has its own distances. `La Corbière lighthouse` holds the tower, its rooms, the brown block, the stair, the glazed hut, the small store and the rock of both crags; `La Corbière causeway` the causeway and its slip; `La Corbière keepers' house` the house, its wing and its terrace.
- The older one is gone from `tools/picture_models.py`, `made.*` and `models.js`. The other made models are the committed bytes, not a new bake: a bake of the untouched script gives nearly the same parts, but not to the byte.
- The light itself is separate: `rebuild/picture/lights.js` puts the sea light at (2224.4, -45, 2592.4), 37.6 m above the page's sea, which is the middle of the lens. **It must move with the lens** (`TOWER` and `ROCK_FOOT` in `corbiere.py`). `rebuild/shared/town` holds its rhythm. `tools/picture_alpha.js` looks for the site by name and at the same point.
- The rock and the causeway are only ground. The bake raises rock round the light through `rl` and `cor` in `ground()`, `tools/picture_land.py` from line 49. `tools/picture_place.py` line 17 keeps loose rocks 17 units off the tower, `tools/picture_town.py` line 25 keeps the town's stand-in off it, and `tools/picture_vectors.py` line 108 sets the kind of shore.
- `python tools/landmarks/overlay.py look` draws it like any other site.

## Photographs

| Side | Address | What it shows |
|---|---|---|
| From the sea, south-east, bearing about 145 | `Corbiere lighthouse.jpg` | the brown block (260 degrees) stands on its left and the stair (about 115) on its right, so it is not from the west: the whole tower, plinth, white annexe, brown block, rock to the water |
| From the sea, south-west, far off | `View of Jersey 10.jpg` | the whole rock in outline: tail, tower, saddle with hut, second crag |
| From the sea, north-west | `View of Jersey 08.jpg` | lighthouse and watch tower in one frame |
| Close, landward, bearing about 85, looking up | `La Corbiere Jersey 2014 01.jpg` | the shaft's shape, cornice, door, windows, stairs, plinth (detail only, not heights) |
| Along the causeway | `Corbiere Lighthouse - panoramio.jpg` | jagged crag on the left, saddle, hut, causeway bending up |
| At the head of the causeway | `Corbiere Lighthouse - panoramio (1).jpg` | concrete store, wall and benches under the rock |
| Back to the land | `Causeway path, La Corbiere lighthouse - geograph.ci - 287.jpg` | the causeway from the rock, the watch tower on the skyline |
| From the causeway, bearing about 48 | `La Corbiere lighthouse - geograph.ci - 288.jpg` | stair, hut, crag and tower together |
| From the headland | `Jersey - panoramio (1).jpg` | rock, causeway and reefs together |
| From the air | https://www.flickr.com/search/?text=corbiere%20lighthouse%20aerial | small views only: from straight above and from every side. Plinth, stair down the ridge, hut, crag |
| From the air, far off | `La Corbiere from the Air, Jersey, CI - geograph.ci - 18.jpg` | the rock at the end of its reef |
| Keepers' house | `La Corbiere Jersey 2014 03.jpg` | the house at the landward end |

## Plan over the satellite and the heights

- The mapped tower (499612356, 8.5 m across) sits on the bright rock at high water. No offset can be claimed: the search needs more than ten metre squares give for a shape this small.
- At high water the rock that shows runs about 90 m west and 130 m east-south-east of the tower, and little to its north. The map's rock (499612352) is 210 by 141 m.
- The held surface heights read 6 m at the tower. A 30 m grid cannot hold a crag this narrow, so they are no evidence here.
- Bearings from the tower on the map: service building 260 degrees at 14 m; stairs leave at 117 degrees and end 47 m off at 111; causeway's landward end 61 degrees, about 395 m. The causeway is 50 m plus 319 m long, tagged 2.5 m wide.
- The causeway is about 4 m wide against the people on it in the photographs, not the 2.5 it is tagged.

## Ratios

Heights use the published 19 m (R) from the foot of the plinth to the top of the dome as the bar, on the first photograph (14.4 pixels a metre). The same bar gives a gallery deck 13.3 m up, and a 9 ft platform and 35 ft tower, read in a search extract (its page was not opened), come to 13.4 m, so the two agree. On `View of Jersey 10` the same bar gives the whole rock 210 m long, which is the map's figure.

| | Photograph | Before | Ours now |
|---|---|---|---|
| Plinth foot to dome top | 19.0 m (R) | 24.2 m | 19.0 m |
| Plinth height | 2.4 to 2.7 m (M) | 2.0 m | 2.5 m |
| Shaft, plinth to gallery | 10.7 to 10.9 m (M) | 16.0 m | 10.9 m |
| Gallery to dome top | 5.6 m (M) | 6.2 m | 5.6 m |
| Shaft foot, width | 5.8 to 6.7 m (M) | 8.2 m | 5.9 m, on a drum of 6.7 |
| Shaft neck, width | 5.1 m (M) | 6.2 m | 5.2 m |
| Gallery, width | 6.3 m (M) | 8.5 m | 6.4 m |
| Plinth, width | 9.8 to 10.4 m (M); the map's outline is 8.5 | 14.6 to 15.2 m | 9.5 to 10.0 m |
| Shaft height to foot width | 1.6 to 1.85 (M) | 1.95 | 1.6 to the drum, 1.85 to the shaft |
| Neck to foot | .84 to .88 (M) | .75 | .87 |
| Glass width to gallery width | .53 (M) | .50 | .53 |
| Rock under the plinth to the tower's height | 1.15 to 1.3 (M) | .43 | 1.16 |
| Rock top above the water | 22 to 25 m in two photographs (M), at an unknown tide | 10.4 m above the page's sea | 22 m above the page's sea |
| Lamp | 36 m above high water of spring tides (R) | 31.0 m above the page's sea | 37.6 m above the page's sea |
| Second crag | 80 m from the tower as seen, its top level with the tower's rock (M) | none | 80 m, its highest tooth 1.4 m over the plinth's foot |
| Saddle between them | about 10 m above the water, 45 per cent of the rock (M) | none | 10 m |
| West tail | 60 m long, 8 to 10 m high (M) | none of its own | about 75 m long, 7 to 10 m high |

The last column was read off the shapes, and off drawings from the photographs' own sides (`out/likeness/la-corbiere.jpg`, not kept here), where the tower's widths and heights came out as set.

The tide in each photograph and what the page's sea stands for are not known, so do not read the lamp's figure as "5 m short". The rock's height against the tower's does not depend on either.

## What a local knows it by

1. A short, stout white tower with a heavy rounded cornice, on a wide white drum, high on a red-brown crag.
2. The jagged second crag beside it, as high as the tower's own rock.
3. The pale causeway bending over weed and pools to the rock.
4. The stair climbing the ridge from the saddle, with the white glazed hut at its foot.
5. The white annexe and the brown flat-roofed block stepping down on the west side.

## What is still wrong

1. The rock is made of straight-sided jointed blocks. The real one is rounder, with ledges and grass on its upper slopes, and its second crag is sharper.
2. The tower is smooth. The real one shows faint courses of large painted blocks; the page's coursed stone draws them far too dark for white paint, so plain render stands there.
3. Red panes stand on the landward side from one photograph's reading; how far round they go is an estimate.
4. The keepers' house is a likely match by place and size (210756952, its wing part of 210756953), not confirmed. In the photograph the white wing touches the house; ours stands a few metres off, on its mapped outline.
5. The page draws the evening from the west, so the tower's landward side is in shade and does not read as white until its lamp is near.
6. The causeway's height over the reef is an estimate: it lies .18 m or more over the higher of the two drawn grounds along its middle, with no place under it.

## After the review of 27 December 2026

Both crags are one broken surface of leaning blocks with the slender peaks standing up from it, and no longer upright crates. The second crag is a ridge of teeth, sharpest by the causeway and falling away to the sea, in the ground and in the site. The far level keeps the tallest teeth. On the phone the crags are still smoother than close to on the desktop.
