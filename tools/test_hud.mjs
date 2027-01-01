// The HUD against a counting stand-in for the DOM: a frame whose values have not changed writes
// nothing, a changed value writes only its own element, and a target label that would print over
// the player's aircraft gives way while its hp tick stays.
// Chained from tools/test_flight.mjs; prints PASS lines like the rest of that chain.
import assert from 'node:assert/strict';
import * as THREE from '../vendor/three.module.js';
import { Flight, groundHeight } from '../physics.js';
import { ChaseCamera } from '../src/camera.js';
import { JERSEY } from '../src/jersey.js';
import { Hud } from '../src/hud.js';

const V3 = (...v) => new THREE.Vector3(...v);
const pass = (name, data = {}) => console.log('PASS', name, JSON.stringify(data));
const WIDTH = 1600, HEIGHT = 900;

// Every write that would queue a DOM mutation is counted against the element's id.
let writes = [];
class Stub {
  constructor(id) { this.id = id; this.attrs = new Map(); this.text = ''; this.cls = ''; this.children = []; this.dataset = {}; }
  setAttribute(n, v) { writes.push(`${this.id}@${n}`); this.attrs.set(n, String(v)); }
  getAttribute(n) { return this.attrs.has(n) ? this.attrs.get(n) : null; }
  hasAttribute(n) { return this.attrs.has(n); }
  removeAttribute(n) { if (this.attrs.has(n)) { writes.push(`${this.id}@-${n}`); this.attrs.delete(n); } }
  get textContent() { return this.text; }
  set textContent(v) { writes.push(`${this.id}#text`); this.text = String(v); }
  get className() { return this.cls; }
  set className(v) { writes.push(`${this.id}.class`); this.cls = String(v); }
  get hidden() { return this.attrs.has('hidden'); }
  set hidden(v) { if (v) this.setAttribute('hidden', ''); else this.removeAttribute('hidden'); }
  get classList() {
    const own = () => new Set(this.cls.split(' ').filter(Boolean));
    return {
      contains: (c) => own().has(c),
      toggle: (c, force) => {
        const set = own(), on = force === undefined ? !set.has(c) : !!force;
        if (on !== set.has(c)) { if (on) set.add(c); else set.delete(c); this.className = [...set].join(' '); }
        return on;
      },
      remove: (c) => { const set = own(); if (set.delete(c)) this.className = [...set].join(' '); },
      add: (c) => { const set = own(); if (!set.has(c)) { set.add(c); this.className = [...set].join(' '); } },
    };
  }
  get innerHTML() { return this.html; }
  set innerHTML(html) {
    this.html = String(html);
    // The target mark's children: the hp tick, the name, the distance and the bomb's diamond.
    let n = 0;
    this.children = (html.match(/<(path|text|rect)/g) || []).map((m) => new Stub(`${this.id}/${m.slice(1)}${n++}`));
  }
  appendChild(child) { this.children.push(child); return child; }
  get firstElementChild() { return this.first ||= new Stub(`${this.id}/first`); }
  cloneNode() { const copy = new Stub(`${this.id}/copy`); copy.attrs = new Map(this.attrs); return copy; }
  querySelector(sel) { return (this.q ||= {})[sel] ||= new Stub(`${this.id} ${sel}`); }
  getBoundingClientRect() { return { bottom: 0 }; }
}

const saved = Object.fromEntries(['window', 'document', 'innerWidth', 'innerHeight']
  .map((k) => [k, Object.getOwnPropertyDescriptor(globalThis, k)]));
const set = (k, value) => Object.defineProperty(globalThis, k, { value, configurable: true, writable: true });
const elements = new Map();
let marks = 0;
set('window', Object.assign(new EventTarget(), { innerWidth: WIDTH, innerHeight: HEIGHT }));
set('innerWidth', WIDTH); set('innerHeight', HEIGHT);
set('document', {
  body: new Stub('body'),
  getElementById: (id) => { if (!elements.has(id)) elements.set(id, new Stub(id)); return elements.get(id); },
  createElementNS: () => new Stub(`mark${marks++}`),
});

