# What the phone level costs

Measured on 24 December 2026 at `ce9d054` (counts, memory, bytes) and `9a78dc2` (times); `rebuild/picture` and
`rebuild/shared` are the same in both. That is before the new clouds, land, sky, aircraft and flames were merged, so the
order of the parts has to be measured again after that merge. Nothing in the picture was changed.

**A GTX 1660 is not a phone.** Every time below compares one part with another on that card. None of them is
a claim about an iPhone, and the page has not been timed on one here.

## What it says

1. **The frame is held by pixels, not by triangles, calls or script.** At take-off, 0.95 of the 3.69 ms goes when it is
   drawn at 1.25 of the page's points and 1.74 when drawn at 1.0; at 0.5 only 0.83 ms is left. No other single
   switch does as much, inside cloud excepted.
2. **Being inside cloud is the worst frame:** 5.98 ms against 2.90 to 3.69 for the others, and 4.43 of it is the cloud.
   Half the rays give back 1.73, half the steps 1.10. Outside the cloud the same two give back 0.03 or less.
3. **Next come** the runway surface (1.20 at take-off), the granite rocks (0.97 at coast-low), four samples in
   place of one (0.46 to 0.83 outside cloud), the ground's own shader (0.54 to 0.60) and the sea (0.40 to 0.47 where it is in view).
4. **Plants, cars, lamps, airfield buildings and the aircraft itself cost next to nothing on this card:** 0.08 ms or less each.
   Halving plants or cars for speed alone buys nothing here. They do cost triangles, calls and bytes.
5. **Memory is about 250 MB of pictures, targets and meshes by the page's own sums**, well under the one limit a WebKit
   engineer has given. Loading is the larger risk: 17.6 MB is sent, and compiling shaders held the page for 15.3 s on a cold start on that machine.

## How it was measured

`tools/phone_costs.mjs` with `tools/phone_costs_page.js`, on the ordinary page at `?tier=phone`, in headless Chrome on a
GTX 1660 over Direct3D 11. The page is untouched: the tool reaches into its running parts, so without the tool nothing differs.

    node tools/phone_costs.mjs --out out/costs --card "GTX 1660" --do counts,times,bytes
    node tools/phone_costs.mjs --out out/blocks --angle swiftshader --do blocks

- Page of 932 x 430 points at 3x. The phone level draws at 1.5 of the points, so 1398 x 645. Older tables in `PLAN.md` used
  1266 x 585, 18 per cent fewer pixels. On the phone itself Safari's bars and the margins round the notch may leave less than 932 x 430; not checked.
- Times are from the browser's GPU timer queries (`EXT_disjoint_timer_query_webgl2`), one round each whole frame. The row
  with the wait is the script plus a one-pixel read back, and holds about 3 ms that belongs to the timer and the browser.
- Frames run one after another, not paced, so the card had no time to slow down: its core clock read 1890 to 1905 MHz at the median and the 95th percentile
  in every pose. The low end of those readings was lost: some of the clock's lines were read in pieces, so a dip would not have shown.
- Each switch ran 60 frames, three times over, between runs of the whole picture. A saving is the middle of the three. Two runs of the
  whole picture lay 0.004 ms apart at most by the median and 0.012 by the 95th percentile, so a saving under 0.02 ms is nothing. That holds within one job: take-off as a whole, timed the same way, was 3.69 ms in one and 3.74 in another.
- Savings do not add up. Take the land away and the sea behind it is drawn instead, which is why a plain land saves as much as none.
- **Read the medians. The 95th percentile here is the tool's own rhythm, not a tail in the picture.** The tool pauses for the browser after every fourth frame,
  and frames after a pause can take about 1 ms more. With no pauses take-off was 3.66 median and 3.68 at the 95th, in cloud 5.94 and 5.98. With a pause after every
  frame, as a real page has, they were 3.72 and 4.92, and 5.97 and 6.79: the median hardly moves. Savings for the clouds, pavement, aircraft and one sample came out within 0.06 ms in all three ways. `--pause` sets it.
