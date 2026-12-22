"""The Westland Wyvern S.4: every part as plain geometry with its place on the painted skin, its hinges
and its mounts. tools/wyvern_skin.py paints the skin from these shapes, tools/model_wyvern.py puts them
into the blend and exports, and draws them without Blender.

Body frame: +X right wing, +Y up, -Z nose, metres. y = 0 is the propeller axis; z = 0 is where the flight
model has the centre of mass, which stands the main wheels on `gear.legs` in src/airframes.js.

Sources
  Length 42 ft 3 in (12.88 m), span 44 ft (13.41 m), wing 355 sq ft (33.0 m2), propeller 13 ft (3.96 m), height
    15 ft 9 in (4.80 m): Wikipedia, Westland Wyvern.
  Proportions: measured off the three-view on Wikimedia Commons (Westland Wyvern TF4 3-view line drawing) scaled to
    that length and span, and checked against the recognition silhouettes there. That gives a main wheel
    track of 4.4 m, a tailplane of 6.1 m, 5.6 degrees of dihedral from the fold at 2.55 m outwards on a flat centre section, the
    tail wheel 6.6 m behind the mains and the plan of every surface. The planform here encloses 33 m2.
    The drawing's side and front views disagree by six per cent on the fin; 3.42 m above the axis lies between.
  Photographs (Wikimedia Commons: VZ765 at Stretton, an S Mk 4 in flight, a TF.2 landing, VR137 in the museum):
    the canopy, spinner, exhaust and root intake shapes, the undercarriage doors, the finlets, the scheme.
  By eye: section shapes, cockpit contents, the wells, leg details, rocket rails and torpedo crutches, and the
    leg length, which is the flight model's. Rockets and the Mk 17 torpedo as in the earlier model (Royal Air
    Force Historical Society Journal 45).
"""
import math

import numpy as np

from shapes import Pieces, fan

SKIN = 'wyvern_skin'
GLASS = 'wyvern_glass'
SPAN, TIP = 6.705, 6.705
FOLD = 2.55

# ------------------------------------------------------------------ the skin: one square picture

SIZE = 2048
SCALE = 135.0                                      # pixels a metre
# Chart corners in pixels from the top left, and the metres that fall there.
FUSE = (8, 8, -3.86)                               # z along, the distance round the skin down from the bottom seam
FUSE_ROW = 356                                     # the row of the top centre line
FIN = {1: (1560, 8), -1: (1560, 392)}
WING = {'up': (8, 772), 'down': (8, 1218)}
TAIL = {'up': (8, 1662), 'down': (850, 1662)}
FINLET = (1700, 1662)
FAIRING, STRAKE = (8, 1950), (290, 1950)
SWATCH = (480, 1950, 40)
SWATCHES = ('metal', 'dark', 'rubber', 'well', 'spinner', 'blade', 'yellow', 'cockpit', 'leather', 'helmet', 'olive', 'sky', 'soot',
            'steel', 'torpedo', 'warhead', 'grey', 'red', 'green', 'hub', 'cloth')


def px(col, row):
    return col / SIZE, 1 - row / SIZE


def swatch(name):
    c, r, s = SWATCH
    return px(c + s * (SWATCHES.index(name) + .5), r + s / 2)


ROOT_TAIL, SQUEEZE = 1.64, .17                       # behind this the root's trailing fillet is drawn short, to fit the chart


def chart_wing(x, z, side):
    c, r = WING[side]
    if z > ROOT_TAIL:
        z = ROOT_TAIL + (z - ROOT_TAIL) * SQUEEZE
    return px(c + (x + SPAN) * SCALE, r + (z + 1.36) * SCALE)


def chart_tail(x, z, side):
    c, r = TAIL[side]
    return px(c + (x + 3.08) * SCALE, r + (z - 5.34) * SCALE)


def chart_fin(z, y, side):
    c, r = FIN[side]
    return px(c + (z - 4.0) * SCALE, r + (3.46 - y) * SCALE)


def chart_finlet(z, y):
    return px(FINLET[0] + (z - 5.9) * SCALE, FINLET[1] + (1.5 - y) * SCALE)


def chart_fairing(z, y):
    return px(FAIRING[0] + (z - .05) * SCALE, FAIRING[1] + (.36 - y) * SCALE)


def chart_strake(z, y):
    return px(STRAKE[0] + (z + 2.2) * SCALE, STRAKE[1] + (-.24 - y) * SCALE)


class Painted(Pieces):
    """Pieces that carry a uv for every corner of every face, and the chart they lie on."""

    def skin(self, name, region, vertices, faces, uv, smooth=True, material=SKIN):
        """`uv` is a list alongside `vertices`, or a function of (vertex index, face)."""
        p = self.add(name, material, vertices, faces, smooth)
        p['region'] = region
        p['uv'] = [tuple(uv(i, f) for i in f) for f in p['faces']] if callable(uv) else [tuple(uv[i] for i in f) for f in p['faces']]
        return p

    def sheet(self, name, region, vertices, faces, uv, smooth=True):
        """A skin whose uv come a face at a time, for sides on charts of their own that share an edge."""
        p = self.add(name, SKIN, vertices, faces, smooth)
        p['region'], p['uv'] = region, [tuple(u) for u in uv]
        return p

    def tone(self, colour, count=None):
        """The last piece, or the last `count`, in one flat colour of the skin."""
        for p in self[-(count or 1):]:
            p['material'], p['region'] = SKIN, 'swatch'
            p['uv'] = [tuple(swatch(colour) for _ in f) for f in p['faces']]
        return self[-1]


def lerp(table, t, column=1):
    return float(np.interp(t, [r[0] for r in table], [r[column] for r in table]))


def smooth_table(rows):
    """Monotone cubic through a table (Fritsch and Carlson's slopes, as scipy's PCHIP), so a lofted outline has
    no corners at its measured points. Called with a number or an array, it gives a row for each."""
    a = np.array(rows, float)
    x, y = a[:, 0], a[:, 1:]
    h = np.diff(x)[:, None]
    m = np.diff(y, axis=0) / h
    d = np.zeros_like(y)
    if len(x) == 2:
        d[:] = m[0]
    else:
        w1, w2 = 2 * h[1:] + h[:-1], h[1:] + 2 * h[:-1]
        same = m[:-1] * m[1:] > 0
        with np.errstate(divide='ignore', invalid='ignore'):
            d[1:-1] = np.where(same, (w1 + w2) / (w1 / m[:-1] + w2 / m[1:]), 0)
        for end, h0, h1, m0, m1 in ((0, h[0], h[1], m[0], m[1]), (-1, h[-1], h[-2], m[-1], m[-2])):
            e = ((2 * h0 + h1) * m0 - h0 * m1) / (h0 + h1)
            e = np.where(np.sign(e) != np.sign(m0), 0, e)
            d[end] = np.where((np.sign(m0) != np.sign(m1)) & (np.abs(e) > 3 * np.abs(m0)), 3 * m0, e)

    def at(t):
        t = np.clip(np.asarray(t, float), x[0], x[-1])
        k = np.clip(np.searchsorted(x, t, side='right') - 1, 0, len(x) - 2)
        g = (x[k + 1] - x[k])[..., None]
        u = (t - x[k])[..., None] / g
        return (y[k] * (1 + 2 * u) * (1 - u) ** 2 + d[k] * g * u * (1 - u) ** 2
                + y[k + 1] * u ** 2 * (3 - 2 * u) + d[k + 1] * g * u ** 2 * (u - 1))
    return at


def delaunay(points):
    """Triangles over plan points: no point lies inside another triangle's circle (Bowyer and Watson)."""
    p = np.array(points, float)
    middle, reach = p.mean(0), 50 * max(1.0, float(np.ptp(p)))
    # Points on a straight line or a circle have no single answer; a nudge far below a millimetre picks one.
    k = np.arange(len(p))
    p = p + 1e-7 * np.column_stack([np.sin(k * 12.9898), np.cos(k * 78.233)])
    p = np.vstack([p, middle + (0, 3 * reach), middle + (-3 * reach, -2 * reach), middle + (3 * reach, -2 * reach)])
    n = len(p) - 3

    def circle(t):
        a, b, c = p[list(t)]
        e = 2 * (a[0] * (b[1] - c[1]) + b[0] * (c[1] - a[1]) + c[0] * (a[1] - b[1]))
        o = np.array(((a @ a) * (b[1] - c[1]) + (b @ b) * (c[1] - a[1]) + (c @ c) * (a[1] - b[1]),
                      (a @ a) * (c[0] - b[0]) + (b @ b) * (a[0] - c[0]) + (c @ c) * (b[0] - a[0]))) / e
        return (*o, float((a - o) @ (a - o)))
    found = {(n, n + 1, n + 2): circle((n, n + 1, n + 2))}
    for i in range(n):
        hit = [t for t, (u, v, r) in found.items() if (p[i, 0] - u) ** 2 + (p[i, 1] - v) ** 2 < r]
        edges = {}
        for t in hit:
            del found[t]
            for e in ((t[0], t[1]), (t[1], t[2]), (t[2], t[0])):
                edges[frozenset(e)] = None if frozenset(e) in edges else e
        for e in edges.values():
            if e:
                found[(*e, i)] = circle((*e, i))
    return [t for t in found if max(t) < n]


def outward(vertices, faces, away):
    """Faces turned so that each looks the way `away(centre)` points."""
    v = np.array(vertices, float)
    out = []
    for f in faces:
        n = np.cross(v[f[1]] - v[f[0]], v[f[2]] - v[f[0]])
        if len(f) == 4 and np.linalg.norm(n) < 1e-9:
            n = np.cross(v[f[2]] - v[f[0]], v[f[3]] - v[f[0]])
        out.append(tuple(f) if n @ np.array(away(v[list(f)].mean(0)), float) >= 0 else tuple(reversed(f)))
    return out


def clean(vertices, faces):
    """Faces without repeated corners; what collapses to a line goes."""
    out = []
    for f in faces:
        g = []
        for i in f:
            if not g or math.dist(vertices[i], vertices[g[-1]]) > 1e-6:
                g.append(i)
        while len(g) > 1 and math.dist(vertices[g[0]], vertices[g[-1]]) < 1e-6:
            g.pop()
        if len(g) >= 3:
            out.append(tuple(g))
    return out


# ------------------------------------------------------------------ fuselage

#  z     top    bottom  half width  widest at  top's roundness
_BODY = smooth_table([
    (-3.80, .735, -.675, .705, .03, 2.0), (-3.74, .775, -.715, .74, .03, 2.0), (-3.60, .82, -.735, .757, .03, 2.0), (-3.14, .935, -.735, .768, .02, 2.0),
    (-2.20, 1.09, -.73, .768, .0, 2.05), (-1.00, 1.24, -.725, .722, .0, 2.35), (-.30, 1.262, -.72, .69, .02, 2.55), (.20, 1.265, -.70, .655, .04, 2.6),
    (.95, 1.275, -.66, .618, .08, 2.5), (1.66, 1.262, -.59, .578, .12, 2.2), (2.96, 1.125, -.505, .505, .17, 2.05), (3.95, .985, -.415, .425, .2, 2.0),
    (4.92, .90, -.335, .335, .22, 2.0), (5.42, .855, -.30, .29, .22, 2.0), (6.40, .74, -.215, .19, .2, 2.0), (6.83, .62, -.13, .13, .2, 2.0), (7.34, .36, .12, .04, .22, 2.0)])
# The canopy's plan: half width at the sill.
_SILL = smooth_table([(-3.8, .16), (-1.6, .16), (-.99, .17), (-.55, .30), (-.16, .385), (.30, .40), (.85, .345), (1.25, .215), (1.64, .06), (2.0, .06), (7.4, .03)])
COCKPIT = (-.36, .92)
TAIL_BAY = (3.95, 5.42, .13)
HINGE_RUDDER = 6.43
COLUMNS = 15


def body(z):
    top, bottom, half, wide, n = _BODY(z)
    if z > HINGE_RUDDER + 1e-6:                    # the tail cone runs on under the rudder
        top = min(top, .40)
    return top, bottom, half, wide, n


