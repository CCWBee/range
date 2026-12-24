# The phone version

A plan for the agent that builds it, once the scene (`rebuild/whole`), the aircraft and the engines (`rebuild/typhoon-in`) have merged. Nothing here has been built, and nothing has run on an iPhone.

## Asked for

The owner, 24 December 2026:

- It is "meant to be an optimised game that can run fine on desktop or mobile", with the mobile version at "like 30 fps on iPhone 15 pro max".
- Clouds were "lumpy not fluffy" and should be "whispy".
- The reheat "doesn't get those diamonds and it's kinda opaque when it should be clearer".
- "Runways fine for now".

Everything else below, the budgets included, is an agent's working choice and open to a better reason.

## How sure each figure is

| Mark | Meaning |
|---|---|
| **M** | Measured on a GTX 1660 at the phone level, 1398 x 645, by GPU timer unless it says otherwise. Source: `docs/notes/phone-costs.md`, jobs 1224-165703-4baf and 1224-163434-61e7. It compares parts; it is not a phone's time |
| **D** | Documented by Apple, WebKit or ANGLE. The links are in the last table of the same note |
| **E** | Estimate or reasoning. Step 0 or the phone replaces it |

All **M** figures predate the new clouds, land, Typhoon and flames. Treat the order of the steps as provisional until step 0 is done.

**The assumed factor (E).** One GTX 1660 millisecond is taken as four on the phone, the slow end of the guess in `phone-costs.md`. No source supports it. The first phone run replaces it, and it will differ between parts: storing and loading tiles costs an Apple GPU time that the GTX 1660 does not show.

## Time budget

One frame at 30 a second is 33.3 ms. The rows are added as if nothing overlapped. The page and the graphics chip do overlap in practice, so this errs on the safe side.

| Part | Phone ms (E) |
|---|---|
| The picture, on the graphics chip | 16.0 |
| Weapons, enemies and their effects, on the graphics chip | 2.5 |
| Instruments and screen controls | 0.5 |
| Page script for the picture and the flight | 3.0 |
| Page script for weapons, enemies and sound | 2.5 |
| The browser's own work | 2.5 |
| **Work in a frame** | **27.0** |
| Kept free for heat: the work can become 23 per cent slower | 6.3 |
| **Frame** | **33.3** |

