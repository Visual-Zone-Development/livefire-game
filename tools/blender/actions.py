"""The soldier's upper-body action clips and aim poses (headless Blender).

  blender -b -P tools/blender/actions.py     (reads assets/models/raw/soldier4_actions.glb,
                                              writes assets/models/soldier_actions.glb
                                              and assets/models/aim-poses.json)

The raw file is Meshy's animation task soldier4-actions (tools/meshy-tasks.json): clips from Meshy's
library made on the Breacher's own rig, so they share the soldier's bones and its one-handed gun hold.
This renames them to the game's names and writes the armature and its clips only (no mesh); the game
copies each clip onto every soldier by bone name and plays only its spine and arms (models.js,
actions.js), over whatever the legs are doing.

The aim poses are made here, not by Meshy: for a long gun and for a pistol, the upper body posed aiming
as far up, down, left and right as a soldier can (AIM). Each is a three-frame clip, aim_<hold>_<way>:
frame 0 is the rest pose it is measured from, frames 1 and 2 hold the pose. The game turns each into an
additive layer and weighs it by how far the soldier aims that way (src/render/aim-pose.js), so the chest
and arms follow the aim over any clip. aim-poses.json tells the game how far each pose aims.
"""
import json
import os

import bpy
from mathutils import Matrix, Vector

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
RAW = os.path.join(ROOT, 'assets/models/raw/soldier4_actions.glb')
# Meshy task soldier2-backruns: full-body running backpedals (diagonal), made in place here.
BACKRUNS = RAW  # the same Meshy task has them now (soldier4-actions)
LOCO = {'BackLeft_run': 'back_left', 'BackRight_Run': 'back_right'}
OUT = os.path.join(ROOT, 'assets/models/soldier_actions.glb')
AIM_OUT = os.path.join(ROOT, 'assets/models/aim-poses.json')

# Meshy clip -> the game's clip
CLIPS = {
    'Standing_Reload': 'up_reload',
    'Over_Shoulder_Throw': 'up_throw',
    'Side_Shot': 'up_fire',
    'Combat_Stance': 'up_aim',
    'Draw_and_Shoot_Left': 'up_draw',
}

# How far the aim poses aim (radians): pitch is the game's look limit (TUNING.look.pitchLimit), yaw the
# most the chest ever turns from the legs (the twist limit, the rifleman's blade and a melee swing).
AIM = {'pitch': 1.45, 'yaw': 2.4}
SPINE = ['Spine02', 'Spine01', 'Spine']  # hips upward
# Each hold's poses, as shares of the aim. lean: how much of the pitch the chest takes, and spread: how
# that is shared up the spine (most at the waist, so the whole upper body goes back or forward).
# twist: how the turn is shared up the spine (it sums to 1: the chest ends up facing the aim).
# neck: the neck carries on a little past the chest. shrug: the shoulders lift aiming up and drop
# aiming down. arms: how much more of the pitch the upper arms raise (seen while the hands are off the
# gun: a reload, a throw).
# A long gun sits in the shoulder, so the chest goes with it; a pistol is pushed out and the arms do more.
# chest: how far to the right of the aim the chest faces with this gun held (radians, measured in the
# game over the idle, run, crouch and firing clips: a long gun's rifleman's blade and the clips' own
# side-on stance, about 0.3 to 1.3; a pistol is near square). Up and down pitch about the aim's side
# axis, not the chest's, so a bladed soldier aiming up leans back from the target, not onto one hip.
AIM_HOLDS = {
    'rifle': {'chest': 0.85, 'lean': 0.45, 'spread': (0.4, 0.3, 0.3), 'twist': (0.26, 0.34, 0.4), 'neck': 0.1, 'shrug': 0.06, 'arms': 0.3},
    'pistol': {'chest': 0.15, 'lean': 0.3, 'spread': (0.4, 0.3, 0.3), 'twist': (0.26, 0.34, 0.4), 'neck': 0.12, 'shrug': 0.1, 'arms': 0.5},
}
AIM_WAYS = ['up', 'down', 'left', 'right']
# The armature's own axes: Z is up and the soldier faces -Y, so its left is +X.
SIDE, UP = Vector((1, 0, 0)), Vector((0, 0, 1))


def turn(rig, name, axis, angle):
    """Turn one pose bone about an armature-space axis through its own joint, by angle (radians)."""
    bone = rig.pose.bones[name]
    at = Matrix.Translation(bone.matrix.to_translation())
    bone.matrix = at @ Matrix.Rotation(angle, 4, axis) @ at.inverted() @ bone.matrix
    bpy.context.view_layer.update()


def aim_pose(rig, hold, way):
    """Pose the upper body aiming all the way up, down, left or right, from the rest pose."""
    h = AIM_HOLDS[hold]
    if way in ('up', 'down'):
        # about the side axis a positive turn tips the chest forward (the soldier faces -Y): down
        sign = -1 if way == 'up' else 1
        pitch = sign * AIM['pitch']
        # the aim is to the left of where the chest faces, so its side axis is turned the same way
        side_of_aim = Matrix.Rotation(h['chest'], 3, UP) @ SIDE
        for name, share in zip(SPINE, h['spread']):
            turn(rig, name, side_of_aim, pitch * h['lean'] * share)
        turn(rig, 'neck', side_of_aim, pitch * h['neck'])
        for side, out in (('Left', 1), ('Right', -1)):
            # the collar bones: lifted aiming up, dropped aiming down
            turn(rig, f'{side}Shoulder', Vector((0, -1, 0)), -sign * out * AIM['pitch'] * h['shrug'])
            turn(rig, f'{side}Arm', side_of_aim, pitch * h['arms'])
    else:
        # about up a positive turn is to the soldier's left
        yaw = (1 if way == 'left' else -1) * AIM['yaw']
        for name, share in zip(SPINE, h['twist']):
            turn(rig, name, UP, yaw * share)