def ring_point(z, a):
    """Skin point at angle `a` from the top (0) round the right side to the bottom (pi)."""
    top, bottom, half, wide, n = body(z)
    s, c = math.sin(a), math.cos(a)
    if c >= 0:
        return half * s ** (2 / n), wide + (top - wide) * c ** (2 / n)
    return half * s, wide + (wide - bottom) * c


def angle_at(z, x, bottom=False):
    """The angle where the skin is `x` out from the middle, near the top or near the bottom."""
    lo, hi = 0.0, math.pi / 2
    for _ in range(40):
        m = (lo + hi) / 2
        if ring_point(z, math.pi - m if bottom else m)[0] < x:
            lo = m
        else:
            hi = m
    return math.pi - lo if bottom else lo


def ring(z):
    """The right half of a section, top to bottom. Column 2 is the canopy sill, the one before last the
    edge of the tail wheel bay."""
    half = body(z)[2]
    a2 = angle_at(z, min(float(_SILL(z)[0]), .5 * half))
    ab = angle_at(z, min(TAIL_BAY[2], .5 * half), True)
    angles = [0, a2 / 2, a2] + [a2 + (ab - a2) * k / (COLUMNS - 4) for k in range(1, COLUMNS - 3)] + [math.pi]
    return [ring_point(z, a) for a in angles]


def over_bay(corners):
    """Whether a face of the body crosses a wheel well: it is inside the wing there, and the well's own
    walls close the space."""
    q = np.array(corners, float)
    q[:, 0] = np.abs(q[:, 0])
    if q[:, 1].max() > .1:
        return False
    whole = bay()[0]
    for u in np.linspace(0, 1, 7):
        for w in np.linspace(0, 1, 7):
            x, y, z = (q[0] * (1 - u) + q[1] * u) * (1 - w) + (q[3] * (1 - u) + q[2] * u) * w
            if y < wing_up(x, z) - .08 and inside((x, z), whole):
                return True
    return False


def fuselage(out):
    stations = sorted({*(-3.80, -3.77, -3.74, -3.60, -3.14, -2.7, -2.2, -1.6), *(-1.3, -1.1, -.99, -.8, -.6, COCKPIT[0]), -.16, .08, .3, .52, .72, COCKPIT[1],
                       1.1, 1.35, 1.64, 1.9, 2.3, 2.7, 3.2, TAIL_BAY[0], 4.9, TAIL_BAY[1], 5.9, HINGE_RUDDER, HINGE_RUDDER + .001, 6.8, 7.1, 7.34})
    half = {z: ring(z) for z in stations}
    n = len(half[stations[0]])
    vertices, uv, index = [], [], {}
    for z in stations:
        run = [0.0]
        for a, b in zip(half[z], half[z][1:]):
            run.append(run[-1] + math.dist(a, b))
        for side in (1, -1):
            for k, (x, y) in enumerate(half[z]):
                if side < 0 and k == 0:
                    index[z, side, k] = index[z, 1, 0]
                    continue
                y0 = y
                # Under the wing the body stops short of the upper skin, which leaves the wheel wells clear.
                if wing_le(x) + .02 < z < wing_te(x) - .02 and wing_low(x, z) < y < wing_up(x, z):
                    y = wing_up(x, z) - .05
                index[z, side, k] = len(vertices)
                vertices.append((side * x, y, z))
                uv.append(px(FUSE[0] + (z - FUSE[2]) * SCALE, FUSE_ROW + side * run[k] * SCALE))
    faces = []
    for a, b in zip(stations, stations[1:]):
        for side in (1, -1):
            for k in range(n - 1):
                if k < 2 and COCKPIT[0] - 1e-6 <= a and b <= COCKPIT[1] + 1e-6:
                    continue
                if k == n - 2 and TAIL_BAY[0] - 1e-6 <= a and b <= TAIL_BAY[1] + 1e-6:
                    continue
                q = (index[a, side, k], index[b, side, k], index[b, side, k + 1], index[a, side, k + 1])
                if over_bay([vertices[i] for i in q]):
                    continue
                faces.append(q if side > 0 else q[::-1])
    end = [index[stations[-1], 1, k] for k in range(n)] + [index[stations[-1], -1, k] for k in range(n - 1, 0, -1)]
    faces += outward(vertices, [tuple(end)], lambda c: (0, 0, 1))
    step = (HINGE_RUDDER, HINGE_RUDDER + .001)      # the flat above the tail cone, where the rudder's foot turns
    faces = [f if not {vertices[i][2] for i in f} == set(step) else f for f in faces]
    faces = clean(vertices, faces)
    out.skin('Fuselage', 'fuselage', vertices, faces, uv)
    # Cowl lip and the annular intake behind the spinner.
    half = ring(-3.80)
    mouth = half + [(-x, y) for x, y in half[-2:0:-1]]
    lip, sides = [], len(mouth)
    for r, z in ((.0, -3.80), (.03, -3.812), (.055, -3.80), (.072, -3.76), (.085, -3.6), (.10, -3.2)):
        row = []
        for x, y in mouth:
            d = math.hypot(x, y)
            row.append((x * (1 - r / d), y * (1 - r / d), z))
        lip.append(row)
    v = [p for row in lip for p in row]
    f = [(k * sides + i, k * sides + (i + 1) % sides, (k + 1) * sides + (i + 1) % sides, (k + 1) * sides + i) for k in range(len(lip) - 1) for i in range(sides)]
    out.add('Cowl lip', SKIN, v, outward(v, f, lambda c: (-c[0], -c[1], -.6 if c[2] < -3.78 else 0)), True)
    out.tone('sky')
    bright = len([1 for k in range(2) for _ in range(sides)])
    out[-1]['uv'] = [tuple(swatch('sky' if k < bright else 'dark') for _ in face) for k, face in enumerate(out[-1]['faces'])]
    # Guide vanes across the intake, and the wall behind them.
    vanes, vf = [], []
    for i in range(16):
        a = i * math.tau / 16
        c, s = math.cos(a), math.sin(a)
        b = len(vanes)
        vanes += [(c * .54, s * .54, -3.55), (c * .66, s * .66, -3.55), (c * .66, s * .66, -3.3), (c * .54, s * .54, -3.3)]
        vanes += [(x + s * .004, y - c * .004, z) for x, y, z in vanes[-4:]]
        vf += [(b + 3, b + 2, b + 1, b), (b + 4, b + 5, b + 6, b + 7)]
    out.add('Intake vane', SKIN, vanes, vf)
    out.tone('steel')
    wall = [(math.cos(i * math.tau / 18) * .72, math.sin(i * math.tau / 18) * .72, -3.25) for i in range(18)]
    out.add('Intake wall', SKIN, wall, outward(wall, [tuple(range(18))], lambda c: (0, 0, -1)))
    out.tone('dark')
    spin(out, 'Gearbox cowl', [(-4.29, .512), (-4.29, .532), (-4.1, .555), (-3.8, .572), (-3.2, .575)], 'spinner')


def spin(out, name, profile, colour, sides=24, at=(0, 0, 0)):
    """A surface of revolution about the propeller axis; profile is [(z, radius)...] running aft."""
    v = [(at[0] + r * math.cos(i * math.tau / sides), at[1] + r * math.sin(i * math.tau / sides), at[2] + z) for z, r in profile for i in range(sides)]
    f = []
    for k in range(len(profile) - 1):
        for i in range(sides):
            f.append((k * sides + i, k * sides + (i + 1) % sides, (k + 1) * sides + (i + 1) % sides, (k + 1) * sides + i))
    middle = {}
    f = clean(v, f)
    f = outward(v, f, lambda c: _spin_out(profile, c, at))
    out.add(name, SKIN, v, f, True)
    return out.tone(colour)


def _spin_out(profile, c, at):
    # The outward side of the profile at this band: across its run, away from the axis for a run aft.
    z, r = c[2] - at[2], math.hypot(c[0] - at[0], c[1] - at[1])
    best = min(zip(profile, profile[1:]), key=lambda s: _off(s, z, r))
    dz, dr = best[1][0] - best[0][0], best[1][1] - best[0][1]
    u = ((c[0] - at[0]) / max(r, 1e-6), (c[1] - at[1]) / max(r, 1e-6))
    return (u[0] * dz, u[1] * dz, -dr)


def _off(s, z, r):
    a, b = np.array(s[0]), np.array(s[1])
    t = np.clip(((z - a[0]) * (b - a)[0] + (r - a[1]) * (b - a)[1]) / max(1e-9, (b - a) @ (b - a)), 0, 1)
    return math.dist(a + (b - a) * t, (z, r))


# ------------------------------------------------------------------ wing

_LE = [(0, -1.30), (.92, -1.30), (6.10, -.655), (6.35, -.55), (6.55, -.36), (6.66, -.16), (SPAN, .05)]
_TE = smooth_table([(0, 2.9), (.45, 2.88), (.62, 2.42), (.92, 1.90), (1.4, 1.80), (2.55, 1.71), (3.76, 1.555), (4.9, 1.333), (5.6, 1.10), (6.15, .85), (6.45, .61), (6.62, .36), (SPAN, .05)])
_MID = [(0, -.525), (.92, -.535), (FOLD, -.572), (SPAN, -.165)]
_THICK = [(0, .455), (.92, .44), (FOLD, .365), (6.1, .19), (6.45, .13), (SPAN, .0)]
AILERON = (3.82, 6.12)
FLAP_OUT, FLAP_IN = (2.74, 3.66), (.98, 2.48)


def wing_le(x):
    return lerp(_LE, abs(x))


def wing_te(x):
    return float(_TE(abs(x))[0])


def foil(t):
    """Half thickness of the section, 1 at its greatest, over the chord."""
    t = min(1.0, max(0.0, t))
    return (1.48 * math.sqrt(t) - .63 * t - 1.76 * t ** 2 + 1.42 * t ** 3 - .51 * t ** 4) / .5


def wing_half(x, z):
    a, b = wing_le(x), wing_te(x)
    return lerp(_THICK, abs(x)) / 2 * foil((z - a) / max(1e-6, b - a))


def wing_mid(x, z):
    a, b = wing_le(x), wing_te(x)
    t = min(1.0, max(0.0, (z - a) / max(1e-6, b - a)))
    return lerp(_MID, abs(x)) + .035 * 4 * t * (1 - t) * lerp(_THICK, abs(x)) / .45


def wing_up(x, z):
    return wing_mid(x, z) + wing_half(x, z)


def wing_low(x, z):
    return wing_mid(x, z) - wing_half(x, z)


def aileron_hinge(x):
    return .905 + (x - 3.79) * (.30 - .905) / (6.16 - 3.79)


def hinge_line(x):
    """Where the moving part behind the fixed wing begins, or None."""
    if AILERON[0] <= x <= AILERON[1]:
        return aileron_hinge(x)
    if FLAP_OUT[0] <= x <= FLAP_OUT[1]:
        return 1.13
    if FLAP_IN[0] <= x <= FLAP_IN[1]:
        return 1.12
    return None


GAP = .012
CHORD = [0, .004, .018, .05, .11, .20, .32, .46, .62, .80, 1.0]
TAIL_CHORD = [0, .005, .025, .08, .18, .34, .58, 1.0]


# The wheel wells, right side, in plan (x, z). The hinge of the inner door is the edge at the smallest x.
PIVOT = (2.2, -.50, -.86)
WHEEL = (2.2, -2.02, -1.3)
WHEEL_R, WHEEL_W = .38, .23
STOWED_X = .80


def stowed_wheel():
    p, d = np.array(PIVOT), np.array(WHEEL)
    length = np.linalg.norm(d - p)
    y = -.525
    across = p[0] - STOWED_X
    return np.array([STOWED_X, y, p[2] + math.sqrt(length ** 2 - across ** 2 - (y - p[1]) ** 2)])


STOWED = stowed_wheel()


def main_turn():
    """The rotation that takes the right leg from down to stowed, as (axis, angle)."""
    p, d, s = np.array(PIVOT), np.array(WHEEL), STOWED
    u, v = (d - p) / np.linalg.norm(d - p), (s - p) / np.linalg.norm(s - p)
    a = np.array([1.0, 0, 0])
    a -= u * (a @ u)
    a /= np.linalg.norm(a)
    b = np.array([0, -1.0, 0])
    b -= v * (b @ v)
    b /= np.linalg.norm(b)
    m = np.column_stack([v, b, np.cross(v, b)]) @ np.column_stack([u, a, np.cross(u, a)]).T
    angle = math.acos(min(1, max(-1, (np.trace(m) - 1) / 2)))
    axis = np.array([m[2, 1] - m[1, 2], m[0, 2] - m[2, 0], m[1, 0] - m[0, 1]]) / (2 * math.sin(angle))
    return axis, angle


