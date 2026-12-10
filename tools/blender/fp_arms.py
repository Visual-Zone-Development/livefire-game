"""First-person arms: the soldier's own armoured arms with posed, fingered glove hands, in jointed pieces.

  blender -b -P tools/blender/fp_arms.py -- <path to "FPS ARMS RIG 1.fbx"> [--render <dir>]

Each arm is three pieces with their own pivots, so the game can fix the hand on a gun and bend
the arm back to the shoulder (src/render/viewmodel.js):
  hand     a glove skinned to the hand's own finger bones (hand_rig: the palm at its origin), with the
           finger poses below as one-frame animations (grip, trigger, open, fore, grab), which the game
           reads once and blends between (render/finger-poses.js)
  forearm  the soldier's own armoured forearm; pivot at the wrist
  upper    the soldier's own upper arm; pivot at the elbow
  shoulder a marker where the upper arm ends

The forearm and upper arm are cut from the soldier (assets/models/soldier.glb), so they match the body
other players see and use its texture (so the Blue texture applies). The soldier's hands have no
finger bones, so each hand comes from a CC0 rig ("fps arms (rigged only)" by para, OpenGameArt, mesh
from MakeHuman; not kept in the repo: download https://opengameart.org/sites/default/files/fps%20arms.7z
and pass the extracted FBX), kept skinned to its hand and finger bones and drawn as a black glove.

Everything is written in one defined frame, the same for every gun (game axes: x right, y up, z forward):
  - knuckles forward: the line from the wrist to the knuckles is +z, and the forearm runs back along -z
  - palm inward: the right hand's palm faces -x (left), the left hand's faces +x, like a handshake
  - the forearm's upper side is up
So a hand with no extra turn already sits like a hand on a pistol grip, and GRIPS (src/core/tuning.js)
only holds each gun's small adjustments (and a quarter turn for a palm-up hold under a fore-end).

Writes assets/models/fp_arm_right.glb and fp_arm_left.glb.
"""
import math
import os
import sys

import bpy  # must come first: it makes bmesh and mathutils importable
import bmesh
from mathutils import Euler, Matrix, Vector

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
OUT = os.path.join(ROOT, 'assets/models')
argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
RIG = argv[0]
RENDER = argv[argv.index('--render') + 1] if '--render' in argv else None
POSE_CLIP = 'run'
GLOVE = (0.05, 0.055, 0.065, 1)
# The armoured arm is drawn a little slimmer than the body's (this close to the eye it fills the view),
# its cut ends are closed, and a dark undersuit ball sits in the elbow so the pieces never show a gap.
SLIM, ELBOW_BALL = 0.8, 0.9
# Finger curl per joint (degrees about each bone's own X axis), and the palm's, for each named pose. Every
# pose is written on both hands; the game picks them by name (FEEL.fingers in src/core/tuning.js).
POSES = {
    'grip': {'f_index': (25, 35, 20), 'f_middle': (70, 85, 55), 'f_ring': (75, 85, 55), 'f_pinky': (80, 80, 50), 'thumb': (10, 35, 25), 'palm': 6},  # a pistol grip, the finger along the guard
    'trigger': {'f_index': (50, 60, 35), 'f_middle': (70, 85, 55), 'f_ring': (75, 85, 55), 'f_pinky': (80, 80, 50), 'thumb': (10, 35, 25), 'palm': 6},  # the same, the finger squeezing
    'fore': {'f_index': (55, 65, 40), 'f_middle': (60, 70, 45), 'f_ring': (65, 70, 45), 'f_pinky': (70, 70, 45), 'thumb': (15, 25, 20), 'palm': 4},  # wrapped under a fore-end
    'open': {'f_index': (8, 10, 6), 'f_middle': (10, 12, 8), 'f_ring': (12, 14, 8), 'f_pinky': (14, 14, 10), 'thumb': (-10, 5, 5), 'palm': 0},  # reaching, fingers spread
    'grab': {'f_index': (40, 50, 30), 'f_middle': (45, 55, 35), 'f_ring': (50, 55, 35), 'f_pinky': (55, 55, 35), 'thumb': (25, 30, 20), 'palm': 3},  # round a magazine, a clip or a grenade
}
HAND_BONES = ('hand', 'palm_', 'f_', 'thumb')
# Game axes in Blender's: game (x, y, z) = Blender (-X, Z, -Y) (the glTF export, then Babylon's left-handed import).
FWD, UP = Vector((0, -1, 0)), Vector((0, 0, 1))


