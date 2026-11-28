// RANGE adaptive resolution, the decision only. Kept out of main.js because main.js top-level-awaits
// the library and node cannot import it, and because a pure decision belongs where a test reaches it.
// Spec: docs/specs/2026-09-10-range-touch-cockpit.md section 10.4.
//
// The vsync interval is the median of the window, not a constant: 16.7 ms on a 60 Hz phone, 11.1 on
// a 90 Hz one and 8.3 on a 120 Hz one, and no absolute threshold serves all three. A frame worse
// than one and a half medians is the definition of a slow frame that window.range.metrics() already
// reports, so the number read on the phone is the number this function acts on.
export const SLOW_MS = 22;

export function nextPixelRatio(times, ratio, base, floor = 1) {
  if (times.length < 60) return ratio;
  const sorted = times.slice().sort((a, b) => a - b);
  const at = (p) => sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * p))];
  const median = at(0.5), p95 = at(0.95);
  // Round every step: 2 - 0.1 is 1.9000000000000001, and an unrounded ladder never lands on its base.
  const step = (value) => Math.round(value * 10) / 10;
  // A median over SLOW_MS is load rather than a refresh rate: every panel a phone ships with is
  // faster than 22 ms, so a flat slow window, whose p95 equals its median, still steps down.
  if ((p95 > median * 1.5 || median > SLOW_MS) && ratio > floor) return Math.max(floor, step(ratio - 0.1));
  if (p95 < median * 1.15 && median <= SLOW_MS && ratio < base) return Math.min(base, step(ratio + 0.1));
  return ratio;
}

// The ladder for the scene target's MSAA, which the pixel ratio alone never touched: a desktop that
// could not hold its frame rate gave up resolution and kept four samples. Samples go first, from
// the base to two, at an unchanged ratio; only once they are at the floor does the ratio step down.
// Never zero: with no MSAA on the half-float target the aircraft's contact shadow renders as a hard
// black square (the note above the Post construction in src/main.js).
//
// Samples are never put back within a page: whether four would hold is only learned by trying it,
// and trying it on a GPU that has just failed to hold them would reallocate the target every few
// seconds. The ratio still recovers by its own ladder.
export const MIN_SAMPLES = 2;

export function nextQuality(times, ratio, base, floor, samples) {
  // A slow window is a slow window even when the ratio is already on its floor and cannot step, so
  // the question is asked with no floor at all.
  const slow = nextPixelRatio(times, ratio, base, 0) < ratio;
  if (slow && samples > MIN_SAMPLES) return { ratio, samples: MIN_SAMPLES };
  return { ratio: nextPixelRatio(times, ratio, base, floor), samples };
}
