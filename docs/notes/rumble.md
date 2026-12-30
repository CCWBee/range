# How a browser drives a controller's motors

Read on 30 December 2026 in Chromium's source at commit `ab0fac4e` (main that day), WebKit's at `e71d4d2d`, and MDN. Everything here is read in code and none
of it measured on a controller: no DualShock 4 or Xbox pad was attached. What was not found out is said so.

## On Windows, Chromium has two ways in

The list of ways is [`gamepad_platform_data_fetcher.h`](https://github.com/chromium/chromium/blob/ab0fac4e08d13cd551b60307860f3b1a04580c2e/device/gamepad/gamepad_platform_data_fetcher.h#L53-L56):
Windows.Gaming.Input, one for Nintendo's, and RawInput. (GameInput is there for Windows 11 behind a feature that is off.)
[`ShouldEnumerateGamepad`](https://github.com/chromium/chromium/blob/ab0fac4e08d13cd551b60307860f3b1a04580c2e/device/gamepad/wgi_data_fetcher_win.cc#L117) in the first of them leaves the DualShock 4 to RawInput.

| | DualShock 4 | Xbox pad |
|---|---|---|
| Who writes to it | Chromium itself, a raw report | Windows, asked through `IGamepad::put_Vibration` |
| By cable | report `0x05`, 32 bytes, motors at bytes 4 (weak) and 5 (strong), 0 to 255 | the same call either way; how Windows carries it is not in Chromium |
| By Bluetooth | report `0x11`, 78 bytes, motors at bytes 6 and 7, a CRC32 at the end | as by cable |
| Told apart by | the version number the device gives: `0x0100` is a cable, 0 is Bluetooth, anything else is written to as if by cable | Chromium does not ask |
| Where | [`dualshock4_controller.cc`](https://github.com/chromium/chromium/blob/ab0fac4e08d13cd551b60307860f3b1a04580c2e/device/gamepad/dualshock4_controller.cc#L344-L410) | [`wgi_gamepad_device.cc`](https://github.com/chromium/chromium/blob/ab0fac4e08d13cd551b60307860f3b1a04580c2e/device/gamepad/wgi_gamepad_device.cc#L20-L26) |

In both the strong motor is the left one and the weak the right. Both take a level and hold it until another is written: neither is told a length.
So `dual-rumble` should work on both pads, by cable and by Bluetooth. A pad that is not genuine and gives another version number over Bluetooth would be written to in the wrong form and stay still.

## The longest effect

Five seconds, the start delay counted in: [`kMaxEffectDurationMillis`](https://github.com/chromium/chromium/blob/ab0fac4e08d13cd551b60307860f3b1a04580c2e/device/gamepad/public/cpp/gamepad.h#L77).
Past that, or with a magnitude outside 0 to 1, Chromium's promise **resolves** with `invalid-parameter` and nothing plays
([`gamepad_haptic_actuator.cc`](https://github.com/chromium/chromium/blob/ab0fac4e08d13cd551b60307860f3b1a04580c2e/third_party/blink/renderer/modules/gamepad/gamepad_haptic_actuator.cc#L89-L118)).
WebKit cuts a longer one to five seconds and rejects a bad magnitude ([`GamepadHapticActuator.cpp`](https://github.com/WebKit/WebKit/blob/e71d4d2da82651ec550434e6b566cf46d27764d5/Source/WebCore/Modules/gamepad/GamepadHapticActuator.cpp#L92-L112)).

## Many short effects in a row

- **A new effect takes over with no gap.** It answers the old one `preempted` and writes its own level, with no zero between, unless it has a start delay, which writes a zero first
  ([`abstract_haptic_gamepad.cc`](https://github.com/chromium/chromium/blob/ab0fac4e08d13cd551b60307860f3b1a04580c2e/device/gamepad/abstract_haptic_gamepad.cc)). So effects overlap here and never have a delay.
- **An effect that ends by itself is ended by the page.** The browser says `complete`, and a task in the page then sends the zero unless another effect was asked for meanwhile. A page that is busy lets the motor run on, and one that sends a level
  only when it changes loses it at the end of the first effect. So a held level is sent again before it runs out, and the end is an explicit `reset()`, which writes zero at once.
  Because every end is explicit, an effect may be long enough to outlast a slow picture's frames; the price is that a page which hangs leaves the motor on for that long, 300 ms now.
- **They queue; none is dropped.** Every effect is a task on the one thread that also reads the controllers, every 4 ms ([`gamepad_provider.cc`](https://github.com/chromium/chromium/blob/ab0fac4e08d13cd551b60307860f3b1a04580c2e/device/gamepad/gamepad_provider.cc#L78)).
  For a DualShock 4 the write is waited for there, [up to 100 ms](https://github.com/chromium/chromium/blob/ab0fac4e08d13cd551b60307860f3b1a04580c2e/device/gamepad/hid_writer_win.cc#L59), so on a slow Bluetooth link one effect a frame could hold up
  the sticks as well as the effects behind it. That is the reason for the limit of about twenty a second. How long a real write takes was not measured, and no Chromium bug about it was found.

## What it answers

| | Chromium | WebKit |
|---|---|---|
| Not supported | resolves `not-supported` | rejects `NotSupportedError` |
| Controller gone | rejects, with no reason given | resolves `preempted` |
| Page hidden | no check found in the actuator; MDN says it is refused | resolves `preempted`, and stops what plays |
| Asking first | `effects` lists them; there is no `canPlayEffectType` | `canPlayEffectType` |

`src/rumble.js` asks whichever is there, and otherwise tries once and believes the refusal.

## Elsewhere

- **iPhone:** the actuator needs `HAVE_WIDE_GAMECONTROLLER_SUPPORT`, which is set [for the Mac only](https://github.com/WebKit/WebKit/blob/e71d4d2da82651ec550434e6b566cf46d27764d5/Source/WTF/wtf/PlatformHave.h#L626-L627); [bug 263022](https://bugs.webkit.org/show_bug.cgi?id=263022) is open.
- **Firefox:** the spec's table has no `playEffect` there. Its bug list now has [2105950](https://bugzilla.mozilla.org/show_bug.cgi?id=2105950), rumble for the DualShock 4 over Bluetooth, and
  [2101973](https://bugzilla.mozilla.org/show_bug.cgi?id=2101973), a fault in its rumble on a Mac, both new, so work is under way. Only their titles were read.
- MDN: [`playEffect`](https://developer.mozilla.org/en-US/docs/Web/API/GamepadHapticActuator/playEffect).

## What is left to a hand

Which figures in the table at the head of `src/rumble.js` are right. Two to try first: whether the faintest levels (about .07 to .18) turn the motors at all, since a small motor has a level under which it stands still, and whether
the lock's ticks of 60 ms are long enough for the weak one to come up to speed.
