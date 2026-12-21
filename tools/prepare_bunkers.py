"""List the wartime structures and coastal towers among the mapped building footprints.

The settlement draws every mapped building as a house, with a pitched roof, a chimney and lit
windows. Bunkers, gun pits and Martello towers are mapped as buildings too, so this writes their ids
to assets/bunkers.json for the settlement to leave out and tools/coast_models.py to draw as what
they are. Reads the local OpenStreetMap extract (ODbL); the footprints stay in settlement.json.

    python tools/prepare_bunkers.py [--extract _archive/jersey-detail.osm.pbf]
"""
import argparse
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / 'tools/python/osm'))
import osmium  # noqa: E402

NAMED = re.compile(r'bunker|bumker|WWII|WW2|casemate|\bMG\b|tobruk|naval gun|army gun|marine peilstand', re.I)
# Heights in metres with a published source; everything else is an estimate made in coast_models.py.
#   gov.je historic environment records OU0085 (Kempt Tower: 54 ft across, 35 ft high) and OU0092
#   (Lewis's Tower: 38 ft across at the base, 33 ft high); MP2 Tower conservation statement, Jersey
#   Heritage 2006 (the five-storey range-finding towers are 17.80 m high).
#   MP1 at Noirmont is about 16 m from its basement (the plaque on the tower).
PUBLISHED = {179252301: 16.0, 167176962: 10.7, 257002697: 10.1, 179749031: 17.8, 178447640: 17.8}


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--extract', default=str(ROOT / '_archive/jersey-detail.osm.pbf'))
    options = parser.parse_args()
    mapped = {f['id'] for f in json.loads((ROOT / 'assets/settlement.json').read_text())['features'] if f['kind'] == 'building'}
    found = []

    class Extract(osmium.SimpleHandler):
        def way(self, way):
            tags = dict(way.tags)
            if way.id not in mapped or 'building' not in tags:
                return
            name = tags.get('name', '')
            martello = tags.get('historic') == 'martello_tower'
            wartime = tags['building'] == 'bunker' or tags.get('military') == 'bunker' or 'bunker_type' in tags or NAMED.search(name)
            if not (martello or wartime):
                return
            kind = 'bunker'
            if martello:
                kind = 'martello'
            elif re.search(r'\bMP[123]\b|marine peilstand', name, re.I):
                kind = 'direction tower'
            elif tags.get('location') == 'underground' or re.search(r'buried|underground|tunnel', name, re.I):
                kind = 'buried'
            elif re.search(r'\bgun\b|\bpit\b|flak|position|mortar', name, re.I) and 'bunker' not in name.lower():
                kind = 'pit'
            entry = dict(id=way.id, kind=kind)
            if way.id in PUBLISHED:
                entry['height'] = PUBLISHED[way.id]
            elif 'height' in tags:
                entry['height'] = float(tags['height'])
            found.append(entry)

    Extract().apply_file(options.extract)
    found.sort(key=lambda f: f['id'])
    lines = ',\n'.join(json.dumps(f, separators=(',', ':')) for f in found)
    (ROOT / 'assets/bunkers.json').write_text('[\n' + lines + '\n]\n', encoding='utf-8')
    kinds = {}
    for f in found:
        kinds[f['kind']] = kinds.get(f['kind'], 0) + 1
    print(len(found), kinds)


if __name__ == '__main__':
    main()
