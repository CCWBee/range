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

Files with one owner while two work: `rebuild/picture/data/made.*`, `kit.*` and `buildAirfield` in `models.js` (the terminal, yard and windsock) belong to west; `rebuild/shared/town/landmarks.*`
(the 27 town buildings) to east. `kit.py`, `towers.py`, `build.py` and `rebuild/picture/landmarks.js` are shared: put what only you need in your own module, and make a change to them its own commit so that it can be taken across.

## The frame

Plan positions are the game's x (south) and z (west) less the site's centre; plan sizes are .85 of the real ones, so a published width goes through `plan()` and a mapped outline does not. Heights are true metres above the page's
sea (y = -82.6 in the game). Angles are degrees from x towards z.

`s.outline(id)` gives a mapped shape, `s.outline('Elizabeth Castle')` one that has only a name; `s.line(id)` an open way. `s.land(x, z)` is the lowest and highest ground there as desktop and phone draw it, negative
under water; `s.foot(outline)` is deep enough for walls to meet it on both. The drawn ground is coarse (squares of 2.4 to 9.8 m), so it gives the mass of a rock and the site gives its teeth: "Whose rock is it" below says which is which, place by place. A site's own rock (`s.rock`) is no wider
than its footing. St Aubin's, St Ouen's and St Brelade's bays are sand by the owner's wish: do not put a reef in them.
Do not bake the ground again while you build a landmark. It was put right once for all of them; if it is wrong at yours, write down where and leave it to whoever joins the work.

`overlay.py` lays a landmark's plan over the satellite picture and the measured heights, and turns the game's plan into real metres and back.

## Whose rock is it

Heights are metres above the page's sea, the same on desktop and phone to within .3 m where a place has finer tiles of its own (`FINE`). Elsewhere the phone draws squares of 39 m (78 m from over 1.5 km, as the desktop's are 39 m from over 2.5 km), and a neck or bank narrower than that is under water there. `s.land` does not know it; `ground.mesh(x, z, how)` reads the triangles themselves, for each of `ground.LEVELS`. Ask one of them before trusting a height: the ground is broken by up to about 2 m outside the walls. The shapes are in `tools/picture_sites.py`.

| Place | The ground has | The site brings |
|---|---|---|
| La Corbière | The rock on its mapped outline: a level top at 22 round the tower (radius 8), a saddle at 10, a second crag at 18 to 19 near (2262, 2534) that falls away to the sea, a tail at 7 to 10 to the west, the mapped islets, weed and pools, and the causeway as a pale strip 5 wide at about 2.4 that rises at both ends | In place, in `sites/corbiere.py`: the tower, its platform and buildings, jointed blocks and teeth on both crags, the stair, the causeway, its slip and the keepers' house. The sea light in `lights.js` stands in the lens and moves with it |
| St Catherine's Breakwater | The headland, a low neck on the desktop's near level only, and an even bed 7 below the sea from about z -12166 outwards | The neck with its car park, roads, sea wall and slip, from under the hill outwards, and the whole mound, down to at least -7. Broken rock at the foot of the neck's walls and none beside the arm |
| Archirondel | The neck with broken rocky edges, a rubble arm to 5.4 towards (939, -11782), weedy rock at 1 to 3 round the tower to the east and south, and the beach to the south | The tower, its battery wall and what they stand on above 3; no island |
| Mont Orgueil | A crag inside the mapped wall, 31 under the keep and falling south and east, 1.5 to 3 below the crag the site has now; bare rock to the east and south, grass behind; a broken shore at the foot | Walls down to `s.land`, and the bare rock that shows between them |
| Gorey Pier | Nothing: water 5 deep under it and on both sides, with no ledge at the head | All of it, down to -6 or lower |
| Elizabeth Castle | The islet to its mapped shore: 6 inside the walls, a crag at 18.4 under the upper ward, rock outside the walls and two beaches in the neck | Every floor (above 6.6), the teeth of the crag up to 26 or 27, and the whole of its south face, 2.6 over the ground |
| The Hermitage | A rocky foot at 7.6 in the middle and 3 to 5 round it | The rock the oratory stands on, 15 to 17, from below 3 |
| The castle's breakwater | The bank as far as the Hermitage. Nothing beyond it: 5 deep | The outer arm, down to -6 |
| St Aubin's Fort | The islet to its mapped shore: 6 inside and falling below the sea at the quay's edge, rock to the south and east, water up to the quay's north wall and all round the pier | Quay walls and pier down to -6, and every floor above 7 |
| Portelet | A crescent of sand, a spit out to the islet, clear water between the bay's mapped sides, a low skirt round the islet and two small reefs | The islet itself, turf and rock, in `sites/portelet.py` |
| La Rocco | The mapped ridge, 5.6 under the tower and 1 to 5 to the east of it | The battery wall, and only rock that touches it |
| Fort Regent | The hill level at 49.8 inside the outline (43 at the western tail), cut away steeply round it | Walls from 40 up, and floors above 50 |
| Fort Regent tunnel | A cutting with upright sides at each end, road at 5.0 at the harbour face and 20.9 at the other; the hill behind is whole (`tools/regent_tunnel.py`) | Walls stand on the cutting's edge; the hill's height there is read from the tile's pieces, not from `s.land` |

