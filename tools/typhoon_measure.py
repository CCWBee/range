"""Work out where points of a Typhoon are from where they appear in photographs.

    python tools/typhoon_measure.py

Eight photographs of the aircraft in flight, by eight different cameras. The numbers are pixel positions of
points a person can find in several of them (the nose, the fin tip, a wingtip pod's ends), read off by eye.
The script solves for the cameras and the points together, held to the published length and span and to the
aircraft being the same on both sides, and prints the points in metres with the error left in each picture.
The photographs are not kept here; docs/notes/typhoon-sources.md lists them. The section tables in
typhoon_model.py were read off the same pictures through the cameras this finds.

Level is an assumption: the solver takes the wingtip pod to lie parallel to the body's axis. PARKED tests it. In a
photograph of an aircraft standing on flat ground, the solved points give the camera, the camera gives the places
where the tyres meet the ground, and the ground's slope against the body axis comes out.

CANOPY holds the top of the glass in four more photographs, taken from the side. Each is measured on its own: how high
the crown stands over the straight line from the front of the glass to its rear, as a share of that line, which needs
no scale and hardly depends on the lens or on a few degrees of yaw. The model's is printed beside them.
"""
import numpy as np
from scipy.optimize import least_squares
from scipy.interpolate import PchipInterpolator
from scipy.spatial.transform import Rotation

