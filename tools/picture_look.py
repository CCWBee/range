"""Pictures of the page without a browser: node runs the page itself and this draws what it asks for, offscreen, with
the shaders exactly as the page sends them. For looking; a browser still has the last word on errors and times.
Run: python tools/picture_look.py --out out/look/NAME [--poses ramp,landing] [--views name:x:y:z:heading:tilt[:fov],...]
     [--tier phone] [--size 1920x1080] [--eval "return slice.measure()"]
Needs moderngl (for the context) and Pillow."""
import argparse, ctypes, io, json, os, struct, subprocess, sys
import moderngl, numpy as np
from PIL import Image
Image.MAX_IMAGE_PIXELS = None
HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.dirname(HERE)
p = argparse.ArgumentParser(); p.add_argument('--out', required=True); p.add_argument('--poses', default=''); p.add_argument('--views', default=''); p.add_argument('--tier', default='desktop'); p.add_argument('--size', default='1920x1080'); p.add_argument('--eval', action='append', default=[]); p.add_argument('--query', default=''); p.add_argument('--page', default='rebuild/picture/main.js')
a = p.parse_args(); W, H = map(int, a.size.split('x')); out = os.path.abspath(a.out); os.makedirs(out, exist_ok=True)
steps = [dict(name=n, run=f"return await slice.pose('{n}')", save=f'{out}/{n}.png') for n in a.poses.split(',') if n]
for v in filter(None, a.views.split(',')):
    n, *k = v.split(':'); steps.append(dict(name=n, run=f"return await slice.view({','.join(k)})", save=f'{out}/{n}.png'))
# An eval that starts with @name also saves the picture it leaves behind.
steps += [dict(name=e[1:].split(' ', 1)[0], run=e.split(' ', 1)[1], save=f"{out}/{e[1:].split(' ', 1)[0]}.png") if e.startswith('@') else dict(name='eval', run=e) for e in a.eval]
ctx = moderngl.create_standalone_context(require=430)
dll = ctypes.WinDLL('opengl32'); dll.wglGetProcAddress.restype = ctypes.c_void_p; dll.wglGetProcAddress.argtypes = [ctypes.c_char_p]; known = {}
class Call(ctypes._CFuncPtr): _flags_, _restype_ = 0, ctypes.c_int
def G(name):
    f = known.get(name)
    if f is None:
        at = dll.wglGetProcAddress(('gl' + name[0].upper() + name[1:]).encode())
        f = Call(at) if at and at > 3 else getattr(dll, 'gl' + name[0].upper() + name[1:]); known[name] = f
    return f
for always in (0x8DB9, 0x884F): G('enable')(always)     # a page's colours are encoded on writing and its cubes have no seams
F, D, V = ctypes.c_float, ctypes.c_double, ctypes.c_void_p
def geti(name, *args): v = ctypes.c_int(); G(name)(*args, ctypes.byref(v)); return v.value
objects, images = {0: 0}, {}; flipped = [False]
def make(kind):
    one = ctypes.c_uint(); G('gen' + kind)(1, ctypes.byref(one)); return one.value
SIZE = [W, H]; screen = [0, 0]
def target():
    for i, samples in enumerate((4, 0)):
        f = make('Framebuffers'); G('bindFramebuffer')(0x8D40, f)
        for at, fmt in ((0x8CE0, 0x8058), (0x8D00, 0x81A6)):
            r = make('Renderbuffers'); G('bindRenderbuffer')(0x8D41, r); G('renderbufferStorageMultisample')(0x8D41, samples, fmt, *SIZE); G('framebufferRenderbuffer')(0x8D40, at, 0x8D41, r)
        screen[i] = f
    G('bindFramebuffer')(0x8D40, screen[0]); G('viewport')(0, 0, *SIZE)
