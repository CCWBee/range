"""Smoke, dust and water: twelve different volumes marched head on, each keeping how much light reaches the eye from six
sides, how thick it is, and where fire inside it shows.

    python tools/shared_ground_smoke.py

Writes rebuild/shared/ground/smoke/a.webp (from left, right, above; thickness) and b.webp (from below, behind, the front;
fire), four cells by three, the same at half size for a phone, and smoke.json. Cover is worked out from thickness, so a
puff can be worn away as it ages without its edge going hard.
"""
import json, math, os, shutil, time
import numpy as np
from numba import njit, prange, set_num_threads
from PIL import Image
from shared_ground_noise import fbm3, n3, ridge2, sst
from shared_ground_site import HOME

CELL, COLUMNS, ROWS = 384, 4, 3
DEEP = 4.0                # the optical depth of a full code of thickness
# name, sort of body, seed, height over width, how hard its edge is, how much light it keeps while scattering
SHAPES = [('billow a', 0, 301, 1.0, 5.2, .55), ('billow b', 0, 338, .92, 5.2, .55), ('billow c', 0, 377, 1.06, 4.6, .55),
          ('roll a', 1, 412, .86, 4.4, .55), ('roll b', 1, 455, 1.0, 4.0, .55), ('clods a', 2, 490, 1.0, 4.6, .55), ('clods b', 2, 533, .90, 4.2, .55),
          ('dust bank', 3, 571, .55, 3.2, .62), ('wisp', 4, 612, .80, 1.8, .75), ('trail', 5, 655, .62, 2.4, .70),
          ('water column', 6, 701, 1.0, 4.2, .62), ('water curtain', 7, 744, .80, 2.3, .66)]

@njit(cache=True)
def dens(x, y, z, sort, s, tall, hard, octs):
    """Density inside the unit ball: a body, torn by noise, that is nothing before it reaches the edge of its cell."""
    e = max(abs(x), abs(y)); side = math.sqrt(x * x + y * y)
    if e > .95 or side > 1.02: return 0.
    if sort <= 4:
        a = .20 if sort < 3 else .24; k = 1.6 if sort < 3 else 1.9
        wx = x + a * n3(x * k, y * k, z * k, s + 50); wy = (y + a * n3(x * k + 9, y * k, z * k, s + 51)) / tall; wz = z + a * n3(x * k, y * k + 9, z * k, s + 52)
        if sort == 1: q = .9 * (wy + .1); wx, wy = wx * math.cos(q) - wy * math.sin(q), wx * math.sin(q) + wy * math.cos(q)   # rolled over on itself
        r = math.sqrt(wx * wx + wy * wy + wz * wz)
        if r > 1.35: return 0.
        f = 2.2 if sort < 3 else 2.7 if sort == 3 else 1.9
        # Rounded heads: the noise is folded so that it swells outwards and creases inwards.
        n = 0.; amp = 1.; tot = 0.; g = f; left = octs
        while left > 0:
            w = min(1., left); v = n3(wx * g + 3.1 * tot, wy * g + 1.7 * tot, wz * g, s + int(g)); v = (3.4 * abs(v) - .75) if sort < 2 else v if sort > 2 else .6 * v + .4 * (3.4 * abs(v) - .75); n += amp * w * v; tot += amp; amp *= .56; g *= 2.03; left -= 1
        n /= 2.1
        b = .74 - r * (1.05 if sort < 4 else .92) + n * (.60 if sort < 2 else 1.0 if sort < 4 else .95) - (.08 if sort < 2 else .05 if sort < 4 else .16)
        if sort == 2 and octs > 2:   # clods thrown clear of the body
            g = fbm3(x * 9, y * 9, z * 9, s + 90, 2., .5); b = max(b, (g - .46) * 2.2 * (1 - sst(.55, .86, side)))
        if sort == 3: b *= sst(-.62, -.35, y) * (1 - .5 * sst(-.1, .5, y))
    elif sort == 5:   # a rope of vapour with knots in it, running up the cell
        wx = x + .16 * n3(1.3, y * 1.7, 0., s) + .10 * n3(x * 3, y * 3, z * 3, s + 1); wz = z + .16 * n3(7.3, y * 1.7, 0., s + 2); r = math.sqrt(wx * wx + wz * wz) / (.30 + .10 * n3(3., y * 2.3, 1., s + 3)); b = .75 - r * .8 + .75 * fbm3(x * 3.1, y * 2.3, z * 3.1, s + 4, octs, .56); b *= 1 - sst(.62, .90, abs(y))
    elif sort == 6:   # a bundle of jets, wide at the foot and ragged at the head
        up = (y + .92) / 1.75
        if up < 0 or up > 1.02: return 0.
        rad = .30 + .20 * (1 - up) ** 2 + .26 * sst(.45, 1., up); r = math.sqrt(x * x + z * z) / rad; q = math.atan2(z, x)
        jet = n3(math.cos(q) * 3.4 + 5, math.sin(q) * 3.4, up * .8 + r, s) + .5 * n3(x * 9, y * 1.6, z * 9, s + 5); head = .80 + .30 * n3(x * 5, 2., z * 5, s + 7)
        b = .95 - r * .95 + .62 * jet + .55 * fbm3(x * 5, y * 2.2, z * 5, s + 9, octs, .58) - 1.5 * sst(head - .22, head + .04, up); b *= sst(0., .22, up + .10 * n3(x * 4, 3., z * 4, s + 11))
    else:             # falling water: long threads, thinner as they drop
        up = (y + .80) / 1.6
        if up < 0 or up > 1: return 0.
        r = math.sqrt(x * x + z * z) / (.78 - .10 * up); t = n3(x * 8 + 1.1 * n3(x * 2, y * 1.2, z * 2, s), y * .9, z * 8, s + 1) + .55 * n3(x * 19, y * 1.8, z * 19, s + 2)
        b = .55 - r * .72 + .80 * t + .32 * fbm3(x * 5, y * 2, z * 5, s + 3, octs, .55) - .25 * (1 - up); b *= sst(0., .25, up) * (1 - sst(.72, 1., up))
    if b <= 0: return 0.
    edge = 1 - sst(.70, .95, side) if sort != 6 else (1 - sst(.62, .90, abs(x))) * (1 - sst(.80, .95, abs(y)))
    return min(1.6, b) * edge * hard

