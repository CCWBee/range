"""The sky panorama: a deck of cloud marched as a volume from one viewpoint, over a clear slot at the
horizon. Columns run clockwise from heading 000 (-Z), rows from the horizon up with
elevation = 90 * v ** 1.4. Colours are display values, so the page shows them as they are.
Run: python tools/picture_sky.py OUT.webp [width]"""
import sys, time
import numpy as np
from numba import njit, prange, set_num_threads
from PIL import Image
sys.path.insert(0, __file__.rsplit('picture_sky', 1)[0])
from picture_noise import n2, n3, fbm3, sst

BASE, TOP = 1250.0, 2150.0
STEPS = 130

@njit(cache=True)
def bump(a, c, w):
    d = (a - c + 540) % 360 - 180
    return np.exp(-(d / w) ** 2)

@njit(cache=True)
def slot(az):
    """How open the horizon is on a heading, 0 to 1, and how bright the light in it."""
    o = max(bump(az, 18, 52), bump(az, -45, 45), bump(az, -98, 38))
    g = 0.42 * bump(az, -40, 80) + 0.62 * bump(az, 17, 27) + 0.62 * bump(az, -99, 24)
    return min(1.0, o * 1.25), min(1.0, g)

@njit(cache=True)
def field(x, y, z, octaves, far):
    """Cloud density at a point in the deck. far is the deck's edge distance on this heading."""
    t = (y - BASE) / (TOP - BASE)
    if t <= 0 or t >= 1: return 0.0
    wx = 900 * n2(x / 5200, z / 5200, 71); wz = 900 * n2(x / 5200, z / 5200, 72)
    a = (x + wx); b = (z + wz) * 1.55
    # A nearly whole deck in long rolls; the fine tearing shows only where it thins.
    cover = 0.60 + 0.50 * n2(a / 9800, b / 9800, 11) + 0.20 * n2(a / 3300, b / 3300, 12)
    d = np.sqrt(x * x + z * z)
    edge = far * (1 + 0.24 * n2(x / 9000, z / 9000, 13) + 0.10 * n2(x / 2600, z / 2600, 14))
    cover += 0.20 * sst(0.50, 0.85, d / edge) - 2.0 * sst(0.80, 1.12, d / edge)
    n = fbm3(a / 2100, y / 620, b / 2100, 21, octaves, 0.61)
    base = 0.17 + 0.13 * n2(a / 4200, b / 4200, 15) + 0.05 * n2(a / 1100, b / 1100, 16)
    shape = sst(base - 0.16, base + 0.10, t) * (1 - sst(0.45, 1.0, t))
    v = (cover * 0.60 + n * 0.85) * shape - 0.10 * (1 - shape)
    return max(0.0, v)

CLEAR = np.array([[-0.5, 148, 140, 144], [0.35, 178, 154, 146], [1.1, 226, 188, 156], [2.2, 241, 209, 172], [3.8, 240, 219, 192],
                  [7.0, 216, 214, 209], [14, 168, 182, 197], [30, 128, 147, 170], [90, 104, 124, 150]], np.float64)
DULL = np.array([[-0.5, 100, 112, 130], [0.35, 104, 117, 136], [1.1, 112, 125, 145], [2.2, 122, 135, 154], [3.8, 132, 145, 162],
                  [7.0, 142, 155, 171], [14, 140, 154, 172], [30, 124, 143, 166], [90, 104, 124, 150]], np.float64)

@njit(cache=True)
def behind(e, az, open_, glow):
    """The clear air past the deck."""
    k = CLEAR; c = DULL
    i = 0
    while i < 7 and e > k[i + 1, 0]: i += 1
    f = min(1.0, max(0.0, (e - k[i, 0]) / (k[i + 1, 0] - k[i, 0])))
    w = min(1.0, glow * 1.15)
    out = np.zeros(3)
    for q in range(3):
        out[q] = (k[i, q + 1] + (k[i + 1, q + 1] - k[i, q + 1]) * f) * w + (c[i, q + 1] + (c[i + 1, q + 1] - c[i, q + 1]) * f) * (1 - w)
    # Thin bars of cloud lying in the slot.
    ra = np.radians(az)
    bar = fbm3(5.2 * np.cos(ra), e * 2.6, 5.2 * np.sin(ra), 31, 8.0, 0.58) + 0.5 * n3(1.9 * np.cos(ra), e * .8, 1.9 * np.sin(ra), 33)
    m = sst(0.02, 0.85, bar) * sst(0.2, 1.1, e) * (1 - sst(4, 9, e)) * 0.62
    out[0] += (134 + 30 * w - out[0]) * m; out[1] += (136 + 14 * w - out[1]) * m; out[2] += (150 - out[2]) * m
    return out