def rotate(p, axis, angle, about=(0, 0, 0)):
    v = np.array(p, float) - about
    k = np.array(axis, float) / np.linalg.norm(axis)
    return tuple(v * math.cos(angle) + np.cross(k, v) * math.sin(angle) + k * (k @ v) * (1 - math.cos(angle)) + about)


def bay_outline():
    """Round the stowed wheel, narrowing along the leg to the pivot; split where the two doors meet."""
    s, p = STOWED[[0, 2]], np.array(PIVOT)[[0, 2]]
    along = (p - s) / np.linalg.norm(p - s)
    side = np.array([-along[1], along[0]])           # aft and outboard
    r = WHEEL_R + .045
    inner = .355
    cut = .50
    a, b = s + along * cut - side * r * .86, s + along * cut + side * r * .86
    far = np.linalg.norm(p - s) + .17
    c, d = s + along * far - side * .155, s + along * far + side * .155
    front, back = s[1] - r, s[1] + r
    wheel = [tuple(a), (s[0] + .02, front - .0), (inner + .10, front + .06), (inner, front + .16), (inner, back - .16), (inner + .10, back - .04), (s[0] + .10, back + .02), tuple(b)]
    leg = [tuple(b), tuple(d), tuple(c), tuple(a)]
    return wheel, leg


def dense(line, step=.2):
    out = []
    for p, q in zip(line, line[1:] + line[:1]):
        n = max(1, math.ceil(math.dist(p, q) / step))
        out += [(p[0] + (q[0] - p[0]) * k / n, p[1] + (q[1] - p[1]) * k / n) for k in range(n)]
    return out


def inside(p, poly):
    x, z = p
    hit = False
    for (x0, z0), (x1, z1) in zip(poly, poly[1:] + poly[:1]):
        if (z0 > z) != (z1 > z) and x < (x1 - x0) * (z - z0) / (z1 - z0) + x0:
            hit = not hit
    return hit


def near_edge(p, poly):
    best = 9
    for a, b in zip(poly, poly[1:] + poly[:1]):
        a, b = np.array(a), np.array(b)
        t = np.clip((np.array(p) - a) @ (b - a) / max(1e-12, (b - a) @ (b - a)), 0, 1)
        best = min(best, math.dist(a + (b - a) * t, p))
    return best


def leg_doors():
    """The leg's part of the well as two outlines: what rides on the leg, and the piece about the pivot, which
    would swing up through the wing if it rode with it."""
    b, d, c, a = bay_outline()[1]
    k = .60
    mid = lambda p, q: (p[0] + (q[0] - p[0]) * k, p[1] + (q[1] - p[1]) * k)
    aft, fore = mid(b, d), mid(a, c)
    return dense([b, aft, fore, a]), dense([aft, d, c, fore]), aft, d


def bay():
    wheel, leg = bay_outline()
    wheel_d, leg_d = dense(wheel), dense(leg)
    # The whole outline: the wheel's part without the shared edge, then the leg's without it.
    n = dense([wheel[-1], wheel[0]] + [wheel[0]])
    whole = [p for p in wheel_d if near_edge(p, [wheel[0], wheel[-1]]) > 1e-6 or p in (tuple(wheel[0]), tuple(wheel[-1]))]
    whole += [p for p in leg_d if near_edge(p, [leg[0], leg[-1]]) > 1e-6]
    return whole, wheel_d, leg_d


def turn2(a, b):
    return a[0] * b[1] - a[1] * b[0]


def patch(outline, extra=(), hole=None, inner=None):
    """Triangles of a plan region: its outline, loose points inside and an optional hole."""
    points = list(outline) + (list(hole) if hole else []) + list(extra)
    edges = [e for ring in (outline, hole or []) for e in zip(ring, list(ring[1:]) + list(ring[:1]))]
    while True:                                        # a side the triangles cross is halved until they follow it
        t = delaunay(points)
        have = {frozenset((f[i], f[i - 1])) for f in t for i in range(3)}
        index = {tuple(p): i for i, p in enumerate(points)}
        lost = [e for e in edges if frozenset((index[tuple(e[0])], index[tuple(e[1])])) not in have]
        if not lost:
            break
        for a, b in lost:
            m = ((a[0] + b[0]) / 2, (a[1] + b[1]) / 2)
            points.append(m)
            edges.remove((a, b))
            edges += [(a, m), (m, b)]
    keep = []
    for f in t:
        c = np.array(points)[list(f)].mean(0)
        if inside(c, outline) and not (hole and inside(c, hole)):
            a, b, d = np.array(points)[list(f)]
            if abs(turn2(b - a, d - a)) > 1e-7:
                keep.append(tuple(int(i) for i in f))
    area = lambda p: abs(sum(a[0] * b[1] - b[0] * a[1] for a, b in zip(p, p[1:] + p[:1]))) / 2
    covered = sum(abs(turn2(np.array(points[b]) - points[a], np.array(points[c]) - points[a])) / 2 for a, b, c in keep)
    wanted = area(list(outline)) - (area(list(hole)) if hole else 0)
    assert abs(covered - wanted) < 2e-3, f'the triangles cross an outline: {covered} for {wanted}'
    return points, keep


def wing(out, side):
    cuts = [0, .45, .70, .92, FLAP_IN[0], 1.5, 2.0, FLAP_IN[1], FOLD, FLAP_OUT[0], 3.2, FLAP_OUT[1], AILERON[0], 4.4, 5.0, 5.6, AILERON[1], 6.32, 6.48, 6.6, 6.66, SPAN - .004]
    bay_all = bay()[0]
    vertices, joined, charts, at = [], [], [], {}
    for face in ('up', 'down'):
        height = wing_up if face == 'up' else wing_low
        faces = []

        def vertex(x, z):
            nose = z - wing_le(x) < 1e-5
            key = (round(x, 5), round(z, 5), 'nose' if nose else face)
            if key not in at:
                at[key] = len(vertices)
                vertices.append((side * x, wing_mid(x, z) if nose else height(x, z), z))
            return at[key]

        def line(x, low, high):
            m = (low + high) / 2
            h = hinge_line(m)
            a, b = wing_le(x), wing_te(x)
            full = [a + (b - a) * t for t in CHORD]
            if h is None:
                return full
            h = hinge_line(min(max(x, low + 1e-6), high - 1e-6)) - GAP
            return [z for z in full if z < h - .05] + [h] * (len(CHORD) - len([z for z in full if z < h - .05]))
        if face == 'down':                           # one sheet with the well cut out of it
            grid = [(line(x0, x0, x1), line(x1, x0, x1), x0, x1) for x0, x1 in zip(cuts, cuts[1:]) if x1 <= 2.74 + 1e-9]
            points, quads = set(), []
            for z0, z1, x0, x1 in grid:
                for k in range(len(CHORD) - 1):
                    q = [(x0, z0[k]), (x0, z0[k + 1]), (x1, z1[k + 1]), (x1, z1[k])]
                    quads.append(q)
            touched = [q for q in quads if any(near_edge(p, bay_all) < .05 or inside(p, bay_all) for p in q) or any(inside(p, q) or near_edge(p, q) < .10 for p in bay_all)]
            plain = [q for q in quads if q not in touched]
            for q in plain:
                faces.append(tuple(vertex(*p) for p in q))
            # The outline of the touched block: edges that belong to one quad only.
            edges = {}
            for q in touched:
                for a, b in zip(q, q[1:] + q[:1]):
                    a, b = tuple(np.round(a, 6)), tuple(np.round(b, 6))
                    if a != b:
                        edges[a, b] = 1
            rim = {a: b for a, b in edges if (b, a) not in edges}
            start = next(iter(rim))
            loop = [start]
            while rim[loop[-1]] != start:
                loop.append(rim[loop[-1]])
            loose = {tuple(np.round(p, 6)) for q in touched for p in q} - set(loop)
            loose = [p for p in loose if not inside(p, bay_all) and near_edge(p, bay_all) > .09]
            pts, tris = patch(loop, loose, bay_all)
            for t in tris:
                faces.append(tuple(vertex(*pts[i]) for i in t))
            rest = [(x0, x1) for x0, x1 in zip(cuts, cuts[1:]) if x1 > 2.74 + 1e-9]
        else:
            rest = list(zip(cuts, cuts[1:]))
        for x0, x1 in rest:
            z0, z1 = line(x0, x0, x1), line(x1, x0, x1)
            for k in range(len(CHORD) - 1):
                faces.append((vertex(x0, z0[k]), vertex(x0, z0[k + 1]), vertex(x1, z1[k + 1]), vertex(x1, z1[k])))
        faces = clean(vertices, faces)
        faces = outward(vertices, faces, lambda c, s=1 if face == 'up' else -1: (0, s, 0))
        joined += faces
        charts += [[chart_wing(vertices[i][0], vertices[i][2], face) for i in f] for f in faces]
    out.sheet('Wing', 'wing', vertices, joined, charts)
    # Leading edge: both skins start on the same line, so the join is closed. Behind, each cut has a wall.
    shut = []
    for low, high in (FLAP_IN, FLAP_OUT, AILERON):
        xs = [x for x in cuts if low <= x <= high]
        for a, b in zip(xs, xs[1:]):
            za, zb = hinge_line(a) - GAP, hinge_line(b) - GAP
            shut.append([(side * a, wing_up(a, za), za), (side * b, wing_up(b, zb), zb), (side * b, wing_low(b, zb), zb), (side * a, wing_low(a, za), za)])
    v = [p for q in shut for p in q]
    out.add('Shroud', SKIN, v, outward(v, [(4 * k, 4 * k + 1, 4 * k + 2, 4 * k + 3) for k in range(len(shut))], lambda c: (0, 0, 1)))
    out.tone('dark')
    for x, way in ((FLAP_IN[0], 1), (FLAP_IN[1], -1), (FLAP_OUT[0], 1), (FLAP_OUT[1], -1), (AILERON[0], 1), (AILERON[1], -1)):
        start = hinge_line(x) - GAP
        zs = [start + (wing_te(x) - start) * k / 4 for k in range(5)]
        v = [(side * x, wing_up(x, z), z) for z in zs] + [(side * x, wing_low(x, z), z) for z in zs]
        out.add('Rib', SKIN, v, outward(v, [(k, k + 1, k + 6, k + 5) for k in range(4)], lambda c, w=way * side: (w, 0, 0)))
        out.tone('dark')
    well(out, side)


def well(out, side):
    outline = bay()[0]
    roof = lambda x, z: min(wing_up(x, z) - .10, wing_low(x, z) + .335)
    n = len(outline)
    v = [(side * x, wing_low(x, z), z) for x, z in outline] + [(side * x, roof(x, z), z) for x, z in outline]
    f = []
    for i in range(n):                                 # the outline bends, so each wall asks which side of it is in
        a, b = np.array(outline[i]), np.array(outline[(i + 1) % n])
        m, t = (a + b) / 2, (b - a) / np.linalg.norm(b - a)
        w = np.array((-t[1], t[0]))
        if not inside(tuple(m + w * .01), outline):
            w = -w
        f += outward(v, [(i, (i + 1) % n, (i + 1) % n + n, i + n)], lambda p: (side * w[0], 0, w[1]))
    pts, tris = patch(outline)
    f += outward(v, [tuple(i + n for i in t) for t in tris], lambda p: (0, -1, 0))
    out.add('Wheel well', SKIN, v, f)
    out.tone('well')
    # Two ribs across the well, so it reads as structure.
    s, p = STOWED[[0, 2]], np.array(PIVOT)[[0, 2]]
    u = (p - s) / np.linalg.norm(p - s)
    w = np.array([-u[1], u[0]])
    for d, r in ((.62, .28), (.95, .22)):
        a, b = s + u * d - w * r, s + u * d + w * r
        y = roof(*a) - .02
        out.rod('Well rib', SKIN, (side * a[0], y, a[1]), (side * b[0], y, b[1]), .022, 5, caps=False)
        out.tone('metal')


