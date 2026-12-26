# St Catherine's Tower

Module `tools/landmarks/sites/east_towers.py`, site "St Catherine's Tower" (middle 333, -11428). Locally the White Tower.

Figures are marked R (read from a source), M (measured, from a photograph with a mapped width as its scale or from the map) or E (estimated).
Sides are named by where the camera stands: a camera to the south of the place has a bearing of 180. Bearings marked M come from fitting a camera to four or more
mapped points that can be named in the picture; the distance that goes with them is loose (a quarter either way), the bearing is good to about 10 degrees.

**Which proportion.** The page keeps heights true and draws plans at .85 of life, so everything there stands 1.18 times taller for its width than it does in life.
`overlay.py look` puts that right and shows life's proportion, and "ours now" below is measured in it, so the two columns compare directly. In the page, in
`overlay.py look --game` and in the sheets of `build.py --look`, a height set against a width reads 1.18 times larger; a height against a height, or a width against a width, does not change.

## Photographs

All from Wikimedia Commons, looked at only.

| Picture | Camera | What it shows |
|---|---|---|
| <https://commons.wikimedia.org/wiki/File:Jersey_-_St_Catherine's_Tower_01.jpg> | bearing about 190, 20 m, eye 2 m (E) | From the path on the sea wall: a strip of bare stone at the left, white over the rest, four boxes |
| <https://commons.wikimedia.org/wiki/File:La_Tou_Ste_Cat'linne,_Saint_Martîn,_Jèrri_2.jpg> | bearing about 195, 15 m (E) | Nearly the same side, nearer |
| <https://commons.wikimedia.org/wiki/File:La_Tou_Ste_Cat'linne,_Saint_Martîn,_Jèrri.jpg> | at its foot, looking up | A box on its stone brackets |
| <https://commons.wikimedia.org/wiki/File:Martello_tower_in_St._Catherine's_Bay_-_geograph.ci_-_225.jpg> | bearing about 200, 45 m (E) | With the house, sea wall, shingle and the slip beyond |
| <https://commons.wikimedia.org/wiki/File:Path_to_the_Martello_tower_in_St_Catherine's_Bay_-_geograph.ci_-_223.jpg> | bearing about 200, 300 m (E) | Far off along the path, with the breakwater behind |
| <https://commons.wikimedia.org/wiki/File:Jersey_Saint_Catherine's_Bay.jpg> | bearing about 150, 700 m, across the bay (E) | White from the sea, at the foot of a green hill, houses beside it |

**This is one side and a half, not four.** I found nothing taken from the land or the north, and nothing near from the sea. The category this place has on Commons holds three pictures, and the one other search page tried came back empty, which may have been a block and not an answer. Treat the landward side as an estimate.

```
python tools/landmarks/overlay.py look "St Catherine's Tower" --from 190,45,8 --ground 25 --wide 26 --size 1300x900 --save s0
python tools/landmarks/overlay.py look "St Catherine's Tower" --from 150,700,6 --ground 200 --wide 12 --size 1300x700 --save j52
```

## The plan over the satellite picture and the heights

`python tools/landmarks/overlay.py plan "St Catherine's Tower"`, picture in `out/overlay/`. The tower is one square of the picture, so no offset can be read. It stands where it should: on the shore's edge, the slip and roofs beside it, pink shingle in front. Surface 6.6 m, drawn ground 5.6 m.

## Ratios

The map draws the tower 7.5 m across (M), which the module's note already calls too small.

| What | In life | Ours now |
|---|---|---|
| Height against the width of the foot | 1.26 (450 to 356 px, `s0`, from near) M | 1.05 |
| Width of the foot, if it is 10.8 m high | about 8.6 m (M, from the ratio) | 10.2 m |
| Width of the head without boxes against the foot | .92 (`s0`) M | .86 |
| Boxes, height against the tower's | .18 to .20 (`s0`) M | .24 |
| Boxes, how far they stand out against the tower's width | .05 to .08 (`s0`) M | .10 |
| Boxes | 4, a quarter turn apart (`s0`, `s1`) | 4 |
| Rows of openings | 2 full rows, and single openings one above another in the bare strip (`s0`) | 2 |
| Openings, width against the tower's | .07, nearly square (`s0`) M | .04, upright |
| Middle of the painted part | faces about 125 (E, from the edge of the paint in `s0`, `s1` and `j86`) | faces about 93 |

In the page our 10.8 m by 8.7 m reads 1.24 for the same reason that everything there is 1.18 taller, so the tower as drawn happens to look right in height and breadth beside itself but is 18 per cent too wide against the page's plan. See "For the lead".

## Five things a local would know it by

1. White to the sea.
2. The strip of bare pinkish stone left on the landward side, with a hard upright edge.
3. The squared boxes at the top, flush with the parapet, so that the head looks eight-sided.
4. Its place at the foot of the green slope by the slip, with a low sea wall and pink shingle in front.
5. Stout and slightly tapered.

## Faults in the model, worst first

1. **The boxes are separate cubes hung on the tower.** In life their tops are level with the parapet and their faces carry on the same stonework, bending out from the wall, with a coping running unbroken round tower and boxes. They stand out little and rest on a slab and two brackets.
2. **The white faces too far north.** Turn it about 30 degrees towards the south, so that from the path to the south all but a strip at the left is white. The seaward figure in `TOWERS` is -80 now; about -48 would do it. The paint should also go further round, about 180 degrees (E; at least 118 can be seen in `s0`), where `round_tower` paints 116.
3. The bare strip is warm pinkish brown granite with brick round its openings, not grey.
4. The openings are too narrow and there are too few in the strip.
5. The foot shows about a metre of unpainted wall under the white all round; in life the paint goes to the ground.
6. Width: see above.

## Faults in the ground, for the ground's owner

None that matters at flying height. The drawn coast is within one to three squares of the picture. The bay's low-water sand and shingle in front should not be painted as grass.

## For the lead

Whether round towers should follow the plan at .85 or keep their own proportion is your call; it touches all eight towers in this module. Made 8.6 m wide in life they would be 7.3 m wide in the page.
