// The island tour in the rebuilt page: what it shows, and that the paused flight is found again as it was left.
//   node tools/qa_tour.mjs --out DIR [--tier phone] [--parts stills,quarters,film,look,calm,play,ways,odd,shapes,labels,runway,first,both] [--laps 2] [--every 6] [--at 12,40.5] [--site dist/site] [--break leaves|turned|jump|bare|unnamed|held|flight|key|drawn|burns|chord|size|ahead|shadow|steady|slack|landed|quick|row|begins|tilt|locks|engine|sounds|focus|enter|repeats|sleeps|mute|lost|muted|eye|card|under|idle] [--line MBIT] [--over DIR] [--beside steady] [--only Escape --times 8] [--from flight|menu]
//   stills   a picture of the middle of every sight and, with --every, of each so many seconds, once its ground has come
//   quarters a picture at the start, each quarter and the end of the circle about every place that is gone about
//   play     the tour in real time for so many laps from a real press: gaps in the ground, stops, the join of two laps, and a picture of each sight as it is flown. `--over` flies an earlier version, to set its stops beside these in one job
//   film     Corbière and Mont Orgueil flown at twelve pictures a second, as film-NAME-000.jpg and so on
//   look     looking round by a drag and by the stick, and from place to place by the arrows, their keys and the controller: a drag never leaves, the view comes back, no jump is seen and no bare ground, and the arrows are named and keep the focus
//   calm     with less movement asked for, an arrow goes through the dark even to a place near enough to be flown to
//   ways     in and out by the button, a click or tap, Escape and P, from a flight with a fight in the air; what is not to be touched is compared, and the picture
//   odd      what a person or a phone may do in the middle of it: other keys, a hidden page, a turned screen, a lost picture, an end in the dark, twice over, a size stepped down
//            `ways` and `odd` go in from the paused flight and then from the first screen; `--from` takes one of the two. From the first screen nothing may be begun, asked for or heard of a flight, and one begun after it is the one begun without it
//   labels   the name and the button over every place, in the form tools/contrast.py reads
//   runway   the place the paused aircraft stands on, from straight above: nothing of it may be left there
//   first    the first seconds of the first tour in a new browser, four times over: the longest frames while the dark lifts, measured and not judged. `--beside` sets the same with those breaks beside it, turn about
//   both     the first seconds of a first tour from the pause screen and from the first screen, turn about: no bare ground from the second, and no longer a stop than from the first
//   sound    what is heard from ENTER until the aircraft first moves, in a new page and again from the first screen, with a tour before it and without; `ways` from the first screen has it too (`--break idle`)
//   shapes   the first screen, the pause screen and the tour at the sizes of a phone's screen
// `--break` spoils the page on its way: the ground round the aircraft let go, the flight stepped, P left to reach it and so on (`leaves`, `turned`, `jump`, `bare`, `unnamed`, `slack` and `landed` with `--parts look`, `quick` with `--parts calm`). The part must then fail.
// From the first screen (`--from menu`): `ways` has begins, tilt (phone), locks (desktop), engine, sounds, idle (desktop), focus, enter (desktop), sleeps (phone) and eye; `odd` has repeats and mute (desktop), lost, muted, card and under; `shapes` has row; `both` has bare.
// Browser job, through the oracle only. The pictures still have to be looked at.
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { openGame } from './game_page.mjs';

const flag = (n, d = null) => { const i = process.argv.indexOf(n); return i < 0 ? d : process.argv[i + 1]; }, out = path.resolve(flag('--out', 'out/tour')), phone = flag('--tier') === 'phone', broken = flag('--break'), site = flag('--site'), from = flag('--from');
const parts = (broken ? flag('--parts', 'ways') : flag('--parts', 'stills')).split(','), sleep = (ms) => new Promise((r) => setTimeout(r, ms)); mkdirSync(out, { recursive: true });
let failed = 0; const check = (name, ok, data = '') => { if (!ok) failed++; console.log(ok ? 'PASS' : 'FAIL', name, JSON.stringify(data).slice(0, 1500)); };
const SPOIL = { leaves: ['src/main.js', '    else if (press && !hand.moved && (hand.on || !hand.beside)) act', '    if (press) act'], turned: ['src/main.js', '  tour.look.step(dt);\n', ''], jump: ['src/main.js', "else { tour.dusk = TOUR_DARK; $('tour').classList.remove('open'); }", 'else { tourLand(); tour.open = true; }'], bare: ['src/main.js', 'view.whole || tour.waited > TOUR_WAIT', 'true'], unnamed: ['src/main.js', 'if (view.tour) {', "if (view.tour) { $('tourOn').removeAttribute('aria-label');"],
   held: ['rebuild/picture/land.js', 'this.held = on ?', 'this.held = false ?'], flight: ['src/main.js', '  tour.clock += dt;\n', '  tour.clock += dt; flight.position.y += dt;\n'], key: ['src/main.js', '    event.stopImmediatePropagation();\n', ''], drawn: ['rebuild/picture/picture.js', 'o.visible = was;', 'o.visible = false;'], burns: ['rebuild/game/fight.js', 'this.burns.cover()', 'this.burns.hide()'],
  chord: ['src/main.js', '    event.stopImmediatePropagation();\n    if (chord) return;\n', '    if (chord) return;\n    event.stopImmediatePropagation();\n'], size: ['src/main.js', 'tour.sizes();', ''], ahead: ['src/main.js', ' else view.foresee(tour.time, tour.look, tour.trip?.rate);', ''], shadow: ['rebuild/picture/picture.js', ' under.value.y = 1e5;', ''], steady: ['rebuild/picture/picture.js', 'function steady(seen = true) { hurry = !seen; }', 'function steady() {}'],
  // An arrow pressed while the view is held turned, and with less movement asked for.
  slack: ['src/main.js', 'if (!tour.look.held) tour.look.release();', 'tour.look.release();'], landed: ['src/main.js', 'if (!tour.look.held) tour.look.turn(0, 0);', 'tour.look.turn(0, 0);'], quick: ['src/main.js', "matchMedia('(prefers-reduced-motion: reduce)').matches ? null : view.tour.trip", 'view.tour.trip'],
  // From the first screen.
  idle: ['src/main.js', '  audio.stand();\n', ''],
  under: ['src/main.js', "$('tour').className = 'over';", "$('tour').className = 'hidden';"],
  row: ['src/main.js', "$('menuTour').disabled = false;", "{ $('menuTour').disabled = false; $('menuTour').parentElement.style.display = 'block'; }"],
  begins: ['src/main.js', 'if (!running) { audio.start();', 'if (!running) { launch(); input.setPaused(true);'], tilt: ['src/main.js', 'if (!running) { audio.start();', 'if (!running) { touch?.enter(); audio.start();'], locks: ['src/main.js', 'if (!running) { audio.start();', 'if (!running) { input.requestLock(); audio.start();'], engine: ['src/main.js', 'audio.glide(speed);', 'audio.update({ spool: .1, crashed: false, velocity: { length: () => speed } }, false);'],
  sounds: ['src/main.js', '  audio.update(flight, true);\n  touch?.syncWakeLock(input.paused', '  touch?.syncWakeLock(input.paused'], focus: ['src/main.js', "running ? 'startTour' : 'menuTour'", "'startTour'"], enter: ['src/main.js', "if (document.activeElement?.id !== 'menuTour') launch();", 'launch();'], repeats: ['src/main.js', "  $('menuTour').addEventListener('keydown', (event) => { if (event.repeat) event.preventDefault(); });\n", ''],
  sleeps: ['src/touch.js', 'const want = (this.active || watched) && !paused;', 'const want = this.active && !paused;'], mute: ['src/main.js', "if (!running && !event.repeat) input.fire('mute'); ", ''], lost: ['src/main.js', '  endTour(); view.lost();', '  view.lost();'], muted: ['src/audio.js', '  start() {\n', '  start() {\n    if (this.master) this.master.gain.value = 0.5;\n'], eye: ['src/main.js', '  camera.position.copy(tour.eye); camera.quaternion.copy(tour.turn); camera.fov = tour.lens;', '  '], card: ['src/main.js', "card?.enter(aircraft.type || 'typhoon'); }\n  tour =", '}\n  tour ='] };
