# Joining the finish to the picture build

What was changed in `rebuild/picture` to use the four parts, why, and how to bring it into a branch that is still moving.
The decisions here are the joining agent's own and open to change by anyone with a better reason.

## Decisions

1. **One sky.** The light's sky is made from the panorama the picture build already draws: radiance is whatever the new
   tone curve needs to be given to show the old picture's colour. The look is kept by construction, the opening gets its
   true range back, and nothing has to be marched twice.
2. **Levels.** The build's ground colours were tuned by eye under a light several times stronger than its sky gives. Those
   levels are kept through one stated gain on the diffuse light, in `glsl.js`.
3. **The old frame stays.** `rebuild/picture/frame.js` is untouched and `?finish=off` draws with it, so before and after come
   from one page.
4. **Alpha** of a solid material is the share of its light that came from the sky. Where a material uses alpha for coverage
   (plants, the grass margin of the pavement) it stays coverage, and shade falls on all of its light.
5. **Hand-made streaks stay.** Lamps and flames leave no depth in the scene, so the reflection pass cannot find them.
6. **The normal level is the default** on a desktop. High costs up to 1 ms more at 1920 x 1080 and is hard to tell apart. `?finish=high` asks for it.
7. **Only wet slabs reflect**, within 1.5 km, and never the player's own aircraft. The picture holds the top of the aircraft while
   the water shows its belly, so what could be found was a wheel or a nozzle, and it looked like dirt.
8. **The glow starts lower and is stronger** (`from .75, strength .3`) than the frame's own setting, which could not be seen here.

## Gains that stand in for light that is not there

The ground colours were tuned under the old, stronger light. These factors keep their level and are open to change:
rocks 2.5, field walls 1.7, houses 1.1, grass blades 1.8, aircraft skin 1.55 on scattered and 1.9 on mirrored light, small clouds .78 above and 1.4 below.
If the ground is painted again under the new light they should all go back to 1.

## What each file group got

Commits on this branch, oldest first. The shared code in `glsl.js` (a6d7dc6) and the light's sky come before any object. Some must travel together:

- ba8e008 with ba3cdf1: without the second the pavement does not compile in a browser. ba8e008 also needs 91a05ab, or nothing is reflected.
- 150b1d2 needs c0817c1, which gives `frame.add` its `reach`.
- 91a05ab also changes the frame's own shaders, to keep the player's aircraft out of reflections.

