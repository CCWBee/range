"""Pack the Blender export into RANGE's runtime library.

Blender's exporter (tools/export_meshes.py) writes assets/meshes.json and meshes.bin, version 2:
float32 everything, uint32 indices, a terrain block. This packs them into assets/library.json and
library.bin, version 3, the one format the loader reads: positions and uv as uint16 quantised
inside each part's bounds (3 cm across a 2 km chunk), normals as int8, vertex colour as uint8,
indices as uint16 where a part has 65,535 vertices or fewer. Under half the size. The terrain
block is dropped: physics and the world both read the grid from src/jersey.js.

The same writer serves tools/build.py, which repacks a subset for the mobile bundle. Run by hand
with `python tools/pack_library.py`; the exporter runs it at the end of an export.

The settlement's buildings carry no uv: their materials have no texture and the facade shader works
from world position, so the channel was a quarter of the settlement's bytes for nothing (R12 of the
28 November 2026 audit). `drop_unused_uv` removes it at pack time. `python tools/pack_library.py
--strip-uv` does the same to the packed library in place, for a tree with no Blender export.

An asset that runs round the island is cut into cells here (`split_cells`), so the page can leave out
the ones the camera and the shadow maps do not see. The blend keeps it as one collection.
"""
import json
import sys
from pathlib import Path
import numpy as np

ROOT = Path(__file__).resolve().parent.parent
VERSION = 3
# A material that names none of these samples no texture through the uv channel.
TEXTURE_KEYS = ('map', 'normalMap', 'bumpMap', 'ormMap', 'grimeMap')
# Only the settlement and the coastal defences are stripped. Elsewhere a runtime material replaces
# the library's own: the runway takes the concrete surface, and the quad, sky and flame shapes are
# drawn with sprite and shader materials that read uv, so "the library material has no map" is not
# enough to drop it there.
UV_FREE_PREFIXES = ('settlement_', 'mobile_settlement_', 'coastal_defences')
# Assets packed as one asset a cell, named with the cell's column and row, and the cell's side in metres:
# twice the settlement's, since smaller cells add more draw calls than they save triangles.
CELLED = {'coastal_defences': 2400}


def _view(binary, offset, dtype, count):
    return np.frombuffer(binary, dtype=dtype, count=count, offset=offset)


def read_v2(manifest, binary):
    """The exporter's parts as arrays: position and normal float32 (n, 3), uv float32 (n, 2) or
    None, colour uint8 (n, 3) or None, index uint32."""
    assets = {}
    for name, parts in manifest['assets'].items():
        out = []
        for p in parts:
            n = p['vertexCount']
            out.append({
                'material': p['material'],
                'position': _view(binary, p['position'], '<f4', n * 3).reshape(n, 3),
                'normal': _view(binary, p['normal'], '<f4', n * 3).reshape(n, 3),
                'uv': _view(binary, p['uv'], '<f4', n * 2).reshape(n, 2) if p.get('uv') is not None else None,
                'color': _view(binary, p['color'], np.uint8, n * 3).reshape(n, 3) if p.get('color') is not None else None,
                'index': _view(binary, p['index'], '<u4', p['indexCount']),
            })
        assets[name] = out
    return assets


