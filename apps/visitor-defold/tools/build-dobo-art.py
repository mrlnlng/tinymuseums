#!/usr/bin/env python3
"""Builds assets/dobo/*.png, dobo.atlas, doboicons.atlas and lua/dobo_art.lua from the full Cozy UI Pack (dobo_ui).
Usage: python3 tools/build-dobo-art.py <pack dir>   (default: ~/Downloads/mocks/Cozy_UI_Pack_doboui)
Pack art is scaled (K = 0.75 by default, less for the big containers) so a 160px-tall button becomes 40 css px at the engine's 3x
texture scale. Names are listed in lua/dobo_art.lua; main/ui_kit/dobo.lua is the only thing that should read them."""
import os, sys, glob, re
from PIL import Image

SRC = sys.argv[1] if len(sys.argv) > 1 else os.path.expanduser("~/Downloads/mocks/Cozy_UI_Pack_doboui")
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "assets/dobo")
SCALE = 3
os.makedirs(OUT, exist_ok=True)
for f in glob.glob(OUT + "/*.png"):
  if not os.path.basename(f).startswith("badge_"): os.remove(f)   # badge_* are hand-made house art, not from the pack

def load(rel):
  p = os.path.join(SRC, rel + ".png")
  if not os.path.exists(p): raise SystemExit("missing " + p)
  return Image.open(p).convert("RGBA")

ui, icons = {}, {}   # name -> meta
def save(table, name, im, k=0.75, slice=None, face=None):
  im = im.resize((max(1, round(im.width * k)), max(1, round(im.height * k))), Image.LANCZOS)
  im.save(os.path.join(OUT, name + ".png"))
  m = {"w": round(im.width / SCALE, 2), "h": round(im.height / SCALE, 2), "tw": im.width, "th": im.height}
  if slice: m["slice"] = tuple(round(v * k) for v in slice)
  if face: m["face"] = face
  table[name] = m

C = ["blue", "cream", "gray", "green", "lime", "pink", "red", "turquoise", "white", "wood", "yellow"]
FACE = (0.08, 0.24)

# buttons: pill (Round2), rect (Square2), round (Round1), square (Square1), soft (Inflated2 wide), softround (Inflated1)
for c in C:
  save(ui, f"btn_pill_{c}", load(f"Buttons/Round/RoundButton2_{c}"), slice=(80, 0, 80, 0), face=FACE)
  save(ui, f"btn_rect_{c}", load(f"Buttons/Square/SquareButton2_{c}"), slice=(44, 0, 44, 0), face=FACE)
  save(ui, f"btn_round_{c}", load(f"Buttons/Round/RoundButton1_{c}"), face=FACE)
  save(ui, f"btn_square_{c}", load(f"Buttons/Square/SquareButton1_{c}"), face=FACE)
  save(ui, f"btn_soft_{c}", load(f"Buttons/Inflated/InflatedButton2_{c}"), slice=(50, 0, 50, 0), face=FACE)
  save(ui, f"btn_softround_{c}", load(f"Buttons/Inflated/InflatedButton1_{c}"), face=FACE)
  # hex: the long tag with pointed ends (Hexagonal2); the points stay whole in the 9-slice ends
  save(ui, f"btn_hex_{c}", load(f"Buttons/Hexagonal/HexagonalButton2_{c}"), slice=(70, 0, 70, 0), face=FACE)

# colour order of the numbered containers / frames / labels / headers / slots
N = {1: "wood", 2: "cream", 3: "gray", 4: "blue", 5: "turquoise", 6: "green", 7: "pink", 8: "lime", 9: "red", 10: "yellow"}
for n, c in N.items():
  save(ui, f"box_{c}", load(f"Containers/Containers/Container{n}"), slice=(70, 70, 70, 70))
  save(ui, f"boxin_{c}", load(f"Containers/Containers/ContainerAdvanced{n}"), slice=(70, 70, 70, 70))
  save(ui, f"frame_{c}", load(f"Frames/Frame{n}"), slice=(70, 70, 70, 70))
  save(ui, f"label_{c}", load(f"Labels/Label{n}"), slice=(40, 0, 40, 0))
  save(ui, f"header_{c}", load(f"Headers/Header{n}"), k=0.4, slice=(190, 0, 190, 0))
  save(ui, f"slot_{c}", load(f"Inventory/ItemSlots/ItemSlotsDefault/ItemSlot{n}"))
  save(ui, f"slotsel_{c}", load(f"Inventory/ItemSlots/ItemSlotsSelected/ItemSlotSelected{n}"))
  save(ui, f"nbhead_{c}", load(f"Headers/NotebookHeader{n}"), slice=(120, 0, 120, 0))
