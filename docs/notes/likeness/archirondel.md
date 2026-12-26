# Archirondel Tower

Module `tools/landmarks/sites/east_seatowers.py`, site "Archirondel Tower" (middle 969, -11734).

Figures are marked R (read from a source), M (measured, from a photograph with a mapped width as its scale or from the map) or E (estimated).
Sides are named by where the camera stands: a camera to the south of the place has a bearing of 180. Bearings marked M come from fitting a camera to four or more
mapped points that can be named in the picture; the distance that goes with them is loose (a quarter either way), the bearing is good to about 10 degrees.

**Which proportion.** The page keeps heights true and draws plans at .85 of life, so everything there stands 1.18 times taller for its width than it does in life.
`overlay.py look` puts that right and shows life's proportion, and "ours now" below is measured in it, so the two columns compare directly. In the page, in
`overlay.py look --game` and in the sheets of `build.py --look`, a height set against a width reads 1.18 times larger; a height against a height, or a width against a width, does not change.

## Photographs

All from Wikimedia Commons, looked at only. The paint has been pink and red at different times; the newest pictures have it a strong orange red.

| Picture | Camera | What it shows |
|---|---|---|
| <https://commons.wikimedia.org/wiki/File:Archirondelle_tower.JPG> | bearing about 187, long lens (E) | From the south across the water: battery, tower, and the arm going off to the right |
| <https://commons.wikimedia.org/wiki/File:L'Archithondé_et_la_Mathe_Ste_Cat'linne,_Saint_Martîn,_Jèrri_2.jpg> | bearing about 185, 300 m or more (E) | The same side from far off: causeway at the left, arm at the right, tower between |
| <https://commons.wikimedia.org/wiki/File:L'Archithondé_et_la_Mathe_Ste_Cat'linne,_Saint_Martîn,_Jèrri_3.jpg> | bearing about 200, high up (E, the breakwater behind it lies at 17 to 41) | With St Catherine's Breakwater beyond |
| <https://commons.wikimedia.org/wiki/File:Jersey_Archirondel_Tower.jpg> | bearing about 246, 60 m (E) | From the beach: bare stone at the left, bands at the right, steps, rock and weed |
| <https://commons.wikimedia.org/wiki/File:Archirondel_Tower.JPG> | bearing about 240 (E) | The same side at high water: water to the foot of the battery |
| <https://commons.wikimedia.org/wiki/File:Tou_d'L'Archirondé,_Jèrri_3.jpg> | bearing about 245 (E) | The dark rock running out to the south-east |
| <https://commons.wikimedia.org/wiki/File:Archirondel_Tower_Jersey.jpg> | bearing about 215, on the sand (E) | Low water: the rock and weed below the battery |
| <https://commons.wikimedia.org/wiki/File:Jersey_-_Archirondel_Tower_03.jpg> | close (E) | Another near view |
| <https://commons.wikimedia.org/wiki/File:Jersey_-_Archirondel_Tower_01.jpg> | bearing about 350, close (E) | From the landward side: bare stone, two rows of openings, scrub and shingle |
| <https://commons.wikimedia.org/wiki/File:Tou_d'L'Archirondé,_Jèrri.jpg> | bearing about 85, from the arm (E) | From the seaward side: all bands, the battery wall high above the rock |
| <https://commons.wikimedia.org/wiki/File:St._Catherine's_southern_Breakwater_-_geograph.ci_-_221.jpg> | from beside the tower, looking about 70 (E) | The arm itself: rubble banks, a stone edge, dry grass on top |

Bearings were worked out from the edge of the paint, which has to fall in the same place in all of them; they agree to about 15 degrees.

```
python tools/landmarks/overlay.py look Archirondel --from 187,120,10 --wide 26 --size 1300x900 --save a5
python tools/landmarks/overlay.py look Archirondel --from 246,60,5 --wide 45 --size 1300x900 --save a11
python tools/landmarks/overlay.py look Archirondel --from 200,300,30 --ground 250 --wide 24 --size 1300x700 --save a14
python tools/landmarks/overlay.py look Archirondel --from 85,90,5 --wide 34 --size 1300x900 --save a21
```

