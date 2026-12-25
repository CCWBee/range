"""The round towers behind the south coast's beaches: First Tower, Beaumont, St Brelade's and Ouaisne."""
from landmarks.kit import FAR, MOST, Site
from landmarks.sites._west import DRESSED, GREY, PINK, TAN, at, loops, unit
from landmarks.towers import round_tower

SIDE = 'west'
HEIGHT = 11.4
# name, map id, radius at the foot as drawn, the way it looks to the sea, stone, whether it is a painted seamark
TOWERS = [('First Tower', 177653887, 3.75, 20., GREY, False), ('Beaumont Tower', 177652405, 4.5, 15., PINK, False),
          ("St Brelade's Tower", 177647500, 4.4, 40., TAN, False), ('Ouaisné Tower', 177647664, 4.05, 55., PINK, True)]


def build():
    made = []
    for name, i, foot, sea, stone, painted in TOWERS:
        s = Site(name, i)
        o, head = s.outline(i), foot * .88
        base = max(s.land(*p)[1] for p in o)
        low = s.foot(o)
        bands = [(.27, .48, 'red'), (.48, .645, 'white'), (.645, .82, 'red'), (.82, .995, 'white')] if painted else []
        # With bands given the generator paints its boxes alone; the seamark reaches further round than its own.
        buried = ((-1.3, -1.2, 'white'),) if painted else ()
        with s.only(MOST):
            round_tower(s, (0, 0), base, HEIGHT, foot, head, low, sea, 4, stone, 'white' if painted else None, buried, None, 1.9, (), 22)
            s.pane('dark', at((0, 0), sea + 180, foot * .96, base + 3.6), unit(sea + 180), (1.05, 2.), .07)
            if painted:
                for a, b, c in bands:
                    r = lambda k: foot + (head - foot) * k + .05
                    s.revolve(c, (0, 0), [(r(a), base + a * HEIGHT), (r(b), base + b * HEIGHT)], 14, sea - 84, 168, cap=False)
        with s.only(FAR):
            s.revolve(stone, (0, 0), [(foot, low), (head, base + HEIGHT - 2), (head + .55, base + HEIGHT - 1.6), (head + .55, base + HEIGHT)], 10)
            for a, b, c in bands:
                r = lambda k: foot + (head - foot) * k + (.75 if a > .8 else .28)
                s.revolve(c, (0, 0), [(r(a), base + a * HEIGHT), (r(b), base + b * HEIGHT)], 5, sea - 80, 160, cap=False)
        loops(s, (0, 0), base, HEIGHT, foot, head, (.44, .70), 12, sea)
        s.clear(o, 1)
        s.leave_bare(0, 0, 8)
        s.sources += [f'OpenStreetMap way {i}: how wide', 'Photographs on Wikimedia Commons, looked at only' if name != 'First Tower' else "The same pattern as the other towers; no photograph of this one was found"]
        s.estimates += ['11.4 m high']
        made.append(s)
    return made
