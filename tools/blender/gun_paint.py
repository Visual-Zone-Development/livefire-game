"""Each gun's paint: clean gunmetal with black furniture (owner, 2026-12-05: option A of three painted
on the models and shown in the game).

  python -I tools/blender/gun_paint.py [smg sidearm ...]     (needs bpy, numpy and Pillow)

Reads assets/models/weapon_<code>.glb (it never changes them: their raw Meshy models are gone, so the
guns can't be rebuilt) and writes, in each model's own UV layout:
  weapon_<code>_paint.webp   the colour map the game uses in place of the model's own
  weapon_<code>_orm.webp     roughness (green) and metal (blue) to go with it
Meshy's own colour is a noisy near-black with pale wear along every edge, which read as scratched
chrome. The paint is placed by where each texel is on the gun: the upper part is satin gunmetal, the
lower part (grips, magazine, fore-end) black polymer. It keeps the model's coloured details (the
stripe, screens, shells) and a soft trace of its panel lines. It records each model's hash in
assets/models/gun-paint.json, so a test can tell when a gun changed without its paint.
"""
import hashlib
import json
import os
import sys

import bpy  # must come first
import numpy as np
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
OUT = os.path.join(ROOT, 'assets/models')
CODES = ['smg', 'sidearm', 'carbine', 'scattergun', 'longshot']
SIZE = 1024
# colour (as stored in the texture), roughness, metal
GUNMETAL = ((0.115, 0.125, 0.145), 0.42, 0.55)
POLYMER = ((0.045, 0.047, 0.052), 0.62, 0.0)
FURNITURE_BELOW = 0.42  # the lower part of the gun's height is furniture
PANEL_LINES = (0.75, 1.2, 0.6)  # the model's own light and dark, against its surroundings: floor, ceiling, strength
GRAIN = 0.05
KEEP_SATURATION = 0.35  # texels this saturated are the model's coloured details and stay as they are


def blur(a, r):
    for axis in (0, 1):
        c = np.cumsum(np.pad(a, [(r + 1, r) if i == axis else (0, 0) for i in (0, 1)], mode='edge'), axis=axis)
        a = (np.take(c, range(2 * r + 1, c.shape[axis]), axis) - np.take(c, range(0, c.shape[axis] - 2 * r - 1), axis)) / (2 * r + 1)
    return a


def texel_positions(mesh):
    """Where each texel of the gun's UVs is on the gun (metres, z up), and whether it is on the gun at all."""
    scene = bpy.context.scene
    scene.render.engine = 'CYCLES'
    scene.cycles.device = 'CPU'
    scene.cycles.samples = 1
    for o in scene.objects:
        o.select_set(o is mesh)
    bpy.context.view_layer.objects.active = mesh
    real = mesh.data.materials[0]
    img = bpy.data.images.new('texel_pos', SIZE, SIZE, float_buffer=True, is_data=True)
    tmp = bpy.data.materials.new('texel')
    tmp.use_nodes = True
    nt = tmp.node_tree
    nt.nodes.clear()
    emit, out, tex, geo = (nt.nodes.new(t) for t in ('ShaderNodeEmission', 'ShaderNodeOutputMaterial', 'ShaderNodeTexImage', 'ShaderNodeNewGeometry'))
    nt.links.new(geo.outputs['Position'], emit.inputs['Color'])
    nt.links.new(emit.outputs['Emission'], out.inputs['Surface'])
    tex.image = img
    nt.nodes.active = tex
    mesh.data.materials[0] = tmp
    bpy.ops.object.bake(type='EMIT', margin=4)
    mesh.data.materials[0] = real
    got = np.array(img.pixels[:], dtype=np.float32).reshape(SIZE, SIZE, 4)
    return got[..., :3], got[..., 3] > 0.5


def paint(code):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    glb = os.path.join(OUT, f'weapon_{code}.glb')
    bpy.ops.import_scene.gltf(filepath=glb)
    mesh = max((o for o in bpy.context.scene.objects if o.type == 'MESH'), key=lambda o: len(o.data.polygons))
    base = next(i for i in bpy.data.images if i.size[0] and 'normal' not in i.name and 'rough' not in i.name)
    if base.size[0] != SIZE:
        base.scale(SIZE, SIZE)
    own = np.array(base.pixels[:], dtype=np.float32).reshape(SIZE, SIZE, 4)[..., :3]
    at, on = texel_positions(mesh)
    low, high = at[on][:, 2].min(), at[on][:, 2].max()
    height = (at[..., 2] - low) / (high - low)
    value = own.max(2)
    floor, ceiling, strength = PANEL_LINES
    lines = np.clip(value / np.maximum(blur(value, 6), 1e-3), floor, ceiling) ** strength
    grain = blur(np.random.default_rng(5).random((SIZE, SIZE), dtype=np.float32), 1) - 0.5
    furniture = height < FURNITURE_BELOW
    pick = lambda i: np.where(furniture, POLYMER[i], GUNMETAL[i]).astype(np.float32)  # noqa: E731
    rgb = np.where(furniture[..., None], np.array(POLYMER[0], dtype=np.float32), np.array(GUNMETAL[0], dtype=np.float32))
    rgb = rgb * (lines * (1 + GRAIN * grain))[..., None]
    coloured = (value - own.min(2)) > KEEP_SATURATION * value
    rgb[coloured] = own[coloured]
    rough = pick(1) + GRAIN * grain
    metal = pick(2)
    to_image = lambda a: Image.fromarray((np.clip(a, 0, 1) * 255).astype(np.uint8)[::-1])  # noqa: E731  (Blender's rows run bottom-up)
    to_image(rgb).save(os.path.join(OUT, f'weapon_{code}_paint.webp'), quality=88, method=6)
    to_image(np.dstack([np.ones_like(rough), rough, metal])).save(os.path.join(OUT, f'weapon_{code}_orm.webp'), quality=88, method=6)
    sizes = [os.path.getsize(os.path.join(OUT, f'weapon_{code}_{k}.webp')) // 1024 for k in ('paint', 'orm')]
    print(f'{code}: furniture on {float((furniture & on).sum() / on.sum()) * 100:.0f}% of the gun, coloured details kept on {float((coloured & on).sum() / on.sum()) * 100:.1f}%, {sizes[0]} + {sizes[1]} KB')
    return hashlib.sha256(open(glb, 'rb').read()).hexdigest()


argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else [a for a in sys.argv[1:] if a in CODES]
record_path = os.path.join(OUT, 'gun-paint.json')
record = json.load(open(record_path)) if os.path.exists(record_path) else {}
for code in argv or CODES:
    record[code] = paint(code)
json.dump(dict(sorted(record.items())), open(record_path, 'w'), indent=2)