def moving(out, name, region, stations, front, back, up, low, chart, turned=lambda x, y, z: (x, y, z), rows=4, sides=('up', 'down')):
    """A control surface behind a hinge: a rounded nose of the local thickness, then both skins to the
    trailing edge, closed at the ends. Stations run along the hinge."""
    vertices, uv, at, faces = [], [], {}, []
    prof = []
    for s in stations:
        a, b = front(s), back(s)
        h = (up(s, a) - low(s, a)) / 2
        m = (up(s, a) + low(s, a)) / 2
        nose = min(h * .8, .07)
        arc = [(a - nose * math.sin(t) + 0 * h, m + h * math.cos(t)) for t in (math.pi * k / 4 for k in range(1, 4))]
        zs = [a + (b - a) * k / rows for k in range(rows + 1)]
        prof.append(([(z, up(s, z)) for z in reversed(zs)], arc, [(z, low(s, z)) for z in zs]))
    per = len(prof[0][0]) + len(prof[0][1]) + len(prof[0][2])
    for s, (top, arc, bottom) in zip(stations, prof):
        for group, points in ((sides[0], top), (sides[0], arc), (sides[1], bottom)):
            for z, y in points:
                vertices.append(turned(s, y, z))
                uv.append(chart(s, y, z, group))
    for k in range(len(stations) - 1):
        for i in range(per - 1):
            faces.append((k * per + i, k * per + i + 1, (k + 1) * per + i + 1, (k + 1) * per + i))
    v = np.array(vertices)
    centre = lambda c: v[np.argsort(np.abs(v - c).sum(1))[:2 * per]].mean(0)
    faces = clean(vertices, faces)
    mids = np.array([v[k * per:(k + 1) * per].mean(0) for k in range(len(stations))])

    def away(c):
        near = mids[np.argmin(np.linalg.norm(mids - c, axis=1))]
        along = mids[-1] - mids[0]
        d = c - near
        return d - along * (d @ along) / (along @ along)
    # Settle the winding by the enclosed volume, as a loft does.
    ends = [tuple(range(per)), tuple(reversed(range((len(stations) - 1) * per, len(stations) * per)))]
    from shapes import volume
    if volume(vertices, faces + ends) < 0:
        faces, ends = [f[::-1] for f in faces], [f[::-1] for f in ends]
    out.skin(name, region, vertices, faces, uv)
    base = [vertices[i] for i in (*range(per), *range((len(stations) - 1) * per, len(stations) * per))]
    along = mids[-1] - mids[0]
    capf = outward(base, [tuple(range(per))], lambda c: -along) + outward(base, [tuple(range(per, 2 * per))], lambda c: along)
    out.add(name + ' end', SKIN, base, capf)
    out.tone('dark')


def wing_part(low, high, side, name, count=4):
    out = Painted()
    e = .008
    stations = [low + e + (high - low - 2 * e) * k / (count - 1) for k in range(count)]
    moving(out, name, 'wing', stations, hinge_line, wing_te, wing_up, wing_low,
           lambda x, y, z, face: chart_wing(side * x, z, face), lambda x, y, z: (side * x, y, z))
    a, b = stations[0], stations[-1]
    p = [np.array((side * x, wing_mid(x, hinge_line(x)), hinge_line(x))) for x in (a, b)]
    axis = (p[1] - p[0]) * side                       # to the right on both wings, so one sign is one way
    return out, tuple((p[0] + p[1]) / 2), tuple(axis / np.linalg.norm(axis))


# ------------------------------------------------------------------ what grows out of the wing root

def strake(out, side):
    """The root's leading edge, brought forward along the cowl to a small round intake."""
    rings, sides = [], 14
    for z, cx, cy, rx, ry in ((-1.75, .66, -.50, .08, .08), (-2.10, .665, -.50, .095, .095), (-2.18, .665, -.50, .115, .115), (-2.15, .66, -.50, .14, .14), (-1.9, .65, -.50, .17, .165),
                              (-1.6, .65, -.505, .222, .19), (-1.3, .665, -.515, .285, .205), (-1.05, .70, -.525, .33, .20), (-.80, .74, -.53, .33, .17)):
        rings.append([(side * (cx + rx * math.cos(a)), cy + ry * math.sin(a), z) for a in (i * math.tau / sides for i in range(sides))])
    for name, part, inward in (('Root intake', rings[:3], True), ('Root strake', rings[2:], False)):
        v = [p for r in part for p in r]
        f = [(k * sides + i, k * sides + (i + 1) % sides, (k + 1) * sides + (i + 1) % sides, (k + 1) * sides + i) for k in range(len(part) - 1) for i in range(sides)]
        mid = lambda c: np.array((side * lerp([(-2.18, .665), (-1.6, .65), (-.8, .74)], c[2]), -.51, c[2]))
        f = outward(v, f, lambda c, s=-1 if inward else 1: s * (c - mid(c)))
        if inward:
            v += [(side * .66, -.50, -1.75)]
            f += outward(v, [(i, (i + 1) % sides, len(v) - 1) for i in range(sides)], lambda c: (0, 0, -1))
            out.add(name, SKIN, v, f, True)
            out.tone('dark')
        else:
            out.skin(name, 'strake', v, f, [chart_strake(p[2], p[1]) for p in v])


HOLE = (1.17, .035, .27, .185)                        # the jet pipe's mouth: z, y, half length, half height


def fairing(out, side):
    """The jet pipe's fairing over the wing root, with its mouth in the face that slopes back to the body."""
    bulge = smooth_table([(.10, .0), (.35, .075), (.62, .165), (.84, .245), (.95, .262), (1.10, .245), (1.55, .115), (2.0, .0)])
    tall = smooth_table([(.10, .16), (.50, .25), (.92, .285), (1.45, .26), (2.0, .15)])

    def out_at(z, y):
        q = (y - .02) / float(tall(z)[0])
        base = ring_width(z, y)
        return base - .02 + float(bulge(z)[0]) * max(0.0, 1 - abs(q) ** 2.4) ** .62
    zs = [.10, .28, .45, .62, .78, .92, 1.1, 1.3, 1.5, 1.68, 1.85, 2.0]
    qs = [-1, -.93, -.8, -.6, -.35, 0, .35, .6, .8, .93, 1]
    edge = [(z, .02 + float(tall(z)[0])) for z in zs] + [(zs[-1], .02 + float(tall(zs[-1])[0]) * q) for q in qs[::-1][1:-1]]
    edge += [(z, .02 - float(tall(z)[0])) for z in reversed(zs)] + [(zs[0], .02 + float(tall(zs[0])[0]) * q) for q in qs[1:-1]]
    hz, hy, a, b = HOLE
    rim = [(hz + a * math.cos(t), hy + b * math.sin(t)) for t in (i * math.tau / 20 for i in range(20))]
    loose = [(z, .02 + float(tall(z)[0]) * q) for z in zs[1:-1] for q in qs[1:-1]]
    loose = [p for p in loose if not inside(p, rim) and near_edge(p, rim) > .05]
    pts, tris = patch(edge, loose, rim)
    v = [(side * out_at(z, y), y, z) for z, y in pts]
    out.skin('Jet pipe fairing', 'fairing', v, outward(v, tris, lambda c: (side, 0, 0)), [chart_fairing(z, y) for z, y in pts])
    # Rolled lip and the pipe running in and forward.
    ring0 = [np.array((side * out_at(z, y), y, z)) for z, y in rim]
    c = sum(ring0) / len(ring0)
    n = len(ring0)
    lips = [[p for p in ring0], [c + (p - c) * .96 + np.array((side * .014, 0, 0)) for p in ring0], [c + (p - c) * .90 + np.array((side * .004, 0, 0)) for p in ring0]]
    v = [tuple(p) for r in lips for p in r]
    f = [(k * n + i, k * n + (i + 1) % n, (k + 1) * n + (i + 1) % n, (k + 1) * n + i) for k in range(2) for i in range(n)]
    out.add('Pipe lip', SKIN, v, outward(v, f, lambda p: (side, 0, 0)), True)
    out.tone('steel')
    # The pipe runs forward and in until it meets the body, whose skin closes the fairing behind it.
    back = []
    for p in lips[2]:
        y, z = c[1] - .01 + (p[1] - c[1]) * .8, c[2] - .24 + (p[2] - c[2]) * .8
        back.append((side * (ring_width(z, y) + .025), y, z))
    v = [tuple(p) for p in lips[2]] + back
    run = np.mean(back, 0) - c
    f = outward(v, [(i, (i + 1) % n, (i + 1) % n + n, i + n) for i in range(n)], lambda p: c + run / 2 - p)
    f += outward(v, [tuple(range(n, 2 * n))], lambda p: (side, 0, 0))
    out.add('Jet pipe', SKIN, v, f, True)
    out.tone('soot')


def ring_width(z, y):
    """Half width of the bare fuselage at a height."""
    top, bottom, half, wide, n = body(z)
    if y >= wide:
        return half * max(0.0, 1 - ((y - wide) / (top - wide)) ** n) ** (1 / n)
    return half * math.sqrt(max(0.0, 1 - ((wide - y) / (wide - bottom)) ** 2))


# ------------------------------------------------------------------ tail

_FIN_LE = smooth_table([(.60, 4.10), (.92, 4.33), (1.00, 4.62), (1.12, 4.80), (1.30, 4.905), (1.60, 5.03), (2.40, 5.33), (3.10, 5.59), (3.28, 5.68), (3.38, 5.80), (3.42, 5.96)])
_FIN_TE = smooth_table([(.40, 7.36), (.73, 7.34), (1.50, 7.23), (1.95, 7.08), (2.70, 6.68), (3.20, 6.27), (3.34, 6.12), (3.42, 5.96)])
_FIN_T = [(.6, .185), (1.3, .175), (3.1, .085), (3.36, .05), (3.42, 0)]
RUDDER = (.425, 2.36, 2.70)                            # foot, top of the main part, top of the horn
HORN = 6.17


def fin_half(y, z):
    a, b = float(_FIN_LE(y)[0]), float(_FIN_TE(y)[0])
    if y < 1.3:                                        # the fillet's long chord keeps the fin's own thickness
        a = max(a, 4.905 - (1.3 - y) * .45) if z > 4.95 else a
    return lerp(_FIN_T, y) / 2 * foil((z - a) / max(1e-6, b - a))


def fin(out):
    ys = [.60, .92, 1.00, 1.12, 1.30, 1.60, 2.0, RUDDER[1], RUDDER[2], 3.0, 3.2, 3.31, 3.38, 3.41]
    vertices, joined, charts = [], [], []
    for side in (1, -1):
        faces = []

        def row(y, cut):
            a, b = float(_FIN_LE(y)[0]), float(_FIN_TE(y)[0])
            zs = [a + (b - a) * t for t in TAIL_CHORD]
            if cut:
                zs = [z if z < cut - .04 else cut for z in zs]
            i = len(vertices)
            for z in zs:
                vertices.append((side * fin_half(y, z), y, z))
            return i
        for y0, y1 in zip(ys, ys[1:]):
            cut = HINGE_RUDDER - GAP if y1 <= RUDDER[1] + 1e-6 else HORN - GAP if y1 <= RUDDER[2] + 1e-6 else None
            a, b = row(y0, cut), row(y1, cut)
            faces += [(a + k, a + k + 1, b + k + 1, b + k) for k in range(len(TAIL_CHORD) - 1)]
        faces = outward(vertices, clean(vertices, faces), lambda c: (side, 0, 0))
        joined += faces
        charts += [[chart_fin(vertices[i][2], vertices[i][1], side) for i in f] for f in faces]
    out.sheet('Fin', 'fin', *weld(vertices, joined, charts, lambda p: float(_FIN_LE(p[1])[0]) - p[2] > -1e-5))
    v, f = [], []
    for low, high, z in ((.60, RUDDER[1], HINGE_RUDDER - GAP), (RUDDER[1], RUDDER[2], HORN - GAP)):
        for a, b in ((low, (low + high) / 2), ((low + high) / 2, high)):
            i = len(v)
            v += [(-fin_half(a, z), a, z), (fin_half(a, z), a, z), (fin_half(b, z), b, z), (-fin_half(b, z), b, z)]
            f.append((i, i + 1, i + 2, i + 3))
    n = len(f)
    f = outward(v, f, lambda c: (0, 0, 1))
    for y, z0, z1, way in ((RUDDER[1], HORN - GAP, HINGE_RUDDER - GAP, -1), (RUDDER[2], HORN - GAP, None, -1)):
        z1 = z1 or float(_FIN_TE(y)[0])
        zs = [z0 + (z1 - z0) * k / 4 for k in range(5)]
        i = len(v)
        v += [(fin_half(y, z), y, z) for z in zs] + [(-fin_half(y, z), y, z) for z in zs]
        f += outward(v, [(i + k, i + k + 1, i + k + 6, i + k + 5) for k in range(4)], lambda c, w=way: (0, w, 0))
    out.add('Fin shroud', SKIN, v, f)
    out.tone('dark')


