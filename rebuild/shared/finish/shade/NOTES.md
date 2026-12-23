# Shade

Takes the drawn picture's colour, its depth and the camera. Gives back one number a pixel, between 0 and 1: how much of the light
from the sky still arrives. It holds three things: occlusion (corners, seams, the foot of a wall), a contact shadow on the side
away from the bright opening, and the broad soft shadow under an aircraft. It keeps nothing from the last frame.

## Use

```js
import { Shade, SHADE_GLSL } from '../shared/finish/shade/shade.js';

const shade = new Shade({ level: 'high' });          // 'high', 'normal', 'phone' or 'off'
shade.opening.set(x, y, z);                          // the way to the middle of the bright opening, in the world
const remove = shade.cast(jet.root);                 // once the model is built and its wheels are down

// each frame, after everything solid is drawn and before cloud, spray and fire
const factor = shade.render(renderer, { colour: scene.texture, depth: scene.depthTexture, camera });
```

`factor` is a texture the size of `depth` (or one white pixel when there is nothing to do, so the caller's code does not change).
Multiply the picture by its red channel, by hand or with `SHADE_GLSL`, which defines `shaded(radiance, shade, uv)`.

| Name | What it does |
|---|---|
| `new Shade({ level, skyShare, white })` | `skyShare` says how the light of lamps and fire is told from the sky's, below |
| `render(renderer, { colour, depth, camera })` | One frame. Follows a change of size by itself and puts the renderer's target, clearing and counters back |
| `cast(object, { skip })` | `object` gets the soft shadow and is followed by its `matrixWorld`. Returns a function that removes it. An object hidden with `visible` casts nothing |
| `setLevel(name)` | Changes the level; `'off'` frees the targets |
| `opening` | A `Vector3`. Its height is the angle the contact shadow is marched at: y about a quarter of the length gives a shadow of useful length |
| `strength` | `{ occlusion: .8, contact: .5, aircraft: .8 }`. Set one to 0 to switch that part off alone |
| `radius`, `run`, `thickness` | Metres: how far occlusion looks (1.5), how far the contact march goes (1.8), how thick a thing seen from the front is taken to be (0.4) |
| `texture` | The last factor |
| `dispose()` | Frees everything |

## What the caller must give

- **Depth**: a `DepthTexture` on the scene target, not reversed and not logarithmic. A target with samples is fine.
- **Camera**: a perspective camera with `matrixWorld` and `matrixWorldInverse` up to date. An offset in the projection, as temporal
  anti-aliasing uses, is read from the matrix.
- **The share of sky light, in the colour's alpha** (`skyShare: 'alpha'`, the default). Each solid material writes, as alpha, the part of the
  radiance it returns that came from the sky off its own surface: 1 for a plain surface at dusk, 0 for a lamp, a lit window
  or a jet pipe, and in between where a lamp lights the ground. Air laid over a surface is not sky light off it, so distance
  lowers the share too. The proof scene's material shows the sum. The target needs an alpha channel, and blending must leave it alone.
- Where no alpha can be written, use `skyShare: 'colour'`. Then a pixel brighter than `white` is taken to give its own light and is
  spared, wholly from twice `white`. Set `white` to the brightest a surface lit by the sky alone gets. This cannot spare a dim
  pool of lamp light, so alpha is better. With no `colour` at all, nothing is spared.

## Joining it to the picture build

- The pavement draws its own shade under the aircraft from a small picture (`shade`, `jet` and `occ` in `ground.js`). Take that out when
  `cast` goes in, or the two are laid on each other.
- The aircraft, houses and land have occlusion baked in. This one looks only 1.5 m, so it mostly adds to seams and feet, but lower
  `strength.occlusion` if a joint looks too dark.
- `cast` reads the triangles once and works out the shape, which takes 0.1 to 0.2 s on a desktop, so do it while loading. It leaves out hidden
  parts and see-through parts that write no depth. It keeps the shape it read: wheels that fold later are not followed, and in flight that cannot be seen.
- `opening` is one direction. Where the opening runs round a quarter of the horizon, give its middle.

## How it works

1. Depth is copied at half size as one over the distance, which is a straight line across the screen on any flat surface. So a pixel's
   plane is one value and two slopes, exact at any slant, and bare ground gives exactly 1.
2. In one half-size pass, occlusion looks along slices of the view and marks, in 32 sectors, what each sample hides between its front and
   0.4 m behind that. A post hides its own width only. Samples further off than `radius` do not count, which is why there is no halo.
   In the same pass, one to three rays a pixel are marched to the opening, turned by up to 30 degrees either way, so the shadow softens with distance.
3. The pattern is fixed to the screen and repeats every four pixels. Two passes average exactly four, and only pixels on the same
   plane that face the same way: near a crease the wall lies within a finger's width of the ground's plane, so the plane alone would
   let the wall's lighter shade out over the ground as a pale line. Where fewer than about seventy pixels cover a metre this is left
   out, since telling a one-pixel strip's sides apart makes it crawl.
4. At full size a pixel takes shade only from half-size pixels on its own surface. If there is none it is left alone.
5. An aircraft's shadow is worked out, not searched for: how much of an even sky its underside hides from ground at ten heights below it, plus a
   part shifted away from the opening. Bank and pitch are followed. It is gone 26 m below the aircraft.

Occlusion stops at 170 m (high), 140 m (normal) or 70 m (phone), and contact at 90, 70 or 40 m, fading over the second half. Past that, and on the sky,
the factor is exactly 1.

## Cost

Milliseconds a frame on a GTX 1660 at 1920 x 1080, the middle value over five views, aircraft shadow included:
high 1.3 to 1.7, normal 0.9 to 1.1, phone 0.7 to 0.9.

## Limits

- Contact and occlusion know only what is on the screen. A tyre hidden behind a box casts no contact shadow, and one leaving the frame loses it.
- Grass has a different shade on each blade, and in motion it flickers about half as much again as unshaded grass does. The history part steadies it;
  with that switched off, lower `strength` or the level if it shows.
- Along the foot of a wall further off than about 14 m the shade is a line a pixel or two wide, and it ripples by a few hundredths as the camera
  creeps. The history part steadies that too.
- Slits a pixel wide, such as the gap round a rudder, can break into faint dashes.
- The aircraft's shadow takes the ground as level under it, and lies on a wall as it would on the ground.
- It needs `EXT_color_buffer_float`. Without it `render` throws and says so; set the level to `'off'`.

## Proof

`node tools/test_finish_shade.mjs` tests the shape and the interface. With `--page` it also opens `proof.html`, takes each view with the shade
off, on and alone, and measures the factor. `--time --angle d3d11` times it.
