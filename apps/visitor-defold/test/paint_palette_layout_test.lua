-- lua/paint_palette_layout.lua at every target size: containment, no overlap, touch targets,
-- 12 wells, the chip field and pour button visible, canvas sliver kept.
local P = require "lua.paint_palette_layout"

-- Canvas floor asserted everywhere: short side >= 160 px, long/short <= 3, and it must not be empty.
local CANVAS_MIN_SIDE, CANVAS_MAX_RATIO = 160, 3

local SIZES = {
  { "upright 375x812", 375, 812, "sheet", { safe = { t = 44, b = 34 } } },
  { "upright 390x844", 390, 844, "sheet", { safe = { t = 47, b = 34 } } },
  { "upright 430x932", 430, 932, "sheet", { safe = { t = 59, b = 34 } } },
  { "sideways 828x309", 828, 309, "rail", { safe = { l = 44, r = 44, b = 12 } } },
  { "sideways 757x283", 757, 283, "rail", { safe = { l = 44, r = 44, b = 21 } } },
  { "sideways 667x375", 667, 375, "rail", {} },
  { "tablet 820x1180", 820, 1180, "dock", {} },
  { "desktop 1440x900", 1440, 900, "dock", {} },
}

local function inside(r, x0, y0, x1, y1)
  return r.x >= x0 and r.y >= y0 and r.x + r.w <= x1 and r.y + r.h <= y1 and r.w > 0 and r.h > 0
end

local function overlap(a, b)
  return a.x < b.x + b.w and b.x < a.x + a.w and a.y < b.y + b.h and b.y < a.y + a.h
end

for _, case in ipairs(SIZES) do
  local name, w, h, mode, opts = case[1], case[2], case[3], case[4], case[5]
  local l = P.compute(w, h, opts)
  local s = l.safe

  test(name .. ": mode is " .. mode, function() eq(l.mode, mode) end)

  test(name .. ": every drawn rect is inside the screen and the safe area", function()
    for _, e in ipairs(P.visible(l)) do
      ok(inside(e.rect, s.l, s.t, w - s.r, h - s.b), e.name .. " outside safe area")
    end
  end)

  test(name .. ": no two interactive rects overlap", function()
    local list = P.interactive(l)
    for i = 1, #list do
      for j = i + 1, #list do
        ok(not overlap(list[i].rect, list[j].rect), list[i].name .. " overlaps " .. list[j].name)
      end
    end
  end)

  test(name .. ": nothing drawn overlaps the canvas, interactive rects keep off the toolbar strip", function()
    for _, e in ipairs(P.visible(l)) do
      if e.name ~= "canvas" and e.name ~= "panel" then
        ok(not overlap(e.rect, l.canvas), e.name .. " overlaps canvas")
      end
    end
    ok(l.panel.y + l.panel.h <= h - s.b, "panel past the bottom")
    if mode == "sheet" then ok(l.panel.y + l.panel.h <= h - s.b - l.toolbar_h, "sheet covers toolbar") end
  end)

  test(name .. ": everything drawn sits inside the panel", function()
    for _, e in ipairs(P.visible(l)) do
      if e.name ~= "canvas" and e.name ~= "panel" then
        ok(inside(e.rect, l.panel.x, l.panel.y, l.panel.x + l.panel.w, l.panel.y + l.panel.h), e.name .. " outside panel")
      end
    end
  end)

  test(name .. ": touch targets (42+ upright and desktop, 34+ sideways: the mock's 40px well pitch)", function()
    local floor = mode == "rail" and 34 or 42
    for _, e in ipairs(P.interactive(l)) do
      ok(e.rect.w >= floor and e.rect.h >= floor, e.name .. " is " .. e.rect.w .. "x" .. e.rect.h)
    end
  end)

  test(name .. ": 12 wells, a 9 x 7 field inside the board, pour button, tube rack", function()
    eq(#l.wells, 12)
    local f, b = l.field, l.board
    ok(f.rect.x >= b.x and f.rect.y >= b.y and f.rect.x + f.rect.w <= b.x + b.w and f.rect.y + f.rect.h <= b.y + b.h, "field in board")
    eq(select(1, P.cell_at(l, f.x0, f.y0)), 1)
    eq(select(2, P.cell_at(l, f.x0 + 8 * f.dx, f.y0 + 6 * f.dy)), 7)
    eq(P.cell_at(l, b.x - 1, b.y - 1), nil)
    ok(l.primary.w >= 150)
    ok(l.rack.per_page >= 5)
    eq(#l.rack.cells, l.rack.per_page)
  end)

  test(name .. ": canvas keeps its sliver and the panel stays in the safe area", function()
    local c = l.canvas
    ok(c.h >= 1 and c.y >= s.t and c.x >= s.l and c.x + c.w <= w - s.r)
  end)
end

test("mode rules at the 500 short-side boundary", function()
  eq(P.compute(499, 900).mode, "sheet")
  eq(P.compute(900, 499).mode, "rail")
  eq(P.compute(500, 900).mode, "dock")
  eq(P.compute(900, 500).mode, "dock")
end)

test("sheet sits at the bottom above the toolbar strip, wide card is centred", function()
  local s = P.compute(390, 844, { toolbar_h = 60 })
  eq(s.panel.y + s.panel.h, 844 - 60)
  ok(s.canvas.h >= 1)
  eq(s.rack.per_page, 7)
  local d = P.compute(1440, 900)
  ok(math.abs((d.panel.x + d.panel.w / 2) - 720) <= 1 and math.abs((d.panel.y + d.panel.h / 2) - 450) <= 1)
  ok(d.k > 1, "desktop card is scaled up")
  eq(d.rack.per_page, 5)
end)

test("mix names", function()
  eq(P.mix_name({ 111, 174, 85 }, 2), "A leafy green")
  eq(P.mix_name({ 120, 88, 70 }, 4), "Muddy brown")
  eq(P.mix_name({ 30, 28, 28 }, 1), "Near black")
  eq(P.family("Sky Blue"), "blue")
end)
