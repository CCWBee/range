# Light: one sky, one lighting function

Everything here is linear radiance. **1.0 is the white of the old 8-bit picture**, and nothing stops there. The covered deck
overhead is about 0.1, the opening about 0.65. No tone curve, no air and no grade is applied: that is the last pass's work.

## Use

```js
import { GLSL, loadLight } from '../shared/finish/light/light.js';
const light = await loadLight(renderer, { phone });
new THREE.ShaderMaterial({ uniforms: { ...light.uniforms, ...own }, fragmentShader: GLSL + own_code });
```

```glsl
DayLight l = dayLight(base, N, G, V, roughness, metalness, occlusion);   // the sky, on any material
DayLight f = dayLamp(base, N, V, L, arrives, roughness, metalness);      // one lamp or flame
gl_FragColor = vec4(l.diffuse + l.specular + f.diffuse + f.specular, 1.);
```

| Input | Meaning |
| --- | --- |
| `base` | linear reflectance; for bare metal, the colour of its reflection |
| `N` | shading normal, unit, after any normal map |
| `G` | the true face normal, unit. With no normal map pass `N` again. It stops a bump from mirroring what lies behind its own surface |
| `V` | unit, from the surface to the eye. Where back faces are drawn, turn `N` and `G` over with `gl_FrontFacing`, never by the sign of `dot(G, V)`: a smooth normal passes the eye's side at an outline, and turning it there leaves dark dots along the edge |
| `roughness` | 0 to 1 as artists paint it; the lobe's width is its square |
| `metalness` | 0 or 1. Between, it is that share of bare metal beside paint in one pixel, and keeps its energy |
| `occlusion` | 1 is open sky. It dims sky light, diffuse and mirrored. `dayLamp` does not take it: lamps and fire are never dimmed by it |
| `arrives` | the lamp's colour times its strength over distance squared, at the surface |

Use the functions in fragment shaders only: `dayLight` reads screen derivatives, so also call it outside any branch.

Smaller pieces: `dayAt(d, level)` the sharp sky from the horizon up, for drawing the background (level 0); `dayBlur(d, roughness)` the
whole sphere with the ground below, never sharper than roughness 0.2, good for the colour of distant air and cloud;
`dayMirror(d, roughness, foot)` what a reflected ray meets, for a screen-space reflection that finds nothing (`foot` is how far the ray turns
across a pixel, 0 if unknown); `dayFall(n)` light falling on a surface facing `n`, over pi, so times the base colour it is what a matt surface sends out;
`daySplit(nv, roughness)` the split-sum pair. Every name starts with `day`, so the text can sit beside the picture build's `COMMON`.

`loadLight` returns `uniforms` (share these objects, do not copy their values), `reflect` (set false to light everything from the nine
diffuse numbers alone, the off state and the cheapest level), `restore()` (await it after `webglcontextrestored`), `dispose()`, `bytes`
(graphics memory), and `facts` (`light.json`; `facts.measured` has the deck, opening and light on flat ground for setting exposure).
It throws if the card cannot draw into floating point pictures, which the rest of the finish needs as well.

## Files

`tools/finish_light.py` makes them all; about 25 minutes, nearly all of it the march of the 8192 sky. `--keep` reuses that sky
(`out/finish/light/sky.npy`) and takes under a minute; `--look DIR` draws a small one in about a minute.

| File | Size | Holds |
| --- | --- | --- |
| `sky.webp`, `sky_phone.webp` | 520 KB, 246 KB | the panorama at 8192 and 4096, each channel as a logarithm: `low * 2 ^ (code * stops)`. Same layout as the old one: clockwise from heading 000, elevation `90 * v ^ 1.4`, bottom row first |
| `light.bin.gz` | 209 KB | five cube levels (128 to 8 wide) as shared-exponent words, then the 64 x 64 table as half floats |
| `light.json` | 1 KB | the numbers that read the other two, the nine harmonics, the measured range |

