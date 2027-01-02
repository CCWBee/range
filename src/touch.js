// RANGE touch layer: the phone's tilt as the aim, a throttle slider, three weapon discs and the
// virtual lock that lets the sim run without a pointer lock.
//
// The sensor maths sits in pure functions above the class so the tests drive it without a DOM:
// earth-up from the W3C angles, a screen frame calibrated from the neutral pose, roll and pitch
// from a sample, and the aim direction the instructor is handed. The class owns the overlay.
import * as THREE from '../vendor/three.module.js';
import { groundHeight } from '../physics.js';
import { RUNWAY, arriving, passing } from '../control.js';
import { AIRPORT } from './airport.js';
import { RANGE_CENTRE, RANGE_LEG_RADIUS, landingLeg, stallWarning, leavingBox } from './hud.js';
import { stage, wayUp, apart } from './stage.js';

const V3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const clamp = THREE.MathUtils.clamp;
const DEG = Math.PI / 180;

// Deadzones, tilt limits and what they map to.
export const ROLL_DEAD = 2 * DEG, ROLL_LIMIT = 40 * DEG, AZIMUTH_MAX = 50 * DEG;
export const PITCH_DEAD = 2 * DEG, PITCH_LIMIT = 25 * DEG, ELEVATION_MAX = 25 * DEG;
// Pushing away reaches further than pulling: a held push to 55 is a dive the instructor can fly. A pull is an angle of climb up to
// HAUL_FROM of its range; from there to HAUL_FULL it turns into a pull that goes on for as long as it is held.
export const ELEVATION_DOWN = 55 * DEG;
export const HAUL_FROM = .7, HAUL_FULL = .85;
// The sensor's reading is smoothed over the first of these times while the hand is still, which keeps its tremble out, and over the second
// while the hand is moving, between these two distances behind it: smoothing a real movement is only delay.
const SMOOTHING = 0.08, SMOOTHING_MOVING = 0.025, MOVING_FROM = 1 * DEG, MOVING_TO = 5 * DEG;
const DRAG_GAIN = 1.6, LOOK_GAIN = 0.006, SENSOR_WAIT = 1500;
// Where the picture is held to the phone: in flight, a way up within this many degrees of end for end from level for this many
// seconds is a phone turned over and not a bank. The portrait lock note stands for this many seconds of flight.
const END_FOR_END = 45, END_FOR_END_TIME = 1.5, LOCK_NOTE_TIME = 6;
// Where the picture is held to the phone, a phone further than this from the hold has not been turned to it, and after this many
// seconds of a flight that it gets no answer from, it is asked to be. A frame carried from the last sortie counts towards the
// portrait lock note once the phone has kept that near its level for this many seconds of flight.
const NOT_YET_TURNED = 45, TURN_ASK_TIME = 2, CARRIED_TIME = .5;
// The neutral pitch of a frame taken from a phone that may have been moving is taken again once the lean has kept within this
// for this many seconds of readings no further apart than the gap, and eased to at this rate, in radians a second.
const LEAN_STILL = 4 * DEG, LEAN_TIME = .5, LEAN_GAP = .25, LEAN_EASE = 20 * DEG;

// The whole legend vocabulary of the three caps and of the throttle's gate column. A cap word is no
// wider than the 52 px of usable cap as the page's own letters set it, and a gate word has five
// letters at most, asserted in tools/test_touch.mjs, so a word cannot be added that will not fit.
// What a cap with its weapon in the air says: in place of a store's name, or under the seeker's state.
const HOLD_LEGEND = 'HOLD';
export const CAP_LEGENDS = ['GUN', 'AGM', 'SALVO', 'SEEKER', 'WARMING', 'SEARCH', 'LOCKING', 'FIRE', HOLD_LEGEND];
// What an offering cap says aloud after its weapon's name.
const OFFERED = {
  flying: 'in the air. Hold to follow it.',
  on: 'in the air. Tap to switch the seeker off, hold to follow it.',
  off: 'in the air. Tap to switch the seeker on, hold to follow it.',
  locked: 'locked. Tap to fire, hold to follow the one in the air.',
};
export const GATE_LEGENDS = { mil: 'MIL', idle: 'IDLE', brake: 'BRAKE' };

// What a press on the weapon mode switch leaves chosen, true for salvo: the word tapped, or the other one where no word was, as by
// a key, a controller or a click made without a pointer.
export const chosenMode = (salvo, word) => (typeof word === 'boolean' ? word : !salvo);

// A cap's numeral line is always a bare number: the rounds and heavy stores left, the missiles left, or
// the seconds of a reload once the cap has gone dim and the numeral amber.
export const countdown = (seconds, elapsed = 0) => String(Math.max(1, Math.ceil(seconds - elapsed)));

// The key the first flight is remembered under. Absent or unreadable means a first flight, so a
// private window and a refused localStorage both get the coaching.
const FLOWN_KEY = 'range.flown';
// And the key that says the last landing lost the aircraft: whoever it was is told of the wheels on the way in, until one ends well.
const MISSED_KEY = 'range.missed';

// Earth-up in the device frame: the third row of Rz(alpha) Rx(beta) Ry(gamma). Alpha drops out,
// which is why the compass never enters the steering.
export function upFromOrientation(beta, gamma) {
  const b = beta * DEG, g = gamma * DEG;
  return V3(-Math.cos(b) * Math.sin(g), Math.sin(b), Math.cos(b) * Math.cos(g));
}

// The screen frame from the neutral sample: screen-up is where earth-up projects onto the screen
// plane at capture, screen-right is that turned clockwise as the player sees it. A flat phone has
// no such projection, so there the orientation angle decides.
export function calibrate(u0, screenAngle = 0) {
  const xy = Math.hypot(u0.x, u0.y);
  let sUp;
  if (xy >= 0.2) sUp = new THREE.Vector2(u0.x / xy, u0.y / xy);
  else { const t = screenAngle * DEG; sUp = new THREE.Vector2(Math.sin(t), Math.cos(t)); }
  return { sUp, sRight: new THREE.Vector2(sUp.y, -sUp.x), neutralPitch: Math.atan2(u0.z, xy) };
}

// The way up a frame has as level, and the frame that has a given one, whatever the pose.
const upOf = (frame) => Math.atan2(frame.sUp.x, frame.sUp.y) / DEG;
function levelAt(up, neutralPitch) {
  const sUp = new THREE.Vector2(Math.sin(up * DEG), Math.cos(up * DEG));
  return { sUp, sRight: new THREE.Vector2(sUp.y, -sUp.x), neutralPitch };
}

// How far a sample leans back from the screen's plane.
const leanOf = (u) => Math.atan2(u.z, Math.hypot(u.x, u.y));

