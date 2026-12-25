"""The half of the check on the three open bays that needs pictures read: the shore maps call no water in them rocky but round the
islands the map has, La Rocco's rock, and the foot of the headlands. tools/test_bays.mjs reads the heights and the blocks.
Run: python tools/test_bays.py [folder with data/]      (needs numpy, OpenCV and Pillow; not in the chain)"""
import os, sys
import numpy as np, cv2
from PIL import Image
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from picture_bays import BAYS, ROCCO, outlines, near
K = 130  # cells looked at beyond a map, for islands just outside it
at = sys.argv[1] if len(sys.argv) > 1 else 'rebuild/picture'; bad = 0
for name, x0, z0, span, full in (('shore_far', -7000, -14000, 20000, 600), ('shore_near', -4200, -1000, 8192, 260)):
    a = np.array(Image.open(f'{at}/data/{name}.webp').convert('RGB')).astype('f4'); n = len(a); step = span / n; c = x0 + (np.arange(n) + .5) * step, z0 + (np.arange(n) + .5) * step
    s = (a[..., 0] - 128) / 127; off = np.sign(s) * s * s * full; spared = np.hypot(c[0][None] - ROCCO[0], c[1][:, None] - ROCCO[1]) < 320
    for _, p in outlines().values(): spared |= near(p, x0 - K * step, z0 - K * step, step, n + 2 * K)[K:-K, K:-K] < 210
    for bay, edge in BAYS.items():
        m = near(edge, x0, z0, step, n) == 0
        if not m.any(): continue
        # Forty metres and more from the waterline there is only sand and water.
        k = m & (off > 40) & ~spared; rock = k & (a[..., 1] > 60); share = rock.sum() / k.sum(); j, i = (int(v[0]) for v in np.nonzero(rock)) if rock.any() else (0, 0)
        print('PASS' if share < 1e-3 else 'FAIL', f'{name}: open water of {bay} is not called rocky', f'{share:.2%} of {k.sum() * step * step / 1e6:.2f} km2', f'at {c[0][i]:.0f}, {c[1][j]:.0f}' if rock.any() else ''); bad += share >= 1e-3
sys.exit(bool(bad))