def basis(a, b):
    """A rotation matrix whose columns are a, b (made square to a) and a x b."""
    a = a.normalized()
    b = (b - a * b.dot(a)).normalized()
    return Matrix((a, b, a.cross(b))).transposed()


def cut(body, baked, groups, bone):
    """The part of a posed, baked mesh that belongs mostly to one bone (or any of a set), as its own mesh."""
    bones = {bone} if isinstance(bone, str) else bone
    me = baked.copy()
    bm = bmesh.new()
    bm.from_mesh(me)
    bm.verts.ensure_lookup_table()
    drop = []
    for v in body.data.vertices:
        g = max(v.groups, key=lambda x: x.weight) if v.groups else None
        if not g or groups.get(g.group, '') not in bones:
            drop.append(bm.verts[v.index])
    bmesh.ops.delete(bm, geom=drop, context='VERTS')
    bm.to_mesh(me)
    bm.free()
    return me


def dark_uv(mat):
    """A UV in the middle of a dark patch of the soldier's colour map (the undersuit), for closed ends."""
    import numpy as np
    img = next(n.image for n in mat.node_tree.nodes if n.type == 'TEX_IMAGE' and n.image and ('baseColor' in n.image.name or n.image.name.startswith('texture_0')))
    w, h = img.size
    v = np.array(img.pixels[:], dtype=np.float32).reshape(h, w, 4)[..., :3].max(2)
    k = 16
    worst = v[:h // k * k, :w // k * k].reshape(h // k, k, w // k, k).max((1, 3))  # the brightest texel of each block
    worst[worst < 0.03] = 1  # not the empty black around the islands: it has no roughness of its own
    y, x = np.unravel_index(np.argmin(worst), worst.shape)
    return ((x + 0.5) * k / w, (y + 0.5) * k / h)


def finish(me, a, b, uv, ball=None):
    """Slim a cut piece about its bone (a to b), close its open ends, and add the elbow ball (at `ball`)."""
    axis = (b - a).normalized()
    for v in me.vertices:
        along = axis * (v.co - a).dot(axis)
        v.co = a + along + (v.co - a - along) * SLIM
    bm = bmesh.new()
    bm.from_mesh(me)
    layer = bm.loops.layers.uv.verify()
    new = []
    edges = [e for e in bm.edges if e.is_boundary]
    seen = set()
    for e in edges:
        if e in seen:
            continue
        loop, todo = [], [e]  # one open end: the boundary edges that touch
        while todo:
            x = todo.pop()
            if x in seen:
                continue
            seen.add(x)
            loop.append(x)
            todo += [y for v in x.verts for y in v.link_edges if y.is_boundary and y not in seen]
        pts = {v for x in loop for v in x.verts}
        c = bm.verts.new(sum((v.co for v in pts), Vector()) / len(pts))
        for x in loop:
            try:
                new.append(bm.faces.new((x.verts[0], x.verts[1], c)))
            except ValueError:
                pass
    if ball is not None:
        near = [(v.co - a - axis * (v.co - a).dot(axis)).length for v in bm.verts if (v.co - ball).length < 0.06]
        r = ELBOW_BALL * (sum(near) / len(near) if near else 0.04)
        before = set(bm.faces)
        bmesh.ops.create_uvsphere(bm, u_segments=14, v_segments=8, radius=r, matrix=Matrix.Translation(ball))
        new += [f for f in bm.faces if f not in before]
    for f in new:
        f.smooth = True
        for l in f.loops:
            l[layer].uv = uv
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(me)
    bm.free()
    return me


# ---- the soldier, posed ------------------------------------------------------------------------
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=os.path.join(OUT, 'soldier.glb'))
arm = next(o for o in bpy.context.scene.objects if o.type == 'ARMATURE')
body = max((o for o in bpy.context.scene.objects if o.type == 'MESH'), key=lambda o: len(o.data.polygons))
for track in list(arm.animation_data.nla_tracks):
    arm.animation_data.nla_tracks.remove(track)
action = bpy.data.actions[POSE_CLIP]
arm.animation_data.action = action
if action.slots:
    arm.animation_data.action_slot = action.slots[0]
