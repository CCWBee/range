// What ships says what the code does: no person's name, no assistant or automation tool, no date of a decision and no
// path to a working document, in any file either page loads or the bundler reads. Run: node tools/test_words.mjs
// (chained from test_flight.mjs). A new allowance needs a reason beside it.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = fileURLToPath(new URL('..', import.meta.url)), files = ['index.html', 'physics.js', 'control.js'];
const walk = (dir) => {
  for (const e of readdirSync(path.join(root, dir), { withFileTypes: true })) {
    const at = `${dir}/${e.name}`;
    if (e.isDirectory()) walk(at); else if (/\.(js|mjs|html|css|json)$/.test(e.name)) files.push(at);
  }
};
for (const dir of ['src', 'rebuild/game', 'rebuild/picture', 'rebuild/shared', 'rebuild/playtest']) walk(dir);

const MONTH = '(?:January|February|March|April|May|June|July|August|September|October|November|December)';
const BANNED = {
  'a person\'s name': /\bcharles\b/gi,
  'an assistant or automation tool': /\b(?:claude|anthropic|codex|chatgpt|openai|gpt-?\d|copilot|sonnet|playwright|puppeteer)\b/gi,
  'a run id': /\bwf_[0-9a-f]{6,}/g,
  'a date': new RegExp(`\\b\\d{1,2} ${MONTH}\\b|\\b${MONTH} 20\\d\\d\\b|\\b20\\d\\d-\\d\\d-\\d\\d\\b`, 'g'),
  'a working document': /docs\/specs|\b[Ss]pec section|\baudit R\d+/g,
  'a path on a machine': /\b[A-Z]:[\\/](?!\/)\w|\/Users\//g,
};
const ALLOWED = [
  [/Fort Charles East|Charles Street/g, 'a harbour light on the chart and a street on the map'],
  [/Geofabrik Guernsey\/Jersey extract, \d+ \w+ \d+|Accessed 20\d\d-\d\d-\d\d|Aerodrome Manual V7, July 2025/g, 'which edition of a source the map came from'],
  [/og-range-card-20\d\d-\d\d-\d\d/g, 'the file name of the link preview'],
];
// A data file gives the edition of each of its sources, so only its names and paths are looked at.
export function faults(text, data = false) {
  let t = text; for (const [allowed] of ALLOWED) t = t.replace(allowed, (m) => ' '.repeat(m.length));
  const out = [];
  for (const [what, pattern] of Object.entries(BANNED)) if (!data || what !== 'a date') for (const m of t.matchAll(pattern)) out.push({ line: t.slice(0, m.index).split('\n').length, what, text: m[0] });
  return out;
}

// It finds each kind, and leaves alone what only looks like one.
for (const bad of ['/* Charles read them */', '// the Claude tab', '// 23 September 2026', '// Spec: docs/specs/x.md', '(audit R37)', '// run wf_ad44ed3c', '// see E:/work/x']) assert(faults(bad).length, bad);
for (const good of ['Fort Charles East', 'https://range.charlesbee.org/social/og-range-card-2026-11-02.jpg', 'https://github.com/x', '// may 12 m']) assert.deepEqual(faults(good), [], good);

const found = files.flatMap((f) => faults(readFileSync(path.join(root, f), 'utf8'), f.endsWith('.json')).map((x) => `${f}:${x.line} ${x.what}: ${x.text}`));
assert.deepEqual(found, [], 'what ships names no one and dates nothing');
console.log('PASS what ships carries no name, tool, date or path of ours', JSON.stringify({ files: files.length }));
