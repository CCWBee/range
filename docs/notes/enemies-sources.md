# The enemies: rules, loading, and what is not done

How they are made is in `enemies-method.md`. The figures of the MiG-15, the Tu-95 and the Mi-24 follow the general part.

**Photographs.** The first build used none. On 24 December 2026 each type was compared with photographs on their Wikimedia Commons pages and its shape corrected: each
section has the ratios and the page addresses. No photograph was saved to disk, put in the repository or traced; ratios, places and depths were read off the page. What they did not settle is
listed as by eye. A second reader then compared all three with other photographs and named the faults put right last, marked "second look" below.

`python tools/enemy_sheet.py <name> --before FOLDER` draws an earlier build beside the present one from five sides.

## Rules of origin

No vertex, outline or pixel from any existing model, drawing or game, the present `tools/fleet_models.py` included. Shapes come from
published figures, from ratios read off photographs and, where said, by eye. Markings are drawn by code: the national star and a made-up number, no unit's badge. Lettering is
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
| Fin leading edge sweep 56°, tailplane 40°, tailplane at about two thirds of the fin's height | | aviation21.ru, ser-sarajkin.narod2.ru; none of the three is what the photographs show, see below |

Seen only in the text of search results, the pages not opened: droop 2°, fin area 4.0 m², tailplane area 3.0 m², round body. One gives the body 1.35 m across; the photographs give 1.42 m, used here.

### Worked out

- **Fin sweep.** The published 56° does not fit the leading edge in any view. Edges of 60 to 61° and 35° give 56° at the quarter chord, so that is how it is now held. The tailplane's 40° fits the same way.
- **Fin area.** The fin above the rudder's foot comes to about 3.5 m², and to about 3.9 carried down to the top of the body, against the published 4.0.
- **Wing area** stays 20.6 m² with taper 1.61 on the straight part: root chord 2.43 and tip 1.51 m, and 0.77 m² in the two square corners at the root.
- **"Two thirds of the fin's height"** for the tailplane is not what the photographs show. They give a little over half.

The model measures 10.106 m long and 10.080 m across at the near level.

### Against photographs

The side view (A) gives its lens, 39 mm on a 22.2 mm sensor, so the camera stood about 20 m off, square to the aircraft about 4 m behind the nose. Points on the centre
line were worked back through that camera and scaled so that nose to fin tip is 10.11 m. The camera's yaw was set by the near wing, whose sweep and chords are published.
The nose sits 2.4 degrees up in the picture; an error of half a degree there moves the top of the fin by 0.09 m and nothing ahead of the wing by more than 0.03.

The wing and tailplane come from a view from below (B), scaled by nose to jet pipe. The aircraft in B is a two-seater, with the same wing and tail; nothing about its body
or canopy was used. The front view (C) was corrected for the nose standing about 6 m nearer than the wing tips.

Check: the corrected model drawn from the camera of A put the nose, windscreen foot, fin tip, fin foot, wing root and tail tips within 1.5 per cent of the length of where the photograph has
them. The changes of the second look came after that check. Figures are metres, or shares of the 10.11 m length; "before" is the first build.

