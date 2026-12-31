// How it flies in the hand, above all on a phone: no pose holds it upside down or takes it into the ground, a long pull goes over the
// top, and a person can land it. Chained from tools/test_flight.mjs.
//   node tools/test_handling.mjs [folder with control.js, physics.js, src and vendor]      an older version, which should fail
import { fileURLToPath } from 'node:url';
import { load, phoneLayer, land, tally } from './landing_pilot.mjs';

const own = process.argv[1]?.endsWith('test_handling.mjs'), folder = (own && process.argv[2]) || fileURLToPath(new URL('..', import.meta.url));
const game = await load(folder), { Flight, Instructor, THREE, aimFromTilt, AZIMUTH_MAX, ELEVATION_MAX, ELEVATION_DOWN } = game;
const { Sim } = await import(new URL('../src/sim.js', import.meta.url).href);
const DEG = Math.PI / 180, dt = 1 / 120, V3 = (...v) => new THREE.Vector3(...v), failures = [], r1 = (x) => Math.round(x * 10) / 10;
const check = (name, body) => { const wrong = [], data = body((ok, what) => { if (!ok) wrong.push(what); }); if (wrong.length) { failures.push(name); console.error('FAIL', name, `${wrong.length}:`, wrong.slice(0, 6).join('; ')); } else console.log('PASS', name, JSON.stringify(data ?? {})); };
const bankOf = (f) => { const { up, right } = f.basis(); return Math.atan2(-right.y, up.y) / DEG; }, pathOf = (f) => Math.asin(f.velocity.y / Math.max(1, f.velocity.length())) / DEG;
const phone = (f, lean, lift) => aimFromTilt(f, lean * AZIMUTH_MAX, lift * (lift < 0 ? ELEVATION_DOWN : ELEVATION_MAX)), shown = (o) => JSON.stringify(o).replace(/"/g, '');

function airborne({ airframe = 'typhoon', speed = airframe === 'wyvern' ? 140 : 200, bank = 0, height = 900, power = .8, bombs = null } = {}) {
  const f = new Flight(); f.airframe = airframe; f.reset(); if (bombs !== null) f.bombs = bombs;
  f.position.set(-3000, height, 3000); f.velocity.set(0, 0, -speed); f.gear = false; f.gearPosition = 0; f.onGround = f.grounded = false; f.airborneTime = 20; f.throttle = f.spool = power;
  f.attitude.setFromAxisAngle(V3(0, 0, -1), bank * DEG); return f;
}
// Flown for `seconds` with whatever `hand` points at: (flight, time) => direction. `watch` may stop it by returning true.
function fly(f, seconds, hand, watch = () => {}, keys = {}) {
  const ins = new Instructor(), aim = { active: true, direction: null };
  for (let t = 0; t < seconds - dt / 2 && !f.crashed; t += dt) { aim.direction = hand(f, t); const cmd = ins.update(dt, f, aim, keys); f.step(dt, cmd); if (watch(f, t + dt, cmd, ins)) break; }
  return f;
}

check('no pose of the phone but a push takes it into the ground, from any bank', (expect) => {
  let most = 0, flown = 0, turned = Infinity;
  for (const airframe of ['typhoon', 'wyvern']) for (const lean of [0, .2, -.35, .6, 1, -1]) for (const lift of [0, .5, .76, .85, 1]) for (const bank of [0, 60, -90, 120, -150, 180]) {
    const power = flown % 3 === 1 && airframe === 'typhoon' ? 1.12 : flown % 3 ? 1 : .8, f = airborne({ airframe, bank, power }); let low = 900, round = 0, was = 0;
    fly(f, 30, () => phone(f, lean, lift), () => { low = Math.min(low, f.position.y); const h = Math.atan2(f.velocity.x, -f.velocity.z); round += Math.atan2(Math.sin(h - was), Math.cos(h - was)); was = h; });
    flown++; expect(!f.crashed && low > 650, shown({ airframe, power, lean, lift, bank, end: f.crashReason || `lost ${Math.round(900 - low)} m` })); most = Math.max(most, 900 - low);
    if (Math.abs(lean) === 1 && lift === 0) { turned = Math.min(turned, Math.sign(lean) * round / DEG); expect(Math.sign(lean) * round > 200 * DEG, shown({ airframe, lean, bank, turnedOnly: Math.round(round / DEG) })); }
  }
  return { flown, mostLost: Math.round(most), leastTurnIn30s: Math.round(turned) };
});

// All of a lean is nearly all of the wing, so a pull has little left to add to it: it must not cost any of the turn. Half a lean has plenty.
check('a pull tightens a lean', (expect) => {
  const out = {};
  for (const airframe of ['typhoon', 'wyvern']) { const rate = (lift, lean = 1) => { const f = airborne({ airframe }); let from = 0; fly(f, 3, () => phone(f, lean, lift), (g, t) => { if (Math.abs(t - 1) < dt / 2) from = Math.atan2(g.velocity.x, -g.velocity.z); }); return (Math.atan2(f.velocity.x, -f.velocity.z) - from + (Math.atan2(f.velocity.x, -f.velocity.z) < from ? 2 * Math.PI : 0)) / DEG / 2; };
    const [plain, half, full] = [0, .6, 1].map((lift) => rate(lift)); out[airframe] = [plain, half, full].map(r1); expect(half > plain * 1.05 && full > plain * 1.05, shown({ airframe, plain, half, full }));
    const some = [0, .6, 1].map((lift) => rate(lift, .3)); expect(some[1] > some[0] * 1.15 && some[2] > some[0] * 1.15, shown({ airframe, some: some.map(r1) })); out[`${airframe} part`] = some.map(r1); }
  return out;
});

const upright = (f, hand, seconds = 4) => { const from = Math.abs(bankOf(f)); let at = null, height = f.position.y, low = height, widest = 0; fly(f, seconds, hand, (g, t) => { const b = Math.abs(bankOf(g)); low = Math.min(low, g.position.y); widest = Math.max(widest, b); if (b < 15) at = t; return at !== null; }); return { at, lost: height - low, over: from < 178 ? widest - from : 0 }; };
check('upside down, a phone near level brings it upright by itself, by the shorter way', (expect) => {
  let slowest = 0, most = 0;
  for (const airframe of ['typhoon', 'wyvern']) for (const bank of [60, 90, 100, 120, 150, 170, 180, -95, -135, -175]) for (const lift of [-.5, -.25, 0, .25, .5]) {
    const { at, lost, over } = upright(airborne({ airframe, bank }), (f) => phone(f, 0, lift)); expect(at !== null && at < 3 && lost < 200 && over < 5, shown({ airframe, bank, lift, at, lost: Math.round(lost), over: Math.round(over) })); slowest = Math.max(slowest, at); most = Math.max(most, lost);
  }
  // Leaning as well, it goes to the bank that is asked for.
  for (const airframe of ['typhoon', 'wyvern']) for (const bank of [120, 180, -150]) for (const lean of [.5, -.5, 1, -1]) { const f = airborne({ airframe, bank }); fly(f, 3, () => phone(f, lean, 0)); const b = bankOf(f); expect(Math.sign(b) === Math.sign(lean) && Math.abs(b) < 84, shown({ airframe, bank, lean, ends: Math.round(b) })); }
  return { slowest: r1(slowest), mostLost: Math.round(most) };
});
check('upside down, a mouse aim near the horizon ahead does the same', (expect) => {
  let slowest = 0, most = 0;
  for (const airframe of ['typhoon', 'wyvern']) for (const bank of [100, 120, 150, 180, -110, -165]) for (const up of [-34, -20, -5, 5, 20, 34]) {
    const to = V3(0, Math.sin(up * DEG), -Math.cos(up * DEG)), { at, lost, over } = upright(airborne({ airframe, bank }), () => to.clone()); expect(at !== null && at < 3 && lost < 200 && over < 5, shown({ airframe, bank, up, at, lost: Math.round(lost), over: Math.round(over) })); slowest = Math.max(slowest, at); most = Math.max(most, lost);
  }
  return { slowest: r1(slowest), mostLost: Math.round(most) };
});

check('a steady mouse aim within 35 degrees of the horizon, to any side, never leaves it on its back or takes it down', (expect) => {
  let most = 0, longest = 0, flown = 0;
  for (const [airframe, speed] of [['typhoon', 200], ['typhoon', 265], ['wyvern', 140]]) for (const bank of [110, 128, 179, 180, -95, -125, -160]) for (const side of [0, 45, 65, 90, 120]) for (const up of [-5, 5, 20, 35]) {
    const f = airborne({ airframe, speed, bank, height: 1500, power: .9 }), to = V3(Math.sin(side * DEG) * Math.cos(up * DEG), Math.sin(up * DEG), -Math.cos(side * DEG) * Math.cos(up * DEG)); let back = 0, low = 1500;
    fly(f, 14, () => to.clone(), (g) => { if (g.basis().up.y < -.1) back += dt; low = Math.min(low, g.position.y); }); flown++; most = Math.max(most, 1500 - low); longest = Math.max(longest, back);
    expect(!f.crashed && back < 5 && low > 800, shown({ airframe, speed, bank, side, up, upsideDown: r1(back), lost: Math.round(1500 - low), end: f.crashReason }));
  }
  return { flown, mostLost: Math.round(most), longestUpsideDown: r1(longest) };
});

check('a full pull on the phone goes through the vertical and over the top, and round again', (expect) => {
  const out = {};
  for (const [airframe, power] of [['typhoon', .8], ['typhoon', 1.12], ['wyvern', 1]]) {
    const f = airborne({ airframe, power, speed: airframe === 'wyvern' ? 165 : 200 }); let peak = 0, over = false, low = Infinity, wing = 0;
    fly(f, 24, () => phone(f, 0, 1), (g) => { const { up, right } = g.basis(); peak = Math.max(peak, pathOf(g)); if (g.velocity.z > 20 && up.y < -.5) over = true; if (over) low = Math.min(low, g.position.y); if (!over) wing = Math.max(wing, Math.abs(right.y)); });
    expect(!f.crashed && peak > 85 && over && low > 700 && wing < .1, shown({ airframe, power, peak: Math.round(peak), over, low: Math.round(low), wing: r1(wing), end: f.crashReason })); out[`${airframe} ${power}`] = { peak: Math.round(peak), low: Math.round(low) };
  }
  return out;
});
check('the angle of climb becomes the pull with no step, over the range and over the top', (expect) => {
  // Two hands a hundredth of the range apart ask for nearly the same, everywhere on the way round.
  let widest = 0, jump = 0;
  for (const path of [0, 10, 17, 30, 60, 85, 95, 120, 170, 185]) { let before = null; for (let lift = .5; lift <= 1.0001; lift += .01) {
    const f = airborne(); f.attitude.setFromAxisAngle(V3(1, 0, 0), path * DEG); f.velocity.set(0, 0, -180).applyQuaternion(f.attitude); f.alpha = .05; f.ias = 175; f.qbar = 18800; f.load = 1;
    const cmd = new Instructor().update(dt, f, { active: true, direction: phone(f, 0, lift) }, {}); if (before !== null) { const d = Math.abs(cmd.pitch - before); widest = Math.max(widest, d); expect(d < .2, shown({ path, lift: r1(lift * 100), step: d.toFixed(2) })); } before = cmd.pitch; } }
  // Held all the way round, and with the hand moving slowly through the change, the stick never jumps and the wings stay where they were.
  for (const airframe of ['typhoon', 'wyvern']) for (const hand of [() => 1, () => .8, (t) => Math.min(1, .5 + t * .08)]) { const f = airborne({ airframe, power: 1, speed: airframe === 'wyvern' ? 165 : 220 }); let p = null, q = null, peak = 0; fly(f, 20, (g, t) => phone(g, 0, hand(t)), (g, t, cmd) => { peak = Math.max(peak, pathOf(g)); if (p !== null && t > .2) { const d = Math.max(Math.abs(cmd.pitch - p), Math.abs(cmd.roll - q)); jump = Math.max(jump, d); expect(d < .15, shown({ airframe, t: r1(t), path: Math.round(pathOf(g)), jump: d.toFixed(2) })); } p = cmd.pitch; q = cmd.roll; }); expect(peak > 80, shown({ airframe, peak: Math.round(peak) })); }
  // Below the change it is the angle it was.
  for (const lift of [.3, .6]) { const f = airborne({ power: 1 }); fly(f, 8, () => phone(f, 0, lift)); expect(Math.abs(pathOf(f) - lift * 25) < 3, shown({ lift, path: r1(pathOf(f)) })); }
  return { widest: r1(widest * 100) / 100, jump: r1(jump * 100) / 100 };
});
check('easing off a pull leaves it upright: half way up, past the vertical, and over the top', (expect) => {
  const out = {};
  for (const airframe of ['typhoon', 'wyvern']) for (const [name, stop] of [['at 45', (g) => pathOf(g) > 45], ['near the vertical', (g) => pathOf(g) > 80], ['past it', (g) => g.basis().up.y < -.45], ['over the top', (g) => g.basis().up.y < 0 && pathOf(g) < 25 && g.velocity.z > 0]]) {
    const f = airborne({ airframe, power: 1, speed: airframe === 'wyvern' ? 165 : 220 }); fly(f, 25, () => phone(f, 0, 1), (g) => stop(g)); expect(stop(f), shown({ airframe, name, neverCame: true, path: Math.round(pathOf(f)) })); const height = f.position.y, back = f.velocity.z > 0; let at = null, low = height;
    fly(f, 12, () => phone(f, 0, 0), (g, t) => { low = Math.min(low, g.position.y); if (g.basis().up.y > .96 && at === null) at = t; });
    expect(!f.crashed && at !== null && at < (name === 'over the top' ? 3 : 9) && height - low < 200 && f.basis().up.y > .9 && Math.abs(bankOf(f)) < 15 && (name !== 'over the top' || (back && f.velocity.z > 0)), shown({ airframe, name, upright: at && r1(at), lost: Math.round(height - low), ends: Math.round(bankOf(f)), end: f.crashReason })); out[`${airframe} ${name}`] = at && r1(at);
  }
  return out;
});
check('out of speed on the way up it comes down flying', (expect) => {
  let most = 0;
  for (const airframe of ['typhoon', 'wyvern']) for (const speed of [90, 110, 130, 150]) for (const power of [.3, .6, .8]) { const f = airborne({ airframe, speed, power }); let low = 900, wild = 0; fly(f, 45, (g, t) => phone(g, 0, t < 20 ? 1 : 0), (g) => { low = Math.min(low, g.position.y); wild = Math.max(wild, Math.abs(g.omega.z)); }); expect(!f.crashed && low > 300 && Math.abs(bankOf(f)) < 15, shown({ airframe, speed, power, low: Math.round(low), bank: Math.round(bankOf(f)), end: f.crashReason })); most = Math.max(most, 900 - low); }
  return { mostLost: Math.round(most) };
});
check('a full push is a dive and no outside loop, and a full pull from the runway is flown away', (expect) => {
  const f = airborne({ height: 3500 }); let steepest = 0, least = 1; fly(f, 12, () => phone(f, 0, -1), (g) => { steepest = Math.min(steepest, pathOf(g)); least = Math.min(least, g.basis().up.y); }); expect(steepest > -60 && least > 0, shown({ steepest, least }));
  const out = {};
  for (const airframe of ['typhoon', 'wyvern']) for (const lift of [.5, 1]) { const g = new Flight(); g.airframe = airframe; g.reset(); let off = false, top = 0; fly(g, 70, () => phone(g, 0, lift), () => { if (g.airborneTime > 3) { off = true; game.autoGear(g); } top = Math.max(top, g.position.y); }, { throttle: 1 }); expect(off && !g.crashed && top > 300, shown({ airframe, lift, off, top: Math.round(top), end: g.crashReason, t: r1(g.elapsed) })); out[`${airframe} ${lift}`] = Math.round(top); }
  return out;
});

// The mouse as it was: where these ended, and how fast, in the version before the phone's hand had a law of its own. Two metres and two
// metres a second are allowed, as a reversal's last few degrees now end the right way up a moment sooner.
const KEPT = {
  'typhoon loop': [-2932.9, 3797.5, 2745, 33.6, -32.6, 126.2],
  'typhoon reversal': [-2479.2, 3699.8, 2608, 15.3, 21, 134.6],
  'typhoon up': [-3000, 3149.2, 2131.5, 0, 168.7, -24.9],
  'typhoon side': [-1870.3, 2599.7, 2141.3, 206.2, 27.6, -3.9],
  'typhoon pull through': [-2993.1, 1854.1, 2208.7, 14.9, -228.8, -75.4],
  'typhoon dive': [-3000, 2173.3, 1890.4, 0, -121.9, -221.8],
  'wyvern loop': [-2998.2, 3496.4, 2167.6, -0.7, 52, 21.5],
  'wyvern reversal': [-2411.5, 3235.6, 2229.4, 63, 38.9, 41.2],
  'wyvern up': [-3000, 2853.4, 2247, 0, 103.2, -65.6],
  'wyvern side': [-2268.7, 2502.5, 2256.1, 140, 21.1, -0.6],
  'wyvern pull through': [-3000.3, 2082.8, 2366.7, -2.4, -164.6, -58],
  'wyvern dive': [-3000, 2268.1, 2226.5, 0, -86.2, -149.9],
};
check('loops, reversals and long pulls by mouse stay as they were', (expect) => {
  const out = {}, end = (name, f) => { out[name] = [...f.position.toArray(), ...f.velocity.toArray()].map(r1); };
  for (const airframe of ['typhoon', 'wyvern']) {
    const start = (o = {}) => airborne({ airframe, height: 2500, power: 1, speed: airframe === 'wyvern' ? 160 : 220, ...o });
    end(`${airframe} loop`, fly(start(), 14, (g, t) => { const a = Math.min(t * .35, 2 * Math.PI); return V3(0, Math.sin(a), -Math.cos(a)); }));
    end(`${airframe} reversal`, fly(start(), 12, () => V3(.02, .05, 1).normalize())); end(`${airframe} up`, fly(start(), 6, () => V3(0, 1, -.02).normalize()));
    end(`${airframe} side`, fly(start(), 8, () => V3(1, .1, 0).normalize())); end(`${airframe} pull through`, fly(start({ bank: 180 }), 5, () => V3(0, -1, -.3).normalize())); end(`${airframe} dive`, fly(start(), 5, () => V3(0, -.5, -1).normalize()));
  }
  if (process.argv.includes('--keep')) console.log(JSON.stringify(out));
  for (const [name, at] of Object.entries(KEPT)) expect(at.every((v, i) => Math.abs(v - out[name][i]) < 2), shown({ name, was: at, is: out[name] })); return { flown: Object.keys(out).length };
});

check('whoever lost the last landing is told of the wheels and the last kilometre, and whoever landed is not told again', (expect) => {
  if (!game.Touch.prototype.markLanding) { expect(false, 'nothing remembers a lost landing'); return; }
  const kept = {}, saved = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: (k) => kept[k] ?? null, setItem: (k, v) => { kept[k] = String(v); }, removeItem: (k) => { delete kept[k]; } } });
  try {
    const level = { state: { stallGuard: 0 } }, layer = () => Object.assign(Object.create(game.Touch.prototype), { sensors: true, veteran: true, missed: false, landing: false }), said = (t, f) => t.hint(f, { rangeHit: 0 }, false, level).text;
    const homeward = () => { const f = airborne({ height: 300, speed: 120 }); f.position.set(0, 300, 3500); f.velocity.set(0, -4, -120); f.ias = 120; f.airborneTime = 90; return f; };
    const final = (y, gear = true, lever = .5) => { const f = homeward(); f.throttle = lever; f.gear = gear; f.gearPosition = gear ? 1 : 0; f.position.set(11, y, 600); f.velocity.set(0, -5, -82); f.ias = 82; return f; };
    const lost = (t, f, reason) => { t.markLanding(f); f.crashed = true; f.crashReason = reason; f.velocity.set(0, 0, 0); t.markLanding(f); };
    const t = layer(); expect(said(t, homeward()) === '', `flown before, nothing is said on the way in: ${said(t, homeward())}`);
    lost(t, final(40), 'impact'); expect(/^Throttle back and line up with the runway/.test(said(t, homeward())), `after a lost landing: ${said(t, homeward())}`);
    expect(/Throttle back/.test(said(t, final(120))) && /Throttle back/.test(said(t, final(30))) && /Level the phone/.test(said(t, final(120, true, 0))), 'the last kilometre is spoken'); expect(kept['range.missed'] === '1', 'it is remembered');
    const down = final(1.6); down.onGround = down.landed = true; t.markLanding(down); expect(said(t, homeward()) === '' && !kept['range.missed'], 'until one ends well');
    lost(t, homeward(), 'airframe'); expect(said(t, homeward()) === '', 'an aircraft lost elsewhere is no landing'); 
    // The wheels come down by themselves now, and a slide on the belly is a landing: only a lost last leg is remembered.
    const slid = final(1.6, false); slid.onGround = slid.landed = true; t.markLanding(slid); expect(said(t, homeward()) === '', 'one slid in on its belly is a landing');
  } finally { if (saved) Object.defineProperty(globalThis, 'localStorage', saved); else delete globalThis.localStorage; }
});

