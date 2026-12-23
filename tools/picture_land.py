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
def shoal(x, z, d):
    """How much low rock lies off the shore here, 0 to 1: long ledges that thin out to sea, none by the town."""
    e = -d
    if e < -34 or e > 620: return 0.0
    u = x * .82 + z * .57; v = -x * .57 + z * .82
    a = fbm2(u / 250, v / 105, 401, 4.0) + .5 * n2(u / 78, v / 41, 402) + .30 * n2(x / 620, z / 620, 403)
    return sst(-.10, .46, a + .16 - .52 * sst(120, 600, e)) * sst(-34, 4, e) * (1 - sst(470, 620, e)) * sst(-5200, -4300, z)

@njit(cache=True)
def quay(x, z):
    """How far a place belongs to the walled harbour, 0 to 1. Rock and surf stop at its edge."""
    e = max(max(2880 - x, x - 3985), max(-6150 - z, z + 5445)); return 1 - sst(0, 30, e)
QUAY = SEA + 3.4

@njit(cache=True)
def ground(xs, zs, base, sd, rocky, out):
    """Drawn height: the flight model's ground, with the rock the coarse survey leaves out."""
    for k in range(xs.size):
        x = xs.flat[k]; z = zs.flat[k]; h = base.flat[k]; d = sd.flat[k]; built = quay(x, z); r = rocky.flat[k] * (1 - built); rocky.flat[k] = r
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
        s = shoal(x, z, d) * (1 - built)
        if s > .02:
            # Low ledges, worn flat on top and cut by gullies along the same two sets of joints as the cliffs.
            n = .6 * fbm2(x / 27, z / 27, 411, 4.0) + .4 * fbm2(x / 7, z / 7, 412, 4.0, .55)
            f = n * 4.2 + .4 * n2(x / 13, z / 13, 413); fl = np.floor(f); n = .4 * n + .6 * (fl + sst(.3, .7, f - fl)) / 4.2
            n -= .5 * max(0.0, 1 - abs(n2((x + .6 * z) / 14, (z - .6 * x) / 52, 414)) * 5) + .35 * max(0.0, 1 - abs(n2((x - .5 * z) / 40, (z + .5 * x) / 12, 415)) * 6)
            h = max(h, SEA - 3.4 + 5.2 * s + 2.3 * n * (.3 + s))
            rocky.flat[k] = max(r, sst(.05, .4, s))
        if built > 0:
            # Level quays, with the bottom dropping away under the wall that stands along the mapped edge.
            q = QUAY + (max(h, QUAY) - QUAY) * sst(55, 120, d) if d >= 12 else SEA - 5 + (QUAY - SEA + 5) * max(0.0, d - 1) / 11
            h += (q - h) * built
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
def paint(xs, zs, px, h, kind, pid, ang, sd, rocky, slope, dh, hd, dr, wr, dt, wt, db, dp, dq, qu, qv, urb, hol, col, micro, w2):
    lo = np.log2(1 / px) if px < 1 else 0.0
    for j in range(xs.shape[0]):
        for i in range(xs.shape[1]):
            x = xs[j, i]; z = zs[j, i]; k = kind[j, i]; p = pid[j, i]
            q0 = r2(p, 3, 7); q1 = r2(p, 5, 11); q2 = r2(p, 9, 13)
            big = fbm2(x / 420, z / 420, 201, 4.0); mid = fbm2(x / 46, z / 46, 211, 4.0); fin = fbm2(x / 5.5, z / 5.5, 221, 2.4 + lo)
            ca = np.cos(ang[j, i]); sa = np.sin(ang[j, i]); u = x * ca + z * sa; v = -x * sa + z * ca
            m = 0.0; w = 0.0; low = min(1.0, max(-1.0, hol[j, i] / 5)); few = .10 * n2(x / 900, z / 900, 258)
            if k == 1 or k == 0:
                r, g, b = 44 + 15 * q0, 46 + 11 * q0, 29 + 9 * q1
                t = sst(-.25, .55, mid + .5 * big); r += 13 * t; g += 9 * t; b += 3 * t
                s = 1 + .20 * fin + .07 * np.sin(v * (.9 + q2)) * (1 if q2 > .55 else 0) + .10 * mid
                r *= s; g *= s; b *= s; m = .2 * fin
                e2 = fbm2(x / 52 + 3, z / 70, 263, 4.0 + lo * .6, .58) + .24 * low - .07; t = sst(.30, .52, e2 + .1 * fin) * .7; r += (43 - r) * t; g += (41 - g) * t; b += (28 - b) * t
                f = sst(.56, .64, e2 + .06 * fin) * (1 - sst(.05, .12, slope[j, i])); r += (30 - r) * f; g += (32 - g) * f; b += (31 - b) * f; w = max(w, .3 * t, .97 * f); m *= 1 - f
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
                r, g, b = 56.0, 49.0, 29.0
                t = sst(-.30, .34, a + .5 * e + .35 * fin); r += (44 - r) * t; g += (36 - g) * t; b += (24 - b) * t
                t = sst(.02, .55, -a + .55 * e + .3 * fin) * .85; r += (76 - r) * t; g += (59 - g) * t; b += (41 - b) * t
                # Some hillsides are olive grass and some dead bracken.
                t = sst(-.10, .30, fbm2(x / 260, z / 260, 232, 4.0) + .3 * e); r += (56 - r) * t * .7; g += (55 - g) * t * .7; b += (30 - b) * t * .7
                t = sst(.24, .55, e + .3 * a + .25 * fin) * .8; r += (30 - r) * t; g += (31 - g) * t; b += (20 - b) * t; m = .75 * t
                s = 1 + .38 * fin + .22 * big; r *= s; g *= s; b *= s; m += .3 * fin + .25 * e
                if k == 7:
                    n = fbm2(x / 130, z / 130, 251, 5.0)
                    t = sst(.36, .66, n + .35 * e + .2 * fin) * .8; r += (80 - r) * t; g += (71 - g) * t; b += (57 - b) * t; m -= .3 * t
                    # Standing water in the low places after the rain.
                    e2 = fbm2(x / 74 + 9, z / 110, 261, 6.0 + lo * .6, .60) + .20 * low - .05 + few; t = sst(.50, .66, e2 + .10 * fin); w = max(w, .55 * sst(.34, .56, e2 + .1 * fin))
                    r += (31 - r) * t; g += (32 - g) * t; b += (30 - b) * t; w = max(w, .97 * t); m *= 1 - t
                # Granite comes through where the soil is thin, and water stands in the hollows beside it.
                t = sst(.46, .60, fbm2(x / 61, z / 61, 253, 5.0 + lo, .58) + .22 * n2(x / 300, z / 300, 254) - .16 * low - .05 + few)
                if t > 0:
                    f = .75 + .5 * fbm2(x / 6, z / 6, 255, 3.0 + lo) - .4 * max(0.0, 1 - abs(n2((x + .6 * z) / 3.6, (z - .6 * x) / 8, 256)) * 6)
                    r += (92 * f - r) * t; g += (88 * f - g) * t; b += (84 * f - b) * t; m += 1.6 * t * f
                if k == 4:
                    e2 = fbm2(x / 88 + 9, z / 120, 262, 5.0 + lo * .6, .60) + .24 * low - .09 + few; t = sst(.52, .63, e2 + .08 * fin) * (1 - sst(.05, .12, slope[j, i])); w = max(w, .97 * t, .45 * sst(.38, .54, e2))
                    r += (31 - r) * t; g += (32 - g) * t; b += (30 - b) * t; m *= 1 - t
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
                r, g, b = 54.0, 52.0, 33.0
                e = fbm2(x / 15, z / 15, 241, 4.0 + lo)
                t = sst(-.1, .5, mid + .4 * big); r += 15 * t; g += 9 * t; b += 2 * t
                t = sst(.14, .5, e - .25 * mid) * .6; r += (40 - r) * t; g += (40 - g) * t; b += (24 - b) * t
                # The wind has laid it one way: long pale streaks of dead grass over the green.
                t = sst(.05, .6, fbm2((x * .8 + z * .6) / 21, (-x * .6 + z * .8) / 4.6, 242, 3.0 + lo) + .3 * mid) * .55; r += (86 - r) * t; g += (76 - g) * t; b += (52 - b) * t
                s = 1 + .26 * fin + .05 * np.sin(x * .42) * (1 - sst(40, 90, dp[j, i])); r *= s; g *= s; b *= s; m = .2 * fin + .12 * e
                t = sst(.34, .74, fbm2(x / 30, z / 41, 281, 6.0 + lo) + .2 * fin) * (1 - sst(20, 70, dp[j, i])); r += (33 - r) * t * .8; g += (31 - g) * t * .8; b += (22 - b) * t * .8; w = max(w, .5 * t)
                e2 = fbm2(x / 44 + 5, z / 30, 264, 4.0 + lo * .6, .6); t = sst(.50, .58, e2 + .05 * fin) * sst(11, 18, dp[j, i]); w = max(w, .97 * t, .4 * sst(.36, .52, e2)); r += (31 - r) * t; g += (32 - g) * t; b += (29 - b) * t; m *= 1 - t
            y = h[j, i] - SEA; d = sd[j, i]; rk = rocky[j, i]; town = urb[j, i]; dock = quay(x, z) * sst(-2, 2, d)
            # Where the houses stand close the ground between them is paved: yards, car parks, and here and there a garden.
            if (town > .02 or dock > .02) and k != 5:
                ca_, sa_ = .83, .56; a0 = (x * ca_ + z * sa_) / 15 + 1.1 * n2(x / 37, z / 37, 374); b0 = (z * ca_ - x * sa_) / 19 + 1.1 * n2(x / 41, z / 41, 375); i0 = int(np.floor(a0)); j0 = int(np.floor(b0)); pick = r2(i0, j0, 371) + .10 * mid; tone = r2(i0, j0, 372)
                edge_ = min(min(a0 - i0, 1 - a0 + i0) * 15, min(b0 - j0, 1 - b0 + j0) * 19); e = fbm2(x / 6.5, z / 6.5, 373, 4.0 + lo)
                f = max(sst(.10, .45, town), dock)
                s = 1 + .16 * e + .10 * fin
                if pick < .50 + .3 * dock or k == 0 or dock > .5: R, G, B = (60 + 16 * tone) * s, (60 + 15 * tone) * s, (60 + 13 * tone) * s; W = .42 + .5 * sst(.18, .42, e + .3 * mid)
                elif pick < .84 - .2 * (1 - town): R, G, B = (70 + 14 * tone) * s, (67 + 13 * tone) * s, (62 + 12 * tone) * s; W = .25 + .3 * sst(.2, .5, e)
                else: R, G, B = 38 * s + 8 * tone, 43 * s + 6 * tone, 27 * s; W = .1; m += .5 * f * sst(.1, .4, e)
                if edge_ < max(.35, px * .6): R *= .62; G *= .62; B *= .60
                r += (R - r) * f; g += (G - g) * f; b += (B - b) * f; w += (W - w) * f; m *= 1 - .8 * f
            # The shore: sand wet by the last tide, rock dark up to the splash line.
            if rk < .5 and (d < 0 or k == 5) and d < 200:
                e = fbm2(x / 30, z / 9, 291, 4.0 + lo * .5)
                f = sst(3.6, .4, y + .5 * e)
                t = 1 + .22 * mid + .16 * fbm2((x + z) / 60, (x - z) / 9, 292, 4.0) - .25 * sst(.25, .5, n2(x / 70, z / 70, 293) + .5 * e); r = (108 - 50 * f + 16 * fin) * t; g = (95 - 39 * f + 14 * fin) * t; b = (77 - 19 * f + 12 * fin) * t; m = .05 * fin * (1 - f)
                w = .22 + .55 * f + .3 * sst(.2, .5, e) * f
            e = 0.0
            if rk > .05 and k != 6 and (d < 52 + 16 * abs(mid) or slope[j, i] > .62) and -640 < d < 260:
                e = fbm2(x / 22, z / 22, 311, 4.0); c = fbm2(x / 13, z / 13, 301, 4.6 + lo * .9, .62) - .55 * max(0.0, 1 - abs(n2((x + .6 * z) / 5.2 + e, (z - .6 * x) / 13, 302)) * 7) - .3 * max(0.0, 1 - abs(n2((x - .5 * z) / 11, (z + .5 * x) / 4.6 + e, 303)) * 7)
                t = max(sst(50, 24, d + 14 * mid), sst(.62, .95, slope[j, i] + .2 * e)) * min(1.0, rk * 2.4)
                q = sst(5.2, 1.6, y + 1.8 * e)
                lich = sst(.1, .4, e) * (1 - q)
                br = (84 + 3 * lich) * (1 - q) + 27 * q; bg = (79 + 3 * lich) * (1 - q) + 28 * q; bb = (78 - 3 * lich) * (1 - q) + 29 * q
                s = max(.30, .84 + .46 * c + .24 * fin)
                r += (br * s - r) * t; g += (bg * s - g) * t; b += (bb * s - b) * t; m = m * (1 - t) + t * 2.0 * c
                pl = sst(.34, .48, -c + .6 * e) * q * sst(.4, 1.4, y); w = max(w * (1 - t), t * (.18 + .3 * q + .5 * pl)); m *= 1 - pl * t
            # Hedges and banks.
            if hd[j, i] > 0 and k != 3 and town < .4 and dock < .3:
                e = n2(x / 3.1, z / 3.1, 321); f = sst(1.9 + .9 * e, .7, dh[j, i]) * hd[j, i] * sst(-.75, -.35, n2(x / 23, z / 23, 322) * 1.2 + (hd[j, i] - .6))
                s = .8 + .5 * e + .3 * fin
                r += (30 * s - r) * f; g += (33 * s - g) * f; b += (20 * s - b) * f; m = m * (1 - f) + f * (2.3 + .9 * e); w *= 1 - f
                f = .30 * (1 - sst(1.5, 6.0, dh[j, i])) * hd[j, i]; r *= 1 - f; g *= 1 - f; b *= 1 - f
            # Roads: a trodden shoulder, a ragged edge, then the surface: darker and wetter down the wheel lines, patched
            # and cracked, dry on the crown. Its width wanders and mud comes in over the edges.
            hw = wr[j, i] * .5
            if hw > 0 and dr[j, i] < hw + 3.2:
                e = fbm2(x / 9, z / 9, 331, 3.0 + lo); e2 = n2(x / 38, z / 38, 332); q = dr[j, i] - .45 * e - .35 * e2 * hw * .4; soft = max(.35, px * .7)
                if town > .3:
                    # A pavement behind its kerb.
                    q = dr[j, i]; f = sst(hw + 2.2 + soft, hw + 2.2 - soft, q); s = 1 + .08 * e + .06 * fin; r += (92 * s - r) * f; g += (90 * s - g) * f; b += (85 * s - b) * f; m *= 1 - f; w += (.45 - w) * f
                f = sst(hw + 2.6, hw + .4, q) * .75 * (1 - sst(.2, .4, town)); s = 1 + .3 * e + .15 * fin; r += (52 * s - r) * f; g += (47 * s - g) * f; b += (33 * s - b) * f; m *= 1 - f; w = max(w * (1 - f), f * .55 * sst(.15, .4, e + .3 * e2))
                f = sst(hw + soft, hw - soft, q)
                lane = hw * .5; t = q - lane; wheel = np.exp(-((abs(t) - .8) / .38) ** 2) if hw > 2.2 else np.exp(-((q - .8) / .38) ** 2)
                patch = 1.0 if r2(int(np.floor((x * .8 + z * .6) / 4.3)), int(np.floor((z * .8 - x * .6) / 2.9)), 333) > .90 else 0.0
                s = (1 + .13 * e + .10 * fin - .20 * wheel - .26 * patch - .20 * sst(hw - .9, hw, q)); old = .5 + .5 * n2(x / 210, z / 210, 334)
                r += ((60 + 8 * old) * s - r) * f; g += ((61 + 6 * old) * s - g) * f; b += (64 * s - b) * f; m = m * (1 - f) - .02 * wheel * f
                w = w * (1 - f) + f * min(.93, .34 + .30 * wheel + .42 * sst(.05, .45, e + .5 * e2) + .2 * sst(hw - 1.2, hw - .2, q))
            # Tracks: two ruts that hold water, grass between them, and bare trodden ground at the sides.
            hw = wt[j, i] * .5
            if hw > 0 and dt[j, i] < hw + 2:
                e = fbm2(x / 6, z / 6, 341, 3.0 + lo); e2 = n2(x / 24, z / 24, 342); q = dt[j, i] - .4 * e
                f = sst(hw + .9, hw - .5, q) * (.62 + .38 * sst(-.5, .1, e)); rut = np.exp(-((dt[j, i] - .85) / .36) ** 2); s = 1 + .25 * e + .12 * fin
                mid_ = np.exp(-(dt[j, i] / .42) ** 2) * .7
                r += ((78 - 22 * rut - 24 * mid_) * s - r) * f; g += ((67 - 17 * rut - 12 * mid_) * s - g) * f; b += ((50 - 10 * rut - 18 * mid_) * s - b) * f; m = m * (1 - f) - .12 * rut * f
                w = w * (1 - f) + f * max(.25 * sst(.0, .4, e), rut * (.35 + .6 * sst(.0, .35, e + e2)))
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
                e = fbm2(x / 4, z / 4, 351, 3.0 + lo); f = sst(8.3, 7.5, dp[j, i] + .9 * e + .8 * n2(x / 7, z / 7, 352))
                t = sst(15, 7, dp[j, i] + 5 * e) * .5; r += (40 - r) * t; g += (38 - g) * t; b += (32 - b) * t
                s = .92 + .22 * r2(int(np.floor(x / 5.2)), int(np.floor(z / 7.5)), 353) + .14 * e + .10 * fin
                # Old slabs: open joints with moss in them, corners broken away, stains.
                a = min(abs(x / 5.2 - np.round(x / 5.2)) * 5.2, abs(z / 7.5 - np.round(z / 7.5)) * 7.5); c = sst(max(.10, px * .6), 0, a) * (.4 + .5 * sst(-.3, .3, e))
                s *= 1 - .45 * sst(.25, .6, fbm2(x / 13, z / 13, 354, 4.0 + lo)) ; r += ((60 * s) * (1 - c) + 22 * c - r) * f; g += ((60 * s) * (1 - c) + 25 * c - g) * f; b += ((60 * s) * (1 - c) + 14 * c - b) * f; m *= 1 - f; w = max(w, f * (.35 + .4 * sst(0, .4, e)))
            col[j, i, 0] = r; col[j, i, 1] = g; col[j, i, 2] = b; micro[j, i] = m; w2[j, i] = min(1.0, max(0.0, w))