const spoil = (how) => how && ((name, text) => { const [file, was, now] = SPOIL[how]; if (name !== file) return text; const plain = text.replace(/\r\n/g, '\n'); if (!plain.includes(was)) throw new Error(`nothing to spoil in ${file}`); return plain.replace(was, now); }), rewrite = spoil(broken);
const errorsOf = (g) => g.logs.filter((l) => /^(error|assert)/.test(l)), READY = "document.body.classList.contains('ready')&&!!window.range";
const photo = async (g, name, format = 'jpeg') => writeFileSync(path.join(out, `${name}.${format === 'png' ? 'png' : 'jpg'}`), Buffer.from((await g.send('Page.captureScreenshot', { format, ...(format === 'jpeg' ? { quality: 88 } : {}) })).data, 'base64'));
const middle = (g, id) => g.run(`(()=>{const b=document.getElementById('${id}').getBoundingClientRect();return[b.left+b.width/2,b.top+b.height/2]})()`);
async function press(g, x, y) {
  if (phone) { await g.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] }); await sleep(60); await g.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); return; }
  await g.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y }); for (const type of ['mousePressed', 'mouseReleased']) await g.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons: type === 'mousePressed' ? 1 : 0, clickCount: 1 });
}
// The tilt sensor of the machine that runs this is kept from the page, or it would say which way up the phone is.
const SENSOR = "addEventListener('deviceorientation',(e)=>{if(e.isTrusted)e.stopImmediatePropagation()},true)";
// One press straight after another, neither waiting for the picture.
const twice = (g, ...at) => Promise.all(at.flatMap(([x, y]) => (phone ? [['touchStart', [{ x, y }]], ['touchEnd', []]].map(([type, touchPoints]) => g.send('Input.dispatchTouchEvent', { type, touchPoints })) : ['mousePressed', 'mouseReleased'].map((type) => g.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons: type === 'mousePressed' ? 1 : 0, clickCount: 1 })))));
const pressOn = async (g, id) => press(g, ...await middle(g, id));
const key = async (g, code, k) => { for (const type of ['keyDown', 'keyUp']) await g.send('Input.dispatchKeyEvent', { type, code, key: k, windowsVirtualKeyCode: { Escape: 27, KeyP: 80, KeyR: 82, KeyV: 86, Space: 32, Enter: 13, Backquote: 192, ArrowLeft: 37, ArrowRight: 39, Tab: 9 }[code], ...(k.length === 1 ? { text: k } : code === 'Enter' ? { text: '\r' } : {}) }); };
// The finger, or the mouse with its button down, from one point to the next in small steps.
async function drag(g, list, { down = true, up = true } = {}) {
  const say = async (kind, x, y) => (phone ? g.send('Input.dispatchTouchEvent', { type: { mousePressed: 'touchStart', mouseMoved: 'touchMove', mouseReleased: 'touchEnd' }[kind], touchPoints: kind === 'mouseReleased' ? [] : [{ x, y }] }) : g.send('Input.dispatchMouseEvent', { type: kind, x, y, button: 'left', buttons: kind === 'mouseReleased' ? 0 : 1, clickCount: 1 }));
  if (down) await say('mousePressed', ...list[0]); let at = list[0]; for (const to of list.slice(1)) { for (let k = 1; k <= 12; k++) { await say('mouseMoved', at[0] + (to[0] - at[0]) * k / 12, at[1] + (to[1] - at[1]) * k / 12); await sleep(16); } at = to; } if (up) await say('mouseReleased', ...at);
}
const slug = (s) => s.toLowerCase().replace(/[^a-z]+/g, '-');
// A paused flight in the air, over water near the airport, with all that hangs on it. `fight` puts shots, a bomb and a burst round it.
const AIRBORNE = (fight) => `(()=>{const r=range,f=r.flight;f.position.set(-300,160,900);f.velocity.set(20,4,-190);f.gear=false;f.gearPosition=0;f.throttle=f.spool=.9;f.reheat=.6;f.airborneTime=30;for(let i=0;i<40;i++)r.renderOnce(1/60);${fight ? "r.dropBomb();r.fireGun();r.explosion(f.position.clone().add({x:-120,y:-30,z:-260}),1);for(let i=0;i<20;i++)r.renderOnce(1/60);" : ''}r.setPaused(true);return r.paused})()`;
// All that a tour must leave alone.
const STATE = `(()=>{const r=range,f=r.flight,n=(v)=>v&&v.toArray?v.toArray():v,t=(a)=>a.map((o)=>({at:n(o.position),hp:o.hp??o.health,gone:!!o.destroyed,back:o.respawnTime}));
  return JSON.stringify({at:n(f.position),turn:n(f.attitude),speed:n(f.velocity),spin:n(f.angularVelocity),gear:[f.gear,f.gearPosition],lever:[f.throttle,f.spool,f.reheat],left:[f.rounds,f.bombs,r.engagement.remaining,r.engagement.reloadTime],reload:r.effects.reload,air:t(r.engagement.airTargets),ground:t(r.targets),bombs:t(r.bombs),shots:r.effects.shots.length,missiles:r.engagement.missiles.length,
  aim:n(r.instructor.aim?.direction),seeker:!!r.engagement.seeker,laser:!!r.effects.laser,debris:r.effects.debris.length,blasts:r.effects.blasts.length,wrecks:r.targets.map((o)=>!!o.mesh?.visible),end:!!r.hud.end,map:!!r.input.devCamera,keys:[...r.input.keys],gun:r.input.gunHeld,
  eye:n(r.camera.position),look:n(r.camera.quaternion),lens:r.camera.fov,paused:r.paused,running:r.input.running,status:document.getElementById('status').innerText},(k,v)=>typeof v==='number'?+v.toFixed(9):v)})()`;
// The tour is open once the dark over its first view has gone.
const opened = (g) => g.until("!!range.tour&&range.tour.open&&getComputedStyle(document.getElementById('tour'),'::before').opacity<.05", 120);
// What the picture has switched on, the ground's own tiles left out and the cars too, which drive on through any pause, and how the scorch marks lie.
const DRAWN = `(()=>{const p=range.view.picture,on=[];let n=0;p.scene.traverse((o)=>{for(let q=o;q;q=q.parent)if(q===p.land.group)return;n++;if(o.visible&&!o.material?.uniforms?.roads)on.push(n+' '+(o.name||o.material?.type||o.type)+' '+(o.geometry?.instanceCount??o.count??'')+' under '+(o.parent?.name||o.parent?.type||''))});return JSON.stringify({on,burns:range.view.fight.burns.pool.map((b)=>[!!b.key,b.born??0,b.mesh.visible,b.key?+b.mesh.geometry.attributes.position.array.reduce((s,v)=>s+v,0).toFixed(2):0]),drawing:[range.renderer.domElement.width,range.renderer.domElement.height]})})()`;
const RESTED = "(async()=>{const go=performance.now(),v=range.view;while(!(v.whole&&v.picture.land.settled&&v.picture.rested)&&performance.now()-go<40000)await new Promise((r)=>setTimeout(r,100));return Math.round(performance.now()-go)})()";
const away = async (g) => { if (!phone) await g.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 4, y: 4 }); };
const start = async (g) => { await pressOn(g, 'start'); await sleep(1500); };

const differs = (a, b) => Object.fromEntries(Object.keys(a).filter((k) => JSON.stringify(a[k]) !== JSON.stringify(b[k])).map((k) => [k, k === 'on' ? { gone: a[k].filter((o) => !b[k].includes(o)), new: b[k].filter((o) => !a[k].includes(o)) } : [a[k], b[k]]]));

async function stills(quarters = false) {
  const g = await openGame({ phone, site }); try {
    const sights = await g.run(`(()=>{range.start();range.setPaused(true);range.startTour();range.tour.open=true;const t=range.view.tour;return{length:t.duration,list:t.sights}})()`), times = quarters ? sights.list.filter((s) => s.round).flatMap((s) => [0, 1, 2, 3, 4].map((k) => [`${slug(s.name)}-${k}`, s.round[0] + (s.round[1] - s.round[0]) * k / 4])) : flag('--at') ? flag('--at').split(',').map((t) => [`at-${t}`, +t]) : sights.list.map((s, i) => [`${String(i).padStart(2, '0')}-${slug(s.name)}`, (s.from + s.to) / 2 + .3]), every = +flag('--every', 0);
    if (every) for (let t = 0; t < sights.length; t += every) times.push([`t${String(Math.round(t * 10)).padStart(4, '0')}`, t]);
    for (const [name, at] of times) {
      const came = await g.shot(path.join(out, `${name}.jpg`), `(range.tour.time=${at},range.renderOnce(0),0)`).then(() => g.run(`(async()=>{const go=performance.now();while(performance.now()-go<25000){range.renderOnce(0);if(range.view.whole&&range.view.picture.land.settled)break;await new Promise((r)=>setTimeout(r,25))}return Math.round(performance.now()-go)})()`));
      const whole = await g.shot(path.join(out, `${name}.jpg`), `(()=>{for(let i=0;i<14;i++)range.renderOnce(0);return range.view.whole})()`); if (!whole) check(`${name}: its ground came`, false, { came });
    }
    check('stills', !errorsOf(g).length && !g.missing.length, { gpu: g.gpu, taken: times.length, errors: errorsOf(g), missing: g.missing });
  } finally { await g.close(); }
}

async function film() {
  const g = await openGame({ phone, site, size: phone ? null : { width: 1280, height: 720 } }); try {
    const sights = await g.run(`(()=>{range.start();range.setPaused(true);range.startTour();range.tour.open=true;return range.view.tour.sights})()`);
    for (const name of ['La Corbière', 'Mont Orgueil']) { const s = sights.find((o) => o.name === name); await g.run(`(async()=>{range.tour.time=${s.from - 1};for(let i=0;i<400&&!(range.view.whole&&range.view.picture.land.settled&&i>14);i++){range.renderOnce(0);await new Promise((r)=>setTimeout(r,25))}return 0})()`);
      for (let n = 0; n < (s.to - s.from + 1) * 12; n++) { await g.shot(path.join(out, `film-${slug(name)}-${String(n).padStart(3, '0')}.jpg`), 'range.renderOnce(1/12)'); await sleep(8); } }
    check('film', !errorsOf(g).length && !g.missing.length, errorsOf(g));
  } finally { await g.close(); }
}

// The text of the tour as contrast.py wants it: the picture, the same without its ink, and where each piece stands.
async function labels() {
  const g = await openGame({ phone, site }); try {
    const list = await g.run('(()=>{range.start();range.setPaused(true);range.startTour();range.tour.open=true;document.getElementById("tour").classList.add("open");return range.view.tour.sights})()'), dsf = await g.run('devicePixelRatio');
    check('the dark has lifted', await opened(g));
    for (const [i, s] of list.entries()) {
      const name = `${String(i).padStart(2, '0')}-${slug(s.name)}`; await g.run(`(async()=>{range.tour.time=${(s.from + s.to) / 2};const go=performance.now();do{range.renderOnce(0);await new Promise((r)=>setTimeout(r,25))}while(!(range.view.whole&&range.view.picture.land.settled)&&performance.now()-go<25000);for(let i=0;i<14;i++)range.renderOnce(0);return 0})()`); await sleep(1000);
      await photo(g, name, 'png'); const boxes = await g.run(`['tourName','endTour'].map((id)=>{const e=document.getElementById(id),c=getComputedStyle(e),q=document.createRange();q.selectNodeContents(e);const b=q.getBoundingClientRect(),d=devicePixelRatio;const o={id,text:e.textContent,x:b.x*d,y:b.y*d,w:b.width*d,h:b.height*d,color:c.color,opacity:+c.opacity,fontSize:parseFloat(c.fontSize),fontWeight:c.fontWeight,offscreen:b.left<0||b.top<0||b.right>innerWidth||b.bottom>innerHeight,overflow:false};e.style.setProperty('color','transparent','important');return o})`);
      await sleep(400); await photo(g, `${name}-backdrop`, 'png'); await g.run("for(const id of ['tourName','endTour'])document.getElementById(id).style.removeProperty('color')");
      writeFileSync(path.join(out, `${name}.json`), JSON.stringify({ name, boxes })); if (boxes[0].text !== s.name || boxes.some((b) => b.offscreen)) check(`${name}: its name stands on the screen`, false, boxes);
    }
    check('labels', !errorsOf(g).length && !g.missing.length, { places: list.length, dsf, errors: errorsOf(g), missing: g.missing });
  } finally { await g.close(); }
}

