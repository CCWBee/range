# STATE

2 January 2027. `feat/agm-ready` joins the AGM controls and smoke to `48711cc`. Awaiting Portfolio to combine with the motion change, check the joined build and publish. The phone and desktop mode checks and four component suites passed before joining. Check smoke visibility in flight.

**Live since 1 January 2027, 4:36pm: build `ed2f29f0165a` from `feat/salvo` (`d19fed7`), Worker version `914e323e-4ac5-40d3-8df2-4bc4421aa168`** (Brimstone, six with a model and racks of their own; salvo from the start and its switch in the cockpit; scorch marks on the ground; F with Ctrl held). 34 live checks passed. Back: `npx wrangler rollback a91029f1-d52f-4c9a-aacd-c73cdbd7ef20 --cwd deploy/site`. Charles that afternoon: "Eh I'm not too stressed just go for live".

On that commit: chain 710, release 16, buttons 60 with no contrast failure, strike on the phone level 71 and the desktop salvo 35, controller 70 and 77, phone start 33 on two machines, awkward desktop 29 and phone 26. On `f33b88d`, before the last small mends: phone screens 184, strike at 667 wide 36, the fight on both levels, desktop start 28, tour shapes 13, desktop sortie 62. First launches timed with `tools/qa_launch.mjs`: no frame over 500 ms in 23 of six, 23 of one and 22 of none (GTX 1660 desktop level, Iris Xe phone level); the stop seen on 1 January before that was never explained. `qa_launch` ended early once on the laptop, "Incomplete sample: six", not looked into.
Open: the first take-off still stops for about 600 ms now and then (`0101-155214-2d96` on the GTX 1660, `0101-144859-d862` on BaseBee; the live build before this had it too); the phone `qa_awkward` pilot still misses its MiG lock on some machines; the whole phone sortie on `d19fed7` ended just after the release and passed, 62 (`0101-155212-f4e7`); `qa_pad` and `qa_start` fail a different line each time on the owner's PC while it is busy and pass elsewhere. No real iPhone has flown it.

Next: clearing the phone's controls off the picture, `docs/specs/2027-01-01-clear-cockpit.md` on `feat/clear-a`, `-b`, `-c` (run `wf_0e64c020-c20`, from `f33b88d`, so the pick must take in `d19fed7`). Tapping the lit half of the switch flips it: settle that in the pick. The owner picks by eye.

**The cleared cockpit as picked is built, 1 January 2027 (`feat/clear-cockpit`, not landed, not released).** Spec `docs/specs/2027-01-01-clear-cockpit-pick.md`: A's bare controls, SINGLE over SALVO both shown, a tap on a word choosing it, and full reheat bringing no panel back. Controls cover 8.24 to 1.19 per cent of an 844 by 390 picture in flight and 10.73 to 1.52 of 667 by 375; at ENTER they are as the live build. Mended after review on 2 January: a cap pressed with reduced motion keeps its face; on the older page a tap anywhere on the switch takes the other mode; the turned picture is held in the real page (`qa_strike`, mode part); an unavailable cap stays bare on the ground; the two words have a closer halo once aloft (lowest 4.87 on a pure white view). Passed: the touch, HUD, pad, input and word tests, `look_clear`, `qa_buttons --parts phone,fingers` 44 and the mode part of `qa_strike` 20 at each of two phone sizes. `contrast.py` still fails on a pure white view for MUTE alone (4.41 against 4.5, the same on the live build; the white view is now made from the canvas, as a hidden canvas gave coloured letter edges). On `qa_buttons` cells it can still fail where the scene moves between the frame and the blanked frame (a run with the scene held still had none), so that measure is not settled. No real phone has flown it.

**In-flight selector, 1 January 2027 (feat/salvo, joined).** The branch already includes the start and scorch fixes through 5452747. The in-flight switch supersedes the pause row in the salvo spec. My choice was a separate lit rocker beside BRIMSTONE on touch, F or D-pad left beside the readout elsewhere, so changing mode never doubles as firing or following. Salvo starts selected and the choice lasts until the page closes.

The flight chain passed (710 PASS lines). The in-flight test at 667 by 375 and on desktop boxed five, sent five, then sent one on Single. The new tools/qa_launch.mjs rotates a matched pass without firing, one and six on fresh pages. During integration, three of each on each machine gave worst frame gaps of 35.5/84.2/92.2 ms on the GTX 1660 desktop tier and 70.3/145.9/76.4 ms on the Iris Xe phone tier (jobs 0101-135137-1037 and 0101-135150-4972). These are small samples before final HUD polish. The old 500 ms stalls did not recur here. Several earlier Intel traces spent the gap presenting a frame, while the Nvidia traces show stalls across browser threads. Cause unproved. The first desktop launch still incurs GPU work. The earlier intermittent phone MIG check and real device feel remain open.