| Part | Photograph | Before | After | From |
|---|---|---|---|---|
| Fin chord 0.8 m above the body's centre line | 2.7 | 1.86 | 2.72 | A |
| Fin chord 1.4 m above it | 2.1 | 1.65 | 2.09 | A |
| Fin chord 2.0 m above it | 1.4 | 1.45 | 1.46 | A |
| Fin leading edge meets the spine, from the nose, share of length | 0.60 | 0.614 | 0.601 | A |
| Fin leading edge sweep | 60 to 61° | 56° | 60.2° | A |
| Fin trailing edge sweep | 34 to 36° | 48.7° | 35° | A |
| Top of the fin above the centre line | 2.33 to 2.41 | 2.30 | 2.36 | A |
| Foot of the rudder, from the nose, share of length | 0.87 | runs down into the body at 0.79 | 0.87 | A, D |
| Tailplane height above the centre line | 1.53 to 1.56 | 1.72 | 1.55 | A |
| Tailplane height, share of the fin above the rudder's foot | 0.57 | 0.69 | 0.58 | A |
| Tailplane leading edge, trailing edge sweep | 43°, 24° | 40°, 28° | 43.8°, 25.6° | B |
| Tailplane half span | 1.52 to 1.72 | 1.54 | 1.58 | B |
| Foot of the windscreen, from the nose | 1.26 | 1.81 | 1.26 | A |
| Highest point of the canopy, from the nose | 2.1 | 2.90 | 2.11 | A |
| Back of the canopy, from the nose | 3.3 | 4.06 | 3.30 | A |
| Canopy length, share of length | 0.206 | 0.223 | 0.202 | A |
| Canopy height above the spine | 0.32 | 0.45 | 0.32 | A |
| Canopy width | 0.71 | 0.69 | 0.71 | C |
| Body depth 0.25 m behind the lip | 0.99 | 1.10 | 1.01 | A |
| Body depth 0.55, 1.05 m | 1.12, 1.24 | 1.19, 1.30 | 1.13, 1.25 | A, B |
| Body depth, greatest | 1.42 | 1.45, and 0.12 of raised spine | 1.42, spine 0.025 | A |
| Body width 6.5, 7.2 m from the nose | 1.19, 0.99 | 1.23, 1.02 | 1.20, 0.99 | B |
| Intake opening across | 0.68 to 0.70 | 0.83 | 0.69 | C, E |
| Wing leading edge at the body, from the nose | 2.4 | 2.84 | 2.42 | B |
| Trailing edge near the tip, from the nose | 6.95 | 7.43 | 6.94 | B |
| Trailing edge runs square to the body inboard of | 1.11 to 1.22 | it did not | 1.16 | B |
| Fences, out from the centre line | 1.6, 2.6 | 1.95, 3.30 | 1.60, 2.65 | C, A |
| Break between flap and aileron | 3.0 to 3.1 | 2.86 | 3.03 | B |
| Pitot boom, out from the centre line | 4.0 | 4.42 | 4.02 | B |

So the fin was a narrow swept blade and is now the broad one, half as wide again at its foot; the canopy stood 0.55 to 0.8 m too far back and too high; the wing was 0.42 m too far
back; and the intake was a thin-lipped hole a fifth too wide.

Also corrected, by eye from the same photographs:

- The fin's rounded top, with no dark cap; the pointed fairing behind the tailplane.
- Wing tips square at the front corner and cut back in a curve behind.
- The thick rounded lip, the wall inside it spreading at top and bottom, and the gun camera on the upper lip, a little to starboard.
- The heavy frame at the front of the canopy, the mast to starboard leaning back and out, the two smaller guns' places, the air brake further aft.
- The black panel ahead of the windscreen is gone: none of the aircraft looked at has one.
- The break in the wing moved in from 2.62 to 2.12 m, so that it does not run through a fence.

Second look:

- The top of the rear body carries on aft as a fairing that the rudder stands on, as wide as the rudder above, rounded below like a keel, from the rim of the pipe to a blunt point 0.75 m behind it (from D). It is on the tail part.
- The fin's crest is flat over the middle of the tip, with a rounded rear corner.
- Each wing tip light sits in a notch in the tip, near level only.

### By eye

Thicknesses, the wing's height on the body, the inside of the duct, the cockpit and pilot, the two air intakes on each side, aerials, every panel line and door, colours, wear, and where it breaks. Wing
station figures from B rest on a small, soft picture: about 0.05 m either way. The landing light is in the intake wall, where E has it; others have it under the port wing. The number 618 is made up.

### What it weighs

| Level | Triangles | Draws |
|---|---|---|
| near | 39,908 | 11 |
| middle | 12,946 | 11 |
| far | 1,434 | 1 |

`mig15.bin` is 1.13 MB. The textures are 0.63 MB for all sets; 0.38 MB of that is the dry desktop set. The sheet is 2048 square at 185 texels to the metre.

### What still looks wrong, worst first

1. Nothing has been seen under the game's own light or fog, only the preview's.
2. The fairing under the rudder joins the body along a crease where the aircraft has a smooth fillet, and it has few facets: the near level is within a hundred triangles of its budget.
3. The flat front pane is a trapezium; the aircraft's has rounded corners.
4. The preview at 300 m is about 30 pixels across: what reads there is the outline and the star, not the surface.
5. The scorched skin is paint only: nothing has buckled or burned through away from the breaks.
6. The pilot is simple at the distance of the cockpit close view.
7. A pale patch ahead of the fin's foot in some pictures is not in the paint or the normals: it is the edge of the fin's own shadow, and goes when the sun is moved to the other side.

