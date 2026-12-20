"""Draw the warning signs for the Odyssey Dash.

Outputs warn_big.png and warn_minor.png into assets/odyssey/ at half the sea scene's design scale.

Run from anywhere: python3 apps/visitor-defold/tools/odyssey-placeholders.py  (needs Pillow)
"""
import os
from PIL import Image, ImageDraw

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'assets', 'odyssey')
SS = 4  # drawn this many times bigger, then shrunk, for smooth edges
INK = (74, 58, 53, 255)  # the mock's dark-brown outline


def canvas(w, h):
    return Image.new('RGBA', (w * SS, h * SS), (0, 0, 0, 0))


def save(im, name, w, h):
    im.resize((w, h), Image.LANCZOS).save(os.path.join(OUT, name + '.png'))


def P(*pts):
    return [(x * SS, y * SS) for x, y in pts]


def warn(name, fill, mark):
    w, h = 120, 108
    im = canvas(w, h)
    d = ImageDraw.Draw(im)
    tri = ((60, 8), (114, 100), (6, 100))
    d.polygon(P(*tri), fill=(255, 255, 255, 255))  # a white rim so it reads on any sky or sea
    inner = ((60, 22), (102, 94), (18, 94))
    d.polygon(P(*inner), fill=fill)
    d.line(P(*inner, inner[0]), fill=INK, width=4 * SS, joint='curve')
    d.rounded_rectangle(P((54, 42), (66, 72)), radius=5 * SS, fill=mark)
    d.ellipse(P((53, 77), (67, 89)), fill=mark)
    save(im, name, w, h)


if __name__ == '__main__':
    warn('warn_big', (232, 64, 52, 255), (255, 255, 255, 255))
    warn('warn_minor', (247, 185, 43, 255), INK)
