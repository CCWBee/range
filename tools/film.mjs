// Stills and short films of the aircraft in flight over the rebuilt island, for link previews and thumbnails. A browser job.
//   node tools/film.mjs --out DIR [--shots glow,rock] [--size 1200x630]            one still of each
//   node tools/film.mjs --out DIR --shots glow --seconds 7 [--fps 30] [--size 2400x1260]   frame_0001.jpg onwards, the still being the first
// The aircraft is put on a straight line at a steady speed and the eye beside it; the picture itself is the game's own.
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { openGame } from './game_page.mjs';

// at: the aircraft at the first frame (x south, y up with the sea at -82.6, z west). heading: degrees, 0 towards -z and 90 towards +x. eye and aim: metres from the
// aircraft in its level frame (right, up, back). lens: degrees from top to bottom.
export const SHOTS = {
  glow: { at: [-2600, -46, 1900], heading: 62, bank: -14, pitch: 4, speed: 190, eye: [-15, 1.2, 9], aim: [0, .6, -1], lens: 40 },
  chase: { at: [-2700, -48, 2500], heading: 8, bank: 16, pitch: 5, speed: 190, eye: [-9.5, 2.8, 19], aim: [-1.6, 2.2, -4], lens: 40 },
  front: { at: [-1900, -44, 1500], heading: 205, bank: 20, pitch: 4, speed: 190, eye: [11, -1.2, -14], aim: [0, .4, 0], lens: 40 },
  rock: { at: [1500, -30, 2750], heading: 60, bank: -22, pitch: 3, speed: 170, eye: [-13, 3.4, 14], aim: [2, 0, -4], lens: 46 },
  castle: { at: [3050, -34, -4300], heading: 20, bank: 18, pitch: 3, speed: 170, eye: [-10, 3.2, 15], aim: [1, 0, -5], lens: 46 },
  climb: { at: [-300, 40, -900], heading: 10, bank: 0, pitch: 16, speed: 170, eye: [-10.5, -2.4, 18], aim: [-2.2, 1.4, -3], lens: 42 },
};

const args = process.argv.slice(2), flag = (n, d) => { const i = args.indexOf(n); return i < 0 ? d : args[i + 1]; };
const out = path.resolve(flag('--out', 'out/film')), names = flag('--shots', Object.keys(SHOTS).join()).split(','), seconds = +flag('--seconds', 0), fps = +flag('--fps', 30), [width, height] = flag('--size', '1200x630').split('x').map(Number);
const g = await openGame({ size: { width, height, dsf: 1 }, site: flag('--site', null) }), wait = (ms) => new Promise((r) => setTimeout(r, ms)); mkdirSync(out, { recursive: true });
await g.run(`(()=>{const r=range,f=r.flight,V=r.camera.position.constructor,Q=r.camera.quaternion.constructor,up=new V(0,1,0),rad=Math.PI/180;
const place=r.view.place.bind(r.view);let s,t;
const turn=(a)=>new Q().setFromAxisAngle(up,-a*rad),ahead=(a)=>new V(0,0,-1).applyQuaternion(turn(a));
r.view.place=(o)=>{if(!s)return place(o);const c=r.camera,q=turn(s.heading),at=new V(...s.at).addScaledVector(ahead(s.heading),s.speed*t);
 f.position.copy(at);f.velocity.copy(ahead(s.heading)).multiplyScalar(s.speed);f.attitude.copy(q).multiply(new Q().setFromAxisAngle(new V(1,0,0),s.pitch*rad)).multiply(new Q().setFromAxisAngle(new V(0,0,1),-s.bank*rad));
 c.position.copy(at).add(new V(...s.eye).applyQuaternion(q));c.up.copy(up);c.lookAt(at.clone().add(new V(...s.aim).applyQuaternion(q)));c.fov=s.lens;c.updateProjectionMatrix();c.updateMatrixWorld(true);place(o)};
window.__set=(shot)=>{s=null;r.stage('cloud');r.input.setPaused(false);r.input.virtualLock=true;f.setThrottle(f.spec.throttleMax);s=shot;t=0;return 0};
window.__at=(time,dt)=>{t=time;r.renderOnce(dt);return 0};window.__still=()=>{r.view.draw({dt:0,elapsed:100,flight:f,camera:r.camera,stepped:false,lag:0,hitFlash:0});return r.view.whole};return 0})()`);
for (const name of names) {
  await g.run(`window.__set(${JSON.stringify(SHOTS[name])})`);
  // The burners light and the spray and haze settle on the run in, and then the ground in sight is waited for.
  await g.run('(()=>{for(let i=150;i>0;i--)__at(-i/60,1/60);return __at(0,1/60)})()');
  for (let i = 0, good = 0; i < 400 && good < 5; i++) { good = await g.run('__still()') ? good + 1 : 0; await wait(60); }
  if (!seconds) { await g.run('__at(0,1/60)'); await g.shot(path.join(out, `${name}.jpg`), '__at(0,1/60)'); console.log('still', name); continue; }
  const each = 60 / fps, n = Math.round(seconds * fps);
  for (let i = 0; i < n; i++) { await g.shot(path.join(out, `frame_${String(i + 1).padStart(4, '0')}.jpg`), `(()=>{for(let k=${each - 1};k>=0;k--)__at(${i / fps}-k/60,1/60);return 0})()`); if (i % 30 === 0) await wait(120); }
  console.log('film', name, n, 'frames');
}
const bad = g.logs.filter((l) => /^(error|assert)/.test(l)); if (bad.length) console.log('FAIL', bad.slice(0, 3)); console.log(g.gpu); await g.close(); process.exit(bad.length ? 1 : 0);
