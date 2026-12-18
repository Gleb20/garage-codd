"""Run from the repository root with npm run poer:blend.

Rebuild the editable showcase from the web GLB. The vehicle's native actions
are placed on NLA tracks. Nothing here is needed to play the resulting blend.
"""
import bpy
import os
import hashlib
import json
import struct
from math import sin, cos, radians
from mathutils import Vector, Quaternion
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
MODEL = Path(os.environ.get('POER_GLB',ROOT / 'public/Poer.glb'))
OUTPUT = ROOT / '.cache/poer/Poer.blend'

# Start, repeat count, and optional start of a reversed copy, in 25 fps frames.
CUES = {
    'Headlights': (8, 1, 468),
    'Wheels': (5, 2, None),
    'Steering': (23, 1, 54),
    'Beacons': (30, 12, None),
    'Display': (89, 1, 430),
    'Warning': (127, 6, None),
    'Hatch': (154, 1, 425),
    'Tailgate': (185, 1, 392),
    'Tray': (218, 1, 355),
    'SideLeft': (263, 1, 350),
    'SideRight': (273, 1, 360),
}
MARKERS = {
    1: '01  Старт', 30: '02  Маяки', 89: '03  Табло',
    127: '04  Сигнал', 154: '05  Кунг', 185: '06  Борт',
    218: '07  Платформа', 263: '08  Боковые люки',
    300: '09  Оборудование', 350: '10  Сборка',
    430: '11  Опускание табло', 476: '12  Финиш',
}
# Frame, azimuth from the front, horizontal distance, camera Z, target XYZ.
SHOTS = [
    (1,   43, 8.5, 3.4,   0,    .12, 1.01),
    (40,  65, 4.3, 1.60, -.59, 1.25, .76),
    (54,  80, 4.5, 1.70, -.53, 1.13, .82),
    (95, 126, 8.7, 3.95,  0,   -.30, 1.16),
    (138,166, 8.6, 3.20,  0,  -1.32, 1.58),
    (171,185, 8.5, 2.66,  0,  -1.57, 1.54),
    (212,202, 5.2, 2.20,  0,  -2.05, 1.25),
    (251,211, 4.8, 2.46,  0,  -2.18, 1.11),
    (280,243, 4.7, 2.46,  .28,-1.80, 1.32),
    (304,267, 3.8, 1.89,  .52,-1.78, 1.36),
    (324,279, 3.6, 1.78,  .54,-1.68, 1.42),
    (364,226, 9.5, 4.16,  0,   -.67, 1.48),
    (408,171, 8.3, 3.40,  0,  -1.63, 1.50),
    (449,117, 9.3, 4.00,  0,   -.38, 1.19),
    (493, 43, 8.5, 3.4,   0,    .12, 1.01),
    (500, 43, 8.5, 3.4,   0,    .12, 1.01),
]


def schedule(scene):
    animated = set()
    for obj in tuple(scene.objects):
        data = obj.animation_data
        if data is None:
            continue
        data.action = None
        data.use_nla = True
        for track in data.nla_tracks:
            strip = track.strips[0]
            action, slot = strip.action, strip.action_slot
            start, cycles, reverse = CUES[action.name]
            animated.add(action.name)
            action.use_fake_user = True
            track.mute = track.lock = False
            strip.frame_start = start
            strip.repeat = cycles
            strip.extrapolation = 'HOLD'
            if reverse:
                back = track.strips.new(action.name + ' · возврат', reverse, action)
                back.action_slot = slot
                back.use_reverse = True
                back.extrapolation = 'HOLD_FORWARD'
            if obj.name == 'LED_00':
                # Channel 0 is lit on the first frame of the imported loop.
                # Hold one dark interval before it. Outside the NLA range
                # Blender would otherwise default unanimated scales to 1.
                strip.extrapolation = 'HOLD_FORWARD'
                dark = track.strips.new('Табло выключено', 1, action)
                dark.action_slot = slot
                dark.action_frame_start = 2.
                dark.action_frame_end = 3.
                dark.extrapolation = 'HOLD'
    assert animated == set(CUES), animated
    for frame, label in MARKERS.items():
        scene.timeline_markers.new(label, frame=frame)


