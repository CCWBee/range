"""Lights for shipping, streaks on harbour water, and berths for boats.

    python tools/shared_town_sea.py

Writes sealights.json, streaks.bin.gz and berths.bin.gz. Positions and characters of the lights are mapped; every
rhythm says whether its flash lengths were mapped or assumed, and all of them want checking against a current light list.
"""
import math

import numpy as np
import shapely
from shapely.affinity import rotate, translate
from shapely.geometry import LineString, Point, Polygon, box
from shapely.ops import nearest_points, unary_union

from shared_town_common import OUT, SCALE, SEA, Table, bearing_to_frame, chance, ground, save_manifest, seed_of, write_json
from shared_town_light import read_table
from shared_town_map import walk, world

RGB = {'white': (1., .86, .66), 'red': (1., .06, .03), 'green': (.05, 1., .42), 'yellow': (1., .58, .05)}
# Lights whose rhythm a second public list gives the same way.
AGREED = {1543875398: 'Grosnez Point', 10665469633: 'La Corbiere', 1543875420: 'Sorel Point', 1543875429: "St Catherine's Breakwater", 1543875445: 'Gorey Pierhead', 1543875453: 'Mont Ube rear',
          1543875461: "Greve d'Azette front", 1543875465: 'Demie de Pas', 1543875502: 'Albert Pier rear', 1543875525: 'Noirmont Point'}
PLAIN = {10665469633: 'La Corbiere', 1543875420: 'Sorel Point', 1543875445: 'Gorey Pierhead', 1543875429: "St Catherine's Breakwater", 1543875461: "Greve d'Azette", 1543875521: 'St Aubin North Pier'}
ST_AUBIN = box(2105, -2640, 2330, -2400)


def rhythm(t):
    """Seconds on and off in turn, starting lit, and whether the lengths were mapped. An empty list burns steadily."""
    character, period = t.get('character', 'F'), float(t.get('period', 0))
    if t.get('sequence'):
        parts = [float(v.strip('() ')) for v in t['sequence'].replace('+', ',').split(',')]
        return parts, 'mapped'
    group = int(t['group']) if t.get('group', '').isdigit() else 1
    if character == 'F':
        return [], 'mapped'
    if character == 'Iso':
        return [period / 2, period / 2], 'mapped'
    if character == 'Oc':
        return [period - 1, 1.], 'assumed'
    if character == 'LFl':
        return [2., period - 2], 'assumed'
    on, every = {'VQ': (.2, .5), 'Q': (.3, 1.), 'Q+LFl': (.3, 1.)}.get(character, (.5, 2. if period >= 8 else 1.5))
    if character in ('Q', 'VQ') and not period:
        return [on, round(every - on, 3)], 'assumed'
    parts = []
    for _ in range(group if character != 'Q+LFl' else 6):
        parts += [on, round(every - on, 3)]
    if character == 'Q+LFl':
        parts += [2., 0.]
    parts[-1] = round(period - sum(parts[:-1]), 3)
    assert parts[-1] > 0, t
    return parts, 'assumed'


def candela(miles):
    """Intensity that is just seen at a nominal range in nautical miles, by Allard's law with 10 mile visibility."""
    return round(3.43e6 * 2e-7 * miles * miles * .74 ** -miles, 1)


def lights():
    out = []
    marks = world().data['seamarks']
    heights = ground([m['p'] for m in marks])
    for m, h in zip(marks, heights):
        tags = {k[len('seamark:light:'):]: v for k, v in m['t'].items() if k.startswith('seamark:light:')}
        groups = {}
        for k, v in tags.items():
            head, _, rest = k.partition(':')
            groups.setdefault(head if head.isdigit() else '', {})[rest if head.isdigit() else k] = v
        plain = groups.pop('', {})
        # A mark with an all-round light and a set of sectors carries two lamps, and each is a row of its own: in one
        # list the first lit entry wins, which would hide the sectors whenever the all-round light is on.
        sets = [[g for _, g in sorted(groups.items())]] if groups else []
        if plain.get('character') and plain.get('colour'):
            sets.insert(0, [plain])
        for n, found in enumerate(sets):
            add(out, m, h, found, PLAIN.get(m['id'], m['t'].get('seamark:name', '')) + (', sectors' if n else ''))
    return out


