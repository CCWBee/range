# St Catherine's Breakwater meets the shore

Owner, 30 December 2026: "making sure st cathrines breaktaater is connected to the land correctly".

## Build
1. First show the fault: photograph the landward end in the page on both levels from the bay, from the sea, from above and along the road (`tools/picture_shots.mjs` or `tools/qa_tour.mjs --at 377,382,387,392,397,402,407,412`), and lay the plan over the satellite picture and the map with `tools/landmarks/overlay.py`. Say what stands apart from what, in metres.
2. Then mend it so that the arm runs on to the land as it really does: its two levels, walls and road carried to the shore, the road joined to the mapped road that comes to it, the slope and car park at the root as the map has them, and rock or bank where wall meets ground, with no gap, step, floating edge or bare end. The town's road, its lamps and cars agree with it.
3. Do it in `tools/landmarks/sites/east_breakwater.py` and the pack if that is enough. Bake the ground again only if the fault is in the ground, following "To change the ground" in `tools/landmarks/README.md`, and for the fewest tiles.
4. Look along the whole arm while there: anything else that floats or is cut off is part of this.

## Bar
- From every side on both levels, near and at 1 km: no water or sky between arm and land, and nothing buried or hovering by more than .3 m at the joint. A check in `tools/test_landmarks.mjs` measures the joint against the drawn ground and fails on the old pack.
- The east pack stays inside its limits; run every step the README asks for after a pack changes.
- Before and after pictures, side by side, on both levels.

Files: that site, its three pack files, the plants cut for it, the ground only if needed, tests and notes.
