# The picture held to the phone

Asked for by the owner after flying it on an iPhone from the Home Screen: "can we like make it force
rotate lock rotate so the rotation based controls don't roll on you". Banking the phone makes iOS turn
the page round, which turns the picture against the hand, recentres the tilt and may pause the flight.

Brought into line with `2026-12-29-picture-held-second-pass.md`, which says why the hold changed and stands where the two differ.

## What iOS allows (researched, not yet proved on a phone)

- `screen.orientation.lock` is off in WebKit and the manifest's `orientation` is not honoured. An iPhone
  has no full screen for a page element. A page can neither stop, hide nor shorten the system's own turn.
- With the system's Portrait Orientation Lock on, the page should stay upright however the phone is held,
  and `deviceorientation` still reports, in the device's own axes.
- So the game keeps itself still: it knows how the phone is held, reads how the page is turned, and draws
  itself turned by the difference.

This applies to the rebuilt page on the touch layer only. The desktop, and the older bundled page that
shares `src/`, behave exactly as now.

## The model: `src/stage.js`

One module owns the size of the picture, its turn, and the mapping between the page and the picture.
Nothing else reads `innerWidth`, `innerHeight`, `clientX`, `clientY`, `getBoundingClientRect` or an
orientation for a position in the picture.

Angles are degrees, 0, 90, 180 or 270, in the sense of `screen.orientation.angle`: 90 is the phone turned
anticlockwise, its top edge to the player's left.

- `page`: the page's angle, from `screen.orientation.angle`, else `window.orientation` (−90 is 270), else 0.
- `hold`: the angle the picture is fixed to. Always one of the two that belong to the screen: a screen has one shape at
  angle 0, so the two that make the picture wider than high are 90 and 270 on a phone, 0 and 180 on a screen that is wide
  at angle 0. `sideOf(angle, wide)` gives the first of them.
- `turn = (hold − page) mod 360`: how far the picture is turned clockwise within the page.
- `width`, `height`: the picture's size. Swapped from the page's when `turn` is 90 or 270.

With W, H the page's size, a page point (px, py) is this picture point:

| turn | x | y | picture's left, top, right, bottom inset is the page's |
|---|---|---|---|
| 0 | px | py | left, top, right, bottom |
| 90 | py | W − px | top, right, bottom, left |
| 180 | W − px | H − py | right, bottom, left, top |
| 270 | H − py | px | bottom, left, top, right |

Exports: a pure part (`sideOf(angle, wide)`, `turnOf`, `toPicture`, `boxToPicture`), and the one `stage`
object: `width`, `height`, `turn`, `hold`, `turns` (whether it may turn at all, false until `stage.allow()`),
`measure()`, `point(event)`, `box(element)` (a `{left, top, right, bottom, width, height}` in the picture),
`settle(up, now, level)` (below) and `onchange`. While `turns` is false every answer is the plain window's, with no
style written. No garbage per frame: `measure()` runs once a frame and must not allocate when nothing changed.

`measure()` applies what it finds: on `body`, `width`, `height`, `transform-origin: 0 0` and the transform
(none at all when `turn` is 0), `data-turn` on the root element, and `--w` and `--h` (the picture's size in
px). The page behind is the same dark as the body, so no edge shows.

**Which page is drawn on.** When the angle and the shape agree with the screen's two holds, the page is at its angle.
When they do not, one of them is late, and the shape is the truth about the shape: the last page angle that agreed is kept
if it has the shape now seen; else an upright phone page is at angle 0 (90 on a screen wide at angle 0), and a wide page is
taken to be at the hold. `turn = hold - page`, worked out at once, so it is odd exactly when the page is not the picture's
shape. `page` answers with the page so drawn.

**Two holds taken wrong.** The page may be turning as it loads. The two are changed only when the angle and the shape have
disagreed with them for 2 s without a break, and the hold then goes to the nearer member of the new two (by the last reading
if there is one). Nothing else changes them.

## Choosing and keeping the hold

- **Before any tilt reading:** the hold is `page` on a wide page and the first of the two on an upright one. Until there
  is a reading it follows a wide page whose angle and shape agree, and keeps what it has on an upright one. The
  loading and start screens are therefore drawn sideways on an upright phone, which itself tells the player
  to turn it. `#rotate`, its words and its styles go from the rebuilt page. The older page keeps its own.
- **The first reading, and any reading when there is no tilt frame** (after RECENTRE, or ENTER):
  `settle(up)` takes the hold nearest the way up is, before the frame is captured. `up` is the vector
  `upFromOrientation` gives; the angle is `atan2(up.x, up.y)`. It only ever chooses between the two. If its part in the plane of the screen is
  under 0.35 (a phone lying flat) the hold stays. It also stays unless the other hold is nearer by a clear
  margin: up must be within 60 degrees of end for end from level.
- **Level** is the hold's, unless RECENTRE was pressed: then it is the pose it was pressed at, until ENTER.
- **Paused, on the start screen, or in the tour:** the same `settle` runs on each reading, so a phone turned
  end for end is answered.
- **Flying:** the hold does not move, whatever the page does. One exception: up within 45 degrees of end for end from
  level for 1.5 s without a break is a phone turned end for end, not a bank. Then take the other hold.
