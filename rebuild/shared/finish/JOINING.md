# Joining the finish to the picture build

What was changed in `rebuild/picture` to use the four parts and why. **The two branches are joined** on `rebuild/joined`; the steps that did it are kept below as a record,
with what was done otherwise. The rules for a new object, further down, are the part to read before adding one.
The decisions here are the joining agents' own and open to change by anyone with a better reason.

## Decisions

1. **One sky.** The light's sky is made from the panorama the picture build already draws: radiance is whatever the new
   tone curve needs to be given to show the old picture's colour. The look is kept by construction, the opening gets its
   true range back, and nothing has to be marched twice.
2. **Levels.** The build's ground colours were tuned by eye under a light several times stronger than its sky gives. Those
   levels are kept through stated gains on the diffuse light (below).
3. **The old frame stays.** `rebuild/picture/frame.js` is untouched and `?finish=off` draws with it, so before and after come
   from one page. It is the plain last pass over the new light and materials, not the picture as it was before the join.
4. **Alpha** of a solid material is the share of its light that came from the sky. Where a material uses alpha for coverage
   (plants, the grass margin of the pavement) it stays coverage, and shade falls on all of its light. `JOIN` applies the share, once;
   the shade part is therefore given no colour.
5. **Lamps are laid on after the history.** A lamp far off is one pixel, and the history averages it away. Field lamps, town
   lamps and car lamps go into the scene `points`, handed to the frame as `lights` and drawn with the `LAST` blend. With
   `finish=off` they stay in the main scene with `OVER`.
