# The finished frame

Everything between the drawn scene and the screen: shade, reflections, smoke and flame, temporal anti-aliasing,
motion blur, bloom, exposure and one tone curve, in the order of `docs/specs/2026-12-22-light-and-finish.md`.

```js
import { Frame, SURFACE } from '../shared/finish/frame/frame.js';

const frame = new Frame(renderer, { level: 'high', sky: { code: SKY_GLSL, uniforms } });
frame.add(jet.root, { player: true });         // moves, never blurred
frame.add(bandit, { moves: true });            // moves as a solid body
frame.add(pavement, { surface: wetMaterial }); // reflects what stands on it

// each frame, after the camera is set and the canvas is the size it should be
frame.render({ scene, camera, air, shade, dt, clock });
```

Sights and text are drawn after `render` returns. The camera is handed back as it was.

## `new Frame(renderer, { level, sky, look, samples })`

- `level`: `high`, `normal` or `phone`.
- `sky`: needed for reflections. `code` is GLSL that defines `vec3 frameSky(vec3 direction, float roughness)`, linear
  light from that direction; `uniforms` are what it reads. It must be the same sky term the wet materials add, since a
  reflection takes that out as it goes in. With the light part, `uniforms` is `light.uniforms` and `code` is its `GLSL`
  followed by a new line and `vec3 frameSky(vec3 d, float r) { return dayMirror(d, r, 0.); }`. Names starting `f_` are taken.
- `look`: any of the figures in `LOOK` in `maths.js`. They can also be changed later on `frame.look`.
- `samples`: 0 to 4, over the level's own.

## `frame.render({ scene, camera, air, shade, dt, clock, target })`

- `scene`: everything solid. A three.js scene, or a function that makes **one** `renderer.render` call: a target with
  several samples keeps nothing between two.
- `air`: cloud, spray, fire. A scene, or a function `(view) => {}` that draws into `view.target` and sets it again if it
  used another. The solid depth is attached, so depth tests work. To fade against it read `view.depth`, never the attached
  one: a single channel, metres along the camera's axis, `view.sky` where there is nothing.
- `shade`: `(view) => texture`. The red of it multiplies the sky's light; 1 is open. With the shade part:
  `(v) => shade.render(renderer, { colour: v.colour, depth: v.solid, camera: v.camera })`.
- `dt`: seconds since the last frame. `clock`: moves the grain; leave it alone for a still one.
- `target`: a render target in place of the canvas.
- `view` holds `renderer, camera, target, colour, depth, solid, sky, size, dt, clock`. `depth` is in metres; `solid` is the
  scene's own depth texture, for `shade` only, since `air` draws with it attached.

Materials return linear light, with no grade, vignette or grain of their own; the last pass does those once. The alpha
of a **solid** material is the share of its light that comes from the sky: 1 for ground and paint, 0 for lamps, lit
windows and nozzles, so shade never darkens them. The alpha of an **air** material is how much it covers, and one that
only adds light, such as a tracer, still has to write some: with an alpha of nought the history cannot tell that it was
there, and it leaves a trail when the camera is quite still.

## The rest

- `frame.cut()`: call it when the camera changes place, the sortie starts again or the world is set anew. Resizes, lost
  contexts, gaps over half a second and jumps of over 60 m or 25 degrees in a frame are noticed without it.
- `frame.set({ level, samples, shade, reflect, temporal, blur, bloom, exposure })`: a level, or any effect true or false.
  Returns what is drawn. An effect the level leaves out stays out.
- `frame.add(object, options)`, `frame.remove(object)`: `object` and all meshes under it at the time. A mesh whose
  shader moves its own vertices needs `material`: it writes `vec4(frameMotion(now, was), framePlayer, 1.)`, clip positions
  from `frameNow` and `frameWas` (projections) with `MOTION` in front of the code.
- `surface` is a second material for the same mesh, its shader starting with `SURFACE`, whose only output is
  `frameSurface(normal, roughness, mirror)`. `mirror` is the share of the sky the first material laid on, after the air
  between. Zero draws no ray. Only surfaces that face roughly upwards.
- `frame.still(view, frames)`: the same moment drawn until it has settled, for photographs.
- `frame.dispose()`.

| Level | Samples | Shade | Reflections | History | Blur | Bloom | Exposure |
|---|---|---|---|---|---|---|---|
| high | 4 | yes | 56 steps, 8 gathered | yes | 12 taps | yes | yes |
| normal | 4 | yes | 36 steps, 5 gathered | yes | 12 taps | yes | yes |
| phone | 4 | yes | no | no | no | yes | yes |

## What it cannot do

- **Anything that moves has to be added.** An object that moves without `add` leaves its motion unknown: its picture goes
  soft and it is blurred as if it stood still. Cars, grass and flags moved inside a shader need `material`.
- Rays find only what is in the drawn picture and writes depth. A glow drawn without depth, a flame in `air` or a lamp
  behind the camera is not reflected; the sky is there instead.
- A wet material that already draws its own streaks for lamps will show them twice. Use one or the other.
- Reflections are traced at half size, so a thin pole breaks up in them.
- Under a fast camera the history makes thin lines whole but a little softer than the four-sample picture alone.
- Exposure moves by at most .3 of a stop either way, so on or off can hardly be told in one view. It shows as a slow
  change between a dark view and a bright one.
- With no samples a wire thinner than a pixel is still broken into dashes under a fast camera, only fainter ones, and
  flickers when all is still. Four samples make it whole and lessen the flicker.
- Under a fast camera the history also dims the reflections of far lamps on rough ground, which are single bright pixels
  in any one frame.

## Choices made here, open to change

- Reflecting surfaces are drawn a second time for normal, roughness and mirror, so that no other material needs a second
  output.
- The history keeps more of itself only while the camera and every added object stand still.
- `fresh` and `quick` in `LOOK` trade steadiness against sharpness. `strength` is the bloom.
- `key` is the mean brightness of the reference frames, so that a view as bright as those is left alone.
- The running picture keeps each pixel's age. Where a moving object, smoke, a round or rain has just left, a pixel starts
  again rather than carry the colour, so it is a little rougher for about ten frames.

## Cost

A GTX 1660 at 1920 x 1080, milliseconds for a whole frame of the test scene, each frame waited for. Shade is not in it.

| | Four samples, median | 95th percentile | No samples, median |
|---|---|---|---|
| The test scene straight to the screen | | | 0.7 |
| The frame with every effect off | 2.0 | 2.4 | 1.3 |
| Only reflections | 2.8 | 3.3 | 2.2 |
| Only history | 2.4 | 3.6 | 1.9 |
| Only blur | 2.9 | 3.4 | 2.3 |
| Only bloom | 2.1 | 2.4 | 1.6 |
| Only exposure | 2.0 | 2.2 | 1.4 |
| Everything, high | 4.4 | 4.8 | 3.9 |
| Everything, normal | 4.0 | 4.3 | |
| Everything, phone | 2.1 | 2.6 | |

So the effects add 2.4 ms at high and 2.0 at normal to the bare frame. Against the scene alone the whole frame is 3.7 more
at high and 3.3 at normal, four samples included, which leaves shade little of the 4 ms the finish is allowed. `--times` prints this again.

## Test

`node tools/test_finish_frame.mjs` checks the sums, the order of the passes and the shaders. With `--browser` it draws the
moving scene in `proof.html`; `--times` prints what each effect costs.
