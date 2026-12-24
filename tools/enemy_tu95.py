"""The Tu-95MS: its shape, its paint and what a page needs to place it.

    python tools/enemy_tu95.py [--draft] [--out assets/enemies]

Built from published dimensions; docs/notes/enemies-sources.md says which figures are published, which follow from
them and which are by eye; the same note gives the ratios taken by eye from photographs. Nothing
here reads another model, a drawing or a picture. The tip of the refuelling probe is at z -24.565, the pod on top of the
fin ends at 24.565, and the wheels are up. Both sides share one chart wherever nothing on it reads as writing, which
doubles the texels on the wing.
"""
import math

import numpy as np

import enemy_shape as shape
from enemy_shape import FLAT, body, box, common, curve, disc, even, join, loft, minus, pieces, tear, tube, wing
from enemy_surface import RED, SOOT, STAIN, YELLOW, lettering, red_star, step, whirl, within

NAME, ATLAS = 'tu95', 2048
LENGTH, BARE, SPAN = 49.13, 47.09, 50.04          # from the probe to the pod on the fin, and from the nose to it
FRONT, BACK = -LENGTH / 2, LENGTH / 2
NOSE = BACK - BARE
GUNS = 23.30                                      # the muzzles stop short of the fin's pod

# ---------------------------------------------------------------- finishes and materials

SKIN = ((.43, .445, .455), .43, .62)
BASE = SKIN
FINISHES = {  # flat finishes for small parts: linear colour, roughness, metalness
    'skin': SKIN, 'dark': ((.020, .021, .022), .7, .1), 'black': ((.004, .004, .005), .95, 0), 'steel': ((.10, .10, .105), .42, .8),
    'spinner': ((.36, .37, .38), .36, .7), 'hub': ((.09, .09, .095), .5, .6), 'pipe': ((.12, .095, .080), .62, .6), 'ember': ((.05, .035, .028), .8, .2),
    'plastic': ((.30, .31, .30), .62, 0), 'pale': ((.60, .61, .58), .5, .02), 'red': ((.5, .02, .015), .3, 0), 'green': ((.01, .32, .06), .3, 0), 'white': ((.7, .7, .66), .25, 0),
    'casing': ((.20, .165, .13), .55, .6), 'hot': ((.075, .060, .050), .6, .5), 'primer': ((.17, .19, .075), .75, .1), 'farglass': ((.020, .027, .031), .12, .1),
}
GLOW = {'red': (1, .035, .02), 'green': (.02, 1, .16), 'white': (1, .93, .78), 'ember': (.115, .022, .005)}
SHEETS = {'colour': [1, 1, 1], 'metallic': 0, 'roughness': 1, 'map': 'tu95_colour', 'normalMap': 'tu95_normal', 'ormMap': 'tu95_orm', 'uvScale': 1}
MATERIALS = {
    'tu95': SHEETS,
    'tu95_lamp': {**SHEETS, 'emissive': [1, 1, 1], 'emissiveMap': 'tu95_glow', 'emissiveIntensity': 4},
    'tu95_disc': {'colour': [1, 1, 1], 'metallic': 0, 'roughness': .8, 'map': 'tu95_propeller', 'transparent': True},
}
BURNT = {'map': 'tu95_scorched', 'ormMap': 'tu95_scorched_orm', 'emissive': [1, 1, 1], 'emissiveMap': 'tu95_scorched_glow', 'emissiveIntensity': 2}
INNER = ('casing', 'hot', 'primer')            # finishes seen only where a part has come away
SCORCHED = {'tu95': BURNT, 'tu95_lamp': {**BURNT, 'emissiveIntensity': 0}, 'tu95_disc': {}}

# ---------------------------------------------------------------- the body

# The front is set out in metres behind the nose: top, foot, half width, the height of the widest place, and how square
# the section is, 1 for an oval. The upper nose falls in one line from the glass to the radome under it, which is the
# foremost thing; both follow one outline, so that where they meet there is only a shallow step.
aft = lambda rows: [(NOSE + r[0], *r[1:]) for r in rows]
HULL = curve([*aft([(.24, -.22, -.60, .40, -.42, .86), (.27, -.18, -.70, .55, -.43, .86), (.32, -.11, -.84, .74, -.43, .86), (.50, .08, -.97, .885, -.42, .86), (.90, .33, -1.10, 1.065, -.38, .86), (1.4, .50, -1.21, 1.20, -.33, .86),
                    (2.1, .63, -1.33, 1.30, -.25, .87), (2.6, .73, -1.38, 1.355, -.20, .89), (3.3, .89, -1.41, 1.41, -.15, .94), (4.2, 1.12, -1.44, 1.44, -.08, .97), (5.1, 1.36, -1.45, 1.45, -.02, 1),
                    (6.0, 1.45, -1.45, 1.45, 0, 1)]),
              (6.5, 1.45, -1.45, 1.45, 0, 1), (10, 1.43, -1.36, 1.39, .035, 1), (13, 1.39, -1.13, 1.22, .13, 1), (15.5, 1.33, -.90, 1.02, .215, 1), (18, 1.22, -.66, .78, .28, .98), (20, 1.08, -.48, .67, .30, .94),
              (21.4, .98, -.40, .61, .29, .92), (21.7, .92, -.36, .57, .28, .92), (21.95, .74, -.20, .44, .27, .92)])
TAIL_CUT, WING_CUT, ENGINE_CUT = 11.6, 9.75, -10.08
RADIUS = lambda z: (HULL(z)[..., 0] - HULL(z)[..., 1]) / 2
CENTRE = lambda z: (HULL(z)[..., 0] + HULL(z)[..., 1]) / 2


def rounded(v, top, foot, w, mid, p):
    """Half a section with its widest place at `mid`, the parts above and below of their own depth."""
    a = v * math.pi
    s, c = np.maximum(np.sin(a), 0), np.cos(a)
    return np.column_stack([w * s ** p, mid + np.where(c > 0, top - mid, mid - foot) * np.sign(c) * np.abs(c) ** p])


def fuselage(z, v, grow=0.):
    top, foot, w, mid, p = HULL(z)
    return rounded(v, top + grow, foot - grow, w + grow, mid, p)


# The flight deck: only the glass and its roof stand out of the body, which has the same height behind them.
CAB_FROM, CAB_TO = NOSE + 3.25, NOSE + 5.95
ROOF = curve(aft([(3.25, .81), (3.35, .92), (3.75, 1.23), (4.05, 1.43), (4.25, 1.51), (4.7, 1.56), (5.3, 1.53), (5.95, 1.38)]))
CAB = curve(aft([(3.25, .62), (3.35, .72), (3.75, .90), (4.05, 1.0), (4.25, 1.05), (4.7, 1.12), (5.3, 1.13), (5.95, 1.02)]))


def cabin(z, v):
    """Leaning sides, a rounded crown, and a foot under the skin."""
    top, w, sill = float(ROOF(z)), float(CAB(z)), .62
    a = np.minimum(v / .85, 1) * math.pi / 2
    x, y = w * np.sin(a) ** .80, sill + (top - sill) * np.cos(a) ** .72
    under = np.clip((v - .85) / .15, 0, 1)
    return np.column_stack([x * (1 - under), np.where(under > 0, .55, y)])


# The radome: as wide as the body, blunt, flat across the bottom, and gone two metres back. SEAM is the height of its upper
# edge, a nearly level line; above it the radome is a flat lid inside the nose.
CHIN_TO = 2.12
CHIN = curve(aft([(0, -.42, -.50, .05, -.46, .80), (.03, -.34, -.63, .27, -.465, .80), (.10, -.25, -.76, .48, -.46, .82), (.25, -.13, -.89, .71, -.445, .85), (.32, -.08, -.93, .78, -.435, .86), (.50, .10, -1.0, .905, -.42, .86),
                  (.90, .35, -1.12, 1.085, -.38, .86), (1.4, .52, -1.23, 1.22, -.33, .86), (CHIN_TO, .65, -1.35, 1.32, -.25, .87)]))
SEAM = curve(aft([(0, -.43), (.10, -.27), (.25, -.15), (.40, -.105), (.90, -.05), (CHIN_TO, .06)]))
LID = .1


