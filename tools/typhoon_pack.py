"""Turn the Typhoon's parts into the packed library: shared vertices and normals, one texture atlas for all
three levels, baked occlusion, and the manifest a page reads. Called by typhoon_model.py.

Everything runs on the processor in a fixed order from fixed seeds, so a second run writes the same bytes.
"""
import json
import math
from pathlib import Path

import numba
import numpy as np

import typhoon_model as model
from pack_library import quantise, write_v3

ATLAS = 4096
MARGIN = 10          # texels of clear space round each chart, filled by growing the edge outward
CELL = 16            # charts are placed on a grid of this many texels
LEVEL_NAMES = ('', 'mid_', 'far_')


# ---------------------------------------------------------------- placing the charts

def chart_masks(levels, charts, scale, cell):
    """Which cells of the placing grid each chart really covers."""
    masks = {}
    for name, c in charts.items():
        w, h = ((c['hi'] - c['lo']) * c['density'] * scale)
        masks[name] = np.full((math.ceil((h + 2 * MARGIN) / cell), math.ceil((w + 2 * MARGIN) / cell)), name.startswith('sw:'))
    for parts in levels:
        for a in parts.values():
            for name in dict.fromkeys(a['C']):
                c, m = charts[name], masks[name]
                t = (a['S'][a['C'] == name] - c['lo']) * c['density'] * scale + MARGIN
                _cover(m, t.astype(np.float64), float(MARGIN), float(cell))
    return masks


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


def _fit(board, m):
    """The lowest, then leftmost, place the mask sits clear of everything already placed."""
    h, w = m.shape
    H, W = board.shape
    shape = (H + h, W + w)
    hits = np.fft.irfft2(np.fft.rfft2(board, shape) * np.fft.rfft2(m[::-1, ::-1], shape), shape)[h - 1:H, w - 1:W]
    free = np.flatnonzero(hits.ravel() < .5)
    if not len(free):
        return -1, -1
    return divmod(int(free[0]), hits.shape[1])


def place_charts(levels, charts, steps=5):
    """The densest layout that fits: charts keep their shape, and a turn of a quarter or a half is allowed."""
    lo, hi, best = 200., 296., None
    for _ in range(steps):
        scale = (lo + hi) / 2
        got = _place(chart_masks(levels, charts, scale, CELL), ATLAS // CELL)
        if got:
            lo, best = scale, (scale, got)
        else:
            hi = scale
    return best


def _place(masks, size):
    board = np.zeros((size, size), np.bool_)
    out = {}
    for name in sorted(masks, key=lambda n: (-masks[n].size, n)):
        choice = None
        for turn in range(4):
            m = np.ascontiguousarray(np.rot90(masks[name], turn))
            if m.shape[0] > size or m.shape[1] > size:
                continue
            y, x = _fit(board, m)
            if y >= 0 and (choice is None or (y + m.shape[0], x) < choice[:2]):
                choice = (y + m.shape[0], x, y, turn, m)
        if choice is None:
            return None
        _, x, y, turn, m = choice
        board[y:y + m.shape[0], x:x + m.shape[1]] |= m
        out[name] = (x, y, turn, masks[name].shape)
    return out


def texels(S, chart, place, scale):
    """Chart coordinates in metres to atlas texels."""
    x, y, turn, (h, w) = place
    p = (S - chart['lo']) * chart['density'] * scale + MARGIN
    u, v = p[..., 0], p[..., 1]
    W, H = w * CELL, h * CELL
    if turn == 1:
        u, v = v, W - u
    elif turn == 2:
        u, v = W - u, H - v
    elif turn == 3:
        u, v = H - v, u
    return np.stack([u + x * CELL, v + y * CELL], -1)


# ---------------------------------------------------------------- normals, welding

@numba.njit(cache=True)
def _corner_normals(order, start, face, unit, angle, cosine):
    out = np.zeros((len(order), 3))
    for c in range(len(start) - 1):
        a, b = start[c], start[c + 1]
        for i in range(a, b):
            fi = face[order[i]]
            s0 = s1 = s2 = 0.
            for j in range(a, b):
                fj = face[order[j]]
                d = unit[fi, 0] * unit[fj, 0] + unit[fi, 1] * unit[fj, 1] + unit[fi, 2] * unit[fj, 2]
                if d >= cosine[fi]:
                    w = angle[order[j]]
                    s0 += unit[fj, 0] * w
                    s1 += unit[fj, 1] * w
                    s2 += unit[fj, 2] * w
            n = math.sqrt(s0 * s0 + s1 * s1 + s2 * s2)
            k = order[i]
            if n < 1e-12:
                out[k] = unit[fi]
            else:
                out[k, 0], out[k, 1], out[k, 2] = s0 / n, s1 / n, s2 / n
    return out


def corner_normals(P, G, K):
    """Smooth normals inside each smoothing group, broken where two faces meet at more than the crease angle."""
    n = np.cross(P[:, 1] - P[:, 0], P[:, 2] - P[:, 0])
    unit = n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-15)
    e = np.stack([P[:, 1] - P[:, 0], P[:, 2] - P[:, 1], P[:, 0] - P[:, 2]], 1)
    e = e / np.maximum(np.linalg.norm(e, axis=2, keepdims=True), 1e-15)
    angle = np.arccos(np.clip(-np.einsum('ijk,ijk->ij', e, np.roll(e, 1, 1)), -1, 1)).ravel()
    key = np.column_stack([np.round(P.reshape(-1, 3) * 1e5).astype(np.int64), np.repeat(G, 3)])
    _, inverse = np.unique(key, axis=0, return_inverse=True)
    inverse = inverse.reshape(-1)
    order = np.argsort(inverse, kind='stable')
    start = np.concatenate([[0], np.flatnonzero(np.diff(inverse[order])) + 1, [len(order)]])
    face = np.repeat(np.arange(len(P)), 3)
    return _corner_normals(order, start, face, unit, angle, np.cos(np.radians(K))).reshape(-1, 3, 3)


