"""Aircraft, ship and airfield shapes: rebuilt assets and repairs to parts of others. Pure geometry
(tools/shapes.py); tools/preview_models.py draws it and tools/model_coast.py puts it into the blend.

Body frame: +X right wing, +Y up, -Z nose. Metres.

Sources
  Mi-24: fuselage 17.5 m, 6.5 m across the stub wings, 17.2 m main rotor, retractable undercarriage,
    three-bladed tail rotor on the left of the fin (Wikipedia, Mil Mi-24). Sections by eye.
  ASRAAM: 2.9 m by 166 mm (MBDA product sheet, as before).
  Practice coaster: an invented 62 m ship; only its shape is refined.
"""
import json
import math
from pathlib import Path

from shapes import Pieces, clockwise, offset_loop

ROOT = Path(__file__).resolve().parent.parent
SEA = -82.6

# Assets nothing places: the headland rocks and the groynes of the retired sine coastline.
RETIRED = ('rock_1', 'rock_2', 'rock_3', 'groyne')


def asraam():
    out = Pieces()
    white, dark, band = 'asraam_white', 'asraam_seeker', 'asraam_band'
    out.body('Motor case', white, [(-1.27, .083, .083, 0), (1.43, .083, .083, 0)], 24)
    out.ellipsoid('Imaging seeker dome', dark, (0, 0, -1.27), (.0825, .0825, .18), 24, 10)
    for z in (-.78, .28):
        out.body('Store identification band', band, [(z - .0275, .0845, .0845, 0), (z + .0275, .0845, .0845, 0)], 24)
    out.body('Motor nozzle', dark, [(1.43, .06, .06, 0), (1.45, .055, .055, 0)], 16)
    for i in range(4):
        a = math.pi / 4 + i * math.pi / 2
        c, s = math.cos(a), math.sin(a)
        # Thickness across the fin. Offsetting every fin along one diagonal left two of the four flat.
        out.plate('Tail control', white, [(r * c, r * s, z) for r, z in ((.075, .91), (.23, 1.06), (.23, 1.43), (.075, 1.43))], (-s, c, 0), .009)
    return out


def hind():
    out = Pieces()
    green, glass, metal, black = 'hind_olive', 'fleet_glass', 'fleet_metal', 'fleet_rubber'
    # Nose to tail, 17.5 m; the rotor turns about (0, 2.1, -.5).
    out.body('Fuselage', green, [(-7.3, .28, .30, -.35), (-7.0, .52, .50, -.28), (-6.2, .70, .72, -.12), (-5.0, .80, .92, .0),
                                 (-3.6, .88, 1.05, .1), (-1.5, .95, 1.12, .1), (1.2, .92, 1.08, .12), (2.6, .72, .84, .3),
                                 (3.8, .46, .56, .52), (6.5, .32, .38, .72), (9.2, .20, .26, .92)], 20)
    out.ellipsoid('Gunner canopy', glass, (0, .48, -5.75), (.54, .62, 1.0), 16, 10)
    out.ellipsoid('Pilot canopy', glass, (0, .98, -4.1), (.60, .66, 1.05), 16, 10)
    for z, y in ((-5.75, .48), (-4.1, .98)):
        out.plate('Canopy frame', green, [(-.56, y + .02, z), (-.40, y + .46, z), (0, y + .655, z), (.40, y + .46, z), (.56, y + .02, z)], (0, 0, 1), .07)
    # The two engines side by side ahead of the mast, dust separators in front, exhausts turned out.
    out.body('Gearbox fairing', green, [(-2.9, .35, .30, 1.25), (-1.8, .62, .48, 1.38), (.6, .60, .46, 1.36), (2.4, .30, .26, 1.1), (3.4, .12, .12, .95)], 16)
    for s in (-1, 1):
        out.body('Engine', green, [(-3.0, .30, .30, 1.38), (-2.6, .36, .36, 1.40), (-.4, .38, .38, 1.40), (.4, .30, .30, 1.38)], 16, x=s * .48)
        out.ellipsoid('Dust separator', metal, (s * .48, 1.38, -3.05), (.25, .25, .34), 12, 6)
        out.rod('Exhaust', black, (s * .62, 1.42, .1), (s * 1.12, 1.50, .32), .22, 10)
    out.revolve('Rotor mast', metal, (0, 1.6, -.5), [(.26, 0), (.18, .62)], 10)
    # Stub wings, drooped twelve degrees, 6.5 m across, with a rocket pod and an outer rail each.
    for s in (-1, 1):
        ring = lambda x, y, front, chord, t: [(s * x, y + t * v, front + chord * u) for u, v in
                                              ((0, 0), (.12, .5), (.4, .6), (1, .08), (1, -.08), (.4, -.4), (.12, -.4))]
        out.loft('Stub wing', green, [ring(.85, .28, -.55, 2.1, .30), ring(3.0, -.20, .0, 1.35, .20)], smooth=False)
        out.box('Wingtip rail', green, (s * 3.16, -.52, .75), (.10, .78, 1.3))
        for x, y in ((1.65, -.42), (2.4, -.58)):
            out.box('Pylon', green, (s * x, y + .33, .7), (.08, .32, .8))
            out.body('Rocket pod', metal, [(-.25, .17, .17, y), (-.05, .24, .24, y), (1.55, .24, .24, y), (1.8, .14, .14, y)], 12, x=s * x)
        out.box('Tailplane', green, (s * .95, .92, 7.9), (1.5, .07, .8))
    # Swept fin carrying the tail rotor on its left side.
    out.plate('Fin', green, [(0, .85, 7.6), (0, 2.75, 9.5), (0, 2.75, 10.2), (0, .55, 9.35)], (1, 0, 0), .22)
    hub = (-.30, 2.35, 9.55)
    out.rod('Tail rotor hub', metal, (0, hub[1], hub[2]), (hub[0] - .06, hub[1], hub[2]), .13, 8)
    for i in range(3):
        a = .4 + i * math.tau / 3
        c, s = math.cos(a), math.sin(a)
        blade = [(hub[0], hub[1] + r * s + w * c, hub[2] + r * c - w * s) for r, w in ((.15, -.07), (1.9, -.12), (1.95, .12), (.15, .07))]
        out.plate('Tail rotor blade', black, blade, (1, 0, 0), .03)
    out.rod('Chin gun', black, (.0, -.62, -6.6), (0, -.70, -7.7), .06, 6)
    out.ellipsoid('Chin turret', green, (0, -.58, -6.5), (.26, .24, .34), 12, 6)
    return out


