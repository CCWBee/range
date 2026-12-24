"""Turn one traffic aircraft into the packed library: a texture atlas shared by its three levels, baked occlusion, and
the manifest a page reads. Knows no aircraft: tools/enemy_<name>.py hands itself in. docs/notes/enemies-method.md
says what such a module must hold.

Everything runs on the processor in a fixed order from fixed seeds, so a second run writes the same bytes.
"""
import argparse
import hashlib
import json
import math
import sys
from pathlib import Path

import numba
import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
from enemy_shape import FLAT, PICTURE  # noqa: E402
from pack_library import quantise, write_v3  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent
numba.set_num_threads(min(4, numba.get_num_threads()))
MARGIN = 6           # texels of clear space round each chart, filled by growing the edge outward
CELL = 8             # charts are placed on a grid of this many texels
SWATCH = 10          # texels across a flat finish
LEVELS = ('', 'mid_', 'far_')


# ---------------------------------------------------------------- placing the charts

def chart_table(models, densities):
    charts = {}
    for m in models:
        for part in m.parts.values():
            s = part['solid']
            for name in dict.fromkeys(s.C):
                if name.startswith(PICTURE):
                    continue
                p = s.S[s.C == name].reshape(-1, 2)
                lo, hi = p.min(0), p.max(0)
                if name.startswith(FLAT):
                    charts[name] = dict(lo=np.zeros(2), hi=np.ones(2), density=0)
                elif name in charts:
                    charts[name]['lo'], charts[name]['hi'] = np.minimum(charts[name]['lo'], lo), np.maximum(charts[name]['hi'], hi)
                else:
                    stem = name[:-2] if name[-2:] in ('_L', '_R') else name
                    charts[name] = dict(lo=lo, hi=hi, density=densities.get(stem, 1.))
    return charts


def per_metre(chart, scale):
    return chart['density'] * scale if chart['density'] else SWATCH


