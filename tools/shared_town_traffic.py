"""Cars whose place comes from time alone: closed rounds of the road network, sampled evenly in time.

    python tools/shared_town_traffic.py

Writes paths.bin.gz, a texture-shaped table of (x, y, z, heading) at half-second steps, and traffic.bin.gz, one row a
car: which round it drives and how far through it started. A round is a closed walk over real roads with no turn back
on itself, so a car never stops, vanishes or jumps. Cars keep left, take no notice of each other and may share a place
for a moment where rounds meet.
"""
import math

import numpy as np
import shapely
from scipy.sparse import csr_matrix
from scipy.sparse.csgraph import connected_components, dijkstra

from shared_town_common import OUT, SCALE, WIDTH, Table, chance, ground, hidden, save_manifest, seed_of, write_gz
from shared_town_map import world

STEP = .5                          # seconds between samples
WIDE = 512                         # texels in a row of the table
CARS = 3000
ROUNDS = 72
# Speed in real metres a second, and how many cars pass in a minute compared with a trunk road.
CLASS = {'trunk': (17, 1.0), 'trunk_link': (12, .8), 'primary': (15, .62), 'primary_link': (12, .5), 'secondary': (14, .34), 'tertiary': (13, .22), 'tertiary_link': (11, .2),
         'unclassified': (11.5, .10), 'residential': (10, .10), 'living_street': (7, .04)}


def network():
    """Directed stretches of road between junctions, on the largest part every one of which can be driven round."""
    ways = [r for r in world().roads if r['t']['highway'] in CLASS and r['t'].get('access') not in ('no', 'private') and not r['t'].get('area') == 'yes']
    count = {}
    for r in ways:
        for k, p in enumerate(r['p']):
            count[tuple(p)] = count.get(tuple(p), 0) + (1 if 0 < k < len(r['p']) - 1 else 2)
    arcs = []                      # from, to, points, tags
    for r in ways:
        t, at = r['t'], [0] + [k for k in range(1, len(r['p']) - 1) if count[tuple(r['p'][k])] > 1] + [len(r['p']) - 1]
        for a, b in zip(at, at[1:]):
            p = [tuple(q) for q in r['p'][a:b + 1]]
            single = t.get('oneway') in ('yes', '-1') or t.get('junction') in ('roundabout', 'circular')
            if t.get('oneway') != '-1':
                arcs.append((p[0], p[-1], p, t, single))
            if not single or t.get('oneway') == '-1':
                arcs.append((p[-1], p[0], p[::-1], t, single))
    out = {}
    for i, a in enumerate(arcs):
        out.setdefault(a[0], []).append(i)
    def bend(p, q):
        a, b = math.atan2(p[-1][1] - p[-2][1], p[-1][0] - p[-2][0]), math.atan2(q[1][1] - q[0][1], q[1][0] - q[0][0])
        return abs(math.remainder(b - a, math.tau))
    # No turn sharper than a car takes without stopping.
    links = [(i, j) for i, a in enumerate(arcs) for j in out.get(a[1], ()) if arcs[j][2] != a[2][::-1] and bend(a[2], arcs[j][2]) < math.radians(112)]
    n = len(arcs)
    graph = csr_matrix((np.ones(len(links)), tuple(np.array(links).T)), (n, n))
    _, part = connected_components(graph, connection='strong')
    main = np.bincount(part).argmax()
    return arcs, [(i, j) for i, j in links if part[i] == main and part[j] == main], np.flatnonzero(part == main)


def left_lane(arc):
    """The line a car drives: the centre of the left half of the road, or of the carriageway when it is one way."""
    kind, single = arc[3]['highway'], arc[4]
    lanes = arc[3].get('lanes', '')
    if single:
        return WIDTH[kind] * .22 if lanes in ('2', '3', '4') else 0.
    return WIDTH[kind] * .25


