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
GLB = ROOT / 'public/fleet/moskvich.glb'
OUTPUT = ROOT / '.cache/11/Moskvich.blend'
CUES = {
    'Wheels': (1, 2, None),
    'Steering': (1, 1, None),
    'ChargeDoor': (67, 1, 126),
    'Beacons': (150, 6, None),
    'Liftgate': (213, 1, 321),
}
MARKERS = {1:'В движении', 67:'Лючок', 93:'Разъём', 150:'Маячки', 213:'Багажник',
           270:'Комплект помощи', 321:'Закрытие', 375:'Общий вид'}
SHOTS = [
    (1, 43, 7.3, 2.71, 0, .1, .91),
    (50, 78, 4.5, 1.6, -.37, .98, .77),
    (89, 106, 1.1, 1.105, -.89, 1.08, .86),
    (119, 105, .69, .96, -.837, 1.068, .862),
    (145, 75, 4.6, 2.35, 0, .37, 1.2),
    (171, 33, 2.3, 2.21, 0, -.54, 1.68),
    (203, 140, 6.95, 2.65, 0, -.48, .98),
    (242, 165, 5.7, 1.84, 0, -1.96, 1.29),
    (276, 185, 1.87, 1.41, 0, -1.75, .88),
    (299, 174, 2.36, 1.5, 0, -1.75, .92),
    (321, 159, 5.8, 1.81, 0, -1.95, 1.21),
    (365, 131, 7.34, 2.46, 0, -.39, 1),
    (412, 43, 7.3, 2.71, 0, .1, .91),
]


def create():
    # Студийный свет, обход и NLA те же, что в сцене Poer. Настройки живут
    # только в этом фоновом процессе и не меняют исходную сцену пикапа.
    studio = runpy.run_path(str(ROOT / 'tools/poer/blender.py'))
    # После упаковки HDRI в сцене остаётся хвост пути к исходнику.
    studio['studio'].__globals__.update(ROOT=Path('.'), SHOTS=SHOTS, CUES=CUES, MARKERS=MARKERS)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.context.preferences.filepaths.save_version = 0
    scene = bpy.context.scene
    scene.name = 'Москвич 3е · Служба помощи'
    scene.render.fps = 25
    scene.frame_start, scene.frame_end = 1, SHOTS[-1][0]
    scene['source_glb_sha256'] = hashlib.sha256(GLB.read_bytes()).hexdigest()
    assert 'FINISHED' in bpy.ops.import_scene.gltf(filepath=str(GLB), import_pack_images=True)
    studio['schedule'](scene)
    studio['studio'](scene)
    studio['workspace'](scene)
    scene.render.filepath = '//renders/Moskvich_'
    notes = bpy.data.texts['Пикап · просмотр']
    notes.clear()
    notes.name = 'Москвич · просмотр'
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
    for f in (1, 13, 38, 104, 173, 274, 375, 412):
        scene.frame_set(f)
        assert (abs(objects['Lift'].rotation_quaternion.w) < .9) == (f == 274)
        assert (abs(objects['Charge'].rotation_quaternion.w) < .9) == (f == 104)
        a = objects['Steering_FL'].rotation_quaternion.to_euler().z
        assert abs(a - objects['Steering_FR'].rotation_quaternion.to_euler().z) < .0001
        q = Quaternion(Vector((0, -1, .505)).normalized(), a*15)
        assert abs(objects['SteeringWheel'].rotation_quaternion.normalized().dot(q)) > .9999
    for side in ['Left','Right']:
        sizes = []
        for f in range(150, 176):
            scene.frame_set(f)
            sizes.append(objects['Beacon'+side].scale.x)
        assert min(sizes) < .01 and max(sizes) > .99
    print('Москвич 3е', triangles, 'треугольников, карт с HDRI', len(packed), scene['source_glb_sha256'])


if __name__ == '__main__':
    assert bpy.app.background
    if sys.argv[-1] == 'build':
        create()
    check()
