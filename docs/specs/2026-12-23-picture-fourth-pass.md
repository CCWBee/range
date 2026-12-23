# Picture rebuild: fourth pass

Follows `2026-12-22-picture-third-pass.md` (finished 23 December 2026, code at `c52de14`). Everything here except the quoted target is an agent's working choice, open to change.

## Target

The concept frames, `concepts/landing.png` first. The owner on where it stood: "wow thats much better that image", and on order: "Optimisation can always come after". Look first, then speed.

## Order, and why

1. **Shape and pattern now, in two worktrees.** Only what the coming light will not change: which clouds exist, where ponds, tracks and edge water lie, what ground is under the buildings south of the harbour. No brightness, palette, sky bake or mirror changes, and none of the nine files that conflict with `feat/finish` (`glsl.js`, `ground.js`, `land.js`, `lights.js`, `main.js`, `models.js`, `sea.js`, `town.js`, `tools/picture_shots.mjs`).
   - `rebuild/fourth-clouds`: finding 2, and the shape part of finding 12. File: `rebuild/picture/clouds.js`.
   - `rebuild/fourth-ground`: the shape parts of findings 4, 7 and 8. Files: `tools/picture_land.py`, `tools/picture_town.py`, `tools/picture_vectors.py`, `tools/picture_harbour.py` and the data they write.
2. **Join `feat/finish`** once its run has ended, by its `rebuild/shared/finish/JOINING.md`, after running `git merge-tree` again. Then merge the two branches above.
3. **Rank again on the joined build**, then do tone and material: findings 1, 3, 4, 6, 9, 10, 13 and speed (11, 15).
4. **New Typhoon** as a squash (never with its history), markings on. Then the engine pass, `2026-12-23-engine-pass.md`, which takes finding 5's flame, spray and streaks and finding 14's wheels.

## Findings of the last look, in its own rank order

### 1. Upper half of landing.png, takeoff.png, ramp.png and town-far.png (browser, GTX 1660); drive.png and climbahead.jpg in out/crit5. Code: tools/picture_sky.py; hang, lee and the relief term in buildSky, rebuild/picture/sea.js.

**Fault.** The sky is still the largest gap. Large shelves now exist, but dozens of similar light and dark streaks run across all of them, so there is no quiet area and no single place where the light gets through. The top right of landing measures 121 with a spread of 22, against 84 and 11 in the concept. The gold opening is a tall smooth gradient with small dark flecks scattered on it, where the concepts have a thin band cut by heavy cloud. In a climb the deck turns into soft smears pulled towards the top of the frame.

**Direction.** Take detail away before adding any. Make the deck over the right of the runway one dark, nearly plain mass at about 85, and allow contrast only within a few degrees of an opening. Drop the deck's lower edge so the gold band is about half its present height, and break it with two or three solid shelves in place of flecks. Overhead, fade the stretched panorama out above about 45 degrees into a separate flat layer with its own coordinates. Judge at landing, climbahead and drive together.

### 2. out/crit5/otherend.jpg and othernear.jpg (four or five dark lumps over the approach), harbturn.jpg, vlow.jpg, fieldlow.jpg, high.jpg; south.jpg, street.jpg, coast-low.png and the upper left of takeoff.png. Code: layBanks and heap, and the light terms in WALK, rebuild/picture/clouds.js.

**Fault.** Loose dark clouds hang under a finished ceiling in almost every view away from the staged ones. They have flat undersides, evenly dark bodies, a fuzzy pale top and clear air all round, and they join neither the deck nor each other. Several have a pale hole near the middle that looks like a mistake. From above, in high.jpg, one sits over the sea like a floating island. The approach from the other end is the worst case, and every player who lands that way sees it. The report says the scattered banks are gone; the list still holds twelve single banks and three chains.

**Direction.** Delete every single bank that is not part of the cloud pose or the hard flight's bank. For the three chains, lift the tops well into the deck and fade the body into the deck's own colour over the upper third, so that no top edge can be seen from below. Leave only ragged curtains and scraps beneath. Fill the pale holes. Then check from both runway ends, the harbour and above: if an outline closes all the way round, the cloud goes.

### 3. ramp.png, landing.png, roll40.jpg and takeoff.png, the whole runway; out/crit5p/side.png (offscreen). Code: rebuild/picture/ground.js, buildPavement fragment shader (level, film, pool, tilt, mirror_).

