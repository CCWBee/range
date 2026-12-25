// The whole sortie of tools/qa_sortie.mjs on the bare simulation, on both levels: take-off, every weapon on every kind of target it can
// reach, a crash, a new sortie and a landing, flown by the pilot that flies the page. It shows that the page's run can be won.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

for (const tier of ['desktop', 'phone']) {
  const { status, stdout, stderr } = spawnSync(process.execPath, [fileURLToPath(new URL('./qa_sortie.mjs', import.meta.url)), '--dry', '--tier', tier], { encoding: 'utf8' }), lines = stdout.trim().split('\n');
  assert.equal(status, 0, `the sortie on the ${tier} level\n${lines.filter((l) => l.startsWith('FAIL')).join('\n')}${stderr}`);
  console.log(lines.at(-1), '(no page)');
}
