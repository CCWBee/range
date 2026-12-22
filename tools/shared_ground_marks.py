"""Painted markings of the airfield as polygons on the map, sized by the aerodrome standard and set at the drawn thresholds.

Sizes are written in real metres and drawn at the map's scale, as the pavement is.
"""
import numpy as np
from shapely.geometry import LineString, Polygon, box
from shapely.ops import unary_union
from shapely import affinity
from shared_ground_site import *

THICK = .8   # a numeral's stroke, before it is drawn out along the runway

def numeral(c):
    """A figure three metres wide and nine long, standing on y = 0."""
    a, b, w, h = .4, .4, 3 - .8, 4.8 - .8
    def ring(x, y, w, h, r=.7): return LineString(box(x + r, y + r, x + w - r, y + h - r).buffer(r, quad_segs=6).exterior.coords)
    if c == '0': g = [ring(a, b, w, h)]
    elif c == '8': g = [ring(a, b, w, h * .52), ring(a, b + h * .52, w, h * .48)]
    elif c == '6': g = [ring(a, b, w, h * .56), LineString([(a, b + h * .3), (a, b + h - .9), (a + .3, b + h - .25), (a + .9, b + h), (a + w - .5, b + h), (a + w, b + h - .5), (a + w, b + h - .8)])]
    else: g = [LineString([(a, b + h - .9), (a + .15, b + h - .35), (a + .7, b + h), (a + w - .7, b + h), (a + w - .15, b + h - .35), (a + w, b + h - .9), (a + w, b + h * .62), (a, b), (a + w, b)])]
    shape = unary_union([q.buffer(THICK / 2, cap_style=2, join_style=1, quad_segs=6) for q in g])
    return affinity.scale(shape, 1, 9 / 4.8, origin=(0, 0))

def marks():
    """[(name, 'white' or 'yellow', polygon on the map)]"""
    out = []
    def lay(name, colour, shape, end):
        """`shape` has x to the right and y ahead of an aircraft over this end's threshold, in real metres."""
        thr, way = (THR08, 1) if end == '08' else (THR26, -1)
        def move(r):
            r = np.asarray(r); return place(thr + way * r[:, 1] * SCALE, way * r[:, 0] * SCALE)
        for g in (shape.geoms if hasattr(shape, 'geoms') else [shape]):
            out.append((name, colour, Polygon(move(g.exterior.coords), [move(i.coords) for i in g.interiors])))
    half = 22.5
    for end, before, slope in (('08', 57, 325), ('26', 91, 306)):
        lay('threshold line', 'white', box(-half, -1.8, half, 0), end)
        for side in (-1, 1):
            for k in range(6):
                x = side * (1.8 + 3.6 * k); lay('threshold stripe', 'white', box(min(x, x + side * 1.8), 6, max(x, x + side * 1.8), 36), end)
            lay('aiming point', 'white', box(min(side * 9, side * 18), slope, max(side * 9, side * 18), slope + 45), end)
            for d in (150, 450, 600): lay('touchdown zone', 'white', box(min(side * 9, side * 12), d, max(side * 9, side * 12), d + 22.5), end)
        for c, x in zip(end, (-3.75, .75)): lay('designation', 'white', affinity.translate(numeral(c), x, 48), end)
        tip = -before / 2 + 17
        lay('arrow', 'white', Polygon([(-.45, tip - 30), (.45, tip - 30), (.45, tip - 10), (1.5, tip - 10), (0, tip), (-1.5, tip - 10), (-.45, tip - 10)]), end)
    # Centreline stripes, 30 m with gaps of about 20, fitted evenly between the two numerals.
    a, b = THR08 / SCALE + 69, THR26 / SCALE - 69; n = round((b - a + 20) / 50); step = (b - a + 20) / n
    for k in range(n): lay('centreline', 'white', box(-.225, 69 + k * step, .225, 69 + k * step + 30), '08')
    for side in (-1, 1): lay('side stripe', 'white', box(min(side * 21.4, side * 22.3), 0, max(side * 21.4, side * 22.3), (THR26 - THR08) / SCALE), '08')
    for name, line in taxiways():
        out.append(('taxiway centreline', 'yellow', LineString(line).buffer(.075 * SCALE, cap_style=2)))
    for name, (p, away, sort, _) in holds().items():
        if sort == 'blocking': continue
        side = np.array([-away[1], away[0]]); wide = 11.5 * SCALE
        def bar(at, w, a, b):
            q = [p + away * (at + i * w / 2) * SCALE + side * j for i, j in ((-1, a), (1, a), (1, b), (-1, b))]
            out.append(('hold line' if sort == 'runway' else 'middle hold', 'yellow', Polygon(q)))
        if sort == 'runway':
            for at in (.9, .3): bar(at, .3, -wide, wide)
        for at in ((-.3, -.9) if sort == 'runway' else (0,)):
            for j in np.arange(-wide, wide - .1, 1.8 * SCALE): bar(at, .3, j, min(wide, j + .9 * SCALE))
    paved = unary_union([Polygon(q['points'], q['holes']) for q in PAVEMENT]).buffer(-1.5)
    for k, (p, ahead) in stands().items():
        side = np.array([-ahead[1], ahead[0]])
        # The drawn apron stops a little short of a few published stands: their stop line comes back onto it.
        while not paved.contains(LineString([p - side * 1.5, p + side * 1.5])): p = p - ahead * .25
        out.append(('stand line', 'yellow', LineString([p, p - ahead * 27]).buffer(.075, cap_style=2)))
        out.append(('stand stop', 'yellow', LineString([p - side * 1.5, p + side * 1.5]).buffer(.1, cap_style=2)))
    return out
