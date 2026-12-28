// What a page did, seen without the recorder: when three.js drew, read off its own count in every animation frame, and the plain state of the
// flight whenever it changed. tools/qa_playtest.mjs holds the recorder's records against this.

import { within } from './playtest.mjs';

export async function watch(g) {
  await g.run(`(()=>{const W=window.__witness={from:performance.now(),frames:[],states:[],gpu:'',sizes:[]};let count=range.renderer.info.render.frame,said='';
    const look=(now)=>{requestAnimationFrame(look);const n=range.renderer.info.render.frame;if(n===count)return;count=n;W.frames.push(Math.round(now*100)/100);
      const f=range.flight,all=[...range.engagement.airTargets,...range.effects.targets],s=[f.rounds,f.bombs,range.engagement.remaining,f.crashed?1:0,f.onGround?1:0,range.input.running?1:0,range.paused?1:0,all.map(t=>+t.hp.toFixed(3)),all.map(t=>t.destroyed?1:0)],text=JSON.stringify(s);
      if(text!==said){said=text;W.states.push([Math.round(now),...s])}const c=range.renderer.domElement,z=W.sizes.at(-1);if(!z||z[1]!==c.width||z[2]!==c.height)W.sizes.push([Math.round(now),c.width,c.height])};requestAnimationFrame(look);return 1})()`);
}
// The page is left as a person leaves it, so that it sends what it still holds.
export async function leave(g) {
  const seen = await g.run('({...__witness,to:performance.now(),recorder:window.playtest?{id:playtest.id,spent:playtest.spent,lost:playtest.lost,over:playtest.over}:null,screen:[innerWidth,innerHeight,devicePixelRatio]})');
  await g.send('Page.navigate', { url: 'about:blank' }); await new Promise((r) => setTimeout(r, 3000)); return { ...seen, gpu: g.gpu };
}

