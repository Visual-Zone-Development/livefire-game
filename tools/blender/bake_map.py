"""Bake a map's lighting in headless Blender: bevelled, framed blocks, soft sky light, the sun, and
the coloured glow of the team trims bouncing onto everything around them. The light (sky colours,
the sun's colour, strength and direction, how hard the trims glow) is the map's own, from the "bake"
part of its theme in concept/maps/themes.json.

  python -I tools/blender/bake_map.py <map> [--size 2048] [--samples 128] [--out <folder>]

Reads concept/maps/<map>.json (the only source of map geometry) and builds the same static pieces
world.js does: blocks, team trim strips, floors with trenches cut out, trench floors and pit walls,
ramps, the side strips and the plan's lights (team strips, white lamps, the Core's violet). The
bounce light takes its colours from the theme's surface tints. Then:
  - bevels every block's edges (chunky, like concept/map-kit.png)
  - frames the blocks like the kit sheet: a dark skirt along the foot of every standing block, and
    dark end posts and a cap on walls. The frame is cut out of the block, flush with it, so the
    shape the game collides with is unchanged
  - draws the plan's "shapes" (build_plans.py): true rings and smooth curved ramps in place of the
    stepped boxes and ramp cells they stand for (left out here, still collided with in the game),
    and glowing strips along sloped edges
  - UV 0: world-aligned panel coordinates (1 unit = TILE metres), for the panel textures
  - UV 1: a lightmap atlas, and bakes Cycles diffuse light (direct + bounce, no surface colour) into it
Writes assets/maps/<map>.glb (one mesh per surface, named surf_<surface>),
assets/maps/<map>_lightmap.ppm (light / 4, gamma-encoded; src/render/look.js scales it back; convert it to
WebP with Pillow: see the README) and assets/maps/<map>.bake.json (the plan's hash, so a test can
and the light it was baked under, so a test can tell when a map needs baking again). The settings
used for the shipped bakes:
  --size 2048 --samples 256

Axes: a game point (x, y, z) sits at Blender (-x, -z, y); the glTF export and Babylon's loader turn
that back into (x, y, z).
"""
import json
import math
import os
import sys
import time

import bpy  # must come first: it makes bmesh and mathutils importable
import bmesh
from mathutils import Vector

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
# python -I bake_map.py <map> …, or with the Blender app: blender -b -P bake_map.py -- <map> …
args = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else sys.argv[1:]
MAP = args[0] if args and not args[0].startswith('--') else 'bastion'
SIZE = int(args[args.index('--size') + 1]) if '--size' in args else 2048
SAMPLES = int(args[args.index('--samples') + 1]) if '--samples' in args else 128
THEME = json.load(open(os.path.join(ROOT, 'concept/maps/themes.json')))[MAP]
LIGHT = THEME['bake']
SKY = float(args[args.index('--sky') + 1]) if '--sky' in args else LIGHT['sky']
SUN = float(args[args.index('--sun') + 1]) if '--sun' in args else LIGHT['sunEnergy']
TILE = 2.0  # metres per panel texture repeat (TEXTURE_TILE in world.js)
OUT = args[args.index('--out') + 1] if '--out' in args else os.path.join(ROOT, 'assets/maps')  # --out: a trial bake somewhere else
plan = json.load(open(os.path.join(ROOT, f'concept/maps/{MAP}.json')))

# Surface colours for the bounce light (linear): the map's own tints, so a pale floor bounces pale
# light, and the glowing ones (team colours, white lamps, the Core's violet).
def srgb(h):
    c = [int(h[i:i + 2], 16) / 255 for i in (1, 3, 5)]
    return tuple(((v + 0.055) / 1.055) ** 2.4 if v > 0.04045 else v / 12.92 for v in c) + (1,)


SURFACES = {k: srgb(v) for k, v in THEME['surfaces'].items()}
SURFACES.update(red=srgb('#ff5a3c'), blue=srgb('#2f6bff'), lamp=srgb('#f4f6fa'), core=srgb('#b48cff'))
# How hard each emitter glows. A lamp is a small panel, so it needs more per square metre to light its patch of floor.
GLOW = {'red': 9.0 * LIGHT['glow'], 'blue': 12.0 * LIGHT['glow'], 'lamp': 7.0 * LIGHT['glow'], 'core': 9.0 * LIGHT['glow']}
# The kit's frame (concept/map-kit.png): a dark skirt, end posts and a cap.
SKIRT = 0.24  # height of the skirt along the foot of a standing block at least SKIRT_MIN tall
SKIRT_MIN = 1.0
POST = 0.32  # length of the dark post at each end of a wall
CAP = 0.14  # height of the dark cap along the top of a wall
WALL_THICK, WALL_LONG, WALL_TALL = 0.8, 3.0, 2.3  # what counts as a wall: thin, long and head-high
# What you walk on above the floor (platform, catwalk and tower tops, ramp slopes) is 'deck': its own
# value between the floor and the walls, so "stand here" never looks like "this stops you".
DECK_KINDS = ('platform', 'catwalk', 'tower', 'roof')


