"""The soldier's own ready stance and braking step, written here (headless Blender).

  python -I tools/blender/moves.py [--out dir]   (reads assets/models/soldier.glb,
                                                  writes assets/models/soldier_moves.glb
                                                  and assets/models/moves.json)
  python -I tools/blender/moves.py --render dir  (writes frames of both clips there, for review)

Two full-body clips on the soldier's own bones, made from numbers (no Meshy, no motion capture):

  idle_ready  an 8 s loop: a rifleman's ready stance, feet planted a shoulder-width apart with the left
              foot ahead and the knees a little bent. It breathes twice, shifts its weight from foot to
              foot with the pelvis tilting over the loaded leg, and the head settles. The first and last
              frames are the same, so it loops without a seam.
  stop        about half a second: from a sprint stride, the lead foot plants, the pelvis drops and the
              chest sits back, the trail foot comes up beside it, and it rises into idle_ready's first
              frame.

The upper body starts from the stock idle's most typical frame (the one nearest its average, as
src/render/idle.js `restFrame` finds it); the game's hold and aim layers own the arms and gun anyway. The
legs are placed by a two-bone solve here: each ankle goes exactly where the stance puts it, the knee
bends in its own plane toward where it pointed in that frame, and each foot keeps its flat turn. Every
frame is keyed, so the game plays exactly what is solved here.

The game adds both as full-body clips (soldier-rig.js), like the backpedals in soldier_actions.glb.
moves.json records the clips' lengths and hashes of soldier.glb, this script and the file written, so
a test fails when one changes without re-running this.
"""
import hashlib
import json
import math
import os
import sys

import bpy
from mathutils import Matrix, Quaternion, Vector

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
GLB = os.path.join(ROOT, 'assets/models/soldier.glb')
# --out <dir> writes both files there instead (a trial run that leaves the game's files alone)
OUT_DIR = sys.argv[sys.argv.index('--out') + 1] if '--out' in sys.argv else os.path.join(ROOT, 'assets/models')
OUT = os.path.join(OUT_DIR, 'soldier_moves.glb')
INFO = os.path.join(OUT_DIR, 'moves.json')
FPS = 30
CM = 100  # the armature is scaled 0.01: its own units are centimetres

# The armature's own axes: Z is up and the soldier faces -Y, so its left is +X. Positions are metres
# from the soldier's origin on the floor.
STANCE = {
    # where each ankle stands (x left, y back): about a shoulder-width apart, the left foot 18 cm ahead
    'ankle': {'Left': (0.18, -0.12), 'Right': (-0.21, 0.07)},
    'knee': math.radians(30),  # how far the knees bend (0 straight)
    'toe_in': {'Left': 0.0, 'Right': math.radians(30)},  # the right foot turned in from the stock idle's 90° out
}
IDLE = {
    'seconds': 8.0,
    'breaths': 2,  # in one loop
    'breathe': math.radians(1.6),  # each spine bone extends this much on a breath in
    'shrug': math.radians(2.0),  # the collarbones lift on a breath in
    'shift': 0.06,  # metres the pelvis moves toward the loaded foot
    'roll': math.radians(5.0),  # the pelvis tilts up over the loaded leg
    'counter': (0.5, 0.3, 0.0),  # the spine (hips up) tilts back the other way, so the chest stays level
    'head_yaw': math.radians(3.0),
    'head_pitch': math.radians(1.0),
}
STOP = {
    'frames': 18,  # 0.6 s
    'from': ('sprint', 6),  # the sprint frame it starts on: the left foot coming down ahead
    'behind': 0.18,  # metres the hips start behind where they stand, still carrying forward
    'plant': 2,  # frame the lead foot is planted by
    'trail': (0, 5),  # frames the trail foot swings in and plants
    'lift': 0.05,  # metres the trail foot lifts on its way
    'drop': 0.09,  # metres the pelvis drops on the brake (the knees take it)
    'low': 5,  # frame it is lowest and the chest furthest back
    'rise': 13,  # frame the hips are back up at the stance
    'sit_back': math.radians(18),  # the chest sits back on the brake
    'rock': math.radians(5),  # then rocks forward past upright as the momentum catches up
    'rock_at': (7, 10, 16),  # frames the rock starts, peaks and has settled
    'settle': 12,  # frame the upper body's pose is the stance's
}

SPINE = ['Spine02', 'Spine01', 'Spine']


def update():
    bpy.context.view_layer.update()


def smooth(u):
    u = min(1.0, max(0.0, u))
    return u * u * (3 - 2 * u)


