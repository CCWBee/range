"""The sky panorama: a deck of cloud marched as a volume from one viewpoint, over a clear slot at the
horizon. Columns run clockwise from heading 000 (-Z), rows from the horizon up with
elevation = 90 * v ** 1.4. Colours are display values, so the page shows them as they are.
Above about 45 degrees the deck is left plain: the page lays the forms there itself (buildSky in sea.js).
Run: python tools/picture_sky.py OUT.webp [width]"""
import sys, time
import numpy as np
from numba import njit, prange, set_num_threads
from PIL import Image
sys.path.insert(0, __file__.rsplit('picture_sky', 1)[0])
from picture_noise import h2, n2, n3, fbm2, fbm3, sst

BASE, TOP = 1250.0, 2150.0
STEPS = 130
SEED = 31262
SHIFT = (82500.0, 37900.0)

@njit(cache=True)
def bump(a, c, w):
    d = (a - c + 540) % 360 - 180
    return np.exp(-(d / w) ** 2)

@njit(cache=True)
def shelf(a, c, w):
    """Like bump, but flat across its middle."""
    d = ((a - c + 540) % 360 - 180) / w
    return np.exp(-d ** 4)

@njit(cache=True)
def slot(az):
    """How open the horizon is on a heading, 0 to 1, and how bright the light in it."""
    o = max(shelf(az, 28, 37), 0.70 * shelf(az, -14, 15), shelf(az, -112, 40))
    g = 0.74 * bump(az, 24, 27) + 0.30 * bump(az, -9, 14) + 0.74 * bump(az, -110, 28) + 0.08 * bump(az, -50, 60)
    return min(1.0, o), min(1.0, g)

# Where the deck's lower edge stands on each heading, in degrees above the horizon: low over the end of the runway, a
# little higher to its right and again out to the west, and down in the murk everywhere else.
BROW = np.array([[-180, .5], [-160, .5], [-144, 1.6], [-131, 2.9], [-119, 3.4], [-106, 3.1], [-93, 2.3], [-79, 1.4], [-62, .5], [-32, .5], [-22, 1.6],
                 [-12, 1.8], [-3, 1.9], [7, 3.2], [16, 3.7], [29, 3.5], [45, 2.6], [58, 1.8], [78, .5], [180, .5]], np.float64)

@njit(cache=True)
def brow(az):
    a = (az + 180) % 360 - 180; k = 0
    while k < len(BROW) - 2 and a > BROW[k + 1, 0]: k += 1
    return BROW[k, 1] + (BROW[k + 1, 1] - BROW[k, 1]) * sst(BROW[k, 0], BROW[k + 1, 0], a)

@njit(cache=True)
def field(x, y, z, octaves, far):
    """Cloud density at a point in the deck. far is the deck's edge distance on this heading."""
    t = (y - BASE) / (TOP - BASE)
    if t <= 0 or t >= 1: return 0.0
    a = x + 900 * n2(x / 5200, z / 5200, 71); b = (z + 900 * n2(x / 5200, z / 5200, 72)) * 1.35
    # Whole all the way to its edge, which it reaches at once: a bay here, a tongue there, and a torn lip.
    rim = np.sqrt(x * x + z * z) / far + 0.13 * n2(x / 7000, z / 7000, 13) + 0.05 * n2(x / 2300, z / 2300, 14)
    past = (1 - sst(0.97, 1.07, rim)) * np.exp(-7.5 * sst(0.76, 1.03, rim))
    if past <= 0: return 0.0
    cover = 1.0 - 1.30 * sst(0.84, 1.05, rim)
    n = fbm3(a / 2100, y / 620, b / 2100, 21, octaves, 0.56)
    base = 0.17 + 0.09 * n2(a / 4200, b / 4200, 15) + 0.05 * n2(a / 1100, b / 1100, 16) + 0.03 * n2(a / 420, b / 420, 18)
    shape = sst(base - 0.10, base + 0.06, t) * (1 - sst(0.45, 1.0, t))
    return past * max(0.0, (cover * 0.60 + n * 0.85) * shape - 0.10 * (1 - shape))

