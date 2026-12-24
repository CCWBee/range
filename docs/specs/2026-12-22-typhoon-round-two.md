# Typhoon, round two: paint and the parts that look wrong

The model of `2026-12-22-typhoon-from-scratch.md` is built and its checks pass. A reader who was not told what it was
named it from the chase view (Eurofighter Typhoon, single seat, 97 and 99 out of 100). This round is about how it looks.
Everything in the first spec still holds, its rules of origin above all: nothing from the present jet, its atlas, or any
downloaded model or drawing.

## What is wrong, worst first

1. **Lit nozzles.** From the chase view the reheat reads as a flat orange disc capping each nozzle, with no depth
   (`chase-turn.jpg`, `chase-24m.jpg`). Want: a dark petal lip, a bright core deep in the pipe, falling off along the
   liner, the flame holder seen against it. The pipe's plain rings go. Check dry, half and full reheat.
2. **Paint.** Pale, even and plastic beside the present jet, which has more character from behind. Want: real tonal
   range between panels, soot and heat staining ahead of the nozzles, streaks behind hinges, vents and fasteners,
   walkway wear, a darker spine and leading edges where photographs show them, and roughness that varies with them.
   It stays a grey service jet, not a wreck. Panel lines break and vary in weight instead of being ruled.
3. **The seam between rear fuselage and engine shrouds.** Its scalloped edge reads as broken geometry. Give it a
   clean, explained edge, and close the plain black gap under each shroud.
4. **Pylons.** Deep slabs. Take their depth and shape from photographs. The stores move up with them, so give the
   new store positions in the manifest and the notes table, and keep the gear and ground clearances.
5. **Main gear doors.** They hang like curled sheets. Give them thickness, an inner face with ribs and flatter shape,
   still flush when shut and clear of the wheels through the whole travel. Give the wells some structure, so that they
   do not read as black holes.
6. **Blending.** Fin-root intake, side fairings and tail fairing look like capsules pushed into the body. Add fillets.
7. **Canopy.** Check its height and its highest point in profile against at least three photographs from the side, and
   correct it if it stands too tall. Say what was measured either way.
8. **Control gaps.** Black slots of one width. Narrow them, and shade them as gaps rather than drawn lines.
9. **Wingtip pods.** Check left against right in photographs; model any difference that is really there.

## Markings

Build the atlas with a switch: with and without the national markings (roundel and fin flash). Ship both sets of
colour textures, or one overlay, whichever is smaller, and record the sizes. Which one is published is not decided
here. The serial stays an unused one, on purpose.

## Limits

Hero 62,000 triangles with a full load, middle 19,600, far 2,400. Textures no larger in total than 1.3 times the
present set, markings variant included. Only `assets/typhoon/`, `tools/typhoon_*`, `tools/test_typhoon.*`, the notes,
and the matching lines of `CLAUDE.md` and `STATE.md` change.

## Done when

- Every check in `tools/test_typhoon.mjs` and `tools/test_typhoon.py --prove` passes, with a new check for each
  geometric fault above, shown failing on the present build (`1534ee8`).
- The sheets are redrawn, with a before and after sheet of the chase view, the turn, the nozzles lit and dry, the side
  and the gear down.
- The builder has looked at every sheet at full size and lists what is still weak, worst first.