def bump(f, a, peak, b):
    """0 at frame a, rising smoothly to 1 at peak, falling smoothly back to 0 at b."""
    if f <= a or f >= b:
        return 0.0
    return smooth((f - a) / (peak - a)) if f <= peak else 1 - smooth((f - peak) / (b - peak))


def turn(rig, name, axis, angle, at=None):
    """Turn one pose bone about an armature-space axis through its own joint (or `at`), by angle."""
    bone = rig.pose.bones[name]
    pivot = Matrix.Translation(at if at is not None else bone.matrix.to_translation())
    bone.matrix = pivot @ Matrix.Rotation(angle, 4, axis.normalized()) @ pivot.inverted() @ bone.matrix
    update()


def frame_of(u, n):
    """A rotation frame (3x3, columns) from a direction and a normal to it."""
    u = u.normalized()
    n = (n - u * n.dot(u)).normalized()
    return Matrix((u, n, u.cross(n))).transposed()


def place_leg(rig, side, ankle, pole, foot_rot):
    """Two-bone solve: the ankle exactly at `ankle` (armature units), the knee bent in its own hinge plane
    toward `pole`, the foot turned to `foot_rot` (armature space). Returns the knee's bend (radians)."""
    pb = rig.pose.bones
    up, knee, foot = pb[f'{side}UpLeg'], pb[f'{side}Leg'], pb[f'{side}Foot']
    H, K0, A0 = up.head.copy(), knee.head.copy(), foot.head.copy()
    a, b = (K0 - H).length, (A0 - K0).length
    to = ankle - H
    d = min(to.length, (a + b) * 0.9999)
    dn = to.normalized()
    x = (a * a - b * b + d * d) / (2 * d)
    h = math.sqrt(max(0.0, a * a - x * x))
    p = (pole - dn * pole.dot(dn)).normalized()
    K = H + dn * x + p * h
    A = H + dn * d
    # the thigh: its direction and its hinge's normal both carried to the new ones
    r = frame_of(K - H, (K - H).cross(A - K)) @ frame_of(K0 - H, (K0 - H).cross(A0 - K0)).inverted()
    at = Matrix.Translation(H)
    up.matrix = at @ r.to_4x4() @ at.inverted() @ up.matrix
    update()
    # the shin: about the knee, onto the ankle (in the hinge plane already)
    Kn, An = knee.head.copy(), foot.head.copy()
    q = (An - Kn).rotation_difference(A - Kn)
    at = Matrix.Translation(Kn)
    knee.matrix = at @ q.to_matrix().to_4x4() @ at.inverted() @ knee.matrix
    update()
    foot.matrix = Matrix.Translation(foot.head.copy()) @ foot_rot.to_4x4()
    update()
    return math.pi - (H - knee.head).angle(foot.head - knee.head)


