# Picture: the plan

Thesis: the frame is the subject. Decide what each part of the picture must do, do the heavy work
offline at the resolution it is seen at, and keep the page to one forward pass with no shadow maps, a pass for what
hangs in the air and the finish: contact shade, reflections on the aprons, a settled history, blur, glow and grade. The light in all five concepts is one thing: a dusk after rain, with the sun behind a deck of
cloud and a clear slot at the horizon. There are no cast sun shadows in any of them. So the light can be
baked: sky light, occlusion and a soft directional term go into the ground, the cloud and the models.

## What each part has to do

| Part | Job in the frame | How it is drawn | Running cost |
|---|---|---|---|
| Sky | The top half: a heavy, varied deck, closed and dark to the left of the runway, with a thin broken gold band under it on two sides | A volume of cloud marched offline into one 8192 x 2048 panorama, rows packed towards the horizon; overhead, where it is plain, its shader lays shelves and lumps from the baked cloud cube in the plane the deck hangs in | One full screen lookup; overhead a few of the cube and of noise as well |
| Cloud banks | Depth in the air, something to fly through | Each bank is a heap of lobes laid into a coarse grid on load, with the sky and slot light that reaches each cell; a 128 cube of baked billow and wisp gives it form at five scales. Walked in up to 128 steps into a half-size picture, each ray as far as the first solid thing, with three looks towards the light at every step inside cloud | One pass at a quarter of the pixels, only where there is cloud |
| Land | Dark, varied, real places; never one brown sheet | A quadtree of 512 px tiles painted offline from the map data at up to 0.3 m a pixel, sky light and occlusion already in them, wetness in alpha; heights in the same file | One texture lookup, one mesh a tile |
| Near ground | Holds up at 10 to 60 m, where a tile runs out | Noise evaluated in the shader at the scale of the pixel, faded out by footprint | Near pixels only |
| Rock and surf | The coast's edge | Eight blocks of broken granite, jointed and split offline, in two weights, placed some thousands of times over rock raised in the heights; painted from three sides so nothing is drawn out down a wall; foam is drawn by the sea from a baked distance to the waterline | Part of land and sea |
| Sea | Scale, a silver sheet under the bright band, no repeat | One sheet; a sum of waves in unrelated directions, each removed as it falls under a pixel and turned into roughness, reflecting the panorama; facets that lean away mirror the low band and lay the sheet, in patches | Arithmetic, no tiled map |
| Trees, hedges | Give the land its grain at 300 m | Crowns built and shaded offline from several heights, one quad each; hedges on their banks, with granite walls along some of them | Instances |
| Houses | Read as houses, some lit | Walls and pitched roofs from the real footprints, built on load; each room is lit or dark by the shared town's own lot. Panes fade between 520 and 1,000 m and each building becomes a few separate points of light | One mesh a cell |
| Lamps | The scale of the place at dusk | The shared airfield lamps (1,193) and town lamps (4,276), the coloured strings along St Aubin's Bay (1,603 bulbs), rooms, cars, boats and 50 sea lights, all through one rule from candela to brightness. They are laid on after the history, tested against the depth of the solid scene | Points, a few draws |
| Light on the ground | The pools under the lamps | The shared town's light map, read in the land shader | Four lookups |
| Terminal and hangars | Something to steer by on the approach | The old rendered building with its lookout, the glazed hall under six vaults and the pier of gates on their real outlines; heights and roof shapes are estimates | Joined by material |
| Pavement | Half of three frames: wet slabs and pools | The shared pavement map: 80 cm for the whole field, 20 and 10 cm pages round the eye. Slabs, joints and wear are its own, and each slab has its own film of water and its own lean, so neighbours give back different sky; joints cut the shine and pools have a wide dark margin. The shade under the aircraft is the finish's contact shade; none is baked in | Near pixels only |
| Grass by the runway | Something to pass over | Tussocks in a square that wraps round the camera, kept off the concrete by a baked map of distances | 48,000 instances |
| Aircraft | The one bright, precise object | Our own airframe, lofted and painted offline, sky occlusion at every corner, mirrored light from `dayLight`, scattered light by its own sum with a broad sheen | About 40 draws |
| Air | Separates near, middle and far | One function in every shader: extinction by colour and height, towards the colour of the horizon in that direction | A few instructions |
| Light | One dusk on everything | `dayLight` from the shared finish, made from the sky panorama. Solid materials end in `sent(sky light, own light, place)`, and alpha is the share that came from the sky | Lookups in the surface shader |
| Finish | Weight, steadiness, one picture | Contact shade on sky light only, reflections on the aprons, the history that settles edges, lamps laid on after it, blur, glow, then the grade | Times below |

## Sums

- A 1920 wide frame at 50 degrees needs about 22 pixels a degree. The panorama gives 22.8 across and
  about 35 near the horizon.
- Ground seen from 60 m at a slant of 200 m is about 0.17 m a pixel; from 300 m, 0.3 to 0.6. Tiles reach
  0.61 m over the slice, 0.3 m at La Corbiere and 1.2 m over the rest. Below that is shader detail.
- First frame target 12 MB: engine and place data about 1.5 MB compressed, sky under 2, puffs under 1,
  aircraft under 1, first tiles 3 to 4.
- A tile is 1.4 MB in memory with its mips. 150 tiles: 210 MB on a desktop. A phone holds 48
  to 120, packed, at 0.35 MB each.

## The frame

The page draws with `Frame` from `rebuild/shared/finish/frame`, in this order: solid scene, contact shade, reflections, the join of the two, what hangs in the
air, the history, lamps, blur, glow, grade. `rebuild/shared/finish/JOINING.md` has the rules a new material must keep, the switches and what the join gave up.
The rest of this section describes `frame.js`, the plain frame, which `?finish=off` still draws with.

Sky, ground, sea, lamps and aircraft go into one half-float target with four samples and a depth that can be
read. A pass turns that depth into metres. The cloud is walked against it and laid over, then spray and engine flame are
added, each asking how much cloud stands in front of it. The last pass grades the whole picture. Lamps, fire and lit
rooms may be brighter than white, which gives a later glow something to work from. The order and the names follow the
separate finishing work, which has now taken its place: solid scene, distance, a drawing of what is in the air
with `depth` in metres, then the picture.

## The slot

There are two openings, centred on headings 028 and 248, because the runway and St Ouen's Bay both look towards light in the
concepts. Between and behind them the deck runs on to the horizon and the sky there is dark. A low tail of the first
opening reaches a little left of the runway's end.

## What the water does in the concepts

Read off `concepts/landing.png` with the runway laid out flat (22 m over the ground, 45 m between the edge lines, 125 to 425 m ahead), and by eye off the
ramp and take-off frames. This was written after a first trial of the new pattern and before it was settled.

- **Where.** Two wet zones, about 6 to 12 m either side of the middle and thinner out to 19 m; the right one is wider. Within 5 m of the middle there is
  hardly any: a strip of plain dark concrete runs the whole length.
- **Threads.** Bright lines a quarter to half a metre wide run dead straight along the joints and cracks, at about 7, 10, 12 and 17 m to the right and 8, 11 and 17 to the
  left. They can be followed for 100 m, but every few metres they thin, bead or stop. Not one bends.
- **Pools.** Between and beside the threads lie pools 1.5 to 4 m across and 10 to 25 m long, made of close fibres that run up the runway. They go
  from grey to silver without a hard edge, and only the core is bright. Over 130 of 255 a run across is 0.6 m at the middle and 4.3 at the
  ninetieth in a hundred, and 7 and 22 m along.
- **Where they break.** At the joints that run across, every 25 to 30 m. Water banks up on the far side of such a joint for 2 to 4 m, cut off straight at
  it, and reaches from one thread to the next. A whole block between two joints can be a step paler than its neighbour.
- **Between.** Blue grey concrete at 73 to 99 of 255, faintly combed along the runway. Half of the ground is under 99; a quarter is over 130, an eighth
  over 160 and a fortieth over 190.
- **On the ramp** there is no lane. The unit is the slab: whole slabs a step paler or darker, soft grey bands with torn ends lying across the view, open black joints, and
  nothing near white. Its runway beyond is dark, with a few pale combed lines.
- **At take-off** the water is broad and dim, cut by the joints, with silver and a little gold only beyond 60 m on the right.

What stood before had one torn sheet a side with a level top, and its long noise was read across a line that wandered by a metre: that was the wriggle.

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
| Cloud walk | 0.48 of the size, 112 steps | two fifths size, 44 steps |
| Grass by the runway | 48,000 tussocks | none |
| Surface sets | 512 pixel pages | the same |
| Finish | the normal level | the phone level: shade and glow, without reflections, history or blur |
| Rocks | to 2.6 km | to 1.3 km |
| Pavement pages | five of 10 cm, twelve of 20 cm | six of 20 cm |
| Light on the ground | every 4 m | every 8 m |
| Cars | 3,000 | 1,500 |
| Ground tiles in memory | as they come | packed on the card into ETC2 or DXT5 blocks, a quarter of the size |
| Chimneys, field walls | drawn | left out |

The packing is a pass on the graphics card as each tile arrives, so the files are the same for both tiers and
nothing larger is sent. Drawn on a desktop card beside the plain tiles, a landing frame differs by half a level
in 255 on average.

Baked, so nothing to drop: sky light, ground occlusion, cloud lighting, tree and rock shading. There is no
shadow pass. The extra targets are the half-float frame, its depth and distance, and the small cloud picture, on either tier.

Counts from the running page in headless Chrome on a GTX 1660, eight fixed views, phone drawn at 1266 x 585:

| | Desktop, 1920 x 1080 | Phone |
|---|---|---|
| Triangles | 618k to 3,476k | 291k to 1,498k |
| Draw calls | 150 to 233 | 120 to 176 (117 to 172 in the first stage) |
| Textures in memory, worked out from sizes | 966 MB at most | 217 MB at most (142 to 152 in the first stage) |
| Received by the page at its first frame, the page's own count | 10.3 MB | 11.2 MB |
| Sent by the server at that same moment, the server's count | 15.1 MB | 14.7 MB |
| Sent by the server when every part is ready, the server's count | 20.6 MB | 15.9 MB |

The figures in this table and the next are from the third pass's last stage, `c52de14`, both tiers in one run, **before the finish was joined**. Those since are under "After the join".

The limit is 12 MB for the first frame. By the page's own count it is met; by the server's it is not. The server's is higher because finer tiles are already on
their way when the first frame is drawn, and it changes from run to run with how many are.
Earlier editions of this table gave 17.2 and 15.6 MB as the totals when ready. Those were the server's totals when the tool first
noticed the first frame; the build they described had sent 19.2 and 16.0 MB when ready.

Two of the phone's limits are missed and left so on purpose, since looks come first in this pass: no draw call or texture total was to
rise. The savings wait until the picture is settled.

The one linear frame, its four samples, depth and distance come to 72 bytes a pixel: 142 MB on the desktop and 51 MB on the
phone, which is the whole of the phone's rise. The canvas used to hold samples of its own that this figure never counted.
Two calls more are the passes for distance and grade. Two samples in place of four would give 17 MB back on the phone.

The texture figure also counts tiles held ready for use again, which the older one left out. The most triangles on
either are at the lighthouse reef, where the granite blocks are. The phone still sends the desktop's plant and cloud
files. None of it has been tried on a real phone.

## Frame times

3,600 frames a flight, each timed until the GPU has finished it, on a GTX 1660 in headless Chrome (Direct3D 11).
The plain path is the first pass's; the hard one climbs through the left-hand bank (318 frames inside cloud),
passes low over the reef and flies the whole approach.

| | Median | 95 in 100 | 99 in 100 | Over 16 ms | Worst |
|---|---|---|---|---|---|
| Desktop, 1920 x 1080, plain | 9.5 ms | 12.2 ms | 15.6 ms | 33 | 29 ms |
| Desktop, hard | 9.4 ms | 21.6 ms | 25.2 ms | 388 | 63 ms |
| Phone parts, 1266 x 585, plain | 8.2 ms | 11.9 ms | 14.9 ms | 32 | 32 ms |
| Phone parts, hard | 8.2 ms | 11.5 ms | 13.6 ms | 22 | 31 ms |
| Desktop, held for 300 frames, eight views | 8.6 to 12 ms | 9.1 to 12.4 ms | | 0 to 1 | 10 to 28 ms |
| Phone parts, held for 300 frames, eight views | 5.5 to 8.3 ms | 8.3 to 9.9 ms | | 0 to 2 | 10 to 29 ms |
| Nothing drawn, for the floor | 2.8 ms | 3 ms | | | 25 ms |

