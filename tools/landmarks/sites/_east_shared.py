"""Pieces that more than one landmark of the east side needs."""
import math

import numpy as np
from shapely.geometry import LineString, Polygon, box

from landmarks.kit import FAR, KINDS, MOST, NEAR, _ridges
from shapes import clockwise, offset_loop, triangulate

MIDDLE, AWAY = 'm', 'mf'                                    # AWAY: one simple shape for both the levels a phone has
NAMES = {v: k for k, v in KINDS.items()}   # the middle level alone, for a plainer copy of what NEAR has in full


def densify(line, step, closed=False):
    """The same line with no piece longer than `step`, so that light held at the corners has corners to be held at."""
    p, out = [tuple(q) for q in line], []
    for a, b in zip(p, p[1:] + (p[:1] if closed else [])):
        n = max(1, math.ceil(math.dist(a, b) / step))
        out += [(a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n) for k in range(n)]
    return out if closed else out + p[-1:]


def simpler(outline, tolerance):
    return [tuple(map(float, q)) for q in Polygon(outline).simplify(tolerance).exterior.coords[:-1]]


def seat(outline):
    """The rectangle a mapped building fills: its middle, (length, width) and the turn of its length from x towards z."""
    q = np.array(Polygon(outline).minimum_rotated_rectangle.exterior.coords[:4])
    a, b = q[1] - q[0], q[2] - q[1]
    if np.hypot(*a) < np.hypot(*b):
        a, b = b, a
    return tuple(q.mean(0)), (float(np.hypot(*a)), float(np.hypot(*b))), math.degrees(math.atan2(a[1], a[0]))


def place(centre, turn, u, v):
    c, s = math.cos(math.radians(turn)), math.sin(math.radians(turn))
    return centre[0] + u * c - v * s, centre[1] + u * s + v * c


def heights(site, shape, bounds, step, rough=1., seed=1, turf=None, under=.6, levels=NEAR, surface='rock', clear=None, land=None):
    """A crag or a bank laid over the drawn ground: `shape(x, z)` is its height, and only what stands above the ground is kept.
    `turf(x, z, slope, height)` says where grass lies on it. Its rim is carried under the ground.
    `clear(corners)` says that a face stands where nothing may."""
    x0, z0, x1, z1 = bounds
    nx, nz = int((x1 - x0) / step) + 2, int((z1 - z0) / step) + 2
    X, Z = np.meshgrid(x0 + np.arange(nx) * step, z0 + np.arange(nz) * step, indexing='ij')
    r = np.random.default_rng(seed)
    X, Z = X + r.uniform(-.28, .28, X.shape) * step, Z + r.uniform(-.28, .28, X.shape) * step
    bump = sum(a * _ridges(X / w, Z / w, seed + k) for k, (w, a) in enumerate(((13., 2.0), (5.5, 1.2), (2.7, .5)))) * rough
    H, G = np.empty(X.shape), np.empty(X.shape)
    for i in range(nx):
        for j in range(nz):
            H[i, j], steep = shape(X[i, j], Z[i, j])
            H[i, j] += bump[i, j] * steep
            G[i, j] = max(-8., land(X[i, j], Z[i, j]) if land else site.land(X[i, j], Z[i, j])[0])
    over = H - G
    # A corner just outside goes under the ground instead of hanging in the air.
    Y = np.where(over > 0, H, np.minimum(H, G - under))
    Y = np.maximum(Y, G - 5)
    at, F = lambda i, j: i * nz + j, {'rock': [], 'turf': []}
    for i in range(nx - 1):
        for j in range(nz - 1):
            if over[i:i + 2, j:j + 2].max() <= 0:
                continue
            a, b, c, d = at(i, j), at(i, j + 1), at(i + 1, j + 1), at(i + 1, j)
            two = [(a, b, c), (a, c, d)] if abs(Y[i, j] - Y[i + 1, j + 1]) < abs(Y[i, j + 1] - Y[i + 1, j]) else [(a, b, d), (b, c, d)]
            for f in two:
                p = np.array([(X.flat[k], Y.flat[k], Z.flat[k]) for k in f])
                if clear and clear(p):
                    continue
                n = np.cross(p[1] - p[0], p[2] - p[0])
                m = p.mean(0)
                F['turf' if turf and turf(m[0], m[2], n[1] / np.linalg.norm(n), m[1]) else 'rock'].append(f)
    # A patch of grass a few faces wide, alone in the rock, reads as a stray triangle and not as grass.
    own = {}
    for f in F['turf']:
        for k in f:
            own.setdefault(k, []).append(f)
    seen, keep = set(), []
    for f in F['turf']:
        if f in seen:
            continue
        patch, todo = [], [f]
        seen.add(f)
        while todo:
            q = todo.pop()
            patch.append(q)
            for k in q:
                for g in own[k]:
                    if g not in seen:
                        seen.add(g)
                        todo.append(g)
        (keep if len(patch) > 7 else F['rock']).extend(patch)
    F['turf'] = keep
    P = np.c_[X.ravel(), Y.ravel(), Z.ravel()]
    with site.only(levels):
        for name, faces in F.items():
            if faces:
                site.mesh(surface if name == 'rock' else 'turf', P, faces, crease=28 if name == 'rock' else 60)