def near_wall(points):
    w = world()
    hit = np.zeros(len(points), bool)
    hit[w.outline_tree.query(shapely.points(points), 'dwithin', 4)[0]] = True
    return hit


def drive(arcs, sequence):
    """Points and speeds round a closed walk, a sample every half second, exactly closed."""
    line, offset, pace = [], [], []
    for i in sequence:
        p = np.array(arcs[i][2])
        line.append(p[:-1])
        offset += [left_lane(arcs[i])] * (len(p) - 1)
        pace += [CLASS[arcs[i][3]['highway']][0] * SCALE] * (len(p) - 1)
    p, offset, pace = np.vstack(line), np.array(offset), np.array(pace)
    d = np.roll(p, -1, 0) - p
    length = np.hypot(*d.T)
    keep = length > .01
    p, offset, pace = p[keep], offset[keep], pace[keep]
    d = np.roll(p, -1, 0) - p
    length = np.hypot(*d.T)
    along = np.concatenate([[0], np.cumsum(length)])
    # The centre line every 1.5 m, moved sideways, and eased over a car's length so that corners are curves.
    n = int(along[-1] / 1.5)
    s = np.arange(n) * along[-1] / n
    k = np.searchsorted(along, s, 'right') - 1
    t = (s - along[k]) / length[k]
    centre = p[k] + d[k] * t[:, None]
    u = d[k] / length[k][:, None]
    ring = lambda a, w: sum(np.roll(a, j, 0) for j in range(-w, w + 1)) / (2 * w + 1)
    u = ring(u, 2)
    u /= np.maximum(np.hypot(*u.T), 1e-6)[:, None]
    aside = offset[k].copy()
    side = np.stack([u[:, 1], -u[:, 0]], -1)
    for i in np.flatnonzero(near_wall(centre)):
        # Past a corner that stands in the lane, move over as far as the wall asks.
        for part in (1, .75, .5, .25):
            aside[i] = offset[k[i]] * part
            if world().to_building(*(centre[i] + side[i] * aside[i])) > 1:
                break
        else:
            aside[i] = offset[k[i]]
    lowest = np.min([np.roll(aside, j) for j in range(-4, 5)], 0)
    aside = ring(lowest, 4)
    track = ring(centre, 1) + side * aside[:, None]
    # Slower where the road bends, and no sudden change of speed.
    step = np.roll(track, -1, 0) - track
    head = np.unwrap(np.arctan2(step[:, 1], step[:, 0]))
    turn = np.abs(np.roll(head, -4) - np.roll(head, 4))
    turn = np.minimum(turn, np.abs(turn - math.tau * np.round(turn / math.tau)))
    limit = np.minimum(pace[k], np.sqrt(2.6 / np.maximum(ring(turn, 3) / 12, 1e-4)))
    limit = np.maximum(limit, 3.)
    gap = np.hypot(*step.T)
    for direction in (1, -1):
        for _ in range(2):
            order = range(n) if direction == 1 else range(n - 1, -1, -1)
            for i in order:
                j = (i - direction) % n
                limit[i] = min(limit[i], math.sqrt(limit[j] ** 2 + 2 * 1.8 * gap[min(i, j) if abs(i - j) == 1 else n - 1]))
    clock = np.concatenate([[0], np.cumsum(gap / limit)])
    texels = max(8, round(clock[-1] / STEP))
    at = np.arange(texels) * clock[-1] / texels
    whole = np.vstack([track, track[:1]])
    return np.stack([np.interp(at, clock, whole[:, 0]), np.interp(at, clock, whole[:, 1])], -1), clock[-1]


