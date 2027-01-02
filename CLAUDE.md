# RANGE

A self-contained three.js flight demo: one Eurofighter Typhoon over Jersey at a wet dusk (Jersey
Airport, OpenStreetMap roads, buildings, harbour, sea walls and landmarks), a short sortie (take
off, fly the coast, gun, Brimstones and IR missiles, land). Since 12 September 2026 a Westland Wyvern
S.4 (sixteen RP-3 rockets, a torpedo) is the alternative aircraft, and the practice traffic is a
MiG-15, a Tu-95 and a Mi-24 on scripted loops (`src/traffic.js`), all of which respawn. Every mesh
is authored in Blender, textures are generated or baked, and the deliverable is one HTML file with
no external assets. Started
5 September 2026 in the Codex app, moved here on 6 September 2026. Public at
https://range.charlesbee.org and https://ccwbee.github.io/range/ (Pages deploys on every push to
master; the charlesbee.org address is the proxy Worker in `deploy/worker/`, which was needed while the
bundle was over Cloudflare's 25 MiB per-file cap and stays until Charles decides otherwise, see
`MAINTENANCE.md`); the phone version is `mobile.html`
beside it. Listed on the charlesbee.org hub. The specs live in `docs/specs/`: `2026-09-06-range-v2.md` is the base,
`2026-09-10-range-mobile.md` the tilt-to-fly touch version; `docs/DESIGN.md` holds the design
thesis, tokens and the primitive registry.

## Layout

- `index.html` loads `src/main.js` (dev). `dist/index.html` and `dist/mobile.html` are the bundled
  single files and `RANGE.zip` wraps the first with the three.js licence; all three are build
  outputs, gitignored, and GitHub Actions (`.github/workflows/pages.yml`) builds and publishes
  them on every push to `master` that changes more than the notes (a push of only `STATE.md`,
  `MAINTENANCE.md`, `CLAUDE.md`, `docs/`, `concepts/`, `screenshots/` or `deploy/` starts no run;
  README.md still does, since the build reads its credits).