@njit(cache=True)
def ring(az, wide, seed):
    """Noise along the horizon that meets itself after a full turn; wide is its size in degrees."""
    r = 57.3 / wide; a = np.radians(az)
    return n2(r * np.sin(a) + 40.37, r * np.cos(a) + 71.61, seed)

# The deck hangs in broad shelves, each nearer one over the foot of the one beyond: how high the foot of each stands, in degrees.
FEET = np.array([4.6, 7.4, 11.2, 16.5, 24.0, 34.0])

@njit(cache=True)
def lumps(x, z, octs):
    """How far the underside hangs down at a place on it: heaped cloud, drawn out one way, with torn finer pieces."""
    x += 600 * n2(x / 3100, z / 3100, 121); z += 600 * n2(x / 3100, z / 3100, 122)
    return fbm2(x / 2300, z / 1500, 123, octs, 0.50)

@njit(cache=True)
def relief(x, z, step):
    """The lumps as the light finds them, about nothing: paler where they face the two openings and thin between them, darker
    in the lee and in the thick. Some of the deck is left quiet."""
    octs = min(5.2, max(0.0, np.log2(1500 / (2.4 * step))))
    if octs <= 0: return 0.0
    h = lumps(x, z, octs); s = 170.0
    # Towards the east opening, and less towards the west one.
    lee = lumps(x + 0.41 * s, z - 0.91 * s, octs) - h; back = lumps(x - 0.94 * s, z + 0.34 * s, octs) - h
    quiet = 0.30 + 0.70 * sst(-0.28, 0.30, n2(x / 5600, z / 5600, 131) + 0.3 * n2(x / 2100, z / 2100, 132))
    a = -1.5 * lee - 0.6 * back - 0.55 * h
    return quiet * a / (1 + abs(a))

@njit(cache=True)
def head(x, z, seed):
    """One size of round heads packed side by side: 1 under the middle of one, falling away softly, about 0 where several meet."""
    i = int(np.floor(x)); j = int(np.floor(z)); sum_ = 1e-9
    for a in range(-1, 3):
        for b in range(-1, 3):
            h = h2(i + a, j + b, seed); dx = i + a + ((h & 1023) / 1023. - 0.5) * 0.9 - x; dz = j + b + (((h >> 10) & 1023) / 1023. - 0.5) * 0.9 - z
            sum_ += np.exp(-11.0 * (dx * dx + dz * dz) / (0.70 + 0.7 * ((h >> 20) & 1023) / 1023.))
    # The nearest one counts, with a soft turn from one to the next.
    return max(0.0, 1 + np.log(sum_) / 5.5)

@njit(cache=True)
def heaps(x, z, step):
    """The deck from below as round heads of three sizes, the small ones on the large: 0 in the gaps, about 1 in the thick."""
    # Pushed about at three scales, so that no head is a disc and each has a torn rim.
    x, z = x + 420 * n2(x / 2100, z / 2100, 151) + 110 * n2(x / 520, z / 520, 153) + 36 * n2(x / 170, z / 170, 155), z + 420 * n2(x / 2100, z / 2100, 152) + 110 * n2(x / 520, z / 520, 154) + 36 * n2(x / 170, z / 170, 156)
    h = 0.0; a = 0.56; s = 1500.0; k = 0; full = 0.0
    while k < 3:
        # A size too small for the picture stands at its own mean.
        w = sst(1.6, 4.0, s / step); full += a; h += a * (0.62 + (min(1.0, head(x / s + 3.7 * k, z / s - 5.3 * k, 160 + k)) - 0.62) * w); a *= 0.60; s *= 0.45; k += 1
    return h / full

