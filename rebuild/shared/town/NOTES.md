# Drawing the shared town

For whoever puts this into a renderer. `python tools/shared_town_build.py` rebuilds everything, `--twice` compares two
builds byte for byte, `node tools/test_shared_town.mjs` checks the packed files, and
`python tools/shared_town_preview.py` draws `out/town/`. `reference.mjs` holds each rule below as a small plain function;
port those and test the port against them.
The build and the checks also read four of the game's tracked files, `assets/settlement.json`, `airport_geometry.json`,
`bunkers.json` and `landmarks.json`, and the build uses `tools/coast_models.py`, to know what the game already draws.
Rebuild after any of them changes.

## Layout

Frame: x south, z west, y up, metres, plan at 0.85, true heights, airfield at y = 0, sea at -82.6. Angles are radians from
+x towards +z. Everything is little-endian and gzipped. `town.json` is the manifest: each table lists its fields with
type, byte offset, scale and unit (value = stored number x scale), so read offsets from there and never write them down.

| File | Holds | Rows | Bytes gzipped | On the GPU |
|---|---|---|---|---|
| `lamps` | position, ground height, height above it, lumens, linear colour, facing, beam, kind, flags (1 mapped) | 4,276 | 68 KB | 102 KB |
| `light4` | lux on level ground, 4 m, half floats in 446 pages | | 0.88 MB | 3.67 MB |
| `light8` | the same at 8 m, 193 pages, for the phone | | 240 KB | 1.84 MB |
| `lightcolour` | colour of the pooled light, 32 m, place along a four-colour ramp | | 25 KB | 0.20 MB |
| `buildings` | use, storeys, height, roof, wall, district, lit share, seed, glow | 10,777 | 308 KB | 474 KB |
| `storeys` | light of each storey, u16 | 21,691 | 30 KB | 43 KB |
| `paths` | x, y, z, heading every half second on 72 closed rounds, 512 wide, 32-bit float | 173,226 | 2.36 MB | 2.78 MB |
| `traffic` | round, phase, kind, lamp colour | 3,000 | 23 KB | 36 KB |
| `sealights.json` | 50 lights with cycles and sectors | | small | |
| `streaks` | harbour lamps and, for sixteen ways from each, the stretch of open water | 234 (162 phone) | 9 KB | 19 KB |
| `berths` | place, heading, length, beam, mast, kind | 1,735 boats and a ferry | small | |
| `landmarks` | 27 buildings, 16-byte vertices, u16 indices | | small | 326 KB |

`extract.json.gz` holds the mapped outlines under the ids `buildings` uses, with roads and water. It is an input, not
something to send, and `buildings` has only a centre and a wall length. So house outlines have to come from the
renderer's own house bake, matched by id (10,160 of the 10,777 rows are in `assets/settlement.json`, the other 617 only
in the extract), or from an outline table that is not packed here: each outline as 0.1 m steps from its row's centre,
simplified to 0.25 m, comes to about 171 KB gzipped.

Everything here but the extract is about 4.5 MB gzipped, 2.2 MB without `paths`, and about 4.7 MB with house outlines
added. `paths` is the heaviest thing to send. Nothing in the first frame needs it, so fetch it after.

## Ground

`ground` in the lamp and building tables and `y` in `paths` are the physics height (`terrainHeight`), not the surface a
page draws, which is a mesh of 39 m squares and 78 m on the phone. Against the present game's meshes:

| Under the drawn ground by | Desktop, over 0.5 m | Desktop, over 2 m | Phone, over 0.5 m | Phone, over 2 m |
|---|---|---|---|---|
| Lamp bases, of the 4,892 first made (worst 2.4 m and 5.6 m) | 40 | 3 | 410 | 48 |
| Cars at one moment, of 3,000 desktop, 1,500 phone (worst 2.6 m and 5.1 m) | 50 | 3 | 168 | 26 |

Lift lamps and cars to the renderer's own drawn ground (the higher of the two heights), or draw the roads on a mesh fine
enough to follow them. A coarse phone terrain left alone buries car lights and some lamp posts; the lamp heads themselves
stay above it.

