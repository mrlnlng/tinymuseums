local Tools = require "lua.paint_tools"
local Strokes = require "lua.paint_strokes"
local Raster = require "lua.paint_raster"
local State = require "lua.paint_state"
local Demo = require "lua.demo_paint"

test("painting screen: everything fits, nothing overlaps and the tools are at least 44px on every screen", function()
  for _, z in ipairs({ { 844, 280 }, { 828, 309 }, { 757, 283 }, { 844, 390 }, { 667, 375 }, { 375, 667 }, { 390, 844 }, { 430, 932 },
    { 820, 1180 }, { 1180, 820 }, { 1024, 768 }, { 1366, 768 }, { 1440, 900 }, { 1920, 1080 } }) do
    local p, name = Tools.plan(z[1], z[2]), z[1] .. "x" .. z[2]
    local boxes = { p.art, p.hint, p.slider, p.tools, p.palette }
    if not p.hint then boxes = { p.art, p.slider, p.tools, p.palette } end
    for i, a in ipairs(boxes) do
      ok(a.x >= 0 and a.y >= 0 and a.x + a.w <= z[1] and a.y + a.h <= z[2], name .. " box " .. i .. " is off the screen")
      for j = i + 1, #boxes do
        local b = boxes[j]
        ok(a.x + a.w <= b.x or b.x + b.w <= a.x or a.y + a.h <= b.y or b.y + b.h <= a.y, name .. " boxes " .. i .. " and " .. j)
      end
    end
    ok(p.tools.w / 4 >= 44 and p.tools.h >= 60, name .. " tools")
    ok(math.min(p.art.w, p.art.h) >= 150, name .. " canvas is small: " .. p.art.h)
    ok(p.art.y >= 54, name .. " canvas under the top bar")
    ok(p.hint or p.short, name .. " has no place for the hint")
  end
end)

test("painting tools: the slider is the size, or the opacity with Water, and each tool makes its own stroke", function()
  eq(Tools.slider("brush").id, "size"); eq(Tools.slider("eraser").id, "size"); eq(Tools.slider("water").id, "opacity")
  eq(Tools.at(Tools.SIZE, -1), 4); eq(Tools.at(Tools.SIZE, 2), 40); eq(Tools.at(Tools.OPACITY, 0), 10); eq(Tools.at(Tools.OPACITY, 1), 100)
  eq(Tools.share(Tools.SIZE, 40), 1)
  eq(Tools.brush(16, 640), 30); eq(Tools.brush(40, 640), 75); eq(Tools.brush(4, 160), 4)
  local well, brush, opacity = Tools.stroke("brush", 7, 16, 50, 640)
  eq(well, 7); eq(brush, 30); eq(opacity, nil)
  well, brush, opacity = Tools.stroke("water", 7, 16, 50, 640)
  eq(well, 7); eq(opacity, 50)
  well, brush, opacity = Tools.stroke("water", 7, 16, 100, 640)
  eq(opacity, nil)
  well, brush, opacity = Tools.stroke("eraser", 7, 16, 50, 640)
  eq(well, Strokes.ERASER_WELL); eq(opacity, nil)
end)

