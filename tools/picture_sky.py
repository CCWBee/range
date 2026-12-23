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

@njit(cache=True)
def mass(x, z):
    """The deck's few great shelves: 1 under the middle of one, 0 in the quiet sky between, and how near its torn lip is."""
    u = x + 1500 * n2(x / 6100, z / 6100, 81) + 420 * n2(x / 1500, z / 1500, 82) + 130 * n2(x / 480, z / 480, 83)
    v = z + 1500 * n2(x / 6100, z / 6100, 84) + 420 * n2(x / 1500, z / 1500, 85) + 130 * n2(x / 480, z / 480, 86)
    s = n2(u / 8800 + 3.3, v / 5600 + 1.7, 87) + 0.30 * n2(u / 3000, v / 2100, 88)
    return sst(-0.12, 0.16, s), np.exp(-((s + 0.10) / 0.075) ** 2)

@njit(cache=True)
def field(x, y, z, octaves, far):
    """Cloud density at a point in the deck. far is the deck's edge distance on this heading."""
    t = (y - BASE) / (TOP - BASE)
    if t <= 0 or t >= 1: return 0.0
    wx = 900 * n2(x / 5200, z / 5200, 71); wz = 900 * n2(x / 5200, z / 5200, 72)
    a = (x + wx); b = (z + wz) * 1.55
    # A nearly whole deck in long rolls; the fine tearing shows only where it thins.
    cover = 0.74 + 0.42 * n2(a / 9800, b / 9800, 11) + 0.10 * n2(a / 3300, b / 3300, 12)
    d = np.sqrt(x * x + z * z)
    edge = far * (1 + 0.24 * n2(x / 9000, z / 9000, 13) + 0.10 * n2(x / 2600, z / 2600, 14))
    rim = d / edge
    # Toward its edge the deck comes apart into separate sheets before it ends.
    cover += 0.22 * sst(0.40, 0.70, rim) * (1 - sst(0.70, 0.95, rim)) - 0.75 * sst(0.66, 1.0, rim) - 1.3 * sst(0.98, 1.25, rim)
    cover += 0.42 * sst(0.55, 0.9, rim) * n2(a / 2300, b / 1500, 17)
    n = fbm3(a / 2100, y / 620, b / 2100, 21, octaves, 0.63)
    base = 0.17 + 0.13 * n2(a / 4200, b / 4200, 15) + 0.075 * n2(a / 1100, b / 1100, 16) + 0.045 * n2(a / 420, b / 420, 18) + 0.022 * n2(a / 150, b / 150, 19)
    shape = sst(base - 0.10, base + 0.06, t) * (1 - sst(0.45, 1.0, t))
    v = (cover * 0.60 + n * 0.85) * shape - 0.10 * (1 - shape)
    return max(0.0, v)

CLEAR = np.array([[-0.5, 148, 140, 144], [0.35, 178, 154, 146], [1.1, 238, 186, 146], [2.2, 250, 211, 170], [3.8, 250, 226, 200],
                  [7.0, 216, 214, 209], [14, 168, 182, 197], [30, 128, 147, 170], [90, 104, 124, 150]], np.float64)
DULL = np.array([[-0.5, 92, 103, 121], [0.35, 94, 106, 125], [1.1, 97, 110, 130], [2.2, 102, 115, 135], [3.8, 110, 124, 144],
                  [7.0, 124, 138, 157], [14, 134, 148, 167], [30, 122, 140, 162], [90, 104, 124, 150]], np.float64)

@njit(cache=True)
def bump_(a, c, w): return np.exp(-((a - c) / w) ** 2)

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
    # The deck's far edge comes down over the slot in broken shelves, with uneven slits of light left between them.
    ra = np.radians(az)
    cx = np.cos(ra); cz = np.sin(ra)
    long_ = n3(2.3 * cx, e * .55, 2.3 * cz, 33); torn = fbm3(9.0 * cx, e * 2.6, 9.0 * cz, 31, 9.0, 0.60)
    s = long_ + 0.62 * torn + 0.20 * n3(23 * cx, e * 1.3, 23 * cz, 35)
    s += 0.16 + 0.22 * sst(2.4, 4.6, e) - 0.42 * bump_(e, 1.5 + 0.5 * long_, 0.55)
    m = sst(0.02, 0.20, s) * sst(0.55, 1.2, e) * (1 - sst(6, 9, e)); lip = np.exp(-((s - 0.06) / 0.075) ** 2) * m
    dark = 74 + 26 * torn
    out[0] += (dark + 30 * w + 105 * lip * w - out[0]) * m * .94; out[1] += (dark + 12 + 10 * w + 74 * lip * w - out[1]) * m * .94; out[2] += (dark + 32 - 2 * w + 40 * lip * w - out[2]) * m * .94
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
            # Overhead no heading differs from another.
            low = 1 - sst(35, 80, e); open_ *= low; glow = 0.16 + (glow - 0.16) * low
            # Which of the two bright quarters lights the cloud on this heading.
            turn = 0.5 + (sst(162, 198, az) * (1 - sst(288, 342, az)) - 0.5) * low
            far = 150000 * (1 - open_) + (27500 + 9000 * n2(3 + 2.6 * sa, 3 + 2.6 * ca, 41) - 4500 * glow) * open_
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
                    near = np.exp(-max(0.0, far - t * ce) / 5200)
                    warm = ls * (0.16 + 1.0 * near) * (0.25 + glow)
                    pw = np.exp(-d * 5)
                    r = 54 + 34 * hgt + 82 * lu * (0.45 + 0.55 * pw) + 132 * warm
                    g = 69 + 37 * hgt + 88 * lu * (0.45 + 0.55 * pw) + 100 * warm
                    b = 86 + 40 * hgt + 90 * lu * (0.45 + 0.55 * pw) + 74 * warm
                    # The underside in relief: lit where it faces the brighter sky.
                    lean = 0.98 + 0.30 * min(0.55, max(-0.42, d - field(x + 62 * (1 - turn) - 96 * turn, y - 26, z - 78 * (1 - turn) + 20 * turn, octs, far)))
                    # A few heavy shelves, each with a torn lip that takes the light, and quiet sky between.
                    sh, lp = mass(x, z); lean *= 1.27 - 0.38 * sh + lp * (0.10 + 0.40 * near * glow)
                    r *= lean; g *= lean; b *= lean
                    # Air between here and there.
                    f = 1 - np.exp(-t / 46000)
                    hr = 92 + 76 * glow; hg = 104 + 44 * glow; hb = 123 + 14 * glow
                    r += (hr - r) * f; g += (hg - g) * f; b += (hb - b) * f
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
    print('march', round(time.time() - t), 's', img.reshape(-1, 3).mean(0), np.isnan(img).sum())
    np.save(out + '.npy', img)
    rng = np.random.default_rng(1)
    im = np.clip(img + rng.random(img.shape) - 0.5, 0, 255).astype(np.uint8)
    Image.fromarray(im).save(out, quality=90, method=6)
    half = img.reshape(H // 2, 2, W // 2, 2, 3).mean((1, 3))
    Image.fromarray(np.clip(half + rng.random(half.shape) - 0.5, 0, 255).astype(np.uint8)).save(out.replace('.webp', '_phone.webp'), quality=90, method=6)
