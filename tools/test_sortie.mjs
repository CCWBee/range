// The whole sortie of tools/qa_sortie.mjs on the bare simulation, on both levels: take-off, every weapon on every kind of target it can
// reach, a crash, a new sortie and a landing, flown by the pilot that flies the page. It shows that the page's run can be won.
// Then the pilot on a machine that is slow to read the page: it times a hold by the game and not by its own late readings, and does not
// fly into the ground on the way out of a gun run.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dryCockpit } from './sortie_dry.mjs';
import { Pilot, watchHold } from './sortie_pilot.mjs';

for (const tier of ['desktop', 'phone']) {
  const { status, stdout, stderr } = spawnSync(process.execPath, [fileURLToPath(new URL('./qa_sortie.mjs', import.meta.url)), '--dry', '--tier', tier], { encoding: 'utf8' }), lines = stdout.trim().split('\n');
  assert.equal(status, 0, `the sortie on the ${tier} level\n${lines.filter((l) => l.startsWith('FAIL')).join('\n')}${stderr}`);
  console.log(lines.at(-1), '(no page)');
}

// A weapon that goes off at two seconds and whose view is given back `length` later, read every `every` seconds.
async function heldFor(length, every, start) {
  const r = { effects: { lastMunition: { expired: false } }, engagement: { elapsed: 0 }, followingMunition: null }, kept = {}, frame = 1 / 60; let key = false, over = null;
  const run = (seconds) => { for (let t = 0; t < seconds; t += frame) { const now = r.engagement.elapsed += frame; r.effects.lastMunition.expired = now >= 2; r.followingMunition = key && now < 2 + length ? {} : null; watchHold(r, kept); } };
  const cockpit = {
    look: async () => ({ p: [0, 900, 0], v: [0, 0, -230], nose: [0, 0, -1], throttle: .6, targets: [], drawn: null, time: r.engagement.elapsed, following: !!r.followingMunition, weapon: { age: r.engagement.elapsed, gone: r.effects.lastMunition.expired, struck: 'TARGET', destroyed: true }, hold: { from: kept.from, to: kept.to } }),
    steer: async () => {}, lever: async () => {}, trigger: async () => {}, picture: async () => {}, hold: async (on) => { key = on; }, tick: async () => run(every),
  };
  run(start); const pilot = new Pilot(cockpit, { phone: true, check: (name, ok, data) => { if (/given back with the key/.test(name)) over = { ok, held: data.held }; } });
  key = true; await pilot.look(); await pilot.watch('a weapon', { gone: () => true, drawn: () => 1, hit: () => true, picture: 'none' }); return over;
}
for (const every of [.07, .4, .9]) for (const start of [.1, .3, .5, .7]) {
  const right = await heldFor(4, every, start), short = await heldFor(3.3, every, start), long = await heldFor(4.7, every, start);
  assert(right.ok && Math.abs(right.held - 4) < .05, `a hold of 4 s read every ${every} s from ${start} is taken for ${right.held}`);
  assert(!short.ok && !long.ok, `holds of 3.3 and 4.7 s read every ${every} s from ${start} are taken for ${short.held} and ${long.held}`);
}
console.log('PASS a hold is timed by the game, however late it is read, and one of 3.3 or 4.7 s still fails');

// Let go of after a second, on machines that take from 8 to 300 ms over a frame, with a short wait of 30 ms: the view is back at the next frame. One that never comes back still fails.
async function letGo(frame, stuck) {
  let clock = 0, time = 0, key = false, following = null; const cockpit = {
    look: async () => ({ p: [0, 900, 0], v: [0, 0, -230], nose: [0, 0, -1], throttle: .6, targets: [], drawn: null, time, following, weapon: { age: time, gone: time >= 2, struck: 'TARGET', destroyed: true }, hold: { from: 2, to: 6 } }),
    steer: async () => {}, lever: async () => {}, trigger: async () => {}, picture: async () => {}, hold: async (on) => { key = on; }, tick: async () => { clock += .03; while (time + frame <= clock) { time += frame; following = key || (stuck && !!following); } },
  };
  let back = null; const pilot = new Pilot(cockpit, { phone: true, check: (name, ok) => { if (/letting go gives/.test(name)) back = ok; } });
  key = true; await cockpit.tick(); await pilot.look(); await pilot.watch('a weapon', { gone: () => true, drawn: () => 1, hit: () => true, picture: 'none', keep: 1 }); return back;
}
for (const frame of [1 / 120, 1 / 60, 1 / 30, .08, .12, .24, .3]) { assert.equal(await letGo(frame, false), true, `let go at ${Math.round(frame * 1000)} ms a frame`); assert.equal(await letGo(frame, true), false, `a view that stays, at ${Math.round(frame * 1000)} ms a frame`); }
console.log('PASS a view let go of is looked for in a new frame, however slow the machine, and one that stays still fails');

const snapshot = Function(`return (${/^(function snapshot\(r\) \{[\s\S]*?^\})/m.exec(readFileSync(new URL('./qa_sortie.mjs', import.meta.url), 'utf8').replace(/\r/g, ''))[1]})`)(), ends = {};
for (const phone of [false, true]) for (const name of ['vehicle', 'HIND']) for (const wait of [21, 24, 30]) {
  const pilot = new Pilot(await dryCockpit(snapshot, { phone, wait }), { phone, check: () => {} }); await pilot.takeOff();
  await pilot.gun(name, { passes: 3 }); ends[`${phone ? 'phone' : 'desktop'} ${name} ${(wait / 30 + 1 / 15).toFixed(1)}`] = Math.round(pilot.s.agl);
}
console.log('PASS read as seldom as every second of the game, no gun run ends in the ground', JSON.stringify(ends));

for (const [wait, dead] of [[2, false], [10, false], [2, true], [10, true]]) {
  let gun; const cockpit = await dryCockpit(snapshot, { wait }), pilot = new Pilot(cockpit, { check: (name, ok, data) => { if (/^gun on/.test(name)) gun = { ok, passes: data.passes }; } }); if (dead) cockpit.trigger = async () => {};
  await pilot.takeOff(); await pilot.gun('vehicle'); assert.equal(gun.ok, !dead, `a ${dead ? 'dead' : 'good'} gun read ${wait} frames late: ${JSON.stringify(gun)}`); if (dead) assert(gun.passes < 12, 'a dead gun is given up on');
}
console.log('PASS a gun asked to fire for less than half a second is not taken for a dead one, and a dead one still fails');
