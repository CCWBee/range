# The game goes into the rebuilt picture

## Why

The rebuilt picture (`rebuild/picture`) flies well and looks close to `concepts/`, but it is not a game: no weapons, enemies, HUD, menus, sound or
touch controls. The game has all of those, on `src/`. This round makes one playable page out of the two, on both levels.

Asked for by the owner, 24 December 2026: "this is meant to be an optamosed game that can run fine on desktop or mobile version that runs like 30 fps
on iPhone 15 pro max", and a hosted playtest once it plays. Everything below not in quotation marks is a working choice.

## The shape of it

**The game's shell drives the new picture as its renderer.** `src/main.js` keeps the 120 Hz `Sim`, input, pause, lost context, stop screens, touch layer
and `window.range`. The picture takes the place of `World`, `Aircraft`, the drawing half of `Effects`, and `Post`. Do not port the game into the
picture's thin loop: every fix and every `tools/qa_*.mjs` belongs to the shell.

First list what `src/main.js` and the modules it wires call on `World`, `Aircraft`, `Effects.draw`, `Post` and the cameras, and whether `Engagement`
and `Effects.step` run without a scene. That list is the seam. If it shows the default is wrong, say why in `rebuild/picture/PLAN.md` and take the better way.

The old renderer stays in the tree until the owner accepts the new game. `rebuild/picture/index.html` with its poses must keep working.

## Stage 1: join and seam (one agent, branch `rebuild/game`)

1. Merge `text/ui` (it contains `feat/hit-camera` and the polish fixes), then `feat/enemies`, then `rebuild/phone`. Expected conflicts: `CLAUDE.md`,
   `STATE.md` (keep both sides' facts), `tools/test_flight.mjs`, and `tools/test_typhoon.mjs`, which is two different tests under one name: keep both, under two names, both chained.
2. A clean text merge proves nothing about flight: the new Typhoon's moved nose contact now meets the other branch's control and airframe changes.
   Measure the pinned take-off figures again and say what moved and why; do not simply pick a side.
3. Build the seam: the page runs the real shell with the new picture, flies, pauses, restarts, loses and regains its context, and switches level. Parts not
   drawn yet get a stub with the final interface, so the builders after you each own their own files. Name the interface and the owner of each file in `PLAN.md`.
4. The frame loop is yours alone: `Sim.present` and `restore`, plus the phone plan's step 1 (`docs/specs/2026-12-24-phone-version.md`: even 30, drawing size that follows the work).
5. The Wyvern: leave the choice out of the new page for now if its model is not ready for this light, without breaking `src/`. Say so.

## Stage 2: two builders side by side, each in its own worktree from stage 1's head

**A. What is seen of the fight.** Gun, tracers, ASRAAM, Paveway, their smoke; bursts, fire, wrecks; the three enemies, the coaster and range vehicles; the hit camera.

- The new enemies are in `assets/enemies` (`docs/notes/enemies-method.md`). `src/loader.js` must learn their opacity, transparent, emissive and `.webp` keys, or the picture's own loader
  reads them, as `jet.js` does for the Typhoon. Paint, metal, glass and light go through the picture's shared materials and light, so they belong in the scene.
- `attachments.viewing.hit` gives the hit camera's distance: 16, 28 and 80 m. Take out the eight `bear_prop` assets in `src/engagement.js`.
  `tools/test_models.mjs` expects the old Tu-95's length. Parts that come off are marked `userData.breakaway`. Coarser levels start beyond 290, 500 and 1,400 m.
- The hit camera holds up to four seconds and follows the target. Asked for by the owner: "you can watch it explode and burn down". The Tu-95 hardly falls in that time: make it go sooner.
  Ground fires look like round balls: give them flame shape and smoke in this light.

**B. What the player reads, hears and touches.** HUD, target marks, start, pause and stop screens with Resume and Fly Again, settings, help, sound, touch and tilt controls, load gauge, start-failure box.

- The wording on `text/ui` is approved: move it, do not rewrite it. New wording goes in the report as a proposal. `docs/DESIGN.md` holds the register.
- The HUD must be readable over the new sky, the bright runway and inside cloud, at 1920x1080, 1440x810 and 844x390.
- The start screen shows the new picture behind it. The page says nothing about how it is made.

## Stage 3: join, then check by somebody who built none of it

## What it may cost

Before this round, GTX 1660, 95th percentile: take-off 15.6 to 17.3 ms, cloud about 15.0, hard flight 20.1. There is no room to spare. Each builder times
their parts on and off against stage 1's head in one job and reports the milliseconds. Take-off's spray (1.6 ms) and fire on the ground (0.9 ms) are the
first places to find room. The phone level is held to its plan's budget.

## Done means played

The node chain passes with nothing wired in, so it is needed and not enough. Acceptance is a browser job on the rebuilt page, on both levels, driving real
input through a whole sortie with no console error: start, take off, each weapon on each kind of target, the hit camera held and let go, a miss,
damage, a crash, Fly Again, pause and Resume, a lost context, landing. Keep it as a tool in `tools/`, with pictures at each step. It must fail on a build where a weapon does not fire.

## Left alone

The runway water (the owner is being asked), the light, the sky and clouds, except where a new part must meet them.