## Lamps and the light map

- Lamp: a point sprite, `lumens / (2 pi)` candela for a bare street lamp. Hold a sprite at three pixels or so and scale
  its colour by candela / distance squared. Aim matters only where `beam` is below a full circle.
- Ground: `lux(x, z) x colour(x, z) x albedo / pi` is added radiance in the lamp's units. `colour` has its brightest
  channel at 1, so it tints and does not dim. Page lookup is `column` and `lightAt` in `reference.mjs`: 64-texel pages with
  a border, 62 inside, and 65535 for a dark page.
- The map is light on open level ground. On a roof or a wall it means nothing: leave it off roofs, and light walls from
  the map just outside the wall if at all.
- The lamps' own units are photometric. A picture needs one factor from candela to the slice's exposure, shared by lamps,
  map, windows and sea lights. The preview needed its own factor for each; that was for judging, not a finding.

## Windows

`along` runs round the outside wall only: skip the edges another building stands against, and stretch so that the total is
`wall`. `up` is from `ground`. The shader is `wallLight`, and a working GLSL copy is `WALL_F` in `tools/shared_town_scene.py`.

1. Up to 900 m: panes. `hash(seed, storey, column >> 1)` lights a room; the low byte is compared with `lit` (`lit0` at
   street level), the next seven bits set the strength, bits 15 to 22 the colour. Two windows are one room.
2. 900 to 1,100 m: cross-fade to storeys, a band of light at window height from the `storeys` row. The band is brighter and
   dimmer along the wall, about four columns to a wave, so that it reads as rooms and not as a stripe; whole waves go round
   the wall, so the storey's total is unchanged.
3. 1,700 to 2,200 m: cross-fade to one glow over the whole wall. As a point it is `glow x unit / pi` candela.

The distances are `merge` in the manifest for a desktop and `merge.phone` for the phone, where the first fade is 550 to
700 m. Sums are whole numbers, so panes add up to the storey and storeys to the glow exactly; tests hold the total within
0.2 per cent from 100 m to 6 km for both. In the preview from 300 m, rooms read one by one to about a kilometre and the
town beyond still reads as broken rows of light more than as windows.

Rooms never change through the evening. To switch some off, raise the threshold by time, and expect the sums to need the same.

## Traffic

`carAt(car, paths, step, seconds)`: two texel fetches, a mix, no state. The mix must wrap at `count` and take the short
way round for heading. Draw 3,000 points on a desktop, the first 1,500 on the phone; any leading run is a fair sample.
White ahead, red behind, from the sign of (eye - car) . forward. The nearest 100 get a body. Cars ignore one another, so two may meet in one
place at a junction. They slow for bends and never stop. Kind 2 is a bus, 1 a van.

## Sea lights and streaks

- `seaLight(light, x, z, seconds)` gives colour and candela or nothing. A cycle is seconds lit, dark, lit, dark; empty is steady.
  `offset` keeps neighbours out of step and is made up. A sector shines from `from` through `sweep`, already turned from chart
  bearings. Candela come from the listed range. Buoys (`afloat`) should bob.
- 27 lights have at least one assumed flash length (`rhythm: "assumed"`), and all 50 need a current light list.
- A mark with an all-round light and a set of sectors, as on St Aubin's north pier, is two rows with one `id`.
- Draw them in the lamps' point sprite batch, as the last 50 points, with their brightness written each frame from
  `seaLight`; that keeps them out of the draw count.
- La Corbière's lantern is about 14 m from the game's lighthouse model in plan. Use the model's lantern for the
  place and this row for the rhythm.
- A streak row holds `near` and `far` for sixteen ways from the lamp: the first stretch over which every direction of that
  sixteenth is open water, with nothing built between it and the lamp, both ends drawn in by a metre. `far` 0 means none.