// Wheels up at first, 300 to 470 km/h, off the line, late and heavy with the hand and the throttle closed when it is remembered.
// By tilt over ninety: thirty at a time land anything from 26 to 30 with nothing changed.
check('a beginner arriving hot is down and stopped nine times in ten, by tilt, drag, mouse and controller', (expect) => {
  const out = {};
  for (const airframe of ['typhoon', 'wyvern']) for (const hand of ['tilt', 'drag', 'mouse', 'stick']) { const { landed, ends } = tally(game, { airframe, beginner: true, mouse: hand === 'mouse', drag: hand === 'drag', stick: hand === 'stick' }, hand === 'tilt' ? 90 : 30); out[`${airframe} ${hand}`] = ends; expect(landed >= .9, shown({ airframe, hand, landed: r1(landed * 100), ends })); }
  return out;
});

const LANDINGS = 60;
check('a person lands it by tilt nine times in ten, and by mouse as well', (expect) => {
  const out = {};
  for (const airframe of ['typhoon', 'wyvern']) for (const mouse of [false, true]) { const { landed, ends } = tally(game, { airframe, mouse }, LANDINGS); out[`${airframe} ${mouse ? 'mouse' : 'tilt'}`] = ends; expect(landed >= .9, shown({ airframe, mouse, landed: r1(landed * 100), ends })); }
  return out;
});
// A bank of forty degrees near the ground and a landing with the wheels up were both lost while any touch but the wheels' ended it. Now the tip
// scrapes and the belly slides, and both are landings; what is still lost is a dive into the runway.
check('flown into the runway nose down it is still lost, banked or with the wheels up it slides, and a go-around wins at once', (expect) => {
  const out = {};
  for (const airframe of ['typhoon', 'wyvern']) for (const mouse of [false, true]) {
    const near = (f) => f.position.y < 40 && f.position.z < -300, tried = (name, spoil) => { const ends = [1, 2, 3, 4, 5].map((seed) => land(game, { airframe, mouse, seed, spoil }).end); out[`${airframe} ${mouse ? 'mouse' : 'tilt'} ${name}`] = ends.join(' '); const landed = ends.filter((e) => e === 'LANDED').length; expect(name === 'nose down' ? !landed && !ends.includes('still flying') : landed >= 4, shown({ airframe, mouse, name, ends })); };
    tried('nose down', (f, d) => (near(f) ? { ...d, pull: -22, climb: -30 } : d)); tried('wheels up', (f, d) => ({ ...d, gear: false })); if (!mouse) tried('banked', (f, d) => (near(f) && f.position.y < 22 ? { ...d, roll: 40 } : d));
  }
  // From the flare, with the help at its fullest: power and a pull. The help is gone within half a second, it never touches, and climbs
  // as soon as the engine is there, which the Wyvern's takes longer over.
  for (const airframe of ['typhoon', 'wyvern']) for (const from of [9, 25]) for (const seed of [1, 2, 3]) {
    let begun = null, climbs = null, given = null, touched = false, low = Infinity, high = 0; const r = land(game, { airframe, seed, spoil: (f, d, t) => { if (begun === null && f.position.y < from) begun = t; return begun !== null ? { ...d, pull: 16, lever: 1 } : d; }, watch: (f, t, ins) => { if (begun === null || t > begun + 15) return; if (given === null && !(ins.approach > .05)) given = t - begun; touched ||= f.onGround; low = Math.min(low, f.position.y); high = Math.max(high, f.position.y); if (climbs === null && f.velocity.y > 1) climbs = t - begun; } });
    expect(given !== null && given < .5 && climbs !== null && climbs < (airframe === 'wyvern' ? 3 : 1.5) && !touched && high > 100, shown({ airframe, from, seed, given, climbs, touched, high: Math.round(high), end: r.end })); out[`${airframe} around from ${from}`] = climbs && r1(climbs);
  }
  return out;
});

