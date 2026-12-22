"""Aircraft, ship and airfield shapes: rebuilt assets and repairs to parts of others. Pure geometry
(tools/shapes.py); tools/preview_models.py draws it and tools/model_coast.py puts it into the blend.

Body frame: +X right wing, +Y up, -Z nose. Metres.

Sources
  Mi-24: fuselage 17.5 m, 6.5 m across the stub wings, 17.2 m main rotor, retractable undercarriage,
    three-bladed tail rotor on the left of the fin (Wikipedia, Mil Mi-24). Sections by eye.
  ASRAAM: 2.9 m by 166 mm (MBDA product sheet, as before).
  MiG-15 and Tu-95MS: length and span as published, the rest by eye; see their functions.
  Tug, Land Rover and crash tender: typical of their kinds, by eye, not one make's figures.
  Bowser: a two-axle airfield refueller, typical of its kind, by eye.
  Control tower: 39.2 m high (Wikipedia, List of tallest buildings and structures in Jersey) and 14.1 m
    across at its widest (OpenStreetMap way 178479976). The heights and widths between are read off a
    photograph taken from below (Wikimedia Commons, Jersey Airport control tower.jpg, 2012), so they are
    estimates. The centre at its foot is way 178479977; two storeys, their height by eye.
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
        out.plate('Canopy frame', green, [(-.62, y, z), (-.46, y + .49, z), (0, y + .69, z), (.46, y + .49, z), (.62, y, z)], (0, 0, 1), .07)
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


def foil(x, y, front, chord, thick, n=7):
    """One wing section at span station x, leading edge at `front`: a closed ring, round at the nose."""
    rise = lambda t: thick * (1.48 * math.sqrt(t) - .63 * t - 1.76 * t ** 2 + 1.42 * t ** 3 - .5 * t ** 4)
    t = [(1 - math.cos(math.pi * k / (n - 1))) / 2 for k in range(n)]
    return [(x, y + rise(v), front + chord * v) for v in t] + [(x, y - rise(v), front + chord * v) for v in t[-2:0:-1]]


def mig15():
    """10.1 m long and across, wings swept 35 degrees with two degrees of droop, tailplane two thirds up
    the fin. Dimensions: Wikipedia, Mikoyan-Gurevich MiG-15."""
    out = Pieces()
    skin, dark, glass = 'mig_aluminium', 'weapon_dark', 'fleet_glass'
    out.body('Fuselage', skin, [(-5.05, .60, .60, 0), (-4.8, .69, .68, 0), (-4.1, .76, .82, .08), (-2.6, .80, .90, .12), (-1, .80, .90, .06),
                                (1, .75, .80, 0), (3, .58, .62, .02), (4.9, .40, .42, .04), (5.05, .38, .40, .04)], 28)
    out.body('Intake', dark, [(-5.075, .53, .53, 0), (-5.04, .53, .53, 0)], 24)
    out.box('Intake splitter', skin, (0, 0, -5.08), (.12, 1.08, .06))
    out.body('Jet pipe', dark, [(5.04, .32, .34, .04), (5.08, .30, .32, .04)], 20)
    out.ellipsoid('Canopy', glass, (0, .93, -2.35), (.44, .50, 1.15), 18, 10)
    out.body('Canopy fairing', skin, [(-1.9, .30, .30, .98), (-.9, .24, .26, .92), (.6, .06, .08, .82)], 14)
    out.plate('Windscreen bow', skin, [(-.44, .93, -2.85), (-.33, 1.31, -2.85), (0, 1.45, -2.85), (.33, 1.31, -2.85), (.44, .93, -2.85)], (0, 0, 1), .05)
    droop = lambda x: -.05 - (x - .6) * .035
    for s in (-1, 1):
        out.loft('Wing', skin, [foil(s * x, droop(x), front, chord, t) for x, front, chord, t in ((.55, -1.95, 2.75, .30), (3.0, -.24, 2.05, .22), (4.95, 1.13, 1.5, .13), (5.04, 1.35, 1.1, .05))])
        for x in (2.0, 3.65):
            front = -1.95 + (x - .55) * .70
            out.plate('Wing fence', skin, [(s * x, droop(x), front + .05), (s * x, droop(x) + .32, front + .45), (s * x, droop(x) + .30, front + 1.75), (s * x, droop(x), front + 1.95)], (1, 0, 0), .035)
        out.loft('Tailplane', skin, [foil(s * x, 2.22, front, chord, t) for x, front, chord, t in ((.02, 3.35, 1.15, .11), (1.75, 4.55, .72, .06))])
        out.rod('Cannon', dark, (s * .38, -.52, -4.5), (s * .38, -.54, -5.35), .042, 8)
    fin = [foil(0, 0, front, chord, t) for front, chord, t in ((1.75, 3.0, .20), (3.35, 1.55, .14), (4.05, 1.0, .07))]
    heights = (.45, 2.25, 3.15)
    out.loft('Fin', skin, [[(y, h, z) for _, y, z in ring] for ring, h in zip(fin, heights)])
    return out


def bear():
    """Tu-95MS: 46.2 m long, 50.1 m across, wings swept 35 degrees. Dimensions: Wikipedia, Tupolev Tu-95;
    the sections, the 2.9 m fuselage and the nacelles are by eye. The propellers are the bear_prop asset,
    set on the four nacelles by src/engagement.js at z -8.5 (inner) and -4 (outer)."""
    out = Pieces()
    skin, glass, metal, dark = 'fleet_grey', 'fleet_glass', 'fleet_metal', 'weapon_dark'
    out.body('Fuselage', skin, [(-22.6, .72, .72, -.30), (-21.4, 1.02, 1.06, -.18), (-19.4, 1.32, 1.42, 0), (-17, 1.45, 1.5, .02), (-10, 1.45, 1.45, 0),
                                (6, 1.45, 1.45, 0), (12, 1.22, 1.30, .14), (17, .86, .98, .40), (20.4, .62, .72, .56)], 28)
    out.ellipsoid('Nose radome', metal, (0, -.32, -22.6), (.73, .73, 1.4), 24, 10)
    out.rod('Refuelling probe', skin, (0, .62, -21.6), (0, .82, -24.9), .10, 8, end=.05)
    # The flight deck stands up from the nose, glazed at the front and sides.
    out.body('Flight deck', skin, [(-19.9, .30, .14, 1.12), (-19.0, .86, .52, 1.22), (-17.6, 1.0, .62, 1.28), (-15.2, .84, .52, 1.12), (-12.6, .30, .20, 1.24)], 20)
    out.body('Windscreen', glass, [(-19.7, .44, .25, 1.145), (-19.0, .885, .55, 1.22), (-18.55, .93, .58, 1.24)], 20)
    out.box('Windscreen post', skin, (0, 1.60, -19.05), (.07, .42, .12))
    for s in (-1, 1):
        for z in (-18.15, -17.45):
            out.box('Side window', glass, (s * .925, 1.50, z), (.13, .34, .5))
    out.ellipsoid('Ventral radome', metal, (0, -1.35, -13.4), (.95, .62, 1.9), 18, 8)
    # The tail gunner's glazing over a pair of cannon.
    out.body('Tail position', skin, [(20.2, .62, .72, .56), (21.3, .52, .58, .60), (21.9, .34, .40, .52)], 18)
    out.ellipsoid('Tail glazing', glass, (0, .98, 20.95), (.42, .44, .75), 14, 8)
    for s in (-1, 1):
        out.rod('Tail cannon', dark, (s * .13, .44, 21.7), (s * .13, .44, 22.9), .05, 8)

    lead = lambda x: -8.2 + x * .72
    chord = lambda x: 8.6 - x * .212
    for s in (-1, 1):
        out.loft('Wing', skin, [foil(s * x, .22 + .012 * x, lead(x), chord(x), t, 9) for x, t in ((.9, .56), (7, .44), (14, .32), (24.2, .15), (25.05, .06))])
        for x in (4.6, 10.5, 18.2):
            out.plate('Wing fence', skin, [(s * x, .3 + .012 * x, lead(x) + .1), (s * x, .92 + .012 * x, lead(x) + .8), (s * x, .84 + .012 * x, lead(x) + chord(x) * .8), (s * x, .3 + .012 * x, lead(x) + chord(x) * .92)], (1, 0, 0), .06)
        out.loft('Tailplane', skin, [foil(s * x, .95, 15.0 + x * .80, 4.4 - x * .27, t) for x, t in ((.3, .24), (7.2, .09), (7.35, .03))])
        for x, front, back in ((7, -8.05, 8.6), (14, -3.55, 6.6)):
            long = back - front
            out.body('Engine nacelle', skin, [(front, .62, .62, .2), (front + .7, .74, .86, .10), (front + 2.6, .84, 1.02, .02), (front + 6, .84, 1.05, 0),
                                              (front + long * .72, .66, .78, .10), (front + long * .92, .30, .36, .20), (back, .06, .08, .24)], 18, x=s * x)
            out.body('Spinner', metal, [(front - 1.75, .05, .05, .2), (front - 1.5, .24, .24, .2), (front - .95, .43, .43, .2), (front - .05, .56, .56, .2)], 16, x=s * x)
            out.box('Chin intake', dark, (s * x, -.50, front + .36), (.86, .30, .42))
            for side in (-1, 1):
                out.rod('Exhaust', dark, (s * x + side * .70, .30, front + 3.0), (s * x + side * .98, .28, front + 3.9), .24, 10)
    fin = [[(y, h, z) for _, y, z in foil(0, 0, front, c, t)] for h, front, c, t in ((.8, 11.4, 8.6, .40), (2.2, 13.2, 6.7, .34), (7.4, 17.5, 3.5, .16), (7.6, 17.9, 2.7, .06))]
    out.loft('Fin', skin, fin)
    return out


def vehicle(cab, bonnet, wheels, radius, extras=()):
    """An airfield vehicle from its cab and body boxes: (centre z, centre y, width, height, length)."""
    out = Pieces()
    body = 'hangar'
    z, y, w, h, l = bonnet
    out.box('Body', body, (0, y, z), (w, h, l))
    z, y, w, h, l = cab
    out.box('Cab', body, (0, y, z), (w, h, l), top=.90)
    # Glass stands just proud of the tapering cab, on all four sides.
    out.box('Cab glass', 'glass', (0, y + h * .14, z), (w * .975, h * .42, l * .975 + .03), top=.955)
    half = max(w, bonnet[2]) / 2           # clear of the wider of the cab and the body
    for wz in wheels:
        for x in (-1, 1):
            out.rod('Wheel', 'dark', (x * (half - .22), radius, wz), (x * (half + .04), radius, wz), radius, 14)
    for name, material, centre, size in extras:
        out.box(name, material, centre, size)
    return out


def tractor():
    """An aircraft tug: a low heavy body with a small cab at the back, 4.4 m long."""
    return vehicle((1.0, 1.45, 1.7, 1.0, 1.35), (0, .75, 2.0, .75, 4.4), (-1.35, 1.35), .48,
                   (('Front bumper', 'dark', (0, .55, -2.26), (2.0, .3, .14)), ('Rear bumper', 'dark', (0, .55, 2.26), (2.0, .3, .14)),
                    ('Grille', 'dark', (0, .85, -2.205), (1.2, .35, .02)), ('Tow hitch', 'dark', (0, .5, 2.42), (.18, .14, .3)), ('Beacon', 'glass', (0, 2.0, 1.0), (.18, .14, .18))))


def landrover():
    """A long wheelbase utility vehicle, 4.6 m by 1.8 m and 2 m high."""
    return vehicle((.65, 1.45, 1.75, 1.05, 3.1), (0, .78, 1.8, .55, 4.6), (-1.45, 1.35), .39,
                   (('Front bumper', 'dark', (0, .55, -2.36), (1.8, .16, .12)), ('Grille', 'dark', (0, .82, -2.305), (.9, .3, .02)),
                    ('Spare wheel', 'dark', (0, 1.1, 2.4), (.7, .7, .2)), ('Beacon', 'glass', (0, 2.04, -.3), (.8, .1, .16))))


def fire_tender():
    """A six-wheeled airfield crash tender, 10 m long, with a roof monitor."""
    out = vehicle((-4.0, 1.95, 2.55, 1.7, 1.9), (.9, 1.75, 2.6, 2.1, 7.4), (-3.7, 1.7, 3.3), .62,
                  (('Chassis', 'dark', (0, .72, 0), (2.3, .3, 9.8)), ('Front bumper', 'dark', (0, .75, -5.02), (2.6, .35, .2)),
                   ('Locker, left', 'dark', (-1.31, 1.7, .6), (.02, 1.0, 1.3)), ('Locker, right', 'dark', (1.31, 1.7, .6), (.02, 1.0, 1.3)),
                   ('Locker, left rear', 'dark', (-1.31, 1.9, 2.5), (.02, .7, 1.3)), ('Locker, right rear', 'dark', (1.31, 1.9, 2.5), (.02, .7, 1.3)),
                   ('Monitor base', 'dark', (0, 2.95, -2.2), (.4, .3, .4)), ('Beacons', 'glass', (0, 2.86, -4.2), (1.6, .14, .2))))
    out.rod('Monitor', 'dark', (0, 3.1, -2.1), (0, 3.35, -3.5), .09, 8)
    return out


def bowser():
    """An airfield refueller, 7.6 m long: a forward cab, an oval tank on a chassis, a pump cabinet behind."""
    out = vehicle((-2.95, 1.62, 2.3, 1.65, 1.5), (-2.95, .72, 2.4, .5, 1.6), (-2.7, 1.9), .5,
                  (('Chassis', 'dark', (0, .72, .3), (1.1, .26, 6.6)), ('Front bumper', 'dark', (0, .55, -3.8), (2.4, .3, .14)),
                   ('Grille', 'dark', (0, .78, -3.755), (1.3, .3, .02)), ('Beacon', 'glass', (0, 2.52, -2.95), (1.1, .12, .18)),
                   ('Pump cabinet', 'hangar', (0, 1.35, 3.3), (2.3, 1.3, .8)), ('Pump controls', 'dark', (0, 1.45, 3.705), (1.7, .8, .02)),
                   ('Tank cradle', 'dark', (0, .98, .35), (1.5, .3, 4.9)), ('Walkway', 'dark', (0, 2.63, .35), (.5, .05, 4.4)),
                   ('Manhole', 'dark', (0, 2.70, -.6), (.42, .12, .42)), ('Manhole', 'dark', (0, 2.70, 1.4), (.42, .12, .42)),
                   ('Rear bumper', 'dark', (0, .6, 3.8), (2.3, .22, .12))))
    out.body('Tank', 'hangar', [(-2.05, .9, .6, 1.75), (-1.9, 1.15, .84, 1.75), (2.6, 1.15, .84, 1.75), (2.75, .9, .6, 1.75)], 24)
    for x in (-1, 1):
        out.box('Mudguard', 'dark', (x * 1.0, 1.06, 1.9), (.42, .06, 1.3))
    return out


# The tower's foot and the two-storey centre round it, in plan metres from the tower's own middle.
TOWER_AT = (363.7, -1198.6)
CENTRE_PLAN = [(358.9, -1202.2), (357.9, -1200.4), (357.7, -1199.2), (357.8, -1197.1), (359.0, -1194.8), (357.9, -1192.4), (354.5, -1193.9),
               (353.2, -1191.2), (332.9, -1199.8), (342.3, -1221.8), (361.9, -1213.5), (360.2, -1209.5), (365.0, -1207.4), (363.7, -1204.6),
               (361.8, -1204.3), (360.3, -1203.5)]


def control_tower():
    """A round clad shaft, a cone opening to a gallery, and the glazed control room under a pale roof.
    Plans at 85 per cent as the rest of the island, heights in full."""
    out = Pieces()
    k = .85
    at = lambda name, material, profile, sides=24, **o: out.revolve(name, material, (0, 0, 0), [(r * k, y) for r, y in profile], sides, **o)
    at('Shaft', 'metal', [(3.56, -.5), (3.56, 22.3)], cap_top=False)
    at('Cone', 'concrete', [(3.56, 22.3), (6.95, 32.4)], smooth=False, cap_top=False)
    at('Gallery', 'concrete', [(6.95, 32.4), (7.05, 32.75), (6.3, 33.4), (4.4, 33.45)], smooth=False, cap_top=False)
    at('Collar', 'metal', [(4.4, 33.4), (4.4, 34.85)], cap_top=False)
    at('Control room', 'glass', [(4.4, 34.85), (5.05, 37.55)], 16, smooth=False, cap_top=False)
    at('Roof', 'marking', [(5.05, 37.5), (5.25, 37.6), (5.2, 38.7), (3.9, 39.05), (.02, 39.2)], smooth=False, cap_top=False)
    for i in range(16):
        a = i * math.tau / 16
        c, s = math.cos(a) * k, math.sin(a) * k
        out.rod('Mullion', 'metal', (4.42 * c, 34.85, 4.42 * s), (5.07 * c, 37.55, 5.07 * s), .06, 4, smooth=False)
    # The stair windows, one above another up one side.
    for y in (6.0, 9.4, 12.8, 16.2, 19.6):
        out.box('Stair window', 'glass', (3.50 * k, y, 0), (.2, 2.0, 1.0))
    # The aerial frame on the roof.
    ring = [(3.2 * k * math.cos(i * math.tau / 6), 3.2 * k * math.sin(i * math.tau / 6)) for i in range(6)]
    for (x, z), (u, v) in zip(ring, ring[1:] + ring[:1]):
        out.rod('Aerial frame', 'metal', (x, 40.2, z), (u, 40.2, v), .05, 4, smooth=False, caps=False)
        out.rod('Aerial', 'metal', (x, 39.0, z), (x, 41.4, z), .04, 4, smooth=False, caps=False)
    plan = [(x - TOWER_AT[0], z - TOWER_AT[1]) for x, z in CENTRE_PLAN]
    out.prism('Centre', 'airport_render', plan, -.5, 7.2)
    out.prism('Centre roof', 'airport_roof', offset_loop(plan, .25), 7.2, 7.6, floor=True)
    # A strip of windows a storey along each long wall.
    p = clockwise(plan)
    for (ax, az), (bx, bz) in zip(p, p[1:] + p[:1]):
        long = math.dist((ax, az), (bx, bz))
        if long < 8:
            continue
        nx, nz = (bz - az) / long, -(bx - ax) / long
        for y in (2.0, 5.4):
            line = [(ax + (bx - ax) * t + nx * .05, az + (bz - az) * t + nz * .05) for t in (.08, .92)]
            out.strip('Window strip', 'glass', [(x, y - .6, z) for x, z in line], [(x, y + .6, z) for x, z in line])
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
    return {'asraam': asraam(), 'hind': hind(), 'gpu_cart': gpu_cart(), 'practice_ship': practice_ship(), 'jet_detail': jet_detail(),
            'bowser': bowser(), 'tower': control_tower(), 'mig15': mig15(), 'tu95': bear(), 'tractor': tractor(), 'landrover': landrover(), 'fire_tender': fire_tender()}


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
    'landmark_2': dict(add=gorey_shoulder),
    'landmark_5': dict(drop=('Scalloped parade roof', 'Glazed perimeter'), open_parts=('landmark_window', 2304), add=regent_roof),
    'jersey_airport': dict(face_up='Terminal roof', face_up_material='airport_roof'),
}


# ------------------------------------------------------------------ parts painted with the airframe's skin

# The skin's underside is one plan view of the aircraft from below: metres to uv, the same on both wings.
SKIN_U, SKIN_V, SKIN_SCALE = .2685, .7325, .0496
# A panel of that view with no marking on it in either skin, for the faces of a pylon.
PANEL = (1.52, .09)
PYLONS = ((2.4, .75), (3.55, 1.85), (4.65, 2.8))      # where they stand, across the span and along it
PAINTED = ('jet_pylons', 'jet_door_nose', 'jet_door_main_l', 'jet_door_main_r')


def turn(p, axis, angle):
    a = math.sqrt(sum(v * v for v in axis))
    x, y, z = (v / a for v in axis)
    c, s, d = math.cos(angle), math.sin(angle), sum(u * v for u, v in zip(p, (x, y, z))) * (1 - math.cos(angle))
    return (p[0] * c + (y * p[2] - z * p[1]) * s + x * d, p[1] * c + (z * p[0] - x * p[2]) * s + y * d, p[2] * c + (x * p[1] - y * p[0]) * s + z * d)


def skin_uv(name, corner, normal, hinge=None):
    """Where a corner of a painted part falls on the skin. A door takes the paint it covers when shut; a
    pylon's sides take the clean panel, its height running across the span."""
    x, y, z = corner
    if hinge:
        point, axis, stowed = hinge
        x, _, z = (v + o for v, o in zip(turn(tuple(v - o for v, o in zip(corner, point)), axis, stowed), point))
    else:
        side, along = min(PYLONS, key=lambda s: abs(s[0] - abs(x)))
        depth = -.45 - y
        x, z = PANEL[0] + abs(x) - side, PANEL[1] + z - along
        if abs(normal[0]) >= max(abs(normal[1]), abs(normal[2])):
            x = PANEL[0] + depth
        elif abs(normal[2]) > abs(normal[1]):
            z += depth
    return SKIN_U - SKIN_SCALE * z, SKIN_V + SKIN_SCALE * x
