# The Typhoon: sources, and how a page loads it

`tools/typhoon_model.py` builds a single-seat RAF Typhoon FGR4 from the numbers in it. This page says where each
number comes from, which shapes are by eye, what is still open, and how a page would use the result. The game does
not load it yet.

## Rules of origin, and how to check them

- The build reads no model, texture or drawing. `typhoon_model.py`, `typhoon_pack.py` and `typhoon_surface.py` open
  no file but their own output. (`typhoon_pack.py` imports the packing functions of `tools/pack_library.py`, not its data.)
- Three scripts open the present aircraft: `tools/typhoon_compare.py` for the outlines, `tools/typhoon_sheet.py` for
  the picture of the two side by side, and `tools/test_typhoon.mjs` to put the new parts over the old in the game's own
  classes. The build imports none of them, and none of them writes to `assets/typhoon`.
- What the comparison printed for this build, new outline against present:

  | View | Average gap as placed | Average gap at the best fit |
  | --- | --- | --- |
  | From above | 0.133 m | 0.129 m |
  | From the side | 0.325 m | 0.089 m, after moving 0.38 m and turning 3.4 degrees |

  So most of the gap from the side is placing, not shape. Two models of one aircraft should agree closely at the best
  fit. The better evidence is that the sections differ (`out/typhoon/origin.jpg`) and that no vertex lies within 2 mm
  of an old one; 1 of 23,368 lies within 5 mm.
- One number was shared for placing, not for shape. The solver sets the nose at z = -8.58, where the present aircraft's
  nose is, so that both sat on the same origin while measuring. The finished nose is at -8.36, set by the wheels and
  nozzles. The wheel positions are the game's own fixed points. The stores are not: see the table of fixed points.
- `python tools/typhoon_measure.py` repeats the measuring from the pixel positions read off the photographs.

## Published figures

| Figure | Value | Source |
| --- | --- | --- |
| Length | 15.96 m | Eurofighter technical guide, 2013 |
| Span over the pods | 10.95 m | the same |
| Height | 5.28 m | the same |
| Wing area | 51.2 m2 (older guides give 50.0) | the same; milavia.net, aerospaceweb.org |
| Foreplane area | 2.40 m2 | the same |
| Leading edge sweep | 53 degrees | milavia.net, aerospaceweb.org |
| ASRAAM | 2.90 m long, 166 mm body, 450 mm over the fins | Wikipedia, weaponsystems.net |
| Paveway IV | about 3.1 m long, 0.27 m body, 0.42 m over the folded fins | weaponsystems.net |

The model measures 15.96 m by 10.96 m by 5.28 m. `tools/test_typhoon.py` holds it to those figures.

## Measured off photographs

`typhoon_measure.py` finds the cameras of eight photographs and the places of 29 named points together, held to the
published length and span. The error left over is 3 to 8 pixels in seven pictures and 15 in the eighth (ZJ926, taken
closest), on pictures 1,280 or 1,920 pixels wide. That is roughly 2 to 10 cm on the aircraft.

**Level.** The solver has no horizon. It takes the wingtip pods as parallel to the body axis, and the whole airframe's
pitch rests on that. As a check, `python tools/typhoon_measure.py` also reads a side view of a parked single-seater
(RAF Typhoon MOD 45158760, OGL v1.0, Cpl Jimmy Wise): the ground under its wheels climbs 0.4 degrees towards the nose
against the body axis. The flight model's own wheel contacts give the same 0.4 degrees. The assumption therefore holds
within about half a degree for a loaded, parked aircraft. The nose does stand 0.9 m higher than the present model's.

Fixed this way: nose, fin tip, canopy arch and ends, foreplane corners, intake lip and splitter, wing root and tip
corners, pods, flap split, fin intake, nozzle exits, receiver on the parachute housing, and the wheels. The section
tables (`UPPER`, `LOWER`, `FORE`, `NOSE`, `CANOPY_TOP`, `SILL`) were read through the same cameras.

