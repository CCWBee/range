"""The ground as the page draws it, read back from the finished tiles, so that no bake is needed to stand a building on it.

`drawn(points)` is what the desktop shows close to; `drawn(points, deepest=6)` is the phone's. `both(points)` gives the two.
Flying physics uses a third height, `terrainHeight` in physics.js, and `physics(points)` asks it."""
import functools
import json
import subprocess
import zlib
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parents[2]
LAND = ROOT / 'rebuild/picture/land'
N, X0, Z0, SPAN = 65, -7000.0, -14000.0, 20000.0


@functools.lru_cache(4096)
def tile(level, i, j):
    path = LAND / f'{level}_{i}_{j}.tile'
    if not path.exists():
        return None
    data = path.read_bytes()
    size = int.from_bytes(data[:4], 'little')
    d = np.frombuffer(zlib.decompress(data[12:12 + size]), '<i2').reshape(N, N).astype('i8')
    first = np.cumsum(d[:, 0])
    rows = np.cumsum(np.c_[first, d[:, 1:]], 1) & 65535
    return rows / 256 - 100


def height(x, z, deepest=7):
    for level in range(deepest, -1, -1):
        s = SPAN / (1 << level)
        i, j = int((x - X0) // s), int((z - Z0) // s)
        h = tile(level, i, j)
        if h is None:
            continue
        u, v = (x - X0 - i * s) / s * 64, (z - Z0 - j * s) / s * 64
        a, b = min(63, int(u)), min(63, int(v))
        u, v = u - a, v - b
        return float((h[b, a] * (1 - u) + h[b, a + 1] * u) * (1 - v) + (h[b + 1, a] * (1 - u) + h[b + 1, a + 1] * u) * v)
    raise ValueError(f'no ground at {x}, {z}')


def drawn(points, deepest=7):
    return np.array([height(x, z, deepest) for x, z in points])


def both(points):
    return np.c_[drawn(points), drawn(points, 6)]


def physics(points):
    code = "import {terrainHeight} from './physics.js';import {readFileSync} from 'node:fs';console.log(JSON.stringify(JSON.parse(readFileSync(0)).map(p=>terrainHeight(...p))))"
    done = subprocess.run(['node', '--input-type=module', '-e', code], cwd=ROOT, input=json.dumps([list(map(float, p)) for p in points]), capture_output=True, text=True, check=True)
    return np.array(json.loads(done.stdout))
