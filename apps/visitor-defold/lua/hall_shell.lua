-- The hall's building as flat quads in world units, farthest first: outside, floors, rugs, light, walls.
-- No Defold calls; main/hall/shell.script turns the list into one mesh. Lengths below are in tiles.
local HallPlan = require "lua.hall_plan"

local M = {}

-- What a quad's colour is multiplied by, in main/hall/shell.fp.
M.FLAT, M.DAMASK, M.MARBLE, M.GLOW, M.WOOD = 0, 1, 2, 3, 4

local S, K = HallPlan.S, HallPlan.K
local THICK, CROWN, WAINSCOT = 0.26 * S, 0.24 * S, 0.52 * S
local DAMASK_TILE, MARBLE_TILE = 3.2 * S, 2.7 * S
local GARLAND_ASPECT = 2047 / 371 -- assets/hall/garland.png, one swag

local function rgb(hex, shade, alpha)
  local n = tonumber(hex:sub(2), 16)
  local s = (shade or 1) / 255
  return { math.min(1, math.floor(n / 65536) * s), math.min(1, math.floor(n / 256) % 256 * s), math.min(1, n % 256 * s), alpha or 1 }
end
local function clear(c) return { c[1], c[2], c[3], 0 } end

local OUTSIDE = rgb("#2b1518")
local CREAM, CREAM_LOW, CREAM_LINE = rgb("#f6e8cb"), rgb("#dcc49c"), rgb("#a98458")
local WOOD, WOOD_LIGHT, WOOD_DARK = rgb("#74432c"), rgb("#87523a"), rgb("#4d2a1d")
local GOLD = rgb("#d9ae5f")
local BOARDS = rgb("#cfa774") -- the floor, one wood all through the building
-- assets/room/floor-honey.png: the pixel rows between its boards, whose heights grow down the picture. Laid one
-- board at a time, all of them come out the same height.
local SEAMS, ART_W, ART_H = { 33, 51, 70.5, 91, 112, 134.5, 158, 182.5, 207.5 }, 512, 222
local BOARD = S / 2
local ART_WIDE = ART_W / 21.8 * BOARD * K -- the picture's width on the floor, its boards in proportion
local LIGHT = "#ffe8ac"
local SHADOW = "#1d0b0e"

-- One quad: corners from the bottom left, anticlockwise; one colour, or a second one along its `top`
-- or `right` edge.
local function quad(out, page, x0, y0, x1, y1, c, uv, top, right)
  out[#out + 1] = {
    page = page,
    p = { x0, y0, x1, y0, x1, y1, x0, y1 },
    uv = uv or { 0, 0, 1, 0, 1, 1, 0, 1 },
    c = { c, right or c, right or top or c, top or c },
  }
end

-- A floor rectangle.
local function floor_quad(out, page, x0, y0, x1, y1, c, top, right)
  local u0, v0, u1, v1 = x0 / MARBLE_TILE, y0 / MARBLE_TILE, x1 / MARBLE_TILE, y1 / MARBLE_TILE
  quad(out, page, x0, y0 * K, x1, y1 * K, c, page == M.MARBLE and { u0, v0, u1, v0, u1, v1, u0, v1 } or nil, top, right)
end

local function frame(out, x0, y0, x1, y1, w, c)
  floor_quad(out, M.FLAT, x0, y0, x1, y0 + w, c)
  floor_quad(out, M.FLAT, x0, y1 - w, x1, y1, c)
  floor_quad(out, M.FLAT, x0, y0 + w, x0 + w, y1 - w, c)
  floor_quad(out, M.FLAT, x1 - w, y0 + w, x1, y1 - w, c)
end

local function theme_of(plan, thing) return plan.themes[thing.theme] or plan.themes.burgundy end

