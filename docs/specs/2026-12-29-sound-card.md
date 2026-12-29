# The game's own picture where iOS shows a blank music icon

While the game makes sound, iOS shows it as something playing: a small picture and moving bars in the island at the top of the phone, a
card on the lock screen and one on a long press. The game gives it nothing to show, so a stand-in appears. The owner: "don't need
the blank music [icon] ... would be nice to have something with the island that's taken anyways is all". So this fills what is already
taken. **Nothing is added to, moved on or taken off the game's own screen.**

## What it shows

| When | Picture | Title | Line under it |
|---|---|---|---|
| From ENTER | the aircraft being flown, from above, nose up | RANGE | the aircraft's name |
| A target is destroyed | that target's shape with one clean break through it | the target's name | Destroyed |
| The island tour | the outline of the island | the place in view, as the tour names it | Island tour |
| A new sortie, another aircraft, back from the tour | the aircraft again | RANGE | the aircraft's name |

- The destroyed target stays until the next one, or a new sortie.
- One picture for each event and never as a running gauge: iOS may take five seconds to show a change and may turn the picture over each time. A
  change that is asked for within 5 s of the last waits, and only the newest is sent. Nothing is sent when nothing changed.
- The picture is read at about 20 points across, and again at full width on the lock screen. One pale shape filling four fifths of a square, on a deep
  dusk blue that is a little lighter towards the bottom; no letters, frame, glow or orange (iOS takes the bars' colour from it). Shapes come from the models the page
  has loaded, seen from above, or from `assets/icon/planform.svg`; a ship and a ground target have their own. 512 px square, drawn once each and kept, handed over as a PNG
  `data:` address (the page's policy allows no other kind), before the moment it is wanted, so that a kill costs no slow frame.
- No position or length (a progress bar would mean nothing), and no next or previous.

## The card's pause button

iOS stops the game's sound and tells the page only through the sound context's state. When the context stops by itself while the game is flying and the page is in view,
the game pauses, by the same way as the PAUSE button. RESUME starts the sound again, as it does now. A context that has not yet started, a page that is hidden, the tour (which only loses
its sound) and a lost sortie are left alone. The game never calls `suspend()`: that takes the picture away altogether.

## How

One small module, `src/card.js`, that knows nothing of the page's elements: `flying(spec)`, `destroyed(target)`, `touring(place)`, each safe to call where the
browser has no `mediaSession` or `MediaMetadata`, or throws. `src/main.js` calls it at those moments. The published older page behaves as before except that it may use the same module if that needs no more code.
Everything is behind one line that can be taken out. Nothing runs on each frame beyond one comparison.

## Checks

- `tools/test_card.mjs`, chained from `tools/test_flight.mjs`, on stand-ins and a pretended clock: each row of the table; two kills in 5 s send only the second; nothing sent twice; a browser with none of it; the context stopping in flight pauses the game once, and stopping while paused,
  hidden, before ENTER or in the tour does not. Show each failing on spoiled code.
- `tools/qa_card.mjs` (through the compute oracle) plays the built page: reads `navigator.mediaSession.metadata` after ENTER, after a staged kill of each kind of target, in the tour, and back; the picture loads under the page's policy; no console error; no frame over 50 ms longer than its neighbours at a kill
  because of it. It writes each picture at 512 px and at 60 px (20 points) on a sheet.
- Not provable here: that iOS puts the picture in the island. That is for the phone.
