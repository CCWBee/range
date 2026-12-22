"""St Helier in nine districts: how high, what roofs, what walls.

    python tools/shared_town_districts.py

Writes districts.json: a true partition of the parish as polygons, and each district's storey, roof and wall mix. The
boundaries are drawn by hand after the ten character areas of the 2005 St Helier Urban Character Appraisal, which also
gives the storey ranges; the wall colours are an estimate. `style_of` is what the building table uses.
"""
from shapely.geometry import MultiPolygon, Point, Polygon
from shapely.ops import unary_union

from shared_town_common import OUT, SCALE, chance, save_manifest, write_json
from shared_town_map import world

# Linear colours, brightest walls near .6 so that dusk has somewhere to go.
WALLS = {
    'white render': (.56, .56, .53), 'cream render': (.55, .49, .36), 'grey render': (.34, .35, .35), 'ochre render': (.47, .33, .17),
    'pale blue render': (.34, .43, .49), 'pink render': (.52, .34, .29), 'pink granite': (.31, .24, .20), 'grey granite': (.24, .23, .22),
    'red brick': (.26, .12, .08), 'pale stone': (.45, .42, .36), 'glass and metal': (.13, .16, .19), 'pale metal': (.40, .42, .43), 'dark metal': (.12, .13, .14),
}
ROOFS = ['slate gable', 'slate hip', 'mansard', 'flat', 'low metal', 'parapet and low slate', 'tile gable']

# Shares, not rules: each building draws its own. Storeys are the range of ordinary buildings; the few tall ones are named in TALL.
DISTRICTS = [
    dict(name='La Collette', storeys={1: .5, 2: .4, 3: .1}, metres=4.2, roofs={'low metal': .65, 'flat': .35},
         walls={'pale metal': .4, 'dark metal': .2, 'grey render': .3, 'grey granite': .1}, note='industry and the power station on reclaimed ground'),
    dict(name='Waterfront', storeys={3: .1, 4: .3, 5: .35, 6: .25}, metres=3.2, roofs={'flat': .75, 'low metal': .25},
         walls={'white render': .3, 'pale stone': .25, 'glass and metal': .3, 'ochre render': .15}, note='hotel, flats and leisure buildings standing apart'),
    dict(name='Old Harbours', storeys={2: .35, 3: .5, 4: .15}, metres=3.2, roofs={'slate gable': .55, 'parapet and low slate': .15, 'flat': .15, 'low metal': .15},
         walls={'pink granite': .25, 'cream render': .2, 'pale blue render': .12, 'pink render': .13, 'white render': .2, 'ochre render': .1}, note='quayside warehouses with strong colours on the east side'),
    dict(name='Havre des Pas', storeys={2: .35, 3: .5, 4: .15}, metres=3.1, roofs={'slate gable': .45, 'slate hip': .25, 'mansard': .2, 'flat': .1},
         walls={'white render': .42, 'cream render': .28, 'pale blue render': .12, 'pink render': .1, 'grey render': .08}, note='Victorian terraces, villas and guest houses'),
    dict(name='Parade and Esplanade', storeys={2: .1, 3: .35, 4: .25, 5: .2, 6: .1}, metres=3.3, roofs={'slate gable': .3, 'mansard': .15, 'flat': .4, 'parapet and low slate': .15},
         walls={'pale stone': .25, 'white render': .25, 'glass and metal': .18, 'cream render': .2, 'red brick': .07, 'pink granite': .05}, note='terraces round the Parade and four to six storey offices towards the sea'),
    dict(name='Town Centre', storeys={2: .2, 3: .55, 4: .2, 5: .05}, metres=3.2, roofs={'slate gable': .5, 'parapet and low slate': .25, 'mansard': .1, 'flat': .15},
         walls={'white render': .32, 'cream render': .28, 'grey render': .1, 'pink granite': .1, 'pale blue render': .07, 'pink render': .06, 'red brick': .07}, note='narrow plots flush with the pavement'),
    dict(name='Town North', storeys={2: .45, 3: .48, 4: .07}, metres=3.0, roofs={'slate gable': .72, 'slate hip': .08, 'parapet and low slate': .1, 'flat': .1},
         walls={'white render': .36, 'cream render': .3, 'grey render': .12, 'pink render': .08, 'pale blue render': .07, 'pink granite': .07}, note='streets of small terraces'),
    dict(name='Slopes', storeys={2: .55, 3: .38, 4: .07}, metres=2.9, roofs={'slate gable': .4, 'slate hip': .3, 'tile gable': .15, 'flat': .15},
         walls={'white render': .48, 'cream render': .3, 'grey render': .08, 'pink granite': .1, 'ochre render': .04}, note='villas, flats and set-piece terraces on the hill round the town'),
    dict(name='Country', storeys={1: .22, 2: .72, 3: .06}, metres=2.7, roofs={'slate gable': .6, 'tile gable': .25, 'slate hip': .15},
         walls={'pink granite': .3, 'white render': .35, 'cream render': .25, 'grey render': .1}, note='farms and houses in the north of the parish, and the style for the rest of the island'),
]
VILLAGE = dict(name='Built-up outside St Helier', storeys={1: .2, 2: .7, 3: .1}, metres=2.7, roofs={'slate gable': .45, 'tile gable': .35, 'slate hip': .1, 'flat': .1},
               walls={'white render': .48, 'cream render': .32, 'pink granite': .1, 'grey render': .1}, note='index 9; used outside the parish where houses stand close')

