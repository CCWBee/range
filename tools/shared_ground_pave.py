"""One unique map of the runway, taxiways and aprons: colour, height, roughness and standing water.

    python tools/shared_ground_pave.py

Everything is worked out at 10 cm, each texel from its own place on the map, so nothing repeats and nothing is
enlarged; the 20 cm and 80 cm sizes are averages of it. Writes rebuild/shared/ground/pave/ and pave.json.
"""
import json, math, os, shutil, time
import numpy as np
from numba import njit, prange
from PIL import Image, ImageDraw
from shapely.geometry import Polygon, box as rect
from shapely.ops import unary_union
from shapely.strtree import STRtree
from shared_ground_noise import n2, fbm2, r2, sst
from shared_ground_marks import marks
from shared_ground_site import *

TEXEL, CELL, GUTTER = .1, 250, 3            # metres, texels in a cell, texels of its neighbours round it
SIDE = CELL + 2 * GUTTER
X0, Z0, COLS, ROWS = -14., -1900., 20, 62    # both edges of the runway fall inside the first two columns
PAGE = (2, 4)                               # cells in one file
LOW, SPAN, POOL = -40., 80., 16.            # millimetres: the lowest height kept, the range, and the deepest water
CONCRETE_08, CONCRETE_26 = 260., LENGTH - 520.   # the runway is concrete outside these and grooved asphalt between

# ------------------------------------------------------------------ what lies where

def segments():
    e = []
    for p in PAVEMENT:
        for r in [p['points'], *p['holes']]:
            r = np.array(r); e.append(np.c_[r, np.roll(r, -1, 0)])
    return np.concatenate(e)

def lanes():
    """Taxiway centrelines as rows of x, z, x, z, length so far, line, asphalt."""
    rows = []
    for k, (name, l) in enumerate(taxiways()):
        d = np.r_[0, np.cumsum(np.hypot(*np.diff(l, axis=0).T))]
        for i in range(len(l) - 1): rows.append([*l[i], *l[i + 1], d[i], k, 1. if l[i][0] < dict(D=100, E=104, F=128).get(name, 0) else 0.])
    return np.array(rows)

def apron_rows():
    """Aprons as a frame each and their edges."""
    frames, edges = [], []
    for k, a in enumerate(aprons()):
        d = np.diff(a, axis=0); i = np.argmax(np.hypot(*d.T)); way = d[i] / np.hypot(*d[i])
        frames.append([*a[i], *way]); edges += [[*a[j], *a[j + 1], k] for j in range(len(a) - 1)]
    return np.array(frames), np.array(edges)