| Photograph | Licence | By |
| --- | --- | --- |
| Typhoon MOD 45151100 | OGL v1.0 | Ian Forshaw |
| Royal Air Force Eurofighter Typhoon FGR4 MOD 45160576 | OGL v1.0 | SAC Tim Laurence |
| Typhoon Over the Falklands MOD 45157164 | OGL 2 | Cpl Rachel Malthouse |
| RAF Typhoon Over Lithuania MOD 45157538 | OGL v1.0 | Cpl Neil Bryden |
| Eurofighter Typhoon FGR4 'ZJ926 - QO-Y' (20405237955) | CC BY-SA 2.0 | Alan Wilson |
| Typhoon Landing At RAF Coningsby MOD 45155053 | OGL v1.0 | SAC Steve Buckley |
| RAF Typhoon inflight | OGL 2 | Sqn Ldr Dylan Eklund |
| Typhoon, RIAT 2009 (3750242764) | CC BY-SA 2.0 | Tim Felce |

**Canopy.** Four photographs from the side, each measured on its own: how high the crown stands over the straight line
from the front of the glass to its rear, and how far back it is, both as a share of that line. The top is flat, so the
highest single pick says little about place: a smooth curve is laid through the picks, and the place is the middle of
what lies within 4 per cent of the highest. The model's own glass goes through the same function.

| Photograph | Crown's height | How far back |
| --- | --- | --- |
| Eurofighter Typhoon FGR4, ZJ935 DJ (49596902127), CC BY 2.0, Steve Lynes | 0.128 | 0.48 |
| Aircraft 30+58 (8664531475), CC BY 2.0, Gerard van der Schaaf | 0.133 | 0.49 |
| Typhoon 07 (3757079469), CC BY 2.0, Ronnie Macdonald | 0.132 | 0.53 |
| Typhoon, RIAT 2009 (3749452851), CC BY-SA 2.0, Tim Felce | 0.158 | 0.54 |
| The model in round one | 0.134 | 0.46 |
| The model now | 0.130 | 0.52 |

So the canopy was not too tall. Its highest point stood a little further forward than in any of the four, and has moved
about 0.2 m aft, to the later half of their range. The old place missed that range by 0.016 of the line, two or three
pixels on picks made by eye, so this fault was a small one. `tools/test_typhoon.py` allows one pixel beyond the range.
The last two rows are read off the glass itself.

**Wingtip pods.** The two differ, and the model follows: the port one ends in a blunt point and the starboard one in a
flat dark face (EuroDASS ECM pod left wing SIAF-2022 and EuroDASS pod right wing SIAF-2022, CC BY-SA 3.0, Boevaya
mashina).

Looked at for details, not measured: Eurofighter Typhoon jet pipes and parachute brake (CC BY 3.0, Matt Prosser),
Nozzle of EJ200 afterburning turbofan 1 and 4 (CC BY-SA 3.0, Olivier Cleynen), Austrian Typhoon, Intake Check
(CC BY-SA 2.0, Trevor Hannant), Typhoon Aircraft At RAF Coningsby MOD 45155049 (OGL, SAC Daniel Herrick), ASRAAM
Missiles Fitted to RAF Typhoon Jet MOD 45155902 (OGL, Geoff Lee). For the lit nozzles: A Typhoon F2
fighter ignites its afterburners whilst taking off from RAF Coningsby MOD 45147957 (OGL v1.0, SAC Ben Stevenson),
Typhoon, RIAT 2016 (28819267954) (CC BY-SA 2.0, Airwolfhound). For the doors, wells and rear: maintenance on Spanish
Eurofighters 002, 003, 006 and 007, 27 October 2015 (all CC BY-SA 2.0, Allied Joint
Force Command Brunssum). For paint and underside: Eurofighter Typhoon in Zeltweg (CC BY-SA 3.0, Marek
Olszewski), KAM 3289 (9049268012) (CC BY-SA 2.0, kevinmcgill), Typhoon (5139664582) (CC BY-SA 2.0, Carlos Menendez San
Juan), Typhoons (12869323873) (CC BY-SA 2.0, Steven Byles), German EF2000 Front (CC BY 2.0, Gerard van der Schaaf). Two
more, Austria, Zeltweg, AirPower 2013, 0332 (CC BY 3.0, Szalay Gábor István) and IRIS-T Missile in EuroFighter-2 (CC
BY-SA 3.0, Ashlyak), may show a display replica, so nothing rests on them. All are on Wikimedia Commons. No photograph is
committed. Copies 500 and 1,280 pixels wide were kept for looking at in `out/refs` of the worktree, which git ignores;
no script in `tools/` opens them or any other picture of an aircraft. That folder goes when the worktree is closed.

