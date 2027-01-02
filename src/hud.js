// RANGE head-up display: the typographic instrument block, the three flight markers, the
// the mark on the next target and the gun pipper, the sortie hints and the crash overlay.
//
// Every element is an instrument with a job. Nothing here is a badge, a pill or a decorative dot.
import * as THREE from '../vendor/three.module.js';
import { clearSight } from './engagement.js';
import { groundHeight } from '../physics.js';
import { JERSEY } from './jersey.js';
import { stage } from './stage.js';

const $ = (id) => document.getElementById(id);
const V3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const clamp = THREE.MathUtils.clamp;

// Every write the HUD makes on a frame goes through these, and each compares against the element's
// live value first: an unchanged attribute or string touches nothing, so the frame queues no style
// work for a value that did not move. Reading the live value rather than a private cache keeps them
// right when another line (toggleHelp, setStatus, reset) wrote the same element.
const setText = (el, value) => { const text = value == null ? '' : String(value); if (el.textContent !== text) el.textContent = text; };
const setAttr = (el, name, value) => { const text = String(value); if (el.getAttribute(name) !== text) el.setAttribute(name, text); };
const setHidden = (el, hidden) => { if (el.hidden !== hidden) el.hidden = hidden; };

const CRASH_REASONS = {
  impact: 'Too hard',
  attitude: 'Rolled over on the ground',
  terrain: 'Flew into rising ground',
  water: 'Hit the water',
  airframe: 'The airframe broke up',
};

export const RANGE_CENTRE = V3(-1000, 0, -4200);
const AIRFIELD_CENTRE = V3(0, 0, -900);

// Metres above the ground or the sea at which the aircraft is well away, and the plain buttons lose their grounds.
const WELL_AWAY = 100;

// The two leg boundaries, exported so the desktop and the touch hint read the same numbers. They
// disagreed at the boundary otherwise, which is worse than either line being wrong on its own.
export const RANGE_LEG_RADIUS = 2600;
// Home when something on the range has been destroyed, or when its heavy stores are gone and there is nothing
// else to attack it with: a torpedo away still leaves the rockets. A reload on the way does not turn it back.
export const returnLeg = (flight, effects) => !!effects && (effects.rangeHit > 0 || ((flight.bombs === 0 || !!effects.bombsSpent) && !flight.spec.rockets));

// How far along the way home, for both tiers' words. 'final': the wheels are down and the aircraft is low and heading at
// the runway, so it is landing whatever it still carries. 'gear': near enough and low enough for the wheels, which
// come down by themselves, to be the next thing. 'home': on the way. Null while there is still something to do at the range.
export function landingLeg(flight, effects) {
  const dx = AIRFIELD_CENTRE.x - flight.position.x, dz = AIRFIELD_CENTRE.z - flight.position.z, away = Math.hypot(dx, dz);
  const { x, y, z } = flight.velocity, over = Math.hypot(x, z);
  if (flight.gear && flight.position.y < 300 && flight.airborneTime > 15 && y < 2 && away < 8000
    && (away < 800 || x * dx + z * dz > .9 * away * over)) return 'final';
  if (!returnLeg(flight, effects)) return null;
  return !flight.gear && flight.position.y < 700 && away < 6000 && flight.ias < 167 ? 'gear' : 'home';
}

// The stall warning both tiers give: stalled, near the airframe's stalling angle, or slow enough that
// the instructor is holding the nose down. The limits of the flying area are shared for the same reason.
export const stallWarning = (flight, instructor) => !flight.onGround && !flight.crashed
  && (flight.stall || flight.alpha > 0.28 + flight.alphaShift || (instructor?.state.stallGuard || 0) > .3);
export const leavingBox = (flight) => Math.abs(flight.position.x) > 11000 || Math.abs(flight.position.z) > 12000;

// The screen that stops the game in the middle: paused, lost or landed. `actions` are its buttons;
// `main` marks the one the screen is for and `key` the keyboard key that does the same.
export function stopScreen(title, detail, actions) {
  const button = ({ id, label, key, main }) =>
    `<button type="button" class="key${main ? ' main' : ''}" id="${id}">${label}${key ? ` <kbd>${key}</kbd>` : ''}</button>`;
  return `${title}${detail ? `<small>${detail}</small>` : ''}<div class="actions">${actions.map(button).join('')}</div>`;
}
export const CHANGE_AIRCRAFT = { id: 'returnMenu', label: 'CHANGE AIRCRAFT' };

const PRINT = ['telemetry', 'flightstate', 'systems', 'hint', 'brand', 'location', 'buttons', 'quadrant', 'touchWeapons', 'salvoMode', 'touchTop', 'killConfirmation'];
// How a mark is drawn whose place is out of the picture, as the aiming circle is.
const DASHED = '4 3';
// How far apart two of those stand, middle to middle, and how far below the top of the picture one above it is held.
const APART = 22, TOP = 20, SEPARATE = 16;
// How far apart the middles of two boxes of a salvo stand, and of the diamonds they become, so that none touches another.
const BOXES = 20, BACK = 4, KEEP = 40;
// The circle is drawn only with a target that can be reached within this of the nose, near enough to be brought into it.
const AHEAD = Math.cos(45 * Math.PI / 180);
const inOrder = (a, b) => a.order - b.order;
const meets = (a, b) => a.x0 < b.x1 && a.x1 > b.x0 && a.y0 < b.y1 && a.y1 > b.y0;
// Whether the straight line from one point to another passes through a rectangle.
function crosses(a, b, r) {
  let enter = 0, leave = 1;
  for (const [from, to, low, high] of [[a.x, b.x, r.x0, r.x1], [a.y, b.y, r.y0, r.y1]]) {
    const d = to - from;
    if (!d) { if (from <= low || from >= high) return false; continue; }
    const t = (low - from) / d, u = (high - from) / d;
    enter = Math.max(enter, Math.min(t, u)); leave = Math.min(leave, Math.max(t, u));
  }
  return enter < leave;
}
// Half the width of the next target's mark, and of the tick and diamond of another, as far as a name has to keep from them.
const MARK = 16, TICK = 9;
// A name further from its mark than this is joined to it, where a line can be drawn that crosses no print and not the aircraft.
const JOIN = 10;

