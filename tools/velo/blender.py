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
GLB = ROOT / 'public/fleet/velo.glb'
OUTPUT = ROOT / '.cache/16/Gelbert.blend'

CUES = {
    'Wheels': (1, 2, None),
    'Pedalling': (1, 2, None),
    'Steering': (1, 2, None),
    'Stand': (101, 1, 238),
    'OpenCase': (130, 1, 194),
}
MARKERS = {
    1: 'Разгон и руление', 50: 'Цепь и кассета', 101: 'Подножка',
    130: 'Открытие кофра', 154: 'Пример укладки', 194: 'Закрытие',
    238: 'Уборка подножки', 260: 'Общий вид',
}
SHOTS = [
    (1, 56, 3.64, 1.41, 0, 0, .61),
    (31, -15, 2.4, 1.44, 0, .39, .87),
    (57, -84, 1.68, .47, .07, -.33, .38),
    (88, -119, 3.8, 1.59, 0, 0, .62),
    (104, -230, 2.76, 1.18, 0, -.33, .52),
    (130, -254, 1.32, 1.55, 0, -.68, .93),
    (168, -266, .37, 1.87, 0, -.65, .905),
    (194, -298, .74, 1.88, 0, -.65, .905),
    (225, -305, 3.72, 1.64, 0, 0, .63),
    (260, -311, 3.64, 1.41, 0, 0, .61),
]


def create():
    # Студийный свет, обход и NLA те же, что в сцене Poer. Настройки живут
    # только в этом фоновом процессе и не меняют исходную сцену пикапа.
    studio = runpy.run_path(str(ROOT / 'tools/poer/blender.py'))
    studio['studio'].__globals__.update(SHOTS=SHOTS, CUES=CUES, MARKERS=MARKERS)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.context.preferences.filepaths.save_version = 0
    scene = bpy.context.scene
    scene.name = 'Gelbert Pegas 3 DUAL PRO · Велопатруль'
    scene.render.fps = 25
    scene.frame_start, scene.frame_end = 1, SHOTS[-1][0]
    scene['source_glb_sha256'] = hashlib.sha256(GLB.read_bytes()).hexdigest()
    assert 'FINISHED' in bpy.ops.import_scene.gltf(filepath=str(GLB), import_pack_images=True)
    studio['schedule'](scene)
    studio['studio'](scene)
    studio['workspace'](scene)
    scene.render.filepath = '//renders/Gelbert_'
    notes = bpy.data.texts['Пикап · просмотр']
    notes.clear()
    notes.name = 'Gelbert · просмотр'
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
    lid = objects['CaseLid']
    assert lid.parent == objects['Case']
    for f in (1, 130, 142, 154, 194, 206, 218, scene.frame_end):
        scene.frame_set(f)
        u = max(0, min(f-130, 218-f, 24)) / 24
        assert abs(lid.rotation_quaternion.angle - .917*(1-cos(pi*u))) < .001, f
    for f in range(1, 51):
        scene.frame_set(f)
        phase = (f-1)*pi/50
        for tag in ('FX','RX'):
            spin = objects['WheelSpin_' + tag]
            assert spin.parent == objects['BrakeCaliper_' + tag].parent
            assert abs(abs(spin.rotation_quaternion.w) - abs(cos(phase*2.5))) < .002
        assert abs(abs(objects['Crank'].rotation_quaternion.w) - abs(cos(phase))) < .002
        for side in ('L', 'R'):
            pedal = objects['Pedal_' + side]
            assert abs(pedal.matrix_world.to_quaternion().w) > .999
    scene.frame_set(13)
    assert abs(objects['SteeringWheel'].rotation_quaternion.angle - .115) < .001
    for f, angle in [(101,1.6), (107,.8), (113,0), (238,0), (250,1.6)]:
        scene.frame_set(f)
        assert abs(objects['Kickstand'].rotation_quaternion.angle - angle) < .001
    scene.frame_set(1)
    print('Gelbert', triangles, 'треугольников, карт с HDRI', len(packed), scene['source_glb_sha256'])


if __name__ == '__main__':
    assert bpy.app.background
    if sys.argv[-1] == 'build':
        create()
    check()
