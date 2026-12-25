// What the rebuilt game fetches before ENTER lights, compressed, by kind of file.
//   node tools/qa_download.mjs --out DIR [--over DIR] [--angle d3d11|swiftshader]
// `--over` names a folder in the tree holding an earlier version's files, which is then measured first. Browser job, both levels.
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { openGame } from './game_page.mjs';

const flag = (n, d = null) => { const i = process.argv.indexOf(n); return i < 0 ? d : process.argv[i + 1]; }, out = path.resolve(flag('--out', 'out/download')), over = flag('--over'), report = {}; mkdirSync(out, { recursive: true });
const kinds = [['land tiles', /\.tile$/], ['landmarks', /landmarks_/], ['shore, rocks, plants, town', /picture\/data\/(shore|rocks|plants|town|kit|place)/], ['the rest', /./]];
for (const tier of ['phone', 'desktop']) for (const which of over ? [over, null] : [null]) {
  const g = await openGame({ phone: tier === 'phone', angle: flag('--angle', 'd3d11'), over: which }), files = Object.fromEntries(Object.entries(g.bytes).map(([n, v]) => [which && n.startsWith(which + '/') ? n.slice(which.length + 1) : n, v])), errors = g.logs.filter((l) => /^(error|exception)/.test(l)).concat(g.missing); await g.close();
  const by = Object.fromEntries(kinds.map(([k]) => [k, 0])); let total = 0; for (const [n, v] of Object.entries(files)) { by[kinds.find(([, r]) => r.test(n))[0]] += v; total += v; }
  const row = { total, tiles: Object.keys(files).filter((n) => n.endsWith('.tile')).length, by, files, errors }; report[`${tier} ${which ? 'before' : 'now'}`] = row; console.log(tier, which ? 'before' : 'now', JSON.stringify({ ...row, files: undefined })); if (errors.length) process.exitCode = 1;
}
writeFileSync(path.join(out, 'report.json'), JSON.stringify(report, null, 1));
for (const tier of ['phone', 'desktop']) if (over) console.log(tier, 'grew by', ((report[`${tier} now`].total - report[`${tier} before`].total) / 1048576).toFixed(3), 'MB');
process.exit(process.exitCode || 0);
