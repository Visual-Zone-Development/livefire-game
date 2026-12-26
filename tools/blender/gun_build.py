"""A gun from a parts list: numbers first, geometry second (headless Blender, `pip install bpy`).

  python -I tools/blender/gun_build.py hammer [--render out_dir]
      reads concept/guns/hammer.json, writes assets/models/gun_hammer.glb (+ renders if asked)

The guns from the Hammer on are built here instead of coming from Meshy (STYLE.md, "Planned: guns built
from parts"), so every part that moves in an animation is its own piece: the magazine, the bolt, the
trigger, the rockets. The list (concept/guns/<code>.json), in metres: the muzzle toward -Y, up +Z, +X the
gun's right side. (In Blender's own axes, looking down -Y with +Z up, +X is the gun's left: the builder
mirrors x as it reads the list, so the list can say right for right.) The game sees the muzzle at +Z.

  { "code": "hammer", "budget_tris": 12000,
    "parts": [ { "name": "shroud", "type": "box", "at": [x, y, z], "size": [w, d, h], "mat": "gunmetal",
                 "bevel": 0.006, "attach": "receiver", "node": "body" }, ... ],
    "nodes":  { "clip": { "at": [x, y, z], "parent": "body" }, ... },
    "points": { "grip": [x, y, z], "fore": [...], "sight": [...], "muzzle": [...], ... } }

Part types:
  box       size [w, d, h]; "chamfer": [top, bottom] cuts those long edges at 45° (metres);
            "taper": [w, h] scales its front end (-Y), "drop" lowers that end's middle (a sleeve that narrows)
  cylinder  size [w, d, h] of its bounds; "axis" x|y|z, "sides"; "hole": inner diameter (a tube)
  outline   "points": [[y, z], ...] a side-view outline, extruded across "width"
  "cut": [{"at": [x, y, z], "d": 0.07, "axis": "y"}, ...] bores a round hole right through a part
  "rot" (degrees) turns any part about its own centre; "bevel" rounds every edge (2 segments, so
  highlights roll round them); "mirror": true adds its twin at -x.

Nodes are what an animation moves: each part belongs to one ("node", default "body"), and a node hangs
from its parent at its own pivot ("at"). Points are empties the game reads (where the hands go, where
shots leave). Materials (MATS) follow STYLE.md's gun finish: satin gunmetal above, black polymer for
grips and furniture, the accent stripe (its own material, so the game finds it by name, not by colour),
the lit counter, and glass.
"""
import hashlib
import json
import math
import os
import sys

import bpy
import bmesh
from mathutils import Matrix, Vector

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
SPEC = os.path.join(ROOT, 'concept/guns')
OUT = os.path.join(ROOT, 'assets/models')

# name: (base colour, metallic, roughness, emission strength). The stripe is recoloured in the game
# (gun-looks.js: gold on pickups), so its colour here only has to be bright and plain.
MATS = {
    'gunmetal': ((0.08, 0.09, 0.1), 0.85, 0.38, 0),  # satin, a mid grey (#50555a): clearly lighter than the polymer
    'dark': ((0.03, 0.032, 0.035), 0.6, 0.55, 0),  # seams, bezels and backings
    'polymer': ((0.013, 0.014, 0.015), 0.0, 0.75, 0),  # grips, pads, fore-ends (#1e1f21)
    'olive': ((0.055, 0.06, 0.045), 0.2, 0.55, 0),  # the armoured shroud's composite panels: olive-black
    'steel': ((0.22, 0.23, 0.24), 1.0, 0.35, 0),  # bare metal: bolts, levers, rims
    'bore': ((0.01, 0.01, 0.012), 0.0, 0.9, 0),  # the dark inside of a bore
    'stripe': ((1.0, 0.78, 0.27), 0.0, 0.4, 0.6),
    'counter': ((0.25, 0.85, 1.0), 0.0, 0.3, 2.0),
    'glass': ((0.05, 0.12, 0.16), 0.0, 0.05, 0.15),
    'brass': ((0.3, 0.17, 0.065), 0.6, 0.42, 0),  # cartridge cases: a dull brown brass, well short of the pickup gold
    'warhead': ((0.32, 0.33, 0.3), 0.6, 0.45, 0),
}


