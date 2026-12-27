# Frame rate and what the game costs to run

## Asked for

The owner, 26 December 2026: another model had made performance improvements; make sure they are in, and pursue any performance left on the table. What matters most is frames a second and the resources the game takes to run, then the rest. He likes how it looks and plays: that does not change.

## Where it starts

`a2ef09b` holds those improvements, checked and merged: 26.6 to 23.1 s to entry on the desktop level, 23.1 to 18.9 on the phone's, tile choosing four times and pavement choosing eleven times cheaper. By its own figures it gave **no reliable gain in frame rate**. That is what is left.

Known, on a GTX 1660: take-off about 14 ms at 1920 x 1080 with a tail over 16, landing 12.6, inside cloud the worst; the phone level's worst is also inside cloud. A stop of 0.3 to 0.9 s in some first take-offs, inside one draw call, cause unknown. About 966 MB of textures on the desktop level and 250 MB on the phone's. About 180 KB of litter a frame. 29.5 and 18 MB before ENTER.

## Targets (working choices)

| | Desktop 1920 x 1080 | Phone level 1398 x 645 |
|---|---|---|
| Every pose, median | 11 ms | 3.55 ms |
| Take-off, 95th percentile | 14 ms | |
| Longest stop in a first flight | 100 ms | 100 ms |
| Texture and target memory | a third less | 200 MB |
| Litter a frame | 40 KB | 40 KB |
| Bytes before ENTER | 20 per cent less | 20 per cent less |
| Idle or paused, tab hidden | next to no work | the same |

Report honestly what is missed. No figure is claimed from one run: two versions in one job, order reversed, at least two rounds.

## Rules

- Measure first, then cut the largest part. A change that shows no gain beyond noise comes out again.
- The picture is the gate. Same pose, before and after: mean difference under one level of 255 and nothing a person would see; moving shots looked at for shimmer, weave and popping. Lower quality is allowed only behind the automatic size or detail step, when a machine is falling behind.
- Read the plan's list of things already tried (`rebuild/picture/PLAN.md`, `docs/specs/2026-12-24-phone-version.md`, `docs/notes/phone-costs.md`, the last two gotchas in `CLAUDE.md`) and do not try them again without a new reason.
- Ideas to weigh, none settled: a cloud budget for the eye inside a bank; not drawing what cloud hides; fewer passes; a depth-first pass; draw order; triangles and rocks at distance; textures packed on the card on the desktop too; one drawing size that follows the work on the desktop as on the phone; litter; shaders made ready without blocking.
- Flight, controls, weapons and the hit camera are not touched.

## Streams

`perf/frame` (worktree `game`): what the card does in a frame. `perf/load` (worktree `camera`): the stop at take-off, script time, litter, memory, bytes and loading. Landmarks (`tools/landmarks`, `landmarks.js`, the landmark packs, `rebuild/picture/land`) belong to another pass at the same time.

## Added at 7:30pm on 26 December

- Two later commits, `7dda248` (rock buffers sized by shape, distant coastal blocks skipped) and `fcfa24d` (loading gauge driven by finished work), are merged into `rebuild/notes` and `perf/load`. The frame stream merges `rebuild/notes` before its first change. Figures are still compared with `a2ef09b`; say what these two commits gave apart from what you gave.
- The other model has finished: `d98d29f` lets a phone with room to spare draw faster than thirty and drops to fifteen a second in menus and pauses. It is in `rebuild/notes` and `perf/load` too, and `src/pace.js` is free again. Build on it, and check its claim that quality is never traded for the faster pace. By its own measure a phone setting on the GTX 1660 drew 28.6 to 42.5 a second in the air and stayed at 28.5 on the runway.
- At `3f285dc` the node chain (316 checks) and `qa_game` on the desktop level pass. `qa_game --tier phone` failed once, on an integrated Intel UHD chip (job `1226-193501-cbb6`): 20 draws a second, 95th percentile 103 ms, and 4.98 s flown in 6, because `src/main.js` counts at most 0.1 s a draw. It passes on the GTX 1660. Two things for the load stream: show whether `a2ef09b` does the same on that chip, so that the pacing change is cleared or blamed; and make the check say NOT JUDGED, as `qa_sortie` does, where the machine is too slow to judge. The steps after that line (lost context, restart, menu, other level) did not run there.

## Added on the night of 26 December: leads from the other model's review

Passed on at the owner's request. They are leads to rank with the measured list, not findings; the timings quoted were checked against `out/fc/g2` and `out/fc/a3`, the code was read at `3f285dc`, and nothing was timed anew. Skip whatever is already done or already in the plan. Pacing (`src/pace.js`), the rock buffers and skipped coast blocks, and the loading gauge are in `3f285dc`: time that version before touching any of them, since the first figures are from `a2ef09b`.

Where two figures stand together they are the middle and the 95th percentile, in milliseconds, from the GTX 1660.

Frame stream, in this order unless the measured ranking says otherwise:

