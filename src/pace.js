// How often a phone draws, and how large. A screen of any refresh rate is drawn to on every nth refresh, as near thirty a
// second as whole refreshes allow, so every picture stays up for the same time. With headroom it can draw faster. The drawing size follows how long the work
// takes. The decisions are here, away from the page, so that a pretended clock can drive them (tools/test_pace.mjs).

const median = (list) => { const s = [...list].sort((a, b) => a - b); return s.length ? s[s.length >> 1] : null; };

// Seconds between refreshes, from the gaps between a run of animation frames in milliseconds. An average, because one browser's
// clock only counts whole milliseconds, and a gap that spans several refreshes counts as several.
export function refreshOf(gaps) {
  const usual = median(gaps); if (!usual) return 1 / 60;
  let time = 0, count = 0;
  for (const gap of gaps) { const n = Math.max(1, Math.round(gap / usual)); if (n > 4) continue; time += gap; count += n; }
  return Math.min(.05, Math.max(1 / 360, time / count / 1000));
}

const LEAST = 24, STEADY = 45, LONG_ENOUGH = 400, TOO_LONG = 1500;
export class Pace {
  // `rate` is what to come nearest to; `cap: false` draws on every refresh.
  constructor({ rate = 30, cap = true } = {}) { this.rate = rate; this.cap = cap; this.refresh = 1 / 60; this.every = 2; this.missed = 0; this.owed = 0; this.recent = []; this.run = this.span = this.asked = 0; this.light = false; this.measure(); }

  // Counts the refreshes again, for which the picture is held still: at the start, and when the page comes back into view.
  measure() { this.boost = false; this.easy = 0; this.failures = 0; this.gaps = []; this.count = 0; this.drift = 0; this.owed = 0; this.last = null; }

  settle(gaps) { this.refresh = refreshOf(gaps); this.every = this.cap ? Math.max(1, Math.round(1 / this.refresh / this.rate)) : 1; this.drift = 0; }

  // A screen that drops to a whole fraction of its old rate gives gaps that are all the same whole number of old refreshes, which is
  // also what a phone too slow by a steady amount gives. The time the work took tells them apart, and only readings made since the
  // gaps began count. Where an undrawn refresh lies between two draws its gap is as long as the rest, so work well inside one gap
  // cannot have caused it; where every refresh is drawn on, the work must have been done a whole old refresh sooner. Low work with
  // uneven gaps is something else holding the page, which the fence does not see: those draws go on counting as late.
  // A page held up evenly by something else is taken for a slower screen, and a smaller picture would not have helped it.
  screen(sizes) {
    if (!this.run) this.asked = sizes.read;
    const work = sizes.works[sizes.works.length - 1], most = this.span < this.every ? .75 * this.span : .9 * (this.span - 1);
    this.light = work !== undefined && work < most * this.refresh * 1000;
    if (this.run < STEADY || !this.light || sizes.read - this.asked < 2 || this.recent.length < STEADY) return;
    this.settle(this.recent); this.recent = []; this.run = 0; this.missed = 0; sizes.clear();
  }