**Fault.** The material is much better and the slabs hold, but the brightness now comes in soft smoky blotches that drift across the joints. It reads as mist or cloud shadow lying on dry concrete, not water. The concept has crisp slab-shaped changes and small, hard, very bright pools drawn out towards the viewer. Mid runway averages 95 against 111 on my patch, its brightest 1% is 140 against 210, and the patch beside the threshold is 59 against 88. Slabs are also very large and evenly ruled, so the joints look like a drawn grid.

**Direction.** Make the soft noise inside a slab much weaker and let the step from slab to slab carry the change. Give pools a sharp inner edge and let them mirror the bright horizon at nearly full strength, so a few reach 200 or more. Stretch reflections along the line of sight. Add tyre-darkened lanes, patched slabs and joints that vary in width and darkness. Aim for the concept's peaks, not a higher average.

### 4. bomb.png, bay.jpg, fields.jpg and coastw.jpg (browser); out/crit5/high.jpg, the land from the foreground to the horizon. Code: the final mix in rebuild/picture/land.js; air() in rebuild/picture/glsl.js; the palette in tools/picture_land.py.

**Fault.** The land from the air has hardly moved. The bomb foreground measures 36 against 19 in the concept and the distance 50 against 65, so near and far are almost the same tone. There are no ridges, no haze steps and no broad light and dark. From height the island is one dark speckled mat of equal small fields, and the grey ponds are spread evenly like confetti across the heath.

**Direction.** Set the values first: near heath down to about 20, distance up to about 65, with haze that lifts the valleys and leaves crests dark. Lay two or three broad cloud-cover patches several kilometres across over the land, strong enough to see at thumbnail size. Remove at least half the ponds and string the rest along drainage lines. Compare as a small greyscale image beside the concept before looking at any detail.

### 5. takeoff.png (browser), lower centre, x 780 to 930 and y 760 to 1080; compare roll40.jpg, which works. Code: rebuild/picture/ground.js, the reheat loop (the paint factor in own, and the plain light on c); buildSpray in rebuild/picture/clouds.js.

**Fault.** From straight behind the two streaks are now convincing. In the staged take-off the painted centre line runs between them as a wide, pale, solid bar, brighter than the water beside it, so the eye sees three stripes. The plume stops in mid-air and the streaks begin lower down with an unlit gap between, so flame and reflection look unconnected. The spray is grey-mauve puffs with visible round edges, not a torn sheet lit from inside.

**Direction.** Treat the paint as wet: cut its own colour under the film, wear it through, and let the same streak shape cross it at nearly the strength it has on concrete. Start a wide, dim glow directly under the nozzles that narrows into the streaks, so the gap closes. Replace the round puffs with low, thin sheets stretched along the travel, orange at the flame and grey within a few metres. Judge at swings of 0, 6 and 15 degrees, and make a short clip, which has still not been done.

### 6. out/crit5/othernear.jpg, lower two thirds; road.jpg, both sides; landing-old.png, lower half; edge.jpg and village.jpg. Code: the grown block in rebuild/picture/land.js; buildGrass in rebuild/picture/ground.js.

**Fault.** Low grass still looks like motion blur in a still picture. At eye height it becomes long horizontal smears, and from 30 m it is a soft olive camouflage with no blades, tufts or shadow. It is lighter than the concept: 41 against 28 on my landing patch, with more than twice the spread. In verge.jpg the few real clumps are thin dark blades standing on a blurred carpet, and they stop a short way out.

**Direction.** Drop the comb term below about 40 m of eye height and replace it with a tufted height pattern: dark gaps, pale tips, no direction longer than a tussock. Carry real clumps to 60 or 80 m and beyond the airfield, thinning gradually and tinted from the ground below them. Bring the average down to the concept's. Test at othernear, where nothing hides it.

### 7. out/crit5/vlow.jpg, lower right; blast.jpg, the tracks; out/crit5p/village.png (offscreen), left and centre; otherend.jpg, left; edge.jpg. Code: the near-road block in rebuild/picture/land.js (track, patch_, the drain-side water term w2); the road paint in tools/picture_land.py.

**Fault.** The near tarmac in road.jpg is a real gain. From the air it goes wrong in two ways. Water along the edges breaks into short pale dashes of similar length, which read as painted lane markings, worst on the narrow lane in vlow.jpg. Footpaths and tracks are flat, dark, even ribbons with hard edges, like tape laid over the heath, some of them jagged at the bends. Patches in the tarmac show as outlined diamonds lying at an angle to the road.

**Direction.** Make edge water rare and irregular: a few long pools where the ground dips, on one side only, and none on most stretches. Tracks should be two faint ruts with grass between, fading in and out, with no outline and a width that varies by half. Align patches with the road's own direction and drop their dark outline. Check from 30, 80 and 200 m up.

