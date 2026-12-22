# Play quality: the two aircraft and the feel

The game should feel equally finished in either aircraft, on a desktop or a phone, at 30 or 120 frames a second.

1. The Wyvern flies as itself. It borrows the Typhoon's aerodynamic coefficients, wing area and three-leg gear contacts. Give
   it its own in `src/airframes.js`: wing area and coefficients from published figures (cite them in the report), a top speed
   near the real S.4's 616 km/h at height, and tail-dragger ground contacts so it sits, takes off and lands on its real gear.
   The Typhoon's numbers do not change, and `tools/test_airframes.mjs` still pins them.
2. Anything that varies with frame rate: find what still depends on the frame step (gun rate and hits, camera, HUD easing,
   effects, traffic, tilt smoothing) and put it on the fixed step or make it time-based. Test at 30, 60 and 120.
3. Hits read consistently: rockets kill through a flat radius with no damage model while guns take hit points. Put every
   store on one damage model, so the readout means the same thing whichever was fired.
4. Consistency between the tiers: a control, notice or readout that behaves or is worded differently on the phone and the
   desktop with no reason. Fix behaviour; list wording for the owner, do not change it.
5. `docs/DESIGN.md` lacks the row for the target labels (`#markers .target-mark`): write it for the silhouette version in
   `src/hud.js`. `fix/hud`'s row describes an abandoned first attempt.
6. Run what is still owed on master: `tools/qa_touch.mjs` with its contrast gates, and `qa_east_coast`.

Not in scope, waiting on the owner: the Ctrl binding, a sortie result, the key list, legend sizes, the kill banner's wording,
touch-and-go. No change to lighting, sky, sea or terrain (another branch owns those).