def surface_of(kind):
    if 'red' in kind:
        return 'red'
    if 'blue' in kind:
        return 'blue'
    if kind in ('floor', 'trench'):
        return kind
    if kind == 'outer':
        return 'outer'
    if kind in ('railing', 'pillar'):
        return 'steel'
    if kind in ('cover-waist', 'crate', 'wall', 'roof', 'ramp'):
        return 'grey'
    return 'white'


def P(x, y, z):
    return (-x, -z, y)


bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
mats = {}


def material(surface):
    if surface in mats:
        return mats[surface]
    m = bpy.data.materials.new(surface)
    m.use_nodes = True
    bsdf = m.node_tree.nodes['Principled BSDF']
    bsdf.inputs['Base Color'].default_value = SURFACES[surface]
    bsdf.inputs['Roughness'].default_value = 0.6
    if surface in GLOW:
        bsdf.inputs['Emission Color'].default_value = SURFACES[surface]
        bsdf.inputs['Emission Strength'].default_value = GLOW[surface]
    mats[surface] = m
    return m


objects = []


def box(name, x0, x1, y0, y1, z0, z1, surface, bevel=0.035, skip_bottom=False, skip_top=False, top=None):
    bm = bmesh.new()
    v = [bm.verts.new(P(x, y, z)) for (x, y, z) in
         [(x0, y0, z0), (x1, y0, z0), (x1, y0, z1), (x0, y0, z1), (x0, y1, z0), (x1, y1, z0), (x1, y1, z1), (x0, y1, z1)]]
    faces = [(0, 1, 2, 3), (4, 7, 6, 5), (0, 4, 5, 1), (1, 5, 6, 2), (2, 6, 7, 3), (3, 7, 4, 0)]
    for f in faces:
        bm.faces.new([v[i] for i in f])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    if bevel > 0:
        size = min(x1 - x0, y1 - y0, z1 - z0)
        w = min(bevel, size * 0.3)
        if w > 0.004:
            bmesh.ops.bevel(bm, geom=list(bm.edges), offset=w, segments=1 if surface == 'dark' else 2, profile=0.5, affect='EDGES', clamp_overlap=True)
    if skip_bottom:
        down = [f for f in bm.faces if f.normal.z < -0.99 and abs(min(vv.co.z for vv in f.verts) - y0) < 1e-4]
        bmesh.ops.delete(bm, geom=down, context='FACES')
    if skip_top:  # hidden under the piece stacked on it
        up = [f for f in bm.faces if f.normal.z > 0.99 and abs(max(vv.co.z for vv in f.verts) - y1) < 1e-4]
        bmesh.ops.delete(bm, geom=up, context='FACES')
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    ob = bpy.data.objects.new(name, me)
    ob.data.materials.append(material(surface))
    if top:  # the face you stand on gets its own surface
        ob.data.materials.append(material(top))
        for poly in me.polygons:
            if poly.normal.z > 0.99:
                poly.material_index = 1
    scene.collection.objects.link(ob)
    objects.append(ob)
    return ob


