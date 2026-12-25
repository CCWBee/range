"""The low concrete round the watch towers and St Ouen's two drums. The town had drawn each as a house of two storeys."""
from landmarks.kit import Site
from landmarks.sites._west import CONCRETE

SIDE = 'west'
PITS = {'Noirmont bunkers': [237392321, 237392621, 279663435], 'La Corbière bunkers': [444181440]}
GROUPS = {
    'Noirmont bunkers': [205517846, 237392328, 258325258, 258325260, 258325261, 237392332],
    'Kempt bunkers': [257001354, 257001356, 257001957, 168979735, 296450332],
    'Lewis bunkers': [499951934, 499951935, 499951936, 499953802, 499953807, 257002699, 257002859],
    'La Corbière bunkers': [258204789, 492426815, 258204790, 462170864, 179749030],
}


def build():
    made = []
    for name, ids in GROUPS.items():
        s = Site(name, ids, near=700, middle=2600, far=6000)
        for i in ids:
            o = s.outline(i, 1.3)
            g = [s.land(*p) for p in o]
            # A roof a man could step on to from the hill behind, with no more than a storey showing below it.
            low = min(a for a, _ in g)
            s.prism(CONCRETE, o, low - 1, min(max(b for _, b in g) + .8, low + 3.2))
            s.clear(s.outline(i), 1.5)
        # An open gun pit is a hole in the turf: the house that stood on it goes, and nothing takes its place.
        for i in PITS.get(name, ()):
            s.clear(s.outline(i), 1.5)
        s.sources += ['OpenStreetMap: outlines, by the ids in the module']
        s.estimates += ['Roofs .8 m above the highest ground beside them, and at most 3.2 m above the lowest']
        made.append(s)
    return made