- `physics.js`: rigid-body flight model with a rate-command fly-by-wire loop and three wheel
  contacts. `control.js`: the mouse-aim instructor. `src/sim.js`: the clock. Everything that decides an
  outcome (controls, flight, traffic, gun, stores, hits, reloads) runs in its 120 Hz step, and each frame
  is drawn between the last two steps, so code that draws reads a blended `flight.position` and code that
  decides never runs per frame. `Effects` is split the same way: `step` decides, `draw` paints.
  `src/damage.js`: what every store does to hit points, the one place a store's effect is set.
  A held phone and a mouse have a law each in `control.js`. The mouse gives a place to turn to. The phone's aim goes round with the aircraft, so `aimFromTilt` hangs what the hand asks (`lean`, `lift`, `climb`, `pull`) on the
  direction it returns, and `followHand` flies by those: a lean is a level turn and all of it the hardest the wing keeps up (`LEAN_SHARE`), a pull up to `HAUL_FROM` of its range an angle of climb, and past it a pull that goes on over the top. `copy` into another vector loses them, and the aim is then
  flown as a mouse's. `Instructor.over` tells upside down through the vertical (let go on) from upside down by a roll (righted); `flyApproach` is the help on the last kilometres, for a phone only:
  it lines up, holds the speed with the engine (`cmd.power`, the least the engine runs at whatever the lever says), and comes down only once the lever is too far back to stay level (`Flight.slopeToSpare`) or the hand pushes. Level with power on stays level.
  Its line gives way to a lean at once, between 2 and 9 degrees of the phone itself (`hand.tilt`, whatever the player's setting), and takes nothing back while the lean is held (`lining`); the one bank not given is the one that puts a wingtip on the ground or in the sea. What is still taken from the hand, and why, is listed in `docs/notes/feel.md`.
  `src/`: renderer modules (loader, world,
  aircraft, effects, engagement, camera, input, touch, hud, audio, post, main) and the Jersey data
  modules (jersey, roads, landcover, landmarks), which the bundler transforms per tier.
- The shell and its view: `src/main.js` owns the clock, controls, screens and lost-context steps, and all drawing goes through `View` (`src/view.js`: the
  published renderer's `World`, `Aircraft`, `Post`, shadow maps and shader warm-up). `rebuild/game/index.html` runs the same shell over the rebuilt picture: its
  import map puts `rebuild/game/view.js` in the place of `src/view.js`. The members, and who owns which file, are in `rebuild/picture/PLAN.md`, "The game in this picture".
  `rebuild/game/settings.js` holds that page's settings: how far the aircraft answers the hand (`input.sensitivity`, 1 on the published page) and the level.
  `rebuild/picture/picture.js` is the picture with no page in it; `rebuild/picture/main.js` is the page with the fixed poses.
- The ground (`docs/specs/2026-12-30-ground.md`): a touch is judged by how hard it is and never by which part it is. In `Flight.step` the wheels are springs as before, and the belly under each leg and the spec's `tips` (nose, wingtips, tail) push back and rub the same way
  (`SKIN`); only a closing speed past `STRIKE`, going over on its side, rising ground at speed or the sea loses the aircraft. `flight.scrapes` holds each point's touch, for what draws it (`wheels` in `rebuild/game/fight.js`: sparks from tarmac, turf from grass). A belly slide sets `onGround`, `landed`
  and the legs' `contact`, so the end screen, the sound and the rumble work as for wheels, and keeps the gear in. A leg that is not locked (`LOCKED`) carries nothing and is pushed back.
- The wheels are worked by `autoGear` in `src/touch.js`, once a step for every hand: down wherever `arriving` in `control.js` says so, at any speed but a pass's. Up by themselves after take-off, or once a landing was not made.
  A pass is `passing` in `control.js`: about the wheels' own speed or faster, no lower than some seconds ago (`flight.trend`), lever not shut. `autoGear` counts it up over two seconds in `flight.by`, 0 to 1, and drops it at once when it ends; the wheels, `flyApproach` and the stick's flare all leave a pass to the player. `pressGear` is the key and the button:
  it holds until the next take-off or landing, and a press within two seconds of the game lowering them, or five of its raising them, is taken as meant for that move. Near the runway `gentlest` bounds the way down for every hand (a firm push still dives), and `slow` works the airbrake on a fast arrival and the brakes once it is down with the lever shut.
- `src/pad.js`: a game controller (`docs/specs/2026-12-30-controller.md`, `docs/notes/controller.md`). Its mapping is pure; `PadLink` is the only part that touches the page and the shell gives it a few hooks.
  The stick reaches the instructor as the keyboard's demands and an aim (`StickFlight`), `control.js` untouched. The last thing touched has the aircraft. The page's `#padList` is its controls sheet, and `padWords` rewrites any hint or notice
  that names a key or the phone, so a new line of that kind goes in its table (`tools/test_pad.mjs` lists the lines it holds).
  A button's name is read from the controller's `id` (`buttonNames`). A PlayStation pad's four shapes are characters of their own that only `markup` draws, so a line that may name a button is written with `hud.words(el, text)`, never `textContent`.
  `padInUse()` gives the Gamepad in use, or null. An element of class `watchKey` prints the key that follows a weapon, or the controller's button.
  A stick is read from where it rests (`Reading.meet` and `settle`), the controller in use keeps the aircraft until another has a new press (`PadLink.pick`), and after the mouse takes over with no pointer lock `input.clickWanted` shows the cursor and the click line.
- `src/pace.js`: a phone's even thirty draws a second and the drawing size that follows the work. Only a view with `paced` uses it, which is the
  rebuilt picture's phone level; the published game keeps `src/quality.js`. `?size=1.5` holds a size, `?pace=off` draws on every refresh.
- The weapon camera (U, or the held weapon cap) is `MunitionCamera` in `src/camera.js`, with nothing of the page in it: it takes
  the weapons, a `surface(x, z)` height and a list of what they may hit, and holds on whatever a weapon's `strike` record says it hit (`{target, position}`,
  target null for a miss), up to `HOLD_HIT` seconds. Any new store must set `strike` when it goes off or its hit is not held.
  `held` is only the key or cap; whatever else takes the view (the map camera, a crash) goes in `taken`, so that a key still down
  afterwards does not jump to another weapon. The phone's hint is told the camera has the view (`watching`) and stops coaching.
  `src/rooftops.js` gives it a grid of roof heights, built on the first hold. `watched` is what the HUD marks.
  The eye brakes before a hit it can foresee (`foresee`), stops at one point chosen clear of the burst and of the target's way (`settle`), and then only turns
  and closes its lens; nothing may move it after that but one rise over what hides the target. `tools/test_hit_camera.mjs` measures its travel for every kind of target.
  `src/traffic.js` holds each type's `span` (its size, for the lens), `view` (the room its burst needs, for where the eye stops) and `death` (its tumble and fires). A part marked
  `userData.breakaway` in a target's mesh is thrown off at a kill by `effects.shed` and put back by `effects.mend` at respawn.
  The first of a `death`'s `fires` carries the kill's smoke; the last carries the trail of one that is hurt and flies on, so it sits where
  both sides show it. A flame near the ground needs a `floor` (`effects.fireFloor`), or the ground cuts it off along a line.
- Stop screens: `stopScreen` in `src/hud.js` writes paused, lost and landed with their buttons into `#status`. On the desktop a
  lost or landed screen calls `Input.release`, which gives the pointer lock back while the sim runs on (`released`), and a click on
  the view takes no lock until the screen is answered. `tools/test_input.mjs` and `tools/test_hud.mjs` hold this on stand-ins;
  only a real mouse shows what a browser does with the lock.
- Brimstones and their targets (`docs/specs/2026-12-31-brimstone.md`, `docs/specs/2027-01-01-salvo.md`, `docs/notes/brimstone.md`). SALVO is how they fire from the start (`engagement.salvo`, never put back by `reset`): the HUD's `chooseSalvo` boxes the targets in the circle into `engagement.boxed`, and one press (`Effects.dropSalvo`) queues one missile for each in `effects.leaving`,
  nearest first, one every `RIPPLE`. A queued one has no mesh, counts as `taken`, and stays on the rack if its target goes, on a pause, a crash or a new sortie (`holdFire`). Each keeps the press that sent it (`volley`), by which the HUD counts one notice. The marks are the target's own: `.salvo-box` is a child of its group, placed by `Hud.settle` with the diamonds, so a box does not move as it becomes one.
  SINGLE, chosen in the cockpit (beside BRIMSTONE on a phone, F on a keyboard, D-pad left on a controller), is one press, one missile, one target, and a test or a pilot that fires at a named target sets `engagement.salvo = false`. For SINGLE, `Engagement.seek`, ten times a second, sets `engagement.next`, the target the next press takes (the one picked with T first,
  else the nearest to the aircraft's way that has none coming and can be reached; when all have one, the one that needs it most), or `refused`, why there is none. A missile keeps `bomb.target`; `steer` aims it where that will be, and one whose target has gone takes another once.
  `brimstoneStep`, `leaveBy` and `BRIMSTONE` in `src/engagement.js` are its flight (`leaveBy` gives each a line of its own out to its side before it comes round, which is what sets a salvo apart in the chase view; the last of a salvo burns the rest of its motor gently after `alike` seconds, so that the one followed sees the others hit), `src/brimstone.js` its model and racks. The racks refill 25 s (`STORE_RELOAD`) after the last has gone while a missile can fly for 45 s, so twelve can be in the air and `rebuild/game/bodies.js` makes that many.
  A mark the player depends on is never dropped: `Hud.under` and `spread` hold the bracket (`next`) and the diamonds (`taken`) clear of the picture's edge and the screen's print, in dashes; no two share a place (`Hud.settle`: the next one's diamond goes with its bracket, a diamond stays at its target where it can be told from the others, and the rest take the nearest free place, in dashes); a diamond is drawn through the land, and the next target's name is written
  above and below its bracket, or clear of the aircraft and the bracket when the aircraft would be under it (`placeApart` in `src/hud.js`), with a line only where one crosses no letters and not the aircraft. No hint asks for a press that would be refused: both tiers go by `engagement.next`, and the phone's also falls silent while its cap reads HOLD.
  The view that follows one stands close behind it (`MunitionCamera`, for a `guided` weapon).
- The vehicles that drive are `src/convoy.js`: `WAYS` has one closed way a vehicle, by its place in `effects.targets` (the first two stay on their pads), and a place on a way is a function of its own clock alone, so `ahead` can say where one will be. A vehicle's `position` is its mesh's own vector.
  The page stands each on the ground it draws (`stand`, `drawnGround` in `rebuild/game/bodies.js`, which follows the triangles of the level in use). After any change to a way, to the ground, or to what stands on it: `node tools/test_convoy.mjs`.
- `src/airframes.js` is the airframe table: `SPECS.typhoon` and `SPECS.wyvern` hold everything that
  differs between the two aircraft (throttle ceiling, reheat, stores, rounds, mass, wing and
  coefficients, inertia, control limits, wheel contacts, strike points, thrust, gun, store and
  the help wording). `Flight.spec` returns the entry for `flight.airframe`
  (a name the table does not know flies as the Typhoon) and all code reads fields of it; nothing
  compares `airframe === 'wyvern'`. A third aircraft is a new entry there, a mesh in the library and a
  line in `AIRFRAME_LEGENDS` in `src/main.js`. `tools/test_airframes.mjs` pins the figures the
  Typhoon flew before the table existed; `tools/test_wyvern.mjs` holds the Wyvern to the published S.4.
- `assets/RANGE.blend` (Git LFS) is exported by `tools/export_meshes.py` to `assets/meshes.json`
  plus `meshes.bin` (version 2, untracked), which `tools/pack_library.py` packs into
  `assets/library.json` plus `library.bin` (version 3, tracked, the one format the loader reads).
  `tools/model_range.py` and the `model_*.py` and `build_*.py` scripts author the meshes. The
  abandoned atlas bake lives in `_archive/abandoned-bake/`.
- `tools/coast_models.py` (Noirmont, Fort Henry, the St Ouen's sea wall, every other mapped bunker, gun
  pit and coastal tower), `tools/castle_models.py` (Elizabeth Castle, St Aubin's Fort) and
  `tools/fleet_models.py` (ASRAAM, the three traffic aircraft, coaster, airfield vehicles, control tower,
  repairs to other assets, the skin on the pylons and gear doors) hold shapes as plain geometry on `tools/shapes.py`, with their sources and what is an
  estimate. `tools/model_coast.py` puts them into the blend and exports, in one Blender run of about
  two minutes; it can be run again. `assets/bunkers.json` (from `tools/prepare_bunkers.py`) lists the
  mapped buildings that are not houses, which the settlement leaves out.
- `assets/typhoon/`: a new Typhoon in the packed library's format, in three levels with its own webp
  textures, written by `python tools/typhoon_model.py` (numpy, scipy, numba and Pillow, no Blender; `--draft` for shapes only) from
  `typhoon_model.py`, `typhoon_pack.py` and `typhoon_surface.py`. The bundled game does not load it yet; the rebuilt picture does, through `rebuild/picture/jet.js`, from files that
  `python tools/picture_jet.py rebuild/picture/data` repacks after any change to the model.
  `typhoon_markings` holds the roundel and fin flash apart from the paint, `typhoon_glow` the light of the lit nozzles.
  `docs/notes/typhoon-sources.md` has its sources, its rules of origin, what wiring it in needs and its faults.
- The Wyvern: `tools/wyvern_models.py` holds every part as plain geometry with its place on the painted skin, its
  hinge and its mounts (sources and estimates at its head). `python tools/wyvern_skin.py` paints
  `textures/wyvern_skin.png`, `wyvern_bump.png` and `wyvern_orm.png` from those shapes in about 70 s, so run it again after a
  shape or a chart moves. `blender -b assets/RANGE.blend -P tools/model_wyvern.py` puts the parts in and
  exports; `python tools/model_wyvern.py --preview out/preview/library.json` does it without Blender, and `--report`
  prints the mounts. `src/wyvern.js` assembles it: hinges from the library's `pivots`, mounts in
  `WYVERN_MOUNTS`, `gearStages` for the order of doors and legs, and a disc in place of the blades once they blur.
- `assets/enemies/`: new traffic aircraft in the packed library's format, each in three levels with its own webp textures, worn, wet and scorched,
  and parts that come away. `python tools/enemy_<name>.py` writes one (no Blender); `tools/enemy_shape.py`, `enemy_pack.py`, `enemy_surface.py` and
  `enemy_sheet.py` are shared. The published game does not load them; the rebuilt page does, through `rebuild/game/enemies.js`. `docs/notes/enemies-method.md` says how to add one,
  `docs/notes/enemies-sources.md` what wiring them in needs. `tools/test_enemies.mjs` is chained; `python tools/test_enemies.py` rebuilds and compares every byte.
- `textures/`: generated tiles and sprites (`concepts/prompts.json` records the prompts),
  `tools/textures_fallback.py` writes procedural stand-ins for any that are missing.
- `concepts/`: the five concept frames the demo is matched against. `screenshots/`: the matching
  staged renders and `frame-timings.json`.
- `social/`: the link-preview media, `og-range-card-2026-11-02.jpg` (og:image, title card 1) and
  `og-range-card-2026-11-04.mp4` (og:video, a 6 s loop whose frame 0 is that card, made by
  `tools/thumb/loop.py` on branch `look`), both 1200 × 630.
  `index.html` names them in its `og:` and `twitter:` tags, directly after the meta description so
  they sit inside the first 4,096 bytes of the 25.2 MB desktop bundle; `tools/build.py` asserts that
  for both bundles and copies the folder to `dist/social/`. To replace them, add new files with a new
  dated name (the Worker caches `/social/*` for a year as immutable, so a name is never reused),
  change the URLs and the alt text in `index.html`, and leave the old files until the new ones
  are live. The Worker cuts the mp4 into byte ranges itself (`serveRange`, copied unchanged from
  `do-less\deploy\worker.js`; `node E:\claude-projects\_tools\check-serve-range.mjs` guards the copy).
  Nothing claims a client plays the video until the link has been sent in Messages, Discord,
  WhatsApp, Slack, Signal, X and LinkedIn and the result recorded.
- `vendor/three.module.js`: three.js r160, the only runtime dependency, which the dev page and the tests
  import. `vendor/three.module.min.js` is the same release's npm minified build (identical export list,
  checked by `tools/test_build.py`), and is the one `tools/build.py` bundles.

## Conventions

World +Y up, runway along −Z, heading 000 is −Z, coast at +X. Body +X right wing, +Y up, −Z nose;
meshes are authored in Blender directly in that frame. Aero signs (p, q, r, α, β, φ) and their
mapping to the body angular velocity are in the spec, section 0. British English, no em dashes,
no pill labels, no decorative dots, no emoji icons.

## Run

- Tests: `node tools/test_flight.mjs` (physics, instructor, engagement, touch, library, world, fleet
  and shore acceptance tests, chained; every line prints `PASS`). This is the project's check command.
  The chain ends with `test_gun.mjs` (the gun's rate of fire at five frame rates) and `test_input.mjs` (the M key, the
  sound state and the leave prompt), so this one command covers them.
  `tools/test_world.mjs` (chained from it) calls the terrain, tree-cell and clutter-cell builders and
  asserts what they return, not how the world looks. `tools/test_shader_inject.mjs` (also chained)
  builds the library, world, effects and aircraft in node, records every `onBeforeCompile` hook,
  runs each over three.js's real shader sources and again over sources with a chunk renamed, which
  must throw. `tools/test_airframes.mjs` (chained) flies the Typhoon and asserts the figures
  pinned from before the airframe table, then calls the renderer modules that read the table.
  Also chained: `test_typhoon.mjs` (its rudder and wheels turn the right way as drawn, and its elevons settle near the stall),
  `test_wyvern.mjs` (top speed, stalls, take-off, landings and the packed model standing on
  its wheels, a hard turn and a held stall), `test_sim.mjs` (one sortie at 30, 60, 120 and 144 frames and on an uneven clock),
  `test_hit_camera.mjs` (the hold on a hit, from `test_engagement.mjs`),
  `test_damage.mjs` (every store on every kind of target, and what a kill throws off) and `test_tiers.mjs` (the desktop's and the
  phone's hints speak, fall silent and turn for home on the same conditions).
  `tools/test_hud.mjs` (chained, on a stand-in DOM) holds the HUD to no writes when nothing changed and
  to target labels that give way to the player's jet.
  `python tools/test_build.py` tests the bundler's helpers (texture encoding, the phone settlement
  budget, the minified three.js, the JSON.parse data modules, the import-form and unique-stem
  asserts); CI runs both.
- How it flies in the hand: `node tools/test_handling.mjs [folder]` (chained, about a minute; a folder with an earlier `control.js`, `physics.js`, `src` and `vendor` should fail). `node tools/landing_pilot.mjs FOLDER [many] [--each]` lands both aircraft
  many times with a late, unsteady hand, by tilt, mouse and controller, and says what lost each one (`--beginner`: wheels up, 300 to 470 km/h, off the line, the throttle forgotten; by dragged finger too; `--firm=2 --slow=.1`: a thumb twice as heavy and a tenth of a second later); `node tools/probe_invert.mjs FOLDER` (a full path) prints how it comes back from upside down. After a change to `followHand`, `carryOver` or `righting`, run all three.
- What a lean gives: `node tools/test_feel.mjs [folder]` (chained, about 20 s; an earlier version should fail): turn, height, load, every step of the lean, a nodding phone, a lean out of a climb, low over the sea, every degree on the way in, the runway against the same flight 600 m higher, load and roll, and the hand's delay. `--record FILE before=DIR live=DIR new=DIR`, then `python tools/feel_chart.py FILE OUT.png`, draws versions side by side.
  Compare landings over 800 and not 200 before calling a small change nothing: 200 swing by two in a hundred.
- The ground: `node tools/test_ground.mjs [folder]` (chained, about half a minute) slides, bounces, scrapes, runs off the runway and flies into hills; a folder with the version before it should fail most of it. `qa_fight.mjs --scenes belly,belly-grass,tip,wheels-grass` photographs it.
- Brimstones and moving targets: `node tools/test_strike.mjs [folder]` (six quick presses to six targets from each way of flying, a driving target, what is refused and what is marked, and a salvo: that every missile is seen at once in the chase view, hits, passes clear of the aircraft, and that the one followed sees the others go off) and `node tools/test_convoy.mjs [folder] [--spoil way|pace|ground]` (ten minutes of every way: speed, turns, what is solid within 6 m, every wheel
  on the ground as each level draws it) are both chained; a folder with an earlier version, and each spoiling, must fail. `node tools/qa_strike.mjs --out DIR [--tier phone] [--screen 667x375] [--over DIR] [--parts strike,drive,burns,salvo]` (oracle) does it in the page with real keys, taps and a pretended controller, reads the names' own boxes against the mark and the aircraft, and photographs the vehicles. `salvo` is not run unless asked for: it reads the boxes, the launch in the picture, the hits and the notice from a press to the last hit, and photographs them.
  A press takes whatever is marked, so a script that stages a miss must see that nothing is marked (`tools/qa_holds.mjs`). An `--over` folder must not lie in `out/`, which a job does not take with it.
- The three open bays: `node tools/test_bays.mjs [folder]` (chained) and `python tools/test_bays.py [folder]` (needs OpenCV; not in the chain) read the painted ground and shore maps and fail on
  rock the map does not have. The bays' edges are in `tools/bays.json`; after changing them, delete `reef.npy` from the bake folder and bake again, or the old mask is used. Run `picture_place.py` after `picture_kit.py`:
  it takes away the plants whose ground has gone.
- The aircraft in the picture: `node tools/test_picture_jet.mjs` (chained) reads surfaces, wheels, wells and levels back from
  the drawn corners.
- The engines in the picture: `python tools/picture_fire.py --out out/fire` (offscreen, not in the chain) checks what the reheat may light,
  counts the diamonds and must fail with `--leak`. After a change to the model's shape, `tools/picture_jet.py` bakes the light again.
- The new Typhoon: `node tools/test_typhoon_model.mjs` (chained) loads `assets/typhoon` into the game's own
  `Library` and `Aircraft`. `python tools/test_typhoon.py --prove` (needs numpy; not in the chain) checks the shape and
  shows each check failing on a spoiled copy; `--rebuild` checks that a build repeats byte for byte.
  `python tools/typhoon_sheet.py --set all --out out/typhoon` draws the preview sheets offscreen; `--before DIR` adds a
  sheet against an earlier build, `--plain` leaves the national markings off.
- A controller: `node tools/test_pad.mjs` (chained) holds the mapping and flies the stick on both aircraft, a whole sortie among it. `node tools/qa_pad.mjs --out DIR [--tier phone] [--over DIR]` (oracle, no build needed) pretends
  `navigator.getGamepads` in the rebuilt page on both levels: every button, the menus, taking over and giving back, and going away. It waits on frames drawn, not on the clock, so a slow machine passes. Only the owner's controller can show a phone.
- Render cost and before/after pixels: `node tools/qa_render_counts.mjs --out DIR [--tier desktop|mobile]
  [--poses coast,landing,...] [--stress]`, then `--compare DIRA DIRB`. It reports whole-frame triangles and
  draw calls (`renderer.info`, both shadow passes included) and stores the framebuffer, so `--compare` counts
  differing pixels; never times, since headless runs on SwiftShader. Run it only through the runner
  (`--machine browser`), which sets `JFD_DESIGN_QA`. Capture each build twice: a pixel that differs between
  two runs of one build is noise (the HUD marker, exhaust and cloud sprites), and only a pixel that is the
  same in both runs of each build and differs between the builds is a change. Compare builds captured in
  one runner job: the same bundle captured in two jobs differed by 60,000 to 1,000,000 pixels in the sea
  poses (and by a call and ten triangles in the phone `coast` pose), so a cross-job comparison proves nothing.
- Shell QA: `node tools/qa_shell.mjs --tag name [--check] [--perf] [--angle d3d11]` runs the built
  bundles with `requestAnimationFrame` and `Math.random` pinned and asserts the controls sheet clears
  the systems readout at 1440x810 and 1280x720, a paused still frame skips the shadow passes (draw
  calls from `renderer.info`), the M key and both SOUND buttons agree, a running sortie asks before
  leaving, the no-WebGL box has no RELOAD button. Without `--check` it only
  measures; `--perf --angle d3d11` adds frame times and belongs on a machine with a GPU. It writes
  `out/shell/<tag>.json` and PNGs. The browser QA scripts read the shared harness from
  `JFD_DESIGN_QA` when it is set (the runner sets it) and from `../../design/tools/qa` otherwise.
- Allocation probe: `node --expose-gc --min-semi-space-size=128 --max-semi-space-size=128 tools/alloc_engagement.mjs`
  prints the heap bytes `Engagement.update` allocates over 7,200 steps with the seeker on and the
  traffic flying, and a hash of the seeker's target and lock sequence. A saving must lower the bytes
  and leave the hash unchanged. Heap bytes include V8's boxing of doubles in code that has not yet
  tiered up, so compare runs of the same probe rather than reading the figure as object counts.
- Runner chains: Miner1 and BaseBee have no Python (`python` there is the Store stub and exits 9009),
  so a job through `_tools/remote-runner/run.py` that includes `python tools/build.py` fails on them.
  Build on this PC, which has Python. `dist/` is gitignored, so the runner never syncs it either, and
  the browser harnesses (`qa_fleet.mjs` and the rest) need it on the runner: ship it for the job with
  `git add -N -f dist/index.html dist/mobile.html`, then `git reset -- dist` once the runner's log
  shows the tree staged (it stages when the job leaves the queue, not when it is queued). `qa_render_counts`,
  `qa_shell`, `qa_hud_feedback`, `qa_hud_mutations`, `qa_touch`, `qa_ui`, `qa_boot`, `qa_weight`, `qa_black_frames`, `qa_fleet`, `qa_east_coast`,
  `qa_pause_menu`, `qa_stop_screens`, `qa_refinement`, `qa_play`, `qa_models` and `qa_wyvern` all read the design library's `cdp.mjs` from
  `$JFD_DESIGN_QA`, which the runner sets.
- Play QA: `node tools/qa_play.mjs [dist-dir] [out-dir]` parks both aircraft on both tiers, drives the
  same take-off roll at 30 and 60 frames, and checks the map camera, rocket damage and the target bar.
- On the older page (not the rebuilt one) the tilt frame recentres on a screen turn (`screen.orientation` change, `orientationchange`, the
  return from portrait). `tools/test_touch.mjs` drives that through the real constructor with the page
  stubbed, but only a phone shows that the next sensor sample reads level: on the Pages URL (sensors
  need a secure context) turn the phone between its two landscapes and check the aircraft stays level
  without RECENTRE.
- On the rebuilt page the picture is held to the phone (`src/stage.js`): the hold is one of the screen's two landscapes, and a turned page moves neither it nor
  the tilt frame; in flight only a phone turned end for end from level does, level being the hold's unless RECENTRE was pressed at another. A new sortie from a stop screen keeps
  the frame; ENTER takes a new one. `tools/hold_sweep.mjs` (run by `test_stage.mjs` and `test_touch.mjs`) takes every order a turn arrives in, then plays what an order cannot say.
- Verification runs in Brave, not headless Chrome (OPERATING_RULES, 22 September 2026): from `dist`,
  `python -m http.server 8099 --bind 127.0.0.1`, open `http://127.0.0.1:8099/index.html` (or
  `mobile.html?touch=1`) in the extension's tab and evaluate `tools/check_polish.js` there. That tab
  reports itself hidden, so animation frames never run in it: drive frames with `range.renderOnce(dt)`
  or `range.tick(now)`. `tools/check_water.js` stages the sea's fixed poses (`seaPose('open80')`,
  `open350`, `open1000`, `coast`) at a pinned wave phase for before and after shots. The headless
  harnesses below run only when Charles asks for them.
- Browser harnesses against the built desktop bundle, each asserting zero console errors:
  `node tools/qa_fleet.mjs` (Wyvern renders, rocket and torpedo release, the coastal views, into
  `_archive/expansion-qa/`), `node tools/qa_hud_feedback.mjs` (metric readouts, the kill
  confirmation at four widths, the chime's waveform, munition-view marker tracking) and
  `node tools/qa_east_coast.mjs` (Gorey and St Catherine views). `node tools/qa_hud_mutations.mjs`
  counts the HUD's DOM changes over 300 driven frames (the phone page, about 5 a frame). Against both bundles:
  `node tools/qa_ui.mjs` (a tap on each switch knob toggles it, the stop-screen cap, the desktop
  help sheet, the load gauge's end state; renders into `_archive/ui-qa/`) and
  `node tools/qa_black_frames.mjs` (reads the real framebuffer: nine poses, an explosion over the
  canopy, a WebGL context loss and restore, and on the phone a deterministic `range.tick` drive
  that asserts the canvas is never resized after a draw).
- Hit camera: `node tools/qa_hit_camera.mjs --out DIR [--tier desktop|mobile] [--scenes mig,bear,...]` stages a hit on each kind of
  target in both built pages and photographs eight frames of the hold; through the oracle only. It fails on a hold that is not
  4 seconds, a console error or a shader built late. The hold's framing is judged from the pictures.
- Whole holds in the rebuilt page: `node tools/qa_holds.mjs --out DIR [--tier phone] [--scenes mig-head-on,ship,...]`, through the oracle only, then `python tools/hold_sheet.py DIR` here for
  a sheet of each, from before the hit to the last frame. It fails on an eye that moves after its stop, a target outside the middle half, a wrong length or a picture started afresh.
- What the rebuilt page loads before ENTER, by kind: `node tools/qa_download.mjs --out DIR [--over DIR]`. `--over`, here and on `qa_holds.mjs` and `picture_shots.mjs`, serves an earlier version's files from a folder in the tree, so that two versions are compared in one job;
  the folder must still be there when the job runs, as a job on this machine reads the tree and not a copy.
- Ground and paint in blocks on the card (`rebuild/picture/squeeze.js`: fine blocks on the desktop, plain ones on the phone level): `node tools/qa_blocks.mjs` (browser job, any card) packs real tiles and reads them back, whole and in strips;
  `python tools/test_blocks.py` checks the packing arithmetic without a browser. `--over DIR` also works on `game_costs.mjs`, `qa_game.mjs`, `qa_fight.mjs` and `probe_takeoff.mjs`.
- `rebuild/picture/data/plants_phone.bin` is cut from `plants.bin` by `node tools/phone_plants.mjs`. Run it again after `plants.bin`, `place.json` or the bare ground round a landmark changes.
- The game over the rebuilt picture: serve the folder and open `/rebuild/game/index.html` (`?tier=desktop` or `?tier=phone`, `?touch=1`).
  `node tools/qa_game.mjs --out DIR [--tier phone] [--time]` plays it with real keys or taps, loses its graphics context twice, and changes level; through the oracle only, no build needed.
  Chained: `test_pace.mjs` (a pretended clock and work) and `test_game_view.mjs` (both views answer the same calls, and a sortie runs over the rebuilt aircraft).
- The fight in that page: `node tools/qa_fight.mjs --out DIR [--tier phone] [--screen 667x375] [--scenes kill-mig,gun] [--time]` (`--scenes follow-light` follows a missile off each rack through its first second and fails on a hard edge in the engines' light) stages each enemy, weapon, burst and a whole hit-camera kill and fails on a weapon that is not drawn (prove it with `--off`, and with `--idle`, which never fires) and on smoke whose picture has not come (`--break smoke` must fail);
  through the oracle only. `node tools/test_fight.mjs [glslang]` is chained.
  The scorch marks are a pool (`Burns` in `rebuild/game/ground.js`): everything asks every frame and the places are shared out once, at the end of the frame, burns before cold pits and the nearest to the eye first. A patch keeps which pieces of land it was laid on (`drawnOver` in `rebuild/game/bodies.js`); when another is drawn under its square `end` lays it again, nearest first and at most two a frame (`AGAIN`), a frame after the land changes, as the fight is brought up to date before the land. `node tools/test_burns.mjs [folder]` (chained) holds that none is laid or changed while the picture does not call for it, and that once the ground is drawn anew every corner is soon over it again; `qa_strike --parts burns` looks at six burning targets. `node tools/game_pack.mjs` writes `rebuild/game/data` again after the packed library or an enemy changes.
- A whole sortie by real input: `node tools/qa_sortie.mjs --out DIR [--tier phone]`, about seven minutes in real time on the desktop and up to half an hour on the phone level, through the oracle only. `--parts mig` flies one part after take-off; `--break gun|bomb|missile|blunt|view|picture|warm`
  sends the page a spoiled game and must fail. `tools/test_sortie.mjs` (chained) flies the same pilot (`tools/sortie_pilot.mjs`) on the bare simulation; `--dry --trace` prints where it goes. Change the pilot there first.
- Frame times by phase, every frame kept: `node tools/play_frames.mjs --out DIR [--tier phone] [--over DIR] [--pairs 2] [--size 1] [--starts cold,warm] [--card "NAME"] [--why]` flies that sortie, through the oracle only; `--sum DIR` makes the tables again with no browser; `--stall 800 --parts take-off` proves a stop is seen. Sums in `tools/frame_log.mjs`, held by `tools/test_frame_log.mjs` (chained).
- Handled awkwardly: `node tools/qa_awkward.mjs --out DIR [--tier phone] [--parts pause,crash]` pauses and loses the context while a hit is watched, restarts with keys down, reads every target mark against the readouts at three sizes, and
  crashes on land and at sea. About five minutes, through the oracle only. `tools/test_words.mjs` (chained) fails on a name, tool, document path or dated decision in anything that ships.
- The new page's screens: `node tools/qa_panel.mjs --out DIR` photographs every screen at 1920 x 1080, 1440 x 810 and 844 x 390 over the runway, the sky and cloud,
  presses every control and fails on text over text, text off its box, a console error or a missing file; then `python tools/contrast.py DIR` here. `--still` takes the picture
  `rebuild/game/loading.webp` is made from (take it again if the start view changes); `--time` weighs the panel shown against hidden. Through the oracle only.
- The new page's buttons and caps: `node tools/qa_buttons.mjs --out DIR [--parts phone,fingers,desktop,shots]` flies off and fires with real touches and keys, and fails on a button
  ground that is not there at ENTER or does not fade, on anything that moves as it goes, or on a cap that does not say to hold, follow on a hold or press on a tap; `shots` photographs each state at every size with the notch on either side, then
  `python tools/contrast.py DIR/contrast --check` here. Through the oracle only. The page says it has these by `data-watch` on its body; the older page has no such mark.
- Stop screens: `node tools/qa_stop_screens.mjs` drives pause, lost and landed in both built pages with real clicks, taps and
  keys, and fails on a button that does nothing or a pointer lock not handed back or not taken again. Through the oracle only.
- Boot timeline: `node tools/qa_boot.mjs [--tier desktop|mobile] [--throttle 4]` prints each gauge
  stage with its time, the long tasks, the longest main-thread gap before ENTER and
  `range.bootTimes` (textures, compile, first frame, the world's stages). The headless GPU is
  SwiftShader, so shaders and the first frame are CPU work there and totals swing with machine load:
  compare the longest gap and the stage order, not the totals. `range.bootTimes` in a phone's own
  console is the real-device number.
- Bundle: `python tools/build.py` (writes `dist/index.html` and `RANGE.zip`, then the lighter
  `dist/mobile.html`; `--tier desktop|mobile` writes one; prints the byte counts, asserts the size
  budgets and no external references; packs the library first when the Blender export is newer).
- Release of the rebuilt game: `node tools/release.mjs` writes `dist/site` (what goes in is found by what the page asks for; its head says how), `tools/test_release.mjs` is chained, `node tools/qa_release.mjs --out DIR` opens it
  at every address and `qa_sortie.mjs --site dist/site` plays it, both through the oracle as `node tools/release.mjs && node ...`, since the build needs no Python. `node tools/release_check.mjs URL` compares a served copy with the build, and `node tools/qa_moved.mjs --out DIR` (oracle) takes the files away under an open page.
  `tools/map_data.mjs` lists the map files the credits page offers; a new file made from the map goes there. Hosting is `deploy/site`; steps are in
  `MAINTENANCE.md`. Every built page has a policy with the hash of each script written in it, so an inline handler (`onclick="..."` in markup) never runs there.
- The loading screen: `node tools/release.mjs && node tools/qa_loading.mjs --out DIR [--parts desktop,phone,turned,missing,dead]` opens the build over an ordinary line and fails on a gauge that stands still, a missing file or dead line that is not said, or a reload that does not come back (oracle).
- An iPhone's screen: `node tools/release.mjs && node tools/qa_phone_screen.mjs --out DIR [--only home,tall,bars,low,small,late,manifest,upright,upright-other,banked] [--break late|manifest|hold]` (oracle); what only a phone shows is in `MAINTENANCE.md`, "On an iPhone".
- The island tour (ISLAND TOUR on the rebuilt page's first screen, `#menuTour`, and on its pause screen, `#startTour`): `startTour` tells the two apart by `running`, and from the first screen begins nothing, asks for no tilt, pointer or full screen, and wakes only the sound (`audio.glide`: the air and no engine). `Audio.start` is silent until told what is to be heard, so ENTER says it (`audio.stand`): on the desktop nothing steps, and nothing else would speak, until the mouse has taken hold of the view. `endTour` is the one way out of either, so whatever must be put back is put back there. `Touch.syncWakeLock(false, true)` keeps the screen on with nothing flown. The way round is `WAY` in `rebuild/game/tour.js`, one row a point (`[x, y, z, speed, what it looks at, lens]`), and `SIGHTS` has the places. `about(name, radius, height, from, sweep, rate, lens)` writes the rows of a circle round a place, its angles 0 south, 90 west, 180 north; a pan of more than about 30 degrees a second after one needs a row that looks at nothing between them. `startTour`, `tourFrame` and `endTour` in `src/main.js`
  drive it; `view.alone` leaves out the aircraft and the fight, and `land.hold` keeps the ground round the paused aircraft. The paused flight is never stepped, moved or handed to it. `Look` (in `tour.js`) turns the view from where the tour looks and brings it back; it never touches `input.look`. `tourGo` goes to the place before or after: `Tour.trip` flies on along the way if that can be done in five seconds, keeping the rate it is asked at (pressed just before the place, it eases off a little past it), and otherwise the tour goes dark, `tourLand` puts the eye there and it waits for the ground as at its start. With less movement asked for it always goes dark, and a view still held turned stays turned through both. A place may be passed twice in a lap (St Helier is), so a sight is found by its index and not by its name. After a change to the way: `node tools/test_tour.mjs [folder]` (chained: no jump, clear of ground and
  buildings, each place held in the middle and in the open, never more than 25 seconds without a name, the whole breakwater in the picture and Mont Orgueil's foot in the open; a folder with an earlier version must fail), then `node tools/qa_tour.mjs --out DIR --parts quarters,stills --every 8` and look at the pictures (`quarters` is each circle at its start, quarters and end; `film` two circles as pictures). `look` is dragging, the arrows, the keys and the controller, each of its own `--break` to fail, and `calm` is an arrow with less movement asked for (`--break quick`). `--parts play` flies two laps in real time (about 18 minutes), `ways` and `odd` are every way in and out and what may happen meanwhile (each `--break` must fail), from the paused flight and then from the first screen (`--from flight|menu` for one of them), `sound` what is heard from ENTER until the aircraft first moves, with a tour before it and without (`--break idle` on the desktop), `both` sets the first seconds of a tour from the two beside each other, `shapes` the first screen, the pause screen and the tour at the phone sizes, `runway` that no shadow of the aircraft is left (`--break shadow` must fail), `labels` the text over every place for `python tools/contrast.py DIR --check` (oracle). `--line 10` flies the laps over a line of 10 Mbit.
- ENTER takes the eye from the first screen round to behind the aircraft (`ChaseCamera.enter` in `src/camera.js`, only for a view with `enters`): the usual camera runs underneath from the first frame and the move is laid over it, so the aircraft can be flown meanwhile. Whatever steers by the camera reads `chase.pilot`, never the camera itself, or it flies off to the side. The turn is kept from frame to frame (`entry.round`): worked out afresh by the shorter way, a look round to the right took the eye across the aircraft in one frame.
  An iPhone lays its tilt question over the page at ENTER, so the move waits for the answer (`Touch.asking`, `ChaseCamera.waits`; `qa_start --tier phone --parts asked`).
  Checks: `node tools/test_start.mjs [folder]` (chained; a folder with an earlier version must fail) and `node tools/qa_start.mjs --out DIR [--tier phone] [--over DIR]` through the oracle (`--break cut|aim|panel|still`, `across` with `--parts round` and `resume` with `--parts again` must each fail; `film` for pictures of it). After a pause a step of the eye is held against the time its picture stands for (`range.pace`), not the time between two animation frames.
- The card a phone shows while the game sounds is `src/card.js`, for a view with `card` (the rebuilt page): the seconds until a missile hits (`engagement.countdown`), plain black otherwise, and gone when the page is left. iOS turns the picture over at every change and takes eight changes a second at the most. Checks: `node tools/test_card.mjs` (chained) and `node tools/release.mjs && node tools/qa_card.mjs --out DIR` through the oracle (`--break suspend` must fail); only a phone shows the island.
- A controller's rumble is `src/rumble.js`: the figures in one table at its head, `mix` (pure), `Reader` (what has just happened, by comparing the world with a frame ago, so a new event needs no call in the fight's code) and `Rumble`, which sends at most about twenty effects a second,
  a held level again before it runs out, and one stop. `update(flying, lost)` is called once a frame; `lost` is the lost sortie's screen, which ends the crash. `new Rumble(world, pad)` takes a function answering the controller in use or null (`padInUse` in `src/pad.js`). The switch is `#rumbleSwitch` on the pause screen (`rebuild/game/settings.js`), there only with motors.
  Checks: `node tools/test_rumble.mjs [--out DIR]` (chained; spoils its own copies), then `python tools/rumble_chart.py DIR` draws the sortie to judge by eye; `node tools/release.mjs && node tools/qa_rumble.mjs --out DIR` (oracle; `--break stop|gun|refuse|short|skip` must each fail). How browsers drive the motors is in `docs/notes/rumble.md`. What it feels like only a hand can say.
- The test version, which records how it runs: `node tools/release_playtest.mjs` writes `dist/playtest` from the release and adds `rebuild/playtest/recorder.js`; nothing in the game may import that file, or the live build would carry it.
  `deploy/playtest` serves it and takes the records, `deploy/playtest/record.js` is the list of what a record may hold (a new field goes there and in the recorder, or every record is refused), `tools/playtest.mjs` turns a session into a page.
  `node tools/qa_playtest.mjs --out DIR [--parts refuse,link,notice,sortie,turn,ended,cost,cut]` proves it against `wrangler dev`, through the oracle; `tools/test_playtest.mjs` is chained. Only a page opened with `#key=` and the Worker's `KEY` records; opened without, `window.playtest` is not there. Steps are in `MAINTENANCE.md`.
- Library: `python tools/pack_library.py` packs the Blender export into `assets/library.json` and
  `library.bin`; the exporter calls it itself at the end of `tools/export_meshes.py`. Settlement parts
  whose material has no texture map carry no uv (`drop_unused_uv`); `python tools/pack_library.py
  --strip-uv` applies that to the packed library in place when the export is not in the tree.
- A sortie with numbers: `node tools/probe_sortie.mjs [typhoon|wyvern] [--hz 60] [--verbose]` flies taxi, take-off, hard
  turns, stall, dive with rockets, torpedo and landing through the real clock, instructor, camera and model, and
  prints control reversals, jerk, g and where the aircraft stands in the picture. `node tools/qa_wyvern.mjs --out DIR [--dist DIR]`
  photographs the Wyvern in the built pages (angles, gear, beside the Typhoon, chase) with its draw calls, through the runner only.
- Landmarks of the rebuilt picture: `tools/landmarks/README.md`. `python tools/landmarks/build.py west|east [--quick] [--look DIR] [--only NAME]` bakes one side's pack or draws its sites offscreen; build both again after the
  ground in `rebuild/picture/land` changes. `tools/test_landmarks.mjs` (chained) holds the packs.
  With `--data DIR --land DIR` it runs on an earlier pack and ground, which must fail on the breakwater's joint; `--trace` prints where.
- The tunnel under Fort Regent: `tools/regent_tunnel.py` says where it runs, how high its road lies and how its two cuttings are shaped; the painter, the town, the cars and the landmark (`tools/landmarks/sites/east_tunnel.py`) all read it.
  After a change to it, in this order: `python tools/picture_land.py out/bake rebuild/picture/land --tiles 4_8_6 5_16_12 6_32_24 6_32_25`, `python tools/picture_town.py out/bake COPY` (COPY holds the six files it reads and writes in `rebuild/picture/data`; copy back
  `roads.bin.gz`, `town.bin.gz`, `town.json` and `shore_far.webp`), `python tools/landmarks/build.py east`, `node tools/phone_plants.mjs`. `node tools/test_tunnels.mjs [--data DIR --land DIR]` (chained) follows every car through all four tunnels.
  It also runs the cars' own shaders in node to say what of a car is drawn in the bore, and holds the ground round the cuttings, the harbour's street lamps and a body under every lamp. `tools/glsl_run.mjs` runs a shader's text for a test; it throws on GLSL it does not know.
  The ground has one height for a point, so a cutting with upright sides is drawn as pieces in place of the squares its sides cross: the third entry of a tile in `land/index.json`, read by `cut` in `rebuild/picture/land.js`. Physics keeps the hill whole.
- Look at a model without a browser or Blender: `python tools/model_sheet.py --out sheet.png --tile
  "label|asset,asset|azimuth,elevation,zoom,x,y,z"` draws the packed library with an offscreen OpenGL
  context (needs moderngl) and paints a face seen from behind magenta. `python tools/preview_models.py
  --out out/preview/library.json [--terrain name=x0,x1,z0,z1]` swaps the scripts' shapes into the library
  without Blender, for a sheet or for `node tools/test_models.mjs out/preview/library.json`.
  `tools/test_models.mjs` (chained from `test_library.mjs`) holds the shipped library to faces that look
  outwards, sites, the sea wall above the drawn ground on both tiers, and gear that folds inside the skin.
  `node tools/qa_models.mjs --out DIR [--dist DIR]` photographs the same models in the built pages, through
  the runner only.
- Weight: `node tools/bundle_sizes.mjs` prints the raw, gzip and brotli bytes of both bundles and the
  settlement uv total; `node tools/qa_weight.mjs [--tier mobile] --out <dir>` photographs fixed St
  Helier, town and airframe poses and prints `renderer.info` draw calls, triangles and uv bytes, so a
  before and after of a weight change compares pixels and cost. It drives headless Chrome with the GPU
  flag, so run it only through the runner (`python E:/claude-projects/_tools/remote-runner/run.py run
  --machine browser --tree <worktree> -- "node tools/qa_weight.mjs ..."`, with `JFD_DESIGN_QA` set on
  the runner), never bare on this PC; the same goes for `qa_boot.mjs` and `qa_touch.mjs`.
- Touch layer on a desktop: open either bundle with `?touch=1` (drag aims; no sensors), inject a
  tilt with `window.range.touch.simulate(beta, gamma)`, or stage the overlay with
  `window.range.touchDemo('cloud')`. The layout frame: `node E:\claude-projects\design\tools\qa\shot.mjs --url "file:///E:/claude-projects/range/dist/mobile.html?touch=1" --out screenshots\touch-mobile.png --width 932 --height 430 --wait 3500 --eval "window.range.touchDemo('cloud')"`.
- Dev page: serve the folder over HTTP (`python -m http.server 8080` here) and open
  `http://localhost:8080/`; `file://` only works for `dist/index.html` because the dev page fetches
  the library.
- Screenshots: `node E:\claude-projects\design\tools\qa\shot.mjs --url E:\claude-projects\range\dist\index.html --out screenshots\ramp.png --width 1920 --height 1080 --wait 2500 --eval "window.range.stage('ramp')"`
  (run from PowerShell; stages: ramp, takeoff, cloud, bomb, landing). Headless frame rate is
  meaningless (software or throttled); measure fps in Brave through Claude-in-Chrome with
  `window.range.metrics()` and `window.range.stress(true)`.
- Touch-layer QA: `node tools/qa_touch.mjs --out screenshots\qa` runs the 27-cell matrix against
  `dist/mobile.html?touch=1`, writes the touch CSS out beside the cells as `touch.css` (the token
  block goes to `tokens.css`, which the scanner is told to ignore) and finishes with
  `python tools/contrast.py screenshots\qa --check`. The mechanical scan is
  `node E:\claude-projects\design\tools\qa\scan.mjs screenshots\qa\touch.css --tokens tools\qa\range-tokens.json --allow tools\qa\range-allow.txt --check`.
  The safe-area pass shims the four inset custom properties through the stage expression rather
  than a flag, into a folder under `screenshots\qa` so the two mirrored passes do not overwrite each
  other and `contrast.py`, whose glob is not recursive, still reads each on its own:
  `node tools/qa_touch.mjs --out screenshots\qa\inset-left --widths 667x375,844x390 --states resting --stage-expr "document.documentElement.style.setProperty('--sal','47px');document.documentElement.style.setProperty('--sab','21px');window.range.touchDemo(STAGE, STATE)"`,
  and again into `screenshots\qa\inset-right` with `--sar` for the mirrored notch. `touchDemo`'s
  states are resting, locked, reloading, firing, warming and searching; the last three are the only
  frames that photograph a lit legend.
- The intro pass, which stages nothing because the intro is what the page shows before `start()`,
  and photographs the skin switch in both positions in the same run:
  `node tools/qa_touch.mjs --out screenshots\qa\intro --intro --states grey,heritage --stage-expr "window.range.setSkin(STATE)"`,
  and the Wyvern intro (the skin switch absent) into its own folder:
  `node tools/qa_touch.mjs --out screenshots\qa\intro-wyvern --intro --states wyvern --stage-expr "window.range.setAircraft(STATE)"`.
  `--intro` probes `#intro` and `#loading` instead of the HUD; `--probe-roots` sets that by hand.
  Two more states worth staging by hand, neither of them in the 27-cell product, both of which have
  failed the contrast gate before: the stop screens,
  `--stage-expr "window.range.touchDemo(STAGE, STATE);window.range.hud.setStatus('PAUSED<small>Tap to continue.</small>')"`,
  and the stall notice at the dim step of its own flash,
  `--stage-expr "window.range.touchDemo(STAGE, STATE);window.range.flight.stall=true;setTimeout(()=>{const h=document.getElementById('hint');h.style.animation='none';h.style.opacity='.72';},120)"`.
- Icon: `python tools/icon_planform.py --icon --render --sheet` regenerates `assets/icon/` (the
  favicon SVG, the 180 px home-screen PNG, the 32 px PNG) and `screenshots/icon-sheet.png`; the
  planform is traced from the packed library. `build.py` inlines `favicon.svg` as a data: URL and
  copies `apple-touch-icon.png` beside the bundles, the one relative reference `DependencyCheck`
  allows, because iOS will not take a home-screen icon from a data: URL.
- Blender: the blend is saved by Blender 5.2.3 LTS. Do not save it from 5.0, which is also installed: an
  older version can drop what a newer one wrote.
  `"C:\Program Files\Blender Foundation\Blender 5.2\blender.exe" --python tools\start_blender.py`
  starts Blender with the MCP add-on on 127.0.0.1:9876; `python tools\blender_call.py <script.py>`
  runs a script inside it (no argument: prints the scene). Bakes run in a background process:
  `blender.exe -b assets\RANGE.blend -P tools\bake_jet.py`, never through the socket.
- Textures: `bash tools/gen_textures.sh` regenerates the v2 tiles and sprites through Codex
  image generation, one at a time, and post-processes them; `python tools/textures_fallback.py`
  writes stand-ins for anything missing.

## Gotchas

- A missile that comes through the aircraft, or a view that follows it from inside the airframe: flown wings level neither shows. Lines out of the aircraft are given in its own axes (`leaveBy`), `carry` holds a missile beside it for its first half second,
  and `MunitionCamera` starts under the belly of `target.carrier`. The checks in `tools/test_strike.mjs` take every bank, turn and roll against what is drawn of the aircraft.
- A long frame at a page's first launch and never again: the browser builds the shaders a mark or a cap face is drawn with when it first draws it. `rehearseScreens` in `src/main.js` wears each face of the caps. A filled `path` that first shows at a launch costs a build too (the diamond is a turned `rect` for that reason, and a sample mark drawn in the rehearsal did not prevent it).
  The check is the first-press line of `node tools/qa_strike.mjs --tier phone --parts salvo`, which says NOT JUDGED where the card gives no such trace. A headless laptop with built-in graphics gives none, so there only frame times tell.
- A pause row that breaks in two on a narrow phone covers the slider, the lever or a cap: the row is held between them, and `fitRow` marks its last button `under` for the page to move the rest. `tools/qa_pad.mjs` reads the pause screen at 667 wide in both Brimstone modes.
- A salvo whose last missile is not seen ahead of the aircraft within a second in the page, while the same check passes in node: the page's aircraft gathers speed with its reheat lit, and an aircraft held at one speed
  is the easier case. The check in `tools/test_strike.mjs` now gathers speed too; `node tools/qa_strike.mjs --parts salvo` on both levels is the one that counts.
- A flat, hard-edged orange polygon across the view that follows a weapon: the eye was inside or a step from the engine's plume, whose light is drawn on the far walls of a shell round it, and the near plane cut the walls away. Both engine lights
  now set `gl_Position.z` to nought (`UNCLIPPED` in `rebuild/picture/engines.js`); any other light drawn on a shell that an eye may enter needs the same. The check is `node tools/qa_fight.mjs --scenes follow-light`, on both levels.
- The phone sortie never getting a lock: the pilot's finger was still down on the Brimstone cap after the refused press, so the press on the seeker's cap was not read. Both cockpits now throw on such a press. It shows only when `miss` runs
  before `mig`: `--parts take-off,miss,mig --trace` shows the seeker's state (its `a refused press keeps the store` fails in that order, as a target is then still ahead).
- A plane that will not turn as hard as the hand leans, or turns less with a tired hand's few degrees of push: the bank was cut whenever the path fell below what was asked, and a push asks for just that. A push now takes from the share of the lift that holds the aircraft up. The checks are the first four in `tools/test_feel.mjs`.
- Beginner landings lost after a change to how far a lean goes: look at the first ten degrees of phone before the approach's help. A steep start makes an unsteady hand overcorrect near the ground, and one that starts from nothing (a power of the lean) cannot hold the gun on the HIND: the bank goes up in a straight line at first. Try both, the landings and the gun from many starts, as one sortie passes or fails by luck.
- A turn from side to side that climbs hundreds of metres, with every single turn level: the load came off later than the bank, and a level hand in a hard turn had nothing to bring a rising path down (`above` and `short` in `followHand`). Taking it off three times as fast mended it and snapped at 14 g a second; `test_feel.mjs` bounds that too. The check is "from one side to the other" in `tools/test_feel.mjs`; fly reversals after any change there, as steady leans do not show it.
- Wings that rock when the phone nods, or a lean made in a climb that leans further and goes on climbing: the bank was used to bring the path down, by shares that went from nothing to all within a degree. The load does it now, and the bank only follows slowly (`tuck`) or in a hard turn well above what is asked (`slice`).
  A steady lean from level flight shows neither: fly a nod, a pull let go and a lean out of a climb. The checks are "a phone that nods" and "a lean made in a climb" in `tools/test_feel.mjs`.
- A lean near the runway that gives next to nothing at 7 degrees of phone and a full bank at 9: help that fades within two degrees is a step in the hand. Try every whole degree and a hand that wavers across it, and a sensitivity of a half. The checks are "every degree of the phone" and "the player's own setting" in `tools/test_feel.mjs`.
- `groundHeight` over the sea is the sea bed, 12 m under the water. A rule about height takes the higher of it and `JERSEY.seaLevel`.
- Upside down with a mouse and the aim off to the side, it stayed there and went into the sea at a steady bank: two laws blended by a share that depends on the bank balance each other at some bank. `Instructor.righting` therefore grows until the
  turn's own bank is reached and never rests part way. The check is the steady mouse aims in `tools/test_handling.mjs`; try every bank against every side, as one aim ahead shows nothing.
- A phone landing lost as 'gear' though the wheels had come down: `autoGear` drew them up again at any moment's climb above 50 m. It now does so only soon after take-off, when going away fast, or
  in a climb the lever has the power to keep up; speed alone left the Wyvern's down through a whole go-around, as it climbs slower than its gear speed. Two checks, a short climb and a gentle go-around, are in `tools/test_handling.mjs`.
- An approach flown with the lever closed and the phone level, as the hint says to, fell short: the help held the path until the stall guard took over. The engine now keeps the speed. The help also flew a level pass down to the ground and fought a small pull; when it may
  descend is decided by spare power and not by a place on the lever, which differs between the two aircraft. Beginning and ending the descent at one figure lost one landing in four for an unsteady hand on a loaded Typhoon, so once begun it holds a little past it (`begun` in `flyApproach`).
  The checks are the four on coming in, in `tools/test_handling.mjs`; try a second pilot too, as `tools/landing_pilot.mjs` alone did not show that loss.
- Take-off figures in `tools/test_airframes.mjs` moved with the ground: the tail point scraped as the nose was hauled up on the run. The tail is not felt until five seconds after leaving the ground, or a landing. The pinned figures are the check.
- An aircraft that will not come down, floats past the far end and is lost in the valley there: help near the runway that stops at the end of the tarmac, or at a small pull with the lever shut. `gentlest` and `flyApproach` go on past the end while the lever is shut, and a fast aircraft is let down quicker (`landingSink`).
  Lost short, in the bank below the near end: the way down is held above a line to the runway. The check is the beginner in `tools/test_handling.mjs`; `node tools/landing_pilot.mjs . 200 --beginner --each` says where each was lost.
- A phone's aim that moves with the nose is not a place to turn to: flown by the mouse's law, a lean from upside down pulled the aircraft round for ever into the ground, and a bank past what the wing can hold level lost height without end.
- The ground shuddering under a steady aircraft, worst at 144 Hz: a frame that draws whole 120 Hz steps
  moves by one step here and none there. `Sim.present` draws between steps and `Sim.restore` puts the
  true positions back before the next step. Anything new that moves in the step and is looked at closely
  carries a `previousPosition` and joins the lists `frame()` passes to `present`. The check is the spread
  of drawn movement in `tools/test_sim.mjs`.
- An aircraft whose elevators flap from stop to stop when held back near the stall: the pitch loop's gain is too high for that
  wing's size, and the rate limit turns it into a cycle. `aero.elevatorGain` in `src/airframes.js` sets it for each airframe; the
  check is the swing count in `tools/test_wyvern.mjs`. The Typhoon
  did it for another reason, and lowering its gain moves the pinned figures: below twice its stalling speed the instructor let the nose rise
  faster than the elevons could stop it before the angle of attack limit. `aero.pullArrest` (used in `control.js`) bounds that rate, and
  `tools/test_typhoon.mjs` counts the swings. A limit cycle needs a large push to start, so try mouse throws from level flight
  as well as a held key: 0.3 passes the held key and fails the throws.
- A Typhoon rudder drawn the wrong way after a re-export: its sign is held in two places. The packed hinge comes from
  `tools/import_raf_typhoon.py` with its axis up, so a positive angle swings the trailing edge right, and `src/aircraft.js` passes
  `-s.rudder` to suit. The spec and `build_rudder` in `tools/model_range.py` use the opposite axis (positive is left), so a rudder exported from
  that script needs the minus taken out. The check is the rudder test in `tools/test_typhoon.mjs`, which reads the drawn edge.
- `model_wyvern.py` runs in Blender's own Python, which has numpy and no scipy.
- A tail wheel is leg 0, the steered third wheel, as the nose wheel is; `gear.tailwheel` turns its steering
  round and changes the instructor's roll-out, which holds the tail up until the wing is done flying.
- Shader chunk injections go through `inject()` in `src/loader.js`, never a bare
  `.replace('#include <...>', ...)`: `String.replace` does nothing when a chunk is renamed, which
  would leave land cover, sea or facades unpainted with no error after a three.js upgrade (audit
  R26). A new `onBeforeCompile` hook that splices GLSL uses `inject()` and is picked up by
  `tools/test_shader_inject.mjs` without a change there, provided the world, effects, loader or
  aircraft module builds it; a hook installed anywhere else needs its builder added to that test.

- The Blender session started on 5 September still holds two log files open in the old Codex
  workspace folder (`C:\Users\Charles\Documents\Codex\2026-09-05\paste-this-it-is-anshu-s\tools`).
  Harmless; they go when that Blender closes.
- A Cycles bake through the MCP socket blocks Blender's UI thread and the socket times out with
  no error. Model and screenshot through MCP, bake in `blender.exe -b`.
- Cars or street lamps hanging over a road in the rebuilt picture: the shared town measured them on a survey that the painter has since cut lower (18 m by the south of the harbour). `picture_town.py` takes the higher of the two, which is right at a bridge and wrong there;
  `harbour` in `tools/regent_tunnel.py` puts that quarter on the drawn ground. The check is "the cars round the harbour" in `tools/test_tunnels.mjs`.
- A landmark that stands on land on the desktop and in open water on the phone, or from far off on both: a tile of 625 m is drawn there in squares of 39 m (78 m further off), and a neck narrower than that sinks. `s.land` and `ground.drawn` read the tile's every corner and do not show it;
  `ground.mesh(x, z, how)` in `tools/landmarks/ground.py` reads the triangles as each level draws them. The site carries such a neck itself, laid wherever any level's ground is lower. The check is "the breakwater runs on to the land" in `tools/test_landmarks.mjs`.
- A dark wedge in a tunnel's mouth that looks like bad baked light: it was another site's rock bank, whose faces are 11 m wide on the phone, passing through the bore. `clear` in `heights` (`tools/landmarks/sites/_east_shared.py`) leaves such faces out.
- A roof that is missing from the air but visible from inside: its faces look down, and the page does not
  draw a back face. `mesh()` in `tools/model_range.py` recalculates normals, which has no right answer for
  an open surface, so Fort Regent's roof and the terminal's shipped upside down. Shapes with an open
  surface go through `tools/shapes.py`, which keeps the winding it is given. The check is the first one
  in `tools/test_models.mjs`.
- The ground the page draws is not `terrainHeight`: it is a mesh of 39 m squares (78 m on the phone), so
  beside a cliff or a sea wall it can stand metres off the physics height and bury a model that was placed
  on it. `tools/ground_at.mjs` gives all three heights for a point; place a model by the higher drawn one.
- `coastal_defences` runs round the whole island. The blend keeps it as one collection; `pack_library.py`
  cuts it into 2.4 km cells (`CELLED`, assets `coastal_defences_<column>_<row>`), without which it is drawn
  in full in every frame and shadow pass and its corners move by up to 0.1 m in packing (0.03 m in cells).
  Code that wants all of it matches the prefix.
- A part that should wear the airframe's paint names itself in `PAINTED` in `tools/fleet_models.py`: its uv
  are read off the skin's plan of the underside. In Blender, update the view layer after moving a part and
  before reading its world matrix, or the uv come from where it used to be.
- A dark patch on the new Typhoon's upper wing beside the body: something under the skin stands too near it. A
  main well's roof laid as one sheet cut through the hollow where wing and body meet, and a leg part a few
  millimetres below the skin darkened the shading baked into the paint, so moving one of the two was not enough.
  The roof is laid in strips that follow the skin, and `gear_hidden` in `tools/test_typhoon.py` holds the roofs
  12 mm and the stowed legs 20 mm below it.
- An open hole under the wing with the wheels up: the panel that closes it is part of the main leg, so a stowed leg must
  stay drawn. `tools/test_picture_jet.mjs` holds it.
- Light showing between the outer flaps of the new Typhoon's lit nozzle: the jet pipe reached into the petals and stood
  wider than they are there. It stops where they begin, and `nozzle_light` in `tools/test_typhoon.py` holds it to that.
- The exporter must read UVs per loop, not per vertex, or the baked atlas maps to nonsense.
- The Claude-in-Chrome automation tab blocks `file://` (serve over HTTP instead) and force-darkens
  pages, so use the headless tool for images. It also freezes `requestAnimationFrame`, so
  `metrics()` returns `fps: null` there and no rAF-based timing is trustworthy: measure with
  `window.range.benchmark()`, which renders synchronously, and `stress(true)` before it for the
  headroom number.
- `frame-timings.json` at 6.94 ms every stage is the 144 Hz vsync interval, not GPU load. The
  headroom number is the stressed one (pixel ratio 2). `benchmark()` calls `gl.finish()` after
  each frame: without it a synchronous timing is the CPU's submission rate, not the GPU's frame
  time. Measured 10 September 2026 on the RTX 5070 Ti: 1.5 to 1.9 ms a frame at 2559 × 925, 1.8
  to 2.4 ms at pixel ratio 2.
- Phone sensors need a secure context: `deviceorientation` never fires over plain http, so the
  touch layer is tested on the Pages URL (or `cloudflared tunnel --url http://127.0.0.1:8099` for
  a local build), never over the LAN http server. iOS also needs
  `DeviceOrientationEvent.requestPermission()` inside the ENTER tap; `src/touch.js` does that.
- A control that paints but ignores touches: the page has two elements with the same id, and
  `getElementById` returns the first, so the listeners land on a hidden element with no error
  (the quadrant and the HUD's throttle readout both had `id="throttle"`). The unique-id check in
  `tools/test_touch.mjs` catches it; a headless run with synthetic `PointerEvent`s on the built
  bundle is how it was found.
- Every staged ramp screenshot showed a parked aircraft at full reheat, the lever hard against the
  top stop and the gate reading IDLE, beside IAS 0 KT. The cause is that `Touch.steer()` writes the
  layer's own throttle back into `flight` on every frame, so the frame `stage()` paints restores the
  previous cell's lever before anything reads the pose. `stage()` therefore syncs the lever from the
  flight model immediately before its own `frame()` call, and `touchDemo()` enters the layer before
  staging so that sync covers the first cell too. The check: in a ramp cell the gate reads BRAKE,
  `#throttleValue` is 0 and `#throttleFill`'s height is 0%.
- HUD text that is plainly legible on the frame fails `tools/contrast.py` by the dozen after the
  canopy bands were removed. The cause is what the sampler measured: the brightest pixels anywhere
  in the element's box, which is mostly bare sky between the letters that a text halo never
  reaches. It now samples only under the strokes (where the frame and the ink-blanked frame differ)
  and keeps the HUD's text-shadow when blanking, while a cap legend's glow is stripped, since that
  is its lamp rather than its backdrop. The check: `screenshots/qa/contrast.md` lists a halo'd HUD
  box at well over 4.5:1 while the same box measured under 3:1 before the change.
- A pure roll of the phone must read as no pitch. Measuring pitch against the screen-up component
  alone shrinks it as the phone rolls; `tiltFromUp` measures it against the whole in-plane
  magnitude, and the test "right edge down is positive roll and no pitch" catches a regression.
- Paused, every instrument went grey while `contrast.py` reported the whole screen green. The cause
  is paint order: the stop veil was a `::before` on `#status`, which paints after `#hud` and `#touch`
  in tree order, so it covered the render and all of the text bar the status line itself, and the
  tool reads a box's ink off `getComputedStyle` rather than off the frame. The veil is now
  `#hud`'s own `background-color` under `body.touch:has(#status:not(:empty))`, which paints under its
  element's own text and under everything `#touch` draws. The check is a staged paused cell whose ink
  is read off the PNG, not off the style: `screenshots\qa\paused`, and the brand's rendered
  luminance there must match the running frame's (0.85, against 0.134 before).
- Fixed-pose captures (`tools/qa_weight.mjs`) showed the same frame whatever the pose, differed from run
  to run by thousands of pixels, and never showed the airframe. Two causes: the dev camera follows
  `input.devPosition`, not `camera.position`, so only the first pose of a page took effect; and the page's
  own loop kept drawing the sea, cloud and flame between the pose and the screenshot. The poses set
  `devPosition` with a YXZ rotation order, the page's `requestAnimationFrame` is stopped, the sea clock is
  pinned and the HUD hidden. The check: the report's `cam` for each shot equals the pose asked for, and one
  bundle captured twice differs in a few hundred pixels at most (the afterburner flame and one-level dither).
- A rule written as `#touchWeapons .key` beats `.key.lit`, `.key.pressed` and `.key.locked` on
  specificity, so moving the cap material into an id-scoped rule silently kills every state the caps
  have. The material lives on `.key` itself, which is why the ENTER cap shares that selector rather
  than repeating the declarations. On the rebuilt page a weapon cap's face is on its `::before`, so that it can fade from behind the legend:
  `#touchWeapons .key` clears the element on purpose and each state's rule names the `::before` beside `.key.<state>`. A new state needs both selectors, or the cap never shows it. The cap is `isolation:isolate` in every state: with reduced motion a press has no transform, and a pressed cap lost its whole face behind the view while its computed style still read drawn; the check is the pressed glass in `node tools/qa_buttons.mjs --parts phone`, which compares pictures. The mode switch is a `.key` as well, so its darker film is set on `#touchWeapons #salvoMode::before`, not on the element. The grain on the cap and on the throttle panel is drawn without a blend mode there: a blended child isolates its parent, and the `backdrop-filter` on the `::before` then blurs nothing, which shows only as sharp lights seen through the glass.
- The desktop intro's skin switch painted but ignored clicks for a day, with no error. The cause:
  its bindings sat inside `if (touch) {}` in `src/main.js`, and `touch` is null on a desktop, while
  the hidden `<select>` kept working so nothing failed loudly. Intro controls bind outside that
  block (`bindSwitch`, one binding for every switch). The check: load `dist/index.html` headless
  with no touch layer, call `.click()` on a legend and read `range.aircraft.type` or the switch's
  `on` class.
- A new instructor test that leaves the aircraft on the runway at 85 m/s with crash `terrain` and
  no lift-off has almost certainly passed `{direction}` without `active: true`: the ground law only
  rotates for a live aim. The check is the `aimAt` helper at `tools/test_flight.mjs` line 228.
- "The screen goes black for a frame at random", mostly on the phone. The cause: the adaptive
  resolution resized the canvas after the frame was drawn, and resizing a WebGL canvas clears its
  drawing buffer, so the compositor showed an empty frame each time the ratio stepped. `tick()`
  resizes before it draws, and a step needs two decisions in the same direction. The check is
  `tools/qa_black_frames.mjs`: the phone drive must report resizes above 0 and `afterDraw` 0.
- "Frozen on load for a while, then frozen again after ENTER lights." The cause: the boot was one
  synchronous block with a static line of text, and every shader compiled on the first frame after
  ENTER was enabled (4.6 s on the desktop run, 3.5 s on the throttled phone). The boot now yields a
  frame between stages under the load gauge, uploads the textures and compiles every shader before
  ENTER lights, and draws the first frame behind the full gauge. The check is `tools/qa_boot.mjs`:
  no long task after ENTER on the desktop, and the gauge's stages in order. The phone run, at a quarter of the CPU's speed in
  software, still shows tasks of 60 to 130 ms just after ENTER (108 ms was once taken for a fault). They are the first ordinary
  frames, about 371 draw calls each, with no program, texture or geometry added; a real freeze is half a second or more, and
  the script fails on one.
- The rebuilt page stops for about a second somewhere in the first flight and never again: a pass, target or material was first asked for there. three.js builds
  a program at its first draw, and `Frame` makes its passes when they are first wanted, so compiling the scene is not enough. `picture.rehearse()` draws one of every kind and goes
  every way through the finish before ENTER. A new pass that depends on what is in view must be switched on there. The check is the 250 ms line in `tools/qa_sortie.mjs`
  (`--break warm` must fail; NOT JUDGED means the machine was too slow to say, so run it again on a quicker one); `node tools/probe_takeoff.mjs` names what was new in the slow frame.
- A stop of half a second or more in the first second after ENTER, with no call to the graphics card to blame: it is the browser's own work. Two causes, each seen in every traced start: `new AudioContext`, which waits for the browser to start its
  sound service (now made while loading, in `Audio.open`, and only resumed at ENTER), and the shaders the browser builds for the panels' blur, blending and shadow when they first show (now drawn once while loading, in `rehearseScreens`).
  The check is `node tools/probe_takeoff.mjs --runs trace`, which names what every process was doing; anything new that a panel wears must be in what `rehearseScreens` shows.
  Stops of 60 to 80 ms about every 590 ms are not the game's: an empty page in the same headless browser has them too. The desktop level's 200 ms stops on a GTX 1660 are still open; what was ruled out is in `docs/notes/frame-costs.md`.
- The desktop's picture went soft after ENTER on a card that keeps up, and stayed so: the first seconds are full of late frames while files arrive, which say nothing of the size, and `WorkClock` reads waits as well as work (14 to 33 ms where a frame takes ten).
  `DeskSizes` in `src/pace.js` therefore does not judge the opening, needs two seconds of late frames and tries a failed size again. Every drop is also a trial, judged on the time between frames before and after and not on the clock's readings: one that gains nothing is put back in about 2 s, and gaps are compared whole, or a card at a few frames a second shows no gain (`tools/test_pace.mjs`). The check is `node tools/probe_size.mjs --out DIR --card "GTX 1660"` (about four minutes a run, through the oracle only).
- A mouse landing that floats until the runway is gone: with the lever closed and the aim on the horizon the instructor held the aircraft level a few metres up. `settle` in `control.js` lets it sink as in a flare, only over the runway with the wheels down, no power and the aim near the horizon. The checks are the last one and the landings in `tools/test_handling.mjs`; `node tools/landing_pilot.mjs . 200` counts landings (97 in 100 for the Typhoon, 71 before).
- Scorch marks that change shape every frame, and 2 to 3 ms a frame lost after a few hits: more patches were asked for than the pool held, and each new ask threw out the oldest and laid it again. A patch asked for in a frame is never thrown out within it; places are settled at its end. The check is `tools/test_burns.mjs`.
- A scorch mark under the ground for a second or two after the eye came near a wreck: it had been laid on the coarser land, or with nothing drawn there while the eye looked elsewhere, and the pool laid one patch again every 12 frames. A thing laid on the drawn ground must be laid again when the land under it changes. The check is the last one in `tools/test_burns.mjs`, which reads every corner against the ground.
- A camera jump reported on a phone just after a pause, only now and then, with nothing to see: the check timed a step of the eye by the wall clock between animation frames. A paced view draws on some refreshes only, and while paused on every fourth, so the first picture after a pause stands for about 70 ms and could come one refresh after the last one that drew nothing. The check is `node tools/qa_start.mjs --tier phone --parts again`, which reads the time each picture stands for; `--break resume` must fail.
- A long frame at every launch: the sound of the motor was worked out sample by sample as it lit. Anything of that kind is made once, in `Audio.open`, while the page loads. The check is `tools/test_audio.mjs`.
- A browser check that reads an aircraft lost, on a slow machine only, with nobody at the stick: with the throttle held it flies level into the hill past the runway about 37 s of game time after ENTER, at any frame rate. Read what is wanted at a moment of the game's clock (`tools/qa_start.mjs`), not at the last frame written.
- A bomb's dust gone in its first second on the phone, and `tools/test_fight.mjs` failing now and then on it: the smoke was full of older kills, and the oldest puff made way. The one nearest its end goes now (`puff` in `rebuild/game/smoke.js`). The check fills the smoke on purpose, in `tools/test_fight.mjs`.
- The pilot of the played sortie going round and round something that moves: it is inside the tightest turn. `lineUp` in `tools/sortie_pilot.mjs` flies out and begins again after forty seconds, and meets a vehicle where it will be. The check is `tools/test_sortie.mjs`.
- A vehicle that sinks into a slope on one level and not on the other: each level draws the ground in squares of its own size, cut from the near right corner to the far left, and reading the heights between four corners is not the same thing. `drawnHeight` in `rebuild/game/bodies.js` is the one place that knows. The check is the wheels in `tools/test_convoy.mjs`.
- A file left until after ENTER is missing until the land in sight has come, up to 13 s. Anything that can be seen in the first minute, as smoke can, loads before it.
- Asking the card anything while it is busy (`isTexture`, `getError`, a read back) waits for everything sent before it: up to 800 ms on an integrated chip. Late work asks the page's own record of a lost context instead.
- A shader's list of vectors handed over as `Vector3` objects makes text of its first element at every draw in three.js r160, which is litter. Give it one flat `Float32Array`.
- Coarse blocks turned tarmac the colour of soil and showed in soft tones on the desktop, so it uses the fine kind. Never pack `shore_near`: it holds distances, not a picture.
- A boot that crawls in a background tab: a hidden page gets no animation frames and its timers
  are throttled to about one a second, so a boot that waits for a frame between stages takes minutes
  there (the Claude-in-Chrome automation tab reports itself hidden and showed it). `nextFrame` in
  `src/view.js` resolves at once while `document.hidden`. The check: load the bundle in the
  automation tab and read `range.bootTimes` within seconds, not minutes.
- A controller that goes still a moment into a held level: Chromium turns the motors off at the end of each effect, so a level sent only when it changes lasts one effect. `Rumble` sends it again after `SEND.renew`. The check is the held gun in `tools/test_rumble.mjs`.
  A slow picture does the same when a frame is longer than what is left of the effect, so `SEND.length` must cover `SEND.renew` and the longest frame that is to be borne (now 200 ms).
- Two pulses felt as one, or one of them not at all: a frame longer than a pulse, or than the rest between two, passed over it. `STEPS` in `src/rumble.js` holds a feeling at each such moment until a frame has had it. The checks are the lock's in `tools/test_rumble.mjs` and, with `__slow`, in `tools/qa_rumble.mjs`.
- A browser check that fails only on a busy machine, saying the thing was never there to begin with: it waited a fixed time for it. `stops` in `tools/qa_rumble.mjs` waits until the trigger is felt, and `fly` until frames come again.
- `wrangler dev` answering 503 to a good request: the one before it had its body cut off while still being sent, and the next on that connection is lost with it. `deploy/playtest/worker.js` reads a body that is a little too long to its end
  before refusing it. The check: the first line of `node tools/qa_playtest.mjs --parts refuse`, where the request after the long ones must get 403.
- A `#define` spliced into a shader through a template string must start on a line of its own: the
  phone's `SPRITE_LO` first landed after `uniform vec3 tint;` and the smoke shader failed to compile.
  The boot's warm-up compiles every program, hidden sprite pools included, so this now shows as a
  console error at load rather than as missing smoke at the first explosion; `qa_ui` and
  `qa_black_frames` fail on any console error.
- A paused frame does not re-render the shadow maps (`draw` in `src/view.js`): they update when the sim steps, when the camera moves, and when the shell calls `view.changed()` (a pause or resume, a reset); `restore` does the same for a lost context. Anything new that changes what casts a shadow while the sim is paused, the intro's switches being the existing case through `reset()`, must call `view.changed()` or its shadow will stay as it was. Casters animated by `elapsed` or the world's wind time keep their last shadow while paused, since the clock still runs but the shadow pass does not; at the far map's texel size that cannot be seen, but a caster with a large time-driven movement would need it too. The check: `tools/qa_shell.mjs` compares a paused frame's draw calls with a stepping one's.
- Dropping the scene target from four MSAA samples to two before the pixel ratio steps down (audit R09: `post.setSamples` and a joint decision in `src/quality.js`) was built and measured on a GTX 1660 on 5 December 2026: 4 against 2 samples was 3.4 against 3.3 ms and 3.0 against 2.8 ms (p50 of 200 frames at 1440x810), 0.1 to 0.2 ms and inside that machine's noise, and the ladder only acts on a loop that is already slow, which a GTX 1660 at that size is not. It was taken out without a measurement on a weak GPU, where it might act. Do not retry it without a number from a GPU that actually falls behind (the HP laptop's integrated one, with `--angle d3d11` through the runner) showing a gain beyond the noise. Never set the target to zero samples: the aircraft's contact shadow then renders as a hard black square (the note above the `Post` construction in `src/view.js`).
- Gating three.js r160's point and spot light loops on `directLight.visible` (patching `lights_fragment_begin`, audit R04) was built and measured on a GTX 1660 on 5 December 2026: the median frame was 4.2 to 4.4 ms with it and without it, and the 95th percentile was worse with it (11 to 12 ms against 6 to 8), so it was taken out. Do not retry it without a GPU number that shows a gain. Pixel hashes of a frame differ from run to run on a real GPU (the same page twice), so `qa_shell`'s fixed-frame checks are meaningful under SwiftShader only.
- A browser check that fails now and then with "Ignored attempt to cancel a touchmove event with cancelable=false", on one machine and not another: nothing has scrolled. The headless window is shorter than the emulated page, and a touch below its edge arrives uncancelable, the `touchstart` included. `tools/qa_phone_screen.mjs` opens a window larger than any page it shows. The check is to record `event.cancelable` on each `touchstart` against its height on the page.
- A phone page that says "no tilt arrives" in the test version and flies in the release: a `deviceorientation` listener was added ahead of the game's. The browser hands a newcomer the last reading, so the later listener waits for the phone to move,
  and the emulated one does not. The recorder therefore stands round `touch.onOrientation` and adds no listener of its own. The check is the sortie in `tools/qa_playtest.mjs`.
- The phone sortie loses the aircraft at take-off ("terrain") under the held picture: its pilot (`tools/sortie_page.mjs`, `tiltFor` and the pose set before ENTER) holds the phone upright, which is 90 degrees from the hold, so no tilt frame
  is taken. The pilot has to hold it on its side (neutral beta 0, gamma -50). The check is `node tools/qa_sortie.mjs --tier phone`.
- A quick tap on a weapon's cap that follows the weapon and fires nothing: the press was timed by the frames drawn while the finger was down, and two slow ones make 0.2 s of a 60 ms tap. The cap's own
  two events time it (`held` in `releaseWeapon`). A browser check gives its touches a `timestamp`, or a slow machine reads them as holds. The check is the late tap in `tools/qa_buttons.mjs`.
- A weapon that goes while its cap was not the one touched: a press on one cap ran what was still owed to the other. Each cap's press is owed to its own finger and settled when that finger lifts
  (`WeaponCap` in `src/camera.js`); nothing runs it on another cap's account. The checks are the two-finger ones in `tools/qa_buttons.mjs --parts fingers`.
- A stick let go that leaves the aircraft on its back, or diving into the ground: an aim at the angle it was left at, asked for while still banked, makes the instructor pull before it has rolled. `StickFlight.steer` in `src/pad.js` asks for no pull past
  60 degrees of bank. The check in `tools/test_pad.mjs` reads the aim it gives at each bank, and flies it. How the other rule fares depends on `control.js`, so no check measures it.
- A controller landing that hits hard, or floats off the far end: a stick let go held the angle it was left at, down into the runway or level along it. `approach` in `src/pad.js` bounds the way down near the runway with the wheels down, and brings it down once there is
  too little throttle to climb on. Making the stick softer there lost more, as the thumb then stops the sink late. The checks are the two on landing in `tools/test_pad.mjs` (92 in 100 for the Typhoon over 200, 75 before).
- One push of the stick over the runway hitting at 8 to 14 m/s: a push sets the aim behind the aircraft, and what was left of it as it was faded out fell below what the instructor takes for a stick at rest, so it flew to that aim; let go instead, only a gentle ease was left to stop the sink.
  A push with that little left counts as let go, and `arrest` in `approach` (`src/pad.js`) takes out the sink the flare could not. The checks are "one push of the stick" and "a heavier or later thumb" in `tools/test_pad.mjs`; one thumb alone, as `tools/landing_pilot.mjs` had, did not show it.
- A low level pass that sinks on to the runway with nobody asking: the wheels came down for it, and their drag with the approach's help did the rest. The check is "a level pass" in `tools/test_handling.mjs`, flown at a set lever with the hand holding the height.
- A controller that takes the game with nobody touching it, or an aircraft that never comes upright with the stick let go: a worn stick rests off the middle, so "moved" and the demand are both judged from where it rests, not from nought.
  No button answering at all: one controller listed twice by the browser, so nothing may change which is in use on a button merely held. A controller going after the mouse has taken over froze the game with no pause screen, because the sim was running on its hold.
  The checks are in `tools/test_pad.mjs` and the second page of each level in `tools/qa_pad.mjs`.
- A finger lifted in a browser check that is not the one meant: the points handed to `touchEnd` through the browser's debugging line are the ones that lift, not the ones that stay. And a controller's button pretended for so many frames may never be read, as a phone's picture is not drawn at each of them: wait until the game has read it (`push` in `tools/qa_tour.mjs`).
- A tour left by a drag, now and then: a second finger that had not moved was lifted after the one that looked round, and counted as a tap. A finger that was down with one that moved is `beside` it and does nothing. The check is the second finger in `tools/qa_tour.mjs --tier phone --parts look`.
- A click that does not leave the tour, once, after an earlier tour was ended by a key while the mouse was held down: the mouse keeps one pointer number, so it was still the one that `held` the view. A press forgets that. The check is the hidden page in `tools/qa_tour.mjs --parts odd` on the desktop, which follows a tour ended that way.
- Phone pictures upside down from one test machine and upright from another: it has an orientation sensor of its own, and the held picture follows it. `tools/qa_pad.mjs` swallows the browser's own sensor events before the page sees them.
- The desktop's first screen stood 22 px higher after ENTER was put in a box with another button: ENTER alone stood in a line of its own, so its margin and the title's added up, and a box of its own lets the two margins fall together. The space is padding on `#enter`. A check that hides one button and compares the rest does not show it: compare with the version before, at each size.
- Both the keys' words and the controller's on one screen, with no controller there: `#help dl` and `#intro small` outrank a bare id, so what hides `#padList` and `#introPad` names its parent too. The check is in `tools/qa_pad.mjs`, which reads what is on the screen and not only the page's classes.