The limits are 10 ms for the median and 16 ms for the 95th percentile. Still over them on the desktop are the hard flight's 95th percentile and
the held medians of coast-low (12 ms), takeoff (11.5 ms), cloud (11.4 ms). Inside a bank, the first sixth of the hard flight, the median is 18.2 ms
(20.3 before) and nearly all of the slow frames are there. The likely reason, read from the code and
not measured part by part, is that a walk that starts inside cloud meets it at every step. Asking for the light at every third step took 1.6 ms
off. Longer steps showed as a weave over the whole cloud and were taken out again. What is left to try is a smaller cloud
picture while the eye is inside, or frames that share their rays over time once the finish keeps the last one.

Why the phone parts take as long as the desktop's: they are not held up by the page, whose own work is 1.3 ms of the
8.2, and about 3 ms of every figure is the timer itself. What is left is waiting on the card. It has about a third of the
pixels and a third of the triangles to draw and still takes as long, which fits a card that lowers its clock when a paced 60
frames a second leaves it idle. The held views fit that too: the view does not move, yet most take 4.5 to 5.5 ms for its first
hundred frames and 6 to 8.6 ms after that. The clock itself was not logged. These times therefore say nothing about a phone.

The key-flown check now also lets a bomb go, waits for its burst, dives until the aircraft breaks up or hits, and starts again.

Earlier runs stalled for 100 to 500 ms several times a flight. The timer made a new message channel for every
wait, thousands a second, and each stall was the browser clearing them away: the heap fell by 10 to 39 MB in
the same frame, and the stalls came just as well with nothing drawn. With one channel kept for every wait those
stalls went, and the page's own animation loop has no frame over 50 ms in 25 seconds of keyed flight. In the last run one frame of
the desktop's hard flight took 63 ms, 60 of them waiting on the graphics process; the two runs before it had none there, but single
held views in the first of them reached 66 ms on the desktop and 58 ms on the phone, and some runs that draw nothing have one frame of about 110 to 123 ms.

### After the join

GTX 1660, 1920 x 1080 for the full parts and 1266 x 585 for the phone's, milliseconds, median / 95th percentile, flights median / 95th / 99th. Full parts at 0b50136;
phone parts and the finish's share before the last changes to levels, which alter numbers in the shader and next to no work.

| Pose | Joined | The finish's branch | Phone parts | The finish: all parts on less all off |
| --- | --- | --- | --- | --- |
| ramp | 13.1 / 13.6 | 11.7 / 12.2 | 7.8 / 10 | 3.2 |
| takeoff | 15.2 / 19.6 | 13.1 / 13.6 | 8.6 / 9.3 | 3.8 |
| cloud | 13.5 / 14.5 | 13.4 / 14.3 | 6.4 / 10.7 | 1.6 |
| bomb | 9.9 / 10.5 | 9.1 / 9.7 | 8.1 / 8.8 | 1.7 |
| landing | 12.4 / 12.9 | 10.7 / 11.2 | 7.2 / 10 | 3.2 |
| coast-low | 14.5 / 15.3 | 11.5 / 12.1 | 8.6 / 9.4 | 2.6 |
| town-far | 9.9 / 10.3 | 12.2 / 12.7 | 8.2 / 8.9 | 1.5 |

| Flight, 3,600 frames | Joined | The finish's branch | The picture before the join | Phone parts |
| --- | --- | --- | --- | --- |
| plain | 11.9 / 15.4 / 18.9, 117 over 16 | 10.7 / 13.0 / 17.4, 46 over 16 | 9.5 / 12.2 / 15.6, 33 over 16 | 8.2 / 11.8 / 15.4, 28 over 16 |
| hard | 11.4 / 24.1 / 27.3, 588 over 16 | 10.4 / 25.5 / 29.8, 425 over 16 | 9.4 / 21.6 / 25.2, 388 over 16 | 8.4 / 11.8 / 15.7, 33 over 16 |

| Seven poses | Full parts | Phone parts |
| --- | --- | --- |
| Triangles | 711k to 3,568k | 292k to 1,499k |
| Draw calls | 216 to 309 | 131 to 192 |
| Textures at most | 1,077 MB, at coast-low and town-far | 241 MB |
| Received by the first frame, the page's count | 13.4 MB | 14.4 MB |
| Sent when every part is ready | 23.2 MB | 19.1 MB |

The finish keeps to its 4 ms in every pose; its dearest is take-off. Over 16 ms at the 95th percentile: takeoff (19.6 ms), the hard flight (24.1 ms). The first sixth of the hard flight is inside a cloud bank, at a median of 21.1 ms, and most of that is the walk through the cloud: it was 18.2 before the join.
The joined picture is dearer than either side alone. With every part of the finish off in the same trials it takes 10.2 ms on the ramp and 12.3 over the low coast, against 8.7 and 9.4
on the finish's branch, whose land, rock and grass were plainer. What to try first is in `clouds.js`, then blur at take-off and landing (about 1 ms).
The first frame is over its 12 MB limit now: 13.4 MB on the full parts and 14.4 MB on the phone's, against 10.3 and 11.2 before. The light's sky and the surface sets are the difference.

## Working choices of the join

These were made while joining and are open to a better reason. The rule was that this build owns colour, pattern and shape, and the finish owns how light is added up,
what alpha means and the order of the frame. Levels were set by comparing the same views block by block with this build as it was at `d54e7bf`.

- The levels of ground, rock, roads, harbour and aircraft stand on gains, listed in `JOINING.md`, because the light part reads less from the sky than the old
  `fill` did. Land, sea, fields, rock and roads came out within about 5 per cent of the old picture.
- The aircraft is lit as before the join: most of its light comes from the two openings in the cloud, a little greyer than the sky sends it, with a broad sheen on its
  matt paint. A single gain on scattered light had made it flat, too light at take-off and too dark over the coast.
- Standing water on the runway is a little rough. As a perfect mirror it picked single bright gaps out of the deck and showed them as white flecks. On the aprons it lies
  flat and keeps the sky's own colours, since buildings stand in it and the gold low in the sky belongs there.
- A lamp that is nearly white spreads a nearly white glow. Pure red and green ones spread about a third less than they did, or they ran into a row of beads.
- `apron` is an eighth fixed view, because none of the seven shows the reflections.
- Reheat lights the dry concrete no wider than the tail and fades just above the foot of the frame. The old build flooded a wider patch with orange; the concept has the glow close behind.
- Lamps in open ground, and all lamps a long way off, are brought forward in depth by what their own size covers on the ground. Now that the pavement and land write
  depth, the lower half of each was buried: the centre line had gone after four lamps and the island's lights had gone from the cloud view.
- Wet roofs keep the old sheen of the low sky, or every slope in town is the same dark.
- The cloud's light is leant towards blue by the two factors where `over` and `under` are set in `clouds.js`. The finish's plain factors turned the banks brown.

## Working choices of the third pass, first stage

These were made while building and are open to a better reason.

- The woods within 620 m of the airfield are painted and planted as heath, the ploughed ground within 420 m as
  grass, and nearly all bushes inside the airfield's own ground are left out. The concepts have open ground there;
  the map has small woods.
- Main country roads are dark between villages unless the map marks a stretch as lit.
- The strings along the bay follow the promenade in the map. Their colours, spacing and height are estimates, and
  each bulb drawn is given the light of four.
- Airfield lamps are turned down from full strength, as a tower does at dusk. The factors are in `lights.js`.
- Street lamps far off are drawn a little stronger than a straight reading of their light, because a picture has
  less range than an eye.

## Working choices of the third pass, second stage

Also open to a better reason.

- The land's paint was lit offline by an even grey sky. The new sky sends down less light and bluer, so the land shader
  turns the paint down by one colour (`DAY` in `land.js`) in place of a new bake of every tile. The two are the same as
  long as the bright quarters stay where they are; the paint still leans to the old headings, less than 12 degrees off.
- The aircraft is given 1.4 times the sky's light. By the sky alone it is a dark shape, where the concepts have it as the
  brightest solid thing in the frame.
- How much of the bright band reaches a piece of sea is a slow noise and is not worked out from the banks overhead.
- A bank is not solid round the eye. It opens into rooms about 500 m across, lit from the open side, so that flying through one
  has something to pass and a way out: within 900 m of an eye in clear air, and out to 2 km from an eye deep in the bank.
  From outside the same bank is closed.
- A bank's lobes hang at uneven heights and the whole heap leans a little, so its base is broken. The bend in its sides turns
  with height; without that, a bank seen from beside it stood in straight curtains.
- The lumps under the deck are strong in some places and nearly absent in others, by a slow noise. Even strength all over
  looked like fur.
- Bright rims come from how much of the whole ray is cloud, not from the cloud at one point.
- Banks are kept out of the bright quarter beyond the runway. The three long low ones once placed there by hand went in the fourth pass.
- The haze takes less than half its colour from the horizon behind it. All of it made the far sea pink.
- The two smallest scales of the cloud fade out with distance, so far banks have rounder edges than near ones.
- `tools/picture_sky.py` writes both sizes of the sky and nothing tidies it afterwards.
- Anything that reads `slot`, `field` or the panorama to bake light of its own has to be run again after this sky.

## Working choices of the third pass, third stage

Also open to a better reason.

- The land was painted again with the light of the two openings in it, so `DAY` in `land.js` is now a plain darkening and no longer a
  change of colour. Plants and the cloud volume were not run again.
- Low ledges of rock stand off the shore (`shoal` in `tools/picture_land.py`), broken by noise. The map has none of them: where they lie is
  invented. They are kept off the town's front and out of the three open bays ("Working choices for the three open bays").
- Terrain, blocks and outcrops take one granite from `GRANITE` in `glsl.js`, dark at the waterline and paler above it.
- Reheat on the wet is worked out for three points along each flame, by which way a facet has to lean to send it to the eye, so the
  streaks run towards the viewer from any side. Painted lines take little of it, or the centre line
  becomes a third streak.
- Runway paint is lifted well above its dry reading, or it is lost in the sheet of water at a low angle.
- Heath and grass near the eye are drawn along the way the ground runs, which gives the look of speed without a blur pass.
- The chase stands further off when low. The landing view is taken nearer the threshold and from higher than the chase, so that
  the runway is seen past the aircraft as in the concept; `landing-old` keeps the earlier framing beside it.
- The legs of this airframe are short, so the wheels show from beside and below and not from behind and above. The nozzles are left for
  the new airframe and the pass that follows it.
- Everything that hangs on or comes out of the airframe reads its place from `mounts.js`.
- A bomb let go with F falls along its own path and bursts by what it hits, with the shared ground's blasts.

## Working choices of the third pass, fourth stage

Also open to a better reason. This stage settled a critique of the whole picture.

- The aircraft takes a stronger, cooler reading of the daylight than the ground does and a broad sheen from the openings. This
  replaces the plain 1.4 times.
- The harbour is a mesh of its own (`tools/picture_harbour.py`, run as `python tools/picture_harbour.py BAKE OUT` after the land), with vertical walls
  and flat quays from the mapped outlines. The quay height, 3.4 m over the sea, is an estimate, and pontoons are drawn as flat strips.
  Rock and surf are kept out of it, and the third channel of the shore maps says how sheltered the water is.
- Inside built-up ground the paint is paving, yards and gardens in place of heath, and streets have kerbs and pavements at an assumed width by class.
- Near roads are drawn in the shader from `data/lanes.webp`: how far across the nearest road a point is, and what kind of road. It covers the
  6.5 km round the airfield, desktop only; beyond it, past about 170 to 320 m, and on the phone the baked paint stands.
- The sky is one dark deck in broad shelves over a thin broken band of light, with a bank of cloud standing in each opening. Overhead the
  forms are read from the baked cloud cube, since the panorama has the fewest pixels there.
