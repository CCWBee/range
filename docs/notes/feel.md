# How it flies in the hand

What is published about the Typhoon and aircraft like it, what the game flies, and where the time goes between the phone and the
aircraft. The spec is `docs/specs/2026-12-31-feel.md`. Checks: `node tools/test_feel.mjs [folder]`. Charts:
`node tools/test_feel.mjs --record FILE before=DIR live=DIR new=DIR`, then `python tools/feel_chart.py FILE OUT.png`.

## What is published

No official figure was found beyond the load limit. The rest is second hand, and says so.

| What | Published | Where from | The game |
|---|---|---|---|
| Load limit | 9 g | Eurofighter technical guide, seen only as a search excerpt: <https://www.sldinfo.com/wp-content/uploads/2015/09/EF_TecGuide_2013-1.pdf> | 8.3 at the most in the check, from a lean, a straight pull or both, level or out of a dive. 8.9 in a wider sweep, at the bottom of a loop. A straight pull reached 9.6 level and 10.2 out of a dive on the live version |
| Turn, at once | above 30 degrees a second | An enthusiast's page quoting the maker: <http://ukarmedforcescommentary.blogspot.com/p/eurofighter-typhoon.html> | 18.5 from a full lean at 200 m/s, 16 at 265, 15 at 140 |
| Turn, kept up | above 20 degrees a second (23 in another, weaker page) | The same page; <https://grokipedia.com/page/Eurofighter_Typhoon> | 17 to 18.5 after eight seconds at 200 m/s, the speed still falling |
| Rate of roll | none from the maker; "over 100 degrees a second" | The weaker page above | about 164 degrees a second with no bombs, 107 with a full load. The check allows 200 and 125; 198 was the most in the sweep |
| The same for an F-16 | about 308 to 324 clean, about 40% less with heavy stores | Forum posts, not checked: <http://www.f-16.net/forum/viewtopic.php?t=10416>, <https://www.f-16.net/forum/viewtopic.php?f=23&t=56546> | about 40% less with a full load |
| How it answers | care-free handling: the computer holds the limits, a little overshoot allowed | <https://www.flightglobal.com/fixed-wing/1999/06/agile-thinking/>, read through a summarising fetch | the same: the wing's own limit and the load limit are the only things kept from the hand at height |
| Load coming on | limited in rate | <https://janes.migavia.com/?id=97%3Atyphoon&view=article> | about 7 g a second into and out of a turn, 8.7 at the most from one full lean to the other. The live version comes off at 5.5 and on at 4, the one before it at 14 both ways |
| Delay before it answers | 0.10 s for the best grade, in search excerpts of MIL-F-8785C, which could not be opened. A study suggested 0.15: <https://ntrs.nasa.gov/citations/19870007416> | not confirmed at the source | see below |

Where the game is livelier than what is published: nothing found is exceeded by a held phone. The first build of this change kept only a lean under
9 g, and a straight full pull still went to 9.6 level and 10.2 out of a dive, as on the live version. `HAND_LOAD` in `control.js` is now the last
word on the pitch, whatever it was asked for. A mouse and a key keep the airframe's 10.

## What a lean gives

From 200 m/s with full dry power and a full load, ten seconds of lean and nothing else.

| | before | live | now |
|---|---|---|---|
| 15 degrees of phone, turned | 89 | 37 | 57 |
| 40 degrees of phone, turned | 176 | 92 | 157 |
| 40 degrees, height lost | 181 m | 7 m | 14 m |
| 40 degrees, speed after | 184 | 230 | 188 |
| 40 degrees with the phone 5 degrees forward, turned, against a level phone | | 85% or less | 100% |

At 140 m/s a full lean turns 129 degrees and not 135: that would take all the lift the wing has there and leave none to hold the aircraft up,
so the check asks for 120 at that speed. At 265 it turns 137, and 15 degrees of phone turn 45, as the same bank turns a faster aircraft less.

Bank for each five degrees of phone at 200 m/s: 18, 48, 68, 75, 77, 79, 81, 82. The last steps look small and are not: near 80 degrees each
one is a tenth more load, and the turn after six seconds goes 5, 16, 34, 51, 61, 71, 82, 88. The live version gives 15 and 39 for the first two.

The start of the range was tried four ways, and two things pull against each other. A steep start (21 and 51) made an unsteady hand overcorrect near
the ground and lost the Wyvern two or three landings in a hundred. One that begins from nothing (12 and 44) kept the landings and could not hold the
gun on the HIND: small corrections did nothing, and 8 of 12 attacks were given up. The straight start costs some landings (see the end) and keeps the aim.

Aim by tilt at the HIND, the test's pilot in the gun's range, 40 passes: the shot is within 7 m for 20% of the time on the version held back, 37% on the first
build, 31% now. What is missed is to the side, the turn lagging a target that circles, never the height. With a pilot who reads everything a tenth of
a second later still it is 26%, 15% and 8%, so a slow hand has to lean further ahead of it than in the first build, whose extra ten degrees of bank helped by accident.

## What is still taken from the hand, and why

- The bank stops short of what the wing holds up, and gives a few degrees more when the wing can no longer hold the height.
- The load stops at the wing's limit or `HAND_LOAD` of the airframe's, and the roll at `HAND_ROLL`.
- The stall guard takes the bank away, as before: only below flying speed.
- Diving far more steeply than asked, as on the way down out of a loop, the wings come up so that the pull goes to the height.
- The bank that would put a wingtip on the ground, or in the sea, is not given. The height is taken 0.7 s ahead. It knows the ground below and not
  the ground in front: of 144 full and half leans held for 20 seconds at 12 to 30 m over the airfield, 2 flew into rising ground (73 on the live
  version, none in the first build, which drifted upwards as it turned).