async function runway() {
  const g = await openGame({ phone, site, rewrite }); try {
    // The eye is put sixty metres over the aircraft. The light of the ground there is set against that of the ground beside it and ahead of it.
    await g.run("(()=>{range.start();for(let i=0;i<20;i++)range.renderOnce(1/60);range.setPaused(true);range.startTour();range.tour.open=true;document.getElementById('tour').classList.add('open');const f=range.flight.position.clone();range.view.tour.place=(c)=>{c.position.set(f.x,f.y+60,f.z);c.up.set(0,0,-1);c.lookAt(f.x,f.y,f.z);c.up.set(0,1,0);c.fov=30;c.updateProjectionMatrix();c.updateMatrixWorld(true);return c};return 0})()");
    await g.run("(async()=>{const go=performance.now();do{range.renderOnce(0);await new Promise((r)=>setTimeout(r,25))}while(!(range.view.whole&&range.view.picture.land.settled&&range.view.picture.paving.settled)&&performance.now()-go<25000);return 0})()"); await sleep(1200);
    const seen = await g.run("(()=>{for(let i=0;i<14;i++)range.renderOnce(0);const s=range.renderer.domElement,c=document.createElement('canvas'),k=c.getContext('2d');c.width=s.width;c.height=s.height;k.drawImage(s,0,0);const m=c.height/(2*60*Math.tan(15*Math.PI/180)),at=(x,z)=>{const n=Math.round(m*3),d=k.getImageData(Math.round(c.width/2+x*m-n/2),Math.round(c.height/2+z*m-n/2),n,n).data;let l=0;for(let i=0;i<d.length;i+=4)l+=d[i]*.3+d[i+1]*.59+d[i+2]*.11;return +(l/(d.length/4)).toFixed(1)};return{under:at(0,1),ahead:at(0,-13),behind:at(0,13),lit:m}})()"); await photo(g, 'runway');
    check('nothing of the aircraft is left on the ground', seen.under > .8 * Math.min(seen.ahead, seen.behind), seen);
  } finally { await g.close(); }
}

async function first() {
  const beside = flag('--beside')?.split(',') || [], kinds = [broken || '', ...beside], most = kinds.map(() => []), all = kinds.map(() => []); let median = 0, gpu;
  for (let n = 0; n < 4 * kinds.length; n++) { const k = n % kinds.length, g = await openGame({ phone, live: true, site, rewrite: spoil(kinds[k]) }); try {
    await start(g); await g.run('range.setPaused(true)'); await sleep(900);
    await g.run('(()=>{const w=window.__first=[];let last=performance.now();const go=()=>{const now=performance.now();const l=range.view.picture.land.loaded;if(range.tour)w.push([Math.round(now-last),+range.tour.time.toFixed(2),l]);last=now;requestAnimationFrame(go)};requestAnimationFrame(go);return 0})()');
    await pressOn(g, 'startTour'); await opened(g); await sleep(2500); const f = (await g.run('window.__first')).filter((r) => r[1] > 0), s = f.map((r) => r[0]).sort((a, b) => a - b); gpu = g.gpu; if (!k) median = Math.max(median, s[s.length >> 1]); most[k].push(s.at(-1)); all[k].push(f.map((r, i) => [r[0], r[1], r[2] - (f[i - 1]?.[2] ?? r[2])]).filter((r) => r[0] > 60));
  } finally { await g.close(); } }
  kinds.slice(1).forEach((how, i) => console.log('BESIDE', how, JSON.stringify({ most: most[i + 1], stops: all[i + 1] }))); const data = { gpu, most: most[0], median, stops: all[0] }; console.log('MEASURED the first seconds of a first tour', JSON.stringify(data));
}

async function play() {
  const laps = +flag('--laps', 2), line = +flag('--line', 0), g = await openGame({ phone, live: true, site, rewrite, over: flag('--over'), before: SENSOR }); try {
    await start(g); await pressOn(g, phone ? 'pauseTouch' : 'pauseButton').catch(() => {}); await g.run('range.setPaused(true)'); await sleep(600); await photo(g, 'play-paused');
    if (line) { await g.send('Network.enable'); await g.send('Network.setCacheDisabled', { cacheDisabled: true }); await g.send('Network.emulateNetworkConditions', { offline: false, latency: 60, downloadThroughput: line * 125000, uploadThroughput: 250000 }); }
    await pressOn(g, 'startTour');
    // Every frame is written down in the page: how long after the last one, where in the tour, and whether any ground in sight was missing.
    await g.run(`(()=>{const w=window.__tour={frames:[],from:performance.now()};let last=performance.now(),n=0;const go=(now)=>{const t=range.tour;if(t){const c=range.camera,p=range.view.picture;w.frames.push([+(now-last).toFixed(1),+t.time.toFixed(3),p.land.lacking|0,p.land.bare?1:0,t.open?1:0,+c.position.x.toFixed(2),+c.position.y.toFixed(2),+c.position.z.toFixed(2),p.land.tiles.size])}last=now;requestAnimationFrame(go)};requestAnimationFrame(go)})()`);
    const tour = await g.run('({length:range.view.tour.duration,sights:range.view.tour.sights})'), stop = Date.now() + (tour.length * laps * 1.6 + 60) * 1000, due = tour.sights.map((s, i) => ({ at: (s.from + s.to) / 2 + .3, name: `play-${String(i).padStart(2, '0')}-${slug(s.name)}`, s })); let named = 0;
    for (let t = 0; Date.now() < stop;) {
      t = await g.run('range.tour?range.tour.time:-1'); if (t < 0 || t > tour.length * laps + 3) break; const next = due.find((d) => t >= d.at && t < d.at + 3); if (next) { due.splice(due.indexOf(next), 1); const said = await g.run("document.getElementById('tourName').classList.contains('shown')&&document.getElementById('tourName').textContent"); if (said === next.s.name) named++; else console.log('said', said, 'not', next.s.name); await photo(g, next.name); } await sleep(200);
    }
    const f = (await g.run('window.__tour.frames')), flown = f.filter((r) => r[4]), held = f.length - flown.length, gaps = flown.map((r) => r[0]).slice(2).sort((a, b) => a - b), at = (k) => gaps[Math.floor(gaps.length * k)], long = flown.filter((r, i) => i > 2 && r[0] > 250).map((r) => [r[0], r[1]]), lacking = flown.filter((r) => r[2] > 0);
    writeFileSync(path.join(out, 'play.json'), JSON.stringify({ gpu: g.gpu, tour, frames: f }));
    // Between two frames the eye goes no further than its speed: a jump would be a seam.
    let jump = 0; for (let i = 1; i < flown.length; i++) { const dt = flown[i][1] - flown[i - 1][1]; if (dt > 0) jump = Math.max(jump, Math.hypot(...[5, 6, 7].map((c) => flown[i][c] - flown[i - 1][c])) / dt); }
    const during = (s) => lacking.filter((r) => { const t = r[1] % tour.length; return t > s.from + 1.5 && t < s.to - .5; }).length;
    check(`it flies ${laps} laps and goes on`, flown.at(-1)?.[1] > tour.length * laps, { gpu: g.gpu, seconds: flown.at(-1)?.[1], lap: tour.length, before: held });
    check('every place is named as it is passed', !due.length && named === tour.sights.length, { named, of: tour.sights.length }); check('no jump, the join of two laps included', jump < 330, { fastest: +jump.toFixed(1) });
    check('no stop of a quarter of a second', !long.length, { long, median: at(.5), p95: at(.95), p99: at(.99), most: gaps.at(-1) });
    const holes = flown.filter((r) => r[3]), rough = tour.sights.map((s) => [s.name, during(s)]).filter((s) => s[1]), few = rough.reduce((n, s) => n + s[1], 0);
    check('there is ground wherever there should be', !holes.length, { holes: holes.length, frames: flown.length });
    check('it is as fine as it is wanted: always but one frame in a thousand while a place is looked at, and one in a hundred on the way', few <= flown.length / 1000 && lacking.length <= flown.length / 100, { places: rough, all: lacking.length, frames: flown.length, tiles: flown.reduce((n, r) => Math.max(n, r[8]), 0), line });
    check('play: no error and no missing file', !errorsOf(g).length && !g.missing.length, { errors: errorsOf(g), missing: g.missing });
  } finally { await g.close(); }
}