- The hard turn is a held picture (about 130 m over the water, 65 degrees of bank, full reheat), not a turn being flown. In-cloud is a
  camera with cloud at the eye. The stock `cloud` view is beside the bank, not in it, and costs 2.97 ms.

## The whole frame

Milliseconds on the graphics card unless the row says otherwise.

|  | Take-off | Landing | Hard turn | Coast low | In cloud |
|---|---|---|---|---|---|
| Whole frame, median / 95th | 3.69 / 4.92 | 2.90 / 4.11 | 3.56 / 4.76 | 3.64 / 4.90 | 5.98 / 6.78 |
| Frame with the wait on the card, median / 95th | 6.4 / 6.9 | 5.7 / 6.3 | 6.3 / 7.0 | 6.5 / 7.1 | 8.3 / 8.9 |
| Page script inside the frame, median / 95th | 1.7 / 2.4 | 1.9 / 2.7 | 1.9 / 2.6 | 1.9 / 2.7 | 1.3 / 2.1 |
| Draw calls | 181 | 183 | 182 | 188 | 131 |
| Triangles | 402,922 | 415,486 | 1,550,341 | 1,499,288 | 341,686 |

## What each part gives back

| Saved, ms | Take-off | Landing | Hard turn | Coast low | In cloud |
|---|---|---|---|---|---|
| Clouds off | 0.29 | 0.32 | 0.33 | 0.34 | 4.43 |
| Clouds: half the rays | 0.01 | 0.00 | 0.01 | 0.00 | 1.73 |
| Clouds: half the steps, twice as long | 0.02 | 0.02 | 0.03 | 0.03 | 1.10 |
| Spray off | 0.27 | 0.00 | 0.00 | 0.00 | 0.00 |
| Spray: half the steps | 0.11 | 0.00 | 0.00 | 0.00 | 0.00 |
| Flames off | 0.03 | 0.00 | 0.02 | 0.00 | 0.03 |
| Sea off | 0.00 | 0.03 | 0.44 | 0.40 | 0.47 |
| Sea: no waves | 0.00 | 0.01 | 0.18 | 0.16 | 0.25 |
| Sea: half the waves | 0.00 | 0.01 | 0.04 | 0.04 | 0.06 |
| Land off | 0.57 | 0.42 | 0.46 | 0.52 | 0.10 |
| Land: painted picture only | 0.60 | 0.60 | 0.54 | 0.58 | 0.10 |
| Close surface sets off | 0.25 | 0.15 | 0.00 | 0.00 | 0.01 |
| Pavement off | 1.20 | 0.63 | 0.01 | 0.01 | 0.02 |
| Rocks off | 0.00 | 0.00 | 0.88 | 0.97 | 0.00 |
| Shade (contact and hollow shadows) off | 0.27 | 0.24 | 0.14 | 0.13 | 0.01 |
| Aircraft shadow alone off | 0.03 | 0.03 | 0.01 | 0.01 | 0.00 |
| Glow off | 0.11 | 0.11 | 0.10 | 0.10 | 0.11 |
| Two samples for four | 0.16 | 0.19 | 0.29 | 0.30 | 0.06 |
| One sample for four | 0.46 | 0.52 | 0.80 | 0.83 | 0.28 |
| Plants off | 0.01 | 0.02 | 0.01 | 0.01 | 0.00 |
| Plants: half | 0.01 | 0.01 | 0.01 | 0.00 | 0.00 |
| Town off | 0.28 | 0.30 | 0.33 | 0.33 | 0.31 |
| Lamps off | 0.02 | 0.02 | 0.01 | 0.01 | 0.08 |
| Lamps: half | 0.01 | 0.01 | 0.00 | 0.01 | 0.02 |
| Cars off | 0.01 | 0.01 | 0.00 | 0.00 | 0.00 |
| Cars: half | 0.00 | 0.00 | 0.00 | 0.00 | 0.00 |
| Airfield buildings off | -0.02 | -0.02 | 0.00 | 0.00 | 0.01 |
| Aircraft off | 0.07 | 0.04 | 0.03 | 0.06 | -0.03 |
| Sky off | 0.05 | 0.04 | 0.06 | 0.06 | 0.04 |
| Drawn at 1.25 | 0.95 | 0.71 | 0.72 | 0.74 | 1.66 |
| Drawn at 1.0 | 1.74 | 1.31 | 1.34 | 1.41 | 3.08 |
| Drawn at 0.5 (a check on what follows size, not a proposal) | 2.86 | 2.13 | 2.20 | 2.33 | 4.93 |
| Everything drawn off, passes left on | 3.30 | 2.51 | 3.17 | 3.25 | 5.68 |
| Everything off, shade and glow too | 3.50 | 2.70 | 3.36 | 3.44 | 5.78 |

