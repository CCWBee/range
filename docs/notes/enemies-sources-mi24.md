# Mi-24V: sources

`tools/enemy_mi24.py`. Pages were read as text on 24 December 2026. **No photograph was looked at or measured**: the browser was not connected on any of three
checks, so nothing below is claimed from one. That is the first thing to put right.

## Published

| Figure | Value | Source |
|---|---|---|
| Body length | 17.51 m | acr.mo.gov.cz, the Czech army's page on the Mi-24 |
| Length over both rotors | 21.35 m, blade tip to blade tip | ru.wikipedia.org, Ми-24. The Czech page prints 19.79 m; see below |
| Main rotor | 17.3 m across, five blades, head 1.744 m across | ru.wikipedia.org |
| Blade chord | 0.58 m | aerospaceweb.org, seen in search results only |
| Tail rotor | 3.908 m across, three blades, on the port side, the blade ahead going up | acr.mo.gov.cz; en.wikipedia.org, Mil Mi-24 |
| Shaft | leans 4° 30' forward and 2° 30' to starboard | ru.wikipedia.org |
| Wing | span 6.66 m, area 6.75 m², set at 19°, drooped 12°, leading edge swept 8° 50' | ru.wikipedia.org. Span 6.536 m is also in print |
| Tail boom, and the slope of the fin's beam | 4.49 m, 42° 30' | ru.wikipedia.org |
| Cabin inside | 2.83 m long, 1.46 m wide, 1.2 m high | acr.mo.gov.cz |
| Four-barrel 12.7 mm gun in a turret under the nose; four pylons; two 9M114 missiles at each wing tip | | acr.mo.gov.cz |
| Two crew under separate round canopies, gunner ahead; nose wheel with two tyres; a dust filter on each engine | | acr.mo.gov.cz, ru.wikipedia.org |

Set aside: airwar.ru's page on the Mi-24V, which came through garbled, so its figures could not be matched to their labels.

## Worked out

- **The tail rotor's place.** 21.35 m from tip to tip less the two radii (8.65 and 1.954 m) puts the shafts 10.75 m apart. The 19.79 m figure would put them 9.18 m apart
  with the rotors overlapping by 1.4 m, so it was not used.
- **The wing's chords.** The area is taken as the two panels outside the body, a mean chord of 1.46 m; as the area through the body it would be 1.01 m, too narrow for the
  pylons. The taper from 1.78 m to 1.14 m is by eye.
- **Span** is measured over the missile tubes. The model comes to 6.668 m with the wing tip lights at the near level, and 17.510 m long, rotors left out.

## By eye

Everything else: how far the nose is ahead of the shaft (6.0 m), every section of the body and of the housing over the engines, canopies and frames, the filters, the cooler's mouth, the
exhausts, tailplane, fin chords, the heights of both rotors, the rotor head, how far the blades droop at rest (0.88 m at the tip), pylon places, pods, gun, sight, aerials, jammer, flare boxes, the
half-buried nose wheels, all panel lines, doors and windows, the camouflage's colours and pattern, wear, and where it breaks. The number 47 is made up.

Left out: the exhaust shrouds that many wore; the fin's set of 6° to port, as fin and boom are the same on both sides here.

## Blades and breaks

- `rotor`, `blade_a`, `blade_b` and `tail_rotor` are the blades standing; `disc` and `tail_disc` are what a picture catches at speed. Show one lot or the other. Turn either about its
  pivot: the main rotor by a negative angle (clockwise from above) at 240 a minute, the tail rotor by a positive one at 1,112. Both speeds are by eye.
- `disc` is five blurred arcs and not a full circle, so it should turn. `tail_disc` is a full circle.
- On a hit, swap to the standing blades first: those are the parts that come away. The head goes with its mast, two blades snap off it, and the stump stays on the body.
- `attachments.carried` names the tail as the part the tail rotor and its disc go with: hang them on it.
- The rear canopy comes away; the gunner's stays.
- Hubs, axes, directions and speeds are under `main_rotor` and `tail_rotor` in `attachments`.
- `mi24_blur`, `mi24_blur_edge` and `mi24_glass` carry an `opacity`. Until the page's loader reads it, the blur would draw as solid dark fans.

## What it weighs

| Level | Triangles | Drawn at once in flight | Draws, and in flight |
|---|---|---|---|
| near | 40,354 | 35,184 | 20, 16 |
| middle | 13,620 | 12,060 | 20, 16 |
| far | 1,476 | 1,476 | 3, 3 |

`mi24.bin` is 1.34 MB. The textures are 0.65 MB for all sets; 0.34 MB of that is the dry desktop set. The sheet is 2048 square at 131 texels to the metre.

## What still looks wrong, worst first

1. No comparison with a photograph, so proportions that are off by eye have not been caught.
2. Nothing has been seen under the game's own light or fog, only the preview's.
3. The blur is flat arcs with hard edges, and the tail rotor's is one even grey.
4. The rotor head is plain blocks and rods at the distance of its close view, and the crew are simple.
5. The scorched skin is paint only: nothing has buckled or burned through away from the breaks, and it is lightest at the nose and fin.
6. The marks for the far level's exhausts are plain boxes, and it does not come apart.
