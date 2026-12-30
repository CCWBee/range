# Sources for the shared town data

## Used

| What | From | Licence | Where it goes |
|---|---|---|---|
| Roads, buildings, land outlines, piers, lamps, seamarks, masts, parish outlines | OpenStreetMap, the island extract already in the project | ODbL 1.0: credit "© OpenStreetMap contributors"; a published database made from it stays under the ODbL | `extract.json.gz`, and through it every other file |
| Ground heights | The game's own `terrainHeight` and drawn meshes | The game's own | Heights in every table |
| Character areas and ordinary storey ranges | St Helier Urban Character Appraisal, October 2005, prepared for the States of Jersey (gov.je) | Read for facts; no text, map or picture copied | `districts.json` |
| Heights of the tallest buildings | "List of tallest buildings and structures in Jersey", Wikipedia, read 22 December 2026 | Facts only | `districts.json` (`tall`), `landmarks.json` (`size`) |
| St Thomas' Church, about 196 ft: tower 111 ft and spire 85 ft | Search summaries naming the island's historic environment listing and the local press; the pages themselves were not opened | Facts only | `landmarks.json` |
| Second reading of the lighthouse rhythms | "Lighthouses of Jersey", The Lighthouse Directory, revised 24 January 2026 | Facts only | `secondSourceAgrees` in `sealights.json` |

The mapped seamarks quote a 2011 light list, so every light is marked `needsCurrentList`. None of this is for navigation.

## Made up, with a reason

- Every lamp except the 18 mapped ones: placed by rule, brightness and colour by road class. The mix of sodium and white lamps is an estimate.
- Shares of lit rooms, pane strengths, room colours; roof and wall shares by district; which buildings are offices or shops where the map does not say.
- Traffic: speeds and the ratio of flow between road classes.
- The tunnel under Fort Regent (map way 112342623): the road's height through it and the look of its two mouths. Its length, width, height and lining are from two written accounts of its opening in 1970. No photograph of a mouth was found.
- Boats: sizes, kinds and which berths are empty. Pontoon lines are mapped. Rows of moorings are not.
- Landmark parts without a published size, marked "estimate" in `landmarks.json`. No outside model, picture or texture was used.

## Would help, not fetched

Nothing below was downloaded, and none of the sizes or licences has been checked.

| What | Why | Likely source | Size | Licence |
|---|---|---|---|---|
| Current list of lights for the Channel Islands | Settles 49 rhythms, 27 of them with assumed flash lengths, and heights and sectors | Admiralty list of lights, or another nation's list if it covers Jersey | A few pages would do | Admiralty: paid and copyright. Others not checked |
| Lidar surface and ground models of the island | Real eaves and ridge heights in place of storeys times a height; the quays | Government of Jersey, on request | Not checked | Not checked |
| Street light inventory | Real lamp places, types and part-night switching | Government of Jersey, on request | Not checked | Not checked |
| Traffic counts by road | Real flow in place of class ratios | Government of Jersey, on request | Not checked | Not checked |
| Berth plans of the marinas | Real berth sizes | Ports of Jersey, by permission | Not checked | Not checked |
