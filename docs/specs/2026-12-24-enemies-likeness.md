# Enemies: likeness against photographs

The three aircraft in `assets/enemies/` were shaped from published figures and by eye. No photograph was
looked at. This pass compares each with photographs and corrects the shape.

## Method

1. In the connected browser, look at one near-square-on side view, one front or plan view and one
   three-quarter view of the exact variant (MiG-15bis, Tu-95MS, Mi-24V). Wikimedia Commons works; its
   categories are better than its search. Look at them on the page. Do not download or save a photograph,
   do not put one in the repository, and do not trace one: take ratios and write them down.
2. Draw ours from the same angle with `tools/enemy_sheet.py` and take the same ratios.
3. Correct what differs by more than about 5 per cent of the part, allowing for perspective, and what a
   person who knows the type would notice. Published length, span and areas still hold.
4. Keep the budgets, the byte-for-byte rebuild, the break parts and every check.

## What to measure

- MiG-15: fin chord at root, middle and tip, where its leading edge meets the spine, fin height, tailplane
  height on the fin and its sweep, canopy length and height, body depth along its length, nose lip, wing
  place. The lead's own look: photographs show a much broader fin that starts further forward.
- Tu-95MS: nose and radome depth, flight deck step, where the wing and each engine stand along the body,
  nacelle length, spinner and propeller size, fin shape and fillet, tail gun position.
- Mi-24V: height and length of both canopies and the step between them, nose and chin, engine intakes,
  mast height, stub wing droop, boom depth, fin sweep and chord, tail rotor place and side.

## Record

Each aircraft first got a note of its own, since folded into its section of `docs/notes/enemies-sources.md`: a table of ratio, photograph figure, ours before,
ours after, and the page address of each photograph used. The three are written by different agents, so
nobody edits `enemies-sources.md` until the last step, which folds the results in.
