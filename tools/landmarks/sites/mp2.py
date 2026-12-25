"""The watch tower above La Corbiere, with the glazed room that was put on it later."""
from landmarks.kit import FAR, MOST, NEAR, Site
from landmarks.sites._west import CONCRETE, at, slitted, unit

SIDE = 'west'
TOWER = 179749031


def build():
    s = Site('La Corbière watch tower', TOWER)
    o = s.outline(TOWER)
    low, base, r = s.foot(o), s.land(0, 0)[1], 5.55
    top = base + 17.8
    slitted(s, (0, 0), r, top, low, 60., [top - 1.9 - 2.45 * i for i in range(6)], .55, 170.)
    s.lid('concrete', [(r * unit(a)[0], r * unit(a)[1]) for a in range(0, 360, 12)], top)
    # The room: a white sill, panes that lean out, and a white roof.
    s.revolve('metal_white', (0, 0), [(4.25, top - .1), (4.25, top + 1.)], 10, cap=False)
    s.revolve(('room', (1., .74, .45)), (0, 0), [(4.25, top + 1.), (4.75, top + 2.7)], 10, cap=False, crease=20)
    s.parts[-1]['glow'] = .3
    s.revolve('metal_white', (0, 0), [(4.75, top + 2.7), (5.2, top + 2.8), (5.2, top + 3.35), (.02, top + 3.6)], 10, cap=False, crease=20)
    s.lamp((0, top + 1.9, 0), 160, (1., .74, .45))
    with s.only(MOST):
        for i in range(10):
            s.rod('metal_white', at((0, 0), i * 36, 4.27, top + 1.), at((0, 0), i * 36, 4.78, top + 2.7), .08, sides=3)
    with s.only(NEAR):
        for i in range(16):
            p, q = at((0, 0), i * 22.5, r - .08, top), at((0, 0), i * 22.5 + 22.5, r - .08, top)
            s.rod('metal_grey', p, (p[0], top + 1.05, p[2]), .035, sides=3)
            s.rod('metal_grey', (p[0], top + 1.05, p[2]), (q[0], top + 1.05, q[2]), .03, sides=3)
    with s.only(MOST):
        s.rod(('metal', (.35, .05, .04)), (0, top + 3.5, 0), (0, top + 7.6, 0), .12, .06, 5)
        for y in (5.8, 6.7):
            for a in (0, 90):
                c, d = unit(a)
                s.rod(('metal', (.35, .05, .04)), (-c * .8, top + y, -d * .8), (c * .8, top + y, d * .8), .04, sides=3)
    s.clear(o, 3)
    s.leave_bare(0, 0, 11)
    s.sources += ['OpenStreetMap way 179749031: 13 m across, 17.8 m high', 'A photograph on Wikimedia Commons, looked at only: slits, gallery, white glazed room and red mast']
    s.estimates += ['The room 3.6 m high']
    return [s]
