"""The Mi-24V: its shape, its paint and what a page needs to place it.

    python tools/enemy_mi24.py [--draft] [--out assets/enemies]

Built from published dimensions; docs/notes/enemies-sources-mi24.md says which figures are published, which follow from
them and which are by eye. Nothing here reads another model, a drawing or a picture. The main rotor's hub stands over
z 0, the nose is at z -6 and the wheels are up.
"""
import math

import numpy as np

import enemy_shape as shape
from enemy_shape import FLAT, Solid, body, box, common, corners, curve, even, join, minus, pieces, tear, tube, wing
from enemy_surface import RED, SOOT, STAIN, WHITE, lettering, red_star, step, within

NAME, ATLAS = 'mi24', 2048
NOSE, LENGTH, SPAN = -6.0, 17.51, 6.66
END = NOSE + LENGTH

# ---------------------------------------------------------------- finishes and materials

GREEN, SAND, PALE = np.array([.082, .104, .050]), np.array([.300, .235, .118]), np.array([.270, .365, .400])
BASE = (tuple(GREEN), .62, 0)
FINISHES = {  # flat finishes for small parts: linear colour, roughness, metalness
    'green': (tuple(GREEN), .62, 0), 'sand': (tuple(SAND), .64, 0), 'pale': (tuple(PALE), .6, 0), 'dark': ((.022, .023, .024), .7, .1), 'black': ((.004, .004, .005), .95, 0),
    'steel': ((.20, .20, .205), .45, .7), 'grease': ((.080, .078, .070), .5, .4), 'rubber': ((.016, .016, .016), .9, 0), 'grey': ((.20, .22, .215), .55, .1),
    'cockpit': ((.075, .165, .165), .7, 0), 'seat': ((.045, .040, .032), .85, 0), 'suit': ((.075, .085, .050), .85, 0), 'helmet': ((.30, .31, .28), .5, 0),
    'face': ((.42, .24, .16), .6, 0), 'visor': ((.02, .025, .03), .1, .2), 'dial': ((.012, .012, .013), .25, 0), 'strap': ((.24, .20, .12), .85, 0),
    'lens': ((.010, .014, .020), .08, .3), 'farglass': ((.030, .042, .048), .12, .1), 'tube': ((.085, .100, .052), .6, 0), 'white': ((.7, .7, .66), .25, 0),
    'red': ((.5, .02, .015), .3, 0), 'lime': ((.01, .32, .06), .3, 0), 'casing': ((.20, .165, .13), .55, .6), 'hot': ((.075, .060, .050), .6, .5),
}
GLOW = {'red': (1, .035, .02), 'lime': (.02, 1, .16), 'white': (1, .93, .78)}
SHEETS = {'colour': [1, 1, 1], 'metallic': 0, 'roughness': 1, 'map': 'mi24_colour', 'normalMap': 'mi24_normal', 'ormMap': 'mi24_orm', 'uvScale': 1}
MATERIALS = {
    'mi24': SHEETS,
    'mi24_glass': {'colour': [.030, .040, .040], 'metallic': 0, 'roughness': .06, 'opacity': .24},
    'mi24_lamp': {**SHEETS, 'emissive': [1, 1, 1], 'emissiveMap': 'mi24_glow', 'emissiveIntensity': 4},
    # Two strengths of blur: the middle of the arc a blade sweeps in one picture, and its thinner edges.
    'mi24_blur': {'colour': [.022, .024, .022], 'metallic': 0, 'roughness': .9, 'opacity': .40},
    'mi24_blur_edge': {'colour': [.022, .024, .022], 'metallic': 0, 'roughness': .9, 'opacity': .17},
}
BURNT = {'map': 'mi24_scorched', 'ormMap': 'mi24_scorched_orm', 'emissive': [1, 1, 1], 'emissiveMap': 'mi24_scorched_glow', 'emissiveIntensity': 2}
INNER = ('casing', 'hot')            # finishes seen only where a part has come away
SCORCHED = {'mi24': BURNT, 'mi24_lamp': {**BURNT, 'emissiveIntensity': 0}, 'mi24_glass': {'colour': [.012, .011, .010], 'roughness': .7, 'opacity': .72},
            'mi24_blur': {'opacity': .40}, 'mi24_blur_edge': {'opacity': .17}}

# ---------------------------------------------------------------- shape

# The body: half width, top, bottom, the height it is widest at, and how square its section is (2 is an ellipse).
HULL = curve([(-6.0, .012, -.31, -.33, -.32, 2.0), (-5.985, .12, -.21, -.43, -.32, 2.0), (-5.955, .20, -.12, -.51, -.31, 2.0), (-5.88, .30, -.02, -.60, -.30, 2.1), (-5.65, .42, .10, -.72, -.28, 2.2),
              (-5.25, .52, .20, -.83, -.24, 2.4), (-4.6, .59, .30, -.92, -.18, 2.6), (-3.9, .65, .44, -.97, -.12, 2.8), (-3.4, .71, .62, -.99, -.06, 3.0),
              (-2.7, .80, .74, -1.0, -.02, 3.4), (-2.1, .855, .80, -1.0, 0, 3.7), (.6, .86, .82, -1.0, 0, 3.7), (1.5, .84, .83, -.97, .02, 3.4), (2.3, .74, .84, -.85, .08, 3.0),
              (3.0, .59, .85, -.60, .20, 2.6), (3.7, .455, .86, -.31, .32, 2.3), (4.5, .385, .86, -.11, .40, 2.1), (6.2, .295, .85, .08, .47, 2.0), (7.8, .215, .83, .23, .53, 2.0),
              (8.6, .165, .81, .30, .56, 2.0), (9.2, .115, .78, .38, .58, 2.0), (9.45, .07, .74, .44, .59, 2.0), (9.55, .012, .62, .56, .59, 2.0)])
# The housing over the engines and the gearbox.
DECK = curve([(-2.62, .30, .96, 2.4), (-2.45, .27, 1.10, 2.4), (-2.2, .22, 1.24, 2.3), (-1.95, .30, 1.42, 2.4), (-1.6, .62, 1.52, 3.0), (-1.0, .76, 1.56, 3.4), (.2, .76, 1.57, 3.3), (.9, .66, 1.52, 3.0),
              (1.7, .50, 1.40, 2.5), (2.5, .36, 1.20, 2.2), (3.2, .22, 1.00, 2.0), (3.75, .08, .84, 2.0)])
POD_X, POD_Y, POD_R = .435, 1.125, .355          # an engine's intake

HALF_WIDTH = .855                                 # where the wing leaves the body
AREA, INCIDENCE, ANHEDRAL, SWEEP = 6.75, math.radians(19), math.tan(math.radians(12)), math.tan(math.radians(8 + 50 / 60))
WING_TIP = 3.17
MEAN = AREA / 2 / (WING_TIP - HALF_WIDTH)
ROOT, TIP = MEAN * 1.22, MEAN * .78
WING_Z, WING_Y = -.20, .50
wing_le = lambda x: WING_Z + SWEEP * (x - HALF_WIDTH)
wing_chord = lambda x: ROOT + (TIP - ROOT) * (x - HALF_WIDTH) / (WING_TIP - HALF_WIDTH)
wing_y = lambda x: WING_Y - ANHEDRAL * (x - HALF_WIDTH)
WING_CUT, TAIL_CUT = 1.17, 4.75


def wing_place(s, a, z):
    """The wing's plan set at its incidence, turning about three tenths of its chord."""
    c = wing_le(s) + .3 * wing_chord(s)
    d, y = z - c, wing_y(s)
    return np.stack([np.broadcast_to(s, np.shape(z)), y + a * math.cos(INCIDENCE) - d * math.sin(INCIDENCE), c + d * math.cos(INCIDENCE) + a * math.sin(INCIDENCE)], -1)


fin_le = lambda y: 7.88 + 1.115 * (y - .85)
fin_te = lambda y: 9.52 + .770 * (y - .45)
FIN_TOP = 3.03
PLANE_Y, PLANE_LE, PLANE_HALF = .60, 6.95, 1.64
plane_le = lambda x: PLANE_LE + .16 * x
plane_chord = lambda x: 1.02 - .34 * x / PLANE_HALF

HUB = np.array([.0, 2.32, 0.])                    # the main rotor: hub, shaft and size
SHAFT = np.array([math.sin(math.radians(2.5)), 1, -math.sin(math.radians(4.5))])
SHAFT /= np.linalg.norm(SHAFT)
RADIUS, BLADES, CHORD, FIRST = 8.65, 5, .58, 17.
TAIL_HUB, TAIL_RADIUS = np.array([-.40, 2.52, 10.75]), 1.954
BREAK_BLADE = 2.75


def square(v, w, top, low, mid, n):
    """A section that is an ellipse for n = 2 and squarer above it, starting at the top."""
    a = np.asarray(v) * math.pi
    s, c = np.clip(np.sin(a), 0, 1), np.cos(a)
    y = np.abs(c) ** (2 / n)
    return np.column_stack([w * s ** (2 / n), np.where(c >= 0, mid + (top - mid) * y, mid - (mid - low) * y)])


def hull(z, v, grow=0.):
    w, top, low, mid, n = HULL(z)
    return square(v, w + grow, top + grow, low - grow, mid, n)


def deck(z, v, grow=0.):
    w, top, n = DECK(z)
    return square(v, w + grow, top + grow, .55, .80, n)


