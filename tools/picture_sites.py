"""The ground under and round the landmarks, where the survey is too coarse for it or the painter's guess at a shore is wrong.

Each place below has a box, and nothing outside its box is touched. In it the drawn height, the distance from the shore and how
rocky the ground is are set from the map's own outlines, with a few plain shapes where the map has none. Heights here are metres
above the page's sea; plan distances are the game's, .85 of the real ones. The three open bays keep their sand.
What the ground brings and what a landmark has to bring for itself is written in tools/landmarks/README.md.
Run: python tools/picture_sites.py BAKE out.png [name]   draws each place before and after, seen from above."""
import functools, gzip, json, os, sys
import numpy as np, cv2
from numba import njit
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from picture_noise import n2, fbm2
from picture_bays import sst

SEA = -82.6
# x0, z0, x1, z1. The finer tiles that go with them are FINE.
BOXES = dict(corbiere=(1880, 2180, 2560, 2960), breakwater=(-560, -13060, 560, -12180), archirondel=(820, -12010, 1122, -11600),
             orgueil=(2040, -12010, 2480, -11560), elizabeth=(3180, -5420, 4320, -4640), aubin=(2300, -3140, 2670, -2740), regent=(2980, -6530, 3390, -6160), rocco=(540, 1290, 690, 1480))
# Crags and narrow banks need squares of five metres, where the land about them is drawn in squares of ten.
FINE = [(905, -11800, 1000, -11690), (2130, -11930, 2400, -11640), (3520, -5000, 3600, -4925), (3770, -5070, 3840, -5015)]
UPPER = [(3573, -4992), (3580, -4971), (3588, -4967), (3581, -4954), (3576, -4943), (3579, -4934), (3553, -4932), (3554, -4941), (3538, -4961), (3535, -4973), (3538, -4984), (3546, -4995), (3567, -4992)]
HERMIT = [(3812, -5052), (3818, -5043), (3808, -5032), (3796, -5030), (3786, -5038), (3789, -5050), (3800, -5056)]
KEEP = [(2126, -11898), (2142, -11860), (2168, -11854), (2190, -11868), (2184, -11890), (2150, -11904)]
CAUSEWAY = [(2243, 2557), (2242, 2541), (2231, 2516), (2225, 2502), (2212, 2465), (2189, 2427), (2183, 2419), (2143, 2359), (2107, 2304), (2101, 2280)]
ROCCO = [(592, 1407), (593, 1384), (599, 1358), (616, 1338), (636, 1343), (644, 1356), (641, 1374), (639, 1388), (637, 1410), (624, 1422), (607, 1427), (596, 1419)]
CORBIERE = 2957285

@functools.lru_cache(None)
def shapes():
    out = {}
    for f in json.load(gzip.open('rebuild/shared/town/extract.json.gz'))['land']:
        if f['t'].get('natural') in ('coastline', 'beach') or f['t'].get('man_made') in ('pier', 'breakwater'): out[f['id']] = (np.array(f['p'][0] if isinstance(f['p'][0][0], list) else f['p'], float), f['closed'], f['t'].get('natural'))
    for f in json.load(open('assets/landmarks.json', encoding='utf8')):
        if f['tags'].get('historic') == 'castle' and 'points' in f: out[f['name']] = (np.array(f['points'], float), True, 'castle')
    for f in json.load(open('assets/east_coast_geometry.json', encoding='utf8')): out.setdefault(int(f['id']), (np.array(f['points'], float), True, None))
    return out
line = lambda k: shapes()[k][0]

# Rock that shows whatever the map says grows there.
BARE = 1.25
REACH = 160
@functools.lru_cache(None)
def _field(key):
    """Distance from a set of outlines on a grid of half metres, less than none inside them, and none along an open line."""
    kind, pts = key; every = np.vstack(pts); lo = np.floor(every.min(0)) - REACH; w, h = (np.ceil((every.max(0) + REACH - lo)) * 2).astype(int)
    m = np.zeros((h, w), 'u1'); t = [np.round((np.array(p) - lo) * 32).astype('i4') for p in pts]
    if kind == 'line': cv2.polylines(m, t, False, 1, 1, shift=4)
    else: [cv2.fillPoly(m, [q], 1, shift=4) for q in t]
    d = cv2.distanceTransform(1 - m, cv2.DIST_L2, 5); d = d if kind == 'line' else d - cv2.distanceTransform(m, cv2.DIST_L2, 5)
    return lo, (d * .5).astype('f4')
