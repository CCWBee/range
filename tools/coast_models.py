"""The coast's landmark and defence shapes: Noirmont, Fort Henry, the St Ouen's sea wall and the
wartime structures. Pure geometry (tools/shapes.py), so tools/preview_models.py can draw it without
Blender; tools/model_coast.py puts it into the blend.

Scale: the island is drawn at 85 per cent in plan and full size in height, so a footprint is taken
from the map as projected and heights are in real metres. World y is metres above the airfield; the
sea is at SEA.

Sources
  Fort Henry: footprint OpenStreetMap way 168434377 (46.5 m square). Form, Jersey historic environment
    record GR0244: battered curtain, square keep on the seaward side flanked by raised gun platforms,
    machicolations on two diagonally opposite corners, two cantilevered searchlight platforms.
    No published height was found: the curtain (4.2 m) and the keep (10 m square, 11 m high) are read
    off photographs against the mapped width.
  La Tour de Vinde, Noirmont: footprint way 177650031, height 10 m and light 18 m above the sea
    (OpenStreetMap, NGA List of Lights). Record BR0085: battered Martello, painted in hoops, with a
    circular walled platform on the north-east side.
  MP1: way 179252301 (14.4 m across); about 16 m from its basement (the tower's plaque), four slits,
    level with the headland behind it. Its rear block's size is read off photographs.
  Batterie Lothringen: M132 command bunker way 237392328, gun emplacements ways 237392623, 237392321,
    237392621 and 237394197; record BR0247 (a 15 cm SK L/45 on number 1, a 22 cm barrel on number 2).
    An L/45 barrel of 149.1 mm is 6.71 m long. Parapet, shield and rangefinder sizes are estimates.
  St Ouen's Bay: line, OpenStreetMap sea wall ways, set on the coastline of src/shore.js. Which lengths
    are concrete: HR Wallingford EX 5516 (2007), appendix table, "re-facing concrete wall" from the
    bunker to the Cutty Sark and from El Tico to Le Braye, and the anti-tank wall south of Le Braye;
    the rest is granite, with a concrete toe on the contract lengths. A paper on the wall (Taylor and
    Francis, 10.1201/9780203864005-26) counts two wartime lengths, which these make. The Shoreline
    Management Plan (R.5/2020, table 8-1) names sloping granite, granite with a toe, and the anti-tank
    wall. Published heights of the anti-tank wall disagree (4 to 5 m and 6 m) and no survey was found;
    it stands 4 m above the drawn beach here. Its 2 m thickness is a secondary source's figure.
"""
import json
import math
import subprocess
from pathlib import Path

from shapes import Pieces, clockwise, convex, offset_loop

ROOT = Path(__file__).resolve().parent.parent
SEA = -82.6
SCALE = .85
ANGLE = math.radians(82.8)

GRANITE, CONCRETE = 'jersey_seawall_granite', 'jersey_seawall_concrete'
STONE, ROCK, WHITE, DARK = 'landmark_granite', 'landmark_rock', 'landmark_white', 'landmark_window'

# Sites whose own model already stands where the map has the building.
MODELLED = {'Mont Orgueil Castle': 46, 'Elizabeth Castle': 80, "Saint Aubin's Fort": 30, 'Fort Regent': 135}
# The buildings castle_models.py draws inside Elizabeth Castle, bunkers included.
CASTLE_BUILDINGS = (179261396, 193299238, 211387417, 211387418, 211387419, 211387420, 211387421, 211387422, 211387423,
                    211387424, 211387425, 211387426, 211387427, 211387428, 211387610, 211388801, 296679217, 296684427)
NOIRMONT_BOX = (3640, 4260, -2360, -2150)


def latlon(x, z):
    return (49.2080555556 + (-x * math.sin(ANGLE) - (z + 1100) * math.cos(ANGLE)) / (111320 * SCALE),
            -2.1955555556 + (x * math.cos(ANGLE) - (z + 1100) * math.sin(ANGLE)) / (73000 * SCALE))


def ground(points):
    """[physics, desktop terrain, phone terrain, on land] for each plan point."""
    done = subprocess.run(['node', str(ROOT / 'tools/ground_at.mjs')], input=json.dumps([list(p) for p in points]),
                          capture_output=True, text=True, check=True, cwd=ROOT)
    return json.loads(done.stdout.strip().splitlines()[-1])


def centre_of(p):
    p = clockwise(p)
    return sum(v[0] for v in p) / len(p), sum(v[1] for v in p) / len(p)


