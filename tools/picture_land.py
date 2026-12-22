"""Paints the island as a quadtree of 512 pixel tiles, each computed at its own size from the map data, with
the dusk sky light and its occlusion already in the colour and the wetness of the ground in alpha. Every
tile carries its own heights. Coarser levels are averaged from finer ones, never the other way.
Run: python tools/picture_land.py BAKE OUT [workers] ; python tools/picture_land.py BAKE --look x z span out.png"""
import sys, os, time, pickle, struct, zlib, io, json
import numpy as np, cv2
from numba import njit
from PIL import Image
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from picture_noise import n2, fbm2, ridge2, r2, sst

SEA = -82.6; X0, Z0, SPAN = -7000.0, -14000.0, 20000.0
N = 4097; STEP = SPAN / 4096
LIGHT = (2224.4, 2592.4)
FINE6 = (-3600, -2700, 4100, 3300)
# The bombing range on the low ground behind the bay: middles of the concrete, and the heading they are laid on.
RANGE_PADS = [(178, 74), (-272, 102), (-820, 150)]; PAD_TURN = np.radians(-6.0)
RANGE_TRACK = np.array([(560, 60), (430, 40), (300, 52), (178, 108), (20, 128), (-120, 132), (-272, 136), (-460, 148), (-640, 170), (-820, 184), (-1010, 196)], float)
FINE7 = [(1650, 1650, 2700, 2920), (-260, -720, 300, 0)]

@njit(cache=True)
def ground(xs, zs, base, sd, rocky, out):
    """Drawn height: the flight model's ground, with the rock the coarse survey leaves out."""
    for k in range(xs.size):
        x = xs.flat[k]; z = zs.flat[k]; h = base.flat[k]; d = sd.flat[k]; r = rocky.flat[k]
        if r > 0.01 and abs(d) < 330:
            rl = np.hypot(x - 2224.4, z - 2592.4)
            cor = 1 - sst(350, 1000, rl)
            c = fbm2(x / 44, z / 44, 101, 4.0, .5)
            n = 1.25 * sst(-.12, .5, c + .5 * fbm2(x / 150, z / 150, 111, 3.0)) - .42 + .34 * fbm2(x / 11, z / 11, 102, 4.0, .55)
            m = fbm2(x / 150, z / 150, 111, 3.0)
            # Granite breaks into blocks: flat tops, steep sides, and slots along two sets of joints.
            f = n * 3.6 + .5 * n2(x / 19, z / 19, 103); fl = np.floor(f); n = .42 * n + .58 * (fl + sst(.30, .74, f - fl)) / 3.6
            n -= .20 * max(0.0, 1 - abs(n2((x + .6 * z) / 15, (z - .6 * x) / 34, 104)) * 6) + .16 * max(0.0, 1 - abs(n2((x - .5 * z) / 31, (z + .5 * x) / 13, 105)) * 6)
            e = max(0.0, -d)
            reach = 26 + 60 * max(0.0, m + .25) + 170 * cor * max(0.0, m + .42)
            p = SEA + n * (4.8 + 3.2 * cor) + m * 5 + 1.4 - 4.6 * e / reach
            if e > 235: p -= (e - 235) * .25
            if d >= 0:
                a = sst(0, 7, d) * (1 - sst(45, 150, d)) * r
                h += a * (n * 5.2 + 1.2 + m * 3)
                # Break the slope into ledges.
                q = 5.5 + 2 * n2(x / 90, z / 90, 121); f = h / q + .6 * n2(x / 26, z / 26, 122); fl = np.floor(f)
                h += a * .75 * ((fl + sst(.25, .85, f - fl) - f) * q)
                h = max(h, h + (p - h) * r * (1 - sst(4, 40, d)))
            else:
                h = h + (max(p, SEA - 9) - h) * r
            if rl < 75:
                top = SEA + 10.4 + n * 1.0 * sst(9, 30, rl)
                h = max(h, h + (top - h) * (1 - sst(20, 75, rl + 14 * n)))
                if rl < 14: h = top
        elif d < 0 and r <= .01: h = h + .25 * fbm2(x / 60, z / 60, 131, 3.0)
        out.flat[k] = h

