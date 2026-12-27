# STATE history

The dated notes STATE.md carried from 6 to 10 September 2026, moved here verbatim on 10 September when STATE.md went back to its four headings.

# STATE

## 10 September 2026: the mobile tilt-to-fly version

Where it stands: built, tested and bundled (spec `docs/specs/2026-09-10-range-mobile.md`, design
`docs/DESIGN.md`). `src/touch.js` plus hooks in input, main, hud, world and post; the tilt is the
aim (azimuth relative to the path, elevation absolute above the horizon), a throttle slider, GUN,
PAVEWAY and one SEEKER button that reads FIRE on lock; gear, brakes and the laser are automatic.
`tools/test_touch.mjs` is chained from `test_flight.mjs` (48 PASS lines across the three suites).
`python tools/build.py` writes `dist/index.html` (37.2 MB, height grid now int16) and
`dist/mobile.html` (12.5 MB: 25 of 87 settlement chunks, thinned roads and land cover, smaller
textures, no heritage skin); the desktop page sends phones to the mobile one. The mobile tier draws
941k triangles at the cloud pose (from 2.7 M) with a stride-2 terrain, fewer trees and less
clutter. Headless frames: `screenshots/touch.png` (desktop bundle, `?touch=1`) and
`screenshots/touch-mobile.png` (the mobile bundle). Pages deploys on push, so
https://ccwbee.github.io/range/mobile.html carries it once the workflow has run.

Open threads: the one check only a phone can make. Open the Pages URL on the phone, grant motion,
hold it sideways: right edge down turns right, a pull climbs, the top of the slider lights reheat,
PAVEWAY drops with the laser message, SEEKER turns to FIRE on the MiG and launches. The feel lives
in the constants at the top of `src/touch.js` (deadzones, tilt limits, azimuth and elevation
ranges, smoothing). Frame rate on a phone is unmeasured, and desktop fps is still unmeasured in
Brave.

Next action: the phone check above, then adjust the tilt constants to taste. Correction to the
notes below: git shows those changes committed (`1078f46`, `fab715a`), pushed, and live at
https://ccwbee.github.io/range/ (the repository is public and Pages deploys on every push).

## 9 September 2026 skin and publishing update

The RAF FBX is integrated with its supplied 2048px grey atlas and bump map. The heritage
skin is selectable and now includes the upper fuselage and canards. Its generated source is
1254px; the generator did not deliver a genuine upscale. Both variants share the original UVs.
The updated heritage skin was inspected on the model in a Blender render.

GitHub Pages creation returned HTTP 422: the current plan does not support Pages for this
private repository. The prepared workflow deploys only when repository variable PAGES_ENABLED
is true. Visibility remains private pending the user's decision. The earlier status notes below
are retained as history; browser visual, listening and hardware FPS checks remain outstanding.

## 9 September 2026 update

Canonical project: `E:\claude-projects\range`, based on `8299af9`. The existing remote is
`https://github.com/CCWBee/range.git`. This refinement remains uncommitted and unpushed.

Jersey elevation and 795 OpenStreetMap main-road sections are bundled offline. The airport centre
and runway bearing follow the NATS EGJJ chart; the longer runway and military buildings remain
adapted for gameplay. Blender now contains the terrain and 354 disjoint pavement cells. The
previous scene is preserved under `_archive/RANGE-before-jersey-20260909-085410.blend`.

Controls now use I for help, U for the instructor and held Z for smooth zoom. World markers and
the steering circle project after the camera update on every frame. Direct pitch takes priority;
roll tuning is unchanged. Missiles use a moving-target proximity check, and destroyed aircraft
retain momentum with continued fire and smoke. Gun audio uses one loop per sustained burst.

Both `node tools/test_flight.mjs` and `node tools/test_engagement.mjs` passed with exit code 0.
`python tools/build.py` passed with exit code 0: 13,817,117 bytes, `networkAssets: 0`.
The ramp and help panel rendered before the final airport/roads export. Browser access then
became unavailable. Final in-flight visual checks, flicker verification, audio listening and
hardware FPS measurement remain open. No trustworthy FPS claim applies to this build.
The replacement aircraft reference has not been supplied, so the current jet remains in use.

The subsequent settlement pass adds 10,184 building footprints and 43 piers, breakwaters and
groynes from OpenStreetMap. Heights are estimated where absent, so these are simplified buildings,
not photogrammetry. Blender merges them into 88 spatial chunks; the library has 142 assets.
The harbour geometry was inspected in a Blender render. The browser result and frame rate remain
unverified. The offline bundle is approximately 30.4 MB after this addition. Source footprints and
licence attribution are in `assets/settlement.json`; conversion scripts are `tools/build_settlement.py`
and `tools/model_settlement.py`. These additions also remain uncommitted and unpushed.

The coastline smoothing pass doubles the terrain grid to 513 by 513 samples at 39.0625 m
spacing. Bilinear source sampling and one light separable smoothing pass reduce stepped coast
edges and slopes. Rendering and collision use the same elevation data; Blender terrain has
smooth normals, and settlement geometry was rebuilt against the updated ground. The harbour
geometry was checked in `_archive/jersey-harbour-smoothed.png` in the original Codex folder.
`node tools/test_flight.mjs` passed all flight and engagement checks with exit code 0.
`python tools/build.py` passed with exit code 0: 32,763,940 bytes, `networkAssets: 0`.
Browser control remains unavailable, so final in-game appearance and hardware FPS remain
unverified. These changes remain uncommitted and unpushed.

The notes below describe the earlier build and are retained as history.

## Where it stands

6 September 2026. Baseline `9daab90` is the demo as the Codex session left it: flying, 144 fps at
1080p, five staged screenshots, single-file bundle. The v2 spec (`docs/specs/2026-09-06-range-v2.md`)
is written: rigid-body flight model with FCS and wheel contacts, mouse-aim instructor, textured
aircraft with separate moving parts, grounded scene with clutter and lights, modular renderer.

## Open threads

- All three streams are in and committed. Physics and instructor: 29 assertions pass
  (`node tools/test_flight.mjs`). Blender assets: 50 assets, version 2 binary library, terrain
  matches the physics to 1e-6. Renderer: 10 src modules, single-file bundle 12.8 MB, no network
  assets. Notes in `docs/notes/stream-p.md`, `stream-b.md`, `stream-r.md`.
- Five staged frames render clean (no pause overlay, gear correct per stage) and read against the
  concepts: skinned Typhoon with roundels and nav lights, lit airfield, reheat plumes, wheel spray,
  a cloud deck at the break, range pads with a falling bomb, a lit threshold on landing.
- Triangles 260k to 411k per stage, far under budget. Real fps NOT measured this build: headless is
  software-rendered, and the Brave extension was disconnected. This is the one outstanding check.

## Next action

Measure fps in Brave: reconnect the Claude-in-Chrome extension (restart Chrome if needed), open
`http://127.0.0.1:8099/dist/index.html` (serve with `python -m http.server 8099` in the project),
and run `window.range.stage('cloud'); window.range.benchmark(240)` then
`window.range.stress(true); window.range.benchmark(240)` for the headroom number. Optionally a
build-review-fix pass over the integrated tree; and place the remaining spec 4.3 scenery counts
(PAPI, approach bars) if a closer look wants them. The old Codex folder mirror is refreshed with
`python tools/sync_codex.py`.

## Gotchas

---

Moved here verbatim from `STATE.md` on 31 October 2026, when STATE.md went back to its four headings. The first block is the old "Where it stands" text (22 September 2026 and earlier); the sections after it are the Done, Earlier passes and Backlog sections as they stood.

### Old "Where it stands" (22 September 2026)

22 September 2026. RANGE is live at https://range.charlesbee.org through the `range-charlesbee`
proxy Worker (`deploy/worker/`, `MAINTENANCE.md`) and listed on the charlesbee.org hub. A pass on UI
consistency, the random black screens, performance, a loading screen and the audit's polish list is
committed and pushed to `master` (everything from `2412d91` to the commit carrying this file; detail
under "Done (22 September pass)"). An earlier hosting note here called nine modified files
unrecorded and not live: they were Codex's 17 September work, verified and committed as `2412d91`.

Verification: `node tools/test_flight.mjs` all pass; before the rule change, headless `qa_ui`,
`qa_black_frames` (desktop), `qa_pause_menu`, `qa_fleet` and all three contrast gates (27 cells, 480
boxes; intro 48; Wyvern intro 18; 0 failures) passed; since then verification is in Brave
(OPERATING_RULES, 22 September 2026), where `tools/check_polish.js` passes on both bundles with no
console errors. Not run to completion: `qa_hud_feedback` and the phone `qa_black_frames` (their last
headless runs failed to start Chrome under a saturated CPU); run them if Charles asks for the
headless harnesses.

Done 23 September, pushed with this file: (1) the favicon (`5b71e15`): the traced planform, flat
backlit orange `#FF9A1F` on flat HUD green `#2A9A14`, on the 32 unit, radius 6 construction of
Charles's other site favicons; the tool now rasterises with Pillow, no headless Chrome. (2) The sea's
lattice ("water tiling", brief `docs/specs/2026-09-23-water-tiling.md`): the two axis-aligned sines
are replaced by a directional spectrum of plane waves (10 desktop, 6 phone) with per-wave
anisotropic footprint fades, per-wave patch envelopes and crest bending from integer-hash gradient
noise, gradient-noise foam, and cat's-paw roughness on the desktop. Chosen by a design panel (run
`wf_ad44ed3c-8b4`: three Opus proposals, a gpt-5.6-sol one, two judges; the look judge's synthesis,
built on the directional spectrum). Verified in Brave at the fixed poses of `tools/check_water.js`
on both tiers, before and after in `_archive/water-qa/`: no lattice at 80, 350 or 1,000 m or on the
coastal pass, the glitter track intact and breaking into sparkle, both programs linked with empty
logs and no console errors. Then, at Charles's word that the phone "needs to run", the phone path
went lean: four randomly oriented waves, value-noise envelopes, no crest bending, no foam. Timed in
Brave as a full-screen 1080p sea pass on the RTX (median of 11 interleaved rounds): old sines 0.038
ms, the first spectrum 0.073 ms, lean 0.050 ms; four fixed waves with no patch field cost 0.038 ms but
brought back long regular bands (`_archive/water-qa/rejected-bare-*`), so the patch field stays.

Next action: an on-device phone check of the live build (`range.bootTimes` in the console: a
`compileWait` above 0 and a small `firstFrame` mean the parallel-compile path ran, which nothing
here could exercise), then the older "Deferred" list under the 17 September pass.

