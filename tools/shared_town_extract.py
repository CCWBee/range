"""Trim an OpenStreetMap extract to what the shared town data needs, in the game's frame.

    python tools/shared_town_extract.py [EXTRACT.osm.pbf]

Reads _archive/jersey-detail.osm.pbf by default and writes rebuild/shared/town/extract.json.gz, which is
tracked: tools/shared_town_build.py reads that file only, so a rebuild needs neither the extract nor osmium.
Source: Geofabrik Guernsey and Jersey extract, 10 September 2026. OpenStreetMap contributors, ODbL 1.0.
"""
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(Path(__file__).resolve().parent))
sys.path.insert(0, str(ROOT / 'tools/python/osm'))
import osmium  # noqa: E402
from shared_town_common import OUT, project, write_json_gz  # noqa: E402

ROAD = ('highway', 'name', 'ref', 'lit', 'oneway', 'lanes', 'width', 'junction', 'tunnel', 'bridge', 'covered', 'layer', 'access', 'maxspeed', 'area', 'service')
HOUSE = ('building', 'name', 'building:levels', 'height', 'amenity', 'tourism', 'shop', 'office', 'leisure', 'roof:shape', 'building:colour',
         'aeroway', 'man_made', 'historic', 'addr:street')
LAND = ('landuse', 'leisure', 'natural', 'man_made', 'aeroway', 'name', 'lit', 'floating', 'area', 'amenity', 'place', 'surface', 'water', 'seamark:type')
LIGHT = ('light', 'lamp', 'support', 'highway', 'seamark', 'name', 'man_made', 'height')
LAND_KINDS = {
    'landuse': ('residential', 'retail', 'commercial', 'industrial', 'farmyard', 'construction', 'cemetery'),
    'leisure': ('marina', 'park', 'pitch', 'garden', 'stadium'),
    'natural': ('coastline', 'beach', 'water'),
    'man_made': ('pier', 'breakwater', 'quay'),
    'aeroway': ('apron', 'terminal'),
}


def main(path):
    out = dict(roads=[], buildings=[], land=[], lamps=[], seamarks=[], masts=[], parishes=[])
    shapes, relations = {}, []

    def pick(tags, keys):
        return {k: tags[k] for k in keys if k in tags}

    def inside(lon, lat, wide=False):
        return (-2.40 < lon < -1.90 and 49.08 < lat < 49.32) if wide else (-2.27 < lon < -1.99 and 49.15 < lat < 49.285)

    class Extract(osmium.SimpleHandler):
        def node(self, n):
            tags = dict(n.tags)
            if not tags or not inside(n.location.lon, n.location.lat, True):
                return
            record = dict(id=n.id, p=project(n.location.lon, n.location.lat))
            if tags.get('highway') == 'street_lamp':
                out['lamps'].append({**record, 't': {k: v for k, v in tags.items() if k in ('lamp_type', 'lamp_mount', 'light:colour', 'light:count', 'light:direction', 'support')}})
            elif any(k.startswith('seamark:light') for k in tags):
                out['seamarks'].append({**record, 't': {k: v for k, v in tags.items() if k.startswith('seamark') or k in ('name', 'man_made')}})
            elif tags.get('man_made') == 'mast' and inside(n.location.lon, n.location.lat):
                out['masts'].append({**record, 't': pick(tags, ('name', 'height'))})

        def way(self, w):
            points = [(n.lon, n.lat) for n in w.nodes if n.location.valid()]
            if len(points) < 2 or not any(inside(*p, True) for p in points):
                return
            tags = dict(w.tags)
            shape = [project(*p) for p in points]
            shapes[w.id] = shape
            if not any(inside(*p) for p in points):
                return
            if 'highway' in tags:
                out['roads'].append(dict(id=w.id, p=shape, t=pick(tags, ROAD)))
            elif 'building' in tags:
                if w.is_closed() and len(shape) > 3:
                    out['buildings'].append(dict(id=w.id, p=shape[:-1], t=pick(tags, HOUSE)))
            elif any(tags.get(k) in v for k, v in LAND_KINDS.items()):
                out['land'].append(dict(id=w.id, p=shape, closed=w.is_closed(), t=pick(tags, LAND)))

        def relation(self, r):
            tags = dict(r.tags)
            relations.append((r.id, tags, [(m.ref, m.role) for m in r.members if m.type == 'w']))

    Extract().apply_file(str(path), locations=True)
    from shapely.geometry import LineString
    from shapely.ops import polygonize, unary_union
    for number, tags, members in relations:
        house = tags.get('type') == 'multipolygon' and 'building' in tags
        parish = tags.get('boundary') == 'administrative' and tags.get('admin_level') == '8'
        if not (house or parish):
            continue
        outer = [shapes[m] for m, role in members if m in shapes and role in ('outer', '')]
        if not outer or any(m not in shapes for m, role in members if role in ('outer', '')):
            continue
        rings = sorted((list(map(list, p.exterior.coords)) for p in polygonize(unary_union([LineString(s) for s in outer]))), key=lambda r: (-len(r), r))
        if not rings:
            continue
        if parish:
            out['parishes'].append(dict(id=number, name=tags.get('name', ''), rings=[r[:-1] for r in rings]))
        else:
            holes = [shapes[m][:-1] for m, role in members if role == 'inner' and m in shapes]
            for k, ring in enumerate(rings):
                out['buildings'].append(dict(id=-number, part=k, p=ring[:-1], holes=holes if k == 0 else [], t=pick(tags, HOUSE)))
    for table in out.values():
        table.sort(key=lambda f: (f['id'], f.get('part', 0)))
    # A building mapped both as a way and as the outline of a relation is kept once, as the relation.
    seen = {tuple(sorted(map(tuple, b['p']))) for b in out['buildings'] if b['id'] < 0}
    out['buildings'] = [b for b in out['buildings'] if b['id'] < 0 or tuple(sorted(map(tuple, b['p']))) not in seen]
    out['attribution'] = 'OpenStreetMap contributors, ODbL 1.0, https://www.openstreetmap.org/copyright. Geofabrik Guernsey and Jersey extract, 10 September 2026.'
    write_json_gz(OUT / 'extract.json.gz', out)
    print({k: len(v) for k, v in out.items()}, (OUT / 'extract.json.gz').stat().st_size, 'bytes')


if __name__ == '__main__':
    main(sys.argv[1] if len(sys.argv) > 1 else ROOT / '_archive/jersey-detail.osm.pbf')