def framed(name, x0, x1, y0, y1, z0, z1, surface, standing, capped=True, top=None):
    """A block with the kit's frame cut out of it: skirt, and on walls end posts and a cap."""
    w, d, h = x1 - x0, z1 - z0, y1 - y0
    body0, body1 = y0, y1
    if standing and h >= SKIRT_MIN:
        box(f'{name}.skirt', x0, x1, y0, y0 + SKIRT, z0, z1, 'dark', skip_bottom=True, skip_top=True)
        body0 = y0 + SKIRT
    wall = min(w, d) <= WALL_THICK and max(w, d) >= WALL_LONG and h >= WALL_TALL
    if wall and capped and not top:  # a dark lid on a cube reads as floor, so only walls are capped
        box(f'{name}.cap', x0, x1, y1 - CAP, y1, z0, z1, 'dark', skip_bottom=True)
        body1 = y1 - CAP
    bottom = standing or body0 > y0
    capped_top = body1 < y1
    if wall and w >= d:
        box(f'{name}.post0', x0, x0 + POST, body0, body1, z0, z1, 'dark', skip_bottom=bottom, skip_top=capped_top)
        box(f'{name}.post1', x1 - POST, x1, body0, body1, z0, z1, 'dark', skip_bottom=bottom, skip_top=capped_top)
        x0, x1 = x0 + POST, x1 - POST
    elif wall:
        box(f'{name}.post0', x0, x1, body0, body1, z0, z0 + POST, 'dark', skip_bottom=bottom, skip_top=capped_top)
        box(f'{name}.post1', x0, x1, body0, body1, z1 - POST, z1, 'dark', skip_bottom=bottom, skip_top=capped_top)
        z0, z1 = z0 + POST, z1 - POST
    box(name, x0, x1, body0, body1, z0, z1, surface, skip_bottom=bottom, skip_top=capped_top, top=top)


def wedge(name, r, surface, deck=None):
    x0, x1, z0, z1, lo, hi = r['x0'], r['x1'], r['z0'], r['z1'], r['y0'], r['y1']
    top = lambda x, z: hi if {'+x': x == x1, '-x': x == x0, '+z': z == z1, '-z': z == z0}[r['rise']] else lo
    base = min(lo, hi)
    c = [(x0, z0), (x1, z0), (x1, z1), (x0, z1)]
    bm = bmesh.new()
    B = [bm.verts.new(P(x, base, z)) for x, z in c]
    T = [bm.verts.new(P(x, top(x, z), z)) for x, z in c]
    for q in [(T[0], T[3], T[2], T[1]), (B[0], B[1], B[2], B[3]), (B[0], T[0], T[1], B[1]), (B[1], T[1], T[2], B[2]), (B[2], T[2], T[3], B[3]), (B[3], T[3], T[0], B[0])]:
        # drop degenerate faces (the low end of a wedge has zero height)
        if len({tuple(round(k, 5) for k in vv.co) for vv in q}) == 4:
            bm.faces.new(q)
        elif len({tuple(round(k, 5) for k in vv.co) for vv in q}) == 3:
            seen, tri = set(), []
            for vv in q:
                k = tuple(round(a, 5) for a in vv.co)
                if k not in seen:
                    seen.add(k)
                    tri.append(vv)
            bm.faces.new(tri)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    ob = bpy.data.objects.new(name, me)
    ob.data.materials.append(material(surface))
    if deck:  # the slope you walk up
        ob.data.materials.append(material(deck))
        for poly in me.polygons:
            if poly.normal.z > 0.5:
                poly.material_index = 1
    scene.collection.objects.link(ob)
    objects.append(ob)


def cut(rect, holes):
    """The floor minus trench holes, as rectangles (same as world.js / map.js)."""
    pieces = [dict(x0=rect['x0'], x1=rect['x1'], z0=rect['z0'], z1=rect['z1'])]
    for h in holes:
        nxt = []
        for p in pieces:
            if h['x0'] >= p['x1'] or h['x1'] <= p['x0'] or h['z0'] >= p['z1'] or h['z1'] <= p['z0']:
                nxt.append(p)
                continue
            if h['x0'] > p['x0']:
                nxt.append({**p, 'x1': h['x0']})
            if h['x1'] < p['x1']:
                nxt.append({**p, 'x0': h['x1']})
            mx0, mx1 = max(p['x0'], h['x0']), min(p['x1'], h['x1'])
            if h['z0'] > p['z0']:
                nxt.append(dict(x0=mx0, x1=mx1, z0=p['z0'], z1=h['z0']))
            if h['z1'] < p['z1']:
                nxt.append(dict(x0=mx0, x1=mx1, z0=h['z1'], z1=p['z1']))
        pieces = nxt
    return pieces


# ---- the plan's shapes: round pieces drawn smooth (build_plans.py, "shapes") -------------------
SHAPES = plan.get('shapes', [])
LIGHT_KINDS = ('core', 'lamp', 'red', 'blue')
SPIRALS = [sh for sh in SHAPES if sh['kind'] == 'spiral']


def inside(pts, x, z):
    hit = False
    for (xa, za), (xb, zb) in zip(pts, pts[1:] + pts[:1]):
        if (za <= z) != (zb <= z) and x < xa + (z - za) / (zb - za) * (xb - xa):
            hit = not hit
    return hit


