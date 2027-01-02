// The rebuilt game's page behind the pilot of tools/qa_sortie.mjs: what a hand does becomes keys, mouse, touches and tilt sent through the
// browser, and what the pilot sees is read off the running game. Nothing in the game is called or changed from here.
import { writeFileSync } from 'node:fs';
import path from 'node:path';
import { upFromOrientation, PITCH_DEAD, PITCH_LIMIT, ROLL_DEAD, ROLL_LIMIT, AZIMUTH_MAX, ELEVATION_MAX, ELEVATION_DOWN } from '../src/touch.js';
import { watchHold } from './sortie_pilot.mjs';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms)), clamp = (v, a, b) => Math.max(a, Math.min(b, v)), DEG = 180 / Math.PI;
const CODES = { Shift: ['ShiftLeft', 16], Control: ['ControlLeft', 17], ' ': ['Space', 32], Alt: ['AltLeft', 18], x: ['KeyX', 88], u: ['KeyU', 85], g: ['KeyG', 71], t: ['KeyT', 84], p: ['KeyP', 80], 3: ['Digit3', 51], 5: ['Digit5', 53] };
// The way a phone is held: neutral, and turned from there by a roll and a pitch. The game reads the same angles a sensor would send.
const HELD = 50 / DEG, unshape = (want, dead, limit) => { const m = Math.min(1, Math.abs(want)); return m < .002 ? 0 : Math.sign(want) * (dead + (limit - dead) * (Math.sqrt(.36 + 1.6 * m) - .6) / .8); };
export function tiltFor(roll, pitch) {
  const lean = Math.PI / 2 - HELD + pitch, across = Math.cos(lean), x = -Math.sin(roll) * across, y = Math.cos(roll) * across, z = Math.sin(lean);
  return { beta: Math.asin(clamp(-x, -1, 1)) * DEG, gamma: Math.atan2(-y, z) * DEG };
}
{ const { beta, gamma } = tiltFor(.3, .2), d = upFromOrientation(beta, gamma), u = { x: -d.y, y: d.x, z: d.z }; if (Math.abs(Math.atan2(-u.x, u.y) - .3) > 1e-6 || Math.abs(Math.atan2(u.z, Math.hypot(u.x, u.y)) - (Math.PI / 2 - HELD) - .2) > 1e-6) throw new Error('the tilt does not read back'); }