**Salvo mends after review, 1 January 2027 (an agent's work on `feat/salvo`).** Mended: the pause row at 667 wide, the view from inside the aircraft, missiles through a banked aircraft, the page checks, the trails from high up, a mark that hopped, and the shader builds at a first launch on the GTX 1660 phone level (no build; six 26 to 40 ms against 26 to 37 for one, 8 runs each). Open, cause not traced: frames of 500 to 700 ms still turn up in the second after a first press. Laptop phone level: final code 1 of 12 (553 ms, 0.94 s after the press), the code before the mends 4 of 36; `1d6479d` and the live build were not run again. GTX 1660 desktop level: mended code six 3 of 26 and one 0 of 26, before six 0 of 16 and one 1 of 16; a first launch there builds 4 to 8 shaders on both. `qa_awkward` on the phone level failed at the MIG lock on two machines (this PC, the laptop) and passed twice on Miner1; it failed the same way on this PC before the mends (job 0101-024906-d23e). Pictures: `out/salvo/mends/` in worktree `joined`. Not released.

**Salvo is the way Brimstone goes, 1 January 2027.** Charles chose it. Spec `docs/specs/2027-01-01-salvo.md`, branch `feat/salvo`, worktree `joined`. Built on that branch by the workflow `E:/claude-projects/range/out/2026-12-31-round/salvo.js`, whose later agents have checks of their own to run, so read its result first. Not released: the chain and `qa_strike` on both levels are the build's own checks; the other page checks (`qa_fight`, `qa_pad`, `qa_buttons`, `qa_start`, `qa_sortie`, `qa_awkward`) and the frame cost against `1d6479d` and the live build are still to run. A page check that expects one missile a press must set `range.engagement.salvo=false`, and the phone's cap now reads SALVO. Choices an agent made, open to change: the gap between launches, the lines they leave on, the gentle burn of the last (it arrives 2 to 3 s after the others), the circle's 45 degrees, the 20 px between boxes (`docs/notes/brimstone.md`). Then: look at the pictures and release Brimstone and the salvo together, rollback to `a91029f1-d52f-4c9a-aacd-c73cdbd7ef20`.

**Salvo experiment, 31 December.** Separate branch `feat/range-salvo` from `acb40f5`, awaiting a visual and playability review before any merge. The working choice here is a per-sortie toggle on Pause so no flight control or hold gesture changes. Select BRIMSTONE · SINGLE to switch to SALVO. One press takes the visible boxes together, up to the remaining load. Only those boxes count. Hold to follow the last release. New sorties started in single mode (since changed: salvo is the start, and the choice is kept). `tools/qa_strike.mjs --parts salvo` exercises the control, boxes and hits, with `--tier phone --screen 667x375` for the small screen. Review the camera, simultaneous trails and phone frame pacing in Brave alongside the current Brimstone release candidate before joining.

**Before it, live from 31 December, 4:39pm: build `3ebfed3ef979` from `feat/second-round`, Worker version `a91029f1-d52f-4c9a-aacd-c73cdbd7ef20`** (tilt turns, the move at ENTER, landings, a target for each bomb, driving vehicles, the breakwater, the tour in the menu; 34 live checks passed at the second run, once the files had spread). Back: `npx wrangler rollback 437ff4b7-fe88-4665-9438-22067d9d3e6e --cwd deploy/site`. Released on the leave of 31 December, "go live at will", RANGE only.

What ran where: the chain, the release, the start, the buttons, the phone screens and the phone take-off ran on this build; both whole flights, strike, awkward and the tour ran one commit earlier (`a187846`), before two statements in the iPhone-only branch of `enter()`. No real iPhone has flown it. Not known: whether iOS can leave its tilt question for ever unanswered; if so the eye stays on the first view and nothing says there is no tilt (`asking` and `armed` in `src/touch.js` wait for the answer).

Next: `feat/brimstone` in the `game` worktree, joined with the live build and mended, not released and not pushed. Its frame cost against the live build is measured and what it found is mended (below). Before a release: a look in Brave and a real phone. Then release from there.

**Joined and mended (31 December, on `feat/brimstone`).** `fa014e0` is joined (`defc5cb`); `control.js` and `physics.js` are the live build's, byte for byte. Three mends: the orange patch in the follow view was the engine plume's shell, cut by the near plane round an eye inside it; the next target's name keeps off its own bracket and no line to it crosses letters or the aircraft; the phone sortie's missing MiG lock was the pilot's script (its finger stayed on the Brimstone cap after the refused press, so the seeker's cap was never read), not the steering, which failed alike with the old steering on the whole order. Also a heavy-jet check now loads the whole store. Checks: at `7c3e9b3` chain 680, desktop sortie 60, the fight on both levels, awkward on the desktop; at `065f100` the whole phone sortie 61 on BaseBee; on the edits that became `ecd05fd` and `0dee75a`, strike and the follow light on both levels. Awkward on the phone failed once on the RTX and passed twice whole on two other machines: `FAIL pause "Error: a lock on MIG: not in 150 s (at 345,1079,-2534, 206 m/s, 1092 m up"` (`1231-175003-ef6c`); its last picture shows the MiG locked at 0.2 km with FIRE lit, inside the pilot's 700 m floor, so that was the script's launch window at the end; the rest of that run was not traced. The first take-off stopped for 424 ms on the HP (`1231-172731-f33c`, the old open fault; its other failure, `a refused press keeps the store`, comes of skipping the parts before `miss`).

Engines from behind: the views from 16 m back and further are drawn byte for byte as before, the chase camera (about 25 m) among them. Closer than that two differ, because the walls are no longer cut by the near plane: `FAIL from behind {"view":[0,1,12,1],"differ":1538,"most":2}` and `{"view":[3,2,14,1],"differ":220,"most":1}` (levels of 255, `1231-173537-8f26`). The comparison was a throwaway script, so nothing in the chain holds this.

Open: the sortie pilot's launch window on the MiG (700 to 2300 m), which it can sit inside of; in traced runs the seeker also holds the Bear for a while with the MiG ahead, as the live seeker does (hottest in the cone); the phone's first take-off stop; choices an agent made, open to change: the follow eye was not moved outboard, so off the left rack the picture glows for a moment as it passes through the exhaust; the phone pilot's gun now leads an aircraft.