- Three large systems stand off to the sides, and the cloud view is two masses round an opening. This line used to say that the scattered
  banks were gone. They were not: twelve single banks were still placed by hand, four of them in no staged view. The fourth pass took those four out.
- Deep inside a bank the view is shorter, the steps are shorter near the eye, and torn cloud is lit from the open side.
- Slopes (`dFdx` and its kin) are taken before anything branches. Taken inside a branch they drew a dotted white line along every edge between sand and
  rock, on Direct3D only. `tools/picture_check.mjs` fails on one, and on a step whose edges run from high to low. The second and third
  stages both left such steps; there are none now.
- Ground at the waterline ends in a torn line drawn by noise, not along the sides of its own triangles.
- The landing view has the aircraft 28 m further from the threshold and 2 m higher than in the third stage; `landing-old` is as it was.
- After any crash the aircraft is no longer drawn. One that breaks up at height burns there, not on the ground below.
- In the bomb view the falling bomb is drawn nearer the camera than before, and in flight the camera leans in and down after it for 1.6 seconds.

Still short: the legs and the pipes wait for the new airframe. The sky over the ramp and the cloud views is darker than in their concepts. From the air the
foreground is still too light and the near and far land too close in tone. The centre line still shows between the two streaks of reheat in the staged take-off.
Near fields are soft from under 15 m; large flat roofs in town are plain; and nothing has been tried on a real phone.

## Working choices of the fourth pass, all of it together

Also open to a better reason. The clouds, the ground and the sky were merged into the joined picture, the light was made again from the new sky, and these levels
were then set by eye against the concepts, with the old joined picture beside them.

- Standing water on the runway, and the wheel lanes where they are wettest, give back the low sky at up to 2.9 times its softened level. The brightest
  hundredth of the runway at landing went from 135 to 186; the concept has 207. The effect fades inside 170 m of the eye, down to under a third at 35 m, because
  close to, soft bright patches read as ice.
- Paint beyond 60 to 150 m gets more light, up to 3.3, and slightly warm. Near the eye it keeps 2.3, or the centre line becomes a third streak behind the pipes.
- The aircraft's upper side gets less light than before, since the deck over it is darker now.
- Cloud is lit more evenly from top to foot, so the big masses are nearer the deck behind them and the low puffs no longer outshine it.
- Grass and heath within a few hundred metres are darker, and land beyond about 2.5 km a little lighter. At .62 near the eye the fields away from the runway went almost black; it is .76.
- Haze seen looking down takes its colour from a wider piece of sky. Read as narrowly as at the horizon, a short gap in the cloud laid an upright bright band over the land.

## Working choices of the fourth pass, runway, views and aircraft

Also open to a better reason. Where these differ from the section above, these are the ones in the code.

- Between the runway's edges, water has its own pattern. It lies in the two tracks the wheels wear, about 8.6 m either side of the middle, with a fainter
  one near each edge. Sheets with torn edges come from three scales of noise, the longest about 50 m along the runway and a metre or so across. The concrete between
  is damp and matt. The older pattern still serves the aprons and taxiways, where the reflections were built on it.
- Standing water is uneven in brightness. As one flat level it read as spilt paint. How much of the bright low sky it takes depends on the angle it
  is seen at and no longer on distance.
- The noise must run straight across the centre line. A separate offset for each side put a jump there, and that jump was the hard edge in the fire's reflection.
- Under the threshold's bars the ground is held drier, so that the bars show. Paint beyond 45 to 130 m gets 5.6 times the light, leant warm by
  1.30 1 .90, and keeps its cover at a distance. The bars at landing are still a little blue and dull: 109 against 132 in the concept.
- Water thins out beyond about 650 m along the runway, where the take-off view stands: its concept is mostly plain dark concrete.
- Joints vary in strength one by one, the ones across are weaker than the ones along, and water hides most of what lies under it. The shoulder's joints
  are drawn no wider than they are.
- The landing, ramp and bomb views are framed nearer their concepts. Only the staged views moved, not the camera that follows a flight.
- Field lamps are smaller and dimmer, the green threshold bar most of all. Town lamps are unchanged.
- The aircraft takes a third less light above 450 to 850 m. Height stands in for the cloud round it. The falling bomb has a pale nose and a brighter top.
- Lit rooms run from dim to bright, and the lowest storey of a building is darker.

## Working choices of the fourth pass, land, sky and the light in the cloud

Also open to a better reason. Where these differ from the sections around them, these are the ones in the code.

- The open ground behind the bay is moor and not fields: broad patches of olive grass, brown bracken and nearly black heather, with strips of wet gravel on the
  level. Fields are closer to one another in tone, their rows and furrows about half as strong, and their hedges paler. Fine speckle was what made the island one dark mat from the air.
- Pools are fewer and narrower: beads along the drains, and thin strips where the ground is level. Their brightness is uneven, as wind would leave it.
- Grey paint is paving. The test had been made in the wrong units, so that streets, yards and quays in the town were given grass, which was the bare mud between the buildings.
  Paving is smooth and takes the blue of the sky, less so from far off, where estates read as snow.
- Broad light and dark over about 2.6 km, slopes that look to the openings lighter from a distance, and dark growth darker still and browner from 180 m up. Near the
  eye the same dark growth is lifted, or a hillside of heather is black. The gains near and far are in `JOINING.md`.
- Water stands along one edge of a road at a time, seldom, and not at all from more than 60 m up. Along both edges it read as painted dashes.
- Grass close to the eye is walked through as tufts in five steps. Before, noise was combed along the line of sight, which looked like a smeared photograph.
- Wet rock and weed keep their middle tones close to; from a distance they are as they were.
- Above about eight degrees the level shelves of the deck give way to heads of cloud packed side by side, paler and less blue in the creases, more so towards the two openings.
  One sky serves every view and their concepts disagree. Landing, which shows eleven degrees, was matched first, so the ramp and cloud skies stay darker than theirs: 101 against 135 and 111 against 144.
- Overhead the page lays the same heads itself (`under` in `sea.js`).
- Inside a bank the light is slate: about 80 of 255 where it was 137, with one side darker. What is nearly closed is closed, because the bright horizon showed through as a line.
- The tops of the masses are lighter and their feet darker, and below 1000 m less light reaches a cloud, so that the low puffs stand back from the masses over them.
- The second mass on the right of the climb is wider and flatter, so that its scraps no longer close into a ring.

## Working choices of the fourth pass, clouds

Also open to a better reason. Shape and placement only; the light in the cloud was not touched.

- No cloud may show an outline that closes all the way round, from either runway end, the harbour or above. Four single banks that belonged to
  no view are gone. What is placed now is the climb's two masses (fifteen banks) and three chains of nine.
- The sky's deck is a picture at no distance, so nothing can be lifted until it touches it. Each bank thins out with height instead, by a torn
  line and not a level one, until the deck behind shows through and no top edge is left.
- The chains have no shoulders and no loose scraps beside them, only curtains hanging out of the middle.
- The climb's two masses are whole only for an eye on the climb's own line: between about 750 and 1,200 m up, within about 900 m of the line, and from
  about 8.2 to 9.8 km out. From anywhere else over the bay, a long final included, their ends and loose scraps showed as closed outlines.
  On the way in or out a mass is eaten from below and from its edges, so it draws up into the deck and does not turn see-through.
- Everything that hangs fades as the eye climbs from 650 to 950 m, before it is level with the curtains and could see round them. The climb's masses
  go between 1,150 and 1,500 m. Over that there is open sea and the deck, and no cloud below.
- The right-hand mass is made of the same lobes as the left at three distances, with rags under it and thin scraps reaching over the gap.
- Pale holes came from banks two or three cells thick, which the tearing went right through. Those banks are gone or are now scraps.

Still short here: the two pale puffs at the bottom of the cloud view are soft, and none passes in front of a wing. That needs the cloud's own light
and its finest scales near the eye, and a grid finer than its 100 m cells. A turn of 30 degrees or more to the right on the climb's line shows the far end
of the right-hand mass in clear air. Coming on to the line, the masses form in about seven seconds at 200 m/s; that has been judged from stills only.

| | Before | After |
|---|---|---|
| Banks placed | 54 | 42 |
| Lobes laid | 2,168 | 1,145 |
| Grid cells with cloud in them | 137,785 (6.6 per cent) | 122,671 (5.8 per cent) |
| Hard flight, median and 95 in 100 | 9.4 and 21.3 to 21.9 ms | 9.4 and 21.4 to 21.5 ms |
| Hard flight's first sixth, inside the bank, median | 18.4 ms | 18.2 to 18.6 ms |
| Cloud view held, median | 11.4 ms | 12.3 to 12.4 ms |
| Plain flight, median | 9.4 to 9.5 ms | 9.4 to 9.5 ms |

The bank, lobe and cell counts are the final ones. The times are not: they were taken before the climb's masses were tied to the climb's line, in one job
on the GTX 1660, two runs of each. Fewer banks bought no speed that shows there: the flights are level, and the cloud view was about 1 ms slower.
The final code was timed against that version in one job on an RTX 5070 Ti, two runs of each, and the two are level: hard flight 3.6 against
3.6 to 3.7 ms, cloud view held 3.3 to 3.4 against 3.4 ms. On the GTX 1660 it has been timed only with the ground, the sky and the finish; `JOINING.md` has those times.

## Where an outside scan or map would help

Nothing was fetched. These are the places where one would show, with the size and terms to confirm before use.

| Where | What | About | Terms |
|---|---|---|---|
| Concrete and asphalt from under 5 m | Scanned wet asphalt and worn concrete, 2K colour, height and roughness | 3 to 6 MB each as WebP, under 1 MB cut to one tile | Poly Haven and ambientCG publish theirs as CC0 |
| Heath and rough grass at 10 to 60 m | A scanned grass and heather ground at 2K | 3 to 6 MB, under 1 MB cut down | CC0 from the same two |
| Cloud edges from under 300 m | A volume of a real or simulated cumulus, cut to 128 a side | 2 to 4 MB, about 1 MB as slices | Several cloud volumes are free to download; none was checked for its licence |
| Low reefs and gullies off the shore | A chart of drying rocks, as outlines with heights | Under 1 MB once cut to this coast | Official charts are licensed for a fee; the open map has only the larger rocks |
| Terminal and hangar heights | Building heights from an airborne survey of the island | A few KB once reduced to this field | The licence of any Jersey survey has not been checked |

## Working choices of the fourth pass, the shape of the ground

Also open to a better reason. Shape, placement and pattern only; light and colour belong to the next piece.

- Rain runs off the land's own heights: the ground is flooded from the sea inwards to find the line every slope drains by
  (`drain` in `tools/picture_land.py`). Pools are beads along those lines, with a few more in level hollows, and rushes follow them.
  A pool has a definite edge: a faint one only showed as a dark stain. From three degrees of slope there is only a wet film. Pools over 25 square metres in open country fell from 3,466 to about 640.
- Mapped ponds are kept only where the ground under them is nearly level; the map draws two as wide marshes over a slope.
- A track is two worn lines with grass between, uneven in width and in places nearly grown over. Its corners are rounded by a few
  metres; its line is the map's. Paths for feet are fainter than those for wheels, or from 200 m the mapped web over
  the dunes reads as scribble. Tracks are no longer in `data/lanes.webp`, so nothing draws them as a strip near the eye.
- In the town each building has a plot of its own, the ground nearer to it than to any other, paved, yard or garden by how close the
  buildings stand. Works and quays are slabs, old tarmac and painted bays turned to the nearest building, with like beside like. Which slab
  goes where is invented. Ground over 60 m from any building belongs to none, so that neighbouring tiles agree on it.
- Town ground too steep to build on is left wild. In the works, well away from the sheds, about a third of the large lots are rough
  grass and a quarter crushed stone with heaps, and a rough bank runs above the rocks; paved from side to side it read from
  600 m as one brown slab.
- A building on a slope stands on the low side of it, so 399 of 10,684 were wholly or partly under the hill behind them, the fort above
  the harbour among them. `tools/picture_town.py` gives them walls high enough to clear it, by one floor at most for the small ones.
- The filled ground south of the harbour is levelled between 3 and 8 m over the sea and is no longer rock in the shore map.
- The town has one finer level of tiles than before. The paint is plainer than it was, so the whole folder is still smaller.
- Run in order: `picture_land.py`, `picture_harbour.py`, `picture_kit.py`, `picture_town.py`. The town script now also clears
  plants from hard ground, so it goes last.

