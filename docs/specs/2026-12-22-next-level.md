# RANGE: carrying the chosen slice through the whole game

Status: proposed, 22 December 2026. Sources and confidence marks are in the matching research note. Everything here is a working choice unless the owner has ruled on it.

## 1. Purpose

Three renderer slices are being built. The owner picks one by eye. This spec says what the winner then gets: map detail, assets and effects, in order of visible change for their cost, and how each piece is judged. Part of the work can start before the pick.

### The bar

| | Desktop | Phone (working targets) |
|---|---|---|
| Machine | GTX 1660, 1920 x 1080 | A real mid-range phone, not yet chosen |
| Median frame | 10 ms or less | 16 ms or less |
| 95th percentile | 16 ms or less | 25 ms or less |
| Worst frame, after loading | 33 ms (working target) | 50 ms |
| Triangles | 2.2 million | 0.7 million |
| Draws | 220 | 160 |
| Textures and targets in memory | 450 MB | 150 MB |
| Sent before the first flyable frame | under 12 MB | under 12 MB |

The desktop frame times and the 12 MB come from the brief. The other figures are the agent's targets. No slice has yet run on a real phone.

### House rules that shape the work

- No paid service. No tiled texture. No upscaling. Every outside asset has a licence for public use and a line in `SOURCES.md`.
- The map is drawn at 85 per cent horizontal scale. Real ground distances are multiplied by 0.85. Aircraft, buildings' heights and lamps keep their true size.
- The runway length is adapted for play, so airfield lights are fitted to the drawn thresholds.
- `docs/DESIGN.md` stands: quiet, precise, military, lonely. Nothing added here competes with the frame.
- No names, quotes, machines or dates in code.

## 2. How much room there is

| Slice | Measured median | Room under 10 ms | What must happen first |
|---|---|---|---|
| light | 10.3 ms | none | Save about 1.7 ms before anything is added |
| land | 8.5 ms | 1.5 ms | Time each pass |
| picture | 7.4 ms | 2.6 ms | Explain the stalls of 100 to 500 ms; add a final frame step, cost unknown |

The three flights were different, so re-time all three on one `fly(60)` before relying on this table.

### The frame budget

These are ceilings for added time, in milliseconds. **None is a measurement.** An item that breaks its ceiling is cut down or dropped. They are net of whatever the item replaces.

| Item | ramp | takeoff | cloud | bomb | landing | coast-low | town-far |
|---|---|---|---|---|---|---|---|
| 1 Sky colour and finish | 0.1 | 0.1 | 0.1 | 0.1 | 0.1 | 0.1 | 0.1 |
| 2 Jet and reheat | 0.2 | 0.2 | 0.2 | 0.2 | 0.2 | 0.2 | 0.2 |
| 3 Hedges and woods | 0.1 | 0.1 | 0 | 0.3 | 0.2 | 0 | 0.2 |
| 4 Runway | 0.3 | 0.5 | 0 | 0 | 0.3 | 0 | 0 |
| 5 Town lights and traffic | 0 | 0 | 0 | 0 | 0.1 | 0 | 0.3 |
| 6 Surf and foam | 0 | 0 | 0.1 | 0.4 | 0 | 0.5 | 0.1 |
| 7 Cloud | 0.2 | 0.2 | 0.3 | 0.2 | 0.2 | 0.2 | 0.2 |
| 9 Vapour and trails | 0 | 0 | 0.2 | 0.1 | 0 | 0.1 | 0 |
| 10 Coast rock | 0 | 0 | 0 | 0.1 | 0 | 0.1 | 0 |
| 12 Town shape and harbour | 0 | 0 | 0 | 0 | 0 | 0 | 0.2 |
| 13 Near ground and shimmer | 0.2 | 0.2 | 0 | 0 | 0.2 | 0 | 0 |
| **Total** | **1.1** | **1.3** | **0.9** | **1.4** | **1.3** | **1.2** | **1.3** |

Item 8 (combat) is a burst: at most 3.0 ms, for a few seconds. Item 11 (tree impostors) must cost nothing extra or save time.

## 3. Before the first item

