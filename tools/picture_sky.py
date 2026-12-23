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
from picture_noise import h2, n2, fbm2, fbm3, sst

BASE, TOP = 1250.0, 2150.0
STEPS = 130
SHIFT = (-80300.0, -21000.0)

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
BROW = np.array([[-180, .5], [-156, .5], [-144, 1.4], [-131, 2.4], [-119, 2.8], [-106, 2.7], [-93, 2.0], [-80, 1.6], [-68, .5], [-36, .5], [-25, 2.0],
                 [-12, 1.8], [0, 1.2], [9, 2.6], [20, 2.8], [31, 2.6], [45, 2.2], [58, 1.7], [72, .5], [180, .5]], np.float64)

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
def tone(x, z, se, lively):
    """How light the underside is at a place on it, about 1. A form is left out where the slant would press it into a streak."""
    # Turned and moved off, or the cells of every size of noise would share one edge due north of the eye.
    x, z = 0.80 * x - 0.60 * z + SHIFT[0], 0.60 * x + 0.80 * z + SHIFT[1]
    a = x + 1300 * n2(x / 6100, z / 6100, 81) + 380 * n2(x / 1700, z / 1700, 82); b = z + 1300 * n2(x / 6100, z / 6100, 84) + 380 * n2(x / 1700, z / 1700, 85)
    tall = se * se * 57.3 / BASE
    # One field at many sizes, cut where it is high: a few heavy bodies with frayed sides, and paler cloud between them.
    m = n2(a / 9500 + 2.2, b / 7600 + 5.1, 87) + (0.42 * n2(a / 3400, b / 2700, 88) + 0.26 * fbm2(a / 1100, b / 850, 90, 4.0, 0.58) * sst(0.15, 0.9, 700 * tall)) * sst(0.5, 2.0, 3000 * tall)
    s = 0.38 * (sst(-0.34, 0.54, m) - 0.42) * sst(0.6, 2.4, 8000 * tall)
    # Lumps with paler seams between them, faint except near an opening.
    q = n2(a / 1700, b / 1300, 89); s += (0.022 + 0.11 * lively) * (np.exp(-(q / 0.13) ** 2) - 0.35) * sst(0.8, 2.5, 1500 * tall)
    return 1 + s

CLEAR = np.array([[-0.5, 140, 134, 138], [0.30, 166, 148, 144], [0.9, 226, 180, 146], [1.8, 246, 208, 164], [3.0, 246, 222, 190],
                  [4.6, 222, 217, 208], [14, 168, 182, 197], [30, 128, 147, 170], [90, 104, 124, 150]], np.float64)
DULL = np.array([[-0.5, 90, 101, 119], [0.30, 92, 104, 122], [0.9, 95, 108, 127], [1.8, 98, 112, 131], [3.0, 102, 116, 136],
                 [4.6, 108, 122, 142], [14, 120, 135, 156], [30, 118, 135, 157], [90, 104, 124, 150]], np.float64)

# The solid clouds that stand in the openings: middle heading and half width, foot and height in degrees, how wide its heads
# are, how pale the body is, and a seed. Painted from the far one to the near one.
SHELVES = np.array([[-23, 17, -.5, 1.55, 2.6, .45, 29], [57, 8, 1.45, .32, .8, .30, 23], [41, 13, 1.45, 1.00, 1.9, .20, 11], [10, 10.5, 0.90, 2.40, 3.2, .22, 3], [47, 7, .80, .75, 1.6, .35, 19], [26, 9, .70, .36, 1.0, .40, 31],
                    [-86, 15, -.5, 1.45, 2.4, .45, 53], [-94, 10, 1.55, .60, 1.5, .20, 43], [-129, 12, 0.90, 2.00, 3.0, .22, 37]], np.float64)