17 September 2026. A performance, correctness, water and visual polish pass landed on top of
`0f09752`, seven commits, all verified and pushed (see "Done (polish pass)"). It was guided by a
read-only audit fan-out (run `wf_f0887a38-50f`; the simplify dimension failed on an Opus content
filter false positive, so simplification was done by hand). Overview and per-feature renders are in
`_archive/polish-qa/` (gitignored).

## Done (22 September pass)

Charles asked for UI consistency across both tiers in the Liquid Glass plus cockpit
"military-spec" language (anchored on the phone throttle quadrant and weapon caps), switches that
toggle on a tap, performance, a fix for random black screens, an orange windsock, and then a
loading screen because the page sat frozen while it loaded.

1. **Codex's 17 September work (`2412d91`)**, verified and committed: the Wyvern at 100 % with no
   reheat, a bounded bomb predictor hidden on the Wyvern, the water depth channel, hedge lines, the
   meadow and farmland split, island-wide clutter, town lights sampled from real buildings. Codex
   also toned my turquoise shallow-water shelf down to a depth-gated teal; left as found, a taste
   call for Charles.
2. **Black frames (`887429d`).** Root cause: the adaptive resolution resized the canvas after the
   draw, which clears the drawing buffer, so the compositor showed an empty frame whenever the ratio
   stepped. `tick()` resizes first, with hysteresis. WebGL context loss is handled (status line,
   the PMREM environment rebuilt, post targets resized, a RELOAD cap after 5 s). The post chain
   scrubs NaN and Inf, and the sky, terrain and camera have their NaN sources guarded. A start-up
   failure shows a panel with RELOAD instead of a dead ENTER. The FPS readout shows only with
   `?fps=1` or in the map camera. Harness: `tools/qa_black_frames.mjs`.
3. **One cockpit UI on both tiers (`887429d`).** Barlow Condensed on the desktop too; `--ink-2`
   and `--ink-3` colour tokens instead of opacity steps; the stop screens' control is a `.key` cap
   (the pause cap reads CHANGE AIRCRAFT); the failure box is the panel material; the HUD halo on
   both tiers; desktop type sizes stepped up for the condensed face. Switches toggle on a tap and
   still follow a drag past 6 px. The windsock is orange (`tools/model_range.py` and a material
   swap in `world.js`). Harness: `tools/qa_ui.mjs`. Contrast gates: 27 cells (480 boxes), intro
   (48) and Wyvern intro (18), 0 failures.
4. **Hosting (`8b4ff86`, `0aa9b19`, `05c502a`)**, from the charlesbee.org session: the Worker
   forwards `If-None-Match` and `If-Modified-Since`, so a revisit is a 304. It forwarded `Range` too
   until `05c502a`: GitHub cut the range from its gzip stream and a resumed download got compressed
   bytes under a wrong total. MAINTENANCE.md describes it.
5. **Performance.** Exact terrain-query cuts: a bounding box ahead of the pavement tests, numeric
   shore bucket keys with a shared result, and `MAX_GROUND` (the highest ground anywhere) letting
   `clearSight` and `bombStep` skip samples above it. A guided bomb prediction, run ten times a
   second for the whole sortie, is about four times faster (53.7 to 16.9 ms, then 30.9 to 7.3 ms
   in Node) with identical impact points over 300 guided and 300 unguided drops; terrain and ground
   heights are identical to `ac51c8a` at 600,000 points. The water depth bake reuses its shore
   sample (identical bytes, twice as fast). On the phone: a cheaper sky shader (`SKY_LO`), sprite
   noise from three of the fbm's five octaves (`SPRITE_LO`; two taps of unrotated value noise were
   tried first and drew the lattice as visible squares, `_archive/ui-qa/mobile-smoke.png`), half the cloud sprites, fully transparent cloud fragments discarded, one sun
   at 1.5 instead of a shadowed and an unshadowed copy, one blast light, no tree shadow pass. Both
   tiers: idle sprite pools neither draw nor upload, the canvas has no depth or stencil buffer, the
   terrain roughness reuses the wet term instead of a second fbm.
6. **Loading screen.** A load gauge (`#loading`, registered in `docs/DESIGN.md`): the switch slot's
   material with a metal bar and a stage legend. The library and textures now arrive as classic
   data scripts ahead of the module (`tools/build.py`), so the download moves the gauge and decodes
   a slice at a time; the island builds in stages with a frame between them; textures upload and
   every shader compiles (hidden sprite pools included) before ENTER lights, and the first frame is
   drawn behind the full gauge. Measured with `tools/qa_boot.mjs` (headless, SwiftShader, a loaded
   machine): the longest freeze went from 6.9 s to 3.0 s on the desktop and from 8.2 s to 2.9 s on
   the four-times-throttled phone, and nothing blocks after ENTER any more (it was 4.6 s and 3.5 s).
   In a hidden tab the boot runs straight through (compile 0.45 s where the first version took
   63 s). `range.bootTimes` holds each phase for a real-device check.

## Done (22 September, polish from the audit)

From the read-only audit (run `wf_132e2bd8-6ae`, its `audit:polish` agent), in `150cf49`: target
labels that give way instead of piling up, with the distance under the object; directions from the
nose in words and kilometres; the Wyvern's own hints, rotation speed from its stall speed (about
215 km/h) and no designator; reloads shown in place on the weapons line; notices in capitals that fit
the tier (`HOLD U TO FOLLOW`, `HOLD THE CAP TO FOLLOW`); one crash instruction; Tab and Space free
off the flight; air-target names in capitals; no crater on water and wrecks that sink at sea; a
polygon offset on the runway markings; town lights off the walls, faded with distance; the Wyvern's
throttle ticks in tenths; the hint capped beside `#systems`; the intro switches unavailable until
ENTER lights. Not done from that list: a single `RANGE · 6` cluster label at distance (the greedy
give-way covers the overlap), and the under-700 px desktop layout of `#flightstate`.

## Done (polish pass, 17 September 2026)

Seven commits, `2067510` through `f09c0e2`, each verified before the next:

1. **Codex's steering/HUD/pause work (`2067510`), picked up and verified.** Banked and inverted
   mouse steering (`control.js` aims in body axes past ~80 degrees bank, with a rudder assist),
   HUD declutter (objective, INSTRUCTOR ON, LTD state and the heading readout removed), and a
   "Back to aircraft selection" pause button (`returnToMenu()` in `src/main.js`). It was left
   uncommitted; 67 PASS incl. a banked-pull convergence test, `tools/qa_pause_menu.mjs` green.
2. **Performance (`e65d7ee`).** Mobile stutter is heap churn, not draw calls. `Flight.step` reuses
   module scratch for its world force/torque accumulators and other non-retained temporaries (a
   7200-step cruise now allocates 5.25 MB, down from 7.92); `basis()` left alone. `hud.js`
   caches the target-marker terrain-occlusion ray at 10 Hz behind the on-screen test and reuses
   scratch, and the bomb predictor's loop cap drops 2400 to 1200. `effects.js` lifts the
   gun-collision centres out of the per-shot loop and hoists the smoke-drift constant. `world.js`
   precomputes the sun's shadow-snap basis. Numbers identical across 69 PASS. Bench:
   `scratchpad/perf_bench.mjs` (not in repo).
3. **Sea walls with land behind them (`3c3b90f`).** `shore.js` classified the coast side from the
   single nearest segment, which flips at concave corners and harbour mouths and raised land on the
   seaward side; it now averages neighbour segment normals at a shared vertex. The inland ramp is
   capped below the wall coping so terrain no longer climbs over walls. Missed air-to-air missiles
   now detonate at the sea surface. New `tools/test_shore.mjs` (chained): raise never exceeds the
   coping over 15,120 samples; across 1,385 corners the sides classify oppositely 96% with 1%
   seaward wrongly raised.
4. **Water (`15b0913`).** Tier-gated via a compile-time `OCEAN_HI` define (verified in on desktop,
   out on mobile at runtime). Sun specular glint (both tiers, sharper on desktop), desktop cloud
   reflection (skyColour), a baked 512-texel signed coast-distance field for a shallow turquoise
   shelf (both tiers) and a desktop breaker, extra desktop wave octaves, and the whole-sea wake fbm
   short-circuited to the strip behind the aircraft.
5. **Dusk mood and life (`97ddb65`).** A dusk split-tone colour grade (warm shadows/mids, cool
   highlights) replacing the flat cool tint, warmed fog, emissive lit windows (a hashed third,
   distance-faded), and Jersey pink-granite retint of the landmark and cliff granite. Grade is
   contrast-gated: the 27-cell touch matrix (480 boxes) and intro cells (48 boxes) both 0 failures.
6. **Simplification (`f09c0e2`).** Removed the dead `billboard` placement option and the unused
   `this.billboards`; the dead coast-surf/coastX path was dropped from the ocean shader in `15b0913`.

Verification across the pass: `node tools/test_flight.mjs` 69 PASS; both tiers build (desktop
29.6 MB, mobile 11.1 MB, 0 network assets); `tools/qa_fleet.mjs`, `tools/qa_hud_feedback.mjs`,
`tools/qa_pause_menu.mjs` green; both contrast gates 0 failures; renders in `_archive/polish-qa/`.

**Deferred (named, not done):** field/hedge boundary lines and a meadow vs farmland colour split
(shader, both tiers, safe next wins); spreading ground clutter and gorse beyond the airfield disc
(the `y < -1.5` gate bars the lowlands and the radius is 1800 m; needs an island-wide LANDCOVER-keyed
pass); relocating the town-light billboards to settlement centroids for twinkle from altitude;
Noirmont and Fort Henry geometry and the St Ouen wall re-placement onto the coastline (all Blender +
the LFS blend); a proper simplification sweep (the audit agent for it was blocked, so re-run it on a
non-Opus model).

## Earlier passes

12 September 2026. Three passes had landed since `85a1c7b`:

- `5a50c37` (11 Sep): the polish pass: airport chrome-mirror, the mobile black square, desktop UI on
  the mobile Liquid Glass system, the intro copy. Detail under "Done (first pass)".
- `5b320b3` (11 Sep): metric HUD, kill confirmation with a chime, the munition-view tracking fix,
  St Catherine's Breakwater and the Mont Orgueil pivot. Detail under "Done (second pass)".