async function ways() {
  const g = await openGame({ phone, live: true, site, rewrite }); try {
    await start(g); await g.run(`(()=>{const w=window.__paused=[];return 0})()`);
    const all = [['the button', true, () => pressOn(g, 'endTour')], ['anywhere', false, () => press(g, g.size.width * .5, g.size.height * .6)], ...(phone ? [] : [['Escape', true, () => key(g, 'Escape', 'Escape')], ['P', false, () => key(g, 'KeyP', 'p')]])], only = flag('--only');
    for (const [name, fight, leave] of Array.from({ length: +flag('--times', 1) }, () => all.filter(([n]) => !only || n === only)).flat()) {
      await g.run('range.setPaused(false)'); await g.run(AIRBORNE(fight)); await sleep(400); await g.run("(async()=>{const go=performance.now();while(!(range.view.whole&&range.view.picture.land.settled&&range.view.picture.rested)&&performance.now()-go<40000)await new Promise((r)=>setTimeout(r,100))})()"); if (!phone) await g.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 4, y: 4 }); await sleep(1800);
      const was = await g.run(STATE), drew = await g.run(DRAWN), before = await g.send('Page.captureScreenshot', { format: 'png' }); await pressOn(g, 'startTour'); await sleep(500);
      const on = await g.run("({on:!!range.tour,hud:getComputedStyle(document.getElementById('hud')).visibility,status:getComputedStyle(document.getElementById('status')).visibility,focus:document.activeElement?.id})"); check(`${name}: it begins, with the readouts away`, on.on && on.hud === 'hidden' && on.status === 'hidden' && on.focus === 'endTour', on); check(`${name}: the dark lifts`, await opened(g));
      await g.run('range.tour.time=230;0'); await sleep(7000); if (!phone) { await key(g, 'KeyR', 'r'); await key(g, 'KeyV', 'v'); await key(g, 'Backquote', '`'); await sleep(200); const still = await g.run('!!range.tour&&!range.input.devCamera'); check(`${name}: the flight's keys do nothing meanwhile`, still); }
      await drag(g, [[g.size.width * .5, g.size.height * .5], [g.size.width * .7, g.size.height * .4]]); await pressOn(g, 'tourOn'); await sleep(2500); check(`${name}: a drag and an arrow do not leave`, await g.run('!!range.tour'));
      await leave(); const quick = await g.run("new Promise((r)=>requestAnimationFrame(()=>requestAnimationFrame(()=>r({on:!!range.tour,paused:range.paused,hud:getComputedStyle(document.getElementById('hud')).visibility,lacking:range.view.picture.land.lacking}))))");
      check(`${name}: two frames later the pause screen stands with its ground`, !quick.on && quick.paused && quick.hud === 'visible' && !quick.lacking, quick); const now = await g.run(STATE); check(`${name}: nothing of the flight has changed`, now === was, now === was ? {} : differs(JSON.parse(was), JSON.parse(now)));
      await sleep(1200); if (!phone) await g.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 4, y: 4 }); await sleep(300); const after = await g.send('Page.captureScreenshot', { format: 'png' }); writeFileSync(path.join(out, `ways-${slug(name)}-before.png`), Buffer.from(before.data, 'base64')); writeFileSync(path.join(out, `ways-${slug(name)}-after.png`), Buffer.from(after.data, 'base64'));
      const differ = await g.run(`(async()=>{const load=async(d)=>{const i=new Image();i.src='data:image/png;base64,'+d;await i.decode();const c=document.createElement('canvas');c.width=i.width;c.height=i.height;const x=c.getContext('2d');x.drawImage(i,0,0);return x.getImageData(0,0,c.width,c.height).data};const[a,b]=await Promise.all([load(${JSON.stringify(before.data)}),load(${JSON.stringify(after.data)})]);let n=0,s=0;for(let i=0;i<a.length;i+=4){const d=Math.max(Math.abs(a[i]-b[i]),Math.abs(a[i+1]-b[i+1]),Math.abs(a[i+2]-b[i+2]));s+=d;if(d>24)n++}return{far:+(n/(a.length/4)*100).toFixed(2),mean:+(s/(a.length/4)).toFixed(2)}})()`).catch((e) => ({ skipped: String(e).slice(0, 120) }));
      check(`${name}: the paused picture is the one that was left`, differ.far < .5 && differ.mean < 1.5, differ);
      const draws = await g.run(DRAWN); check(`${name}: the same things are drawn, the scorch marks as they lay`, draws === drew, draws === drew ? { marks: JSON.parse(draws).burns.filter((b) => b[0]).length } : differs(JSON.parse(drew), JSON.parse(draws)));
    }
    // The flight goes on from there.
    const height = await g.run('range.flight.position.toArray()'); await g.run('range.setPaused(false);for(let i=0;i<60;i++)range.renderOnce(1/60);0'); const gone = await g.run('range.flight.position.toArray()'); check('the flight goes on from where it stood', Math.hypot(...gone.map((v, i) => v - height[i])) > 100 && !(await g.run('range.flight.crashed')), { height, gone });
    check('ways: no error and no missing file', !errorsOf(g).length && !g.missing.length, { errors: errorsOf(g), missing: g.missing });
  } finally { await g.close(); }
}

// The first controller of the page, as the browser would list it.
const PAD = "(()=>{const pad=window.__pad={id:'Xbox 360 Controller (STANDARD GAMEPAD)',index:0,connected:true,mapping:'standard',timestamp:0,axes:[0,0,0,0],buttons:Array.from({length:17},()=>({pressed:false,touched:false,value:0}))};window.__padThere=false;navigator.getGamepads=()=>[window.__padThere?pad:null,null,null,null];window.__reads=0;window.__button=(i,on)=>{pad.buttons[i]={get pressed(){window.__reads++;return on},touched:on,value:on?1:0}}})()";
// Three frames, which is long enough for a button to be read however slow the picture.
const DRAWN3 = 'new Promise((r)=>{let n=0;const f=()=>++n>3?r(0):requestAnimationFrame(f);f()})';
async function look() {
  const g = await openGame({ phone, live: true, site, rewrite, before: `${PAD};addEventListener('deviceorientation',(e)=>{if(e.isTrusted)e.stopImmediatePropagation()},true)` }); try {
    const { width: W, height: H } = g.size, turned = "(()=>{const t=range.tour;return t?{x:+t.look.x.toFixed(4),y:+t.look.y.toFixed(4),time:t.time,open:t.open,to:t.to,name:document.getElementById('tourName').textContent,shown:document.getElementById('tourName').classList.contains('shown'),focus:document.activeElement?.id}:null})()";
    await start(g); await g.run('range.setPaused(false)'); await g.run(AIRBORNE(false)); await sleep(500); await away(g); await g.run(RESTED); await sleep(600); const was = await g.run(STATE);
    await pressOn(g, 'startTour'); check('the dark lifts', await opened(g));
    // Every frame from here on: where the eye is, how dark it is, what ground is missing, and whether this check moved the eye itself.
    await g.run("(()=>{const w=window.__hops=[];window.__set=(t)=>{range.tour.time=t;window.__moved=true;return 0};let last=performance.now();const box=document.getElementById('tour'),go=()=>{const now=performance.now(),t=range.tour,l=range.view.picture.land,p=range.camera.position;if(t){w.push([now-last,p.x,p.y,p.z,+getComputedStyle(box,'::before').opacity,l.bare?1:0,l.lacking,t.open?1:0,t.time,now,window.__moved?1:0]);if(window.__moved&&w.length>1&&Math.hypot(p.x-w.at(-2)[1],p.z-w.at(-2)[3])>60)window.__moved=false}last=now;requestAnimationFrame(go)};requestAnimationFrame(go);return 0})()");
    const set = async (t) => { await g.run(`__set(${t})`); await sleep(2500); await g.run('window.__moved=false;0'); };
    await set('range.view.tour.sights[2].round[0]+2');
    const one = await g.run(turned); await drag(g, [[W * .4, H * .5], [W * .4 + 150, H * .5 - 60]], { up: false }); const two = await g.run(turned), gain = (phone ? .006 : .004) * await g.run('range.camera.fov') / 54;
    check('a drag turns the view as far as it does in flight, to the right and up, and the flight goes on', !!two && two.focus === one.focus && !await g.run('String(getSelection())') && Math.abs(two.x - 150 * gain) < .12 * 150 * gain && Math.abs(two.y - 60 * gain) < .2 * 60 * gain && two.time > one.time, { one, two, gain });
    await photo(g, 'look-round'); await g.until(`!range.tour||range.tour.time>${(two?.time ?? 0) + 1.6}`, 15); const held = await g.run(turned); check('held, it stays where it was turned', held?.x === two?.x && held?.time > two?.time + 1.5, held); await drag(g, [[W * .4 + 150, H * .5 - 60]], { down: false }); await sleep(500); const after = await g.run(turned); check('let go, it does not leave, and stands a moment', !!after && after.x === two?.x, after); await g.until('!range.tour||(!range.tour.look.x&&!range.tour.look.y)', 60); const back = await g.run(turned); check('and it has come back by itself', !!back && back.x === 0 && back.y === 0, back);
    // Ending over a button, or beginning on one, a drag is still a drag.
    const arrow = await middle(g, 'tourOn'), end = await middle(g, 'endTour'); await drag(g, [[W * .5, H * .5], end]); await sleep(200); await drag(g, [arrow, [W * .5, H * .4]]); await sleep(300); const still = await g.run(turned); check('a drag that ends on the way out or begins on an arrow does neither', !!still && still.to < 0, still);
    if (phone) { const touch = (type, touchPoints) => g.send('Input.dispatchTouchEvent', { type, touchPoints }), a = { x: W * .3, y: H * .5, id: 1 }, b = { x: W * .7, y: H * .4, id: 2 }; await touch('touchStart', [a]); for (let k = 0; k < 8; k++) { a.x += 8; await touch('touchMove', [a]); await sleep(16); } await touch('touchStart', [a, b]); await sleep(60); await touch('touchEnd', [a]); await sleep(150); check('a second finger that taps while the first looks round does not leave', !!await g.run(turned)); await touch('touchEnd', []); await sleep(4200); }
    if (!await g.run('!!range.tour')) throw new Error('the tour was left');
    const names = await g.run('range.view.tour.sights.map((s)=>s.name)'), here = async () => { const ok = await g.until("range.tour&&range.tour.open&&range.tour.to<0&&!range.tour.trip&&getComputedStyle(document.getElementById('tour'),'::before').opacity<.05", 15); if (!ok) console.log('not there'); await sleep(400); return g.run(turned); };
    const go = async (what, to, how) => { const t = Date.now(); await how(); await g.until(`document.getElementById('tourName').textContent===${JSON.stringify(to)}&&(range.tour.to>=0||range.tour.trip)`, 8); const now = await g.run(turned), there = await here(); check(`${what}: to ${to}`, now?.name === to && there?.name === to && there.shown, { at: now?.name, there, ms: Date.now() - t }); return now; };
    // An arrow while the view is still held turned: along the way and through the dark, it stays turned until it is let go.
    for (const [what, k] of [['along the way', 4], ['through the dark', 6]]) {
      await set(`range.view.tour.sights[${k}].at+1`); const from = [W * .3, H * .5], held = [W * .3 + 150, H * .5]; await drag(g, [from, held], { up: false }); const at = await g.run(turned);
      if (phone) { const touch = (type, touchPoints) => g.send('Input.dispatchTouchEvent', { type, touchPoints }), one = { x: held[0], y: held[1], id: 0 }, [x, y] = await middle(g, 'tourOn'); await touch('touchStart', [one, { x, y, id: 1 }]); await sleep(60); await touch('touchEnd', [{ x, y, id: 1 }]); } else await key(g, 'ArrowRight', 'ArrowRight');
      const gone = await g.until('range.tour.to>=0', 8), there = await g.until("range.tour.open&&range.tour.to<0&&getComputedStyle(document.getElementById('tour'),'::before').opacity<.05", 90), now = await g.run(turned); check(`an arrow while the view is held turned, ${what}: it stays turned`, gone && there && at.x > .3 && now.x === at.x && now.y === at.y && now.name === names[k + 1], { at, now });
      await drag(g, [held], { down: false }); check(`and let go it comes back, ${what}`, await g.until('!range.tour.look.x&&!range.tour.look.y', 60));
    }
    await set('range.view.tour.sights[4].at+1'); await go('the arrow on', names[5], () => pressOn(g, 'tourOn')); await photo(g, 'look-hop'); await go('the arrow back', names[4], () => pressOn(g, 'tourBack'));
    await set('range.view.tour.sights[4].to-4'); await go('a short way on', names[5], () => pressOn(g, 'tourOn'));
    await go('three presses together', names[8], async () => { for (let k = 0; k < 3; k++) await pressOn(g, 'tourOn'); });
    if (!phone) {
      await g.run("document.getElementById('endTour').focus({focusVisible:true});0"); const tab = []; for (let k = 0; k < 4; k++) { await key(g, 'Tab', 'Tab'); tab.push(await g.run("[document.activeElement.id,document.activeElement.matches(':focus-visible')&&parseFloat(getComputedStyle(document.activeElement).outlineWidth)>=2]")); } check('the Tab key goes to each arrow, and it is seen', ['tourBack', 'tourOn'].every((id) => tab.some((t) => t[0] === id && t[1])), tab);
      await g.run("document.getElementById('tourOn').focus({focusVisible:true});0"); await photo(g, 'look-focus', 'png'); await go('Enter on the arrow', names[9], () => key(g, 'Enter', 'Enter')); const kept = await go('the right key', names[10], () => key(g, 'ArrowRight', 'ArrowRight')); check('the focus stays on the arrow', kept?.focus === 'tourOn' && (await g.run(turned))?.focus === 'tourOn', kept); await go('the left key', names[9], () => key(g, 'ArrowLeft', 'ArrowLeft'));
    } else await set('range.view.tour.sights[9].at+1');
    const spoken = (await g.send('Accessibility.getFullAXTree')).nodes.filter((n) => n.role?.value === 'button' && !n.ignored).map((n) => n.name?.value); check('a screen reader hears the arrows by name', ['Previous place', 'Next place', 'END TOUR'].every((n) => spoken.includes(n)), spoken);
    await g.run("window.__padThere=true;dispatchEvent(new Event('gamepadconnected'));0"); await sleep(400); await push(g, 13); await sleep(300);
    await go('the pad to the right', names[10], () => push(g, 15)); await go('the pad to the left', names[9], () => push(g, 14));
    await g.run('__pad.axes[2]=1;0'); await g.until('!range.tour||range.tour.look.x>2.2', 20); const stick = await g.run(turned); check('the right stick looks round', !!stick && stick.x > 2, stick); await g.run('__pad.axes[2]=0;0'); await g.until('!range.tour||!range.tour.look.x', 60); const rest = await g.run(turned); check('and let go it comes back', !!rest && rest.x === 0, rest);
    const rows = await g.run('window.__hops'), jumps = [], openings = []; let bare = 0, dark = 0;
    for (let i = 1; i < rows.length; i++) { const p = rows[i - 1], r = rows[i], far = Math.hypot(r[1] - p[1], r[2] - p[2], r[3] - p[3]); if (far > 60 + r[0] * .5 && !r[10]) { if (r[4] < .97) jumps.push([Math.round(far), p[4], r[4], Math.round(r[0])]); else dark++; } if (r[4] < .9 && r[5]) bare++;
      if (r[7] && !p[7]) { let k = i; while (k > 1 && !rows[k - 1][7]) k--; openings.push([Math.round(r[9] - rows[k][9]), r[6]]); } }
    check('the eye is seen to jump nowhere', !jumps.length && dark >= (phone ? 3 : 5), { jumps, inTheDark: dark, frames: rows.length }); check('no bare ground is seen, and a place is opened on once its ground has come', !bare && openings.length >= 4 && openings.every(([ms, lacking]) => !lacking || ms > 3700), { bare, openings });
    await push(g, 1); await g.until('!range.tour', 5); await sleep(900); check('the controller’s back button leaves', !(await g.run('!!range.tour'))); await g.run('window.__padThere=false;0'); await g.run(RESTED); const now = await g.run(STATE), plain = (s) => { const o = JSON.parse(s); delete o.status; return JSON.stringify(o); }; check('nothing of the flight has changed', plain(now) === plain(was), differs(JSON.parse(was), JSON.parse(now)));
    check('look: no error and no missing file', !errorsOf(g).length && !g.missing.length, { errors: errorsOf(g), missing: g.missing });
  } finally { await g.close(); }
}

