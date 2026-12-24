# The enemies: rules, loading, and what is not done

How they are made is in `enemies-method.md`. The figures of the MiG-15, the Tu-95 and the Mi-24 follow the general part.

**No photograph was looked at or measured** by anyone who worked on these: no browser was connected on any check. So the likeness rests on published
figures and on eye. Before they are called done, open a side, a front and a three-quarter view of each type, compare the ratios (chord of the fin, canopy, nose, engine
spacing against length) and put right what is off.

## Rules of origin

No vertex, outline or pixel from any existing model, drawing or game, the present `tools/fleet_models.py` included. Shapes come from
published figures and, where said, by eye. Markings are drawn by code: the national star and a made-up number, no unit's badge. Lettering is
the font that comes with Pillow. `tools/test_enemies.mjs` also fails if the new corners sit on those of the model being replaced.

## Loading

`assets/enemies/<name>.json` and `.bin` are the packed library's version 3, so `Library`, `buildMaterials` and `buildGeometries` in
`src/loader.js` read them, as the test does. Copy the `geometries`, `materials`, `pivots` and `manifest.assets` over the main library's. **`<name>` itself is not an asset
any more**: `levels` lists the parts of each level, all to be hung on one group, each at its pivot's point if it has one.

The page would have to add:

- **Textures.** They are looked for in `textures/` as `.jpg` or `.png`; these are `.webp` in `assets/enemies/`. `_colour`, `_scorched`, `_glow`, `_scorched_glow` and the
  pictures of turning blades are sRGB, the rest linear.
- **Memory.** Load one roughness set, `_orm` or `_orm_wet`, never both, and the three `_scorched` sheets only when something first burns. A phone takes the `_half` sheets where there
  are any; the glow, the blades and the scorched sheets have none, being 512 square (`_scorched` is 1024), and serve both. On the graphics card, uncompressed with their smaller copies,
  in MB: MiG-15 51.7 on a desktop, 14.0 on a phone, 8.4 more once burnt; Tu-95 53.1, 15.4, 8.4; Mi-24 54.5, 16.8, 8.4. `CHECK['memory']` holds the limits and the test reads the sheets' sizes.
- **Light.** The loader reads none of `emissive`, `emissiveMap`, `emissiveIntensity`. Without them the lamps and the jet pipe are dark. The strengths suit the
  preview and want a look under the page's own tone mapping and bloom.
- **Glass and blades.** The loader does not read `opacity` or `transparent` either: set them, with `depthWrite` off. Without them the canopy is solid and a turning rotor is a black plate. The
  blades' blur is in the alpha of its own picture (`mi24_rotor`, `mi24_tailrotor`, `tu95_propeller`), which must keep its alpha when it is packed. Its uv run 0 to 1 over the circle, off the atlas.
- **Distances.** `attachments.viewing` gives `hit`, how far off the hit camera wants to stand (MiG-15 16 m, Mi-24 28 m, Tu-95 80 m; one distance does not suit all three), and `far`, beyond which the
  far level may stand in: 290, 500 and 1,400 m, where the aircraft is about 40 pixels long on a 1080 line screen. Nearer than that the far level's solid canopy and plain hub can be told from the middle level's.
- **Shading.** Small parts carry theirs in vertex colour, which the loader already turns on when a part has it.
- **Rain.** `_orm_wet` in place of `_orm`: the same but for the roughness.
- **Burning.** `scorched` in the manifest holds the changes to each material. Clone the materials for the aircraft that was hit, or every one of its kind burns.
  Fade by swapping under the first fireball, or by mixing the two sheets.
- **Breaking.** A part in `parts` with `away` can leave: take it off the group, give it the aircraft's speed plus `away` times a few metres a second, and tumble it
  about its pivot. Its inner face and the one it leaves are there already. `attachments.fires` are points to burn from. The far level does not come apart, so an aircraft that is hit should be near or middle.
- **Blades.** Show the parts marked `still` or those marked `spin`, never both.

Do this work first when they are wired in, then photograph all three in the built page at dusk and in rain, at 300 m and from the hit camera.

