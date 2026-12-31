"""First Light signage and smoked glass. Run with Pillow and DejaVu Sans installed."""
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

sheet = Image.new('RGB', (1024, 1024), '#232e40')
draw = ImageDraw.Draw(sheet)
font = lambda size: ImageFont.truetype('DejaVuSansCondensed-Bold.ttf', size)
# A recessed ribbon window with a warm reflected horizon and lit ceiling rails.
for y in range(16, 240):
    t = (y - 16) / 224
    glow = max(0, 1 - abs(t - .73) * 6)
    draw.line((0, y, 1023, y), tuple(int(a + b * t + c * glow)
              for a, b, c in [(22, 41, 37), (34, 48, 22), (51, 53, 12)]))
for x in range(0, 1024, 256):
    draw.rectangle((x+28, 45, x+216, 49), '#e5c190')
    draw.rectangle((x, 15, x+10, 240), '#172130')
    draw.line((x+11, 16, x+11, 239), '#7e8a96', 2)
draw.line((0, 240, 1023, 240), '#8391a3', 4)
for i, label in enumerate(['CONTROL', 'TOWER', 'HANGAR']):
    y = 264 + 240 * i
    draw.rectangle((0, y+18, 15, y+215), '#edb14e')
    draw.text((42, y+112), f'0{i+1}', font=font(212), fill='#ecf0f4', anchor='lm')
    draw.text((365, y+88), label, font=font(99), fill='#ecf0f4', anchor='lm')
    draw.text((370, y+175), 'D R I L L   /   Y A R D', font=font(34), fill='#eec37e', anchor='lm')
for i, color in enumerate(['#e7e4dc', '#e9ac46', '#344056', '#ffe0a3']):
    draw.rectangle((256*i, 988, 256*i+255, 1023), color)
sheet.save(Path(__file__).resolve().parents[1] / 'assets/maps/drillyard-panels.webp', quality=94)
