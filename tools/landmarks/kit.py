"""What every landmark is built from: a Site to add shapes to, the surfaces the page knows, and the baking of its corners.

Plan positions are the game's own x and z less the site's centre, in metres (x south, z west; plan distances are .85 of
the real ones, so pass real plan sizes through `plan()` where no mapped outline gives them). Heights are true metres above
the page's sea. Outlines may run either way round. See README.md.
"""
import functools
import json
import math
from contextlib import contextmanager

import numpy as np
from numba import njit, prange, set_num_threads
from shapely.geometry import LineString, Point, Polygon
from shapely import contains_xy, prepare

from shapes import clockwise, fan, offset_loop, triangulate
from . import ground
from .ground import ROOT

SEA, SCALE = -82.6, .85
set_num_threads(4)

# How the page draws a corner. The numbers are the shader's own (rebuild/picture/landmarks.js); the list is whole, so a new
# colour is a tint and never a new kind.
KINDS = {k: i for i, k in enumerate(['ashlar', 'rubble', 'rock', 'render', 'concrete', 'slate', 'tile', 'metal', 'paving', 'turf', 'timber', 'glass', 'dark', 'room', 'lantern'])}
# Ready pairs of kind and linear colour. Any (kind, (r, g, b)) will do in their place.
SURFACES = {
    'granite': ('ashlar', (.46, .40, .35)), 'granite_pink': ('ashlar', (.50, .385, .32)), 'granite_grey': ('ashlar', (.40, .385, .37)), 'coping': ('ashlar', (.54, .49, .44)),
    'rubble': ('rubble', (.42, .365, .32)), 'rubble_pink': ('rubble', (.47, .355, .30)), 'rock': ('rock', (1., 1., 1.)),
    'white': ('render', (.74, .74, .71)), 'cream': ('render', (.55, .49, .37)), 'red': ('render', (.42, .055, .04)), 'black': ('render', (.03, .03, .032)),
    'concrete': ('concrete', (.32, .31, .29)), 'concrete_dark': ('concrete', (.17, .165, .155)), 'slate': ('slate', (.060, .064, .074)), 'tile': ('tile', (.20, .075, .045)), 'lead': ('metal', (.16, .165, .175)),
    'metal_white': ('metal', (.62, .63, .62)), 'metal_grey': ('metal', (.30, .31, .32)), 'metal_dark': ('metal', (.05, .052, .055)),
    'paving': ('paving', (.19, .18, .165)), 'turf': ('turf', (.085, .080, .035)), 'timber': ('timber', (.10, .075, .05)),
    'glass': ('glass', (.05, .06, .07)), 'dark': ('dark', (.012, .012, .013)), 'lantern': ('lantern', (1., .82, .55)),
}
NEAR, MOST, ALL, FAR = 'n', 'nm', 'nmf', 'f'   # which levels a shape is in: close to, middle, far. A phone has the last two
WARM = (1., .62, .30)


def plan(real):
    """A real plan distance as the game draws it."""
    return real * SCALE


@functools.lru_cache(1)
def mapped():
    """Every mapped shape kept in the project, by its map id: points in the game's frame. The castles are there by name too."""
    out = {}
    for name in ('settlement', 'map_refinement', 'east_coast_geometry'):
        d = json.loads((ROOT / f'assets/{name}.json').read_text('utf8'))
        for f in (d['features'] if isinstance(d, dict) else d):
            out[int(f['id'])] = np.array(f['points'], float)
    for f in json.loads((ROOT / 'assets/airport_geometry.json').read_text('utf8'))['buildings']:
        out.setdefault(int(f['id']), np.array(f['points'], float))
    for f in json.loads((ROOT / 'assets/landmarks.json').read_text('utf8')):
        if f['tags'].get('historic') == 'castle' and 'points' in f:
            out[f['name']] = np.array(f['points'], float)
    return out


@functools.lru_cache(1)
def houses():
    """Centres of the ordinary buildings the town draws."""
    head = json.loads((ROOT / 'rebuild/picture/data/town.json').read_text('utf8'))['houses']
    import gzip
    raw = gzip.decompress((ROOT / 'rebuild/picture/data/town.bin.gz').read_bytes())
    return np.frombuffer(raw, '<f4', math.prod(head['shape']), head['at']).reshape(head['shape'])[:, :2]