def drawn_by_shape(piece):
    """True when a shape draws this box or ramp, so it is left out here (the game still collides with it)."""
    cx, cz = (piece['x0'] + piece['x1']) / 2, (piece['z0'] + piece['z1']) / 2
    r = math.hypot(cx, cz)
    if 'rise' in piece or (piece['kind'] == 'platform' and piece['y0'] == 0):  # a curved ramp's cells and the blocks under them
        if any(sh['r0'] - 1 <= r <= sh['r1'] + 0.75 for sh in SPIRALS):
            return True
    if 'rise' in piece:
        return False
    for sh in SHAPES:
        if sh['kind'] == 'poly':
            if piece['kind'] == sh['surface'] and piece['y0'] == sh['y0'] and piece['y1'] == sh['y1'] and inside(sh['pts'], cx, cz):
                return True
            continue
        if sh['kind'] == 'ring' and sh['surface'] not in LIGHT_KINDS and piece['kind'] == sh['surface'] \
                and abs(piece['y0'] - sh['y0']) < 1e-6 and abs(piece['y1'] - sh['y1']) < 1e-6 \
                and sh['r0'] - 0.75 <= r <= sh['r1'] + 0.75:
            return True
    return False


def finish(name, bm, surface, top=None, bevel=0.035, smooth_sides=True):
    """Bevel the sharp edges only (so the seams between a curve's segments don't show), shade the
    curved sides smooth, and add the mesh like box() does."""
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    if bevel > 0:
        sharp = [e for e in bm.edges if len(e.link_faces) == 2 and e.calc_face_angle(0) > math.radians(35)]
        if sharp:
            bmesh.ops.bevel(bm, geom=sharp, offset=bevel, segments=2, profile=0.5, affect='EDGES', clamp_overlap=True)
    if smooth_sides:
        for f in bm.faces:
            f.smooth = abs(f.normal.z) < 0.7  # the curved walls; tops and bottoms stay flat
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    ob = bpy.data.objects.new(name, me)
    ob.data.materials.append(material(surface))
    if top:
        ob.data.materials.append(material(top))
        for poly in me.polygons:
            if poly.normal.z > 0.5:
                poly.material_index = 1
    scene.collection.objects.link(ob)
    objects.append(ob)


def ring(name, r0, r1, y0, y1, a0, a1, surface, top=None, bevel=0.035):
    """A band round the map's centre from radius r0 to r1 and angle a0 to a1 (degrees, +x toward +z)."""
    full = a1 - a0 >= 360 - 1e-6
    n = max(4, math.ceil((a1 - a0) / 3))
    bm = bmesh.new()
    rows = []
    for k in range(n + (0 if full else 1)):
        a = math.radians(a0 + (a1 - a0) * k / n)
        c, s_ = math.cos(a), math.sin(a)
        rows.append([bm.verts.new(P(r * c, y, r * s_)) for r, y in ((r0, y0), (r1, y0), (r1, y1), (r0, y1))])
    for k in range(len(rows) - (0 if full else 1)):
        A, B = rows[k], rows[(k + 1) % len(rows)]
        for i in range(4):
            j = (i + 1) % 4
            bm.faces.new((A[i], A[j], B[j], B[i]))
    if not full:
        bm.faces.new(rows[0])
        bm.faces.new(rows[-1][::-1])
    finish(name, bm, surface, top, bevel)


def poly(name, sh, surface, deck):
    """A block with slanted sides, from its outline, with the kit's skirt if it stands on the floor."""
    y0, y1 = sh['y0'], sh['y1']
    standing = y0 <= 0.01
    if standing and y1 - y0 >= SKIRT_MIN:
        prism(f'{name}.skirt', sh['pts'], y0, y0 + SKIRT, 'dark', None, sides_only=True)
        y0 += SKIRT
    prism(name, sh['pts'], y0, y1, surface, deck, bottom=not standing)


def prism(name, pts, y0, y1, surface, deck, bottom=True, sides_only=False):
    bm = bmesh.new()
    lo = [bm.verts.new(P(x, y0, z)) for x, z in pts]
    hi = [bm.verts.new(P(x, y1, z)) for x, z in pts]
    n = len(lo)
    for i in range(n):
        j = (i + 1) % n
        bm.faces.new((lo[i], lo[j], hi[j], hi[i]))
    ends = [bm.faces.new(hi), bm.faces.new(lo[::-1])]
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    hidden = ends if sides_only else [] if bottom else ends[1:]
    if hidden:
        bmesh.ops.delete(bm, geom=hidden, context='FACES_ONLY')
    finish(name, bm, surface, deck, bevel=0 if sides_only else 0.035, smooth_sides=False)


