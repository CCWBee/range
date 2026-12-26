// The files a server would not give, and when each may be asked for again: after one second, then two, then four, up to five minutes.
// Without the wait a piece of ground that is not there would be asked for in every frame, for as long as it was in view.
export class Refused {
  constructor(now = () => performance.now()) { this.now = now; this.files = new Map(); }
  add(name) { const n = (this.files.get(name)?.n || 0) + 1; this.files.set(name, { n, until: this.now() + Math.min(300, 2 ** (n - 1)) * 1000 }); }
  came(name) { this.files.delete(name); }
  waits(name) { return this.files.get(name)?.until > this.now(); }
  // Whether it has been refused so often that nothing should be held up for it.
  lost(name) { return this.files.get(name)?.n > 3; }
}