- On the way in the approach's line keeps the wings level for a phone within about 2 degrees of level, and lets go of them a degree at a time until it
  has none at 9. It goes by the phone itself and not by the player's setting.
- Near the runway a push of less than about 16 degrees of phone is held to a way down that can be flared. One of 18 or more is flown until the ground is
  about six seconds away in the dive it asks for, and one past about 21 all the way down.
- In a full lean well above the climb asked for, the bank goes past the wingtip for a few seconds, to about 100 degrees at the most, so that the nose slices down.
- Gone: the softened middle of the range, the bank taken back as soon as the path was below what was asked (`sag`), the halved climb in a turn, the
  approach's line and its bank while the hand leans.

Without a quick release of the load as the wings pass level, turning from side to side climbed 569 m in 20 seconds. It now gains 41 m at the most in the check, at 30 degrees of phone and three speeds,
and 27 m at a full 40, where the first build gained 201.

## A nod, and a lean out of a climb

The first build used the bank to bring the path down: a few degrees of push, or a path a degree above what was asked, laid the wings about ten degrees
further over, at once. A nodding phone rocked the aircraft, and a lean made in a climb leaned further and went on climbing. The bank is now the
hand's. The load brings the path down, and what the turn lacks for it comes from a few degrees of bank added over half a second.

Lean of 15 held, the phone nodding 4 degrees either way: the bank moves by 2.5 degrees, against 9 in the first build and 0.7 on the live version.

Height gained after a pull at 200 m/s, when the phone is brought level and leaned:

| Pull, for how long, then lean | live | first build | now |
|---|---|---|---|
| 10 degrees, 5 s, lean 15 | 23 m | 71 m | 45 m |
| 14 degrees, 5 s, lean 15 | 46 m | 164 m | 88 m |
| 15 degrees, 3 s, lean 15 | 77 m | 295 m | 154 m |
| 25 degrees, 2 s, lean 40 | 390 m | 1,152 m | 347 m |
| 25 degrees, 3 s, lean 40 | 784 m | 1,681 m | 843 m |

A small lean still rises about twice as far as on the live version, which came down by pushing to about 2 g the other way. This one stays above nought. That is a
choice, and `little` and the floor under `load` in `followHand` are where to change it. All are for fifteen seconds of lean, with the hand moving as quickly as a hand does; the check moves it at once
and reads up to 12 m less, and 94 m less for the longest pull.

## Where the time goes

A lean of 20 degrees made in one step, at 200 m/s with a full load. A real hand takes a tenth to a fifth of a second to make it, which comes on top.

| Part | live | now |
|---|---|---|
| The phone's sensor, a reading 60 times a second | 0 to 17 ms | the same |
| Waiting for the next step of the simulation | up to 8 ms, in groups of four at 30 pictures a second, so up to 33 ms | the same |
| Smoothing, until the reading is out of the dead zone | 17 ms | 8 ms |
| Smoothing, until half of the lean is through | 58 ms | 25 ms |
| The aircraft: rolling at 5 degrees a second | 33 ms | 25 ms |
| rolling at 50 degrees a second | 92 ms | 83 ms |
| 5 degrees of bank | 133 ms | 125 ms |
| 60 degrees of bank | 808 ms | 700 ms |
| 3 g | 1.52 s | 1.04 s |
| Until the picture is seen: drawn at 30 a second, then shown | 33 to 50 ms | the same |

The two rows for the sensor and the picture are reckoned from their rates and not measured on a phone. Nearly all of the wait is the aircraft's own weight, which stays. The smoothing now
shortens while the reading is one to five degrees ahead of it, and is as long as before for a hand that is still: a tremble of a fifth of a degree
nine times a second moves the roll by 0.4 degrees a second. Round a lean of 12 degrees a tremble of up to
1.5 degrees five or nine times a second moves the wings no further than on the live version (0.28 degrees of bank against 0.31 at the worst), and one of 3 degrees 0.6 against 0.5. A slow
sway, twice a second, is taken for a lean, as it was. Readings at 120, 60 or 30 a second make no difference that matters.

The dead zone (2 degrees) and the curve stay. Two degrees is what a hand at rest wanders, and it is crossed in one step. The curve is nearly straight
from the dead zone on, and the bank is what makes a small lean gentle: 5 degrees of phone is 18 degrees of bank and a turn of under a degree a second.

## What it costs

A beginner's unsteady hand leans by accident on the way in, and now gets that lean. It costs landings by tilt. In 100, on one set of seeds for every version:

| Hand | How many | The version held back | First build | Now |
|---|---|---|---|---|
| Beginner, Typhoon | 1,000 | 98.7 | 97.1 | 97.4 |
| Beginner, Wyvern | 1,000 | 95.9 | 92.5 | 92.8 |
| Beginner 0.15 s later, Typhoon | 600 | 97.3 | 94.5 | 96.0 |
| Beginner 0.15 s later, Wyvern | 600 | 94.2 | 90.2 | 92.3 |
| Ordinary, 1.6 times as firm, Typhoon | 600 | 89.3 | 83.2 | 87.0 |
| Ordinary, 1.6 times as firm, Wyvern | 600 | 97.2 | 94.5 | 96.8 |
| Ordinary, 1.3 times as firm, either | 600 each | 100 and 99.8 | 99.2 and 99.7 | 100 and 100 |

So about one beginner's landing in a hundred is lost with the Typhoon and two or three with the Wyvern. Most of those fly off the far end fast, with the
throttle forgotten. An earlier note here said that 800 landings showed no difference; on more seeds they do.

The load comes on and goes off more quickly than on the live version, though less so than on the one before it.