def chin(z, v, grow=0.):
    top, foot, w, mid, p = CHIN(z)
    foot, w = foot - grow, w + grow
    seam = min(float(SEAM(z)), top - .004)
    start = math.acos(((seam - mid) / (top - mid)) ** (1 / p))
    a = start + (math.pi - start) * np.clip((v - LID) / (1 - LID), 0, 1)
    s, c = np.maximum(np.sin(a), 0), np.cos(a)
    q = np.where(c > 0, p, .72)
    x, y = w * s ** q, mid + np.where(c > 0, top - mid, mid - foot) * np.sign(c) * np.abs(c) ** q
    return np.column_stack([np.where(v < LID, w * math.sin(start) ** p * v / LID, x), np.where(v < LID, seam, y)])


# The gunner's place and the root of the tailplane: one narrow deck on top of the tapering body.
GUNNER = curve([(14.4, .10, 1.25), (15.2, .34, 1.52), (16.4, .50, 1.72), (18.0, .55, 1.80), (20.6, .55, 1.80), (21.2, .53, 1.76), (21.45, .50, 1.66), (21.8, .45, 1.32), (22.05, .40, 1.02)])


def gunner(z, v):
    w, top = GUNNER(z)
    a = v * math.pi
    return np.column_stack([w * np.sin(a) ** .8, .72 + (top - .72) * np.sign(np.cos(a)) * np.abs(np.cos(a)) ** .75 * np.where(np.cos(a) < 0, .35, 1)])


# ---------------------------------------------------------------- the wing: the published area and span fix its mean chord

INNER_X, OUTER_X = 6.275, 12.30
KINK, ROOT, MID, TIP = INNER_X, 9.0, 7.35, 2.50
LEAD = .74
APEX = -12.50
wing_le = lambda x: APEX + LEAD * np.asarray(x, float)
wing_chord = lambda x: np.interp(x, [0, KINK, SPAN / 2], [ROOT, MID, TIP])
wing_te = lambda x: wing_le(x) + wing_chord(x)
wing_y = lambda x: .42 - .040 * x + .0009 * x * x
wing_thick = lambda x: wing_chord(x) * (.128 - .0016 * x)
FENCES = (8.35, 15.6, 20.2)


def wing_rows(xs):
    rows = []
    for x in xs:
        k = max(0., 1 - max(0., x - 1.42) / 1.0) ** 2
        rows.append((x, float(wing_le(x)) - .35 * k, float(wing_chord(x)) + .55 * k, float(wing_thick(x)) + .14 * k, wing_y(x)))
    for x, share in ((24.80, .965), (24.93, .89), (25.0, .76), (SPAN / 2, .55)):
        c = float(wing_chord(x))
        rows.append((x, float(wing_le(x)) + c * (1 - share) * .55, c * share, float(wing_thick(x)) * share ** 1.5, wing_y(x)))
    return rows


def fence(x, material, coarse=False):
    c, le = float(wing_chord(x)), float(wing_le(x))
    rings = []
    for t, h in ((.012, .01), (.035, .15), (.09, .23), (.28, .25), (.60, .245), (.74, .21), (.79, .01))[::2 if coarse else 1]:
        top = wing_y(x) + float(wing_thick(x)) * float(shape.foil(np.array([t]))[0])
        w = .014
        rings.append([(x - w, top + h, le + t * c), (x + w, top + h, le + t * c), (x + w, wing_y(x), le + t * c), (x - w, wing_y(x), le + t * c), (x - w, top + h, le + t * c)])
    return loft(rings, [(FLAT + 'skin', 0, 4, None)], material, (FLAT + 'skin',) * 2, crease=20)


# ---------------------------------------------------------------- the nacelles: run back from the lip, half width, up, down, rise

AXIS = {'in': -.48, 'out': -.36}
LIPS = {'in': -11.72, 'out': -7.98}
PLANES = {k: (round(v - 1.19, 3), round(v - .49, 3)) for k, v in LIPS.items()}          # the two propellers of each engine
CENTRES = {'in': INNER_X, 'out': OUTER_X}
SWELL = {  # the inner one ends in a blunt bullet that holds the wheels
    'in': curve([(0, .655, .665, .80, 0), (.03, .69, .70, .83, 0), (.12, .72, .73, .86, 0), (.6, .76, .77, .91, 0), (1.6, .785, .80, .94, 0), (3.6, .80, .80, .97, 0), (6.2, .86, .76, 1.02, 0),
                 (9.0, .91, .72, 1.01, -.02), (11.2, .89, .70, .94, -.06), (12.8, .80, .62, .80, -.10), (13.9, .64, .50, .62, -.13), (14.6, .45, .36, .43, -.15), (14.95, .28, .23, .26, -.15), (15.09, .14, .12, .13, -.15), (15.13, .05, .04, .05, -.15)]),
    'out': curve([(0, .655, .665, .80, 0), (.03, .69, .70, .83, 0), (.12, .72, .73, .86, 0), (.6, .755, .765, .91, 0), (1.6, .775, .79, .94, 0), (4.2, .78, .76, .95, 0), (5.9, .70, .58, .86, 0),
                  (7.4, .50, .32, .60, 0), (8.7, .23, .12, .28, 0), (9.4, .03, .02, .06, 0)]),
}
RUN = {'in': 15.13, 'out': 9.4}


def nacelle(which, grow=0.):
    x, lip = CENTRES[which], LIPS[which]

    def section(z, v):
        w, up, down, rise = SWELL[which](z - lip)
        a = v * math.tau
        c = np.cos(a)
        out = np.column_stack([x + (w + grow) * np.sin(a), AXIS[which] + rise + np.where(c > 0, up + grow, down + grow) * c])
        out[v == 1] = out[0]
        return out
    return section


def shear(x0, z0, k):
    return lambda p: p + np.column_stack([(p[:, 2] - z0) * k, np.zeros((len(p), 2))])


def exhausts(which, sides):
    """The two jet pipes, one on each flank just ahead of the wing, turned a little outward: (solids, holes)."""
    x, z = CENTRES[which], LIPS[which] + 2.30
    out, holes = [], []
    for s in (-1, 1):
        f = shear(x, z, s * .12)
        out.append(tube([(z, .10, .14), (z + .25, .17, .24), (z + .7, .215, .315), (z + 1.35, .225, .33), (z + 1.62, .215, .315)][::1 if sides > 8 else 2], FLAT + 'pipe', NAME, x + s * .58, AXIS[which] - .35, sides, caps=(FLAT + 'pipe',) * 2).moved(f))
        holes.append(tube([(z + 1.02, .165, .265), (z + 1.70, .185, .285)], FLAT + 'pipe', NAME, x + s * .58, AXIS[which] - .35, sides, caps=(FLAT + 'ember', FLAT + 'pipe')).moved(f))
    return out, holes


def spinner(which, level):
    """The nose of the propeller: it is the same all the way round, so it stays with the engine and need not turn."""
    a, b = PLANES[which]
    rows = [(a - 1.02, .035), (a - .98, .11), (a - .85, .22), (a - .62, .335), (a - .34, .425), (a - .02, .465), (a + .33, .49), (a + .35, .47), (a + .37, .47), (a + .39, .495), (b + .28, .505), (b + .40, .50), (LIPS[which] + 1.28, .46)]
    rows = rows if level == 0 else [rows[k] for k in (0, 2, 4, 5, 9, 12)] if level == 1 else [rows[k] for k in (0, 5, 12)]
    return tube(rows, FLAT + 'spinner', NAME, CENTRES[which], AXIS[which], (18, 8, 4)[level], caps=(FLAT + 'spinner', FLAT + 'black'), crease=40)


BLADE = 2.80


