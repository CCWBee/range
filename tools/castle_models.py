"""Elizabeth Castle and St Aubin's Fort. Pure geometry on tools/shapes.py, in the frame and at the scale
coast_models.py sets out: plans from the map at 85 per cent, heights in real metres above SEA.

Sources
  Elizabeth Castle: curtain OpenStreetMap way 167087489, with the buildings, the parade ground and the
    upper ward's landward wall mapped inside it. Form, Jersey historic environment record HE1426: an
    upper ward with an upper and a lower keep on the rock, a lower ward of barracks and stores round a
    parade ground, and an outer ward. The concrete tower on the keep and the barrack chimneys are from
    photographs.
  St Aubin's Fort: curtain way 179257893; record BR0348: a gun tower of 1542 remodelled as a round keep
    with machicolations like a Conway tower's, inside a bastioned curtain of the 1730s.
  No published height was found for either. The heights here are read off photographs against the mapped
  lengths, the keep of Elizabeth Castle at about 35 m above the sea being the best supported. The place
  and the width of the tower in St Aubin's Fort are by eye.
"""
import math

from coast_models import CONCRETE, DARK, GRANITE, ROCK, SEA, STONE, WHITE, SCALE, features, ground, scaled
from shapes import Pieces, clockwise, offset_loop, triangulate

SLATE, TURF, TILE = 'landmark_slate', 'gorey_turf', 'gorey_roof'


def simpler(points, tolerance):
    """A closed outline without the corners that stand less than `tolerance` off the line past them."""
    p = clockwise(points)

    def keep(a, b):
        run = [(a + k) % len(p) for k in range(1, (b - a) % len(p))]
        if not run:
            return []
        (x0, z0), (x1, z1) = p[a], p[b]
        long = math.hypot(x1 - x0, z1 - z0) or 1
        off = lambda i: abs((x1 - x0) * (p[i][1] - z0) - (z1 - z0) * (p[i][0] - x0)) / long
        far = max(run, key=off)
        return keep(a, far) + [far] + keep(far, b) if off(far) > tolerance else []
    other = max(range(len(p)), key=lambda i: math.dist(p[0], p[i]))
    return [p[i] for i in [0] + keep(0, other) + [other] + keep(other, 0)]


def divided(p, step):
    out = []
    for a, b in zip(p, p[1:] + p[:1]):
        n = max(1, round(math.dist(a, b) / step))
        out += [(a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n) for k in range(n)]
    return out


def wrapped(out, name, material, low, high):
    """A band round a closed outline, from the points `low` up or in to the points `high`."""
    out.strip(name, material, low + low[:1], high + high[:1])


def lid(out, name, material, outline, y):
    p = clockwise(outline)
    out.add(name, material, [(x, y, z) for x, z in p], triangulate(p))


def curtain(out, outline, bottom, crest, floor, thickness=1.3, batter=.5):
    """A wall round an outline, battered outside, its crest at `crest`(x) and a floor of turf within."""
    p = clockwise(outline)
    level = lambda q, h: [(x, h(x) if callable(h) else h, z) for x, z in q]
    top, inner = offset_loop(p, -batter), offset_loop(p, -batter - thickness)
    wrapped(out, 'Curtain wall', STONE, level(p, bottom), level(top, crest))
    wrapped(out, 'Parapet', STONE, level(top, crest), level(inner, crest))
    wrapped(out, 'Curtain inner face', STONE, level(inner, crest), level(inner, floor))
    lid(out, 'Ward', TURF, inner, floor)


