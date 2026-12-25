# Landmarks

Castles, towers, the breakwater and the like, for the rebuilt picture. Each side of the island is a pack of its own, so two
people can work at once without touching the same file.

## Add one

1. Make `sites/<name>.py`. Nothing else has to be edited: `build.py` finds every module there.

   ```python
   from landmarks.kit import ALL, FAR, MOST, NEAR, Site, plan
   from landmarks.towers import round_tower

   SIDE = 'west'            # or 'east'

   def build():
       s = Site('La Rocco Tower', 167176635)             # a map id, a list of them, or a point (x, z)
       ...
       s.clear(s.outline(167176635), 6)                  # the town's stand-in goes
       s.sources += ['...']; s.estimates += ['...']      # kept in the pack's JSON
       return [s]
   ```
2. `python tools/landmarks/build.py west --quick --look out/look --only rocco` draws it from every side in seconds and leaves the packs alone. Magenta is a face seen from behind.
3. `python tools/landmarks/build.py west` bakes the pack; then `node tools/test_landmarks.mjs`, then a photograph of the page through the oracle.

**West** is the west and south coast with the bays and the airport; **east** is St Helier, Elizabeth Castle, Fort Regent and the east. Outputs in `rebuild/picture/data`:
`landmarks_<side>.json`, `landmarks_<side>.bin.gz`, `landmarks_<side>_phone.bin.gz`. Commit your own side's three only. They are made from the ground in `rebuild/picture/land`, so **build both again after the ground changes**.

Notes: write yours in `docs/notes/landmarks-west.md` or `docs/notes/landmarks-east.md`, and leave `STATE.md`, `PLAN.md` and `CLAUDE.md` to whoever joins the two.

Files with one owner while two work: `rebuild/picture/data/made.*`, `kit.*` and `buildAirfield` in `models.js` (the lighthouse, tower and terminal) belong to west; `rebuild/shared/town/landmarks.*`
(the 27 town buildings) to east. `kit.py`, `towers.py`, `build.py` and `rebuild/picture/landmarks.js` are shared: put what only you need in your own module, and make a change to them its own commit so that it can be taken across.

## The frame

Plan positions are the game's x (south) and z (west) less the site's centre; plan sizes are .85 of the real ones, so a published width goes through `plan()` and a mapped outline does not. Heights are true metres above the page's
sea (y = -82.6 in the game). Angles are degrees from x towards z.

`s.outline(id)` gives a mapped shape, `s.outline('Elizabeth Castle')` one that has only a name; `s.line(id)` an open way. `s.land(x, z)` is the lowest and highest ground there as desktop and phone draw it, negative
under water; `s.foot(outline)` is deep enough for walls to meet it on both. The drawn ground is coarse: La Rocco's reef, the rock under Mont Orgueil and the breakwater's bed are not in it, so a landmark on a rock brings its rock (`s.rock`),
no wider than its footing. St Aubin's, St Ouen's and St Brelade's bays are sand by the owner's wish: do not put a reef in them.
Do not bake the ground again for a landmark.

## Shapes

`walls`, `lid`, `prism`, `curtain` (a wall along a line, with heights that may follow the ground), `merlons`, `box`, `revolve`, `rod`, `gable` (hipped with `hip`), `pane`, `window`, `rock`, and `mesh` for any faces wound anticlockwise from outside.
`towers.py` has the round towers with their boxes, and the Martello towers.

A surface is a name in `SURFACES` or a pair `(kind, (r, g, b))` in linear colour. The kinds are fixed, as the shader knows them by number: ashlar, rubble, rock, render, concrete, slate, tile, metal, paving, turf, timber, glass, dark, room, lantern.
Courses, joints, weather, weed below the tide line and the shine of a wet roof come with them. For another colour, use a tint.

## Light

- `s.window(at, facing, size, lit=100)` is a lit room close to and a point of light past half a kilometre. `s.lamp(...)` is the point alone; give it a `lantern` shape.
- `s.flood(at, towards, candela, spread)` lights the site itself, with its own shade. The light is held at the corners, so a long wall that a lamp stands close to needs cutting along its length into pieces of a few metres (its height is cut for you).
- Every corner also holds how much sky it can see. A buried corner takes the light where it leaves the ground.

## Levels

`with s.only(NEAR):` for what matters only close to (loopholes, gun platforms), `MOST` for close and middle, `ALL` (the default) for every distance, `FAR` for a plain stand-in. A phone has the middle and far levels and never the near one.
Every site needs something in the far level. Distances follow the size of the site and can be given to `Site(near=, middle=, far=)`.

A side may take 550 KB packed on the desktop level and 170 KB on the phone; the build and the test both stop past that. A corner costs about 11 bytes packed.

## What gives way

`s.clear(outline)` drops the town's ordinary buildings whose middle lies inside. `s.leave_bare(x, z, radius)` keeps plants and loose rocks off. `s.removes = ['landmark_1']` takes the older shape out of the weapon camera's roofs; the new roofs are in the
pack already. The older shapes are `landmark_0` St Aubin's Fort, `1` Elizabeth Castle, `2` Mont Orgueil, `3` La Corbière, `4` Fort Henry, `5` Fort Regent, `6` St Catherine's Breakwater, `7` Noirmont.
Only those eight can be named. The older towers, bunkers and sea wall are packed together in `coastal_defences_*` cells and their roofs stay in the weapon camera's grid.
Flying needs no change: the aircraft meets the ground, never a building.
