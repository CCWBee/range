"""Geometry primitives for the model scripts, free of Blender so a shape can be drawn before it is built.

A piece is {name, material, vertices, faces, smooth}, wound so that every face looks outwards. The
Blender helpers in model_range.py recalculate normals instead, which has no right answer for an open
surface: a roof with nothing under it came out facing down, and the page does not draw a back face.
World and body frames are the ones the meshes are authored in: +Y up, -Z forward.
"""
import math

import numpy as np


class Pieces(list):
    """The pieces of one asset, added in place."""

    def add(self, name, material, vertices, faces, smooth=False):
        self.append(dict(name=name, material=material, vertices=[tuple(map(float, v)) for v in vertices],
                         faces=[tuple(f) for f in faces], smooth=smooth))
        return self[-1]

    def box(self, name, material, centre, size, yaw=0.0, top=1.0):
        """A box of full `size`, turned about the vertical; `top` scales the upper face in plan."""
        sx, sy, sz = (s / 2 for s in size)
        c, s = math.cos(yaw), math.sin(yaw)
        vertices = []
        for y, k in ((-sy, 1.0), (sy, top)):
            for x, z in ((-sx, -sz), (sx, -sz), (sx, sz), (-sx, sz)):
                x, z = x * k, z * k
                vertices.append((centre[0] + x * c + z * s, centre[1] + y, centre[2] - x * s + z * c))
        return self.add(name, material, vertices, [(0, 1, 2, 3), (7, 6, 5, 4), (0, 4, 5, 1), (1, 5, 6, 2), (2, 6, 7, 3), (3, 7, 4, 0)])

    def prism(self, name, material, outline, bottom, top, inset=0.0, lid=True, floor=False):
        """An extruded plan outline [(x, z)...]; `inset` draws the top in, for a batter."""
        p = clockwise(outline)
        n = len(p)
        # Drawing in a hollow outline can turn a narrow spur inside out, so only a convex one is battered.
        q = offset_loop(p, -inset) if inset and convex(p) else p
        vertices = [(x, bottom, z) for x, z in p] + [(x, top, z) for x, z in q]
        faces = [(i, i + n, (i + 1) % n + n, (i + 1) % n) for i in range(n)]
        if lid:
            faces += [tuple(n + k for k in f) for f in triangulate(q)]
        if floor:
            faces += [tuple(reversed(f)) for f in triangulate(p)]
        return self.add(name, material, vertices, faces)

    def ring(self, name, material, outline, inner, bottom, top, floor):
        """A walled enclosure: outer face, top, and inner face down to `floor`, with the floor itself."""
        p, q = clockwise(outline), clockwise(inner)
        n = len(p)
        assert len(q) == n
        vertices = ([(x, bottom, z) for x, z in p] + [(x, top, z) for x, z in p]
                    + [(x, top, z) for x, z in q] + [(x, floor, z) for x, z in q])
        faces = [(a * n + i, (a + 1) * n + i, (a + 1) * n + (i + 1) % n, a * n + (i + 1) % n) for a in range(3) for i in range(n)]
        faces += [tuple(3 * n + k for k in f) for f in triangulate(q)]
        return self.add(name, material, vertices, faces)

    def revolve(self, name, material, centre, profile, sides=24, smooth=True, cap_top=True, cap_bottom=False, start=0.0, sweep=math.tau):
        """A surface of revolution about the vertical; profile is [(radius, height)...] from the bottom up."""
        whole = abs(sweep - math.tau) < 1e-9
        count = sides if whole else sides + 1
        cx, cy, cz = centre
        vertices, faces = [], []
        for r, y in profile:
            vertices += [(cx + r * math.cos(start + sweep * i / sides), cy + y, cz + r * math.sin(start + sweep * i / sides)) for i in range(count)]
        for k in range(len(profile) - 1):
            for i in range(sides):
                a, b = k * count + i, k * count + (i + 1) % count
                faces.append((a, a + count, b + count, b))
        if cap_top:
            faces.append(tuple(reversed([(len(profile) - 1) * count + i for i in range(count)])))
        if cap_bottom:
            faces.append(tuple(range(count)))
        return self.add(name, material, vertices, faces, smooth)

    def rod(self, name, material, a, b, radius, sides=8, end=None, smooth=True, caps=True):
        """A round bar from a to b, tapering to radius `end`."""
        a, b = np.array(a, float), np.array(b, float)
        t = (b - a) / np.linalg.norm(b - a)
        u = np.cross(t, [0, 1, 0] if abs(t[1]) < .9 else [1, 0, 0])
        u /= np.linalg.norm(u)
        v = np.cross(t, u)
        vertices = []
        for p, r in ((a, radius), (b, radius if end is None else end)):
            vertices += [p + r * (u * math.cos(k * math.tau / sides) + v * math.sin(k * math.tau / sides)) for k in range(sides)]
        faces = [(i, (i + 1) % sides, (i + 1) % sides + sides, i + sides) for i in range(sides)]
        if caps:
            faces += [tuple(reversed(range(sides))), tuple(range(sides, 2 * sides))]
        return self.add(name, material, vertices, faces, smooth)

    def loft(self, name, material, rings, smooth=True, caps=True):
        """Rings of equal length, each running anticlockwise as seen from ahead of the last ring back
        along the run, joined into a closed skin; the winding is settled by the enclosed volume."""
        n = len(rings[0])
        vertices = [p for ring in rings for p in ring]
        faces = [(k * n + i, k * n + (i + 1) % n, (k + 1) * n + (i + 1) % n, (k + 1) * n + i)
                 for k in range(len(rings) - 1) for i in range(n)]
        if caps:
            faces += [tuple(reversed(range(n))), tuple((len(rings) - 1) * n + i for i in range(n))]
        if volume(vertices, faces) < 0:
            faces = [tuple(reversed(f)) for f in faces]
        return self.add(name, material, vertices, faces, smooth)

    def body(self, name, material, sections, sides=20, x=0.0):
        """Elliptical sections (z, half width, half height, centre height) along the body axis."""
        return self.loft(name, material, [[(x + rx * math.cos(a), cy + ry * math.sin(a), z)
                                           for a in (i * math.tau / sides for i in range(sides))] for z, rx, ry, cy in sections])

    def ellipsoid(self, name, material, centre, radii, sides=16, rings=8):
        rows = [[(centre[0] + radii[0] * math.sin(t) * math.cos(a), centre[1] + radii[1] * math.sin(t) * math.sin(a),
                  centre[2] - radii[2] * math.cos(t)) for a in (i * math.tau / sides for i in range(sides))]
                for t in (max(.02, min(math.pi - .02, math.pi * k / rings)) for k in range(rings + 1))]
        return self.loft(name, material, rows)

    def plate(self, name, material, outline, direction, thickness):
        """A flat plate: outline points in space, thickened evenly along `direction` to both sides."""
        d = np.array(direction, float)
        d *= thickness / 2 / np.linalg.norm(d)
        return self.loft(name, material, [[tuple(np.array(p) - d) for p in outline], [tuple(np.array(p) + d) for p in outline]], smooth=False)

    def strip(self, name, material, near, far, smooth=False):
        """Quads between two equal-length lines. They face up where `far` lies clockwise() inward of
        `near`, and outward where `far` lies above it."""
        n = len(near)
        faces = [(i, n + i, n + i + 1, i + 1) for i in range(n - 1)]
        return self.add(name, material, list(near) + list(far), faces, smooth)


