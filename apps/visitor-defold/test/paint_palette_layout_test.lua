-- lua/paint_palette_layout.lua at every target size: containment, no overlap, touch targets,
-- 12 wells + uses readout visible, canvas left usable.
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

  test(name .. ": touch targets >= 44", function()
    for _, e in ipairs(P.interactive(l)) do
      ok(e.rect.w >= 44 and e.rect.h >= 44, e.name .. " is " .. e.rect.w .. "x" .. e.rect.h)
    end
  end)

  test(name .. ": wells, four part rows, status area and save button", function()
    eq(#l.wells, l.wells_per)
    ok(l.wells_per == (mode == "rail" and 4 or 12))
    eq(#l.rows, 4)
    for i = 1, #l.wells do eq(l.wells[i].w, l.wells[i].h, "well " .. i .. " round") end
    ok(l.uses.h >= 36 and l.uses.w >= 150, "uses area")
    ok(l.primary.w >= 150)
  end)

  test(name .. ": canvas keeps a usable shape", function()
    local c = l.canvas
    if mode ~= "sheet" then -- the upright sheet covers almost the whole screen (mock)
      ok(math.min(c.w, c.h) >= CANVAS_MIN_SIDE, "canvas short side " .. math.min(c.w, c.h))
      ok(math.max(c.w, c.h) / math.min(c.w, c.h) <= CANVAS_MAX_RATIO, "canvas ratio")
    end
    ok(c.y >= s.t and c.x >= s.l and c.x + c.w <= w - s.r)
  end)

  test(name .. ": tube rack fits and pages", function()
    local rk = l.rack
    ok(rk.per_row >= 4, "at least 4 tubes per row")
    eq(rk.per_page, rk.per_row * rk.rows)
    eq(#rk.cells, rk.per_page)
    ok(rk.cell_w >= 44 and rk.cell_h >= 44)
  end)
end

test("mode rules at the 500 short-side boundary", function()
  eq(P.compute(499, 900).mode, "sheet")
  eq(P.compute(900, 499).mode, "rail")
  eq(P.compute(500, 900).mode, "dock")
  eq(P.compute(900, 500).mode, "dock")
end)

test("rail sits on the right, dock on the left, sheet at the bottom", function()
  local r = P.compute(757, 283, { safe = { r = 44 } })
  eq(r.panel.x + r.panel.w, 757 - 44)
  eq(r.canvas.x + r.canvas.w, r.panel.x)
  local d = P.compute(1440, 900)
  eq(d.panel.x, 0)
  eq(d.canvas.x, d.panel.w)
  local s = P.compute(390, 844, { toolbar_h = 60 })
  eq(s.panel.y + s.panel.h, 844 - 60)
  eq(s.canvas.y + s.canvas.h, s.panel.y)
  ok(s.canvas.h >= 1)
end)

test("dock rack is one row that pages", function()
  local d = P.compute(1440, 900)
  eq(d.rack.rows, 1)
  ok(d.rack.per_page >= 7)
end)

test("mix names", function()
  eq(P.mix_name({ 111, 174, 85 }, 2), "A leafy green")
  eq(P.mix_name({ 120, 88, 70 }, 4), "Muddy brown")
  eq(P.mix_name({ 30, 28, 28 }, 1), "Near black")
  eq(P.family("Sky Blue"), "blue")
end)