def weld(vertices, faces, uv, nose):
    """One vertex a place and side, so a skin built strip by strip shades without seams. The sides meet on
    one line of corners at the leading edge, where `nose(point)` is true, and stay apart at the trailing edge."""
    at, new, v = {}, {}, []
    v_ = np.array(vertices, float)
    out = []
    for f in faces:
        n = np.cross(v_[f[1]] - v_[f[0]], v_[f[2]] - v_[f[0]])
        if len(f) == 4:
            n = n + np.cross(v_[f[2]] - v_[f[0]], v_[f[3]] - v_[f[0]])
        side = int(np.sign(n[np.argmax(np.abs(n))]))
        g = []
        for i in f:
            key = (*(round(c, 5) + 0.0 for c in vertices[i]), 0 if nose(vertices[i]) else side)
            if key not in at:
                at[key] = len(v)
                v.append(vertices[i])
            g.append(at[key])
        out.append(tuple(g))
    return v, out, uv


def rudder():
    out = Painted()
    e = .008
    side_chart = lambda y, x, z, face: chart_fin(z, y, 1 if face == 'up' else -1)
    turned = lambda y, x, z: (x, y, z)
    up, low = lambda y, z: fin_half(y, z), lambda y, z: -fin_half(y, z)
    te = lambda y: float(_FIN_TE(y)[0])
    moving(out, 'Rudder', 'fin', [RUDDER[0], .8, 1.3, 1.85, RUDDER[1]], lambda y: HINGE_RUDDER, te, up, low, side_chart, turned)
    moving(out, 'Rudder horn', 'fin', [RUDDER[1], 2.53, RUDDER[2] - e], lambda y: HORN + .03, te, up, low, side_chart, turned, 4)
    return out, (0, 1.4, HINGE_RUDDER), (0, 1, 0)


_TP_LE = [(0, 5.27), (.33, 5.38), (2.78, 6.08), (2.92, 6.17), (3.0, 6.28), (3.05, 6.44)]
_TP_TE = smooth_table([(0, 7.36), (1.3, 7.345), (2.0, 7.24), (2.5, 7.10), (2.78, 6.95), (2.95, 6.75), (3.05, 6.44)])
_TP_T = [(0, .17), (2.5, .095), (2.9, .06), (3.05, 0)]
TP_Y, TP_RISE = .485, .137
ELEVATOR = (.34, 2.78)
ELEVATOR_HINGE = 6.633


def tail_mid(x):
    return TP_Y + TP_RISE * abs(x)


def tail_half(x, z):
    a, b = lerp(_TP_LE, abs(x)), float(_TP_TE(abs(x))[0])
    return lerp(_TP_T, abs(x)) / 2 * foil((z - a) / max(1e-6, b - a))


def tail_up(x, z):
    return tail_mid(x) + tail_half(x, z)


def tail_low(x, z):
    return tail_mid(x) - tail_half(x, z)


def tailplane(out, side):
    xs = [.0, ELEVATOR[0], 1.0, 1.7, 2.3, ELEVATOR[1], 2.88, 2.96, 3.02, 3.047]
    vertices, joined, charts = [], [], []
    for face, high in (('up', tail_up), ('down', tail_low)):
        faces = []
        for x0, x1 in zip(xs, xs[1:]):
            rows = []
            for x in (x0, x1):
                a, b = lerp(_TP_LE, x), float(_TP_TE(x)[0])
                cut = ELEVATOR_HINGE - GAP if x1 <= ELEVATOR[1] + 1e-6 else None
                zs = [a + (b - a) * t for t in TAIL_CHORD]
                if cut:
                    zs = [z if z < cut - .04 else cut for z in zs]
                rows.append(len(vertices))
                for z in zs:
                    vertices.append((side * x, high(x, z), z))
            faces += [(rows[0] + k, rows[0] + k + 1, rows[1] + k + 1, rows[1] + k) for k in range(len(TAIL_CHORD) - 1)]
        faces = outward(vertices, clean(vertices, faces), lambda c, s=1 if face == 'up' else -1: (0, s, 0))
        joined += faces
        charts += [[chart_tail(vertices[i][0], vertices[i][2], face) for i in f] for f in faces]
    out.sheet('Tailplane', 'tail', *weld(vertices, joined, charts, lambda p: lerp(_TP_LE, abs(p[0])) - p[2] > -1e-5))
    z = ELEVATOR_HINGE - GAP
    v = [(side * x, h(x, z), z) for x in xs[:6] for h in (tail_up, tail_low)]
    f = outward(v, [(2 * k, 2 * k + 2, 2 * k + 3, 2 * k + 1) for k in range(5)], lambda c: (0, 0, 1))
    x = ELEVATOR[1]
    zs = [z + (float(_TP_TE(x)[0]) - z) * k / 3 for k in range(4)]
    v += [(side * x, tail_up(x, q), q) for q in zs] + [(side * x, tail_low(x, q), q) for q in zs]
    f += outward(v, [(12 + k, 13 + k, 17 + k, 16 + k) for k in range(3)], lambda c: (-side, 0, 0))
    out.add('Tailplane shroud', SKIN, v, f)
    out.tone('dark')
    finlet(out, side)


def finlet(out, side):
    """The auxiliary fin at three quarters of the half span: a thin section, square cut with rounded corners."""
    x = 2.37
    middle, lean = tail_mid(x), math.atan(TP_RISE) * side
    top, bottom, front, back = .60, -.43, 5.965, 6.60
    ys = [bottom, bottom + .035, bottom + .10, .1, top - .10, top - .035, top]
    chords = [0, .02, .10, .3, 1]
    v, uv, joined = [], [], []
    for way in (1, -1):
        base = len(v)
        for h in ys:
            d = min(h - bottom, top - h)
            trim = .09 * (1 - min(1, d / .10)) ** 2
            a, b = front + trim + .10 * max(0, h) / top * .6, back - trim * .8
            for t in chords:
                z = a + (b - a) * t
                w = way * .031 * foil(t) * min(1, d / .035)
                px_, py_ = w * math.cos(lean) - h * math.sin(lean), h * math.cos(lean) + w * math.sin(lean)
                v.append((side * x + px_, middle + py_, z))
                uv.append(chart_finlet(z, .62 + h))
        n = len(chords)
        f = [tuple(base + q for q in (k * n + i, k * n + i + 1, (k + 1) * n + i + 1, (k + 1) * n + i)) for k in range(len(ys) - 1) for i in range(n - 1)]
        joined += outward(v, f, lambda c: (way, 0, 0))
    out.skin('Finlet', 'finlet', v, joined, uv)


def elevator(side):
    out = Painted()
    e = .008
    stations = [ELEVATOR[0] + e, 1.0, 1.7, 2.3, ELEVATOR[1] - e]
    moving(out, 'Elevator', 'tail', stations, lambda x: ELEVATOR_HINGE, lambda x: float(_TP_TE(x)[0]), tail_up, tail_low,
           lambda x, y, z, face: chart_tail(side * x, z, face), lambda x, y, z: (side * x, y, z))
    a = np.array((side * (stations[-1] - stations[0]), TP_RISE * (stations[-1] - stations[0]), 0)) * side
    m = (stations[0] + stations[-1]) / 2
    return out, (side * m, tail_mid(m), ELEVATOR_HINGE), tuple(a / np.linalg.norm(a))


# ------------------------------------------------------------------ cockpit and canopy

_ROOF = smooth_table([(-.99, 1.262), (-.60, 1.50), (-.16, 1.735), (.06, 1.79), (.28, 1.80), (.56, 1.77), (.85, 1.69), (1.15, 1.565), (1.42, 1.43), (1.64, 1.30)])
BOW = -.16


def sill(z):
    w = float(_SILL(z)[0])
    return w, ring_point(z, angle_at(z, w))[1]


def hood(z, lift=0.0, sides=14):
    """The canopy's section at z, sill to sill. Ahead of the bow it is the flat screen and its two quarter lights."""
    w, y = sill(z)
    h = float(_ROOF(z)[0]) - y
    arch = [(w * math.copysign(abs(math.cos(t)) ** .86, math.cos(t)), y + h * abs(math.sin(t)) ** .92) for t in (math.pi * k / sides for k in range(sides + 1))]
    if z < BOW:
        flat = .165 + .02 * (z + .99) / .83
        top = float(_ROOF(z)[0])
        # Its upper corners come no higher than the bow they meet.
        half = [q for q in arch if q[0] >= 0][::-1]
        corner = min(top, float(np.interp(flat, [q[0] for q in half], [q[1] for q in half])))
        screen = []
        for k in range(sides + 1):
            t = k / sides
            if t < .36:
                q = t / .36
                screen.append((w + (flat - w) * q, y + (corner - y) * q ** 1.05))
            elif t > .64:
                q = (1 - t) / .36
                screen.append((-w - (flat - w) * q, y + (corner - y) * q ** 1.05))
            else:
                across = 1 - 2 * (t - .36) / .28
                screen.append((flat * across, top - (top - corner) * across ** 2))
        u = max(0.0, (z - BOW + .0275) / .0275)
        arch = [(a[0] * u + b[0] * (1 - u), a[1] * u + b[1] * (1 - u)) for a, b in zip(arch, screen)]
    m = np.array((0, y + h * .3))
    out = []
    for p in arch:
        d = np.array(p) - m
        d = d / max(1e-6, np.linalg.norm(d))
        out.append((p[0] + d[0] * lift, p[1] + d[1] * lift))
    return out


def canopy():
    out = Painted()
    zs = [-.985, -.78, -.52, BOW - .0275, BOW, BOW + .0275, -.02, .12, .28, .44, .62, .80, 1.0, 1.2, 1.4, 1.55, 1.64]
    rings = [[(x, y, z) for x, y in hood(z)] for z in zs]
    n = len(rings[0])
    v = [p for r in rings for p in r]
    f = [(k * n + i, k * n + i + 1, (k + 1) * n + i + 1, (k + 1) * n + i) for k in range(len(zs) - 1) for i in range(n - 1)]
    out.add('Canopy glass', GLASS, v, outward(v, clean(v, f), lambda c: (c[0], c[1] - 1.2, 0)), True)
    return out


def ribbon(out, name, outer, inner, colour='spinner', lean=0, back=True):
    """A flat bar between two lines, with its thickness inwards left out: only ever seen from outside or
    through the glass, so both faces are drawn."""
    n = len(outer)
    v = list(outer) + list(inner)
    f = [t for i in range(n - 1) for t in ((i, i + 1, n + i + 1), (i, n + i + 1, n + i))]
    w = len(v)
    look = lambda c: np.array((c[0], c[1] - 1.1, lean))
    f = outward(v, f, look)
    if not back:
        out.add(name, SKIN, v, f, False)
        return out.tone(colour)
    v = v + [tuple(np.array(p) - .003 * look(p) / max(.05, np.linalg.norm(look(p)))) for p in v]
    f = f + [tuple(k + w for k in reversed(q)) for q in f]
    out.add(name, SKIN, v, f, False)
    out.tone(colour)