# ---------------------------------------------------------------- poses

def turn(p, pivot, angle):
    a = np.array(pivot['axis'], float)
    d = p - pivot['point']
    c, s = math.cos(angle), math.sin(angle)
    return pivot['point'] + d * c + np.cross(a, d) * s + (d @ a)[..., None] * a * (1 - c)


def stowed(name, parts):
    """A part's points with the undercarriage up, a panel that rides on a leg carried with it; everything else as modelled."""
    a = parts[name]
    leg = parts[a['pivot']['parent']] if a['pivot'] and 'parent' in a['pivot'] else a
    if name.startswith('jet_gear') or leg is not a:
        return turn(a['P'], leg['pivot'], leg['pivot']['range'][0])
    return a['P']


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


def occlusion(points, normals, blockers, directions=160, size=1500, bias=.012):
    """The share of the sky each point can see, from depth pictures of the blockers all round."""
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


def geometry_buffer(parts, normals, charts, layout):
    """For every texel the hero's surface covers: its chart, place, facing and chart coordinates."""
    scale, places = layout
    names = list(charts)
    out = np.zeros((ATLAS, ATLAS, 8), np.float32)
    owner = np.zeros((ATLAS, ATLAS), np.int16)
    for part, a in parts.items():
        ink = np.isin(a['M'], ['typhoon', 'typhoon_burner'])
        if not ink.any():
            continue
        P = stowed(part, parts)
        N = corner_normals(P, a['G'], a['K'])
        ident = np.array([names.index(c) + 1 for c in a['C']], np.int16)
        T = np.zeros(a['S'].shape)
        for name in dict.fromkeys(a['C']):
            at = a['C'] == name
            T[at] = texels(a['S'][at], charts[name], places[name], scale)
        attr = np.concatenate([P, N, a['S']], 2)
        flat = np.array([c.startswith('sw:') for c in a['C']])
        ink &= ~flat
        _bake(T[ink], attr[ink].astype(np.float64), out, owner, ident[ink])
    return out, owner, names


# ---------------------------------------------------------------- writing

def library_parts(level, arrays, charts, layout, shade):
    """The exporter's part dictionaries for one level: one part for each material of each asset."""
    scale, places = layout
    assets, second = {}, {}
    for name, a in arrays.items():
        N = corner_normals(a['P'], a['G'], a['K'])
        T = np.zeros(a['S'].shape)
        for chart in dict.fromkeys(a['C']):
            at = a['C'] == chart
            T[at] = texels(a['S'][at], charts[chart], places[chart], scale) / ATLAS
        T[..., 1] = 1 - T[..., 1]
        origin = np.array(a['pivot']['point']) if a['pivot'] else np.zeros(3)
        out, moving = [], []
        for material in dict.fromkeys(a['M']):
            at = a['M'] == material
            p, n, uv, q = np.round(a['P'][at].reshape(-1, 3) - origin, 6) + 0., N[at].reshape(-1, 3), T[at].reshape(-1, 2), np.round(a['Q'][at].reshape(-1, 3) - origin, 6) + 0.
            c = shade[name][at].reshape(-1)
            key = np.column_stack([np.round(p * 1e5), np.round(q * 1e5), np.round(n * 200), np.round(uv * ATLAS * 8), c]).astype(np.int64)
            _, first, inverse = np.unique(key, axis=0, return_index=True, return_inverse=True)
            rank = np.argsort(np.argsort(first, kind='stable'), kind='stable')
            first = np.sort(first)
            index = rank[inverse.reshape(-1)].reshape(-1, 3)
            index = index[(index[:, 0] != index[:, 1]) & (index[:, 1] != index[:, 2]) & (index[:, 0] != index[:, 2])]
            grey = c[first].astype(np.uint8)
            out.append({'material': material, 'position': p[first].astype(np.float32), 'normal': n[first].astype(np.float32), 'uv': uv[first].astype(np.float32),
                        'color': np.column_stack([grey, grey, grey]), 'index': index.reshape(-1).astype(np.uint32)})
            moving.append(q[first] if np.abs(q[first] - p[first]).max() > 1e-6 else None)
        prefixed = LEVEL_NAMES[level] + name
        assets[prefixed] = out
        if any(m is not None for m in moving):
            second[prefixed] = moving
    return assets, second