def radius_of(p):
    x, z = centre_of(p)
    p = clockwise(p)
    return sum(math.dist(v, (x, z)) for v in p) / len(p)


def features():
    return {f['id']: f for f in json.loads((ROOT / 'assets/settlement.json').read_text())['features']}


def bunkers():
    """The mapped structures drawn here instead of as houses, with their footprints."""
    mapped = features()
    sites = {}
    for site in json.loads((ROOT / 'assets/landmarks.json').read_text()):
        if site['name'] in MODELLED:
            sites.setdefault(site['name'], site)         # the first of a name, as model_settlement.py takes it
    out = []
    for entry in json.loads((ROOT / 'assets/bunkers.json').read_text()):
        points = mapped[entry['id']]['points']
        x, z = centre_of(points)
        if entry['id'] in CASTLE_BUILDINGS or any(math.dist((x, z), s['point']) < MODELLED[s['name']] for s in sites.values()):
            continue
        out.append(dict(entry, points=points, name=mapped[entry['id']]['name'], centre=(x, z)))
    return out


def battery_stores():
    """Every footprint inside the Noirmont battery. Those mapped without a tag are its other excavated
    bunkers and stores."""
    out = []
    for f in features().values():
        x, z = centre_of(f['points'])
        if f['kind'] == 'building' and 3790 < x < 4110 and NOIRMONT_BOX[2] < z < NOIRMONT_BOX[3]:
            out.append(f['id'])
    return out


def not_houses():
    """Ids of the mapped buildings that are drawn here, for the settlement to leave out."""
    return {b['id'] for b in bunkers()} | set(battery_stores()) | set(CASTLE_BUILDINGS)


# ------------------------------------------------------------------------------- shared structures

def slab(out, entry, heights):
    """A bunker as a flat-roofed block of concrete standing in the ground, its roof drawn in a little."""
    # Bunkers are cut into the slope: on a hillside the roof is level with the middle of the plot, so the
    # uphill end goes into the ground instead of the downhill end standing on a plinth.
    tops = [max(h[0], h[1]) for h in heights]
    top = min(max(tops), sum(tops) / len(tops) + .8)
    low = min(min(h[:3]) for h in heights)
    rise = {'buried': .5, 'pit': 1.4}.get(entry['kind'], entry.get('height', 2.6))
    p = clockwise(entry['points'])
    if entry['kind'] == 'pit' and radius_of(p) > 3 and convex(p):
        out.ring('Gun pit', CONCRETE, p, scaled(p, .82), low - .6, top + rise, top + .15)
    else:
        out.prism('Bunker', CONCRETE, p, low - .6, top + rise, inset=min(.25, radius_of(p) * .1))


def scaled(p, k):
    x, z = centre_of(p)
    return [(x + (a - x) * k, z + (b - z) * k) for a, b in p]


def direction_tower(out, centre, radius, top, bottom, seaward, slits, sides=32):
    """A round range-finding tower: observation slits across the seaward half, and an open roof well."""
    x, z = centre
    gap, spacing, first = .62, 2.9, 4.8
    levels = [top - first - spacing * i for i in range(slits)]
    levels = [y for y in levels if y - gap > bottom]
    edges = [top]
    for y in levels:
        edges += [y, y - gap]
    edges.append(bottom)
    for high, low in zip(edges[::2], edges[1::2]):
        out.revolve('Direction tower', CONCRETE, (x, 0, z), [(radius, low), (radius, high)], sides, cap_top=False)
    # The slit takes whole sides of the tower, about 200 degrees, so its edges meet the wall's.
    n = max(4, round(sides * 200 / 360))
    arc = n * math.tau / sides
    start = round((seaward - arc / 2) / (math.tau / sides)) * math.tau / sides
    inner = radius - .75
    for y in levels:
        out.revolve('Slit back', DARK, (x, 0, z), [(inner, y - gap), (inner, y)], n, cap_top=False, start=start, sweep=arc)
        out.revolve('Slit sill', CONCRETE, (x, 0, z), [(radius, y - gap), (inner, y - gap)], n, False, cap_top=False, start=start, sweep=arc)
        out.revolve('Slit head', CONCRETE, (x, 0, z), [(inner, y), (radius, y)], n, False, cap_top=False, start=start, sweep=arc)
        out.revolve('Slit end wall', CONCRETE, (x, 0, z), [(radius, y - gap), (radius, y)], sides - n, cap_top=False,
                    start=start + arc, sweep=math.tau - arc)
    out.revolve('Roof parapet', CONCRETE, (x, 0, z), [(radius, top), (radius * .7, top)], sides, False, cap_top=False)
    out.revolve('Roof well', CONCRETE, (x, 0, z), [(radius * .7, top), (radius * .7, top - 1.1)], sides, False, cap_top=False)
    out.revolve('Roof well floor', CONCRETE, (x, top - 1.1, z), [(radius * .7, 0)], sides, False)
    out.revolve('Gun pedestal', DARK, (x, top - 1.1, z), [(.5, 0), (.35, 1.3)], 8)


