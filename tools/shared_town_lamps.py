"""Street, harbour, apron and seafront lamps, placed by rule on the mapped roads.

    python tools/shared_town_lamps.py

Writes rebuild/shared/town/lamps.bin.gz and its entry in town.json. Eighteen lamps are mapped; every other one is
plausible and says so in `flags`. A road tagged unlit stays dark, and so do lanes away from buildings.
"""
import math
import zlib

import numpy as np
from scipy.spatial import cKDTree
from shapely.geometry import LineString, Point, Polygon, box
from shapely.ops import linemerge, unary_union

from shared_town_common import CARRIAGEWAY, SEA, WIDTH, Table, chance, ground, hidden, save_manifest, seed_of
from shared_town_map import walk, world

KINDS = ['street', 'main road', 'path', 'quay', 'apron', 'seafront', 'mapped', 'yard']
MAPPED, WALL = 1, 2

# Drawn spacing, mast height, light output in lumens, and how strongly the light is thrown forward.
CLASS = {
    'trunk': (32, 10, 11000, .45), 'primary': (32, 8, 8000, .45), 'secondary': (30, 8, 6500, .4), 'tertiary': (30, 7, 5200, .4),
    'residential': (28, 6, 3600, .35), 'unclassified': (30, 6, 3600, .35), 'living_street': (26, 5, 3000, .3), 'pedestrian': (22, 4.5, 3000, .15),
    'service': (28, 5, 2600, .3), 'footway': (24, 4, 1700, .1), 'cycleway': (24, 4, 1700, .1), 'path': (24, 4, 1700, .1),
}
CLASS['trunk_link'] = CLASS['primary_link'] = CLASS['primary']
CLASS['tertiary_link'] = CLASS['tertiary']
MAIN = ('trunk', 'primary', 'trunk_link', 'primary_link')
ORDER = ['trunk', 'trunk_link', 'primary', 'primary_link', 'secondary', 'tertiary', 'tertiary_link', 'pedestrian', 'residential', 'unclassified', 'living_street', 'service', 'cycleway', 'footway', 'path']
PATHS = ('service', 'cycleway', 'footway', 'path')
BUILT = 9              # buildings within 75 m that make a street a built-up one

# Linear red, green and blue with the brightest channel at 1.
SODIUM, WARM, NEUTRAL, WHITE = (1, .50, .13), (1, .70, .38), (1, .81, .57), (1, .92, .82)

# The harbours that are lit at night; boats dry out at the others in the dark.
LIT_HARBOURS = ('Elizabeth Marina', 'French Harbour', 'English Harbour', 'La Collette Yacht Basin', 'Old Harbour', 'St Helier Marina', 'Gorey Harbour')
# St Aubin's Harbour is drawn in the coastline itself, so it is found by a box: x0, x1, z0, z1.
ST_AUBIN = (2105, 2330, -2640, -2400)
# Working yards with light on masts: the ferry quay and the freight yards.
YARDS = [(3130, 3480, -5870, -5560), (3650, 4010, -6130, -5640)]
# Promenades, as boxes round the stretch of coast that has one: x0, x1, z0, z1.
SEAFRONT = {'St Aubin\'s Bay': (1200, 2560, -5700, -2560), 'Havre des Pas': (3450, 3900, -7300, -6480), 'Gorey': (2150, 2420, -11560, -10700), 'St Brelade\'s Bay': (2150, 2700, 250, 1250)}


