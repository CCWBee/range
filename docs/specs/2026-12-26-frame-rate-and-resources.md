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
