"""The game's guns from Meshy's raw models (headless Blender).

  blender -b -P tools/blender/guns.py [-- smg sidearm ...]   (reads assets/models/raw/weapon2_<code>.glb,
                                                            writes assets/models/weapon_<code>.glb)

The guns are Meshy image-to-3D models (meshy-7.1, 4K PBR textures) from the grounded sci-fi concept
sheets in concept/weapons2/scifi (tasks gun2-* in tools/meshy-tasks.json). Each raw model is far
too heavy for a game (millions of triangles, 4K maps), so this:
  - bakes the import's transforms, finds the long axis, and turns the gun so the muzzle points
    forward (-Y in Blender, +Z in the game) and the grip hangs down. The muzzle is the thinner end:
    the cross-section is measured in the last tenth at each end.
  - scales it to its real length (LENGTH), centres it on its bounds
  - decimates to a triangle budget per gun (BUDGET) with the Decimate modifier (collapse)
  - shrinks the textures to 1024 px and exports WebP
"""
import math
import os
import sys

import bpy
from mathutils import Matrix, Vector

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
RAW = os.path.join(ROOT, 'assets/models/raw')
OUT = os.path.join(ROOT, 'assets/models')
LENGTH = {'smg': 0.62, 'sidearm': 0.3, 'carbine': 0.86, 'scattergun': 0.82, 'longshot': 1.3}
BUDGET = {'smg': 12000, 'sidearm': 8000, 'carbine': 14000, 'scattergun': 12000, 'longshot': 14000}
# Parts pressed flat: {code: (height, from, to)}: every vertex above `height` (metres, Blender Z) between
# `from` and `to` along the gun (metres toward the muzzle from its middle) is lowered to `height`.
# The Sidearm's optic sat on the front of its slide and blocked the view down it (owner's call,
# 2026-11-18: no scope on the model); its front and rear sights are outside the range and stay.
FLATTEN = {'sidearm': (0.064, -0.005, 0.132)}
TEX = 1024  # the guns fill a first-person view, and they load lazily now, off the start-up path (512 looked soft up close)


def end_area(verts, axis, side, up):
    """How big the gun's cross-section is in the last tenth of its length at one end."""
    lo = min(v[axis] for v in verts)
    hi = max(v[axis] for v in verts)
    cut = hi - (hi - lo) * 0.1 if side > 0 else lo + (hi - lo) * 0.1
    sel = [v for v in verts if (v[axis] >= cut if side > 0 else v[axis] <= cut)]
    if not sel:
        return 0
    other = [i for i in range(3) if i != axis]
    span = [max(v[i] for v in sel) - min(v[i] for v in sel) for i in other]
    return span[0] * span[1]


def bake_down(high, budget, code):
    """A low-poly copy with fresh UVs and the detailed model's colour, normals and roughness baked onto
    it. Decimating the textured mesh itself tears its UV seams, which smears the texture into specks."""
    bpy.ops.object.select_all(action='DESELECT')
    high.select_set(True)
    bpy.context.view_layer.objects.active = high
    bpy.ops.object.duplicate()
    low = bpy.context.view_layer.objects.active
    tris = sum(len(p.vertices) - 2 for p in low.data.polygons)
    mod = low.modifiers.new('decimate', 'DECIMATE')
    mod.decimate_type = 'COLLAPSE'
    mod.ratio = min(1, budget / tris)
    mod.use_collapse_triangulate = True
    bpy.ops.object.modifier_apply(modifier=mod.name)
    # fresh UVs for the bake
    while low.data.uv_layers:
        low.data.uv_layers.remove(low.data.uv_layers[0])
    low.data.uv_layers.new(name='UVMap')
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.smart_project(angle_limit=math.radians(60), island_margin=0.004)
    bpy.ops.object.mode_set(mode='OBJECT')
    # one material with three images to bake into
    mat = bpy.data.materials.new(f'gun_{code}')
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = nt.nodes['Principled BSDF']
    imgs = {}
    for kind in ('color', 'normal', 'rough'):
        img = bpy.data.images.new(f'{code}_{kind}', TEX, TEX, alpha=False, float_buffer=False)
        if kind != 'color':
            img.colorspace_settings.name = 'Non-Color'
        node = nt.nodes.new('ShaderNodeTexImage')
        node.image = img
        imgs[kind] = node
    low.data.materials.clear()
    low.data.materials.append(mat)
    scene = bpy.context.scene
    scene.render.engine = 'CYCLES'
    scene.cycles.device = 'CPU'
    scene.cycles.samples = 4
    bake = scene.render.bake
    bake.use_selected_to_active = True
    bake.cage_extrusion = 0.004
    bake.max_ray_distance = 0.02
    bake.margin = 4
    bpy.ops.object.select_all(action='DESELECT')
    high.select_set(True)
    low.select_set(True)
    bpy.context.view_layer.objects.active = low
    for kind, btype, extra in (('color', 'DIFFUSE', {'pass_filter': {'COLOR'}}), ('normal', 'NORMAL', {}), ('rough', 'ROUGHNESS', {})):
        nt.nodes.active = imgs[kind]
        bpy.ops.object.bake(type=btype, **extra)
    # wire the baked maps into the low-poly material
    nt.links.new(imgs['color'].outputs['Color'], bsdf.inputs['Base Color'])
    nt.links.new(imgs['rough'].outputs['Color'], bsdf.inputs['Roughness'])
    nmap = nt.nodes.new('ShaderNodeNormalMap')
    nt.links.new(imgs['normal'].outputs['Color'], nmap.inputs['Color'])
    nt.links.new(nmap.outputs['Normal'], bsdf.inputs['Normal'])
    bsdf.inputs['Metallic'].default_value = 0.35
    for img in imgs.values():
        img.image.pack()
    return low