def scatter(rng):
    """Patches, trenches, landings and oil: [x, z, ax, az, half along, half across, sort, tone, seed]."""
    patches, skids, oil = [], [], []
    def patch(p, way, a, b, sort, tone): patches.append([*p, *way, a, b, sort, tone, rng.integers(1 << 20)])
    for _ in range(85):   # asphalt cut out and laid again, on the runway
        s = rng.uniform(CONCRETE_08 + 8, CONCRETE_26 - 8); u = rng.normal(0, 8); u = np.clip(u, -17, 17)
        patch(place(s, u), ALONG, rng.uniform(1.2, 9), rng.uniform(.5, 1.7), 0, rng.uniform(-1, .7))
    for _ in range(9): patch(place(rng.uniform(CONCRETE_08, CONCRETE_26)), ALONG, rng.uniform(.25, .5), 25, 0, rng.uniform(-.8, .3))
    for _ in range(4): patch(place(rng.uniform(CONCRETE_08 + 60, CONCRETE_26 - 90), rng.choice([-1, 1]) * rng.uniform(6, 15)), ALONG, rng.uniform(25, 60), 1.6, 0, rng.uniform(-.7, -.2))
    ways = taxiways(); size = np.array([np.hypot(*np.diff(l, axis=0).T).sum() for _, l in ways])
    for _ in range(230):   # small repairs at the joints of concrete, and patches on the asphalt taxiways
        k = rng.choice(len(ways), p=size / size.sum()); name, l = ways[k]; i = rng.integers(len(l) - 1); d = l[i + 1] - l[i]; way = d / max(np.hypot(*d), 1e-6)
        p = l[i] + d * rng.random() + np.array([-way[1], way[0]]) * rng.uniform(-9, 9)
        if name in 'EFD': patch(p, way, rng.uniform(.8, 5), rng.uniform(.5, 1.6), 0, rng.uniform(-1, .5))
        else: patch(p, way, rng.uniform(.25, .9), rng.uniform(.2, .6), 1, rng.uniform(-.9, 1))
    for _ in range(120):
        s = rng.uniform(0, CONCRETE_08) if rng.random() < .33 else rng.uniform(CONCRETE_26, LENGTH)
        patch(place(s, rng.uniform(-18, 18)), ALONG, rng.uniform(.25, 1.1), rng.uniform(.2, .8), 1, rng.uniform(-.9, 1))
    for a in aprons():
        g = Polygon(a).buffer(0); x0, z0, x1, z1 = g.bounds; d = np.diff(a, axis=0); i = np.argmax(np.hypot(*d.T)); way = d[i] / np.hypot(*d[i])
        for _ in range(int(g.area / 150)): patch([rng.uniform(x0, x1), rng.uniform(z0, z1)], way, rng.uniform(.25, 1.2), rng.uniform(.2, .8), 1, rng.uniform(-.9, 1))
        for _ in range(int(g.area / 40)): oil.append([rng.uniform(x0, x1), rng.uniform(z0, z1), rng.lognormal(-1.4, .6), rng.uniform(.15, .6), rng.integers(1 << 20)])
    # Each landing leaves rubber from both main legs, two tyres to a leg.
    for thr, way, n in ((THR26, -1, 560), (THR08, 1, 300)):
        for _ in range(n):
            s = thr + way * SCALE * (rng.gamma(7, 52) + 60); u = rng.normal(0, 1.5) * SCALE; t = rng.choice([2.2, 2.5, 3.8, 3.8, 2.9]) * SCALE; long = rng.uniform(9, 34); lean = rng.normal(0, .004); dark = rng.uniform(.10, .5)
            for leg in (-1, 1):
                for tyre in (-.4, .4): skids.append([s, u + leg * t + tyre, way * long * rng.uniform(.8, 1.2), lean, rng.uniform(.13, .21), dark, rng.integers(1 << 20)])
    # Parked aircraft drip under their engines, legs and tail.
    for p, ahead in stands().values():
        side = np.array([-ahead[1], ahead[0]])
        for back, out, r, n in ((15, 5.2, 1.0, 16), (15, -5.2, 1.0, 16), (18, 3.6, .7, 9), (18, -3.6, .7, 9), (5, 0, .5, 6), (31, 0, .8, 4)):
            for _ in range(n): oil.append([*(p - ahead * (back + rng.normal(0, 1.6)) + side * (out + rng.normal(0, .8))), r * rng.lognormal(-1.0, .6), rng.uniform(.25, .95), rng.integers(1 << 20)])
    for _ in range(500):
        k = rng.choice(len(ways), p=size / size.sum()); l = ways[k][1]; i = rng.integers(len(l) - 1); oil.append([*(l[i] + (l[i + 1] - l[i]) * rng.random() + rng.normal(0, 1.2, 2)), rng.lognormal(-1.9, .5), rng.uniform(.1, .5), rng.integers(1 << 20)])
    return np.array(patches, 'f8'), np.array(skids, 'f8'), np.array(oil, 'f8')

# ------------------------------------------------------------------ one texel

@njit(cache=True)
def border(x, z, E):
    """Metres to the pavement's edge, positive inside."""
    best = 1e18; inside = False
    for k in range(E.shape[0]):
        ax, az, bx, bz = E[k, 0], E[k, 1], E[k, 2], E[k, 3]
        dx, dz = bx - ax, bz - az; q = dx * dx + dz * dz
        t = 0. if q < 1e-12 else min(1., max(0., ((x - ax) * dx + (z - az) * dz) / q)); ex, ez = x - ax - t * dx, z - az - t * dz
        best = min(best, ex * ex + ez * ez)
        if (az > z) != (bz > z) and x < dx * (z - az) / (bz - az) + ax: inside = not inside
    return math.sqrt(best) * (1 if inside else -1)

