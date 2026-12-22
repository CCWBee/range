# Shared data: the town at dusk

Part of `docs/specs/2026-12-22-next-level.md` (items 5 and 12, section 5). Read that first. Three renderer rebuilds are
competing; this work must serve whichever is chosen, so it makes data files and previews, not shaders in a slice.

## Build

Write only to `rebuild/shared/town/`, new `tools/shared_town_*.py` or `.mjs`, and this spec's notes. Frame: x south,
z west, y up, 0.85 horizontal scale, airfield at y = 0. Check that against `src/jersey.js` before trusting it.

1. **Lamps.** A packed table: position, ground height, height above ground, colour, brightness, direction where it has
   one. Placed by rule along roads that are tagged lit, main roads and built-up streets; lanes stay dark. Harbour quays,
   the airport apron and seafront get their own rules. Record which are mapped and which are plausible.
2. **Night light map.** Every lamp's pool on the ground baked into one map for the island at 4 m, with buildings blocking
   light in plan, and an 8 m version for the phone. Linear values, stated units.
3. **Windows.** For each building: use, storeys, share of lit rooms at dusk, colour spread and a seed; and one glow value
   for the far distance that keeps the same total light. Write the merging rule (panes, storeys, one glow) as a small
   reference function with a test that total light is constant over distance.
4. **Traffic.** Road paths in a texture-shaped table, so a car's place comes from time alone. Drive on the left, give way
   to no one, never leave the road, stop at no visible seam. Flow by road class.
5. **Sea lights and harbour.** Table of lights with rhythm and sectors; streak anchors on harbour water; berths for boats
   inside the marina outlines with size and heading. Mark every rhythm that needs a current light list.
6. **St Helier's shape.** About eight districts, each with a storey range, roof mix and wall colours, and the assignment for
   every building in the parish; then about 20 landmarks as plain geometry on `tools/shapes.py`, with size sources.
   Do the districts before the landmarks. Leave out any landmark the game already has.

## Data

Use what is in this repository, what `git show rebuild/land:<path>` holds, and any OpenStreetMap extract already on this
PC that the project's notes name. **Download no datasets, models or textures**: list what would help, with its source, size
and licence. Reading public web pages for facts is fine. Credits go in `rebuild/shared/town/SOURCES.md`.

## Done when

- One command rebuilds every file, twice, to the same bytes.
- Tests: every lamp and car on or beside a road, none in the sea, none inside a building; heights on the ground; light
  constant across the window merge; each building in one district.
- Previews in `out/town/`, under 2 MB each: the whole island at night in plan, St Helier and St Aubin's Bay in plan, and one
  oblique view from 900 m over the bay and one from 300 m along the Esplanade, drawn offscreen with simple shading so
  that lamps, windows and building shapes can be judged by eye. Look at each and correct what looks wrong.
- A page of notes for a renderer: file layouts, units, how to draw each part, expected draws, triangles and memory
  against the ceilings in items 5 and 12, for desktop and phone.

## Notes from the build

The numbers, file layouts and drawing rules are in `rebuild/shared/town/NOTES.md`; credits in `SOURCES.md` beside it.
These are the builder's choices, open to change:

- Nine districts, after the 2005 character appraisal, where the spec says about eight. Elizabeth Castle's rocks go with the Old Harbours.
- The light map is stored as pages of 64 texels, since most of the island is dark: 5.0 MB on the GPU at 4 m, 2.1 MB at 8 m.
- Whole storeys light a band at window height, not the full wall. A full wall read as a floodlit slab from 300 m.
- 23 directed stretches of road (some of them blind corners between houses) carry no cars, because a car there would clip a building or turn on the spot.
- 27 landmarks. None is in the game's own list, in that of `feat/jersey-models` (which is the same eight) or in `places.js` on `rebuild/land`. Le Marais flats, in St Clement, get their height from the building table only.
- The mapped extract is tracked, so the build needs no other project folder.
- A published height is taken as the top of the building itself, with the plant room above it; `top` in `landmarks.json` gives the whole.
  The source does not say which it means, so this can be turned round by lowering the walls.
- Buildings the game already draws keep their rows, with flag 16 and no light. The first fade from rooms to storey bands
  is 900 to 1,100 m on a desktop and 550 to 700 m on the phone, and the bands are broken along the wall.

For whoever merges, all outside what this work may write:

- `.github/workflows/pages.yml`, under `paths`, add `- '!rebuild/**'`, or a push touching only this data republishes an unchanged page.
- `CLAUDE.md`, under Layout: "`rebuild/shared/town/` holds packed town and night light data for a renderer (`NOTES.md`
  there). `python tools/shared_town_build.py [--twice]` rebuilds it; `node tools/test_shared_town.mjs` checks it and is not
  part of `tools/test_flight.mjs`."
- `STATE.md`: the data exists and no renderer reads it; frame times, lamp brightness and lit shares are unproven; and the
  open questions are the country main road lamps, a current light list, the promenade's lamp strings and whether the
  landmarks look right.
