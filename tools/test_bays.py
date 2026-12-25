"""The half of the check on the three open bays that needs pictures read: the shore maps call no water in them rocky but round the
islands the map has, La Rocco's rock, and the foot of the headlands. tools/test_bays.mjs reads the heights and the blocks.
Run: python tools/test_bays.py [folder with data/]      (needs numpy, OpenCV and Pillow; not in the chain)"""
import os, sys
import numpy as np, cv2
from PIL import Image
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from picture_bays import BAYS, ROCCO, outlines, near
K = 130  # cells looked at beyond a map, for islands just outside it
maps = {}; at = sys.argv[1] if len(sys.argv) > 1 else 'rebuild/picture'; bad = 0
for name, x0, z0, span, full in (('shore_far', -7000, -14000, 20000, 600), ('shore_near', -4200, -1000, 8192, 260)):
    a = maps[name] = np.array(Image.open(f'{at}/data/{name}.webp').convert('RGB')).astype('f4'); n = len(a); step = span / n; c = x0 + (np.arange(n) + .5) * step, z0 + (np.arange(n) + .5) * step
    s = (a[..., 0] - 128) / 127; off = np.sign(s) * s * s * full; spared = np.hypot(c[0][None] - ROCCO[0], c[1][:, None] - ROCCO[1]) < 320
    for _, p in outlines().values(): spared |= near(p, x0 - K * step, z0 - K * step, step, n + 2 * K)[K:-K, K:-K] < 210
    for bay, edge in BAYS.items():
        m = near(edge, x0, z0, step, n) == 0
        if not m.any(): continue
        # Forty metres and more from the waterline there is only sand and water.
        k = m & (off > 40) & ~spared; rock = k & (a[..., 1] > 60); share = rock.sum() / k.sum(); j, i = (int(v[0]) for v in np.nonzero(rock)) if rock.any() else (0, 0)
        print('PASS' if share < 1e-3 else 'FAIL', f'{name}: open water of {bay} is not called rocky', f'{share:.2%} of {k.sum() * step * step / 1e6:.2f} km2', f'at {c[0][i]:.0f}, {c[1][j]:.0f}' if rock.any() else ''); bad += share >= 1e-3
# The two maps have to say the same along the edge of the inner one, or the water changes along a ruled line there.
def off_(a, full): s = (a - 128) / 127; return np.clip(np.sign(s) * s * s * full, -260, 260)
near_, far = maps['shore_near'], maps['shore_far']; n = len(near_); step = 8192 / n; t = (np.arange(0, n, 4) + .5) * step; e = 8.
x = np.r_[t, t, 0 * t + e, 0 * t + 8192 - e] - 4200; z = np.r_[0 * t + e, 0 * t + 8192 - e, t, t] - 1000; k = z < 6000; x, z = x[k], z[k]
def read(a, x0, z0, span): q = len(a) / span; return cv2.remap(a, ((x - x0) * q - .5).astype('f4')[None], ((z - z0) * q - .5).astype('f4')[None], cv2.INTER_LINEAR)[0]
p, q = read(near_, -4200, -1000, 8192), read(far, -7000, -14000, 20000); u, v = off_(p[:, 0], 260), off_(q[:, 0], 600); wet = (u > 12) & (v > 12)
# The outer map is five times as coarse, so narrow inlets and small rocks differ by a few steps of it.
gap = np.abs(u - v)[wet]; i = np.nonzero(wet)[0][gap.argmax()]; share = (gap > 30).mean(); fine = share < .02
print('PASS' if fine else 'FAIL', 'the two shore maps agree along the edge between them', f'{share:.1%} of it is over 30 m out, the worst {gap.max():.0f} m at {x[i]:.0f}, {z[i]:.0f}'); bad += not fine
sys.exit(bool(bad))
