# The island tour in the main menu

Owner, 31 December 2026, on giving the tour a page of its own: "Yeah I guess but make it in menu for now till I decide what to do with it as independent and go live at will". So: a way in from the main menu, in this game. No separate page, address or link until he decides.

Built on `feat/tour-orbits` once that branch is finished.

## Build
1. **ISLAND TOUR on the first screen**, beside or under ENTER AIRCRAFT, second to it in weight, in the page's own button style. It lights when ENTER does. No other words.
2. It opens the tour straight away: no flight is started, no tilt permission is asked for, no pointer lock is taken and nothing of the flight is touched. The dark, the wait for the ground, looking round, the arrows and the names are those of the tour as it is.
3. **Leaving comes back to the main menu** as it was, with the focus on the button; from the pause screen it still comes back to the pause screen. ENTER AIRCRAFT afterwards starts a flight exactly as if the tour had not been seen, the opening move of the camera included.
4. Reached by finger, mouse, keyboard and controller. The Enter key flies as now, except when the tour's button has the focus.
5. **Sound.** There is no aircraft in this tour, so no engine is heard on it; use the wind and sea the game already has, or silence if it has none. Mute holds. Nothing sounds back at the menu.
6. The menu fits every phone size already held, with the notch on either side, and nothing on it moves out of place.

## Bar
- `tools/qa_tour.mjs --parts ways,odd` also goes in from the menu: every way out, twice in a row, a lost graphics context, the page hidden, the phone upright and turned, and a level changed before and after. Each new check is shown failing on a spoiled page.
- A flight started after a menu tour is the same as one started without: position, clock, stores, camera, tilt frame.
- `qa_panel`, `qa_phone_screen`, `qa_pad`, `qa_loading` and `tools/contrast.py` pass with the new button; the menu is looked at on desktop and three phone sizes.
- The first picture of the tour from the menu has no bare ground, and no stop longer than the pause screen's way in has.

Files: `src/main.js` (`startTour`, `endTour`, `returnToMenu`), the menu in `rebuild/game/index.html`, `src/pad.js` for the menu's order, `src/audio.js` if the sound needs it, tests.
