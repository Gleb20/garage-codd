"""Сборка и независимое повторное открытие сцены Blender 5.2."""
from math import cos, pi
from pathlib import Path
import hashlib
import json
import runpy
import struct
import sys

import bpy


ROOT = Path(__file__).resolve().parents[2]
GLB = ROOT / 'public/fleet/kater.glb'
OUTPUT = ROOT / '.cache/20/Kater.blend'

CUES = {'Steering': (1, 1, None), 'Sweep': (65, 1, 92), 'Search': (128, 1, 170)}
MARKERS = {1:'Штурвал', 65:'Щётки', 92:'Возврат щёток',128:'Прожектор',170:'Возврат прожектора',235:'Общий вид'}
SHOTS = [
    (1, -130, 16, 5, 0, 0, 2.1),
    (48, -170, 10, 3.2, 0, 2, 2),
    (76, -186, 3, 2.6, 0, 3, 2.15),
    (112, -205, 5, 4, 0, 1, 3.4),
    (145, -212, 2.7, 4.1, 0, 0, 3.85),
    (186, -262, 8, 4, 0, -1, 2),
    (235, -314, 16, 6, 0, 0, 2.1),
]


def create():
    # Студийный свет, обход и NLA те же, что в сцене Poer. Настройки живут
    # только в этом фоновом процессе и не меняют исходную сцену пикапа.
    studio = runpy.run_path(str(ROOT / 'tools/poer/blender.py'))
    studio['studio'].__globals__.update(SHOTS=SHOTS, CUES=CUES, MARKERS=MARKERS)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.context.preferences.filepaths.save_version = 0
    scene = bpy.context.scene
    scene.name = 'Катер · Водный патруль'
    scene.render.fps = 25
    scene.frame_start, scene.frame_end = 1, SHOTS[-1][0]
    scene['source_glb_sha256'] = hashlib.sha256(GLB.read_bytes()).hexdigest()
    assert 'FINISHED' in bpy.ops.import_scene.gltf(filepath=str(GLB), import_pack_images=True)
    studio['schedule'](scene)
    studio['studio'](scene)
    studio['workspace'](scene)
    scene.render.filepath = '//renders/Катер_'
    notes = bpy.data.texts['Пикап · просмотр']
    notes.clear()
    notes.name = 'Катер · просмотр'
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

    assert scene.render.fps == 25
    for part, key, peak in [('Projector','Search',1.18), ('WiperPort','Sweep',1.21),
                             ('WiperStarboard','Sweep',1.21)]:
        start, _, reverse = CUES[key]
        duration = 32 if key == 'Search' else 21
        for f in range(start, reverse + duration + 1):
            scene.frame_set(f)
            u = min(f-start, reverse+duration-f, duration)/duration
            assert abs(objects[part].rotation_quaternion.angle - peak*(1-cos(pi*u))/2) < .001, (part,f)
    scene.frame_set(13)
    assert abs(objects['SteeringWheel'].rotation_quaternion.angle - .68)<.001
    scene.frame_set(1)
    print('Катер', triangles, 'треугольников, карт с HDRI', len(packed), scene['source_glb_sha256'])


if __name__ == '__main__':
    assert bpy.app.background
    if sys.argv[-1] == 'build':
        create()
    check()
