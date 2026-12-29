#!/usr/bin/env python3
"""Writes lua/hall_plan_data.lua from the hall's layout manifest: tools/gen-hall-plan-data.py <hall-layout.json>.

Benches and stools have no art in the game, so they are left out; ferns are the room plant."""
import json
import re
import sys
from pathlib import Path

# Widest painting each numbered place allows, index 0 to 25 (hall guide, section 4).
WIDEST = [2.75, 2.75, 3.603, 2.75, 2.7, 2.755, 2.7, 2.7, 2.755, 2.755, 2.09, 2.1, 2.75, 2.75,
          2.1, 2.1, 2.1, 2.1, 2.1, 2.1, 2.3, 2.19, 1.8, 2.75, 2.75, 2.75]
# What a visitor standing at each place looks at (hall guide, section 3, "Named places").
LOOK = {
    "entrance": [26, 47], "atelier": [11.6, 50], "home": [7.6, 50], "help": [33, 53.3], "photo": [42, 51.5],
    "hero": [26, 37], "cafe": [8, 39.6], "fun": [43.9, 40], "auction": [47.4, 40.1], "odyssey": [34.4, 23],
    "pond": [46, 22], "green": [17.4, 23], "westbay": [5.2, 22], "bluewest": [6.6, 9], "blueeast": [45.5, 9],
    "gift": [26, 2.8],
}
# The museum map's own stop at the paint seller, close up to the counter.
OCHRE = {"id": "ochre", "x": 26.1, "y": 4, "look": [26.1, 2.81]}


# The layout file sets the rooms beside each hall a tile or two forward or back of it, and walls at three heights, so
# no two walls met in line. Here each row of rooms shares one back wall and one front edge.
# room: (back wall in the file, back wall here, front edge in the file, front edge here)
ROWS = {
    "dressing": (50, 52, 57, 59), "party": (50, 52, 57, 59), "cafe": (38, 37, 45, 47), "fun": (38, 37, 45, 47),
    "greenbay": (22, 23, 29, 31), "pondbay": (22, 23, 29, 31), "bluewest": (9, 8, 16, 17), "blueeast": (9, 8, 16, 17),
}
WALLS = {back: here for back, here, _, _ in ROWS.values()}
# A wall's top just reaches the front edge of the row behind it, five tiles back for the lobby and six for the rest.
LOW, HIGH = 3.247, 3.89


def align(d):
    rects = {r["id"]: r["rect"][:] for r in d["rooms"]}

    def moved(x, y):
        for room, (back, here, front, front_here) in ROWS.items():
            left, top, right, bottom = rects[room]
            if left <= x < right and top <= y <= bottom:
                # What stands along the front edge stays there; the rest keeps its place before the back wall.
                return round(y + (front_here - front if y > front - 1 else here - back), 3)
        return y

    for r in d["rooms"]:
        if r["id"] in ROWS:
            r["rect"][1], r["rect"][3] = ROWS[r["id"]][1], ROWS[r["id"]][3]
        r["high"] = LOW if r["high"] == 3.2 else HIGH
    for item in d["stands"] + d["places"] + [p for p in d["people"] if "y" in p]:
        item["y"] = moved(item["x"], item["y"])
    for place, look in LOOK.items():
        at = WALLS.get(look[1])
        look[1] = at if at is not None else moved(*look)
    for p in d["paintings"]:
        p["wallY"] = WALLS.get(p["wallY"], p["wallY"])
    for item in d["wallArt"] + d["signs"]:
        item["wall"] = WALLS.get(item["wall"], item["wall"])
    for item in d["sconces"]:
        item[1] = WALLS.get(item[1], item[1])
    for r in d["rugs"]:
        left, top, right, bottom = r["rect"]
        by = moved((left + right) / 2, (top + bottom) / 2) - (top + bottom) / 2
        r["rect"] = [left, round(top + by, 3), right, round(bottom + by, 3)]


GREEN, TEAL, BLUE = "#2f6b56", "#2b6670", "#33527a"
# One wallpaper and one floor all through, so carpets tell the galleries apart. A runner through each arch shows it is a
# way on, in the colour of the gallery it leads to.
CARPETS = [
    ([16.2, 30.2, 18.8, 38.1], GREEN), ([33.2, 30.2, 35.8, 38.1], GREEN), ([24.4, 16.2, 27.6, 24.1], BLUE),
    ([14.6, 26.4, 37.4, 29.0], GREEN), ([42.6, 26.4, 49.4, 29.0], TEAL), ([15, 11.6, 37, 14.2], BLUE),
    ([4.4, 41.3, 12.6, 44.1], "#71824f"), ([39.6, 41.3, 46.4, 44.1], "#4f7f92"),
]


