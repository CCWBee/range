import path from 'node:path';
import { pathToFileURL } from 'node:url';
const S = path.resolve(process.argv[2]), tool = await import(pathToFileURL(path.resolve('tools/landing_pilot.mjs')).href), DEG = Math.PI/180, dt = 1/120;
const names = ['before','live','held'], games = {}; for (const n of names) games[n] = await tool.load(path.join(S, n));
function run(game, hand, input, { speed = 200, secs = 4, bank = 0, power = .8, height = 1500 } = {}) {
  const { Flight, Instructor, THREE } = game, f = new Flight(); f.airframe = 'typhoon'; f.reset();
  f.position.set(-3000, height, 3000); f.velocity.set(0,0,-speed); f.gear = false; f.gearPosition = 0; f.onGround = f.grounded = false; f.airborneTime = 60; f.throttle = f.spool = power; f.ias = speed*.93;
  f.attitude.setFromAxisAngle(new THREE.Vector3(0,0,-1), bank*DEG);
  const ins = new Instructor(), layer = hand === 'tilt' ? tool.phoneLayer(game, power) : null, pad = hand === 'pad' ? new game.StickFlight() : null, aim = { active: true, direction: null }, out = [];
  if (layer) layer.throttle = power;
  let last = new THREE.Vector3(0,0,-1), g = 0, pr = 0, qr = 0, pushed = 0;
  for (let i = 0; i < secs*120 + 120 && !f.crashed; i++) {
    const t = i*dt - 1, on = t >= 0 ? input(t) : { roll: 0, pull: 0 }; let keys = {};
    if (layer) { layer.hold(on.roll, on.pull); layer.steer(dt, f); aim.direction = layer.input.worldAim; keys = layer.commands(f); }
    else if (pad) { pad.roll = game.curve(on.roll); pad.pitch = game.curve(on.pull); const w = pad.steer(dt, f, ins.stallLatched); aim.active = !!w; if (w) aim.direction = w; keys = pad.commands(f); }
    else { const a = on.roll*DEG, e = on.pull*DEG; aim.direction = new THREE.Vector3(Math.sin(a)*Math.cos(e), Math.sin(e), -Math.cos(a)*Math.cos(e)); }
    f.step(dt, ins.update(dt, f, aim, keys));
    const { up, right } = f.basis(), v = f.velocity, h = Math.atan2(v.x, -v.z)/DEG;
    if (t >= 0) { const w = f.omega ?? f.angularVelocity; g = Math.max(g, f.load); if (w) { pr = Math.max(pr, Math.abs(w.z)/DEG); qr = Math.max(qr, Math.abs(w.x)/DEG); }
      out.push({ t, bank: Math.atan2(-right.y, up.y)/DEG, path: Math.asin(v.y/v.length())/DEG, h, load: f.load }); }
  }
  const at = (t) => out[Math.min(out.length-1, Math.round(t*120))];
  return { at, g, pr, qr, out };
}
const p = (x, w = 6) => (Number.isFinite(x) ? x.toFixed(0) : '-').padStart(w);
const table = (title, hand, cases, cols) => { console.log(`\n## ${title}`); for (const [label, input, opt] of cases) for (const n of names) { if (hand === 'pad' && !games[n].StickFlight) continue; const r = run(games[n], hand, input, opt); console.log(label.padEnd(22), n.padEnd(7), cols(r)); } };
const rollCols = (r) => `bank@.5${p(r.at(.5).bank)} @1${p(r.at(1).bank)} @2${p(r.at(2).bank)} @4${p(r.at(3.9).bank)} | turned@2${p(r.at(2).h)} @4${p(r.at(3.9).h)} | maxroll/s${p(r.pr)} g${r.g.toFixed(1).padStart(5)}`;
const pitchCols = (r) => `climb@.5${p(r.at(.5).path)} @1${p(r.at(1).path)} @2${p(r.at(2).path)} @4${p(r.at(3.9).path)} | maxpitch/s${p(r.qr)} g${r.g.toFixed(1).padStart(5)}`;
const k = (roll, pull) => () => ({ roll, pull });
table('TILT lean, degrees of phone', 'tilt', [5,10,15,20,30,40].map((d) => [`lean ${d}`, k(d,0)]), rollCols);
table('TILT pull', 'tilt', [5,10,15,20,25].map((d) => [`pull ${d}`, k(0,d)]), pitchCols);
table('TILT push', 'tilt', [5,10,20].map((d) => [`push ${d}`, k(0,-d)]), pitchCols);
table('TILT lean and pull together (a turn)', 'tilt', [[20,10],[20,20],[40,15],[40,25]].map(([a,b]) => [`lean ${a} pull ${b}`, k(a,b)]), rollCols);
table('TILT slow 130 m/s', 'tilt', [['lean 20', k(20,0), {speed:130}], ['lean 40 pull 25', k(40,25), {speed:130}]], rollCols);
table('TILT let go from a 40 lean after 2 s', 'tilt', [['40 then level', (t) => ({ roll: t < 2 ? 40 : 0, pull: 0 }), {secs:5}]], (r) => `bank@2${p(r.at(2).bank)} @2.5${p(r.at(2.5).bank)} @3${p(r.at(3).bank)} @4${p(r.at(4).bank)}`);
table('TILT reversal 30 to -30', 'tilt', [['at 2 s', (t) => ({ roll: t < 2 ? 30 : -30, pull: 0 }), {secs:5}]], (r) => `bank@2${p(r.at(2).bank)} @2.5${p(r.at(2.5).bank)} @3${p(r.at(3).bank)} @4${p(r.at(4).bank)}`);
table('MOUSE aim off to the side', 'mouse', [5,15,30,60].map((d) => [`side ${d}`, k(d,0)]), rollCols);
table('MOUSE aim up', 'mouse', [5,15,30,60].map((d) => [`up ${d}`, k(0,d)]), pitchCols);
table('MOUSE aim diagonal', 'mouse', [['30 side 30 up', k(30,30)]], rollCols);
table('PAD roll', 'pad', [.3,.5,.75,1].map((d) => [`stick ${d}`, k(d,0)]), rollCols);
table('PAD pull', 'pad', [.3,.5,.75,1].map((d) => [`stick ${d}`, k(0,d)]), pitchCols);