def faults(arcs, walk, track):
    """Stretches of a round where its cars would clip a building or all but stop."""
    w = world()
    speed = np.hypot(*(np.roll(track, -1, 0) - track).T) / STEP
    middle = (track + np.roll(track, -1, 0)) / 2
    spots = [p for p, slow in zip(track, speed) if slow < 2.2]
    tunnels = shapely.union_all([shapely.LineString(arcs[i][2]) for i in range(len(arcs)) if arcs[i][3].get('tunnel') or arcs[i][3].get('covered')])
    for p in np.vstack([track, middle]):
        if len(w.outline_tree.query(shapely.Point(p), 'dwithin', .15)) and tunnels.distance(shapely.Point(p)) > 3.5:
            spots.append(p)
    lines = [shapely.LineString(arcs[i][2]) for i in walk]
    return {walk[int(np.argmin(shapely.distance(lines, shapely.Point(p))))] for p in spots}


def choose(arcs, links, inside):
    """Closed walks that favour busy roads: out to a far stretch by the easiest way, and home by another."""
    n = len(arcs)
    length = np.array([sum(math.dist(a, b) for a, b in zip(q[2], q[2][1:])) for q in arcs])
    flow = np.array([CLASS[q[3]['highway']][1] for q in arcs])
    i, j = np.array(links).T
    used = np.zeros(n)
    rounds = []
    weight = length * flow ** .8
    cumulative = np.cumsum(weight[inside]) / weight[inside].sum()
    for r in range(ROUNDS * 3):
        # The start is drawn by traffic, or for every third round among the roads no round has reached yet.
        pool = inside if r % 3 else inside[used[inside] == 0]
        share = np.cumsum(weight[pool]) / weight[pool].sum()
        a = pool[np.searchsorted(share, chance(r, 31))]
        b = inside[np.searchsorted(cumulative, chance(r, 32))]
        cost = (length + 12) / flow ** .7 * (1 + .35 * used / (flow * 12 + .3))
        graph = csr_matrix((cost[j], (i, j)), (n, n))
        out, before = dijkstra(graph, indices=[a, b], return_predecessors=True)
        there, k = [], b
        while k != a and k >= 0:
            there.append(k)
            k = before[0, k]
        home, k = [], a
        while k != b and k >= 0:
            home.append(k)
            k = before[1, k]
        walk = there[::-1] + home[::-1]
        metres = length[walk].sum()
        if a == b or not (1500 < metres < 24000):
            continue
        rounds.append(walk)
        np.add.at(used, walk, 1)
        if len(rounds) == ROUNDS:
            break
    return rounds, length, flow


def share_out(rounds, arcs, length, flow, seconds):
    """Cars on each round, so that cars passing a minute come as near as they can to each class's flow."""
    visits = np.zeros((len(rounds), len(arcs)))
    for r, walk in enumerate(rounds):
        np.add.at(visits[r], walk, 1)
    rate = visits / seconds[:, None]            # passes a second on each stretch for one car on the round
    cars = np.full(len(rounds), CARS / len(rounds))
    on = visits.sum(0) > 0
    w = length * on
    for _ in range(400):                        # multiplicative updates of a least squares fit, never negative
        have = cars @ rate
        scale = (w * have * flow).sum() / (w * flow * flow).sum()
        cars *= (rate @ (w * flow * scale)) / np.maximum(rate @ (w * have), 1e-12)
        cars = np.maximum(cars, 1.5)
        cars *= CARS / cars.sum()
    whole = np.floor(cars).astype(int)
    for r in np.argsort(-(cars - whole), kind='stable')[:CARS - whole.sum()]:
        whole[r] += 1
    return whole, (whole @ rate)


FIELDS = [('start', 'u32', 1, 1, 'first texel of the round in paths.bin'), ('count', 'u16', 1, 1, 'texels in the round, half a second each'), ('phase', 'u16', 1, 1 / 65536, 'share of the round already driven at time 0'),
          ('kind', 'u8', 1, 1, '0 car, 1 van, 2 bus'), ('lamp', 'u8', 1, 1 / 255, 'headlamp colour: 0 warm halogen, 1 white'), ('seed', 'u16', 1, 1, 'body colour and the like')]