def framing(out):
    for z, wide in ((BOW - .01375, .0275), (BOW + .01375, .0275), (.27, .03), (.575, .03), (.875, .045)):
        a = [(x, y, z - wide / 2) for x, y in hood(z - wide / 2, .006)]
        b = [(x, y, z + wide / 2) for x, y in hood(z + wide / 2, .006)]
        ribbon(out, 'Canopy frame', a, b, lean=-.8 if z < BOW else 0, back=z > BOW)
    zs = [-.985, -.78, -.52, BOW - .0275]
    k = round(.36 * 14)
    for side in (1, -1):
        for tilt in (0,):
            line = []
            for z in zs:
                h = hood(z, .006)
                i = k if side > 0 else len(h) - 1 - k
                line.append((h[i], h[i + side], h[i - side], z))
            a = [(p[0] + (q[0] - p[0]) * .14, p[1] + (q[1] - p[1]) * .14, z) for p, q, r, z in line]
            b = [(p[0] + (r[0] - p[0]) * .14, p[1] + (r[1] - p[1]) * .14, z) for p, q, r, z in line]
            ribbon(out, 'Screen post', a, b)
        zs2 = [-.985, -.8, -.6, -.4, -.2, 0, .2, .4, .6, .8, 1.0, 1.2, 1.4, 1.6]
        low, high = [], []
        for z in zs2:
            w, y = sill(z)
            h = hood(z, .008)
            p = h[0] if side > 0 else h[-1]
            q = h[1] if side > 0 else h[-2]
            d = np.array(q) - np.array(p)
            d = d / max(1e-6, np.linalg.norm(d)) * .04
            low.append((side * (w + .012), y - .015, z))
            high.append((p[0] + d[0], p[1] + d[1], z))
        ribbon(out, 'Canopy rail', low, high)


def screen_foot(out):
    """The strip that closes the foot of the windscreen onto the cowl."""
    top = hood(-.985, .008)
    v = [(x, y, -.985) for x, y in top] + [(x * 1.08, ring_point(-1.02, angle_at(-1.02, min(abs(x) * 1.08, .3)))[1] - .004, -1.02) for x, _ in top]
    n = len(top)
    f = clean(v, [(i, i + 1, n + i + 1, n + i) for i in range(n - 1)])
    out.add('Screen foot', SKIN, v, outward(v, f, lambda c: (c[0] * 4, .5, -1)))
    out.tone('spinner')


def cockpit(out):
    a, b = COCKPIT
    zs = [a, -.16, .08, .3, .52, .72, b]
    right = [(ring_point(z, angle_at(z, min(float(_SILL(z)[0]), .5 * body(z)[2])))) for z in zs]
    floor = .32
    loop = [(x, y, z) for (x, y), z in zip(right, zs)] + [(0, body(b)[0], b)] + [(-x, y, z) for (x, y), z in reversed(list(zip(right, zs)))] + [(0, body(a)[0], a)]
    n = len(loop)
    v = loop + [(x, floor, z) for x, _, z in loop]
    f = outward(v, [(i, (i + 1) % n, (i + 1) % n + n, i + n) for i in range(n)], lambda c: (-c[0], 0, .28 - c[2]))
    f += outward(v, [tuple(range(n, 2 * n))], lambda c: (0, 1, 0))
    out.add('Cockpit', SKIN, v, f)
    out.tone('cockpit')
    out.box('Instrument panel', SKIN, (0, 1.02, -.30), (.62, .34, .05))
    out.tone('dark')
    out.box('Gunsight', SKIN, (0, 1.30, -.34), (.10, .10, .14))
    out.tone('dark')
    out.box('Seat pan', SKIN, (0, .62, .40), (.44, .10, .46))
    out.tone('leather')
    v = [(-.23, .60, .60), (.23, .60, .60), (.23, .60, .72), (-.23, .60, .72), (-.21, 1.42, .74), (.21, 1.42, .74), (.21, 1.42, .84), (-.21, 1.42, .84)]
    out.add('Seat back', SKIN, v, [(0, 1, 5, 4)[::-1], (2, 3, 7, 6)[::-1], (1, 2, 6, 5)[::-1], (3, 0, 4, 7)[::-1], (4, 5, 6, 7)[::-1]])
    out.tone('leather')
    out.ellipsoid('Head rest', SKIN, (0, 1.47, .77), (.13, .10, .07), 8, 4)
    out.tone('leather')
    # The pilot: enough to read as one through the glass.
    out.ellipsoid('Pilot body', SKIN, (0, 1.02, .46), (.215, .33, .165), 10, 5)
    out.tone('cloth')
    for s in (1, -1):
        out.ellipsoid('Pilot shoulder', SKIN, (s * .20, 1.20, .43), (.085, .10, .10), 8, 4)
        out.tone('cloth')
        out.rod('Pilot arm', SKIN, (s * .235, 1.18, .42), (s * .20, .93, .16), .055, 6, .045)
        out.tone('cloth')
        out.rod('Pilot forearm', SKIN, (s * .20, .93, .16), (s * .05 if s > 0 else -.27, .92, -.08), .045, 6, .04)
        out.tone('cloth')
        out.rod('Pilot thigh', SKIN, (s * .11, .74, .40), (s * .15, .80, -.06), .085, 6, .07)
        out.tone('cloth')
        out.rod('Harness', SKIN, (s * .09, 1.33, .36), (s * .06, .86, .30), .02, 5)
        out.tone('green')
    out.rod('Pilot neck', SKIN, (0, 1.26, .43), (0, 1.38, .42), .06, 8)
    out.tone('cloth')
    out.ellipsoid('Helmet', SKIN, (0, 1.47, .415), (.122, .142, .145), 10, 6)
    out.tone('helmet')
    out.ellipsoid('Goggles', SKIN, (0, 1.485, .30), (.095, .043, .055), 8, 4)
    out.tone('dark')
    out.ellipsoid('Mask', SKIN, (0, 1.40, .295), (.052, .06, .058), 6, 4)
    out.tone('dark')
    out.rod('Control column', SKIN, (0, .40, .0), (.04, .92, -.06), .018, 6)
    out.tone('dark')


# ------------------------------------------------------------------ small fittings on the airframe

GUNS = (2.33, 2.89)
ROCKETS_X = (3.18, 3.68, 4.18, 4.68)
ROCKET_Z = -.02
RAIL_DROP, TIER = .13, .245
TORPEDO = (0, -1.045, .18)
TORPEDO_R = .2286


def fittings(out):
    for side in (1, -1):
        for x in GUNS:
            y, z = wing_mid(x, wing_le(x)), wing_le(x)
            spin(out, 'Cannon fairing', [(-.17, 0), (-.17, .044), (.0, .056), (.12, .066), (.5, .05)], 'steel', 8, (side * x, y, z))
            out.rod('Cannon barrel', SKIN, (side * x, y, z - .30), (side * x, y, z), .019, 8)
            out.tone('dark')
        # The low fences at the end of the outer flap, and the flap hinge fairings.
        for x, z0, z1, h in ((3.74, .74, 1.66, .055), (2.14, .80, 2.0, .10)):
            zs = [z0 + (z1 - z0) * k / 5 for k in range(6)]
            fat = .012 if h < .08 else .035
            rings = []
            for k, z in enumerate(zs):
                t = k / 5
                r = math.sin(math.pi * t) ** .6
                y = wing_mid(x, min(z, wing_te(x)))
                up, low = (wing_up(x, z) if z < wing_te(x) else y), (wing_low(x, z) if z < wing_te(x) else y)
                rings.append([(side * x - fat * r - .001, low - h * r * .7, z), (side * x + fat * r + .001, low - h * r * .7, z), (side * x + fat * r + .001, up + h * r, z), (side * x - fat * r - .001, up + h * r, z)])
            if h < .08:
                out.loft('Fence', SKIN, rings, smooth=False)
                out.tone('grey')
        # Rocket rails: two feet and a beam to each, the lower round slung from the upper.
        for x in ROCKETS_X:
            y = rocket_y(x, 0)
            for z in (-.36, .22):
                deep = wing_low(x, z) + .02
                out.box('Rail foot', SKIN, (side * x, (deep + y + .055) / 2, z), (.035, deep - y - .055, .12))
                out.tone('grey')
                out.box('Rocket clip', SKIN, (side * x, y - TIER / 2, z), (.022, TIER - .06, .05))
                out.tone('metal')
            out.box('Rocket rail', SKIN, (side * x, y + .055, -.07), (.045, .036, 1.0))
            out.tone('grey')
        # Wing tip lamp and the pickets under the wing fold.
        x = 6.52
        out.ellipsoid('Tip lamp', SKIN, (side * x, wing_mid(x, -.32), -.38), (.05, .035, .08), 6, 3)
        out.tone('red' if side < 0 else 'green')
        # Torpedo crutches: a pair of splayed arms ahead and behind, each with a pad on the shell.
        for z in (-.45, .75):
            a = math.radians(42)
            pad = (side * TORPEDO_R * math.sin(a), TORPEDO[1] + TORPEDO_R * math.cos(a), z)
            out.rod('Crutch arm', SKIN, (side * .25, wing_low(.25, z) + .03, z), pad, .026, 5)
            out.tone('grey')
            out.box('Crutch pad', SKIN, (pad[0] * 1.03, pad[1] + .01, z), (.08, .03, .13))
            out.tone('dark')
    out.box('Torpedo beam', SKIN, (0, (wing_low(0, .15) + TORPEDO[1] + TORPEDO_R) / 2 + .02, .15), (.10, abs(wing_low(0, .15) - TORPEDO[1] - TORPEDO_R) + .05, 1.5))
    out.tone('grey')
    # Arrester hook, stowed under the tail cone with the claw behind it.
    hook = [(0, -.335, 5.62), (0, -.27, 6.4), (0, -.135, 7.02), (0, -.03, 7.30), (0, -.05, 7.42), (0, -.12, 7.44), (0, -.17, 7.38)]
    for a, b in zip(hook, hook[1:]):
        out.rod('Arrester hook', SKIN, a, b, .032 if a[2] < 7 else .026, 5)
        out.tone('steel')
    out.box('Hook shoe', SKIN, (0, -.15, 7.40), (.10, .05, .08))
    out.tone('steel')
    # Aerial on the spine, pitot under the left tip, and the tail lamp.
    out.rod('Whip aerial', SKIN, (0, 1.10, 3.0), (0, 1.78, 3.12), .014, 6, .006)
    out.tone('dark')
    x = 5.35
    out.rod('Pitot arm', SKIN, (-x, wing_low(x, -.2), -.2), (-x, wing_low(x, -.2) - .16, -.28), .014, 6)
    out.tone('grey')
    out.rod('Pitot', SKIN, (-x, wing_low(x, -.2) - .16, -.62), (-x, wing_low(x, -.2) - .16, -.24), .011, 6)
    out.tone('metal')
    out.ellipsoid('Tail lamp', SKIN, (0, .25, 7.36), (.03, .03, .035), 6, 4)
    out.tone('helmet')


def rocket_y(x, tier):
    return wing_low(x, .0) - RAIL_DROP - TIER * tier


def airframe():
    out = Painted()
    fuselage(out)
    cockpit(out)
    framing(out)
    screen_foot(out)
    for side in (1, -1):
        wing(out, side)
        strake(out, side)
        fairing(out, side)
        tailplane(out, side)
    fin(out)
    tail_well(out)
    fittings(out)
    return out


# ------------------------------------------------------------------ propellers

FRONT, REAR = -4.92, -4.43
RADIUS = 1.98