## Working choices of the fifth pass, the runway's water and concrete

Open to a better reason. Where these differ from the fourth pass's runway section, these are the ones in the code.

- The water runs dead straight. Nothing bends the line it is read across; that bend was the wriggle.
- Threads lie on every 3.19 m along the slabs and are broken into beads. Two wet lanes, at 9.7 and 16.6 m from the middle, hold most of the water, with a dry strip between.
- Blocks of 25.5 or 34 m each have their own wetness. Water is held against the joint at the end of a block for a few metres and stops there with a dark line.
- Pools are combed: fine fibres along the runway, so a wide pool still reads as many narrow ones. Near the eye standing water loses most of its brightness and is banked less at the joints,
  or it reads as spilt paint.
- Before the threshold water lies slab by slab in torn patches, each slab a step paler or darker, as on the concept's ramp. No threads there. Thin bands across were tried first and read as sideways motion.
- From 560 to 820 m along, and under the threshold bars, the ground is drier. This and a thinner film brought the take-off runway down.
- The shoulder's wet marks are stretched along the runway, and more of it shines, which lifted the ground left of the nose at landing.
- The coarse noises that only stir the water's face lost two octaves each on all concrete; the apron and taxiway look the same with and without.
- Cost on a GTX 1660, median / 95th percentile, 300 frames, old and new in one job: landing 12.1 / 12.6 and 12.4 / 13.0 ms, ramp 12.6 / 14.2 and 13.0 / 13.8,
  take-off 14.2 / 16.9 and 14.1 / 16.2. Two earlier pairs, before the last change to
  the pattern, had landing 0.2 ms cheaper than the old one, so the difference is about as large as the spread between runs.

| Mean brightness of 255 | Concept | Before | Now |
| --- | --- | --- | --- |
| Landing, middle of the runway | 107 | 102 | 99 |
| Landing, threshold bars | 107 | 101 | 96 |
| Landing, concrete left of the nose | 100 | 85 | 91 |
| Take-off, runway on the right | 83 | 106 | 78 |
| Take-off, far on the left | 80 | 104 | 93 |
| Take-off, near on the right | 46 | 55 | 50 |
| Ramp, runway beyond | 89 | 82 | 89 |
| Ramp, apron on the left | 51 | 49 | 45 |

Still weak: at landing the pools are wider and paler than the concept's fine threads, and the ground left of the nose is still darker than it;
the far left at take-off is still lighter, 93 against 80;
take-off has none of its concept's gold beyond 60 m; the shoulder's water is soft where the concept's is torn; the edge
lines have a saw tooth close to; the two aiming blocks are grey and flat.

## Working choices of the fifth pass, clouds, sky, fields and sea

These are the building agent's choices and are open to change. They replace what the fourth pass says on the same points.

- Clouds are to be soft and in strands. Density gathers from nothing over some hundreds of metres, so there is no skin. The finest noise is read at
  a place pushed about by the larger noise, which draws it out into strands, and it eats only the rim.
- The climb's two masses now stand in the air for an eye anywhere. Before, they grew out of clear sky within about three seconds on the
  climb towards the island. The rule against loose cloud is dropped with it: thin sheets hang under the deck between the two, with six loose scraps
  below. Only the chains to the sides still fade, between 900 and 1,500 m of height.
- The cloud walk pays for that by taking longer steps through empty air, stopping at six per cent of light left, passing over the side chains
  when the eye is up beside the deck, and asking for the light at every second step beyond 900 m. The phone's steps are long, so it reads its noise
  softer in step with them, or the cloud turns to grain.
- Over eight degrees the sky is an underside with height: round heads in three sizes hang from the deck by up to 520 m and are walked through, so a near one
  stands in front of the pale hollow behind. A flat pattern on the deck lay squashed into streaks there, however round it was drawn.
  Under eight degrees, and so in the landing view, the sky has not moved.
- The darkest head has a floor. The panorama's scale for light ends at 0.04, and under it blue ran out before red and left brown patches.
- The sky's own light on level ground is about 6 per cent above what it was, and a little less blue, so that wet concrete keeps its tones.
- Fields are painted a grey olive, and the page knows them from heath by the share of blue in the paint read over a few metres (0.35 to 0.68 of
  the red; heath has less, and paving more). They take no warm push from the air, no black, and past 350 m their banks sink into the ground they divide.
  Every tile was painted again; heights and the tile list are unchanged.
- The bright band on the sea keeps two thirds of its own colour, where it kept two fifths, and is read twice as wide, so the brightest stretch of the
  gold no longer hangs a pale column on the water under it. The air over the far sea is read wider for the same reason.
- Wet rock near the eye takes a sheen on its level tops, and its joints are deeper. A pool is dark at its shallow rim, and its edge runs in and out.
- Seen across the island from its dark side a bank takes on part of the sky behind it past 3.5 km, and heath with fields round it is not darkened.
- Cost on a GTX 1660, median / 95th percentile, 300 held frames, old and new in one job. Desktop: cloud 13.1 / 13.7 and 13.3 / 14.1 ms, landing 12.3 / 12.9
  and 12.7 / 13.3, take-off 14.3 / 16.2 and 14.3 / 16.0, the other views within 0.2. One commit earlier the hard flight was 10.4 / 23.0 and 10.5 / 20.9.
  Phone parts at 1266 x 585: cloud 6.1 / 10.0 and 7.9 / 8.5, the other views within 0.2, hard flight 8.2 / 11.7 and 8.1 / 11.8.

Still weak: from inland, looking south, the two masses are plain dark shapes under the deck; the left one has an orange stain where its edge crosses the gold;
patches of heath near the airport are still very dark; the warmth on the sea is slight beside the concept's; the ramp and cloud skies are bluer and
darker than theirs; the ground left of the nose at landing lost another 4 levels of 255 with the new sky.

## The long frames at take-off

GTX 1660, 1920 x 1080, 300 frames a row, two rounds in one job. `node tools/picture_shots.mjs --pace takeoff,landing` runs it again.

- The frame is close to its limit, and the tail comes with that and not with anything take-off alone draws. Take-off's median is 14.2 to 14.4 ms. Landing is
  12.5 ms and has no tail; with idle work added to the card until its median was 14.8 and 15.0 it had the same tail, 16.5 and 18.6 ms at the 95th percentile,
  and at 16.2 ms it was 21. Take-off with the shade or the history switched off falls to 13.2 ms and the tail goes: 13.8 to 13.9 at the 95th percentile, two to three frames over 16 instead of thirteen.
- In a long frame the card takes its usual 12 ms. What grows is the time the page needs to hand the frame over, from 2 to between 4 and 9 ms.
  Up to two frames in 300 are the browser clearing 32 MB of memory instead, 8 to 11 ms each; at 180 KB a frame that comes about every 180 frames.
- Not the cause: tiles or models loading (none did in the long frames), blur (it stays without it), or showing the frame (it stays when the frame is drawn but never put on the page). Asking for a
  frame less often did not cure it reliably either.
- Not known: what holds the page up while it hands over. The likely answer is the browser's own graphics process falling behind when the card is nearly full, but nothing here proves it.
  Two more things to rule out: with 33 ms between frames the median itself rises to 16.2 ms, so something slows down when left idle; and the timings ran under a limit on the processor's share, which may itself delay the page.
- So the cure is time, about 1 ms off take-off, not a repair. Runs differ: the same build gave 15.6 to 17.6 at the 95th percentile, so one run of 300 frames cannot show a gain under 2 ms there.

## Working choices for the new aircraft

Open to a better reason.

- `jet.js` draws it, from files `tools/picture_jet.py` packs. The nearest level is a file of its own, which a phone never asks for.
- Levels change by how wide a pixel is at the aircraft (.032 m and .11 m, with a twelfth to spare either way). The furthest is used only
  with the wheels up and the pipes cold, since it has neither wheels nor fire in it.
- The paint is lifted by 1.6, 1.8 and 2.0 in red, green and blue and its colour more than halved, in the shader. As painted it came
  out a third darker than the concept's aircraft and greener. Roundels and lettering are held back by the same line.
- The struts and the closing petals move the corners of the shape itself, so the shade, the blur and the picture all see the same one.
- The slats come half out with the wheels down, and further when the wing works hard.
- The landing view flies half a degree nose down from half a metre higher, with a slightly lower camera, so that the main wheels
  show under the wing as they do in the concept.
- The flight model's nose contact is under the drawn wheel (z -3.24, was -4.35). Weight on the nose goes from .216 to .27, and the
  springs were set again so that it stands level at the same height. It leaves the ground at the same speed and place. Braked mains
  hold .505 where they held .45, or the run would be 11 per cent longer. The nose wheel turns through .8 of the angle it had, for
  the shorter distance between the wheels, so a taxi turn is as quick as before.
- `made.*` and `kit.*` had the old aircraft cut out of the files as they stood. A fresh run of `tools/picture_models.py` gives the same
  models except the terminal, which had already moved away from what is shipped.
- Pinned take-off figures in `tools/test_airframes.mjs` were measured again for that: 0.45 m higher, 0.8 m shorter, 0.27 m/s slower after the same time.
- Measured in one job on the GTX 1660, held poses, 300 frames, 95th percentile, before and after: ramp 13.9 and 13.1 ms, take-off 16.6 and 15.0,
  cloud 14.1 and 13.6, bomb 10.4 and 10.3, landing 12.7 and 12.8. About 60,000 more triangles, 30 to 46 fewer draw calls, 1.4 MB more to fetch.

## Working choices for the engines

Open to a better reason.

- `engines.js` holds the flames, the light inside the pipes and the light the flames throw on the metal. `jet.js` only asks it.
- The flame is added up along each ray in closed form: clear gas and a torn sheath in eight pieces (three on a phone), and up to nine
  diamonds that shrink, dim and redden. It starts 1.25 m inside the mouth and stops at the first solid thing. Seen along its length the
  gas is thinned, or it hides the holder and the diamonds.
- Where the pipe is hidden, from the side and from ahead, the flame is held below the level at which bloom begins to matter.
- The bloom is kept off the player's own aircraft (`PLAYER` in the finish), by the picture of what moved. A phone has no such picture, so a
  little glare still lies on the outside of the petals there: about 2 of 255.
- Metal takes the light only where a baked share of the flame can be seen from it (`tools/picture_firelight.py`, one byte a corner). The
  nozzles, gear, doors, canards, slats, airbrake and stores have no share and stay dark. The tails of the stores are over 4 m from the flame.
- The holder lights in .07 s and the pipe round it in .45 s; they cool in .5 s and 1.6 s. At half reheat the flame is 5.0 m long, at full 8.6 m.
- In cloud the flames light the mist round them, very faintly: the cloud close to the eye is drawn thinner than its own figures say, and
  a stronger glow looked like fire in clear air.
- The streaks on wet ground fade from 9 m up and are gone by 21 m. Paint under the glow no longer shows as a pale outline.
- `python tools/picture_fire.py --out out/fire` measures all this offscreen: no light on the spine, the wing's top, the fin's forward part or the petals'
  outsides; light on the foot of the fin and the housing between the pipes; six diamonds or more from the side; what is behind shows
  through. The build before fails it, and so does `--leak`, which lets the light through metal.
- Cost in one job on the GTX 1660, held poses, 300 frames, 95th percentile, two runs each, before then after: take-off 16.2 and 15.4 ms, then 16.0
  and 16.8; cloud 13.7 and 13.9, then 13.8 and 13.7; landing 12.5 and 12.9, then 12.9 and 12.6. The take-off median went from 14.1 to 14.2 and
  14.3. So the engines cost 0.1 to 0.2 ms there, and the 95th percentile moves more than that by itself. One run each: ramp 13.4 and 13.3, bomb 10.4 and
  10.7. Phone level on the same card, take-off median 8.1 and 7.9.

## Working choices where the aircraft meets the new scene

The joining agent's, open to a better reason.

- The runway's middle strip is drier than it was, and that is where the glow of the reheat falls. The glow gathers in the water's own fibres and
  torn patches (`held` in `ground.js`), so it breaks up along them instead of lying as a smooth stain. Brightness is about what it was.