HOODS = {  # the two canopies: outline from ahead back, half width, sill, foot, and two points of the flat windscreen (y, z)
    'front': (curve([(-5.36, .16), (-5.28, .36), (-5.10, .60), (-4.86, .79), (-4.55, .895), (-4.25, .90), (-3.98, .82), (-3.74, .66)]),
              curve([(-5.36, .24), (-5.25, .36), (-5.05, .44), (-4.7, .50), (-4.3, .515), (-4.0, .49), (-3.74, .40)]), .27, -.12, (.16, -5.17), (.86, -4.66)),
    'rear': (curve([(-3.96, .50), (-3.88, .76), (-3.72, 1.06), (-3.48, 1.31), (-3.15, 1.445), (-2.85, 1.45), (-2.62, 1.36), (-2.42, 1.20)]),
             curve([(-3.96, .30), (-3.85, .42), (-3.65, .50), (-3.3, .56), (-2.9, .565), (-2.62, .50), (-2.42, .38)]), .66, .24, (.62, -3.80), (1.40, -3.30)),
}


def hood(which, z, v, grow=0.):
    crown, beam, sill, foot, *_ = HOODS[which]
    top, w = float(crown(z)) + grow, float(beam(z)) + grow
    a = np.minimum(v / .7, 1) * math.pi / 2
    x, y = w * np.sin(a) ** .86, sill + (max(top, sill + .01) - sill) * np.cos(a) ** .80
    down, under = np.clip((v - .7) / .2, 0, 1), np.clip((v - .9) / .1, 0, 1)          # straight on into the body, then across it
    return np.column_stack([x * (1 - under), y + (foot - y) * down])


def placed(solid, turn, to=(0, 0, 0)):
    """A solid turned and moved, keeping its own normals."""
    turn = np.asarray(turn, float)
    return Solid(solid.P @ turn.T + np.asarray(to, float), solid.S, solid.C, solid.M, solid.N @ turn.T)


def about(axis, angle):
    c, s = math.cos(angle), math.sin(angle)
    m = np.eye(3)
    i, j = (axis + 1) % 3, (axis + 2) % 3
    m[i, i], m[i, j], m[j, i], m[j, j] = c, -s, s, c
    return m


def leaning(up):
    """The turn that takes +Y to `up` and keeps -Z ahead."""
    z = np.cross([1., 0, 0], up)
    z /= np.linalg.norm(z)
    return np.column_stack([np.cross(up, z), up, z])