def courses(h, most=3.5):
    """Where to cut a wall of this height, from 0 to 1, so that the shade at its foot and under its coping stays there: light
    is held at the corners, and on a wall of one piece it would run from top to bottom."""
    if h < 4:
        return [0., 1.]
    n = math.ceil((h - 1) / most)
    return [k / n * (h - 1) / h for k in range(n + 1)] + [1.]


class Site:
    """One landmark. `at` is a map id, a list of them, or a point (x, z) in the game's frame."""

    def __init__(self, name, at, near=None, middle=None, far=16000):
        self.name, self.reach = name, [near, middle, far]
        self.ids = [at] if isinstance(at, (int, str)) else list(at) if isinstance(at, list) else []
        if self.ids:
            shapes = [mapped()[i] for i in self.ids]
            corners = np.vstack(shapes)
            c = (corners.min(0) + corners.max(0)) / 2
        else:
            c = np.array(at, float)
        self.x, self.z = float(c[0]), float(c[1])
        self.parts, self.lamps, self.floods, self.cleared, self.bare, self.removes, self.sources, self.estimates = [], [], [], [], [], [], [], []
        self.levels = ALL
        self.buried = True                                  # whether what lies under the ground takes its light from where it comes out

    # ---- where it stands
    def outline(self, i, simplify=.3):
        """A mapped shape in the site's own plan coordinates, closed and clockwise as shapes.py has it."""
        p = Polygon(mapped()[i] - (self.x, self.z)).simplify(simplify)
        return [tuple(map(float, q)) for q in clockwise(list(p.exterior.coords))]

    def line(self, i):
        """A mapped way that is not closed, in the site's own plan coordinates."""
        return [tuple(map(float, q)) for q in mapped()[i] - (self.x, self.z)]

    def land(self, x, z):
        """Lowest and highest of the ground there as desktop and phone draw it, above the sea; under water it is negative."""
        h = ground.both([(x + self.x, z + self.z)])[0] - SEA
        return float(h.min()), float(h.max())

    def foot(self, outline, sink=1.5):
        """Deep enough for walls on this outline to meet the ground on every level."""
        ring = LineString(list(outline) + [outline[0]])
        pts = [ring.interpolate(d).coords[0] for d in np.arange(0, ring.length, max(2., ring.length / 60))]
        return min(self.land(*p)[0] for p in pts) - sink

    def clear(self, outline, grow=1.):
        """Leaves out the ordinary buildings of the town whose middle lies in this outline."""
        p = Polygon(np.array(outline) + (self.x, self.z)).buffer(grow)
        got = [[round(float(a), 2), round(float(b), 2)] for a, b in houses() if p.contains(Point(a, b))]
        self.cleared += got
        return len(got)

    def leave_bare(self, x, z, radius):
        """No plants and no loose rocks here."""
        self.bare.append([round(x + self.x, 1), round(z + self.z, 1), round(radius, 1)])

    @contextmanager
    def only(self, levels):
        """Shapes added inside are drawn at these levels alone."""
        was, self.levels = self.levels, levels
        yield self
        self.levels = was

    # ---- shapes
    def mesh(self, surface, points, faces, uv=None, crease=35, glow=0.):
        """Any faces, wound anticlockwise as seen from outside. `uv` is one pair a corner of each triangle, in metres; left out,
        each face is laid flat in its own plane, with walls measured from the sea so that courses run level."""
        P, T = np.array(points, float), []
        for f in faces:
            T += fan(f)
        kind, tint = SURFACES[surface] if isinstance(surface, str) else surface
        self.parts.append(dict(P=P, T=np.array(T, int).reshape(-1, 3), uv=None if uv is None else np.array(uv, float), kind=KINDS[kind], tint=tint, crease=crease, levels=self.levels, glow=glow or float(kind == 'lantern')))
        return self.parts[-1]

    def walls(self, surface, outline, y0, y1, batter=0., crease=35):
        """The upright faces of a closed outline; `batter` draws the top in by so much."""
        p = clockwise(outline)
        q = clockwise(offset_loop(p, -batter)) if batter else p
        n, run = len(p), np.r_[0, np.cumsum([math.dist(p[i], p[(i + 1) % len(p)]) for i in range(len(p))])]
        cuts = courses(y1 - y0)
        P = [(x + (u - x) * k, y0 + (y1 - y0) * k, z + (v - z) * k) for k in cuts for (x, z), (u, v) in zip(p, q)]
        F, U = [], []
        for row in range(len(cuts) - 1):
            low, high = (y0 + (y1 - y0) * cuts[row + e] for e in (0, 1))
            for i in range(n):
                j, k = (i + 1) % n, row * n
                F.append((k + i, k + i + n, k + j + n, k + j))
                a, b = -run[i], -run[i + 1]
                U += [[(a, low), (a, high), (b, high)], [(a, low), (b, high), (b, low)]]
        return self.mesh(surface, P, F, U, crease)

    def lid(self, surface, outline, y, up=True):
        """A level face filling an outline."""
        p = clockwise(outline)
        T = triangulate(p)
        return self.mesh(surface, [(x, y, z) for x, z in p], T if up else [t[::-1] for t in T])

    def prism(self, surface, outline, y0, y1, top=None, batter=0.):
        """Walls and a flat top."""
        self.walls(surface, outline, y0, y1, batter)
        self.lid(top or surface, offset_loop(clockwise(outline), -batter) if batter else outline, y1)

    def curtain(self, surface, line, y0, y1, thick, closed=False, coping=None, batter=0.):
        """A wall of this thickness standing along a line, drawn on both faces and on top. y0 and y1 may be functions of x and z.
        `batter` widens the foot by so much on each side."""
        p = [np.array(q, float) for q in line]
        if closed and np.allclose(p[0], p[-1]):
            p.pop()
        n, side = len(p), []
        for i in range(n):
            a, b = p[i - 1] if closed or i else None, p[(i + 1) % n] if closed or i < n - 1 else None
            u = [np.array([w[1], -w[0]]) / np.hypot(*w) for w in ([p[i] - a] if a is not None else []) + ([b - p[i]] if b is not None else [])]
            w = u[0] + u[-1] if len(u) > 1 else u[0]
            w = w / np.hypot(*w) if np.hypot(*w) > .2 else u[0]
            side.append(w / max(.45, float(w @ u[0])))
        low, high = (f if callable(f) else (lambda x, z, v=f: v) for f in (y0, y1))
        t, run = thick / 2, np.r_[0, np.cumsum([math.dist(p[i], p[(i + 1) % n]) for i in range(n if closed else n - 1)])]
        cuts = courses(max(high(*q) - low(*q) for q in p))
        m, P = len(cuts), []
        for q, s in zip(p, side):
            a, b = low(*q), high(*q)
            out = [(t + batter * (1 - k), a + (b - a) * k) for k in cuts]
            for k, y in out + [(-k, y) for k, y in reversed(out)]:
                P.append((q[0] + s[0] * k, y, q[1] + s[1] * k))
        F, U, Ft = [], [], []
        for i in range(n if closed else n - 1):
            j, a, b = (i + 1) % n, -run[i], -run[i + 1]
            A, B = i * 2 * m, j * 2 * m
            for c, d, flip in [(k, k + 1, 1) for k in range(m - 1)] + [(k, k + 1, -1) for k in range(m, 2 * m - 1)]:
                F.append((A + c, A + d, B + d, B + c))
                h = [P[v][1] for v in F[-1]]
                U += [[(a * flip, h[0]), (a * flip, h[1]), (b * flip, h[2])], [(a * flip, h[0]), (b * flip, h[2]), (b * flip, h[3])]]
            Ft.append((A + m - 1, A + m, B + m, B + m - 1))
        self.mesh(surface, P, F, U)
        self.mesh(coping or surface, P, Ft)
        if not closed:
            self.mesh(surface, P, [tuple(reversed(range(2 * m)))] + [tuple((n - 1) * 2 * m + k for k in range(2 * m))])

    def merlons(self, surface, line, y, thick, height=.9, width=1.4, gap=.8, closed=False):
        """A row of teeth along the top of a wall."""
        s = LineString(list(line) + ([line[0]] if closed else []))
        count = max(1, round(s.length / (width + gap)))
        step = s.length / count
        for i in range(count):
            a, b = (np.array(s.interpolate(step * i + (step + e * width) / 2).coords[0]) for e in (-1, 1))
            c, d = (a + b) / 2, b - a
            w = float(np.hypot(*d))
            if w > .2:
                self.box(surface, (c[0], (y(*c) if callable(y) else y) + height / 2, c[1]), (w, height, thick), math.degrees(math.atan2(d[1], d[0])), bottom=False)

    def box(self, surface, centre, size, turn=0., bottom=True):
        """A block: size is (along, up, across), turned by degrees from x towards z."""
        (cx, cy, cz), (l, h, w), a = centre, size, math.radians(turn)
        c, s = math.cos(a), math.sin(a)
        p = [(cx + u * c - v * s, cz + u * s + v * c) for u, v in ((-l / 2, -w / 2), (l / 2, -w / 2), (l / 2, w / 2), (-l / 2, w / 2))]
        P = [(x, cy + e * h / 2, z) for e in (-1, 1) for x, z in p]
        F = [(i, i + 4, (i + 1) % 4 + 4, (i + 1) % 4) for i in range(4)] + [(4, 7, 6, 5)] + ([(0, 1, 2, 3)] if bottom else [])
        return self.mesh(surface, P, F)

    def revolve(self, surface, centre, profile, sides=32, start=0., sweep=360., cap=True, crease=35):
        """A round shape: `profile` is (radius, height) from the foot up, round (x, z). `cap` closes the top level."""
        (cx, cz), a0, da = centre, math.radians(start), math.radians(sweep) / sides
        cut = [profile[0]]
        for (r, y), (q, v) in zip(profile, profile[1:]):
            cut += [(r + (q - r) * k, y + (v - y) * k) for k in (courses(v - y) if v > y else [0., 1.])[1:]]
        profile = cut
        big, P, F, U = max(r for r, _ in profile), [], [], []
        for r, y in profile:
            P += [(cx + r * math.cos(a0 + da * i), y, cz + r * math.sin(a0 + da * i)) for i in range(sides + 1)]
        # Along the profile, so that a level step still has some width to lay a surface on.
        up = [profile[0][1]]
        for (r, y), (q, v) in zip(profile, profile[1:]):
            up.append(up[-1] + (v - y if abs(v - y) > .3 * abs(q - r) else math.hypot(q - r, v - y)))
        for k in range(len(profile) - 1):
            for i in range(sides):
                a, b, c, d = k * (sides + 1) + i, (k + 1) * (sides + 1) + i, (k + 1) * (sides + 1) + i + 1, k * (sides + 1) + i + 1
                u, v = -i * da * big, -(i + 1) * da * big
                F.append((a, b, c, d))
                U += [[(u, up[k]), (u, up[k + 1]), (v, up[k + 1])], [(u, up[k]), (v, up[k + 1]), (v, up[k])]]
        self.mesh(surface, P, F, U, crease)
        r, y = profile[-1]
        if cap and r > .01 and sweep >= 360:
            self.mesh(surface, [(cx + r * math.cos(-da * i), y, cz + r * math.sin(-da * i)) for i in range(sides)], [tuple(range(sides))])

    def rod(self, surface, a, b, radius, end=None, sides=6):
        """A round bar from a to b."""
        a, b = np.array(a, float), np.array(b, float)
        t = (b - a) / np.linalg.norm(b - a)
        u = np.cross(t, [0, 1, 0] if abs(t[1]) < .9 else [1, 0, 0])
        u /= np.linalg.norm(u)
        v = np.cross(t, u)
        P = [p + r * (u * math.cos(k * math.tau / sides) + v * math.sin(k * math.tau / sides)) for p, r in ((a, radius), (b, radius if end is None else end)) for k in range(sides)]
        return self.mesh(surface, P, [(i, (i + 1) % sides, (i + 1) % sides + sides, i + sides) for i in range(sides)] + [tuple(range(sides, 2 * sides))], crease=70)

    def gable(self, surface, wall, centre, size, turn, y, rise, lap=.3, hip=0.):
        """A pitched roof over a box: size is (along the ridge, across). `hip` draws the ridge in at both ends; without it the
        ends are filled with the surface `wall`."""
        (cx, cz), (l, w), a = centre, size, math.radians(turn)
        c, s = math.cos(a), math.sin(a)

        def at(u, v, h):
            return (cx + u * c - v * s, h, cz + u * s + v * c)
        L, W, d = l / 2 + lap, w / 2 + lap, lap * rise / (w / 2)
        R = l / 2 - hip if hip else L
        P = [at(-L, -W, y - d), at(L, -W, y - d), at(L, W, y - d), at(-L, W, y - d), at(-R, 0, y + rise), at(R, 0, y + rise)]
        self.mesh(surface, P, [(0, 4, 5, 1), (2, 5, 4, 3)] + ([(3, 4, 0), (1, 5, 2)] if hip else []))
        if not hip:
            for e in (-1, 1):
                q = [at(e * l / 2, -w / 2, y), at(e * l / 2, w / 2, y), at(e * l / 2, 0, y + rise)]
                self.mesh(wall, q, [(0, 1, 2) if e < 0 else (0, 2, 1)])

    def pane(self, surface, at, facing, size, proud=.04, glow=0.):
        """A flat rectangle on a wall. `at` is its middle on the wall's face and `facing` the way the wall looks, as (x, z)."""
        n = np.array([facing[0], facing[1]], float)
        n /= np.hypot(*n)
        t, (w, h) = np.array([n[1], -n[0]]), size
        c = np.array([at[0], at[2]]) + n * proud
        P = [(c[0] + t[0] * u, at[1] + v, c[1] + t[1] * u) for u, v in ((-w / 2, -h / 2), (w / 2, -h / 2), (w / 2, h / 2), (-w / 2, h / 2))]
        part = self.mesh(surface, P, [(0, 1, 2, 3)], glow=glow)
        part['thin'] = True                                # it throws no shade on the wall it lies on
        return part

    def window(self, at, facing, size=(1., 1.4), lit=0., colour=WARM, surround=None):
        """A window, dark or lit. `lit` is in candela, about 100 for a room: from far off it is drawn as a point of that strength."""
        if surround:
            with self.only(NEAR):
                self.pane(surround, at, facing, (size[0] + .4, size[1] + .4), .03)
        self.pane(('room', colour) if lit else 'glass', at, facing, size, .07, glow=min(1., .25 + lit / 300) if lit else 0.)
        if lit:
            n = np.array(facing, float) / np.hypot(*facing)
            self.lamp((at[0] + n[0] * .4, at[1], at[2] + n[1] * .4), lit, colour)

    def lamp(self, at, candela, colour=WARM):
        """A small light, drawn as a point past half a kilometre. Give it a `lantern` shape to be seen by close to."""
        self.lamps.append([round(at[0] + self.x, 2), round(at[1] + SEA, 2), round(at[2] + self.z, 2), round(candela, 1), *(round(c, 3) for c in colour)])

    def flood(self, at, towards, candela, spread=50.):
        """A floodlight on the building itself: its light is baked on the site's corners, with the site's own shade."""
        d = np.array(towards, float) - at
        self.floods.append((np.array(at, float), d / np.linalg.norm(d), candela, math.cos(math.radians(spread))))

    def rock(self, outline, top, slope=1.3, foot=-5., step=2.5, rough=1., seed=1, surface='rock'):
        """Bare rock rising inside an outline to `top` (a number, or a function of x and z), as steep at its edges as `slope`,
        and running on down outside the outline to `foot`. Keep it to the footing the landmark needs,
        above all in the sandy bays: the shore round it is the ground's."""
        p, lift = Polygon(outline), top if callable(top) else (lambda x, z: top)
        q = p.buffer((abs(foot) + 2) / slope)
        x0, z0, x1, z1 = q.bounds
        nx, nz = int((x1 - x0) / step) + 2, int((z1 - z0) / step) + 2
        X, Z = np.meshgrid(x0 + np.arange(nx) * step, z0 + np.arange(nz) * step, indexing='ij')
        r = np.random.default_rng(seed)
        X, Z = X + r.uniform(-.3, .3, X.shape) * step, Z + r.uniform(-.3, .3, X.shape) * step
        prepare(p)
        inside = contains_xy(p, X, Z)
        edge = np.array([p.exterior.distance(Point(a, b)) for a, b in zip(X.ravel(), Z.ravel())]).reshape(X.shape)
        # Knuckles of rock at three sizes, squared off as jointed granite is.
        bump = sum(a * _ridges(X / w, Z / w, seed + k) for k, (w, a) in enumerate(((14., 1.7), (6., .9), (2.8, .4)))) * rough
        H = np.where(inside, np.minimum(np.vectorize(lift)(X, Z), edge * slope), -edge * slope) + bump * np.clip(edge / 4, .35, 1)
        if not callable(top):
            H = np.minimum(H, top + .25 * bump)
        H = np.maximum(H, foot)
        at = lambda i, j: i * nz + j
        F = []
        for i in range(nx - 1):
            for j in range(nz - 1):
                if H[i:i + 2, j:j + 2].max() > foot + .01:
                    a, b, c, d = at(i, j), at(i, j + 1), at(i + 1, j + 1), at(i + 1, j)
                    F += [(a, b, c), (a, c, d)] if abs(H[i, j] - H[i + 1, j + 1]) < abs(H[i, j + 1] - H[i + 1, j]) else [(a, b, d), (b, c, d)]
        return self.mesh(surface, np.c_[X.ravel(), H.ravel(), Z.ravel()], F, crease=28)


