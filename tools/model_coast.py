"""Put the shapes of coast_models.py, castle_models.py and fleet_models.py into the blend, and export the library.

    blender -b assets/RANGE.blend -P tools/model_coast.py

Replaces Fort Henry, Elizabeth Castle, St Aubin's Fort and the St Ouen's sea wall, adds Noirmont and the island's other fortifications,
takes the houses that stood on those footprints out of the settlement, applies the repairs in
fleet_models.REPAIRS and retires the assets nothing places. Everything replaced goes to an unlinked
archive collection, and a copy of the blend is left in _archive/ first. Safe to run again: each run
starts by archiving what the last one built.
"""
import datetime
import json
import shutil
import sys
from pathlib import Path

import bpy
from mathutils import Vector

ROOT = Path(bpy.data.filepath).resolve().parent.parent
sys.path.insert(0, str(ROOT / 'tools'))
sys.dont_write_bytecode = True
import castle_models  # noqa: E402
import coast_models  # noqa: E402
import fleet_models  # noqa: E402

stamp = datetime.datetime.now().strftime('%Y%m%d-%H%M%S')
(ROOT / '_archive').mkdir(exist_ok=True)
shutil.copy2(ROOT / 'assets/RANGE.blend', ROOT / f'_archive/RANGE-before-coast-{stamp}.blend')
scene = bpy.data.scenes['RANGE']
if bpy.context.window:
    bpy.context.window.scene = scene
archive = bpy.data.collections.new(f'archive_coast_{stamp}')
archive.use_fake_user = True


def shelve(o):
    for c in list(o.users_collection):
        c.objects.unlink(o)
    archive.objects.link(o)


def collection(name):
    c = bpy.data.collections.get(name)
    if c is None or c.name not in scene.collection.children:
        c = bpy.data.collections.new(name)
        scene.collection.children.link(c)
        assert c.name == name, f'{name} is taken by an archived collection'
    return c


def build(target, pieces, group):
    """One object a piece, wound as authored. Pieces of one name and material are joined, so a wall of
    ninety lengths is not ninety objects."""
    joined = {}
    for p in pieces:
        joined.setdefault((p['name'], p['material'], p['smooth']), []).append(p)
    for (name, material, smooth), group_ in joined.items():
        vertices, faces = [], []
        for p in group_:
            base = len(vertices)
            vertices += p['vertices']
            faces += [tuple(i + base for i in f) for f in p['faces']]
        mesh = bpy.data.meshes.new(name)
        mesh.from_pydata(vertices, [], faces)
        assert not mesh.validate(), f'{name} had faces Blender would not keep'
        mesh.materials.append(bpy.data.materials[material])
        for polygon in mesh.polygons:
            polygon.use_smooth = smooth and len(polygon.vertices) <= 4
        o = bpy.data.objects.new(name, mesh)
        o['tint'] = [1, 1, 1]
        o['source'] = group
        target.objects.link(o)


def replace(name, pieces, source):
    c = collection(name)
    for o in list(c.objects):
        shelve(o)
    build(c, pieces, source)


noirmont, there = coast_models.noirmont()
wall, report = coast_models.st_ouen_wall()
forts, elsewhere = coast_models.fortifications()
replace('landmark_4', coast_models.fort_henry(), 'coast_models')
replace('landmark_7', noirmont, 'coast_models')
replace('landmark_1', castle_models.elizabeth_castle(), 'castle_models')
replace('landmark_0', castle_models.st_aubins_fort(), 'castle_models')

defences = collection('coastal_defences')
gone = 0
for o in list(defences.objects):
    middle = o.matrix_world @ (sum((Vector(v) for v in o.bound_box), Vector()) / 8)
    if o.get('source') == 'coast_models' or coast_models.is_st_ouen_wall(middle.x, middle.z):
        shelve(o)
        gone += 1
build(defences, list(wall) + list(forts), 'coast_models')
print('sea wall and fortifications:', gone, 'old objects shelved')
for r in report:
    print('  ', r)