@njit(cache=True)
def ground(x, z, R, S, A, AE):
    """Which pavement this is: s along it, u across, half width, slab length, slab width, asphalt, number."""
    dx, dz = x - R[0], z - R[1]; s = dx * R[2] + dz * R[3]; u = -dx * R[3] + dz * R[2]
    if abs(u) <= R[5] and -.01 <= s <= R[4] + .01: return s, u, R[5], 5.1, 6.375, (1. if R[6] < s < R[7] else 0.), 1.
    n = A.shape[0]; hit = -1
    for k in range(n):
        inside = False
        for e in range(AE.shape[0]):
            if AE[e, 4] == k and (AE[e, 1] > z) != (AE[e, 3] > z) and x < (AE[e, 2] - AE[e, 0]) * (z - AE[e, 1]) / (AE[e, 3] - AE[e, 1]) + AE[e, 0]: inside = not inside
        if inside: hit = k; break
    best = 1e18; bs = 0.; bu = 0.; bl = 0.; ba = 0.
    if hit < 0:
        for k in range(S.shape[0]):
            ax, az = S[k, 0], S[k, 1]; ex, ez = S[k, 2] - ax, S[k, 3] - az; q = math.sqrt(ex * ex + ez * ez) + 1e-9; ex /= q; ez /= q
            t = min(q, max(0., (x - ax) * ex + (z - az) * ez)); px, pz = x - ax - t * ex, z - az - t * ez; d = px * px + pz * pz
            if d < best - 1e-6: best = d; bs = S[k, 4] + t; bu = math.copysign(math.sqrt(d), ex * (z - az) - ez * (x - ax)); bl = S[k, 5]; ba = S[k, 6]
        if best < 196: return bs, bu, 9.775, 5.1, 4.8875, ba, 100. + bl
        hit = 0; low = 1e18
        for k in range(n):
            d = (x - A[k, 0]) ** 2 + (z - A[k, 1]) ** 2
            if d < low: low = d; hit = k
    dx, dz = x - A[hit, 0], z - A[hit, 1]
    return dx * A[hit, 2] + dz * A[hit, 3], -dx * A[hit, 3] + dz * A[hit, 2], 1e3, 6.1, 6.1, 0., 10. + hit

@njit(cache=True)
def tread(p, w):
    """How much of a line of half width w a texel centred p metres away holds."""
    return min(1., max(0., (w + .05 - abs(p)) / .1)) if w >= .05 else max(0., 1 - abs(p) / .1) * w / .05

@njit(cache=True)
def slab(s, u, long, wide, zone):
    """Which slab, how far to its nearest joint, and where in it."""
    i = math.floor(s / long); j = math.floor(u / wide); a = s - i * long; b = u - j * wide
    return i, j, a, b, min(a, long - a), min(b, wide - b), int(zone) * 977

@njit(cache=True)
def crack(s, u, asphalt, i, j, a, b, long, wide, k, zone):
    """Distance to the nearest crack and how freshly it is sealed; far away where there is none."""
    wob = .16 * n2(s * .9, u * .9, 61) + .05 * n2(s * 4.1, u * 4.1, 62)
    if asphalt < .5:
        if r2(i, j, k + 11) > .15: return 9., 0.
        turn = (r2(i, j, k + 12) - .5) * 1.5; mid = (r2(i, j, k + 13) - .5) * .5
        if r2(i, j, k + 15) < .6: d = (a - long * (.5 + mid)) - turn * (b - wide / 2) + wob * 2
        else: d = (b - wide * (.5 + mid)) - turn * .6 * (a - long / 2) + wob * 2
        return abs(d) / math.sqrt(1 + turn * turn), r2(i, j, k + 14)
    best = 9.; seal = 0.; c = 27.
    for q in (-1, 0, 1):
        t = math.floor(s / c) + q
        if r2(t, 3, k + 21) > .72: continue
        at = (t + .15 + .7 * r2(t, 4, k + 21)) * c; mid = (r2(t, 5, k + 21) - .5) * 26; half = 2 + r2(t, 6, k + 21) * 14
        d = abs(s - at + (u - mid) * (r2(t, 7, k + 21) - .5) * .35 + .55 * n2(u * .35, t * 7.3, 63) + wob * 2)
        d = max(d, abs(u - mid) - half)
        if d < best: best = d; seal = r2(t, 8, k + 21)
    return best, seal