### 8. out/crit5/harbturn.jpg (browser), the whole lower right; townlow.jpg and harbourlow.jpg, the hill at left. Code: the settlement paint in tools/picture_land.py; the plant rules in rebuild/picture/models.js; rebuild/picture/town.js.

**Fault.** The centre of St Helier now holds together, but the ground south of the harbour does not. Turning over it, the power station, the incinerator and the houses stand on a brown, muddy hillside with shrubs, pale puddle flecks and no streets, yards or walls. The flecks on the hill look like patches of snow. Lamps there light nothing. The blurred texture also shows its low resolution at this height.

**Direction.** Extend the paving, yard and garden base over all built-up and industrial ground, not just the centre, and paint the mapped streets through it at full width. Remove standing water from slopes steeper than a few degrees. Give the industrial site hard standing, fences and parked vehicles. Judge it at harbturn, which is a turn any player will make.

### 9. rockclose.jpg (browser), lower left and lower right; coast-low.png, centre foreground; harbourback.jpg, the islet; out/crit5/townlow.jpg, the rock at right. Code: granite() in rebuild/picture/glsl.js; the shoreline cut in rebuild/picture/land.js; the final foam mix in rebuild/picture/sea.js.

**Fault.** Foam and the mid-distance reef are now good. The nearest rock is still nearly black, a smooth hump with large flat triangles showing, and square blocks sit on it as if from another set. The new torn waterline cuts the low rock into black scraps with ragged holes, like burnt paper floating on the water. The harbour rocks are smooth dark lumps with no joints at all.

**Direction.** Raise the wet rock's middle tones and let its upper faces take a cool sheen from the sky. Break the hump's surface with the same joint pattern as the blocks, in shape and not in colour, and refine the mesh within about 150 m. Restrict the torn edge to a band of a few centimetres in height, and discard any scrap that has no connection to a larger rock.

### 10. Outer quay and pier in harbourlow.jpg (browser) and out/crit5p/harbour.png (offscreen), lower right; the moored boats in harbourlow.jpg. Code: buildHarbour in rebuild/picture/town.js; LAMPLIGHT; buildBoats in rebuild/picture/lights.js.

**Fault.** The harbour's shape is right, but its light is not. Some piers glow the same amber from end to end like a lit strip, with a neat bright line along the coping, while the pier beside them is dark. Lamps are points hanging in the air with no post, so several seem to float over the basin. On the GTX 1660 the boats are covered in salt-and-pepper speckle. That speckle is not visible in my view on the Intel chip. A likely cause, not proved, is the exact test t.x==2. on an interpolated value in the boat shader.

**Direction.** Let each lamp make its own pool that falls to near dark between posts, and light the wall face only below a lamp. Draw a thin post under every quay lamp near the eye. In the boat shader compare against a range, not an exact number, or pass the part number without interpolation, then confirm on the GTX 1660.

### 11. inside.jpg (browser), left half and lower right; report.json, hard flight, first sixth at an 18.2 ms median. Code: WALK in rebuild/picture/clouds.js (jitter, step length, deep, room, by).

**Fault.** Inside a bank there is now a light side and a dark side, which is the right idea. But a fine diagonal weave covers the whole picture, clear on the desktop and stronger on the phone. Everything is equally soft, with nothing near the eye to give speed. It remains the slowest moment: nearly all of the 388 frames over 16 ms fall here, and the 95th percentile is 21.6 ms against 16.

**Direction.** Time the walk and its three light looks separately first; that is still not done. Then use a smaller cloud picture while the eye is in cloud, stop the walk at a few hundred metres, and use a less regular jitter with a small blur to remove the weave. Spend part of the saving on a few near wisps that stream past the canopy and partly cover the wing tips.

### 12. cloud.png (browser): the slab at upper right, the left mass, and the pale puffs at lower left and lower right. Code: the first entries of layBanks, heap and the rim term in rebuild/picture/clouds.js.

**Fault.** The left mass is now good cloud. The right one is still a slab: a smooth top, a flat dark side with almost no structure and a straight sloping underside. The two lower puffs are soft blue-grey balls with no detail, in a different light from the masses above them. The concept wraps one torn body round the opening, with pieces reaching across.

**Direction.** Rebuild the right mass from the same lobe sizes as the left, with a torn lower edge and scraps bridging towards the centre. Give the lower puffs the finest two scales of form and light them from the opening, so the side facing it is brighter. Let one of them pass partly in front of a wing.

### 13. othernear.jpg in out/crit5, the wall across the foreground; street.jpg, the near roofs; otherend.jpg, the houses; road.jpg, the blocks at left. Code: the field walls in rebuild/picture/models.js; roofs and walls in rebuild/picture/town.js; the plant quads.

