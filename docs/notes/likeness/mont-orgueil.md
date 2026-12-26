# Mont Orgueil and Gorey Pier

Module `tools/landmarks/sites/east_orgueil.py`, sites "Mont Orgueil" (middle 2176, -11854) and "Gorey Pier" (middle 2327, -11708).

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
| <https://commons.wikimedia.org/wiki/File:Gorey_and_Mount_Orgueil_from_the_south.jpg> | bearing 263, about 640 m, eye 5 m (M) | From the west across the harbour: the whole pile over the painted houses |
| <https://commons.wikimedia.org/wiki/File:Mont_Orgueil_in_June_2014.JPG> | bearing about 250, 900 m (E) | The same from further along the beach |
| <https://commons.wikimedia.org/wiki/File:Lé_Vièr_Châté_Septembre_2009.jpg> | bearing 233, about 300 m or more (M) | From the south-west: the great windowed front, the lower walls and the houses |
| <https://commons.wikimedia.org/wiki/File:Mont_Orgueil_from_pier.jpg> | bearing 218, about 300 m (M) | From the pier: the front close to |
| <https://commons.wikimedia.org/wiki/File:Mont_orgueil.JPG> | bearing 214, 335 m, eye 5 m (M) | From beyond the pier head at low water, evening sun: rock, walls and shore. The best single picture |
| <https://commons.wikimedia.org/wiki/File:Lé_Vièr_Châté,_Saint_Martîn,_Jèrri_1.jpg> | bearing 9, 465 m, eye 25 m (M) | From the land to the north: the plain wall of the Grand Battery |
| <https://commons.wikimedia.org/wiki/File:Lé_Vièr_Châté,_Saint_Martîn,_Jèrri_8.jpg> | bearing 280, 150 m or more, from below (M) | From the harbour side: rock under the walls |
| <https://commons.wikimedia.org/wiki/File:Mont_Orgueil_with_flags.jpg> | bearing about 270, from the quay (E) | The same with the houses |
| <https://commons.wikimedia.org/wiki/File:Jersey_-_Mont_Orgueil_01.jpg> | from high ground to the north-west (E) | From above, with the houses, pier and sea behind. The nearest to a view from the air |
| <https://commons.wikimedia.org/wiki/File:Mont_Orgueil_Castle_over_Gorey_Harbour.jpg> | from high ground to the north-west, far (E) | Castle, harbour and pier in their places |
| <https://commons.wikimedia.org/wiki/File:Mont_Orgueil_keep.jpg> | from the outer ward, south (E) | Keep, slender turret, square tower; windows |
| <https://commons.wikimedia.org/wiki/File:La_caûchie_d'Gouôrray_Jèrri.jpg> | from the castle, looking south-west (E) | The pier: sea wall, bend, head |
| <https://commons.wikimedia.org/wiki/File:La_caûchie_d'Gouôrray_du_Vièr_Châté_Jèrri.jpg> | from the castle, looking south-south-west (E) | The same, with the root and the roofs below |
| <https://commons.wikimedia.org/wiki/File:Gorey_Pier_-_geograph.ci_-_40.jpg> | on the pier, looking to the head | Low water: weed and rock on the sea side |
| <https://commons.wikimedia.org/wiki/File:Jersey-gorey.jpg> | at the pier head | White cabin over a brown stone store, white lattice light with a red lamp, mast |
| <https://commons.wikimedia.org/wiki/File:Gorey_Pier,_Jersey.JPG> | from the castle, over the quay | The backs and roofs of the row of houses |

No photograph from an aircraft could be opened.

```
python tools/landmarks/overlay.py look "Mont Orgueil" --from 263,640,8 --to 2176,-11854,32 --ground 150 --wide 22 --size 1800x1000 --save m19
python tools/landmarks/overlay.py look "Mont Orgueil" --from 217,335,20 --to 2176,-11854,32 --ground 150 --wide 38 --size 1800x1000 --save m128
python tools/landmarks/overlay.py look "Mont Orgueil" --from 9,465,25 --to 2176,-11854,42 --ground 120 --wide 18 --size 1800x1000 --save m75
python tools/landmarks/overlay.py look "Mont Orgueil" --from 280,200,15 --to 2176,-11854,36 --ground 110 --wide 40 --size 1800x900 --save m82
python tools/landmarks/overlay.py look "Gorey Pier" --from 20,330,45 --ground 260 --wide 50 --size 1500x700 --save g42
```

(`--ground` is kept short because the drawn hill stands higher than these cameras.)

## The plan over the satellite picture and the heights

`python tools/landmarks/overlay.py plan "Mont Orgueil" "Gorey Pier"`, picture in `out/overlay/`.

- The castle's fit runs against its search limit or changes with the tide, so no offset is resolved; by eye it is within a square.
- The pier fits at high water with a move of 4 m east and 2 m north (M), inside the error. Leave it.
- Surface heights reach 48 m over the castle (averaged over 30 m) and 34.3 m at the site's middle. **The drawn ground there is 14.3 m.** The real hill is a separate crag with a saddle behind it; the drawn ground climbs steadily inland to 40 m and leaves the castle standing on its lower slope.

