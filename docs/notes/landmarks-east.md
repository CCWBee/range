# Landmarks, the eastern half

Built from `docs/notes/landmarks-survey.md`, list B, with the kit in `tools/landmarks`. One module a place in `tools/landmarks/sites/east_*.py`, helpers in
`_east_shared.py`, the pack in `rebuild/picture/data/landmarks_east*`. Everything here that is not called a source is the building agent's working choice, open to change.

## What stands where

| Site | Module | Stands in for |
|---|---|---|
| Elizabeth Castle, the Hermitage and its breakwater | `east_elizabeth` | 19 houses, `landmark_1` |
| Fort Regent | `east_regent` | 6 houses, `landmark_5` |
| Mont Orgueil, Gorey Pier, Gorey quay | `east_orgueil` | 9 houses under the castle, 2 on the pier, the 13 of the quay's row, `landmark_2` |
| St Catherine's Breakwater | `east_breakwater` | nothing was drawn; `landmark_6` |
| Archirondel Tower, Seymour Tower | `east_seatowers` | a house each |
| Fort Henry and eight round towers | `east_towers` | a house each, `landmark_4` |

Sources and estimates are in each module and in the pack's head. No published height was found for Elizabeth Castle, Fort Regent or Mont Orgueil: theirs are estimates from photographs.

## Working choices

- **Levels.** Near is drawn in full. The middle and far levels share one plain shape (`AWAY`), because a phone has only those two and 170 KB for all of them.
  So on a phone the embrasures and most dark windows are missing at any distance, and Mont Orgueil's battlements are large single blocks (`teeth()`); lit windows, floodlights, chimneys, paint and outlines are there.
- **Weight.** `thrift()` drops the surface coordinates of rock, metal and glass and rounds those of grass, which about halves what these shapes weigh. The page's material uses none for rock.
- **Crags.** Mont Orgueil and the castle's keep stand on their own rock, as the drawn ground is far too low there. Elsewhere rock is only as wide as the footing.
- **The breakwater's lamps.** The survey says its lamps are already drawn. They are not: the lamp table has none there, and the ones it means are Gorey Pier's. The photographs show one tall post by the root and no row along the wall, so the site brings that one.
- **The lights at the two heads** are the page's own, from `rebuild/shared/town/sealights.json`: the breakwater's mast and Gorey's low frame stand at the charted places and carry no lamp of their own.
- **Its length** is the map's 709 m, not the 2,665 ft in print.
- **Floodlights** stand 3 m clear of the rock round them. Nearer, one burns a patch of rock white and leaves the wall above it dark.
- **Painted stone** is given the `render` surface: `ashlar` draws dark joints through the white and it reads as grey stone at dusk.
- **Grouville's towers** have houses built against them in life. Only the stand-in on each tower's own outline is cleared.

## After the shore changes

Every site is set on the drawn ground. When `rebuild/picture/land` changes, run `python tools/landmarks/build.py east` and `node tools/test_landmarks.mjs`, then look again at Elizabeth Castle,
Gorey Pier and the breakwater, whose feet are in the tide.

## Faults known

- On a phone, embrasures and most dark windows are missing, as above. The phone pack is 169.8 KB of 170: a new middle or far shape needs another taken out.
- The drawn coast beside Archirondel Tower is a straight-edged wedge of grass with trees on it. It is the ground's own, so it is for the shore work.
- `towers.py` draws its full-sided near drum at the far level; these modules work round it.

## Cost

`node tools/landmarks/time.mjs` draws fixed views with the landmarks shown and hidden by turns, in one page. One run, on an Intel Iris Xe at 1920 x 1080 (median ms, with and without):
Elizabeth Castle close by 103.9 and 97.6, Mont Orgueil 73.2 and 70.8, Fort Regent 93.3 and 84.6. The page lost its graphics context after the third view, so the two later rows are void.
Hiding them does not bring back the houses they replace. The figures that count, on the GTX 1660 against the page before the landmarks, are in `rebuild/picture/PLAN.md`, "The three notes joined".
