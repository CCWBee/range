"""Paints the island as a quadtree of 512 pixel tiles, each computed at its own size from the map data, with
the dusk sky light and its occlusion already in the colour and the wetness of the ground in alpha. Every
tile carries its own heights. Coarser levels are averaged from finer ones, never the other way.
Run: python tools/picture_land.py BAKE OUT [workers] ; python tools/picture_land.py BAKE --look x z span out.png"""
import sys, os, time, pickle, struct, zlib, io, json, gzip, heapq
import numpy as np, cv2
from numba import njit
from PIL import Image
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from picture_noise import n2, fbm2, ridge2, r2, sst
from picture_bays import masks, moat, haven, skerry, ROCCO
import picture_sites, regent_tunnel

SEA = -82.6; X0, Z0, SPAN = -7000.0, -14000.0, 20000.0
N = 4097; STEP = SPAN / 4096
LIGHT = (2224.4, 2592.4)
FINE6 = (-3600, -2700, 4100, 3300)
# The bombing range on the low ground behind the bay: middles of the concrete, and the heading they are laid on.
RANGE_PADS = [(178, 74), (-272, 102), (-820, 150)]; PAD_TURN = np.radians(-6.0)
RANGE_TRACK = np.array([(560, 60), (430, 40), (300, 52), (178, 108), (20, 128), (-120, 132), (-272, 136), (-460, 148), (-640, 170), (-820, 184), (-1010, 196)], float)
FINE7 = [(1650, 1650, 2700, 2920), (-260, -720, 300, 0)]
# The town's own ground, where the mapped use of the land says what lies between the buildings, and the made ground south
# of the harbour, all of it hard standing but for its parks.
TOWN = (2300, -8300, 5200, -5000); CORE = (2650, -7000, 3700, -5700); FINE6T = (1900, -8000, 4700, -5300)
MADE = [(3640, -5990), (3760, -6040), (3850, -6075), (3935, -6160), (4600, -6160), (4600, -5400), (3640, -5400)]
# A car park with no building near enough to claim it.
CARS = [(2708, -5824), (2828, -5830), (2834, -5774), (2771, -5716), (2728, -5760)]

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
def ground(xs, zs, base, sd, rocky, bay, strand, out):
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
        s = shoal(x, z, d) * (1 - built) * (1 - bay.flat[k])
        if s > .02:
            # Low ledges, worn flat on top and cut by gullies along the same two sets of joints as the cliffs.
            n = .6 * fbm2(x / 27, z / 27, 411, 4.0) + .4 * fbm2(x / 7, z / 7, 412, 4.0, .55)
            f = n * 4.2 + .4 * n2(x / 13, z / 13, 413); fl = np.floor(f); n = .4 * n + .6 * (fl + sst(.3, .7, f - fl)) / 4.2
            n -= .5 * max(0.0, 1 - abs(n2((x + .6 * z) / 14, (z - .6 * x) / 52, 414)) * 5) + .35 * max(0.0, 1 - abs(n2((x - .5 * z) / 40, (z + .5 * x) / 12, 415)) * 6)
            h = max(h, SEA - 3.4 + 5.2 * s + 2.3 * n * (.3 + s))
            rocky.flat[k] = max(r, sst(.05, .4, s))
        rl = np.hypot(x - ROCCO[0], z - ROCCO[1])
        if rl < 80 and bay.flat[k] > 0:
            # The rock under the tower in the western bay: level round its foot, then broken blocks down to the sand.
            n = .7 * fbm2(x / 17, z / 17, 421, 4.0) + .3 * fbm2(x / 5, z / 5, 422, 3.0); f = n * 4 + .4 * n2(x / 11, z / 11, 423); fl = np.floor(f); n = .4 * n + .6 * (fl + sst(.3, .7, f - fl)) / 4
            m = np.hypot(.82 * (x - ROCCO[0]) + .57 * (z - ROCCO[1]), 1.45 * (.82 * (z - ROCCO[1]) - .57 * (x - ROCCO[0]))) + 26 * n2(x / 34, z / 34, 424) + 9 * n
            h = max(h, SEA + 3.2 + 3.4 * n * sst(8, 17, rl) - 10 * sst(14, 66, max(m, 1.1 * rl - 34)))
            rocky.flat[k] = max(rocky.flat[k], 1 - sst(46, 58, m))
        # The survey gives some of a bay its beach and stops along a line; the rest is laid at the same slope.
        if strand.flat[k] > 0 and -200 < d < 0: h = max(h, SEA + 2.1 + .025 * d - 7 * (1 - strand.flat[k]) + .25 * fbm2(x / 60, z / 60, 131, 3.0))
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
def drain(h, out, parent, order):
    """The way water leaves every cell of a grid of heights, and how many cells drain through it: the land is flooded from
    the sea inwards, lowest first, so a hollow fills and spills over its lowest lip."""
    H, W = h.shape; seen = np.zeros((H, W), np.uint8); heap = [(0.0, 0)]; heap.pop()
    for j in range(H):
        for i in range(W):
            if out[j, i] and (j == 0 or i == 0 or j == H - 1 or i == W - 1 or not (out[j - 1, i] and out[j + 1, i] and out[j, i - 1] and out[j, i + 1])):
                heapq.heappush(heap, (h[j, i], j * W + i)); seen[j, i] = 1
            elif out[j, i]: seen[j, i] = 1
    n = 0
    while heap:
        y, k = heapq.heappop(heap); order[n] = k; n += 1; j = k // W; i = k % W
        for b in range(-1, 2):
            for a in range(-1, 2):
                u, v = i + a, j + b
                if u < 0 or v < 0 or u >= W or v >= H or seen[v, u]: continue
                seen[v, u] = 1; parent[v * W + u] = k; heapq.heappush(heap, (max(h[v, u], y + 1e-4), v * W + u))
    many = np.ones(H * W, np.float32)
    for m in range(n - 1, -1, -1):
        k = order[m]
        if parent[k] >= 0: many[parent[k]] += many[k]
    return many

@njit(cache=True)
def pool(x, z, line, flow, flat, low, fin, more):
    """Standing water and the soaked ground round it, both 0 to 1. Pools lie along the lines the land drains by, strung out
    where the bed is level and wider the more ground drains through; a few more fill the bottoms of level hollows."""
    if flat <= 0: return 0.0, 0.0
    d = line + 5 * n2(x / 26, z / 26, 501) + 2.4 * n2(x / 9, z / 9, 502) + .9 * fin
    bead = n2(x / 120, z / 120, 503) + .55 * n2(x / 43, z / 43, 504) + more
    big = 1.1 + 2.6 * max(0.0, flow)
    e = big * (3.0 * sst(.16, .80, bead) - .25) * flat - max(0.0, d)
    t = sst(-.2, .9, e) if bead > .16 else 0.0
    # Off the drains water lies in thin broken strips, all drawn out much the same way.
    u = .91 * x + .42 * z; v = -.42 * x + .91 * z
    a = fbm2(u / 150 + 9, v / 34, 262, 5.0, .58) + .22 * low + .07 * fin + more - .05
    # Water is there or it is not: a faint one would only be a dark stain.
    t = sst(.45, .80, max(t, sst(.66, .72, a) * flat))
    return t, max(.9 * sst(-4, 0, e) * flat, sst(.60, .69, a) * flat)