for c in ("blue", "cream", "gray", "green", "lime", "pink", "red", "turquoise", "wood", "yellow"):
  save(ui, f"card_{c}", load(f"Cards/CardRegular/CardRegular1_{c}"), slice=(70, 110, 70, 70))
  save(ui, f"cardx_{c}", load(f"Cards/CardAdvanced/CardAdvanced1_{c}"), slice=(70, 110, 70, 70))
for n in ("CardAvailable", "CardClaimed", "CardDefault"):
  save(ui, "card_" + n[4:].lower(), load("Cards/States/" + n), slice=(70, 110, 70, 70))
for rel, name in (("Cards/CardRegular/Card2", "card_zigzag"), ("Cards/CardRegular/Card3", "card_zigzag_cream")):
  if os.path.exists(os.path.join(SRC, rel + ".png")): save(ui, name, load(rel), slice=(70, 70, 70, 70))

# tabs, toggles, checks, radios
for n, nm in ((1, "cream"), (2, "wood"), (3, "blue")):
  save(ui, f"tab_long_{nm}", load(f"Inventory/InventoryTabs/InventoryTabLong{n}"), slice=(60, 0, 60, 0))
  save(ui, f"tab_short_{nm}", load(f"Inventory/InventoryTabs/InventoryTabShort{n}"), slice=(60, 0, 60, 0))
save(ui, "toggle_on", load("Toggles/Toggle_on")); save(ui, "toggle_off", load("Toggles/Toggle_off")); save(ui, "toggle_knob", load("Toggles/ToggleSlider_off"))
for name, rel in (("check_on", "Checkbox_checked"), ("check_x", "Checkbox_checked2"), ("check_off", "Checkbox_unchecked"),
                  ("checkd_on", "Checkbox2_checked"), ("checkd_x", "Checkbox2_checked2"), ("checkd_off", "Checkbox2_unchecked"),
                  ("radio_on", "Radiobutton_checked"), ("radio_off", "Radiobutton_unchecked")):
  save(ui, name, load("Checkboxes/" + rel))
for name, rel in (("tick_green", "Check1"), ("tick_white", "Check2"), ("dot_white", "DotCkeck"), ("x_red", "X1"), ("x_white", "X2")):
  save(ui, name, load("Checkboxes/CheckIcons/" + rel))

# progress bars: fill (ProgressBarN) and background, ring fill and background
for n, c in N.items():
  save(ui, f"bar_{c}", load(f"ProgressBars/ProgressBar/ProgressBar{n}"), slice=(40, 0, 40, 0))
  save(ui, f"ring_{c}", load(f"ProgressBars/RadialProgressBar/RadialProgressBar{n}"))
save(ui, "bar_bg", load("ProgressBars/ProgressBar/ProgressBarBackground"), slice=(40, 0, 40, 0))
save(ui, "ring_bg", load("ProgressBars/RadialProgressBar/RadialProgressBarBackground"))

# arrows (brown outline set): up/down/left/right per colour; chevrons
ARROWS = {"pink": (40, 1, 2, 3), "red": (8, 9, 10, 11), "yellow": (12, 13, 14, 15), "wood": (17, 18, 16, 19), "cream": (20, 21, 22, 23),
          "gray": (24, 25, 26, 27), "blue": (28, 29, 30, 31), "turquoise": (32, 33, 34, 35), "green": (36, 37, 38, 39), "lime": (4, 5, 6, 7)}