// Roll and pitch of a sample against the frame, in radians. Right edge down is positive roll; the
// top edge tipped away from the player is positive pitch. Pitch is measured against the whole
// in-plane magnitude, not the screen-up component alone, so a pure roll reads as no pitch.
export function tiltFromUp(u, frame) {
  const a = u.x * frame.sRight.x + u.y * frame.sRight.y;
  const b = u.x * frame.sUp.x + u.y * frame.sUp.y;
  return { roll: Math.atan2(-a, b), pitch: Math.atan2(u.z, Math.hypot(a, b)) - frame.neutralPitch };
}

// One step of the smoothing, from where it is towards the reading.
function follow(from, to, dt) {
  const moving = THREE.MathUtils.smoothstep(Math.abs(to - from), MOVING_FROM, MOVING_TO);
  return from + (to - from) * (1 - Math.exp(-dt / (SMOOTHING + (SMOOTHING_MOVING - SMOOTHING) * moving)));
}

// Deadzone, a mild expo and the limit. Tilt, dead and limit in radians; the result is -1 to 1.
export function shape(tilt, dead, limit) {
  const m = Math.abs(tilt);
  if (m <= dead) return 0;
  const x = clamp((m - dead) / (limit - dead), 0, 1);
  return Math.sign(tilt) * (0.6 * x + 0.4 * x * x);
}

// What the phone asks for. The direction is for whatever wants to know where the aim is; the instructor flies by the rest, since the
// aim goes round with the aircraft and is no place to turn to. `lean` and `lift` are fractions of the range, right and pulled being
// positive; `tilt` is how far the phone itself is leaned, in radians either way; `climb` is the angle of the path, `pull` how much of the going pull there is and `strain` how hard it is.
class TiltAim extends THREE.Vector3 {
  constructor() { super(); this.azimuth = 0; this.lean = 0; this.tilt = 0; this.lift = 0; this.climb = 0; this.pull = 0; this.strain = 0; }
  clone() { return Object.assign(new TiltAim(), this); }
}
const _forward = V3(), _up = V3();

// The aim the instructor is handed: the path heading plus the azimuth, at an absolute elevation
// above the horizon. Neutral tilt is therefore level flight, and a held pull is a climb at that
// angle. In the last part of the pull it is ahead of the nose and above it, wherever that points, so that
// nothing happens to it as the heading swaps ends at the top of a loop.
// `roll` is the phone's own lean, which the player's setting may have made more of.
export function aimFromTilt(flight, azimuth, elevation, roll = 0) {
  const speed = flight.velocity.length(), forward = _forward.set(0, 0, -1).applyQuaternion(flight.attitude), aim = new TiltAim();
  let ref = speed >= 40 ? flight.velocity : forward;
  if (Math.hypot(ref.x, ref.z) < 0.15 * ref.length()) ref = forward;
  const heading = Math.hypot(ref.x, ref.z) > 1e-6 ? Math.atan2(ref.x, -ref.z) + azimuth : azimuth;
  const c = Math.cos(elevation);
  aim.set(Math.sin(heading) * c, Math.sin(elevation), -Math.cos(heading) * c);
  aim.azimuth = azimuth;
  aim.lean = clamp(azimuth / AZIMUTH_MAX, -1, 1);
  // Of a lean and the one that would ask for as much at the ordinary setting, the further.
  const l = Math.abs(aim.lean); aim.tilt = l && Math.max(Math.abs(roll), ROLL_DEAD + (ROLL_LIMIT - ROLL_DEAD) * (Math.sqrt(.36 + 1.6 * l) - .6) / .8);
  aim.lift = clamp(elevation / (elevation < 0 ? ELEVATION_DOWN : ELEVATION_MAX), -1, 1);
  aim.climb = Math.min(elevation, HAUL_FROM * ELEVATION_MAX);
  const past = clamp((aim.lift - HAUL_FROM) / (HAUL_FULL - HAUL_FROM), 0, 1);
  aim.pull = past * past * (3 - 2 * past);
  aim.strain = clamp((aim.lift - HAUL_FROM) / (1 - HAUL_FROM), 0, 1);
  if (aim.pull > 0 && !flight.onGround) aim.lerp(_up.set(0, 1, 0).applyQuaternion(flight.attitude).multiplyScalar(.4).add(forward), aim.pull * (1 - Math.abs(aim.lean))).normalize();
  return aim;
}

// The one label of the seeker button, from the engagement state.
export function seekerLabel(seeker, remaining, reloadTime = 0) {
  if (remaining <= 0) return `RELOAD ${countdown(20, reloadTime)}`;
  if (!seeker.enabled) return 'SEEKER';
  if (seeker.warm < 1) return 'WARMING';
  if (seeker.locked) return 'FIRE';
  if (seeker.target) return 'LOCKING';
  return 'SEARCH';
}

// The two lines of the seeker cap. The vocabulary is seekerLabel's; this only decides which line
// each part goes on and which class the cap takes, so the numeral line is always a number.
export function seekerParts(seeker, remaining, reloadTime = 0) {
  const label = seekerLabel(seeker, remaining, reloadTime);
  if (label.startsWith('RELOAD')) return { legend: 'SEEKER', value: `${label.slice(7)} s`, state: 'dim' };
  if (label === 'FIRE') return { legend: 'FIRE', value: String(remaining), state: 'locked' };
  if (label === 'SEEKER') return { legend: 'SEEKER', value: String(remaining), state: 'resting' };
  return { legend: label, value: String(remaining), state: label === 'WARMING' ? 'warming' : 'lit' };
}

// The wheels, once a step. They come down by themselves on the way in to the runway, whoever flies, and go up again after a
// take-off or a landing that was not made. What the hand has asked for stands until the next take-off or landing.
export function autoGear(flight) {
  if (flight.onGround || flight.crashed) { flight.gearByHand = false; flight.gearMoved = null; flight.climbFrom = 0; flight.by = flight.byAt = flight.trend = 0; return flight.gear; }
  // It is a pass only once it has gone on for a while, and a landing again as soon as the throttle is shut or the ground is close.
  // Holding a height by hand rises and falls a few metres a second, so it is the climb over several seconds that counts.
  const gone = Math.max(0, flight.airborneTime - flight.byAt); flight.byAt = flight.airborneTime; flight.trend += (flight.velocity.y - flight.trend) * (1 - Math.exp(-gone / 4));
  flight.by = passing(flight) ? Math.min(1, flight.by + gone / 2) : 0;
  if (flight.gearByHand) return flight.gear;
  const agl = flight.position.y - groundHeight(flight.position.x, flight.position.z), t = flight.airborneTime;
  // Up once it is going away fast, or in a climb it has the power to keep up: a moment's climb on the approach, or a bounce, leaves the
  // wheels where they are.
  const rising = flight.verticalSpeed > 4 && flight.slopeToSpare() > .04; if (!rising) flight.climbFrom = t; const climbing = rising && t - (flight.climbFrom ?? 0) > 2, lined = Math.abs(flight.position.x - RUNWAY.x) < 400 && flight.position.z > RUNWAY.north && flight.position.z < RUNWAY.south + 4500;
  const leaving = climbing || (!flight.landed && t < 25) || (!lined && flight.ias > 1.08 * flight.spec.gearSpeed / 3.6);
  // A pass flown on past the runway, level, has gone as well, and one that only came down to pass is seen for it sooner.
  const moved = flight.gearMoved; if (moved && !moved.up && arriving(flight)) moved.seen = t; const by = moved && flight.by > .75, passed = moved && !moved.up && (by || t - moved.seen > 8 && flight.verticalSpeed > -1);
  if (flight.gear && (leaving && flight.verticalSpeed > 0 || passed) && t > 3 && (by || agl > 50)) { flight.gear = false; flight.gearMoved = { up: true, at: t }; }
  else if (!flight.gear && t > 25 && arriving(flight)) { flight.gear = true; flight.gearMoved = { up: false, at: t, seen: t }; }
  return flight.gear;
}

