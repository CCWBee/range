# The west's landmarks

25 December 2026, branch `notes/landmarks`; most of it rebuilt on 26 December from photographs, branch `notes/likeness`, to `docs/specs/2026-12-26-landmarks-likeness.md`. What each place is measured against, and what still differs, is its page in `docs/notes/likeness/`. Part 3 of `docs/specs/2026-12-25-first-flight-notes.md`, the west and south coast and the airport. One module a landmark in `tools/landmarks/sites/`, pieces they share in `_west.py`.
Sources and estimates for each are in its module and in `rebuild/picture/data/landmarks_west.json`. Photographs on Wikimedia Commons were looked at in a browser and not kept, traced or copied.

## What stands now

| Landmark | Module | What it is made of |
|---|---|---|
| St Aubin's Fort | `st_aubins_fort.py` | walls on the mapped outline, a keep flat to the harbour and round to the sea with a notched head, a slit bastion, casemates, ivy, the wall to the gate, the slip, boats, the quay and the pier with its hut and lattice light |
| Control tower | `control_tower.py` | pale shaft, dark clad head in rows, dim cab of sixteen panes, the building at its foot |
| La Rocco Tower | `la_rocco.py` | oval battery on the mapped line with a gateway and steps, tower with a spreading foot, four boxes on brackets, cut loops and an outside stair, dark rock at both ends |
| First, Beaumont, St Brelade's, Ouaisné towers | `bay_towers.py` | `coast_tower` with boxes on arches and two rows of loops, each with its own marks: brick and filled loops, dark red stone, a glazed opening with a rail and flag, painted hoops to seaward |
| Kempt and Lewis towers | `martellos.py` | low plain drums; Lewis with red shutters, an open stair and its garage, Kempt with a flagpole |
| La Tour de Vinde, MP1 | `noirmont.py` | black and white tower with its platform and light, on its rock; concrete watch tower with four slits and a lower rounded block behind |
| St Aubin's Harbour | `aubin_harbour.py` | the two granite piers on their mapped lines, level decks, a parapet to the weather side, timber fenders |
| Portelet Tower | `portelet.py` | a squat tower on a humped islet: turf on the crown breaking into jointed rock, with a low tail to the west |
| La Corbière lighthouse, causeway, keepers' house | `corbiere.py` | white tower on its drum and plinth, with its rooms, stair, hut and jointed crags; the causeway and its slip; the house at its landward end. The lens has the sea light of `lights.js` in it |
| La Corbière watch tower (MP2) | `mp2.py` | concrete drum with five slits to seaward, a wide glazed room, a cage of ladders, the block and shed |
| Noirmont, Kempt, Lewis and La Corbière bunkers | `bunkers.py` | low concrete roofs on 23 mapped outlines that the town had as houses of two storeys |
| St Brelade's Church | `st_brelade_church.py` | twin roofs, saddleback tower, stair turret, porch, the Fishermen's Chapel beside it |

## Where this differs from the survey, after looking at photographs

- **The keep of St Aubin's Fort is flat to the harbour and round to the sea.** The survey had it round and the first rebuild had it square: each had seen one side. The barracks in the first rebuild were invented and are gone.
- **La Rocco's tower stands near the middle of its battery**, and the battery is about three and a half times as wide, not four and off centre.
- **Ouaisné's tower is a painted seamark**: red, white, red, white from a quarter of its height up, on the half that looks to sea.
- **The control tower had been drawn 24 m from its place.** The page put it at (370, -1175); the map, and the published game, have it at (363.7, -1198.6). The two "stray houses" were the map's own footprints of the tower and its building. It stands on them now.

## Working choices, open to change

- The tower was taken out of `kit.*` and `buildAirfield`, and made again from the landmarks' own surfaces. That takes 28 KB unpacked off both levels.
- La Rocco's heights are fixed above the sea and do not follow the ground, as `notes/bays` changes the ground under it from 11 m of water to a low rock.
- No floodlights in the west: nothing found says that any of these are lit. The lit windows, the lamps on the pier and the cab's light are estimates.
- The mapped bunkers round the four watch towers were not asked for. Beside the new towers each stood as a two-storey house, so they are plain low roofs now, and the houses on four open gun pits are gone with nothing in their place; the guns and cupolas on Noirmont are left out, as the brief says, and so is the churchyard wall at St Brelade's.

## For whoever joins

- The west's phone file is 258 KB of 260, so it is nearly full: anything of size added needs something taken out. The lighthouse is the heaviest thing in it. The middle step of 4.9 in `rocks()` of `corbiere.py` sets most of that, and coarser blocks show for it.
- `kit.py` changed in one place, for both sides: a `lantern` shape now glows by itself. Before, it was drawn black. The east's breakwater lamps gain by it when that pack is built again.
- `towers.py` changed in one place, for both sides: the brackets under a round tower's boxes are drawn close to only.
- Done at the join: both packs were built again on the bays' ground, and the view of every site was looked at there.
- `kit.bin` and `kit.json` were written by `python tools/picture_kit.py . OUT --models`; `notes/bays` changed that script in another place, and the two changes do not touch.
- The weapon camera's older grid still holds the control tower's roof, at the same place and height as the new one.

## Checked

- `node tools/test_flight.mjs` passes on the tree submitted at 78d4ddc. `tools/qa_game.mjs` passes on the desktop level at b466f76 and on the phone level at 78d4ddc; between the two only the bunkers changed.
- The phone's `qa_game` fails on a machine with integrated graphics: the pretended thumb runs the aircraft off the runway. It fails there the same way without the landmarks, on `notes/bays`.
- GTX 1660, 1920 x 1080, the landing view held for 300 frames, three rounds with the landmarks shown and hidden by turns: median 12.5 and 12.4 ms, 95th percentile 13.1 to 13.2 and 13.0 to 13.1. `node tools/picture_shots.mjs --parts landing --landmarks --pairs 3` runs it again. The phone level at 1266 x 585, the same way: median 7.1 to 7.2 and 7.0 to 7.1 ms, 95th percentile 9.9 and 9.8 to 10.0.
- The whole page against 77ab226 is timed in `rebuild/picture/PLAN.md`, "The three notes joined".
- These figures are from before the rebuild of 26 December. Its own are in `rebuild/picture/PLAN.md`, "The landmarks' likeness".
