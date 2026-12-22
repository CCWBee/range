"""Every building's use, storeys, look and lit windows, with sums that let panes merge into one glow.

    python tools/shared_town_windows.py

Writes buildings.bin.gz, one row a building, and storeys.bin.gz, the light of each storey. A pane's light is a whole
number that comes from the building's seed, the storey and the column (`pane` in rebuild/shared/town/reference.mjs,
`panes` here), so the sum over a storey and over the building is exact and nothing changes brightness when windows merge.
"""
import json
import math

import numpy as np
from shapely.geometry import LineString, Point
from shapely.strtree import STRtree

import coast_models
from shared_town_common import OUT, ROOT, Table, area, chance, ground, save_manifest, seed_of, write_gz
from shared_town_districts import DISTRICTS, NAMES, ROOFS, TALL, VILLAGE, WALLS, district_index, style_of
from shared_town_landmarks import SITES, WALLS as BLOCKS
from shared_town_map import solid, world

UNIT = .2              # candela, along the wall's normal, for one unit of pane light
BAY = 2.75             # drawn metres of outside wall for each column of windows

# use: share of rooms lit and pane level upstairs, the same at street level, mean colour along the lamp ramp and its spread.
USES = {
    'house': (.42, 58, .52, 62, .34, .16), 'flats': (.46, 56, .46, 56, .38, .22), 'hotel': (.50, 62, .92, 110, .34, .10),
    'office': (.40, 74, .62, 88, .74, .12), 'shop': (.24, 60, .94, 190, .62, .22), 'school': (.12, 74, .22, 74, .74, .10),
    'hospital': (.72, 72, .82, 80, .74, .12), 'church': (.10, 40, .22, 46, .30, .08), 'industry': (.10, 70, .20, 84, .80, .14),
    'parking': (.96, 34, .96, 40, .78, .06), 'farm': (.05, 44, .10, 50, .35, .15), 'public': (.34, 72, .58, 84, .66, .14), 'dark': (0, 0, 0, 0, 0, 0),
}
USE = list(USES)
AWAY = .14             # homes with nobody in
DARK = ('garage', 'garages', 'shed', 'bunker', 'tower', 'ruins', 'collapsed', 'roof', 'canopy', 'construction', 'greenhouse', 'glasshouse', 'stable', 'stables', 'hut', 'no', 'toilets', 'service', 'pumping_station')
BY_BUILDING = {'house': 'house', 'detached': 'house', 'semidetached_house': 'house', 'terrace': 'house', 'bungalow': 'house', 'cabin': 'house', 'farm': 'house', 'residential': 'house',
               'apartments': 'flats', 'hotel': 'hotel', 'office': 'office', 'commercial': 'office', 'retail': 'shop', 'supermarket': 'shop', 'kiosk': 'shop', 'school': 'school', 'kindergarten': 'school',
               'hospital': 'hospital', 'church': 'church', 'chapel': 'church', 'place_of_worship': 'church', 'religious': 'church', 'industrial': 'industry', 'warehouse': 'industry', 'manufacture': 'industry',
               'hangar': 'industry', 'parking': 'parking', 'barn': 'farm', 'farm_auxiliary': 'farm', 'public': 'public', 'civic': 'public'}


# How far round its own landmark models the game's settlement draws nothing, in drawn metres (model_settlement.py).
CLEARED = dict(coast_models.MODELLED, **{'Corbière Lighthouse': 20, 'Fort Henry': 30})


def drawn_by_game(w):
    """Ids of the mapped buildings the game draws as its own models: the airport, the wartime structures, the
    battery and castle buildings, and whatever stands round a landmark it has a model of."""
    asset = lambda name: json.loads((ROOT / f'assets/{name}.json').read_text(encoding='utf-8'))
    footprint = {f['id']: f['points'] for f in asset('settlement')['features'] if f['kind'] == 'building'}
    sites = {}
    for site in asset('landmarks'):
        if site['name'] in CLEARED:
            sites.setdefault(site['name'], site['point'])         # the first of a name, as the settlement takes it
    assert len(sites) == len(CLEARED), sorted(sites)
    found = {f['id'] for f in asset('airport_geometry')['buildings']} | coast_models.not_houses()
    for i, b in enumerate(w.buildings):
        p = footprint.get(b['id'])
        c = (sum(q[0] for q in p) / len(p), sum(q[1] for q in p) / len(p)) if p else w.centres[i]
        if any(math.dist(c, at) < CLEARED[name] for name, at in sites.items()):
            found.add(b['id'])
    return found