def house(out, quad, base, eaves, rise, wall=STONE, roof=SLATE, chimneys=0):
    """A gabled building on four mapped corners, its ridge along the longer side, stacks along the ridge."""
    p = clockwise(quad)
    if math.dist(p[0], p[1]) < math.dist(p[1], p[2]):
        p = p[1:] + p[:1]
    v = [(x, base, z) for x, z in p] + [(x, eaves, z) for x, z in p]
    ends = [((p[a][0] + p[b][0]) / 2, (p[a][1] + p[b][1]) / 2) for a, b in ((0, 3), (1, 2))]
    v += [(x, eaves + rise, z) for x, z in ends]
    out.add('Walls', wall, v, [(0, 4, 5, 1), (1, 5, 9, 6, 2), (2, 6, 7, 3), (3, 7, 8, 4, 0)])
    out.add('Roof', roof, v, [(4, 8, 9, 5), (6, 9, 8, 7)])
    yaw = math.atan2(-(ends[1][1] - ends[0][1]), ends[1][0] - ends[0][0])
    for k in range(chimneys):
        t = .03 + .94 * k / max(1, chimneys - 1)
        x, z = (ends[0][i] + (ends[1][i] - ends[0][i]) * t for i in (0, 1))
        out.box('Chimney', wall, (x, eaves + rise + .6, z), (.9, 3.2, 1.9), yaw)


def elizabeth_castle():
    out = Pieces()
    mapped = features()
    plan = lambda i: clockwise(mapped[i]['points'])
    outline = simpler(CASTLE_OUTLINE, 1.2)
    low = min(min(h[:3]) for h in ground(outline)) - 1
    # The lower ward's walls stand higher than the outer ward's.
    crest = lambda x: SEA + 9 + 2 * max(0, min(1, (x - 3465) / 36))
    yard = SEA + 7.4
    curtain(out, outline, low, crest, yard)
    lid(out, 'Parade ground', CONCRETE, PARADE, yard + .12)

    # The rock of the upper ward, ragged by a fixed pattern and less so towards the top, where the ward's
    # walls continue its face.
    rim = divided(simpler(UPPER_WARD, 1.5), 7)

    cx, cz = (sum(q[i] for q in rim) / len(rim) for i in (0, 1))

    def crag(reach, y, ragged):
        # Moved away from the middle, not off each side: an offset crosses itself in the re-entrant corners.
        out_ = [((x - cx) / math.hypot(x - cx, z - cz), (z - cz) / math.hypot(x - cx, z - cz)) for x, z in rim]
        return [(x + u * reach + ragged * math.sin(i * 2.4), y + ragged * .5 * math.sin(i * 1.7 + 1), z + v * reach + ragged * math.cos(i * 3.1))
                for i, ((x, z), (u, v)) in enumerate(zip(rim, out_))]
    tiers = [crag(6.5, SEA + 1.5, 1.2), crag(4.2, SEA + 8.5, 1.0), crag(2.4, SEA + 14.5, .7), crag(.5, SEA + 20, .2), crag(-3.5, SEA + 20.3, 0)]
    for a, b in zip(tiers, tiers[1:]):
        n = len(a)
        for k in range(n):
            q = [a[k], b[k], b[(k + 1) % n], a[(k + 1) % n]]
            for i, j, m in ((0, 1, 2), (0, 2, 3)):
                # On the ledge behind the walls a re-entrant corner turns the winding over: it always faces up.
                up = (q[j][2] - q[i][2]) * (q[m][0] - q[i][0]) - (q[j][0] - q[i][0]) * (q[m][2] - q[i][2])
                out.add('Castle rock', ROCK, [q[i], q[j], q[m]], [(2, 1, 0) if b is tiers[-1] and up < 0 else (0, 1, 2)])
    ward = SEA + 23
    curtain(out, simpler(UPPER_WARD, 1.5), SEA + 8, SEA + 25.5, ward, 1.2, .3)

    # The house on the ward, under tile, and the two keeps with the concrete control tower on the upper.
    house(out, plan(211387422), ward - 1, SEA + 27.6, 3.4, roof=TILE, chimneys=2)
    x, z = 3545.2, -4976.5
    keep = [(x + r * SCALE * math.cos(a), z + r * SCALE * math.sin(a)) for r, a in
            ((9, .3), (8.2, 1.2), (8.6, 2.0), (8, 2.9), (7.6, 3.8), (7.0, 4.6), (7.4, 5.4))]
    out.ring('Upper keep', STONE, keep, scaled(keep, .84), ward - 1, SEA + 31, SEA + 30)
    lower = [(x + a, z + b) for a, b in ((-1.5, 4), (6.5, 4), (6.5, 19), (-1.5, 17))]
    out.ring('Lower keep', STONE, lower, scaled(lower, .82), ward - 1, SEA + 28, SEA + 27)
    r = 4.2 * SCALE
    for name, material, radius, a, b in (('Control tower', CONCRETE, r, 29.8, 32.6), ('Observation slit', DARK, r * .82, 32.6, 33.3),
                                         ('Control tower roof', CONCRETE, r, 33.3, 34.6)):
        out.revolve(name, material, (x, SEA, z), [(radius, a), (radius, b)], 20, cap_top=radius == r, cap_bottom=a == 33.3)
    out.rod('Flagstaff', WHITE, (x + 1.5, SEA + 34.4, z), (x + 1.5, SEA + 41, z), .1, 6)

    # Barracks, officers' quarters and stores round the parade, then the outer ward's buildings.
    base = yard - .6
    for i, eaves, rise, stacks in ((179261396, 13.6, 3.4, 6), (211387421, 13.6, 3.4, 5), (211387419, 12.6, 3, 4), (193299238, 10.8, 1.8, 0), (211387423, 11.6, 2, 0),
                                   (211387425, 13.2, 3.2, 4), (211387424, 10.6, 2, 0), (211387420, 10.4, 1.4, 0), (211387426, 10.4, 1.4, 0)):
        house(out, plan(i), base, SEA + eaves, rise, chimneys=stacks)
    for i, top in ((211387418, 12.4), (211387427, 11.2), (211387428, 13.2), (211387417, 11.4)):
        out.prism('Store', STONE, plan(i), base, SEA + top, lid=False)
        lid(out, 'Slate roof', SLATE, plan(i), SEA + top)
    for i, top in ((296679217, 10.6), (296684427, 10.4), (211387610, 10.0)):
        p = plan(i)
        out.prism('Bunker', CONCRETE, p, low, SEA + top)
    fort = scaled(plan(211388801), 1.0)
    out.ring('Fort Charles', STONE, fort, scaled(fort, .7), base, SEA + 13, SEA + 12)
    return out