def away(x, z, *pts, kind='area'):
    lo, d = _field((kind, tuple(tuple(map(tuple, np.asarray(p, float))) for p in pts)))
    u, v = np.clip((x - lo[0]) * 2, 0, d.shape[1] - 1.001), np.clip((z - lo[1]) * 2, 0, d.shape[0] - 1.001); i, j = u.astype('i4'), v.astype('i4'); u, v = u - i, v - j
    return (d[j, i] * (1 - u) + d[j, i + 1] * u) * (1 - v) + (d[j + 1, i] * (1 - u) + d[j + 1, i + 1] * u) * v

@njit(cache=True)
def _blocks(xs, zs, size, seed, out):
    for k in range(xs.size):
        x = xs.flat[k] / size; z = zs.flat[k] / size
        n = .62 * fbm2(x / 1.5, z / 1.5, seed, 3.0) + .38 * fbm2(x / .42, z / .42, seed + 5, 3.0, .55)
        f = n * 4 + .4 * n2(x / .8, z / .8, seed + 9); fl = np.floor(f); t = min(1.0, max(0.0, (f - fl - .3) / .4)); n = .4 * n + .6 * (fl + t * t * (3 - 2 * t)) / 4
        out.flat[k] = n - .35 * max(0.0, 1 - abs(n2((x + .6 * z) / .9, (z - .6 * x) / 3.1, seed + 11)) * 6) - .25 * max(0.0, 1 - abs(n2((x - .5 * z) / 2.6, (z + .5 * x) / .8, seed + 12)) * 6)
def blocks(x, z, size, seed): out = np.zeros(x.shape); _blocks(x, z, float(size), seed, out); return out
def crest(x, z, pts, half, fall):
    """A ridge along a line of (x, z, height), level for `half` either side and falling away at `fall`."""
    best = np.full(x.shape, -99.)
    for a, b in zip(pts, pts[1:]):
        ux, uz = b[0] - a[0], b[1] - a[1]; t = np.clip(((x - a[0]) * ux + (z - a[1]) * uz) / (ux * ux + uz * uz), 0, 1); d = np.hypot(x - a[0] - t * ux, z - a[1] - t * uz)
        best = np.maximum(best, a[2] + (b[2] - a[2]) * t - fall * np.maximum(0, d - half))
    return best
mix = lambda a, b, k: a + (b - a) * k
def rim(x, z, box, width):
    """One inside a box, nothing at its edge."""
    x0, z0, x1, z1 = box; return sst(0, width, np.minimum(np.minimum(x - x0, x1 - x), np.minimum(z - z0, z1 - z)))

def corbiere(x, z, y, sd, rk):
    """The rock as the map has it: a long broken ridge with the tower's crag, a saddle and a second crag, the causeway to it over a
    low reef, the islets that are on the map, and deep water on the sides that have none."""
    rl = np.hypot(x - 2224.4, z - 2592.4); n = blocks(x, z, 17, 611); near_line = away(x, z, CAUSEWAY, kind='line')
    k = (1 - sst(215, 300, np.minimum(rl, near_line + 130) + 60 * n2v(x / 90, z / 90, 640))) * sst(2296, 2330, z); new = np.full(x.shape, -6.5)
    # The reef the causeway crosses: weed and pools, lower than the path and mostly dry at the tide drawn.
    bed = .9 - 7.4 * sst(26, 66, away(x, z, np.array(CAUSEWAY) - (14, 0), kind='line') + 22 * n) + 2.0 * n; new = np.maximum(new, bed)
    islets = [p for i, (p, closed, t) in shapes().items() if t == 'coastline' and closed and i != CORBIERE and (p.min(0) > (1900, 2200)).all() and (p.max(0) < (2540, 2940)).all()]
    d = away(x, z, *islets); new = np.maximum(new, np.where(d < 0, np.minimum(5.5, 1.6 - .55 * d) + 2.2 * n, 1.6 - .55 * d + 1.5 * n))
    d = away(x, z, line(CORBIERE)); low = np.where(d < 0, 1.8 - .26 * np.maximum(d, -22), 1.8 - .5 * d) + 2.6 * n
    top = crest(x, z, [(2224.4, 2592.4, 22), (2231, 2577, 17), (2243, 2559, 10.5), (2254, 2543, 13), (2264, 2532, 21), (2274, 2520, 18), (2282, 2509, 9)], 4.5, 1.25)
    top = np.maximum(top, crest(x, z, [(2224.4, 2592.4, 22), (2222, 2612, 17), (2225, 2632, 10), (2232, 2652, 8), (2238, 2664, 5)], 5, 1.15))
    top = np.maximum(top, 22 - 1.5 * np.maximum(0, rl - 8)) + 3.4 * n * sst(8, 16, rl)
    new = np.maximum(new, np.maximum(low, np.minimum(top, 3.5 - 1.9 * d)))
    new = np.where(rl < 8, 22., new); y = mix(y, new, k); rk = np.maximum(rk, k); sd = np.where((d < 0) & (k > .5), 10., sd)
    # The causeway itself, a pale strip that stays dry from end to end.
    path = [(*p, q) for p, q in zip(CAUSEWAY, (10.4, 6.4, 3.4, 2.5, 2.4, 2.4, 2.4, 2.4, 3.4, 7.2))]; way = crest(x, z, path, 3.5, .8)
    # Nothing beside it stands higher for a square of the coarser ground.
    y = mix(y, np.minimum(y, crest(x, z, path, 14, 1.) - .9), 1 - sst(9, 14, near_line)); t = 1 - sst(2.5, 6.5, near_line); y = mix(y, way, t)
    pale = 1 - sst(2.2, 3.0, near_line); return y, np.where(pale > .5, np.minimum(sd, -8.), sd), rk * (1 - pale)

