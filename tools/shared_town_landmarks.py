"""The buildings St Helier is known by, as plain geometry on their mapped footprints.

    python tools/shared_town_landmarks.py

Writes landmarks.bin.gz and landmarks.json. Plans come from the mapped outlines at the game's 0.85 scale; heights are
true. `size` says where each height comes from: a published list, a mapped tag, or an estimate from the kind of
building. The castles, forts, the breakwater, the lighthouse and the airport are already in the game and are not here.
"""
import math

import numpy as np
from shapely.geometry import Point, Polygon

from shapes import Pieces, clockwise, fan, offset_loop
from shared_town_common import OUT, SCALE, ground, save_manifest, write_gz, write_json
from shared_town_map import world

LIST = 'List of tallest buildings and structures in Jersey, Wikipedia'
MATERIALS = {  # linear colour, roughness
    'render_white': ((.56, .56, .53), .8), 'render_cream': ((.52, .46, .34), .8), 'granite_pink': ((.31, .24, .20), .9), 'granite_grey': ((.24, .23, .22), .9), 'stone_pale': ((.45, .42, .36), .85),
    'brick': ((.26, .12, .08), .9), 'slate': ((.07, .08, .09), .6), 'roof_flat': ((.16, .16, .16), .9), 'metal_pale': ((.42, .44, .45), .45), 'metal_dark': ((.10, .11, .12), .5), 'glass': ((.05, .07, .08), .1), 'concrete': ((.34, .33, .31), .85),
}


class Site:
    """One landmark: the outlines it stands on and the shapes added to it, in game coordinates less the site's own."""

    def __init__(self, ids):
        w = world()
        at = [i for n in ids for i, b in enumerate(w.buildings) if b['id'] == n]
        assert len(at) >= len(ids), ids
        self.outlines = {w.buildings[i]['id']: w.outlines[i] for i in at}
        c = np.mean([w.centres[i] for i in at], 0)
        self.x, self.z = float(c[0]), float(c[1])
        corners = [p for o in self.outlines.values() for p in o.exterior.coords]
        h = ground([(self.x, self.z)] + corners)
        self.y = float(np.median(h[1:, 0]))
        self.sunk = float(h[1:, 1:3].min() - self.y - 1.5)        # far enough down to meet the drawn ground on both tiers
        self.main, self.fine = Pieces(), Pieces()

    def plan(self, n, inset=0.):
        p = self.outlines[n].simplify(.35)
        if inset:
            q = p.buffer(-inset, join_style=2).simplify(.2)
            p = max(getattr(q, 'geoms', [q]), key=lambda g: g.area)
        return clockwise([(a - self.x, b - self.z) for a, b in p.exterior.coords])

    def rect(self, n):
        """Centre, long side, short side and the direction of the long side of the box round an outline."""
        q = list(self.outlines[n].minimum_rotated_rectangle.exterior.coords)
        a, b = np.array(q[1]) - q[0], np.array(q[2]) - q[1]
        if np.hypot(*a) < np.hypot(*b):
            a, b = b, a
        c = np.mean(q[:4], 0) - (self.x, self.z)
        return c, float(np.hypot(*a)), float(np.hypot(*b)), math.atan2(a[1], a[0])

    def block(self, n, material, top, inset=0., bottom=None, parapet=.9, roof='roof_flat'):
        """Walls on the outline, with a parapet standing above a flat roof."""
        p = self.plan(n, inset)
        self.main.prism('walls', material, p, self.sunk if bottom is None else bottom, top - parapet, lid=not parapet)
        if parapet:
            q = offset_loop(p, -.35)
            if Polygon(q).is_valid and Polygon(q).area > 2:
                self.main.ring('parapet', material, p, q, top - parapet, top, top - parapet)
                self.main[-1]['material'] = material
            else:
                self.main.prism('lid', roof, p, top - parapet, top)
        return p

    def bands(self, n, material, levels, out=.45, thick=.35):
        """Balcony or floor slabs, which give a tower its lines."""
        p = clockwise(offset_loop(self.plan(n), out))
        if Polygon(p).is_valid:
            for y in levels:
                self.fine.prism('slab', material, p, y - thick, y, floor=True)

    def gable(self, material, c, long, wide, along, bottom, eaves, ridge, roof='slate', to=None):
        """A pitched roof on a box, the ridge along the long side."""
        u, v = np.array([math.cos(along), math.sin(along)]), np.array([-math.sin(along), math.cos(along)])
        ring = lambda s, shape: [(*(np.array(c) + u * s + v * t)[:1], y, (np.array(c) + u * s + v * t)[1]) for t, y in shape]
        half = wide / 2
        body = [(-half, bottom), (half, bottom), (half, eaves), (0, ridge), (-half, eaves)]
        (to or self.main).loft('gable', material, [ring(-long / 2, body), ring(long / 2, body)], smooth=False)
        slab = [(-half - .3, eaves - .2), (0, ridge), (half + .3, eaves - .2), (half + .3, eaves + .15), (0, ridge + .35), (-half - .3, eaves + .15)]
        (to or self.main).loft('roof', roof, [ring(-long / 2 - .3, slab), ring(long / 2 + .3, slab)], smooth=False)

    def spot(self, c, along, s=0., t=0.):
        return float(c[0] + math.cos(along) * s - math.sin(along) * t), float(c[1] + math.sin(along) * s + math.cos(along) * t)

    def tower(self, material, at, side, along, top, spire=0., spire_material='slate', sides=8):
        self.main.box('tower', material, (at[0], (top + self.sunk) / 2, at[1]), (side, top - self.sunk, side), -along)
        for a, b in ((1, 1), (1, -1), (-1, 1), (-1, -1)):
            p = self.spot(at, along, a * side * .44, b * side * .44)
            self.fine.box('pinnacle', material, (p[0], top + 1.1, p[1]), (side * .13, 2.2, side * .13), -along, .3)
        if spire:
            self.main.revolve('spire', spire_material, (at[0], top, at[1]), [(side * .47, 0), (.12, spire)], sides, smooth=False)


