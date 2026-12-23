"""Cheese's Corner art from the artist's pack (@vensroom, 2026-12-22): the hanging tag's lettering, the pigeon
painting's card, both framed paintings, the trimmed form and cap, the toolbar face, and the outfit's layers
cleaned of stray brush specks for tools/export-closet-pieces.mjs. Run from anywhere (needs Pillow, numpy, scipy):
python3 apps/visitor-defold/tools/cheese-corner-art.py, then tools/export-atelier.mjs and export-characters.mjs."""
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFont
from scipy import ndimage

APP = Path(__file__).resolve().parent.parent
WEB = APP.parent / "web/public/assets"
ROOM, LAYERS, CLOSET, FONTS = WEB / "atelier", WEB / "cheese-layers", APP / "assets/closet", APP / "assets/fonts"


def load(path):
    return Image.open(path).convert("RGBA")


def clean(image):
    """Drops every connected shape under 1% of the largest one."""
    data = np.array(image)
    label, _ = ndimage.label(data[..., 3] > 8, np.ones((3, 3)))
    size = np.bincount(label.ravel())
    size[0] = 0
    keep = ndimage.binary_dilation((size >= size.max() * 0.01)[label], iterations=2)
    data[~keep] = 0
    return Image.fromarray(data)


def centred(draw, box, y, text, font, fill):
    width = draw.textlength(text, font=font)
    draw.text(((box[0] + box[2] - width) / 2, y), text, font=font, fill=fill, anchor="ls")


# The tag: Bruce's blank tag, lettered as the mock.
tag = load(ROOM / "tag-blank.png")
draw = ImageDraw.Draw(tag)
centred(draw, (92, 0, 725, 0), 570, "Cheese's Corner", ImageFont.truetype(str(FONTS / "BethEllen-Regular.ttf"), 56), "#c2185b")
centred(draw, (92, 0, 725, 0), 632, "BY @VENSROOM", ImageFont.truetype(str(FONTS / "inspiratiq-sniglet.ttf"), 52), "#5c3a2a")
tag.save(ROOM / "cheese-tag.png")

# The pigeon painting's card, 6x the mock's 71 x 26.
card = Image.new("RGBA", (426, 160))
draw = ImageDraw.Draw(card)
draw.rectangle((6, 6, 425, 159), fill="#a98a68")
draw.rectangle((0, 0, 418, 152), fill="#fbe0bd")
font = ImageFont.truetype(str(FONTS / "Sniglet-Regular.ttf"), 31)
centred(draw, (0, 0, 418, 0), 68, "pigeon sketchbook spread!", font, "#4b2311")
centred(draw, (0, 0, 418, 0), 112, "by @vensroom", font, "#4b2311")
card.save(ROOM / "cheese-card.png")


def framed(frame, painting, window, out):
    """The painting covering the frame's window (fractions of the frame), a little under its border."""
    frame, painting = load(ROOM / frame), load(ROOM / painting)
    W, H = frame.size
    x0, y0, x1, y1 = window[0] * W - 5, window[1] * H - 5, window[2] * W + 5, window[3] * H + 5
    k = max((x1 - x0) / painting.width, (y1 - y0) / painting.height)
    art = painting.resize((round(painting.width * k), round(painting.height * k)), Image.LANCZOS)
    left, top = round((art.width - (x1 - x0)) / 2), round((art.height - (y1 - y0)) / 2)
    art = art.crop((left, top, left + round(x1 - x0), top + round(y1 - y0)))
    whole = Image.new("RGBA", frame.size)
    whole.paste(art, (round(x0), round(y0)))
    whole.alpha_composite(frame)
    whole.save(ROOM / out)


def opening(frame):
    """The clear window in the middle of a frame, as fractions."""
    alpha = np.array(load(ROOM / frame))[..., 3]
    label, _ = ndimage.label(alpha < 128)
    H, W = alpha.shape
    ys, xs = np.where(label == label[H // 2, W // 2])
    return xs.min() / W, ys.min() / H, (xs.max() + 1) / W, (ys.max() + 1) / H


for frame, painting, out in (("bruce-frame-blue.png", "cheese-painting-shark.png", "cheese-shark-framed.png"),
                             ("cheese-frame-blue.png", "cheese-painting-pigeons.png", "cheese-pigeons-framed.png")):
    framed(frame, painting, opening(frame), out)

form = clean(load(ROOM / "mannequin-cheese.png"))
form.crop(form.getbbox()).save(ROOM / "mannequin-cheese-trimmed.png")

CLOSET.mkdir(exist_ok=True)
for name, layers in {"backpack": (1,), "shorts": (7, 8), "shirt": (9,), "sleeve-a": (10,), "sleeve-b": (11,), "straps": (12,), "cap": (19,)}.items():
    whole = Image.new("RGBA", (1668, 2388))
    for layer in layers:
        whole.alpha_composite(clean(load(LAYERS / f"cheese-{layer}.png")))
    whole.save(CLOSET / f"cheese-{name}.png", optimize=True)
    if name == "cap":
        whole.crop(whole.getbbox()).save(ROOM / "cheese-cap.png")

# The toolbar's face: the portrait's inside, as the other characters'.
portrait = load(ROOM / "portrait-cheese.png")
portrait.crop((84, 84, 308, 308)).resize((96, 96), Image.LANCZOS).save(APP / "assets/toolbar/avatar-cheese.png")