LENGTH, POD_X = 15.96, 5.30      # published length; half the published span less a pod's radius
# A name ending in R or L is one of a mirrored pair. Size is the picture's, in pixels.
PHOTOS = {
    'Typhoon MOD 45151100': dict(size=(1920, 1275), seen_from=((1, 0.35, 0), (0, 1, 0)), picks={
        'nose': (1655, 580), 'finTE': (232, 500), 'rod': (354, 731), 'rudB': (398, 719), 'nozR': (386, 795), 'podR_R': (497, 913),
        'podF_R': (730, 888), 'wTEr_R': (541, 818), 'wTEt_R': (543, 893), 'wLEt_R': (700, 881), 'arch': (1338, 512), 'wsF': (1460, 549),
        'canR': (1122, 562), 'cTT_R': (1327, 684), 'cTL_R': (1365, 682), 'cRL_R': (1462, 617), 'cRT_R': (1338, 632), 'inS_R': (1262, 727),
        'inT_R': (1257, 687), 'slat_R': (1075, 756), 'stF_R': (1279, 630), 'stB_R': (1186, 660), 'scoop': (685, 642), 'finL': (345, 505),
        'spl_R': (1310, 666),
    }),
    'Royal Air Force Eurofighter Typhoon FGR4 MOD 45160576': dict(size=(1920, 1265), seen_from=((0.3, 1, 0), (-1, 0, 0)), picks={
        'nose': (1685, 357), 'finTE': (232, 906), 'rod': (343, 767), 'rudB': (385, 752), 'nozL': (361, 690), 'podF_L': (540, 174),
        'podR_L': (330, 239), 'wTEt_L': (373, 240), 'wLEt_L': (487, 203), 'split_L': (432, 405), 'wTEr_L': (490, 570), 'podF_R': (908, 1054),
        'podR_R': (697, 1121), 'wTEt_R': (733, 1096), 'wLEt_R': (843, 1060), 'wTEr_R': (580, 777), 'cTT_L': (1255, 298), 'cTL_L': (1293, 288),
        'cRL_L': (1456, 380), 'cRT_L': (1325, 403), 'cTT_R': (1383, 609), 'cTL_R': (1421, 599), 'wsF': (1476, 445), 'canR': (1131, 550),
        'stF_L': (1258, 422), 'stB_L': (1172, 440), 'lex_L': (1138, 418), 'finL': (335, 866), 'spl_L': (1302, 398), 'scoop': (686, 680),
    }),
    'Typhoon Over the Falklands MOD 45157164': dict(size=(1920, 1395), seen_from=((0, -1, 0), (1, 0, 0)), picks={
        'nose': (1887, 826), 'finTE': (18, 459), 'rod': (182, 635), 'nozR': (250, 640), 'nozL': (225, 745), 'podF_R': (855, 128),
        'podR_R': (556, 88), 'wTEt_R': (611, 114), 'wLEt_R': (775, 136), 'split_R': (550, 350), 'wTEr_R': (485, 580), 'podF_L': (560, 1306),
        'podR_L': (290, 1278), 'wTEt_L': (345, 1273), 'wLEt_L': (500, 1285), 'split_L': (378, 1072), 'wTEr_L': (420, 862), 'cTT_R': (1507, 587),
        'cTL_R': (1559, 597), 'cRL_R': (1657, 754), 'cRT_R': (1500, 708), 'cTT_L': (1391, 986), 'cTL_L': (1440, 993), 'cRL_L': (1627, 857),
        'cRT_L': (1453, 854), 'slat_R': (1216, 588), 'lex_R': (1275, 667),
    }),
    'RAF Typhoon Over Lithuania MOD 45157538': dict(size=(1280, 841), seen_from=((-0.5, 0.7, -1), (0, 1, 0)), picks={
        'nose': (264, 741), 'finTE': (882, 37), 'rod': (833, 298), 'podF_L': (1172, 578), 'podR_L': (1243, 507), 'wTEt_L': (1208, 517),
        'wLEt_L': (1168, 550), 'split_L': (1035, 487), 'wTEr_L': (855, 455), 'podF_R': (232, 383), 'podR_R': (330, 314), 'wTEt_R': (313, 336),
        'wLEt_R': (272, 370), 'split_R': (487, 370), 'cTT_L': (620, 667), 'cTL_L': (605, 684), 'cRL_L': (419, 674), 'cRT_L': (503, 627),
        'cTL_R': (245, 599), 'cTT_R': (262, 591), 'cRL_R': (303, 644), 'arch': (413, 502), 'wsF': (368, 601), 'canR': (543, 470),
        'scoop': (708, 347), 'stF_L': (523, 592), 'stB_L': (578, 568), 'slat_L': (724, 638), 'lex_L': (592, 620), 'finL': (846, 78),
    }),
    "Eurofighter Typhoon FGR4 'ZJ926 - QO-Y' (20405237955)": dict(size=(1280, 853), seen_from=((-1, -0.2, -0.2), (0, 1, 0)), picks={
        'nose': (34, 332), 'finTE': (1256, 216), 'rod': (1156, 456), 'rudB': (1119, 445), 'nozL': (1103, 509), 'nozR': (1147, 515),
        'podF_L': (587, 468), 'podR_L': (768, 486), 'cTL_L': (240, 389), 'cTT_L': (278, 373), 'cRL_L': (181, 343), 'cRT_L': (227, 344),
        'arch': (293, 258), 'wsF': (205, 295), 'canR': (481, 299), 'nw': (395, 578), 'mw_L': (618, 605), 'mw_R': (797, 619), 'inT_L': (344, 402),
        'inS_L': (338, 452), 'scoop': (867, 375), 'spl_L': (300, 396), 'stF_L': (328, 353),
    }),
    'Typhoon Landing At RAF Coningsby MOD 45155053': dict(size=(1280, 837), seen_from=((0, 0, -1), (0, 1, 0)), picks={
        'nose': (628, 338), 'podF_R': (112, 458), 'podF_L': (1165, 468), 'cTL_R': (432, 387), 'cTL_L': (831, 390), 'nw': (630, 580),
        'mw_R': (427, 570), 'mw_L': (841, 573), 'arch': (632, 219), 'inT_R': (553, 392), 'inT_L': (716, 393), 'inS_R': (530, 465),
        'inS_L': (740, 468),
    }),
    'RAF Typhoon inflight': dict(size=(1280, 853), seen_from=((0, 0.5, -1), (0, 1, 0)), picks={
        'nose': (627, 748), 'podF_R': (75, 565), 'podR_R': (92, 497), 'podF_L': (1215, 540), 'podR_L': (1203, 487), 'wTEt_R': (104, 522),
        'wTEt_L': (1193, 502), 'split_R': (310, 521), 'split_L': (980, 507), 'cTT_R': (413, 671), 'cTL_R': (413, 685), 'cTT_L': (855, 662),
        'cTL_L': (855, 677), 'cRL_R': (568, 688), 'arch': (630, 512), 'scoop': (639, 402), 'slat_R': (422, 665), 'slat_L': (857, 657),
    }),
    'Typhoon - RIAT 2009 (3750242764)': dict(size=(1920, 1281), seen_from=((-0.3, 0.6, 1), (0, 1, 0)), picks={
        'nose': (313, 208), 'finTE': (1388, 440), 'rod': (1187, 847), 'podF_L': (77, 595), 'podR_L': (213, 690), 'split_L': (515, 770),
        'nozL': (1054, 930), 'nozR': (1205, 965), 'podF_R': (1708, 1000), 'podR_R': (1853, 1095), 'wTEt_R': (1810, 1075), 'split_R': (1505, 1013),
        'cTL_L': (222, 341), 'cTT_L': (245, 360), 'cRT_L': (425, 345), 'cRL_L': (375, 290), 'scoop': (985, 585), 'rudB': (1160, 818),
        'finL': (1305, 415),
    }),
}
# Not used by the solver: an aircraft parked with stores on, and where each tyre meets the ground.
PARKED = dict(size=(1280, 853), seen_from=((1, 0, .4), (0, 1, 0)), picks={
    'nose': (1252, 465), 'finTE': (28, 42), 'rod': (125, 462), 'rudB': (168, 447), 'arch': (1022, 318), 'wsF': (1122, 385), 'scoop': (466, 376),
}, tyres={'nw': (917, 771), 'mw_R': (840, 780), 'mw_L': (387, 772)})
START = {  # a rough first place for each point: right, up, aft
    'nose': (0, 0, -8.6), 'finTE': (0, 3.3, 7.4), 'rod': (0, 0.9, 7), 'rudB': (0, 1, 6.6), 'noz': (0.5, 0, 6.2), 'podR': (5.3, -0.4, 4.4),
    'podF': (5.3, -0.4, 1.6), 'wTEr': (1.3, -0.4, 4.6), 'wTEt': (5.1, -0.4, 4.4), 'wLEt': (5.1, -0.4, 2.6), 'arch': (0, 1.5, -5),
    'wsF': (0, 0.9, -6.3), 'canR': (0, 1.2, -2.5), 'cTT': (2.1, -0.2, -4.6), 'cTL': (2.1, -0.2, -5.1), 'cRL': (0.6, 0, -6.5),
    'cRT': (0.6, 0, -4.6), 'inS': (1.1, -1, -4), 'inT': (0.9, -0.5, -4), 'slat': (2, -0.3, -1.6), 'stF': (0.8, 0.4, -4.6),
    'stB': (0.9, 0.3, -3.6), 'scoop': (0, 1.4, 2.9), 'finL': (0, 3.2, 6.2), 'spl': (0.8, -0.4, -4.6), 'split': (3, -0.4, 4.5),
    'lex': (1.2, -0.3, -2.4), 'nw': (0, -1.6, -3.6), 'mw': (2, -1.5, 1.2),
}
CENTRAL = {'nose', 'finTE', 'rod', 'rudB', 'arch', 'wsF', 'canR', 'scoop', 'finL', 'nw'}
SHIFT = np.array([0, 1.0, .10])      # from the solver's origin to the one the model's tables use


