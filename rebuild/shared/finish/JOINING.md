# Joining the finish to the picture build

What was changed in `rebuild/picture` to use the four parts, why, and how to bring it into a branch that is still moving.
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
rocks 2.5, field walls 1.7, houses 1.1, grass blades 1.8, small clouds .78 above and 1.4 below, concrete 2.0 and paint on it 3.1 (`matOver` in `ground.js`),
aircraft skin `1 + .62` on scattered and `1 + 1.9` on mirrored light where it is painted. If the ground is painted again under the new light they should go back to 1.

## Merging into `rebuild/picture`

Checked against `rebuild/picture` at c52de14 with `git merge-tree` only; the merge itself has not been made. The two branches part at 1b982c4.
Nine files conflict: `glsl.js`, `ground.js`, `land.js`, `lights.js`, `main.js`, `models.js`, `sea.js`, `town.js` in `rebuild/picture`, and `tools/picture_shots.mjs`.
`clouds.js`, `stage.js`, `paving.js` and `blast.js` merge by themselves.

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
6. `models.js`. Take their paint and shapes for the aircraft and the bomb (its lit top and dark belly) and put their base colour, roughness and pipe pattern through our `matOver`, `dayLight` and `sent`.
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
13. Search for what neither side flags: `grep -n "gl_FragColor=vec4(air(" rebuild/picture/*.js` must find only plants, whose alpha is coverage, grass blades
    and the sea, which send nothing but sky light. Anything else solid must end in `sent(`, or shade and reflections will treat its lamps as sky.
14. Check, in this order: `node tools/picture_check.mjs [glslang]`; the four `node tools/test_finish_*.mjs`; `node tools/test_flight.mjs`;
    `python tools/picture_look.py --poses ramp,takeoff,landing` by eye; then a browser, which refuses GLSL that the other two accept:
    `node tools/picture_shots.mjs --check --poses ramp,takeoff,cloud,bomb,landing,coast-low,town-far --rough`. Then `--trial` and `--fly 60 --hold 400` on the slowest card.
15. Compare with `out/finish/poses.jpg` and their last pictures. Look again at what is listed next.

### What the picture branch already answers

These points of the review were left alone here because the files that hold them were rebuilt over there, and work on them would be thrown away in the merge.
Each has to be looked at again afterwards.

| Point | Here | There |
| --- | --- | --- |
| Wet runway at landing: silver patches that run towards the eye | an even mid grey, 69 78 90 on the concrete | c6ee8b0, b7b2528: slab by slab film, torn threads |
| Reef mounds brown beside grey blocks | joints made quieter, mounds unchanged | 16983e6, 4405cdf: one granite for both |
| Small clouds browner than the deck | unchanged | fab439b, c6ee8b0 |
| Time inside thick cloud (below) | unchanged; it is the build's own cost | not answered: `clouds.js` takes steps .7 as long inside a bank there, so it may cost more. Measure the hard flight first |

## Rules for a new object

- Solid: `material({ surfaced: true, ... })`, light from `dayLight`, last line `gl_FragColor=sent(sky light, its own light, wp)`.
- A choice between two `Surface` values is an `if`, never `?:`. The offline compiler takes it and WebGL does not.
- `matAt` stops where a pixel is 4 to 16 cm wide, by surface. Past that it costs and shows nothing.
- Laid over the picture: the `OVER` or `GLOWING` blend, and alpha says how much of the pixel it covers.
- A lamp: into `points` with the `LAST` blend. `bulbs(scene, points, {...})` in `lights.js` gives the options for its material.
- Something that moves as a solid body: `finish.add(object, { moves: true })`. Something that moves inside its own shader: `{ stirs: true }`.
- Wet ground that should reflect: `finish.add(mesh, { surface, reach })`, and `surface` must ask for no more mirror than its first material laid on.

## Still on the bridge

- Plants keep the light baked into their atlas, and shade falls on all of it.
- Grass blades, sea, cloud and spray take their light from the one sky but not from `dayLight`. The sea keeps its own mirror sum.
- The sea has no screen reflections. In flight cars and boats are blurred as if they stood still.
- Lamps leave no depth, so the wet ground shows lit windows and hangars but not runway lamps, apart from the streaks drawn by hand.

## Switches

`?finish=off|phone|normal|high` and `?off=light,materials,shade,reflect,temporal,blur,bloom`; the same names in `slice.set({...})`.
`tools/picture_shots.mjs --each` photographs them, `--strip` writes frames that follow one another, `--trial` times them, `--rough` changes the size and loses the context
and reads every frame from the moment it is back, `--no-float` hides full float targets.
`light` turns off its reflections only.

## Cost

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
