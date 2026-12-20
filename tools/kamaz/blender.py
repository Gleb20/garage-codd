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
GLB = ROOT / 'public/fleet/kamaz.glb'
OUTPUT = ROOT / '.cache/12/Kamaz.blend'
CUES = {
    'Wheels': (1, 2, None),
    'Steering': (1, 1, None),
    'Beacons': (62, 5, None),
    'MastLift': (96, 1, 206),
    'PowerDoor': (291, 1, 365),
    'Lockers': (296, 1, 366),
    'Service': (298, 1, 366),
    'RearDoors': (415, 1, 511),
    'AirDoor': (567, 1, 646),
    'RescueDoor': (567, 1, 646),
    'EntryDoor': (698, 1, 784),
    'StepsOut': (698, 1, 784),
}
MARKERS = {
    1:'В движении', 62:'Маячки', 96:'Подъём мачты', 176:'Камера',
    206:'Складывание', 291:'Левые люки', 340:'Генератор', 415:'Задние двери',
    480:'Сцепка', 567:'Правые люки', 605:'Огнетушители', 630:'Компрессор',
    698:'Вход', 750:'Рабочее место', 784:'Закрытие', 870:'Общий вид',
}
SHOTS = [
    (1, 47, 13.2, 5.3, 0, .1, 1.77),
    (40, 26, 10.1, 3.2, 0, 1.5, 1.83),
    (71, 36, 3.15, 3.71, 0, 2.55, 3.03),
    (96, 58, 12.5, 4.7, -.79, 1.79, 4.64),
    (155, 73, 12.5, 5.1, -.79, 1.79, 4.64),
    (176, 41, 1.61, 7.61, -.79, 1.79, 7.23),
    (186, 36, 1.53, 7.53, -.79, 1.79, 7.23),
    (206, 57, 12.6, 5.3, -.79, 1.79, 4.64),
    (260, 77, 12.5, 4.8, 0, 0, 2.42),
    (291, 98, 8.6, 2.22, -1.2, -1.3, 1.56),
    (320, 100, 5.2, 1.97, -1.2, -2.95, 1.45),
    (340, 92, 1.54, 1.72, -.95, -3.09, 1.66),
    (350, 91, 1.51, 1.69, -.95, -3.09, 1.66),
    (375, 111, 6.4, 2.56, -1, -2.6, 1.48),
    (410, 165, 8.2, 2.74, 0, -3.59, 1.92),
    (455, 181, 7.5, 2.12, 0, -3.71, 1.94),
    (480, 177, 2.61, 1.89, 0, -3.12, 1.61),
    (490, 181, 2.46, 1.75, 0, -3.12, 1.61),
    (512, 189, 7.1, 2.27, 0, -3.72, 1.82),
    (544, 220, 10.4, 3.74, 0, -1.1, 1.81),
    (567, 261, 5.32, 2.18, 1.2, -2.45, 1.78),
    (601, 263, 4.1, 2.02, 1.2, -2.45, 1.79),
    (612, 270, 1.73, 1.77, 1, -3.12, 1.64),
    (632, 273, 1.78, 1.96, .95, -1.86, 1.84),
    (650, 276, 5.45, 2.16, 1.2, -2.45, 1.77),
    (691, 284, 6.31, 2.44, 1.2, .47, 1.61),
    (732, 276, 5.84, 2.16, 1.2, .72, 1.61),
    (750, 267, 1.79, 2.21, -.69, .3, 2.03),
    (764, 264, 1.71, 2.19, -.69, .3, 2.03),
    (784, 278, 5.82, 2.27, 1.2, .72, 1.61),
    (820, 312, 13.4, 4.86, 0, .1, 1.77),
    (870, 407, 13.2, 5.3, 0, .1, 1.77),
]


def create():
    # Студийный свет, обход и NLA те же, что в сцене Poer. Настройки живут
    # только в этом фоновом процессе и не меняют исходную сцену пикапа.
    studio = runpy.run_path(str(ROOT / 'tools/poer/blender.py'))
    # scene.py запускается из корня проекта. Blender сохраняет в поле имени
    # остаток старой строки после нуля, поэтому сразу читаем HDR по относительному пути.
    studio['studio'].__globals__.update(ROOT=Path('.'), SHOTS=SHOTS, CUES=CUES, MARKERS=MARKERS)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.context.preferences.filepaths.save_version = 0
    scene = bpy.context.scene
    scene.name = 'КамАЗ 43502 · Дорожный патруль'
    scene.render.fps = 25
    scene.frame_start, scene.frame_end = 1, SHOTS[-1][0]
    scene['source_glb_sha256'] = hashlib.sha256(GLB.read_bytes()).hexdigest()
    assert 'FINISHED' in bpy.ops.import_scene.gltf(filepath=str(GLB), import_pack_images=True)
    studio['schedule'](scene)
    studio['studio'](scene)
    studio['workspace'](scene)
    scene.render.filepath = '//renders/Kamaz_'
    notes = bpy.data.texts['Пикап · просмотр']
    notes.clear()
    notes.name = 'КамАЗ · просмотр'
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
    for f in (1, 13, 38, 90, 176, 340, 480, 620, 750, 870):
        scene.frame_set(f)
        for when, names in [
            (340, ('Power', 'LockerL', 'LockerR', 'ServiceA', 'ServiceB', 'Fuel')),
            (480, ('DoorL', 'DoorR')), (620, ('Rescue', 'Air')), (750, ('Entry',)),
        ]:
            for name in names:
                w = abs(objects[name].rotation_quaternion.w)
                assert (w < .9 if f == when else w > .99999), (f, name, w)
        assert abs(objects['Steps'].location.x - (1.482 if f == 750 else .786)) < .001
        assert abs(objects['MastCamera'].matrix_world.translation.z -
                   (7.108 if f == 176 else 3.332)) < .001
        a = objects['Steering_FL'].rotation_quaternion.to_euler().z
        assert abs(a - objects['Steering_FR'].rotation_quaternion.to_euler().z) < .0001
        q = Quaternion(Vector((0, -.325, 1)).normalized(), a*15)
        assert abs(objects['SteeringWheel'].rotation_quaternion.normalized().dot(q)) > .9999
    for side in ['Left','Right']:
        sizes = []
        for f in range(62, 88):
            scene.frame_set(f)
            sizes.append(objects['Beacon'+side].scale.x)
        assert min(sizes) < .01 and max(sizes) > .99
    print('КамАЗ 43502', triangles, 'треугольников, карт с HDRI', len(packed), scene['source_glb_sha256'])


if __name__ == '__main__':
    assert bpy.app.background
    if sys.argv[-1] == 'build':
        create()
    check()
