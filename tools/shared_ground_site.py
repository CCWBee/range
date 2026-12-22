"""The airfield's facts and frame, read by the pavement, the lamps and their tests alike.

Frame: x south, z west, y up, 0.85 horizontal scale, airfield at y = 0. Distances named `real` are metres on the
true ground; everything else is in the drawn frame. Runway coordinates are s, along the runway from its 08 end, and
u, to the right of an aircraft rolling on runway 08.
"""
import json, math, os
import numpy as np

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
HOME = os.path.join(ROOT, 'rebuild', 'shared', 'ground')
SCALE = .85
ANGLE = math.radians(82.8)
LON0, LAT0 = -(2 + 11 / 60 + 44 / 3600), 49 + 12 / 60 + 29 / 3600
CA, SA = math.cos(ANGLE), math.sin(ANGLE)

_site = json.load(open(os.path.join(ROOT, 'assets', 'airport_geometry.json'), encoding='utf8'))
AIRPORT = _site['airport']
PAVEMENT = [dict(points=p['points'], holes=p['holes']) for p in AIRPORT['pavement']]
_r = np.array(AIRPORT['runway'], float)
END26, END08 = (_r[0] + _r[1]) / 2, (_r[2] + _r[3]) / 2
LENGTH = float(np.hypot(*(END26 - END08)))
WIDTH = float(np.hypot(*(_r[1] - _r[0])))
ALONG = (END26 - END08) / LENGTH          # the way runway 08 points
ACROSS = np.array([-ALONG[1], ALONG[0]])  # to its right, south
THR08, THR26 = 57 * SCALE, LENGTH - 91 * SCALE   # both thresholds are displaced

def place(s, u=0.):
    """Runway coordinates to the map."""
    s, u = np.asarray(s, float), np.asarray(u, float)
    return END08 + s[..., None] * ALONG + u[..., None] * ACROSS

def runway_of(p):
    """The map to runway coordinates."""
    d = np.asarray(p, float) - END08
    return d @ ALONG, d @ ACROSS

def from_lonlat(lon, lat):
    e, n = (lon - LON0) * 73000 * SCALE, (lat - LAT0) * 111320 * SCALE
    return np.array([e * CA - n * SA, -1100 - (e * SA + n * CA)])

def dms(text):
    """'491225.44N 0021221.94W' to longitude and latitude."""
    a, b = text.split()
    lat = int(a[:2]) + int(a[2:4]) / 60 + float(a[4:-1]) / 3600
    lon = int(b[:3]) + int(b[3:5]) / 60 + float(b[5:-1]) / 3600
    return (-lon if b[-1] == 'W' else lon), (-lat if a[-1] == 'S' else lat)

THRESHOLD_POSITIONS = {'08': '491225.44N 0021221.94W', '26': '491231.80N 0021105.66W'}

# Where the nose of a parked aircraft stops, by stand.
STANDS = {1: '491219.75N 0021146.65W', 3: '491219.48N 0021148.95W', 4: '491219.35N 0021150.78W', 5: '491219.22N 0021152.52W',
          6: '491219.09N 0021154.37W', 7: '491217.90N 0021154.16W', 8: '491218.08N 0021152.31W', 9: '491218.18N 0021150.43W',
          10: '491218.24N 0021148.15W', 11: '491217.89N 0021146.05W', 12: '491217.53N 0021144.07W', 13: '491217.19N 0021142.21W',
          15: '491212.39N 0021140.16W', 16: '491212.69N 0021141.85W', 17: '491212.95N 0021143.56W', 18: '491213.31N 0021145.22W',
          19: '491213.62N 0021146.91W', 20: '491214.17N 0021149.25W', 21: '491214.01N 0021151.63W', 22: '491213.84N 0021154.03W',
          23: '491213.68N 0021156.82W'}
# Which way a parked aircraft points, as degrees on the compass, read off the parking chart to about five degrees.
STAND_HEADING = {1: 145, 3: 173, 4: 173, 5: 174, 6: 174, 7: 354, 8: 354, 9: 354, 10: 3, 11: 17, 12: 16, 13: 17,
                 15: 197, 16: 197, 17: 197, 18: 197, 19: 197, 20: 220, 21: 220, 22: 220, 23: 218}

def bearing(degrees):
    """A compass heading as a unit vector on the map."""
    a = math.radians(degrees); e, n = math.sin(a), math.cos(a)
    return np.array([e * CA - n * SA, -(e * SA + n * CA)])

def stands():
    return {k: (from_lonlat(*dms(v)), bearing(STAND_HEADING[k])) for k, v in STANDS.items()}

