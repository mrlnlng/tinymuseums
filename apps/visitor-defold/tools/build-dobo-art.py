#!/usr/bin/env python3
"""Builds assets/dobo/*.png, dobo.atlas and lua/dobo_art.lua from the Cozy UI Pack (dobo_ui) demo download.
Usage: python3 tools/build-dobo-art.py <pack dir>   (default: ~/Downloads/mocks/2026-12-13/DEMO_Cozy_UI_Pack_doboui)
Pack art is scaled by K so that a 160px-tall button becomes 40 css px at the engine's 3x texture scale."""
import os, sys, glob
from PIL import Image

SRC = sys.argv[1] if len(sys.argv) > 1 else os.path.expanduser("~/Downloads/mocks/2026-12-13/DEMO_Cozy_UI_Pack_doboui")
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "assets/dobo")
SCALE = 3          # texture px per css px
K = 0.75           # pack px -> texture px
os.makedirs(OUT, exist_ok=True)
for f in glob.glob(OUT + "/*.png"): os.remove(f)

def load(rel): return Image.open(os.path.join(SRC, rel)).convert("RGBA")

# wood palette (fill, lip, lip-dark, outline) -> target palettes for recolours
WOOD = [(221,154,121),(204,127,100),(176,92,76),(151,81,62)]
TARGET = {
  "red":   [(246,93,99),(186,45,73),(153,3,44),(151,81,62)],
  "green": [(139,201,52),(88,160,25),(52,112,10),(151,81,62)],
  "pink":  [(250,160,180),(232,120,150),(196,76,110),(151,81,62)],
}
def recolour(im, key):
  dst = TARGET[key]; out = []
  for r, g, b, al in im.getdata():
    if al == 0: out.append((r, g, b, al)); continue
    w = [1 / ((r-c[0])**2 + (g-c[1])**2 + (b-c[2])**2 + 30.0) for c in WOOD]; t = sum(w)
    out.append(tuple(min(255, max(0, round(sum(w[i] * dst[i][k] for i in range(4)) / t))) for k in range(3)) + (al,))
  n = Image.new("RGBA", im.size); n.putdata(out); return n

meta = {}   # name -> dict(w,h css, slice=(l,t,r,b) tex px or None, face=(top,bottom) fraction)
def save(name, im, slice=None, face=None):
  im = im.resize((max(1, round(im.width * K)), max(1, round(im.height * K))), Image.LANCZOS)
  im.save(os.path.join(OUT, name + ".png"))
  m = {"w": round(im.width / SCALE, 2), "h": round(im.height / SCALE, 2), "tw": im.width, "th": im.height}
  if slice: m["slice"] = tuple(round(v * K) for v in slice)
  if face: m["face"] = face
  meta[name] = m

# buttons: slice = (left, top, right, bottom) in ORIGINAL pack px; face = (top inset, bottom inset) as fractions of height
base = {"pill": load("Buttons/Round/RoundButton2_wood.png"), "rect": load("Buttons/Square/SquareButton2_wood.png"),
        "round": load("Buttons/Round/RoundButton1_wood.png"), "square": load("Buttons/Square/SquareButton1_wood.png")}
cream = {"pill": load("Buttons/Round/RoundButton2_white.png"), "rect": load("Buttons/Square/SquareButton2_white.png"),
         "round": load("Buttons/Round/RoundButton1_white.png")}
red_rect = load("Buttons/Square/SquareButton2_red.png")
CAP = {"pill": 80, "rect": 44}
for shape, img in base.items():
  for color in ("wood", "red", "green", "pink"):
    im = img if color == "wood" else recolour(img, color)
    if color == "red" and shape == "rect": im = red_rect
    save(f"btn_{shape}_{color}", im, slice=(CAP[shape], 0, CAP[shape], 0) if shape in CAP else None, face=(0.08, 0.24))
  if shape in cream: save(f"btn_{shape}_cream", cream[shape], slice=(CAP.get(shape, 0), 0, CAP.get(shape, 0), 0) if shape in CAP else None, face=(0.08, 0.24))