def _ridges(x, z, seed):
    i, j = np.floor(x), np.floor(z)
    u, v = x - i, z - j
    u, v = u ** 3 * (u * (u * 6 - 15) + 10), v ** 3 * (v * (v * 6 - 15) + 10)

    def dice(a, b):
        s = np.sin(a * 127.1 + b * 311.7 + seed * 74.7) * 43758.5453
        return s - np.floor(s)
    n = (dice(i, j) * (1 - u) + dice(i + 1, j) * u) * (1 - v) + (dice(i, j + 1) * (1 - u) + dice(i + 1, j + 1) * u) * v
    return np.clip((n - .5) * 2.4, -.8, .8)


# ---- the baking of corners -------------------------------------------------------------------------------------------
def corners(part):
    """Each triangle's corners with their normals, shared where neighbouring faces turn by less than the crease."""
    P, T = part['P'], part['T']
    F = np.cross(P[T[:, 1]] - P[T[:, 0]], P[T[:, 2]] - P[T[:, 0]])
    size = np.linalg.norm(F, axis=1)
    keep = size > 1e-7
    T, F, U = T[keep], F[keep], F[keep] / size[keep][:, None]
    _, w = np.unique(np.round(P / 1e-3).astype('i8'), axis=0, return_inverse=True)
    at, face = w.ravel()[T].ravel(), np.repeat(np.arange(len(T)), 3)
    order = np.argsort(at, kind='stable')
    cuts = np.r_[0, np.nonzero(np.diff(at[order]))[0] + 1, len(order)]
    N, c = np.zeros((len(at), 3)), math.cos(math.radians(part['crease']))
    for a, b in zip(cuts[:-1], cuts[1:]):
        o = order[a:b]
        f = face[o]
        N[o] = ((U[f] @ U[f].T) > c) @ F[f]
    N /= np.linalg.norm(N, axis=1)[:, None]
    C = P[T].reshape(-1, 3)
    if part['uv'] is not None:
        uv = part['uv'][keep].reshape(-1, 2).copy()
    else:
        G = np.repeat(U, 3, 0)
        level = np.hypot(G[:, 0], G[:, 2]) < .15
        X = np.where(level[:, None], [1., 0, 0], np.c_[G[:, 2], 0 * level, -G[:, 0]] / np.maximum(np.hypot(G[:, 0], G[:, 2]), 1e-9)[:, None])
        Y = np.where(level[:, None], [0., 0, 1.], np.cross(G, X))
        uv = np.c_[(C * X).sum(1), (C * Y).sum(1)]
    uv -= np.round((uv.min(0) + uv.max(0)) / 2 * (np.abs(uv).max(0) > 500))
    assert np.abs(uv).max() < 512, 'a surface may run a kilometre at most: cut it in two'
    return C, N, uv


