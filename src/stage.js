// The picture's size, its turn within the page, and the way between a point on the page and a point in the picture. The system
// turns the page round when a phone is banked, which turns the picture against the hand; a page allowed to turn its own picture
// by the difference keeps it still. Until it is allowed, every answer is the plain window's and no style is written.
//
// Angles are degrees, 0, 90, 180 or 270, in the sense of screen.orientation.angle: 90 is the phone turned anticlockwise, its
// top edge to the player's left. `hold` is the angle the picture is fixed to, `turn` how far it is turned clockwise within the page.
//
// A screen has one shape at angle 0: a phone is upright there, some tablets are wide. That shape settles the only two holds that
// make the picture wider than high, 90 and 270 or 0 and 180, and `hold` is always one of the two.

const RESHAPED = 2000; // ms the angle and the shape disagree with the two holds, without a break, before the two are taken to be wrong
const FLAT = .35;    // less of the way up than this in the plane of the screen says nothing about it
const NEARER = 60;   // the way up is within this many degrees of the other hold before that one is taken

export const turnOf = (hold, page) => (hold - page + 360) % 360;
// The first of the two holds that a page of this angle and shape belongs to: 90 on a phone, 0 on a screen wide at angle 0.
export const sideOf = (angle, wide) => (angle + (wide ? 0 : 90)) % 180;
// The degrees between two angles, the short way round.
export const apart = (a, b) => Math.abs(((a - b) % 360 + 540) % 360 - 180);
// The angle the way up makes in the plane of the screen; null on a phone lying too flat to say.
export const wayUp = (up) => (Math.hypot(up.x, up.y) < FLAT ? null : Math.atan2(up.x, up.y) * 180 / Math.PI);

// A point of a page W by H, in the picture.
export function toPicture(turn, px, py, W, H) {
  if (turn === 90) return { x: py, y: W - px };
  if (turn === 180) return { x: W - px, y: H - py };
  if (turn === 270) return { x: H - py, y: px };
  return { x: px, y: py };
}

export function boxToPicture(turn, box, W, H) {
  // An element that is not laid out reads as nothing whichever way the picture is turned.
  if (!box.left && !box.top && !box.width && !box.height) return { left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0 };
  const a = toPicture(turn, box.left, box.top, W, H), b = toPicture(turn, box.right, box.bottom, W, H);
  const left = Math.min(a.x, b.x), right = Math.max(a.x, b.x), top = Math.min(a.y, b.y), bottom = Math.max(a.y, b.y);
  return { left, top, right, bottom, width: right - left, height: bottom - top };
}

function pageAngle() {
  const angle = (typeof screen !== 'undefined' ? screen.orientation?.angle : undefined) ?? window.orientation ?? 0;
  return (angle + 360) % 360;
}

