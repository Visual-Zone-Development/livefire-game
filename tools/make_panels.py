"""Panel textures for the arena blocks: seams, a hint of per-panel variation, and a normal map.

  python3 -I tools/make_panels.py         (needs numpy and Pillow)

Writes assets/textures/panel_<kind>_albedo.webp and _normal.webp for each kind below. Albedo is
near-white greyscale: the game tints it per surface (white, grey, steel, floor), so one texture
serves every colour. Each texture covers TILE metres and repeats across the world.
"""
import os

import numpy as np
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, 'assets/textures')
SIZE = 1024
TILE = 2.0  # metres covered by one texture (the game's UV scale must match: TEXTURE_TILE in world.js)
rng = np.random.default_rng(7)

KINDS = {
    # panels per tile along u and v, seam width (m), bevel width (m), variation, noise, how dark a groove is (0 = black)
    'wall': dict(panels=(2, 2), seam=0.008, bevel=0.012, vary=0.025, noise=0.012, groove=0.55),
    'floor': dict(panels=(2, 2), seam=0.01, bevel=0.006, vary=0.03, noise=0.018, groove=0.55),
    'trim': dict(panels=(4, 1), seam=0.006, bevel=0.01, vary=0.015, noise=0.01, groove=0.55),
    # The large set (a theme's "panels": "large"): the high-key arena of concept/fp-view.png. Walls in
    # 2 m wide, 1 m tall panels and the floor in 2 m tiles, with thin, light seams, so a wall reads as
    # a few big clean plates rather than a grid of bathroom tiles.
    'wall_large': dict(panels=(1, 2), seam=0.006, bevel=0.01, vary=0.018, noise=0.01, groove=0.8),
    'floor_large': dict(panels=(1, 1), seam=0.008, bevel=0.006, vary=0.02, noise=0.014, groove=0.7),
    'wall_fortress': dict(panels=(1, 2), seam=0.009, bevel=0.012, vary=0.025, noise=0.018, groove=0.66),
    'floor_fortress': dict(panels=(1, 1), seam=0.012, bevel=0.009, vary=0.035, noise=0.024, groove=0.56),
}


def smooth_noise(scale, amp):
    """Value noise: random at a coarse grid, upsampled smoothly, tileable."""
    n = int(SIZE / scale)
    g = rng.random((n, n))
    img = Image.fromarray((g * 255).astype(np.uint8)).resize((SIZE, SIZE), Image.BICUBIC)
    # make it tile: blend with its own roll
    a = np.asarray(img, dtype=np.float32) / 255
    a = (a + np.roll(a, SIZE // 2, 0) + np.roll(a, SIZE // 2, 1) + np.roll(np.roll(a, SIZE // 2, 0), SIZE // 2, 1)) / 4
    return (a - a.mean()) * amp


def make(kind, panels, seam, bevel, vary, noise, groove):
    px = SIZE / TILE  # pixels per metre
    v, u = np.mgrid[0:SIZE, 0:SIZE].astype(np.float32)
    pw, ph = SIZE / panels[0], SIZE / panels[1]
    # distance (m) to the nearest seam in u and v
    du = np.minimum(u % pw, pw - u % pw) / px
    dv = np.minimum(v % ph, ph - v % ph) / px
    d = np.minimum(du, dv)
    if kind.endswith('_fortress'):
        # Clip each corner and recess a pair of fittings beside the chamfer.
        corner = du + dv - 0.075
        d = np.minimum(d, np.abs(corner) / np.sqrt(2))
        bolt = np.hypot(du - 0.102, dv - 0.036)
        d = np.minimum(d, np.maximum(0, bolt - 0.004))
        if kind == 'floor_fortress':
            # Two drainage slots inset from the edge of each deck plate.
            slot = np.hypot(np.maximum(0, abs(du - 0.55) - 0.105), dv - 0.048)
            d = np.minimum(d, np.maximum(0, slot - 0.008))
    # height: 0 in the seam groove, ramping up over the bevel, 1 on the panel face
    height = np.clip((d - seam / 2) / bevel, 0, 1)
    height = height * height * (3 - 2 * height)
    # per-panel brightness variation, plus soft large-scale noise and fine grain
    pid = (u // pw).astype(int) + 97 * (v // ph).astype(int)
    shade = rng.normal(0, vary, size=pid.max() + 1)[pid]
    albedo = 0.94 + shade + smooth_noise(64, noise) + smooth_noise(4, noise * 0.5)
    albedo = albedo * (groove + (1 - groove) * height)  # dark grooves
    if kind.endswith('_fortress'):
        albedo *= np.where(corner < 0, 0.88, 1.0)
    albedo = np.clip(albedo, 0, 1)
    # A cool graphite finish on the floor and ramp plates. The base tint still
    # comes from the map, so decks stay brighter than the surrounding floor.
    paint = [0.76, 0.80, 0.85] if kind == 'floor_fortress' else [1, 1, 1]
    rgb = (albedo[..., None] * 255 * paint).astype(np.uint8)
    Image.fromarray(rgb).save(os.path.join(OUT, f'panel_{kind}_albedo.webp'), quality=88)
    # normal from the height (tangent space, +y up in the image = OpenGL style; Babylon flips as needed)
    h = height * (0.002 if kind.endswith('_fortress') else 0.004) * px + smooth_noise(16, 0.08)
    gx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) / 2
    gy = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) / 2
    n = np.stack([-gx, gy, np.ones_like(h)], -1)
    n /= np.linalg.norm(n, axis=-1, keepdims=True)
    Image.fromarray(((n * 0.5 + 0.5) * 255).astype(np.uint8), 'RGB').save(os.path.join(OUT, f'panel_{kind}_normal.webp'), quality=90)
    print('wrote', kind)


os.makedirs(OUT, exist_ok=True)
for k, cfg in KINDS.items():
    if k == 'wall_fortress':
        rng = np.random.default_rng(19)
    make(k, **cfg)
