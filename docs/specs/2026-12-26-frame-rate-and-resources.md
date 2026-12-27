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

## Added on the morning of 27 December: for the join and the check

From the other model's second review of the two streams (`STATE.md` on `rebuild/notes`, commit `8cde6cf`, "For the integration lead"). Its figures were checked against `camera/out/logs/gc-phone.log` and are right. They come from separate branches: do not add the two streams' savings together. Put these into the checks the join and the check already make; repeat only what the join can have changed. No release change.

1. **Time to ENTER on the phone level is no better.** Lights at 20.5 and 18.4 s new against 18.9 and 19.2 s old, though litter fell from 295 to 123 KB a frame and bytes by 16%. Trace the last upload, the last shader and the first frame that can be played, all in one run, and say which one ENTER waits for. The longest waits have changed kind, from shader logs to `texSubImage2D` (up to 3.6 s in all). The review offers one trial: of the 21 surface files (2.83 MB), bring after ENTER only those shown to be unused on the runway, with a cold turn towards the town, a restart and a restored context as controls. The gauge never runs ahead of work that is done. If it cannot be had safely, report the target as missed.
2. **Memory still peaks at 293 MB on the phone level** (target 200). Look first at how long the multisampled scene, the sharp sky reflection and the jet paint are held. The control is the picture as it is: the horizon, a low sun, the canopy, the hit camera.
3. **A fixed drawing size first, then the size left to follow the work**, for the joined timings on both levels. This matters more since `7a90ff9`, which lets the desktop's size move: a smaller picture may never be reported as a faster one. Give the size beside every figure.
   **Added at 5:20pm: the desktop's size does fall on the GTX 1660, so this is open and not only OUTSTANDING.** In `1227-162606-809a` (`fbfb492`, which has `d58e4b6`) the new version went from 1 to .81 in both rounds and stayed there: 34% fewer pixels. The old one went 1, .9, 1 in one round and stayed at 1 in the other, at about the same 57 frames a second. So the desktop's `play` rows after the drop are not a gain at equal picture; never set them beside the fixed-size figures without the size. On the phone level it is the other way: the new version held 1.5 in both rounds where the old fell to 1.3 and 1.15.
   What the capture can and cannot say, from `tools/refute.mjs`:
   - The drop came 9 s after ENTER in both rounds. Take-off is watched for 7.5 s, then the aircraft is put into the turn and 1.5 s go unrecorded. So the drop falls at or close to that jump, in the part no row covers. Times are in whole seconds, so this is likely and not shown.
   - Seven views of 8.5 s follow, about 59 s in all. `CALM` is 60 s, so the capture ended before the size could come back by that road. "Never returned" is not yet a fault in the way back.
   Next comparison: write down the time of each change to a tenth of a second, with what was happening (ENTER, first take-off, jump, ground arriving), the late frames and the work readings that caused it, and the seconds spent at each size. Fly a real take-off with no jump. Then hold one steady view for well over 60 s after a drop, with late windows repeated, and say whether the size returns. Fly the same view at the same pace with the size fixed at 1.
   How it is judged (a working choice): if fixed 1 keeps the pace, the drop bought nothing and is a FAIL. A burst of late frames at ENTER, a restart, a jump or the first take-off is not a card falling behind; the likely cure is not to count those moments, with a pretended-clock test that fails on `d58e4b6` and a card that truly falls behind as the control.
4. **The kept cloud** (`b9588df`): after a camera cut, a pause, a restart, a change of window size and a restored context, compare the first frame and moving edges with a picture that keeps nothing. Name what resets it in each case. If the context is lost on both versions, that comparison does not count.
   **Added at 1:25pm: show that reuse happened.** `--clear` in `tools/frame_versions.mjs` (at `6b81847`) passes on the mean difference alone. `sparing` does not say what was drawn: `clouds.js` walks one ray in four only when `sparing && !fresh`, so two pictures with every ray walked can pass as identical. `turn` goes up only on a quarter walk, so record how much it rises on each drawn frame, for both versions:
   - the control rises by 0 on every frame;
   - the other rises by 0 on the first frame after each event that must clear the kept cloud, and by 1 a frame after that, in a view heavy enough for it (`in-cloud`, `cloud`). Count draws, not film steps, since the pause draws sixty times. If a pause or another event is not meant to clear it, say so and expect 1;
   - a view that never rises is UNVERIFIED, not PASS, and a wrong rise is FAIL;
   - prove the check once by suppressing the clearing after a cut: it must then fail.
   The same goes for `--lost`: show reuse before the loss, a full walk on the first frame back, and reuse again after it.
   Keep crops at actual size of moving cloud edges, flying straight and turning, and look at them. The mean passed the regular stripes that `3528c1d` later cured. No fault in the game is claimed here; it is the check that proves too little.