// Where the name of a marked target is written when its own place is taken by the aircraft: the nearest open place to the mark, one that a
// clean line can join to it before one that cannot. The mark is the box `k` round `m`, `jet` the aircraft, `open` says whether a label may stand
// there and `clear` whether a line may run. Returns where the label goes and the ends of its line, null for none, or null with no place.
export function placeApart(m, k, jet, half, open, clear, width, height) {
  const across = clamp(m.x, half + 4, width - half - 4), beside = m.y >= (jet.y0 + jet.y1) / 2 ? Math.max(m.y - 14, jet.y1 + 4) : Math.min(m.y - 14, jet.y0 - 32);
  let best = null;
  for (const [at, top] of [[across, Math.max(jet.y1 + 12, k.y1 + 6)], [across, Math.min(jet.y0 - 40, k.y0 - 34)], [k.x1 + 6 + half, beside], [k.x0 - 6 - half, beside],
    [jet.x0 - half - 8, m.y - 14], [jet.x1 + half + 8, m.y - 14]]) {
    const r = { x0: at - half, x1: at + half, y0: top, y1: top + 28 };
    if (top < 4 || r.y1 > height - 4 || meets(r, k) || !open(r)) continue;
    const gap = Math.hypot(Math.max(0, k.x0 - r.x1, r.x0 - k.x1), Math.max(0, k.y0 - r.y1, r.y0 - k.y1));
    let line = null, broken = false;
    if (gap > JOIN) {
      const x = clamp(m.x, r.x0, r.x1), y = clamp(m.y, r.y0, r.y1), dx = x - m.x, dy = y - m.y, far = Math.hypot(dx, dy), out = (k.x1 - k.x0) / 2 / Math.max(Math.abs(dx), Math.abs(dy), 1e-6);
      const from = { x: m.x + dx * out, y: m.y + dy * out }, to = { x: x - dx / far * 2, y: y - dy / far * 2 };
      if (clear(from, to)) line = [from, to]; else broken = true;
    }
    const cost = gap + (broken ? 40 : 0);
    if (!best || cost < best.cost) best = { cost, at, top, r, line };
  }
  return best;
}

// Label order: the selected target first, then the nearest.
const byLabelRank = (a, b) => (b.selected - a.selected) || (a.distance - b.distance);

export class Hud {
  constructor() {
    this.el = {
      hud: $('hud'), speed: $('speed'), alt: $('alt'), throttle: $('throttle'), heading: $('heading'),
      load: $('load'), aoa: $('aoa'), vs: $('vs'), mach: $('mach'),
      gear: $('gear'), weapons: $('weapons'), fps: $('fps'),
      hint: $('hint'), status: $('status'), help: $('help'),
      markers: $('markers'), reticle: $('reticle'), nose: $('nose'), fpm: $('fpm'),
      pipper: $('pipper'), nextMark: $('nextMark'),
      helpToggle: $('helpToggle'), killConfirmation: $('killConfirmation'),
      seekerEnvelope: $('seekerEnvelope'), seekerHead: $('seekerHead'),
      weaponState: $('weaponState'),
    };
    this.el.envelopeCircle = this.el.seekerEnvelope?.querySelector('circle');
    // A page whose body says so has a row for each weapon and a place beside two of them for the key that follows.
    this.rows = document.body?.dataset?.watch !== undefined ? { list: ['gunRow', 'bombRow', 'missileRow'].map($), bomb: $('bombWatch'), missile: $('missileWatch') } : null;
    // Whether the aircraft has been well away this sortie.
    this.aloft = false;
    // The sortie's end screen: 'lost', 'landed' or null.
    this.end = null;
    this.statusHtml = '';
    this.scratch = V3();
    // Per-frame scratch: world points, and one projected point for each guide that is placed
    // before the next projection. Target marks keep their own (see updateEngagement).
    this.work = { point: V3(), direction: V3(), corner: V3(), matrix: new THREE.Matrix4() };
    this.projected = { nose: { x: 0, y: 0 }, path: { x: 0, y: 0 }, pipper: { x: 0, y: 0 }, next: { x: 0, y: 0 },
      head: { x: 0, y: 0 } };
    this.cursorPoint = { x: 0, y: 0 };
    this.labelled = [];
    this.placed = [];
    this.jetRect = { x0: 0, x1: 0, y0: 0, y1: 0 };
    this.targetMarks=new Map();
    // The lowest a marker may sit, and the line on which one is held that would lie under it (printed).
    this.floor = this.edge = Infinity;
    this.heldBelow = [];
    // The diamonds of this frame, the places already stood in, and the places tried for one that has to move.
    this.worn = []; this.stood = []; this.standing = 0; this.tryX = []; this.tryY = [];
    // Where the next target's mark is drawn, or null, and the lines drawn this frame to names written apart.
    this.mark = null; this.markHeld = false; this.lines = [];
  }

  show() { this.el.hud.classList.remove('hidden'); }

  // show: true or false to set the sheet, omitted to toggle it. The legend follows the pause
  // control's register (PAUSE · P): the action first, the key after a middle dot.
  toggleHelp(show) {
    const hidden = this.el.help.classList.toggle('hidden', show === undefined ? undefined : !show);
    this.el.helpToggle.textContent = hidden ? 'CONTROLS · I' : 'HIDE CONTROLS · I';
    this.el.helpToggle.setAttribute('aria-expanded', String(!hidden));
  }

  setStatus(html) { this.statusHtml = html || ''; this.el.status.innerHTML = this.statusHtml; }

  // Every sortie starts with the buttons on their grounds (index.html).
  reset() { this.aloft = false; document.body?.classList?.remove('aloft'); this.end = null; this.setStatus(''); this.killTime = 0; this.killQueue = []; this.tallies = new Map(); this.showing = null; this.followed = null; setHidden(this.el.killConfirmation, true); }

  // `followed` is the weapon the view is on. Following another ends the last one's message, and any screen that
  // stops the game covers it.
  updateKillConfirmation(dt, effects, followed = null) {
    this.killQueue ||= [];
    if (followed && followed !== this.followed) { this.killTime = 0; this.killQueue.length = 0; }
    this.followed = followed || this.followed;
    const events = effects.killEvents, el = this.el.killConfirmation, tallies = this.tallies ||= new Map();
    this.killTime = Math.max(0, (this.killTime || 0) - dt);
    // One notice for all that one press hit, counting up as they go off, and counting on if it has closed meanwhile.
    for (let i = 0; i < events.length; i++) {
      const { kind, volley } = events[i];
      let tally = volley === undefined ? null : tallies.get(volley);
      if (!tally) { tally = { kind, count: 0 }; if (volley !== undefined) tallies.set(volley, tally); }
      else if (tally.kind !== kind) tally.kind = '';
      tally.count++;
      if (tally === this.showing && this.killTime) { this.announce(tally); }
      else if (!this.killQueue.includes(tally)) this.killQueue.push(tally);
    }
    events.length = 0;
    if (!this.killTime && this.killQueue.length) this.announce(this.killQueue.shift());
    const hidden = !this.killTime || !!this.statusHtml;
    // No mark or name is written over it, so the print is read again as it comes and goes.
    if (el.hidden !== hidden) this.printedSize = null;
    setHidden(el, hidden);
    if (el.classList.contains('watching') !== !!followed) el.classList.toggle('watching', !!followed);
  }