def breakwater(x, z, y, sd, rk):
    """Open water on both sides from a little way out from the root. The rock tipped under the wall is the landmark's, below the sea."""
    region = [(-128, -12305), (-190, -12330), (-440, -12420), (-440, -12940), (440, -12940), (440, -12230), (-40, -12230), (-86, -12300)]
    k = 1 - sst(-6, 26, away(x, z, region)); y = mix(y, np.minimum(y, -7.), k); return y, mix(sd, np.minimum(sd, -60.), k), mix(rk, .8 * (1 - sst(12, 45, away(x, z, ARM, kind='line'))), k)

ARM = [(-194, -12135), (-189, -12193), (-162, -12236), (-142, -12265), (-67, -12382), (23, -12523), (53, -12571), (82, -12615), (101, -12645), (106, -12658)]
OUTER = [(3818, -5040.5), (4096, -5117)]

def archirondel(x, z, y, sd, rk):
    """The tower's neck and the stub of a breakwater beyond it, as banks of rubble with broken edges; dark rock round the tower; the
    beach of stones to the south; no islet."""
    n = blocks(x, z, 9, 631); k = rim(x, z, BOXES['archirondel'], 20) * sst(-6, -22, sd) * (1 - sst(150, 185, np.hypot(x - 940, z + 11800))); y = mix(y, np.minimum(y, -4.5), k)
    shore = sd
    # Stones and sand, dry well out from the shore at this tide.
    south = sst(966, 984, x - .12 * (z + 11700)) * (1 - sst(1078, 1112, x)) * sst(-11800, -11770, z); beach = 3.4 + .066 * np.minimum(sd, 0) + .12 * n
    k = south * (1 - sst(-1, 4, sd)) * (1 - sst(45, 85, -sd)); y = mix(y, np.maximum(y, beach), k); rk = rk * (1 - south); sd = np.where((south > .5) & (sd < 2), np.minimum(sd, -1.), sd)
    # Low jagged rock round the tower, furthest to the east and south.
    u, v = .82 * (x - 974) - .57 * (z + 11752), .57 * (x - 974) + .82 * (z + 11752); e = np.hypot(u / 47, v / 31) + .30 * n + .55 * n2v(x / 34, z / 34, 632); k = 1 - sst(.70, 1.12, e)
    y = np.maximum(y, np.where(k > .02, -4.5 + 5.7 * k + 2.6 * n * k, -99.)); rk = np.maximum(rk, sst(.1, .4, k)); sd = np.where((k > .3) & (shore < 0), 3., sd)
    # The arm, and the stone faces of the neck.
    a = away(x, z, [(949, -11734), (945, -11757), (939, -11782)], kind='line') + 2.6 * n; arm = 5.4 - .85 * np.maximum(0, a - 3.2); y = np.maximum(y, np.where(a < 14, arm + .8 * n * sst(2, 5, a), -99.)); on = 1 - sst(9, 12, a); rk = np.maximum(rk, on * sst(1.6, 3.4, a)); sd = np.where(a < 10, 12., sd)
    neck = (np.abs(z + 11692) < 48) & (x > 920) & (x < 985); edge = neck * (1 - sst(4, 9, np.abs(shore - 2) + 5 * n)); y = y + edge * 1.3 * n; rk = np.maximum(rk, BARE * edge); return y, sd, rk