## MiG-15bis

`tools/enemy_mig15.py`. Pages were read as text on 24 December 2026.

### Published

| Figure | Value | Source |
|---|---|---|
| Length | 10.11 m | ru.wikipedia.org, МиГ-15бис; sher45.narod.ru/mig-15bis.html. 10.10 and 10.04 are also in print |
| Span | 10.08 m | both |
| Wing area, taper, leading edge sweep | 20.6 m², 1.61, 37° | ru.wikipedia.org |
| Height on its wheels | 3.70 m | sher45.narod.ru; not used, as the wheels are up |
| One 37 mm gun and two of 23 mm, in a pack under the nose | | ru.wikipedia.org, en.wikipedia.org |
| Landing light in the wall that parts the intake | | en.wikipedia.org |
| Wing droops slightly, set mid-body; quarter-chord sweep 35° | | en.wikipedia.org |
| Fin leading edge sweep 56°, tailplane 40°, tailplane at about two thirds of the fin's height | | aviation21.ru, ser-sarajkin.narod2.ru |

Seen only in the text of search results, the pages not opened: droop 2°, fin area 4.0 m², tailplane area 3.0 m², round body. One gives the body 1.35 m across; it is 1.45 m here.

### Worked out

Root chord 2.52 m and tip 1.565 m, from area, span and taper. They give a mean chord of 2.08 m against 2.12 published and a quarter-chord sweep of 35.2° against
35. The model measures 10.114 m long and 10.087 m across at the near level, wing tip lights included.

The fin's chords give 4.0 m² when the fin is carried down to the middle of the body. Whether the published area counts the part inside the body is not said. Above y 0.7 m that leaves about
2.6 m², against 2.1 m² before; if the 4.0 is the part in the open, the fin is still too small. The tailplane has 3.0 m² and 40°.

### By eye

Everything else: the body's 1.45 m diameter and all its sections, where the wing sits fore and aft, thicknesses, how the fin's area is shared between root and tip, the
canopy and its frame, both fences on each wing, gun positions, the cockpit and pilot, the two air intakes on each side, aerials, every panel line and door, colours, wear, and where it breaks.
The number 618 is made up.

### What it weighs

| Level | Triangles | Draws |
|---|---|---|
| near | 38,348 | 11 |
| middle | 12,740 | 11 |
| far | 1,430 | 1 |

`mig15.bin` is 1.09 MB. The textures are 0.62 MB for all sets; 0.37 MB of that is the dry desktop set. The sheet is 2048 square at 179 texels to the metre.

### What still looks wrong, worst first

1. No comparison with a photograph, so proportions that are off by eye have not been caught.
2. Nothing has been seen under the game's own light or fog, only the preview's.
3. The preview at 300 m is about 30 pixels across: what reads there is the outline and the star, not the surface.
4. The scorched skin is paint only: nothing has buckled or burned through away from the breaks.
5. The pilot is simple at the distance of the cockpit close view.
6. A pale patch ahead of the fin's foot in some pictures is not in the paint or the normals: it is the edge of the fin's own shadow, and goes when the sun is moved to the other side.

## Tu-95MS

`tools/enemy_tu95.py`. The variant is the MS throughout: solid nose over a deep radome, refuelling probe, raised flight deck, one gun position in the
tail. Pages were read as text on 24 December 2026.

### Published

| Figure | Value | Source |
|---|---|---|
| Length without the probe | 47.7 m | ria.ru. 47.09 m is also in print |
| Span | 50.04 m | ru.wikipedia.org, Ту-95, table of figures. 50.1 is also in print |
| Wing sweep | 35° | ru.wikipedia.org, en.wikipedia.org, Tupolev Tu-95 |
| Wing area | 289.9 m² | ru.wikipedia.org; its table does not say cleanly which variant. 295 and 310 are also in print |
| Fin and tailplane sweep at the quarter chord | 40° | ru.wikipedia.org |
| Fences | three on each upper wing | ru.wikipedia.org |
| Propellers | two of four blades an engine, turning opposite ways, 5.6 m across, 736 rpm | ru.wikipedia.org |
| Inner nacelles run back into the wheel fairings | | both |
| Tail guns | two twin-barrelled 23 mm | both |
| Body | round section | ru.wikipedia.org |
| Finish | silver paint, wings blackened behind the exhausts | ru.wikipedia.org |