def st_aubins_fort():
    out = Pieces()
    p = simpler(features()[179257893]['points'], .8)
    low = min(min(h[:3]) for h in ground(p)) - 1
    ward = SEA + 7
    curtain(out, p, low, SEA + 9.2, ward, 1.2, .5)
    x, z = 2499.5, -2933.0
    r, top = 5.6 * SCALE, SEA + 20.5
    out.revolve('Keep', STONE, (x, 0, z), [(r, ward - .5), (r * .93, top - 2.2)], 24, cap_top=False)
    out.revolve('Keep parapet', STONE, (x, 0, z), [(r * .93, top - 2.2), (r * .99, top - 1.9), (r * .99, top), (r * .76, top), (r * .76, top - 1.1)], 24, False, cap_top=False)
    out.revolve('Gun platform', GRANITE, (x, top - 1.1, z), [(r * .76, 0)], 24, False)
    for k in range(4):
        a = .6 + k * math.pi / 2
        c, s = math.cos(a), math.sin(a)
        out.box('Machicolation', STONE, (x + c * r * .98, top - 1.0, z + s * r * .98), (1.3, 2.0, 2.2), -a)
        for h, size in ((ward + 4.4, .8), (ward + 8, .7)):
            reach = r * (1 - .07 * (h - ward) / 11) + .02
            out.box('Window', DARK, (x + math.cos(a + .8) * reach, h, z + math.sin(a + .8) * reach), (.12, size * 1.4, size), -a - .8)
    # Barracks along the landward curtain.
    house(out, [(2503.5, -2944.0), (2512.5, -2942.4), (2511.6, -2937.0), (2502.6, -2938.6)], ward - .5, SEA + 10.6, 1.9, chimneys=2)
    return out