def use_of(b, size, district, land):
    t, kind = b['t'], b['t']['building']
    if kind in DARK or t.get('military') == 'bunker' or 'bunker_type' in t or t.get('man_made') in ('storage_tank', 'tower') or t.get('historic') in ('ruins', 'martello_tower', 'castle', 'fort'):
        return 'dark'
    for key, table in (('amenity', {'parking': 'parking', 'place_of_worship': 'church', 'school': 'school', 'college': 'school', 'hospital': 'hospital', 'townhall': 'public', 'library': 'public',
                                    'police': 'public', 'theatre': 'public', 'cinema': 'public', 'marketplace': 'shop', 'pub': 'shop', 'bar': 'shop', 'restaurant': 'shop', 'cafe': 'shop',
                                    'fast_food': 'shop', 'bank': 'office', 'courthouse': 'public', 'bus_station': 'public', 'post_office': 'public'}),
                       ('tourism', {'hotel': 'hotel', 'guest_house': 'hotel', 'museum': 'public'}), ('aeroway', {'terminal': 'public', 'hangar': 'industry'})):
        if t.get(key) in table:
            return table[t[key]]
    if t.get('shop'):
        return 'shop'
    if t.get('office'):
        return 'office'
    if kind in BY_BUILDING:
        use = BY_BUILDING[kind]
        return 'flats' if use == 'house' and size > 420 else use
    u = chance(b['id'], 21)
    if size < 22:
        return 'dark'
    if district == 'Town Centre':
        return 'shop' if u < .62 else 'office' if u < .82 else 'flats'
    if district == 'Parade and Esplanade' and size > 160:
        return 'office' if u < .6 else 'flats'
    if district in ('La Collette', 'Old Harbours'):
        return 'industry' if u < .7 else 'office'
    if land in ('retail', 'commercial'):
        return 'shop' if u < .5 else 'office'
    if land == 'industrial':
        return 'industry'
    if land == 'farmyard':
        return 'farm' if size > 90 else 'house'
    if size > 700:
        return 'farm' if district in (None, 'Country') else 'public'
    return 'flats' if size > 280 and district not in (None, 'Country') else 'house'


def mix(seed, a, b):
    """The 32-bit hash the shader uses, on arrays."""
    with np.errstate(over='ignore'):
        h = np.uint32(seed) ^ (np.asarray(a, 'u4') * np.uint32(0x85EBCA6B)) ^ (np.asarray(b, 'u4') * np.uint32(0xC2B2AE35))
        h = (h ^ (h >> np.uint32(15))) * np.uint32(0x2C1B3C6D)
        h = (h ^ (h >> np.uint32(12))) * np.uint32(0x297A2D39)
        return h ^ (h >> np.uint32(15))


def panes(seed, storeys, columns, lit, level, lit0, level0):
    """Pane light in units, (storey, column). Two windows side by side are one room: lit together, alike in brightness."""
    s, c = np.mgrid[0:storeys, 0:columns]
    h = mix(np.full(s.shape, seed, 'u4'), s, c >> 1)
    share, strength = np.where(s == 0, lit0, lit), np.where(s == 0, level0, level)
    return np.where((h & 255) < share, 1 + (strength * (80 + ((h >> np.uint32(8)) & 127)) >> 7), 0).astype('i8')


FIELDS = [('id', 'i32', 1, 1, 'OpenStreetMap way, or minus the relation'), ('x', 'f32', 1, 1, 'm, centroid'), ('z', 'f32', 1, 1, 'm, centroid'), ('ground', 'f32', 1, 1, 'm, game ground at the centroid'),
          ('seed', 'u32', 1, 1, ''), ('glow', 'u32', 1, 1, 'pane units, the sum over every window'), ('columns', 'u16', 1, 1, 'windows round one storey'),
          ('first', 'u16', 1, 1, 'row of storeys.bin holding the ground storey'), ('wall', 'u16', 1, .1, 'm of outside wall, party walls left out'),
          ('height', 'u8', 1, .25, 'm to the eaves'), ('storeys', 'u8', 1, 1, ''), ('use', 'u8', 1, 1, 'index into uses'), ('district', 'u8', 1, 1, 'index into districts.names'),
          ('roof', 'u8', 1, 1, 'index into districts.roofs'), ('colour', 'u8', 1, 1, 'index into districts.walls'), ('lit', 'u8', 1, 1, 'of 256, rooms lit above the ground storey'),
          ('level', 'u8', 1, 1, 'pane strength above'), ('lit0', 'u8', 1, 1, 'of 256, ground storey'), ('level0', 'u8', 1, 1, 'ground storey'),
          ('warmth', 'u8', 1, 1 / 255, 'mean position along the lamp colour ramp'), ('spread', 'u8', 1, 1 / 255, 'half range of warmth from room to room'),
          ('flags', 'u8', 1, 1, '1 height from a published list, 2 storeys mapped, 4 in St Helier parish, 8 has a landmark model, 16 drawn by the game itself: draw nothing and light nothing'), ('spare', 'u8', 1, 1, '')]


def outside_wall(i, w):
    """Length of wall that no neighbour stands against."""
    o = w.outlines[i]
    near = [w.outlines[j] for j in w.outline_tree.query(o.buffer(.5)) if j != i and w.areas[j] > 10]
    line = o.exterior if hasattr(o, 'exterior') else o.boundary
    for n in near:
        line = line.difference(n.buffer(.4))
        if line.is_empty:
            return 0.
    return line.length


