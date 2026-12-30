# Fort Regent

Module `tools/landmarks/sites/east_regent.py`, site "Fort Regent" (middle 3186, -6344).

Figures are marked R (read from a source), M (measured, from a photograph with a mapped width as its scale or from the map) or E (estimated).
Sides are named by where the camera stands: a camera to the south of the place has a bearing of 180. Bearings marked M come from fitting a camera to four or more
mapped points that can be named in the picture; the distance that goes with them is loose (a quarter either way), the bearing is good to about 10 degrees.

**Which proportion.** The page keeps heights true and draws plans at .85 of life, so everything there stands 1.18 times taller for its width than it does in life.
`overlay.py look` puts that right and shows life's proportion, and "ours now" below is measured in it, so the two columns compare directly. In the page, in
`overlay.py look --game` and in the sheets of `build.py --look`, a height set against a width reads 1.18 times larger; a height against a height, or a width against a width, does not change.

## Photographs

All from Wikimedia Commons, looked at only. Most were taken between 2006 and 2013.

| Picture | Camera | What it shows |
|---|---|---|
| <https://commons.wikimedia.org/wiki/File:Fort_Regent_from_La_Route_de_la_Libération_Jersey.jpg> | bearing 291, about 900 m, eye 10 m (M) | Square on from the west: both end peaks, the dome, turf bank and rampart. The best picture for ratios |
| <https://commons.wikimedia.org/wiki/File:Fort_Regent_View.JPG> | bearing 335, 1,200 m or more, eye 35 m (M) | Over the town from the north-north-west: the whole roof, rampart, turf and the brown rock face |
| <https://commons.wikimedia.org/wiki/File:IMG_2430_Boeien_in_de_haven_van_St_Helier_achtergrond_Fort_Regent.JPG> | bearing about 225, 900 m, eye 8 m (E, checked by the mast) | From the harbour: mast at the far left, dome, southern peak, rock and trees below. The long white building at the right has gone, see below |
| <https://commons.wikimedia.org/wiki/File:Mont_d'la_Ville_du_P'tit_Mont_Saint_Hélyi_Jèrri.jpg> | bearing about 190, high up (E) | From the south: the end of the roof over the glacis field. The long white building has gone |
| <https://commons.wikimedia.org/wiki/File:Fort_Regent_dome_3.jpg> | on the ramparts, close (E, from the east) | How the roof sweeps from peak to trough, and the dome behind it |
| <https://commons.wikimedia.org/wiki/File:Fort_Regent_dome_4.jpg> | on the ramparts, close | The dome: shallow shell, thin rim, dark band of windows with white panels between |
| <https://commons.wikimedia.org/wiki/File:Fort_Regent_dome_1.jpg> | on the ramparts, close | Turf over granite casemates with white sash windows |
| <https://commons.wikimedia.org/wiki/File:Jour_d'la_Libéthâtion_Jèrri_9_d'Mai_2012_49.jpg> | on the ramparts | Dome, flagpole, turf, blockwork |
| <https://commons.wikimedia.org/wiki/File:Lief_du_Fort_Régent_4.jpg> | on the ramparts, along the roof | The depth of the white edge, and the signal mast beyond |
| <https://commons.wikimedia.org/wiki/File:Lief_du_Fort_Régent_5.jpg> | on the ramparts, along the roof | A glazed end with the dome behind |
| <https://commons.wikimedia.org/wiki/File:Lief_du_Fort_Régent_6.jpg> | at one end, close | An end pyramid: glass on one face, metal sheet on the other, a deep ribbed white edge below |
| <https://commons.wikimedia.org/wiki/File:Lief_du_Fort_Régent_2.jpg> | close | Glass wall with fine upright bars under the wave |
| <https://commons.wikimedia.org/wiki/File:East_outworks_at_Fort_Regent,_St._Helier,_Jersey.jpg> | below the east outworks | Battered blockwork, three embrasures, turf and trees above |
| <https://commons.wikimedia.org/wiki/File:Glacis_field_jersey.JPG> | from the road south, looking up the glacis | The grass slope |
| <https://commons.wikimedia.org/wiki/File:Fort_regent_pool.JPG> | from the south-west | The long white building close to |

