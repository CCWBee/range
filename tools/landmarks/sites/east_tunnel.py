"""The two mouths of the road tunnel under Fort Regent: a granite wall across the head of a cutting, a concrete arch in it, the
cutting's two sides, and as much of the lit bore as can be looked into. Where they stand is in tools/regent_tunnel.py."""
import json
import math

import numpy as np

import regent_tunnel as tunnel
from landmarks.ground import ROOT
from landmarks.kit import ALL, FAR, MOST, NEAR, Site

SIDE = 'east'
STONE, CONCRETE, COPING = ('rubble', (.40, .345, .295)), ('concrete', (.36, .345, .32)), ('concrete', (.42, .405, .375))
PANEL, VAULT, ROAD, KERB = ('render', (.50, .46, .38)), ('concrete', (.27, .255, .225)), ('metal', (.045, .046, .049)), ('concrete', (.30, .29, .27))
SODIUM = (1., .66, .32)
HALF, SPRING, CROWN, DEEP = tunnel.HALF, 3.7, tunnel.CROWN, tunnel.DEEP
EDGE = [HALF * math.sin(k * math.pi / 12) for k in range(-6, 7)]        # across the mouth, closer together where the arch turns down
arch = lambda s: SPRING + (CROWN - SPRING) * math.sqrt(max(0., 1 - (s / HALF) ** 2))


def hill():
    """The height of the hill at the edge of the cuttings, read from the pieces the ground is drawn in there."""
    p = json.loads((ROOT / 'rebuild/picture/land/index.json').read_text('utf8'))['6_32_24'][2]
    at, tri = np.array(p['at']).reshape(-1, 3) * (312.5, 312.5, 1) + (3000, -6500, -tunnel.SEA), np.array(p['tri']).reshape(-1, 3)[p['floor']:]
    A, B, C = (at[tri[:, k]] for k in range(3))

    def height(x, z):
        v0, v1, v2 = (B - A)[:, :2], (C - A)[:, :2], np.array([x, z]) - A[:, :2]
        d = v0[:, 0] * v1[:, 1] - v0[:, 1] * v1[:, 0]
        u, v = (v2[:, 0] * v1[:, 1] - v2[:, 1] * v1[:, 0]) / d, (v0[:, 0] * v2[:, 1] - v0[:, 1] * v2[:, 0]) / d
        k = int(np.argmax(np.minimum(np.minimum(u, v), 1 - u - v)))
        assert min(u[k], v[k], 1 - u[k] - v[k]) > -.05, 'off the pieces'
        return float(A[k, 2] + u[k] * (B - A)[k, 2] + v[k] * (C - A)[k, 2])
    return height