- The third pass (12 Sep, this commit): Codex's expansion from Charles's own brief to it (a Tu-95, a
  roving Hind, respawning targets, a Wyvern with 16 RP-3 and a torpedo, plainer intro copy, the
  waterline, the breakwater root, St Ouen's beach, sea walls, denser town). Codex's session ended
  mid-verification with its Wyvern test failing and the aircraft picker shipped as a native
  dropdown; both were completed here, plus a desktop switch regression found on the way. Detail
  under "Done (third pass)". The live site is this commit once Pages deploys.

## Done (third pass, Codex from Charles's brief; completed, verified and pushed here)

1. **Practice traffic and respawns.** `src/traffic.js` holds three scripted routes: the MiG-15
   (hp 6), a Tu-95 Bear (hp 18, four nacelles with paired counter-rotating props) and a Mi-24 Hind
   (hp 8, low and slow, rotor and tail rotor animated). Air targets respawn 45 s after destruction
   with `<NAME> BACK ON THE RANGE`; any missile still holding a stale reference is cleared first.
   Ground and naval targets respawn after 60 s (wreck removed, ship back at its mooring). Verified:
   `tools/test_fleet.mjs` (three air targets, respawn restores hp, no re-acquire through a stale
   reference), renders `_archive/expansion-qa/bear.png` and `hind.png`.
2. **The Wyvern S.4 as a second aircraft.** `Aircraft.setType`, an `airframe` branch in
   `physics.js` (mass 9500 kg plus 850 for the torpedo, CD0 .035, propeller thrust
   `min(42 kN, 2.7 MW / V)`, no reheat term), four 20 mm cannon (400 rounds), sixteen RP-3 on the
   seeker key and cap (20 s reload), a Mk XVII torpedo on the centreline on the bomb key (drop low
   and level: water entry needs |Vy| under 48 m/s and V under 150 m/s, then a 21 m/s straight run
   that sinks a ship within 25 m). Modelled in `tools/model_fleet.py`: deep Python nose, bubble
   canopy, finlets, roundels, contra-rotating props, the torpedo's long horizontal air tail. The
   skin switch hides for it. Verified: `test_fleet.mjs` (take-off at 21.6 s to 431 m, IAS under
   220 m/s; sixteen rockets then reload; torpedo water entry, run and ship kill),
   `tools/qa_fleet.mjs` (rocket and torpedo release from the built bundle, zero console errors,
   renders `wyvern-side/front/below.png`).
3. **Shore and waterline.** `src/shore.js` buckets the OpenStreetMap coastline
   (`src/shore-data.js`, ODbL) and `shoreHeight` lifts mapped dry land within 250 m of the coast to
   at least 2.8 m above the sea and exposes mid-tide beach in the western and southern bays. It is
   applied inside `terrainHeight`, and `src/world.js` samples `terrainHeight` per vertex, so the
   physics and the visual mesh agree. `tools/model_shore.py` builds the `coastal_defences` asset:
   St Ouen's mapped walls (OSM tags `barrier=wall` + `wall=seawall`, which the old extractor missed)
   in granite, the St Aubin's and St Brelade's bay shore in concrete and granite, and a root apron so
   St Catherine's Breakwater meets the land. Building bases are now at least 2.9 m above the sea
   (`tools/model_settlement.py`), so nothing stands in the water, and the mobile tier keeps one
   town building in two in St Helier and St Aubin (was one in six). Verified: renders `ouen.png`
   (beach and wall), `aubin.png`, `helier.png`, `catherine.png` (the root touches the shore).
4. **Intro copy** is Charles's wording: "Fly around Jersey. See the sights. Blow up the targets."
   (short: "Fly around, see Jersey, blow up the targets."). Meta description to match.
5. **Completed here, after Codex stopped:**
   - `test_fleet.mjs` failed (the Wyvern ran off the runway at 85 m/s, crash `terrain`, no
     rotation). Cause: the instructor's ground law rotates only for a live aim, and the test passed
     `{direction}` without `active:true`, unlike every other instructor test. Fixed the test, moved
     its result line onto the `PASS` pattern, chained it into `tools/test_flight.mjs` (62 PASS).
   - The aircraft picker was a native `<select>`, which Charles had already rejected for the skin.
     It is now the glass switch: one `.switch` primitive (`.switchLegend`, `.switchTrack`,
     `.switchKnob`, state class `on`) shared by `#aircraftSwitch` and `#skinSwitch`, the first legend
     68 px wide so the two slots stand in one column. Order: ENTER, aircraft, skin, placard.
   - **Desktop skin switch had been inert since `5a50c37`**: its legend, drag and keyboard bindings
     lived inside `if (touch) {}` in `src/main.js`, which is null on a desktop, so only the hidden
     select worked. One `bindSwitch` outside that block now serves both switches on both tiers.
     Verified by a headless probe on `dist/index.html` with no touch layer: clicking each legend
     changes `range.aircraft.type` and the skin state, aria-checked and the `on` class follow, the
     skin row hides for the Wyvern and returns, zero console errors.

**Retraction of the second-pass flag.** The HUD's "IR MISSILE" / "MISSILE" / "HEAT LOCK" wording was
not an unrequested change: Charles asked Codex to "rename amraam to sidewinder or something a
normie will understand". Codex chose the generic word over "Sidewinder". Only open if Charles wants
the word "Sidewinder" specifically.

Numbers: `node tools/test_flight.mjs` 62 PASS; `python tools/build.py` desktop 29.5 MB, mobile
10.9 MB (were 28.7 and 9.24; the fleet meshes and the coastline data); `tools/qa_touch.mjs --intro`
six cells (two skins) 0 contrast failures, plus three Wyvern cells 0 failures.

## Done (second pass, `5b320b3`)

1. **HUD units to metric.** km/h, metres above mean sea level, m/s. Hints converted.
2. **Kill confirmation.** `#killConfirmation`, white over a slightly larger red outline, top
   centre, AIR/GROUND/NAVAL TARGET DESTROYED! for 2.4 s, queued; a short metallic chime
   (`audio.confirmKill()`) through the mute control. Fires from `Effects.destroyTarget` and
   `Engagement.hitAir`.
3. **Munition-view tracking bug fixed.** `#seekerHead` was projected from a direction fixed to the
   aircraft nose; it now projects the tracked contact's world position under the current camera,
   and the aircraft-relative instruments hide in a detached view. `tools/qa_hud_feedback.mjs`
   asserts sub-pixel agreement through eight camera poses following a live missile and bomb.
4. **East coast.** St Catherine's Breakwater (`landmark_6`), Mont Orgueil's vertical placement,
   `gorey_rock` / `gorey_granite` / `catherine_masonry` materials; `tools/test_library.mjs` decodes
   the packed vertices to lat/lon and checks each sits on its real site.

## Done (first pass, `5a50c37`)

1. **Airport chrome-mirror.** The baked pavement asset left the 08 threshold with no triangles over
   the terrain discard; the pavement is now engine-built from `AIRPORT.pavement` in `world.js`.
2. **Mobile black square at the intro.** The contact shadow on a non-MSAA half-float post target;
   the mobile post target carries `samples: 2`. Mechanism not isolated; the sample count was the
   only variable that moved it. Confirm phone fps on-device.
3. **Desktop UI on the mobile Liquid Glass system**: glass ENTER cap, ink HUD with the token ramp,
   glass help panel, ink button legends, the shared stop veil, the glass skin switch.
4. **Intro copy** (since replaced by the third pass's wording).
5. Verified in-game the previous session's water wake, missile-launch FX, gear compression and
   settlement coverage.

## Backlog

- **Sea walls, character by section.** Charles described the Napoleonic and WW2 German walls as
  different and asked for references per section. What shipped is one battered profile per
  material (granite for the mapped St Ouen's walls, concrete for the St Aubin's promenade run);
  no per-section reference was consulted. Open.
- **Landmarks**: Noirmont absent, Fort Henry a slab, and `landmark_granite` still a flat grey-brown
  on the original landmark set (a quick retint in the `world.js` material hook; taste call).
- **Wyvern fidelity.** It borrows the Typhoon's aero coefficients, wing area and three-leg gear
  contact model (the tailwheel is visual only), so take-off and landing are not tuned to a
  tail-dragger; IAS tops out near 135 m/s (486 km/h; the real S.4 did 616). The HUD prints
  THROTTLE 112 % at the reheat gate, which a piston aircraft has no use for; cosmetic. Rockets kill
  through the explosion radius (18 m ground, 26 m ships) with no hp model.
- **Generic buildings, cliffs, harbour refinement** per the earlier audit; the gear/pylon/canopy
  Blender audit of the Typhoon.
- **On-device phone check** of everything since `85a1c7b`: the two stacked switches, the Wyvern's
  props and cockpit column (ROCKET and TORPEDO caps), swipe-to-look feel, frame cost.
- Owner decisions: a licence file; the Crown-copyright Typhoon question.

Blender launch when needed:
`"C:\Program Files\Blender Foundation\Blender 5.0\blender.exe" --python tools\start_blender.py`

28 November 2026: `game.js`, the v1 renderer the v2 spec retired, moved to `_archive/game-v1.js` (the folder is gitignored; that one file is tracked). With it went `legacyNaturalHeight`, the noise helpers and `coast()` in `physics.js`, the coast shader strip in `src/world.js`, and the rocks and groynes that stood along the retired sine coastline.

# STATE as it stood at `78ae024`, moved here on 27 December 2026

Word for word, in its own order, when the release and the frame rate pass were joined. Its headings that `STATE.md` still has say how things stand now; where the two differ, `STATE.md` is right.

### A review's five findings, put right

27 December 2026. All choices are the agent's, open to change.

- **Filling the day at the test address.** A record is taken only with the key in the test link, a repeated one is charged once, and an IPv6 household counts as one. A key was chosen over a limit for each network address, since that would have meant
  keeping the address for a day, which the playtest spec rules out. Anyone who has the link can still fill the day.
- **What the start screen says.** It names all that is sent, and that deleted records can be restored for up to 30 days. Errors from browser extensions are dropped, and whatever follows a `?` or `#`.
- **The map data** can be had from the credits page (`tools/map_data.mjs`), 8.3 MB, made with each build.
- **A page open over a release** stops asking for new ground after six missing files and says so (`rebuild/picture/refused.js`). In a browser, with every file taken away and five places flown to: 10 to 15 refused requests on the phone and 10 on the desktop, where a review counted
  510 and 760; a lost view then came back with its ground and none more.
- **The live page's cache time** is four hours, not ten minutes; `MAINTENANCE.md` now says so.

Checked: the node chain, 323 PASS (oracle `1227-010410-2ff1`); the release at all seven addresses with the credits and the download (`1227-010412-4c63`); the open page (`1227-012559-c052`); every file byte for byte from `wrangler dev`; the test
address's refusals, repeats, limits, sweep, notice, lost line (`1227-010414-9a7d`) and its key (`1227-014520-ac3d`); a phone sortie on the built files, 64 of 64 (`1227-012602-da95`). The build is `f71a2d921b48`.
**The desktop sortie failed one of 65** (`1227-012601-4f8e`): the short missile hold listed below, 3.42 s against 4, on the laptop at about 18 frames a second. It has not been run on a quick machine since.
Not run again: the whole recorded sortie and the recorder's cost, last done on `f26a11c`. Not tried: anything on the account, the `key` command among it.

Files of the picture and the shell that changed, for the passes on other branches: `rebuild/picture/refused.js`, one line each in `rebuild/picture/land.js` and `paving.js` where a refusal is noted (two places), a getter in `rebuild/game/view.js`, a line in `rebuild/game/credits.html`, and two places in `src/main.js`.

### The release of the rebuilt game, prepared and not live

Items 1, 2, 5 and 6 of `docs/specs/2026-12-26-release.md`, 26 December 2026. How it is built, released, checked and undone: `MAINTENANCE.md`, "The rebuilt game". Working choices, open to change: a Worker with static assets for the hosting, and
the wait before a refused tile or pavement page is asked for again (`rebuild/picture/refused.js`, used in `land.js` and `paving.js`; one missing tile used to be asked for 30 times a second and held the page at its loading screen).

- On `1230912`: the node chain, 312 PASS; the built page at all seven addresses with every request answered; one tile kept back is named and the page still opens; every file byte for byte from `wrangler dev`.
- Sorties on the built files, every request answered in all of them. Before the wait was added, phone and desktop passed. After it, on slower or busy machines: desktop 1 of 2 passed, phone 0 of 2. Each failure was one check: a 645 ms
  stop in the first take-off on a GTX 1660 (the open one below), and twice a missile hold read as 3.47 s against 4, on a laptop at about ten frames a second. **The short hold is not in earlier logs and is not explained.** Run the phone sortie again on a quick machine.

**Next:** the list at the top; then the steps in `MAINTENANCE.md`.

### The test address and its recorder, prepared and not live

Items 3 and 4 of `docs/specs/2026-12-26-release.md`, 26 December 2026. What it is, its limits and the commands: `MAINTENANCE.md`, "The test address and its recorder". All of it is the agent's working choice until the owner says yes.
Nothing under `src`, `rebuild/picture`, `rebuild/game` or `deploy/site` changed, and the live build is byte for byte what it was (`d5dbf5d7779c`) at that point.

- On `f26a11c`: the node chain, 319 PASS (oracle `1226-230948-5423`), and a phone sortie of 16.1 minutes against `wrangler dev` (`1226-230947-017d`): 25,054 pictures recorded against 25,059 seen apart from the recorder, over 190 windows;
  every shot, hit, kill, crash, take-off and landing matched. The sortie's own checks failed one of 64: a single 503 on `/record`, which `wrangler dev` does not list among the Worker's answers; it was sent again and nothing was missing.
- That machine was shared and throttled. Both watchers saw stops of up to 13.8 s in the flight, and one piece of the recorder's work took 45.2 ms (142.6 ms in all over 16 minutes). Neither is explained; on a laptop the longest was 0.5 ms.
- Cost: about 4 kB and 4 posts a minute; 3 microseconds a frame. With and without it, the time to draw differed by less than the noise, but the noise on that laptop is 3 to 15 ms.
- Refusals, the 30-day sweep, a page the browser ended, and the server gone and back: PASS (`1226-221438-030b`, `1226-225846-ac59`).
- Not tried: the real address, its database, limits, schedule and take-down, and a real iPhone.

**Next:** the list at the top; then the four commands in `MAINTENANCE.md`.

### The landmarks to their photographs, branch `notes/likeness`

27 December 2026, on `a2ef09b`. Brief: `docs/specs/2026-12-26-landmarks-likeness.md`. 21 places rebuilt from dossiers, both packs baked, not pushed. Choices, sizes and times: `rebuild/picture/PLAN.md`, "The landmarks' likeness".

- A review of the pictures found eleven faults and all have been worked on: Portelet's bay and islet, the paving look of bare rock, Mont Orgueil's hot spots, Noirmont's bank, the Hermitage, the castle's south face, La Corbière's shape and its far level, and the building before St Brelade's Tower. The timing one is recorded, not solved, and the Hermitage as it is now was not timed.
- The node chain passes on the packs and ground as committed (oracle `1227-094144-7eb1`, 311 PASS lines). Every changed place was photographed on both levels beside `a2ef09b`: `out/likeness/final-east.jpg`, `final-west.jpg`.
- **Times, GTX 1660.** Desktop: no view more than .25 ms slower, La Corbière over 2 ms faster. **The .3 ms limit is not met on the phone level.** At the phone's own 1266 x 585 La Corbière reads 1.2 to 1.65 ms slower, Archirondel .4 to .75 and Mont Orgueil .3, with the card at about half its clock. At full clock and four times the pixels only Archirondel is over (.4 to .5); La Corbière is 2 ms faster.
- **Next:** someone who built none of it names each place from our pictures alone, then the owner's eye; then join with `perf/rebuilt-flight`'s later work. A real phone at Archirondel would settle the time.
- Open: what still differs is at the end of each dossier. Most heights are estimates. Noirmont's headland is 15 to 20 m too low and Fort Regent's hill rounds off at the wall, both the ground's. The west's phone pack is full (258 KB of 260). The aircraft still meets the older, simpler ground, so it can pass through the tops of rocks.
- To paint the ground again needs the bake folder, then both packs: `tools/landmarks/README.md`.

### For the integration lead · 27 December 2026

Review leads for the join of `perf/load` and `perf/frame`. The measurements below are from separate branches on a GTX 1660. Repeat only the comparisons affected by the join. Do not add the savings together.

- Phone preset, `camera/out/logs/gc-phone.log`, new, old, old, new. Temporary allocations fell from 295 to 123 KB per frame. Ready took 20.534 and 18.425 seconds against 18.921 and 19.178. The worst waits fell, but the page still takes about as long to start. Trace the last required upload, shader and first playable frame together. The 21 surface files total 2.83 MB. Test deferring only those proved unused on the runway, with a cold turn towards town, a restart and a context restore as controls. Do not advance the gauge before usable work completes.
- Memory still peaks at 293 MB on the phone preset. Inspect the lifetime of the multisampled scene, sharp sky reflection map and jet paint first. Keep the existing image as the control, especially the horizon, low sun, canopy and hit camera. Compare the joined timing at fixed drawing size, then with adaptive size, and check a sustained flight on a physical phone. Avoid trading resolution for an apparent frame gain.
- The earlier `play2` chain returned success despite failed stages. `play3` crashed at nearly the same runway position on both builds. Later separate flights passed. Keep individual exit codes and capture speed, simulated time, touch state and crash reason before blaming gear or physics. In `tools/qa_panel.mjs` the tilt check after 900 ms tests magnitude only. Compare signed change from the initial bank after equal simulated time with opposite tilts and a wall timeout. The slow runner saw 0.089 against a 0.1 threshold. Do not relax it on this evidence.
- Check the joined cloud history across a camera cut, pause, restart, resize and a restored graphics context. Compare moving edges and the first frame after each change. A context loss on both builds invalidates that comparison.

### Mobile pacing and loading · perf/rebuilt-flight

Three independent commits on `a2ef09b`. `7dda248` sizes buffers by rock type and skips distant blocks. `fcfa24d` reports completed work on the loading gauge. `d98d29f` uses measured spare time to try a faster whole-refresh cadence at full size. The last change goes back to the normal cadence on missed frames before lowering resolution. Menus and pauses aim for 15 draws a second. The existing `?pace=off` remains available.

- `node tools/bench_picture.mjs --live` and the played phone check, oracle `1226-183947-2918`, GTX 1660. In the ten second airborne sample, 28.6 to 42.5 draws a second at ratio 1.5. The runway stayed at 28.5 and the menu went from 28.7 to 14.5. In the separate played sortie the phone setting used 1.3 and 28.5 draws a second. No measured power figure. Check on a physical phone for heat, sustained rate and changes of pace.
- `1226-172243-0952` played both levels with graphics recovery and checked the gauge from 3 to 100, before the last tuning of the faster cadence. Flight chain `1226-171047-d9be`, then all 19 final timing checks `1226-184024-5108`. Check the loading transition in Brave, including reduced motion.
- `node tools/bench_streaming.mjs`, oracle `1226-172259-2f0c`. For the full rock file the two sets of instance buffers together fell from 4,265,280 to 533,160 bytes. Across 360 coastal views per tier, 4,358,600 visible instances matched. Median selection times (ms per 360) were 399 to 261 desktop and 389 to 216 phone. Check cliffs in motion in Brave.

### Rebuilt flight performance · perf/rebuilt-flight

Based on `rebuild/notes` at `35a7e7f`. The rebuilt picture overlaps independent loads and driver work, and groups uploads. All 41 desktop and 39 phone material kinds still warm before entry. No change to flight, resolution, scene detail or the published page. The terrain reuses visited branches. Pavement levels share mip generation across incoming pages and respond to a turn in place. I restored the original cloud code, game loading order and full real-frame warm-up after trials with mixed frame times.

- `node tools/bench_streaming.mjs` matched 2,160 selections, including fallback order. GTX host, 360 views, desktop terrain 30.25 to 6.75 ms, pavement 8.14 to 0.73 ms. Phone terrain 15.25 to 3.52 ms, pavement 7.89 to 0.52 ms. The tests need the base commit in local git history.
- Oracle `1226-003746-535a` passed streaming and the flight suite, 305 PASS lines. `1226-003729-eaee` passed played phone and desktop on GTX 1660, including loss and recovery. With `node tools/bench_picture.mjs` and `--reverse`, the two runs averaged 26.62 to 23.11 seconds to entry on desktop and 23.09 to 18.87 on the phone setting. Fixed resolution, 240 frames per scene. Average take-off frame time went from 6.29 to 6.49 ms on desktop and 4.29 to 4.15 ms on phone. The desktop change reversed direction between runs. Cloud means changed by less than 1%. No reliable overall FPS gain. Recheck desktop take-off before a live release.
- An earlier plain take-off probe recorded gaps of 192 and 173 ms. One run cannot rule out the intermittent longer stops below. On the shared Iris Xe the original and first trial both left the runway in the touch test.
- Check in Brave on the runway, on turning back, in cloud and after restoring the graphics context. Check sustained play on a physical phone. Keep the intermittent take-off investigation below open.

### The first flight's notes, all joined, branch `rebuild/notes`

25 December 2026. Brief, with the owner's words: `docs/specs/2026-12-25-first-flight-notes.md`. The hit camera stops where the hit happens and turns after the target; St Ouen's, St Brelade's and St Aubin's bays are open sand; 35 places
that the new page never drew now stand on it. Joined: `notes/camera` `aa382f3`, `notes/bays` `aee02e4`, `notes/landmarks` `7d59292`, `notes/landmarks-b` `8b2e03a`, `rebuild/game` `c2ff188`. Not pushed.
Choices, times and downloads: `rebuild/picture/PLAN.md`, "The three notes joined" and the sections it follows. Before and after sheets of every kill, bay and landmark are in `out/notes/` of the worktree (not kept by git).

A review then found three faults in the bays and four lesser ones; all are fixed. What was chosen: `rebuild/picture/PLAN.md`, "The bays and landmarks after their review". `out/notes/review-*.jpg` shows before and after.

Checked through the oracle. The last commit that changes the game is `8586473`:

- The node chain, every line PASS; `python tools/test_bays.py` here. Both bay tests now fail on the ground and maps as they were, and the hit camera's test fails on the lens as it was.
- The hit camera: 14 holds a level on the new page and `qa_hit_camera` on both published pages. The eye moves 0 m after its stop.
- The played sortie on the GTX 1660: all 64 checks on the phone level; **65 of 66 on the desktop level**, where a stop of 596 ms in the first take-off fails the 250 ms line. `7ba16e2` does the same there, see below. First runs on laptops with other work on them, at 13 frames a second, failed two checks more on the desktop level (a turn not made in 90 s, a view given back at 1.46 s) and the take-off on the phone level; the full runs on the GTX 1660 passed those.
- Times against `7ba16e2` on the GTX 1660: level, but for the Hermitage close by, 0.7 ms dearer.
- Every bay and landmark was looked at on both levels, before and after.
- Not run again since `7ba16e2`: `qa_fight`, `qa_awkward`, `qa_game`, `qa_panel` and the stop screens.

**Next:** merge into `rebuild/game`, then the two steps under that branch below.

Open:

- **A stop in the first take-off, now and then, on both levels** (GTX 1660), 300 to 870 ms, and not from this work: on the desktop level 2 of 3 runs of this and 1 of 3 of `7ba16e2` had it (596, 678; 678), in any order within a job; on the phone level 0 of 1 now and 1 of 1 at `7ba16e2` (866), and `rebuild/game` at `c2ff188` has had 780. In one of two plain runs of `tools/probe_takeoff.mjs` it was a single frame of 593 ms, 584 of them inside the page's own drawing, standing still at full power, with no shader, pass or drawing size added. So the next look is at what waits inside one draw call, not at a late shader. `node tools/qa_sortie.mjs --parts vehicle` prints when each stop came; `--over` plays an earlier version.
- The bays' ends, La Rocco's rock (the map has the tower but no rock) and the heights of Mont Orgueil, Elizabeth Castle and Fort Regent are estimates for the owner's eye. First Tower and St Brelade's Tower are the shared shape at the mapped width, as no photograph was found.
- Merging changes the hit camera on both published pages too.
- `tools/test_fight.mjs` failed once in 14 runs on `notes/camera`, on the earth thrown up by a Paveway (line 59). The cause was not found; it has passed in every chain since.
- A hit that cannot be foreseen, such as a cap first held in the last third of a second, stops the eye at once, without the run-on. A hurt Tu-95 flying straight away is behind its own smoke at about 2.6 seconds and clear of it by the end.
- The piers' heights at St Aubin's Harbour are estimates.
- The green shallows are kept to the three bays. Whether the owner would like them on every sandy coast has not been asked.
- To paint the ground again: `out/bake` in this worktree (not kept by git; `notes/bays` has the same in `out/bake_bays`), then both landmark packs.

### The game in the rebuilt picture, branch `rebuild/game`

25 December 2026. Contract: `docs/specs/2026-12-24-game-into-the-picture.md`. **All three stages are built and joined here**: the shell over the new picture, the fight (`rebuild/game-fight`) and the
panel (`rebuild/game-panel`), on both levels. Nothing is pushed, and the published game still runs from `src/` on `master`. How it fits together, the working choices and what each part costs:
`rebuild/picture/PLAN.md`, "The game in this picture"; times against `rebuild/whole`: `rebuild/shared/finish/JOINING.md`, "With the game on it".

Play it: serve the folder and open `/rebuild/game/index.html` (`?tier=phone` for the phone level). `tools/qa_sortie.mjs` flies a whole sortie on that page by real keys, mouse, touches and tilt.

Someone who had not built it then played both levels and sent back twelve faults, all fixed here: a stop of a second in the first take-off, comments that should not ship, pausing in the hit camera, marks over the readouts,
the player's own crash, restarts, hints and the look of a bomb on the ground. What was chosen for each is in `rebuild/picture/PLAN.md`, "After a stranger's play-through".

Take-off at 1920 x 1080 on the GTX 1660 held about 14.0 ms and 15 at the 95th percentile when it was reviewed, against 14.5 and 17 on `rebuild/whole` in the same job. That pose was not timed again after these fixes.
What the fight adds was (GTX 1660, 1600 x 900): MiG kill 0.6 to 0.8 ms, a Paveway on a vehicle 0.5 to 1.1, standing beside a vehicle just hit 2.3 (2.1 before its new wreck and burnt ground), take-off 0.3. On the phone level 0.4 to 0.7, 0.5 to 0.6, 0.9 and 0.1.
Played, drawing on every refresh with its readouts, the desktop level shows a frame every 17.5 ms at the median: just short of 60 a second on that card.

Checked on 25 December 2026, all through the oracle. The last commit that changes the game is `4b7dd08`; those after it touch only checks and notes. Pictures in `out/game/` of the worktree (`out/` is not kept by git).

- The played sortie at `b2abed5` or later: all 66 checks on the desktop level (RTX 5070 Ti, longest gap in the first take-off 19 ms) and all 64 on the phone level (a laptop's built-in graphics, 186 ms). The phone level had also passed at `4b7dd08` on the RTX 5070 Ti (133 ms).
- With the rehearsal taken out (`--break warm`) the same card stops for 1,121 ms and only that check fails. On the GTX 1660 a probe gave 192 ms at the worst after the fix, against 1,051 and 1,070 before.
- The node chain at `d085e6b`: 291 lines, all PASS.
- `qa_awkward`: all checks on both levels (desktop GTX 1660). `qa_panel`: 85 screens, no contrast failure in 2,245 pieces of text. `qa_fight --time` on both levels for the changed scenes.
- `qa_game`: desktop passes; **the phone level passes on the RTX 5070 Ti but failed twice on a laptop's built-in graphics**, where the tool's drags did not lift the aircraft off before the runway ended. Not run there on older code, so whether that is new is not known.
- The published pages built from this code: `qa_stop_screens` (both), `qa_play`, `qa_hit_camera` (MiG, both). Not run again: `qa_black_frames`, `qa_shell`, `qa_ui`, `qa_touch`, `qa_boot`, `qa_pause_menu`, `qa_hud_feedback`.

**Next, in this order:**

1. **The phone level's cost**, `docs/specs/2026-12-24-phone-version.md`: step 2 (leave out what the cloud hides), step 3 and step 8. The download before ENTER is over that plan's 18 MB, and no real phone has run it.
2. **The hosted playtest**, `docs/specs/2026-12-24-hosted-playtest.md`. It puts the game online, so it needs the owner's yes first. Nothing here is pushed.

Open:

- **Never run on a real phone or in Safari.** Tilt, sound, the notch and the pace of thirty a second need one. `tools/phone_serve.mjs` does not serve this page: its list, and a test that holds it, keep the old library off
  the home network. Opening it to `rebuild/game` is a decision for whoever first takes the game to a phone.
- **The phone level is over its plan's download budget**: about 18.0 MB before ENTER (29.5 on the desktop level) against 18 with the sound in as well. Trim it or change the limit openly.
- **Loading stands still while every way through the picture is drawn once**: up to 6 s in one step on the GTX 1660, 24 to 27 s on a laptop's built-in graphics with other jobs beside it (74 to 88 s to load in all). The gauge does not move meanwhile. This is what the stop in the take-off was exchanged for; building programs without waiting for each is the next thing to try, with step 8.
- FLY AGAIN on the phone still shows the crash and its readouts for a frame or two before the runway.
- MAIN MENU, SENSITIVITY, HIGH DETAIL, LOW DETAIL, the phone's RESUME, and LAUNCH INHIBITED for a bomb on the ground are proposals that nobody has approved.
- Merging also changes the published page:
  - the hit camera stops at the hit and turns after the target (choices in `PLAN.md`, "The hit camera stands still"), the Tu-95 breaks up sooner, and the laser lets go of a target that is destroyed;
  - a pause or a lost context holds the hit camera; the kill message goes under a stop screen and when another weapon is followed; in the hit view only the watched target is marked;
  - names and health ticks keep off the readouts, the weapon list and the phone's caps;
  - P resumes; R from the pause screen takes the mouse; keys held at a restart count for nothing until let go; a bomb on the ground answers;
  - on the phone only the buttons answer on the lost and landed screens, the pause screen has RESUME, and the foot of the throttle is truly idle;
  - a lost aircraft stops within about 80 m of a shallow crash, sinks at sea with its fire out, the readouts follow it, and the camera stays level and above the water. The charred skin, the thrown parts and the burnt ground are in the new picture only;
  - landing hints follow what the aircraft is doing, whatever is left aboard;
  - a hard push at speed no longer breaks the Typhoon but is gentler (-1.8 g at 320 m/s, not -4.7; `physics.js`).
- The whole range vehicle is still the old plain shape. Its wreck and the coaster are new.
- FLY AGAIN does not take the keyboard's focus on the lost screen, on purpose: a hand still on Space would press it.
- A sortie begun far from the runway shows coarse ground there for 0.9 to 1.5 s (measured with nothing cached).
- The Wyvern is left out of this page, as it has nothing for this light.

### The rebuilt picture, branch `rebuild/whole`

24 December 2026. A new renderer lives in `rebuild/picture` beside the game, judged against `concepts/`. It is not merged into `master`, not pushed and not played by anyone
yet: the published game still runs from `src/`. Read `docs/specs/2026-12-24-typhoon-engines-and-second-polish.md`, then `rebuild/picture/PLAN.md` (what was chosen and why) and
`rebuild/shared/finish/JOINING.md` (how the parts meet, and what they cost).

In it: the whole island with its town, harbour, roads and lamps; wet concrete, sea and shore; soft cloud that can be flown into; a baked sky and light; shade, reflections, blur
and bloom; the new Typhoon with its gear, moving surfaces, markings and stores in three levels; engines with clear flames and diamonds; a bomb's burst. It flies on the game's own
`physics.js` and `control.js`, with a plain read-out of speed, height and power. There is a phone level.

Checked last: 24 December 2026, on `babbc1e` (only documents changed after it): the flight chain and four finish tests pass; the picture check passes with 70 shaders compiled;
`tools/picture_fire.py` passes on the desktop level and fails with `--leak` as it must. One browser job on the GTX 1660 gave no console errors: sheets `out/whole2/poses.jpg`, `views.jpg`,
`engines.jpg` and `phone.jpg` in the worktree. `out/` is not kept by git, so copy what is wanted before the worktree goes.

Open, for the owner's eye first:

- **The runway at rolling speed is drier than it was** (`out/last/r70-r95.jpg` in the worktree). He has accepted the runway, so nothing was changed. If he wants the shine back: more and
  brighter thin streaks, not wider ones, with staggered ends.
- **The reheat from behind**, `out/whole2/engines.jpg`: is that the flame he asked for? The diamonds stand apart in the air and at take-off. Rolling straight ahead, the
  far ones still run into the glow on the wet ground.
- Ramp and cloud skies are still darker and bluer than their concepts (102 and 105 of 255 against 136), and no lighter than they were in b8ece5d (103 and 111): only what the new
  sky had lost was won back, and not all of it in the cloud view. Raising them further takes take-off's past its own.
- Take-off runs from 15.6 to 17.3 ms at the 95th percentile on the GTX 1660, the same as before this round (15.9 to 17.5). Without the spray it is 13.5, without the fire on the ground 14.1:
  the frame sits just under 16 ms and those two are what push it over. The cloud view got slower, about 13.8 to 15.0. The hard flight through the bank is at 20.1.
- Less of the wheels shows at landing than in the concept; pitch and camera do not cure it.
- From inland, looking south, two dark cloud masses hang apart from the deck. Fields to the east are very dark. The aiming blocks are flat. The glow behind the engines at
  take-off is two streaks where the concept has one pool.
- On the phone level a little glare still lies on the outside of the petals (`tools/picture_fire.py --tier phone`, one row fails).
- Never run on a real phone.

What comes next, none of it begun in the rebuilt picture. The order is the agent's working choice, open to change:

1. **Speed and phone.** A real iPhone first (about 30 frames a second on a 15 Pro Max is the aim), then take-off's margin and the hard flight through the bank, before more is put into the frame.
2. **Weapons**: gun, missiles, bombs and their smoke, on the game's `src/sim.js`, `src/engagement.js` and `src/damage.js`, drawn in the new light. Only a falling bomb and its burst are drawn now.
3. **Enemies**: the MiG-15, Tu-95 and Mi-24 of `src/traffic.js`, and the coaster and range vehicles, with paint for this light.
4. **HUD**, then **menus** (start, pause, settings, touch controls), from `docs/DESIGN.md`.
5. **Sound**, from `src/audio.js`.
6. **The Wyvern**: its model, propellers and exhaust under the same rules as the engines.
7. One file to publish, its size (a desktop page fetches about 19 MB before its first frame), and then taking the old renderer's place.

### The game as published, and its branches

22 December 2026, branch `feat/typhoon` (specs `docs/specs/2026-12-22-typhoon-from-scratch.md` and
`2026-12-22-typhoon-round-two.md`, both built), not merged or pushed: a new Typhoon built by script from published
figures and photographs is in `assets/typhoon`, with tests and `docs/notes/typhoon-sources.md`. The game still draws
the old one. Open:

- Wiring it in: the steps, the table of fixed points and the bundle cost are in the note. The desktop page does not
  fit under 25 MiB until the old aircraft's parts and textures come out. The stores have moved up, and the loader
  does not read the manifest's emissive keys yet, so the reheat stays dark until it does. Two
  new panels beside the main wheels hang on the legs' hinges (`parent` in their pivots).
- National markings: decided, they go on (22 December 2026). Load `typhoon_markings` when wiring the model in.
- Origin: somebody other than the builder should read the geometry scripts, the gear, doors, side panels, wells and fillets included.
- Somebody who has not been told what it is should name the aircraft from `out/typhoon/chase-turn.jpg`.
- Its look and frame cost under the game's own light, on a real GPU and on a phone.

24 December 2026, branch `text/ui` (worktree `.worktrees/ui`, on top of `feat/hit-camera`), not merged or pushed: the approved
interface text list (`project-management/2026-12-24-polish-review/approved-range.json`). Pause, lost and landed screens have
buttons; a finished sortie on the desktop hands the cursor back while the sim runs on (`Input.release`); one stall warning;
reload, seeker and laser notices that repeated the readouts are gone; the desktop weapons block is three rows; `gearSpeed` in
`src/airframes.js` is the gear speed both tiers print and the phone's auto gear follows (Typhoon 335 km/h, Wyvern 290, the
latter the agent's choice: the flight model enforces no gear limit). Open: pointer lock on the end screens has only been run
headless, so try them once with a real mouse (click beside the buttons, FLY AGAIN, R, Esc, P).
Review the same day: under the landed screen the wheel brake holds until the throttle opens (the Typhoon creeps at idle and
the screen used to vanish), the screen is back at the next stop, and R with Ctrl still down no longer reloads the page.

24 December 2026, branch `feat/hit-camera` (spec `docs/specs/2026-12-24-hit-camera.md`), not merged or pushed: the weapon camera
stays on a hit for up to 4 seconds, goes with a falling target, stays on its impact and then comes back; a kill now has a flash, a fireball
that turns to smoke, pieces, fire and a trail that stay on, a tumble for each type and its own burst on land and water.
The last test chain and the browser harnesses `qa_hit_camera` (both tiers), `qa_hud_feedback`, `qa_refinement`, `qa_black_frames` (desktop),
`qa_play` and `qa_shell --check` pass (oracle jobs `1224-100907-e941`, `1224-101348-dddd`, `1224-101517-2ddd`); `test_build.py` passes on this PC.
Working choices, the agent's and open to change: a miss holds 1 second; while the key is down the view stays with the first
weapon it followed; it watches from the side, about 30 m from a small target and 55 m from a Tu-95; a crash ends it; a target under half
its hit points trails smoke; the sprite pools are larger (`src/effects.js`).
Not measured: frame time on a GPU or a real phone with the larger pools. Seen and left: for the first instant of a bomb strike the
ground cuts the white glow in a straight line, and so it does the foot of a burning piece on the ground. The Tu-95 takes two missiles, so its
kill in the capture starts from 10 hit points. Only propellers and rotors are marked to come off: the models on `feat/enemies` need `userData.breakaway` on theirs.
That branch probably touches `src/traffic.js` and `src/engagement.js` too, so expect conflicts there.

22 December 2026, branch `feat/wyvern` (spec `docs/specs/2026-12-22-wyvern-rebuild.md`), not merged or pushed: the
Wyvern is rebuilt from measured sources with its own painted skin, working undercarriage, control surfaces, flaps, contra-rotating
propellers that blur, and stores on rails and crutches. `src/wyvern.js` holds its hinges and mounts as plain figures, for
a renderer that takes the aircraft over. Working choices, the agent's and open to change: the scheme and the serial WP350 (a number the
type was never given), flaps that run out with the wheels because there is no flap control, `coordination` and `elevatorGain` in the
Wyvern's figures, and a camera tilt that keeps it inside the top and bottom of the picture in a fast turn
(`keepInPicture` in the airframe table, off for the Typhoon).
Three old faults of the Typhoon are fixed: its rudder and its wheels are drawn turning the right way, and its elevons no longer
slam from side to side when held back near the stall (`aero.pullArrest`; above twice the stalling speed its flight is the same to
the last digit). A pull held right round a loop slows to that range over the top, so a loop entered below about 220 m/s leaves the top on a
slightly different path: metres apart at 10 s, up to about 500 m after 20 s of holding it. Held back in the stall it sinks faster at its worst
(37 m/s, 24 before) and loses about the same height (233 m, 226 before). Left alone: its tyres are drawn 0.26 m and 0.36 m in radius and turn at the rate of a 0.31 m one.
`feat/look-merge` also changes `src/aircraft.js`, `src/effects.js`, `CLAUDE.md` and this file, so expect conflicts there: in `aircraft.js` the
Wyvern's code has moved out to `src/wyvern.js` and `lamp` is now a method. The binary `assets/library.*` and the blend belong to this branch.
The main legs (`wyvern_leg_l`, `wyvern_leg_r`) carry the doors that close the wells, so a renderer that takes the
aircraft over must draw them with the gear up. The boot now builds the Wyvern hidden and compiles for the post pass's target.
The glow of a runway lamp now fades out before the ground cuts it (`buildLamps` in `src/world.js`).
Checked on the final build at `b6482c6` (desktop 25,248,787 bytes, phone 11,676,551; oracle jobs `1222-213950-72f6`, `1222-213950-f7e1`,
`1222-213951-df6d`, `1222-213951-5a10`): the test chain, `qa_wyvern`, `qa_play`, `qa_fleet`, `qa_black_frames` on both tiers, `qa_ui`,
`qa_shell --check`, `qa_hud_feedback`, `qa_east_coast` and `qa_boot` on both tiers pass. The pictures are in `out/wyvern/final.jpg`.
Left alone (the sky shader is unchanged from `master`): a faint upright line, two pixels wide, in the sky behind an aircraft seen from its left or right
on the runway. It looks like the join of the sky picture (`atan` in the sky shader in `src/world.js`), which is not proved.
Not measured: frame time on a real phone, and whether compiling for the post pass's target shortens the boot (`qa_boot` was not run on
an older build in the same job). To run the browser checks again: build, `git add -N -f dist/index.html dist/mobile.html`, submit, then `git reset -- dist`:
`node tools/qa_wyvern.mjs --out out/jobwy/after --dist dist & node tools/qa_play.mjs dist out/jobwy/play & node tools/qa_fleet.mjs & node tools/qa_black_frames.mjs & node tools/qa_black_frames.mjs --tier mobile & node tools/qa_boot.mjs`
(`&` hides all but the last exit code, so read each one's PASS and FAIL lines).

21 December 2026, branch `feat/play-quality` (spec `docs/specs/2026-12-21-play-quality.md`), not merged or
pushed: the Wyvern flies on its own wing, coefficients and tail-dragger gear; `src/sim.js` runs every outcome
in fixed steps and draws between them; `src/damage.js` puts every store on hit points; the two tiers' hints
follow one set of conditions. The working choices are the agent's and open to change: the damage and blast
figures in `src/damage.js` (one rocket no longer sinks the coaster, two do), the Wyvern's inertia, stability
derivatives and control limits, which no published figure was found for, and the length of its legs, which the
code stretches to clear the propeller until the model has them. The two stall speeds behind its lift come from a
search engine's summary of the pilot's notes; the scan itself could not be opened, so check them against it.
The host that has the scan refused it again on 22 December 2026 (403). The message of commit `4881cca` still
says the Wyvern "stalls at the speeds in the pilot's notes": that is wrong, and whoever lands the branch says so
in the merge message or rewords it before the first push. The published figures (wing, span, power, 383 mph at
sea level, 380 mph at 10,000 ft) are from Wikipedia's Westland Wyvern page, which cites D. N. James, Westland
Aircraft since 1915.

What the damage table changes in play, all of it the agent's working choice and waiting for Charles. Distances
are metres from the target's centre at which one undamaged target is destroyed, on `master` and then here:

| Store | Coaster | Range vehicle | In the air, before | In the air, now (MiG, Hind, Tu-95) |
|---|---|---|---|---|
| Rocket | 26 to never (two needed) | 18 to 13 | direct hit only, within 3 | 5, never, never |
| Heat-seeking missile | 31 to never | 21 to 12 | its own target only | 10, 8, never |
| Paveway, torpedo | 57 to 38 | 39 to 39 | no effect | 35, 32, 15 |
| Falling wreck | 53 to 18 | 36 to 26 | no effect | 20, 15, never |

Beyond those distances a blast now takes part of the hit points, where it took nothing. A rocket in flight goes
off within 5.2 m of an aircraft, 3 m before, and takes 6 points from it, 10 before: the Hind (8) now needs two
rockets where it needed one, and the Tu-95 (12) still needs two, on Charles's word of
22 December 2026 ("two for a tu is enough"); the table's Tu-95 column was measured at 18. A missile still goes off within 18 m
of the target it follows and takes 10. A heat-seeking missile that strikes the ground or the sea explodes
and hurts what is near; it vanished before. An aircraft blowing up in the air no longer hurts what is under it.
The Wyvern's gun loop now repeats at its own rate of fire (12.5 a second; it played the Typhoon's 15.4), with
the sound of each report unchanged.

An older fault, not from this branch: captures show a faint grid of pale dots round the propeller, runway
lights and sky, and stray white pixels along the runway edges. It is in the captures of `master`'s bundle too, and
`src/post.js` is unchanged here. Very bright single pixels spread by the bloom blur are a likely cause, not
proved, and all the captures are from a software renderer. For the lighting branch, to look at on a real GPU.

On 22 December 2026 the checks owed on `master` ran on BaseBee: `qa_touch` and its contrast gates (27 cells
and 507 text boxes, the intros, no failures) and `qa_east_coast` pass on the bundle built from `master` and
on this branch's, as do `qa_play`, `qa_fleet`, `qa_hud_feedback`, `qa_ui`, `qa_shell --check`, `qa_hud_mutations`,
`qa_refinement` and the desktop `qa_black_frames`. The captures are in `out/qa/` of the worktree, untracked.
`qa_pause_menu`, `qa_black_frames --tier mobile` and `qa_play` ran again on BaseBee on the bundle of `11e71de`
and pass on both tiers. Owed on this branch: a real phone's tilt, and frame time on a real GPU.

20 December 2026: the five fix batches from the 28 November audit (`out/2026-11-28-audit.md`, untracked
in the main checkout) and wave 2 are on local `master`. They landed in this order: `land/2026-11-28` (world,
build, shell and combat), `fix2/hud` (R05 and R32: the HUD writes only on change, and target labels keep
clear of the player's jet), then `fix2/wave2` (shader chunks go through `inject()`, which throws on a missing
chunk, and `src/airframes.js` holds what differs between the Typhoon and the Wyvern). Nothing is pushed:
a push publishes Pages, so it waits for Charles. The desktop page is 23,268,759 bytes and the phone page
10,846,570, against 30,686,370 and 12,113,496 on the live site.
Checked on the merged tree on 20 December 2026: `test_flight.mjs`, `test_build.py`, the Worker test and
`build.py` on this PC; on BaseBee `qa_fleet`, `qa_black_frames` (both tiers), `qa_hud_feedback`, `qa_ui`,
`qa_shell --check` and `qa_hud_mutations` (5.2 DOM changes a frame on the phone page). All pass, and the
logs and captures are in `out/2026-12-20-land/`. Still owed: a second capture of wave 2 against the build before it (the runner dropped that job part way, after
its first pair of pose captures), and any frame time on a real GPU.

21 December 2026, branch `feat/jersey-models` (spec `docs/specs/2026-12-21-models.md`), not merged: Noirmont
(La Tour de Vinde, MP1, the M132 bunker, four gun emplacements), Fort Henry with its square keep, the
St Ouen's wall rebuilt, and 262 mapped bunkers, gun pits and towers that had been drawn as houses with
pitched roofs. The wall was already within about 1.5 m of the coastline in plan (one slipway point apart,
at 14 m); what was wrong was its height, buried by the ground at 9 of 73 sampled points and standing free
elsewhere. It now follows the drawn ground, with a deck behind, and is left out over 440 m at the south end
where the mapped line runs up the headland. Repairs: Fort Regent's and the terminal's roofs (they faced
down), the ASRAAM's flat fins, the Typhoon's nose leg and gear doors, the Mi-24, the coaster, the ground
power unit. `rock_1` to `rock_3` and `groyne` are gone.
22 December 2026, same branch: Elizabeth Castle and St Aubin's Fort on their mapped outlines, the MiG-15 and
the Tu-95 redrawn at published size, and a tug, a Land Rover and a crash tender in place of one box at three
sizes. The Tu-95's propellers moved with its engines (`src/engagement.js`, one line).
The review pass then redrew the control tower on its mapped plan (39.2 m) and the bowser, put the
Typhoon's pylons and gear doors in the airframe's skin, and cut `coastal_defences` into 2.4 km cells.
Library 9,715,504 to 9,804,078 bytes and 341,109 to 346,597 triangles against master; desktop page
23,268,759 to 23,448,900 bytes, phone 10,846,570 to 11,230,778 (its settlement 1,576,752 of 1,750,000).
`test_flight.mjs`, `test_build.py` and `build.py` pass on this PC.
Frame cost (`tools/qa_models.mjs`, `renderer.info`, BaseBee, one job, 25 poses a page, against master): desktop
from 3.1 per cent fewer triangles (`castle-keep`, 513,679 to 497,736) to 0.05 more, with 10 fewer to 20 more
draw calls; phone from 8.9 per cent fewer (`gear-up-below`, 86,665 to 78,926) to 1.7 more (`noirmont`,
298,017 to 302,942), with 5 fewer to 26 more calls. Before the cells the same models cost 1.3 to 4.7 per
cent more on desktop and 3.1 to 20.0 more on the phone, nearly all of it `coastal_defences` drawn whole in
every pass. No frame time was taken on a real GPU. On the same job: no console errors, and `qa_ui`,
`qa_black_frames` and `qa_shell --check` pass.
Owed before or straight after the merge, no runner being free: `node tools/qa_fleet.mjs`, and a look at
`node tools/qa_models.mjs --out out/models-qa/after --poses control-tower,bowser,power-unit,gear-side,gear-front,gear-nose-down,gear-up-below`
(the control tower, bowser and nose-down cameras moved after the last capture, the power unit's is new, and
the pylons took a different panel of the skin).

16 November 2026: the loading screen (Charles: "lead with the title range ... the loading screen is
that thumbnail video thing ... with the bar"). The intro opens on RANGE and the gauge over the share
loop cropped below its wordmark (`assets/loading/`, inlined by `build.py`); the flavour text is gone.
Checked in Brave on both bundles (`890320f`, `30a0e08`) and pushed to master. The newer notes at the
foot of this file supersede the 31 October paragraph below.

31 October 2026. RANGE is live at https://range.charlesbee.org through the `range-charlesbee` proxy
Worker (`deploy/worker/`, `MAINTENANCE.md`) and at https://ccwbee.github.io/range/, and is listed on
the charlesbee.org hub. Everything up to `908f05b` is committed and pushed (the sea's directional
wave spectrum and its lean phone path, the traced-Typhoon favicon, the 22 September UI, black-frame,
performance and loading-screen passes). Codex's 17 September work (`2412d91`: hedge lines, the
meadow and farmland split, island-wide clutter, town lights, the Wyvern's throttle wording and
power) shipped and is verified.

The audit fixes of 31 October (spec `docs/specs/2026-10-31-audit-fixes.md`: an allowlist, method
limits, edge caching and security headers on the proxy Worker, pinned CI dependencies, a
`NOTICE.txt` in `RANGE.zip`, this file and `MAINTENANCE.md`) are committed (`acbd2d1`) but not
pushed. A push redeploys Pages and the Worker needs `npx wrangler deploy` from `deploy/worker/`;
neither is done, both wait for Charles.

Verification: `node tools/test_flight.mjs`, `node deploy/worker/test-worker.mjs` and
`python tools/build.py` pass. Visual checks run in Brave (OPERATING_RULES, 22 September 2026):
`tools/check_polish.js` passes on both bundles with no console errors.

The history of every earlier pass, with its numbers and run ids, is in `docs/notes/state-history.md`.

## Open threads

- 20 December 2026: read `E:/claude-projects/range/out/2026-12-20-handover.md` first: what the clean-up session merged, saved and left open here, with context. A snapshot, so check it against git.

- **On-device phone check** of the live build (and, after the landing reaches Pages, turn the phone
  between its two landscapes and check the aircraft stays level without RECENTRE, audit R41): `range.bootTimes` in the phone's console (a
  `compileWait` above 0 and a small `firstFrame` mean the parallel-compile path ran, which nothing
  here can exercise), the two stacked switches, the Wyvern's props and cockpit column (ROCKET and
  TORPEDO caps), swipe-to-look feel, frame cost.
