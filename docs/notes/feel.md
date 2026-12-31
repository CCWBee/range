# How it flies in the hand

What is published about the Typhoon and aircraft like it, what the game flies, and where the time goes between the phone and the
aircraft. The spec is `docs/specs/2026-12-31-feel.md`. Checks: `node tools/test_feel.mjs [folder]`. Charts:
`node tools/test_feel.mjs --record FILE before=DIR live=DIR new=DIR`, then `python tools/feel_chart.py FILE OUT.png`.

## What is published

No official figure was found beyond the load limit. The rest is second hand, and says so.

| What | Published | Where from | The game |
|---|---|---|---|
| Load limit | 9 g | Eurofighter technical guide, seen only as a search excerpt: <https://www.sldinfo.com/wp-content/uploads/2015/09/EF_TecGuide_2013-1.pdf> | 8.4 at the most from any lean and pull the check flies, which allows 9; 9.7 on the live version |
| Turn, at once | above 30 degrees a second | An enthusiast's page quoting the maker: <http://ukarmedforcescommentary.blogspot.com/p/eurofighter-typhoon.html> | 19 from a full lean at 200 m/s, 16 at 265, 15 at 140 |
| Turn, kept up | above 20 degrees a second (23 in another, weaker page) | The same page; <https://grokipedia.com/page/Eurofighter_Typhoon> | 17 to 18.5 after eight seconds at 200 m/s, the speed still falling |
| Rate of roll | none from the maker; "over 100 degrees a second" | The weaker page above | 176 degrees a second with no bombs, 106 with four. The check allows 200 and 125 |
| The same for an F-16 | about 308 to 324 clean, about 40% less with heavy stores | Forum posts, not checked: <http://www.f-16.net/forum/viewtopic.php?t=10416>, <https://www.f-16.net/forum/viewtopic.php?f=23&t=56546> | about 40% less with four bombs |
| How it answers | care-free handling: the computer holds the limits, a little overshoot allowed | <https://www.flightglobal.com/fixed-wing/1999/06/agile-thinking/>, read through a summarising fetch | the same: the wing's own limit and the load limit are the only things kept from the hand at height |
| Load coming on | limited in rate | <https://janes.migavia.com/?id=97%3Atyphoon&view=article> | about 7 g a second into and out of a turn, 9.8 at the most from one full lean to the other. The live version comes off at 5.5 and on at 4, the one before it at 14 both ways |
| Delay before it answers | 0.10 s for the best grade, in search excerpts of MIL-F-8785C, which could not be opened. A study suggested 0.15: <https://ntrs.nasa.gov/citations/19870007416> | not confirmed at the source | see below |

Where the game is livelier than what is published: nothing found is exceeded. Two earlier figures were over the load limit: a full lean with a full
pull reached 9.1 to 9.7 g at 265 m/s and more. `HAND_LOAD` in `control.js` now keeps a held phone under 9. A mouse and a key keep the
airframe's 10.

## What a lean gives

From 200 m/s with full dry power and four bombs, ten seconds of lean and nothing else.

| | before | live | now |
|---|---|---|---|
| 15 degrees of phone, turned | 89 | 37 | 58 |
| 40 degrees of phone, turned | 176 | 92 | 158 |
| 40 degrees, height lost | 181 m | 7 m | 13 m |
| 40 degrees, speed after | 184 | 230 | 187 |
| 40 degrees with the phone 5 degrees forward, turned, against a level phone | | 85% or less | 101% |

At 140 m/s a full lean turns 128 degrees and not 135: that would take all the lift the wing has there and leave none to hold the aircraft up,
so the check asks for 120 at that speed. At 265 it turns 140, and 15 degrees of phone turn 46, as the same bank turns a faster aircraft less.

Bank for each five degrees of phone at 200 m/s: 18, 48, 68, 75, 77, 79, 80, 81. The last steps look small and are not: near 80 degrees each
one is a tenth more load, and the turn after six seconds goes 5, 16, 35, 52, 62, 72, 83, 90. The live version gives 15 and 39 for the first two.

The start of the range was tried four ways, and two things pull against each other. A steep start (21 and 51) made an unsteady hand overcorrect near
the ground and lost the Wyvern two or three landings in a hundred. One that begins from nothing (12 and 44) kept the landings and could not hold the
gun on the HIND: small corrections did nothing, and 8 of 12 attacks were given up. This one lands as before and gives up 2 in 23, and none once the pilot of the test
leans half as much again to aim, as a person would. The version held back gives up 12 in 23.

## What is still taken from the hand, and why

- The bank stops short of what the wing holds up, and gives a few degrees more when the wing can no longer hold the height.
- The load stops at the wing's limit or `HAND_LOAD` of the airframe's.
- The stall guard takes the bank away, as before: only below flying speed.
- Diving far more steeply than asked, as on the way down out of a loop, the wings come up so that the pull goes to the height.
- The bank that would put a wingtip on the ground is not given. The height is taken 0.7 s ahead.
- Near the runway a push of less than about 16 degrees of phone is held to a way down that can be flared. One of 18 or more is flown until the ground is
  about six seconds away, and one past about 21 all the way down.
- Gone: the softened middle of the range, the bank taken back as soon as the path was below what was asked (`sag`), the halved climb in a turn, the
  approach's line and its bank while the hand leans.

An aircraft whose path is above level in a hard turn leans up to seven degrees further to come back. Without that and a quick release of the load as the
wings pass level, turning from side to side climbed 569 m in 20 seconds.

## Where the time goes

A lean of 20 degrees made in one step, at 200 m/s with four bombs. A real hand takes a tenth to a fifth of a second to make it, which comes on top.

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
| 3 g | 1.52 s | 1.08 s |
| Until the picture is seen: drawn at 30 a second, then shown | 33 to 50 ms | the same |

The two rows for the sensor and the picture are reckoned from their rates and not measured on a phone. Nearly all of the wait is the aircraft's own weight, which stays. The smoothing now
shortens while the reading is one to five degrees ahead of it, and is as long as before for a hand that is still: a tremble of a fifth of a degree
nine times a second moves the roll by 0.41 degrees a second. Round a lean of 12 degrees a tremble of up to
1.5 degrees five or nine times a second moves the wings no further than on the live version (0.24 degrees of bank against 0.28 at the worst), and one of 3 degrees 0.6 against 0.5. A slow
sway, twice a second, is taken for a lean, as it was. Readings at 120, 60 or 30 a second make no difference that matters.

The dead zone (2 degrees) and the curve stay. Two degrees is what a hand at rest wanders, and it is crossed in one step. The curve is nearly straight
from the dead zone on, and the bank is what makes a small lean gentle: 5 degrees of phone is 18 degrees of bank and a turn of under a degree a second.

## What it costs

A beginner's unsteady hand leans by accident on the way in, and now gets that lean. Of 800 landings by tilt each, beginner's hand: Typhoon 97.1 in 100
against 97.8 before the change, Wyvern 94.4 against 94.9. Neither is a difference that 800 can show. An ordinary hand lands all 200 of 200 with both.

The load comes on and goes off more quickly than on the live version, though less so than on the one before it.
