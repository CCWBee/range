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