@njit(cache=True, parallel=True)
def march(N, sort, s, tall, hard, keep, out):
    G = 80; grid = np.zeros((G, G, G), np.float32); hot = np.zeros((G, G, G), np.float32); d = 2. / G
    for a in prange(G):
        for b in range(G):
            for c in range(G):
                x, y, z = -1 + d * (a + .5), -1 + d * (b + .5), -1 + d * (c + .5); grid[a, b, c] = dens(x, y, z, sort, s, tall, hard, 4.)
                # Fire sits in the heart and climbs the creases.
                h = 1 - math.sqrt(x * x + (y + .12) ** 2 + z * z) * 1.55 + .75 * n3(x * 2.6, y * 2.6 - .4, z * 2.6, s + 70); hot[a, b, c] = max(0., h)
    L = np.zeros((6, G, G, G), np.float32)
    for a in prange(G):
        for b in range(G):
            t = u = v = w = p = q = 0.
            for c in range(G):
                e = G - 1 - c
                t += grid[c, a, b] * d; L[0, c, a, b] = t; u += grid[e, a, b] * d; L[1, e, a, b] = u; v += grid[a, e, b] * d; L[2, a, e, b] = v
                w += grid[a, c, b] * d; L[3, a, c, b] = w; p += grid[a, b, c] * d; L[4, a, b, c] = p; q += grid[a, b, e] * d; L[5, a, b, e] = q
    octs = math.log2(N / 3.2); M = 110
    for j in prange(N):
        y = 1 - 2 * (j + .5) / N; got = np.zeros(6)
        for i in range(N):
            x = -1 + 2 * (i + .5) / N; T = 1.; got[:] = 0.; fire = 0.; thick = 0.; jit = (math.sin(i * 12.9898 + j * 78.233) * 43758.5453) % 1.
            for k in range(M):
                z = 1 - 2 * (k + jit) / M; q = dens(x, y, z, sort, s, tall, hard, octs)
                if q <= .002: continue
                tau = q * 2. / M * 2.; thick += tau; a = 1 - math.exp(-tau)
                fx, fy, fz = (x + 1) / 2 * G - .5, (y + 1) / 2 * G - .5, (z + 1) / 2 * G - .5
                x0, y0, z0 = min(G - 2, max(0, int(fx))), min(G - 2, max(0, int(fy))), min(G - 2, max(0, int(fz))); ux, uy, uz = min(1., max(0., fx - x0)), min(1., max(0., fy - y0)), min(1., max(0., fz - z0))
                for l in range(7):
                    v = 0.
                    for m in range(8):
                        ia, ib, ic = m & 1, m >> 1 & 1, m >> 2; w = (ux if ia else 1 - ux) * (uy if ib else 1 - uy) * (uz if ic else 1 - uz); v += (L[l, x0 + ia, y0 + ib, z0 + ic] if l < 6 else hot[x0 + ia, y0 + ib, z0 + ic]) * w
                    # Straight light, and the slower fall of light that has bounced about inside.
                    if l < 6: got[l] += T * a * ((1 - .55 * keep) * math.exp(-v * 3.4) + .55 * keep * math.exp(-v * .8))
                    else: fire += T * a * max(0., v * (1 + 1.3 * abs(n3(x * 7, y * 7 - 2, z * 7, s + 71)) + .9 * abs(n3(x * 15, y * 15, z * 15, s + 72))) - .16) if v > 0 else 0.
                T *= 1 - a
            al = max(1 - T, 1e-4)
            for l in range(6): out[j, i, l] = got[l] / al
            out[j, i, 6] = thick; out[j, i, 7] = fire / al

