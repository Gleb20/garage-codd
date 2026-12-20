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
GLB = ROOT / 'public/fleet/moto.glb'
OUTPUT = ROOT / '.cache/14/CFMOTO.blend'

CUES = {
    'Wheels': (1, 1, None),
    'Steering': (1, 1, None),
    'Beacons': (62, 4, None),
    'LeftCase': (153, 1, 217),
    'TopCase': (282, 1, 346),
    'RightCase': (411, 1, 475),
}
MARKERS = {
    1: 'Рулевая колонка и колёса', 62: 'Маячки', 153: 'Конусы и огнетушитель',
    217: 'Закрытие', 282: 'Аптечка и документы', 346: 'Закрытие',
    411: 'Насос и пусковое устройство', 475: 'Закрытие', 550: 'Общий вид',
}
SHOTS = [
    (1, 49, 4.1, 1.55, 0, 0, .8),
    (48, 34, 3.9, 1.16, 0, 0, .8),
    (85, 23, 3.1, 1.13, 0, .22, .79),
    (122, 76, 3.5, 2, 0, -.21, .87),
    (153, 70, 1.7, 2.03, -.29, -.74, .91),
    (184, 57, .51, 2.09, -.35, -.76, .9),
    (209, 49, .49, 2.1, -.35, -.76, .9),
    (241, 97, 1.84, 1.82, -.21, -.76, .91),
    (282, 79, 1.21, 2.23, 0, -1.02, 1.26),
    (315, 27, .42, 2.32, 0, -1.04, 1.23),
    (346, -24, .45, 2.34, 0, -1.04, 1.23),
    (380, -118, 2.52, 1.67, .21, -.72, .93),
    (411, -72, 1.7, 2.03, .29, -.74, .91),
    (442, -57, .51, 2.09, .35, -.76, .9),
    (467, -49, .49, 2.1, .35, -.76, .9),
    (499, -77, 2.43, 1.88, .21, -.54, .83),
    (550, -46, 4.25, 1.68, 0, 0, .8),
]


def animate_chain():
    # Клип Wheels в GLB проходит два метра за секунду. В редакторе
    # сдвигаем общий вектор всех трёх карт синхронно с тем же отрезком.
    chain = bpy.data.objects['DriveChain']
    drive = bpy.data.objects['Countershaft']
    drive.rotation_mode = 'XYZ'
    tree = chain.active_material.node_tree
    uv = tree.nodes.new('ShaderNodeTexCoord')
    scroll = tree.nodes.new('ShaderNodeVectorMath')
    scroll.name = 'Chain UV'
    scroll.operation = 'ADD'
    images = [node for node in tree.nodes if node.type == 'TEX_IMAGE']
    scroll.location = (min(node.location.x for node in images) - 260, 100)
    uv.location = (scroll.location.x - 240, 100)
    tree.links.new(uv.outputs['UV'], scroll.inputs[0])
    for image in images:
        tree.links.new(scroll.outputs[0], image.inputs['Vector'])
    shift = scroll.inputs[1]
    for frame in range(1, 27):
        rotation = -(frame - 1) * 2 / (25 * bpy.data.objects['WheelSpin_RX']['radius'])
        drive.rotation_euler.x = rotation * chain['rear'] / chain['front']
        drive.keyframe_insert('rotation_euler', index=0, frame=frame)
        shift.default_value[0] = rotation * chain['rear'] / (4 * pi)
        shift.keyframe_insert('default_value', index=0, frame=frame)


def create():
    # Студийный свет, обход и NLA те же, что в сцене Poer. Настройки живут
    # только в этом фоновом процессе и не меняют исходную сцену пикапа.
    studio = runpy.run_path(str(ROOT / 'tools/poer/blender.py'))
    # Blender сохраняет хвост исходного пути даже после упаковки HDRI.
    # Загружаем его от корня проекта без абсолютного пути.
    studio['studio'].__globals__.update(ROOT=Path('.'), SHOTS=SHOTS, CUES=CUES, MARKERS=MARKERS)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.context.preferences.filepaths.save_version = 0
    scene = bpy.context.scene
    scene.name = 'CFMOTO 800MT · Мотопатруль'
    scene.render.fps = 25
    scene.frame_start, scene.frame_end = 1, SHOTS[-1][0]
    scene['source_glb_sha256'] = hashlib.sha256(GLB.read_bytes()).hexdigest()
    assert 'FINISHED' in bpy.ops.import_scene.gltf(filepath=str(GLB), import_pack_images=True)
    studio['schedule'](scene)
    animate_chain()
    scene.frame_set(1)
    studio['studio'](scene)
    studio['workspace'](scene)
    scene.render.filepath = '//renders/CFMOTO_'
    notes = bpy.data.texts['Пикап · просмотр']
    notes.clear()
    notes.name = 'CFMOTO · просмотр'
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

    chain = objects['DriveChain']
    tree = chain.active_material.node_tree
    scroll = tree.nodes['Chain UV']
    maps = [node for node in tree.nodes if node.type == 'TEX_IMAGE']
    assert len(maps) >= 3 and all(node.inputs['Vector'].links[0].from_node == scroll for node in maps)
    for f in (1, 13, 26, 62):
        scene.frame_set(f)
        angle = -min(25, f-1) * 2 / (25 * .3209)
        assert abs(objects['Countershaft'].rotation_euler.x - angle * 45 / 16) < 1e-5
        assert abs(scroll.inputs[1].default_value[0] - angle * 45 / (4*pi)) < 1e-5
    assert scene.render.fps == 25
    for side in ('Left', 'Right', 'Top'):
        start, _, reverse = CUES[side + 'Case']
        lid = objects[side + 'Lid']
        assert lid.parent == objects[side + 'Box']
        for f in (1, start+12, start+24, reverse+12, reverse+24, scene.frame_end):
            scene.frame_set(f)
            u = max(0, min(f-start, reverse+24-f, 24)) / 24
            assert abs(lid.rotation_quaternion.angle - .92*(1-cos(pi*u))) < .001, (f, side)
    scene.frame_set(13)
    assert abs(objects['SteeringWheel'].rotation_quaternion.angle - .115) < .001
    for tag in ('FX','RX'):
        spin = objects['WheelSpin_' + tag]
        assert spin.parent == objects['BrakeCaliper_' + tag].parent
        assert abs(spin.rotation_quaternion.w - cos(.48 / (.3293 if tag == 'FX' else .3209))) < .002
    for side in ['Left','Right']:
        sizes = []
        for f in range(62, 88):
            scene.frame_set(f)
            sizes.append(objects['Beacon'+side].scale.x)
        assert min(sizes) < .01 and max(sizes) > .99
    print('CFMOTO', triangles, 'треугольников, карт с HDRI', len(packed), scene['source_glb_sha256'])


if __name__ == '__main__':
    assert bpy.app.background
    if sys.argv[-1] == 'build':
        create()
    check()