@njit(cache=True)
def crown(x, z, size, s):
    """Height of the nearest crown over a point and that crown's number."""
    i = int(np.floor(x / size)); j = int(np.floor(z / size)); best = 0.0; who = 0.0
    for a in range(-1, 2):
        for b in range(-1, 2):
            u = (i + a + .15 + .7 * r2(i + a, j + b, s)) * size; v = (j + b + .15 + .7 * r2(i + a, j + b, s + 1)) * size
            q = r2(i + a, j + b, s + 2); rr = size * (.48 + .34 * q)
            d = np.hypot(x - u, z - v) / rr
            if d < 1:
                t = np.sqrt(1 - d * d) * (.7 + .5 * q)
                if t > best: best = t; who = q
    return best, who

@njit(cache=True)
def paint(xs, zs, px, h, kind, pid, ang, sd, rocky, slope, dh, hd, road, track, db, dp, dq, qu, qv, wet, col, micro, w2):
    lo = np.log2(1 / px) if px < 1 else 0.0
    for j in range(xs.shape[0]):
        for i in range(xs.shape[1]):
            x = xs[j, i]; z = zs[j, i]; k = kind[j, i]; p = pid[j, i]
            q0 = r2(p, 3, 7); q1 = r2(p, 5, 11); q2 = r2(p, 9, 13)
            big = fbm2(x / 420, z / 420, 201, 4.0); mid = fbm2(x / 46, z / 46, 211, 4.0); fin = fbm2(x / 5.5, z / 5.5, 221, 2.4 + lo)
            ca = np.cos(ang[j, i]); sa = np.sin(ang[j, i]); u = x * ca + z * sa; v = -x * sa + z * ca
            m = 0.0; w = 0.0
            if k == 1 or k == 0:
                r, g, b = 44 + 15 * q0, 46 + 11 * q0, 29 + 9 * q1
                t = sst(-.25, .55, mid + .5 * big); r += 13 * t; g += 9 * t; b += 3 * t
                s = 1 + .14 * fin + .05 * np.sin(v * (.9 + q2)) * (1 if q2 > .55 else 0)
                r *= s; g *= s; b *= s; m = .14 * fin
            elif k == 2:
                row = np.sin(v * 6.283 / (1.9 + 1.2 * q2))
                if px > 1.0: row *= .35
                if q0 < .34: r, g, b = 61.0, 49.0, 38.0; m = .16 * row
                elif q0 < .60: r, g, b = 42.0, 47.0, 30.0; m = .24 * row
                elif q0 < .84: r, g, b = 74.0, 64.0, 45.0; m = .08 * row
                elif q0 < .965: r, g, b = 38.0, 44.0, 32.0; m = .2 * row
                else: r, g, b = 80.0, 84.0, 87.0; m = .12 * row; w = .35
                s = 1 + .10 * row + .13 * fin + .18 * mid + .12 * big + .09 * np.sin(v * 6.283 / 21)
                r *= s; g *= s; b *= s
                wl = sst(.34, .5, mid + .3 * fin); r -= 12 * wl; g -= 11 * wl; b -= 7 * wl; w = max(w, .35 * wl)
            elif k == 3:
                c, who = crown(x, z, 8.2, 31); c2, who2 = crown(x + 3, z - 2, 4.6, 41)
                c = max(c, c2 * .6)
                r, g, b = 22 + 20 * who + 24 * c, 26 + 18 * who + 24 * c, 17 + 9 * who + 12 * c
                s = 1 + .25 * fin + .2 * big; r *= s; g *= s; b *= s; m = 5.2 * c + .5 * fin
            elif k == 4 or k == 7:
                a = fbm2(x / 74 + .35 * mid, z / 74, 231, 5.0 + lo * .5) + .35 * big
                e = fbm2(x / 17, z / 17, 241, 4.0 + lo)
                r, g, b = 47.0, 43.0, 28.0
                t = sst(-.30, .34, a + .5 * e + .35 * fin); r += (28 - r) * t; g += (24 - g) * t; b += (20 - b) * t
                t = sst(.02, .55, -a + .55 * e + .3 * fin) * .85; r += (74 - r) * t; g += (61 - g) * t; b += (40 - b) * t
                t = sst(.24, .55, e + .3 * a + .25 * fin) * .8; r += (20 - r) * t; g += (20 - g) * t; b += (18 - b) * t; m = .55 * t
                s = 1 + .38 * fin + .22 * big; r *= s; g *= s; b *= s; m += .3 * fin + .25 * e
                if k == 7:
                    n = fbm2(x / 130, z / 130, 251, 5.0)
                    t = sst(.36, .66, n + .35 * e + .2 * fin) * .8; r += (80 - r) * t; g += (71 - g) * t; b += (57 - b) * t; m -= .3 * t
                    # Standing water in the low places after the rain.
                    e2 = fbm2(x / 74 + 9, z / 110, 261, 6.0 + lo * .6, .60); t = sst(.50, .66, e2 + .10 * fin); w = max(w, .55 * sst(.34, .56, e2 + .1 * fin))
                    r += (31 - r) * t; g += (32 - g) * t; b += (30 - b) * t; w = max(w, .97 * t); m *= 1 - t
                if slope[j, i] > .5 or rocky[j, i] > .3:
                    t = sst(.32, .75, slope[j, i] + .35 * e) * max(rocky[j, i], .4)
                    r += (80 + 30 * e - r) * t; g += (69 + 28 * e - g) * t; b += (61 + 26 * e - b) * t; m += .8 * e * t
            elif k == 5: r, g, b = 112.0, 97.0, 77.0
            elif k == 6:
                a = fbm2(x / 8.5, z / 8.5, 271, 4.0 + lo * .6) + .5 * mid
                r, g, b = 45 + 10 * q0, 51 + 8 * q0, 31.0
                t = sst(.12, .4, a + (q1 - .5) * .6) * .75; r += (62 - r) * t; g += (60 - g) * t; b += (57 - b) * t; w = .25 * t
                t = sst(.12, .35, -a + .3 * fin); r += (27 - r) * t; g += (32 - g) * t; b += (20 - b) * t; m = 1.6 * t
                s = 1 + .2 * fin; r *= s; g *= s; b *= s
            else:
                r, g, b = 44.0, 44.0, 27.0
                e = fbm2(x / 15, z / 15, 241, 4.0 + lo)
                t = sst(-.1, .5, mid + .4 * big); r += 15 * t; g += 9 * t; b += 2 * t
                t = sst(.14, .5, e - .25 * mid) * .6; r += (28 - r) * t; g += (27 - g) * t; b += (19 - b) * t
                s = 1 + .26 * fin + .05 * np.sin(x * .42) * (1 - sst(40, 90, dp[j, i])); r *= s; g *= s; b *= s; m = .2 * fin + .12 * e
                t = sst(.34, .74, fbm2(x / 30, z / 41, 281, 6.0 + lo) + .2 * fin) * (1 - sst(20, 70, dp[j, i])); r += (33 - r) * t * .8; g += (31 - g) * t * .8; b += (22 - b) * t * .8; w = max(w, .5 * t)
            y = h[j, i] - SEA; d = sd[j, i]; rk = rocky[j, i]
            # The shore: sand wet by the last tide, rock dark up to the splash line.
            if rk < .5 and (d < 0 or k == 5) and d < 200:
                e = fbm2(x / 30, z / 9, 291, 4.0 + lo * .5)
                f = sst(3.6, .4, y + .5 * e)
                r = 116 - 50 * f + 16 * fin; g = 101 - 38 * f + 14 * fin; b = 81 - 18 * f + 12 * fin; m = .05 * fin * (1 - f)
                w = .22 + .55 * f + .3 * sst(.2, .5, e) * f
            e = 0.0
            if rk > .05 and k != 6 and (d < 52 + 16 * abs(mid) or slope[j, i] > .62) and abs(d) < 260:
                e = fbm2(x / 22, z / 22, 311, 4.0); c = fbm2(x / 13, z / 13, 301, 4.6 + lo * .9, .62) - .55 * max(0.0, 1 - abs(n2((x + .6 * z) / 5.2 + e, (z - .6 * x) / 13, 302)) * 7) - .3 * max(0.0, 1 - abs(n2((x - .5 * z) / 11, (z + .5 * x) / 4.6 + e, 303)) * 7)
                t = max(sst(50, 24, d + 14 * mid), sst(.62, .95, slope[j, i] + .2 * e)) * min(1.0, rk * 2.4)
                q = sst(5.2, 1.6, y + 1.8 * e)
                lich = sst(.1, .4, e) * (1 - q)
                br = (84 + 3 * lich) * (1 - q) + 34 * q; bg = (81 + 3 * lich) * (1 - q) + 36 * q; bb = (84 - 3 * lich) * (1 - q) + 40 * q
                s = max(.30, .84 + .46 * c + .24 * fin)
                r += (br * s - r) * t; g += (bg * s - g) * t; b += (bb * s - b) * t; m = m * (1 - t) + t * 2.0 * c
                pl = sst(.34, .48, -c + .6 * e) * q * sst(.4, 1.4, y); w = max(w * (1 - t), t * (.18 + .3 * q + .5 * pl)); m *= 1 - pl * t
            # Hedges and banks.
            if hd[j, i] > 0 and k != 3:
                e = n2(x / 3.1, z / 3.1, 321); f = sst(1.9 + .9 * e, .7, dh[j, i]) * hd[j, i] * sst(-.75, -.35, n2(x / 23, z / 23, 322) * 1.2 + (hd[j, i] - .6))
                s = .8 + .5 * e + .3 * fin
                r += (30 * s - r) * f; g += (33 * s - g) * f; b += (20 * s - b) * f; m = m * (1 - f) + f * (2.3 + .9 * e); w *= 1 - f
                f = .30 * (1 - sst(1.5, 6.0, dh[j, i])) * hd[j, i]; r *= 1 - f; g *= 1 - f; b *= 1 - f
            # Roads and tracks: a verge, then the surface, wet down the wheel lines.
            f = road[j, i]
            if f > 0:
                e = fbm2(x / 9, z / 9, 331, 3.0 + lo)
                s = 1 + .16 * e + .08 * fin; r += (56 * s - r) * f; g += (57 * s - g) * f; b += (61 * s - b) * f; m *= 1 - f; w = w * (1 - f) + f * (.42 + .4 * sst(.1, .5, e))
            f = track[j, i]
            if f > 0:
                e = fbm2(x / 6, z / 6, 341, 3.0 + lo); f *= .55 + .45 * sst(-.5, .1, e)
                r += (82 + 18 * e - r) * f; g += (72 + 16 * e - g) * f; b += (57 + 12 * e - b) * f; m *= 1 - f; w = w * (1 - f) + f * .3 * sst(.0, .4, e)
            # Hard standing round houses and the shade at their feet.
            if db[j, i] < 9:
                f = sst(3.5, 1.2, db[j, i]) * .7; r += (58 - r) * f; g += (56 - g) * f; b += (55 - b) * f; m *= 1 - f
                f = .5 * np.exp(-db[j, i] / 2.6); r *= 1 - f; g *= 1 - f; b *= 1 - f
            # The range: gravel worn round each pad, then slabs of old concrete, stained and jointed.
            if dq[j, i] < 34:
                e = fbm2(x / 7, z / 7, 361, 4.0 + lo); f = sst(30, 6, dq[j, i] + 13 * fbm2(x / 23, z / 23, 362, 4.0)) * .8; s = 1 + .22 * e + .2 * fin
                r += (66 * s - r) * f; g += (60 * s - g) * f; b += (52 * s - b) * f; m *= 1 - f; w = max(w * (1 - f), f * .5 * sst(.1, .5, e))
                f = sst(.4, -.3, dq[j, i]); s = (.86 + .24 * r2(int(np.floor(qu[j, i] / 7.5)), int(np.floor(qv[j, i] / 7.5)), 363)) * (1 + .20 * e + .08 * fin)
                if min(abs(qu[j, i] / 7.5 - np.round(qu[j, i] / 7.5)), abs(qv[j, i] / 7.5 - np.round(qv[j, i] / 7.5))) * 7.5 < max(.12, px * .5): s *= .72
                r += (116 * s - r) * f; g += (109 * s - g) * f; b += (96 * s - b) * f; m *= 1 - f; w = w * (1 - f) + f * (.18 + .35 * sst(.1, .5, -e))
            if dp[j, i] < 14:
                e = fbm2(x / 4, z / 4, 351, 3.0 + lo); f = sst(8.2, 7.2, dp[j, i] + .8 * e)
                t = sst(15, 7, dp[j, i] + 5 * e) * .5; r += (40 - r) * t; g += (38 - g) * t; b += (32 - b) * t
                r += (45 + 6 * e - r) * f; g += (47 + 6 * e - g) * f; b += (51 + 6 * e - b) * f; m *= 1 - f; w = max(w, f * (.35 + .4 * sst(0, .4, e)))
            col[j, i, 0] = r; col[j, i, 1] = g; col[j, i, 2] = b; micro[j, i] = m; w2[j, i] = min(1.0, max(0.0, w))