def spread(a, cover, n=40):
    """Colours carried out past the edge, so that a filtered or compressed edge never picks up an empty texel."""
    v = a * cover[..., None]; w = cover.copy(); fill = a.copy(); done = cover > .02
    for _ in range(n):
        for ax in (0, 1):
            v = v + np.roll(v, 1, ax) + np.roll(v, -1, ax); w = w + np.roll(w, 1, ax) + np.roll(w, -1, ax)
        top = w.max(); v /= top; w /= top; new = ~done & (w > 1e-7); fill[new] = (v / np.maximum(w, 1e-9)[..., None])[new]; done |= new
        if done.all(): break
    return fill

def build():
    t0 = time.time(); N = CELL; out = f'{HOME}/smoke'; shutil.rmtree(out, ignore_errors=True); os.makedirs(out); A = np.zeros((ROWS * N, COLUMNS * N, 8), 'f4'); rows = []
    for k, (name, sort, seed, tall, hard, keep) in enumerate(SHAPES):
        o = np.zeros((N, N, 8), 'f4'); march(N, sort, seed, tall, hard, keep, o); cover = 1 - np.exp(-o[..., 6])
        o[..., [0, 1, 2, 3, 4, 5, 7]] = spread(o[..., [0, 1, 2, 3, 4, 5, 7]], cover); at = slice(k // COLUMNS * N, k // COLUMNS * N + N), slice(k % COLUMNS * N, k % COLUMNS * N + N); A[at] = o
        ys, xs = np.nonzero(cover > .1); box = [round(float(v), 3) for v in (xs.min() / N, ys.min() / N, (xs.max() + 1) / N, (ys.max() + 1) / N)]; rows.append(dict(name=name, box=box))
    A[..., 6] = np.clip(A[..., 6] / DEEP, 0, 1) ** .5; A[..., 7] = np.clip(A[..., 7], 0, 1)
    sizes = {}
    for size, n in (('full', 1), ('half', 2)):
        B = A if n == 1 else A.reshape(ROWS * N // 2, 2, COLUMNS * N // 2, 2, 8).mean((1, 3)); q = np.floor(np.clip(B, 0, 1) * 255 + .5).astype('u1')
        q[..., 6][q[..., 6] < 6] = 0
        for f, c in (('a', [0, 1, 2, 6]), ('b', [3, 4, 5, 7])): Image.fromarray(q[..., c], 'RGBA').save(f'{out}/{f}{"" if n == 1 else ".half"}.webp', quality=88, alpha_quality=92, method=6, exact=True)
        sizes[size] = dict(cell=N // n, bytes=sum(os.path.getsize(f'{out}/{f}{"" if n == 1 else ".half"}.webp') for f in 'ab'))
    info = json.load(open(f'{HOME}/smoke.recipes.json', encoding='utf8')); info = dict(about='Twelve lit volumes, four cells by three, and how each blast is put together from them.', columns=COLUMNS, rows=ROWS, sizes=sizes, deep=DEEP, channels=dict(a=['left', 'right', 'above', 'thickness'], b=['below', 'behind', 'front', 'fire']), shapes=rows, **info)
    with open(f'{HOME}/smoke.json', 'w', encoding='utf8', newline='\n') as f: f.write(json.dumps(info, separators=(',', ':')) + '\n')
    print('smoke', f'{time.time() - t0:.0f} s', sizes); return ['smoke.json'] + [f'smoke/{f}{h}.webp' for f in 'ab' for h in ('', '.half')]

if __name__ == '__main__': set_num_threads(8); build()