Only the take-off pose has any spray. "Half the steps" of cloud walks as far in steps twice as long. There is no shadow
pass to switch off: the contact, hollow and aircraft shadows are the shade pass.

The same runs as medians and 95th percentiles of what was left:

| Median / 95th left, ms | Take-off | Landing | Hard turn | Coast low | In cloud |
|---|---|---|---|---|---|
| Clouds off | 3.40 / 4.58 | 2.58 / 3.81 | 3.22 / 4.34 | 3.30 / 4.38 | 1.56 / 2.21 |
| Clouds: half the rays | 3.68 / 4.86 | 2.90 / 4.12 | 3.54 / 4.73 | 3.63 / 4.89 | 4.25 / 4.66 |
| Clouds: half the steps, twice as long | 3.67 / 4.95 | 2.88 / 4.14 | 3.52 / 4.75 | 3.61 / 4.98 | 4.88 / 5.40 |
| Spray off | 3.43 / 4.51 | 2.90 / 4.08 | 3.55 / 4.73 | 3.64 / 4.83 | 5.98 / 6.48 |
| Spray: half the steps | 3.58 / 4.79 | 2.90 / 4.21 | 3.55 / 4.72 | 3.64 / 5.05 | 5.98 / 6.54 |
| Flames off | 3.66 / 4.88 | 2.90 / 4.07 | 3.53 / 4.82 | 3.64 / 4.87 | 5.96 / 6.88 |
| Sea off | 3.69 / 4.90 | 2.88 / 4.12 | 3.11 / 4.31 | 3.24 / 4.51 | 5.51 / 6.41 |
| Sea: no waves | 3.69 / 4.89 | 2.89 / 4.07 | 3.37 / 4.55 | 3.48 / 4.76 | 5.74 / 6.20 |
| Sea: half the waves | 3.69 / 4.83 | 2.90 / 4.11 | 3.51 / 4.74 | 3.60 / 4.93 | 5.93 / 6.42 |
| Land off | 3.12 / 3.87 | 2.48 / 3.32 | 3.08 / 3.98 | 3.12 / 4.00 | 5.88 / 6.50 |
| Land: painted picture only | 3.10 / 4.23 | 2.30 / 3.59 | 3.01 / 4.12 | 3.05 / 4.19 | 5.89 / 6.75 |
| Close surface sets off | 3.44 / 4.68 | 2.75 / 4.00 | 3.55 / 4.84 | 3.64 / 4.93 | 5.98 / 6.73 |
| Pavement off | 2.50 / 3.70 | 2.27 / 3.49 | 3.55 / 4.70 | 3.62 / 5.73 | 5.96 / 6.77 |
| Rocks off | 3.69 / 4.87 | 2.90 / 4.11 | 2.68 / 3.87 | 2.66 / 3.89 | 5.98 / 6.99 |
| Shade (contact and hollow shadows) off | 3.42 / 4.55 | 2.66 / 3.77 | 3.42 / 4.58 | 3.51 / 4.69 | 5.98 / 6.30 |
| Aircraft shadow alone off | 3.66 / 4.88 | 2.87 / 4.13 | 3.54 / 4.72 | 3.63 / 4.88 | 5.98 / 6.43 |
| Glow off | 3.59 / 4.84 | 2.79 / 3.88 | 3.45 / 4.57 | 3.53 / 4.64 | 5.88 / 6.38 |
| Two samples for four | 3.53 / 4.80 | 2.71 / 3.97 | 3.26 / 4.51 | 3.34 / 4.70 | 5.93 / 6.83 |
| One sample for four | 3.23 / 4.38 | 2.38 / 3.69 | 2.75 / 3.91 | 2.80 / 3.98 | 5.70 / 6.48 |
| Plants off | 3.69 / 4.94 | 2.88 / 4.06 | 3.55 / 4.66 | 3.63 / 4.81 | 5.98 / 6.90 |
| Plants: half | 3.69 / 4.98 | 2.89 / 4.10 | 3.55 / 4.77 | 3.64 / 4.94 | 5.98 / 6.42 |
| Town off | 3.42 / 4.48 | 2.60 / 3.59 | 3.22 / 4.18 | 3.31 / 4.34 | 5.67 / 6.23 |
| Lamps off | 3.67 / 4.96 | 2.88 / 4.00 | 3.54 / 4.81 | 3.62 / 4.99 | 5.90 / 6.71 |
| Lamps: half | 3.68 / 4.91 | 2.89 / 4.18 | 3.55 / 4.76 | 3.63 / 4.86 | 5.97 / 6.49 |
| Cars off | 3.69 / 4.45 | 2.89 / 4.10 | 3.56 / 4.82 | 3.63 / 4.97 | 5.98 / 6.79 |
| Cars: half | 3.69 / 4.92 | 2.90 / 4.16 | 3.55 / 4.79 | 3.64 / 4.97 | 5.98 / 6.90 |
| Airfield buildings off | 3.71 / 4.93 | 2.91 / 4.06 | 3.55 / 4.63 | 3.63 / 4.71 | 5.97 / 6.67 |
| Aircraft off | 3.62 / 4.39 | 2.86 / 3.58 | 3.52 / 4.47 | 3.58 / 4.58 | 6.01 / 6.50 |
| Sky off | 3.64 / 4.76 | 2.86 / 4.17 | 3.50 / 4.72 | 3.58 / 4.77 | 5.93 / 6.75 |
| Drawn at 1.25 | 2.74 / 3.98 | 2.18 / 3.49 | 2.84 / 4.15 | 2.90 / 4.29 | 4.33 / 4.83 |
| Drawn at 1.0 | 1.95 / 3.24 | 1.59 / 2.96 | 2.21 / 3.54 | 2.23 / 3.54 | 2.91 / 3.79 |
| Drawn at 0.5 (a check on what follows size, not a proposal) | 0.83 / 2.05 | 0.77 / 2.07 | 1.35 / 2.66 | 1.30 / 2.58 | 1.05 / 1.94 |
| Everything drawn off, passes left on | 0.39 / 0.55 | 0.39 / 0.43 | 0.39 / 0.44 | 0.39 / 0.43 | 0.30 / 0.33 |
| Everything off, shade and glow too | 0.20 / 0.21 | 0.20 / 0.21 | 0.20 / 0.21 | 0.20 / 0.21 | 0.20 / 0.21 |