### Photographs

- A, side: https://commons.wikimedia.org/wiki/File:Mikoyan-Gurevich_MiG-15bis_Russia_Air_Force_81072_(7281706088).jpg
- B, from below: https://commons.wikimedia.org/wiki/File:PZL_SBLim-2_(cn_1A06006,_SP-YNZ)_2013-06-14_Andre_Gerwing_Collection_ID_011720.jpg (two-seater, wing and tail only)
- C, front: https://commons.wikimedia.org/wiki/File:Berlin_Gatow_Luftwaffenmuseum_MiG_15bis_03.jpg
- D, rear quarter: https://commons.wikimedia.org/wiki/File:PZL-Mielec_Lim-2_(612)_(26196404133).jpg
- E, front, close: https://commons.wikimedia.org/wiki/File:Mig-15_Front_(2569817434).jpg
- Front quarter: https://commons.wikimedia.org/wiki/File:PZL-Mielec_Lim-2_%27512%27_(13497851373).jpg
- Front quarter from above: https://commons.wikimedia.org/wiki/File:MiG-15_(WSK_PZL_Mielec_LIM-2)_pic2.JPG
- Side, for a second look at the fin and canopy: https://commons.wikimedia.org/wiki/File:Mikoyan-Gurevich_MiG-15bis,_North_Korea_-_Air_Force_AN1413426.jpg
- From below, for a second look at the wing's place: https://commons.wikimedia.org/wiki/File:Mig_15_(27698948290).jpg (two-seater)

The Lim-2 is the bis built under licence in Poland.

## Tu-95MS

`tools/enemy_tu95.py`. The variant is the MS throughout: solid nose over a blunt radome, refuelling probe, low glazed flight deck, a pod on the fin, one gun position in the
tail. Pages were read as text on 24 December 2026.

### Published

| Figure | Value | Source |
|---|---|---|
| Length without the probe | 47.09 m | in print, with 47.7 m (ria.ru) set aside; see below |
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
most do not say whether the probe is counted.

### Worked out

- **Length.** The photographs put the pod on the fin 47.0 m behind the nose, with the span as the only scale, and the tip of the probe 2.05 m ahead of the nose. So the two lengths in
  print, 47.09 and 49.13 m, are the aircraft without and with its probe, both to the fin's pod. The model now holds both, in place of 47.70 m from the nose to the guns.
- **Span** 50.04 m is unchanged. The wing's area comes to 287 m² against 289.9 published (288 before).
- **Sweep.** The leading edge is now 36.5° (37.3° before); the photographs give 36 to 37.5°. That puts the quarter chord at about 34° against the 35° in print.
- Fin and tailplane keep 40° at the quarter chord, which the pictures bear out.

The root, kink and tip chords are 9.0, 7.35 and 2.50 m, and the engines stand 6.275 and 12.30 m out. The model measures 49.130 m by 50.04 m at every level.

### Against photographs

About twenty points were read off each of nine views, in seven photographs, by eye against a ruler laid over the page (nose, spinner tips, wing, tailplane and fin corners, wheel fairings, guns). One set of places,
the same on both sides, was then solved so that it fits all the pictures at once with a camera for each. That takes out the perspective which spoils a ratio read from one picture. Scale
comes from the published span of 50.04 m. The points fit to between 0.1 and 0.4 m; a place along the body is good to about 0.2 m near the nose and 0.8 m at the tail.

What was wrong in the first build:

1. **The wing and all four engines stood about 5 m too far aft.** This was the worst fault, a tenth of the length.
2. The nose had a long belly bulge under a pointed snout. The real one is blunt: a pale radome as wide as the body, two metres long, level with the belly behind it.
3. The flight deck stood out as a tall hump that ran back 8 m. It is a low glazed step, and the spine behind is as high as its roof.
4. The nacelles were a quarter too fat, and the wheel fairings tapered to needles. They end in blunt bullets.
5. The pod on top of the fin was missing. It is the rearmost thing on the aircraft; the guns stop more than a metre short of it.
6. The tailplane sat too low and flat, and the drum of the tail radar was a small blister.

