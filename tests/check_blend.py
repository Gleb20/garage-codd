"""Reopen the delivered Blender file and check articulation and packed assets."""
import hashlib
from pathlib import Path
import runpy

import bpy

root = Path(__file__).resolve().parents[1]
builder = runpy.run_path(str(root / 'tools/poer/blender.py'))
scene = bpy.context.scene
digest = hashlib.sha256(builder['MODEL'].read_bytes()).hexdigest()
assert scene['source_glb_sha256'] == digest, 'Scene and GLB do not match'
triangles = sum(len(o.data.loop_triangles) for o in scene.objects if o.type == 'MESH')
assert triangles == 79074, triangles
builder['verify'](scene)
print('Verified', triangles, digest, sum(bool(i.packed_file) for i in bpy.data.images), 'packed images')