### The finishing passes one at a time

One frame cut into about 50 timed stretches, medians in ms. So many timers and pauses make the frame 1 to 2 ms longer, and the first objects
drawn (the aircraft) carry the start of the frame, so use this for the passes and the tables above for the drawn parts.

| Pass | Take-off | Coast low |
|---|---|---|
| Joining the four samples, colour and depth | 0.14 | 0.18 |
| Distance | 0.03 | 0.03 |
| Shade, all its draws | 0.27 | 0.13 |
| Joining the shade to the picture | 0.06 | 0.06 |
| Cloud walk (in cloud 4.16) | 0.08 | 0.09 |
| Cloud laid over the picture (in cloud 0.27) | 0.25 | 0.25 |
| Glow: first, halving, growing | 0.10 | 0.10 |
| Grade and grain to the page | 0.05 | 0.05 |

Laying the cloud over the picture costs the same with hardly any cloud in view: it runs over the whole screen.

### Drawn where it cannot be seen

Inside cloud nothing below can be seen, and yet the sea costs 0.47 ms and the town 0.31, and 341,686 triangles go in. The in-cloud capture
also shows a fine weave over the whole picture. That belongs to the cloud work, and is noted here because fewer rays would make it coarser.

## Counts

| | Take-off | Landing | Hard turn | Coast low | In cloud |
|---|---|---|---|---|---|
| Render passes in a frame, blit and page included | 21 | 21 | 21 | 21 | 16 |
| Calls into WebGL in a frame | 1,121 | 1,128 | 1,069 | 1,114 | 818 |
| Triangles of the rocks | 0 | 0 | 1,160,958 | 1,094,340 | 0 |
| Triangles of the town | 220,394 | 220,400 | 239,279 | 242,564 | 243,103 |
| Triangles of the land | 65,152 | 57,344 | 44,288 | 57,088 | 6,400 |
| Triangles of the lamps | 38,252 | 38,252 | 38,252 | 38,252 | 38,252 |
| Triangles of the aircraft | 34,040 | 33,880 | 30,400 | 30,240 | 30,400 |
| Triangles of the plants | 27,594 | 45,702 | 13,616 | 13,256 | 0 |
| Draw calls of the aircraft | 58 | 56 | 51 | 49 | 51 |