def teeth(site, surface, line, y, thick, height=1.8, width=4.2, gap=4.2, closed=False):
    """Battlements for the middle and far levels: few and large, each a block whose corners are shared, for the outline alone."""
    s = LineString(list(line) + ([line[0]] if closed else []))
    count = max(1, round(s.length / (width + gap)))
    P, F = [], []
    for i in range(count):
        a, b = (np.array(s.interpolate(s.length * (i + e) / count).coords[0]) for e in (.25, .75))
        d = b - a
        if np.hypot(*d) < .5:
            continue
        n = np.array([-d[1], d[0]]) / np.hypot(*d) * thick / 2
        k = len(P)
        for up in (0, height):
            P += [(q[0], (y(*q) if callable(y) else y) + up, q[1]) for q in (a - n, b - n, b + n, a + n)]
        F += [(k + j, k + j + 4, k + (j + 1) % 4 + 4, k + (j + 1) % 4) for j in range(4)] + [(k + 4, k + 7, k + 6, k + 5)]
    with site.only(AWAY):
        site.mesh(surface, P, F, np.zeros((len(F) * 2, 3, 2)), crease=100)


def range_of(site, outline, base, eaves, rise, wall='granite', roof='slate', stacks=0, hip=0., rows=(), lit=(), pitch=3.7, deep=None, seed=0, white=False):
    """A pitched building on its mapped outline: `rows` are the heights of its windows above the sea, `lit` the shares of each
    row with a light in. Chimney stacks stand along the ridge."""
    centre, (l, w), turn = seat(outline)
    w = deep or w
    r = np.random.default_rng(seed + 7)
    rect = [place(centre, turn, u, v) for u, v in ((-l / 2, -w / 2), (l / 2, -w / 2), (l / 2, w / 2), (-l / 2, w / 2))]
    site.walls(wall, rect, base, eaves)
    site.gable(roof, wall, centre, (l, w), turn, eaves, rise, .15, hip)
    was, site.levels = site.levels, MOST
    for k in range(stacks):
        u = (-.5 + (k + .5) / stacks) * l * (1 if hip == 0 else 1 - 2 * hip / l) if stacks > 1 else 0
        if hip == 0 and stacks > 1:
            u = (-.5 + k / (stacks - 1)) * (l - 1.1)
        x, z = place(centre, turn, u, 0)
        site.box(wall, (x, eaves + rise + .4, z), (1.0, 3.4, 2.2), turn, bottom=False)
        with site.only(NEAR):
            site.box('tile', (x, eaves + rise + 2.4, z), (.32, .7, 1.7), turn, bottom=False)
    site.levels = was
    count = max(1, round((l - 1.6) / pitch))
    for y, share in zip(rows, lit):
        for e in (-1, 1):
            f = place((0, 0), turn, 0, e)
            for k in range(count):
                u = (-.5 + (k + .5) / count) * (l - 1.2)
                on = r.random() < share
                p = place(centre, turn, u, e * w / 2)
                with site.only(MOST if on else NEAR):
                    site.window((p[0], y, p[1]), f, (1.0, 1.5), lit=r.uniform(60, 130) if on else 0, surround='white' if white else 'coping')
    return centre, (l, w), turn