def propeller(way):
    """Four blades and their half of the spinner about the origin. way 1 turns clockwise seen from behind."""
    out = Painted()
    if way > 0:
        spin(out, 'Spinner', [(-.58, 0), (-.568, .055), (-.51, .145), (-.40, .238), (-.28, .308), (-.10, .38), (.06, .426), (.225, .463), (.225, .45), (.26, .45)], 'spinner')
    else:
        spin(out, 'Spinner ring', [(-.25, .452), (-.25, .467), (-.10, .492), (.125, .524), (.125, .51), (.16, .51)], 'spinner')
    chord = smooth_table([(.36, .135), (.50, .16), (.75, .235), (1.1, .305), (1.45, .315), (1.75, .285), (1.88, .235), (1.95, .16), (RADIUS, .05)])
    thick = smooth_table([(.36, .125), (.50, .10), (.75, .062), (1.1, .042), (1.45, .031), (1.75, .022), (1.88, .016), (1.95, .011), (RADIUS, .005)])
    rs = [.34, .50, .72, 1.0, 1.35, 1.68, 1.80, 1.90, 1.955, RADIUS]
    ts = [0, .03, .15, .5, 1]
    for blade in range(4):
        a = blade * math.pi / 2 + (0 if way > 0 else math.pi / 4)
        rings = []
        for r in rs:
            c, t = float(chord(r)[0]), float(thick(r)[0])
            pitch = math.atan(math.tan(math.radians(33)) * 1.45 / max(r, .55))
            ring_ = []
            # Leading edge first over the cambered (forward) face, back along the flat one.
            pts = [(u, t * foil(u) / 2 * 1.25) for u in ts] + [(u, -t * foil(u) / 2 * .75) for u in reversed(ts[1:-1])]
            for u, h in pts:
                e = c * (.38 - u)                    # towards the leading edge
                x, z = e * math.cos(pitch) - h * math.sin(pitch), -e * math.sin(pitch) - h * math.cos(pitch)
                x *= way
                ring_.append((x * math.cos(a) + r * math.sin(a), -x * math.sin(a) + r * math.cos(a), z))
            rings.append(ring_)
        split = 6
        out.loft('Blade', SKIN, rings[:split + 1], caps=False)
        out.tone('blade')
        out.loft('Blade tip', SKIN, rings[split:], caps=False)
        out.tone('yellow')
    # A loft with open ends still needs its winding settled: the blade's sections all run round the same way.
    for p in out:
        if p['name'].startswith('Blade'):
            v = np.array(p['vertices'])
            n = len(ts) * 2 - 2
            mids = v.reshape(-1, n, 3).mean(1)
            total = 0
            for f in p['faces']:
                q = v[list(f)]
                m = q.mean(0)
                total += np.cross(q[1] - q[0], q[2] - q[0]) @ (m - mids[np.argmin(np.linalg.norm(mids - m, axis=1))])
            faces = clean(v, p['faces'] if total > 0 else [f[::-1] for f in p['faces']])
            p['faces'], p['uv'] = faces, [(p['uv'][0][0],) * len(f) for f in faces]
    return out


# ------------------------------------------------------------------ undercarriage

def sheet(outline, height, side, lift, thickness, back):
    """A door cut from the wing's lower skin: the skin outside, `back` inside."""
    pts, tris = patch(outline, [])
    n = len(pts)
    outer = [(side * x, height(x, z) - lift, z) for x, z in pts]
    inner = [(side * x, height(x, z) + thickness, z) for x, z in pts]
    return pts, tris, outer, inner, n


def shrink(outline, by):
    c = np.array(outline).mean(0)
    out = []
    n = len(outline)
    for i, p in enumerate(outline):
        a, b = np.array(outline[i - 1]), np.array(outline[(i + 1) % n])
        t = (b - a) / max(1e-9, np.linalg.norm(b - a))
        m = np.array((-t[1], t[0]))
        if m @ (c - p) < 0:
            m = -m
        out.append(tuple(np.array(p) + m * by))
    return out


def door(out, name, outline, side, move=lambda p: p):
    outline = shrink(outline, .006)
    pts, tris, outer, inner, n = sheet(outline, wing_low, side, 0, .022, 'well')
    uv = [chart_wing(side * x, z, 'down') for x, z in pts]
    f = outward(outer, tris, lambda c: (0, -1, 0))
    out.skin(name, 'wing_down', [move(p) for p in outer], f, uv)
    f = outward(inner, tris, lambda c: (0, 1, 0))
    rim = [(i, (i + 1) % n, (i + 1) % n + n, i + n) for i in range(n)]
    c = np.array(outline).mean(0)
    v = outer + inner
    f = [tuple(i + n for i in t) for t in f] + outward(v, rim, lambda p: (p[0] - side * c[0], 0, p[2] - c[1]))
    out.add(name + ' lining', SKIN, [move(p) for p in v], f)
    out.tone('well')


def tyre(out, centre, radius, width, spokes=8, sides=20):
    """A wheel on the X axis through `centre`: a rounded tyre, and a hub dished in on both sides."""
    x, y, z = centre
    w = width / 2
    profile = [(-w * .55, radius * .56), (-w, radius * .80), (-w * .78, radius * .945), (-w * .34, radius),
               (w * .34, radius), (w * .78, radius * .945), (w, radius * .80), (w * .55, radius * .56)]
    ringed = lambda prof: [(x + o, y + r * math.cos(i * math.tau / sides), z + r * math.sin(i * math.tau / sides)) for o, r in prof for i in range(sides)]
    quads = lambda n: [(k * sides + i, k * sides + (i + 1) % sides, (k + 1) * sides + (i + 1) % sides, (k + 1) * sides + i) for k in range(n - 1) for i in range(sides)]
    v = ringed(profile)
    out.add('Tyre', SKIN, v, outward(v, quads(len(profile)), lambda c: (c[0] - x, (c[1] - y) * .8 - (c[1] - y) / math.hypot(c[1] - y, c[2] - z) * radius * .56,
                                                                   (c[2] - z) * .8 - (c[2] - z) / math.hypot(c[1] - y, c[2] - z) * radius * .56)), True)
    out.tone('rubber')
    for s in (1, -1):
        v = ringed([(s * w * .55, radius * .56), (s * w * .40, radius * .47), (s * w * .40, radius * .24), (s * w * .78, radius * .19), (s * w * .80, 0)])
        out.add('Hub', SKIN, v, outward(v, clean(v, quads(5)), lambda c: (s, 0, 0)), False)
        out.tone('hub')
        for i in range(spokes):
            a = i * math.tau / spokes
            v = [(x + s * (w * .40 + .004), y + radius * (.35 * math.cos(a) + .055 * math.cos(b)), z + radius * (.35 * math.sin(a) + .055 * math.sin(b))) for b in (k * math.tau / 6 for k in range(6))]
            out.add('Hub hole', SKIN, v, outward(v, [tuple(range(6))], lambda c: (s, 0, 0)))
            out.tone('dark')


SLIDE = (np.array(PIVOT) - np.array(WHEEL)) / np.linalg.norm(np.array(PIVOT) - np.array(WHEEL))
MAIN_FREE = .35                                        # how far the lower half can slide up


def main_leg(side):
    """The upper half: the cylinder that turns about the pivot, its stays, and the door that lies over it."""
    out = Painted()
    m = lambda p: (side * p[0], p[1], p[2])
    p, w = np.array(PIVOT), np.array(WHEEL)
    at = lambda d: p - SLIDE * d
    # Pivot barrel along the hinge, the cylinder below it.
    axis, angle = main_turn()
    out.rod('Pivot barrel', SKIN, m(p - axis * .06), m(p + axis * .06), .05, 10)
    out.tone('metal')
    out.rod('Oleo cylinder', SKIN, m(at(-.02)), m(at(.86)), .078, 14, .072)
    out.tone('metal')
    out.rod('Gland', SKIN, m(at(.82)), m(at(.88)), .088, 14)
    out.tone('steel')
    back = np.array((0, 0, 1.0))
    out.rod('Drag stay', SKIN, m(at(.62) + back * .03), m(at(.03) + back * .19), .032, 8)
    out.tone('metal')
    out.rod('Upper torque link', SKIN, m(at(.86) + back * .07), m(at(1.02) + back * .20), .026, 6)
    out.tone('metal')
    out.rod('Brake pipe', SKIN, m(at(.10) - back * .085), m(at(.80) - back * .085), .011, 5, caps=False)
    out.tone('dark')
    # The door is a piece of the wing's lower skin when the leg is stowed; turn it back from there.
    leg = leg_doors()[0]
    turn = lambda q: m(rotate((side * q[0], q[1], q[2]), axis, -angle, PIVOT))
    door(out, 'Leg door', leg, side, turn)
    for d in (.52, .76):
        stowed_at = np.array(rotate(at(d), axis, angle, PIVOT))
        low = (stowed_at[0], wing_low(stowed_at[0], stowed_at[2]) + .02, stowed_at[2])
        out.rod('Door bracket', SKIN, m(at(d)), m(rotate(low, axis, -angle, PIVOT)), .02, 6)
        out.tone('metal')
    return out, m(PIVOT), (axis[0], axis[1] * side, axis[2] * side), angle


def main_slider(side):
    """The lower half: the bright piston, the fork and axle. It slides along the leg."""
    out = Painted()
    m = lambda p: (side * p[0], p[1], p[2])
    p, w = np.array(PIVOT), np.array(WHEEL)
    at = lambda d: p - SLIDE * d
    length = np.linalg.norm(p - w)
    # The leg stands outboard of the wheel's middle line at its foot: a half fork on the outside.
    knee = at(length - WHEEL_R - .10)
    out.rod('Piston', SKIN, m(at(.50)), m(knee), .055, 12)
    out.tone('steel')
    out.ellipsoid('Fork crown', SKIN, m(knee), (.11, .07, .085), 8, 4)
    out.tone('metal')
    for s in (1, -1):
        x = s * (WHEEL_W / 2 + .035)
        out.rod('Fork', SKIN, m(knee + np.array((s * .05, 0, 0))), m(knee + np.array((x, -.10, -.03))), .042, 8)
        out.tone('metal')
        out.rod('Fork', SKIN, m(knee + np.array((x, -.10, -.03))), m(w + np.array((x, 0, 0))), .042, 8, .036)
        out.tone('metal')
    out.rod('Axle', SKIN, m(w + np.array((-.165, 0, 0))), m(w + np.array((.165, 0, 0))), .034, 10)
    out.tone('steel')
    back = np.array((0, 0, 1.0))
    out.rod('Lower torque link', SKIN, m(knee + back * .05), m(knee + SLIDE * .06 + back * .19), .026, 6)
    out.tone('metal')
    return out


def main_wheel():
    out = Painted()
    tyre(out, (0, 0, 0), WHEEL_R, WHEEL_W)
    return out


def pivot_door(side):
    """The small door about the leg's pivot, hinged along its aft edge."""
    out = Painted()
    _, outline, a, b = leg_doors()
    door(out, 'Pivot door', outline, side)
    ends = [np.array((side * x, wing_low(x, z), z)) for x, z in (a, b)]
    axis = (ends[1] - ends[0]) * side
    return out, tuple((ends[0] + ends[1]) / 2), tuple(axis / np.linalg.norm(axis))


def inner_door(side):
    out = Painted()
    outline = bay()[1]
    door(out, 'Wheel door', outline, side)
    x = min(p[0] for p in outline)
    z = STOWED[2]
    return out, (side * x, wing_low(x, z), z)


TAIL_PIVOT = (0, -.045, 5.30)
TAIL_WHEEL = (0, -1.14, 5.30)
TAIL_R, TAIL_W = .20, .15
TAIL_UP = math.radians(-91.0)                           # forwards and up


def tail_leg():
    out = Painted()
    p, w = np.array(TAIL_PIVOT), np.array(TAIL_WHEEL)
    out.rod('Tail pivot', SKIN, p - (.10, 0, 0), p + (.10, 0, 0), .04, 10)
    out.tone('metal')
    out.rod('Tail oleo', SKIN, p, p + (0, -.58, 0), .052, 12, .048)
    out.tone('metal')
    out.rod('Tail gland', SKIN, p + (0, -.55, 0), p + (0, -.60, 0), .06, 12)
    out.tone('steel')
    out.rod('Tail stay', SKIN, p + (0, -.42, -.03), p + (0, -.04, -.17), .022, 6)
    out.tone('metal')
    return out


def tail_slider():
    out = Painted()
    w = np.array(TAIL_WHEEL)
    crown = w + (0, TAIL_R + .09, .0)
    out.rod('Tail piston', SKIN, (0, -.42, 5.30), crown, .036, 10)
    out.tone('steel')
    out.ellipsoid('Tail crown', SKIN, crown, (.10, .045, .06), 8, 4)
    out.tone('metal')
    for s in (1, -1):
        x = s * (TAIL_W / 2 + .022)
        out.rod('Tail fork', SKIN, crown + (x * .8, 0, 0), w + (x, 0, 0), .026, 8, .022)
        out.tone('metal')
    out.rod('Tail axle', SKIN, w - (.105, 0, 0), w + (.105, 0, 0), .02, 8)
    out.tone('steel')
    return out