// Low over the range, a few bursts on the land in view.
const SCORCHED = `(()=>{const r=range,f=r.flight,e=r.effects;f.position.set(-1000,90,-3350);f.velocity.set(0,0,-150);f.attitude.identity();f.gear=false;f.gearPosition=0;f.throttle=f.spool=.8;f.airborneTime=30;for(const t of r.targets.slice(0,4))e.destroyTarget(t);for(let i=0;i<40;i++)r.renderOnce(1/60);r.setPaused(true);return r.paused})()`;
const down = (g, code, more = {}) => g.run(`document.activeElement.dispatchEvent(new KeyboardEvent('keydown',{code:'${code}',key:'${code}',bubbles:true,cancelable:true,...${JSON.stringify(more)}}))`);
async function odd() {
  // The tilt sensor of the machine that runs this is kept from the page, or it would say which way up the phone is.
  const g = await openGame({ phone, live: true, site, rewrite, before: "addEventListener('deviceorientation',(e)=>{if(e.isTrusted)e.stopImmediatePropagation()},true)" }); try {
    await start(g); await g.run('range.setPaused(false)'); await g.run(SCORCHED); await sleep(500); await away(g); await g.run(RESTED); await g.run('for(let i=0;i<240;i++)range.renderOnce(0);0'); await sleep(1500);
    const was = await g.run(STATE), drew = await g.run(DRAWN); check('there are scorch marks to lose', JSON.parse(drew).burns.some((b) => b[0]), JSON.parse(drew).burns);
    const same = async (name, wait = 900) => { await away(g); await sleep(wait); await g.run(RESTED); const now = await g.run(STATE), draws = await g.run(DRAWN), left = await g.run("({tour:!!range.tour,box:document.getElementById('tour').className,touring:document.body.classList.contains('touring')})"); check(`${name}: found again as it was left`, now === was && draws === drew && !left.tour && left.box === 'hidden' && !left.touring, { ...differs(JSON.parse(was), JSON.parse(now)), ...differs(JSON.parse(drew), JSON.parse(draws)), ...left }); };
    const on = async (seconds = 150) => { await pressOn(g, 'startTour'); const ok = await opened(g); if (!ok) throw new Error('the tour did not open'); await g.run(`range.tour.time=${seconds};0`); await sleep(2500); };
    const [x, y] = [g.size.width / 2, g.size.height / 2];
    await on(); await pressOn(g, 'endTour'); await same('beside scorched ground');
    await pressOn(g, 'startTour'); await sleep(450); await pressOn(g, 'endTour'); await same('ended in the dark');
    await twice(g, await middle(g, 'startTour'), [x, y]); check('a second press straight after the first does not end it', await g.run('!!range.tour')); await opened(g); await Promise.all([press(g, x, y), sleep(130).then(() => press(g, x, y))]); await same('ended by a double press');
    for (let i = 0; i < 3; i++) { await on(100 + i * 90); await press(g, x, y); await sleep(700); } await same('three tours one after another');
    await on(); await pressOn(g, 'tourOn'); await sleep(520); await pressOn(g, 'endTour'); await same('left in the dark between two places');
    await on(); await drag(g, [[x, y], [x + 120, y - 40]], { up: false }); await g.run('range.endTour();0'); await sleep(300); await drag(g, [[x + 120, y - 40]], { down: false }); await same('ended under a finger that was looking round');
    if (!phone) {
      await on(); for (const [code, more] of [['KeyR', { ctrlKey: true }], ['KeyR', { metaKey: true }], ['KeyP', { altKey: true }], ['KeyP', { ctrlKey: true }], ['Backquote', { metaKey: true }], ['Backquote', { altKey: true }], ['KeyP', { repeat: true }], ['Escape', { repeat: true }]]) await down(g, code, more);
      check('no key with Ctrl, Alt or Cmd, and none held down, gets through or ends it', await g.run('!!range.tour&&range.paused&&!range.input.devCamera')); await down(g, 'Escape'); await same('after those keys');
    }
    await on(); await g.run("(()=>{const set=(v)=>{Object.defineProperty(document,'hidden',{configurable:true,get:()=>v});Object.defineProperty(document,'visibilityState',{configurable:true,get:()=>v?'hidden':'visible'});document.dispatchEvent(new Event('visibilitychange'))};set(true);window.__show=()=>{set(false);delete document.hidden;delete document.visibilityState};return 0})()"); await sleep(1500); await g.run('window.__show();0'); await sleep(600);
    check('a page hidden and shown goes on with it, the screen kept awake', await g.run(`!!range.tour&&${phone ? 'range.touch.wakeWanted===true' : 'true'}`)); await press(g, x, y); await same('after a hidden page');
    const turn = (w, h, a) => g.send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: g.size.dsf, mobile: phone, ...(phone ? { screenOrientation: { type: a ? 'landscapePrimary' : 'portraitPrimary', angle: a } } : {}) });
    // A phone's picture turns itself against the page and stays as wide as it was; a window made tall is drawn tall.
    await on(); await turn(g.size.height, g.size.width, 0); await sleep(1500); const upright = await g.run('({w:innerWidth,aspect:range.camera.aspect,turn:+(document.documentElement.dataset.turn||0),paused:range.paused})'); await photo(g, 'odd-upright'); const to = phone ? [0, 100] : [100, 0], from = [g.size.height * .5, g.size.width * .4]; await drag(g, [from, from.map((v, i) => v + to[i])], { up: false }); const sideways = await g.run('({x:range.tour.look.x,y:range.tour.look.y})'); await drag(g, [from.map((v, i) => v + to[i])], { down: false }); check('in a turned page a drag to the right of the picture looks to the right', sideways.x > .1 && Math.abs(sideways.y) < .1 * sideways.x, sideways); await turn(g.size.width, g.size.height, 90); await sleep(1500);
    check('a turned screen is filled and the tour goes on', Math.abs(upright.aspect - (phone ? g.size.width / g.size.height : g.size.height / g.size.width)) < .02 && upright.turn === (phone ? 90 : 0) && upright.paused && await g.run("!!range.tour&&+(document.documentElement.dataset.turn||0)===0"), upright); await pressOn(g, 'endTour'); await same('after a turned screen');
    await on(); await g.run("(()=>{const s=range.sizes;s.at=s.list.length-1;s.failed.fill(2);return s.size})()"); await sleep(600); await pressOn(g, 'endTour'); await same('after a smaller drawing size'); const size = await g.run('({at:range.sizes.at,failed:[...range.sizes.failed]})'); check('the size and what was tried in the tour are not kept', !size.at && !size.failed.some(Boolean), size);
    const kept = await g.run('({made:range.view.picture.land.group.children.length,tiles:range.view.picture.land.tiles.size,keep:range.view.picture.land.keep})'); check('the ground held for it has been given back', kept.made < Math.max(kept.keep, kept.tiles) + 30, kept);
    await on(); await g.run("(()=>{const x=range.renderer.getContext().getExtension('WEBGL_lose_context');window.__lose=x;x.loseContext();return 0})()"); await sleep(1200); check('a lost picture ends it', await g.run('!range.tour&&range.paused')); await g.run('window.__lose.restoreContext();0');
    await g.until("/^PAUSED/.test(document.getElementById('status').innerText)", 60); await sleep(2500); await same('after a lost picture', 2500);
    const errors = errorsOf(g).filter((l) => !/context/i.test(l)); check('odd: no error and no missing file', !errors.length && !g.missing.length, { errors, missing: g.missing });
  } finally { await g.close(); }
}

