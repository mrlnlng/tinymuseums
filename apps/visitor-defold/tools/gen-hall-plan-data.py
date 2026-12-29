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
        ("garlands", d["garlands"]),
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
        f"  camera = {lua({'high': camera['viewHeight'], 'narrow': camera['narrowestView'], 'feet': camera['playerScreenHeight'], 'rate': camera['followRate']})},",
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