Seen only in the text of search results, the pages not opened: length 49.13 m, body diameter 2.9 m. Other pages give 46.2 m, 47.9 m, 49.5 m and 49.9 m, and
most do not say whether the probe is counted. Here 49.13 m runs from the tip of the probe to the gun muzzles, and 47.70 m from the nose to
the muzzles, so the probe stands 1.43 m ahead. The test holds both. The 0.79 m the body had been short went in ahead of the wing, which is by eye.

### Worked out

The wing's mean chord from the area and span. The root, kink and tip chords (9.0, 7.30, 2.63 m) are by eye within that, and give 288 m². The model
measures 49.132 m by 50.04 m at every level.

### By eye

Everything else: where the wing, engines and tail sit along the body, how far out the engines are (6.275 and 12.80 m), nacelle, nose, radome and flight deck
shapes, fin height, tailplane span (14.78 m), thicknesses, droop, blade shape and pitch, jet pipes, fences' places, windows, aerials, blisters, every panel and
door, colours, wear, and where it breaks. The number 204 is made up; three figures, so that it is no real aircraft's two.

### What a page needs to know

- **Propellers.** Each engine has a `prop_` part, both sets of blades at rest, and a `blur_` part, two thin discs, or one an engine in `blur` at the far level. Show one or the other. The spinner stays with the engine.
  `src/engagement.js` hangs eight `bear_prop` assets on the present model at other places; they go when this one comes in.
- **Carried parts.** `attachments.carried` names the part each propeller goes with when an engine or outer wing comes away. Hang it on that part.
- **Breaks.** Both outer wings (each with its outer engine), the tail, and both inner engines. One or two of these at a time looks more likely than all five.
- **Size check.** `tools/test_models.mjs` holds the present Tu-95 to 45.5 to 48.5 m long; this one is 49.13 m with its probe and guns.
- **Fires.** `attachments.fires` lists the two inner engines, the two wing breaks and the tail break. `attachments.exhausts` has the eight jet pipes.
- **Shared texels.** Both wings, tailplanes, nacelles and sides of the fin share one chart each, so a scar painted on one side shows on both.

### What it weighs

| Level | Triangles | Draws listed | Draws at once |
|---|---|---|---|
| near | 58,364 | 18 | 14 |
| middle | 12,870 | 18 | 14 |
| far | 1,490 | 2 | 2 |

`tu95.bin` is 1.55 MB and the textures 0.71 MB for all sets, 0.44 MB of that the dry desktop set. The sheet is 2048 square at
44 texels to the metre, and more on the flight deck, the gunner's place and the nacelles. A 1080 line screen shows the skin at 44 pixels to the metre from 26 m, and at 14 from the hit camera's 80 m,
so the 3072 sheet it had (67 to the metre, 111 MB against 53) only told closer than anyone gets.

### What still looks wrong, worst first

1. No comparison with a photograph, so proportions that are off by eye have not been caught. The nose and radome are the likeliest.
2. Nothing has been seen under the game's own light or fog.
3. The windows are painted: dark glass with no crew behind it.
4. Closer than about 25 m the skin is soft, the number's edges first.
5. The scorched skin is paint only.
6. The far level has no fences, and its flight deck windows run together.
7. The body is an empty tube where the tail has gone.

## Mi-24V

`tools/enemy_mi24.py`. Pages were read as text on 24 December 2026.

### Published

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

### Worked out

- **The tail rotor's place.** 21.35 m from tip to tip less the two radii (8.65 and 1.954 m) puts the shafts 10.75 m apart. The 19.79 m figure would put them 9.18 m apart
  with the rotors overlapping by 1.4 m, so it was not used.
