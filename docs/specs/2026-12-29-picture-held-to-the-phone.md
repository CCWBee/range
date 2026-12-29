# The picture held to the phone

Asked for by the owner after flying it on an iPhone from the Home Screen: "can we like make it force
rotate lock rotate so the rotation based controls don't roll on you". Banking the phone makes iOS turn
the page round, which turns the picture against the hand, recentres the tilt and may pause the flight.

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
- `hold`: the angle the picture is fixed to. Always one of the two that make the picture wider than high:
  if the page is wider than high, `page` and `page + 180`; if not, `page + 90` and `page + 270`.
- `turn = (hold − page) mod 360`: how far the picture is turned clockwise within the page.
- `width`, `height`: the picture's size. Swapped from the page's when `turn` is 90 or 270.

With W, H the page's size, a page point (px, py) is this picture point:

| turn | x | y | picture's left, top, right, bottom inset is the page's |
|---|---|---|---|
| 0 | px | py | left, top, right, bottom |
| 90 | py | W − px | top, right, bottom, left |
| 180 | W − px | H − py | right, bottom, left, top |
| 270 | H − py | px | bottom, left, top, right |

Exports: a pure part (`holds(page, wide)`, `turnOf`, `toPicture`, `boxToPicture`), and the one `stage`
object: `width`, `height`, `turn`, `hold`, `turns` (whether it may turn at all, false until `stage.allow()`),
`measure()`, `point(event)`, `box(element)` (a `{left, top, right, bottom, width, height}` in the picture),
`settle(up)` (below) and `onchange`. While `turns` is false every answer is the plain window's, with no
style written. No garbage per frame: `measure()` runs once a frame and must not allocate when nothing changed.

`measure()` applies what it finds: on `body`, `width`, `height`, `transform-origin: 0 0` and the transform
(none at all when `turn` is 0), `data-turn` on the root element, and `--w` and `--h` (the picture's size in
px). The page behind is the same dark as the body, so no edge shows.

**A size that comes late.** iOS may give the new angle and the new size at different times. The shape of the
page always decides whether `turn` is odd or even: a wide page never gets 90 or 270. If angle and shape
disagree, keep the last good answer for up to 300 ms, then draw by the shape; the hold itself is kept for when
they agree again. A page that still disagrees after 2 s (a window reshaped for good) lets the next reading that may move the hold take one of
the page's own two. Without a reading, only the hold's own two ends are followed after the first page measured.

## Choosing and keeping the hold

- **Before any tilt reading:** the hold is `page` on a wide page and `page + 90` on an upright one. The
  loading and start screens are therefore drawn sideways on an upright phone, which itself tells the player
  to turn it. `#rotate`, its words and its styles go from the rebuilt page. The older page keeps its own.
- **The first reading, and any reading when there is no tilt frame** (after RECENTRE, or a new sortie):
  `settle(up)` takes the hold nearest the way up is, before the frame is captured. `up` is the vector
  `upFromOrientation` gives; the angle is `atan2(up.x, up.y)`. If its part in the plane of the screen is
  under 0.35 (a phone lying flat) the hold stays. It also stays unless the other hold is nearer by a clear
  margin: up must be within 60 degrees of it.
- **Paused, on the start screen, or in the tour:** the same `settle` runs on each reading, so a phone turned
  end for end is answered.
- **Flying:** the hold does not move, whatever the page does. One exception: up within 45 degrees of the other
  hold for 1.5 s without a break is a phone turned end for end, not a bank. Then take the other hold and recentre.
- The tilt frame is recentred when the **hold** changes, and never because the page turned. `calibrate`'s
  angle for a flat phone is the hold. A frame retaken because the hold changed takes level from the new hold, not from the
  pose, since the phone may still be coming round.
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
where the browser took the game's own landscape lock, or has yet to refuse it.

## Checks

- `tools/test_stage.mjs`, chained from `tools/test_flight.mjs`: the table above for all four turns, there and back;
  both pages (upright, wide) on both holds; the late size both ways round; nothing written and nothing moved
  while `turns` is false; `settle` for a flat phone, a phone the other way, and a bank to 100 degrees in flight.
- `tools/test_touch.mjs`: a page turn in flight keeps the frame, the hold and the flight; 1.5 s end for end takes
  the other hold and recentres, 1.4 s does not; the lever and a drag answer along the picture's axes at each turn;
  the older page's portrait pause still works. Each new test is shown failing on the old code.
- `tools/qa_phone_screen.mjs`: new parts `upright` (page 430 x 932, insets top 59, bottom 34), `upright-other`
  (the other hold, given by a reading) and `banked` (a wide page that turns upright in flight and back). In each: the
  picture fills the page, nothing pressed or read is under an edge or another control, a real tap on every control
  answers, the lever follows a real finger along its slot, the flight never pauses, and the picture's up on the
  device is the same before and after the page turns. `--break hold` (a copy whose hold follows the page) must fail
  `banked`. The old `turn` case that expected the question and the pause goes.
- The parts of `qa_loading.mjs`, `qa_tour.mjs`, `qa_panel.mjs` that turn the page are brought into line.
- Pictures looked at for each part, both at the start screen and flying.

Not provable here: whether a Home Screen page obeys the system lock, what iOS's own turn looks like over a page
that turns itself back, and what a turned canvas costs a phone. Those wait for a real iPhone.
