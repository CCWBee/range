# Runway, shore and smoke data: notes for a renderer

Data and plain reference code, no shaders. Frame: metres, x south, z west, y up, 0.85 horizontal scale, airfield at y = 0. Rebuild everything with `python tools/shared_ground_build.py` (about four minutes; `--twice` builds two times and compares bytes, `--check` compares with `files.json`). Test with `node tools/shared_ground_test.mjs` and `python tools/shared_ground_test.py`. Preview with `python tools/shared_ground_preview.py` into `out/ground/`.

## 1. Pavement: `pave.json`, `pave/`

The field is cut into cells of 25 m. `cells` lists the 478 that hold any pavement as `[column, row]`; a cell's lowest corner is `origin + 25 * [column, row]` in x and z. A picture's x runs along map x and its y along map z.

| Size | Cell with border | Border | Files | Download | In memory, two BC7 maps with mips | The same as RGBA8 |
| --- | --- | --- | --- | --- | --- | --- |
| 10 cm | 256 px | 3 px | `pave/10/<c>_<r>.colour.webp`, `.data.webp` | 10.5 MB, all pages | 83.5 MB all, 20.6 MB runway (118 cells) | 334 MB, 82.5 MB |
| 20 cm | 128 px | 1.5 px | `pave/20/...` | 3.6 MB | 20.9 MB all, 5.2 MB runway | 83.5 MB, 20.6 MB |
| 80 cm | one picture, 626 x 1938 | none | `pave/far.colour.webp`, `far.data.webp` | 0.33 MB | 3.2 MB | 13 MB |

A page holds 2 by 4 cells. Cell `[c, r]` is in page `[floor(c / 2), floor(r / 4)]` at column `c mod 2`, row `r mod 4`. The 20 cm set is the 10 cm set halved, so it is mip 1 of the same layer. Inside a layer, `uv = (border + metres / texel) / side`.

**Colour** is sRGB reflectance, dry. **Data** is linear:

- R, height: `R * 80 - 40` mm. It is relief on the flat field, about -15 to 13 mm. Use it for normals and for water; it needs no geometry.
- G, roughness when dry.
- B, wet. Below 0.5 it is a film (0 dry, 0.5 soaked). From 0.506 it is standing water, `(B - 0.5) * 32` mm deep. Pools come from filling the height map until each hollow spills, so they are level and always lie in a hollow. They cover 14 per cent of the pavement.

**How to draw it.** Keep a window of layers round the camera in two texture arrays, with the far map under everything. WebGL2 promises only 256 layers, so do not load all 478. A window of 96 cells at 20 cm and 36 at 10 cm is 10.5 MB in BC7. Reflectance: `colour * (1 - 0.6 * film)` where `film = min(1, 2B)`. Roughness: `mix(0.62 * G, 0.30, film)`, then 0.02 where `B > 0.5`. Take the pool's normal as straight up and the film's from height. To dry the ground after a shower, use `B - offset` in place of `B`: the deepest pools empty last. Add fine grain in the shader; the map stops at 10 cm.

Compress colour freely. Keep the data map at high quality: a block format that shifts B by two codes draws a false shoreline round a pool. Test `B` after filtering, never before.

The map carries its own markings. Leave out the library's `markings` mesh and any painted runway texture, or the stripes appear twice. The verge fades to soil within 1.2 m; draw grass over it by the pavement outline.

## 2. Lamps: `lights.json`, `lights.mjs`

1,193 rows, 1,177 of them on. `lampsOf` gives objects, `lampSeen(lamp, eye, time)` gives candela and colour towards a point; divide by distance squared. 409 belong to the runway and its approaches; taxiway centreline, edges and stop bars are the other 768 and can fade in by distance. A kind with `listed: "none"` is not in the publication and is off. Draw as one instanced quad set, 2 triangles each. In the wet, add a stretched streak per near lamp from the same formula, or read them from the mirrored view.

## 3. Shore: `waves.json`, `waves/<tide>.bin.gz`, `waves.mjs`

Two tides: `low` with the sea at -85.8 m and `middle` at -82.6 m. Load one, the one that matches the slice's sea. Tiles of 64 cells of 4 m, each stored 66 wide with its neighbours' border; `tiles` gives `[column, row]`. Eight byte planes, stored as differences; `unpackWaves` undoes them.

