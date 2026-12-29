# The game's own picture where iOS shows a blank music icon

While the game makes sound, iOS shows it as something playing: a small picture and moving bars in the island at the top of the phone, a
card on the lock screen and one on a long press. The game gives it nothing to show, so a stand-in appears. The owner: "don't need
the blank music [icon] ... would be nice to have something with the island that's taken anyways is all", and of the same thing left standing once the
player has gone back to the Home Screen: "kill the home screen thing right like what's it going to do? Nada". So this fills what is already
taken while the game is in front, and takes it away when it is not. **Nothing is added to, moved on or taken off the game's own screen.**

## What it shows

**The seconds until the missile hits, and nothing else.** The owner, after trying aircraft pictures, dots and a countdown on a phone: "let's do seconds to impact and leave this". One white numeral on black, 9 at the most, counted from the missile's real flight; plain black the rest of the time (the agent's choice, open).
Title RANGE and the aircraft's name. iOS flips the picture at every change and takes about eight changes a second; WebKit looks at it by itself only every five seconds, so a second, silent audio context is stopped and started 60 ms after each number, on touch devices only.

## Gone when the game is left

When the page is hidden (another app, the Home Screen, a locked phone) nothing of the game stays behind: no picture, bars or card. The game is already paused there. The way to do it is to suspend the
sound context, which takes the page out of what iOS shows as playing altogether; `mediaSession.metadata = null` alone does not. It is the only time the game suspends it. Coming back, the sound starts again with
the tap that resumes the flight, or by itself for the start screen and the tour if the browser allows it, and otherwise at the next tap: never a game that has gone silent for good, on any path (left while loading, at the start screen, flying, paused, on the tour,
after a lost sortie; left and back twice quickly; muted). This applies to touch devices; a desktop's hidden tab may do the same if that is less code.

## The card's pause button

iOS stops the game's sound and tells the page only through the sound context's state. When the context stops by itself while the game is flying and the page is in view,
the game pauses, by the same way as the PAUSE button. RESUME starts the sound again, as it does now. A context that has not yet started, a page that is hidden, the tour (which only loses
its sound) and a lost sortie are left alone. While the page is in view the game never calls `suspend()`, and its own suspending on leaving must not be taken for the card's button.

## How

One small module, `src/card.js`, that knows nothing of the page's elements, safe where the browser has no `mediaSession` or `MediaMetadata`, or throws. `src/main.js` calls it at ENTER, at a change of aircraft and when the page is
hidden or shown, and hands it the state once a frame. A frame with no change of state costs one comparison. The older page behaves as before.

## Checks

- `tools/test_card.mjs`, chained from `tools/test_flight.mjs`, on stand-ins: the right name for each aircraft and the right pictures for each state, in order, with the still one last; nothing sent while nothing changes; which state wins; a lock that comes and goes; a kill told from a lost target; the second context left out of the pause rule and stopped on leaving; a browser with none of it; the context stopping in flight pauses the game once, and stopping while paused,
  hidden, before ENTER or in the tour does not; leaving suspends the context once from every state listed above, and coming back starts it again with the next tap at the latest. Show each failing on spoiled code.
- `tools/qa_card.mjs` (through the compute oracle) plays the built page: reads `navigator.mediaSession.metadata` after ENTER with each aircraft and through a real search, lock, launch and kill; hides the page and shows it again (the browser's own page visibility, not a made-up event) and reads the context's state and then real sound after
  RESUME; the picture loads under the page's policy; no console error. It writes each picture at 512 px and at 60 px (20 points) on a sheet.
- Not provable here: that iOS puts the picture in the island, and that the card goes when the game is left. That is for the phone.
