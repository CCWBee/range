// RANGE gun cadence, the decision only. Kept out of main.js because main.js top-level-awaits the
// library and node cannot import it, and because a rate of fire that must not depend on the frame
// rate is a thing a test can reach.
//
// The timer used to be reset to the period after each shot, which threw away the part of the frame
// that had already run past it: at 40 fps the Typhoon fired 13.3 rounds a second, at 24 fps 12,
// against 15.4 nominal. The leftover now carries into the next period, so the long-run rate is
// 1 / period at any frame rate, and a frame longer than the period fires more than once.
// Each airframe's period is `spec.gun.period` in src/airframes.js.

// `timer` is the time until the next shot is due. Returns the new timer and how many shots fall in
// this frame. While the trigger is up the timer settles at zero (ready), so a press fires at once
// and a long idle does not bank shots. The cap is a guard against a corrupt dt, not a rate limit:
// the main loop never passes more than 0.06 s, which is under either period.
export function advanceGun(timer, dt, firing, period, maxShots = 4) {
  timer -= dt;
  let shots = 0;
  if (firing) {
    while (timer <= 0 && shots < maxShots) { shots++; timer += period; }
    if (timer < 0) timer = 0;
  } else if (timer < 0) timer = 0;
  return { timer, shots };
}