  announce(tally) {
    const { kind, count } = tally, what = kind ? `${kind.toUpperCase()} ` : '';
    const text = count > 1 ? `${count} ${what}TARGETS DESTROYED!` : `${what}TARGET DESTROYED!`;
    const el = this.el.killConfirmation;
    el.textContent = text;
    el.dataset.text = text;
    this.showing = tally;
    this.killTime = 2.4;
    this.printedSize = null;
  }

  // Place an SVG marker group, or hide it when the point is behind the camera or off screen.
  place(group, point, visible = true) {
    if (!group) return;
    if (!visible) { setAttr(group, 'visibility', 'hidden'); return; }
    setAttr(group, 'visibility', 'visible');
    setAttr(group, 'transform', `translate(${point.x.toFixed(1)},${point.y.toFixed(1)})`);
  }

  // Project a world point to screen pixels. Returns null when it is behind the camera. out, when
  // given, receives the point instead of a new object.
  project(worldPoint, camera, out = undefined) {
    // A caller may have orbited or zoomed since the last render. Projection must use that pose.
    camera.updateWorldMatrix(true, false);
    this.scratch.copy(worldPoint).project(camera);
    if (!Number.isFinite(this.scratch.x) || !Number.isFinite(this.scratch.y)
      || this.scratch.z > 1 || this.scratch.z < -1
      || Math.abs(this.scratch.x) > 1 || Math.abs(this.scratch.y) > 1) return null;
    const point = out || {};
    point.x = (this.scratch.x * 0.5 + 0.5) * stage.width;
    point.y = (-this.scratch.y * 0.5 + 0.5) * stage.height;
    return point;
  }

  // The player's aircraft on screen: the rectangle round its silhouette. Null when any point of it
  // is behind the camera, which a chase view never has.
  aircraftRect(aircraft, camera) {
    const root = aircraft?.root;
    if (!root) return null;
    const key = aircraft.type || 'typhoon';
    if (this.hullKey !== key) {
      // Once per airframe, in its body frame: the vertex furthest along each of 26 directions (the
      // axes, the edge and the corner diagonals) of the meshes that are drawn and culled, which
      // leaves out the flame, the lamp sprites and the vapour quads. These points span the airframe
      // itself, where the corners of its bounding box would stand a fin's height above the nose and
      // reach towards the sight, where the targets being attacked are.
      this.hullKey = key;
      const dirs = [];
      for (let x = -1; x <= 1; x++) for (let y = -1; y <= 1; y++) for (let z = -1; z <= 1; z++) if (x || y || z) dirs.push(V3(x, y, z));
      const best = dirs.map(() => -Infinity), points = dirs.map(() => V3());
      root.updateMatrixWorld(true);
      const toBody = new THREE.Matrix4().copy(root.matrixWorld).invert(), m = new THREE.Matrix4(), v = V3();
      root.traverseVisible((o) => {
        const position = o.isMesh && o.frustumCulled && o.geometry?.attributes?.position;
        if (!position) return;
        m.multiplyMatrices(toBody, o.matrixWorld);
        for (let i = 0; i < position.count; i++) {
          v.fromBufferAttribute(position, i).applyMatrix4(m);
          for (let d = 0; d < dirs.length; d++) {
            const along = v.dot(dirs[d]);
            if (along > best[d]) { best[d] = along; points[d].copy(v); }
          }
        }
      });
      this.hull = best[0] === -Infinity ? [] : points;
    }
    if (!this.hull.length) return null;
    // The root's pose was set from the flight this frame; its matrixWorld is still last frame's.
    const { matrix, corner } = this.work, rect = this.jetRect, w = stage.width, h = stage.height;
    matrix.compose(root.position, root.quaternion, root.scale);
    camera.updateWorldMatrix(true, false);
    rect.x0 = rect.y0 = Infinity; rect.x1 = rect.y1 = -Infinity;
    for (let i = 0; i < this.hull.length; i++) {
      corner.copy(this.hull[i]).applyMatrix4(matrix).applyMatrix4(camera.matrixWorldInverse);
      if (corner.z >= 0) return null;
      corner.applyMatrix4(camera.projectionMatrix);
      const x = (corner.x * 0.5 + 0.5) * w, y = (-corner.y * 0.5 + 0.5) * h;
      rect.x0 = Math.min(rect.x0, x); rect.x1 = Math.max(rect.x1, x);
      rect.y0 = Math.min(rect.y0, y); rect.y1 = Math.max(rect.y1, y);
    }
    return rect;
  }

  update(flight, camera, input, instructor, effects, options = {}) {
    const el = this.el;
    const { forward } = flight.basis();
    const speed = flight.velocity.length();
    // Once it is lost the readouts follow the wreck and not the moment it struck.
    const wreck = flight.crashed ? effects.playerWreck : null, down = wreck?.velocity.length() || 0;

    setText(el.speed, Math.round((flight.crashed ? down : flight.ias) * 3.6));
    setText(el.alt, Math.max(0, Math.round(flight.position.y - JERSEY.seaLevel)));
    setText(el.throttle, Math.round(flight.throttle * 100));
    const heading = (Math.atan2(forward.x, -forward.z) * 180 / Math.PI + JERSEY.bearing + 360) % 360;
    setText(el.heading, Math.round(heading % 360).toString().padStart(3, '0'));
    setText(el.load, (flight.crashed ? 1 : flight.load).toFixed(1));
    setText(el.aoa, flight.crashed ? 0 : Math.round(flight.alpha * 180 / Math.PI));
    setText(el.vs, Math.round(flight.crashed ? wreck?.velocity.y || 0 : flight.verticalSpeed) || 0);
    setText(el.mach, (flight.crashed ? down / 340 : flight.mach).toFixed(2));

    setText(el.gear, flight.gearPosition > 0.01 && flight.gearPosition < 0.99
      ? 'GEAR IN TRANSIT' : flight.gear ? 'GEAR DOWN' : 'GEAR UP');
    const engagement=effects.engagement;
    // One row a store. A spent one shows its reload in place of its count: "AGM RELOAD 23 S".
    const count = (n, reload, total) => n > 0 ? n : `RELOAD ${Math.max(0, Math.ceil(total - (reload || 0)))} S`;
    const reload = effects.reload || {};
    const rows = flight.spec.rockets
      ? [`GUN ${count(flight.rounds, reload.rounds, 12)}`, `TORPEDO ${count(flight.bombs, reload.bombs, 25)}`, `ROCKETS ${count(engagement?.rocketsRemaining ?? 16, engagement?.rocketReload, 20)}`]
      : [`GUN ${count(flight.rounds, reload.rounds, 12)}`, `${!this.rows && engagement?.salvo ? "SALVO" : "AGM"} ${count(flight.bombs, reload.bombs, 25)}`, `MISSILE ${count(engagement?.remaining ?? 2, engagement?.reloadTime, 20)}`];
    if (this.rows) rows.forEach((row, i) => setText(this.rows.list[i], row));
    else setText(el.weapons, rows.join('\n'));
    // Once well away, and then not again until another sortie: coming down to land brings nothing back.
    const { x, y, z } = flight.position;
    if (!this.aloft && !flight.onGround && !flight.crashed && y - Math.max(groundHeight(x, z), JERSEY.seaLevel) > WELL_AWAY) {
      this.aloft = true; document.body?.classList?.add('aloft');
    }

    this.updateHint(flight, input, effects, { ...options, instructor });
    this.updateEnd(flight, options);
  }

