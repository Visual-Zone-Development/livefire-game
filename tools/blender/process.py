"""Turn Meshy's raw models into the game's GLBs (headless Blender via the `bpy` module).

  python -I tools/blender/process.py [all|soldier|weapons] [--from soldier2]
                                                 (reads assets/models/raw/, writes assets/models/)

--from picks which Meshy soldier to ship as soldier.glb (raw/<name>_animations.glb); the default is
the first one (raw/soldier_animations.glb). The current soldier is the dense Breacher: --from soldier3
(Meshy tasks soldier3*: generated without a triangle cap, remeshed to 36,000, rigged, animated).

Soldier (raw/soldier_animations.glb: mesh, 24-bone rig, 10 clips):
  - drops Meshy's helper sphere, renames clips to the game's names, adds strafe_right by mirroring
    strafe_left across the body
  - adds a 5,000-triangle LOD (soldier_lod1) on the same skeleton
  - 1024 px WebP textures; saves the base colour to raw/soldier_red.png for tools/tint_blue.py,
    which writes the Blue team's texture (soldier_blue.webp)
Weapons (raw/weapon_*.glb, 1.9 m long, muzzle along -X):
  - scaled to real length, turned so the muzzle points forward (+Z in the game), centred,
    512 px WebP textures

Axes: Blender -Y exports as glTF +Z, which is forward in the game (Babylon), so models face -Y here.
"""
import math
import os
import sys

import bpy
from mathutils import Matrix, Quaternion

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
RAW = os.path.join(ROOT, 'assets/models/raw')
OUT = os.path.join(ROOT, 'assets/models')

CLIPS = {
    'Idle': 'idle', 'Run_and_Shoot': 'run', 'Rifle_Charge': 'sprint', 'Walk_Backward_with_Gun': 'run_back',
    'Walk_Left_with_Gun': 'strafe_left', 'Cautious_Crouch_Walk_Forward': 'crouch_walk', 'Regular_Jump': 'jump',
    'slide_light': 'slide', 'Gunshot_Reaction': 'hit', 'Shot_and_Fall_Backward': 'death'
}
PALE_ABOVE, PALE_SPREAD, PALE_TO = 0.6, 0.25, 0.8  # the soldier's off-white plates: how pale, how grey, and what they're scaled to
PAINT_MUTE, PAINT_TO = 0.14, 0.9  # the team paint: how far toward grey, and how much darker
# The soldier's surface detail (surface_detail): crease shade, edge wear, grooves, patches and grain
AO_SIZE, AO_SAMPLES, AO_BLACK, AO_STRENGTH = 1024, 32, 0.25, 0.6
EDGE_FROM, GROOVE, GRAIN = 0.02, 0.28, 0.035
# The battle-worn finish (owner, 2026-12-05: option B of four painted on the model and shown in the game).
DEEP_BONES = ('LeftLeg', 'RightLeg', 'LeftArm', 'RightArm', 'Hips', 'LeftForeArm', 'RightForeArm')  # limbs and belt take a deeper shade, so helmet and chest lead
DEEP_GREY, DEEP_TO = 0.12, 0.62  # the deeper shade: how far toward grey, and how dark
PALE_TINT = (0.80, 0.79, 0.76)  # off-white plates: a warm light grey
FALLOFF = 0.12  # how much darker the feet are than the head
# The helmet's slit, in the rest pose (metres: half its width, bottom, top, and how far forward of the
# head's middle): everything in it that isn't team paint becomes black glass, which the game's visor glow
# is drawn on (src/render/soldier-looks.js VISOR; Meshy painted a grey band there).
VISOR_GLASS = {'half': 0.095, 'low': 1.585, 'high': 1.672, 'front': 0.05, 'to': 0.02, 'rough': 0.25}
ROUGH = {'paint': 0.5, 'pale': 0.42, 'under': 0.82, 'chip': 0.32}
CHIP_EDGE, CHIP_PATCH, CHIP_ZONE, CHIP_GROW = 0.45, 0.68, 0.45, 0.3  # chips: how sharp an edge, how few of an edge's stretches, how much of the armour is knocked about at all, how far they spread from the edge
BARE = (0.19, 0.2, 0.22)  # bare metal under the paint
SCRATCHES, SCRATCH_LEN = 900, (8, 46)  # strokes over the texture sheet, and their length in texels
DUST_BELOW, DUST, DUST_TO = 0.55, 0.75, (0.36, 0.33, 0.29)  # dust from the ground up: below this height (m), how strong, what colour
ARM_BAND = (0.3, 0.86)  # the team-colour band on each forearm, as fractions of the way from elbow to wrist
ROUGH_FLOOR = 0.6  # the soldier's glossiest surface after the lift (0 mirror, 1 chalk)
WEAPON_LENGTH = {'smg': 0.62, 'sidearm': 0.3, 'carbine': 0.86, 'scattergun': 0.82, 'longshot': 1.3}


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def shrink_images(px):
    for img in bpy.data.images:
        if img.size[0] > px:
            img.scale(px, px)