def material(name):
    if name in bpy.data.materials:
        return bpy.data.materials[name]
    colour, metal, rough, glow = MATS[name]
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    p = m.node_tree.nodes['Principled BSDF']
    p.inputs['Base Color'].default_value = (*colour, 1)
    p.inputs['Metallic'].default_value = metal
    p.inputs['Roughness'].default_value = rough
    if glow:
        p.inputs['Emission Color'].default_value = (*colour, 1)
        p.inputs['Emission Strength'].default_value = glow
    return m


def build_mesh(part):
    """One part's mesh, centred on its own origin (before "at" and "rot")."""
    bm = bmesh.new()
    kind = part.get('type', 'box')
    size = part.get('size', [0.1, 0.1, 0.1])
    if kind == 'box':
        top, bottom = part.get('chamfer', [0, 0])
        chamfer_box(bm, size, top, bottom)
        if 'taper' in part:
            tw, th = part['taper']
            for v in bm.verts:
                if v.co.y < 0:
                    v.co.x *= tw
                    v.co.z = v.co.z * th - part.get('drop', 0)
    elif kind == 'cylinder':
        sides = part.get('sides', 16)
        hole = part.get('hole', 0)
        axis = part.get('axis', 'y')
        if hole:  # a tube: a ring of quads between two circles, pushed out along its length
            k = hole / max(size[0], size[2] if axis == 'y' else size[1])
            outer = [bm.verts.new((0.5 * math.cos(a), 0.5 * math.sin(a), -0.5)) for a in (2 * math.pi * i / sides for i in range(sides))]
            inner = [bm.verts.new((0.5 * k * math.cos(a), 0.5 * k * math.sin(a), -0.5)) for a in (2 * math.pi * i / sides for i in range(sides))]
            ring = [bm.faces.new((outer[i], outer[(i + 1) % sides], inner[(i + 1) % sides], inner[i])) for i in range(sides)]
            ext = bmesh.ops.extrude_face_region(bm, geom=ring)
            bmesh.ops.translate(bm, vec=(0, 0, 1), verts=[g for g in ext['geom'] if isinstance(g, bmesh.types.BMVert)])
        else:
            bmesh.ops.create_cone(bm, cap_ends=True, segments=sides, radius1=0.5, radius2=0.5 * part.get('top', 1), depth=1)
        if axis != 'z':
            turn = Matrix.Rotation(math.pi / 2, 4, 'Y' if axis == 'x' else 'X')
            bmesh.ops.transform(bm, matrix=turn, verts=bm.verts)
        bmesh.ops.scale(bm, vec=size, verts=bm.verts)
    elif kind == 'outline':
        width = part.get('width', 0.04)
        face = bm.faces.new([bm.verts.new((-width / 2, y, z)) for y, z in part['points']])
        ext = bmesh.ops.extrude_face_region(bm, geom=[face])
        bmesh.ops.translate(bm, vec=(width, 0, 0), verts=[g for g in ext['geom'] if isinstance(g, bmesh.types.BMVert)])
    else:
        raise SystemExit(f"{part['name']}: unknown type {kind}")
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(part['name'])
    bm.to_mesh(mesh)
    bm.free()
    return mesh


def chamfer_box(bm, size, top, bottom):
    """Cut a box's long top edges (and bottom ones) at 45°: the armoured-shroud look of the gun family."""
    w, d, h = size
    hw, hd, hh = w / 2, d / 2, h / 2
    # a side section (x, z) with the corners cut, extruded along y
    sec = [(-hw, -hh + bottom), (-hw + bottom, -hh), (hw - bottom, -hh), (hw, -hh + bottom), (hw, hh - top), (hw - top, hh), (-hw + top, hh), (-hw, hh - top)]
    sec = [p for i, p in enumerate(sec) if p != sec[i - 1]]
    face = bm.faces.new([bm.verts.new((x, -hd, z)) for x, z in sec])
    ext = bmesh.ops.extrude_face_region(bm, geom=[face])
    bmesh.ops.translate(bm, vec=(0, d, 0), verts=[g for g in ext['geom'] if isinstance(g, bmesh.types.BMVert)])


