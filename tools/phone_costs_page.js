// Runs in the page: finds the parts of the picture, switches each off or halves it without the page's own updates putting it
// back, and times what is left. `watch` is a plain script that must run before the page does; the rest works on `window.slice`.
// Nothing here changes the picture unless it is asked to, and every switch is undone after its turn.

// ---- before the page: every texture, buffer, program and pass, counted at the drawing calls themselves ----
export function watch() {
  const P = WebGL2RenderingContext.prototype, W = window.watched = { textures: new Map(), renderbuffers: new Map(), buffers: new Map(), programs: 0, made: 0, slow: [], unknown: {}, peak: 0, passes: null, calls: null, uploads: null };
  const size = { 0x8058: 4, 0x8C43: 4, 0x8229: 1, 0x822B: 2, 0x8051: 3, 0x881A: 8, 0x822E: 4, 0x822D: 2, 0x822F: 4, 0x8230: 8, 0x8814: 16, 0x8C3A: 4, 0x81A5: 2, 0x81A6: 4, 0x8CAC: 4, 0x88F0: 4, 0x8234: 2, 0x8D76: 8, 0x8D70: 16, 0x8236: 4, 0x8232: 1, 0x9278: 1, 0x83F3: 1, 0x1908: 4, 0x1907: 3, 0x8227: 2, 0x1903: 1, 0x8C41: 3 };
  const name = { 0x8058: 'RGBA8', 0x8C43: 'SRGB8_ALPHA8', 0x8229: 'R8', 0x822B: 'RG8', 0x881A: 'RGBA16F', 0x822E: 'R32F', 0x822D: 'R16F', 0x822F: 'RG16F', 0x8C3A: 'R11F_G11F_B10F', 0x81A6: 'DEPTH24', 0x8CAC: 'DEPTH32F', 0x81A5: 'DEPTH16', 0x88F0: 'DEPTH24_STENCIL8', 0x8234: 'R16UI', 0x8D76: 'RGBA16UI', 0x8D70: 'RGBA32UI', 0x8236: 'R32UI', 0x9278: 'ETC2_EAC', 0x83F3: 'DXT5', 0x1908: 'RGBA' };
  const bound = new Map(); let unit = 0, rb = null, draw = null, read = null, program = null;
  const each = (f) => { const b = size[f]; if (!b) W.unknown['0x' + f.toString(16)] = (W.unknown['0x' + f.toString(16)] || 0) + 1; return b || 4; };
  const slot = (t) => t >= 0x8515 && t <= 0x851A ? 0x8513 : t, at = (t) => bound.get(slot(t) + ':' + unit), row = (o) => { let r = W.textures.get(o); if (!r) W.textures.set(o, r = { bytes: 0, note: '' }); return r; };
  const total = () => { let n = 0; for (const m of [W.textures, W.renderbuffers, W.buffers]) for (const r of m.values()) n += r.bytes; return n; }; W.total = total;
  const grown = () => { const t = total(); if (t > W.peak) { W.peak = t; W.peakAt = performance.now(); } };
  const over = (k, f) => { const own = P[k]; if (own) P[k] = function (...a) { return f.call(this, own, a); }; };
  const after = (k, f) => over(k, function (own, a) { const r = own.apply(this, a); f.call(this, a, r); return r; });
  const label = (f, w, h, d, n, s) => `${name[f] || '0x' + f.toString(16)} ${w}x${h}${d > 1 ? 'x' + d : ''}${n > 1 ? ' mips' : ''}${s ? ' ' + s + ' samples' : ''}`;
  const chain = (f, w, h, d, n, deep) => { let b = 0; for (let l = 0; l < n; l++) b += Math.max(1, w >> l) * Math.max(1, h >> l) * (deep ? Math.max(1, d >> l) : d) * each(f); return b; };
  after('activeTexture', ([u]) => { unit = u - 0x84C0; }); after('bindTexture', ([t, o]) => { bound.set(t + ':' + unit, o); });
  after('texStorage2D', ([t, n, f, w, h]) => { const o = at(t); if (!o) return; const faces = t === 0x8513 ? 6 : 1; Object.assign(row(o), { bytes: chain(f, w, h, faces, n), note: label(f, w, h, faces, n) }); grown(); });
  after('texStorage3D', ([t, n, f, w, h, d]) => { const o = at(t); if (!o) return; Object.assign(row(o), { bytes: chain(f, w, h, d, n, t === 0x806F), note: label(f, w, h, d, n) + (t === 0x806F ? ' volume' : ' layers') }); grown(); });
  after('texImage2D', (a) => { const o = at(a[0]); if (!o) return; const [w, h] = a.length > 6 ? [a[3], a[4]] : [a[5].videoWidth || a[5].width, a[5].videoHeight || a[5].height]; const r = row(o); if (!a[1]) { r.bytes = slot(a[0]) === 0x8513 ? r.faces = (r.faces || 0) + w * h * each(a[2]) : w * h * each(a[2]); r.note = label(a[2], w, h, 1, 1); } grown(); });
  after('generateMipmap', ([t]) => { const o = at(t); if (o && !/mips/.test(row(o).note)) { row(o).bytes *= 4 / 3; row(o).note += ' mips'; grown(); } });
  after('deleteTexture', ([o]) => W.textures.delete(o));
  after('bindRenderbuffer', ([, o]) => { rb = o; }); after('deleteRenderbuffer', ([o]) => W.renderbuffers.delete(o));
  after('renderbufferStorage', ([, f, w, h]) => { W.renderbuffers.set(rb, { bytes: w * h * each(f), note: label(f, w, h) }); grown(); });
  after('renderbufferStorageMultisample', ([, s, f, w, h]) => { W.renderbuffers.set(rb, { bytes: w * h * each(f) * Math.max(1, s), note: label(f, w, h, 1, 1, s) }); grown(); });
  const held = new Map(); after('bindBuffer', ([t, o]) => { held.set(t, o); }); after('deleteBuffer', ([o]) => W.buffers.delete(o)); after('bufferData', ([t, d]) => { const o = held.get(t); if (o) W.buffers.set(o, { bytes: typeof d === 'number' ? d : d?.byteLength || 0, note: 'buffer' }); grown(); });
  // What each framebuffer holds, so that a pass can be described by its size and formats.
  const frames = new Map(), into = (o) => { let r = frames.get(o); if (!r) frames.set(o, r = {}); return r; };
  after('framebufferTexture2D', ([t, p, , o]) => { const f = t === 0x8CA8 ? read : draw; if (f) into(f)[p] = o ? W.textures.get(o)?.note : null; });
  after('framebufferTextureLayer', ([t, p, o]) => { if (draw) into(draw)[p] = W.textures.get(o)?.note; });
  after('framebufferRenderbuffer', ([t, p, , o]) => { const f = t === 0x8CA8 ? read : draw; if (f) into(f)[p] = o ? W.renderbuffers.get(o)?.note : null; });
  let open = null; const pass = () => open ||= (() => { const p = { to: draw ? Object.values(into(draw)).filter(Boolean).join(' + ') : 'the page', cleared: 0, draws: 0, blits: 0, let_go: 0 }; W.passes?.push(p); return p; })();
  after('bindFramebuffer', ([t, o]) => { if (t !== 0x8CA8 && o !== draw) { draw = o; open = null; } if (t === 0x8CA8 || t === 0x8D40) read = o; if (t === 0x8D40) draw = o; });
  after('clear', ([m]) => { if (W.passes) { const p = pass(); if (!p.draws) p.cleared |= m; } }); after('blitFramebuffer', (a) => { if (W.passes) { pass().blits++; pass().mask = a[8]; } }); after('invalidateFramebuffer', () => { if (W.passes) pass().let_go++; });
  // Programs, and any drawing call that holds the page up.
  const tail = new Map();
  after('shaderSource', ([s, t]) => tail.set(s, t)); after('attachShader', ([p, s]) => { const t = tail.get(s) || ''; if (!/gl_Position/.test(t)) tail.set(p, t); });
  const tell = (k, ms) => { if (ms > 3) W.slow.push({ at: Math.round(performance.now()), call: k, ms: +ms.toFixed(1), program: W.kind(tail.get(program) || '') }); };
  W.kind = (t) => /uvec4 block/.test(t) ? 'block packing' : /cloudSheet=|layout\(location=1\) out highp vec4 far_/.test(t) ? 'cloud walk' : /Nine small pixels/.test(t) ? 'cloud lay' : /tuft\(/.test(t) ? 'land' : /foamNet\(vec2 p/.test(t) ? 'sea' : /mirror_/.test(t) ? 'pavement' : /fires\[2\]/.test(t) ? 'spray' : t.replace(/\s+/g, ' ').slice(-110);
  for (const k of ['createProgram', 'deleteProgram']) after(k, () => { if (k === 'createProgram') { W.programs++; W.made++; } else W.programs--; });
  for (const k of ['compileShader', 'linkProgram', 'getProgramParameter', 'getShaderInfoLog', 'getProgramInfoLog', 'getActiveUniform', 'getUniformLocation', 'useProgram']) over(k, function (own, a) { if (k === 'useProgram' || k === 'linkProgram' || k === 'getProgramParameter') program = a[0] || program; const s = performance.now(), r = own.apply(this, a); tell(k, performance.now() - s); return r; });
  for (const k of ['drawElements', 'drawArrays', 'drawElementsInstanced', 'drawArraysInstanced', 'readPixels', 'texSubImage2D', 'texSubImage3D', 'texStorage2D', 'texImage2D', 'generateMipmap', 'bufferData', 'compressedTexSubImage2D']) over(k, function (own, a) { if (/^draw/.test(k) && W.passes) pass().draws++; const s = performance.now(), r = own.apply(this, a); tell(k, performance.now() - s); return r; });
  // Every call by name while a frame is being counted.
  W.count = () => { const kept = {}; W.calls = {}; for (const k of Object.getOwnPropertyNames(P)) { const d = Object.getOwnPropertyDescriptor(P, k); if (typeof d.value !== 'function' || k === 'constructor') continue; kept[k] = d.value; P[k] = function (...a) { W.calls[k] = (W.calls[k] || 0) + 1; return d.value.apply(this, a); }; } return () => { for (const k in kept) P[k] = kept[k]; }; };
}

// ---- in the page ----
const POSES = { takeoff: 'takeoff', landing: 'landing', turn: { at: [2300, 40, 2900], heading: -46, pitch: 6, bank: -65, speed: 180, gear: 0, power: 1.12, swing: 0 }, 'coast-low': 'coast-low', 'in-cloud': { at: [-900, 890, 8540], heading: 8, pitch: 2, bank: 0, speed: 200, gear: 0, power: 1.12, swing: 0 }, cloud: 'cloud' };
export const poses = Object.keys(POSES);

export async function setup(slice) {
  const T = await import('../vendor/three.module.js'), { renderer, scene, aloft, clouds, land, jet, sea, finish, shared, shade } = slice, gl = renderer.getContext();
  const parts = {}; let points = null;
  { const own = finish.draw; finish.draw = function (what, view) { if (typeof what !== 'function' && what !== scene) points = what; return own.call(this, what, view); }; slice.draw(); delete finish.draw; }
  const meshes = (o) => { const l = []; o.traverse((m) => { if (m.isMesh || m.isPoints) l.push(m); }); return l; }, put = (k, o) => { (parts[k] ||= []).push(...meshes(o)); };
  for (const o of scene.children) {
    const m = meshes(o), order = m[0]?.renderOrder, text = m[0]?.material?.fragmentShader || '', vertex = m[0]?.material?.vertexShader || '';
    if (o === land.group) continue; else if (o === sea) put('sea', o); else if (o === jet.root || o === jet.loose) put('aircraft', o);
    else if (order === 9) put('sky', o); else if (order === 2.2 || order === 2.21) put('pavement', o); else if (order === 2.5) put('plants', o); else if (order === 1.5) put('rocks', o);
    else if (order === 1.6) put('field walls', o); else if (o.name) put('airfield', o); else if (/roads|DRIVE|texelFetch\(road/.test(vertex) || m[0]?.material?.uniforms?.roads) put('cars', o);
    else if (m.length) put(order > 9 ? 'streaks and pools' : 'town', o);
  }
  for (const o of aloft.children) if (o === jet.fire) put('flames', o); else put(o.renderOrder === 13 ? 'spray' : 'smoke', o);
  for (const o of points.children) put(o.material?.uniforms?.roads ? 'cars' : 'lamps', o);
  const landMeshes = () => land.group.children, off = (list) => { const l = [...list]; return () => { const was = l.map((m) => m.layers.mask); for (const m of l) m.layers.mask = 0; return () => l.forEach((m, i) => { m.layers.mask = was[i]; }); }; };
  // A second material kept beside the first, with the same uniforms and another fragment shader.
  const kept = new Map(), other = (m, tag, edit) => { const k = m.uuid + tag; if (!kept.has(k)) { const v = new T.ShaderMaterial(); for (const n of Object.keys(m)) if (n !== 'uuid') v[n] = m[n]; v.fragmentShader = edit(m.fragmentShader); if (v.fragmentShader === m.fragmentShader) throw new Error(`nothing to change for ${tag}`); kept.set(k, v); } return kept.get(k); };
  const swap = (list, tag, edit) => () => { const l = [...list()], was = l.map((m) => [m, m.material, m.onBeforeRender]); for (const [m, own, before] of was) { const v = other(own, tag, edit); m.material = v; m.onBeforeRender = function (...a) { before.apply(this, a); v.uniformsNeedUpdate = true; }; } return () => { for (const [m, own, before] of was) { m.material = own; m.onBeforeRender = before; } }; };
  const half = (list) => () => { const l = [...new Set(list.map((m) => m.geometry).filter((g) => g.isInstancedBufferGeometry))], was = l.map((g) => g.instanceCount); l.forEach((g, i) => { let v = was[i]; Object.defineProperty(g, 'instanceCount', { configurable: true, enumerable: true, get: () => v >> 1, set: (n) => { v = n; } }); g._half = () => v; }); return () => l.forEach((g) => { const v = g._half(); delete g.instanceCount; delete g._half; g.instanceCount = v; }); };
  const effect = (name) => () => { slice.set({ [name]: false }); return () => slice.set({ [name]: true }); }, both = (...f) => () => { const u = f.map((x) => x()); return () => u.reverse().forEach((x) => x()); };
  const size = (r) => () => { const was = renderer.getPixelRatio(), to = (v) => { renderer.setPixelRatio(v); renderer.setSize(innerWidth, innerHeight, false); renderer.getDrawingBufferSize(shared.resolution.value); }; to(r); return () => to(was); };
  const steps = 44, rough = clouds.walk.material.uniforms.rough.value, noClouds = () => { clouds.render = () => {}; return () => { delete clouds.render; }; };
  const waves = (keep) => (t) => { let n = 0; return t.replace(/^ wave\(vec2\(.*$/gm, (l) => (n++ % 2 || !keep ? '' : l)); };
  const P = (k) => parts[k] || [];
  const switches = {
    'clouds off': noClouds,
    'clouds: half the rays': () => { const was = clouds.part; clouds.part = was * Math.SQRT1_2; return () => { clouds.part = was; }; },
    'clouds: half the steps, twice as long': both(swap(() => [clouds.walk], 'half', (t) => t.replace(`i<${steps};`, `i<${steps / 2};`)), () => { rough.multiplyScalar(2); return () => rough.multiplyScalar(.5); }),
    'spray off': off(P('spray')), 'spray: half the steps': swap(() => P('spray'), 'half', (t) => t.replace('i<9;', 'i<5;').replace('/9.', '/5.')),
    'flames off': off(P('flames')),
    'sea off': off(P('sea')), 'sea: no waves': swap(() => P('sea'), 'still', waves(false)), 'sea: half the waves': swap(() => P('sea'), 'half', waves(true)),
    'land off': () => off(landMeshes())(), 'land: painted picture only': swap(() => landMeshes(), 'plain', (t) => t.slice(0, t.lastIndexOf('void main(){')) + 'void main(){vec4 t=texture2D(map,mix(vec2(.5/512.),vec2(511.5/512.),uvp));gl_FragColor=sent(lin(t.rgb)*DAY,vec3(0.),wp);}'),
    'surface sets off': effect('materials'), 'pavement off': off(P('pavement')), 'rocks off': off(P('rocks')),
    'shade off': effect('shade'), 'shade: under the aircraft only off': () => { const was = shade.casters; shade.casters = new Set(); return () => { shade.casters = was; }; }, 'glow off': effect('bloom'),
    'two samples': () => { finish.set({ samples: 2 }); return () => finish.set({ samples: 4 }); }, 'one sample': () => { finish.set({ samples: 0 }); return () => finish.set({ samples: 4 }); },
    'plants off': off(P('plants')), 'plants: half': half(P('plants')), 'town off': off([...P('town'), ...P('streaks and pools')]), 'lamps off': off(P('lamps')), 'lamps: half': half(P('lamps')), 'cars off': off(P('cars')), 'cars: half': half(P('cars')), 'airfield buildings off': off(P('airfield')),
    'aircraft off': both(off(P('aircraft')), off(P('flames'))), 'sky off': off(P('sky')),
    'size 1.25': size(1.25), 'size 1.0': size(1), 'size 0.5': size(.5),
    'everything off but the passes': both(() => off(landMeshes())(), ...Object.keys(parts).map((k) => off(P(k))), noClouds),
    'everything off': both(() => off(landMeshes())(), ...Object.keys(parts).map((k) => off(P(k))), noClouds, effect('shade'), effect('bloom')),
  };

  const px = new Uint8Array(4), bell = new MessageChannel(); let woken = null; bell.port1.onmessage = () => { const r = woken; woken = null; r?.(); }; const breathe = () => new Promise((r) => { woken = r; bell.port2.postMessage(0); });
  const clock = gl.getExtension('EXT_disjoint_timer_query_webgl2'), wait = () => gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
  const at = (l, k) => +[...l].sort((a, b) => a - b)[Math.min(l.length - 1, Math.floor(l.length * k))].toFixed(3), of = (l) => l.length ? [at(l, .5), at(l, .95)] : null;
  const answers = async (list) => { for (let k = 0; k < 400; k++) { if (list.every(({ q }) => gl.getQueryParameter(q, gl.QUERY_RESULT_AVAILABLE))) break; await new Promise((r) => setTimeout(r, 1)); } const broken = gl.getParameter(clock.GPU_DISJOINT_EXT); return list.map((e) => { const ms = !broken && gl.getQueryParameter(e.q, gl.QUERY_RESULT_AVAILABLE) ? gl.getQueryParameter(e.q, gl.QUERY_RESULT) / 1e6 : null; gl.deleteQuery(e.q); return { ...e, ms }; }); };
  // Frames as fast as they will go, each waited for, so that the card has no time to slow its clock.
  let rest = 4; // frames between two pauses for the browser: the frame after a pause is slower
  async function frames(n, warm = 12) {
    const asked = [], ms = [], cpu = []; let calls = 0, triangles = 0;
    for (let i = -warm; i < n; i++) {
      const q = clock && i >= 0 ? gl.createQuery() : null, start = performance.now(); if (q) gl.beginQuery(clock.TIME_ELAPSED_EXT, q); slice.draw(1 / 60); if (q) { gl.endQuery(clock.TIME_ELAPSED_EXT); asked.push({ q }); }
      const sent = performance.now(); wait(); const end = performance.now(); if (i >= 0) { ms.push(end - start); cpu.push(sent - start); } calls = renderer.info.render.calls; triangles = renderer.info.render.triangles; if (i % rest === 0) await breathe();
    }
    const gpu = clock ? (await answers(asked)).map((e) => e.ms).filter((v) => v != null) : []; return { gpu, ms, cpu, calls, triangles };
  }
  const sum = (r) => ({ gpu: of(r.gpu), frame: of(r.ms), script: of(r.cpu), calls: r.calls, triangles: r.triangles, n: r.gpu.length });

  async function hold(name) { const p = POSES[name], said = typeof p === 'string' ? await slice.pose(p) : await slice.follow(p); return { ...said, inside: +clouds.thickness(slice.camera.position).toFixed(4), height: Math.round(slice.camera.position.y + 82.6) }; }

  // Each switch between two runs of the whole picture, several times over. `drift` is how far those two runs lay apart.
  async function costs(name, { count = 60, rounds = 3, only = null, seen = null, pause = 4 } = {}) {
    rest = pause;
    const held = await hold(name), rows = {}, all = [], drifts = [], names = Object.keys(switches).filter((k) => !only || only.includes(k)), empty = []; let before = await frames(count, 60); all.push(before);
    for (let k = 0; k < rounds; k++) for (const n of names) {
      const undo = switches[n](), r = await frames(count, 16); if (!k && seen) await seen(n); undo(); const later = await frames(count, 16), mid = (l) => at(l, .5), row = rows[n] ||= { runs: [], less: [], lessFrame: [], less95: [] };
      const base = (mid(before.gpu.length ? before.gpu : before.ms) + mid(later.gpu.length ? later.gpu : later.ms)) / 2; drifts.push(Math.abs(mid(before.gpu.length ? before.gpu : before.ms) - mid(later.gpu.length ? later.gpu : later.ms)));
      row.runs.push(r); row.less.push(base - mid(r.gpu.length ? r.gpu : r.ms)); row.lessFrame.push((mid(before.ms) + mid(later.ms)) / 2 - mid(r.ms)); all.push(later); before = later;
    }
    const join = (l) => ({ gpu: l.flatMap((r) => r.gpu), ms: l.flatMap((r) => r.ms), cpu: l.flatMap((r) => r.cpu), calls: l[0].calls, triangles: l[0].triangles }), whole = sum(join(all)), out = {};
    for (const n in rows) { const r = rows[n], s = sum(join(r.runs)); out[n] = { ...s, saves: +at(r.less, .5).toFixed(2), between: [Math.min(...r.less), Math.max(...r.less)].map((v) => +v.toFixed(2)), savesFrame: +at(r.lessFrame, .5).toFixed(2), fewerCalls: whole.calls - s.calls, fewerTriangles: whole.triangles - s.triangles }; if (s.calls === whole.calls && s.triangles === whole.triangles) empty.push(n); }
    return { name, clock: !!clock, held, whole, drift: of(drifts), rows: out, sameCounts: empty };
  }

  // One frame cut into stretches, each with a timer of its own: passes by name, and the drawn world by what is being drawn.
  async function split(name, n = 120) {
    if (!clock) return null; await hold(name); let open = null, label = '', list = []; const undo = [];
    const go = (k) => { if (k === label && open) return; if (open) gl.endQuery(clock.TIME_ELAPSED_EXT); label = k; open = null; if (k) { open = gl.createQuery(); gl.beginQuery(clock.TIME_ELAPSED_EXT, open); list.push({ q: open, k }); } };
    const round = (o, k, f) => { const own = o[k], had = Object.hasOwn(o, k); o[k] = function (...a) { const was = label, to = f(...a); if (to) go(to); const r = own.apply(this, a); if (to) go(was); return r; }; undo.push(() => { if (had) o[k] = own; else delete o[k]; }); };
    const kinds = [['land', landMeshes()], ...Object.entries(parts)];
    for (const [k, l] of kinds) for (const m of l) { const own = m.onBeforeRender, had = Object.hasOwn(m, 'onBeforeRender'); m.onBeforeRender = function (...a) { go(k); own.apply(this, a); }; undo.push(() => { if (had) m.onBeforeRender = own; else delete m.onBeforeRender; }); }
    round(finish, 'draw', () => 'rest'); round(finish, 'pass', (k) => 'pass: ' + k); round(shade, 'render', () => 'pass: shade'); round(gl, 'blitFramebuffer', () => 'joining the samples');
    round(renderer, 'render', (s) => s === clouds.stage ? 'cloud walk' : s === clouds.over ? 'cloud lay' : null);
    const rows = {}, totals = [];
    for (let i = -20; i < n; i++) { list = []; label = ''; open = null; go('rest'); slice.draw(1 / 60); go(''); wait(); const got = await answers(list); if (i < 0) continue; const one = {}; for (const e of got) if (e.ms != null) one[e.k] = (one[e.k] || 0) + e.ms; for (const k in one) (rows[k] ||= []).push(one[k]); totals.push(Object.values(one).reduce((a, b) => a + b, 0)); }
    for (const u of undo.reverse()) u(); return { name, total: of(totals), queries: list.length, rows: Object.fromEntries(Object.entries(rows).map(([k, l]) => [k, of(l)]).sort((a, b) => b[1][0] - a[1][0])) };
  }

  // One frame's passes, calls and triangles, and everything held on the card and in the page.
  async function counts(name) {
    const held = await hold(name), W = window.watched; W.passes = []; const stop = W.count(); slice.draw(1 / 60); stop(); const passes = W.passes, held_ = memory(); W.passes = null;
    const triangles = {}, whole = [renderer.info.render.calls, renderer.info.render.triangles]; for (const n of ['land off', ...Object.keys(switches).filter((k) => / off$/.test(k) && k !== 'land off')]) { const undo = switches[n](); slice.draw(1 / 60); triangles[n] = [whole[0] - renderer.info.render.calls, whole[1] - renderer.info.render.triangles]; undo(); } slice.draw(1 / 60);
    return { name, held, calls: whole[0], triangles: whole[1], by: triangles, passes, api: Object.fromEntries(Object.entries(W.calls).sort((a, b) => b[1] - a[1])), apiTotal: Object.values(W.calls).reduce((a, b) => a + b, 0), programs: W.programs, listed: renderer.info.programs.length, ...held_ };
  }
  function memory() {
    const W = window.watched, by = (m) => { const o = {}; for (const r of m.values()) { const e = o[r.note] ||= [0, 0]; e[0]++; e[1] += r.bytes / 1048576; } return Object.entries(o).map(([k, [n, mb]]) => [k, n, +mb.toFixed(2)]).sort((a, b) => b[2] - a[2]); }, mb = (m) => +([...m.values()].reduce((n, r) => n + r.bytes, 0) / 1048576).toFixed(1);
    return { textureMB: mb(W.textures), renderbufferMB: mb(W.renderbuffers), bufferMB: mb(W.buffers), peakMB: +(W.peak / 1048576).toFixed(1), peakAt: Math.round(W.peakAt), textures: by(W.textures).slice(0, 40), renderbuffers: by(W.renderbuffers), unknown: W.unknown, images: images() };
  }
  // Pictures the page still holds in its own memory after they were sent.
  function images() {
    const seen = new Map(), look = (v) => { if (v?.isTexture && !v.isRenderTargetTexture && !seen.has(v)) { const i = [v.image].flat()[0], w = i?.width, h = i?.height; seen.set(v, !i ? 0 : i.data ? i.data.byteLength : w && h ? w * h * 4 : 0); } else if (Array.isArray(v)) v.forEach(look); };
    for (const s of [scene, aloft, points, clouds.stage]) s.traverse((o) => { for (const m of [o.material].flat()) if (m?.uniforms) for (const u of Object.values(m.uniforms)) look(u.value); });
    return { MB: +([...seen.values()].reduce((a, b) => a + b, 0) / 1048576).toFixed(1), largest: [...seen].map(([t, b]) => [`${[t.image].flat()[0]?.constructor?.name} ${t.image?.width}x${t.image?.height}${t.image?.depth ? 'x' + t.image.depth : ''}`, +(b / 1048576).toFixed(1)]).sort((a, b) => b[1] - a[1]).slice(0, 12) };
  }
  const found = Object.fromEntries(Object.entries(parts).map(([k, l]) => [k, l.map((m) => m.name || m.renderOrder).slice(0, 12)]));
  return { costs, split, counts, hold, memory, found, switches: Object.keys(switches), clock: !!clock, frames };
}
