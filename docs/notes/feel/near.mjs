import path from 'node:path';
import { pathToFileURL } from 'node:url';
const S = path.resolve(process.argv[2]), tool = await import(pathToFileURL(path.resolve('tools/landing_pilot.mjs')).href), DEG = Math.PI/180, dt = 1/120;
const names = ['before','live','held'], games = {}; for (const n of names) games[n] = await tool.load(path.join(S, n));
function run(game, hand, input, { speed = 200, secs = 4, bank = 0, power = .8, height = 1500, x = -3000, z = 3000, gear = false } = {}) {
  const { Flight, Instructor, THREE } = game, f = new Flight(); f.airframe = 'typhoon'; f.reset();
  f.position.set(x === 'line' ? game.AIRPORT.spawn[0] : x, height, z); f.velocity.set(0,0,-speed); f.gear = gear; f.gearPosition = gear ? 1 : 0; f.onGround = f.grounded = false; f.airborneTime = 60; f.throttle = f.spool = power; f.ias = speed*.93;
  f.attitude.setFromAxisAngle(new THREE.Vector3(0,0,-1), bank*DEG);
  const ins = new Instructor(), layer = hand === 'tilt' ? tool.phoneLayer(game, power) : null, pad = hand === 'pad' ? new game.StickFlight() : null, aim = { active: true, direction: null }, out = [];
  if (layer) layer.throttle = power;
  let last = new THREE.Vector3(0,0,-1), g = 0, pr = 0, qr = 0, pushed = 0;
  for (let i = 0; i < secs*120 + 120 && !f.crashed; i++) {
    const t = i*dt - 1, on = t >= 0 ? input(t) : { roll: 0, pull: 0 }; let keys = {};
    if (layer) { layer.hold(on.roll, on.pull); layer.steer(dt, f); aim.direction = layer.input.worldAim; keys = layer.commands(f); }
    else if (pad) { pad.roll = game.curve(on.roll); pad.pitch = game.curve(on.pull); const w = pad.steer(dt, f, ins.stallLatched); aim.active = !!w; if (w) aim.direction = w; keys = pad.commands(f); }
    else { const a = on.roll*DEG, e = on.pull*DEG; aim.direction = new THREE.Vector3(Math.sin(a)*Math.cos(e), Math.sin(e), -Math.cos(a)*Math.cos(e)); }
    f.step(dt, ins.update(dt, f, aim, keys)); if (hand==='tilt' && game.autoGear) game.autoGear(f); else if (hand !== 'tilt' && game.pressGear) game.autoGear(f);
    const { up, right } = f.basis(), v = f.velocity, h = Math.atan2(v.x, -v.z)/DEG;
    if (t >= 0) { const w = f.omega ?? f.angularVelocity; g = Math.max(g, f.load); if (w) { pr = Math.max(pr, Math.abs(w.z)/DEG); qr = Math.max(qr, Math.abs(w.x)/DEG); }
      out.push({ t, bank: Math.atan2(-right.y, up.y)/DEG, path: Math.asin(v.y/v.length())/DEG, h, load: f.load, y: f.position.y, v: v.length(), gear: f.gear }); }
  }
  const at = (t) => out[Math.min(out.length-1, Math.round(t*120))];
  return { at, g, pr, qr, out };
}
const p = (x, w = 6) => (Number.isFinite(x) ? x.toFixed(0) : '-').padStart(w);
const table = (title, hand, cases, cols) => { console.log(`\n## ${title}`); for (const [label, input, opt] of cases) for (const n of names) { if (hand === 'pad' && !games[n].StickFlight) continue; const r = run(games[n], hand, input, opt); console.log(label.padEnd(22), n.padEnd(7), cols(r)); } };
const rollCols = (r) => `bank@.5${p(r.at(.5).bank)} @1${p(r.at(1).bank)} @2${p(r.at(2).bank)} @4${p(r.at(3.9).bank)} | turned@2${p(r.at(2).h)} @4${p(r.at(3.9).h)} | maxroll/s${p(r.pr)} g${r.g.toFixed(1).padStart(5)}`;
const pitchCols = (r) => `climb@.5${p(r.at(.5).path)} @1${p(r.at(1).path)} @2${p(r.at(2).path)} @4${p(r.at(3.9).path)} | maxpitch/s${p(r.qr)} g${r.g.toFixed(1).padStart(5)}`;
const k = (roll, pull) => () => ({ roll, pull });
const c = (r) => `bank@1${p(r.at(1).bank)} @3${p(r.at(3).bank)} | climb@.5${p(r.at(.5).path)} @1${p(r.at(1).path)} @2${p(r.at(2).path)} @3${p(r.at(3).path)} | height@3${p(r.at(3).y)} | wheels ${r.at(3).gear?'down':'up'} | speed@3${p(r.at(3).v)} g${r.g.toFixed(1).padStart(5)} ${r.out.length<300?'LOST':''}`;
const spots = { 'final 1.5 km out, 150 m up, 95 m/s, wheels down, half power': { x:'line', z:1100, height:150, speed:95, power:.5, gear:true, secs:3 },
 'over the runway 60 m up, 110 m/s, wheels up, power on': { x:'line', z:-600, height:60, speed:110, power:.8, secs:3 },
 'fast pass over the runway 60 m, 200 m/s, power on': { x:'line', z:200, height:60, speed:200, power:.9, secs:3 },
 '2 km out 250 m up, 150 m/s, wheels up': { x:'line', z:1700, height:250, speed:150, power:.7, secs:3 },
 'just after take-off, 40 m, 90 m/s, full power': { x:'line', z:-1500, height:80, speed:95, power:1.1, secs:3 } };
for (const [name, o] of Object.entries(spots)) {
  table(`TILT ${name}`, 'tilt', [[0,-5],[0,-10],[0,-20],[0,10],[0,25],[20,0],[40,10]].map(([a,b]) => [`lean ${a} pull ${b}`, k(a,b), o]), c);
  table(`MOUSE ${name}`, 'mouse', [[0,-5],[0,-10],[0,-15],[0,15],[30,5]].map(([a,b]) => [`side ${a} up ${b}`, k(a,b), o]), c);
  table(`PAD ${name}`, 'pad', [[0,-.5],[0,-1],[0,.5],[0,1],[1,0]].map(([a,b]) => [`roll ${a} pull ${b}`, k(a,b), o]), c);
}
