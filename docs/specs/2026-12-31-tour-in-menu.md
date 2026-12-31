# The island tour in the main menu

Owner, 31 December 2026, on giving the tour a page of its own: "Yeah I guess but make it in menu for now till I decide what to do with it as independent and go live at will". So: a way in from the main menu, in this game. No separate page, address or link until he decides.

Built on `feat/tour-menu`, from `feat/second-round` with the landings, the bombs, the breakwater and the tour's circles all joined (`db4a77b`).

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

## Also: four small faults the tour's review left (the reviewer's findings, shown on `a853c97`)
7. An arrow or arrow key pressed while a finger or the mouse still holds the view turned lets the view ease back under the hand (`tourGo` calls `look.release()`). It stays held until that pointer is let go.
8. With reduced motion asked for, an arrow goes through the dark and never flies the quick hop.
9. The end of the lap is dull: from St Catherine's Breakwater to the airport 41 s, and from the airport to St Ouen's Bay 43 s, name nothing. Make both clearly shorter, by a more direct or quicker way, or by a pass of a place already in the list of names that lies on it. No new names. The lap gets no longer.
10. On the desktop the breakwater's head touches or leaves the picture's edge at the first and third quarters of its circle. The whole of it, from the head to the new shore end, stays inside the picture at every quarter on both levels. At the end of Mont Orgueil's circle the hill hides the castle's foot: end sooner, go higher or go round the other way.

Bar for these: `tools/test_tour.mjs` and `tools/qa_tour.mjs` hold each one and fail on the version before; new quarter pictures of the two circles on both levels, looked at.