def floor_sheet(name, rect, holes, y, surface):
    """A floor with many holes as one sheet, so the lightmap keeps it in one piece (thin slivers band)."""
    xs = sorted({rect['x0'], rect['x1'], *(v for h in holes for v in (h['x0'], h['x1']) if rect['x0'] < v < rect['x1'])})
    zs = sorted({rect['z0'], rect['z1'], *(v for h in holes for v in (h['z0'], h['z1']) if rect['z0'] < v < rect['z1'])})
    bm = bmesh.new()
    verts = {}

    def at(i, j):
        if (i, j) not in verts:
            verts[(i, j)] = bm.verts.new(P(xs[i], y, zs[j]))
        return verts[(i, j)]

    for i in range(len(xs) - 1):
        for j in range(len(zs) - 1):
            cx, cz = (xs[i] + xs[i + 1]) / 2, (zs[j] + zs[j + 1]) / 2
            if not any(h['x0'] < cx < h['x1'] and h['z0'] < cz < h['z1'] for h in holes):
                bm.faces.new((at(i, j), at(i, j + 1), at(i + 1, j + 1), at(i + 1, j)))
    bm.normal_update()
    for f in bm.faces:
        if f.normal.z < 0:
            f.normal_flip()
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    ob = bpy.data.objects.new(name, me)
    ob.data.materials.append(material(surface))
    scene.collection.objects.link(ob)
    objects.append(ob)


def spiral(name, sh, surface, deck):
    """A curved ramp: smooth, from the ground at a0 up to `top` at a1 and level to a2, turned `turn`."""
    a0, a1, a2, top, turn = sh['a0'], sh['a1'], sh['a2'], sh['top'], sh['turn']
    h = lambda a: max(0.0, min(1.0, (a0 - a) / (a0 - a1))) * top
    n = math.ceil((a0 - a2) / 2)
    bm = bmesh.new()
    rows = []
    for k in range(n + 1):
        a = a2 + (a0 - a2) * k / n
        y = h(a)
        t = math.radians(a + turn)
        c, s_ = math.cos(t), math.sin(t)
        rows.append([bm.verts.new(P(r * c, yy, r * s_)) for r, yy in ((sh['r0'], 0), (sh['r1'], 0), (sh['r1'], y), (sh['r0'], y))])
    for k in range(n):
        A, B = rows[k], rows[k + 1]
        for i in (1, 2, 3):  # outer side, top, inner side; nothing underneath (it stands on the floor)
            j = (i + 1) % 4
            q = (A[i], A[j], B[j], B[i])
            if len({tuple(round(c, 5) for c in v.co) for v in q}) == 4:
                bm.faces.new(q)
            elif len({tuple(round(c, 5) for c in v.co) for v in q}) == 3:
                seen, tri = set(), []
                for v in q:
                    key = tuple(round(c, 5) for c in v.co)
                    if key not in seen:
                        seen.add(key)
                        tri.append(v)
                bm.faces.new(tri)
    bm.faces.new(rows[0][::-1])  # the level end
    finish(name, bm, surface, deck)
    if sh.get('edge'):  # a glowing strip along both edges, just under the lip
        for side, r in (('out', sh['r1'] + 0.012), ('in', sh['r0'] - 0.012)):
            bm = bmesh.new()
            prev = None
            for k in range(n + 1):
                a = a2 + (a0 - a2) * k / n
                y = h(a)
                t = math.radians(a + turn)
                c, s_ = math.cos(t), math.sin(t)
                row = [bm.verts.new(P(r * c, max(0.0, y - 0.13), r * s_)), bm.verts.new(P(r * c, max(0.0, y - 0.05), r * s_))]
                if prev and y > 0.15:
                    bm.faces.new((prev[0], prev[1], row[1], row[0]))
                prev = row
            finish(f'{name}.edge-{side}', bm, sh['edge'], bevel=0, smooth_sides=False)


def edge(name, a, b, surface, w=0.07, t=0.035):
    """A thin glowing strip lying on a slope from point a to point b."""
    dx, dz = b[0] - a[0], b[2] - a[2]
    L = math.hypot(dx, dz)
    nx, nz = -dz / L * w / 2, dx / L * w / 2
    bm = bmesh.new()
    v = []
    for p in (a, b):
        for sx in (-1, 1):
            for dy in (0.005, t):
                v.append(bm.verts.new(P(p[0] + sx * nx, p[1] + dy, p[2] + sx * nz)))
    # v: a(-,lo) a(-,hi) a(+,lo) a(+,hi) b(-,lo) b(-,hi) b(+,lo) b(+,hi)
    for q in ((1, 3, 7, 5), (0, 1, 5, 4), (2, 6, 7, 3), (0, 2, 3, 1), (4, 5, 7, 6)):
        bm.faces.new([v[i] for i in q])
    finish(name, bm, surface, bevel=0, smooth_sides=False)