@njit(cache=True)
def height(x, z, R, S, A, AE, P):
    """Millimetres above the flat surface the page draws."""
    s, u, half, long, wide, asphalt, zone = ground(x, z, R, S, A, AE)
    h = 8.5 * fbm2(x / 31, z / 31, 5, 3.) + 3.6 * fbm2(x / 5.5, z / 5.5, 9, 3.)
    fine = .55 * fbm2(x * 1.3, z * 1.3, 15, 3.6, .55)
    i, j, a, b, ja, jb, k = slab(s, u, long, wide, zone)
    if asphalt < .5:
        h += (r2(i, j, k) - .5) * 3.4 + (r2(i, j, k + 1) - .5) * 4 * (a / long - .5) + (r2(i, j, k + 2) - .5) * 4 * (b / wide - .5)
        h += 1.6 * (abs(a / long - .5) ** 2 + abs(b / wide - .5) ** 2) - 2.2 * max(tread(ja, .010), tread(jb, .010))
    else:
        t = u / 3.1875; l = math.floor(t); h += (r2(l, math.floor(s / 90 + r2(l, 0, 31)), k + 3) - .5) * 1.6 + fine * .6
        h -= .8 * tread(min(t - l, 1 - t + l) * 3.1875, .012)
    if half < 100:
        h -= (3.0 + 2.2 * n2(s / 40, .5, 71)) * (math.exp(-((abs(u) - 2.9) / .75) ** 2)) * (1.2 if asphalt > .5 else .55)
        h -= 3.5 * (u / half) ** 2
    d, seal = crack(s, u, asphalt, i, j, a, b, long, wide, k, zone); h -= 1.2 * tread(d, .012)
    for q in range(P.shape[0]):
        dx, dz = x - P[q, 0], z - P[q, 1]; m = abs(dx * P[q, 2] + dz * P[q, 3]) - P[q, 4]; n = abs(-dx * P[q, 3] + dz * P[q, 2]) - P[q, 5]; e = max(m, n)
        if e < .1 and P[q, 6] == (0 if asphalt > .5 else 1): h += min(1., max(0., (.05 - e) / .1)) * (P[q, 7] * 2.6 + 1.0 * n2(dx * .8, dz * .8, int(P[q, 8]) % 9973))
    return h + fine

@njit(cache=True, parallel=True)
def heights(gx, gz, n, E, R, S, A, AE, P, out, pad):
    for j in prange(n):
        for i in range(n):
            x, z = X0 + (gx + i - pad + .5) * TEXEL, Z0 + (gz + j - pad + .5) * TEXEL
            if border(x, z, E) > 0: out[j, i] = height(x, z, R, S, A, AE, P)
            else: out[j, i] = np.nan

@njit(cache=True)
def flood(h, step):
    """The level water would stand at if every hollow were full: the lowest rim on any way out to the edge."""
    H, W = h.shape; lo = 1e9; hi = -1e9
    for j in range(H):
        for i in range(W):
            v = h[j, i]
            if v == v: lo = min(lo, v); hi = max(hi, v)
    B = int((hi - lo) / step) + 3; head = np.full(B, -1, np.int32); follow = np.full(H * W, -1, np.int32); level = np.full((H, W), np.nan, np.float32); seen = np.zeros((H, W), np.uint8)
    for j in range(H):
        for i in range(W):
            if h[j, i] != h[j, i]: seen[j, i] = 1; continue
            edge = i == 0 or j == 0 or i == W - 1 or j == H - 1
            if not edge: edge = h[j - 1, i] != h[j - 1, i] or h[j + 1, i] != h[j + 1, i] or h[j, i - 1] != h[j, i - 1] or h[j, i + 1] != h[j, i + 1]
            if edge:
                b = int((h[j, i] - lo) / step); k = j * W + i; follow[k] = head[b]; head[b] = k; level[j, i] = h[j, i]; seen[j, i] = 1
    for b in range(B):
        while head[b] >= 0:
            k = head[b]; head[b] = follow[k]; j = k // W; i = k % W; l = level[j, i]
            for dj, di in ((-1, 0), (1, 0), (0, -1), (0, 1), (-1, -1), (-1, 1), (1, -1), (1, 1)):
                y, x = j + dj, i + di
                if y < 0 or x < 0 or y >= H or x >= W or seen[y, x]: continue
                seen[y, x] = 1; v = max(l, h[y, x]); level[y, x] = v; c = max(b, int((v - lo) / step)); q = y * W + x; follow[q] = head[c]; head[c] = q
    return level