def merge_far(parts):
    """The far level as one part: nothing on it moves, and it is one draw call."""
    keep = [n for n in parts if n not in ('bomb', 'asraam', 'jet_burner', 'jet_pylons')]
    out = {}
    for key in ('P', 'S', 'Q', 'C', 'M', 'G', 'K'):
        rows, base = [], 0
        for n in keep:
            v = parts[n][key]
            if key == 'G':
                v = v + base
                base = v.max() + 1
            rows.append(v)
        out[key] = np.concatenate(rows)
    out['M'] = np.full(len(out['M']), 'typhoon', dtype=object)
    out['pivot'] = None
    return {'jet': out}


def attachments():
    wing = model.wing_surface
    return {
        'units': 'metres in the body frame: +X right wing, +Y up, -Z nose',
        'bombs': [[s * x, y, z] for x, y, z in model.BOMBS for s in (1, -1)],
        'missiles': [[s * model.MISSILE[0], *model.MISSILE[1:]] for s in (1, -1)],
        'contacts': {'nose': [0, model.CONTACT_NOSE_Y, model.NOSE_WHEEL_Z], 'main_r': list(model.CONTACT_MAIN), 'main_l': [-model.CONTACT_MAIN[0], *model.CONTACT_MAIN[1:]]},
        'nozzle_exit': [[.50, -.06, 6.08 + model.AFT], [-.50, -.06, 6.08 + model.AFT]],
        'nose_tip': [0, 1.0, -8.48 + model.AFT],
        'wingtip_lights': [[model.POD_X + .175, -.15, 3.26 + model.AFT], [-model.POD_X - .175, -.15, 3.26 + model.AFT]],
        'tail_light': [0, 3.02, 7.31 + model.AFT],
        'fin_strobe': [0, 3.42, 6.80 + model.AFT],
        'beacons': [[0, 1.32, .55 + model.AFT], [0, -.625, .60]],
        'landing_light': [0, -.53, -3.14],
        # Middles of the flat vapour patches: one over each wing, one over the spine.
        'condensation': [*[[s * 2.6, round(wing(2.6, 2.2 - model.AFT)[0] + .04, 3), 2.2] for s in (-1, 1)],
                         [0, round(float(model.upper_curve(-1.6, np.array([0.]))[0, 1]) + .08, 3), -1.6]],
        'gun_port': [1.02, .47, -2.35 + model.AFT],
        'seeker': [-.415, 1.47, -6.42 + model.AFT],
        'wing_pylon_tops': [[x, wing(x, z)[1], z + model.AFT] for x, z in ((2.4, .6), (3.55, 1.8), (4.65, 2.7))],
    }