def gpu_cart():
    """A towed ground power unit: 2.4 m body on small wheels, with a drawbar."""
    out = Pieces()
    out.box('Generator housing', 'hangar', (0, .80, .1), (1.25, .95, 2.1), top=.95)
    out.box('Chassis', 'dark', (0, .30, .1), (1.1, .14, 2.3))
    out.box('Control panel', 'glass', (0, .92, -.955), (.8, .4, .04))
    out.box('Exhaust stack', 'dark', (.36, 1.38, .8), (.12, .24, .12))
    for x in (-.55, .55):
        for z in (-.65, .85):
            out.rod('Wheel', 'dark', (x - .08, .23, z), (x + .08, .23, z), .23, 12)
    out.rod('Drawbar', 'dark', (0, .28, -1.0), (0, .22, -2.0), .04, 6)
    return out


def practice_ship():
    out = Pieces()
    hull, deck, red, white, glass = 'ship_hull', 'ship_deck', 'ship_red', 'landmark_white', 'landmark_window'
    # Half breadths at keel, bilge, waterline and deck, and the deck's height, from stern to stem.
    lines = [(27.0, 1.2, 3.2, 5.0, 6.1, 4.6), (23.0, 3.2, 5.6, 6.6, 7.0, 4.2), (12.0, 4.6, 6.7, 7.0, 7.0, 3.8), (-8.0, 4.6, 6.7, 7.0, 7.0, 3.8),
             (-19.0, 2.8, 5.0, 6.1, 6.8, 4.4), (-27.0, .9, 2.2, 3.4, 5.0, 5.4), (-31.5, .25, .7, 1.4, 2.7, 6.2), (-34.0, .08, .16, .3, .5, 6.9)]
    low, high = [], []
    for z, k, b, w, d, y in lines:
        rake = lambda f: z + (0 if z > -25 else (1 - f) * (3.6 if z < -33 else 2.2))
        low.append([(-w, .35, rake(.5)), (-b, -1.9, rake(.2)), (-k, -3.0, rake(0)), (k, -3.0, rake(0)), (b, -1.9, rake(.2)), (w, .35, rake(.5))])
        high.append([(-d, y, z), (-w, .35, rake(.5)), (w, .35, rake(.5)), (d, y, z)])
    out.loft('Underwater hull', red, low, smooth=False)
    out.loft('Topsides', hull, high, smooth=False)
    for s in (-1, 1):            # bulwark forward, on the sheer
        run = [(s * (d - .12), y, z) for z, _, _, _, d, y in lines[4:]]
        for a, b in zip(run, run[1:]):
            out.plate('Bulwark', hull, [a, b, (b[0], b[1] + 1, b[2]), (a[0], a[1] + 1, a[2])], (1, 0, 0), .16)
    out.prism('Working deck', deck, [(-6.2, -17), (6.2, -17), (6.2, 13), (-6.2, 13)], 3.6, 4.15)
    for z in (-9.0, 4.0):
        out.box('Hatch coaming', hull, (0, 4.9, z), (9, 1.6, 10.5))
        out.box('Hatch cover', deck, (0, 5.85, z), (9.4, .3, 10.9))
    out.prism('Forecastle', deck, [(-5.2, -21.5), (5.2, -21.5), (3.6, -27.5), (1.4, -31.5), (-1.4, -31.5), (-3.6, -27.5)], 4.2, 5.9)
    out.box('Windlass', hull, (0, 6.4, -25.5), (2.6, .9, 1.4))
    out.rod('Foremast', white, (0, 5.8, -23), (0, 14.5, -23), .22, 8, end=.12)
    # The accommodation block aft, stepped, with the bridge across the top.
    out.box('Deckhouse', white, (0, 6.7, 19.5), (12, 5.4, 11))
    out.box('Upper house', white, (0, 10.8, 19.8), (9.6, 2.9, 8.6))
    out.box('Bridge', white, (0, 13.5, 18.4), (13, 2.6, 5.2))
    out.box('Bridge roof', hull, (0, 14.95, 18.4), (13.4, .3, 5.8))
    out.box('Bridge windows', glass, (0, 13.85, 15.77), (12.2, .95, .08))
    for s in (-1, 1):
        out.box('Bridge side window', glass, (s * 6.52, 13.85, 17.6), (.08, .95, 3.0))
        for z in (16.4, 18.6, 20.8, 23.0):
            out.box('Cabin window', glass, (s * 6.02, 7.6, z), (.06, .7, .8))
        out.body('Lifeboat', red, [(20.4, .15, .3, 10.4), (21.2, .8, .7, 10.3), (24.2, .8, .7, 10.3), (25.0, .15, .3, 10.4)], 10, x=s * 5.9)
    for x in (-4, -1.4, 1.4, 4):
        out.box('Front window', glass, (x, 7.6, 13.97), (.9, .7, .06))
    out.box('Funnel', red, (0, 14.4, 23.4), (2.8, 5.0, 3.6), top=.86)
    out.box('Funnel top', hull, (0, 17.1, 23.4), (2.4, .5, 3.1))
    out.rod('Mast', white, (0, 15.1, 18.4), (0, 22.0, 18.4), .2, 8, end=.1)
    out.box('Radar', white, (0, 18.6, 18.0), (2.6, .18, .3))
    for s in (-1, 1):
        for y in (4.9, 5.5):
            out.rod('Deck rail', white, (s * 6.75, y - .1, -17), (s * 6.75, y - .1, 13.8), .05, 5, caps=False)
        for z in range(-16, 14, 5):
            out.rod('Rail stanchion', white, (s * 6.75, 3.8, z), (s * 6.75, 5.45, z), .05, 5, caps=False)
    return out