  // A lost aircraft and a finished landing stop in the middle of the screen with the same two buttons.
  // The landing screen goes when the aircraft moves off again and is back when it stops.
  updateEnd(flight, options) {
    const speed = flight.velocity.length();
    const landed = !!(flight.landed && flight.onGround);
    let next = this.end;
    if (flight.crashed) next = 'lost';
    else if (next === 'lost' || (next === 'landed' && (!landed || speed > 6))) next = null;
    else if (!next && landed && speed <= 4) next = 'landed';
    if (next !== this.end) {
      this.end = next;
      if (next) { this.drawEnd(flight, options); options.onEnd?.(next); }
      else { this.setStatus(''); options.onEndClear?.(); }
    } else if (next && !this.statusHtml) this.drawEnd(flight, options);  // cleared by a resume or a restored view
  }

  drawEnd(flight, options) {
    const lost = this.end === 'lost';
    const again = { id: 'flyAgain', label: 'FLY AGAIN', key: options.touch ? '' : 'R', main: true };
    this.setStatus(stopScreen(lost ? 'AIRCRAFT LOST' : 'LANDED',
      lost ? `${CRASH_REASONS[flight.crashReason] || 'Cause unknown'}.` : '', [again, CHANGE_AIRCRAFT]));
  }

  // The hints walk the sortie: line up, reheat, rotate, gear, climb, coast, range, gun, missiles,
  // return, gear again, threshold, flare, brakes.
  updateHint(flight, input, effects, options) {
    const speed = flight.velocity.length();
    const rangeDistance = flight.position.distanceTo(
      this.scratch.copy(RANGE_CENTRE).setY(flight.position.y));
    const torpedo = flight.spec.store.torpedo;
    // Where a place is from the nose, in words and kilometres: the desktop shows no heading, so a
    // bearing in degrees gave the player nothing to steer by (and two of the old ones were wrong).
    const where = (point) => {
      const { forward } = flight.basis();
      const dx = point.x - flight.position.x, dz = point.z - flight.position.z;
      let a = (Math.atan2(dx, -dz) - Math.atan2(forward.x, -forward.z)) * 180 / Math.PI;
      a = ((a + 540) % 360) - 180;
      const side = a < 0 ? 'left' : 'right', off = Math.abs(a);
      const km = `${Math.max(1, Math.round(Math.hypot(dx, dz) / 1000))} km`;
      if (off < 25) return `${km} ahead`;
      if (off < 70) return `${km} ahead and to the ${side}`;
      if (off < 115) return `${km} to the ${side}`;
      if (off < 155) return `${km} behind and to the ${side}`;
      return `${km} behind`;
    };
    // The instructor rotates at 1.12 times the stall speed, which follows the aircraft's mass: 260
    // km/h for the Typhoon, about 225 for the Wyvern with its torpedo.
    const vr = 1.12 * flight.stallSpeed, leg = landingLeg(flight, effects);
    const HOME = 'Return to runway 08. Follow the approach bars down. Press B to slow down.';
    let hint;
    if (options.paused) {
      // The status block already says how to resume, as it does on touch.
      hint = '';
    } else if ((!input.locked || input.clickWanted) && !input.stopScreen) {
      hint = 'Click the view to take the controls. The aircraft flies towards the circle.';
    } else if (flight.crashed) {
      // The status block already says it; one instruction in one place, as on touch.
      hint = '';
    } else if (flight.landed && flight.onGround) {
      // Stopped, the screen in the middle says so.
      hint = speed > 4 ? 'Down. Hold Ctrl to idle, then keep holding it for the wheel brakes.' : '';
    } else if (flight.onGround && !flight.landed) {
      if (speed < 3) hint = 'Line up on runway 08. Hold Shift for full power.';
      else if (flight.ias < vr * 0.93) hint = 'Keep straight with Q and E.';
      else if (flight.ias < vr * 1.04) hint = `Rotate at ${Math.round(vr * 3.6 / 10) * 10} km/h: raise the circle above the centre and hold it there.`;
      else hint = 'Once airborne, climb straight ahead.';
    } else if (leavingBox(flight)) {
      hint = 'Turn back towards the airfield.';
    } else if (leg === 'final') {
      hint = flight.position.y < 60 ? 'Just before touchdown, raise the circle to the horizon.' : HOME;
    } else if (flight.gear && flight.position.y > 60 && !leg) {
      hint = 'Climb straight ahead.';
    } else if (rangeDistance < RANGE_LEG_RADIUS && torpedo) {
      hint = 'Space fires the gun. Press 5 to fire a rocket.';
    } else if (rangeDistance < RANGE_LEG_RADIUS && flight.bombs > 0) {
      // Nothing is asked for that a press would refuse.
      const e = effects.engagement;
      hint = e?.agm === null ? 'Press 2 to arm AGM.' : e?.agm > 0 ? '' : e?.salvo ? (e.boxed?.length ? 'Press 2 to fire at boxed targets.' : '') : e?.next ? 'Press 2 to fire an AGM, or T first to pick its target.' : '';
    } else if (rangeDistance < RANGE_LEG_RADIUS) {
      hint = `AGMs gone. The airfield is ${where(AIRFIELD_CENTRE)}.`;
    } else if (leg) {
      hint = leg === 'gear' ? 'Press B to slow down. Keep the runway threshold in the circle.' : HOME;
    } else {
      hint = `The range is ${where(RANGE_CENTRE)}.`;
      if (torpedo && flight.bombs > 0) hint += ' Fly low and level towards the ship, then drop the torpedo.';
    }
    // Touch mode supplies its own wording for the same sortie, and its voice with it: the
    // instructor is sentence case in the ink, the aircraft is upper case in the advisory amber.
    // One writer for the class and the string, so they cannot disagree.
    if (options.hint !== undefined) hint = options.hint;
    // One writer for the class and the string on both tiers: the instructor speaks in sentence case
    // in the ink, the aircraft in capitals in the advisory amber (the notice voice).
    // The notices override the hint; the final text and class are settled first and written once.
    let voice = options.touch ? options.hintVoice || '' : '';
    const notice = (text) => { hint = text; voice = 'notice'; };
    if(effects.engagement?.noticeTime>0) notice(effects.engagement.notice);
    if(input.devCamera) notice('MAP CAMERA');
    // One stall warning, flashing, which nothing else replaces.
    if (!options.paused && stallWarning(flight, options.instructor)) {
      hint = options.hint !== undefined ? options.hint : 'STALL. LOWER THE NOSE.';
      voice = 'warning';
    }
    if (this.el.hint.className !== voice) this.el.hint.className = voice;
    // While a controller is in the hand, `words` writes the line: what names a key or the phone is put in its terms (src/pad.js).
    if (this.words && hint) this.words(this.el.hint, hint); else setText(this.el.hint, hint);
  }