def export(path, animations):
    bpy.ops.export_scene.gltf(
        filepath=path, export_format='GLB', export_image_format='WEBP', export_image_quality=82,
        export_animations=animations, export_animation_mode='ACTIONS', export_force_sampling=True,
        export_skins=animations, export_yup=True, export_apply=False, export_draco_mesh_compression_enable=False
    )
    print('wrote', os.path.relpath(path, ROOT), f'{os.path.getsize(path) / 1e6:.2f} MB')


def flip_name(n):
    if n.startswith('Left'):
        return 'Right' + n[4:]
    if n.startswith('Right'):
        return 'Left' + n[5:]
    return n


def mirror_action(src, name):
    """Mirror a clip across the body's left/right: swap Left*/Right* bones and flip rotations.

    For a rig whose bones are symmetric about the armature's X axis, a mirrored pose swaps the
    two sides, negates x location, and flips quaternion (w, x, y, z) to (w, x, -y, -z).
    """
    dst = src.copy()
    dst.name = name
    for fc in action_fcurves(dst):
        path = fc.data_path
        if 'pose.bones["' in path:
            bone = path.split('"')[1]
            fc.data_path = path.replace(f'["{bone}"]', f'["{flip_name(bone)}"]')
        prop = path.rsplit('.', 1)[-1]
        neg = (prop == 'location' and fc.array_index == 0) or (prop == 'rotation_quaternion' and fc.array_index in (2, 3)) or (prop == 'rotation_euler' and fc.array_index in (1, 2))
        if neg:
            for k in fc.keyframe_points:
                k.co[1] = -k.co[1]
                k.handle_left[1] = -k.handle_left[1]
                k.handle_right[1] = -k.handle_right[1]
    return dst


def in_place(arm, action):
    """Cancel the clip's horizontal root travel (the game moves the soldier), keeping the vertical bob."""
    sc = bpy.context.scene
    arm.animation_data.action = action
    pb = arm.pose.bones['Hips']
    to_local = (arm.matrix_world.to_3x3() @ pb.bone.matrix_local.to_3x3()).inverted()
    f0, f1 = int(action.frame_range[0]), int(action.frame_range[1])
    sc.frame_set(f0)
    start = (arm.matrix_world @ pb.head).copy()
    fixes = {}
    for f in range(f0, f1 + 1):
        sc.frame_set(f)
        now = arm.matrix_world @ pb.head
        d = now - start
        d.z = 0
        fixes[f] = pb.location - to_local @ d
    curves = action_fcurves(action)
    for i in range(3):
        fc = next((c for c in curves if c.data_path == 'pose.bones["Hips"].location' and c.array_index == i), None)
        if not fc:
            continue
        for k in fc.keyframe_points:
            f = int(round(k.co[0]))
            if f in fixes:
                k.co[1] = fixes[f][i]
                k.handle_left[1] = k.handle_right[1] = k.co[1]
        fc.update()


def action_fcurves(action):
    if hasattr(action, 'fcurves') and len(action.fcurves):
        return list(action.fcurves)
    return [c for layer in action.layers for strip in layer.strips for bag in strip.channelbags for c in bag.fcurves]


