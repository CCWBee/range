# Tu-95MS: sources

`tools/enemy_tu95.py`. The variant is the MS throughout: solid nose over a deep radome, refuelling probe, raised flight deck, one gun position in the
tail. Pages were read as text on 24 December 2026. **No photograph was looked at or measured**: no browser was connected on any of three checks.

## Published

| Figure | Value | Source |
|---|---|---|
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
most do not say whether the probe is counted. Here 49.13 m runs from the tip of the probe to the gun muzzles, and the body alone is about 45.5 m.

## Worked out

The wing's mean chord from the area and span. The root, kink and tip chords (9.0, 7.30, 2.63 m) are by eye within that, and give 288 m². The model
measures 49.132 m by 50.04 m at every level.

## By eye

Everything else: where the wing, engines and tail sit along the body, how far out the engines are (6.275 and 12.80 m), nacelle, nose, radome and flight deck
shapes, fin height, tailplane span (14.78 m), thicknesses, droop, blade shape and pitch, jet pipes, fences' places, windows, aerials, blisters, every panel and
door, colours, wear, and where it breaks. The number 204 is made up; three figures, so that it is no real aircraft's two.

## What a page needs to know

- **Propellers.** Each engine has a `prop_` part, both sets of blades at rest, and a `blur_` part, two thin discs. Show one or the other. The spinner stays with the engine.
  `src/engagement.js` hangs eight `bear_prop` assets on the present model at other places; they go when this one comes in.
- **Carried parts.** `attachments.carried` names the part each propeller goes with when an engine or outer wing comes away. Hang it on that part.
- **Breaks.** Both outer wings (each with its outer engine), the tail, and both inner engines. One or two of these at a time looks more likely than all five.
- **Size check.** `tools/test_models.mjs` holds the present Tu-95 to 45.5 to 48.5 m long; this one is 49.13 m with its probe and guns.
- **Fires.** `attachments.fires` lists the two inner engines, the two wing breaks and the tail break. `attachments.exhausts` has the eight jet pipes.
- **Shared texels.** Both wings, tailplanes, nacelles and sides of the fin share one chart each, so a scar painted on one side shows on both.

## What it weighs

| Level | Triangles | Draws listed | Draws at once |
|---|---|---|---|
| near | 59,026 | 18 | 14 |
| middle | 12,610 | 18 | 14 |
| far | 1,462 | 1 | 1 |

`tu95.bin` is 1.55 MB and the textures 1.24 MB for all sets, 0.67 MB of that the dry desktop set. The sheet is 3072 square, not 2048 as on the MiG-15, at
67 texels to the metre; the half set for phones is 1536 square.

## What still looks wrong, worst first

1. No comparison with a photograph, so proportions that are off by eye have not been caught. The nose and radome are the likeliest.
2. Nothing has been seen under the game's own light or fog.
3. The windows are painted: dark glass with no crew behind it.
4. Closer than about 10 m the skin is soft.
5. The scorched skin is paint only, and reads blotched toward the wing tips and nose.
6. The propeller disc is one flat strength from hub to tip, and the far level has no propellers.
7. The body is an empty tube where the tail has gone.
