# St Catherine's Breakwater

Module `tools/landmarks/sites/east_breakwater.py`, site "St Catherine's Breakwater" (middle -44, -12397).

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
| <https://commons.wikimedia.org/wiki/File:St_Catherine's_Bay_near_Archirondel_tower_-_geograph.ci_-_34.jpg> | bearing about 215, 1,100 m, eye 15 m (E) | From the shore by Archirondel: the whole length, one thin level line ending in a small white tower |
| <https://commons.wikimedia.org/wiki/File:La_caûchie_d'Ste_Cat'linne,_Saint_Martîn,_Jèrri_14.jpg> | from the bay, south (E) | Side on: dark lower wall, pale upper wall, rails, the light |
| <https://commons.wikimedia.org/wiki/File:St_Catherine's_Bay_from_the_air_-_geograph.ci_-_374.jpg> | from the air, north-east, looking south-west (E) | The whole breakwater alone in clear water, with the bay behind |
| <https://commons.wikimedia.org/wiki/File:Gorey_and_St._Catherines.jpg> | from the air, north (E) | The same as a dark line with nothing beside it |
| <https://commons.wikimedia.org/wiki/File:St_Catherines_Breakwater.jpg> | at the root, looking along it to the head | Bay side: battered dark wall, rail, curved slip, a little rubble at the foot |
| <https://commons.wikimedia.org/wiki/File:St_Catherine_01.JPG> | at the root, looking along it | The slip and the two levels |
| <https://commons.wikimedia.org/wiki/File:St._Catherine's_Breakwater_-_geograph.ci_-_218.jpg> | on the roadway, looking to the head | Roadway, high walk on the sea side with its own parapet, rails, lamp post |
| <https://commons.wikimedia.org/wiki/File:St_Catherine_02.JPG> | on the roadway | Steps let into the walk's wall; rough pinkish blocks, smooth coping |
| <https://commons.wikimedia.org/wiki/File:Slipway_at_St._Catherine's_Breakwater_-_geograph.ci_-_215.jpg> | at the root, looking back to the land | The slip, the curved wall and the bank behind |
| <https://commons.wikimedia.org/wiki/File:Roundhead_of_St._Catherine's_breakwater_-_geograph.ci_-_214.jpg> | at the head, looking out | The white block with 1855 on it and the lattice above |
| <https://commons.wikimedia.org/wiki/File:St_Catherine_11.JPG> | at the head, from the other hand | The lattice, its platform and aerials |
| <https://commons.wikimedia.org/wiki/File:St_Catherine_10.JPG> | sea side of the head | Long steps and big square concrete blocks tipped at the foot |

```
python tools/landmarks/overlay.py look "St Catherine's Breakwater" --from 215,1100,15 --ground 600 --wide 45 --size 1800x500 --save c35
python tools/landmarks/overlay.py look "St Catherine's Breakwater" --from 30,1500,400 --ground 900 --wide 36 --size 1800x700 --save c31
```

## The plan over the satellite picture and the heights

`python tools/landmarks/overlay.py plan "St Catherine's Breakwater"`, picture in `out/overlay/`. This is the surest fit of the six places, as it stands alone in water.

- Our plan fits at high water with a move of 2 m west and 2 m north, the map's line with 6 m east and 2 m south (M). Both are inside the error: leave it where it is.
- The mound is under water now, so the line seen from above is the wall and roadway alone.
- **There is no reef.** At both tides the pictures show clear water along both sides from about 100 m out from the root to the head. The drawn ground has a bank up to 9 m high along and beside it (7.4 m at the middle, where the surface heights give 2.1 m, which is the breakwater itself averaged with the sea) and half a dozen islets north and south of it that are not there.

## Ratios

| What | In life | Ours now |
|---|---|---|
| Head block, height against its width | 1.1 to 1.2 (380 to 335 px at the foot, `c0`) M | 1.07 |
| Head block, height | 5 to 6 m (E, by its steps and door) | 4.8 m |
| Head block, width at the foot | 4.5 to 5.5 m (E, the same way) | 4.5 m |
| Lattice, height against the block's | .95 to the platform, 1.1 to the top of its rail (`c0`) M | .84 to the platform, 1.06 to its rail |
| Lattice, width against its height | .35 (`c0`) M | .38 |
| Top of the light above the roadway | about 12 to 13 m (E) | 9.8 m to the lamp: the chart gives the light 18 m above the sea and the roadway is set at 8.6 |
| Walk above the roadway | 2.5 to 3 m (E, by people in `c4`) | 3 m |
| Parapet above the walk | about 1.1 m (E, `c4`) | 1.15 m |
| Ramps and offsets along it | straight from the bend near the root to the head | the same |

The long section is right. What needs work is what stands at the end and what lies beside it.

## Five things a local would know it by

1. Its length and straightness: one thin level line across the mouth of the bay.
2. The small white tower at the very end.
3. Two levels: the wide roadway on the bay side, the high walk on the sea side.
4. White rails along every edge.
5. Clear deep water on both sides.

## Faults left in the model

The faults first listed here were put right when the place was rebuilt. What is left:

1. The long wall is straight in plan as the map has it; stores and steps in it are placed by eye, three of each kind.
2. The rails are thin ribbons drawn from close by only, so the pale line they make from the air is not there.
3. The heap of big blocks at the head is placed by eye.
4. The slip follows the mapped road and shore, but how steeply it goes down is by eye, and so is the rock at the foot of the neck's walls.
5. The car park is empty: its white lines are placed by eye inside the mapped aisle, and nothing is parked there.

## Faults in the ground, for the ground's owner

The bank under and beside the breakwater and the islets near it are gone. At low water dark, weedy rock shows for about 100 m on the sea side of the root and by the shore of the bay; the page's tide covers most of it, and only a little broken rock is drawn there.

## Not settled

The bearings are by eye except that `c35` was checked against the order of root and head. The present lamp arrangement was not dated.