Places in metres behind the tip of the radome; "photographs" is the solved place.

| Point | Photographs | Before | After |
|---|---|---|---|
| Foot of the windscreen | 3.3 | 2.4 | 3.35 |
| Crest of the flight deck roof | 4.2 | 3.8 | 4.3 |
| Inner spinner tip | 8.6 | 13.3 | 8.6 |
| Outer spinner tip | 12.3 | 18.4 | 12.3 |
| Wing leading edge at the body | 10.9 | 15.3 | 10.75 |
| Wing trailing edge at the body | 19.4 | 24.7 | 19.9 |
| Wing tip, leading edge | 28.2 | 33.6 | 28.5 |
| Wing tip, trailing edge | 30.6 | 36.2 | 31.05 |
| End of the wheel fairing | 25.9 | 30.9 | 25.9 |
| Start of the fin's fillet | 33.0 | 31.7 | 33.1 |
| Bend from fillet to leading edge | 38.4 | 37.3 | 38.25 |
| Fin top, leading edge | 43.7 | 42.6 | 43.7 |
| Tailplane leading edge at the root | 38.2 | 38.4 | 38.3 |
| Tailplane tip, trailing edge | 46.7 | 46.8 | 46.7 |
| Gun muzzles | 45.8 | 47.7 | 45.8 |
| End of the pod on the fin | 47.0 | none | 47.09 |

| Ratio | Photographs | Before | After |
|---|---|---|---|
| Outer engine out from the middle, of the half span | 0.49 | 0.51 | 0.49 |
| Nacelle width to propeller diameter | 0.26 to 0.28 | 0.33 to 0.36 | 0.28 |
| Nacelle depth to propeller diameter | 0.30 | 0.37 | 0.31 |
| Wheel fairing's widest to propeller diameter | 0.31 to 0.33 | 0.36 | 0.325 |
| Radome length to body depth | 0.7 | 2.2 | 0.73 |
| Radome's drop below the belly to body depth | 0 | 0.16 | 0 |
| Flight deck roof above the spine to body depth | 0.03 | 0.20 | 0.04 |
| Fin chord just above the fillet to body depth | 2.3 | 2.4 | 2.3 |
| Inner spinner below the wing's root leading edge to body depth | 0.36 | 0.16 | 0.29 |
| Tailplane root above the body's middle to body depth | 0.57 | 0.34 | 0.57 |
| Tailplane tip above its root to half its span | 0.05 | 0 | 0.05 |
| Turret depth to body depth | 0.47 | 0.28 | 0.43 |

Also added from them: the narrow raised box on the spine ahead of the wing, a conduit along each side of the front body, the scoop under each nacelle, two square windows a side behind the flight deck, the dull
black panel ahead of the glass, the black probe, the pale radome and fin cap, the squarer turret, small pods either side of the tail and under it.

Second look, from the front and the side of the nose:

- The nose had come out as two pale lobes with a groove between. The upper nose now falls in one line from the glass to the radome, 0.3 m behind the tip, and the two share one outline with a step of 0.02 m.
- The radome's upper edge is a nearly level line, a little above the middle of the body at its rear edge. The radome covers about 0.7 of the depth of the nose there (photographs 0.7 to 0.75; about half before).
- The upper nose is painted grey, with a pale panel in the middle 0.43 of the body's width and a small pale blister on each side. The black ahead of the glass is shorter.
- The probe is 0.2 m lower, so that it runs into the nose ahead of the glass.

### By eye

Thicknesses, tailplane span (14.78 m), blade shape and pitch, jet pipes, fences' places, windows, aerials, every panel, frame, hatch and bay door, colours, wear, and where it breaks. The tail turret, the
gunner's glass and the panes of the flight deck follow two close pictures by eye. Places along the body are good to about 0.2 m near the nose and 0.8 m at the tail, heights to about 0.2 m. The number 204 is made
up; three figures, so that it is no real aircraft's two, and larger than the ones they wear there.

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
| near | 59,026 | 18 | 14 |
| middle | 12,430 | 18 | 14 |
| far | 1,426 | 2 | 2 |

