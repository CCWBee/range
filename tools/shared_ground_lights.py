"""The airfield's lamps as one table, fitted to the drawn thresholds.

    python tools/shared_ground_lights.py

Writes rebuild/shared/ground/lights.json. Ground distances are at the drawn 0.85 scale; lamp heights are true.
"""
import json, math
import numpy as np
from shapely.geometry import Polygon, Point
from shapely.ops import unary_union
from shared_ground_site import *

WHITE, GREEN, RED, BLUE, YELLOW = range(5)
PALETTE = {'white': [1, .80, .56], 'green': [.05, 1, .42], 'red': [1, .055, .02], 'blue': [.06, .22, 1], 'yellow': [1, .60, .06]}
# Beam: brightness on the axis in candela, half widths across and up to half brightness, the axis' tilt up and toe-in.
# `listed` says what the current aeronautical publication gives: text (its tables), chart (read off its aerodrome
# chart) or none. A kind it does not list is off. `standard` names what comes from the general aerodrome standard.
KINDS = {
    'edge':        dict(on=True, listed='text', beam=[10000, 6.5, 3.5, 3.5, 0], omni=50, standard='brightness, beam'),
    'centre':      dict(on=True, listed='text', beam=[5000, 5, 3.5, 3.5, 0], omni=0, standard='where the colours change, brightness, beam'),
    'threshold':   dict(on=True, listed='text', beam=[10000, 5.5, 4.5, 5.5, 0], omni=0, standard='number, brightness, beam'),
    'wingbar':     dict(on=True, listed='text', beam=[10000, 7, 5, 5.5, 0], omni=0, standard='five a side, brightness, beam'),
    'identifier':  dict(on=True, listed='text', beam=[8000, 10, 5, 3, 0], omni=0, flash=[1.0, .02], standard='flash rate, brightness, beam'),
    'end':         dict(on=True, listed='text', beam=[2500, 6, 2.25, 2.5, 0], omni=0, standard='number, brightness, beam'),
    'extremity':   dict(on=True, listed='text', beam=None, omni=50, standard='brightness; places across the runway are ours'),
    'west area':   dict(on=True, listed='chart', beam=None, omni=10, standard='spacing, brightness'),
    'approach':    dict(on=True, listed='text', beam=[20000, 10, 5.5, 6, 0], omni=0, standard='one, two and three lamps by distance, crossbar places and widths, brightness, beam'),
    'slope':       dict(on=True, listed='text', beam=[24000, 8, 5, 3, 0], omni=0, standard='unit angles and spacing, brightness; the side of runway 26 is from the chart'),
    'taxi centre': dict(on=True, listed='text', beam=[110, 14, 5, 3, 0], omni=8, standard='spacing, brightness'),
    'taxi edge':   dict(on=True, listed='text', beam=None, omni=5, standard='spacing, brightness'),
    'stop bar':    dict(on=True, listed='text', beam=[200, 14, 5, 3, 0], omni=0, standard='spacing, brightness; places are from the chart to about five metres'),
    'runway guard': dict(on=False, listed='none', beam=[3000, 10, 5, 3, 0], omni=0, flash=[1.0, .5], standard='all of it'),
    'edge before threshold': dict(on=False, listed='none', beam=[2500, 6.5, 3.5, 3.5, 0], omni=0, standard='all of it: red towards the approach'),
}
ELEVATED, FLUSH = .35, .02

