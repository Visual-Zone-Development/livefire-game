"""Flipbook sprite sheets for combat effects, drawn with noise in numpy (no downloads, no licences).

  python3 -I tools/make_vfx.py          (needs numpy and Pillow)

Writes assets/textures/vfx_<name>.webp: a 4 x 4 grid of 128 px frames (RGBA), played left to right,
top to bottom by src/render/fx.js.
  muzzle     16 different flash shapes (a random one per shot, not an animation)
  explosion  a fireball that blooms, cools and turns to smoke
  smoke      a soft puff that spreads and thins
  dust       a thick, billowing cloud lit from above, for blasts: it swells, then thins (tinted by fx.js)
  spark      a short streak, for sparks thrown off impacts (single frame, repeated)
  scorch     16 bullet holes and scorch marks for decals (one picked at random)
"""
import os

import numpy as np
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, 'assets/textures')
F = 128  # frame size
N = 4  # frames per row
rng = np.random.default_rng(11)
yy, xx = np.mgrid[0:F, 0:F].astype(np.float32)
cx = cy = (F - 1) / 2
dx, dy = (xx - cx) / (F / 2), (yy - cy) / (F / 2)
r = np.sqrt(dx * dx + dy * dy)
ang = np.arctan2(dy, dx)


def noise(scale, seed):
    g = np.random.default_rng(seed).random((scale + 3, scale + 3)).astype(np.float32)
    im = Image.fromarray((g * 255).astype(np.uint8)).resize((F + F // scale * 3, F + F // scale * 3), Image.BICUBIC)
    return np.asarray(im, dtype=np.float32)[:F, :F] / 255


def fbm(seed, octaves=4, base=4):
    out = np.zeros((F, F), np.float32)
    amp, tot = 1.0, 0.0
    for o in range(octaves):
        out += noise(base * 2 ** o, seed * 31 + o) * amp
        tot += amp
        amp *= 0.5
    return out / tot


def ramp(t, stops):
    """Colour ramp: stops = [(pos, (r, g, b)), ...]; t in 0..1 (array)."""
    pos = np.array([s[0] for s in stops], np.float32)
    cols = np.array([s[1] for s in stops], np.float32)
    out = np.zeros(t.shape + (3,), np.float32)
    for c in range(3):
        out[..., c] = np.interp(t, pos, cols[:, c])
    return out


def sheet(frames):
    img = np.zeros((F * N, F * N, 4), np.float32)
    for i, fr in enumerate(frames):
        y, x = divmod(i, N)
        img[y * F:(y + 1) * F, x * F:(x + 1) * F] = fr
    return Image.fromarray((np.clip(img, 0, 1) * 255).astype(np.uint8), 'RGBA')


def save(name, frames):
    sheet(frames).save(os.path.join(OUT, f'vfx_{name}.webp'), quality=90)
    print('wrote', name)


def muzzle(i):
    # A bright core with 4-6 ragged petals, a hot white centre and yellow-orange edges.
    petals = rng.integers(4, 7)
    rot = rng.random() * np.pi
    n = fbm(100 + i, 3, 3)
    star = np.abs(np.cos((ang + rot) * petals / 2)) ** 3
    reach = 0.35 + 0.6 * star * (0.6 + 0.6 * n)
    a = np.clip(1 - r / reach, 0, 1) ** 1.4
    core = np.clip(1 - r / 0.28, 0, 1) ** 1.2
    heat = np.clip(a * 0.8 + core, 0, 1)
    col = ramp(heat, [(0, (1, 0.45, 0.1)), (0.5, (1, 0.8, 0.35)), (1, (1, 1, 0.92))])
    return np.dstack([col, np.clip(a + core, 0, 1)])


def explosion(k):
    t = k / 15
    n = fbm(200 + k // 2, 5, 3)
    radius = 0.5 + 0.45 * (1 - (1 - t) ** 2)
    edge = radius * (0.55 + 0.75 * n)
    body = np.clip(1 - r / edge, 0, 1)
    dens = np.clip(body * 1.6 * (0.7 + 0.6 * n), 0, 1)
    heat = np.clip((1 - t * 1.25) * (body * 1.4 + n * 0.3), 0, 1)  # cools from the outside in
    fire = ramp(heat, [(0, (0.12, 0.11, 0.11)), (0.25, (0.45, 0.12, 0.04)), (0.55, (1, 0.45, 0.08)), (0.8, (1, 0.8, 0.35)), (1, (1, 1, 0.9))])
    alpha = dens * (1 - max(0, t - 0.6) / 0.4 * 0.85)
    return np.dstack([fire, alpha])


def smoke(k):
    t = k / 15
    n = fbm(300 + k // 3, 5, 3)
    radius = 0.55 + 0.4 * t
    body = np.clip(1 - r / (radius * (0.8 + 0.4 * n)), 0, 1) ** 1.5
    alpha = body * (0.95 - 0.85 * t) * (0.6 + 0.7 * n)
    grey = 0.55 + 0.25 * n
    return np.dstack([grey, grey, grey * 1.04, np.clip(alpha, 0, 1)])


def dust(k):
    # a heap of lumps made one cloud with ragged edges, dense in the middle, its top lit and its underside in shade
    t = k / 15
    n = fbm(500 + k // 4, 5, 3)
    fine = fbm(540 + k // 2, 4, 8)
    grow = 0.72 + 0.28 * (1 - (1 - t) ** 2)
    lumps = np.zeros((F, F), np.float32)
    g = np.random.default_rng(77)
    for _ in range(14):
        ox, oy = g.uniform(-0.4, 0.4), g.uniform(-0.36, 0.3)
        rr = g.uniform(0.36, 0.52) * grow
        d2 = ((dx - ox * grow) ** 2 + (dy - oy * grow) ** 2) / (rr * rr)
        lumps = np.maximum(lumps, np.sqrt(np.clip(1 - d2, 0, 1)))  # domes, not cones: the cloud keeps its size
    body = np.clip((lumps - 0.3 * (1 - n) - 0.2 * (fine - 0.3)) * 2.2, 0, 1)
    alpha = body * (1 - max(0, t - 0.45) / 0.55) ** 1.3
    shade = np.clip(0.6 + 0.3 * (-dy) / grow + 0.35 * (n - 0.5) + 0.25 * (fine - 0.5), 0.3, 1)  # lighter on top
    return np.dstack([shade, shade * 0.97, shade * 0.93, np.clip(alpha, 0, 1)])


def spark(_):
    # a thin bright streak along x, fading toward the tail
    along = np.clip(1 - np.abs(dx) / 0.95, 0, 1)
    tail = np.clip((dx + 1) / 2, 0, 1)
    thin = np.exp(-(dy / 0.06) ** 2)
    a = along * thin * (0.3 + 0.7 * tail)
    col = ramp(a, [(0, (1, 0.6, 0.2)), (1, (1, 0.98, 0.85))])
    return np.dstack([col, a])


def scorch(i):
    # a dark hole, a ring of soot, and a few radial streaks
    n = fbm(400 + i, 4, 4)
    streaks = np.abs(np.sin((ang + rng.random() * 6) * rng.integers(5, 9))) ** 6 * np.clip(1 - r / 0.9, 0, 1)
    soot = np.clip(1 - r / (0.4 + 0.45 * n), 0, 1) ** 1.6 * 0.8 + streaks * 0.12
    hole = np.clip(1 - r / 0.16, 0, 1) ** 0.5
    a = np.clip(soot + hole, 0, 1) * (0.85 + 0.15 * n)
    v = 0.05 + 0.1 * (1 - hole) * n
    return np.dstack([v, v, v * 1.05, a])


os.makedirs(OUT, exist_ok=True)
save('muzzle', [muzzle(i) for i in range(16)])
save('explosion', [explosion(k) for k in range(16)])
save('smoke', [smoke(k) for k in range(16)])
save('dust', [dust(k) for k in range(16)])
save('spark', [spark(k) for k in range(16)])
save('scorch', [scorch(i) for i in range(16)])
