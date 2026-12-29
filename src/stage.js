// The picture's size, its turn within the page, and the way between a point on the page and a point in the picture. The system
// turns the page round when a phone is banked, which turns the picture against the hand; a page allowed to turn its own picture
// by the difference keeps it still. Until it is allowed, every answer is the plain window's and no style is written.
//
// Angles are degrees, 0, 90, 180 or 270, in the sense of screen.orientation.angle: 90 is the phone turned anticlockwise, its
// top edge to the player's left. `hold` is the angle the picture is fixed to, `turn` how far it is turned clockwise within the page.

const LATE = 300;    // ms a new angle may wait for its new size, or a new size for its angle
const RESHAPED = 2000; // ms a page a quarter from the hold stays so before it is taken for a screen of another shape
const FLAT = .35;    // less of the way up than this in the plane of the screen says nothing about it
const NEARER = 60;   // the way up is within this many degrees of the other hold before that one is taken

export const turnOf = (hold, page) => (hold - page + 360) % 360;
// The two holds that make the picture wider than high on a page of this angle and shape.
export const holds = (page, wide) => (wide ? [page, (page + 180) % 360] : [(page + 90) % 360, (page + 270) % 360]);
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
  // What was last put on the page: its size, its angle and the turn. `read` once the phone has said which way up it is.
  W: 0, H: 0, angle: 0, quarter: 0, held: 0, read: false, late: -1, listening: false, flown: false,

  get width() { return !this.turns ? window.innerWidth : this.quarter % 180 ? this.H : this.W; },
  get height() { return !this.turns ? window.innerHeight : this.quarter % 180 ? this.W : this.H; },
  get turn() { return this.turns ? this.quarter : 0; },
  get hold() { return this.turns ? this.held : pageAngle(); },
  get page() { return this.turns ? this.angle : pageAngle(); },

  allow() {
    this.turns = true;
    Object.assign(this, { W: 0, H: 0, angle: 0, quarter: 0, held: 0, read: false, late: -1, flown: false });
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
    const angle = pageAngle(), wide = W > H;
    // Until the phone has said which way up it is, the hold goes with the page: a wide page is right as it stands, and on an
    // upright one the picture is drawn sideways, which asks for the phone to be turned. A phone that never says (the question
    // refused, no sensor) and has flown keeps on an upright page the hold it flew with. After the first page measured, only the
    // hold's own two ends are followed: a page a quarter from them is one whose angle or size has yet to come.
    const own = wide ? angle : (angle + 90) % 360;
    const follows = !this.W || (!this.read && (wide || !this.flown) && apart(own, this.held) !== 90);
    let held = follows ? own : this.held, quarter = turnOf(held, angle);
    if ((quarter % 180 === 0) === wide) this.late = -1;
    else {
      // The angle and the shape disagree, since one of the two may still be on its way. The shape alone says whether the turn
      // is odd or even, so the last answer stands only while it agrees with the shape. It is the drawing that goes by the
      // shape: the hold is kept, for when the two agree again.
      if (this.late < 0) { this.late = now; setTimeout(() => this.measure(), LATE + 20); }
      if (now - this.late < LATE && (this.quarter % 180 === 0) === wide) return false;
      quarter = wide ? 0 : 90;
    }
    this.held = held; this.angle = angle;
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

  // The way up, from a reading taken while the hold may move. The hold nearest to it is taken, by a clear margin, so that a
  // phone lying flat or held upright keeps what it has. True when the hold changed.
  settle(up, now = performance.now()) {
    if (!this.turns) return false;
    this.read = true;
    const angle = wayUp(up);
    if (angle === null) return false;
    let other = (this.held + 180) % 360;
    // A screen reshaped for good leaves the page a quarter from the hold, and the hold is then one of the page's own two.
    if (this.late >= 0 && now - this.late >= RESHAPED) {
      const [first, second] = holds(this.angle, this.W > this.H);
      other = apart(angle, first) <= NEARER ? first : second;
    }
    if (apart(angle, other) > NEARER) return false;
    this.held = other;
    this.measure();
    return true;
  },
};