for c, ids in ARROWS.items():
  for d, i in zip(("up", "down", "left", "right"), ids):
    save(ui, f"arrow_{d}_{c}", load(f"Arrows/BrownOutline/ArrowBrownOuline{i}"))
for d, i in (("down", 1), ("up", 2), ("right", 3), ("left", 4)):
  save(ui, f"chevron_{d}", load(f"Arrows/BrownOutline/ArrowSimpleBrownOuline{i}"))
  save(ui, f"chevron_{d}_light", load(f"Arrows/DoubleOutline/ArrowSimpleDoubleOutline{i}"))

# containers: palette boards, hotbar, modal, planks, paper, bubbles
save(ui, "palette", load("Inventory/InventoryContainer"), k=0.5)
save(ui, "palette_wells", load("Inventory/InventoryContainerBuild"), k=0.5)
save(ui, "plank", load("Containers/WoodenContainers/WoodenContainer1"), k=0.35, slice=(60, 60, 60, 60))
save(ui, "plank_frame", load("Containers/WoodenContainers/WoodenContainerFrame"), k=0.35, slice=(60, 60, 60, 60))
save(ui, "hotbar", load("Inventory/InventoryHotbar"), k=0.35, slice=(60, 60, 60, 60))
save(ui, "modal", load("Inventory/InventoryModal"), k=0.35, slice=(80, 80, 80, 80))
save(ui, "separator", load("Inventory/CozySeparator"), k=0.5, slice=(40, 0, 40, 0))
save(ui, "note", load("Containers/NoteContainers/NoteContainerSimple"), k=0.4)
save(ui, "note_frame", load("Containers/NoteContainers/NoteContainerFrame"), k=0.4)
save(ui, "paper", load("Containers/NoteContainers/Note1"), k=0.4); save(ui, "paper_pink", load("Containers/NoteContainers/Note2"), k=0.4)
save(ui, "diary", load("Containers/DiaryContainers/DiaryContainer1"), k=0.3); save(ui, "diary_pink", load("Containers/DiaryContainers/DiaryContainer2"), k=0.3)
save(ui, "clamp", load("Containers/DiaryContainers/DiaryContainerClamp"), k=0.3)
# the cream notice pill every transient toast/chip sits on (house art, not the pack): already at 3x, kept as drawn
save(ui, "notice_pill", Image.open(os.path.join(ROOT, "tools/art/notice-pill.png")).convert("RGBA"), k=1, slice=(36, 28, 36, 28))
for n in (1, 2, 3):
  save(ui, f"bubble_{n}", load(f"Labels/DialogueLabel{n}"), slice=(60, 50, 60, 50))
save(ui, "bubble_round", load("Labels/DialoguePopup"))
for n in (1, 2, 3, 4, 5, 6, 7):
  save(ui, f"eq_{n}", load(f"Inventory/EquipmentSlots/EquipmenSlotColorful{n}")); save(ui, f"eqf_{n}", load(f"Inventory/EquipmentSlots/EquipmenSlotFlat{n}"))
save(ui, "eq_empty", load("Inventory/EquipmentSlots/EquipmenSlotDefault"))

# icons: the outline set (128px) named by meaning where known, else i_<n>
NAMES = {1: "alert_gold", 2: "sound_off", 3: "sound", 4: "home", 5: "bolt", 6: "pencil", 7: "save", 8: "star", 9: "mail", 10: "timer", 11: "lock", 12: "shop",
         13: "calendar_done", 14: "gear", 15: "plus_teal", 16: "plus_gold", 17: "plus_green", 18: "check_blue", 19: "plus", 20: "menu", 21: "pause",
         22: "plus_square", 23: "gem", 24: "alert", 25: "close", 26: "coin", 27: "shirt", 28: "calendar", 29: "info", 30: "help", 31: "mail_cat",
         32: "heart_half", 33: "heart_maroon", 34: "heart_broken", 35: "heart_gold", 36: "heart_gold_half", 37: "heart", 38: "heart_dark", 39: "heart_split",
         40: "tick", 41: "level", 42: "target", 43: "people", 44: "face", 45: "shoe", 46: "hanger", 47: "shades", 48: "pin_yellow", 49: "pin_blue",
         50: "pin_green", 51: "pin_red", 52: "cap", 53: "shorts", 54: "potion", 55: "bell_dot", 56: "bell", 57: "trophy", 58: "book", 59: "medal_gold",
         60: "medal_pink", 62: "medal_star_gold", 63: "medal_star_pink", 64: "medal_star_silver", 65: "mic", 66: "mic_off", 72: "moon", 73: "bat",
         74: "cauldron", 75: "ghost", 76: "eye", 78: "pumpkin", 79: "candy_corn", 80: "candy", 81: "broom", 82: "coin_gold"}
