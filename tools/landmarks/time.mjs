// What the landmarks cost: fixed views drawn with them and without them by turns, in the poses page. Times count only on a real GPU.
//   node tools/landmarks/time.mjs --out out/NAME [--tier phone] --views name:x:y:z:heading:tilt[:fov],...
// It is `picture_shots.mjs` with a timer added to each view; read `views` in the report it writes.
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const args = process.argv.slice(2), at = args.indexOf('--views') + 1;
if (!at) throw new Error('give --views');
// Runs in the page after the view has settled. That argument is cut at commas and its colons become commas, so neither is written here.
const timer = `async function(){const mesh=slice.scene.getObjectByName('Mont Orgueil');const group=mesh.parent;const g=slice.renderer.getContext();const p=new Uint8Array(4);const t=[[]:[]];
for(let i=0;i<24;i++){const k=i%2;group.visible=k==0;for(let f=0;f<34;f++){const s=performance.now();slice.draw(0);g.readPixels(0:0:1:1:g.RGBA:g.UNSIGNED_BYTE:p);if(f>3)t[k].push(performance.now()-s);}await new Promise(requestAnimationFrame);}
group.visible=true;slice.draw(0);const q=function(l:k){l.sort(function(a:b){return a-b});return Math.round(l[Math.floor(l.length*k)]*100)/100};
return JSON.stringify(['with'].concat(q(t[0]:.5)).concat(q(t[0]:.95)).concat('without').concat(q(t[1]:.5)).concat(q(t[1]:.95)))}`.replace(/\n/g, '');
args[at] = args[at].split(',').map((v) => `${v}).then(${timer}`).join(',');
const done = spawnSync(process.execPath, [path.join(path.dirname(fileURLToPath(import.meta.url)), '../picture_shots.mjs'), ...args], { stdio: 'inherit' });
process.exit(done.status ?? 1);
