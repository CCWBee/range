"""St Catherine's Breakwater: a coursed granite arm on a tipped mound, a high walk to the sea and a wide low deck to the bay."""
import math

import numpy as np

from landmarks.kit import FAR, MOST, NEAR, Site
from landmarks.sites._east_shared import AWAY, densify, strip, thrift

SIDE = 'east'


def build():
    s = Site("St Catherine's Breakwater", (-44, -12397), near=750, middle=3400)
    path = [tuple(q) for q in s.line(175072229)][:9]                         # the walk; the bay is on its right
    # The light at the head is one of the chart's, which the page already flashes; the mast is set round it.
    light = np.array([108. - s.x, -12662. - s.z])
    out = light - path[-1]
    out /= np.hypot(*out)
    path.append(tuple(light - out * 4))
    length = sum(math.dist(a, b) for a, b in zip(path, path[1:]))
    rise = lambda full, root: (lambda d: float(np.interp(d, [0, 26, 78], [root, root + .4 * (full - root), full])))
    high, deck = rise(11.6, 7.2), rise(8.6, 6.2)
    wide = lambda full: (lambda d: float(np.interp(d, [0, 40], [full * .62, full])))
    r = np.random.default_rng(8)
    lumps = r.uniform(-1, 1, (2, 400))
    wave = lambda k, size, about: (lambda d: about + size * float(np.interp(d / 9., np.arange(400), lumps[k])))
    # From the open sea over the top to the bay: (offset, height) and what lies between that edge and the next.
    edges = [(-13., -6., 'rock'), (-4.1, wave(0, .5, 1.6), 'granite'), (-3.1, lambda d: high(d) + 1.35, 'coping'), (-2.2, lambda d: high(d) + 1.35, 'granite'),
             (-2.2, high, 'paving'), (2.1, high, 'coping'), (2.6, high, 'granite'), (2.9, deck, 'paving'), (wide(10.7), deck, 'coping'), (wide(11.3), deck, 'granite'),
             (wide(12.5), wave(1, .5, .9), 'rock'), (20., -6., None)]
    for levels, step in ((NEAR, 14.), (AWAY, 62.)):
        line = densify(path, step)
        with s.only(levels):
            for a, b in zip(edges, edges[1:]):
                kind = a[2]
                if levels == AWAY and kind == 'coping':
                    kind = 'granite'
                strip(s, kind, line, b[:2], a[:2], crease=50 if kind == 'rock' else 30)
    # The root, closed against the land.
    # ---- the head: a round bastion at the deck's height with the high walk's drum on it, and the light.
    a, b = np.array(path[-2]), np.array(path[-1])
    d = (b - a) / math.dist(a, b)
    n = np.array([-d[1], d[0]])
    c = tuple(light + n * 3.5)
    t = tuple(light)
    for levels, sides in ((NEAR, 22), (AWAY, 12)):
        with s.only(levels):
            s.revolve('rock', c, [(26., -8.), (14.5, 1.), (10.4, 1.5)], sides, cap=False)
            s.revolve('granite', c, [(10.4, 0.), (9.3, 8.6), (9.3, 9.5), (8.6, 9.5), (8.6, 8.7)], sides, cap=False)
            s.revolve('paving', c, [(8.7, 8.7), (.01, 8.7)], sides, cap=False)
            s.revolve('granite', t, [(5.3, 8.5), (5., 12.95), (4.4, 12.95), (4.4, 11.7)], sides, cap=False)
            s.revolve('paving', t, [(4.5, 11.7), (.01, 11.7)], sides, cap=False)
            s.revolve('white', t, [(1.55, 11.6), (1.3, 14.6), (1.6, 14.7), (1.6, 15.)], 14 if levels == NEAR else 8)
    x, z = t
    with s.only(MOST):
        for i in range(4):
            q = i * math.pi / 2 + .4
            s.rod('metal_white', (x + .75 * math.cos(q), 14.9, z + .75 * math.sin(q)), (x + .35 * math.cos(q), 17.5, z + .35 * math.sin(q)), .07, sides=4)
    with s.only(NEAR):
        for y, w in ((15.8, .64), (16.7, .5)):
            for i in range(4):
                q, k = i * math.pi / 2 + .4, (i + 1) * math.pi / 2 + .4
                s.rod('metal_white', (x + w * math.cos(q), y, z + w * math.sin(q)), (x + w * math.cos(k), y, z + w * math.sin(k)), .04, sides=3)
    s.revolve('metal_white', t, [(.55, 17.4), (.55, 17.6)], 8)
    s.revolve('lantern', t, [(.3, 17.6), (.3, 18.3)], 8)
    s.parts[-1]['glow'] = .25
    s.flood((x + 4 * n[0], 12.1, z + 4 * n[1]), (x, 13.6, z), 60, 70)
    # ---- lamp posts along the wall of the walk, over the deck; flights of steps up to the walk between them.
    line = densify(path, 4.)
    run = np.r_[0, np.cumsum([math.dist(p, q) for p, q in zip(line, line[1:])])]
    way = lambda v: (np.array([np.interp(v, run, [p[0] for p in line]), np.interp(v, run, [p[1] for p in line])]))
    for v in np.arange(24, length - 6, 43.):
        p, q = way(v), way(v + 1.)
        e = (q - p) / math.dist(p, q)
        m = p + np.array([-e[1], e[0]]) * 3.5
        y = deck(v)
        with s.only(NEAR):
            s.rod('metal_dark', (m[0], y, m[1]), (m[0], y + 5.6, m[1]), .09, .06, 3)
        f = p + np.array([-e[1], e[0]]) * 4.4
        with s.only(NEAR):
            s.box('metal_dark', (f[0], y + 5.7, f[1]), (.5, .14, .9), math.degrees(math.atan2(e[1], e[0])))
            s.box('lantern', (f[0], y + 5.58, f[1]), (.34, .12, .6), math.degrees(math.atan2(e[1], e[0])))
            s.parts[-1].update(tint=(1., .72, .42), glow=.9)
        s.lamp((f[0], y + 5.45, f[1]), 170)
        s.flood((f[0], y + 5.4, f[1]), (m[0], y, m[1]), 330, 80)
    with s.only(NEAR):
        for v in np.arange(95, length - 40, 170.):
            p, q = way(v), way(v + 1.)
            e = (q - p) / math.dist(p, q)
            w = np.array([-e[1], e[0]])
            for k in range(6):
                m = p + e * k * .62 + w * 3.5
                s.box('granite', (m[0], deck(v) + .25 + k * .25, m[1]), (.62, .5 + k * .5, 1.5), math.degrees(math.atan2(e[1], e[0])), bottom=False)
    for v in np.arange(8, length, 26.):
        p = way(v)
        s.leave_bare(p[0] + 4, p[1], 17)
    s.removes = ['landmark_6']
    s.sources += ['OpenStreetMap: the two footways 175072229 and 301125693, and the light at the head, white, 18 m above the sea', "Jersey historic environment record: begun 1847, granite, of two levels", 'Photographs on Wikimedia Commons, looked at only']
    s.estimates += ['The levels: walk 11.6 m above the sea, parapet 13, deck 8.6, and the ramp at the root', 'The mound, the lamp posts and the steps', 'Its length is the map\'s, not the 2,665 ft in print']
    return [thrift(s)]