`tu95.bin` is 1.55 MB and the textures 0.72 MB for all sets, 0.44 MB of that the dry desktop set. The sheet is 2048 square at
46 texels to the metre, and more on the flight deck, the gunner's place and the nacelles. A 1080 line screen shows the skin at 44 pixels to the metre from 26 m, and at 14 from the hit camera's 80 m,
so the 3072 sheet it had (67 to the metre, 111 MB against 53) only told closer than anyone gets.

### What still looks wrong, worst first

1. Nothing has been seen under the game's own light or fog.
2. No missile pylons, which some wear under the wing.
3. The windows are painted: dark glass with no crew behind it.
4. Closer than about 25 m the skin is soft, the number's edges first.
5. The scorched skin is paint only.
6. The far level has no fences, and its flight deck windows run together.
7. The body is an empty tube where the tail has gone.

### Photographs

Measured:

- https://commons.wikimedia.org/wiki/File:Tu-95MS_and_F-15C_(cropped).jpg (side)
- https://commons.wikimedia.org/wiki/File:Tupolev_Tu-95MS,_Russia_-_Air_Force_AN2214716.jpg (side, on the ground)
- https://commons.wikimedia.org/wiki/File:Tupolev_Tu-95MS,_Russia_-_Air_Force_AN1822203.jpg (side, landing)
- https://commons.wikimedia.org/wiki/File:2025-01-30_Russia_Tu-95MS_RF-94186_Red_41.jpg (side, a little above)
- https://commons.wikimedia.org/wiki/File:Tupolev_Tu-95_south_of_Japan_2008-02-09.jpg (side)
- https://commons.wikimedia.org/wiki/File:Tu-95_at_an_Air_show_in_Voronezh_2014.jpg (plan from below, two aircraft)
- https://commons.wikimedia.org/wiki/File:2020_Moscow_Victory_Day_Parade_048.jpg (three-quarter from below, two aircraft)

Looked at for shape only:

- https://commons.wikimedia.org/wiki/File:Tu-95_with_2_2_Pylons.jpg (front)
- https://commons.wikimedia.org/wiki/File:Tu-95_Nose_and_Pylons.jpg (front)
- https://commons.wikimedia.org/wiki/File:MOD_Tupolev_Tu-95.jpg (front three-quarter from above)
- https://commons.wikimedia.org/wiki/File:Taganrog_Beriev_Aircraft_Company_Tu-95MS_IMG_7932_1725.jpg (nose)
- https://commons.wikimedia.org/wiki/File:Kuznetsov_NK-12M_turboprop_on_Tu-95.jpg (engine)
- https://commons.wikimedia.org/wiki/File:Tupolev_Tu_95_guns.jpg (tail)
- https://commons.wikimedia.org/wiki/File:Tu-95_%22Bear%22..._-_panoramio.jpg (from behind)
- https://commons.wikimedia.org/wiki/File:Tupolev_Tu-95_at_Victory_Day_Parade_2008.jpg (from behind and below)

Second look:

- https://commons.wikimedia.org/wiki/File:Tupolev_Tu-95MS_front_maks2009.jpg (front)
- https://commons.wikimedia.org/wiki/File:Tupolev_Tu-95MS,_NATO_%22Bear%22_(8910918065)_(2).jpg (side of the nose)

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
- **Span** is measured over the missile tubes. The model comes to 6.668 m with the wing tip lights at the near level.
- **Length.** 17.51 m is the body's, without the gun and the air data boom, which reach ahead of the nose: 18.43 m from boom tip to fin tip. The far level has the gun but no boom, 18.16 m. The test holds all three.

### Against photographs

A metre grid was laid over three of the side views on the page, set to the published 17.51 m between nose and fin tip and turned until the belly was level. About a dozen places along the top, the belly and
the canopies were read off it, more than the table lists. The scale holds: at 17.51 m from nose to fin tip, gun and air data boom left out, photograph 1 puts the wheels 4.4 m apart fore and aft, which is
the wheelbase usually given (that figure is from memory, not from a page). So the published length is the body's, without the gun or the boom.

Side view, as shares of the body's length. Photograph figures are from photograph 1; photograph 2, in flight, is given where it differs. Ours come from the module's numbers.