## By eye

- Wing section, thickness and twist: a thin section with 4 to 5% thickness, chosen to look right edge on.
- Everything between the measured stations, and the fillet between body and wing.
- The jet pipe behind the petals, the duct behind the intake lip, and the depth of the wheel wells.
- Cockpit: seat, pilot, coaming and display. Only the canopy outline is measured.
- Undercarriage links, jacks, ribs and doors. That the skin beside a main wheel opens as a ribbed panel on the leg with
  its end turned out, and a ribbed door by the keel, is from the maintenance photographs; that the turned-out end has a
  hinge of its own is an invention, which lets each piece be flat. Leg positions are measured, then moved to the flight
  model's contact points.
- Nozzle: 15 outer flaps and 15 flame holder vanes were counted in photographs; the shapes are by eye.
- Panel lines and access doors: placed to look like the photographs, not copied panel by panel.
- Colours. The paint is a mid grey near the photographs, not a measured standard colour.

## Where the game's fixed points and the real aircraft disagree

- **Nose wheel.** The real wheel stands 1.11 m behind the flight model's nose contact: z -3.24 against -4.35 in
  `gear.legs`. The model puts it where the aircraft has it. Height and the main wheels match the contacts.
- **Stores.** The game's bomb and missile positions hang about half a metre too low for this wing. This model has its
  own, in the table below, with pylons 0.30 to 0.32 m deep where round one had 0.86 m. The missile also hangs half a metre
  further forward, so that its nose stands ahead of the leading edge and its rail stays clear of the flaperon. A store clears the gear by
  0.18 m over the whole travel, the slats and flaperons by 0.199 m at any setting, and the ground by 0.91 m with the
  struts pressed.

Points in the page's code that were set for the present aircraft. Each must be read from `attachments` in the manifest,
or set for each model, when this one is wired in. All are x, y, z in the body frame.

| Point | In the code | On this model |
| --- | --- | --- |
| Bombs (`PYLONS` in `src/aircraft.js`) | (2.4, -1.036, 0.75), (3.55, -0.981, 1.85) and mirrors | `bombs` (2.4, -0.50, 0.75), (3.55, -0.53, 1.85) and mirrors |
| Missiles (`src/aircraft.js`) | (4.65, -0.857, 2.80) and its mirror | `missiles` (4.65, -0.45, 2.30) and its mirror |
| Shots and muzzle flash (`src/effects.js`) | 8 m ahead on the centre line, y 0 | nose tip is at (0, 1.00, -8.36); `gun_port` (1.02, 0.47, -2.23) |
| Strobe on the fin | (0, 3.35, 6.35) | `fin_strobe` (0, 3.42, 6.92) |
| Strobe under the belly | (0, -1.04, 0.40), 0.4 m below this skin | second of `beacons` (0, -0.625, 0.60) |
| Tail lamp | (0, 3.32, 6.80) | `tail_light` (0, 3.02, 7.43) |
| Wingtip lamps | (5.54, -0.41, 2.70) and its mirror | `wingtip_lights` (5.475, -0.15, 3.38) |
| Landing light | (0, -1.40, -4.20) | `landing_light` (0, -0.53, -3.14) |
| Condensation on the wings | (2.6, 0.15, 2.2) and its mirror | `condensation` (2.6, 0.062, 2.2) |
| Condensation on the spine | (0, 1.1, -1.6), inside this body | `condensation` (0, 1.70, -1.6) |
| Flames | x 0.55, y -0.10 | `nozzle_exit` (0.50, -0.06, 6.20) |
| Strike points (`tips` in `src/airframes.js`) | nose (0, -0.3, -8), wings (5.4, -0.1, 3.9) | `nose_tip`, and the pods at (5.475, -0.15, 3.38) |
| Belly height (`belly`) | -0.90 | about -0.62 |

## National markings: on