def orgueil(x, z, y, sd, rk):
    """The castle's own crag, with the fall behind it to the land, a broken shore at its foot, and no ledges along the pier."""
    d = away(x, z, line(166410471)); n = blocks(x, z, 15, 651); pier = away(x, z, line(166412468)); shore = sd
    k = (1 - sst(70, 105, pier)) * sst(2262, 2290, x) + (1 - sst(12, 26, pier)) * sst(2246, 2262, x); y = mix(y, np.minimum(y, -5.), np.where(sd < 2, np.clip(k, 0, 1), sst(2256, 2276, x) * (pier < 3))); rk = rk * (1 - np.clip(k, 0, 1))
    foot = sst(2192, 2214, x) * sst(-11778, -11800, z) + sst(-11900, -11925, z) * sst(2120, 2150, x); foot = np.clip(foot * 1.3 + .5 * n2v(x / 26, z / 26, 652) * (foot < .99), 0, 1) * (1 - sst(60, 100, d)) * (foot > 0); ledge = 1.5 + .11 * np.minimum(sd, 0) + 2.4 * n
    y = np.where(sd < 6, mix(y, np.maximum(y, ledge), foot), y); rk = np.maximum(rk, foot * (1 - sst(5, 16, sd)) * sst(-40, -28, sd))
    # Its top steps down from the keep to the south and east, as the walls do.
    low = np.interp(x, [2120, 2140, 2160, 2180, 2197, 2206, 2230], [28.5, 28, 25, 21.5, 18, 13, 9.5]); high = 31 - 1.45 * np.maximum(0, away(x, z, KEEP)); cap = np.minimum(31, np.maximum(low, high))
    out = np.maximum(0, d); y = np.maximum(y, cap - .95 * out - .006 * out * out + 1.9 * n * sst(1, 9, d)); bare = sst(2150, 2200, x + .5 * np.maximum(0, -(z + 11880)) + 40 * n2v(x / 45, z / 45, 653) + 10 * n); on = 1 - sst(26, 46, d)
    rock = on * bare
    return y, np.where((d < 0) | (shore > 0) & (on > .3), np.where(rock > .35, 14., 60.), sd), np.maximum(rk, .1 * on + rock * (BARE - .1))

def elizabeth(x, z, y, sd, rk):
    """The castle's islet to the map's shore: level wards inside the wall, a crag for the keep, rock and shingle outside, and the
    Hermitage's rocky foot at the end of its bank. Nothing beside the outer arm."""
    shore = line(2957292); d = away(x, z, shore); o = away(x, z, line('Elizabeth Castle')); n = blocks(x, z, 13, 661)
    k = rim(x, z, BOXES['elizabeth'], 70) * (1 - sst(105, 150, d) * (1 - sst(3830, 3880, x))) * (sd < 3); y = mix(y, np.minimum(y, -5.), k * sst(-1, np.where(x > 3840, 4, 16), d)); body = 1 - sst(3834, 3846, x)
    sand = np.clip(sst(3398, 3416, x) * (1 - sst(3498, 3514, x)) + (1 - sst(-2, 5, away(x, z, *[p for i, (p, c, t) in shapes().items() if t == 'beach' and i in (179261411, 296679218)]))), 0, 1)
    hard = np.where(d < 0, 1.5 - .20 * np.maximum(d, -16), 1.5 - .30 * d) + 2.3 * n; soft = np.where(d < 0, 1.5 - .11 * np.maximum(d, -16), 1.5 - .085 * d - .012 * d * d) + .15 * n; new = np.maximum(mix(hard, soft, sand), -5.)
    y = np.where(body > 0, mix(y, new, body * (1 - sst(24, 34, d))), y); y = np.where((d < 0) & (body < 1), mix(np.minimum(y, -5.), y, body), y)
    here = body * (1 - sst(6, 24, d)); rk = mix(rk, BARE * (1 - sand), here); sd = np.where((d < 2) & (body > .5), np.where(sand > .5, -4., 4.), np.where(d < 24, np.minimum(sd, -d), sd))
    # Inside the walls. The floors are the castle's own and lie a little above this.
    inside = 1 - sst(-2.5, 0, o); y = mix(y, 6.0 + .5 * n, inside); rk = rk * (1 - inside); sd = np.where(o < 0, 60., sd)
    u = away(x, z, UPPER); up = np.where(o < 0, 18.4 - 2.4 * np.maximum(0, u), 18.4 - 1.3 * np.maximum(0, u) + 2. * n * sst(1, 7, u)); crag = (u < 24) & (up > y); y = np.where(crag, up, y); rk = np.where(crag & (o > -2), BARE, rk); sd = np.where(crag & (o > -2), 14., sd)
    h = away(x, z, HERMIT); up = np.maximum(7.6 - 1.4 * np.maximum(0, h), 3.4 - .2 * h) + 1.6 * n * sst(0, 6, h); up = np.where((h < 40) & (d < 4), up, -9.); y = np.maximum(y, up); return y, sd, rk

