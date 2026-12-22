# Shared data: runway, shore and smoke

Part of `docs/specs/2026-12-22-next-level.md` (items 4, 6 and 8, section 5). Read that first. Three renderer rebuilds are
competing; this work must serve whichever is chosen, so it makes data files and previews, not shaders in a slice.

## Build

Write only to `rebuild/shared/ground/`, new `tools/shared_ground_*.py` or `.mjs`, and this spec's notes. Frame: x south,
z west, y up, 0.85 horizontal scale, airfield at y = 0. Check that against the repository before trusting it.

1. **Pavement.** One unique map of the whole runway, taxiways and apron, at 20 cm, and at 10 cm in pieces: colour,
   roughness, small height, and wetness derived from that height so that pools lie in real low spots. Slabs or asphalt as
   the airport really has them, patches of different ages, sealed cracks, rubber where aircraft land, oil on stands, worn
   paint with correct marking shapes. All generated, never tiled or enlarged. No two hundred metres may look alike.
   Report the bytes and the memory of each size.
2. **Airfield lights.** One table: edge, centreline, threshold, end, approach, approach angle and taxiway lights, with colour,
   direction, beam and brightness, fitted to the drawn thresholds. Find the current aeronautical information publication
   entry for EGJJ and take facts from it, not drawings. Anything it does not confirm is marked and off by default.
3. **Shore waves.** For La Corbiere and St Ouen's Bay: solve wave travel time over the seabed and store arrival time,
   direction, height gain, and how much of a breaker survives a bar, as a strip about 600 m wide at 4 m a cell. Seabed from
   the tidal surface on branch `rebuild/land` (read it with `git show`), a modelled slope below it. Method after Ultra-Water
   (MIT, github.com/IanCadle/Ultra-Water): write our own solver, and keep the notice if any code is adapted. Include a small
   reference function that gives crest height and foam at a point and time.
4. **Smoke.** 8 to 12 shapes lit from six directions, with a channel for fire glow and one for thickness, extending the method of
   `tools/picture_puffs.py` on branch `rebuild/picture` (copy it here under a new name). Smoke for: burning fuel, soil,
   masonry dust, gun impact, missile trail; and a water column with a dome, a column and a falling curtain. Say how each is
   sequenced in time and lit by sky, slot and fire.

## Data

Use what is in this repository and on the two branches named. **Download no datasets, models or textures**: list what would
help, with its source, size and licence. Reading public web pages and source code online for facts is fine. Credits go in
`rebuild/shared/ground/SOURCES.md`.

## Done when

- One command rebuilds every file, twice, to the same bytes.
- Tests: lamps on their lines and at their spacing; markings in the right places; pools only in low spots; waves reach
  shore from the sea and never travel through land; smoke sheets have clean edges and their six lights add up sensibly.
- Previews in `out/ground/`, under 2 MB each: the whole airfield in plan; the runway from the ramp, takeoff and landing
  camera poses with a simple sky reflection, beside `concepts/`; twelve frames of surf at La Corbiere in plan and one oblique; each
  smoke shape under the slot light, and one blast of each kind as a strip in time. Look at each and correct what looks wrong.
- A page of notes for a renderer: file layouts, units, how to draw each part, expected draws, triangles and memory
  against the ceilings in items 4, 6 and 8, for desktop and phone.

## Notes from the build

- Files, units and how to draw each part: `rebuild/shared/ground/NOTES.md`. Credits and data worth having: `SOURCES.md` beside it.
- One command: `python tools/shared_ground_build.py`, with `--twice` or `--check` for the byte comparison. Tests: `node tools/shared_ground_test.mjs` and `python tools/shared_ground_test.py`. Neither is in the project's own test chain.
- Item 2: the November 2026 publication lists the approach, edge, centreline and slope lamps, so the parent spec's line that the current manual no longer does is out of date.
- Item 1: 5 MB at 20 cm holds for the runway alone. The whole airfield is 20.9 MB at 20 cm and 83.5 MB at 10 cm, so the renderer keeps a window of cells.
- Item 4: `tools/picture_puffs.py` is no longer at the tip of `rebuild/picture`; it was read at commit 67c33c0. The full sheets fit the 11 MB ceiling only when compressed.
