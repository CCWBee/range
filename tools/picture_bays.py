"""The three bays that are open sand and clear water: St Ouen's, St Brelade's and St Aubin's. The map draws no reef in any of
them, so the low rock the painter breaks along other shores is kept out from headland to headland, and thins in again
over the next few hundred metres by a torn edge and not along a line.
Run: python tools/picture_bays.py BAKE out.png   draws the bays, their ends and the mapped rock over the drawn ground."""
import gzip, json, os, sys
import numpy as np, cv2
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from picture_noise import n2

# The corners, the swell let in and where the tower stands: tools/bays.json, which the tests read too.
_d = json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'bays.json')))
BAYS = {k: v['edge'] for k, v in _d['bays'].items()}; SWELL = {k: v['swell'] for k, v in _d['bays'].items()}; ROCCO = tuple(map(float, _d['tower'])); DEEP = _d['deep']['edge']; HAVEN, PIERS = _d['haven']['edge'], _d['haven']['piers']
FADE = 250.0

def sst(a, b, x): t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)

def outlines():
    """Every rock the map draws as an island of its own, by its number there."""
    out = {}
    for f in json.load(gzip.open('rebuild/shared/town/extract.json.gz'))['land']:
        if f['t'].get('natural') == 'coastline' and f['closed']:
            p = np.array(f['p'][0] if isinstance(f['p'][0][0], list) else f['p'], 'f8')
            if abs(cv2.contourArea(p.astype('f4'))) < 5e5: out[f['id']] = (f['t'].get('name', ''), p)
    return out

def near(p, x0, z0, step, n):
    """Distance from a closed outline, none inside it."""
    m = np.full((n, n), 255, 'u1'); t = [np.round((np.asarray(p, 'f8') - [x0, z0]) / step * 16).astype('i4')]
    cv2.fillPoly(m, t, 0, shift=4); cv2.polylines(m, t, True, 0, 1, shift=4); return cv2.distanceTransform(m, cv2.DIST_L2, 5).clip(0, 1e5) * step

def masks(h, sd, rocky, sea, x0, z0, step):
    """For every cell of the painter's grid: how far it belongs to an open bay, 0 to 1; how much of the rock along the
    shore goes there, which is all of it but the foot of the mapped islands and cliffs; the share of
    the swell let in; how surely the shore is a mapped beach; and how
    near an island in the bay is."""
    n = h.shape[0]; c = x0 + np.arange(n) * step, z0 + np.arange(n) * step
    open_ = np.zeros((n, n), 'f4'); swell = np.ones((n, n), 'f4')
    torn = np.zeros((n, n), 'f4'); a = np.arange(0, n, 4); small = np.array([[n2(x / 260, z / 260, 601) + .6 * n2(x / 90, z / 90, 602) for x in c[0][a]] for z in c[1][a]], 'f4'); torn = cv2.resize(small, (n, n), interpolation=cv2.INTER_LINEAR)
    for k, p in BAYS.items():
        d = near(p, x0, z0, step, n); f = 1 - sst(20, FADE, d + 110 * torn * sst(0, 120, d)); f[d == 0] = 1
        open_ = np.maximum(open_, f); swell *= 1 + (SWELL[k] - 1) * f
    # The foot of an island stays, and so does the foot of a cliff: ground that stands well up within a few steps of the sea, away from any beach.
    keep = np.zeros((n, n), 'f4')
    isle = np.zeros((n, n), 'f4')
    for _, p in outlines().values(): d = near(p, x0, z0, step, n); keep = np.maximum(keep, 1 - sst(12, 34, d)); isle = np.maximum(isle, 1 - sst(130, 200, d))
    d = np.hypot(c[0][None] - ROCCO[0], c[1][:, None] - ROCCO[1]); isle = np.maximum(isle, 1 - sst(245, 310, d))
    high = cv2.dilate(np.where(sd > 0, h, sea).astype('f4'), cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (19, 19)))
    cliff = ((high > sea + 15) & (np.abs(sd) < 60) & (rocky > .72)).astype('f4'); keep = np.maximum(keep, cv2.GaussianBlur(cliff, (0, 0), 2) * (1 - sst(14, 38, -sd)))
    keep = np.maximum(keep, 1 - sst(70, 82, d))
    return open_, (open_ * (1 - keep) * (sd < -6)).astype('f4'), swell, (sst(.75, 1, open_) * (1 - rocky)).astype('f4'), (isle * open_).astype('f4')