// The gear key or button. Pressed just after the wheels began to move by themselves it was meant for that move, and does not turn them back:
// longer after a take-off, when a pilot used to raising them reaches for the key.
export function pressGear(flight) {
  if (flight.onGround || flight.crashed) return;
  if (flight.gearMoved && flight.airborneTime - flight.gearMoved.at < (flight.gear ? 2 : 5) && flight.gearMoved.up === !flight.gear) return;
  flight.gear = !flight.gear; flight.gearMoved = null;
  // Asking for what would happen here anyway leaves the wheels to come down by themselves later. Just off the ground that is up.
  flight.gearByHand = flight.gear !== (flight.airborneTime > 25 && arriving(flight));
}

// The keyboard's part of the command, from the slider: the desktop's Ctrl-at-idle brake rule.
export function throttleCommands(throttle, flight) {
  return {
    throttle: 0, pitch: 0, roll: 0, yaw: 0, airbrake: false,
    brake: throttle <= 0.001 && !!flight.onGround && flight.gearPosition > 0.95,
  };
}

// SEEKER / FIRE: off turns it on, locked fires, on without a lock turns it off.
export function seekerPress(engagement, flight) {
  const s = engagement.seeker;
  if (flight.crashed) return 'inhibited';
  if (engagement.remaining <= 0) return 'reloading';
  if (!s.enabled) { engagement.toggleSeeker(); return 'on'; }
  if (s.locked) return engagement.launch(flight) ? 'launched' : 'inhibited';
  engagement.toggleSeeker();
  return 'off';
}

export class Touch {
  // Coarse pointer and no hover, or ?touch=1; ?touch=0 forbids it.
  static wanted() {
    if (typeof matchMedia === 'undefined' || typeof location === 'undefined') return false;
    const q = new URLSearchParams(location.search).get('touch');
    if (q === '0') return false;
    if (q === '1') return true;
    return matchMedia('(pointer: coarse)').matches && !matchMedia('(hover: hover)').matches;
  }

  constructor(input, canvas) {
    this.input = input;
    this.canvas = canvas;
    this.active = false;
    this.sensors = false;
    this.frame = null;
    this.sample = null;
    this.roll = 0; this.pitch = 0;
    this.azimuth = 0; this.elevation = 0;
    this.throttle = 0;
    this.armed = 0;
    this.fallbackNoted = false;
    // The held picture: the hold the tilt frame was taken in, whether a frame is being waited for and for how much of the flight,
    // the lean still to be taken again and whether a reading has come since it was looked at, how long the phone has been the other
    // way up, the page's angle and the hold last seen, and the portrait lock note.
    this.captured = 0;
    this.waited = false;
    this.unanswered = 0;
    this.settling = null;
    this.heard = false;
    this.framed = false;
    this.atLevel = 0;
    this.asIs = false;
    this.turnedFor = 0;
    this.seen = null;
    this.lockSaid = false;
    this.lockFor = 0;
    this.pageLocked = false;
    // The screen never sleeps while the sortie runs. wakeWanted is the intent the edge detector
    // compares against; wakePending is the request still in flight.
    this.wakeLock = null;
    this.wakePending = null;
    this.wakeWanted = false;
    this.watched = false;   // something is looked at with nothing flown, and the screen stays on for that too
    // A player who has flown before is not coached. Read once, and a storage that throws (a
    // private window, blocked site data) reads as a first flight.
    this.veteran = false;
    this.missed = false; this.landing = false;
    try { this.veteran = localStorage.getItem(FLOWN_KEY) === '1'; this.missed = localStorage.getItem(MISSED_KEY) === '1'; } catch { /* first flight */ }
    this.flownWritten = false;
    this.handlers = {};
    this.labels = {};
    const $ = (id) => document.getElementById(id);
    const value = (id) => $(id).querySelector('.value');
    this.el = {
      touch: $('touch'), track: $('quadrant'), slot: $('throttleSlot'),
      fill: $('throttleFill'), lever: $('throttleLever'),
      throttleLabel: $('throttleLabel'), throttleValue: $('throttleValue'),
      gun: $('gunButton'), bomb: $('bombButton'), seeker: $('seekerButton'),
      gunValue: value('gunButton'), bombValue: value('bombButton'),
      seekerName: $('seekerButton').querySelector('.name'), seekerValue: value('seekerButton'),
      bombName: $('bombButton').querySelector('.name'),
      pause: $('pauseTouch'), recentre: $('recentre'),
    };
    // Whether the page's caps can say to hold them (its body says so), and the weapon in the air each one offers to follow now.
    this.watches = document.body?.dataset?.watch !== undefined;
    this.offered = { bomb: null, seeker: null };
    this.onOrientation = this.onOrientation.bind(this);
    this.bind();
  }

  on(name, handler) { this.handlers[name] = handler; }
  fire(name, value) { return this.handlers[name] ? this.handlers[name](value) : undefined; }

  // The one gesture: permission on iOS, fullscreen where a browser has it for a page (an iPhone's has not, and
  // there the page fills the screen when opened from the Home Screen), a landscape lock on Android, the virtual
  // lock, and the overlay. The synchronous part runs inside the tap; the rest may reject.
  enter() {
    if (this.active) return;
    this.active = true;
    // On the start screen the frame may have been taken from a phone on its way to the hand.
    if (stage.turns) this.recentre();
    document.body.classList.add('touch');
    this.input.virtualLock = true;
    this.el.touch.classList.remove('hidden');
    this.armed = performance.now();
    const Orientation = window.DeviceOrientationEvent;
    const listen = () => window.addEventListener('deviceorientation', this.onOrientation, true);
    if (Orientation && typeof Orientation.requestPermission === 'function') {
      // The question lies over the page until it is answered, so whatever is worth seeing waits for that.
      this.asking = true; this.armed = 0;
      Orientation.requestPermission().then((state) => { if (state === 'granted') listen(); }).catch(() => {}).then(() => { this.asking = false; this.armed = performance.now(); });
    } else listen();
    try { document.documentElement.requestFullscreen?.({ navigationUI: 'hide' })?.catch?.(() => {}); } catch { /* not offered */ }
    // A lock the browser takes turns the page itself, so no turn of the page is then news of the player's own lock. The turn
    // can come before the answer: a lock asked for counts until it is refused.
    try {
      const lock = screen.orientation?.lock?.('landscape');
      this.pageLocked = !!lock;
      lock?.catch?.(() => { this.pageLocked = false; });
    } catch { /* not offered */ }
    this.unlockAudio();
    // unlockAudio is synchronous, so the ENTER tap is still the live gesture here, which is the
    // gesture Safari asks for. The flag goes first so the edge detector does not ask again on the
    // very next frame.
    this.wakeWanted = true;
    this.requestWakeLock();
    this.renderThrottle();
  }

