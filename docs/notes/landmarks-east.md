# Landmarks, the eastern half

Built from `docs/notes/landmarks-survey.md`, list B, with the kit in `tools/landmarks`, and rebuilt on 26 December from photographs to `docs/specs/2026-12-26-landmarks-likeness.md`. What each place is measured against, and what still differs, is its page in `docs/notes/likeness/`. One module a place in `tools/landmarks/sites/east_*.py`, helpers in
`_east_shared.py`, the pack in `rebuild/picture/data/landmarks_east*`. Everything here that is not called a source is the building agent's working choice, open to change.

## What stands where

| Site | Module | Stands in for |
|---|---|---|
| Elizabeth Castle, the Hermitage and its breakwater | `east_elizabeth` | 19 houses, `landmark_1` |
| Fort Regent | `east_regent` | 6 houses, `landmark_5` |
| Fort Regent tunnel, harbour end and Green Street end | `east_tunnel` | none |
| Mont Orgueil, Gorey Pier, Gorey quay | `east_orgueil` | 9 houses under the castle, 2 on the pier, the 13 of the quay's row, `landmark_2` |
| St Catherine's Breakwater | `east_breakwater` | nothing was drawn; `landmark_6` |
| Archirondel Tower, Seymour Tower | `east_seatowers` | a house each |
| Fort Henry and eight round towers | `east_towers` | a house each, `landmark_4` |

Sources and estimates are in each module and in the pack's head. No published height was found for Elizabeth Castle, Fort Regent or Mont Orgueil: theirs are estimates from photographs.

## Working choices

- **Levels.** Near is drawn in full. The middle and far levels are plainer, because a phone has only those two and 260 KB for all of them.
  So on a phone the embrasures and most dark windows are missing at any distance, and Mont Orgueil's battlements are large single blocks; lit windows, floodlights, chimneys, paint and outlines are there.
- **Weight.** `thrift()` drops the surface coordinates of rock, metal and glass and rounds those of grass, which about halves what these shapes weigh. The page's material uses none for rock.
- **Crags.** Mont Orgueil and the castle's keep stand on their own rock, as the drawn ground is far too low there. Elsewhere rock is only as wide as the footing.
- **The breakwater's lamps.** The survey says its lamps are already drawn. They are not: the lamp table has none there, and the ones it means are Gorey Pier's. The photographs show one tall post by the root and no row along the wall, so the site brings that one.
- **The breakwater's root.** The phone had some 40 m of open water, 5 to 10 m deep, between the arm and the headland, and so had the desktop from beyond 2.5 km: the neck between them is about 20 m wide and their squares are 39 m. Close to on the desktop the neck was there, but the arm began on it as an open
  shell, up to 1.3 m over the ground, with its sea wall ending in the water and a bank of rock coming through the slip. The neck is now part of the site: the car park at 3.5 m with the shore road's loop and the aisle on the map's lines, a sea wall from the hill to the walk's parapet, a wall on the mapped shore to the bay, and the slip
  on its mapped road. Its floor is laid wherever the ground of a level that sees it is lower, so it runs in under the hill on all of them. The bank was taken out of the ground (`LEAD` in `tools/picture_sites.py`). `tools/test_landmarks.mjs` walks three ways ashore and down the slip on each level's own triangles;
  `--data DIR --land DIR` runs it on an earlier pack and ground, and `--trace` prints where.
- **The lights at the two heads** are the page's own, from `rebuild/shared/town/sealights.json`: the breakwater's mast and Gorey's low frame stand at the charted places and carry no lamp of their own.
- **Its length** is the map's 709 m, not the 2,665 ft in print.
- **Floodlights** stand 3 m clear of the rock round them, and the three over Mont Orgueil's bare crag 5.5 m, as the phone's rock is coarser. Nearer, one burns a patch of rock white and leaves the wall above it dark. The two on the seaward side stand 20 m and more off the crag for the same reason.
- **Painted stone** is given the `render` surface: `ashlar` draws dark joints through the white and it reads as grey stone at dusk.
- **Grouville's towers** have houses built against them in life. Only the stand-in on each tower's own outline is cleared.

## After the shore changes

Every site is set on the drawn ground. When `rebuild/picture/land` changes, run `python tools/landmarks/build.py east` and `node tools/test_landmarks.mjs`, then look again at Elizabeth Castle,
Gorey Pier and quay, and the breakwater, whose feet are in the tide.

## Faults known

- On a phone, embrasures and most dark windows are missing, as above. The phone pack is 210 KB of 260, and the desktop's 664 of 900.
- Fort Regent's wall shows about 9 m where life shows about 7, because the drawn hill rounds off at the mapped edge; its bare rock on the town side is broken by drawn ground in the middle.
- The Hermitage's rock is less steep than in the near photograph, and its height is uncertain.
- Gorey quay's row climbs northwards with the drawn ground; in life the quay in front is level. The page's red light at the pier head burns inside the lattice, not on top of it.
- St Catherine's Tower stands on ground that falls about 2 m across it, so it looks taller from the sea than from the land.
- `towers.py` draws its full-sided near drum at the far level; these modules work round it.

## Cost

`node tools/landmarks/time.mjs` draws fixed views with the landmarks shown and hidden by turns, in one page. One run, on an Intel Iris Xe at 1920 x 1080 (median ms, with and without):
Elizabeth Castle close by 103.9 and 97.6, Mont Orgueil 73.2 and 70.8, Fort Regent 93.3 and 84.6. The page lost its graphics context after the third view, so the two later rows are void.
Hiding them does not bring back the houses they replace. The figures that count, on the GTX 1660 against the page before the landmarks, are in `rebuild/picture/PLAN.md`, "The three notes joined".