def surface_detail(body, arm, base, px, rough, rp, np, maps):
    """The soldier's battle-worn paint, written into the colour (px) and roughness and metal (rp) pixels:
    two tones of the team colour, shade in the creases between plates (baked), panel lines (from the
    normal map), paint chipped to bare metal on raised edges, scratches, dust from the ground up, and a
    fine grain. maps: texel_maps(), where each texel is on the body."""
    n = base.size[0]
    m = rough.size[0]

    def resized(a, to):  # nearest-neighbour by whole steps (the maps are powers of two)
        k = a.shape[0] // to
        return a.reshape(to, k, to, k).mean((1, 3)) if k >= 1 else np.kron(a, np.ones((to // a.shape[0],) * 2, dtype=a.dtype))

    def blur(a, r):
        for axis in (0, 1):
            c = np.cumsum(np.pad(a, [(r + 1, r) if i == axis else (0, 0) for i in (0, 1)], mode='edge'), axis=axis)
            a = (np.take(c, range(2 * r + 1, c.shape[axis]), axis) - np.take(c, range(0, c.shape[axis] - 2 * r - 1), axis)) / (2 * r + 1)
        return a

    # 1. Ambient occlusion, baked in the rest pose onto the model's own UVs.
    ao_img = bpy.data.images.new('ao_bake', AO_SIZE, AO_SIZE)
    mat = body.data.materials[0]
    node = mat.node_tree.nodes.new('ShaderNodeTexImage')
    node.image = ao_img
    mat.node_tree.nodes.active = node
    scene = bpy.context.scene
    scene.render.engine = 'CYCLES'
    scene.cycles.device = 'CPU'
    scene.cycles.samples = AO_SAMPLES
    pose = arm.data.pose_position
    arm.data.pose_position = 'REST'
    for o in bpy.context.scene.objects:
        o.select_set(o is body)
        if o.type == 'MESH' and o is not body:
            o.hide_render = True  # the LOD copy would shadow the body
    bpy.context.view_layer.objects.active = body
    bpy.ops.object.bake(type='AO', margin=8)
    arm.data.pose_position = pose
    for o in bpy.context.scene.objects:
        o.hide_render = False
    ao = np.array(ao_img.pixels[:], dtype=np.float32).reshape(AO_SIZE, AO_SIZE, 4)[..., 0]
    mat.node_tree.nodes.remove(node)
    bpy.data.images.remove(ao_img)
    ao = resized(np.clip((ao - AO_BLACK) / (1 - AO_BLACK), 0, 1), n)
    shade = 1 - AO_STRENGTH * (1 - ao)

    # 2. Edges and grooves from the normal map: where its normals fan out the surface is a raised
    # edge, where they fold in it is a groove.
    nimg = next(i for i in bpy.data.images if 'normal' in i.name.lower())
    nm = np.array(nimg.pixels[:], dtype=np.float32).reshape(nimg.size[1], nimg.size[0], 4)
    nx, ny = nm[..., 0] * 2 - 1, nm[..., 1] * 2 - 1
    curve = blur(np.gradient(nx, axis=1) + np.gradient(ny, axis=0), 1)
    curve = resized(curve, n) if curve.shape[0] != n else curve
    rnd = np.random.default_rng(7)
    patch = blur(np.kron(rnd.random((n // 32, n // 32), dtype=np.float32), np.ones((32, 32), dtype=np.float32)), 12)
    patch = (patch - patch.min()) / (patch.max() - patch.min())  # wear comes in patches, not on every edge alike
    fine = blur(rnd.random((n, n), dtype=np.float32), 1) - 0.5
    groove = np.clip((-curve - EDGE_FROM) / (2 * EDGE_FROM), 0, 1)

    def noise(cell, soft):
        a = blur(np.kron(rnd.random((n // cell, n // cell), dtype=np.float32), np.ones((cell, cell), dtype=np.float32)), soft)
        return (a - a.min()) / (a.max() - a.min())

    rgb = px[:, :3].reshape(n, n, 3)
    hi, lo = rgb.max(2), rgb.min(2)
    paint = (hi - lo > 0.4 * hi) & (hi > 0.2)
    pale = (hi > 0.55) & (hi - lo < 0.25 * hi)
    under = ~paint & ~pale  # the dark undersuit, gloves and boots
    armour = paint | pale
    height = maps['pos'][..., 2]
    # two tones of the team colour, warm off-white plates, a soft weave on the undersuit
    deep = paint & maps['on'](DEEP_BONES)
    grey = rgb.mean(2, keepdims=True)
    rgb[deep] = (rgb + (grey - rgb) * DEEP_GREY)[deep] * DEEP_TO
    rgb[pale] *= np.array(PALE_TINT, dtype=np.float32)
    rgb[under] *= (0.9 + 0.25 * fine)[under][:, None]
    # creases, panel lines, a falloff toward the feet, a fine grain
    rgb *= (shade * (1 - GROOVE * np.clip(groove * 1.2, 0, 1)) * (1 - FALLOFF + FALLOFF * np.clip(height / 1.8, 0, 1)) * (1 + GRAIN * fine))[..., None]
    rough_n = np.where(paint, ROUGH['paint'], np.where(pale, ROUGH['pale'], ROUGH['under'])).astype(np.float32)
    rough_n += 0.2 * groove + 0.06 * (patch - 0.5)
    metal_n = np.zeros((n, n), dtype=np.float32)
    # chips: paint knocked off raised edges down to bare metal, in patches, with primer showing round them
    sharp = (np.clip((curve - EDGE_FROM) / EDGE_FROM, 0, 1) > CHIP_EDGE) & (noise(8, 3) > CHIP_PATCH) & (noise(128, 40) > CHIP_ZONE) & armour
    chip = (blur(sharp.astype(np.float32), 2) > CHIP_GROW) & armour  # grown from the edge, so they are flakes and not hairlines
    halo = np.clip(blur(chip.astype(np.float32), 2) * 1.6, 0, 1) * armour * 0.5
    rgb += (rgb * 0.5 + 0.33 - rgb) * halo[..., None]
    rgb[chip] = BARE
    metal_n[chip] = 1
    rough_n[chip] = ROUGH['chip']
    # scratches: short straight strokes
    scratch = np.zeros((n, n), dtype=np.float32)
    for _ in range(SCRATCHES):
        x0, y0, length, turn, strength = rnd.integers(0, n), rnd.integers(0, n), rnd.integers(*SCRATCH_LEN), rnd.uniform(0, 6.283), rnd.uniform(0.35, 0.85)
        t = np.arange(length)
        scratch[np.clip((y0 + t * np.sin(turn)).astype(int), 0, n - 1), np.clip((x0 + t * np.cos(turn)).astype(int), 0, n - 1)] = strength
    scratch *= armour
    rgb += (rgb * 0.55 + 0.3 - rgb) * (scratch * 0.7)[..., None]
    rough_n -= 0.15 * scratch
    # dust from the ground up, grime in the creases, broad uneven patches
    dust = np.clip((DUST_BELOW - height) / DUST_BELOW, 0, 1) ** 1.3 * (0.55 + 0.6 * noise(64, 20))
    k = np.clip(dust * DUST, 0, 0.7)[..., None]
    rgb += (np.array(DUST_TO, dtype=np.float32) - rgb) * k
    rough_n += 0.25 * dust
    rgb *= (1 - 0.3 * np.clip(1 - shade, 0, 1) - 0.2 * groove - 0.12 * (noise(128, 40) - 0.5))[..., None]
    # the visor: black glass across the whole slit
    at = maps['pos']
    v = VISOR_GLASS
    glass = ~paint & maps['on'](('Head', 'headfront', 'head_end')) & (np.abs(at[..., 0]) < v['half']) & (at[..., 2] > v['low']) & (at[..., 2] < v['high']) & (at[..., 1] < -v['front'])
    rgb[glass] = v['to']
    rough_n[glass] = v['rough']
    metal_n[glass] = 0
    np.clip(rgb, 0, 1, out=rgb)
    rp[:, 1] = resized(np.clip(rough_n, 0.25, 1), m).ravel()  # glTF: roughness is green, metal blue
    rp[:, 2] = resized(metal_n, m).ravel()
    print(f'surface detail: chips on {float(chip.mean()) * 100:.2f}% of texels, deeper shade on {float(deep.mean()) * 100:.1f}%')


def texel_maps(body, arm, size, np):
    """For each texel of the model's UVs, in the rest pose: where it is on the body (metres, z up) and
    which bone it follows most. Lets paint be placed by where it is on the soldier, not on the sheet."""
    names = {g.index: g.name for g in body.vertex_groups}
    order = sorted(set(names.values()))
    attr = body.data.color_attributes.new('bone', 'FLOAT_COLOR', 'CORNER')
    for poly in body.data.polygons:
        v = body.data.vertices[poly.vertices[0]]
        g = max(v.groups, key=lambda x: x.weight) if v.groups else None
        for li in poly.loop_indices:
            attr.data[li].color = ((order.index(names[g.group]) + 1) / 64 if g else 0, 0, 0, 1)
    scene = bpy.context.scene
    scene.render.engine = 'CYCLES'
    scene.cycles.device = 'CPU'
    scene.cycles.samples = 1
    pose = arm.data.pose_position
    arm.data.pose_position = 'REST'
    for o in scene.objects:
        o.select_set(o is body)
    bpy.context.view_layer.objects.active = body
    real = body.data.materials[0]

    def bake(kind):
        img = bpy.data.images.new('texel_' + kind, size, size, float_buffer=True, is_data=True)
        tmp = bpy.data.materials.new('texel')
        tmp.use_nodes = True
        nt = tmp.node_tree
        nt.nodes.clear()
        emit, out, tex = (nt.nodes.new(t) for t in ('ShaderNodeEmission', 'ShaderNodeOutputMaterial', 'ShaderNodeTexImage'))
        if kind == 'bone':
            src = nt.nodes.new('ShaderNodeAttribute')
            src.attribute_name = 'bone'
            sock = src.outputs['Color']
        else:
            sock = nt.nodes.new('ShaderNodeNewGeometry').outputs['Position']
        nt.links.new(sock, emit.inputs['Color'])
        nt.links.new(emit.outputs['Emission'], out.inputs['Surface'])
        tex.image = img
        nt.nodes.active = tex
        body.data.materials[0] = tmp
        bpy.ops.object.bake(type='EMIT', margin=0 if kind == 'bone' else 6)
        body.data.materials[0] = real
        got = np.array(img.pixels[:], dtype=np.float32).reshape(size, size, 4)
        bpy.data.materials.remove(tmp)
        bpy.data.images.remove(img)
        return got

    pos = bake('pos')[..., :3]
    bone = np.rint(bake('bone')[..., 0] * 64).astype(np.int16)
    arm.data.pose_position = pose
    body.data.color_attributes.remove(body.data.color_attributes['bone'])
    return {'pos': pos, 'on': lambda bones: np.isin(bone, [order.index(b) + 1 for b in bones if b in order])}


def forearm_band(body, arm, size, np):
    """Which texels are the band of each forearm that takes the team colour (owner, 2026-12-05: "can
    we make the arms show the team color a bit"). Baked from the mesh onto its UVs: how far along the
    forearm each point is, so the band's ends are clean rings whatever the triangles do."""
    attr = body.data.color_attributes.new('band', 'FLOAT_COLOR', 'POINT')
    names = {g.index: g.name for g in body.vertex_groups}
    ends = {}
    for side in ('Left', 'Right'):
        a = arm.matrix_world @ arm.data.bones[f'{side}ForeArm'].head_local
        b = arm.matrix_world @ arm.data.bones[f'{side}Hand'].head_local
        ends[f'{side}ForeArm'] = (a, b - a)
    for v in body.data.vertices:
        g = max(v.groups, key=lambda x: x.weight) if v.groups else None
        e = ends.get(names.get(g.group, '')) if g else None
        if e:
            t = (body.matrix_world @ v.co - e[0]).dot(e[1]) / e[1].length_squared
            attr.data[v.index].color = (min(max(t, 0), 1), 1, 0, 1)
        else:
            attr.data[v.index].color = (0, 0, 0, 1)
    img = bpy.data.images.new('band_bake', size, size, float_buffer=True, is_data=True)
    real = body.data.materials[0]
    tmp = bpy.data.materials.new('band')
    tmp.use_nodes = True
    nt = tmp.node_tree
    nt.nodes.clear()
    src, emit, out, tex = (nt.nodes.new(t) for t in ('ShaderNodeAttribute', 'ShaderNodeEmission', 'ShaderNodeOutputMaterial', 'ShaderNodeTexImage'))
    src.attribute_name = 'band'
    nt.links.new(src.outputs['Color'], emit.inputs['Color'])
    nt.links.new(emit.outputs['Emission'], out.inputs['Surface'])
    tex.image = img
    nt.nodes.active = tex
    body.data.materials[0] = tmp
    scene = bpy.context.scene
    scene.render.engine = 'CYCLES'
    scene.cycles.device = 'CPU'
    scene.cycles.samples = 1
    for o in scene.objects:
        o.select_set(o is body)
    bpy.context.view_layer.objects.active = body
    bpy.ops.object.bake(type='EMIT', margin=4)
    body.data.materials[0] = real
    got = np.array(img.pixels[:], dtype=np.float32).reshape(size, size, 4)
    bpy.data.materials.remove(tmp)
    bpy.data.images.remove(img)
    body.data.color_attributes.remove(body.data.color_attributes['band'])
    return ((got[..., 1] > 0.5) & (got[..., 0] > ARM_BAND[0]) & (got[..., 0] < ARM_BAND[1])).ravel()


def soldier(src='soldier'):
    reset()
    bpy.ops.import_scene.gltf(filepath=os.path.join(RAW, f'{src}_animations.glb'))
    for o in list(bpy.data.objects):
        if o.type == 'MESH' and sum(len(p.vertices) - 2 for p in o.data.polygons) < 1000:
            bpy.data.objects.remove(o, do_unlink=True)  # Meshy's helper sphere
    arm = next(o for o in bpy.context.scene.objects if o.type == 'ARMATURE')
    body = max((o for o in bpy.context.scene.objects if o.type == 'MESH'), key=lambda o: len(o.data.polygons))
    body.name = 'soldier_lod0'
    for a in list(bpy.data.actions):
        a.name = CLIPS.get(a.name, a.name)
        a.use_fake_user = True
    for a in list(bpy.data.actions):
        in_place(arm, a)
    if 'strafe_left' in bpy.data.actions:
        mirror_action(bpy.data.actions['strafe_left'], 'strafe_right').use_fake_user = True

    # LOD: a decimated copy on the same skeleton.
    lod = body.copy()
    lod.data = body.data.copy()
    lod.name = 'soldier_lod1'
    bpy.context.scene.collection.objects.link(lod)
    tris = sum(len(p.vertices) - 2 for p in body.data.polygons)
    dec = lod.modifiers.new('decimate', 'DECIMATE')
    dec.ratio = 5000 / tris
    # Decimate must run before the armature deform: move it to the top and apply it.
    bpy.context.view_layer.objects.active = lod
    while lod.modifiers.find('decimate') > 0:
        bpy.ops.object.modifier_move_up(modifier='decimate')
    bpy.ops.object.modifier_apply(modifier='decimate')
    print('LOD triangles', sum(len(p.vertices) - 2 for p in lod.data.polygons))

    print('objects', [(o.name, o.type) for o in bpy.data.objects])
    # Colour and normals carry the armour's detail (the normal map is baked from Meshy's dense model),
    # so they keep 2048 px; metal and roughness are fine at 1024.
    for img in bpy.data.images:
        px = 2048 if ('baseColor' in img.name or 'normal' in img.name.lower() or img.name.startswith('texture_0') and 'rough' not in img.name) else 1024
        if img.size[0] > px:
            img.scale(px, px)
    print('images', [(i.name, tuple(i.size)) for i in bpy.data.images if i.size[0]])
    # The off-white accent plates (pauldrons, forearms, knee caps, crest) come out of Meshy near pure
    # white, which the game's tone mapping and bloom burn out to a flat glare: bring them down to a
    # light warm grey. Only pale, unsaturated texels; the team paint and the dark undersuit are untouched.
    import numpy as np
    base = next(i for i in bpy.data.images if 'baseColor' in i.name or i.name == 'texture_0')
    px = np.array(base.pixels[:], dtype=np.float32).reshape(-1, 4)
    hi, lo = px[:, :3].max(1), px[:, :3].min(1)
    pale = (hi > PALE_ABOVE) & (hi - lo < PALE_SPREAD * hi)
    # A band of each forearm takes the team colour, keeping the plate's own light and dark.
    paint = (hi - lo > 0.45 * hi) & (hi > 0.2)
    band = forearm_band(body, arm, base.size[0], np) & pale
    px[band, :3] = np.median(px[paint, :3], axis=0) * (hi[band] / np.median(hi[pale]))[:, None]
    pale &= ~band
    hi, lo = px[:, :3].max(1), px[:, :3].min(1)
    print(f'forearm band: {band.mean() * 100:.2f}% of texels')
    px[pale, :3] *= PALE_TO
    # The team paint comes out a pure, even orange-red, like moulded plastic: pull it a little toward
    # grey and down, so it sits as paint on armour. Mild, so the team still reads at range.
    paint = (hi - lo > 0.45 * hi) & (hi > 0.2)
    grey = px[:, :3].mean(1, keepdims=True)
    px[paint, :3] = (px[paint, :3] + (grey[paint] - px[paint, :3]) * PAINT_MUTE) * PAINT_TO
    print(f'pale accents toned: {pale.mean() * 100:.1f}% of texels')
    # Meshy's roughness for this soldier is glossy all over (median 0.25), which reads as toy plastic
    # under the studio light: lift it to matte painted armour, keeping the map's own variation.
    rough = next(i for i in bpy.data.images if 'rough' in i.name.lower())
    rp = np.array(rough.pixels[:], dtype=np.float32).reshape(-1, 4)
    rp[:, 1] = ROUGH_FLOOR + (1 - ROUGH_FLOOR) * rp[:, 1]  # glTF: roughness is the green channel
    surface_detail(body, arm, base, px, rough, rp, np, texel_maps(body, arm, base.size[0], np))
    base.pixels[:] = px.ravel()
    rough.pixels[:] = rp.ravel()
    print(f'roughness lifted: median {float(np.median(rp[:, 1])):.2f}')
    # Each action is exported as its own clip; NLA tracks would merge them, so clear any.
    arm.animation_data.action = bpy.data.actions['idle']
    export(os.path.join(OUT, 'soldier.glb'), True)

    # Blue team base colour: re-tint the team paint.
    base = next(i for i in bpy.data.images if 'baseColor' in i.name or i.name == 'texture_0')
    base.filepath_raw = os.path.join(RAW, 'soldier_red.png')  # tools/tint_blue.py makes soldier_blue.webp from it
    base.file_format = 'PNG'
    base.save()


def weapons():
    for code, length in WEAPON_LENGTH.items():
        reset()
        bpy.ops.import_scene.gltf(filepath=os.path.join(RAW, f'weapon_{code}.glb'))
        mesh = next(o for o in bpy.context.scene.objects if o.type == 'MESH')
        # Bake the import's transforms, then turn the muzzle (-X) to face -Y (the game's forward).
        bpy.context.view_layer.objects.active = mesh
        for o in bpy.context.scene.objects:
            o.select_set(o == mesh)
        bpy.ops.object.parent_clear(type='CLEAR_KEEP_TRANSFORM')
        bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
        long_axis = max(range(3), key=lambda i: mesh.dimensions[i])
        s = length / mesh.dimensions[long_axis]
        mesh.data.transform(Matrix.Rotation(math.radians(90), 4, 'Z') @ Matrix.Scale(s, 4))
        # Centre it on its bounds.
        xs = [v.co for v in mesh.data.vertices]
        c = [(min(v[i] for v in xs) + max(v[i] for v in xs)) / 2 for i in range(3)]
        mesh.data.transform(Matrix.Translation((-c[0], -c[1], -c[2])))
        for o in list(bpy.context.scene.objects):
            if o != mesh:
                bpy.data.objects.remove(o)
        mesh.name = f'weapon_{code}'
        shrink_images(512)
        export(os.path.join(OUT, f'weapon_{code}.glb'), False)


if __name__ == '__main__':
    os.makedirs(OUT, exist_ok=True)
    # python -I process.py …, or with the Blender app: blender -b -P process.py -- …
    argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else sys.argv[1:]
    src = argv[argv.index('--from') + 1] if '--from' in argv else 'soldier'
    which = argv[0] if argv and not argv[0].startswith('--') else 'all'
    if which in ('all', 'soldier'):
        soldier(src)
    if which in ('all', 'weapons'):
        weapons()