bpy.context.scene.frame_set(int(action.frame_range[0]))
bpy.context.view_layer.update()
joint = lambda bone: arm.matrix_world @ arm.pose.bones[bone].head  # noqa: E731
dg = bpy.context.evaluated_depsgraph_get()
baked = body.evaluated_get(dg).to_mesh().copy()
baked.transform(body.matrix_world)
groups = {g.index: g.name for g in body.vertex_groups}
soldier_mat = body.data.materials[0]
soldier = {}
undersuit = dark_uv(soldier_mat)
for side in ('Right', 'Left'):
    wrist, elbow, shoulder = joint(f'{side}Hand'), joint(f'{side}ForeArm'), joint(f'{side}Arm')
    # the forearm into the defined frame: elbow -> wrist becomes forward, its upper side up
    to_frame = basis(FWD, UP) @ basis(wrist - elbow, Vector((0, 0, 1))).transposed()
    soldier[side] = dict(
        to=lambda p, R=to_frame, w=wrist: R @ (p - w), R=to_frame.to_4x4(), wrist=wrist, elbow=elbow, shoulder=shoulder,
        forearm=finish(cut(body, baked, groups, f'{side}ForeArm'), elbow, wrist, undersuit),
        upper=finish(cut(body, baked, groups, f'{side}Arm'), shoulder, elbow, undersuit, ball=elbow), fore_len=(wrist - elbow).length
    )

# ---- the rig's hands, posed ---------------------------------------------------------------------
keep_objs = set(bpy.context.scene.objects)
bpy.ops.import_scene.fbx(filepath=RIG)
rig = next(o for o in set(bpy.context.scene.objects) - keep_objs if o.type == 'ARMATURE')
rig_body = next(o for o in set(bpy.context.scene.objects) - keep_objs if o.type == 'MESH')
rj = lambda bone, end='head': rig.matrix_world @ getattr(rig.pose.bones[bone], end)  # noqa: E731
# the hand's own frame, measured flat (before the fingers curl): knuckle line and palm side
flat = {}
for rs in ('R', 'L'):
    k = rj(f'f_middle.01.{rs}') - rj(f'hand.{rs}')
    across = rj(f'f_index.01.{rs}') - rj(f'f_pinky.01.{rs}')
    flat[rs] = dict(k=k.normalized(), across=across, wrist=rj(f'hand.{rs}').copy(), knuckle=rj(f'f_middle.01.{rs}').copy(), tip=rj(f'f_middle.03.{rs}', 'tail').copy(),
                    fore_len=(rj(f'hand.{rs}') - rj(f'forearm.{rs}')).length)
for pb in rig.pose.bones:
    for c in list(pb.constraints):
        pb.constraints.remove(c)
    pb.rotation_mode = 'QUATERNION'


def pose_hand(bones, rs, pose):
    """Curl one hand's fingers to a pose from POSES (None: flat, the rest pose)."""
    for pb in bones:
        if pb.name.endswith(f'.{rs}') and pb.name.startswith(HAND_BONES[1:]):
            pb.rotation_quaternion = (1, 0, 0, 0)
    for finger in ('f_index', 'f_middle', 'f_ring', 'f_pinky', 'thumb') if pose else ():
        for j, deg in enumerate(pose[finger]):
            if f'{finger}.0{j + 1}.{rs}' in bones:
                bones[f'{finger}.0{j + 1}.{rs}'].rotation_quaternion = Euler((math.radians(deg), 0, 0)).to_quaternion()
    for p in ('palm_index', 'palm_middle', 'palm_ring', 'palm_pinky') if pose else ():
        if f'{p}.{rs}' in bones:
            bones[f'{p}.{rs}'].rotation_quaternion = Euler((math.radians(pose['palm']), 0, 0)).to_quaternion()
    bpy.context.view_layer.update()


# which side of each hand is the palm: the way the fingertips move when they curl
curled = {}
for rs in ('R', 'L'):
    pose_hand(rig.pose.bones, rs, POSES['grip'])
    curled[rs] = rj(f'f_middle.03.{rs}', 'tail').copy()
    pose_hand(rig.pose.bones, rs, None)
# the glove is cut from the rig's mesh at rest (its weights are carried over by hand in hand_rig)
rig_baked = rig_body.data.copy()
rig_baked.transform(rig_body.matrix_world)
rig_groups = {g.index: g.name for g in rig_body.vertex_groups}


