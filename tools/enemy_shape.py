"""Solids for the traffic aircraft: lofted skins, joined and cut by exact set operations.

A shape is built from closed solids (a body, a wing, a nacelle, a duct to be taken away). Every triangle carries its
chart, its place on that chart in metres, its smooth normals and its material, and `join`, `minus` and `common` carry
all of that through, so the result is one closed skin with true sections and the paint of whichever solid each piece
came from. Nothing here knows any one aircraft. Body frame: +X right wing, +Y up, -Z nose, metres.

Shapes that are the same on both sides are built as the starboard half with a flat face on x = 0 (chart HALF), then
`whole` drops that face and adds the mirror image.
"""
import math
import sys
from pathlib import Path

import numba
import numpy as np
import pymeshlab
from scipy.interpolate import PchipInterpolator

sys.path.insert(0, str(Path(__file__).resolve().parent))
from shapes import Pieces, clockwise, fan, triangulate  # noqa: E402,F401

HALF = 'half'                 # the flat face of a half solid, dropped when it is mirrored
FLAT = 'sw:'                  # a chart of one flat finish; the rest of the name is the finish
PICTURE = 'pic:'              # a chart with a picture of its own, off the atlas: S runs from 0 to 1 over it


def curve(rows):
    """Smooth interpolation through rows of (station, value, ...), with no overshoot; held level past the ends."""
    a = np.array(rows, float)
    f = PchipInterpolator(a[:, 0], a[:, 1:])
    return lambda z: f(np.clip(z, a[0, 0], a[-1, 0])).T[0] if a.shape[1] == 2 else f(np.clip(z, a[0, 0], a[-1, 0]))


def even(lo, hi, n, dense=()):
    """n + 1 stations from lo to hi, closer together near each (place, reach, strength) in `dense`."""
    fine = np.linspace(lo, hi, 4001)
    w = 1 + sum(k * np.exp(-((fine - p) / r) ** 2) for p, r, k in dense)
    s = np.concatenate([[0], np.cumsum((w[1:] + w[:-1]) / 2)])
    out = np.interp(np.linspace(0, s[-1], n + 1), s, fine)
    out[0], out[-1] = lo, hi
    return out


# ---------------------------------------------------------------- normals

@numba.njit(cache=True)
def _corner_normals(order, start, face, unit, angle, cosine):
    out = np.zeros((len(order), 3))
    for c in range(len(start) - 1):
        a, b = start[c], start[c + 1]
        for i in range(a, b):
            fi = face[order[i]]
            s0 = s1 = s2 = 0.
            for j in range(a, b):
                fj = face[order[j]]
                if unit[fi, 0] * unit[fj, 0] + unit[fi, 1] * unit[fj, 1] + unit[fi, 2] * unit[fj, 2] >= cosine:
                    w = angle[order[j]]
                    s0 += unit[fj, 0] * w
                    s1 += unit[fj, 1] * w
                    s2 += unit[fj, 2] * w
            n = math.sqrt(s0 * s0 + s1 * s1 + s2 * s2)
            k = order[i]
            if n < 1e-12:
                out[k] = unit[fi]
            else:
                out[k, 0], out[k, 1], out[k, 2] = s0 / n, s1 / n, s2 / n
    return out


def corner_normals(P, crease):
    """Smooth normals for loose triangles, broken where two faces meet at more than `crease` degrees."""
    n = np.cross(P[:, 1] - P[:, 0], P[:, 2] - P[:, 0])
    unit = n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-15)
    e = np.stack([P[:, 1] - P[:, 0], P[:, 2] - P[:, 1], P[:, 0] - P[:, 2]], 1)
    e = e / np.maximum(np.linalg.norm(e, axis=2, keepdims=True), 1e-15)
    angle = np.arccos(np.clip(-np.einsum('ijk,ijk->ij', e, np.roll(e, 1, 1)), -1, 1)).ravel()
    _, inverse = np.unique(np.round(P.reshape(-1, 3) * 1e6).astype(np.int64), axis=0, return_inverse=True)
    inverse = inverse.reshape(-1)
    order = np.argsort(inverse, kind='stable')
    start = np.concatenate([[0], np.flatnonzero(np.diff(inverse[order])) + 1, [len(order)]])
    return _corner_normals(order, start, np.repeat(np.arange(len(P)), 3), unit, angle, math.cos(math.radians(crease))).reshape(-1, 3, 3)