# Hand-drawn outlines, (x, z). The first that holds a point wins, and what none holds is Slopes.
OUTLINES = [
    ('La Collette', [(3592, -5560), (3592, -6010), (3700, -6190), (5200, -6400), (5200, -5300), (3592, -5300)]),
    ('Waterfront', [(2475, -5600), (2540, -5712), (2612, -5768), (2690, -5838), (2726, -5848), (2811, -5847), (2938, -5907), (2978, -5945), (3095, -5865), (3200, -5800), (3345, -5790), (3592, -5560), (3592, -5300), (2475, -5300)]),
    ('Old Harbours', [(2978, -5945), (3036, -6043), (3104, -6130), (3176, -6212), (3300, -6150), (3430, -6085), (3592, -6060), (3592, -5560), (3345, -5790), (3200, -5800), (3095, -5865)]),
    ('Old Harbours', [(3200, -5250), (4300, -5250), (4300, -4500), (3200, -4500)]),                 # Elizabeth Castle and its rocks
    ('Havre des Pas', [(3590, -6170), (3400, -6440), (3438, -6567), (3452, -6690), (3469, -6777), (3535, -7018), (3600, -7600), (4600, -7600), (4600, -6200), (3700, -6190)]),
    ('Town Centre', [(2650, -6112), (2770, -6040), (2870, -6052), (2935, -6030), (3010, -6044), (3036, -6043), (3104, -6130), (3176, -6212), (3190, -6330), (3140, -6480), (3125, -6650), (2905, -6665), (2745, -6610), (2640, -6500), (2612, -6350), (2598, -6200)]),
    ('Parade and Esplanade', [(2330, -5700), (2475, -5600), (2540, -5712), (2612, -5768), (2690, -5838), (2726, -5848), (2811, -5847), (2938, -5907), (2978, -5945), (3036, -6043), (3010, -6044), (2935, -6030), (2870, -6052), (2770, -6040), (2650, -6112), (2598, -6200), (2480, -6200), (2370, -6060), (2380, -5950)]),
    ('Town North', [(2370, -6060), (2480, -6200), (2598, -6200), (2612, -6350), (2640, -6500), (2745, -6610), (2905, -6665), (3010, -6660), (2892, -6820), (2780, -6884), (2540, -6948), (2252, -6940), (2236, -6804), (2108, -6580), (2100, -6260), (2220, -6244), (2330, -6090)]),
    ('Country', [(1500, -4200), (1500, -4900), (1640, -5700), (1700, -6500), (1640, -7600), (-3500, -7600), (-3500, -4200)]),
]
NAMES = [d['name'] for d in DISTRICTS]

# Buildings of known height: storeys, metres, source. The numbers are from the published list of the island's tallest
# buildings; which outline is which was matched by name or by address, and `sure` says how well.
LIST = 'List of tallest buildings and structures in Jersey, Wikipedia, read 22 December 2026'
TALL = {
    210686765: (16, 48, 'The Cedars', 'address'), 210684090: (14, 43, 'La Collette flats', 'nearest block to the named stop'),
    206907613: (13, 40, 'Plaisant Court', 'name'), 802048127: (8, 39.6, 'General Hospital', 'nearest block of the hospital'),
    813992007: (10, 33.5, 'Westmount Quarry', 'address'), 813992005: (10, 33.5, 'Westmount Quarry', 'address'),
    959779831: (10, 33, 'Hue Court', 'address'), 959779833: (10, 33, 'Hue Court', 'address'),
    207730355: (10, 31.5, 'Marina Court', 'address'), 1087986776: (7, 31.9, 'Government of Jersey, Union Street', 'name'),
    206670190: (9, 30, 'De Quetteville Court', 'name'), 1308453420: (8, 30.1, 'Horizon West', 'mapped storeys; the list names its blocks A to C'),
    1308453418: (9, 33.5, 'Horizon East', 'the list names its blocks A to C'), 1308453419: (10, 36.5, 'Horizon South', 'the list names its blocks A to C'),
    166536599: (1, 37, 'Energy from waste plant', 'name of the operator'),
    185705865: (14, 44, 'Le Marais Block E', 'name'), 185705866: (14, 44, 'Le Marais Block F', 'name'),
    185705863: (14, 44, 'Le Marais Block G', 'name'), 185705864: (14, 44, 'Le Marais Block H', 'name'),
}