def hand_rig(rs, M, R, mesh, name, hand_bones):
    """This hand's bones (the wrist down) as an armature of their own, moved into the frame by M (R its turn),
    with the glove skinned to them and every pose in POSES as a one-frame action."""
    # Everything about the source bones is copied out first, as plain values: edit mode rebuilds an
    # armature's bones, and any Bone held across it reads back as garbage.
    turn = R @ rig.matrix_world.to_3x3().normalized()
    keep = [dict(name=str(b.name), head=M @ (rig.matrix_world @ b.head_local), tail=M @ (rig.matrix_world @ b.tail_local),
                 z=turn @ b.matrix_local.to_3x3().col[2], parent=str(b.parent.name) if b.parent else '')
            for b in rig.data.bones if b.name.endswith(f'.{rs}') and b.name.startswith(HAND_BONES) and not b.name.endswith('control')]
    data = bpy.data.armatures.new(f'{name}_bones')
    arm = bpy.data.objects.new(name, data)
    bpy.context.scene.collection.objects.link(arm)
    for o in bpy.context.selected_objects:
        o.select_set(False)
    arm.select_set(True)
    bpy.context.view_layer.objects.active = arm
    bpy.ops.object.mode_set(mode='EDIT')
    for b in keep:
        eb = data.edit_bones.new(b['name'])
        eb.head, eb.tail = b['head'], b['tail']
        eb.align_roll(b['z'])  # keep each bone's own axes, so a curl about X bends the same way
    for b in keep:
        if b['parent'] in data.edit_bones:
            data.edit_bones[b['name']].parent = data.edit_bones[b['parent']]
    bpy.ops.object.mode_set(mode='OBJECT')
    # the glove: only this hand's weights, normalised (a wrist vertex leaning on the forearm goes to the hand)
    glove_obj = bpy.data.objects.new('hand', mesh)
    bpy.context.scene.collection.objects.link(glove_obj)
    # The weights, by bone name from the rig's own mesh: cut() keeps the vertices it keeps in order, so the
    # glove's vertex i is the i-th kept one. (A copied mesh's group names can't be trusted after a bmesh pass.)
    names = {b['name'] for b in keep}
    glove_obj.vertex_groups.clear()
    groups = {n: glove_obj.vertex_groups.new(name=n) for n in sorted(names)}
    kept = [v for v in rig_body.data.vertices if v.groups and rig_groups.get(max(v.groups, key=lambda x: x.weight).group, '') in hand_bones]
    assert len(kept) == len(mesh.vertices), (len(kept), len(mesh.vertices))
    for i, v in enumerate(kept):
        ws = {rig_groups[g.group]: g.weight for g in v.groups if rig_groups[g.group] in names}
        total = sum(ws.values())
        if total < 1e-4:  # a wrist vertex leaning only on the forearm goes to the hand
            groups[f'hand.{rs}'].add([i], 1.0, 'REPLACE')
        for n, w in ws.items() if total >= 1e-4 else ():
            groups[n].add([i], w / total, 'REPLACE')
    glove_obj.parent = arm
    glove_obj.modifiers.new('bones', 'ARMATURE').object = arm
    counts = {g.name: 0 for g in glove_obj.vertex_groups}
    for v in mesh.vertices:
        for g in v.groups:
            if g.weight > 0.01:
                counts[glove_obj.vertex_groups[g.group].name] += 1
    bare = sorted(n for n in names if not counts.get(n))
    print(f'{name}.{rs}: {len(mesh.vertices)} vertices on {len(names) - len(bare)} of {len(names)} bones' + (f' (none on {", ".join(bare)})' if bare else ''))
    # the poses, one action apiece; then one NLA track each, so the exporter writes each as its own animation.
    # (The tracks come last: a track already in place plays over the pose being set, and every action
    # after the first would record it instead.)
    arm.animation_data_create()
    actions = []
    for pose_name, pose in POSES.items():
        act = bpy.data.actions.new(pose_name)
        arm.animation_data.action = act
        for pb in arm.pose.bones:
            pb.rotation_mode = 'QUATERNION'
        pose_hand(arm.pose.bones, rs, pose)
        for pb in arm.pose.bones:
            if pb.parent:
                pb.keyframe_insert('rotation_quaternion', frame=1)
                pb.keyframe_insert('rotation_quaternion', frame=2)
        actions.append((pose_name, act))  # (the left hand's actions are grip.001 and so on: the track keeps the pose's own name)
    arm.animation_data.action = None
    for pose_name, act in actions:
        track = arm.animation_data.nla_tracks.new()
        track.name = pose_name
        strip = track.strips.new(pose_name, 1, act)
        if getattr(act, 'slots', None):
            strip.action_slot = act.slots[0]  # a strip plays nothing until it's tied to its action's slot (Blender 4.4 on)
    # back to rest: the exporter writes each track as it plays it, and a track that played nothing would
    # quietly take whatever pose the hand was left in
    pose_hand(arm.pose.bones, rs, None)
    return arm, glove_obj


glove = bpy.data.materials.new('glove')
glove.use_nodes = True
bsdf = glove.node_tree.nodes.get('Principled BSDF')
bsdf.inputs['Base Color'].default_value = GLOVE
bsdf.inputs['Roughness'].default_value = 0.6

