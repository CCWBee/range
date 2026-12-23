# Surface sets

Nine surfaces, loaded into two textures, and the shader code that lays them on anything: concrete, asphalt, granite,
sand, heath, grass, slate, render (painted wall) and metal (painted metal). Each gives base colour, slope, height, roughness,
occlusion and bare metal. `index.html` shows every one at 1 m, 10 m, 100 m and along the ground, dry above and wet below.

## Use

```js
import { Materials } from '../shared/finish/materials/materials.js';
const sets = await Materials.load(renderer, { size: phone ? 512 : 1024 });
material.uniforms = { ...sets.uniforms, ...light.uniforms, /* yours */ };
material.fragmentShader = sets.glsl + LIGHT_GLSL + yourCode;   // a ShaderMaterial, not a RawShaderMaterial
```

```glsl
// Ground, straight from a set
Surface s = matGround(MAT_SAND, p.xz);                          // p in metres
s = matWet(s, MAT_SAND, wet, N);                                // 0 dry, .5 soaked, 1 under 16 mm of water
DayLight l = dayLight(s.base, matNormal(s, N), N, V, matRough(s), s.metal, s.occ);

// Ground with a colour and roughness painted for the whole area: keep them, add the near detail
s = matOver(matGround(MAT_CONCRETE, p.xz), MAT_CONCRETE, areaColour, areaRoughness);

// Grass growing over tarmac, by height; k from 0 to 1. Leave out the set that does not show: skip the first where k is 1, the second where it is 0.
s = matBlend(matGround(MAT_ASPHALT, p.xz), matGround(MAT_GRASS, p.xz), k);

// A shape that faces every way: walls, rocks, an aircraft
s = matRound(MAT_GRANITE, bodyPoint, N);
```

### `Materials`

| | |
|---|---|
| `await Materials.load(renderer, { base, size, only, anisotropy })` | `size` 1024 or 512; `only` a list of names, for a page that needs few; `base` the address of this folder. Resolves when everything can be drawn, from levels of 64 and down |
| `.whole` | resolves true once the sharp levels are in, false if one did not come (a warning is logged and the page goes on with what it has) |
| `.uniforms` | `matColour`, `matData`, `matLevel`. Two texture units. Share the objects; do not copy the values |
| `.glsl` | the code below and the numbers `MAT_CONCRETE`, `MAT_ASPHALT`, `MAT_GRANITE`, `MAT_SAND`, `MAT_HEATH`, `MAT_GRASS`, `MAT_SLATE`, `MAT_RENDER`, `MAT_METAL` for the sets that were loaded |
| `.bytes` | bytes on the card |
| `await .fill()` | call after `webglcontextrestored` |
| `.dispose()` | |

### Shader

| | |
|---|---|
| `Surface matAt(int kind, vec2 p, vec2 dx, vec2 dy, vec3 X, vec3 Y)` | on any plane: `p` metres along its axes `X` and `Y`, `dx` and `dy` the steps of `p` from pixel to pixel. Safe inside branches |
| `Surface matGround(int kind, vec2 p)` | on level ground, `p` = x and z |
| `Surface matRound(int kind, vec3 p, vec3 n)` | from three sides. For anything that moves give `p` and `n` in the body's own axes, and turn `s.grad` to the world with them. One to three times the cost of `matAt` |
| `Surface matMean(int kind)` | the set as seen from far off, no texture read |
| `Surface matOver(Surface s, int kind, vec3 area, float rough)` | painted colour and roughness with the set's detail |
| `Surface matBlend(Surface a, Surface b, float k)` | the higher one shows |
| `Surface matWet(Surface s, int kind, float wet, vec3 n)` | after `matOver` and `matBlend`, before the light |
| `float matSlow(vec2 p, float across)` | -1 to 1 over 7 to 160 m, for ground with no painted map; `across` is metres a pixel covers |
| `float matRough(Surface)`, `vec3 matNormal(Surface, vec3 n)` | what the light wants |

`Surface` fields: `base` (linear), `grad` (slope, world axes), `rough4` (roughness to the fourth), `spread` (the part of it
that is slope too fine to see), `metal`, `occ`, `height`, `lost`, `deep` (metres), `water` (share of the pixel under water).

