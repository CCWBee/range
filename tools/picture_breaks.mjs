// Breaks the slice on purpose, one way at a time in a copy under out/, and shows that the checks notice.
//   node tools/picture_breaks.mjs path/to/glslang     the faults that picture_check.mjs has to find
//   node tools/picture_breaks.mjs --browser [--angle d3d11]     the faults that need a card, found by picture_shots.mjs --check
// Fails when a broken copy passes, or when the untouched copy does not.
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), browser = process.argv.includes('--browser'), glslang = !browser && process.argv[2], at = process.argv.indexOf('--angle');
if (!browser && !glslang) { console.log('FAIL give the path to glslang, or --browser'); process.exit(1); }
const put = (from, to) => (x) => { if (x.split(from).length !== 2) throw new Error('not found once: ' + from); return x.replace(from, () => to); };
const CASES = [
  ['nothing broken', null, null, 'both', null],
  ['bad text in the harbour\'s shader', 'town.js', (x) => { const i = x.indexOf('void main(){', x.indexOf('fragmentShader', x.indexOf('export function buildHarbour'))) + 12; return x.slice(0, i) + ' rubbish here;' + x.slice(i); }, 'both', /shader|compil|rubbish/i],
  ['a harbour that throws', 'town.js', (x) => { const i = x.indexOf('{', x.indexOf(')', x.indexOf('export function buildHarbour'))) + 1; return x.slice(0, i) + "throw new Error('broken on purpose');" + x.slice(i); }, 'node', /broken on purpose/],
  ['alpha that is always 1', 'glsl.js', put('return vec4(o,sat(', 'return vec4(o,1.+0.*sat('), 'browser', /FAIL alpha of a surface lit by a lamp alone/],
  ['bad text where the pavement mirrors', 'ground.js', put('#ifdef MIRROR\n', '#ifdef MIRROR\n rubbish here;\n'), 'both', /shader|compil|rubbish/i],
  ['an aircraft that sends no share of sky', 'models.js', put('gl_FragColor=sent(o,own,wp);', 'gl_FragColor=vec4(air(o+own,wp),1.);'), 'browser', /FAIL the lit pipe is told/],
];
let bad = 0;
CASES.forEach(([name, file, breakage, where, sign], i) => {
  if (where !== 'both' && where !== (browser ? 'browser' : 'node')) return;
  const copy = path.join(root, 'out/breaks', String(i)); rmSync(path.join(copy, 'rebuild'), { recursive: true, force: true }); mkdirSync(copy, { recursive: true });
  for (const p of ['rebuild', 'tools', 'vendor', 'src', 'assets', 'physics.js', 'control.js']) cpSync(path.join(root, p), path.join(copy, p), { recursive: true, filter: (f) => !/\.blend$|__pycache__/.test(f) });
  if (file) { const f = path.join(copy, 'rebuild/picture', file); writeFileSync(f, breakage(readFileSync(f, 'utf8').replace(/\r\n/g, '\n'))); }
  const args = browser ? ['tools/picture_shots.mjs', '--check', '--poses', 'apron', '--out', 'out/shots', ...(at > -1 ? ['--angle', process.argv[at + 1]] : [])] : ['tools/picture_check.mjs', path.resolve(glslang)];
  const ran = spawnSync(process.execPath, args, { cwd: copy, encoding: 'utf8', maxBuffer: 1 << 26 }), said = ran.stdout + ran.stderr;
  // It has to fail for the fault that was put in, and not for some other reason.
  const pass = file ? ran.status !== 0 && sign.test(said) : ran.status === 0; if (!pass) bad++;
  console.log(`${pass ? 'PASS' : 'FAIL'} ${name}: the check ${ran.status ? 'fails' : 'passes'}`, said.split('\n').filter((l) => /^FAIL|ERROR: 0|Error:/.test(l)).slice(0, 3).join(' | ').slice(0, 400));
});
process.exit(bad ? 1 : 0);