- A dash of the centre line stood out of the glow as a flat bar. Paint and concrete now share a lower ceiling for the fire's light, which rises by degrees, and
  the paint's own daylight is held down along the strip behind the pipes, some 30 m back and 6 m to either side. Dimming the paint alone was tried and drew a pale outline round it.
- The thickness of the cloud round the tail is read between eight cells of the grid. From one cell the glow jumped by a third of its strength in a single
  frame; `tools/picture_check.mjs` holds it to less than a sixteenth.
- Left alone, and weak: water that ends dead along a joint across the runway, which shows as a ruled line at rolling speed.
- Kept as they came: the landing view with its wheels showing, the glow's strength in cloud, the colour of the paint under the new sky.

## Working choices after the check of the whole

The last fixing agent's, open to a better reason. Where these differ from the sections above, these are the ones in the code.

- **Reheat from behind.** Along the flame a ray passes through several steps of it at once, and their light added up to one smooth bar. There the gas is now
  held to what it gives from the side, and dims between one diamond and the next by where the ray passes the middle of the flame; the diamonds are smaller and the
  sheath narrower and fainter. From the side nothing changed. Diamonds with hardly any gas between them were tried and looked like a string of lamps.
- `tools/picture_fire.py` now asks for a dip of a fifth between shapes from the chase camera (five of them) and in the cloud view (three, which is all the foot
  of the picture leaves). The build before gives two and one. `--only chase,cloud` runs those alone.
- On a phone the flame seen from the side is held lower, so that half as much glare lies on the petals. One of the two rows still fails there; lower still, the diamonds go flat.
- **Belly and fin.** Faces that look down take a share of the sky back from sea and land, less in the aircraft's own shade near the ground, and upright faces a little too.
- **Parked shade.** The desktop now lays the baked picture of the aircraft's shade over the measured one while the wheels are on the ground or nearly so.
- **Clouds.** The capsule on the climb was the second bank of the left-hand mass; it is thinner and taller now, and comes apart. The lower half of the masses gets more light.
  Before the gold itself, cloud closes sooner, which leaves less of the orange stain. Far off, one step of the walk was as long as a lobe is wide, and showed as rows of
  dots: a far ray now goes back to the first cloud it meets and enters it in short steps.
- **Sky above eight degrees.** The hollows between the heads are well paler than the heads, and there is a little less blue. The light was baked again.
- Tried and undone: the nose up by 1 and 2.5 degrees and a lower camera at landing, which show no more of the wheels.
- `tools/picture_shots.mjs --parts takeoff` times the view whole and without the spray, the flames, their haze and the fire on the ground.

Mean of 255, before and after the sky (offscreen, same patches): take-off sky 94 and 101 (concept 99), ramp sky 96 and 102 (136), cloud view's sky 96 and 105 (136),
landing sky 101 and 102 (102), take-off concrete on the right 58 and 62 (62), landing concrete left of the nose 82 and 86 (93), ramp slabs near the eye 47 and 50 (59).

Against b8ece5d in the browser (one job): ramp sky 103 and 102, cloud view's sky 111 and 105, landing concrete left of the nose 66 and 86, take-off concrete on the right 70 and 62.
So the change of sky recovers most of what the heaped cloud had taken away and is no gain on the older sky's level.

Still weak: the ramp and cloud skies are darker and bluer than their concepts, and were not taken further because take-off's now stands at its own;
the runway at rolling speed has less shine than it had, left alone because the runway was accepted; one patch of water still ends on a ruled line across it; the two aiming blocks are
flat; from inland the two cloud masses still hang as separate dark shapes; the fields to the east are dark; the wheels show less at landing than in the concept.

## Working choices for the three open bays

St Ouen's, St Brelade's and St Aubin's bays are sand and have no invented ledges, by the owner's word; the choices below are how, and are open to a better reason.

- `tools/bays.json` holds each bay's edge and `tools/picture_bays.py` turns the edges into masks that the ground, the loose rock and the shore maps all read, so the three cannot
  disagree. `python tools/picture_bays.py BAKE out/bays.png` draws the edges over the map, to check the ends by eye.
- St Ouen's runs from the foot of the northern headland to La Pulente; St Brelade's from the headland west of the church to the point beyond Ouaisne, with Ouaisne's beach in it; St Aubin's from the
  Noirmont side to the made ground of the harbour. How far a mouth bows out to sea is a choice. The rock fades over about 250 m outside an edge (343 m at the furthest), broken by the same noise as the ledges, and not along a line.
