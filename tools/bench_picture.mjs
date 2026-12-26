// Run through the browser oracle. Serve the original files over the same assets, then the working tree.
import { openGame } from './game_page.mjs';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import assert from 'node:assert/strict';

mkdirSync('out', { recursive: true });
const isolate = process.argv.includes('--isolate');
const order = isolate ? ['land', 'paving', 'frame', 'picture', 'enemies'] : ['original', 'current'];
if (process.argv.includes('--reverse')) order.reverse();
for (const phone of isolate ? [false] : [false, true]) for (const version of order) {
  const over = version === 'current' ? null : mkdtempSync('out/reference-');
  if (over) for (const file of ['game/enemies.js', 'picture/land.js',
    'picture/paving.js', 'picture/picture.js', 'shared/finish/frame/frame.js']) {
    if (isolate && !file.endsWith('/' + version + '.js')) continue;
    const name = 'rebuild/' + file;
    mkdirSync(dirname(over + '/' + name), { recursive: true });
    writeFileSync(over + '/' + name, execFileSync('git', ['show', '35a7e7f:' + name]));
  }
  const game = await openGame({ phone, over });
  try {
    const boot = await game.run('({...range.bootTimes, readyBy:Math.round(performance.now()-1200)})');
    console.log(version, phone ? 'phone' : 'desktop', game.gpu, JSON.stringify(boot));
    assert(boot.settled);
    for (const name of ['takeoff', 'cloud']) {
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
