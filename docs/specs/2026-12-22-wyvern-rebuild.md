# The Wyvern, rebuilt

## Why

The owner's words, 22 December 2026, on the build that had just fixed its stance and its flight figures: "the
wyvern was rather jank too". It is the weakest thing on the runway. The model dates from September
(`tools/model_fleet.py`, from the line "Wyvern S.4"), was made as a simplified silhouette, and stands beside a
Typhoon of a different class. The models pass of 21 December left it alone.

What is visibly wrong in `out/models/aircraft.jpg` and the parked side view: the fin is a flat slab with a
stepped leading edge; the tailplane fins are bare rectangles stood on the tailplane; the gear legs are planks
and tubes with no wells; the lower body and upper decking are two shapes pushed through each other with a hard
colour step; the canopy is a stretched ball; the nose is a plain cone; the propeller blades are black paddles;
the wing is one flat taper; the roundels are discs laid on the surface; nothing has a panel line or any wear.

## What to build

1. **Get the shape from sources first.** Find photographs and published three-view dimensions of the S.4
   (length, span, height, propeller diameter, wheel track, dihedral, the cranked wing, tail layout). Write down
   each figure, its source, and which parts are by eye. Never copy a drawing or a texture into the repository;
   shapes are made from measurements. Check the modelled overall length and span against the published ones: the
   present body runs from z -7.0 to 6.4.
2. **Rebuild every part of the aircraft**: one continuous fuselage with the paint division on its skin, the
   real nose, intake, spinner and exhausts, a framed canopy with a seat and pilot shape visible through it, the wing with its
   true planform and section, the tail and its auxiliary fins, the carrier hook, cannon, and rails, pylons and
   torpedo crutches that hold what they carry. Two contra-rotating propellers with properly twisted and shaped
   blades, and a blur when they turn at speed in place of spinning paddles.
3. **Undercarriage that works**: legs, wheels, doors and wells, folding the way the real one did, inside the
   skin when up, with the tyres on the flight model's contact points when down. Those points are
   `gear.legs` in `src/airframes.js`.
4. **Paint** to the standard of the Typhoon's skin: Fleet Air Arm scheme, markings lying in the skin, panel
   lines and restrained wear. Do not reproduce a real unit's crest. Compare the two aircraft side by side.
5. **Moving parts**: ailerons, elevators, rudder and flaps that follow the controls, as the Typhoon's do. The
   Wyvern has none today, so it flies as a rigid toy.
6. **How it handles and looks in motion.** Fly it, through the built page and through a scripted sortie: taxi,
   take off, turn hard, stall, dive, fire rockets, drop the torpedo, land. List anything that judders, wobbles,
   snaps, clips through the ground or itself, sits wrongly in the camera, or behaves unlike a heavy
   propeller aircraft, with a measurement for each, and fix what is confirmed. The published performance held by
   `tools/test_wyvern.mjs` stays held.

## Limits

- Build shapes on `tools/shapes.py`, beside `tools/fleet_models.py`, and put them in with
  `tools/model_coast.py`'s method. Blender 5.2 only. This branch is the only writer of `assets/RANGE.blend` and
  `assets/library.*`.
- At most about 16,000 triangles for the airframe on the desktop, and a lighter set for the phone if the
  phone page needs it. No size threshold in `tools/build.py` moves. Merge parts by material: report draw calls
  before and after.
- The Typhoon, the damage table and the interface wording stay as they are. Figures pinned in
  `tools/test_airframes.mjs` stay pinned.
- No names, machines, dates of decisions or quotes in code that ships.

## Done when

- Sheets under 2 MB each in `out/wyvern/`: before and after from eight angles, gear down and folding, the
  Wyvern beside the Typhoon in the built page, chase camera in flight, and phone.
- `tools/test_models.mjs` covers the new parts (faces outwards, gear inside the skin when up, tyres on the
  contact points, stores clear of the propeller, the gear and the ground at full compression), each check seen
  failing on the old library where it can be.
- `node tools/test_flight.mjs`, `python tools/test_build.py` and `python tools/build.py` pass, and
  `qa_fleet`, `qa_play` and `qa_black_frames` pass on the final build.
- An honest list of what still looks worse than the Typhoon.