No photograph from the air could be opened.

```
python tools/landmarks/overlay.py look "Fort Regent" --from 291,900,10 --to 3186,-6344,52 --ground 300 --wide 22 --size 1800x500 --save f24
python tools/landmarks/overlay.py look "Fort Regent" --from 335,1200,35 --to 3186,-6344,52 --ground 300 --wide 16 --size 1800x500 --save f47
python tools/landmarks/overlay.py look "Fort Regent" --from 225,900,8 --to 3186,-6344,52 --ground 300 --wide 24 --size 1800x500 --save f111
```

**The swimming pool block has gone.** The long white building at the south end in `f40`, `f93`, `f111` and `f135` is not in either satellite picture (April 2025 and March 2026): where it stood there is no white roof (M, at 10 m squares). Ours rightly leaves it out. Do not add it from the photographs.

## The plan over the satellite picture and the heights

`python tools/landmarks/overlay.py plan "Fort Regent"`, picture in `out/overlay/`.

- The white roof fills its mapped outline (499634006) to within a square; no offset is resolved.
- The dome is the brightest patch, in the southern third, where ours is. A darker valley crosses the roof just north of it: the roof really does dip there.
- Surface heights: the hill is a flat-topped block at 50 to 55 m over the whole fort with steep sides all round, 55.2 m at the middle and 65 m at the dome. **The drawn hill is one smooth mound**, 44.9 m at the middle and highest (51 m) at the south-west end, so the north-east end is 10 to 20 m too low and nothing has a steep side.

## Ratios

The roof is 252 m long from peak to peak (M, map); that is the scale.

| What | In life | Before the rebuild | Now |
|---|---|---|---|
| Dome, width against the roof's length | .215 (253 to 1,173 px, `f24`): 54 m. `f47` gives 54 to 60 m. M | .247: 62 m | .215: 54 m |
| Dome, rise of the shell against its width | .17 (`f24`) M | .15 | .17 |
| Dome's crown above the lowest dip of the edge, against the roof's length | .059 (69 px): 14.9 m. M | .055: 13.9 m | .058: 14.6 m |
| Dome's crown above the southern peak | 3.7 m (`f24`), 3.3 m (`f47`) M | 3.5 m | 3.4 m |
| Southern peak above the dip beside it | 11 m (`f24`), 9 m (`f47`) M | 10.4 m | 11.2 m |
| Turf above the rampart's coping | 3 to 3.5 m (`f47`) M | none: the coping is the top | 3.1 m |
| Height of rampart seen under the turf | 6.7 to 7 m (`f24`, `f47`) M | 12 to 14 m | about 9 m |
| Rock face below the wall, on the town side | bare for about 16 m (`f47`) M | grass | bare in broken stretches, 6 to 14 m |
| Depth of the white edge | about 2 to 2.5 m (E, by the doors in `f128`) | 1.4 m | 2 m |
| Peaks of the edge between the two ends, west side | 4 or 5, unevenly spaced (`f47`) | 6, all alike | 4, uneven |
| Signal mast above its foot | 21 to 22 m (`f111`) M | 21 m | 21 m |

Before the rebuild the heights were right; the breadth of the dome, the shape of the two ends and everything below the roof were wrong.

"Now" is from our own shapes (heights are the ones built, widths are set back to life) and from drawings on the photographs' sides.

## What was rebuilt, and what still differs

Done: two end pyramids with their peaks inside the tips, dark glass to the town and dull sheet behind; a flat dome set down in the roof with a dark band of windows; a deep white edge that hangs from four uneven peaks a side; dark glass with fine
bars, lit only under the dome; turf behind the coping; tan-pink granite on bare rock; the white pavilion with arches; mast with yard and stays. The swimming pool block is left out. Peaks, dome, edge and turf are in the middle and far levels.