def martello(out, centre, radius, top, bottom, material=GRANITE, sides=24):
    x, z = centre
    head = radius * .87
    out.revolve('Martello tower', material, (x, 0, z), [(radius, bottom), (head, top)], sides, cap_top=False)
    out.revolve('Gun platform parapet', material, (x, 0, z), [(head, top), (head * .74, top), (head * .74, top - 1.2)], sides, False, cap_top=False)
    out.revolve('Gun platform', material, (x, top - 1.2, z), [(head * .74, 0)], sides, False)


# ----------------------------------------------------------------------------------------- Noirmont

def noirmont():
    out = Pieces()
    x0, x1, z0, z1 = NOIRMONT_BOX
    here = [b for b in bunkers() if x0 < b['centre'][0] < x1 and z0 < b['centre'][1] < z1]
    known = {b['id'] for b in here}
    mapped = features()
    for i in battery_stores():
        if i not in known:
            f = mapped[i]
            here.append(dict(id=i, kind='bunker', points=f['points'], centre=centre_of(f['points']), name=f['name'], height=1.0))
    by_id = {b['id']: b for b in here}

    # La Tour de Vinde on its rock.
    tower = by_id.pop(177650031)
    x, z = tower['centre']
    base, height, r = SEA + 6.2, tower['height'], radius_of(tower['points'])
    rock_rings = []
    n = 18
    for k, (y, reach) in enumerate([(SEA - 3, 17), (SEA + 3.2, 14), (SEA + 5.6, 10.5), (base - .1, 7.4)]):
        rock_rings.append([(x + reach * (1 + .16 * math.sin(a * 3) + .12 * math.cos(a * 7)) * math.cos(a),
                            y + (.9 * math.sin(a * 5 + k) if k < 3 else .3 * math.sin(a * 4)),
                            z + reach * 1.25 * (1 + .16 * math.sin(a * 3) + .12 * math.cos(a * 7)) * math.sin(a)) for a in (i * math.tau / n for i in range(n))])
    out.loft('Tower rock', ROCK, rock_rings, smooth=False)
    head = r * .86
    at = lambda t: r + (head - r) * t
    for name, material, a, b in (('Lower hoop', DARK, -.08, .36), ('White hoop', WHITE, .36, .68), ('Upper hoop', DARK, .68, 1.0)):
        out.revolve(name, material, (x, base, z), [(at(a), a * height), (at(b), b * height)], 28, cap_top=False)
    out.revolve('Gun platform parapet', DARK, (x, base, z), [(head, height), (head * .74, height), (head * .74, height - 1)], 28, False, cap_top=False)
    out.revolve('Gun platform', CONCRETE, (x, base + height - 1, z), [(head * .74, 0)], 28, False)
    out.revolve('Light housing', WHITE, (x, base + height - 1, z), [(1.0, 0), (1.0, 2.0)], 12)
    out.rod('Light mast', WHITE, (x, base + height + 1, z), (x, SEA + 18.4, z), .3, 6, end=.12)
    # The walled platform under the landward door, on the north-east side (north is -x, east is -z).
    px, pz, pr = x - (r + 2.2) * .7, z - (r + 2.2) * .7, 4.2
    circle = [(px + pr * math.cos(i * math.tau / 18), pz + pr * math.sin(i * math.tau / 18)) for i in range(18)]
    out.ring('Entrance platform wall', STONE, circle, scaled(circle, .85), base - 3, base + 1.9, base + .5)
    for turn in (.4, 2.4, 4.6):
        rr = at(.52) + .02
        out.box('Window', DARK, (x + rr * math.cos(turn), base + height * .52, z + rr * math.sin(turn)), (.12, .9, .7), -turn)

    # MP1, on the slope below the command bunker, its roof level with the headland.
    mp1 = by_id.pop(179252301)
    x, z = mp1['centre']
    top, r = SEA + 33.8, radius_of(mp1['points'])
    direction_tower(out, (x, z), r, top, top - mp1['height'], math.radians(45), 4)
    u = (-math.sqrt(.5), -math.sqrt(.5))
    c, s = u
    length, half = 13.5, 4.4
    block = [(x + u[0] * a - u[1] * b, z + u[1] * a + u[0] * b) for a, b in ((2, -half), (length, -half), (length, half), (2, half))]
    out.prism('Entrance shelter', CONCRETE, block, top - 11, top - 1.9)
    out.prism('Entrance shelter roof', CONCRETE, block, top - 1.9, top - .9, inset=1.0)

    # The command bunker: a slab almost flush with the turf, the rangefinder and two cupolas on it.
    m132 = by_id.pop(237392328)
    p = clockwise(m132['points'])
    hs = ground(p + [m132['centre']])
    level = max(hs[-1][:2]) + .7
    out.prism('Command bunker roof', CONCRETE, p, min(min(h[:3]) for h in hs) - .8, level, inset=.3)
    mx, mz = m132['centre']
    # Rangefinder at the landward end of the roof, the cupolas in a row towards the tower.
    x, z = mx - 3.2, mz - .9
    out.revolve('Rangefinder ring', CONCRETE, (x, level, z), [(1.7, 0), (1.6, .35)], 16)
    out.revolve('Rangefinder drum', DARK, (x, level + .35, z), [(1.1, 0), (1.1, 1.7), (.95, 1.85)], 16)
    out.rod('Rangefinder tube', DARK, (x - 1.2, level + 1.35, z - 2.7), (x + 1.2, level + 1.35, z + 2.7), .33, 10)
    for k in (1.0, 4.0):
        out.revolve('Observation cupola', DARK, (mx + k, level, mz + k * .27), [(1.15, 0), (1.05, .45), (.6, .85), (.25, .95)], 14)

    # The four emplacements, a parapet round a sunken floor; guns on the first two.
    for id_ in (237392623, 237392321, 237392621, 237394197):
        gun = by_id.pop(id_)
        p = clockwise(gun['points'])
        hs = ground(p + [gun['centre']])
        rim = max(max(h[:2]) for h in hs) + .9
        # A ring needs matching corners; the mapped outlines carry a ramp as a spur, so the pit is the
        # regular emplacement inside the outline.
        x, z = gun['centre']
        reach = {237392623: 4.4}.get(id_, 5.2)
        pit = [(x + reach * math.cos(i * math.tau / 10), z + reach * math.sin(i * math.tau / 10)) for i in range(10)]
        out.ring('Gun emplacement', CONCRETE, pit, scaled(pit, .8), min(min(h[:3]) for h in hs) - .8, rim, rim - 1.3)
        floor = rim - 1.3
        d = (.94, -.34)      # out to sea, a little east of south
        if id_ == 237392623:
            out.revolve('Gun pedestal', DARK, (x, floor, z), [(.85, 0), (.55, 1.0)], 10)
            muzzle = (x + d[0] * 5.4, floor + 2.5, z + d[1] * 5.4)
            out.rod('15 cm barrel', DARK, (x - d[0] * 1.3, floor + 1.75, z - d[1] * 1.3), muzzle, .24, 10, end=.13)
            out.box('Gun shield', DARK, (x + d[0] * .5, floor + 1.95, z + d[1] * .5), (2.3, 1.9, 2.1), math.atan2(-d[1], d[0]))
        elif id_ == 237392321:
            for k in (-1.6, 1.6):
                out.box('Barrel cradle', CONCRETE, (x + d[0] * k, floor + .4, z + d[1] * k), (.5, .8, 1.2), math.atan2(-d[1], d[0]))
            out.rod('22 cm barrel', DARK, (x - d[0] * 3.4, floor + 1.05, z - d[1] * 3.4), (x + d[0] * 3.4, floor + 1.05, z + d[1] * 3.4), .3, 10, end=.18)
    rest = list(by_id.values())
    flat = [ground(b['points']) for b in rest]
    for b, hs in zip(rest, flat):
        slab(out, dict(b, height=min(b.get('height', 1.0), 1.0)), hs)
    return out, [b['id'] for b in here]