def aubin(x, z, y, sd, rk):
    """The fort's islet to the map's shore: quay and ward level, rock to the open sea, water up to the quay's north wall and pier."""
    d = away(x, z, line(2957283)); n = blocks(x, z, 9, 671); k = 1 - sst(70, 105, d); rock = np.clip(sst(2503, 2514, x) + sst(-2986, -2996, z) * sst(2461, 2468, x), 0, 1); arm = sst(-2972, -2982, z) * (1 - sst(2452, 2462, x))
    flat = np.where(d < 0, np.clip(-10. - 1.1 * d, -3.5, 6.), -3.5 - .3 * d); low = np.where(d < 0, np.minimum(6.2, 1.1 - .34 * d), 1.1 - .20 * d) + 2.1 * n; new = np.maximum(mix(flat, low, rock), -5.); new = mix(new, np.minimum(new, -2.5), arm)
    y = mix(y, new, k); rk = mix(rk, BARE * rock * (1 - sst(16, 30, d)), k); return y, np.where(d < 0, np.where(rock > .5, 4., 6.), np.where(k > .5, np.minimum(sd, -d - 1), sd)), rk

def regent(x, z, y, sd, rk):
    """The hill as the fort's builders left it: level under the walls, and cut away steeply round them, bare to the town."""
    ring = line('Fort Regent'); d = away(x, z, ring); n = blocks(x, z, 15, 681); tail = sst(-6418, -6434, z) * (1 - sst(3104, 3116, x)); top = 49.8 - 6 * tail
    y = np.where(d < 0, mix(y, top, sst(-1, -5, d)), y); up = top - 1.25 * np.maximum(0, d) + 2.2 * n * sst(0, 5, d); on = (d < 30) & (up > y); y = np.where(on, up, y); town = np.clip(sst(-6262, -6300, z - .9 * (3240 - x)) + sst(3200, 3160, x), 0, 1)
    cut = on & (d > 0); return y, np.where(cut & (town > .5), 14., sd), np.where(cut, BARE * town, rk)

def rocco(x, z, y, sd, rk):
    """The tower's rock as the map has it, a low ridge that shows on both sides of its battery. All round it is the bay's sand."""
    d = away(x, z, ROCCO); n = blocks(x, z, 9, 691); c = np.hypot(x - 615, z - 1398); up = np.where(d < 0, np.minimum(5.6, .9 - .42 * d), .9 - .75 * d) + 1.9 * n * sst(6, 18, c)
    y = mix(y, np.minimum(y, np.maximum(-5., .9 - .75 * d)), 1 - sst(24, 44, d)); on = up > y; return np.where(on, up, y), sd, np.maximum(rk, 1 - sst(1, 9, d))

@njit(cache=True)
def _n2v(xs, zs, seed, out):
    for k in range(xs.size): out.flat[k] = n2(xs.flat[k], zs.flat[k], seed)
def n2v(x, z, seed): out = np.zeros(x.shape); _n2v(x, z, seed, out); return out

PLACES = dict(corbiere=corbiere, breakwater=breakwater, archirondel=archirondel, orgueil=orgueil, elizabeth=elizabeth, aubin=aubin, regent=regent, rocco=rocco)