def add(out, m, h, found, name):
    """One lamp of a mark, with the sectors it shows."""
    kind = m['t'].get('seamark:type', '')
    parts = []
    for g in found:
        if g.get('colour') not in RGB:
            continue
        cycle, how = rhythm(g)
        entry = dict(colour=g['colour'], rgb=RGB[g['colour']], candela=candela(float(g.get('range', 3 if 'buoy' in kind else 2))), character=g.get('character', 'F'), cycle=cycle, period=round(sum(cycle), 3), rhythm=how)
        if g.get('height'):
            entry['height'] = float(g['height'])
        if g.get('sector_start'):
            # A chart gives a bearing as seen from the ship. Turned about, it is the way the light shines.
            a, b = float(g['sector_start']) + 180, float(g['sector_end']) + 180
            x, z = bearing_to_frame(a)
            entry['from'] = round(math.atan2(z, x) % math.tau, 5)
            entry['sweep'] = round(math.radians((b - a) % 360 or 360), 5)
            entry['bearings'] = [float(g['sector_start']), float(g['sector_end'])]
        parts.append(entry)
    seen = {'Visible 250° - 095°': (250, 95), 'Visible 034° - 129°': (34, 129), 'Visible 331° - 151°': (331, 151)}.get(m['t'].get('seamark:information'))
    for p in parts:
        if seen and 'from' not in p:
            x, z = bearing_to_frame(seen[0] + 180)
            p.update({'from': round(math.atan2(z, x) % math.tau, 5), 'sweep': round(math.radians((seen[1] - seen[0]) % 360), 5), 'bearings': list(seen)})
    tall = [p.pop('height') for p in parts if 'height' in p]
    given = max(tall) if tall else 3. if 'buoy' in kind else 5.
    ground_at = max(float(h[0]), float(h[1])) if h[3] else SEA
    y = SEA + given
    lifted = y < ground_at + 2
    out.append(dict(id=m['id'], name=name, kind=kind, afloat='buoy' in kind, position=[m['p'][0], round(max(y, ground_at + 2), 2), m['p'][1]],
                    heightListed=given if tall else None, raisedToClearGround=bool(lifted), offset=round(chance(m['id'], 51) * 60, 2), sectors=parts, needsCurrentList=True, secondSourceAgrees=m['id'] in AGREED))


# ---- Water ----

def harbours():
    """(name, water polygon, how boats lie there)."""
    w = world()
    solid_ground = unary_union([w.land] + [LineString(f['p']).buffer(1) for f in w.pontoons if not f['closed']])
    floating = {'Elizabeth Marina': 'pontoon', 'St Helier Marina': 'pontoon', 'La Collette Yacht Basin': 'pontoon', 'St Catherine': 'swinging'}
    out = []
    for name, p in w.marinas + [('St Aubin Harbour', ST_AUBIN)]:
        water = p.difference(w.land)
        if name == 'St Aubin Harbour':
            # The pool between the piers: what is left once the open sea outside is cut away.
            inner = water.buffer(-18)
            pool = next(q for q in getattr(inner, 'geoms', [inner]) if q.distance(Point(2204, -2504)) < 1)
            water = pool.buffer(18).intersection(water)
        out.append((name, water, floating.get(name, 'drying')))
    return out, solid_ground


KINDS = ['motor', 'sail', 'fishing', 'ferry']
MARINAS = ['Elizabeth Marina', 'French Harbour', 'English Harbour', 'La Collette Yacht Basin', 'Old Harbour', 'St Catherine', 'La Rocque Harbour', 'St Helier Marina', 'Gorey Harbour', 'St Aubin Harbour', 'Ferry berth']


def hull(x, z, along, length, beam):
    """The boat's outline as a box; `along` is the way the bow points."""
    return translate(rotate(box(-length / 2, -beam / 2, length / 2, beam / 2), along, origin=(0, 0), use_radians=True), x, z)