The page's script measured 2.1 ms median and 4.2 at the 95th percentile on the test machine's desktop processor (**M**, by the page's clock).

### The picture's 16 ms

The 16 ms is 4.0 on the GTX 1660 by the assumed factor. Of that, 0.45 is set aside for tile traffic which that card does not show. So **the gate is 3.55 ms median on the GTX 1660 at 1398 x 645, in every pose**.

| Part, GTX 1660 ms and (phone ms, E) | Now, outside cloud (M) | Budget outside | Now, in cloud (M) | Budget in cloud |
|---|---|---|---|---|
| Solid world, aircraft included | about 1.9 to 2.8 | 2.20 (8.8) | about 1.2 | 0.45 (1.8) |
| Edge smoothing, or joining samples | 0.14 to 0.18 | 0.10 (0.4) | 0.13 | 0.10 (0.4) |
| Distance and shade | 0.22 to 0.36 | 0.30 (1.2) | 0.08 | 0.10 (0.4) |
| Cloud, walked and laid over | 0.32 to 0.35 | 0.45 (1.8) | 4.43 | 2.60 (10.4) |
| Flame and its light in mist | 0.03, the old flame | 0.10 (0.4) | 0.03, the old flame | 0.15 (0.6) |
| Spray and smoke | 0 to 0.27 | 0.25 (1.0) | 0 | 0 |
| Glow and grade | 0.15 | 0.15 (0.6) | 0.15 | 0.15 (0.6) |
| Storing and loading tiles, unseen on this card | not known | 0.45 (1.8) | not known | 0.45 (1.8) |
| **Whole** | **2.90 to 3.69** | **4.00 (16.0)** | **5.98** | **4.00 (16.0)** |
| **Whole, as this card can show it: the gate** | **2.90 to 3.69** | **3.55** | **5.98** | **3.55** |

The 95th percentiles of those frames were 4.11 to 4.92 ms outside cloud and 6.78 in it. The gate is on the median because the tool's own pauses make that tail: with no pauses take-off was 3.66 and 3.68, and in cloud 5.94 and 5.98. Report both, and run once with no pauses.

The solid world is what is left of the frame after the other rows. Outside cloud the frame is at the gate: landing passes, and take-off, the turn and coast-low miss it by 0.01 to 0.14 ms. In cloud it misses by 2.4. The same take-off, timed the same way, was 3.69 ms in one job and 3.74 in another, so a miss under 0.1 needs a second job before it counts.

Outside cloud the cloud's row is larger than today's cost on purpose. The wispy edge may cost more there.

## Rules for the two things the owner is looking at

**Clouds.**
- Keep `volume.webp` at full size. The fine strands come from it.
- Outside cloud keep at least today's size and steps (0.4 of the picture each way, 44 steps). Half the rays there gives back 0.01 ms (**M**), so cutting them buys nothing. If the outside budget has room, spend it on more steps.
- Make savings only while the eye is inside a bank.
- At every cloud's outline a band of thin cloud must show the sky through it. Test: along the same lines across the same outlines, the distance over which cover goes from 0.1 to 0.8 is within a quarter of the desktop level's.
- Test for weave, grain and shimmer on 30 consecutive frames at 30 a second, in the climb and in the hard turn. A still does not show them.

**Flame.**
- It is already in its phone form in `engines.js`: three pieces of gas where the desktop has eight, and the same diamonds. The engine branch found no rise at take-off (median 8.1 ms before, 7.9 after, waiting on the card). Protect it; there is nothing worth cutting.
- Draw it at the picture's full size at every drawing size, and leave it out of any smaller or shared picture.
- Test at the smallest drawing size and with the chosen edge smoothing: at least six separate peaks of brightness from the side at full reheat, and a high-contrast edge visible through it past the first nozzle width. `tools/picture_fire.py` has both checks; add the size and the phone level to its cases.
- Known fault: with no picture of what moved, the glow still puts about 2 levels of 255 on the petals' outsides. If step 6 frees time, mark the player's pixels and keep the glow off them.

## The steps

| Step | Gives back, GTX 1660 ms | The picture loses |
|---|---|---|
| 1. Even 30 and a drawing size that follows the work | 1.3 to 1.7 outside cloud, 3.1 inside, from 1.5 down to 1.0 (**M**) | Some sharpness, only when the phone is short of time. Movement is less smooth than at 60 |
| 2. Leave out what the cloud hides | Up to 0.8 in cloud (**E**, from sea 0.47 and town 0.31 **M**) | Nothing |
| 3. Fewer passes and switches | Below 0.25 on this card; more on the phone (**E**) | Nothing |
| 4. Smaller cloud picture inside a bank | About 2.1 in cloud (**E**, from 1.73 for half the rays **M**) | The finest threads close to the eye, inside a bank only |
| 5. Coarser distant rocks | Up to 0.88 to 0.97 at the reef (**M** with no rocks at all); perhaps half (**E**) | Slightly simpler outlines on far blocks |
| 6. One sample, edges smoothed at the end | 0.46 to 0.83 outside cloud, 0.28 inside (**M**), less the smoothing; and 41 MB | Wing edges, wires and far roofs are a little softer or crawl |
| 7. Cheaper runway surface at a distance | Up to 1.20 at take-off and 0.63 at landing (**M** with no pavement at all); perhaps half (**E**) | Fine wear and thin water far down the runway |
| 8. Smaller files, and shaders before play | No frame time; removes waits | A slightly softer shore close to |

Savings do not add up. After each step run every pose again, and stop taking picture away once the gates and the phone run pass. Steps 1 to 3 and 8 are done whatever the figures say. Steps 4, 5 and 7 are for a gate that is still missed. Step 6 is decided by the phone and not by the GTX 1660, which hides most of what four samples cost there: if one or two samples save more on the phone than steps 4, 5 or 7, do it before them.

### Step 0. Measure again

1. On the merged build run `node tools/phone_costs.mjs --out out/costs --card "GTX 1660" --do counts,times,bytes` through the compute oracle. Fix any part names the merge changed. Add three poses: 200 m short of a bank, full reheat from the side, and spray and smoke together.
2. In the same job time the desktop level at 1920 x 1080: take-off, landing, the note's hard turn pose, coast-low, in cloud, and the hard flight.
3. Extend the phone test as under "Proof", and have the owner run it on the merged build. Work out the factor for the whole frame, and for each part by its switch.
4. Fill in the budget tables with the new figures and reorder steps 2 to 7.

Done when every **M** in the tables above is from the merged build. If the phone run cannot be had yet, carry on with steps 1 to 4 and 8, and mark the factor as still assumed.

### Step 1. Even 30, and a drawing size that follows the work

**Pace.** Measure the screen's refresh rate at start and again after the page returns from the background. Draw on every nth refresh, where n is the rate divided by 30, rounded, and never under 1. Do not assume 60: Low Power Mode holds Safari to 30, and WebKit keeps a 120 Hz screen to 60 only by a setting that is on by default (**D**). Count refreshes and give the picture exactly n refreshes of time, since timestamps wobble and Safari gives them to the whole millisecond (**D**), so work out the refresh rate from the average of many gaps and not from the middle one. If refreshes were missed, add them. The flight keeps its own 120 steps a second. The desktop has no cap.

**What to measure.** With the cap on, frames arrive 33 ms apart whether the work took 10 ms or 30, so the interval cannot show spare time. Use two signals:
- Missed draws: a draw that came one refresh or more late.
- Work: on one draw in fifteen, set a `fenceSync` after the last call and look at it from message events until it has passed. Start of frame to that moment is the work. That Safari answers finely enough is not confirmed: compare it with the read-back in "Proof" on the phone. If it does not, go by missed draws alone.

**What to change.** The sizes are 1.5, 1.3, 1.15 and 1.0 of the page's points.
- Go down one after 4 missed draws in 60, or when the median of the last 8 work readings is over 27 ms.
- Go up one after 20 seconds under 20 ms with no miss. Each size has about a third more pixels than the next one down, so 20 becomes at most about 27.
- Wait at least 4 seconds between changes. A size that has failed twice is not tried again in that visit.
- A change makes every target again (`Frame.make` and the cloud sheet). Time that on the phone. If it costs a missed draw every time, allocate the targets once at 1.5 and draw into a part of them.
- `?size=1.5` holds a size and `?pace=off` takes the cap off, for tools.

Done when a test with a pretended clock and pretended work goes down, recovers, and does not swing between two sizes; when refresh rates of 30, 60, 80 and 120 each give even draws; and when a screen at 80, which 30 does not divide, holds one rate and does not alternate between two.

### Step 2. Leave out what the cloud hides

Inside a bank the sea, town, rocks, plants, lamps and land are drawn and cannot be seen. On the page, walk a few rays through the grid that `Clouds.thickness` reads, over the whole view and with a margin for the next frames' turn. When every ray is closed well before the nearest of those parts, hide them. The grid does not know the torn gaps in the cloud, so set the limit high.

Done when 120 frames of the climb and the hard turn, drawn with and without the step, differ by no more than one level of 255 in any pixel.

### Step 3. Fewer passes and switches

There are 21 passes a frame, 16 in cloud (**M**). Each is a store, and often a load, on an Apple GPU (**D**).

1. Walk the cloud before the join, since it needs only the distance. Then lay it over inside the join's own shader, where it needs no pass of its own. Laying it over costs 0.25 ms even with no cloud in view (**M**), so first test the sheet for cover and skip the nine reads where there is none.
2. After that, spray, smoke and flame draw into the join's target without leaving it. Keep the joined picture's alpha exactly as the blend made it, because the lamps are dimmed by it.
3. Clear each target that is wholly drawn over, before drawing, so its old contents are not loaded. Let go of depth and samples that nothing reads later, with `invalidateFramebuffer`. This probably saves little while four samples are kept (**E**): Safari's join has to write them out first (**D**).
4. Take the glow from five halvings to four. Its widest part shrinks a little: compare around the reheat and the runway lamps, and leave it at five if it shows.

Done when at most 18 passes are left outside cloud, or 20 if the glow keeps five halvings, and the picture is within one level of 255 of the one before, apart from item 4. Report `phone-costs` before and after, and the same comparison on the phone.

### Step 4. A smaller cloud picture inside a bank

Outside, nothing changes. As the eye goes in, move from 0.4 to 0.25 of the picture each way, which is 39 per cent of the rays. The part of the cloud near the eye fills in gradually, so change size where the view is already mostly white, and fade between the two over about half a second. Use the grid at the eye to know in advance; do not wait for missed draws.

The in-cloud picture already showed a fine weave (before the new clouds), and fewer rays make a weave coarser. If it shows, or the gate is still missed, spread the rays over frames:

- Each frame walks a quarter of the rays of the 0.4 picture, a different quarter each time, into a kept copy. This needs two kept pairs, 4.4 MB together.
- Bring the old copy forward by the camera's movement and the distance already kept in the sheet. Cloud stands nearly still, so no picture of what moved is needed.
- Drop an old value where the first solid thing on its ray has changed, or the wing drags a ghost through the cloud. Drop everything on a cut.
- It costs one more pass, and a new view takes four frames to fill, 133 ms at 30. Streaming wisps within about 150 m smear first: walk those afresh each frame.

Use this only inside cloud. Outside it adds a pass and memory to save under 0.1 ms.

Done when the in-cloud pose is at most 3.55 ms with cloud at most 2.6, the pose 200 m short of the bank is at most 3.55, and both cloud tests above pass while going in and coming out.

### Step 5. Coarser distant rocks

The granite blocks are 1.09 to 1.16 million triangles in the turn and at coast-low, over two thirds of the picture (**M**). Add one coarser shape for each block, used beyond about 300 m, and choose by how many pixels the block covers so that it also suits other sizes. Keep the blocks at the waterline whole.

Done when the rocks are under 350,000 triangles in both poses and no block visibly changes shape in 60 consecutive frames of the coast leg.

### Step 6. One sample, with edges smoothed at the end

In Safari four samples are written to memory and read back each frame, about 41 MB each way by size (**D** for the path, **E** for the cost). One sample avoids it.

Smooth edges inside the last pass, before grain, from the brightness of the graded neighbours. Lamps far off are one pixel, and smoothing would spread them: leave out pixels that are brighter than white before the grade.

If wing edges or runway lines crawl in 60 consecutive frames, use two samples. That gives back 0.16 to 0.30 ms outside cloud and about 21 MB. Two older notes in `CLAUDE.md` speak against fewer samples; `phone-costs.md` says why they may not hold here. Look for the black square under the aircraft they mention.

Done when the owner has seen both side by side, moving, on the phone. This one changes the look, so the choice is his.

### Step 7. Cheaper runway surface at a distance

The owner has accepted the runway, so it must look the same at phone size. Near the eye change nothing. Beyond about 120 m, where a slab is a few pixels long, leave out the noises that no longer show and take their average. Use a real branch, so that the cost goes too.

Done when ramp, take-off and landing are within two levels of 255 on average over the pavement, with no line where the change happens, and take-off is at most 3.55 ms with spray.

### Step 8. Files, memory and shaders

**Shaders.** A cold start waited 39 times for compiled programs, 15.3 s in all with Direct3D's compiler, 24 of them and 12.7 s before the first picture (**M**). Safari's compiler is different, so the seconds do not carry over. Make every material and pass first, ask for all of them together with `compileAsync` (`KHR_parallel_shader_compile` is in WebKit's list, **D**), and wait without blocking. `Frame.pass` makes its materials at first use, so give it a list to make in advance. The one-sample, in-cloud and pace variants go on that list too. Turn off three's reading of each program's log outside tests. The aircraft becomes playable only when all programs are linked and each has drawn once into the one-pixel target. Today it can be flown from the first picture, so this makes the player wait a little longer at the start in exchange for no stalls in the first minute.

Done when `phone_costs` counts no new program and no wait for one after the aircraft is playable, through both paths, a crash and a restart.

**Bytes.** See the budget below. Send the phone only its 45 per cent of the plants, a shore map already at 2048, and no field walls: the phone fetches `walls.bin` and never uses it. Town, roads, rocks, plants and smoke already wait for the first picture. What comes before it is mostly ground tiles (4.9 MB, 109 of them), surface sets (2.6), the near shore (1.45), the cloud volume (0.8), pavement (0.65) and the aircraft's paint (0.64). So the saving there is the smaller shore and about half the tiles: fetch the nearest and coarsest first and the rest after. Pack at most one new tile in a frame while flying; packing tiles took 135 ms over seven uploads (**M**).

**Memory.** Close each source picture once it is on the graphics chip. Find what the 180 KB of litter a frame is and remove it: clearing it up made most of the slow script frames.

### If it still does not fit

Take these in order, one at a time, measuring on the phone after each:

| Cut | Gives back, GTX 1660 ms (M) | The picture loses |
|---|---|---|
| Half the spray's steps | 0.11 at take-off | Softer spray |
| Close surface sets off | 0.25 take-off, 0.15 landing | Grain of ground and concrete near the eye |
| Shade off, aircraft's own shadow kept | About 0.24 low down | Dark corners and contact under buildings and rocks |
| Land as its painted picture only | 0.54 to 0.60 outside cloud | All detail finer than the tiles; the ground is soft low down |

Leave plants, cars, lamps and airfield buildings as they are: each gives back 0.08 ms or less. Halving the waves gives back 0.06 at most.

## Memory budget

By the page's own sums, as `phone-costs.md` counts it. The limit is today's peak with the game parts included.

| | Now, MB (M) | Budget, MB (E) |
|---|---|---|
| Render targets | 72 | 40, with one sample and the kept cloud |
| Ground tiles | 52 | 52 |
| Other pictures and volumes | about 104 | 75 |
| Vertex and index buffers | 23 | 25 |
| Weapons, enemies, sound, screen controls | none yet | 60 |
| **All** | **252** | **252** |

With two samples the targets are about 56 MB: take the difference from the game's share or say that the limit has moved. The 29 MB from other pictures should come first from the lamplight on the ground (21.3 MB) and the two plain 2048 pictures (32 MB); compare night lamps and the shoreline by eye.

The only limit found is one WebKit engineer's remark of about 1.5 GB for a page's process, which may be passed while the phone has memory to spare; the person he was answering saw reloads at about 3 GB on an iPhone 15 Pro Max (**D**, one bug report). Whether graphics memory counts towards it is not known. The proof is that Safari does not reload the page.

## Download budget

| | Now, MB (M) | Budget, MB (E) |
|---|---|---|
| At the first picture, by the page's own count | 12.9 | 10 |
| The whole picture | 17.6 | 15.5 |
| Weapons, enemies and sound | none yet | 2.5 |
| **All, when ready to play** | **17.6** | **18** |

The server had sent 13.9 and 16.8 MB by the time the tool saw the first picture, since later files were already on their way. The older limit for the first picture was 12 MB, and it is missed by both counts. The 15.5 is 17.6, less about 1.0 of plants, 1.0 of shore, 0.15 of walls and 0.64 for the old aircraft's paint, plus an assumed 0.7 for the new aircraft. Count it on the merged build.

## Proof: the test page on the real phone

`tools/phone_serve.mjs --lan` serves `rebuild/phone-test/` over home wifi today. A hosted playtest is meant to replace that (`2026-12-24-hosted-playtest.md`), and its deploy has not been approved. This plan needs only the local one.

**Change the test page first:**
1. **Count drawn frames.** It counts screen refreshes now, so with the cap on it would report about 60 whatever was drawn. Have the picture say when it draws.
2. Report late draws, the drawing size over time, the work readings, and seconds to playable. Give the lap comparison for each leg too, since the average can hide one leg.
3. Add a measuring mode with the cap off and the size held. For each pose draw eight frames, read back one pixel, and divide the time by eight; repeat 20 times. This gives the work without a graphics timer, which Safari keeps off (**D**). Run it at 1.0, 1.25 and 1.5, and with each part switched off as in `phone_costs_page.js`, one and two samples included. The samples' reading also replaces the 0.45 ms set aside for tiles.
4. Add a loaded mode that stands in for the game: 2.5 ms of script and a full-screen drawing set to 2.5 ms on that phone by the read-back. Drop it when the real parts exist.
5. Add a long mode: the route flown for 15 minutes.

**The owner's part:** same wifi, phone on its side and off its charger, Low Power Mode off, Auto-Lock at Never. Run the measuring mode once, then the long run in loaded mode, and copy back both results.

**It passes when**, in loaded mode, in every leg of every lap, the last included:
- the usual figure is 30, and so is the slowest 1 in 20;
- no more than 1 draw in 100 is late, and after the first lap none takes over 100 ms;
- for most of each leg outside cloud the drawing size is 1.3 or above in the first lap and 1.15 or above in the last;
- there is no error, no lost graphics context and no reload;
- the owner, flying it himself, is content with the clouds, the flame and the edges.

A run at 30 without the loaded mode does not show that there is room for the game. A pass on the GTX 1660 gates alone is not a pass.

## What also speeds up the desktop

On the GTX 1660 at 1920 x 1080, waiting on the card, the desktop's take-off has a median of 14.1 to 14.4 ms and a 95th percentile of 15.4 to 17.6 from run to run. Its long frames come from being close to the limit, and about 1 ms off cures them (`rebuild/picture/PLAN.md`, "The long frames at take-off", on `rebuild/whole`).

What is recorded for hard flying is the hard flight, 22.7 ms at the 95th percentile. Its slow sixth is inside the bank, at a median of 18 to 19 ms, so cloud steps cure it and rock steps do not. The low banked turn has not been timed at the desktop level; step 0 does that.

The gains below are expectations. Time each at the desktop level.

| Step | Take-off | Hard flight in cloud | Low hard turn |
|---|---|---|---|
| 2. Leave out what the cloud hides | no | yes | no |
| 3. Cloud laid over in the join; glow unchanged | yes | yes | yes |
| 4. Cloud rays spread over frames inside a bank | no | **the main one** | no |
| 5. Coarser distant rocks | no | no | **the main one** |
| 6. Two samples for four, never one | yes, by pixels perhaps 0.4 | little | yes, perhaps 0.6 |
| 7. Runway noises left out at a distance | **the main one** | no | no |
| 8. Less litter, shaders before play | fewer single long frames | the same | the same |

For step 4 the desktop goes straight to spreading the rays, because its picture has room for the finer cloud and it already keeps history. Switching off the shade at take-off also cured the tail (13.2 ms median). So one slice of shade in place of two is the next thing to try there; it loses a little smoothness in dark corners. The desktop keeps its drawing size and has no cap.

## Not known

- Anything about the phone's speed, heat, memory limit or loading time.
- What the new clouds, land, aircraft and flames cost at the phone level by GPU timer.
- Whether the factor of four is near. At a higher factor a frame at the gate takes more than its 16 ms, first out of the room kept for heat and then out of the drawing size.
- Whether Safari's fence answers finely enough for step 1. WebKit looks at a fence at most once in a task, and its clock counts whole milliseconds (**D**), so a reading cannot be finer than that.
- Whether a hot phone halves Safari's rate. WebKit has such a setting, off by default (**D**); what the phone's own Safari sets is not known. A run that starts at 60 refreshes and later shows 30 would look like it.