- **Models still below the best of them** (the full survey, family by family with the Typhoon's gear, pylons and
  canopy, is `docs/notes/models-survey.md`), worst first: the Wyvern's undercarriage stands on bare tubes; the town's flat roofs have no parapets (about
  66,000 triangles as geometry, too many); the Typhoon's airbrake and dorsal aerial wear the older panel
  tile; the Land Rover is in the library but nothing places it.
- **og:video link preview, held on branch `og-video`** (`f43274b`, 31 October 2026): the museum
  Typhoon's loop and poster in `social/`, the og and twitter tags early in both bundles, byte ranges
  for `/social/*.mp4` in the proxy. Kept off `master` because Pages publishes `master` on every push
  and the media show the Typhoon adaptation: merge it only after the licence decision below.
- **Typhoon licence decision** (owner): whether the Crown-copyright adaptation may stay in a public
  repo, and a licence file for the rest.
  Ruled 11 November 2026 (Charles, after "licence is mine" on 1 November): "i have rules its fine on the model"; the reduced mesh may be built, shown and deployed (hub direction spec 6.6); the licence file for the rest is still open.
- **Favicon, look pass and thumbnail** (Charles's ask of 31 October: the thumbnail "looks like crap",
  the sim is "a bit ugly looking we can do better", the favicon's silhouette more correct and its green
  closer to a cockpit HUD without blowing out). On branch `look` (a worktree in the session scratchpad,
  off `7caa09c`; nothing on `master` changes until he approves): the favicon as candidate c1 (HUD hue
  `#20984F`, the planform corrected from the Inductiveload top view, 27 of 32 tall), and a read-only
  look audit to `docs/specs/2026-10-31-look-pass.md`. The look fixes themselves need the sim seen in a
  browser: Brave on this PC, or Charles's yes to the capped headless harness. The thumbnail and share
  card are a Cycles render of the jet over the south-west coast at dusk, private until the licence
  decision.
