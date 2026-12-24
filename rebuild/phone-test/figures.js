// What the frame intervals of a run come to. Intervals are in milliseconds, and every rate is in frames a second.
const sorted = (list) => [...list].sort((a, b) => a - b);
// The value that the given share of a sorted list does not exceed (nearest rank).
const rank = (list, share) => list[Math.max(0, Math.ceil(list.length * share) - 1)];

// Some browsers give times to the whole millisecond, so a steady 30 comes as gaps of 33 and 34 and a steady 60 as 16 and
// 17. The gaps within a millisecond of the one picked are averaged, which gives the true gap back and leaves a late frame late.
const unrounded = (list, gap) => { const near = list.filter((v) => Math.abs(v - gap) <= 1); return near.length ? near.reduce((n, v) => n + v, 0) / near.length : gap; };

export function figures(intervals) {
  if (!intervals.length) return null;
  const list = sorted(intervals), middle = list.length >> 1, sum = list.reduce((n, v) => n + v, 0);
  const median = list.length % 2 ? list[middle] : (list[middle - 1] + list[middle]) / 2;
  return {
    frames: list.length, seconds: sum / 1000,
    usual: 1000 / unrounded(list, median),
    // One frame in twenty is slower than this.
    slow: 1000 / unrounded(list, rank(list, .95)),
    average: 1000 * list.length / sum,
    longest: list.at(-1),
  };
}

// How often the screen is refreshed, from the times of its refreshes. Some browsers give those times to the whole
// millisecond, so the middle gap alone would read 60 as 59 and 120 as 125: the ordinary gaps are averaged instead.
export function rate(times) {
  const gaps = sorted(times.slice(1).map((v, i) => v - times[i])), middle = gaps[gaps.length >> 1];
  const usual = gaps.filter((v) => v > middle * .6 && v < middle * 1.5);
  return Math.round(1000 * usual.length / usual.reduce((n, v) => n + v, 0));
}

// The second lap against the first, over the legs that both laps have counted frames for. A leg that only one
// lap has would weigh that lap alone, so it is left out of both. The slowest frames of each lap are left out too:
// the first lap has waits for loading that the second has not, and they would hide a slowing.
export const SLOWER = .05;
export function heat(first, second) {
  const both = first.map((_, i) => i).filter((i) => first[i]?.length && second[i]?.length);
  if (!both.length) return null;
  const steady = (lap) => { const all = sorted(both.flatMap((i) => lap[i])); return figures(all.slice(0, Math.ceil(all.length * .95))); };
  const a = steady(first), b = steady(second);
  const change = b.average / a.average - 1;
  return { first: a.average, second: b.average, change, slowed: change < -SLOWER };
}