def make_part(part, nodes):
    mesh = build_mesh(part)
    mesh.materials.append(material(part.get('mat', 'gunmetal')))
    obj = bpy.data.objects.new(part['name'], mesh)
    bpy.context.scene.collection.objects.link(obj)
    at = Vector(part.get('at', (0, 0, 0)))
    rot = [math.radians(a) for a in part.get('rot', (0, 0, 0))]
    obj.matrix_world = Matrix.Translation(at) @ Matrix.Rotation(rot[2], 4, 'Z') @ Matrix.Rotation(rot[1], 4, 'Y') @ Matrix.Rotation(rot[0], 4, 'X')
    for i, c in enumerate(part.get('cut', [])):
        # a round hole right through, as a boolean (applied before the bevel, so the hole's rim is rounded too)
        bm = bmesh.new()
        bmesh.ops.create_cone(bm, cap_ends=True, segments=c.get('sides', 24), radius1=c['d'] / 2, radius2=c['d'] / 2, depth=1)
        if c.get('axis', 'y') != 'z':
            bmesh.ops.transform(bm, matrix=Matrix.Rotation(math.pi / 2, 4, 'Y' if c.get('axis', 'y') == 'x' else 'X'), verts=bm.verts)
        cm = bpy.data.meshes.new(f"{part['name']}_cut{i}")
        bm.to_mesh(cm)
        bm.free()
        cutter = bpy.data.objects.new(cm.name, cm)
        bpy.context.scene.collection.objects.link(cutter)
        cutter.location = c['at']
        cutter.hide_render = True
        mod = obj.modifiers.new(f'cut{i}', 'BOOLEAN')
        mod.operation = 'DIFFERENCE'
        mod.solver = 'EXACT'
        mod.object = cutter
    bevel = part.get('bevel', 0.0015)
    if bevel > 0:
        mod = obj.modifiers.new('bevel', 'BEVEL')
        mod.width = bevel
        mod.segments = part.get('segments', 2)
        mod.limit_method = 'ANGLE'
        mod.angle_limit = math.radians(40)
        mod.harden_normals = True
    obj.modifiers.new('normals', 'WEIGHTED_NORMAL').keep_sharp = True
    node = nodes[part.get('node', 'body')]
    world = obj.matrix_world.copy()
    obj.parent = node
    obj.matrix_world = world
    return obj


def apply_modifiers(obj):
    bpy.context.view_layer.objects.active = obj
    for o in bpy.context.selected_objects:
        o.select_set(False)
    obj.select_set(True)
    for m in list(obj.modifiers):
        bpy.ops.object.modifier_apply(modifier=m.name)


def mirrored(part):
    twin = dict(part)
    twin['name'] = part['name'] + '_L' if not part['name'].endswith('_R') else part['name'][:-2] + '_L'
    at = part.get('at', [0, 0, 0])
    twin['at'] = [-at[0], at[1], at[2]]
    if 'rot' in part:
        twin['rot'] = [part['rot'][0], -part['rot'][1], -part['rot'][2]]
    if 'cut' in part:
        twin['cut'] = [{**c, 'at': [-c['at'][0], c['at'][1], c['at'][2]]} for c in part['cut']]
    return twin


# Leave room in the vertex colours for polished edges. Compensate in
# the material so broad faces retain the original linear base colour.
EDGE_GAIN = {'dark': 2.15, 'gunmetal': 1.85, 'olive': 1.7, 'steel': 1.25}


def bake_contacts(objects):
    """Short-range occlusion per face corner, isolated to each rigid assembly."""
    from mathutils.bvhtree import BVHTree

    vertices, polygons = [], []
    for obj in objects:
        base = len(vertices)
        vertices.extend(obj.matrix_world @ v.co for v in obj.data.vertices)
        polygons.extend([base + i for i in face.vertices] for face in obj.data.polygons)
    tree = BVHTree.FromPolygons(vertices, polygons)
    # Cosine-weighted hemisphere. Fade out contacts beyond 12 mm.
    rays = []
    for i in range(24):
        r = math.sqrt((i + .5) / 24)
        a = i * 2.399963
        rays.append(Vector((r * math.cos(a), r * math.sin(a), math.sqrt(1 - r*r))))
    for obj in objects:
        mesh = obj.data
        gain = EDGE_GAIN.get(obj.data.materials[0].name, 1)
        colors = mesh.color_attributes.new(name='Contact', type='BYTE_COLOR', domain='CORNER')
        for face in mesh.polygons:
            normal = (obj.matrix_world.to_3x3() @ face.normal).normalized()
            rotate = normal.to_track_quat('Z', 'Y')
            directions = [rotate @ ray for ray in rays]
            center = obj.matrix_world @ face.center
            # Only long, narrow bevels. Leave broad panels and fastener
            # heads alone. The mesh is already in metres at unit scale.
            span = max((mesh.vertices[a].co - mesh.vertices[b].co).length for a, b in face.edge_keys)
            bevel = gain > 1 and span > .009 and face.area < span * .002

            for index in face.loop_indices:
                pos = obj.matrix_world @ mesh.vertices[mesh.loops[index].vertex_index].co
                origin = pos.lerp(center, .04) + normal * .00012
                blocked = 0
                for direction in directions:
                    distance = tree.ray_cast(origin, direction, .012)[3]
                    if distance is not None:
                        blocked += 1 - distance / .012
                shade = max(.22, 1 - 1.45 * blocked / len(rays))
                if bevel:
                    # Polishing varies along a rim and fades inside joints.
                    wear = .65 + .35 * math.sin(pos.x * 217 + pos.y * 173 + pos.z * 291)
                    shade *= 1 + (gain - 1) * wear * shade
                value = shade / gain
                colors.data[index].color = (value, value, value, 1)