def table():
    ground = json.load(open(f'{HOME}/source/approach.json')); g0, gs, G = ground['first'], ground['step'], ground['ground']
    rows = []; names = list(KINDS)
    A08, A26 = ALONG, -ALONG   # the way each runway points; its lamps face the other way, at the aircraft coming in
    def add(kind, p, height, facing=None, front=-1, back=-1, angle=0, mast=0):
        yaw = 0 if facing is None else math.degrees(math.atan2(facing[0], -facing[1])) % 360
        rows.append([names.index(kind), round(float(p[0]), 3), round(float(height), 3), round(float(p[1]), 3), round(yaw, 2), front, back, round(angle, 3), round(mast, 2)])
    half = WIDTH / 2

    # Edge: 60 m apart, from the 08 threshold to the far end; white both ways once past each threshold.
    for k in range(int((LENGTH - THR08) / (60 * SCALE)) + 1):
        s = THR08 + 60 * SCALE * k
        for side in (-1, 1):
            add('edge', place(s, side * (half + .6)), ELEVATED, -A08, WHITE, WHITE if s < THR26 + 1 else -1)
            if s > THR26 + 1: add('edge before threshold', place(s, side * (half + .6)), ELEVATED, -A26, RED)
    # Centreline: 15 m apart; to an aircraft on the runway, white, then red and white in turn from 900 m, red from 300 m.
    def code(left, k): return RED if left <= 300 * SCALE + .01 else ((RED if k % 2 else WHITE) if left <= 900 * SCALE + .01 else WHITE)
    for k in range(int((LENGTH - THR08 - 1) / (15 * SCALE)) + 1):
        s = THR08 + 15 * SCALE * k
        add('centre', place(s), FLUSH, -A08, code(LENGTH - s, k), code(s - THR08, k) if s < THR26 + 1 else -1)
    # Thresholds, their wing bars, and the two identifiers outside the bars of 08.
    for s, way in ((THR08, A08), (THR26, A26)):
        for u in np.linspace(-half + .9, half - .9, 16): add('threshold', place(s, u), FLUSH, -way, GREEN)
        for side in (-1, 1):
            for k in range(5): add('wingbar', place(s, side * (half + 1.2 + 2.5 * SCALE * k)), ELEVATED, -way, GREEN)
            if s == THR08: add('identifier', place(s, side * (half + 1.2 + 2.5 * SCALE * 5.4)), .9, -way, WHITE)
    # Ends: runway 08 ends at the far pavement edge, runway 26 at the 08 threshold.
    for s, way in ((LENGTH - .5, A08), (THR08 + .8, A26)):
        for u in np.linspace(-half + 2.7, half - 2.7, 8): add('end', place(s, u), FLUSH, -way, RED)
    for s in (-.8, LENGTH + .8):
        for u in (-half - .6, -half * .5, half * .5, half + .6): add('extremity', place(s, u), ELEVATED, None, RED)
    # Approach lamps stand level with the threshold, on masts where the ground falls away.
    def approach(threshold, way, metres, bar, across=None):
        s = threshold + (metres * SCALE if way is A26 else -metres * SCALE)
        for u in bar:
            on = -.5 < s < LENGTH + .5
            i = (s - g0) / gs; g = float(np.interp(i, range(len(G)), G)) if not on else 0
            y = FLUSH if on else max(.45, g + .45)
            add('approach', place(s, u * SCALE), y, -way, WHITE, mast=0 if on else y - g)
    for k in range(1, 31):
        d = 914 * k / 30; n = 1 if d <= 305 else 2 if d <= 610 else 3
        if k % 5 or k == 30: approach(THR26, A26, d, [(i - (n - 1) / 2) * 1.5 for i in range(n)])
    for k in range(1, 6):
        d = 914 * k / 6; wide = 30 * (d + 300) / 600     # ends lie on lines that meet 300 m past the threshold
        m = int(round(wide / 2 / 2.7)); approach(THR26, A26, d, [i * wide / 2 / m for i in range(-m, m + 1)])
    for k in range(1, 6): approach(THR08, A08, 33 * k, [0])
    approach(THR08, A08, 165, [i * 2.7 for i in (-5, -4, -3, -2, -1, 1, 2, 3, 4, 5)])
    # Slope indicators: four boxes, the nearest set steepest; both sides of 08, the north side of 26.
    for threshold, way, metres, sides in ((THR08, A08, 325, (-1, 1)), (THR26, A26, 306, (-1,))):
        s = threshold + (metres * SCALE if way is A08 else -metres * SCALE)
        for side in sides:
            for k, angle in enumerate((3 + 1 / 2, 3 + 1 / 6, 3 - 1 / 6, 3 - 1 / 2)):
                add('slope', place(s, side * (half + (15 + 9 * k) * SCALE)), .9, -way, WHITE, RED, angle)
    # Taxiway centrelines: green, and green and yellow in turn between the runway and its holding point.
    hold = holds(); reach = {'A': 'A1', 'B': 'B1', 'F': 'F'}; seen = []
    for name, line in taxiways():
        if name in 'DEGM': continue
        d = np.r_[0, np.cumsum(np.hypot(*np.diff(line, axis=0).T))]
        def at(t): return np.array([np.interp(t, d, line[:, 0]), np.interp(t, d, line[:, 1])])
        t = 0.; n = 0; limit = runway_of(hold[reach[name]][0])[1] if name in reach else 0
        s_hold = runway_of(hold[reach[name]][0])[0] if name in reach else 0
        while t <= d[-1]:
            a, b = at(max(0, t - 6)), at(min(d[-1], t + 6)); p = at(t); way = (b - a) / max(np.hypot(*(b - a)), 1e-6)
            u, v = p - a, b - p; bend = abs(math.degrees(math.atan2(u[0] * v[1] - u[1] * v[0], u @ v))) if t > 1 and t < d[-1] - 1 else 0
            s, across = runway_of(p)
            if across > half * .15 and all((p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2 > 9 for q in seen):
                inside = across < limit and abs(s - s_hold) < 330
                add('taxi centre', p, FLUSH, way, YELLOW if inside and n % 2 else GREEN, YELLOW if inside and n % 2 else GREEN); seen.append(p); n += 1
            t += 15 * SCALE * (.5 if bend > 5 else 1)
    # Blue along every taxiway and apron edge, a metre out; red round the pavement west of the 08 threshold.
    field = unary_union([Polygon(p['points'], p['holes']).buffer(0) for p in PAVEMENT]).buffer(.9, join_style=2).buffer(0)
    strip = Polygon([place(-3, -half - 3), place(LENGTH + 3, -half - 3), place(LENGTH + 3, half + 3), place(-3, half + 3)])
    for poly in (field.geoms if field.geom_type == 'MultiPolygon' else [field]):
        for ring in [poly.exterior, *poly.interiors]:
            if ring.length < 60: continue
            t = 0.; c = ring
            while t < ring.length - 4:
                p = np.array(c.interpolate(t).coords[0]); a, b = (np.array(c.interpolate((t + k) % ring.length).coords[0]) for k in (-8, 8))
                u, v = p - a, b - p; bend = abs(math.degrees(math.atan2(u[0] * v[1] - u[1] * v[0], u @ v)))
                s, across = runway_of(p)
                if s < THR08 - 2 and abs(across) < 42 * SCALE + half: add('west area', p, ELEVATED, None, RED)
                elif not strip.contains(Point(p)): add('taxi edge', p, ELEVATED, None, BLUE)
                t += 30 * SCALE * (.5 if bend > 8 else 1)
    # Stop bars across every holding point, seen by an aircraft coming up to it; guard lamps beside the runway ones.
    for name, (p, away, sort, _) in hold.items():
        side = np.array([-away[1], away[0]])
        for u in np.arange(-3, 3.01) * 3 * SCALE: add('stop bar', p + side * u, FLUSH, away, RED)
        if sort == 'runway':
            for u in (-13, 13): add('runway guard', p + side * u, .5, away, YELLOW)
    return dict(
        about='Airfield lamps. Metres in the map frame; yaw is degrees clockwise from -z, the way the front beam points.',
        source=dict(name='UK Aeronautical Information Publication, EGJJ AD 2.9, 2.12 to 2.15 and chart AD 2-EGJJ-2-1', airac='2026-11-26',
                    url='https://www.aurora.nats.co.uk/htmlAIP/Publications/2026-11-26-AIRAC/html/eAIP/EG-AD-2.EGJJ-en-GB.html'),
        columns=['kind', 'x', 'y', 'z', 'yaw', 'front', 'back', 'angle', 'mast'],
        palette=[dict(name=k, rgb=v) for k, v in PALETTE.items()],
        kinds=[dict(name=k, **v) for k, v in KINDS.items()], rows=rows)

def write():
    t = table(); body = t.pop('rows'); head = json.dumps(t, indent=1)
    with open(f'{HOME}/lights.json', 'w', encoding='utf8', newline='\n') as f:
        f.write(head[:-2] + ',\n "rows": [\n' + ',\n'.join('  ' + json.dumps(r, separators=(',', ':')) for r in body) + '\n ]\n}\n')
    from collections import Counter
    c = Counter(r[0] for r in body); print('lamps', len(body), {k: c[i] for i, k in enumerate(KINDS)})
    return ['lights.json']

if __name__ == '__main__': write()
