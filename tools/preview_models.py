"""The packed library with the model scripts' shapes swapped in, without Blender.

    python tools/preview_models.py --out out/preview/library.json [--library assets/library.json]
        [--terrain name=x0,x1,z0,z1 ...]

The shapes in coast_models.py, castle_models.py and fleet_models.py are plain geometry, so a change to them can be drawn
(tools/model_sheet.py) and tested (LIBRARY=... node tools/test_library.mjs) before the blend is
touched. The blend stays the source: the library that ships is the Blender export. --terrain adds a
patch of the drawn desktop terrain as an asset, for a picture of a model on its ground.
"""
import argparse
import json
import math
import sys
from pathlib import Path

import numpy as np
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components

sys.path.insert(0, str(Path(__file__).resolve().parent))
import castle_models  # noqa: E402
import coast_models  # noqa: E402
import fleet_models  # noqa: E402
from model_sheet import open_library  # noqa: E402
from pack_library import drop_unused_uv, quantise, write_v3  # noqa: E402
from shapes import fan  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent


def parts(pieces, shade=.78):
    """Exporter parts from pieces: one per material, a vertex per distinct corner."""
    groups = {}
    for piece in pieces:
        v = np.array(piece['vertices'], float)
        tris = [(t, k) for k, f in enumerate(piece['faces']) for t in fan(f)]
        flat = {}
        for t, k in tris:
            n = np.cross(v[t[1]] - v[t[0]], v[t[2]] - v[t[0]])
            flat[k] = flat.get(k, 0) + n
        around = np.zeros_like(v)
        for k, f in enumerate(piece['faces']):
            n = flat.get(k)
            if n is None or np.linalg.norm(n) < 1e-12:
                continue
            for i in f:
                around[i] += n / np.linalg.norm(n)
        g = groups.setdefault(piece['material'], dict(p=[], n=[], i=[], seen={}))
        for t, k in tris:
            face = flat[k]
            if np.linalg.norm(np.cross(v[t[1]] - v[t[0]], v[t[2]] - v[t[0]])) < 1e-9:
                continue
            smooth = piece['smooth'] and len(piece['faces'][k]) <= 4
            for i in t:
                n = around[i] if smooth else face
                n = n / max(1e-9, np.linalg.norm(n))
                key = (*np.round(v[i], 4), *np.round(n, 3))
                if key not in g['seen']:
                    g['seen'][key] = len(g['p'])
                    g['p'].append(v[i])
                    g['n'].append(n)
                g['i'].append(g['seen'][key])
    return [quantise(dict(material=m, position=np.array(g['p']), normal=np.array(g['n']), uv=None,
                          color=np.full((len(g['p']), 3), round(shade * 255), np.uint8), index=np.array(g['i'], np.uint32)))
            for m, g in groups.items()]


def positions(q):
    lo, hi = np.array(q['bounds'][:3]), np.array(q['bounds'][3:])
    return lo + q['position'] / 65535 * np.where(hi > lo, hi - lo, 1.0)


def keep_triangles(q, keep):
    """A packed part with only some of its triangles, and only the vertices they use."""
    index = q['index'].reshape(-1, 3)[keep].reshape(-1)
    used, index = np.unique(index, return_inverse=True)
    out = dict(q, vertexCount=len(used), indexCount=len(index), index=index.astype(q['index'].dtype))
    for channel in ('position', 'normal', 'uv', 'color'):
        out[channel] = q[channel][used] if q[channel] is not None else None
    return out


