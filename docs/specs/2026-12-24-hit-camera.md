# The weapon camera stays for the kill

## Asked for

The owner, 24 December 2026: "the chase camera when you hit an enemy snaps back to you when you hit but if it holds for up
to 4 seconds on contact in place and like follows the target you can watch it explode and burn down". War Thunder is the
reference.

## Now

`MunitionCamera` in `src/camera.js` follows the weapon while U (or the held weapon cap on the phone) is down. The frame the
weapon expires, `update` returns false and the picture cuts to the player's aircraft, so the hit is never seen.

## Build

1. When the followed weapon hits a target, the camera stays where it is, turns to the target and holds for up to 4 seconds. If the target
   moves off, as a falling aircraft does, the camera goes with it at a distance that frames it (a Tu-95 is 50 m across, a vehicle 6), and
   watches it burn down and strike the ground or sea. If it strikes inside the 4 seconds the camera stays on the impact.
2. Releasing the key or cap returns at once, as now. After 4 seconds the view returns by itself although the key is still down,
   and it does not jump to another weapon until the key is pressed again.
3. A hit that does not destroy the target holds too, on the target as it flies on. A weapon that hits nothing holds on where it
   went off for about 1 second. (Agent's choice, open to change.)
4. No cut from weapon to target: the camera eases on to it, never passes through the ground, a building or the fireball, and
   never turns over. The flash must not white out the picture.
5. The target stays tracked after its mesh is hidden or it respawns: no jump to the respawned one.
6. The player's aircraft flies on as it does now in this view. A crash, reset, pause, lost focus or change of
   aircraft ends or freezes the hold cleanly. The time counts in simulated seconds.
7. The HUD follows the view: tracked marker, kill confirmation readable during the hold, and the existing notice still true.
   No new explanatory text.
8. Several weapons in the air: it holds on the hit of the one being followed.

## The kill itself

The hold makes the death the thing being watched, so it has to be worth 4 seconds: in `src/effects.js` and `src/engagement.js`, a flash, a
fireball that turns to smoke, pieces thrown off, fire that stays attached to the falling aircraft with a trail behind it, a tumble that
differs from kill to kill and suits the type (bomber slow and heavy, helicopter spinning), and a strike on land or water with its own burst. Use the
sprite pools and debris already there. Hit points, damage, respawn times and the flight of the wreck to the ground
stay as the tests hold them. A new enemy model with parts that come away is being built on `feat/enemies`; allow for named parts, do not wait for it.

## Done when

- Tests in `tools/test_engagement.mjs`, failing on the old code: hold after a hit, follow of a falling target, return at 4 s with the key down,
  return on release, a miss, respawn during the hold, pause, reset, the phone's cap.
- The chain passes. A browser capture through the oracle gives a strip of about 8 frames over the 4 seconds for a missile on each of the three
  aircraft, a Paveway on a vehicle and a torpedo on the ship.
