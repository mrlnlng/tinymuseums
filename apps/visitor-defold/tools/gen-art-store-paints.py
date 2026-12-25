#!/usr/bin/env python3
"""Generates the colour wheel and its overlay in assets/art-store/ (the tubes come from export-paint-mock-art.mjs).
Run from apps/visitor-defold. Needs Pillow."""
import math
from PIL import Image

OUT = "assets/art-store/"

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
