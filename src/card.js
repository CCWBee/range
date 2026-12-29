// What a phone shows while the game makes sound: a picture of the aircraft and its name, where a blank music note would
// stand, and nothing at all once the page is left. It knows nothing of the page's elements, and a browser that has none of
// this, or refuses it, is left as it was.
import { ART } from './card-art.js';

export const NAMES = { typhoon: 'Eurofighter Typhoon', wyvern: 'Westland Wyvern' };
// What a browser counts as the player's own hand, on the way down and on the way up: sound may be started from inside these.
const TAPS = ['pointerdown', 'pointerup', 'touchend', 'click', 'keydown'];
// A refusal must not reach the page's error handlers: the next tap asks again.
const quietly = (ask) => { try { ask()?.catch?.(() => {}); } catch { /* refused */ } };

export class Card {
  // `sound` gives the sound context once there is one. `state` says where the game stands: `running` once a sortie is on,
  // `paused`, `tour`, and `over` for one that is lost or ended. `pause` stops it as the PAUSE button does.
  // Make it before the sound context: a browser may ask only a page that has already looked at its media session what to show.
  constructor({ sound, state, pause, page = document, events = window, device = navigator, Metadata = globalThis.MediaMetadata }) {
    Object.assign(this, { sound, state, pause, page, Metadata });
    try { this.session = device.mediaSession; } catch { this.session = null; }
    this.context = null;   // the sound context being listened to
    this.type = null;      // the aircraft the card shows
    this.entered = false;
    this.ran = false;      // the context was running when it was last heard from
    this.left = false;     // it was suspended from here, so its stopping is no one's button
    this.changed = this.changed.bind(this);
    this.tapped = this.tapped.bind(this);
    for (const type of TAPS) events.addEventListener(type, this.tapped, true);
  }

  // ENTER: the sortie has its sound from here on.
  enter(type) { this.entered = true; this.watch(); this.show(type); }

  show(type) {
    if (!this.entered || type === this.type || !ART[type] || !this.session || !this.Metadata) return;
    try {
      this.session.metadata = new this.Metadata({ title: 'RANGE', artist: NAMES[type], artwork: [{ src: ART[type], sizes: '512x512', type: 'image/png' }] });
      this.type = type;
    } catch { /* no card on this browser */ }
  }

  // The page has been left, or is back. Suspending the sound is what takes the game out of what the phone shows as playing.
  hidden(gone) {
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
    this.left = false;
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