1. **Land, near first.** Land is 3.30 (4.35) of 10.16 in the desktop smoke pose and 1.58 (2.54) of 4.09 in the phone's. Confirmed in the code: every tile's mesh stands at the origin (`place` is a uniform), so the renderer's sort sees equal depths and tiles are drawn in the order they were made. Give them an order by distance. Then try tighter boxes: `choose` pads each by 12 m below and 14 m above. A tile may never vanish at the edge of the view or drop its skirt.
2. **Smoke.** 0.86 (3.86) on the desktop, so the bad frames are the matter. Each puff already covers only its own quad, in one draw with no depth test; the same run counts the smoke laid 22 times over the picture. Look at that overdraw first. Conservative screen bounds can help the full-screen passes that follow it, if any run where there is no smoke. The phone's kill pose is a different case: there the fight's models are the largest part, 0.93 (1.63) of 3.07, and smoke is 0.15.
3. **`smear0`**, 1.05 in the desktop smoke pose and 0.63 or less elsewhere: find out why it differs.
4. **Cloud, inside a bank.** The walk is 5.63 (6.07) of 11.94. `clouds.js` already cuts the ray to the grid's box and takes steps 2.4 times as long where the coarse grid is empty, so the new idea is only a jump over a span proved empty: for example a coarser grid holding the most cloud in each block and its neighbours, enough to cover the filter and the pull of the noise. A span that might hold cloud is walked as now.

Load stream:

5. **`pavementDistance` in `physics.js`.** Confirmed: it builds a new list of rings for every polygon it reaches and measures every edge. The review counted 81,609 edges after the polygon test over 216 points beside the runway, and 5,055 once each edge has its own box widened by 120 m. That is a count and no frame time, and it did not stand out in the script figures of `g2`; its worth may be in litter and in the frames near the runway, so measure those. Work the boxes out once. Keep the holes, the inside test and the distance formula exactly. Distances of 120 m or more may come back different, because `terrainHeight` treats them all alike; show that it is the only caller. Compare `terrainHeight` old against new for exact equality at random points, along every pavement edge and hole, and either side of 120 m, then compare whole flight traces, take-off and landing included. This is the one change to `physics.js` that the rule on flight allows.

Both:

6. **Timing reads kept out of play.** `readPixels` is 5.57 ms a frame of script in the desktop fight run and 4.03 in the phone's. Show whether that is only the measuring tool waiting for the card. If any of it runs in ordinary play, it goes; if none does, leave it out of every script figure reported.
7. **How it is judged.** Fixed drawing size, middle and 95th percentile, first take-off stops, memory, and pictures in motion. The phone setting on a GTX 1660 says nothing certain about a real phone: never report it as one. A change that slows any pose or alters flight or the picture comes out. No release change.

8. **Load stream: a screen that slows down is taken for a phone that is late** (`src/pace.js`). Reported by the other model and reproduced at `3f285dc` with a pretended clock, called in the game's own order with 3 ms of work (`out/repace.mjs` in the `camera` worktree, git-ignored). When the screen drops to a whole fraction of its old rate, every gap is a whole number of old refreshes, so `drift` stays at nought and the rate is never counted again. If the new gap does not also divide `every`, each draw then counts as late, and the size is cut for no reason:

   | Screen, from and to | Late draws in 12 s | Draws a second | Size at the end |
   |---|---|---|---|
   | 90 to 45 | 269 of 270 | 22.5 | 1.5 to 1 |
   | 144 to 72 | 288 of 288 | 24 | 1.5 to 1 |
   | 144 to 48 | 288 of 288 | 24 | 1.5 to 1 |
   | 120 to 40 | 240 of 240 | 20 | 1.5 to 1 |
   | 80 to 40 | 239 of 240 | 20 | 1.5 to 1 |
   | 60 to 30, 120 to 60, 120 to 30, 90 to 30 | 0 to 3 | 30 or more | 1.5 |
   | 45 or 72 throughout | 0 | 32 and 36 | 1.5 |

   The first cut comes about 2.5 s after the change. With the faster cadence already on (10 s of warming), 144 to 72 and 120 to 40 still fail and 90 to 45 does not. The other model counted a smaller fall, to 1.15, probably because its sizes began only after the warming; the fault is the same. `tools/test_pace.mjs` tries only 60 to 30, 30 to 60, 60 to 120 and 120 to 60, so it cannot see this.

   Wanted: a steady new gap of two or more old refreshes, held for a while, together with low measured work, is a new screen rate. Take it from the gaps already kept (`settle(this.recent)`), never through `measure()`, which holds the picture still. Then the count of late draws and the readings begin again. Guards, each with a test that fails on the present code or would fail on a careless fix:
   - the pairs above, before and after the faster cadence is on, end at 1.5 with even draws and true time;
   - the same gaps with 40 ms of work are a real overload: the size still falls, as it does now;
   - no readings to be had: late draws alone still bring the size down, as the present test asks;
   - low readings do not prove headroom by themselves, since the fence does not see other work that holds the page up: say what was decided there and why;
   - a short run of slow frames is not a new rate, and a screen that speeds up again is noticed;
   - no draw is skipped or held while the rate is counted again.

   All of this is a pretended clock. Whether any phone does it has not been seen, and a 60 screen that drops to 30, as in a phone's power saving, is not affected.