- **World geometry batch (`fix/world`, landed on `master`, not pushed)**: open items after its review.
  The ocean half of the sea overdraw (R03) is not done: the sea is opaque, writes no depth and draws
  before the land, so every pixel under the island is still shaded for the sea, and drawing it after
  the world would hide the torpedo, the coaster's hull and wrecks that sit under the surface. Only the
  sky skips the sea's pixels. Neither half has a GPU measurement: the only connected browser was a
  Mac, and `qa_render_counts` has no GPU route. A terrain-only depth pre-pass or a land mask is the
  way to try the ocean half, measured on a GPU first.
  Tree cells are 1.5 km (`CELL` in `src/world.js`): about 0.83 to 0.96 M tree triangles over the
  three passes, against 3 M before and the audit's "well under 1 M"; 1 km would be about 0.64 M for
  roughly 166 more draw calls than the 120 allowed. The 1.5 km is an agent's working choice, open to
  change. `src/effects.js` still declares its own `RANGE_PADS`.
  The world batch is not pixel-identical to the build before it. Captured in one runner job (poses
  coast, landing, cloud, island, both tiers, each build twice, 5 December 2026), the pixels that are
  stable within each build and differ between builds are: 557 from the terrain triangle drop, of which
  416 differ by 8 or more and all sit on the far shoreline (a dropped triangle's discarded fragments
  probably fed the derivatives of the shore pixels next to them; not proven); 1,623 from the tree
  cells, 1,527 of them a single level apart and spread over sky and sea, which trees cannot reach, so
  they are rounding noise ahead of the post grain (the 39 larger ones sit in the exhaust glow); and
  1,272 from the sky skip and the texture removal together, 1,258 a single level apart. About 0.1 per
  cent of a frame at most in the worst pose, and none of it lies along the horizon, so the sky skip's
  margin is not the cause.
