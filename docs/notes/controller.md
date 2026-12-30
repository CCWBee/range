# A game controller in the browser

What a browser gives, read before building (30 December 2026), and what only a real controller can show. The spec is
`docs/specs/2026-12-30-controller.md`.

Claims are marked by where they come from. **Source** is a browser engine's own code. **Standard** is the W3C text or MDN.
**Bug** is the engine's bug tracker. **Third party** is someone else's report, not checked. **Inferred** is reasoned from the
above and not shown anywhere. The pages were read through a summarising fetch, so a quoted line is worth opening before it is
relied on further.

## What a page is given

- `navigator.getGamepads()` returns nothing until the player has made a gesture on the controller, and `gamepadconnected` fires
  then. A page may be refused by its permissions policy (`gamepad`), which throws; the released page's policy does not name it,
  so the default, the page itself, applies. Entries go `null` after a disconnect.
  [Standard: <https://w3c.github.io/gamepad/>, <https://developer.mozilla.org/en-US/docs/Web/API/Navigator/getGamepads>]
- In WebKit the gesture that makes a controller visible is a button press, not a stick.
  [Source: <https://raw.githubusercontent.com/WebKit/WebKit/main/Source/WebCore/platform/gamepad/cocoa/GameControllerGamepadProvider.mm>]
- `mapping` is `"standard"` only for a controller Apple's framework calls an extended gamepad. A, B, X and Y are reported by
  their places (bottom, right, left, top), Options as button 8 and Menu as button 9, with the system's own gestures on them
  turned off. The `id` is the maker's name followed by ` Extended Gamepad`.
  [Source: <https://raw.githubusercontent.com/WebKit/WebKit/main/Source/WebCore/platform/gamepad/cocoa/GameControllerGamepad.mm>]
- Input goes to one page: the one whose web view is first responder in the key window.
  [Source: `UIGamepadProviderIOS.mm` and `UIGamepadProvider.cpp` under <https://github.com/WebKit/WebKit/tree/main/Source/WebKit/UIProcess/Gamepad>]
- A web view once had to be made first responder by the app before a page saw any controller; fixed in May 2024.
  [Bug: <https://bugs.webkit.org/show_bug.cgi?id=269292>]

## What a controller is called

`id` is the only thing that says whose buttons are under the thumbs, and each engine writes it its own way.

| Engine | How it writes `id` | Where found |
| --- | --- | --- |
| Chromium | `Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 09cc)`; `STANDARD GAMEPAD` only when the mapping is | Source: <https://raw.githubusercontent.com/chromium/chromium/main/device/gamepad/gamepad_data_fetcher.cc> |
| Firefox | `054c-09cc-Wireless Controller` (`%04x-%04x-%s`), and `xinput` for an Xbox pad on Windows | Source: `WindowsGamepad.cpp` and `CocoaGamepad.cpp` under <https://github.com/mozilla-firefox/firefox/tree/main/dom/gamepad> |
| WebKit | the maker's name for the model, then ` Extended Gamepad`; no numbers | Source: `GameControllerGamepad.mm`, above |

- The numbers: Sony is `054c` and Microsoft `045e`. Chromium's list holds Sony's `05c4`, `09cc`, `0ce6` and `0df2` and Microsoft's `02ea` and `0b13`.
  [Source: <https://raw.githubusercontent.com/chromium/chromium/main/device/gamepad/gamepad_id_list.cc>] The list does not name them; that `0ce6` and `0df2` are the DualSense and DualSense Edge is Inferred.
- A DualShock 4 in Safari: `DUALSHOCK4 Wireless Controller Extended Gamepad`.
  [Third party: <https://lists.w3.org/Archives/Public/public-webapps-github/2024Apr/0277.html>, which gives the Chromium and Firefox forms of it above too]
  The same with a space (`DUALSHOCK 4`), `DualSense Wireless Controller` and `Xbox Wireless Controller` as WebKit's names are Inferred.
- Firefox's numbers may come without their leading noughts, as in MDN's `810-3-USB Gamepad`, so both forms are read.
  [Standard: <https://developer.mozilla.org/en-US/docs/Web/API/Gamepad/id>]

So `buttonNames` in `src/pad.js` reads a PlayStation pad from Sony's number in either form, or `DualSense`, `DualShock` or `PlayStation` in the name. It draws the four shapes for one, and calls the small left button Create on a DualSense and Share on a DualShock 4.
Everything else reads as an Xbox pad, except Nintendo's (`057e`, or its names), which has a set of its own: its letters sit in other places. The spec names two families; the third is an agent's choice.

## A page kept on the Home Screen

- Nothing in the standard, MDN or WebKit's code read here says a Home Screen page is treated differently.
- One report says an iPhone Home Screen web app is given no controller until the screen has been touched once.
  [Third party, unverified: <https://github.com/NahuelGenchi/dreamports/issues/57>]
  If so, the tap on ENTER or on the loading screen is enough. Only the phone can say.

## A button and the player's hand (sound, full screen, tilt)

- WebKit counts the press that makes a controller visible as the player's own gesture while `gamepadconnected` is dispatched.
  [Source: `GamepadManager.cpp`; Bug: <https://bugs.webkit.org/show_bug.cgi?id=286259>]
  No later button press is a gesture.
- A button press is not user activation for full screen. [Bug: <https://bugs.webkit.org/show_bug.cgi?id=264179>,
  <https://bugs.webkit.org/show_bug.cgi?id=235052>; the standard question is open at <https://github.com/whatwg/html/issues/10347>]
- So the page wakes its sound inside `gamepadconnected`, and again on the first key, tap or finger after a sortie begun by a
  button. A sortie begun by a button on a phone cannot ask for the tilt sensors or for full screen. It asks for the tilt when
  a finger next lifts from the screen, after a drag or a tap (RESUME among them), or at a click, and goes on asking at each
  until the browser answers. A Home Screen page is already full screen. [Inferred: which of those iOS counts as the hand is
  for the phone to show]

- A browser may refuse `navigator.vibrate` on a page no finger has touched, and logs it each time. Nothing else follows from
  it, and an iPhone has no vibration to give. [Seen in the browser check.]

## The tilt sensors

Nothing found says a connected controller changes `deviceorientation`. The page goes on reading it and does not use it while
the controller has the aircraft. [Inferred]

## How the page flies by stick

The stick is handed to the instructor as the keyboard's demands are, so the stall guard and the limits hold. The instructor
takes a demand of a twentieth or less as none, and then follows its aim, so the flying is in the aim `src/pad.js` gives it:

- Both axes at rest: the heading it has, at the angle of climb it was left at.
- While banked past 60 degrees the aim asks for no climb or dive of its own, so the aircraft rolls upright first and pulls
  after. Asked for at once, the kept angle left a Typhoon on its back for nearly eight seconds and a Wyvern or a dive there
  until it met the ground, with the instructor as it stood when this was built. `tools/test_pad.mjs` holds the aim itself, so
  the check does not depend on how the instructor turns toward a large angle.
- The nose alone: the aim is put behind the aircraft in its own plane of symmetry, which asks for no roll, so a held stick
  flies a wings-level loop. (The keyboard with no aim rolls upright part of the way round.)
- The angle kept is the one the path has 0.8 s after the nose is let go; the path is still coming round to the nose until then.

## Worn sticks, and controllers in each other's way

These are choices, not facts about any browser.

- A stick rests where it lay when the controller was first seen, or where it has not moved for 3 s, as long as both its axes
  are within 0.25 of the middle. It is read from there, with both ends still reached, and anything within the dead zone of the
  true middle is at rest too. A thumb that held a light deflection perfectly still for 3 s would be read as a rest; the next
  push past it answers.
- The controller in use stays in use while it is there. Another takes over at a button newly pressed on it, once the first has
  had no new press for a quarter of a second, so that one controller listed twice (a real one and the one a remapping program
  makes of it) says everything once.
- When the one in use goes, the game pauses, though another is connected.
- D-pad down takes the undercarriage over from the automatic rule only while the controller flies.
- On a desktop, once the mouse takes over with no pointer lock, the cursor shows and the hint asks for a click.

## Only the owner's controller can prove

1. The Home Screen page on the iPhone is given the controller at all, with and without a touch first.
2. Its `mapping` is `standard` and the buttons sit where the sheet says.
3. Sound is heard after a sortie begun from the controller.
4. Tilt takes over again after a drag, and the sensors' permission is asked at the first tap of a sortie begun by a button.
5. What its `id` says for the DualShock 4. A name with neither word in it reads as an Xbox pad.
6. That the drawn shapes read at the size of the words on the caps.
7. How the sticks feel: the dead zone (0.12), the curve, the 0.8 s and the figures for a resting stick (0.25 and 3 s) are
   choices, set by figures and not by a hand.