def interpolate(i, frame):
    """Shape-preserving cubic motion between orbit and detail shots."""
    def rate(j, channel):
        a,b = SHOTS[j],SHOTS[j+1]
        return (b[channel]-a[channel])/(b[0]-a[0])
    def slope(j, channel):
        if j==0 or j==len(SHOTS)-1:
            return 0.
        l,r = rate(j-1,channel),rate(j,channel)
        return 2*l*r/(l+r) if l*r>0 else 0.
    a,b = SHOTS[i:i+2]
    h = b[0]-a[0]
    t = (frame-a[0])/h
    s = t*t*(3-2*t)
    return [a[c]*(1-s)+b[c]*s + h*t*(1-t)*((1-t)*slope(i,c)-t*slope(i+1,c))
            for c in range(1,len(a))]


def studio(scene):
    showcase = bpy.data.collections.new('Студия · камера и фон')
    scene.collection.children.link(showcase)
    # A curve keeps the optional render floor separate from vehicle meshes.
    curve = bpy.data.curves.new('Студийный пол', 'CURVE')
    curve.dimensions = '2D'
    curve.fill_mode = 'BOTH'
    spline = curve.splines.new('POLY')
    spline.points.add(3)
    for pt,(x,y) in zip(spline.points,[(-90,-90),(90,-90),(90,90),(-90,90)]):
        pt.co = (x,y,0,1)
    spline.use_cyclic_u = True
    floor = bpy.data.objects.new('Студийный пол',curve)
    floor.location.z = -.001
    floor.hide_select = True
    showcase.objects.link(floor)
    mat = bpy.data.materials.new('Студия · серый')
    bs = mat.node_tree.nodes.get('Principled BSDF')
    bs.inputs['Base Color'].default_value = (.31,.33,.36,1)
    bs.inputs['Roughness'].default_value = .59
    curve.materials.append(mat)

    # Fade the floor into the horizon at grazing angles, regardless of azimuth.
    horizon = (.47,.50,.53,1)
    graph = mat.node_tree
    falloff = graph.nodes.new('ShaderNodeLayerWeight')
    falloff.location = (-460,340)
    ramp = graph.nodes.new('ShaderNodeMapRange')
    ramp.inputs['From Min'].default_value = .82
    ramp.inputs['From Max'].default_value = .965
    ramp.location = (-200,340)
    sky = graph.nodes.new('ShaderNodeEmission')
    sky.inputs['Color'].default_value = horizon
    sky.location = (40,230)
    blend = graph.nodes.new('ShaderNodeMixShader')
    blend.location = (350,220)
    graph.nodes.get('Material Output').location = (600,220)
    graph.links.new(falloff.outputs['Facing'],ramp.inputs[0])
    graph.links.new(ramp.outputs[0],blend.inputs[0])
    graph.links.new(bs.outputs[0],blend.inputs[1])
    graph.links.new(sky.outputs[0],blend.inputs[2])
    graph.links.new(blend.outputs[0],graph.nodes.get('Material Output').inputs[0])

    # Soft work light aligned with the two small fixtures under the canopy.
    light = bpy.data.lights.new('Подсветка отсека','AREA')
    light.shape = 'RECTANGLE'
    light.size,light.size_y,light.energy = .80,.92,6.
    source = bpy.data.objects.new('Подсветка отсека',light)
    source.location = (0,-1.82,1.66)
    showcase.objects.link(source)

    world = scene.world = bpy.data.worlds.new('Студия · свет')
    tree = world.node_tree
    hdr = tree.nodes.new('ShaderNodeTexEnvironment')
    hdr.image = bpy.data.images.load(str(ROOT / 'public' / 'studio.hdr'))
    hdr.image.filepath = '//studio.hdr'
    hdr.image.pack(data=(ROOT / 'public/studio.hdr').read_bytes(),data_len=(ROOT / 'public/studio.hdr').stat().st_size)
    coordinates = tree.nodes.new('ShaderNodeTexCoord')
    coordinates.location = (-1180,210)
    rotation = tree.nodes.new('ShaderNodeMapping')
    rotation.location = (-940,210)
    rotation.inputs['Rotation'].default_value[2] = radians(53)
    tree.links.new(coordinates.outputs['Generated'],rotation.inputs['Vector'])
    tree.links.new(rotation.outputs['Vector'],hdr.inputs['Vector'])
    light = tree.nodes.get('Background')
    hdr.location = (-620,210)
    light.location = (-260,210)
    light.inputs['Strength'].default_value = .95
    tree.links.new(hdr.outputs['Color'],light.inputs['Color'])
    ray = tree.nodes.new('ShaderNodeLightPath')
    ray.location = (-260,-120)
    background = tree.nodes.new('ShaderNodeBackground')
    background.location = (-260,60)
    background.inputs['Color'].default_value = horizon
    mix = tree.nodes.new('ShaderNodeMixShader')
    mix.location = (40,200)
    tree.nodes.get('World Output').location = (300,200)
    tree.links.new(ray.outputs['Is Camera Ray'],mix.inputs[0])
    tree.links.new(light.outputs[0],mix.inputs[1])
    tree.links.new(background.outputs[0],mix.inputs[2])
    tree.links.new(mix.outputs[0],tree.nodes.get('World Output').inputs[0])

    camera = bpy.data.objects.new('Камера · обход',bpy.data.cameras.new('42 mm'))
    showcase.objects.link(camera)
    scene.camera = camera
    camera.rotation_mode = 'QUATERNION'
    camera.data.lens = 42
    camera.data.clip_start = .025
    camera.data.clip_end = 180.
    orientation = None
    for i,(a,b) in enumerate(zip(SHOTS,SHOTS[1:])):
        for frame in range(a[0],b[0]+int(i==len(SHOTS)-2)):
            if (frame-a[0])%4 and frame!=scene.frame_end:
                continue
            angle,d,z,x,y,h = interpolate(i,frame)
            theta = radians(angle)
            camera.location = (x-d*sin(theta),y+d*cos(theta),z)
            q = (Vector((x,y,h))-camera.location).to_track_quat('-Z','Y')
            if orientation and orientation.dot(q)<0:
                q.negate()
            orientation = q
            camera.rotation_quaternion = q
            camera.keyframe_insert('location',frame=frame)
            camera.keyframe_insert('rotation_quaternion',frame=frame)
    camera.animation_data.action.name = 'Studio · camera'
    scene.render.engine = 'CYCLES'
    scene.cycles.samples = 32
    scene.cycles.use_denoising = True
    scene.render.resolution_x = 1920
    scene.render.resolution_y = 1080
    scene.render.resolution_percentage = 100
    scene.render.filepath = '//renders/Poer_'
    scene.view_settings.view_transform = 'AgX'
    scene.view_settings.look = 'AgX - Medium High Contrast'