@njit(cache=True)
def paint(xs, zs, px, h, kind, pid, ang, sd, rocky, slope, dh, hd, dr, wr, dt, wt, db, dp, dq, qu, qv, urb, hol, line, flow, tilt, down, lot, turn, edge, home, work, park, dens, pond, col, micro, w2):
    lo = np.log2(1 / px) if px < 1 else 0.0
    for j in range(xs.shape[0]):
        for i in range(xs.shape[1]):
            x = xs[j, i]; z = zs[j, i]; k = kind[j, i]; p = pid[j, i]
            q0 = r2(p, 3, 7); q1 = r2(p, 5, 11); q2 = r2(p, 9, 13)
            big = fbm2(x / 420, z / 420, 201, 4.0); mid = fbm2(x / 46, z / 46, 211, 4.0); fin = fbm2(x / 5.5, z / 5.5, 221, 2.4 + lo)
            ca = np.cos(ang[j, i]); sa = np.sin(ang[j, i]); u = x * ca + z * sa; v = -x * sa + z * ca
            m = 0.0; w = 0.0; low = min(1.0, max(-1.0, hol[j, i] / 5)); few = .10 * n2(x / 900, z / 900, 258)
            flat = 1 - sst(.030, .052, max(tilt[j, i], .7 * slope[j, i]) + .009 * n2(x / 11, z / 11, 507)); wide = line[j, i]; much = flow[j, i]
            if k == 1 or k == 0:
                # Grey olive: winter pasture is dull, and lies nearer to the grey of the sky than the moor does.
                r, g, b = 46 + 8 * q0, 48 + 7 * q0, 34 + 5 * q0 + 3 * q1
                t = sst(-.25, .55, mid + .5 * big); r += 9 * t; g += 8 * t; b += 6 * t
                s = 1 + .13 * fin + .04 * np.sin(v * (.9 + q2)) * (1 if q2 > .55 else 0) + .08 * mid
                r *= s; g *= s; b *= s; m = .2 * fin
                f, t = pool(x, z, wide, much, flat, low, fin, -.16); t *= .7; r += (42 - r) * t; g += (42 - g) * t; b += (31 - b) * t
                r += (30 - r) * f; g += (32 - g) * f; b += (31 - b) * f; w = max(w, .2 * t, .97 * f); m *= 1 - f
            elif k == 2:
                row = np.sin(v * 6.283 / (1.9 + 1.2 * q2))
                if px > 1.0: row *= .35
                if q0 < .30: r, g, b = 55.0, 51.0, 39.5; m = .10 * row
                elif q0 < .60: r, g, b = 47.0, 49.0, 35.0; m = .14 * row
                elif q0 < .84: r, g, b = 58.0, 56.0, 42.0; m = .06 * row
                elif q0 < .985: r, g, b = 46.0, 49.0, 36.0; m = .12 * row
                else: r, g, b = 60.0, 62.0, 60.0; m = .08 * row; w = .35
                s = 1 + .06 * row + .10 * fin + .12 * mid + .12 * big + .04 * np.sin(v * 6.283 / 21)
                r *= s; g *= s; b *= s
                wl = sst(.34, .5, mid + .3 * fin); r -= 8 * wl; g -= 7 * wl; b -= 5 * wl; w = max(w, .35 * wl)
            elif k == 3:
                c, who = crown(x, z, 8.2, 31); c2, who2 = crown(x + 3, z - 2, 4.6, 41)
                c = max(c, c2 * .6)
                r, g, b = 22 + 20 * who + 24 * c, 26 + 18 * who + 24 * c, 17 + 9 * who + 12 * c
                s = 1 + .25 * fin + .2 * big; r *= s; g *= s; b *= s; m = 5.2 * c + .5 * fin
            elif k == 4 or k == 7:
                # Broad ground first: whole hillsides of olive grass, of brown bracken and of nearly black heather, each hundreds of
                # metres across with a torn edge, and little going on inside any of them.
                e = fbm2(x / 17, z / 17, 241, 4.0 + lo); a = fbm2(x / 74 + .35 * mid, z / 74, 231, 4.0 + lo * .5); far = fbm2(x / 640 + .22 * a, z / 430 + .16 * a, 232, 3.5, .5)
                r, g, b = 51.0, 48.0, 27.0
                t = sst(-.12, .20, fbm2(x / 520 + 7.3, z / 380 + .20 * a, 233, 3.5, .5) + .16 * a + .07 * e); r += (57 - r) * t; g += (48 - g) * t; b += (30 - b) * t
                t = sst(.06, .24, far + .20 * a + .09 * e + .04 * fin); r += (36 - r) * t; g += (31 - g) * t; b += (22 - b) * t; m = .35 * t
                t = sst(.24, .60, -a + .45 * e + .3 * fin) * .40; r += (70 - r) * t; g += (59 - g) * t; b += (36 - b) * t
                t = sst(.26, .58, e + .3 * a + .25 * fin) * .45; r += (30 - r) * t; g += (29 - g) * t; b += (19 - b) * t; m += .5 * t
                s = 1 + .24 * fin + .14 * big + .10 * a; r *= s; g *= s; b *= s; m += .22 * fin + .15 * e
                # Bare wet gravel lies in long braided strips on the level ground, with the paths and the water running through it.
                t = sst(.20, .38, fbm2((.91 * x + .42 * z) / 330 + 3, (-.42 * x + .91 * z) / 74 + .25 * a, 234, 5.0, .55) + .06 * fin) * (1 - sst(.05, .12, tilt[j, i])) * .85
                q = 1 + .20 * e + .22 * fin; r += (57 * q - r) * t; g += (54 * q - g) * t; b += (50 * q - b) * t; w = max(w, .30 * t); m *= 1 - .6 * t
                if k == 7:
                    n = fbm2(x / 130, z / 130, 251, 5.0)
                    t = sst(.36, .66, n + .35 * e + .2 * fin) * .8; r += (80 - r) * t; g += (71 - g) * t; b += (57 - b) * t; m -= .3 * t
                # Granite comes through where the soil is thin, and water stands in the hollows beside it.
                t = sst(.52, .70, fbm2(x / 61, z / 61, 253, 5.0 + lo, .58) + .22 * n2(x / 300, z / 300, 254) - .16 * low - .05 + few) * .8
                if t > 0:
                    f = .80 + .28 * fbm2(x / 6, z / 6, 255, 3.0 + lo) - .25 * max(0.0, 1 - abs(n2((x + .6 * z) / 3.6, (z - .6 * x) / 8, 256)) * 6)
                    r += (72 * f - r) * t; g += (69 * f - g) * t; b += (65 * f - b) * t; m += .9 * t * f
                # Rushes and black peat follow the drains, and water stands along them where they run level.
                t = .55 * sst(16, 3, wide + 6 * n2(x / 31, z / 31, 505) + 2 * e) * (1 - sst(.12, .25, slope[j, i])); r += (37 - r) * t; g += (39 - g) * t; b += (21 - b) * t; m += .35 * t * fin
                f, t = pool(x, z, wide, much, flat, low, fin, -.07 if k == 7 else -.05); t *= .8; r += (36 - r) * t; g += (34 - g) * t; b += (22 - b) * t
                r += (31 - r) * f; g += (32 - g) * f; b += (30 - b) * f; w = max(w, .24 * t, .97 * f); m *= 1 - f
                if slope[j, i] > .5 or rocky[j, i] > .3:
                    t = sst(.32, .75, slope[j, i] + .35 * e) * max(rocky[j, i], .4)
                    r += (62 + 20 * e - r) * t; g += (57 + 19 * e - g) * t; b += (51 + 18 * e - b) * t; m += .7 * e * t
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
                # Dead grass lies over the green in pale drifts.
                t = sst(.05, .6, fbm2((x * .8 + z * .6) / 13, (-x * .6 + z * .8) / 7.5, 242, 3.0 + lo) + .4 * mid) * .32; r += (74 - r) * t; g += (66 - g) * t; b += (42 - b) * t
                s = 1 + .18 * fin + .05 * np.sin(x * .42) * (1 - sst(40, 90, dp[j, i])); r *= s; g *= s; b *= s; m = .2 * fin + .12 * e
                t = sst(.34, .74, fbm2(x / 30, z / 41, 281, 6.0 + lo) + .2 * fin) * (1 - sst(20, 70, dp[j, i])); r += (33 - r) * t * .8; g += (31 - g) * t * .8; b += (22 - b) * t * .8; w = max(w, .5 * t)
                f, t = pool(x, z, wide, much, flat, low, fin, -.02); q = sst(11, 18, dp[j, i]); f *= q; t *= q; w = max(w, .97 * f, .24 * t); r += (31 - r) * f; g += (32 - g) * f; b += (29 - b) * f; m *= 1 - f
            if pond[j, i] > 0: f = sst(.46, .56, pond[j, i] + .22 * fbm2(x / 24, z / 24, 506, 4.0)) * (1 - sst(.05, .09, tilt[j, i])); r += (30 - r) * f; g += (32 - g) * f; b += (32 - b) * f; w += (.97 - w) * f; m *= 1 - f
            y = h[j, i] - SEA; d = sd[j, i]; rk = rocky[j, i]; green = park[j, i]; dock = quay(x, z) * sst(-2, 2, d) * (1 - green) * sst(8.5, 5.5, y)
            near_ = sst(60, 34, db[j, i]); yard = work[j, i] * sst(1, 4, d) * (1 - green); town = max(max(sst(.10, .45, urb[j, i]), home[j, i] * near_) * (1 - green), max(yard, dock))
            # Between the houses each building has its own plot, walled off from the next: paved to the street, a yard or a
            # garden behind. Works and quays are laid in slabs from one side to the other.
            # Ground too steep to build on goes wild, and so do parts of the works far from any shed, and their bank above the rocks.
            wild = 0.0; heap_ = 0.0
            if town > .02 and dock < .1:
                a = dr[j, i] - wr[j, i] * .5; wild = sst(.26, .42, tilt[j, i] + .05 * mid) * sst(1.5, 5, a)
                if yard > .5 and db[j, i] > 26:
                    c = .83 * x + .56 * z; t = -.56 * x + .83 * z; j1 = int(np.floor(t / 74)); i1 = int(np.floor(c / 96 + .4 * j1)); q = r2(i1, j1, 388); f = sst(26, 36, db[j, i] + 6 * mid) * sst(3, 7, a)
                    wild = max(wild, max(sst(50, 40, d + 14 * mid) * (1 - quay(x, z)), 1.0 if q < .34 else 0.0) * f * sst(-.42, -.20, fin + mid)); heap_ = f if q > .74 else 0.0
                town *= 1 - wild
            if town > .02 and k != 5:
                p = lot[j, i]; q0, q1, q2, q3 = r2(p, 3, 371), r2(p, 5, 372), r2(p, 7, 373), r2(p, 11, 374); e = fbm2(x / 6.5, z / 6.5, 373, 4.0 + lo); W = .34; M = 0.0
                ca = np.cos(turn[j, i]); sa = np.sin(turn[j, i]); u = x * ca + z * sa; v = -x * sa + z * ca; near = db[j, i]; s = 1 + .13 * e + .09 * fin; street = dr[j, i] - wr[j, i] * .5 - 2.2
                if heap_ > .5:
                    # Crushed stone, with heaps of it tipped here and there.
                    c, q = crown(x + 2 * e, z, 17.0, 389); c = 1.6 * max(0.0, c - .52) if q > .45 else 0.0; R, G, B = 80 + 13 * e, 76 + 12 * e, 69 + 11 * e; s = 1 + .10 * fin + .12 * mid; M = 4.2 * c; W = .30 - .2 * min(1.0, 2 * c)
                elif yard > .5 or dock > .5 or near > 60:
                    # Bays of concrete and old tarmac, like beside like, joints between the slabs, oil and patches.
                    s = 1 + .05 * e + .06 * fin; j0 = int(np.floor(v / 23)); i0 = int(np.floor(u / 34 + .37 * j0)); a = min(.99, max(0.0, .47 + .62 * n2(i0 * .27 + p * .37, j0 * .19 + p * .11, 387) + .30 * (r2(i0, j0, p + 378) - .5))); c = r2(int(np.floor(u / 6)), int(np.floor(v / 6)), 379)
                    if a < .48: R, G, B = 49 + 18 * a, 53 + 18 * a, 60 + 18 * a
                    elif a < .84: R, G, B = 70 + 12 * c, 74 + 12 * c, 79 + 11 * c
                    else: R, G, B = 66 + 5 * c, 66 + 5 * c, 65 + 4 * c
                    joint = min(abs(u / 6 - np.round(u / 6)), abs(v / 6 - np.round(v / 6))) * 6
                    if .48 <= a < .84: s *= 1 - .24 * sst(max(.16, px * .8), 0, joint)
                    s *= 1 - .14 * sst(.22, .5, fbm2(x / 15, z / 15, 380, 4.0 + lo)); W = .57 + .37 * sst(.64, .72, fbm2(x / 38, z / 23, 381, 4.0 + lo * .5) + .05 * fin) * flat
                    if edge[j, i] < max(.35, px * .7) and yard > .5 and q3 < .55 and street > 1: a = min(1.0, .4 / px); R += (34 - R) * a; G += (37 - G) * a; B += (40 - B) * a; M = 1.1 * a
                    if near > 1.2 and near < 60 and street > 1:
                        # Rows of parked cars and vans, nose to tail with gaps, and stacks and skips along the sheds.
                        row = v / 17 + .5; a = (row - np.floor(row) - .5) * 17; i1 = int(np.floor(u / 2.7)); j1 = int(np.floor(row)); c = r2(i1, j1, 382); big_ = r2(int(np.floor(u / 40)), j1, 383)
                        if big_ < .42 and abs(a) < 2.35 and yard > .5:
                            q = abs(u / 2.7 - i1 - .5) * 2.7
                            if c < .62 and q < .92: t = r2(i1, j1, 384); R, G, B = 26 + 74 * t * t, 27 + 74 * t * t, 30 + 76 * t * t; s = 1.0; M = 1.3 + .5 * (abs(a + .2) < 1.1); W = .3
                            elif q > 1.22 and px < .8: s *= 1.22
                else:
                    leafy = .86 - .70 * sst(.17, .36, dens[j, i]); front = sst(9, 5, street + 2.5 * (q2 - .5)); back = q0 < leafy and near > 1.6 + 2.4 * q1
                    if q1 < .45: R, G, B = 55 + 12 * q3, 57 + 12 * q3, 61 + 11 * q3
                    elif q1 < .8: R, G, B = 70 + 12 * q3, 70 + 12 * q3, 69 + 11 * q3
                    else: R, G, B = 76.0, 70.0, 58.0
                    W = .46 + .12 * sst(.30, .60, e + .4 * mid)
                    if back and (front < .5 or q2 > .66) or near > 30 and q2 < .8:
                        t = sst(-.25, .35, e + .4 * mid); R, G, B = 40 + 10 * t + 6 * q3, 46 + 7 * t + 4 * q3, 28 + 4 * t; c = sst(.16, .42, fbm2(x / 4.2, z / 4.2, 385, 2.5 + lo) + .5 * sst(3.4, .8, edge[j, i]) - .12); R += (25 - R) * c; G += (30 - G) * c; B += (18 - B) * c; M = 1.7 * c; W = .06
                    # Walls between plots, some with a hedge grown over them.
                    if edge[j, i] < max(.42, px * .75) and near < 40 and street > .5:
                        a = min(1.0, .5 / px); M += 1.5 * a
                        if q3 * .5 + r2(p, 13, 375) * .5 < .45: R += (27 - R) * a; G += (32 - G) * a; B += (19 - B) * a
                        else: R += (66 - R) * a; G += (62 - G) * a; B += (57 - B) * a
                        W = .1
                f = town; r += (R * s - r) * f; g += (G * s - g) * f; b += (B * s - b) * f; w += (W - w) * f; m += (M - m) * f
            elif green > 0:
                # Parks: mown grass, not heath.
                e = fbm2(x / 19, z / 19, 386, 4.0 + lo); s = 1 + .16 * fin + .10 * e; f = green; r += ((45 + 5 * e) * s - r) * f; g += (50 * s - g) * f; b += (29 * s - b) * f; w += (.12 - w) * f; m *= 1 - .7 * f
            # The shore: sand wet by the last tide, rock dark up to the splash line.
            if rk < .5 and (d < 0 or k == 5) and d < 200:
                e = fbm2(x / 30, z / 9, 291, 4.0 + lo * .5)
                f = sst(3.6, .4, y + .5 * e)
                t = 1 + .22 * mid + .16 * fbm2((x + z) / 60, (x - z) / 9, 292, 4.0) - .25 * sst(.25, .5, n2(x / 70, z / 70, 293) + .5 * e); r = (108 - 50 * f + 16 * fin) * t; g = (95 - 39 * f + 14 * fin) * t; b = (77 - 19 * f + 12 * fin) * t; m = .05 * fin * (1 - f)
                w = .22 + .55 * f + .3 * sst(.2, .5, e) * f
            e = 0.0
            if rk > .05 and (k != 6 or rk > 1.1) and (d < 52 + 16 * abs(mid) or slope[j, i] > .62) and -640 < d < 260:
                e = fbm2(x / 22, z / 22, 311, 4.0); c = fbm2(x / 13, z / 13, 301, 4.6 + lo * .9, .62) - .55 * max(0.0, 1 - abs(n2((x + .6 * z) / 5.2 + e, (z - .6 * x) / 13, 302)) * 7) - .3 * max(0.0, 1 - abs(n2((x - .5 * z) / 11, (z + .5 * x) / 4.6 + e, 303)) * 7)
                t = max(sst(50, 24, d + 14 * mid), sst(.62, .95, slope[j, i] + .2 * e)) * min(1.0, rk * 2.4) * (1 - town * sst(7, 11, d))
                q = sst(5.2, 1.6, y + 1.8 * e)
                lich = sst(.1, .4, e) * (1 - q)
                br = (84 + 3 * lich) * (1 - q) + 27 * q; bg = (79 + 3 * lich) * (1 - q) + 28 * q; bb = (78 - 3 * lich) * (1 - q) + 29 * q
                s = max(.30, .84 + .46 * c + .24 * fin)
                r += (br * s - r) * t; g += (bg * s - g) * t; b += (bb * s - b) * t; m = m * (1 - t) + t * 2.0 * c
                pl = sst(.34, .48, -c + .6 * e) * q * sst(.4, 1.4, y); w = max(w * (1 - t), t * (.18 + .3 * q + .5 * pl)); m *= 1 - pl * t
            # Hedges and banks.
            if hd[j, i] > 0 and k != 3 and town < .4 and green < .5:
                e = n2(x / 3.1, z / 3.1, 321); f = sst(1.9 + .9 * e, .7, dh[j, i]) * hd[j, i] * sst(-.75, -.35, n2(x / 23, z / 23, 322) * 1.2 + (hd[j, i] - .6)) * (.35 if k == 4 else 1.0)
                s = .8 + .5 * e + .3 * fin
                r += (35 * s - r) * f; g += (37 * s - g) * f; b += (22 * s - b) * f; m = m * (1 - f) + f * (1.7 + .9 * e); w *= 1 - f
                f = .12 * (1 - sst(1.5, 5.0, dh[j, i])) * hd[j, i]; r *= 1 - f; g *= 1 - f; b *= 1 - f
            # Roads: a trodden shoulder, a ragged edge, then the surface: darker and wetter down the wheel lines, patched
            # and cracked, dry on the crown. Its width wanders and mud comes in over the edges.
            hw = wr[j, i] * .5
            if hw > 0 and dr[j, i] < hw + 3.2:
                e = fbm2(x / 9, z / 9, 331, 3.0 + lo); e2 = n2(x / 38, z / 38, 332); plain = 1 - .7 * sst(.2, .5, town); q = dr[j, i] - (.45 * e + .14 * e2 * hw) * (1 - sst(.2, .5, town)); dip = down[j, i] * flat * sst(.30, .48, n2(x / 64, z / 64, 335) + .5 * n2(x / 21, z / 21, 336)); soft = max(.35, px * .7)
                if town > .3:
                    # A pavement behind its kerb.
                    q = dr[j, i]; f = sst(hw + 2.2 + soft, hw + 2.2 - soft, q) * (0.0 if hw < 1.9 or yard > .5 and hw < 2.5 else 1.0); s = 1 + .08 * e + .06 * fin; r += (92 * s - r) * f; g += (90 * s - g) * f; b += (85 * s - b) * f; m *= 1 - f; w += (.45 - w) * f
                f = sst(hw + 2.6, hw + .4, q) * .75 * (1 - sst(.2, .4, town)); s = 1 + .3 * e + .15 * fin; r += (52 * s - r) * f; g += (47 * s - g) * f; b += (33 * s - b) * f; m *= 1 - f; w = max(w * (1 - f), f * .8 * dip)
                f = sst(hw + soft, hw - soft, q)
                lane = hw * .5; t = q - lane; wheel = np.exp(-((abs(t) - .8) / .38) ** 2) if hw > 2.2 else np.exp(-((q - .8) / .38) ** 2)
                patch = sst(.40, .47, n2(x / 10, z / 10, 333) + .12 * e) * sst(hw - .5, hw - .9, q)
                s = 1 + plain * (.13 * e + .10 * fin - .20 * wheel - .26 * patch - .20 * sst(hw - .9, hw, q)); old = .5 + .5 * n2(x / 210, z / 210, 334)
                r += ((60 + 8 * old) * s - r) * f; g += ((61 + 6 * old) * s - g) * f; b += ((64 + 3 * (1 - plain)) * s - b) * f; m = m * (1 - f) - .02 * wheel * f
                w = w * (1 - f) + f * min(.93, .34 + .28 * (1 - plain) + .16 * wheel * plain + .10 * sst(.05, .45, e + .5 * e2) + .6 * dip * sst(hw - 1.5, hw - .5, q))
            # Tracks: grass worn down along two lines a wheel or a boot wide, now plain, now nearly grown over, fainter where only feet go, and never a band
            # with an edge of its own. In the streets a footway is only a paler line of paving.
            hw = wt[j, i] * .5
            if hw > 0 and dt[j, i] < hw + 3:
                e = fbm2(x / 5, z / 5, 341, 3.0 + lo); long_ = n2(x / 83, z / 83, 342) + .6 * n2(x / 27, z / 27, 343); worn = (.08 + .92 * sst(-.50, .42, long_ + .25 * e)) * (.58 + .42 * sst(.80, 1.25, hw)); d2 = dt[j, i] + .10 * e
                if town > .5: f = sst(hw + .3, hw - .3, d2) * .24; s = 1 + .08 * fin; r += (84 * s - r) * f; g += (81 * s - g) * f; b += (75 * s - b) * f; m *= 1 - f
                elif w < .9:
                    gauge = .72 + .34 * hw + .12 * n2(x / 17, z / 17, 344); thin = .24 + .19 * (1 + n2(x / 13, z / 13, 345)) * (.6 + .3 * hw); fat = np.sqrt(thin * thin + .20 * px * px); worn *= 1 - sst(.10, .30, w)
                    rut = np.exp(-.5 * ((d2 - gauge) / fat) ** 2) * (thin / fat); trod = np.exp(-.5 * (d2 / (gauge + .5)) ** 2)
                    f = trod * worn * .34; s = 1 + .2 * fin; r += (62 * s - r) * f; g += (60 * s - g) * f; b += (35 * s - b) * f
                    f = min(1.0, rut * worn * (.95 + .5 * e)); s = 1 + .22 * e + .12 * fin; r += (98 * s - r) * f; g += (86 * s - g) * f; b += (66 * s - b) * f
                    f = min(1.0, rut * worn * 1.2); m -= .10 * f; w = max(w * (1 - .6 * f), f * (.50 + .08 * flat * sst(.2, .5, n2(x / 31, z / 31, 346))))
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
            # No water stands on a slope: what is left there is a film.
            if dp[j, i] > 0 and (d > 24 and rk < .5 or d > 60): w = min(w, .58 + .42 * flat)
            if dp[j, i] < 14:
                e = fbm2(x / 4, z / 4, 351, 3.0 + lo); f = sst(8.3, 7.5, dp[j, i] + .9 * e + .8 * n2(x / 7, z / 7, 352))
                t = sst(15, 7, dp[j, i] + 5 * e) * .5; r += (40 - r) * t; g += (38 - g) * t; b += (32 - b) * t
                s = .92 + .22 * r2(int(np.floor(x / 5.2)), int(np.floor(z / 7.5)), 353) + .14 * e + .10 * fin
                # Old slabs: open joints with moss in them, corners broken away, stains.
                a = min(abs(x / 5.2 - np.round(x / 5.2)) * 5.2, abs(z / 7.5 - np.round(z / 7.5)) * 7.5); c = sst(max(.10, px * .6), 0, a) * (.4 + .5 * sst(-.3, .3, e))
                s *= 1 - .45 * sst(.25, .6, fbm2(x / 13, z / 13, 354, 4.0 + lo)) ; r += ((60 * s) * (1 - c) + 22 * c - r) * f; g += ((60 * s) * (1 - c) + 25 * c - g) * f; b += ((60 * s) * (1 - c) + 14 * c - b) * f; m *= 1 - f; w = max(w, f * (.35 + .4 * sst(0, .4, e)))
            col[j, i, 0] = r; col[j, i, 1] = g; col[j, i, 2] = b; micro[j, i] = m; w2[j, i] = min(1.0, max(0.0, w))

