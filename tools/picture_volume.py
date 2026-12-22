"""Two small baked maps the page builds near detail from.
volume.webp: a cube of cloud structure, 128 to a side, laid out as 16 by 8 slices: red is billowed lobes, green
fine curled wisps. The cube wraps, and the page reads it at unrelated scales and angles inside hand-laid banks, so no
piece of cloud comes round twice.
verge.png: distance from the edge of the airfield's pavement, 0 at the edge, 255 at 40 m, over the airfield.
Run: python tools/picture_volume.py OUTDIR"""
import sys, json
import numpy as np, cv2
from numba import njit, prange, set_num_threads
from PIL import Image
sys.path.insert(0, __file__.rsplit('picture_volume', 1)[0])
from picture_noise import h2, g3, sst
N = 128

@njit(cache=True)
def wrap3(x, y, z, P, s):
    """Gradient noise that repeats after P cells."""
    i = int(np.floor(x)); j = int(np.floor(y)); k = int(np.floor(z)); u = x - i; v = y - j; w = z - k
    fu = u * u * u * (u * (u * 6 - 15) + 10); fv = v * v * v * (v * (v * 6 - 15) + 10); fw = w * w * w * (w * (w * 6 - 15) + 10); o = 0.0
    for a in range(2):
        for b in range(2):
            for c in range(2):
                o += g3(h2((i + a) % P, (j + b) % P, s + ((k + c) % P) * 7919) >> 7, u - a, v - b, w - c) * (fu if a else 1 - fu) * (fv if b else 1 - fv) * (fw if c else 1 - fw)
    return o

@njit(cache=True)
def cells(x, y, z, P, s):
    """1 at the middle of a cell, falling to 0 between them; repeats after P cells."""
    i = int(np.floor(x)); j = int(np.floor(y)); k = int(np.floor(z)); best = 9.0
    for a in range(-1, 2):
        for b in range(-1, 2):
            for c in range(-1, 2):
                h = h2((i + a) % P, (j + b) % P, s + ((k + c) % P) * 7919); h1 = h2(h & 65535, h >> 16, s + 5)
                d = (i + a + (h & 1023) / 1023. - x) ** 2 + (j + b + ((h >> 10) & 1023) / 1023. - y) ** 2 + (k + c + (h1 & 1023) / 1023. - z) ** 2
                if d < best: best = d
    return max(0.0, 1 - np.sqrt(best))

@njit(cache=True, parallel=True)
def cube(out):
    for k in prange(N):
        for j in range(N):
            for i in range(N):
                x, y, z = (i + .5) / N, (j + .5) / N, (k + .5) / N
                p = 0.0; a = 1.0; f = 4
                for o in range(5): p += a * wrap3(x * f, y * f, z * f, f, 11 + o); a *= .55; f *= 2
                w = .60 * cells(x * 5, y * 5, z * 5, 5, 31) + .27 * cells(x * 11, y * 11, z * 11, 11, 32) + .13 * cells(x * 23, y * 23, z * 23, 23, 33)
                out[k, j, i, 0] = .55 * (.5 + .62 * p) + .62 * w
                # Wisps: cells pulled about by a slow curl, so that they run out into threads.
                qx = x + .055 * wrap3(x * 4, y * 4, z * 4, 4, 41); qy = y + .055 * wrap3(x * 4, y * 4, z * 4, 4, 42); qz = z + .055 * wrap3(x * 4, y * 4, z * 4, 4, 43)
                t = 0.0; a = 1.0; f = 6
                for o in range(4): t += a * abs(wrap3(qx * f, qy * f, qz * f, f, 51 + o)) * 2.1; a *= .58; f *= 2
                out[k, j, i, 1] = t / 1.9

if __name__ == '__main__':
    set_num_threads(4); out = sys.argv[1]; v = np.zeros((N, N, N, 2), 'f4'); cube(v)
    for c in range(2):
        lo, hi = np.percentile(v[..., c], [.3, 99.7]); v[..., c] = np.clip((v[..., c] - lo) / (hi - lo), 0, 1); print('channel', c, lo, hi, v[..., c].mean())
    a = np.zeros((8 * N, 16 * N, 3), 'u1')
    for k in range(N): a[(k // 16) * N:(k // 16 + 1) * N, (k % 16) * N:(k % 16 + 1) * N, :2] = np.round(v[k] * 255)
    a[..., 2] = a[..., 0]; Image.fromarray(a).save(out + '/volume.webp', quality=88, method=6)
    place = json.load(open('rebuild/picture/data/place.json')); P = np.vstack([np.array(p[0]) for p in place['pave']]); lo = np.floor(P.min(0) - 60); hi = np.ceil(P.max(0) + 60)
    n = 1024; size = float(max(hi - lo)); m = np.full((n, n), 255, 'u1')
    for r in place['pave']: cv2.fillPoly(m, [np.round((np.array(q) - lo) / size * n * 16 - 8).astype('i4') for q in r], 0, shift=4)
    d = (cv2.distanceTransform(m, cv2.DIST_L2, 5)) * size / n
    Image.fromarray(np.clip(d / 40 * 255, 0, 255).round().astype('u1')).save(out + '/verge.png', optimize=True)
    print('verge', lo.tolist(), size); json.dump([*lo.tolist(), size], open(out + '/verge.json', 'w'))