**Brimstone's frame cost (31 December, on `feat/brimstone`).** Measured headless against `fa014e0` on a GTX 1660 and an Intel laptop; scripts and tables in the worktree, `out/cost3/` (the clean comparison: this build, the one before the mends and live in one job; `compare.txt`, `pacer.txt`). `out/cost/` and `out/cost2/` were earlier runs and `out/cost2/` was not a clean comparison, so no figure here rests on it. To run them again `cost-run` and `live-fa014e0` go back to the tree's root for the length of the job. Mended, each with a check that fails on `1b08fbc`: a launch worked its noise out afresh (`test_audio`); the scorch marks were laid again every frame once more were asked for than the pool holds (`test_burns`, `qa_strike`); two diamonds could share a place (`test_hud`, `qa_strike`). Middle of three runs on the 1660: the longest gap in the three seconds after four or six presses is 41 to 42 ms on the phone level (live 42; before the mends 54 to 55) and 26 to 27 ms on the desktop (live 36; before 40 to 47), and the median frame on the work clock is no more than 0.4 ms above live. On the laptop the mends are level with `1b08fbc` on the medians; the 95th and 99th percentile gaps go either way. Not a cost, though it reads like one: with the scenes flown one after another, the phone level's median gap in the eight seconds after the last hit reads 35.6 ms against live's 17.5. With one scene to a page both builds are back to a draw on every refresh 4 to 8 s after a four-press, and this one 3.6 to 3.7 s after a six-press. Six flown after a four had the pacer's rest already set (25.9 s at the press) and did not come back within 24 s: that was the order the scenes were flown in. Placing the marks costs about 0.05 ms a frame more on average, and 0.2 to 0.3 ms at the 95th percentile with six in the air. Left: on the 1660's desktop level the first launch has one extra frame of 42 to 52 ms at about 0.1 s that live does not, cause unknown; Brimstone draws 20 more calls than live after four hits on the desktop (228 against 208); on the laptop's desktop level (17 to 19 frames a second) the median gap after the hits reads 4 to 5 ms over live and the work clock about 1 ms (an earlier 7 to 10 ms did not repeat). The phone sortie's first take-off still stops for about 250 ms on the 1660, as it did on a build without Brimstone (`1231-153645-69d0`). The one failure of `qa_start` on the laptop was the script reading an aircraft that had flown itself into the hill with nobody at the stick; the flight was not changed.

**Two findings from the last checks (1 January, on `feat/brimstone`).** The phone `qa_start` failure at "and goes on from there" was the check and not the camera: it timed the eye's first step after a pause by the wall clock between animation frames, while a paced view's first picture back stands for about 70 ms however soon it comes. In 16 pause cycles the old reading flagged 4 on this branch and 1 on the live files, all at that step (`0101-005944-c943`, `0101-005956-b496`). The check now reads the time each picture stands for, and `--break resume` fails it. The scorch mark under the ground was the game, and live has the same rule: a mark laid on coarser land, or with nothing drawn there, stayed so until its turn came round, up to about 108 frames. A mark is now laid again when other land is drawn under it, the nearest first and two in a frame at most; one laying costs 0.02 to 0.03 ms with ground under it. It can still be under for the one frame in which the land changes. Open, agent's note: on a phone the first picture after any pause moves everything by about two pictures' worth, as `Pace` draws every fourth refresh while paused.

**Brimstone game branch (31 December, not released).** `feat/brimstone` has the two triple racks, shared model, ignition effects and six separate releases. The artwork and flight animation are game choices. The desktop and phone browser checks at 700 m covered six presses through the final hit with the marks visible, including controller input. The phone camera check saw the model at 0.2, 1.5 and 3 seconds, with flame and smoke only in the middle sample. The simulation sweep hit all 745 accepted launches out of 1,152 cases. Before joining to the current controls branch, review the carried model and follow camera in Brave and compare phone frame times with the previous loadout. No live change.

**Brimstone mends (31 December, on `feat/brimstone`, not released, not pushed).** Marks that vanished on a press or sat under the caps, a follow view that showed a speck, six models for up to twelve missiles in the air, and hints that asked for a refused press are mended, each with a check in the chain; `docs/notes/brimstone.md` has the sources and estimates. Choices an agent made, open to change: the follow eye stands about 6 m from the missile; behind the aircraft the next target's name is written clear of it (the line to the mark has since been left out wherever it would cross the aircraft); the hints speak only when a press would send one. The chain (660) and the page checks on both levels passed, bar the phone's whole sortie, which did not pass in one run: a MiG lock not got in 150 s (it fails the same on `67e084a`), once a stop in the take-off, and once a Sidewinder that missed the Bear and the checks that followed from it. Those parts passed when run alone. Still open: a next target held in dashes carries no name or distance; `tools/check_polish.js` was not run; the Brave review above; nothing has been seen on a real phone.

**Before it, live from 31 December, about 1:54am: build `2edd75eca2b5` from `feat/play-round`, Worker version `437ff4b7-fe88-4665-9438-22067d9d3e6e`** (handling, controller and rumble, the tunnel, buttons; 35 live checks passed). Back: `npx wrangler rollback b09b0c16-4d19-44eb-8f08-e7fe0afeb296 --cwd deploy/site`. The owner on 31 December: "go live at will", taken as his yes for RANGE releases that have passed their checks, the second play round included; not for the other sites. After the round: the tour in the main menu, `docs/specs/2026-12-31-tour-in-menu.md`.

**Second play round (30 December, night):** he played the copy (tunnel and feel liked; he could not land). Four builds are under way from `5c942cf`: `feat/ground`, `feat/strike`, `feat/tour-orbits`, `feat/breakwater-root`, each with its spec in `docs/specs/2026-12-30-*.md`; script `range/out/2026-12-30-round/build2.js`, runs feat/ground wf_cc388d10-db0, feat/strike wf_2379a888-d8a, feat/tour-orbits wf_386e1966-b35, feat/breakwater-root wf_2559d948-a4f. This branch stays as he played it and is live.

**Joining the round (31 December):** the branch is `feat/second-round`, in the `iphone-hold` worktree. In it: `feat/breakwater-root` (`bd04161`, reviewed, four small faults left, none in the way). Still to come: `feat/ground`, `feat/strike`, `feat/tour-orbits`, then the tour in the menu. Left by the breakwater: smooth rock heaps at the foot of its sea wall; a step of .4 to 1.2 m on the phone's coarsest ground past 1.5 km; the old bank still in tile 2_1_0 (seen only past 10 km); a hard edge where the paving meets the hill. Any other change to the east pack or the ground means building both packs and `phone_plants` again: they cannot be merged as files. The phone's east pack has about 16 KB to spare.