  updateMarkers(flight, camera, input, effects, detachedView = false) {
    const el = this.el;
    this.printed();
    const width = stage.width, height = stage.height;
    this.heldBelow.length = 0;
    this.mark = null;
    // The size moves only with the window, so it is written only then.
    if (this.markerWidth !== width || this.markerHeight !== height) {
      this.markerWidth = width; this.markerHeight = height;
      setAttr(el.markers, 'viewBox', `0 0 ${width} ${height}`);
      setAttr(el.markers, 'width', width);
      setAttr(el.markers, 'height', height);
    }

    // These guides describe the aircraft's controls, not the weapon being watched.
    if (detachedView) {
      this.place(el.reticle, null, false); this.place(el.nose, null, false); this.place(el.fpm, null, false);
      this.place(el.pipper, null, false); this.place(el.nextMark, null, false);
      return;
    }

    // The reticle sits at the cursor, and the instructor steers the flight-path marker to it.
    const cursor = input.cursorScreen();
    this.cursorPoint.x = cursor.x; this.cursorPoint.y = cursor.y;
    this.place(el.reticle, this.cursorPoint, input.locked&&!input.freeLook&&!input.returningLook);
    if (el.reticle) setAttr(el.reticle, 'stroke-dasharray', input.aimOffscreen ? DASHED : 'none');

    // The nose cross is the projected body forward.
    const { forward } = flight.basis();
    const { point, direction } = this.work, projected = this.projected;
    const nose = this.project(point.copy(flight.position).addScaledVector(forward, 1000), camera, projected.nose);
    this.place(el.nose, nose, !!nose);

    // The flight-path marker is the projected velocity vector. Below 15 m/s there is no path.
    const speed = flight.velocity.length();
    const path = speed > 15
      ? this.project(point.copy(flight.position).addScaledVector(direction.copy(flight.velocity).divideScalar(speed), 1000), camera, projected.path)
      : null;
    this.place(el.fpm, path, !!path);

    // The gun pipper: where the rounds go, gravity and time of flight included.
    point.copy(flight.position).addScaledVector(forward, flight.spec.gun.speed * 2).addScaledVector(flight.velocity, 2);
    point.y -= 19.62;
    const pipper = this.project(point, camera, projected.pipper);
    this.place(el.pipper, pipper, !!pipper && !flight.onGround);

    // The target the next press would take, wherever it drives.
    const next = effects.engagement?.agm !== 0 || effects.engagement.salvo || flight.onGround || flight.bombs <= 0 || flight.crashed ? null : effects.engagement?.next;
    let on = null, held = false;
    if (next) {
      point.copy(next.mesh.position).setY(next.mesh.position.y + (next.ship ? 5 : 1)); on = this.project(point, camera, projected.next);
      // It does not leave the picture, as a level pass from high up would have it do off the foot: it is held on the edge, in
      // dashes, which say that the mark is not at the target. So is one whose place is under the screen's own print.
      if (!(on?.y <= this.edge)) held = !!(on = this.under(point, camera, projected.next));
      else held = this.covered(on, 14, 14, 14);
    }
    // One that is held is placed with the others, clear of the print (spread).
    if (held) this.heldBelow.push({ g: el.nextMark, p: on, half: 14 });
    else this.place(el.nextMark, on, !!on);
    if (el.nextMark) setAttr(el.nextMark, 'stroke-dasharray', held ? DASHED : 'none');
    // The same point object is moved by spread, so the names are placed round where the mark ends up.
    this.mark = on; this.markHeld = held;
  }

  // The screen's own print: the readouts, the weapon list and the phone's controls. No target mark is drawn over it.
  // Read four times a second and before the frame's writes, since reading a box between two of them lays the page out again.
  printed() {
    const now = performance.now(), size = `${stage.width}x${stage.height}@${stage.turn}`;
    if (this.printedSize === size && now - this.printedAt < 250) return this.print;
    this.printedSize = size; this.printedAt = now; this.print = [];
    // On the phone no mark goes below the foot of the readouts, where the system draws its own bar.
    const foot = document.body.classList.contains('touch') ? stage.box($('telemetry')).bottom || stage.height - 16 : Infinity;
    this.floor = foot - 11; this.edge = Math.min(foot, stage.height - 34) - 11;
    for (const id of PRINT) {
      const element = $(id), r = element && stage.box(element);
      if (r?.width > 0 && r.height > 0) this.print.push({ x0: r.left - 6, x1: r.right + 6, y0: r.top - 4, y1: r.bottom + 4 });
    }
    return this.print;
  }

  // Whether a mark this wide to each side, this far up and this far down would touch the screen's print.
  covered(p, side, up, down) { return this.print.some((o) => p.x - side < o.x1 && p.x + side > o.x0 && p.y - up < o.y1 && p.y + down > o.y0); }

  // Marks held on the lower edge stand side by side in the order of their places, as near those as leaves each to be read.
  spread(held) {
    held.sort((a, b) => a.p.x - b.p.x);
    let shift = 0;
    for (let i = 0; i < held.length; i++) { const { p } = held[i], x = i ? Math.max(p.x, held[i - 1].p.x + APART) : p.x; shift += x - p.x; p.x = x; }
    for (let i = 0; i < held.length; i++) {
      const { g, p, half = 9 } = held[i];
      p.x = clamp(p.x - shift / held.length, 26, stage.width - 26);
      // Print, or a mark already standing, is stepped round or over: no two marks share a place, and none goes under the print.
      this.seat(p, half, APART);
      this.stand(p, APART, half > 9);
      this.place(g, p, !this.covered(p, half, half, half));
    }
    held.length = 0;
  }