def build(code):
    raw = open(os.path.join(SPEC, f'{code}.json'), 'rb').read()
    spec = json.loads(raw)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    root = bpy.data.objects.new(f'gun_{code}', None)
    scene.collection.objects.link(root)
    # the parts list's hash, so a test can tell when the model is older than its list (tests/gun-build.test.mjs)
    root['spec'] = hashlib.sha256(raw).hexdigest()[:16]
    nodes = {'body': bpy.data.objects.new('body', None)}
    scene.collection.objects.link(nodes['body'])
    nodes['body'].parent = root
    # nodes in order, so a parent exists before its children
    pending = dict(spec.get('nodes', {}))
    while pending:
        for name, n in list(pending.items()):
            parent = n.get('parent', 'body')
            if parent not in nodes:
                continue
            e = bpy.data.objects.new(name, None)
            scene.collection.objects.link(e)
            e.matrix_world = Matrix.Translation(Vector((-n['at'][0], n['at'][1], n['at'][2])))
            world = e.matrix_world.copy()
            e.parent = nodes[parent]
            e.matrix_world = world
            nodes[name] = e
            del pending[name]
    parts = []
    for part in spec['parts']:
        # the list's +X is the gun's right; Blender's (muzzle -Y, up +Z) is its left, so turn every part over
        part = {**mirrored(part), 'name': part['name']}
        parts.append(make_part(part, nodes))
        if part.get('mirror'):
            parts.append(make_part(mirrored(part), nodes))
    for name, at in spec.get('points', {}).items():
        e = bpy.data.objects.new(f'pt_{name}', None)
        e.empty_display_size = 0.02
        scene.collection.objects.link(e)
        e.location = (-at[0], at[1], at[2])
        e.parent = root
    bpy.context.view_layer.update()
    for obj in parts:
        apply_modifiers(obj)
    for o in [o for o in scene.objects if '_cut' in o.name and o.type == 'MESH']:
        bpy.data.objects.remove(o)
    # one mesh per node and material keeps draw calls down: join the parts that move together
    # (group every part first: a join deletes the parts it swallows, so `parts` can't be read after one)
    groups = {}
    for p in parts:
        groups.setdefault((p.parent.name, p.data.materials[0].name), []).append(p)
    joined = []
    for (name, mat), group in groups.items():
        bpy.ops.object.select_all(action='DESELECT')
        for p in group:
            p.select_set(True)
        bpy.context.view_layer.objects.active = group[0]
        if len(group) > 1:
            bpy.ops.object.join()
        obj = bpy.context.view_layer.objects.active
        obj.name = f'{name}_{mat}'
        # Project each face in gun space at a consistent grain scale. The
        # UVs stay on the moving parts as the action cycles.
        mesh = obj.data
        uv = mesh.uv_layers.new(name='Finish')
        world = obj.matrix_world
        for face in mesh.polygons:
            normal = world.to_3x3() @ face.normal
            axis = max(range(3), key=lambda i: abs(normal[i]))
            for index in face.loop_indices:
                x, y, z = world @ mesh.vertices[mesh.loops[index].vertex_index].co
                u, v = ((y, z), (x, z), (y, x))[axis]
                uv.data[index].uv = (u / 0.16, v / 0.16)
        joined.append(obj)
    export_options = {}
    if spec.get('bake_contacts'):
        for node in nodes.values():
            solids = [o for o in joined if o.parent == node and o.data.materials[0].name not in ('stripe', 'glass', 'counter')]
            if solids:
                bake_contacts(solids)
        for name, gain in EDGE_GAIN.items():
            mat = bpy.data.materials.get(name)
            if mat:
                base = mat.node_tree.nodes['Principled BSDF'].inputs['Base Color']
                base.default_value = (*(v * gain for v in MATS[name][0]), 1)
        export_options['export_vertex_color'] = 'ACTIVE'
    tris = sum(sum(len(p.vertices) - 2 for p in o.data.polygons) for o in joined)
    budget = spec.get('budget_tris', 12000)
    out = os.path.join(OUT, f'gun_{code}.glb')
    bpy.ops.export_scene.gltf(filepath=out, export_format='GLB', export_yup=True, export_apply=True, export_animations=False, export_extras=True, **export_options)
    size = [max(v) - min(v) for v in zip(*[o.matrix_world @ Vector(c) for o in joined for c in o.bound_box])]
    print(f'{code}: {len(spec["parts"])} parts, {len(nodes)} nodes, {tris} triangles (budget {budget}), {size[0]:.3f} x {size[1]:.3f} x {size[2]:.3f} m -> {out}')
    if tris > budget:
        raise SystemExit(f'{code}: {tris} triangles is over its budget of {budget}')
    return joined


