"""Build a Livefire map blockout in Blender from bastion.json or grid.json.

In Blender: Scripting tab → open this file → set MAP below → Run Script. It makes a "Livefire
<map>" collection with one cube per box, a wedge per ramp and an empty per point (spawns, goals,
the Core, weapon pads), named by kind so they're easy to select and replace with kit pieces.

Axes: the plans use x along the map, z north and y up; Blender is z-up, so plan (x, z, y)
becomes Blender (x, z, y) → (X = x, Y = z, Z = y). 1 Blender unit = 1 metre.

Not yet run in Blender from this repo (written alongside the plans); report anything that's off.
"""
import json
import os

import bpy

MAP = 'bastion'  # or 'grid'
HERE = os.path.dirname(bpy.data.filepath) if bpy.data.filepath else os.path.dirname(os.path.abspath(__file__))
data = json.load(open(os.path.join(HERE, f'{MAP}.json')))

coll = bpy.data.collections.new(f'Livefire {data["name"]}')
bpy.context.scene.collection.children.link(coll)

COLOURS = {'red': (1.0, 0.35, 0.24, 1), 'blue': (0.18, 0.42, 1.0, 1), 'floor': (0.29, 0.33, 0.37, 1), 'trench': (0.18, 0.21, 0.25, 1), 'ramp': (0.62, 0.69, 0.77, 1)}
materials = {}


def material(kind):
    key = 'red' if 'red' in kind else 'blue' if 'blue' in kind else kind if kind in COLOURS else 'block'
    if key not in materials:
        m = bpy.data.materials.new(f'kb_{key}')
        m.diffuse_color = COLOURS.get(key, (0.91, 0.93, 0.95, 1))
        materials[key] = m
    return materials[key]


def mesh_object(name, verts, faces, kind):
    me = bpy.data.meshes.new(name)
    me.from_pydata(verts, [], faces)
    me.update()
    ob = bpy.data.objects.new(name, me)
    ob.data.materials.append(material(kind))
    coll.objects.link(ob)
    return ob


CUBE_FACES = [(0, 1, 2, 3), (4, 7, 6, 5), (0, 4, 5, 1), (1, 5, 6, 2), (2, 6, 7, 3), (3, 7, 4, 0)]
for i, b in enumerate(data['boxes']):
    y0, y1 = b['y0'], max(b['y1'], b['y0'] + 0.02)  # trench floors are flat: give them a sliver
    v = [(b['x0'], b['z0'], y0), (b['x1'], b['z0'], y0), (b['x1'], b['z1'], y0), (b['x0'], b['z1'], y0),
         (b['x0'], b['z0'], y1), (b['x1'], b['z0'], y1), (b['x1'], b['z1'], y1), (b['x0'], b['z1'], y1)]
    mesh_object(f'{b["kind"]}.{i:03d}', v, CUBE_FACES, b['kind'])

for i, r in enumerate(data['ramps']):
    x0, x1, z0, z1, lo, hi = r['x0'], r['x1'], r['z0'], r['z1'], r['y0'], r['y1']
    # top height at each footprint corner, by the direction the ramp climbs
    def top(x, z):
        return {'+x': hi if x == x1 else lo, '-x': hi if x == x0 else lo, '+z': hi if z == z1 else lo, '-z': hi if z == z0 else lo}[r['rise']]
    base = min(lo, 0) if lo < 0 else lo
    corners = [(x0, z0), (x1, z0), (x1, z1), (x0, z1)]
    v = [(x, z, base) for x, z in corners] + [(x, z, top(x, z)) for x, z in corners]
    mesh_object(f'ramp.{i:03d}', v, CUBE_FACES, 'ramp')

for p in data['points']:
    name = p['kind'] + (f'_{p["team"]}' if p.get('team') else '')
    e = bpy.data.objects.new(name, None)
    e.empty_display_type = 'CIRCLE' if p['kind'] == 'goal' else 'PLAIN_AXES'
    e.empty_display_size = p.get('r', 0.6)
    e.location = (p['x'], p['z'], p['y'])
    coll.objects.link(e)

print(f'Livefire {data["name"]}: {len(data["boxes"])} boxes, {len(data["ramps"])} ramps, {len(data["points"])} points')
