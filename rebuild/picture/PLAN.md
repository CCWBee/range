# Picture: the plan

Thesis: the frame is the subject. Decide what each part of the picture must do, do the heavy work
offline at the resolution it is seen at, and keep the page to one forward pass with no shadow maps and no
post chain. The light in all five concepts is one thing: a dusk after rain, with the sun behind a deck of
cloud and a clear slot at the horizon. There are no cast sun shadows in any of them. So the light can be
baked: sky light, occlusion and a soft directional term go into the ground, the cloud and the models.

## What each part has to do

| Part | Job in the frame | How it is drawn | Running cost |
|---|---|---|---|
| Sky | The top half: a heavy, varied deck with a pale gold slot under it | A volume of cloud marched offline into one 8192 x 2048 panorama, rows packed towards the horizon | One full screen lookup |
| Cloud banks | Depth in the air, something to fly through | A coarse grid of where cloud lies and how much sky and slot light reaches it, worked out on load; a 128 cube of baked billow and wisp gives it form. Walked in 110 steps into a half-size picture and laid over the world before the aircraft | One pass at a quarter of the pixels, only where there is cloud |
| Land | Dark, varied, real places; never one brown sheet | A quadtree of 512 px tiles painted offline from the map data at up to 0.3 m a pixel, sky light and occlusion already in them, wetness in alpha; heights in the same file | One texture lookup, one mesh a tile |
| Near ground | Holds up at 10 to 60 m, where a tile runs out | Noise evaluated in the shader at the scale of the pixel, faded out by footprint | Near pixels only |
| Rock and surf | The coast's edge | Eight blocks of broken granite, jointed and split offline, in two weights, placed some thousands of times over rock raised in the heights; painted from three sides so nothing is drawn out down a wall; foam is drawn by the sea from a baked distance to the waterline | Part of land and sea |
| Sea | Scale, sheen under the slot, no repeat | One sheet; a sum of waves in unrelated directions, each removed as it falls under a pixel and turned into roughness, reflecting the panorama | Arithmetic, no tiled map |
| Trees, hedges | Give the land its grain at 300 m | Crowns built and shaded offline from several heights, one quad each; hedges on their banks, with granite walls along some of them | Instances |
| Houses | Read as houses, some lit | Walls and pitched roofs from the real footprints, built on load; windows in the shader | One mesh a cell |
| Pavement | Half of three frames: wet slabs and pools | The real pavement outline; damp everywhere, varied by slab, joint and wheel lane, with a few soft pools, reflecting the panorama drawn out by its roughness, and the reheat | Near pixels only |
| Grass by the runway | Something to pass over | Tussocks in a square that wraps round the camera, kept off the concrete by a baked map of distances | 34,000 instances |
| Aircraft | The one bright, precise object | Our own airframe, lofted and painted offline, sky occlusion at every corner, lit by the same panorama | About 40 draws |
| Air | Separates near, middle and far | One function in every shader: extinction by colour and height, towards the colour of the horizon in that direction | A few instructions |
| Grade | One picture | The same last function in every shader: curve, corners, dither | A few instructions |

## Sums

- A 1920 wide frame at 50 degrees needs about 22 pixels a degree. The panorama gives 22.8 across and
  about 35 near the horizon.
- Ground seen from 60 m at a slant of 200 m is about 0.17 m a pixel; from 300 m, 0.3 to 0.6. Tiles reach
  0.61 m over the slice, 0.3 m at La Corbiere and 1.2 m over the rest. Below that is shader detail.
- First frame target 12 MB: engine and place data about 1.5 MB compressed, sky under 2, puffs under 1,
  aircraft under 1, first tiles 3 to 4.
- A tile is 1.4 MB in memory with its mips. 150 tiles: 210 MB on a desktop. A phone keeps 60 and stops a
  level sooner: about 85 MB.

## The slot

The brief's poses look along the runway and up St Ouen's Bay, two directions a quarter turn apart, and the
concepts have the light ahead in both. The slot therefore runs round that quarter of the horizon and closes
on the other side, which is also what a clearing front does.

## Riskiest part

Cloud that holds from any side, and painted ground that reads as land from the air rather than as a map.
Both go into the first capture, the cloud from extra headings and heights as well as its pose.

## The phone

`?tier=phone`, or any device whose main pointer is a finger. It is the same page, files and shaders with
fewer parts, not a second renderer.

| Part | Desktop | Phone |
|---|---|---|
| Sky panorama | 8192 across | 4096 across |
| Shore map, aircraft paint | 4096, 2048 | 2048, 1024 |
| Ground tiles | down to 0.3 m a pixel, all round to 900 m | one level sooner, all round to 220 m |
| Ground mesh | full grid near | half grid near, quarter grid beyond |
| Trees and hedges | all, to 5.2 km and 1.9 km | 45 per cent, to 2.6 km and 0.9 km |
| Waves | 24 | 13 |
| Cloud walk | half size, 110 steps | two fifths size, 44 steps |
| Grass by the runway | 34,000 tussocks | none |
| Rocks | to 2.6 km | to 1.3 km |
| Chimneys, field walls | drawn | left out |

Baked, so nothing to drop: sky light, ground occlusion, cloud lighting, tree and rock shading. There is no
shadow pass and no post chain, and the one extra target is the small cloud picture, on either tier.

Counts from the running page in headless Chrome, seven fixed views, phone drawn at 1266 x 585:

| | Desktop, 1920 x 1080 | Phone |
|---|---|---|
| Triangles | 346k to 1,052k | 167k to 330k |
| Draw calls | 122 to 202 | 107 to 156 |
| Textures in memory, uncompressed with mips | 491 to 559 MB | 253 to 336 MB |
| Sent before the first frame, compressed | 8.3 MB | 9.0 MB |

The texture figure is worked out from sizes, not read from a driver. The phone's is too high. The next steps
are a compressed GPU format for the ground tiles (a quarter of the memory or less), smaller cloud sheets and
a half-size sea map. The phone also sends more than it should: the plant and cloud files want phone copies.
Neither has been tried on a real phone.

## Frame times

`slice.fly(60)`, 3,600 frames, each timed until the GPU has finished it, on a GTX 1660 in Chrome (Direct3D 11):

| | Median | 95 in 100 | 99 in 100 | Over 16 ms | Worst |
|---|---|---|---|---|---|
| Desktop, 1920 x 1080, first flight | 7.4 ms | 10.7 ms | 13.6 ms | 26 | 239 ms |
| Desktop, second flight | 7.4 ms | 11.2 ms | 13.6 ms | 25 | 497 ms |
| Phone parts, 1266 x 585 | 7.2 ms | 10.6 ms | 12.3 ms | 18 | 236 ms |

Open: seven or eight frames in each flight stall for more than 100 ms, mostly at different places each time.
The cause is not known. The timed flight now records, for each slow frame, the time spent before the GPU and
the tiles that arrived, and `tools/picture_shots.mjs` times the same page idle, to tell the page from the
machine.