@njit(cache=True, parallel=True)
def paint(gx, gz, E, R, S, A, AE, P, K, O, F, white, yellow, tall, level, col, dat):
    """One cell and its gutter: linear colour in `col`; height, roughness and wet in `dat`."""
    n = col.shape[0]
    for y in prange(n):
        for i in range(n):
            x, z = X0 + (gx + i - GUTTER + .5) * TEXEL, Z0 + (gz + y - GUTTER + .5) * TEXEL
            s, u, half, long, wide, asphalt, zone = ground(x, z, R, S, A, AE); rim = border(x, z, E)
            a0, b0 = min(max(gz + y, 0), tall.shape[0] - 1), min(max(gx + i, 0), tall.shape[1] - 1)
            if rim < -1.2:
                col[y, i, 0] = .085; col[y, i, 1] = .083; col[y, i, 2] = .062; dat[y, i, 0] = 0.; dat[y, i, 1] = .92; dat[y, i, 2] = .2; continue
            h = tall[a0, b0]; dry = h != h
            if dry: h = height(x, z, R, S, A, AE, P)
            si, sj, a, b, ja, jb, k = slab(s, u, long, wide, zone)
            broad = fbm2(x / 47, z / 47, 101, 3.); mid = fbm2(x / 5.3, z / 5.3, 103, 4.); fine = fbm2(x * 1.9, z * 1.9, 107, 2.8, .62)
            if asphalt < .5:
                q = r2(si, sj, k + 41); new = 1. if q < .03 else 0.
                v = .178 + .040 * broad + .024 * (r2(si, sj, k + 42) - .5) + .022 * (r2(1, sj, k + 43) - .5) + .030 * mid + .016 * fine
                if new > 0: v = .222 + .02 * mid + .015 * fine
                if q > .95: v *= .86
                warm = .5 + .5 * r2(si, sj, k + 44); r, g, c = v * (1 + .05 * warm), v, v * (.955 - .035 * warm); rough = .78 + .06 * mid
                stain = math.exp(-min(ja, jb) / .16) * (.5 + .5 * mid); r *= 1 - .22 * stain; g *= 1 - .22 * stain; c *= 1 - .20 * stain
                j_ = max(tread(ja, .011), tread(jb, .011)); lost = r2(si * 3 + (1 if ja < jb else 0), sj, k + 45)
                r += (.030 - r) * j_ * (.95 if lost > .2 else .55); g += (.030 - g) * j_ * (.95 if lost > .2 else .55); c += (.032 - c) * j_ * (.95 if lost > .2 else .55); rough -= .25 * j_
            else:
                t = u / 3.1875; l = math.floor(t); run = math.floor(s / 90 + r2(l, 0, 31) + .04 * n2(u, 1., 33))
                v = .098 + .020 * broad + .026 * (r2(l, run, k + 51) - .5) + .014 * mid + .010 * fine; speck = r2(gx + i, gz + y, 52)
                v += .035 * max(0., speck - .8) - .012 * max(0., .2 - speck)
                r, g, c = v * 1.02, v, v * .99; rough = .84 + .05 * mid
                j_ = tread(min(t - l, 1 - t + l) * 3.1875 + .02 * n2(s * 2, l * 3.7, 53), .028) * (.35 + .5 * r2(l, math.floor(s / 14), k + 54)); r *= 1 - .5 * j_; g *= 1 - .5 * j_; c *= 1 - .5 * j_
            for q in range(P.shape[0]):
                if P[q, 6] != (0 if asphalt > .5 else 1): continue
                dx, dz = x - P[q, 0], z - P[q, 1]; m = max(abs(dx * P[q, 2] + dz * P[q, 3]) - P[q, 4], abs(-dx * P[q, 3] + dz * P[q, 2]) - P[q, 5])
                if m > .2: continue
                w = min(1., max(0., (.05 - m) / .1)); f = P[q, 7]
                if asphalt > .5: v = .090 + .022 * f + .016 * fine
                else: v = .185 + .040 * f + .02 * fine if f > -.55 else .10 + .015 * fine
                r += (v * 1.01 - r) * w; g += (v - g) * w; c += (v * .985 - c) * w; rough += ((.80 if f > 0 else .72) - rough) * w * .7
                e = tread(m, .035) * .8; r *= 1 - .62 * e; g *= 1 - .62 * e; c *= 1 - .6 * e; rough -= .22 * e
            d, seal = crack(s, u, asphalt, si, sj, a, b, long, wide, k, zone)
            if d < .2:
                w = tread(d + .02 * n2(s * 6, u * 6, 81), .055 if seal > .35 else .012) * .92; r += (.028 - r) * w; g += (.028 - g) * w; c += (.030 - c) * w; rough += ((.42 if seal > .35 else .9) - rough) * w
            # Wheels polish and darken their tracks.
            lay = 0.
            if half < 100:
                tr = math.exp(-((abs(u) - 2.9) / 1.0) ** 2) + .55 * math.exp(-(u / .55) ** 2); tr *= .75 + .4 * n2(s / 23, u / 1.7, 83)
                r *= 1 - .13 * tr; g *= 1 - .13 * tr; c *= 1 - .12 * tr; rough -= .06 * tr
            for q in range(K.shape[0]):
                f = (s - K[q, 0]) / K[q, 2]
                if f < 0 or f > 1: continue
                m = tread(u - K[q, 1] - K[q, 3] * (s - K[q, 0]), K[q, 4])
                if m > 0: lay += m * K[q, 5] * sst(0., .06, f) * (1 - f) ** .8 * (.8 + .5 * n2(s * .7, u * 9, int(K[q, 6]) % 9973))
            if zone == 1.: lay *= .72 + .5 * n2(u * 3.1, s * .05, 85)
            lay = 1 - math.exp(-max(0., lay) * 1.7); r += (.024 - r) * lay * .9; g += (.024 - g) * lay * .9; c += (.026 - c) * lay * .9; rough += (.55 - rough) * lay
            w = 0.
            for q in range(O.shape[0]):
                e = math.hypot(x - O[q, 0], z - O[q, 1]); rad = O[q, 2]
                if e > rad * 1.7 + .1: continue
                e = e / rad + .55 * n2((x - O[q, 0]) * 1.7 / rad + O[q, 4] % 91, (z - O[q, 1]) * 1.7 / rad, 87); w = 1 - (1 - w) * (1 - O[q, 3] * (1 - sst(.55, 1.05, e)))
            r *= 1 - .72 * w; g *= 1 - .74 * w; c *= 1 - .76 * w; rough -= .28 * w
            for p in range(2):
                m = (white if p == 0 else yellow)[y, i]
                if m <= 0: continue
                worn = sst(-.62, .10, fine * .75 + .45 * mid + .22 * broad + .10) * (1 - .62 * lay) * (1 - .35 * w); crackle = 1 - .35 * tread(min(ja, jb), .012) * (1 - asphalt)
                m *= (.30 + .66 * worn) * crackle; v = 1 + .10 * mid
                if p == 0: r += (.56 * v - r) * m; g += (.56 * v - g) * m; c += (.53 * v - c) * m
                else: r += (.50 * v - r) * m; g += (.335 * v - g) * m; c += (.030 - c) * m
                rough += (.62 - rough) * m
            for q in range(F.shape[0]):
                e = math.hypot(x - F[q, 0], z - F[q, 1])
                if e < .26: m = min(1., max(0., (.19 - e) / .1)); r += (.10 - r) * m; g += (.10 - g) * m; c += (.105 - c) * m; rough += (.38 - rough) * m
            # Soil and moss creep in from the grass.
            e = 1 - sst(.05, .95 + .8 * mid, rim + .35 * fine); r += (.070 - r) * e * .72; g += (.068 - g) * e * .72; c += (.040 - c) * e * .72; rough += (.93 - rough) * e * .7
            damp = .27 + .17 * mid + .10 * broad - .022 * h - (.05 if asphalt > .5 else 0.) + .05 * fine; damp = min(.49, max(.04, damp)); pool = -9.
            if not dry:
                pool = float(level[a0, b0]) - h
                if pool > 0: r *= .96; g *= .955; c *= .94
            col[y, i, 0] = r; col[y, i, 1] = g; col[y, i, 2] = c; dat[y, i, 0] = h; dat[y, i, 1] = rough
            dat[y, i, 2] = damp + (.5 - damp) * sst(-1.6, 0., pool) if pool <= 0 else .5 + min(.5, .008 + pool / (2 * POOL))