// The two put side by side. `s` is a session of tools/playtest.mjs; returns what was checked, each with the figures.
export function compare(s, w) {
  const checks = [], add = (name, ok, data) => checks.push({ name, ok: !!ok, data }), pick = (list, q) => list[Math.min(list.length - 1, Math.floor(list.length * q))], off = { frames: 0, mid: 0, slow: 0, most: 0, sum: 0, tail: 0 }, used = [], times = []; let matched = 0, windows = 0, frames = 0, seen = 0;
  const gaps = w.frames.slice(1).map((t, i) => [t, t - w.frames[i]]);
  for (const r of s.rows) {
    // The first windows are older than the watch and the last one goes on after it.
    // A window's edges are written to a hundredth of a second, so a picture either way is allowed for.
    const to = r.t * 1000, from = to - r.d; if (from < w.from + 200 || to > w.to || r.n < 8 || !['menu', 'flying', 'paused', 'over'].includes(r.s)) continue;
    const mine = gaps.filter(([t]) => t > from - 1 && t <= to + 1).map(([, g]) => g).sort((a, b) => a - b); if (!mine.length) { off.frames = Infinity; continue; }
    used.push(r);
    // A picture is timed from before its work and written down after it, so one that took long stands by the clock in the window before. The pictures of this
    // window are the run of as many, near by, that comes nearest to the time it says they took in all.
    const begin = gaps.findIndex(([t]) => t > from - 1); let own = mine, best = Infinity; for (let k = Math.max(0, begin - 4); k <= begin + 4 && k + r.n <= gaps.length; k++) { const run = gaps.slice(k, k + r.n).map(([, g]) => g), by = Math.abs(run.reduce((a, g) => a + g, 0) - r.sum); if (by < best) { best = by; own = run; } }
    own = [...own].sort((a, b) => a - b); times.push(...own); if (best < 2) { matched++; [.75, .99].forEach((q, i) => { off.tail = Math.max(off.tail, Math.abs(pick(own, q) - r.tail[i])); }); }
    windows++; frames += r.n; seen += mine.length; off.frames = Math.max(off.frames, Math.abs(mine.length - r.n)); off.mid = Math.max(off.mid, Math.abs(pick(mine, .5) - r.mid)); if (r.n > 60) off.slow = Math.max(off.slow, Math.min(...[-2, -1, 0, 1, 2].map((k) => Math.abs((mine[Math.min(mine.length - 1, Math.max(0, Math.floor(mine.length * .95) + k))]) - r.slow))));
    const near = gaps.filter(([t]) => t > from - 700 && t <= to + 700).map(([, g]) => g); off.most = Math.max(off.most, Math.min(...near.map((g) => Math.abs(g - r.most)))); off.sum = Math.max(off.sum, Math.abs(mine.reduce((a, b) => a + b, 0) - r.sum) / r.sum);
  }
  add('the pictures counted in every window', windows > 20 && off.frames <= 2 && Math.abs(frames - seen) / seen < .01, { windows, recorded: frames, seen, mostOff: off.frames });
  add('the middle, the three shares of the slowest and the longest of each window', off.mid <= .2 && off.slow <= 1 && off.tail <= .2 && matched > windows * .9 && off.most <= .2, { ...off, matched, windows });
  times.sort((a, b) => a - b); const whole = [.5, .75, .95, .99].map((q) => { const at = Math.floor(times.length * q), said = within(used, q), near = times.slice(Math.max(0, at - 3), at + 4); return [q, +said.toFixed(1), +times[at].toFixed(1), Math.min(...near.map((v) => Math.abs(said / v - 1)))]; });
  add('all the windows together, to one part in twenty', whole.every(([, , , by]) => by <= .055), Object.fromEntries(whole.map(([q, said, seen]) => [q, { said, seen }])));
  const flown = s.rows.reduce((n, r) => n + r.n, 0), known = w.frames.filter((t) => t <= s.rows.at(-1).t * 1000).length; add('no stretch of the session is missing', Math.abs(flown - known) / known < .02 && !s.missing && !s.lost, { recorded: flown, seen: known, missing: s.missing, lost: s.lost });

  // The flight's own numbers, from one change to the next.
  const did = { gun: 0, bomb: 0, missile: 0, crash: 0, landing: 0, takeOff: 0, kill: 0, harm: 0 }, said = { gun: 0, bomb: 0, missile: 0, crash: 0, landing: 0, takeOff: 0, kill: 0, harm: 0 }; let was = null, up = false, upAt = 0;
  for (const [t, rounds, bombs, missiles, crashed, ground, running, , hp, gone] of w.states) {
    const now = { rounds, bombs, missiles, crashed, hp, gone };
    if (was) { did.gun += Math.max(0, was.rounds - rounds); did.bomb += Math.max(0, was.bombs - bombs); did.missile += Math.max(0, was.missiles - missiles); if (crashed && !was.crashed) did.crash++; hp.forEach((h, i) => { did.harm += Math.max(0, was.hp[i] - h); if (gone[i] && !was.gone[i]) did.kill++; }); }
    if (!ground && !up) { up = true; upAt = t; } else if (up && ground) { up = false; if (t - upAt > 1000 && !crashed && !was.crashed && running) { did.takeOff++; did.landing++; } else if (t - upAt > 1000) did.takeOff++; } was = now;
  }
  if (up && w.to - upAt > 1000) did.takeOff++;
  for (const e of s.events) { if (e.k === 'gun') said.gun += e.n; else if (e.k === 'take-off') said.takeOff++; else if (['hit', 'kill'].includes(e.k)) { said.harm += e.n; if (e.k === 'kill') said.kill++; } else if (e.k in said) said[e.k]++; }
  add('shots, hits, kills, the crash, take-offs and landings', ['gun', 'bomb', 'missile', 'crash', 'landing', 'takeOff', 'kill'].every((k) => did[k] === said[k]) && Math.abs(did.harm - said.harm) < 1.5, { did, said });
  add('the chip, the window and the size drawn', s.ready?.gpu === w.gpu.slice(0, 160) && JSON.stringify(s.about?.screen) === JSON.stringify(w.screen) && s.rows.filter((r) => r.t * 1000 > w.from + 500).every((r) => w.sizes.some(([, x, y]) => x === r.size[0] && y === r.size[1])), { gpu: s.ready?.gpu, screen: s.about?.screen, sizes: w.sizes.map((z) => z.slice(1).join('x')) });
  return checks;
}