@njit(cache=True, parallel=True)
def render(W, H, img, j0, j1, i0, i1):
    lin = 2.0
    for j in prange(j0, j1):
        e = 90 * ((j + 0.5) / H) ** 1.4
        se = np.sin(np.radians(e)); ce = np.cos(np.radians(e))
        de = np.radians(90 * 1.4 * ((j + 0.5) / H) ** 0.4 / H)
        for i in range(i0, i1):
            az = (i + 0.5) / W * 360
            sa = np.sin(np.radians(az)); ca = np.cos(np.radians(az))
            open_, glow = slot(az)
            # Which of the two bright quarters lights the cloud on this heading.
            turn = sst(162, 198, az) * (1 - sst(288, 342, az))
            far = 150000 * (1 - open_) + (30500 + 7000 * n2(3 + 2.6 * sa, 3 + 2.6 * ca, 41) - 5000 * glow) * open_
            bg = behind(e, az, open_, glow)
            t0 = BASE / se; t1 = min(TOP / se, 90000.0)
            T = 1.0; cr = 0.0; cg = 0.0; cb = 0.0
            if t0 < 90000.0:
                steps = STEPS
                foot = max(t0 * de / max(se, 0.15) * 0.8, t0 * 6.283 / W)
                octs = min(10.0, max(2.0, np.log2(1500 / (1.6 * foot))))
                if t1 - t0 > 16000: t1 = t0 + 16000 + (t1 - t0 - 16000) * 0.35
                dt = (t1 - t0) / steps
                jit = (np.sin(i * 12.9898 + j * 78.233) * 43758.5453) % 1.0
                for k in range(steps):
                    t = t0 + (k + jit) * dt
                    x = t * ce * sa; z = -t * ce * ca; y = t * se
                    d = field(x, y, z, octs, far)
                    if d <= 0.003: continue
                    # Light through the cloud above, and along the ground from the slot.
                    up = field(x, y + 140, z, 3.0, far) * 140 + field(x, y + 380, z, 2.0, far) * 300
                    side = 0.0
                    if turn < 1: side += (1 - turn) * (field(x + 205, y - 30, z - 257, 3.0, far) * 330 + field(x + 744, y - 80, z - 936, 2.0, far) * 900)
                    if turn > 0: side += turn * (field(x - 320, y - 30, z + 66, 3.0, far) * 330 + field(x - 1164, y - 80, z + 240, 2.0, far) * 900)
                    lu = np.exp(-up * 0.0125); ls = np.exp(-side * 0.0085)
                    hgt = (y - BASE) / (TOP - BASE)
                    near = np.exp(-max(0.0, far - t * ce) / 9000)
                    warm = ls * (0.16 + 1.0 * near) * (0.25 + glow)
                    pw = np.exp(-d * 5)
                    r = 62 + 34 * hgt + 92 * lu * (0.45 + 0.55 * pw) + 130 * warm
                    g = 74 + 37 * hgt + 94 * lu * (0.45 + 0.55 * pw) + 98 * warm
                    b = 92 + 40 * hgt + 96 * lu * (0.45 + 0.55 * pw) + 62 * warm
                    # Air between here and there.
                    f = 1 - np.exp(-t / 46000)
                    hr = 108 + 64 * glow; hg = 121 + 32 * glow; hb = 141 + 4 * glow
                    r += (hr - r) * f; g += (hg - g) * f; b += (hb - b) * f
                    a = 1 - np.exp(-d * dt * 0.0105)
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
    print('march', round(time.time() - t), 's', img.reshape(-1, 3).mean(0), np.isnan(img).sum())
    np.save(out + '.npy', img)
    rng = np.random.default_rng(1)
    im = np.clip(img + rng.random(img.shape) - 0.5, 0, 255).astype(np.uint8)
    Image.fromarray(im).save(out, quality=90, method=6)