STAND_CLEAR = (2957283, 2957292); CASTLE = 2957292

def haven(h, sd, sea, x0, z0, step):
    """St Aubin's Harbour: the bed carried level up to the piers and on under them, with none of the broken rock the painter gives a
    shore the map has no beach for. How far a place belongs to it comes back too."""
    n = h.shape[0]; k = 1 - sst(8, 45, near(HAVEN, x0, z0, step, n)); m = np.full((n, n), 255, 'u1')
    for p in PIERS: cv2.polylines(m, [np.round((np.array(p, 'f8') - [x0, z0]) / step * 16).astype('i4')], False, 0, 1, shift=4)
    pier = 1 - sst(13, 24, cv2.distanceTransform(m, cv2.DIST_L2, 5) * step); bed = sea + 2.1 + .025 * np.minimum(sd, 0)
    out = np.where(sd < 0, np.maximum(h, bed), h); out = out + (bed - out) * pier
    return (h + (out - h) * k).astype('f4'), k.astype('f4')

def skerry(sd, x0, z0, step):
    """Where the castle's islet runs out along its breakwater to the Hermitage: bare rock down to the water, 0 to 1."""
    n = sd.shape[0]; x = (x0 + np.arange(n) * step)[None]; return ((1 - sst(4, 26, near(outlines()[CASTLE][1], x0, z0, step, n))) * sst(3655, 3690, x)).astype('f4')

def moat(h, sd, open_, sea, x0, z0, step):
    """The ground with clear water round the two islets in the eastern bay that carry a fort, and before the harbour walls. The survey lays a beach some 100 m wide
    round them as it does along the shore, which from the air was a slab several times the size of the mapped rock."""
    n = h.shape[0]; every = outlines(); out = h.copy(); all_ = np.zeros((n, n), 'f4'); south = sst(3630, 3665, (x0 + np.arange(n) * step)[None])
    for i in STAND_CLEAR:
        d = near(every[i][1], x0, z0, step, n); k = sst(14, 40, d) * (1 - sst(150, 200, d))
        # The castle has water on the harbour's side as well, close in along its breakwater.
        if i == CASTLE: k = k + (sst(2, 20, d) * (1 - sst(150, 200, d)) - k) * south; castle = sst(14, 40, d)
        else: k = k * sst(.05, .35, open_)
        all_ = np.maximum(all_, k)
    all_ = np.maximum(all_, (1 - sst(0, 60, near(DEEP, x0, z0, step, n))) * castle)
    k = (all_ * (sd < 0)).astype('f4'); return np.minimum(out, out + (sea - 5 - out) * k).astype('f4'), k

if __name__ == '__main__':
    os.environ.setdefault('NUMBA_CACHE_DIR', os.path.join(os.environ.get('TEMP', '/tmp'), 'picture_bays'))
    from picture_land import World, SEA
    w = World(sys.argv[1]); rows = []
    for name, x, z, wide, tall, px in (('ouen', -4400, 200, 7000, 2700, 4), ('brelade', 1700, -1700, 2700, 2100, 1.8), ('aubin', 1000, -6300, 3900, 4400, 3)):
        W, H = int(wide / px), int(tall / px); xs, zs = np.meshgrid(x + (np.arange(W) + .5) * px, z + (np.arange(H) + .5) * px); h, sd, rk = w.heights(xs, zs); f = w.sample(w.open, xs, zs)
        im = np.where((sd >= 0)[..., None], (70, 95, 75), np.array((95, 60, 25)) * (1 + 1.1 * f[..., None])).astype('u1')
        im[(sd < 0) & (h > SEA - .6)] = (130, 215, 240); im[(h > SEA - .6) & (rk > .3) & (sd < 0)] = (50, 50, 220)
        t = lambda p: np.round((np.asarray(p, 'f8') - [x, z]) / px).astype('i4')
        cv2.polylines(im, [t(BAYS[name])], True, (255, 255, 255), 2)
        for i, (label, p) in outlines().items():
            if (p.min(0) > [x, z]).all() and (p.max(0) < [x + wide, z + tall]).all(): cv2.fillPoly(im, [t(p)], (0, 0, 0)); cv2.putText(im, f'{i} {label}'.encode('ascii', 'replace').decode(), tuple(int(v) for v in t(p.mean(0))), 0, .4, (255, 255, 255), 1, cv2.LINE_AA)
        cv2.imwrite(sys.argv[2].replace('.png', f'-{name}.png'), im)