def write(out, textures=True, draft=False):
    out.mkdir(parents=True, exist_ok=True)
    charts, levels = None, []
    for level in range(3):
        t = model.Typhoon(level, charts).build()
        charts = t.charts
        parts = {name: p.arrays() for name, p in t.parts.items()}
        levels.append(parts if level < 2 else {**merge_far(parts), 'bomb': parts['bomb'], 'asraam': parts['asraam']})
    layout = place_charts(levels, charts, 1 if draft else 5)
    clear = ('canopy',)
    # Occlusion is worked out on the clean aircraft: wheels up, no bombs, glass ignored.
    shade, blockers = [], []
    for level, parts in enumerate(levels):
        solid = {n: a for n, a in parts.items() if n not in ('bomb', 'asraam')}
        still = np.concatenate([a['P'][~np.isin(a['M'].astype(str), clear)] for n, a in solid.items() if not n.startswith(('jet_gear', 'jet_door'))])
        shell = np.concatenate([still] + [stowed(n, solid) for n in solid if n.startswith(('jet_gear', 'jet_door'))])
        blockers.append(shell)
        # Four pictures of the surroundings serve every part: the clean aircraft, the same with its wheels
        # down, and each store alone.
        geared = [n for n in solid if n.startswith(('jet_gear', 'jet_door'))]
        groups = [([n for n in solid if n not in geared], still), (geared, np.concatenate([still] + [solid[n]['P'] for n in geared]) if geared else None),
                  (['bomb'], parts['bomb']['P']), (['asraam'], parts['asraam']['P'])]
        s = {n: np.full(a['P'].shape[:2], 255) for n, a in parts.items()}
        for names, around in groups:
            rows = []
            for name in names:
                a = parts[name]
                at = np.flatnonzero(np.array([c.startswith('sw:') for c in a['C']]) & (a['M'] != 'canopy'))
                if len(at):
                    p = a['P'][at]
                    # Step off the corner, which often lies inside a neighbour.
                    rows.append((name, at, p + (p.mean(1, keepdims=True) - p) * .12, corner_normals(a['P'], a['G'], a['K'])[at]))
            if not rows:
                continue
            o = occlusion(np.concatenate([r[2] for r in rows]).reshape(-1, 3), np.concatenate([r[3] for r in rows]).reshape(-1, 3), around, 16 if draft else 96, 1100).reshape(-1, 3)
            o = np.round(255 * (.16 + .84 * np.clip(o, 0, 1) ** .9)).astype(int) // 3 * 3
            done = 0
            for name, at, p, _ in rows:
                s[name][at] = o[done:done + len(at)]
                # A painted strip that lies on the skin has corners buried in it, which would darken all of it.
                strip = at[parts[name]['C'][at] == 'sw:grey']
                s[name][strip] = np.maximum(s[name][strip], 192)
                done += len(at)
        shade.append(s)
    assets, second, pivots = {}, {}, {}
    for level, parts in enumerate(levels):
        a, m = library_parts(level, parts, charts, layout, shade[level])
        if level == 2:
            a = {'jet_far' if n == 'far_jet' else n: p for n, p in a.items()}
        assets.update(a)
        second.update(m)
        for name, p in parts.items():
            if p['pivot']:
                pivots[LEVEL_NAMES[level] + name] = {'point': p['pivot']['point'], 'axis': p['pivot']['axis'], 'range': p['pivot']['range'], **({'parent': LEVEL_NAMES[level] + p['pivot']['parent']} if 'parent' in p['pivot'] else {})}
    # The page also asks for a part of loose details; here they belong to the body, so it is empty.
    for prefix in LEVEL_NAMES[:2]:
        assets[prefix + 'jet_detail'] = []
    manifest, data = write_v3({n: [quantise(p) for p in rows] for n, rows in assets.items()}, model.MATERIALS, pivots)
    data = bytearray(data)
    # The shut nozzle: a second set of positions for each part that has one, in the same vertex order.
    shut = {}
    for name, rows in second.items():
        shut[name] = []
        for q in rows:
            if q is None:
                shut[name].append(None)
                continue
            while len(data) % 4:
                data.append(0)
            lo, hi = q.min(0), q.max(0)
            span = np.where(hi > lo, hi - lo, 1.)
            shut[name].append({'offset': len(data), 'bounds': [*map(float, lo), *map(float, hi)]})
            data += np.round((q - lo) / span * 65535).astype('<u2').tobytes()
    manifest['shut'] = shut
    manifest['attachments'] = attachments()
    manifest['gearTravel'] = model.GEAR_TRAVEL
    manifest['levels'] = {'hero': [n for n in levels[0]], 'middle': ['mid_' + n for n in levels[1]], 'far': ['jet_far', 'far_bomb', 'far_asraam']}
    manifest['atlas'] = {'size': ATLAS, 'texelsPerMetre': round(layout[0], 2)}
    (out / 'typhoon.json').write_text(json.dumps(manifest, sort_keys=True, separators=(',', ':')), encoding='utf-8', newline='\n')
    (out / 'typhoon.bin').write_bytes(bytes(data))
    if textures:
        from typhoon_surface import paint
        paint(out, levels[0], charts, layout, blockers[0], draft)
    count = lambda n: sum(p['indexCount'] for p in manifest['assets'][n]) // 3
    return {'texelsPerMetre': round(layout[0], 1), 'bytes': len(data), **{k: {'triangles': sum(count(n) for n in v), 'parts': sum(len(manifest['assets'][n]) for n in v)} for k, v in manifest['levels'].items()}}