Commits outside `rebuild/picture` that belong to the join: 5508fb2, 43befa3, 77a02fd and ef51dba (proof pages and tests keep the old
shared code in `before.js`), cbae205 (the normal level's blur steps, for whole lamp streaks), and 58ca377, fdd4b30 and 43befa3 in
`tools/picture_shots.mjs`, which will conflict.

| Commit | Files in `rebuild/picture` | What it does |
| --- | --- | --- |
| 042a884 | all | brings in the picture branch as it stood, its half-float scene and single last pass included |
| 4375b17 | none | the light's sky made from `data/sky.webp`; run again when that file changes |
| a6d7dc6 | `glsl.js`, `main.js` | one sky, `sent()` with the sky's share in alpha, `glowing()`, the finished frame in place of the plain one |
| ba8e008 | `ground.js`, `stage.js`, parts of `glsl.js`, `main.js`, `models.js`, `lights.js` | pavement in two meshes, concrete and asphalt sets, stand-ins for reflections, its own shade under the aircraft taken out |
| bd95eae | `models.js` | aircraft, bombs, airfield, rocks and field walls under the shared light, metal and granite sets |
| 349e3c3 | `town.js` | houses and landmarks under the shared light, four surface sets |
| e8b39da | `land.js` | turf, heath, sand, asphalt and granite close to |
| 1be1cc8 | `lights.js` | cars and boats under the shared light, lamps as light laid over |
| ea9b049 | `ground.js`, `sea.js`, `clouds.js` | grass, foam and cloud brought to the same level |
| a7e27b6 | `main.js` | a switch for every part, a film and a timing trial |
| 91a05ab | `main.js` | the reflecting stand-in passes the depth test (it never did before) |
| ba3cdf1 | `ground.js` | a choice between two surfaces that a browser accepts |
| 409f286, a8b12cb | `ground.js`, `land.js` | the near surface stops where it cannot be seen |
| 150b1d2, 59e23ff | `main.js` | the normal level, and the glow |
| c3d09a8 | `land.js`, `paving.js`, `main.js` | land and pavement come back after a lost graphics context |

Conflicts to expect: `glsl.js` (the old `skyAt`, `fill` and the `sky` uniform are gone), the end of every fragment shader (it must call
`sent()` or `glowing()`), and `main.js` where the frame is made.

A trial merge against the picture branch at c6ee8b0, which came after the merge above, conflicts in `glsl.js`, `ground.js`, `land.js`,
`main.js`, `models.js`, `sea.js` and `tools/picture_shots.mjs`. That commit reworks the wet runway, the paint, foam, haze and cloud, so in those files take
its look first and lay the lighting calls of this list over it. It may also need the light's sky made again.

## Rules for a new object

- Solid: `material({ surfaced: true, ... })`, light from `dayLight`, last line `gl_FragColor=sent(sky light, its own light, wp)`.
- A choice between two `Surface` values is an `if`, never `?:`. The offline compiler takes it and WebGL does not.
- `matAt` stops at a pixel of 15 to 25 cm. Past that it costs and shows nothing.
- Laid over the picture: the `OVER` or `GLOWING` blend, and alpha says how much of the pixel it covers.
- Something that moves by itself: `finish.add(object, { moves: true })`.

## Still on the bridge

- Plants keep the light baked into their atlas, and shade falls on all of it.
- Grass blades, sea, cloud and spray take their light from the one sky but not from `dayLight`. The sea keeps its own mirror sum.
- The sea has no screen reflections, and cars and boats do not tell the frame how they move.
- Lamps leave no depth, so the wet ground shows lit windows and hangars but not runway lamps, apart from the streaks drawn by hand.

## Switches

`?finish=off|phone|normal|high` and `?off=light,materials,shade,reflect,temporal,blur,bloom,exposure`; the same names in `slice.set({...})`.
`tools/picture_shots.mjs --each` photographs them, `--trial` times them, `--rough` changes the size and loses the context.
`light` turns off its reflections only; `finish=off` is the old last pass over the new light, not the old picture.

## Cost

GTX 1660, 1920 x 1080, the normal level, milliseconds for a frame. "Before" is `finish=off`: the new light and materials with the plain last pass.
"Bare" has every part switched off, inside the finished frame. The first three columns are from alternating trials, the last from a held pose of 400 frames.

| Pose | All, median / 95th | Bare | Before | Held, median / 95th |
| --- | --- | --- | --- | --- |
| ramp | 13.6 / 14.4 | 8.7 | 10.3 | 13.2 / 13.8 |
| takeoff | 15.3 / 21.0 | 9.9 | 11.2 | 14.7 / 17.8 |
| cloud | 13.7 / 16.5 | 11.5 | 11.7 | 13.6 / 14.5 |
| bomb | 9.7 / 10.5 | 7.8 | 7.8 | 9.4 / 10.0 |
| landing | 12.2 / 14.6 | 8.3 | 9.4 | 11.5 / 12.0 |
| coast-low | 12.1 / 13.4 | 9.3 | 10.0 | 11.5 / 12.1 |
| town-far | 11.5 / 12.3 | 9.8 | 9.9 | 12.3 / 12.8 |

What each part costs is the frame with it less the frame without it. Dearest at take-off: materials 1.5, reflections 1.3, shade 1.2, blur 1.2, history .7,
light's reflections .3, glow and exposure nothing that can be told from noise.

The trials were taken with 8 blur steps at the normal level, except that take-off was taken again with 12 and gave the same; the held poses have 12.
"Before" already holds the new light and materials, so it understates the finish. The build as it was before the join has not been timed.

Two limits are not met. Take-off passes 16 ms at the 95th percentile, and the finish there costs 4.1 ms over the plain frame and 5.4 over the bare one,
against 4 allowed. The ramp is 4.9 over the bare one.