def flats(n, storeys, height, wall='render_white', slab='concrete', every=1, plant=True):
    def make(s):
        ids = n if isinstance(n, list) else [n]
        for k in ids:
            top = height[k] if isinstance(height, dict) else height
            count = storeys[k] if isinstance(storeys, dict) else storeys
            s.block(k, wall, top)
            if every:
                s.bands(k, slab, [top * f / count for f in range(1, count, every)])
            if plant:
                c = s.outlines[k].representative_point()
                _, long, wide, along = s.rect(k)
                s.main.box('plant', 'metal_dark', (c.x - s.x, top + .6, c.y - s.z), (long * .28, 3, wide * .3), -along)
    return make


def st_thomas(s):
    c, long, wide, along = s.rect(185951766)
    s.gable('granite_grey', c, long * .96, wide * .46, along, s.sunk, 15, 24)
    for t in (-1, 1):                       # aisles
        p = s.spot(c, along, long * .02, t * wide * .33)
        s.gable('granite_grey', p, long * .72, wide * .3, along, s.sunk, 7, 11)
    s.gable('granite_grey', s.spot(c, along, long * .12), wide * .98, wide * .36, along + math.pi / 2, s.sunk, 14, 21)
    # The street front is the end nearer to New Street, to the south.
    end = max((s.spot(c, along, k * long * .42) for k in (1, -1)), key=lambda p: p[0])
    s.tower('granite_grey', end, 7.2 * SCALE, along, 33.8, 26, 'granite_grey')


def parish_church(s):
    c, long, wide, along = s.rect(166368172)
    for t in (-1, 1):
        s.gable('granite_pink', s.spot(c, along, 0, t * wide * .25), long * .98, wide * .48, along, s.sunk, 7, 12.5)
    s.gable('granite_pink', c, wide * 1.02, 8 * SCALE, along + math.pi / 2, s.sunk, 7, 12)
    s.tower('granite_pink', s.spot(c, along, long * .02), 8.2 * SCALE, along, 20, 3.5, 'slate', 4)


def st_marks(s):
    c, long, wide, along = s.rect(902307798)
    s.gable('render_cream', c, long * .9, wide, along, s.sunk, 9, 14)
    end = max((s.spot(c, along, k * long * .46) for k in (1, -1)), key=lambda p: p[0])
    s.tower('render_cream', end, 5.4 * SCALE, along, 22, 15, 'stone_pale')