# arrows: brown-outline set, wood and cream
for name, n in [("left_wood",16),("up_wood",17),("down_wood",18),("right_wood",19),("up_cream",20),("down_cream",21),("left_cream",22),("right_cream",23)]:
  save("arrow_" + name, load(f"Arrows/BrownOutline/ArrowBrownOuline{n}.png"))

# glyph icons (128px set; outline set has the dark rim and sits better on cream)
for name, n in [("plus",19),("close",25),("heart",38),("heart_dark",39),("bolt",5)]:
  save("icon_" + name, load(f"Icons/Icons Default/128px/IconsDefault{n}_128px.png"))
for name, n in [("plus",19),("close",25),("heart",37),("heart_dark",38),("bolt",5)]:
  save("iconr_" + name, load(f"Icons/Icons Outline/128px/IconsOutline{n}_128px.png"))

# checkboxes
for name, rel in [("check_on","Checkbox2_checked"),("check_x","Checkbox2_checked2"),("check_off","Checkbox2_unchecked")]:
  save(name, load(f"Checkboxes/{rel}.png"))

# cards (coloured header band + cream body) and containers: uniform 9-slice
for name, rel, s in [("card_red","Cards/CardRegular/CardRegular1_red.png",(70,110,70,70)),("card_wood","Cards/CardRegular/CardRegular1_wood.png",(70,110,70,70)),
                     ("box_wood","Containers/Containers/Container1.png",(70,70,70,70)),("box_grey","Containers/Containers/Container3.png",(70,70,70,70)),
                     ("box_blue","Containers/Containers/ContainerAdvanced4.png",(70,70,70,70)),("note","Containers/Containers/NoteContainerSimple.png",None),
                     ("plank","Containers/Containers/WoodenContainer1.png",(30,30,30,30)),("hotbar","Inventory/InventoryHotbar.png",(30,30,30,30)),
                     ("slot","Inventory/ItemSlots/ItemSlotsDefault/ItemSlot1.png",None),("slot_sel","Inventory/ItemSlots/ItemSlotsSelected/ItemSlotSelected1.png",None)]:
  save(name, load(rel), slice=s)
# cream panel: the grey container warmed up so panels can be cream
gi = load("Containers/Containers/Container3.png")
warm = Image.new("RGBA", gi.size); warm.putdata([(min(255, r + 22), min(255, g + 20), min(255, b + 6), al) for r, g, b, al in gi.getdata()])
save("box_cream", warm, slice=(70,70,70,70))

# atlas + lua
names = sorted(meta)
with open(os.path.join(OUT, "dobo.atlas"), "w") as f:
  for n in names: f.write(f'images {{\n  image: "/assets/dobo/{n}.png"\n}}\n')
  f.write("extrude_borders: 2\n")
with open(os.path.join(ROOT, "lua/dobo_art.lua"), "w") as f:
  f.write("-- Generated by tools/build-dobo-art.py from the dobo_ui Cozy UI Pack. Do not edit. w,h are logical css px (textures are 3x);\n")
  f.write("-- slice = {left, top, right, bottom} 9-slice borders in texture px; face = {top inset, bottom inset} fractions of the height\n")
  f.write("-- (the lip) so labels sit on the painted face. Atlas: /assets/dobo/dobo.atlas, texture name \"dobo\".\n")
  f.write(f"local M = {{ SCALE = {SCALE} }}\nM.art = {{\n")
  for n in names:
    m = meta[n]; parts = [f"w = {m['w']}", f"h = {m['h']}", f"tw = {m['tw']}", f"th = {m['th']}"]
    if "slice" in m: parts.append("slice = {" + ", ".join(map(str, m["slice"])) + "}")
    if "face" in m: parts.append("face = {" + ", ".join(map(str, m["face"])) + "}")
    f.write(f"  {n} = {{ {', '.join(parts)} }},\n")
  f.write("}\nreturn M\n")
print(len(names), "images")
