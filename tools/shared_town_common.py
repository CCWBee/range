"""Frame, files and geometry shared by the town data scripts.

The frame is the game's: x towards the south, z towards the west, y up, metres, the airfield at y = 0. Plan
distances are drawn at 0.85 of the real ones and heights are true. Both axes are turned 7.2 degrees from the
compass, so a bearing goes through `bearing_to_frame`.
"""
import gzip
import json
import math
import subprocess
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / 'rebuild/shared/town'
SCALE = .85
SEA = -82.6
ANGLE = math.radians(82.8)
LON0, LAT0 = -(2 + 11 / 60 + 44 / 3600), 49 + 12 / 60 + 29 / 3600


def project(lon, lat):
    e, n = (lon - LON0) * 73000 * SCALE, (lat - LAT0) * 111320 * SCALE
    return [round(e * math.cos(ANGLE) - n * math.sin(ANGLE), 2), round(-e * math.sin(ANGLE) - n * math.cos(ANGLE) - 1100, 2)]


def bearing_to_frame(degrees):
    """Unit (x, z) of a true bearing, taken from how east and north map through `project`."""
    a = math.radians(degrees)
    e, n = math.sin(a), math.cos(a)
    return e * math.cos(ANGLE) - n * math.sin(ANGLE), -e * math.sin(ANGLE) - n * math.cos(ANGLE)


def seed_of(*values):
    """A 32-bit mix of integers, the same on every machine and run."""
    h = 2166136261
    for v in values:
        v = int(v) & 0xffffffffffffffff
        for part in (v & 0xffffffff, v >> 32):
            h = (h ^ part) * 16777619 & 0xffffffff
            h ^= h >> 15
            h = h * 2246822519 & 0xffffffff
            h ^= h >> 13
    return h


def chance(*values):
    return seed_of(*values) / 4294967296


def write_bytes(path, data):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(data)


def write_gz(path, data):
    write_bytes(path, gzip.compress(data, 9, mtime=0))


def write_json_gz(path, value):
    write_gz(path, json.dumps(value, separators=(',', ':'), ensure_ascii=True, sort_keys=True).encode('utf-8'))


def write_json(path, value, indent=1):
    write_bytes(path, (json.dumps(value, indent=indent, ensure_ascii=True) + '\n').encode('utf-8'))


def read_extract():
    return json.loads(gzip.decompress((OUT / 'extract.json.gz').read_bytes()))


NUMPY = {'f32': '<f4', 'u32': '<u4', 'i32': '<i4', 'u16': '<u2', 'i16': '<i2', 'u8': 'u1', 'i8': 'i1'}


class Table:
    """A packed little-endian table; `fields` are (name, type, count, scale, unit), and a stored whole number
    times its scale is the value."""

    def __init__(self, name, fields, note=''):
        self.name, self.fields, self.note = name, fields, note
        self.dtype = np.dtype([(f[0], NUMPY[f[1]], (f[2],)) if f[2] > 1 else (f[0], NUMPY[f[1]]) for f in fields])
        assert self.dtype.itemsize % 4 == 0, f'{name}: {self.dtype.itemsize} bytes a row'

    def pack(self, columns):
        n = len(next(iter(columns.values())))
        rows = np.zeros(n, self.dtype)
        for name, kind, count, scale, _ in self.fields:
            v = np.asarray(columns[name])
            if kind != 'f32':
                v = np.rint(v / scale)
                info = np.iinfo(NUMPY[kind])
                assert n == 0 or (v.min() >= info.min and v.max() <= info.max), f'{self.name}.{name}: {v.min()} to {v.max()}'
            rows[name] = v
        return rows

    def save(self, columns):
        rows = self.pack(columns)
        write_gz(OUT / f'{self.name}.bin.gz', rows.tobytes())
        return self.describe(rows)

    def describe(self, rows):
        fields = [dict(name=n, type=k, count=c, offset=self.dtype.fields[n][1], scale=s, unit=u) for n, k, c, s, u in self.fields]
        return dict(file=f'{self.name}.bin.gz', count=len(rows), stride=self.dtype.itemsize, fields=fields, note=self.note)


def save_manifest(key, value):
    """Each step owns its keys in town.json."""
    path = OUT / 'town.json'
    data = json.loads(path.read_text(encoding='utf-8')) if path.exists() else {}
    data[key] = value
    write_json(path, {k: data[k] for k in sorted(data)})


def ground(points):
    """For each (x, z): physics height, drawn height on the desktop and on the phone, land side of the coastline
    (0 or 1), on airfield or range pavement (0 or 1)."""
    done = subprocess.run(['node', str(ROOT / 'tools/shared_town_ground.mjs')], cwd=ROOT, capture_output=True,
                          input=np.asarray(points, '<f8').reshape(-1, 2).tobytes())
    if done.returncode:
        raise SystemExit(done.stderr.decode('utf-8', 'replace'))
    return np.frombuffer(done.stdout, '<f4').reshape(-1, 5)


def area(p):
    a = np.asarray(p, float)
    b = np.roll(a, -1, 0)
    return abs(float(np.sum(a[:, 0] * b[:, 1] - b[:, 0] * a[:, 1]))) / 2


# Carriageway widths in drawn metres, the ones the land slice paints.
WIDTH = dict(trunk=8.4, primary=7, secondary=6, tertiary=5.4, residential=4.8, unclassified=4.2, living_street=4.2, service=3.2, track=2.4,
             trunk_link=5, primary_link=5, tertiary_link=5, pedestrian=4, footway=1.4, path=1.1, cycleway=2, raceway=7, bridleway=1.6, busway=4, steps=1.4)
CARRIAGEWAY = ('trunk', 'primary', 'secondary', 'tertiary', 'residential', 'unclassified', 'living_street', 'service', 'trunk_link', 'primary_link', 'tertiary_link', 'busway')


def hidden(t):
    """A road under something: no lamp shows and no car is seen."""
    return t.get('tunnel', 'no') not in ('no',) or t.get('covered', 'no') not in ('no', 'arcade')