  // Every diamond and the next one's bracket in a place of its own. A diamond stays at its target unless that would put it on
  // another or inside another target's bracket; then it stands beside, in dashes, as one that is held does.
  settle(e) {
    const worn = this.worn, held = this.heldBelow, b = this.mark;
    this.standing = 0;
    if (b && !this.markHeld) this.stand(b, APART, true);
    // The next one's own diamond goes with its bracket, and is held when the bracket is.
    let its = null;
    if (b) for (let i = 0; i < worn.length; i++) if (worn[i].t === e.next) { its = worn[i]; break; }
    const together = !!its && (its.held || this.markHeld);
    if (its) { its.moved = false; if (!together) this.stand(its.p, SEPARATE); }
    // Those that can stay where they are do so first, the one picked before the others, and then the rest find places.
    for (let first = 1; first >= 0; first--) for (let i = 0; i < worn.length; i++) {
      // A salvo's boxes, and the diamonds they become, keep one order whatever is picked, so that none moves at the press.
      const l = worn[i], boxed = l.salvo || l.boxed;
      if (l === its || (!boxed && l.t === e.selected) !== !!first) continue;
      l.moved = false;
      if (l.held) held.push(l);
      // One that stood aside goes back to its target only once there is room to spare.
      else if (boxed ? !this.free(l.p.x, l.p.y, 9, l.g._aside?.on ? BOXES + BACK : BOXES) : this.shares(l.p)) l.moved = true;
      else { this.stand(l.p, boxed ? BOXES : SEPARATE); if (l.g._aside) l.g._aside.on = false; }
    }
    for (let i = 0; i < worn.length; i++) {
      const l = worn[i];
      if (!l.moved) continue;
      const clear = l.salvo || l.boxed ? BOXES : SEPARATE, aside = l.g._aside ||= { x: 0, y: 0, on: false }, x = l.p.x, y = l.p.y;
      this.seat(l.p, 9, clear, aside.on ? aside : null); this.stand(l.p, clear);
      aside.x = l.p.x - x; aside.y = l.p.y - y; aside.on = true;
    }
    this.spread(held);
    if (together) { its.p.x = b.x; its.p.y = b.y; its.held = this.markHeld; }
    for (let i = 0; i < worn.length; i++) {
      const { g, p, held: out, moved, salvo, boxed } = worn[i], dashed = out || moved;
      setAttr(g.children[boxed ? 5 : 3], 'stroke-dasharray', dashed ? DASHED : 'none'); setAttr(g.children[0], 'visibility', dashed || salvo || boxed ? 'hidden' : 'inherit');
      // A held one was placed with the others on the edge, the next one's apart.
      if (!out || together && worn[i] === its) this.place(g, p, true);
    }
    worn.length = 0;
  }

  stand(p, clear, bracket = false) {
    const o = this.stood[this.standing++] ||= { x: 0, y: 0, clear: 0, bracket: false };
    o.x = p.x; o.y = p.y; o.clear = clear; o.bracket = bracket;
  }

  // Whether a diamond here would lie over another, or inside another target's bracket.
  shares(p) {
    for (let i = 0; i < this.standing; i++) {
      const o = this.stood[i], x = Math.abs(o.x - p.x), y = Math.abs(o.y - p.y);
      if (o.bracket ? x < 14 && y < 14 : x + y < 14) return true;
    }
    return false;
  }

  // Whether a mark could stand at x, y: clear of the print, and by `clear` or more of every mark that stands.
  free(x, y, half, clear) {
    for (let i = 0; i < this.print.length; i++) { const o = this.print[i]; if (x - half < o.x1 && x + half > o.x0 && y - half < o.y1 && y + half > o.y0) return false; }
    for (let i = 0; i < this.standing; i++) { const o = this.stood[i], c = Math.max(clear, o.clear) - .01; if (Math.abs(o.x - x) < c && Math.abs(o.y - y) < c) return false; }
    return true;
  }

  // Move a point to the nearest free place. Along the row counts half what up and down does, and toward the middle of the screen
  // is taken over away from it when there is little between them, so that a mark does not change sides to and fro.
  // `was` is where a mark stood from its own place in the last frame: it keeps to that side unless another is far better, so
  // that it does not hop about as the marks round it draw apart.
  seat(p, half, clear, was = null) {
    if (!was && this.free(p.x, p.y, half, clear)) return;
    const xs = this.tryX, ys = this.tryY, middle = stage.width / 2, low = Math.max(p.y, Math.min(this.edge, stage.height - 16));
    let n = 0, m = 0;
    xs[n++] = p.x; ys[m++] = p.y;
    for (let i = 0; i < this.standing; i++) { const o = this.stood[i], c = Math.max(clear, o.clear); xs[n++] = o.x - c; xs[n++] = o.x + c; ys[m++] = o.y - c; ys[m++] = o.y + c; }
    for (let i = 0; i < this.print.length; i++) { const o = this.print[i]; xs[n++] = o.x0 - half; xs[n++] = o.x1 + half; ys[m++] = o.y0 - half; ys[m++] = o.y1 + half; }
    let best = Infinity, x = p.x, y = p.y;
    for (let i = 0; i < n; i++) {
      if (xs[i] < 26 || xs[i] > stage.width - 26) continue;
      const across = Math.abs(xs[i] - p.x) + (Math.abs(xs[i] - middle) > Math.abs(p.x - middle) ? 4 : 0);
      for (let j = 0; j < m && across < best; j++) {
        const cost = across + 2 * Math.abs(ys[j] - p.y) + (was && Math.abs(xs[i] - p.x - was.x) + Math.abs(ys[j] - p.y - was.y) > 10 ? KEEP : 0);
        if (cost < best && ys[j] >= TOP && ys[j] <= low && this.free(xs[i], ys[j], half, clear)) { best = cost; x = xs[i]; y = ys[j]; }
      }
    }
    p.x = x; p.y = y;
  }

  // Follow the line from the centre to the edge, for a place below, above or beside the picture. Never show a cue behind the camera.
  under(worldPoint, camera, out) {
    camera.updateWorldMatrix(true, false);
    const { x, y, z } = this.scratch.copy(worldPoint).project(camera), middle = stage.height / 2, down = -y * middle, line = this.edge - middle;
    if (!(z <= 1 && z >= -1 && (down > line || y > 1 || Math.abs(x) > 1))) return null;
    const scale = Math.max(down / line, -down / (middle - TOP), Math.abs(x));
    out.x = clamp(stage.width / 2 * (1 + x / scale), 26, stage.width - 26);
    out.y = middle + down / scale;
    return out;
  }

  // The key U beside the readout of the weapon a hold would follow: the last one released while it flies, and the one
  // being followed until the view gives it up.
  updateWatch(flight, input, last, followed) {
    if (!this.rows) return;
    const weapon = followed || (last && !last.expired && last.mesh?.parent ? last : null);
    const by = weapon && !flight.crashed && !input.devCamera ? ('guided' in weapon ? 'bomb' : 'missile') : null;
    for (const name of ['bomb', 'missile']) {
      const tag = this.rows[name];
      setHidden(tag, by !== name);
      tag.classList.toggle('held', by === name && !!followed);
    }
  }