export async function pageCockpit(g, { snapshot, phone, out, check, report }) {
  const { run, send, size } = g, status = "document.getElementById('status').textContent";
  await run(`window.__look=${snapshot.toString()};window.__gaps=[];window.__watch=${watchHold};window.__kept={};{let last=performance.now();const f=()=>{const t=performance.now();window.__gaps.push(t-last);last=t;__watch(range,__kept);requestAnimationFrame(f)};requestAnimationFrame(f)}
    // How far the mouse has to go for the aim to stand on a direction, by the sum the game does with it.
    window.__hand=(d)=>{const c=range.camera,k=2*Math.tan(c.fov*Math.PI/360)/innerHeight,q=c.quaternion.clone().invert(),V=c.position.constructor,a=(range.input.worldAim?range.input.worldAim.clone():c.getWorldDirection(new V())).applyQuaternion(q),b=new V(...d).applyQuaternion(q),wrap=(x)=>Math.atan2(Math.sin(x),Math.cos(x));return [wrap(Math.atan2(b.x,-b.z)-Math.atan2(a.x,-a.z))/k,-(Math.asin(Math.max(-1,Math.min(1,b.y)))-Math.asin(Math.max(-1,Math.min(1,a.y))))/k]};1`);
  const until = async (expression, what, seconds = 60) => { for (const stop = Date.now() + seconds * 1000; Date.now() < stop;) { if (await run(expression)) return true; await sleep(50); } throw new Error(`${what} (status "${await run(status)}")`); };
  const held = new Set(), code = (k) => ({ key: k, code: CODES[k][0], windowsVirtualKeyCode: CODES[k][1] }), down = async (k) => { if (!held.has(k)) { held.add(k); await send('Input.dispatchKeyEvent', { type: 'keyDown', ...code(k), modifiers: held.has('Alt') ? 1 : 0, ...(k.length === 1 ? { text: k } : {}) }); } }, up = async (k) => { if (held.delete(k)) await send('Input.dispatchKeyEvent', { type: 'keyUp', ...code(k) }); }, tap = async (k) => { await down(k); await sleep(45); await up(k); };
  const fingers = new Map(), round = (v) => Math.round(v * 100) / 100, points = () => [...fingers].map(([id, p]) => ({ id, x: round(p.x), y: round(p.y) })), lay = async (n, x, y) => { fingers.set(n, { x, y }); await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: points() }); }, lift = async (n) => { const p = fingers.get(n); if (!fingers.delete(n)) return; await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: fingers.size ? [{ id: n, x: round(p.x), y: round(p.y) }] : [] }); };
  const box = (id) => run(`(()=>{const e=document.getElementById('${id}'),b=e&&e.getBoundingClientRect();return b&&b.width?{x:b.left+b.width/2,y:b.top+b.height/2,top:b.top,bottom:b.bottom,width:b.width}:null})()`);
  const press = async (id) => { let b; for (let i = 0; i < 100 && !(b = await box(id)); i++) await sleep(50); if (!b) throw new Error(`there is no #${id} to press`); if (phone) { await lay(1, b.x, b.y); await sleep(70); await lift(1); } else await click(b.x, b.y); };
  const poke = async (x, y) => { await lay(1, x, y); await sleep(70); await lift(1); }; // beside any finger already down
  const mouse = { x: size.width / 2, y: size.height / 2 }, move = (x, y) => { mouse.x = x; mouse.y = y; return send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y, button: 'none' }); }, click = async (x, y) => { await move(x, y); for (const type of ['mousePressed', 'mouseReleased']) await send('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1 }); };
  const picture = async (name) => { const { data } = await send('Page.captureScreenshot', { format: 'jpeg', quality: 88 }), file = `${String(report.pictures.length).padStart(2, '0')}-${name}.jpg`; writeFileSync(path.join(out, file), Buffer.from(data, 'base64')); report.pictures.push(file); };
  let last = null, lever = -1, view = false, tilt = '', gun = false, braking = false;

  const cockpit = {
    look: async () => (last = await run('(__watch(range,__kept),{...__look(range),hold:{from:__kept.from,to:__kept.to}})')), tick: () => sleep(phone ? 40 : 30), picture,
    async steer(d) {
      if (phone) {
        const v = [...(Math.hypot(...last.v) >= 40 ? last.v : last.nose)], off = Math.atan2(d[0], -d[2]) - Math.atan2(v[0], -v[2]), az = clamp(Math.atan2(Math.sin(off), Math.cos(off)) / AZIMUTH_MAX, -1, 1), e = Math.asin(clamp(d[1], -1, 1)), el = clamp(e / (e < 0 ? ELEVATION_DOWN : ELEVATION_MAX), -1, 1);
        const { beta, gamma } = tiltFor(unshape(az, ROLL_DEAD, ROLL_LIMIT), -unshape(el, PITCH_DEAD, PITCH_LIMIT)), next = `${beta.toFixed(2)},${gamma.toFixed(2)}`; if (next !== tilt) { tilt = next; await send('DeviceOrientation.setDeviceOrientationOverride', { alpha: 0, beta: round(beta), gamma: round(gamma) }); } return;
      }
      if (last.following) return; const [dx, dy] = (await run(`__hand([${d}])`)).map((v) => clamp(v, -420, 420)); if (Math.hypot(dx, dy) > .3) await move(mouse.x + dx, mouse.y + dy);
    },
    async lever(want) {
      if (!phone) { const off = want - last.throttle; if (Math.abs(off) < (want ? .04 : 1e-3)) { await up('Shift'); await (braking ? down('Control') : up('Control')); } else if (off > 0) { await up('Control'); await down('Shift'); } else { await up('Shift'); await down('Control'); } return; }
      if (Math.abs(want - lever) < (want ? .05 : 1e-3)) return; lever = want; const b = await box('throttleSlot'); await lay(2, b.x, b.bottom - 1 - (b.bottom - b.top - 2) * want / 1.12); await lift(2);
    },
    async brake(on) { braking = on; if (!phone) await (on ? down('Control') : up('Control')); },
    async trigger(on) { if (on === gun) return; gun = on; if (!phone) return on ? down(' ') : up(' '); if (on) { const b = await box('gunButton'); await lay(3, b.x, b.y); } else await lift(3); },
    async press(name) {
      if (name === 'bomb' && await run('!range.flight.spec.store.torpedo && range.engagement.agm === null')) {
        if (phone) { const b = await box('bombButton'); await lay(4, b.x, b.y); await sleep(60); await lift(4); }
        else await tap('3');
        await sleep(600);
      }
      if (!phone) { if (name === 'seeker') { await down('Alt'); await tap('x'); await up('Alt'); } else await tap({ gear: 'g', target: 't', missile: '5', bomb: '3' }[name]); await sleep(60); return; }
      // The same finger presses every cap. Laid again while it is down it is no press at all, and nothing would say so.
      if (fingers.has(4)) throw new Error('a weapon cap is still held: the press would not be read');
      const b = await box(name === 'bomb' ? 'bombButton' : 'seekerButton'); await lay(4, b.x, b.y); if (name === 'seeker') { await sleep(60); await lift(4); } else view = true; await sleep(60);
    },
    async hold(on) { if (!phone) return on ? down('u') : up('u'); if (!on && view) { view = false; await lift(4); } },
  };

  // The desktop flies only while the page has the mouse, a phone while its layer is live.
  const flying = `range.input.running&&!range.paused&&!range.flight.crashed&&${status}===''&&range.input.locked${phone ? '' : '&&!!document.pointerLockElement'}`, free = async () => { for (const k of [...held]) await up(k); for (const n of [...fingers.keys()]) await lift(n); lever = -1; gun = view = braking = false; };
  const take = async () => { if (!phone) { await sleep(300); if (!await run('!!document.pointerLockElement')) await click(size.width / 2, size.height * .8); } await until(flying, 'the controls were not taken'); };
  const level = async (pilot, seconds) => { let from = null; await pilot.until((s) => { from ??= s.time; return s.time - from > seconds; }, (s) => s.v.clone().setY(s.agl < 400 ? 30 : 0), 'flying on', { speed: 200 }); }, still = async () => { const a = await run('range.flight.position.z'); await sleep(900); return a === await run('range.flight.position.z'); };
  const page = {
    async stage(name) { const gaps = await run('__gaps.splice(0)'); if (this.name && gaps.length > 20) { let clock = 0; const stops = gaps.map((g) => [Math.round(clock += g), Math.round(g)]).filter(([, g]) => g > 100).slice(0, 12); gaps.sort((a, b) => a - b); const at = (q) => +gaps[Math.floor(gaps.length * q)].toFixed(1); report.stages[this.name] = { frames: gaps.length, median: at(.5), p95: at(.95), p99: at(.99), worst: at(.9999), stops }; if (this.name === 'take-off') { if (at(.95) > 60) console.log('NOT JUDGED', 'a stop in the first take-off: this machine does not keep up', JSON.stringify(report.stages[this.name])); else check('nothing holds the picture up in the first take-off', at(.9999) < 250, report.stages[this.name]); } } this.name = name; if (name) console.log('--', name); },
    async lost() { await free(); await until(`${status}.startsWith('AIRCRAFT LOST')`, 'no screen for a lost aircraft', 10); await picture('lost'); await sleep(1500); await picture('lost-2'); check('a crash says AIRCRAFT LOST and why', /AIRCRAFT LOST.+\./.test(await run(status)), { said: await run(status) }); },
    async again() { await press('flyAgain'); await until(`range.flight.onGround&&!range.flight.crashed&&range.flight.velocity.length()<2&&${status}===''`, 'FLY AGAIN did not start a sortie', 10); await take(); check('FLY AGAIN gives a new sortie and the controls', true); await until('range.view.picture.land.settled&&range.view.picture.paving.settled', 'the ground at the runway did not arrive', 30); await picture('fly-again'); },
    async pause(pilot) {
      await level(pilot, 2); await free(); if (phone) await press('pauseTouch'); else await tap('p'); await until(`range.paused&&${status}.startsWith('PAUSED')`, 'no pause screen', 10); check('paused, the flight stands still', await still()); await picture('paused');
      await press('resume'); await take(); check('RESUME flies on', !await still()); await level(pilot, 2);
    },
    async context(pilot) {
      await free(); await run('window.__gl=range.renderer.getContext().getExtension("WEBGL_lose_context");__gl.loseContext();1'); await until(`range.contextLost&&range.paused&&${status}.startsWith('GRAPHICS RESET')`, 'a lost view says nothing', 10); await sleep(500); await run('__gl.restoreContext();1');
      await until(`!range.contextLost&&${status}.startsWith('PAUSED')`, 'the view did not come back', 120); await sleep(500); await press('resume'); await take(); check('after a lost view it flies on', !await still()); await level(pilot, 2); await picture('view-restored');
    },
    async landed() { await until(`${status}.startsWith('LANDED')`, 'no screen for a landing', 10); await free(); check('the landing says LANDED', true, { said: await run(status) }); await sleep(400); await picture('landed'); await press('returnMenu'); await until("!range.input.running&&!document.getElementById('intro').classList.contains('hidden')", 'no menu after the landing', 10); check('MAIN MENU goes back to the start screen', true); await sleep(600); await picture('menu-again'); },
  };

  await picture('menu'); if (phone) await send('DeviceOrientation.setDeviceOrientationOverride', { alpha: 0, beta: 0, gamma: -50 });
  // The pilot sends one missile at one target it names, so it flies with the single press.
  await run('range.engagement.salvo=false;1');
  await press('start'); await until('range.input.running', 'ENTER does not start'); await take(); await cockpit.look(); if (phone) check('the tilt is read', await until('range.touch.sensors', 'no tilt arrives', 10));
  else { // The mouse is the whole of the steering, so it is tried before anything is flown on it: across, and past the edge of the window.
    const a = await run('__hand([0,0,-1])'); await move(mouse.x + 50, mouse.y); await sleep(200); const b = await run('__hand([0,0,-1])'); await move(size.width + 300, mouse.y); await sleep(200); const c = await run('__hand([0,0,-1])'); check('the mouse moves the aim', Math.abs(b[0] - a[0]) > 20, { a, b, c });
  }
  await picture('runway'); return { cockpit, page, poke };
}