| Field | Meaning |
| --- | --- |
| arrival, 16 bits, 0.01 s | when a front that left the open sea gets here |
| depth, 16 bits, 0.01 m, zero at 1000 | still water over the bed; negative on land |
| dir x, dir z | the way the front runs |
| growth | height over height in the open sea. Falls to zero over the last 130 m offshore, where the open sea takes over |
| survives | the tallest wave that can still be here after every bar it has crossed |

`texelsOf` gives the two texture arrays to upload, one layer of 66 x 66 a tile (195 and 182 layers):

- arrival and depth in `RG16UI`, exactly as stored. Set both filters to `NEAREST` (a whole-number texture with any other filter is incomplete and reads as zero), declare it `usampler2DArray`, read it with `texelFetch` and blend the four cells in the shader as `shoreAt` does. It is core WebGL2 and needs no extension.
- the rest in `RGBA8`, which may be filtered in the ordinary way.

Do not use half floats: arrival runs to 486 s, and above 256 s a half float moves in steps of 0.25 s, which covers 41 % of the live cells at low tide and 46 % at middle tide, is out by up to 0.12 s and roughens the fronts. Filtered 16-bit textures need `EXT_texture_norm16`, which many phones lack.

One tide is 8 bytes a cell, 6.8 MB for 13.8 km of shore, 1.1 to 1.3 MB to download. That is 12.3 MB for 25 km, a little over the 11 MB guessed, so load only the tiles near the camera.

`waveAt(field, x, z, time)` is the sum to copy into the shader: two trains, 11 s and 7.3 s. Each wave has its own height, varying along its crest. It breaks where it is offered more height than can stand, its front then steepens, and its foam fades over 5.5 s. Displace the sea by `height`, and feed `foam` into the foam map or use it directly. Blend by growth into the slice's own open sea. Drop the second train on the phone.

The bed is measured only between the tides. Below that it is a slope we made up, so the reefs' underwater shape is plausible and not surveyed. The solve keeps first arrivals only: where two fronts cross behind a rock, one is drawn.

## 4. Smoke: `smoke.json`, `smoke/a.webp`, `smoke/b.webp`, `smoke.mjs`

Twelve shapes, four cells by three, 384 px each; `.half` is 192 px for the phone. Both sheets are linear and not premultiplied, and the light is carried out past each edge so filtering is clean.

- `a`: R lit from the left, G right, B above, A thickness. `b`: R below, G behind, B from the front, A fire.
- Thickness: optical depth `A * A * 4`. `coverOf` turns it into cover and wears a puff away from its thin parts in.
- Light from direction `v` in the puff's frame: square the components and give each to the side it comes from (`lightShares`). They add up to one. `toPuff` handles spin and mirroring.

**Loading.** Alpha is thickness in `a` and fire in `b`, and the light in RGB matters where alpha is 0, so nothing may premultiply or colour-convert these files. Decode with `createImageBitmap(blob, { premultiplyAlpha: 'none', colorSpaceConversion: 'none' })`, keep `UNPACK_PREMULTIPLY_ALPHA_WEBGL` false and `UNPACK_COLORSPACE_CONVERSION_WEBGL` at `NONE` for uploads from anything else, and never pass them through a 2D canvas. The colour space rule holds for the pavement's data maps too.

Lighting: `rgb = dark * (sky from above and a little from all round + slot by its direction + fire from below) + glow * fire^1.7`. Sky is blue-grey, the slot warm and low, and fire light is orange, falling off with distance from the blast's foot. Blend with cover, far to near, and fade where a puff meets the ground.

| Blast | In time | Most puffs, desktop and phone (share 0.3) |
| --- | --- | --- |
| `fuel`, 11 s | a fireball, half as bright every 0.34 s, rises and rolls; black smoke with an orange belly climbs from 0.35 s; the ground burns to 7 s | 49, 15 |
| `soil`, 6 s | a flash of 0.3 s; earth thrown up in jets that fall by 2.5 s; tan dust hangs and thins | 50, 15 |
| `masonry`, 8 s | flash; pale burst; a low bank rolls outwards from 0.2 s | 42, 11 |
| `gun`, 1.6 s | a spark of 0.09 s, a spurt, a small puff | 7, 3 |
| `missile`, 10 s | the motor's light goes with the missile for 6 s and lays smoke behind it, which lasts 4 s | 63, 20 |
| `water`, 7.2 s | a dome in the first half second; a column to 1.7 s on a low stem that holds its foot; a curtain that falls from 1.5 s; mist on the surface | 50, 18 |

