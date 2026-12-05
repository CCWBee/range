// Reports raw, gzip and brotli bytes of the two bundles and the settlement uv byte total.
// Usage: node tools/bundle_sizes.mjs [worktree]
import { readFileSync, existsSync } from 'node:fs';
import { gzipSync, brotliCompressSync, constants } from 'node:zlib';
import path from 'node:path';
const root = path.resolve(process.argv[2] || '.');
const out = {};
for (const f of ['index.html', 'mobile.html']) {
  const p = path.join(root, 'dist', f);
  if (!existsSync(p)) { out[f] = 'missing'; continue; }
  const b = readFileSync(p);
  out[f] = { raw: b.length, gzip: gzipSync(b, { level: 9 }).length,
    brotli: brotliCompressSync(b, { params: { [constants.BROTLI_PARAM_QUALITY]: 9, [constants.BROTLI_PARAM_SIZE_HINT]: b.length } }).length };
}
const m = JSON.parse(readFileSync(path.join(root, 'assets/library.json'), 'utf8'));
let uv = 0, uvMobile = 0;
for (const [n, parts] of Object.entries(m.assets)) for (const q of parts) if (q.uv != null) {
  if (n.startsWith('mobile_settlement_')) uvMobile += q.vertexCount * 4;
  else if (n.startsWith('settlement_')) uv += q.vertexCount * 4;
}
out.settlementUvBytes = { desktop: uv, mobile: uvMobile };
out.desktopLimit26214400 = typeof out['index.html'] === 'object' ? (out['index.html'].raw < 26214400 ? 'under' : 'OVER') : 'n/a';
console.log(JSON.stringify(out, null, 1));
