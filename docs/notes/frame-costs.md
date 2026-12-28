# Where the rebuilt game's time, memory, litter and bytes go

Baseline for the pass set out in `docs/specs/2026-12-26-frame-rate-and-resources.md`, taken at `a2ef09b` (later commits up to the measurements touch only documents and tools).
`phone-costs.md` holds the older phone tables, from before the clouds, land and aircraft were merged. Nothing that ships was changed for this.

## Read this first

- **Three clocks, never to be mixed.** "Graphics card" is the card's own timer round a whole frame. "With the wait" adds the script and a one-pixel read back, frames run one after another.
  "Paced at 60" is the same with a frame begun every sixtieth of a second, as a page has it. The desktop targets (11 ms, and 14 at the 95th) are the last kind; the phone's 3.55 is the first.
- All times are from one GTX 1660 over Direct3D 11 in headless Chrome: 1920 x 1080 for the desktop level, 1398 x 645 for the phone's. It is not a phone, and nothing here was timed on one.
- "Off" is a ceiling, not a saving on offer. Each figure is the mean of two rounds, each between two runs of the whole picture, and ± is half of what lay between them where that is .05 or more. A difference under the drift shown for its pose is nothing. Savings do not add up.
- "Stretch" times a piece of the frame in place. The sums run about 1.3 ms over the whole. **The aircraft's stretch, 1.1 to 1.3 ms, is not the aircraft:** taking it away gives back 0.02 to 0.34.
  It is drawn first and seems to carry what the card does when a frame's first target is opened. Do not work on the aircraft for speed.
- The view moves while it is timed, a quarter of a second either way along the flight path, so the running picture and the blur do their ordinary work.

## The desktop's drawing size: every drop is a trial

`2457e27` and `6e74668`. It replaces the 41 s of the table below ("Desktop size fell and stayed down"). `src/pace.js`, the note over `DeskSizes`; held by `tools/test_pace.mjs`.

- **What it does.** The size still goes down only after two seconds of late frames with long readings. The time between frames is then compared before and after, over about .8 s; the clock's readings take no part, since they hold waits.
  No gain: the least size is tried once, since refreshes round the times up and can hide what one step gave, and if that gains nothing either the old size is back about 2 s after the drop. It is then left until frames have come on time for 4 s, or have come at a rate a quarter different for 2 s, or 40 s have gone by. Each trial in vain doubles those.
- **A gain is looked at twice.** A spell that ends just as the size is tried looks like a gain. The old size is put back for about a second, and the smaller one is kept only if the frames slow down again. This is once in five minutes, so a card on the edge of a size is not sent up and down for it. Within those five minutes a spell that ends during a trial can still cost 20 s or more a step.
- **Climbing back** is as it was, 20 s a step and longer after a failure, with one early try straight to the old size after 5 s on time. A try that fails is left after about a second, where it took over four.
- **Changes are rationed by the minute**, since under a load that keeps changing the size went up and down in bursts. Past three in the last minute no new drop begins, past six no new climb; a trial under way is finished. A size climbed to and lost again within two minutes, from the second time on, makes the next climb wait four times as long, until a size has stood for ten minutes.
- These are working choices of the agent's, open to change.

Ten minutes on a card at or below the edge of keeping up, 320 runs a load, on the pretended clock (`c369175` had no trials; the middle column is `6e74668`):

| | No trials | Trials | Trials, rationed |
|---|---|---|---|
| Changes a run, steady load | 4.7 to 5 | 7 | 6.5 to 6.8 |
| Changes a run, load by turns or swelling | 4.7 to 6.5 | 9.7 to 11 | 8.2 to 9.9 |
| Most in any minute | 5 | 9 to 16 | 7 to 9 |
| Worst run | 21 | 33 | 27 |

So the bursts are about halved and the total is still above the code with no trials: a trial that is put back is two or three changes where a wrong drop was one. The price is small: a card behind for 12 to 60 s has full size back after 31 s at the middle where it was 29, and the time between frames is the same within a hundredth or two.
A tighter ration (four or five climbs a minute) or a longer wait after the first lost climb gave fewer changes still, but kept such a card soft for 38 to 59 s at the middle. The ration has not been reached in a page, only on the pretended clock.

On the pretended clock, the old code and this one:

| | Before | Now |
|---|---|---|
| Page busy for 2 to 14 s, at 60 to 144 Hz: full size back after the spell | 41 s at the middle; 1 in 10 not back when the flight ended | 9 in 10 within .9 s, the longest 8 |
| The same: time spent below full size | 46 s at the middle | 2.1 s at the middle, the most 7.8 |
| Page busy for two minutes: time below full size | 157 s of 180 | 4.1 s |
| Card behind for 4 to 8 s: full size back | 35 to 60 s | 6.4 s at the most |
| Card behind for 12 to 60 s: full size back, middle and longest | 59 and 80 s | 31 and 79 s |
| Card on the edge of a size, 15 minutes from 1.5: changes, at the most | 22 | 25, **more than before** (32 until changes were rationed) |

A card that is only just behind for a minute can wait longer than before for its last step: 76 s against 27 in one case tried.

**Seen in the page on the GTX 1660** (`1228-012738-7b55`, with changes rationed, two rounds; 24 minutes). In the plain page both flights kept full size through the take-off and the flying. In the seven busy seconds the size went down and was back 2.1 s later, inside the spell, and then stayed: 2.1 s below full size, 56.5 and 56.7 frames a second after it, as at a fixed 1.
**In a page of 3840 x 2160 the probe FAILED, both rounds, and this is open.** The card there is a little behind: 49 frames a second, 27% of them late. Both flights tried .81 and .75 a second each and went back to full size. Yet over those seconds the mean time between frames was 18 ms against 23 to 24 just before and just after. Less the longest tenth, which is what the trial compares, it was 17.4 and 17.6 against 19.5 and 21.3: the smaller size takes away the late frames, and the trial leaves most of those out as stops, so it sees too little gain in .8 s to believe. What is lost is some smoothness on a card a little behind, never sharpness. The ration was not reached in these flights, so it had no part in it. Not mended: counting late frames in the comparison is the thing to try.

An earlier job (`1227-215826-2dd5`, at `2457e27`) landed on an Iris Xe that other work was sharing, so its figures are no timings. What it did show:

- In the plain page the size went 1, .9, 1, .9, .81, .75 in one run and by way of .75 in the other, then stayed at .75 to the end, with 12.7 and 16.1 frames a second after the spell against 7.7 and 9.1 at a fixed 1. That is a card that is behind, settling and staying.
- **In a page of 3840 x 2160 the probe FAILED, both runs, and rightly.** At three frames a second the least size took a frame from about 360 to 267 ms and from 421 to 247, yet the size was put back: gaps were cut to 100 ms before they were compared. `6e74668` compares them whole. A test fails without it, and the gaps recorded in that job, drawn at random by size, end below full size in 183 flights of 200 against 2.

The node chain passes at `6e74668` (`1227-225659-3b8c`). To run it again: `node tools/probe_size.mjs --out DIR --rounds 2 --runs free,held,wide,wide-held --card "GTX 1660"`, about 25 minutes. It prints the seconds below full size and the late frames beside the fixed size, and keeps every frame in `report.json`.


## After the independent check, against `a2ef09b`

An independent check of the joined build found five faults. The code is `a029c4f`; `0110464` then takes out one trial that never came on. These figures stand over those of the join, further down, wherever both give one.
All timed on the GTX 1660 in one job, `1227-175824-cca3`, order reversed in the second round; the drawing size fixed at 1920 x 1080 and 1398 x 645 but where it says "left to move". Two figures are the two rounds.

**Missed first.** Desktop 11 ms paced: take-off, landing, hard turn, coast low, both views in cloud. Desktop 14 ms at the 95th: take-off, landing, hard turn and coast low. Phone level 3.55 ms: take-off. The 100 ms stop, memory, litter and bytes are still missed on both levels, and **bytes before ENTER are worse than at the join**.

| Middle frame, ms | Desktop, paced at 60: before | After | Target 11 | Phone level, card: before | After | Target 3.55 |
|---|---|---|---|---|---|---|
| Take-off | 14.6, 15.0 | 13.9, 14.1 | FAIL | 3.83, 3.79 | 3.65, 3.57 | FAIL |
| Landing | 12.7, 13.0 | 12.0, 12.2 | FAIL | 2.99, 2.97 | 2.81, 2.77 | PASS |
| Hard turn | 14.2, 14.1 | 13.2, 13.1 | FAIL | 3.64, 3.59 | 3.45, 3.40 | PASS |
| Coast low | 14.0, 14.1 | 13.1, 13.1 | FAIL | 3.69, 3.66 | 3.51, 3.47 | PASS |
| Over the town | 10.4, 10.4 | 9.6, 9.5 | PASS | 2.46, 2.48 | 2.59, 2.32 | PASS, no gain shown |
| Town from afar | 9.4, 9.4 | 9.1, 9.2 | PASS | 2.22, 2.19 | 2.20, 2.01 | PASS |
| Beside a bank | 13.8, 13.9 | 9.7, 9.7 | PASS | 2.40, 2.39 | 2.05, 2.09 | PASS |
| Turning in cloud | 21.3, 20.1 | 11.7, 11.6 | FAIL | 2.96, 2.91 | 2.23, 2.22 | PASS |
| In cloud | 19.9, 20.7 | 11.6, 11.6 | FAIL | 2.93, 2.90 | 2.30, 2.24 | PASS |
| Climb | 9.5, 9.6 | 9.1, 9.1 | PASS | 2.17, 2.24 | 2.60, 2.44 | PASS, .3 **dearer** in this job; cheaper or level in the join's |

95th on the desktop, after: take-off 19.6, 18.8; landing 16.2, 15.9; turn 14.6, 14.5; coast low 14.5, 14.5; in cloud 12.8, 12.7; the rest under 13. Before: 18.7, 20.3; 15.8, 17.4; 16.2, 16.8; 15.7, 15.6; 23.2, 24.6.
The picture differs from `a2ef09b` by at most .18 of 255 in the mean (desktop, climb) and .02 on the phone level, as at the join.

