"""Inspect a GLB in headless Blender: triangle count, size, materials, and preview renders.

  python -I tools/blender/inspect_model.py <model.glb> <out_prefix> [--angles front,side,back,three]

Writes <out_prefix>-<angle>.png (Cycles, CPU) and prints a summary. Uses the `bpy` module
(pip install bpy), so it runs anywhere, no Blender install needed.
"""
import math
import sys

import bpy
from mathutils import Vector

path, out = sys.argv[1], sys.argv[2]
angles = sys.argv[sys.argv.index('--angles') + 1].split(',') if '--angles' in sys.argv else ['front', 'side', 'three']

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=path)
meshes = [o for o in bpy.context.scene.objects if o.type == 'MESH']
tris = sum(sum(len(p.vertices) - 2 for p in o.data.polygons) for o in meshes)
lo = Vector((1e9, 1e9, 1e9))
hi = Vector((-1e9, -1e9, -1e9))
for o in meshes:
    for c in o.bound_box:
        w = o.matrix_world @ Vector(c)
        lo = Vector(map(min, lo, w))
        hi = Vector(map(max, hi, w))
size = hi - lo
mats = sorted({m.name for o in meshes for m in o.data.materials if m})
imgs = sorted({f'{i.name} {i.size[0]}x{i.size[1]}' for i in bpy.data.images})
arm = [o for o in bpy.context.scene.objects if o.type == 'ARMATURE']
print(f'meshes {len(meshes)}  triangles {tris}  size (x y z) {size.x:.2f} {size.y:.2f} {size.z:.2f}  min z {lo.z:.2f}')
print('materials', mats)
print('images', imgs)
print('armatures', [(a.name, len(a.data.bones)) for a in arm], 'actions', [a.name for a in bpy.data.actions])

# A simple studio: grey world, one sun, camera framing the bounds.
scene = bpy.context.scene
scene.render.engine = 'CYCLES'
scene.cycles.device = 'CPU'
scene.cycles.samples = 24
scene.render.resolution_x = 640
scene.render.resolution_y = 640
world = bpy.data.worlds.new('w')
world.use_nodes = True
world.node_tree.nodes['Background'].inputs[0].default_value = (0.55, 0.57, 0.6, 1)
world.node_tree.nodes['Background'].inputs[1].default_value = 0.9
scene.world = world
sun = bpy.data.objects.new('sun', bpy.data.lights.new('sun', 'SUN'))
sun.data.energy = 3
sun.rotation_euler = (math.radians(50), 0, math.radians(30))
scene.collection.objects.link(sun)
cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam'))
cam.data.type = 'ORTHO'
cam.data.ortho_scale = max(size.x, size.y, size.z) * 1.15
scene.collection.objects.link(cam)
scene.camera = cam
centre = (lo + hi) / 2
dist = max(size) * 3
# glTF imports +Y up as Blender +Z up; the model's front faces -Y in Blender after import.
VIEWS = {'front': (0, -1, 0), 'back': (0, 1, 0), 'side': (1, 0, 0), 'three': (0.7, -0.7, 0.35), 'top': (0, 0, 1)}
for a in angles:
    d = Vector(VIEWS[a]).normalized()
    cam.location = centre + d * dist
    cam.rotation_euler = (centre - cam.location).to_track_quat('-Z', 'Y').to_euler()
    scene.render.filepath = f'{out}-{a}.png'
    bpy.ops.render.render(write_still=True)
    print('rendered', scene.render.filepath)