export const stage = {
  // Whether the picture may turn at all, and what to tell when it has changed its size or its turn.
  turns: false,
  onchange: null,
  // What was last put on the page: its size, the page angle it was drawn for and the turn. `side` is the first of the screen's two
  // holds, `agreed` the last page angle that went with them, `against` since when the page has not. `read` once there has been a
  // reading, and `up` is what the last one said.
  W: 0, H: 0, angle: 0, quarter: 0, held: 0, side: -1, agreed: 0, against: -1, read: false, up: null, listening: false,

  get width() { return !this.turns ? window.innerWidth : this.quarter % 180 ? this.H : this.W; },
  get height() { return !this.turns ? window.innerHeight : this.quarter % 180 ? this.W : this.H; },
  get turn() { return this.turns ? this.quarter : 0; },
  get hold() { return this.turns ? this.held : pageAngle(); },
  get page() { return this.turns ? this.angle : pageAngle(); },

  allow() {
    this.turns = true;
    Object.assign(this, { W: 0, H: 0, angle: 0, quarter: 0, held: 0, side: -1, agreed: 0, against: -1, read: false, up: null });
    if (!this.listening) {
      // Its own listeners, so that a page turned while the game is still loading is followed.
      this.listening = true;
      const again = () => this.measure();
      window.addEventListener('resize', again);
      if (typeof screen !== 'undefined' && screen.orientation?.addEventListener) screen.orientation.addEventListener('change', again);
      else window.addEventListener('orientationchange', again);
    }
    this.measure();
  },

  // Once a frame, and on every word of a turn. True when the picture changed; nothing is made or written when it did not.
  measure(now = performance.now()) {
    if (!this.turns) return false;
    // Pinched larger, the page can read as a smaller window, which it is not. Before the first measure there is nothing to keep.
    if (this.W && (window.visualViewport?.scale ?? 1) >= 1.01) return false;
    const W = window.innerWidth, H = window.innerHeight;
    if (!(W > 0 && H > 0)) return false;
    const angle = pageAngle(), wide = W > H, side = sideOf(angle, wide);
    if (this.side < 0) this.side = this.held = side;
    if (side === this.side) {
      this.against = -1; this.agreed = angle;
      // Until there is a reading a wide page is right as it stands. An upright one keeps what it has.
      if (wide && !this.read) this.held = angle;
    } else {
      // Either the angle or the size has yet to come, or the page was turning when it was first looked at and the two holds are
      // the wrong two. Only the second lasts.
      if (this.against < 0) { this.against = now; setTimeout(() => this.measure(), RESHAPED + 20); }
      if (now - this.against >= RESHAPED) {
        this.side = side; this.against = -1; this.agreed = angle;
        this.held = this.up === null ? (wide ? angle : side) : apart(this.up, side) <= 90 ? side : side + 180;
      }
    }
    // The page the picture is drawn on. The shape is always the truth about the shape: an angle that does not go with it gives way
    // to the last that did, else to the angle of an upright page on this screen, or to the hold on a wide one.
    const page = sideOf(this.agreed, wide) === this.side ? this.agreed : wide ? this.held : (this.side + 90) % 180;
    const quarter = turnOf(this.held, page);
    this.angle = page;
    if (W === this.W && H === this.H && quarter === this.quarter) return false;
    this.W = W; this.H = H; this.quarter = quarter;
    this.apply();
    this.onchange?.();
    return true;
  },

  apply() {
    const { W, H, quarter, width, height } = this, root = document.documentElement, body = document.body.style;
    body.width = `${width}px`; body.height = `${height}px`; body.transformOrigin = '0 0';
    body.transform = quarter === 90 ? `translate(${W}px,0) rotate(90deg)` : quarter === 180 ? `translate(${W}px,${H}px) rotate(180deg)`
      : quarter === 270 ? `translate(0,${H}px) rotate(270deg)` : '';
    root.dataset.turn = String(quarter);
    root.style.setProperty('--w', `${width}px`); root.style.setProperty('--h', `${height}px`);
  },

  // Where an event happened, and where an element stands, in the picture.
  point(event) { return this.turns ? toPicture(this.quarter, event.clientX, event.clientY, this.W, this.H) : { x: event.clientX, y: event.clientY }; },
  box(element) {
    const box = element.getBoundingClientRect();
    return this.turns && this.quarter ? boxToPicture(this.quarter, box, this.W, this.H) : box;
  },

  // The way up, from a reading taken while the hold may move. The other hold is taken when the phone has turned from `level`, the
  // way up the player has as level, to near end for end of it: with the hold's own level, when it is nearer the other hold by a
  // clear margin. A phone lying flat or held upright keeps what it has. True when the hold changed.
  settle(up, now = performance.now(), level = this.held) {
    if (!this.turns) return false;
    this.read = true; this.up = wayUp(up);
    const other = (this.held + 180) % 360;
    if (this.up === null || apart(this.up, level + 180) > NEARER) return false;
    this.held = other;
    this.measure(now);
    return true;
  },
};
