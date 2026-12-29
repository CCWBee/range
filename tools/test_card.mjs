// The card a phone shows for the game's sound (src/card.js), on stand-ins for the sound context, the media session and the page:
// the name of each aircraft, the seconds until a missile hits, a browser with none of it, the card's pause button, and leaving and coming back.
// The sound is the game's own (src/audio.js) over a context that changes state when a browser would, a moment after it is asked.
// Then the module is spoiled a line at a time, and the same checks must fail each time.
// Run: node tools/test_card.mjs (chained from test_flight.mjs).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Audio } from '../src/audio.js';

const pass = (name, data = {}) => console.log('PASS', name, JSON.stringify(data));
const turn = () => new Promise((resolve) => setImmediate(resolve));

const held = globalThis.window;
// Refusals that got past the module would reach the page's error handlers.
let escaped = 0;
const escape = () => { escaped++; };
process.on('unhandledRejection', escape);

const param = () => ({ value: 0, setTargetAtTime() {}, setValueAtTime() {} });
const node = () => ({ connect: (to) => to, disconnect() {}, start() {}, stop() {}, gain: param(), frequency: param() });

// `strict` is a browser that starts sound only inside the player's own tap.
function stage(Card, { strict = false, device, Metadata, second = null } = {}) {
  const calls = { suspend: 0, resume: 0, pause: 0, set: [] };
  let gesture = false;
  class Context {
    constructor() { this.state = 'suspended'; this.listeners = []; this.pending = []; this.sampleRate = 100; this.currentTime = 0; this.destination = {}; this.listener = {}; }
    addEventListener(type, fn) { if (type === 'statechange') this.listeners.push(fn); }
    // As the browser does: the state and the word of it come later, in the order they were asked for.
    will(state) { this.pending.push(state); }
    suspend() { calls.suspend++; this.will('suspended'); return Promise.resolve(); }
    resume() { calls.resume++; if (strict && !gesture) return Promise.reject(new Error('not allowed')); this.will('running'); return Promise.resolve(); }
    createGain() { return node(); }
    createOscillator() { return node(); }
    createBiquadFilter() { return node(); }
    createBufferSource() { return node(); }
    createPanner() { return node(); }
    createBuffer(channels, length) { const data = new Float32Array(length); return { getChannelData: () => data }; }
  }
  globalThis.window = { AudioContext: Context };
  const audio = new Audio();
  const listeners = {};
  const events = { addEventListener: (type, fn) => { (listeners[type] ||= []).push(fn); } };
  const page = { hidden: false };
  const game = { running: false, paused: false, tour: false, over: false };
  const session = { set metadata(value) { calls.set.push(value); } };
  const card = new Card({
    sound: () => audio.context || audio.opened, state: () => ({ ...game }), pause: () => { calls.pause++; game.paused = true; },
    silent: second && (() => second), picture: (n) => `picture ${n}`,
    page, events, device: device || { mediaSession: session }, Metadata: Metadata === undefined ? class { constructor(of) { Object.assign(this, of); } } : Metadata,
  });
  const s = {
    card, calls, audio, game, page,
    get context() { return audio.context || audio.opened; },
    // What was asked for happens, each change with its event.
    flush() { const c = s.context; while (c.pending.length) { const to = c.pending.shift(); if (to !== c.state) { c.state = to; for (const fn of c.listeners) fn(); } } },
    // The phone or the card's own button changes the state with nothing asked for here.
    stop(state = 'interrupted') { s.context.will(state); s.flush(); },
    tap(type = 'touchend') { gesture = true; for (const fn of listeners[type] || []) fn({ type }); gesture = false; },
    enter(type = 'typhoon') { gesture = true; game.running = true; audio.start(); card.enter(type); gesture = false; s.flush(); },
    leave() { page.hidden = true; if (game.running) game.paused = true; card.hidden(true); },
    back() { page.hidden = false; card.hidden(false); },
    resume() { gesture = true; game.paused = false; audio.start(); gesture = false; s.flush(); },
  };
  return s;
}