  // A page that was already portrait when it loaded never fires the matchMedia change event below,
  // so the sortie would run unpaused behind the rotate veil. Called from the ENTER handler after
  // start(), because the pause handler needs the sortie running to take it.
  pauseIfPortrait() {
    // A picture that turns itself is as good on an upright page as on a wide one.
    if (!this.active || stage.turns || typeof matchMedia !== 'function') return false;
    const portrait = matchMedia('(orientation: portrait)').matches;
    if (portrait) this.fire('pause');
    return portrait;
  }

  // The screen sleeps during tilt play because nothing touches it. Every path is wrapped: an
  // unsupported or a refused lock changes nothing and says nothing, because a line of copy about
  // the browser is not a line about the aircraft.
  requestWakeLock() {
    // wakePending, not just wakeLock: request() is asynchronous, and the resume path asks directly
    // inside the tap while update() asks again on the very next frame. With only the resolved
    // handle guarding it, the second call lands while the first is still pending and the phone
    // takes two locks, of which release() then frees one.
    if (!(this.active || this.watched) || this.wakeLock || this.wakePending) return this.wakePending || Promise.resolve(this.wakeLock);
    try {
      this.wakePending = Promise.resolve(navigator.wakeLock?.request('screen')).then((lock) => {
        if (!lock) return null;
        // A pause or a hide that arrived while the request was in flight: hand the lock straight
        // back rather than storing one nothing will release.
        if (!this.wakeWanted) { try { lock.release?.()?.catch?.(() => {}); } catch { /* gone */ } return null; }
        this.wakeLock = lock;
        // The browser drops the lock itself when the page hides; without this the instance still
        // holds a dead handle and the re-request on resume does nothing.
        lock.addEventListener?.('release', () => {
          if (this.wakeLock !== lock) return;
          this.wakeLock = null;
          // The system can drop a lock while the page stays visible (battery saver, a timer). Ask
          // again while the sortie still wants one: tilt-only flight never touches the screen, so
          // without the lock the display times out to black mid-sortie.
          if (this.wakeWanted && document.visibilityState === 'visible') setTimeout(() => {
            if (this.wakeWanted && !this.wakeLock && !this.wakePending && document.visibilityState === 'visible') this.requestWakeLock();
          }, 1000);
        });
        return lock;
      }).catch(() => null);
      // A settled request must clear the flag whichever way it went, or a refusal locks the layer
      // out of ever asking again.
      return this.wakePending.finally(() => { this.wakePending = null; });
    } catch { this.wakePending = null; return Promise.resolve(null); }
  }

  releaseWakeLock() {
    const lock = this.wakeLock;
    this.wakeLock = null;
    try { lock?.release?.()?.catch?.(() => {}); } catch { /* already gone */ }
  }

  // From a tap on the view or on RESUME. The edge detector would ask for the wake lock on the next frame
  // anyway, but the tap is a live gesture and the frame after it is not, and a browser may want one.
  resume() {
    this.wakeWanted = true;
    this.requestWakeLock();
    this.fire('resume');
  }

  // One place, so every pause source is covered: the PAUSE cap, portrait, a hidden tab, a crash and
  // the restart. The edge is detected here and update() calls it every frame.
  syncWakeLock(paused, watched = false) {
    this.watched = watched;
    const want = (this.active || watched) && !paused;
    if (want === this.wakeWanted) return Promise.resolve(this.wakeLock);
    this.wakeWanted = want;
    if (want) return this.requestWakeLock();
    this.releaseWakeLock();
    return Promise.resolve(null);
  }

  // The first landing or crash is what makes a player a veteran, and it is written once. The flag
  // read at construction is not touched: this sortie keeps the coaching it started with.
  markFlown() {
    if (this.flownWritten) return;
    this.flownWritten = true;
    try { localStorage.setItem(FLOWN_KEY, '1'); } catch { /* nothing to remember it with */ }
  }

  // Whether the last landing lost the aircraft: one lost on the last leg.
  markLanding(flight) {
    if (!flight.crashed && !(flight.landed && flight.onGround)) { this.landing = landingLeg(flight) === 'final'; return; }
    const missed = flight.crashed && (this.missed || this.landing);
    if (missed === this.missed) return;
    this.missed = missed;
    try { if (missed) localStorage.setItem(MISSED_KEY, '1'); else localStorage.removeItem(MISSED_KEY); } catch { /* this visit only */ }
  }

  // On the way in to the airfield with the wheels up, low and slow enough for them to be next.
  comingIn(flight) {
    const { position: p, velocity: v } = flight, dx = AIRPORT.centre[0] - p.x, dz = AIRPORT.centre[1] - p.z, away = Math.hypot(dx, dz);
    return !flight.gear && p.y < 700 && away < 6000 && flight.ias < 167 && v.y < 2 && v.x * dx + v.z * dz > .8 * away * Math.hypot(v.x, v.z);
  }