// ---- from the first screen, with no flight begun.
// What a page would ask a phone or a browser for is counted here, and a screen that is kept awake is written down.
const ASKED = "(()=>{const a=window.__asked={tilt:0,lock:0,full:0,awake:0};if(window.DeviceOrientationEvent)DeviceOrientationEvent.requestPermission=()=>{a.tilt++;return Promise.resolve('granted')};const lock=Element.prototype.requestPointerLock;Element.prototype.requestPointerLock=function(...v){a.lock++;return lock.apply(this,v)};Element.prototype.requestFullscreen=function(){a.full++;return Promise.reject(new Error('no'))};Object.defineProperty(navigator,'wakeLock',{configurable:true,value:{request:async()=>{const l=new EventTarget();a.awake++;l.release=async()=>{if(!l.gone){l.gone=true;a.awake--}};return l}}})})()";
// Under a mouse a button stands a pixel higher, which is not its place; a finger leaves nothing over it.
const MENU_BOXES = `()=>Object.fromEntries([...document.querySelectorAll('#intro h1,#start,#menuTour,#intro .switch,#intro small,#credits')].filter((e)=>e.getClientRects().length).map((e)=>{const at=e.style.cssText;if(!${phone})e.style.cssText+=';transform:none;transition:none';const b=e.getBoundingClientRect();e.style.cssText=at;return[/^intro(Pad|Keys|Touch)$/.test(e.id)?'says':e.id||e.tagName,[b.left,b.top,b.right,b.bottom].map((v)=>+v.toFixed(1))]}))`;
// All that must be as it was once the tour is over: the flight that has not begun, the first screen, and what was asked for.
const MENU = `(()=>{const o=JSON.parse(${STATE}),t=range.touch,{tilt,lock,full}=window.__asked;o.panel=(${MENU_BOXES})();o.there=['intro','veil'].map((id)=>{const e=document.getElementById(id);return[e.className,getComputedStyle(e).visibility,getComputedStyle(e).opacity,e.inert]});o.asked={tilt,lock,full};o.away=['hud','buttons','touch','help'].map((id)=>document.getElementById(id).classList.contains('hidden'));o.held=t?[t.active,!!t.frame,t.sensors,range.input.virtualLock]:null;o.body=[...document.body.classList].filter((c)=>c!=='pad').sort();return JSON.stringify(o)})()`;
// What is heard: the engine's tone and the air, and what lets both through.
const HEARD = "(()=>{const a=range.audio;return a.context?{tone:Math.round(a.engine.frequency.value),engine:+a.engineGain.gain.value.toFixed(5),air:+a.noiseGain.gain.value.toFixed(5),all:+a.master.gain.value.toFixed(4),gun:!!a.gunActive,running:a.context.state==='running',at:a.context.currentTime}:null})()";
// Once the sound has had so long, by its own clock, to come to what it was told.
const heardIn = async (g, seconds) => { const was = await g.run(HEARD); if (was) await g.until(`range.audio.context.currentTime>${was.at + seconds}`, 20); return g.run(HEARD); };
const focused = 'document.activeElement?.id';
// A button is down until the game has read it, and the one before it has been read as up. It is let go at once, so that what it did can still be seen being done.
const push = async (g, i) => {
  await g.until('window.__up===undefined||window.__reads>window.__up+2', 20); const n = await g.run(`(()=>{const n=window.__reads;__button(${i},true);return n})()`);
  await g.until(`window.__reads>${n}`, 20); await g.run(`(()=>{__button(${i},false);window.__up=window.__reads;return 0})()`);
};
const toTour = async (g, name) => { const ok = await opened(g); check(`${name}: the dark lifts`, ok); if (!ok) throw new Error('the tour did not open'); };
const closed = "document.getElementById('tour').className==='hidden'";
// The page's own loop is stopped, so that every frame from here on is asked for.
const FROZEN = '(()=>{window.requestAnimationFrame=()=>0;return new Promise((r)=>setTimeout(r,400))})()';

// A flight from its first moment and four seconds on, so that two of them are the same steps.
async function begun(g) {
  await g.run(FROZEN); await pressOn(g, 'start'); await g.until('range.input.running', 20);
  const read = `(()=>{const o=JSON.parse(${STATE}),t=range.touch,r=range;o.clock=[r.engagement.elapsed,r.flight.airborneTime];o.tilt=t?[t.active,t.frame,t.roll,t.pitch,t.throttle]:null;return JSON.stringify(o,(k,v)=>typeof v==='number'?+v.toFixed(6):v)})()`, all = [await g.run(read)];
  if (phone) await g.run('range.touch.simulate(4,-52);range.touch.simulate(6,-50);0');
  for (const n of [1, 30, 90, 120]) { await g.run(`for(let i=0;i<${n};i++)range.renderOnce(1/60);0`); all.push(await g.run(read)); } return all;
}

// With less movement asked for, a place near enough to be flown to is gone to through the dark as well.
async function calm() {
  const g = await openGame({ phone, live: true, site, rewrite, before: SENSOR, first: ({ send }) => send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] }) }); try {
    await start(g); await g.run('range.setPaused(true)'); await sleep(600); await pressOn(g, 'startTour'); check('with less movement asked for: the dark lifts', await opened(g) && await g.run("matchMedia('(prefers-reduced-motion: reduce)').matches"));
    const near = await g.run('(()=>{const t=range.view.tour,s=t.sights[4];range.tour.time=s.at+1;return{from:s.name,to:t.sights[5].name,flown:!!t.trip(s.at+1,5)}})()'); check('the next place is one that would be flown to', near.flown, near); await sleep(1500);
    await g.run("(()=>{const w=window.__calm=[];const box=document.getElementById('tour'),go=()=>{const t=range.tour,p=range.camera.position;if(t)w.push([p.x,p.y,p.z,+getComputedStyle(box,'::before').opacity,t.trip?1:0,t.time]);requestAnimationFrame(go)};requestAnimationFrame(go);return 0})()");
    await pressOn(g, 'tourOn'); await g.until('range.tour.to>=0', 8); const there = await g.until("range.tour.open&&range.tour.to<0&&!range.tour.trip&&getComputedStyle(document.getElementById('tour'),'::before').opacity<.05", 90), rows = await g.run('window.__calm'), name = await g.run("document.getElementById('tourName').textContent");
    const seen = rows.map((r, i) => (i ? [Math.hypot(...[0, 1, 2].map((c) => r[c] - rows[i - 1][c])), r[3]] : [0, 1])).filter(([far, dark]) => far > 60 && dark < .97), flown = rows.filter((r) => r[4]).length, dark = Math.max(...rows.map((r) => r[3]));
    check('with less movement asked for an arrow goes through the dark and flies nowhere', there && name === near.to && !flown && dark > .97 && !seen.length, { name, flown, dark, seen }); check('calm: no error and no missing file', !errorsOf(g).length && !g.missing.length, { errors: errorsOf(g), missing: g.missing });
  } finally { await g.close(); }
}

// From ENTER on, before a mouse has taken hold of the view, the aircraft stands and is heard faintly; a phone's is under way at once. A tour before it changes neither, nor does a flight.
async function sound() {
  const all = [];
  for (const tours of [false, true]) { const g = await openGame({ phone, live: true, site, rewrite, before: `${SENSOR};${ASKED}` }); try {
    for (const time of ['the first', 'the second']) {
      const name = `${time} flight ${tours ? 'after a tour' : 'with no tour'}`; if (tours) { await pressOn(g, 'menuTour'); await toTour(g, name); await pressOn(g, 'endTour'); await g.until(closed, 10); }
      await pressOn(g, 'start'); await g.until('range.input.running', 20); const h = await heardIn(g, 2.5), on = await g.run('({paused:range.paused,lock:!!document.pointerLockElement})'), near = (v, to) => Math.abs(v - to) < to * .1; all.push(h);
      check(`${name}: the aircraft is heard from ENTER on`, !!h && h.running && h.all > .45 && !on.paused && (phone ? h.engine > .01 && h.air > .035 : !on.lock && near(h.engine, .005) && near(h.air, .03) && near(h.tone, 440)), { ...h, ...on });
      await g.run('range.setPaused(true)'); await g.until("document.getElementById('returnMenu')", 10); const quiet = await heardIn(g, 2.5); check(`${name}: and paused it is silent`, quiet?.engine < 1e-4 && quiet?.air < 1e-4, quiet); await sleep(600); await pressOn(g, 'returnMenu'); await g.until('!range.input.running', 10); await sleep(500);
    }
    check(`sound${tours ? ', with tours' : ''}: no error and no missing file`, !errorsOf(g).length && !g.missing.length, { errors: errorsOf(g), missing: g.missing });
  } finally { await g.close(); } }
  check('and all four are heard alike', all.length === 4 && all.every((h) => h && ['tone', 'engine', 'air', 'all'].every((k) => Math.abs(h[k] - all[0][k]) <= all[0][k] * .1)), all);
}