# --------------------------------------------------------------------------------------- Fort Henry

def fort_henry():
    out = Pieces()
    p = clockwise(features()[168434377]['points'])
    hs = ground(p)
    y = max(max(h[:2]) for h in hs)
    low = min(min(h[:3]) for h in hs) - 1
    crest, walk = y + 4.2, y + 2.9
    # Sides by the way they face: the gate is in the landward (west, +z) side, the keep by the sea.
    sides = [(p[i], p[(i + 1) % 4]) for i in range(4)]
    west = max(range(4), key=lambda i: sides[i][0][1] + sides[i][1][1])
    a, b = sides[west]
    run = math.dist(a, b)
    t = lambda k: (a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k)
    gate = 2.8 / run / 2
    line = [t(.5 + gate)] + [p[(west + 1 + i) % 4] for i in range(4)] + [t(.5 - gate)]
    # Section through the curtain, inwards from the mapped outline: battered face, parapet, wall walk.
    section = [(0, low), (.95, crest), (1.75, crest), (1.75, walk), (3.4, walk), (3.4, low)]
    rows = [[(q[0], h, q[1]) for q in inward(line, d)] for d, h in section]
    for (near, far), name in zip(zip(rows, rows[1:]), ('Battered curtain', 'Parapet', 'Parapet back', 'Wall walk', 'Curtain inner face')):
        out.strip(name, STONE, near, far)
    for end, flip in ((0, False), (-1, True)):
        cap = [row[end] for row in rows]
        faces = [(0, 1, 2, 3), (0, 3, 4, 5)]
        out.add('Gate jamb', STONE, cap, faces if flip else [tuple(reversed(f)) for f in faces])
    g0, g1 = inward([t(.5 - gate), t(.5 + gate)], 1.4)
    out.box('Gate', DARK, ((g0[0] + g1[0]) / 2, y + 1.5, (g0[1] + g1[1]) / 2), (math.dist(g0, g1), 3.2, .15),
            math.atan2(-(g1[1] - g0[1]), g1[0] - g0[0]))
    yard = offset_loop(p, -3.3)
    out.prism('Yard', GRANITE, yard, low, y + .35)

    # Local frame: s runs along the seaward wall, d inwards from it.
    e0, e1 = sides[(west + 2) % 4]
    L = math.dist(e0, e1)
    ux, uz = (e1[0] - e0[0]) / L, (e1[1] - e0[1]) / L
    nx, nz = -uz, ux                                 # inwards, for a clockwise() outline
    yaw = math.atan2(-uz, ux)
    at = lambda s, d: (e0[0] + ux * s + nx * d, e0[1] + uz * s + nz * d)
    side = 10 * SCALE
    mid, deep = L * .5, 3.6 + side / 2
    for s0, s1 in ((3.4, mid - side / 2 - .4), (mid + side / 2 + .4, L - 3.4)):
        q = [at(s0, 3.2), at(s1, 3.2), at(s1, 9.5), at(s0, 9.5)]
        out.prism('Raised gun platform', STONE, q, low, y + 2.6)
    kx, kz = at(mid, deep)
    top = y + 11
    square = lambda half: [at(mid + i * half, deep + j * half) for i, j in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
    h0, h1 = side / 2, side / 2 - .3
    out.prism('Keep', STONE, square(h0), low, top - .9, inset=h0 - h1, lid=False)
    out.ring('Keep parapet', STONE, square(h1), square(h1 - .7), top - .9, top, top - 1.0)
    # Machicolations over the corners that face landward-right and seaward-left.
    for i, j in ((-1, 1), (1, -1)):
        cx, cz = at(mid + i * (h1 - .55), deep + j * (h1 - .55))
        out.box('Machicolation', STONE, (cx, top - 1.25, cz), (2.4, 2.7, 2.4), yaw)
    # The searchlight platforms, cantilevered from the two sides across the wall line.
    for i in (-1, 1):
        q = [at(mid + i * (h1 - .1), deep - 1.9), at(mid + i * (h1 + .9), deep - 1.7), at(mid + i * (h1 + 1.55), deep - .8),
             at(mid + i * (h1 + 1.55), deep + .8), at(mid + i * (h1 + .9), deep + 1.7), at(mid + i * (h1 - .1), deep + 1.9)]
        out.prism('Searchlight platform', CONCRETE, q, y + 6.7, y + 7.9, floor=True)
        cx, cz = at(mid + i * (h1 + .03), deep)
        out.box('Searchlight opening', DARK, (cx, y + 8.45, cz), (.1, 1.0, 2.3), yaw)
    # Loopholes, as dark blocks standing a finger's breadth off the face.
    rows_ = [(4.9, (-2.0, 0, 2.0)), (5.9, (0,)), (7.9, (-2.7, -.9, .9, 2.7)), (8.9, (0,))]
    for h, spread in rows_:
        reach = h0 + (h1 - h0) * min(1, h / 10.1) + .02
        for v in spread:
            for q, size in ((at(mid + v * SCALE, deep - reach), (.45, .45, .1)), (at(mid + v * SCALE, deep + reach), (.45, .45, .1))):
                out.box('Loophole', DARK, (q[0], y + h, q[1]), size, yaw)
            if h < 6:
                for i in (-1, 1):
                    q = at(mid + i * reach, deep + v * SCALE)
                    out.box('Loophole', DARK, (q[0], y + h, q[1]), (.1, .45, .45), yaw)
    out.rod('Flagstaff', WHITE, (kx, top - 1, kz), (kx, top + 6.5, kz), .11, 6)
    # Wartime machine gun posts on the corners of the curtain, and a shelter in the yard.
    for q in offset_loop(p, -2.0):
        out.box('Corner machine gun post', CONCRETE, (q[0], crest + .25, q[1]), (2.6, 1.5, 2.6), yaw)
    cx, cz = at(L * .22, 16)
    out.box('Wartime shelter', CONCRETE, (cx, y + 1.2, cz), (7, 2.6, 5), yaw)
    return out


def inward(line, distance):
    """An open run of a clockwise() outline moved inwards, mitred at the corners."""
    out = []
    for i, q in enumerate(line):
        u = unit(line[max(0, i - 1)], q) if i else unit(q, line[1])
        v = unit(q, line[i + 1]) if i + 1 < len(line) else u
        nu, nv = (-u[1], u[0]), (-v[1], v[0])
        k = distance / max(.35, 1 + nu[0] * nv[0] + nu[1] * nv[1])
        out.append((q[0] + (nu[0] + nv[0]) * k, q[1] + (nu[1] + nv[1]) * k))
    return out


def unit(a, b):
    d = math.dist(a, b)
    return (b[0] - a[0]) / d, (b[1] - a[1]) / d


# ------------------------------------------------------------------------------- St Ouen's sea wall

# Latitudes of the ends of each length: Kempt Tower's bunker, the Cutty Sark, L'Ouziere slip, El Tico,
# and La Carriere point.
KEMPT, CUTTY_SARK, OUZIERE, EL_TICO, CARRIERE = 49.2211, 49.2183, 49.2146, 49.2046, 49.1935


def section_at(lat):
    """(concrete, concrete toe, deck width in plan metres) of the wall at a latitude."""
    concrete = CUTTY_SARK <= lat <= KEMPT or CARRIERE <= lat <= EL_TICO
    toe = concrete or EL_TICO < lat < CUTTY_SARK
    # The promenade between the Cutty Sark and L'Ouziere is 2,660 m2 over 410 m, so 6.5 m wide.
    return concrete, toe, 5.5 if EL_TICO < lat < CUTTY_SARK else 2.4


def coastline():
    return [line for line in json.loads((ROOT / 'assets/shore.json').read_text())['coast']]


def nearest_on(lines, x, z, reach=16):
    best = (reach, x, z)
    for line in lines:
        for a, b in zip(line, line[1:]):
            if min(a[0], b[0]) - reach > x or max(a[0], b[0]) + reach < x or min(a[1], b[1]) - reach > z or max(a[1], b[1]) + reach < z:
                continue
            dx, dz = b[0] - a[0], b[1] - a[1]
            t = max(0, min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / max(1e-9, dx * dx + dz * dz)))
            px, pz = a[0] + t * dx, a[1] + t * dz
            d = math.dist((x, z), (px, pz))
            if d < best[0]:
                best = (d, px, pz)
    return best


