# First flight on the phone: three notes

The owner flew `77ab226` on an iPhone 15 Pro Max on 25 December 2026 and found no bugs. His words:

> No bugs from my end only thing is the missile impact camera moves with the object as opposed to stopping where the hit
> happens and fixing the pan onto the object, otherwise for now? Chefs kiss. One small thing I know the ocean rock was in the
> concept and it's true for part of the island but for at aubins bay at ouen and st brelade they aren't meant to be there, also
> could use a pass on the landmarks but yeah

Everything else he saw he likes. Change these three things and leave the rest of the picture as it is: same light, sky, cloud,
runway, flames, controls and take-off figures.

## 1. The hit camera stands still and pans

Now: `MunitionCamera.watch` in `src/camera.js` keeps the eye in the target's own frame, so it flies beside the wreck.

Wanted: the eye follows the weapon to the hit, stops there, and stays at one point in the world. It turns to keep the target in
the picture while the target flies on, burns and falls away.

- The eye may run on briefly to a stop (well under half a second) so the stop is not a jolt. After that its position does not
  change by more than a few centimetres until the hold ends. The one exception is a rise over ground or a roof that would hide
  the target or bury the eye, done once and early if it can be foreseen.
- No cut and no jump of heading between following the weapon and the hold. The turn is smooth and keeps up: the target stays
  inside the middle half of the picture, including one that passes close by the eye.
- The lens narrows as the target draws away, so a MiG still reads as a burning MiG at four seconds, and eases without pumping.
  Choose the limits by looking at the frames.
- Pick the stopping point so the eye is not inside the burst or run through by the target, within the last stretch of the
  weapon's own path.
- The same rule for a hurt target that flies on, a ship, a vehicle and a miss. What stands now for the rest: four seconds for a
  hit, one for a miss, letting go returns at once, pause, reset, a target that respawns, the marks, the phone's cap.
- Tests: rewrite the assertions in `tools/test_hit_camera.mjs` that hold the old behaviour, and add one that measures the eye's
  travel after the stop for every kind of target. Show it failing on the old code. `tools/qa_hit_camera.mjs`,
  `tools/qa_fight.mjs` and the sortie's checks may assert the old framing too.

## 2. No invented rock in three bays

Now: `shoal()` in `tools/picture_land.py` puts low ledges off every shore but the town's. PLAN.md says plainly that where they
lie is invented.

Wanted: St Aubin's Bay, St Ouen's Bay and St Brelade's Bay are open sand and clear water.

- Take the invented ledges out along the whole of each bay, headland to headland, fading out at the headlands and not along a
  line. Do the same for anything else that puts rock there without the map saying so: the block scatter (`rocks.bin`), the
  `rocky` field, the surf and shelter channels of the shore maps, the reef mask, the painted tiles, the far levels, and the
  phone's versions.
- Keep rock the map does have: the islets under Elizabeth Castle and St Aubin's Fort, La Rocco Tower's rock, and the headlands
  between the bays. If a mapped reef stands in one of the bays, keep it at its mapped size and list it with its map id.
- Leave the ledges everywhere else: La Corbiere, the north coast and the south-east are rocky.
- What replaces it must not be a blank: sand running out under shallow water, paler inshore, with ordered lines of breakers on
  St Ouen's and a gentler edge in the other two. Use the sea's own sand surf, which is there already.
- St Brelade's Bay includes the beaches to its east if the map shows them as sand. Find each bay's ends from the map data in
  the project (place names, coastline, beach outlines). The game's island is scaled and turned: use the project's own
  projection, and mark the three bays on a map picture so the ends can be checked by eye.
- A check that reads the finished data and fails if unmapped rock stands above low water inside any of the three, shown failing
  on the old data.
- Take before and after pictures from the air and from low over each bay, on both levels.

## 3. A pass on the landmarks

The game carries eight older models (`src/landmarks.js`: St Aubin's Fort, Elizabeth Castle, Mont Orgueil, La Corbiere, Fort
Henry, Fort Regent, St Catherine's Breakwater, Noirmont), the coast's towers and bunkers (`tools/coast_models.py`,
`tools/castle_models.py`), the airport, and 27 town buildings (`rebuild/shared/town/`). Most were made for the old picture.

- **Survey first.** Photograph every landmark in the new page as a player meets it, from a low pass and from a few hundred
  metres, beside what it really looks like. Say what is wrong: missing, floating or buried, wrong shape or size, flat single
  colour, no lit windows or lamps, not wet, wrong side to the light, shimmering. Rank by how much a player sees it on an
  ordinary flight. Also name any well-known Jersey landmark that is absent and would be seen from the air.
- **Then rebuild the ones that matter**, most seen first: outline right from every side, granite and render that take the
  dusk light and the wet as the rest of the picture does, lit windows and lamps where there are lamps, and each standing
  properly on its ground or rock. A few made well beat many touched lightly. Use the page's own materials and light; no new look.
- Shapes come from mapped outlines, published dimensions and looking at photographs. Look at photographs as reference only:
  never copy, trace, texture from or save one. Do not download models or data. Record sources and estimates as the project
  already does.
- Levels for distance, and a phone version of each. Physics heights and anything the player can crash into stay in step with
  what is drawn.

## Cost

On the GTX 1660, in one job against `77ab226`: take-off, the approach, each bay and the busiest landmark view may not get slower
beyond noise on either level. Download before ENTER may grow by no more than 0.5 MB on the phone level and 1.5 MB on the
desktop level; the phone level is already 0.4 MB over its plan, so win some back if it is easy. It ran well on the phone: do not lose that.

## Order

Three branches from this commit's parent: `notes/camera`, `notes/bays`, `notes/landmarks`. They join on `rebuild/notes`, which
also takes in whatever `rebuild/game` has gained since. Working choices are the agents' and are written as such in PLAN.md.