- `streakAt` takes the sector the eye is in and puts the streak's middle at the mirror point, moved onto the stretch
  when that falls short of it (a high eye, where ripples spread the glint along the water) or beyond it. Draw a quad
  along the line to the eye from `from` to `to`, never past either: that is 0.55 to 1.9 of the mirror distance and
  14 m, cut to the water, and no longer than that when the middle has been moved.
  No streak where the water begins behind the eye or ends before 0.55 of the mirror distance. Fade it as the eye climbs.
  The centre line is held to water, the quad's width is not, so keep it to a few metres.

## Boats, districts and landmarks

- Boats: instanced hulls by `kind`, waterline at the sea, bow along `heading`. `length` and `beam` are already at 0.85; `mast` is
  true height. The drying harbours' boats float here, since the game's sea never leaves.
- A building with flag 16 is one the game already draws with its own models: draw no house there and no windows. The
  table marks them by the rules of `tools/model_settlement.py`: the airport buildings, everything `coast_models.not_houses()`
  lists (the wartime structures, the Noirmont battery, the buildings inside Elizabeth Castle) and whatever stands within
  30 to 135 m of the six landmarks the game has models of. The circles are the settlement's, so some ordinary buildings near
  Fort Regent are left out as they are in the game. The one landmark of this data inside a circle, The Cedars, keeps flag 8.
  These rows have no light. The preview draws nothing there.
- `districts.json` gives the mixes; the table already holds each building's own draw of storeys, roof and wall.
- A building with flag 8 is replaced by a landmark: draw its landmark for the shape, and its windows 6 cm proud of the
  mapped outline, as the preview does. Their heights and storeys match the landmark's walls. The three churches, whose walls
  leave the outline, have no windows in the table. In `landmarks.json`, `height` is the figure its `size` names, taken as the top of the building
  itself; a tower block's plant room stands up to 2.1 m above that, and `top` is the height of the whole. Landmark index runs list plain shape first; `indicesWithoutDetail` is the phone's run.

## Expected cost

Counted from the data, not timed in a game. Cars drive 100% of trunk road length, 90% of primary, 67% of secondary, 26% of tertiary and 5% of residential. Frame time on the target machine is unproven.

| | Desktop | Phone | Ceiling |
|---|---|---|---|
| Item 5 draws | 3 or 4: lamps with the sea lights, cars as points, near car bodies, streaks | 3 | 4 |
| Points | 4,276 lamps and 50 sea lights, 3,000 cars | 4,326, 1,500 | 3,000 traffic |
| Near cars | 100 at 60 triangles, 6,000 | 0 to 50 | 100 at 60 |
| Streak quads | up to 234 | up to 162 | about 500 |
| Light map memory | 4.99 MB and 0.20 MB of colour | 2.10 MB and 0.20 MB | about 6 MB |
| All houses, walls and roofs | 203,058 triangles with simple pitched roofs | one level fewer | 560,000 |
| Landmarks | 9,895 triangles | 4,255 | 20,000 |
| Boats | 1,735 at up to 46, 79,810 | hulls only past 500 m | 80,000 |
| Item 12 draws | 4 to 6: walls, roofs, landmarks, hulls, masts, ferry | 4 or 5 | 8 |

Give a boat 46 triangles at most and all of them fit the ceiling.

## Known limits

- Main roads are dark between the villages, except where the map says a stretch is lit. That is a rule and not a survey.
- Heights are storeys times a district's storey height, apart from 18 outlines with a published height and 512 with
  a mapped storey count.
  Tags above eight storeys were ignored, because the ones checked were wrong.
- The La Collette chimney's height is published but its place beside the hall is an estimate. The Cedars, La Collette
  flats, Hue Court, the tall hospital wing and which Horizon block is which were matched by address or place.
- Yard lamps and their brightness are plausible, not mapped.
- The coloured lamp strings along St Aubin's Bay are not in these tables; the picture build places its own along the promenade.
- A streak uses one stretch of water each way. Water beyond a pier or pontoon bank in the same direction is not used,
  so a low eye sees fewer streaks than a high one.
