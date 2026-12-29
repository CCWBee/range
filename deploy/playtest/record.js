// What one record from the test version may hold. Anything else is refused whole: a name that is not here, a number out of its range, a word
// that is not on its list. What comes out is built again from what was checked, so nothing unread is ever kept.
export const MOST = 16384;
const need = (ok, why) => { if (!ok) throw new Error(why); };
const num = (low, high) => (v) => { need(typeof v === 'number' && v >= low && v <= high, 'a number'); return v; };
const whole = (low, high) => (v) => { need(Number.isInteger(v) && v >= low && v <= high, 'a whole number'); return v; };
const word = (...words) => (v) => { need(words.includes(v), 'a word'); return v; };
const text = (most, like = /^[\x20-\x7e]*$/) => (v) => { need(typeof v === 'string' && v.length <= most && like.test(v), 'text'); return v; };
const yes = (v) => { need(typeof v === 'boolean', 'yes or no'); return v; };
const row = (...of) => (v) => { need(Array.isArray(v) && v.length === of.length, 'a row'); return of.map((f, i) => f(v[i])); };
const list = (of, most) => (v) => { need(Array.isArray(v) && v.length > 0 && v.length <= most, 'a list'); return v.map(of); };
const thing = (must, may = {}) => (v) => {
  need(v && typeof v === 'object' && !Array.isArray(v), 'a thing'); const out = {};
  for (const k of Object.keys(v)) need(Object.hasOwn(must, k) || Object.hasOwn(may, k), 'a name that is not known');
  for (const [k, f] of Object.entries(must)) { need(Object.hasOwn(v, k), `no ${k}`); out[k] = f(v[k]); } for (const [k, f] of Object.entries(may)) if (Object.hasOwn(v, k)) out[k] = f(v[k]); return out;
};
const time = num(0, 1e6), ms = num(0, 1e6), id = text(16, /^[0-9a-f]{16}$/), place = row(whole(-2e5, 2e5), whole(-2e5, 2e5), whole(-2e5, 2e5)), count = whole(0, 1e8);
const angle = whole(0, 359), across = row(whole(0, 9999), whole(0, 9999)), edge = whole(0, 999);
// An event of these kinds says one of a few words and nothing else.
const SAID = { lock: word('taken', 'NotSupportedError', 'SecurityError', 'NotAllowedError', 'AbortError', 'InvalidStateError', 'TypeError', 'other'), sound: word('suspended', 'running', 'closed', 'interrupted', 'other') };
const happening = thing({ t: time, k: word('enter', 'menu', 'pause', 'resume', 'take-off', 'landing', 'crash', 'restart', 'gun', 'bomb', 'missile', 'hit', 'kill', 'view lost', 'view back', 'hidden', 'seen', 'lock', 'sound') }, { what: text(24), n: num(0, 1e5) });
const event = (v) => { const e = happening(v); if (Object.hasOwn(SAID, e.k)) SAID[e.k](e.what); return e; };
const check = thing({ v: word(1), id, seq: whole(0, 1499), sent: time }, {
  about: thing({ build: text(12, /^[0-9a-f]{12}$/), screen: row(whole(0, 9999), whole(0, 9999), num(0, 10)), touch: yes }, { after: thing({ id, how: word('open', 'hidden', 'left'), ago: whole(0, 1800) }), home: yes, lock: yes }),
  ready: thing({ t: time, level: word('phone', 'desktop'), gpu: text(160), kb: count, files: count, boot: thing({}, { settle: ms, draws: ms, firstFrame: ms }) }),
  rows: list(thing({
    t: time, d: ms, s: word('menu', 'flying', 'paused', 'over', 'lost', 'loading'), n: whole(1, 4096), sum: ms, mid: ms, slow: ms, most: ms, tail: row(ms, ms), bins: list(row(whole(0, 99), whole(1, 4096)), 100), size: row(whole(0, 20000), whole(0, 20000)), at: place, speed: whole(0, 5000), calls: count, tris: count, enemies: whole(0, 100), smoke: count, kb: count,
    worst: thing({ t: time, at: place, way: whole(0, 359), view: word('aircraft', 'weapon', 'map'), calls: count, tris: count }),
  }, { work: ms }), 20),
  events: list(event, 40),
  turns: list(thing({ t: time, inner: across, screen: across, insets: row(edge, edge, edge, edge), angle }, { hold: angle, turn: angle, worst: ms }), 12),
  tilt: list(thing({ t: time, n: list(whole(0, 999), 5), gap: ms }), 12),
  errors: list(thing({ t: time, text: text(240) }), 5),
  lost: whole(0, 99999),
});
// The record, or null and why not.
export function read(body) { try { return [check(JSON.parse(body)), '']; } catch (error) { return [null, error instanceof SyntaxError ? 'not JSON' : error.message]; } }