def workspace(scene):
    scene.frame_set(1)
    for obj in scene.objects:
        obj.select_set(False)
        if obj.type=='EMPTY':
            obj.empty_display_size = .08
    bpy.context.view_layer.objects.active = bpy.data.objects['Body']
    for screen in bpy.data.screens:
        # Даже скрытый файловый браузер сохраняет домашний каталог в .blend.
        for area in screen.areas:
            for space in area.spaces:
                if space.type == 'FILE_BROWSER' and space.params:
                    # RNA оставляет хвост старой строки после нулевого байта.
                    space.params.directory = b'/' * len(space.params.directory)
                    space.params.directory = b'//'
        if not screen.name.startswith('Layout'):
            continue
        for area in screen.areas:
            if area.type != 'VIEW_3D':
                continue
            view = area.spaces.active
            view.overlay.show_overlays = False
            view.show_gizmo = False
            view.shading.type = 'MATERIAL'
            view.shading.use_scene_world = True
            view.shading.use_scene_lights = True
            region = view.region_3d
            region.view_location = (0,.12,1.01)
            region.view_distance = 8.5
            region.view_rotation = scene.camera.rotation_quaternion
            region.view_perspective = 'CAMERA'
            region.view_camera_zoom = 14
    notes = bpy.data.texts.new('Пикап · просмотр')
    notes.write(
        'Great Wall Poer  /  Дорожный патруль\n\n'
        'Пробел запускает демонстрацию длиной 20 секунд при 25 кадрах/с.\n'
        'Num 0 переключает вид камеры и свободный обзор.\n'
        'С 251-го кадра платформа с инструментом полностью выдвинута.\n'
        'На кадре 300 открыты оба боковых отсека, кунг и задний борт.\n\n'
        'Узлы автомобиля находятся под Great_Wall_Poer. '
        'Камера и пол вынесены в коллекцию «Студия».\n'
        'В NLA Editor выберите деталь и нажмите Tab на нужной полосе. '
        'Закрытие использует ту же анимацию в обратном порядке.\n'
        'При выводе отдельных клипов для сайта используйте исходный GLB. '
        'Шкала времени в этом файле объединяет их для демонстрации.\n\n'
        + '\n'.join(f'{f:3d}    {label}' for f,label in MARKERS.items())
    )