@njit(cache=True)
def behind(e, az, open_, glow, fine):
    """The clear air past the deck, and the clouds that stand in it."""
    k = CLEAR; c = DULL
    i = 0
    while i < 7 and e > k[i + 1, 0]: i += 1
    f = min(1.0, max(0.0, (e - k[i, 0]) / (k[i + 1, 0] - k[i, 0])))
    w = min(1.0, glow * 1.15)
    out = np.zeros(3)
    for q in range(3):
        out[q] = (k[i, q + 1] + (k[i + 1, q + 1] - k[i, q + 1]) * f) * w + (c[i, q + 1] + (c[i + 1, q + 1] - c[i, q + 1]) * f) * (1 - w)
    murk = 1 - sst(0.1, 1.8, e)
    for h in range(len(SHELVES)):
        mid, half, foot, height, wide, pale, seed = SHELVES[h]
        a = (az - mid + 540) % 360 - 180
        if abs(a) > half + wide or e > foot + height * 1.5 or e < foot - 0.4: continue
        s = int(seed)
        # Rows of round heads, the tall row behind and lower and smaller ones before it. Each is frayed by noise, takes the
        # light along its crown and hides what stands behind it.
        fray = fbm2(a / 0.9, e / 0.7, s, min(6.0, max(1.0, np.log2(0.9 / (2 * fine)))), 0.55)
        bottom = foot + 0.10 * height * n2(a / 3.1, 0.5, s + 5) + 0.05 * fray + height * 0.30 * (abs(a) / half) ** 3
        for row in range(4):
            size = wide * 0.72 ** row; gap = size * 0.52; k0 = int(np.floor((a - size) / gap)); reach = half * (1 - 0.06 * row)
            for k in range(k0, k0 + int(2 * size / gap) + 2):
                u1 = h2(k, row, s) / 4294967296.0; u2 = h2(k, row + 9, s) / 4294967296.0
                mx = (k + 0.7 * u1) * gap; q = abs(mx) / reach
                if q >= 1: continue
                crown = foot + height * (1 - q ** 3) * (0.62 + 0.40 * u2 + 0.35 * n2(mx / 8.0, 0.5, s + 7)) * (1 - 0.23 * row)
                rx = size * (0.36 + 0.24 * u2) * (1 - 0.5 * q ** 4); ry = min(rx * 0.62, height * 0.55)
                dx = (a - mx) / rx; dy = (e - crown + ry) / ry
                # Below its crown a head goes straight down to the foot.
                if dy < 0: dy = 0.0
                edge = 1 - np.sqrt(dx * dx + dy * dy) + 0.27 * fray
                m = sst(0.0, 0.05 + 0.05 / ry, edge) * sst(-0.10, 0.12, e - bottom)
                if m <= 0: continue
                inside = max(0.0, edge) * ry; up = sst(-0.2, 0.9, dy)
                shade = 80 + 34 * pale + 12 * up * np.exp(-inside / 0.36) - 5 * row + 5 * fray
                lip = np.exp(-inside / 0.05) * up * (0.35 ** row)
                for c_ in range(3):
                    v = shade + (2, 12, 28)[c_] + (34, 18, 0)[c_] * w * (0.25 + 0.75 * murk) + (90, 74, 48)[c_] * lip * w
                    out[c_] += (v - out[c_]) * m * (0.96 - 0.35 * murk)
    return out