def tail_wheel():
    out = Painted()
    tyre(out, (0, 0, 0), TAIL_R, TAIL_W, 0, 14)
    return out


def _belly_rows():
    a, b, half = TAIL_BAY
    zs = [a, 4.9, b]
    return zs, [ring_point(z, angle_at(z, min(half, .5 * body(z)[2]), True)) for z in zs], [body(z)[1] for z in zs]


def tail_door(side):
    out = Painted()
    zs, edge, low = _belly_rows()
    e = .005
    v = [(side * x, y, z) for (x, y), z in zip(edge, zs)] + [(side * e, y, z) for y, z in zip(low, zs)]
    n = len(zs)
    f = outward(v, [t for k in range(n - 1) for t in ((k, k + 1, n + k + 1), (k, n + k + 1, n + k))], lambda c: (0, -1, 0))
    uv = []
    for k, z in enumerate(zs):
        half = ring(z)
        run = sum(math.dist(a, b) for a, b in zip(half, half[1:]))
        last = math.dist(half[-1], half[-2])
        uv.append(px(FUSE[0] + (z - FUSE[2]) * SCALE, FUSE_ROW + side * (run - last) * SCALE))
    for k, z in enumerate(zs):
        half = ring(z)
        run = sum(math.dist(a, b) for a, b in zip(half, half[1:]))
        uv.append(px(FUSE[0] + (z - FUSE[2]) * SCALE, FUSE_ROW + side * run * SCALE))
    out.skin('Tail door', 'fuselage', v, f, uv, False)
    inner = [(x, y + .002, z) for x, y, z in v]
    out.add('Tail door lining', SKIN, inner, [t[::-1] for t in f])
    out.tone('well')
    a, b = np.array(v[0]), np.array(v[n - 1])
    axis = (b - a) / np.linalg.norm(b - a)
    return out, tuple((a + b) / 2), tuple(axis)


def tail_well(out):
    zs, edge, low = _belly_rows()
    loop = [(x, y, z) for (x, y), z in zip(edge, zs)] + [(0, low[-1], zs[-1])] + [(-x, y, z) for (x, y), z in reversed(list(zip(edge, zs)))] + [(0, low[0], zs[0])]
    n = len(loop)
    v = loop + [(x, .30, z) for x, _, z in loop]
    f = outward(v, [(i, (i + 1) % n, (i + 1) % n + n, i + n) for i in range(n)], lambda c: (-c[0] * 9, 0, 4.7 - c[2]))
    f += outward(v, [tuple(range(n, 2 * n))], lambda c: (0, -1, 0))
    out.add('Tail well', SKIN, v, f)
    out.tone('well')


# ------------------------------------------------------------------ stores

def rp3():
    """A 60 lb RP-3 about the middle of its body, 1.8 m long, its four fins on the diagonals."""
    out = Painted()
    spin(out, 'Head', [(-.92, 0), (-.905, .03), (-.86, .054), (-.78, .072), (-.70, .076), (-.44, .076), (-.40, .062), (-.38, .041)], 'warhead', 14)
    spin(out, 'Head band', [(-.60, .0765), (-.60, .0785), (-.55, .0785), (-.55, .0765)], 'red', 14)
    spin(out, 'Motor', [(-.39, .041), (.86, .041), (.88, .036), (.88, .022), (.80, .0)], 'olive', 12)
    for i in range(4):
        a = math.pi / 4 + i * math.pi / 2
        c, s = math.cos(a), math.sin(a)
        out.plate('Fin', SKIN, [(r * c, r * s, z) for r, z in ((.038, .52), (.155, .56), (.155, .84), (.038, .84))], (-s, c, 0), .006)
        out.tone('olive')
    for z in (-.36, .22):
        out.box('Lug', SKIN, (0, .043, z), (.02, .02, .04))
        out.tone('metal')
    return out


def torpedo():
    """A Mk 17 eighteen-inch torpedo with its air tail, about the middle of its body: 5.2 m by 457 mm."""
    out = Painted()
    r = TORPEDO_R
    spin(out, 'Warhead', [(-2.58, 0), (-2.575, .06), (-2.55, .105), (-2.48, .155), (-2.36, .195), (-2.2, .22), (-2.0, r), (-1.25, r)], 'warhead', 24)
    spin(out, 'Joint', [(-1.25, r), (-1.25, r + .004), (-1.20, r + .004), (-1.20, r)], 'steel', 24)
    spin(out, 'Body', [(-1.20, r), (.55, r), (.555, r - .004), (.575, r - .004), (.58, r), (1.55, r), (1.85, .205), (2.1, .16), (2.3, .105), (2.38, .08)], 'torpedo', 24)
    spin(out, 'Tail cone', [(2.38, .08), (2.62, .035), (2.62, 0)], 'steel', 12)
    for i in range(4):
        a = i * math.pi / 2
        c, s = math.cos(a), math.sin(a)
        out.plate('Torpedo fin', SKIN, [(q * c, q * s, z) for q, z in ((.10, 1.95), (.21, 2.05), (.21, 2.42), (.09, 2.42))], (-s, c, 0), .012)
        out.tone('steel')
    for z, count, turn in ((2.47, 4, .3), (2.55, 4, 1.0)):
        for i in range(count):
            a = turn + i * math.tau / count
            c, s = math.cos(a), math.sin(a)
            out.plate('Screw', SKIN, [(q * c - w * s, q * s + w * c, z + o) for q, w, o in ((.04, -.02, -.02), (.17, -.05, -.03), (.18, .04, .03), (.04, .02, .02))], (s * .6, -c * .6, .8), .006)
            out.tone('metal')
    # The wooden air tail that keeps it level in the drop and breaks off in the water.
    out.plate('Air tail', SKIN, [(-.50, .02, 1.86), (.50, .02, 1.86), (.50, .02, 2.36), (-.50, .02, 2.36)], (0, 1, 0), .022)
    out.tone('sky')
    for s in (-1, 1):
        out.plate('Air tail end', SKIN, [(s * .50, -.19, 1.86), (s * .50, .25, 1.86), (s * .50, .25, 2.36), (s * .50, -.19, 2.36)], (1, 0, 0), .02)
        out.tone('sky')
    return out


# ------------------------------------------------------------------ the whole aircraft

def assets():
    """{asset: (pieces, hinge)}. A hinge is (point, axis, (stowed or least, deployed or most)); the asset is packed
    about its point. Angles are radians about the axis, positive as in three.js."""
    out = {'wyvern_body': (airframe(), None), 'wyvern_canopy': (canopy(), None)}
    out['wyvern_prop_front'] = (shift(propeller(1), (0, 0, FRONT)), ((0, 0, FRONT), (0, 0, -1), (0, 0)))
    out['wyvern_prop_rear'] = (shift(propeller(-1), (0, 0, REAR)), ((0, 0, REAR), (0, 0, 1), (0, 0)))
    for side, tag in ((-1, 'l'), (1, 'r')):
        for name, span, reach, count in (('aileron', AILERON, .35, 5), ('flap_in', FLAP_IN, .85, 4), ('flap_out', FLAP_OUT, .85, 3)):
            p, point, axis = wing_part(*span, side, name.split('_')[0].capitalize(), count)
            # Positive about an axis that points right lifts the trailing edge... down is negative y for +z.
            out[f'wyvern_{name}_{tag}'] = (p, (point, axis, (-reach, reach) if name == 'aileron' else (0, reach)))
        p, point, axis = elevator(side)
        out[f'wyvern_elevator_{tag}'] = (p, (point, axis, (-.44, .44)))
        p, point, axis, angle = main_leg(side)
        out[f'wyvern_leg_{tag}'] = (p, (point, axis, (angle if side > 0 else angle, 0)))
        at = (side * WHEEL[0], WHEEL[1], WHEEL[2])
        slide = (side * SLIDE[0], SLIDE[1], SLIDE[2])
        # The two parts below hang from the leg: `axis` of the slider is the line it moves along, in metres.
        out[f'wyvern_slider_{tag}'] = (main_slider(side), (at, slide, (0, MAIN_FREE)))
        out[f'wyvern_wheel_{tag}'] = (shift(main_wheel(), at), (at, (1, 0, 0), (0, 0)))
        p, point = inner_door(side)
        out[f'wyvern_door_{tag}'] = (p, (point, (0, 0, 1), (0, -side * math.radians(94))))
        p, point, axis = pivot_door(side)
        out[f'wyvern_pivot_door_{tag}'] = (p, (point, axis, (0, -math.radians(100))))
        p, point, axis = tail_door(side)
        out[f'wyvern_tail_door_{tag}'] = (p, (point, axis, (0, side * math.radians(98))))
    p, point, axis = rudder()
    out['wyvern_rudder'] = (p, (point, axis, (-.52, .52)))
    out['wyvern_leg_t'] = (tail_leg(), (TAIL_PIVOT, (1, 0, 0), (-TAIL_UP, 0)))
    out['wyvern_slider_t'] = (tail_slider(), (TAIL_WHEEL, (0, 1, 0), (0, MAIN_FREE)))
    out['wyvern_wheel_t'] = (shift(tail_wheel(), TAIL_WHEEL), (TAIL_WHEEL, (1, 0, 0), (0, 0)))
    out['rp3'] = (rp3(), None)
    out['torpedo17'] = (torpedo(), None)
    for pieces, _ in out.values():
        for p in pieces:
            tidy(p)
    return out


def tidy(piece):
    """Drop the faces with no area, which have no direction to face: a side that has shrunk to a point leaves a
    triangle, and corners in a line leave the triangles that have some area."""
    v = [np.array(q, float) for q in piece['vertices']]
    uv = piece.get('uv') or [tuple((0, 0) for _ in f) for f in piece['faces']]

    def area(a, b, c):
        return float(np.linalg.norm(np.cross(v[b] - v[a], v[c] - v[a]))) / 2
    faces, charts = [], []
    for f, t in zip(piece['faces'], uv):
        keep = [i for i in range(len(f)) if np.linalg.norm(v[f[i]] - v[f[i - 1]]) > 2e-5]
        if len(keep) == 4 and min(area(f[0], f[1], f[2]), area(f[0], f[2], f[3]), area(f[1], f[2], f[3]), area(f[0], f[1], f[3])) < 2e-8:
            splits = [[(0, 1, 2), (0, 2, 3)], [(1, 2, 3), (0, 1, 3)]]
            parts = max(splits, key=lambda two: min(area(*(f[i] for i in q)) for q in two))
        else:
            parts = [keep]
        for q in parts:
            if len(q) > 3 or len(q) == 3 and area(*(f[i] for i in q)) > 2e-8:
                faces.append(tuple(f[i] for i in q))
                charts.append(tuple(t[i] for i in q))
    piece['faces'] = faces
    if piece.get('uv'):
        piece['uv'] = charts


def shift(pieces, by):
    for p in pieces:
        p['vertices'] = [tuple(a + b for a, b in zip(v, by)) for v in p['vertices']]
    return pieces


# What the assembly and the flight model need to know, printed by model_wyvern.py for src/airframes.js.
def mounts():
    return dict(rockets=[[round(x, 3), round(rocket_y(x, tier), 3), ROCKET_Z] for tier in (1, 0) for x in reversed(ROCKETS_X)],
                torpedo=list(TORPEDO), muzzles=[[x, round(wing_mid(x, wing_le(x)), 3), round(wing_le(x) - .30, 3)] for x in GUNS],
                tips=[[round(6.70, 2), round(wing_mid(6.6, 0), 2), 0.05]], lamps=[6.52, round(wing_mid(6.52, -.32), 3), -.40])


# The names the earlier model used, which nothing places now.
RETIRED = ('wyvern_prop', 'wyvern_gear', 'wyvern_gear_l', 'wyvern_gear_r')
MATERIALS = {SKIN: dict(colour=[1, 1, 1], metallic=0.0, roughness=.55, map='wyvern_skin', bumpMap='wyvern_bump', bumpScale=.012, ormMap='wyvern_orm', uvScale=1),
             GLASS: dict(colour=[.05, .075, .075], metallic=0.0, roughness=.10)}
