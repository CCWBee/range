// The files a server would not give, and when each may be asked for again: after one second, then two, then four, up to five minutes.
// Without the wait a piece of ground that is not there would be asked for in every frame, for as long as it was in view.
//
// Six different files that are not there mean that the server has moved on to another version of the game while this page was open. Then
// nothing new is asked for but a few files after a minute, a few more after two, and so on up to every five. What this page has had before
// may still be fetched, since the browser keeps it.
const MANY = 6;
export class Refused {
  constructor(now = () => performance.now()) { this.now = now; this.files = new Map(); this.had = new Set(); this.gone = new Set(); this.stops = 0; this.until = 0; }
  // `status` is what the server answered; there is none when the line failed, which says nothing about the file.
  add(name, status = 0) {
    const n = (this.files.get(name)?.n || 0) + 1, t = this.now(); this.files.set(name, { n, until: t + Math.min(300, 2 ** (n - 1)) * 1000 });
    if (status === 404) this.gone.add(name); if (status === 404 && this.outdated && t >= this.until) this.until = t + Math.min(300, 60 * 2 ** this.stops++) * 1000;
  }
  came(name) { this.files.delete(name); this.gone.delete(name); this.had.add(name); }
  get outdated() { return this.gone.size >= MANY; }
  stopped(name) { return this.until > this.now() && !this.had.has(name); }
  waits(name) { return this.files.get(name)?.until > this.now() || this.stopped(name); }
  // Whether it has been refused so often, or so much else has, that nothing should be held up for it.
  lost(name) { return this.files.get(name)?.n > 3 || this.stopped(name); }
}
