"""The Typhoon, modelled from published dimensions and measurements taken off photographs.

    python tools/typhoon_model.py [--out assets/typhoon] [--no-textures]

Writes typhoon.json and typhoon.bin in the packed library's version 3 format, so src/loader.js reads
them, and the texture set beside them. docs/notes/typhoon-sources.md says where every figure comes from
and how a page loads the result. Nothing here reads another model, its textures or a drawing: the only
inputs are the numbers below. Body frame: +X right wing, +Y up, -Z nose, metres.

The fuselage is one grid: stations along the body, and at each station a smooth curve through named key
points. The wing grows out of a slit in that grid, so body, fillet and wing are one closed skin. Every
opening (cockpit, intake, wheel wells) is cut on grid lines and closed from inside, and a door is the
piece of skin that was cut out. The same functions build the three levels at different counts.
"""
import argparse
import json
import math
import sys
from pathlib import Path

import numpy as np
from scipy import ndimage
from scipy.interpolate import Akima1DInterpolator, PchipInterpolator

sys.path.insert(0, str(Path(__file__).resolve().parent))
from shapes import Pieces, clockwise, fan, triangulate  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent

# Published figures.
LENGTH, SPAN, HEIGHT = 15.96, 10.95, 5.28
# The tables below were measured with the nose at z = -8.48; the aircraft sits this much further aft so
# that the nozzles, the wheels and the stores fall where the page puts the flames, the contacts and the bombs.
AFT = 0.12

# What the page fixes: tyre contact points. The stores hang where pylons of the photographs' depth put them.
CONTACT_NOSE_Y, CONTACT_NOSE_Z, CONTACT_MAIN = -1.83, -4.35, (1.935, -1.87, 1.2)
BOMBS = [(2.4, -.50, .75), (3.55, -.53, 1.85)]
MISSILE = (4.65, -.45, 2.30)
# Where the nose wheel of the real aircraft stands, measured from photographs.
NOSE_WHEEL_Z = -3.24

# The hinge line of the main legs, just inside the outer edge of the wing's opening, and how the gear shares its travel:
# the doors are open before the wheels come down through them.
MAIN_HINGE = (1.96, -.04)
WELL_X = 2.08
GEAR_TRAVEL = {'doors': [0, .28], 'legs': [.24, 1]}

SWATCHES = {  # flat finishes for small parts: linear colour, roughness, metalness
    'white': ((.62, .64, .62), .45, .05), 'steel': ((.36, .36, .35), .34, .85), 'chrome': ((.62, .62, .62), .16, 1.0),
    'dark': ((.018, .019, .021), .62, .1), 'black': ((.004, .004, .005), .95, 0), 'grey': ((.235, .262, .262), .46, .05),
    'cockpit': ((.045, .05, .052), .7, .05), 'seat': ((.03, .035, .028), .85, 0), 'suit': ((.052, .06, .036), .9, 0),
    'helmet': ((.42, .43, .40), .28, 0), 'visor': ((.012, .013, .016), .08, .3), 'screen': ((.02, .05, .045), .12, 0),
    'strap': ((.22, .2, .14), .85, 0), 'pipe': ((.030, .026, .023), .7, .4), 'hot': ((.09, .075, .062), .5, .8), 'olive': ((.075, .085, .045), .6, 0),
    'vane': ((.115, .100, .085), .45, .8), 'hub': ((.075, .066, .058), .5, .7), 'gap': ((.040, .043, .044), .85, 0), 'valley': ((.125, .120, .108), .62, .15), 'lip': ((.045, .040, .035), .68, .4), 'cover': ((.140, .147, .130), .55, 0), 'sensor': ((.105, .113, .110), .5, 0), 'rib': ((.30, .31, .29), .55, .1),
    'yellow': ((.6, .38, .03), .5, 0), 'brown': ((.16, .06, .025), .55, 0), 'lens': ((.03, .035, .04), .06, .2),
    'red': ((.5, .02, .015), .3, 0), 'green': ((.01, .32, .06), .3, 0), 'hole': ((.002, .002, .002), 1, 0), 'bay': ((.42, .43, .39), .6, .05),
}
# What a flat finish gives off with the reheat fully lit, for the parts in front of the flame.
GLOW = {'vane': (.075, .016, .002), 'hub': (.030, .006, .001)}
MATERIALS = {
    'typhoon': {'colour': [1, 1, 1], 'metallic': 0, 'roughness': 1, 'map': 'typhoon_colour', 'normalMap': 'typhoon_normal', 'ormMap': 'typhoon_orm', 'uvScale': 1},
    'canopy': {'colour': [.028, .036, .040], 'metallic': 0, 'roughness': .07, 'opacity': .34},
    'rubber': {'colour': [.018, .019, .02], 'metallic': 0, 'roughness': .82},
    'typhoon_burner': {'colour': [1, 1, 1], 'metallic': 0, 'roughness': 1, 'map': 'typhoon_colour', 'normalMap': 'typhoon_normal', 'ormMap': 'typhoon_orm', 'uvScale': 1,
                       'emissive': [1, 1, 1], 'emissiveMap': 'typhoon_glow', 'emissiveIntensity': 7},
}


# ---------------------------------------------------------------- measured tables (z before AFT)
# The upper half section, from the top centre line (or the canopy sill) round to the wing root.
UPPER = {
    -4.95: [(.452, 1.545), (.525, 1.43), (.580, 1.30), (.620, 1.16), (.645, 1.02), (.645, .87), (.62, .73), (.56, .61)],
    -3.80: [(.500, 1.555), (.575, 1.44), (.640, 1.30), (.690, 1.15), (.720, 1.00), (.735, .84), (.735, .68), (.71, .55)],
    -3.20: [(.440, 1.590), (.540, 1.49), (.625, 1.35), (.705, 1.18), (.765, .99), (.790, .80), (.795, .62), (.80, .47)],
    -2.38: [(.000, 1.735), (.250, 1.665), (.450, 1.49), (.660, 1.25), (.830, 1.00), (.900, .72), (.920, .47), (.96, .29)],
    -1.00: [(.000, 1.470), (.215, 1.420), (.365, 1.24), (.660, 1.12), (.900, .91), (1.00, .60), (1.055, .36), None],
    1.00: [(.000, 1.190), (.200, 1.145), (.315, 1.01), (.640, .975), (.915, .78), (1.035, .44), (1.075, .22), None],
    3.00: [(.000, .960), (.185, .920), (.285, .81), (.600, .815), (.885, .62), (1.045, .25), (1.10, .02), None],
    4.60: [(.000, .780), (.160, .745), (.250, .52), (.500, .478), (.830, .366), (1.030, .04), (1.09, -.11), (1.17, -.20)],
}
# The lower half section, from the wing root to the keel; the intake box ahead of -3.20.
LOWER = {
    -3.72: [(.78, .47), (.890, .16), (.975, -.150), (.90, -.262), (.45, -.327), (0, -.335)],
    -3.20: [(.80, .47), (.920, .14), (1.005, -.18), (.91, -.325), (.45, -.386), (0, -.390)],
    -2.38: [None, (1.04, .05), (1.07, -.22), (.89, -.400), (.45, -.461), (0, -.465)],
    1.00: [None, (1.10, -.27), (1.02, -.43), (.82, -.555), (.42, -.60), (0, -.605)],
    3.40: [None, (1.15, -.42), (1.02, -.53), (.80, -.605), (.45, -.625), (0, -.52)],
    4.60: [(1.17, -.36), (1.08, -.44), (.93, -.50), (.72, -.572), (.44, -.592), (0, -.43)],
}
# The underside of the nose section, above the intake's diverter gap.
FORE = {
    -4.95: [(.56, .61), (.43, .545), (.24, .512), (0, .505)],
    -3.80: [(.71, .55), (.54, .515), (.28, .505), (0, .505)],
    -3.20: [(.80, .47), (.56, .492), (.28, .502), (0, .505)],
}
NOSE = [(-8.48, 1.0, 0, 0), (-8.40, 1.006, .036, .038), (-8.2, 1.015, .098, .104), (-7.88, 1.03, .183, .197), (-7.30, 1.03, .315, .340),
        (-6.70, 1.032, .413, .448), (-6.22, 1.043, .478, .520), (-5.6, 1.05, .54, .56)]      # z, centre, half width, half height
KEY_ANGLE = [0, 20, 40, 60, 77, 94, 111, 128]           # of the upper keys round the nose, from the top
FORE_ANGLE = [128, 146, 163, 180]
CANOPY_TOP = [(-6.22, 1.563), (-5.9, 1.695), (-5.58, 1.830), (-4.95, 2.065), (-4.55, 2.128), (-4.20, 2.158), (-3.85, 2.150), (-3.3, 2.045), (-2.71, 1.86), (-2.38, 1.735)]
SILL = [(-6.22, 0, 1.563), (-6.08, .125, 1.557), (-5.90, .195, 1.553), (-5.6, .285, 1.549), (-5.2, .390, 1.546), (-4.95, .452, 1.545), (-4.4, .497, 1.548), (-3.8, .500, 1.555),
        (-3.2, .440, 1.590), (-2.8, .335, 1.640), (-2.55, .215, 1.685), (-2.44, .12, 1.715), (-2.38, 0, 1.735)]
Z_MERGE, Z_LIP, Z_TAIL = -3.20, -3.72, 4.60
Z_CANOPY = (-6.22, -2.38)

# Wing planform: the leading edge at 53 degrees, and the measured trailing edge and hinge line.
LE_X, LE_Z, SWEEP = 1.05, -2.58, math.tan(math.radians(53))
TIP_X, POD_X, POD_R = 5.14, 5.30, .175
WING_ROOT_Z = LE_Z + (.955 - LE_X) * SWEEP
HINGE_ROOT_Z = 3.55
SLAT_X = (1.95, 5.02)
FLAP_X = (1.36, 3.20, 5.06)


def lerp(x, xs, ys):
    return float(np.interp(x, xs, ys))


def wing_le(x):
    return LE_Z + (x - LE_X) * SWEEP


def wing_hinge(x):
    return lerp(x, [1.28, 3.2, 5.1], [3.55, 3.66, 3.75])


def wing_te(x):
    return 4.36 - .052 * (x - 1.28)


def wing_surface(x, z):
    """Upper and lower height of the wing at a plan point: a thin section on a twisted mean surface."""
    le, te = wing_le(x), wing_te(x)
    c = min(1., max(0., (z - le) / (te - le)))
    y_le, y_te = lerp(x, [.955, 5.14], [.29, -.115]), lerp(x, [1.28, 3.2, 5.18], [-.33, -.245, -.185])
    thick = lerp(x, [.95, 2.2, 5.14], [.295, .215, .062])
    camber = lerp(x, [.95, 2.2, 5.14], [.050, .030, .008]) * 4 * c * (1 - c)
    # Four-digit thickness form, closed at the trailing edge, with a sharper nose than the classic one.
    t = thick * 5 * (.2600 * math.sqrt(c) - .0720 * c - .3516 * c * c + .2843 * c ** 3 - .1207 * c ** 4)
    mean = y_le + (y_te - y_le) * c + camber
    return mean + t, mean - t


def root_x(z):
    """How far out the body gives way to the wing."""
    return lerp(z, [WING_ROOT_Z, -2.35, -1.7, -.6, 5], [.955, 1.10, 1.215, 1.28, 1.28])


# ---------------------------------------------------------------- the section curves

class Track:
    """A key point's path along the body."""

    def __init__(self, rows, kind=Akima1DInterpolator):
        z = np.array([r[0] for r in rows]) + AFT
        self.f = kind(z, np.array([r[1:] for r in rows], float))
        self.lo, self.hi = z[0], z[-1]

    def __call__(self, z):
        return self.f(min(self.hi, max(self.lo, z)))


def ellipse_keys(row, angles):
    _, cy, a, b = row
    return [(a * math.sin(math.radians(t)), cy + b * math.cos(math.radians(t))) for t in angles]


def _tracks():
    upper, fore, lower = {}, {}, {}
    for row in NOSE[:-1]:
        upper[row[0]] = ellipse_keys(row, KEY_ANGLE)
        fore[row[0]] = ellipse_keys(row, FORE_ANGLE)
    upper.update(UPPER)
    fore.update(FORE)
    lower.update(LOWER)

    def make(table, count):
        return [Track([(z, *table[z][k]) for z in sorted(table) if table[z][k] is not None]) for k in range(count)]
    return make(upper, 8), make(lower, 6), make(fore, 4)


T_UPPER, T_LOWER, T_FORE = _tracks()
_sill = np.array(SILL)
SILL_X = PchipInterpolator(_sill[:, 0] + AFT, _sill[:, 1] ** 2)
SILL_Y = PchipInterpolator(_sill[:, 0] + AFT, _sill[:, 2])
_top = np.array(CANOPY_TOP)
TOP_Y = PchipInterpolator(_top[:, 0] + AFT, _top[:, 1])


def hermite(keys, s, start=None, end=None):
    """A smooth curve through 2D keys at parameters s (whole numbers land on the keys)."""
    k = np.array(keys, float)
    n = len(k)
    h = np.maximum(np.linalg.norm(np.diff(k, axis=0), axis=1), 1e-9)
    d = np.diff(k, axis=0) / h[:, None]
    m = np.zeros_like(k)
    for i in range(1, n - 1):
        m[i] = (d[i - 1] * h[i] + d[i] * h[i - 1]) / (h[i] + h[i - 1])
    m[0] = d[0] if start is None else start
    m[-1] = d[-1] if end is None else end
    s = np.clip(np.asarray(s, float), 0, n - 1)
    i = np.minimum(s.astype(int), n - 2)
    t = (s - i)[:, None]
    L = h[i][:, None]
    return ((2 * t ** 3 - 3 * t ** 2 + 1) * k[i] + (t ** 3 - 2 * t ** 2 + t) * L * m[i]
            + (-2 * t ** 3 + 3 * t ** 2) * k[i + 1] + (t ** 3 - t ** 2) * L * m[i + 1])


def in_canopy(z):
    return Z_CANOPY[0] + AFT < z < Z_CANOPY[1] + AFT


def root_points(z):
    """Upper and lower wing root at a body station; one point ahead of the wing."""
    p = z - AFT
    if p <= WING_ROOT_Z:
        a = T_UPPER[7](z)
        # Run into the tip of the wing root without a step.
        w = min(1., max(0., (p - Z_MERGE) / (WING_ROOT_Z - Z_MERGE)))
        tip = np.array([.955, wing_surface(.955, WING_ROOT_Z)[0]])
        a = np.array([.80, .47]) * (1 - w) + tip * w + np.array([.012, 0]) * math.sin(math.pi * w) if p > Z_MERGE else a
        return a, a
    if p <= HINGE_ROOT_Z:
        x = root_x(p)
        u, l = wing_surface(x, p)
        return np.array([x, u]), np.array([x, l])
    w = (p - HINGE_ROOT_Z) / (Z_TAIL - HINGE_ROOT_Z)
    x = root_x(HINGE_ROOT_Z)
    u, l = wing_surface(x, HINGE_ROOT_Z)
    s = w * w * (3 - 2 * w)
    return np.array([x + (1.17 - x) * s, u + (-.20 - u) * s]), np.array([x + (1.17 - x) * s, l + (-.36 - l) * s])