def college(s):
    c, long, wide, along = s.rect(168566261)
    s.block(168566261, 'granite_pink', 10.5)
    s.gable('granite_pink', c, long * .62, 12 * SCALE, along, s.sunk, 13, 19)
    for a in (-1, 1):
        for b in (-1, 1):
            p = s.spot(c, along, a * long * .32, b * 6 * SCALE)
            s.main.revolve('turret', 'granite_pink', (p[0], s.sunk, p[1]), [(1.5, 0), (1.5, 19 - s.sunk), (1.8, 19.2 - s.sunk), (1.8, 21 - s.sunk)], 8, smooth=False)


def power_station(s):
    c, long, wide, along = s.rect(168115276)
    s.block(168115276, 'metal_pale', 19, parapet=1.2)
    s.main.box('hall', 'metal_dark', (*np.array([c[0], 22]), c[1]), (long * .55, 7, wide * .5), -along)
    p = s.spot(c, along, -long * .36, wide * .62)
    s.main.revolve('chimney', 'concrete', (p[0], s.sunk, p[1]), [(5.0 * SCALE, 0), (3.6 * SCALE, 55), (2.9 * SCALE, 106 - s.sunk - 3), (3.1 * SCALE, 106 - s.sunk - 3), (3.1 * SCALE, 106 - s.sunk)], 20)


def waste_plant(s):
    c, long, wide, along = s.rect(166536599)
    s.block(166536599, 'metal_pale', 16, parapet=.8)
    u = lambda a, b: s.spot(c, along, a * long, b * wide)
    # The tall hall slopes from 37 m down towards the sea.
    ring = lambda a, y: [(*u(a, -.27)[:1], y0, u(a, -.27)[1]) if k == 0 else (u(a, .27)[0], y0, u(a, .27)[1]) for k, y0 in ((0, 14), (1, 14), (1, y), (0, y))]
    s.main.loft('hall', 'glass', [ring(-.38, 37), ring(.1, 33), ring(.36, 22)], smooth=False)


def radisson(s):
    s.block(177466803, 'render_white', 24)
    s.bands(177466803, 'metal_pale', [4.5, 21], .5, .5)


def grand(s):
    p = s.block(166616049, 'render_white', 21)
    s.bands(166616049, 'stone_pale', [4.2, 17.6], .4)
    c, long, wide, along = s.rect(166616049)
    q = s.outlines[166616049].representative_point()
    s.main.box('attic', 'slate', (q.x - s.x, 22.6, q.y - s.z), (long * .5, 4, wide * .3), -along, .85)


def pomme(s):
    s.block(166375401, 'render_cream', 17.5)
    s.main.prism('mansard', 'slate', s.plan(166375401, 1.), 16.5, 20.3, .8)
    s.bands(166375401, 'render_white', [4.3, 14.2], .35)


def liberation(s):
    c, long, wide, along = s.rect(166475583)
    s.block(166475583, 'glass', 7.5, parapet=0)
    # A long curved roof over the stands.
    rows = []
    for k in range(9):
        t = (k / 8 - .5) * wide * 1.12
        rows.append((t, 8 + 4.2 * math.cos((k / 8 - .5) * math.pi)))
    shape = rows + [(t, y - .5) for t, y in reversed(rows)]
    ring = lambda a: [(s.spot(c, along, a, t)[0], y, s.spot(c, along, a, t)[1]) for t, y in shape]
    s.main.loft('roof', 'metal_pale', [ring(-long * .5), ring(long * .5)], smooth=False)


def ferry_terminal(s):
    c, long, wide, along = s.rect(166516080)
    s.block(166516080, 'metal_pale', 9.5)
    s.main.box('hall', 'glass', (c[0], 11, c[1]), (long * .4, 5, wide * .4), -along)
    s.main.box('hall_roof', 'metal_pale', (c[0], 13.8, c[1]), (long * .46, .6, wide * .46), -along)


def town_hall(s):
    c, long, wide, along = s.rect(206501841)
    s.block(206501841, 'stone_pale', 15)
    s.main.box('roof', 'slate', (c[0], 17, c[1]), (long * .8, 5, wide * .78), -along, .55)
    s.bands(206501841, 'stone_pale', [5, 13.6], .4)