  // Older iOS keeps Web Audio under the ringer switch until a media element has played, so a
  // tenth of a second of silence goes through one inside the same tap. The WAV is built here
  // rather than shipped: eight kHz, eight bit, 800 samples of silence.
  unlockAudio() {
    try {
      const samples = 800, bytes = new Uint8Array(44 + samples), view = new DataView(bytes.buffer);
      const tag = (offset, text) => { for (let i = 0; i < text.length; i++) bytes[offset + i] = text.charCodeAt(i); };
      tag(0, 'RIFF'); view.setUint32(4, 36 + samples, true); tag(8, 'WAVE'); tag(12, 'fmt ');
      view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, 1, true);
      view.setUint32(24, 8000, true); view.setUint32(28, 8000, true); view.setUint16(32, 1, true); view.setUint16(34, 8, true);
      tag(36, 'data'); view.setUint32(40, samples, true); bytes.fill(128, 44);
      const element = new window.Audio(URL.createObjectURL(new Blob([bytes], { type: 'audio/wav' })));
      element.setAttribute('playsinline', ''); element.volume = 0.01;
      element.play()?.catch?.(() => {});
    } catch { /* no media element, nothing lost */ }
  }

  onOrientation(event) {
    if (event.beta == null || event.gamma == null) return;
    const u = upFromOrientation(event.beta, event.gamma);
    // The hold goes with the phone before there is a tilt frame and while nothing is flying. In flight a bank must not move it,
    // and the reading is only remembered.
    if (!this.frame || !this.flying()) stage.settle(u, undefined, this.level());
    else stage.up = wayUp(u);
    this.followHold();
    if (!this.frame) this.capture(u);
    this.sample = u;
    this.sensors = this.heard = true;
  }

  // Tests and the staged screenshot inject a sample without a device.
  simulate(beta, gamma) { this.onOrientation({ beta, gamma }); }

  // A new sortie starts with the lever at idle, whatever a finger still on it says, and counts and says afresh what is counted
  // and said once a sortie. It keeps the tilt frame: the pose of the moment, a crash or a phone on its way back, is not level.
  // ENTER takes a new one.
  reset() {
    this.throttle = 0; this.endSlide(); this.renderThrottle();
    this.lockSaid = false; this.lockFor = 0; this.framed = false; this.atLevel = 0; this.seen = null; this.turnedFor = 0; this.unanswered = 0;
  }

  recentre(asIs = false) { this.frame = null; this.roll = 0; this.pitch = 0; this.asIs = asIs; this.waited = false; this.settling = null; }

  // The neutral pose. Where the picture is held to the phone, a phone not yet turned to it is waited for: a frame taken then
  // would bank the aircraft hard as it came round. One that has been waited for, or is under a picture drawn sideways in its
  // page, may still be moving: level is the hold's and not the pose's, and the lean is looked at again. RECENTRE takes the
  // pose as it is, and that pose is then the player's own level, whatever the hold's.
  capture(u) {
    // A phone lying flat has no way up of its own, and the hold says which it is.
    const hold = stage.hold;
    let frame = calibrate(u, hold);
    if (!this.asIs && stage.turns) {
      if (apart(upOf(frame), hold) > NOT_YET_TURNED) { this.waited = true; return; }
      if (this.waited || stage.turn % 180) {
        frame = levelAt(hold, frame.neutralPitch);
        this.settling = { lean: frame.neutralPitch, still: 0, quiet: 0, ground: false, to: null };
      }
    }
    frame.own = this.asIs;
    this.frame = frame; this.captured = hold; this.waited = this.asIs = false; this.framed = true;
  }

  flying() { return !!this.input.running && !this.input.paused; }

  // The way up that is level for the player: the hold's, or that of the pose RECENTRE was pressed at. The start screen, where
  // ENTER is still to take a new frame, goes by the hold's.
  level() { return this.active && this.frame?.own ? upOf(this.frame) : stage.hold; }

  // The tilt frame belongs to the hold it was taken in. Only roll is the hold's: another hold turns the frame's level with it and
  // keeps the neutral pitch. The player's own level is turned by as much as the hold was.
  followHold() {
    if (!stage.turns || !this.frame || this.captured === stage.hold) return;
    const { own, neutralPitch } = this.frame;
    this.frame = levelAt(own ? upOf(this.frame) + stage.hold - this.captured : stage.hold, neutralPitch); this.frame.own = own;
    this.captured = stage.hold; this.roll = 0;
  }

  // The lean a frame was taken at may have been passing. It is taken again, once, when the phone has kept still or the wheels
  // leave the ground, and moved to by degrees so that the aircraft is not jerked. Only readings say that a phone is still, and only
  // a flight how it is flown: a pause, or a silence longer than a moment, starts the count again.
  settleLean(dt, flight) {
    const s = this.settling;
    if (!this.flying()) { s.still = s.quiet = 0; this.heard = false; return; }
    const left = s.ground && !flight.onGround;
    s.ground = flight.onGround;
    if (s.to === null) {
      s.quiet += dt;
      if (this.heard) {
        const lean = leanOf(this.sample);
        if (Math.abs(lean - s.lean) > LEAN_STILL || s.quiet > LEAN_GAP) { s.lean = lean; s.still = 0; } else s.still += s.quiet;
        s.quiet = 0; this.heard = false;
      }
      if (!left && s.still < LEAN_TIME) return;
      s.to = leanOf(this.sample);
    }
    const away = s.to - this.frame.neutralPitch, step = LEAN_EASE * dt;
    this.frame.neutralPitch = Math.abs(away) <= step ? s.to : this.frame.neutralPitch + Math.sign(away) * step;
    if (this.frame.neutralPitch === s.to) this.settling = null;
  }

  // The held picture, once a frame.
  watchHold(dt) {
    const flying = this.flying(), { page, hold } = stage;
    // The system turned the page under a flight and the hold did not move: only the phone's portrait lock stops that. Not before
    // this sortie has a tilt frame it has done with, since until then the page may be turning as the phone comes to the picture.
    const armed = this.framed && !this.settling && !this.lockSaid && !this.pageLocked;
    if (armed && this.seen && flying && page !== this.seen.page && hold === this.seen.hold) { this.lockSaid = true; this.lockFor = LOCK_NOTE_TIME; }
    else if (flying && this.lockFor > 0) this.lockFor -= dt;
    this.seen ||= {};
    this.seen.page = page; this.seen.hold = hold;
    const up = flying && this.sample ? wayUp(this.sample) : null, level = this.level();
    // A frame carried from the last sortie does not say that the phone is with the picture: it may be on its way back to it.
    if (!this.framed && this.frame) {
      this.atLevel = up !== null && apart(up, level) <= NOT_YET_TURNED ? this.atLevel + dt : 0;
      this.framed = this.atLevel >= CARRIED_TIME;
    }
    this.turnedFor = up !== null && apart(up, level + 180) <= END_FOR_END ? this.turnedFor + dt : 0;
    if (this.turnedFor >= END_FOR_END_TIME) { this.turnedFor = 0; stage.settle(this.sample, undefined, level); }
    this.followHold();
  }

  // The tilt frame is captured once, so a phone turned to the other landscape (a 180 degree flip)
  // reads its roll near plus or minus pi against the old frame and banks the aircraft hard until
  // the player finds RECENTRE. The next sample after a turn becomes the new neutral instead. Where
  // the picture is held to the phone the hold answers for that, and a turn of the page alone says nothing.
  onScreenTurn() { if (this.active && !stage.turns) this.recentre(); }

  // screen.orientation where the browser has it, the older orientationchange event where it does not.
  bindScreenTurn() {
    const turned = () => this.onScreenTurn();
    const orientation = typeof screen !== 'undefined' ? screen.orientation : null;
    if (typeof orientation?.addEventListener === 'function') orientation.addEventListener('change', turned);
    else window.addEventListener('orientationchange', turned);
  }

  // Once a frame, whatever the sim is doing: the lever's range, the wake lock and the sensor notice.
  update(dt, flight) {
    if (!this.active) return;
    const maxThrottle=flight.spec.throttleMax;
    if(this.maxThrottle!==maxThrottle){
      this.maxThrottle=maxThrottle;this.throttle=Math.min(this.throttle,maxThrottle);this.renderThrottle();
      this.el.track.classList.toggle('propeller',flight.spec.propeller);
      this.el.track.setAttribute('aria-valuemax',Math.round(maxThrottle*100));
      this.el.track.querySelector('.gate.mil').textContent=flight.spec.propeller?'MAX':'MIL';
    }
    // main.js calls frame() on every animation frame whatever stepSim is, so this runs while
    // paused and the release actually happens.
    this.syncWakeLock(this.input.paused);
    if (stage.turns) this.watchHold(dt);
    if (this.settling) this.settleLean(dt, flight);
    if (!this.waited) this.unanswered = 0; else if (this.flying()) this.unanswered += dt;
    // A pause lets go of the lever: its finger must lift and press again after it.
    if (this.input.paused) this.endSlide();
    if (!this.sensors && this.armed && !this.fallbackNoted && performance.now() - this.armed > SENSOR_WAIT) {
      this.fallbackNoted = true;
      this.fire('notice', 'TILT UNAVAILABLE. DRAG TO AIM.');
    }
    if (flight.crashed || (flight.landed && flight.onGround)) this.markFlown();
    this.markLanding(flight);
  }

  // Once a simulation step, before the instructor reads the aim: tilt into the saved aim, the slider
  // into the throttle. The aim is an angle off the heading, so it is taken from the heading at that
  // step; worked out once a frame it trailed the aircraft by as much as the frame was long.
  steer(dt, flight) {
    if (!this.active) return;
    if (this.sensors && this.sample && this.frame) {
      const t = tiltFromUp(this.sample, this.frame);
      this.roll = follow(this.roll, t.roll, dt);
      this.pitch = follow(this.pitch, t.pitch, dt);
      // The player's own setting brings the limits nearer or puts them further off; what they ask for stays the same.
      const gain = this.input.sensitivity ?? 1;
      this.azimuth = shape(this.roll * gain, ROLL_DEAD, ROLL_LIMIT) * AZIMUTH_MAX;
      const lift = -shape(this.pitch * gain, PITCH_DEAD, PITCH_LIMIT);
      this.elevation = lift * (lift < 0 ? ELEVATION_DOWN : ELEVATION_MAX);
      this.input.worldAim = aimFromTilt(flight, this.azimuth, this.elevation, this.roll);
      this.input.pendingMouse.set(0, 0);
    }
    if (!flight.crashed) flight.setThrottle(this.throttle);
  }

  commands(flight) { return throttleCommands(this.throttle, flight); }

  // The caps, from the live state. A legend line carries the state and a numeral line always
  // carries a number. Only changed strings touch the DOM.
  // `view` is the weapon camera: its target is the weapon being followed, over once the hold on its hit has ended.
  render(flight, effects, engagement, view = null) {
    const set = (key, element, text) => { if (this.labels[key] !== text) { this.labels[key] = text; element.textContent = text; } };
    // A spent store's cap counts its seconds, with a unit so that they do not read as rounds.
    const left = (total, elapsed) => `${countdown(total, elapsed)} s`;
    set('gun', this.el.gunValue, flight.rounds > 0 ? String(flight.rounds) : left(12, effects.reload?.rounds));
    set('bomb', this.el.bombValue, flight.bombs > 0 ? String(flight.bombs) : left(25, effects.reload?.bombs));
    // The rocket cap reloads like every other store: dimmed, with the amber countdown.
    const seeker = flight.spec.rockets ? {legend:'ROCKET',value:engagement.rocketsRemaining>0?String(engagement.rocketsRemaining):left(20,engagement.rocketReload),state:engagement.rocketsRemaining>0?'resting':'dim'} : seekerParts(engagement.seeker, engagement.remaining, engagement.reloadTime || 0);
    // A lock does not take the offer away: the seeker finds its target again moments after a launch. The seeker's word is its
    // state, which says what a tap will do (switch it on or off, or fire), so it stays and HOLD goes under it beside the eye.
    // A store's name says nothing of the kind, and HOLD takes its place.
    const bombWatch = this.offer('bomb', effects.bombs, flight, view), seekerWatch = this.offer('seeker', engagement.missiles, flight, view);
    const stated = seekerWatch && !flight.spec.rockets;
    set('bombName', this.el.bombName, bombWatch ? HOLD_LEGEND : engagement.agm > 0 ? 'WARMING' : flight.spec.store.name);
    set('seekerName', this.el.seekerName, seekerWatch && !stated ? HOLD_LEGEND : seeker.legend);
    set('seekerValue', this.el.seekerValue, seeker.value);
    // Spoken, a reloading cap says which weapon it is and that the figure is time.
    const spoken = (key, element, name, value, watch = false) => {
      const seconds = value.endsWith(' s') ? Number(value.slice(0, -2)) : 0;
      const text = watch ? `${name}, ${OFFERED[watch]}` : seconds ? `${name}, reloading, ${seconds} second${seconds === 1 ? '' : 's'}.` : '';
      if ((this.labels[key] || '') === text) return;
      this.labels[key] = text;
      if (text) element.setAttribute('aria-label', text); else element.removeAttribute('aria-label');
    };
    const store = flight.spec.store.name;
    spoken('gunSpoken', this.el.gun, 'Gun', flight.rounds > 0 ? '' : left(12, effects.reload?.rounds));
    spoken('bombSpoken', this.el.bomb, store === 'AGM' ? store : store[0] + store.slice(1).toLowerCase(), flight.bombs > 0 ? '' : left(25, effects.reload?.bombs), bombWatch);
    const locked = seeker.state === 'locked';
    const tapWould = locked ? 'locked' : stated && seeker.state !== 'dim' ? (seeker.state === 'resting' ? 'off' : 'on') : 'flying';
    spoken('seekerSpoken', this.el.seeker, flight.spec.rockets ? 'Rocket' : 'Missile', seeker.value, seekerWatch && tapWould);
    if (locked && !this.wasLocked) navigator.vibrate?.(8);
    this.wasLocked = locked;
    // A lock inhibited on the ground or below 45 m/s is a dimmed cap with a FIRE legend: the lock
    // is real and the launch is not available.
    const inhibited = locked && (flight.onGround || flight.velocity.length() < 45);
    this.el.seeker.classList.toggle('lit', seekerWatch || seeker.state === 'lit' || seeker.state === 'warming');
    this.el.seeker.classList.toggle('warming', seeker.state === 'warming');
    this.el.seeker.classList.toggle('locked', locked);
    // Rockets refuse on the ground, so the Wyvern's cap is dim there, as the bomb cap is.
    this.el.seeker.classList.toggle('dim', !seekerWatch && (seeker.state === 'dim' || inhibited || (flight.spec.rockets && flight.onGround)));
    // The gun is the one cap that lights: a system that is live and powered, only while it fires.
    this.el.gun.classList.toggle('lit', !!this.input.gunHeld && flight.rounds > 0);
    this.el.gun.classList.toggle('dim', flight.rounds <= 0);
    this.el.bomb.classList.toggle('ready', engagement.agm === 0);
    this.el.bomb.classList.toggle('dim', !bombWatch && (flight.bombs <= 0 || flight.onGround));
    if (this.watches) {
      this.el.bomb.classList.toggle('lit', bombWatch);
      this.el.bomb.classList.toggle('watch', bombWatch);
      this.el.seeker.classList.toggle('watch', seekerWatch);
      // The cap stays lit while it offers, so a seeker that is off has its word in the plain ink.
      this.el.seeker.classList.toggle('stated', stated);
      this.el.seeker.classList.toggle('off', stated && (seeker.state === 'resting' || seeker.state === 'dim'));
    }
    // .reloading is what the amber numeral is scoped to, so a cap dimmed for any other reason keeps
    // its numeral in the ink: a store's cap dim on the ground still holds what it held, and a lock
    // inhibited below 45 m/s still has its missiles. Amber means a number is counting down.
    this.el.gun.classList.toggle('reloading', flight.rounds <= 0);
    this.el.bomb.classList.toggle('reloading', flight.bombs <= 0);
    this.el.seeker.classList.toggle('reloading', seeker.state === 'dim');
    // The bottom gate reads BRAKE only when the wheel brake is genuinely applied. It cannot live in
    // renderThrottle(), which takes no flight, so it goes here beside the cap classes and uses the
    // same predicate the command already computes.
    const brake = throttleCommands(this.throttle, flight).brake;
    set('gate', this.el.throttleLabel, brake ? GATE_LEGENDS.brake : GATE_LEGENDS.idle);
    // For a page whose panel goes once the aircraft is away: the brake is something for it to say.
    this.el.track.classList.toggle('braking', brake);
  }

  // Whether a cap says to hold it: while the last weapon of its own is in the air, and, with the finger still on it, while
  // that weapon's hit is watched. A finger still down after a hold has ended is offered nothing until it lifts.
  offer(cap, list, flight, view) {
    if (!this.watches) return false;
    const pressed = this.el[cap].classList.contains('pressed'), followed = view?.target;
    const gone = flight.crashed || this.input.devCamera || (pressed && view?.over);
    const weapon = gone ? null : list[list.length - 1] || null;
    this.offered[cap] = weapon;
    // A heavy store knows whether it is guided, and a missile or a rocket does not.
    return !!weapon || (!gone && pressed && !!followed && ('guided' in followed) === (cap === 'bomb'));
  }

  renderThrottle() {
    const pct = this.throttle / (this.maxThrottle || 1.12) * 100;
    this.el.fill.style.height = `${pct}%`;
    this.el.lever.style.bottom = `${pct}%`;
    this.el.track.classList.toggle('reheat', this.maxThrottle!==1 && this.throttle > 1.0);
    this.el.track.setAttribute('aria-valuenow', Math.round(this.throttle * 100));
    // The commanded power, 0 to 112, shown only while a finger is on the lever. aria-valuenow above
    // still carries the exact figure for tests and assistive technology.
    this.el.throttleValue.textContent = String(Math.round(this.throttle * 100));
  }

  // The sortie's hints, one clause each, in two voices: `voice` is undefined for the instructor's
  // sentence case, 'notice' for the aircraft's own upper case and 'warning' for the stall. A
  // coaching line says nothing at all to a player who has flown before; an act-now line always
  // speaks. The engagement notice still overrides the lot. `watching` is the weapon camera having the
  // view: only what cannot wait is said then.
  hint(flight, effects, paused, instructor = null, watching = false) {
    const say = (text, voice) => ({ text, voice });
    const coach = (text) => say(this.veteran ? '' : text);
    const silent = say('');
    // Both stop screens are silent here: the status block in the middle of the screen already
    // carries the instruction, and printing it a second time on the hint line is two treatments for
    // one fact on a 375 px screen.
    if (paused || flight.crashed) return silent;
    if (this.lockFor > 0 && !stallWarning(flight, instructor)) return say('PORTRAIT LOCK STOPS THE SCREEN TURNING', 'notice');
    // A phone that has not come round to the picture gets no answer from the aircraft, and nothing else would say why.
    if (this.unanswered >= TURN_ASK_TIME && !stallWarning(flight, instructor)) return say('Turn the phone to match the picture, or press RECENTRE.');
    const speed = flight.velocity.length(), knots = flight.ias * 1.94384;
    if (flight.landed && flight.onGround) {
      // Stopped, the screen in the middle says so.
      return speed > 4 ? say('Throttle to idle for the brakes.') : silent;
    }
    if (flight.onGround) {
      if (speed < 3) return coach('Slide the throttle up.');
      // Rotation at 1.12 times the stall speed, which follows the mass (the Wyvern's is lower).
      if (flight.ias < 1.12 * flight.stallSpeed * 0.93) return coach('Tilt to keep it straight.');
      return coach('Pull the phone towards you.');
    }
    // The stall comes before everything else said in the air. Without a tilt there is no phone to tilt.
    if (stallWarning(flight, instructor)) return say(this.sensors ? 'STALL. TILT THE PHONE FORWARDS.' : 'STALL. LOWER THE NOSE.', 'warning');
    if (!this.sensors && this.fallbackNoted && flight.airborneTime < 8) return say('TILT UNAVAILABLE. DRAG TO AIM.', 'notice');
    // The gear comes up by itself and the retraction asked for nothing, so this branch is silent.
    if (flight.gear && flight.airborneTime < 6) return silent;
    if (leavingBox(flight)) return say('Turn back towards the airfield.');
    if (watching) return silent;
    const leg = landingLeg(flight, effects);
    // A lever that gives no more than the way down needs is far enough back, and is not asked for again.
    if (leg === 'final') return say(flight.slopeToSpare() < -.05 ? 'Level the phone and let the aircraft settle.' : 'Throttle back to descend.');
    if (this.missed && this.comingIn(flight)) return say('Throttle back and line up with the runway.');
    const range = flight.position.distanceTo(V3(RANGE_CENTRE.x, flight.position.y, RANGE_CENTRE.z));
    if (range < RANGE_LEG_RADIUS && flight.spec.rockets) return say('Tap ROCKET over the targets.');
    // Nothing is asked for that a press would refuse, and while one is in the air the cap reads HOLD and not this name.
    if (range < RANGE_LEG_RADIUS && flight.bombs > 0) {
      const e = effects.engagement, idle = !(this.watches && effects.bombs?.length);
      if (e?.agm === null) return say(idle ? 'Tap AGM to arm.' : '');
      if (e?.agm > 0) return say('');
      return say(e?.salvo ? (idle && e.boxed?.length ? 'Tap AGM to fire at boxed targets.' : '') : idle && e?.next ? 'Tap AGM once for each target.' : '');
    }
    if (range < RANGE_LEG_RADIUS) return say('Turn back to the airfield.');
    if (leg) return say(leg === 'gear' ? 'Throttle back and line up with the runway.' : 'Throttle back to descend.');
    // Following the coast described the view rather than asking for anything.
    if (flight.position.x > 900) return silent;
    return coach('Tilt to turn, pull to climb.');
  }

  bind() {
    const el = this.el, input = this.input;
    // Keys and the slider act on pointerdown, release on any pointerup or cancel anywhere (a
    // finger sliding off a key still lets go), and never depend on pointer capture, which some
    // browsers refuse. touchmove is cancelled as well so nothing scrolls under a held finger.
    const swallow = (element) => element.addEventListener('touchmove', (event) => event.preventDefault(), { passive: false });
    const press = (element, down, up) => {
      let active = null, since = 0;
      swallow(element);
      element.addEventListener('pointerdown', (event) => {
        event.preventDefault();
        active = event.pointerId; since = event.timeStamp;
        element.classList.add('pressed');
        down(event);
      });
      const release = (event) => {
        if (active === null || event.pointerId !== active) return;
        active = null;
        element.classList.remove('pressed');
        if (up) up(event, (event.timeStamp - since) / 1000);
      };
      window.addEventListener('pointerup', release);
      window.addEventListener('pointercancel', release);
    };
    const mode = document.getElementById('salvoMode');
    if (mode) {
      // SINGLE stands over SALVO. Where the page marks the switch as two words, each large enough to touch, a tap chooses the one
      // under it; otherwise a tap anywhere takes the other. The half is read in the picture, which may be drawn turned within the page.
      press(mode, (event) => {
        const box = stage.box(mode);
        this.fire('mode', mode.dataset?.words === undefined ? undefined : stage.point(event).y >= box.top + box.height / 2);
      });
      mode.addEventListener('click', event => { if (!event.detail) this.fire('mode'); });
    }
    press(el.gun, () => { input.gunHeld = true; }, () => { input.gunHeld = false; });
    // A press on an offering cap waits to see whether it is a tap, and its ring has that long to fill.
    const weapon = (cap) => press(el[cap], () => { el[cap].classList.toggle('waits', !!this.offered[cap]); this.fire(cap); },
      (event, held) => this.fire('releaseWeapon', { cap, tapped: event.type === 'pointerup', held }));
    weapon('bomb'); weapon('seeker');
    press(el.pause, () => this.fire('pause'));
    press(el.recentre, () => this.recentre(true));

    // The slider: the whole panel is the target, the lever follows the finger, on the window so
    // it keeps following once the finger has drifted off the panel. The travel is measured on the
    // slot and not on the panel, because the slot is inset 19 px top and bottom, half the lever's
    // height plus its rounded end, and the lever would otherwise lag the finger by that much at each
    // end.
    const setThrottle = (event) => {
      const r = stage.box(el.slot), { y } = stage.point(event);
      this.throttle = (1 - clamp((y - r.top) / Math.max(1, r.height), 0, 1)) * (this.maxThrottle || 1.12);
      // The foot of the slot is idle. A hair above it the lever looks shut, and the brakes, which want it shut, stay off.
      if (this.throttle < .02) this.throttle = 0;
      this.renderThrottle();
    };
    let sliding = null;
    swallow(el.track);
    el.track.addEventListener('pointerdown', (event) => {
      event.preventDefault();
      if (input.paused) return;
      sliding = event.pointerId;
      el.track.classList.add('sliding');   // reveals the transient numeral in the gate column
      setThrottle(event);
    });
    window.addEventListener('pointermove', (event) => { if (sliding !== null && event.pointerId === sliding && !input.paused) setThrottle(event); });
    this.endSlide = () => { if (sliding !== null) { sliding = null; el.track.classList.remove('sliding'); } };
    const endSlide = (event) => { if (event.pointerId === sliding) this.endSlide(); };
    window.addEventListener('pointerup', endSlide);
    window.addEventListener('pointercancel', endSlide);

    // The view: a tap resumes or restarts, a drag aims when there are no sensors.
    let last = null;
    this.canvas.addEventListener('pointerdown', (event) => {
      if (!this.active) return;
      event.preventDefault();
      if (this.fire('tap') === true) return;
      if (input.paused) {
        this.resume();
        return;
      }
      // With sensors live a drag is free look: the finger swings the camera while the tilt keeps
      // steering, and the view eases back to the flight view when the finger lifts, through the
      // same returningLook decay the desktop's C key uses. Without sensors a drag still aims.
      last = { clientX: event.clientX, clientY: event.clientY, id: event.pointerId };
      this.canvas.setPointerCapture?.(event.pointerId);
      if (this.sensors) input.touchLook = true;
    });
    this.canvas.addEventListener('pointermove', (event) => {
      if (!last || event.pointerId !== last.id || input.paused) return;
      // Both ends through the picture as it is turned now, so that a turn under the finger moves nothing.
      const from = stage.point(last), to = stage.point(event), dx = to.x - from.x, dy = to.y - from.y;
      last.clientX = event.clientX; last.clientY = event.clientY;
      if (this.sensors) {
        input.look.x = clamp(input.look.x + dx * LOOK_GAIN, -2.9, 2.9);
        input.look.y = clamp(input.look.y - dy * LOOK_GAIN, -1.1, 1.1);
        input.returningLook = true;
        return;
      }
      input.pendingMouse.x += dx * DRAG_GAIN * input.sensitivity;
      input.pendingMouse.y += dy * DRAG_GAIN * input.sensitivity;
    });
    // Only the finger that owns the drag ends it.
    const endDrag = (event) => { if (event.pointerId === last?.id) { last = null; input.touchLook = false; } };
    this.canvas.addEventListener('pointerup', endDrag);
    this.canvas.addEventListener('pointercancel', endDrag);

    // Portrait pauses where the picture cannot turn itself; the veil is CSS.
    const portrait = typeof matchMedia === 'function' ? matchMedia('(orientation: portrait)') : null;
    // The return to landscape recentres, since the phone was held differently while the veil was up.
    portrait?.addEventListener?.('change', (event) => {
      if (stage.turns) return;
      if (event.matches && this.active) this.fire('pause');
      else if (!event.matches) this.onScreenTurn();
    });
    this.bindScreenTurn();

    // The layer's own visibility listener, so src/input.js keeps doing exactly what it does now.
    // The hidden path reads document.visibilityState rather than the paused flag, so the order the
    // two listeners run in cannot matter.
    document.addEventListener('visibilitychange', () => {
      if (!this.active && !this.watched) return;
      if (document.visibilityState !== 'visible') { this.wakeWanted = false; this.releaseWakeLock(); }
      else if (!this.input.paused) { this.wakeWanted = true; this.requestWakeLock(); }
    });
  }
}