test("strokes: any brush size, an opacity and the eraser survive saving; the bytes match the server's", function()
  local pts = { { 10, 10 }, { 12, 10 } }
  for _, v in ipairs({ { { well = 3, brush = 30, t = 12, points = pts }, "031e0c000214140400" },
    { { well = 3, brush = 30, opacity = 50, t = 12, points = pts }, "831e0c00320214140400" },
    { { well = 127, brush = 80, t = 12, points = pts }, "7f500c000214140400" } }) do
    eq(Strokes.to_hex(Strokes.encode_stroke(v[1])), v[2])
    local s = Strokes.decode_stroke(Strokes.from_hex(v[2]))
    eq(s.well, v[1].well); eq(s.brush, v[1].brush); eq(s.opacity, v[1].opacity); eq(#s.points, 2)
  end
  for _, hex in ipairs({ "03510c000214140400", "831e0c00000214140400", "831e0c00640214140400", "ff1e0c00320214140400", "7e1e0c000214140400", "831e0c00" }) do
    eq(Strokes.decode_stroke(Strokes.from_hex(hex)), nil, hex)
  end
end)

local function paint(paths)
  local px = {}
  local r = Raster.new(60, 40, function(x, y, rgb, a, base, k)
    local i = y * 60 + x
    local under = px[i] or 255
    if base then base[k] = base[k] or under; under = base[k] end
    px[i] = math.floor(under + (rgb[1] - under) * a + 0.5)
  end)
  for _, p in ipairs(paths) do p.finished = true; r:push(p) end
  while not r:idle() do r:step() end
  return function(x, y) return px[y * 60 + x] or 255 end
end

test("raster: watered-down paint is one even veil, even where the stroke crosses itself, and the eraser clears", function()
  local back_and_forth = { { 10, 20 }, { 50, 20 }, { 10, 20 }, { 50, 20 } }
  local at = paint({ { points = back_and_forth, width = 12, smooth = true, rgb = { 0 }, opacity = 0.5 } })
  for x = 12, 48 do eq(at(x, 20), 128, "x " .. x) end
  at = paint({ { points = back_and_forth, width = 12, rgb = { 0 } }, { points = { { 30, 20 } }, width = 20, rgb = { 255 } } })
  eq(at(30, 20), 255); eq(at(12, 20), 0)
end)

test("raster: a big brush leaves a straight edge at any angle, and a growing stroke equals a finished one", function()
  local at = paint({ { points = { { 12, 20 }, { 48, 20 } }, width = 20, smooth = true, rgb = { 0 } } })
  for x = 12, 47 do eq(at(x, 10), 0, "edge " .. x); eq(at(x, 9), 255, "outside " .. x) end
  local points = { { 5, 5 }, { 50, 32 }, { 20, 35 } }
  local whole = paint({ { points = points, width = 14, smooth = true, rgb = { 0 }, opacity = 0.4 } })
  -- The reference: the distance of every pixel to every piece.
  for y = 0, 39 do
    for x = 0, 59 do
      local best = 0
      for i = 2, 3 do
        local a, b = points[i - 1], points[i]
        local vx, vy, px, py = b[1] - a[1], b[2] - a[2], x + 0.5 - a[1], y + 0.5 - a[2]
        local f = math.max(0, math.min(1, (px * vx + py * vy) / (vx * vx + vy * vy)))
        best = math.max(best, math.min(1, 7.5 - math.sqrt((px - vx * f) ^ 2 + (py - vy * f) ^ 2)))
      end
      eq(whole(x, y), math.floor(255 - 255 * best * 0.4 + 0.5), x .. "," .. y)
    end
  end
end)

test("easel: the eraser needs no color, is saved without a recipe and comes back on the canvas", function()
  local sent = {}
  local state = State.new({ load = function() return {} end, save = function() end, redraw = function() end,
    request = function(method, path, body, done) sent[#sent + 1] = { path = path, body = body, done = done } end })
  state:set_member("m")
  state.pots, state.view = {}, { tubes = {} }
  state:resume("c")
  local painting = { canvasId = "gallery2", status = "active", undoFloor = 0 }
  sent[1].done(200, { painting = painting, batches = {} })
  local entry = state:add({ well = Strokes.ERASER_WELL, brush = 30, t = 0, points = { { 5, 5 } } })
  ok(entry); eq(State.color(entry)[1], 255)
  eq(state:add({ well = 0, brush = 30, t = 0, points = { { 5, 5 } } }), nil)
  state:flush()
  local data = sent[2].body.data
  state:resume("c")
  sent[3].done(200, { painting = painting, batches = { { seq = 0, data = data, recipes = {} } } })
  eq(#state.entries, 1); eq(state.entries[1].stroke.well, Strokes.ERASER_WELL)
end)