class Poser:
    """Holds the starting poses and the stance, and poses the soldier for any frame of either clip."""

    def __init__(self, rig):
        self.rig = rig
        self.bones = [b.name for b in rig.pose.bones]
        self.rest = self.sample('idle', self.rest_frame('idle'))
        self.apply(self.rest)
        pb = rig.pose.bones
        # each knee's own direction off the hip-ankle line, and each foot's flat turn, from the rest frame
        self.pole, self.foot_rot, self.ankle_z = {}, {}, {}
        for side in ('Left', 'Right'):
            H, K, A = pb[f'{side}UpLeg'].head, pb[f'{side}Leg'].head, pb[f'{side}Foot'].head
            line = (A - H).normalized()
            self.pole[side] = (K - H) - line * (K - H).dot(line)
            self.foot_rot[side] = Matrix.Rotation(STANCE['toe_in'][side], 3, 'Z') @ pb[f'{side}Foot'].matrix.to_3x3()
            self.ankle_z[side] = A.z
        self.ankle = {s: Vector((x * CM, y * CM, self.ankle_z[s])) for s, (x, y) in STANCE['ankle'].items()}
        # the hips' height for the knee bend: each hip joint as far above its ankle as the bent leg reaches
        drops = []
        for side in ('Left', 'Right'):
            H, K, A = pb[f'{side}UpLeg'].head, pb[f'{side}Leg'].head, pb[f'{side}Foot'].head
            a, b = (K - H).length, (A - K).length
            reach = math.sqrt(a * a + b * b + 2 * a * b * math.cos(STANCE['knee']))
            flat = Vector((H.x - self.ankle[side].x, H.y - self.ankle[side].y)).length
            drops.append(self.ankle[side].z + math.sqrt(reach * reach - flat * flat) - H.z)
        self.lift = sum(drops) / 2
        # the line from the right foot to the left, flat: the way the weight shifts
        line = self.ankle['Left'] - self.ankle['Right']
        self.shift_dir = Vector((line.x, line.y, 0)).normalized()
        hip_line = pb['LeftUpLeg'].head - pb['RightUpLeg'].head
        self.roll_axis = Vector((hip_line.x, hip_line.y, 0)).normalized().cross(Vector((0, 0, 1)))
        chest_line = pb['LeftShoulder'].head - pb['RightShoulder'].head
        self.chest_side = Vector((chest_line.x, chest_line.y, 0)).normalized()

    def rest_frame(self, action):
        """The stock clip's most typical frame: nearest its average pose (as idle.js restFrame)."""
        frames = [self.sample(action, f) for f in self.frames(action)]
        score = []
        for n in self.bones:
            qs = [fr[n][0] for fr in frames]
            al = [q if q.dot(qs[0]) >= 0 else -q for q in qs]
            mean = [sum(q[i] for q in al) / len(al) for i in range(4)]
            score.append([sum((q[i] - mean[i]) ** 2 for i in range(4)) for q in al])
        totals = [sum(s[k] for s in score) for k in range(len(frames))]
        return self.frames(action)[totals.index(min(totals))]

    def frames(self, action):
        f0, f1 = (int(round(v)) for v in bpy.data.actions[action].frame_range)
        return list(range(f0, f1 + 1))

    def sample(self, action, frame):
        """Every bone's basis (rotation, location) on one frame of a stock clip."""
        rig = self.rig
        act = bpy.data.actions[action]
        rig.animation_data.action = act
        if act.slots:
            rig.animation_data.action_slot = act.slots[0]
        bpy.context.scene.frame_set(frame)
        pose = {n: (rig.pose.bones[n].rotation_quaternion.copy(), rig.pose.bones[n].location.copy()) for n in self.bones}
        rig.animation_data.action = None
        return pose

    def apply(self, pose):
        for n, (q, loc) in pose.items():
            b = self.rig.pose.bones[n]
            b.rotation_mode = 'QUATERNION'
            b.rotation_quaternion = q
            b.location = loc
            b.scale = (1, 1, 1)
        update()

    @staticmethod
    def blend(a, b, u):
        out = {}
        for n in a:
            qa, la = a[n]
            qb, lb = b[n]
            if qa.dot(qb) < 0:
                qb = -qb
            out[n] = (qa.slerp(qb, u), la.lerp(lb, u))
        return out

    def move_hips(self, by):
        hips = self.rig.pose.bones['Hips']
        hips.matrix = Matrix.Translation(by) @ hips.matrix
        update()

    def ready(self, t, legs=True):
        """idle_ready at time t (seconds). Returns the knees' bends."""
        rig = self.rig
        self.apply(self.rest)
        tau = 2 * math.pi * t / IDLE['seconds']
        shift = math.sin(tau)  # +1: the weight on the left foot
        breath = 0.5 - 0.5 * math.cos(IDLE['breaths'] * tau)  # 0 out, 1 in
        self.move_hips(Vector((0, 0, self.lift)) + self.shift_dir * (IDLE['shift'] * CM * shift))
        hips_at = rig.pose.bones['Hips'].head.copy()
        turn(rig, 'Hips', self.roll_axis, IDLE['roll'] * shift, at=hips_at)
        for name, share in zip(SPINE, IDLE['counter']):
            if share:
                turn(rig, name, self.roll_axis, -IDLE['roll'] * shift * share)
        for name in SPINE:
            turn(rig, name, self.chest_side, -IDLE['breathe'] * breath)
        for side, out in (('Left', 1), ('Right', -1)):
            turn(rig, f'{side}Shoulder', Vector((0, -1, 0)), out * IDLE['shrug'] * breath)
        turn(rig, 'Head', Vector((0, 0, 1)), IDLE['head_yaw'] * math.sin(tau + 2.0))
        turn(rig, 'Head', self.chest_side, IDLE['head_pitch'] * math.sin(IDLE['breaths'] * tau + 0.7))
        if not legs:
            return None
        return [place_leg(rig, s, self.ankle[s], self.pole[s], self.foot_rot[s]) for s in ('Left', 'Right')]

    def capture(self):
        return {n: (b.rotation_quaternion.copy(), b.location.copy()) for n, b in ((n, self.rig.pose.bones[n]) for n in self.bones)}

    def stop(self, f, start, start_feet, end):
        """The braking step on frame f: from the sprint frame (start) into idle_ready's first frame (end)."""
        rig = self.rig
        s = STOP
        u = smooth(f / s['settle'])
        self.apply(self.blend(start, end, u))
        # carrying forward, dropping and sitting back, rocking forward past upright, then into the stance
        dip = bump(f, 0, s['low'], s['rise'])
        lean = -s['sit_back'] * dip + s['rock'] * bump(f, *s['rock_at'])
        back = (1 - smooth(f / s['low'])) * s['behind']
        self.move_hips(Vector((0, back * CM, -s['drop'] * CM * dip)))
        for name, share in zip(SPINE, (0.4, 0.3, 0.3)):
            turn(rig, name, self.chest_side, lean * share)
        turn(rig, 'neck', self.chest_side, -lean * 0.5)
        if f >= s['frames']:
            return
        # the feet: the lead foot planted where it stands from its plant frame, the trail foot swinging in
        lead_from = start_feet['Left'] + Vector((0, back * CM, 0))
        k = smooth(f / s['plant'])
        lead = lead_from.lerp(self.ankle['Left'], k)
        lead_rot = start_feet['LeftRot'].to_quaternion().slerp(self.foot_rot['Left'].to_quaternion(), k).to_matrix()
        place_leg(rig, 'Left', lead, self.pole['Left'], lead_rot)
        t0, t1 = s['trail']
        trail_from = start_feet['Right'] + Vector((0, s['behind'] * CM, 0))
        w = smooth((f - t0) / (t1 - t0)) if f > t0 else 0.0
        w = min(1.0, w)
        trail = trail_from.lerp(self.ankle['Right'], w)
        # it drops from the sprint's kick sooner than it comes forward, then skims in over the floor
        down = 1 - (1 - min(1.0, max(0.0, (f - t0) / (t1 - t0)))) ** 3
        trail.z = trail_from.z + (self.ankle['Right'].z - trail_from.z) * down
        if 0 < w < 1:
            trail.z += s['lift'] * CM * math.sin(math.pi * w)
        trail_rot = start_feet['RightRot'].to_quaternion().slerp(self.foot_rot['Right'].to_quaternion(), w).to_matrix()
        place_leg(rig, 'Right', trail, self.pole['Right'], trail_rot)


