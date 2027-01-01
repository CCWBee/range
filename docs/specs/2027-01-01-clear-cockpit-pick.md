# The cleared cockpit, as picked

Charles, 1 January 2027, shown the three directions of `2027-01-01-clear-cockpit.md` beside the present screen, with the advice to take A with C's SINGLE/SALVO: "Yeah that sounds good your suggestion tbh". This is that pick. The rules of the first spec all hold; where the two differ, this one wins.

Start from `feat/salvo` (`aad00e7`, the live build and its notes), merge `feat/clear-a` (`3f6a322`), and take the selector from `feat/clear-c` (`78011e3`).

## What he agreed to

1. **At ENTER** the controls look as they do in the live build, the selector's darker film and brighter unlit word (`b4b33d7`) included. They fade back once the aircraft is away (`body.aloft`), as A does.
2. **In flight, A.** The throttle is its slot and lever. Each weapon is its name and count at full size, as in A, not the 86 per cent of C. RANGE is gone. Glass is back at once behind a control that is pressed or has something to say.
3. **The selector shows both words, SINGLE over SALVO, at all times in flight**, the chosen one lit, the other in plain ink, with no glass behind them. A's one word goes, with its element and its rules. The words do not move: not when the glass fades, not under a thumb, not when the mode changes. So C's fading `padding` goes too: where the words stand at ENTER is where they stand aloft.
4. **A tap on a word chooses that word.** A tap on the lit one changes nothing. Today any tap flips the switch. F on a keyboard, D-pad left on a controller, and a click made without a pointer (a screen reader) still flip it.
5. **Full reheat does not bring the throttle's panel back.** The lit band in the slot and the lever say it. `REHEAT` or any other legend that A draws only on the glass must still be readable without it, or stay away while nobody is touching the lever. The panel comes back under a thumb, and for the brake as in A.

## The selector's touch area

Two halves of a 62 px cap are 31 px each, under the 44 px rule. Each word gets a touch area of at least 44 by 44 px by letting the area, not the drawing, run past the cap above and below (nothing else stands in that column; check it at 667 by 375, and with the phone turned either way). No touch area may overlap a neighbour's. The boundary between the two is the line between the words. The stage can be drawn turned a quarter against the page, so the half is read through `stage.point` and `stage.box` in `src/touch.js`, never from `clientY` alone.

`changeMode` in `src/main.js` keeps its guards. Choosing the mode already set does nothing at all: it does not clear the boxes and does not refresh the hint.

## Checks to add or change

- `tools/test_touch.mjs`: a tap on each half gives that mode, a tap on the lit half changes nothing, in both stage turns. Shown failing on the live build's code.
- `tools/qa_strike.mjs`, part `mode`: taps the word it wants rather than the cap's middle; also asserts that the two words' boxes are the same before and after the fade, a press and a change of mode, and that each touch area is at least 44 by 44.
- `tools/look_clear.mjs`: A's, kept, staging this version.

## Documents to put right in the same change

- `docs/DESIGN.md`: the touch paragraph A added, rewritten to what is built; the component rows for the panel, the switch cap and the selector.
- `CLAUDE.md:78`, `docs/notes/brimstone.md:51` and `docs/specs/2027-01-01-salvo.md:30` say SINGLE is on the pause screen. It is in the cockpit: beside BRIMSTONE on a phone, F on a keyboard, D-pad left on a controller.

## Not in this change

The desktop, the older page's look, anything about how the weapons or the aircraft behave, new words, new marks.