| The five | Now | |
|---|---|---|
| Desktop size fell and stayed down | **PASS.** Left to move, full size through the take-off and the flying in both runs. A busy spell put on by hand at 65 to 72 s took it to .81 as it should; .9 at 93 s and full at 113 s, both runs. `a2ef09b` came back sooner, about 9 s after the spell where this takes 41. On a card that really is slow the first step down comes late as well: on an Iris Xe at 21.8 s after ENTER, then one about every 8 s (`1227-205650-83fd`). **Changed since: the section above** | The size is not judged in the first 4 s, nor up to 12 while files arrive; it falls only after 2 s of late frames; a size that failed is tried again after 20 s, then ever longer waits; a restart forgets. `tools/probe_size.mjs` |
| No smoke for 6 to 13 s after ENTER | **PASS.** Here .1 s after ENTER on both levels at no limit, 20 and 8 Mbit/s (`1227-175824-84a9`, RTX 5070 Ti) | The two sheets load before ENTER. `qa_fight --break smoke` fails, as it must |
| Stops of about 600 ms, phone level, refresh limit off | **Not the game's, with the limit off.** They come on both builds, 18 and 16 in six flights each, and as often with the game's drawing stopped | See below |
| Land behind arrives late | **Better, not cured.** On the desktop level a look back straight after ENTER is whole after 6.0 s, 6.5 before this change and 1.8 at `a2ef09b`; phone level 2.6 s and .4 (`1227-175824-84a9`). For the first instants 4 coarse tiles stand there where 1 did | Tiles in sight go ahead of every other late file, and the coarse tiles behind the eye load before ENTER. The whole cure is to fetch all of them first, 3.1 MB more. No late file waits more than a second for ground (`2717e01`; the first form let each wait 8 s, and there are up to 21): on a line of 8 Mbit/s the last is here 10.1 s after ENTER on the desktop and 2.6 on the phone level (`1227-210749-1a77`, GTX 1660) |
| Cloud a little softer | **Kept as it is, a working choice (agent's), open to the owner.** .12 of 255 in the mean beside a bank and .04 inside one, 39 and 14 levels at the most in single pixels | It is worth 4 to 8 ms, the largest gain here. A full walk for a card with room was built and taken out, see below |

**The late frames of the take-off have not gone.** Refresh limit on, first 20 s: 113 to 119 frames of about 1,090 late on this build, 106 and 114 on `a2ef09b`. Holding the size does not cause or cure them. In steady flight, 48 to 64 of 2,560 against 86 and 89.

**Before ENTER:** desktop 26,524 and 26,224 KB against 29,575, 11% less (15% at the join, target 20). Phone level 15,719 and 15,725 against 17,876, 12% less (14%). The smoke sheets are .83 and .29 MB of it and the coarse land .13. ENTER lights at 22.4 and 21.4 s against 22.7 and 24.0; phone level 19.3 and 17.9 against 18.2 and 20.0: no gain shown.

**The stops of about 600 ms seen with the refresh limit off are not the game's.** With the refresh limit off, the phone level on the GTX 1660 was flown six times on each build by turns (`1227-175824-cca3`, `1227-184450-2c59`, `1227-201103-1045`): 18 stops of over half a second after ENTER on `a2ef09b`, 16 on this one.
In the last job each flight was followed by 40 s of the same page with the game's own drawing stopped and only the canvas cleared: **20 stops of 597 to 739 ms in those 160 s**, more often than in flight. The traces of both builds show no one cause in the page. They fall in the page's script, in the browser's layout, in its graphics process or in nothing recorded, and the browser's other threads often stand still with them.
The runner holds a job to a share of the machine with a hard limit on its processor time, which stops every process at once, and a page drawing 1,750 times a second runs into it. That is the likely cause; it was not proved by a run without the limit. So **a timing with the refresh limit off through the runner is no measure of stops.**
With the limit on, as it is played, single stops of 619 and 658 ms came in two of six flights of 190 s, one on each build; a shorter played run in turns had 884 and 777 ms on `a2ef09b` and 630 on this one. Whether those are the same thing is not known.

**Taken out: every ray of cloud where the card has room.** It was to come on when the work took under a third of the frame. It came on on no card, an RTX 5070 Ti included (`1227-191450-614b`): the clock's reading holds waits as well as work and says 5 to 12 ms there. Changing over and back did not show (no step in the frame to frame difference), so with a truer clock it could be tried again.

Played: `qa_sortie` PASS on the GTX 1660, all 66 checks on the desktop level and all 64 on the phone's, longest stop in the first take-off 174 and 209 ms (`1227-184450-2c59`, at `a029c4f`). It had failed one start in two or so before, so one pass does not say the long stop has gone.
On integrated Intel graphics the same sortie FAILS (`1227-175824-3c95`): the desktop level at 8 frames a second loses the aircraft in a pull out, and on the phone level one hit is held 4.84 s, not 4, where `d58e4b6` held 3.84 to 4.01 on the same kind of chip. Whether either is new is not known: `a2ef09b` was not flown there. `qa_fight`, `--clear` and `--lost` PASS on both levels (`84a9`). At `2717e01`: the node chain PASS (`1227-210749-5ac0`), and `qa_game` PASS on both levels on the GTX 1660 (`1227-210749-1a77`). `qa_sortie` PASS there too, 66 and 64 checks, on an RTX 5070 Ti (`1227-210749-3828`).
`tools/bench_streaming.mjs` fails on the last digit of one number, and did so before this work, at `9c05cbe`.
**OUTSTANDING:** the times and the size left to move are from `a029c4f` on the GTX 1660. `0110464` takes out only code that never came on there, and `2717e01` changes only when late files are asked for. A run at `0110464` did land there (`1227-201103-1045`) and held full size through the take-off roll, but the probe then flew into the ground through a slip of its own, since mended; five goes after that landed on other cards.

## The two streams joined, against `a2ef09b`

**Older than the section above, which stands where the two differ.**

Merge `2ce325d`. The figures are from one job on the GTX 1660, `1227-132936-5fa7`, whose tree was the merge before `001369b` (the first frame after a restored context) and `d58e4b6` (when the desktop's drawing size goes down).
The first cannot change a frame of ordinary flight. The second does not act in the pose timings, where the size is fixed at 1920 x 1080 and 1398 x 645. Order reversed in the second round; where two figures stand together they are the two rounds.
These are the join's own figures: the savings of the two streams, further down, are not to be added to them. The phone level on this card is not a phone.

| Target | Desktop: target | Before | After | | Phone level: target | Before | After | |
|---|---|---|---|---|---|---|---|---|
| Take-off, median, ms | 11 paced | 14.5, 14.9 | 13.9, 14.2 | FAIL | 3.55 card | 3.80, 3.76 | 3.99, 3.58 | FAIL, no gain shown |
| Landing | 11 | 12.7, 13.3 | 11.9, 12.1 | FAIL | 3.55 | 2.96, 2.98 | 3.13, 2.76 | PASS, no gain shown |
| Hard turn | 11 | 14.0, 14.2 | 13.1, 13.2 | FAIL | 3.55 | 3.62, 3.60 | 3.43, 3.41 | PASS |
| Coast low | 11 | 13.9, 14.1 | 13.1, 13.1 | FAIL | 3.55 | 3.67, 3.66 | 3.49, 3.47 | PASS |
| Over the town | 11 | 10.3, 10.3 | 9.6, 9.5 | PASS | 3.55 | 3.07, 2.45 | 2.26, 2.34 | PASS |
| Town from afar | 11 | 9.4, 9.4 | 9.2, 9.2 | PASS | 3.55 | 2.62, 2.23 | 2.46, 2.06 | PASS |
| Beside a bank | 11 | 13.8, 13.8 | 9.7, 9.7 | PASS | 3.55 | 2.39, 2.38 | 2.09, 2.06 | PASS |
| Turning in cloud | 11 | 20.2, 19.8 | 11.6, 11.6 | FAIL | 3.55 | 2.92, 2.92 | 2.50, 2.25 | PASS |
| In cloud | 11 | 19.7, 19.9 | 11.6, 11.5 | FAIL | 3.55 | 2.91, 2.90 | 2.20, 2.20 | PASS |
| Climb | 11 | 9.5, 9.6 | 9.2, 9.0 | PASS | 3.55 | 2.32, 2.13 | 1.91, 2.82 | PASS, no gain shown |
| Take-off, 95th, ms | 14 paced | 20.0, 20.1 | 19.9, 17.6 | FAIL | none set | | | |
| Longest stop after ENTER, four starts, ms | 100 | 196, 744, 776, 202 | 215, 758, 208, 196 | FAIL, no gain | 100 | 633, 319, 730, 332 | 45, 174, 46, 44 | FAIL, much better |
| On the card at their most, MB | about 800 | 1,199 | 935, 933 | FAIL, 22% less | 200 | 307 | 296 | FAIL |
| Litter, KB a frame | 40 | 357, 354 | 136, 139 | FAIL | 40 | 417, 417 | 122, 124 | FAIL |
| KB before ENTER | 20% less, 23,660 | 29,575 | 25,247, 25,269 | FAIL, 15% less | 14,300 | 17,876 | 15,332, 15,337 | FAIL, 14% less |
| Paused, draw calls a second and watts | next to none | 14,533 and 39.9 | 0 and 11.0, 10.1 | PASS | next to none | 5,436 and 14.5 | 72, 96 and 10.6 | PASS |
| Start screen, the same | next to none | 14,731 and 76.2 | 2,624, 3,911 and 27.8, 34.7, still settling when sampled | better; 0 in the load stream's longer look | next to none | 4,773 and 15.6 | 0, 42 and 10.2 | PASS |
| Tab hidden | no work | 0 | 0 | PASS | no work | 0 | 0 | PASS |
| ENTER lights, s | none set | 22.4, 22.6 | 21.9, 21.6 | hardly | none set | 18.7, 18.1 | 19.0, 17.3 | no gain shown |

The other medians and 95ths, in ms, two rounds each. Desktop, paced at 60; phone level, the card's timer:

| 95th | Desktop before | Desktop after | Phone level before | Phone level after |
|---|---|---|---|---|
| Take-off | 20.0, 20.1 | 19.9, 17.6 | 5.27, 4.91 | 5.20, 4.94 |
| Landing | 16.2, 16.8 | 16.7, 16.5 | 4.21, 4.16 | 5.70, 4.30 |
| Hard turn | 15.7, 16.3 | 14.6, 14.5 | 4.90, 4.91 | 4.67, 4.78 |
| Coast low | 15.5, 15.5 | 14.7, 14.5 | 5.08, 5.01 | 4.72, 4.67 |
| Over the town | 11.4, 11.1 | 10.0, 9.9 | 3.74, 3.44 | 3.38, 3.45 |
| Town from afar | 10.5, 10.4 | 10.4, 10.2 | 6.50, 3.60 | 3.76, 3.16 |
| Beside a bank | 14.7, 15.5 | 10.3, 10.1 | 3.17, 3.15 | 2.87, 2.95 |
| Turning in cloud | 24.2, 23.1 | 12.8, 12.6 | 3.71, 3.78 | 3.27, 3.09 |
| In cloud | 23.5, 24.6 | 12.6, 12.9 | 4.05, 3.78 | 2.94, 3.09 |
| Climb | 10.6, 10.8 | 9.8, 12.7 | 3.25, 3.19 | 3.10, 3.91 |

On the card's own timer the desktop gave .6 to .9 ms in every view outside cloud, 4.0 beside a bank, 7.5 and 7.7 inside one.

**The picture.** Mean difference from `a2ef09b`, of 255: at most .18 on the desktop (climb) and .02 on the phone level (beside a bank); the same version drawn twice differs by 0. In films, at most .40 and .63, both beside a bank.
What differs on the desktop is thin lines along pavement edges and sparse points on rock, up to 61 levels in single pixels, not seen without enlarging the difference sixteen times. Moving cloud edges were looked at unscaled, straight and turning: no stripes.
Every pose before, after and as a difference is in `out/frame/` of the worktree, with `sheet-desktop.jpg`, `sheet-phone.jpg` and `differences.json` (`out/` is not kept by git).

### The points the spec asks to have marked

| | Point | | Figure, commit, job |
|---|---|---|---|
| 1 | What ENTER waits for | PASS for the trace, no gain in time | The rehearsal, which follows the last shader. Desktop: last file 12.7 s, last long shader wait 19.7, lights 21.9. Phone level: last long shader wait 17.5, lights 19.0; the last files, scorched skins, end after the lights and are not waited for. Uploads now hold the page for 6.5 and 10.4 s in all on the desktop, 4.0 and 5.0 on the phone level, where shader logs held it for 13.2 and 12.2. `5fa7`. Bringing surface files in after ENTER was not tried |
| 2 | Memory at its most, phone level | FAIL | 296 MB against 200. What the many-sample scene, the sharp reflection and the jet's paint hold was not traced. `5fa7` |
| 3 | Fixed size first, then left to move | PASS on the desktop, since | Fixed size: the table above. Left to move, on the desktop: at `5fa7` the played page fell to .75 on a card that kept up (17.6 ms median, 23.6 at the 95th, at .75, so no speed result). `d58e4b6` puts that right, held by a test that replays those readings and fails on the old rule. **Since seen at full size on the GTX 1660, in the section above: PASS.** Phone level: 28.7 draws a second at its largest size, 1.5 (`5fa7`) |
| 4 | The kept cloud: what clears it, and that it is used | PASS | Cleared by a cut, a new size, a jump and a restored context: the first frame walks every ray and is the same as a picture that keeps nothing, by 0; then a quarter walk on each frame. A pause is not meant to clear it and does not: 66 draws, 66 quarter walks. In three views on both levels, and with the clearing after a cut suppressed the check fails, on both. Not staged on its own: a restart. `001369b`; phone level `1227-140125-e21e`, desktop `1227-150214-4573` on the GTX 1660, after the context was lost on integrated chips |
| 5 | The tilt check | PASS | Signed, both ways, after equal game time: .93 to the right and 1.18 to the left. The earlier failure was the laptop's own sensor speaking over the test; the check now shuts it out. `001369b`, `1227-140125-e21e` |
| 6 | Exit codes | PASS | One driver kept each stage's own code and failed on any FAIL line. Failures it caught are in this table |
| 7 | Leaving the runway | OUTSTANDING | The joined build left it in every played run, on the GTX 1660, an RTX 5070 Ti and an Intel UHD. "Off the paved surface, too fast" was seen in `final1` and `play1` to `play3`, on the Iris Xe only. It was not run again there and its cause is not known. `a2ef09b` was not flown beside it on that chip in this pass |
| 8 | The hit camera's hold | PASS | 3.91 to 4.01 s where 4 is asked, desktop level on the GTX 1660 (`d58e4b6`, `1227-150214-4573`); 3.84 to 4.01 on an Intel UHD at 10 frames a second. The 3.42 and 3.47 did not come back |
| 9 | Start to the first frame that can be flown | OUTSTANDING in part | Lights, empty store: the table above. Straight after, and when a control first moves the aircraft: not run |
| 10 | The gauge never goes back | OUTSTANDING in part | First load, both levels: rises from 3 to 100 and never falls (`5fa7`). After a refused file and on a second try: not run |
| 11 | Pairs at a fixed size, then left to move | PASS on the desktop, since; OUTSTANDING on the phone level | Fixed size: both tables above. Left to move, both builds by turns on the desktop: the section above |
| 12 | The picture after a restored context | PASS | Five poses a level, take-off, landing, coast low, beside a bank and in cloud: at most .11 of 255 on the desktop, 0 on the phone level. The jobs of point 4 |
| 13 | A real phone: heat, and the rate over a long flight | OUTSTANDING | The owner's to fly |
| | `v1`, `v4`, `stopG`, `stopH` | OUTSTANDING | Never ran on the right card. The table above now answers what `v4` was for, but for the desktop frame's parts |
| | `final1`, `play2` | FAIL | As the spec says: a crash on take-off, and seven FAIL lines, both under an exit code of 0 |

### The played checks

| | Result |
|---|---|
| Node chain | PASS at `d58e4b6`, 341 PASS lines, no FAIL (`1227-143156-daa1`) |
| `qa_game`, both levels | PASS at `d58e4b6`, the desktop twice and the phone level once, with two lost contexts each (`1227-143156-8e73`, stopped later for landing on the wrong card; Intel UHD, so no speed result). PASS on the GTX 1660 before that commit (`5fa7`) |
| `qa_fight`, both levels | PASS on the merge, Intel UHD, before `001369b` and `d58e4b6`; not run again (`1227-132409-f586`) |
| `qa_sortie`, desktop | PASS, all 66 checks, longest stop in the first take-off 223 ms, GTX 1660, `d58e4b6` (`1227-150214-4573`) |
| `qa_sortie`, phone level | **FAIL, 63 of 64**: a stop of 797 ms in the first take-off, over the 250 line, GTX 1660, `d58e4b6` (the same job). Also 1 of 64 on an Intel UHD, 297 ms (`1227-132409-f586`) |
| `qa_panel` | PASS, 85 screens (`1227-140125-e21e`) |

**The first take-off still stops now and then, on both levels.** Played on the phone level by `qa_sortie` on the GTX 1660, in one job in the order new, old, old, new, the longest stops were 225 and 784 ms on the joined build and 601 and 286 on `a2ef09b` (`1227-143156-daa1`), and 797 on the joined build in the job after: too few to tell them apart. The long ones come 1.1 to 2 s after ENTER.
`probe_takeoff` in the first job shows a clear gain on that level, so what differs between the two ways of starting is the next thing to look at. The desktop shows no gain in either.

### What the join itself found and put right

- `001369b`: the first frame of a context given back walked only a quarter of the cloud's rays. It walks them all now.
- `d58e4b6`: **the desktop's drawing size fell to three quarters on a card that was keeping up.** Played on the GTX 1660 at 57 frames a second it was at .75, since a reading of the work holds the wait behind the frame before: 14 to 33 ms where a frame takes under ten, at any size. The size now goes down only when many frames are late as well,
  and a minute with next to none late earns a try at the size above. Not yet seen at full size in play on that card: point 3.
- `qa_game --over` cannot play `a2ef09b` on the phone level: that version has not the gauge the tool looks for.

## What it says

1. **The desktop is over its 11 ms wherever it was timed near the ground or the cloud.** With the wait: coast low 14.1 (15.8 at the 95th), beside a bank 14.2 (17.0), fire and smoke close by 12.1 (16.0, with the eye moving faster than it would). Over the town 10.6 (11.5) and the far view 9.5 are under it.
   These frames ran one after another. Fire and smoke, also run paced, read 12.2 and 12.3.
2. **Pixels, not triangles or script, hold the frame.** Drawing at .85 of the size each way gives back 1.4 to 2.8 ms and at .7 2.7 to 5.4. Beside a bank it is the cloud: 6.7 of 11.1 ms.
3. **At coast low the ground and the rocks take 2.1 ms each.** Both are drawn over and over: rocks cover .45 of the picture and .13 is seen, the land .52 and .17.
4. **Laying the cloud over costs .56 to .59 ms in every desktop pose timed, cloud in view or not,** and .25 to .34 on the phone level in a fight. Much of it is spent where there is no cloud.
5. **Paused and on the start screen the page draws as much as in flight.** Hidden, it is already at rest.
6. **Memory is mostly pictures kept unpacked.** The desktop's ground tiles are 287 MB of 1,199 at ENTER; the phone level packs its own into a quarter.
7. **Litter is 358 KB a frame on the desktop and 387 on the phone level, against a target of 40.** Four places make three quarters of the desktop's: the rocks (mended since, in `7dda248`), the distance to pavement, the library under the finish, and the lamps.

## What the frame stream changed

One job on the GTX 1660 (`1227-075131-69fe`), each version on its own page, two rounds in reversed order, the drawing size fixed at 1920 x 1080 and 1398 x 645. "Before" is `29bbd17`, which holds the other model's `7dda248`, `fcfa24d` and `d98d29f`; what those three gave the frame was not timed apart.
"After" is the last version in that job. It also held the two trials taken out below, worth .07 ms at most, so it is a hair better than the branch. "With the wait" is frames one after another. Paced at 60, which is what the desktop's targets are in, was run after the join, above.
`29bbd17` reads within .1 ms of the figures for `a2ef09b` further down at the low coast, over the town and beside a bank. Those were other jobs, so this only suggests that the three commits took nothing off the card; their gains are in script and in how often a phone draws.
The cloud changed once more after that job, in `3528c1d`. Timed against the version before it in `1227-123203-7e2d`, it costs nothing: in cloud 9.00 against 9.03, turning in cloud 9.05 against 9.10 (16.82 with every ray walked), beside a bank 7.04 against 7.05.

| Desktop, middle / 95th, mean of two rounds | Card before | Card after | With the wait before | With the wait after |
|---|---|---|---|---|
| Take-off | 10.91 / 13.20 | 10.31 / 12.29 | 14.6 | 14.3 |
| Landing | 9.55 / 11.16 | 8.63 / 10.50 | 13.1 | 12.2 |
| Hard turn | 10.57 / 12.31 | 9.74 / 11.42 | 14.2 | 13.3 |
| Coast low | 10.47 / 12.33 | 9.70 / 11.59 | 14.2 | 13.3 |
| Over the town | 7.27 / 8.34 | 6.56 / 7.82 | 10.5 | 9.9 |
| Beside a bank | 11.04 / 12.08 | 7.07 / 8.14 | 13.9 | 9.9 |
| In cloud | 16.82 / 20.28 | 9.07 / 10.38 | 21.1 | 12.3 |

| Phone level, card, middle | Before | After |
|---|---|---|
| Take-off | 3.77 | 3.62 |
| Landing | 2.95 | 2.74 |
| Hard turn | 3.61 | 3.38 |
| Coast low | 3.67 | 3.43 |
| Over the town | 2.43 | 2.23 |
| Beside a bank | 2.38 | 1.97 |
| In cloud | 2.97 | 2.35 |

**Targets missed.** Desktop 11 ms: by the wait, take-off, landing, hard turn, coast low and in cloud are over; over the town and beside a bank are under. Phone 3.55 ms: take-off, by .07.

| | What | Commit | Gave |
|---|---|---|---|
| Kept | The cloud laid over only where there is any, from nine texels and not sixteen | `57f056b` | .46 to 1.2 ms in every desktop view |
| Kept | One cloud ray in four a frame, beside or inside a bank | `b9588df` | 3.3 and 6.6 ms. It left faint stripes in motion, which `3528c1d` takes out. A test names all that must clear it; how the first frames after a clearing look has not been compared |
| Kept | Half the looks for a short smear | `c2af3f0` | .1 to .2 ms outside cloud, desktop only |
| Kept | The desktop's drawing size follows the measured work | `7a90ff9` | Nothing on a machine that keeps up. **Hold the size (`?size=1`) before timing anything on the game page** |
| Taken out | Rocks near ones first, and cut to the picture's corners | not committed | .06 ms in the turn and at the low coast, no more than the noise, though 448,000 fewer triangles in the turn. More script at each sorting |
| Taken out | Ground tiles near ones first | not committed | Nothing steady: better by .1 in one round and worse in the next |
| Taken out | No grass from 48 m up | not committed | Nothing at 62 m in the climb: 5.75 and 5.75 against 5.74 and 5.76 (`1227-123203-7e2d`) |
| Not kept | Fewer new objects in `frame.js` each frame, perhaps 12 KB | not committed | Not measured |
| Done after the join, but for the size in play | Paced at 60 on the desktop, the phone level again, and the size held in play on the GTX 1660 | | Three goes, never on the right card. The size is right there if `qa_game.mjs --time` shows it at its largest and the middle of `works` under 18 |
| OUTSTANDING | What each part of the take-off, landing and turn costs now | | Three goes, never on the right card |
| OUTSTANDING | The first flight into cloud, against the 250 ms line of `qa_sortie.mjs` | `b9588df` | Not run. The new pass is drawn once in the rehearsal before ENTER |

Not tried: two samples, fewer waves, smoke close by, coarser rocks or ground far off.
**A mean difference under one level does not find a weave.** The first two quarter-ray versions were .60 from the original in motion, passed, and had regular stripes; the second was committed so. They show at natural size and contrast if two films are laid side by side **unscaled**: halving a picture hides them. Use `--films in-cloud,cloud-turn,cloud`. What cured it was never showing a new ray bare. A coarser scatter, noise in its place, one that moves, or a looser hold on what was kept did not.
`readPixels` in what ships: once a step in the rehearsal before ENTER (`picture.js`), and in play as the phone level packs a ground tile (`squeeze.js`), there into a buffer on the card, which does not make the script wait. The frame itself never calls it. Read from the code, not traced.

## Desktop: what each part gives back, ms on the graphics card

|  | Coast low | Over the town | Town, far | Beside a bank |
|---|---|---|---|---|
| Whole, graphics card, median / 95th | 10.45 / 12.10 | 7.32 / 8.40 | 6.39 / 7.51 | 11.10 / 12.46 |
| With the wait, median / 95th | 14.1 / 15.8 | 10.6 / 11.5 | 9.5 / 10.4 | 14.2 / 17 |
| Script, median / 95th | 2.6 / 4.5 | 2.4 / 3.4 | 2.2 / 3.2 | 2.2 / 5 |
| Drift of the whole between rounds | 0.042 | 0.034 | 0.021 | 0.131 |
| clouds off | 0.82 | 0.74 | 1.03 | 6.62 ±0.08 |
| clouds: half the rays | 0.02 | 0.12 | 0.22 | 2.43 ±0.06 |
| clouds: half the steps, twice as long | 0.07 ±0.04 | 0.10 | 0.19 | 3.30 |
| clouds: a quarter of the rays | 0.09 | 0.15 | 0.31 | 3.84 |
| clouds: walked and not laid | 0.59 | 0.61 | 0.56 | 0.80 ±0.10 |
| pavement: no fire on it | 0.04 | 0.04 | 0.01 | 0.10 ±0.10 |
| only aircraft, sky and air | 7.37 | 4.29 | 3.41 | 2.77 ±0.10 |
| depth laid first | 0.32 | 0.18 | -0.39 | -0.55 ±0.17 |
| history off | 0.60 | 0.54 | 0.56 | 0.40 ±0.12 |
| blur off | 0.78 | 0.65 | 0.36 | 0.21 |
| mirrors off | 0.01 ±0.05 | -0.08 | 0.01 | -0.17 |
| spray off | -0.02 | -0.06 | 0.01 | -0.19 |
| spray: half the steps | -0.03 | -0.05 | -0.01 | -0.15 ±0.07 |
| flames off | -0.04 | -0.04 ±0.04 | -0.01 | -0.07 ±0.12 |
| sea off | 1.06 | 1.30 ±0.08 | 0.95 | 1.37 ±0.15 |
| sea: no waves | 0.46 | 0.74 ±0.06 | 0.50 | 0.89 ±0.11 |
| sea: half the waves | 0.14 | 0.26 | 0.17 | 0.37 ±0.11 |
| land off | 2.04 | 1.30 | 0.87 | 0.56 |
| land: painted picture only | 2.07 ±0.05 | 1.23 | 0.91 | 0.51 |
| surface sets off | 0.03 | 0.07 | 0.01 | 0.19 |
| pavement off | 0.04 | 0.04 | 0.01 | 0.14 ±0.13 |
| rocks off | 2.04 | 0.02 ±0.06 | 0.04 | 0.05 ±0.15 |
| shade off | 0.45 | 0.28 ±0.06 | 0.01 | -0.04 ±0.16 |
| shade: under the aircraft only off | 0.06 | -0.01 | -0.01 | -0.12 ±0.16 |
| glow off | 0.24 | 0.19 | 0.26 | 0.03 ±0.06 |
| two samples | 0.83 | 0.49 | 0.41 | -0.08 |
| one sample | 2.11 | 1.42 | 1.21 | 0.52 |
| plants off | 0.04 | -0.01 | 0.11 | -0.15 ±0.12 |
| plants: half | -0.03 | -0.01 ±0.05 | 0.04 | -0.08 ±0.15 |
| town off | 0.29 | 0.47 ±0.07 | 0.61 | 0.48 ±0.17 |
| lamps off | -0.03 | 0.07 ±0.04 | 0.02 | 0.19 ±0.15 |
| lamps: half | -0.01 | 0.07 | 0.01 | 0.19 ±0.16 |
| cars off | 0.00 | 0.07 | 0.01 | 0.21 |
| cars: half | 0.01 | 0.08 | 0.01 | 0.25 |
| airfield buildings off | 0.04 | 0.07 | 0.00 | 0.17 ±0.07 |
| aircraft off | 0.01 | 0.10 ±0.04 | 0.08 | 0.26 ±0.09 |
| sky off | 0.18 | 0.15 ±0.06 | 0.15 | 0.15 ±0.18 |
| landmarks off | 0.06 | 0.00 ±0.06 | 0.04 | -0.07 ±0.14 |
| grass off | 0.04 | -0.04 | 0.00 | -0.17 ±0.12 |
| field walls off | 0.08 | -0.07 | 0.04 | -0.15 ±0.09 |
| harbour off | 0.00 | -0.07 | 0.00 | -0.21 |
| smoke off | -0.02 | -0.08 | 0.01 | -0.14 ±0.06 |
| the fight off | -0.03 | -0.04 | 0.01 | -0.17 ±0.11 |
| size .85 | 2.15 | 1.67 | 1.42 | 2.73 ±0.11 |
| size .7 | 4.00 | 3.17 | 2.70 | 5.20 ±0.16 |
| size .33 | 7.39 ±0.06 | 5.85 | 4.83 | 9.27 ±0.08 |
| everything off but the passes | 8.83 | 5.71 | 4.97 | 9.75 ±0.05 |
| everything off | 9.29 | 6.17 | 5.22 | 10.03 |

| Stretch | Coast low | Over the town | Town, far | Beside a bank |
|---|---|---|---|---|
| cloud walk | 0.31 | 0.15 | 0.47 | 5.63 |
| land | 2.53 | 1.67 | 1.58 | 0.47 |
| rocks | 2.52 | 0.00 | 0.02 | 0.00 |
| sea | 1.09 | 1.26 | 0.94 | 1.25 |
| aircraft | 1.15 | 1.25 | 1.20 | 1.15 |
| town | 0.36 | 0.71 | 0.60 | 0.44 |
| pass: smear0 | 0.63 | 0.59 | 0.22 | 0.25 |
| cloud lay | 0.56 | 0.56 | 0.56 | 0.59 |
| pass: settle | 0.47 | 0.48 | 0.47 | 0.47 |
| pass: shade | 0.40 | 0.30 | 0.00 | 0.00 |
| joining the samples | 0.39 | 0.37 | 0.38 | 0.31 |
| pass: finishp | 0.13 | 0.14 | 0.14 | 0.14 |
| pass: joins | 0.13 | 0.14 | 0.12 | 0.12 |
| pass: first | 0.13 | 0.13 | 0.13 | 0.13 |
| pass: speed | 0.12 | 0.12 | 0.12 | 0.12 |
| pass: copy | 0.11 | 0.12 | 0.11 | 0.12 |
| rest | 0.11 | 0.11 | 0.11 | 0.11 |
| pass: distance | 0.07 | 0.07 | 0.07 | 0.07 |
| plants | 0.04 | 0.04 | 0.07 | 0.00 |
| sky | 0.06 | 0.06 | 0.06 | 0.06 |
| pass: grow | 0.05 | 0.06 | 0.06 | 0.06 |
| smoke | 0.00 | 0.00 | 0.00 | 0.06 |
| field walls | 0.05 | 0.00 | 0.04 | 0.03 |
| harbour | 0.00 | 0.04 | 0.01 | 0.01 |
| pass: halve | 0.03 | 0.03 | 0.03 | 0.03 |

## Phone: what each part gives back, ms on the graphics card

*Not measured: see the end.*

## In a fight

Timed on the game's own page. Many rows that should read nothing there read 0.2 to 0.4, so only the larger ones mean anything.
**The eye was carried along at the aircraft's speed, 200 and 240 m/s, which a held view of a hit is not.** Blur, smear and the ground are therefore dearer here than in play, and the smear's 1.05 ms is likely that. The tool now holds the eye still; these figures are from before.

|  | Desktop, fire and smoke close by | Desktop, a kill | Phone, fire and smoke | Phone, a kill |
|---|---|---|---|---|
| Whole, graphics card, median / 95th | 8.89 / 12.12 | 4.68 / 5.22 | 2.70 / 3.50 | 1.70 / 2.10 |
| Paced at 60, with the wait, two runs | 12.2 / 15.7 and 12.3 / 19.1 | 9.2 / 10.4 and 9.2 / 10.3 | 7.4 / 10.6 and 7.2 / 10.4 | 7.4 / 8.6 and 7.2 / 11 |
| Drift of the whole between rounds | 0.534 | 0.168 | 0.223 | 0.086 |
| smoke off | 0.95 ±0.18 | 0.21 ±0.07 | 0.35 | 0.16 |
| the fight off | 0.42 ±0.16 | -0.12 ±0.21 | 0.08 | -0.03 |
| land off | 1.61 | 0.36 ±0.08 | 0.59 ±0.05 | -0.08 |
| surface sets off | 1.17 ±0.09 | 0.30 ±0.11 | 0.47 | 0.08 |
| clouds off | 0.97 ±0.10 | 1.27 ±0.22 | 0.45 | 0.33 |
| blur off | 1.43 ±0.18 | 0.07 ±0.10 |  |  |
| history off | 0.64 ±0.28 | 0.40 ±0.18 |  |  |
| shade off | 0.90 ±0.24 | -0.08 ±0.27 | 0.29 | 0.14 |
| size .85 | 2.48 ±0.07 | 1.05 ±0.22 | 0.66 ±0.05 | 0.26 |
| stretch: smoke | 0.86 | 0.24 | 0.04 | 0.15 |
| stretch: the fight | 0.31 | 0.93 | 0.03 | 0.93 |
| stretch: land | 3.30 | 0.04 | 1.58 | 0.04 |
| stretch: cloud lay | 0.56 | 0.56 | 0.25 | 0.34 |
| stretch: pass: smear0 | 1.05 | 0.23 |  |  |

## Triangles, calls and passes

Desktop:

|  | Take-off | Landing | Hard turn | Coast low | Over the town | Town, far | Beside a bank | In cloud |
|---|---|---|---|---|---|---|---|---|
| Passes | 30 | 30 | 30 | 30 | 30 | 25 | 25 | 25 |
| Draw calls | 243 | 266 | 275 | 282 | 222 | 226 | 200 | 202 |
| Triangles | 2,051,179 | 2,254,791 | 3,631,391 | 3,534,073 | 920,031 | 996,975 | 779,994 | 781,742 |
| rocks, triangles | 0 | 0 | 2,471,689 | 2,321,512 | 0 | 53,302 | 0 | 0 |
| grass, triangles | 1,008,000 | 1,008,000 | 0 | 0 | 0 | 0 | 0 | 0 |
| land, triangles | 375,552 | 528,128 | 402,688 | 446,208 | 420,352 | 194,560 | 48,384 | 48,384 |
| town, triangles | 300,914 | 300,910 | 257,848 | 267,679 | 215,077 | 311,679 | 334,037 | 334,037 |
| field walls, triangles | 20,100 | 43,986 | 130,542 | 130,542 | 0 | 68,400 | 133,824 | 133,824 |
| plants, triangles | 84,086 | 110,648 | 112,118 | 109,762 | 30,050 | 107,754 | 4 | 4 |
| aircraft, triangles | 61,956 | 61,956 | 61,956 | 61,956 | 61,956 | 61,956 | 61,956 | 61,956 |
| lamps, triangles | 38,466 | 38,466 | 38,466 | 38,466 | 38,466 | 38,466 | 38,466 | 38,466 |
| landmarks, triangles | 9,254 | 10,714 | 4,482 | 6,458 | 9,059 | 14,544 | 8,389 | 9,957 |
| cars, triangles | 14,000 | 12,740 | 12,000 | 12,000 | 13,040 | 12,020 | 12,000 | 12,000 |
| airfield buildings, triangles | 5,736 | 7,512 | 11,848 | 11,848 | 0 | 3,300 | 11,848 | 11,848 |
| sea, triangles | 3,672 | 3,672 | 3,672 | 3,672 | 3,672 | 3,672 | 3,672 | 3,672 |
| harbour, triangles | 3,349 | 3,349 | 0 | 0 | 3,349 | 3,349 | 3,349 | 3,349 |

Phone:

|  | Take-off | Landing | Hard turn | Coast low | Over the town | Town, far | Beside a bank | In cloud |
|---|---|---|---|---|---|---|---|---|
| Passes | 21 | 21 | 21 | 21 | 21 | 16 | 16 | 16 |
| Draw calls | 176 | 175 | 180 | 186 | 144 | 157 | 127 | 129 |
| Triangles | 398,558 | 411,636 | 1,546,896 | 1,496,061 | 294,403 | 368,400 | 335,736 | 337,484 |
| rocks, triangles | 0 | 0 | 1,160,788 | 1,094,340 | 0 | 8,658 | 0 | 0 |
| town, triangles | 215,974 | 215,970 | 237,442 | 237,378 | 160,121 | 226,338 | 237,857 | 237,857 |
| land, triangles | 65,152 | 57,344 | 43,648 | 56,448 | 44,288 | 15,360 | 6,400 | 6,400 |
| plants, triangles | 27,588 | 45,690 | 13,614 | 13,254 | 6,050 | 24,076 | 0 | 0 |
| lamps, triangles | 38,466 | 38,466 | 38,466 | 38,466 | 38,466 | 38,466 | 38,466 | 38,466 |
| aircraft, triangles | 18,610 | 18,610 | 18,610 | 18,610 | 18,610 | 18,610 | 18,610 | 18,610 |
| landmarks, triangles | 11,817 | 13,277 | 11,646 | 11,646 | 12,217 | 15,630 | 8,389 | 9,957 |
| airfield buildings, triangles | 5,736 | 7,848 | 11,848 | 11,848 | 0 | 7,208 | 11,848 | 11,848 |
| cars, triangles | 7,020 | 6,360 | 6,000 | 6,000 | 6,580 | 6,000 | 6,000 | 6,000 |
| sea, triangles | 3,672 | 3,672 | 3,672 | 3,672 | 3,672 | 3,672 | 3,672 | 3,672 |
| harbour, triangles | 3,349 | 3,349 | 0 | 3,349 | 3,349 | 3,349 | 3,349 | 3,349 |

## Overdraw

How many times each part covers the picture, before the slash as drawn and after it as seen. Smoke and cloud laid over are not hidden by one another, so for them both are the same.
The card skips most of what is hidden only when what hides it is drawn first. The gap is work that better order, or leaving out, might save.

Desktop:

| Drawn / seen | Take-off | Landing | Hard turn | Coast low | Over the town | Town, far | Beside a bank | In cloud |
|---|---|---|---|---|---|---|---|---|
| smoke | 0.05 / 0.05 |  | 0.03 / 0.03 |  |  |  | 0.02 / 0.02 | 1.04 / 1.04 |
| spray | 1.00 / 1.00 |  |  |  |  |  |  |  |
| pavement | 0.86 / 0.46 | 0.65 / 0.39 |  |  |  | 0.00 / 0.00 |  |  |
| land | 0.56 / 0.09 | 0.71 / 0.25 | 0.48 / 0.18 | 0.52 / 0.17 | 0.36 / 0.09 | 0.46 / 0.20 | 0.11 / 0.03 | 0.13 / 0.03 |
| sea |  | 0.00 / 0.00 | 0.28 / 0.28 | 0.25 / 0.25 | 0.38 / 0.38 | 0.33 / 0.33 | 0.52 / 0.52 | 0.55 / 0.55 |
| rocks |  |  | 0.35 / 0.12 | 0.45 / 0.13 |  |  |  |  |
| sky | 0.39 / 0.39 | 0.28 / 0.28 | 0.35 / 0.35 | 0.41 / 0.41 | 0.36 / 0.36 | 0.37 / 0.37 | 0.40 / 0.40 | 0.37 / 0.37 |
| town | 0.07 / 0.01 | 0.05 / 0.02 | 0.03 / 0.01 | 0.02 / 0.00 | 0.24 / 0.09 | 0.07 / 0.04 | 0.01 / 0.00 | 0.01 / 0.00 |
| plants | 0.00 / 0.00 | 0.01 / 0.01 | 0.03 / 0.02 | 0.02 / 0.01 | 0.05 / 0.04 | 0.07 / 0.04 |  |  |
| aircraft | 0.04 / 0.03 | 0.06 / 0.04 | 0.05 / 0.04 | 0.02 / 0.02 | 0.06 / 0.04 | 0.03 / 0.02 | 0.06 / 0.04 | 0.06 / 0.04 |
| harbour |  |  |  |  | 0.02 / 0.01 | 0.00 / 0.00 |  |  |

Phone:

| Drawn / seen | Take-off | Landing | Hard turn | Coast low | Over the town | Town, far | Beside a bank | In cloud |
|---|---|---|---|---|---|---|---|---|
| smoke | 0.04 / 0.04 |  | 0.03 / 0.03 |  |  |  | 0.02 / 0.02 | 1.03 / 1.03 |
| spray | 1.00 / 1.00 |  |  |  |  |  |  |  |
| pavement | 0.82 / 0.44 | 0.57 / 0.35 |  |  |  | 0.00 / 0.00 |  |  |
| land | 0.58 / 0.12 | 0.70 / 0.31 | 0.47 / 0.19 | 0.45 / 0.17 | 0.41 / 0.13 | 0.44 / 0.23 | 0.12 / 0.02 | 0.13 / 0.03 |
| sea |  | 0.00 / 0.00 | 0.29 / 0.29 | 0.25 / 0.25 | 0.38 / 0.38 | 0.34 / 0.34 | 0.54 / 0.54 | 0.57 / 0.57 |
| rocks |  |  | 0.33 / 0.12 | 0.44 / 0.14 |  |  |  |  |
| sky | 0.39 / 0.39 | 0.28 / 0.28 | 0.35 / 0.35 | 0.41 / 0.41 | 0.36 / 0.36 | 0.37 / 0.37 | 0.40 / 0.40 | 0.37 / 0.37 |
| town | 0.07 / 0.02 | 0.06 / 0.03 | 0.03 / 0.01 | 0.02 / 0.01 | 0.21 / 0.08 | 0.07 / 0.03 | 0.01 / 0.00 | 0.01 / 0.00 |
| aircraft | 0.03 / 0.03 | 0.05 / 0.04 | 0.04 / 0.03 | 0.02 / 0.01 | 0.05 / 0.03 | 0.02 / 0.02 | 0.05 / 0.04 | 0.05 / 0.04 |
| harbour |  |  |  |  | 0.02 / 0.01 |  |  |  |
| plants | 0.00 / 0.00 | 0.01 / 0.01 | 0.01 / 0.01 | 0.01 / 0.01 | 0.02 / 0.02 | 0.02 / 0.01 |  |  |

## Memory

On the game's page, at ENTER, by the page's own sums. Desktop: 1,063 MB of pictures and targets, 95 of samples and 41 of shapes, 1,199 in all. Phone: 242, 41 and 23, 307 in all.
The spec's 966 and 250 were taken on the page of fixed poses at first load, without the enemies, so **compare like with like**. The desktop holds 215 ground tiles
at ENTER (287 MB), and the page of fixed poses held 342 (456 MB) after a tour of all eight: `keep: 190` counts tiles in use, and the ones let go wait in `spare` with their pictures still on the card.

Desktop, 2 MB and over:

| What | How many | MB |
|---|---|---|
| ground tiles: RGBA8 512x512 mips | 215 | 286.67 |
| daySky: R11F_G11F_B10F 8192x2048 mips | 1 | 85.33 |
| jet_paint.webp: RGBA8 4096x4096 mips | 1 | 85.33 |
| shore_near.webp: RGBA8 4096x4096 | 1 | 64 |
| paint: RGBA8 2048x2048 mips | 3 | 64 |
| frame scene, its samples: RGBA16F 1920x1080 4 samples | 1 | 63.28 |
| lanes.webp: RGBA8 4096x3840 | 1 | 60 |
| typhoon_normal.webp: RG8 4096x4096 mips | 1 | 42.67 |
| bent: RG8 2048x2048 mips | 3 | 32 |
| frame held: RGBA16F 1920x1080 | 2 | 31.64 |
| frame scene, its samples: DEPTH24 1920x1080 4 samples | 1 | 31.64 |
| typhoon_orm_wet.webp: RGBA8 2048x2048 mips | 1 | 21.33 |
| shore_far.webp: RGBA8 2048x2048 | 1 | 16 |
| worn: RGBA8 1024x1024 mips | 3 | 16 |
| paint2: RGBA8 1024x1024 mips | 3 | 16 |
| frame scene: RGBA16F 1920x1080 | 1 | 15.82 |
| frame motion: RGBA16F 1920x1080 | 1 | 15.82 |
| frame lit: RGBA16F 1920x1080 | 1 | 15.82 |
| frame smeared: RGBA16F 1920x1080 | 1 | 15.82 |
| nearColour: RGBA8 256x256x40 mips layers | 1 | 13.33 |
| nearData: RGBA8 256x256x40 mips layers | 1 | 13.33 |
| a: RGBA8 1536x1152 mips | 1 | 9 |
| b: RGBA8 1536x1152 mips | 1 | 9 |
| midColour: RGBA8 128x128x96 mips layers | 1 | 8 |
| midData: RGBA8 128x128x96 mips layers | 1 | 8 |
| grid: RGBA8 256x32x256 volume | 1 | 8 |
| frame depth: DEPTH24 1920x1080 | 1 | 7.91 |
| frame distance: R32F 1920x1080 | 1 | 7.91 |
| frame surface: RGBA8 1920x1080 | 1 | 7.91 |
| plants.webp: RGBA8 1536x960 mips | 1 | 7.5 |
| cloud picture: RGBA16F 922x519 | 2 | 7.3 |
| far.colour.webp: RGBA8 626x1938 mips | 1 | 6.17 |
| far.data.webp: RGBA8 626x1938 mips | 1 | 6.17 |
| typhoon_glow.webp: RGBA8 1024x1024 mips | 1 | 5.33 |
| volume: RG8 128x128x128 mips volume | 1 | 4.57 |
| verge.png: RGBA8 1024x1024 | 1 | 4 |
| glow: RGBA8 512x512 mips | 3 | 4 |
| glow2: RGBA8 512x512 mips | 3 | 4 |
| worn2: RGBA8 512x512 mips | 3 | 4 |
| paint: RGBA8 512x512 mips | 3 | 4 |
| shade one: RGBA16F 960x540 | 1 | 3.96 |
| shade two: RGBA16F 960x540 | 1 | 3.96 |
| frame halves: RGBA16F 960x540 | 1 | 3.96 |
| frame traced: RGBA16F 960x540 | 1 | 3.96 |
| luxMap: R16F 2048x896 | 1 | 3.5 |

Phone, 2 MB and over:

| What | How many | MB |
|---|---|---|
| ground tiles: DXT5 512x512 mips | 92 | 30.67 |
| frame scene, its samples: RGBA16F 1398x645 4 samples | 1 | 27.52 |
| jet_paint_half.webp: RGBA8 2048x2048 mips | 1 | 21.33 |
| daySky: R11F_G11F_B10F 4096x1024 mips | 1 | 21.33 |
| shore_far.webp: RGBA8 2048x2048 | 1 | 16 |
| shoreNear: RGBA8 2048x2048 | 1 | 16 |
| paint: RGBA8 1024x1024 mips | 3 | 16 |
| frame scene, its samples: DEPTH24 1398x645 4 samples | 1 | 13.76 |
| typhoon_normal_half.webp: RG8 2048x2048 mips | 1 | 10.67 |
| bent: RG8 1024x1024 mips | 3 | 8 |
| grid: RGBA8 256x32x256 volume | 1 | 8 |
| plants.webp: RGBA8 1536x960 mips | 1 | 7.5 |
| frame scene: RGBA16F 1398x645 | 1 | 6.88 |
| frame lit: RGBA16F 1398x645 | 1 | 6.88 |
| typhoon_orm_wet_half.webp: RGBA8 1024x1024 mips | 1 | 5.33 |
| typhoon_glow.webp: RGBA8 1024x1024 mips | 1 | 5.33 |
| volume: RG8 128x128x128 mips volume | 1 | 4.57 |
| verge.png: RGBA8 1024x1024 | 1 | 4 |
| midColour: RGBA8 128x128x48 mips layers | 1 | 4 |
| midData: RGBA8 128x128x48 mips layers | 1 | 4 |
| worn: RGBA8 512x512 mips | 3 | 4 |
| paint2: RGBA8 512x512 mips | 3 | 4 |
| paint: RGBA8 512x512 mips | 3 | 4 |
| frame depth: DEPTH24 1398x645 | 1 | 3.44 |
| frame distance: R32F 1398x645 | 1 | 3.44 |
| a: RGBA8 768x576 mips | 1 | 2.25 |
| b: RGBA8 768x576 mips | 1 | 2.25 |
| cloud picture: RGBA16F 560x258 | 2 | 2.2 |

Pictures also stay in the page's own memory after they are sent, by their size once opened: 471 MB on the desktop and 138 on the phone. Whether the browser keeps them opened was not checked.

## Litter

By the browser's own sampling with what was collected counted in, over 600 frames of a climb from the runway, driven at an even sixty. The growth of the heap read frame by frame gave 362 to 510 KB on the desktop and 425 to 677 on the phone,
by a cruder clock. Both are well over the 180 in the spec, which was measured another way. Use the sampled figure to compare.

| Function, with what it calls in the library and the browser | Desktop | Phone |
|---|---|---|
| All | 358.1 | 386.8 |
| update picture/models.js:171 | 87.2 | 91.08 |
| render frame/frame.js:79 | 86.83 | 67.58 |
| pavementDistance physics.js:70 | 65.7 | 125.65 |
| update picture/lights.js:115 | 21.85 | 7.65 |
| pass frame/frame.js:180 | 12.2 | 8.77 |
| visit picture/land.js:202 | 8.85 | 5.56 |
| onPavement physics.js:59 | 7.99 | 8.36 |
| step physics.js:262 | 4.8 | 7.97 |
| update picture/models.js:120 | 4.13 | 4.1 |
| update picture/land.js:290 | 2.65 | 2.17 |
| drop shade/shade.js:113 | 2.34 | 2.37 |
| update picture/jet.js:149 | 2.33 | 3.83 |
| (unnamed) game/fight.js:160 | 2.18 | 2.08 |
| V3 physics.js:14 | 2.03 | 2.09 |
| update picture/landmarks.js:94 | 2.02 | 2.16 |
| render shade/shade.js:80 | 2 | 2.09 |

The library's own `setValueV3fArray`, which sends lists of three-part values, accounts for 35 KB of `render` on the desktop and 30 on the phone.

## Script

Script in the picture's frame is 2.2 to 2.6 ms at the median on the desktop. In a climb the whole of `tick` took 3.1 to 4.0 ms at the median and 4.4 to 5.8 at the 95th there, and 2.4 to 3.7 and 5.8 to 6.1 on the phone level.
The largest single items on the desktop, ms a frame: the library's `updateMatrixWorld` and the products under it 0.52, the rocks chosen afresh 0.31, places and directions told to the sound 0.47 (`setTargetAtTime`, `setOrientation`, `setPosition`), uploads 0.12.
The profile also shows 5.57 ms a frame of `readPixels` on the desktop and 4.03 on the phone level. That is this tool waiting for the card after each frame, and is no part of the script: read in the code, the page's own reads are one before ENTER and, on the phone level, the copy of each packed tile from one buffer on the card to another, which does not wait.

## Bytes before ENTER

| What | Desktop, files and KB | Phone, files and KB |
|---|---|---|
| All | 29575 | 17876 |
| ground tiles | 215, 8355 | 92, 4179 |
| enemies | 30, 3553 | 30, 1162 |
| surface sets | 21, 2831 | 21, 2831 |
| rebuild/picture/data/plants.bin | 1, 1842 | 1, 1842 |
| pavement pages | 36, 1606 | 14, 596 |
| rebuild/picture/data/shore_near.webp | 1, 997 | 1, 997 |
| rebuild/shared/town/light4.bin.gz | 1, 883 |  |
| rebuild/picture/data/volume.webp | 1, 808 | 1, 808 |
| landmarks | 4, 775 | 4, 337 |
| rebuild/picture/data/jet_near.bin | 1, 712 |  |
| scripts | 61, 643 | 61, 643 |
| rebuild/picture/data/town.bin.gz | 1, 590 | 1, 590 |
| assets/typhoon/typhoon_orm_wet.webp | 1, 589 |  |
| rebuild/shared/finish/light/sky.webp | 1, 581 |  |
| rebuild/picture/data/lanes.webp | 1, 543 |  |
| rebuild/shared/ground/smoke/a.webp | 1, 492 |  |
| rebuild/picture/data/roads.bin.gz | 1, 448 | 1, 448 |
| rebuild/picture/data/jet_paint.webp | 1, 384 |  |
| rebuild/picture/data/shore_far.webp | 1, 375 | 1, 375 |
| rebuild/shared/ground/smoke/b.webp | 1, 335 |  |
| rebuild/picture/data/plants.webp | 1, 278 | 1, 278 |
| rebuild/picture/data/rocks.bin | 1, 263 | 1, 263 |
| rebuild/picture/data/jet.bin | 1, 263 | 1, 263 |
| rebuild/shared/finish/light/light.bin.gz | 1, 231 | 1, 231 |
| assets/typhoon/typhoon_normal.webp | 1, 225 |  |
| rebuild/picture/data/made.bin | 1, 213 | 1, 213 |

## Before ENTER

On the desktop 48 waits for a shader to be built took 10.7 s of about 25, on a machine with nothing kept from an earlier visit; the ground's took 3.6 s, a house front's 1.6, the pavement's 1.1. The phone level waited 44 times for 8.9 s of about 20. Sending pictures took 1.5 s and 0.4 s.
Two single stops stand out in both: one of 5.7 and 5.4 s early on, and one of 4.9 and 4.7 s while everything is drawn once.

## The first take-off

Four fresh starts of each level. The desktop's longest stops in the four: 201, 212, none with a single task of 168, and 164 ms. The phone level's: none over the probe's floor in any of the four.
Four of the desktop's five stops came under 10 km/h and one at 39. In three of the five the time was in the page's script (150 to 186 ms) and in two outside it. No program was built and no pass added in any of them. The cause was not found.

## Standing still

Over eight seconds each. Hidden, the page asks for no frames and does next to nothing on either level. Paused and on the start screen it draws the whole picture at every refresh, and a paused desktop makes as many draw calls as one in flight.
The card's percentage depends on how fast the card has chosen to run, so read the draw calls and the watts.

| desktop | Frames asked for | Draw calls | Page, ms | Graphics process, ms | Card, % | Card, W |
|---|---|---|---|---|---|---|
| start screen | 57 | 14699 | 494 | 781 | 58 | 76.6 |
| start screen, tab hidden | 0 | 0 | 7 | 0 | 0 | 9.9 |
| flying | 56.2 | 15028 | 760 | 999 | 37.5 | 59.3 |
| flying, tab hidden | 0 | 0 | 1 | 1 | 0 | 10 |
| paused | 56.8 | 14415 | 445 | 657 | 37.5 | 40.4 |
| paused, tab hidden | 0 | 0 | 1 | 1 | 0 | 9.9 |

| phone | Frames asked for | Draw calls | Page, ms | Graphics process, ms | Card, % | Card, W |
|---|---|---|---|---|---|---|
| start screen | 57.5 | 4810 | 166 | 275 | 33.1 | 15.3 |
| start screen, tab hidden | 0 | 0 | 11 | 0 | 0 | 10 |
| flying | 57.2 | 5541 | 252 | 342 | 24.9 | 15.9 |
| flying, tab hidden | 0 | 0 | 10 | 1 | 0 | 9.9 |
| paused | 56.7 | 5407 | 201 | 355 | 32.5 | 14.4 |
| paused, tab hidden | 0 | 0 | 1 | 1 | 0 | 9.9 |

## After the load stream

"Before" is `f9dc6c4`, which already has the four earlier speed commits (`7dda248`, `fcfa24d`, `d98d29f`, `3f285dc`) in it; "after" is the head of `perf/load`. Where two figures stand together they are the two rounds, in one job, new, old, old, new.

| Desktop, GTX 1660 | Before | After | Target |
|---|---|---|---|
| Pictures, targets and shapes on the card at their most, MB | 1,195 / 1,195 | 969 / 971 | about 800: missed |
| KB before ENTER | 28,883 | 24,827 / 24,909 | 20% off 29,575: missed, 16% |
| Waiting for shaders while loading, s | 12.7 / 13.9 | 1.8 / 1.7, and 1.1 / 1.0 for the block packer | |
| Longest single stop while loading, s | 5.05 / 5.08 | 2.96 / 2.35 | |
| ENTER lights, s | 24.2 / 23.6 | 24.1 / 21.0 | |
| Start screen, draw calls a second and watts | 14,771 / 14,635 and 78.5 / 77.6 | 0 and 14.3 / 14.1 | next to none: met |
| Paused, draw calls a second and watts | 14,542 / 14,623 and 40.2 / 40.1 | 0 and 10.1 / 10.0 | next to none: met |
| Flying, watts | about 57 | about 57 | |

Litter was taken on an integrated Iris Xe, old, new, new, old. Desktop: 202 and 202 KB a frame before, 135 and 147 after. Phone level: 158 before, 113 after, one run each. The target of 40 is missed. About 51 KB of what is left is three.js's own for each draw.

| Phone level, GTX 1660 | Before | After | Target |
|---|---|---|---|
| On the card at their most, MB | 303 / 303 | 293 / 293 | 200: missed |
| KB before ENTER | 17,458 / 17,458 | 14,991 / 14,963 | 20% off 17,876: missed, 16% |
| Waiting for shaders while loading, s | 12.4 / 11.6 | 1.7 / 1.4 | |
| Waiting for uploads while loading, s | .4 / .4 | 2.8 / 3.6: some of the shaders' wait has moved here | |
| Longest single stop while loading, s | 5.4 / 4.9 | 1.6 / 1.1 | |
| ENTER lights, s | 18.9 / 19.2 | 20.5 / 18.4: no quicker | |
| Litter, KB a frame | 296 / 295 | 123 / 122 | 40: missed |
| Start screen, draw calls a second and watts | 2,412 / 2,393 and 13.4 / 13.0 | 0 / 42 and 10.0 / 10.1 | next to none: met |
| Paused, draw calls a second and watts | 2,736 / 2,717 and 13.3 / 13.2 | 71 / 95 and 10.6 / 10.6 | next to none: met |

With nothing open but a hidden page the card takes 9.9 to 10 W.

The desktop table was taken at `08158f8`, before the three take-off commits below, so its "ENTER lights" does not hold what they add to the wait (not timed on their own); the phone level's was taken with them.

### The first take-off, again

What held the page, by the browser's own record of a start:

1. `new AudioContext` at ENTER: 60 to 110 ms on the GTX 1660's machine and 430 to 670 ms on the laptop, in every start but a few that were already warm. It is made while loading now (`c2d1ebc`).
2. On the phone level the browser then built its own shaders for the blur, blending and shadow of the panels, and the picture waited behind it. No call of the page's was slow, which is why it had no name before. The panels are drawn once while loading (`6d633a6`).
3. Late paint sent whole, on integrated chips. It goes up in strips (`7baa954`).

Longest stop that began after ENTER, ms, each start of four in one job, order reversed each time:

| | Before | After |
|---|---|---|
| **Phone level, GTX 1660** | 318, 339, 347, 312 | 88, 181, 88, 46 |
| Phone level, GTX 1660, the panels' commit alone | 349, 312, 333, 323 | 88, 181, 88, 46 |
| **Desktop, GTX 1660** | 180, 200, 217, 201 | 180, 253, 222, 216: **no gain** |
| Phone level, GTX 1660, traced | 329, 473, 279, 349 | 180, 748, 198, 174 |
| Desktop, GTX 1660, traced | 196, 213, 195, 208 | 211, 204, 196, 215: **no gain** |
| Phone level, Iris Xe | 880, 849, 835, 1157 | 127, 557, 172, 246 |
| Desktop, Iris Xe | 732, 602, 731, 661 | 371, 336, 343, 405 |
| Phone level, Iris Xe, the panels' commit alone | 1130, 989, 824, 880 | 576, 200, 326, 400 |
| Desktop, Iris Xe, the strips alone | 283, 270, 300, 281 | 236, 298, 299, 279: no gain |

The strips stay for the time lost, not for the longest stop: stops over 100 ms came to 3.3, 5.6, 6.9 and 5.1 s of a start without them and 1.6, 4.0, 4.3 and 2.7 s with them.
Three of the old desktop's traced starts on the GTX 1660 also had a stop of 541 to 792 ms that began up to .46 s before ENTER, with 60 to 110 of it the sound's context. The recorder is switched on at that moment, so the rest may be the recorder's.

**The target of 100 ms is met in three plain starts of four on the phone level and in none on the desktop.** What is left on the desktop level of a GTX 1660, in both versions, is two to four stops of 130 to 250 ms about 600 ms apart, all in the first 2.5 s after ENTER:

- The browser is idle inside them and its wait for the screen's next refresh does not come back. The start screen of the old version, which draws as much, had none in four loads of six seconds each.
- The panels hidden, the throttle never opened, or the cannon's panner made plain: still there. **With no sound at all, one start of five had it; as it ships, six of seven.** So starting the sound makes it likely and is not all of it. Asking the sound for its longer buffer (`latencyHint: 'playback'`)
  had it in one start of three: too few to act on, and it would put the gun's sound later. That is the next thing to try, with ten starts or more of each.
- A first stop of 75 to 165 ms at about .15 s is the card waking: its memory goes from 405 to 4,001 MHz there. **That one is a price of the start screen's rest,** which lets the card sleep. The old version had the sound's 105 to 125 ms in that place.
- The traced 748 was the machine: the timers of three separate processes stood still together for 600 ms. On the laptop an empty page has stops of 60 to 82 ms, 590 ms apart or a multiple of it, so small ones there are not the game's.

## What was tried before

Not to be offered again without a new reason: longer cloud steps, which weave; asking for the light at fewer steps (done); a depth pass for the landmarks; gating the light loops; fewer frames asked for; spray cut from 22 steps to 16 (done);
shade put out with height (done); choosing tiles and pavement less often (done in `a2ef09b`). Quarter rays, tried in the old renderer, are only for inside cloud.
**`depth laid first` was measured here for the whole solid world and is mixed:** 0.35 ms gained at coast low and 0.21 over the town, 0.39 lost in the far view and 0.38 beside a bank.

## What to do, best first

The leads added to the spec on the night of 26 December are taken in here. Two later commits are not in these figures: `7dda248` sizes the rock buffers, skips distant blocks and no longer makes an array for each rock, and `d98d29f` draws a paused phone at fifteen a second.

Saving against risk to the picture. "Measured" is the table's own figure for that switch; "expected" is worked out from one and has to be timed. The order is this pass's working choice.

### Drawing: `rebuild/picture`, `rebuild/shared/finish`, `stage.js`

| | What | Saving | Risk to the picture |
|---|---|---|---|
| 1 | A drawing size that follows the work, as the phone level has. The desktop's own step waits for a middle frame over 22 ms or a 95th over 1.5 times the middle, so a steady 14 ms never moves it | Measured at .85 each way: 2.15 ms of 10.4 at coast low, 2.7 of 11.1 beside a bank, 1.7 over the town, 1.4 in the far view | Softer, and only on a machine that is behind. This step is also the only place the spec allows items marked "step" |
| 2 | Beside and inside a bank, first jump spans proved empty, which cannot change the picture, then walk a quarter of the rays each frame and fill the rest from the picture the desktop already keeps; walk what is within about 150 m afresh | Measured ceiling 3.85 ms of 11.1 beside a bank (half the rays 2.4) | High: smears and crawls when turning. Outside cloud it saves .1 to .3 and must stay off |
| 3 | Leave out the cloud lay where the small picture is empty, and read one pixel for nine where all agree | Expected up to .5 ms in every desktop pose, .2 on the phone level. Not laying it at all gives back .54 to .80 | Low: a wrong test shows as a hard edge |
| 4 | Rocks: near ones drawn first; a third, coarser cut far off (step) | Expected .5 to 1 of the 2.1 ms at coast low; 2.3 million triangles there | Middling: a change of shape at the join |
| 5 | Ground: draw near tiles first (every tile's mesh stands at the origin, so today's order is the order they were made), and give up its fine detail where the paint alone is all a pixel can show (step, if it can be seen) | Expected .4 to .8 of the 2.1 ms at coast low and 1.2 over the town. A depth pass gained .33 and .2 there and lost .4 to .55 elsewhere, so order and not a pass | Low for order, middling for detail |
| 6 | Smoke close by: fewer or smaller puffs where they lie many deep | Its stretch runs from .86 at the median to 3.86 at the 95th, so it makes the bad frames. It covers the picture 22 times over there | Middling: thin smoke |
| 7 | Two samples for four on the desktop (step), whose running picture smooths edges already | Measured .83 ms at coast low, .5 over the town, .4 in the far view, nothing beside a bank; 47 MB | Middling: lamps, wires and wing edges in motion. The old finding against it was .1 to .2 ms in another renderer |
| 8 | Blur: skip the smear where nothing moves enough to show | Expected .2 to .4 of the .6 ms smear at low level; the whole blur is .78 at coast low and .67 over the town | Low |
| 9 | Sea: fewer waves (step, if it can be seen) where they are smaller than a pixel | Measured .13 to .37 ms for half of them; expected .15 | Middling: the sea's grain at distance |
| 10 | Take the grass out of the draw above 48 m, where its own shader has already shrunk every blade to nothing; it is drawn up to 90 | 1,008,000 triangles a frame at take-off and landing for nothing seen. Time not measured there | None if the height is taken from the ground |
| 11 | Litter in these files: the light's nine colours sent as one flat array of numbers (`light.js`); the finish keeping its colours, lists and `defines` text from frame to frame (`frame.js`); the lamps likewise (`lights.js`) | About 35, 12 and 22 KB a frame on the desktop. The first is expected: its cause is read from the profile and not proved | None |

From the spec's list, not ranked: **not drawing what cloud hides**, because the pose it matters in, inside a bank, is not timed. There 162 draws and 660,000 triangles are sent behind closed cloud.
**Fewer passes**: the small ones (distance, joining, copying, the first halving) take .07 to .14 ms each, so joining two is worth about .1. **A depth-first pass**: measured, mixed, item 5. **Shaders without blocking** and **packed textures** are below.
The grass is in `ground.js`, the rocks in `models.js` and the lamps in `lights.js`, which neither stream was given by name. They are put with drawing here so that one writer has each file.

### Loading, script, memory and idle work

| | What | Saving | Risk to the picture |
|---|---|---|---|
| 1 | Paused and on the start screen, draw once and then only when something changes | 14,400 and 14,700 draw calls a second to about none; 40 and 77 W on the card towards the 10 of a hidden page. Phone level 5,400 and 4,800 calls | The sea and cloud stand still there. Resizing, a lost context and the start screen's switches must ask for a draw |
| 2 | Pack the desktop's ground tiles on the card as the phone's are | 287 to about 72 MB at ENTER, 456 to about 114 after a tour | Low to middling: blocks in soft tones close by. The packing takes card time as tiles arrive |
| 3 | Pack the aircraft's and enemies' paint and wear the same way | Expected about 80 MB for the Typhoon and 75 for the enemies | Middling: seen close in the hit camera |
| 4 | Keep the road map as two channels: the other two hold nothing in any pixel | 60 to 30 MB, exact | None |
| 5 | Distance to pavement: plain arithmetic in place of lists and `Math.hypot` | 74 KB a frame with `onPavement`, 134 on the phone level. In the shared simulation, so the flight tests must give the same figures | None |
| 6 | Shaders: ask whether each is ready before the first use of it, and start all of them together | 10.7 s of waits on the desktop, 8.9 on the phone level, with nothing kept from before. The sky, airfield and cloud already start early; how much more can overlap is not known | None |
| 7 | Bring the enemies' large pictures after ENTER, before they can be seen | 3.6 MB of 29.6 on the desktop, 1.2 of 17.9 on the phone level | Low: a small picture until then |
| 8 | Send the phone its 45 per cent of the plants | About 1.0 MB of 17.9 | None |
| 9 | Fewer of the deepest tiles before ENTER on the desktop | 215 files and 8.4 MB; the phone's 92 take 4.2 | Low: detail that comes in during the first seconds |
| 10 | The desktop's take-off stop: find what the script does in the first second after ENTER | Stops of 164 to 212 ms in three starts of four, against a target of 100 | None |
| 11 | Tell the sound of a place only when it has changed | Up to .47 ms of script a frame on the desktop, .40 on the phone level | None |

Items 2 to 4 with two samples come to about 450 MB of 1,199, and the target of a third is 400. The rocks' 87 KB of litter is already mended in `7dda248`, by its code and not yet by a measurement. With the distance to pavement and the drawing files' items that makes about 230 of the 358 KB: the 40 KB target needs more than this list.
The byte targets are 5.9 MB on the desktop and 3.6 on the phone level. Items 7 to 9 may reach the first and do not reach the second; the surface sets (2.8 MB on both) are next.

## How to run it again

    node tools/phone_costs.mjs --tier desktop|phone --out DIR --card "GTX 1660" --do counts,paced,over,times,split [--poses takeoff,...] [--count 24 --rounds 2]
    node tools/game_costs.mjs --tier desktop|phone --out DIR --card "GTX 1660" [--do boot,named,fight,script,litter,idle]
    node tools/frame_versions.mjs --out DIR --card "GTX 1660" --versions FOLDER,.  [--tier phone] [--films takeoff,in-cloud]
    node tools/probe_takeoff.mjs [--tier phone] --runs plain,plain,plain,plain

With `--card` a tool stops at once on any other graphics card. Leave it off for counts, memory, bytes and litter, which do not depend on the card.

## What was not confirmed

- **Not timed at this commit: the desktop's take-off, landing, hard turn and in cloud, and the phone level's eight poses.** The machine with the right card was taken by other work, and the tools refuse every other card. Their counts, triangles and overdraw are above.
  The last take-off figures on record are 14.0 to 14.2 ms with the wait, and 3.69 on the phone level's card timer before its art was merged. Spray, fire on the wet and the runway are therefore not ranked.
- The fight's figures come from one held moment of each scene. The wait for the first use of anything in a fight was not looked for.
- Litter was sampled in the climb from the runway only, close to the pavement, where the distance to it costs most.
- What a browser keeps of opened pictures, and what any of this does on a real phone, were not measured.