class World:
    def __init__(s, bake):
        import scipy.ndimage as nd
        v = pickle.load(open(bake + '/vectors.pkl', 'rb')); s.v = v
        cache = bake + '/grids.npz'
        if not os.path.exists(cache):
            h = np.fromfile(bake + '/h.f32', '<f4').reshape(N, N); sd = np.fromfile(bake + '/s.f32', '<f4').reshape(N, N)
            sd = np.where(np.isnan(sd), np.where(h > SEA + 1, 999, -999), sd).astype('f4')
            bm = np.zeros((N, N), 'u1')
            for rings, kind, a in v['parcels']:
                if kind == 5: cv2.fillPoly(bm, [np.round((rings[0] - [X0, Z0]) / STEP).astype('i4')], 1)
            db = nd.distance_transform_edt(bm == 0).astype('f4') * STEP
            rocky = np.clip((db - 70) / 130, 0, 1); rocky = cv2.GaussianBlur(rocky, (0, 0), 6)
            # Ease the survey's flat facets, except by the shore and the airfield, which stay exact.
            sm = cv2.GaussianBlur(h, (0, 0), 5); air = np.zeros((N, N), 'u1')
            for r in v['pave']: cv2.fillPoly(air, [np.round((r[0] - [X0, Z0]) / STEP).astype('i4')], 1)
            da = nd.distance_transform_edt(air == 0) * STEP
            w = np.clip((da - 160) / 200, 0, 1) * np.clip((sd - 20) / 60, 0, 1)
            np.savez(cache, h=(h + (sm - h) * w).astype('f4'), sd=sd, rocky=rocky.astype('f4'))
        g = np.load(cache); s.h, s.sd, s.rocky = g['h'], g['sd'], g['rocky']
        # Round the airfield the woods give way to heath, and the ploughed ground to grass.
        def field(q, kind, a):
            x, z = q[0][:, 0], q[0][:, 1]; off = np.hypot(max(-60 - x.mean(), 0, x.mean() - 620), max(-2250 - z.mean(), 0, z.mean() + 60))
            return (q, 4 if kind == 3 and off < 620 or kind in (1, 2) and x.mean() < 0 and off < 95 else 1 if kind == 2 and off < 420 else kind, a)
        v['parcels'] = [field(*p) for p in v['parcels']]
        def bounds(a): return np.array([[*p.min(0), *p.max(0)] for p in a])
        v['roads'] = list(v['roads']) + [(RANGE_TRACK, 5.5, 1)]
        s.pb = bounds([p[0][0] for p in v['parcels']]); s.lb = bounds([l[0] for l in v['lines']]); s.rb = bounds([r[0] for r in v['roads']]); s.bb = bounds(v['builds'])
    def near(s, b, x0, z0, x1, z1): return np.nonzero((b[:, 0] < x1) & (b[:, 2] > x0) & (b[:, 1] < z1) & (b[:, 3] > z0))[0]
    def sample(s, a, xs, zs, cubic=False):
        return cv2.remap(a, ((xs - X0) / STEP).astype('f4'), ((zs - Z0) / STEP).astype('f4'), cv2.INTER_CUBIC if cubic else cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)
    def heights(s, xs, zs):
        base = s.sample(s.h, xs, zs).astype('f8'); sd = s.sample(s.sd, xs, zs).astype('f8'); rk = s.sample(s.rocky, xs, zs).astype('f8')
        out = np.zeros(xs.shape); ground(xs, zs, base, sd, rk, out); return out, sd, rk
    def raster(s, x0, z0, px, n):
        """Lit colour and wetness for an n by n square."""
        M = 28; q = n + 2 * M; ox, oz = x0 - M * px, z0 - M * px; ex, ez = ox + q * px, oz + q * px
        c = (np.arange(q) + .5) * px; xs, zs = np.meshgrid(ox + c, oz + c)
        h, sd, rk = s.heights(xs, zs)
        gx, gz = np.gradient(cv2.GaussianBlur(h, (0, 0), 1.5 / px if px < 1.5 else .8), px)[::-1]; slope = np.hypot(gx, gz)
        T = lambda p: np.round((p - [ox, oz]) / px * 16 - 8).astype('i4')
        kind = np.zeros((q, q), 'i4'); pid = np.zeros((q, q), 'i4'); ang = np.zeros((q, q), 'f4')
        for i in s.near(s.pb, ox, oz, ex, ez):
            rings, k, a = s.v['parcels'][i]; pts = [T(r) for r in rings]
            cv2.fillPoly(kind, pts, int(k), shift=4); cv2.fillPoly(pid, pts, int(i) + 1, shift=4); cv2.fillPoly(ang, pts, float(a), shift=4)
        hl = np.full((q, q), 255, 'u1'); hdv = np.zeros((q, q), 'f4')
        for i in s.near(s.lb, ox - 9, oz - 9, ex + 9, ez + 9):
            p, d = s.v['lines'][i]; t = [T(p)]
            cv2.polylines(hl, t, True, 0, 1, shift=4); cv2.polylines(hdv, t, True, float(d), max(3, int(14 / px)), shift=4)
        dh = cv2.distanceTransform(hl, cv2.DIST_L2, 5) * px
        S = 2; road = np.zeros((q * S, q * S), 'u1'); track = np.zeros((q * S, q * S), 'u1')
        for i in s.near(s.rb, ox - 9, oz - 9, ex + 9, ez + 9):
            p, w, k = s.v['roads'][i]; t = [np.round((p - [ox, oz]) / px * S * 16).astype('i4')]
            cv2.polylines(track if k else road, t, False, 255, max(1, int(round(w / px * S))), cv2.LINE_AA, shift=4)
        road = cv2.resize(road, (q, q), interpolation=cv2.INTER_AREA) / 255.; track = cv2.resize(track, (q, q), interpolation=cv2.INTER_AREA) / 255.
        bm = np.full((q, q), 255, 'u1')
        for i in s.near(s.bb, ox - 9, oz - 9, ex + 9, ez + 9): cv2.fillPoly(bm, [T(s.v['builds'][i])], 0, shift=4)
        db = cv2.distanceTransform(bm, cv2.DIST_L2, 5) * px
        pm = np.full((q, q), 255, 'u1')
        for r in s.v['pave']:
            cv2.fillPoly(pm, [T(p) for p in r], 0, shift=4)
        dp = cv2.distanceTransform(pm, cv2.DIST_L2, 5) * px
        dq = np.full((q, q), 1e3); qu = np.zeros((q, q)); qv = np.zeros((q, q)); ct, st = np.cos(PAD_TURN), np.sin(PAD_TURN)
        for px_, pz_ in RANGE_PADS:
            U = (xs - px_) * ct + (zs - pz_) * st; V = -(xs - px_) * st + (zs - pz_) * ct; du, dv = np.abs(U) - 26, np.abs(V) - 19; e = np.hypot(np.maximum(du, 0), np.maximum(dv, 0)) + np.minimum(np.maximum(du, dv), 0); k = e < dq; dq[k] = e[k]; qu[k] = U[k]; qv[k] = V[k]
        col = np.zeros((q, q, 3)); micro = np.zeros((q, q)); wet = np.zeros((q, q))
        paint(xs, zs, px, h, kind, pid, ang.astype('f8'), sd, rk, slope, dh.astype('f8'), hdv.astype('f8'), road, track, db.astype('f8'), dp.astype('f8'), dq, qu, qv, 0.0, col, micro, wet)
        # Light: the open sky above, more of it from the two bright quarters, less in every hollow.
        H = (h + micro).astype('f4'); gz, gx = np.gradient(H, px)
        il = 1 / np.sqrt(1 + gx * gx + gz * gz); nx, nz = -gx * il, -gz * il
        d1 = nx * .33 + il * .30 - nz * .89; d2 = -nx * .93 + il * .30 + nz * .2
        E = .62 * (.45 + .55 * il) + .62 * np.maximum(0, d1) + .62 * np.maximum(0, d2)
        occ = 0
        for r, g in ((1.4, .34), (5.5, .13), (13, .05)):
            if r / px > .5: occ = occ + g * np.minimum(0, H - cv2.GaussianBlur(H, (0, 0), min(r / px, M / 2)))
        E = E * np.exp(np.maximum(occ, -1.4))
        lin = (np.clip(col, 2, 255) / 255) ** 2.2 * E[..., None]
        out = np.concatenate([lin, wet[..., None]], 2)[M:-M, M:-M]
        return out.astype('f4')

