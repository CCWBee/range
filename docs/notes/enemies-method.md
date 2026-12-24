# Making a traffic aircraft

One aircraft is one module, `tools/enemy_<name>.py`, its files `assets/enemies/<name>.*`, and its sources
a section of `docs/notes/enemies-sources.md`. The shared files know no aircraft and need no edit to take another. The MiG-15 is the worked example.

    python tools/enemy_<name>.py --draft --out DIR     a quick look, about a minute; leave both options off for the real one
    python tools/enemy_sheet.py <name> [--folder DIR --out DIR] --set all
    python tools/enemy_sheet.py <name> --one "azimuth,elevation,distance,x,y,z,fov" --out FILE.jpg [--clay] [--backs] [--level middle] [--broken 1] [--scorched]
    python tools/enemy_sheet.py <name> --before FOLDER                 an earlier build beside the present one, five sides
    node tools/test_enemies.mjs [name] [--folder DIR] [--prove]       chained from tools/test_flight.mjs; finds assets/enemies/*.json
    python tools/test_enemies.py [name]                builds again, compares every byte with assets/enemies

Draft in a folder of your own. `--backs` paints a face seen from behind magenta. Needs numpy, scipy, numba, Pillow, pymeshlab and moderngl; no Blender, no
browser. numba is held to four threads. Commit the assets with the module: the test compares hashes.

## The shape

Metres, +X right wing, +Y up, -Z nose. `enemy_shape.py` makes closed solids (`body`, `tube`, `wing`, `box`, `loft`,
`pieces` for small things from `shapes.py`) and joins or cuts them exactly (`join`, `minus`, `common`). Each triangle keeps its chart, its place
on the chart, its normals and its material through every cut, so an intake is a `minus` and its walls wear the duct's paint.

1. Build the starboard half with `half=True` (a flat face on x = 0), charts named `..._R`. Give it duct, pipe and cockpit by `minus`.
2. Cut it into parts with `tear`: `common(whole, tear)` comes away, `minus(whole, tear)` stays, and both get the same ragged
   face. Hollow each side behind the break with a smaller solid whose charts begin `torn`.
3. `.whole()` adds the mirror image, `.mirrored()` gives a port wing. Then add what is on one side only.
4. Loose closed solids (lamps, a pilot, aerials) go on with `+`, which costs nothing; use `join` where the surfaces should be one.

`build(level)` does this for level 0, 1 and 2 with fewer stations and returns a `Model`. `Model.add(name, solid, pivot, breaks, show)`:

- `pivot` is `{point, axis, range}`; the part is stored about that point. `breaks` is `{'away': [x, y, z]}`, the way it goes.
- `show`: `always`; `still` for blades at rest and `spin` for the `disc` that takes their place; `broken` for what only a wreck shows.
- The far level is one part called `all`, so `far_<name>`. The others are `<name>_<part>` and `mid_<name>_<part>`. Middle keeps every part that comes away.
- A `disc` carries a picture of its own, uv 0 to 1 over the circle. The module's `pictures()` returns it by name, made with `whirl`, blur in the alpha; its material names it as `map` with
  `transparent`, and its part goes in `CHECK['open']`. No corners show, and the far level can have it for a few triangles.

A chart named `sw:<finish>` is a flat finish from `FINISHES`: no texels, shading in the corners. Use it for anything small. The atlas is
shared by all three levels, so name a chart the same in each.

## The surface

`PAINT` maps a chart's name, less its side, to `f(c, s)`: `c` is a `Canvas` in metres, air from left to right, `s` is 1 for starboard. `'torn*'`
catches every chart that begins so. Fields `c.x c.y c.z c.run c.across` are arrays; build other fields from them, such as the share of the chord. Tools: `patches`, `joint`,
`rivets`, `cut`, `door`, `vent`, `hole`, `coat`, `stamp`, `soot`, `wear` (last), `torn`; `red_star`, `lettering`. Relief and
roughness carry the lines, colour only a little. `heat(c)` says where it burned, 0 to 1; the scorched set follows from it.
`c.noise` goes by the chart, so it stretches and turns with it; `c.burn` goes by place on the aircraft, one size everywhere. Use the second for burns, and wherever a chart is squeezed.

## The module

| Name | What it holds |
|---|---|
| `NAME`, `ATLAS` | file name; sheet size, 2048 |
| `BASE`, `FINISHES`, `GLOW` | (colour, roughness, metalness), linear; light for a lamp's finish |
| `MATERIALS`, `SCORCHED` | as `buildMaterials` reads them, plus `emissive`, `emissiveMap`, `emissiveIntensity`; the changes when burnt, one entry for each material |
| `build(level)`, `PAINT`, `heat(c)` | above |
| `DENSITY`, `INNER` | texels for a chart against the skin's 1; finishes seen only in a break |
| `ATTACH` | points for effects: nozzles, lights, muzzles, `fires`; `carried`, full part name to full part name, for a part such as a propeller that goes wherever another goes |
| `CHECK` | below |
| `MIDDLE`, `CLOSE`, `BREAKS`, `OLD` | where the sheets look; every asset of the present model with its place, for the sheet beside it and for the test that none of its corners is in the new one |

`CHECK`: `length`, `span`, `height` (each optional but the sheets need the first two), `tolerance`, `budget` and `draws` for each level, `away` (parts that come off), `open`
(parts not closed), `apart` (metres the sheet pulls them), `oneSided` (boxes, low corner then high, where the sides differ on purpose).
`memory` caps the megabytes of sheets a desktop, a phone and a burnt aircraft load; `also` holds a second published length, with boxes to leave out. `ATTACH['viewing']` gives the hit camera's distance and where the
far level may begin. No piece left on the body may touch nothing, and a wire holds nothing up. Where blades reach past the
body, `measure` names the parts the size is taken of, and `far` gives the far level its own sizes.

## What went wrong here

- A union that is refused as open: a lid wound the wrong way, or a section that crosses itself. `loose_edges(solid)` counts them.
- A section function is called at hundreds of values of `v`, so it must take any `v`; use `corners` for a straight-sided one.
- Black patches in a skin: a second solid lies within a few millimetres of it. Join them or move them well apart.
- Triangles go into torn faces and thin frames first. Print them by chart before cutting the skin's own.
- A frame cut from the skin's own shape needs the skin's own stations, or it sinks into it between them.