  // Whether a target that can be reached is near enough ahead for the salvo's circle to be of use.
  inReach(e, flight) {
    const { forward } = flight.basis();
    return e.effects.targets.some((t) => !t.destroyed && !e.taken(t) && !e.outOf(t, flight.position, flight.velocity)
      && this.scratch.copy(t.position).sub(flight.position).normalize().dot(forward) > AHEAD);
  }

  // What the next press of a salvo would take: the vehicles in a circle round the nose, a box on each, and never more of them
  // than there are missiles to send. The boxes are placed with the diamonds (settle).
  chooseSalvo(e, flight, camera, hidden) {
    const ring = this.salvoRing ||= $('salvoRing'), targets = e.boxed, labelled = this.labelled;
    targets.length = 0;
    const load = flight.bombs - (e.effects.leaving?.length || 0);
    const active = e.agm === 0 && e.salvo && !flight.spec.store.torpedo && !hidden && !flight.onGround && !flight.crashed && load > 0 && this.inReach(e, flight);
    const centre = active && this.project(this.work.point.copy(flight.position).addScaledVector(flight.basis().forward, 1000), camera, this.projected.nose);
    this.place(ring, centre, !!centre);
    if (centre) {
      const radius = Math.min(stage.height * .42, Math.tan(Math.PI / 9) / Math.tan(camera.fov * Math.PI / 360) * stage.height / 2);
      setAttr(ring.firstElementChild, 'r', radius.toFixed(1));
      const candidates = this.salvoCandidates ||= [];
      candidates.length = 0;
      for (const l of labelled) {
        if (l.t.kind !== 'ground' || l.taken || l.p.y > this.edge || this.covered(l.p, 14, 18, 14)) continue;
        const d = Math.hypot(l.p.x - centre.x, l.p.y - centre.y);
        if (d > radius || e.outOf(l.t, flight.position, flight.velocity)) continue;
        l.priority = l.t === e.chosen ? -1 : d;
        candidates.push(l);
      }
      candidates.sort((a, b) => a.priority - b.priority);
      for (const l of candidates) {
        if (targets.length >= load) break;
        l.boxed = true; targets.push(l.t); this.worn.push(l);
      }
    }
    for (let i = 0; i < labelled.length; i++) setAttr(labelled[i].g.children[5], 'visibility', labelled[i].boxed ? 'inherit' : 'hidden');
    if (e.salvo) this.worn.sort(inOrder);
  }

  setFps(text) { setText(this.el.fps, text); }