def blades(which, level, side):
    """Both propellers of one engine at rest. Their pitch is that of cruising flight, coarse at the root."""
    rows, turn = [], curve([(.40, 80), (1.0, 68), (1.6, 58), (2.1, 51), (2.8, 44)])
    for s, c, t in ((.42, .20, .150), (.65, .23, .125), (.90, .36, .080), (1.25, .45, .058), (1.8, .47, .040), (2.45, .42, .025), (2.70, .34, .018), (BLADE, .15, .008)):
        rows.append((s, -.42 * c, c, t, 0))
    if level:
        rows = [rows[k] for k in (0, 3, 7)]
    out = None
    for k, plane in enumerate(PLANES[which]):
        for q in range(4):
            a = math.radians(90 * q + (20 if k else 47))
            hand = 1 if k else -1

            def place(s, across, z, a=a, hand=hand, plane=plane):
                t = math.radians(float(turn(s[0])))
                # Along the chord and across it: round the circle, and aft along the shaft.
                u, w = hand * z * math.cos(t) - across * math.sin(t), z * math.sin(t) + hand * across * math.cos(t)
                return np.stack([side * CENTRES[which] + s * math.cos(a) - u * math.sin(a), AXIS[which] + s * math.sin(a) + u * math.cos(a), plane + w], -1)
            one = wing(rows, ('blade', ''), NAME, (7, 3)[level], place, caps=(FLAT + 'hub',) * 2)
            out = one if out is None else out + one
    return out


def blur(which, level, side):
    out = None
    for plane in PLANES[which] if level < 2 else [sum(PLANES[which]) / 2]:
        one = disc((side * CENTRES[which], AXIS[which], plane), BLADE, (40, 14, 8)[level], 'tu95_disc')
        out = one if out is None else out + one
    return out


# ---------------------------------------------------------------- the tail

FIN_TOP, FIN_FOOT = 8.30, 1.20
fin_chord = lambda y: 7.70 + (3.0 - 7.70) * (y - FIN_FOOT) / (FIN_TOP - FIN_FOOT)
fin_le = lambda y: 16.05 + math.tan(math.radians(40)) * (y - FIN_FOOT) - .25 * fin_chord(y)
fin_te = lambda y: fin_le(y) + fin_chord(y)
# The fillet: a blunt mouth on the spine, a long gentle rise, and a short bend into the leading edge.
FILLET = curve([(1.30, 10.50), (1.62, 10.54), (1.74, 10.75), (2.05, 12.35), (2.35, 13.95), (2.58, 14.95), (2.85, 15.72), (3.20, float(fin_le(3.20)))])
fin_front = lambda y: float(FILLET(y)) if y < 3.20 else float(fin_le(y))
PLANE_HALF = 7.39
plane_y = lambda x: 1.60 + .052 * x
plane_chord = lambda x: 5.0 + (2.10 - 5.0) * x / PLANE_HALF
plane_le = lambda x: 16.36 + math.tan(math.radians(40)) * x - .25 * plane_chord(x)
FIN_POD = [(21.9, .05, .05), (22.25, .14, .16), (22.9, .19, .23), (24.0, .19, .23), (24.40, .15, .19), (24.53, .08, .10), (BACK, .03, .04)]
RADAR = [(20.2, .12, .10), (20.7, .28, .24), (21.3, .34, .30), (22.15, .35, .31), (22.36, .31, .27), (22.42, .20, .17)]


