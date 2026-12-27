# Elizabeth Castle, the Hermitage and its breakwater

Module `tools/landmarks/sites/east_elizabeth.py`, sites "Elizabeth Castle" (middle 3447, -5068) and "Hermitage Rock and breakwater" (middle 3805, -5043).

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
| <https://commons.wikimedia.org/wiki/File:Châté_Lîzabé_3.jpg> | bearing 28, 560 m, eye 4 m (M) | From the causeway at low water. Left to right: Hermitage rock, corner with sentry box, brick house over the gate, the big bastion of Fort Charles, keep, crag, western corner with sentry box |
| <https://commons.wikimedia.org/wiki/File:Elizabeth_Castle_(4856472883).jpg> | bearing 48, 600 m, eye 5 m (M) | From the town side. The same in mirror order: barracks at the left, keep, brick house, gate, Fort Charles |
| <https://commons.wikimedia.org/wiki/File:Châté_Lîzabé_Mai_2012.jpg> | bearing 0, 1,800 m, eye 6 m (M) | From West Park beach in evening light: the whole length, and the crag at its right end |
| <https://commons.wikimedia.org/wiki/File:Elizabeth_Castle_Jersey_2.jpg> | bearing 22, about 1,900 m, eye 60 m (M) | From a high point inland at high water. The best picture of the skyline and of the Hermitage rock |
| <https://commons.wikimedia.org/wiki/File:Elizabeth_Castle_in_front_of_Noirmont,_Isle_of_Jersey_(2006).jpg> | from the east, looking about 249 (M from the headland behind) | From high up in the harbour: barracks, Governor's house, keep, the harbour wall and its salients |
| <https://commons.wikimedia.org/wiki/File:Châté_Lîzabé_veu_du_baté.jpg> | from the east, looking about 270 (E) | From the harbour at sea level: the same faces, lower |
| <https://commons.wikimedia.org/wiki/File:Elizabeth_Castle_te_Jersey.JPG> | east (E) | Harbour side, near |
| <https://commons.wikimedia.org/wiki/File:Elizabeth_Castle.jpg> | north-east, long lens (E) | The keep, crag and brick house close to |
| <https://commons.wikimedia.org/wiki/File:Châté_Lîzabé_d'l'Hèrmitage_2009_c.jpg> | bearing about 150, from the Hermitage (E) | The Governor's house and the upper ward from the sea side |
| <https://commons.wikimedia.org/wiki/File:Elizabeth_Castle_-_Outer.jpg> | from the keep, looking north | The outer ward: track, grass, west wall |
| <https://commons.wikimedia.org/wiki/File:IMG_2481_overview_Elizabeth_Castle_august_2006.JPG> | from the keep, looking north-east | The same with the causeway |
| <https://commons.wikimedia.org/wiki/File:IMG_2482_View_on_Harbor_of_St_Helier_from_Elizabeth_Castle_august_2006.JPG> | from the upper ward, looking east | The barracks roofs, the guardhouse with its clock and the parade |
| <https://commons.wikimedia.org/wiki/File:IMG_2474_Elizabeth_Castle.JPG> | from the west wall, looking south | Crag, ward wall, keep and concrete tower in steps |
| <https://commons.wikimedia.org/wiki/File:Saint_Hélyi_Jèrri_Fête_dé_Noué_2013_11.jpg> | north, at night | Floodlights: strong yellow from the foot of the walls, the keep paler |
| <https://commons.wikimedia.org/wiki/File:Hèrmitage_Saint_Hélyi_bunker_Jèrri_2009.jpg> | from the castle, looking about 160 (E) | Hermitage rock with the chapel on its right shoulder, and the blockhouse |
| <https://commons.wikimedia.org/wiki/File:Le_Hermitage_de_St_Helier,_Elizabeth_Castle_-_geograph.ci_-_175.jpg> | the same side, nearer | The stair and the built-up flank |
| <https://commons.wikimedia.org/wiki/File:Heliers_House.jpg> | from the sea, south (E) | The rock from outside the breakwater |
| <https://commons.wikimedia.org/wiki/File:Bunker_Châté_Lîzabé_Jèrri_2009.jpg> | on the breakwater | The blockhouse |
| <https://commons.wikimedia.org/wiki/File:Châté_Lîzabé_d'l'Hèrmitage_2009.jpg> | from the Hermitage, looking back to the castle | The wide concrete roadway between them |
| <https://commons.wikimedia.org/wiki/File:View_of_Jersey_04.jpg> | from the sea, south-east (E) | The outer end of the breakwater, painted in stripes |
| <https://commons.wikimedia.org/wiki/File:Outgoing.jpg> | from the sea | The outer arm: battered dark stone, white rail, no parapet |

There is no photograph from the air among these: I found none that could be opened. `o12`, `o14` and `l13` are from the keep.

Draw ours from the same sides:

