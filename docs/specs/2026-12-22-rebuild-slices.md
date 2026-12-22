# Rebuild: three slices, one coast

## Why

The renderer is the limit, not its settings. Against `concepts/` the current build shows a flat painted sky, haze that
flattens the island to one brown sheet, turquoise water with a visible repeat, fields like felt, and houses that read as
crumbs from the air. Three slices are built from nothing, each on its own thesis, and compared as running scenes. One is
then carried through the whole game. Everything here is a working choice, open to change.

## What may go

Anything in `src/` that draws: world, post, effects, loader, the materials, the sky, three.js r160 itself, the packed
library format, the single-file bundle (separate hashed files loaded in stages are allowed). Say what replaces it and why.

## What stays

- The place: Jersey, from real data already in the repo (coast, roads, land cover, buildings, airport), and dusk after rain.
- The flight model (`physics.js`, `control.js`), the engagement rules and their tests. A slice reads them and does not edit them.
- The two aircraft and the thesis in `docs/DESIGN.md`: quiet, precise, military, lonely; the image is the product.
- No tiling and no upscaling: detail is generated or drawn at the resolution it is seen at, and no repeat shows from the air.

## The slice

A page at `rebuild/<slice>/index.html`, served over http, that flies the Typhoon with the real flight model along the
south-west coast: La Corbiere, St Ouen's Bay and the airport. No menus and no weapons. The bay, headland and airfield must
be finished; the rest of the island may be plain, but its outline must be right.

Seven poses, the same names in every slice, set by `window.slice.pose(name)` with the clock pinned:
`ramp`, `takeoff`, `cloud`, `bomb`, `landing` (framed as the five files in `concepts/`), `coast-low` (60 m over the
surf at La Corbiere, the lighthouse in frame) and `town-far` (900 m, the built-up south coast in the distance).
`window.slice.fly(seconds)` flies a fixed path and returns frame times.

## The bar

1. Beside its concept frame, each pose holds up on light, depth, ground and sky. Judge from the picture, never the code.
2. Distance reads: near, middle and far separate by light and air, and the far land is never one flat colour.
3. Buildings, hedges, walls and trees sit in the ground and read as what they are at 300 m.
4. The sea has scale, foam where it meets rock, and no visible repeat at any height.
5. GTX 1660, 1920 x 1080: median frame at or under 10 ms and 95th percentile at or under 16 ms on `fly(60)`.
6. A written phone route: what is dropped or baked, with a measured triangle, draw call and texture memory count.
7. First flyable frame under 12 MB transferred, the rest streamed. Current desktop bundle: 23.3 MB before anything shows.
8. No console errors, and the page runs or explains itself without WebGPU.

## The three theses

- **light**: the air is the subject. Physical atmosphere, volumetric cloud that can be flown through, wet surfaces, one
  sun and sky lighting everything. WebGPU with a WebGL2 path, on a current three.js.
- **land**: the island is the subject. Terrain, fields, hedges, walls, cliffs, buildings and roads rebuilt as real geometry
  with streamed levels of detail, from the best open elevation and survey data whose licence allows it.
- **picture**: the frame is the subject. Work backwards from the concept frames: heavy offline work in Blender (baked light,
  impostors, authored cloud and rock) so that the running page stays simple and quick, including on a phone.

## Limits

No paid service, no large local model, no copied game assets, and every outside data source or code named with its licence
in `rebuild/<slice>/SOURCES.md`. No names, quotes, machines or dates in code. Nothing is pushed.
