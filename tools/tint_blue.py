"""The Blue team's soldier texture: the orange-red team paint re-tinted to the darker team blue.

  python3 -I tools/tint_blue.py   (after tools/blender/process.py; needs Pillow and numpy)

Reads assets/models/raw/soldier_red.png, writes assets/models/soldier_blue.webp. Blue reads darker
than red (DESIGN.md: team colours differ in brightness too); the bright visor glow turns cyan.
"""
import os

import numpy as np
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
im = Image.open(os.path.join(ROOT, 'assets/models/raw/soldier_red.png')).convert('RGB')
hsv = np.array(im.convert('HSV')).astype(np.float32)
h, s, v = hsv[..., 0] * 360 / 255, hsv[..., 1] / 255, hsv[..., 2] / 255
paint = ((h < 32) | (h > 340)) & (s > 0.45) & (v > 0.2)
visor = paint & (v > 0.9) & (s < 0.8)
out = hsv.copy()
out[..., 0] = np.where(paint, np.where(visor, 190, 224) * 255 / 360, hsv[..., 0])
out[..., 2] = np.where(paint & ~visor, hsv[..., 2] * 0.82, hsv[..., 2])
Image.fromarray(out.astype(np.uint8), 'HSV').convert('RGB').resize((2048, 2048)).save(os.path.join(ROOT, 'assets/models/soldier_blue.webp'), quality=82)
print(f'team paint {paint.mean() * 100:.1f}% of texels; wrote assets/models/soldier_blue.webp')