def mouth(name, end, height):
    face, e = tunnel.FACES[end], -1 if end == 0 else 1
    x, z = tunnel.at(face, 0)
    s = Site(name, (float(x), float(z)), near=420, middle=2600)
    s.buried = False
    quad = tunnel.SLOTS[end]
    # Each side from its foot at the open end up to the face, the one on the left as one drives in and the other.
    sides = [(np.array(quad[a]), np.array(quad[b])) for a, b in ((0, 1), (3, 2))]
    road = lambda o: float(tunnel.level(face + e * o))
    top = lambda o, w: height(*tunnel.at(face + e * o, w))

    def at(o, w, y):
        """`o` out from the face, `w` across, `y` above the sea."""
        a, b = tunnel.at(face + e * o, w)
        return float(a - s.x), float(y), float(b - s.z)

    def skin(surface, rows, look, crease=40, glow=0.):
        """Faces between rows of points, turned to be seen from `look` (out, across, up)."""
        P, n = [q for r in rows for q in r], len(rows[0])
        F = [(k * n + i, k * n + i + 1, k * n + n + i + 1, k * n + n + i) for k in range(len(rows) - 1) for i in range(n - 1)]
        w = np.array(at(*look)) - at(0, 0, 0)
        total = sum(np.cross(np.subtract(P[f[1]], P[f[0]]), np.subtract(P[f[2]], P[f[0]])) + np.cross(np.subtract(P[f[2]], P[f[0]]), np.subtract(P[f[3]], P[f[0]])) for f in F)
        return s.mesh(surface, P, F if total @ w > 0 else [f[::-1] for f in F], crease=crease, glow=glow)

    # ---- the wall across the head of the cutting: it holds the street over the tunnel up, so its top follows that street.
    wide = 5.
    brow = {w: top(-.05, w) + 1.1 for w in (-wide, -HALF, 0., HALF, wide)}
    ledge = lambda w: float(np.interp(w, sorted(brow), [brow[k] for k in sorted(brow)]))
    low = road(0)
    with s.only(ALL):
        for a, b in ((-wide - .7, -HALF), (HALF, wide + .7)):
            up = [low - .6, low + SPRING] + list(np.linspace(low + CROWN + .9, 0, 2)[:1])
            rows = [[at(0, w, y) for w in (a, b)] for y in up]
            tops = [ledge(np.clip(w, -wide, wide)) for w in (a, b)]
            rows += [[at(0, w, up[-1] + (t - up[-1]) * k) for w, t in zip((a, b), tops)] for k in (.35, .7, 1.)]
            skin(STONE, rows, (1, 0, 0))
        rows = [[at(0, w, low + arch(w)) for w in EDGE]] + [[at(0, w, max(low + CROWN + .9, low + CROWN + .9 + (ledge(w) - low - CROWN - .9) * k)) for w in EDGE] for k in (0., .35, .7, 1.)]
        skin(STONE, rows, (1, 0, 0))
    # A dressed band of concrete round the arch, and a flat coping that stands out over the wall.
    ring = [(HALF, -.6), (HALF, SPRING)] + [(w, arch(w)) for w in EDGE[::-1][1:-1]] + [(-HALF, SPRING), (-HALF, -.6)]
    out = [(HALF + .75, -.6), (HALF + .75, SPRING)] + [(w * 1.19, arch(w) + .75 * (1 - .15 * abs(w) / HALF)) for w in EDGE[::-1][1:-1]] + [(-HALF - .75, SPRING), (-HALF - .75, -.6)]
    with s.only(ALL):
        skin(CONCRETE, [[at(.28, w, low + y) for w, y in ring], [at(.28, w, low + y) for w, y in out]], (1, 0, 0))
    with s.only(MOST):
        skin(CONCRETE, [[at(.28, w, low + y) for w, y in out], [at(0, w, low + y) for w, y in out]], (0, 0, 1), 20)
    line = [-wide - .7, -HALF, 0., HALF, wide + .7]
    lip = [ledge(np.clip(w, -wide, wide)) for w in line]
    section = [(.32, -.45), (.32, .12), (-1.0, .12), (-1.0, -1.6)]
    for (o0, y0), (o1, y1), look in zip(section, section[1:], ((1, 0, 0), (0, 0, 1), (-1, 0, 0))):
        with s.only(ALL if look[2] else MOST):
            skin(COPING, [[at(o0, w, h + y0) for w, h in zip(line, lip)], [at(o1, w, h + y1) for w, h in zip(line, lip)]], look)

    # ---- the sides of the cutting, which come down with the bank behind them until it meets the road.
    for (foot, head), hand in zip(sides, (-1 if quad[0][1] < 0 else 1, -1 if quad[3][1] < 0 else 1)):
        a, b = (np.array([abs(p[0] - face), p[1]]) for p in (foot, head))
        n = np.array([b[1] - a[1], a[0] - b[0]]) / np.hypot(*(b - a))
        n = n if n[1] * hand > 0 else -n                                   # away from the road
        for levels, T in ((NEAR, np.linspace(0, 1, 13)), ('mf', np.array([0, .27, .54, .8, .94, 1]))):
            line = [a + (b - a) * t for t in T]
            base = [road(o) for o, _ in line]
            tops = [max(top(*(p + n * .1)) + .9, y + .9) for p, y in zip(line, base)]
            put = lambda k, y: [at(*(p + n * k), v) for p, v in zip(line, y)]
            with s.only(levels):
                skin(STONE, [put(-.34, [y - .6 for y in base])] + [put(-.34 + .26 * k, [y + (t - y) * k for y, t in zip(base, tops)]) for k in (.0, .3, .65, 1.)], (0, -hand, 0))
                skin(COPING, [put(-.16, tops), put(-.16, [t + .3 for t in tops])], (0, -hand, 0))
                skin(COPING, [put(-.16, [t + .3 for t in tops]), put(.75, [t + .3 for t in tops])], (0, 0, 1))
                skin(STONE, [put(.75, [t + .3 for t in tops]), put(.75, [t - 1.8 for t in tops])], (0, hand, 0))
                # The end that is seen from the road.
                q = [at(*(line[0] + n * k), v) for k, v in ((-.34, base[0] - .6), (.75, base[0] - .6), (.75, tops[0] + .3), (-.16, tops[0] + .3))]
                skin(STONE, [q[:2], q[3:1:-1]], (1, 0, 0))
        # A footway along its foot.
        T = np.linspace(0, 1, 5)
        line = [a + (b - a) * t for t in T]
        with s.only(MOST):
            inner, back = [p - n * 1.25 for p in line], line
            skin(KERB, [[at(*p, road(max(0, p[0])) + .16) for p in inner], [at(*p, road(max(0, p[0])) + .16) for p in back]], (0, 0, 1))
            skin(KERB, [[at(*p, road(max(0, p[0])) - .1) for p in inner], [at(*p, road(max(0, p[0])) + .16) for p in inner]], (0, -hand, 0))

    # The lamps hang close under the vault, so on every level it has to turn finely enough not to come down past them.
    # ---- the bore: a pale lining, a darker vault, the road, a raised footway with its rail on each hand, and lamps along both sides of the vault.
    along = np.linspace(0, -DEEP, 8)
    for levels, cut in ((NEAR, along), ('mf', along[[0, 1, 2, 4, 7]])):
        with s.only(levels):
            for hand in (-1, 1):
                skin(PANEL, [[at(o, hand * HALF, road(o) + y) for o in cut] for y in (0., .3, 1.5, SPRING)], (0, -hand, 0))
            skin(VAULT, [[at(o, w, road(o) + arch(w)) for o in cut] for w in EDGE], (0, 0, -1), 60)
            skin(ROAD, [[at(o, w, road(o) + .03) for o in np.r_[.3, cut]] for w in (-HALF, 0., HALF)], (0, 0, 1))
            for hand in (-1, 1):
                skin(KERB, [[at(o, hand * w, road(o) + .2) for o in cut] for w in (HALF - .75, HALF)], (0, 0, 1))
                skin(KERB, [[at(o, hand * (HALF - .75), road(o) + y) for o in cut] for y in (0, .2)], (0, -hand, 0))
    # Past where the lamps are drawn there is only the dark.
    skin('dark', [[at(-DEEP, w, road(-DEEP) - .3) for w in EDGE], [at(-DEEP, w, road(-DEEP) + arch(w)) for w in EDGE]], (1, 0, 0))
    for k, o in enumerate(np.arange(-1.6, -DEEP + 2, -3.1)):
        for hand in (-1, 1):
            w, dim = hand * 2.45, max(.12, 1 - k * .115)
            y = road(o) + arch(w) - .12
            with s.only(ALL if k % 2 == 0 else MOST):
                skin(('lantern', SODIUM), [[at(o + d, w + a, y) for d in (.7, -.7)] for a in (-.14, .14)], (0, 0, -1), glow=.62 * dim)
                skin(('lantern', SODIUM), [[at(o + .7, w + a, y + h) for a in (-.14, .14)] for h in (0, .1)], (1, 0, 0), glow=.62 * dim)
            if k % 2 == 0:
                s.flood(at(o, w, y - .15), at(o - .6, 0, road(o)), 150 * dim, 88)
    with s.only(NEAR):
        for hand in (-1, 1):
            w = hand * (HALF - .72)
            for o0, o1 in zip(along, along[1:]):
                s.rod('metal_grey', at(o0, w, road(o0) + 1.2), at(o1, w, road(o1) + 1.2), .035, sides=3)
                s.rod('metal_grey', at(o0, w, road(o0) + .2), at(o0, w, road(o0) + 1.2), .035, sides=3)
    # A lamp over the arch, which is what is seen of the mouth from far off, and its light down the wall.
    y = low + CROWN + 1.6
    with s.only(MOST):
        for w in (-1.9, 1.9):
            skin(('lantern', SODIUM), [[at(.5, w + a, y + h) for a in (-.3, .3)] for h in (-.12, .12)], (1, 0, 0), glow=.7)
            s.rod('metal_dark', at(0, w, y + .15), at(.62, w, y + .15), .09, sides=4)
    for w in (-1.9, 1.9):
        s.flood(at(3.2, w, y + 1.5), at(-.4, w * .9, low), 190, 80)
    s.lamp(at(.6, 0, y), 70, SODIUM)
    far = max(o for o, _ in ((abs(t - face), w) for t, w in quad))
    for o in np.arange(0, 60 if end == 0 else 40, 6.):
        c = at(o, 0 if o < far else .6 * (1 if end == 0 else -1), 0)
        s.leave_bare(c[0], c[2], 9)
    s.sources += ['OpenStreetMap: the tunnel 112342623 and the roads that meet it', 'Two written accounts of its opening in 1970: a single bore 253 m long, almost 9 m wide and 7 m high, lined with concrete, a lane each way, a fenced footway along each wall']
    s.estimates += ['The look of the mouth: no photograph of it that says where it was taken was found, so the granite wall, the concrete arch and the lamps are a plain tunnel of its time', 'The height of the road, the length of the cutting and how high its sides stand']
    return s


def build():
    height = hill()
    return [mouth('Fort Regent tunnel, harbour end', 0, height), mouth('Fort Regent tunnel, Green Street end', 1, height)]