1. **Settle the base.** The slices branch from an earlier `master` and lack what has since been merged there (`src/sim.js`, `src/damage.js`, the rebuilt landmark and traffic models). Bring the winner onto the present `master`. Do not port the renderer twice.
2. **Keep the game, replace the drawing.** `physics.js`, `control.js`, the engagement rules, damage, input, HUD, audio and touch stay. The slice replaces the drawing half of `world`, `aircraft`, `effects`, `post`, `loader` and the sky.
3. **List everything the slice does not draw yet** and give each a stage: the Wyvern, MiG-15, Tu-95 and Mi-24, stores and gun, range targets, craters, coaster, castles and coastal works, the rest of the island, intro, pause, chase and munition views, and both paint schemes.
4. **Move from one HTML file to staged files.** `tools/build.py`, the Pages workflow, the proxy Worker, the share tags and the byte checks all assume a single bundle. Change them on a branch. A push publishes the site, so it waits for the owner.
5. **Time every pass** with the browser's timer extension on `fly(60)`: sky, cloud, land, sea, standing things, town, jet, finish. If the extension is missing on the test route, switch one pass off at a time and subtract.
6. **Fix the stalls** if picture wins. Read its slow-frame log first. If tiles are the cause, limit uploads by bytes and milliseconds, share one material and upload finished mips.

## 4. The work, in order of visible change for its cost

### Item 1. Sky colour, exposure and one finish