def parish():
    rings = next(p for p in world().data['parishes'] if p['name'] == 'St Helier')['rings']
    return unary_union([Polygon(r).buffer(0) for r in rings])


def partition():
    """One polygon for each district; together they are the parish, and no two overlap."""
    whole = parish()
    left, pieces = whole, {n: [] for n in NAMES}
    for name, outline in OUTLINES:
        part = Polygon(outline).buffer(0)
        pieces[name].append(left.intersection(part))
        left = left.difference(part)
    pieces['Slopes'].append(left)
    polygons = lambda g: [p for p in getattr(g, 'geoms', [g]) if p.geom_type == 'Polygon' and p.area > 1]
    return {n: MultiPolygon(polygons(unary_union(p))) for n, p in pieces.items()}, whole


def pick(shares, u):
    total = sum(shares.values())
    for k, v in shares.items():
        u -= v / total
        if u < 0:
            return k
    return k


def smooth(x, z, size, salt):
    """Value noise, so that neighbours in a street tend to agree."""
    i, j = x // size, z // size
    a, b = x / size - i, z / size - j
    a, b = a * a * (3 - 2 * a), b * b * (3 - 2 * b)
    n = lambda p, q: chance(p + 4096, q + 4096, salt)
    v = (n(i, j) * (1 - a) + n(i + 1, j) * a) * (1 - b) + (n(i, j + 1) * (1 - a) + n(i + 1, j + 1) * a) * b
    return min(.999, max(0., (v - .5) * 1.5 + .5))


def style_of(index, number, x, z):
    """Storeys, metres a storey, roof and wall of an ordinary building."""
    d = DISTRICTS[index] if index < len(DISTRICTS) else VILLAGE
    # Two in three keep the height of the row they stand in.
    u = smooth(x, z, 34, 5) if chance(number, 1) < .66 else chance(number, 2)
    return pick(d['storeys'], u), d['metres'], pick(d['roofs'], smooth(x, z, 30, 6) if chance(number, 3) < .6 else chance(number, 4)), pick(d['walls'], chance(number, 7))


def district_index():
    """A function from a point to its district, or None outside the parish."""
    import shapely
    from shapely.strtree import STRtree
    parts, _ = partition()
    flat = [(NAMES.index(n), p) for n, g in parts.items() for p in g.geoms]
    tree = STRtree([p for _, p in flat])

    def find(x, z):
        hits = tree.query(Point(x, z), 'intersects')
        return min((flat[i][0] for i in hits), default=None)
    return find


def build():
    parts, whole = partition()
    rows = []
    for d in DISTRICTS:
        g = parts[d['name']]
        # Coordinates as the partition made them, to a tenth of a millimetre, so shared edges stay shared.
        rows.append({**d, 'storeys': {str(k): v for k, v in d['storeys'].items()}, 'hectares': round(g.area / SCALE ** 2 / 1e4, 1),
                     'polygons': [dict(outline=[[round(a, 4), round(b, 4)] for a, b in p.exterior.coords[:-1]],
                                       holes=[[[round(a, 4), round(b, 4)] for a, b in h.coords[:-1]] for h in p.interiors]) for p in sorted(g.geoms, key=lambda p: -p.area)]})
    write_json(OUT / 'districts.json', dict(districts=rows, village={**VILLAGE, 'storeys': {str(k): v for k, v in VILLAGE['storeys'].items()}}, walls=WALLS, roofs=ROOFS,
                                            tall=[dict(id=k, storeys=v[0], height=v[1], name=v[2], matched=v[3], source=LIST) for k, v in sorted(TALL.items())],
                                            unit='metres in the game frame; wall colours linear', sources='St Helier Urban Character Appraisal, October 2005 (areas and storeys); wall and roof shares estimated'), indent=None)
    save_manifest('districts', dict(file='districts.json', names=NAMES + [VILLAGE['name']], walls=list(WALLS), roofs=ROOFS))
    return {r['name']: r['hectares'] for r in rows} | {'gap m2': round(whole.area - sum(g.area for g in parts.values()), 1)}


if __name__ == '__main__':
    print(build())
