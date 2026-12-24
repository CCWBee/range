// What the frame intervals of a run come to. Intervals are in milliseconds, and every rate is in frames a second.
const sorted = (list) => [...list].sort((a, b) => a - b);
// The value that the given share of a sorted list does not exceed (nearest rank).
const rank = (list, share) => list[Math.max(0, Math.ceil(list.length * share) - 1)];

export function figures(intervals) {
  if (!intervals.length) return null;
  const list = sorted(intervals), middle = list.length >> 1, sum = list.reduce((n, v) => n + v, 0);
  const median = list.length % 2 ? list[middle] : (list[middle - 1] + list[middle]) / 2;
  return {
    frames: list.length, seconds: sum / 1000,
    usual: 1000 / median,
    // One frame in twenty is slower than this.
    slow: 1000 / rank(list, .95),
    average: 1000 * list.length / sum,
    longest: list.at(-1),
  };
}

// The second lap against the first, over the legs that both laps have counted frames for. A leg that only one
// lap has would weigh that lap alone, so it is left out of both.
export const SLOWER = .05;
export function heat(first, second) {
  const both = first.map((_, i) => i).filter((i) => first[i]?.length && second[i]?.length);
  if (!both.length) return null;
  const a = figures(both.flatMap((i) => first[i])), b = figures(both.flatMap((i) => second[i]));
  const change = b.average / a.average - 1;
  return { first: a.average, second: b.average, change, slowed: change < -SLOWER };
}