for o in list(bpy.context.scene.objects):
    o.hide_render = True
for side, rs in (('Right', 'R'), ('Left', 'L')):
    s = side.lower()
    f = flat[rs]
    curled_tip = curled[rs]
    n = f['k'].cross(f['across'])
    if n.dot(curled_tip - f['tip']) < 0:
        n = -n
    inward = Vector((1, 0, 0)) if rs == 'R' else Vector((-1, 0, 0))  # the right palm faces game -x, which is Blender +X
    Rh = basis(FWD, inward) @ basis(f['k'], n).transposed()
    k = soldier[side]['fore_len'] / f['fore_len']
    palm = f['wrist'].lerp(f['knuckle'], 0.55)
    hand_bones = {b for b in rig_groups.values() if b.endswith(f'.{rs}') and b.startswith(HAND_BONES)}
    hand = cut(rig_body, rig_baked, rig_groups, hand_bones)
    M = Matrix.Scale(k, 4) @ Rh.to_4x4() @ Matrix.Translation(-palm)
    hand.transform(M)
    hand.materials.clear()
    hand.materials.append(glove)
    rig_obj, glove_obj = hand_rig(rs, M, Rh, hand, 'hand_rig', hand_bones)
    wrist_pivot = (Rh @ (f['wrist'] - palm)) * k

    sol = soldier[side]
    pivots = {'hand': Vector((0, 0, 0)), 'forearm': wrist_pivot, 'upper': wrist_pivot + sol['to'](sol['elbow'])}
    objs = [rig_obj, glove_obj]
    for name, mesh in (('forearm', sol['forearm']), ('upper', sol['upper'])):
        mesh.transform(Matrix.Translation(wrist_pivot) @ sol['R'] @ Matrix.Translation(-sol['wrist']))
        mesh.materials.clear()
        mesh.materials.append(soldier_mat)
        mesh.transform(Matrix.Translation(-pivots[name]))
        o = bpy.data.objects.new(name, mesh)
        o.location = pivots[name]
        bpy.context.scene.collection.objects.link(o)
        objs.append(o)
    sh = bpy.data.objects.new('shoulder', None)
    sh.location = wrist_pivot + sol['to'](sol['shoulder'])
    bpy.context.scene.collection.objects.link(sh)
    objs.append(sh)

    if RENDER:
        sc = bpy.context.scene
        sc.render.engine = 'BLENDER_WORKBENCH'
        sc.display.shading.color_type = 'MATERIAL'
        sc.render.resolution_x = sc.render.resolution_y = 380
        # game-right is Blender -X, game-up +Z, game-forward -Y
        for view, off in (('from-right', Vector((0.5, 0, 0))), ('from-above', Vector((0, 0.0001, 0.5))), ('from-front', Vector((0, -0.5, 0)))):
            cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam'))
            sc.collection.objects.link(cam)
            sc.camera = cam
            mid = Vector((0, 0.1, 0))
            cam.location = mid + off
            cam.rotation_euler = (mid - cam.location).to_track_quat('-Z', 'Y').to_euler()
            sc.render.filepath = os.path.join(RENDER, f'arm_{s}_{view}.png')
            bpy.ops.render.render(write_still=True)
            bpy.data.objects.remove(cam)

    # The arms cover a small part of the soldier's texture sheet and sit right in front of the camera,
    # so they keep its colour at the full 2048 px (soldier.glb ships it at that size) and 1024 px for the rest.
    for img in bpy.data.images:
        cap = 2048 if 'baseColor' in img.name else 1024
        if img.size[0] > cap:
            img.scale(cap, cap)
    for x in bpy.context.scene.objects:
        x.select_set(x in objs)
    path = os.path.join(OUT, f'fp_arm_{s}.glb')
    bpy.ops.export_scene.gltf(filepath=path, export_format='GLB', use_selection=True, export_image_format='WEBP', export_image_quality=82, export_yup=True,
                              export_skins=True, export_animations=True, export_animation_mode='NLA_TRACKS', export_optimize_animation_size=False, export_def_bones=False)
    print(f'{s}: forearm {(pivots["upper"] - pivots["forearm"]).length:.3f} m, upper arm {(sh.location - pivots["upper"]).length:.3f} m, wrist {tuple(round(v, 3) for v in wrist_pivot)}')
    print('wrote', os.path.relpath(path, ROOT), f'{os.path.getsize(path) / 1e6:.2f} MB')
    for x in objs:
        x.name = f'done_{s}_{x.name}'
        x.hide_render = True