def area(p):
    return sum(p[i][0] * p[(i + 1) % len(p)][1] - p[(i + 1) % len(p)][0] * p[i][1] for i in range(len(p))) / 2


def clockwise(outline):
    """The outline without a repeated last point, ordered with x cross z area positive."""
    p = [tuple(v) for v in outline]
    if math.dist(p[0], p[-1]) < 1e-6:
        p = p[:-1]
    return p if area(p) > 0 else p[::-1]


def convex(p):
    n = len(p)
    return all((p[i][0] - p[i - 1][0]) * (p[(i + 1) % n][1] - p[i][1]) - (p[i][1] - p[i - 1][1]) * (p[(i + 1) % n][0] - p[i][0]) > -1e-3 for i in range(n))


def offset_loop(p, distance):
    """Every side of a closed plan outline moved out by `distance` (in, when negative)."""
    p = clockwise(p)
    out = []
    n = len(p)
    for i in range(n):
        a, b, c = np.array(p[i - 1]), np.array(p[i]), np.array(p[(i + 1) % n])
        u, v = (b - a) / np.linalg.norm(b - a), (c - b) / np.linalg.norm(c - b)
        nu, nv = np.array([u[1], -u[0]]), np.array([v[1], -v[0]])
        m = nu + nv
        out.append(tuple(b + m * distance / max(.35, 1 + nu @ nv)))
    return out


def triangulate(p):
    """Ear clipping of a simple plan outline ordered by clockwise(); triangles face up."""
    index = list(range(len(p)))
    out = []

    def cross(a, b, c):
        return (p[b][0] - p[a][0]) * (p[c][1] - p[a][1]) - (p[b][1] - p[a][1]) * (p[c][0] - p[a][0])

    def is_ear(index, k, touching):
        a, b, c = index[k - 1], index[k], index[(k + 1) % len(index)]
        least = 0 if touching else 1e-6
        return cross(a, b, c) > 1e-9 and not any(
            cross(a, b, q) >= least and cross(b, c, q) >= least and cross(c, a, q) >= least for q in index if q not in (a, b, c))
    while len(index) > 3:
        for touching in (True, False):         # outlines that touch themselves need the looser test
            ear = next((k for k in range(len(index)) if is_ear(index, k, touching)), None)
            if ear is not None:
                break
        if ear is not None:
            out.append((index[(ear + 1) % len(index)], index[ear], index[ear - 1]))
        index.pop(ear or 0)                    # with no ear left, drop a point rather than loop
    out.append((index[2], index[1], index[0]))
    return out


def fan(face):
    return [(face[0], face[i], face[i + 1]) for i in range(1, len(face) - 1)]


def volume(vertices, faces):
    v = np.array(vertices, float)
    v -= v.mean(0)
    return sum(float(np.dot(v[a], np.cross(v[b], v[c]))) for f in faces for a, b, c in fan(f)) / 6