Still different: the wall shows about 9 m where life shows 7, because the drawn hill rounds off below its edge. The bare rock is broken by drawn grass along the middle of the town side, where life has an unbroken face. The dome's
30 segments do not show as seams. The far side of each end is taken to be like the one end photographed. Whether the pavilion still stands was not checked.

For the ground's owner: the hill is right on top and falls away 4 m within 4 m of the mapped edge; the wall now stands 3.6 m outside that edge to meet it. If the top ran out 4 m further before falling, the wall could go back to the map.

Weight, near / middle / far triangles and packed KB on desktop / phone: 5,183 / 1,747 / 1,426 and 79.8 / 23.4 before, 5,371 / 1,863 / 1,620 and 90.5 / 27.2 now.

## Five things a local would know it by

1. The shallow white dome, wide and flat as a saucer, with a dark line of windows under its rim.
2. The sharp white tent peak at each end with its triangle of dark glass, standing apart from the dome with a deep dip between.
3. The white edge that hangs in curves from peak to peak like cloth.
4. The long level rampart of tan-pink granite with grass growing over the top.
5. The brown rock face and the trees between the fort and the backs of the town.

## Faults of the model before the rebuild

1. **The ends are horns, not peaks.** Ours sweeps up steadily over the last third of the roof and stops at a cut end, highest at the very tip. In life each end is its own pyramid: its peak stands in from the end, the roof drops from it on BOTH sides, and a wide triangle of dark glass faces outwards. In `f24` the southern peak is at .97 of the visible length and its glass runs on beyond it.
2. **The dome is 15 per cent too wide**, and its edge floats. It should sit down in the roof, the wave of the roof crossing in front of its window band.
3. **The rampart is twice as tall as it should look, and bare.** Put a turf bank about 3 m high on top, set back from the coping, so that the foot of the glass is hidden by grass.
4. **The rock face is missing on the town side.** Below the wall come about 16 m of bare brown and pink rock with trees at each end. Ours has a smooth olive bank.
5. The edge should be deeper, ribbed, matt white, with uneven spans; the windows between fine upright bars. By day the glass is dark: ours is striped cream and black, which reads as a fairground from the air.
6. The shell is matt and made of about 30 broad segments that show as faint seams.
7. Granite is tan to pinkish brown in large coursed blocks; ours is pale and smooth.
8. The small white building with arches let into the west rampart, and the covered way that ran down from it, show clearly in `f111` and `f47` (mapped as the old cable car station, 210685769). Not checked whether it still stands.

## Faults in the ground, for the ground's owner

1. The hill needs a flat top at 50 to 52 m under the whole outline and steep sides, as the surface heights show.
2. The west and north-west sides are bare rock with scrub, not grass. Grass belongs on the glacis at the south.

## The road tunnel's mouths

Modules `tools/regent_tunnel.py` and `tools/landmarks/sites/east_tunnel.py`. Looked at on 30 December 2026, nothing downloaded.

| Source | What it gives |
|---|---|
| <https://www.history.je/the-tunnel-is-opened-beneath-fort-regent> and <https://onthisdayinjersey.substack.com/p/fort-regent-tunnel-opens-for-traffic> | 830 ft (253 m) long, 29 ft (almost 9 m) wide, 22 ft (7 m) high; one bore with a lane each way; concrete lining; opened 25 February 1970; property cleared at both ends |
| OpenStreetMap, way 112342623 | The line, 213 m at the picture's plan scale of .85 (251 m of life), and the roads that meet it |
| gov.je, the tunnel's smoke test, 2025 | The panels inside had been taken down |

- **No photograph of either road portal was found.** The two Commons pictures named for a tunnel at the fort show the fort's own passages. So these are estimates: granite facing, the arch and its concrete surround, the lamps, the cuttings' length (26 m and 28 m) and splay, and the road's height at each face.
- The east face stands 4 m out from the mapped end, so that Rue de l'Est over it keeps its width.
- The bore is 8 m wide and 6.4 m high in the picture, a little under life, and is built 27 m deep behind each face with a dark end. Cars are drawn 22 m into it.
