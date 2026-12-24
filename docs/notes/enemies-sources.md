# The enemies: rules, loading, and what is not done

Each aircraft's own figures are in `enemies-sources-<name>.md`. How they are made is in `enemies-method.md`.

## Rules of origin

No vertex, outline or pixel from any existing model, drawing or game, the present `tools/fleet_models.py` included. Shapes come from
published figures and, where said, by eye. Markings are drawn by code: the national star and a made-up number, no unit's badge. Lettering is
the font that comes with Pillow. `tools/test_enemies.mjs` also fails if the new corners sit on those of the model being replaced.

## Loading

`assets/enemies/<name>.json` and `.bin` are the packed library's version 3, so `Library`, `buildMaterials` and `buildGeometries` in
`src/loader.js` read them, as the test does. Copy the `geometries`, `materials`, `pivots` and `manifest.assets` over the main library's. **`<name>` itself is not an asset
any more**: `levels` lists the parts of each level, all to be hung on one group, each at its pivot's point if it has one.

The page would have to add:

- **Textures.** They are looked for in `textures/` as `.jpg` or `.png`; these are `.webp` in `assets/enemies/`. `<name>_colour`, `_normal` and `_orm` have a
  `_half` for phones. `_colour`, `_scorched`, `_glow` and `_scorched_glow` are sRGB, the rest linear.
- **Light.** The loader reads none of `emissive`, `emissiveMap`, `emissiveIntensity`. Without them the lamps and the jet pipe are dark. The strengths suit the
  preview and want a look under the page's own tone mapping and bloom.
- **Glass.** The loader does not read `opacity` or `transparent` either: set them, with `depthWrite` off. Without them the canopy is solid.
- **Shading.** Small parts carry theirs in vertex colour, which the loader already turns on when a part has it.
- **Rain.** `_orm_wet` in place of `_orm`: the same but for the roughness.
- **Burning.** `scorched` in the manifest holds the changes to each material. Clone the materials for the aircraft that was hit, or every one of its kind burns.
  Fade by swapping under the first fireball, or by mixing the two sheets.
- **Breaking.** A part in `parts` with `away` can leave: take it off the group, give it the aircraft's speed plus `away` times a few metres a second, and tumble it
  about its pivot. Its inner face and the one it leaves are there already. `attachments.fires` are points to burn from. The far level does not come apart, so an aircraft that is hit should be near or middle.
- **Blades.** Show the parts marked `still` or those marked `spin`, never both.

## Not in this round: the practice ship and the range vehicles

These are 942 triangles (`practice_ship`), 552 (`target`), 588 (`bowser`) and 244 (`gpu_cart`), in flat colours. What each needs:

- **The practice ship.** The hit camera holds on it longest, since it does not fall. A lofted hull with sheer and flare in place of flat sides; plating, weld lines
  and rust streaks below the scuppers; a wet band and weed at the waterline; hatch covers, derricks, rails, a lit bridge with an inside. Broken: a holed side, the bridge fallen
  in, and a hull in two pieces with torn faces, so that it can settle by the stern. A list and sinking belong to the page.
- **The range vehicles.** One truck body and one armoured hull would serve, each with a wheel or track set, dust and faded paint, glass with an inside. Broken: a
  scorched shell with the doors, bonnet or turret as parts. `target_hulk` stands in for that now, at 252 triangles.
- The same tools serve: `body`, `box`, `tear`, the flat finishes and the scorched set. New are a waterline or ground stain, and streaks that run down, since
  `Canvas` has the air running aft.
