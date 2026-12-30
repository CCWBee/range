// Runs a shader's own text in node, so that a test asks the shader what it does and not a copy of it.
//   const s = shader(material.vertexShader, { car: [..], time: 0, texelFetch: (sampler, at, level) => [..] }); s.set({ time: 1 }); s.main().gl_Position; s.call('inside', [x, y, z])
// Vectors are arrays and a matrix is a THREE.Matrix4. It knows what the lamps' and cars' shaders use: declarations, sums, swizzles, `if`, `?:`, `return` and calls. Anything
// else throws. A function is read when it is first called, so the rest of a long shader may hold what it does not know.
const TYPES = /^(void|float|int|uint|bool|[iu]?vec[234]|mat[34]|[iu]?sampler2D)$/, QUALIFIERS = /^(const|uniform|attribute|varying|flat|highp|mediump|lowp|in)$/;
const each = (f) => (...a) => { const n = Math.max(...a.map((v) => (Array.isArray(v) ? v.length : 0))); return n ? Array.from({ length: n }, (_, i) => f(...a.map((v) => (Array.isArray(v) ? v[i] : v)))) : f(...a); };
const dot = (a, b) => (Array.isArray(a) ? a.reduce((s, v, i) => s + v * b[i], 0) : a * b), length = (a) => Math.sqrt(dot(a, a)), clamp = (v, a, b) => Math.min(Math.max(v, a), b);
const vector = (n, whole) => (...a) => { const v = a.flat().map((k) => (whole ? Math.trunc(k) : +k)); if (v.length === 1) return Array(n).fill(v[0]); if (v.length < n) throw new Error(`a vec${n} of ${v.length}`); return v.slice(0, n); };
const OWN = {
  ...Object.fromEntries(['abs', 'floor', 'ceil', 'sin', 'cos', 'atan', 'sqrt', 'exp', 'pow', 'log2', 'min', 'max', 'sign'].map((k) => [k, each(k === 'atan' ? (y, x) => (x === undefined ? Math.atan(y) : Math.atan2(y, x)) : Math[k])])),
  mod: each((a, b) => a - b * Math.floor(a / b)), fract: each((a) => a - Math.floor(a)), step: each((a, b) => (b < a ? 0 : 1)), mix: each((a, b, k) => a * (1 - k) + b * k), clamp: each(clamp), smoothstep: each((a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); }),
  dot, length, distance: (a, b) => length(a.map((v, i) => v - b[i])), normalize: (a) => a.map((v) => v / length(a)), float: Number, int: Math.trunc, uint: Math.trunc,
  vec2: vector(2), vec3: vector(3), vec4: vector(4), ivec2: vector(2, true), ivec3: vector(3, true), ivec4: vector(4, true),
};
const sum = each((a, b) => a + b), less = each((a, b) => a - b), over = each((a, b) => a / b), times = each((a, b) => a * b);
const RUN = {
  '+': sum, '-': less, '/': over,
  '*': (a, b) => (!a.isMatrix4 ? times(a, b) : b.isMatrix4 ? a.clone().multiply(b) : [0, 1, 2, 3].map((r) => dot([0, 4, 8, 12].map((c) => a.elements[r + c]), b))),
  at: (s) => [...s].map((c) => 'xyzwrgbastpq'.indexOf(c) & 3),
  get: (v, s) => { const k = RUN.at(s).map((i) => v[i]); if (k.includes(undefined)) throw new Error(`no .${s} there`); return k.length > 1 ? k : k[0]; },
  put: (v, s, w) => { const o = [...v]; RUN.at(s).forEach((i, k) => { o[i] = Array.isArray(w) ? w[k] : w; }); return o; },
};