@njit(cache=True, parallel=True)
def open_sky(P, N, lift, A, E1, E2, dirs, reach, out):
    """How much of what a corner faces is open within `reach`."""
    for i in prange(len(P)):
        got = 0.; tot = 0.
        for q in range(len(dirs)):
            dx, dy, dz = dirs[q]; w = dx * N[i, 0] + dy * N[i, 1] + dz * N[i, 2]
            if w <= .02: continue
            tot += w; hit = _hit(P[i] + N[i] * lift[i], dx, dy, dz, A, E1, E2, reach)
            got += w * (1. if hit > reach else (hit / reach) ** .7)
        out[i] = got / max(tot, 1e-6)


@njit(cache=True)
def _hit(o, dx, dy, dz, A, E1, E2, most):
    hit = 1e9
    for t in range(len(A)):
        px = dy * E2[t, 2] - dz * E2[t, 1]; py = dz * E2[t, 0] - dx * E2[t, 2]; pz = dx * E2[t, 1] - dy * E2[t, 0]
        det = E1[t, 0] * px + E1[t, 1] * py + E1[t, 2] * pz
        if abs(det) < 1e-12: continue
        s0, s1, s2 = o[0] - A[t, 0], o[1] - A[t, 1], o[2] - A[t, 2]; u = (s0 * px + s1 * py + s2 * pz) / det
        if u < 0 or u > 1: continue
        qx = s1 * E1[t, 2] - s2 * E1[t, 1]; qy = s2 * E1[t, 0] - s0 * E1[t, 2]; qz = s0 * E1[t, 1] - s1 * E1[t, 0]; v = (dx * qx + dy * qy + dz * qz) / det
        if v < 0 or u + v > 1: continue
        d = (E2[t, 0] * qx + E2[t, 1] * qy + E2[t, 2] * qz) / det
        if 1e-4 < d < hit:
            hit = d
            if hit < most * 1e-3: break
    return hit