def build():
    arcs, links, inside = network()
    drawn, banned = {}, set()
    while True:
        rounds, length, flow = choose(arcs, links, inside)
        bad = set()
        for walk in map(tuple, rounds):
            if walk not in drawn:
                track = drive(arcs, walk)
                drawn[walk] = track, faults(arcs, walk, track[0])
            bad |= drawn[walk][1]
        if not bad:
            break
        banned |= bad
        links = [(i, j) for i, j in links if i not in bad and j not in bad]
        # What is left must still be a network that can be driven round.
        _, part = connected_components(csr_matrix((np.ones(len(links)), tuple(np.array(links).T)), (len(arcs),) * 2), connection='strong')
        main = np.bincount(part).argmax()
        links = [(i, j) for i, j in links if part[i] == main and part[j] == main]
        inside = np.flatnonzero(part == main)
    tracks = [drawn[tuple(walk)][0] for walk in rounds]
    seconds = np.array([t for _, t in tracks])
    cars, rate = share_out(rounds, arcs, length, flow, seconds)
    start = np.concatenate([[0], np.cumsum([len(p) for p, _ in tracks])])
    points = np.vstack([p for p, _ in tracks])
    heights = ground(points)[:, 0].astype(float)
    texels = np.zeros((math.ceil(len(points) / WIDE) * WIDE, 4), '<f4')
    for r, (p, _) in enumerate(tracks):
        d = np.roll(p, -1, 0) - np.roll(p, 1, 0)
        a, b = start[r], start[r + 1]
        y = heights[a:b]
        texels[a:b] = np.stack([p[:, 0], (np.roll(y, 1) + 2 * y + np.roll(y, -1)) / 4, p[:, 1], np.arctan2(d[:, 1], d[:, 0])], -1)
    write_gz(OUT / 'paths.bin.gz', texels.tobytes())
    save_manifest('paths', dict(file='paths.bin.gz', type='f32', channels=['x', 'y', 'z', 'heading'], size=[WIDE, len(texels) // WIDE], step=STEP, count=len(points), rounds=len(rounds),
                                unit='metres and radians from +x towards +z; one texel each half second', gpuBytes=texels.nbytes))
    rows = {f[0]: [] for f in FIELDS}
    for r, n in enumerate(cars):
        for k in range(n):
            # Spread round the loop with a little unevenness, so that they neither bunch nor march.
            phase = ((k + .8 * chance(r, k, 41)) / n) % 1
            u = chance(r, k, 42)
            for name, value in dict(start=start[r], count=start[r + 1] - start[r], phase=min(65535, int(phase * 65536)) / 65536, kind=0 if u < .87 else 1 if u < .985 else 2, lamp=round(chance(r, k, 43) ** .6 * 255) / 255, seed=seed_of(r, k) & 65535).items():
                rows[name].append(value)
    # Shuffled by hash, so that the first half of the table is a fair half of the traffic for the phone.
    order = sorted(range(CARS), key=lambda i: (seed_of(i, 44), i))
    entry = Table('traffic', FIELDS, 'Any first n rows are a fair sample: 1,500 for the phone.').save({k: np.array([v[i] for i in order]) for k, v in rows.items()})
    save_manifest('traffic', entry)
    kinds = [a[3]['highway'] for a in arcs]
    report = {}
    for c in ('trunk', 'primary', 'secondary', 'tertiary', 'unclassified', 'residential'):
        m = np.array([k == c for k in kinds])
        report[c] = (round(float((rate[m] * length[m]).sum() / length[m].sum() * 60), 2), f'{100 * length[m & (rate > 0)].sum() / length[m].sum():.0f}% driven')
    return dict(rounds=len(rounds), left_out=len(banned), texels=len(points), kilometres=round(float(sum(length[w].sum() for w in rounds)) / 1000), minutes=[round(float(seconds.min()) / 60, 1), round(float(seconds.max()) / 60, 1)], cars_a_minute=report)


if __name__ == '__main__':
    print(build())
