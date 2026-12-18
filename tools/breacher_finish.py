"""Build the Breacher plate masks with Pillow and numpy. Run from any directory.
Red = exposed metal, green = stencil, blue = cavities. Tiles match breacher-plates.js.
"""
from pathlib import Path
import random
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

rng = random.Random(731)
atlas = Image.new("RGB", (1024, 512))
metal, ink, recess = (202, 0, 0), (0, 229, 0), (0, 0, 222)


def bolt(x, y, rx=9, ry=9):
    # A bevel, dark socket, washer and a hex recess.
    for radius, colour, offset in [(1.24, metal, 2), (1.18, recess, 0),
                                   (.78, (118, 0, 60), 1), (.44, recess, 0)]:
        w, h = rx * radius, ry * radius
        d.ellipse((x-w, y+offset-h, x+w, y+offset+h), fill=colour)


for tile in range(8):
    face = Image.new("RGB", (256, 256))
    d = ImageDraw.Draw(face)
    # A soft shadow below overlapping lips lifts the bevel off the main plate.
    if tile != 7:
        for y in range(16, 240):
            shade = int(48 * np.exp(-abs(y-19)/14) + 31 * ((y-16)/224)**2)
            d.line((12, y, 244, y), (0, 0, shade))
    # Wear collects along edges, with occasional groups of parallel scratches.
    for _ in range(33 if tile != 7 else 90):
        x, y = rng.randrange(20, 236), rng.randrange(20, 236)
        length = rng.randrange(3, 32)
        for i in range(rng.choice([1, 1, 2, 3])):
            d.line((x, y+i*4, x+length, y+i*4-length//3), (rng.randrange(55, 158), 0, 0))
    if tile == 7:
        for x in range(16, 240):
            if rng.random() < .41:
                d.line((x, 21, x+rng.randrange(2, 15), rng.randrange(35, 78)), metal, rng.randrange(1, 7))
        d.line((16, 20, 240, 20), (156, 0, 0), 9)
        d.line((16, 233, 240, 233), (0, 0, 120), 10)
    elif tile == 1:
        # Split stencil 07, the suit series. Centre it on the broad cap.
        stencil = Image.new("RGB", face.size)
        d = ImageDraw.Draw(stencil)
        d.polygon([(106, 64), (138, 64), (148, 80), (148, 166), (138, 182),
                   (106, 182), (96, 166), (96, 80)], ink)
        d.rectangle((111, 84, 132, 162), (0, 0, 0))
        d.rectangle((94, 118, 149, 125), (0, 0, 0))
        d.polygon([(157, 64), (206, 64), (206, 86), (180, 182),
                   (163, 182), (189, 87), (157, 87)], ink)
        d.rectangle((97, 195, 184, 199), metal)
        stencil = stencil.resize((172, 152), Image.Resampling.LANCZOS)
        face.paste(stencil, (27, 52), stencil.convert("L").point(lambda k: 255 if k else 0))
    elif tile == 2:
        for y in [120, 151]:
            d.line([(94, y), (128, y+19), (162, y)], ink, 11)
        for x in [57, 199]:
            bolt(x, 158, 8, 11)
    elif tile == 3:
        for x in [61, 195]:
            bolt(x, 128)
        d.line((86, 182, 170, 182), recess, 6)
    elif tile == 4:
        for x in [77, 179]:
            bolt(x, 49, 13, 6)
        d.rectangle((94, 196, 162, 202), ink)
    elif tile == 5:
        for x in [52, 204]:
            bolt(x, 128, 10, 32)
    elif tile == 6:
        for x in [54, 202]:
            bolt(x, 60, 12, 8)
        for x in range(76, 170, 16):
            d.polygon([(x, 190), (x+8, 190), (x+17, 176), (x+9, 176)], ink)
    else:
        for x in [66, 190]:
            bolt(x, 52, 7, 8)
        d.line((66, 201, 190, 201), recess, 5)
    # Break up the ink and keep an empty border between mipmapped tiles.
    pixels = np.array(face)
    pixels[np.random.default_rng(tile).random((256, 256)) < .038] = 0
    pixels[:9] = pixels[-9:] = pixels[:, :9] = pixels[:, -9:] = 0
    atlas.paste(Image.fromarray(pixels).filter(ImageFilter.GaussianBlur(.58)), (tile%4*256, tile//4*256))

atlas.save(Path(__file__).resolve().parents[1] / "assets/textures/breacher_finish.webp", lossless=True)