def resolve(): G('bindFramebuffer')(0x8CA8, screen[0]); G('bindFramebuffer')(0x8CA9, screen[1]); G('blitFramebuffer')(0, 0, *SIZE, 0, 0, *SIZE, 0x4000, 0x2600); G('bindFramebuffer')(0x8D40, screen[1])
bound = {0x8D40: 0, 0x8CA8: 0, 0x8CA9: 0}
def text(name, k): n = ctypes.c_int(); b = ctypes.create_string_buffer(20000); G(name)(k, 20000, ctypes.byref(n), b); return b.value.decode(errors='replace')
BYTES = {5120: 1, 5121: 1, 5122: 2, 5123: 2, 5124: 4, 5125: 4, 5126: 4, 5131: 2}; PARTS = {6403: 1, 36244: 1, 33319: 2, 33320: 2, 6407: 3, 6408: 4, 36249: 4}
def floats(name): return name.startswith('uniform') and ('f' in name[7:] or 'Matrix' in name)
NATIVE = {'Buffer': 'Buffers', 'Framebuffer': 'Framebuffers', 'Renderbuffer': 'Renderbuffers', 'Texture': 'Textures', 'VertexArray': 'VertexArrays'}
report = {'calls': 0, 'errors': 0}
def do(name, v, blob):
    if name.startswith('create'):
        kind = name[6:]; objects[v[0]] = make(NATIVE[kind]) if kind in NATIVE else G(name)(*v[1:]); return
    if name.startswith('delete'):
        kind, k = name[6:], objects.pop(v[0], 0)
        if kind in NATIVE: G('delete' + NATIVE[kind])(1, ctypes.byref(ctypes.c_uint(k)))
        else: G(name)(k)
        return
    if name == 'size': return target()
    if name == 'drawBuffers': return G(name)(v[0], blob)
    if name == 'readPixelsInto': return G('readPixels')(*v[:6], V(v[6]))
    if name == 'dropImage': images.pop(v[0], None); return
    if name == 'shaderSource': s = ctypes.c_char_p(blob); n = ctypes.c_int(len(blob)); return G(name)(objects[v[0]], 1, ctypes.byref(s), ctypes.byref(n))
    if name in ('compileShader', 'linkProgram', 'useProgram', 'bindVertexArray'): return G(name)(objects[v[0]])
    if name in ('attachShader', 'detachShader'): return G(name)(objects[v[0]], objects[v[1]])
    if name in ('bindBuffer', 'bindTexture', 'bindRenderbuffer'): return G(name)(v[0], objects[v[1]])
    if name == 'bindBufferBase': return G(name)(v[0], v[1], objects[v[2]])
    if name == 'bindAttribLocation': return G(name)(objects[v[0]], v[1], v[2].encode())
    if name == 'bindFramebuffer': bound[v[0]] = v[1]; return G(name)(v[0], objects[v[1]] if v[1] else screen[0])
    if name == 'framebufferTexture2D': return G(name)(v[0], v[1], v[2], objects[v[3]], v[4])
    if name == 'framebufferTextureLayer': return G(name)(v[0], v[1], objects[v[2]], v[3], v[4])
    if name == 'framebufferRenderbuffer': return G(name)(v[0], v[1], v[2], objects[v[3]])
    if name == 'bufferData': return G(name)(v[0], V(v[1]), blob, v[2])
    if name == 'bufferSubData': return G(name)(v[0], V(v[1]), V(len(blob)), blob)
    if name == 'vertexAttribPointer': return G(name)(v[0], v[1], v[2], int(v[3]), v[4], V(v[5]))
    if name == 'vertexAttribIPointer': return G(name)(*v[:4], V(v[4]))
    if name in ('drawElements', 'drawElementsInstanced'): return G(name)(v[0], v[1], v[2], V(v[3]), *v[4:])
    if name == 'pixelStorei':
        if v[0] == 37440: flipped[0] = bool(v[1])
        if v[0] < 37440: G(name)(v[0], int(v[1]))
        return
    if name in ('clearColor', 'blendColor'): return G(name)(*map(F, v))
    if name == 'clearDepth': return G(name)(D(v[0]))
    if name == 'polygonOffset': return G(name)(F(v[0]), F(v[1]))
    if name == 'lineWidth': return
    if name == 'texParameterf': return G(name)(v[0], v[1], F(v[2]))
    if name.startswith('uniformMatrix'): return G(name)(v[0], len(blob) // (4 * int(name[13]) ** 2), int(v[1]), blob)
    if name.startswith('uniform') and name.endswith('v'): return G(name)(v[0], len(blob) // (4 * int(name[7])), blob)
    if floats(name): return G(name)(v[0], *map(F, v[1:]))
    if name.startswith('vertexAttrib') and name.endswith('fv'): return G(name)(v[0], blob)
    if name.startswith('clearBuffer'): return G(name)(v[0], v[1], blob)
    if name.startswith(('tex', 'compressedTex')) and 'Image' in name:
        three = '3D' in name; sub = 'Sub' in name
        if v and isinstance(v[-1], dict):
            im = images[v.pop()['image']]; im = im[::-1] if flipped[0] else im; blob = im.tobytes(); fmt, kind = v[-2:]; h, w = im.shape[:2]
            if fmt != 6408: blob = im[..., :PARTS[fmt]].tobytes()
            G('pixelStorei')(3317, 1)
            if sub and len(v) == 6 and not three: return G(name)(*v[:4], w, h, fmt, kind, blob)
            if not sub and len(v) == 5: return G(name)(v[0], v[1], v[2], w, h, 0, fmt, kind, blob)
            return G(name)(*v, blob)
        if name.startswith('compressed'): return G(name)(*v[:-1], V(v[-1])) if not blob else G(name)(*v, len(blob), blob)
        if name == 'texImage2D' and isinstance(v[-1], int) and len(v) == 9 and blob is None: v = v[:8]
        return G(name)(*v, blob)
    # A browser cuts a fraction off a whole number argument.
    return G(name)(*map(int, v))
def answer(name, v, blob):
    if name == 'image':
        im = Image.open(io.BytesIO(blob)); im = im.convert('RGBA')
        if v[1]: im = Image.merge('RGBA', [b.resize((v[1], v[2]), Image.LANCZOS) for b in im.split()])
        images[v[0]] = np.asarray(im); return [im.width, im.height]
    if name == 'copyImage':
        im = images[v[1]]
        if v[4]: x, y, w, h = v[4]; im = im[y:y + h, x:x + w]
        if v[2]: im = np.dstack([np.asarray(Image.fromarray(im[..., k]).resize((v[2], v[3]), Image.LANCZOS)) for k in range(4)])
        images[v[0]] = im; return [im.shape[1], im.shape[0]]
    if name == 'pixels': k, x, y, w, h = v; return images[k][y:y + h, x:x + w].tobytes()
    if name == 'finish': G('finish')(); return 0
    if name == 'getProgramParameter': return geti('getProgramiv', objects[v[0]], v[1])
    if name == 'getShaderParameter': return geti('getShaderiv', objects[v[0]], v[1])
    if name in ('getShaderInfoLog', 'getProgramInfoLog'): return text(name, objects[v[0]])
    if name in ('getActiveUniform', 'getActiveAttrib'):
        n, s, t = ctypes.c_int(), ctypes.c_int(), ctypes.c_uint(); b = ctypes.create_string_buffer(300); G(name)(objects[v[0]], v[1], 300, ctypes.byref(n), ctypes.byref(s), ctypes.byref(t), b); return [b.value.decode(), s.value, t.value]
    if name in ('getUniformLocation', 'getAttribLocation'): return G(name)(objects[v[0]], v[1].encode())
    if name == 'readPixels':
        x, y, w, h, f, t = v
        if not bound[0x8D40]: resolve()
        b = ctypes.create_string_buffer(w * h * PARTS[f] * BYTES[t]); G('pixelStorei')(3333, 1); G('readPixels')(x, y, w, h, f, t, b); 
        if not bound[0x8D40]: G('bindFramebuffer')(0x8D40, screen[0])
        return b.raw
    if name == 'save':
        resolve(); b = ctypes.create_string_buffer(SIZE[0] * SIZE[1] * 4); G('pixelStorei')(3333, 1); G('readPixels')(0, 0, *SIZE, 6408, 5121, b); G('bindFramebuffer')(0x8D40, objects[bound[0x8D40]] if bound[0x8D40] else screen[0])
        Image.fromarray(np.frombuffer(b.raw, 'u1').reshape(SIZE[1], SIZE[0], 4)[::-1, :, :3]).save(v[0]); print('wrote', v[0], flush=True); return 0
ASKS = {'image', 'copyImage', 'pixels', 'finish', 'getProgramParameter', 'getShaderParameter', 'getShaderInfoLog', 'getProgramInfoLog', 'getActiveUniform', 'getActiveAttrib', 'getUniformLocation', 'getAttribLocation', 'readPixels', 'save'}
job = dict(width=W, height=H, tier=a.tier, query=a.query, page=os.path.join(ROOT, a.page), steps=steps)
child = subprocess.Popen(['node', '--max-old-space-size=3000', os.path.join(HERE, 'picture_look.mjs'), json.dumps(job)], stdin=subprocess.PIPE, stdout=subprocess.PIPE, bufsize=1 << 20)
read, code = child.stdout.read, 1
try:
    while True:
        h = read(8)
        if len(h) < 8: break
        n, m = struct.unpack('<II', h); name, *v = json.loads(read(n)); blob = read(m) if m else None; report['calls'] += 1
        if name == 'quit': code = 0; child.stdin.write(struct.pack('<II', 1, 0) + b'0'); child.stdin.flush(); break
        if name in ASKS:
            r = answer(name, v, blob); raw = r if isinstance(r, bytes) else b''; said = b'0' if raw else json.dumps(r).encode(); child.stdin.write(struct.pack('<II', len(said), len(raw)) + said + raw); child.stdin.flush()
        else:
            try: do(name, v, blob)
            except Exception as e: print('call', name, v, repr(e)[:200], flush=True); report['errors'] += 1
        if report['errors'] < 12:
            e = G('getError')()
            if e: report['errors'] += 1; print(f'GL error {e:#x} after {name} {str(v)[:160]}', flush=True)
finally: child.wait(20) if code == 0 else child.kill()
print(report); sys.exit(code or child.returncode or (1 if report['errors'] else 0))
