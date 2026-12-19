"""Сборка и независимое повторное открытие сцены Blender 5.2."""
from pathlib import Path
import hashlib
import json
import runpy
import struct
import sys

import bpy
from mathutils import Quaternion, Vector

ROOT = Path(__file__).resolve().parents[2]
GLB = ROOT / 'public/fleet/bus.glb'
OUTPUT = ROOT / '.cache/13/MAN.blend'
CUES = {
    'Wheels': (1, 2, None),
    'Steering': (1, 1, None),
    'Beacons': (62, 5, None),
    'EntryDoor': (116, 1, 286),
    'MiddleDoor': (355, 1, 537),
}
MARKERS = {
    1:'В движении', 62:'Маячки', 116:'Передняя дверь', 178:'Место водителя',
    235:'Рабочие места', 286:'Закрытие', 355:'Средняя дверь', 430:'Связь',
    475:'Переговорная', 510:'Экраны', 537:'Закрытие', 610:'Камера', 676:'Общий вид',
}
SHOTS = [
    (1, -49, 23, 6.8, 0, 0, 1.94),
    (40, -36, 18, 5.2, 0, 2, 2),
    (71, -24, 3.8, 4.1, 0, 6.6, 3.63),
    (116, -68, 6.15, 2.67, 1.2, 5.96, 1.56),
    (160, -86, 5.72, 2.14, 1.2, 5.96, 1.56),
    (171, -92, 1.2, 1.9, .88, 6.18, 1.89),
    (178, -157, 1.04, 2.08, -.49, 6.48, 1.66),
    (207, -156, 1.01, 2.04, -.49, 6.48, 1.66),
    (235, -117, .98, 2.56, -.77, 3.97, 2.36),
    (262, -114, .97, 2.55, -.77, 3.97, 2.36),
    (279, -90, 1.1, 2.12, .87, 6.18, 1.91),
    (286, -83, 5.82, 2.62, 1.2, 5.96, 1.56),
    (329, -79, 6.55, 2.81, 1.2, 5.96, 1.56),
    (355, -87, 6.84, 2.84, 1.2, -1.02, 1.8),
    (395, -96, 6.16, 2.28, 1.2, -1.12, 1.8),
    (418, -90, 1.26, 2.47, .77, -.78, 2.52),
    (430, -78, .68, 2.95, -.38, -1.302, 2.94),
    (450, -80, .69, 2.92, -.38, -1.302, 2.94),
    (475, 0, 2.54, 2.63, 0, -4.65, 2.36),
    (510, 0, 1.73, 2.67, 0, -6.107, 2.61),
    (531, -90, 1.19, 2.47, .77, -.78, 2.52),
    (537, -98, 6.46, 2.58, 1.2, -1.12, 1.79),
    (580, -108, 6.87, 2.55, 1.2, -1.12, 1.79),
    (610, -194, 2.18, 3.56, -.59, -6.99, 3.24),
    (626, -201, 2.25, 3.68, -.59, -6.99, 3.24),
    (676, -222, 23.8, 6.43, 0, 0, 1.94),
]


def create():
    # Студийный свет, обход и NLA те же, что в сцене Poer. Настройки живут
    # только в этом фоновом процессе и не меняют исходную сцену пикапа.
    studio = runpy.run_path(str(ROOT / 'tools/poer/blender.py'))
    studio['studio'].__globals__.update(SHOTS=SHOTS, CUES=CUES, MARKERS=MARKERS)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.context.preferences.filepaths.save_version = 0
    scene = bpy.context.scene
    scene.name = 'MAN · Мобильный ситуационный центр'
    scene.render.fps = 25
    scene.frame_start, scene.frame_end = 1, SHOTS[-1][0]
    scene['source_glb_sha256'] = hashlib.sha256(GLB.read_bytes()).hexdigest()
    assert 'FINISHED' in bpy.ops.import_scene.gltf(filepath=str(GLB), import_pack_images=True)
    studio['schedule'](scene)
    studio['studio'](scene)
    studio['workspace'](scene)
    scene.render.filepath = '//renders/MAN_'
    notes = bpy.data.texts['Пикап · просмотр']
    notes.clear()
    notes.name = 'MAN · просмотр'
    notes.write(scene.name + '\nПробел запускает обход. Полосы движения доступны в NLA Editor.\n\n')
    notes.write('\n'.join(f'{f}    {label}' for f, label in MARKERS.items()))
    OUTPUT.parent.mkdir(parents=True, exist_ok=True)
    assert 'FINISHED' in bpy.ops.wm.save_as_mainfile(filepath=str(OUTPUT), compress=True)


def check():
    scene = bpy.context.scene
    blob = GLB.read_bytes()
    assert scene['source_glb_sha256'] == hashlib.sha256(blob).hexdigest()
    stop = 20 + struct.unpack_from('<I', blob, 12)[0]
    doc = json.loads(blob[20:stop])
    packed = {hashlib.sha256(im.packed_file.data).digest() for im in bpy.data.images if im.packed_file}
    assert len(packed) == len(doc['images']) + 1
    for image in doc['images']:
        view = doc['bufferViews'][image['bufferView']]
        start = stop + 8 + view.get('byteOffset', 0)
        assert hashlib.sha256(blob[start:start + view['byteLength']]).digest() in packed
    triangles = sum(len(o.data.loop_triangles) for o in scene.objects if o.type == 'MESH')
    expected = sum(doc['accessors'][p['indices']]['count']//3 for n in doc['nodes']
                   if 'mesh' in n for p in doc['meshes'][n['mesh']]['primitives'])
    assert triangles == expected <= 80000, (triangles, expected)
    objects = bpy.data.objects
    assert set(CUES).issubset({a.name for a in bpy.data.actions})
    for f in (1, 13, 38, 90, 136, 178, 306, 340, 375, 475, 557, 676):
        scene.frame_set(f)
        for name, opened in [('Entry', 178), ('Middle', 475)]:
            leaf = objects[name]
            assert leaf.parent == objects[name+'Shaft']
            assert abs(leaf.matrix_world.to_quaternion().w) > .99999
            pos = leaf.matrix_world.translation
            if f == opened:
                assert 1.42 < pos.x < 1.45
            elif f in (136, 306, 375, 557) and ((f < 340) == (name == 'Entry')):
                assert pos.x > 1.6
            else:
                assert abs(pos.x - 1.221) < .001, (f, name, pos)
        a = objects['Steering_FL'].rotation_quaternion.to_euler().z
        assert abs(a - objects['Steering_FR'].rotation_quaternion.to_euler().z) < .0001
        q = Quaternion(Vector((0, -.48, 1)).normalized(), a*15)
        assert abs(objects['SteeringWheel'].rotation_quaternion.normalized().dot(q)) > .9999
    for side in ['Left','Right']:
        sizes = []
        for f in range(62, 88):
            scene.frame_set(f)
            sizes.append(objects['Beacon'+side].scale.x)
        assert min(sizes) < .01 and max(sizes) > .99
    print('MAN', triangles, 'треугольников, карт с HDRI', len(packed), scene['source_glb_sha256'])


if __name__ == '__main__':
    assert bpy.app.background
    if sys.argv[-1] == 'build':
        create()
    check()