// Every state the game can be left in, and how each is reached.
const STATES = {
  loading: (s) => { s.audio.open(); },
  'start screen before ENTER': (s) => { s.audio.open(); },
  'start screen after a sortie': (s) => { s.enter(); s.game.running = false; },
  flying: (s) => { s.enter(); },
  paused: (s) => { s.enter(); s.game.paused = true; },
  tour: (s) => { s.enter(); s.game.paused = true; s.game.tour = true; },
  'lost sortie': (s) => { s.enter(); s.game.over = true; },
  muted: (s) => { s.enter(); s.audio.toggleMute(); },
};
const BY_ITSELF = ['start screen after a sortie', 'tour'];
const UNSTARTED = ['loading', 'start screen before ENTER'];

async function checks(Card) {
  const done = [];

  { // The name, and a plain picture until a missile is in the air.
    const s = stage(Card), last = () => { const m = s.calls.set.at(-1); return [m.title, m.artist, m.artwork[0].src]; };
    s.audio.open(); s.card.show('typhoon'); s.card.count(3); assert.equal(s.calls.set.length, 0, 'nothing before ENTER');
    s.enter('typhoon'); assert.deepEqual(last(), ['RANGE', 'Eurofighter Typhoon', 'picture 0']);
    s.enter('typhoon'); s.card.show('typhoon'); s.card.count(0); assert.equal(s.calls.set.length, 1, 'set once and not again');
    for (const n of [5, 5, 4, 4, 4, 3, 0, 0]) s.card.count(n);
    assert.deepEqual(s.calls.set.slice(1).map((m) => m.artwork[0].src), [5, 4, 3, 0].map((n) => `picture ${n}`), 'each number once');
    s.card.show('wyvern'); assert.deepEqual(last(), ['RANGE', 'Westland Wyvern', 'picture 0']);
    s.card.show('glider'); assert.equal(s.calls.set.length, 6, 'an aircraft it has no name for changes nothing');
    done.push('the card names the aircraft and shows each second once');
  }

  { // The silent sound that makes a phone look again: a moment after each number, never while the page is away, and no one's pause button.
    const asked = [], second = { state: 'suspended', suspend() { asked.push('suspend'); this.state = 'suspended'; }, resume() { asked.push('resume'); this.state = 'running'; } };
    const s = stage(Card, { second }), wait = () => new Promise((resolve) => setTimeout(resolve, 80));
    s.enter(); assert.deepEqual(asked.splice(0), ['resume'], 'started by ENTER');
    s.card.count(5); assert.equal(asked.length, 0); await wait(); assert.deepEqual(asked.splice(0), ['suspend', 'resume'], 'a number is looked at');
    s.leave(); assert.deepEqual(asked.splice(0), ['suspend'], 'away, it stops');
    second.state = 'running'; s.card.count(4); await wait(); assert.deepEqual(asked.splice(0), [], 'and nothing starts it'); second.state = 'suspended';
    s.back(); s.tap(); assert.deepEqual(asked.splice(0), ['resume'], 'the tap starts it again');
    assert.equal(s.calls.pause, 0);
    done.push('a phone is made to look at each number, and is left alone while the page is away');
  }

  { // A browser with none of it, or one that refuses: the game is not troubled.
    const throwing = { get mediaSession() { throw new Error('no'); } };
    const locked = { mediaSession: { set metadata(value) { throw new Error('no'); } } };
    for (const [name, options] of [['no media session', { device: {} }], ['a media session that throws', { device: throwing }], ['a card that cannot be set', { device: locked }], ['no MediaMetadata', { Metadata: null }], ['a MediaMetadata that throws', { Metadata: class { constructor() { throw new Error('no'); } } }]]) {
      const s = stage(Card, options);
      s.enter(); s.card.show('wyvern'); s.leave(); s.flush(); assert.equal(s.context.state, 'suspended', name); s.back(); s.resume(); assert.equal(s.context.state, 'running', name);
    }
    const s = stage(Card);
    s.enter();
    s.context.suspend = () => { throw new Error('no'); }; s.leave(); s.back();
    s.context.suspend = () => Promise.reject(new Error('no')); s.context.resume = () => { throw new Error('no'); }; s.leave(); s.back(); s.tap();
    s.context.resume = () => Promise.reject(new Error('no')); s.tap();
    await turn(); await turn();
    assert.equal(escaped, 0, 'no refusal gets past');
    const bare = stage(Card);
    bare.card.hidden(true); bare.card.hidden(false); bare.tap(); bare.card.enter('typhoon'); // no sound context at all
    done.push('a browser with none of it is left as it was');
  }

  { // The card's pause button: only in flight and in view, and once.
    for (const state of ['interrupted', 'suspended']) {
      const s = stage(Card); s.enter();
      s.stop(state); assert.equal(s.calls.pause, 1, `${state} in flight pauses`);
      s.stop(state === 'suspended' ? 'interrupted' : 'suspended'); assert.equal(s.calls.pause, 1, 'once');
      s.resume(); assert.equal(s.context.state, 'running'); assert.equal(s.calls.pause, 1);
      s.stop(state); assert.equal(s.calls.pause, 2, 'and again after a RESUME');
    }
    // A RESUME that has not taken yet is not undone by what the context says meanwhile.
    const slow = stage(Card); slow.enter(); slow.stop(); slow.game.paused = false; slow.stop('suspended'); assert.equal(slow.calls.pause, 1);
    for (const [name, set] of [['paused', (s) => { s.game.paused = true; }], ['hidden', (s) => { s.page.hidden = true; }], ['on the tour', (s) => { s.game.paused = false; s.game.tour = true; }], ['after a lost sortie', (s) => { s.game.over = true; }], ['at the start screen', (s) => { s.game.running = false; }]]) {
      const s = stage(Card); s.enter(); set(s); s.stop(); assert.equal(s.calls.pause, 0, `${name} it is left alone`);
    }
    const before = stage(Card); before.audio.open(); before.card.hidden(false); before.stop('running'); before.game.running = true; before.stop(); assert.equal(before.calls.pause, 1, 'a context a browser starts itself is heard too');
    const unstarted = stage(Card); unstarted.audio.open(); unstarted.card.hidden(false); unstarted.game.running = true; unstarted.stop('interrupted'); assert.equal(unstarted.calls.pause, 0, 'one that has not started is left alone');
    done.push('the card\'s pause button pauses a flight in view, once');
  }

  // Leaving and coming back, from every state, in a browser that lets sound start by itself and in one that does not.
  for (const strict of [false, true]) {
    for (const [name, reach] of Object.entries(STATES)) {
      const s = stage(Card, { strict }), at = `${name}${strict ? ', sound only from a tap' : ''}`;
      reach(s); s.card.hidden(false); // the module has the context from loading on
      const suspended = s.calls.suspend, muted = s.audio.muted;
      s.leave(); assert.equal(s.calls.suspend - suspended, 1, `${at}: left, suspended once`);
      s.flush(); assert.equal(s.context.state, 'suspended', at); assert.equal(s.calls.pause, 0, `${at}: its own suspending is not the card's button`);
      s.back(); s.flush(); await turn();
      assert.equal(s.context.state, !strict && BY_ITSELF.includes(name) ? 'running' : 'suspended', `${at}: back`);
      // The next tap at the latest; before ENTER there is no sound to bring back until ENTER.
      if (UNSTARTED.includes(name)) { s.tap(); s.flush(); assert.equal(s.context.state, 'suspended', at); s.enter(); } else { s.tap(); s.flush(); }
      assert.equal(s.context.state, 'running', `${at}: never silent for good`);
      assert.equal(s.audio.muted, muted); assert.equal(s.calls.pause, 0, at);
    }
    // Left and back twice before the context has said anything, and then the RESUME.
    const s = stage(Card, { strict }); s.enter();
    s.leave(); s.back(); s.leave(); s.back(); s.flush(); assert.equal(s.calls.pause, 0);
    s.resume(); assert.equal(s.context.state, 'running'); assert.equal(s.calls.pause, 0);
    s.stop(); assert.equal(s.calls.pause, 1, 'the card\'s button answers afterwards');
    // Its own suspending is known for what it is, whether or not the game has paused by the time the context says so.
    const late = stage(Card, { strict }); late.enter(); late.page.hidden = true; late.card.hidden(true); late.page.hidden = false; late.card.hidden(false); late.flush(); assert.equal(late.calls.pause, 0, 'its own suspending is not the card button');
    // A leaving that the context never reports must not leave the card's button deaf.
    const deaf = stage(Card, { strict }); deaf.enter(); deaf.leave(); deaf.context.pending.length = 0; deaf.back(); deaf.tap(); deaf.game.paused = false; deaf.stop(); assert.equal(deaf.calls.pause, 1);
    // A tap while the page is away starts nothing.
    const away = stage(Card, { strict }); away.enter(); away.leave(); away.flush(); away.tap(); away.flush(); assert.equal(away.context.state, 'suspended');
  }
  for (const type of ['pointerdown', 'pointerup', 'touchend', 'click', 'keydown']) { const s = stage(Card, { strict: true }); s.enter(); s.stop(); s.tap(type); s.flush(); assert.equal(s.context.state, 'running', type); }
  done.push('leaving suspends the sound once from every state, and it comes back by the next tap at the latest');
  await turn(); await turn(); assert.equal(escaped, 0, 'no refusal gets past');
  return done;
}