@njit(cache=True, parallel=True)
def flood_light(P, N, lift, A, E1, E2, at, way, candela, edge, out):
    for i in prange(len(P)):
        d = at - P[i]; r = math.sqrt((d * d).sum()); d = d / r
        k = d @ N[i]; c = -(d @ way)
        if k <= 0 or c <= edge: continue
        if _hit(P[i] + N[i] * lift[i], d[0], d[1], d[2], A, E1, E2, r) < r - .1: continue
        out[i] += candela * k / (r * r) * min(1., (c - edge) / (1 - edge) * 2.5)


def bake(site, rays=72):
    """All the corners of a site, once each, with their light, and the triangles of each level."""
    C, N, U, K, L, thin, off = [], [], [], [], [], [], []
    for p in site.parts:
        c, n, u = corners(p)
        C.append(c); N.append(n); U.append(u)
        K.append(np.tile([p['kind'], *p['tint'], p['glow']], (len(c), 1)))
        L += [p['levels']] * (len(c) // 3)
        thin += [p.get('thin', False)] * (len(c) // 3)
        off += [p.get('lift', .45)] * (len(c) // 3)
    C, N, U, K = map(np.vstack, (C, N, U, K))
    _, first, inv = np.unique(np.round(np.c_[C * 500, N * 60, U * 64, K * 255]).astype('i8'), axis=0, return_index=True, return_inverse=True)
    P, N, U, K, T = C[first], N[first], U[first], K[first], inv.ravel().reshape(-1, 3)
    L = np.array(L)
    # The ground takes part in the shade, though it is not drawn.
    lo, hi = P.min(0), P.max(0)
    x, z = (np.linspace(lo[i] - 8, hi[i] + 8, 33) for i in (0, 2))
    g = np.array([[[a, ground.height(a + site.x, b + site.z) - SEA, b] for b in z] for a in x])
    a, b, c, d = g[:-1, :-1].reshape(-1, 3), g[:-1, 1:].reshape(-1, 3), g[1:, 1:].reshape(-1, 3), g[1:, :-1].reshape(-1, 3)
    # Shade is thrown by what stands there close to, not by its own far stand-in.
    solid = T[np.array(['n' in l and not t for l, t in zip(L, thin)])]
    # A tunnel is seen from inside, so there only its own walls shade it.
    a, b, c, d = (q if site.buried else q[:0] for q in (a, b, c, d))
    A = np.vstack([P[solid[:, 0]], a, a]); B = np.vstack([P[solid[:, 1]], b, c]); D = np.vstack([P[solid[:, 2]], c, d])
    k = np.arange(rays) + .5
    ph, th = np.arccos(1 - 2 * k / rays), math.pi * (1 + 5 ** .5) * k
    dirs = np.c_[np.cos(th) * np.sin(ph), np.cos(ph), np.sin(th) * np.sin(ph)]
    # A far stand-in may lie a little inside the shape it stands for; a part may say how far, as its `lift`.
    lift = np.zeros(len(P))
    np.maximum.at(lift, T.ravel(), np.repeat(off, 3))
    lift[T[np.array(['n' in l for l in L])]] = .05
    # A buried foot takes the light of the place where it leaves the ground, or the dark would creep up the whole wall.
    soil = np.array([max(0., ground.height(x + site.x, z + site.z) - SEA) for x, _, z in P]) if site.buried else np.full(len(P), -9.)
    Q = P.copy()
    Q[:, 1] = np.maximum(P[:, 1], np.minimum(soil + .3, hi[1]))
    sky, lux = np.zeros(len(P)), np.zeros(len(P))
    open_sky(Q, N, lift, A, B - A, D - A, dirs, 9., sky)
    for f in site.floods:
        flood_light(Q, N, lift, A, B - A, D - A, *f, lux)
    return dict(P=P, N=N, U=U, K=K, sky=sky, lux=lux, T=T, L=L)