idir = os.path.join(SRC, "Icons/IconsOutline/128px")
for f in sorted(os.listdir(idir)):
  m = re.match(r"Icons?Outline(\d+)_128px\.png", f)
  if not m: continue
  n = int(m.group(1)); is_lolly = f.startswith("IconsOutline") and n == 61
  name = "lollipop" if is_lolly else NAMES.get(n, str(n) if n != 61 else "medal_silver")
  save(icons, "i_" + name, Image.open(os.path.join(idir, f)).convert("RGBA"))

# legacy names the first round of reskinned screens still use; delete once nothing reads them
save(ui, "box_grey", load("Containers/Containers/Container3"), slice=(70, 70, 70, 70))
save(ui, "slot", load("Inventory/ItemSlots/ItemSlotsDefault/ItemSlot1")); save(ui, "slot_sel", load("Inventory/ItemSlots/ItemSlotsSelected/ItemSlotSelected1"))
for nm, n in (("plus", 19), ("close", 25), ("heart", 37), ("heart_dark", 38), ("bolt", 5)):
  for pre in ("icon_", "iconr_"):
    save(ui, pre + nm, Image.open(os.path.join(idir, f"IconOutline{n}_128px.png")).convert("RGBA"))

# hand-made badges kept in assets/dobo (not from the pack), listed as drawn
for nm in ("badge_red", "badge_wood"):
  save(ui, nm, Image.open(os.path.join(OUT, nm + ".png")).convert("RGBA"), k=1, slice=(56, 50, 56, 50))

def atlas(path, table):
  with open(path, "w") as f:
    for n in sorted(table): f.write(f'images {{\n  image: "/assets/dobo/{n}.png"\n}}\n')
    f.write("extrude_borders: 2\n")
atlas(os.path.join(OUT, "dobo.atlas"), ui); atlas(os.path.join(OUT, "doboicons.atlas"), icons)
with open(os.path.join(ROOT, "lua/dobo_art.lua"), "w") as f:
  f.write("-- Generated by tools/build-dobo-art.py from the dobo_ui Cozy UI Pack. Do not edit. w,h are logical css px (textures are 3x);\n")
  f.write("-- slice = {left, top, right, bottom} 9-slice borders in texture px; face = {top inset, bottom inset} fractions of the height\n")
  f.write("-- (the lip) so labels sit on the painted face. `ui` names live in /assets/dobo/dobo.atlas (texture \"dobo\"), `icons` in\n")
  f.write("-- /assets/dobo/doboicons.atlas (texture \"doboicons\").\nlocal M = { SCALE = 3 }\n")
  for label, table in (("art", ui), ("icons", icons)):
    f.write(f"M.{label} = {{\n")
    for n in sorted(table):
      m = table[n]; parts = [f"w = {m['w']}", f"h = {m['h']}", f"tw = {m['tw']}", f"th = {m['th']}"]
      if "slice" in m: parts.append("slice = {" + ", ".join(map(str, m["slice"])) + "}")
      if "face" in m: parts.append("face = {" + ", ".join(map(str, m["face"])) + "}")
      f.write(f"  [\"{n}\"] = {{ {', '.join(parts)} }},\n")
    f.write("}\n")
  f.write("return M\n")
print(len(ui), "ui images,", len(icons), "icons")