mapped = coast_models.features()
footprints = [mapped[i]['points'] for i in there + elsewhere + list(coast_models.CASTLE_BUILDINGS)]
removed = 0
for c in list(scene.collection.children):
    if 'settlement_' not in c.name or c.name.startswith('archive_'):
        continue
    for o in list(c.objects):
        mesh = o.data
        faces = [tuple(p.vertices) for p in mesh.polygons]
        vertices = [tuple(o.matrix_world @ v.co) for v in mesh.vertices]
        out = set(coast_models.houses_on(vertices, faces, footprints, weld=False))
        if not out:
            continue
        removed += len(out)
        keep = [k for k in range(len(faces)) if k not in out]
        used = sorted({i for k in keep for i in faces[k]})
        new = {i: n for n, i in enumerate(used)}
        fresh = bpy.data.meshes.new(mesh.name)
        fresh.from_pydata([mesh.vertices[i].co for i in used], [], [tuple(new[i] for i in faces[k]) for k in keep])
        for m in mesh.materials:
            fresh.materials.append(m)
        for polygon, k in zip(fresh.polygons, keep):
            polygon.material_index = mesh.polygons[k].material_index
        old = o.copy()
        archive.objects.link(old)          # keeps the mesh the houses were in
        o.data = fresh
print('house faces removed from the settlement:', removed)

for name, pieces in fleet_models.assets().items():
    replace(name, pieces, 'fleet_models')
for name, repair in fleet_models.REPAIRS.items():
    c = bpy.data.collections[name]
    if c.get('repaired'):
        continue
    dropped = 0
    for o in list(c.objects):
        if o.type == 'MESH' and any(o.name == d or o.name.startswith(d + '.') for d in repair.get('drop', ())):
            shelve(o)
            dropped += 1
    assert dropped or not repair.get('drop'), f'{name}: nothing called {repair.get("drop")}'
    for o in c.objects:
        if repair.get('move') or (repair.get('move_hinge') and o.type == 'EMPTY'):
            o.location = o.location + Vector(repair.get('move') or repair['move_hinge'])
        if repair.get('face_up') and o.name.startswith(repair['face_up']):
            for p in o.data.polygons:
                if p.normal.y < 0:
                    p.flip()
            o.data.update()
    if repair.get('add'):
        build(c, repair['add'](), 'fleet_models')
    c['repaired'] = True
    print('repaired', name, 'dropped', dropped)
for name in fleet_models.RETIRED:
    c = bpy.data.collections.get(name)
    if c and c.name in scene.collection.children:
        scene.collection.children.unlink(c)
        c.name = 'archive_' + name
        c.use_fake_user = True

bpy.context.view_layer.update()      # the repairs above moved parts and hinges
for name in fleet_models.PAINTED:
    c = bpy.data.collections[name]
    pivot = next((o for o in c.objects if o.type == 'EMPTY' and 'axis' in o), None)
    hinge = pivot and (tuple(pivot.location), tuple(pivot['axis']), pivot['range'][0])
    for o in c.objects:
        if o.type != 'MESH':
            continue
        mesh = o.data
        mesh.materials.clear()
        mesh.materials.append(bpy.data.materials['raf_airframe'])
        layer = mesh.uv_layers.active or mesh.uv_layers.new(name='skin')
        turned = o.matrix_world.to_3x3().inverted().transposed()
        for polygon in mesh.polygons:
            polygon.material_index = 0
            normal = (turned @ polygon.normal).normalized()
            for k in polygon.loop_indices:
                corner = o.matrix_world @ mesh.vertices[mesh.loops[k].vertex_index].co
                layer.data[k].uv = fleet_models.skin_uv(name, tuple(corner), tuple(normal), hinge)
        o['preserve_uv'] = True
        o['tint'] = [1, 1, 1]
    print('painted', name, len(c.objects))

bpy.context.view_layer.update()
bpy.context.preferences.filepaths.save_version = 0
bpy.ops.wm.save_as_mainfile(filepath=str(ROOT / 'assets/RANGE.blend'))
exec(compile((ROOT / 'tools/export_meshes.py').read_text(encoding='utf-8'), 'export_meshes.py', 'exec'))
print('COAST MODELS EXPORTED', json.dumps({'triangles': sum(p['indexCount'] for ps in manifest['assets'].values() for p in ps) // 3}))
