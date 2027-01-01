# Clearing the phone's cockpit

Charles, 1 January 2027, on the in-flight SINGLE/SALVO switch: "The switch is bette than what you had but maybe those buttons all need an update to clean uk as they're slowly filling the screen".
He likes the switch being in the cockpit, and its backlit look. What is wrong is the sum: a throttle panel, three weapon caps, a fourth box for the switch, three labels, the name and the readouts, each added for a good reason and never weighed together.

The thesis in `docs/DESIGN.md` already decides it: the image is the product and nothing on screen competes with the frame. This is the touch layer of the rebuilt page (`rebuild/game/index.html`, `body.touch`). The desktop, the older page's look and the game itself do not change.

## Rules for every direction

- Everything a thumb can do now it can still do, in the same place on the screen from first to last. Nothing moves, grows or jumps under a thumb. What changes is how much is drawn.
- Every target stays at least 44 by 44 CSS px, whatever is drawn in it, and no two touch areas overlap.
- SINGLE/SALVO stays in flight and stays lit, but stops being a fourth box. A tap on it never fires, and a press on BRIMSTONE never changes it.
- At ENTER the controls are as plain as they are now, so a new player sees what there is. They clear once the aircraft is away, by the same rule and over the same fade as MUTE, RECENTRE and PAUSE do now. That is his own idea (30 December), carried to the rest.
- A control speaks up again when it has something to say: pressed, locked, a missile to follow (`HOLD`), reloading, empty, reheat lit. States keep their present colours and words.
- RANGE, the name at top left, goes with the same fade. MUTE goes too if the pause screen has a sound control; if it does not, leave MUTE where it is and say so.
- Text over the sky keeps its halo and passes `python tools/contrast.py` over bright cloud and dark land.
- Less is drawn per frame, never more: no new blur, no new layer that is painted every frame, no write to the page when nothing changed. What a cap wears for the first time in flight must already be in `rehearseScreens` (see the gotcha on first launches in `CLAUDE.md`).
- Reduced motion cuts instead of fading; reduced transparency and no `backdrop-filter` keep their fallbacks. Labels for a screen reader stay.
- No new words, icons, circles, pills, taglines or hints. Nothing explains the change.

## Three directions

- **A, bare.** After take-off the glass goes and only the instruments are left: the throttle is its slot and lever, each weapon is its name and its count standing on the view. Glass comes back only behind a control that is pressed or has something to say. SINGLE/SALVO is one lit word by BRIMSTONE's count.
- **B, one strip a side.** One narrow piece of glass down each edge, the same width, the same top and foot: throttle on the left, weapons on the right, hairline gaps between three cells and no separate boxes. SINGLE/SALVO is a lit two-part edge inside BRIMSTONE's cell. Like the side consoles of a cockpit.
- **C, what matters now.** The weapon that can do something (a target boxed, a target in the seeker, a lock, a missile to follow) has its full cap; the others stand back to a small name and count in their own places. The gun is small until it is held. The throttle thins to its slot until a thumb is on it. Where two weapons can do something, both have their caps.

A direction may borrow from another where it is plainly better, and says so.

## What each one hands over

A working version on its own branch, and pictures of it in the real game at 844 by 390 with the notch on the left and 667 by 375, in these six moments: just after ENTER; clear of the airfield with nothing ahead; targets boxed with SALVO lit; SINGLE lit; a missile in the air with `HOLD`; the throttle under a thumb with reheat lit. And one number for each size: the share of the picture covered by what the controls draw (glass, slot and caps, not the letters), clear of the airfield, before and after.

Charles picks by eye. The full checks run on the one he picks, not on all three.