def berths():
    w = world()
    pools, solid_ground = harbours()
    lines = [(f, LineString(f['p'])) for f in w.pontoons if not f['closed']]
    rows, taken = [], []

    def add(name, x, z, along, length, u, kind=None, room=None, clear=.35):
        beam = length * (.40 if length < 7 else .33 if length < 11 else .29)
        shape = hull(x, z, along, length, beam)
        if not room.contains(shape) or solid_ground.intersects(shape) or any(shape.distance(t) < clear for t in taken if abs(t.centroid.x - x) < 30 and abs(t.centroid.y - z) < 30):
            return False
        taken.append(shape)
        kind = kind or ('sail' if u < (.5 if name != 'Old Harbour' else .25) else 'motor' if u < .93 else 'fishing')
        mast = length * (1.28 + .25 * chance(len(rows), 63)) / SCALE if kind == 'sail' else 0
        rows.append(dict(x=x, z=z, heading=along % math.tau, length=length, beam=beam, mast=mast, kind=KINDS.index(kind), marina=MARINAS.index(name), seed=seed_of(len(rows), 64) & 65535))
        return True

    for name, water, how in pools:
        if how == 'pontoon':
            for f, line in lines:
                if line.distance(water) > 2:
                    continue
                others = unary_union([w.land] + [l for g, l in lines if g is not f])
                for side in (1, -1):
                    s = 3.
                    while s < line.length - 2:
                        a, b = line.interpolate(s), line.interpolate(min(line.length, s + .5))
                        d = np.array([b.x - a.x, b.y - a.y])
                        d /= max(1e-6, np.hypot(*d))
                        out = np.array([-d[1], d[0]]) * side
                        gap = LineString([a.coords[0], tuple(np.array(a.coords[0]) + out * 45)]).intersection(others)
                        reach = min(45, a.distance(gap) if not gap.is_empty else 45)
                        # Boats share the fairway with the row opposite and leave it 1.3 lengths of room.
                        # The whole of one side holds boats of about one size, as berths are let.
                        size = min(15.5, max(6, 7 + 6 * chance(f['id'], side + 2, 61))) * (.88 + .24 * chance(f['id'], int(s * 10), side + 2, 62)) * SCALE
                        size = min(size, reach / 3.2 if reach < 45 else 13)
                        if size < 4.6:
                            s += 4
                            continue
                        c = np.array(a.coords[0]) + out * (size / 2 + 1.7)
                        u = chance(f['id'], int(s * 10), side + 2, 65)
                        bow = math.atan2(*(out if u * 7 % 1 < .3 else -out)[::-1])
                        if chance(f['id'], int(s * 10), side + 2, 66) > .1:
                            add(name, *c, bow, size, u, room=water)
                        s += size * (.40 if size < 7 else .33) + 1.
        else:
            # Moorings in loose rows; boats that swing point one way, into the wind, and those that dry point nearly so.
            step = 24 if how == 'swinging' else 10.5
            x0, z0, x1, z1 = water.bounds
            wind = math.atan2(*bearing_to_frame(235)[::-1])
            # Taken in a hashed order, so that a harbour with more room than boats is filled evenly.
            cells = sorted((chance(MARINAS.index(name), i, j, 70), i, j) for i in range(int((x1 - x0) / step) + 1) for j in range(int((z1 - z0) / step) + 1))
            n = 0
            for _, i, j in cells:
                key = (MARINAS.index(name), i, j)
                if chance(*key, 71) > (.5 if how == 'swinging' else .62) or n >= 150:
                    continue
                x, z = x0 + (i + .5 + (chance(*key, 72) - .5) * .5) * step, z0 + (j + .5 + (chance(*key, 73) - .5) * .5) * step
                length = (5 + 5 * chance(*key, 74) ** 1.6) * SCALE
                if water.buffer(-2.5).contains(Point(x, z)):
                    n += add(name, x, z, wind + (chance(*key, 75) - .5) * (.25 if how == 'swinging' else .7), length, chance(*key, 76), room=water, clear=2. if how == 'swinging' else .8)
            if name in ('Old Harbour', 'French Harbour', 'English Harbour'):
                # Working boats lie along the quay walls.
                wall = water.exterior if water.geom_type == 'Polygon' else max(water.geoms, key=lambda g: g.area).exterior
                for k, (p, d) in enumerate(walk(list(wall.coords), 6, 15)):
                    length = (8 + 6 * chance(k, 81, MARINAS.index(name))) * SCALE
                    for side in (1, -1):
                        c = p + np.array([-d[1], d[0]]) * side * (length * .17 + 1)
                        if chance(k, 82) < .6 and w.land.distance(Point(p)) < 2:
                            add(name, *c, math.atan2(d[1], d[0]), length, 1, kind='fishing' if chance(k, 83) < .55 else 'motor', room=water)
    return rows, solid_ground


