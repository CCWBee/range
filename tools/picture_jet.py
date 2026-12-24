"""The aircraft as the page loads it, cut out of the Typhoon in assets/typhoon: the two lighter levels of detail in one
file and the nearest one in another, so that a phone never fetches what it does not draw; its paint with the national
markings laid on; and the shade it throws, for a card that cannot work that out itself.
Run after typhoon_model.py: python tools/picture_jet.py OUT"""
import io, json, os, sys
import numpy as np, cv2
from PIL import Image
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import picture_firelight as fire
SRC, OUT = 'assets/typhoon', sys.argv[1]; os.makedirs(OUT, exist_ok=True)
lib = json.load(open(f'{SRC}/typhoon.json')); blob = open(f'{SRC}/typhoon.bin', 'rb').read()

def shape(k, i):
    p = lib['assets'][k][i]; b = np.array(p['bounds']); v = np.frombuffer(blob, '<u2', p['vertexCount'] * 3, p['position']).reshape(-1, 3) / 65535 * (b[3:] - b[:3]) + b[:3]
    return v + lib['pivots'].get(k, {}).get('point', [0, 0, 0]), np.frombuffer(blob, '<u2' if p['indexBytes'] == 2 else '<u4', p['indexCount'], p['index']).astype('i8')

def pack(names, file, more={}):
    out, assets = bytearray(), {}
    # The reheat's light: on what is hung with the wheels up, and never on the outside of a nozzle, a store or the glass.
    whole = [k for k in names if 'jet_' in k and k != 'jet_far' and not any(w in k for w in ('gear', 'door'))]
    walls = fire.triangles([shape(k, i) for k in whole for i in range(len(lib['assets'][k]))]) if whole else None; lit = {k for k in whole if not any(w in k for w in ('nozzle', 'burner', 'canopy', 'airbrake', 'slat', 'canard'))}
    def put(b):
        while len(out) % 4: out.append(0)
        o = len(out); out.extend(b); return o
    for k in names:
        for i, p in enumerate(lib['assets'][k]):
            n = p['vertexCount']; q = dict(m=p['material'], n=n, i=p['indexCount'], b=[round(v, 5) for v in p['bounds']], ib=p['indexBytes'])
            q['p'] = put(blob[p['position']:p['position'] + n * 6]); q['no'] = put(blob[p['normal']:p['normal'] + n * 3])
            # The page's pictures are sent top row first, so v runs down.
            if p.get('uv') is not None:
                uv = np.frombuffer(blob, '<u2', n * 2, p['uv']).reshape(-1, 2).copy(); uv[:, 1] = 65535 - uv[:, 1]
                a, b, c, d = p['uvBounds']; q['uv'] = put(uv.tobytes()); q['ub'] = [a, 1 - d, c, 1 - b]
            q['c'] = put(blob[p['color']:p['color'] + n * 3])
            if k in lit:
                f = fire.seen(shape(k, i)[0], np.frombuffer(blob, 'i1', n * 3, p['normal']).reshape(-1, 3).astype('f8'), walls)
                if f.any(): q['f'] = put(f.tobytes()); print(k, i, 'corners the reheat lights', int((f > 0).sum()), 'of', n)
            q['x'] = put(blob[p['index']:p['index'] + p['indexCount'] * p['indexBytes']])
            # Where each corner goes as the nozzle closes, in the same order.
            shut = lib['shut'].get({'jet_far': 'far_jet'}.get(k, k), [])
            if i < len(shut) and shut[i]: q['s'] = put(blob[shut[i]['offset']:shut[i]['offset'] + n * 6]); q['sb'] = [round(v, 5) for v in shut[i]['bounds']]
            assets.setdefault(k, []).append(q)
    json.dump(dict(assets=assets, **more), open(f'{OUT}/{file}.json', 'w'), separators=(',', ':')); open(f'{OUT}/{file}.bin', 'wb').write(out); print(file, len(assets), len(out))

L = lib['levels']
pack(L['middle'] + L['far'], 'jet', dict(materials={k: dict(c=v['colour'], m=v['metallic'], r=v['roughness'], **({'o': v['opacity']} if 'opacity' in v else {})) for k, v in lib['materials'].items()},
     pivots=lib['pivots'], travel=lib['gearTravel'], mounts=lib['attachments']))
pack(L['hero'], 'jet_near')

for tail in ('', '_half'):
    im = Image.open(f'{SRC}/typhoon_colour{tail}.webp').convert('RGB'); ink = Image.open(f'{SRC}/typhoon_markings{tail}.webp'); im.paste(ink.convert('RGB'), (0, 0), ink.getchannel('A'))
    f = f'{OUT}/jet_paint{tail}.webp'; im.save(f, quality=90, method=6); back = np.asarray(Image.open(f).convert('RGB'), 'f4') - np.asarray(im, 'f4'); print('paint', im.size, os.path.getsize(f), 'off by', round(float(np.sqrt((back ** 2).mean())), 2))

# The aircraft from above, blurred at two widths.
S, half = 256, 11.; img = np.zeros((S, S), 'u1')
for p in lib['assets']['jet_far']:
    b = np.array(p['bounds']); v = np.frombuffer(blob, '<u2', p['vertexCount'] * 3, p['position']).reshape(-1, 3) / 65535 * (b[3:] - b[:3]) + b[:3]
    ix = np.frombuffer(blob, '<u2' if p['indexBytes'] == 2 else '<u4', p['indexCount'], p['index']).reshape(-1, 3); t = np.round((v[:, [0, 2]] + half) / (2 * half) * S).astype('i4')
    for f in ix: cv2.fillConvexPoly(img, t[f], 255)
near, far = cv2.GaussianBlur(img, (0, 0), 9), cv2.GaussianBlur(img, (0, 0), 24)
Image.fromarray(np.dstack([img, near, far])).save(f'{OUT}/shade.png'); print('shade', round(float(img.mean()), 1))
