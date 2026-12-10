"""HUD weapon icons: a flat white side silhouette of each real gun model, muzzle to the right.

  python -I tools/blender/icons.py [code …]   (reads assets/models/weapon_*.glb, and the Hammer's gun_hammer.glb)

Renders each gun orthographically from its left side with Cycles (CPU), every surface a flat
white emitter on a transparent background, and writes assets/hud/icon_<code>.png (trimmed to the
gun, 96 px tall). src/hud/hud.js tints them.

This script writes assets/hud/_raw_<code>.png; trim them into the icons with ImageMagick:
  for c in smg sidearm carbine scattergun longshot hammer; do magick assets/hud/_raw_$c.png -trim +repage \
    -resize x96 -channel RGB -evaluate set 100% +channel assets/hud/icon_$c.png; done; rm assets/hud/_raw_*.png
Re-run both whenever a gun model changes.
"""
import math
import os
import sys

import bpy

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
OUT = os.path.join(ROOT, 'assets/hud')
CODES = sys.argv[1:] or ['smg', 'sidearm', 'carbine', 'scattergun', 'longshot', 'hammer']
# A gun built from parts (tools/blender/gun_build.py) is gun_<code>.glb; the Meshy guns are weapon_<code>.glb.
MODEL = {'hammer': 'gun_hammer.glb'}
os.makedirs(OUT, exist_ok=True)

for code in CODES:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=os.path.join(ROOT, 'assets/models', MODEL.get(code, f'weapon_{code}.glb')))
    meshes = [o for o in bpy.context.scene.objects if o.type == 'MESH']
    white = bpy.data.materials.new('white')
    white.use_nodes = True
    nt = white.node_tree
    nt.nodes.clear()
    em = nt.nodes.new('ShaderNodeEmission')
    em.inputs['Color'].default_value = (1, 1, 1, 1)
    out = nt.nodes.new('ShaderNodeOutputMaterial')
    nt.links.new(em.outputs[0], out.inputs[0])
    for m in meshes:
        m.data.materials.clear()
        m.data.materials.append(white)
    # Bounds in world space (the gun's muzzle points along Blender -Y).
    pts = [m.matrix_world @ v.co for m in meshes for v in m.data.vertices]
    lo = [min(p[i] for p in pts) for i in range(3)]
    hi = [max(p[i] for p in pts) for i in range(3)]
    centre = [(lo[i] + hi[i]) / 2 for i in range(3)]
    length, height = hi[1] - lo[1], hi[2] - lo[2]
    sc = bpy.context.scene
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam'))
    cam.data.type = 'ORTHO'
    cam.data.ortho_scale = max(length, height * 3) * 1.08
    sc.collection.objects.link(cam)
    sc.camera = cam
    # From the gun's left (-X), looking +X: screen right is -Y, so the muzzle points right.
    cam.location = (centre[0] - 5, centre[1], centre[2])
    cam.rotation_euler = (math.radians(90), 0, math.radians(-90))
    sc.render.engine = 'CYCLES'
    sc.cycles.device = 'CPU'
    sc.cycles.samples = 8
    sc.render.film_transparent = True
    sc.render.resolution_x, sc.render.resolution_y = 768, 256
    sc.render.image_settings.file_format = 'PNG'
    sc.render.image_settings.color_mode = 'RGBA'
    sc.render.filepath = os.path.join(OUT, f'_raw_{code}.png')
    bpy.ops.render.render(write_still=True)
    print('rendered', code)
