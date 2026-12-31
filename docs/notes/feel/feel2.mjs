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
      out.push({ t, bank: Math.atan2(-right.y, up.y)/DEG, path: Math.asin(v.y/v.length())/DEG, h, load: f.load, y: f.position.y, v: v.length() }); }
  }
  const at = (t) => out[Math.min(out.length-1, Math.round(t*120))];
  return { at, g, pr, qr, out };
}
const p = (x, w = 6) => (Number.isFinite(x) ? x.toFixed(0) : '-').padStart(w);
const table = (title, hand, cases, cols) => { console.log(`\n## ${title}`); for (const [label, input, opt] of cases) for (const n of names) { if (hand === 'pad' && !games[n].StickFlight) continue; const r = run(games[n], hand, input, opt); console.log(label.padEnd(22), n.padEnd(7), cols(r)); } };
const rollCols = (r) => `bank@.5${p(r.at(.5).bank)} @1${p(r.at(1).bank)} @2${p(r.at(2).bank)} @4${p(r.at(3.9).bank)} | turned@2${p(r.at(2).h)} @4${p(r.at(3.9).h)} | maxroll/s${p(r.pr)} g${r.g.toFixed(1).padStart(5)}`;
const pitchCols = (r) => `climb@.5${p(r.at(.5).path)} @1${p(r.at(1).path)} @2${p(r.at(2).path)} @4${p(r.at(3.9).path)} | maxpitch/s${p(r.qr)} g${r.g.toFixed(1).padStart(5)}`;
const k = (roll, pull) => () => ({ roll, pull });
const deep = (r) => `turned@4${p(r.at(3.9).h)} @10${p(r.at(9.9).h)} | bank@4${p(r.at(3.9).bank)} | climb@4${p(r.at(3.9).path)} @10${p(r.at(9.9).path)} | height@4${p(r.at(3.9).y-1500)} @10${p(r.at(9.9).y-1500)} | speed@10${p(r.at(9.9).v)} g${r.g.toFixed(1).padStart(5)}`;
for (const speed of [140,200,265]) table(`TILT held lean at ${speed} m/s: turn and height`, 'tilt', [[15,0],[25,0],[40,0],[40,10],[40,20],[-40,-5]].map(([a,b]) => [`lean ${a} pull ${b}`, k(a,b), {speed, secs:10, power: 1}]), deep);
for (const speed of [200]) table(`TILT quick weave, 1 s each way`, 'tilt', [15,30].map((d) => [`weave ${d}`, (t) => ({roll: Math.floor(t)%2 ? -d : d, pull: 0}), {speed, secs:6}]), (r) => { const b=r.out.map((o)=>o.bank); return `widest bank${p(Math.max(...b))}${p(Math.min(...b))}`; });
table('TILT pull then let go at 2 s', 'tilt', [10,25].map((d) => [`pull ${d}`, (t) => ({roll:0,pull:t<2?d:0}), {secs:6}]), (r)=>`climb@2${p(r.at(2).path)} @3${p(r.at(3).path)} @4${p(r.at(4).path)} @6${p(r.at(5.9).path)}`);
table('TILT lean then pull while leaned', 'tilt', [[20,25],[30,25]].map(([a,b]) => [`${a} then +${b}`, (t) => ({roll:a,pull:t<2?0:b}), {secs:6}]), (r)=>`turned@2${p(r.at(2).h)} @4${p(r.at(4).h)} @6${p(r.at(5.9).h)} climb@4${p(r.at(4).path)} g${r.g.toFixed(1)}`);