def states(s):
    c, long, wide, along = s.rect(166370801)
    s.block(166370801, 'granite_pink', 15)
    s.gable('granite_pink', c, long * .9, wide * .8, along, 13, 15, 19)
    s.bands(166370801, 'stone_pale', [5, 14], .35)
    p = s.spot(c, along, long * .3)
    s.main.box('lantern', 'stone_pale', (p[0], 20, p[1]), (3, 4, 3), -along)
    s.main.revolve('cap', 'slate', (p[0], 22, p[1]), [(2, 0), (1.5, 1.2), (.2, 2.4)], 10)


def market(s):
    c, long, wide, along = s.rect(166365707)
    s.block(166365707, 'granite_pink', 7.5)
    for t in (-.3, 0, .3):                   # three glazed roofs on iron columns
        s.gable('glass', s.spot(c, along, 0, t * wide), long * .66, wide * .26, along, 6, 8.6, 11.8, 'glass')
    s.main.revolve('dome', 'glass', (c[0], 10, c[1]), [(6.2, 0), (6.2, 1.6), (4.8, 3.8), (2.4, 5.2), (.4, 5.7)], 16)


def opera(s):
    c, long, wide, along = s.rect(802022765)
    s.block(802022765, 'render_cream', 14)
    s.gable('render_cream', c, long * .5, wide * .7, along, 12, 15, 18.5)
    s.main.box('fly_tower', 'render_cream', (*[s.spot(c, along, long * .3)[0], 17], s.spot(c, along, long * .3)[1]), (long * .22, 8, wide * .66), -along)


def almorah(s):
    s.block(412616395, 'render_cream', 13, parapet=1.2, roof='slate')
    s.bands(412616395, 'render_white', [3.4, 6.5, 12], .5)


def hospital(s):
    s.block(802048127, 'concrete', 39.6)
    s.bands(802048127, 'render_white', [39.6 * k / 8 for k in range(1, 8)], .3, 1.1)
    p = s.outlines[802048127].representative_point()
    _, long, wide, along = s.rect(802048127)
    s.main.box('plant', 'metal_dark', (p.x - s.x, 39.9, p.y - s.z), (long * .3, 3, wide * .25), -along)


def offices(heights, wall):
    def make(s):
        for n, top in heights.items():
            s.block(n, wall, top)
            s.bands(n, 'metal_dark' if wall != 'glass' else 'stone_pale', [top * k / round(top / 4) for k in range(1, round(top / 4))], .15, .8)
            p = s.outlines[n].representative_point()
            _, long, wide, along = s.rect(n)
            s.main.box('plant', 'metal_dark', (p.x - s.x, top + .6, p.y - s.z), (long * .5, 2.6, wide * .4), -along)
    return make