# ---------------------------------------------------------------- solids

class Solid:
    """Loose triangles: P corners, N normals, S chart coordinates, C chart names, M materials."""

    def __init__(self, P, S, C, M, N=None, crease=35):
        self.P = np.asarray(P, float).reshape(-1, 3, 3)
        n = len(self.P)
        self.S = np.zeros((n, 3, 2)) if S is None else np.asarray(S, float).reshape(-1, 3, 2)
        self.C = np.array([C] * n, object) if isinstance(C, str) else np.asarray(C, object)
        self.M = np.array([M] * n, object) if isinstance(M, str) else np.asarray(M, object)
        if N is None:
            area = np.linalg.norm(np.cross(self.P[:, 1] - self.P[:, 0], self.P[:, 2] - self.P[:, 0]), axis=1)
            keep = area > 1e-12
            self.P, self.S, self.C, self.M = self.P[keep], self.S[keep], self.C[keep], self.M[keep]
            # The flat face of a half solid does not round the edge it makes; the mirror image will carry on there.
            half = self.C == HALF
            N = np.zeros(self.P.shape)
            for at in (half, ~half):
                if at.any():
                    N[at] = corner_normals(self.P[at], crease)
            if half.any():
                seam = (np.abs(self.P[..., 0]) < 1e-9) & (np.abs(N[..., 0]) < .8) & ~half[:, None]
                N[seam] *= [0, 1, 1]
                N[seam] /= np.linalg.norm(N[seam], axis=1, keepdims=True)
        self.N = np.asarray(N, float)

    def pick(self, at):
        return Solid(self.P[at], self.S[at], self.C[at], self.M[at], self.N[at])

    def __add__(self, other):
        """Two solids in one part, without joining their skins: for pieces that only touch, or stand apart."""
        return Solid(*(np.concatenate([getattr(self, k), getattr(other, k)]) for k in 'PSCMN'))

    def __len__(self):
        return len(self.P)

    def volume(self):
        return float(np.einsum('ij,ij->i', self.P[:, 0], np.cross(self.P[:, 1], self.P[:, 2])).sum() / 6)

    def moved(self, f):
        """The solid with its points put through f, a rigid move or a stretch."""
        P = f(self.P.reshape(-1, 3)).reshape(-1, 3, 3)
        out = Solid(P, self.S, self.C, self.M)
        return out

    def finish(self, chart=None, material=None):
        """The same shape with one chart or material throughout."""
        return Solid(self.P, self.S, self.C if chart is None else chart, self.M if material is None else material, self.N)

    def mirrored(self):
        f = np.array([-1, 1, 1.])
        name = {c: c[:-2] + '_L' if c.endswith('_R') else c for c in dict.fromkeys(self.C)}
        return Solid((self.P * f)[:, ::-1], self.S[:, ::-1], np.array([name[c] for c in self.C], object), self.M, (self.N * f)[:, ::-1])

    def whole(self):
        """A half solid without its flat face, and its other half."""
        flat = np.abs(self.P[..., 0]).max(1) < 1e-7
        half = self.pick(~flat)
        return half + half.mirrored()


def _indexed(solid):
    p, inverse = np.unique(np.round(solid.P.reshape(-1, 3), 9) + 0., axis=0, return_inverse=True)
    return p, inverse.reshape(-1, 3)


def _bary(tri, p):
    """Shares of the corners of each triangle at each of its three points."""
    e1, e2 = tri[:, 1] - tri[:, 0], tri[:, 2] - tri[:, 0]
    d11, d12, d22 = (e1 * e1).sum(1)[:, None], (e1 * e2).sum(1)[:, None], (e2 * e2).sum(1)[:, None]
    v = p - tri[:, None, 0]
    a, b = np.einsum('ijk,ik->ij', v, e1), np.einsum('ijk,ik->ij', v, e2)
    det = np.maximum(d11 * d22 - d12 * d12, 1e-30)
    s, t = (d22 * a - d12 * b) / det, (d11 * b - d12 * a) / det
    w = np.clip(np.stack([1 - s - t, s, t], -1), 0, 1)
    return w / w.sum(-1, keepdims=True)


