# Picture: the plan

Thesis: the frame is the subject. Decide what each part of the picture must do, do the heavy work
offline at the resolution it is seen at, and keep the page to one forward pass with no shadow maps, a pass for what
hangs in the air and a last one for the grade. The light in all five concepts is one thing: a dusk after rain, with the sun behind a deck of
cloud and a clear slot at the horizon. There are no cast sun shadows in any of them. So the light can be
baked: sky light, occlusion and a soft directional term go into the ground, the cloud and the models.

## What each part has to do

| Part | Job in the frame | How it is drawn | Running cost |
|---|---|---|---|
| Sky | The top half: a heavy, varied deck, closed and dark to the left of the runway, with a thin broken gold band under it on two sides | A volume of cloud marched offline into one 8192 x 2048 panorama, rows packed towards the horizon; its own shader hangs finer lumps under the deck from the baked cloud cube, bright on the side towards the light and dark in the lee | One full screen lookup, thirty of the cube and six of noise |
| Cloud banks | Depth in the air, something to fly through | Each bank is a heap of lobes laid into a coarse grid on load, with the sky and slot light that reaches each cell; a 128 cube of baked billow and wisp gives it form at five scales. Walked in up to 128 steps into a half-size picture, each ray as far as the first solid thing, with three looks towards the light at every step inside cloud | One pass at a quarter of the pixels, only where there is cloud |
| Land | Dark, varied, real places; never one brown sheet | A quadtree of 512 px tiles painted offline from the map data at up to 0.3 m a pixel, sky light and occlusion already in them, wetness in alpha; heights in the same file | One texture lookup, one mesh a tile |
| Near ground | Holds up at 10 to 60 m, where a tile runs out | Noise evaluated in the shader at the scale of the pixel, faded out by footprint | Near pixels only |
| Rock and surf | The coast's edge | Eight blocks of broken granite, jointed and split offline, in two weights, placed some thousands of times over rock raised in the heights; painted from three sides so nothing is drawn out down a wall; foam is drawn by the sea from a baked distance to the waterline | Part of land and sea |
| Sea | Scale, a silver sheet under the bright band, no repeat | One sheet; a sum of waves in unrelated directions, each removed as it falls under a pixel and turned into roughness, reflecting the panorama; facets that lean away mirror the low band and lay the sheet, in patches | Arithmetic, no tiled map |
| Trees, hedges | Give the land its grain at 300 m | Crowns built and shaded offline from several heights, one quad each; hedges on their banks, with granite walls along some of them | Instances |
| Houses | Read as houses, some lit | Walls and pitched roofs from the real footprints, built on load; each room is lit or dark by the shared town's own lot. Panes fade between 520 and 1,000 m and each building becomes a few separate points of light | One mesh a cell |
| Lamps | The scale of the place at dusk | The shared airfield lamps (1,193) and town lamps (4,276), the coloured strings along St Aubin's Bay (1,603 bulbs), rooms, cars, boats and 50 sea lights, all through one rule from candela to brightness | Points, a few draws |
| Light on the ground | The pools under the lamps | The shared town's light map, read in the land shader | Four lookups |
| Terminal and hangars | Something to steer by on the approach | The old rendered building with its lookout, the glazed hall under six vaults and the pier of gates on their real outlines; heights and roof shapes are estimates | Joined by material |
| Pavement | Half of three frames: wet slabs and pools | The shared pavement map: 80 cm for the whole field, 20 and 10 cm pages round the eye. Slabs, joints and wear are its own, water lies in its hollows, and the sheen runs in long lanes down the runway | Near pixels only |
| Grass by the runway | Something to pass over | Tussocks in a square that wraps round the camera, kept off the concrete by a baked map of distances | 34,000 instances |
| Aircraft | The one bright, precise object | Our own airframe, lofted and painted offline, sky occlusion at every corner, lit by the same panorama | About 40 draws |
| Air | Separates near, middle and far | One function in every shader: extinction by colour and height, towards the colour of the horizon in that direction | A few instructions |
| Grade | One picture | Every material gives back light. The frame is drawn into half floats and the grade is put on once, at the end | One full screen pass |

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

`frame.js`. Sky, ground, sea, lamps and aircraft go into one half-float target with four samples and a depth that can be
read. A pass turns that depth into metres. The cloud is walked against it and laid over, then spray and engine flame are
added, each asking how much cloud stands in front of it. The last pass grades the whole picture. Lamps, fire and lit
rooms may be brighter than white, which gives a later glow something to work from. The order and the names follow the
separate finishing work, so that it can take this file's place: solid scene, distance, a drawing of what is in the air
with `depth` in metres, then the picture.

## The slot