def render(code, folder, views=('side', 'top', 'front', 'hero', 'rear')):
    """Straight-on pictures to check the build against its reference, and a three-quarter hero view."""
    os.makedirs(folder, exist_ok=True)
    scene = bpy.context.scene
    scene.render.engine = 'CYCLES'
    scene.cycles.samples = 48
    scene.cycles.device = 'CPU'
    scene.render.resolution_x, scene.render.resolution_y = 1280, 720
    scene.render.film_transparent = False
    world = bpy.data.worlds.new('studio')
    scene.world = world
    world.use_nodes = True
    world.node_tree.nodes['Background'].inputs['Color'].default_value = (0.55, 0.57, 0.6, 1)
    world.node_tree.nodes['Background'].inputs['Strength'].default_value = 0.6
    for name, rot, energy in (('key', (math.radians(50), 0, math.radians(-35)), 4), ('rim', (math.radians(60), 0, math.radians(150)), 2.5)):
        sun = bpy.data.lights.new(name, 'SUN')
        sun.energy = energy
        o = bpy.data.objects.new(name, sun)
        o.rotation_euler = rot
        scene.collection.objects.link(o)
    cam_data = bpy.data.cameras.new('cam')
    cam = bpy.data.objects.new('cam', cam_data)
    scene.collection.objects.link(cam)
    scene.camera = cam
    meshes = [o for o in scene.objects if o.type == 'MESH']
    corners = [o.matrix_world @ Vector(c) for o in meshes for c in o.bound_box]
    centre = Vector([(min(v) + max(v)) / 2 for v in zip(*corners)])
    length = max(max(v) - min(v) for v in zip(*corners))
    for view in views:
        if view == 'hero':
            cam_data.type = 'PERSP'
            cam_data.lens = 50
            offset = Vector((-1.0, -1.1, 0.55)) * length * 1.45
        else:
            cam_data.type = 'ORTHO'
            cam_data.ortho_scale = length * 1.15
            offset = {'side': Vector((3, 0, 0)), 'top': Vector((0, 0, 3)), 'front': Vector((0, -3, 0)), 'rear': Vector((0, 3, 0))}[view]
        cam.location = centre + offset
        if view == 'top':
            # looking straight down, with the muzzle (-Y) to the left like the side view
            cam.rotation_euler = (0, 0, math.radians(-90))
        else:
            # a camera looks down its -Z with +Y up
            cam.rotation_euler = (-offset).to_track_quat('-Z', 'Y').to_euler()
        scene.render.filepath = os.path.join(folder, f'{code}_{view}.png')
        bpy.ops.render.render(write_still=True)
        print('  rendered', scene.render.filepath)


def main():
    args = sys.argv[1:]
    code = args[0]
    build(code)
    if '--render' in args:
        render(code, args[args.index('--render') + 1])


main()
