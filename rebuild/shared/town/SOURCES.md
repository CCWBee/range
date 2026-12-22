# Sources for the shared town data

## Used

| What | From | Licence | Where it goes |
|---|---|---|---|
| Roads, buildings, land outlines, piers, lamps, seamarks, masts, parish outlines | OpenStreetMap, the island extract already in the project | ODbL 1.0: credit "© OpenStreetMap contributors"; a published database made from it stays under the ODbL | `extract.json.gz`, and through it every other file |
| Ground heights | The game's own `terrainHeight` and drawn meshes | The game's own | Heights in every table |
| Character areas and ordinary storey ranges | St Helier Urban Character Appraisal, October 2005, prepared for the States of Jersey (gov.je) | Read for facts; no text, map or picture copied | `districts.json` |
| Heights of the tallest buildings | "List of tallest buildings and structures in Jersey", Wikipedia, read 22 December 2026 | Facts only | `districts.json` (`tall`), `landmarks.json` (`size`) |
| St Thomas' Church, tower 111 ft and spire 85 ft | The parish's published history | Facts only | `landmarks.json` |
| Second reading of the lighthouse rhythms | "Lighthouses of Jersey", The Lighthouse Directory, revised 24 January 2026 | Facts only | `secondSourceAgrees` in `sealights.json` |

The mapped seamarks quote a 2011 light list, so every light is marked `needsCurrentList`. None of this is for navigation.

## Made up, with a reason

- Every lamp except the 18 mapped ones: placed by rule, brightness and colour by road class. The mix of sodium and white lamps is an estimate.
- Shares of lit rooms, pane strengths, room colours; roof and wall shares by district; which buildings are offices or shops where the map does not say.
- Traffic: speeds and the ratio of flow between road classes.
- Boats: sizes, kinds and which berths are empty. Pontoon lines are mapped. Rows of moorings are not.
- Landmark parts without a published size, marked "estimate" in `landmarks.json`. No outside model, picture or texture was used.

## Would help, not fetched

Nothing below was downloaded. Sizes and terms were not checked unless stated, and each needs a look at its licence first.

| What | Why | Likely source |
|---|---|---|
| Current list of lights for the Channel Islands | Settles 49 rhythms, 27 of them with assumed flash lengths, and heights and sectors | Admiralty list of lights volume A (paid, copyright; facts could be read by hand); a national list free to the public, if it covers Jersey |
| Lidar surface and ground models of the island | Real eaves and ridge heights in place of storeys times a height; the quays | States of Jersey, on request |
| Street light inventory | Real lamp places, types and part-night switching | Government of Jersey, on request |
| Traffic counts by road | Real flow in place of class ratios | Government of Jersey, on request |
| Berth plans of the marinas | Real berth sizes | Ports of Jersey, by permission |