5. **The tilt check** in `tools/qa_panel.mjs` (line 168) waits 900 ms of wall time and tests size only, so a wrong direction would pass and a slow machine fails (0.089 seen against 0.1). Measure the signed change from the bank it began with, after equal game time, for a tilt each way, with a limit on wall time. Do not lower the 0.1.
6. **Exit codes.** `play2.log` holds FAIL lines and still ends with exit 0, since its stages were run one after another. Keep each stage's own exit code, and fail the job if any stage fails. Search every log for FAIL before calling a job passed.
7. **Leaving the runway.** `play3.log` ends each take-off at nearly the same place (z about -1977), "Off the paved surface, too fast", on a slow laptop; later flights passed. Record speed, game time, touch state and the reason before blaming the gear or the physics, and run the same take-off on `a2ef09b` on the same machine.
8. **The hit camera's hold**, from the release branch's desktop sortie: 3.42 and 3.47 s where 4 is asked, at 10 to 18 frames a second, not explained. If it comes back on the joined build on the GTX 1660, find the cause.

A sustained flight on a real phone is the owner's to make, at the test address; nothing measured here stands in for it.

### How the join's results are set down

A table in `docs/notes/frame-costs.md`, one line for each of the eight points above and each line below, marked PASS, FAIL or OUTSTANDING, with the figure, the commit and the job behind it. The check agent marks its own, and the fix agent brings the table up to date. An item nobody ran is OUTSTANDING, never left out. Fill gaps only: a result that the join cannot have changed is carried over with its commit, not run again.

9. **Start to the first frame that can be flown**, cold (empty browser store) and again straight after, on both levels: when the lights come on, and when a control first moves the aircraft.
10. **The gauge never goes back**, on a first load, after a file is refused and asked for again, and on a second try after a failure. It reaches 100 only when ENTER can be pressed.
11. **Middle and 95th percentile in pairs**, old and new in one job with the order reversed: at a fixed drawing size, then with the size left to move, the size beside each.
12. **The picture after a restored context**, measured against the same pose before the loss, on both levels, the kept cloud, reflections, jet paint and ground included.
13. **A real phone: heat, and the rate held over a long flight.** OUTSTANDING until the owner has flown it at the test address. No run on a desktop card closes it.

**Targets missed stay in sight.** The summary opens with every target of this document that was missed, with target, before and after, even if all else passes. At the time of writing, on the load stream alone: memory on the card, litter and bytes before ENTER, all three on both levels, and time to ENTER on the phone level.

From the two streams' final reports, before the join: the desktop's 11 ms is missed at take-off (14.3), landing (12.2), hard turn (13.3), coast low (13.3) and in cloud (12.3), all run one after another and none yet paced at 60; the phone level's 3.55 ms is missed at take-off (3.62); the 100 ms stop is missed on the desktop (180 to 253) with no gain, and in one of four starts on the phone level (181).

### Runs known to be hidden or missing, 27 December, 10:45am

Read in the logs. Put each in the results table.

- **`v4` is OUTSTANDING.** Twenty goes, never on the GTX 1660, exit 3, and no report: `out/pf/v4/` does not exist. It was to time `7a90ff9` against the version before the smear change, by pose, and each part of the desktop frame. No figure may be drawn from it. `v1` (8 goes) and the load stream's `stopG` ended the same way; `stopH` was on its way there.
- **`final1` of the load stream is a FAIL that was marked passed** (`1227-080248-9cbb`, exit 0). One stage in it crashed on take-off, "Off the paved surface, too fast", at z -1977, the place where `play2` and `play3` crash. So the crash is in the finished load stream too, on the laptop's Iris Xe. Point 7 above is open until it is explained, or shown to happen just the same on `a2ef09b` on that machine.
- `play2` is a FAIL as well: seven FAIL lines under exit 0.
- `out/pf/play.log` as it stands now holds a PASS for each level, with one page that did not open and was opened again. Both ran on an Intel UHD, so neither is a speed result.

- **`stops` of the independent check is NOT TIMED so far**, 27 December, 5:45pm. Its goes landed on an Intel UHD and ended with exit 3 (`1227-171755-1473`, `1227-172101-9f90`, `1227-173434-522f`); `1227-173906-cd84` was left in the queue. The keeper of the queue has asked for no more repeated goes, so the loop was stopped. OUTSTANDING unless a run holds figures from the GTX 1660.
- **From here one go for each timed job**, not three, until a job can ask for a card (`cdba51`). Keep the guard on the card's name, and keep going through the oracle. After a NOT TIMED, write OUTSTANDING and go on to work that needs no card.

**How a run is judged from here.** Join stages with `&&`, never `&`: a single `&` gives the exit code of the last stage alone. `out/pf/go.sh` now makes three goes at most, keeps a log of each, ends with the job's own exit code, and calls a run failed if any stage printed FAIL. When it says OUTSTANDING, write it down as OUTSTANDING and do work that needs no card; do not start it again in a loop. Placement is the oracle's: do not name a machine. That a job cannot ask for a card has been reported to it.