The panorama is decoded once on the graphics card into an 11-11-10 bit float picture, the size of the old one in memory, so its smaller levels are true means of light.

## How it is made

- The sky in use comes from `python tools/finish_light.py --painted rebuild/picture/data/sky.webp` (under a minute). Run it again when that panorama
  changes. Without `--painted` the tool marches a sky of its own, as the next point says.
- Cloud shapes come from `field` and `slot` in `tools/picture_sky.py`. **When those change, run this again** and the light follows. The colours and
  strengths are this file's own and are not shared: `CLEAR`, `DULL`, `gold`, `clear_air` (its thin bars copy `behind`), and the three lights in `march`.
  The small scraps that `picture_skytidy.py` paints out afterwards are stopped here at the source, by ending the deck at its edge.
- Below the horizon there is one ground for the whole world: dark soil lit by this sky under a broken film of water that mirrors it.
  A surface near something bright or dark, such as the belly over wet concrete, needs its own occlusion or a screen reflection.
- Each cube level is the full GGX lobe, shadowing included, seen straight on, summed over every texel of the sky; nothing is sampled at random. Below roughness 0.2
  the function moves over to the sharp sky's own smaller levels.
- Light lost between facets is given back as diffuse light tinted by the metal, so white stays white at every roughness.

## Proof

`node tools/test_finish_light.mjs` checks the files. With `--browser` (through the job runner) it opens `spheres.html` and compares each sphere with
the same sphere made of 4,096 rays through the full lobe against the sharp sky, with no table, harmonics or filtered level. `--cost` times it.

Forty spheres, five surfaces (white paint, grey paint, half metal, steel, copper) by eight roughnesses from 0 to 1, in four views.

| Check | Result |
| --- | --- |
| Mean brightness of a sphere against its rays | within 2.8 per cent for the worst of 160 |
| Shape: usual error of a 6 pixel square, against the sphere's mean | 4 to 8 per cent on average by view, 21 at worst: a mirror-like steel rim, where the function averages the glint that the rays leave as single bright pixels |
| White surface under an even white sky, any roughness, any metalness | gives back all of it, to 0.1 per cent |
| White surface under a dome of equal lamps, roughness 0.3 and up | 99.8 to 100.1 per cent; 99.2 to 100.6 within 9 degrees of edge on |
| Bumped spheres, where the check against `G` acts | half to three quarters of the error left, against rays |
| Nine harmonics against the full sum | within 3.2 per cent of the mean light |
| Cube levels at roughness 0.67 and 1 against the lobe summed again | within 2.6 and 1.7 per cent |
| Split-sum table against its integral | within 0.0034 |
| Opening against deck | 6.4 to 1 in the sharp sky |
| Lost graphics context | the picture comes back the same |

On a GTX 1660, lighting every pixel of 1920 x 1080 once with `dayLight` takes about 0.2 ms; the picture build's old lighting takes about 0.13 ms.
It holds 91 MB of graphics memory, 23 MB on a phone.

## Known limits

- The lobe is filtered as seen straight on, so on rough metal at a grazing angle the reflection is rounder than the true, drawn-out one. It
  shows as the per-sphere spread above, worst for bare metal at roughness 0.2 to 0.45. Wet ground needs its long streaks from the reflection pass or from `dayLamp`.
- `slot` keeps the opening's outline as the picture build has it. This light only decides how bright each part of it is: strongest at headings 24 and 263, dim at 330.
- **The sky in use is the painted one.** The first sky, marched on its own, ran 16 to 1 and could not be brought to the concept frames by exposure
  through `frame/`'s curve: at exposure 1 the deck was 73 81 97 against 83 98 117 and the opening 253 240 211 against 215 178 149. The sky here is
  made from the panorama the picture build already draws, each colour turned back into the radiance the curve needs to show it. The price is
  range: the opening is 6.4 times the deck, not 16, so what it lights and what mirrors it is gentler than a real dusk.
- The aircraft's upper wing is darker than in the old build (55 against 68 in green on the proof page). The two are developed with different curves, so that is not the light alone.