async function menuWays() {
  let plain = null; const open = () => openGame({ phone, live: true, site, rewrite, before: `${PAD};${SENSOR};${ASKED}` });
  { const g = await open(); try { await g.run(RESTED); plain = await begun(g); } finally { await g.close(); } }
  const g = await open(); try {
    await away(g); await g.run(RESTED); await sleep(1500);
    let was = await g.run(MENU); const drew = await g.run(DRAWN), before = await g.send('Page.captureScreenshot', { format: 'png' }), lit = await g.run("[document.getElementById('start').disabled,document.getElementById('menuTour').disabled]"); check('from the first screen: the tour’s button is lit with ENTER', !lit[0] && !lit[1], lit);
    const pressed = () => pressOn(g, 'menuTour'), byKey = async (code, k) => { await g.run("document.getElementById('start').focus({focusVisible:true});0"); await key(g, 'Tab', 'Tab'); const on = await g.run(focused); check('the Tab key goes from ENTER to the tour’s button', on === 'menuTour', on); await key(g, code, k); };
    const pad = async () => { await g.run("window.__padThere=true;dispatchEvent(new Event('gamepadconnected'));0"); await g.run(DRAWN3); await push(g, 3); await g.run("document.getElementById('start').focus();0"); await push(g, 15); const on = await g.run(focused); check('the controller goes from ENTER to the tour’s button', on === 'menuTour', on); /* the line under them is the controller's now */ was = JSON.stringify({ ...JSON.parse(was), panel: await g.run(`(${MENU_BOXES})()`) }); await push(g, 0); };
    const all = [['a press, and END TOUR', pressed, () => pressOn(g, 'endTour')], ['a press, and a press anywhere', pressed, () => press(g, g.size.width * .1, g.size.height * .42)], ...(phone ? [] : [['Enter, and Escape', () => byKey('Enter', 'Enter'), () => key(g, 'Escape', 'Escape')], ['Space, and P', () => byKey('Space', ' '), () => key(g, 'KeyP', 'p')]]), ['the controller, and its back button', pad, () => push(g, 1)]];
    for (const [name, go, leave] of all) {
      await go(); await g.until('!!range.tour||range.input.running', 6);
      const on = await g.run(`({on:!!range.tour,running:range.input.running,paused:range.paused,focus:${focused},seen:['intro','veil','hud','touch','buttons'].filter((id)=>{const e=document.getElementById(id);return e.getClientRects().length&&getComputedStyle(e).visibility!=='hidden'}),asked:{...__asked},lock:!!document.pointerLockElement})`);
      check(`${name}: it begins with no flight begun, and the first screen away`, on.on && !on.running && !on.paused && !on.seen.length && on.focus === 'endTour', on); check(`${name}: no tilt, no pointer and no full screen is asked for`, !on.asked.tilt && !on.asked.lock && !on.asked.full && !on.lock, on.asked);
      if (!on.on) throw new Error('no tour began'); await toTour(g, name);
      const h = await heardIn(g, 1.5); check(`${name}: the air is heard and no engine`, !!h && h.running && h.engine < 1e-4 && h.air > .04 && h.all > .4 && !h.gun, h); if (phone) check(`${name}: the screen is kept awake`, await g.run('__asked.awake') === 1, await g.run('__asked.awake'));
      await g.run('range.tour.time=230;0'); await g.until('!range.tour||range.tour.time>234', 40); await leave();
      await g.until('!range.tour', 6); const quick = await g.run(`new Promise((r)=>requestAnimationFrame(()=>requestAnimationFrame(()=>r({on:!!range.tour,running:range.input.running,intro:getComputedStyle(document.getElementById('intro')).visibility,focus:${focused},lacking:range.view.picture.land.lacking}))))`); check(`${name}: two frames later the first screen stands with its ground, the focus on the button`, !quick.on && !quick.running && quick.intro === 'visible' && quick.focus === 'menuTour' && !quick.lacking, quick);
      const end = await heardIn(g, 2.5); check(`${name}: nothing sounds there`, !!end && end.engine < 1e-4 && end.air < 1e-4 && !end.gun, end); if (phone) check(`${name}: and the screen may sleep again`, await g.run('__asked.awake') === 0, await g.run('__asked.awake'));
      await away(g); await g.run(RESTED); await g.until(closed, 10); const now = await g.run(MENU), draws = await g.run(DRAWN); check(`${name}: the first screen, and all of the flight not begun, are as they were`, now === was && draws === drew, { ...differs(JSON.parse(was), JSON.parse(now)), ...differs(JSON.parse(drew), JSON.parse(draws)) });
      if (name === all[0][0]) { await sleep(600); const after = await g.send('Page.captureScreenshot', { format: 'png' }); writeFileSync(path.join(out, 'menu-before.png'), Buffer.from(before.data, 'base64')); writeFileSync(path.join(out, 'menu-after.png'), Buffer.from(after.data, 'base64')); }
    }
    await g.run('window.__padThere=false;document.activeElement.blur();0'); await sleep(300);
    // ENTER in the very moment the tour is left, before another picture is drawn: the move to the aircraft sets out from the first screen's view all the same.
    await pressOn(g, 'menuTour'); await toTour(g, 'and once more'); await g.run('range.tour.time=120;0'); await g.until('!range.tour||range.tour.time>121', 20); await g.run(FROZEN); await g.run("range.endTour();document.getElementById('tour').className='hidden';0");
    const after = await begun(g); check('a flight begun after it is the one begun without it: place, clock, stores, camera and tilt', after.length === plain.length && after.every((s, i) => s === plain[i]), after.map((s, i) => (s === plain[i] ? 'the same' : differs(JSON.parse(plain[i]), JSON.parse(s)))));
    check('ways from the first screen: no error and no missing file', !errorsOf(g).length && !g.missing.length, { errors: errorsOf(g), missing: g.missing });
  } finally { await g.close(); }
}

async function menuOdd() {
  const g = await openGame({ phone, live: true, site, rewrite, before: `${PAD};${SENSOR};${ASKED}` }); try {
    await away(g); await g.run(RESTED); await sleep(1500); let was = await g.run(MENU), drew = await g.run(DRAWN); const [x, y] = [g.size.width / 2, g.size.height / 2];
    const same = async (name) => { await away(g); await g.until(closed, 10); await g.run(RESTED); const now = await g.run(MENU), draws = await g.run(DRAWN), left = await g.run(`({tour:!!range.tour,touring:document.body.classList.contains('touring'),focus:${focused}})`); check(`from the first screen, ${name}: it is as it was`, now === was && draws === drew && !left.tour && !left.touring && left.focus === 'menuTour', { ...differs(JSON.parse(was), JSON.parse(now)), ...differs(JSON.parse(drew), JSON.parse(draws)), ...left }); };
    const on = async (seconds = 150) => { await pressOn(g, 'menuTour'); await toTour(g, 'from the first screen'); await g.run(`range.tour.time=${seconds};0`); await g.until(`!range.tour||range.tour.time>${seconds + 1.5}`, 30); };
    await pressOn(g, 'menuTour'); await sleep(450); await pressOn(g, 'endTour'); await same('ended in the dark');
    await twice(g, await middle(g, 'menuTour'), await middle(g, 'menuTour')); check('a second press straight after the first does not end it', await g.run('!!range.tour')); await opened(g); await Promise.all([press(g, x, y), sleep(130).then(() => press(g, x, y))]); await same('ended by a double press');
    const where = await middle(g, 'start'); await on(); await g.run("(()=>{const t=window.__downs=[];addEventListener('pointerdown',(e)=>t.push(Math.round(e.timeStamp)),true);return 0})()"); await twice(g, where, where); await g.until('window.__downs.length>1', 10); const downs = await g.run('window.__downs'); check('the second of two presses where ENTER is begins no flight', downs.length > 1 && await g.until(closed, 10) && !await g.run('range.input.running'), { apart: downs[1] - downs[0] }); if (await g.run('range.input.running')) throw new Error('a flight began'); await same('left by two presses where ENTER is');
    for (let i = 0; i < 3; i++) { await on(100 + i * 90); await press(g, x, y); await g.until(closed, 10); } await same('three tours one after another');
    if (!phone) {
      const say = (type, more = {}) => g.send('Input.dispatchKeyEvent', { type, code: 'Enter', key: 'Enter', windowsVirtualKeyCode: 13, ...(type === 'keyDown' ? { text: String.fromCharCode(13) } : {}), ...more });
      await g.run("document.getElementById('menuTour').focus();0"); await say('keyDown'); for (let k = 0; k < 4; k++) { await sleep(150); await say('keyDown', { autoRepeat: true }); } await say('keyUp'); check('Enter held down on the button opens it and does not end it, and no flight begins', await g.run('!!range.tour&&!range.input.running')); await toTour(g, 'Enter held');
      await say('keyDown'); for (let k = 0; k < 4; k++) { await sleep(150); await say('keyDown', { autoRepeat: true }); } const open = await g.run('!!range.tour'); await say('keyUp'); check('and held down on END TOUR it ends it and does not open it again', !open); if (open) await g.run('range.endTour();0'); await same('after a key held down');
      await on(); await key(g, 'KeyM', 'm'); const quiet = await heardIn(g, .6); await key(g, 'KeyM', 'm'); const loud = await heardIn(g, .6); check('the sound’s key answers in it', quiet?.all < .01 && loud?.all > .45, { quiet, loud }); await key(g, 'KeyM', 'm'); await key(g, 'Escape', 'Escape'); await same('after the sound’s key');
      await on(); const still = await heardIn(g, .6); check('muted it stays muted at the next', still?.all < .01, still); await key(g, 'KeyM', 'm'); await key(g, 'Escape', 'Escape'); await same('and heard again');
    }
    await on(); await g.run("(()=>{const set=(v)=>{Object.defineProperty(document,'hidden',{configurable:true,get:()=>v});Object.defineProperty(document,'visibilityState',{configurable:true,get:()=>v?'hidden':'visible'});document.dispatchEvent(new Event('visibilitychange'))};set(true);window.__show=()=>{set(false);delete document.hidden;delete document.visibilityState};return 0})()"); await sleep(1500); const gone = await g.run('({awake:__asked.awake,sound:range.audio.context.state})'); await g.run('window.__show();0'); await g.until("range.audio.context.state==='running'", 5); await sleep(300); const shown = await g.run('({tour:!!range.tour,running:range.input.running,awake:__asked.awake,sound:range.audio.context.state})');
    check('a page hidden and shown goes on with it, its sound back and the screen kept awake', gone.sound === 'suspended' && shown.tour && !shown.running && shown.sound === 'running' && (!phone || (!gone.awake && shown.awake === 1)), { gone, shown }); await press(g, x, y); await same('after a hidden page');
    const turn = (w, h, a) => g.send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: g.size.dsf, mobile: phone, ...(phone ? { screenOrientation: { type: a ? 'landscapePrimary' : 'portraitPrimary', angle: a } } : {}) });
    await on(); await turn(g.size.height, g.size.width, 0); await sleep(1500); const upright = await g.run('({aspect:range.camera.aspect,turn:+(document.documentElement.dataset.turn||0),tour:!!range.tour})'); await photo(g, 'menu-upright'); await pressOn(g, 'endTour'); await g.until(closed, 10); await sleep(500); const menu = await g.run(`({turn:+(document.documentElement.dataset.turn||0),running:range.input.running,off:Object.entries((${MENU_BOXES})()).filter(([,b])=>b[0]<0||b[1]<0||b[2]>innerWidth||b[3]>innerHeight).map(([n])=>n)})`); await photo(g, 'menu-upright-after'); await turn(g.size.width, g.size.height, 90); await sleep(1500);
    check('the tour goes on in a turned page, and the first screen stands in one', upright.tour && upright.turn === (phone ? 90 : 0) && !menu.running && !menu.off.length, { upright, menu }); await same('after a turned screen');
    await on(); await g.run('(()=>{const s=range.sizes;s.at=s.list.length-1;s.failed.fill(2);return s.size})()'); await sleep(600); await pressOn(g, 'endTour'); await same('after a smaller drawing size');
    await on(); await g.run("(()=>{const x=range.renderer.getContext().getExtension('WEBGL_lose_context');window.__lose=x;x.loseContext();return 0})()"); await sleep(1200); check('a lost picture ends it, and no flight has begun', await g.run('!range.tour&&!range.input.running&&!range.paused')); await g.run('window.__lose.restoreContext();0');
    await g.until("!range.contextLost&&document.getElementById('status').innerText===''", 60); await g.run("document.getElementById('menuTour').focus();0"); await sleep(1500); await same('after a lost picture');
    // Another level is another load of the page: with a tour before it and one after, and a flight from there.
    const other = !phone; await g.run(`setTimeout(()=>range.setLevel('${other ? 'phone' : 'desktop'}'),0);0`); check('the level changes after a tour', await g.until(`window.range?.view?.mobile===${other}&&${READY}`, 240)); await sleep(1500); await g.run(RESTED); was = await g.run(MENU); drew = await g.run(DRAWN); await on(); await photo(g, 'menu-other-level'); await pressOn(g, 'endTour'); await same('at the other level');
    await pressOn(g, 'start'); check('and ENTER flies', await g.until('range.input.running&&!range.tour', 10));
    // Muted in a flight and back at the first screen, the tour is silent.
    await g.run("document.getElementById('sound').click();range.setPaused(true);0"); await sleep(400); await pressOn(g, 'returnMenu'); await g.until('!range.input.running', 10); await sleep(500); await pressOn(g, 'menuTour'); await toTour(g, 'after a muted flight'); const muted = await heardIn(g, 1); check('after a flight that was muted it is silent', !!muted && muted.all < .01, muted); await pressOn(g, 'endTour'); await g.until('!range.tour', 5); const end = await g.run(`({focus:${focused},running:range.input.running})`); check('and it comes back to the first screen', end.focus === 'menuTour' && !end.running, end);
    const errors = errorsOf(g).filter((l) => !/context/i.test(l)); check('odd from the first screen: no error and no missing file', !errors.length && !g.missing.length, { errors, missing: g.missing });
  } finally { await g.close(); }
}