// On the way in with the wheels down, `out` metres short of the runway and on the way down to it. `hand` gives the pull in degrees and the
// lever from the flight, the time and the line on the screen; the wheels are left to the game.
function comeIn({ airframe, out, bombs = 0, height = out * .056 + 8, speed = airframe === 'wyvern' ? 75 : 90, lever = .4, seconds = 150 }, hand, watch = () => {}) {
  const f = airborne({ airframe, speed, height, power: lever, bombs }), layer = Object.assign(phoneLayer(game, lever), { veteran: false, missed: true, landing: false }), ins = new Instructor(); f.position.set(20, height, -391 + out); f.velocity.y = -.05 * speed; f.gear = true; f.gearPosition = 1; f.airborneTime = 60; f.ias = speed; f.step(dt, {});
  for (let t = 0; t < seconds && !f.crashed && !(f.landed && f.onGround && f.velocity.length() < 4); t += dt) { const line = layer.hint(f, { rangeHit: 1 }, false, ins).text, [pull, power] = hand(f, t, line); layer.hold(0, pull); layer.throttle = power; layer.steer(dt, f); f.step(dt, ins.update(dt, f, { active: true, direction: layer.input.worldAim }, layer.commands(f))); game.autoGear(f); if (watch(f, t, line, ins)) break; }
  return f;
}
check('doing what the game says on the last leg, and nothing else, lands it', (expect) => {
  const slowest = {};
  for (const airframe of ['typhoon', 'wyvern']) for (const bombs of [null, 0]) for (const out of [2000, 3000, 4000, 5500]) for (const speed of airframe === 'wyvern' ? [66, 78] : [76, 95]) {
    let lever = .5, least = Infinity, stall = false; const f = comeIn({ airframe, out, bombs, speed, lever }, (g, t, line) => { if (/^Throttle/.test(line)) lever = 0; return [0, lever]; }, (g, t, line) => { if (!g.onGround) least = Math.min(least, g.ias / g.stallSpeed); stall ||= /STALL/.test(line); });
    expect(f.landed && !f.crashed && !stall && f.velocity.length() < 4, shown({ airframe, bombs, out, speed, stall, end: f.crashReason || 'landed', short: Math.round(f.position.z + 391) })); slowest[airframe] = Math.min(slowest[airframe] ?? 9, Math.round(least * 100) / 100);
  }
  return { slowestAgainstTheStall: slowest };
});
check('level with power on is level, over the runway with the wheels down too', (expect) => {
  let most = 0;
  for (const airframe of ['typhoon', 'wyvern']) for (const height of [60, 120, 200]) for (const power of [.35, .5, .7]) { let low = height; const f = comeIn({ airframe, out: 3500, height, lever: power, seconds: 45 }, () => [0, power], (g) => { low = Math.min(low, g.position.y); }); most = Math.max(most, height - low); expect(!f.crashed && !f.landed && height - low < 15, shown({ airframe, height, power, low: r1(low), end: f.crashReason })); }
  return { mostLost: r1(most) };
});
// Faster than the wheels are for, level, the lever set once for the speed or moved to keep it. The wheels came down for it, and their drag and
// the help on the way in then took it down or slowed it by a third.
check('a level pass over the runway is left to the player, by every hand', (expect) => {
  const out = {};
  for (const [airframe, cases] of [['typhoon', [[.2, 505], [0, 350], [0, 440]]], ['wyvern', [[.3, 317], [.4, 365], [0, 330]]]]) for (const [lever, kmh] of cases) for (const height of [60, 100]) for (const hand of ['tilt', 'mouse', 'stick']) for (const from of [0, 90]) {
    const V = kmh / 3.6, f = airborne({ airframe, speed: V, height: height + from, power: lever || .2 }), ins = new Instructor(), layer = phoneLayer(game, f.throttle), stick = new game.StickFlight(), aim = { active: true, direction: V3(0, 0, -1) }; f.position.x = 11; f.position.z = 7000; f.airborneTime = 60; f.ias = V;
    let low = Infinity, slow = Infinity, wheels = 0, set = f.throttle;
    for (let t = 0; t < 110 && !f.crashed && f.position.z > -2200; t += dt) {
      // The hand holds a height, and where the lever is not left alone the speed.
      const rate = Math.max(-5, Math.min(5, (height - f.position.y) * .15)), climb = Math.asin(rate / V) / DEG, off = climb - pathOf(f); if (!lever) set = Math.max(.05, Math.min(.6, .18 + (airframe === 'wyvern' ? .12 : 0) + (V - f.ias) * .02));
      f.setThrottle(set); let keys = {}; aim.active = true;
      if (hand === 'tilt') { layer.hold(0, Math.max(-9, Math.min(9, climb * 1.6 + off * 1.5))); layer.throttle = set; layer.steer(dt, f); aim.direction = layer.input.worldAim; keys = layer.commands(f); }
      else if (hand === 'mouse') aim.direction = V3(0, Math.sin(climb * DEG), -Math.cos(climb * DEG));
      else { stick.pitch = Math.abs(off) < .5 ? 0 : Math.max(-.5, Math.min(.5, off / 8)); aim.direction = stick.steer(dt, f, ins.stallLatched); aim.active = !!aim.direction; keys = stick.commands(f); }
      f.step(dt, ins.update(dt, f, aim, keys)); game.autoGear(f); if (f.gear) wheels += dt; if (f.position.z < 3000) { low = Math.min(low, f.position.y); slow = Math.min(slow, f.ias); }
    }
    expect(!f.crashed && low > height - 12 && slow > .85 * V && wheels < 6, shown({ airframe, hand, lever, kmh, height, from, wheels: r1(wheels), low: r1(low), slowest: Math.round(slow * 3.6), end: f.crashReason })); out[`${airframe} ${hand}`] = Math.max(out[`${airframe} ${hand}`] ?? 0, r1(wheels));
  }
  return { mostWheels: out };
});
// A touch counts as a landing at once, after which an aim above the horizon keeps it down. With the power on it means going again.
check('after a touch, full power and a pull take it off again as quickly as on a take-off', (expect) => {
  const out = {}, away = (airframe, hand, landing) => {
    const f = airborne({ airframe, speed: airframe === 'wyvern' ? 62 : 78, power: 0 }), ins = new Instructor(), layer = phoneLayer(game, 0), aim = { active: true, direction: V3(0, 0, -1) }, stand = game.restPose(f.spec).height; let touched = null;
    f.position.set(11, stand + .5, -650); f.velocity.y = -1.5; f.attitude.setFromEuler(new THREE.Euler(.09, 0, 0, 'YXZ')); f.gear = true; f.gearPosition = 1; f.airborneTime = landing ? 60 : 5; f.ias = -f.velocity.z;
    for (let t = 0; t < 40 && !f.crashed; t += dt) {
      const going = touched !== null; let keys = { throttle: going ? 1 : 0 };
      if (hand === 'tilt') { layer.hold(0, going ? 16 : 2); layer.throttle = going ? f.spec.throttleMax : 0; layer.steer(dt, f); aim.direction = layer.input.worldAim; keys = layer.commands(f); } else { const c = (going ? 15 : -1) * DEG; aim.direction = V3(0, Math.sin(c), -Math.cos(c)); }
      f.step(dt, ins.update(dt, f, aim, keys)); game.autoGear(f); if (f.onGround) touched ??= t; if (touched !== null && f.position.y > stand + 5) return t - touched;
    }
    return Infinity;
  };
  for (const airframe of ['typhoon', 'wyvern']) for (const hand of ['tilt', 'mouse']) { const again = away(airframe, hand, true), first = away(airframe, hand, false); expect(again < first + 2, shown({ airframe, hand, again: r1(again), first: r1(first) })); out[`${airframe} ${hand}`] = [r1(again), r1(first)]; }
  return out;
});
check('a gentle go-around wins as well: a small pull with some power on, and the wheels come up', (expect) => {
  let most = 0, wheels = 0;
  for (const airframe of ['typhoon', 'wyvern']) for (const from of [9, 25]) for (const power of [.6, .8, 1]) for (const pull of [5, 8, 12]) {
    let begun = null, start = 0, low = Infinity, climbs = null, up = null, touched = false; const f = comeIn({ airframe, out: 1500, seconds: 90 }, (g, t) => { if (begun === null && g.position.y - 1.9 < from) { begun = t; start = g.position.y; } return begun === null ? [0, .05] : [pull, power]; }, (g, t) => { if (begun === null) return false; low = Math.min(low, g.position.y); touched ||= g.onGround; if (climbs === null && g.velocity.y > .5) climbs = r1(t - begun); if (up === null && !g.gear) up = r1(t - begun); return t > begun + 25; });
    most = Math.max(most, start - low); wheels = Math.max(wheels, up ?? 0); expect(begun !== null && !f.crashed && !touched && start - low < 5 && climbs !== null && climbs < 5 && f.position.y > start + 20, shown({ airframe, from, power, pull, sank: r1(start - low), climbs, touched, after25s: Math.round(f.position.y), end: f.crashReason }));
    if (power >= .8 && pull >= 8) expect(up !== null && up < 20, shown({ airframe, from, power, pull, wheelsUpAt: up }));
  }
  // In the climb a longer pull gives as well, which is too slow for the speed to say that it is going away.
  for (const airframe of ['typhoon', 'wyvern']) for (const pull of [10, 14, 17]) { let up = null; comeIn({ airframe, out: 400, height: 40, seconds: 15 }, () => [pull, 1], (g, t) => { if (!g.gear) up ??= t; }); expect(up !== null && up < 6, shown({ airframe, pull, wheelsUpAt: up })); wheels = Math.max(wheels, up ?? 0); }
  return { mostSunk: r1(most), wheelsUpWithin: r1(wheels) };
});
check('a short climb on the approach leaves the wheels down', (expect) => {
  const out = {};
  for (const airframe of ['typhoon', 'wyvern']) for (const pull of [12, 16]) { let rose = 0, down = true; comeIn({ airframe, out: 3000, lever: .1, seconds: 12 }, (g, t) => [t > 3 && t < 5 ? pull : 0, .1], (g) => { rose = Math.max(rose, g.velocity.y); down &&= g.gear; }); expect(rose > .5 && down, shown({ airframe, pull, rose: r1(rose), down })); out[`${airframe} ${pull}`] = r1(rose); }
  return out;
});

