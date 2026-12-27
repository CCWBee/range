# Frame times by phase, with the raw frames kept

27 December 2026. Branch `qa/frame-times`, from `a029c4f`. A test tool only: nothing the game ships changes.

## Why

Work on the frame rate is now to be steered by the worst real phases, and above all by the 75th and 99th percentile frame times, not by the average rate. The present play test (`_versions/refute.mjs --do play`, untracked) stages nine views, keeps five numbers for each and throws the frames away, so a new question means a new run. In its last run (`1227-184450-2c59`, GTX 1660, two rounds of the new version) 110 of 234 frames over 22 ms fell in take-off, 36 in smoke and 35 in the turn. That is a first target and not a verdict on a flight.

## What to build

New files only. Do not edit any tracked file except the line that lists the tests in the chain, if there is one, and the tools list in `CLAUDE.md` (one line). Another agent is working on `src/`, `rebuild/`, `tools/probe_size.mjs`, `tools/qa_fight.mjs`, `tools/test_pace.mjs`, `tools/test_loading.mjs`, `STATE.md` and `docs/notes/`.

1. **`tools/frame_log.mjs`**: the sums, pure, with no page and no browser. Raw frames in, rows out.
2. **`tools/play_frames.mjs`**: a browser job that flies the sortie of `tools/qa_sortie.mjs` and keeps every frame. Reuse `openGame`, `Pilot` and `pageCockpit` as they are.
3. **`tools/test_frame_log.mjs`**: tests of the sums on made-up frames.

### Recording

- In the page, on every drawn frame, into typed arrays made ready before ENTER: time since ENTER, gap from the draw before, drawing scale (`renderer.getPixelRatio()`), phase number, and flags: weapon view on (`followingMunition`), looking back, paused, on the ground, turning hard (rate of turn of the velocity over 8 degrees a second), and whether every cloud ray is walked where the version has that. Count draws, not animation frames: the phone draws on every second refresh by design. Also keep the time from opening the page to ENTER being ready, and from ENTER to the first frame that answers a control.
- No console output, no allocation and no call to the browser per frame. The arrays are read out once at the end.
- **The test must not make its own stops.** `Page.captureScreenshot` holds the page up, and the sortie takes many. Give the cockpit a wrapped `g.send` that answers `Page.captureScreenshot` without taking one. The pilot reads the game every 30 to 40 ms through the browser: measure what one read costs in the page, print it, and say so in the header.
- Frames while paused, while the page is hidden, or while the graphics context is lost are kept, flagged and left out of the sums.

### Phases

Named in the report, in this order: start (opening the page to the first frame that answers a control), take-off, climb, gun, bomb, missile, weapon view, look back, turn, landing, second take-off after FLY AGAIN. A frame belongs to one stage of the sortie; weapon view, look back and turn are cut out by the flags and also counted across the whole flight. Hold the look-back key for three seconds once in the climb and once near the town: the pilot does not do this now, so the tool sends the key itself.

- **First use against sustained**: for take-off, gun, bomb, missile, explosion and weapon view, the first two seconds after the first use are a row of their own, beside the rest.
- **Cold against warm**: cold is a new browser profile. Warm is the same page opened again in the same browser, with its shaders kept. The local server sends `no-store`, so files are fetched again both times; say so in the output. FLY AGAIN is a third case, with everything already on the card.
- **Fixed against free drawing scale**: `--size 1` adds `&size=1`; without it the scale is left free. Print the scale actually seen, weighted by time. Where two versions differ by more than .02 in a phase, print `NOT LIKE FOR LIKE` in that row and give no verdict.

### Sums, for every row

- 50th, 75th, 95th and 99th percentile in ms, number of frames, frames over 22 ms, the worst, and how many over 33, 50 and 100 ms.
- **Fewer than 300 frames: no 99th percentile.** Print the five longest in its place, and the number of frames.
- **Budget** is the time the version means to leave between draws: one refresh on the desktop, two on the phone at thirty a second (read from `range.pace` where there is one). The refresh is measured before ENTER.
- **Time lost, corrected at 7:45pm.** The first wording counted only frames of one and a half budgets or more. That was the spec's mistake: a minute of 24 ms frames at 60 a second came out as nothing lost and a minute of 25 ms frames as 20 s, so a phase that is always a little slow vanished from the ranking. Three sums now, each named in the output, in ms a minute of the phase and in ms in all:
  - **Behind**: time lost by being slow. Cut each unbroken stretch of the phase into windows of one second; in each, add up gap less budget over every frame that is not a stop, and count the window only where the sum is above nothing. Early and late frames cancel inside a window.
  - **Stops**: a frame of two and a half budgets or more that is also at least twice the middle gap of its own window. Its gap less the budget goes here and nowhere else.
  - **Hitch excess**: the old sum, kept under that name. It counts hitches and is never the ranking.
  - Print beside them the whole deficit, the phase's time less its budgets and never below nothing, as a check on the sums.