CANOPY = {  # front of the glass, its rear end, and points along the top between them
    'Eurofighter Typhoon FGR4, ZJ935 DJ (49596902127)': ((244, 357), (516, 341), [(340, 319), (365, 315), (385, 314.5), (402, 315), (440, 322)]),
    'Aircraft 30+58 (8664531475)': ((205, 347.5), (456, 331), [(291, 310), (340, 305), (365, 306.5), (390, 312.5)]),
    'Typhoon 07 (3757079469)': ((312, 396), (490, 367.5), [(364, 365), (417.5, 355)]),
    'Typhoon, RIAT 2009 (3749452851)': ((1029, 375), (807, 339), [(964, 335), (915, 320.5)]),
}


def crown(front, rear, points):
    """How far back the crown is, and how high, over the length of the line from front to rear. The top is flat and
    the picks are few, so a smooth curve is laid through them and the place is the middle of what lies within
    4 per cent of the highest."""
    a, d = np.array(front, float), np.subtract(rear, front).astype(float)
    v, size = np.vstack([front, points, rear]) - a, d @ d
    along, high = v @ d / size, np.abs(v[:, 0] * d[1] - v[:, 1] * d[0]) / size
    order = np.argsort(along)
    t = np.linspace(0, 1, 2001)
    h = PchipInterpolator(along[order], high[order])(t)
    flat = t[h > h.max() * .96]
    return (flat[0] + flat[-1]) / 2, h.max()


