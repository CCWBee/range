"""Put the Wyvern of wyvern_models.py into the blend and export the library, or draw it without Blender.

    blender -b assets/RANGE.blend -P tools/model_wyvern.py      into the blend, then assets/library.*
    python tools/model_wyvern.py --preview out/preview/library.json     into a copy of the packed library
    python tools/model_wyvern.py --report                        triangles, sizes and mounts

In Blender every part becomes one collection, its hinge an empty as the Typhoon's are. What it replaces goes
to an unlinked archive collection, and a copy of the blend is left in _archive/ first. Safe to run again.
"""
import json
import sys
from pathlib import Path

import numpy as np

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
sys.dont_write_bytecode = True
import wyvern_models as wyvern  # noqa: E402

ROOT = HERE.parent


def packed(pieces, point):
    """Quantised parts, one a material, as the exporter and the packer make them."""
    from pack_library import quantise
    from shapes import fan
    groups = {}
    for piece in pieces:
        v = np.array(piece['vertices'], float)
        normals = np.zeros_like(v)
        flat = []
        for f in piece['faces']:
            n = np.zeros(3)
            for a, b, c in fan(f):
                n += np.cross(v[b] - v[a], v[c] - v[a])
            n = n / max(1e-12, np.linalg.norm(n))
            flat.append(n)
            k = len(f)
            for i in range(k):                     # weighted by the angle at the corner, as Blender does
                a, b = v[f[i - 1]] - v[f[i]], v[f[(i + 1) % k]] - v[f[i]]
                cos = a @ b / max(1e-12, np.linalg.norm(a) * np.linalg.norm(b))
                normals[f[i]] += n * np.arccos(np.clip(cos, -1, 1))
        g = groups.setdefault(piece['material'], dict(p=[], n=[], t=[], i=[], seen={}))
        uvs = piece.get('uv') or [tuple((0, 0) for _ in f) for f in piece['faces']]
        for f, uv, n in zip(piece['faces'], uvs, flat):
            for t in fan(range(len(f))):
                if np.linalg.norm(np.cross(v[f[t[1]]] - v[f[t[0]]], v[f[t[2]]] - v[f[t[0]]])) < 1e-10:
                    continue
                for k in t:
                    m = normals[f[k]] if piece['smooth'] else n
                    m = m / max(1e-12, np.linalg.norm(m))
                    key = (*np.round(v[f[k]], 4), *np.round(m, 3), *np.round(uv[k], 5))
                    if key not in g['seen']:
                        g['seen'][key] = len(g['p'])
                        g['p'].append(v[f[k]] - point)
                        g['n'].append(m)
                        g['t'].append(uv[k])
                    g['i'].append(g['seen'][key])
    return [quantise(dict(material=m, position=np.array(g['p']), normal=np.array(g['n']), uv=np.array(g['t']),
                          color=np.full((len(g['p']), 3), 255, np.uint8), index=np.array(g['i'], np.uint32))) for m, g in groups.items()]


def preview(target):
    from model_sheet import open_library
    from pack_library import write_v3
    library = open_library(ROOT / 'assets/library.json')
    assets, manifest = dict(library['assets']), library['manifest']
    for name in wyvern.RETIRED:
        assets.pop(name, None)
    manifest['materials'].update(wyvern.MATERIALS)
    for name, (pieces, hinge) in wyvern.assets().items():
        assets[name] = packed(pieces, np.array(hinge[0] if hinge else (0, 0, 0), float))
        if hinge:
            manifest['pivots'][name] = dict(point=list(map(float, hinge[0])), axis=list(map(float, hinge[1])), range=list(map(float, hinge[2])))
    out, binary = write_v3(assets, manifest['materials'], manifest['pivots'], manifest.get('blender', ''))
    target = Path(target)
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_text(json.dumps(out, separators=(',', ':')), encoding='utf-8')
    target.with_suffix('.bin').write_bytes(binary)
    report(assets)