# ------------------------------------------------------------------ putting it together

def srgb(v): v = np.clip(v, 0, 1); return np.where(v <= .0031308, v * 12.92, 1.055 * v ** (1 / 2.4) - .055)
def store_colour(a): return np.floor(srgb(a) * 255 + .5).astype('u1')
def store_data(a):
    """Height in even steps, roughness and wet in coarser ones that fall on whole codes."""
    h = np.floor(np.clip((a[..., 0] - LOW) / SPAN, 0, 1) * 255 + .5); r = np.floor(np.clip(a[..., 1], 0, 1) * 255 / 5 + .5) * 5
    w = np.clip(a[..., 2], 0, 1) * 255; wet = np.floor(w / 3 + .5) * 3; wet = np.where(w >= 127.5, np.maximum(wet, 129), np.minimum(wet, 126)); return np.stack([h, r, wet], -1).astype('u1')
def half_size(a): return (a[0::2, 0::2] + a[1::2, 0::2] + a[0::2, 1::2] + a[1::2, 1::2]) / 4

def drawn(shapes, tree, gx, gz):
    """Coverage of white and yellow paint over a cell, from four by four samples a texel."""
    x0, z0 = X0 + (gx - GUTTER) * TEXEL, Z0 + (gz - GUTTER) * TEXEL; out = []
    here = sorted(tree.query(rect(x0, z0, x0 + SIDE * TEXEL, z0 + SIDE * TEXEL)))
    for colour in ('white', 'yellow'):
        im = Image.new('L', (SIDE * 4, SIDE * 4)); d = ImageDraw.Draw(im)
        for k in here:
            if shapes[k][1] != colour: continue
            g = shapes[k][2]
            for ring, v in [(g.exterior, 255), *((i, 0) for i in g.interiors)]: d.polygon([((x - x0) / TEXEL * 4 - .5, (z - z0) / TEXEL * 4 - .5) for x, z in ring.coords], fill=v)
        out.append(np.asarray(im, 'f4').reshape(SIDE, 4, SIDE, 4).mean((1, 3)).astype('f8') / 255)
    return out

