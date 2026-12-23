#!/usr/bin/env python3
"""The atelier entrance's small worn things, drawn from the owner's full-size art: the fishing hat and the boots on the
dresser, the flower crown on its cushion. They used to be cut from the room's mock, about 70 px wide, and looked
pixelated. Run from apps/visitor-defold: python3 tools/shelf-art.py. Prints each aspect for lua/atelier.lua ASPECT."""
from PIL import Image

# name: source, clockwise turn in degrees (the mock lays the crown flatter than the closet does), baked width
ART = {
    "hat-blue": ("assets/closet/lure-hat.png", 0, 320),
    "boots": ("assets/pond/catch-cowboy-boots.png", 0, 300),
    "tiara": ("../web/public/assets/atelier/flower-crown-trimmed.png", 14, 320),
}

for name, (source, turn, width) in ART.items():
    art = Image.open(source).convert("RGBa")  # premultiplied, so no dark fringe
    if turn:
        art = art.rotate(-turn, Image.BICUBIC, expand=True)
    box = art.getchannel("a").point(lambda a: 255 if a > 8 else 0).getbbox()
    art = art.crop(box)
    art = art.resize((width, round(width * art.height / art.width)), Image.LANCZOS)
    art.convert("RGBA").save(f"assets/atelier/{name}.png", optimize=True)
    print(name, art.width, art.height)