def furnish(d):
    for r in d["rugs"]:
        if r["rect"][3] > 59:
            r["rect"][3] = 63  # out through the front door, past the view's edge
    d["rugs"] += [{"rect": rect, "colour": colour} for rect, colour in CARPETS]
    # The great hall's two statues stood in front of its arches' edges: now between its paintings, under the lamps.
    beside = {20.1: 23.8, 31.9: 28.2}
    # The cafe's tables, larger and together.
    tables = {6: 6.9, 11: 10.1}
    for s in d["stands"]:
        if s.get("room") == "great" and s.get("sprite", "").startswith("pedestal-"):
            s["x"] = beside[s["x"]]
        if s.get("room") == "cafe" and s.get("sprite") == "booth-table":
            s["x"], s["h"] = tables[s["x"]], 1.0
    note = next(s for s in d["signs"] if s.get("sprite") == "gift-shop-note")
    # Larger and nearer the counter, for phones.
    note.update(x=29.3, w=3.1, h=1.5, z=1.42)


def lua(value):
    if isinstance(value, bool):
        return "true" if value else "false"
    if isinstance(value, (int, float)):
        return repr(value)
    if isinstance(value, str):
        return json.dumps(value, ensure_ascii=False)
    if isinstance(value, dict):
        return "{ " + ", ".join(f"{k} = {lua(v)}" for k, v in value.items() if v is not None) + " }"
    return "{ " + ", ".join(map(lua, value)) + " }"


def pick(source, *keys):
    return {k: source[k] for k in keys if k in source}


def with_ids(items, name):
    seen, out = {}, []
    for item in items:
        base = re.sub(r"[^a-z0-9]+", "-", name(item).lower()).strip("-")
        seen[base] = seen.get(base, 0) + 1
        out.append({"id": base if seen[base] == 1 else f"{base}-{seen[base]}", **item})
    return out


def main():
    d = json.loads(Path(sys.argv[1]).read_text(encoding="utf-8"))
    align(d)
    furnish(d)
    fern_w, fern_h = d["sizes"]["drawings"]["fern"]
    stands, stand = [], 0
    for s in d["stands"]:
        if s.get("drawing") == "fern":
            s = {"sprite": "prop-plant", "h": fern_h, **s}
        elif "drawing" in s:
            continue
        item = pick(s, "sprite", "x", "y", "h", "lift", "box", "flat", "crop", "text", "room")
        if s["sprite"].startswith("pedestal-"):
            item["stand"] = stand
            stand += 1
        stands.append(item)
    paintings = sorted((p for p in d["paintings"] if p["hallNumber"]), key=lambda p: p["hallNumber"])
    assert [p["hallNumber"] for p in paintings] == list(range(1, len(WIDEST) + 1)) and stand == 12
    mounts = [{"room": p["room"], "x": p["x"], "wall": p["wallY"], "widest": w} for p, w in zip(paintings, WIDEST)]
    fixed = next(p for p in d["paintings"] if not p["hallNumber"])
    sprite = Path(fixed["repoPath"]).name.split("@")[0]

    margin, camera, sizes = d["projection"]["margin"], d["camera"], d["sizes"]
    lists = [
        ("rooms", [pick(r, "id", "name", "rect", "theme", "high") for r in d["rooms"]]),
        ("places", [{**pick(p, "id", "x", "y"), "look": LOOK[p["id"]]} for p in d["places"]] + [OCHRE]),
        ("mounts", mounts),
        ("wall_art", with_ids(d["wallArt"], lambda a: a["sprite"])),
        ("signs", with_ids(d["signs"], lambda s: s.get("text") or s["sprite"])),
        ("sconces", d["sconces"]),
        ("rugs", d["rugs"]),
        ("stands", with_ids(stands, lambda s: "stand-%d" % s["stand"] if "stand" in s else s["sprite"])),
        ("people", [{"id": p["sourceNpcId"], **pick(p, "sprite", "x", "y", "walk", "left", "live")} for p in d["people"]]),
    ]
    out = [
        "-- The hall's layout: 1 is one floor tile, y runs down the picture. Rects are left, back, right, front.",
        "-- Written by tools/gen-hall-plan-data.py; do not edit by hand.",
        "return {",
        f"  depth_factor = {lua(d['projection']['floorDepthFactor'])},",
        f"  margin = {lua(margin)},",
        # Closer than the layout file's 12.2 and 11: the owner asked for a larger view.
        f"  camera = {lua({'high': 10, 'narrow': 9.2, 'feet': camera['playerScreenHeight'], 'rate': camera['followRate']})},",
        f"  radius = {lua(d['movement']['playerRadius'])},",
        f"  kerb = {lua(sizes['kerb'])},",
        f"  label_extra = {lua(sizes['label']['extraWidth'])},",
        f"  doorway = {lua(d['doorway'])},",
        f"  medallion = {lua(d['medallion'])},",
        f"  fixed_painting = {lua({'id': sprite, 'sprite': sprite, 'x': fixed['x'], 'wall': fixed['wallY'], 'z': fixed['bottomZ'], 'w': fixed['w'], 'h': fixed['h'], 'room': fixed['room']})},",
        "  themes = {",
        *(f"    {t['id']} = {lua(pick(t, 'wall', 'tiles', 'trim'))}," for t in d["themes"]),
        "  },",
    ]
    for name, items in lists:
        out += [f"  {name} = {{", *(f"    {lua(i)}," for i in items), "  },"]
    out.append("}")
    Path(__file__).parent.parent.joinpath("lua/hall_plan_data.lua").write_text("\n".join(out) + "\n", encoding="utf-8")


main()
