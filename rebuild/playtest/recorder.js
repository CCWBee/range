// The test version's recorder: how fast the game draws, what happens in a flight, and how the screen, the phone and the sound stand, sent a little
// at a time to the address the page came from. Only the build for the test address carries it; nothing in the game knows it is there.
//
// It stands round three calls the shell makes to its view, `draw`, `still` and `changed`, and reads. It also hears the page's turns, stands round
// the game's own ear for the tilt sensor, keeping the count of its readings and never what they said, and stands in front of the browser's screen
// lock to hear the answer. In a frame it compares a few numbers and writes a few into places made beforehand; sums, text and sending are done between frames or when
// something has changed. A record that cannot be sent waits, and in the end is thrown away.
const TO = '/record', WINDOW = 5000, EVERY = 15000, ROWS = 12, EVENTS = 40, ERRORS = 5, TURNS = 12, TILTS = 12, KEEP = 240, LAST = 1500, SOON = 1800000, NOTE = 'range.playtest';
// Tilt readings are counted by the second, this many seconds to an entry. A change of the screen is timed for this long after it, and only so many are timed at once.
const SECONDS = 5, AFTER = 1000, TIMED = 8;
// What a lock that is refused, and a sound context, may be said to be. Anything else is said as `other`.
const LOCKS = ['NotSupportedError', 'SecurityError', 'NotAllowedError', 'AbortError', 'InvalidStateError', 'TypeError'], SOUNDS = ['suspended', 'running', 'closed', 'interrupted'];
// A fault in something the browser has been given to run beside the game is not the game's, and could tell what that is.
const BESIDE = /extension:\/\/|webkit-masked-url:/i;
const round = (v, n = 0) => { const k = 10 ** n; return Math.round(v * k) / k; }, clock = () => performance.now(), seconds = (ms = clock()) => round(ms / 1000, 2);
const within = (v, most) => Math.min(most, Math.max(0, Math.round(v) || 0));
// The page's angle, 0 to 359, as the browser has it.
const angleOf = (page) => ((Math.round(page.screen?.orientation?.angle ?? page.orientation ?? 0) % 360) + 360) % 360;
// An element padded by the four insets, which reads them as lengths.
const RULER = 'position:fixed;left:0;top:0;visibility:hidden;pointer-events:none;padding:' + ['top', 'right', 'bottom', 'left'].map((side) => `var(--sa${side[0]},env(safe-area-inset-${side},0px))`).join(' ');
// An address or a path is cut to its last name, and whatever follows a ? or # goes whole, as does the link's key wherever it stands.
const plain = (s, most) => String(s).replace(/#?\bkey=[0-9a-f]+/gi, '').replace(/(?:\b[a-z]:)?\\[^\n]*\\/gi, '').replace(/(?<![\w.])(?:[a-z][\w+.-]*:)*\/[^\s?#)'"]*(?:[?#]\S*)?/gi, (m) => m.split(/[?#]/)[0].split('/').pop()).replace(/[^\x21-\x7e]+/g, ' ').slice(0, most);

// The times of a window are also counted by length, each step a tenth longer than the last, so that windows can be added up: the middle of many
// middles is not the middle of them all. Step k holds what is over 3 ms x 1.1^(k-1) and not over 3 ms x 1.1^k.
export const STEP = { from: 3, by: 1.1, last: 99 };
function counted(sorted) { const out = []; let k = 0, top = STEP.from, last = null; for (const g of sorted) { while (g > top && k < STEP.last) { k++; top *= STEP.by; } if (last?.[0] === k) last[1]++; else out.push(last = [k, 1]); } return out; }

export class Recorder {
  constructor({ build = '', key = '', send = (body, leaving) => fetch(TO, { method: 'POST', headers: { 'content-type': 'application/json', 'x-record-key': key }, body, credentials: 'omit', keepalive: leaving }), store = null } = {}) {
    this.build = build; this.post = send; this.store = store; this.id = [...crypto.getRandomValues(new Uint8Array(8))].map((b) => b.toString(16).padStart(2, '0')).join('');
    this.seq = 0; this.about = null; this.ready = null; this.rows = []; this.events = []; this.errors = []; this.said = new Set(); this.lost = 0; this.bytes = 0; this.files = 0;
    this.stuck = null; this.busy = false; this.wait = EVERY; this.refused = 0; this.over = false; this.spent = { sums: 0, longest: 0, sent: 0, posts: 0 };
    // One window of frames: the time of each, and the slowest one with where it was.
    this.times = new Float32Array(4096); this.works = new Float32Array(512); this.slow = new Float64Array(9); this.from = clock(); this.state = 'loading'; this.shown = -1; this.clear();
    // How the screen stood when last looked at, the changes still being timed, the tilt's count and the sound's state.
    this.turns = []; this.tilt = []; this.timed = []; this.was = { w: -1, h: -1, angle: -1, hold: -1, turn: -1 }; this.counts = new Uint16Array(SECONDS); this.block = -1; this.heardAt = 0; this.gap = 0;
    this.sound = ''; this.context = null; this.page = null; this.range = null; this.undos = []; this.undo = () => { for (const back of this.undos.splice(0).reverse()) back(); };
  }
  clear() { this.n = 0; this.worked = 0; this.slow[0] = 0; this.from = clock(); }
  ms() { return clock(); }
  keep(list, item) { if (list.length >= KEEP) { list.shift(); this.lost++; } list.push(item); }

  // ---- the page, before the game is there
  open(page) {
    this.page = page; const was = this.before();
    this.about = { build: this.build, screen: [Math.min(9999, page.innerWidth), Math.min(9999, page.innerHeight), round(page.devicePixelRatio || 1, 2)], touch: !!page.document?.body?.classList.contains('touch'), ...(was ? { after: was } : {}),
      home: !!(page.navigator?.standalone || page.matchMedia?.('(display-mode: standalone)')?.matches), lock: typeof page.screen?.orientation?.lock === 'function' };
    this.mark('open'); this.look(); this.listen(page); this.lockHeard(page);
  }
  // The game hears of a turn after this does, so the look is taken once it has. Before the game is there these are the only looks.
  listen(page) {
    const hear = (on, type, to, capture = false) => { if (!on?.addEventListener) return; on.addEventListener(type, to, capture); this.undos.push(() => on.removeEventListener(type, to, capture)); };
    const turned = () => setTimeout(() => this.look(), 0);
    hear(page, 'resize', turned); hear(page, 'orientationchange', turned); hear(page.screen?.orientation, 'change', turned);
  }
  // The game asks for the lock and only it hears the answer, unless the answer is heard on the way.
  lockHeard(page) {
    const on = page.screen?.orientation, lock = on?.lock; if (typeof lock !== 'function') return;
    const own = Object.hasOwn(on, 'lock'), answered = (what) => this.event('lock', { what }), refused = (error) => answered(LOCKS.includes(error?.name) ? error.name : 'other');
    on.lock = function (...to) { let out; try { out = lock.apply(this, to); } catch (error) { refused(error); throw error; } out?.then?.(() => answered('taken'), refused); return out; };
    this.undos.push(() => { if (own) on.lock = lock; else delete on.lock; });
  }

  // ---- the screen, the tilt and the sound
  // The page's size, the screen's, the insets and the angle, with the hold and the turn where the game keeps its picture to one: written
  // down when any of them has changed. Each change after the first waits a second, so that it can say how long the longest picture then took.
  look() {
    const page = this.page; if (this.over || !page) return; this.due();
    const picture = this.range?.picture, held = picture?.turns ? picture : null, w = page.innerWidth, h = page.innerHeight, angle = angleOf(page), hold = held ? held.hold : -1, turn = held ? held.turn : -1, was = this.was;
    if (w === was.w && h === was.h && angle === was.angle && hold === was.hold && turn === was.turn) return;
    const first = was.w < 0, now = this.ms(); was.w = w; was.h = h; was.angle = angle; was.hold = hold; was.turn = turn;
    const entry = { t: seconds(now), inner: [within(w, 9999), within(h, 9999)], screen: [within(page.screen?.width, 9999), within(page.screen?.height, 9999)], insets: this.insets(), angle, ...(held ? { hold, turn } : {}) };
    if (first) { this.keep(this.turns, entry); return; }
    this.timed.push({ entry, at: now, worst: 0 }); if (this.timed.length > TIMED) this.turned();
  }
  turned() { const { entry, worst } = this.timed.shift(); this.keep(this.turns, worst ? { ...entry, worst: round(worst, 1) } : entry); }
  // Those whose second is over, or all of them when the page may not come back. The insets can come after the size, so the latest reads them again.
  due(all = false) {
    while (this.timed.length && (all || this.ms() - this.timed[0].at >= AFTER)) { if (this.timed.length === 1) this.timed[0].entry.insets = this.insets(); this.turned(); }
  }
  insets() {
    const { page } = this, doc = page.document; if (!page.getComputedStyle || !doc?.createElement) return [0, 0, 0, 0];
    if (!this.ruler) { this.ruler = doc.createElement('div'); this.ruler.style.cssText = RULER; doc.documentElement.appendChild(this.ruler); }
    const s = page.getComputedStyle(this.ruler); return [s.paddingTop, s.paddingRight, s.paddingBottom, s.paddingLeft].map((v) => within(parseFloat(v), 999));
  }

  // A reading from the tilt sensor: when it came, and nothing of what it said.
  reading(event) {
    if (this.over || event?.beta == null || event.gamma == null) return; const now = this.ms();
    if (this.block < 0) { this.block = this.heardAt = now; this.gap = 0; this.counts.fill(0); } else this.blocks(now);
    this.counts[Math.floor((now - this.block) / 1000)]++; if (now - this.heardAt > this.gap) this.gap = now - this.heardAt; this.heardAt = now;
    this.look();
  }
  // Every five seconds from the first reading on, readings or none. A gap that is still open counts as far as it has got.
  blocks(now) { while (this.block >= 0 && now - this.block >= SECONDS * 1000) this.counted(this.block + SECONDS * 1000, SECONDS); }
  counted(end, n) {
    this.keep(this.tilt, { t: seconds(this.block), n: Array.from(this.counts.subarray(0, n), (v) => Math.min(999, v)), gap: within(Math.max(this.gap, end - this.heardAt), 1e6) });
    this.counts.fill(0); this.gap = 0; this.block = end;
  }
  // Out of sight no reading is due: what has been counted goes down, the last second cut short, and counting starts again with the next reading.
  hush() { if (this.block < 0) return; const now = this.ms(); this.blocks(now); const n = Math.ceil((now - this.block) / 1000); if (n > 0) this.counted(now, n); this.block = -1; }

  // The sound's state, when it is not what it was.
  hear() {
    const audio = this.range?.audio, context = audio?.context || audio?.opened; if (this.over || !context) return;
    if (context !== this.context) { this.context = context; const changed = () => this.hear(); context.addEventListener?.('statechange', changed); this.undos.push(() => context.removeEventListener?.('statechange', changed)); }
    const state = context.state; if (state === this.sound) return; this.sound = state; this.event('sound', { what: SOUNDS.includes(state) ? state : 'other' });
  }
  // How the page before this one ended, in this tab. One that was left says so; one the browser ended has no chance to.
  before() { try { const was = JSON.parse(this.store?.getItem(NOTE)); const ago = (Date.now() - was.at) / 1000; return /^[0-9a-f]{16}$/.test(was.id) && ago >= 0 && ago * 1000 < SOON && ['open', 'hidden', 'left'].includes(was.how) ? { id: was.id, how: was.how, ago: round(ago) } : null; } catch { return null; } }
  mark(how = this.how) { this.how = how; try { this.store?.setItem(NOTE, JSON.stringify({ id: this.id, how, at: Date.now() })); } catch { /* it is only a help */ } }
  event(k, more) { if (this.over) return; if (this.events.length >= KEEP) { this.events.shift(); this.lost++; } this.events.push({ t: seconds(), k, ...more }); }
  error(message) { if (BESIDE.test(message)) return; const text = plain(message, 240); if (this.over || !text || this.said.size >= 20 || this.said.has(text)) return; this.said.add(text); this.errors.push({ t: seconds(), text }); }

  // ---- the game, once it can be flown
  start(range, { gpu = '' } = {}) {
    this.range = range; const { view, flight, engagement, effects, sizes } = range, r = this, draw = view.draw, still = view.still, changed = view.changed, work = sizes?.work;
    this.ready = { t: seconds(), level: view.mobile ? 'phone' : 'desktop', gpu: plain(gpu, 160), kb: round(this.bytes / 1024), files: this.files, boot: Object.fromEntries(['settle', 'draws', 'firstFrame'].filter((k) => Number.isFinite(range.bootTimes?.[k])).map((k) => [k, round(range.bootTimes[k])])) };
    this.targets = [...engagement.airTargets, ...effects.targets]; this.health = Float32Array.from(this.targets, (t) => t.hp); this.hurt = new Float32Array(this.targets.length); this.hurtAt = new Float64Array(this.targets.length);
    this.held = { rounds: flight.rounds, bombs: flight.bombs, missiles: engagement.remaining, up: false, crashed: false, burst: 0, burstAt: 0 }; this.shown = -1; this.clear(); this.state = this.now();
    this.undos.push(() => { if (Object.hasOwn(view, 'draw')) delete view.draw; if (Object.hasOwn(view, 'still')) delete view.still; if (Object.hasOwn(view, 'changed')) delete view.changed; if (sizes && Object.hasOwn(sizes, 'work')) delete sizes.work; });
    const failed = (error) => { r.undo(); r.error(`recorder: ${error.message}`); };
    // The tilt is counted as the game hears it, which it does from ENTER on. A second listener, added sooner, would be handed the reading a browser
    // gives a newcomer, and the game's own would then wait for the phone to move.
    const touch = range.touch, tilted = touch?.onOrientation;
    if (tilted) { touch.onOrientation = function (event) { tilted.call(touch, event); try { r.reading(event); } catch (error) { failed(error); } }; this.undos.push(() => { touch.onOrientation = tilted; }); }
    view.draw = function (how) { const out = draw.call(view, how); try { r.frame(); } catch (error) { failed(error); } return out; };
    // A picture that is left on the screen, as in a pause, is not one that took that long. The screen may turn under it all the same.
    if (still) view.still = function (how) { const stays = still.call(view, how); if (stays) { r.shown = -1; try { r.look(); r.hear(); } catch (error) { failed(error); } } return stays; };
    view.changed = function (anew) { if (anew) r.anew(); return changed.call(view, anew); };
    if (work) sizes.work = function (ms) { if (r.worked < r.works.length) r.works[r.worked++] = ms; return work.call(sizes, ms); };
    this.look(); this.hear();
  }
  now() { const { range } = this; return range.contextLost ? 'lost' : !range.input.running ? 'menu' : range.hud.end || range.flight.crashed ? 'over' : range.paused ? 'paused' : 'flying'; }
  // The time the browser gives this picture, which is what the game goes by too.
  stamp() { return this.page?.document?.timeline?.currentTime ?? clock(); }

  // The time from one picture to the next, in the window that is open.
  time(gap) {
    if (this.shown < 0 || !(gap > 0)) return; const { range, slow: s, timed } = this; if (this.n < this.times.length) this.times[this.n++] = gap;
    for (let i = 0; i < timed.length; i++) if (gap > timed[i].worst) timed[i].worst = gap;
    if (gap > s[0]) { const { flight } = range, p = flight.position, i = range.renderer.info.render; s[0] = gap; s[1] = clock(); s[2] = p.x; s[3] = p.y; s[4] = p.z; s[5] = Math.atan2(flight.velocity.x, -flight.velocity.z); s[6] = range.input.devCamera ? 2 : range.followingMunition ? 1 : 0; s[7] = i.calls; s[8] = i.triangles; }
  }
  // After each picture. Nothing is made here unless something has happened.
  frame() {
    this.look(); this.hear();
    const { range, held } = this, { flight, engagement, effects } = range, t = this.stamp(), gap = t - this.shown, state = this.now(), left = state !== this.state && this.state === 'flying' && state !== 'lost';
    // The time that ended in a pause or a crash was flown, so it is counted before the window closes; any other goes with what it led to, as the stop at ENTER does.
    if (left) this.time(gap);
    if (state !== this.state) { this.close(); if (this.state === 'menu') this.event('enter'); else if (state === 'menu') this.event('menu'); else if (state === 'paused') this.event('pause'); else if (this.state === 'paused' && state === 'flying') this.event('resume'); this.state = state; }
    if (!left) this.time(gap);
    this.shown = t;
    if (flight.crashed !== held.crashed) { held.crashed = flight.crashed; if (flight.crashed) { this.burst(); this.event('crash', { what: plain(flight.crashReason || 'unknown', 24) }); } }
    if (!held.up && flight.airborneTime > 1 && !flight.crashed) { held.up = true; this.event('take-off'); } else if (held.up && flight.onGround) { held.up = false; if (!flight.crashed) this.event('landing', { n: round(flight.impact || 0, 1) }); }
    if (flight.rounds < held.rounds) { held.burst += held.rounds - flight.rounds; held.burstAt = t; } else if (held.burst && t - held.burstAt > 700) this.burst(); held.rounds = flight.rounds;
    if (flight.bombs < held.bombs) this.event('bomb'); held.bombs = flight.bombs;
    if (engagement.remaining < held.missiles) this.event('missile'); held.missiles = engagement.remaining;
    for (let i = 0; i < this.targets.length; i++) {
      const target = this.targets[i], hp = target.hp; if (hp < this.health[i]) { this.hurt[i] += this.health[i] - hp; this.hurtAt[i] = t; } this.health[i] = hp;
      if (this.hurt[i] && (target.destroyed || t - this.hurtAt[i] > 700)) this.hit(i);
    }
  }
  burst() { if (this.held.burst) this.event('gun', { n: this.held.burst }); this.held.burst = 0; }
  hit(i) { const t = this.targets[i]; this.event(t.destroyed ? 'kill' : 'hit', { what: plain(t.name || 'VEHICLE', 24), n: round(this.hurt[i], 1) }); this.hurt[i] = 0; }
  // A new sortie: what the last one left is written down first, and then everything is counted from full.
  anew() {
    const { held, range } = this; this.burst(); for (let i = 0; i < this.targets.length; i++) { if (this.hurt[i]) this.hit(i); this.health[i] = 0; }
    if (range.input.running) this.event('restart'); held.rounds = held.bombs = held.missiles = 0; held.up = false; held.crashed = false;
  }

  // ---- between frames
  // One window becomes one row, even one of a single time: a stop at ENTER and a pause straight after it is all there is of that.
  close() {
    if (!this.over) { this.due(); this.blocks(this.ms()); }
    const began = clock(), { n, range } = this, length = began - this.from; if (this.over || !range || n < 1) { this.clear(); return; }
    const all = this.times.subarray(0, n).sort(), at = (q) => round(all[Math.min(n - 1, Math.floor(n * q))], 1), works = this.works.subarray(0, this.worked).sort(), s = this.slow, { flight, view } = range, p = flight.position, i = range.renderer.info.render, fight = view.fight, canvas = range.renderer.domElement;
    let enemies = 0; for (const e of Object.values(fight?.enemies || {})) if (e.root?.visible) enemies++; let sum = 0; for (const g of all) sum += g;
    if (this.rows.length >= KEEP) { this.rows.shift(); this.lost++; }
    this.rows.push({ t: seconds(began), d: round(length), s: this.state, n, sum: round(sum), mid: at(.5), slow: at(.95), most: at(1), tail: [at(.75), at(.99)], bins: counted(all), ...(this.worked ? { work: round(works[this.worked >> 1], 1) } : {}), size: [canvas.width, canvas.height], at: [round(p.x), round(p.y), round(p.z)], speed: round(flight.velocity.length()), calls: i.calls, tris: i.triangles, enemies, smoke: (fight?.smoke?.geometry.instanceCount || 0) + (fight?.flames?.geometry.instanceCount || 0), kb: round(this.bytes / 1024),
      worst: { t: round(s[1] / 1000, 2), at: [round(s[2]), round(s[3]), round(s[4])], way: (round(s[5] * 180 / Math.PI) + 360) % 360, view: ['aircraft', 'weapon', 'map'][s[6]], calls: s[7], tris: s[8] } });
    this.clear(); this.mark(); const took = clock() - began; this.spent.sums += took; this.spent.longest = Math.max(this.spent.longest, took);
  }

  batch() {
    const { rows, events, errors, turns, tilt, about, ready, lost } = this; if (!about && !ready && !rows.length && !events.length && !errors.length && !turns.length && !tilt.length) return null;
    const b = { v: 1, id: this.id, seq: this.seq++, sent: seconds() }; if (about) b.about = about; if (ready) b.ready = ready; if (rows.length) b.rows = rows.splice(0, ROWS); if (events.length) b.events = events.splice(0, EVENTS); if (errors.length) b.errors = errors.splice(0, ERRORS); if (lost) b.lost = Math.min(lost, 99999);
    if (turns.length) b.turns = turns.splice(0, TURNS); if (tilt.length) b.tilt = tilt.splice(0, TILTS);
    this.about = this.ready = null; this.lost = 0; return b;
  }
  // One at a time, the oldest first, so that a record is kept or lost whole.
  async send() {
    if (this.over || this.busy) return; const body = this.stuck || this.written(); if (!body) return;
    this.busy = true; const status = await this.sent(body); this.busy = false; if (this.over) return;
    if (status >= 200 && status < 300) { this.stuck = null; this.wait = EVERY; this.refused = 0; }
    // Nobody is listening at this address any more, or not to this link.
    else if ([403, 404, 405, 410].includes(status)) this.stop();
    else if (status >= 400 && status < 500 && status !== 429) { this.stuck = null; this.lost++; if (++this.refused > 4) this.stop(); }
    else { this.stuck = body; this.wait = Math.min(300000, this.wait * 2); }
  }
  // The page may not come back, so what is left goes at once and nothing is waited for.
  leave() { if (this.over) return; this.due(true); this.hush(); if (this.stuck && !this.busy) { this.sent(this.stuck, true); this.stuck = null; } for (let i = 0; i < 3; i++) { const body = this.written(); if (!body) return; this.sent(body, true); } }
  written() {
    const began = clock(), b = this.batch(); if (!b) return null; if (b.seq >= LAST) { this.stop(); return null; } const body = JSON.stringify(b), took = clock() - began;
    this.spent.sums += took; this.spent.longest = Math.max(this.spent.longest, took); return body;
  }
  async sent(body, leaving = false) { this.spent.posts++; this.spent.sent += body.length; try { return (await this.post(body, leaving)).status; } catch { return 0; } }
  stop() { this.over = true; this.undo(); this.ended?.(); this.rows = []; this.events = []; this.errors = []; this.turns = []; this.tilt = []; this.timed = []; this.block = -1; this.stuck = null; clearInterval(this.windows); clearTimeout(this.next); }
  run() { this.windows = setInterval(() => this.close(), WINDOW); const go = async () => { await this.send(); if (!this.over) this.next = setTimeout(go, this.stuck ? this.wait : this.rows.length || this.events.length || this.turns.length || this.tilt.length ? 3000 : EVERY); }; this.next = setTimeout(go, EVERY); }
}

// The key is in the link, after a #, which a browser sends to no server. Without one nothing is recorded, and the start screen says so.
function listen(key, none) {
  let store = null; try { store = sessionStorage; } catch { /* the browser keeps nothing */ }
  const r = new Recorder({ build: document.querySelector('script[data-build]').dataset.build, key, store }), say = console.error; r.ended = none;
  try { new PerformanceObserver((list) => { for (const e of list.getEntries()) { r.bytes += e.transferSize || 0; r.files++; } }).observe({ type: 'resource', buffered: true }); } catch { /* not counted */ }
  addEventListener('error', (e) => r.error(e.target && e.target !== window ? `${e.target.tagName} did not load: ${e.target.src || e.target.href || ''}` : `${e.message} ${e.filename || ''}:${e.lineno || 0}`), true);
  addEventListener('unhandledrejection', (e) => r.error(e.reason?.stack || e.reason));
  console.error = function (...what) { r.error(what.map((w) => w?.stack || w).join(' ')); return say.apply(console, what); };
  r.open(window); r.send(); r.run();
  const canvas = document.getElementById('view'); canvas.addEventListener('webglcontextlost', () => r.event('view lost')); canvas.addEventListener('webglcontextrestored', () => r.event('view back'));
  // Out of sight a page draws nothing, and the time until it is seen again belongs to no picture. A page that is left is told so first, and hidden after.
  document.addEventListener('visibilitychange', () => { if (document.hidden) { r.close(); r.event('hidden'); if (r.how !== 'left') r.mark('hidden'); r.leave(); } else { r.event('seen'); r.mark('open'); r.shown = -1; r.clear(); } });
  addEventListener('pagehide', () => { r.close(); r.mark('left'); r.leave(); }); addEventListener('pageshow', (e) => { if (e.persisted) { r.mark('open'); r.shown = -1; r.clear(); } });
  const begin = () => { if (r.range || r.over || !document.body.classList.contains('ready') || !window.range) return false; const gl = window.range.renderer.getContext(), more = gl.getExtension('WEBGL_debug_renderer_info'); r.start(window.range, { gpu: gl.getParameter(more ? more.UNMASKED_RENDERER_WEBGL : gl.RENDERER) }); r.send(); return true; };
  if (!begin()) { const watch = new MutationObserver(() => { if (begin()) watch.disconnect(); }); watch.observe(document.body, { attributes: true, attributeFilter: ['class'] }); }
  window.playtest = r;
}
if (typeof document !== 'undefined' && document.querySelector?.('script[data-build]')) {
  const key = location.hash.match(/^#key=([0-9a-f]{32})$/)?.[1], none = () => { const says = document.getElementById('recorded'); if (says) says.textContent = 'Nothing is being recorded.'; };
  if (key) listen(key, none); else none();
}
