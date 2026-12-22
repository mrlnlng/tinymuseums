-- lua/paint_mix_layout.lua at every target size: on screen, nothing overlapping, tap targets of 44 px.
local L = require "lua.paint_mix_layout"

local SIZES = {
  { 375, 667 }, { 390, 844, { t = 47, b = 34 } }, { 430, 932, { t = 47, b = 34 } }, { 820, 1180 },
  { 844, 280 }, { 828, 309, { l = 47, r = 47, b = 21 } }, { 757, 283, { l = 47, r = 47, b = 21 } }, { 844, 390, { l = 47, r = 47, b = 21 } },
  { 667, 375 }, { 480, 268 }, { 520, 280 }, { 560, 300 }, { 1024, 768 }, { 1180, 820 }, { 1366, 768 }, { 1440, 900 }, { 1920, 1080 },
}

local function inside(a, b)
  return a.x >= b.x - 0.01 and a.y >= b.y - 0.01 and a.x + a.w <= b.x + b.w + 0.01 and a.y + a.h <= b.y + b.h + 0.01
end
local function apart(a, b)
  return a.x + a.w <= b.x + 0.01 or b.x + b.w <= a.x + 0.01 or a.y + a.h <= b.y + 0.01 or b.y + b.h <= a.y + 0.01
end

for _, size in ipairs(SIZES) do
  local w, h, safe = size[1], size[2], size[3] or {}
  test(("mix a color layout %dx%d"):format(w, h), function()
    local l = L.compute(w, h, { safe = safe })
    local screen = { x = safe.l or 0, y = safe.t or 0, w = w - (safe.l or 0) - (safe.r or 0), h = h - (safe.t or 0) - (safe.b or 0) }
    ok(inside(l.panel, screen), "panel on screen"); ok(inside(l.sheet, screen), ("sheet on screen: y %.1f h %.1f"):format(l.sheet.y, l.sheet.h))
    local names = { "back", "ribbon", "shop", "guide", "dish", "name", "recipe", "preview", "dots", "add", "over" }
    if l.hint then names[#names + 1] = "hint" end
    local parts = {}
    for _, n in ipairs(names) do parts[#parts + 1] = { n, l[n] } end
    for i, c in ipairs(l.tubes.cells) do parts[#parts + 1] = { "tube " .. i, c } end
    for i, a in ipairs(parts) do
      ok(inside(a[2], l.panel), a[1] .. " in the panel")
      for j = i + 1, #parts do ok(apart(a[2], parts[j][2]), a[1] .. " over " .. parts[j][1]) end
    end
    for _, n in ipairs({ "back", "shop", "guide", "add", "over", "sheet_close" }) do ok(l[n].w >= 44 and l[n].h >= 44, n .. " is tappable") end
    for _, c in ipairs(l.tubes.cells) do ok(c.w >= 60 and c.h >= 72, ("tube %.0fx%.0f"):format(c.w, c.h)) end
    ok(l.dish.h >= 84, "dish " .. l.dish.h)
    eq(#l.sheet_rows, 7)
    for i, r in ipairs(l.sheet_rows) do
      ok(r.h >= 44 and inside(r, l.sheet), "recipe " .. i); ok(apart(r, l.sheet_close))
      for j = i + 1, 7 do ok(apart(r, l.sheet_rows[j])) end
      if l.tips then ok(apart(r, l.tips), "tips under the recipes") end
    end
    if l.tips then ok(inside(l.tips, l.sheet)) end
  end)
end
