// How each way of steering comes back from upside down, on the code in the folder given.
const root = 'file:///' + process.argv[2].replace(/\\/g, '/');
const { Flight } = await import(root + '/physics.js');
const { Instructor } = await import(root + '/control.js');
const { aimFromTilt } = await import(root + '/src/touch.js');
const THREE = await import(root + '/vendor/three.module.js');
const V3 = (x, y, z) => new THREE.Vector3(x, y, z), DEG = Math.PI / 180, dt = 1 / 120;
const bankOf = (f) => { const { up, right } = f.basis(); return Math.atan2(-right.y, up.y) / DEG; };
function fly({ bank, height = 900, speed = 200, tilt, mouse, keys = () => ({}), seconds = 20 }) {
  const f = new Flight(), i = new Instructor();
  f.position.set(-3000, height, 3000); f.velocity.set(0, 0, -speed); f.gear = false; f.gearPosition = 0; f.onGround = false; f.grounded = false; f.airborneTime = 20; f.throttle = .8;
  f.attitude.setFromAxisAngle(V3(0, 0, -1), bank * DEG);
  let level = null, low = height, held = 0, peak = -90;
  for (let t = 0; t < seconds; t += dt) {
    const aim = tilt ? { direction: aimFromTilt(f, tilt(t)[0] * DEG, tilt(t)[1] * DEG), active: true } : mouse ? { direction: mouse.clone().normalize(), active: true } : { direction: null, active: false };
    f.step(dt, i.update(dt, f, aim, keys(t)));
    low = Math.min(low, f.position.y); peak = Math.max(peak, Math.asin(f.velocity.y / Math.max(1, f.velocity.length())) / DEG);
    held = Math.abs(bankOf(f)) < 15 ? held + dt : 0; if (level === null && held > .5) level = +(t - .5).toFixed(1);
    if (f.crashed) return { crashed: f.crashReason, at: +t.toFixed(1), bank: Math.round(bankOf(f)), peak: Math.round(peak) };
  }
  return { level, lost: Math.round(height - low), bank: Math.round(bankOf(f)), peak: Math.round(peak) };
}
for (const bank of [60, 90, 120, 150, 180]) {
  console.log(bank, 'tilt neutral', fly({ bank, tilt: () => [0, 0] }), '| tilt pull', fly({ bank, tilt: () => [0, 25] }), '| tilt away', fly({ bank, tilt: () => [-50, 0] }));
  console.log(bank, 'hands off', fly({ bank }), '| mouse ahead', fly({ bank, mouse: V3(0, 0, -1) }), '| mouse 20 up', fly({ bank, mouse: V3(0, Math.tan(20 * DEG), -1) }), '| mouse 20 down', fly({ bank, mouse: V3(0, -Math.tan(20 * DEG), -1) }));
}
console.log('full pull on the phone', fly({ bank: 0, tilt: () => [0, 25] }), 'mouse straight up', fly({ bank: 0, mouse: V3(0, 1, -.02) }), 'key pull', fly({ bank: 0, keys: () => ({ pitch: 1 }) }));