def rect(L, i, j):
    s = SPAN / (1 << L); return X0 + i * s, Z0 + j * s, s
def hit(L, i, j, b):
    x, z, s = rect(L, i, j); return x < b[2] and x + s > b[0] and z < b[3] and z + s > b[1]
def leaf_level(L, i, j):
    """How deep the tree goes under this tile."""
    if any(hit(L, i, j, b) for b in FINE7): return 7
    return 6 if hit(L, i, j, FINE6) else 5
def dry(w, L, i, j):
    x, z, s = rect(L, i, j); a, b = int((x - X0) / STEP), int((z - Z0) / STEP); n = int(s / STEP) + 2
    r, d = w.rocky[max(0, b - 1):b + n, max(0, a - 1):a + n], w.sd[max(0, b - 1):b + n, max(0, a - 1):a + n]
    return bool(((d > -4) | ((r > .02) & (d > -240)) | ((d > -190) & (w.h[max(0, b - 1):b + n, max(0, a - 1):a + n] > SEA - 2))).any())

HN = 65
def save(w, out, L, i, j, im):
    x, z, s = rect(L, i, j); g = np.arange(HN) / (HN - 1) * s
    xs, zs = np.meshgrid(x + g, z + g); h, _, _ = w.heights(xs, zs)
    q = np.clip((h + 100) * 256, 0, 65535).astype('i4'); d = q.copy(); d[:, 1:] -= q[:, :-1]; d[1:, 0] = q[1:, 0] - q[:-1, 0]
    hz = zlib.compress((d.astype('i2')).tobytes(), 9)
    rgb = np.clip(im[..., :3], 0, 1) ** (1 / 2.2) * 255
    rng = np.random.default_rng(L * 1000003 + i * 1009 + j)
    a = np.concatenate([rgb, np.clip(im[..., 3:4], 0, 1) * 255], 2) + rng.random((512, 512, 1)) - .5
    f = io.BytesIO(); Image.fromarray(np.clip(a, 0, 255).astype('u1'), 'RGBA').save(f, 'WEBP', quality=74 if L >= 5 else 80, alpha_quality=60, method=4, exact=True)
    open(f'{out}/{L}_{i}_{j}.tile', 'wb').write(struct.pack('<Iff', len(hz), float(h.min()), float(h.max())) + hz + f.getvalue())