def upper_curve(z, s):
    keys = [T_UPPER[k](z) for k in range(8)]
    if in_canopy(z):
        keys[0] = np.array([math.sqrt(max(0., float(SILL_X(z)))), float(SILL_Y(z))])
    else:
        keys[0] = np.array([0., keys[0][1]])
    keys[7] = root_points(z)[0]
    p = z - AFT
    wing = min(1., max(0., (p - WING_ROOT_Z) / .5)) * min(1., max(0., (Z_TAIL - p) / .8))
    natural = keys[7] - keys[6]
    natural = natural / max(np.linalg.norm(natural), 1e-9)
    end = natural * (1 - wing) + np.array([1., -.10]) * wing
    start = None if in_canopy(z) else (1, 0)
    return hermite(keys, s, start, end)


def lower_curve(z, s):
    keys = [T_LOWER[k](z) for k in range(6)]
    p = z - AFT
    if p > Z_MERGE:
        keys[0] = root_points(z)[1]
    keys[5] = np.array([0., keys[5][1]])
    wing = min(1., max(0., (p - WING_ROOT_Z) / .5))
    d = keys[1] - keys[0]
    d = d / np.linalg.norm(d)
    return hermite(keys, s, d * (1 - wing) + np.array([-1., .06]) * wing, (-1, 0))


def fore_curve(z, s):
    keys = [T_FORE[k](z) for k in range(4)]
    keys[0] = root_points(z)[0]
    keys[3] = np.array([0., keys[3][1]])
    return hermite(keys, s, None, (-1, 0))


def glass_section(z, q):
    """The canopy at a station: q runs 0 at the sill to 1 at the crown."""
    x, y = math.sqrt(max(0., float(SILL_X(z)))), float(SILL_Y(z))
    top = float(TOP_Y(z))
    a = np.asarray(q, float) * math.pi / 2
    bulge = 1 + .10 * np.sin(2 * a) * min(1., (top - y) / .35)
    return np.stack([x * np.cos(a) * bulge, y + (top - y) * np.sin(a) ** .93], 1)


def arc(curve, z, s):
    """Distance along a section curve from its start to each parameter, independent of the level."""
    fine = np.linspace(0, s[-1], 281)
    p = curve(z, fine)
    d = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(p, axis=0), axis=1))])
    return np.interp(s, fine, d)


def leaves(poly, h, dirs):
    """How far each ray from h runs before it first crosses a closed outline; nothing where h is outside it."""
    a = np.asarray(poly, float) - h
    b = np.roll(a, -1, 0)
    e = b - a
    out = np.zeros(len(dirs))
    cross = lambda p, q: p[..., 0] * q[..., 1] - p[..., 1] * q[..., 0]
    for i, d in enumerate(np.asarray(dirs, float)):
        det = cross(d, e)
        with np.errstate(divide='ignore', invalid='ignore'):
            t, u = cross(a, e) / det, cross(a, d) / det
        hit = np.sort(t[(np.abs(det) > 1e-12) & (u >= 0) & (u < 1) & (t > 1e-9)])
        out[i] = hit[0] if len(hit) % 2 else 0.
    return out


def moulded(ring, host, h, k, out, n):
    """A fairing's section drawn out to meet the skin it stands on. Seen from h, a point inside both, its outline is
    as far out as the fairing or the skin, whichever is further, and where the two are within k of each other it
    swells to run into the skin without a corner. Corners are shared between the two sides of the direction `out`:
    n on each, from there round to where the fairing goes into the skin, so that this edge is one clean line from
    station to station, and three more under the skin."""
    fine = 241
    dirs = lambda a: np.column_stack([np.sin(a), np.cos(a)])
    lobes = []
    for way in (1, -1):
        a = out + way * np.linspace(0, math.pi, fine)
        rc = leaves(ring[:-1], h, dirs(a))
        if host is None:
            rh, r = np.zeros(fine), rc
        else:
            rh = leaves(host, h, dirs(a))
            d = rh - rc
            r = np.where(d >= k, rc, np.where(d <= -k, rc, np.maximum(rc, rh) + np.maximum(0, k - np.abs(d)) ** 2 / (4 * max(k, 1e-6)))) - .0015 * (d > 0)
        seen = np.flatnonzero(r > rh)
        if not len(seen):
            lobes.append(np.repeat(h[None] + dirs(a[:1]) * max(0, min(rc[0], rh[0] - .015)), n + 1, 0))
            continue
        a0, a1 = seen[0], seen[-1]
        p = h + dirs(a) * r[:, None]
        run = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(p[a0:a1 + 1], axis=0), axis=1))])
        t = np.linspace(0, run[-1], n)
        line = np.column_stack([np.interp(t, run, p[a0:a1 + 1, c]) for c in (0, 1)])
        # One more corner just past the edge, under the skin.
        e = min(a1 + 8, fine - 1)
        sunk = h + dirs(a[e:e + 1]) * (max(0, min(rh[e], r[a1]) - .02) if host is not None else r[e])
        lobes.append(np.concatenate([line, sunk]))
    middle = (lobes[0][-1:] + lobes[1][-1:]) / 2 if host is not None else lobes[0][-1:]
    p = np.concatenate([lobes[1][:0:-1], lobes[1][:1], lobes[0], middle])
    return np.concatenate([p, p[:1]])


# The parachute housing: station, top, half width, bottom.
CHUTE = [(4.30, .730, .185, .22), (4.70, .752, .192, .205), (5.0, .730, .182, .22), (5.5, .650, .158, .25), (5.95, .575, .135, .26), (6.05, .560, .125, .275), (6.12, .535, .105, .30), (6.165, .49, .065, .345), (6.18, .44, .02, .40)]


def chute_section(z, grow=0., sides=48):
    top, w, bottom = (lerp(z, [r[0] for r in CHUTE], [r[k] for r in CHUTE]) for k in (1, 2, 3))
    cy, h, e = (top + bottom) / 2, (top - bottom) / 2, 2 / 2.9
    a = np.linspace(0, math.tau, sides + 1)[:-1]
    return np.column_stack([(w + grow) * np.sign(np.sin(a)) * np.abs(np.sin(a)) ** e, cy + (h + grow) * np.sign(np.cos(a)) * np.abs(np.cos(a)) ** e])


def section(z):
    """The outline of the starboard half of the aircraft at a station: body and fixed wing, closed on the centre line."""
    p = z - AFT
    up, low = upper_curve(z, np.linspace(0, 7, 71)), lower_curve(z, np.linspace(0, 5, 51))
    wing = np.zeros((0, 2))
    if WING_ROOT_Z < p < HINGE_ROOT_Z:
        x = np.linspace(root_x(p), min(2.6, LE_X + (p - LE_Z) / SWEEP - .001), 24)[1:]
        if x[-1] > root_x(p):
            w = np.array([wing_surface(v, p) for v in x])
            wing = np.concatenate([np.column_stack([x, w[:, 0]]), np.column_stack([x, w[:, 1]])[::-1]])
    elif p >= HINGE_ROOT_Z:
        wing = (up[-1:] + low[:1]) / 2 + [.05 * min(1, (p - HINGE_ROOT_Z) / (Z_TAIL - HINGE_ROOT_Z) * 2), 0]
    return np.concatenate([up, wing, low, [[-.3, low[-1, 1]], [-.3, up[0, 1]]]])


# ---------------------------------------------------------------- triangles

class Charts(dict):
    """The atlas pieces: a name, its extent in metres of surface, and its share of the density."""

    def grow(self, name, points, density=1.0):
        lo, hi = points.min(0), points.max(0)
        if name in self:
            c = self[name]
            c['lo'], c['hi'] = np.minimum(c['lo'], lo), np.maximum(c['hi'], hi)
        else:
            self[name] = dict(lo=lo, hi=hi, density=density)


class Part:
    """Triangles of one library asset as loose corners: position, chart coordinate, finish, smoothing."""

    def __init__(self, charts, pivot=None):
        self.charts, self.pivot = charts, pivot
        self.P, self.S, self.C, self.M, self.G, self.K, self.Q = [], [], [], [], [], [], []
        self.groups = 0

    def triangles(self, p, s, chart, material='typhoon', crease=40, group=None, closed=None, density=1.0):
        p = np.asarray(p, float).reshape(-1, 3, 3)
        q = p if closed is None else np.asarray(closed, float).reshape(-1, 3, 3)
        size = np.linalg.norm(np.cross(p[:, 1] - p[:, 0], p[:, 2] - p[:, 0]), axis=1)
        keep = size > 1e-9
        if chart in SWATCHES:
            s = np.zeros((len(p), 3, 2))
            self.charts.grow('sw:' + chart, np.array([[-.05, -.05], [.05, .05]]), .5)
            chart = 'sw:' + chart
        else:
            s = np.asarray(s, float).reshape(-1, 3, 2)
            self.charts.grow(chart, s.reshape(-1, 2), density)
        if group is None:
            self.groups += 1
            group = self.groups
        n = int(keep.sum())
        self.P.append(p[keep]), self.S.append(s[keep]), self.Q.append(q[keep])
        self.C += [chart] * n
        self.M += [material] * n
        self.G += [group] * n
        self.K += [crease] * n
        return group

    def grid(self, P, S=None, chart='grey', keep=None, flip=False, closed=None, toward=None, **kw):
        """A sheet of quads P[i][j]; faces look along (P[i+1]-P[i]) x (P[.][j+1]-P[.][j]) unless flipped,
        or whichever way agrees with `toward` when that is given."""
        P = np.asarray(P, float)
        n, m = P.shape[:2]
        i, j = np.meshgrid(np.arange(n - 1), np.arange(m - 1), indexing='ij')
        if keep is not None:
            i, j = i[keep], j[keep]
        i, j = i.ravel(), j.ravel()
        a, b, c, d = i * m + j, (i + 1) * m + j, (i + 1) * m + j + 1, i * m + j + 1
        flat = P.reshape(-1, 3)
        # Split each quad along its shorter diagonal.
        short = np.linalg.norm(flat[a] - flat[c], axis=1) <= np.linalg.norm(flat[b] - flat[d], axis=1) + 1e-9
        t = np.where(short[:, None], np.stack([a, b, c, a, c, d], 1), np.stack([a, b, d, b, c, d], 1)).reshape(-1, 3)
        if toward is not None:
            q = flat[t]
            flip = float(np.cross(q[:, 1] - q[:, 0], q[:, 2] - q[:, 0]).sum(0) @ np.asarray(toward, float)) < 0
        if flip:
            t = t[:, ::-1]
        S = None if S is None else np.asarray(S, float).reshape(-1, 2)[t]
        Q = None if closed is None else np.asarray(closed, float).reshape(-1, 3)[t]
        return self.triangles(flat[t], S, chart, closed=Q, **kw)

    def polygon(self, points, chart, toward, **kw):
        """A flat simple outline, filled, looking along `toward`."""
        p = np.asarray(points, float)
        toward = np.asarray(toward, float)
        axis = int(np.argmax(np.abs(toward)))
        u, v = [(1, 2), (2, 0), (0, 1)][axis]
        plan = [(a, b) for a, b in p[:, (u, v)]]
        order = clockwise(plan)
        reverse = order[0] != plan[0] or order[1] != plan[1]
        t = np.array(triangulate(order))
        if reverse:
            t = len(plan) - 1 - t
        tri = p[t]
        n = np.cross(tri[:, 1] - tri[:, 0], tri[:, 2] - tri[:, 0]).sum(0)
        if n @ toward < 0:
            tri = tri[:, ::-1]
        return self.triangles(tri, None if chart in SWATCHES else tri[..., (u, v)], chart, **kw)

    def pieces(self, shapes, material='typhoon', move=None):
        """Solids from shapes.py; a piece's material names its finish."""
        for s in shapes:
            v = np.array(s['vertices'], float)
            if move is not None:
                v = move(v)
            t = np.array([f for face in s['faces'] for f in fan(face)])
            self.triangles(v[t], None, s['material'], material if s['material'] != 'rubber' else 'rubber', crease=50 if s['smooth'] else 1)

    def mirrored(self, chart_map=lambda name: name):
        """The other side: x turned round, winding kept outward, charts renamed so lettering is not reversed."""
        o = Part(self.charts, None if self.pivot is None else mirror_pivot(self.pivot))
        o.groups = self.groups
        for p, s, q in zip(self.P, self.S, self.Q):
            f = np.array([-1, 1, 1.])
            o.P.append((p * f)[:, ::-1]), o.Q.append((q * f)[:, ::-1]), o.S.append((s * [-1, 1] if len(s) else s)[:, ::-1])
        o.C = [chart_map(c) for c in self.C]
        o.M, o.G, o.K = list(self.M), list(self.G), list(self.K)
        if not len(o.C):
            return o
        S, at = np.concatenate(o.S), np.array(o.C)
        for name in dict.fromkeys(o.C):
            source = self.C[o.C.index(name)]
            if name == source:            # shared by both sides: the same texels, mirrored
                S[at == name] *= [-1, 1]
            else:
                self.charts.grow(name, S[at == name].reshape(-1, 2), self.charts[source]['density'])
        o.S = [S]
        return o

    def absorb(self, other):
        self.P += other.P
        self.S += other.S
        self.Q += other.Q
        self.C += other.C
        self.M += other.M
        self.G += [g + self.groups for g in other.G]
        self.K += other.K
        self.groups += other.groups

    def arrays(self):
        return dict(P=np.concatenate(self.P), S=np.concatenate(self.S), Q=np.concatenate(self.Q), C=np.array(self.C), M=np.array(self.M),
                    G=np.array(self.G), K=np.array(self.K, float), pivot=self.pivot)


def mirror_pivot(p):
    """A hinge on the other side. The axis is reflected so that a positive angle moves both the same way
    about +X, and opens both outward about the other two axes."""
    a = p['axis']
    out = dict(point=[-p['point'][0], *p['point'][1:]], axis=[a[0], -a[1], -a[2]], range=p['range'])
    if 'parent' in p:
        out['parent'] = p['parent'][:-2] + '_l'
    return out


def other_side(name):
    return name.replace('_R', '_L')


def loops(quads):
    """The outlines left when these quads are taken out of a skin, each in order."""
    key = lambda p: tuple(np.round(p, 6))
    edges, point = {}, {}
    for q in quads:
        q = [p for i, p in enumerate(q) if np.linalg.norm(p - q[i - 1]) > 1e-7]
        for i, p in enumerate(q):
            a, b = key(p), key(q[(i + 1) % len(q)])
            point[a] = p
            if (b, a) in edges:
                del edges[(b, a)]
            else:
                edges[(a, b)] = True
    follow = {a: b for a, b in edges}
    out = []
    while follow:
        start, at = next(iter(follow.items()))
        del follow[start]
        loop = [start]
        while at != start:
            loop.append(at)
            at = follow.pop(at)
        out.append(np.array([point[k] for k in loop]))
    return out


def grid_quads(P, keep):
    P = np.asarray(P, float)
    return [np.array([P[i, j], P[i + 1, j], P[i + 1, j + 1], P[i, j + 1]]) for i, j in zip(*np.nonzero(keep))]


# ---------------------------------------------------------------- the airframe

LEVELS = {  # counts for the hero, the middle and the far level
    'step': (.185, .60, .85), 'upper': (3, 2, 1), 'lower': (3, 2, 1), 'span': (12, 5, 3), 'glass': (9, 5, 3), 'round': (40, 15, 8), 'small': (10, 6, 5),
    'fin': (9, 4, 3), 'chord': (15, 9, 3), 'tyre': (24, 12, 8),
}