local function floor(out, plan, r)
  local t = theme_of(plan, r)
  -- Counted from the building's corner, so boards run on from room to room.
  for j = math.floor(r.y0 / BOARD + 0.5), math.floor(r.y1 / BOARD + 0.5) - 1 do
    local n = #SEAMS - 1
    local top, foot = 1 - SEAMS[n - j % n] / ART_H, 1 - SEAMS[n - j % n + 1] / ART_H
    local shift = math.floor(j / n) * 0.37 -- the joints of one set of boards do not line up with the next
    local u0, u1 = r.x0 / ART_WIDE + shift, r.x1 / ART_WIDE + shift
    quad(out, M.WOOD, r.x0, j * BOARD * K, r.x1, (j + 1) * BOARD * K, BOARDS, { u0, foot, u1, foot, u1, top, u0, top })
  end
  if r.name then
    local a, b = 0.3 * S, 0.46 * S
    frame(out, r.x0 + a, r.y0 + a, r.x1 - a, r.y1 - a, 0.09 * S, rgb(t.trim, 1, 0.75))
    frame(out, r.x0 + b, r.y0 + b, r.x1 - b, r.y1 - b, 0.035 * S, rgb(t.trim, 1, 0.55))
  end
end

local function rug(out, r)
  floor_quad(out, M.FLAT, r.x0 - 0.05 * S, r.y0 - 0.12 * S, r.x1 + 0.05 * S, r.y1, rgb(SHADOW, 1, 0.25))
  floor_quad(out, M.MARBLE, r.x0, r.y0, r.x1, r.y1, rgb(r.colour))
  frame(out, r.x0, r.y0, r.x1, r.y1, 0.1 * S, rgb(r.colour, 0.72))
  frame(out, r.x0 + 0.2 * S, r.y0 + 0.2 * S, r.x1 - 0.2 * S, r.y1 - 0.2 * S, 0.05 * S, GOLD)
end

-- A flat ring on the floor (a disc when r0 is 0), from colour c0 inside to c1 outside.
local function ring(out, m, r0, r1, c0, c1)
  local n = 40
  local x, y = m.x, m.y * K
  for i = 0, n - 1 do
    local a, b = i / n * 2 * math.pi, (i + 1) / n * 2 * math.pi
    local ca, sa, cb, sb = math.cos(a), math.sin(a) * K, math.cos(b), math.sin(b) * K
    out[#out + 1] = {
      page = M.FLAT, uv = { 0, 0, 0, 0, 0, 0, 0, 0 },
      p = { x + r0 * ca, y + r0 * sa, x + r1 * ca, y + r1 * sa, x + r1 * cb, y + r1 * sb, x + r0 * cb, y + r0 * sb },
      c = { c0, c1, c1, c0 },
    }
  end
end

local function star(out, m, long, waist, turn, light, dark)
  for i = 0, 7 do
    local a = turn + i * math.pi / 4
    local function at(angle, r) return m.x + math.cos(angle) * r, (m.y + math.sin(angle) * r) * K end
    local tx, ty = at(a, long)
    for side = -1, 1, 2 do
      local wx, wy = at(a + side * math.pi / 8, waist)
      local c = side == 1 and light or dark
      out[#out + 1] = { page = M.FLAT, uv = { 0, 0, 0, 0, 0, 0, 0, 0 }, c = { c, c, c, c },
        p = { m.x, m.y * K, tx, ty, wx, wy, m.x, m.y * K } }
    end
  end
end

local function medallion(out, plan, m)
  local t = plan.themes.burgundy
  local red, cream, rose = rgb(t.wall), rgb(t.tiles[1]), rgb(t.tiles[2], 0.94)
  local r, soft = m.radius, 0.03 * S
  local function band(r0, r1, c)
    ring(out, m, r0 * r, r1 * r, c, c)
    ring(out, m, r1 * r, r1 * r + soft, c, clear(c))
  end
  -- From the outside in: each ring's soft edge lies over the one around it.
  band(0.95, 1, red)
  band(0.925, 0.95, GOLD)
  band(0.76, 0.925, cream)
  band(0.74, 0.76, GOLD)
  band(0, 0.74, rose)
  star(out, m, r * 0.74, r * 0.34, math.pi / 8, rgb(t.trim), rgb(t.trim, 0.84))
  star(out, m, r * 0.9, r * 0.3, 0, rgb(t.wall, 1.18), rgb(t.wall, 0.9))
  band(0.165, 0.2, GOLD)
  band(0, 0.165, cream)
end

-- Is there floor (a room or a join) at this point?
local function floor_at(plan, x, y)
  for _, list in ipairs { plan.rooms, plan.portals } do
    for _, r in ipairs(list) do
      if x > r.x0 and x < r.x1 and y > r.y0 and y < r.y1 then return true end
    end
  end
  return false