## Ratios

| What | In life | Ours now |
|---|---|---|
| Keep's crest above the lowest round tower on the south wall, against the castle's whole length | .265 (`m19`) M | .286 |
| The same from the south-west, for the same lens | .124 (`m128`) M | .114 |
| Grand Battery's crest below the keep's, against its width | .17 (`m75`); .077 of the length (`m19`) M | .19; .073 |
| Keep and hall front, width against the whole length | .40 (`m19`), .48 (`m128`) M | .42, .45 |
| Keep front: height of clear wall against its width | .53 (`m128`): about 25 m of wall. M | .37: 125 to 340 px, cut across by a lower block |
| Lower wall under the front, height seen against the whole length | .06 (`m19`), .08 (`m128`) M | .17, .12 |
| First to last of the three round heads on the keep | about 23 m (`m112`) M | 18 m |
| Windows in the south-west front | about 14 in four rows, small, white-edged (`m112`) | 2 |
| Levels in the keep's skyline from the north | three: round end highest, then a step of about 2.5 m, then another of 2 m (`m75`) M | one |
| North-east bastion's top below the battery's | 7 m (`m75`) M | 7 m |

The heights already hold to within about 10 per cent. It is the shapes that are wrong.

## Five things a local would know it by

1. The tall blunt front of the keep, rounded at its left end like a ship's bow, standing clear above everything.
2. The three round turret heads on the roof, the right-hand one a slender stair tower rising from far down the wall, and the square tower beyond.
3. Wall above wall above wall stepping down to the right, to a small round tower over the sea.
4. Bare pinkish rock breaking out between the walls, and bushes and grass on the landward slopes.
5. The row of painted houses along the quay at its foot, and the pier's long arm.

## Faults in the model, worst first

1. **The front has no face.** From the south and west ours shows a blank wall with a second blank block set before it and a wavy line where they cross. It should be one tall plane: smooth and rounded at the west end, then the long flat part with four rows of small windows, then the slender round turret and the square tower. `m128`, `m112`, `m115`.
2. **The keep is a ring of flat facets with even battlements, like a toy.** Its west end is a true half round. Its top is broken into three levels. Merlons are few, wide and worn; most crests from the south are plain.
3. **The crag does not show.** In life rock breaks out in pale pinkish grey faces between the lower wall and the middle ward, under the square tower, and down the whole eastern side. Ours has a dark collar under the battery only, and there the photographs show a green bank with bushes up to the wall's foot.
4. **The lower wall is 1.5 to 3 times too tall** on the west and south, and too regular: a continuous battlemented band. In life it is low, plain, broken by rock, and climbs and drops with the ground. Bring its foot up, not its crest down.
5. **The middle ward is missing its layers** seen from the south-west: the ruined tower with the bell gable at the left, the long plain wall under the keep with a strip of grass above it, the garden with its low walls, the small red-roofed house.
6. The bell gable on the battery (a small open arch with a point) stands on the skyline in every view from the west and south. Ours has none.
7. The stray building at the foot is probably the pair of red-roofed boxes in the outer wall's lower corner. In life there is a long low red-tiled roof just inside the wall there and a two-storey house above it, both half hidden.
8. Colour: grey-brown to pinkish rubble, white streaks down the north wall, paler dressed work on the square tower. Ours is one even pink.
9. The two flagpoles are right: one on the battery's west corner, one on the keep.

### Gorey Pier

1. The sea wall is the thing seen: tall, slightly battered, warm brown, with no pale coping line, its top level from root to bend. Ours has a bright line along both edges and slopes.
2. The head's cabin needs its storeys told apart: brown stone below with dark red doors, white cabin above with a flat overhanging roof and a railed walk, and beside it a separate white lattice, about as high as the cabin's roof, with a red lamp (`g39`).
3. A tall crane stands on the roadway just before the bend (`g18`, `g42`). It is on the skyline from the sea. Not dated, so check before adding it.
4. The row of houses along the quay is a mark of the place. I did not check whether the page draws it as part of the town: if it does not, this is a larger loss than anything else about the pier. They are three and four storeys, slate roofs, dormers, tall stacks, each front its own pale colour.

## Faults in the ground, for the ground's owner

1. The crag: the ground should rise to about 30 m under the castle and fall behind it to a saddle before the hill inland. At present the land side stands higher than the castle's lower walls and hides them from the north and west.
2. The false ledge up to 5 m high at the pier head, and the bumps that break through along the pier. Neither tide's picture shows them. In life there is sand on the harbour side, dry at low water, and a strip of weedy rock on the sea side near the root (`g18`, `g42`).
3. Real rock belongs at the castle's eastern and southern foot: a low jagged shore, red-brown, with shingle between (`m128`).

## Not settled

The heights of the keep (59 m) and battery (47.5 m) are still estimates; the pictures agree with them to about 10 per cent. Where the third round head stands on the roof is about 5 m further south-east than the map's small circle (M, four pictures), which may be the map's doing.