def ferry(rows, solid_ground):
    """One long berth beside the ramp at the Elizabeth Terminal, bow out."""
    w = world()
    ramp = next(f for f in w.pontoons if f['closed'] and f['t'].get('floating') == 'yes' and f['p'][0][0] > 3000)
    line = Polygon(ramp['p']).minimum_rotated_rectangle
    q = list(line.exterior.coords)
    a, b = (q[0], q[1]) if math.dist(q[0], q[1]) > math.dist(q[1], q[2]) else (q[1], q[2])
    along = math.atan2(b[1] - a[1], b[0] - a[0])
    if math.cos(along) < 0:
        along += math.pi
    length, beam = 129 * SCALE, 23.4 * SCALE
    c = line.centroid
    best = None
    for side in (1, -1):
        for off in range(12, 60, 2):
            for on in range(-60, 90, 5):
                x = c.x + math.cos(along) * on - math.sin(along) * off * side
                z = c.y + math.sin(along) * on + math.cos(along) * off * side
                shape = hull(x, z, along, length, beam)
                room = min(shape.distance(solid_ground), shape.distance(line))
                if room > 1.2 and (best is None or off + abs(on) * .2 < best[0]):
                    best = off + abs(on) * .2, x, z
    rows.append(dict(x=best[1], z=best[2], heading=along % math.tau, length=length, beam=beam, mast=0, kind=3, marina=10, seed=1))
    return line


BERTH = [('x', 'f32', 1, 1, 'm, middle of the hull'), ('z', 'f32', 1, 1, 'm'), ('heading', 'u16', 1, math.tau / 65536, 'radians from +x towards +z, the way the bow points'), ('length', 'u16', 1, .01, 'm as drawn, 0.85 of the real one'),
         ('beam', 'u16', 1, .01, 'm as drawn'), ('mast', 'u8', 1, .1, 'm above the deck at true height, 0 for none'), ('kind', 'u8', 1, 1, 'index into kinds'), ('marina', 'u8', 1, 1, 'index into marinas'), ('spare', 'u8', 1, 1, ''), ('seed', 'u16', 1, 1, '')]
STREAK = [('x', 'f32', 1, 1, 'm, the lamp'), ('z', 'f32', 1, 1, 'm, the lamp'), ('height', 'f32', 1, 1, 'm, the lamp above the sea'), ('intensity', 'f32', 1, 1, 'candela towards the water'),
          ('near', 'u16', 16, .1, 'm from the lamp to where open water starts, sector k centred k sixteenths of a turn from +x towards +z'),
          ('far', 'u16', 16, .1, 'm from the lamp to where that water ends; 0 where the sector has none'), ('colour', 'u8', 3, 1 / 255, 'linear'), ('main', 'u8', 1, 1, '1 round the main harbour, the phone set')]
STREAKS = 500
REACH = 600            # drawn metres from a lamp that its stretches of water are followed
SHORTEST, FURTHEST_START, INSIDE = 12, 150, 1.    # m: a stretch shorter or starting further out is left; ends are drawn in


