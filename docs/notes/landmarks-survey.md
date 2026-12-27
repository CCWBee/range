# Landmarks in the rebuilt picture: a survey

25 December 2026, branch `notes/landmarks`. Part 3 of `docs/specs/2026-12-25-first-flight-notes.md`. No landmark was modelled for this; the shared pieces for the two builders are in `tools/landmarks/` (README there).

## What is wrong, in one paragraph

**Most of them are not there.** The new page draws its own ground, houses and harbour, and of the older game's landmarks it took only the control tower, the fire station, a fuel tank and a new lighthouse. St Aubin's Fort, Elizabeth Castle, Mont Orgueil,
Fort Henry, Fort Regent, St Catherine's Breakwater, Noirmont's battery, the sea wall of St Ouen and every coastal tower and bunker were left behind. Where the map has a footprint, the town generator has put an ordinary house on it:
Kempt Tower is a house 3.2 m high, Seymour Tower a cottage with a chimney 2 km out at sea, Fort Henry a hall, and at La Rocco there is only water. The weapon camera still climbs over the old shapes, which nobody can see. So this is a matter of building the few that matter, not of touching up.

## How each one reaches the page

| Route | What comes by it | Files |
|---|---|---|
| Cut from the older library | control tower, fire station, fuel tank | `tools/picture_kit.py` → `data/kit.*` → `buildAirfield` in `rebuild/picture/models.js` |
| Modelled for the new page | La Corbière (until 26 December 2026; now a site, `tools/landmarks/sites/corbiere.py`), terminal, yard, shelters, windsock | `tools/picture_models.py` → `data/made.*` → `buildAirfield` |
| St Helier's tall and old buildings | 27 buildings | `tools/shared_town_landmarks.py` → `rebuild/shared/town/landmarks.*` → `buildLandmarks` in `rebuild/picture/town.js` |
| The ordinary house generator | every other mapped building, towers and forts among them | `tools/picture_town.py` → `data/town.*` → `buildHouses` |
| Nothing | the eight older landmarks but the lighthouse, and all `coastal_defences` | only their roof heights are left, in `rebuild/game/data/sim.json`, for the weapon camera |
| New, for this work | both builders' packs | `tools/landmarks/` → `data/landmarks_west*`, `landmarks_east*` → `rebuild/picture/landmarks.js` |

The drawn ground does not have the rock that several stand on. Read off the finished tiles, above the sea: La Rocco's reef 0.0 m, the breakwater's line 0.0, Mont Orgueil's crag 11.6, Seymour 1.4. Those four bring their own rock or bed.
`notes/bays` is changing the ground of St Aubin's, St Ouen's and St Brelade's bays, so both packs are built again once it is in.
**In those three bays the owner wants sand and not rock**: a landmark there brings rock no wider than its own footing needs, and the shore stays with `notes/bays`.

## How far to trust a figure

