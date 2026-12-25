# Landmarks, the eastern half

Built from `docs/notes/landmarks-survey.md`, list B, with the kit in `tools/landmarks`. One module a place in `tools/landmarks/sites/east_*.py`, helpers in
`_east_shared.py`, the pack in `rebuild/picture/data/landmarks_east*`. Everything here that is not called a source is the building agent's working choice, open to change.

## What stands where

| Site | Module | Stands in for |
|---|---|---|
| Elizabeth Castle, the Hermitage and its breakwater | `east_elizabeth` | 19 houses, `landmark_1` |
| Fort Regent | `east_regent` | 6 houses, `landmark_5` |
| Mont Orgueil, Gorey Pier | `east_orgueil` | 8 houses, `landmark_2`; the row at the pier's root stays |
| St Catherine's Breakwater | `east_breakwater` | nothing was drawn; `landmark_6` |
| Archirondel Tower, Seymour Tower | `east_seatowers` | a house each |
| Fort Henry and eight round towers | `east_towers` | a house each, `landmark_4` |

Sources and estimates are in each module and in the pack's head. No published height was found for Elizabeth Castle, Fort Regent or Mont Orgueil: theirs are estimates from photographs.

## Working choices

- **Levels.** Near is drawn in full. The middle and far levels share one plain shape (`AWAY`), because a phone has only those two and 170 KB for all of them.
  So on a phone the battlements of Mont Orgueil, the embrasures and most dark windows are missing at any distance; lit windows, floodlights, chimneys, paint and outlines are there.
- **Weight.** `thrift()` drops the surface coordinates of rock, metal and glass and rounds those of grass, which about halves what these shapes weigh. The page's material uses none for rock.
- **Crags.** Mont Orgueil and the castle's keep stand on their own rock, as the drawn ground is far too low there. Elsewhere rock is only as wide as the footing.
- **The breakwater's lamps.** The survey says its lamps are already drawn. They are not: the lamp table has none there, and the ones it means are Gorey Pier's. The breakwater brings its own.
- **Its length** is the map's 709 m, not the 2,665 ft in print.
- **Grouville's towers** have houses built against them in life. Only the stand-in on each tower's own outline is cleared.

## After the shore changes

Every site is set on the drawn ground. When `rebuild/picture/land` changes, run `python tools/landmarks/build.py east` and `node tools/test_landmarks.mjs`, then look again at Elizabeth Castle,
Gorey Pier and the breakwater, whose feet are in the tide.

## Faults known

