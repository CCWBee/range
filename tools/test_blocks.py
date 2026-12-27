"""Packs ground tiles with the picture's own block shaders, offscreen, and reads the blocks back with another program's decoder.
Run: python tools/test_blocks.py [--tiles 30]   (needs moderngl, numpy and Pillow; not in the chain)

What is held is what the ground's shader makes of the paint: how much of a tile changes from soil to road or from bare to grown, by
patches of 4 by 4, since a level or two of blue in dark paint is enough for that. The plain kind of block is shown failing it."""
import argparse, glob, io, os, random, re, struct, sys
import moderngl, numpy as np
from PIL import Image

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
SOURCE = open(os.path.join(ROOT, 'rebuild/picture/squeeze.js'), encoding='utf8').read()
part = lambda name: re.search(r"const %s = `(.*?)`;" % name, SOURCE, re.S)[1]
VERTEX = '#version 330\nvoid main(){vec2 p=vec2(gl_VertexID==1?3.:-1.,gl_VertexID==2?3.:-1.);gl_Position=vec4(p,0.,1.);}'
KINDS = {'BC7': 98, 'DXT': 77}
ctx = moderngl.create_standalone_context()
programs = {k: ctx.program(vertex_shader=VERTEX, fragment_shader=part(k).replace('${HEAD}', part('HEAD')).replace('#version 300 es', '#version 330')) for k in KINDS}


def packed(kind, a):
    n = a.shape[0]; p = programs[kind]; t = ctx.texture((n, n), 4, a.tobytes()); t.use(0); p['map'] = 0; p['level'] = 0
    o = ctx.texture((n // 4, n // 4), 4, dtype='u4'); o.filter = (moderngl.NEAREST, moderngl.NEAREST)
    f = ctx.framebuffer([o]); f.use(); ctx.viewport = (0, 0, n // 4, n // 4); ctx.vertex_array(p, []).render(moderngl.TRIANGLES, vertices=3)
    head = b'DDS ' + struct.pack('<7I', 124, 0x81007, n, n, n * n, 0, 1) + bytes(44) + struct.pack('<2I4s5I', 32, 4, b'DX10', 0, 0, 0, 0, 0) + struct.pack('<5I', 0x1000, 0, 0, 0, 0) + struct.pack('<5I', KINDS[kind], 3, 0, 1, 0)
    raw = o.read(); [x.release() for x in (t, o, f)]
    return np.asarray(Image.open(io.BytesIO(head + raw)).convert('RGBA'))


def smooth(a, b, x): t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)


# As land.js has them.
def told(a):
    c = a[..., :3] / 255.; c = np.where(c <= .04045, c / 12.92, ((c + .055) / 1.055) ** 2.4); wet = a[..., 3] / 255.; blue = c[..., 2] / np.maximum(1e-4, c[..., 0])
    return {'road': smooth(.80, .93, blue) * (1 - smooth(.75, .95, wet)), 'grown': smooth(.50, .66, 1 - blue) * (1 - smooth(.2, .6, wet)), 'wet': wet}


if __name__ == '__main__':
    ask = argparse.ArgumentParser(); ask.add_argument('--tiles', type=int, default=30); few = ask.parse_args().tiles
    random.seed(3); names = [f for f in sorted(glob.glob(os.path.join(ROOT, 'rebuild/picture/land/*.tile'))) if os.path.basename(f)[0] in '67']; miss, off = {}, {}
    for f in random.sample(names, few):
        d = open(f, 'rb').read(); a = np.asarray(Image.open(io.BytesIO(d[12 + struct.unpack('<I', d[:4])[0]:])).convert('RGBA')).copy(); was = told(a)
        for k in KINDS:
            b = packed(k, a); now = told(b); off.setdefault(k, []).append(np.abs(b[..., :3].astype(int) - a[..., :3]).mean())
            for t in was: miss.setdefault((k, t), []).append((np.abs((now[t] - was[t]).reshape(128, 4, 128, 4).mean((1, 3))) > .15).mean() * 100)
    good = {}
    for k in KINDS:
        parts = {t: np.mean(miss[k, t]) for t in ('road', 'grown', 'wet')}; good[k] = np.mean(off[k]) < .8 and max(parts.values()) < 2
        print(k, 'levels off %.2f;' % np.mean(off[k]), 'patches told wrong:', ', '.join('%s %.2f%%' % p for p in parts.items()))
    print('PASS' if good['BC7'] and not good['DXT'] else 'FAIL', 'the finer blocks keep the ground as painted, and the plain ones are seen not to'); sys.exit(not (good['BC7'] and not good['DXT']))
