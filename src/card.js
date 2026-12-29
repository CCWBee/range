// What a phone shows while the game makes sound: the seconds until a missile hits, in one numeral, plain black between them
// where a blank music note would stand, and nothing at all once the page is left. It knows nothing of the page's elements, and a browser that has none of
// this, or refuses it, is left as it was.

export const NAMES = { typhoon: 'Eurofighter Typhoon', wyvern: 'Westland Wyvern' };
// What a browser counts as the player's own hand, on the way down and on the way up: sound may be started from inside these.
const TAPS = ['pointerdown', 'pointerup', 'touchend', 'click', 'keydown'];
// A refusal must not reach the page's error handlers: the next tap asks again.
const quietly = (ask) => { try { ask()?.catch?.(() => {}); } catch { /* refused */ } };

// One numeral as tall as a square of 512 allows, or the square alone for 0.
export function numeral(n, page = document) {
  const canvas = page.createElement('canvas'), g = canvas.getContext('2d');
  canvas.width = canvas.height = 512; g.fillRect(0, 0, 512, 512);
  if (n) {
    g.fillStyle = '#fff'; g.textAlign = 'center'; g.font = '800 600px -apple-system, "Helvetica Neue", Arial, sans-serif';
    const m = g.measureText(n); g.fillText(n, 256, 256 + (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2);
  }
  return canvas.toDataURL('image/png');
}

export class Card {
  // `sound` gives the sound context once there is one. `state` says where the game stands: `running` once a sortie is on,
  // `paused`, `tour`, and `over` for one that is lost or ended. `pause` stops it as the PAUSE button does.
  // `silent` makes a second sound context that plays nothing, for a phone (see `look`).
  // Make it before the sound context: a browser may ask only a page that has already looked at its media session what to show.
  constructor({ sound, state, pause, silent = null, picture = numeral, page = document, events = window, device = navigator, Metadata = globalThis.MediaMetadata }) {
    Object.assign(this, { sound, state, pause, page, Metadata });
    try { this.session = device.mediaSession; } catch { this.session = null; }
    this.context = null;   // the sound context being listened to
    this.type = null;      // the aircraft the card names
    this.number = 0;       // the numeral it shows, 0 for none
    this.second = null;
    // All of them drawn while the page loads, so that a flight only hands them over.
    try { this.pictures = this.session && Array.from({ length: 10 }, (_, n) => picture(n, page)); } catch { this.pictures = null; }
    if (this.pictures && silent) try { this.second = silent(); } catch { /* the phone looks when it likes */ }
    this.entered = false;
    this.ran = false;      // the context was running when it was last heard from
    this.left = false;     // it was suspended from here, so its stopping is no one's button
    this.changed = this.changed.bind(this);
    this.tapped = this.tapped.bind(this);
    for (const type of TAPS) events.addEventListener(type, this.tapped, true);
  }

  // ENTER: the sortie has its sound from here on.
  enter(type) { this.entered = true; this.watch(); this.wake(); this.show(type); }

  show(type) {
    if (!this.entered || type === this.type || !NAMES[type]) return;
    this.type = type; this.set();
  }

  // The seconds left, or 0. Asked every frame; only a change is sent.
  count(number) {
    if (!this.entered || number === this.number) return;
    this.number = number; this.set();
    if (this.second) setTimeout(() => this.look(), 60); // a picture still being read goes out as none
  }

  set() {
    if (!this.pictures || !this.Metadata) return;
    try {
      this.session.metadata = new this.Metadata({ title: 'RANGE', artist: NAMES[this.type], artwork: [{ src: this.pictures[this.number], sizes: '512x512', type: 'image/png' }] });
    } catch { /* no card on this browser */ }
  }

  // The phone looks at the picture again only every few seconds, or when any sound starts or stops. So a silent one does.
  look() {
    if (this.page.hidden || this.second.state !== 'running') return;
    quietly(() => this.second.suspend()); quietly(() => this.second.resume());
  }

  wake() { if (this.second && this.second.state !== 'running') quietly(() => this.second.resume()); }

  // The page has been left, or is back. Suspending the sound is what takes the game out of what the phone shows as playing.
  hidden(gone) {
    if (gone && this.second) quietly(() => this.second.suspend());
    const context = this.watch();
    if (!context) return;
    if (gone) { this.left = true; quietly(() => context.suspend()); return; }
    if (!this.entered) return;
    // The start screen and the tour have nothing to resume, so their sound comes back by itself if the browser allows it.
    const now = this.state();
    if (!now.running || now.tour) quietly(() => context.resume());
  }

  // A hand on the page starts the sound again, whatever stopped it: leaving, the card's button or the phone itself.
  tapped() {
    if (!this.entered || this.page.hidden || !this.context) return;
    this.left = false; this.wake();
    if (this.context.state !== 'running') quietly(() => this.context.resume());
  }

  watch() {
    let context;
    try { context = this.sound(); } catch { return null; }
    if (context && context !== this.context) {
      this.context = context;
      context.addEventListener?.('statechange', this.changed);
      this.changed();
    }
    return context;
  }

  // The card's pause button stops the sound and says so only through the context's state. A stop that was not asked for
  // here, in flight and in view, pauses the game. Only the change counts, or a RESUME still on its way would pause again.
  // The tour only loses its sound, and a sortie that is over is left alone.
  changed() {
    const running = this.context.state === 'running', stopped = this.ran && !running && !this.left;
    this.ran = running;
    if (running) this.left = false;
    if (!stopped || this.page.hidden) return;
    const now = this.state();
    if (now.running && !now.paused && !now.tour && !now.over) this.pause();
  }
}