const words = (text) => text.replace(/\/\/[^\n]*|\/\*[^]*?\*\//g, ' ').match(/[A-Za-z_]\w*|(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?|&&|\|\||[-+*/<>=!]=|\S/g);
class Reader {
  constructor(w) { this.w = w; this.i = 0; }
  get next() { return this.w[this.i]; }
  take(t) { const w = this.w[this.i++]; if (t && w !== t) throw new Error(`expected ${t}, not ${w}, after ${this.w.slice(Math.max(0, this.i - 9), this.i - 1).join(' ')}`); return w; }
  is(t) { if (this.next !== t) return false; this.i++; return true; }
  // The words up to a closing bracket whose opening one has been taken.
  inside(a, b) { const from = this.i; for (let deep = 1; deep;) { const w = this.take(); if (w === undefined) throw new Error(`no ${b}`); deep += (w === a) - (w === b); } return this.w.slice(from, this.i - 1); }
  value() { const a = this.rank(0); if (!this.is('?')) return a; const b = this.value(); this.take(':'); return `(${a}?${b}:${this.value()})`; }
  rank(k) {
    const row = [['||'], ['&&'], ['==', '!='], ['<', '>', '<=', '>='], ['+', '-'], ['*', '/']][k]; if (!row) return this.one(); let a = this.rank(k + 1);
    while (row.includes(this.next)) { const o = this.take(), b = this.rank(k + 1); a = k > 3 ? `R[${JSON.stringify(o)}](${a},${b})` : `(${a}${o}${b})`; } return a;
  }
  one() {
    if (this.is('-')) return `R["-"](0,${this.one()})`; if (this.is('+')) return this.one(); if (this.is('!')) return `!${this.one()}`; let a;
    if (this.is('(')) { a = `(${this.value()})`; this.take(')'); } else {
      const w = this.take(); if (/^[\d.]/.test(w)) a = `(${+w})`; else if (w === 'true' || w === 'false') a = w; else if (!/^\w+$/.test(w ?? '')) throw new Error(`cannot read ${w}`);
      else if (this.is('(')) { const list = []; while (!this.is(')')) { list.push(this.value()); this.is(','); } a = `F(${JSON.stringify(w)})(${list})`; } else a = `V.$${w}`;
    }
    while (this.is('.')) a = `R.get(${a},${JSON.stringify(this.take())})`; return a;
  }
  line() {
    if (this.is('{')) { let s = ''; while (!this.is('}')) s += this.line(); return `{${s}}`; }
    if (this.is(';')) return '';
    if (this.is('if')) { this.take('('); const c = this.value(); this.take(')'); const a = this.line(); return `if(${c})${a || ';'}${this.is('else') ? `else ${this.line() || ';'}` : ''}`; }
    if (this.is('return')) { const v = this.next === ';' ? '' : this.value(); this.take(';'); return `return ${v};`; }
    while (QUALIFIERS.test(this.next)) this.take(); let s = '';
    if (TYPES.test(this.next)) { this.take(); do { const n = this.take(); s += `own(V,"$${n}",${this.is('=') ? this.value() : 'undefined'});`; } while (this.is(',')); this.take(';'); return s; }
    do {
      const n = this.take(), part = this.is('.') ? this.take() : null, o = this.take(), v = this.value(), was = part ? `R.get(V.$${n},"${part}")` : `V.$${n}`; if (!/^[-+*/]?=$/.test(o)) throw new Error(`cannot read ${n} ${o}`);
      const now = o === '=' ? v : `R[${JSON.stringify(o[0])}](${was},${v})`; s += part ? `V.$${n}=R.put(V.$${n},"${part}",${now});` : `V.$${n}=${now};`;
    } while (this.is(',')); this.take(';'); return s;
  }
}

export function shader(text, given = {}) {
  const r = new Reader(words(text)), functions = new Map(), made = new Map(); let first = '';
  while (r.next !== undefined) {
    const from = r.i; while (QUALIFIERS.test(r.next)) r.take(); r.take(); const name = r.take();
    if (r.is('(')) { const list = r.inside('(', ')').join(' ').split(',').map((p) => p.trim().split(' ').pop()).filter((p) => p && p !== 'void'); r.take('{'); functions.set(name, [list, r.inside('{', '}')]); } else { r.i = from; first += r.line(); }
  }
  // A name written to is the nearest one declared, as in the shader: the function's own, or else one for all.
  const all = Object.create(null), own = (V, n, v) => { Object.defineProperty(V, n, { value: v, writable: true, enumerable: true, configurable: true }); };
  const frame = () => { const local = Object.create(null); return new Proxy(local, { get: (_, n) => { const v = n in local ? local[n] : all[n]; if (v === undefined) throw new Error(`${String(n).slice(1)} has no value`); return v; }, set: (_, n, v) => { (n in local ? local : all)[n] = v; return true; } }); };
  const F = (n) => {
    if (made.has(n)) return made.get(n); let f = given[n] instanceof Function ? given[n] : null;
    if (!f && functions.has(n)) { const [list, w] = functions.get(n), b = new Reader(w); let s = ''; while (b.next !== undefined) s += b.line(); const go = new Function('V', 'R', 'F', 'own', s); f = (...a) => { const V = frame(); list.forEach((p, i) => own(V, '$' + p, a[i])); return go(V, RUN, F, own); }; }
    f ??= OWN[n]; if (!f) throw new Error(`no function ${n}`); made.set(n, f); return f;
  };
  const set = (o) => { for (const [n, v] of Object.entries(o)) all['$' + n] = v; }, start = new Function('V', 'R', 'F', 'own', first), was = new Proxy(all, { defineProperty: (_, n, d) => { if (d.value !== undefined || !(n in all)) all[n] = d.value; return true; } });
  start(was, RUN, F, own); set(given);
  return { set, call: (n, ...a) => F(n)(...a), main() { F('main')(); return Object.fromEntries(Object.entries(all).map(([n, v]) => [n.slice(1), v])); } };
}