- **The player sees** a cold blue dusk with a pale gold slot, as in the concept frames. Flame and lamps stay orange as they brighten.
- **Built by** correcting the sky, sun and cloud ambient colour at the source. Do not lay a blue filter over the end. One set of functions lights land, sea, jet, cloud and effects. Try the Gran Turismo 7 tone curve beside the present one, baked into a small lookup.
- **Data and licence**: Poly Haven sky captures `kloppenheim_01_puresky` and `belfast_sunset_puresky` as measured references only, CC0. [Tone curve sample](https://blog.selfshadow.com/publications/s2025-shading-course/pdi/supplemental/gt7_tone_mapping.cpp), MIT, keep its notice.
- **Budget**: 0.1 ms, no triangles, no draws, under 1 MB.
- **Phone**: the same colours; curve worked out in the shader if the lookup costs more.
- **Judged by** each pose beside its concept. The sheet prints red-to-blue ratio and brightness for sky, horizon band and ground, so drift shows. The eye decides.
- **Slices**: light needs it most. Land needs a less pink deck. Picture is close, but applies its curve inside every material, so it needs a proper final frame before items 2, 8 and 13 can work fully.

### Item 2. The jet: paint, seams, nozzles and reheat

- **The player sees** a smooth pale grey aircraft with faint seams, soft light from above and dark nozzles. From behind, reheat shows nested rings inside the pipe and a short blue-violet to deep orange tongue.
- **Built by** re-baking the skin: remove the rectangular tone blocks, cut seam contrast to about a third, add broad variation in roughness. Widen roughness where the surface turns quickly, which should calm the bright edge lines. March the plume in a small box and add the ring sheet seen from astern. Light the nozzle interior more than the tongue.
- **Data and licence**: our own work. Method from [aeronautic](https://github.com/Romainlg29/aeronautic), MIT; port the maths, since the package needs a different renderer. The airframe itself is owner decision 2.
- **Budget**: 0.2 ms including the view from directly astern, which is the worst case. No added triangles, at most 2 draws, no added memory (the skin is replaced).
- **Phone**: same skin at half size; 16 plume steps, or a baked strip by viewing angle.
- **Judged by** a close crop of landing, takeoff and cloud beside the concept, plus a slow roll for crawling edges.
- **Slices**: skin suits all three. Light (44 steps) and picture (18 steps) already march a plume and need the rings. Land uses flat strips and needs the plume.

### Item 3. The real hedge and woodland pattern

- **The player sees** Jersey's small enclosed fields, dark wooded valleys and tall tree lines where they really are.
- **Built by** an offline step: thin the 5 m woody mask to centrelines, snap to roads and mapped boundaries, take height from the canopy layer, find tree positions from its peaks. Mask the canopy layer to the coastline, because it invents trees at sea. Use land cover where scrub reads zero. Rebuild baked shade over the result.
- **Data and licence**: [Small Woody Features 2018](https://land.copernicus.eu/en/products/high-resolution-layer-small-landscape-features/small-woody-features-2018), free with credit and a note that it was modified. [Canopy height v2](https://registry.opendata.aws/dataforgood-fb-forestsv2/), CC BY 4.0, credit Meta, WRI and "© 2016 Vantor". OpenStreetMap, ODbL. Stone walls and bare banks are in neither layer, so those stay generated and the credits say so.
- **Budget**: 0.3 ms at worst, at most 100,000 triangles net, no added draws. The masks are build inputs. The shipped hedge file must be no larger than land's present 2.6 MB.
- **Phone**: same data, thinned by distance; hedges to about 1 km.
- **Judged by** a plan view against the satellite picture, then the bomb, landing and town-far poses blind against the old build.
- **Slices**: suits land best, which already has instanced banks. Picture needs its ground tiles repainted so hedge and ground agree. Light has the plainest land and gains most, but has no frame time to spare.

### Item 4. The runway: wet surface, true lights, flame and spray

- **The player sees** old, patched concrete with pools in real low spots, a correct pattern of lights running to the far end, an orange pool and broken streak under reheat, and two low fans of spray from the wheels.
- **Built by**:
  - One unique map of the whole pavement: cracks, patches, rubber, joints and height. Water collects where the height dips. Ship a 20 cm version first and stream 10 cm pieces near the aircraft. Fine grain is generated in the shader.
  - A small table of lamps, directional, bright along the runway and dim from the side.
  - One short list of moving lights (two nozzles, flash, fire), four on the desktop and two on the phone, read by ground, spray, smoke and airframe.
  - Spray puffs launched at 10 to 20 degrees, with strength taken from the puddle map.
- **Lighting facts to confirm** in the current UK aeronautical information publication for Jersey (EGJJ, sections 2.14 and 2.15). The 2020 manual gave: edge lamps every 60 m (51 drawn), centreline every 15 m (12.75 drawn), a five-bar approach of 914 m at the 26 end (777 drawn), a one-bar approach of 165 m at the 08 end (140 drawn), and angle-of-approach lights on both sides of 08 but only the right of 26. The current manual no longer lists these. Do not draw them until the current source agrees. Two facts are still confirmed: no aerodrome beacon, and white LED apron floodlights.
- **Data and licence**: Poly Haven `aerial_asphalt_01`, `asphalt_pit_lane`, `asphalt_track`; ambientCG `Asphalt033`, `Road012A`. All CC0, used offline and never shipped as repeating maps. Take facts, not drawings, from aviation documents. Puddle blur method from [Strada](https://github.com/Leonxlnx/Strada), MIT.
- **Budget**: 0.3 ms on ramp and landing, 0.5 ms on takeoff. About 600 more lamp instances, at most 40 spray puffs, at most 2 draws. Memory about 21 MB for two maps at 10 cm, or 5 MB at 20 cm. At most 0.6 MB of it before the first frame.
- **Phone**: 20 cm map only, no mirrored scene, two moving lights, half the puffs.
- **Judged by** ramp, takeoff and landing beside the concepts, and a takeoff strip in motion.
- **Slices**: light already lights ground, jet, spray and cloud from the flame. Light and land already mirror the jet. Picture has no mirror and gains most, but screen-space reflection or a second scene draw breaks its one-pass plan. Start there with a mirrored jet and lamps only.

### Item 5. Town lights and traffic

- **The player sees** threads of light along the roads, glowing wall feet, windows that merge smoothly into one glow with distance, cars moving along the coast road, and streaks on the harbour water.
- **Built by**:
  - Placing lamps by rule along roads tagged lit, main roads and built-up streets. Country lanes stay dark. This is plausible, not surveyed: OpenStreetMap has 18 lamps for the island.
  - Baking every lamp's pool into one ground map, with buildings blocking light in plan. Ground and walls read it.
  - Window light in the wall shader: panes to about 600 m, whole storeys to about 2 km, then one glow per building, with total light held constant.
  - Cars as points whose position comes from time and a road-path texture. Drive on the left.
  - Harbour streaks as stretched sprites broken by the sea's own waves, hidden where the tide has left sand.
- **Data and licence**: OpenStreetMap, ODbL. Methods from [tokyo-nightflight](https://github.com/libraz/tokyo-nightflight), MIT, keep the notice if code is adapted. Take no code from the Copenhagen project: it has no licence.
- **Budget**: 0.3 ms. About 3,000 traffic points, 100 near cars at 60 triangles, about 500 streak quads. At most 4 draws. Light map about 6 MB at 4 m for the island.
- **Phone**: half the cars, 8 m light map, streaks on the main harbour only.
- **Judged by** town-far and a turn over St Aubin's Bay in motion, with no sparkle.
- **Slices**: suits all. Land has 4,783 lamps and the clearest town. Picture can paint the pools into its ground tiles.

### Item 6. Surf that follows the shore, and foam that remembers

- **The player sees** crests that bend round La Corbière, peel along St Ouen's Bay, break on rock, run up the sand and leave foam that thins between waves. Rock is dark and weedy at the waterline and paler above.
- **Built by** an offline solve of wave travel time over the seabed, storing arrival time, direction, height gain and how much of a breaker survives a bar. The shader sums two wave trains on that field. One foam map follows the camera: fed by breaking waves and rock height, drifting, and fading quickly when fresh and slowly when old. Keep each slice's open sea.
- **Seabed**: land's tide-line height surface between high and low water, a modelled slope below it, blended offshore into EMODnet. The reef's underwater shape is therefore plausible, not measured.
- **Data and licence**: [Ultra-Water](https://github.com/IanCadle/Ultra-Water), MIT, for the solve and shore function only. Its foam texture and wave tiles repeat, so leave them. [EMODnet 2024](https://emodnet.ec.europa.eu/geonetwork/srv/api/records/cf51df64-56f9-4a99-b1aa-36b8d7b743a1), CC BY 4.0. Lighthouse Storm has no licence: write the foam map ourselves.
- **Budget**: 0.5 ms at coast-low. No added triangles, 1 draw for the foam update. Store the field as a strip about 600 m wide at 4 m a cell: about 11 MB for 25 km of coast, about 32 MB if the whole coast is near 70 km. Stream it by section. Foam map 1,024 square, two copies, about 4 MB.
- **Phone**: 8 m field, one wave train, height bands on rock, no foam map.
- **Judged by** coast-low and bomb, plus a 20 second strip at 60 m. No repeated crest pattern and no pulsing in step along the bay.
- **Slices**: suits land best, because it owns the tide-line surface. Light and picture need that surface exported to them.

### Item 7. Cloud with a shaped underside, and a jet that belongs in it

- **The player sees** dark, modelled undersides with light gathering near the slot, and mist that veils the jet by the right amount with clean edges.
- **Built by** adding one stored value per cell, how much lit cloud is near, and reading it at two blurred levels. Take long strides through clear air and refine on contact. For the jet, measure the mist between camera and hull at full screen size with at most eight samples. Add three thin layers of torn wisps when inside cloud.
- **Data and licence**: ideas and terms from [Cloud Lab](https://github.com/lovisdotio/cloud-lab) and [Tailfin](https://github.com/felixpy/tailfin), both MIT. Do not take Tailfin's map pictures.
- **Budget**: 0.2 ms, 0.3 ms inside cloud. No triangles, at most 3 draws. About 6 MB for one extra channel in light's volume, more with mips.
- **Phone**: the term is baked into the sky; the jet's veil uses one sample.
- **Judged by** cloud and ramp beside the concepts, and a pass through a bank with no hole or halo round the wing.
- **Slices**: light fits directly. Picture can put the lighting into its offline bake at no running cost but needs a simpler jet veil. Land has the weakest sky and would need a cache. If land wins, first test picture's baked sky and lit cloud banks inside it. That test could improve the sky and save time, and nobody has tried it.

### Item 8. Combat: lit smoke, and a blast that knows what it hit

- **The player sees** smoke with a warm edge towards the slot, a blue-grey top and an orange underside while fire burns. Soil throws brown earth. Rock gives pale dust and sparks. A building gives rolling masonry dust, then dark smoke. The sea gives a white dome, a column, a falling curtain and a fading foam patch, with no dust. One slow column per hit stays for minutes.
- **Built by** baking 8 to 12 smoke shapes under six light directions, with fire glow in the spare channel. Sort far to near and fade at the ground. The effect asks what surface was hit; `src/damage.js` still decides outcomes. Light comes from the list in item 4. The recipes are our own proposals, since no usable reference was found. Give gun impacts the same split.
- **Data and licence**: our own bake, extending `tools/picture_puffs.py`. Do not use Unity's script, which is licensed for Unity projects.
- **Budget**: burst of 3.0 ms at most with the camera beside the column. At most 80 puffs, 6 draws, about 11 MB of sheets, loaded after the first frame.
- **Phone**: 24 puffs, half-size sheets.
- **Judged by** one filmed hit on each surface, and one flight through the column with frame times.
- **Slices**: picture already has the lit sprite method. Light and land need it ported. All three need the combat code connected.

### Item 9. Wing vapour and trails

- **The player sees** white sheets over the wing in hard turns, stronger near the cloud base, thin lines curling from the wing tips, and a thin lit missile trail.
- **Built by** a simplified pressure field above the wing, 16 to 24 steps, skipped when nothing condenses. Load, speed and angle of attack come from the flight model, and humidity from height below cloud. Tune how often it appears by eye: in level flight it must not show. One ribbon shader serves tip trails, missiles and falling wrecks. A cone near the speed of sound comes later as a rare event.
- **Data and licence**: aeronautic, MIT, maths ported.
- **Budget**: 0.2 ms average, 0.5 ms peak. About 2,000 triangles, 3 draws, no notable memory.
- **Phone**: two or three shaped sheets on the same rule; ribbons unchanged.
- **Judged by** a level pass, a 4 g turn and a climb to the cloud base, in motion.
- **Slices**: suits all. In picture it blends after the tone curve until item 1 is done.

### Item 10. Granite at the coast

- **The player sees** split, stacked, pink-grey granite at La Corbière, with a dark foot, rust streaks and lichen higher up.
- **Built by** cutting 6 to 8 pieces from scans, reducing them to 8,000, 2,000 and 400 triangles, baking detail into normals and regrading the colour. Place them from mapped reef outlines with varied turn and scale.
- **Data and licence**: Poly Haven `namaqualand_cliff_02`, then `namaqualand_boulder_02`, both CC0. Second option: [GeoloJS](https://github.com/maxliebscher/GeoloJS), MIT, profile "game".
- **Budget**: 0.1 ms. At most 320,000 triangles in view including the rock it replaces: 10 near, 60 middle, 300 far. At most 24 draws. About 11 MB compressed and 2 to 4 MB sent after the first frame.
- **Phone**: middle and far levels only, half-size atlas.
- **Judged by** one side-by-side hero shot first. If it does not beat land's present blocks, keep those.
- **Slices**: light and picture gain most. Land gains least.

### Item 11. Trees that hold their shape

- **The player sees** woods, wind-bent pines and gorse that keep a true outline from the side and above.
- **Built by** growing 6 to 8 plants by script, dressing them with CC0 needles and leaves, and picturing each from many directions into one atlas with surface direction and coverage. Low side views matter more here than in published layouts.
- **Data and licence**: ez-tree, MIT; Poly Haven and ambientCG parts, CC0. Our shapes for gorse, marram and pine.
- **Budget**: no added time. It must cut triangles, with a target of 30 per cent off land's 2.17 million at landing. Same draws as now. About 13 MB compressed.
- **Phone**: one half-size atlas, hard edges, no blending between levels.
- **Judged by** circling one wood at 300 m, looking for snapping, and by pass time. Cut-out pixels may cost more than the triangles they save, so test early.
- **Slices**: suits picture, which already draws shaded quads. Suits land if triangles are its cost. Light last.

### Item 12. St Helier, the harbour and sea lights

- **The player sees** a skyline with terraces, pale seafront hotels and a few tall blocks, masts in the marinas, a lit ferry quay, and lights flashing in their own rhythm.
- **Built by** about eight hand-drawn districts, each with a storey range, roof mix and wall colours, applied in the house bake. Model about 20 landmarks. Place boats by marina outline. Garden and street trees follow the 387 mapped trees and 43 rows, then a rule.
- **Sea lights**: Noirmont gives four flashes every 12 seconds. The mapped record that fits La Corbière shows equal light and dark over 10 seconds, so 5 on and 5 off, with white and red sectors. Harbour leading lights are mostly steady or briefly eclipsed. Check a current light list.
- **Data and licence**: OpenStreetMap, ODbL. Proportions from St Helier planning documents; copy no pictures. They are about 20 years old, so check the Esplanade against recent photographs. Building heights stay generated: no open source is accurate enough.
- **Budget**: 0.2 ms. At most 560,000 triangles for all houses, 20,000 for landmarks and 80,000 for boats, all inside the frame total. At most 8 added draws. Time the town pass before trusting this.
- **Phone**: one house level fewer, hulls without masts beyond 500 m.
- **Judged by** town-far and a pass along the Esplanade at 300 m.
- **Slices**: land first. Picture and light need a far version of each house cell.

### Item 13. Near ground and heat shimmer

- **The player sees** real blades at the runway edge, and lamps that swim behind the nozzles.
- **Built by** instanced clumps in cells round the camera, turned and varied by position, widening as they thin. Mown and rough grass need separate heights. Shimmer offsets the finished frame by a few pixels, only behind the hot gas.
- **Data and licence**: [Tidewater](https://github.com/dgreenheck/tidewater) grass method and aeronautic shimmer method, both MIT, rewritten for our shaders.
- **Budget**: 0.2 ms together, off above 100 m. At most 60,000 triangles, 2 draws, under 5 MB. If grass cannot fit, it moves to the higher setting.
- **Phone**: neither.
- **Judged by** ramp and landing at ten metres, in motion.
- **Slices**: land names mown grass as its weakest place. Shimmer needs a final frame, which picture lacks.

### Left out

- Marched volume explosions, live gas simulation and path tracing: too slow, or tied to another renderer.
- Engine contrails: wrong for this height and weather.
- Lens drops and flares: possible later. Flares are a new feature, so they are not part of this carry-through.
- Megascans, paid mesh generators, government orthophotos, the St Helier depth grid, and any model described as coming from a game.

## 5. What can start now, without the winner

Work in one new worktree, `.worktrees/assets`, writing only to `rebuild/shared/` and `tools/`. Do not touch the slices while they are being built. Use the game's own frame (x south, z west, y up, 0.85 horizontal scale, airfield at y = 0). Write plain data files that any slice can read.

| Ready now | Output |
|---|---|
| Two missing concept frames, coast-low and town-far | Images for the owner to accept |
| One capture and timing tool for all three slices: same poses, same `fly(60)`, timed passes, motion strips | A fair comparison before the pick |
| Hedge lines, tree positions and heights | One packed table and a plan view |
| Lamp table, town light map, traffic paths, sea light table | Data and a night plan view |
| Airfield light table, once the current source is found | Data with its source noted |
| Shore wave field for La Corbière and St Ouen | Strip maps and an animated preview |
| Pavement map at 20 and 10 cm | Images and byte counts |
| Jet skin re-bake | A new file beside the old one; never overwrite the old |
| Rock pieces, plant atlas, six-direction smoke sheets | Meshes and sheets with previews |
| St Helier districts and landmark models | Outlines and models |
| Compressed texture trial on 20 tiles | Size, decode time, upload time, side-by-side crops |

**Texture trial rules.** Compress colour only. Keep heights, distances and edges exact, because block compression would make roads and field lines step. Test baked light separately. Mark non-colour maps as linear. If files grow too much, keep WebP for the first frame.

**Waits for the pick**: shader ports, cloud changes, mirrors, the final frame step, streaming, and all frame time claims.

## 6. The changed build loop

`out/rebuild/slice-workflow.js` has one build, one critique, one second pass and one final look. Its critic reads the builder's report before looking, and nothing stops a worse round replacing a better one. Change it as follows.

1. **References first.** All seven poses have an accepted target. Add dated photographs of the coast and town for private comparison only; they never ship.
2. **One concern a round.** Order: light and jet (items 1, 2, 7); land and runway (3, 4); sea and rock (6, 10); town (5, 12); combat and vapour (8, 9); trees and near ground (11, 13). At most five findings a round.
3. **One owner for light.** A single agent holds sky, haze, exposure, light functions and grade for the whole job. Others work side by side only on separate asset files. After any asset lands, the light owner captures all poses again.
4. **Two judges.** The picture judge gets unlabelled images, targets and a fixed list: light, depth, ground, sea, sky, scale, repetition, what looks computer-made. The engineering judge gets code, logs and the report. A third call checks which old findings are settled.
5. **Symptom, then cause.** Findings carry `symptom`, `region` and `confidence`, and no remedy. The builder records a measured cause before changing anything and may reject a finding with evidence. Debug views show albedo, diffuse, reflection, haze and exposure separately, and stay out of the shipped page.
6. **Keep it only if it wins.** Tag every round. Compare old and new for each pose, blind, in both orders. A split verdict is no win. Revert the concern if it loses more poses than it wins, or if it breaks the frame bar.
7. **Judge motion.** Save groups of consecutive frames at eight points of `fly(60)`: low over surf, through cloud, turning over town, takeoff, landing, wood, coast road, one blast. Ask only what changes wrongly between frames.
8. **Fair captures.** Fresh page for each pose, fixed seed and frame count, old and new in the same job, each captured twice. Ignore pixels that differ between two captures of one build.
9. **Numbers as fields.** Replace the free-text `numbers` with median, p95, p99, worst, frames over 16 ms, milliseconds for each pass, shader compiles during flight, triangles, draws, memory and bytes before the first flyable frame.
10. **Stop rule.** After two rounds of a concern fail the gate, replace the technique or move on.
11. **Owner's eye.** After the first and third rounds, return a contact sheet and a short flight clip. His notes go to the top of the next round and outrank both judges. Keep every round's tag, because a middle one may be best.

Two house changes since that script was written: heavy jobs now go through the compute oracle, stating the need (a GTX 1660 on the Direct3D 11 route) and not a machine, and each round's captures and timings go in as one job. Use Opus at medium effort for judging and for the light owner, and Sonnet at high effort for code to a settled spec.

## 7. Order of delivery

1. Capture tool, the two concept frames and shared data (section 5).
2. The owner picks a slice.
3. Base work (section 3), with the present game still playable at every commit.
4. Rounds 1 to 6 in the order above.
5. The rest of the island, both aircraft and the other traffic, brought to the same finish.
6. A real phone, before any claim about the phone version.
7. The higher setting, if agreed.
8. Publishing, on the owner's word.

**Done means**: all seven poses hold beside their targets; `fly(60)` meets the bar with a blast in it; the project's test chain passes; no console errors; the first flyable frame is under 12 MB; the phone page has run on a real phone; every source is credited; the airframe is settled.

## 8. Decisions for the owner

1. **Which slice?** Recommendation: land as the base, if your eye agrees. It has the strongest coast, fields and town on the midway sheet, and those are hardest to add later. Its sky is its weakness, so the first round tests picture's baked sky inside it. Choose from a fresh sheet and a flight clip of all three, since the midway sheet will date.
2. **What happens to the airframe?** The Typhoon is adapted from an RAF model under Crown copyright, and the right to redistribute it has not been established. The live game already uses it. Recommendation: ask the RAF or Ministry of Defence for permission, and have a replacement modelled from published dimensions at the same time. Do not swap in an unverified upload. The replacement is under way on `feat/typhoon` (`docs/specs/2026-12-22-typhoon-from-scratch.md`), and item 2's skin work belongs to it.
3. **May soft effects be drawn at reduced size?** Light and land already march cloud at half size. Recommendation: yes, for cloud, smoke, spray and vapour only, at half width and height, with edges against solid things worked out at full size. No to methods that draw a small share of pixels and rebuild the rest from older frames.
4. **Does randomised sampling of one repeated scan count as tiling?** Recommendation: yes, so do not use it. Generate fine grain in the shader and use unique maps where the camera gets close.
5. **Add a higher quality setting for strong graphics cards?** Recommendation: yes, after the standard version meets the bar. Use the same renderer, assets and light with higher counts: full-size cloud and effects, denser grass, finer runway map, longer detail distances and larger reflections. Choose it from a short timing at load, with a manual switch. Working target: 7 ms median at 2560 x 1440 on an RTX 5070 Ti. The GTX 1660 picture remains the one that is judged, and extra files load only for those who use them. No second renderer.
6. **Do the two new concept frames look right?** Coast-low and town-far have no target today. Recommendation: accept or correct them before the pick, because they show the parts that say Jersey.
