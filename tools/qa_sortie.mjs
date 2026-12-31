// A whole sortie of the rebuilt game played from end to end on the running page: ENTER, take-off, every weapon on every kind of target it can
// reach, the weapon view held and let go, a miss, a target hurt and then finished, a crash, FLY AGAIN, pause and RESUME, a lost graphics
// context and a landing. Keys, mouse, touches and tilt go in through the browser; the page is only ever read. The pilot is tools/sortie_pilot.mjs.
//   node tools/qa_sortie.mjs --out DIR [--tier desktop|phone] [--angle d3d11|swiftshader] [--parts vehicle,ship,...]
//   node tools/qa_sortie.mjs --dry [--tier phone]          the same sortie on the bare simulation, in seconds and with no page
//   node tools/qa_sortie.mjs --out DIR --break gun         the page is sent a game whose gun (missile, bomb, view, picture) does nothing, or whose shaders are left to the flight (warm): it must fail
//   node tools/qa_sortie.mjs --out DIR --site dist/site    the built release, as a server would give it, in place of the tree
//   node tools/qa_sortie.mjs --out DIR --address URL       a server on this machine that has it; with --witness what the page did is written down apart, in witness.json (tools/qa_playtest.mjs)
// Browser job; fails on a weapon that does not leave, is not drawn or does no harm, a view that is not held for four seconds, a
// screen or button that does not answer, a console error or a missing file. Writes a picture of each step, and report.json.
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { Pilot } from './sortie_pilot.mjs';

const args = process.argv.slice(2), arg = (n, d = null) => { const i = args.indexOf(n); return i < 0 ? d : args[i + 1]; }, has = (n) => args.includes(n), sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const phone = arg('--tier') === 'phone', dry = has('--dry'), broken = arg('--break'), only = arg('--parts')?.split(','), out = path.resolve(arg('--out', 'out/sortie')); if (!dry) mkdirSync(out, { recursive: true });

// Read off the running game, in the page or out of it. Nothing here changes anything.
function snapshot(r) {
  const f = r.flight, E = r.engagement, e = r.effects, w = e.lastMunition, F = r.view?.fight, a = (v) => [v.x, v.y, v.z], air = E.airTargets.length; let drawn = null;
  if (F?.game) {
    let rounds = 0; if (F.glints) { const { tint, tail } = F.glints.at; for (let i = 0; i < F.glints.geometry.instanceCount; i++) if (tint.array[i * 4] > 2.5 && Math.hypot(tail.array[i * 4], tail.array[i * 4 + 1], tail.array[i * 4 + 2]) > 5) rounds++; }
    drawn = { rounds, bombs: F.bodies?.bombs.filter((o) => o.visible).length || 0, missiles: F.bodies?.missiles.filter((o) => o.visible).length || 0, smoke: F.smoke?.geometry.instanceCount || 0, flames: F.flames?.geometry.instanceCount || 0, enemies: Object.values(F.enemies || {}).filter((o) => o.root.visible).length };
  }
  return {
    p: a(f.position), v: a(f.velocity), nose: a(f.basis().forward), ias: f.ias, throttle: f.throttle, ground: f.onGround, landed: f.landed, crashed: f.crashed, reason: f.crashReason, gear: f.gear, gearAt: f.gearPosition,
    rounds: f.rounds, bombs: f.bombs, missiles: E.remaining, next: E.next?.name, seeker: { on: E.seeker.enabled, locked: E.seeker.locked, target: E.seeker.target?.name || '' }, notice: E.noticeTime > 0 ? E.notice : '', time: E.elapsed,
    paused: !!r.paused, following: !!r.followingMunition, weapon: w ? { age: w.age, gone: !!w.expired, ...(w.strike ? { struck: w.strike.target?.name ?? null, destroyed: !!w.strike.target?.destroyed } : {}) } : null,
    targets: [...E.airTargets, ...e.targets].map((t, id) => ({ id, name: t.name, air: id < air, ship: !!t.ship, p: a(t.position), v: t.velocity ? a(t.velocity) : [0, 0, 0], hp: t.hp, max: t.maxHp, destroyed: t.destroyed })), drawn,
  };
}

const report = { tier: phone ? 'phone' : 'desktop', broken, checks: [], pictures: [], stages: {} }; let failed = 0;
const save = () => { if (!dry) writeFileSync(path.join(out, 'report.json'), JSON.stringify(report, null, 1)); };
// With --trace: what the pilot reads, every five seconds of the game, with how far off each aircraft is and how near the nose.
function traced(cockpit) {
  const look = cockpit.look; let said = -5;
  cockpit.look = async () => {
    const s = await look(); if (s.time - said < 5) return s; said = s.time;
    const air = s.targets.filter((t) => t.air).map((t) => { const d = t.p.map((v, i) => v - s.p[i]), far = Math.hypot(...d), on = d.reduce((a, v, i) => a + v * s.nose[i], 0) / far; return `${t.name.split(' ').pop()} ${Math.round(far)}m ${Math.round(Math.acos(Math.min(1, on)) * 180 / Math.PI)}deg`; });
    console.log('  at', s.time.toFixed(0), 'p', s.p.map(Math.round).join(), 'm/s', Math.round(Math.hypot(...s.v)), 'lever', s.throttle.toFixed(2), air.join(', '), 'seeker', s.seeker.on ? (s.seeker.locked ? 'locked ' : 'on ') + s.seeker.target : 'off', 'missiles', s.missiles);
    return s;
  };
}
const check = (name, ok, data) => { report.checks.push({ name, ok: !!ok, data }); if (!ok) failed++; console.log(ok ? 'PASS' : 'FAIL', name, data === undefined ? '' : JSON.stringify(data).slice(0, 420)); save(); };

