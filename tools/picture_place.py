"""Where the broken granite lies and which field edges are walls, set on the drawn ground.
rocks.bin: x, y, z, size, turn, kind as six floats each. walls.bin: runs of a count, then x, z in quarter metres and
y in 1/128 metre, as signed 16 bit. Run: python tools/picture_place.py BAKE OUTDIR"""
import json, sys, os, struct, tempfile
# The tile painter's compiled code is kept under its workers' name, which this script cannot load.
os.environ['NUMBA_CACHE_DIR'] = os.path.join(tempfile.gettempdir(), 'picture_place')
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from picture_land import World, SEA, FINE6, RANGE_PADS
from picture_noise import n2
from picture_sites import BOXES, CAUSEWAY, away
w = World(sys.argv[1]); all_ = World(sys.argv[1], bays=False); out = sys.argv[2]; r = np.random.default_rng(12)
def at(x, z, w=w):
    q = [w.heights(x[a:a + 20000].reshape(-1, 1), z[a:a + 20000].reshape(-1, 1)) for a in range(0, len(x), 20000)]; return [np.concatenate([p[k][:, 0] for p in q]) for k in range(3)]
N = np.vectorize(n2)
def scatter(x0, z0, x1, z1, n, lo, hi, small, big, power=2.2):
    x, z = r.uniform(x0, x1, n), r.uniform(z0, z1, n); h, sd, rk = at(x, z, all_); g = N(x / 60, z / 60, 7) + .5 * N(x / 17, z / 17, 8)
    k = (h > SEA + lo) & (h < SEA + hi) & (rk > .4) & (sd > -260) & (sd < 70) & (g > -.62 + .5 * r.random(n)) & (np.hypot(x - 2224, z - 2592) > 17); x, z, h = x[k], z[k], h[k]
    s = small + (big - small) * r.random(len(x)) ** power * (.6 + .6 * np.clip(g[k], 0, 1)); q = np.c_[x, h - .22 * s, z, s, r.uniform(0, 6.283, len(x)), r.integers(0, 8, len(x))]
    # The blocks are dealt out as if the bays had their ledges, and those with no rock left to lie on are then taken up, so that every other
    # block on the island stays as it is. Where a landmark's own rock was set right they are laid down again on it.
    now, _, rk = at(x, z); near = np.zeros(len(x), bool)
    for a, b, c, d in BOXES.values(): near |= (x > a) & (x < c) & (z > b) & (z < d)
    rk[near] *= away(x[near][None], z[near][None], CAUSEWAY, kind='line')[0] > 10
    q[near, 1] += (now - h)[near]; return q[((np.abs(now - h) < .02) | near & (now > SEA + lo) & (now < SEA + hi)) & (rk > .4)]
R = [scatter(1700, 1750, 2750, 2980, 30000, -.8, 13, 1.8, 12), scatter(FINE6[0], FINE6[1], FINE6[2], FINE6[3], 110000, -.8, 9, 2.2, 9)]
R = np.vstack(R).astype('<f4'); print('rocks', len(R)); open(out + '/rocks.bin', 'wb').write(R.tobytes())
runs, metres = [], 0
for pts, dens in w.v['lines']:
    if dens < .3: continue
    # A whole field edge is walled or none of it, so that a wall runs from corner to corner.
    if r.random() > (.30 if pts[:, 1].mean() > 200 else .14): continue
    for a, b in zip(pts[:-1], pts[1:]):
        L = np.hypot(*(b - a)); m = (a + b) / 2
        if L < 3 or not (FINE6[0] < m[0] < FINE6[2] and FINE6[1] < m[1] < FINE6[3]): continue
        n = max(2, int(L / 7) + 1); t = np.linspace(0, 1, n); p = a + (b - a) * t[:, None] + r.normal(0, .12, (n, 2)); h, sd, _ = at(p[:, 0], p[:, 1])
        if h.min() < SEA + 3 or any(np.hypot(p[:, 0] - x, p[:, 1] - z).min() < 45 for x, z in RANGE_PADS): continue
        runs.append(np.c_[np.round(p * 4), np.round(h * 128)].astype('<i2')); metres += L
open(out + '/walls.bin', 'wb').write(b''.join(struct.pack('<h', len(q)) + q.tobytes() for q in runs)); print('walls', len(runs), round(metres), 'm')

# Plants whose ground has gone, where a bay or a castle's rock was given its water back, go with it.
place = json.load(open(out + '/place.json')); P = np.fromfile(out + '/plants.bin', '<u2').reshape(-1, 4); keep, idx, first = [], [], 0
for i, j, at0, count, low, high in place['plants']:
    a = P[at0:at0 + count]; x, z = -7000 + (i + a[:, 0] / 65535) * 1250, -14000 + (j + a[:, 1] / 65535) * 1250; y = a[:, 2] / 256 - 100
    now, _, rk = at(x, z); a = a[(y - now < .8) & (rk < 1.1)]
    if len(a): keep.append(a); idx.append([i, j, first, len(a), low, high]); first += len(a)
print('plants', len(P), 'kept', first); np.vstack(keep).tofile(out + '/plants.bin'); place['plants'] = idx; json.dump(place, open(out + '/place.json', 'w'), separators=(',', ':'))