def jet_detail():
    # The blade aerial on the spine is the one detail left from the earlier fuselage; the rest of the
    # asset sat inside the present skin or, the intake lip rods, clear of it.
    out = Pieces()
    out.box('Dorsal aerial', 'airframe', (0, .93, 1.45), (.03, .20, .34), top=.8)
    return out


def regent_roof():
    """The scalloped roof over the parade ground and its glazed skirt, outward faces only."""
    out = Pieces()
    y = next(s for s in json.loads((ROOT / 'src/landmarks.js').read_text(encoding='utf-8').split(' = ', 1)[1].strip().rstrip(';'))
             if s['asset'] == 'landmark_5')['position'][1]
    cx, cz, k = 3190, -6329, .7071
    at = lambda u, v, h: (cx + (u - v) * k, y + h, cz + (u + v) * k)
    rows, cols = 72, 16
    lines = []
    for i in range(rows + 1):
        u = -126 + 252 * i / rows
        width = 38 * max(.08, min(1, (126 - abs(u)) / 38))
        line = []
        for j in range(cols + 1):
            f = -1 + 2 * j / cols
            line.append(at(u, width * f, 8 + 5 * (abs(u) / 126) ** 3 + 3.4 * (.5 + .5 * math.cos((u + 120) * math.pi / 28)) * abs(f) ** 3 + 3.5 * f * f))
        lines.append(line)
    n = cols + 1
    out.add('Scalloped parade roof', 'landmark_white', [p for line in lines for p in line],
            [(i * n + j, i * n + j + 1, (i + 1) * n + j + 1, (i + 1) * n + j) for i in range(rows) for j in range(cols)], True)
    for side, reverse in ((0, False), (cols, True)):
        top = [line[side] for line in lines]
        foot = [(x, y + 3, z) for x, _, z in top]
        if reverse:
            top, foot = top[::-1], foot[::-1]
        out.strip('Glazed perimeter', 'landmark_window', foot, top)
    for i, flip in ((0, True), (rows, False)):           # the pointed gables, closed as the sides are
        top = lines[i] if not flip else lines[i][::-1]
        out.strip('Glazed gable', 'landmark_window', [(x, y + 3, z) for x, _, z in top], top)
    return out