class Typhoon:
    def __init__(self, level=0, charts=None):
        self.level, self.q = level, {k: v[level] for k, v in LEVELS.items()}
        self.charts = Charts() if charts is None else charts
        self.parts = {}
        self.stations()

    # Stations along the body: the ones a feature needs, and enough between them to hold the curve.
    def stations(self):
        z = lambda *v: [a + AFT for a in v]
        must = z(-8.48, Z_CANOPY[0], -4.95, Z_LIP, Z_MERGE, WING_ROOT_Z, Z_CANOPY[1], HINGE_ROOT_Z, Z_TAIL)
        if self.level < 2:
            must += z(-8.46, -8.40, -8.28, -6.45, -6.20, -6.14, -6.04, -2.44, -2.50, -2.60, -3.0, WING_ROOT_Z + .012, WING_ROOT_Z + .05, WING_ROOT_Z + .13, -2.05)
            must += [.70, 1.70, -1.08]
        if self.level == 0:
            must += z(-6.21, -6.17, -2.385, -2.41, WING_ROOT_Z + .027, WING_ROOT_Z + .085)
        must = sorted(set(round(v, 5) for v in must))
        out = [must[0]]
        for a, b in zip(must, must[1:]):
            step = self.q['step'] * (1 if b < 0 else 1.6 if self.level < 2 else 1.6)
            n = max(1, round((b - a) / step))
            out += [a + (b - a) * k / n for k in range(1, n + 1)]
        self.z = np.array(out)

    def at(self, z):
        i = int(np.argmin(np.abs(self.z - z - AFT)))
        assert abs(self.z[i] - z - AFT) < 1e-4, z
        return i

    def columns(self, keys, per, extra=()):
        s = {round(k / per, 5) for k in range((keys - 1) * per + 1)} | set(extra)
        return np.array(sorted(s))

    def body(self):
        """The closed skin of nose, spine, intake and centre body, with the fixed wing, as jet_body."""
        half = Part(self.charts)
        z, lod = self.z, self.level
        su = self.columns(8, self.q['upper']) if lod < 2 else np.array([0, 1, 2, 3, 4, 5.5, 7.])
        sl = self.columns(6, self.q['lower'], (2.16667, 2.83333, 3.08, 3.2, 3.5, 4.6) if lod == 0 else (3.5, 4.6)) if lod < 2 else np.array([0, 1.3, 2.4, 3.4, 5.])
        sf = self.columns(4, self.q['lower']) if lod < 2 else np.array([0, 1.5, 3.])
        iws, icr, ilip, im, ile, ih, it = (self.at(v) for v in (*Z_CANOPY, Z_LIP, Z_MERGE, WING_ROOT_Z, HINGE_ROOT_Z, Z_TAIL))
        put = lambda c, zz: np.column_stack([c, np.full(len(c), zz)])
        U = np.array([put(upper_curve(v, su), v) for v in z])
        L = np.array([put(lower_curve(v, sl), v) for v in z[ilip:]])
        F = np.array([put(fore_curve(v, sf), v) for v in z[:im + 1]])
        F[:, 0] = U[:im + 1, -1]
        L[im - ilip:ile - ilip + 1, 0] = U[im:ile + 1, -1]
        # Chart coordinates: distance along the body, and round the section from the wing root.
        SU = np.array([np.column_stack([np.full(len(su), v), arc(upper_curve, v, su)[-1] - arc(upper_curve, v, su)]) for v in z])
        SL = np.array([np.column_stack([np.full(len(sl), v), -arc(lower_curve, v, sl)]) for v in z[ilip:]])
        SF = np.array([np.column_stack([np.full(len(sf), v), -arc(fore_curve, v, sf)]) for v in z[:im + 1]])
        skin = half.grid(U, SU, 'top_R', crease=50)
        half.grid(F, SF, 'chin_R', crease=50, group=skin)
        self.U, self.L, self.su, self.sl, self.ilip = U, L, su, sl, ilip

        # Wells: cut on grid lines, walled and roofed from inside; the pieces cut out become doors.
        self.doors = {}
        keep = np.ones((len(L) - 1, len(sl) - 1), bool)
        wing_keep = None
        if lod < 2:
            r0, r1 = (int(np.argmin(np.abs(z - v))) for v in (.70, 1.70))
            n0, n1 = self.at(-3.0), int(np.argmin(np.abs(z + 1.08)))
            # Cut where the skin turns, so that each piece is nearly flat: the wing's underside goes with the leg, the side
            # of the body is a panel hinged to the end of that, and the belly with its lower corner is the door.
            c_leg, c_side, c_nose = (int(np.argmin(np.abs(sl - v))) for v in (.34, 2.1, 4.6))
            main, nose = np.zeros_like(keep), np.zeros_like(keep)
            main[r0 - ilip:r1 - ilip, :c_nose] = True
            nose[n0 - ilip:n1 - ilip, c_nose:] = True
            keep &= ~main & ~nose
        half.grid(L, SL, 'belly_R', keep=keep, crease=50, group=skin)

        # The wing: rows are the body stations it grows from, columns run out along the span.
        rows = z[ile:ih + 1] - AFT
        inner = np.array([0, .25, .6, 1.0])
        x1 = root_x(HINGE_ROOT_Z)
        if lod < 2:
            n = self.q['span']
            spans = np.concatenate([[0, .07, .28] if lod == 0 else [0, .2], [SLAT_X[0] - x1, WELL_X - x1],
                                    (SLAT_X[0] - x1) + (SLAT_X[1] - SLAT_X[0]) * np.linspace(0, 1, n - lod)[1:], [TIP_X - x1]])
        else:
            spans = np.array([0, (TIP_X - x1) * .5, TIP_X - x1])
        frac = spans / (TIP_X - x1)
        row_s = self.at(-2.05) - ile if lod < 2 else 1
        W = np.zeros((2, len(rows), len(frac), 3))
        SW = np.zeros((2, len(rows), len(frac), 2))
        for i, zz in enumerate(rows):
            xr = root_x(zz)
            c0 = (zz - wing_le(xr)) / (wing_hinge(xr) - wing_le(xr)) if i else 0.
            cs0 = (rows[row_s] - wing_le(root_x(rows[row_s]))) / (wing_hinge(root_x(rows[row_s])) - wing_le(root_x(rows[row_s])))
            for j, u in enumerate(frac):
                x = xr + (TIP_X - xr) * u
                if j == 0:
                    p = zz
                else:
                    le, hz = wing_le(x), wing_hinge(x)
                    cs = lerp(x, [xr, SLAT_X[0], 3.2, SLAT_X[1], TIP_X], [cs0, .150, .165, .235, .24])
                    c = c0 * cs / cs0 if c0 <= cs0 else 1 - (1 - c0) * (1 - cs) / (1 - cs0)
                    p = le + c * (hz - le)
                up, lo = wing_surface(x, p)
                if i == 0:
                    up = lo = (up + lo) / 2
                W[0, i, j], W[1, i, j] = (x, up, p + AFT), (x, lo, p + AFT)
                SW[0, i, j] = SW[1, i, j] = (p + AFT, x)
        W[0, :, 0], W[1, :, 0] = U[ile:ih + 1, -1], L[ile - ilip:ih - ilip + 1, 0]
        n, m = W.shape[1:3]
        cut = np.ones((n - 1, m - 1), bool)
        under = cut.copy()
        if lod < 2:
            j0, j1 = int(np.argmin(np.abs(spans - (SLAT_X[0] - x1)))), m - 2
            cut[:row_s, j0:j1] = under[:row_s, j0:j1] = False
            j_well = int(np.argmin(np.abs(spans - (WELL_X - x1))))
            under[r0 - ile:r1 - ile, :j_well] = False
        half.grid(W[0], SW[0], 'wingtop_R', keep=cut, group=skin, crease=50)
        half.grid(W[1], SW[1], 'wingbelow_R', keep=under, group=skin, crease=50, flip=True)
        self.W = W
        if lod < 2:
            self.slat(half, W, SW, row_s, j0, j1)
            # The wing's grid runs the other way round from the body's, so its quads are turned to look down as well.
            wing = [q[::-1] for q in grid_quads(W[1], ~under & (np.arange(n - 1)[:, None] >= row_s))]
            self.doors['wing'] = wing
            column = np.arange(len(sl) - 1)
            self.doors['root'] = grid_quads(L, main & (column < c_leg))
            self.doors['side'] = grid_quads(L, main & (column >= c_leg) & (column < c_side))
            self.doors['main'] = grid_quads(L, main & (column >= c_side))
            belly = L[r0 - ilip:r1 - ilip + 1]
            self.door_grid, self.side_grid = belly[:, c_side:c_nose + 1], belly[:, c_leg:c_side + 1]
            self.leg_grid = np.concatenate([W[1][r0 - ile:r1 - ile + 1, j_well:0:-1], belly[:, :c_leg + 1]], 1)
            # The roof is laid in strips from front to rear, so that it follows the hollow where wing and body meet.
            front, rear = (np.concatenate([L[r - ilip, c_nose::-1], W[1][r - ile, 1:j_well + 1]]) for r in (r0, r1))
            strips = [np.array([front[k], rear[k], rear[k + 1], front[k + 1]]) for k in range(1, len(front) - 2)]
            strips += [np.concatenate([L[r0 - ilip:r1 - ilip + 1, c_nose], [rear[1], front[1]]]), np.concatenate([W[1][r0 - ile:r1 - ile + 1, j_well], [rear[-2], front[-2]]])]
            self.well(half, [q[::-1] for q in wing + self.doors['root'] + self.doors['side'] + self.doors['main']], self.main_roof, 'bay', strips)
            self.doors['nose'] = grid_quads(L, nose)
            if lod == 0:
                self.frames(half, front, rear, strips[-2])
        # Hinge face of the wing, its tip, and the rounded side of the root fairing behind it.
        M = lambda a, b: np.stack([a, (a + b) / 2, b], 1)
        half.grid(M(W[0, -1], W[1, -1]), None, 'gap', toward=(0, 0, 1))
        half.grid(M(W[0, :, -1], W[1, :, -1]), None, 'grey', toward=(1, 0, 0))
        a, b = U[ih:, -1], L[ih - ilip:, 0]
        side = M(a, b)
        side[1:, 1, 0] += .05 * np.minimum(1, np.arange(1, len(a)) / max(1, len(a) - 1) * 2)
        ss = np.stack([SU[ih:, -1] + [0, -.0], SU[ih:, -1] - [0, .08], SU[ih:, -1] - [0, .16]], 1)
        half.grid(side, ss - [0, 3.0], 'flank_R', group=skin, crease=50)

        # The intake: lip, two ducts that close down and go dark, and the splitter between them.
        self.intake(half, L, SL, F, sf, im)
        self.skin_group = skin
        body = Part(self.charts)
        body.absorb(half)
        body.absorb(half.mirrored(other_side))
        # The two halves are one skin: share the smoothing across the centre line.
        side_groups = half.groups
        body.G = [g if g <= side_groups else (g - side_groups if g - side_groups == skin else g) for g in body.G]

        ring = np.concatenate([U[it], side[-1][1:2], L[-1]])
        ring = np.concatenate([ring, (ring[1:-1] * [-1, 1, 1])[::-1]])
        self.collar(body, ring)
        self.sill = np.concatenate([U[iws:icr + 1, 0], (U[iws + 1:icr, 0] * [-1, 1, 1])[::-1]])
        self.rows_canopy = z[iws:icr + 1]
        if lod < 2:
            nose_quads = [q[::-1] for q in self.doors['nose']]
            both = nose_quads + [(q * [-1, 1, 1])[::-1] for q in nose_quads]
            self.well(body, both, lambda p: [p[0], .19, p[2]], 'bay')
        if lod < 2:
            self.tub(body)
        self.parts['jet_body'] = body
        self.fittings(body)
        self.tail(body)
        self.fin(body)
        self.canopy(body)
        if lod < 2:
            self.cockpit(body)

    def collar(self, body, ring):
        """The end of the fuselage: a sleeve carried back over the engine shrouds to a straight edge. Where the
        belly stands out beyond the shroud, the sleeve draws in and runs further aft, so that no gap is left."""
        cx, cy, reach, inside = .50, -.06, .541, .506
        xy = np.column_stack([np.abs(ring[:, 0]), ring[:, 1]])
        x, y = xy.T
        around = lambda rr: np.array([(cx + rr * math.sin(a), cy + rr * math.cos(a)) for a in np.linspace(0, math.tau, 145)[:-1]])
        # Seen from between them, the edge follows the shroud or the parachute housing, whichever stands out further.
        def follow(grow):
            out = np.empty_like(xy)
            low = (x < cx) & (y < cy)
            c = np.array([cx, cy])
            d = xy - c
            out[:] = c + d / np.linalg.norm(d, axis=1)[:, None] * (reach + grow)
            # Between the engines the belly rises only to the line of the keel.
            out[low] = np.column_stack([x[low], cy - np.maximum(np.sqrt(np.maximum(0, (reach + grow) ** 2 - (x[low] - cx) ** 2)), .33 + grow)])
            top = (x < cx) & (y > .1)
            h = np.array([.12, .42])
            d = xy[top] - h
            d = d / np.linalg.norm(d, axis=1)[:, None]
            far = np.maximum(leaves(around(reach + grow), h, d), leaves(chute_section(4.78, .014 + grow), h, d))
            out[top] = h + d * np.maximum(far, .02)[:, None]
            out[x < 1e-9, 0] = 0
            return out
        target = follow(0.)
        out = np.maximum(0, np.hypot(*(xy - target).T) - .004)
        length = .15 + ndimage.gaussian_filter1d(np.minimum(.34, out * 1.8), 2 if self.level == 0 else 1, mode='wrap')
        self.collar_shape = (xy[:len(ring) // 2 + 1], target[:len(ring) // 2 + 1], length[:len(ring) // 2 + 1])
        sign = np.where(ring[:, 0] < 0, -1., 1.)
        rows = [ring]
        for t in {0: (.12, .3, .55, .8, 1), 1: (.4, 1), 2: (1,)}[self.level]:
            k = (1 - (1 - t) ** 1.7)
            p = xy * (1 - k) + target * k
            rows.append(np.column_stack([p[:, 0] * sign, p[:, 1], ring[:, 2] + length * t]))
        # The lip turns in to the shroud, and the end of the body is closed ahead of the jet pipes.
        p = follow(inside - reach)
        turned = [np.column_stack([p[:, 0] * sign, p[:, 1], v]) for v in (rows[-1][:, 2], np.full(len(p), 4.46 + AFT))]
        rows += turned if self.level < 2 else turned[1:]
        rows = np.array(rows)
        run = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(ring, axis=0), axis=1))])
        loop = np.concatenate([rows, rows[:, :1]], 1)
        run = np.append(run, run[-1] + np.linalg.norm(ring[-1] - ring[0]))
        S = np.stack([loop[..., 2], np.repeat(run[None], len(loop), 0)], -1)
        # The sleeve is painted; its lip is in shadow.
        last = len(loop) - (2 if self.level < 2 else 1)
        way = self._inward(loop)
        body.grid(loop[:last], S[:last], 'collar', crease=50, flip=way)
        body.grid(loop[last - 1:], None, 'gap', crease=30, flip=way)
        body.polygon(rows[-1], 'gap', (0, 0, 1))

    def sleeve(self, z):
        """The outline of the starboard half where the sleeve runs back over the shroud."""
        start, end, length = self.collar_shape
        t = np.clip((z - Z_TAIL - AFT) / length, 0, 1)
        k = (1 - (1 - t) ** 1.7)[:, None]
        p = start * (1 - k) + end * k
        return np.concatenate([p, [[-.3, p[-1, 1]], [-.3, p[0, 1]]]])

    @staticmethod
    def _inward(P):
        """Whether a tube's sheet, as grid() would wind it, looks towards its own middle."""
        a, b, d = P[0, :-1], P[1, :-1], P[0, 1:]
        n = np.cross(b - a, d - a)
        return bool((n * (a - P[0, :-1].mean(0)) * [1, 1, 0]).sum() < 0)

    def slat(self, half, W, SW, row_s, j0, j1):
        """Cut the slat off the leading edge: a cove behind it, ribs at its ends, and the slat as a part."""
        top, low = W[0], W[1]
        M = lambda a, b: np.stack([a, (a + b) / 2 + [0, 0, .035], b], 1)
        half.grid(M(top[row_s, j0:j1 + 1], low[row_s, j0:j1 + 1]), None, 'gap', toward=(0, 0, -1))
        for j, way in ((j0, 1), (j1, -1)):
            # The mid point of the cove belongs to the rib too.
            rib = np.stack([top[:row_s + 1, j], (top[:row_s + 1, j] + low[:row_s + 1, j]) / 2, low[:row_s + 1, j]], 1)
            rib[-1, 1] += [0, 0, .035]
            half.grid(rib, None, 'grey', toward=(way, 0, 0))
        gap = .006
        a, b = W[0, :row_s + 1, j0:j1 + 1].copy(), W[1, :row_s + 1, j0:j1 + 1].copy()
        sa = SW[0, :row_s + 1, j0:j1 + 1]
        inboard, outboard = a[0, 0], a[0, -1]
        axis = outboard - inboard
        axis = axis / np.linalg.norm(axis)
        part = Part(self.charts, dict(point=list(map(float, (a[-1, 0] + b[-1, 0]) / 2)), axis=list(map(float, axis)), range=[0, .42]))
        split = max(1, int(np.argmin(np.abs(a[0, :, 0] - 3.07))))
        for lo, hi in ((0, split), (split, a.shape[1] - 1)):
            u, l, s = a[:, lo:hi + 1].copy(), b[:, lo:hi + 1].copy(), sa[:, lo:hi + 1]
            u[-1, :, 2] -= gap
            l[-1, :, 2] -= gap
            for e, k in ((0, 1), (-1, -2)):
                step = u[:, k] - u[:, e]
                move = step / np.linalg.norm(step, axis=1)[:, None] * gap * .5
                u[:, e] += move
                l[:, e] += move
            g = part.grid(u, s, 'wingtop_R', crease=50)
            part.grid(l, s, 'wingbelow_R', group=g, crease=50, flip=True)
            part.grid(np.stack([u[-1], l[-1]], 1), None, 'gap', toward=(0, 0, 1))
            part.grid(np.stack([u[:, 0], l[:, 0]], 1), None, 'gap', toward=(-1, 0, 0))
            part.grid(np.stack([u[:, -1], l[:, -1]], 1), None, 'gap', toward=(1, 0, 0))
        self.parts['jet_slat_r'] = part

    @staticmethod
    def main_roof(p):
        """The roof of a main well over a point of its rim: clear of the stowed wheel in the body, and close under
        the wing's upper skin outboard. The inner wall leans in, over the tyre."""
        x, z = p[0], p[2]
        if x >= root_x(z - AFT):
            y = wing_surface(x, z - AFT)[0]
        else:
            c = upper_curve(z, np.linspace(5, 7, 41))
            y = np.interp(x, c[:, 0], c[:, 1]) if x > c[0, 0] else c[0, 1]
        return [max(.07, x - .10) if x < .5 else x, min(.18, y - .022), z]

    def well(self, part, quads, over, finish, strips=None):
        """Walls and a roof for a hole in the underside. Quads look down and out of the skin; `over` gives the
        roof's point above each point of the rim, and `strips` divides the roof where one sheet will not do."""
        for loop in loops(quads):
            roof = np.array([over(p) for p in loop])
            ring = np.stack([loop, roof], 1)
            ring = np.concatenate([ring, ring[:1]])
            centre = loop.mean(0)
            a = ring[0, 0] - centre
            n = np.cross(ring[1, 0] - ring[0, 0], [0, 1, 0])
            part.grid(ring, None, finish, flip=bool(n @ a > 0), crease=1)
            for s in [loop] if strips is None else strips:
                part.polygon(np.array([over(p) for p in s]), finish, (0, -1, 0))

    def frames(self, part, front, rear, inner):
        """What the open main well shows: frames under its roof, posts on its end walls and pipes along its inner side."""
        top = lambda p: np.array(self.main_roof(p))
        rim = [k for k in range(1, len(front) - 1)]
        for t in (.18, .39, .61, .82):
            line = np.array([top(front[k] * (1 - t) + rear[k] * t) for k in rim])
            line = line[np.concatenate([[True], np.diff(line[:, 0]) > .02])]
            self.rib(part, line, np.tile([0, -1., 0], (len(line), 1)), (0, 0, 1), .040, .022)
        for edge, way in ((front, 1), (rear, -1)):
            for x in (.32, .56, .80, 1.04):
                y = np.interp(x, edge[:, 0], edge[:, 1])
                a = np.array([x, y + .03, edge[0, 2]])
                self.rib(part, [a, [x, top(a)[1] - .002, a[2]]], np.tile([0, 0, way], (2, 1)), (1, 0, 0), .035, .022)
        p = Pieces()
        # They keep to the ends and the outer side, clear of the stowed tyre.
        z0, z1 = front[0, 2], rear[0, 2]
        for x0, x1, y, z, r, finish in ((.14, 1.16, .02, z0 + .055, .013, 'steel'), (.14, 1.10, -.07, z0 + .05, .009, 'dark'), (.14, 1.16, .05, z1 - .055, .013, 'steel')):
            p.rod('pipe', finish, (x0, y, z), (x1, y, z), r, 6)
        p.rod('pipe', 'steel', (1.12, .10, z0 + .02), (1.12, .10, z1 - .02), .014, 6)
        part.pieces(p)

    def intake(self, half, L, SL, F, sf, im):
        lod, z = self.level, self.z
        lip = L[0]
        m = len(lip)
        roofrow = lambda k: np.column_stack([F[-1][:, 0] * (L[k][0, 0] / F[-1][0, 0]), np.full(len(sf), .47), np.full(len(sf), z[self.ilip + k])])
        roof = np.array([roofrow(k) for k in range(im - self.ilip + 1)])
        roof[:, 0] = L[:len(roof), 0]
        half.grid(roof, None, 'grey', toward=(0, 1, 0))
        wall = np.stack([F[-1], roof[-1]], 1)
        half.grid(wall, None, 'dark', toward=(0, 0, -1))
        # Lip: round the edge, then run aft. The loop goes down the outer wall, along the floor, up the
        # splitter and back along the ceiling.
        s0 = .022
        across = np.linspace(0, 1, len(sf))[::-1]
        outer = np.concatenate([lip, roof[0][::-1]])
        edge = .03
        mid = np.array([.42, .03])
        inner = lip.copy()
        d = mid - lip[:, :2]
        inner[:, :2] += d / np.linalg.norm(d, axis=1)[:, None] * edge
        inner[0, :2] = (lip[0, 0] - .035, .43)
        inner[-1, :2] = (s0, lip[-1, 1] + edge)
        ceiling = np.column_stack([s0 + (inner[0, 0] - s0) * roof[0][::-1][:, 0] / roof[0][0, 0], np.full(len(sf), .43), np.full(len(sf), lip[0, 2])])
        ring = np.concatenate([inner, ceiling])
        front = np.concatenate([lip, roof[0][::-1]])
        rounded = (front + ring) / 2 - [0, 0, .016]
        half.grid(np.stack([front, rounded, ring]), None, 'grey', crease=60, toward=(0, 0, -1))
        rows = [ring]
        count = (9, 5, 2)[lod]
        throat = np.array([.42, .02])
        a = np.arctan2(ring[:, 1] - throat[1], ring[:, 0] - throat[0])
        for k in range(1, count + 1):
            t = k / count
            w = t * t * (3 - 2 * t)
            r = .29
            circle = np.column_stack([.47 + r * np.cos(a), .06 + r * np.sin(a)])
            q = ring[:, :2] * (1 - w) + circle * w
            # The splitter thickens quickly, to house the nose leg between the ducts.
            wedge = min(1, t / .30)
            q[:, 0] = np.maximum(q[:, 0], s0 + (.178 - s0) * wedge * wedge * (3 - 2 * wedge))
            rows.append(np.column_stack([q, np.full(len(q), lip[0, 2] + 1.75 * t)]))
        rows = np.array(rows)
        loop = np.concatenate([rows, rows[:, :1]], 1)
        # Paint inside the mouth, then dark; the duct darkens down its length.
        stop = max(1, count // 3)
        half.grid(loop[:stop + 1], None, 'white', crease=60, flip=True)
        half.grid(loop[stop:stop * 2 + 1], None, 'cockpit', crease=60, flip=True)
        if loop[stop * 2:].shape[0] > 1:
            half.grid(loop[stop * 2:], None, 'black', crease=60, flip=True)
        half.polygon(rows[-1], 'hole', (0, 0, -1))

    def tub(self, body):
        """The cockpit under the glass: a ledge inside the sill, walls and a floor."""
        s = self.sill
        centre = np.array([0, 0, 1.])
        mid = s.mean(0)
        ledge = s.copy()
        ledge[:, 0] *= .90
        ledge[:, 2] = mid[2] + (s[:, 2] - mid[2]) * .985
        ledge[:, 1] -= .012
        lower = ledge.copy()
        lower[:, 0] *= .92
        lower[:, 1] = .93
        ring = np.stack([s, ledge, lower], 1)
        ring = np.concatenate([ring, ring[:1]])
        n = np.cross(ring[1, 0] - ring[0, 0], [0, -1., 0])
        body.grid(ring, None, 'cockpit', flip=bool(n @ (ring[0, 0] - mid) > 0), crease=30)
        body.polygon(lower, 'cockpit', (0, 1, 0))

    def canopy(self, body):
        """The clear shell, with an inner face and an edge, and the opaque hoop and rails that hold it."""
        lod, zs = self.level, self.rows_canopy
        n = self.q['glass']
        q = np.linspace(0, 1, n)
        q2 = np.concatenate([q, 1 + q[1:]])
        full = lambda v, grow=0.: np.array([[x * (1 if k <= 1 else -1), y, v] for k, (x, y) in zip(q2, glass_section(v, np.where(q2 <= 1, q2, 2 - q2)))])
        P = np.array([full(v) for v in zs])
        # Meet the skin exactly at the sill.
        P[:, 0], P[:, -1] = self.U[self.at(Z_CANOPY[0]):self.at(Z_CANOPY[1]) + 1, 0], self.U[self.at(Z_CANOPY[0]):self.at(Z_CANOPY[1]) + 1, 0] * [-1, 1, 1]
        glass = Part(self.charts)
        g = glass.grid(P, None, 'lens', material='canopy', crease=70, flip=True)
        if lod < 2:
            mid = np.array([0, 1.62, 0])
            I = P.copy()
            d = P - mid
            d[..., 2] = 0
            size = np.linalg.norm(d, axis=2, keepdims=True)
            I -= d / np.maximum(size, 1e-6) * np.minimum(.013, size * .5)
            glass.grid(I, None, 'lens', material='canopy', crease=70)
            for j, flip in ((0, False), (-1, True)):
                glass.grid(np.stack([P[:, j], I[:, j]], 1), None, 'lens', material='canopy', flip=flip)
            for i, flip in ((0, True), (-1, False)):
                glass.grid(np.stack([P[i], I[i]], 1), None, 'lens', material='canopy', flip=flip)
        self.parts['jet_canopy'] = glass

        def hoop(z0, z1, grow, depth, finish, lean=0.):
            rings = []
            for v, r in ((z0, -depth), (z0, grow), ((z0 + z1) / 2, grow * 1.25), (z1, grow), (z1, -depth)):
                c = full(v)
                d = c - [0, 1.62, v]
                size = np.linalg.norm(d, axis=1, keepdims=True)
                c = c + d / size * r
                c[:, 2] += lean * (c[:, 1] - 1.55)
                rings.append(c)
            R = np.stack(rings + rings[:1], 1)
            body.grid(R, None, finish, crease=30)
            for i, toward in ((0, (0, -1, 0)), (-1, (0, -1, 0))):
                p = R[i][:-1]
                tri = np.array([[p[0], p[k], p[k + 1]] for k in range(1, len(p) - 1)])
                nrm = np.cross(tri[:, 1] - tri[:, 0], tri[:, 2] - tri[:, 0]).sum(0)
                body.triangles(tri if nrm @ np.array(toward) > 0 else tri[:, ::-1], None, finish)
        a = -4.95 + AFT
        hoop(a - .042, a + .042, .007, .025, 'grey')
        if lod == 0:
            hoop(a + .044, a + .052, .003, .012, 'dark')
        if lod < 2:
            # Sill rail: a flat band just proud of the glass where it meets the skin, all the way round.
            i0 = 1
            for side in (1, -1):
                lo = P[i0:-1, 0] if side > 0 else P[i0:-1, -1]
                base = lo * [1, 1, 1]
                up = np.array([glass_section(v, np.array([.05]))[0] for v in zs[i0:-1]])
                up = np.column_stack([up[:, 0] * side, up[:, 1], zs[i0:-1]])
                out = np.array([side * .006, .003, 0])
                ring = np.stack([base - out * 2, base + out * .5, up + out, up - out * 2, base - out * 2], 1)
                body.grid(ring, None, 'grey', crease=30, flip=side > 0)
                for i, toward in ((0, -1), (-1, 1)):
                    p = ring[i][:4]
                    tri = np.array([[p[0], p[1], p[2]], [p[0], p[2], p[3]]])
                    nrm = np.cross(tri[:, 1] - tri[:, 0], tri[:, 2] - tri[:, 0]).sum(0)
                    body.triangles(tri if nrm[2] * toward > 0 else tri[:, ::-1], None, 'grey')

    # ------------------------------------------------------------ turned and lofted parts

    def turn(self, part, centre, profile, chart, sides=None, start=0., crease=40, closed=True, sweep=math.tau, **kw):
        """A turned surface about the body axis; profile is (z, radius) from the nose back. Faces look out."""
        sides = sides or self.q['round']
        a = start + np.linspace(0, sweep, sides + 1)
        P = np.array([[(centre[0] + r * math.sin(t), centre[1] + r * math.cos(t), centre[2] + z) for t in a] for z, r in profile])
        if sweep == math.tau:
            P[:, -1] = P[:, 0]
        R = max(r for _, r in profile)
        run = np.concatenate([[0], np.cumsum([math.hypot(b[0] - c[0], b[1] - c[1]) for b, c in zip(profile, profile[1:])])])
        S = np.array([[(run[i], R * t) for t in np.linspace(0, sweep, sides + 1)] for i in range(len(profile))])
        return part.grid(P, S, chart, crease=crease, **kw)

    def tail(self, body):
        """Engine shrouds, the brake parachute housing between them, the root fairings and the wingtip pods."""
        lod = self.level
        half = Part(self.charts)
        c = (.50, -.06, AFT)
        shroud = [(4.30, .47), (4.45, .505), (4.62, .510), (4.9, .524), (5.24, .506), (5.30, .502)]
        band = [(5.30, .502), (5.305, .509), (5.40, .505), (5.45, .488), (5.45, .455), (5.30, .450), (4.30, .47)]
        if lod == 2:
            shroud, band = [(4.45, .47), (4.5, .52), (5.3, .502)], [(5.3, .502), (5.42, .44), (4.45, .47)]
        self.turn(half, c, shroud, 'shroud', crease=30)
        self.turn(half, c, band, 'band', crease=30)
        # Root fairing: the blunt end of the wing root that runs on past the trailing edge.
        n, m, side = (16, 23, 10) if lod == 0 else (7, 11, 4) if lod == 1 else (3, 5, 0)
        rows = []
        for k in range(n + 1):
            t = k / n * math.pi
            zz, r = 4.42 - .62 * math.cos(t), math.sin(t) ** .72 if 0 < k < n else 0
            c = np.array([1.125 - .03 * k / n, -.285])
            ring = np.array([(c[0] + .150 * r * math.sin(a), c[1] + .150 * r * math.cos(a)) for a in np.linspace(0, math.tau, m + 1 if lod == 2 or not r else 49)])
            if lod < 2 and r:
                host = section(zz + AFT) if zz < Z_TAIL else self.sleeve(zz + AFT)
                ring = moulded(ring, host, c - [.09 * r, 0], .08 * min(1, r), math.pi / 2, side)
            rows.append(np.column_stack([ring, np.full(m + 1, zz + AFT)]))
        rows = np.array(rows)
        rows[:, -1] = rows[:, 0]
        S = np.array([[(p[2], .15 * a) for a in np.linspace(0, math.tau, m + 1)] for p in rows[:, 0]])
        half.grid(rows, S, 'rootfairing_R', crease=60)
        # The rounded shoulder that the wing's leading edge grows out of.
        if lod < 2:
            m2, side = ((27, 12), (11, 4))[lod]
            rows = []
            for zz, w, h in ((-2.98, 0, 0), (-2.95, .038, .034), (-2.86, .078, .068), (-2.66, .115, .098), (-2.3, .148, .116), (-1.8, .155, .112), (-1.2, .140, .095), (-.5, .105, .070), (.3, .055, .035)):
                x = lerp(zz, [-2.98, -2.3, -1.2, .3], [.90, 1.03, 1.18, 1.25])
                y = lerp(zz, [-2.98, -2.3, -1.2, .3], [.335, .300, .225, .125])
                ring = np.array([(x + w * math.sin(a), y + h * math.cos(a)) for a in np.linspace(0, math.tau, 49 if w else m2 + 1)])
                if w > 0:
                    ring = moulded(ring, section(zz + AFT), np.array([x - .5 * w, y]), min(.09, .9 * w), math.pi / 2, side)
                rows.append(np.column_stack([ring, np.full(m2 + 1, zz + AFT)]))
            rows = np.array(rows)
            rows[:, -1] = rows[:, 0]
            S = np.array([[(p[2], .15 * a) for a in np.linspace(0, math.tau, m2 + 1)] for p in rows[:, 0]])
            half.grid(rows, S, 'shoulder_R', crease=60)
            half.polygon(rows[-1][:-1], 'grey', (0, 0, 1))
        # Wingtip pods. The front halves match; to starboard the end is a flat dispenser, to port a pointed fairing.
        front = [(2.28, 0), (2.30, .028), (2.36, .062), (2.46, .100), (2.62, .140), (2.80, .163), (3.0, .173), (3.2, POD_R)]
        flat = [(4.40, POD_R), (4.53, .172), (4.585, .162), (4.60, .148), (4.60, .0)]
        point = [(4.08, POD_R), (4.24, .170), (4.40, .151), (4.56, .114), (4.68, .068), (4.755, .026), (4.77, 0)]
        if lod == 1:
            front, flat, point = [front[k] for k in (0, 2, 4, 7)], [flat[k] for k in (0, 2, 4)], [point[k] for k in (0, 2, 4, 6)]
        if lod == 2:
            front, flat, point = [(2.28, 0), (2.7, POD_R)], [(4.55, POD_R - .01), (4.60, 0)], [(4.2, POD_R), (4.77, 0)]
        c, sides = (POD_X, -.15, AFT), {0: 22, 1: 10, 2: 5}[lod]
        port, starboard = Part(self.charts), Part(self.charts)
        self.turn(port, c, front + point, 'pod_R', sides=sides, crease=50)
        self.turn(starboard, c, front + flat, 'pod_R', sides=sides, crease=50)
        if lod < 2:
            p = Pieces()
            n = self.q['small']
            for z, a in ((2.80, 40), (4.30, 40), (2.95, 180), (4.35, 160)):       # sensor blisters
                a = math.radians(a)
                p.ellipsoid('blister', 'sensor', (POD_X + .165 * math.sin(a), -.15 + .165 * math.cos(a), z + AFT), (.035, .035, .06), n, n // 2)
            p.ellipsoid('lamp', 'green', (POD_X + .155, -.15, 3.26 + AFT), (.026, .03, .075), n, n // 2)
            half.pieces(p)
        body.absorb(half)
        body.absorb(starboard)
        other = Part(self.charts)
        for side in (half, port):
            other.absorb(side.mirrored(other_side))
        other.C = ['sw:red' if v == 'sw:green' else v for v in other.C]
        self.charts.grow('sw:red', np.array([[-.05, -.05], [.05, .05]]), .5)
        body.absorb(other)

        # Parachute housing: carries the spine back over the nozzles.
        m = (22, 10, 8)[lod]
        rings = []
        for row in (CHUTE if lod < 2 else [CHUTE[0], CHUTE[2], CHUTE[5], CHUTE[7]]):
            p = chute_section(row[0], 0, m)
            p = np.concatenate([p, p[:1]])
            rings.append(np.column_stack([p, np.full(len(p), row[0] + AFT)]))
        rings = np.array(rings)
        rings[:, -1] = rings[:, 0]
        S = np.array([[(r[0, 2], .25 * a) for a in np.linspace(0, math.tau, m + 1)] for r in rings])
        body.grid(rings, S, 'chute', crease=45)
        body.polygon(rings[-1][:-1], 'cover', (0, 0, 1))
        body.polygon(rings[0][:-1], 'grey', (0, 0, -1))
        if lod < 2:
            p = Pieces()
            n = self.q['small']
            p.body('aft receiver', 'grey', [(5.9 + AFT, .042, .042, .47), (6.36 + AFT, .042, .042, .47), (6.42 + AFT, .034, .034, .47), (6.44 + AFT, .012, .012, .47)], n)
            p.body('keel', 'hot', [(4.5 + AFT, .06, .10, -.33), (5.0 + AFT, .05, .09, -.33), (5.40 + AFT, .02, .05, -.31)], n)
            # The structure that closes the space between the two shrouds and the housing above them.
            # Its sides follow the shrouds, inside their walls, so that nothing shows in the jet pipes.
            arc_in = [(.50 - .482 * math.cos(math.radians(a)), -.06 + .482 * math.sin(math.radians(a))) for a in (66, 48, 30, 12)]
            p.loft('tail block', 'valley', [[(-w, t, z + AFT)] + [(-x, y, z + AFT) for x, y in arc_in] + [(x, y, z + AFT) for x, y in arc_in[::-1]] + [(w, t, z + AFT)]
                                          for z, w, t in ((4.40, .36, .425), (4.85, .345, .418), (5.30, .30, .33))])
            p.rod('hook', 'steel', (0, -.60, 2.9 + AFT), (0, -.50, 4.95 + AFT), .026, n)
            p.rod('hook point', 'steel', (0, -.50, 4.95 + AFT), (0, -.545, 5.10 + AFT), .036, n, end=.02)
            body.pieces(p)
        self.nozzles()

    def nozzles(self):
        """Fifteen outer flaps over a ring of masters and seals. The second position set is the shut nozzle."""
        lod = self.level
        half = Part(self.charts)
        hinge = 5.40 + AFT
        centre = np.array([.50, -.06, hinge])
        half.pivot = dict(point=list(map(float, centre)), axis=[0., 0., 1.], range=[0., 1.])
        n = 15
        rows = {0: 4, 1: 2, 2: 1}[lod]
        across = {0: 3, 1: 1, 2: 1}[lod]

        def flap(k, shut):
            """An outer flap: a tapering, slightly bowed plate from the hinge ring to the exit."""
            exit_r = .312 if shut else .414
            mid = (k + .5) * math.tau / n
            top, low = [], []
            for i in range(rows + 1):
                t = i / rows
                r = .492 + (exit_r - .492) * t + .012 * math.sin(math.pi * t)
                w = .1035 * (1 - t) + (.044 if shut else .052) * t
                zz = .035 + .645 * t
                line = []
                for j in range(across + 1):
                    a = mid + math.asin(min(.9, w * (2 * j / across - 1) / r))
                    line.append((r, a, zz))
                top.append([(rr * math.sin(a), rr * math.cos(a), zz) for rr, a, zz in line])
                low.append([((rr - .014) * math.sin(a), (rr - .014) * math.cos(a), zz) for rr, a, zz in line])
            return np.array(top), np.array(low), mid

        def liner(shut, outward):
            throat, exit_r = (.258, .278) if shut else (.336, .379)
            sides = {0: 60, 1: 30, 2: 12}[lod]
            prof = [(-.10, .425), (.02, .40), (.14, throat + .012), (.20, throat), (.42, (throat + exit_r) / 2 + .003), (.675, exit_r)]
            if lod == 2:
                prof = [prof[0], prof[3], prof[5]]
            out = []
            for zz, r in prof:
                line = []
                for j in range(sides + 1):
                    a = j * math.tau / sides
                    # Seals sit a little inside the masters, which makes the exit a polygon with steps.
                    step = -.007 if lod < 2 and (j // (2 if lod == 0 else 1)) % 2 and zz > .1 else 0
                    rr = (r + step) + (.016 if outward else 0)
                    line.append((rr * math.sin(a), rr * math.cos(a), zz))
                line[-1] = line[0]
                out.append(line)
            return np.array(out)
        if lod < 2:
            for k in range(n):
                (t0, l0, mid), (t1, l1, _) = flap(k, False), flap(k, True)
                u = np.linspace(-.10, .10, across + 1)
                S = np.array([[(.70 * i / rows, .5 * mid + v) for v in u] for i in range(rows + 1)])
                g = half.grid(t0, S, 'flaps', closed=t1, crease=30)
                half.grid(l0, None, 'hot', closed=l1, flip=True, crease=30)
                for a0, b0, a1, b1, f in ((t0[:, 0], l0[:, 0], t1[:, 0], l1[:, 0], True), (t0[:, -1], l0[:, -1], t1[:, -1], l1[:, -1], False),
                                          (t0[0], l0[0], t1[0], l1[0], False), (t0[-1], l0[-1], t1[-1], l1[-1], True)):
                    half.grid(np.stack([a0, b0], 1), None, 'lip', closed=np.stack([a1, b1], 1), flip=f)
        in0, in1, out0, out1 = liner(False, False), liner(True, False), liner(False, True), liner(True, True)
        sides = in0.shape[1] - 1
        S = np.array([[(run, .40 * j * math.tau / sides) for j in range(sides + 1)] for run in np.linspace(0, .82, len(in0))])
        half.grid(in0, S, 'petals', closed=in1, flip=True, material='typhoon_burner', crease=30 if lod < 2 else 50)
        if lod < 2:              # nobody sees the outside between the flaps' hinge and their ends, so it has fewer rows
            half.grid(out0[[0, 3, 5]], None, 'hot', closed=out1[[0, 3, 5]], crease=30)
        else:
            half.grid(out0, None, 'hot', closed=out1, crease=50)
        half.grid(np.stack([in0[-1], out0[-1]]), None, 'lip', closed=np.stack([in1[-1], out1[-1]]), flip=True)
        half.grid(np.stack([in0[0], out0[0]]), None, 'hot', closed=np.stack([in1[0], out1[0]]))
        if lod == 0:
            for k in range(n):              # the links seen in the gaps between the flaps
                a = k * math.tau / n
                ends = []
                for shut in (False, True):
                    r = .30 if shut else .39
                    p = Pieces()
                    p.rod('link', 'steel', (.455 * math.sin(a), .455 * math.cos(a), .02), ((r - .005) * math.sin(a), (r - .005) * math.cos(a), .60), .011, 5)
                    v = np.array(p[0]['vertices'])
                    t = np.array([f for face in p[0]['faces'] for f in fan(face)])
                    ends.append(v[t])
                half.triangles(ends[0], None, 'steel', closed=ends[1], crease=50)
        for i in range(len(half.P)):
            half.P[i] = half.P[i] + centre
            half.Q[i] = half.Q[i] + centre
        self.parts['jet_nozzle_r'] = half

        # Jet pipe: a liner, the wall of flame at its far end, and the flame holder standing in front of it.
        pipe = Part(self.charts)
        c = (.50, -.06, AFT)
        sides = {0: 30, 1: 14, 2: 7}[lod]
        wall = {0: [(5.33, .424), (5.22, .426), (4.98, .424), (4.76, .418), (4.55, .408)], 1: [(5.33, .424), (4.55, .408)], 2: [(5.33, .424), (4.5, .42)]}[lod]
        self.turn(pipe, c, wall, 'liner', sides, material='typhoon_burner')
        # The end wall is a flat chart, so that the flame can be painted across it.
        a = np.linspace(0, math.tau, sides + 1)
        rim = np.column_stack([wall[-1][1] * np.sin(a), wall[-1][1] * np.cos(a)])
        rim[-1] = rim[0]
        disc = np.stack([rim, rim * .5, rim * 0])
        pipe.grid(np.concatenate([disc + c[:2], np.full(disc.shape[:2] + (1,), wall[-1][0] + AFT)], -1), disc, 'flame', material='typhoon_burner', toward=(0, 0, 1))
        if lod < 2:
            self.turn(pipe, c, [(4.86, 0), (4.85, .035), (4.80, .075), (4.70, .105), (4.56, .115)], 'hub', {0: 18, 1: 7}[lod], material='typhoon_burner', crease=60)
            spokes = (15, 9)[lod]
            for k in range(spokes):
                a = k * math.tau / spokes
                e = np.array([math.sin(a), math.cos(a), 0])
                f = np.array([math.cos(a), -math.sin(a), 0])
                base = np.array([c[0], c[1], 4.66 + AFT])
                q = Pieces()
                q.plate('vane', 'vane', [base + e * .10 - f * .008, base + e * .355 - f * .015, base + e * .355 + f * .015, base + e * .10 + f * .008], (0, 0, 1), .09)
                pipe.pieces(q, 'typhoon_burner')
            self.turn(pipe, c, [(4.74, .268), (4.74, .284), (4.62, .284), (4.62, .268), (4.74, .268)], 'vane', {0: 24, 1: 8}[lod], material='typhoon_burner', crease=30)
        both = Part(self.charts)
        both.absorb(pipe)
        both.absorb(pipe.mirrored())
        self.parts['jet_burner'] = both

    # ------------------------------------------------------------ flying surfaces

    def blade(self, part, sections, chart, chord, thick, crease=50, nose=True, caps=True, finish='grey', coords=None):
        """A closed flying surface through sections of (leading point, trailing point). `thick(k)` is the half
        thickness; with nose=False the front is the blunt round of a hinged surface."""
        n = chord
        t = (1 - np.cos(np.linspace(0, math.pi / 2, n + 1))) if nose else np.linspace(0, 1, n + 1)
        rows = []
        normal = np.cross(np.subtract(sections[0][1], sections[0][0]), np.subtract(sections[-1][0], sections[0][0]))
        normal = normal / np.linalg.norm(normal)
        for k, (a, b) in enumerate(sections):
            a, b = np.array(a, float), np.array(b, float)
            h = thick(k)
            if nose:
                y = h * 5 / 1.0 * (.2969 * np.sqrt(t) - .1260 * t - .3516 * t ** 2 + .2843 * t ** 3 - .1036 * t ** 4) / .5 * .5 * 2
            else:
                y = h * np.minimum(1, np.sqrt(np.maximum(0, t) / .06)) * (1 - t)
            line = a + (b - a) * t[:, None]
            rows.append((line + normal * y[:, None], line - normal * y[:, None]))
        for side, flip, name in ((0, False, chart[0]), (1, True, chart[1])):
            P = np.array([r[side] for r in rows]).transpose(1, 0, 2)
            S = P[..., coords] if coords else P[..., (2, 0)]
            g = part.grid(P, S, name, flip=flip, crease=crease, group=None if side == 0 else g)
        if caps:
            out = np.subtract(sections[-1][0], sections[0][0])
            for k, way in ((0, -1), (-1, 1)):
                part.grid(np.stack([rows[k][0], rows[k][1]], 1), None, finish, toward=out * way)

    def surfaces(self):
        lod = self.level
        n = {0: 9, 1: 5, 2: 2}[lod]
        # Foreplane. The fuselage hides its root.
        root_z, tip_z, tail_z, tail_tip = -6.15, -4.76, -4.69, -4.34
        spread, drop = (.42, 1.88), math.tan(math.radians(15))
        y = lambda x: .90 - (x - .53) * drop
        at = lambda x, a, b: a + (b - a) * (x - .53) / (1.88 - .53)
        xs = np.linspace(*spread, {0: 7, 1: 4, 2: 2}[lod])
        pivot = [.53, y(.53), -5.40 + AFT]
        c, s = math.cos(math.radians(15)), math.sin(math.radians(15))
        part = Part(self.charts, dict(point=pivot, axis=[c, -s, 0.], range=[0, 1]))
        sections = [((x, y(x), at(x, root_z, tip_z) + AFT), (x, y(x), at(x, tail_z, tail_tip) + AFT)) for x in xs]
        self.blade(part, sections, ('foretop_R', 'forebelow_R'), {0: 14, 1: 7, 2: 2}[lod], lambda k: .052 - .036 * k / (len(xs) - 1))
        if lod < 2:
            p = Pieces()
            p.rod('spigot', 'grey', (.44, y(.44), -5.40 + AFT), (.62, y(.62), -5.40 + AFT), .105, self.q['small'] * 2, end=.085)
            part.pieces(p)
        self.parts['jet_canard_r'] = part

        # Flaperon: two panels on one hinge, following the wing's own section back from the hinge line.
        a, b = FLAP_X[0], FLAP_X[-1]
        ya, yb = (sum(wing_surface(x, wing_hinge(x))) / 2 for x in (a, b))
        axis = np.array([b - a, yb - ya, wing_hinge(b) - wing_hinge(a)])
        axis /= np.linalg.norm(axis)
        part = Part(self.charts, dict(point=[a, ya, wing_hinge(a) + AFT], axis=list(map(float, axis)), range=[0, 1]))
        for x0, x1 in ((FLAP_X[0], FLAP_X[1] - .003), (FLAP_X[1] + .003, FLAP_X[2])):
            xs = np.linspace(x0, x1, {0: 6, 1: 3, 2: 2}[lod])
            rows = {0: [0, .006, .016, .1, .25, .5, 1], 1: [0, .016, .1, .5, 1], 2: [0, .05, 1]}[lod]
            T, B = [], []
            for f in rows:
                top, low = [], []
                for x in xs:
                    h = wing_hinge(x) + .005
                    te = wing_te(x)
                    zz = h + (te - h) * f
                    u, l = wing_surface(x, zz)
                    m = (u + l) / 2
                    half = (u - l) / 2 * min(1, .55 + .45 * math.sqrt(f / .016)) + (.0025 if f > .9 else 0)
                    top.append((x, m + half, zz + AFT)), low.append((x, m - half, zz + AFT))
                T.append(top), B.append(low)
            T, B = np.array(T), np.array(B)
            part.grid(np.stack([T[0], B[0]], 1), None, 'gap', toward=(0, 0, -1))
            g = part.grid(T, T[..., (2, 0)], 'flaptop_R', crease=50)
            part.grid(B, B[..., (2, 0)], 'flapbelow_R', crease=50, group=g, flip=True)
            part.grid(np.stack([T[-1], B[-1]], 1), None, 'grey', toward=(0, 0, 1))
            part.grid(np.stack([T[:, 0], B[:, 0]], 1), None, 'gap', toward=(-1, 0, 0))
            part.grid(np.stack([T[:, -1], B[:, -1]], 1), None, 'gap', toward=(1, 0, 0))
        self.parts['jet_elevon_r'] = part

    def fin(self, body):
        lod = self.level
        le = lambda y: 3.21 + (y - 1.25) / .68
        hinge = lambda y: 5.13 + (y - .74) * .728
        te = lambda y: 5.95 + (y - .65) * .5565
        half = lambda y: lerp(y, [.6, 1.2, 2.95], [.092, .076, .034])
        top = 2.96
        ys = np.concatenate([[.62, .9], np.linspace(1.05, top, self.q['fin'])]) if lod < 2 else np.array([.75, top])
        n = {0: 16, 1: 8, 2: 3}[lod]

        def panel(part, front, back, ys, nose, chart, finish, order):
            t = (1 - np.cos(np.linspace(0, math.pi / 2, n + 1))) if nose else np.concatenate([[0, .006, .016, .14], np.linspace(.3, 1, max(2, n // 3))])
            if lod == 2 and not nose:
                t = np.array([0, .1, 1])
            R, Lft = [], []
            for f in t:
                a, b = [], []
                for y in ys:
                    z0, z1 = front(y), back(y)
                    z = z0 + (z1 - z0) * f
                    c = (z - le(y)) / (te(y) - le(y))
                    h = half(y) / .5 * 5 * .2 * (.2969 * math.sqrt(max(c, 0)) - .1260 * c - .3516 * c * c + .2843 * c ** 3 - .1036 * c ** 4) * 5
                    if not nose:
                        h = h * min(1, .6 + .4 * math.sqrt(f / .016)) + .002
                    a.append((h, y, z + AFT)), b.append((-h, y, z + AFT))
                R.append(a), Lft.append(b)
            R, Lft = np.array(R), np.array(Lft)
            if nose:
                R[0, :, 0] = Lft[0, :, 0] = 0
            else:
                part.grid(np.stack([R[0], Lft[0]], 1), None, 'gap', toward=(0, 0, -1))
            g = part.grid(R, R[..., (2, 1)] * [-1, 1], 'fin_R', crease=50, flip=True)
            part.grid(Lft, Lft[..., (2, 1)], 'fin_L', crease=50, group=g)
            part.grid(np.stack([R[-1], Lft[-1]], 1), None, finish, toward=(0, 0, 1))
            part.grid(np.stack([R[:, 0], Lft[:, 0]], 1), None, finish, toward=(0, -1, 0))
            part.grid(np.stack([R[:, -1], Lft[:, -1]], 1), None, finish, toward=(0, 1, 0))
            return R
        panel(body, le, hinge, ys, True, None, 'gap', None)
        if lod < 2:          # the fixed foot the rudder turns above
            panel(body, lambda y: hinge(y) - .004, lambda y: 5.93 + (y - .60) * .5, np.array([.58, .835]), False, None, 'grey', None)
        # The tip cap: a rounded tail end that overhangs the rudder.
        curve = PchipInterpolator([5.71, 5.9, 6.10, 6.41, 6.73, 7.11, 7.48], [2.95, 3.085, 3.215, 3.35, 3.405, 3.395, 3.30])
        low = lambda z: 2.956 if z < 7.225 else 2.956 + (z - 7.225) / (7.48 - 7.225) * (3.30 - 2.956)
        zs = np.concatenate([[5.71, 5.73, 5.78], np.linspace(5.86, 7.225, {0: 15, 1: 8, 2: 3}[lod]), np.linspace(7.3, 7.48, 3)]) if lod < 2 else np.array([5.71, 6.41, 7.225, 7.48])
        v = np.sin(np.linspace(0, math.pi / 2, {0: 8, 1: 5, 2: 2}[lod]))
        R = []
        for z in zs:
            y0, y1 = low(z), float(curve(z))
            c = (z - 5.71) / (7.48 - 5.71)
            h = .034 * 2 * math.sqrt(max(0, c)) * (1 - c) * 1.31 + .002 * (0 < c < 1)
            R.append([(h * math.sqrt(max(0, 1 - q * q)), y0 + (y1 - y0) * q, z + AFT) for q in v])
        R = np.array(R)
        mirror = R * [-1, 1, 1]
        g = body.grid(R, R[..., (2, 1)] * [-1, 1], 'fin_R', crease=60, flip=True)
        body.grid(mirror, mirror[..., (2, 1)], 'fin_L', crease=60, group=g)
        body.grid(np.stack([R[:, 0], mirror[:, 0]], 1), None, 'grey', toward=(0, -1, 0))
        rud = [y for y in np.linspace(.84, 2.951, self.q['fin'])]
        axis = np.array([0, 1, .728])
        axis /= np.linalg.norm(axis)
        rudder = Part(self.charts, dict(point=[0., .84, hinge(.84) + AFT], axis=list(map(float, axis)), range=[0, 1]))
        panel(rudder, lambda y: hinge(y) + .003, te, np.array(rud), False, None, 'gap', None)
        self.parts['jet_rudder'] = rudder
        self.scoop(body)

    def scoop(self, body):
        """The cooling intake at the foot of the fin: an oval mouth, a dark bore, and the slot it leaves by."""
        lod = self.level
        m = {0: 27, 1: 11, 2: 6}[lod]
        ring = lambda z, cy, w, h, m=m: [(w * math.sin(a), cy + h * math.cos(a), z + AFT) for a in np.linspace(0, math.tau, m + 1)]
        sect = [(2.60, 1.125, .118, .150), (2.63, 1.122, .132, .164), (2.75, 1.110, .142, .176), (3.0, 1.07, .147, .205), (3.4, 1.02, .145, .225), (3.52, 1.0, .140, .230)]
        if lod == 2:
            sect = [sect[0], sect[3], sect[5]]
        def rings(rows, blend):
            out = []
            for (z, cy, w, h), k in zip(rows, blend):
                r = np.array(ring(z, cy, w, h))
                if lod < 2:
                    up = upper_curve(z + AFT, np.linspace(0, 7, 71))
                    host = np.concatenate([up, (up * [-1, 1])[:0:-1]])
                    p = moulded(np.array(ring(z, cy, w, h, 48))[:, :2], host, np.array([0, min(cy, up[0, 1] - .03)]), k, 0, (m - 3) // 2)
                    r = np.column_stack([p, np.full(len(p), z + AFT)])
                out.append(r)
            out = np.array(out)
            out[:, -1] = out[:, 0]
            return out, np.array([[(r[0, 2], .16 * a) for a in np.linspace(0, math.tau, m + 1)] for r in out])
        P, S = rings(sect, (.03, .05, .07, .09, .09, .08))
        body.grid(P, S, 'scoop', crease=50)
        # The bore's corners stand opposite the mouth's.
        inner = lambda z, cy, k: np.column_stack([np.array([0, cy]) + (P[0][:, :2] - [0, 1.125]) / np.linalg.norm((P[0][:, :2] - [0, 1.125]) / [.118, .150], axis=1)[:, None] * k, np.full(len(P[0]), z + AFT)])
        bore = np.array([P[0], inner(2.62, 1.125, .86), inner(3.1, 1.08, .73)])
        bore[:, -1] = bore[:, 0]
        body.grid(bore[:2], None, 'grey', crease=50, flip=True)
        body.grid(bore[1:], None, 'black', crease=50, flip=True)
        body.polygon(bore[-1][:-1], 'hole', (0, 0, -1))
        body.polygon(P[-1][:-1], 'gap', (0, 0, 1))
        if lod < 2:
            # Behind the slot a second fairing runs down to the fin.
            P, S = rings([(3.555, 1.0, .124, .212), (3.62, .995, .127, .210), (3.85, .965, .118, .188), (4.10, .930, .100, .150), (4.35, .885, .064, .088), (4.60, .835, .052, .060), (4.76, .790, .026, .025)], (.07, .08, .09, .08, .06, .04, .02))
            body.grid(P, S, 'scoop', crease=50)
            body.polygon(P[0][:-1], 'gap', (0, 0, -1))
            body.polygon(P[-1][:-1], 'grey', (0, 0, 1))

    def fittings(self, body):
        """Diverter plate, splitter nose, strakes, the seeker and probe fairings, and small aerials."""
        lod = self.level
        n = self.q['small']
        p = Pieces()
        plate = lambda z, x: (x, z + AFT)
        outline = [plate(-4.42, -.66), plate(-4.42, .66), plate(-3.62, .785), plate(-3.62, -.785)]
        p.prism('diverter plate', 'grey', outline, .444, .468, floor=True)
        if lod < 2:
            wedge = [(0, .45, -4.02 + AFT), (.022, .45, Z_LIP + AFT + .02), (0, -.40, Z_LIP - .04 + AFT), (-.022, .45, Z_LIP + AFT + .02)]
            a, r, b, l = wedge
            p.add('splitter nose', 'grey', [a, r, b, l, (.022, -.40, Z_LIP + AFT + .02), (-.022, -.40, Z_LIP + AFT + .02)],
                  [(0, 2, 4, 1), (0, 3, 5, 2), (1, 4, 5, 3), (0, 1, 3), (2, 5, 4)], False)
            v = np.array(p[-1]['vertices'])
            c = v.mean(0)
            p[-1]['faces'] = [f if np.cross(v[f[1]] - v[f[0]], v[f[2]] - v[f[0]]) @ (v[list(f)].mean(0) - c) > 0 else f[::-1] for f in p[-1]['faces']]
            # The block that fills the gap between nose and plate, behind the slot.
            p.prism('diverter', 'dark', [(-.02, -4.05 + AFT), (.02, -4.05 + AFT), (.60, -3.22 + AFT), (-.60, -3.22 + AFT)], .46, .53, floor=True)
            for s in (1, -1):
                o = [(s * .66, .985, -4.05 + AFT), (s * .87, .97, -3.92 + AFT), (s * .895, .96, -3.12 + AFT), (s * .80, .955, -2.98 + AFT), (s * .70, .97, -2.98 + AFT)]
                p.plate('strake', 'grey', o if s > 0 else o[::-1], (.05 * s, 1, 0), .026)
            p.rod('ground lock', 'steel', (0, 1.42, -.28 + AFT), (0, 1.50, -.22 + AFT), .02, n)
            p.ellipsoid('beacon', 'red', (0, 1.27, .55 + AFT), (.035, .045, .05), n, n // 2)
            p.ellipsoid('fin lamp', 'white', (0, 3.02, 7.262 + AFT), (.022, .03, .045), n, n // 2)
            for s in (1, -1):
                p.rod('air data probe', 'steel', (s * .36, .62, -6.36 + AFT), (s * .43, .52, -6.50 + AFT), .018, n, end=.008)
            p.box('blade aerial', 'dark', (0, .47, -6.25 + AFT), (.012, .11, .13))
            p.box('belly aerial', 'dark', (0, -.64, 0 + AFT), (.014, .12, .22))
        body.pieces(p)
        if lod == 2:
            return
        # Port side: the infra-red seeker. Starboard: the refuelling probe's fairing.
        for side, z0, z1, x, y, r, chart in ((-1, -6.42, -5.30, .415, 1.47, .092, 'seeker'), (1, -6.36, -4.86, .435, 1.43, .062, 'probe')):
            m = n * 2 if lod == 0 else 8
            steps = [0, .02, .06, .14, .26, .42, .6, .8, 1] if lod == 0 else [0, .06, .26, .6, 1]
            rows = []
            for t in steps:
                rr = r * (min(1, math.sqrt(t / .06)) if side > 0 else (.86 if t == 0 else 1)) * (1 - t ** 2.2)
                zz = z0 + (z1 - z0) * t
                spread = .10 * t
                rows.append([(side * (x + spread) + rr * math.sin(a), y - .035 * t + rr * math.cos(a), zz + AFT) for a in np.linspace(0, math.tau, m + 1)])
            rows = np.array(rows)
            rows[:, -1] = rows[:, 0]
            S = np.array([[(row[0, 2], r * a) for a in np.linspace(0, math.tau, m + 1)] for row in rows])
            body.grid(rows, S, chart, crease=60)
            if side < 0:
                body.polygon(rows[0][:-1], 'dark', (0, 0, -1))
                q = Pieces()
                q.ellipsoid('seeker ball', 'lens', (side * x, y, z0 + AFT), (.074, .074, .074), 16, 9)
                body.pieces(q)

    def cockpit(self, body):
        """Seat, pilot, coaming, screens and the head-up display's glass."""
        n = self.q['small']
        p = Pieces()
        z = lambda v: v + AFT
        seat = z(-3.98)
        p.box('pan', 'seat', (0, 1.10, seat - .27), (.44, .16, .50))
        p.plate('back', 'seat', [(-.22, 1.08, seat - .02), (.22, 1.08, seat - .02), (.21, 1.60, seat + .16), (-.21, 1.60, seat + .16)], (0, -.32, 1), .13)
        p.plate('head box', 'dark', [(-.15, 1.58, seat + .13), (.15, 1.58, seat + .13), (.125, 1.965, seat + .25), (-.125, 1.965, seat + .25)], (0, -.32, 1), .17)
        p.plate('head pad', 'cockpit', [(-.10, 1.66, seat + .05), (.10, 1.66, seat + .05), (.09, 1.88, seat + .12), (-.09, 1.88, seat + .12)], (0, -.32, 1), .06)
        for s in (1, -1):
            p.rod('seat rail', 'steel', (s * .17, 1.05, seat + .10), (s * .15, 1.90, seat + .36), .022, n)
            if self.level == 0:
                p.rod('thigh', 'suit', (s * .09, 1.22, seat - .10), (s * .12, 1.24, seat - .56), .088, n, end=.066)
                p.rod('shin', 'suit', (s * .12, 1.24, seat - .56), (s * .12, 1.00, seat - .86), .062, n, end=.05)
                p.rod('upper arm', 'suit', (s * .20, 1.56, seat - .02), (s * .27, 1.33, seat - .16), .058, n, end=.05)
                p.rod('fore arm', 'suit', (s * .27, 1.33, seat - .16), (s * (.20 if s > 0 else .28), 1.33, seat - .44), .046, n, end=.036)
                p.ellipsoid('glove', 'dark', (s * (.20 if s > 0 else .28), 1.33, seat - .47), (.045, .045, .06), n, n // 2)
            p.ellipsoid('shoulder', 'suit', (s * .165, 1.575, seat - .01), (.085, .075, .085), n, n // 2)
            p.plate('harness', 'strap', [(s * .05, 1.62, seat - .10), (s * .09, 1.62, seat - .10), (s * .06, 1.34, seat - .17), (s * .02, 1.34, seat - .17)][::s], (0, .2, -1), .02)
            p.box('console', 'dark', (s * .35, 1.24, seat - .50), (.16, .30, 1.05))
        p.body('torso', 'suit', [(seat - .16, .10, .16, 1.40), (seat - .13, .16, .22, 1.42), (seat - .04, .18, .23, 1.42), (seat + .04, .15, .20, 1.42)], n)
        p.rod('neck', 'suit', (0, 1.60, seat - .02), (0, 1.72, seat - .05), .062, n)
        p.ellipsoid('helmet', 'helmet', (0, 1.795, seat - .055), (.122, .134, .145), 16 if self.level == 0 else 10, 9 if self.level == 0 else 6)
        p.ellipsoid('visor', 'visor', (0, 1.795, seat - .10), (.108, .066, .112), 14 if self.level == 0 else 8, 6)
        p.ellipsoid('mask', 'dark', (0, 1.715, seat - .165), (.045, .052, .055), n, n // 2)
        p.rod('hose', 'dark', (0, 1.70, seat - .20), (.05, 1.45, seat - .20), .018, n)
        # Coaming over the panel, the display unit on it, and the combiner glass.
        rows = []
        for zz, w, y in ((-4.62, .40, 1.555), (-4.70, .40, 1.625), (-4.95, .37, 1.65), (-5.35, .29, 1.615), (-5.70, .17, 1.575)):
            rows.append([(w * math.sin(a), 1.44 + (y - 1.44) * math.cos(a) ** .5 if abs(a) < 1.57 else 1.44, z(zz)) for a in np.linspace(-1.5707, 1.5707, 15 if self.level == 0 else 9)])
        p.loft('coaming', 'dark', rows)
        p.plate('panel', 'cockpit', [(-.36, 1.12, z(-4.70)), (.36, 1.12, z(-4.70)), (.36, 1.52, z(-4.60)), (-.36, 1.52, z(-4.60))], (0, -.25, 1), .03)
        for x in (-.235, 0, .235):
            p.plate('screen', 'screen', [(x - .085, 1.25, z(-4.650)), (x + .085, 1.25, z(-4.650)), (x + .085, 1.43, z(-4.605)), (x - .085, 1.43, z(-4.605))], (0, -.25, 1), .012)
        p.box('display unit', 'dark', (0, 1.66, z(-4.80)), (.20, .10, .30))
        for s in (1, -1):
            p.plate('glass mount', 'dark', [(s * .125, 1.66, z(-4.86)), (s * .125, 1.66, z(-4.74)), (s * .115, 1.86, z(-4.68)), (s * .115, 1.86, z(-4.71))], (1, 0, 0), .010)
        p.box('stick', 'dark', (0, 1.27, z(-4.42)), (.03, .22, .03))
        # Behind the seat: the shelf with its boxes, up to the rear of the glass.
        p.add('shelf', 'cockpit', *_shelf([(z(-3.62), .46, 1.52), (z(-3.0), .36, 1.56), (z(-2.55), .16, 1.64)]), False)
        p.box('shelf box', 'dark', (0, 1.60, z(-3.30)), (.30, .11, .36))
        p.body('shelf bottle', 'cockpit', [(z(-3.08), .05, .05, 1.625), (z(-3.04), .075, .075, 1.625), (z(-2.82), .07, .07, 1.64), (z(-2.78), .03, .03, 1.64)], n)
        p.rod('canopy jack', 'steel', (.12, 1.52, z(-3.52)), (.10, 1.86, z(-3.20)), .016, n)
        body.pieces(p)
        # The combiner is glass, so it goes with the canopy.
        q = Pieces()
        q.plate('combiner', 'lens', [(-.112, 1.70, z(-4.86)), (.112, 1.70, z(-4.86)), (.105, 1.885, z(-4.70)), (-.105, 1.885, z(-4.70))], (0, -.65, .75), .008)
        self.parts['jet_canopy'].pieces(q, 'canopy')

    # ------------------------------------------------------------ gear, doors, airbrake

    def thick(self, part, quads, depth, chart, finish='white'):
        """A door: a piece of the skin made solid, its outer face left exactly where it was."""
        quads = [np.asarray(q, float) for q in quads]
        key = lambda p: tuple(np.round(p, 6))
        normal = {}
        for q in quads:
            n = np.cross(q[2] - q[0], q[3] - q[1])
            for p in q:
                normal[key(p)] = normal.get(key(p), 0) + n
        inner = {k: np.array(k) - n / max(np.linalg.norm(n), 1e-12) * depth for k, n in normal.items()}
        back = lambda p: inner[key(p)]
        tri = lambda q: [[q[0], q[1], q[2]], [q[0], q[2], q[3]]]
        outer = np.array([t for q in quads for t in tri(q)])
        part.triangles(outer, None if chart is None else chart[1](outer), finish if chart is None else chart[0], crease=50)
        part.triangles([t for q in quads for t in tri([back(p) for p in q[::-1]])], None, finish, crease=50)
        for loop in loops(quads):
            for a, b in zip(loop, np.roll(loop, -1, 0)):
                part.triangles([[a, back(a), back(b)], [a, back(b), b]], None, finish)

    def rib(self, part, line, up, side, height, width, finish='rib'):
        """A stiffener: a square bar along a line, standing `height` along `up` at each point."""
        line, up, height = np.asarray(line, float), np.asarray(up, float), np.broadcast_to(height, (len(line),))[:, None]
        s = np.asarray(side, float) * width / 2
        rows = np.stack([line - s - up * .004, line - s + up * height, line + s + up * height, line + s - up * .004, line - s - up * .004], 1)
        a = np.cross(rows[1, 0] - rows[0, 0], rows[0, 1] - rows[0, 0])
        part.grid(rows, None, finish, crease=1, flip=bool(a @ s > 0))
        for i, way in ((0, 1), (-1, -1)):
            part.polygon(rows[i][:-1], finish, (line[0] - line[1] if i == 0 else line[-1] - line[-2]))

    def door_frame(self, part, P, depth, height, ribs, rails, hinge=-1, run=.26, columns=None):
        """Ribs across a door and rails along it, on its inner face. P is the skin's grid, stations by columns; the
        ribs reach their height `run` metres from the `hinge` column and follow only `columns` where those are given."""
        n = np.cross(np.gradient(P, axis=0), np.gradient(P, axis=1))
        n /= np.linalg.norm(n, axis=2, keepdims=True)
        n *= np.sign((n * [0, 1, 0]).sum(2, keepdims=True))          # into the aircraft
        base = P + n * depth
        # They run out towards the hinge, where the tyre or the leg passes close.
        reach = np.linalg.norm(P[0] - P[0, hinge], axis=1)
        tall = height * np.clip(reach / run, .12, 1)
        c = np.arange(P.shape[1]) if columns is None else np.asarray(columns)
        for t in ribs:
            i = min(int(t * (len(P) - 1)), len(P) - 2)
            f = t * (len(P) - 1) - i
            self.rib(part, (base[i] * (1 - f) + base[i + 1] * f)[c], (n[i] * (1 - f) + n[i + 1] * f)[c], (0, 0, 1), tall[c], .028)
        for j, inset in rails:
            side = np.cross(n[0, j], [0, 0, 1])
            r = sorted({*range(0, len(P), 2), len(P) - 1})
            self.rib(part, (base[:, j] + side * inset)[r], n[r, j], side, tall[j] * 1.1, .030)

    def skin_uv(self, z_only=None):
        """Chart coordinates of belly points: along the body, and round the section from the wing root."""
        def find(p):
            out = np.zeros(p.shape[:-1] + (2,))
            for i in np.ndindex(p.shape[:-1]):
                zz = p[i][2]
                s = np.linspace(0, 5, 401)
                c = lower_curve(zz, s)
                k = int(np.argmin(np.hypot(c[:, 0] - p[i][0], c[:, 1] - p[i][1])))
                out[i] = zz, -arc(lower_curve, zz, s)[k]
            return out
        return find

    def tyre(self, part, centre, radius, width):
        n = self.q['tyre']
        prof = [(-.50, .62), (-.50, .80), (-.44, .925), (-.30, .985), (-.12, 1), (.12, 1), (.30, .985), (.44, .925), (.50, .80), (.50, .62)]
        if self.level == 0:         # grooves round the tread
            prof = prof[:4] + [(-.22, .993), (-.215, .972), (-.175, .972), (-.17, .999), (-.02, 1), (-.018, .978), (.018, .978), (.02, 1), (.17, .999), (.175, .972), (.215, .972), (.22, .993)] + prof[6:]
        P = np.array([[(centre[0] + x * width, centre[1] + r * radius * math.cos(a), centre[2] + r * radius * math.sin(a)) for a in np.linspace(0, math.tau, n + 1)] for x, r in prof])
        P[:, -1] = P[:, 0]
        loop = np.concatenate([P, P[:1]])
        part.grid(loop, None, 'black', material='rubber', crease=35, flip=True)

    def wheel(self, p, centre, radius, width, finish='white', holes=8):
        """The hub, one solid turned about the axle."""
        n = self.q['tyre']
        prof = [(-.44, 0), (-.44, .16), (-.30, .20), (-.26, .46), (-.47, .56), (-.49, .625), (.49, .625), (.47, .56), (.20, .46), (.26, .20), (.40, .16), (.40, 0)]
        rows = [[(centre[0] + x * width, centre[1] + max(r, .006) * radius * math.cos(a), centre[2] + max(r, .006) * radius * math.sin(a)) for a in (k * math.tau / n for k in range(n))] for x, r in prof]
        p.loft('hub', finish, rows, smooth=True)
        if self.level == 0:
            for k in range(holes):
                a = k * math.tau / holes
                for x in (-.27, .225):
                    c = (centre[0] + x * width, centre[1] + .34 * radius * math.cos(a), centre[2] + .34 * radius * math.sin(a))
                    p.rod('hub hole', 'dark', (c[0] - .006, c[1], c[2]), (c[0] + .006, c[1], c[2]), .052 * radius / .4, 8)

    def gear(self):
        n = self.q['small']
        # Main leg, right hand: built down, folding inboard about a fore and aft hinge in the wing.
        hinge = np.array([*MAIN_HINGE, 1.2])
        x, y, zc = CONTACT_MAIN
        r, w = .40, .25
        hub = np.array([x, y + r, zc])
        part = Part(self.charts, dict(point=list(map(float, hinge)), axis=[0., 0., 1.], range=[-math.radians(90), 0.]))
        p = Pieces()
        # The leg leans in from its hinge to the inner face of the wheel. `on` is a point beside its centre line.
        foot = np.array([1.80, hub[1] + .06, 1.2])
        def on(y, dx=0., dz=0.):
            return np.array([lerp(y, [foot[1], hinge[1]], [foot[0], hinge[0] - .005]) + dx, y, 1.2 + dz])
        knee = on(-.97)
        p.rod('trunnion', 'white', hinge - [0, 0, .16], hinge + [0, 0, .26], .036, n)
        p.rod('casing', 'white', on(-.03), knee, .050, n + 2, end=.056)
        p.rod('collar', 'steel', on(-.95), on(-1.01), .070, n + 2)
        p.rod('piston', 'chrome', knee, foot, .046, n + 2)
        p.rod('axle block', 'white', foot + [0, .05, 0], foot - [0, .13, 0], .062, n)
        p.rod('axle', 'steel', (1.75, hub[1], 1.2), (hub[0] + .10, hub[1], 1.2), .040, n)
        p.rod('stay, front', 'white', on(-.72), on(-.07, 0, -.25), .024, n)
        p.rod('stay, rear', 'white', on(-.62), on(-.07, 0, .22), .024, n)
        p.rod('retraction jack', 'steel', on(-.50, -.05), on(-.10, -.05, .16), .022, n)
        for a, b in ((on(-.95, 0, -.06), on(-1.13, 0, -.21)), (on(-1.13, 0, -.21), on(foot[1] - .02, 0, -.06))):
            p.rod('scissor', 'white', a, b, .022, n)
        if self.level == 0:
            p.rod('brake pipe', 'dark', on(-.25, .040, -.045), on(-.95, .050, -.045), .009, 6)
            p.rod('brake hose', 'dark', on(-.95, .050, -.045), (1.835, hub[1] + .10, 1.10), .009, 6)
            p.rod('brake pack', 'hot', (1.795, hub[1], 1.2), (1.845, hub[1], 1.2), .185, 20)
            for dz in (-.24, .24):          # the links that hold the panel
                p.rod('link', 'white', on(-.50, .02, dz / 4), (2.004 + .06 * dz, -.56, 1.2 + dz), .014, 4)
            for dz in (-.07, .07):
                p.box('uplock', 'steel', on(-.62, 0, dz), (.05, .05, .03))
        self.wheel(p, hub, r, w)
        part.pieces(p)
        self.tyre(part, hub, r, w)
        # The panel on the leg is the wing skin it closes, carried down with it.
        def lowered(v):
            d = v - hinge
            return hinge + np.stack([-d[..., 1], d[..., 0], d[..., 2]], -1)
        door = Part(self.charts)
        self.thick(door, self.doors['wing'], .024, ('wingbelow_R', lambda t: t[..., (2, 0)]))
        self.thick(door, self.doors['root'], .024, ('belly_R', self.skin_uv()))
        hero, m = self.level == 0, self.leg_grid.shape[1]
        if hero:
            self.door_frame(door, self.leg_grid, .024, .036, (.045, .19, .81, .955), ((-1, .03),), 0, .30, (0, m // 2, m - 1))
        # The side of the body, folded out from the end of the leg's panel. It opens on a hinge of its own as the leg goes
        # down, until it carries that panel on, standing a little away from the tyre.
        side = Part(self.charts)
        self.thick(side, self.doors['side'], .024, ('belly_R', self.skin_uv()))
        if hero:
            self.door_frame(side, self.side_grid, .024, .036, (.045, .35, .65, .955), ((-1, .02),), 0, .08, (0, self.side_grid.shape[1] // 2, self.side_grid.shape[1] - 1))
        for p in (door, side):
            for i in range(len(p.P)):
                p.P[i] = lowered(p.P[i])
                p.Q[i] = p.P[i]
        part.absorb(door)
        self.parts['jet_gear_main_r'] = part
        near, far = lowered(self.side_grid[:, 0]), lowered(self.side_grid[:, -1])
        axis = (near[-1] - near[0]) / np.linalg.norm(near[-1] - near[0])
        hang = (far - near).mean(0)
        opened = math.radians(18) - math.atan2(hang[0], -hang[1])
        side.pivot = dict(point=list(map(float, near.mean(0))), axis=list(map(float, axis)), range=[0., opened], parent='jet_gear_main_r')
        self.parts['jet_door_side_r'] = side

        quads = self.doors['main']
        inner = np.concatenate([q for q in quads])
        lowest = inner[np.argmin(inner[:, 0])]
        part = Part(self.charts, dict(point=[float(lowest[0]), float(lowest[1]), 1.2], axis=[0., 0., 1.], range=[0., -math.radians(98)]))
        self.thick(part, quads, .026 if hero else .042, ('belly_R', self.skin_uv()))
        if hero:
            self.door_frame(part, self.door_grid, .026, .044, (.05, .28, .5, .72, .95), ((0, -.02), (-1, .03)))
        self.parts['jet_door_main_r'] = part

        # Nose leg: raked, twin struts, folding aft.
        r, w = .28, .17
        hub = np.array([0, CONTACT_NOSE_Y + r, NOSE_WHEEL_Z])
        hinge = np.array([0, -.12, -2.86])
        reach = np.linalg.norm(hub - hinge)
        stow = -(math.pi / 2 + math.atan2(hinge[2] - hub[2], hinge[1] - hub[1]))
        part = Part(self.charts, dict(point=list(map(float, hinge)), axis=[1., 0., 0.], range=[stow, 0.]))
        p = Pieces()
        u = (hub - hinge) / reach
        at = lambda d, x=0., fwd=0.: hinge + u * d + [x, 0, 0] + np.array([0, 0, fwd])
        p.rod('trunnion', 'white', at(0, -.14), at(0, .14), .045, n)
        p.rod('casing', 'white', at(0), at(.80), .056, n + 2, end=.050)
        p.rod('collar', 'steel', at(.77), at(.84), .062, n + 2)
        p.rod('piston', 'chrome', at(.80), at(reach - .30), .034, n + 2)
        p.rod('steering', 'white', at(.66, -.11, -.03), at(.66, .11, -.03), .040, n)
        p.rod('fork crown', 'white', at(reach - .335), at(reach - .29), .055, n)
        for s in (1, -1):
            p.rod('fork', 'white', at(reach - .31, s * .03), at(reach - .22, s * .115), .026, n)
            p.rod('fork leg', 'white', at(reach - .22, s * .115), hub + [s * .115, 0, 0], .026, n)
            p.rod('drag strut', 'white', at(.50, s * .03), hinge + np.array([s * .10, .02, .55]), .024, n)
        p.rod('axle', 'steel', hub - [.125, 0, 0], hub + [.125, 0, 0], .028, n)
        p.rod('lamp body', 'white', at(.42, 0, -.06), at(.42, 0, -.15), .070, n + 4, end=.082)
        p.rod('lamp lens', 'chrome', at(.42, 0, -.150), at(.42, 0, -.156), .074, n + 4)
        for a, b in ((at(.78, 0, -.03), at(.95, 0, -.17)), (at(.95, 0, -.17), at(reach - .32, 0, -.03))):
            p.rod('scissor', 'white', a, b, .017, n)
        self.wheel(p, hub, r, w, holes=6)
        part.pieces(p)
        self.tyre(part, hub, r, w)
        self.parts['jet_gear_nose'] = part

        quads = [q for q in self.doors['nose']]
        both = quads + [(q * [-1, 1, 1])[::-1] for q in quads]
        pts = np.concatenate(both)
        lowest = pts[np.argmin(pts[:, 0])]
        part = Part(self.charts, dict(point=[float(pts[:, 0].min()), float(lowest[1]), float((pts[:, 2].min() + pts[:, 2].max()) / 2)], axis=[0., 0., 1.], range=[0., -math.radians(96)]))
        find = self.skin_uv()
        # One door across the centre line, painted from the starboard belly on both sides of it.
        self.thick(part, both, .022, ('belly_R', lambda t: find(t * np.where(t[..., :1] < 0, [-1, 1, 1], [1, 1, 1]))))
        self.parts['jet_door_nose'] = part

    def airbrake(self):
        """The panel on the spine behind the canopy, hinged at its front edge."""
        z0, z1 = -2.05, -.62
        zs = np.linspace(z0, z1, {0: 12, 1: 6, 2: 2}[self.level]) + AFT
        w = lambda z: .30 - .05 * (z - AFT - z0) / (z1 - z0)
        m = {0: 13, 1: 7, 2: 3}[self.level]
        rows = []
        for v in zs:
            s = np.linspace(0, 2.2, 120)
            c = upper_curve(v, s)
            xs = np.linspace(-w(v), w(v), m)
            y = np.interp(np.abs(xs), c[:, 0], c[:, 1])
            rows.append(np.column_stack([xs, y, np.full(m, v)]))
        P = np.array(rows)
        top, low = P + [0, .006, 0], P - [0, .035, 0]
        part = Part(self.charts, dict(point=[0., float(P[0, m // 2, 1]) - .02, float(zs[0])], axis=[-1., 0., 0.], range=[0., .9]))
        S = P[..., (2, 0)]
        part.grid(top, S, 'airbrake', crease=50)
        part.grid(low, None, 'white', flip=True, crease=50)
        for a, b, f in ((top[0], low[0], False), (top[-1], low[-1], True), (top[:, 0], low[:, 0], True), (top[:, -1], low[:, -1], False)):
            part.grid(np.stack([a, b], 1), None, 'white', flip=f)
        self.parts['jet_airbrake'] = part

    # ------------------------------------------------------------ stores

    def pylons(self):
        """Pylons for four bombs and the two missile rails, from the wing down to each store."""
        half = Part(self.charts)
        lod = self.level
        k = {0: 11, 1: 5, 2: 3}[lod]
        def pylon(x, z0, z1, bottom, wide, tail, chart, foot):
            # A streamlined post: sections down from inside the wing to the store.
            rows, S = [], []
            heights = np.linspace(0, 1, {0: 4, 1: 2, 2: 2}[lod])
            for h in heights:
                a, b = z0 + (foot[0] - z0) * h ** 1.3, z1 + (foot[1] - z1) * h ** 1.3
                line, st = [], []
                t = np.concatenate([(1 - np.cos(np.linspace(0, math.pi, k + 1))) / 2])
                for side in (1, -1):
                    for q in (t if side > 0 else t[::-1][1:-1]):
                        zz = a + (b - a) * q
                        u, l = wing_surface(x, zz)
                        y = (l + min(.03, (u - l) * .4)) * (1 - h) + bottom * h
                        half_w = wide * (min(1, math.sqrt(q / .16)) * min(1, (1 - q) / .35) ** .8)
                        line.append((x + side * half_w, y, zz + AFT))
                rows.append(line)
            R = np.array(rows)
            loop = np.concatenate([R, R[:, :1]], 1)
            run = np.concatenate([np.zeros((len(R), 1)), np.cumsum(np.linalg.norm(np.diff(loop, axis=1), axis=2), axis=1)], 1)
            S = np.stack([run, np.repeat(-heights[:, None] * .6, loop.shape[1], 1)], -1)
            g = half.grid(loop, S, chart, crease=50, flip=True, density=.8)
            half.polygon(R[-1], 'grey', (0, -1, 0))
            c = R[0].mean(0)
            half.triangles([[R[0][(i + 1) % R.shape[1]], R[0][i], c] for i in range(R.shape[1])], None, 'grey')
        # Long and shallow: the foot runs ahead of the wing's fixing, and the tail sweeps up to the flaperon's hinge.
        zb = lambda b: b[2] - AFT
        b = BOMBS[0]
        pylon(b[0], zb(b) - .62, zb(b) + 1.72, b[1] + .195, .058, 0, 'pylon1', (zb(b) - .92, zb(b) + 1.02))
        b = BOMBS[1]
        pylon(b[0], zb(b) - .48, zb(b) + 1.45, b[1] + .195, .055, 0, 'pylon2', (zb(b) - .86, zb(b) + .92))
        m = MISSILE
        pylon(m[0], zb(m) + .28, zb(m) + 1.40, m[1] + .185, .045, 0, 'pylon3', (zb(m) - .30, zb(m) + 1.15))
        if lod < 2:
            p = Pieces()
            n = self.q['small']
            for b, top in ((BOMBS[0], .16), (BOMBS[1], .16)):
                p.box('ejector rack', 'grey', (b[0], b[1] + .170, b[2] - .02), (.085, .055, 1.45))
                for dz in (-.36, .36) if lod == 0 else ():
                    for s in (1, -1):
                        p.rod('sway brace', 'steel', (b[0] + s * .035, b[1] + .165, b[2] + dz), (b[0] + s * .095, b[1] + .095, b[2] + dz), .012, 6)
            rail = [(m[2] - 1.42, .010, .012, m[1] + .15), (m[2] - 1.20, .034, .045, m[1] + .15), (m[2] + 1.05, .034, .050, m[1] + .15), (m[2] + 1.28, .030, .040, m[1] + .15)]
            p.body('missile rail', 'grey', [(z, w, h, cy) for z, w, h, cy in rail], n)
            p.box('rail shoe', 'steel', (m[0], m[1] + .098, m[2]), (.030, .04, 1.9))
            for q in p:
                if q['name'] == 'missile rail':
                    q['vertices'] = [(v[0] + m[0], v[1], v[2]) for v in q['vertices']]
            half.pieces(p)
        both = Part(self.charts)
        both.absorb(half)
        both.absorb(half.mirrored())
        self.parts['jet_pylons'] = both

    def stores(self):
        """The laser-guided bomb and the short-range missile, each about its own middle."""
        n = {0: 18, 1: 10, 2: 6}[self.level]
        bomb = Part(self.charts)
        c = (0, 0, 0)
        shape = [(-1.55, 0), (-1.545, .020), (-1.52, .034), (-1.44, .036), (-1.42, .046), (-1.34, .046), (-1.32, .036), (-1.18, .050), (-1.02, .066), (-.98, .086), (-.78, .088),
                            (-.76, .100), (-.62, .118), (-.40, .134), (-.10, .1365), (.42, .1365), (.62, .130), (.80, .112), (.95, .094), (1.30, .080), (1.52, .072), (1.54, .055), (1.55, 0)]
        if self.level:
            shape = shape[:1] + shape[3:-1:3 if self.level == 1 else 5] + shape[-1:]
        self.turn(bomb, c, shape, 'bomb', n, crease=35)
        p = Pieces()
        for k in range(4):
            a = math.pi / 4 + k * math.pi / 2
            e, f = np.array([math.cos(a), math.sin(a), 0]), np.array([math.sin(a), -math.cos(a), 0])
            z = lambda v: np.array([0, 0, v])
            if self.level < 2:
                p.plate('canard', 'dark', [e * .07 + z(-.98), e * .185 + z(-.90), e * .185 + z(-.80), e * .07 + z(-.78)], f, .010)
            p.plate('tail fin', 'olive', [e * .07 + z(.98), e * .205 + z(1.12), e * .205 + z(1.50), e * .07 + z(1.50)], f, .012)
        for s in (-.36, .36) if self.level < 2 else ():
            p.box('lug', 'steel', (0, .140, s), (.022, .03, .05))
        bomb.pieces(p)
        self.parts['bomb'] = bomb
        m = Part(self.charts)
        nose = [(-1.45, 0), (-1.445, .024), (-1.42, .044), (-1.37, .062), (-1.29, .076), (-1.20, .083)]
        case = [(-1.20, .083), (1.42, .083), (1.445, .076), (1.445, .055), (1.30, .045), (1.30, 0)]
        if self.level == 2:
            nose, case = [nose[0], nose[3], nose[5]], [case[0], (1.445, .083), (1.445, 0)]
        self.turn(m, c, nose, 'lens', n, crease=60)
        self.turn(m, c, case, 'missile', n, crease=35)
        p = Pieces()
        for k in range(4):
            a = math.pi / 4 + k * math.pi / 2
            e, f = np.array([math.cos(a), math.sin(a), 0]), np.array([math.sin(a), -math.cos(a), 0])
            p.plate('fin', 'grey', [e * .078 + [0, 0, 1.02], e * .225 + [0, 0, 1.25], e * .225 + [0, 0, 1.37], e * .078 + [0, 0, 1.37]], f, .009)
        m.pieces(p)
        self.parts['asraam'] = m

    def build(self):
        self.body()
        self.surfaces()
        if self.level < 2:
            self.gear()
        if self.level < 2:
            self.airbrake()
        self.pylons()
        self.stores()
        for name in list(self.parts):
            if name.endswith('_r'):
                self.parts[name[:-2] + '_l'] = self.parts[name].mirrored(other_side)
        return self


def _shelf(rows):
    """A flat deck through (z, half width, y) with a skirt, closed below."""
    top = [(w, y, z) for z, w, y in rows] + [(-w, y, z) for z, w, y in rows[::-1]]
    n = len(top)
    low = [(x, y - .10, z) for x, y, z in top]
    v = top + low
    faces = [tuple(range(n)), tuple(range(2 * n - 1, n - 1, -1))] + [(i, i + n, (i + 1) % n + n, (i + 1) % n) for i in range(n)]
    pts = np.array(v)
    n0 = np.cross(pts[1] - pts[0], pts[2] - pts[0])
    return v, faces if n0[1] > 0 else [f[::-1] for f in faces]


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--out', default=str(ROOT / 'assets/typhoon'))
    parser.add_argument('--no-textures', action='store_true')
    parser.add_argument('--draft', action='store_true', help='fewer occlusion pictures and one try at the layout, for looking at shapes')
    options = parser.parse_args()
    from typhoon_pack import write
    print(json.dumps(write(Path(options.out), textures=not options.no_textures, draft=options.draft), indent=1))


if __name__ == '__main__':
    main()