E_ = 'estimate'
SITES = {
    'St Thomas\' Church': dict(ids=[185951766], make=st_thomas, height=59.8, size='about 196 ft in all, 111 ft of it tower, from search summaries of the heritage listing and the press; nave estimated'),
    'La Collette Power Station': dict(ids=[168115276], make=power_station, height=106, size=f'chimney 106 m, {LIST}; its place beside the hall and the hall height estimated'),
    'Energy from waste plant': dict(ids=[166536599], make=waste_plant, height=37, size=f'37 m, {LIST}; slope of the hall estimated'),
    'General Hospital': dict(ids=[802048127], make=hospital, height=39.6, size=f'39.6 m and 8 floors, {LIST}; which wing is the tall one is an estimate'),
    'The Cedars': dict(ids=[210686765], make=flats(210686765, 16, 48), height=48, size=f'48 m and 16 floors, {LIST}; outline matched by address'),
    'La Collette flats': dict(ids=[210684090], make=flats(210684090, 14, 43, 'render_cream'), height=43, size=f'43 m and 14 floors, {LIST}; outline matched by place only'),
    'Plaisant Court': dict(ids=[206907613], make=flats(206907613, 13, 40, 'render_cream'), height=40, size=f'40 m and 13 floors, {LIST}'),
    'De Quetteville Court': dict(ids=[206670190], make=flats(206670190, 9, 30, 'brick'), height=30, size=f'30 m and 9 floors, {LIST}; wall material estimated'),
    'Hue Court': dict(ids=[959779831, 959779833], make=flats([959779831, 959779833], 10, 33, 'render_white'), height=33, size=f'33 m and 10 floors, {LIST}; outlines matched by address'),
    'Westmount Quarry': dict(ids=[813992005, 813992007], make=flats([813992005, 813992007], 10, 33.5, 'render_white', 'metal_pale'), height=33.5, size=f'33.5 m and 10 floors, {LIST}'),
    'Marina Court': dict(ids=[207730355], make=flats(207730355, 10, 31.5, 'brick'), height=31.5, size=f'31.5 m and 10 floors, {LIST}; wall material estimated'),
    'Horizon': dict(ids=[1308453418, 1308453419, 1308453420], make=flats([1308453418, 1308453419, 1308453420], {1308453418: 9, 1308453419: 10, 1308453420: 8}, {1308453418: 33.5, 1308453419: 36.5, 1308453420: 30.1}, 'stone_pale', 'metal_pale'), height=36.5, size=f'36.5, 33.5 and 30.1 m, {LIST}; which block is which is an estimate'),
    'Government offices, Union Street': dict(ids=[1087986776], make=offices({1087986776: 31.9}, 'stone_pale'), height=31.9, size=f'31.9 m and 7 floors, {LIST}'),
    'International Finance Centre': dict(ids=[692238580, 692238581, 1354940261], make=offices({692238580: 25, 692238581: 25, 1354940261: 25}, 'glass'), height=25, size='six office floors at about 4 m, estimate'),
    'Radisson Blu Waterfront Hotel': dict(ids=[177466803], make=radisson, height=24, size=E_),
    'Grand Jersey': dict(ids=[166616049], make=grand, height=24.6, size=E_),
    'Pomme d\'Or': dict(ids=[166375401], make=pomme, height=20.3, size=E_),
    'Liberation Station': dict(ids=[166475583], make=liberation, height=12.2, size=E_),
    'Elizabeth Terminal': dict(ids=[166516080], make=ferry_terminal, height=14.1, size=E_),
    'Town Hall': dict(ids=[206501841], make=town_hall, height=19.5, size=E_),
    'St Helier Parish Church': dict(ids=[166368172], make=parish_church, height=23.5, size=E_),
    'States Buildings': dict(ids=[166370801], make=states, height=24.4, size=E_),
    'Central Market': dict(ids=[166365707], make=market, height=15.7, size=E_),
    'Opera House': dict(ids=[802022765], make=opera, height=21, size=E_),
    'St Mark\'s Church': dict(ids=[902307798], make=st_marks, height=37, size=E_),
    'Victoria College': dict(ids=[168566261], make=college, height=21, size=E_),
    'Almorah Crescent': dict(ids=[412616395], make=almorah, height=13, size='four mapped storeys'),
}
# Walls that stand on the mapped outline, as height and storeys, so that the windows of the building table fit them.
# An outline that is missing here has walls that leave it, such as a nave, and gets no windows.
WALLS = {
    168115276: (19, 4), 166536599: (16, 3), 802048127: (39.6, 8), 210686765: (48, 16), 210684090: (43, 14), 206907613: (40, 13), 206670190: (30, 9), 959779831: (33, 10), 959779833: (33, 10),
    813992005: (33.5, 10), 813992007: (33.5, 10), 207730355: (31.5, 10), 1308453418: (33.5, 9), 1308453419: (36.5, 10), 1308453420: (30.1, 8), 1087986776: (31.9, 7), 692238580: (25, 6), 692238581: (25, 6),
    1354940261: (25, 6), 177466803: (24, 7), 166616049: (21, 6), 166375401: (17.5, 5), 166475583: (7.5, 1), 166516080: (9.5, 2), 206501841: (15, 3), 166370801: (15, 3), 166365707: (7.5, 1), 802022765: (14, 4),
    168566261: (10.5, 2), 412616395: (13, 4),
}
for _s in SITES.values():
    _s['replaces'] = _s['ids']