def build():
    w = world()
    find = district_index()
    plots = [(f['t']['landuse'], solid(f['p'])) for f in w.data['land'] if f['closed'] and f['t'].get('landuse') in ('retail', 'commercial', 'industrial', 'farmyard')]
    tree = STRtree([p for _, p in plots])
    heights = ground(w.centres)
    crowd = w.houses_near(w.centres, 90)
    modelled = {i for s in SITES.values() for i in s['replaces']}
    theirs = drawn_by_game(w) - modelled                       # a landmark inside one of those circles is still drawn here
    rows, storey_rows = {f[0]: [] for f in FIELDS}, []
    for i, b in enumerate(w.buildings):
        x, z = w.centres[i]
        size, t, number = float(w.areas[i]), b['t'], b['id'] * 8 + b.get('part', 0)
        inside = find(x, z)
        index = inside if inside is not None else (9 if crowd[i] >= 12 else 8)
        lots = [plots[k][0] for k in tree.query(Point(x, z), 'intersects')]
        use = use_of(b, size, NAMES[inside] if inside is not None else None, lots[0] if lots else '')
        storeys, metres, roof, wall = style_of(index, number, x, z)
        flags = 4 if inside is not None else 0
        levels = t.get('building:levels', '')
        height = None
        if b['id'] in TALL:
            storeys, height = TALL[b['id']][:2]
            roof, flags = 'flat', flags | 1
        elif use == 'parking':
            storeys, metres, roof = 5, 2.9, 'flat'
        elif levels.isdigit() and 1 <= int(levels) <= 8:       # higher tags without a published height have proved wrong
            storeys, flags = int(levels), flags | 2
        elif use == 'church':
            storeys, metres, roof = 1, 9, 'slate gable'
        elif use == 'industry' and index != 0:
            storeys, metres, roof = 1 + (size > 900), 4.5, 'low metal'
        elif size < 30 or t['building'] in ('garage', 'garages', 'shed', 'greenhouse', 'bungalow', 'kiosk', 'toilets', 'service'):
            storeys, metres = 1, 2.6
        elif use == 'dark' or use == 'farm':
            storeys, metres = min(storeys, 2), 2.8
        if use in ('office', 'hotel') and size > 500 and roof == 'slate gable':
            roof = 'flat'
        if t.get('roof:shape') == 'flat':
            roof = 'flat'
        if b['id'] in BLOCKS:
            height, storeys = BLOCKS[b['id']]
        height = min(63, storeys * metres + .4 if height is None else height)
        lit, level, lit0, level0, warmth, spread = USES[use]
        seed = seed_of(b['id'], b.get('part', 0), 77)
        run = outside_wall(i, w)
        columns = int(run // BAY) if (lit or lit0) and (b['id'] in BLOCKS or b['id'] not in modelled) and b['id'] not in theirs else 0
        if use == 'house' and seed % 1000 < AWAY * 1000:
            lit = lit0 = 0
        numbers = (round(lit * 256) if lit < 1 else 255, level, round(lit0 * 256), level0)
        light = panes(seed, storeys, columns, *numbers).sum(1) if columns else np.zeros(storeys, 'i8')
        assert light.max() < 65536
        colour = wall if use != 'industry' else ['pale metal', 'grey render', 'dark metal'][seed % 3]
        for name, value in dict(id=b['id'], x=x, z=z, ground=heights[i, 0], seed=seed, glow=light.sum(), columns=columns, first=len(storey_rows), wall=run, height=height, storeys=storeys,
                                use=USE.index(use), district=index, roof=ROOFS.index(roof), colour=list(WALLS).index(colour), lit=numbers[0], level=level, lit0=numbers[2], level0=level0,
                                warmth=warmth, spread=spread, flags=flags | (8 if b['id'] in modelled else 0) | (16 if b['id'] in theirs else 0), spare=0).items():
            rows[name].append(value)
        storey_rows += light.tolist()
    entry = Table('buildings', FIELDS, 'In the order of the ids. Footprints are in extract.json.gz under the same ids.').save({k: np.array(v) for k, v in rows.items()})
    entry.update(uses=USE, unit=UNIT, merge=dict(panes=[900, 1100], storeys=[1700, 2200], phone=dict(panes=[550, 700], storeys=[1700, 2200]),
                                           note='metres over which one form fades into the next; `phone` is the pair for the phone'))
    save_manifest('buildings', entry)
    write_gz(OUT / 'storeys.bin.gz', np.array(storey_rows, '<u2').tobytes())
    save_manifest('storeys', dict(file='storeys.bin.gz', type='u16', count=len(storey_rows), unit='pane units, the sum over one storey'))
    inside = np.array(rows['flags']) & 4 > 0
    return dict(buildings=len(rows['id']), storeys=len(storey_rows), parish=int(inside.sum()), candela=round(sum(rows['glow']) * UNIT),
                use={u: rows['use'].count(k) for k, u in enumerate(USE)}, district={n: int(np.sum((np.array(rows['district']) == k) & inside)) for k, n in enumerate(NAMES)},
                dark=sum(1 for g in rows['glow'] if g == 0), drawn_by_game=int(np.sum(np.array(rows['flags']) & 16 > 0)))


if __name__ == '__main__':
    print(build())