def without_houses(assets, footprints):
    removed = 0
    for name, qs in list(assets.items()):
        if 'settlement_' not in name:
            continue
        vertices, faces, owner = [], [], []
        for k, q in enumerate(qs):
            base = len(vertices)
            vertices += [tuple(v) for v in positions(q)]
            faces += [tuple(int(i) + base for i in t) for t in q['index'].reshape(-1, 3)]
            owner += [k] * (q['indexCount'] // 3)
        gone = set(coast_models.houses_on(vertices, faces, footprints))
        if not gone:
            continue
        removed += len(gone)
        start = 0
        out = []
        for q in qs:
            n = q['indexCount'] // 3
            keep = np.array([start + i not in gone for i in range(n)], bool)
            start += n
            if keep.any():
                out.append(keep_triangles(q, keep))
        if out:
            assets[name] = out
        else:
            del assets[name]
    return removed


def loose_parts(q):
    """(triangle indices, middle) of each connected part of a packed part."""
    place = {}
    ids = np.array([place.setdefault(tuple(v), len(place)) for v in q['position'].tolist()])
    tris = ids[q['index'].astype(int)].reshape(-1, 3)
    n = len(place)
    links = coo_matrix((np.ones(len(tris) * 2), (np.r_[tris[:, 0], tris[:, 1]], np.r_[tris[:, 1], tris[:, 2]])), shape=(n, n))
    label = connected_components(links, directed=False)[1][tris[:, 0]]
    world = positions(q)[q['index'].astype(int)].reshape(-1, 3, 3)
    for k in np.unique(label):
        at = np.nonzero(label == k)[0]
        corners = world[at].reshape(-1, 3)
        yield at, (corners.min(0) + corners.max(0)) / 2


def repaired(name, qs, repair, pivots):
    """The library's own parts with one of fleet_models.REPAIRS applied."""
    hinge = np.array(pivots.get(name, {}).get('point', [0, 0, 0]), float)
    out = []
    for q in qs:
        keep = np.ones(q['indexCount'] // 3, bool)
        if repair.get('everything'):
            keep[:] = False
        for at, middle in loose_parts(q) if repair.get('near') or repair.get('open_parts') else ():
            if any(math.dist(middle + hinge, p) < .12 for p in repair.get('near', ())):
                keep[at] = False
            if repair.get('open_parts') and (q['material'] == repair['open_parts'][0] or len(at) == repair['open_parts'][1]):
                keep[at] = False
        if repair.get('face_up_material') == q['material']:
            t = q['index'].reshape(-1, 3).copy()
            p = positions(q)[t.astype(int)]
            down = np.cross(p[:, 1] - p[:, 0], p[:, 2] - p[:, 0])[:, 1] < 0
            t[down] = t[down][:, ::-1]
            normal = q['normal'].copy()
            normal[:, 1] = np.abs(normal[:, 1])
            q = dict(q, index=t.reshape(-1), normal=normal)
        if keep.any():
            out.append(q if keep.all() else keep_triangles(q, keep))
    shift = np.array(repair.get('move') or repair.get('move_hinge') or (0, 0, 0), float)
    if name in pivots:
        pivots[name] = dict(pivots[name], point=list(hinge + shift))
    if repair.get('add'):
        for piece in (pieces := repair['add']()):
            piece['vertices'] = [tuple(np.array(v) - hinge - shift * bool(name in pivots)) for v in piece['vertices']]
        out += parts(pieces, 1.0 if name.startswith(('jet', 'mig')) else .78)
    return out


def painted(name, q, hinge):
    """A packed part in the airframe's skin; its uv follow fleet_models.skin_uv."""
    at = positions(q) + (np.array(hinge[0]) if hinge else 0)
    uv = np.array([fleet_models.skin_uv(name, tuple(v), tuple(n / 127), hinge) for v, n in zip(at, q['normal'].astype(float))])
    lo, hi = uv.min(0), uv.max(0)
    return dict(q, material='raf_airframe', uvBounds=[*map(float, lo), *map(float, hi)],
                uv=np.round((uv - lo) / np.where(hi > lo, hi - lo, 1) * 65535).astype('<u2'))


def swapped(library):
    assets = dict(library['assets'])
    # A library exported since the repairs were made already has them.
    for name, repair in ({} if 'landmark_7' in assets else fleet_models.REPAIRS).items():
        assets[name] = repaired(name, assets[name], repair, library['manifest']['pivots'])
    noirmont, there = coast_models.noirmont()
    wall, report = coast_models.st_ouen_wall()
    forts, elsewhere = coast_models.fortifications()
    mapped = coast_models.features()
    footprints = [mapped[i]['points'] for i in there + elsewhere + list(coast_models.CASTLE_BUILDINGS)]
    print('house triangles removed:', without_houses(assets, footprints))
    assets['landmark_4'] = parts(coast_models.fort_henry())
    assets['landmark_7'] = parts(noirmont)
    assets['landmark_1'] = parts(castle_models.elizabeth_castle())
    assets['landmark_0'] = parts(castle_models.st_aubins_fort())
    kept = []
    for q in [q for name in list(assets) if name.startswith('coastal_defences') for q in assets.pop(name)]:
        middle = positions(q)[q['index'].astype(int)].reshape(-1, 3, 3).mean(1)
        keep = np.array([not coast_models.is_st_ouen_wall(x, z) for x, _, z in middle])
        kept.append(keep_triangles(q, keep))
    assets['coastal_defences'] = [dict(q, uv=None, uvBounds=None) for q in kept] + parts(list(wall) + list(forts))
    for name, pieces in fleet_models.assets().items():
        assets[name] = parts(pieces, 1.0)
    for name in fleet_models.PAINTED:
        p = library['manifest']['pivots'].get(name)
        assets[name] = [painted(name, q, p and (p['point'], p['axis'], p['range'][0])) for q in assets[name]]
    for name in fleet_models.RETIRED:
        assets.pop(name, None)
    return assets


def terrain(box):
    x0, x1, z0, z1 = box
    step = 39.0625
    xs = [-7000 + step * i for i in range(math.floor((x0 + 7000) / step), math.ceil((x1 + 7000) / step) + 1)]
    zs = [-14000 + step * i for i in range(math.floor((z0 + 14000) / step), math.ceil((z1 + 14000) / step) + 1)]
    hs = coast_models.ground([(x, z) for z in zs for x in xs])
    n = len(xs)
    vertices = [(x, hs[j * n + i][0], z) for j, z in enumerate(zs) for i, x in enumerate(xs)]
    faces = []
    for j in range(len(zs) - 1):
        for i in range(n - 1):
            a = j * n + i
            faces += [(a, a + n, a + 1), (a + 1, a + n, a + n + 1)]
    wet = [(xs[0], coast_models.SEA, zs[0]), (xs[0], coast_models.SEA, zs[-1]), (xs[-1], coast_models.SEA, zs[-1]), (xs[-1], coast_models.SEA, zs[0])]
    return [dict(name='land', material='tree_leaf', vertices=vertices, faces=faces, smooth=False),
            dict(name='sea', material='landmark_slate', vertices=wet, faces=[(0, 1, 2, 3)], smooth=False)]


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--library', default=str(ROOT / 'assets/library.json'))
    parser.add_argument('--out', required=True)
    parser.add_argument('--terrain', action='append', default=[])
    parser.add_argument('--as-is', action='store_true', help='only add the terrain patches')
    options = parser.parse_args()
    library = open_library(options.library)
    materials = library['manifest']['materials']
    assets = dict(library['assets']) if options.as_is else swapped(library)
    for item in options.terrain:
        name, box = item.split('=')
        assets['terrain_' + name] = parts(terrain([float(v) for v in box.split(',')]))
    drop_unused_uv(assets, materials)
    manifest, binary = write_v3(assets, materials, library['manifest']['pivots'], library['manifest'].get('blender', ''))
    out = Path(options.out)
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(json.dumps(manifest, separators=(',', ':')), encoding='utf-8')
    out.with_suffix('.bin').write_bytes(binary)
    print('triangles', sum(q['indexCount'] // 3 for qs in assets.values() for q in qs), 'bytes', len(binary))


if __name__ == '__main__':
    main()