| Ratio | Photograph | Before | After |
|---|---|---|---|
| Nose to rotor shaft | .336 | .343 | .331 |
| Rotor shaft to tail rotor shaft | .588, .618 | .614 | .614, published |
| Rotor plane above the belly | .199 | .190 | .200 |
| Body depth at the mast | .170, .175 | .147 | .173 |
| Boom's top above the belly, 6 m behind the shaft | .130 | .106 | .130 |
| Boom depth at the same place | .068 | .045 | .067 |
| Nose to the foot of the gunner's windscreen | .006 | .047 | .004 |
| Gunner's canopy, windscreen foot to end of glass | .069 | .069 | .076 |
| Pilot's canopy, the same | .075 | .068 | .079 |
| Step between the two crowns | .029 to .032 | .031 | .031 |
| Pilot's crown above the belly | .112, .127 | .140 | .113 |
| Nose to the front of the dust filters | .150 | .193 | .148 |
| Exhaust ahead of the rotor shaft | .045 | .011 | .042 |
| Exhaust above the belly | .126, .135 | .122 | .128 |
| Wing's leading edge at the root, behind the shaft | .020 | -.011 | .023 |
| Tailplane's leading edge at the root, behind the shaft | .492 | .398 | .488 |
| Fin chord where it meets the boom | .098 | .111 | .098 |
| Fin chord just under the tip | .058 | .074 | .062 |
| Fin's leading edge, degrees from level | 40 | 42 | 41.5 |
| Gun ahead of the nose | .041 | 0 | .037 |
| Air data boom ahead of the nose | .055 | 0 | .053 |

Front and from below:

| Ratio | Photograph | Before | After |
|---|---|---|---|
| Body width to span over the tip plates | .24 to .26 | .27 | .25 |
| Pilot's canopy width to body width | .66, about .59 allowing for its being nearer | .66 | .59 |
| Filter dome to body width | .33, about .31 allowing the same | .27 | .30 |
| Filter centres apart, to body width | .37, about .35 allowing the same | .51 | .38 |
| Pylons from the centre line | 1.65 and 2.21 m | 1.62 and 2.42 m | 1.63 and 2.22 m |
| Droop of the wing | 14 degrees, seen from a little below | 12 | 12, published |

What changed:

- The nose no longer runs out ahead of the canopies: the gunner's windscreen stands almost on the tip, and both canopies moved forward and down, below the engines, over sills that slope.
- The body is deeper from the wing back: a taller housing over the engines and gearbox, and a boom half as deep again.
- The engines stand closer together, further forward, with blunt dark domes. The cooler's mouth is a round hole in a broad hump.
- The exhausts are larger, further forward, and end close to the housing instead of standing out from it.
- Wing further aft; tailplane at the foot of the fin; fin narrower, its tip falling away to a point aft; a two-legged tail skid.
- Gun and boom reach ahead of the nose. The guidance housing under the chin is deeper, and the aerial opposite it hangs as a ball.
- Four small square cabin windows instead of larger ones, a larger star, a can on the rotor head, a stub on each side behind the pilot, and the blister over the gearbox to starboard.
- Taken away, as no photograph showed them: the row of posts on the fin's leading edge, the rods on the cooler, the mirror.

Second look, from photograph 6: the gun turret is a round drum, bowl-shaped below, with a dark slot up its front; the sight housing has a bevelled face; the far level has an upright mast with a small flat hub.

### By eye

The body's sections and its width along its length (1.60 m at most, no published width was looked for), everything between the places above, frames, the cooler's mouth, the rotor head, how far the blades droop at
rest, pods, sight, aerials, jammer, flare boxes, the half-buried nose wheels, all panel lines and doors, the camouflage's colours and pattern, wear, and where it breaks. The number 47 is made up.

Left out: the exhaust shrouds that many wore; the fin's set of 6° to port, as fin and boom are the same on both sides here. The aircraft photographed are Czech, two of them with later aerials and
blade markings; what only they carry was left out where it could be told.

### Blades and breaks

- `rotor`, `blade_a`, `blade_b` and `tail_rotor` are the blades standing; `disc` and `tail_disc` are what a picture catches at speed. Show one lot or the other. Turn either about its
  pivot: the main rotor by a negative angle (clockwise from above) at 240 a minute, the tail rotor by a positive one at 1,112. Both speeds are by eye.
