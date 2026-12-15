#!/usr/bin/env python3
"""Compare atelier game shots to the owner's mock panorama.
Usage: python3 scripts/atelier-mock-compare.py <out-dir>
Reads <out-dir>/offsets.json {A,B,C: panorama px offset of the screen's left edge} and shot-X.png
(from scripts/lab-atelier-mock.mjs). Writes compare-X.png (mock slice | game | abs diff x3) and prints
mean abs diff (grey, 0-255) overall and over a 4x2 grid (columns x rows)."""
import json, os, sys
from PIL import Image, ImageChops

MOCK = '/home/shan/Downloads/feedback_mock_scenes_costume/Tiny Museum Scenes(%d).png'
W, H = 1366, 768
OFF18 = 655

def panorama():
    a = Image.open(MOCK % 17).convert('RGB'); b = Image.open(MOCK % 18).convert('RGB')
    p = Image.new('RGB', (W + OFF18, H), (255, 0, 255))
    p.paste(b, (OFF18, 0)); p.paste(a, (0, 0))  # M17 wins where it exists
    return p

def mean_grey(img):
    h = img.convert('L').histogram()
    n = sum(h)
    return sum(i * c for i, c in enumerate(h)) / n if n else 0.0

def main():
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    out = sys.argv[1]
    offs = json.load(open(os.path.join(out, 'offsets.json')))
    pano = panorama()
    for k in sorted(offs):
        path = os.path.join(out, 'shot-%s.png' % k)
        if not os.path.exists(path):
            print('%s: missing %s' % (k, path)); continue
        off = int(round(offs[k]))
        off = max(0, min(off, pano.width - W))
        mock = pano.crop((off, 0, off + W, H))
        game = Image.open(path).convert('RGB')
        if game.size != (W, H):
            game = game.resize((W, H))
        diff = ImageChops.difference(mock, game).point(lambda v: min(255, v * 3))
        raw = ImageChops.difference(mock, game)
        gap = 8
        sheet = Image.new('RGB', (3 * W + 2 * gap, H), (40, 40, 40))
        for i, im in enumerate((mock, game, diff)):
            sheet.paste(im, (i * (W + gap), 0))
        sheet = sheet.resize((2400, round(sheet.height * 2400 / sheet.width)), Image.LANCZOS)
        sheet.save(os.path.join(out, 'compare-%s.png' % k))
        print('%s: panorama off %.1f (used %d) mean abs diff %.2f' % (k, offs[k], off, mean_grey(raw)))
        cw, ch = W // 4, H // 2
        for r in range(2):
            row = [mean_grey(raw.crop((c * cw, r * ch, (c + 1) * cw, (r + 1) * ch))) for c in range(4)]
            print('   row %d: ' % r + '  '.join('%6.2f' % v for v in row))

main()