def canopy():
    import typhoon_model as model
    rows = {name: crown(*row) for name, row in CANOPY.items()}
    z = np.linspace(model.CANOPY_TOP[0][0], model.CANOPY_TOP[-1][0], 200)
    top = model.TOP_Y(z + model.AFT)
    rows['the model'] = crown((z[0], top[0]), (z[-1], top[-1]), np.column_stack([z, top])[1:-1])
    for name, (back, high) in rows.items():
        print(f'canopy, {name}: crown {high:.3f} high, {back:.2f} of the way back')


def split(name):
    if name in CENTRAL:
        return name, 1
    return (name[:-2] if name[-2] == '_' else name[:-1]), (1 if name[-1] == 'R' else -1)


def ground_slope(p, index):
    """Degrees by which the ground under the parked aircraft climbs towards the nose, against the body axis."""
    w, h = PARKED['size']
    x = np.array([p[index[split(k)[0]]] * [split(k)[1], 1, 1] for k in PARKED['picks']])
    uv = np.array(list(PARKED['picks'].values()), float)
    d, up = (np.array(v, float) for v in PARKED['seen_from'])
    f = -d / np.linalg.norm(d)
    r = np.cross(f, up)
    r /= np.linalg.norm(r)
    seen = lambda q: Rotation.from_rotvec(q[:3]).apply(x) + q[3:6]
    project = lambda q: np.exp(q[6]) * w * seen(q)[:, :2] / seen(q)[:, 2:] + [w / 2, h / 2]
    fits = [least_squares(lambda q: np.r_[(project(q) - uv).ravel(), (q[6] - .6) * 3], np.r_[Rotation.from_matrix(np.array([r, np.cross(f, r), f])).as_rotvec(), 0, 0, far, np.log(far / 16)],
                          loss='soft_l1', f_scale=4, max_nfev=500, bounds=([-9] * 3 + [-50, -50, 5, -1], [9] * 3 + [50, 50, 400, 3.5])) for far in (12, 25, 60)]
    q = min(fits, key=lambda g: g.cost).x
    turn = Rotation.from_rotvec(q[:3]).as_matrix()
    eye = -turn.T @ q[3:6]
    foot = {}
    for name, (u, v) in PARKED['tyres'].items():
        ray = turn.T @ np.array([(u - w / 2) / (np.exp(q[6]) * w), (v - h / 2) / (np.exp(q[6]) * w), 1])
        point, side = split(name)
        foot[name] = eye + ray * (p[index[point]][0] * side - eye[0]) / ray[0]
    mains = (foot['mw_R'] + foot['mw_L']) / 2
    left = np.sqrt(((project(q) - uv) ** 2).sum(1).mean())
    return np.degrees(np.arctan2(foot['nw'][1] - mains[1], mains[2] - foot['nw'][2])), left