check('the same hand flies the same at 60, 120 and 144 frames, through the layer and the clock', (expect) => {
  const quiet = { update() {}, step() {} }, fly = (hz) => { const f = airborne(), layer = phoneLayer(game, .8), aim = { active: true, direction: V3(0, 0, -1) }, ins = new Instructor(), sim = new Sim(), frames = [];
    for (let i = 0; i < hz * 24; i++) { const t = i / hz; layer.hold(t < 11 ? 0 : t < 16 ? 35 : 0, t < 11 ? 30 : 4); if (i % (hz / 12) === 0) frames.push(f.position.clone()); sim.advance(1 / hz, { flight: f, instructor: ins, engagement: quiet, effects: quiet, aim, steer: (step) => { layer.steer(step, f); aim.direction = layer.input.worldAim; }, commands: () => ({}), firing: () => false }); } return frames; };
  const by = [120, 60, 144].map(fly), gap = (a, b) => Math.max(...a.map((p, i) => p.distanceTo(b[i]))); const out = { 60: gap(by[0], by[1]), 144: gap(by[0], by[2]) }; expect(out[60] < .01 && out[144] < 3, shown(out)); expect(Math.max(...by[0].map((p) => p.y)) > 1500, 'it goes up'); return { 60: out[60], 144: r1(out[144]) };
});