```
python tools/landmarks/overlay.py look "Elizabeth Castle" Hermitage --from 28,561,4 --wide 26 --size 1800x700 --save e12
python tools/landmarks/overlay.py look "Elizabeth Castle" Hermitage --from 48,594,5 --wide 32 --size 1800x700 --save e33
python tools/landmarks/overlay.py look "Elizabeth Castle" Hermitage --from 0,1800,6 --wide 12 --size 1800x700 --save e25
python tools/landmarks/overlay.py look "Elizabeth Castle" Hermitage --from 22,1000,45 --wide 26 --size 1800x700 --ground 300 --save e43
python tools/landmarks/overlay.py look "Elizabeth Castle" Hermitage --from 90,900,8 --wide 24 --size 1800x700 --save e28
```

(`e43` is drawn from half the distance because the drawn hill inland stands in the way beyond it.)

## The plan over the satellite picture and the heights

`python tools/landmarks/overlay.py plan "Elizabeth Castle" Hermitage`, picture in `out/overlay/`.

- The castle's outline sits on the islet to within one square of the picture (10 m). The fitted moves disagree between the tides (6 E 24 N at low water, 16 E 14 S at high), so no offset is resolved and none should be applied.
- The Hermitage and its breakwater fit at high water with a move of 2 m east and nothing north (M), which is inside the error.
- Surface heights are 8.2 m at the castle's middle against 6.9 m drawn. They are averaged over 30 m, so they cannot settle the height of the keep.
- At the Hermitage the drawn ground is at 0 m against a surface of 7.4 m.

## Where the buildings are

The camera fit names the buildings, and one of ours is the wrong one. **The brick officers' house stands on map outline 211387417 (real position 5217 E, 3367 S), not on 211387425.** With 211387417 the fit is within 7 pixels in two
pictures and 25 to 40 in the other two; with 211387425 it is 43 to 113 pixels out in all four (M). Ours has the brick on 211387425 and plain granite on 211387417.

The concrete tower comes out about 4 m west of where ours stands (4 to 5 m in three pictures from the north, M). The keep does not surround it: it runs about 30 m to the EAST of the tower as one long stepped mass (M, `e25` and `e43`).

## Ratios

| What | In life | Before the rebuild | Now |
|---|---|---|---|
| Keep, length seen from the north, against the concrete tower's width | 4.4 (130 to 29 px, `e25`) M | 1.7: a round drum 18.6 m across round the tower | 4.4 (`e25`) |
| Concrete tower, width | 8 to 8.5 m (M, `e12`, `e25`) | 9.9 m at its widest | 8.7 m |
| Crest of the keep's left end below the tower's top | 8 m (30 px at 3.66 px a metre, `e25`) M | 3.8 m, level all round | 7.8 m, in two steps |
| Highest natural rock below the tower's top | 8 to 9 m, right beside the keep (`e25`) M | about 15 m: all the rock is under the ward wall | 8.6 m, beside the tower |
| Tower's top above the outer wall's crest, against the castle's whole length | .080 (`e25`); .066 (`e12`) M | .068; .078. Not resolved, so leave the 35 m | .068; .073 |
| Brick house: eaves, ridge and stack tops | about 17, 20 and 22 m above the sea (M from the wall crest at 12.5 m, three pictures, give or take 1 m) | 13.6, 16.8 and about 18, on the wrong outline | 17, 20.2 and 22.2 m, on 211387417 |
| Long barracks: ridge above eaves | 5.7 m (`e43`) M | 3.6 m | 4.4 m |
| Long barracks: stacks above the ridge | 4 m (`e43`) M | about 1.5 m | 3.8 m |
| Long barracks: stacks | 8, in four pairs, over a double roof with two gables at each end | 7 single stacks on one ridge | 8 in four pairs, double roof |
| Second barracks block: stacks | 5 or 6 seen, tall, set in pairs (E) | 5 single, short | 6 in three pairs |
| Hermitage rock, height against width | .54 (60 to 112 px, `e43`) M; .74 from its foot (`h12`) | .30 | about .58 (`e43`); about .4 (`h12`, by eye) |
| Hermitage rock, top | 15 to 17 m above the sea (M, `e12`, `e43`) | 11.5 m | about 16 m at the crown |
| Chapel's ridge above the top of the rock | .10 of the rock's height (`h12`), hardly seen from afar | .50: the chapel stands clear on top | clear by its gable, about .2 (by eye) |
| Blockhouse beside the rock | about 5.6 m wide and 5 m high, corners rounded (M, by people) | none | 5.6 m wide, corners rounded |

"Now" is from our own shapes (heights are the ones built, widths are set back to life) and from drawings on the photographs' sides.

## What was rebuilt, and what still differs