# ---- geometry (mirrors world.js setMap) -------------------------------------------------------
floor = next(b for b in plan['boxes'] if b['kind'] == 'floor')
trenches = [b for b in plan['boxes'] if b['kind'] == 'trench']
for i, b in enumerate(plan['boxes']):
    if b['kind'] in ('floor', 'trench') or drawn_by_shape(b):
        continue
    h = max(b['y1'] - b['y0'], 0.02)
    team = 'red' if 'red' in b['kind'] else 'blue' if 'blue' in b['kind'] else None
    standing = b['y0'] <= floor['y1'] + 0.01
    deck = 'deck' if b['kind'] in DECK_KINDS else None
    if b['kind'] in ('railing', 'catwalk', 'roof'):
        box(f'{b["kind"]}.{i}', b['x0'], b['x1'], b['y0'], b['y0'] + h, b['z0'], b['z1'], surface_of(b['kind']), skip_bottom=standing, top=deck)
    else:
        # a team wall's glowing strip sits near its top, so it gets no cap
        framed(f'{b["kind"]}.{i}', b['x0'], b['x1'], b['y0'], b['y0'] + h, b['z0'], b['z1'], 'white' if team else surface_of(b['kind']), standing, capped=not team, top=deck)
    if team:
        box(f'trim-{team}.{i}', b['x0'] - 0.02, b['x1'] + 0.02, b['y1'] - 0.23, b['y1'] - 0.13, b['z0'] - 0.02, b['z1'] + 0.02, team, bevel=0.01)
# On a map with solid ground inside its walls (poly shapes), the floor buried under it is left out: it
# would only take room in the lightmap. Half a metre of floor stays under each block's edge.
buried = []
if any(sh['kind'] == 'poly' for sh in SHAPES):
    for b in plan['boxes']:
        if b['kind'] in ('outer', 'platform') and b['y0'] == 0 and min(b['x1'] - b['x0'], b['z1'] - b['z0']) > 3:
            buried.append(dict(x0=b['x0'] + 0.5, x1=b['x1'] - 0.5, z0=b['z0'] + 0.5, z1=b['z1'] - 0.5))
if buried:
    floor_sheet('floor.0', floor, trenches + buried, floor['y1'], 'floor')
for i, r in enumerate([] if buried else cut(floor, trenches)):
    box(f'floor.{i}', r['x0'], r['x1'], floor['y1'] - 0.5, floor['y1'], r['z0'], r['z1'], 'floor', bevel=0, skip_bottom=True)
for i, t in enumerate(trenches):
    box(f'trench.{i}', t['x0'], t['x1'], t['y1'] - 0.3, t['y1'], t['z0'], t['z1'], 'trench', bevel=0, skip_bottom=True)
    others = [o for o in trenches if o is not t]
    sides = [(t['x0'], t['x1'], t['z0'] - 0.04, t['z0']), (t['x0'], t['x1'], t['z1'], t['z1'] + 0.04), (t['x0'] - 0.04, t['x0'], t['z0'], t['z1']), (t['x1'], t['x1'] + 0.04, t['z0'], t['z1'])]
    # no wall where one trench opens into another
    walls = [r for x0, x1, z0, z1 in sides for r in cut(dict(x0=x0, x1=x1, z0=z0, z1=z1), others)]
    for j, r in enumerate(walls):
        box(f'pit.{i}.{j}', r['x0'], r['x1'], t['y1'], floor['y1'], r['z0'], r['z1'], 'steel', bevel=0)
for i, r in enumerate(plan['ramps']):
    if not drawn_by_shape(r):
        wedge(f'ramp.{i}', r, 'grey', deck='deck')
