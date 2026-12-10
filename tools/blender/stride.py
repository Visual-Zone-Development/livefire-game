"""Measure how fast each of the soldier's movement clips walks (headless Blender).

  blender -b -P tools/blender/stride.py      (reads assets/models/soldier.glb,
                                              writes assets/models/strides.json)

The clips are in place: the body stays put and the feet move under it. A foot on the ground slides
backward at the speed the clip "walks", so that speed (metres per second at playback rate 1) is
measured from whichever foot is lower, frame by frame, while it's near the ground. The game plays each
clip at ground speed / stride speed, so the planted foot keeps still on the floor (src/render/locomotion.js).

The two backpedals (back_left, back_right) are measured the same way on Meshy's raw clips
(assets/models/raw/soldier4_actions.glb; they're in place already). The direction each clip travels
(relative to where the soldier faces) is stored too, as degrees (0 forward, 90 right).

Also stores a hash of soldier.glb, so a test fails when the model changes without re-measuring.
"""
import hashlib
import json
import math
import os

import bpy

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
GLB = os.path.join(ROOT, 'assets/models/soldier.glb')
OUT = os.path.join(ROOT, 'assets/models/strides.json')
BACKRUNS = os.path.join(ROOT, 'assets/models/raw/soldier4_actions.glb')
LOCO = {'BackLeft_run': 'back_left', 'BackRight_Run': 'back_right'}
FPS = 30
CLIPS = ['run', 'run_back', 'strafe_left', 'strafe_right', 'sprint', 'crouch_walk']


def measure(scene, arm, action):
    """(speed m/s, direction of travel in degrees: 0 forward, 90 right) from the planted foot."""
    arm.animation_data.action = action
    if action.slots:
        arm.animation_data.action_slot = action.slots[0]
    f0, f1 = (int(round(v)) for v in action.frame_range)
    feet = []
    for f in range(f0, f1 + 1):
        scene.frame_set(f)
        feet.append([arm.matrix_world @ arm.pose.bones[b].head for b in ('LeftFoot', 'RightFoot')])
    floor = min(min(p.z for p in pair) for pair in feet)
    steps = []
    for i in range(1, len(feet)):
        # the lower foot, if it's within 4 cm of the lowest point: it's on the ground
        k = 0 if feet[i][0].z < feet[i][1].z else 1
        if feet[i][k].z - floor > 0.04 or feet[i - 1][k].z - floor > 0.06:
            continue
        d = feet[i][k] - feet[i - 1][k]
        steps.append((math.hypot(d.x, d.y) * FPS, d.x, d.y))
    steps.sort()
    # the middle half, so lift-off and touch-down frames don't skew it
    mid = steps[len(steps) // 4: 3 * len(steps) // 4] or steps
    speed = sum(s[0] for s in mid) / max(1, len(mid))
    sx, sy = sum(s[1] for s in mid), sum(s[2] for s in mid)
    # The planted foot slides opposite to the way the body travels. Measured against the strafes,
    # this sign gives degrees with 0 forward and +90 to the soldier's right (strafe_left is -90).
    # (Meshy's "BackLeft Run" travels back-right by this measure; the game goes by the measurement.)
    direction = -math.degrees(math.atan2(sx, sy))
    return round(speed, 3), round(direction, 1), len(steps)


def load(path):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.fps = FPS
    bpy.ops.import_scene.gltf(filepath=path)
    arm = next(o for o in bpy.data.objects if o.type == 'ARMATURE')
    for track in list(arm.animation_data.nla_tracks):
        arm.animation_data.nla_tracks.remove(track)
    return scene, arm


def main():
    out, dirs = {}, {}
    scene, arm = load(GLB)
    for name in CLIPS:
        action = bpy.data.actions.get(name)
        if action:
            out[name], dirs[name], n = measure(scene, arm, action)
            print(f'  {name}: {out[name]} m/s toward {dirs[name]} degrees ({n} planted frames)')
    scene, arm = load(BACKRUNS)
    for action in list(bpy.data.actions):
        name = next((v for k, v in LOCO.items() if action.name.startswith(k)), None)
        if name:
            out[name], dirs[name], n = measure(scene, arm, action)
            print(f'  {name}: {out[name]} m/s toward {dirs[name]} degrees ({n} planted frames)')
    with open(GLB, 'rb') as fh:
        digest = hashlib.sha256(fh.read()).hexdigest()[:16]
    with open(OUT, 'w') as fh:
        json.dump({'soldier': digest, 'strides': out, 'dirs': dirs}, fh, indent=2)
        fh.write('\n')
    print('wrote', os.path.relpath(OUT, ROOT))

main()
