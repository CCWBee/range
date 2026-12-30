"""The lit town for the page, packed from the shared town data: every building with its outline, walls, roof and rooms, and
every lamp standing on the ground this page draws.
It also puts right what the kit script lays out by lot on the town's hard ground: trees and bushes are cleared from works and
quays, the rest are set on the ground as drawn, and the shore map no longer calls the made ground rock.
Run after picture_land.py and picture_kit.py: python tools/picture_town.py BAKE OUT"""
import sys, os, json, gzip, zlib
import numpy as np
from shapely.geometry import Polygon
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from picture_land import World, X0, Z0, SPAN, N, STEP, QUAY
from shared_town_light import read_table
from shared_town_common import read_extract
import regent_tunnel
BAKE, OUT = sys.argv[1], sys.argv[2]
w = World(BAKE); drawn = lambda x, z: w.heights(np.asarray(x, 'f8').reshape(-1, 1), np.asarray(z, 'f8').reshape(-1, 1))[0].ravel()
parts = {}; order = []
def put(name, a, note=''): parts[name] = a; order.append(name)

# --- buildings
B = read_table('buildings'); outline = {}
for f in read_extract()['buildings']: outline.setdefault(f['id'], []).append(f)
terminal = [Polygon(f['points']).buffer(4) for f in json.load(open('assets/map_refinement.json')) if f.get('closed') and f['tags'].get('aeroway') == 'terminal']
rows, bits, flat, points = [], [], [], []; missing = raised = 0
for i in range(len(B['id'])):
    cx, cz = float(B['x'][i]), float(B['z'][i]); fl = int(B['flags'][i])
    if fl & 8 or np.hypot(cx - 2224, cz - 2592) < 12: continue
    c = outline.get(int(B['id'][i]))
    if not c: missing += 1; continue
    p = min((Polygon(f['p']).buffer(0) for f in c if len(f['p']) > 2), key=lambda q: np.hypot(q.centroid.x - cx, q.centroid.y - cz))
    if p.is_empty or p.area < 9 or any(p.intersects(t) for t in terminal): continue
    if p.geom_type != 'Polygon': p = max(p.geoms, key=lambda g: g.area)
    p = p.simplify(.4); r = np.array(p.exterior.coords)[:-1]
    if Polygon(r).exterior.is_ccw: r = r[::-1]
    q = p.minimum_rotated_rectangle; e = np.array(q.exterior.coords)[:4]; a, b = e[1] - e[0], e[2] - e[1]
    if np.hypot(*a) < np.hypot(*b): a, b = b, a
    L, W = np.hypot(*a), np.hypot(*b); m = e.mean(0); ring = np.vstack([r, e]); g = drawn(ring[:, 0], ring[:, 1])
    boxy = p.area / q.area > .8 or len(r) <= 4; n, first = (0, 0) if boxy else (len(r), len(flat))
    if n: flat += [tuple(v) for v in r]
    tall = float(np.clip(B['height'][i], 2.4, 62)); lights = not fl & 16; storeys = int(B['storeys'][i])
    # The page stands walls on the low side of a slope, so a long building on a hill needs more of them, or the hill comes
    # through its roof. A small one has only a poor height under it and is raised by one floor at most.
    more = g.max() - g.min() - 1.5 + min(tall, 2.8) - tall
    if more > 0: more = min(more, 24 if L > 40 else 3.0); storeys = min(255, max(1, round(storeys * (tall + more) / tall))); tall += more; raised += 1
    rows.append([m[0], m[1], np.arctan2(a[1], a[0]), L, W, tall, g.min(), g.max() - g.min(), n, first])
    bits.append([int(B['seed'][i]) & 0xffff | storeys << 16 | int(B['use'][i]) << 24,
                 (int(B['lit'][i]) | int(B['level'][i]) << 8 | int(B['lit0'][i]) << 16 | int(B['level0'][i]) << 24) if lights else 0,
                 int(B['colour'][i]) | int(B['roof'][i]) << 8 | int(round(float(B['warmth'][i]) * 255)) << 16 | int(round(float(B['spread'][i]) * 255)) << 24,
                 int(B['glow'][i]) if lights else 0])
put('houses', np.array(rows, '<f4')); put('rooms', np.array(bits, '<u4')); put('outlines', np.array(flat, '<f4'))

# --- lamps: x, y, z, candela, then colour and kind
T = read_table('lamps'); x, z = np.asarray(T['x'], 'f8'), np.asarray(T['z'], 'f8'); h = drawn(x, z); y = regent_tunnel.harbour(x, z, np.maximum(h, T['ground']), h, QUAY + .06)
# Coloured strings hang from post to post round the long bay: bulbs of five colours, sagging between the posts.
KIND = 5; bay = [i for i in range(len(x)) if T['kind'][i] == KIND and 1200 < x[i] < 2560 and -5700 < z[i] < -2560]
STRING = np.array([[1, .13, .06], [1, .62, .10], [.20, 1, .28], [.16, .40, 1], [1, .85, .60]]); bulbs = []; left = set(bay); at = min(bay, key=lambda i: z[i]); k = 0
while left:
    left.discard(at)
    if not left: break
    to = min(left, key=lambda i: np.hypot(x[i] - x[at], z[i] - z[at])); d = np.hypot(x[to] - x[at], z[to] - z[at])
    if d < 60:
        n = max(2, int(d / 1.9))
        for s in range(n):
            t = (s + .5) / n; bulbs.append([x[at] + (x[to] - x[at]) * t, (y[at] + (y[to] - y[at]) * t) + 5.0 - 4 * t * (1 - t) * 1.1, z[at] + (z[to] - z[at]) * t, 26, *STRING[k % 5]]); k += 1
    at = to