@njit(cache=True)
def rough(xs, zs, out):
    for k in range(xs.size): out.flat[k] = 1.1 * fbm2(xs.flat[k] / 170, zs.flat[k] / 170, 511, 3.0)

def eased(p, most=10.0):
    """A line with its corners rounded off, never far from where it was drawn."""
    p = np.asarray(p, 'f8')
    for _ in range(3):
        if len(p) < 3: break
        out = [p[:1]]
        for a, b, c in zip(p[:-2], p[1:-1], p[2:]):
            u, v = a - b, c - b; l, m = np.hypot(*u), np.hypot(*v)
            if l < .5 or m < .5: out.append(b[None]); continue
            cut = min(most, l * .42, m * .42); out.append(np.array([b + u / l * cut, b + v / m * cut]))
        p = np.vstack(out + [p[-1:]]); most *= .5
    return p

def sst_np(a, b, x): t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)

class World:
    def __init__(s, bake, bays=True):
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
        g = np.load(cache); s.h, s.sd, s.rocky = g['h'], g['sd'], g['rocky']; s.sites = bays
        # The made ground is level fill behind a bank of stone: no rock stands up through it.
        m = np.zeros((N, N), 'u1'); cv2.fillPoly(m, [np.round((np.array(MADE) - [X0, Z0]) / STEP * 16).astype('i4')], 1, shift=4); s.made = np.where(m > 0, sst_np(4, 14, s.sd), 0).astype('f4'); s.rocky = s.rocky * (1 - s.made)
        # The three open bays lose the rock that is only a guess, on the sea's side of the shore.
        s.open, bare, s.swell, s.strand, s.isle = masks(s.h, s.sd, s.rocky, SEA, X0, Z0, STEP)
        if not bays: s.open[:] = 0; bare[:] = 0; s.swell[:] = 1; s.strand[:] = 0; s.isle[:] = 0
        s.rocky = (s.rocky * (1 - bare)).astype('f4')
        if bays:
            s.h, sunk = moat(s.h, s.sd, s.open, SEA, X0, Z0, STEP); s.strand = s.strand * (1 - sunk)
            s.h, k = haven(s.h, s.sd, SEA, X0, Z0, STEP); s.rocky = s.rocky * (1 - k)
            k = skerry(s.sd, X0, Z0, STEP); s.rocky = np.maximum(s.rocky, k); s.h = np.where(s.sd > 0, s.h - 2.6 * k * (1 - sst_np(4, 14, s.sd)), s.h).astype('f4')
        # Where the low rock off the shore comes near the surface.
        reef = bake + '/reef.npy'
        if not os.path.exists(reef):
            f = np.zeros((N, N), bool); c = np.arange(N) * STEP
            for a in range(0, N, 512):
                xs, zs = np.meshgrid(X0 + c, Z0 + c[a:a + 512]); hh, _, _ = s.heights(xs, zs); f[a:a + 512] = (hh > SEA - .6) & (s.sd[a:a + 512] < 0)
            np.save(reef, f)
        s.reef = np.load(reef)
        # How closely built a place is, and how far it lies under or over the land about it.
        bm = np.zeros((N, N), 'u1')
        for p in v['builds']: cv2.fillPoly(bm, [np.round((p - [X0, Z0]) / STEP * 16).astype('i4')], 1, shift=4)
        s.dens = cv2.GaussianBlur(bm.astype('f4'), (0, 0), 48 / STEP); s.urb = sst_np(.085, .20, s.dens).astype('f4')
        s.hol = np.clip(cv2.GaussianBlur(s.h, (0, 0), 130 / STEP) - s.h, -20, 20).astype('f4')
        # Round the airfield the woods give way to heath, and the ploughed ground to grass.
        def field(q, kind, a):
            x, z = q[0][:, 0], q[0][:, 1]; off = np.hypot(max(-60 - x.mean(), 0, x.mean() - 620), max(-2250 - z.mean(), 0, z.mean() + 60))
            if kind in (1, 2) and CORE[0] < x.mean() < CORE[2] and CORE[1] < z.mean() < CORE[3]: return (q, 6, a)
            # The Hermitage's islet is bare rock.
            if kind == 6 and 3740 < x.mean() < 3840 and -5080 < z.mean() < -4980: return (q, 4, a)
            # The level ground behind the bay, where the range lies, is open moor and not farmed.
            if kind in (0, 1, 2) and -2600 < x.mean() < 640 and -430 < z.mean() < 1100: return (q, 4, a)
            return (q, 4 if kind == 3 and off < 620 or kind in (1, 2) and x.mean() < 0 and off < 95 else 1 if kind == 2 and off < 420 else kind, a)
        v['parcels'] = [field(*p) for p in v['parcels']]
        s.tilt = s.drains(bake); s.towns(v)
        def bounds(a): return np.array([[*p.min(0), *p.max(0)] for p in a])
        v['roads'] = [r for r in v['roads'] if not regent_tunnel.painted(r[0])] + [(RANGE_TRACK, 5.5, 1)]
        v['roads'] = [(eased(p), w, k) if k else (p, w, k) for p, w, k in v['roads']]
        s.pb = bounds([p[0][0] for p in v['parcels']]); s.lb = bounds([l[0] for l in v['lines']]); s.rb = bounds([r[0] for r in v['roads']]); s.bb = bounds(v['builds']); s.ub = bounds([u[0] for u in s.uses])
    def drains(s, bake):
        """How far every place lies from the nearest line the land drains by, and how much ground drains along it."""
        import scipy.ndimage as nd
        cache = bake + '/drains.npz'
        if not os.path.exists(cache):
            # The survey's flat facets would drain in straight lines, so they are eased and given a little of the lie of real ground.
            c = np.arange(N) * STEP; xs, zs = np.meshgrid(X0 + c, Z0 + c); lie = np.zeros((N, N), 'f4'); rough(xs, zs, lie)
            q = cv2.GaussianBlur(s.h, (0, 0), 24 / STEP) + lie; g = q[::2, ::2].astype('f8'); out = (s.sd < 1)[::2, ::2]; n = g.size; parent = np.full(n, -1, 'i8'); order = np.zeros(n, 'i8')
            many = drain(g, out, parent, order).reshape(g.shape); bed = (many * (2 * STEP) ** 2 > 45000) & ~out
            away, at = nd.distance_transform_edt(~bed, return_indices=True); flow = np.log10(np.maximum(many, 1) * (2 * STEP) ** 2 / 45000)[at[0], at[1]].astype('f4')
            gy, gx = np.gradient(cv2.GaussianBlur(s.h, (0, 0), 11 / STEP), STEP); size = (N, N); M = np.float32([[2, 0, 0], [0, 2, 0]])
            big = lambda a: cv2.warpAffine(a.astype('f4'), M, size, flags=cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)
            np.savez(cache, line=cv2.GaussianBlur(big(away * 2 * STEP), (0, 0), 1.6), flow=cv2.GaussianBlur(big(flow), (0, 0), 3), tilt=np.hypot(gx, gy).astype('f4'))
        g = np.load(cache); s.line, s.flow = g['line'], g['flow']; return g['tilt']
    def towns(s, v):
        """What the map says each piece of the town's ground is for (0 homes, 1 works, shops and quays, 2 parks, 3 water), which
        way each building faces, and how much of the ground about it is built on."""
        s.uses = []; use = dict(residential=0, industrial=1, commercial=1, retail=1, construction=1); order = {0: [], 1: [], 2: [], 3: []}
        for f in json.load(gzip.open('rebuild/shared/town/extract.json.gz'))['land']:
            t, p = f['t'], f['p']; p = p[0] if isinstance(p[0][0], list) else p
            if not f['closed'] or len(p) < 4: continue
            p = np.array(p, 'f8'); c = (p.min(0) + p.max(0)) / 2; size = abs(cv2.contourArea(p.astype('f4')))
            if t.get('natural') == 'water':
                m = np.zeros((N, N), 'u1'); cv2.fillPoly(m, [np.round((p - [X0, Z0]) / STEP * 16).astype('i4')], 1, shift=4)
                if size > 120 and m.any() and np.mean(s.tilt[m > 0] < .035) > .9: order[3].append((p, 3))
                continue
            if not (TOWN[0] < c[0] < TOWN[2] and TOWN[1] < c[1] < TOWN[3]): continue
            if t.get('leisure') in ('park', 'garden', 'pitch') and size > 300 or t.get('landuse') in ('grass', 'cemetery'): order[2].append((p, 2))
            elif t.get('landuse') in use: order[use[t['landuse']]].append((p, use[t['landuse']]))
        order[1] += [(np.array(MADE, 'f8'), 1), (np.array(CARS, 'f8'), 1)]; a, b, c, d = CORE; order[0].insert(0, (np.array([(a, b), (c, b), (c, d), (a, d)], 'f8'), 0)); s.uses = order[0] + order[1] + order[2] + order[3]
        s.face = np.array([np.radians(cv2.minAreaRect(p.astype('f4'))[2]) for p in v['builds']])
    def near(s, b, x0, z0, x1, z1): return np.nonzero((b[:, 0] < x1) & (b[:, 2] > x0) & (b[:, 1] < z1) & (b[:, 3] > z0))[0]
    def sample(s, a, xs, zs, cubic=False):
        return cv2.remap(a, ((xs - X0) / STEP).astype('f4'), ((zs - Z0) / STEP).astype('f4'), cv2.INTER_CUBIC if cubic else cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)
    def heights(s, xs, zs):
        base = s.sample(s.h, xs, zs).astype('f8'); sd = s.sample(s.sd, xs, zs).astype('f8'); rk = s.sample(s.rocky, xs, zs).astype('f8')
        bay, strand = (s.sample(a, xs, zs).astype('f8') for a in (s.open, s.strand)); out = np.zeros(xs.shape); ground(xs, zs, base, sd, rk, bay, strand, out); return picture_sites.settle(xs, zs, out, sd, rk) if s.sites else (out, sd, rk)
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
        dh = np.minimum(cv2.distanceTransform(hl, cv2.DIST_L2, 5), 1e4) * px
        # How far each point is from the middle of the nearest road, and that road's width.
        S = 2; line = np.full((2, q * S, q * S), 255, 'u1'); wide = np.zeros((2, q, q), 'f4')
        for i in s.near(s.rb, ox - 9, oz - 9, ex + 9, ez + 9):
            p, w, k = s.v['roads'][i]; k = 1 if k else 0
            cv2.polylines(line[k], [np.round((p - [ox, oz]) / px * S * 16 - 8).astype('i4')], False, 0, 1, shift=4)
            cv2.polylines(wide[k], [T(p)], False, float(w), max(2, int(np.ceil((w + 7) / px))), shift=4)
        away = [cv2.resize(np.minimum(cv2.distanceTransform(line[k], cv2.DIST_L2, 5), 1e4), (q, q), interpolation=cv2.INTER_AREA).astype('f8') * px / S for k in (0, 1)]
        # The nearest building to each point: the plot is its own, and the line half way to the next is the wall. It is looked for
        # well outside the picture, so that neighbouring pictures agree on it.
        O = int(np.ceil(62 / px)); Q = q + 2 * O; bm = np.full((Q, Q), 255, 'u1'); who = np.zeros((Q, Q), 'i4'); crop = np.s_[O:O + q, O:O + q]; some = s.near(s.bb, ox - 62, oz - 62, ex + 62, ez + 62)
        for i in some: t = [T(s.v['builds'][i]) + O * 16]; cv2.fillPoly(bm, t, 0, shift=4); cv2.fillPoly(who, t, int(i), shift=4)
        lot = np.zeros((q, q), 'i4'); edge = db = np.full((q, q), 1e3, 'f4')
        if len(some):
            db, mark = cv2.distanceTransformWithLabels(bm, cv2.DIST_L2, 5, labelType=cv2.DIST_LABEL_PIXEL); own = np.zeros(mark.max() + 1, 'i4'); own[mark[bm == 0]] = who[bm == 0]; lot = own[mark]
            line_ = np.full((Q, Q), 255, 'u1'); line_[:, 1:][lot[:, 1:] != lot[:, :-1]] = 0; line_[1:][lot[1:] != lot[:-1]] = 0
            edge = (np.minimum(cv2.distanceTransform(line_, cv2.DIST_L2, 5), 1e4) * px)[crop]; db = (np.minimum(db, 1e4) * px)[crop]; lot = lot[crop].astype('i4')
        turn = s.face[lot] if len(some) else np.full((q, q), .59)
        # Far from any building one picture cannot know which is nearest, so open ground belongs to none.
        far = db > 60; turn = np.where(far, .59, turn); lot = np.where(far, 0, lot).astype('i4'); edge = np.where(far, 1e3, edge).astype('f4')
        used = np.zeros((4, q, q), 'f4')
        for i in s.near(s.ub, ox, oz, ex, ez):
            p, k = s.uses[i]
            if k < 3: used[:3] = [cv2.fillPoly(used[j].copy(), [T(p)], float(j == k), cv2.LINE_AA, 4) for j in range(3)]
            else: cv2.fillPoly(used[3], [T(p)], 1.0, cv2.LINE_AA, 4)
        for j in range(4):
            if used[j].any(): used[j] = cv2.GaussianBlur(used[j], (0, 0), min(M / 2, 7 / px) if j == 3 else .6)
        # Which side of a road lies lower.
        k = s.sample(s.h, xs, zs); k = cv2.GaussianBlur(k, (0, 0), min(9, 6 / px)); hz_, hx_ = np.gradient(k); rz_, rx_ = np.gradient(cv2.GaussianBlur(away[0].astype('f4'), (0, 0), 1)); down = sst_np(-.02, .02, -(hz_ * rz_ + hx_ * rx_) / np.maximum(np.hypot(rx_, rz_), 1e-6) / px)
        pm = np.full((q, q), 255, 'u1')
        for r in s.v['pave']:
            cv2.fillPoly(pm, [T(p) for p in r], 0, shift=4)
        dp = np.minimum(cv2.distanceTransform(pm, cv2.DIST_L2, 5), 1e4) * px
        dq = np.full((q, q), 1e3); qu = np.zeros((q, q)); qv = np.zeros((q, q)); ct, st = np.cos(PAD_TURN), np.sin(PAD_TURN)
        for px_, pz_ in RANGE_PADS:
            U = (xs - px_) * ct + (zs - pz_) * st; V = -(xs - px_) * st + (zs - pz_) * ct; du, dv = np.abs(U) - 26, np.abs(V) - 19; e = np.hypot(np.maximum(du, 0), np.maximum(dv, 0)) + np.minimum(np.maximum(du, dv), 0); k = e < dq; dq[k] = e[k]; qu[k] = U[k]; qv[k] = V[k]
        col = np.zeros((q, q, 3)); micro = np.zeros((q, q)); wet = np.zeros((q, q))
        paint(xs, zs, px, h, kind, pid, ang.astype('f8'), sd, rk, slope, dh.astype('f8'), hdv.astype('f8'), away[0], wide[0].astype('f8'), away[1], wide[1].astype('f8'), db.astype('f8'), dp.astype('f8'), dq, qu, qv, s.sample(s.urb, xs, zs).astype('f8'), s.sample(s.hol, xs, zs).astype('f8'), *(s.sample(a, xs, zs).astype('f8') for a in (s.line, s.flow, s.tilt)), down.astype('f8'), lot, turn.astype('f8'), edge.astype('f8'), *used[:3].astype('f8'), s.sample(s.dens, xs, zs).astype('f8'), used[3].astype('f8'), col, micro, wet)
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
    return 6 if hit(L, i, j, FINE6) or hit(L, i, j, FINE6T) or any(hit(L, i, j, b) for b in picture_sites.FINE) else 5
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