**All of the round is joined, the menu tour included (`b3a27ca`, 31 December about 10am).** The game's files are those of `feat/tour-menu` `777a61d`, where the chain (655), the tour from both screens, the panels, the phone screens, the controller, loading and the card passed. Landing pilots on `db4a77b`, Typhoon, 100 each: beginner tilt 98, drag 99, mouse 99, controller 93; ordinary hands 100 by tilt, mouse and controller. Final checks sent at 10:07am: job ids `1231-100705-8303` to `1231-100810-91ea`. If they pass: release, roll back to `437ff4b7-fe88-4665-9438-22067d9d3e6e`. Left for his eye: the way home past St Helier is mostly dark fields; a moment over a dark hillside after Mont Orgueil.

**HELD, 31 December, 10:20am: `feat/second-round` is not released.** Its last checks pass but for the phone sortie's HIND part (twice "not in time" on the HP, `1231-100710-49e3`; desktop sortie `1231-100705-8303` clean). The owner then said of the live version, by tilt: the controls feel "locked up", the aircraft is "un compliant", but it must stay "relatively realistic"; the camera still cuts at the start (that move is only in the held version; it is also skipped where the phone asks for less movement); and four bombs all went on one target (the held version spreads them) and "maybe we call them Brimstone instead and they basically auto guide and spread". Measured: a lean turns about half as far as before `5c942cf`, and in the held version the runway's help rolls the wings level against a held lean. That is why it waits.