  // Change only at a frame boundary. Use a whole number of refreshes and never trade
  // resolution for the faster cadence. A missed budget returns to the normal rate first.
  budget(active, sizes, dt) {
    if (!this.cap) return;
    if (active) this.screen(sizes); else this.light = false;
    const hz = 1 / this.refresh, normal = Math.max(1, Math.round(hz / this.rate));
    const fast = Math.max(1, Math.ceil(hz / 61)), limit = fast * this.refresh * 1000;
    const work = sizes.works, recent = work[work.length - 1];
    if (!active) {
      this.every = Math.max(normal, Math.round(hz / 15));
      this.rest = this.failures = 0; this.boost = false; this.easy = 0;
      return;
    }
    if (this.every > normal) { sizes.clear(); this.missed = 0; }
    this.rest = Math.max(0, (this.rest || 0) - dt);
    if (this.boost) {
      // The fence includes queueing and the delay before the browser polls it.
      // Once drawing faster, judge actual missed refreshes as well as excessive queueing.
      this.failures = this.missed || recent > Math.min(32, 1.75 * limit) ? this.failures + 1 : Math.max(0, this.failures - .1);
      if (this.failures >= 2 || sizes.at || fast >= normal || !work.length) {
        this.boost = false; this.rest = 30; this.easy = 0; sizes.clear();
      }
    } else {
      // Try the next cadence only when most recent samples leave headroom at this one.
      const budget = Math.min(limit * 1.2, normal * this.refresh * 650);
      let good = 0;
      for (const ms of work) if (ms < budget) good++;
      const fits = fast < normal && !sizes.at && !this.rest && !this.missed &&
        work.length === READINGS && good >= READINGS - 2;
      this.easy = fits ? (this.easy || 0) + dt : 0;
      if (this.easy >= 3) { this.boost = true; this.failures = 0; }
    }
    this.every = this.boost ? fast : normal;
  }

  // Called on every animation frame with its time in milliseconds. Returns 0, or the seconds the picture drawn now stands for:
  // whole refreshes, never the clock's own jitter. `missed` is then how many refreshes late it is.
  next(now) {
    const gap = this.last === null ? null : now - this.last; this.last = now;
    if (gap === null) return 0;
    if (this.gaps) {
      this.gaps.push(gap); const time = this.gaps.reduce((a, b) => a + b, 0);
      if ((this.gaps.length < LEAST || time < LONG_ENOUGH) && time < TOO_LONG) return 0;
      this.settle(this.gaps); this.gaps = null; this.count = 0; return 0;
    }
    const passed = Math.max(1, Math.round(gap / 1000 / this.refresh));
    this.owed += gap / 1000 - passed * this.refresh;
    if (passed < 2 || passed !== this.span) this.run = 0; this.span = passed; if (passed > 1) this.run++;
    this.recent.push(gap); if (this.recent.length > 45) this.recent.shift();
    // A screen that has changed its rate, as one does to save power, shows as a count that runs away from the clock.
    this.drift = this.drift * .98 + gap / 1000 - passed * this.refresh;
    if (Math.abs(this.drift) > 2.5 * this.refresh && this.recent.length === 45) { this.settle(this.recent); this.recent = []; }
    this.count += passed;
    if (this.count < this.every) return 0;
    // What rounding to whole refreshes leaves over on an uneven screen is paid back a little at a time, so that a second stays a second.
    const back = this.owed * .05; this.owed -= back;
    const time = Math.max(.001, this.count * this.refresh + back); this.missed = this.run > 2 && this.light ? 0 : Math.max(0, this.count - this.every); this.count = 0;
    return time;
  }
}

export const SIZES = [1.5, 1.3, 1.15, 1];
const SLOW = 27, EASY = 20, REST = 4, GOOD = 20, MISSES = 4, DRAWS = 60, READINGS = 8, SETTLING = 6;
export class Sizes {
  // Pixels drawn to a point of the page. `most` is what the screen has; `hold` fixes one size for good.
  constructor({ most = 1.5, hold = null } = {}) {
    const fit = SIZES.filter((s) => s <= most + .001);
    this.list = hold ? [hold] : fit.length ? fit : [most]; this.failed = this.list.map(() => 0); this.at = 0; this.read = 0; this.clear();
  }
  get size() { return this.list[this.at]; }
  clear() { this.since = 0; this.good = this.calm = this.slow = 0; this.drawn = 0; this.draws = []; this.works = []; }
  // Everything known so far, to go back to after something that is no part of the sortie.
  keep() {
    const copy = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, Array.isArray(v) ? [...v] : v && typeof v === 'object' ? { ...v } : v])), was = copy(this);
    return () => Object.assign(this, was);
  }
  // A new sortie: the size stays, and what was tried before counts no more.
  again() { this.failed.fill(0); this.clear(); }

  // One reading, in milliseconds, from the start of a frame until the graphics chip had finished it.
  work(ms) { if (this.drawn >= SETTLING) { this.read++; this.works.push(ms); if (this.works.length > READINGS) this.works.shift(); } }

  // After each draw: whether it was late, and the seconds it stands for. Returns the new size, or null to stay.
  next(late, dt) {
    // The first draws at a new size pay for making its pictures.
    this.since += dt; if (++this.drawn <= SETTLING) return null;
    this.draws.push(late); if (this.draws.length > DRAWS) this.draws.shift();
    const work = median(this.works);
    this.good = late || (work !== null && work >= EASY) ? 0 : this.good + dt;
    if (this.since < REST) return null;
    const slow = this.draws.filter(Boolean).length >= MISSES || (this.works.length === READINGS && work > SLOW);
    if (slow && this.at < this.list.length - 1) { this.failed[this.at++]++; this.clear(); return this.size; }
    // A size that has failed twice is not tried again.
    if (this.good >= GOOD && this.at > 0 && this.failed[this.at - 1] < 2) { this.at--; this.clear(); return this.size; }
    return null;
  }
}

