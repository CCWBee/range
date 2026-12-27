// The release with its recorder, for the unlisted test address. It is made from the finished release and never the other way about: the
// game's files are the release's own, byte for byte, and only the two pages, the headers and one more script differ. Build number: the
// release's, so that a session says which release it was.
//   node tools/release_playtest.mjs [--out dist/playtest]
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { digest, inline, release, renamed, writeSite } from './release.mjs';

const HERE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const RECORDER = 'rebuild/playtest/recorder.js';
export const SAYS = 'This test version records how the game runs, what happens in each flight, any errors, and your graphics chip and screen. A visit is linked to one in the same tab in the half hour before. It does not record who or where you are. Records are deleted after 30 days; the database keeps a way to restore them for up to 30 more.';

export function withRecorder(made, { root = HERE } = {}) {
  const site = new Map(made.site), script = Buffer.from(readFileSync(path.join(root, RECORDER), 'utf8').replaceAll('\r\n', '\n')), at = renamed(RECORDER, digest(script)); site.set(`game/${at}`, script);
  for (const page of ['index.html', 'mobile.html']) {
    let html = site.get(page).toString('utf8'); const put = (from, to) => { assert.equal(html.split(from).length, 2, `${page} has no one place for the recorder: ${from}`); html = html.replace(from, () => to); };
    // The card a link shows is the game's own, and no search engine is to keep the page.
    html = html.replace(/^<meta (?:property="og:|name="twitter:)[^>]*>\n/gm, ''); put('<meta charset="utf-8">', '<meta charset="utf-8"><meta name="robots" content="noindex,nofollow">');
    // First of the scripts, so that it hears of one that fails.
    const first = html.match(/<script type="module" src=/); assert(first, 'no script to go before'); html = html.slice(0, first.index) + `<script type="module" src="${at}" data-build="${made.version}"></script>\n` + html.slice(first.index);
    const link = html.match(/<a id="credits"[^>]*>CREDITS<\/a>/); assert(link, `${page} has no credits to stand under`); put(link[0], `${link[0]}<small id="recorded">${SAYS}</small>`); put('</style>', '#intro #recorded{margin:6px 0 0;max-width:330px}\n</style>');
    // The scripts written in the page are the release's, so its policy still holds.
    for (const hash of inline(html)) assert(html.includes(hash), 'a script the policy does not know'); site.set(page, Buffer.from(html));
  }
  for (const n of [...site.keys()]) if (n.startsWith('social/')) site.delete(n);
  site.set('_headers', Buffer.from(`${site.get('_headers').toString('utf8')}  X-Robots-Tag: noindex, nofollow\n`));
  return { site, recorder: `game/${at}`, files: site.size, bytes: [...site.values()].reduce((s, b) => s + b.length, 0) };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const i = process.argv.indexOf('--out'), made = await release({ write: false }), t = withRecorder(made), out = writeSite(t.site, i < 0 ? path.join(HERE, 'dist/playtest') : process.argv[i + 1]);
  console.log('built', JSON.stringify({ version: made.version, files: t.files, bytes: t.bytes, recorder: t.recorder, out }));
}