42 shader programs live in every pose, counted as made less those deleted. When the page is ready it is 40, and 42 from the first pose on.

## Memory

Worked out from every size given to WebGL, mip levels and samples included. A driver may pad or compress. Here a MB is 1,048,576 bytes;
under "Loading and stalls" it is a million.

| | MB |
|---|---|
| Pictures and single-sample targets, most in any pose | 187 |
| Four-sample colour and depth | 41 |
| Vertex and index buffers | 23 |
| All together, highest seen, a minute of flight included | 252 |

| Largest | MB |
|---|---|
| Ground tiles, 512, packed: 132 at take-off, 157 after a minute's flight | 44 to 52 |
| Two plain pictures 2048 across, no mip levels | 32 |
| Four-sample colour, half float | 27.5 |
| Lamplight on the ground, 4096 x 1024 | 21.3 |
| Four-sample depth | 13.8 |
| Two single-sample half float pictures, full size | 13.8 |
| Surface sets | 8 |
| Cloud density, 256 x 32 x 256 | 8 |
| One picture of 1536 x 960 with mip levels | 7.5 |
| Cloud detail, 128 cubed | 4.6 |

Every target together, the four-sample ones included, is about 72 MB, and 41 MB of that is there only for four samples in
place of one. In Chrome the page's process held 268 MB when ready and 480 after the flight, 573 at its highest; the graphics
process 464 at its highest. Chrome on Windows says little about Safari's figures.

## Loading and stalls

| | Phone level | Desktop level |
|---|---|---|
| Sent when the first picture is drawn | 16.8 MB (13.9 in a second job) | 11.9 MB |
| Sent when the parts are ready | 17.6 MB | 17.2 MB |
| Sent when it has settled | 17.6 MB, 216 files | 25.3 MB, 374 files |

Sent by the tool's own server, with gzip on scripts, JSON and plain binaries. The phone sends more before its first picture because it has 109 tiles
in place by then, the desktop one.

The report that it takes the desktop's plant and cloud files is right. `plants.bin` (1.84 MB), `plants.webp` (0.28) and
`volume.webp` (0.81) are the same files on both levels. So are `shore_near.webp` (1.45) and `paint.webp` (0.64), sent at full size and then
shrunk on the device. Together 5.0 of the 17.6 MB. The rest: ground tiles 4.9, surface sets 2.6, pavement 0.65, town 0.59, scripts 0.51, and smaller ones.

- Cold start on that machine: first picture at 19.4 s, ready at 22.8. **The page stood still for 15.3 s at 39 waits for compiled
  programs**, 24 of them and 12.7 s before the first picture and the last three just after it was ready. The land was the longest at 3.4 s, two pavement ones 1.9 each. A second visit with the browser's stored shaders took 4.6 s. This is Direct3D's
  compiler; Metal's is another, so the count of blocking waits carries over and the seconds do not.
- After ready: two more programs in the first pose (29 ms), one first draw of 144 ms, the packing of new tiles 135 ms over seven uploads. In a
  minute's flight after that, no new program, and one frame in 3,600 over 50 ms.