end

local function floor_shadow(out, w)
  local dark = rgb(SHADOW, 1, w.kerb and 0.16 or 0.34)
  local d = (w.kerb and 0.35 or 1.1) * S
  if w.facing == "S" then
    floor_quad(out, M.FLAT, w.x0, w.y0 - d, w.x1, w.y0, clear(dark), dark)
  elseif w.facing == "N" then
    floor_quad(out, M.FLAT, w.x0, w.y0, w.x1, w.y0 + d, dark, clear(dark))
  elseif w.facing == "E" then
    floor_quad(out, M.FLAT, w.x0, w.y0, w.x0 + d * 0.6, w.y1, dark, nil, clear(dark))
  else
    floor_quad(out, M.FLAT, w.x0 - d * 0.6, w.y0, w.x0, w.y1, clear(dark), nil, dark)
  end
end

-- A soft pool of light, cut off at x0 and x1 when given (a wall's ends).
local function glow(out, x, y, rx, ry, alpha, x0, x1)
  local a, b = math.max(x - rx, x0 or -math.huge), math.min(x + rx, x1 or math.huge)
  local u0, u1 = (a - x + rx) / (2 * rx), (b - x + rx) / (2 * rx)
  quad(out, M.GLOW, a, y - ry, b, y + ry, rgb(LIGHT, 1, alpha), { u0, 0, u1, 0, u1, 1, u0, 1 })
end

local function back_wall(out, plan, w, theme, x0, x1)
  local y, h = w.y0 * K, w.high
  local top, u0, u1, v = y + h, x0 / DAMASK_TILE, x1 / DAMASK_TILE, h / DAMASK_TILE
  quad(out, M.DAMASK, x0, y, x1, top, rgb(theme.wall, 0.86), { u0, 0, u1, 0, u1, v, u0, v }, rgb(theme.wall, 1.08))
  for _, l in ipairs(plan.sconces) do
    if math.abs(l.wall - w.y0) < 0.01 and l.x > w.x0 and l.x < w.x1 then
      glow(out, l.x, y + 1.9 * S, 1.6 * S, 1.6 * S, 0.24, x0, x1)
    end
  end
  local dark = rgb(SHADOW, 1, 0.3)
  quad(out, M.FLAT, x0, top - CROWN - 0.3 * S, x1, top - CROWN, clear(dark), nil, dark)
  -- The wood panel: boards of about one tile, a skirting and the gold line.
  quad(out, M.FLAT, x0, y, x1, y + WAINSCOT, WOOD)
  local n = math.max(1, math.floor((x1 - x0) / (1.05 * S) + 0.5))
  local board = (x1 - x0) / n
  for i = 0, n - 1 do
    local a, b = x0 + i * board + 0.1 * S, x0 + (i + 1) * board - 0.1 * S
    quad(out, M.FLAT, a, y + 0.14 * S, b, y + WAINSCOT - 0.08 * S, WOOD_DARK)
    quad(out, M.FLAT, a + 0.025 * S, y + 0.14 * S, b, y + WAINSCOT - 0.105 * S, WOOD_LIGHT)
  end
  quad(out, M.FLAT, x0, y, x1, y + 0.08 * S, WOOD_DARK)
  quad(out, M.FLAT, x0, y + WAINSCOT - 0.035 * S, x1, y + WAINSCOT, GOLD)
  quad(out, M.FLAT, x0, top - CROWN, x1, top, CREAM_LOW, nil, CREAM)
  quad(out, M.FLAT, x0, top - CROWN, x1, top - CROWN + 0.03 * S, CREAM_LINE)
  quad(out, M.FLAT, x0, top - 0.1 * S, x1, top - 0.075 * S, CREAM_LOW)
  quad(out, M.FLAT, x0, top, x1, top + THICK * K, rgb(theme.wall, 0.5))
end

-- A wall seen end on or cut down: its front face, its top, and the light catching the edge between.
local function block(out, x0, y0, x1, y1, h, face, cap, edge)
  quad(out, M.FLAT, x0, y0 * K, x1, y0 * K + h, face)
  quad(out, M.FLAT, x0, y0 * K + h, x1, y1 * K + h, cap)
  quad(out, M.FLAT, x0, y0 * K + h, x1, y0 * K + h + 0.03 * S, edge)
end

local function wall(out, plan, w)
  local theme = theme_of(plan, w)
  local face, cap = rgb(theme.wall, 0.55), rgb(theme.wall, 0.5)
  if w.kerb then face, cap = rgb(theme.trim, 0.6), rgb(theme.trim, 0.95) end
  local edge = w.kerb and rgb(theme.trim, 1.25) or cap
  if w.facing == "E" or w.facing == "W" then
    local x0 = w.facing == "E" and w.x0 - THICK or w.x0
    block(out, x0, w.y0, x0 + THICK, w.y1, w.high, face, cap, edge)
    return
  end
  -- The corner is this wall's where nothing is walked on beside it.
  local e = 0.05 * S
  local inside = w.y0 + (w.facing == "S" and -e or e)
  local x0 = floor_at(plan, w.x0 - e, inside) and w.x0 or w.x0 - THICK
  local x1 = floor_at(plan, w.x1 + e, inside) and w.x1 or w.x1 + THICK
  if w.kerb then
    block(out, x0, w.y0 - THICK, x1, w.y0, w.high, face, cap, edge)
  else
    back_wall(out, plan, w, theme, x0, x1)
  end
end

-- The light on the floor in front of a wall, kept inside the building.
local function floor_pool(out, plan, l, rx, ry, alpha)
  local x0, x1
  for _, w in ipairs(plan.walls) do
    if w.facing == "S" and math.abs(l.wall - w.y0) < 0.01 and l.x > w.x0 and l.x < w.x1 then
      local e = 0.05 * S
      x0 = not floor_at(plan, w.x0 - e, w.y0 - e) and w.x0 or nil
      x1 = not floor_at(plan, w.x1 + e, w.y0 - e) and w.x1 or nil
    end
  end
  glow(out, l.x, (l.wall - ry) * K, rx, ry * K, alpha, x0, x1)
end

-- `lights`: { x, wall } for each hung painting, in floor units.
function M.build(plan, lights)
  local out = {}
  local v, far = plan.view, 40
  quad(out, M.FLAT, v.left - far, v.bottom - far, v.right + far, v.top + far, OUTSIDE)
  for _, r in ipairs(plan.rooms) do floor(out, plan, r) end
  for _, r in ipairs(plan.portals) do floor(out, plan, r) end
  medallion(out, plan, plan.medallion)
  for _, r in ipairs(plan.rugs) do rug(out, r) end
  -- Daylight through the front door, over its threshold and a little way in.
  for _, r in ipairs(plan.portals) do
    if r.y0 <= 0 then
      local day = rgb(LIGHT, 1, 0.38)
      floor_quad(out, M.FLAT, r.x0, r.y0, r.x1, r.y0 + 2.2 * S, day, clear(day))
    end
  end
  for _, w in ipairs(plan.walls) do floor_shadow(out, w) end
  for _, l in ipairs(lights) do floor_pool(out, plan, l, 1.7 * S, 1.5 * S, 0.6) end
  for _, l in ipairs(plan.sconces) do floor_pool(out, plan, l, 1.3 * S, 1.1 * S, 0.5) end

  local walls = {}
  for i, w in ipairs(plan.walls) do
    walls[i] = { w = w, i = i, front = w.facing == "N" and w.y0 - THICK or w.y0 }
  end
  table.sort(walls, function(a, b)
    if a.front ~= b.front then return a.front > b.front end
    return a.i < b.i
  end)
  for _, e in ipairs(walls) do wall(out, plan, e.w) end
  return out
end

-- Garlands as whole swags of about four tiles: centre and size in world units.
function M.swags(plan)
  local out = {}
  for _, g in ipairs(plan.garlands) do
    local n = math.max(1, math.floor((g.x1 - g.x0) / (4 * S) + 0.5))
    local w = (g.x1 - g.x0) / n
    local h = w / GARLAND_ASPECT
    for i = 0, n - 1 do
      out[#out + 1] = { x = g.x0 + (i + 0.5) * w, y = g.wall * K + g.high - 0.06 * S - h / 2, w = w, h = h }
    end
  end
  return out
end

return M