Rock of a site's own that the ground now has (Mont Orgueil, La Rocco, Archirondel, the Hermitage) can go or shrink.
The aircraft still meets the older, simpler ground: about 4 at La Corbière, 18 at Mont Orgueil and 4 at Elizabeth Castle, so it can pass through the top of those rocks.

To change the ground: edit `tools/picture_sites.py`; `python tools/picture_sites.py BAKE out.png NAME` draws the place before and after from above. Delete `reef.npy` from the bake folder. Put the tiles
as they were before the change in a folder and run `python tools/picture_land.py BAKE FOLDER --sites`, which paints only the tiles that a place touches and prints their names. Then `picture_kit.py`, `picture_town.py` and `picture_place.py`, in that order,
both packs, `node tools/phone_plants.mjs`, `test_bays.mjs`, `test_bays.py` and `test_landmarks.mjs`. The phone's plants also have to be cut again after a pack alone changes what it clears; `test_loading.mjs` says when.

## Shapes

`walls`, `lid`, `prism`, `curtain` (a wall along a line, with heights that may follow the ground), `merlons`, `box`, `revolve`, `rod`, `gable` (hipped with `hip`), `pane`, `window`, `rock`, and `mesh` for any faces wound anticlockwise from outside.
`towers.py` has the round towers with their boxes (`round_tower`, and `coast_tower` with loops cut in and boxes on brackets), the plain `martello`, a `flagpole`, and `drum` and `gun_box` that they are made of. `crag` in `sites/_west.py` is rock without the part under the ground. `outcrop` in `sites/_rock.py` is broken rock with ledges and upright joints, whose turf ends in the rock; use it for anything new.
A coarse copy that cuts across the blocks of the near one is given a `lift`: how far inside the near shape a corner may lie and still take its light.

A surface is a name in `SURFACES` or a pair `(kind, (r, g, b))` in linear colour. The kinds are fixed, as the shader knows them by number: ashlar, rubble, rock, render, concrete, slate, tile, metal, paving, turf, timber, glass, dark, room, lantern.
Courses, joints, weather, weed below the tide line and the shine of a wet roof come with them. For another colour, use a tint.

## Light

- `s.window(at, facing, size, lit=100)` is a lit room close to and a point of light past half a kilometre. `s.lamp(...)` is the point alone; give it a `lantern` shape.
- `s.flood(at, towards, candela, spread)` lights the site itself, with its own shade. The light is held at the corners, so a long wall that a lamp stands close to needs cutting along its length into pieces of a few metres (its height is cut for you).
- Every corner also holds how much sky it can see. A buried corner takes the light where it leaves the ground.

## Levels

`with s.only(NEAR):` for what matters only close to (loopholes, gun platforms), `MOST` for close and middle, `ALL` (the default) for every distance, `FAR` for a plain stand-in. A phone has the middle and far levels and never the near one.
Every site needs something in the far level. Distances follow the size of the site and can be given to `Site(near=, middle=, far=)`.

A side may take 900 KB packed on the desktop level and 260 KB on the phone (741 and 244 are used in the east, 515 and 258 in the west); the build and the test both stop past that. A corner costs about 11 bytes packed.

## What gives way

`s.clear(outline)` drops the town's ordinary buildings whose middle lies inside. `s.leave_bare(x, z, radius)` keeps plants and loose rocks off. `s.removes = ['landmark_1']` takes the older shape out of the weapon camera's roofs; the new roofs are in the
pack already. The older shapes are `landmark_0` St Aubin's Fort, `1` Elizabeth Castle, `2` Mont Orgueil, `3` La Corbière, `4` Fort Henry, `5` Fort Regent, `6` St Catherine's Breakwater, `7` Noirmont.
Only those eight can be named. The older towers, bunkers and sea wall are packed together in `coastal_defences_*` cells and their roofs stay in the weapon camera's grid.
Flying needs no change: the aircraft meets the ground, never a building.