// Ten metres up over the near end, wheels down and the lever closed, the mouse on the horizon: down it comes, and gently. Aimed up, or with power on, it stays up.
check('a mouse left on the horizon over the runway lands, and one that asks to stay up does', (expect) => {
  const { Flight, Instructor, AIRPORT, THREE } = game, out = {};
  for (const airframe of ['typhoon', 'wyvern']) for (const [name, up, lever] of [['horizon', 0, 0], ['up', 7, 0], ['power', 0, .75]]) {
    const f = new Flight(), ins = new Instructor(), aim = { active: true, direction: new THREE.Vector3(0, Math.sin(up * Math.PI / 180), -Math.cos(up * Math.PI / 180)) }; f.airframe = airframe; f.reset(); const V = f.stallSpeed * 1.35;
    f.position.set(AIRPORT.centre[0], 12, -400); f.velocity.set(0, -1, -V); f.attitude.setFromEuler(new THREE.Euler(.1, 0, 0, 'YXZ')); f.gear = true; f.gearPosition = 1; f.onGround = f.grounded = false; f.airborneTime = 60; f.ias = V; f.throttle = f.spool = lever;
    let t = 0; for (; t < 9 && !f.onGround && !f.crashed; t += 1 / 120) f.step(1 / 120, ins.update(1 / 120, f, aim, {})); out[`${airframe} ${name}`] = f.onGround ? `down in ${t.toFixed(1)} s at ${f.impact.toFixed(1)}` : 'up';
    expect(!f.crashed && f.onGround === (name === 'horizon') && (!f.onGround || f.impact < 2.5), shown({ airframe, name, down: f.onGround, t: r1(t), sink: r1(f.impact), y: r1(f.position.y), end: f.crashReason }));
  }
  return out;
});

if (failures.length) { console.error(`${failures.length} failed: ${failures.join('; ')}`); process.exit(1); }