def key_all(rig, frame):
    for b in rig.pose.bones:
        b.keyframe_insert('rotation_quaternion', frame=frame)
        if b.name == 'Hips':
            b.keyframe_insert('location', frame=frame)


def fcurves(action):
    if getattr(action, 'layers', None):
        from bpy_extras import anim_utils
        bag = anim_utils.action_get_channelbag_for_slot(action, action.slots[0])
        return bag.fcurves if bag else []
    return action.fcurves


def linear(action):
    for fc in fcurves(action):
        for k in fc.keyframe_points:
            k.interpolation = 'LINEAR'


def sha(path):
    with open(path, 'rb') as f:
        return hashlib.sha256(f.read()).hexdigest()[:16]


def build(keep_mesh=False):
    """Load the soldier and write both clips onto its armature. Returns (rig, the clips' lengths)."""
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.fps = FPS
    bpy.ops.import_scene.gltf(filepath=GLB)
    rig = next(o for o in bpy.data.objects if o.type == 'ARMATURE')
    for o in [o for o in bpy.data.objects if o.type != 'ARMATURE']:
        if not (keep_mesh and o.parent == rig and 'lod0' in o.name):
            bpy.data.objects.remove(o)
    for track in list(rig.animation_data.nla_tracks):
        rig.animation_data.nla_tracks.remove(track)
    poser = Poser(rig)
    pb = rig.pose.bones
    report = {}

    # idle_ready: every frame of the loop solved and keyed; the last is the first again
    n = int(IDLE['seconds'] * FPS)
    ready = bpy.data.actions.new('idle_ready')
    rig.animation_data.action = ready
    bends, feet = [], {'Left': [], 'Right': []}
    first = None
    for f in range(n + 1):
        bends.append(poser.ready(f / FPS))
        for s in feet:
            feet[s].append(pb[f'{s}Foot'].head.copy())
        if f == 0:
            first = poser.capture()
        key_all(rig, f)
    linear(ready)
    rig.animation_data.action = None
    slide = max((p - feet[s][0]).length for s in feet for p in feet[s]) / CM
    knees = [math.degrees(min(b)) for b in zip(*bends)], [math.degrees(max(b)) for b in zip(*bends)]
    report['idle_ready'] = {'seconds': IDLE['seconds'], 'frames': n}
    print(f'  idle_ready: {n} frames, feet move {slide * 1000:.1f} mm, knees {knees[0][0]:.0f}-{knees[1][0]:.0f}° / {knees[0][1]:.0f}-{knees[1][1]:.0f}°')

    # stop: from a sprint stride into the stance
    sprint, at = STOP['from']
    start = poser.sample(sprint, at)
    poser.apply(start)
    start_feet = {s: pb[f'{s}Foot'].head.copy() for s in ('Left', 'Right')}
    start_feet.update({f'{s}Rot': pb[f'{s}Foot'].matrix.to_3x3() for s in ('Left', 'Right')})
    stop = bpy.data.actions.new('stop')
    rig.animation_data.action = stop
    for f in range(STOP['frames'] + 1):
        if f == STOP['frames']:
            poser.apply(first)
        else:
            poser.stop(f, start, start_feet, first)
        key_all(rig, f)
    linear(stop)
    rig.animation_data.action = None
    report['stop'] = {'seconds': round(STOP['frames'] / FPS, 4), 'frames': STOP['frames']}
    print(f'  stop: {STOP["frames"]} frames from {sprint} frame {at}')

    for action in (ready, stop):
        action.use_fake_user = True
        track = rig.animation_data.nla_tracks.new()
        track.name = action.name
        track.strips.new(action.name, 0, action)
        track.mute = True
    for b in pb:
        b.matrix_basis = Matrix.Identity(4)
    return rig, report


