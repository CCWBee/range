// Run through the browser oracle. Serve the original files over the same assets, then the working tree.
import { openGame } from './game_page.mjs';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import assert from 'node:assert/strict';

mkdirSync('out', { recursive: true });
const live = process.argv.includes('--live'), mobile = live || process.argv.includes('--phone');
const order = ['original', 'current'];
if (process.argv.includes('--reverse')) order.reverse();
for (const phone of mobile ? [true] : [false, true]) for (const version of order) {
  const over = version === 'current' ? null : mkdtempSync('out/reference-');
  if (over) for (const file of ['rebuild/game/index.html', 'rebuild/game/view.js', 'rebuild/picture/models.js',
    'rebuild/picture/picture.js', 'src/main.js', 'src/pace.js']) {
    const name = file;
    mkdirSync(dirname(over + '/' + name), { recursive: true });
    writeFileSync(over + '/' + name, execFileSync('git', ['show', 'a2ef09b:' + name]));
  }
  const game = await openGame({ phone, over, live });
  try {
    const boot = await game.run('({...range.bootTimes, readyBy:Math.round(performance.now()-1200)})');
    console.log(version, phone ? 'phone' : 'desktop', game.gpu, JSON.stringify(boot));
    assert(boot.settled);
    if (live) {
      // Count submitted frames, not display refreshes. Use the same stationary aircraft in each build.
      const sample = seconds => game.run(`new Promise(resolve => {
        const view = range.view, draw = view.draw, start = performance.now(), counts = {};
        let frames = 0, elapsed = 0;
        view.draw = function (o) {
          frames++; elapsed += o.dt;
          const n = range.pace.every;
          counts[n] = (counts[n] || 0) + 1;
          return draw.call(this, o);
        };
        setTimeout(() => {
          view.draw = draw;
          resolve({fps: frames * 1000 / (performance.now() - start), elapsed, counts,
            size: range.sizes.size, work: range.sizes.works, paused: range.paused});
        }, ${seconds} * 1000);
      })`);
      console.log(version, 'menu', JSON.stringify(await sample(4)));
      await game.run("document.getElementById('start').click();range.touch.throttle=0;true");
      console.log(version, 'runway', JSON.stringify(await sample(14)));
      const held = await sample(8);
      console.log(version, 'steady', JSON.stringify(held));
      assert(!held.paused && Math.abs(held.elapsed - 8) < .5);
      await game.run("range.stage('cloud'); range.input.setPaused(false); true");
      console.log(version, 'climb', JSON.stringify(await sample(16)));
      const airborne = await sample(10);
      console.log(version, 'airborne', JSON.stringify(airborne));
      assert(!airborne.paused && Math.abs(airborne.elapsed - 10) < .5);
    } else for (const name of ['takeoff', 'cloud']) {
      await game.run("range.stage('" + name + "');range.renderOnce(1/60);true");
      assert(await game.run('range.view.picture.settle()'));
      const stats = await game.run('range.benchmark(240,1/60)');
      console.log(version, name, JSON.stringify(stats));
    }
    assert.deepEqual(game.missing, []);
    assert(!game.logs.some(l => /shader error|uncaught|invalid_operation/i.test(l)), game.logs.join('\n'));
  } finally { await game.close(); }
}
process.exit(0);