for i, sh in enumerate(SHAPES):
    if sh['kind'] == 'ring':
        light = sh['surface'] in LIGHT_KINDS
        surface = sh['surface'] if light else surface_of(sh['surface'])
        deck = 'deck' if sh['surface'] in DECK_KINDS else None
        for j, (a0, a1) in enumerate(sh['arcs']):
            ring(f'shape.{i}.{j}', sh['r0'], sh['r1'], sh['y0'], sh['y1'], a0, a1, surface, deck, bevel=0 if light else 0.035)
    elif sh['kind'] == 'spiral':
        spiral(f'shape.{i}', sh, 'grey', 'deck')
    elif sh['kind'] == 'poly':
        poly(f'shape.{i}', sh, surface_of(sh['surface']), 'deck' if sh['surface'] in DECK_KINDS else None)
    elif sh['kind'] == 'edge':
        edge(f'shape.{i}', sh['a'], sh['b'], sh['surface'])
W, D = plan['size'][0] / 2, plan['size'][1] / 2
for team, sx in (('red', -1), ('blue', 1)):
    x = sx * (W - 0.3)
    if any(b['x0'] < x < b['x1'] for b in buried):
        continue  # the wall there is solid ground: the strip would be inside it
    box(f'side-{team}', x - 0.06, x + 0.06, 5.6 - 0.125, 5.6 + 0.125, -(D - 1), D - 1, team, bevel=0.01)
for i, b in enumerate(plan.get('lights', [])):  # strips and panels set into the blocks: emitters, nothing to collide with
    box(f'light-{b["kind"]}.{i}', b['x0'], b['x1'], b['y0'], b['y1'], b['z0'], b['z1'], b['kind'], bevel=0.01)

# One mesh, so a single lightmap atlas covers it all.
for ob in objects:
    ob.select_set(True)
bpy.context.view_layer.objects.active = objects[0]
bpy.ops.object.join()
mesh_ob = bpy.context.view_layer.objects.active
mesh_ob.name = f'{MAP}_static'
me = mesh_ob.data
print('triangles', sum(len(p.vertices) - 2 for p in me.polygons))

# ---- UV 0: world-aligned panels ---------------------------------------------------------------
panel = me.uv_layers.new(name='UVMap')
for poly in me.polygons:
    n = poly.normal
    ax = max(range(3), key=lambda k: abs(n[k]))
    for li in poly.loop_indices:
        co = me.vertices[me.loops[li].vertex_index].co
        gx, gy, gz = -co.x, co.z, -co.y  # back to game axes
        if ax == 2:  # Blender Z = game up: a floor or ceiling
            uv = (gx, gz)
        elif ax == 0:  # game x faces
            uv = (gz, gy)
        else:  # game z faces
            uv = (gx, gy)
        panel.data[li].uv = (uv[0] / TILE, uv[1] / TILE)

# ---- UV 1: the lightmap atlas -------------------------------------------------------------------
lm = me.uv_layers.new(name='Lightmap')
me.uv_layers.active = lm
bpy.ops.object.mode_set(mode='EDIT')
bpy.ops.mesh.select_all(action='SELECT')
bpy.ops.uv.smart_project(angle_limit=math.radians(60), island_margin=0.0, area_weight=1.0, scale_to_bounds=False)
bpy.ops.uv.pack_islands(margin=4 / SIZE, rotate=True)
bpy.ops.object.mode_set(mode='OBJECT')

# ---- lights -------------------------------------------------------------------------------------
world = bpy.data.worlds.new('chamber')
world.use_nodes = True
# Sim-chamber light: bright overhead, falling off to dark below the horizon, so tops are lit,
# sides are dimmer and undersides dark (a flat, even sky washes all the shading out).
nt = world.node_tree
coord = nt.nodes.new('ShaderNodeTexCoord')
sep = nt.nodes.new('ShaderNodeSeparateXYZ')
ramp = nt.nodes.new('ShaderNodeValToRGB')
ramp.color_ramp.elements[0].position = 0.35
ramp.color_ramp.elements[0].color = (*LIGHT['skyLow'], 1)  # light from below the horizon: the fill that keeps shade from going black
ramp.color_ramp.elements[1].position = 1.0
ramp.color_ramp.elements[1].color = (*LIGHT['skyTop'], 1)
mid = ramp.color_ramp.elements.new(0.55)
mid.color = (*LIGHT['skyMid'], 1)
remap = nt.nodes.new('ShaderNodeMapRange')
remap.inputs['From Min'].default_value = -1
remap.inputs['From Max'].default_value = 1
nt.links.new(coord.outputs['Generated'], sep.inputs[0])
nt.links.new(sep.outputs['Z'], remap.inputs['Value'])
nt.links.new(remap.outputs['Result'], ramp.inputs['Fac'])
nt.links.new(ramp.outputs['Color'], nt.nodes['Background'].inputs[0])
nt.nodes['Background'].inputs[1].default_value = SKY
scene.world = world
sun = bpy.data.objects.new('sun', bpy.data.lights.new('sun', 'SUN'))
sun.data.energy = SUN
sun.data.color = LIGHT['sunColor']
sun.data.angle = math.radians(12)
d = Vector(P(*LIGHT['sun'])).normalized()  # the way the light travels, in game axes; x = 0 lights both teams' halves alike
sun.rotation_euler = d.to_track_quat('-Z', 'Y').to_euler()
scene.collection.objects.link(sun)