- **Parked backlog**, not shipped by `2412d91` and kept in `docs/notes/state-history.md` ("Backlog" and the
  17 September "Deferred" paragraph): the `landmark_granite`
  retint, generic buildings, cliffs and harbour refinement, and a simplification sweep. The Typhoon gear,
  pylon and canopy audit that stood here is done: `docs/notes/models-survey.md`.
- **Build-weight pass, 5 December 2026 (`fix/build`, landed on `master`, not pushed)**: checks owed after it is pushed, and choices
  that are the agent's, open to change by Charles. After landing, watch the first `Publish RANGE` run
  (the new `python tools/test_build.py` step runs on CI's Pillow 12.3.0 and numpy 2.5.3, not the
  versions on this PC), then confirm the paths filter in `.github/workflows/pages.yml`: a push of only
  `STATE.md` must start no run, and a README credits edit or any code push must start one; write the
  result here. Working choices: `MOBILE_SETTLEMENT_BUDGET` is 1,750,000 (the settlement is 1,615,920
  bytes), not the audit's 2.2 MB, so a re-export that adds about 135 KB fails the build until the
  constant is raised, which is the point of the assert; it sits with the R13 size-budget decision.
  Sky and concrete keep their q92 encoding so the picture is identical. The heritage skin is now a q90
  full-chroma JPEG: 22,703 of 921,600 pixels of the side view differ by more than 2 levels (maximum 29),
  see `out/land/heritage/jet-heritage-before.png` against `jet-heritage-after.png` under
  `out/2026-12-20-worktree-evidence/range-land/` in the main checkout (untracked); Charles to accept it or ask for a higher quality. The R19 desktop boot timing (one SwiftShader
  run each, slower after) is not settled: repeat `qa_boot` on the desktop tier on a quiet machine before
  ruling esbuild in or out. Any other branch that repacks the library must run
  `python tools/pack_library.py --strip-uv` afterwards.