## The plan over the satellite picture and the heights

`python tools/landmarks/overlay.py plan Archirondel`, picture in `out/overlay/`.

- Too small a thing for the picture to give an offset; the tower's ring sits on the right spot by eye.
- The map draws the tower 10.3 m across and the battery wall 23.7 by 21 m, its middle 2.7 m EAST of the tower's (M). Ours is 22 by 19 m, 1 m east.
- Surface 5.5 m, drawn ground 3.1 m.

**The finger of land is real; its dressing is wrong.** The arm in `a13`, `a14` and `j111` is the stub of an unfinished breakwater, about 60 to 80 m long, running a little north of east from the tower. The square-ended finger in the drawn coast is that arm. So it should not be taken away: it should be a narrow bank of dark rubble with a rough stone edge and a thin strip of dry grass on top. The neck between tower and land is a stone-faced causeway with scrub on it.

## Ratios

| What | In life | Ours now |
|---|---|---|
| Tower, height seen above the battery against the width of the foot | 1.27 (`a5`), 1.32 (`a11`) M | .85 to .89 |
| Whole height against the foot | 1.23 (12.65 m, R, over 10.3 m, M) | 1.17, but 4 m of it is hidden |
| Battery's width against the tower's | 2.1 (`a5`) M; 2.2 by the map | 2.1 to 2.3 |
| Battery wall down to the rock, against the tower's height | .45 (`a5`), .40 (`a11`) M: 5 to 6 m | 3 to 4 m seen |
| Bands from the top: red, white, red | .26, .31, .43 (`a5`) M | .30, .25, .45, with most of the lowest hidden |
| Boxes at the top | 4, a quarter turn apart, facing about 25, 125, 215 and 305 (E, from four pictures) | 3 |
| Boxes' height against the tower's | .22 (`a5`) M | .21 |
| Openings seen from one side | two rows of 4 or 5, and single ones between (`a5`, `a7`) | one row of 3 or 4 |
| Openings, width against the tower's | .09 to .10, square, deep (`a5`) M | .03 |
| How far round the paint goes | about 180 degrees (E, from its edge in five pictures) | 116 |
| Middle of the painted half | faces about 135, give or take 15 (E) | faces 83 |

## Five things a local would know it by

1. Red, white and red to the sea.
2. The broad round battery it stands on, like a tower on a drum.
3. Its place out on dark rocks at the end of a neck of land, with a stub of breakwater beyond.
4. The bare grey-brown back with its rows of square openings.
5. The pale steps up through the battery wall from the beach.

## Faults in the model, worst first

1. **The tower is sunk 4 m into its battery**, so a third of it is lost and it looks like a pill box. Its foot should stand level with the battery's top, which puts the tower's head about 4 m higher: near 20 m above the sea if the battery stays at 7.4 m (E).
2. **The paint faces too far north.** From the south, where most people see it, ours shows a sliver of colour. Turn it about 50 degrees towards the south: `SEAWARD` about -40 in place of -90. It also has to go half way round: `round_tower` paints only 116 degrees.
3. **It needs four boxes, joined to the head.** They are level with the parapet and share its coping, and the red band covers those on the painted side.
4. Openings: two rows, three times as wide, square.
5. The battery should reach a further 2 m to the east, with a wall 5 to 6 m high in large coursed brown blocks, a flat stone top, a gap with steps on the south side and a small raised block with a railing by the tower's door.
6. The rock is a smooth grey cone. It should be a low jagged spread of dark rock running south-east and east for 40 to 60 m, brown with weed below, orange with lichen above.

## Faults in the ground, for the ground's owner

1. The neck and the arm are drawn as one flat green wedge with straight edges. Dress the arm as rubble, the neck as scrub between stone banks, and break the edges.
2. At low water the picture shows dark rock about 100 m across round the tower, widest to the east and south. The drawn ground has none.
3. There is an islet drawn about 200 m east-north-east of the tower that neither tide's picture shows. Take it away.
4. South of the neck is shingle and sand, not grass.

## Not settled

The height of the battery above the sea was not found in any source; 7.4 m is the module's own estimate and nothing here contradicts it.