HANG = 520.0            # how far the lowest heads hang under the deck, in metres
SPAN, CELLS = 21000.0, 4096     # the plan of the underside: metres across, middle under the eye, and cells a side

@njit(cache=True, parallel=True)
def plan():
    """How low the deck hangs at each place, 0 at the lowest heads, and how pale it is for the way it leans."""
    n = CELLS; step = SPAN / n; h = np.zeros((n, n), np.float32); out = np.zeros((n, n, 2), np.float32)
    for j in prange(n):
        for i in range(n): h[j, i] = heaps((i + 0.5) * step - SPAN / 2, (j + 0.5) * step - SPAN / 2, step)
    o = int(160 / step)
    for j in prange(n):
        for i in range(n):
            x = (i + 0.5) * step - SPAN / 2; z = (j + 0.5) * step - SPAN / 2
            wide = n2(x / 6800 + 8.3, z / 6800 - 3.9, 141) + 0.40 * n2(x / 2300 + 1.3, z / 2300, 142)
            # The heads hang lower where the deck is thick and draw up where it is thin.
            out[j, i, 0] = 1.02 - 1.25 * h[j, i] - 0.55 * wide
            a = h[max(0, j - int(0.91 * o)), min(n - 1, i + int(0.41 * o))]; b = h[min(n - 1, j + int(0.34 * o)), max(0, i - int(0.94 * o))]
            out[j, i, 1] = 0.65 * (h[j, i] - a) + 0.35 * (h[j, i] - b)
    return out