The counts are the highest over forty seeds. Each blast has nothing left at its stated seconds, so it can be dropped then. The seconds, sizes and colours in `smoke.recipes.json` are our own judgement and are edited there by hand; the build copies them into `smoke.json`.

**The missile** is a continuous emitter. Call `puffsAt(info, 'missile', seconds, { path, burn })`, where `path(s)` gives where the missile was `s` seconds after launch and `burn` is when its motor stopped: 6 s in the game, less if it hit something first. `lastsOf(info, 'missile', burn)` says when the last smoke has gone. `src/damage.js` still decides what was hit. A trail puff is laid every 0.065 s (0.217 s on a phone) and is as long as the ground it covers, at the game's speeds tens to some 250 m, far longer than it is wide. Draw it as a quad facing the eye with its long side along the puff's `axis` as projected: length `2 * size * stretch * |axis across the view|`, never less than `2 * size`, and the same turn for `toPuff`. Then cut the quad at `ends`, metres back and forward of the centre along `axis` (times the same projection), leaving the sheet where it is on it: without the cut a long puff runs on past the missile's nose and back through whatever launched it. `spin` is that turn for an eye looking along -z only. The trail is straight pieces between the points laid: at the hardest turn the game's missile can make, the drawn smoke is at most 1.2 m off the flight on desktop and 5.1 m on a phone, where puffs can also be seen to part a little at a joint. A renderer with a ribbon of its own can use the sheet's `trail` cell along it instead.

## Against the ceilings

Counted from the files, or an expectation where marked. Nothing has been drawn in a browser, so no frame time is claimed.

| | Ceiling | This data, desktop | Phone |
| --- | --- | --- | --- |
| Runway memory | 21 MB at 10 cm, 5 MB at 20 cm | 20.6 and 5.2 MB for the runway alone; 10.5 MB for the window above, plus 3.2 MB far map | 20 cm only, 48 cells: 2.1 MB in ASTC 4x4, plus far map. **8.4 MB as RGBA8, over** |
| Runway, before the first frame | 0.6 MB | far map 0.33 MB, lamps 0.06 MB, leaving room for about two nearby 20 cm pages | the same |
| Runway draws and triangles | 2 draws, 600 more lamps | expected 2 (pavement in the ground's own pass, lamps 1, spray 1); 409 runway lamps are 818 triangles, all 1,177 are 2,354. All lamps together are over the count, so fade the taxiways | 409 lamps |
| Shore | 11 MB for 25 km, 1 draw for foam, no triangles | 6.8 MB for the 13.8 km here; expected 1 draw; no triangles | every second cell: 1.7 MB, no foam map |
| Smoke sheets | 11 MB | 4.7 MB in BC7 with mips. **18.9 MB as RGBA8, over**: compress, or use the half sheets at 4.7 MB | half sheets: 4.7 MB RGBA8, 1.2 MB in ASTC 4x4 |
| Smoke puffs | 80 puffs, 6 draws; phone 24 | at most 63, 126 triangles; expected 1 draw a blast | at most 20 |

## Not certain

- Where the runway changes from concrete to grooved asphalt is a choice, 260 m from the west end and 520 m from the east.
- The aerodrome chart does not show the white side stripes. They are kept because the game and the concept frames have them.
- Lamp brightness, beams and the number of lamps in a bar follow the general standard, not a survey. The runway 26 slope lamps' side is read off a chart.
- Holding points were read off the chart to about 5 m and then moved to the mapped centreline. B1, D, E, F and A2 moved under 4 m; A3, A5, B2, J1 and M 4 to 7 m; A1, A4 and the one blocking G 10 to 12 m; G and H 21 to 23 m; the one blocking F 31 m.
- Every compressed memory figure needs a compressed texture made from these files. That step is not here: a WebP drawn as it comes is RGBA8, four times the size.
- Phones generally have no BC7. ASTC 4x4 is the same size; a phone without it has ETC2, which keeps the three separate channels of the data map less well, so check the pools' edges there. A UASTC basis file transcodes to BC7, ASTC or ETC2.
- Pools stop at slab joints where one slab sits lower than the next, so some have straight sides.