def build():
    t0 = time.time(); out = f'{HOME}/pave'
    if os.path.isdir(out): shutil.rmtree(out)
    for d in ('10', '20'): os.makedirs(f'{out}/{d}')
    E, S = segments(), lanes(); A, AE = apron_rows(); R = np.array([*END08, *ALONG, LENGTH, WIDTH / 2, CONCRETE_08, CONCRETE_26])
    P, K, O = scatter(np.random.default_rng(8260)); shapes = marks(); tree = STRtree([m[2] for m in shapes])
    lamps = json.load(open(f'{HOME}/lights.json')); F = np.array([[r[1], r[3]] for r in lamps['rows'] if r[2] <= .02])
    whole = unary_union([Polygon(p['points'], p['holes']).buffer(0) for p in PAVEMENT]).buffer(.3)
    cells = [(c, r) for r in range(ROWS) for c in range(COLS) if whole.intersects(rect(X0 + c * 25, Z0 + r * 25, X0 + c * 25 + 25, Z0 + r * 25 + 25))]
    def local(c, r):
        """Only what reaches this cell."""
        x, z = X0 + c * 25 + 12.5, Z0 + r * 25 + 12.5; far = 19.
        def seg(T, m): d = T[:, 2:4] - T[:, :2]; t = np.clip(((np.array([x, z]) - T[:, :2]) * d).sum(1) / np.maximum((d * d).sum(1), 1e-9), 0, 1); return np.hypot(*(T[:, :2] + t[:, None] * d - [x, z]).T) < m
        s, u = runway_of([x, z]); k = K[(np.minimum(K[:, 0], K[:, 0] + K[:, 2]) < s + far) & (np.maximum(K[:, 0], K[:, 0] + K[:, 2]) > s - far)] if abs(u) < 40 else K[:0]
        near = lambda T, more: T[np.hypot(T[:, 0] - x, T[:, 1] - z) < far + more]
        p = P[np.hypot(P[:, 0] - x, P[:, 1] - z) < far + np.maximum(P[:, 4], P[:, 5]) * 1.42]
        return S[seg(S, far + 15)], p, k, O[np.hypot(O[:, 0] - x, O[:, 1] - z) < far + 1.8 * O[:, 2]], near(F, 1)
    tall = np.full((ROWS * CELL, COLS * CELL), np.nan, 'f4'); reach = {}
    for c, r in cells:
        reach[c, r] = local(c, r); piece = np.empty((CELL, CELL)); heights(c * CELL, r * CELL, CELL, E, R, reach[c, r][0], A, AE, reach[c, r][1], piece, 0)
        tall[r * CELL:(r + 1) * CELL, c * CELL:(c + 1) * CELL] = piece
    print(f'heights {time.time() - t0:.0f} s, {len(cells)} cells, {np.isfinite(tall).sum() / 100:.0f} m2, {np.nanmin(tall):.1f} to {np.nanmax(tall):.1f} mm', flush=True)
    level = flood(tall, .02); full = float(np.mean((level > tall)[np.isfinite(tall)]))
    dries(level, tall)
    print(f'water {time.time() - t0:.0f} s: hollows {full:.2f} of the pavement, pools {float(np.mean((level > tall)[np.isfinite(tall)])):.2f}', flush=True)
    pages = sorted({(c // PAGE[0], r // PAGE[1]) for c, r in cells}); far = np.zeros((ROWS * CELL // 8 + 1, COLS * CELL // 8 + 1, 6)); weigh = np.zeros(far.shape[:2])
    listed = []; tint = np.zeros((SIDE, SIDE, 3)); data = np.zeros((SIDE, SIDE, 3))
    for q in pages:
        sheet = [np.zeros((PAGE[1] * SIDE, PAGE[0] * SIDE, 3), 'u1') for _ in range(2)]; small = [np.zeros((PAGE[1] * SIDE // 2, PAGE[0] * SIDE // 2, 3), 'u1') for _ in range(2)]
        for c, r in [(c, r) for c, r in cells if (c // PAGE[0], r // PAGE[1]) == q]:
            s_, p_, k_, o_, f_ = reach[c, r]; white, yellow = drawn(shapes, tree, c * CELL, r * CELL)
            paint(c * CELL, r * CELL, E, R, s_, A, AE, p_, k_, o_, f_, white, yellow, tall, level, tint, data)
            i, j = c % PAGE[0], r % PAGE[1]; at = (slice(j * SIDE, (j + 1) * SIDE), slice(i * SIDE, (i + 1) * SIDE)); at2 = (slice(j * SIDE // 2, (j + 1) * SIDE // 2), slice(i * SIDE // 2, (i + 1) * SIDE // 2))
            sheet[0][at] = store_colour(tint); sheet[1][at] = store_data(data); small[0][at2] = store_colour(half_size(tint)); small[1][at2] = store_data(half_size(data)); listed.append([c, r])
            inner = np.concatenate([tint, data], -1)[GUTTER:-GUTTER, GUTTER:-GUTTER]; y, x = np.mgrid[r * CELL:(r + 1) * CELL, c * CELL:(c + 1) * CELL] // 8
            for ch in range(6): np.add.at(far[..., ch], (y, x), inner[..., ch])
            np.add.at(weigh, (y, x), 1)
        for size, pair in (('10', sheet), ('20', small)):
            Image.fromarray(pair[0]).save(f'{out}/{size}/{q[0]}_{q[1]}.colour.webp', quality=86, method=4)
            Image.fromarray(pair[1]).save(f'{out}/{size}/{q[0]}_{q[1]}.data.webp', lossless=True, quality=60, method=4)
    has = weigh > 0; mean = far[has].sum(0) / weigh[has].sum(); far = np.where(has[..., None], far / np.maximum(weigh, 1)[..., None], mean)
    Image.fromarray(store_colour(far[..., :3])).save(f'{out}/far.colour.webp', quality=86, method=6); Image.fromarray(store_data(far[..., 3:])).save(f'{out}/far.data.webp', lossless=True, quality=60, method=6)
    size = lambda d: sum(os.path.getsize(os.path.join(out, d, f)) for f in os.listdir(os.path.join(out, d)) if f.endswith('.webp'))
    info = dict(about='Pavement map. A cell is 25 m; layers follow the order of `cells` ([column, row]).', origin=[X0, Z0], cell=25, columns=COLS, rows=ROWS, cells=listed,
                page=dict(cells=PAGE, name='pave/<size>/<column of pages>_<row of pages>.<colour|data>.webp'), pages=[list(q) for q in pages],
                sizes={'10': dict(texel=.1, side=SIDE, gutter=GUTTER, bytes=size('10')), '20': dict(texel=.2, side=SIDE // 2, gutter=GUTTER / 2, bytes=size('20'))},
                far=dict(texel=.8, width=far.shape[1], height=far.shape[0], bytes=size('.')), height=dict(low=LOW, span=SPAN, unit='mm'), wet=dict(film='0 to 0.5', pool='0.5 upwards', deepest=POOL, unit='mm'),
                surface=dict(concrete='runway 08 end to %d m, and from %d m; taxiways A, B, G, H, J, M and the aprons' % (CONCRETE_08, CONCRETE_26), asphalt='the rest of the runway, grooved; taxiways E, F and the runway end of D', note='where the runway changes is a choice, not a survey'))
    with open(f'{HOME}/pave.json', 'w', encoding='utf8', newline='\n') as f: f.write(json.dumps(info, separators=(',', ':')) + '\n')
    print(f'pavement {time.time() - t0:.0f} s', {k: v['bytes'] for k, v in info['sizes'].items()}, 'far', info['far']['bytes'], len(pages), 'pages')
    return ['pave.json'] + [f'pave/{d}/{f}' for d in ('10', '20') for f in sorted(os.listdir(f'{out}/{d}'))] + ['pave/far.colour.webp', 'pave/far.data.webp']

@njit(cache=True, parallel=True)
def dries(level, h):
    """Some water has gone since the rain, more in some places than others; a pool keeps one level."""
    for j in prange(level.shape[0]):
        for i in range(level.shape[1]): level[j, i] -= max(.15, .45 + 1.1 * fbm2((X0 + i * TEXEL) / 85, (Z0 + j * TEXEL) / 85, 91, 2.))

if __name__ == '__main__': build()
