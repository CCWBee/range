// The picture held to the phone, with no phone and no page: the way between the page and the picture at each turn, the hold it
// starts with and keeps, a size or an angle that comes late, two holds taken wrong, and a page that may not turn; then the sweep
// with no readings. Run: node tools/test_stage.mjs (chained from test_flight.mjs).
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { stage, sideOf, turnOf, apart, wayUp, toPicture, boxToPicture } from '../src/stage.js';
import { sweep } from './hold_sweep.mjs';

const pass = (name, data = {}) => console.log('PASS', name, JSON.stringify(data));
const names = ['window', 'document', 'screen', 'setTimeout'], saved = Object.fromEntries(names.map((k) => [k, Object.getOwnPropertyDescriptor(globalThis, k)]));
const set = (k, value) => Object.defineProperty(globalThis, k, { value, configurable: true, writable: true });

// A page that records what is written on it. Its resize listeners are the stage's own.
let writes = 0;
const recorded = (target) => new Proxy(target, { set(o, k, v) { writes++; o[k] = v; return true; } });
const root = { style: recorded({ vars: {}, setProperty(name, value) { writes++; this.vars[name] = value; } }), dataset: recorded({}) };
const body = { style: recorded({}) }, listeners = {};
const orientation = { angle: 0, addEventListener(type, f) { listeners[`screen ${type}`] = f; } };
const win = { innerWidth: 430, innerHeight: 932, addEventListener(type, f) { listeners[type] = f; } };
set('window', win); set('document', { body, documentElement: root }); set('screen', { orientation });
set('setTimeout', () => 0);   // the clock is passed in, so nothing waits

// The page as it stands: upright or wide, and the angle it says.
const page = (angle, W, H) => { orientation.angle = angle; win.innerWidth = W; win.innerHeight = H; };
const upright = (angle = 0) => page(angle, 430, 932), wide = (angle = 90) => page(angle, 932, 430);
// The way up of a phone held at an angle, tipped back far enough to leave most of it in the plane of the screen.
const up = (angle, inPlane = .8) => ({ x: Math.sin(angle * Math.PI / 180) * inPlane, y: Math.cos(angle * Math.PI / 180) * inPlane, z: Math.sqrt(1 - inPlane * inPlane) });
const seen = () => ({ turn: stage.turn, hold: stage.hold, width: stage.width, height: stage.height });