def strip(site, surface, path, low, high, crease=35, given=None):
    """A band along a line between two (offset, height) edges; either may be a function of the distance along. An offset is to the
    right of the way the line runs, seen from above with x to the right and z down. The band faces the side it is seen from when
    `high` lies to the left of or above `low`. `given` is the distance along at each point and the way to its right, where the
    line is part of a longer one."""
    p = np.array(path, float)
    n, run = len(p), np.r_[0, np.cumsum(np.hypot(*np.diff(p, axis=0).T))]
    side = []
    for i in range(n):
        d = p[min(n - 1, i + 1)] - p[max(0, i - 1)]
        side.append(np.array([-d[1], d[0]]) / np.hypot(*d))
    if given:
        run, side = given
    val = lambda f, s: f(s) if callable(f) else f
    P, F, U = [], [], []
    for (o, y) in (low, high):
        for i in range(n):
            q = p[i] + side[i] * val(o, run[i])
            P.append((q[0], val(y, run[i]), q[1]))
    wide = [math.dist(P[i], P[n + i]) for i in range(n)]
    flat = all(abs(P[i][1] - P[n + i][1]) < .35 * wide[i] for i in range(n))
    for i in range(n - 1):
        F.append((i, i + 1, n + i + 1, n + i))
        v = [0, wide[i], wide[i + 1], 0] if flat else [P[i][1], P[n + i][1], P[n + i + 1][1], P[i + 1][1]]
        h = [run[i], run[i], run[i + 1], run[i + 1]]
        c = [(-h[k], v[k]) for k in range(4)]
        U += [[c[0], c[3], c[2]], [c[0], c[2], c[1]]]
    return site.mesh(surface, P, F, U, crease)


def plain_wall(site, surface, ring, y0, y1, thick, coping=None, batter=0., cuts=(1.,), outer=True):
    """A closed wall for the middle and far levels: outer face, top and inner face, with nothing between but the `cuts` of the
    outer one. y0 and y1 may be functions of x and z. Without `outer` only the top and the inner face are laid, as for a bank
    behind another wall."""
    p = clockwise(ring)
    n, t = len(p), thick / 2
    low, high = (f if callable(f) else (lambda x, z, v=f: v) for f in (y0, y1))
    a, b = [low(*q) for q in p], [high(*q) for q in p]
    rows = [(offset_loop(p, t + batter), a)] + [(offset_loop(p, t + batter * (1 - k)), [u + (v - u) * k for u, v in zip(a, b)]) for k in cuts] + [(offset_loop(p, -t), b), (offset_loop(p, -t), a)]
    P = [(x, y, z) for q, ys in rows for (x, z), y in zip(q, ys)]
    for name, picks in ((surface, [k for k in range(0 if outer else len(cuts), len(rows) - 1) if k != len(cuts)]), (coping or surface, [len(cuts)])):
        site.mesh(name, P, [(k * n + i, k * n + n + i, k * n + n + (i + 1) % n, k * n + (i + 1) % n) for k in picks for i in range(n)])


def floor(site, surface, outline, y, step=14.):
    """A level floor inside walls, cut into squares: laid in one piece it would take the shade of the wall's foot all over."""
    whole, P, F = outline if hasattr(outline, 'bounds') else Polygon(outline), [], []
    whole = whole.buffer(0)
    x0, z0, x1, z1 = whole.bounds
    for x in np.arange(x0, x1, step):
        for z in np.arange(z0, z1, step):
            cut = whole.intersection(box(x, z, x + step, z + step))
            for g in getattr(cut, 'geoms', [cut]):
                if g.geom_type == 'Polygon' and g.area > .3:
                    p = clockwise([tuple(q) for q in g.exterior.coords])
                    F += [tuple(len(P) + k for k in t) for t in triangulate(p)]
                    P += [(a, y, b) for a, b in p]
    return site.mesh(surface, P, F)


def away(parts):
    """Keeps parts just made for the near level alone, and gives what they had for the far level to the middle one too."""
    for p in parts:
        p['levels'] = AWAY if p['levels'] == FAR else NEAR


def thrift(site):
    """Corners are shared only where the places on their surface agree. Rock, grass, metal and glass are not laid in courses, so
    theirs can be the plan's own or none at all, which halves what those shapes weigh."""
    for p in site.parts:
        name = NAMES[p['kind']]
        if name in ('rock', 'metal', 'glass', 'dark', 'lantern'):
            p['uv'] = np.zeros((len(p['T']), 3, 2))
        elif name == 'turf':
            p['uv'] = np.round(p['P'][p['T']][..., [0, 2]] * 2) / 2
        # Whole steps of a few centimetres pack far smaller; walls keep their places, or their corners would no longer agree.
        if name in ('rock', 'turf'):
            p['P'] = np.round(p['P'] * 25) / 25
        # Darker rock than the bare kind, and the green of the ground round about.
        if name == 'rock':
            p['crease'], p['tint'] = 44, (.56, .55, .53)
        if name == 'turf':
            p['tint'] = (.15, .145, .062)
    return site