Two builds from `18cd3c4`, script `E:/claude-projects/range/out/2026-12-31-round/build.js` (resume with the same args, which are in each run's record):

| Branch | Worktree | Spec in `docs/specs/` | Run |
|---|---|---|---|
| `feat/feel` | `island-tour` | `2026-12-31-feel.md` | `wf_de6f2369-bb2` |
| `feat/brimstone` | `game` | `2026-12-31-brimstone.md` | `wf_fa70ace3-553` |

Next: join `feat/feel` here as soon as it is done and tested, run the sorties and the landing pilots, and release (camera move, tour in the menu, landings, bombs that spread, the turn). `feat/brimstone` follows as its own release. The word Paveway is also on charlesbee.org's page about RANGE (`site/projects/pages.json`): changing it there needs his yes.

**`feat/brimstone` was finished by the owner at `67e084a` (31 December, 12:39pm)**, after the first build was stopped by model safeguards at `59f8e8a`. His words: "I sorted beimstone and it's good to use sunsets for that work", read as Sonnet, so its agents run on Sonnet. Its 15 own tests pass, run again by the lead. Being looked over in the page, mended and proved by `E:/claude-projects/range/out/2026-12-31-round/brimstone-finish.js`. It joins after `feat/feel`; the two clash only in `tools/sortie_pilot.mjs`.

**`feat/feel` is joined (31 December, 3:35pm)**, reviewed twice and mended (`dccd312`; run `wf_de6f2369-bb2` ended). The move at ENTER now waits until the iPhone's tilt question is answered; before, it ran behind the question. Build `c140ac8a6429` passed 7 of its 11 last checks at the first try; the start and buttons pages timed out on slow frames on BaseBee, one drag check failed there, and the first take-off stopped for 0.36 s on Miner1 (the old open fault). Since then one line more (`5204369`): the wait for a tilt reading begins at the answer to the phone's question. **To release: build `3ebfed3ef979`**, once its jobs pass (`1231-1605*`, `1231-1616*`; names in the scratchpad's `fin3.txt` and `fin4.txt`). If they pass: release (roll back to `437ff4b7-fe88-4665-9438-22067d9d3e6e`), then join Brimstone (run `wf_b2665382-355`).

## Where it stands

28 December 2026, branch `release/rebuilt`. It holds everything done for the rebuilt game: the picture (`rebuild/picture`), the game in it (`rebuild/game`), the first flight's notes, the pacing and loading work, the landmarks to their photographs, the release build, the test address with its recorder, and now the frame rate pass with the drawing size as a trial (`perf/frame` at `a1b28ec`) and the tool for frame times by phase with the test pilot's mends (`qa/frame-times` at `9673ac5`).
**The rebuilt game is live at range.charlesbee.org since 28 December 2026** (Charles, that evening: "go live with range and anything else i believe were mission complete"): build `a0db17d10831` from `4d4ae01`, Worker version `ea5e5603-7eea-4a1a-939b-73619f3a3e39`. The branch is not pushed. `master` and GitHub Pages still hold the older game. The test address was not put up. Flights at the public address: every step passes but the console line, which is Cloudflare's own counter script being blocked. **Open:** the phone level stopped for 757 and 1,403 ms in the first take-off on an Intel UHD (`1228-215509-aee7`), against 184 ms from local files on the same machine; on an RTX 5070 Ti the live address and local files are alike, about 0.1 s (`1228-221344-9393`). Cause unknown. What each choice was and why: `rebuild/picture/PLAN.md`. Times: `docs/notes/frame-costs.md`. This file as it was before the join, with the older game's branches in full: the end of `docs/notes/state-history.md`.

### The picture held to the phone, and the countdown, live

30 December 2026, `19dba05`. **Live at range.charlesbee.org since about 5:35pm** (Charles: "yes release it"): build `70003b7bb144`, Worker version `b09b0c16-4d19-44eb-8f08-e7fe0afeb296`; back to `66d46362-25a8-496f-a3a8-7a1c7396b39e`. Not pushed. The release check passes at the address. Specs: `docs/specs/2026-12-29-picture-held-second-pass.md`, `docs/specs/2026-12-29-sound-card.md`.

- Not seen on a real phone: the tilt fix. Asked of him: Portrait Orientation Lock on against off. He says the music player does go when he leaves the game (30 December).
- Known and not mended: on a wide page a first reading short of the hold at ENTER is taken as level (RECENTRE clears it); after RECENTRE upright, turning the phone to match reads as a bank until RECENTRE again.
- Not run on this build: the desktop sortie, the tour's checks and the full `qa_playtest`.

### The play round, joined and being checked

30 December 2026. His words after playing: "The tunnel between fort regent isn't there so traffic amusingly mounts the hill, you can't pull verticle, when you roll it's very hard to uninvert, landings hard as hell, controller support would be good, ... when you start out there should be a button background to pause re-centre etc that fade after takeoff to what it is now so people see it and get it, also make sure holding to watch munition is idk more obvious", then "you invert then you can't hnivert and lawn dart". Five branches from `19dba05`, each built, reviewed and mended by its own workflow (script `E:/claude-projects/range/out/2026-12-30-round/build.js`). Resume each with that script, its run id and the same args. Nothing here goes live without a new yes.

| Branch | Worktree | Spec in `docs/specs/` | Run |
|---|---|---|---|
| `feat/handling` | `island-tour` | `2026-12-30-handling.md` | `wf_b4ccb966-a57` |
| `feat/buttons` | `joined` | `2026-12-30-buttons-and-watching.md` | `wf_257a8fda-f76` |
| `feat/controller` | `whole` | `2026-12-30-controller.md` | `wf_ed8aabbb-0a5` |
| `feat/tunnel` | `landmarks` | `2026-12-30-fort-regent-tunnel.md` | `wf_1ac8ab33-a52` |
| `feat/haptics` | `game` | `2026-12-30-rumble.md` | `wf_4702246b-ad8` |

**All five are joined on `feat/play-round`** (worktree `iphone-hold`), on top of the live build `19dba05`. Not released, not pushed, and it needs a new yes from Charles: the one of 30 December was for the tilt fix and the countdown.

- Joined in this order: tunnel `3afcd86`, handling `a817f68`, mouse landing `852dee1`, buttons `f660d64`, controller `2526821`, rumble `d01b75b`, controller landings `1caeb13`. Also a mend to a phone's smoke and dust, `3db8b9c`.
- Landings out of 200 with a late, unsteady hand on `2b496a4`: Typhoon by tilt 100%, mouse 97%, controller 92%; the Wyvern's (99.5, 100 and 100%) do not matter here, as the new game does not have it. From fully upside down the phone is upright in 1.7 s; a full pull goes to 90 degrees.
- Checks on `6171df2` (the same game as `2b496a4`; only check scripts changed after it): chain 592 PASS, controller 146, buttons 51, rumble 32 (on `1caeb13`), island, phone screen and release 167, tour 50, panels pass, awkward 53, rumble again 32 on the final build. Contrast: 0 failures of 2,915 texts. Every screen looked at, RUMBLE's switch among them.
- Both sorties fail on one line only, a stop in the first take-off (623 ms desktop, 678 ms phone, limit 250). The live version stops too, on the same machines in turns (`probe_takeoff --over`, longest stop of each start in ms. GTX 1660: new 605, 203, 223, 251, 795, live 799, 215, 213, 219; HP: new 73, 438, 72, 64, 486, live 83, 64, 87, 410, 76). Over 34 starts each, more than 400 ms: 8 new, 5 live, which chance explains; middle start the same (HP 73 and 83 ms, GTX 1660 223 and 215). A long-standing fault, still open: some stops hold the page's own script for up to 775 ms. `rehearseScreens` does draw the buttons' new grounds while loading.
- On `d01b75b` before it: chain 590 PASS. Three controller checks failed (two read the caps while a missile was in the air, one was real: the watch button lay over the cap's own words) and three rumble checks (the check picked the controller up with the button that also fires). Mended in `1caeb13`.
- Only his hands can show: tilt and landings on the iPhone, whether 0.3 s of holding to watch a weapon feels right, the DualShock, how the rumble feels, and whether a Home Screen page on an iPhone is given a controller at all.

A private copy of `2b496a4` (build `2edd75eca2b5`) is at `range/out/play-2026-12-30`, served by `range/out/2026-12-30-round/serve_play.py` on 8794: `http://localhost:8794` on this PC, `http://charlespc.tail3979bd.ts.net:8794/` on his phone (no tilt there).

Next: he tries it, then a new yes for the release.

### The island tour, live

29 December 2026, branch `feat/island-tour`, which holds `feat/iphone-screen` as well, so one release carried both. **Live at range.charlesbee.org since 29 December 2026, 9:12am** (Charles, asked whether to release them: "1 yes"): build `3439f1edfff4` from `9c9ea92`, Worker version `624ca975-66d3-46a8-bbde-bf9569248058`. Back: `npx wrangler rollback ea5e5603-7eea-4a1a-939b-73619f3a3e39 --cwd deploy/site`. The release check passes at the address, and the tour starts, runs and gives back the same paused flight there on both levels. Not pushed. ISLAND TOUR on the pause screen flies the camera round 17 places in about 8 minutes 40 seconds and round again; a click, a tap, Escape or P gives back the same paused flight. How it works and how it is checked: `CLAUDE.md`, "The island tour".

- The agent's working choices, open to change: the order and length of the way, which places are named, the names at the foot of the picture, no music and only a low wind for sound.
- Fixed after an independent review: keys with Ctrl, Alt or Cmd reached the paused flight; a double tap began it again; a phone could go to sleep after the page was hidden; scorch marks and the drawing size did not come back as they were. `qa_tour --parts odd` holds each, and `--break` shows it failing.
- The ground is fetched for where the eye will be in two and in five seconds (`Land.foresee`), since the way is known.
- Over a line of 10 Mbit neither level showed a hole, and a lap on the phone level had 168 frames of 69,661 with ground still sharpening (8,574 without fetching ahead); the desktop level had none.
- Open: a first tour stops once for 0.1 to 0.3 s about 0.2 s after it opens on Intel chips (UHD, Iris Xe), with the screen still mostly dark, and one of 252 ms was seen on a GTX 1660; none on an RTX 5070 Ti. Drawing the overlay once while loading did not help and was taken out. Sending fewer tiles a frame (`steady` in `picture.js`) took away the slow frames after it on the Iris Xe. Measure with `qa_tour --parts first --beside steady`.
- Not seen on a real phone, nor in Safari.

### An iPhone's screen, live

28 December 2026, branch `feat/iphone-screen`, from `88d3860`. Live with the island tour since 29 December 2026. Safari on an iPhone has no full screen for a page, so its bars stay in a tab; opened from the Home Screen the game has the whole screen. New: the manifest and two icons, the page's policy and the server's list to match, a check of the window's size before each draw for a turn whose size comes late, a way back from the credits, no map download when opened from the Home Screen (a download can end on a screen with no way out), and no offer to install over the flight. The checks and what only a phone can show are in `MAINTENANCE.md`, "On an iPhone". These are the agent's working choices. Not touched: speed and picture.

### What had to be settled before it went live

Kept as it stood on 27 December. Point 1 was answered by the release; the rest is open only if the test address is wanted.

27 December 2026. The steps are in `MAINTENANCE.md`: "The rebuilt game", **Release**, and "The test address and its recorder", **Put it up**. Nothing has been pushed, deployed or changed at any account.

The owner decides:

1. Yes or no to the new game taking the place of the old one at range.charlesbee.org. The Wyvern, the heritage skin and the offline zip go with the old one. For up to four hours recent visitors may still get the old game.
2. The test address is approved (26 December 2026, "1 yes", to an unlisted test address first). Still open: the wording of its start screen (`SAYS` in `tools/release_playtest.mjs`), rewritten on 28 December 2026 to name everything recorded; it has not been past another model.
3. The new words: the credits page and its map data download, and NEW VERSION OUT · RELOAD THE PAGE. None has been past another model.
4. Whether the public repository may name the test address when the branch is pushed. Without the key nobody can record there.

The owner does: logs in to Cloudflare, or says that an agent may use the login already on this machine; opens the link in `out/playtest/link.txt` and flies; tries the new game on a real phone. **Before he plays: the first seconds after ENTER may stop once, for up to most of a second.** The recorder's longest frame of each five seconds (`most`, and `worst` for when and where) will say whether that happens outside the runner.

### The release and the frame rate pass, joined

Both sides had changed what is fetched and when. All of this is the agent's working choice, open to change.

- **Ground.** Tiles in sight come first, and the coarse land behind the eye before ENTER. A tile the server refuses is asked for again after 1, 2, 4 seconds and so on, and holds ENTER up only while it is in sight. One that has been refused four times holds nothing up, late files included. `tools/test_refused.mjs` holds this and fails on each side alone.
- **Late files in the build.** The enemies' paint now comes after the page has loaded, so the build's own list missed it: 21 files on the desktop level, and the aircraft would have flown in one flat colour. `tools/release_requests.mjs` now fetches the late files too, and `tools/test_release.mjs` holds it.
- **A page open over a release** asks for no more late files once it knows that the server has moved on.
- **The recorder** leaves out the time a picture stood still in a pause, which it would have written down as one very long frame.
- `rebuild/picture/data/plants_phone.bin` was cut again for the landmarks' new ground. It is made from `plants.bin` and needs no credit of its own.

**Checked** on the join (`344ba08`), 27 December 2026, through the oracle: the node chain; the build (1,636 files, 92.1 MB) opened at all seven addresses with nothing missing, on a GTX 1660; the files taken away under an open page; the test version and its recorder; the desktop sortie, 66 of 66, GTX 1660.

- **The phone level's sortie: 63 of 64** on an Intel UHD (`1227-215237-0d96`): a stop of 486 ms in the first take-off, over the 250 line. The rest of it passed. The same sortie passed 64 of 64 inside the test version's check, on an RTX 5070 Ti, with a longest frame of 160 ms. It failed the same line before the join (797 ms on a GTX 1660, 297 on a UHD); it is the stop under "Speed", still open.

**Checked again** after the second join (`09bbf44`: the size trial and the pilot's mends), 27 December 2026. No text clashed. The node chain passed (`1227-232137-78d9`). The build is version `a22e9bf2d9f1`, 1,636 files and 92,152,740 bytes, and opened at all seven addresses with nothing missing, on a GTX 1660 (`1227-232219-a4a6`). The test version built from it (1,635 files, 91,047,494 bytes) was not put up. On this build no sortie has been flown, and the files-taken-away and recorder checks have not been run: those above are from `344ba08`.

**Findings on the join settled**, 28 December 2026 (`165d916`, `aa47919`). The build is version `495c68f9204d`, 1,636 files and 92,153,939 bytes; the test version made from it is 1,635 files and 91,049,523 bytes, and neither was put up.

- The start screen of the test version names all that is recorded, and stands under the title while the game loads, since recording starts with the page. On a phone the box for a failed load stands beside it. The page for a wrong address no longer names range.charlesbee.org.
- The desktop's drawing size is rationed by the minute (see "Speed").
- Through the oracle: the node chain (`1228-013710-9546`); the build at all seven addresses, GTX 1660 (`1228-013710-0ab5`); the new words on both levels at six sizes, 22 checks (`1228-012426-31db`), which fail 16 of 22 with the words hidden (`1228-012738-eaac`); the test version and its recorder with the phone level's sortie, GTX 1660, 19 checks, longest stop in the first take-off 202 ms (`1228-013710-d9bc`); the desktop sortie on the build (`1228-013710-f5c1`), on a slow machine, so its stop in the first take-off is NOT JUDGED.
- Not run on this build: the files taken away under an open page, and the recorder's cost.

### The landmarks

21 places were rebuilt from photographs, and a review's eleven faults worked on. Dossiers: `docs/notes/likeness/`.

- **The .3 ms limit is not met on the phone level** (GTX 1660, at `a424f50` or just before it): Archirondel .4 to .75 ms slower, and at the phone's own size La Corbière 1.2 to 1.65 and Mont Orgueil .3, with the card at half its clock. The Hermitage as it is now was not timed.
- **Next:** someone who built none of it names each place from our pictures alone, then the owner's eye.
- Most heights are estimates. Noirmont's headland is 15 to 20 m too low and Fort Regent's hill rounds off at the wall. The aircraft meets the older, simpler ground, so it can pass through the tops of rocks. The west's phone pack is full (258 KB of 260).
- To paint the ground again needs the bake folder, then both packs, then `node tools/phone_plants.mjs`: `tools/landmarks/README.md`.

### Speed

Measured before the join, `a2ef09b` against `a029c4f`, on a GTX 1660, and not repeated since.

- Desktop, paced at 60: in cloud 19.8 to 11.6 ms, beside a bank 13.8 to 9.7, everything else .2 to 1.2 better. Memory 22% less; litter 60% less, 70% on the phone level; bytes before ENTER 11 and 12% less.
- **Missed:** 11 ms on the desktop at take-off, landing, hard turn, coast low and in cloud; 3.55 ms on the phone level at take-off; the 100 ms stop, memory, litter and bytes on both.
- **A stop of 300 to 870 ms comes now and then**, in the first take-off or in flight, and did at `a2ef09b` as well. With the refresh limit off such stops come even with the game's drawing stopped, so those are most likely the runner's limit on processor time. On 27 December 2026 it came again on the phone level (812 ms at 1.4 s, GTX 1660, `1227-233747-fb80`) and in the next run did not (202 ms, the same card). The ones seen with the limit on are not explained; a run outside the runner would tell. The desktop's stops of about 200 ms come mostly with the sound.
- **For the owner's eye:** cloud is a little softer near a bank, for 4 to 8 ms a frame; and a look back in the first 6 s after ENTER shows coarse land, which only 3.1 MB more before ENTER would cure.
- **The desktop's drawing size: every drop is now a trial** (`2457e27`, `6e74668`). On the pretended clock a busy spell gives full size back within a second in 9 cases of 10, where it took about 41 s; it is worse in places: `docs/notes/frame-costs.md`. Changes are now rationed by the minute: on the pretended clock the most in any minute falls from 9 to 16 down to 7 to 9, and the mean under a changing load from about 10 to 9, where the code with no trials had 5 to 6. In the page on a GTX 1660 (`1228-012738-7b55`) a busy spell gave full size back in 2.1 s, both rounds. **Open:** at 3840 x 2160, where that card is a little behind (49 a second), the trial goes back to full size although the smaller one took away the late frames; the probe FAILS there. The ration was not reached in those flights. What to try is in the same notes.
- Left to try: fewer draws, for litter; the surface sets, for bytes.

## Open threads

The rebuilt game:

- **Never run on a real phone or in Safari.** Tilt, sound, the notch, heat, the even thirty a second, start to first control, and memory (296 MB on the phone level, target 200) all wait for one.
- **Holds that read long or short and losses in a pull out on slow machines were the test pilot's own**: it read the page late. The game's own hold was 3.90 to 3.99 s in every bare run and in the one browser job, so the readings of 4.84, 4.88 and 3.2 s, and of 3.42 to 3.47, are taken to be the pilot's (inferred). The mended pilot is still unreliable with readings half a second or more late, and often misses the vehicle from a quarter second; its last mend has been proved on the bare simulation only.
- **The runway's end on the Iris Xe laptop** is the phone level's take-off in `tools/qa_game.mjs`: the nose never comes up. Likely (inferred, not observed): the laptop's motion sensor hands the steering to tilt, so the tool's drags only look round. The tool would have to send a tilt or switch the sensors off first, as `tools/qa_panel.mjs` does; until then that run will probably keep failing there.
- **Banked past about 105 degrees with the aim above the horizon, the aircraft holds itself inverted** at about -2.2 g instead of rolling upright: from a 20 degree dive at 212 m/s it loses about 275 m, against 81 with wings level. Found on the bare simulation; not shown to be met in ordinary play. A fix would go in the `bodyAim` block of `control.js`; it changes handling, so it wants its own tests and a decision.
- The gauge after a refused file has not been looked at in a browser. FLY AGAIN on the phone shows the crash for a frame or two. A sortie begun far from the runway shows coarse ground for about a second.
- Proposals nobody has approved: MAIN MENU, SENSITIVITY, HIGH DETAIL, LOW DETAIL, the phone's RESUME, and LAUNCH INHIBITED for a bomb on the ground.
- For the owner's eye: the runway is drier at rolling speed, the flame from behind, dark ramp and cloud skies, the ends of the bays, and whether the green shallows belong on every sandy coast.
- The tunnel under Fort Regent is built on `feat/tunnel`, not merged or live. Its mouths are estimates: a photograph of either would settle the facing and the arch. Outside the harbour, 297 street lamps still stand over 0.35 m above the drawn ground (9.6 m at the most) and some cars up to 1.3 m, for the cause in `CLAUDE.md`, "Cars or street lamps hanging over a road".
- The range vehicle is still the old plain shape, and the Wyvern is not in the new game.
- A hit that cannot be foreseen stops the hit camera at once. `tools/test_fight.mjs` failed once in 14 runs on a Paveway's earth, cause not found.
- The test address: its real database, limits, schedule and take-down have not been tried on the account, the `key` command among them.

The older game. Its branches (`feat/typhoon`, `text/ui`, `feat/hit-camera`, `feat/wyvern`, `feat/play-quality`, `feat/jersey-models`, `look`) are not pushed; what each holds and still owes is in `docs/notes/state-history.md`. They matter only if it stays live. Whatever happens to it:

- **A licence file** for all but the Typhoon model is still open. On the model: "i have rules its fine on the model" (11 November 2026).
- `out/2026-12-20-handover.md` in the main checkout says what was saved there and on `saved/2026-12-20/*`. This repository is public: read those branches before pushing any.
- Before the first push of `feat/play-quality`: the message of `4881cca` says the Wyvern "stalls at the speeds in the pilot's notes", which is wrong.
- The audit's open decisions (R13, R15, R16, R20, R30, R33 to R38, R40) are in `out/2026-11-28-audit.md` in the main checkout.

## Next action

The owner's list at the top. Then the steps in `MAINTENANCE.md`, "The rebuilt game", starting with a sortie on the built files.

## Gotchas

- An instructor test must pass `{direction, active: true}`. With `active` false the ground law never
  rotates, and the aircraft runs off the runway at 85 m/s with crash `terrain` and `liftoff: null`
  while every physics check still passes. `tools/test_flight.mjs` line 228 is the pattern.
- Anything bound inside `if (touch) {}` in `src/main.js` does not exist on a desktop, where `touch`
  is null, and the failure is silent because the hidden select keeps working. Intro controls bind
  outside the block. The check is a headless click on a legend of `dist/index.html` followed by a
  read of the state; see the probe in `docs/notes/state-history.md`, under "Done (third pass ...)".
- The visual terrain samples `terrainHeight` per vertex, so a height edit in `src/shore.js` reaches
  both physics and the mesh. Baked meshes do not follow it: buildings and harbour geometry are
  authored from `assets/settlement.json` by `tools/model_settlement.py`, which is why the waterline
  fix also raised building bases there.
- Airport pavement is engine-built from `AIRPORT.pavement`; `THREE.ShapeUtils.triangulateShape`
  winds clockwise, so faces must be reversed or the surface back-face culls into the sky hole.
- A normal-blended transparent quad (the contact shadow) renders as a hard fill on a non-MSAA
  half-float post target; mobile post carries `samples: 2`.
- The design tokens live at bare `:root` inside the `/* touch:start */`..`/* touch:end */` region,
  which ships in both bundles; only the touch input surfaces stay gated on `body.touch`.
- Verify visual work by rendering the built bundle (`design\tools\qa\shot.mjs` or the cdp harness);
  SwiftShader exaggerates some artefacts. Full `file://` URLs keep a query string.
- A screen-space marker held in a fixed direction relative to the aircraft desyncs the moment the
  camera stops being the aircraft's own; project from the target's world position under the current
  camera. `tools/qa_hud_feedback.mjs` is the regression check.
- `tools/test_library.mjs` decodes packed vertices back to lat/lon against each landmark's real site.
- Node ESM on Windows: an import of an absolute path needs a `file:///E:/...` URL, or the loader
  fails with `Received protocol 'e:'`.
- `Flight.step` uses module-level scratch vectors (`_force`, `_torque` etc.) reused each call to cut
  GC churn. Safe only because step is never re-entrant. If step is ever made to call itself or run
  concurrently, that breaks; and `basis()` must keep returning fresh vectors (the camera and HUD
  hold them). A new physics change that shifts the takeoff/landing/turn numbers is the aliasing
  tell; the suite pins them exactly.
- The ocean shader is tier-gated by a compile-time `#define OCEAN_HI`, chosen at runtime from
  `this.tier`. Both bundles carry the same source (the tier is a runtime flag, not a build strip),
  so grepping the bundle for `OCEAN_HI` proves nothing; check
  `range.world.oceanMaterial.fragmentShader.includes('#define OCEAN_HI')` in a running page instead.
- The water's shoreline foam and shallow tint read a baked 512-texel signed coast-distance field
  (`shoreSample` over the island bounds) built once in `buildOcean`; it must use `LinearFilter`
  (39 m per texel) or the foam band steps.
- Any colour-grade or fog change must re-run both contrast gates (`tools/qa_touch.mjs` 27-cell and
  `--intro`), because the HUD stands on the bare frame and the touch layer only just clears 4.5:1.
- **Joined on `feat/second-round`:** `feat/breakwater-root` and, at 5am on 31 December, `feat/ground` (`ff019fe`), and at 6:25am `feat/strike` (`fda67b6`, reviewed and mended; its only conflict was in CLAUDE.md). At 6:45am `feat/tour-orbits` (`d3240a6`) joined too, cleanly: `db4a77b`. Being built: the tour in the menu, `feat/tour-menu` in `island-tour`, spec `docs/specs/2026-12-31-tour-in-menu.md`, script `range/out/2026-12-30-round/menu.js`, run wf_1cd4fdf8-c39 (task wsphlu1ft). The whole chain and both sorties run on `db4a77b` meanwhile (oracle 1231-064345-1c16, 1231-064350-ebd7, 1231-064354-a7eb). Eleven quick tests pass on the join; the whole chain and the page checks wait for the last join.
- **Checked on the join, `db4a77b` (31 December, 7am):** whole chain 652 PASS (`1231-064345-1c16`); desktop sortie 66 PASS, take-off stop NOT JUDGED (`1231-064350-ebd7`); phone sortie 62 PASS and one FAIL on the HP laptop, `strafe-hind "turning in: not in 90 s"` (`1231-064354-a7eb`), which passed alone on BaseBee and on the HP (`1231-070522-1ada`, `1231-070527-3ace`).
- **Frame times, joined beside live, GTX 1660, 11 cold starts of each** (`1231-064512-2d57`, `1231-064518-3b21`, `1231-070558-4e80`): take-off medians equal (desktop 17.7 and 17.7 ms, phone level 34.3 and 33.5). Stops over 400 ms: 5 of 11 new, 3 of 11 live, with no long task in the page beside them: the old open one, not told apart by version. When the first ground tiles of the climb arrive both versions stop for 130 to 200 ms, at 12 s in the live one and at 17 s in the new. The live version's desktop runs "fail" only because the pilot now waits for the wheels to come up by themselves.
- **Left open by `feat/strike`:** a stop of 380 to 600 ms in the first take-off still fails `qa_sortie` on Miner1 (live has it too, before any bomb); one phone run did not get a lock on HIND in 150 s, unexplained, passed since; the one-degree margin for the mark following the aim, and holding the diamonds of bombs in the air at the picture's lower edge in dashes, are agents' choices for the owner to judge; frame times are not shown worse and not proved equal; the coaster stays still.
  Ground, open: one of six pretend thumbs lands the Typhoon by controller 88 in 100, under the 9 in 10 asked, mostly with the throttle never shut; settling back on the belly 2 to 3 s after take-off is still lost past the runway's end; buildings are not solid to a slide; `qa_game --tier phone` fails on the HP laptop only, whose own sensor probably turns the held picture (make it swallow sensor events as `qa_pad.mjs` does).