// The desktop draws on every refresh, so it has a sixtieth of a second and not a thirtieth. A frame that comes late there is as often the
// browser's doing as the picture's, and a smaller picture would not help it. A reading of the work is no proof alone either: it holds the wait
// behind the frame before, so a card that keeps up with every refresh can read well over one. The size goes down only where many frames are late
// for two seconds on end and the work reads long, or cannot be read. One step takes a tenth off each side, and a machine a long way behind takes two.
// Twenty seconds with next to none late earn a try at the size above, whatever the work reads. After a try that failed the wait is twice as long each time, so a
// machine that is truly behind is hardly troubled and one that was only busy gets its picture back.
// Every drop is a trial, judged by the time between frames and not by the readings, which cannot tell a slow card from a busy page. A gain at the smaller size can also
// mean that the load has gone, so the old size is put back for a moment: only if the frames then slow down again was it the picture, and the smaller size stays. Where the first step gains
// nothing the least size is tried as well, since refreshes round the times up and can hide what one step gave. If that gains nothing either, the picture was not to blame:
// the old size comes back and is left alone until frames have come on time for a while, or come at a plainly different rate, or a long time has gone by. Each trial in vain makes those longer.
// Once the picture has been to blame, a gain is believed without that second look for five minutes, or a card on the edge of a size would be sent up and down for it.
// A try upwards is judged in the same way, so one that fails lasts about a second. The first comes soon after a drop, straight to the size left, for a load that was only passing.
// Each change can be seen, so they are rationed by the minute. Past three nothing new begins downwards, and the picture stays large and a little slow; past six nothing upwards either, for a
// size left low is the worse loss. A trial under way is always finished. A size climbed to and lost again within two minutes, for the second time and after, makes the next climb wait four times as long.
// The first seconds of a sortie are not judged: files still arrive and the ground is brought in, which a smaller picture would not hasten.
const FULL = 18, SPARE = 12, LATE = 22, FEW = 15, ODD = 6, SLOW_FOR = 2, WAIT = 20, DOUBLED = 5, PROVEN = 60, OPENING = 4, LONGEST = 12, LOOK = .8, LOOKED = 12, GAIN = .92, OTHER = 1.25, SOON = 5, KNOWN = 300, MINUTE = 60, DROPS = 3, CLIMBS = 6, LOST = 120, SETTLED = 600;
// The usual time between frames: the mean, since a card a little behind is late only now and then, without the longest tenth, which are stops. `doubt` is the square of how far off it may be.
const usual = (gaps) => {
  const s = [...gaps].sort((a, b) => a - b).slice(0, Math.ceil(gaps.length * .9)), n = s.length, gap = s.reduce((a, b) => a + b, 0) / n;
  return { gap, doubt: s.reduce((a, b) => a + (b - gap) ** 2, 0) / n / n };
};
// Whether one time between frames is shorter than another by enough to be worth having, and by more than chance gives.
const shorter = (a, b) => a.gap < b.gap * GAIN && b.gap - a.gap > 3 * Math.sqrt(a.doubt + b.doubt);
export class DeskSizes extends Sizes {
  constructor({ most = 1, least = .75, hold = null } = {}) {
    super({ most, hold }); this.opened = 0; this.forget(); if (hold) return;
    this.list = []; for (let s = most; s > least + .03; s *= .9) this.list.push(+s.toFixed(3)); this.list.push(Math.min(most, least)); this.failed = this.list.map(() => 0);
  }
  clear() { super.clear(); this.gaps = []; this.looked = 0; }
  // `card` says the picture has been shown to be what holds the frames up, `vain` counts the trials that gained nothing, `left` holds the size after one, `first` is the size to try soon,
  // and `known` the seconds for which a gain is believed at once. `time` is the sortie's own clock, `changes` when the size last changed, `climbed` when it last went up on trial, and `undone` how many climbs were soon lost.
  forget() { this.left = this.first = null; this.vain = this.quiet = this.known = 0; this.card = false; this.time = this.undone = 0; this.climbed = null; this.changes = []; }
  again() { super.again(); this.opened = 0; this.forget(); }
  to(at) {
    if (at > this.at && this.climbed !== null) { if (this.time - this.climbed < LOST) this.undone++; this.climbed = null; }
    this.at = at; this.clear(); this.changes.push(this.time); return this.size;
  }
  // Whether the last minute has had its fill of changes.
  enough(most) { while (this.time - this.changes[0] > MINUTE) this.changes.shift(); return this.changes.length > most; }

