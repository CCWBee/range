"""The MiG-15bis: its shape, its paint and what a page needs to place it.

    python tools/enemy_mig15.py [--draft] [--out assets/enemies]

Built from published dimensions; docs/notes/enemies-sources.md says which figures are published, which follow from
them and which are by eye; the same note has the ratios taken from photographs. Nothing here
reads another model, a drawing or a picture. The nose is at z -5.05 and the wheels are up.
"""
import math

import numpy as np

import enemy_shape as shape
from enemy_shape import FLAT, body, box, common, corners, curve, even, join, loft, minus, pieces, round_section, tear, tube, wing
from enemy_surface import RED, SOOT, STAIN, YELLOW, lettering, red_star, step, within

NAME, ATLAS = 'mig15', 2048
NOSE, LENGTH, SPAN = -5.05, 10.11, 10.08

# ---------------------------------------------------------------- finishes and materials

SKIN = ((.50, .515, .525), .40, .70)
BASE = SKIN
FINISHES = {  # flat finishes for small parts: linear colour, roughness, metalness
    'skin': SKIN, 'dark': ((.020, .021, .022), .7, .1), 'black': ((.004, .004, .005), .95, 0), 'steel': ((.10, .10, .105), .42, .8),
    'cockpit': ((.070, .105, .115), .7, .05), 'seat': ((.045, .040, .032), .85, 0), 'suit': ((.16, .115, .070), .8, 0), 'helmet': ((.15, .088, .048), .6, 0),
    'face': ((.42, .24, .16), .6, 0), 'goggles': ((.02, .025, .03), .1, .2), 'dial': ((.012, .012, .013), .25, 0), 'strap': ((.24, .20, .12), .85, 0),
    'farglass': ((.062, .076, .083), .14, .1), 'red': ((.5, .02, .015), .3, 0), 'green': ((.01, .32, .06), .3, 0), 'white': ((.7, .7, .66), .25, 0),
    'blister': ((.40, .41, .405), .47, .6), 'casing': ((.20, .165, .13), .55, .6), 'hot': ((.075, .060, .050), .6, .5),
}
GLOW = {'red': (1, .035, .02), 'green': (.02, 1, .16), 'white': (1, .93, .78)}
SHEETS = {'colour': [1, 1, 1], 'metallic': 0, 'roughness': 1, 'map': 'mig15_colour', 'normalMap': 'mig15_normal', 'ormMap': 'mig15_orm', 'uvScale': 1}
MATERIALS = {
    'mig15': SHEETS,
    'mig15_glass': {'colour': [.030, .038, .038], 'metallic': 0, 'roughness': .06, 'opacity': .32},
    'mig15_lamp': {**SHEETS, 'emissive': [1, 1, 1], 'emissiveMap': 'mig15_glow', 'emissiveIntensity': 4},
    'mig15_burner': {**SHEETS, 'emissive': [1, 1, 1], 'emissiveMap': 'mig15_glow', 'emissiveIntensity': .5},
}
BURNT = {'map': 'mig15_scorched', 'ormMap': 'mig15_scorched_orm', 'emissive': [1, 1, 1], 'emissiveMap': 'mig15_scorched_glow', 'emissiveIntensity': 2}
INNER = ('casing', 'hot')            # finishes seen only where a part has come away
SCORCHED = {'mig15': BURNT, 'mig15_lamp': {**BURNT, 'emissiveIntensity': 0}, 'mig15_burner': BURNT, 'mig15_glass': {'colour': [.012, .011, .010], 'roughness': .7, 'opacity': .72}}

# ---------------------------------------------------------------- shape

RADIUS = curve([(-5.05, .385), (-5.042, .415), (-5.025, .436), (-5.00, .455), (-4.90, .482), (-4.80, .503), (-4.55, .555), (-4.20, .603), (-3.80, .640), (-3.40, .672), (-2.9, .700),
                (-2.2, .712), (-.4, .712), (.3, .690), (.95, .645), (1.42, .598), (2.2, .487), (2.7, .405), (3.0, .352), (3.06, .340)])
CENTRE = curve([(-5.05, 0), (.6, 0), (1.4, -.018), (2.2, -.018), (2.7, .018), (3.06, .05)])
SPINE = curve([(-2.4, 0, .25), (-1.7, .025, .25), (-.5, .010, .20), (.5, 0, .20)])
TAIL_END = 3.06

# The wing's two chords follow from the published area, span and taper; its leading edge from the published 37 degrees.
# Inboard of KINK the trailing edge runs square to the body, and that triangle is part of the area.
AREA, TAPER, SWEEP = 20.6, 1.61, math.tan(math.radians(37))
KINK, KINK_AREA = 1.16, .77
ROOT = 2 * (AREA - KINK_AREA) / SPAN / (1 + 1 / TAPER)
TIP = ROOT / TAPER
APEX, WING_Y, DROOP = -3.20, .03, math.tan(math.radians(2))
wing_le = lambda x: APEX + SWEEP * x
wing_plain = lambda x: ROOT + (TIP - ROOT) * x / (SPAN / 2)
wing_chord = lambda x: wing_plain(x) + np.maximum(KINK - x, 0) * (SWEEP + (TIP - ROOT) / (SPAN / 2))
wing_te = lambda x: wing_le(x) + wing_chord(x)
wing_y = lambda x: WING_Y - DROOP * x
wing_thick = lambda x: wing_plain(x) * (.105 - .010 * x / 5.04)
FENCES = (1.60, 2.65)

