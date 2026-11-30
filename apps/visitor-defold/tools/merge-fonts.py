# Builds assets/fonts/inspiratiq-sniglet.ttf for main/gui/ui.font: Inspiratiq with every character it
# lacks (… – — · # ( - / & % and more) taken from Sniglet. The web's --font-ui / --font-script stacks are
# "Inspiratiq, Sniglet, ...", so Chromium draws those characters in Sniglet (tools/font-fallback.mjs shows
# it); Defold has one font per text node and dropped them. Inspiratiq's own glyphs and line metrics win.
# Sniglet is OFL 1.1 (assets/fonts/Sniglet-OFL.txt): a font holding its glyphs is a derivative under it.
# Needs fontTools, pinned so a re-run writes the same bytes:
#   python3 -m venv /tmp/ft && /tmp/ft/bin/pip install fonttools==4.55.3
#   /tmp/ft/bin/python apps/visitor-defold/tools/merge-fonts.py
import os
import fontTools
from fontTools.ttLib import TTFont
from fontTools.pens.ttGlyphPen import TTGlyphPen

PIN = "4.55.3"
assert fontTools.version == PIN, f"fontTools {PIN} is pinned for bit-exact output; found {fontTools.version}"
fonts = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "assets", "fonts")
base = TTFont(os.path.join(fonts, "inspiratiq.otf"))
donor = TTFont(os.path.join(fonts, "Sniglet-Regular.ttf"))
assert base["head"].unitsPerEm == donor["head"].unitsPerEm and "glyf" in base and "glyf" in donor

have = base.getBestCmap()
glyf, hmtx, dglyphs = base["glyf"], base["hmtx"], donor.getGlyphSet()
added = []
for cp, name in sorted(donor.getBestCmap().items()):
    if cp in have:
        continue
    new = "sniglet." + name
    if new not in glyf:
        pen = TTGlyphPen(dglyphs)  # draws composites flat, so no component points at a missing glyph
        dglyphs[name].draw(pen)
        glyf[new] = pen.glyph()
        hmtx[new] = donor["hmtx"][name]
    for table in base["cmap"].tables:
        if table.isUnicode():
            table.cmap[cp] = new
    added.append(cp)
order = glyf.glyphOrder  # glyf[new] = ... appended each new name
base.setGlyphOrder(order)
base["head"].modified = base["head"].created  # bit-exact re-runs
base.save(os.path.join(fonts, "inspiratiq-sniglet.ttf"))
print(f"inspiratiq-sniglet.ttf: {len(added)} characters from Sniglet, {len(order)} glyphs")