def kept(out, L, i, j):
    f = f'{out}/{L}_{i}_{j}.tile'
    if not os.path.exists(f): return None
    b = open(f, 'rb').read(); a = np.asarray(Image.open(io.BytesIO(b[12 + struct.unpack('<I', b[:4])[0]:])).convert('RGBA')).astype('f4') / 255; return np.dstack([a[..., :3] ** 2.2, a[..., 3:]])

def moved(w, L, i, j):
    """Whether the places in picture_sites change the ground of this tile, or just beside it."""
    x, z, s = rect(L, i, j); x0, z0, x1, z1 = x - 12, z - 12, x + s + 12, z + s + 12
    if not any(a < x1 and c > x0 and b < z1 and d > z0 for a, b, c, d in picture_sites.BOXES.values()): return False
    xs, zs = np.meshgrid(np.linspace(x0, x1, 257), np.linspace(z0, z1, 257)); h, sd, rk = w.heights(xs, zs); w.sites = False; a, b, c = w.heights(xs, zs); w.sites = True
    # Only what can be seen counts: the bed under deep water is dark either way.
    return bool(((np.maximum(h, a) > SEA - 9) & (np.abs(h - a) > .03) | (np.maximum(h, a) > SEA - 5) & ((np.abs(rk - c) > .02) | (np.sign(sd) != np.sign(b)))).any())