# The published 56 degrees of the fin and 40 of the tailplane are held at the quarter chord. The fin has about its
# published 4.0 square metres above the body and the tailplane its 3.0. The rudder ends at FIN_FOOT, on a fairing over the jet pipe.
FIN_TOP, FIN_BACK, FIN_FOOT = 2.36, .70, .60
FIN_SWEEP = (math.tan(math.radians(56)) - .25 * FIN_BACK) / .75
fin_te = lambda y: np.where(np.asarray(y) < .59, np.interp(y, [.34, .40, .46, .575, .59], [3.02, 3.05, 3.42, 3.77, 3.86]), 3.90 + FIN_BACK * (np.asarray(y) - .59))
fin_le = lambda y: 1.54 + FIN_SWEEP * (y - .92)
hinge = lambda y: 3.08 + .86 * (y - .44)
PLANE_Y, PLANE_LE, PLANE_HALF, PLANE_ROOT, PLANE_TAPER = 1.55, 3.00, 1.58, 1.33, .48
PLANE_SWEEP = math.tan(math.radians(40)) + .25 * PLANE_TAPER
plane_chord = lambda x: PLANE_ROOT - PLANE_TAPER * x

TAIL_CUT, WING_CUT = .58, 2.12


# The top of the rear body carried on aft: from under the fin's foot to a blunt point behind the pipe. Its under edge, and half its width there.
FOOT_FROM, FOOT_TO = 2.35, 3.82
FOOT = curve([(FOOT_FROM, .28, .05), (2.7, .28, .12), (2.95, .33, .145), (3.06, .375, .130), (3.2, .400, .090), (3.4, .440, .056), (3.6, .490, .038), (3.72, .530, .028), (3.79, .565, .018), (FOOT_TO, .585, .008)])


def foot(z, v):
    """As narrow as the fin at the top, a little wider lower down, and round below, like a keel."""
    low, w = FOOT(z)
    top, turn = .597, .7 * min(w, .597 - low)
    t = np.clip(v / .55, 0, 1)
    k = float(np.interp(z, [2.9, 3.5], [.22, .75]))
    a = np.clip((v - .55) / .45, 0, 1) * math.pi / 2
    return np.column_stack([np.where(v < .55, w * np.minimum(t * 4, 1) * (k + (1 - k) * t ** 1.5), w * np.cos(a)), np.where(v < .55, top - (top - low - turn) * t, low + turn * (1 - np.sin(a)))])


def fuselage(z, v, grow=0.):
    a = v * math.pi
    r, cy = float(RADIUS(z)) + grow, float(CENTRE(z))
    x, y = r * np.sin(a), cy + r * np.cos(a)
    h, w = SPINE(z)
    return np.column_stack([x, y + h * np.exp(-(x / w) ** 2) * step(np.cos(a), 0, .5)])


CROWN = curve([(-3.86, .56), (-3.79, .645), (-3.60, .800), (-3.45, .895), (-3.30, .965), (-3.10, 1.010), (-2.94, 1.020), (-2.65, 1.000), (-2.38, .950), (-2.10, .865), (-1.90, .790), (-1.71, .720), (-1.60, .66)])
BEAM = curve([(-3.86, .10), (-3.70, .205), (-3.50, .285), (-3.20, .345), (-2.70, .355), (-2.20, .300), (-1.85, .200), (-1.60, .11)])


def hood(z, v, grow=0.):
    """The canopy's outline: an arch down to the sill, then in to the centre line under the skin."""
    top, w, sill, foot = float(CROWN(z)) + grow, float(BEAM(z)) + grow, .56, .42
    a = np.minimum(v / .8, 1) * math.pi / 2
    x, y = w * np.sin(a) ** .92, sill + (top - sill) * np.cos(a) ** .86
    under = np.clip((v - .8) / .2, 0, 1)
    return np.column_stack([x * (1 - under), np.where(under > 0, foot, y)])


def wing_rows(inner=.30, outer=None):
    """Stations out along the wing; near the body the section swells to run into it."""
    xs = [x for x in (.30, .55, .66, .72, .80, .90, 1.02, KINK, 1.6, 2.12, 2.65, 3.5, 4.3, 4.67) if x >= inner]
    rows = []
    for x in xs:
        k = max(0., 1 - max(0., x - .60) / .42) ** 2
        rows.append((x, wing_le(x) - .10 * k, wing_chord(x) + .24 * k, wing_thick(x) + .085 * k, wing_y(x)))
    # The tip: square at its leading corner, and cut back in a curve to the trailing edge.
    for x, front, back, thick in ((4.80, 0, .28, .90), (4.95, .02, .60, .68), (5.02, .06, .85, .42), (5.04, .12, 1.0, .20)):
        rows.append((x, wing_le(x) + front, wing_chord(x) - front - back, wing_thick(x) * thick, wing_y(x)))
    return rows


def fence(x, material, coarse=False):
    c, le = wing_chord(x), wing_le(x)
    rings = []
    for t, h in ((.05, .09), (.86, .10)) if coarse else ((.015, .010), (.04, .070), (.09, .105), (.25, .115), (.60, .112), (.84, .100), (.90, .010)):
        top = wing_y(x) + wing_thick(x) * float(shape.foil(np.array([t]))[0])
        w = .008
        rings.append([(x - w, top + h, le + t * c), (x + w, top + h, le + t * c), (x + w, wing_y(x), le + t * c), (x - w, wing_y(x), le + t * c), (x - w, top + h, le + t * c)])
    return loft(rings, [(FLAT + 'skin', 0, 4, None)], material, (FLAT + 'skin',) * 2, crease=20)


