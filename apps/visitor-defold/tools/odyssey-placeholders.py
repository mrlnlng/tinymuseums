"""Placeholder art for the Odyssey Dash's endless run, until the artist's art comes.

Draws, into assets/odyssey/ (at half the sea scene's design px, like the rest of that folder):
  loot_shell.png, loot_pearl.png, loot_gem.png, loot_chest.png   the pickups beyond the star (lua/odyssey_tuning.lua)
  warn_big.png, warn_minor.png                                    the warning signs bobbing over obstacles

Run from anywhere: python3 apps/visitor-defold/tools/odyssey-placeholders.py  (needs Pillow)
"""
import math
import os
from PIL import Image, ImageDraw, ImageFilter

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'assets', 'odyssey')
SS = 4  # drawn this many times bigger, then shrunk, for smooth edges
INK = (74, 58, 53, 255)  # the mock's dark-brown outline


def canvas(w, h):
    return Image.new('RGBA', (w * SS, h * SS), (0, 0, 0, 0))


def save(im, name, w, h):
    im.resize((w, h), Image.LANCZOS).save(os.path.join(OUT, name + '.png'))


def P(*pts):
    return [(x * SS, y * SS) for x, y in pts]


def shadow(im, box, alpha=70):
    """A soft purple shadow under the pickup, like the stars'."""
    sh = Image.new('RGBA', im.size, (0, 0, 0, 0))
    ImageDraw.Draw(sh).ellipse([v * SS for v in box], fill=(96, 72, 160, alpha))
    sh = sh.filter(ImageFilter.GaussianBlur(3 * SS))
    sh.alpha_composite(im)
    return sh


def shell():
    w, h = 115, 98
    im = canvas(w, h)
    d = ImageDraw.Draw(im)
    cx, cy, r = 57, 70, 50
    fan = [(cx, cy)] + [(cx + r * math.cos(math.radians(a)), cy - r * math.sin(math.radians(a))) for a in range(200, -21, -4)]
    d.polygon(P(*fan), fill=(248, 168, 196, 255))
    for a in range(20, 161, 20):  # the ribs
        d.line(P((cx, cy), (cx + r * 0.95 * math.cos(math.radians(a)), cy - r * 0.95 * math.sin(math.radians(a)))), fill=(226, 112, 156, 255), width=3 * SS)
    d.line(P(*fan, fan[0]), fill=INK, width=4 * SS, joint='curve')
    d.polygon(P((cx - 14, cy - 2), (cx + 14, cy - 2), (cx + 9, cy + 14), (cx - 9, cy + 14)), fill=(240, 140, 178, 255), outline=INK, width=4 * SS)
    d.ellipse(P((cx - 22, cy - 40), (cx - 10, cy - 30)), fill=(255, 236, 244, 230))
    save(shadow(im, (18, 78, 98, 96)), 'loot_shell', w, h)


def pearl():
    w = h = 125
    im = canvas(w, h)
    d = ImageDraw.Draw(im)
    cx, cy, r = 62, 58, 44
    for i in range(r, 0, -1):  # a soft lilac-to-white sphere
        t = i / r
        c = (int(255 - 70 * t), int(250 - 74 * t), 255, 255)
        d.ellipse(P((cx - i - 6 * (1 - t), cy - i - 8 * (1 - t)), (cx + i - 6 * (1 - t), cy + i - 8 * (1 - t))), fill=c)
    d.ellipse(P((cx - r, cy - r), (cx + r, cy + r)), outline=INK, width=4 * SS)
    d.ellipse(P((cx - 26, cy - 30), (cx - 8, cy - 14)), fill=(255, 255, 255, 240))
    d.ellipse(P((cx + 14, cy + 18), (cx + 22, cy + 26)), fill=(255, 255, 255, 160))
    save(shadow(im, (24, 100, 102, 118)), 'loot_pearl', w, h)


def gem():
    w = h = 150
    im = canvas(w, h)
    d = ImageDraw.Draw(im)
    top, mid, bot = 28, 62, 132
    l, r, il, ir = 18, 132, 48, 102
    d.polygon(P((il, top), (ir, top), (r, mid), (75, bot), (l, mid)), fill=(46, 200, 176, 255))
    d.polygon(P((il, top), (ir, top), (94, mid), (56, mid)), fill=(132, 240, 220, 255))
    d.polygon(P((l, mid), (56, mid), (75, bot)), fill=(28, 160, 146, 255))
    d.polygon(P((94, mid), (r, mid), (75, bot)), fill=(36, 178, 160, 255))
    for a, b in (((l, mid), (r, mid)), ((56, mid), (75, bot)), ((94, mid), (75, bot)), ((il, top), (56, mid)), ((ir, top), (94, mid))):
        d.line(P(a, b), fill=(20, 110, 104, 255), width=2 * SS)
    d.line(P((il, top), (ir, top), (r, mid), (75, bot), (l, mid), (il, top)), fill=INK, width=4 * SS, joint='curve')
    d.polygon(P((60, 34), (72, 34), (64, 52), (54, 52)), fill=(240, 255, 252, 230))
    save(shadow(im, (36, 126, 114, 144)), 'loot_gem', w, h)


def chest():
    w, h = 215, 175
    im = canvas(w, h)
    d = ImageDraw.Draw(im)
    for x, y in ((70, 44), (96, 36), (122, 42), (146, 50), (84, 30), (110, 26)):  # coins spilling over the top
        d.ellipse(P((x - 14, y - 14), (x + 14, y + 14)), fill=(255, 212, 94, 255), outline=(206, 140, 30, 255), width=3 * SS)
    d.rounded_rectangle(P((24, 52), (191, 92)), radius=20 * SS, fill=(196, 112, 62, 255), outline=INK, width=4 * SS)  # lid
    d.rectangle(P((24, 84), (191, 152)), fill=(168, 92, 50, 255), outline=INK, width=4 * SS)  # body
    for x in (54, 161):  # gold bands
        d.rectangle(P((x - 9, 54), (x + 9, 152)), fill=(242, 193, 78, 255), outline=INK, width=3 * SS)
    d.rectangle(P((24, 84), (191, 96)), fill=(242, 193, 78, 255), outline=INK, width=3 * SS)
    d.rounded_rectangle(P((94, 92), (122, 124)), radius=5 * SS, fill=(255, 220, 110, 255), outline=INK, width=3 * SS)  # lock
    d.ellipse(P((104, 102), (112, 110)), fill=INK)
    save(shadow(im, (20, 140, 196, 170)), 'loot_chest', w, h)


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
    shell(); pearl(); gem(); chest()
    warn('warn_big', (232, 64, 52, 255), (255, 255, 255, 255))
    warn('warn_minor', (247, 185, 43, 255), INK)
