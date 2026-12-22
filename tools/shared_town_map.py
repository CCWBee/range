"""The mapped island as the town scripts ask about it: land, water, buildings, roads and built-up ground."""
import functools
import json

import numpy as np
import shapely
from scipy.spatial import cKDTree
from shapely.geometry import LineString, Point, Polygon
from shapely.ops import polygonize, unary_union
from shapely.strtree import STRtree

from shared_town_common import CARRIAGEWAY, ROOT, WIDTH, area, hidden, read_extract

NOT_HOUSES = ('bunker', 'ruins', 'collapsed', 'roof', 'canopy', 'construction', 'no')


def solid(points, holes=()):
    p = Polygon(points, [h for h in holes if len(h) > 2])
    return p if p.is_valid else p.buffer(0)


class World:
    def __init__(self):
        d = read_extract()
        self.data = d
        coast = [LineString(f['p']) for f in d['land'] if f['t'].get('natural') == 'coastline']
        rings = [p for p in polygonize(unary_union(coast))]
        self.island = max(rings, key=lambda p: p.area)
        self.coast = self.island.exterior
        piers = [f for f in d['land'] if f['t'].get('man_made') in ('pier', 'breakwater', 'quay') and f['closed'] and len(f['p']) > 3 and f['t'].get('floating') != 'yes']
        self.piers = [solid(f['p']) for f in piers]
        # Islets belong to the land too: a castle rock is not sea.
        self.land = unary_union(rings + self.piers)
        self.pontoons = [f for f in d['land'] if f['t'].get('man_made') == 'pier' and (not f['closed'] or f['t'].get('floating') == 'yes')]
        self.marinas = [(f['t'].get('name', ''), solid(f['p'])) for f in d['land'] if f['t'].get('leisure') == 'marina' and f['closed']]
        self.buildings = [b for b in d['buildings'] if area(b['p']) > 4]
        self.outlines = [solid(b['p'], b.get('holes', ())) for b in self.buildings]
        self.outline_tree = STRtree(self.outlines)
        self.centres = np.array([[o.centroid.x, o.centroid.y] for o in self.outlines])
        self.areas = np.array([o.area for o in self.outlines])
        housing = [i for i, b in enumerate(self.buildings) if b['t']['building'] not in NOT_HOUSES + ('greenhouse', 'glasshouse', 'garage', 'shed') and self.areas[i] > 25]
        self.housing = cKDTree(self.centres[housing])
        self.roads = d['roads']
        self.driven = [r for r in self.roads if r['t']['highway'] in CARRIAGEWAY and not hidden(r['t'])]
        self.driven_lines = [LineString(r['p']) for r in self.driven]
        self.driven_half = np.array([WIDTH[r['t']['highway']] / 2 for r in self.driven])
        self.driven_tree = STRtree(self.driven_lines)
        shapely.prepare(self.land)

    def on_land(self, points):
        return shapely.contains_xy(self.land, np.asarray(points)[:, 0], np.asarray(points)[:, 1])

    def houses_near(self, points, radius=75):
        """How many buildings people live or work in stand within `radius` of each point."""
        return np.array(self.housing.query_ball_point(np.asarray(points), radius, return_length=True))

    def to_building(self, x, z):
        """Distance to the nearest wall, negative inside a building."""
        p = Point(x, z)
        near = self.outline_tree.query(p.buffer(12))
        best = 99.
        for i in near:
            o = self.outlines[i]
            d = o.distance(p)
            best = min(best, d if d > 0 else -o.boundary.distance(p))
        return best

    def off_carriageway(self, x, z, margin=.15):
        """Whether a point stands clear of every carriageway."""
        p = Point(x, z)
        near = self.driven_tree.query(p.buffer(6))
        return all(self.driven_lines[i].distance(p) >= self.driven_half[i] + margin for i in near)

    def chains(self, ways):
        """Ways joined end to end where one road simply continues: same name, class and lamps, and no third way there."""
        ends = {}
        for i, w in enumerate(ways):
            for e in (0, -1):
                ends.setdefault(tuple(w['p'][e]), []).append((i, e))
        alike = lambda a, b: all(a['t'].get(k) == b['t'].get(k) for k in ('highway', 'name', 'lit', 'oneway'))
        follow = {}
        for at, list_ in ends.items():
            if len(list_) == 2 and list_[0][0] != list_[1][0] and alike(ways[list_[0][0]], ways[list_[1][0]]):
                follow[list_[0]], follow[list_[1]] = list_[1], list_[0]
        used, out = set(), []
        for i in range(len(ways)):
            if i in used:
                continue
            # Walk back to the start of the run, then forward.
            at, seen = (i, 0), {i}
            while at in follow and follow[at][0] not in seen:
                j, e = follow[at]
                seen.add(j)
                at = (j, -1 if e == 0 else 0)
            points, j, e = [], at[0], at[1]
            first = ways[j]
            while True:
                used.add(j)
                p = ways[j]['p'] if e == 0 else ways[j]['p'][::-1]
                points += p if not points else p[1:]
                far = (j, -1 if e == 0 else 0)
                if far not in follow or follow[far][0] in used:
                    break
                j, e = follow[far]
            # One way traffic keeps the direction it was mapped in.
            if first['t'].get('oneway') in ('yes', '-1') and at[1] == -1:
                points = points[::-1]
            out.append((first, points))
        return out


def walk(points, first, step):
    """(position, unit direction) every `step` along a line, starting `first` in."""
    line = np.asarray(points, float)
    d = np.diff(line, axis=0)
    length = np.hypot(*d.T)
    keep = length > 1e-6
    line, d, length = np.vstack([line[:-1][keep], line[-1:]]), d[keep], length[keep]
    along = np.concatenate([[0], np.cumsum(length)])
    for s in np.arange(first, along[-1], step):
        k = min(len(length) - 1, int(np.searchsorted(along, s, 'right')) - 1)
        yield line[k] + d[k] * (s - along[k]) / length[k], d[k] / length[k]


@functools.lru_cache(1)
def world():
    return World()


def apron():
    """The mapped aprons and the terminal buildings, from the game's own airport file."""
    a = json.loads((ROOT / 'assets/airport_geometry.json').read_text(encoding='utf-8'))
    return a