def report(assets=None):
    total = 0
    everything = wyvern.assets()
    corners = []
    for name, (pieces, hinge) in everything.items():
        n = sum(len(f) - 2 for p in pieces for f in p['faces'])
        if name.startswith('wyvern'):
            total += n
            if 'leg' not in name and 'slider' not in name and 'wheel' not in name and 'prop' not in name:
                corners += [v for p in pieces for v in p['vertices']]
        print(f'{name:22} {n:6}')
    v = np.array(corners)
    print('airframe triangles', total)
    print('span', round(np.ptp(v[:, 0]), 3), 'body from', v[:, 2].min().round(3), 'to', v[:, 2].max().round(3), 'fin top', v[:, 1].max().round(3))
    print(json.dumps(wyvern.mounts()))


def into_blend():
    import datetime
    import shutil
    import bpy
    stamp = datetime.datetime.now().strftime('%Y%m%d-%H%M%S')
    (ROOT / '_archive').mkdir(exist_ok=True)
    shutil.copy2(ROOT / 'assets/RANGE.blend', ROOT / f'_archive/RANGE-before-wyvern-{stamp}.blend')
    scene = bpy.data.scenes['RANGE']
    if bpy.context.window:
        bpy.context.window.scene = scene
    archive = bpy.data.collections.new(f'archive_wyvern_{stamp}')
    archive.use_fake_user = True
    for name, d in wyvern.MATERIALS.items():
        m = bpy.data.materials.get(name) or bpy.data.materials.new(name)
        m.diffuse_color = (*d['colour'], 1)
        m['colour'], m['metallic'], m['roughness'] = d['colour'], d['metallic'], d['roughness']
        m['maps'] = json.dumps({k: v for k, v in d.items() if k not in ('colour', 'metallic', 'roughness')})

    def shelve(o):
        for c in list(o.users_collection):
            c.objects.unlink(o)
        archive.objects.link(o)
    for name in wyvern.RETIRED:
        c = bpy.data.collections.get(name)
        if c and c.name in scene.collection.children:
            scene.collection.children.unlink(c)
            c.name = 'archive_' + name
            c.use_fake_user = True
    for name, (pieces, hinge) in wyvern.assets().items():
        c = bpy.data.collections.get(name)
        if c is None or c.name not in scene.collection.children:
            c = bpy.data.collections.new(name)
            scene.collection.children.link(c)
            assert c.name == name, f'{name} is taken by an archived collection'
        for o in list(c.objects):
            shelve(o)
        joined = {}
        for p in pieces:
            joined.setdefault((p['name'], p['material'], p['smooth']), []).append(p)
        for (part, material, smooth), group in joined.items():
            vertices, faces, uv = [], [], []
            for p in group:
                base = len(vertices)
                vertices += p['vertices']
                faces += [tuple(i + base for i in f) for f in p['faces']]
                uv += p.get('uv') or [tuple((0, 0) for _ in f) for f in p['faces']]
            mesh = bpy.data.meshes.new(part)
            mesh.from_pydata(vertices, [], faces)
            layer = mesh.uv_layers.new(name='skin')
            for polygon, corners in zip(mesh.polygons, uv):
                polygon.use_smooth = smooth
                for k, t in zip(polygon.loop_indices, corners):
                    layer.data[k].uv = t
            assert not mesh.validate(), f'{name}: {part} had faces Blender would not keep'
            mesh.materials.append(bpy.data.materials[material])
            o = bpy.data.objects.new(part, mesh)
            o['tint'], o['source'], o['preserve_uv'] = [1, 1, 1], 'wyvern_models', True
            c.objects.link(o)
        if hinge:
            e = bpy.data.objects.new(name + '_pivot', None)
            e.location = hinge[0]
            e['axis'], e['range'] = list(map(float, hinge[1])), list(map(float, hinge[2]))
            c.objects.link(e)
    bpy.context.view_layer.update()
    bpy.context.preferences.filepaths.save_version = 0
    bpy.ops.wm.save_as_mainfile(filepath=str(ROOT / 'assets/RANGE.blend'))
    exec(compile((ROOT / 'tools/export_meshes.py').read_text(encoding='utf-8'), 'export_meshes.py', 'exec'), dict(__name__='export'))
    print('WYVERN EXPORTED')


if __name__ == '__main__':
    if '--preview' in sys.argv:
        preview(sys.argv[sys.argv.index('--preview') + 1])
    elif '--report' in sys.argv:
        report()
    else:
        into_blend()