class Lamps:
    def __init__(self):
        self.rows, self.cells = [], {}

    def near(self, x, z, gap):
        i, j = int(x // 40), int(z // 40)
        return any(math.hypot(x - r[0], z - r[1]) < gap for a in (-1, 0, 1) for b in (-1, 0, 1) for r in self.cells.get((i + a, j + b), ()))

    def add(self, x, z, height, colour, lumens, facing, beam, kind, flags=0):
        row = (x, z, height, colour, lumens, facing, beam, KINDS.index(kind), flags)
        self.rows.append(row)
        self.cells.setdefault((int(x // 40), int(z // 40)), []).append(row)


def colour_of(kind, tags, way):
    # A named road keeps one colour from end to end.
    u = chance(zlib.crc32(tags['name'].encode()) if tags.get('name') else way, 11)
    if kind in MAIN:
        return NEUTRAL if u < .55 else WARM if u < .85 else SODIUM
    if kind == 'pedestrian':
        return WARM
    return SODIUM if u < .34 else WARM if u < .86 else NEUTRAL


def place():
    w, lamps = world(), Lamps()
    for m in w.data['lamps']:
        t, (x, z) = m['t'], m['p']
        colour = {'white': NEUTRAL, 'orange': SODIUM}.get(t.get('light:colour'), SODIUM if t.get('lamp_type') == 'sodium' else WARM)
        near = min(w.driven_lines, key=lambda l: l.distance(Point(x, z)))
        q = near.interpolate(near.project(Point(x, z)))
        lamps.add(x, z, 5 if t.get('support') == 'wall' else 6, colour, 3600, math.atan2(q.y - z, q.x - x), .35, 'mapped', MAPPED | (WALL if t.get('support') == 'wall' else 0))

    ways = [r for r in w.roads if r['t']['highway'] in CLASS and r['t'].get('lit') != 'no' and not hidden(r['t']) and r['t'].get('area') != 'yes'
            and (r['t']['highway'] not in PATHS or r['t'].get('lit') == 'yes')]
    chains = w.chains(ways)
    chains.sort(key=lambda c: (ORDER.index(c[0]['t']['highway']), c[0]['id']))
    for way, points in chains:
        kind, tags = way['t']['highway'], way['t']
        gap, height, lumens, beam = CLASS[kind]
        sure = tags.get('lit') == 'yes'
        spots = list(walk(points, min(gap / 2, LineString(points).length / 2), gap))
        if not spots:
            continue
        crowd = w.houses_near([p for p, _ in spots])
        colour, side0 = colour_of(kind, tags, way['id']), 1 if way['id'] & 4 else -1
        half = WIDTH.get(kind, 4) / 2
        for k, (p, d) in enumerate(spots):
            built = crowd[k] >= BUILT
            # Between the villages a road is dark, a main road too, unless the map says it is lit.
            if not (sure or built):
                continue
            if kind in MAIN and not built and k % 2:
                continue                                # half as many out of town
            left = np.array([d[1], -d[0]])
            # A one way carriageway is lit from its own kerb; a wide road from both, turn about.
            side = 1 if tags.get('oneway') == 'yes' else side0 * (-1) ** k if half >= 3 else side0
            for s, off, wall in ((side, half + .7, 0), (-side, half + .7, 0), (side, half + .25, WALL), (-side, half + .25, WALL)):
                q = p + left * s * off
                wallward = w.to_building(*q)
                if wallward > .35 and w.off_carriageway(*q) and not lamps.near(*q, 13):
                    lamps.add(*q, min(height, 5.5) if wall else height, colour, lumens, math.atan2(-left[1] * s, -left[0] * s), beam, 'main road' if kind in MAIN else 'path' if kind in PATHS else 'street', wall)
                    break

    # Quays: just inside the edge of the harbour works and of the shore beside a lit harbour.
    lit = [m for n, m in w.marinas if n in LIT_HARBOURS]
    edges = [p.exterior for p in w.piers if any(p.distance(m) < 45 for m in lit)]
    # Every other quay is coastline within reach of the harbour water.
    x0, x1, z0, z1 = ST_AUBIN
    shore = unary_union([m.buffer(28) for m in lit] + [box(x0, z0, x1, z1)]).intersection(w.land.boundary)
    parts = linemerge(shore) if shore.geom_type == 'MultiLineString' else shore
    edges += sorted(getattr(parts, 'geoms', [parts]), key=lambda l: l.bounds)
    for line in edges:
        for p, d in walk(line.coords, 9, 29):
            n = np.array([d[1], -d[0]])
            q = next((p + n * s * 2.6 for s in (1, -1) if w.on_land([p + n * s * 2.6])[0]), None)
            if q is None or lamps.near(*q, 16) or w.to_building(*q) < .5 or not w.off_carriageway(*q):
                continue
            inward = (q - p) / 2.6
            lamps.add(*q, 9, SODIUM if chance(int(q[0]), int(q[1])) < .5 else WARM, 6000, math.atan2(inward[1], inward[0]), .3, 'quay')

    for x0, x1, z0, z1 in YARDS:
        for i in range(int((x1 - x0) // 46)):
            for j in range(int((z1 - z0) // 46)):
                q = (x0 + 46 * (i + .2 + .6 * chance(i, j, 1)), z0 + 46 * (j + .2 + .6 * chance(i, j, 2)))
                if w.on_land([q])[0] and w.to_building(*q) > 1 and w.off_carriageway(*q) and not lamps.near(*q, 26) and w.land.boundary.distance(Point(*q)) > 5:
                    lamps.add(*q, 14, NEUTRAL, 16000, chance(i, j, 3) * math.tau, .2, 'yard')

    # The apron: floodlight masts outside its edge on the side away from the runway, throwing light across it.
    aprons = [LineString(f['p']) for f in w.data['land'] if f['t'].get('aeroway') == 'apron' and f['closed']]
    paved = unary_union([Polygon(a.coords).buffer(0) for a in aprons]).buffer(3).buffer(-3)
    masts = []
    for part in sorted(getattr(paved, 'geoms', [paved]), key=lambda g: g.bounds):
        if part.area < 1500:
            continue
        middle = part.representative_point()
        for p, d in walk(part.exterior.coords, 20, 48):
            n = np.array([d[1], -d[0]])
            q = p + n * 5 if not part.contains(Point(*(p + n * 5))) else p - n * 5
            if q[0] > 150 and not paved.contains(Point(*q)) and w.to_building(*q) > 1 and w.off_carriageway(*q):
                masts.append((q, math.atan2(p[1] - q[1], p[0] - q[0])))
    clear = ground([q for q, _ in masts])[:, 4] == 0
    for (q, facing), ok in zip(masts, clear):
        if ok and not lamps.near(*q, 30):
            lamps.add(*q, 16, WHITE, 30000, facing, .8, 'apron')

    # Promenades: a row just behind the sea wall.
    for name, (x0, x1, z0, z1) in SEAFRONT.items():
        for p, d in walk(w.coast.coords, 10, 24):
            if not (x0 < p[0] < x1 and z0 < p[1] < z1):
                continue
            n = np.array([d[1], -d[0]])
            q = p + n * 4 if w.island.contains(Point(*(p + n * 4))) else p - n * 4
            road = min((w.driven_lines[i].distance(Point(*q)) for i in w.driven_tree.query(Point(*q).buffer(60))), default=99)
            if road < 60 and w.on_land([q])[0] and w.to_building(*q) > .5 and w.off_carriageway(*q) and not lamps.near(*q, 15):
                lamps.add(*q, 5, WARM, 3000, math.atan2(q[1] - p[1], q[0] - p[0]), .1, 'seafront')
    return lamps.rows


FIELDS = [('x', 'f32', 1, 1, 'm south'), ('z', 'f32', 1, 1, 'm west'), ('ground', 'f32', 1, 1, 'm, y of the game\'s ground here'),
          ('lumens', 'u16', 1, 2, 'lm'), ('height', 'u8', 1, .1, 'm above ground'), ('facing', 'u8', 1, 1 / 256, 'turns from +x towards +z, the way the light is thrown'),
          ('colour', 'u8', 3, 1 / 255, 'linear red, green, blue'), ('beam', 'u8', 1, 1 / 255, 'k in 1 + k cos(angle from facing)'),
          ('kind', 'u8', 1, 1, 'index into lampKinds'), ('flags', 'u8', 1, 1, '1 mapped, 2 fixed to a wall'), ('seed', 'u16', 1, 1, 'any use')]


def build():
    rows = place()
    at = np.array([r[:2] for r in rows])
    keep = world().on_land(at)
    heights = ground(at)
    keep &= (heights[:, 4] == 0) & (heights[:, 0] > SEA + .5)
    rows = [r for r, k in zip(rows, keep) if k]
    # Rows run in 256 m cells, so a renderer can cut the table into batches that lie together.
    order = sorted(range(len(rows)), key=lambda i: (rows[i][0] // 256, rows[i][1] // 256, rows[i][0], rows[i][1]))
    y = heights[keep, 0]
    rows, y = [rows[i] for i in order], y[order]
    column = lambda i: np.array([r[i] for r in rows])
    table = Table('lamps', FIELDS, 'Sorted by 256 m cell. Mapped lamps have flag 1; all others are placed by rule.')
    entry = table.save(dict(x=column(0), z=column(1), ground=y, height=column(2), colour=column(3), lumens=column(4), facing=np.floor(column(5) / math.tau * 256 + .5) % 256 / 256,
                            beam=column(6), kind=column(7), flags=column(8), seed=np.array([seed_of(round(r[0] * 8), round(r[1] * 8)) & 65535 for r in rows])))
    entry['kinds'] = KINDS
    save_manifest('lamps', entry)
    return {k: int(np.sum(column(7) == i)) for i, k in enumerate(KINDS)} | {'all': len(rows)}


if __name__ == '__main__':
    print(build())
