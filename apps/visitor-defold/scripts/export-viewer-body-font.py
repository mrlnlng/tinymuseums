#!/usr/bin/env python3
"""Builds the viewer plaque's font: Sniglet with the symbols and emoji the web falls back to.

The web plaque uses the body font (Sniglet, --font-body) and the browser falls back to a system font
for glyphs Sniglet lacks: the note symbols (₊˚♬ ⊹ ⋆ ✿ ⭑ ✦ ⩊ ᐟ ݁), Latin accents Sniglet has, and
colour emoji (📚🦭📺🐈🪩🕺🍀). Defold has no per-character fallback, and its font compiler draws a
.notdef dash for anything outside `characters`, which is H2-27. This merges the missing outlines into
a viewer-only copy of Sniglet so the plaque draws them (the emoji as their monochrome outlines).

Usage: PYTHONPATH=<dir with fontTools> python3 scripts/export-viewer-body-font.py
Sources: assets/fonts/Sniglet-Regular.ttf (OFL), DejaVu Sans / FreeSerif / FreeSans (system, free),
fonts.gstatic.com Noto Emoji (OFL, placed at out/b2/NotoEmoji-Regular.ttf).
"""
import ast, os, re, sys
from fontTools.ttLib import TTFont
from fontTools.pens.ttGlyphPen import TTGlyphPen
from fontTools.pens.transformPen import TransformPen
from fontTools.pens.recordingPen import DecomposingRecordingPen
from fontTools.ttLib.tables._c_m_a_p import CmapSubtable

APP = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
BASE = os.path.join(APP, 'assets/fonts/Sniglet-Regular.ttf')
OUT = os.path.join(APP, 'assets/fonts/Sniglet-Emoji.ttf')
SOURCES = [
    '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf',
    '/usr/share/fonts/truetype/freefont/FreeSerif.ttf',
    '/usr/share/fonts/truetype/freefont/FreeSans.ttf',
    os.path.join(APP, 'out/b2/NotoEmoji-Regular.ttf'),
]
# Every non-ASCII character in the hall's painting titles and descriptions (epochs 33 and 34).
CHARS = ('…’“”•'
         '⊹₊⋆✿˚♬⩊ᐟ݁˖✦⭑'
         'éô'
         '📚🦭📺🐈🪩🕺🍀'
         '🌊🐥🫧')  # the sailing painting (lua/hall.lua ODYSSEY_PAINTING)
ASCII = ''.join(chr(c) for c in range(0x20, 0x7f))

def main():
    base = TTFont(BASE)
    base_upm = base['head'].unitsPerEm
    glyph_order = base.getGlyphOrder()
    glyf, hmtx = base['glyf'], base['hmtx']
    full = {}
    for sub in base['cmap'].tables:
        full.update(sub.cmap)
    srcs = []
    for path in SOURCES:
        if not os.path.exists(path):
            continue
        f = TTFont(path)
        srcs.append((path, f, f.getBestCmap(), f.getGlyphSet(), f['hmtx'], f['head'].unitsPerEm))
    added = []
    for ch in CHARS:
        cp = ord(ch)
        if cp in full:
            continue
        for path, f, scmap, gs, shmtx, upm in srcs:
            name = scmap.get(cp)
            if not name:
                continue
            scale = base_upm / upm
            pen = TTGlyphPen(gs)
            rec = DecomposingRecordingPen(gs)
            gs[name].draw(rec)
            rec.replay(TransformPen(pen, (scale, 0, 0, scale, 0, 0)))
            gname = 'uni%04X' % cp
            glyf[gname] = pen.glyph()
            adv, lsb = shmtx[name]
            hmtx[gname] = (int(round(adv * scale)), int(round(lsb * scale)))
            full[cp] = gname
            added.append((ch, os.path.basename(path)))
            break
    for ch, _ in added:
        glyf['uni%04X' % ord(ch)].recalcBounds(glyf)
    # The base has only a format 4 (BMP) cmap; emoji need a format 12 too.
    cmap_table = base['cmap']
    bmp = {cp: name for cp, name in full.items() if cp <= 0xFFFF}
    for sub in cmap_table.tables:
        if sub.format == 4:
            sub.cmap = dict(bmp)
    sub = CmapSubtable.newSubtable(12)
    sub.platformID, sub.platEncID, sub.language = 3, 10, 0
    sub.cmap = dict(full)
    cmap_table.tables.append(sub)
    base['name'].setName('Sniglet Emoji', 1, 3, 1, 0x409)
    base['name'].setName('Sniglet with the viewer plaque fallbacks (Noto Emoji, DejaVu, FreeFont)', 3, 3, 1, 0x409)
    base.save(OUT)
    # Keep everything body.font already covers, plus the fallbacks.
    with open(os.path.join(APP, 'main/gui/body.font')) as fh:
        line = next(l for l in fh if l.startswith('characters:'))
    base_chars = ast.literal_eval(line.split(': ', 1)[1].strip())
    chars = ''.join(sorted(set(base_chars + ''.join(ch for ch, _ in added) + CHARS), key=ord))
    print('added', len(added), added)
    print('characters', len(chars))
    font = os.path.join(APP, 'main/gui/viewer-body.font')
    with open(font, 'w') as fh:
        fh.write('font: "/assets/fonts/Sniglet-Emoji.ttf"\n')
        fh.write('material: "/builtins/fonts/font-df.material"\n')
        fh.write('size: 32\nantialias: 1\nalpha: 1.0\nshadow_alpha: 0.0\nshadow_blur: 0\n')
        fh.write('output_format: TYPE_DISTANCE_FIELD\n')
        fh.write('characters: "' + chars.replace('\\', '\\\\').replace('"', '\\"') + '"\n')
    print('wrote', OUT, 'and', font)

if __name__ == '__main__':
    main()
