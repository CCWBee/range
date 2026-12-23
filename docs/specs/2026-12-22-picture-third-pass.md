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

## A second model's reviews, and what to take from them

`docs/reviews/2026-12-22-picture-art.md` (the pictures) and `docs/reviews/2026-12-22-picture-code.md` (the renderer, with methods and
shader sketches). Read both before stage 2 or 3. They judged the captures of the second pass. These are advice: test each
method and drop what does not look better. Checked against the code and the pictures so far: the brightness gaps below,
the sparse samples in `PLUME`, and seven `smoothstep` calls with descending edges, which GLSL leaves undefined
(`models.js`, `paving.js`, `sea.js`; stage 2 fixes them first).

Take as the lead, in this order:

1. **One source of daylight across sky, wet concrete and sea.** The concepts are a dark, cold world lit through one narrow
   opening; ours is evenly lit with a sunset behind it. At take-off the covered left horizon measures 165 of 255 against
   the concept's 91; the bomb run's foreground 39 against 19 and its far left horizon 56 against 105. Stage 2 owns the
   sky and the light that falls from it, and re-bakes what depends on it; stage 3 matches ground, concrete and sea to it.
   The measured values are guides to the relations between areas, not numbers to hit at the cost of the picture.
2. **Reflections by surface slope**, one for each nozzle, from the real half-vector, broken by joints and pools, with the
   spray lit from the true nozzle positions (code review, section 1).
3. **Cloud from overlapping lobes** with uneven bases, wisps outside the body, and light marched towards the opening
   (section 4). Opaque things go to a target with a depth texture, and the cloud walk stops at that depth.
4. **A baked coastal strip** at three levels of detail, because the ground's far triangles are up to 78 m wide and cannot hold
   the shoreline (section 2). Foam comes in broken fronts, not repeated outlines of the beach.
5. **Roads that keep their own coordinates through the bake**, with crown, ruts, shoulders and drainage, and standing
   water on the heath where water would gather (section 3).

Limits on that advice: St Ouen's beach stays sand and the airport stays where it is. A camera may move to frame a pose as
the concept does, but no fault is fixed by moving the camera off it, and each fix is also judged from views nobody staged.
Compare new captures with the old at the old framing as well.

## Close-up references: model to a picture of the thing itself

The five concept frames show whole scenes, so nobody has had a picture of what one rock, road or nozzle should look like
close to. Close-up references in the same light are in the main checkout, `out/refs/`: `cloud.png` (stage 2), and
`reheat.png`, `reef.png`, `coastline.png`, `road.png` and `verge.png` (stage 3). They are made pictures, not photographs of
the island: take surface, edge, scale and light from them, never layout, and the five concept frames win where they differ.
If one is missing, make do without it. For each: set the running game's nearest view beside the reference, name the largest
difference, fix it, and repeat for at least three rounds. Keep each pair in `out/` so that the critique can see it.

Two more things worth trying in stage 3, kept only if they look better: middle-sized objects where the player is low and slow
(lamps, signs, drains, fences, vehicles, wet ruts by the runway and lanes), and slight motion blur of the near ground at speed,
never of the aircraft or the sights.

## Stage 2 also lays the base for the finish

Read `docs/specs/2026-12-22-light-and-finish.md`. Stage 2 makes the frame's base described there: solid things into one half-float
target with sampleable depth, `grade` taken out of every material into one last pass, and fire, lamps and lit windows allowed
to be brighter than white. The picture must look the same or better after that change alone; show it with a before and after.
Bloom, temporal anti-aliasing, motion blur, contact shadows and screen reflections are being built apart on `feat/finish`: do
not write them here, in any stage. Stages 3 and later return linear light from every material and never grade.

## Added for Stage 3: what the five frames still show

Read from the captures after the sky and cloud work, each beside its concept frame (sheet: `out/rebuild/three-against-concepts.jpg` in the main checkout). In order:

1. **The wet runway is too dark.** In `landing.png` the concrete is the brightest thing on the ground: a pale silver sheet of sky, broken by slab joints and tyre marks, right up to the threshold. Here it is charcoal with a few pale puddles. The wet film itself has to reflect the sky at a low angle, not only the standing water.
2. **The land slice does slabs, puddles and reef better.** Read its pavement and shore code in the sibling worktree `land` (`rebuild/land/`, read only) and carry over what makes them work, under this build's light.
3. **The shore on the bomb run is a smooth pale curve.** The concept has black broken rock, white surf and dark water between. Where the real coast is a beach, the reef flat off it still breaks the edge.
4. **Grass and moor near the camera go to near black.** The concept keeps them dark but readable, with brown and olive in them.
5. **The exhaust is two flat yellow discs.** The concept has small orange cores inside dark petals, with a thin plume.
6. **Small separate clouds hang in a clear layer.** The concept's low cloud is one torn mass with wisps, open in the middle.

## Engines in Stage 3

Do the reheat's light on the ground and spray in this stage. Leave the nozzles and flame alone beyond removing the flat disc: the new Typhoon brings its own nozzles, and one engine pass follows it (`docs/specs/2026-12-23-engine-pass.md` in the main checkout).
