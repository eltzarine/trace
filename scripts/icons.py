"""Génère les icônes de l'appli (PNG) et l'icône SVG."""
from PIL import Image, ImageDraw

GREEN = (31, 111, 74, 255)
ROUTE = (228, 87, 46, 255)

def draw(size, pad_ratio=0.0, rounded=True):
    s = size * 4
    img = Image.new('RGBA', (s, s), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    if rounded:
        d.rounded_rectangle([0, 0, s - 1, s - 1], radius=int(s * 0.22), fill=GREEN)
    else:
        d.rectangle([0, 0, s, s], fill=GREEN)
    p = pad_ratio * s
    def P(x, y):  # coordonnées 0..1 dans la zone utile
        return (p + x * (s - 2 * p), p + y * (s - 2 * p))
    # montagnes
    d.polygon([P(.08, .78), P(.36, .36), P(.52, .56), P(.66, .42), P(.92, .78)], fill=(255, 255, 255, 235))
    # tracé
    pts = [P(.18, .72), P(.30, .62), P(.42, .66), P(.55, .52), P(.70, .58), P(.82, .30)]
    d.line(pts, fill=ROUTE, width=int(s * 0.055), joint='curve')
    r = s * 0.055
    for (x, y), c in [(pts[0], (47, 156, 107, 255)), (pts[-1], (196, 57, 47, 255))]:
        d.ellipse([x - r, y - r, x + r, y + r], fill=c, outline=(255, 255, 255, 255), width=int(s * 0.018))
    return img.resize((size, size), Image.LANCZOS)

draw(192).save('public/icons/icon-192.png')
draw(512).save('public/icons/icon-512.png')
draw(512, pad_ratio=0.12, rounded=False).save('public/icons/icon-maskable-512.png')
apple = Image.new('RGBA', (180, 180), GREEN)
apple.alpha_composite(draw(180, rounded=False))
apple.convert('RGB').save('public/icons/apple-touch-icon.png')

svg = '''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" role="img" aria-label="Trace">
<rect width="100" height="100" rx="22" fill="#1f6f4a"/>
<path d="M8 78 36 36 52 56 66 42 92 78Z" fill="#fff" fill-opacity=".92"/>
<path d="M18 72 30 62 42 66 55 52 70 58 82 30" fill="none" stroke="#e4572e" stroke-width="5.5" stroke-linecap="round" stroke-linejoin="round"/>
<circle cx="18" cy="72" r="5.5" fill="#2f9c6b" stroke="#fff" stroke-width="1.8"/>
<circle cx="82" cy="30" r="5.5" fill="#c4392f" stroke="#fff" stroke-width="1.8"/>
</svg>
'''
open('public/icons/icon.svg', 'w').write(svg)
print('icônes ok')