- The first table is ranked by behind and stops together, with the two shown apart. The second is ranked by the longest stop. The verdict between two versions uses the 75th, the 99th, and behind and stops together, not hitch excess.
- Jitter leaves a little behind (about 0.1 s a minute at 1 ms either way, 0.4 s at 4 ms), so a small figure is not a finding. Say so in the output.
- The tests hold these, each a minute of play, in ms as hitch excess / whole deficit / behind / stops. At a budget of 16.7: constant 20, 0/10000/10000/0; constant 24, 0/18333/18333/0; constant 25, 20000/20000/20000/0; 8.3 and 25 in turns, 15000/0/0/0; on time with one stop of 800, 783/783/0/783; constant 24 with one stop of 800, 783/19109/18326/783. At a budget of 33.3: constant 33.3, all 0; constant 48, 0/18333/18333/0; constant 50, 20000/20000/20000/0. The tests for constant 24 and 48 must be shown failing on the first version of the sums.
- Two tables: old and new side by side where both ran, with whether every pair leans the same way. Two pairs leaning one way is a lead, not proof: print the number of pairs.

### Running

`node tools/play_frames.mjs --out DIR [--tier desktop|phone] [--over DIR] [--pairs 2] [--size 1] [--starts cold,warm] [--parts ...] [--card "GTX 1660"] [--why]`

- Old and new take turns, in the opposite order every second pair. `--card` refuses any other card, as `openGame` already does, with exit 3.
- Raw frames go to `DIR/frames-<version>-<pair>-<start>.json.gz`, written after each run, so that a job cut short keeps what it has. `--sum DIR` makes the tables again from those files with no browser.
- `--why` adds the causes: long tasks, calls to the graphics card over 8 ms, files arriving, sound starting, on the same clock, listed beside the thirty longest gaps. It has a cost of its own, so its frame times are printed as `NOT A TIMING`. Take the watcher from `tools/probe_takeoff.mjs`.
- The default parts must fly one version in about four minutes: take-off, one bomb, one gun run, one missile, crash, FLY AGAIN, landing. Print how long each run took.
- A check that is failed by the pilot is printed as it is by the sortie, and the frames up to there are kept.
- The physical phone is a separate thing: every line from the phone level says `phone level on <card>, not a phone`.

## Done when

- The tests pass, and fail when a sum is broken on purpose: jitter alone gives no hitch excess and next to nothing behind; a single 800 ms stop gives one worst frame and the right stops; a phase of 120 frames gives no 99th; paused frames change nothing; a phone drawing evenly every 33.3 ms loses nothing; two versions at different scales give no verdict.
- One run on each level through the compute oracle, with no `--card`, proves that it flies and records. These are proofs that the tool works: their times are never reported as findings. One go each; if a go fails, find out why before sending another.
- The 800 ms stop is also proved in the page: a stop of known length put in through `rewrite` in take-off comes out in the right phase, at its length within 20 ms.
- `tools/test_words.mjs` passes: no names, machines, paths, quotes or dates in the tools.
- **No timed comparison is run as part of this.** That is one job at the next normal pass, after the speed work has been joined.

## The clock's own slack (added after the check)

A headless browser keeps time by a timer, not a screen: with nothing drawn it was counted at 17.6 to 18.0 ms on three cards, never 16.7, and a little slower
under the old version than the new. Working choice: every run of a job shares the middle count for its budget; a lean in time lost must hold by the least count and by the most;
a lean in a frame time must be more than the two are apart; otherwise it is "too close to call". Counts more than 5 per cent apart are not one screen, and time lost gets no verdict.
Absolute rates from these runs are therefore a few per cent below what a real 60 Hz screen would show at best.
