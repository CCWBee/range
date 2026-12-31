// The desktop and the phone tell the same sortie. Run: node tools/test_tiers.mjs (chained from
// test_flight.mjs). The two have their own wording; what is checked here is that they speak, fall
// silent and change leg at the same moments, by putting both hint writers through the same states.
import assert from 'node:assert/strict';
import * as THREE from '../vendor/three.module.js';
import { Flight } from '../physics.js';
import { Hud, returnLeg, RANGE_CENTRE } from '../src/hud.js';
import { Touch, autoGear } from '../src/touch.js';
import { AIRPORT } from '../src/airport.js';

const V3 = (...v) => new THREE.Vector3(...v);
const pass = (name, data = {}) => console.log('PASS', name, JSON.stringify(data));
const LEVEL = { state: { stallGuard: 0 } }, HELD = { state: { stallGuard: 0.6 } };
const input = { locked: true, freeLook: false, keys: new Set(), devCamera: false };

function flying(airframe, set = {}) {
  const f = new Flight(); f.airframe = airframe; f.reset();
  f.position.set(-1000, 800, 2000); f.velocity.set(0, 0, -150);
  Object.assign(f, { onGround: false, grounded: false, gear: false, gearPosition: 0, airborneTime: 60, alpha: 0.05, ias: 150 }, set);
  return f;
}
function line(f, effects, options = {}, keys = input) {
  const hud = Object.assign(Object.create(Hud.prototype), { scratch: V3(), el: { hint: { textContent: '', className: '' } } });
  hud.updateHint(f, keys, effects, options);
  return hud.el.hint;
}
const desktop = (f, effects, options) => line(f, effects, options).textContent;
function phone(f, effects, { paused = false, instructor = LEVEL, watching = false, sensors = true } = {}) {
  const touch = Object.assign(Object.create(Touch.prototype), { sensors, fallbackNoted: !sensors, veteran: false });
  return touch.hint(f, effects, paused, instructor, watching);
}
const effects = (rangeHit = 0) => ({ rangeHit, engagement: null });