- The page waits because three asks each program for its log. `compileAsync`, which three r160 has, is not called anywhere.

## Page script

2.1 ms median and 4.2 at the 95th percentile over 30 s flown, on that desktop processor, with 23 of 1,800 frames over 16 ms and 32 at worst.
Most of the slow ones fall where the page's memory drops by about 29 MB, so they are the browser clearing up. The tool's own bookkeeping is in that too;
what makes the litter was not traced. In the picture's own code the largest are the timing of the frame in `main.js` (0.47 ms, some of it the tool's) and `update` in `models.js` (0.21).

## On an Apple GPU in Safari

"Read" is from the linked source. "Not confirmed" could not be settled without the phone. ANGLE and WebKit links are to their current main branch, which can be ahead of the Safari on a phone.

| In this code | What Safari on an A17 Pro does | Standing |
|---|---|---|
| Colour and depth drawn with four samples, then joined by `blitFramebuffer` | ANGLE answers a blit by [starting a pass on the target and drawing the source into it](https://raw.githubusercontent.com/google/angle/main/src/libANGLE/renderer/metal/FrameBufferMtl.mm), and its shader [reads the four-sample picture as a texture](https://raw.githubusercontent.com/google/angle/main/src/libANGLE/renderer/metal/shaders/blit.metal), sample 0 for depth. So all four samples must be written out to memory and read back. Apple's cheap way is to [join in tile memory and store only the result](https://developer.apple.com/documentation/metal/setting-load-and-store-actions), which this path does not reach. By size that is 41 MB written and up to 41 read each frame, about 2.5 GB a second at 30 frames, before any compression by the chip | Read. What it costs in time: not confirmed |
| three lets those samples go after the join only on one headset's browser (`supportsInvalidateFramebuffer` in `vendor/three.module.js`) | ANGLE does turn `invalidateFramebuffer` into [a store of "don't care"](https://raw.githubusercontent.com/google/angle/main/src/libANGLE/renderer/metal/FrameBufferMtl.mm), but the blit has needed the samples by then, so turning it on would probably save little here | First part read; the conclusion is reasoned, not confirmed |
| `WEBGL_multisampled_render_to_texture`, which would join in tile memory | Not among [WebKit's WebGL 2 extensions](https://raw.githubusercontent.com/WebKit/WebKit/main/Source/WebCore/html/canvas/WebGL2RenderingContext.cpp) | Read |
| 21 passes a frame, most of them sampling the one before | Apple's chips draw in tiles and [write each to memory when it is done](https://developer.apple.com/documentation/metal/tailor-your-apps-for-apple-gpus-and-tile-based-deferred-rendering); a load is ["significantly slower"](https://developer.apple.com/documentation/metal/setting-load-and-store-actions) than a clear or none. Counted here: no pass after the first is cleared or let go. The joined picture is drawn into in two separate passes, so its first contents and depth are loaded again | Read. Cost not confirmed; a GTX 1660 hides it |
| Overdraw: land under rocks, sea under land | An Apple GPU [works out what is visible in a tile before shading it](https://developer.apple.com/documentation/metal/tailor-your-apps-for-apple-gpus-and-tile-based-deferred-rendering), so solid things hidden by others should cost less there. Shaders that `discard` are thought to lose some of that | First part read; `discard` not confirmed at source |
| Drawing into R32F, RGBA16F, R11F_G11F_B10F, and pairs of RGBA16F | Needs `EXT_color_buffer_float`, [there in iOS 16.4 at the latest](https://bugs.webkit.org/show_bug.cgi?id=247240). The [Metal tables](https://developer.apple.com/metal/Metal-Feature-Set-Tables.pdf) allow all three on this chip | Read |
| Smooth filtering of 32-bit float | The iOS devices of May 2023, before this chip, could not, and iOS 16.4 and earlier wrongly [said they could](https://bugs.webkit.org/show_bug.cgi?id=247240). It does not matter: every R32F picture here is read without filtering, and the filtered ones are half float or R11F_G11F_B10F | Read, and checked in the code |
| Blending into 32-bit float (`EXT_float_blend`) | [Missing on iOS devices in 2023](https://bugs.webkit.org/show_bug.cgi?id=247240). Nothing here blends into one | Read, and checked in the code |
| 24-bit depth | Not among the depth formats of Apple's chips: ANGLE [gives 32-bit float](https://raw.githubusercontent.com/google/angle/main/src/libANGLE/renderer/metal/mtl_format_table_autogen.mm). Same size, slightly different rounding far away | Read in the general part of that table; the rest of the file was not read |
| Samplers with no precision given: the cloud sheet and its distance (to 17,000 m in half float), the lamplight, the surface sets. GLSL ES makes a plain `sampler2D` `lowp`, three makes arrays `mediump` | Safe today: the file in which ANGLE writes its Metal shaders [emits full floats and never half](https://raw.githubusercontent.com/google/angle/main/src/compiler/translator/msl/EmitMetal.cpp). That is how it is built, not a promise, and another phone's driver may round them. `highp` on those that carry distances is the safe form | Read in one file of ANGLE; the picture on the phone not confirmed |
| `mediump` as a way to speed | For the same reason it should buy nothing in Safari today, though [Apple advises 16-bit where it fits](https://developer.apple.com/documentation/xcode/reducing-shader-bottlenecks) | Read, same limit |
| Loose texture sizes: 256 x 32 x 256 and 128 cubed | The limit is [2048 a side](https://developer.apple.com/metal/Metal-Feature-Set-Tables.pdf) for 3D and 16,384 for flat pictures; WebGL 2 needs no power of two | Read |
| Compressed pictures | The page ships **none**: WebP and PNG, unpacked to 4 bytes a pixel. Only the ground tiles are packed, on the device, by `squeeze.js`: to ETC2 where offered, else DXT5. ANGLE [offers ETC2 on every Apple GPU](https://raw.githubusercontent.com/google/angle/main/src/libANGLE/renderer/metal/DisplayMtl.mm) and the [Metal tables](https://developer.apple.com/metal/Metal-Feature-Set-Tables.pdf) list it as native. So Safari takes the ETC2 path, which **no timing here has run**. In a software renderer it drew without an error, 0.63 of a level in 255 from the plain tiles on average, 0.12 per cent of values far off | Path read, drawn in software; on the phone not confirmed |
| ASTC | In the Metal tables for this chip and in WebKit's list. Would allow smaller files packed beforehand; not used | Read |
| BC (DXT) | The Metal tables give it to this chip's family, but not to iPhones before it, so ETC2 or ASTC is the choice for phones | Read |
| Unpacking with `DecompressionStream` | [Since Safari 16.4](https://bugs.webkit.org/show_bug.cgi?id=256330), the same floor as the float targets | Read |
| `createImageBitmap` with resize, `premultiplyAlpha: 'none'`, `colorSpaceConversion: 'none'` | [WebKit's code](https://raw.githubusercontent.com/WebKit/WebKit/main/Source/WebCore/html/ImageBitmap.cpp) handles the first two and does not appear to read the third. It matters only if a data picture carries a colour profile | Code read; effect not confirmed |
| Compiling without a stall | `KHR_parallel_shader_compile` is [in WebKit's list](https://raw.githubusercontent.com/WebKit/WebKit/main/Source/WebCore/html/canvas/WebGL2RenderingContext.cpp) | Read |
| Timing on the phone | The timer query needs a setting that is [off by default, marked for developers](https://raw.githubusercontent.com/WebKit/WebKit/main/Source/WTF/Scripts/Preferences/UnifiedWebPreferences.yaml), so a page on an ordinary iPhone must time frames, not parts | Read |
| Memory at which Safari reloads the page | A WebKit engineer, August 2024: page processes on an iPhone have [a "soft" limit of around 1.5GB](https://bugs.webkit.org/show_bug.cgi?id=277848) and may be killed past it if other processes need the memory, less on phones with less RAM. The report he was answering saw reloads at about 3 GB on an iPhone 15 Pro and Pro Max, and at 1.5 on a 12 Pro. No figure from Apple for WebGL was found. WebGL was [moved to a separate graphics process on iOS in 2022](https://bugs.webkit.org/show_bug.cgi?id=236382); whether its memory counts against the page or has a limit of its own is not known | One engineer's remark; the rest not confirmed |
| 30 frames a second | Safari [holds a page to 30 in Low Power Mode, on purpose](https://bugs.webkit.org/show_bug.cgi?id=215745) (2020). Its [frame rate code](https://raw.githubusercontent.com/WebKit/WebKit/main/Source/WebCore/platform/graphics/AnimationFrameRate.cpp) would halve the rate for heat too, but only with a [setting that is off by default](https://raw.githubusercontent.com/WebKit/WebKit/main/Source/WTF/Scripts/Preferences/UnifiedWebPreferences.yaml) | Read; whether the phone's Safari turns that setting on: not known |
| Screens faster than 60 | WebKit [prefers a rate near 60 by default](https://raw.githubusercontent.com/WebKit/WebKit/main/Source/WTF/Scripts/Preferences/UnifiedWebPreferences.yaml), so this phone's 120 Hz screen should give a page 60 | Read; on the phone not confirmed |
| Times of frames | Given [to the whole millisecond](https://raw.githubusercontent.com/WebKit/WebKit/main/Source/WebCore/page/Performance.cpp) on a page that is not isolated from other sites. At 60 a second single gaps read 16 or 17 ms, so one gap alone reads as 59 or 63, and at 30 as 29 or 30. The test page averages the gaps within a millisecond of the one it reports | Read |

## What to do, in order

A working plan, to be measured again once the picture is settled.

1. **Time it on the phone first.** Frame times at 1.0, 1.25 and 1.5, in cloud and at take-off, with four samples and with one, would settle more than any table here.
2. **Let the drawing size follow the frame time**, between 1.0 and 1.5. It is the largest lever outside cloud (1.3 to 1.7 ms of 2.9 to 3.7) and second only to the cloud itself inside it (3.1 of 6.0), and needs no new art.
3. **Give the cloud a budget for when the eye is inside it.** Fewer rays there only: they return 1.73 ms, and the picture outside stays as it is.
   Skip the sea and the town when the cloud hides them (up to about 0.8 more). Whatever the new clouds are, hold the in-cloud pose to the same limit.
4. **Try the picture without four samples**, with edges smoothed in the last pass. It saves 0.46 to 0.83 ms outside cloud less whatever the smoothing costs, and 41 MB, and it removes the samples written out and read back,
   which is likely to weigh more on a phone than on this card. It changes the look, so judge it by eye.
   Two notes in `CLAUDE.md` speak against fewer samples, both from the old renderer. One found 0.1 to 0.2 ms from two samples, inside its noise; here two give 0.16 to 0.30 and one 0.46 to 0.83, against noise of about 0.01.
   The other had a hard black square under the aircraft with none; the take-off and coast-low captures with one sample here show no such square.
5. **Runway surface and rocks:** a cheaper pavement shader beyond the near pages, and coarser blocks beyond a few hundred metres (1.1 million triangles at the reef).
6. **Fewer passes:** lay the cloud, spray and flames in the pass that joins the shade where they allow it, and clear or let go what is not kept.
7. **Bytes and loading:** phone versions of the plant, cloud, shore and paint files (5.0 MB now), fewer tiles before the first picture, and programs compiled without blocking.
8. **Leave plants, cars, lamps and airfield buildings alone** for speed.

An estimate, and only arithmetic: if the A17 Pro had between a half and a quarter of this card's speed, a ratio that was guessed and not checked, the medians outside cloud
would be 6 to 15 ms and in cloud 12 to 24, before heat, Safari's own work and the cost of writing tiles out. 30 frames a second allows 33 ms. Whether the phone meets that is not known.

## Not measured

- Anything on an iPhone, or in Safari on any machine.
- The ETC2 path on real hardware, the cost of storing and loading tiles, `mediump`, heat.
- The new clouds, flames, land and aircraft.
- What litters the page's memory in flight.