def build(w, out, L, i, j, made, touched=None):
    """Returns the tile's own picture, making everything under it first. With `touched`, tiles that are not in it stay as they are."""
    if touched is not None and (L, i, j) not in touched and (os.path.exists(f'{out}/{L}_{i}_{j}.tile') or L <= 5): return kept(out, L, i, j)
    if not dry(w, L, i, j):
        if touched is not None and os.path.exists(f'{out}/{L}_{i}_{j}.tile'): os.remove(f'{out}/{L}_{i}_{j}.tile'); print('gone', L, i, j)
        return None
    if L >= leaf_level(L, i, j):
        x, z, s = rect(L, i, j); im = w.raster(x, z, s / 512, 512)
    else:
        big = np.zeros((1024, 1024, 4), 'f4'); big[..., :3] = SEABED; big[..., 3] = 1
        for a in range(2):
            for b in range(2):
                c = build(w, out, L + 1, i * 2 + a, j * 2 + b, made, touched)
                if c is not None: big[b * 512:b * 512 + 512, a * 512:a * 512 + 512] = c
        im = cv2.resize(big, (512, 512), interpolation=cv2.INTER_AREA)
    save(w, out, L, i, j, im); made.append((L, i, j)); return im
def index(out, w):
    idx = {f[:-5]: 0 for f in sorted(os.listdir(out)) if f.endswith('.tile')}
    for k in idx:
        b = open(f'{out}/{k}.tile', 'rb').read(12); _, lo, hi = struct.unpack('<Iff', b); idx[k] = [round(lo, 1), round(hi, 1)]
        # Where the hill is cut upright the tile's squares give way to pieces that carry their own heights.
        L, i, j = map(int, k.split('_')); x, z, s = rect(L, i, j)
        if L in (5, 6) and any(x < q.bounds[2] and x + s > q.bounds[0] and z < q.bounds[3] and z + s > q.bounds[1] for q in regent_tunnel.slots):
            def drawn(X, Z, within): picture_sites.SLOT = within; h = w.heights(X[None], Z[None])[0][0]; picture_sites.SLOT = None; return h
            p = regent_tunnel.pieces(x, z, s, HN, drawn); idx[k] += [p] if p else []
    json.dump(idx, open(f'{out}/index.json', 'w'), separators=(',', ':'))
    return idx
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
    if '--sites' in sys.argv:
        # Paints only the tiles that picture_sites changes, and the coarser ones over them.
        touched = {(L, i, j) for L in (5, 6, 7) for i in range(1 << L) for j in range(1 << L) if (L == 5 or leaf_level(L - 1, i // 2, j // 2) >= L) and moved(w, L, i, j)}
        touched |= {(L, i >> 5 - L, j >> 5 - L) for q, i, j in touched if q == 5 for L in range(5)}
        made = []; build(w, out, 0, 0, 0, made, touched); index(out, w); print(len(made), 'tiles:', ' '.join('_'.join(map(str, m)) for m in sorted(made))); sys.exit()
    # --tiles 6_32_24 5_16_12: paints only these again, the finest first, and a coarser one from the finer pictures as they are kept.
    if '--tiles' in sys.argv:
        for L, i, j in sorted((tuple(map(int, k.split('_'))) for k in sys.argv[sys.argv.index('--tiles') + 1:]), reverse=True): build(w, out, L, i, j, [], {(L, i, j)})
        index(out, w); sys.exit()
    # --blocks 2,4 3,4: paints only these blocks of 2.5 km again and keeps every other tile.
    only = [tuple(map(int, b.split(','))) for b in sys.argv[sys.argv.index('--blocks') + 1:]] if '--blocks' in sys.argv else None
    if only is None:
      for f in os.listdir(out):
          if f.endswith('.tile'): os.remove(f'{out}/{f}')
    from multiprocessing import Pool
    from picture_land import job  # by its own name, so that what is compiled can be read back by the other scripts
    t = time.time(); made = []; top = {}
    if only: top = {(i, j): kept(out, 3, i, j) for i in range(8) for j in range(8) if (i, j) not in only}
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
    idx = index(out, w)
    size = sum(os.path.getsize(f'{out}/{k}.tile') for k in idx)
    print(len(made), 'tiles', np.bincount([m[0] for m in made]), round(size / 1e6, 1), 'MB', round(time.time() - t), 's')