**Fault.** Low passes still expose the props. The field wall is a flat slab with a crazy-paving line drawing on it, a ruler-straight top and an even height. It also runs across the approach within a few metres of the lamps. Roofs in town are large plain dark planes with no parapet, vent, gutter or tone change. Isolated houses are bare boxes set directly on grass, with no path, garden or wall.

**Direction.** Break the wall's top line stone by stone, vary its height, and bury it in a bank with grass overlapping the foot. Clear walls from the strip under the approach lights. Give flat roofs a parapet, a lighter wet patch and a few boxes, and pitched ones a ridge and gutter. Put a yard or hedge round each lone house.

### 14. bomb.png (browser), the bomb at about x 840, y 990; release.png; side.png in out/crit5p (offscreen). Code: rebuild/picture/models.js, the stores; POSES.bomb.loose in rebuild/picture/stage.js.

**Fault.** The bomb is better shaded and reads well in release.png. In the bomb pose it is dull green over dull green heath, with no bright edge, and it sits low in the frame, so it is easy to miss. From the side at landing the pale nose door still draws the eye and the legs look short; both are left for the new airframe.

**Direction.** Move the release view so the bomb falls against the pale sea or the wet flat, and add a cool light edge along its upper side and a lighter nose band. Darken the heath as in finding 4, which will help by itself. Leave the legs and door to the new airframe, but keep both on its acceptance list.

### 15. out/crit4d/desk/report.json and out/crit4d/phone/report.json (fly, hold and live); the stage report's line 'Flown by keys: no frame over 50 ms'. Code: tools/picture_shots.mjs, the live block.

**Fault.** The limits are missed as the report says, and three held views are now over 10 ms: coast-low 12.0, take-off 11.5 and cloud 11.4. The live figure needs saying in full: flown by keys, the page ran at a 17.5 ms median and a 21.2 ms 95th percentile on the desktop, and at 17.5 and 20.3 ms on the phone parts. That is below 60 frames a second on both, although the timed phone flight takes 8.2 ms, so something other than drawing cost may be holding it. The plan does not explain it.

**Direction.** Add the live median and 95th percentile to PLAN.md. Run the same animation-frame measurement on a blank page in the same job, to separate the browser's own pacing from the game's. Then find what coast-low and take-off gained in this stage by switching off the new granite, foam and reheat terms one at a time. Fix it after the picture work, as the owner asked.

## Limits as measured on the GTX 1660, not met

- Hard flight 95th percentile 21.6 ms against 16, with one frame of 63 ms.
- Held medians over 10 ms: coast-low 12.0, take-off 11.5, cloud 11.4.
- Server's first-frame count 15.1 MB desktop and 14.7 MB phone against 12. The page's own count, 10.3 and 11.2 MB, is inside it.
- Phone textures 217 MB and 176 draw calls, both above stage 1.
The owner put looks first, so these rank below the picture faults.

NOT CHECKED: a real phone, moving video, or a crash into the ground or sea.

The third pass's report says the scattered banks are gone. They are not: `layBanks` still places twelve by hand and three chains.

## A second reader's ranking, for step 3

GPT 6.3 ranked the same pictures without seeing the list above (full text: `out/rebuild/gpt-look-1610/run.log.final` in the main checkout). Its views are advice to test, not findings.

- **Both readers agree:** busy sky, loose clouds, runway sheen in the wrong pattern, blurred grass, water everywhere. Do these first.
- **New from it, all for `buildPavement()` in `ground.js`:**
  - The joints read as a grid of paving slabs before the wet is noticed. Halve the seam and the step from slab to slab; fill, wear or lose some joints. This pulls against finding 3, which asks the step to carry the change: try both and judge at landing and take-off.
  - The brightest reflections belong in two long broken tracks along the wheel paths, with matt concrete between. A wetness map made for this runway (wheel tracks, dips, drainage) would hold this better than noise.
  - The threshold bars, edge lines and centre line are nearly lost. Give paint its own mask, wear and wet response, and keep its coverage at a distance.
- **New from it, framing (`chase()` and `pose()` in `main.js`):** at landing the span is 37% of the width against 41%, the near threshold edge 50% down against 57%, the exhausts 79% against 85%. The bomb view needs to look further down with more land in it. These are its estimates by eye: measure before changing.
- **Set aside:** moving the sea beside the runway. The layout stays Jersey's own.
- **Leave alone:** the rocky shore from a distance, open sea, harbour layout, take-off camera angle, time of day. The other reader still faults the nearest rock (finding 9).