# Mapped centrelines, by their order in the source file, under the names the airport uses now.
_NAMES = ['B', 'G', 'F', 'E', 'D', 'H', 'A', 'M', 'J', 'H', 'J', 'J', 'F', 'G', 'G', 'E', 'E', 'M', 'D', 'D']

def turns(l):
    """The cosine of the turn at each inner corner of a line: 1 runs straight on, -1 comes back on itself."""
    d = np.diff(l, axis=0); d = d / np.hypot(*d.T)[:, None]; return (d[:-1] * d[1:]).sum(1)

def rounded(l):
    """The mapped corners of a centreline cut into a curve. Its ends stay, and so does the tip of a pair of fillets
    drawn as one line down and back."""
    if len(l) < 3: return l
    back = [0, *(np.flatnonzero(turns(l) < 0) + 1), len(l) - 1]; parts = []
    for i, j in zip(back[:-1], back[1:]):
        q = l[i:j + 1]
        for _ in range(3 if len(q) > 2 else 0):
            a, b = q[:-1], q[1:]; q = np.concatenate([q[:1], np.stack([a * .75 + b * .25, a * .25 + b * .75], 1).reshape(-1, 2)[1:-1], q[-1:]])
        parts.append(q if not parts else q[1:])
    return np.concatenate(parts)

def mapped():
    """[(name, points)] for every taxiway centreline as the map has it, corners and all."""
    rows = json.load(open(os.path.join(ROOT, 'assets', 'map_refinement.json'), encoding='utf8'))
    lines = [np.array(f['points'], float) for f in rows if f['tags'].get('aeroway') == 'taxiway']
    assert len(lines) == len(_NAMES)
    return list(zip(_NAMES, lines))

def taxiways():
    """[(name, points)] for every taxiway centreline as it is painted."""
    return [(n, rounded(l)) for n, l in mapped()]

def aprons():
    rows = json.load(open(os.path.join(ROOT, 'assets', 'map_refinement.json'), encoding='utf8'))
    return [np.array(f['points'], float) for f in rows if f['tags'].get('aeroway') == 'apron' and f['closed']]

# Holding points: real metres past the nearer threshold (towards the middle of the runway) and out from the runway's
# centreline, read off the aerodrome chart to about five metres, then put on the mapped centreline.
HOLDS = {'B1': ('08', 38, 100, 'B', 'runway'), 'D': ('08', 358, 109, 'D', 'runway'), 'E': ('08', 718, 90, 'E', 'runway'),
         'F': ('26', 306, 100, 'F', 'runway'), 'A1': ('26', -93, 72, 'A', 'runway'), 'G': ('26', -133, 72, 'G', 'runway'),
         'A2': ('26', 125, 165, 'A', 'middle'), 'A3': ('26', 435, 161, 'A', 'middle'), 'A4': ('08', 660, 160, 'A', 'middle'),
         'A5': ('08', 465, 238, 'A', 'middle'), 'B2': ('08', 394, 264, 'B', 'middle'), 'J1': ('08', 465, 322, 'A', 'middle'),
         'M': ('08', 263, 241, 'M', 'middle'), 'H': ('26', -55, 190, 'H', 'middle'),
         'F blocking': ('26', 240, 139, 'F', 'blocking'), 'G blocking': ('26', -97, 146, 'G', 'blocking')}

def nearest(line, p):
    """The closest point of a polyline, the way it runs there, and how far off it is."""
    a, d = line[:-1], np.diff(line, axis=0)
    t = np.clip(((p - a) * d).sum(1) / np.maximum((d * d).sum(1), 1e-9), 0, 1); q = a + t[:, None] * d
    i = int(np.argmin(np.hypot(*(q - p).T))); return q[i], d[i] / np.hypot(*d[i]), float(np.hypot(*(q[i] - p)))

def holds():
    """{name: (point, unit vector along the taxiway away from the runway, sort, metres moved to reach the line)}"""
    out = {}; lines = mapped()
    for name, (end, past, side, way, sort) in HOLDS.items():
        s = THR08 + past * SCALE if end == '08' else THR26 - past * SCALE
        p = place(s, side * SCALE)
        # The taxiway itself is wanted, not the pair of fillets that joins it to the next.
        fillet = lambda l: 10. if len(l) > 2 and turns(l).min() < 0 else 0.
        q, along, off = nearest(min((l for n, l in lines if n == way), key=lambda l: nearest(l, p)[2] + fillet(l)), p)
        if runway_of(q + along)[1] < runway_of(q)[1]: along = -along
        out[name] = (q, along, sort, off)
    return out