Done: the keep in two steps running east from the round tower, on rock and grass that climb to its foot; the tooth of rock beside the tower; the red seaward end; paired stacks; the brick house on 211387417;
the bulky north bastion with its ring and flagstaff; domed sentry boxes; the gabled turret on the west wall; the Hermitage as a steep rock with the chapel on its shoulder, stair, blockhouse, broad deck, rails and
striped end. All the skyline is in the middle and far levels.

After the review of 27 December 2026: the Hermitage is several stacks of uneven height with ledges and upright joints, about 16 m at the highest, and the chapel, raised by .9 m, stands clear of them from the open sea; the stair stands on the phone too. In `h12` and from afar the chapel is hardly seen over the rock, so its clear gable is a choice for recognising the place, open to change. The castle's south face is one rock from end to end, laid over the drawn ground's.

Still different: the Hermitage rock is less steep than in `h12`; its crown was first raised to 17.6 m because, scaled by the people in `h12`, the chapel's ridge could stand well over the 12.7 m above the deck that ours has. That scale is loose, and the two pictures from afar give less. The walls are patched in three tones without the lichen and white streaks of life. Broken wall tops on the keep are few and plain. The drawn ground still shows a green apron where
the photographs show reef and shingle.

Weight, near / middle / far triangles and packed KB on desktop / phone: castle 6,082 / 2,848 / 2,253 and 108.2 / 43.3 before, 7,533 / 3,650 / 2,850 and 149.2 / 60.0 now; Hermitage 1,178 / 232 / 232 and 16.3 / 3.4 before, 1,999 / 420 / 416 and 27.0 / 6.4 now.

## Five things a local would know it by

1. The long level wall with the crag and keep heaped up at the seaward end, like a ship with its bridge aft.
2. The keep as a stepped heap of rough grey walls, highest at the round concrete tower with its slit, and the white mast.
3. The rows of tall chimneys standing up over the wall.
4. The red brick house with its slate roof and cluster of stacks above the gate, beside the blunt bastion of Fort Charles.
5. The Hermitage rock standing apart at the end of its causeway, steep as a tooth, with the tiny chapel on its shoulder.

## Faults of the model before the rebuild

Skyline first, as that is what shows from the air.

1. **The keep is a round drum in the middle of a level ring of wall.** It should be a long irregular mass running about 30 m east of the concrete tower, its top going up in three or four uneven steps towards the tower.
2. **A flat pale wall about 10 m high shuts the crag in on the north and west.** In life grass and rock run straight up to the foot of the keep on that side, a tooth of bare rock stands beside it almost to the keep's crest, and west of that comes a lower, long, plain ward wall. `e25`, `e43`.
3. **The Hermitage rock is a low mound** with the chapel standing on top. Raise it by 4 or 5 m, make its sides near upright, round its back, and set the chapel on the western shoulder with its ridge about a metre above the rock.
4. **The chimneys are stubs.** They need to be tall square stacks in pairs, about 4 m clear of the ridge, with pale pots.
5. **The brick house is on the wrong outline** and about 3 m low. Move the brick to 211387417, two full storeys over the wall, hipped slate roof, three stacks close together in the middle.
6. The Governor's house shows from the north as a tall red gable above the keep. In life the keep hides most of it from there, and only its western end and stack are seen, lower than the keep's crest. It belongs to the views from the sea side and the east.
7. The outer end of the breakwater is square and painted with upright black and white stripes, which is its mark from the sea (`b7`). The blockhouse is a plain concrete cube with rounded corners standing by the rock. Ours has neither.
8. Fort Charles: the bastion right of the gate is the bulkiest thing on the north front, blunt, battered and higher than the wall, with a second low ring and a flagpole on it. Ours is one flush bend in the wall with a thin disc.
9. The way from the castle to the Hermitage is a pale concrete road about 8 to 10 m wide with green rails on the harbour side and no parapet (`b1`, `h12`, E). Ours is about 4.5 m of deck behind a parapet.
10. Sentry boxes have white domed caps. Ours have pointed cones and are twice as wide against the wall as they should be (E).
11. Colour: grey-brown rubble streaked white below the crests, orange and yellow lichen at the foot, red-brown rock with a dark weed line. Ours is one pale pinkish grey, and the crag is grey-black.

## Faults in the ground, for the ground's owner

1. The drawn ground is a smooth green apron on every side, 30 to 60 m wide to the west and south. The low-water picture shows brown reef there and pink shingle and sand to the north and east; at high water only a narrow strip stays dry. Nothing green belongs outside the walls but tufts on the ledges.
2. A drawn lump up to about 5 m high lies round the outer end of the breakwater and to its west, with small islets near it. Neither tide's picture shows them.
3. At the Hermitage the ground is at 0 m where the rock should rise from; the rock's own foot has to go down below the sea.

## Not settled

No aerial photograph was found. The height of the concrete tower (35 m) is still an estimate. The bearings of `e28`, `u8`, `u9`, `u3`, `h5`, `b4` and `b7` are by eye. The date of the stripes at the breakwater's end was not checked.