6. **Hand-made streaks stay.** Lamps and flames leave no depth in the scene, so the reflection pass cannot find them.
7. **The normal level is the default** on a desktop. `?finish=high` asks for the other.
8. **Only the aprons reflect** (`wp.x >= 90` in the pavement's `MIRROR` branch, and a sphere of 270 m round their middle), seen from
   within 200 m of it. Nothing tall stands by the runway, where tracing cost 1.3 ms and changed at most two pixels in a thousand. The player's own
   aircraft never reflects: the picture holds its top while the water shows its belly.
9. **A reflection takes out the sky that the surface laid on, looked up the same way.** `frameSky(normal, mirror, roughness, footprint)` calls the
   light's `daySeen`. A rough surface sees the sky from nearer its normal; taking out the plain mirror direction took out too much and left the ground black.
10. **No automatic exposure.** It moved the whole frame a little, helped one view and hurt two. Wing, pipes and paint were put right at source.
11. **No surface set on the pavement.** Its painted page is as fine as the grain that shows. The sets stay on near land, rock, field walls, houses,
    landmarks and the aircraft.
12. **The glow** starts lower and is stronger (`from .75, strength .3`) than the frame's own setting, and green or blue light gives up to 45 per cent less of it.
13. **After a lost context nothing is drawn** until the sky, the sets, the land and the pavement are back (about four seconds on the test machine): the canvas is hidden and the
    page's dusk grey stands in.
14. **Shade goes out between 150 and 250 m above the ground.** Higher up it found only the joint of wing and body, a few pixels in a thousand for .3 to .7 ms.
15. **Floodlights have masts** (`buildMasts` in `lights.js`).

## Gains that stand in for light that is not there

The ground colours were tuned under the old, stronger light. These factors keep their level and are open to change:
| What | Gain | Where |
| --- | --- | --- |
| Concrete, and paint on it | 2.05, and 2.3 near the eye to 5.6 beyond 130 m, on the light and not the colour, and less close behind lit fires; the brightest water about 2.6 times the sky it mirrors, and up to 3.7 in its few lightest specks; the sky in the film 1.5, the same for the reflections | `ground.js` |
| Granite in the land, near roads | 1.6, 1.55 | `land.js` |
| Boulders | 2.1 | `models.js` |
| Field walls | 1.8 | `models.js` |
| Houses and landmarks | 1.1 | `town.js` |
| Harbour, flat and upright | about 2.1 and 2.8, a little warm | `town.js` |
| Aircraft | its own sum: `fill` at .80 and the two openings in the cloud at .72, times `1 + 1.05 (.35 + .75 up)`, three quarters greyed, and a broad sheen where painted; .66 of it above 850 m | `jet.js` |
| A falling bomb | .26 below to 2.9 above, on top of the aircraft's | `jet.js` |
| Airfield buildings and the lighthouse | up to 1.12 on upright faces, with the low sky mirrored at a glancing angle | `models.js` |
| Fire on the ground | 1.75 on a grey held softly under .027, whatever the colour of the paint | `ground.js` |
| Land with something growing on it | .76 near the eye, .60 there from 220 m up, to 1.22 beyond 2.6 km; .70 to 1.38 over broad patches | `land.js` |
| Paving in the land | 1.16 1.29 1.46 near the eye, .80 .88 .98 beyond 1.3 km | `land.js` |
| Grass blades | 2.75, leant warm by 1.12 1 .82 | `ground.js` |
| Cloud, from above and below | .73 .78 .81 and 1.16 1.32 1.46 | `clouds.js` |
| Foam | 1.0, 2.2 | `sea.js` |

If the ground is painted again under the new light they should go back to 1.

## How the merge into `rebuild/picture` was made

Made from `rebuild/picture` at d54e7bf and `feat/finish` at 0957099. The two branches part at 1b982c4.
Nine files conflicted: `glsl.js`, `ground.js`, `land.js`, `lights.js`, `main.js`, `models.js`, `sea.js`, `town.js` in `rebuild/picture`, and `tools/picture_shots.mjs`.
`clouds.js`, `stage.js` and `paving.js` merged by themselves; `blast.js` took one gain.

The rule throughout: **the picture branch owns colour, pattern and shape; this branch owns how light is added up, what alpha means and the order of the frame.**

1. In a clean worktree of `rebuild/picture`: `git merge --no-commit --no-ff feat/finish`. Take it as one merge. The commits here do not stand alone and
   should not be picked one by one.
2. `glsl.js`. Start from this branch's file. Bring over from theirs: `SHORE`, `GRANITE`, the second low layer in `airThrough`, and `daylight(n, side)` as
   `vec3 daylight(vec3 n,float side){return dayFall(n);}` so that anything still calling it runs (the light part already keeps direction).
   Drop their `sky` and `skyTexel` uniforms, their `skyAt` and `fill`; ours have the same names and arguments. Then run
   `grep -n "sky.value\|skyTexel" rebuild/picture/*.js`: nothing should be left but the backdrop's own.
3. `ground.js`, pavement. Take their whole `paving(...)` and slab pattern (`film`, `pool`, `mirror_`, `thread`, their paint brightened with distance).
   Keep from here, in this order after it: `matMean` and `matOver`; the wet normal; `daySplit` for how much is mirrored, with their `mirror_` in place of our `gloss` lanes;
   the `#ifdef MIRROR` branch with `yardside`; the two `dayLight` calls; `sent(c, lamp, wp)`. The paint gain (3.1 against 2.0) was set against our dimmer
   paint, so begin at 2.0 for both and compare the arrow and the bars at landing with their own picture. For the fire on the ground take their looser reheat, and
   keep from here that it goes into `lamp` (never `c`), its reach on the dry and the fade above the foot of the frame.
4. `ground.js`, grass: their count and shape, our last line and colour gain.
5. `land.js`. Take their colour, `GRANITE`, `SHORE` and near roads. Keep our block that starts `if(laid>.5&&d*pixel<.07)`, but leave out its granite case, since their
   shared granite now covers mounds and blocks alike. Lamps go into `lamp`, and the last line is `sent(c,lamp,wp)`. Keep `land.lost()`.
6. `models.js` and `jet.js`. Take their paint and shapes for the aircraft and the bomb (its lit top and dark belly) and put their base colour, roughness and pipe pattern through our `matOver`, `dayLight` and `sent`.
   Check the skin gain again at once: it was set for the old paint. For rocks take their `granite(...)` with `dayLight(colour, normal, ..., mix(.8,.3,wet), 0., 1.)`, and drop our
   joints and the granite set. Field walls stay as here.
7. `town.js`. Keep our `matAt`, `dayLight`, `sent` in both fragments. Add their street light (`lamplight(...)*luxBox.w*...`) to `glow`, not to `c`. Their `buildHarbour` is new and
   still ends in the old line: `daylight(...)` becomes `dayLight(...)`, the last line `sent(...)`, its lamps the second argument.
8. `sea.js`. One conflict, the foam: take theirs as it is, since `fill` is still there.
9. `lights.js`. Take their streak shape and end it with `glowing(shine(c*a))`. Keep `bulbs`, the `points` argument of the three lamp builders, `buildMasts`, and what
   `buildCars` and `buildBoats` return.
10. `main.js`. Take their loads (`buildHarbour`, `land.roads`, `land.shore`, `blasts`), camera lean and counts. Keep from here: the light and `sets` loaded before the first material, `Frame` or
    `PlainFrame`, `points` and `lit`, `finish.render({ scene, camera, air, shade, lights, dt, clock })`, `shaded`, the two `finish.add` calls for the player and the pavement, the `stirs` loop,
    `finish.cut()` wherever a view or sortie starts, and the lost-context handlers. `blasts.update` goes beside `jet.update`; `blasts.behind(view.depth)` stays in `air`. A round or blast already writes
    alpha, so the history sees it. Add `buildHarbour`'s boats, if they rock, to the `stirs` loop.
11. `tools/picture_shots.mjs`. The two sets of options do not overlap (`--rolls`, `--sortie` theirs; `--each`, `--strip`, `--trial`, `--rough`, `--no-float` ours). Keep both.
12. **Make the light's sky again.** Their `data/sky.webp` was marched again, and lighting that does not match the backdrop is the likeliest fault after the merge:
    `python tools/finish_light.py --painted rebuild/picture/data/sky.webp`, then `node tools/test_finish_light.mjs`.
    **Do this again whenever `data/sky.webp` changes**: it writes `sky.webp`, `sky_phone.webp`, `light.bin.gz` and `light.json` in the light part. Then look at the gains again.
13. Search for what neither side flags: `grep -n "gl_FragColor=vec4(air(" rebuild/picture/*.js` must find only plants, whose alpha is coverage, grass blades
    and the sea, which send nothing but sky light. Anything else solid must end in `sent(`, or shade and reflections will treat its lamps as sky.
14. Check, in this order: `node tools/picture_check.mjs glslang` (it fails without the compiler, since a broken shader would pass unseen); the four `node tools/test_finish_*.mjs`; `node tools/test_flight.mjs`;
    `python tools/picture_look.py --poses ramp,takeoff,landing` by eye; then a browser, which refuses GLSL that the other two accept:
    `node tools/picture_shots.mjs --check --poses ramp,takeoff,cloud,bomb,landing,coast-low,town-far,apron --rough`; `--check` also reads back what alpha means.
    After a change to a check, `node tools/picture_breaks.mjs glslang` and the same with `--browser` break the slice on purpose and must show the checks failing. Then `--trial` and `--fly 60 --hold 400` on the slowest card.
15. Compare with `out/finish/poses.jpg` and their last pictures. Look again at what is listed next.

### Done otherwise than the steps say

- Step 3: it says to begin at 2.0 for both concrete and paint; by comparison with the picture they came to 2.05 and 2.3. The gain goes on the light, after `dayLight`, never on the colour: at 3.3 on the colour most paint ran into the ceiling and lost its wear. The film's rough mirror and its low bright band are the picture's, over the light part's split of mirrored and scattered light.
- Step 6: field walls take the picture's stones and earth bank, with the finish's granite relief and light. They were to stay the finish's.
- Step 7: roofs keep the picture's wet sheen on top of `dayLight`.
- Step 9: `seen` in `lights.js` brings some lamps forward in depth. Neither branch had that; without it lamps were lost.
- The small clouds' factors are colours now, not plain numbers.

### What the join gave up

From the picture: the shade of the aircraft baked on to the pavement (contact shade does it, and the baked one is used only where the card cannot draw float targets), the wide orange flood
of the reheat on dry concrete, and the `side` argument of `daylight`, which is read and ignored.
From the finish: its joints on rock and its granite set on boulders and land (the shared `GRANITE` does both), gloss in lanes on the runway, the thinning of the water film by how high the grain stands,
its foam, the coursed field walls, the count and spread of its grass, its landing pose, its angle for the falling bomb, and the bands on its jet pipes, which looked like tape. Its mirror-flat pools stay on the aprons but not on the runway.

### What the review had left to the picture branch

The wet runway, the one granite for mounds and blocks, and clouds the colour of the deck are all in the joined picture.

## Rules for a new object

- Solid: `material({ surfaced: true, ... })`, light from `dayLight`, last line `gl_FragColor=sent(sky light, its own light, wp)`.
- A choice between two `Surface` values is an `if`, never `?:`. The offline compiler takes it and WebGL does not.
- `matAt` stops where a pixel is 4 to 16 cm wide, by surface. Past that it costs and shows nothing.
- Laid over the picture: the `OVER` or `GLOWING` blend, and alpha says how much of the pixel it covers.
- A lamp: into `points` with the `LAST` blend. `bulbs(scene, points, {...})` in `lights.js` gives the options for its material.
- Something that moves as a solid body: `finish.add(object, { moves: true })`. Something that moves inside its own shader: `{ stirs: true }`.
- Wet ground that should reflect: `finish.add(mesh, { surface, reach })`, and `surface` must hand over exactly the share of sky its first material laid on, gain and ceiling included. On the pavement both read `laid_`.
  Less, and sky shows through every reflected building; more, and the ground goes dark round them.
- What casts the aircraft's shade is baked from its shape at that moment, so `shade.cast` comes after it has been stood on its wheels. Baked with the legs hanging, it left a pale square of ground round each wheel.

## Still on the bridge

- Plants keep the light baked into their atlas, and shade falls on all of it.
- Grass blades, sea, cloud and spray take their light from the one sky but not from `dayLight`. The sea keeps its own mirror sum.
- The sea has no screen reflections. In flight cars and boats are blurred as if they stood still.
- In a banked turn the blur leaves a fine comb of lines along the trailing edge of the wing. It was there before the join and shows more now that the aircraft is lighter.
- Lamps leave no depth, so the wet ground shows lit windows and hangars but not runway lamps, apart from the streaks drawn by hand.

## Switches

`?finish=off|phone|normal|high` and `?off=light,materials,shade,reflect,temporal,blur,bloom`; the same names in `slice.set({...})`.
`tools/picture_shots.mjs --each` photographs them, `--strip` writes frames that follow one another, `--trial` times them, `--rough` changes the size and loses the context
and reads every frame from the moment it is back, `--no-float` hides full float targets.
`light` turns off its reflections only.

## Cost

### Joined

GTX 1660, 1920 x 1080 for the full parts and 1266 x 585 for the phone's, milliseconds, median / 95th percentile, flights median / 95th / 99th. Full parts at 0b50136;
phone parts and the finish's share before the last changes to levels, which alter numbers in the shader and next to no work.

| Pose | Joined | The finish's branch | Phone parts | The finish: all parts on less all off |
| --- | --- | --- | --- | --- |
| ramp | 13.1 / 13.6 | 11.7 / 12.2 | 7.8 / 10 | 3.2 |
| takeoff | 15.2 / 19.6 | 13.1 / 13.6 | 8.6 / 9.3 | 3.8 |
| cloud | 13.5 / 14.5 | 13.4 / 14.3 | 6.4 / 10.7 | 1.6 |
| bomb | 9.9 / 10.5 | 9.1 / 9.7 | 8.1 / 8.8 | 1.7 |
| landing | 12.4 / 12.9 | 10.7 / 11.2 | 7.2 / 10 | 3.2 |
| coast-low | 14.5 / 15.3 | 11.5 / 12.1 | 8.6 / 9.4 | 2.6 |
| town-far | 9.9 / 10.3 | 12.2 / 12.7 | 8.2 / 8.9 | 1.5 |

| Flight, 3,600 frames | Joined | The finish's branch | The picture before the join | Phone parts |
| --- | --- | --- | --- | --- |
| plain | 11.9 / 15.4 / 18.9, 117 over 16 | 10.7 / 13.0 / 17.4, 46 over 16 | 9.5 / 12.2 / 15.6, 33 over 16 | 8.2 / 11.8 / 15.4, 28 over 16 |
| hard | 11.4 / 24.1 / 27.3, 588 over 16 | 10.4 / 25.5 / 29.8, 425 over 16 | 9.4 / 21.6 / 25.2, 388 over 16 | 8.4 / 11.8 / 15.7, 33 over 16 |

| Seven poses | Full parts | Phone parts |
| --- | --- | --- |
| Triangles | 711k to 3,568k | 292k to 1,499k |
| Draw calls | 216 to 309 | 131 to 192 |
| Textures at most | 1,077 MB, at coast-low and town-far | 241 MB |
| Received by the first frame, the page's count | 13.4 MB | 14.4 MB |
| Sent when every part is ready | 23.2 MB | 19.1 MB |

The finish keeps to its 4 ms in every pose; its dearest is take-off. Over 16 ms at the 95th percentile: takeoff (19.6 ms), the hard flight (24.1 ms). The first sixth of the hard flight is inside a cloud bank, at a median of 21.1 ms, and most of that is the walk through the cloud: it was 18.2 before the join.
The joined picture is dearer than either side alone. With every part of the finish off in the same trials it takes 10.2 ms on the ramp and 12.3 over the low coast, against 8.7 and 9.4
on the finish's branch, whose land, rock and grass were plainer. What to try first is in `clouds.js`, then blur at take-off and landing (about 1 ms).
The first frame is over its 12 MB limit now: 13.4 MB on the full parts and 14.4 MB on the phone's, against 10.3 and 11.2 before. The light's sky and the surface sets are the difference.

Timed again at b1ac833, in one job with the picture as it was before the join (d54e7bf), 400 frames held, median / 95th percentile:

| Pose | Joined | The picture before the join |
| --- | --- | --- |
| ramp | 13.1 / 13.6 | 9.5 / 10.1 |
| takeoff | 15.4 / 19.3, 109 over 16 | 11.4 / 12.0 |
| cloud | 13.6 / 15.4 | 11.4 / 11.7 |
| bomb | 10.0 / 10.5 | 8.8 / 9.2 |
| landing | 12.3 / 12.9 | 9.3 / 9.8 |
| apron | 13.7 / 14.3 | no such pose |
| coast-low | 14.4 / 15.8 | 12.0 / 12.5 |
| town-far | 9.9 / 10.5 | 8.7 / 9.2 |

Flights: plain 12.0 / 15.6 against 9.4 / 12.2, hard 11.5 / 24.4 against 9.4 / 21.6. In the short flown trials with all parts on, at an earlier state, take-off (21.6),
coast-low (19.5), landing (17.2) and cloud (16.3) were over 16 at the 95th percentile. In the slow frames at take-off every kind of drawing call takes two to three times as long as
usual (`--probe takeoff`), so no single object or pass is behind them; the cause is not known.

Still open: far reflections on the aprons break into dark flecks, where rays that meet a building stand beside rays that miss it. Widening the gather does not cure it.

### With the fourth pass's clouds, ground and sky

GTX 1660, one job with the joined picture before them (55c9e0a), 400 frames held, median / 95th percentile, milliseconds. Phone parts at 1266 x 585.

| Pose | Now | Joined before | Phone parts now |
| --- | --- | --- | --- |
| ramp | 12.2 / 12.8 | 13.2 / 13.7 | 7.2 / 10.1 |
| takeoff | 13.9 / 14.7, 7 over 16 | 15.3 / 19, 101 over 16 | 7.7 / 10 |
| cloud | 12.9 / 13.5 | 13.6 / 15.5, 8 over 16 | 6.1 / 10.4 |
| bomb | 9.4 / 10 | 10 / 10.6 | 7.6 / 8.5 |
| landing | 11.5 / 12 | 12.4 / 13 | 6.8 / 9.8 |
| apron | 12.3 / 12.9 | 13.8 / 14.4 | 7.1 / 9.7 |
| landing-old | 10.8 / 11.3 | 12.1 / 12.7 | 8.7 / 9.5 |
| coast-low | 13.1 / 13.6 | 14.5 / 17.2, 23 over 16 | 7.7 / 10.3 |
| town-far | 9.2 / 9.6 | 9.9 / 10.4 | 5.6 / 9 |

| Flight, 3,600 frames, median / 95th / 99th | Now | Joined before | Phone parts now |
| --- | --- | --- | --- |
| plain | 10.9 / 14.4 / 18.1, 64 over 16 | 12 / 15.7 / 19.5, 135 over 16 | 8.4 / 12.3 / 14.9, 27 over 16 |
| hard | 10.4 / 22.9 / 26.5, 416 over 16 | 11.4 / 24.2 / 27.9, 579 over 16 | 8.2 / 11.6 / 15.3, 33 over 16 |

Every pose held still is inside 16 ms at the 95th percentile, take-off included. The hard flight is not: its first sixth, inside the bank, has a median of 19 ms.
The page's own count of the first frame was 12.6 MB in one run and 6.7 in the next, and why is not known; the server had sent 17.5 MB in the first of them.

### With the new aircraft, its engines and the fifth pass on the scene

Where the two met, and which way it went:

- The reheat's light on the runway follows the runway's new water: it gathers in the fibres and torn patches, on the same drawn aircraft and the same spray.
  Paint and dry concrete share a lower ceiling for it, so no dash of the centre line stands out.
- The glow in cloud reads the cloud's thickness between cells. Its strength used to jump from one frame to the next. It adds nothing to what the shader does.
- The light held back from the bloom on the aircraft, the shade under the wheels and the spray needed no change. The phone level keeps no record of the
  aircraft's pixels, so a little bloom still reaches the outside of the petals there.

Against the merge before these passes (b8ece5d), one job on the GTX 1660, 300 frames held, median / 95th percentile in ms. The phone level is on the same card
at 1266 x 585, not on a phone.

| View | Before | Again | After | Again | Phone level before | Phone level after |
| --- | --- | --- | --- | --- | --- | --- |
| ramp | 12.6 / 13.2 | 12.6 / 13.1 | 12.6 / 13.2 | 13.3 / 13.9 | 7.4 / 10.2 | 7.1 / 9.9 |
| takeoff | 14.4 / 18.0 | 14.2 / 15.0 | 14.4 / 17.2 | 14.4 / 16.7 | 8.1 / 9.6 | 7.9 / 8.8 |
| cloud | 13.1 / 13.6 | 13.1 / 13.8 | 13.4 / 14.0 | 13.4 / 14.3 | 6.3 / 7.5 | 7.9 / 8.6 |
| bomb | 9.8 / 10.6 | 9.8 / 10.5 | 9.8 / 10.4 | 9.8 / 10.4 | 8.3 / 9.0 | 7.9 / 8.7 |
| landing | 12.3 / 12.9 | 12.3 / 12.8 | 12.5 / 13.1 | 12.2 / 12.8 | 7.1 / 9.8 | 7.0 / 9.6 |
| apron | 12.6 / 13.1 | 12.6 / 13.3 | 12.4 / 13.0 | 12.4 / 13.0 | 7.2 / 9.8 | 7.0 / 9.8 |
| coast-low | 13.4 / 14.0 | 13.4 / 13.8 | 13.5 / 14.0 | 13.6 / 14.3 | 7.9 / 9.0 | 7.7 / 10.2 |
| town-far | 9.3 / 9.8 | 9.3 / 9.9 | 9.2 / 9.8 | 9.3 / 9.8 | 7.9 / 8.6 | 8.0 / 8.6 |
| plain flight | 11.1 / 14.6 | not run | 11.3 / 14.7 | not run | 8.3 / 12.2 | 8.4 / 12.2 |
| hard flight | 10.4 / 22.6 | not run | 10.5 / 20.4 | not run | 8.2 / 11.6 | 8.1 / 11.6 |

Take-off is still over 16 ms at the 95th percentile, as it was before, and its figure swings from 15.0 to 18.0 for the same build. The cloud view costs 0.3 ms more
at the median, and 1.6 more at the phone level. The hard flight is 2.2 ms better at the 95th percentile, though more of its frames pass 16 ms (536 of 3,600 against 475).
A desktop page has fetched 18.4 MB by its first frame against 17.4, and a phone page 16.2 against 16.4.

### After the check of the whole

b8ece5d against `babbc1e`, one job on the GTX 1660, 300 frames held, median / 95th percentile in ms.

| View | Before | After | Phone level before | Phone level after |
| --- | --- | --- | --- | --- |
| ramp | 13.0 / 13.5 | 12.8 / 13.3 | 7.4 / 10.0 | 7.4 / 10.0 |
| takeoff | 14.3 / 17.5 | 14.5 / 16.9 | 7.8 / 9.0 | 8.0 / 8.9 |
| cloud | 13.1 / 13.7 | 13.5 / 15.0 | 5.9 / 10.3 | 8.1 / 8.8 |
| bomb | 9.8 / 10.4 | 10.1 / 10.7 | 8.1 / 8.9 | 8.1 / 8.8 |
| landing | 12.5 / 13.0 | 12.6 / 13.1 | 7.0 / 9.7 | 7.2 / 9.8 |
| apron | 12.6 / 13.3 | 12.5 / 13.0 | 7.2 / 9.9 | 7.1 / 9.6 |
| coast-low | 13.4 / 13.8 | 13.8 / 14.3 | 7.8 / 8.9 | 8.0 / 9.2 |
| town-far | 9.3 / 9.8 | 9.2 / 9.7 | 7.9 / 8.6 | 8.0 / 8.6 |
| plain flight | 11.2 / 14.6 | 11.3 / 15.1 | 8.4 / 12.1 | 8.4 / 12.0 |
| hard flight | 10.4 / 22.8 | 10.6 / 20.1 | 8.2 / 11.7 | 8.2 / 11.6 |

Take-off, the two builds turn and turn about: 95th percentile 17.5, 16.8, 15.9, 16.9 before and 16.9, 15.6, 17.2, 15.9 after, so no loss. The cloud view did lose: 13.7 to 13.8 before,
14.9 to 15.7 after in the same four runs.

The held take-off view without one thing at a time, three rounds (`--parts takeoff`): whole 14.4 to 14.5 / 17.3 to 18.0; no spray 12.8 to 12.9 / 13.4 to 13.5; no fire on the ground
13.6 / 14.0 to 14.1; no flames 14.3 / 15.2 to 17.1; no haze 14.5 / 17.4 to 17.6. The long frames come when the whole frame passes about 14 ms, and the spray is the dearest part of it.

### With the game on it

The poses page at `dd9c034` (the head of `rebuild/whole`) and at `693ff34` (`rebuild/game`), one job on the GTX 1660, 300 frames held, median / 95th percentile in ms.
The game page's own parts, its screens and its fight, are not on this page: they are below and in `PLAN.md`.

| View | `rebuild/whole` | `rebuild/game` | Phone level, whole | Phone level, game |
| --- | --- | --- | --- | --- |
| ramp | 12.7 / 13.3 | 12.9 / 13.6 | 7.3 / 9.9 | 7.4 / 10 |
| takeoff | 14.5 / 17 | 14.1 / 15.1 | 7.9 / 9.3 | 7.9 / 9.5 |
| cloud | 13.4 / 14.3 | 13.6 / 14.8 | 8.1 / 8.8 | 8 / 8.6 |
| bomb | 10 / 10.6 | 10 / 10.6 | 8 / 8.7 | 8 / 8.7 |
| landing | 12.4 / 13 | 12.5 / 13.1 | 7.2 / 10.1 | 7.2 / 10 |
| apron | 12.5 / 13.1 | 12.5 / 13 | 7.1 / 10 | 7.1 / 9.7 |
| coast-low | 13.7 / 14.2 | 13.8 / 14.2 | 8 / 9.1 | 8 / 9.1 |
| town-far | 9.2 / 9.7 | 9.2 / 9.8 | 7.9 / 8.5 | 8.1 / 8.6 |

Take-off alone, the two builds turn and turn about, four rounds each: 14.3 to 14.5 / 17.0 to 17.6 before, 14.0 / 14.8 to 16.2 after. The spray costs 1.1 ms where it cost 1.5: it is walked only where there can be mist, and air with none in it
is left early. The fire on the ground still costs 0.9 and was left as it is; the spray and the fire are still what takes the frame past 14 ms. Everything else is within what two runs of one build differ by, and the phone level gains nothing.

The fight, on the game's own page in the same job: the MiG's kill in the hit camera, shown and hidden by turns.

| | 1600 x 900, with and without | Phone level, 1266 x 585 |
| --- | --- | --- |
| 0.25 s after the hit | 7.5 / 8.3 and 6.8 / 7.3 | 4.3 / 4.8 and 3.8 / 4.3 |
| 1.4 s after | 7.3 / 7.8 and 6.8 / 7.1 | 3.9 / 4.2 and 3.4 / 4.0 |

### On the finish's own branch, before the join

GTX 1660, 1920 x 1080, milliseconds for a frame: median / 95th percentile of 400 frames held in each pose. "Off" is `finish=off`: the new light and
materials with the plain last pass. The last two columns come from trials at the normal level that switch parts between short runs of frames.
Normal was timed at b8b5510, the last commit that changes code; high at 8085e74, before the last change to the join of reflections; off and phone at 1407472, before the shade went out with height.

| Pose | Off | Normal | High | Phone | The finish: all parts on less all off | Trial with all on, median / 95th |
| --- | --- | --- | --- | --- | --- | --- |
| ramp | 9.4 / 9.9 | 11.7 / 12.2 | 12.0 / 12.5 | 8.9 / 9.4 | 3.1 | 11.8 / 12.6 |
| takeoff | 10.7 / 11.4 | 13.1 / 13.6 | 13.4 / 13.9 | 10.1 / 10.6 | 3.5 | 13.3 / 17.6 |
| cloud | 11.4 / 12.0 | 13.4 / 14.3 | 13.4 / 14.1 | 8.9 / 9.5 | 1.7 | 13.6 / 15.8 |
| bomb | 8.3 / 8.9 | 9.1 / 9.7 | 9.1 / 9.7 | 7.8 / 8.6 | 1.6 | 9.4 / 10.1 |
| landing | 9.1 / 9.7 | 10.7 / 11.2 | 10.9 / 11.5 | 8.6 / 9.1 | 3.0 | 11.2 / 13.2 |
| coast-low | 9.5 / 10.0 | 11.5 / 12.1 | 11.7 / 12.1 | 8.9 / 9.3 | 2.5 | 11.9 / 13.3 |
| town-far | 10.5 / 10.9 | 12.2 / 12.7 | 12.3 / 12.8 | 8.5 / 9.0 | 1.3 | 11.4 / 12.5 |

| Flight, 3,600 frames | Off | Normal | High | Phone |
| --- | --- | --- | --- | --- |
| plain | 9.1 / 11.0 / 13.7, 24 over 16 | 10.7 / 13.0 / 17.4, 46 over 16 | 10.8 / 13.1 / 17.2, 51 over 16 | 8.7 / 11.8 / 14.0, 33 over 16 |
| hard | 9.0 / 22.9 / 27.5, 367 over 16 | 10.4 / 25.5 / 29.8, 425 over 16 | 10.5 / 25.4 / 30.2, 422 over 16 | 8.7 / 15.1 / 19.2, 107 over 16 |

| Dearer by | light | materials | shade | reflect | temporal | blur | bloom |
| --- | --- | --- | --- | --- | --- | --- | --- |
| ramp | 0.2 | 0.5 | 0.9 | -0.1 | 0.8 | 0.2 | 0.2 |
| takeoff | 0.2 | 0.5 | 0.9 | 0.0 | 0.7 | 1.0 | 0.3 |
| cloud | 0.0 | 0.1 | 0.1 | 0.0 | 0.8 | 0.6 | 0.4 |
| bomb | 0.0 | 0.1 | 0.1 | 0.0 | 0.6 | 0.7 | 0.3 |
| landing | 0.1 | 0.3 | 0.8 | -0.1 | 0.6 | 0.9 | 0.2 |
| coast-low | 0.0 | 0.3 | 0.5 | -0.0 | 0.6 | 0.8 | 0.3 |
| town-far | 0.0 | -0.0 | -0.0 | -0.0 | 0.5 | 0.3 | 0.2 |

The last table is the frame with a part less the frame without it, at the normal level; a tenth or two either way is noise. Flights are median / 95th / 99th.
Allowed: 4 ms for the finish and 16 ms for the build at the 95th percentile.

The finish keeps to 4 ms in every pose, and the build to 16 ms at the 95th percentile in every pose held still. Still over 16: the take-off trial, whose runs of
frames are short and follow a change of parts, and the hard flight at the normal and high levels.
The hard flight's first sixth runs inside the cloud bank, where the walk through the cloud alone takes the frame past 16 with the finish off as well
(medians of the six legs: off 19.8, 8.8, 9.6, 8.5, 8.9, 9.7; normal 21.8, 9.8, 11.7, 9.8, 10.2, 11.3). The finish adds 2 to 3 ms to that. It has to be put right in `clouds.js`, or the limit restated for thick cloud.

After the fourth pass on the runway, views and aircraft, against the merge before it (641656b), one job on the GTX 1660, 300 frames held,
median / 95th percentile. The landing, ramp and bomb views were framed anew, so those three do not compare like for like.

| View | Before | After |
| --- | --- | --- |
| ramp | 12.2 / 12.8 | 12.4 / 13.0 |
| takeoff | 14.0 / 14.6 | 14.2 / 15.5 |
| cloud | 12.9 / 13.5 | 12.9 / 13.5 |
| bomb | 9.3 / 9.9 | 9.4 / 10.0 |
| landing | 11.5 / 12.1 | 11.9 / 12.5 |
| apron | 12.3 / 12.9 | 12.4 / 12.9 |
| coast-low | 13.1 / 13.7 | 13.0 / 13.6 |
| town-far | 9.2 / 9.8 | 9.2 / 9.6 |
| plain flight | 10.9 / 14.2 | 10.9 / 14.3 |
| hard flight | 10.3 / 22.8 | 10.3 / 22.6 |

After the fourth pass on the land, the sky and the light in the cloud, against the runway pass before it (a52c374), one job on the GTX 1660, 300 frames held,
median / 95th percentile. The last column is the phone level on the same card, not a phone.

| View | Before | After | Phone level |
| --- | --- | --- | --- |
| ramp | 12.6 / 13.2 | 12.6 / 13.2 | 9.3 / 10.2 |
| takeoff | 14.2 / 15.0 | 14.4 / 16.9 | 10.7 / 11.4 |
| cloud | 13.0 / 13.5 | 13.1 / 13.7 | 8.3 / 8.8 |
| bomb | 9.5 / 10.1 | 9.8 / 10.4 | 7.8 / 8.6 |
| landing | 12.0 / 12.6 | 12.2 / 12.7 | 8.9 / 9.5 |
| apron | 12.3 / 13.1 | 12.6 / 13.2 | 9.0 / 9.6 |
| coast-low | 13.0 / 13.6 | 13.4 / 14.0 | 9.1 / 9.7 |
| town-far | 9.2 / 9.7 | 9.3 / 9.9 | 7.7 / 8.4 |
| plain flight | 10.9 / 14.3 | 11.2 / 14.5 | not run |
| hard flight | 10.3 / 22.7 | 10.4 / 22.7 | not run |

Take-off is over 16 ms at the 95th percentile: 18 frames of 300 against 8. An earlier job that day gave 16.5 against 14.8, so it is not chance. Its median hardly
moved, and what makes the long frames has not been found. The hard flight is as it was.
