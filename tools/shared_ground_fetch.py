"""Take the ground and seabed this work needs out of the land branch, once, so that a build needs no other branch.

    python tools/shared_ground_fetch.py

Writes source/bed.bin.gz (heights at 4 m over St Ouen's Bay and La Corbiere) and source/approach.json (the ground
under the approach lamps). The branch is read at a fixed commit.
"""
import gzip, io, json, os, subprocess
import numpy as np
from shared_ground_site import HOME, ROOT, place, LENGTH
COMMIT = 'cdfbc7eb8243c44d89dabab8bfc0c0e75768d3bb'
GRIDS = {'isle': (-6144, -13312, 8, 1536, 2112), 'west': (-4608, -2048, 3.2, 2560, 1680)}
BED = dict(x0=-4560, z0=352, step=4, nx=2028, nz=744)

def heights(name):
    x0, z0, step, nx, nz = GRIDS[name]
    raw = subprocess.run(['git', 'show', f'{COMMIT}:rebuild/land/data/{name}.height.gz'], cwd=ROOT, capture_output=True, check=True).stdout
    r = np.frombuffer(gzip.decompress(raw), 'u1'); n = nx * nz
    v = (r[:n].astype('u2') | r[n:].astype('u2') << 8).reshape(nz, nx)
    v = np.cumsum(np.cumsum(v, 0, dtype='u2'), 1, dtype='u2')
    return v / 65535 * 184 - 112

def sample(name, y, x, z):
    x0, z0, step, nx, nz = GRIDS[name]
    u, v = np.clip((x - x0) / step - .5, 0, nx - 1.001), np.clip((z - z0) / step - .5, 0, nz - 1.001)
    i, j = u.astype(int), v.astype(int); a, b = u - i, v - j
    return (y[j, i] * (1 - a) + y[j, i + 1] * a) * (1 - b) + (y[j + 1, i] * (1 - a) + y[j + 1, i + 1] * a) * b

def squeeze(path, raw):
    with open(path, 'wb') as f:
        with gzip.GzipFile(filename='', mode='wb', fileobj=f, mtime=0, compresslevel=9) as z: z.write(raw)

if __name__ == '__main__':
    os.makedirs(f'{HOME}/source', exist_ok=True)
    x = BED['x0'] + (np.arange(BED['nx']) + .5) * BED['step']; z = BED['z0'] + (np.arange(BED['nz']) + .5) * BED['step']
    X, Z = np.meshgrid(x, z); y = sample('west', heights('west'), X, Z)
    q = np.round(y * 100).astype('i2'); d = np.diff(q, axis=1, prepend=q[:, :1] * 0).astype('i2').view('u2')
    squeeze(f'{HOME}/source/bed.bin.gz', np.concatenate([(d & 255).astype('u1').ravel(), (d >> 8).astype('u1').ravel()]).tobytes())
    json.dump(dict(BED, unit='centimetres, differences along x, low bytes then high bytes', commit=COMMIT), open(f'{HOME}/source/bed.json', 'w', newline='\n'))
    s = np.arange(-240, LENGTH + 860, 4.25); p = place(s); g = sample('isle', heights('isle'), p[:, 0], p[:, 1])
    json.dump(dict(first=-240, step=4.25, ground=[round(float(v), 2) for v in g], commit=COMMIT), open(f'{HOME}/source/approach.json', 'w', newline='\n'), separators=(',', ':'))
    print('bed', y.min(), y.max(), 'approach', g.min(), g.max(), {f: os.path.getsize(f'{HOME}/source/{f}') for f in os.listdir(f'{HOME}/source')})