def pyramid(a):
    """The plan at every halving of its size, laid end to end."""
    parts = [a.reshape(-1, 2)]
    while a.shape[0] > 32: a = a.reshape(a.shape[0] // 2, 2, a.shape[0] // 2, 2, 2).mean((1, 3)); parts.append(a.reshape(-1, 2))
    return np.concatenate(parts).astype(np.float32)

@njit(cache=True)
def seen(plans, x, z, step):
    """The plan at a place, read as softly as the look is wide there."""
    level = min(7, max(0, int(np.floor(np.log2(max(1.0, step * CELLS / SPAN)) + 0.5)))); at = 0; n = CELLS
    for _ in range(level): at += n * n; n //= 2
    u = min(n - 1.001, max(0.0, (x / SPAN + 0.5) * n - 0.5)); v = min(n - 1.001, max(0.0, (z / SPAN + 0.5) * n - 0.5)); i = int(u); j = int(v); u -= i; v -= j; q = at + j * n + i
    a = (plans[q, 0] * (1 - u) + plans[q + 1, 0] * u) * (1 - v) + (plans[q + n, 0] * (1 - u) + plans[q + n + 1, 0] * u) * v
    b = (plans[q, 1] * (1 - u) + plans[q + 1, 1] * u) * (1 - v) + (plans[q + n, 1] * (1 - u) + plans[q + n + 1, 1] * u) * v
    return a, b

@njit(cache=True)
def underside(plans, se, sx, sz, px, jit):
    """What a look up at the deck meets: heads of cloud with height, so that a near one stands in front of the pale hollow behind it
    and neither lies flat. Gives how light it is, about 1, how far the light of a gap comes through, and how much of the look is closed.
    sx and sz are the look's run over the ground for each metre along it, px a pixel's size at a metre."""
    N = 120; t0 = (BASE - HANG) / se; dt = HANG / se / N; T = 1.0; g = 0.0; open_ = 0.0; run = np.hypot(sx, sz)
    for k in range(N):
        t = t0 + (k + jit) * dt; x = t * sx; z = t * sz; up = (t * se - BASE + HANG) / HANG
        step = max(t * px, 0.25 * dt * run); low, side = seen(plans, x, z, step)
        if up - low < -0.42: continue
        # Smaller than that, cloud is lumps in the air and not columns.
        fray = 0.46 * fbm3(x / 330, up * HANG / 230, z / 330, 171, min(4.0, max(1.0, np.log2(330 / (1.5 * t * px)))), 0.56)
        d = sst(0.0, 0.26, up - low + fray)
        if d <= 0.001: continue
        a = 1 - np.exp(-d * dt * 0.010)
        # Dark at the foot of a head, paler up in the hollows between them, where the deck is thin.
        g += T * a * (0.62 + 0.70 * sst(0.0, 0.95, up) + 0.14 * (1 - d) + 1.5 * min(0.15, max(-0.12, side)))
        T *= 1 - a
        if T < 0.02: break
    # Through a gap one sees the thin sheet over it, which is not plain either.
    t = 1.25 * BASE / se; g += T * (1.24 + 0.38 * fbm2(t * sx / 900, t * sz / 900, 173, 4.0, 0.55)); open_ = T
    return g, open_

@njit(cache=True)
def shelves(e, az, x, z, step, glow):
    """How light the deck is there, about 1, and how much of the light in the openings its underside catches."""
    x, z = 0.80 * x - 0.60 * z + SHIFT[0], 0.60 * x + 0.80 * z + SHIFT[1]
    # Forms are laid on the deck itself, so they flatten towards the horizon, and stop at what the picture can hold.
    octs = min(6.0, max(0.0, np.log2(2600 / (2.2 * step))))
    fray = fbm2(x / 2600, z / 2600, 90, octs, 0.52)
    soft = fbm2(x / 7000 + 2.2, z / 7000 + 5.1, 87, min(octs, 3.5), 0.55)
    g = 0.98 + 0.12 * soft; lit = 0.5
    for k in range(len(FEET)):
        foot = FEET[k] * 2 ** (0.42 * ring(az, 48.0, SEED + k) + 0.10 * ring(az, 13.0, SEED + 20 + k))
        # A shelf runs out along its length: low down by the heading, higher up by the place on the deck, or it would hang in
        # upright folds.
        high = sst(9, 19, FEET[k]); run = ring(az + (3 * k - 7) * e / foot, 30.0, SEED + 40 + k) * (1 - high)
        if high > 0: run += high * 1.15 * n2(x / 3300 + 3.1 * k, z / 3300 - 1.7 * k, 95)
        there = sst(-0.40, 0.14, run + 0.45 * soft + 0.25 * fray)
        d = (e - foot) / foot + 0.30 * (fray if k % 2 else soft) + 0.16 * (soft if k % 2 else fray)
        if d < -0.6 or there <= 0: continue
        # The far cloud is palest just under the foot of the near one, where it is thin.
        g += there * 0.10 * np.exp(-(min(0.0, d) / 0.10) ** 2) * (1 - sst(-0.02, 0.05, d)) * max(0.0, 0.6 + 1.2 * soft) * (0.35 + 1.2 * glow)
        body = 0.79 + 0.29 * sst(0.0, 0.8, d) + 0.10 * soft + 0.08 * fray
        a = there * sst(-0.03, 0.11, d)
        g += (body - g) * a
        lit += (0.25 + 0.9 * np.exp(-max(0.0, d) / 0.22) - lit) * a
    return g, lit

CLEAR = np.array([[-0.5, 140, 134, 138], [0.30, 170, 150, 144], [0.8, 236, 184, 142], [1.5, 248, 212, 168], [2.4, 240, 224, 202],
                  [3.6, 218, 220, 218], [14, 168, 182, 197], [30, 128, 147, 170], [90, 104, 124, 150]], np.float64)
DULL = np.array([[-0.5, 90, 101, 119], [0.30, 92, 104, 122], [0.8, 95, 108, 128], [1.5, 97, 111, 132], [2.4, 99, 113, 135],
                 [3.6, 101, 116, 138], [14, 100, 117, 141], [30, 100, 117, 141], [90, 100, 117, 141]], np.float64)

# The bank of cloud that stands in each opening, head by head from the far ones to the near: heading, crown and half width in
# degrees, and how pale it is. No two heads are of one size, and the bank thins away at both ends.
HEADS = np.array([[25.0, 1.40, 4.2, .62], [20.5, 1.85, 3.4, .42], [16.4, 2.35, 4.0, .32], [10.6, 2.90, 5.0, .28], [3.6, 3.00, 4.6, .26], [-0.5, 1.80, 3.4, .52],
                  [18.4, 1.50, 2.1, .36], [13.6, 1.65, 2.6, .28], [7.6, 2.05, 2.3, .18], [2.8, 1.60, 2.4, .36],
                  [-105, 1.35, 4.4, .66], [-110.5, 1.60, 3.4, .52], [-118.5, 2.20, 4.2, .34], [-126, 2.75, 4.4, .30], [-132, 2.35, 3.8, .36], [-138, 1.75, 3.8, .52],
                  [-114.5, 1.45, 2.6, .40], [-122.0, 1.75, 2.8, .28], [-129, 1.65, 2.3, .28]], np.float64)
FOOT = 0.80

@njit(cache=True)
def behind(e, az, glow, line, fine):
    """The clear air past the deck, and the cloud that stands in it."""
    k = CLEAR; c = DULL; i = 0
    while i < 7 and e > k[i + 1, 0]: i += 1
    f = min(1.0, max(0.0, (e - k[i, 0]) / (k[i + 1, 0] - k[i, 0])))
    a = (az + 180) % 360 - 180
    # The short gap left of the runway is lower and thinner than the others and as bright; every gap ends in haze.
    w = min(1.0, glow * 1.15 + 0.85 * np.exp(-((a + 13) / 9) ** 2)) * sst(0.55, 1.55, line + 0.25 * ring(az, 5.0, 33))
    out = np.zeros(3)
    for q in range(3):
        out[q] = (k[i, q + 1] + (k[i + 1, q + 1] - k[i, q + 1]) * f) * w + (c[i, q + 1] + (c[i + 1, q + 1] - c[i, q + 1]) * f) * (1 - w)
    # A low bank of haze along the horizon.
    h = 0.85 - 0.25 * bump(az, -13, 11) + 0.40 * ring(az, 17.0, 35) + 0.16 * ring(az, 5.0, 36); m = 0.62 * (1 - sst(0.15 * h, 1.15 * h, e))
    for q in range(3): out[q] += ((104, 113, 130)[q] + (40, 22, 10)[q] * w - out[q]) * m
    if line < 0.9 or e > 4.4: return out
    fray = fbm2(a / 1.5, e / 1.0, 3, min(6.0, max(1.0, np.log2(1.5 / (2 * fine)))), 0.55); thin = 0.5 + 0.5 * n2(a / 3.0, e / 1.2, 9)
    for h in range(len(HEADS)):
        mid, crown, rx, pale = HEADS[h]
        if abs(a - mid) > rx * 1.5: continue
        ry = min(0.62 * rx, 0.8 * (crown - FOOT)); dx = (a - mid) / rx; dy = max(0.0, (e - crown + ry) / ry)
        edge = 1 - np.sqrt(dx * dx + dy * dy) + 0.34 * fray
        bottom = FOOT + 0.22 * n2(a / 4.0, 0.5, 5) + 0.10 * fray + 0.35 * dx * dx
        m = sst(0.0, 0.16 + 0.20 * pale, edge) * sst(-0.22, 0.20, e - bottom) * (1 - 0.35 * pale * thin)
        if m <= 0: continue
        up = sst(-0.1, 1.0, dy); inside = max(0.0, edge)
        shade = 72 + 50 * pale + 40 * up * np.exp(-inside / 0.40) + 7 * fray - 6 * sst(0.0, 1.2, e - FOOT) * (1 - up)
        for q in range(3):
            v = shade + (2, 11, 27)[q] + (30, 17, 4)[q] * w * (1 - sst(FOOT, 2.4, e)) + (70, 60, 44)[q] * w * up * np.exp(-inside / 0.10)
            out[q] += (v - out[q]) * m
    return out

@njit(cache=True, parallel=True)
def render(W, H, img, j0, j1, i0, i1, plans):
    for j in prange(j0, j1):
        e = 90 * ((j + 0.5) / H) ** 1.4
        se = np.sin(np.radians(e)); ce = np.cos(np.radians(e))
        de = np.radians(90 * 1.4 * ((j + 0.5) / H) ** 0.4 / H)
        # Overhead no heading differs from another, and the page lays its own forms on a plain ground.
        low = 1 - sst(30, 62, e); plain = 1 - sst(34, 56, e); lid = 1 - 0.13 * sst(20, 52, e)
        for i in range(i0, i1):
            az = (i + 0.5) / W * 360
            sa = np.sin(np.radians(az)); ca = np.cos(np.radians(az))
            glow = slot(az)[1]
            # The lip is strands drawn out along the horizon, and rounder tatters hanging off them, down to the finest the
            # picture holds.
            line = brow(az); torn = 0.0; veil = 0.0
            if e < 3.0 * line:
                a = (az + 180) % 360 - 180; most = np.log2(W / 720)
                torn = 0.75 * fbm2(a / 7.0, e / 0.55, 61, min(6.0, 2.8 + most), 0.60) + 0.85 * fbm2(a / 2.1 + 0.4 * e, e / 0.70, 67, min(6.0, 1.0 + most), 0.46)
                torn *= sst(0.5, 1.2, line)
                # Thinner sheets lie across the upper part of the gap, one below another, closing up towards the deck.
                sheet = fbm2(a / 13.0 + 3.7, e / 0.60 + 0.03 * a, 44, min(6.0, 2.5 + most), 0.50) + 0.12 * torn
                veil = 0.80 * sst(0.10, 0.62, sheet + 1.15 * sst(0.68 * line, 1.08 * line, e) - 0.32) * sst(0.6, 1.4, line)
            far = BASE / np.tan(np.radians(line)) * (1 + 0.14 * torn)
            t = BASE / max(se, 0.004)
            g0, lit = shelves(e, az, t * ce * sa, -t * ce * ca, max(t * de / max(se, 0.05), t * 6.283 / W), glow)
            form = relief(t * ce * sa, -t * ce * ca, max(t * de / max(se, 0.05), t * 6.283 / W))
            # Up here one looks at the underside and not along it: the shelves give way to heaped cloud, pale where it is thin.
            over = sst(8.0, 14.5, e); face = max(bump(az, 24, 50), bump(az, -110, 48))
            g0 = 1 + (g0 - 1) * (1 - 0.62 * over)
            thin_ = 0.0
            if over > 0:
                light, gap = underside(plans, se, ce * sa, -ce * ca, max(de, 6.283 / W), (np.sin(i * 7.233 + j * 151.7) * 43758.5453) % 1.0)
                g0 += over * (light - 0.96 - 0.22 * sst(14, 25, e) + 0.07 * face); thin_ = over * 0.9 * gap
            # Paler above the two openings, more so in the east, and darker away from them.
            g0 += (0.10 * (glow - 0.25) * (1 - sst(8, 30, e)) if glow > 0.25 else 0.0) + 0.07 * bump(az, 40, 60) + 0.04 * bump(az, -20, 22) - 0.08 * bump(az, -78, 48)
            g0 += (0.09 + 0.09 * sst(4, 13, e) * (1 - over)) * form + 0.05 * over * face
            g0 = 1 + (g0 - 1) * plain
            # No head is so dark that the picture's own scale for light runs out under it: there the blue would go before the red.
            g0 += over * (0.66 + 0.07 * np.log(1 + np.exp((g0 - 0.66) / 0.07)) - g0)
            # The hollows between the heads are thin cloud with the day behind it: well paler than the heads, not a shade paler.
            g0 += over * plain * (0.03 + 0.24 * sst(0.86, 1.22, g0))
            # Light from the opening on the underside that faces it, uneven, gone within a few degrees.
            up = max(0.0, e - line)
            catch = glow * lit * np.exp(-up / 1.9) * (0.75 + 0.5 * ring(az, 9.0, 55))
            # Further up only the sides that face it, and the thin places, still take some: cooler, and gone by about fifteen.
            spill = glow * sst(-0.10, 0.50, form) * np.exp(-up / 4.5) * sst(0.0, 1.0, up)
            glow *= low
            bg = behind(e, az, glow, line, 360 / W)
            t0 = BASE / se; t1 = min(TOP / se, 150000.0)
            r = 76 * g0 * lid + 84 * catch + 66 * spill; g = 93 * g0 * lid + 66 * catch + 60 * spill; b = 113 * g0 * lid + 48 * catch + 56 * spill
            # Thin places are bright where an opening lights the deck, and only paler elsewhere.
            thin_ *= 0.30 + 0.70 * face; over *= 0.55 + 0.45 * face
            r += 17 * over * g0 + 60 * thin_ * plain; g += 8 * over * g0 + 53 * thin_ * plain; b += 44 * thin_ * plain - 1 * over * g0
            for q in range(3): bg[q] += ((r, g, b)[q] * 0.80 + bg[q] * 0.22 - bg[q]) * veil
            T = 1.0; cr = 0.0; cg = 0.0; cb = 0.0
            if t0 < 150000.0:
                foot = max(t0 * de / max(se, 0.15) * 0.8, t0 * 6.283 / W)
                octs = min(10.0, max(2.0, np.log2(1500 / (1.6 * foot))))
                if t1 - t0 > 16000: t1 = t0 + 16000 + (t1 - t0 - 16000) * 0.35
                dt = (t1 - t0) / STEPS
                jit = (np.sin(i * 12.9898 + j * 78.233) * 43758.5453) % 1.0
                for k in range(STEPS):
                    t = t0 + (k + jit) * dt
                    d = field(t * ce * sa, t * se, -t * ce * ca, octs, far)
                    if d <= 0.0002: continue
                    # Air between here and there, brighter in front of an opening, and light through the thin of the edge.
                    f = 1 - np.exp(-t / 30000); thin = 60 * glow * np.exp(-max(0.0, far * 1.02 - t * ce) / (0.10 * far)) * np.exp(-d * 7.0)
                    a = 1 - np.exp(-d * dt * 0.030)
                    cr += T * a * (r + thin * 1.2 + (88 + 44 * glow - r) * f); cg += T * a * (g + thin + (104 + 30 * glow - g) * f); cb += T * a * (b + thin * 0.8 + (124 + 22 * glow - b) * f)
                    T *= 1 - a
                    if T < 0.01: break
            img[j, i, 0] = cr + T * bg[0]; img[j, i, 1] = cg + T * bg[1]; img[j, i, 2] = cb + T * bg[2]

if __name__ == '__main__':
    out = sys.argv[1]; W = int(sys.argv[2]) if len(sys.argv) > 2 else 8192; H = W // 4
    set_num_threads(4)
    img = np.zeros((H, W, 3), np.float32)
    t = time.time()
    render(W, H, img, 0, H, 0, W, pyramid(plan()))
    print('march', round(time.time() - t), 's', img.astype(np.float64).reshape(-1, 3).mean(0), np.isnan(img).sum())
    np.save(out + '.npy', img)
    # Two levels of grain and a high quality, or the plain deck comes back from the file in squares.
    rng = np.random.default_rng(1)
    for to, a, quality in ((out, img, 95), (out.replace('.webp', '_phone.webp'), img.reshape(H // 2, 2, W // 2, 2, 3).mean((1, 3)), 94)):
        Image.fromarray(np.clip(a + 2 * rng.random(a.shape) - 1, 0, 255).astype(np.uint8)).save(to, quality=quality, method=6)