def settle(xs, zs, h, sd, rk):
    """The drawn heights, shore distances and rockiness with every place put right."""
    for k, f in PLACES.items():
        x0, z0, x1, z1 = BOXES[k]
        if xs.max() <= x0 or xs.min() >= x1 or zs.max() <= z0 or zs.min() >= z1: continue
        m = (xs > x0) & (xs < x1) & (zs > z0) & (zs < z1)
        if not m.any(): continue
        x, z = xs[m][None], zs[m][None]; a, b, c = f(x, z, h[m][None] - SEA, sd[m][None], rk[m][None]); h, sd, rk = h.copy(), sd.copy(), rk.copy()
        h[m], sd[m], rk[m] = a[0] + SEA, b[0], np.clip(c[0], 0, BARE)
    return h, sd, rk

def walls(xs, zs, px):
    """Where a mapped arm of stone stands in the water, which the drawn ground leaves out: the sea meets it as it meets a shore."""
    out = np.zeros(xs.shape, bool)
    for box, pts, kind, half in ((BOXES['breakwater'], ARM, 'line', 7), (BOXES['elizabeth'], OUTER, 'line', 3.4), (BOXES['orgueil'], line(166412468), 'area', 0), (BOXES['aubin'], line(296680245), 'area', 0)):
        m = (xs > box[0]) & (xs < box[2]) & (zs > box[1]) & (zs < box[3])
        if m.any(): out[m] |= (away(xs[m][None], zs[m][None], pts, kind=kind) <= max(half, .6 * px * (kind == 'line')))[0]
    return out

def broken(xs, zs):
    """Where the sea breaks as on rock and not in rows as on a beach: round the arms of stone, and the reef in the small bay."""
    out = np.zeros(xs.shape)
    for (x0, z0, x1, z1), pts, near, far in ((BOXES['breakwater'], ARM, 150, 260), (BOXES['orgueil'], [(2250, -11785), (2342, -11674), (2412, -11634)], 90, 190), (BOXES['archirondel'], [(960, -11735), (1000, -11760)], 130, 210)):
        m = (xs > x0 - 260) & (xs < x1 + 260) & (zs > z0 - 260) & (zs < z1 + 260)
        if m.any(): x, z = xs[m][None], zs[m][None]; out[m] = np.maximum(out[m], (1 - sst(near, far, -crest(x, z, [(*p, 0) for p in pts], 0, 1.)))[0])
    return out

if __name__ == '__main__':
    os.environ.setdefault('NUMBA_CACHE_DIR', os.path.join(os.environ.get('TEMP', '/tmp'), 'picture_sites'))
    from picture_land import World
    w = World(sys.argv[1])
    for k in sys.argv[3:] or PLACES:
        x0, z0, x1, z1 = BOXES[k]; px = max(x1 - x0, z1 - z0) / 900; xs, zs = np.meshgrid(np.arange(x0 - 20, x1 + 20, px), np.arange(z0 - 20, z1 + 20, px)); rows = []
        for on in (False, True):
            w.sites = on; h, sd, rk = w.heights(xs, zs); y = h - SEA; gz, gx = np.gradient(y, px); lit = np.clip(.75 + .5 * (gx * .6 - gz * .6) / np.sqrt(1 + gx * gx + gz * gz), .25, 1.3)[..., None]
            c = np.where((rk > .4)[..., None], (95, 100, 118), np.where((sd < 0)[..., None], (120, 170, 200), (70, 120, 85))) * lit; c = np.where((y < 0)[..., None], np.stack([150 + 8 * y, 90 + 8 * y, 40 + 4 * y], -1), c); f = np.floor(y / 5); e = (np.abs(np.gradient(f)[0]) + np.abs(np.gradient(f)[1]) > 0) & (y > 0); c = np.where(e[..., None], c * .6, c)
            im = np.clip(c, 0, 255).astype('u1').copy(); [cv2.polylines(im, [np.round((p - [x0 - 20, z0 - 20]) / px).astype('i4')], bool(q), (0, 230, 255), 1) for p, q, _ in shapes().values()]; rows.append(im)
            off = np.array([y.max(), y[(sd < 0)].max() if (sd < 0).any() else 0]); print(k, 'after' if on else 'before', 'top', off.round(1))
        cv2.imwrite(sys.argv[2].replace('.png', f'-{k}.png'), np.hstack(rows))