The owner decided on 22 December 2026 that the roundel and fin flash go on. Load `typhoon_markings` with the model.

The roundel, fin flash and lettering are drawn by code. The Ministry of Defence licenses its insignia case by case.
Nothing was found that settles their use in a free game, so this needs a decision before the model is published. The
present aircraft already carries both. There is no unit crest.

`typhoon_colour` carries neither the roundel nor the flash. Both are on `typhoon_markings`, a sheet that is clear
everywhere else, in the same layout. Publishing without them means leaving that file out. The sheet is 48,772 bytes and
its half 16,716. A second full colour set with the markings painted in was 411,636 and 167,456, so the overlay is the
smaller by nearly nine times. The tail number 417 and the serial are on the base in both cases. `out/typhoon/markings.jpg`
shows the two.

The serial ZQ417 cannot be a real one from the normal series: that series leaves out the letters C, I, O, Q, U and Y,
and the exceptions Wikipedia lists ("United Kingdom military aircraft registration number") are QQ101 and QQ102.

## Files and cost

`python tools/typhoon_model.py` writes `assets/typhoon/`. It needs numpy, scipy, numba and Pillow; the lettering uses the font inside Pillow, so another version of it may change the texture bytes. `--draft` is
quicker, for looking at shapes.

| Level | Assets | Triangles, with one bomb and one missile | Textures | Memory on the GPU with mipmaps |
| --- | --- | --- | --- | --- |
| Hero | `jet_*`, `bomb`, `asraam` | 58,956 | colour, normal and markings 4096, roughness set 2048, glow 1024 | 296 MB |
| Middle | the same names with `mid_` | 17,602 | the `_half` files: 2048 and 1024; glow 1024 | 78 MB |
| Far | `jet_far`, `far_bomb`, `far_asraam` | 1,922 | shared with the level in use | none extra |

The memory figures are worked out for uncompressed RGBA, not measured. The atlas holds 248 texels to the metre.

What it adds to the single-file pages, as base64 text. Each tier should pack only the levels it draws; `typhoon.bin`
holds all three, and the phone never draws the hero.

| Packed | Adds |
| --- | --- |
| Everything, full textures | 3.96 MB (was 3.52) |
| Desktop: hero and far, full textures | 3.32 MB (was 2.88) |
| Phone: middle and far, `_half` textures | 1.24 MB (was 1.13) |
| The wet set as well | 0.79 MB desktop, 0.34 MB phone |

All the texture files together, the wet set and the markings included, are 2,263,176 bytes against 1,920,500 in round
one: 1.18 times, where 1.3 was the limit.

The pages of this branch are 23.47 MB and 11.25 MB. The limits are 26.21 MB (25 MiB) for one file and 15 MB for the
phone, so the desktop page has 2.74 MB to spare and the new aircraft does not fit beside the present one. Taking the
present one out gives back 0.35 MB for its `jet_*`, bomb and missile geometry and 1.27 MB for its three `raf_typhoon_*`
textures (0.30 MB on the phone). By these sums the desktop page would be about 25.1 MB and the phone page about
11.8 MB; no page has been built that way. The wet set would leave about 0.3 MB on the desktop. `encode_texture` in `tools/build.py` labels every
file that is not `.jpg` as PNG and turns the phone's textures into 768 pixel JPEG, so `.webp` needs a case of its own.

## Loading it

`typhoon.json` and `typhoon.bin` are in the packed library's version 3 format, so `Library` in `src/loader.js` reads
them. `tools/test_typhoon.mjs` does what a page would:

1. Read both files into a second `Library`, then run `buildMaterials` and `buildGeometries` on it.
2. Copy its `geometries`, `materials`, `pivots` and `manifest.assets` over the main library's. Every name `Aircraft`
   asks for is there. Then delete `library.geometries.jet_detail`: its contents are part of the new body, so the new
   asset is empty, and an empty asset builds no geometry to replace the old one.
3. For a phone, copy the `mid_` assets and pivots under the plain names and load the `_half` textures.

What the page would have to add:

