"""Find where hands go on each gun, and check it with a render (headless Blender via `bpy`).

  python -I tools/blender/grips.py <out_dir>      (reads assets/models/weapon_*.glb)

For each processed gun (centred, muzzle along Blender -Y), it slices the model along its length
and finds:
  grip      top of the pistol grip (the rear handle that hangs below the body)
  fore      where the left hand holds (a front grip or magazine, else under the barrel)
  sight     top centre of the body over the grip (where the eye lines up when zoomed)
  muzzle    the front tip of the barrel
Prints them in the game's coordinates (Babylon: x right, y up, +z forward) for GRIPS in
src/core/tuning.js, and renders <out_dir>/grips-<code>.png with a marker sphere at each point.
"""
import math
import os
import sys

import bpy
from mathutils import Vector

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
OUT = (sys.argv[sys.argv.index('--') + 1] if '--' in sys.argv else sys.argv[1] if len(sys.argv) > 1 else '/tmp')  # python -I grips.py <dir>, or blender -b -P grips.py -- <dir>
CODES = ['smg', 'sidearm', 'carbine', 'scattergun', 'longshot']
COLORS = {'grip': (1, 0.2, 0.2, 1), 'fore': (0.2, 0.5, 1, 1), 'sight': (0.2, 1, 0.3, 1), 'muzzle': (1, 0.9, 0.1, 1)}


def analyse(mesh):
    vs = [mesh.matrix_world @ v.co for v in mesh.data.vertices]
    y0, y1 = min(v.y for v in vs), max(v.y for v in vs)  # y0 = muzzle end (front), y1 = stock end
    length = y1 - y0
    bins = 40
    bottom = [None] * bins
    top = [None] * bins
    for v in vs:
        i = min(bins - 1, int((v.y - y0) / length * bins))
        bottom[i] = v.z if bottom[i] is None else min(bottom[i], v.z)
        top[i] = v.z if top[i] is None else max(top[i], v.z)
    body = sorted(b for b in bottom if b is not None)[len(bottom) * 3 // 4]  # typical underside of the body
    hang = [(i, body - b) for i, b in enumerate(bottom) if b is not None and body - b > length * 0.06]
    yc = lambda i: y0 + (i + 0.5) / bins * length
    # Pistol grip: the protrusion furthest back that's not the very end (a stock).
    rear = [i for i, d in hang if 0.35 * bins < i < 0.92 * bins]
    front = [i for i, d in hang if i < 0.6 * bins]
    gi = max(rear) if rear else int(0.65 * bins)
    # group the rear handle: take the middle of the run of bins around gi
    run = [i for i in rear if abs(i - gi) <= 3]
    gi = round(sum(run) / len(run)) if run else gi
    grip = Vector((0, yc(gi), body - length * 0.03))
    fores = [i for i in front if abs(i - gi) > 4]
    if fores:
        fi = round(sum(fores) / len(fores))
        fore = Vector((0, yc(fi), body - length * 0.02))
    else:
        fi = max(0, gi - int(0.3 * bins))
        fore = Vector((0, yc(fi), body))
    sight = Vector((0, yc(gi - 2), max(t for t in top[max(0, gi - 6):gi + 1] if t is not None)))
    tip = [v for v in vs if v.y < y0 + length * 0.02]
    muzzle = Vector((0, y0, sum(v.z for v in tip) / len(tip)))
    return {'grip': grip, 'fore': fore, 'sight': sight, 'muzzle': muzzle}


def to_game(p):
    # Blender (x, y, z) → glTF (x, z, -y) → Babylon (-x, z, -y): forward is +z.
    return (round(-p.x, 3), round(p.z, 3), round(-p.y, 3))


out = {}
for code in CODES:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=os.path.join(ROOT, f'assets/models/weapon_{code}.glb'))
    mesh = next(o for o in bpy.context.scene.objects if o.type == 'MESH')
    pts = analyse(mesh)
    out[code] = {k: to_game(v) for k, v in pts.items()}
    for k, p in pts.items():
        bpy.ops.mesh.primitive_uv_sphere_add(radius=0.018, location=p)
        s = bpy.context.active_object
        m = bpy.data.materials.new(k)
        m.use_nodes = True
        m.node_tree.nodes['Principled BSDF'].inputs['Emission Color'].default_value = COLORS[k]
        m.node_tree.nodes['Principled BSDF'].inputs['Emission Strength'].default_value = 3
        s.data.materials.append(m)
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    sc.cycles.device = 'CPU'
    sc.cycles.samples = 12
    sc.render.resolution_x, sc.render.resolution_y = 640, 360
    w = bpy.data.worlds.new('w')
    w.use_nodes = True
    w.node_tree.nodes['Background'].inputs[0].default_value = (0.7, 0.72, 0.75, 1)
    sc.world = w
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam'))
    cam.data.type = 'ORTHO'
    cam.data.ortho_scale = max(mesh.dimensions) * 1.2
    sc.collection.objects.link(cam)
    sc.camera = cam
    cam.location = (3, 0, 0)  # side view: looking along -X, muzzle (-Y) on the right
    cam.rotation_euler = (math.radians(90), 0, math.radians(90))
    sc.render.filepath = os.path.join(OUT, f'grips-{code}.png')
    bpy.ops.render.render(write_still=True)

print('GRIPS = {')
for code, pts in out.items():
    print(f"  {code}: {{ grip: {list(pts['grip'])}, fore: {list(pts['fore'])}, sight: {list(pts['sight'])}, muzzle: {list(pts['muzzle'])} }},")
print('}')
