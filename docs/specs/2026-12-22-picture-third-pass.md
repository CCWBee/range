# The picture build, third pass: from a slice towards the game

This branch is the working choice for RANGE's new base. The target is `concepts/landing.png` above all, then the other
four frames: low sun on standing water, dark wet concrete with bright pools, heavy cloud with one thin warm band, rough
verges. Jersey stays Jersey: the light and the surfaces follow the concepts, the layout does not. The last critique, with
places and directions for each fault, is `out/rebuild/picture-result.json` in the main checkout, under `last.findings`.

## Stage 1: the airfield and the town

- Merge `master`, `feat/shared-ground` and `feat/shared-town`. Reconnect to the present `physics.js` and `control.js`.
- The runway, taxiways and apron take their surface from `rebuild/shared/ground` (its `NOTES.md` has the rules): slabs,
  joints, wear, pools in real hollows. Wetness breaks slab by slab, with long upright highlights at a grazing angle.
  This settles finding 8. The 1,193 airfield lamps replace the slice's own.
- The town takes its lamps, light map, windows, cars, boats, sea lights and landmarks from `rebuild/shared/town`. Main
  country roads go dark outside the villages. Past a kilometre the windows read as scattered lights, never as rows.
  The coloured lamp strings along St Aubin's Bay go in.
- The bushes beside the runway thin out to open grass and heath, and the terminal gets a real shape (finding 12).

## Stage 2: air

- Cloud sorts by true depth with everything airborne (finding 1), proved by a second aircraft flying behind, through and
  in front of a bank.
- Cloud shapes with wisps, lit rims, broken bases and no slabs hanging in the bright band (finding 4). Inside a bank there
  is speed, depth and a way out (finding 10).
- The sky: crisp structure overhead, and a thin, broken, brighter band at the horizon (finding 7).

## Stage 3: ground and fire

- Near grass that holds at eye height on the approach (finding 2) and granite that reads as one rock (finding 5).
- Take-off: nozzles with depth, two long orange streaks in the wet, thick spray, no stipple (finding 6). Smoke and blasts
  come from `rebuild/shared/ground`.
- The bomb and the lowered wheels can be seen (finding 9). The airframe stays as it is: a new Typhoon is being made
  apart and replaces it, so finding 3 is not worked on here, but leave its mounting points in one table.

## Limits

GTX 1660 at 1920 x 1080: median at most 10 ms and 95th percentile at most 16 ms on both flights and in every pose. First
flyable frame under 12 MB. Phone: no draw or texture total higher than now, ground textures compressed for the graphics
card, and explain why the phone build takes as long as the desktop one (finding 11). No console errors. The project's
test chain passes. Nothing downloaded; note in `PLAN.md` where a free scan or map would help, with its size and licence.

## The owner's notes on the second pass (added while stage 1 was running; every later stage follows them)

He finds the build a lot closer to the concepts, with the faults now small ones and not large ones. The look comes first
and speed after: "Optimisation can always come after". So the Limits above are measured and reported in this pass, but a
miss does not hold back something that looks right, short of a build that cannot be flown smoothly on the test card. Do not
spend this pass on savings, the phone build or texture compression. What he named, in order:

1. **The engines' light on the wet runway** (stage 3, `concepts/takeoff.png`). Two long orange streaks that run towards
   the viewer from under each nozzle, broken by the slabs, joints and pools they cross, brightest in standing water and
   dim on damp concrete, with the spray lit from inside. Not a blotch, and not cut off by the frame. It must hold
   from any chase angle and speed, since the player sees it on every take-off.
2. **The terrain seen from the air, the coastline above all** (stage 3, `concepts/cloud-break.png` and `bomb-run.png`).
   The concept's island has a dark, crisp, broken edge of rock and foam, with the runway and lights standing out; ours is
   a dim, smooth strip. The coast needs rocks, gullies, wet sand and surf in its outline, and the land behind needs
   clear tone and relief at 1 to 10 km.
3. **Roads and the ground's surface** (stage 3, `concepts/bomb-run.png`). Roads and tracks read as worn, wet surfaces lying in the
   land, with verges, width and shine that change, not as lines drawn on it. Heath and fields have texture, standing
   water and wear.
4. **Clouds** (stage 2), as already set out there.