  // `gap` is how long the frame before this one took, in seconds, and `arriving` says that files for the first minutes are still on their way.
  next(gap, arriving = false) {
    const whole = Math.min(gap, 1); gap = Math.min(gap, .1); this.opened += gap;
    if (this.opened < OPENING || (arriving && this.opened < LONGEST)) {
      const { trial } = this; this.trial = null; this.clear(); this.since = REST;
      if (!trial || trial.up || this.at === trial.from) return null;
      this.at = trial.from; return this.size;
    }
    if (!arriving) this.opened = LONGEST;
    this.since += gap; this.known -= gap; this.time += whole; if (++this.drawn <= SETTLING) return null;
    // The gaps to compare are kept whole: on a card so slow that every frame takes over a tenth of a second, a cut one would hide what a smaller size gave.
    this.gaps.push(whole); if (this.gaps.length > DRAWS) this.gaps.shift();
    if (this.trial) return this.judge(gap);
    const late = gap * 1000 > LATE; this.draws.push(late); if (this.draws.length > DRAWS) this.draws.shift();
    const read = this.works.length === READINGS, work = median(this.works), behind = this.draws.filter(Boolean).length, full = this.draws.length === DRAWS;
    this.good = (read ? work >= SPARE : late) ? 0 : this.good + gap; this.calm = Math.max(0, this.calm + (behind > ODD ? -gap : gap));
    this.quiet = full && behind <= ODD ? this.quiet + gap : 0; if (this.quiet) this.card = false; if (this.quiet > PROVEN) this.vain = 0;
    if (this.since > PROVEN) this.failed[this.at] = 0; if (this.since > SETTLED) this.undone = 0;
    this.slow = full && behind >= FEW && (read ? work > FULL : !this.works.length) ? this.slow + gap : 0;
    if (this.left) this.wait(gap);
    if (this.since < REST) return null;
    if (this.slow >= SLOW_FOR && this.at < this.list.length - 1 && !this.left && !this.enough(DROPS)) {
      const from = this.at, to = Math.min(this.list.length - 1, from + (read && work > 1.5 * FULL ? 2 : 1));
      if (this.card) this.failed[from]++; else this.trial = { from, to, before: usual(this.gaps.slice(-DRAWS / 2)), sure: this.known > 0 };
      return this.to(to);
    }
    if (this.enough(CLIMBS)) return null;
    if (this.first !== null && this.quiet >= SOON) {
      const to = this.first; this.first = null; if (to < this.at) { this.trial = { from: this.at, up: true, before: usual(this.gaps), calm: this.calm }; return this.to(to); }
    }
    if (this.at > 0 && Math.max(this.good, this.calm) >= WAIT * 2 ** Math.min(DOUBLED, Math.max(0, 2 * this.undone - 2, this.failed[this.at - 1] - 1))) {
      this.trial = { from: this.at, up: true, before: usual(this.gaps) }; this.climbed = this.time; return this.to(this.at - 1);
    }
    return null;
  }