# ---- bake ----------------------------------------------------------------------------------------
scene.render.engine = 'CYCLES'
scene.cycles.device = 'CPU'
scene.cycles.samples = SAMPLES
scene.cycles.max_bounces = 4
img = bpy.data.images.new(f'{MAP}_lightmap', SIZE, SIZE, float_buffer=True)
for m in me.materials:
    node = m.node_tree.nodes.new('ShaderNodeTexImage')
    node.image = img
    m.node_tree.nodes.active = node
scene.render.bake.margin = 6
t0 = time.time()
bpy.ops.object.bake(type='DIFFUSE', pass_filter={'DIRECT', 'INDIRECT'}, use_clear=True, uv_layer='Lightmap')
print(f'baked {SIZE}px x {SAMPLES} samples in {time.time() - t0:.0f} s')

# Store light / 4, gamma-encoded. Denoise first with a light blur that stays inside the baked
# islands (Blender 5's compositor, which has OIDN, needs a GPU this pipeline doesn't have).
import numpy as np  # noqa: E402  (bpy bundles numpy)

os.makedirs(OUT, exist_ok=True)
px = np.array(img.pixels[:], dtype=np.float32).reshape(SIZE, SIZE, 4)[::-1]  # Blender rows run bottom-up
rgb, cover = px[:, :, :3], (px[:, :, 3:] > 0.5).astype(np.float32)


def blur(a, r=2):
    k = np.exp(-0.5 * (np.arange(-r, r + 1) / (r / 1.5)) ** 2)
    k /= k.sum()
    for axis in (0, 1):
        a = sum(np.roll(a, i - r, axis) * k[i] for i in range(len(k)))
    return a


soft = blur(rgb * cover) / np.maximum(blur(cover), 1e-4)
a = np.where(cover > 0, soft, rgb)
enc = np.clip(a / 4.0, 0, 1) ** (1 / 2.2)
ppm = os.path.join(OUT, f'{MAP}_lightmap.ppm')
with open(ppm, 'wb') as f:
    f.write(f'P6 {SIZE} {SIZE} 255\n'.encode())
    f.write((enc * 255 + 0.5).astype(np.uint8).tobytes())
lit = a[cover[:, :, 0] > 0]
print('light: mean %.2f  p10 %.2f  p50 %.2f  p90 %.2f  max %.2f' % (lit.mean(), *np.percentile(lit, [10, 50, 90]), lit.max()))

# ---- export: one mesh per surface, both UV sets, no materials (world.js makes them) ----------
for n in [n for n in bpy.context.scene.objects if n.type != 'MESH']:
    bpy.data.objects.remove(n, do_unlink=True)
bpy.ops.object.select_all(action='SELECT')
bpy.context.view_layer.objects.active = mesh_ob
bpy.ops.mesh.separate(type='MATERIAL')
for ob in bpy.context.scene.objects:
    ob.name = f'surf_{ob.data.materials[0].name}'
path = os.path.join(OUT, f'{MAP}.glb')
bpy.ops.export_scene.gltf(filepath=path, export_format='GLB', export_materials='PLACEHOLDER', export_yup=True, export_texcoords=True, export_normals=True, export_apply=True)
print('wrote', os.path.relpath(path, ROOT), f'{os.path.getsize(path) / 1e6:.2f} MB')
# Which plan this bake came from: tests/bake.test.mjs fails if the plan changes without a rebake.
import hashlib  # noqa: E402

with open(os.path.join(ROOT, f'concept/maps/{MAP}.json'), 'rb') as f:
    plan_hash = hashlib.sha256(f.read()).hexdigest()
json.dump({'plan': f'concept/maps/{MAP}.json', 'sha256': plan_hash, 'size': SIZE, 'samples': SAMPLES, 'light': {**LIGHT, 'sky': SKY, 'sunEnergy': SUN}, 'surfaces': THEME['surfaces']}, open(os.path.join(OUT, f'{MAP}.bake.json'), 'w'), indent=2)