try {
  const flight = new Flight();
  flight.position.set(-1000, 900, -1800);
  flight.velocity.set(0, 0, -200);
  Object.assign(flight, { gear: false, gearPosition: 0, onGround: false, grounded: false, ias: 190, mach: .6, throttle: .8, bombs: 0 });
  const chase = new ChaseCamera(WIDTH / HEIGHT);
  chase.update(1 / 60, flight, null, true, true, null);
  const camera = chase.camera;
  camera.updateMatrixWorld(true);

  const input = { locked: true, freeLook: false, returningLook: false, aimOffscreen: false, keys: new Set(),
    cursorScreen: () => ({ x: WIDTH / 2, y: HEIGHT / 2 }) };
  const instructor = { state: { stallGuard: 0 } };
  // Two practice targets well ahead in the sky, so the terrain sight line is clear.
  const target = (name, offset) => ({ name, hp: 4, maxHp: 8, destroyed: false, position: flight.position.clone().add(offset) });
  const airTargets = [target('MIG-15', V3(-300, 150, -3000)), target('TU-95 BEAR', V3(400, 250, -4000))];
  const effects = { targets: [], killEvents: [], reload: {}, rangeHit: 0, engagement: null };
  const engagement = { effects, airTargets, selected: null, aircraft: null,
    seeker: { enabled: false, locked: false, target: null, direction: V3(0, 0, -1), status: '' },
    laser: { active: false, point: V3() } };
  effects.engagement = engagement;

  const hud = new Hud();
  hud.reset();
  const frame = () => {
    writes = [];
    hud.update(flight, camera, input, instructor, effects, {});
    hud.updateMarkers(flight, camera, input, effects, false);
    hud.updateEngagement(flight, camera, input, engagement, false, null);
    hud.updateKillConfirmation(1 / 60, effects);
    return writes;
  };
  // Both cases run and report, so a run on old code shows each failure on its own.
  const failures = [];
  const check = (name, fn) => {
    try { fn(); pass(name); } catch (error) { failures.push(error); console.log('FAIL', name, '·', error.message.split('\n')[0]); }
  };

  check('HUD writes only what changed', () => {
  const first = frame();
  assert(first.length > 20, `the first frame writes the HUD (${first.length})`);
  const second = frame();
  assert.deepEqual(second, [], 'an unchanged frame writes nothing');
  flight.throttle = .9;
  assert.deepEqual(frame(), ['throttle#text'], 'a changed readout writes only its own text');
  airTargets[1].position.x += 40;
  const moved = frame();
  assert(moved.length >= 1 && moved.every((w) => w.startsWith('mark1')), `a moved target writes only its own mark: ${moved}`);
  console.log('  writes', JSON.stringify({ first: first.length, second: second.length, moved: moved.length }));
  });

  check('target labels give way to the player aircraft', () => {
  // The player's aircraft: a 16 m by 11 m box at the flight's pose. A target straight behind it
  // from the camera loses its name and distance and keeps its tick; one off to the side keeps all.
  const root = new THREE.Group();
  root.add(new THREE.Mesh(new THREE.BoxGeometry(11, 3, 16)));
  root.position.copy(flight.position); root.quaternion.copy(flight.attitude);
  engagement.aircraft = { root, type: 'typhoon' };
  const behind = flight.position.clone().sub(camera.position).normalize().multiplyScalar(2500).add(camera.position);
  airTargets[0].position.copy(behind);
  airTargets[1].position.copy(behind).add(V3(1200, 0, 0));
  frame();
  const shown = (g, i) => g.children[i].getAttribute('display') !== 'none';
  const [over, aside] = airTargets.map((t) => hud.targetMarks.get(t));
  assert.equal(over.getAttribute('visibility'), 'visible', 'the target behind the jet is still marked');
  assert(!shown(over, 1) && !shown(over, 2), 'a label over the jet hides its name and distance');
  assert(shown(over, 0), 'a label over the jet keeps its hp tick');
  assert(aside.getAttribute('visibility') === 'visible' && shown(aside, 1) && shown(aside, 2), 'a target clear of the jet keeps its label');
  // A detached view (munition or map camera) puts no aircraft in the way.
  writes = [];
  hud.updateEngagement(flight, camera, input, engagement, true, null);
  assert(shown(over, 1) && shown(over, 2), 'a detached view does not reserve the jet');
  // At the edge of the screen the mark stands and its name, which would be cut, does not.
  const ahead = (x) => V3(x / innerWidth * 2 - 1, .3, .5).unproject(camera).sub(camera.position).normalize().multiplyScalar(2500).add(camera.position);
  airTargets[1].position.copy(ahead(innerWidth - 30)); hud.updateEngagement(flight, camera, input, engagement, true, null);
  assert(aside.getAttribute('visibility') === 'visible' && !shown(aside, 1) && !shown(aside, 2), 'a name the edge would cut is not shown');
  airTargets[1].position.copy(ahead(innerWidth - 80)); hud.updateEngagement(flight, camera, input, engagement, true, null);
  assert(shown(aside, 1), 'and it is shown again once there is room for it');
  });

  check('the gun pipper follows the rounds of the gun it belongs to', () => {
  const side = new Flight(); side.position.copy(flight.position); side.velocity.copy(flight.velocity); side.onGround = false;
  side.attitude.setFromAxisAngle(V3(0, 1, 0), .12);
  for (const airframe of ['typhoon', 'wyvern']) {
    side.airframe = airframe;
    hud.updateMarkers(side, camera, input, effects, false);
    const round = side.position.clone().addScaledVector(side.basis().forward, side.spec.gun.speed * 2)
      .addScaledVector(side.velocity, 2).add(V3(0, -19.62, 0));
    const p = hud.project(round, camera);
    assert.equal(elements.get('pipper').getAttribute('transform'), `translate(${p.x.toFixed(1)},${p.y.toFixed(1)})`, airframe);
  }
  });

  check('the mark stays on a target whose hit is being watched', () => {
  const weapon = { target: airTargets[0] }, watched = { target: airTargets[0], point: airTargets[1].position.clone() };
  const head = elements.get('seekerHead'), at = () => head.getAttribute('transform');
  airTargets[0].destroyed = true;
  hud.updateEngagement(flight, camera, input, engagement, true, weapon, null);
  assert.equal(head.getAttribute('visibility'), 'hidden', 'a destroyed target nobody is watching has no mark');
  hud.updateEngagement(flight, camera, input, engagement, true, weapon, watched);
  assert.equal(head.getAttribute('visibility'), 'visible', 'the watched one keeps it');
  const p = hud.project(watched.point, camera);
  assert.equal(at(), `translate(${p.x.toFixed(1)},${p.y.toFixed(1)})`, 'at the point the view keeps');
  airTargets[0].position.x += 900;
  hud.updateEngagement(flight, camera, input, engagement, true, weapon, watched);
  assert.equal(at(), `translate(${p.x.toFixed(1)},${p.y.toFixed(1)})`, 'and not where the target went when it came back');
  airTargets[0].destroyed = false;
  input.keys.add('KeyU');
  hud.update(flight, camera, input, instructor, effects, {});
  assert(![...elements.values()].some((e) => /MUNITION VIEW|RELEASE/.test(e.text)), 'a held key is not announced to the hand holding it');
  input.keys.delete('KeyU');
  });
  check('no mark is drawn over the screen\'s own print', () => {
  const at = (x, y) => V3(x / WIDTH * 2 - 1, 1 - y / HEIGHT * 2, .5).unproject(camera).sub(camera.position).normalize().multiplyScalar(2500).add(camera.position);
  const [a, b] = airTargets, mark = (t) => hud.targetMarks.get(t), shown = (g, i) => g.children[i].getAttribute('display') !== 'none';
  const list = elements.get('systems') || document.getElementById('systems');
  list.getBoundingClientRect = () => ({ left: 1300, right: 1560, top: 300, bottom: 420, width: 260, height: 120 });
  hud.printedSize = ''; for (const t of airTargets) t.destroyed = false;
  a.position.copy(at(1400, 380)); b.position.copy(at(1270, 360)); for (const t of airTargets) t._sightAt = undefined;
  hud.updateEngagement(flight, camera, input, engagement, true, null);
  assert.equal(mark(a).getAttribute('visibility'), 'hidden', 'over the list there is neither name nor health');
  assert(mark(b).getAttribute('visibility') === 'visible' && !shown(mark(b), 1), 'beside it the health stays and the name gives way');
  b.position.copy(at(900, 360)); b._sightAt = undefined; hud.updateEngagement(flight, camera, input, engagement, true, null);
  assert(shown(mark(b), 1), 'and clear of it both are drawn');
  const above = () => { b.position.copy(at(1400, 298)); b._sightAt = undefined; hud.updateEngagement(flight, camera, input, engagement, true, null); return mark(b).getAttribute('visibility'); };
  assert.equal(above(), 'visible', 'just above the list the bar stands clear of it'); engagement.taken = (t) => t === b;
  assert.equal(above(), 'hidden', 'over the picture of a weapon the diamond of a bomb on its way would not, and is not drawn');
  hud.updateEngagement(flight, camera, input, engagement, false, null);
  assert.equal(mark(b).getAttribute('visibility'), 'visible', 'from the aircraft one with a missile coming is never without its mark');
  const drawn = /\(([-\d.]+),([-\d.]+)\)/.exec(mark(b).getAttribute('transform')).slice(1).map(Number);
  assert(drawn[0] + 7 <= 1294 || drawn[0] - 7 >= 1566 || drawn[1] + 6 <= 296 || drawn[1] - 8 >= 424, `its diamond stands clear of the list: ${drawn}`);
  assert.equal(mark(b).children[3].getAttribute('stroke-dasharray'), '4 3', 'and says it is not at its place'); delete engagement.taken;
  b.position.copy(at(900, 360)); b._sightAt = undefined;

  // Following a weapon: its own target, then the hit with no words on it.
  a.position.copy(at(700, 360)); a._sightAt = undefined;
  const weapon = { target: a };
  hud.updateEngagement(flight, camera, input, engagement, true, weapon, null);
  assert(mark(a).getAttribute('visibility') === 'visible' && shown(mark(a), 1) && mark(b).getAttribute('visibility') === 'hidden', 'only the target it is going for');
  weapon.strike = { target: a, position: a.position }; hud.updateEngagement(flight, camera, input, engagement, true, weapon, { target: a, point: a.position });
  assert(mark(a).getAttribute('visibility') === 'visible' && !shown(mark(a), 1) && !shown(mark(a), 2), 'struck, it keeps its health and loses its name');
  assert.equal(mark(b).getAttribute('visibility'), 'hidden');
  hud.updateEngagement(flight, camera, input, engagement, true, { strike: { target: null, position: a.position } }, null);
  assert(airTargets.every((t) => mark(t).getAttribute('visibility') === 'hidden'), 'a miss is watched with nothing marked');
  hud.updateEngagement(flight, camera, input, engagement, true, null);
  assert(shown(mark(a), 1) && mark(b).getAttribute('visibility') === 'visible', 'the map camera marks everything');
  delete list.getBoundingClientRect; hud.printedSize = '';
  });
  check('the message of a kill is not on a stop screen and does not outlast its own weapon', () => {
  const own = new Hud(), kill = elements.get('killConfirmation'), first = {}, second = {}, events = { killEvents: [] };
  own.reset();
  const show = (dt, followed) => { own.updateKillConfirmation(dt, events, followed); return !kill.hidden; };
  assert(!show(.1, first)); events.killEvents.push({ kind: 'air' }); assert(show(.1, first), 'shown over its own hit');
  assert(kill.classList.contains('watching'));
  own.setStatus('PAUSED'); assert(!show(0, first), 'not over a stop screen'); own.setStatus(''); assert(show(.1, first), 'and it is back for the time it had left');
  assert(show(.1, null), 'it stays when the view comes back'); assert(!kill.classList.contains('watching'));
  assert(!show(.1, second), 'and goes when another weapon is followed');
  events.killEvents.push({ kind: 'naval' }); assert(show(.1, second)); assert(show(1, second)); assert(!show(1.5, second));
  });
  check('a lost aircraft and a finished landing stop on a screen with two buttons', () => {
  const screen = () => elements.get('status').html || '';
  const hud = new Hud(); hud.reset();
  const ended = [], cleared = [];
  const options = { onEnd: (kind) => ended.push(kind), onEndClear: () => cleared.push(true) };
  const own = new Flight();
  const update = (set, extra = {}) => { Object.assign(own, set); hud.update(own, camera, input, instructor, effects, { ...options, ...extra }); };
  update({ crashed: true, crashReason: 'attitude', onGround: false });
  assert.match(screen(), /^AIRCRAFT LOST<small>Rolled over on the ground\.<\/small>/);
  assert.match(screen(), /id="flyAgain">FLY AGAIN <kbd>R<\/kbd>.*id="returnMenu">CHANGE AIRCRAFT</);
  update({});
  assert.deepEqual(ended, ['lost'], 'said once');
  input.locked = false; input.stopScreen = true; update({});
  assert.equal(elements.get('hint').text, '', 'the buttons have the cursor, so nothing asks for a click on the view');
  input.stopScreen = false; update({});
  assert.match(elements.get('hint').text, /^Click the view/, 'with no buttons standing, a click is what takes the controls');
  input.locked = true;
  hud.setStatus(''); update({});
  assert.match(screen(), /AIRCRAFT LOST/, 'drawn again when a resume or a restored view clears it');
  hud.setStatus('GRAPHICS LOST'); update({});
  assert.equal(screen(), 'GRAPHICS LOST', 'but never over another screen');
  hud.reset(); ended.length = 0;
  own.reset(); own.velocity.set(0, 0, -40);
  update({ landed: true, onGround: true });
  assert.equal(screen(), '', 'still rolling');
  own.velocity.set(0, 0, -1); update({}, { touch: true });
  assert.match(screen(), /^LANDED<div/);
  assert.doesNotMatch(screen(), /<kbd>/, 'the phone has no R key');
  own.velocity.set(0, 0, -12); update({});
  assert.equal(screen(), '', 'it goes when the aircraft moves off');
  assert.equal(cleared.length, 1);
  own.velocity.set(0, 0, -1); update({});
  assert.match(screen(), /^LANDED/, 'and is back when it stops');
  own.velocity.set(0, 0, -5); update({});
  assert.match(screen(), /^LANDED/, 'a creep past the stopping speed does not flicker it');
  assert.deepEqual(ended, ['landed', 'landed']);
  });
  check('the weapons stand one to a row', () => {
  const hud = new Hud(), own = new Flight();
  const rows = (airframe, set) => { own.airframe = airframe; own.reset(); Object.assign(own, set); hud.update(own, camera, input, instructor, effects, {}); return elements.get('weapons').text.split('\n'); };
  assert.deepEqual(rows('typhoon', {}), ['GUN 150', 'BRIMSTONE 6', 'MISSILE 2']);
  assert.deepEqual(rows('wyvern', {}), ['GUN 400', 'TORPEDO 1', 'ROCKETS 16']);
  assert.deepEqual(rows('typhoon', { bombs: 0 }), ['GUN 150', 'BRIMSTONE RELOAD 25 S', 'MISSILE 2']);
  });
  check('the buttons stand on their ground until the aircraft is well away, once a sortie', () => {
  const hud = new Hud(), own = new Flight(), aloft = () => document.body.classList.contains('aloft'), floor = JERSEY.seaLevel;
  const update = (set) => { Object.assign(own, set); hud.update(own, camera, input, instructor, effects, {}); };
  const at = (height, set = {}) => { own.position.set(6000, floor + height, 9000); update(set); };
  hud.reset(); assert(!aloft(), 'a sortie starts with them');
  at(1.9, { onGround: true }); assert(!aloft(), 'on the ground');
  at(60, { onGround: false }); assert(!aloft(), 'just off it');
  at(200); assert(aloft(), 'well away, they go');
  writes = []; at(200); assert(!writes.some((w) => w.startsWith('body')), 'and it is said once');
  at(1.9, { onGround: true, landed: true }); assert(aloft(), 'they do not come back on landing');
  hud.reset(); assert(!aloft(), 'the next sortie starts with them again');
  at(300, { crashed: true, onGround: false }); assert(!aloft(), 'a wreck thrown up is not a climb');
  });
  check('a target with a bomb on its way wears the diamond of a bomb', () => {
    const [a, b] = airTargets, worn = (t) => hud.targetMarks.get(t).children[3]?.getAttribute('visibility'), sent = [a];
    const mid = (t) => t.position.clone(), were = mid(b); b.position.copy(mid(a)).add(V3(30, 40, 0)); a._sightAt = b._sightAt = undefined; const name = (t) => hud.targetMarks.get(t).children[1].getAttribute('display'); engagement.selected = b; engagement.taken = () => false; frame(); assert.notEqual(name(b), 'none');
    engagement.taken = (t) => t === a; frame(); assert.equal(name(b), 'none', 'a name gives way to the diamond of another'); engagement.selected = null; b.position.copy(were); b._sightAt = undefined;
    engagement.taken = (t) => sent.includes(t); frame(); assert.deepEqual([worn(a), worn(b)], ['inherit', 'hidden']); assert.deepEqual(frame(), [], 'and nothing more is written');
    sent.length = 0; frame(); assert.equal(worn(a), 'hidden'); delete engagement.taken;
  });
  check('on the phone the marks go down to the foot of the readouts, and one with a bomb under the picture is held there in dashes', () => {
    const at = (x, y) => V3(x / WIDTH * 2 - 1, 1 - y / HEIGHT * 2, .5).unproject(camera).sub(camera.position).normalize().multiplyScalar(1000).add(camera.position);
    const own = new Hud(), [a, b] = airTargets, box = (left, right, top, bottom) => () => ({ left, right, top, bottom, width: right - left, height: bottom - top }), y = (e) => +/,([-\d.]+)\)/.exec(e.getAttribute('transform'))[1], dashes = (e) => e.getAttribute('stroke-dasharray');
    const readouts = document.getElementById('telemetry'), hint = document.getElementById('hint'), aim = document.getElementById('nextMark'), kept = [a, b].map((t) => t.position.clone()), foot = HEIGHT - 20, sent = [];
    document.body.classList.add('touch'); readouts.getBoundingClientRect = box(100, 400, HEIGHT - 60, foot); hint.getBoundingClientRect = box(100, 500, HEIGHT - 120, HEIGHT - 90);
    engagement.taken = (t) => sent.includes(t); flight.bombs = 6;
    const look = (p, q, impact, target = a) => { a.position.copy(p); b.position.copy(q); a._sightAt = b._sightAt = undefined; engagement.next = target && { mesh: { position: impact.clone().sub(V3(0,1,0)) } }; own.printedSize = ''; own.updateMarkers(flight, camera, input, effects, false); own.updateEngagement(flight, camera, input, engagement, false, null); };
    const mark = (t) => own.targetMarks.get(t), seen = (e) => e.getAttribute('visibility') === 'visible';
    try {
      const middle = WIDTH / 2;
      look(at(middle, 300), at(WIDTH + 300, 340), at(WIDTH + 300, 340));
      assert(seen(aim) && dashes(aim) === '4 3', 'the last target to the side still has a next mark');
      sent.push(b); look(at(middle, 300), at(WIDTH + 300, 340), at(middle, 300));
      assert(seen(mark(b)) && dashes(mark(b).children[3]) === '4 3', 'its diamond stays after launch');
      sent.pop();
      look(at(middle, HEIGHT - 60), at(300, HEIGHT - 100), at(middle, HEIGHT - 60));
      assert(seen(aim) && seen(mark(a)), 'beside the readouts and as low as they are, the next mark and the target are marked'); assert.equal(dashes(aim), 'none'); assert(!seen(mark(b)), 'and nothing is drawn over the hint');
      look(at(middle, 300), at(middle, 300), at(300, HEIGHT - 100)); assert(seen(aim) && dashes(aim) === '4 3', 'the next mark is moved off the hint, in dashes');
      { const [px, py] = /\(([-\d.]+),([-\d.]+)\)/.exec(aim.getAttribute('transform')).slice(1).map(Number); assert(px + 14 <= 94 || px - 14 >= 506 || py + 14 <= HEIGHT - 124 || py - 14 >= HEIGHT - 86, `clear of the hint: ${px},${py}`); }
      sent.push(b); look(at(middle, HEIGHT + 90), at(middle + 80, HEIGHT + 200), at(middle, HEIGHT + 90));
      assert(seen(aim) && y(aim) <= foot - 9 && dashes(aim) === '4 3', 'under the picture the next mark on a target is held above the foot, in dashes'); assert(!seen(mark(a)), 'a target with no bomb is not');
      assert(seen(mark(b)) && y(mark(b)) <= foot - 9 && dashes(mark(b).children[3]) === '4 3' && mark(b).children[1].getAttribute('display') === 'none', 'one with a bomb is, with no name');
      const x = (e) => +/\(([-\d.]+),/.exec(e.getAttribute('transform'))[1]; sent.push(a); look(at(middle, HEIGHT + 90), at(middle + 4, HEIGHT + 90), at(middle + 2, HEIGHT + 90)); const row = [mark(a), aim, mark(b)].map(x); assert(row[1] - row[0] > 20 && row[2] - row[1] > 20 && Math.abs(row[1] - middle) < 6, `held together they stand apart, in order, where they were: ${row}`);
      writes = []; own.updateMarkers(flight, camera, input, effects, false); own.updateEngagement(flight, camera, input, engagement, false, null); assert.deepEqual(writes, [], 'and it writes nothing more while it is held');
      sent.shift(); look(at(middle, HEIGHT + 90), camera.position.clone().multiplyScalar(2).sub(at(middle, 300)), at(middle, HEIGHT + 90), null); assert(!seen(aim), 'a missing target is not held'); assert(!seen(mark(b)), 'nor is a target behind');
      flight.bombs = 0; look(at(middle, HEIGHT + 90), at(middle, 300), at(middle, HEIGHT + 90)); assert(!seen(aim), 'nor anything with the bombs gone');
    } finally { document.body.classList.remove('touch'); delete readouts.getBoundingClientRect; delete hint.getBoundingClientRect; delete engagement.taken; delete engagement.next; flight.bombs = 0; [a, b].forEach((t, i) => t.position.copy(kept[i])); own.targetMarks.forEach((g) => g.setAttribute('visibility', 'hidden')); }
  });
  // What a mark that the player depends on does where it would be hidden: it is moved, or drawn all the same.
  const placedAt = (e) => /\(([-\d.]+),([-\d.]+)\)/.exec(e.getAttribute('transform')).slice(1).map(Number);
  const shownMark = (e) => e.getAttribute('visibility') === 'visible';
  const toward = (x, y, far) => V3(x / WIDTH * 2 - 1, 1 - y / HEIGHT * 2, .5).unproject(camera).sub(camera.position).normalize().multiplyScalar(far).add(camera.position);
  const sighting = (run) => {
    const own = new Hud(), [a, b] = airTargets, kept = [a, b].map((t) => t.position.clone()), jet = engagement.aircraft;
    const list = document.getElementById('systems');
    list.getBoundingClientRect = () => ({ left: 1300, right: 1560, top: 300, bottom: 420, width: 260, height: 120 });
    engagement.aircraft = null; flight.bombs = 6; for (const t of airTargets) t.destroyed = false;
    const look = () => { own.printedSize = ''; for (const t of airTargets) t._sightAt = undefined; own.updateMarkers(flight, camera, input, effects, false); own.updateEngagement(flight, camera, input, engagement, false, null); };
    try { run({ own, a, b, look, aim: document.getElementById('nextMark'), mark: (t) => own.targetMarks.get(t) }); }
    finally { engagement.aircraft = jet; flight.bombs = 0; delete engagement.taken; delete engagement.next; engagement.selected = null; delete list.getBoundingClientRect; [a, b].forEach((t, i) => { t.position.copy(kept[i]); t._sightAt = undefined; }); }
  };
  check('a target with a missile coming is marked though the land hides it, and far off', () => sighting(({ a, b, look, mark }) => {
    // Both under the ground, so that no line of sight reaches them.
    for (const [t, x] of [[a, -200], [b, 200]]) { const at = V3(flight.position.x + x, 0, flight.position.z - 5000); at.y = groundHeight(at.x, at.z) - 40; t.position.copy(at); }
    engagement.taken = (t) => t === a; look();
    assert(shownMark(mark(a)) && mark(a).children[3].getAttribute('visibility') === 'inherit', 'the one with a missile coming wears its diamond');
    assert.equal(mark(a).children[3].getAttribute('stroke-dasharray'), 'none', 'at its own place');
    assert(!shownMark(mark(b)), 'one with none is still hidden by the land');
    a.position.copy(toward(700, 400, 8200)); look();
    assert(shownMark(mark(a)), 'and it keeps the diamond out to the reach of the missile');
  }));
  check('the next mark is moved clear of the print and held at the edge, never dropped', () => sighting(({ a, b, look, aim }) => {
    const next = () => { engagement.next = { mesh: { position: a.position.clone().sub(V3(0, 1, 0)) } }; look(); };
    b.position.copy(toward(300, 200, 2500)); a.position.copy(toward(1430, 360, 2500)); next();
    assert(shownMark(aim), 'under the list it is still marked');
    let [x, y] = placedAt(aim);
    assert(x + 14 <= 1294 || x - 14 >= 1566 || y + 14 <= 296 || y - 14 >= 424, `clear of the list: ${x},${y}`);
    assert.equal(aim.getAttribute('stroke-dasharray'), '4 3');
    a.position.copy(toward(900, -200, 2500)); next();
    assert(shownMark(aim), 'above the picture it is held at the top'); [x, y] = placedAt(aim);
    assert(y >= 14 && y < 60 && Math.abs(x - 900) < 300, `at the top, on its own side: ${x},${y}`);
    assert.equal(aim.getAttribute('stroke-dasharray'), '4 3');
  }));
  check('the next target is named clear of the aircraft when its mark is behind it', () => sighting(({ own, a, b, look, mark }) => {
    const root = new THREE.Group(); root.add(new THREE.Mesh(new THREE.BoxGeometry(11, 3, 16)));
    root.position.copy(flight.position); root.quaternion.copy(flight.attitude);
    engagement.aircraft = { root, type: 'typhoon' };
    a.position.copy(flight.position.clone().sub(camera.position).normalize().multiplyScalar(2500).add(camera.position));
    b.position.copy(toward(300, 200, 2500)); engagement.selected = a; look();
    const g = mark(a), [, name, distance] = g.children, rect = own.jetRect, [, y] = placedAt(g);
    assert(name.getAttribute('display') !== 'none' && distance.getAttribute('display') !== 'none', 'its name and distance are shown');
    const top = y + Number(name.getAttribute('y')) - 11, foot = y + Number(distance.getAttribute('y')) + 3;
    assert(top >= rect.y1 || foot <= rect.y0, `clear of the aircraft: ${top} to ${foot} against ${rect.y0} to ${rect.y1}`);
    // Its mark is behind the aircraft, so any line to it would cross the aircraft.
    assert.equal(g.children[4].getAttribute('visibility'), 'hidden', 'no line is drawn across the aircraft');
    // Out from behind the aircraft, it is written beside its mark as before.
    a.position.copy(toward(700, 250, 2500)); look();
    assert.deepEqual([name.getAttribute('y'), distance.getAttribute('y'), g.children[4].getAttribute('visibility')], ['-23', '17', 'hidden']);
  }));
  // Where a label and the next target's mark stand, and whether the line of one passes through a box.
  const labelBox = (g) => {
    const [x, y] = placedAt(g), [, name, distance] = g.children, at = x + Number(name.getAttribute('x') || 0), half = 42;
    return { x0: at - half, x1: at + half, y0: y + Number(name.getAttribute('y')) - 11, y1: y + Number(distance.getAttribute('y')) + 3, x, y };
  };
  const overlaps = (a, b) => a.x0 < b.x1 && a.x1 > b.x0 && a.y0 < b.y1 && a.y1 > b.y0;
  const passes = (g, r) => {
    const [x, y] = placedAt(g), [x0, y0, x1, y1] = g.children[4].getAttribute('d').match(/-?[\d.]+/g).map(Number);
    for (let i = 0; i <= 200; i++) { const px = x + x0 + (x1 - x0) * i / 200, py = y + y0 + (y1 - y0) * i / 200; if (px > r.x0 && px < r.x1 && py > r.y0 && py < r.y1) return true; }
    return false;
  };
  const squareAt = (e, half) => { const [x, y] = placedAt(e); return { x0: x - half, x1: x + half, y0: y - half, y1: y + half }; };
  const nextTarget = (a, b, run) => {
    const root = new THREE.Group(); root.add(new THREE.Mesh(new THREE.BoxGeometry(11, 3, 16)));
    root.position.copy(flight.position); root.quaternion.copy(flight.attitude);
    engagement.aircraft = { root, type: 'typhoon' }; engagement.selected = a; engagement.next = a; a.mesh = { position: a.position, getWorldPosition: (v) => v.copy(a.position) }; b.position.copy(toward(300, 200, 2500));
    try { run(); } finally { delete a.mesh; }
  };
  check('the next target is named above and below its own mark, not on it', () => sighting(({ a, b, look, aim, mark }) => nextTarget(a, b, () => {
    a.position.copy(toward(700, 250, 2500)); look();
    const g = mark(a), bracket = squareAt(aim, 14), [, name, distance] = g.children, [, y] = placedAt(g);
    assert(shownMark(aim) && name.getAttribute('display') !== 'none', 'marked and named');
    assert(y + Number(name.getAttribute('y')) + 3 <= bracket.y0, `the name over the mark: ${y + Number(name.getAttribute('y'))} against ${bracket.y0}`);
    assert(y + Number(distance.getAttribute('y')) - 10 >= bracket.y1, `the distance under it: ${y + Number(distance.getAttribute('y'))} against ${bracket.y1}`);
    assert.equal(g.children[4].getAttribute('visibility'), 'hidden');
  })));
  check("no other name is printed over the next target's mark", () => sighting(({ a, b, look, aim, mark }) => nextTarget(a, b, () => {
    engagement.selected = b; a.position.copy(toward(700, 250, 2500)); b.position.copy(toward(700, 275, 2500)); look();
    const g = mark(b), name = g.children[1];
    assert(name.getAttribute('display') === 'none' || !overlaps(labelBox(g), squareAt(aim, 14)), 'the other gives way');
  })));
  check("the next target's name, written apart, clears its mark and its line clears the aircraft", () => sighting(({ own, a, b, look, aim, mark }) => nextTarget(a, b, () => {
    a.position.copy(toward(700, 250, 2500)); look();
    const rect = { ...own.aircraftRect(engagement.aircraft, camera) }, middle = (rect.x0 + rect.x1) / 2;
    // Marks all round the aircraft and just inside it.
    let apart = 0, lined = 0; const wrong = [];
    for (const x of [rect.x0 - 60, rect.x0 - 8, rect.x0 + 20, middle, rect.x1 - 20, rect.x1 + 8, rect.x1 + 60]) for (const y of [rect.y0 - 30, rect.y0 - 6, (rect.y0 + rect.y1) / 2, rect.y1 + 6, rect.y1 + 20, rect.y1 + 60]) {
      a.position.copy(toward(x, y, 2500)); look();
      const g = mark(a), [, name] = g.children, at = `a mark at ${Math.round(x)},${Math.round(y)}`;
      if (!shownMark(g)) continue;   // under the screen's own print no name is owed
      assert(shownMark(aim) && name.getAttribute('display') !== 'none', `${at}: marked and named`);
      const box = labelBox(g), bracket = squareAt(aim, 14);
      if (overlaps(box, rect)) wrong.push(`${at}: letters on the aircraft`);
      if (overlaps(box, bracket)) { const [, , distance] = g.children; if (name.getAttribute('x') !== '0' || Number(name.getAttribute('y')) > -23 || Number(distance.getAttribute('y')) < 17) wrong.push(`${at}: letters on its own mark`); }
      if (name.getAttribute('x') !== '0') apart++;
      if (g.children[4].getAttribute('visibility') === 'inherit') { lined++; if (passes(g, box)) wrong.push(`${at}: the line through the letters`); if (passes(g, rect)) wrong.push(`${at}: the line across the aircraft`); }
    }
    assert.deepEqual(wrong.slice(0, 3), [], `${wrong.length} faults, among them ${wrong.slice(0, 3).join('; ')}`);
    assert(apart > 4 && lined > 0, `some were written apart and some of those joined by a line: ${apart}, ${lined}`);
    // A mark just under the aircraft with the place below it taken: the name goes elsewhere, still clear of everything.
    a.position.copy(toward(middle, rect.y1 + 6, 2500)); b.position.copy(toward(middle, rect.y1 + 40, 2500)); engagement.taken = (t) => t === b; look();
    const g = mark(a), box = labelBox(g);
    assert(g.children[1].getAttribute('display') !== 'none' && !overlaps(box, squareAt(aim, 14)) && !overlaps(box, rect) && !overlaps(box, squareAt(mark(b), 9)), 'clear of its mark, the aircraft and the diamond of another');
    if (g.children[4].getAttribute('visibility') === 'inherit') assert(!passes(g, rect) && !passes(g, box), 'and so is its line');
  })));
  // Six missiles on their way to six targets: every diamond is to be told from the next, wherever the marks have to stand.
  const six = (run) => {
    const own = new Hud(), kept = effects.targets, sent = new Set();
    const list = Array.from({ length: 6 }, (_, i) => ({ name: `TARGET ${i + 1}`, hp: 8, maxHp: 8, destroyed: false, position: V3() }));
    effects.targets = list; engagement.taken = (t) => sent.has(t); flight.bombs = 6;
    const readouts = document.getElementById('telemetry'), jet = engagement.aircraft, air = airTargets.map((t) => t.destroyed);
    engagement.aircraft = null; for (const t of airTargets) t.destroyed = true;
    const box = (left, right, top, bottom) => () => ({ left, right, top, bottom, width: right - left, height: bottom - top });
    const look = () => { own.printedSize = ''; for (const t of list) t._sightAt = undefined; writes = []; own.updateMarkers(flight, camera, input, effects, false); own.updateEngagement(flight, camera, input, engagement, false, null); return writes; };
    // The diamonds shown, and any two of them that overlap.
    const shared = () => {
      const at = list.filter((t) => sent.has(t)).map((t) => { const g = own.targetMarks.get(t); assert(shownMark(g) && g.children[3].getAttribute('visibility') === 'inherit', `${t.name} wears no diamond`); return [t.name, ...placedAt(g)]; });
      return at.flatMap(([a, x, y], i) => at.slice(i + 1).filter(([, u, v]) => Math.abs(x - u) + Math.abs(y - v) < 14).map(([b, u, v]) => `${a} at ${x},${y} and ${b} at ${u},${v}`));
    };
    try { run({ own, list, sent, look, shared, box, readouts, aim: document.getElementById('nextMark'), mark: (t) => own.targetMarks.get(t) }); }
    finally { effects.targets = kept; engagement.aircraft = jet; airTargets.forEach((t, i) => { t.destroyed = air[i]; }); delete engagement.taken; delete engagement.next; flight.bombs = 0; document.body.classList.remove('touch'); delete readouts.getBoundingClientRect; own.targetMarks.forEach((g) => g.setAttribute('visibility', 'hidden')); }
  };
  check('marks held under the picture never stand on one another, with print to one side of the middle', () => six(({ list, sent, look, shared, box, readouts, mark }) => {
    const middle = WIDTH / 2, foot = HEIGHT - 20; document.body.classList.add('touch');
    // The readouts reach almost to the middle, as they do on a small phone, so a mark cannot be stepped sideways past them.
    for (const [left, right] of [[middle - 300, middle - 10], [middle + 10, middle + 300], [middle - 40, middle + 40]]) {
      readouts.getBoundingClientRect = box(left, right, HEIGHT - 60, foot);
      for (const spread of [2, 9, 30]) {
        list.forEach((t, i) => { t.position.copy(toward(middle + (i - 2.5) * spread, HEIGHT + 120, 2500)); sent.add(t); });
        look();
        assert.deepEqual(shared().slice(0, 3), [], `print from ${left} to ${right}, targets ${spread} px apart`);
        for (const t of list) { const [x, y] = placedAt(mark(t)); assert(mark(t).children[3].getAttribute('stroke-dasharray') === '4 3', 'held, and says so'); assert(x + 9 <= left - 6 || x - 9 >= right + 6 || y + 9 <= HEIGHT - 64, `clear of the readouts: ${x},${y}`); }
        assert.deepEqual(look(), [], 'and nothing more is written while nothing moves');
      }
    }
  }));
  check('diamonds whose targets lie together in the picture are still told apart', () => six(({ list, sent, look, shared, mark }) => {
    for (const apart of [0, 3, 8, 12]) {
      list.forEach((t, i) => { t.position.copy(toward(600 + i * apart, 250 + (i % 2) * apart / 2, 3000)); sent.add(t); });
      look();
      assert.deepEqual(shared().slice(0, 3), [], `targets ${apart} px apart`);
      const first = placedAt(mark(list[0])); assert(Math.hypot(first[0] - 600, first[1] - 250) < 1.5 && mark(list[0]).children[3].getAttribute('stroke-dasharray') === 'none', `one keeps its own place: ${first}`);
      assert(list.slice(1).every((t) => { const [x, y] = placedAt(mark(t)); return Math.hypot(x - 600, y - 250) < 110; }), 'and the rest stay near theirs');
      assert.deepEqual(look(), [], 'and nothing more is written while nothing moves');
    }
    // Far enough apart, each stands at its own target and none is in dashes.
    list.forEach((t, i) => t.position.copy(toward(400 + i * 60, 250, 3000))); look();
    list.forEach((t, i) => { const [x, y] = placedAt(mark(t)); assert(Math.abs(x - 400 - i * 60) < 1 && Math.abs(y - 250) < 1 && mark(t).children[3].getAttribute('stroke-dasharray') === 'none', `${t.name} at ${x},${y}`); });
  }));
  check("the next target's bracket takes its own diamond with it, and no other diamond stands inside it", () => six(({ list, sent, look, shared, box, readouts, aim, mark }) => {
    const middle = WIDTH / 2; document.body.classList.add('touch'); readouts.getBoundingClientRect = box(middle - 300, middle - 10, HEIGHT - 60, HEIGHT - 20);
    const inside = (a, b) => Math.abs(a[0] - b[0]) < 14 && Math.abs(a[1] - b[1]) < 14;
    for (const [x, y] of [[700, 250], [middle, HEIGHT + 120]]) {
      list.forEach((t, i) => { t.position.copy(toward(x + (i - 2) * 2, y, 2500)); sent.add(t); }); const next = list[2]; engagement.next = next;
      next.mesh = { position: next.position, getWorldPosition: (out) => out.copy(next.position) };
      look();
      assert(Math.hypot(...placedAt(mark(next)).map((v, k) => v - placedAt(aim)[k])) < 2.5, `the bracket is round its own diamond: ${placedAt(aim)} and ${placedAt(mark(next))}`);
      assert.deepEqual(shared().slice(0, 3), []);
      // With no missile on its way to it, the bracket is its own, and no diamond of another reads as the next target's.
      sent.delete(next); look();
      assert.deepEqual(list.filter((t) => sent.has(t) && inside(placedAt(mark(t)), placedAt(aim))).map((t) => t.name), [], `at ${x},${y}`);
      assert.deepEqual(look(), [], 'and nothing more is written while nothing moves');
      sent.add(next); delete next.mesh;
    }
  }));
  check('beside the weapon a hold would follow stands the key, and nowhere else', () => {
  document.body.dataset.watch = '';
  try {
    const hud = new Hud(), own = new Flight(), text = (id) => document.getElementById(id).text;
    own.reset(); hud.update(own, camera, input, instructor, effects, {});
    assert.deepEqual(['gunRow', 'bombRow', 'missileRow'].map(text), ['GUN 150', 'BRIMSTONE 6', 'MISSILE 2'], 'each weapon has a row of its own');
    const shown = () => ['bombWatch', 'missileWatch'].filter((id) => !document.getElementById(id).hidden);
    const held = (id) => document.getElementById(id).classList.contains('held');
    const bomb = { guided: true, mesh: { parent: {} } }, missile = { mesh: { parent: {} } };
    const look = (last, followed = null) => { effects.lastMunition = last; writes = []; hud.updateEngagement(flight, camera, input, engagement, !!followed, followed); return writes.filter((w) => /Watch/.test(w)); };
    look(null); assert.deepEqual(shown(), [], 'nothing in the air');
    look(bomb); assert.deepEqual(shown(), ['bombWatch']); assert(!held('bombWatch'));
    assert.deepEqual(look(bomb), [], 'and nothing is written while nothing changes');
    look(missile); assert.deepEqual(shown(), ['missileWatch'], 'the last one released');
    look(missile, missile); assert(held('missileWatch'), 'held, it says so');
    missile.expired = true; look(missile, missile); assert.deepEqual(shown(), ['missileWatch'], 'through the hold on its hit');
    look(missile); assert.deepEqual(shown(), [], 'and it is gone with the hold');
    Object.assign(flight, { crashed: true }); look(bomb); assert.deepEqual(shown(), [], 'a wreck has the view'); flight.crashed = false;
  } finally { delete document.body.dataset.watch; delete effects.lastMunition; }
  });
  // A salvo's marks and its one notice, on a HUD of their own.
  const salvoing = (run) => {
    const own = new Hud(), far = (name, x, y) => ({ kind: 'ground', name, hp: 8, maxHp: 8, destroyed: false, position: flight.position.clone().add(V3(x, y, -3000)) });
    // Six close together ahead of the nose and a little under it, as the range's vehicles are from some way off.
    const six = [[-90, -150], [-55, -160], [-20, -150], [15, -165], [50, -150], [85, -160]].map(([x, y], i) => far(`TARGET ${i + 1}`, x, y));
    const jet = engagement.aircraft, air = airTargets.map((t) => t.destroyed), held = new Set(); own.reset();
    engagement.aircraft = null; effects.targets = six; airTargets.forEach((t) => { t.destroyed = true; }); flight.bombs = 6;
    Object.assign(engagement, { salvo: true, boxed: [], taken: (t) => held.has(t), outOf: (t) => (t.position.z > flight.position.z ? 'NO TARGET AHEAD' : '') });
    const look = () => { own.printedSize = ''; for (const t of six) t._sightAt = undefined; own.updateMarkers(flight, camera, input, effects, false); own.updateEngagement(flight, camera, input, engagement, false, null); };
    const ring = () => document.getElementById('salvoRing').getAttribute('visibility') === 'visible', at = (e) => /\(([-\d.]+),([-\d.]+)\)/.exec(e.getAttribute('transform')).slice(1).map(Number);
    // Where each box is drawn, whether it is part of its target's mark or an element of its own.
    const boxes = () => { const parts = six.map((t) => own.targetMarks.get(t)).filter((g) => g?.children[5]?.getAttribute('visibility') === 'inherit');
      return (parts.length ? parts : document.getElementById('markers').children.filter((c) => c.getAttribute('class') === 'salvo-box' && c.getAttribute('visibility') === 'visible')).map(at); };
    try { run({ own, six, held, look, ring, boxes, at }); }
    finally { engagement.aircraft = jet; effects.targets = []; airTargets.forEach((t, i) => { t.destroyed = air[i]; }); flight.bombs = 0; flight.airframe = 'typhoon'; document.getElementById('salvoRing').setAttribute('visibility', 'hidden'); for (const k of ['salvo', 'boxed', 'taken', 'outOf']) delete engagement[k]; }
  };
  check('six boxes do not touch, and each becomes a diamond where it stood', () => salvoing(({ own, six, held, look, boxes, at }) => {
    look(); const drawn = boxes(); assert.equal(drawn.length, 6, `${drawn.length} boxes`);
    const touching = drawn.flatMap((p, i) => drawn.slice(i + 1).filter((q) => Math.abs(p[0] - q[0]) < 18 && Math.abs(p[1] - q[1]) < 18)).length;
    assert.equal(touching, 0, `${touching} pairs of boxes touch`);
    const before = six.map((t) => at(own.targetMarks.get(t))); for (const t of six) held.add(t); look();
    for (const [i, t] of six.entries()) { const g = own.targetMarks.get(t); assert.equal(g.children[3].getAttribute('visibility'), 'inherit'); assert.deepEqual(at(g), before[i], `${t.name} jumps`); }
    assert.equal(boxes().length, 0, 'and no box is left');
  }));
  check('a mark that stands aside does not hop to and fro as the marks round it draw apart, and goes home once there is room', () => salvoing(({ own, six, look, at }) => {
    look(); const marks = six.slice(0, 3).map((t) => own.targetMarks.get(t)), said = [];
    // The third wants a place the first has. A slot between the first two is just too narrow, then just wide enough.
    const frame = (gap, first = 803) => { own.print = []; own.edge = 900; own.mark = null;
      [[first, 563], [803 - gap, 549.5], [788, 556]].forEach(([x, y], i) => own.worn.push({ t: six[i], g: marks[i], p: { x, y }, held: false, boxed: true, salvo: false }));
      own.settle(engagement); return at(marks[2]); };
    for (const gap of [39.9, 39.95, 40.02, 39.9, 40.02, 40.1, 40.4]) said.push(frame(gap));
    const hops = said.slice(1).map((p, i) => Math.hypot(p[0] - said[i][0], p[1] - said[i][1]));
    assert(Math.max(...hops) < 4, `it hops ${Math.max(...hops).toFixed(1)} px`);
    assert.deepEqual(frame(60, 900), [788, 556], 'with room it is back on its target');
  }));
  check('the circle is drawn only when a press could be of use', () => salvoing(({ six, look, ring }) => {
    look(); assert(ring(), 'with targets ahead');
    flight.bombs = 0; look(); assert(!ring(), 'with none left'); flight.bombs = 6;
    flight.onGround = true; look(); assert(!ring(), 'on the ground'); flight.onGround = false;
    flight.airframe = 'wyvern'; look(); assert(!ring(), 'on an aircraft with no salvo'); flight.airframe = 'typhoon';
    for (const t of six) t.position.z = flight.position.z + 3000; look(); assert(!ring(), 'with every target behind');
    for (const t of six) t.position.set(flight.position.x + 2900, t.position.y, flight.position.z - 900); look(); assert(!ring(), 'with every target far off to the side');
    six[0].position.set(flight.position.x, six[0].position.y, flight.position.z - 3000); six[0].destroyed = true; look(); assert(!ring(), 'with the one ahead destroyed');
  }));
  check('one notice counts what one press hit', () => salvoing(({ own }) => {
    const el = document.getElementById('killConfirmation'), hit = (volley, dt = .3, kind = 'ground') => { effects.killEvents.push({ kind, volley }); own.updateKillConfirmation(dt, effects); return el.textContent; };
    assert.equal(hit(1), 'GROUND TARGET DESTROYED!'); assert.equal(hit(1), '2 GROUND TARGETS DESTROYED!'); assert.equal(hit(1), '3 GROUND TARGETS DESTROYED!');
    own.updateKillConfirmation(5, effects); assert(el.hidden, 'and it goes');
    assert.equal(hit(1, 2), '4 GROUND TARGETS DESTROYED!', 'one more of the same press after it has gone'); assert(!el.hidden);
    own.updateKillConfirmation(5, effects); assert.equal(hit(2), 'GROUND TARGET DESTROYED!', 'another press starts again');
    assert.equal(hit(2, .3, 'naval'), '2 TARGETS DESTROYED!', 'a ship among them');
    own.reset(); assert.equal(hit(1), 'GROUND TARGET DESTROYED!', 'a new sortie owes nothing');
  }));
  if (failures.length) throw failures[0];
} finally {
  for (const [k, d] of Object.entries(saved)) { if (d) Object.defineProperty(globalThis, k, d); else delete globalThis[k]; }
}