@numba.njit(cache=True)
def _cover(m, t, grow, cell):
    for k in range(len(t)):
        q = t[k]
        x0, x1 = q[:, 0].min() - grow, q[:, 0].max() + grow
        y0, y1 = q[:, 1].min() - grow, q[:, 1].max() + grow
        area = (q[1, 0] - q[0, 0]) * (q[2, 1] - q[0, 1]) - (q[1, 1] - q[0, 1]) * (q[2, 0] - q[0, 0])
        s = 1. if area >= 0 else -1.
        for j in range(max(0, int(y0 // cell)), min(m.shape[0], int(y1 // cell) + 1)):
            for i in range(max(0, int(x0 // cell)), min(m.shape[1], int(x1 // cell) + 1)):
                if m[j, i]:
                    continue
                cx, cy, reach = (i + .5) * cell, (j + .5) * cell, cell * .7072 + grow
                inside = True
                for e in range(3):
                    a, b = q[e], q[(e + 1) % 3]
                    dx, dy = b[0] - a[0], b[1] - a[1]
                    length = math.hypot(dx, dy)
                    if length > 1e-9 and s * (dx * (cy - a[1]) - dy * (cx - a[0])) / length < -reach:
                        inside = False
                        break
                if inside:
                    m[j, i] = True


def chart_masks(models, charts, scale):
    masks = {}
    for name, c in charts.items():
        w, h = (c['hi'] - c['lo']) * per_metre(c, scale)
        masks[name] = np.full((math.ceil((h + 2 * MARGIN) / CELL), math.ceil((w + 2 * MARGIN) / CELL)), name.startswith(FLAT))
    for m in models:
        for part in m.parts.values():
            s = part['solid']
            for name in dict.fromkeys(s.C):
                if not name.startswith((FLAT, PICTURE)):
                    c = charts[name]
                    _cover(masks[name], (s.S[s.C == name] - c['lo']) * per_metre(c, scale) + MARGIN, float(MARGIN), float(CELL))
    return masks


def _place(masks, size):
    board, out = np.zeros((size, size), np.bool_), {}
    for name in sorted(masks, key=lambda n: (-masks[n].size, n)):
        choice = None
        for turn in range(4):
            m = np.ascontiguousarray(np.rot90(masks[name], turn))
            h, w = m.shape
            if h > size or w > size:
                continue
            shape = (size + h, size + w)
            hits = np.fft.irfft2(np.fft.rfft2(board, shape) * np.fft.rfft2(m[::-1, ::-1], shape), shape)[h - 1:size, w - 1:size]
            free = np.flatnonzero(hits.ravel() < .5)
            if len(free):
                y, x = divmod(int(free[0]), hits.shape[1])
                if choice is None or (y + h, x) < choice[:2]:
                    choice = (y + h, x, y, turn, m)
        if choice is None:
            return None
        _, x, y, turn, m = choice
        board[y:y + m.shape[0], x:x + m.shape[1]] |= m
        out[name] = (x, y, turn, masks[name].shape)
    return out


def place_charts(models, charts, atlas, steps):
    """The densest layout that fits: charts keep their shape, and a turn of a quarter or a half is allowed."""
    area = sum(np.prod(c['hi'] - c['lo']) * c['density'] ** 2 for c in charts.values())
    hi = math.sqrt(atlas ** 2 / area) * 1.15
    lo, best = 0, None
    scale = hi * .68
    for k in range(steps + 12):
        got = _place(chart_masks(models, charts, scale), atlas // CELL)
        if got:
            lo, best = scale, (scale, got)
            if k >= steps:
                break
        else:
            hi = scale
        if k >= steps and best:
            break
        scale = (lo + hi) / 2 if lo else scale * .88
    return best


def texels(S, chart, place, scale):
    """Chart coordinates in metres to atlas texels."""
    x, y, turn, (h, w) = place
    p = (S - chart['lo']) * per_metre(chart, scale) + MARGIN
    if not chart['density']:
        p = np.full(S.shape, MARGIN + SWATCH / 2.)
    u, v = p[..., 0], p[..., 1]
    W, H = w * CELL, h * CELL
    if turn == 1:
        u, v = v, W - u
    elif turn == 2:
        u, v = W - u, H - v
    elif turn == 3:
        u, v = H - v, u
    return np.stack([u + x * CELL, v + y * CELL], -1)


# ---------------------------------------------------------------- occlusion

@numba.njit(cache=True)
def _depth(tri, size, lo, scale):
    d = np.full((size, size), -1e9, np.float32)
    for k in range(len(tri)):
        ax, ay = (tri[k, 0, 0] - lo[0]) * scale, (tri[k, 0, 1] - lo[1]) * scale
        bx, by = (tri[k, 1, 0] - lo[0]) * scale, (tri[k, 1, 1] - lo[1]) * scale
        cx, cy = (tri[k, 2, 0] - lo[0]) * scale, (tri[k, 2, 1] - lo[1]) * scale
        area = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax)
        if abs(area) < 1e-9:
            continue
        for j in range(max(0, int(math.ceil(min(ay, by, cy) - .5))), min(size, int(max(ay, by, cy) + .5) + 1)):
            for i in range(max(0, int(math.ceil(min(ax, bx, cx) - .5))), min(size, int(max(ax, bx, cx) + .5) + 1)):
                px, py = i + .5, j + .5
                u = ((bx - px) * (cy - py) - (by - py) * (cx - px)) / area
                v = ((cx - px) * (ay - py) - (cy - py) * (ax - px)) / area
                w = 1 - u - v
                if u < 0 or v < 0 or w < 0:
                    continue
                z = u * tri[k, 0, 2] + v * tri[k, 1, 2] + w * tri[k, 2, 2]
                if z > d[j, i]:
                    d[j, i] = z
    return d


@numba.njit(cache=True, parallel=True)
def _gather(points, normals, basis, depth, lo, scale, bias, total, seen):
    size = depth.shape[0]
    for k in numba.prange(len(points)):
        c = normals[k, 0] * basis[2, 0] + normals[k, 1] * basis[2, 1] + normals[k, 2] * basis[2, 2]
        if c <= .02:
            continue
        x = points[k, 0] + normals[k, 0] * bias
        y = points[k, 1] + normals[k, 1] * bias
        z = points[k, 2] + normals[k, 2] * bias
        u = (x * basis[0, 0] + y * basis[0, 1] + z * basis[0, 2] - lo[0]) * scale - .5
        v = (x * basis[1, 0] + y * basis[1, 1] + z * basis[1, 2] - lo[1]) * scale - .5
        w = x * basis[2, 0] + y * basis[2, 1] + z * basis[2, 2]
        i, j = int(math.floor(u)), int(math.floor(v))
        total[k] += c
        if i < 0 or j < 0 or i >= size - 1 or j >= size - 1:
            seen[k] += c
            continue
        fu, fv = u - i, v - j
        lit = 0.
        for b in range(2):
            for a in range(2):
                if depth[j + b, i + a] <= w + bias:
                    lit += (fu if a else 1 - fu) * (fv if b else 1 - fv)
        seen[k] += c * lit


def occlusion(points, normals, blockers, directions=128, size=1400, bias=None):
    """The share of the sky each point can see, from depth pictures of the blockers all round. The step off the
    surface goes with the size of the aircraft, as the depth pictures' own texels do."""
    if not len(points):
        return np.zeros(0, np.float32)
    reach = float(np.ptp(blockers.reshape(-1, 3), axis=0).max())
    bias = max(.012, reach / size * 1.6) if bias is None else bias
    total, seen = np.zeros(len(points), np.float32), np.zeros(len(points), np.float32)
    points, normals = points.astype(np.float32), normals.astype(np.float32)
    for k in range(directions):
        y = 1 - 2 * (k + .5) / directions
        a = k * math.pi * (3 - math.sqrt(5))
        r = math.sqrt(1 - y * y)
        d = np.array([r * math.cos(a), y, r * math.sin(a)])
        u = np.cross(d, [0, 1, 0] if abs(d[1]) < .9 else [1, 0, 0])
        u /= np.linalg.norm(u)
        basis = np.array([u, np.cross(d, u), d])
        t = blockers @ basis.T
        lo = t.reshape(-1, 3).min(0)[:2] - .05
        scale = size / (t.reshape(-1, 3).max(0)[:2] + .05 - lo).max()
        _gather(points, normals, basis.astype(np.float32), _depth(t, size, lo, scale), lo, scale, bias, total, seen)
    return seen / np.maximum(total, 1e-6)


def drawn(model, materials, name=None):
    """The triangles that stand in the light's way: the aircraft whole, without glass or blurred discs."""
    clear = [m for m, d in materials.items() if d.get('opacity', 1) < 1 or d.get('transparent')]
    out = [p['solid'].P[~np.isin(p['solid'].M.astype(str), clear)] for n, p in model.parts.items()
           if (p['show'] in ('always', 'still') if name is None else n == name)]
    return np.concatenate(out)


def shades(model, materials, draft, inner=()):
    """A grey for each corner of the flat finishes, which have no texels of their own to hold the shading. The finishes in
    `inner` are only seen once a part has come away, so each is shaded by its own part alone."""
    out, jobs = {}, []
    clear = [m for m, d in materials.items() if d.get('opacity', 1) < 1 or d.get('transparent')]
    for name, part in model.parts.items():
        s = part['solid']
        out[name] = np.full(s.P.shape[:2], 255)
        at = np.flatnonzero(np.array([c.startswith(FLAT) for c in s.C]) & ~np.isin(s.M.astype(str), clear))
        if len(at):
            own = np.isin(s.C[at].astype(str), [FLAT + f for f in inner]) | (part['show'] in ('broken', 'spin'))
            jobs += [(name, k, around) for k, around in ((at[own], name), (at[~own], None)) if len(k)]
    for around in dict.fromkeys(j[2] for j in jobs):
        mine = [j for j in jobs if j[2] == around]
        p = np.concatenate([model.parts[n]['solid'].P[at] for n, at, _ in mine])
        # Step off the corner, which often lies inside a neighbour.
        p = p + (p.mean(1, keepdims=True) - p) * .12
        nrm = np.concatenate([model.parts[n]['solid'].N[at] for n, at, _ in mine])
        o = occlusion(p.reshape(-1, 3), nrm.reshape(-1, 3), drawn(model, materials, around), 16 if draft else 96, 1000).reshape(-1, 3)
        o = np.round(255 * (.16 + .84 * np.clip(o, 0, 1) ** .9)).astype(int) // 3 * 3
        done = 0
        for n, at, _ in mine:
            out[n][at] = o[done:done + len(at)]
            done += len(at)
    return out


# ---------------------------------------------------------------- the atlas's own geometry buffer

@numba.njit(cache=True)
def _bake(tri, attr, out, owner, ident):
    H, W = owner.shape
    for k in range(len(tri)):
        ax, ay, bx, by, cx, cy = tri[k, 0, 0], tri[k, 0, 1], tri[k, 1, 0], tri[k, 1, 1], tri[k, 2, 0], tri[k, 2, 1]
        area = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax)
        if abs(area) < 1e-9:
            continue
        for j in range(max(0, int(min(ay, by, cy) - 1)), min(H, int(max(ay, by, cy) + 2))):
            for i in range(max(0, int(min(ax, bx, cx) - 1)), min(W, int(max(ax, bx, cx) + 2))):
                if owner[j, i]:
                    continue
                px, py = i + .5, j + .5
                u = ((bx - px) * (cy - py) - (by - py) * (cx - px)) / area
                v = ((cx - px) * (ay - py) - (cy - py) * (ax - px)) / area
                w = 1 - u - v
                if u < -1e-4 or v < -1e-4 or w < -1e-4:
                    continue
                owner[j, i] = ident[k]
                for c in range(attr.shape[2]):
                    out[j, i, c] = u * attr[k, 0, c] + v * attr[k, 1, c] + w * attr[k, 2, c]


def geometry_buffer(model, charts, layout, atlas):
    """For every texel the near level covers: its chart, place, facing and chart coordinates, and which part it is on."""
    scale, places = layout
    names = list(charts)
    out = np.zeros((atlas, atlas, 8), np.float32)
    owner, part_of = np.zeros((atlas, atlas), np.int16), np.zeros((atlas, atlas), np.int16)
    for k, part in enumerate(model.parts.values()):
        s = part['solid']
        ink = np.array([not c.startswith((FLAT, PICTURE)) for c in s.C])
        if not ink.any():
            continue
        s = s.pick(ink)
        T = np.zeros(s.S.shape)
        for name in dict.fromkeys(s.C):
            at = s.C == name
            T[at] = texels(s.S[at], charts[name], places[name], scale)
        before = owner > 0
        _bake(T, np.concatenate([s.P, s.N, s.S], 2), out, owner, np.array([names.index(c) + 1 for c in s.C], np.int16))
        part_of[(owner > 0) & ~before] = k
    return out, owner, part_of, names


# ---------------------------------------------------------------- writing

def library_parts(name, level, model, charts, layout, shade, atlas):
    scale, places = layout
    assets = {}
    for part, a in model.parts.items():
        s = a['solid']
        T = np.zeros(s.S.shape)
        for chart in dict.fromkeys(s.C):
            at = s.C == chart
            T[at] = s.S[at] if chart.startswith(PICTURE) else texels(s.S[at], charts[chart], places[chart], scale) / atlas
        T[..., 1] = 1 - T[..., 1]
        origin = np.array(a['pivot']['point'], float) if a['pivot'] else np.zeros(3)
        rows = []
        for material in dict.fromkeys(s.M):
            at = s.M == material
            p, n, uv, c = np.round(s.P[at].reshape(-1, 3) - origin, 6) + 0., s.N[at].reshape(-1, 3), T[at].reshape(-1, 2), shade[part][at].reshape(-1)
            key = np.column_stack([np.round(p * 1e5), np.round(n * 60), np.round(uv * atlas * 8), c]).astype(np.int64)
            _, first, inverse = np.unique(key, axis=0, return_index=True, return_inverse=True)
            rank = np.argsort(np.argsort(first, kind='stable'), kind='stable')
            first = np.sort(first)
            index = rank[inverse.reshape(-1)].reshape(-1, 3)
            index = index[(index[:, 0] != index[:, 1]) & (index[:, 1] != index[:, 2]) & (index[:, 0] != index[:, 2])]
            grey = c[first].astype(np.uint8)
            rows.append({'material': material, 'position': p[first].astype(np.float32), 'normal': n[first].astype(np.float32), 'uv': uv[first].astype(np.float32),
                         'color': np.column_stack([grey, grey, grey]), 'index': index.reshape(-1).astype(np.uint32)})
        assets[LEVELS[level] + (name if part == 'all' else f'{name}_{part}')] = rows
    return assets


def digest(files):
    return {f.name: hashlib.sha256(f.read_bytes()).hexdigest() for f in sorted(files)}


def write(aircraft, out, textures=True, draft=False):
    """Build one aircraft into `out`: <name>.json, <name>.bin and its sheets."""
    name, atlas = aircraft.NAME, aircraft.ATLAS
    out.mkdir(parents=True, exist_ok=True)
    models = [aircraft.build(level) for level in range(3)]
    charts = chart_table(models, getattr(aircraft, 'DENSITY', {}))
    for finish in charts:
        assert not finish.startswith(FLAT) or finish[3:] in aircraft.FINISHES, f'no finish called {finish[3:]}'
    layout = place_charts(models, charts, atlas, 1 if draft else 6)
    assets, pivots, parts = {}, {}, {}
    for level, m in enumerate(models):
        assets.update(library_parts(name, level, m, charts, layout, shades(m, aircraft.MATERIALS, draft, getattr(aircraft, 'INNER', ())), atlas))
        for part, a in m.parts.items():
            full = LEVELS[level] + (name if part == 'all' else f'{name}_{part}')
            if a['pivot']:
                pivots[full] = {'point': [round(float(v), 5) for v in a['pivot']['point']], 'axis': a['pivot'].get('axis', [0, 1, 0]), 'range': a['pivot'].get('range', [0, 0])}
            parts[full] = {'show': a['show'], **({'away': a['breaks']['away']} if a['breaks'] else {})}
    manifest, data = write_v3({n: [quantise(p) for p in rows] for n, rows in assets.items()}, aircraft.MATERIALS, pivots)
    title = lambda level: [n for n in assets if n.startswith(LEVELS[level]) and (level or not n.startswith(LEVELS[1:]))]
    manifest.update(name=name, levels={'near': title(0), 'middle': title(1), 'far': title(2)}, parts=parts, attachments=aircraft.ATTACH, scorched=aircraft.SCORCHED,
                    check={**aircraft.CHECK, 'replaces': list(dict.fromkeys(n for n, _ in aircraft.OLD))}, atlas={'size': atlas, 'texelsPerMetre': round(layout[0], 2)})
    (out / f'{name}.bin').write_bytes(data)
    written = [out / f'{name}.bin']
    if textures:
        from enemy_surface import paint
        written += paint(aircraft, out, models[0], charts, layout, draft)
    # What this build wrote, so that a test without Python can tell whether a file was changed by hand or left behind.
    manifest['files'] = digest(written)
    (out / f'{name}.json').write_text(json.dumps(manifest, sort_keys=True, separators=(',', ':')), encoding='utf-8', newline='\n')
    count = lambda n: sum(p['indexCount'] for p in manifest['assets'][n]) // 3
    return {'texelsPerMetre': round(layout[0], 1), 'bytes': len(data), 'textures': sum(f.stat().st_size for f in out.glob(f'{name}_*.webp')),
            **{k: {'triangles': sum(count(n) for n in v), 'draws': sum(len(manifest['assets'][n]) for n in v), **{n: count(n) for n in v}} for k, v in manifest['levels'].items()}}


def main(aircraft):
    ap = argparse.ArgumentParser(description=aircraft.__doc__)
    ap.add_argument('--out', default=str(ROOT / 'assets/enemies'))
    ap.add_argument('--no-textures', action='store_true')
    ap.add_argument('--draft', action='store_true', help='fewer occlusion pictures and one try at the layout, for looking')
    o = ap.parse_args()
    print(json.dumps(write(aircraft, Path(o.out), not o.no_textures, o.draft), indent=1))