def loose_edges(solid):
    """Edges with a face on one side only: none, for a closed solid."""
    p, f = _indexed(solid)
    f = f[(f[:, 0] != f[:, 1]) & (f[:, 1] != f[:, 2]) & (f[:, 0] != f[:, 2])]
    e = np.concatenate([f[:, [0, 1]], f[:, [1, 2]], f[:, [2, 0]]])
    key = lambda q: q[:, 0] * len(p) + q[:, 1]
    there, n = np.unique(key(e), return_counts=True)
    back = dict(zip(*(v.tolist() for v in np.unique(key(e[:, ::-1]), return_counts=True))))
    bad = np.array([k for k, c in zip(there.tolist(), n.tolist()) if back.get(k, 0) != c], np.int64)
    return p[np.column_stack([bad // len(p), bad % len(p)])] if len(bad) else np.zeros((0, 2, 3))


def _boolean(a, b, how):
    if not len(b):
        return a
    for s in (a, b):
        bad = loose_edges(s)
        if len(bad):
            raise ValueError(f'{how}: a solid of {sorted(set(s.C))[:4]} is open at {len(bad)} edges, the first {bad[0].round(4).tolist()}')
    ms = pymeshlab.MeshSet()
    for k, s in enumerate((a, b)):
        v, f = _indexed(s)
        ms.add_mesh(pymeshlab.Mesh(v, f, f_scalar_array=np.arange(len(f), dtype=float) + k * 1e7))
    getattr(ms, 'generate_boolean_' + how)(first_mesh=0, second_mesh=1, transfer_face_quality=True)
    m = ms.current_mesh()
    v, f, source = m.vertex_matrix(), m.face_matrix().astype(np.int64), np.round(m.face_scalar_array()).astype(np.int64)
    if not len(f):
        raise ValueError(f'{how}: nothing is left')
    # The tool's order changes from run to run; ours does not.
    order = np.lexsort(v.T[::-1])
    rank = np.empty(len(v), np.int64)
    rank[order] = np.arange(len(v))
    v, f = v[order], rank[f]
    k = f.argmin(1)
    f = np.stack([f[np.arange(len(f)), (k + i) % 3] for i in range(3)], 1)
    order = np.lexsort((f[:, 2], f[:, 1], f[:, 0], source))
    f, source = f[order], source[order]
    second = source >= 10 ** 7
    source = np.where(second, source - 10 ** 7 + len(a), source)
    P = v[f]
    both = a + b
    from_ = both.pick(source)
    w = _bary(from_.P, P)
    N, S = np.einsum('ijk,ikl->ijl', w, from_.N), np.einsum('ijk,ikl->ijl', w, from_.S)
    turned = np.einsum('ij,ij->i', np.cross(P[:, 1] - P[:, 0], P[:, 2] - P[:, 0]), np.cross(from_.P[:, 1] - from_.P[:, 0], from_.P[:, 2] - from_.P[:, 0])) < 0
    if how == 'difference':
        turned |= second
    N[turned] *= -1
    N /= np.maximum(np.linalg.norm(N, axis=2, keepdims=True), 1e-9)
    return Solid(P, S, from_.C, from_.M, N)


def join(*solids):
    out = solids[0]
    for s in solids[1:]:
        out = _boolean(out, s, 'union')
    return out


def minus(a, *others):
    for b in others:
        a = _boolean(a, b, 'difference')
    return a


def common(a, *others):
    for b in others:
        a = _boolean(a, b, 'intersection')
    return a


class Model:
    """The parts of one level. `add` keeps them in the order they are drawn."""

    def __init__(self):
        self.parts = {}

    def add(self, name, solid, pivot=None, breaks=None, show='always'):
        """pivot: {point, axis, range}: where the part turns, or about where it tumbles from once it is off.
        breaks: {away: [x, y, z]} for a part that comes away, the way it goes. show: 'still' and 'spin' for blades and the
        disc that stands in for them, 'broken' for a piece only a wreck shows, or 'always'."""
        self.parts[name] = dict(solid=solid, pivot=pivot, breaks=breaks, show=show)


# ---------------------------------------------------------------- making solids

def _quads(P):
    """Two triangles for each quad of a grid of points, split along the shorter diagonal."""
    n, m = P.shape[:2]
    i, j = (v.ravel() for v in np.meshgrid(np.arange(n - 1), np.arange(m - 1), indexing='ij'))
    a, b, c, d = i * m + j, (i + 1) * m + j, (i + 1) * m + j + 1, i * m + j + 1
    q = P.reshape(-1, 3)
    short = np.linalg.norm(q[a] - q[c], axis=1) <= np.linalg.norm(q[b] - q[d], axis=1) + 1e-9
    return np.where(short[:, None], np.stack([a, b, c, a, c, d], 1), np.stack([a, b, d, b, c, d], 1)).reshape(-1, 3)


def sheet(P, S, chart, material):
    """An open surface from a grid of points, for a loft or for a blurred disc."""
    P = np.asarray(P, float)
    t = _quads(P)
    s = np.zeros((len(t), 3, 2)) if S is None else np.asarray(S, float).reshape(-1, 2)[t]
    return P.reshape(-1, 3)[t], s, np.array([chart] * len(t), object), np.array([material] * len(t), object)


def _lid(ring, chart, material, project):
    """A flat face across a ring of points, by a fan from its middle."""
    mid = ring[:-1].mean(0)
    n = len(ring) - 1
    P = np.stack([np.broadcast_to(mid, (n, 3)), ring[:-1], ring[1:]], 1)
    return P, (P @ np.asarray(project, float).T), np.array([chart] * n, object), np.array([material] * n, object)


def loft(rings, bands, material, caps=(FLAT + 'dark', FLAT + 'dark'), half=False, crease=35, cap_axes=((1, 0, 0), (0, 1, 0))):
    """A closed solid through rings of points, rings[station][round].

    bands: [(chart, first column, last column, S[station][column] or None)]; together they cover every column. A full
    ring repeats its first point at the end. A half solid's rings begin and end on x = 0 and a flat face closes them."""
    R = np.asarray(rings, float)
    if half:
        R[:, (0, -1), 0] = 0
    out = [sheet(R[:, a:b + 1], S, chart, material) for chart, a, b, S in bands]
    if half:
        seam = np.stack([R[:, -1], R[:, 0]], 1)
        out.append(sheet(seam, None, HALF, material))
        ends = [np.concatenate([r, r[:1]]) for r in (R[0], R[-1])]
    else:
        ends = [R[0], R[-1]]
    for k, (ring, chart) in enumerate(zip(ends, caps)):
        if np.ptp(ring, axis=0).max() > 1e-9:
            P, S, C, M = _lid(ring[::-1] if k else ring, chart, material, cap_axes)
            out.append((P, S, C, M))
    P, S, C, M = (np.concatenate([o[k] for o in out]) for k in range(4))
    if np.einsum('ij,ij->i', P[:, 0] - P.reshape(-1, 3).mean(0), np.cross(P[:, 1] - P.reshape(-1, 3).mean(0), P[:, 2] - P.reshape(-1, 3).mean(0))).sum() < 0:
        P, S = P[:, ::-1], S[:, ::-1]
    return Solid(P, S, C, M, crease=crease)


def body(section, stations, chart, material, around=36, half=True, caps=(FLAT + 'dark', FLAT + 'dark'), crease=35, straight=False):
    """A body along z. section(z, v) gives (x, y) for v from 0 at the top round to 1: at the bottom for a half, at the
    top again for a whole. The chart is the skin unrolled: station along, distance round from the top across. `straight`
    stretches it to one width all along, so that a line of air stays on one row where the body narrows: streaks painted
    on a tapering tail then run straight aft."""
    v = np.linspace(0, 1, around + 1) if np.isscalar(around) else np.asarray(around, float)
    fine = np.linspace(0, 1, 721)
    rings, S = [], []
    most = max(np.hypot(*np.diff(section(z, fine), axis=0).T).sum() for z in stations)
    for z in stations:
        p = section(z, v)
        q = section(z, fine)
        run = np.concatenate([[0], np.cumsum(np.hypot(*np.diff(q, axis=0).T))])
        rings.append(np.column_stack([p, np.full(len(v), z)]))
        S.append(np.column_stack([np.full(len(v), z), np.interp(v, fine, run) * (most / max(run[-1], 1e-9) if straight else 1)]))
    return loft(rings, [(chart, 0, len(v) - 1, S)], material, caps, half, crease)


def round_section(z, v, r, cx=0., cy=0., half=True):
    a = v * (math.pi if half else math.tau)
    rx, ry = (r, r) if np.isscalar(r) else r
    return np.column_stack([cx + rx * np.sin(a), cy + ry * np.cos(a)])


def corners(v, points):
    """A section through the given corners, straight between them; corner k is at v = k / (number of corners - 1)."""
    p = np.array(points, float)
    k = np.linspace(0, 1, len(p))
    return np.column_stack([np.interp(v, k, p[:, 0]), np.interp(v, k, p[:, 1])])


def tube(stations, chart, material, cx=0., cy=0., sides=24, half=False, caps=(FLAT + 'dark', FLAT + 'dark'), crease=35):
    """A round body along z from rows of (z, radius) or (z, half width, half height)."""
    rows = [(r[0], r[1], r[-1]) for r in stations]
    at = {round(z, 9): (a, b) for z, a, b in rows}
    return body(lambda z, v: round_section(z, v, at[round(z, 9)], cx, cy, half), [r[0] for r in rows], chart, material, sides, half, caps, crease)


def foil(c, sharp=.2969):
    """Half thickness of a four-digit section of thickness 1 at chord fractions c, closed at the trailing edge."""
    return 5 * (sharp * np.sqrt(c) - .1260 * c - .3516 * c ** 2 + .2843 * c ** 3 - (sharp - .1260 - .3516 + .2843) * c ** 4)


def wing(rows, chart, material, chordwise=26, place=None, half=False, inset=0., part=(0., 1.), caps=(FLAT + 'dark', FLAT + 'dark'), camber=0., crease=35):
    """A lifting surface through rows of (span, leading edge z, chord, thickness, offset): thickness and offset in metres.

    place(span, across, z) turns the plan into space; the default is a starboard wing, across being up. `half` keeps the
    side where across is positive, for a fin on the centre line. Charts are the plan, chart_top and chart_low, each with
    the side letter put last. `inset` and `part` give the hollow inside: skin thickness, and the share of the chord."""
    place = place or (lambda s, a, z: np.stack([s, a, z], -1))
    lo, hi = part
    c = lo + (hi - lo) * (1 - np.cos(np.linspace(0, math.pi, chordwise + 1))) / 2
    stem, side = chart
    n = len(c)
    rings, S = [], []
    for s, le, chord, thick, off in rows:
        t = np.maximum(thick * foil(c) - inset, 0. if not inset else .0015)
        mean = off + camber * chord * 4 * c * (1 - c)
        z = le + c * chord
        if half:
            a = t + 0.
            a[0] = a[-1] = 0
            rings.append(place(np.full(n, s), a, z))
            S.append(np.column_stack([z, np.full(n, s)]))
        else:
            up, low = np.stack([mean + t, z]), np.stack([mean - t, z])[:, ::-1]
            if inset:            # an open edge front and back, so the hollow has walls
                a, zz = np.concatenate([up, low, up[:, :1]], 1)
                # Its chart is the wall unrolled, one length for every station, or the upright ends would have no texels.
                run = np.concatenate([[0], np.cumsum(np.hypot(np.diff(a), np.diff(zz)))])
            else:
                a, zz = np.concatenate([up, low[:, 1:]], 1)
            rings.append(place(np.full(len(a), s), a, zz))
            S.append(np.column_stack([run if inset else zz, np.full(len(a), s)]))
    S = np.array(S)
    if half:
        bands = [(stem + side, 0, n - 1, S)]
    elif inset:
        bands = [(stem + side, 0, 2 * n, S)]
    else:
        bands = [(stem + '_top' + side, 0, n - 1, S[:, :n]), (stem + '_low' + side, n - 1, 2 * n - 2, S[:, n - 1:])]
    return loft(rings, bands, material, caps, half, crease)


def box(lo, hi, chart=FLAT + 'dark', material='', faces=1):
    """An upright box, each side in `faces` squares a way."""
    lo, hi = np.array(lo, float), np.array(hi, float)
    t = np.linspace(0, 1, faces + 1)
    out = []
    for axis in range(3):
        u, v = (axis + 1) % 3, (axis + 2) % 3
        for end in (0, 1):
            g = np.zeros((faces + 1, faces + 1, 3))
            g[..., axis] = (lo, hi)[end][axis]
            g[..., u], g[..., v] = lo[u] + (hi[u] - lo[u]) * t[:, None], lo[v] + (hi[v] - lo[v]) * t
            P, S, C, M = sheet(g, None, chart, material)
            out.append(P if end else P[:, ::-1])
    P = np.concatenate(out)
    return Solid(P, None, chart, material, crease=20)


def tear(axis, at, lo, hi, far, chart, material, seed, depth=.05, cells=(26, 14)):
    """The far side of a ragged break: a solid whose near face lies about `at` on one axis (0 for a wing, 2 for a body)
    and whose far end is at `far`. `lo` and `hi` bound it on the other two axes, in order. What `common` keeps of a part
    comes away and what `minus` keeps stays, and both are closed with the same torn face."""
    r = np.random.RandomState(seed)
    u, v = np.linspace(lo[0], hi[0], cells[0] + 1), np.linspace(lo[1], hi[1], cells[1] + 1)
    U, V = np.meshgrid(u, v, indexing='ij')
    h = np.zeros(U.shape)
    for k, share in ((1, .25), (2, .35), (4, .40)):
        g = r.uniform(-1, 1, (cells[0] // k + 2, cells[1] // k + 2))
        i, j = np.meshgrid(np.arange(cells[0] + 1) / k, np.arange(cells[1] + 1) / k, indexing='ij')
        a, b = np.floor(i).astype(int), np.floor(j).astype(int)
        f, e = i - a, j - b
        h += share * (g[a, b] * (1 - f) * (1 - e) + g[a + 1, b] * f * (1 - e) + g[a, b + 1] * (1 - f) * e + g[a + 1, b + 1] * f * e)
    near = at + depth * h
    others = [k for k in range(3) if k != axis]

    def grid(w):
        g = np.zeros(U.shape + (3,))
        g[..., axis], g[..., others[0]], g[..., others[1]] = w, U, V
        return g
    front, back = grid(near), grid(np.full(U.shape, float(far)))
    S = np.stack([V, U] if axis == 2 else [V, U], -1)
    out = [sheet(front, S, chart, material), sheet(back[::-1], None, FLAT + 'dark', material)]
    for f, b in ((front[0, ::-1], back[0, ::-1]), (front[-1], back[-1]), (front[:, 0], back[:, 0]), (front[::-1, -1], back[::-1, -1])):
        out.append(sheet(np.stack([f, b]), None, FLAT + 'dark', material))
    P, S, C, M = (np.concatenate([o[k] for o in out]) for k in range(4))
    s = Solid(P, S, C, M, crease=20)
    if s.volume() < 0:
        s = Solid(P[:, ::-1], S[:, ::-1], C, M, crease=20)
    return s


def pieces(shapes, material, flat=None):
    """Closed solids from shapes.py; each one's material names its flat finish."""
    P, C, K = [], [], []
    out = None
    for s in shapes:
        v = np.array(s['vertices'], float)
        t = np.array([f for face in s['faces'] for f in fan(face)])
        one = Solid(v[t], None, FLAT + s['material'], (flat or {}).get(s['material'], material), crease=50 if s['smooth'] else 1)
        if one.volume() < 0:
            one = Solid(one.P[:, ::-1], None, one.C, one.M, crease=50 if s['smooth'] else 1)
        out = one if out is None else out + one
    return out


def disc(centre, reach, sides, material, axis=2, rise=None):
    """The circle blades sweep, facing both ways, for blades too fast to see. It wears a picture of its own with the blur in
    its alpha, so its edge needs no corners and its material is `transparent`. rise(r) lifts it along the axis, for blades
    that cone. It is open: list its part under `open` in CHECK."""
    a = np.linspace(0, math.tau, sides + 1)
    g, S = np.zeros((2, sides + 1, 3)), np.zeros((2, sides + 1, 2))
    u, v = [k for k in range(3) if k != axis]
    for i, r in enumerate((0, reach)):
        g[i, :, u], g[i, :, v] = r * np.cos(a), r * np.sin(a)
        g[i, :, axis] = rise(r) if rise else 0
        S[i] = .5 + .5 * r / reach * np.column_stack([np.cos(a), np.sin(a)])
    P, S, C, M = sheet(g + np.array(centre, float), S, PICTURE + 'disc', material)
    return Solid(np.concatenate([P, P[:, ::-1]]), np.concatenate([S, S[:, ::-1]]), np.concatenate([C, C]), np.concatenate([M, M]), crease=1)
