# The Typhoon, from scratch

## Why

The Typhoon is on screen for the whole game and is its weakest-founded asset. `jet_body` in `assets/library.json` is
about 3,900 triangles (count every `jet_*` part first and record the true total). `README.md` records that the
airframe and its texture atlas are adapted from an official recognition model and that permission to redistribute the
adaptation has not been established. All three rebuild slices reuse it, so whichever is carried through needs a new one.

This build makes a new aircraft that owes nothing to that model. It is independent of the renderer and is not wired
into the game here. Everything below is a working choice, open to change.

## Rules of origin

- No vertex, outline, uv or pixel may come from the present `jet_*` meshes, `textures/raf_typhoon_*`, the blend's jet
  collections, or any downloaded model or drawing. They may be looked at only to list which parts, pivots and
  attachment points the game needs, and to make the comparison sheets.
- Shapes come from published dimensions and from measurements off several public photographs. Record every figure
  with its source and which shapes are by eye, in `docs/notes/typhoon-sources.md`. Commit no photograph and no drawing.
- Markings are drawn by code. No real unit's crest or a real aircraft's serial. Record what is known about the use of
  national markings, as an open question if it is not settled.

## What to build

1. **Airframe**, as plain geometry in a new `tools/typhoon_model.py` on `tools/shapes.py`: one continuous skin for
   nose, forebody, chin intake with its splitter and a real duct going dark inside, spine, fin with its base intake,
   delta wing with true section and twist, leading edge slats, canards, wingtip pods, airbrake, and a tail with the two
   nozzles. Curvature must hold in silhouette from the chase camera, ten metres behind and above, where the player
   spends the game. No faceted edge on the canopy, intake lips, nozzles or spine from there.
2. **Nozzles** with separate petals, inner and outer, that open and close, and a lit interior: liner, flame holder.
   They are the nearest thing to the camera.
3. **Cockpit**: clear canopy with frame and thickness, seat, pilot with helmet, coaming and head-up display glass.
4. **Undercarriage**: legs, links, wheels, doors with thickness, wells with depth. Tyres stand on the contact points in
   `gear.legs` in `src/airframes.js`; report where the real nose wheel sits against that figure and do not edit it.
5. **Stores**: pylons, launchers, Paveway, ASRAAM and gun port, sitting where the present strike and release points are.
6. **Surface**, drawn by code at the size it is seen, never tiled or enlarged: base colour, roughness, metalness and
   normal. Panel lines, fasteners and access doors in the normal and roughness more than in the colour; restrained dirt
   that follows airflow, hinges and vents; heat staining round the nozzles; formation light strips; a wet-weather
   roughness option. Markings lie in the skin. Mirrored lettering must read correctly on both sides.
7. **Levels**: hero up to about 60,000 triangles, a middle one near 18,000 for a phone, a far one under 2,500. Texture
   sizes for each, with the memory they take. Merge by material; the hero should need no more draw calls than the
   present aircraft.
8. **A file of its own**: `assets/typhoon/typhoon.json` and `.bin` (or one GLB), with part names, pivots, hinge axes and
   attachment points matching what `src/aircraft.js` asks for, and a short note on how a page loads it. A second run of
   the script gives the same bytes.

## Limits

- Do not write `assets/RANGE.blend`, `assets/library.*`, `assets/meshes.*`, `src/`, `physics.js` or `control.js`.
  Another branch owns the blend and the library.
- Judge it with `python tools/model_sheet.py` or an offscreen OpenGL preview of your own that shows base colour,
  roughness and normal under one low sun and a sky. No browser job is needed; those queues are full. Blender only if
  geometry on `shapes.py` cannot do a part, in a short capped job and a file of its own.
- No names, machines, dates of decisions or quotes in code.

## Done when

- Sheets under 2 MB each in `out/typhoon/`: eight angles; the chase view at 1920 x 1080; close views of nozzles, cockpit,
  intake, gear and a wing panel; gear and nozzles at three stages; three levels side by side; new beside old.
- A test script holds: faces outward, no open edge where the skin should be closed, left and right match, overall
  length, span and height against the published figures, tyres on the contact points, gear inside the skin when up,
  stores clear of gear and ground, every part and pivot the page asks for present, and the bytes repeat.
- A reviewer who has not read the code looks at the chase view and names the aircraft and variant without being told.
- An honest list of what still looks wrong, worst first.