def lamp(centre, radii, finish, sides=10):
    p = shape.Pieces()
    p.ellipsoid('lamp', finish, centre, radii, sides, sides // 2)
    return pieces(p, 'mig15_lamp')


SEAT = np.array([0, -.12, -.72])     # from where the crew's figures are written down to where the canopy is


def crew(level):
    """The pilot and what is round him; the middle level leaves out what is lost at its distance."""
    p = shape.Pieces()
    few = lambda n: n if level == 0 else max(5, n // 2)
    p.box('floor', 'cockpit', (0, .22, -2.25), (.54, .03, 1.2))
    for s in (-1, 1):
        p.box('console', 'cockpit', (s * .235, .47, -2.35), (.09, .16, .80))
        p.box('console top', 'dial', (s * .235, .556, -2.40), (.075, .012, .55))
        p.rod('arm', 'suit', (s * .20, .66, -2.02), (s * .13, .50, -2.34), .055, few(8), end=.042)
        p.rod('leg', 'suit', (s * .10, .36, -2.02), (s * .11, .40, -2.62), .075, few(8), end=.055)
        if level == 0:
            p.rod('strap', 'strap', (s * .075, .815, -1.93), (s * .05, .52, -2.17), .016, 6)
    p.box('panel', 'dial', (0, .62, -2.76), (.46, .26, .03))
    for i, x in enumerate((-.15, -.05, .05, .15) if level == 0 else ()):
        for j, y in enumerate((.56, .66)):
            p.rod('dial', 'steel', (x, y, -2.748), (x, y, -2.735), .038 - .006 * ((i + j) % 2), 10)
    p.loft('coaming', 'seat', [[(-.17, .73, -2.88), (.17, .73, -2.88), (.13, .77, -2.88), (-.13, .77, -2.88)], [(-.25, .73, -2.70), (.25, .73, -2.70), (.20, .80, -2.70), (-.20, .80, -2.70)]], smooth=False)
    p.box('sight', 'dark', (0, .835, -2.70), (.09, .09, .12))
    p.plate('sight glass', 'dial', [(-.035, .88, -2.66), (.035, .88, -2.66), (.035, .955, -2.70), (-.035, .955, -2.70)], (0, .5, 1), .006)
    p.box('seat pan', 'seat', (0, .31, -2.03), (.36, .10, .40))
    p.box('seat back', 'seat', (0, .60, -1.80), (.34, .62, .07), top=.9)
    p.box('head rest', 'steel', (0, .92, -1.79), (.22, .16, .06), top=.8)
    p.ellipsoid('chest', 'suit', (0, .60, -1.99), (.195, .245, .135), few(14), few(8))
    p.ellipsoid('face', 'face', (0, .925, -2.045), (.078, .10, .085), few(12), few(8))
    p.ellipsoid('helmet', 'helmet', (0, .950, -2.000), (.110, .118, .125), few(16), few(10))
    p.ellipsoid('goggles', 'goggles', (0, .955, -2.105), (.075, .034, .034), few(12), few(6))
    if level:
        return pieces(p, 'mig15').moved(lambda q: q + SEAT)
    p.rod('stick', 'dark', (0, .24, -2.42), (0, .54, -2.36), .014, 6)
    p.rod('neck', 'suit', (0, .78, -1.99), (0, .87, -2.0), .055, 8)
    p.ellipsoid('mask', 'dark', (0, .880, -2.108), (.045, .048, .042), 10, 6)
    p.rod('hose', 'dark', (0, .855, -2.12), (-.09, .62, -2.13), .016, 6)
    return pieces(p, 'mig15').moved(lambda q: q + SEAT)


def build(level):
    m = shape.Model()
    n = lambda *counts: counts[level]
    skin = 'mig15'
    # The body and all that grows from it, starboard half.
    stations = even(NOSE, TAIL_END, n(72, 25, 13), [(-4.98, .12, 5), (-2.2, 1.1, .6), (3.0, .12, 2)])
    round_ = np.linspace(0, 1, n(35, 15, 7))
    round_ = round_ - n(.075, .06, 0) * np.sin(2 * math.pi * round_) / math.pi     # closer together over the spine
    hull = body(fuselage, stations, 'body_R', skin, round_, caps=(FLAT + 'skin', FLAT + 'steel'), straight=True)
    wing_r = wing(wing_rows() if level < 2 else [r for r in wing_rows() if r[0] in (.30, .80, KINK, 4.67, 5.04)], ('wing', '_R'), skin, n(26, 10, 6), caps=(FLAT + 'skin',) * 2)
    upright = lambda s, a, z: np.stack([a, s, z], -1)
    fin_rows = []
    for y in n((.34, .40, .45, .52, .575, .59, .64, .75, 1.0, 1.4, 1.8, 2.1), (.34, .42, .50, .8, 1.3, 1.75, 2.1), (.42, 1.2, 2.1)):
        k = max(0., 1 - max(0., y - .45) / .30) ** 2
        le, te = fin_le(y) - .12 * k, float(fin_te(y))
        fin_rows.append((y, le, te - le, (3.90 + FIN_BACK * (y - .59) - fin_le(y)) * .085 + .05 * k, 0))
    for y, front, back, thick in ((2.20, 0, .012, .97), (2.26, .015, .045, .84), (2.31, .055, .105, .66), (2.345, .12, .185, .44), (FIN_TOP, .21, .29, .22))[::n(1, 2, 2)]:
        le, te = fin_le(y), float(fin_te(y))
        fin_rows.append((y, le + front, te - back - le - front, (te - le) * .085 * thick, 0))
    fin = wing(fin_rows if level < 2 else fin_rows[:3] + fin_rows[-1:], ('fin', '_R'), skin, n(22, 10, 5), upright, True, caps=(FLAT + 'skin',) * 2)
    rows = [(x, PLANE_LE + PLANE_SWEEP * x, plane_chord(x), plane_chord(x) * (.085 + .05 * max(0, 1 - x / .16)), PLANE_Y) for x in n((.012, .05, .09, .16, .5, 1.0, 1.42), (.012, .09, .2, 1.42), (.012, 1.42))]
    rows += [(x, PLANE_LE + PLANE_SWEEP * x + plane_chord(x) * (1 - s) * .85, plane_chord(x) * s, plane_chord(x) * .085 * s ** 1.5, PLANE_Y) for x, s in ((1.52, .90), (1.56, .75), (PLANE_HALF, n(.55, .55, .88)))[n(0, 0, 2):]]
    plane = wing(rows, ('plane', '_R'), skin, n(18, 8, 4), caps=(FLAT + 'skin',) * 2)
    whole = join(hull, wing_r, fin, plane)
    if level < 2:
        zs = n((FOOT_FROM, 2.7, 3.0, 3.08, 3.2, 3.4, 3.6, 3.72, 3.79, FOOT_TO), (FOOT_FROM, 3.0, 3.35, 3.72, FOOT_TO))
        whole = join(whole, body(foot, zs, 'foot_R', skin, n(np.array([0, .1375, .26, .40, .55, .70, .85, 1]), np.array([0, .1375, .55, 1])), caps=(FLAT + 'skin',) * 2))
        # And the fairing where the tailplane crosses the fin, drawn out to a point behind
        whole = join(whole, tube([(3.35, .015), (3.75, .070), (4.35, .075), (4.62, .045), (4.74, .010)], FLAT + 'skin', skin, 0, PLANE_Y - .045, n(9, 4), True, caps=(FLAT + 'skin',) * 2))
    # The intake: a lip that turns in, a duct going back into the dark, and the wall that parts it.
    duct = [(-5.07, .376), (-5.05, .372), (-5.035, .360), (-5.0, .349), (-4.95, .345), (-4.8, .350), (-4.4, .39), (-3.95, .43)]
    duct = duct if level < 2 else [duct[0], duct[3], duct[5]]
    hole = tube(duct, 'duct_R', skin, 0, 0, n(26, 9, 7), True, caps=(FLAT + 'black',) * 2)
    whole = minus(whole, hole)
    if level < 2:
        # Narrow at its middle, and spread at top and bottom to run into the duct.
        wall = lambda z, v: corners(v, [(0, .43), (WALL(z)[1], .43), (WALL(z)[0] * 1.5, .19), (WALL(z)[0], 0), (WALL(z)[0] * 1.5, -.19), (WALL(z)[1], -.43), (0, -.43)])
        whole = join(whole, body(wall, n([-4.965, -4.955, -4.93, -4.86, -4.7, -4.3, -3.9], [-4.965, -4.93, -4.7, -3.9]), 'wall_R', skin, np.linspace(0, 1, 7), caps=(FLAT + 'skin', FLAT + 'black'), crease=40))
        whole = join(whole, *[fence(x, skin) for x in FENCES])
        cockpit = box((-.285, .08, -3.47), (.285, 1.3, -2.34), FLAT + 'cockpit', skin)
        opened = minus(whole, cockpit)
    else:
        lid = body(hood, [-3.86, -3.45, -3.05, -2.4, -1.62], FLAT + 'farglass', skin, np.array([0, .3, .62, .8, .9, 1]), caps=(FLAT + 'farglass',) * 2)
        opened = join(whole, lid)
    pipe = [(1.70, .29), (2.97, .292), (3.03, .298), (3.07, .315), (3.20, .315)]
    pipe = pipe if level < 2 else [pipe[1], pipe[3]]
    opened = minus(opened, tube(pipe, 'pipe_R', 'mig15_burner', 0, .06, n(24, 10, 6), True, caps=('core_R' if level < 2 else FLAT + 'black', FLAT + 'steel')))
    if level == 2:
        far = opened.finish(material='mig15')
        for x in FENCES:
            far = far + fence(x, skin, True)
        m.add('all', far.whole())
        return m

    # Where it breaks: the outer wing, and the tail behind the engine. Each side is hollow behind its torn edge.
    cells = lambda a, b: (a, b) if level == 0 else (a // 4 + 1, b // 4)
    outer = tear(0, WING_CUT, (-1, -3.2), (1, 4.2), 6, 'torn_wing_R', skin, 11, .13, cells(6, 48))
    aft = tear(2, TAIL_CUT, (-1, -1.4), (1.1, 1.8), 7, 'torn_tail_R', skin, 12, .15, cells(14, 24))
    # The break itself reaches only just past the body, clear of the flaps; further aft the whole tail goes with it.
    aft = join(aft, box((-1, -1.6, 1.4), (2, 3, 7.5), FLAT + 'dark', skin))
    wing_part, rest = common(opened, outer), minus(opened, outer)
    tail_part, body_part = common(rest, aft), minus(rest, aft)

    def bays(a, b):
        rows = [(x, wing_le(x), wing_chord(x), wing_thick(x), wing_y(x)) for x in (a, b)]
        return [wing(rows, ('torn_bay', '_R'), skin, n(8, 2), inset=.010, part=p, caps=('torn_end_R',) * 2, camber=0) for p in ((.07, .27), (.31, .60), (.64, .88))]
    # The lamp sits in a notch at the tip.
    lens = (4.998, float(wing_y(5.0)), float(wing_le(5.0) + .47))
    wing_part = minus(wing_part, *([box((5.0, -.5, lens[2] - .085), (5.2, .3, lens[2] + .085), FLAT + 'skin', skin)] if level == 0 else []), *bays(WING_CUT - .2, WING_CUT + .5))
    body_part = minus(body_part, *bays(WING_CUT - .5, WING_CUT + .2))
    hollow = lambda a, b: body(lambda z, v: fuselage(z, v, -.032), [a, (a + b) / 2, b], 'torn_shell_R', skin, np.linspace(0, 1, n(17, 7)), caps=('torn_deck_R',) * 2)
    tail_part = minus(tail_part, hollow(TAIL_CUT - .18, TAIL_CUT + .6))
    body_part = minus(body_part, hollow(TAIL_CUT - .55, TAIL_CUT + .18))
    sides = n(24, 7)
    inside = lambda rows, finish: tube(rows, FLAT + finish, skin, 0, .02, sides, True, caps=(FLAT + 'casing', FLAT + 'hot'))
    # The engine's hot end stands out of the body; the jet pipe it fed is in the tail.
    body_part = join(body_part, inside([(-.10, .47), (.42, .47), (.44, .44), (.62, .40), (.64, .36), (.84, .34)], 'casing'))
    body_part = minus(body_part, tube([(.74, .29), (.86, .31)], FLAT + 'hot', skin, 0, .02, sides, True, caps=(FLAT + 'hot',) * 2))
    tail_part = join(tail_part, inside([(.90, .33), (1.2, .32)], 'casing'))
    tail_part = minus(tail_part, tube([(.88, .30), (1.0, .285)], FLAT + 'hot', skin, 0, .02, sides, True, caps=(FLAT + 'hot',) * 2))

    # What is on one side only: the guns under the nose and the mast behind the canopy, the boom on the starboard wing.
    front, tail = body_part.whole(), tail_part.whole()
    guns = []
    for x, y, k, muzzle, bore in ((.255, -.565, 1., -4.90, .037), (-.225, -.545, .72, -4.60, .023), (-.355, -.460, .72, -4.60, .023)):
        cy = y + .004
        swell = [(-4.74, .040), (-4.70, .055), (-4.5, .080), (-4.1, .100), (-3.6, .104), (-3.2, .080), (-2.95, .045)] if k == 1 else [(-4.44, .028), (-4.40, .040), (-4.2, .062), (-3.8, .080), (-3.4, .080), (-3.1, .055), (-2.9, .030)]
        front = join(front, tube(swell, FLAT + 'blister', skin, x * 1.04, cy * 1.04, n(14, 8), caps=(FLAT + 'blister',) * 2))
        if level:
            guns.append(tube([(muzzle, bore), (swell[1][0] - .02, bore)], FLAT + 'steel', skin, x * 1.04, cy * 1.04, 6, caps=(FLAT + 'black', FLAT + 'steel')))
            continue
        guns.append(minus(tube([(swell[1][0] - .02, bore), (muzzle + .14, bore), (muzzle + .13, bore * 1.35), (muzzle, bore * 1.35)][::-1], FLAT + 'steel', skin, x * 1.04, cy * 1.04, 12, caps=(FLAT + 'steel',) * 2),
                          tube([(muzzle - .02, bore * .75), (muzzle + .2, bore * .75)], FLAT + 'black', skin, x * 1.04, cy * 1.04, 12, caps=(FLAT + 'black',) * 2)))
    # The gun camera, in a small fairing on the upper lip.
    front = join(front, tube([(-5.008, .028), (-4.99, .038), (-4.85, .043), (-4.60, .020)], FLAT + 'skin', skin, .06, .455, n(12, 5), caps=(FLAT + 'black', FLAT + 'skin')))
    for g in guns:
        front = front + g
    p = shape.Pieces()
    p.rod('mast', 'skin', (.34, .59, -2.20), (.46, 1.06, -1.91), .020, 8, end=.010)
    front = front + pieces(p, skin) + crew(level) + lamp((0, .22, -4.962), (.034, .034, .014), 'white', n(10, 6))
    p = shape.Pieces()
    x = 4.02
    p.rod('boom', 'skin', (x, wing_y(x), wing_le(x) + .10), (x, wing_y(x), wing_le(x) - .42), .017, 8)
    p.rod('boom tip', 'steel', (x, wing_y(x), wing_le(x) - .40), (x, wing_y(x), wing_le(x) - .80), .010, 8, end=.007)
    at = lambda x, t: (x, wing_y(x), wing_le(x) + t * wing_chord(x))
    right = wing_part + pieces(p, skin) + lamp(lens, (.044, .032, .083), 'green', n(10, 6))
    left = wing_part.mirrored() + lamp((-lens[0],) + lens[1:], (.044, .032, .083), 'red', n(10, 6))
    tail = tail + lamp((0, 2.02, fin_te(2.02) + .004), (.014, .034, .026), 'white', n(10, 6))

    # The canopy: thin glass inside a metal frame, cut to sit on the skin.
    zs, q = even(-3.86, -1.60, n(20, 6), [(-3.66, .3, .6)]), np.concatenate([np.linspace(0, .8, n(12, 5)), [1]])
    arch = lambda grow: body(lambda z, v: hood(z, v, grow), zs, FLAT + 'skin', skin, q, caps=(FLAT + 'skin',) * 2)
    glass_inner = arch(-.012)
    band = lambda a, b, lean=0.: box((-.6, .3, a), (.6, 1.5, b), FLAT + 'skin', skin).moved(lambda p: p + np.outer(p[:, 1] - .7, [0, 0, lean]))
    ledge = [z for z in stations if -4.05 < z < -1.45][::n(1, 2)]
    sill = body(lambda z, v: fuselage(z, v, .034), [-4.15, *ledge, -1.40], FLAT + 'skin', skin, round_[:(len(round_) + 1) // 2].tolist() + [1.])
    post = body(lambda z, v: corners(v, [(0, 1.6), (.165 + .02 * (z + 3.6), 1.6), (.165 + .02 * (z + 3.6), .3), (0, .3)]), [-4.2, -3.24], FLAT + 'skin', skin, np.linspace(0, 1, 4))
    slot = body(lambda z, v: corners(v, [(0, 1.7), (.127 + .02 * (z + 3.6), 1.7), (.127 + .02 * (z + 3.6), .2), (0, .2)]), [-4.3, -3.18], FLAT + 'skin', skin, np.linspace(0, 1, 4))
    edges = [sill, band(-3.30, -3.18, -.22), band(-2.41, -2.35, -.05), minus(post, slot)]
    under = body(fuselage, [stations[0], *ledge, stations[-1]], FLAT + 'skin', skin, round_)
    lid = arch(.006)
    ribs = join(*edges)
    frame = minus(common(minus(lid, glass_inner), ribs), under)
    clear = minus(minus(arch(0.), glass_inner), ribs, under).finish(FLAT + 'white', 'mig15_glass')
    canopy = frame.whole() + clear.whole()

    lean = lambda s: [round(s * .86, 3), .42, .28]
    m.add('body', front)
    m.add('wing_r', right, {'point': at(WING_CUT, .42), 'axis': [0, 0, 1], 'range': [0, 0]}, {'away': lean(1)})
    m.add('wing_l', left, {'point': (-WING_CUT, *at(WING_CUT, .42)[1:]), 'axis': [0, 0, 1], 'range': [0, 0]}, {'away': lean(-1)})
    m.add('tail', tail, {'point': (0, 0, TAIL_CUT), 'axis': [1, 0, 0], 'range': [0, 0]}, {'away': [0, .12, 1]})
    m.add('canopy', canopy, {'point': (0, .72, -1.9), 'axis': [1, 0, 0], 'range': [0, 0]}, {'away': [.12, 1, .35]})
    return m


WALL = curve([(-4.965, .004, .006), (-4.955, .014, .022), (-4.93, .022, .045), (-4.86, .030, .085), (-4.7, .037, .150), (-4.3, .042, .240), (-3.9, .045, .28)])     # half its width: middle, ends

# ---------------------------------------------------------------- paint

FRAMES = (-4.62, -4.05, -3.42, -2.98, -2.30, -1.62, -.92, -.25)
AFT = (.98, 1.66, 2.78)


def skin_body(c, s):
    z, y, g = c.z, c.y, c.across
    upper, lower = step(y, -.02, .02), step(-y, -.02, .02)
    c.patches(z, np.sort(FRAMES + (TAIL_CUT,) + AFT), y, np.array([-.42, .02, .46]), .10, .9)
    for v in FRAMES + AFT:
        c.joint(z, v, along=g, depth=.8)
    for v in (-3.72, -1.96, -.60, .20, .86, 1.38, 1.90, 2.40):          # frames under the skin: rivets alone
        c.rivets(c.away(z, v), g)
    c.joint(z, NOSE + .19, depth=1.1, along=g, both=False)              # the ring of the lip
    c.joint(z, TAIL_CUT, depth=1.8, along=g)                            # the tail draws off here to reach the engine
    c.joint(y, .02, z < TAIL_CUT, along=z, depth=.8)
    c.joint(y, .46, within(z, -3.42, 1.62), along=z, depth=.7, both=False)
    c.joint(y, -.42, within(z, -4.05, 1.62), along=z, depth=.7, both=False)
    c.rivets(c.away(y, .24), z, within(z, -4.6, 2.3))
    c.rivets(c.away(y, -.22), z, within(z, -4.6, 2.3))
    # Doors: the gun pack under the nose, radio and battery hatches, the engine's inspection doors, the wheel wells.
    c.door(z, -4.50, -3.05, y, -.66, -.30, tone=-.03, depth=1.1)
    c.door(z, -3.95, -3.50, y, .10, .38, tone=.05)
    c.door(z, -2.85, -2.42, y, -.30, -.06, tone=-.05)
    c.door(z, -1.45, -1.05, y, .10, .36, tone=.04)
    c.door(z, -.78, -.36, y, .16, .40, tone=-.05)
    c.door(z, .72, 1.02, y, -.32, -.08, tone=.05)
    c.door(z, .70, 1.05, y, .20, .42, tone=-.04)
    if s < 0:
        c.door(z, -2.10, -1.80, y, .30, .42, tone=-.06, r=.05)
    # The air brake: a plain rounded panel on each side of the tail, its edge the strongest line there.
    c.door(z, 2.02, 2.66, y, -.26, .10, r=.07, tone=-.045, depth=1.7, raised=.0015)
    c.source = np.maximum(c.source, .8 * (np.abs(z - 2.02) < .012) * within(y, -.26, .10))
    c.vent(z, -.12, .10, y, .24, .36, 4)
    # Heat has turned the metal round the jet pipe straw, then brown, then blue.
    hot = step(z, 2.10, 3.0)
    c.colour *= 1 - hot[..., None] * np.array([.18, .32, .48])
    c.blend([.16, .15, .19], step(z, 2.80, 3.0) * .55)
    c.rough += .10 * hot
    c.soot(y + .72, .30, 1.6, 2.2, .20)
    c.coat(SOOT, step(z, 2.93, 3.01) * .55, .7, .3)
    # Powder smoke behind the muzzles, and oil along the belly.
    if s > 0:
        c.soot((c.x - .265) * (y < 0) + (y >= 0) * 9, .085, -4.80, 1.0, .66)
    else:
        c.soot((c.x + .234) * (y < 0) + (y >= 0) * 9, .055, -4.50, .85, .60)
        c.soot((c.x + .369) * (y < 0) + (y >= 0) * 9, .060, -4.50, .85, .60)
    c.coat(STAIN, step(-y, .45, .70) * step(z, -2.6, -.6) * np.clip(.16 + .16 * c.noise(18, 1.2, 52), 0, .5), .8, .2)
    # Exhaust of the starter and drains.
    c.source = np.maximum(c.source, 3 * (np.hypot(z - .30, (y + .55)) < .028))
    c.hole(np.hypot(z - .30, y + .55), .022)
    red_star(c, (s * .66, .05, 1.40), (0, 1, 0), (s, 0, 0), .60)
    number(c, s, (s * .66, .06, -3.77), .46)
    c.stamp(np.tril(np.ones((60, 60), np.float32)), (s * .7, .34, -2.98), (0, 1, 0), (s, .2, 0), .07, RED, .8, rough=.5, metal=0)
    c.wear()


def number(c, s, centre, height):
    text = lettering('618', 200, 9)
    c.stamp(text, centre, (0, 1, 0), (s, 0, 0), height, RED, .93, rough=.5, metal=0)


def skin_wing(c, s, upper):
    z, x = c.z, np.abs(c.x)
    share = (z - wing_le(x)) / wing_chord(x)
    c.patches(share, np.array([.16, .34, .62, .74]), x, np.array([1.2, 1.62, WING_CUT, 2.65, 3.4, 4.1]), .085, .8)
    for v, k in ((.16, .8), (.34, .5), (.62, .6)):
        c.joint(share, v, x > .6, along=x, depth=k)
    c.rivets(c.away(share, .25), x)
    c.rivets(c.away(share, .48), x)
    for v in (1.2, 1.62, WING_CUT, 2.65, 3.4, 4.1, 4.67):
        c.joint(x, v, (share > .03) & (share < .745), along=z, depth=.7)
    for v in (.9, 1.42, 1.86, 2.38, 3.0, 3.75, 4.4):
        c.rivets(c.away(x, v), z, share < .745)
    # Flap inboard, aileron outboard: open gaps at the hinge and at the ends.
    c.cut(c.away(share, .765), within(x, .80, 4.67), width=.007, depth=2.2, dirt=1.4)
    for v in (.80, 3.03, 4.67):
        c.cut(c.away(x, v), share > .765, width=.006, depth=2., dirt=.4)
    c.colour *= 1 - .05 * ((share > .765) & within(x, .80, 3.03))[..., None]
    c.rough += .06 * ((share > .765) & within(x, 3.03, 4.67))
    if s > 0:
        c.cut(c.away(share, .91), within(x, 3.0, 3.6), width=.005, depth=1.2)
    if upper:
        c.door(share, .38, .56, x, 1.22, 1.50, tone=-.04)
        c.door(share, .40, .54, x, 3.45, 3.72, tone=.04)
        # Boots: dulled and scratched near the body.
        walk = step(1.75 - x, 0, .5) * step(share, .16, .3)
        c.rough += .12 * walk * np.clip(.6 + .6 * c.noise(5, 5, 53), 0, 1.5)
        c.colour *= 1 - .07 * walk[..., None]
    else:
        # The main wheel's door and the plate over its leg.
        c.door(share, .36, .74, x, .86, 1.72, r=.10, tone=-.05, depth=1.7)
        c.door(share, .42, .60, x, 1.74, 2.06, r=.04, tone=.04, depth=1.4)
        c.coat(STAIN, step(share, .5, .9) * within(x, .8, 1.8) * np.clip(.14 + .2 * c.noise(16, 1.4, 54), 0, .5), .8, .2)
        for v in (2.40,):
            c.door(share, .30, .44, x, v - .05, v + .05, tone=-.1)
        red_star(c, (s * 3.72, 0, float(wing_le(3.72) + .45 * wing_chord(3.72))), (0, 0, -1), (0, -1, 0), .92)
    front = step(.030 - share, 0, .02)
    c.rough += .16 * front * np.clip(.7 + .5 * c.noise(20, 20, 55), 0, 1.4)
    c.colour *= 1 - .10 * front[..., None]
    # Dirt gathers at the foot of each fence.
    for v in FENCES:
        c.coat(STAIN, np.exp(-((x - v) / .03) ** 2) * within(share, .02, .9) * .30, .75, .3) if upper else None
    c.wear(.9)


def skin_fin(c, s):
    z, y = c.z, c.y
    share = (z - fin_le(y)) / (fin_te(y) - fin_le(y))
    back = z - hinge(y)
    c.patches(share, np.array([.14, .40, .68]), y, np.array([1.0, PLANE_Y, 1.9]), .085, .8)
    c.joint(share, .14, y > .6, along=y, depth=.7)
    c.joint(share, .40, y > .5, along=y, depth=.5)
    for v in (.52, .80, 1.08, 1.34, 1.78):
        c.joint(y, v, back < -.02, along=z, depth=.5, both=False)
    # The rudder is in two pieces, above and below the tailplane.
    c.cut(c.away(back, 0), y > FIN_FOOT, width=.007, depth=2.2, dirt=1.2)
    for v in (FIN_FOOT, PLANE_Y - .09, PLANE_Y + .08):
        c.cut(c.away(y, v), back > 0, width=.006, depth=1.8, dirt=.4)
    c.door(share, .3, .42, y, .86, 1.02, tone=.05)
    front = step(.03 - share, 0, .02)
    c.rough += .14 * front
    c.colour *= 1 - .09 * front[..., None]
    red_star(c, (0, 1.10, 2.78), (0, 1, 0), (s, 0, 0), .70)
    c.coat(SOOT, step(.66 - y, 0, .25) * step(z, 2.2, 3.1) * .22, .7, .3)
    c.wear(.9)


def skin_foot(c, s):
    c.colour *= 1 - (step(c.z, 2.3, 3.3) * step(.60 - c.y, 0, .22))[..., None] * np.array([.22, .30, .38])       # tinted by the pipe's heat
    c.coat(SOOT, step(c.z, 2.2, 3.1) * (.20 + .25 * step(.50 - c.y, 0, .12)), .7, .3)
    c.wear(.6)


def skin_plane(c, s, upper):
    z, x = c.z, np.abs(c.x)
    share = (z - PLANE_LE - PLANE_SWEEP * x) / plane_chord(x)
    c.patches(share, np.array([.2, .7]), x, np.array([.4, .8, 1.2]), .08, .8)
    c.joint(share, .18, x > .08, along=x, depth=.6)
    c.rivets(c.away(share, .44), x)
    for v in (.32, .72, 1.12):
        c.joint(x, v, share < .69, along=z, depth=.5, both=False)
    c.cut(c.away(share, .705), x > .10, width=.007, depth=2.2, dirt=1.2)
    c.cut(c.away(x, .12), share > .705, width=.006, depth=1.8, dirt=.3)
    c.cut(c.away(x, 1.50), share > .705, width=.006, depth=1.8, dirt=.3)
    c.rough += .14 * step(.035 - share, 0, .02)
    c.wear(.8)


def duct(c, s):
    dark = step(c.z, -5.03, -4.30)
    c.joint(c.z, -4.985, depth=1.)
    c.coat([.10, .115, .11], step(c.z, -5.0, -4.99), .55, .3)
    c.colour *= (1 - .93 * dark)[..., None]
    c.rough += .3 * dark
    c.wear(.4, False)


def wall(c, s):
    c.coat([.10, .115, .11], step(c.z, -4.93, -4.92), .55, .3)
    c.colour *= (1 - .93 * step(c.z, -4.95, -4.30))[..., None]
    c.wear(.4, False)


def pipe(c, s):
    """The jet pipe: soot and heat stain, with a dull red only at its far end. The engine has no reheat."""
    deep = step(-c.z, -2.95, -1.75)
    c.coat([.055, .046, .040], np.ones(c.mask.shape), .8, .4)
    c.colour *= (1 - .85 * deep)[..., None]
    c.cut(c.away(c.z, 2.55), depth=1.)
    c.cut(c.away(c.z, 2.10), depth=1.)
    c.glow = (deep ** 3 * np.clip(.055 + .01 * c.noise(5, 4, 56), 0, 1))[..., None] * np.array([1., .10, .012])
    c.wear(.5, False)


def core(c, s):
    """The end of the pipe: the cone behind the turbine, and the blades round it, dull red against the dark."""
    r, a = np.hypot(c.x, c.y - .06), np.arctan2(c.x, c.y - .06)
    blade = .5 + .5 * np.sign(np.sin(a * 48))
    c.coat([.014, .012, .011], np.ones(c.mask.shape), .85, .3)
    ring = step(r, .13, .145)
    c.glow = ((ring * (.035 + .075 * blade) + (1 - ring) * .018) * (1 - .5 * step(r, .22, .29)))[..., None] * np.array([1., .10, .012])


PAINT = {
    'body': skin_body, 'wing_top': lambda c, s: skin_wing(c, s, True), 'wing_low': lambda c, s: skin_wing(c, s, False), 'fin': skin_fin, 'foot': skin_foot,
    'plane_top': lambda c, s: skin_plane(c, s, True), 'plane_low': lambda c, s: skin_plane(c, s, False),
    'duct': duct, 'wall': wall, 'pipe': pipe, 'core': core, 'torn*': lambda c, s: c.torn(),
}
DENSITY = {'duct': .45, 'wall': .45, 'pipe': .5, 'core': 1.6, 'torn_wing': .55, 'torn_tail': .55, 'torn_bay': .30, 'torn_end': .30, 'torn_shell': .30, 'torn_deck': .30}


def heat(c):
    """Where it burned: worst at the engine and the tail joint, then the breaks in the wings, least at the nose."""
    x = np.abs(c.x)
    return (.95 * np.exp(-((c.z - .55) / 1.35) ** 2) * np.exp(-(x / 2.2) ** 2) + .62 * np.exp(-((x - WING_CUT) / .55) ** 2)
            + .10 + .25 * step(c.z, 1.5, 3.4) + .12 * step(c.z, -3.6, -1.8) + .10 * np.clip(c.burn(1.1, .7, 87), -1, 1))


# ---------------------------------------------------------------- what a page and the tests need

ATTACH = {
    'units': 'metres in the body frame: +X right wing, +Y up, -Z nose',
    'viewing': {'hit': 16, 'far': 290},
    'nozzle_exit': [[0, .06, TAIL_END]],
    'wingtip_lights': [[5.04, round(wing_y(5.0), 3), round(wing_le(5.0) + .47, 3)], [-5.04, round(wing_y(5.0), 3), round(wing_le(5.0) + .47, 3)]],
    'tail_light': [0, 2.02, round(fin_te(2.02) + .03, 3)],
    'landing_light': [0, .22, -4.98],
    'muzzles': [[.265, -.583, -4.90], [-.234, -.563, -4.60], [-.369, -.474, -4.60]],
    'fires': [[0, .1, TAIL_CUT], [WING_CUT, round(wing_y(WING_CUT), 3), round(wing_le(WING_CUT) + .42 * wing_chord(WING_CUT), 3)], [-WING_CUT, round(wing_y(WING_CUT), 3), round(wing_le(WING_CUT) + .42 * wing_chord(WING_CUT), 3)]],
}
CHECK = {
    'length': LENGTH, 'span': SPAN, 'tolerance': .01, 'apart': 1.1,
    'budget': {'near': 40000, 'middle': 13000, 'far': 1500}, 'draws': {'near': 14, 'middle': 14, 'far': 1},
    # What is not closed on purpose, by part; and boxes, low corner then high, where the two sides differ on purpose.
    'open': [], 'away': ['wing_r', 'wing_l', 'tail', 'canopy'],
    'memory': {'desktop': 52, 'phone': 15, 'burnt': 10},
    'oneSided': [[[-.60, -.80, -5.0], [.60, -.38, -2.85]], [[-.60, .02, -3.75], [.60, 1.25, -1.35]], [[-.13, .40, -5.03], [.13, .60, -4.5]], [[3.95, -.3, -1.1], [4.1, .1, .4]], [[-4.1, -.3, -1.1], [-3.95, .1, .4]]],
}
MIDDLE = (0, .35, .1)
OLD = [('mig15', (0, 0, 0))]
CLOSE = [  # label, (azimuth, elevation, distance, target, field of view)
    ('nose', (150, 6, 3.6, (0, 0, -4.4), 34), ), ('intake', (180, 2, 2.6, (0, 0, -5.0), 30)), ('cockpit', (55, 28, 2.6, (0, .72, -2.85), 36)), ('canopy from ahead', (155, 14, 3.0, (0, .72, -3.1), 32)),
    ('wing, upper', (25, 40, 5.0, (2.6, 0, -.2), 42)), ('wing, lower', (150, -38, 5.0, (2.6, -.1, -.2), 42)), ('fin and tailplane', (52, 14, 5.2, (0, 1.2, 3.2), 40)), ('jet pipe', (12, 6, 2.8, (0, .1, 3.0), 32)),
    ('side of the body', (90, 0, 4.4, (0, .05, -1.6), 42)), ('tail joint and air brake', (68, 4, 3.6, (0, .1, 1.4), 40)), ('guns', (205, -26, 2.6, (0, -.4, -4.2), 40)), ('wing tip and light', (120, 20, 2.0, (4.7, -.1, 1.2), 36)),
]
BREAKS = [('the body behind the cockpit', (30, 14, 3.6, (0, 0, .3), 46)), ('the tail, from its front', (150, 12, 4.2, (0, .4, 2.6), 46))]

if __name__ == '__main__':
    import sys
    from enemy_pack import main
    main(sys.modules[__name__])