const { Card } = await import('../src/card.js');
for (const name of await checks(Card)) pass(name);

// Spoiled a line at a time, the checks fail.
const source = readFileSync(new URL('../src/card.js', import.meta.url), 'utf8').replaceAll('\r\n', '\n');
const SPOILED = {
  'sets it again': ['type === this.type || ', ''],
  'names every aircraft alike': ['artist: NAMES[this.type]', 'artist: NAMES.typhoon'],
  'sends a number every frame': [' || number === this.number', ''],
  'never has the phone look': ['setTimeout(() => this.look(), 60)', '0'],
  'starts the silent sound while away': ['this.page.hidden || this.second.state', 'this.second.state'],
  'leaves the silent sound on': ['if (gone && this.second)', 'if (false)'],
  'shows it before ENTER': ['!this.entered || type', 'type'],
  'lets a refusal through': ['ask()?.catch?.(() => {});', 'ask();'],
  'never suspends': ['quietly(() => context.suspend()); ', ''],
  'takes its own suspending for the button': ['!running && !this.left', '!running'],
  'pauses on a level and not a change': ['this.ran && !running', '!running'],
  'pauses a hidden page': ['!stopped || this.page.hidden', '!stopped'],
  'pauses at the start screen': ['now.running && ', ''],
  'pauses a paused game': ['!now.paused && ', ''],
  'pauses the tour': ['!now.tour && ', ''],
  'pauses a lost sortie': [' && !now.over', ''],
  'does not come back by itself': ['if (!now.running || now.tour) quietly(() => context.resume());', ''],
  'comes back while a flight is paused': ['if (!now.running || now.tour) ', ''],
  'stays silent after the tap': ["if (this.context.state !== 'running') quietly(() => this.context.resume());", ''],
  'starts sound while away': ['|| this.page.hidden || !this.context', '|| !this.context'],
  'stays deaf after a leaving never reported': ['    this.left = false; this.wake();\n    if (this.context.state', '    if (this.context.state'],
  'listens to the press only': ["'pointerdown', 'pointerup', 'touchend', 'click', 'keydown'", "'pointerdown'"],
};
for (const [how, [was, now]] of Object.entries(SPOILED)) {
  assert(source.includes(was), `nothing to spoil: ${how}`);
  const spoiled = await import(`data:text/javascript;base64,${Buffer.from(source.replace(was, now)).toString('base64')}`);
  const before = escaped;
  await assert.rejects(checks(spoiled.Card), undefined, `the checks pass on a module that ${how}`);
  await turn(); await turn();
  escaped = before;
}
pass('each check fails on a spoiled module', { ways: Object.keys(SPOILED).length });
process.off('unhandledRejection', escape);
globalThis.window = held;