# Plans that settlement.json does not carry, from the ways named above (211449437 closes the upper ward,
# 211390159 is the parade), projected as tools/prepare_east_coast.py projects them.
CASTLE_OUTLINE = (
    (3302.2, -5169.1), (3300.2, -5175.3), (3312.6, -5183.3), (3321.8, -5182.5), (3337.5, -5172.6), (3338.0, -5175.5), (3350.1, -5190.7), (3344.3, -5202.6),
    (3349.9, -5204.9), (3364.0, -5185.1), (3363.7, -5181.5), (3393.8, -5151.6), (3400.2, -5154.0), (3406.8, -5148.5), (3404.4, -5143.4), (3423.3, -5122.4),
    (3429.9, -5115.1), (3428.1, -5112.0), (3465.0, -5084.0), (3468.9, -5087.3), (3501.4, -5070.7), (3518.7, -5075.7), (3517.8, -5080.1), (3525.2, -5088.4),
    (3532.6, -5085.3), (3553.2, -5090.8), (3552.2, -5098.1), (3564.1, -5104.1), (3567.7, -5091.5), (3562.5, -5087.4), (3564.0, -5084.4), (3577.4, -5056.6),
    (3584.3, -5059.1), (3594.6, -5054.2), (3587.6, -5037.8), (3584.8, -5035.5), (3580.0, -5016.7), (3578.5, -5016.1), (3573.5, -4992.4), (3579.9, -4970.6),
    (3582.1, -4967.6), (3588.0, -4968.2), (3587.4, -4964.9), (3585.4, -4961.6), (3582.4, -4959.8), (3580.6, -4953.8), (3576.4, -4943.2), (3579.2, -4934.4),
    (3568.2, -4933.5), (3566.5, -4935.4), (3559.9, -4931.2), (3553.5, -4931.5), (3552.7, -4933.2), (3551.7, -4937.2), (3554.2, -4938.7), (3554.7, -4940.9),
    (3543.6, -4956.8), (3538.1, -4960.9), (3540.6, -4963.9), (3539.7, -4965.0), (3540.1, -4967.6), (3534.5, -4972.8), (3535.4, -4979.7), (3518.2, -5000.1),
    (3531.0, -5011.2), (3514.6, -5032.1), (3494.8, -5042.9), (3476.1, -5048.1), (3437.7, -5057.6), (3426.9, -5052.1), (3423.6, -5052.1), (3418.9, -5051.0),
    (3413.3, -5045.0), (3408.1, -5040.7), (3399.5, -5087.2), (3384.1, -5105.7), (3379.7, -5102.2), (3373.3, -5102.1), (3372.3, -5109.6), (3377.0, -5116.9),
    (3367.8, -5143.0), (3363.1, -5150.6), (3346.9, -5162.7), (3328.5, -5166.8), (3319.6, -5171.9), (3310.7, -5171.1),
)
UPPER_WARD = (
    (3573.5, -4992.4), (3579.9, -4970.6), (3582.1, -4967.6), (3588.0, -4968.2), (3587.4, -4964.9), (3585.4, -4961.6), (3582.4, -4959.8), (3580.6, -4953.8),
    (3576.4, -4943.2), (3579.2, -4934.4), (3568.2, -4933.5), (3566.5, -4935.4), (3559.9, -4931.2), (3553.5, -4931.5), (3552.7, -4933.2), (3551.7, -4937.2),
    (3554.2, -4938.7), (3554.7, -4940.9), (3543.6, -4956.8), (3538.1, -4960.9), (3540.6, -4963.9), (3539.7, -4965.0), (3540.1, -4967.6), (3534.5, -4972.8),
    (3535.4, -4979.7), (3538.3, -4981.3), (3537.5, -4984.5), (3546.3, -4995.1), (3551.3, -4991.9), (3553.7, -4992.1), (3555.5, -4994.0), (3562.6, -4996.0),
    (3562.7, -4997.3), (3566.7, -4996.7), (3567.0, -4992.1),
)
PARADE = (
    (3492.0, -5059.7), (3536.9, -5071.7), (3546.1, -5073.8), (3548.3, -5079.5), (3551.9, -5078.8), (3554.4, -5076.2), (3552.6, -5072.3), (3557.6, -5063.3),
    (3569.7, -5041.3), (3569.8, -5036.9), (3569.9, -5032.6), (3565.1, -5009.8), (3560.4, -5009.3), (3546.9, -5012.2), (3546.8, -5016.3), (3545.0, -5023.7),
    (3524.1, -5060.8), (3514.6, -5055.5), (3511.3, -5052.3), (3505.9, -5056.2), (3501.9, -5050.6), (3498.1, -5050.3), (3492.9, -5058.3),
)