def aim_actions(rig):
    """One action per hold and way: the rest pose at frame 0, the aim pose held on frames 1 and 2."""
    bones = [rig.pose.bones[n] for n in SPINE + ['neck', 'LeftShoulder', 'RightShoulder', 'LeftArm', 'RightArm']]
    made = []
    for hold in AIM_HOLDS:
        for way in AIM_WAYS:
            name = f'aim_{hold}_{way}'
            action = bpy.data.actions.new(name)
            rig.animation_data.action = action
            for frame in (0, 1, 2):
                for b in rig.pose.bones:
                    b.rotation_mode = 'QUATERNION'
                    b.matrix_basis = Matrix.Identity(4)
                bpy.context.view_layer.update()
                if frame:
                    aim_pose(rig, hold, way)
                for b in bones:
                    b.keyframe_insert('rotation_quaternion', frame=frame)
            for fc in fcurves(action):
                for k in fc.keyframe_points:
                    k.interpolation = 'LINEAR'
            rig.animation_data.action = None
            made.append(action)
    for b in rig.pose.bones:
        b.matrix_basis = Matrix.Identity(4)
    return made


def fcurves(action):
    """An action's F-curves in Blender 5's slotted actions (or the old flat list)."""
    if getattr(action, 'layers', None):
        from bpy_extras import anim_utils
        bag = anim_utils.action_get_channelbag_for_slot(action, action.slots[0])
        return bag.fcurves if bag else []
    return action.fcurves


def in_place(action):
    """Take out the hips' steady travel (the clip runs off), keeping their bob: subtract the
    straight line from the first to the last key on each hips location channel."""
    for fc in fcurves(action):
        if fc.data_path != 'pose.bones["Hips"].location':
            continue
        keys = fc.keyframe_points
        if len(keys) < 2:
            continue
        (f0, v0), (f1, v1) = keys[0].co, keys[-1].co
        for k in keys:
            u = (k.co[0] - f0) / max(1e-6, f1 - f0)
            k.co[1] -= v0 + (v1 - v0) * u - v0
            k.handle_left[1] = k.handle_right[1] = k.co[1]
        fc.update()


def main():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.context.scene.render.fps = 30
    bpy.ops.import_scene.gltf(filepath=RAW)
    rig = next(o for o in bpy.data.objects if o.type == 'ARMATURE')
    for o in [o for o in bpy.data.objects if o.type != 'ARMATURE']:
        bpy.data.objects.remove(o)
    rig.animation_data.action = None
    for track in list(rig.animation_data.nla_tracks):
        rig.animation_data.nla_tracks.remove(track)
    # The backpedals: their rig is the same, so its actions drive this one by bone name.
    if BACKRUNS != RAW:
        keep = set(bpy.data.objects)
        bpy.ops.import_scene.gltf(filepath=BACKRUNS)
        for o in set(bpy.data.objects) - keep:
            bpy.data.objects.remove(o)
    for action in list(bpy.data.actions):
        loco = next((v for k, v in LOCO.items() if action.name.startswith(k)), None)
        if loco:
            in_place(action)
            action.name = '__' + loco  # renamed below, with the rest
    for action in list(bpy.data.actions):
        name = next((v for k, v in CLIPS.items() if action.name.startswith(k)), None)
        if action.name.startswith('__'):
            name = action.name[2:]
        if not name:
            bpy.data.actions.remove(action)
            continue
        action.name = name
        track = rig.animation_data.nla_tracks.new()
        track.name = name
        track.strips.new(name, int(action.frame_range[0]), action)
        track.mute = True
        print(f'  {name}: {action.frame_range[1] - action.frame_range[0]:.0f} frames')
    for action in aim_actions(rig):
        track = rig.animation_data.nla_tracks.new()
        track.name = action.name
        track.strips.new(action.name, 0, action)
        track.mute = True
    print(f'  aim poses: {", ".join(AIM_HOLDS)} x {", ".join(AIM_WAYS)}')
    bpy.ops.object.select_all(action='DESELECT')
    rig.select_set(True)
    bpy.context.view_layer.objects.active = rig
    bpy.ops.export_scene.gltf(
        filepath=OUT, export_format='GLB', use_selection=True, export_animations=True,
        export_animation_mode='NLA_TRACKS', export_force_sampling=True, export_skins=False, export_yup=True,
        export_apply=False
    )
    print('wrote', os.path.relpath(OUT, ROOT), f'{os.path.getsize(OUT) / 1e3:.0f} kB')
    with open(AIM_OUT, 'w') as f:
        json.dump({'pitch': AIM['pitch'], 'yaw': AIM['yaw'], 'holds': list(AIM_HOLDS), 'ways': AIM_WAYS}, f, indent=2)
        f.write('\n')
    print('wrote', os.path.relpath(AIM_OUT, ROOT))


main()