def verify(scene):
    objects = bpy.data.objects
    required = {a.name for a in bpy.data.actions}
    assert set(CUES).issubset(required), required
    assert all(im.packed_file for im in bpy.data.images if im.source=='FILE'), 'Unpacked image'
    wheel = objects['SteeringWheel']
    assert wheel.parent == objects['Cabin']
    assert len(wheel.data.loop_triangles) == 722
    # В Blender +Y glTF переходит в +Z, +Z в −Y. Прямой ход, пауза и возврат.
    axis = Vector((0,-1,.359)).normalized()
    for f in (1, 23, 33, 46, 54, 65, 77):
        scene.frame_set(f)
        turn = objects['Steering_FL'].rotation_quaternion.to_euler().z
        assert abs(turn - objects['Steering_FR'].rotation_quaternion.to_euler().z) < 1e-5
        if f == 46:
            assert abs(turn - radians(22)) < .001
        if f == 77:
            assert abs(turn) < .001
        assert abs(wheel.rotation_quaternion.normalized().dot(Quaternion(axis, turn*15))) > .99999, f
    for f in (1,300,480,500):
        scene.frame_set(f)
        open_ = f==300
        assert abs(objects['TraySlide'].location.y-(-.95 if open_ else 0))<.001, f
        for p in ['Hatch','Tailgate','SideLeft','SideRight','Display']:
            assert (abs(objects[p+'Hinge'].rotation_quaternion.w)<.94)==open_, (p,f)
        assert (objects['HeadlightsOn'].scale.x>.5)==open_, f
        if not open_:
            assert all(objects['BeaconFlash_'+str(n)].scale.x<.5 for n in range(3)),f
    panels = [objects['LED_%02d'%j] for j in range(50)]
    for f in range(1,501):
        scene.frame_set(f)
        visible = [j for j,o in enumerate(panels) if o.scale.x>.5]
        expected = [(f-127)%50] if 127<=f<427 else []
        assert visible==expected,(f,visible,expected)
    scene.frame_set(1)
    print('Poer QA',sorted(required),'500 frames checked')


def main():
    if not bpy.app.background:
        raise RuntimeError('This builder requires an isolated background scene')
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.context.preferences.filepaths.save_version = 0
    OUTPUT.parent.mkdir(parents=True,exist_ok=True)
    scene = bpy.context.scene
    scene.name = 'Great Wall Poer'
    scene.render.fps = 25
    scene.frame_start,scene.frame_end = 1,500
    blob = MODEL.read_bytes()
    doc = json.loads(blob[20:20+struct.unpack_from('<I',blob,12)[0]])
    assert set(a['name'] for a in doc['animations'])==set(CUES)
    scene['source_glb_sha256'] = hashlib.sha256(blob).hexdigest()
    assert 'FINISHED' in bpy.ops.import_scene.gltf(filepath=str(MODEL),import_pack_images=True)
    schedule(scene)
    studio(scene)
    workspace(scene)
    verify(scene)
    assert 'FINISHED' in bpy.ops.wm.save_as_mainfile(filepath=str(OUTPUT),compress=True)


if __name__ == '__main__':
    main()
