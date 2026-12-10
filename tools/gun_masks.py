"""Each gun's accent mask: where its painted stripe and markings are, so the game can recolour them
and make them glow (src/render/gun-finish.js, looks in src/render/gun-looks.js).

  python3 -I tools/gun_masks.py [smg sidearm ...]     (needs Pillow and numpy)

Reads assets/models/weapon_<code>.glb (it never changes them), finds the orange-red texels of the
colour texture (the stripe the concept sheets in concept/weapons2/scifi give every gun), and writes
assets/models/weapon_<code>_mask.webp: white where the accent is, black elsewhere, in the model's
own UV layout. It also records the model's hash in assets/models/gun-masks.json, so a test can tell
when a gun was rebuilt (tools/blender/guns.py) without its mask. Run it after guns.py.
"""
import hashlib
import io
import json
import os
import struct
import sys

import numpy as np
from PIL import Image, ImageFilter

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, 'assets/models')
CODES = ['smg', 'sidearm', 'carbine', 'scattergun', 'longshot']
SIZE = 512
HUE = (345, 30)  # degrees: orange-red, short of the brass of the Scattergun's shells (about 45)
SATURATION = 0.4
VALUE = 0.18  # low enough for the stripe's shaded ends, which stayed orange-red when this was 0.3
MIN_PATCH = 700  # texels (of the model's 1024 px texture, after growing by 4) a patch needs to count as stripe


def colour_texture(path):
    """The base colour image embedded in a .glb."""
    data = open(path, 'rb').read()
    n = struct.unpack('<I', data[12:16])[0]
    doc = json.loads(data[20:20 + n])
    start = 20 + n + 8
    tex = doc['materials'][0]['pbrMetallicRoughness']['baseColorTexture']['index']
    texture = doc['textures'][tex]
    source = texture['source'] if 'source' in texture else texture['extensions']['EXT_texture_webp']['source']  # WebP images sit in the extension
    view = doc['bufferViews'][doc['images'][source]['bufferView']]
    at = start + view.get('byteOffset', 0)
    return Image.open(io.BytesIO(data[at:at + view['byteLength']])).convert('RGB')


def big_patches(on):
    """Only the patches of at least MIN_PATCH texels: the stripe's pieces, not flecks of orange wear,
    which made the recolour look like spattered paint."""
    h, w = on.shape
    seen = np.zeros_like(on, dtype=bool)
    keep = np.zeros_like(on, dtype=bool)
    for y0, x0 in zip(*np.nonzero(on)):
        if seen[y0, x0]:
            continue
        stack, patch = [(y0, x0)], []
        seen[y0, x0] = True
        while stack:
            y, x = stack.pop()
            patch.append((y, x))
            for ny, nx in ((y + 1, x), (y - 1, x), (y, x + 1), (y, x - 1)):
                if 0 <= ny < h and 0 <= nx < w and on[ny, nx] and not seen[ny, nx]:
                    seen[ny, nx] = True
                    stack.append((ny, nx))
        if len(patch) >= MIN_PATCH:
            ys, xs = zip(*patch)
            keep[ys, xs] = True
    return keep


def mask_of(img):
    hsv = np.asarray(img.convert('HSV'), dtype=np.float32)
    hue, sat, val = hsv[..., 0] * 360 / 255, hsv[..., 1] / 255, hsv[..., 2] / 255
    on = ((hue >= HUE[0]) | (hue <= HUE[1])) & (sat > SATURATION) & (val > VALUE)
    # judge patch size on a grown copy, so a stripe broken by a seam or a scratch counts as one patch
    grown = np.asarray(Image.fromarray((on * 255).astype(np.uint8)).filter(ImageFilter.MaxFilter(9))) > 127
    on = on & big_patches(grown)
    m = Image.fromarray((on * 255).astype(np.uint8))
    # grow it a texel and soften the edge, so the recolour leaves no orange fringe
    return m.filter(ImageFilter.MaxFilter(5)).filter(ImageFilter.GaussianBlur(1.2)).resize((SIZE, SIZE), Image.LANCZOS)


record_path = os.path.join(OUT, 'gun-masks.json')
record = json.load(open(record_path)) if os.path.exists(record_path) else {}
for code in [a for a in sys.argv[1:] if a in CODES] or CODES:
    glb = os.path.join(OUT, f'weapon_{code}.glb')
    m = mask_of(colour_texture(glb))
    m.save(os.path.join(OUT, f'weapon_{code}_mask.webp'), lossless=True)
    record[code] = hashlib.sha256(open(glb, 'rb').read()).hexdigest()
    print(code, 'accent covers %.2f%% of the texture' % (np.asarray(m).mean() / 2.55))
json.dump(dict(sorted(record.items())), open(record_path, 'w'), indent=2)