def st_ouen_ways():
    out = []
    for way in json.loads((ROOT / 'assets/shore.json').read_text())['walls']:
        q = way['points'][len(way['points']) // 2]
        lat, lon = latlon(*q)
        if way['tags'].get('wall') in ('sea', 'seawall') and lon < -2.22:
            out.append(way)
    return out


def stations(way, lines, step=20):
    """The way as points on the coastline, no further apart than `step`, seaward side known."""
    pts = []
    for a, b in zip(way['points'], way['points'][1:]):
        n = max(1, math.ceil(math.dist(a, b) / step))
        pts += [(a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n) for k in range(n)]
    pts.append(tuple(way['points'][-1]))
    out = []
    for x, z in pts:
        _, px, pz = nearest_on(lines, x, z)
        if not out or math.dist(out[-1], (px, pz)) > .8:
            out.append((px, pz))
    return out


GROUND_LIMIT = 10.0      # above this the mapped line runs up the headland and the wall is not drawn


def st_ouen_wall():
    out = Pieces()
    lines = coastline()
    report = []
    for way in st_ouen_ways():
        pts = stations(way, lines)
        left = inward(pts, 8)
        land = ground([(q[0], q[1]) for q in left])
        if sum(h[3] for h in land) < len(land) / 2:      # `inward` must be landward
            pts.reverse()
        near, far, sea = inward(pts, 1.5), inward(pts, 9), inward(pts, -3)
        g = [ground(pts), ground(near), ground(far), ground(sea)]
        lats = [latlon(*q)[0] for q in pts]
        rel = lambda v: v - SEA
        on = [max(g[0][i][0], g[0][i][1], g[1][i][0], g[1][i][1]) for i in range(len(pts))]
        phone = [min(max(g[0][i][2], g[1][i][2]), on[i] + 2.5) for i in range(len(pts))]
        crest = []
        for i, lat in enumerate(lats):
            concrete, _, _ = section_at(lat)
            crest.append(max(SEA + (5.9 if concrete else 4.9), max(on[i], phone[i]) + .9))
        smooth = [max(crest[j] - .05 * math.dist(pts[i], pts[j]) for j in range(max(0, i - 6), min(len(pts), i + 7))) for i in range(len(pts))]
        foot = [max(SEA - 3, min(min(g[k][i][:3]) for k in (0, 3)) - 1.2) for i in range(len(pts))]
        beach = [max(g[3][i][:2]) for i in range(len(pts))]
        back = [max(min(g[2][i][:3]), SEA + 1.5) - .6 for i in range(len(pts))]
        # Cut where the material changes and where the line climbs the headland.
        i = 0
        while i < len(pts) - 1:
            kind = section_at((lats[i] + lats[i + 1]) / 2)
            drawn = rel(max(on[i], on[i + 1])) <= GROUND_LIMIT
            j = i + 1
            while j < len(pts) - 1 and section_at((lats[j] + lats[j + 1]) / 2) == kind and (rel(max(on[j], on[j + 1])) <= GROUND_LIMIT) == drawn:
                j += 1
            r = slice(i, j + 1)
            report.append(dict(way=way['id'], lat=(round(lats[i], 4), round(lats[j], 4)), metres=round(sum(math.dist(pts[k], pts[k + 1]) for k in range(i, j)) / SCALE),
                               concrete=kind[0], toe=kind[1], drawn=drawn))
            if drawn:
                wall_length(out, pts[r], smooth[r], foot[r], beach[r], back[r], *kind)
            i = j
    return out, report


def wall_length(out, pts, crest, foot, beach, back, concrete, toe, deck):
    material = CONCRETE if concrete else GRANITE
    n = len(pts)
    row = lambda d, ys: [(q[0], ys[i], q[1]) for i, q in enumerate(inward(pts, d))]
    minus = lambda v: [c - v for c in crest]
    if concrete:    # upright, 2 m thick, square-topped
        section = [(-.35, foot), (-.05, crest), (1.65, crest), (1.65, minus(1.0))]
    else:           # battered face under a projecting coping
        section = [(-1.25, foot), (-.2, minus(.4)), (-.4, minus(.4)), (-.4, crest), (.55, crest), (.55, minus(1.5))]
    deep = section[-1][0]
    # The deck starts inside the wall and above the foot of its back, so packing cannot open the joint.
    behind = [(deep - .3, minus(1.0)), (deep + deck, minus(1.05)), (deep + deck + 3.2, [min(c - 1.4, b) for c, b in zip(crest, back)])]
    for part, stuff, name in ((section, material, 'Sea wall'), (behind, CONCRETE if deck > 3 or concrete else GRANITE, 'Promenade')):
        rows = [row(d, ys) for d, ys in part]
        for a, b in zip(rows, rows[1:]):
            out.strip(name, stuff, a, b)
    ends = [row(d, ys) for d, ys in section + behind[1:]]
    for k, flip in ((0, False), (n - 1, True)):
        cap = [e[k] for e in ends] + [(ends[-1][k][0], foot[k], ends[-1][k][2])]
        # Seen end on, the section is a fan about its lowest landward corner.
        faces = [(len(cap) - 1, m, m + 1) for m in range(len(cap) - 2)]
        out.add('Sea wall end', material, cap, faces if flip else [tuple(reversed(f)) for f in faces])
    if toe:
        ys = [b + .55 for b in beach]
        face = section[0][0] + .15
        rows = [row(face - 1.9, foot), row(face - 1.7, ys), row(face + .3, [v + .1 for v in ys])]
        for a, b in zip(rows, rows[1:]):
            out.strip('Concrete toe', CONCRETE, a, b)


# --------------------------------------------------------------------------- the other fortifications

def fortifications():
    """Every other mapped bunker, gun pit and coastal tower, and the ids drawn here."""
    out = Pieces()
    x0, x1, z0, z1 = NOIRMONT_BOX
    rest = [b for b in bunkers() if not (x0 < b['centre'][0] < x1 and z0 < b['centre'][1] < z1)]
    flat = [q for b in rest for q in b['points'] + [b['centre']]]
    hs = iter(ground(flat))
    for b in rest:
        h = [next(hs) for _ in range(len(b['points']) + 1)]
        r = radius_of(b['points'])
        low, mid = min(min(v[:3]) for v in h) - 1, h[-1][0]
        if b['kind'] == 'martello':
            martello(out, b['centre'], r, max(mid, h[-1][1]) + b.get('height', 9.0), low)
        elif b['kind'] == 'direction tower':
            # The seaward side is where the ground falls away.
            x, z = b['centre']
            around = ground([(x + 40 * math.cos(i * math.tau / 24), z + 40 * math.sin(i * math.tau / 24)) for i in range(24)])
            fall = [sum(around[(i + k) % 24][0] for k in range(-4, 5)) for i in range(24)]
            seaward = min(range(24), key=lambda i: fall[i]) * math.tau / 24
            direction_tower(out, b['centre'], r, mid + b['height'] - 1.5, low, seaward, 5, 24)
            if b['id'] == 179749031:   # the glazed control room on the Corbiere tower
                top = mid + b['height'] - 1.5
                out.revolve('Control room glazing', DARK, (x, 0, z), [(r * .8, top - .2), (r * .86, top + 2.3)], 16, cap_top=False)
                out.revolve('Control room roof', CONCRETE, (x, 0, z), [(r * .95, top + 2.3), (r * .95, top + 2.7)], 16, cap_bottom=True)
        else:
            slab(out, b, h)
    return out, [b['id'] for b in rest]


# ------------------------------------------------------------------------------- the settlement's houses

def houses_on(vertices, faces, footprints, tolerance=.08, weld=True):
    """Indices of the faces of a settlement mesh that belong to houses standing on these footprints.

    A house is a loose part of the mesh: its walls and roof, and its chimney apart. A part goes when its
    whole plan lies on one footprint and it either has the footprint's own corners or is a chimney.
    `weld` joins corners by place, for the packed library, where a corner is split by its normals; it
    also joins two houses that touch, so the blend's own mesh is read without it."""
    parent = list(range(len(vertices)))

    def root(i):
        while parent[i] != i:
            parent[i] = parent[parent[i]]
            i = parent[i]
        return i
    seen = {}
    for i, v in enumerate(vertices if weld else ()):
        key = tuple(round(c / tolerance) for c in v)
        parent[root(i)] = root(seen.setdefault(key, i))
    for f in faces:
        for i in f[1:]:
            parent[root(i)] = root(f[0])
    parts = {}
    for k, f in enumerate(faces):
        parts.setdefault(root(f[0]), []).append(k)
    boxes = []
    for p in footprints:
        p = clockwise(p)
        xs, zs = [q[0] for q in p], [q[1] for q in p]
        boxes.append((min(xs), max(xs), min(zs), max(zs), p))
    gone = []
    for ks in parts.values():
        plan = {(vertices[i][0], vertices[i][2]) for k in ks for i in faces[k]}
        xs, zs = [q[0] for q in plan], [q[1] for q in plan]
        for x0, x1, z0, z1, p in boxes:
            if min(xs) < x0 - .6 or max(xs) > x1 + .6 or min(zs) < z0 - .6 or max(zs) > z1 + .6:
                continue
            corners = sum(any(math.dist(q, c) < tolerance * 1.5 for q in plan) for c in p)
            chimney = max(xs) - min(xs) < 1.2 and max(zs) - min(zs) < 1.0
            if corners == len(p) or chimney:
                gone += ks
                break
    return sorted(gone)


def is_st_ouen_wall(x, z):
    lat, lon = latlon(x, z)
    return lon < -2.22 and 49.186 < lat < 49.238