  // After a trial in vain: whether the load has changed enough for another.
  wait(gap) {
    const { left } = this, now = usual(this.gaps.slice(-DRAWS / 2)).gap, more = 2 ** Math.min(DOUBLED, this.vain - 1);
    left.other = now > left.gap * OTHER || now * OTHER < left.gap ? left.other + gap : 0; left.time += gap;
    if (this.quiet >= REST * more || (this.slow && left.other >= SLOW_FOR * more) || left.time >= 2 * WAIT * more) this.left = null;
  }

  // One more frame of a trial. Returns the new size, or null to stay.
  judge(gap) {
    this.looked += gap; if (this.looked < LOOK || this.gaps.length < LOOKED) return null;
    const { trial } = this, { from, to, before } = trial, now = usual(this.gaps); this.trial = null;
    if (trial.up) { // A size that brings late frames back is left at once, and that drop is a trial too: something else may have begun.
      if (!shorter(before, now) || this.gaps.filter((g) => g * 1000 > LATE).length * 4 < this.gaps.length) return null;
      this.trial = { from: this.at, to: from, before: now, sure: true, calm: trial.calm }; return this.to(from);
    }
    if (trial.small) { // The old size again: were the frames any slower for it?
      if (!shorter(trial.small, now)) { this.clear(); return null; }
      this.card = true; this.first = from; this.known = KNOWN; this.failed[from]++; return this.to(to);
    }
    if (shorter(now, before)) {
      if (trial.sure) { // The try made soon is one more than the usual, so it neither counts as a failure nor starts the wait again.
        this.card = true; this.clear(); if (trial.calm === undefined) this.failed[from]++; else this.calm = trial.calm; return null;
      }
      this.trial = { ...trial, small: now }; return this.to(from);
    }
    if (this.at < this.list.length - 1) { this.trial = trial; return this.to(this.list.length - 1); }
    this.vain++; this.left = { gap: now.gap, other: 0, time: 0 }; return this.to(from);
  }
}

// Times one draw in fifteen, from its start until the graphics chip has finished it. The fence is looked at from messages, not
// from the next frame, which would round the answer up to a refresh. Where it cannot be read nothing is reported.
export class WorkClock {
  constructor(gl, seen, { every = 15 } = {}) {
    this.gl = gl; this.seen = seen; this.every = every; this.count = 0; this.from = 0; this.fence = null; this.broken = 0;
    this.bell = new MessageChannel(); this.bell.port1.onmessage = () => this.look();
  }
  begin() { this.from = performance.now(); }
  end() {
    if (this.fence || this.broken > 2 || ++this.count % this.every) return;
    const { gl } = this; if (gl.isContextLost()) return;
    this.fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0); if (!this.fence) { this.broken++; return; }
    gl.flush(); this.start = this.from; this.bell.port2.postMessage(0);
  }
  look() {
    const { gl, fence } = this; if (!fence) return;
    const state = gl.clientWaitSync(fence, 0, 0), took = performance.now() - this.start;
    if (state === gl.TIMEOUT_EXPIRED && took < 250) { setTimeout(() => { if (this.fence === fence) this.look(); }, 2); return; }
    gl.deleteSync(fence); this.fence = null;
    if (state === gl.ALREADY_SIGNALED || state === gl.CONDITION_SATISFIED) { this.broken = 0; this.seen(took); } else this.broken++;
  }
  // A lost context takes its fence with it.
  forget() { this.fence = null; }
}