def process(code):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    # Meshy's remesh (a clean low-poly mesh with the texture carried over) when there is one
    remeshed = os.path.join(RAW, f'weapon2_{code}_remesh.glb')
    bpy.ops.import_scene.gltf(filepath=remeshed if os.path.exists(remeshed) else os.path.join(RAW, f'weapon2_{code}.glb'))
    meshes = [o for o in bpy.context.scene.objects if o.type == 'MESH']
    for o in bpy.context.scene.objects:
        o.select_set(o in meshes)
    bpy.context.view_layer.objects.active = meshes[0]
    bpy.ops.object.parent_clear(type='CLEAR_KEEP_TRANSFORM')
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    if len(meshes) > 1:
        bpy.ops.object.join()
    mesh = bpy.context.view_layer.objects.active
    for o in list(bpy.context.scene.objects):
        if o != mesh:
            bpy.data.objects.remove(o)

    verts = [v.co.copy() for v in mesh.data.vertices]
    dims = [max(v[i] for v in verts) - min(v[i] for v in verts) for i in range(3)]
    long_axis = max(range(3), key=lambda i: dims[i])
    up_axis = 2 if long_axis != 2 else 1  # glTF Y-up arrives as Blender Z-up
    muzzle = 1 if end_area(verts, long_axis, 1, up_axis) < end_area(verts, long_axis, -1, up_axis) else -1
    # Build a rotation taking (muzzle direction, up) to (-Y, +Z).
    f = Vector((0, 0, 0)); f[long_axis] = muzzle
    u = Vector((0, 0, 0)); u[up_axis] = 1
    s = f.cross(u)
    src = Matrix((f, u, s)).transposed()
    fd, ud = Vector((0, -1, 0)), Vector((0, 0, 1))
    dst = Matrix((fd, ud, fd.cross(ud))).transposed()
    R = (dst @ src.inverted()).to_4x4()
    scale = LENGTH[code] / dims[long_axis]
    mesh.data.transform(R @ Matrix.Scale(scale, 4))
    co = [v.co for v in mesh.data.vertices]
    c = [(min(v[i] for v in co) + max(v[i] for v in co)) / 2 for i in range(3)]
    mesh.data.transform(Matrix.Translation((-c[0], -c[1], -c[2])))
    if code in FLATTEN:
        top, a, b = FLATTEN[code]
        for v in mesh.data.vertices:
            if a <= -v.co.y <= b and v.co.z > top:
                v.co.z = top

    tris = sum(len(p.vertices) - 2 for p in mesh.data.polygons)
    if tris > BUDGET[code] * 2:
        high = mesh
        mesh = bake_down(high, BUDGET[code], code)
        bpy.data.objects.remove(high)
    for img in bpy.data.images:
        if img.size[0] > TEX:
            img.scale(TEX, TEX)
    after = sum(len(p.vertices) - 2 for p in mesh.data.polygons)
    mesh.name = f'weapon_{code}'
    path = os.path.join(OUT, f'weapon_{code}.glb')
    bpy.ops.export_scene.gltf(
        filepath=path, export_format='GLB', export_image_format='WEBP', export_image_quality=85,
        export_animations=False, export_skins=False, export_yup=True, export_apply=False
    )
    d = mesh.dimensions
    print(f'  {code}: {tris} -> {after} triangles, {d.x:.2f} x {d.y:.2f} x {d.z:.2f} m, muzzle end {"+" if muzzle > 0 else "-"}{"XYZ"[long_axis]}, {os.path.getsize(path) / 1e6:.2f} MB')


def main():
    argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    for code in argv or LENGTH:
        process(code)


main()