def split_cells(parts, side):
    """An asset's exporter parts shared out by plan cell, as {(column, row): parts}. Triangles that touch
    stay together, in the cell of the middle of their bounds, so a wall is never cut: two cells round
    their corners to different steps, and a cut would open."""
    ids, place = [], {}
    for p in parts:
        ids.append(np.array([place.setdefault(tuple(v), len(place)) for v in np.round(p['position'], 3).tolist()]))
    root = list(range(len(place)))

    def find(i):
        while root[i] != i:
            root[i] = root[root[i]]
            i = root[i]
        return i
    for p, at in zip(parts, ids):
        for a, b, c in at[p['index']].reshape(-1, 3).tolist():
            root[find(b)] = find(a)
            root[find(c)] = find(a)
    where = np.array(list(place), float)
    group = np.array([find(i) for i in range(len(place))])
    cells = {}
    for g in np.unique(group):
        v = where[group == g]
        x, _, z = (v.min(0) + v.max(0)) / 2
        cells[g] = (int(x // side), int(z // side))
    out = {}
    for p, at in zip(parts, ids):
        triangles = p['index'].reshape(-1, 3)
        home = [cells[g] for g in group[at[triangles[:, 0]]]]
        for cell in sorted(set(home)):
            index = triangles[[h == cell for h in home]].reshape(-1)
            used, index = np.unique(index, return_inverse=True)
            piece = {k: p[k][used] if p[k] is not None else None for k in ('position', 'normal', 'uv', 'color')}
            out.setdefault(cell, []).append(dict(piece, material=p['material'], index=index.reshape(-1).astype('<u4')))
    return out


def quantise(part):
    """One exporter part to its version 3 blocks."""
    p = part['position'].astype(np.float64)
    lo, hi = p.min(0), p.max(0)
    span = np.where(hi > lo, hi - lo, 1.0)
    q = {
        'material': part['material'], 'vertexCount': len(p), 'indexCount': len(part['index']),
        'bounds': [*map(float, lo), *map(float, hi)],
        'position': np.round((p - lo) / span * 65535).astype('<u2'),
        'normal': np.clip(np.round(part['normal'] * 127), -127, 127).astype(np.int8),
        'color': part['color'],
        'index': part['index'].astype('<u2' if len(p) <= 65535 else '<u4'),
        'uv': None, 'uvBounds': None,
    }
    if part['uv'] is not None:
        uv = part['uv'].astype(np.float64)
        ulo, uhi = uv.min(0), uv.max(0)
        uspan = np.where(uhi > ulo, uhi - ulo, 1.0)
        q['uvBounds'] = [*map(float, ulo), *map(float, uhi)]
        q['uv'] = np.round((uv - ulo) / uspan * 65535).astype('<u2')
    return q


def read_v3(manifest, binary):
    """Version 3 parts back as blocks, for repacking a subset."""
    assets = {}
    for name, parts in manifest['assets'].items():
        out = []
        for p in parts:
            n = p['vertexCount']
            q = dict(p)
            q['position'] = _view(binary, p['position'], '<u2', n * 3).reshape(n, 3)
            q['normal'] = _view(binary, p['normal'], np.int8, n * 3).reshape(n, 3)
            q['uv'] = _view(binary, p['uv'], '<u2', n * 2).reshape(n, 2) if p.get('uv') is not None else None
            q['color'] = _view(binary, p['color'], np.uint8, n * 3).reshape(n, 3) if p.get('color') is not None else None
            q['index'] = _view(binary, p['index'], '<u2' if p['indexBytes'] == 2 else '<u4', p['indexCount'])
            out.append(q)
        assets[name] = out
    return assets


def write_v3(assets, materials, pivots, blender=''):
    """Blocks to (manifest, binary), every block 4-byte aligned."""
    binary = bytearray()
    manifest = {'version': VERSION, 'blender': blender, 'materials': materials, 'assets': {}, 'pivots': pivots}

    def block(a):
        while len(binary) % 4:
            binary.append(0)
        offset = len(binary)
        binary.extend(np.ascontiguousarray(a).tobytes())
        return offset

    for name, parts in assets.items():
        out = []
        for q in parts:
            out.append({
                'material': q['material'], 'vertexCount': q['vertexCount'], 'indexCount': q['indexCount'],
                'bounds': q['bounds'], 'uvBounds': q['uvBounds'],
                'position': block(q['position']), 'normal': block(q['normal']),
                'uv': block(q['uv']) if q['uv'] is not None else None,
                'color': block(q['color']) if q['color'] is not None else None,
                'index': block(q['index']), 'indexBytes': q['index'].dtype.itemsize,
            })
        manifest['assets'][name] = out
    return manifest, bytes(binary)


def drop_unused_uv(assets, materials, prefixes=UV_FREE_PREFIXES):
    """Remove the uv of every part in a prefixed asset whose material has no texture map. Returns the
    bytes removed. Works on version 3 blocks, so it serves the packer and the in-place strip."""
    removed = 0
    for name, parts in assets.items():
        if not name.startswith(prefixes):
            continue
        for q in parts:
            if q['uv'] is None or any(k in materials.get(q['material'], {}) for k in TEXTURE_KEYS):
                continue
            removed += q['uv'].nbytes
            q['uv'] = None
            q['uvBounds'] = None
    return removed


def strip_uv(target=ROOT / 'assets/library.json'):
    """Rewrite the packed library without the unused uv, for a tree that has no Blender export."""
    manifest = json.loads(target.read_text(encoding='utf-8'))
    assert manifest.get('version') == VERSION, 'strip_uv reads the version 3 library'
    binary = target.with_suffix('.bin').read_bytes()
    assets = read_v3(manifest, binary)
    removed = drop_unused_uv(assets, manifest['materials'])
    out, blob = write_v3(assets, manifest['materials'], manifest.get('pivots', {}), manifest.get('blender', ''))
    target.write_text(json.dumps(out, separators=(',', ':')), encoding='utf-8')
    target.with_suffix('.bin').write_bytes(blob)
    print(json.dumps({'status': 'stripped', 'uvBytesRemoved': removed, 'bytes': len(blob), 'from': len(binary)}))
    return out, blob


def part_bytes(q):
    return sum(a.nbytes for a in (q['position'], q['normal'], q['uv'], q['color'], q['index']) if a is not None)


def select(assets, budget, centre=(0.0, -900.0), prefix='settlement_'):
    """Every asset except the prefixed chunks, plus the chunks nearest the centre inside the budget."""
    keep = {n: p for n, p in assets.items() if not n.startswith(prefix)}
    chunks = []
    for name, parts in assets.items():
        if not name.startswith(prefix):
            continue
        lo = [min(p['bounds'][i] for p in parts) for i in range(3)]
        hi = [max(p['bounds'][i + 3] for p in parts) for i in range(3)]
        distance = (((lo[0] + hi[0]) / 2 - centre[0]) ** 2 + ((lo[2] + hi[2]) / 2 - centre[1]) ** 2) ** .5
        chunks.append((distance, sum(part_bytes(p) for p in parts), name, parts))
    total = kept = 0
    for distance, size, name, parts in sorted(chunks, key=lambda c: c[0]):
        if total + size > budget:
            continue
        total += size
        kept += 1
        keep[name] = parts
    print(f'{prefix}chunks: kept {kept} of {len(chunks)}, {total} bytes')
    return keep


def pack(source=ROOT / 'assets/meshes.json', target=ROOT / 'assets/library.json'):
    manifest = json.loads(source.read_text(encoding='utf-8'))
    assert manifest.get('version') == 2, 'pack_library reads the version 2 Blender export'
    binary = source.with_suffix('.bin').read_bytes()
    parts = read_v2(manifest, binary)
    for name, side in CELLED.items():
        for (column, row), cell in sorted(split_cells(parts.pop(name, []), side).items()):
            parts[f'{name}_{column}_{row}'] = cell
    assets = {n: [quantise(p) for p in ps] for n, ps in parts.items()}
    # The quantisation error is bounded by each part's span over 65535; report the worst.
    worst = 0.0
    for n, ps in parts.items():
        for p, q in zip(ps, assets[n]):
            lo = np.array(q['bounds'][:3]); hi = np.array(q['bounds'][3:])
            back = lo + q['position'] / 65535 * np.where(hi > lo, hi - lo, 1.0)
            worst = max(worst, float(np.abs(back - p['position']).max()))
    drop_unused_uv(assets, manifest['materials'])
    out, blob = write_v3(assets, manifest['materials'], manifest.get('pivots', {}), manifest.get('blender', ''))
    target.write_text(json.dumps(out, separators=(',', ':')), encoding='utf-8')
    target.with_suffix('.bin').write_bytes(blob)
    print(json.dumps({'status': 'packed', 'assets': len(out['assets']), 'bytes': len(blob), 'from': len(binary), 'worstPositionError': round(worst, 4)}))
    return out, blob


if __name__ == '__main__':
    if '--strip-uv' in sys.argv[1:]:
        strip_uv()
    else:
        pack()