**R** read on a page (the island's listed building records at gov.je, Wikipedia, Structurae) or a mapped tag. **M** measured from the mapped outline, in real metres. **S** given in a search result whose page was not read. **E** an estimate from photographs, looked at in a browser and not kept.
No published height was found for Mont Orgueil, Elizabeth Castle, St Aubin's Fort, Fort Henry or Fort Regent's roof: the conservation plans that may have them were too large to open. Those heights are E, and stay marked so. The Island Wiki did not open either (a check for browsers).

## The pictures

Thirty views of the page as a player sees it, desktop level: three from far off (`out/before1`), fifteen near by (`out/kit_all`, `out/sheet_a.jpg`, `out/sheet_b.jpg`) and twelve more, most of them towers (`out/before2`, `out/sheet_c.jpg`). `out/` is not kept by git.
Not photographed: Ouaisné, St Catherine's round tower, the other Grouville towers, Victoria Tower and Grève de Lecq. What is said of those is read from the house table (footprint, height, kind of roof), as is the general statement that every tower is a house.
The views `rocco`, `kempt`, `henry` and `kinds` in `out/kit_all` and `out/kit_two` show throwaway trials of the new pieces, not landmarks and not in any commit.

## The ranking

By how much an ordinary sortie sees: take-off runs east over St Peter towards St Aubin's Bay, the helicopter circles some 230 m above the sea round (2300, -5100) over the bay's north shore, the coaster lies at (4400, -4300) off Elizabeth Castle, the vehicles are at (-1000, -4200) inland, and the approach comes in over St Ouen's Bay.

| # | Landmark | Map id | Now | What it should be | Side |
|---|---|---|---|---|---|
| 1 | Elizabeth Castle | outline by name, `assets/landmarks.json`; buildings 179261396, 211387417 to 211387428, 211387610, 296679217, 296684427; Hermitage 179261394 | about 18 dark houses on a bare hump of rock and heath, no walls, no keep, no light | A walled islet 300 x 270 m (M, as drawn). Bastioned granite curtain round three wards; barrack blocks with rows of tall chimneys round a parade; the keep on its crag, topped by a wartime concrete tower, about 35 m above the sea (E); the Hermitage on its own rock at the end of a breakwater. Floodlit at dusk (E) | east |
| 2 | Fort Regent | outline by name, `assets/landmarks.json`; roof 499634006 | the hill is there; the leisure centre is a dark flat-roofed hall with a pointed end, no dome, no white, no ramparts | Granite ramparts on the hill (1806 to 1814); inside them the long white metal roof of 1974 (R, listed record HE1917): a shallow round dome in the middle, wavy tent-like roofs on the wings with peaked ends, a deep white fascia over glazing. Signal mast with a yard and stays at (3101, -6376). Sizes from the outline; heights E | east |
| 3 | St Aubin's Fort | 179257893; bunkers 296679994, 296680244; pier 296680245 | one large house with lit windows and a pitched roof on the reef | Bastioned curtain of the 1730s round a squat round keep remodelled from the gun tower of 1542 (R, BR0348), about 45 m across (M), on its reef with the pier; keep about 19 m above the sea (E) | west |
| 4 | Airport control tower | point (370, -1175); map id 178479976 is in the town's table alone | right in height (39.2 m drawn) and in outline, shaft, flared head and cab, seen at 300 m. Its cab is unlit, its surfaces are flat colour, and two stray houses stand against its foot at (363.5, -1198.5) and (349.8, -1205.6) | 39 m high (R, Structurae), 2008 to 2010: slip-formed concrete shaft, pale metal cladding on the head, 16 panes all round. **On every flight, and a small job**: clear the strays, light the cab dimly, keep the shape | west |
| 5 | First Tower, Beaumont Tower | 177653887, 177652405 | houses, 6 m, pitched roofs | Round towers on the bay road: 8.6 and 10.3 m across (M), about 11 m high (E from Archirondel's record). First Tower carried a windmill for water once and has a flat top now (E) | west |
| 6 | La Rocco Tower | 167176635 | nothing shows: open water and foam, though the town's table has a house for it | A round tower 12 m across (M) with three boxes, off centre on a wide drum battery about four times its width (E), on a low rock of its own off St Ouen's beach | west |
| 7 | Noirmont: La Tour de Vinde, MP1 | 177650031, 179252301 | houses | Vinde: a round tower 10.7 m across (M), 10 m high, black with a white band, light 18 m above the sea (R), on a rock at the water. MP1: concrete observation tower 14.4 m across (M), about 16 m from its basement (R, its plaque), four slits to seaward | west |
| 8 | La Corbière | point (2224.4, 2592.4) | modelled for the new page and good: leave the tower alone (since rebuilt from photographs, see `likeness/la-corbiere.md`) | Tower 19 m, lamp 36 m above the sea (R), white, flared foot, gallery and lantern. MP2 above it (179749031, 13 m across) is a house: a concrete tower with a glazed control room on top | west |
| 9 | Portelet, St Brelade, Ouaisné towers | 166663089, 177647500, 177647664 | houses | Portelet (Janvrin's Tomb) a Martello 8.8 m across, 5.2 m high (M, mapped) on its islet; the other two round towers 10.3 and 9.4 m across (M) behind their beaches | west |
| 10 | Kempt and Lewis towers | 167176962, 257002697 | houses 3.2 and 6 m high | Kempt 54 ft (16.5 m) across, 35 ft (10.7 m) high, strongly battered, three gun positions on a broad parapet (R, OU0085; the map has 14.1 m, so the record is likely the foot). Lewis 38 ft (11.6 m) at the foot, 33 ft (10 m) high, squared granite, with a concrete searchlight house on one side (R, OU0092) | west |
| 11 | St Brelade's Church | 179641690, chapel 179641695 | houses, no tower | Low granite church 32 x 17 m (M) with a saddleback tower and round stair turret, the small Fishermen's Chapel beside it, above the beach wall; heights E | west |
| 12 | St Ouen's sea wall | `assets/shore.json`; `st_ouen_wall()` in `tools/coast_models.py` has its line and heights | not drawn | Anti-tank wall of concrete some 4 to 6 m high (published figures disagree) along 4 km of beach | west, if the bytes allow |
| 13 | Mont Orgueil | 166410471, keep 270099950, hall 870242402, towers 870242408 to 870242414, walls 211657067, 211657068, 270099949, 870242400 to 870242415 | about eight houses on a low hill | 145 x 89 m (M). A crag with tiers of curtain wall stepping up from the harbour to a tall flat-fronted, D-shaped mass (the Somerset Tower), two slim round posts on top; top about 63 m above the sea (E). Floodlit warm at dusk. Too far for most sorties but the grandest thing on the island | east |
| 14 | St Catherine's Breakwater | footways 175072229, 301125693 | low natural rock with its lamps in a row over it, and boats at anchor behind | 709 m by the mapped way (M); 812 m, 2,665 ft (S), which disagrees, so the map rules. Two faces of coursed granite on a tipped mound, upper walk with a parapet to seaward, wide lower deck on the bay side, rounded head with a white lamp base and lattice mast | east |
| 14b | Gorey Pier | 166412468 | the pier is drawn as natural rock, with its lamps hanging over it | A granite pier 268 x 39 m over all (M), quay walls with a road along the top, the row of white houses at its root already there; the castle stands over it, so the two are one picture | east |
| 15 | Archirondel Tower | 177655837 | a house 8.5 m high with a pitched roof, on a green bank in the water | 41 ft 6 in (12.65 m) high (R, MN0179), 10.4 m across (M), three large boxes, oval battery round its foot, painted red, white, red to seaward only | east |
| 16 | Seymour Tower | 167176146 | a house on a sand bank 2 km out | Square, tapering, 7.4 m a side (M), corner boxes, on a granite battery on its rock; height about 13 m (E) | east |
| 17 | Fort Henry | 168434377 | one hall 6 m high on the whole square | Curtain 46 m square (M) and 4.2 m high, a keep 10 m square and 11 m high with corner boxes (E, as in the older model), wartime searchlight stands, flagpole | east |
| 18 | The eastern round towers | St Catherine's 177655839; Grouville 177656581, 177656584, 196117690, 196117696, 177656578; Platte Rocque 177656587; Le Hocq 166635713 | houses | The same tower as the rest: 5.6 to 9.5 m across by the map (M; Le Hocq's outline is too small and takes the usual 10 m), about 11 m high (E); St Catherine's and Le Hocq white to seaward. Some of Grouville's have houses built round them, which stay | east |
| 19 | Gouray Church | 169082844 | a house | 31 x 12 m (M), square granite tower with pinnacles and a short stone spire on the hill behind Gorey; height E | east |
| 20 | Les Landes MP3 | 178447640 | a house | Round concrete tower with slits, 18.7 x 10.9 m with its rear block (M), on the north-west cliff | west |
| 21 | Victoria Tower, La Collette | 963002709, 177654698 | houses | Victoria: Martello 33 ft high, 32 ft across, in a dry ditch (R). La Collette: Martello inside a later battery (M, 19.6 x 16.5 m) | east |
| 22 | Grève de Lecq | 177643690 | a house | Round tower 9 m across behind its beach (M) | west |

## Well known and absent

- **St Helier**: the 27 modelled buildings are there and are the better part of the town. Not judged one by one here.
- **Grosnez Castle**: a gateway and low ruined walls on the north-west point, seen from close to only. Its arch would be a small piece.
- **Icho Tower**: a Martello on an islet 2 km off the south-east; no outline was found in the project's extract.
- **La Hougue Bie, the parish churches, the windmills of St Mary and St Peter, St Ouen's Manor, Rozel Manor, Les Platons' masts**: inland or north, small from the air, or not on the way of a sortie.
- **L'Étacq and the tower at La Rocque** no longer stand; Flicquet has lost its head (Wikipedia, Coastal fortifications of Jersey).

## Sources

Wikipedia: Coastal fortifications of Jersey; Lewis Tower, Jersey; Victoria Tower, Jersey; La Corbière. Structurae: Jersey Airport Air Traffic Control Tower. States of Jersey historic environment records HE1917, HE1426, BR0348, MN0179, MN0265, MN0296, OU0085, OU0092 (HE1426 and BR0348 as quoted in `tools/castle_models.py`).
Photographs on Wikimedia Commons, looked at and not kept, traced or copied. Outlines: OpenStreetMap, as already in `assets/`.