// What each part of the sortie is, in the order it is flown. A pause and the screens are the page's alone.
async function play(cockpit, page = null) {
  const pilot = new Pilot(cockpit, { check, phone }), part = async (name, go) => {
    if (only && !only.includes(name) && !['take-off', ...(only.includes('landing') ? ['crash', 'again'] : [])].includes(name)) return; await page?.stage(name);
    try { await go(); } catch (error) { check(name, false, String(error.message || error)); await cockpit.picture(`failed-${name}`); if ((await pilot.look()).crashed) throw new Error('lost before its time'); }
  };
  await part('take-off', () => pilot.takeOff());
  await part('vehicle', () => pilot.bomb('vehicle', { picture: 'brimstone-vehicle' }));
  await part('strafe-ship', () => pilot.gun('ship'));
  await part('strafe-vehicle', () => pilot.gun('vehicle'));
  await part('strafe-hind', () => pilot.gun('HIND'));
  await part('ship', () => pilot.bomb('ship', { keep: 1.2, picture: 'brimstone-ship' }));
  await part('miss', () => pilot.miss());
  await part('mig', () => pilot.missile('MIG', { picture: 'missile-mig' }));
  await part('hurt-bear', () => pilot.missile('BEAR', { kills: false, picture: 'missile-bear-hurt' }));
  await part('bear', () => pilot.missile('BEAR', { picture: 'missile-bear' }));
  await part('hind', () => pilot.missile('HIND', { picture: 'missile-hind' }));
  await part('crash', async () => { await pilot.crash(); await page?.lost(); });
  await part('again', async () => { if (page) await page.again(); else cockpit.again(); await pilot.takeOff(); });
  if (page) { await part('pause', () => page.pause(pilot)); await part('context', () => page.context(pilot)); }
  await part('landing', async () => { await pilot.land(); await page?.landed(); });
}

if (dry) {
  const { dryCockpit } = await import('./sortie_dry.mjs'); await play(await dryCockpit(snapshot, { phone, trace: has('--trace'), wait: Number(arg('--wait', 0)) }));
} else {
  const { openGame } = await import('./game_page.mjs'), { pageCockpit } = await import('./sortie_page.mjs');
  // A game that is broken on its way to the page. Each must change the line it names, or the proof would prove nothing.
  const BREAKS = { gun: ['src/effects.js', '  fireGun(flight) {', '  fireGun(flight) { return false;'], bomb: ['src/effects.js', '  dropBomb(flight, aircraft) {', '  dropBomb(flight, aircraft) { return false;'], missile: ['src/engagement.js', '  launch(flight){', '  launch(flight){ return false;'],
    blunt: ['src/damage.js', 'round: { damage: 1,', 'round: { damage: 0,'], view: ['src/camera.js', '    if (!held || !weapon) {', '    if (true) {'], warm: ['rebuild/game/view.js', 'await this.picture.rehearse(', 'await (async () => 0)('] };
  const cut = broken && broken !== 'picture' ? BREAKS[broken] : null; if (broken && broken !== 'picture' && !cut) throw new Error(`no such break: ${broken}`); let changed = false;
  const g = await openGame({ phone, angle: arg('--angle', 'd3d11'), live: true, over: arg('--over'), site: arg('--site'), address: arg('--address'), query: `${arg('--site') || arg('--address') ? `&tier=${report.tier}&touch=${phone ? 1 : 0}` : ''}${broken === 'picture' ? '&fight=off' : ''}`, rewrite: cut ? (file, text) => { if (file !== cut[0]) return text; if (!text.includes(cut[1])) throw new Error(`${file} has no line to break`); changed = true; return text.replace(cut[1], cut[2]); } : null });
  report.gpu = g.gpu; console.log(g.gpu); if (has('--witness')) await (await import('./playtest_witness.mjs')).watch(g); if (cut && !changed) throw new Error('nothing was broken');
  try { const { cockpit, page } = await pageCockpit(g, { snapshot, phone, out, check, report }); if (has('--trace')) traced(cockpit); await play(cockpit, page);await page.stage(null); } catch (error) { check('the sortie', false, String(error.stack || error)); const { data } = await g.send('Page.captureScreenshot', { format: 'jpeg', quality: 85 }); writeFileSync(path.join(out, 'failed.jpg'), Buffer.from(data, 'base64')); }
  const errors = [...new Set(g.logs.filter((l) => /^(error|assert)/.test(l)))].concat(g.missing); check('no console error and no missing file', !errors.length, errors.slice(0, 6)); if (has('--witness')) writeFileSync(path.join(out, 'witness.json'), JSON.stringify(await (await import('./playtest_witness.mjs')).leave(g))); await g.close();
}
console.log(failed ? `FAIL the played sortie, ${failed} of ${report.checks.length} checks` : `PASS the played sortie, ${report.checks.length} checks`, report.tier); process.exit(failed ? 1 : 0);
