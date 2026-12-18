"""Reopen the delivered Blender file and check articulation and packed assets."""
import hashlib
import json
import struct
from pathlib import Path
import runpy

import bpy

root = Path(__file__).resolve().parents[1]
builder = runpy.run_path(str(root / 'tools/poer/blender.py'))
scene = bpy.context.scene
blob = builder['MODEL'].read_bytes()
digest = hashlib.sha256(blob).hexdigest()
assert scene['source_glb_sha256'] == digest, 'Scene and GLB do not match'
# Проверяем содержимое упакованных карт, включая normal и ORM под старой табличкой.
end = 20 + struct.unpack_from('<I', blob, 12)[0]
doc = json.loads(blob[20:end])
packed = {hashlib.sha256(im.packed_file.data).digest() for im in bpy.data.images if im.packed_file}
for image in doc['images']:
    view = doc['bufferViews'][image['bufferView']]
    start = end + 8 + view.get('byteOffset', 0)
    assert hashlib.sha256(blob[start:start + view['byteLength']]).digest() in packed, image['name']
assert len(packed) == len(doc['images']) + 1  # Студийный HDRI.
triangles = sum(len(o.data.loop_triangles) for o in scene.objects if o.type == 'MESH')
assert triangles == 79074, triangles
builder['verify'](scene)
print('Verified', triangles, digest, sum(bool(i.packed_file) for i in bpy.data.images), 'packed images')