There are two openings, centred on headings 028 and 248, because the runway and St Ouen's Bay both look towards light in the
concepts. Between and behind them the deck runs on to the horizon and the sky there is dark. A low tail of the first
opening reaches a little left of the runway's end.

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
| Cloud walk | half size, 128 steps | two fifths size, 44 steps |
| Grass by the runway | 34,000 tussocks | none |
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
| Triangles | 633k to 3,499k | 292k to 1,495k |
| Draw calls | 149 to 233 | 119 to 175 (117 to 172 before the frame was one target) |
| Textures in memory, worked out from sizes | 904 to 908 MB on the flights (602 to 683 before) | 211 MB on the flights (142 to 152 before) |
| Sent before the first frame | 10.5 MB | 11.2 MB |
| Sent by the time every part is ready | 17.2 MB | 15.6 MB |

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
| Desktop, 1920 x 1080, plain | 9.4 ms | 11.6 ms | 16.8 ms | 43 | 28 ms |
| Desktop, hard | 9.3 ms | 22.8 ms | 26.8 ms | 378 | 49 ms |
| Phone parts, 1266 x 585, plain | 8.2 ms | 12.0 ms | 14.9 ms | 32 | 30 ms |
| Phone parts, hard | 8.0 ms | 11.4 ms | 14.4 ms | 32 | 31 ms |
| Desktop, held for 300 frames, eight views | 8.3 to 11.3 ms | 8.9 to 11.8 ms | | 0 to 2 | 10 to 34 ms |
| Phone parts, held, eight views | 5.8 to 8.3 ms | 8.6 to 9.8 ms | | 0 or 1 | 9 to 28 ms |
| Nothing drawn, for the floor | 2.8 ms | 3.0 ms | | | 123 ms |

Four desktop figures are over the limits of 10 and 16 ms. Inside a bank a frame takes about 20 ms, which is the first
sixth of the hard flight and nearly all of its slow frames; the held cloud view takes 11.3 ms, the reef 11.0
and take-off 10.3. The likely reason, read from the code and
not measured part by part, is that a walk that starts inside cloud meets it at every step. Asking for the light at every third step took 1.6 ms
off. Longer steps showed as a weave over the whole cloud and were taken out again. What is left to try is a smaller cloud
picture while the eye is inside, or frames that share their rays over time once the finish keeps the last one.

Why the phone parts take as long as the desktop's: they are not held up by the page, whose own work is 1.3 ms of the
8.2, and about 3 ms of every figure is the timer itself. What is left is waiting on the card. It has about a third of the
pixels and a third of the triangles to draw and still takes as long, which fits a card that lowers its clock when a paced 60
frames a second leaves it idle. The held views fit that too: the view does not move, yet most take 4.5 to 5.5 ms for its first
hundred frames and 6 to 8.6 ms after that. The clock itself was not logged. These times therefore say nothing about a phone.

Earlier runs stalled for 100 to 500 ms several times a flight. The timer made a new message channel for every
wait, thousands a second, and each stall was the browser clearing them away: the heap fell by 10 to 39 MB in
the same frame, and the stalls came just as well with nothing drawn. With one channel kept for every wait no
flight has a frame over 50 ms, and nor has the page's own animation loop in 25 seconds of keyed flight. One
frame of about 110 ms remains in the run that draws nothing; it is spent waiting on the graphics process.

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
- Scattered banks are kept out of the bright quarter beyond the runway, where three long low ones are placed by hand.
- The haze takes less than half its colour from the horizon behind it. All of it made the far sea pink.
- The two smallest scales of the cloud fade out with distance, so far banks have rounder edges than near ones.
- `tools/picture_sky.py` writes both sizes of the sky and nothing tidies it afterwards.
- Anything that reads `slot`, `field` or the panorama to bake light of its own has to be run again after this sky.

## Working choices of the third pass, third stage

Also open to a better reason.

- The land was painted again with the light of the two openings in it, so `DAY` in `land.js` is now a plain darkening and no longer a
  change of colour. Plants and the cloud volume were not run again.
- Low ledges of rock stand off every shore but the town's (`shoal` in `tools/picture_land.py`), broken by noise. The map has only the
  larger reefs; where these lie is invented, and the bay's beach keeps its sand.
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

What is still short: a road from under 10 m is soft, foam near the eye is one flat blue-grey, the ground mesh leaves a few thin peaks in
the water by the lighthouse, and the sky is brighter and busier than the concepts'.

## Where an outside scan or map would help

Nothing was fetched. These are the places where one would show, with the size and terms to confirm before use.

| Where | What | About | Terms |
|---|---|---|---|
| Concrete and asphalt from under 5 m | Scanned wet asphalt and worn concrete, 2K colour, height and roughness | 3 to 6 MB each as WebP, under 1 MB cut to one tile | Poly Haven and ambientCG publish theirs as CC0 |
| Heath and rough grass at 10 to 60 m | A scanned grass and heather ground at 2K | 3 to 6 MB, under 1 MB cut down | CC0 from the same two |
| Cloud edges from under 300 m | A volume of a real or simulated cumulus, cut to 128 a side | 2 to 4 MB, about 1 MB as slices | Several cloud volumes are free to download; none was checked for its licence |
| Low reefs and gullies off the shore | A chart of drying rocks, as outlines with heights | Under 1 MB once cut to this coast | Official charts are licensed for a fee; the open map has only the larger rocks |
| Terminal and hangar heights | Building heights from an airborne survey of the island | A few KB once reduced to this field | The licence of any Jersey survey has not been checked |