@njit(cache=True, parallel=True)
def render(W, H, img, j0, j1, i0, i1):
    for j in prange(j0, j1):
        e = 90 * ((j + 0.5) / H) ** 1.4
        se = np.sin(np.radians(e)); ce = np.cos(np.radians(e))
        de = np.radians(90 * 1.4 * ((j + 0.5) / H) ** 0.4 / H)
        # Overhead no heading differs from another, and the page lays its own forms on a plain ground.
        low = 1 - sst(30, 62, e); plain = 1 - sst(34, 56, e); lid = 1 - 0.15 * sst(16, 52, e)
        for i in range(i0, i1):
            az = (i + 0.5) / W * 360
            sa = np.sin(np.radians(az)); ca = np.cos(np.radians(az))
            open_, glow = slot(az)
            # The lip is strands drawn out along the horizon, and rounder tatters hanging off them, down to the finest the
            # picture holds.
            line = brow(az); torn = 0.0
            if e < 2.2 * line:
                a = (az + 180) % 360 - 180; most = np.log2(W / 720)
                torn = 0.75 * fbm2(a / 7.0, e / 0.55, 61, min(6.0, 2.8 + most), 0.60) + 0.85 * fbm2(a / 2.1 + 0.4 * e, e / 0.70, 67, min(6.0, 1.0 + most), 0.46)
                torn *= sst(0.5, 1.2, line)
            far = BASE / np.tan(np.radians(line)) * (1 + 0.14 * torn)
            # How near this is to an opening, in degrees up from the deck's edge.
            lively = glow * np.exp(-max(0.0, e - line) / 5.5)
            open_ *= low; glow *= low
            bg = behind(e, az, open_, glow, 360 / W)
            # Which of the two bright quarters lights the cloud on this heading.
            turn = 0.5 + (sst(162, 198, az) * (1 - sst(288, 342, az)) - 0.5) * low
            t0 = BASE / se; t1 = min(TOP / se, 150000.0)
            T = 1.0; cr = 0.0; cg = 0.0; cb = 0.0
            if t0 < 150000.0:
                foot = max(t0 * de / max(se, 0.15) * 0.8, t0 * 6.283 / W)
                octs = min(10.0, max(2.0, np.log2(1500 / (1.6 * foot))))
                if t1 - t0 > 16000: t1 = t0 + 16000 + (t1 - t0 - 16000) * 0.35
                dt = (t1 - t0) / STEPS
                jit = (np.sin(i * 12.9898 + j * 78.233) * 43758.5453) % 1.0
                for k in range(STEPS):
                    t = t0 + (k + jit) * dt
                    x = t * ce * sa; z = -t * ce * ca; y = t * se
                    d = field(x, y, z, octs, far)
                    if d <= 0.0002: continue
                    near = np.exp(-max(0.0, far * 1.02 - t * ce) / (0.24 * far)) * glow
                    warm = 0.0
                    if near > 0.02:
                        side = (1 - turn) * field(x + 205, y - 30, z - 257, 3.0, far) + turn * field(x - 320, y - 30, z + 66, 3.0, far)
                        warm = near * (0.22 + 1.15 * np.exp(-side * 1.2 - d * 7.0))
                    g = 1 + (tone(x, z, se, lively) - 1) * plain
                    # The relief of the torn lip itself.
                    if near > 0.02: g += 0.30 * near * min(0.5, max(-0.4, d - field(x + 62 * (1 - turn) - 96 * turn, y - 26, z - 78 * (1 - turn) + 20 * turn, octs, far)))
                    g *= lid; r = 75 * g + 118 * warm; b = 107 * g + 78 * warm; g = 91 * g + 99 * warm
                    # Air between here and there, brighter in front of an opening.
                    f = 1 - np.exp(-t / 30000)
                    r += (92 + 40 * glow - r) * f; g += (104 + 30 * glow - g) * f; b += (122 + 20 * glow - b) * f
                    a = 1 - np.exp(-d * dt * 0.030)
                    cr += T * a * r; cg += T * a * g; cb += T * a * b
                    T *= 1 - a
                    if T < 0.01: break
            img[j, i, 0] = cr + T * bg[0]; img[j, i, 1] = cg + T * bg[1]; img[j, i, 2] = cb + T * bg[2]

if __name__ == '__main__':
    out = sys.argv[1]; W = int(sys.argv[2]) if len(sys.argv) > 2 else 8192; H = W // 4
    set_num_threads(8)
    img = np.zeros((H, W, 3), np.float32)
    t = time.time()
    render(W, H, img, 0, H, 0, W)
    print('march', round(time.time() - t), 's', img.astype(np.float64).reshape(-1, 3).mean(0), np.isnan(img).sum())
    np.save(out + '.npy', img)
    # Two levels of grain and a high quality, or the plain deck comes back from the file in squares.
    rng = np.random.default_rng(1)
    for to, a, quality in ((out, img, 95), (out.replace('.webp', '_phone.webp'), img.reshape(H // 2, 2, W // 2, 2, 3).mean((1, 3)), 96)):
        Image.fromarray(np.clip(a + 2 * rng.random(a.shape) - 1, 0, 255).astype(np.uint8)).save(to, quality=quality, method=6)
