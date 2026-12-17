#!/usr/bin/env python3
"""Generates the Paints step art in assets/art-store/: tube layers, iridescent gradient tubes, the colour wheel
and its overlays, and the sparkles. Run from apps/visitor-defold. Needs Pillow."""
import math, re
from PIL import Image

ART = "assets/paint-art/"
OUT = "assets/art-store/"
SPARK = "../../.scratch/art-store-handoff/assets/art/sparkles.png"
CAP_ROWS = 62  # the cap's rows in the 132x252 tube art

body = Image.open(ART + "tube_body.png").convert("RGBA")
line = Image.open(ART + "tube_line.png").convert("RGBA")
W, H = body.size

# The cap is cream in the line layer: move it into the fill layer so it takes the paint colour.
fill = body.copy()
line2 = line.copy()
lp, fp, l2 = line.load(), fill.load(), line2.load()
for y in range(CAP_ROWS):
    for x in range(W):
        r, g, b, a = lp[x, y]
        if a > 0 and r > 235 and g > 215 and b > 170:
            fp[x, y] = (255, 255, 255, a)
            l2[x, y] = (0, 0, 0, 0)
fill.save(OUT + "tube_fill.png")
line2.save(OUT + "tube_line.png")

def hexrgb(h): return tuple(int(h[i:i + 2], 16) for i in (1, 3, 5))

def lerp(a, b, t): return tuple(round(a[i] + (b[i] - a[i]) * t) for i in range(3))

src = open("lua/paint_pigments.lua").read()
for m in re.finditer(r'id = (\d+),[^\n]*?sheen = \{ "(#\w+)", "(#\w+)", "(#\w+)" \}', src):
    pid = m.group(1)
    stops = [hexrgb(m.group(i)) for i in (2, 3, 4)]
    img = Image.new("RGBA", (W, H))
    px, fpx = img.load(), fill.load()
    for y in range(H):
        for x in range(W):
            a = fpx[x, y][3]
            if a == 0: continue
            t = max(0.0, min(1.0, (x / W + y / H) / 2))  # diagonal, top-left to bottom-right
            c = lerp(stops[0], stops[1], t * 2) if t < 0.5 else lerp(stops[1], stops[2], (t - 0.5) * 2)
            px[x, y] = c + (a,)
    img.save(OUT + "irid_%s.png" % pid)

# Wheel: hue by angle from 3 o'clock clockwise, saturation by distance, white centre, plum ring baked in.
N, RING = 256, 8
whl = Image.new("RGBA", (N, N))
wp = whl.load()
R = N / 2
def hsv(h, s, v):
    h /= 60; i = int(h) % 6; f = h - int(h)
    p, q, t = v * (1 - s), v * (1 - s * f), v * (1 - s * (1 - f))
    return [(v, t, p), (q, v, p), (p, v, t), (p, q, v), (t, p, v), (v, p, q)][i]
mask = Image.new("RGBA", (N, N))
mp = mask.load()
for y in range(N):
    for x in range(N):
        dx, dy = x + 0.5 - R, y + 0.5 - R
        d = math.hypot(dx, dy)
        edge = max(0.0, min(1.0, R - d))  # 1 px antialias
        if edge <= 0: continue
        mp[x, y] = (255, 255, 255, round(255 * edge))
        if d > R - RING:
            wp[x, y] = (0x70, 0x24, 0x3a, round(255 * edge)); continue
        s = min(1.0, d / (R - RING))
        h = math.degrees(math.atan2(dy, dx)) % 360
        r, g, b = hsv(h, s, 1.0)
        wp[x, y] = (round(r * 255), round(g * 255), round(b * 255), round(255 * edge))
whl.save(OUT + "wheel.png")
# A white disc of the wheel's inner shape: tinted black or white by lightness.
inner = Image.new("RGBA", (N, N))
ip = inner.load()
for y in range(N):
    for x in range(N):
        d = math.hypot(x + 0.5 - R, y + 0.5 - R)
        e = max(0.0, min(1.0, R - RING - d))
        if e > 0: ip[x, y] = (255, 255, 255, round(255 * e))
inner.save(OUT + "wheel_disc.png")

sp = Image.open(SPARK).convert("RGBA")
sp = sp.resize((128, round(128 * sp.size[1] / sp.size[0])), Image.LANCZOS)
sp.save(OUT + "sparkles.png")
