# A tour you can look round in, and a start with no cut

Owner, 30 December 2026: "worth enhancing the tour, giving Pan or something that sorta works like the flying pan, camera wise... checkpoints or orbits of key locations landmarks"; "when you load in and hit play instead of cutting to behind the plane the camera like pans across from the screen to the pov?".

"The flying pan" is read here as looking round freely while flying. That reading is the builder's, not the owner's.

## Build: the tour
1. **Orbits.** The way round goes about its best places instead of passing them: Corbiere, Elizabeth Castle, Fort Regent with the tunnel's mouths in view, Mont Orgueil, St Catherine's Breakwater, Noirmont or St Aubin's Fort, and one of the bays or the airport if it earns it. Each is a slow, level, steady half to full circle, held in the middle, at a height and distance that shows the whole place, with its best side and the light behind or beside it. Everything between stays as one unbroken flight. A lap may grow to about eleven minutes, no more.
2. **Looking round.** Dragging with a finger or the mouse, or the right stick, turns the view from where the tour is looking, with the same feel as looking round in flight; the flight goes on. Let go, and after a moment it eases back. A tap or click with no drag still leaves, as do Escape, P and the controller's back button. A drag never leaves.
3. **From place to place.** Two small arrows beside the place's name, the left and right arrow keys, and the D-pad go to the place before or after. Short hops may fly quickly; long ones go through the dark the tour already opens with, and wait for the ground as it does. Never a jump cut, never bare ground. The arrows wear the page's own button ground, are at least 44 px to the finger, and are clear of the notch and the home strip at every size. No other words.
4. A screen reader hears the arrows named; keyboard focus is seen and kept.

## Build: the start
5. On ENTER, from the first screen only, the eye goes in one continuous move from where it stood to its place behind the aircraft: about two seconds, easing both ends, swinging round the aircraft and never through it or the ground, the lens changing with it. The panel fades as it goes. The aircraft can be flown from the first moment, and the move meets a moving aircraft without a jerk. FLY AGAIN stays as quick as now. With reduced motion asked for, a short fade in its place.

## Bar
- `tools/test_tour.mjs` holds the new way: no jump in place, speed or turn, clear of ground and buildings, each orbit's place in the middle and unhidden all the way round, distance even.
- Looking round from every second of the lap never shows the inside of anything and never leaves the view turned after it is let go.
- Every way in and out in `tools/qa_tour.mjs` still holds, with the drag, the arrows and hops added, and each check shown failing on a spoiled page.
- The start: eye, turn and lens have no step larger than a smooth two second move allows at 30, 60 and 144 frames a second; the aircraft stays whole in the picture. `tools/probe_takeoff.mjs --over` against 5c942cf in one job: stops no longer or more common.
- Pictures: a still at each quarter of each orbit on both levels, and a film of the start and of two orbits. Look at them as a film-maker would, and mend what is dull, hidden or too far.

Files: `rebuild/game/tour.js`, the tour, `start` and the drawing hook for the eye in `src/main.js`, `ChaseCamera` in `src/camera.js`, the tour's markup and style in `rebuild/game/index.html`, the tour's buttons in `src/pad.js`, tests.