- **Shell batch (`fix/shell`, landed on `master`, not pushed)**: R04 (the light gate) and R09
  (the MSAA ladder) were built, measured on a GTX 1660, gave nothing and were taken out; CLAUDE.md
  Gotchas has the numbers and says what would justify a retry. Left for Charles: whether the desktop
  SOUND button should read `SOUND ON · M` (the brief asked only for the help line; the reviewers
  disagreed), the R30 Ctrl binding, and whether leaving after a crash or on the stop screen should
  still prompt (the guard keys on `running`, which stays true there), which goes with the R33 sortie
  result.
- **Combat batch (`fix/combat`, landed on `master`, not pushed)**: the R44 remainder is closed on
  `feat/play-quality`: a gun round is swept from the target's saved `previousPosition` within the same step.
  The allocation probe reads about 36 MB over 7,200 steps (from 57.5 MB) with the seeker
  sequence hash `57297a0e99db24ee` unchanged; the rest is outside the brief.
- **Saved, not landed (20 December 2026)**: work that was uncommitted or on no branch, kept locally.
  `fix/hud` holds the first HUD attempt (superseded by `fix2/hud`). `saved/2026-12-20/main-untracked` holds
  `channel/` and `preview/` (11 December), `docs/inbox.md` and the audit report, all still untracked in the
  main checkout; whether `channel/` and `preview/` join the project is open.
  `saved/2026-12-20/wave2-proof-job` holds the before and after capture scripts for wave 2, and
  `saved/2026-12-20/qa-shell-base` an old QA chain that only a missing worktree's log still held. The logs
  and captures of the fix worktrees are in `out/2026-12-20-worktree-evidence/` (raw framebuffers left out).
  This repository is public: do not push these branches without reading them first.