- The tilt frame follows the **hold**, never the page. A frame retaken because the hold changed takes level from the new
  hold and keeps the old frame's neutral pitch: only roll belongs to the hold. A level set by RECENTRE is turned by as much as
  the hold was. `calibrate`'s angle for a flat phone is the hold.
- A new sortie from a stop screen keeps the tilt frame. ENTER takes a new one.
- **No frame from a phone not yet turned.** While there is no frame, a way up more than 45 degrees from the hold is waited
  out. RECENTRE takes the pose as it is. A phone that was waited for, or is under a picture drawn sideways, takes level from
  the hold, and its neutral pitch again, once, when the lean has kept within 4 degrees for .5 s of flight, in readings no
  more than .25 s apart, or the wheels leave the ground, whichever is first. The neutral is moved there at 20 degrees a second.
- After 2 s of flying without a frame for that reason the hint line says `Turn the phone to match the picture, or press
  RECENTRE.`, until a frame is taken.
- Turning the page upright no longer pauses the flight. `pauseIfPortrait` and the portrait listener act only
  while `stage.turns` is false.

## Everything that measured the page

- `src/main.js`: `fit`, the chase camera's shape, `resized`, the check for a late size in `tick`, the cursor.
  `document.elementFromPoint` takes page points and stays as it is.
- The switches on the start screen (`nearest`, `press.x`), the throttle slider, and the drag in `src/touch.js`:
  positions and movements in the picture, through `stage.point` and `stage.box`.
- `src/hud.js`: every width and height, `printed()` and `markerFloor()`, whose cache must also be keyed on the turn.
- `src/input.js`: every width and height.
- `rebuild/game/index.html`: each `vw`, `vh` and `dvh` that applies on the touch layer becomes a share of
  `--w` or `--h` (default `100vw` and `100dvh`, so the desktop is unchanged); the four inset properties follow `data-turn` by
  the table; `@media (max-width:700px)` must not act on the touch layer because the page is upright.
- Search for others, `rebuild/game/*.js` included, and list in the report any that were left and why.

## Telling a player whose lock is off

iOS still plays its own turn when the lock is off, and only the player can stop that. When the page's angle
changes while flying and the hold does not, say once a sortie, in the hint line, in the aircraft's voice
(`notice`), for 6 seconds: `PORTRAIT LOCK STOPS THE SCREEN TURNING`. Never on a device that did not do it, and never
where the browser took the game's own landscape lock, or has yet to refuse it. It is armed only once a tilt frame has been
taken in this sortie and its lean settled (a frame carried from a stop screen: once the phone has kept near its level), so that
turning the phone to the start picture does not use it up.

## The page stays still

`resized()` does not refit the canvas when the picture's size and pixel ratio are what they were, so a turn by the system
does not clear the picture. Nothing on the touch layer scrolls or rubber-bands (`touch-action`, `overscroll-behavior` on the
root and the body): iOS stops sending the tilt while a page scrolls.

## Checks

- `tools/hold_sweep.mjs` drives the real `stage` and `Touch` from a pretended phone through every order and gap of a turn:
  after each step and every frame the hold is one of the screen's two, the turn is odd exactly when the page is not the
  picture's shape, no frame is lost in flight and the picture's up on the device moves only with the hold; at rest roll and
  pitch read level. Scripted plays add a crash and another go, RECENTRE, a second sortie and readings that stop. `node tools/hold_sweep.mjs <folder>` runs it over the sources in another folder.
- `tools/test_stage.mjs`, chained from `tools/test_flight.mjs`: the table above for all four turns, there and back;
  both pages (upright, wide) on both holds; the late size both ways round; two holds taken wrong; nothing written and
  nothing moved while `turns` is false; `settle` for a flat phone, a phone the other way, and a bank to 100 degrees in
  flight; then the sweep with no readings.
- `tools/test_touch.mjs`: a page turn in flight keeps the frame, the hold and the flight; 1.5 s end for end takes
  the other hold, 1.4 s does not; the wait for the phone, its lean, the hint and the lock note; the lever and a drag answer
  along the picture's axes at each turn; the older page's portrait pause still works; then the sweep with readings.
- `tools/qa_phone_screen.mjs`: new parts `upright` (page 430 x 932, insets top 59, bottom 34), `upright-other`
  (the other hold, given by a reading) and `banked` (a wide page that turns upright in flight and back). In each: the
  picture fills the page, nothing pressed or read is under an edge or another control, a real tap on every control
  answers, the lever follows a real finger along its slot, the flight never pauses, and the picture's up on the
  device is the same before and after the page turns. `--break hold` (a copy whose hold follows the page) must fail
  `banked`. The browser window is made larger than any page: a shorter one hands a touch below its edge to the page as one
  that cannot be cancelled, which the console reports as an error. The old `turn` case that expected the question and the pause goes.
- The parts of `qa_loading.mjs`, `qa_tour.mjs`, `qa_panel.mjs` that turn the page are brought into line.
- Pictures looked at for each part, both at the start screen and flying.

Not provable here: whether a Home Screen page obeys the system lock, what iOS's own turn looks like over a page
that turns itself back, and what a turned canvas costs a phone. Those wait for a real iPhone.