- `jet_slat_l`, `jet_slat_r` and `jet_burner` are new parts. Hang all three on the airframe; the slats have pivots.
- `jet_door_side_l` and `jet_door_side_r` are new too: the side of the body beside each main wheel. Without them the
  belly has a hole on each side with the wheels up. Each pivot names a `parent`, the main leg. Hang the panel on that
  leg's hinge, at its own point less the leg's point, and turn it with the leg's share of the travel (`legs` in
  `gearTravel`), not with the doors. `aircraft()` in `tools/typhoon_sheet.py` does this.
- Textures are looked for in `textures/` as `.jpg` or `.png`. These are `.webp` in `assets/typhoon/`.
- `gearTravel` in the manifest gives the parts of the gear's travel over which the doors and the legs move: doors from
  0 to 0.28, legs from 0.24 to 1. The page now opens the doors over nearly the whole travel, and on that timing the
  wheels pass through the doors (46 clashes over 41 steps). On `gearTravel` there are none.
- `shut` holds a second set of positions for each nozzle, in the same vertex order. Blend towards it as the nozzle
  closes, in place of the present scaling, which would shrink the whole nozzle.
- `typhoon_burner` is the lit interior. The manifest names `typhoon_glow` as its `emissiveMap`, with a white
  `emissive` and an `emissiveIntensity` of 7 at full reheat; `buildMaterials` in `src/loader.js` reads none of the
  three yet. Set them, and scale the intensity by the square of the reheat, as the preview does. At zero it is dark
  metal. Without the glow map the pipe is dark at every setting.
  `typhoon_glow` is a colour picture: load it with `SRGBColorSpace`, through `skin(..., true)` as the colour map is. Taken
  straight from `library.texture`, as the `ormMap` is, it is read as linear, and the dark lip and the falloff wash out to
  the flat disc again. The 7 suits the preview; check it under the page's own tone mapping and bloom.
- For the national markings, draw `typhoon_markings` over the colour map before it goes to the GPU (one canvas, no extra
  texture in use), or mix it by its alpha in the shader. Its clear texels
  carry the colour of the marking beside them, so ordinary alpha and mipmaps leave no dark rim; keep that colour if the
  file is ever saved again (Pillow's `exact=True`). The 4096 sheet of markings in the memory table above counts
  the second way; the first saves 89 MB on the desktop and 22 MB on the phone.
- For wet weather, load `typhoon_orm_wet` in place of `typhoon_orm`.
- `src/aircraft.js` sets the canopy's opacity to .62. This canopy has an interior to show; .34 suits it.
- `setSkin` changes the material `raf_airframe`, which this model does not have. There is no heritage scheme for it.

With four bombs and two missiles on, the three levels draw 61,956, 18,610 and 2,294 triangles. The hero is 33 meshes;
the present aircraft is 44 with the same load and 8,967 triangles in its `jet_*` parts. These are counts of meshes,
not draw calls read from a running page.

## What still looks wrong, worst first

1. The nose wheel stands 1.11 m behind the flight model's contact, so the nose rides on a point ahead of the tyre.
2. Nothing here has been seen under the game's own light. The previews use a stand-in, and with the present loader the
   reheat does not light at all.
3. The pilot, seat and display are simple shapes, good from the chase view and bare from a metre away.
4. The main body doors keep a bend towards their lower end, 95 mm out of flat, because they are cut from the skin they
   close flush with. The photographs of the real doors show one there too. The panel at the end of each leg's own panel
   stands out by 18 degrees, to pass the tyre.
5. The splitter plate and the side strakes have thick square edges.
6. The fin reads darker than the body in a turn away from the sun, more than in most photographs.
7. The fairing behind the slot at the fin's foot ends in a short blunt step instead of dying into the fin.
8. A thin line of light shows between the rudder and the fin cap, and between the rudder and its fixed foot.
9. The undersides are dark in every preview, so the ribs in the wells and doors are hard to see except close to.
10. The red INTAKE lettering is too small to read.
11. The wet set is subtle: under the preview's light it shows mainly on the pods, the nozzles and the parachute housing.
12. Close to, the far level's pods are five-sided and its shrouds meet the nozzles in a step. It is for 60 m and beyond.
13. From low behind, the outline of the shoulder's access panel still bends, because the shoulder under it does.