// The first tour in a new browser, from the pause screen and from the first screen by turns.
async function both() {
  const seen = { startTour: [], menuTour: [] }; let gpu;
  for (let n = 0; n < 6; n++) { const id = n % 2 ? 'menuTour' : 'startTour', g = await openGame({ phone, live: true, site, rewrite, before: `${SENSOR};${ASKED}` }); try {
    gpu = g.gpu; if (id === 'startTour') { await start(g); await g.run('range.setPaused(true)'); await sleep(900); }
    await g.run("(()=>{const w=window.__first=[];let last=performance.now();const box=document.getElementById('tour'),go=()=>{const now=performance.now(),l=range.view.picture.land;if(range.tour)w.push([Math.round(now-last),+range.tour.time.toFixed(2),l.lacking|0,l.bare?1:0,+getComputedStyle(box,'::before').opacity,Math.round(now)]);last=now;requestAnimationFrame(go)};requestAnimationFrame(go);return 0})()");
    await pressOn(g, id); await g.until('range.tour?.time>2.5', 40); if (n < 2) await photo(g, `both-${id}`); const f = await g.run('window.__first'), lit = f.filter((r) => r[1] > 0), k = f.findIndex((r) => r[1] > 0);
    seen[id].push({ dark: f[k][5] - f[0][5], bare: lit.filter((r) => r[3]).length, lacking: lit.filter((r) => r[2]).length, first: f[k][2], most: Math.max(...f.slice(1).map((r) => r[0])) });
  } finally { await g.close(); } }
  const most = (id) => Math.max(...seen[id].map((s) => s.most)), middleOf = (id) => seen[id].map((s) => s.most).sort((a, b) => a - b)[1];
  check('from the first screen no bare ground is seen', seen.menuTour.every((s) => !s.bare && (!s.first || s.dark > 3700)), { gpu, ...seen }); check('and no stop is longer than from the pause screen', middleOf('menuTour') <= most('startTour') * 1.1 + 17, { menu: middleOf('menuTour'), paused: most('startTour') });
}

const SCREENS = phone ? { home: [852, 393, 59, 21], tall: [932, 430, 59, 21], small: [667, 375, 0, 0], bars: [734, 286, 59, 21], low: [700, 256, 59, 21] } : { wide: [1920, 1080, 0, 0], narrow: [1280, 720, 0, 0] };
async function shapes() {
  for (const [name, [width, height, side, below]] of Object.entries(SCREENS)) {
    const g = await openGame({ phone, live: true, site, size: { width, height, dsf: phone ? 2 : 1 }, rewrite, before: SENSOR, first: ({ send }) => (phone ? send('Emulation.setSafeAreaInsetsOverride', { insets: { top: 0, left: side, right: side, bottom: below } }) : null) }); try {
      // The first screen: the tour's button beside ENTER, nothing else where it was not before, and nothing over anything.
      const menu = await g.run(`(${MENU_BOXES})()`), without = await g.run(`(()=>{const e=document.getElementById('menuTour');if(e)e.style.display='none';const o=(${MENU_BOXES})();if(e)e.style.display='';return o})()`); await photo(g, `shape-${name}-menu`, 'png');
      const pairs = Object.entries(menu), across = pairs.flatMap(([n, a], i) => pairs.slice(i + 1).filter(([, b]) => Math.min(a[2], b[2]) - Math.max(a[0], b[0]) > 1 && Math.min(a[3], b[3]) - Math.max(a[1], b[1]) > 1).map(([m]) => `${n} over ${m}`)), { menuTour: tourBox, ...others } = menu;
      check(`${name}: the first screen has the tour beside ENTER, large enough and clear of the edges`, !!tourBox && tourBox[3] - tourBox[1] >= 44 && tourBox[0] > menu.start[2] && Math.abs((tourBox[1] + tourBox[3]) - (menu.start[1] + menu.start[3])) <= 2 && tourBox[2] - tourBox[0] < menu.start[2] - menu.start[0] && !across.length && pairs.every(([, b]) => b[0] >= side && b[1] >= 0 && b[2] <= width - side && b[3] <= height - below), { across, menu });
      check(`${name}: and nothing else there stands elsewhere for it`, JSON.stringify(others) === JSON.stringify(without), { others, without });
      await start(g); await g.run('range.setPaused(true)'); await sleep(700); await photo(g, `shape-${name}-paused`, 'png');
      const box = "(e)=>{const b=e.getBoundingClientRect();return[b.left,b.top,b.right,b.bottom].map(Math.round)}", row = await g.run(`(()=>{const box=${box},o={};for(const e of document.querySelectorAll('#status .key'))o[e.id]=box(e);for(const n of ['quadrant','seekerButton','bombButton','gunButton','settings','telemetry','systems','flightstate','soundTouch','recentre','brand']){const e=document.getElementById(n),b=e.getBoundingClientRect();if(b.width&&getComputedStyle(e).visibility!=='hidden')o[n]=box(e)}return o})()`);
      const list = Object.entries(row), over = []; list.forEach(([n, a], i) => list.slice(i + 1).forEach(([m, b]) => { if (Math.min(a[2], b[2]) - Math.max(a[0], b[0]) > 1 && Math.min(a[3], b[3]) - Math.max(a[1], b[1]) > 1) over.push(`${n} over ${m}`); }));
      check(`${name}: three buttons in one row, over nothing else`, ['resume', 'startTour', 'returnMenu'].every((n) => row[n] && row[n][3] - row[n][1] >= 44) && Math.abs(row.resume[1] - row.returnMenu[1]) < 8 && !over.length, { over, row });
      await pressOn(g, 'startTour'); await opened(g); await g.run('range.tour.time=(range.view.tour.sights[2].from+range.view.tour.sights[2].to)/2;0'); await sleep(6000); await g.until("document.getElementById('tourName').classList.contains('shown')", 90); await sleep(900); await photo(g, `shape-${name}-tour`, 'png');
      const at = await g.run(`(()=>{const box=${box};return{end:box(document.getElementById('endTour')),back:box(document.getElementById('tourBack')),on:box(document.getElementById('tourOn')),name:box(document.getElementById('tourName')),says:document.getElementById('tourName').textContent}})()`), clear = (b) => b[0] >= side && b[1] >= 0 && b[2] <= width - (side ? side - 12 : 0) && b[3] <= height - below;
      check(`${name}: the name and the way out stand clear of the edges`, clear(at.end) && clear(at.name) && !!at.says && (!phone || (at.end[3] - at.end[1] >= 44 && at.end[2] - at.end[0] >= 44)), at); check(`${name}: the arrows are large enough, beside the name and clear of the edges`, [at.back, at.on].every((b) => b && clear(b) && b[2] - b[0] >= 44 && b[3] - b[1] >= 44) && at.back[2] <= at.on[0] + 1 && at.on[2] <= at.name[0], at); check(`${name}: no error`, !errorsOf(g).length, errorsOf(g));
    } finally { await g.close(); }
  }
}

setTimeout(() => { console.log('FAIL no end after 45 minutes'); process.exit(1); }, 2700000).unref();
for (const n of parts) { try { await { stills: () => stills(), quarters: () => stills(true), film, look, calm, play, both, ways: async () => { if (from !== 'menu') await ways(); if (from !== 'flight') { await sound(); await menuWays(); } }, odd: async () => { if (from !== 'menu') await odd(); if (from !== 'flight') await menuOdd(); }, sound, shapes, labels, runway, first }[n](); } catch (error) { check(n, false, String(error.stack || error).slice(0, 900)); } }
console.log(failed ? 'FAIL' : 'PASS', 'tour,', failed, 'failed'); process.exit(failed ? 1 : 0);
