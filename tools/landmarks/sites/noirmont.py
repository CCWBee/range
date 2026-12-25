"""Noirmont Point: the black and white tower on its rock, and the concrete watch tower on the slope behind."""
import math

from landmarks.kit import FAR, MOST, NEAR, Site
from landmarks.sites._west import CONCRETE, PINK, TAN, at, cliff, enclosure, oval, slitted, turned, unit
from landmarks.towers import martello

SIDE = 'west'
VINDE, MP1 = 177650031, 179252301


def build():
    v = Site('La Tour de Vinde', VINDE)
    base, height, foot, head = 6.4, 10., 4.55, 4.1
    r = lambda k: foot + (head - foot) * k
    black, white = ('render', (.035, .035, .038)), ('render', (.70, .70, .67))
    with v.only(MOST):
        for s, a, b in ((black, -.25, .39), (white, .39, .71), (black, .71, 1.)):
            v.revolve(s, (0, 0), [(r(a), base + a * height), (r(b), base + b * height)], 28, cap=False)
        v.revolve(black, (0, 0), [(head, base + 10), (head - .9, base + 10), (head - .9, base + 9.1)], 28, cap=False)
        v.revolve('concrete', (0, 0), [(head - .85, base + 9.1), (.01, base + 9.1)], 28, cap=False)
        v.revolve('metal_white', (0, 0), [(1., base + 9.1), (1., base + 11.1), (.7, base + 11.25)], 12)
        for i in range(4):
            a, b = unit(45 + 90 * i)
            v.rod('metal_white', (a * .6, base + 11.2, b * .6), (a * .6, base + 12.6, b * .6), .05, sides=4)
        # The walled platform under the door, on the landward side.
        enclosure(v, TAN, oval(at((0, 0), 225, foot + 1.9, 0)[::2], 3.6, 3.6, n=14), base - 4, base + 2.2, base + .9, .5)
        for a in (100, 215, 330):
            v.pane('dark', at((0, 0), a, r(.56), base + 5.6), unit(a), (.7, .9), .08)
        with v.only(NEAR):
            for a in (238, 242):
                v.rod('metal_grey', at((0, 0), a, foot + .15, base + 1), at((0, 0), a, head + .3, base + 10.6), .04, sides=4)
    with v.only(FAR):
        for s, a, b in ((black, -.25, .39), (white, .39, .71), (black, .71, 1.)):
            v.revolve(s, (0, 0), [(r(a), base + a * height), (r(b), base + b * height)], 10, cap=b == 1)
        v.box('metal_white', (0, base + 10.6, 0), (1.8, 1.6, 1.8))
    v.revolve('lantern', (0, 0), [(.45, base + 11.25), (.45, base + 12.1)], 8)
    v.parts[-1]['glow'] = 1.
    v.lamp((0, base + 11.6, 0), 900, (1., .93, .80))
    cliff(v, oval((1, 1), 21, 13.5, 62, 26, .06), lambda x, z: 6.9 - .018 * (x * x + z * z) ** .5 * abs(x * .47 + z * .88), 1.2, -4., 1., 3)
    v.clear(v.outline(VINDE), 3)
    v.leave_bare(0, 0, 24)
    v.removes = ['landmark_7']
    v.sources += ['OpenStreetMap way 177650031: 10.7 m across, 10 m high', 'The light 18 m above the sea, as published', 'Photographs on Wikimedia Commons, looked at only: bands, platform, light']
    v.estimates += ['The rock 6.4 m above the sea, so that the light stands at its published height']

    m = Site('Noirmont watch tower', MP1)
    top, radius = 35., 6.1
    o = m.outline(MP1)
    low = m.foot(o)
    slitted(m, (0, 0), radius, top, low, 45., [top - 4.4 - 2.7 * i for i in range(4)])
    m.revolve(CONCRETE, (0, 0), [(radius, top), (radius - 1.5, top), (radius - 1.5, top - 1.)], 24, cap=False)
    m.revolve('concrete', (0, 0), [(radius - 1.45, top - 1.), (.01, top - 1.)], 24, cap=False)
    # The stair block runs back into the hill.
    block = turned(at((0, 0), 225, 8.2, 0)[::2], (10.5, 7.6), 45.)
    enclosure(m, CONCRETE, block, min(low, m.foot(block)), top - 1.2, top - 1.9, .5, coping='concrete', floor='concrete')
    with m.only(NEAR):
        for i in range(14):
            p = at((0, 0), i * 360 / 14, radius - .5, top)
            q = at((0, 0), (i + 1) * 360 / 14, radius - .5, top)
            m.rod('metal_grey', p, (p[0], top + 1.05, p[2]), .035, sides=4)
            m.rod('metal_grey', (p[0], top + 1.05, p[2]), (q[0], top + 1.05, q[2]), .03, sides=4)
    m.clear(o, 3)
    m.leave_bare(0, 0, 14)
    m.sources += ['OpenStreetMap way 179252301: 14.4 m across', 'Its plaque: about 16 m from the basement', 'Photographs on Wikimedia Commons, looked at only: four slits to seaward, the block behind']
    m.estimates += ['Roof 35 m above the sea, level with the head of the slope']
    return [v, m]