def gorey_shoulder():
    """Rock between the top of the slope and the foot of Mont Orgueil's curtain, which stood open."""
    found = {f['id']: f for f in json.loads((ROOT / 'assets/east_coast_geometry.json').read_text())}
    outer = clockwise(found[166410471]['points'])
    cx, cz, a = 2180, -11853, math.radians(82.8)
    lat = lambda p: 49.2080555556 + (-p[0] * math.sin(a) - (p[1] + 1100) * math.cos(a)) / (111320 * .85)
    ward = lambda p: SEA + 15 + max(0, min(1, (lat(p) - 49.19890) / .00105)) * 19
    rim = [(cx + (x - cx) * 1.09, cz + (z - cz) * 1.09) for x, z in outer]
    out = Pieces()
    near = [(x, ward((x, z)) - 1.8, z) for x, z in rim]
    far = [(x, ward((x, z)) - 1.0, z) for x, z in offset_loop(outer, -.6)]
    out.strip('Rock shoulder', 'gorey_rock', near + near[:1], far + far[:1])
    return out


def assets():
    return {'asraam': asraam(), 'hind': hind(), 'gpu_cart': gpu_cart(), 'practice_ship': practice_ship(), 'jet_detail': jet_detail()}


def fences():
    out = Pieces()
    for s in (-1, 1):
        for x in (2.0, 3.65):
            out.box('Wing fence', 'mig_aluminium', (s * x, .13, .25), (.03, .34, 1.24))
    return out


def main_stay(side):
    """Drag stay of a main leg, from the wing's underside ahead of the leg to its lower half. Ahead,
    because the leg folds forwards: a stay behind it swings out below the belly."""
    out = Pieces()
    out.rod('Main drag stay', 'titanium', (side * 1.36, -.50, .62), (side * 1.60, -1.10, 1.17), .032, 10)
    return out


def main_door(side):
    out = Pieces()
    out.box('Main gear door', 'airframe', (side * .72, -.948, 1.2), (.025, .40, 1.30))
    return out


# Repairs to assets that otherwise stay as they are. `drop` names the Blender objects that go and
# `near` where their loose parts lie, for the preview; `move` shifts the asset with its hinge.
REPAIRS = {
    # The nose leg hung in the open 60 cm ahead of the intake, joined to nothing. Behind the lip its
    # top is inside the skin, and stowed it is clear of the duct.
    'jet_gear_nose': dict(move=(0, 0, 1.2)),
    'jet_door_nose': dict(move=(0, -.172, 1.4)),
    'jet_gear_main_l': dict(drop=('Main drag stay',), near=[(-1.44, -.92, 1.62)], add=lambda: main_stay(-1)),
    'jet_gear_main_r': dict(drop=('Main drag stay',), near=[(1.44, -.92, 1.62)], add=lambda: main_stay(1)),
    'jet_door_main_l': dict(drop=('Main gear door',), everything=True, add=lambda: main_door(-1), move_hinge=(0, .112, 0)),
    'jet_door_main_r': dict(drop=('Main gear door',), everything=True, add=lambda: main_door(1), move_hinge=(0, .112, 0)),
    'mig15': dict(drop=('Wing fence',), near=[(s * x, .13, .25) for s in (-1, 1) for x in (2.0, 3.65)], add=fences),
    'landmark_2': dict(add=gorey_shoulder),
    'landmark_5': dict(drop=('Scalloped parade roof', 'Glazed perimeter'), open_parts=('landmark_window', 2304), add=regent_roof),
    'jersey_airport': dict(face_up='Terminal roof', face_up_material='airport_roof'),
}