- **The new look (`look`, 62fe6f7)** is not landed: it is a question for Charles, and it has to be rebased
  onto this `master` if he wants it.

## Next action

Charles decides whether to push `master` (which
publishes Pages); then watch the first `Publish RANGE` run and the paths-filter checks in the
build-weight thread, and do the phone checks above. The audit's open decisions (R30, R33, R34, R13,
R20, R16, R35 and R37, R36, R38, R40, R15) are listed in `out/2026-11-28-audit.md`.

4 November: look wave 2 DONE (wf_3aec4d10-73b). Committed on branch look in range-look-wt: 8cff15a (ground map, wall and roof colours, softer sun 0xffcfa6 at 2.7, HUD plate), 58cffbf (silhouette.json shot restored), 9777670 (share loop tooling). social/ (mp4 + poster) left untracked for the og-video branch. Gate 0 failures (27 cells, plus 24 heading cells). Open: V4 field pattern weaker than b380220 (10.5 vs 13.5 spread); St Helier mostly cream at V5; V9 teal sea wedge at shore (older fault?); laptop bench of the ground map owed. Pending Charles: sheet verdict, sun tie-break, og:video ship or re-render clouds. Nothing pushed.

4 November (later): Charles: "you can test locally, the fields did look fine but you can alwaus pull the survey map and use that and rerender sure". "rerender sure" answers "re-render then ship it all (og-video worker range support + audit fixes)": ship approved after the re-render. RUNNING wf_03fc5a52-1ed (task whe72i3ep), script workflows/scripts/range-look-wave-3-wf_03fc5a52-1ed.js, spec docs/specs/2026-11-04-look-build-3.md (98107fc on look). On completion: commit on look, then lead ships og-video branch rebased on master with new mp4/poster + Haiku alt text. Look waves 2/3 not shipped until Charles says.

4 November: sun tie-break answered: "A but i like B but b doesnt make sense with so much cloud i guess" (on V2: A = east, B = west). Default sun goes EAST (matches V7 B, also east). Follow-up for the look branch: where cloud covers the sun, damp the sea glitter and the key light to match, so a hidden sun never throws a blazing glitter path (the thing that made B read wrong). East fields: OSM tags them meadow; option 2 in research/2026-11-04-jersey-field-boundaries.md (colour meadow by parcel) awaits Charles.

4 November: SHIPPED a553862 to master (Pages CI success) and the proxy Worker (version 68e9c9e0): og:video = social/og-range-card-2026-11-04.mp4, og:image the card, audit fixes live. Checked live: Range bytes=0-1 gives 206 2; full GET 200 979,120 bytes video/mp4, immutable; both tags in the first 4 KB. Seam measured 1.3x the mean step on the decoded mp4 (raw frames 1.06); accepted, not visible at 30 fps. Charles to send the link to himself in iMessage to see it play. Look branch 62fe6f7 (waves 2 and 3) not shipped. Branch og-video (f43274b, museum Typhoon media) superseded.
