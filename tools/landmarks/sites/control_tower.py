"""The airport's control tower, at its mapped place with the building at its foot."""
import math

from landmarks.kit import ALL, FAR, MOST, NEAR, SEA, Site
from landmarks.sites._west import at, unit
from shapes import clockwise, offset_loop

SIDE = 'west'
PLACE = (363.7, -1198.6)
CENTRE = [(358.9, -1202.2), (357.9, -1200.4), (357.7, -1199.2), (357.8, -1197.1), (359.0, -1194.8), (357.9, -1192.4), (354.5, -1193.9), (353.2, -1191.2), (332.9, -1199.8), (342.3, -1221.8), (361.9, -1213.5),
          (360.2, -1209.5), (365.0, -1207.4), (363.7, -1204.6), (361.8, -1204.3), (360.3, -1203.5)]
PALE, CLAD, DARKER, ROOF = ('metal', (.44, .45, .46)), ('metal', (.25, .26, .275)), ('metal', (.21, .22, .235)), ('metal', (.60, .60, .58))
CAB = (.42, .72, .66)


def build():
    s = Site('Control tower', PLACE)
    g, k = -SEA, .85
    turn = lambda surface, profile, sides=24, **o: s.revolve(surface, (0, 0), [(r * k, g + y) for r, y in profile], sides, **o)
    turn(PALE, [(3.56, -1.5), (3.56, 22.3)], cap=False)
    # The head opens in rows of dark sheets.
    rows, wide = 6, lambda y: 3.56 + (6.95 - 3.56) * (y - 22.3) / 10.1
    for i in range(rows):
        a, b = 22.3 + 10.1 * i / rows, 22.3 + 10.1 * (i + 1) / rows
        with s.only(MOST):
            turn(CLAD if i % 2 else DARKER, [(wide(a), a), (wide(b), b)], cap=False)
    with s.only(FAR):
        turn(CLAD, [(wide(22.3), 22.3), (wide(32.4), 32.4)], 14, cap=False)
    turn(PALE, [(6.95, 32.4), (7.05, 32.75), (6.3, 33.4), (4.4, 33.45), (4.4, 34.85)], cap=False)
    # The cab, dim so that its people can see out: sixteen panes, a little light on the desks below them.
    s.revolve(('room', CAB), (0, 0), [(4.4 * k, g + 34.85), (5.05 * k, g + 37.55)], 16, cap=False)
    s.parts[-1]['glow'] = .16
    turn(ROOF, [(5.05, 37.5), (5.25, 37.6), (5.2, 38.7), (3.9, 39.05), (.02, 39.2)], cap=False)
    with s.only(MOST):
        for i in range(16):
            a = i * 22.5
            s.rod('metal_dark', at((0, 0), a, 4.42 * k, g + 34.85), at((0, 0), a, 5.08 * k, g + 37.55), .06, sides=3)
        for y in (6., 9.4, 12.8, 16.2, 19.6):
            s.window((3.56 * k, g + y, 0), (1, 0), (1., 1.9), 45 if y in (6., 16.2) else 0)
    with s.only(NEAR):
        for i in range(6):
            p, q = at((0, 0), i * 60, 3.2 * k, g + 40.2), at((0, 0), i * 60 + 60, 3.2 * k, g + 40.2)
            s.rod('metal_grey', p, q, .05, sides=4)
            s.rod('metal_grey', (p[0], g + 39., p[2]), (p[0], g + 41.4, p[2]), .04, sides=4)
    plan = clockwise([(x - PLACE[0], z - PLACE[1]) for x, z in CENTRE])
    s.walls('white', plan, g - 1.5, g + 7.2)
    s.prism(PALE, offset_loop(plan, .25), g + 7.2, g + 7.6, 'lead')
    for n, ((ax, az), (bx, bz)) in enumerate(zip(plan, plan[1:] + plan[:1])):
        long = math.dist((ax, az), (bx, bz))
        if long < 8:
            continue
        out = ((bz - az) / long, -(bx - ax) / long)
        count = int(long // 3.2)
        with s.only(MOST):
            for row, y in enumerate((2., 5.4)):
                for i in range(count):
                    t = (i + .5) / count
                    s.window((ax + (bx - ax) * t, g + y, az + (bz - az) * t), out, (2.3, 1.3), 80 if (i * 5 + n * 3 + row * 2) % 7 < 3 else 0, (1., .80, .55))
    s.clear(plan, 6)
    s.leave_bare(-10, -5, 22)
    s.sources += ['Structurae: 39 m high, 2008 to 2010', 'Its mapped place and the outline of the building at its foot', 'A photograph on Wikimedia Commons, looked at only: pale shaft, dark clad head, sixteen panes, pale roof']
    s.estimates += ['Heights of the head and the cab, from proportion', 'How dim the cab is, and which windows are lit']
    return [s]