bulbs = np.array(bulbs); lamp = np.c_[x, y + T['height'], z, T['lumens'] / (2 * np.pi)]
put('lamps', np.vstack([lamp, bulbs[:, :4]]).astype('<f4'))
tone = np.c_[np.round(np.asarray(T['colour'], 'f8').reshape(-1, 3) * 255), T['kind']]; put('tones', np.vstack([tone, np.c_[np.round(bulbs[:, 4:] * 255), np.full(len(bulbs), 8)]]).astype('u1'))

# --- the road each car follows, lifted to the drawn ground
P = json.load(open('rebuild/shared/town/town.json'))['paths']; a = np.frombuffer(gzip.decompress(open('rebuild/shared/town/paths.bin.gz', 'rb').read()), '<f4').reshape(-1, 4)
n = P['count']; h = np.concatenate([drawn(a[:n][i:i + 20000, 0], a[:n][i:i + 20000, 2]) for i in range(0, n, 20000)]); lift = np.maximum(h, a[:n, 1])
lift = regent_tunnel.harbour(a[:n, 0], a[:n, 2], lift, h, QUAY + .06)
# In the tunnel under the fort, and in the cuttings before it, the road's own height stands and not the hill's.
lift, bore = regent_tunnel.cars(a[:n, 0], a[:n, 2], a[:n, 3], lift, h)
# Sixteen bits each, as steps from the row above, pack to a third of the floats: 0.2 m on the plan and 5 mm up.
q = np.c_[np.round((a[:n, 0] + 7000) / 20000 * 65535), np.round((lift + 100) * 256), np.round((a[:n, 2] + 14000) / 20000 * 65535), np.round((a[:n, 3] / (2 * np.pi) % 1) * 65535)].astype('i8')
print('road lifted by over half a metre at', int((lift - a[:n, 1] > .5).sum()), 'of', n, 'and', int(bore.sum()), 'in the tunnel')
full = np.zeros((P['size'][0] * P['size'][1], 4), 'i8'); full[:n] = q; step = np.diff(full, axis=0, prepend=0) & 65535
put('roads', np.stack([step & 255, step >> 8]).astype('u1').transpose(0, 2, 1))

head = {}; body = bytearray()
for k in order:
    while len(body) % 4: body.append(0)
    a = parts[k]; head[k] = dict(at=len(body), shape=list(a.shape), type=a.dtype.str.strip('<|')); body += a.tobytes()
json.dump(head, open(f'{OUT}/town.json', 'w'), separators=(',', ':'))
for name, keep in (('town', order[:-1]), ('roads', order[-1:])):
    lo = min(head[k]['at'] for k in keep); hi = max(head[k]['at'] + parts[k].nbytes for k in keep)
    for k in keep: head[k]['at'] -= lo
    data = gzip.compress(bytes(body[lo:hi]), 9, mtime=0); open(f'{OUT}/{name}.bin.gz', 'wb').write(data); print(name, len(data))
head['bore'] = regent_tunnel.bore()
json.dump(head, open(f'{OUT}/town.json', 'w'), separators=(',', ':'))
print(len(rows), 'buildings', missing, 'without an outline', raised, 'raised clear of a slope', len(flat), 'corners', len(x), 'lamps', len(bulbs), 'bulbs')

# --- what grows on hard ground, and how rocky the shore map says it is
import cv2
from PIL import Image
place = json.load(open(f'{OUT}/place.json')); grown = np.frombuffer(open(f'{OUT}/plants.bin', 'rb').read(), '<u2').reshape(-1, 4); out = []; at = 0; cleared = 0
hard = np.zeros((N, N), 'u1')
for p, k in w.uses:
    if k in (1, 2): cv2.fillPoly(hard, [np.round((p - [X0, Z0]) / STEP * 16).astype('i4')], int(k == 1), shift=4)
for c in place['plants']:
    a = grown[c[2]:c[2] + c[3]].copy(); x, z = X0 + (c[0] + a[:, 0] / 65535) * 1250, Z0 + (c[1] + a[:, 1] / 65535) * 1250
    h = hard[np.clip(((z - Z0) / STEP).round().astype(int), 0, N - 1), np.clip(((x - X0) / STEP).round().astype(int), 0, N - 1)] > 0
    if h.any():
        # A few bushes are left in odd corners, chosen by where they stand, so that a second run leaves the same ones.
        keep = ~h | ((a[:, 0].astype(int) * 7919 + a[:, 1].astype(int) * 104729) % 100 < 6); cleared += int((~keep).sum()); y = drawn(x, z); a[h, 2] = np.clip((y[h] + 100) * 256, 0, 65535); a = a[keep]
    c[2], c[3] = at, len(a); at += len(a); out.append(a)
open(f'{OUT}/plants.bin', 'wb').write(np.vstack(out).tobytes()); json.dump(place, open(f'{OUT}/place.json', 'w'), separators=(',', ':'))
im = np.array(Image.open(f'{OUT}/shore_far.webp').convert('RGB')); n = im.shape[0]; g = X0 + (np.arange(n) + .5) * SPAN / n, Z0 + (np.arange(n) + .5) * SPAN / n
made = cv2.remap(w.made, *np.meshgrid(((g[0] - X0) / STEP).astype('f4'), ((g[1] - Z0) / STEP).astype('f4')), cv2.INTER_LINEAR); im[..., 1] = np.where(made > .02, np.minimum(im[..., 1], np.round((1 - made) * 255)), im[..., 1])
# The road through the tunnel's cuttings is tarmac too, though the ground it was cut into is rock.
im[..., 1][regent_tunnel.road(*np.meshgrid(*g))] = 0
Image.fromarray(im).save(f'{OUT}/shore_far.webp', lossless=True, method=6); print(cleared, 'plants cleared from hard ground,', at, 'left')