def lamp(centre, radii, finish, sides=10):
    p = shape.Pieces()
    p.ellipsoid('lamp', finish, centre, radii, sides, sides // 2)
    return pieces(p, 'mi24_lamp')


def crew(p, y, z, level):
    """A man in his seat with what is round him, his hips at (0, y, z)."""
    few = lambda n: n if level == 0 else max(6, n // 4 * 2) if n > 8 else 4
    if level == 0:
        p.box('sight', 'dark', (0, y + .54, z - .68), (.12, .10, .14))
        p.box('head rest', 'dark', (0, y + .72, z + .19), (.24, .18, .08), top=.8)
    for s in (-1, 1):
        p.rod('arm', 'suit', (s * .21, y + .42, z + .02), (s * .15, y + .20, z - .34), .058, few(8), end=.042)
        p.rod('leg', 'suit', (s * .10, y + .06, z), (s * .12, y + .12, z - .52), .08, few(8), end=.058)
        p.box('console', 'cockpit', (s * .36, y + .14, z - .16), (.13, .14, .66))
        if level == 0:
            p.box('console top', 'dial', (s * .36, y + .216, z - .20), (.10, .012, .50))
            p.rod('strap', 'strap', (s * .08, y + .575, z + .05), (s * .05, y + .20, z - .135), .017, 6)
    p.box('panel', 'dial', (0, y + .30, z - .68), (.62, .30, .04))
    p.box('coaming', 'seat', (0, y + .475, z - .72), (.66, .05, .20), top=.9)
    p.box('seat pan', 'seat', (0, y - .03, z), (.42, .12, .44))
    p.box('seat back', 'seat', (0, y + .36, z + .20), (.42, .74, .08), top=.9)
    p.ellipsoid('chest', 'suit', (0, y + .32, z + .01), (.205, .26, .14), few(12), few(7))
    p.ellipsoid('face', 'face', (0, y + .675, z - .035), (.080, .10, .085), few(10), few(6))
    p.ellipsoid('helmet', 'helmet', (0, y + .710, z + .01), (.125, .130, .135), few(14), few(7))
    p.ellipsoid('visor', 'visor', (0, y + .715, z - .085), (.088, .045, .050), few(10), few(5))
    if level == 0:
        for i, x in enumerate((-.21, -.07, .07, .21)):
            for j, up in enumerate((.24, .36)):
                p.rod('dial', 'steel', (x, y + up, z - .659), (x, y + up, z - .648), .048 - .010 * ((min(i, 3 - i) + j) % 2), 10)
        p.rod('stick', 'dark', (0, y, z - .42), (0, y + .24, z - .36), .015, 6)
        p.rod('neck', 'suit', (0, y + .52, z + .01), (0, y + .62, z), .06, 8)


def canopy_solids(which, level):
    """Thin glass in a metal frame, its windscreen a flat pane, cut to sit on the skin: (frame, glass), starboard half."""
    n = lambda *c: c[level]
    *_, low, high = HOODS[which]
    z0, z1 = {'front': (-5.36, -3.74), 'rear': (-3.96, -2.42)}[which]
    zs, q = even(z0, z1, n(14, 6, 2), [(z0, .3, 1)]), np.concatenate([np.linspace(0, .7, n(10, 5, 3)), [.9, 1]])
    zi, qi = even(z0, z1, n(7, 4, 3), [(z0, .3, 1)]), np.concatenate([np.linspace(0, .7, n(6, 4, 3)), [.9, 1]])   # the inside needs fewer
    arch = lambda grow, zs=zs, q=q: body(lambda z, v: hood(which, z, v, grow), zs, FLAT + 'green', 'mi24', q, caps=(FLAT + 'green',) * 2)
    # The windscreen's own frame: u up along the pane, w out through it.
    a, b = np.array([0, *low]), np.array([0, *high])
    u = (b - a) / np.linalg.norm(b - a)
    tilt = np.column_stack([[1., 0, 0], u, np.cross([1., 0, 0], u)])
    if tilt[2, 2] > 0:
        tilt[:, 2] *= -1
        tilt[:, 0] *= -1
    slab = lambda x, u0, u1, w0, w1: placed(box((-x, u0, w0), (x, u1, w1), FLAT + 'green', 'mi24'), tilt, a)
    solid = minus(arch(0.), slab(2, -1.5, 2, 0, 2))
    if level == 2:
        return solid.finish(FLAT + 'farglass'), None
    raised = minus(arch(.007), slab(2, -1.5, 2, .007, 2))
    inner = minus(arch(-.013 if level == 0 else -.02, zi, qi), slab(2, -1.5, 2, -.013, 2))
    tall = float(np.linalg.norm(b - a))
    wide = .27 if which == 'front' else .30
    screen = minus(slab(1.2, -.6, 1.6, -.045, .3), slab(wide, .055, tall - .075, -.4, .6))
    band = lambda at, w: box((-1.2, -.5, at - w), (1.2, 2, at + w), FLAT + 'green', 'mi24')
    # The sill, a little over the skin where the glass meets it; both are followed only as closely as this needs.
    sills = curve({'front': [(-5.4, .20), (-4.9, .29), (-4.2, .41), (-3.7, .56)], 'rear': [(-4.0, .53), (-3.5, .66), (-3.0, .76), (-2.4, .86)]}[which])
    ledge = body(lambda z, v: corners(v, [(0, sills(z)), (1, sills(z)), (1, -1), (0, -1)]), np.linspace(z0 - .1, z1 + .1, 5), FLAT + 'green', 'mi24', np.linspace(0, 1, 4), caps=(FLAT + 'green',) * 2)
    ribs = [screen, ledge, band({'front': -3.86, 'rear': -2.52}[which], .10 if which == 'front' else .09)]
    if which == 'rear' and level == 0:
        ribs.append(band(-3.06, .022))
    ribs = join(*ribs)
    # Both run on down into the body, whose opening is narrower than they are, so neither needs trimming to the skin.
    frame = common(minus(raised, inner), ribs)
    glass = minus(solid, inner).finish(FLAT + 'white', 'mi24_glass')
    return frame, glass


def opening(which, floor, z0, z1):
    """What is cut out of the body for a cockpit: as wide as the glass over it, less the sill."""
    beam = HOODS[which][1]
    return body(lambda z, v: corners(v, [(0, 1.1), (float(beam(z)) - .085, 1.1), (float(beam(z)) - .085, floor), (0, floor)]), [z0, z0 + .12, z0 + .3, (z0 + z1) / 2, z1], FLAT + 'cockpit', 'mi24', np.linspace(0, 1, 4))


# ---------------------------------------------------------------- the rotors

def blade_rows(level):
    rows = [(1.02, .20, .115), (1.30, .22, .110), (1.52, .30, .090), (1.86, .56, .072), (2.10, CHORD, .070), (3.2, CHORD, .070), (4.6, CHORD, .068), (6.0, CHORD, .066), (7.3, CHORD, .064), (8.45, CHORD, .060), (8.60, .52, .046), (RADIUS, .40, .020)]
    rows = [rows[k] for k in ((0, 2, 4, 7, 9, 11) if level else range(12))]
    return [(s, -.25 * c, c, t, 0) for s, c, t in rows]


sag = lambda s: -.0150 * np.maximum(np.asarray(s, float) - 1.0, 0) ** 2


def blade(level):
    """One blade lying out along +X at rest, its leading edge towards +Z: seen from above the rotor turns clockwise."""
    return wing(blade_rows(level), ('blade', ''), 'mi24', (8, 4, 2)[level], lambda s, a, z: np.stack([np.broadcast_to(s, np.shape(z)), sag(s) + a, -z], -1), caps=('torn_root', FLAT + 'dark'), camber=.012)


def head(level):
    """The rotor head about its own centre, its shaft along +Y."""
    k = (9, 5, 5)[level]
    p = shape.Pieces()
    p.rod('drum', 'grease', (0, -.16, 0), (0, .12, 0), .255, k + 4, end=.225)
    p.rod('plate', 'steel', (0, .12, 0), (0, .155, 0), .30, k + 4)
    p.ellipsoid('cap', 'grease', (0, .17, 0), (.17, .11, .17), k, max(4, k // 2))
    p.rod('swashplate', 'steel', (0, -.50, 0), (0, -.43, 0), .40, k + 4)
    if level == 0:
        p.rod('swashplate ring', 'grease', (0, -.56, 0), (0, -.50, 0), .33, k + 4)
    hub = pieces(p, 'mi24')
    for i in range(BLADES):
        p = shape.Pieces()
        p.box('arm', 'grease', (.40, 0, 0), (.42, .15, .17))
        p.box('hinge', 'steel', (.60, 0, 0), (.14, .22, .26))
        p.rod('grip', 'grease', (.64, 0, 0), (1.10, 0, 0), .088, k, end=.072)
        if level == 0:
            p.rod('drag damper', 'steel', (.36, .06, -.20), (.70, .04, -.21), .058, 7)
            p.rod('damper rod', 'steel', (.70, .04, -.21), (.94, .02, -.09), .026, 6)
            p.box('drag hinge', 'steel', (.88, 0, 0), (.13, .19, .21))
            p.rod('hinge pin', 'steel', (.60, 0, -.17), (.60, 0, .17), .042, 8)
            p.rod('drag pin', 'steel', (.88, -.13, 0), (.88, .13, 0), .045, 8)
            p.box('horn', 'grease', (.80, -.02, .19), (.12, .05, .22))
            for y in (-.045, .045):
                p.box('blade lug', 'grease', (1.09, y * 1.2, 0), (.22, .030, .19))
        p.rod('pitch link', 'steel', (.36, -.46, .16), (.80, -.03, .27), .021, 6 if level == 0 else 4)
        hub = hub + placed(pieces(p, 'mi24'), about(1, math.radians(FIRST + i * 360 / BLADES)))
    return hub


def blur(rows, turns, up, chart=FLAT + 'dark', sides=4):
    """Arcs swept by blades: rows of (inner radius, outer radius, material) and turns of (first, last) angle. Both faces, so open."""
    out = None
    for r0, r1, material in rows:
        for a0, a1 in turns:
            a = np.linspace(a0, a1, sides + 1)
            g = np.zeros((2, sides + 1, 3))
            for i, r in enumerate((r0, r1)):
                g[i] = np.column_stack([r * np.cos(a), np.full(len(a), up(r)), -r * np.sin(a)])
            P, S, C, M = shape.sheet(g, None, chart, material)
            one = Solid(np.concatenate([P, P[:, ::-1]]), None, np.concatenate([C, C]), np.concatenate([M, M]), crease=1)
            out = one if out is None else out + one
    return out


def tail_head(level):
    k = (12, 7, 5)[level]
    p = shape.Pieces()
    p.rod('tail hub', 'grease', (0, -.10, 0), (0, .12, 0), .115, k)
    p.rod('tail cap', 'steel', (0, .12, 0), (0, .17, 0), .07, k)
    for i in range(3):
        a = math.tau * i / 3 + .5
        c, s = math.cos(a), -math.sin(a)
        p.rod('tail grip', 'steel', (.08 * c, .03, .08 * s), (.42 * c, .03, .42 * s), .055, max(5, k - 4), end=.045)
    return pieces(p, 'mi24')


def tail_blade(level):
    rows = [(.36, -.05, .10, .055, .03), (.50, -.06, .14, .045, .03), (.62, -.075, .27, .036, .03), (1.2, -.075, .27, .032, .03), (1.90, -.075, .27, .026, .03), (TAIL_RADIUS, -.05, .20, .012, .03)]
    rows = rows if level == 0 else [rows[0], rows[2], rows[5]]
    return wing(rows, ('tailblade', ''), 'mi24', (9, 4, 3)[level], lambda s, a, z: np.stack([np.broadcast_to(s, np.shape(z)), a, z], -1), caps=(FLAT + 'steel', FLAT + 'dark'))


# The tail rotor's own frame: its shaft out to port, +X of the frame ahead, so that the blade ahead goes up.
TAIL_TURN = np.column_stack([[0., 0, -1], [-1., 0, 0], [0., 1, 0]])
MAIN_TURN = leaning(SHAFT)


def rotors(level):
    main = lambda s: placed(s, MAIN_TURN, HUB)
    tail = lambda s: placed(s, TAIL_TURN, TAIL_HUB)
    sides = (14, 8, 5)[level]
    mast = placed(tube([(-.95, .19), (-.62, .17), (-.60, .125), (-.05, .125)], FLAT + 'steel', 'mi24', sides=sides), np.array([[1., 0, 0], [0, 0, 1], [0, -1, 0]]))
    snap = tear(1, -.70, (-.6, -.6), (.6, .6), 2, 'torn_mast', 'mi24', 21, .05, (8, 8) if level == 0 else (3, 3))
    stump, top = main(minus(mast, snap)), common(mast, snap)
    one = blade(level)
    turn = lambda i: about(1, math.radians(FIRST + i * 360 / BLADES))
    snap = tear(0, BREAK_BLADE, (-.6, -.7), (.5, .7), 12, 'torn_blade', 'mi24', 22, .10, (3, 14) if level == 0 else (2, 4))
    short, long = minus(one, snap), common(one, snap)
    hub = head(level) + top
    rotor = hub
    for i in range(BLADES):
        rotor = rotor + placed(short if i in (1, 3) else one, turn(i))
    off = [main(placed(long, turn(i))) for i in (1, 3)]
    # A blade caught in the time a picture takes: a firm middle and thin edges to the arc it sweeps.
    lift = lambda r: .030 * (r - 1)
    arcs = lambda a, b: [(math.radians(FIRST + i * 360 / BLADES + a), math.radians(FIRST + i * 360 / BLADES + b)) for i in range(BLADES)]
    swept = blur([(1.02, RADIUS, 'mi24_blur')], arcs(-3, 3), lift, sides=(2, 1, 1)[level])
    if level < 2:
        swept = swept + blur([(1.02, RADIUS, 'mi24_blur_edge')], arcs(-8, -3) + arcs(3, 8), lift, sides=(2, 1)[level])
    small = tail_head(level)
    still = small
    for i in range(3):
        still = still + placed(tail_blade(level), about(1, math.tau * i / 3 + .5))
    fast = blur([(.12, TAIL_RADIUS, 'mi24_blur_edge')], [(0, math.tau)], lambda r: .03, sides=(40, 20, 8)[level])
    return dict(stump=stump, rotor=main(rotor), off=off, spin=main((hub + swept) if level < 2 else swept), tail=tail(still), tail_spin=tail((small + fast) if level < 2 else fast), turn=turn, main=main)


# ---------------------------------------------------------------- the whole

STORES = (1.62, 2.42)
STORE_R = .235
store_y = lambda x: wing_y(x) - .70


def wing_solid(level):
    n = lambda *c: c[level]
    xs = n((.55, .80, .95, 1.17, 1.4, 1.8, 2.3, 2.8, 3.08), (.55, .95, 3.08), (.55, 3.1))
    rows = [(x, wing_le(x), wing_chord(x), wing_chord(x) * (.17 - .04 * (x - .55) / 2.6), 0) for x in xs]
    c = wing_chord(3.12)
    if level < 2:
        rows += [(3.13, wing_le(3.13) + .01, c - .02, c * .115, 0), (WING_TIP, wing_le(WING_TIP) + .05, c - .12, c * .06, 0)]
    # The wing is laid in its own plane, z along the chord, then set at its incidence.
    return wing(rows, ('wing', '_R'), 'mi24', n(20, 8, 4), wing_place, caps=(FLAT + 'green',) * 2, camber=.012)


def wing_hollow(a, b, level):
    rows = [(x, wing_le(x), wing_chord(x), wing_chord(x) * .15, 0) for x in (a, b)]
    return [wing(rows, ('torn_bay', '_R'), 'mi24', (6, 2)[level], wing_place, inset=.012, part=q, caps=('torn_end_R',) * 2, camber=.012) for q in ((.08, .27), (.31, .60), (.64, .86))]


def blade_plate(x, w, points, finish):
    """An upright plate across the span: points (y, z) of its outline."""
    p = shape.Pieces()
    p.plate('plate', finish, [(x, y, z) for y, z in points], (1, 0, 0), w)
    return pieces(p, 'mi24')


def stores(level):
    """What hangs under a wing: two rocket pods on pylons, and the tip's plate with two missile tubes."""
    n = lambda *c: c[level]
    out = None
    for x in STORES:
        y, z0 = store_y(x), wing_le(x) - .42
        rows = [(z0, .182), (z0 + .03, .196), (z0 + .28, STORE_R), (z0 + 1.55, STORE_R), (z0 + 1.80, .205), (z0 + 2.02, .10)]
        rows = rows if level == 0 else [rows[0], rows[2], rows[3], rows[5]][::n(1, 1, 3)]
        pod = tube(rows, 'pod_R', 'mi24', x, y, n(18, 9, 4), caps=('podface_R', FLAT + 'dark'))
        mid = wing_y(x)
        plate = blade_plate(x, .085, [(mid + .02, wing_le(x) + .10), (mid - .20, wing_le(x) + 1.02), (y + STORE_R - .02, wing_le(x) + 1.08), (y + STORE_R - .02, wing_le(x) - .02)], 'green')
        pod = pod + plate if level < 2 else pod
        out = pod if out is None else out + pod
        if level == 0:
            p = shape.Pieces()
            for z in (.16, .84):
                p.rod('crutch', 'dark', (x - .13, y + STORE_R - .03, wing_le(x) + z), (x + .13, y + STORE_R - .03, wing_le(x) + z), .018, 6)
            out = out + pieces(p, 'mi24')
    x, y = WING_TIP, wing_y(WING_TIP)
    z = wing_le(x)
    out = out + blade_plate(x, .06, [(y + .20, z + .02), (y + .02, z + .92), (y - .52, z + .98), (y - .62, z + .90), (y - .62, z + .02), (y - .30, z - .06)], 'green')
    r, gap = .066, .188
    p = shape.Pieces()
    if level < 2:
        p.box('launcher', 'dark', (x, y - .60, z + .46), (.13, .06, .92))
    for k in (-.5, .5)[n(0, 0, 1):]:
        cx = SPAN / 2 - r - gap / 2 + k * gap
        p.rod('missile tube', 'tube', (cx, y - .68, z - .55), (cx, y - .68, z + 1.28), r, n(10, 6, 4))
        if level == 0:
            for q in (-.555, 1.25):
                p.rod('tube ring', 'dark', (cx, y - .68, z + q), (cx, y - .68, z + q + .03), r + .004, 10)
            p.rod('tube cap', 'grey', (cx, y - .68, z - .575), (cx, y - .68, z - .55), r * .82, 10)
    return out + pieces(p, 'mi24')


def build(level):
    m = shape.Model()
    n = lambda *counts: counts[level]
    skin = 'mi24'
    # The body, the housing over the engines and the engines' own barrels, starboard half.
    stations = even(NOSE, 9.55, n(56, 22, 8), [(-5.97, .18, 8), (-3.2, 1.6, .5), (2.6, 1., .8), (9.5, .15, 2)])
    around = np.linspace(0, 1, n(26, 10, 5))
    around = around + n(.045, .04, .03) * np.sin(4 * math.pi * around) / math.pi * -1    # closer where the section turns
    whole = body(hull, stations, 'body_R', skin, around, caps=(FLAT + 'green', FLAT + 'green'), straight=True)
    top = body(deck, even(-2.62, 3.75, n(30, 12, 4), [(-2.0, .4, 2)]), 'deck_R', skin, np.linspace(0, 1, n(21, 9, 4)), caps=(FLAT + 'green',) * 2, straight=True)
    barrel = [(-2.34, .305), (-2.335, .335), (-2.30, .352), (-2.18, POD_R), (-1.98, POD_R), (-1.96, POD_R - .012), (-1.6, .372), (-1.0, .36), (-.5, .30)]
    barrel = barrel if level == 0 else [barrel[0], barrel[2], barrel[4], barrel[6], barrel[8]] if level == 1 else [barrel[2], barrel[8]]
    engine = tube(barrel, 'barrel_R', skin, POD_X, POD_Y, n(24, 11, 5), caps=(FLAT + ('green' if level < 2 else 'black'), FLAT + 'green'))
    whole = join(whole, top, engine)
    # The dust filter: a ring-shaped mouth round a domed bullet.
    if level < 2:
        whole = minus(whole, tube(n([(-2.40, .300), (-2.24, .272), (-1.9, .25)], [(-2.40, .30), (-1.9, .27)]), FLAT + 'black', skin, POD_X, POD_Y, n(22, 9), caps=(FLAT + 'black',) * 2))
        dome = [(-2.62, .02), (-2.61, .068), (-2.57, .125), (-2.50, .175), (-2.40, .212), (-2.28, .228), (-2.1, .222), (-1.8, .18)]
        whole = join(whole, tube(dome if level == 0 else dome[1::2], 'dome_R', skin, POD_X, POD_Y, n(18, 8), caps=(FLAT + 'green',) * 2))
    wing_r = wing_solid(level)
    upright = lambda s, a, z: np.stack([a, np.broadcast_to(s, np.shape(z)), z], -1)
    fin_rows = []
    for y in n((.52, .66, .80, .95, 1.2, 1.6, 2.1, 2.6, 2.88), (.52, .80, 1.2, 2.0, 2.88), (.52, 2.9)):
        k = max(0., 1 - max(0., y - .66) / .55) ** 2
        fin_rows.append((y, fin_le(y) - .55 * k, fin_te(y) - fin_le(y) + .55 * k, .20 - .045 * (y - .5) + .10 * k, 0))
    for y, lead, share in ((2.96, .06, .82), (3.01, .16, .55), (FIN_TOP, .30, .30)):
        fin_rows.append((y, fin_le(y) + lead, END - .02 * (FIN_TOP - y) / .07 - fin_le(y) - lead, .09 * share + .015, 0))
    fin_rows[-4] = (fin_rows[-4][0], fin_rows[-4][1], END - .055 - fin_rows[-4][1], fin_rows[-4][3], 0)
    fin = wing(fin_rows if level < 2 else fin_rows[:2] + fin_rows[-1:], ('fin', '_R'), skin, n(20, 8, 4), upright, True, caps=(FLAT + 'green',) * 2)
    rows = [(x, plane_le(x), plane_chord(x), plane_chord(x) * .12, PLANE_Y) for x in n((.04, .22, .6, 1.1, 1.5), (.04, .3, 1.5), (.04, 1.55))]
    rows += [(x, plane_le(x) + .5 * plane_chord(x) * (1 - s), plane_chord(x) * s, plane_chord(x) * .12 * s ** 2, PLANE_Y) for x, s in ((1.60, .95), (PLANE_HALF, .72))[n(0, 0, 1):]]
    plane = wing(rows, ('plane', '_R'), skin, n(14, 6, 3), caps=(FLAT + 'green',) * 2)
    whole = join(whole, wing_r, fin, plane)
    if level < 2:
        # The bulge of each main wheel's doors, and the fairing round the tail rotor's gearbox.
        bulge = tube([(1.42, .02), (1.50, .08), (1.70, .155), (2.0, .19), (2.35, .175), (2.70, .12), (2.92, .06), (3.0, .015)][::n(1, 2)] + n([], [(3.0, .015)]), 'bulge_R', skin, .60, -.38, n(16, 8), caps=(FLAT + 'green',) * 2, crease=60)
        whole = join(whole, bulge.moved(lambda p: np.stack([.60 + (p[:, 0] - .60) * 1.15 - (p[:, 2] - 2.0) * .17, -.38 + (p[:, 1] + .38) * 1.7 + (p[:, 2] - 2.0) * .14, p[:, 2]], 1)))
    # The exhaust: a short oval pipe out of the side of the housing, swept a little aft and down.
    aim = about(1, math.radians(90 - 17))
    pipe = lambda rows, chart, material, cap: placed(tube(rows, chart, material, sides=n(20, 9, 4), caps=(cap, cap)), aim, (.42, 1.13, -.42))
    ends = lambda a, b, r0, r1: [(a, r0 * .92, r0 * 1.12), (a + (b - a) * .5, (r0 + r1) / 2 * .92, (r0 + r1) / 2 * 1.12), (b, r1 * .92, r1 * 1.12)][::n(1, 1, 2)]
    whole = join(whole, pipe(ends(-.1, .76, .27, .25), 'stack_R', skin, FLAT + ('steel' if level < 2 else 'black')))
    if level < 2:
        whole = minus(whole, pipe(ends(.12, .80, .19, .232), 'pipe_R', 'mi24_lamp', 'core_R'))
    # The cooler's mouth between the engines, over the filters.
    if level < 2:
        whole = join(whole, body(lambda z, v: square(v, *SCOOP(z), 2.6), n([-1.98, -1.96, -1.9, -1.6, -1.2, -.7], [-1.98, -1.9, -1.2, -.7]), 'scoop_R', skin, np.linspace(0, 1, n(20, 10)), caps=(FLAT + 'green',) * 2))
        whole = minus(whole, body(lambda z, v: square(v, .205, 1.715, 1.475, 1.59, 2.6), [-2.1, -1.5], FLAT + 'black', skin, np.linspace(0, 1, n(16, 8)), caps=(FLAT + 'black',) * 2))
        opened = minus(whole, opening('front', -.42, -5.02, -3.96), opening('rear', -.10, -3.68, -2.64))
    if level == 2:
        for which in HOODS:
            whole = join(whole, canopy_solids(which, 2)[0])
        r = rotors(2)
        p = shape.Pieces()
        p.rod('mast', 'grease', (0, 1.45, 0), tuple(HUB + [0, .1, 0]), .10, 4, end=.36)
        m.add('all', whole.whole() + (stores(2) + stores(2).mirrored()) + turret(2) + pieces(p, skin))
        m.add('disc', r['spin'], {'point': tuple(HUB), 'axis': [round(float(v), 5) for v in SHAFT], 'range': [-math.pi, math.pi]}, show='spin')
        m.add('tail_disc', r['tail_spin'], {'point': tuple(TAIL_HUB), 'axis': [-1, 0, 0], 'range': [-math.pi, math.pi]}, show='spin')
        return m

    # Where it breaks: each wing just off the body, and the boom behind the housing.
    outer = tear(0, WING_CUT, (-1.7, -2.5), (.83, 3.5), 6, 'torn_wing_R', skin, 11, .075, n((5, 28), (2, 6)))
    aft = tear(2, TAIL_CUT, (-1, -.8), (1, 1.6), 5.4, 'torn_tail_R', skin, 12, .16, n((11, 13), (3, 4)))
    aft = join(aft, box((-1.0, -1, 5.3), (3, 5, 13), FLAT + 'dark', skin))
    wing_part, rest = common(opened, outer), minus(opened, outer)
    tail_part, body_part = common(rest, aft), minus(rest, aft)
    wing_part = minus(wing_part, *wing_hollow(WING_CUT - .15, WING_CUT + .45, level))
    body_part = minus(body_part, *wing_hollow(WING_CUT - .30, WING_CUT + .12, level))
    hollow = lambda a, b: body(lambda z, v: hull(z, v, -.028), [a, (a + b) / 2, b], 'torn_shell_R', skin, np.linspace(0, 1, n(15, 5)), caps=('torn_deck_R',) * 2)
    tail_part = minus(tail_part, hollow(TAIL_CUT - .2, TAIL_CUT + .75))
    body_part = minus(body_part, hollow(TAIL_CUT - .85, TAIL_CUT + .2))

    r = rotors(level)
    p = shape.Pieces()
    # The shaft to the tail rotor, seen in the break.
    p.rod('drive', 'casing', (0, .62, TAIL_CUT - .9), (0, .62, TAIL_CUT + .06), .045, n(10, 6))
    crew(p, -.28, -4.22, level)
    crew(p, .20, -2.92, level)
    front = body_part.whole() + pieces(p, skin) + r['stump'] + turret(level) + fittings(level)
    p = shape.Pieces()
    p.rod('drive', 'casing', (0, .62, TAIL_CUT - .12), (0, .62, TAIL_CUT + .8), .045, n(10, 6))
    gear = placed(tube([(-.30, .05), (-.26, .13), (-.05, .155), (.10, .135), (.30, .10)], FLAT + 'green', skin, sides=n(14, 8), caps=(FLAT + 'green', FLAT + 'steel')), np.column_stack([[0., 0, 1], [0., 1, 0], [-1., 0, 0]]), (0, TAIL_HUB[1], TAIL_HUB[2]))
    if level == 0:
        for y in np.arange(.95, 2.2, .32):
            p.rod('aerial post', 'dark', (0, y - .02, fin_le(y) + .02), (0, y + .06, fin_le(y) - .10), .008, 6)
        p.rod('skid', 'steel', (0, .30, 8.35), (0, -.02, 8.75), .030, 8)
        p.box('skid foot', 'rubber', (0, -.04, 8.80), (.09, .05, .22))
    else:
        p.rod('skid', 'steel', (0, .30, 8.35), (0, -.02, 8.80), .032, 6)
    tail = tail_part.whole() + pieces(p, skin) + gear + lamp((0, 2.93, END - .055), (.018, .030, .030), 'white', n(10, 6))

    at = lambda x, t: tuple(float(v) for v in wing_place(np.float64(x), 0., np.float64(wing_le(x) + t * wing_chord(x))))
    right = wing_part + stores(level)
    light = lambda s, finish: lamp((s * (WING_TIP + .035), wing_y(WING_TIP) - .05, wing_le(WING_TIP) + .06), (.022, .032, .075), finish, n(10, 6))
    left = right.mirrored() + light(-1, 'red')
    right = right + light(1, 'lime')

    fixed, pane = canopy_solids('front', level)
    front = front + fixed.whole() + pane.whole()
    frame, clear = canopy_solids('rear', level)
    hinge = lambda x: {'point': (x, *at(WING_CUT, .42)[1:]), 'axis': [0, 0, 1], 'range': [0, 0]}
    turning = {'point': tuple(HUB), 'axis': [round(float(v), 5) for v in SHAFT], 'range': [-math.pi, math.pi]}
    small = {'point': tuple(TAIL_HUB), 'axis': [-1, 0, 0], 'range': [-math.pi, math.pi]}
    m.add('body', front)
    m.add('wing_r', right, hinge(WING_CUT), {'away': [.92, -.32, .22]})
    m.add('wing_l', left, hinge(-WING_CUT), {'away': [-.92, -.32, .22]})
    m.add('tail', tail, {'point': (0, .45, TAIL_CUT), 'axis': [1, 0, 0], 'range': [0, 0]}, {'away': [.10, -.10, 1]})
    m.add('canopy', frame.whole() + clear.whole(), {'point': (0, 1.05, -2.55), 'axis': [1, 0, 0], 'range': [0, 0]}, {'away': [.35, .9, -.45]})
    m.add('rotor', r['rotor'], turning, {'away': [.10, 1, .12]}, 'still')
    for name, i, solid in zip('ab', (1, 3), r['off']):
        c = MAIN_TURN @ (r['turn'](i) @ np.array([BREAK_BLADE + .2, float(sag(BREAK_BLADE + .2)), 0])) + HUB
        out = c - HUB
        out = out / np.linalg.norm(out)
        m.add('blade_' + name, solid, {'point': tuple(c), 'axis': turning['axis'], 'range': [0, 0]}, {'away': [round(float(out[0]), 3), .35, round(float(out[2]), 3)]}, 'still')
    m.add('tail_rotor', r['tail'], small, show='still')
    m.add('disc', r['spin'], turning, show='spin')
    m.add('tail_disc', r['tail_spin'], small, show='spin')
    return m


SCOOP = curve([(-1.98, .235, 1.745, 1.42, 1.57), (-1.96, .25, 1.76, 1.40, 1.57), (-1.9, .26, 1.765, 1.38, 1.56), (-1.6, .27, 1.76, 1.35, 1.55), (-1.2, .26, 1.70, 1.3, 1.50), (-.7, .18, 1.52, 1.25, 1.40)])


def turret(level):
    """The gun under the chin, with the sight on its right and the missiles' aerial on its left."""
    k = (14, 8, 4)[level]
    p = shape.Pieces()
    z, y = -5.36, -.86
    if level < 2:
        p.rod('ring', 'dark', (0, -.66, z), (0, y + .02, z), .245, k + 4)
    p.ellipsoid('turret', 'green', (0, y, z), (.235, .185, .27), k + 2 if level < 2 else 4, max(4, k // 2) if level < 2 else 2)
    if level == 0:
        p.box('gun body', 'dark', (0, y - .045, z - .20), (.13, .13, .26))
        for i in range(4):
            a = math.pi / 4 + i * math.pi / 2
            x, u = .028 * math.cos(a), y - .045 + .028 * math.sin(a)
            p.rod('barrel', 'steel', (x, u, z - .30), (x, u, -5.975), .015, 8)
        for q in (-5.90, -5.72):
            p.rod('clamp', 'grease', (0, y - .045, q), (0, y - .045, q + .03), .056, 12)
    else:
        p.rod('barrels', 'steel', (0, y - .045, z - .15), (0, y - .045, -5.975), .045, 4)
    if level < 2:
        # The gunner's sight: a box with a window in its face.
        p.loft('sight house', 'green', [[(.21, -.60, -5.46), (.47, -.52, -5.46), (.47, -.86, -5.46), (.21, -.90, -5.46)], [(.20, -.56, -5.36), (.50, -.46, -5.36), (.50, -.90, -5.36), (.20, -.945, -5.36)],
                                        [(.20, -.56, -4.75), (.50, -.46, -4.75), (.50, -.93, -4.75), (.20, -.985, -4.75)], [(.24, -.60, -4.45), (.44, -.55, -4.45), (.44, -.86, -4.45), (.24, -.90, -4.45)]], smooth=False)
        p.box('sight window', 'lens', (.34, -.725, -5.462), (.17, .20, .016))
        p.ellipsoid('aerial', 'grey', (-.36, -.80, -5.12), (.115, .125, .26), k, max(4, k // 2))
    return pieces(p, 'mi24')


def fittings(level):
    """Small things on the body: the air data boom, aerials, the jammer, flares, wheels and lamps."""
    k = (12, 6)[level]
    p = shape.Pieces()
    # The nose wheels lie half out of their bay.
    for s in (-1, 1):
        p.rod('nose wheel', 'rubber', (s * .06, -.97, -2.42), (s * .20, -.97, -2.42), .225, k + 6)
        p.rod('nose hub', 'grey', (s * .205, -.97, -2.42), (s * .058, -.97, -2.42), .11, k)
    p.rod('nose leg', 'steel', (0, -.94, -3.1), (0, -.97, -2.42), .045, 6)
    p.rod('boom', 'grey', (.36, .32, -5.02), (.40, .42, -5.94), .014, 6)
    # The jammer's lantern behind the rotor.
    p.rod('jammer foot', 'green', (0, 1.30, 1.72), (0, 1.52, 1.72), .15, k + 2, end=.11)
    p.rod('jammer', 'dark', (0, 1.52, 1.72), (0, 1.80, 1.72), .115, k + 2)
    p.rod('jammer cap', 'green', (0, 1.80, 1.72), (0, 1.85, 1.72), .125, k + 2, end=.08)
    # Flares, in four boxes under the boom.
    for s in (-1, 1):
        for z in (4.02, 4.32):
            p.box('flares', 'grey', (s * .16, -.235 + (z - 4.02) * .22, z), (.20, .16, .25))
    if level == 0:
        for z in (4.02, 4.32):
            for s in (-1, 1):
                for i in range(3):
                    for j in range(3):
                        p.box('flare', 'dark', (s * .16 - .060 + i * .060, -.314 + (z - 4.02) * .22, z - .075 + j * .075), (.040, .012, .052))
        for q in (-.26, -.13, .0):
            p.rod('vane', 'grey', (.38 + .02 * q, .385, -5.62 + q), (.38 + .02 * q + .06, .47, -5.62 + q), .006, 6)
        # The friend-or-foe aerial: three uneven rods on the cooler's lip.
        for i, (x, tall) in enumerate(((-.05, .15), (0, .20), (.05, .11))):
            p.rod('aerial rod', 'dark', (x, 1.73, -1.80), (x, 1.75 + tall, -1.80), .007, 6)
        p.rod('mirror arm', 'dark', (0, .96, -2.70), (0, .97, -2.71), .01, 6)
        for s in (-1, 1):
            # Handholds and steps, and the drain under the engine.
            for z, y in ((-3.25, .40), (-4.35, .02)):
                x = float(np.interp(y, [-.1, .5], [HULL(z)[0], HULL(z)[0] * .93]))
                p.rod('handle', 'dark', (s * (x + .025), y, z - .10), (s * (x + .025), y, z + .10), .009, 6)
                for q in (-.10, .10):
                    p.rod('handle foot', 'dark', (s * (x - .04), y, z + q), (s * (x + .03), y, z + q), .009, 6)
            p.rod('drain', 'steel', (s * .74, 1.0, .25), (s * .83, .93, .33), .014, 6)
        # The wire from the boom to the fin.
        for z, y, tall in ((2.95, 1.0, .36), (5.9, .83, .28)):
            p.rod('mast', 'dark', (0, y, z), (0, y + tall, z + .05), .012, 6)
        p.rod('wire', 'dark', (0, 1.35, 3.0), (0, 1.11, 5.95 - .01), .004, 4)
        p.rod('fuel cap', 'steel', (.0, .80, 2.0), (.0, .81, 2.0), .02, 6)
    p.plate('blade aerial', 'dark', [(0, -.98, .30), (0, -.98, .58), (0, -1.22, .60), (0, -1.22, .44)], (1, 0, 0), .016)
    lights = lamp((0, .90, 3.62), (.045, .055, .060), 'red', (10, 6)[level]) + lamp((0, -1.0, 1.15), (.045, .050, .055), 'red', (10, 6)[level])
    return pieces(p, 'mi24') + lights


# ---------------------------------------------------------------- paint

def camouflage(c):
    """Sand laid over green in large soft-cornered patches, by place on the aircraft, so that it runs on from chart to chart."""
    x, y, z = c.x, c.y, c.z
    f = np.sin(1.22 * z + 1.1 * np.sin(1.15 * y + .8 * x) + .4) + .85 * np.sin(1.6 * y - .86 * z + 1.3 * np.sin(1.1 * x) + 1.9) + .62 * np.sin(2.1 * z + 2.6 * x + .7 * y + .6)
    f = f + 1.4 * step(np.abs(x), .9, 1.7) * np.sin(2.3 * x + 1.3 * z + 1.2)                 # breaks up the wings, which lie along one patch
    edge = .05 + .02 * np.sin(7 * z + 5 * y) * np.sin(6 * x + 2 * z)
    sand = step(f - .16 + edge, -.03, .03)
    c.coat(SAND, sand, .64, 0)
    # Sun and wash-downs have bleached what faces up.
    sky = np.clip(c.N[..., 1], 0, 1)
    c.colour = c.colour * (1 + .16 * sky[..., None]) + .010 * sky[..., None]
    return sand


def belly(c, edge):
    """The pale underside, where `edge` is above 0, with the wave of a hand-held gun in its border."""
    a = step(edge + .035 * np.sin(2.6 * c.z + 1.) + .02 * np.sin(6.1 * c.z), -.012, .012)
    c.coat(PALE, a, .60, 0)


def chips(c, amount, seed=95):
    """Paint knocked off down to primer and metal, in flecks."""
    v = c.noise(70, 52, seed) + .5 * c.noise(9, 7, seed + 1)
    a = np.clip(v - 2.35, 0, 1) * 2 * amount
    c.coat([.13, .13, .115], a * .8, .5, .4)


def pane(c, a, a0, a1, b, b0, b1, r=.05):
    """A window painted on: a frame, a seal, and dark glass."""
    c.door(a, a0 - .035, a1 + .035, b, b0 - .035, b1 + .035, r=r + .03, tone=-.10, depth=.8)
    sa, sb = c.slope(a), c.slope(b)
    ka, kb = float(np.median(sa[c.mask])), float(np.median(sb[c.mask]))
    u, v = (np.abs(a - (a0 + a1) / 2) - (a1 - a0) / 2) / ka + r, (np.abs(b - (b0 + b1) / 2) - (b1 - b0) / 2) / kb + r
    d = np.hypot(np.maximum(u, 0), np.maximum(v, 0)) + np.minimum(np.maximum(u, v), 0) - r
    seal, glass = np.clip(.5 - (d - .012) * c.scale, 0, 1), np.clip(.5 - d * c.scale, 0, 1)
    c.coat([.015, .015, .015], seal, .85, 0)
    c.coat(np.array([.016, .022, .024]), glass, .07, .1)
    c.height -= seal * .25 / c.scale


def number(c, s, centre, height):
    text = lettering('47', 200, 9)
    wide = lettering('47', 200, 22)
    c.stamp(wide, centre, (0, 1, 0), (s, 0, 0), height * wide.shape[0] / text.shape[0], WHITE, .92, rough=.55, metal=0)
    c.stamp(text, centre, (0, 1, 0), (s, 0, 0), height, RED, .95, rough=.55, metal=0)


FRAMES = (-5.55, -5.25, -3.82, -3.62, -2.62, -2.10, -.62, .0, .72, 1.42, 2.10, 2.80, 3.45)
BOOM = (4.10, 5.25, 5.85, 6.45, 7.05, 7.65, 8.25)
exhaust = lambda c: c.y - 1.08 + .05 * np.clip(c.z, 0, 4)


def skin_body(c, s):
    z, y, g = c.z, c.y, c.across
    camouflage(c)
    at = np.linspace(NOSE, 9.55, 400)
    low, mid = HULL(at).T[2:4]
    belly(c, np.interp(z, at, mid - .60 * (mid - low)) - y)
    c.patches(z, np.sort(FRAMES + (TAIL_CUT,) + BOOM), y, np.array([-.72, -.10, .45]), .07, .7)
    side = np.abs(c.N[..., 1]) < .75
    for v in FRAMES + BOOM:
        c.joint(z, v, along=g, depth=.75)
    for v in (-5.05, -4.5, -4.1, -3.2, -2.35, .35, 1.08, 1.75, 2.45, 3.12, 3.78, 4.42, 5.05, 5.55, 6.15, 6.75, 7.35, 7.95):
        c.rivets(c.away(z, v), g)
    c.joint(z, TAIL_CUT, depth=1.7, along=g)                              # the flange where the boom bolts on
    c.joint(y, -.72, within(z, -5.2, 2.6) & side, along=z, depth=.7, both=False)
    c.joint(y, .46, within(z, -2.1, 3.4) & side, along=z, depth=.6, both=False)
    c.rivets(c.away(y, -.32), z, within(z, -5.0, 2.8) & side)
    c.rivets(c.away(y, .42), z, z > 4.0)
    # Cockpit sides are thick plate, with bolted edges; the pilot leaves by a door to starboard, the gunner by his canopy.
    c.door(z, -4.96, -3.88, y, -.52, .16, r=.05, tone=-.02, depth=1.4, raised=.0012)
    c.door(z, -3.56, -2.68, y, -.50, .54, r=.08, tone=.03, depth=1.7, raised=.0012)
    # The cabin's door: an upper and a lower leaf, two windows in the upper, and two windows aft of it.
    c.door(z, -1.92, -.66, y, .02, .74, r=.05, tone=.02, depth=2.0)
    c.door(z, -1.92, -.66, y, -.80, .02, r=.05, tone=-.02, depth=2.0)
    c.door(z, -1.40, -1.20, y, .07, .13, tone=-.2, r=.02, fasteners=False)
    # Wheel wells, the battery and radio hatches, the ground supply.
    c.door(z, 1.36, 2.72, y, -.74, .02, r=.12, tone=-.03, depth=1.9)
    c.door(z, 2.95, 3.38, y, .18, .52, tone=.05, r=.04, depth=1.3)
    if s > 0:
        c.door(z, 3.55, 3.95, y, .12, .46, tone=-.05, r=.05)
    else:
        c.door(z, 2.20, 2.52, y, .20, .48, tone=-.06, r=.04)
        c.vent(z, .84, 1.20, y, .22, .42, 7)
    under = c.N[..., 1] < -.8
    c.cut(np.where(under & within(z, -3.3, -2.0), c.away(np.abs(c.x), .27), 9.), width=.006, depth=1.8)
    c.coat([.010, .010, .010], step(.24 - np.abs(c.x), 0, .02) * under * within(z, -2.72, -2.10), .9, 0)
    # A black panel ahead of the windscreen against glare.
    glare = step(.26 - np.abs(c.x), -.004, .004) * (y > 0) * step(z, -5.70, -5.68) * step(-z, 4.95, 5.0)
    c.coat([.018, .020, .020], glare * .9, .75, 0)
    # Smoke: from the exhausts along the shoulder and the boom, and from the gun along the chin.
    c.soot(np.where(side | (c.N[..., 1] > 0), exhaust(c), 9), .36, .1, 3.4, .62)
    c.soot(np.where(y < -.5, c.x, 9), .13, -5.72, .9, .55)
    # Oil below the gearbox, and dust thrown up by the wheels.
    c.coat(STAIN, step(z, .3, 1.6) * step(-y, .2, .95) * np.clip(.12 + .20 * c.noise(16, 1.4, 52), 0, .5), .75, .1)
    c.coat([.30, .24, .16], step(-y, .45, 1.0) * step(z, -2.8, -.5) * np.clip(.13 + .13 * c.noise(6, 2, 53), 0, .4), .85, 0)
    red_star(c, (s * .74, .16, 2.52), (0, 1, 0), (s, 0, 0), .60)
    number(c, s, (s * .76, -.16, -3.13), .46)
    chips(c, step(np.maximum(within(z, -3.6, -2.6), within(z, -2.0, -.6)) * 1., 0, 1) * .8 + .25)
    for a in (-1.76, -1.20, -.46, .16):
        pane(c, z, a, a + .40, y, .24, .58, .07)
    c.wear(1.1)


def skin_deck(c, s):
    z, y, g = c.z, c.y, c.across
    camouflage(c)
    c.patches(z, np.array([-1.5, -.62, .10, .85, 1.55, 2.4]), y, np.array([1.2]), .07, .7)
    for v in (-1.52, -.02, .85, 1.55, 2.42, 3.1):
        c.joint(z, v, along=g, depth=.9)
    side = y < 1.44
    # The engine's folding doors, with latches, and louvres over the gearbox.
    c.door(z, -1.46, -.80, y, .90, 1.44, r=.05, tone=.03, depth=1.7)
    c.door(z, .08, .80, y, .92, 1.40, r=.05, tone=-.03, depth=1.7)
    for a in (-1.30, -.98, .24, .60):
        c.door(z, a, a + .07, y, .915, .955, tone=-.25, r=.008, fasteners=False)
    c.vent(z, .96, 1.44, y, .98, 1.18, 9)
    c.vent(z, 1.66, 2.05, y, .96, 1.10, 7)
    if s < 0:
        c.hole(np.hypot(z - 2.30, y - 1.06), .055)                       # the small starting engine's own exhaust
        c.source = np.maximum(c.source, 2.5 * (np.hypot(z - 2.30, y - 1.06) < .06))
    c.cut(c.away(c.x, 0.), within(z, .85, 3.0), depth=.8)
    walk = step(.50 - np.abs(c.x), 0, .06) * within(z, -1.3, 1.4)
    c.coat([.05, .055, .045], walk * np.clip(.35 + .25 * c.noise(6, 6, 54), 0, .7), .85, 0)
    c.soot(np.where(side, exhaust(c), 9), .30, -.12, 3.0, .80)
    c.coat(SOOT, np.exp(-(np.hypot(z + .25, (y - 1.13) * .9) / .36) ** 4) * .55, .85, .05)
    c.coat(STAIN, step(z, -.4, .3) * step(.9 - z, 0, .5) * np.clip(.18 + .22 * c.noise(18, 3, 55), 0, .55), .4, .1)     # grease flung from the head
    chips(c, .7)
    c.wear(1.2)


def skin_barrel(c, s):
    camouflage(c)
    for v in (-2.22, -1.97, -1.52):
        c.joint(c.z, v, along=c.across, depth=1.2, both=False)
    c.coat([.10, .10, .095], step(-c.z, 2.30, 2.32) * .8, .4, .6)
    chips(c, 1.)
    c.wear()


def dome(c, s):
    camouflage(c)
    c.joint(c.z, -2.42, depth=.9)
    c.rough += .05
    # Grit has worn the nose of it to primer and metal.
    r = np.hypot(c.x - s * POD_X, c.y - POD_Y)
    c.coat([.15, .15, .135], step(.12 - r, -.05, .08) * np.clip(.55 + .4 * c.noise(22, 22, 57), 0, 1) * .75, .5, .4)
    c.wear(.6, False)


def scoop(c, s):
    camouflage(c)
    c.joint(c.z, -1.5, along=c.across, depth=.8)
    chips(c, .8)
    c.wear()


def bulge(c, s):
    camouflage(c)
    belly(c, -c.N[..., 1] - .42)
    c.joint(c.y, -.36, along=c.z, depth=1.2)
    c.wear(1.2)


def chordwise(c):
    """Share of the wing's chord and place along the span, undoing the incidence."""
    x = np.abs(c.x)
    return (c.run - wing_le(x)) / wing_chord(x), x


def skin_wing(c, s, upper):
    share, x = chordwise(c)
    if upper:
        camouflage(c)
    else:
        c.coat(PALE, np.ones(c.mask.shape), .60, 0)
    c.patches(share, np.array([.12, .42, .72]), x, np.array([1.17, 1.62, 2.02, 2.42, 2.8]), .06, .7)
    for v, k in ((.12, .8), (.42, .5), (.72, .7)):
        c.joint(share, v, along=x, depth=k)
    for v in (WING_CUT, 2.02, 2.8):
        c.joint(x, v, along=share * 1.4, depth=.8)
    for v in (1.38, 1.62, 1.82, 2.22, 2.42, 2.62, 3.0):
        c.rivets(c.away(x, v), share * 1.4)
    c.rivets(c.away(share, .27), x)
    c.rivets(c.away(share, .57), x)
    c.door(share, .48, .64, x, 2.10, 2.32, tone=-.05, r=.03)
    if upper:
        walk = step(1.7 - x, 0, .3) * within(share, .15, .7)
        c.coat([.05, .052, .045], walk * np.clip(.35 + .4 * c.noise(6, 6, 58), 0, .8), .85, 0)
        c.soot(np.where(x < 1.3, x - .8, 9), .30, .3, 1.6, .35)
    else:
        for v in STORES:
            c.soot(x - v, .16, wing_le(v) - .1, .9, .5)                   # rockets
    front = step(.035 - share, 0, .025)
    c.coat([.16, .16, .145], front * np.clip(.15 + .5 * c.noise(24, 24, 59), 0, .8), .5, .4)
    chips(c, .8)
    c.wear()


def skin_fin(c, s):
    z, y = c.z, c.y
    camouflage(c)
    share = (z - fin_le(y)) / (fin_te(y) - fin_le(y))
    c.patches(share, np.array([.14, .45, .78]), y, np.array([1.05, 1.55, 2.1, 2.6]), .06, .7)
    for v, k in ((.14, .9), (.45, .5), (.80, 1.)):
        c.joint(share, v, y > .9, along=y, depth=k)
    for v in (1.05, 1.55, 2.10, 2.66):
        c.joint(y, v, along=z, depth=.6, both=False)
    c.rivets(c.away(share, .62), y, y > .9)
    c.door(share, .20, .40, y, 1.16, 1.44, tone=.05, r=.04)
    c.vent(share, .50, .72, y, 1.72, 1.92, 6)
    c.coat([.045, .060, .050], step(y, 2.87, 2.88) * .9, .55, 0)            # the aerial's cover at the tip
    front = step(.03 - share, 0, .02)
    c.coat([.16, .16, .145], front * np.clip(.2 + .5 * c.noise(24, 24, 60), 0, .8), .5, .4)
    if s < 0:
        c.coat(STAIN, np.exp(-(np.hypot(z - TAIL_HUB[2], y - TAIL_HUB[1]) / .30) ** 2) * .55, .4, .1)
    chips(c, .5)
    c.wear(.9)


def skin_plane(c, s, upper):
    x = np.abs(c.x)
    share = (c.z - plane_le(x)) / plane_chord(x)
    if upper:
        camouflage(c)
    else:
        c.coat(PALE, np.ones(c.mask.shape), .60, 0)
    c.joint(share, .16, along=x, depth=.7)
    c.joint(share, .62, along=x, depth=.6)
    for v in (.32, .58, .84, 1.10, 1.36):
        c.rivets(c.away(x, v), c.z)
    c.cut(c.away(x, .245), depth=2.2, width=.007)                         # it all turns, so there is a gap at the root
    chips(c, .6)
    c.wear(.8)


def skin_pod(c, s):
    c.coat([.225, .245, .235], np.ones(c.mask.shape), .55, .1)
    start = float(c.z[c.mask].min())
    for v in (.28, .92, 1.55):
        c.joint(c.z, start + v, along=c.across, depth=1.)
    c.coat(SOOT, step(start + .5 - c.z, 0, .5) * .6, .85, 0)
    chips(c, 1.)
    c.wear(1.2)


def podface(c, s):
    """The rockets' tubes, in rings of three, nine and sixteen, with a few still filled."""
    c.coat([.12, .125, .12], np.ones(c.mask.shape), .6, .3)
    x = np.abs(c.x)
    for sx in STORES:
        u, v = x - sx, c.y - store_y(sx)
        for ring, (count, r) in enumerate(((3, .035), (9, .092), (16, .150))):
            for i in range(count):
                a = math.tau * (i + .5 * ring) / count
                c.hole(np.hypot(u - r * math.cos(a), v - r * math.sin(a)), .0225)
    c.wear(.3, False)


def stack(c, s):
    """The exhaust's outside: bare metal gone straw and brown."""
    c.coat([.20, .155, .115], np.ones(c.mask.shape), .5, .75)
    out = step(np.abs(c.x), .80, 1.12)
    c.blend([.055, .048, .045], out * .75)
    c.joint(np.abs(c.x), .90, along=c.across, depth=1.)
    c.wear(.7, False)


def pipe(c, s):
    deep = step(1.05 - np.abs(c.x), 0, .45)
    c.coat([.045, .038, .034], np.ones(c.mask.shape), .85, .3)
    c.colour *= (1 - .6 * deep)[..., None]
    c.glow = (deep ** 2 * .03)[..., None] * np.array([1., .20, .035])


def core(c, s):
    c.coat([.03, .025, .02], np.ones(c.mask.shape), .85, .2)
    c.glow = np.clip(.055 + .012 * c.noise(6, 6, 62), 0, 1)[..., None] * np.array([1., .24, .045])


def skin_blade(c, s, upper):
    x = c.across
    share = (c.run + .25 * CHORD) / CHORD
    c.coat([.075, .083, .070] if upper else [.050, .054, .052], np.ones(c.mask.shape), .55, 0)
    for v in np.arange(2.1, 8.4, .36):
        c.joint(x, v, share > .28, depth=1.1)                             # the pockets behind the spar
    c.cut(c.away(share, .28), x > 1.9, depth=1.)
    c.coat([.18, .18, .175], step(.10 - share, 0, .03) * step(x, 5.2, 5.4) * .85, .35, .85)
    c.coat([.45, .30, .03], within(x, 8.30, 8.70) * .85, .55, 0)
    c.coat([.10, .10, .10], step(1.75 - x, 0, .1), .4, .8)
    c.wear(.8, False)


def skin_tailblade(c, s):
    x = c.across
    c.coat([.055, .060, .056], np.ones(c.mask.shape), .5, 0)
    for v, ink in ((1.72, RED), (1.52, WHITE), (1.32, RED)):
        c.coat(ink, within(x, v, v + .20) * .85, .5, 0)
    c.wear(.6, False)


PAINT = {
    'body': skin_body, 'deck': skin_deck, 'barrel': skin_barrel, 'dome': dome, 'scoop': scoop, 'bulge': bulge, 'fin': skin_fin,
    'wing_top': lambda c, s: skin_wing(c, s, True), 'wing_low': lambda c, s: skin_wing(c, s, False),
    'plane_top': lambda c, s: skin_plane(c, s, True), 'plane_low': lambda c, s: skin_plane(c, s, False),
    'pod': skin_pod, 'podface': podface, 'stack': stack, 'pipe': pipe, 'core': core,
    'blade_top': lambda c, s: skin_blade(c, s, True), 'blade_low': lambda c, s: skin_blade(c, s, False),
    'tailblade_top': skin_tailblade, 'tailblade_low': skin_tailblade, 'torn*': lambda c, s: c.torn(),
}
DENSITY = {'blade_top': .5, 'blade_low': .4, 'tailblade_top': .6, 'tailblade_low': .6, 'podface': 1.5, 'pod': .7, 'pipe': .5, 'core': .5, 'stack': .8, 'torn_wing': .55, 'torn_tail': .55,
           'torn_bay': .35, 'torn_end': .35, 'torn_shell': .35, 'torn_deck': .35, 'torn_mast': .5, 'torn_blade': .5, 'torn_root': .5}


def heat(c):
    """Where it burned: worst round the engines and the gearbox, then the wings' breaks and the boom's, least at the nose."""
    x = np.abs(c.x)
    return (.95 * np.exp(-((c.z + .1) / 1.7) ** 2) * step(c.y, -.5, .9) + .55 * np.exp(-((x - WING_CUT) / .5) ** 2) * within(c.z, -1, 2.2)
            + .55 * np.exp(-((c.z - TAIL_CUT) / 1.1) ** 2) + .16 + .15 * step(c.z, -3.6, -2.2) + .10 * np.clip(c.noise(1.1, .7, 87), -1, 1))


# ---------------------------------------------------------------- what a page and the tests need

_nozzle = [1.11, 1.13, -.21]
ATTACH = {
    'units': 'metres in the body frame: +X right wing, +Y up, -Z nose',
    'main_rotor': {'hub': HUB.tolist(), 'axis': [round(float(v), 5) for v in SHAFT], 'turns': 'clockwise from above: a negative angle about the axis', 'revolutionsPerMinute': 240},
    'tail_rotor': {'hub': TAIL_HUB.tolist(), 'axis': [-1, 0, 0], 'turns': 'the blade ahead goes up: a positive angle about the axis', 'revolutionsPerMinute': 1112},
    'nozzle_exit': [_nozzle, [-_nozzle[0], *_nozzle[1:]]],
    'wingtip_lights': [[s * (WING_TIP + .035), round(wing_y(WING_TIP) - .05, 3), round(wing_le(WING_TIP) + .06, 3)] for s in (1, -1)],
    'tail_light': [0, 2.93, round(END - .03, 3)],
    'carried': {before + NAME + '_' + part: before + NAME + '_tail' for before in ('', 'mid_') for part in ('tail_rotor', 'tail_disc')},
    'beacons': [[0, .95, 3.62], [0, -1.05, 1.15]],
    'muzzles': [[0, -.905, -5.99]],
    'fires': [[0, 1.2, -.1], [WING_CUT, round(wing_y(WING_CUT), 3), .45], [-WING_CUT, round(wing_y(WING_CUT), 3), .45], [0, .45, TAIL_CUT]],
}
CHECK = {
    'length': LENGTH, 'span': SPAN, 'tolerance': .015, 'apart': 1.5, 'measure': ['body', 'wing_r', 'wing_l', 'tail'],
    'budget': {'near': 41000, 'middle': 14000, 'far': 1500}, 'draws': {'near': 24, 'middle': 24, 'far': 4},
    'open': ['disc', 'tail_disc'], 'away': ['wing_r', 'wing_l', 'tail', 'canopy', 'rotor', 'blade_a', 'blade_b'],
    # Boxes, low corner then high, where the two sides differ on purpose: the rotor over the body, its drooping blades out to the sides and ahead, its mast, the tail rotor, what is under the nose, the air data boom.
    'oneSided': [[[-9, 1.62, -9], [9, 4.2, 8.7]], [[4, .3, -9], [9, 2, 9]], [[-1, .3, -9], [1, 2, -6.02]], [[-1, 1, -6.1], [1, 2, -5]], [[-.5, 1.3, -.7], [.5, 1.7, .7]], [[-1, .4, 8.7], [-.13, 4.6, 12.8]], [[-.35, 2.2, 10.4], [.35, 2.85, 11.1]],
                 [[.18, -1.05, -5.6], [.55, -.4, -4.4]], [[-.55, -1.05, -5.6], [-.18, -.4, -4.4]], [[.3, .28, -6], [.5, .5, -4.9]], [[-.45, .6, -4], [.45, 1.0, -1.7]]],
}
MIDDLE = (0, .55, 2.0)
OLD = [('hind', (0, 0, -.5)), ('hind_rotor', (0, 2.1, -.5))]
CLOSE = [  # label, (azimuth, elevation, distance, target, field of view)
    ('nose', (150, 6, 5.0, (0, .1, -4.4), 40)), ('cockpits, side', (90, 6, 4.8, (0, .45, -3.8), 40)), ('cockpits from above', (135, 34, 4.2, (0, .8, -3.7), 40)), ('from ahead', (180, 2, 6.5, (0, .45, -4), 40)),
    ('intakes and filters', (150, 16, 3.4, (.1, 1.2, -2.0), 38)), ('rotor head', (60, 20, 3.0, (0, 2.1, 0), 40)), ('exhaust', (62, 8, 3.6, (.8, 1.1, -.2), 40)), ('body side, wing and stores', (112, 4, 6.2, (1, 0, .2), 42)),
    ('chin gun and sight', (155, -14, 2.6, (0, -.7, -5.2), 36)), ('wing from below', (150, -30, 4.6, (2, 0, .4), 42)), ('fin and tail rotor', (-62, 8, 7.0, (0, 1.7, 9.6), 38)), ('boom, from behind', (28, 12, 7.0, (0, .6, 5.6), 40)),
]
BREAKS = [('the wing root and the housing', (62, 14, 5.0, (.6, .6, .4), 46)), ('the boom, from behind', (24, 14, 4.2, (0, .4, 4.2), 46))]

if __name__ == '__main__':
    import sys
    from enemy_pack import main
    main(sys.modules[__name__])