  updateEngagement(flight,camera,input,e,detachedView=false,munition=null,watched=null){
    const el=this.el,svg=el.markers,ns='http://www.w3.org/2000/svg';
    const anchorV=(this._anchor||(this._anchor=V3())),sightV=(this._sight||(this._sight=V3()));
    const now=performance.now(),labelled=this.labelled,observer=detachedView?camera.position:flight.position;
    labelled.length=0;
    let order=0;
    // While a weapon is followed only its own target is marked, if it has one, and once it has struck, nothing but that
    // target's ring and health: the picture is of the hit.
    const struck=!!watched||!!munition?.strike,only=watched?.target||munition?.target||null,print=this.printed();
    // Two loops rather than one over a spread of both lists: the spread built a new array a frame.
    const mark=(t)=>{
      let g=this.targetMarks.get(t);
      if(!g){
        g=document.createElementNS(ns,'g');g.setAttribute('class','target-mark');
        // The bar of its health, its name, its distance, the diamond of a missile on its way, and the line to a name written apart.
        g.innerHTML='<path d="M-8,-14 H8"/><text y="-23" text-anchor="middle"></text><text y="17" text-anchor="middle" class="target-distance"></text><rect x="-4.95" y="-5.95" width="9.9" height="9.9" transform="rotate(45 0 -1)" fill="rgba(6,12,16,.8)" visibility="hidden"/><path fill="none" stroke-width="1" visibility="hidden"/><path class="salvo-box" fill="none" stroke="#efc487" stroke-width="1.5" d="M-8,-3 V-9 H-2 M2,-9 H8 V-3 M8,1 V7 H2 M-2,7 H-8 V1" visibility="hidden"/>';
        svg.appendChild(g);this.targetMarks.set(t,g);
        // Each mark keeps its own projected point, label record and rectangle, since the sort
        // and the overlap pass below read them after every mark has been projected.
        g._point={x:0,y:0};g._label={g,p:null,distance:0,selected:false,width:0,next:false};g._rect={x0:0,x1:0,y0:0,y1:0};
      }
      // Anchor at the rendered object's world origin. Keep the label's gap in screen pixels:
      // adding world Y makes it drift sideways relative to the object when the view rotates.
      const anchor = t.mesh ? t.mesh.getWorldPosition(anchorV) : t.position;
      const distance=observer.distanceTo(anchor),taken=!!e.taken?.(t);
      let p=this.project(anchor,camera,g._point),held=false;
      // One with a missile on its way is never without its diamond: not behind the land, nor far off. Where its place is out of
      // the picture or under the screen's print, the diamond is held clear of both, as the mark on the next one is.
      const own=taken&&!detachedView;
      if(own){
        if(!(p?.y<=this.edge)){p=this.under(anchor,camera,g._point);held=!!p;}
        else held=this.covered(p,10,18,8);
      }
      // The cheap tests gate the terrain occlusion ray, and the ray (28 groundHeight samples) is
      // cached per target and refreshed at 10 Hz: it decides visibility, not placement, so a tenth
      // of a second of lag is invisible while the per-frame terrain-sampling cost drops by six.
      const wanted=!munition||(only?t===only:!struck);
      const onScreen=wanted&&!t.destroyed&&!!p&&(own||distance<7500&&p.x>25&&p.x<stage.width-25&&p.y>80&&p.y<=this.floor&&!this.covered(p,10,18,taken?8:-8));
      let visible=onScreen;
      if(onScreen&&!own){
        if(t._sightAt===undefined||now-t._sightAt>100){t._sight=clearSight(camera.position,sightV.copy(t.position).setY(t.position.y+2));t._sightAt=now;}
        visible=t._sight;
      }
      // The diamonds are placed together, once all are known (settle).
      if(own&&visible)this.worn.push(g._label);else this.place(g,p,!!visible);
      if(visible){
        const selected=t===e.selected||e.agm===0&&t===e.next&&!munition,tick=8*t.hp/t.maxHp;
        // Boxed or on its way in a salvo: the box or the diamond is the whole of the mark, drawn alike before and after.
        const volley=!!e.salvo&&(taken||!!e.boxed?.includes(t));
        setAttr(g.children[0],'d',`M-${tick},-14 H${tick}`);setText(g.children[1],t.name);
        setText(g.children[2],`${(distance/1000).toFixed(1)} km`);setAttr(g,'opacity',volley?'.92':selected?'1':'.64');
        // A diamond on every target that has a missile on its way.
        setAttr(g.children[3],'visibility',taken?'inherit':'hidden');
        if(!own){setAttr(g.children[3],'stroke-dasharray','none');setAttr(g.children[0],'visibility',volley?'hidden':'inherit');}
        const l=g._label;l.t=t;l.p=p;l.distance=distance;l.selected=selected;l.held=held;l.taken=taken;l.salvo=!!e.salvo&&taken;l.boxed=false;l.order=order++;l.width=Math.max(t.name.length,7)*8.4+12;
        l.next=!!this.mark&&!this.markHeld&&!munition&&t===e.next;
        labelled.push(l);
      }
    };
    for(let i=0;i<e.effects.targets.length;i++)mark(e.effects.targets[i]);
    for(let i=0;i<e.airTargets.length;i++)mark(e.airTargets[i]);
    if (e.salvo || this.salvoRing) this.chooseSalvo(e, flight, camera, input.freeLook || detachedView);
    this.settle(e);
    // The range's six pads stand 200 m apart and the MiG loops over them, so their labels used to
    // print on top of each other. The selected target first, then the nearest, and a name and
    // distance show only where they clear every label already placed; a mark that gives way keeps
    // its hp tick. In the aircraft's own views its airframe is placed before any label, so no name
    // prints across the player's jet; a munition or map camera has no jet in the way to keep clear.
    labelled.sort(byLabelRank);
    const placed=this.placed;
    placed.length=0;
    for(let i=0;i<print.length;i++)placed.push(print[i]);
    const jet=detachedView?null:this.aircraftRect(e.aircraft,camera);
    if(jet)placed.push(jet);
    if(e.salvo) for(const t of e.boxed){
      const g=this.targetMarks.get(t),p=g._point;
      const box=g._box ||= {};
      box.x0=p.x-MARK;box.x1=p.x+MARK;box.y0=p.y-MARK;box.y1=p.y+MARK;
      placed.push(box);
    }
    // Nor does a name print across the diamond of one on its way to another.
    const worn=(l,r)=>l.taken&&l.p.x-9<r.x1&&l.p.x+9>r.x0&&l.p.y-10<r.y1&&l.p.y+8>r.y0;
    // The next target's mark is print too: no other target's name goes over it, and its own name is written above and below it.
    const b=!detachedView&&this.mark,bracket=b?{x0:b.x-MARK,x1:b.x+MARK,y0:b.y-MARK,y1:b.y+MARK}:null,lines=this.lines;
    lines.length=0;
    for(let i=0;i<labelled.length;i++){
      const l=labelled[i],r=l.g._rect,half=l.width/2;
      const nameY=l.next?Math.min(-23,b.y-l.p.y-MARK-3):-23,farY=l.next?Math.max(17,b.y-l.p.y+MARK+12):17;
      r.x0=l.p.x-half;r.x1=l.p.x+half;r.y0=l.p.y+nameY-16;r.y1=l.p.y+farY+6;
      // A name the edge would cut gives way too, and none is written over a line already drawn to another.
      const open=(r)=>r.x0>=4&&r.x1<=stage.width-4&&!placed.some(o=>meets(r,o))&&!labelled.some(o=>o!==l&&worn(o,r))&&
        (l.next||!bracket||!meets(r,bracket))&&!lines.some(([from,to])=>crosses(from,to,r));
      const boxed = e.salvo && e.boxed.includes(l.t);
      let clear=!boxed&&!struck&&!l.held&&open(r),apart=null;
      // The one the next press would take is not left unnamed for being behind the aircraft: its name is written clear of it and of
      // its own mark, with a line to the mark where one can be drawn that crosses neither letters nor the aircraft.
      if(!boxed&&!clear&&!struck&&!l.held&&l.selected&&jet&&meets(r,jet)){
        const m=l.next?b:l.p,k=l.next?bracket:{x0:l.p.x-TICK,x1:l.p.x+TICK,y0:l.p.y-MARK,y1:l.p.y+TICK};
        apart=placeApart(m,k,jet,half,open,(from,to)=>!placed.some(o=>crosses(from,to,o)),stage.width,stage.height);
        if(apart){clear=true;Object.assign(r,apart.r);}
      }
      if(clear)placed.push(r);
      const [,name,distance,,lead]=l.g.children;
      for(const text of [name,distance]){if(clear)text.removeAttribute('display');else setAttr(text,'display','none');setAttr(text,'x',apart?(apart.at-l.p.x).toFixed(1):0);}
      setAttr(name,'y',apart?(apart.top-l.p.y+11).toFixed(1):+nameY.toFixed(1));setAttr(distance,'y',apart?(apart.top-l.p.y+25).toFixed(1):+farY.toFixed(1));
      setAttr(lead,'visibility',apart?.line?'inherit':'hidden');
      if(apart?.line){
        lines.push(apart.line);
        setAttr(lead,'d',apart.line.map((q,n)=>`${n?'L':'M'}${(q.x-l.p.x).toFixed(1)},${(q.y-l.p.y).toFixed(1)}`).join(' '));
      }
    }
    const s=e.seeker,{point}=this.work,projected=this.projected;
    const nose=this.project(point.copy(flight.position).addScaledVector(flight.basis().forward,1000),camera,projected.nose);
    this.place(el.seekerEnvelope,nose,!!nose&&s.enabled&&!input.freeLook&&!detachedView);
    // Project the actual contact. A fixed point along the aircraft's seeker ray has incorrect
    // parallax once a munition camera moves away from the aircraft or passes that point.
    const tracked = munition ? munition.target : s.target;
    // A target whose hit is being watched keeps its mark, at the point the view keeps, whatever has become of it.
    const contact = watched || (tracked && !tracked.destroyed ? tracked : null);
    const anchor = watched ? watched.point : contact?.mesh ? contact.mesh.getWorldPosition(point) : contact?.position;
    const head=this.project(anchor || point.copy(flight.position).addScaledVector(s.direction,1000),camera,projected.head);
    this.place(el.seekerHead,head,!!head&&(s.enabled||!!munition)&&(!input.freeLook||!!contact)&&(!detachedView||!!contact));
    setAttr(el.seekerHead,'stroke',(munition ? !!contact : s.locked)?'#f09676':'#e5dfcd');
    setAttr(el.envelopeCircle,'r',Math.tan(28*Math.PI/180)/Math.tan(camera.fov*Math.PI/360)*stage.height/2);
    const state=s.enabled?(s.status || 'NO TARGET'):'WEAPONS READY';
    if(this.words)this.words(el.weaponState,state);else setText(el.weaponState,state);
    el.weaponState.classList.toggle('locked',s.locked);
    this.updateWatch(flight,input,e.effects.lastMunition,munition);
  }
}
