# Light and finish: one physical light, one finished frame

The owner's brief: image-based lighting from a high dynamic range sky, physically based materials with normal and roughness maps,
realistic contact shadows, atmospheric depth, accurate reflections, cinematic tone mapping, subtle bloom, temporal
anti-aliasing, motion blur from velocity, and any other fitting finish, applied the same way to every object, with the game
playing as it does and running in real time.

## What the picture build has, and the gap

It has one panorama that lights everything, air that thickens with distance, analytic water and wet concrete, and baked occlusion.
It lacks the ground these effects stand on: each material grades its own colour for the screen (`grade` in `glsl.js`), and the
sky is an 8-bit picture, so nothing brighter than white exists for bloom, reflections or exposure to work with. There is
no frame history, no velocity, no moving shadow, and hardly any normal or roughness map.

## The contract

One frame, in this order, all in linear light until the last step:

1. Everything solid, the aircraft too, into `scene`: half-float colour, sampleable depth, four samples where the card allows.
2. Shade from depth: contact shadow and ambient occlusion, taken from the light that comes from the sky and never from lamps or fire.
3. Reflections for wet ground and sea: the ray through the drawn picture first, the sky where that finds nothing.
4. Cloud, spray and fire, each stopping at the solid depth.
5. Temporal anti-aliasing. History is found from depth and the last camera; moving objects also write their own motion.
6. Motion blur by velocity. Never on the player's aircraft, the sights or text.
7. Bloom, then exposure, tone curve, grade, vignette and grain, once, for the whole picture. This is the only place that leaves linear light.

Materials return linear radiance and call one shared lighting function with base colour, normal, roughness, metalness and
occlusion. Fire, lamps and lit windows carry real relative brightness, not a painted white.

## Who does what

- The third pass on `rebuild/picture`, stage 2, makes the frame's base, since cloud depth needs it anyway: the `scene` target, `grade`
  taken out of the materials into one last pass, and lamps and fire allowed above 1. It adds none of the other effects.
- Branch `feat/finish` adds only new files, in `rebuild/shared/finish/`, each a part that can be switched off alone:
  - `light/`: the sky with its true range, rebuilt from the project's own sky generator, not by stretching the 8-bit one; blurred
    levels for each roughness; diffuse light as spherical harmonics; the shared lighting function (GGX with the split sum).
  - `materials/`: base, normal, roughness and height for concrete, asphalt, granite, sand, heath and grass, roof slate, render and
    painted metal, made by generators at final resolution. No visible repeat at any height. Fine normals that shrink
    under a pixel turn into roughness, so that nothing sparkles.
  - `shade/`: contact shadow and occlusion from depth, and a soft shadow under each aircraft that fits dusk: broad and faint away
    from the opening, never a hard black patch.
  - `frame/`: reflections through the drawn picture, temporal anti-aliasing, motion blur, bloom, exposure and tone curve.
- Joining comes last: on `feat/finish` first, as a rehearsal over a copy of the build, then on `rebuild/picture` once the third pass is done.

## Limits

- The concept frames win. An effect that cannot be seen switching on and off, or that moves the picture away from them, goes.
  Bloom is felt round lamps and nozzles and nowhere else. No lens dirt, streaks, colour fringes or heavy grain.
- Flight, controls and sights unchanged. Sights and text are drawn after everything and stay sharp.
- GTX 1660 at 1920 x 1080: the whole finish at most 4 ms, the build with it at most 16 ms at the 95th percentile. A setting has high,
  normal and phone levels; the phone drops history, blur and screen reflections first.
- No ghost trails behind aircraft, tracers, lamps or rain; no crawling edges; no black or empty frame on a resize, a lost
  context or a camera cut, all of which clear the history.
- Fetch nothing. The project's tests pass, and each part has a test that calls it.
