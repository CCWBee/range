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
// The first seconds of a sortie are not judged: files still arrive and the ground is brought in, which a smaller picture would not hasten.
const FULL = 18, SPARE = 12, LATE = 22, FEW = 15, ODD = 6, SLOW_FOR = 2, WAIT = 20, DOUBLED = 5, PROVEN = 60, OPENING = 4, LONGEST = 12;
export class DeskSizes extends Sizes {
  constructor({ most = 1, least = .75, hold = null } = {}) {
    super({ most, hold }); this.opened = 0; if (hold) return;
    this.list = []; for (let s = most; s > least + .03; s *= .9) this.list.push(+s.toFixed(3)); this.list.push(Math.min(most, least)); this.failed = this.list.map(() => 0);
  }
  again() { super.again(); this.opened = 0; }
  // `gap` is how long the frame before this one took, in seconds, and `arriving` says that files for the first minutes are still on their way.
  next(gap, arriving = false) {
    gap = Math.min(gap, .1); this.opened += gap; if (this.opened < OPENING || (arriving && this.opened < LONGEST)) { this.clear(); this.since = REST; return null; }
    if (!arriving) this.opened = LONGEST;
    this.since += gap; if (++this.drawn <= SETTLING) return null;
    const late = gap * 1000 > LATE; this.draws.push(late); if (this.draws.length > DRAWS) this.draws.shift();
    const read = this.works.length === READINGS, work = median(this.works), behind = this.draws.filter(Boolean).length;
    this.good = (read ? work >= SPARE : late) ? 0 : this.good + gap; this.calm = Math.max(0, this.calm + (behind > ODD ? -gap : gap));
    if (this.since > PROVEN) this.failed[this.at] = 0;
    this.slow = this.draws.length === DRAWS && behind >= FEW && (read ? work > FULL : !this.works.length) ? this.slow + gap : 0;
    if (this.since < REST) return null;
    if (this.slow >= SLOW_FOR && this.at < this.list.length - 1) {
      this.failed[this.at]++; this.at = Math.min(this.list.length - 1, this.at + (read && work > 1.5 * FULL ? 2 : 1)); this.clear(); return this.size;
    }
    if (this.at > 0 && Math.max(this.good, this.calm) >= WAIT * 2 ** Math.min(DOUBLED, Math.max(0, this.failed[this.at - 1] - 1))) { this.at--; this.clear(); return this.size; }
    return null;
  }
}

// In and beside cloud one ray in four is walked each frame and the rest are kept, which softens the cloud a little. Where the work shows that the card has
// room for all of them, all are walked. They at most double a frame, so it takes work under a third of the time there is, and it ends at two thirds.
const ROOM = 1 / 3, TIGHT = 2 / 3;
export class Plenty {
  constructor() { this.on = false; this.frame = 1 / 60; this.works = []; this.rest = 0; this.failed = 0; }
  // Only work done near cloud says anything about cloud.
  work(ms) { this.works.push(ms); if (this.works.length > READINGS) this.works.shift(); }
  // After each draw: the seconds it took, whether cloud is near, and whether the picture has its full size. Returns whether every ray is to be walked.
  next(gap, near, whole) {
    if (!this.on) this.frame += (Math.min(gap, 1 / 60) - this.frame) * .05; this.rest = Math.max(0, this.rest - gap);
    if (!near) { this.works.length = 0; return this.on; }
    const share = this.works.length === READINGS ? median(this.works) / 1000 / this.frame : null;
    if (this.on && (!whole || share > TIGHT)) { this.on = false; this.rest = 30 * 2 ** Math.min(5, this.failed++); this.works.length = 0; }
    else if (!this.on && whole && !this.rest && share !== null && share < ROOM) { this.on = true; this.works.length = 0; }
    return this.on;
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