{
  for (const airframe of ['typhoon', 'wyvern']) {
    const f = flying(airframe);
    assert.equal(desktop(f, effects(), { paused: true }), '', 'paused, the desktop hint is empty');
    assert.equal(phone(f, effects(), { paused: true }).text, '', 'and the phone\'s');
    const lost = flying(airframe, { crashed: true, position: V3(12000, 0, 0) });
    assert.equal(desktop(lost, effects()), '', 'lost outside the box, the desktop hint is still empty');
    assert.equal(phone(lost, effects()).text, '');
    const pausedOut = flying(airframe, { position: V3(12000, 900, 0) });
    assert.equal(desktop(pausedOut, effects(), { paused: true }), '', 'and paused outside it');
  }
  pass('paused or lost, neither tier repeats the status block in the hint', {});
}
{
  // The weapon camera has the view: no coaching, but a stall and the edge of the map still speak.
  const near = { position: V3(RANGE_CENTRE.x, 800, RANGE_CENTRE.z) }, watching = true;
  // With a target to send a missile at, so that the line over the range has something to ask for.
  const aimed = { rangeHit: 0, engagement: { next: {} }, bombs: [] };
  for (const airframe of ['typhoon', 'wyvern']) for (const set of [near, { ...near, bombs: 0 }, {}]) {
    assert.notEqual(phone(flying(airframe, set), aimed).text, '', 'spoken in the ordinary view');
    assert.equal(phone(flying(airframe, set), aimed, { watching }).text, '', 'and silent while a hit is watched');
  }
  assert.equal(phone(flying('typhoon', { ...near, alpha: 1 }), effects(), { watching }).voice, 'warning');
  assert.match(phone(flying('typhoon', { position: V3(12000, 900, 0) }), effects(), { watching }).text, /Turn back/);
  pass('the phone does not coach over the weapon camera', {});
}
{
  // The leg home. The Typhoon goes when its bombs are gone; a Wyvern without its torpedo still has
  // sixteen rockets, and goes home once something is destroyed.
  const home = { desktop: /Return to runway|lower the gear/, phone: /Throttle back|Slow to/ };
  for (const [airframe, bombs, hits, goes] of [['typhoon', 4, 0, false], ['typhoon', 0, 0, true], ['typhoon', 4, 1, true],
    ['wyvern', 1, 0, false], ['wyvern', 0, 0, false], ['wyvern', 0, 1, true]]) {
    const f = flying(airframe, { bombs }), e = effects(hits), where = `${airframe}, ${bombs} left, ${hits} destroyed`;
    assert.equal(returnLeg(f, e), goes, where);
    assert.equal(home.desktop.test(desktop(f, e)), goes, `desktop: ${where}: ${desktop(f, e)}`);
    assert.equal(home.phone.test(phone(f, e).text), goes, `phone: ${where}: ${phone(f, e).text}`);
  }
  pass('both tiers turn for home on the same condition, in either aircraft', {});
}
{
  // What cannot wait comes first, in the same order: the stall, then the edge of the map, then the rest.
  for (const airframe of ['typhoon', 'wyvern']) {
    const out = V3(11500, 900, 0), gearDown = { gear: true, gearPosition: 1 };
    const stalled = flying(airframe, { stall: true, position: out.clone(), ...gearDown });
    assert.equal(desktop(stalled, effects()), 'STALL. LOWER THE NOSE.');
    assert.equal(phone(stalled, effects()).voice, 'warning');
    const edge = flying(airframe, { position: out.clone(), ...gearDown });
    assert.equal(desktop(edge, effects()), 'Turn back towards the airfield.');
    assert(/Turn back towards the airfield/.test(phone(edge, effects()).text));
  }
  pass('the stall and the edge of the map come first on both tiers', {});
}
{
  // The stall warning: the desktop's has always lit while the instructor holds the nose down.
  const slow = flying('typhoon', { ias: 66 });
  assert.equal(phone(slow, effects(), { instructor: HELD }).voice, 'warning', 'the phone warns when the instructor is guarding the stall');
  assert.notEqual(phone(slow, effects(), { instructor: LEVEL }).voice, 'warning');
  // Each aircraft is warned at its own angle.
  const angle = 0.26;
  assert.notEqual(phone(flying('typhoon', { alpha: angle }), effects()).voice, 'warning');
  assert.equal(phone(flying('wyvern', { alpha: angle }), effects()).voice, 'warning', 'the Wyvern stalls at a smaller angle and is warned at one');
  assert.equal(desktop(flying('wyvern', { alpha: angle }), effects()), 'STALL. LOWER THE NOSE.');
  pass('the phone warns of a stall as early as the desktop', {});
}
{
  // Over the range both call for the weapon in hand.
  const over = RANGE_CENTRE.clone().setY(800);
  assert(/rocket/i.test(desktop(flying('wyvern', { position: over.clone() }), effects())) && /ROCKET/.test(phone(flying('wyvern', { position: over.clone() }), effects()).text));
  const reach = { rangeHit: 0, engagement: { next: {} }, bombs: [] };
  assert(/Brimstone/.test(desktop(flying('typhoon', { position: over.clone() }), reach)) && /BRIMSTONE/.test(phone(flying('typhoon', { position: over.clone() }), reach).text));
  pass('over the range both tiers name the weapon the aircraft carries', {});
}
{
  // Neither asks for a press that would be refused, and the phone does not name a cap that reads something else.
  const over = () => flying('typhoon', { position: RANGE_CENTRE.clone().setY(800) });
  const none = { rangeHit: 0, engagement: { next: null }, bombs: [] };
  assert.equal(desktop(over(), none), '', 'nothing in reach, and the desktop asks for nothing');
  assert.equal(phone(over(), none).text, '', 'nor the phone, which does not send the player home with six aboard either');
  const one = { rangeHit: 0, engagement: { next: {} }, bombs: [{}] };
  const held = Object.assign(Object.create(Touch.prototype), { sensors: true, watches: true, veteran: false });
  assert.equal(held.hint(over(), one, false, LEVEL, false).text, '', 'the cap reads HOLD while one is in the air');
  assert(/Brimstone/.test(desktop(over(), one)), 'the key is still the key');
  assert(/BRIMSTONE/.test(held.hint(over(), { ...one, bombs: [] }, false, LEVEL, false).text), 'with none in the air the cap has its name again');
  pass('no hint asks for a press that would be refused or names a cap that is not there', {});
}
{
  // The gear hint belongs to the climb out: on the leg home the wheels are down because the same
  // instructor asked for them.
  const down = { gear: true, gearPosition: 1, position: V3(2500, 150, -3500) };
  // The wheels go up by themselves, so no line asks for the key.
  assert.equal(desktop(flying('typhoon', down), effects()), 'Climb straight ahead.');
  assert(/Return to runway/.test(desktop(flying('typhoon', down), effects(1))), `on the leg home: ${desktop(flying('typhoon', down), effects(1))}`);
  // Sent home with every bomb gone and nothing hit, a reload on the way does not turn it back.
  const spent = { ...effects(), bombsSpent: true };
  assert(returnLeg(flying('typhoon', { bombs: 4 }), spent), 'still going home');
  assert(!returnLeg(flying('wyvern', { bombs: 1 }), spent), 'the Wyvern still has its rockets');
  pass('the leg home keeps its instructions with the wheels down and after a reload', {});
}
{
  // Landing is landing whatever is still aboard, and the wheels are spoken of only where they are the next thing.
  const final = { gear: true, gearPosition: 1, position: V3(0, 94, 1500), velocity: V3(0, -4, -85), ias: 85.6, bombs: 4 };
  for (const airframe of ['typhoon', 'wyvern']) for (const hits of [0, 1]) {
    const f = flying(airframe, { ...final, position: final.position.clone(), velocity: final.velocity.clone() });
    assert.match(desktop(f, effects(hits)), /^Return to runway 08/, `${airframe}, ${hits} destroyed: ${desktop(f, effects(hits))}`);
    // The phone's line follows the lever and not the height: with it back, asking for it again would be asking for a stall.
    f.throttle = .5; assert.equal(phone(f, effects(hits)).text, 'Throttle back to descend.');
    f.throttle = 0; assert.equal(phone(f, effects(hits)).text, 'Level the phone and let the aircraft settle.');
    f.position.y = 30;
    assert.match(desktop(f, effects(hits)), /^Just before touchdown/); assert.equal(phone(f, effects(hits)).text, 'Level the phone and let the aircraft settle.');
    f.position.set(0, 94, -6000);
    assert.doesNotMatch(desktop(f, effects(0)), /runway 08/, 'flying away from the runway is not landing on it');
  }
  const off = flying('typhoon', { gear: true, gearPosition: 1, position: V3(0, 40, -1500), velocity: V3(0, 8, -90), airborneTime: 4 });
  assert.doesNotMatch(desktop(off, effects()), /touchdown/, 'nor is having just left it');
  for (const [where, far] of [['far off', flying('typhoon', { position: V3(-6000, 300, -7000), ias: 194, velocity: V3(0, 0, -194) })], ['too fast', flying('typhoon', { position: V3(0, 300, 2500), ias: 194 })]]) {
    assert.doesNotMatch(desktop(far, effects(1)), /gear/, where); assert.doesNotMatch(phone(far, effects(1)).text, /gear/, where);
  }
  pass('both tiers talk of landing when the aircraft is landing, and of the wheels when they are next', {});
}
{
  // One stall warning on each tier, which no notice and no camera replaces.
  const notice = { rangeHit: 0, engagement: { noticeTime: 3, notice: 'MISSILES RELOADING' } };
  const stalled = () => flying('typhoon', { stall: true, airborneTime: 3, gear: true, gearPosition: 1 });
  assert.equal(desktop(flying('typhoon'), notice), 'MISSILES RELOADING', 'a notice takes the hint in ordinary flight');
  for (const keys of [input, { ...input, devCamera: true }]) {
    const el = line(stalled(), notice, {}, keys);
    assert.equal(el.textContent, 'STALL. LOWER THE NOSE.'); assert.equal(el.className, 'warning', 'and flashes');
  }
  const said = phone(stalled(), effects());
  assert.equal(said.text, 'STALL. TILT THE PHONE FORWARDS.', 'just off the ground, with the gear still down');
  const el = line(stalled(), notice, { touch: true, hint: said.text, hintVoice: said.voice });
  assert.equal(el.textContent, said.text); assert.equal(el.className, 'warning');
  assert.equal(phone(stalled(), effects(), { sensors: false }).text, 'STALL. LOWER THE NOSE.', 'with no tilt there is no phone to tilt');
  assert.equal(line(stalled(), effects(), { paused: true }).textContent, '', 'and nothing while paused');
  pass('the stall warning holds against every notice', {});
}
{
  // The hints name only what is on the screen and the keys that work.
  const out = flying('typhoon', { position: V3(1500, 800, 0) });
  assert.match(desktop(out, effects()), /^The range is \d+ km [a-z ]+\.$/, 'over the coast too: the direction to the range');
  const wyvern = flying('wyvern', { position: V3(0, 800, 2000), bombs: 1 });
  assert.match(desktop(wyvern, effects()), /Fly low and level towards the ship, then drop the torpedo\.$/);
  assert.doesNotMatch(desktop(flying('wyvern', { position: V3(0, 800, 2000), bombs: 0 }), effects()), /torpedo/, 'not once it is gone');
  const ground = flying('typhoon', { onGround: true, velocity: V3(), ias: 0 });
  assert.equal(desktop(ground, effects()), 'Line up on runway 08. Hold Shift for full power.');
  ground.velocity.set(0, 0, -40); ground.ias = 40;
  assert.equal(desktop(ground, effects()), 'Keep straight with Q and E.');
  assert.equal(desktop(flying('typhoon', { landed: true, onGround: true, velocity: V3() }), effects()), '', 'stopped, the end screen speaks');
  assert.equal(phone(flying('typhoon', { landed: true, onGround: true, velocity: V3() }), effects()).text, '');
  pass('the desktop hints say what to do next', {});
}
{
  // Both tiers printed the gear speed, and asked for it, until the wheels came down by themselves at any speed. Neither asks for the wheels now.
  for (const [airframe, speed] of [['typhoon', 335], ['wyvern', 290]]) {
    const f = flying(airframe, { position: V3(0, 400, 2500), bombs: 0 });
    assert.equal(f.spec.gearSpeed, speed);
    assert.equal(desktop(f, effects(1)), 'Press B to slow down. Keep the runway threshold in the circle.');
    assert.equal(phone(f, effects(1)).text, 'Throttle back and line up with the runway.');
  }
  pass('both tiers say what to do with the runway ahead', {});
}