# --render <dir>: frames of both clips on the soldier, from the front three-quarter and the side, for review
RENDER = {
    'shots': [('idle_ready', f) for f in (0, 60, 120, 180)] + [('stop', f) for f in (0, 3, 5, 8, 12, 18)],
    'views': {'front': (2.2, -3.2, 1.3), 'side': (3.8, 0.0, 1.1)},
    'size': (320, 420),
}


def render(rig, out):
    """Cycles on the CPU (no GPU needed), a floor and a sun; one PNG per frame and view."""
    scene = bpy.context.scene
    scene.render.engine = 'CYCLES'
    scene.cycles.device = 'CPU'
    scene.cycles.samples = 8
    scene.cycles.use_denoising = False
    scene.render.resolution_x, scene.render.resolution_y = RENDER['size']
    scene.world = bpy.data.worlds.new('sky')
    scene.world.color = (0.6, 0.6, 0.65)
    sun = bpy.data.objects.new('sun', bpy.data.lights.new('sun', 'SUN'))
    sun.rotation_euler = (0.7, 0.2, 0.8)
    sun.data.energy = 3
    scene.collection.objects.link(sun)
    bpy.ops.mesh.primitive_plane_add(size=6)
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam'))
    scene.collection.objects.link(cam)
    scene.camera = cam
    os.makedirs(out, exist_ok=True)
    for name, f in RENDER['shots']:
        rig.animation_data.action = bpy.data.actions[name]
        scene.frame_set(f)
        for view, at in RENDER['views'].items():
            cam.location = Vector(at)
            cam.rotation_euler = (Vector((0, 0, 0.85)) - cam.location).to_track_quat('-Z', 'Y').to_euler()
            scene.render.filepath = os.path.join(out, f'{name}_{f:03d}_{view}.png')
            bpy.ops.render.render(write_still=True)
    print('rendered', out)


def main():
    if '--render' in sys.argv:
        rig, _ = build(keep_mesh=True)
        render(rig, sys.argv[sys.argv.index('--render') + 1])
        return
    rig, report = build()
    bpy.ops.object.select_all(action='DESELECT')
    rig.select_set(True)
    bpy.context.view_layer.objects.active = rig
    bpy.ops.export_scene.gltf(
        filepath=OUT, export_format='GLB', use_selection=True, export_animations=True,
        export_animation_mode='NLA_TRACKS', export_force_sampling=True, export_skins=False, export_yup=True,
        export_apply=False
    )
    print('wrote', OUT, f'{os.path.getsize(OUT) / 1e3:.0f} kB')
    info = {
        'fps': FPS,
        'clips': report,
        'soldier': sha(GLB),
        'script': sha(os.path.abspath(__file__)),
        'moves': sha(OUT),
    }
    with open(INFO, 'w') as f:
        json.dump(info, f, indent=2)
        f.write('\n')
    print('wrote', INFO)


if __name__ == '__main__':
    main()