- `disc` is a faint full circle with five soft streaks and `tail_disc` one with three, each a picture with alpha. Turn them slowly or not at all: at true speed a streak only flickers.
- On a hit, swap to the standing blades first: those are the parts that come away. The head goes with its mast, two blades snap off it, and the stump stays on the body.
- `attachments.carried` names the tail as the part the tail rotor and its disc go with: hang them on it.
- The rear canopy comes away; the gunner's stays.
- The main hub is at z -0.20 and y 2.50, the tail rotor at z 10.55 and y 2.50. Hubs, axes, directions and speeds are under `main_rotor` and `tail_rotor` in `attachments`.
- The aerial wire is cut at the tail break: each half goes with the post it hangs from.

### What it weighs

| Level | Triangles | Drawn at once in flight | Draws, and in flight |
|---|---|---|---|
| near | 40,662 | 35,214 | 19, 15 |
| middle | 13,714 | 12,162 | 19, 15 |
| far | 1,394 | 1,394 | 3, 3 |

`mi24.bin` is 1.36 MB. The textures are 0.66 MB for all sets; 0.41 MB of that is the dry desktop set. The sheet is 2048 square at 126 texels to the metre.

### What still looks wrong, worst first

1. Nothing has been seen under the game's own light or fog, only the preview's.
2. The windscreens are straight-sided frames; the real panes have round corners.
3. The gunner's canopy is about a tenth longer than in photograph 1.
4. The sight housing is still angular, without the round dome behind it, and the lamps beside the turret are missing.
5. The rotor head is still simple at the distance of its close view, and so are the crew.
6. The scorched skin is paint only: nothing has buckled or burned through away from the breaks.
7. The marks for the far level's exhausts are plain boxes, and it does not come apart.
8. The aerial wire along the boom, the flare boxes' place and the cabin doors' lines were not checked against photographs.

### Photographs

1. Side, on the ground: https://commons.wikimedia.org/wiki/File:Mil_Mi-24V_Hind_7353_(9309108925).jpg
2. Side, in flight: https://commons.wikimedia.org/wiki/File:Mi-35,_Czech_Republic_Airforce_(19831081842).jpg
3. Side, front half: https://commons.wikimedia.org/wiki/File:Mil_Mi_24_Hind_-_RIAT_2006_(2423396761).jpg
4. Side, nose: https://commons.wikimedia.org/wiki/File:2014SchleswigJagel-8334.jpg
5. Side, from ahead: https://commons.wikimedia.org/wiki/File:Tygr_7353.jpg
6. Front: https://commons.wikimedia.org/wiki/File:Mil_Mi_24V_Hind_-_RIAT_2015_(22565355560).jpg
7. Front: https://commons.wikimedia.org/wiki/File:Czech_Air_Force_Mil_Mi-24_-_Royal_International_Air_Tattoo_2015_(19762940558).jpg
8. Three-quarter: https://commons.wikimedia.org/wiki/File:Mil_Mi_24_Hind_-_RIAT_2015_(23478438321).jpg
9. From below: https://commons.wikimedia.org/wiki/File:Mil_Mi_24_Hind_-_RIAT_2015_(21790875344).jpg
10. From below: https://commons.wikimedia.org/wiki/File:Mil_Mi-24V_(c-n_203368,_3368)_2016-06-03_Andre_Gerwing_Collection_ID_012183.jpg

## Not in this round: the practice ship and the range vehicles

These are 942 triangles (`practice_ship`), 552 (`target`), 588 (`bowser`) and 244 (`gpu_cart`), in flat colours. What each needs:

- **The practice ship.** The hit camera holds on it longest, since it does not fall. A lofted hull with sheer and flare in place of flat sides; plating, weld lines
  and rust streaks below the scuppers; a wet band and weed at the waterline; hatch covers, derricks, rails, a lit bridge with an inside. Broken: a holed side, the bridge fallen
  in, and a hull in two pieces with torn faces, so that it can settle by the stern. A list and sinking belong to the page.
- **The range vehicles.** One truck body and one armoured hull would serve, each with a wheel or track set, dust and faded paint, glass with an inside. Broken: a
  scorched shell with the doors, bonnet or turret as parts. `target_hulk` stands in for that now, at 252 triangles.
- The same tools serve: `body`, `box`, `tear`, the flat finishes and the scorched set. New are a waterline or ground stain, and streaks that run down, since
  `Canvas` has the air running aft.