def sst_np(a, b, x): t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)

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
        # Where the low rock off the shore comes near the surface.
        reef = bake + '/reef.npy'
        if not os.path.exists(reef):
            f = np.zeros((N, N), bool); c = np.arange(N) * STEP
            for a in range(0, N, 512):
                xs, zs = np.meshgrid(X0 + c, Z0 + c[a:a + 512]); hh, sd, rk = s.heights(xs, zs); f[a:a + 512] = (hh > SEA - .6) & (sd < 0)
            np.save(reef, f)
        s.reef = np.load(reef)
        # How closely built a place is, and how far it lies under or over the land about it.
        bm = np.zeros((N, N), 'u1')
        for p in v['builds']: cv2.fillPoly(bm, [np.round((p - [X0, Z0]) / STEP * 16).astype('i4')], 1, shift=4)
        s.urb = sst_np(.085, .20, cv2.GaussianBlur(bm.astype('f4'), (0, 0), 48 / STEP)).astype('f4')
        s.hol = np.clip(cv2.GaussianBlur(s.h, (0, 0), 130 / STEP) - s.h, -20, 20).astype('f4')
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
        # How far each point is from the middle of the nearest road, and that road's width.
        S = 2; line = np.full((2, q * S, q * S), 255, 'u1'); wide = np.zeros((2, q, q), 'f4')
        for i in s.near(s.rb, ox - 9, oz - 9, ex + 9, ez + 9):
            p, w, k = s.v['roads'][i]; k = 1 if k else 0
            cv2.polylines(line[k], [np.round((p - [ox, oz]) / px * S * 16 - 8).astype('i4')], False, 0, 1, shift=4)
            cv2.polylines(wide[k], [T(p)], False, float(w), max(2, int(np.ceil((w + 7) / px))), shift=4)
        away = [cv2.resize(cv2.distanceTransform(line[k], cv2.DIST_L2, 5), (q, q), interpolation=cv2.INTER_AREA).astype('f8') * px / S for k in (0, 1)]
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
        paint(xs, zs, px, h, kind, pid, ang.astype('f8'), sd, rk, slope, dh.astype('f8'), hdv.astype('f8'), away[0], wide[0].astype('f8'), away[1], wide[1].astype('f8'), db.astype('f8'), dp.astype('f8'), dq, qu, qv, s.sample(s.urb, xs, zs).astype('f8'), s.sample(s.hol, xs, zs).astype('f8'), col, micro, wet)
        # Light: the open sky above, more of it from the two bright quarters, less in every hollow.
        H = (h + micro).astype('f4'); gz, gx = np.gradient(H, px)
        il = 1 / np.sqrt(1 + gx * gx + gz * gz); nx, nz = -gx * il, -gz * il
        # Warm from the two gaps low in the cloud, cool from the rest, which is a little brighter overhead.
        d1 = nx * .45 + il * .29 - nz * .845; d2 = -nx * .887 + il * .29 + nz * .36
        E = (.60 * (.42 + .58 * il))[..., None] * (.93, 1.0, 1.07) + (.80 * np.maximum(0, d1) + .66 * np.maximum(0, d2))[..., None] * (1.07, 1.0, .90)
        occ = 0
        for r, g in ((1.4, .34), (5.5, .13), (13, .05)):
            if r / px > .5: occ = occ + g * np.minimum(0, H - cv2.GaussianBlur(H, (0, 0), min(r / px, M / 2)))
        E = E * np.exp(np.maximum(occ, -1.4))[..., None]
        lin = (np.clip(col, 2, 255) / 255) ** 2.2 * E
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
    return bool(w.reef[max(0, b - 1):b + n, max(0, a - 1):a + n].any() or ((d > -4) | ((r > .02) & (d > -240)) | ((d > -190) & (w.h[max(0, b - 1):b + n, max(0, a - 1):a + n] > SEA - 2))).any())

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