def build(w, out, L, i, j, made):
    """Returns the tile's own picture, making everything under it first."""
    if not dry(w, L, i, j): return None
    if L >= leaf_level(L, i, j):
        x, z, s = rect(L, i, j); im = w.raster(x, z, s / 512, 512)
    else:
        big = np.zeros((1024, 1024, 4), 'f4'); big[..., :3] = SEABED; big[..., 3] = 1
        for a in range(2):
            for b in range(2):
                c = build(w, out, L + 1, i * 2 + a, j * 2 + b, made)
                if c is not None: big[b * 512:b * 512 + 512, a * 512:a * 512 + 512] = c
        im = cv2.resize(big, (512, 512), interpolation=cv2.INTER_AREA)
    save(w, out, L, i, j, im); made.append((L, i, j)); return im
SEABED = (.012, .016, .02)

_w = None
def job(a):
    global _w
    bake, out, i, j = a; cv2.setNumThreads(1)
    if _w is None: _w = World(bake)
    made = []; im = build(_w, out, 3, i, j, made); return (i, j), im, made

if __name__ == '__main__':
    bake = sys.argv[1]
    if sys.argv[2] == '--look':
        w = World(bake); x, z, span = map(float, sys.argv[3:6]); n = 1024; t = time.time()
        im = w.raster(x - span / 2, z - span / 2, span / n, n); print(round(time.time() - t, 1), 's')
        Image.fromarray((np.clip(im[..., :3], 0, 1) ** (1 / 2.2) * 255).astype('u1')).save(sys.argv[6]); sys.exit()
    out = sys.argv[2]; os.makedirs(out, exist_ok=True); w = World(bake)
    # --blocks 2,4 3,4: paints only these blocks of 2.5 km again and keeps every other tile.
    only = [tuple(map(int, b.split(','))) for b in sys.argv[sys.argv.index('--blocks') + 1:]] if '--blocks' in sys.argv else None
    def kept(L, i, j):
        f = f'{out}/{L}_{i}_{j}.tile'
        if not os.path.exists(f): return None
        b = open(f, 'rb').read(); a = np.asarray(Image.open(io.BytesIO(b[12 + struct.unpack('<I', b[:4])[0]:])).convert('RGBA')).astype('f4') / 255; return np.dstack([a[..., :3] ** 2.2, a[..., 3:]])
    if only is None:
      for f in os.listdir(out):
          if f.endswith('.tile'): os.remove(f'{out}/{f}')
    from multiprocessing import Pool
    from picture_land import job  # by its own name, so that what is compiled can be read back by the other scripts
    t = time.time(); made = []; top = {}
    if only: top = {(i, j): kept(3, i, j) for i in range(8) for j in range(8) if (i, j) not in only}
    with Pool(int(sys.argv[3]) if len(sys.argv) > 3 else 6) as p:
        for k, im, m in p.imap_unordered(job, [(bake, out, i, j) for i in range(8) for j in range(8) if not only or (i, j) in only]):
            made += m; top[k] = im
    for L in (2, 1, 0):
        nxt = {}
        for i in range(1 << L):
            for j in range(1 << L):
                big = np.zeros((1024, 1024, 4), 'f4'); big[..., :3] = SEABED; big[..., 3] = 1; got = False
                for a in range(2):
                    for b in range(2):
                        c = top.get((i * 2 + a, j * 2 + b))
                        if c is not None: big[b * 512:b * 512 + 512, a * 512:a * 512 + 512] = c; got = True
                if not got: nxt[i, j] = None; continue
                im = cv2.resize(big, (512, 512), interpolation=cv2.INTER_AREA); nxt[i, j] = im; save(w, out, L, i, j, im); made.append((L, i, j))
        top = nxt
    idx = {f[:-5]: 0 for f in sorted(os.listdir(out)) if f.endswith('.tile')}
    for k in idx:
        b = open(f'{out}/{k}.tile', 'rb').read(12); _, lo, hi = struct.unpack('<Iff', b); idx[k] = [round(lo, 1), round(hi, 1)]
    json.dump(idx, open(f'{out}/index.json', 'w'), separators=(',', ':'))
    size = sum(os.path.getsize(f'{out}/{k}.tile') for k in idx)
    print(len(made), 'tiles', np.bincount([m[0] for m in made]), round(size / 1e6, 1), 'MB', round(time.time() - t), 's')