try {
  {
    // The table: a page point in the picture at each turn, and back.
    const W = 430, H = 932, px = 100, py = 250;
    const table = { 0: [px, py], 90: [py, W - px], 180: [W - px, H - py], 270: [H - py, px] };
    const back = { 0: (x, y) => [x, y], 90: (x, y) => [W - y, x], 180: (x, y) => [W - x, H - y], 270: (x, y) => [y, H - x] };
    for (const turn of [0, 90, 180, 270]) {
      const p = toPicture(turn, px, py, W, H);
      assert.deepEqual([p.x, p.y], table[turn], `turn ${turn}`);
      assert.deepEqual(back[turn](p.x, p.y), [px, py], `turn ${turn} and back`);
      // A box stays a box: the same two corners, with the sides swapped on an odd turn.
      const box = { left: 10, top: 20, right: 110, bottom: 60, width: 100, height: 40 }, b = boxToPicture(turn, box, W, H);
      assert.deepEqual([b.width, b.height], turn % 180 ? [40, 100] : [100, 40], `the box at turn ${turn}`);
      assert.deepEqual([b.right - b.left, b.bottom - b.top], [b.width, b.height]);
      const corners = [[b.left, b.top], [b.right, b.bottom]].map(([x, y]) => back[turn](x, y));
      assert.deepEqual([Math.min(corners[0][0], corners[1][0]), Math.min(corners[0][1], corners[1][1]), Math.max(corners[0][0], corners[1][0]), Math.max(corners[0][1], corners[1][1])], [10, 20, 110, 60], `the box back at turn ${turn}`);
      assert.deepEqual(boxToPicture(turn, { left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0 }, W, H), { left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0 }, 'an element not laid out is nowhere');
    }
    // The two holds of a screen make the picture wider than high on every page it can show.
    for (const angle of [0, 90, 180, 270]) for (const shape of [true, false]) {
      const side = sideOf(angle, shape);
      for (const hold of [side, side + 180]) assert.equal(turnOf(hold, angle) % 180 === 0, shape, `${angle} ${shape} ${hold}`);
    }
    assert.deepEqual([sideOf(0, false), sideOf(90, true), sideOf(270, true), sideOf(0, true), sideOf(270, false)], [90, 90, 90, 0, 0]);
    assert.deepEqual([turnOf(90, 0), turnOf(90, 270), apart(-170, 180), apart(190, 270)], [90, 180, 10, 80]);
    assert.equal(wayUp(up(90)), 90); assert.equal(wayUp(up(90, .2)), null);
    pass('the page and the picture map to each other at all four turns');
  }

  {
    // Until it is allowed, the answers are the window's and the page is left alone.
    upright();
    assert.deepEqual(seen(), { turn: 0, hold: 0, width: 430, height: 932 });
    assert.equal(stage.measure(0), false); assert.equal(stage.settle(up(270)), false);
    const event = { clientX: 40, clientY: 70 }, box = { left: 1, top: 2, right: 3, bottom: 4, width: 2, height: 2 };
    assert.deepEqual(stage.point(event), { x: 40, y: 70 });
    assert.equal(stage.box({ getBoundingClientRect: () => box }), box, 'the element\'s own box');
    wide(270); assert.deepEqual(seen(), { turn: 0, hold: 270, width: 932, height: 430 });
    assert.equal(writes, 0, 'nothing written'); assert.deepEqual(listeners, {});
    pass('a page that may not turn is neither written nor moved');
  }

  {
    // The start: a wide page as it stands, an upright one sideways; before any reading the hold goes with the page.
    upright(); stage.allow();
    assert.deepEqual(seen(), { turn: 90, hold: 90, width: 932, height: 430 });
    assert.equal(body.style.width, '932px'); assert.equal(body.style.height, '430px'); assert.equal(body.style.transformOrigin, '0 0');
    assert.equal(body.style.transform, 'translate(430px,0) rotate(90deg)');
    assert.equal(root.dataset.turn, '90'); assert.equal(root.style.vars['--w'], '932px'); assert.equal(root.style.vars['--h'], '430px');
    assert.deepEqual(stage.point({ clientX: 100, clientY: 250 }), { x: 250, y: 330 });
    const before = writes;
    assert.equal(stage.measure(0), false); assert.equal(writes, before, 'nothing written when nothing changed');
    let told = 0; stage.onchange = () => { told++; };
    wide(270); assert.equal(stage.measure(0), true);
    assert.deepEqual(seen(), { turn: 0, hold: 270, width: 932, height: 430 });
    assert.equal(body.style.transform, '', 'no transform at all when not turned'); assert.equal(told, 1);
    stage.onchange = null;
    assert(listeners.resize && listeners['screen change'], 'it follows the page by itself');
    upright(); listeners.resize(); assert.equal(stage.turn, 270, 'an upright page keeps the hold it has');
    // Pinched larger, the last answer stands; a page that is pinched from the start is still measured once.
    win.visualViewport = { scale: 2 };
    win.innerWidth = 215; win.innerHeight = 466; assert.equal(stage.measure(0), false);
    assert.deepEqual([stage.width, stage.height], [932, 430]);
    upright(); stage.allow(); assert.deepEqual(seen(), { turn: 90, hold: 90, width: 932, height: 430 });
    delete win.visualViewport;
    pass('the start: sideways on an upright page, straight on a wide one');
  }

  {
    // Both holds on both pages, once a reading has fixed the hold. The page turns under it and the picture does not.
    for (const hold of [90, 270]) {
      wide(90); stage.allow();
      stage.settle(up(hold));
      assert.equal(stage.hold, hold);
      const want = { 90: { 90: 0, 270: 180, 0: 90, 180: 270 }, 270: { 90: 180, 270: 0, 0: 270, 180: 90 } }[hold];
      for (const [angle, show] of [[0, upright], [90, wide], [270, wide], [180, upright], [90, wide]]) {
        show(angle); stage.measure(0);
        assert.deepEqual(seen(), { turn: want[angle], hold, width: 932, height: 430 }, `hold ${hold}, page ${angle}`);
      }
    }
    // A tablet that stands wide by nature holds 0 or 180.
    page(0, 1180, 820); stage.allow(); stage.settle(up(180));
    assert.deepEqual(seen(), { turn: 180, hold: 180, width: 1180, height: 820 });
    assert.equal(body.style.transform, 'translate(1180px,820px) rotate(180deg)');
    page(90, 820, 1180); stage.measure(0);
    assert.deepEqual(seen(), { turn: 90, hold: 180, width: 1180, height: 820 });
    wide(90); stage.allow(); stage.settle(up(270)); upright(0); stage.measure(0);
    assert.equal(body.style.transform, 'translate(0,932px) rotate(270deg)');
    pass('either hold on either page: the turn is the difference and the picture stays wide');
  }

  {
    // The new angle before the new size, both ways: the picture stays on the page that last agreed. The new size before the new
    // angle: the shape decides at once, an upright phone page being at angle 0 and a wide one taken to be at the hold.
    upright(0); stage.allow(); stage.settle(up(90));
    orientation.angle = 90; stage.measure(1000);
    assert.deepEqual(seen(), { turn: 90, hold: 90, width: 932, height: 430 }, 'angle first, turning to wide');
    wide(90); stage.measure(1100);
    assert.deepEqual(seen(), { turn: 0, hold: 90, width: 932, height: 430 });
    orientation.angle = 0; stage.measure(2000);
    assert.deepEqual(seen(), { turn: 0, hold: 90, width: 932, height: 430 }, 'angle first, turning upright');
    upright(0); stage.measure(2100);
    assert.deepEqual(seen(), { turn: 90, hold: 90, width: 932, height: 430 });
    win.innerWidth = 932; win.innerHeight = 430; stage.measure(3000);
    assert.deepEqual(seen(), { turn: 0, hold: 90, width: 932, height: 430 }, 'a wide page is never a quarter turned');
    orientation.angle = 90; stage.measure(3100);
    assert.deepEqual(seen(), { turn: 0, hold: 90, width: 932, height: 430 });
    win.innerWidth = 430; win.innerHeight = 932; stage.measure(4000);
    assert.deepEqual(seen(), { turn: 90, hold: 90, width: 932, height: 430 }, 'an upright page is always a quarter turned');
    orientation.angle = 0; stage.measure(4100);
    assert.deepEqual(seen(), { turn: 90, hold: 90, width: 932, height: 430 });
    pass('a size or an angle that comes late');
  }

  {
    // The page turns upright from a wide one with one of its two words far behind the other, with a reading and without: the
    // hold is never lost, and the picture's up on the device is the same when both have arrived.
    const lost = [];
    for (const read of [true, false]) for (const hold of [90, 270]) for (const first of ['angle', 'size']) for (const gap of [100, 500, 1900]) {
      wide(hold); stage.allow(); if (read) stage.settle(up(hold));
      if (first === 'angle') orientation.angle = 0; else { win.innerWidth = 430; win.innerHeight = 932; }
      stage.measure(1000); const one = stage.hold;
      stage.measure(1000 + gap);
      // A reading between the two words, of a phone held upright by then, moves nothing.
      if (read) stage.settle(up(0), 1000 + gap);
      const still = stage.hold;
      upright(0); stage.measure(1001 + gap);
      if (one !== hold || still !== hold || stage.hold !== hold || stage.turn !== hold) lost.push(`read ${read}, hold ${hold}, ${first} first, ${gap} ms: ${one}, ${still}, then hold ${stage.hold} turn ${stage.turn}`);
    }
    assert.deepEqual(lost, []);
    pass('a late word loses no hold');
  }

  {
    // A page looked at first while it was turning gives the screen the wrong two holds. They are changed once the angle and the
    // shape have gone against them for 2 s without a break, the hold going to the member nearer the last reading.
    for (const [angle, W, H, then, hold] of [[0, 932, 430, 90, 90], [0, 932, 430, 270, 270], [90, 430, 932, 0, 90], [90, 430, 932, 0, 270]]) {
      page(angle, W, H); stage.allow();
      assert.equal(stage.hold % 180, 0, 'taken for a screen wide at angle 0');
      if (then) { wide(then); stage.measure(1000); assert.equal(stage.turn, 0, 'a wide page is drawn straight meanwhile'); } else { upright(0); stage.measure(1000); }
      stage.settle(up(hold), 1500);
      stage.measure(2999); assert.equal(stage.hold % 180, 0, 'not yet');
      stage.measure(3000);
      assert.deepEqual([stage.hold, stage.turn, stage.width, stage.height], [hold, then ? 0 : hold, 932, 430], `loaded at ${angle}, ${W} x ${H}`);
    }
    // A break in the 2 s starts them again, and without a reading the hold is the page's own, or the first of the two.
    page(0, 932, 430); stage.allow(); wide(270); stage.measure(1000); page(0, 932, 430); stage.measure(2000); wide(270); stage.measure(2500);
    stage.measure(4000); assert.equal(stage.hold % 180, 0);
    stage.measure(4500); assert.deepEqual(seen(), { turn: 0, hold: 270, width: 932, height: 430 });
    page(90, 430, 932); stage.allow(); upright(0); stage.measure(0); stage.measure(2000);
    assert.deepEqual(seen(), { turn: 90, hold: 90, width: 932, height: 430 });
    // Once settled, a reading only ever chooses between the two.
    for (const angle of [0, 45, 135, 180, 225]) { stage.settle(up(angle)); assert.equal(stage.hold % 180, 90, `reading ${angle}`); }
    pass('two holds taken wrong are put right after 2 s');
  }

  {
    // The reading that settles the hold.
    upright(0); stage.allow();
    assert.equal(stage.settle(up(270, .2)), false); assert.equal(stage.hold, 90, 'a phone lying flat keeps the hold');
    assert.equal(stage.settle(up(0)), false); assert.equal(stage.hold, 90, 'held upright it is no nearer either hold');
    // A bank to 100 degrees is 80 from the other hold.
    assert.equal(stage.settle(up(90 + 100)), false); assert.equal(stage.settle(up(90 - 100)), false); assert.equal(stage.hold, 90);
    assert.equal(stage.settle(up(270 - 61)), false); assert.equal(stage.hold, 90);
    assert.equal(stage.settle(up(270 - 59)), true); assert.equal(stage.hold, 270, 'the phone the other way');
    assert.deepEqual(seen(), { turn: 270, hold: 270, width: 932, height: 430 });
    assert.equal(stage.settle(up(270)), false);
    // Once read, the hold no longer goes with the page.
    wide(90); stage.measure(0); assert.deepEqual(seen(), { turn: 180, hold: 270, width: 932, height: 430 });
    pass('the hold is settled by the way up, by a clear margin, and then kept');
  }

  {
    // A phone that gives no reading at all: an upright page keeps the hold. A wide page is followed, since only turning the phone
    // turns it there and no reading will ever say so.
    wide(270); stage.allow(); upright(0); stage.measure(0);
    assert.deepEqual(seen(), { turn: 270, hold: 270, width: 932, height: 430 }, 'the picture keeps its up when the page turns upright');
    wide(90); stage.measure(1000); assert.deepEqual(seen(), { turn: 0, hold: 90, width: 932, height: 430 }, 'the other landscape is followed');
    upright(0); stage.measure(2000); assert.deepEqual(seen(), { turn: 90, hold: 90, width: 932, height: 430 }, 'and is then the one kept');
    pass('with no reading, the hold is kept on an upright page');
  }
} finally {
  stage.turns = false; stage.onchange = null; stage.listening = false;
  for (const [k, d] of Object.entries(saved)) { if (d) Object.defineProperty(globalThis, k, d); else delete globalThis[k]; }
}
{
  const { runs, failed, examples } = await sweep(fileURLToPath(new URL('..', import.meta.url)), { readings: [false] });
  assert.deepEqual(failed, {}, JSON.stringify(examples, null, 1));
  pass('every order and gap of a turn with no readings', { runs });
}
console.log('ALL STAGE CHECKS PASS');
