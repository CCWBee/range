# Brimstone: what is published, and what the game does

Checked against these pages, read on 31 December 2026:

- MBDA, Brimstone datasheet, 2023: https://mbdainc.com/wp-content/uploads/2025/03/2023-BRIMSTONE-datasheet.pdf
- Wikipedia, "Brimstone (missile)": https://en.wikipedia.org/wiki/Brimstone_(missile)
- BAE Systems, "Typhoon fitted with Brimstone missile for the first time": https://www.baesystems.com/en/article/typhoon-fitted-with-brimstone-missile-for-the-first-time

Nothing here is engineering data. Where a published figure and the game differ, or no figure was found, the game's is an
estimate or a choice and is called one.

## Size and appearance

| | Published | In the game (`src/brimstone.js`) |
|---|---|---|
| Length | 1.8 m (datasheet) | 1.80 m |
| Body diameter | 180 mm (datasheet) | 182 mm |
| Mass | 50 kg (datasheet) | not modelled by itself: six weigh what the four bombs did |
| Body colour | dark grey (datasheet pictures) | a lighter grey-green, a choice |
| Nose | a clear dome over the seeker (datasheet pictures) | dark and opaque, a choice |
| Yellow band | about a third of the way back (datasheet side view, by eye) | about a sixth of the way back, a choice |
| Tail fins | four, clipped (datasheet pictures); no span found | four, 0.36 m tip to tip, an estimate |
| Forward fins | small ones (datasheet pictures); no size found | four, drawn on the nearest level only, an estimate |

## How it is carried

Published: three to a launcher, on rails (Wikipedia), and the first Typhoon trial fit had one launcher of three under each
wing, six in all (BAE Systems). The datasheet shows a faceted fairing over the launcher. Wikipedia gives up to six launchers
and eighteen missiles for a Typhoon.

In the game: two racks of three on the inner two of the four stations the bombs had, the middle missile hanging below its neighbours. A rack is
a flat beam with a few lugs and no fairing. Its shape and every dimension of it are estimates.

## How it goes

| | Published | In the game (`BRIMSTONE` in `src/engagement.js`) |
|---|---|---|
| Leaving | from a rail (Wikipedia) | falls clear for 0.15 s, then lights: a game figure, not the real launch |
| Motor | solid rocket, cast double base propellant (datasheet) | 95 m/s² for 2.6 s, game figures |
| Speed | about 450 m/s (Wikipedia) | not set: it follows from the thrust, the drag and the aircraft's speed |
| Range | 20 km or more from a fast jet (Wikipedia) | 8.5 km, a choice |
| Guidance | inertial, millimetric wave radar and semi-active laser; can engage several targets at once, fire and forget (datasheet) | SALVO, one press for a missile to each boxed target, or SINGLE, one press for one; no laser |
| Warhead | tandem shaped charge (datasheet) | the damage of one bomb to what it hits, in a smaller blast |

The smoke is thin and laid only while the motor burns.

## Choices made in the game

These are working choices, open to change.

- SALVO is how it fires from the start (the owner's choice); SINGLE is chosen in the cockpit (beside BRIMSTONE on a phone, F on a keyboard, D-pad left on a controller), and the choice lasts while the page is open.
- A salvo leaves one every 0.06 s, nearest target first and farthest last, left and right racks by turns. Each goes ahead on a line of its own, 5, 10 or 15
  degrees out to its side, and comes round over the last part of 1.1 s. A target near, or well off the aircraft's way, is gone for sooner.
- The lines are the aircraft's own (out is its right or left, up is its up), and for its first half second a missile goes with the aircraft as it rolls, pulls or
  gathers speed (`carry`), so that none comes through the airframe however it is banked. Every one holds its line for its first moments, however near its target.
- One sent 1,200 m or further holds about level for its first three seconds and dives after, so that a launch from high up stays in the picture.
- The view that follows one from the press starts under the launcher's belly and comes up behind the missile at about a second of its flight.
- A diamond or box that stood aside goes back to its target only with room to spare, and keeps to its side unless another is far better, so that marks do not hop.
- All burn alike for a second, and then the last takes the rest of its motor at 18 hundredths of the thrust, and so burns longer. It falls behind, so that whoever
  follows it sees the others hit ahead of it, and it reaches as far. It arrives two to three seconds after the others. Its motor, light and smoke with it, runs to about 10.7 s from leaving, against 2.75 s
  for the others.
- The circle is drawn only with a target that can be reached within 45 degrees of the nose. Boxes and the diamonds they become stand at least 20 px apart.
- A pause, a crash or a new sortie ends a launch half made: what has not left stays on the rack.
- In SINGLE, a press takes the standing target nearest to where the aircraft is going that no missile has and that it can reach. When
  each has one on the way, a further press sends a second to the one that needs it most.
- A missile whose target is gone takes another that has none, once, if it can reach it.
- The racks refill 25 s after the last has gone and a missile can fly for 45 s, so up to twelve can be in the air. The page
  has a model for each.
- The next target wears a bracket; a target with a missile coming wears a diamond. Neither is dropped. Behind land the diamond
  is still drawn; out of the picture or under the readouts and caps, either mark is held clear of them in dashes.
- No two diamonds stand on one another, and none stands inside another target's bracket. Where two targets meet in the
  picture, one diamond stays at its target (the next one's, else the one picked) and the other stands beside it in dashes,
  at the nearest free place; along the row is preferred to up or down.
- All launches play one burst of noise, made while the sound is opened, so motors that light close together sound alike. The first of a press is heard
  whole and each after it at a third, so that six do not clip.
- Ground round a fire has its scorch mark before any cold pit; among its like, a mark keeps its place until something
  waiting is a fifth nearer the eye, and 20 m more. A pit under a
  wreck's own mark is not laid. The phone level holds eight marks and the desktop nine.
- A mark is laid again when the land under it is drawn anew, two in a frame at most and the nearest first, so that it
  does not lie under the ground until its turn comes.
- The next target's name stands above its bracket and its distance below it, and no other name is written over the
  bracket. When the aircraft would be under the letters, the name is written clear of the aircraft and of the bracket, and
  a line joins them only where it crosses no letters and not the aircraft. A mark behind the aircraft has no line.
- The view that follows a missile stands about 6 m from it, behind, above and a little to one side. A missile this small
  is a speck from the distance the bomb was followed at. Off the left rack it passes through the left engine's exhaust in
  its first half second and the picture glows; the eye was left where it is.
- The browser builds the shaders a panel or mark is drawn with when it first draws it, so the pause-free rehearsal before ENTER also shows the weapon caps in each face.
  A filled path was one of those, so a target's diamond is a square turned on its corner: drawn as a path it cost one more build at the first launch.
- On a narrow screen the pause screen's buttons break to a second row: the row's last button then wears `under`, and the page moves the title up and the slider down.
- No hint asks for a press that would be refused, and the phone's hint does not name the cap while the cap reads HOLD.
