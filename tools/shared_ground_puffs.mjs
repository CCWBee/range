// Puffs of every blast at the times asked for, as the reference gives them, for the preview.
//   node tools/shared_ground_puffs.mjs '{"fuel":[0.1,1]}' SHARE EYE_X EYE_Y EYE_Z
import { readFileSync } from 'node:fs';
const home = new URL('../rebuild/shared/ground/', import.meta.url), { puffsAt, lightShares, toPuff } = await import(new URL('smoke.mjs', home)), info = JSON.parse(readFileSync(new URL('smoke.json', home)));
// The missile is given a gently weaving flight at about 850 m/s.
const flight = (s) => [850 * s, 140 * Math.sin(1.4 * s), 0];
const times = JSON.parse(process.argv[2]), share = +process.argv[3], out = {}, unit = (v) => { const m = Math.hypot(...v); return v.map((c) => c / m); };
const eye = [[1, 0, 0], [0, 1, 0], [0, 0, -1]], slot = unit([.80, .10, -.60]);   // looking along -z; the slot is low, to the right and beyond
for (const [name, list] of Object.entries(times)) out[name] = list.map((t) => puffsAt(info, name, t, { share, path: name === 'missile' ? flight : null }).map((p) => ({ ...p, slot: lightShares(toPuff(slot, ...eye, p.spin, p.mirror)), up: lightShares(toPuff([0, 1, 0], ...eye, p.spin, p.mirror)), down: lightShares(toPuff([0, -1, 0], ...eye, p.spin, p.mirror)) })));
if (times.missile) out.head = times.missile.map((t) => flight(Math.min(t, info.blasts.missile.burn)));
out.shares = { slot: lightShares(slot), up: [0, 0, 1, 0, 0, 0], down: [0, 0, 0, 1, 0, 0] }; process.stdout.write(JSON.stringify(out));