`matGround` and `matRound` take their own derivatives, so call them outside branches, or use `matAt` with steps worked out before.
Where a pixel is too wide to show any detail `matAt` returns `matMean` by itself, without a texture read.

## What to know

- **Units.** Everything is in metres, colours are linear, and a set is drawn at its true size. Do not scale `p` to taste.
- **Axes.** Concrete is broomed along x. Slate runs in courses across x with y up the roof: give it `X` along the eaves and `Y` up the slope. Render and metal streak down y.
- **Wetness** uses the scale of the pavement map's wet channel, so that value goes straight in. Below .5 the lowest parts fill first; above it the water level is `(wet - .5) * 32` mm over the set's mean. Water lies only where `n.y` is over about .95. Ripples are not here: add them to the normal where `s.water` is over 0.
- **Land tiles are pictures of lit ground.** Divide by the light that falls on level ground (`dayFall(N)`) before `matOver`, or the light is counted twice. They hold no kind of ground, so the kind has to be told from the colour, as `land` in `proof.js` does. Better would be a class baked with the tiles.
- **Far grass and heath are matt.** Their lost slopes alone reach full roughness, so a painted roughness under them shows only near.
- **Take the old grain out** of `ground.js` and `land.js` where this goes in, or there will be two.
- **Texture units.** The pavement shader already binds ten to twelve of the sixteen that WebGL 2 promises; this adds two and the light adds its own. Count them when joining.
- **An occlusion of the scene** multiplies `s.occ`; it does not replace it.

## How it works

Two RGBA arrays with one layer a set: colour with height, and slope x, slope y, roughness, occlusion. For metal the occlusion
channel says where the paint is instead. The levels are made by the generator, not the card: what a level loses in slope is added
to its roughness, so wet grass does not sparkle and a rough wall does not turn to plastic far off. The set is laid in patches of random
place and turn (slate only by whole slates and even courses), which meet by height, so there is no repeat to see.

## Size

| | on disk | on the card, all levels |
|---|---|---|
| 1024 | 12.6 MB | 100.7 MB |
| 512 | 2.8 MB | 25.2 MB |

A set at 1024 is 11.2 MB on the card, so `only` matters on a page that needs three. The first draw needs `small.bin.gz` alone.

## Cost

A whole 1920 by 1080 picture on a GTX 1660, median milliseconds added to the same picture with the sets' mean values only:

| | 1024 | 512 |
|---|---|---|
| one set, looked down on or along | 0.1 to 0.6 | 0.1 to 0.45 |
| concrete under the painted pavement maps | 0.4 to 0.7 | 0.4 to 0.6 |
| land with heath and grass blended | 1.0 to 1.8 | 1.0 to 1.1 |

Standing on blended ground is the dear case. Take 512 there first if time is short.

## Make and test

`python tools/finish_materials.py [--only sand,slate] [--sheet DIR] [--check]` draws the sets from code, about two minutes for all.
`node tools/test_finish_materials.mjs` checks the files on any machine; with `--browser` it reads the shader's own numbers back,
measures repeat, sparkle and glint, and takes the pictures. For looking: `index.html?set=grass`, `&size=512`, `&light=simple`. Under the shared light the page multiplies its whole picture by 2.4, since the true dusk is too dark to judge a surface by.
For comparing, define `MAT_PLAIN_TILES` (no random placing) or `MAT_NO_SPREAD` (no lost slope in the roughness) before the code.

## Choices open to change

- Heath and grass are two sets, since one is brown and stands in clumps and the other lies in swathes.
- The colours are chosen, not measured. Colour wider than about a hand has been flattened out of the sets: that belongs to the painted maps, or to `matSlow`.
- Grass and heath are flat sets. They read as ground from standing height up; blades that stand against the sky need shapes.
- One look at a far level gives a damp surface's glint within a tenth of what 256 looks at the sharp one give, but 14% short on
  granite and 22% on slate, whose slopes sit in a few edges and not in a spread. For heath and grass it is a twentieth without the lost slopes.
- A single mark that stands out is known again wherever its square comes back, even placed at random. Keep such marks small and many when a set is changed.
- No parallax: the relief of all but heath, grass and granite is a few millimetres.