- **The wing's chords.** The area is taken as the two panels outside the body, a mean chord of 1.46 m; as the area through the body it would be 1.01 m, too narrow for the
  pylons. The taper from 1.78 m to 1.14 m is by eye.
- **Span** is measured over the missile tubes. The model comes to 6.668 m with the wing tip lights at the near level, and 17.510 m long, rotors left out.

### By eye

Everything else: how far the nose is ahead of the shaft (6.0 m), every section of the body and of the housing over the engines, canopies and frames, the filters, the cooler's mouth, the
exhausts, tailplane, fin chords, the heights of both rotors, the rotor head, how far the blades droop at rest (0.88 m at the tip), pylon places, pods, gun, sight, aerials, jammer, flare boxes, the
half-buried nose wheels, all panel lines, doors and windows, the camouflage's colours and pattern, wear, and where it breaks. The number 47 is made up.

Left out: the exhaust shrouds that many wore; the fin's set of 6° to port, as fin and boom are the same on both sides here.

### Blades and breaks

- `rotor`, `blade_a`, `blade_b` and `tail_rotor` are the blades standing; `disc` and `tail_disc` are what a picture catches at speed. Show one lot or the other. Turn either about its
  pivot: the main rotor by a negative angle (clockwise from above) at 240 a minute, the tail rotor by a positive one at 1,112. Both speeds are by eye.
- `disc` is a faint full circle with five soft streaks and `tail_disc` one with three, each a picture with alpha. Turn them slowly or not at all: at true speed a streak only flickers.
- On a hit, swap to the standing blades first: those are the parts that come away. The head goes with its mast, two blades snap off it, and the stump stays on the body.
- `attachments.carried` names the tail as the part the tail rotor and its disc go with: hang them on it.
- The rear canopy comes away; the gunner's stays.
- Hubs, axes, directions and speeds are under `main_rotor` and `tail_rotor` in `attachments`.
- The aerial wire is cut at the tail break: each half goes with the post it hangs from.

### What it weighs

| Level | Triangles | Drawn at once in flight | Draws, and in flight |
|---|---|---|---|
| near | 40,910 | 35,420 | 19, 15 |
| middle | 13,608 | 12,048 | 19, 15 |
| far | 1,492 | 1,492 | 3, 3 |

`mi24.bin` is 1.36 MB. The textures are 0.67 MB for all sets; 0.42 MB of that is the dry desktop set. The sheet is 2048 square at 131 texels to the metre.

### What still looks wrong, worst first

1. No comparison with a photograph, so proportions that are off by eye have not been caught.
2. Nothing has been seen under the game's own light or fog, only the preview's.
3. The canopies' height and length are by eye, and they are what tells this version from the others.
4. The rotor head is still simple at the distance of its close view, and so are the crew.
5. The scorched skin is paint only: nothing has buckled or burned through away from the breaks.
6. The far level's mast is a plain dark post. The marks for the far level's exhausts are plain boxes, and it does not come apart.

## Not in this round: the practice ship and the range vehicles

These are 942 triangles (`practice_ship`), 552 (`target`), 588 (`bowser`) and 244 (`gpu_cart`), in flat colours. What each needs:

- **The practice ship.** The hit camera holds on it longest, since it does not fall. A lofted hull with sheer and flare in place of flat sides; plating, weld lines
  and rust streaks below the scuppers; a wet band and weed at the waterline; hatch covers, derricks, rails, a lit bridge with an inside. Broken: a holed side, the bridge fallen
  in, and a hull in two pieces with torn faces, so that it can settle by the stern. A list and sinking belong to the page.
- **The range vehicles.** One truck body and one armoured hull would serve, each with a wheel or track set, dust and faded paint, glass with an inside. Broken: a
  scorched shell with the doors, bonnet or turret as parts. `target_hulk` stands in for that now, at 252 triangles.
- The same tools serve: `body`, `box`, `tear`, the flat finishes and the scorched set. New are a waterline or ground stain, and streaks that run down, since
  `Canvas` has the air running aft.