def wet_stretches(w, x, z):
    """(near, far) for each of sixteen sectors round a point: the first stretch of radius along which every way in
    the sector is over water, with no building between the point and it. (0, 0) where there is none."""
    apex, step = Point(x, z), math.tau / 16
    land = w.land.intersection(apex.buffer(REACH + 30, 64))
    out = []
    for k in range(16):
        arc = [k * step + step * (t / 4 - .5) for t in range(5)]
        outer = (REACH + 1) / math.cos(step / 8)
        wedge = Polygon([(x, z)] + [(x + outer * math.cos(a), z + outer * math.sin(a)) for a in arc])
        # Each piece of land in the wedge is connected, so it covers every radius from its nearest point to its furthest.
        ground_in = land.intersection(wedge)
        spans = []
        for part in getattr(ground_in, 'geoms', [ground_in]):
            if part.is_empty or part.geom_type != 'Polygon' or part.area < 1e-3:
                continue
            c = np.asarray(part.exterior.coords)
            spans.append((part.distance(apex), float(np.hypot(c[:, 0] - x, c[:, 1] - z).max())))
        at, found = 0., (0., 0.)
        for lo, hi in sorted(spans) + [(REACH, REACH)]:
            near, far = math.ceil((at + INSIDE) * 10) / 10, math.floor((min(lo, REACH) - INSIDE) * 10) / 10
            if far - near >= SHORTEST:
                found = (near, far)
                break
            at = max(at, hi)
        near, far = found
        if far and (near > FURTHEST_START or len(w.outline_tree.query(LineString([apex, (x + near * math.cos(k * step), z + near * math.sin(k * step))]), 'intersects'))):
            near = far = 0.
        out.append((near, far))
    return out


def streaks(pools):
    """The lamps nearest to harbour water, and for each way from them the water a reflection can lie on."""
    w = world()
    lamps = read_table('lamps')
    points = np.stack([lamps['x'], lamps['z']], -1).astype(float)
    main = {'Elizabeth Marina', 'French Harbour', 'English Harbour', 'La Collette Yacht Basin', 'Old Harbour', 'St Helier Marina'}
    near = {k: unary_union([p for n, p, _ in pools if (n in main) == (k == 1)]) for k in (1, 0)}
    d = {k: shapely.distance(shapely.points(points), near[k]) for k in near}
    shapely.prepare(w.land)
    rows = []
    for i in np.flatnonzero(np.minimum(d[0], d[1]) < 110):
        k = 1 if d[1][i] <= d[0][i] else 0
        p = Point(points[i])
        shore = p.distance(near[k])
        stretches = wet_stretches(w, float(points[i, 0]), float(points[i, 1]))
        if not any(far for _, far in stretches):
            continue
        height = float(lamps['ground'][i] + lamps['height'][i]) - SEA
        rows.append((float(lamps['lumens'][i]) / (math.pi * (1 + shore / 25)), i, dict(x=points[i, 0], z=points[i, 1], height=height, intensity=float(lamps['lumens'][i]) / math.tau,
                                                                                       near=[s[0] for s in stretches], far=[s[1] for s in stretches], colour=lamps['colour'][i], main=k)))
    rows.sort(key=lambda r: (-r[0], r[1]))
    return [r[2] for r in rows[:STREAKS]]


def build():
    found = lights()
    write_json(OUT / 'sealights.json', dict(unit='metres in the game frame; candela; angles are radians from +x towards +z', sea=SEA, sectors='a light shines from `from` through `sweep`, angles rising; none means all round', cycle='seconds lit, dark, lit, dark; empty burns steadily',
                                            source='OpenStreetMap seamarks, which quote a 2011 light list', lights=found), indent=None)
    save_manifest('sealights', dict(file='sealights.json', count=len(found)))
    pools, _ = harbours()
    boats, solid_ground = berths()
    ferry(boats, solid_ground)
    entry = Table('berths', BERTH, 'The ferry is last. Boats float with the waterline at the sea level.').save({k: np.array([b.get(k, 0) for b in boats]) for k, *_ in BERTH})
    entry.update(kinds=KINDS, marinas=MARINAS)
    save_manifest('berths', entry)
    s = streaks(pools)
    # The main harbour first, so that the phone draws a leading run.
    s.sort(key=lambda r: -r['main'])
    entry = Table('streaks', STREAK, 'Main harbour rows come first.').save({k: np.array([r[k] for r in s]) for k, *_ in STREAK})
    entry['phone'] = sum(r['main'] for r in s)
    save_manifest('streaks', entry)
    return dict(lights=len(found), assumed=sum(any(p['rhythm'] == 'assumed' for p in l['sectors']) for l in found), raised=[l['name'] or l['id'] for l in found if l['raisedToClearGround']],
                berths={n: sum(b['marina'] == i for b in boats) for i, n in enumerate(MARINAS)}, masts=sum(b['mast'] > 0 for b in boats), streaks=len(s), phone=entry['phone'])


if __name__ == '__main__':
    print(build())