def main():
    names = list(START)
    index = {n: i for i, n in enumerate(names)}
    first = np.array([START[n] for n in names], float)
    seen = {c: [(index[split(k)[0]], split(k)[1], np.array(v, float)) for k, v in p['picks'].items()] for c, p in PHOTOS.items()}

    def project(camera, x, c):
        w, h = PHOTOS[c]['size']
        y = Rotation.from_rotvec(camera[:3]).apply(x) + camera[3:6]
        return np.exp(camera[6]) * w * y[:, :2] / y[:, 2:] + [w / 2, h / 2]

    def points(p, c):
        x = p[[o[0] for o in seen[c]]].copy()
        x[:, 0] *= [o[1] for o in seen[c]]
        return x

    cameras = []
    for c, photo in PHOTOS.items():
        d, up = (np.array(v, float) for v in photo['seen_from'])
        f = -d / np.linalg.norm(d)
        r = np.cross(f, up)
        r /= np.linalg.norm(r)
        axes = np.array([r, np.cross(f, r), f])
        x, uv, best = points(first, c), np.array([o[2] for o in seen[c]]), None
        for a in np.linspace(0, 2 * np.pi, 8, endpoint=False):
            roll = np.array([[np.cos(a), -np.sin(a), 0], [np.sin(a), np.cos(a), 0], [0, 0, 1]])
            start = np.r_[Rotation.from_matrix(roll @ axes).as_rotvec(), 0, 0, 60, np.log(3.)]
            got = least_squares(lambda q: (project(q, x, c) - uv).ravel() / photo['size'][0] * 1000, start, loss='soft_l1', f_scale=10, max_nfev=200,
                                bounds=([-np.inf] * 5 + [8, np.log(.8)], [np.inf] * 5 + [600, np.log(15)]))
            best = got if best is None or got.cost < best.cost else best
        cameras.append(best.x)
    cameras = np.array(cameras)
    centre = np.array([n in CENTRAL for n in names])
    at = lambda p, n: p[index[n]]

    def error(v):
        q, p = v[:cameras.size].reshape(cameras.shape), v[cameras.size:].reshape(first.shape)
        out = [((project(q[i], points(p, c), c) - np.array([o[2] for o in seen[c]])) / PHOTOS[c]['size'][0] * 512).ravel() for i, c in enumerate(PHOTOS)]
        out.append(p[centre, 0] * 1e3)
        out.append([(at(p, 'finTE')[2] - at(p, 'nose')[2] - LENGTH) * 300, (at(p, 'podF')[0] - POD_X) * 100, (at(p, 'podR')[0] - POD_X) * 100,
                    (at(p, 'nose')[2] + 8.58) * 1000, at(p, 'nose')[1] * 300, (at(p, 'podF')[1] - at(p, 'podR')[1]) * 300])
        out += [((p - first) * .05).ravel(), (q[:, 6] - 1.2) * .3]
        return np.concatenate([np.ravel(o) for o in out])

    v = least_squares(error, np.r_[cameras.ravel(), first.ravel()], loss='soft_l1', f_scale=2, max_nfev=400).x
    cameras, p = v[:cameras.size].reshape(cameras.shape), v[cameras.size:].reshape(first.shape)
    for n, q in zip(names, p + SHIFT):
        print('%-6s right %6.2f  up %6.2f  aft %6.2f' % (n, *q))
    for i, c in enumerate(PHOTOS):
        e = np.linalg.norm(project(cameras[i], points(p, c), c) - np.array([o[2] for o in seen[c]]), axis=1)
        print(f'{c}: {np.sqrt((e ** 2).mean()):.1f} pixels left over')
    slope, left = ground_slope(p, index)
    print(f'parked aircraft: the ground climbs {slope:.1f} degrees towards the nose against the body axis ({left:.1f} pixels left over)')
    canopy()


if __name__ == '__main__':
    main()