- What the map outlines stays, at its mapped size: ways 2957283 (St Aubin's Fort), 2957292 (Elizabeth Castle), and in or beside St Brelade's 614255022, 2957289, 614492449 and 614255015. The map tags no reef
  in any of the bays, so none is drawn. Inside those outlines the ground is what it was, but for one point of 614255022 that is .4 m lower.
- La Rocco's rock is an estimate. The map has the tower (way 167176935) standing in the bay with no outline under it, and before this the tower's foot was under water. It now stands on a broken rock about 3 m above
  the water and some 100 m long.
- The beach runs out at the survey's own slope under the water. Where the survey's own box of sand ends short of the shore, the same slope is drawn on. The flight model's ground is unchanged.
- The shore map's openness is multiplied for each bay (`swell`): up to the full sea on St Ouen's, .78 on St Brelade's and .72 on St Aubin's. The sea shader lays its lines of breakers out to 240 m where the shore is wholly open, and draws
  them lower where it is not. Water over sand is a little paler towards the beach. Only the three bays have it (`OPEN_BAYS` in `sea.js`, faded over 200 m); every other coast keeps the water it had.
- Round an island in a bay the shore map says rock for 130 to 200 m, and 245 to 310 m round La Rocco, or the sand's lines of breakers would ring it.
- `node tools/test_bays.mjs` (chained) reads the shipped heights at every level and the loose rock, and fails on rock above low water inside a bay that belongs to nothing mapped. It passes over the first 8 m from the mapped
  waterline, the foot of a cliff, and a sandy slope. `python tools/test_bays.py` reads the shore maps the same way. Both take a folder, and both fail on the data before this change. St Brelade's edge crosses the sand just short of islet 614255015, so the foot of the western headland beyond it keeps its ledges.
- The loose rock is dealt as before and then sorted, so every block outside the bays is the one that stood there. Three buildings by the shore stand at a new height, La Rocco Tower and two at Petit Port, as their ground moved.
- What it costs, GTX 1660, held views in one job for each level against the files before it, in milliseconds (median, then 95th percentile), desktop: take-off 13.9/14.8 before and 13.9/14.7 after, landing 12.5/13.1 and 12.5/13.1, over
  St Ouen's 8.8/9.4 and 8.6/9.2, low there 9.8/10.3 and 8.7/9.2, St Brelade's 11.2/11.7 and 10.4/11.0, St Aubin's 9.8/10.4 and 9.1/9.8, St Aubin's Fort 9.2/10.3 and 9.3/9.9, Elizabeth Castle 9.3/10.1 and 9.1/9.8. The phone's
  medians wander by up to 3 ms between runs of one version, so they show no change either way; its triangles and draw calls fall in every view of a bay. Before the first frame the phone level loads 0.64 MB less.
- `picture_shots.mjs --over DIR` serves a file from there in place of the tree's, and `--stay NAME:x:y:z:heading:tilt,...` times views held still, so two versions are timed in one job.

## The game in this picture

The contract is `docs/specs/2026-12-24-game-into-the-picture.md`. The page is `rebuild/game/index.html`. Everything here is an agent's working choice unless it is quoted from the spec.

### The seam list: what the shell asks of whatever draws

Read off `src/main.js` and the modules it holds before anything was built.

| Asked of | What was called | Now |
|---|---|---|
| Renderer | made in `main.js` with the first picture's settings (sRGB output, ACES, two shadow maps) | made by the view, each with its own settings |
| `World` | `build(progress)`, `scene`, `quadGeometry`, `update(dt, flight, camera, elapsed)`, `captureEnvironment()`, `buildTimes`; from `Effects`, only `blastImpulse` | `view.load`, `scene`, `quadGeometry`, `place`, `restore`, `warm`, `world` |
| `Aircraft` | `root` (the HUD keeps labels off its outline), `type`, `skinName`, `setType`, `setSkin`, `prepare`, `update`; from `Effects` and `Engagement`: `releaseStore`, `releaseMissile`, `releaseRocket` (each returns where it hung), `resetStores`, `resetMissiles`, `resetRockets` | `view.aircraft`, the same members |
| `Effects.draw` | `(dt, flight, camera, lag)`: ages and lays out the particle pools, tracers and blast lights | still called; what it paints is in a scene the new page never draws, and `Fight` takes its place |
| `Post` | `resize()`, `render(scene, camera, elapsed, hitFlash)`, `sceneTarget` for the warm-up | `view.resize`, `draw`, `warm` |
| Cameras | `ChaseCamera` makes its own camera; `MunitionCamera` borrows it and asks for heights; `Rooftops` reads the packed town | unchanged; the view sets the camera's near and far |
| Shadows | `main.js` decided when the shadow maps were stale | inside the first view; the shell only says `changed()` |

**Do `Engagement` and `Effects.step` run without a scene?** Without a renderer, yes: the node tests have always run them so. Without a scene object and a library, no. Where a target is, is its mesh's own
`position`; turns, visibility and parents are read by the weapon camera and by what a kill throws off; and `step` starts particles as it goes. So the new view gives them a plain scene that nothing draws, and the packed library
unpacked one model at a time without its textures (`library.js`). The spec's default shape holds: the shell drives the picture, and nothing of the game was ported.

### The interface

`src/main.js` imports `./view.js`. The new page's import map puts `rebuild/game/view.js` in its place, as `rebuild/picture/index.html` already does for the smaller three.js. Neither `src/` nor `tools/build.py` knows of `rebuild/`.
`tools/test_game_view.mjs` (chained) holds both views to the same calls.

| Member of a view | What it does |
|---|---|
| `new View(canvas, { mobile })` | opens the renderer; throws where there is no WebGL 2 |
| `renderer`, `scene`, `quadGeometry`, `library`, `aircraft`, `world`, `post` | what the simulation, the HUD and the QA tools hold; `scene` is the simulation's |
| `mostRatio`, `leastRatio`, `paced`, `airframes`, `skins`, `card` | the drawing sizes it allows, whether it wants the phone's pace, which intro switches it can answer, and whether a phone is given a card for the sound (`src/card.js`) |
| `await load({ camera, report })` | fetches and builds; `report(fraction, text)` moves the gauge |
| `begin({ effects, engagement, flight })` | once the simulation exists |
| `resize(width, height, ratio)` | always before a draw |
| `changed(anew)` | a pause, which only the first view needs for its shadows; `true` for a new sortie or a staged view |
| `place({ dt, elapsed, flight, camera })` | the aircraft stands where it is before the HUD reads it |
| `draw({ dt, elapsed, flight, camera, stepped, lag, hitFlash })` | the frame |
| `await warm({ flight, camera, report })` | everything on the card and compiled before ENTER lights |
| `lost()`, `await restore()` | a lost context; `restore` is true once it can draw, false when another loss got in first |

| File | Owner from here | What it is |
|---|---|---|
| `src/main.js`, `src/view.js`, `src/pace.js`, `src/sim.js` | the frame loop: whoever joins the two branches | the shell, the first view, pace and drawing size, the clock |
| `rebuild/picture/picture.js` | the same | the picture with no page in it: `openPicture`, `rest`, `draw`, `settle`, `restore`, `join(part)` |
| `rebuild/game/view.js` | the same | the new view |
| `rebuild/game/fight.js`, `airframe.js`, `library.js`, `src/effects.js`, `src/engagement.js`, `src/traffic.js`, `src/camera.js`, `src/loader.js` | `rebuild/game-fight` | a stub that draws nothing, with the calls it will get; what the simulation holds of the aircraft; the models it reads |
| `rebuild/game/index.html`, `src/hud.js`, `src/touch.js`, `src/input.js`, `src/sound.js`, `src/audio.js` | `rebuild/game-panel` | the first page's markup and styles, moved as they were with a new head |
| `rebuild/picture/index.html`, `main.js` | nobody | the fixed poses and measuring tools, now over `picture.js` |

Either branch may need a line in `src/main.js` or `rebuild/game/view.js`. It makes the smallest one that will do, in a commit of its own that touches nothing else, and names it in its summary, so that whoever joins the two sees both sides.

`fight.js` in one breath: `begin(game)` once; `reset()` at every new sortie, for what is left in the air; then in every frame `frame({ stepped, lag, hitFlash })`, `update({ flight, camera, dt, clock })` before the solid scene, `behind(depth, camera)` before what hangs in the air; `lost()` and an awaited
`restore()`. It puts solid things in `picture.scene`, smoke and flame in `picture.aloft`, lamps in `picture.points`, and anything it adds before `picture.rest()` is warmed with the rest. A new part may also join by itself with `picture.join(part)`.

### Working choices of the seam

- **The game's own chase camera, not this page's.** The mouse aim, the weapon view and the HUD are built round it. It gets the picture's near and far. The picture's `chase` serves only its own page.
- **Everything is loaded before ENTER lights.** The poses page shows its first frame early and brings the town in after it. In a game that would be hitches in the first take-off.
- **Level.** `?tier=desktop` or `?tier=phone`, else by the pointer. The level is built in as the page loads (sizes of textures, tiles, cloud), so changing it is another load: `range.setLevel('phone')`. It is not a switch in mid-flight.
- **The Wyvern is left out of the new page.** Its model wears the first picture's materials and lamps and has nothing for this light. `src/` still flies it. A switch with one place to stand is hidden, so the aircraft and skin switches are gone here too: the
  new Typhoon has one paint.
- **Desktop size.** The first game's ladder, between 0.75 and 1.5 of page points. The first game goes down to 0.6; here the history softens a picture sooner.
- **A change of view drops the history of the picture.** The finish does so by itself for a jump of 60 m. The start screen and the weapon view land nearer, and the last view's tail fin showed through the start screen. So `view.js` starts
  the picture afresh when the camera moves more than 6 m and 60 m/s beyond what the aircraft flew, or turns more than a quarter of a radian, in one frame.
- **A new sortie starts with cold engines and hurries the ground in.** From far off, the runway's surroundings came in one tile a frame, and coarse ground beside the taxiways mirrored their lamps in long streaks for a second or more.
  `picture.begin()` lets six land tiles and four of paving in at a time until it is all there: 0.9 s on the full level and 1.5 on the phone's, with nothing cached.
- **A restore can take seconds.** The shell keeps the sortie paused under GRAPHICS RESET until the view says it can draw, and offers RELOAD if the browser gives no context within five seconds or the restore fails.

### The phone's pace and size (`src/pace.js`)

Built to step 1 of `docs/specs/2026-12-24-phone-version.md`; `tools/test_pace.mjs` (chained) drives it with a pretended clock. Settled in building it:

- The picture is held still while the refreshes are counted, for 24 gaps or 0.4 s, whichever is longer. Work done in between would hide every other refresh and read a 60 Hz screen as 30.
- A phone that changes its rate in flight is noticed by the count running away from the clock, and counted again from the last 45 gaps without a stop.
- The plan gives the picture exactly as many refreshes of time as went by. On an uneven screen that rounds the same way again and again: a busy machine flew 5.6 s in 6. So what rounding leaves over is paid back, a twentieth at each draw,
  and it then flew 6.0. On an even screen it changes a picture's time by less than 0.2 ms.
- The first six draws at a new size are not judged, since they pay for making its pictures.
- `?pace=off` still counts refreshes and only drops the cap. The staging and measuring calls (`range.tick`, `renderOnce`) draw on every call.
- None of it has run on a phone.

### The panel: HUD, marks, screens and settings (`rebuild/game-panel`)

Working choices of the agent that built it, open to change:

- **Two settings and no settings screen.** The pause screen has one slider, SENSITIVITY: how far the aircraft answers the hand, from half to double, for the mouse, for tilt and for a drag; the browser
  remembers it. The start screen has a switch, HIGH DETAIL and LOW DETAIL, on a desktop only. It loads the page again, since the level is built in as it loads. A phone has no switch: the full level is far past its budget.
  LOW DETAIL on a desktop is the phone level as it is, so it also draws thirty a second.
  Both live in `rebuild/game/settings.js`; `src/touch.js` multiplies by `input.sensitivity`, which is 1 where nothing sets it, so the published game flies as before.
- **MAIN MENU in place of CHANGE AIRCRAFT** where there is one aircraft (one line in `src/main.js`). The published game keeps its words.
- **No target mark is faded.** At .64 the red words were lost on this sky. They are lighter, each letter has a thin dark edge, and the selected target has a heavier name and a thicker tick.
- **The stall line** is the lock core and dims to .72 instead of .35, at which it could not be read over the runway (2.1 to 1).
- **Marks go while any stop screen is up.** They drew through GRAPHICS LOST and GRAPHICS RESET.
- **The loading screen is a still of the start view** (`rebuild/game/loading.webp`, 0.09 MB, from `tools/qa_panel.mjs --still`), framed as the camera frames it, so it fades into the same place. The old game's film was another
  aircraft in another light, the title did not read on it, and it was 0.76 MB of the download with its poster.

What it costs, measured on the GTX 1660 with the whole panel shown against hidden by turns on a held frame, vertical sync off; each figure is the median of 1,192 frames, and each page ran twice in one job:

| | Runway | Sky | In cloud |
|---|---|---|---|
| Full level, 1920 x 1080: whole panel, first run and second | .4, .4 ms | .8, .6 | .4, .3 |
| the same on stage 1's page | .4, .3 | .7, 1.0 | .4, .3 |
| Phone level, 844 x 390 at 1.5: whole panel | .6, .7 | 1.0, .8 | .7, .7 |
| the same on stage 1's page | .6, .5 | .7, .8 | .6, .8 |

Of that the script is .1 ms on the full level and .2 to .3 on the phone's. These changes add nothing that stands clear of the spread between two runs of one page, about .1 to .3 ms. The dark halo round the marks costs .1 ms or less.

### Take-off, measured again after the merges

`text/ui` moved the control law and `rebuild/whole` moved the nose wheel's contact from 4.35 to 3.24 m ahead, under the drawn one. Each parent and the merge were flown with one probe.

| | `text/ui` | `rebuild/whole` | Merged |
|---|---|---|---|
| Pinned run, bare flight model: height after 12 s | 17.9639 m | 18.4176 m | 18.4176 m |
| the same, distance along the runway (z) | -839.3415 | -838.5728 | -838.5728 |
| the same, speed | 79.5821 m/s | 79.3169 m/s | 79.3169 m/s |
| the same, leaves the ground | 9.750 s, 204 m, 61.8 m/s | 9.642 s, 198 m, 60.5 m/s | as `rebuild/whole` |
| With the instructor: leaves the ground | 12.367 s, 407.0 m, 92.0 m/s | 12.350 s, 405.4 m, 91.8 m/s | as `rebuild/whole` |
| the same, height after 20 s | 432.458 m | 433.071 m | 433.042 m |

The pins stand at the merged figures, which are to the last digit those of `rebuild/whole`. The nose wheel is nearer the main wheels, so the same pull lifts it sooner and the aircraft leaves the ground 7 m earlier. The merged control law does not reach
the pinned run: that flies the bare model, and the Typhoon's elevator gain is the old number under a new name with its rudder feet at 0. It shows only with the instructor, where the limit on how fast a pull may build near the greatest angle of attack takes 3 cm off the height after 20 s.

### The fight in this picture

Built on `rebuild/game-fight`. Everything here is an agent's working choice, open to change.

| File | What it is |
|---|---|
| `rebuild/game/fight.js` | reads what the simulation has decided and says what to show: bursts, trails, fires, tracers, motors, sparks, lamps |
| `rebuild/game/smoke.js` | puffs from the shared sheets, tongues of flame, points and streaks of light: one draw each |
| `rebuild/game/enemies.js` | the three aircraft: skins whole and burnt, three levels, blades, parts that come off |
| `rebuild/game/bodies.js` | bombs, missiles, torn sheet, the range's vehicles, their wrecks and the coaster |
| `rebuild/game/data/` | written by `node tools/game_pack.mjs`; run it again when the packed library or an enemy changes |
| `tools/qa_fight.mjs`, `tools/game_page.mjs`, `tools/test_fight.mjs` | the pictures and timings, the page they stage, and the chained node test |

- **The page no longer fetches the old packed library.** The simulation needs only sizes and roof heights from it, so those are packed apart (about 0.2 MB). `src/rooftops.js`, which is on nobody's list, takes the packed heights where a library has them: one line.
- **The Tu-95's and Mi-24's loose propellers stay on the published page** and are left out of the new one, whose models carry their own blades. The spec asked for the eight propellers to go; taking them from `src/engagement.js` outright would have stopped them on the page that is live, and
  `tools/test_models.mjs` holds the old model to them. The line asks the library now.
- **Hit camera distances**: replaced on 25 December 2026, see "The hit camera stands still" below.
- **The Tu-95 goes sooner**: more roll, a steeper drop, and a second burst within two seconds that throws off more. Its path is still its own; `tools/test_damage.mjs` still holds it to a slower turn than the other two.
- **Bombs on open ground throw earth and little fire.** Fire belongs to what has fuel: vehicles, the ship, an aircraft that comes down.
- **Rounder pictures among the tall ones** in the shared earth and water recipes, changed as they are loaded. From the hit camera the tall ones showed as slabs.
- **The vehicle is the old shape** with weather painted over it by the shader. It is plain close to. The coaster is new: see the last section.
- A hurt aircraft trails thin smoke below half its strength. Trails grow from the last length laid to where the thing is now, so none starts short of it.
- **A vehicle stands on the ground that is drawn**, by up to 1.5 m, since that is not quite the height the simulation uses; it was sunk to its axles.
- **One line in `rebuild/game/view.js`**: a view that goes on as fast as it went the frame before has not changed over. Behind a missile the picture started afresh on 55 frames in 60.
- **Against the concept frames**: the dusk, the grey sea and the dark land agree. The flames are more orange and dimmer than first built, nearer the engines' own; at their hearts they are still the brightest thing in the picture. No concept frame shows a burst or an enemy.
- The guided bomb is about 20 pixels long in its own camera, which stands 46 m back on both pages.
- `?fight=off` leaves all of it out, and `range.view.fight.off = true` hides it, for timing.

**What it costs.** GTX 1660, Direct3D 11, headless Chrome, one job, the fight shown and hidden by turns in runs of 12 frames, 96 of each, each frame waited for. Milliseconds added at the median.

| | 1600 x 900 | phone level, 1266 x 585 |
|---|---|---|
| Take-off, nothing of the fight in view | 0.4 | 0.2 to 0.3 |
| One enemy filling the view | 0.2 to 0.6 | 0.2 to 0.5 |
| Gun | 0.3 | 0.2 |
| Missile, from the aircraft and from its own camera | 0.2 to 0.4 | 0.3 to 0.4 |
| Hit camera, the three kills | 0.5 to 0.9 | 0.5 to 0.8 |
| Bomb on a vehicle, ship, sea or land | 0.3 to 1.0 | 0.3 to 0.7 |
| Standing 22 m from a vehicle one second after it is hit | 2.1 | 0.9 |

Nothing was taken from the take-off's spray or its fire on the ground to pay for this. The simulation's own step is not in these figures. Download before ENTER, compressed: 30.2 MB on the desktop level (26.6 without the fight), 19.0 on the phone's (21.9 before).
The enemies' textures hold 144 MB on the card on the desktop level and 39 on the phone's (60 before the glow and scorched sheets were halved as they are opened); the phone plan allows 60 for weapons, enemies, sound and screen controls together.

A fault found on the way: a sheet's cell number that comes to the fragment shader as a varying is a little off a whole number, and `mod` then reads another cell at some pixels, as a dotted pattern. It showed on the GTX 1660 and not on Intel. `smoke.js` rounds it first. `rebuild/picture/blast.js`
does the same sum without rounding, for the poses page only, and was left alone.

### The played sortie, and the join

`rebuild/game-fight` and `rebuild/game-panel` met only in the notes. What follows is the joining agent's working choice, open to change.

`tools/qa_sortie.mjs` flies one sortie from ENTER to the landed screen on the running page. Keys, mouse, touches and tilt go in through the browser, and the page is only read: nothing is staged, and the page's own loop draws. Four files, one job each: the order of the
sortie and the checks (`qa_sortie.mjs`), the pilot (`sortie_pilot.mjs`), and what stands behind it, which is the page (`sortie_page.mjs`) or the bare simulation (`sortie_dry.mjs`, chained as `test_sortie.mjs`).

| | Vehicle | Coaster | MiG-15 | Tu-95 | Mi-24 |
|---|---|---|---|---|---|
| Gun | killed | killed | | | killed |
| Paveway | killed, the view held its full 4 s | killed, the view let go after 1.2 s | | | |
| Missile | cannot lock | cannot lock | killed | hurt by the first, killed by the second | killed |

A Paveway without the laser is the miss: its view is held for 1 s. The gun is tried on one aircraft, not three, since all take their hits by one rule (`tools/test_damage.mjs` holds the rest). Then a dive into the ground, FLY AGAIN, a second take-off, pause and RESUME, a graphics context
lost and restored in flight, a circuit, a landing that stops on the runway, and MAIN MENU.

- **The laser goes to the target ahead, not to one destroyed before.** Found by flying it. A vehicle that had been hit stayed selected and took the laser again when it came back after a minute. A desktop pilot could press T; a phone has no such key, so its next bomb went behind it. In
  `src/engagement.js` a destroyed target is no longer selected, and in `src/touch.js` a phone's bomb chooses afresh. Both are the published game's code too.
- **A phone's pause screen has RESUME.** It said "Tap to continue" and put only MAIN MENU in the middle of the screen, where a thumb taps: the first tap ended the sortie, as the tool's own did. RESUME now stands first, a tap on the view still flies on, and the line of help is gone.
  The published phone page has the same screen, so it changes too.
- **A push no longer breaks the aircraft.** The tool lost one on its way down from the Tu-95 to the Mi-24, by tilt alone: the controls ended a push at an angle, and above some 250 m/s that angle came to the 5 g downwards that breaks the airframe. Twenty seconds of hard random steering from 180 to 360 m/s broke
  50 of 400 by tilt and 82 of 400 by mouse. The push now ends at a load (`physics.js`), and none of 200 breaks; one in each
  set is still lost, for its attitude at the ground. It is felt: a full push flies -1.95 g where it flew -2.33 at 200 m/s, and -1.77 where it flew -4.66 at 320. The load it aims at, 2.5 g short of breaking, is a working choice. No pinned figure moved; both pages fly by it.
- **The foot of a phone's throttle is idle.** A finger resting on the last of the slot left the lever at 1 per cent: it looked shut, but the wheel brakes want it shut, so the tool's landing ran off the far end. Below 2 per cent it is now 0. The published phone page shares it.
- **A target's name goes when the edge of the screen would cut it**, as it does under the aircraft; its tick stays.
- **The take-off spray is walked only where there can be mist.** Three leaning planes and a nearer end hold all of it (the most mist outside them is 3 parts in 100,000), and just under half of the old box. The ray is cut to them, a step with no mist in it stops before the second reading and the light of
  the fires, and 16 steps do where 22 did. Times are in `JOINING.md`.
- The poses page's burst rounds its sheet's cell number now, as `smoke.js` does.

### The hit camera stands still

The owner's ruling, 25 December 2026: the camera is to be "stopping where the hit happens and fixing the pan onto the object" (`docs/specs/2026-12-25-first-flight-notes.md`, part 1). How it does that is the agent's working choice, open to change. All of it is in
`src/camera.js`, so the published page gets it too.

- **It starts to stop before the hit.** Behind a missile the eye does some 600 m/s, 30 m back. Stopping in that distance after the hit is either a jolt or a flight into the burst. So the hit is foreseen .36 s ahead, from the weapon's path and
  the targets', and the eye goes to its stop on one curve that ends at rest .3 s after the hit. If the weapon goes by after all, the eye goes after it again.
- **The stop is chosen, not fixed.** 140 places round the last of the weapon's path are weighed: clear of the burst (`view` in `src/traffic.js`: 28, 64 and 32 m; 55 for a vehicle, 80 for the ship), clear of the way the target will come, aside enough that the turn can keep up,
  and otherwise near. It is raised there and then over ground or a roof that would hide the target at any time in the hold. A rise found necessary at the hit itself is made once, in .6 s.
- **The turn** starts from the direction and the rate the last picture of the weapon had, and what is left of the difference dies away in about a quarter of a second. A MiG that comes at the eye is the fastest, about 5 rad/s for a moment.
- **The lens** begins to close as the eye brakes on an aircraft, and until the target is on its way out it is set for the nearest it will come, so that it only ever closes. It keeps a target at .6 of the picture's height near and .45 far, by its length, down to 2.6 degrees: a MiG at 750 m. At .2 and 4 degrees, tried first, the MiG and above all a hurt Tu-95 were specks. On the ground it holds .28, so
  that the burst has room; at .5 the vehicle's burst ran out of the picture and one bush filled the corner.
- A miss is held for its one second with the lens as it was.

### The landmarks' shared pieces

25 December 2026, branch `notes/landmarks`. The survey is `docs/notes/landmarks-survey.md`; how to add one is `tools/landmarks/README.md`. All of this is the surveying agent's working choice, open to change.

- **Two packs, west and east, and no list to share.** `build.py` finds the modules in `tools/landmarks/sites/` by itself and writes each side's own three files, so two builders never edit the same one. The older things with one file for all have one owner each, named in the README.
- **One shader for every landmark**, from the page's own parts: the surface sets, `granite()`, the street's lamps on a wall, the shine of a wet roof. A corner carries its kind, a tint, the sky it can see and the floodlight on it. The kinds are fixed at fifteen; a new colour is a tint.
- **Three levels a site** by distance, near, middle and far; a phone's file has no near one. A site is one mesh and one draw, culled by itself, and gone past 16 km.
- **What gives way is said by the pack and done at load**: ordinary houses by the place of their middle, plants and loose rocks by a circle. The town and the ground need no new bake.
- **The weapon camera reads the packs' own roofs** (`openDrawnLibrary` in `rebuild/game/library.js`), in place of the older shape a pack names. `sim.json` is untouched, so its test against the packed library still holds. The older roofs that no pack names stay.
- **Shares of the download** (raised since, see "The landmarks' likeness"): 550 KB a side on the desktop level and 170 KB on the phone, packed, held by the build and by `tools/test_landmarks.mjs`. That leaves 0.4 MB and 0.16 MB of the round's 1.5 and 0.5 for the bays.
- Tall walls are cut so that shade stays at their foot, and doors and windows throw none.

What stands on it, with each builder's choices, sources and estimates: `docs/notes/landmarks-west.md` (18 sites) and `docs/notes/landmarks-east.md` (17). What the whole of it costs is under "The three notes joined".

### The three notes joined

25 December 2026, branch `rebuild/notes`: `notes/camera` at `aa382f3`, `notes/bays` at `aee02e4`, `notes/landmarks` at `7d59292`, `notes/landmarks-b` at `8b2e03a`, and `rebuild/game` at `c2ff188`. The brief is `docs/specs/2026-12-25-first-flight-notes.md`.
What was chosen here is the joining agent's working choice, open to change.

- **The two forts in St Aubin's Bay have water round them.** With the ledges gone, the beach some 100 m wide that the survey lays round any shore showed from the air as a bare slab several times the size of the rock on the map. `moat()` in `tools/picture_bays.py` takes the ground down
  to 5 m under the sea from 40 m off the outline of ways 2957283 and 2957292. 25 tiles and `shore_far.webp` changed; nothing else did. The castle's other side was done after the review, below.
- **Both landmark packs were built on that ground.** Every landmark by the bays was looked at on the page: none floats and none is buried.
- **A new sortie forgets that the last hold ran out** (`MunitionCamera.reset`). The two branches met badly here: with the key still down from the last hold, the first weapon of the next sortie was not followed. `tools/test_hit_camera.mjs` fails on that without the reset.
- `tools/qa_download.mjs --out DIR [--over DIR]` weighs what each level loads before ENTER, by kind. `--over` on it, on `qa_holds.mjs` and on `picture_shots.mjs` serves an earlier version's files in place of these, so that both are measured by one tool in one job.

Before ENTER, against `77ab226`: the phone level loads 18.02 MB, .34 less than before (18.36), and the desktop level 29.54, .01 less (29.55). The landmarks are .34 and .75 of that; the rock and the tiles that went pay for them.

On the GTX 1660 against `77ab226`, in one job each, medians of 200 frames in ms, two runs of each version. The desktop level at 1920 x 1080:

| View | Before | Now |
|---|---|---|
| Take-off | 13.9 to 14.1 | 14.0 to 14.2 |
| Landing | 12.3 to 12.7 | 12.3 to 12.9 |
| St Ouen's from the air | 8.8, 8.9 | 8.7, 8.8 |
| St Ouen's low | 9.8, 9.9 | 8.8, 8.8 |
| St Brelade's | 11.1, 11.1 | 10.1, 10.1 |
| St Aubin's | 9.7, 9.8 | 9.1, 9.1 |
| Elizabeth Castle | 9.3, 9.3 | 9.0, 9.0 |
| Fort Regent, close | 9.8, 9.9 | 9.6, 9.7 |
| Mont Orgueil | 8.0, 8.1 | 7.9, 8.0 |

- **Landmarks take the sky as matt stone.** Fort Regent close by was 0.7 ms slower at first (10.4). Half a dozen parts of its shader were taken out one at a time and none paid for it alone; the light all solid things share did, as it looks up a mirror's lobe. Weathered stone hardly has one, so `matt()` in `landmarks.js` leaves it out. The pictures differ by 0.3 of 255 on the mean. A pass that lays down depth first won a third of a millisecond without that and nothing with it, so it was left out.
- The phone level at 1266 x 585 was timed before that change. One version's own runs differ by up to 3 ms there, as the card drops its clock, so the medians (4.4 to 8.3 before and now) show no change either way.

### The bays and landmarks after their review

Working choices, all open to change by eye.

- **The two shore maps are one.** The near map measured the way to land inside its own square only, so the shallow water ended on a ruled line at z -1000. `shore()` now works 400 m past each side and crops, and `shoreAt` blends the two maps over
  about 100 m. `tools/test_bays.py` compares them along the border: 9.7% of it was over 30 m out, 244 m at the worst; now 1.1% and 80 m, in inlets the coarse map cannot hold.
- **The slab off the marina** lay inside the bay's edge, not in a strip beyond it: the beach was laid against the harbour walls too, and the old check lets sand stand there. `deep` in `tools/bays.json` marks the water before those walls, where nothing may stand above low water.
- **St Aubin's Harbour** has a level bed 2 m above low water, running out as one beach, and no broken rock within the piers (`haven`). The piers are two granite walls on their mapped lines with a level deck 5.2 m above the sea and a parapet on the weather side
  (`tools/landmarks/sites/aubin_harbour.py`); the heights are estimates. The bed is dry, as the tide is low everywhere else in the bay.
- **The Hermitage** is bare rock with its chapel clear on top, and the breakwater follows the map: to the rock from the castle and on beyond it to its head. Water goes round the castle's rock on that side too. Two houses the map has beside the chapel are left out.
- **On the phone** Mont Orgueil has its battlements as large single blocks, and grass only inside its walls, since a face there is wide enough for a green wedge. Portelet's green top is a low cap. The room came from the round head of St Catherine's Breakwater and from
  coarser rock banks at Fort Regent, Elizabeth Castle and Mont Orgueil, all of them middle and far shapes.
- **Plants whose ground was taken away** go with it. `picture_place.py` now does this itself; 32 stood in the air or the water.
- **The hit camera's lens** closes further on an aircraft that is hurt and flies on, by how far it has gone: a Tu-95 ends at .69 of the picture's width where it was .38. The eye still does not move. `tools/test_hit_camera.mjs` asks for .6.

Medians on the GTX 1660 in one job, two runs of `7ba16e2` and two of this, in ms. Desktop level: take-off 14.0, 14.0 and now 14.1, 14.1; landing 12.5, 12.6 and 12.6, 12.7; St Ouen's low 8.7, 8.8 and 8.8, 8.8; St Brelade's 10.1, 10.1 and 10.3, 10.3;
St Aubin's 9.1, 9.1 and 9.1, 9.2; its harbour 9.4, 9.5 and 9.3, 9.3; Elizabeth Castle 9.8 in all four; Mont Orgueil 7.9, 8.0 and 7.9, 8.0. **The Hermitage close by costs more, 9.9, 10.0 and now 10.7, 10.7**, as sea has taken the place of a dry flat. On the phone level that view is 7.6 and now 8.0 to 8.1; the others
are within 0.4 of each other. Before ENTER the page loads 29.6 MB on the desktop level and 18.0 MB on the phone's.

### The landmarks' likeness

26 and 27 December 2026, branch `notes/likeness`, to `docs/specs/2026-12-26-landmarks-likeness.md`. The owner liked everything about the game but the landmarks. The ground was set right under them once, then 21 places were rebuilt
from a dossier each (`docs/notes/likeness/`): photographs by side, the plan over satellite and heights, ratios, faults. La Corbière left `made.*` and is a landmark site like the rest. All of it is the agents' working choice, open to change.

- **Shares of the download** are 900 KB a side on the desktop level and 260 KB on the phone. The packs were 628 and 200 KB in the east, 519 and 258 in the west, and are 664 and 210, 515 and 258 after the review below. **The west's phone pack is full.**
- **Nothing was thinned at the join.** The fifteen or so places the owner did not name weigh little, and no view needed the time.
- **Two lamps under Mont Orgueil** were lifted off the crag and turned down: on the phone's coarser rock they burned a white patch. **The earth bank at Noirmont's watch tower** is lower, wider and rougher; it stood up as a smooth cone.
- **The town's own building stood inside La Corbière's brown block**, and a tree in Fort Regent's rock. Both are gone. A count of every house, plant and loose rock against the new shapes found nothing else standing through one: two of the town's buildings touch the rock below Fort Regent and one the foot of Mont Orgueil, and four bushes and some loose rocks lie inside the crags at La Corbière and the Hermitage.
- **Times.** GTX 1660, 20 views near and from the air held for 300 frames, `a2ef09b` against this in one job, order reversed for the second round. Desktop level at 1920 x 1080: 18 views within 0.25 ms of before, the dearest .15 (the Hermitage and Archirondel close by), all of them 8 to 10 ms;
  La Corbière, which had been crowded by rock the map does not have, went from 12.9 and 13.3 to 10.6 and 11.0. Phone level: with the card kept busy (2532 x 1170, nine views, 600 frames, two rounds) none is more than .2 ms slower, and La Corbière is 2.2 faster.
  At the phone's own 1266 x 585 the card has so little to do that it drops its clock, and medians there jump by 1 to 3 ms between runs of one version. Most of the 20 views are level, but **Archirondel close by read .5 to 1.2 ms slower in all four runs** (6.6 to 6.7 before; 7.1 to 7.9 now) and .1 to .3 slower at four times the pixels. Four times the pixels taking about the same time says it is the clock, and does not prove it.
  The 20-view runs came before the last change to the lamps and the bank, which moves no more than 20 triangles; the nine-view runs came after it.
- **After a review of the pictures** (27 December 2026; the agent's working choices):
  - Bare landmark rock has a shader of its own, `CRAG` in `landmarks.js`: upright blocks of uneven size, whose joints are dark lines only from a few steps off. The ground's and the loose rocks' `granite` is as it was, so a landmark's rock is a little warmer than the ground's beside it.
  - Broken rock is made in one place now, `tools/landmarks/sites/_rock.py`. Portelet's islet, both crags of La Corbière, the Hermitage and the slope at Noirmont's watch tower use it; that slope is drawn close to only, as the phone's few faces made a dark wedge of it. The castle's south face carries the site's rock from end to end.
  - Portelet's bay has its sand, spit and clear water from the low water picture, in the ground (`portelet` in `tools/picture_sites.py`).
  - La Corbière keeps its tallest teeth at every distance, and every landmark holds its coarser level until the eye is 6% nearer than where it took over.
  - Mont Orgueil's two seaward lamps stand 20 m and more off the crag. The brightest rock there takes 14 lux where it took 36.
  - The cafe and the store in front of St Brelade's Tower are one storey, as in the photograph, and no longer hide its lower half.
- **Times after it.** GTX 1660, 12 close and far views, 300 frames each, two runs each way with the order reversed, the card's clock logged. These runs came before the last changes: Portelet's bank, Noirmont's bank off the phone, and the Hermitage's stacks (6 KB more of the east's desktop pack, 3 of the phone's). Those were not timed.
  - Desktop, 1920 x 1080, card at 1,905 MHz: no view more than .25 ms slower (the castle's south face); Archirondel .15 and .20, the Hermitage .15; La Corbière 2.45 and 2.25 faster.
  - Phone level at 2532 x 1170, 1,905 MHz: **Archirondel .40 and .50 ms slower, over the .3 limit**; its landmark is small there, so the likely cause is the rock and sand the ground now has where there was open sea. Mont Orgueil and the Hermitage .20. La Corbière 2.35 and 2.00 faster.
  - Phone level at its own 1266 x 585: **the .3 ms limit is not met.** La Corbière close by read 1.20 slower and from 1.5 km 1.65, Archirondel .40 and .75, Mont Orgueil .30. The card ran at about 950 MHz there (half its full clock) and moved between 480 and 1,920. The median clock was much the same for both versions, so the log does not explain the figures. La Corbière draws half the triangles it did and is 2.35 faster at full clock, which makes a real loss there unlikely, but that is not proved. Archirondel's is at least partly real. The clock was logged and not held, and no real phone has been timed.
- `out/likeness/final-east.jpg` and `final-west.jpg` show every place on the page on both levels, `a2ef09b` against this (not kept by git).

### After a stranger's play-through

Twelve faults came back from someone else playing both levels. All are fixed here. Each choice below is an agent's working choice, open to change.

- **The one-second stop in the first take-off** was the way wet ground mirrors the sky. Its passes, targets and shader programs were first asked for when wet pavement came into view, at about 54 m/s. `picture.rehearse()` now draws one of every kind of thing there is, and goes every way through
  the finish, while the canvas is still hidden; a new graphics context does the same in its first frame. The longest gap in that roll on the GTX 1660 went from 1,051 to 1,325 ms to under 200, and that one is at rest. The work has moved to the loading screen, where one step of it takes up to 6 s on that card and 24 to 27 s on a laptop's built-in graphics with other jobs beside it, with the
  gauge standing still. `tools/qa_sortie.mjs` fails on a gap over 250 ms in the first take-off, and `--break warm` shows it failing. A machine whose 95th percentile there is over 60 ms cannot tell a stop from its own slowness,
  so the tool prints NOT JUDGED instead: only a log with the PASS line proves this.
- **One program for the blur's blocks.** The block's side is a uniform now. It changed with the drawing's height and so built a new program in flight.
- **A stop holds the hit view.** Pause, the reset message and a lost context keep the weapon camera where it stands with its clock stopped. RESUME goes on for the time that was left if the key or cap is still down.
- **The kill message** is not shown over a stop screen, is cleared when another weapon is followed, and stands near the top edge in the hit view, clear of the middle.
- **Marks keep off the screen's own print**: the readouts, weapon list, hint, title and the phone's caps are taken before any mark is placed, and the health tick goes with the name. Their boxes are read four times a second. In the hit view only the watched target is marked, and once it is struck it has no name.
- **Only the buttons answer on a lost or landed screen.** A tap beside them does nothing, and P does nothing. FLY AGAIN does not take the focus: a hand still on Space at the moment of the crash would press it, which is the same trap as the tap. On a phone these buttons act when the finger lifts (`touchend` in `src/main.js`): a browser makes no click of a tap while a thumb is on a cap, so RESUME did nothing for a player still following a weapon.
- **R from the pause screen takes the mouse**, as FLY AGAIN does, and a key that was down at a restart counts for nothing until it has been let go. P also resumes, and does nothing on the lost screen. `tools/qa_stop_screens.mjs` held the opposite of both; no reason for it was recorded, so the check was turned round.
- **Landing hints follow what the aircraft is doing** (`landingLeg` in `src/hud.js`): gear down, low and pointed at the runway gives the final's words whatever is left aboard, and gear advice is given only near the airfield and slow enough. A bomb pressed on the ground answers LAUNCH INHIBITED.
- **The player's own wreck.** In `src/effects.js`, so on both pages: the first touch takes three tenths of its speed, it drags to a stop (76 m on land and 52 m at sea in the played crashes; the test allows 260 for a steep dive), comes to lie flat, and at sea sinks by the tail with its fire out. The readouts follow the wreck. In this picture only: the skin chars, five parts come off and tumble,
  a wall of water or a line of earth goes up along its way, and it burns on scorched ground.
- **The view of a lost aircraft** no longer turns over with it or goes under the sea with it. It draws back 33 m along the way it came, level (`ChaseCamera` in `src/camera.js`, both pages).
- **Burnt ground** (`rebuild/game/ground.js`): a patch laid on the drawn land where a bomb, a vehicle, an aircraft or the player came down, with soot, thrown earth, a hollow drawn by shading alone, and the light of its fire. Nine at most, five on the phone.
- **Oil fires** are torn through with holes and are duller and redder than an engine's flame. The aircraft falling in flames keep theirs.
- **The coaster and what is left of a vehicle** are made in code (`rebuild/game/shapes.js`), so they are not downloaded: `things.bin` went from 71 to 15 kB. The coaster keeps the length, beam and draught the simulation hits. The whole vehicle is still the old plain shape.
- **No words of ours in what ships.** `tools/test_words.mjs` (chained) holds `src/`, `rebuild/` and both pages to no owner's name, tool, run, path of a document or dated decision.
- `tools/qa_awkward.mjs` does by real input what the sortie does not: stops in the hit view, restarts with keys down, marks at three window sizes, taps and keys on the lost screen, and a crash on land and at sea.

### The frame rate pass

27 December 2026, against `a2ef09b`, one job on a GTX 1660 with the order reversed. Desktop paced at 60, phone level on the card's timer, middle of the frames in ms, mean of two rounds. Every pose, the 95ths, what was missed and what was not run: `docs/notes/frame-costs.md`, "The two streams joined".

| | Desktop: target | Before | After | Phone level: target | Before | After |
|---|---|---|---|---|---|---|
| Take-off | 11 | 14.7 | 14.1, missed | 3.55 | 3.78 | 3.79, missed |
| Landing | 11 | 13.0 | 12.0, missed | 3.55 | 2.97 | 2.95 |
| Hard turn | 11 | 14.1 | 13.2, missed | 3.55 | 3.61 | 3.42 |
| Coast low | 11 | 14.0 | 13.1, missed | 3.55 | 3.67 | 3.48 |
| Over the town | 11 | 10.3 | 9.6 | 3.55 | 2.76 | 2.30 |
| Beside a bank | 11 | 13.8 | 9.7 | 3.55 | 2.39 | 2.08 |
| In cloud | 11 | 19.8 | 11.6, missed | 3.55 | 2.90 | 2.20 |
| Longest stop, worst of four starts | 100 | 776 | 758, missed | 100 | 730 | 174, missed |
| Memory on the card, MB | about 800 | 1,199 | 934, missed | 200 | 307 | 296, missed |
| Litter, KB a frame | 40 | 355 | 138, missed | 40 | 417 | 123, missed |
| KB before ENTER | 23,660 | 29,575 | 25,258, missed | 14,300 | 17,876 | 15,334, missed |

Working choices of the agents, open to change:

- **One cloud ray in four a frame, beside or inside a bank**, the rest kept from the frame before. A cut, a jump, a new size and a new context clear it, and the first frame after walks every ray. A pause keeps it.
- **A desktop's picture gets smaller only when many frames are late and the work reads long.** Either alone is no proof: a late frame may be the browser's doing, and a reading holds the wait behind the frame before. A minute with next to none late earns a try at the size above.
- **A picture that stands still is not drawn again**, so the sea and cloud stop once the start screen or a pause has settled.
- **Tried and taken out**: rocks and ground tiles near ones first, no grass from 48 m up, a coarser or moving scatter for the kept cloud. Figures in the notes.