def pack(pieces):
    """Triangles with their own flat corners: position, normal, material; smooth pieces share theirs."""
    out, order = [], []
    for p in pieces:
        v = np.array(p['vertices'])
        tri = [t for f in p['faces'] for t in fan(f)]
        n = np.array([np.cross(v[b] - v[a], v[c] - v[a]) for a, b, c in tri])
        size = np.linalg.norm(n, axis=1)
        tri, n = [t for t, s in zip(tri, size) if s > 1e-7], n[size > 1e-7]
        flat = n / np.linalg.norm(n, axis=1)[:, None]
        if p['smooth']:
            # Corners share a normal where the faces turn by less than 50 degrees.
            touching = {}
            for k, t in enumerate(tri):
                for a in t:
                    touching.setdefault(a, []).append(k)
            corner = [[sum(n[j] for j in touching[a] if flat[j] @ flat[k] > .64) for a in t] for k, t in enumerate(tri)]
        else:
            corner = [[flat[k]] * 3 for k in range(len(tri))]
        seen = {}
        base = len(out)
        for t, c in zip(tri, corner):
            for a, m in zip(t, c):
                m = tuple(np.round(m / np.linalg.norm(m) * 127).astype(int))
                key = a, m
                if key not in seen:
                    seen[key] = len(out)
                    out.append((v[a], m, list(MATERIALS).index(p['material'])))
                order.append(seen[key])
        p['range'] = (len(order) - 3 * len(tri), 3 * len(tri))
    return out, order


def build():
    kind = np.dtype([('p', '<f4', 3), ('n', 'i1', 3), ('m', 'u1')])
    vertices, index, sites = [], [], []
    for name, spec in SITES.items():
        s = Site(spec['ids'])
        spec['make'](s)
        v, order = pack(list(s.main) + list(s.fine))
        main = sum(p['range'][1] for p in s.main)
        # The stated height is the top of the building itself; a plant room stands above it and is counted in `top`.
        top = max(q[0][1] for q in v)
        bare = max(y for p in list(s.main) + list(s.fine) if p['name'] != 'plant' for _, y, _ in p['vertices'])
        assert abs(bare - spec['height']) < .2, (name, bare)
        sites.append(dict(name=name, position=[round(s.x, 3), round(s.y, 3), round(s.z, 3)], height=spec['height'], top=round(float(top), 2), size=spec['size'], replaces=spec['replaces'], walls={str(i): WALLS.get(i) for i in spec['ids']}, baseVertex=len(vertices), vertices=len(v),
                          firstIndex=len(index), indices=len(order), indicesWithoutDetail=main, pieces=[dict(name=p['name'], first=p['range'][0], count=p['range'][1]) for p in list(s.main) + list(s.fine)]))
        vertices += v
        index += order
    rows = np.zeros(len(vertices), kind)
    rows['p'], rows['n'], rows['m'] = [q[0] for q in vertices], [q[1] for q in vertices], [q[2] for q in vertices]
    index = np.array(index, '<u2')
    if len(index) % 2:
        index = np.append(index, index[-1:] * 0)
    write_gz(OUT / 'landmarks.bin.gz', rows.tobytes() + index.tobytes())
    write_json(OUT / 'landmarks.json', dict(materials=[dict(name=k, colour=c, roughness=r) for k, (c, r) in MATERIALS.items()], sites=sites), indent=None)
    count = sum(s['indices'] for s in sites) // 3
    save_manifest('landmarks', dict(file='landmarks.bin.gz', sites='landmarks.json', stride=16, vertices=len(rows), layout='position f32 x 3 (metres from the site), normal i8 x 3 (of 127), material u8', indexOffset=rows.nbytes, index='u16, relative to baseVertex',
                                    triangles=count, trianglesWithoutDetail=sum(s['indicesWithoutDetail'] for s in sites) // 3, gpuBytes=rows.nbytes + index.nbytes))
    return dict(sites=len(sites), triangles=count, without_detail=sum(s['indicesWithoutDetail'] for s in sites) // 3, bytes=rows.nbytes + index.nbytes, most=sorted(((s['indices'] // 3, s['name']) for s in sites), reverse=True)[:5])


if __name__ == '__main__':
    print(build())
