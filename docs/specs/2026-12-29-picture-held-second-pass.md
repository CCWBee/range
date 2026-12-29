# The picture held to the phone: second pass

Three reviews of `2026-12-29-picture-held-to-the-phone.md` each closed their cases and found another in the same place,
because the hold is worked out from a page that may be half way through turning. This pass removes the cause. Where the two
documents differ, this one stands; bring the first into line in the same commit.

## 1. The hold is one of two, and the two belong to the screen

A screen has one shape at angle 0: a phone is upright there, some tablets are wide. That shape settles the only two holds
that can ever be right: 90 and 270 on a phone, 0 and 180 on a screen that is wide at angle 0. The pair is taken once, when
`allow()` first sees an angle and a size, and `hold` is always a member of it. Nothing that arrives half way can put the hold
anywhere else.

- **Taking the pair wrong.** The page may be turning as it loads. So the pair is changed only when the angle and the shape have
  disagreed with it for 2 s without a break, and the hold then goes to the nearer member of the new pair (by the last reading
  if there is one). Nothing else changes the pair. That replaces the reshaped rule and `RESHAPED`'s place in `settle`.
- **Which page is drawn on.** When the angle and the shape agree with the pair, the page is at its angle. When they do not, one
  is late, and the shape is always the truth about the shape: keep the last page angle that agreed if it has the shape now
  seen; else, on an upright phone page, take angle 0, and on a wide one take the hold itself. `turn = hold − that page`. It is
  worked out at once, without waiting 300 ms, and is odd or even as the shape demands in every frame.
- **Before any reading.** The hold starts as the page's own angle on a wide page and the pair's first member on an upright one.
  Until there is a reading it follows a wide page whose angle and shape agree, and keeps what it has on an upright one, flown or not.
  `flown` and the 300 ms timer should then have no purpose: take them out unless a case below needs them, and say which.
- `settle(up, now, level)` only ever chooses between the two members. The other is taken when the way up is within 60 degrees of
  end for end from `level`. That is the hold, so the 60 degrees are those it has now, unless the player has set another
  (section 2).

## 2. Tilt

- A frame retaken because the hold changed keeps the old frame's neutral pitch: only roll belongs to the hold.
- **Level is the player's, and the hold's only until the player says otherwise.** RECENTRE makes the pose it is pressed at level,
  and that may be far from the hold: an upright phone under a sideways picture, as the hint below offers. A phone turned end for
  end is then one turned so **from that level**, never merely near the other hold, or an ordinary bank turns the picture over.
  In flight that is within 45 degrees of level plus 180 for 1.5 s; paused, within 60. The hold changes and the player's level
  turns with it, by as much. On the start screen level is the hold's again, since ENTER takes a new frame. So a phone that was
  set level upright and is then turned to the picture is read as banked, until RECENTRE.
- A new sortie from a stop screen keeps the tilt frame, level and neutral pitch both: the pose of that moment, a crash or a
  phone on its way back, is not level. ENTER takes a new one.
- The first frame, when the phone was waited for (ENTER pressed on an upright phone), has no old pitch. The lean at the moment it
  arrives may be passing. Let it settle: take the neutral pitch again, once, when the lean has kept within 4 degrees for .5 s,
  or when the aircraft leaves the ground, whichever is first. Moving it must not jerk the aircraft. Only readings, in flight,
  say that a phone has kept still: a pause, or .25 s without a reading, starts the count again.
- A phone that never comes round to the picture (lying on one's side, or simply held upright) gets no frame, and today nothing
  says why the aircraft does not answer. After 2 s of flying without a frame for that reason, the hint line says
  `Turn the phone to match the picture, or press RECENTRE.` It goes when a frame is taken.
- The portrait lock note is armed only once a tilt frame has been taken in this sortie, so that turning the phone to the start
  picture does not use it up. One carried over from a stop screen counts once the phone has kept within 45 degrees of its level
  for .5 s of flight, since it may be on its way back. A new sortie forgets the page the last one saw.

## 3. The page stays still

- `resized()` does not refit the canvas when the picture's size and pixel ratio are what they were. A system turn must not
  clear the picture.
- Nothing on the touch layer may scroll, at any turn. iOS stops sending the tilt while a page scrolls. The console's
  "Ignored attempt to cancel a touchmove event with cancelable=false" in `upright-other` means that something did, or was about
  to: find what, against the code before this branch (`c3fa7f3`) as well, and stop it at the cause (`touch-action`, `overflow`,
  `overscroll-behavior`), not by hiding the warning.

## 4. One sweep instead of cases

`tools/test_stage.mjs` and `tools/test_touch.mjs` get a sweep that drives the real `stage` and `Touch` from a pretended phone (take
`out/review_hold.mjs`, `out/recheck2.mjs` and `out/recheck3.mjs`; they are not tracked, so bring in what is used). Time is
pretended, not waited for. Every combination of:

- phone or a screen wide at angle 0; starting upright, or wide on either side; both ways of turning; with readings and without
- the order of: new angle, new size, ENTER, first reading, pause, resume; gaps between them of 0, 60, 290, 310, 500, 1900 and 2500 ms
- a lean that stays, and one that dips and comes back while the phone turns

After each step and every frame: the hold is in the pair; the turn is odd exactly when the page is not the picture's shape;
no frame is lost in flight unless the phone was turned end for end; the up of the picture on the device moves only when the hold does.
At rest with the phone level: roll and pitch each read under 2 degrees, and with readings the picture's up is the phone's.
A new pair of holds is entered at the member nearer the last reading.

What an order of those words cannot say is played by script beside them: a crash with the phone banked and FLY AGAIN; RECENTRE on
an upright phone, banks either way, paused and not, and a turn end for end from there; a second sortie from the menu; readings
that stop once begun; a pause with the phone laid down; a load mid-turn with one reading.
Keep it under 20 s. Show it failing on the sources of `a24b9ca`, and say how many combinations fail there and why.

## 5. What only the phone can say, recorded by the test version

`deploy/playtest/record.js` is the list of what a record may hold, and `rebuild/playtest/recorder.js` fills it. Add, and only to the
test version: the page's inner size, the screen's size, the four insets and the angle at the start and at every turn; whether the
page runs from the Home Screen; whether the browser has a screen lock and what it answered when the game asked; each change of
the hold and the turn; how many tilt readings came in each second and the longest gap; the sound context's state when it
changes; frame times round a turn (the worst in the second after). Nothing about the person or the device beyond that.
`tools/test_playtest.mjs` covers the new fields.

## 6. Housekeeping

- Merge `release/rebuilt` (the live link preview) into the branch first.
- `CLAUDE.md`: the `qa_phone_screen` line names the new parts and `--break hold`; the line on recentring at a screen turn is true
  of the older page only; add the hold's rule in two lines.
- `MAINTENANCE.md`, "On an iPhone": the two ways to play it (portrait lock on, and off) and what to look for in each, the clock
  and battery at the edge included.

## 7. Before it is called done

At one last commit, with nothing changed after: `node tools/test_flight.mjs`; `python tools/build.py`; `python tools/test_build.py`; and
through the compute oracle every part of `tools/qa_phone_screen.mjs`, its three `--break`s (each must fail), the parts of
`qa_loading`, `qa_tour` and `qa_panel` that turn the page, `qa_playtest`, and one phone sortie (`qa_sortie.mjs --tier phone`).