def lamp(centre, radii, finish, sides=10):
    p = shape.Pieces()
    p.ellipsoid('lamp', finish, centre, radii, sides, sides // 2)
    return pieces(p, 'tu95_lamp')


def build(level):
    m = shape.Model()
    n = lambda *counts: counts[level]
    skin = NAME
    # The body and all that grows from it, starboard half.
    stations = even(NOSE + .24, 21.95, n(76, 20, 6), [(NOSE + .24, .35, 9), (NOSE + 2.4, 2.2, 2.), (21.8, .5, 5), (16, 6, .5)])
    hull = body(fuselage, stations, 'body_R', skin, n(22, 8, 4), caps=(FLAT + 'pale', FLAT + 'dark'), straight=True)
    cab = body(cabin, even(CAB_FROM, CAB_TO, n(22, 8, 4), [(CAB_FROM + .5, .5, 1.5)]), 'cabin', skin, np.concatenate([np.linspace(0, .85, n(17, 8, 4)), [1]]), caps=(FLAT + 'skin',) * 2)
    beard = body(lambda z, v: chin(z, v, n(0, .035, .035) * min(1, (z - NOSE) / .5)),       # clear of the body where both have few faces
                  even(NOSE, NOSE + CHIN_TO, n(22, 7, 3), [(NOSE, .25, 5)]), 'radome', skin, np.concatenate([[0], np.linspace(LID, 1, n(25, 8, 4))]), caps=(FLAT + 'pale',) * 2)
    xs = n((.9, 1.42, 1.6, 1.85, 2.1, 2.42, 3.4, 4.6, 5.6, 6.275, 7.2, 8.35, 9.4, 10.6, 12.0, 13.6, 15.6, 17.8, 20.2, 22.4, 24.0, 24.55), (.9, 1.5, 2.42, 6.275, 9.4, 12.8, 18, 24.5), (.9, 6.275, 24.5))
    rows = wing_rows(xs)
    if level:
        rows = rows[:-4] + [rows[-3], rows[-1]] if level == 1 else rows[:-4] + rows[-1:]
    lift = wing(rows, ('wing', ''), skin, n(26, 8, 3), caps=(FLAT + 'skin',) * 2)
    upright = lambda s, a, z: np.stack([a, s, z], -1)
    fin_rows = []
    for y in n((.75, 1.30, 1.62, 1.74, 2.05, 2.35, 2.6, 2.85, 3.2, 4.0, 5.5, 7.0, 7.85, 8.08), (.75, 1.62, 1.74, 2.35, 2.75, 3.2, 8.05), (.75, 1.62, 2.6, 8.2)):
        le = float(fin_front(y))
        fin_rows.append((y, le, fin_te(y) - le, fin_chord(y) * .095 + .10 * max(0, 1 - (y - .75) / 1.0) ** 2, 0))
    for y, share in ((8.20, .95), (8.27, .84), (FIN_TOP, .64)):
        c = fin_chord(y)
        fin_rows.append((y, fin_te(y) - c * share - .02, c * share, c * .10 * share ** 1.6, 0))
    fin = wing(fin_rows if level == 0 else fin_rows[:-3] + fin_rows[-1:], ('fin', ''), skin, n(24, 9, 4), upright, True, caps=(FLAT + 'skin',) * 2)
    tail_rows = [(x, plane_le(x) - .25 * max(0, 1 - (x - .9) / .9) ** 2, plane_chord(x) + .30 * max(0, 1 - (x - .9) / .9) ** 2, plane_chord(x) * .105 + .07 * max(0, 1 - (x - .9) / .9) ** 2, plane_y(x))
                 for x in n((.12, .9, 1.15, 1.4, 1.8, 2.8, 4.2, 5.6, 6.8, 7.12), (.12, 1.1, 1.8, 7.05), (.12, 7.1))]
    tail_rows += [(x, plane_le(x) + plane_chord(x) * (1 - s) * .5, plane_chord(x) * s, plane_chord(x) * .105 * s ** 1.5, plane_y(x)) for x, s in ((7.26, .94), (7.35, .80), (PLANE_HALF, .58))[n(0, 1, 2):]]
    plane = wing(tail_rows, ('plane', ''), skin, n(20, 7, 3), caps=(FLAT + 'skin',) * 2)
    aft = body(gunner, n((14.4, 14.8, 15.2, 15.8, 16.4, 17.6, 19.2, 20.6, 21.2, 21.45, 21.6, 21.8, 22.05), (14.4, 15.2, 16.4, 20.6, 21.45, 22.05), (14.4, 16.4, 21.3, 22.05)), 'gunner', skin, n(18, 7, 3), caps=(FLAT + 'skin', FLAT + 'dark'))
    whole = join(hull, cab, lift, fin, plane, aft) if level == 2 else join(hull, cab, beard, lift, fin, plane, aft)
    # The engines. Each nacelle is one skin with the wing; air goes in round the spinner and through the slot under it.
    for which in ('in', 'out'):
        lip, x = LIPS[which], CENTRES[which]
        zs = even(0, RUN[which], n(30, 8, 3) if which == 'in' else n(24, 7, 3), [(0, .25, 9 if level < 2 else 1)]) + lip
        whole = join(whole, body(nacelle(which), zs, 'nacelle_' + which, skin, n(28, 8, 4), half=False, caps=(FLAT + 'skin',) * 2))
        if level == 2:
            continue
        whole = join(whole, tube([(lip + 1.15, .14, .10), (lip + 1.2, .22, .16), (lip + 1.7, .25, .19), (lip + 2.6, .20, .15), (lip + 3.1, .06, .05)][::n(1, 2)], FLAT + 'skin', skin, x, AXIS[which] - .97, n(14, 6), caps=(FLAT + 'black', FLAT + 'skin')))
        ring = tube([(lip - .1, .635), (lip + .02, .605), (lip + .12, .585), (lip + .5, .595), (lip + 1.2, .62)][::n(1, 2)], FLAT + 'dark', skin, x, AXIS[which], n(28, 10), caps=(FLAT + 'black',) * 2)
        slot = tube([(lip - .1, .36, .095), (lip + .04, .34, .08), (lip + .75, .34, .09)][::n(1, 2)], FLAT + 'dark', skin, x, AXIS[which] - .70, n(20, 6), caps=(FLAT + 'black',) * 2)
        pipes, bores = exhausts(which, n(14, 6))
        whole = minus(join(minus(whole, ring, slot), *pipes), *bores)
    small = shape.Pieces()
    probe = lambda p: (p.rod('probe', 'dark', (0, .57, NOSE + 2.75), (0, .688, -24.12), .15, n(14, 8, 4), end=.085),
                       p.rod('probe tip', 'steel', (0, .687, -24.08), (0, .69, FRONT), .11, n(14, 8, 4), end=.05))
    pod = tube(FIN_POD[::n(1, 2, 3)], FLAT + 'pale', skin, 0, 8.09, n(16, 8, 4), caps=(FLAT + 'pale',) * 2)
    if level == 2:
        probe(small)
        small.rod('gun', 'steel', (0, .32, 21.7), (0, .32, GUNS), .40, 4, end=.06)
        lids = pieces(small, skin)
        whole = whole.whole() + beard.whole() + lids + pod
        for which in ('in', 'out'):
            one = spinner(which, 2)
            whole = whole + one + one.mirrored()
        m.add('all', whole)
        spinning = [blur(w, 2, s) for w in ('in', 'out') for s in (1, -1)]
        m.add('blur', spinning[0] + spinning[1] + spinning[2] + spinning[3], show='spin')
        return m
    if level == 0:
        whole = join(whole, *[fence(x, skin) for x in FENCES])
    else:
        for x in FENCES:
            whole = whole + fence(x, skin, True)

    # Where it breaks: the wing between its engines, the body ahead of the fin, and the inner engines at their firewalls.
    cells = lambda a, b: (a, b) if level == 0 else (max(2, a // 6), max(3, b // 8))
    outer = tear(0, WING_CUT, (-4, -14), (3.5, 16), 28, 'torn_wing', skin, 21, .34, cells(12, 78))
    aft = join(tear(2, TAIL_CUT, (-1.6, -2.6), (2.0, 4.2), 27, 'torn_tail', skin, 22, .40, cells(16, 30)), box((-1.6, -3, 14.0), (9, 10, 26.5), FLAT + 'dark', skin))
    engine = tear(2, ENGINE_CUT, (INNER_X - 1.5, -2.2), (INNER_X + 1.5, 1.6), -14.5, 'torn_engine', skin, 23, .13, cells(16, 20))
    wing_part, rest = common(whole, outer), minus(whole, outer)
    tail_part, rest = common(rest, aft), minus(rest, aft)
    engine_part, body_part = common(rest, engine), minus(rest, engine)

    def bays(a, b):
        lines = [(x, float(wing_le(x)), float(wing_chord(x)), float(wing_thick(x)), wing_y(x)) for x in (a, b)]
        return [wing(lines, ('torn_bay', ''), skin, n(6, 2), inset=.022, part=p, caps=('torn_end',) * 2) for p in (((.05, .19), (.22, .42), (.45, .64), (.68, .90)) if level == 0 else ((.05, .30), (.36, .66)))]
    wing_part = minus(wing_part, *bays(WING_CUT - .5, WING_CUT + 1.1))
    body_part = minus(body_part, *bays(WING_CUT - 1.1, WING_CUT + .5))
    hollow = lambda a, b: body(lambda z, v: fuselage(z, v, -.075), [a, (a + b) / 2, b], 'torn_shell', skin, np.linspace(0, 1, n(17, 7)), caps=('torn_deck',) * 2)
    tail_part = minus(tail_part, hollow(TAIL_CUT - .5, TAIL_CUT + 1.8))
    body_part = minus(body_part, hollow(TAIL_CUT - 1.9, TAIL_CUT + .5))
    bay = lambda a, b: body(nacelle('in', -.05), [a, (a + b) / 2, b], 'torn_pod', skin, n(24, 9), half=False, caps=('torn_wall',) * 2)
    engine_part = minus(engine_part, bay(ENGINE_CUT - .30, ENGINE_CUT + .30))
    body_part = minus(body_part, bay(ENGINE_CUT - .30, ENGINE_CUT + .42))
    core = lambda rows, finish: tube(rows, FLAT + finish, skin, INNER_X, AXIS['in'], n(20, 8), caps=(FLAT + 'hot', FLAT + 'casing'), crease=30)
    # The turbine's casing stands out of the wing; the gearbox behind the propellers has gone with them.
    body_part = body_part + core([(ENGINE_CUT - .22, .40), (ENGINE_CUT - .02, .43), (ENGINE_CUT, .52), (ENGINE_CUT + .12, .52), (ENGINE_CUT + .14, .46), (ENGINE_CUT + .55, .47)], 'casing')
    engine_part = engine_part + core([(ENGINE_CUT - .5, .50), (ENGINE_CUT - .10, .47), (ENGINE_CUT - .06, .36), (ENGINE_CUT + .10, .30)], 'casing')
    # Torn stringers and spar booms that did not break where the skin did.
    r, bones = np.random.RandomState(5), {'body': shape.Pieces(), 'tail': shape.Pieces(), 'wing': shape.Pieces(), 'root': shape.Pieces()}
    for k in range(n(13, 4)):
        a = math.pi * (k + .5) / n(13, 4)
        for part, s in (('body', 1), ('tail', -1)):
            z0, z1 = TAIL_CUT - s * 1.95, TAIL_CUT + s * r.uniform(-.2, .5)
            q = float(RADIUS(TAIL_CUT)) - .115
            bend = r.uniform(-.30, .16)
            bones[part].rod('stringer', 'primer', (q * math.sin(a), float(CENTRE(TAIL_CUT)) + q * math.cos(a), z0), ((q + bend) * math.sin(a), float(CENTRE(TAIL_CUT)) + (q + bend) * math.cos(a), z1), .028, n(5, 3), end=.014)
    for t in (.205, .435, .66) if level == 0 else ():
        for part, s in (('root', 1), ('wing', -1)):
            x0, x1 = WING_CUT - s * .9, WING_CUT + s * r.uniform(.1, .75)
            for up in (-1, 1):
                h = up * (float(wing_thick(WING_CUT)) * float(shape.foil(np.array([t]))[0]) - .085)
                at = lambda x, k: (x, wing_y(WING_CUT) + h * k, float(wing_le(x)) + t * float(wing_chord(x)))
                bones[part].rod('boom', 'casing', at(x0, 1), at(x1, r.uniform(.75, 1)), .045, n(6, 4), end=.03)
    body_part, tail_part = body_part + pieces(bones['body'], skin), tail_part + pieces(bones['tail'], skin)
    if level == 0:
        body_part, wing_part = body_part + pieces(bones['root'], skin), wing_part + pieces(bones['wing'], skin)

    # Loose things: spinners, lamps, aerials, the probe, the guns.
    engine_part, wing_part = engine_part + spinner('in', level), wing_part + spinner('out', level)
    front, tail = body_part.whole(), tail_part.whole()
    p = small
    probe(p)
    if level == 0:
        for s in (-1, 1):
            p.ellipsoid('nose blister', 'pale', (s * .77, .28, NOSE + 1.30), (.13, .11, .24), 12, 6)
            p.rod('pitot mast', 'skin', (s * 1.25, .30, NOSE + 5.0), (s * 1.60, .28, NOSE + 4.85), .035, 8)
            p.rod('pitot', 'steel', (s * 1.60, .28, NOSE + 4.98), (s * 1.60, .28, NOSE + 4.25), .024, 8, end=.014)
            p.ellipsoid('blister', 'plastic', (s * 1.34, .55, NOSE + 10.9), (.12, .10, .42), 12, 6)
            p.ellipsoid('blister', 'plastic', (s * 1.40, -.05, NOSE + 11.0), (.13, .11, .34), 12, 6)
            p.ellipsoid('blister', 'plastic', (s * 1.36, .30, 8.5), (.22, .22, .42), 12, 6)
            p.rod('conduit', 'skin', (s * 1.345, -.44, NOSE + 3.5), (s * 1.375, -.44, NOSE + 10.9), .075, 8)
            p.rod('conduit', 'skin', (s * 1.345, -.52, 1.5), (s * 1.335, -.48, 8.6), .06, 8)
        # A narrow raised box along the spine ahead of the wing.
        p.loft('spine box', 'skin', [[(-w, 1.36, z), (w, 1.36, z), (w * .8, top, z), (-w * .8, top, z)] for z, w, top in ((-13.4, .34, 1.66), (-8.9, .34, 1.60), (-8.7, .32, 1.52))], smooth=False)
        for z, h in ((-16.55, .42), (-5.2, .34), (3.0, .46)):
            p.loft('blade aerial', 'plastic', [[(-.018, 1.40, z - .24), (.018, 1.40, z - .24), (.018, 1.40, z + .26), (-.018, 1.40, z + .26)], [(-.010, 1.44 + h, z + .10), (.010, 1.44 + h, z + .10), (.010, 1.44 + h, z + .30), (-.010, 1.44 + h, z + .30)]], smooth=False)
        for z, h in ((NOSE + 2.9, .34), (-10.0, .30), (5.2, .40)):
            p.loft('blade aerial', 'plastic', [[(-.018, -1.34, z - .22), (.018, -1.34, z - .22), (.018, -1.34, z + .24), (-.018, -1.34, z + .24)], [(-.010, -1.42 - h, z + .10), (.010, -1.42 - h, z + .10), (.010, -1.42 - h, z + .28), (-.010, -1.42 - h, z + .28)]], smooth=False)
        p.ellipsoid('sextant', 'farglass', (0, 1.44, -14.0), (.20, .16, .22), 14, 8)
        p.ellipsoid('belly fairing', 'plastic', (0, -1.38, -12.6), (.42, .20, .9), 16, 8)
    front = front + pieces(p, skin) + lamp((0, 1.47, -6.4), (.09, .10, .13), 'red', n(12, 6)) + lamp((0, -1.47, -1.6), (.09, .10, .13), 'red', n(12, 6))
    p = shape.Pieces()
    if level == 0:
        p.ellipsoid('belly radar', 'plastic', (0, -.47, 21.1), (.26, .20, .55), 14, 7)
        p.loft('belly aerial', 'plastic', [[(-.03, -.66, 16.7), (.03, -.66, 16.7), (.03, -.66, 17.3), (-.03, -.66, 17.3)], [(-.02, -1.12, 17.0), (.02, -1.12, 17.0), (.02, -1.12, 17.3), (-.02, -1.12, 17.3)]], smooth=False)
        for s in (-1, 1):
            p.ellipsoid('tail pod', 'pale', (s * .66, -.12, 21.2), (.15, .15, .50), 12, 7)
    for s in (-1, 1):
        p.rod('gun sleeve', 'dark', (s * .155, .32, 22.3), (s * .155, .32, 22.78), .085, n(12, 6), end=.07)
        for y in (.285, .355):
            p.rod('barrel', 'steel', (s * .155, y, 22.7), (s * .155, y, GUNS), .028, n(8, 4))
    radar = tube(RADAR[::n(1, 2)], FLAT + 'pale', skin, 0, 1.98, n(18, 8), caps=(FLAT + 'pale',) * 2)
    turret = tube([(21.5, .50, .58), (21.8, .545, .625), (22.2, .54, .62), (22.42, .47, .54), (22.56, .33, .38), (22.63, .14, .16)][::n(1, 2)], FLAT + 'skin', skin, 0, .30, n(22, 8), caps=(FLAT + 'skin', FLAT + 'dark'))
    tail = tail + pieces(p, skin) + turret + radar + pod + lamp((0, 7.60, float(fin_te(7.60)) + .01), (.03, .07, .06), 'white', n(10, 6))
    at = lambda x, t: (x, wing_y(x), float(wing_le(x)) + t * float(wing_chord(x)))
    tip = at(24.97, .30)
    right = wing_part + lamp(tip, (.045, .040, .16), 'green', n(12, 6))
    left = wing_part.mirrored() + lamp((-tip[0],) + tip[1:], (.045, .040, .16), 'red', n(12, 6))

    still = lambda q: {'point': q, 'axis': [0, 0, 1], 'range': [0, 0]}
    hinge = at(WING_CUT, .33)
    m.add('body', front)
    m.add('wing_r', right, still(hinge), {'away': [.82, .46, .34]})
    m.add('wing_l', left, still((-hinge[0],) + hinge[1:]), {'away': [-.82, .46, .34]})
    m.add('tail', tail, {'point': (0, 1.0, TAIL_CUT + .2), 'axis': [1, 0, 0], 'range': [0, 0]}, {'away': [0, .10, 1]})
    for s, side in ((1, 'r'), (-1, 'l')):
        m.add('engine_' + side, engine_part if s > 0 else engine_part.mirrored(), still((s * INNER_X, AXIS['in'] + .5, ENGINE_CUT - .1)), {'away': [s * .12, -.93, -.35]})
    for s, side in ((1, 'r'), (-1, 'l')):
        for which, tag in (('in', 'i'), ('out', 'o')):
            hub = {'point': (s * CENTRES[which], AXIS[which], sum(PLANES[which]) / 2), 'axis': [0, 0, 1], 'range': [0, 0]}
            m.add(f'prop_{side}{tag}', blades(which, level, s), hub, show='still')
            m.add(f'blur_{side}{tag}', blur(which, level, s), hub, show='spin')
    return m


# ---------------------------------------------------------------- paint

GLASS = [.013, .018, .021]
PALE = [.60, .61, .58]


def pane(c, a, a0, a1, b, b0, b1, where=True, r=.05, bar=.035):
    """A window: dark glass that shines, in a dull metal frame."""
    ka, kb = c.slope(a), c.slope(b)
    u, v = (np.abs(a - (a0 + a1) / 2) - (a1 - a0) / 2) / ka + r, (np.abs(b - (b0 + b1) / 2) - (b1 - b0) / 2) / kb + r
    d = np.hypot(np.maximum(u, 0), np.maximum(v, 0)) + np.minimum(np.maximum(u, v), 0) - r
    d = np.where(where & within(a, a0 - .3, a1 + .3) & within(b, b0 - .3, b1 + .3), d, 9.)
    frame = np.clip(.5 + (bar - d) * c.scale, 0, 1)
    c.coat([.20, .205, .205], frame * .75, .5, .5)
    c.height += frame * .0025
    glass = np.clip(.5 - d * c.scale, 0, 1)
    c.coat(GLASS, glass, .07, .0)
    c.height -= glass * .006


FRAMES = (-20.35, -19.0, -17.4, -15.7, -14.2, -12.8, -11.3, -9.5, -7.4, -5.2, -2.9, -.6, 1.7, 4.0, 6.3, 8.4, 10.1, TAIL_CUT, 13.2, 14.9, 16.7, 18.5, 20.0, 21.2)


def number(c, s, text, centre, height):
    c.stamp(lettering(text, 200, 9), centre, (0, 1, 0), (s, 0, 0), height, RED, .92, rough=.55, metal=0)


def skin_body(c, s):
    z, y, g = c.z, c.y, c.across
    d = z - NOSE
    rise = np.asarray(CENTRE(z.ravel()), np.float32).reshape(z.shape)
    h = (y - rise) / np.asarray(RADIUS(z.ravel()), np.float32).reshape(z.shape)            # -1 at the keel, 1 at the spine
    c.patches(z, np.array(FRAMES), h, np.array([-.80, -.32, .22, .72]), .11, .9)
    for v in FRAMES:
        c.joint(z, v, along=g, depth=.9)
    for a, b in zip(FRAMES, FRAMES[1:]):
        for k in (1 / 3, 2 / 3):
            c.rivets(c.away(z, a + (b - a) * k), g)
    for v in (-.80, -.32, .22, .72):
        c.joint(h, v, d > 2.1, along=z, depth=.8, both=False)
    for v in (-.58, -.05, .48, .92):
        c.rivets(c.away(h, v), z, d > 3)
    c.joint(z, TAIL_CUT, depth=1.5)
    c.cut(c.away(d, .86), y > -.1, depth=1.3)
    # Nose wheel doors, the long weapon bay, hatches and access panels.
    c.door(d, 5.7, 8.9, c.across, 4.02, 9, r=.08, tone=-.05, depth=1.8)
    c.cut(c.away(d, 7.0), h < -.93, depth=1.4)
    c.door(z, -2.4, 5.6, c.across, 3.62, 9, r=.10, tone=-.045, depth=2.0)
    for v in (.2, 2.9):
        c.cut(c.away(z, v), h < -.80, depth=1.2)
    c.door(z, -14.0, -13.1, h, -.62, -.10, r=.08, tone=.06, depth=1.3)
    c.door(z, -12.6, -11.9, h, -.55, -.18, r=.06, tone=-.07)
    c.door(z, 4.4, 5.2, h, -.58, -.12, r=.06, tone=.05)
    c.door(z, 9.0, 9.7, h, -.66, -.38, r=.05, tone=-.08)
    c.door(z, 14.0, 15.0, h, -.90, -.45, r=.08, tone=.05)
    c.door(z, 17.3, 17.9, h, -.35, .05, r=.05, tone=-.06)
    c.vent(z, 12.6, 13.1, h, .28, .46, 5)
    c.vent(z, 6.2, 6.7, h, .02, .20, 5)
    for v in (-10.7, -5.4, 5.9):
        c.hole(np.hypot(z - v, y + .92), .035)
        c.source = np.maximum(c.source, 1.6 * (np.hypot(z - v, y + .92) < .05))
    # The gunner's side windows and the escape hatch under him.
    pane(c, z, 18.95, 19.35, y, .16, .62, r=.14)
    c.door(z, 17.4, 18.3, h, -.80, -.30, r=.10, tone=-.05, depth=1.4)
    # Two small windows behind the flight deck.
    for v in (6.15, 8.55):
        pane(c, d, v - .16, v + .16, y, .66, 1.0, r=.06, bar=.03)
    # The engines' soot washes the flanks behind the wing, and oil and dirt the belly.
    c.coat(SOOT, step(z, -3.5, 1) * np.exp(-((h + .45) / .55) ** 2) * np.clip(.13 + .13 * c.noise(6, .5, 50), 0, .5), .8, .15)
    c.coat(STAIN, step(-h, .55, .95) * step(z, -16, -11) * np.clip(.20 + .18 * c.noise(9, .6, 52), 0, .55), .8, .2)
    # Boots on the spine.
    c.rough += .10 * step(h, .93, .99) * np.clip(.6 + .6 * c.noise(4, 3, 53), 0, 1.4)
    red = [.40, .035, .03]
    for v in (PLANES['in'][0], PLANES['in'][1]):               # keep clear of the propellers
        c.coat(red, (np.abs(z - v) < .055) * within(h, -.72, .30) * .85, .55, .0)
    number(c, s, '204', (s * 1.4, .02, NOSE + 7.35), .78)
    c.wear(1.25)
    # Dull black ahead of the glass and under the probe; then the upper nose in grey paint, with a small pale panel over the aerial.
    c.coat([.016, .018, .019], step(.34 + .16 * d - np.abs(c.x), 0, .03) * within(d, 1.95, 4.4) * step(y, .45, .5) * .93, .7, .05)
    c.coat([.19, .20, .21], step(1.97 - d, 0, .03) * step(y, -.30, -.25) * .9, .5, .15)
    c.coat(PALE, step(.56 - np.abs(c.x), 0, .03) * step(d, .42, .45) * step(1.92 - d, 0, .03) * step(y, -.05, .0) * .95, .5, .02)


def skin_cabin(c, s):
    d, y, x = c.z - NOSE, c.y, np.abs(c.x)
    c.joint(d, 5.35, along=c.across, depth=.8, both=False)
    c.coat([.016, .018, .019], step(3.44 - d, 0, .03) * .9, .7, .05)
    # Two panes across the front, one at each corner, two down the side, and a row of small ones over them.
    pane(c, x, .035, .50, d, 3.47, 3.88, (y > .95) & (x < .60), r=.035)
    pane(c, d, 3.66, 4.12, y, 1.0, 1.27, x > .56, r=.05)
    pane(c, d, 4.24, 4.60, y, .96, 1.30, x > .56, r=.05)
    pane(c, d, 4.74, 5.10, y, .94, 1.27, x > .56, r=.05)
    pane(c, x, .06, .32, d, 4.0, 4.26, (y > 1.30) & (x < .40), r=.05, bar=.028)
    pane(c, x, .42, .68, d, 4.06, 4.34, (y > 1.30) & (x > .36), r=.05, bar=.028)
    c.wear(1.)


def radome(c, s):
    c.noise = c.burn                      # by place: the chart is squeezed where the nose turns under
    c.coat(PALE, np.ones(c.mask.shape), .5, .02)
    d = c.z - NOSE
    c.cut(c.away(d, CHIN_TO - .06), depth=1.3)
    c.colour *= 1 - .08 * (step(1.5 - d, 0, 1.2) * np.clip(.6 + .5 * c.noise(12, 12, 51), 0, 1.3))[..., None]    # worn by rain
    c.rough += .12 * step(1.5 - d, 0, 1.2)
    c.coat(STAIN, np.clip(.02 + .03 * c.noise(1.4, .5, 59), 0, .12), .6, .02)
    # Moulded, not riveted to frames, so it takes the grime and none of the ripple.
    smooth = c.height.copy()
    c.wear(flow=False)
    c.height = smooth


def skin_gunner(c, s):
    z, y, x = c.z, c.y, np.abs(c.x)
    c.joint(z, 20.0, along=c.across, depth=.9, both=False)
    pane(c, z, 20.30, 20.85, y, 1.30, 1.58, x > .3, r=.06)
    pane(c, z, 21.02, 21.38, y, 1.22, 1.58, x > .3, r=.06)
    pane(c, z, 21.50, 21.86, x, .04, .36, y > 1.1, r=.04)
    c.coat(SOOT, step(z, 21.3, 22.2) * .35, .8, .2)
    c.wear(1.)


def skin_wing(c, s, upper):
    z, x = c.z, np.abs(c.x)
    share = (z - APEX - LEAD * x) / np.interp(x, [0, KINK, SPAN / 2], [ROOT, MID, TIP]).astype(np.float32)
    ribs = np.array([2.6, 4.4, 8.1, WING_CUT, 11.3, 14.4, 16.4, 18.5, 20.6, 22.8])
    c.patches(share, np.array([.12, .30, .46, .62, .74]), x, ribs, .075, .8)
    for v, k in ((.115, 1.), (.30, .7), (.46, .6), (.62, .9)):
        c.joint(share, v, x > 1.6, along=x, depth=k)
    for v in (.205, .38, .54):
        c.rivets(c.away(share, v), x)
    for v in ribs:
        c.joint(x, v, (share > .02) & (share < .735), along=z, depth=.8)
    for v in np.arange(2.0, 24.6, .62):
        c.rivets(c.away(x, v), z, (share < .735) & (share > .115))
    # Flaps in two lengths each side of the gear fairing, then three lengths of aileron.
    hinge = .745
    c.cut(c.away(share, hinge), within(x, 1.75, 24.2), width=.020, depth=2.4, dirt=1.6)
    for v in (1.75, 5.30, 7.25, 11.95, 13.65, 17.3, 20.8, 24.2):
        c.cut(c.away(x, v), share > hinge, width=.016, depth=2.2, dirt=.5)
    c.colour *= 1 - .055 * ((share > hinge) & within(x, 1.75, 13.65))[..., None]
    c.rough += .06 * ((share > hinge) & (x > 13.65))
    c.cut(c.away(share, .925), within(x, 14.2, 17.0), width=.012, depth=1.3)
    # The leading edge is warmed against ice: a cleaner strip, pitted at the front.
    edge = step(.030 - share, 0, .02)
    c.rough += .16 * edge * np.clip(.7 + .5 * c.noise(14, 14, 55), 0, 1.4) - .05 * (share < .115)
    c.colour *= 1 - .10 * edge[..., None]
    if upper:
        for v in (3.4, 9.0, 15.2, 19.4):
            c.door(share, .34, .43, x, v - .28, v + .28, r=.08, tone=.05)
            c.hole(np.hypot((share - .52) * 6, x - v), .06)
        walk = step(4.4 - x, 0, .8) * step(share, .14, .25)
        c.rough += .11 * walk * np.clip(.6 + .6 * c.noise(4, 4, 53), 0, 1.5)
        c.colour *= 1 - .08 * walk[..., None]
        for v in FENCES:
            c.coat(STAIN, np.exp(-((x - v) / .06) ** 2) * within(share, .02, .82) * .35, .75, .3)
        red_star(c, (18.9, 0, float(wing_le(18.9) + .42 * wing_chord(18.9))), (0, 0, -1), (0, 1, 0), 2.0, 2.)
    else:
        for v in (3.2, 4.0, 8.9, 10.5, 15.4, 17.4, 19.6):
            c.door(share, .33, .44, x, v - .24, v + .24, r=.14, tone=-.05)
        red_star(c, (18.9, 0, float(wing_le(18.9) + .42 * wing_chord(18.9))), (0, 0, -1), (0, -1, 0), 2.0, 2.)
    # Kerosene smoke: a black band behind each jet pipe, worst underneath.
    for which in ('in', 'out'):
        for side in (-1, 1):
            at, start = CENTRES[which] + side * .86, LIPS[which] + 3.9
            if upper:                          # only a thin grey film finds its way over the top
                c.coat(SOOT, np.exp(-((x - at) / .5) ** 2) * step(share, .25, .75) * np.clip(.20 + .05 * c.noise(5, .6, 57), 0, .4), .75, .2)
            else:
                c.soot(x - at, .34, start + .2, 5.5, .80)
    c.coat(STAIN, np.exp(-((x - INNER_X) / 1.8) ** 2) * step(share, .2, .6) * np.clip(.15 + .16 * c.noise(7, .6, 54), 0, .5), .8, .2)
    c.wear(1.15)


def skin_nacelle(which):
    lip, x0 = LIPS[which], CENTRES[which]

    def f(c, s):
        z, y, g = c.z, c.y - AXIS[which], c.across
        d = z - lip
        side = c.x - x0
        lines = (.62, 1.64, 2.7, 3.9, 5.4) + ((7.0, 8.6, 10.3, 12.0, 13.6) if which == 'in' else (6.8,))
        c.patches(d, np.array(lines), y, np.array([-.75, -.1, .5]), .12, .9)
        for v in lines:
            c.joint(d, v, along=g, depth=1.)
        c.joint(d, .13, depth=.9)
        for v in (-.02, .62, -.74):
            c.joint(y, v, d > .62, along=z, depth=1.)
        # Cowling doors with their latches.
        for a, b in ((.72, 1.56), (1.74, 2.6)):
            for v in (.06, .54):
                for q in np.linspace(a + .1, b - .1, 4):
                    c.door(d, q - .05, q + .05, y, v - .022, v + .022, r=.01, tone=-.25, fasteners=False)
        c.vent(d, 1.74, 2.10, y, -.66, -.46, 4)
        c.door(d, .8, 1.3, y, -.60, -.25, r=.06, tone=.07)
        if which == 'in':                      # the wheels' doors
            low = y < -.2
            c.cut(c.away(side, 0), low & within(d, 5.4, 12.0), width=.016, depth=2.2, dirt=1.2)
            c.cut(c.away(y, -.50), within(d, 5.4, 12.0), width=.016, depth=2., dirt=1.)
            c.cut(c.away(d, 8.6), y < -.50, width=.016, depth=2.)
        lipped = step(.13 - d, 0, .02)
        c.coat([.20, .20, .205], lipped * .7, .38, .8)
        # Behind each pipe the flank is burnt brown, then black.
        c.blend([.17, .11, .07], np.exp(-((y + .37) / .5) ** 2) * step(d, 2.2, 3.2) * step(-d, -5.2, -3.9) * .5)
        wide = .33 * (1 + .25 * np.clip(d - 3.7, 0, 9))
        trail = np.exp(-((y + .37) / wide) ** 2) * step(d, 3.2, 4.7) * np.exp(-np.maximum(d - 4.2, 0) / (4.2 if which == 'in' else 3.0))
        c.coat(SOOT, trail * np.clip(.86 + .14 * c.noise(8, 1.2, 31), 0, .95), .82, .1)
        c.coat(STAIN, step(-y, .5, 1.) * step(d, .4, 2.) * np.clip(.26 + .22 * c.noise(9, .7, 58), 0, .65), .75, .2)
        for q in (1.2, 2.2):
            c.source = np.maximum(c.source, 2.4 * (np.hypot(d - q, side) < .05) * (y < 0))
        c.wear(1.5)
    return f


def skin_fin(c, s):
    z, y = c.z, c.y
    share = (z - np.asarray(fin_le(y))) / fin_chord(y)
    c.patches(share, np.array([.12, .32, .52]), y, np.array([2.2, 3.4, 4.7, 6.0, 7.2]), .10, .8)
    for v, k in ((.10, .9), (.32, .6), (.52, .6)):
        c.joint(share, v, y > 2.2, along=y, depth=k)
    for v in (2.2, 3.4, 4.7, 6.0, 7.2):
        c.joint(y, v, share < .66, along=z, depth=.8, both=False)
    for v in np.arange(1.6, 8.0, .42):
        c.rivets(c.away(y, v), z, share < .66)
    c.cut(c.away(share, .675), within(y, 2.05, 7.70), width=.020, depth=2.3, dirt=1.2)
    for v in (2.05, 4.9, 7.70):
        c.cut(c.away(y, v), share > .675, width=.016, depth=2., dirt=.4)
    c.cut(c.away(share, .90), within(y, 2.3, 4.4), width=.012, depth=1.2)
    c.coat(PALE, step(y, 7.72, 7.74) * .95, .6, .02)
    # The small engine that starts the big ones breathes through the fillet.
    c.door(z, 14.1, 15.2, y, 1.72, 2.22, r=.08, tone=-.06, depth=1.3)
    c.vent(z, 14.25, 14.8, y, 1.82, 2.09, 6)
    edge = step(.028 - share, 0, .02)
    c.rough += .14 * edge
    c.colour *= 1 - .09 * edge[..., None]
    red_star(c, (0, 5.35, float(fin_le(5.35) + .40 * fin_chord(5.35))), (0, 1, 0), (1, 0, 0), 1.75, 1.)
    c.wear(1.1)


def skin_plane(c, s, upper):
    z, x = c.z, np.abs(c.x)
    share = (z - np.asarray(plane_le(x))) / plane_chord(x)
    c.patches(share, np.array([.12, .36, .56]), x, np.array([2.0, 3.6, 5.2, 6.5]), .10, .8)
    for v in (.11, .36, .56):
        c.joint(share, v, along=x, depth=.7)
    for v in (2.0, 3.6, 5.2, 6.5):
        c.joint(x, v, share < .68, along=z, depth=.7, both=False)
    for v in np.arange(1.4, 7.1, .45):
        c.rivets(c.away(x, v), z, share < .68)
    c.cut(c.away(share, .69), x > 1.25, width=.018, depth=2.3, dirt=1.2)
    for v in (1.25, 4.4, 7.05):
        c.cut(c.away(x, v), share > .69, width=.015, depth=2., dirt=.3)
    c.cut(c.away(share, .90), within(x, 1.8, 3.6), width=.011, depth=1.2)
    c.rough += .14 * step(.03 - share, 0, .02)
    c.wear(1.1)


def blade(c, s):
    r = c.across
    c.coat([.050, .052, .055], np.ones(c.mask.shape), .45, .35)
    c.coat(YELLOW, step(r, 2.60, 2.615), .55, 0)
    c.coat([.24, .24, .245], step(.10 - (c.run + .42 * .45) / .45, 0, .06) * within(r, .9, 2.60) * .8, .35, .8)       # the worn front edge
    c.coat([.16, .16, .165], step(.74 - r, 0, .02), .45, .7)
    c.rough += .05 * c.noise(8, 8, 60)


def pictures():
    """The propellers at speed, one picture for all of them: four blades passing, their yellow tips drawn into a faint ring."""
    return {'propeller': whirl(4, .085, .17, .15, [.040, .042, .045], hub=.19, tip=YELLOW * .35)}


def torn(c, s):
    c.torn()
    # On so large an aircraft the embers gather in places, with cold black between.
    c.glow *= np.clip(c.burn(1.1, 1.1, 61) * .9 + .25, .04, 1)[..., None]


PAINT = {
    'body': skin_body, 'cabin': skin_cabin, 'radome': radome, 'gunner': skin_gunner, 'wing_top': lambda c, s: skin_wing(c, s, True), 'wing_low': lambda c, s: skin_wing(c, s, False),
    'nacelle_in': skin_nacelle('in'), 'nacelle_out': skin_nacelle('out'), 'fin': skin_fin, 'plane_top': lambda c, s: skin_plane(c, s, True), 'plane_low': lambda c, s: skin_plane(c, s, False),
    'blade*': blade, 'torn*': torn,
}
DENSITY = {'cabin': 2.2, 'gunner': 2., 'radome': 1.2, 'nacelle_in': 1.4, 'nacelle_out': 1.4, 'blade': 1.4, 'fin': 1.15, 'torn_wing': .7, 'torn_tail': .8, 'torn_engine': .9, 'torn_bay': .8, 'torn_end': .9,
           'torn_shell': .9, 'torn_deck': 1.3, 'torn_pod': 1., 'torn_wall': 1.2}


def heat(c):
    """Where it burned: the inner engines and the wing behind them, then the breaks, least at the nose."""
    x = np.abs(c.x)
    engine = np.exp(-((x - INNER_X) / 2.3) ** 2) * step(c.z, -11.3, -9.3)
    outer = np.exp(-((x - OUTER_X) / 1.6) ** 2) * step(c.z, -7., -4.4)
    return (.34 + .95 * engine + .55 * outer + .62 * np.exp(-((x - WING_CUT) / 1.1) ** 2) + .70 * np.exp(-((c.z - TAIL_CUT) / 1.7) ** 2) * (x < 3)
            + .35 * np.exp(-((c.z + 3.5) / 5.) ** 2) * (x < 2.5) + .12 * np.clip(c.burn(.45, .25, 87), -1, 1))


# ---------------------------------------------------------------- what a page and the tests need

_wing = lambda x, t: [round(float(v), 3) for v in (x, wing_y(x), wing_le(x) + t * wing_chord(x))]
_both = lambda p: [p, [-p[0], p[1], p[2]]]
_carried = {f'prop_{s}{t}': (f'engine_{s}' if t == 'i' else f'wing_{s}') for s in 'rl' for t in 'io'}
_carried.update({k.replace('prop', 'blur'): v for k, v in list(_carried.items())})
ATTACH = {
    'units': 'metres in the body frame: +X right wing, +Y up, -Z nose',
    'propellers': [{'part': f'{s}{t}', 'centre': [round(d * CENTRES[w], 3), AXIS[w], round(sum(PLANES[w]) / 2, 3)], 'planes': list(PLANES[w]), 'radius': BLADE, 'rpm': 736} for s, d in (('r', 1), ('l', -1)) for t, w in (('i', 'in'), ('o', 'out'))],
    'viewing': {'hit': 80, 'far': 1400},
    # A propeller goes wherever the part its engine is on goes.
    'carried': {before + NAME + '_' + k: before + NAME + '_' + v for before in ('', 'mid_') for k, v in _carried.items()},
    'exhausts': [p for w in ('in', 'out') for k in (-1, 1) for p in _both([round(CENTRES[w] + k * .80, 3), round(AXIS[w] - .35, 3), round(LIPS[w] + 3.95, 3)])],
    'wingtip_lights': _both(_wing(25.0, .30)), 'tail_light': [0, 7.6, round(float(fin_te(7.6)) + .05, 3)], 'beacons': [[0, 1.55, -6.4], [0, -1.55, -1.6]],
    'muzzles': [[.155, .32, GUNS], [-.155, .32, GUNS]], 'probe': [0, .69, round(FRONT, 3)],
    'fires': [*_both([INNER_X, AXIS['in'], round(ENGINE_CUT, 3)]), *_both(_wing(WING_CUT, .40)), [0, .1, TAIL_CUT]],
}
_discs = [[[sign * CENTRES[w] - 2.85 if sign > 0 else -CENTRES[w] - 2.85, AXIS[w] - 2.85, PLANES[w][0] - .30], [sign * CENTRES[w] + 2.85, AXIS[w] + 2.85, PLANES[w][1] + .30]] for w in ('in', 'out') for sign in (1, -1)]
CHECK = {
    'length': LENGTH, 'span': SPAN, 'tolerance': .03, 'apart': 3.6,
    'budget': {'near': 60000, 'middle': 13000, 'far': 1500}, 'draws': {'near': 20, 'middle': 20, 'far': 2},
    'memory': {'desktop': 54, 'phone': 16, 'burnt': 10},
    # The published length leaves out the probe: the size again without what lies in this box.
    'also': [{'what': 'length without the probe', 'axis': 2, 'size': BARE, 'without': [[[-.2, .3, -26], [.2, 1.1, -22.6]]]}],
    'open': ['blur', 'blur_ri', 'blur_ro', 'blur_li', 'blur_lo'], 'away': ['wing_r', 'wing_l', 'tail', 'engine_r', 'engine_l'],
    'oneSided': _discs,          # the blades turn the same way on both wings, so the two sides are not mirror images there
}
MIDDLE = (0, .9, .5)
OLD = [('tu95', (0, 0, 0))] + [('bear_prop', (s * x, .2, z + k * .35)) for x, z in ((7, -8.5), (14, -4)) for s in (1, -1) for k in (1, -1)]
CLOSE = [  # label, (azimuth, elevation, distance, target, field of view)
    ('nose', (140, 8, 12, (0, 0, -20.2), 34)), ('nose from ahead', (180, 2, 10, (0, 0, -20.4), 30)), ('flight deck', (125, 20, 7, (0, 1.0, -18.6), 32)), ('engine from ahead', (160, 4, 11, (6.3, -.4, -11.6), 36)),
    ('jet pipe', (62, -14, 4.6, (7.1, -.7, -8.2), 44)), ('wing, upper', (30, 42, 24, (12, 0, -2.2), 42)), ('wing, lower', (150, -40, 24, (12, -.1, -2.2), 42)), ('fin and tailplane', (55, 14, 21, (0, 3.6, 18.5), 40)),
    ('guns', (30, 10, 7, (0, .9, 21.4), 34)), ('body and number', (90, 2, 15, (0, .1, -16), 40)), ('propellers', (215, 6, 13, (-6.3, -.5, -12.4), 38)), ('gear fairing', (35, -14, 14, (6.3, -.5, 0), 40)),
]
BREAKS = [('the wing and engine, from ahead', (150, 10, 17, (7.5, 0, -8.5), 46)), ('the body, from behind', (24, 14, 9, (0, 0, 10.8), 46))]

if __name__ == '__main__':
    import sys
    from enemy_pack import main
    main(sys.modules[__name__])
