-- The hall's rooms as flat quads in world units, seen square on and farthest first: outside, wall, floor, ways
-- through, light. No Defold calls; main/hall/shell.script turns each room's list into one mesh that never changes.
-- Heights and lengths below are in room units (lua/hall_plan.lua U), a room being 1000 high, y down from its ceiling.
local Plan = require "lua.hall_plan"

local M = {}

-- What a quad's colour is multiplied by, in main/hall/shell.fp.
M.FLAT, M.DAMASK, M.GLOW, M.WOOD, M.GARLAND = 0, 1, 2, 3, 4

local U = Plan.U
local FEET, HIGH = 900, 1000
local CROWN, RAIL, FLOOR = 36, 752, 884 -- feet stand a little in front of where the wall meets the floor
local DAMASK_TILE = 330
local SWAG, GARLAND_TOP, GARLAND_ASPECT = 380, 10, 2047 / 371 -- assets/hall/garland.png, one swag
local SIDE = 26 -- the cut ends of the walls
local DEEP = 1900 -- how far down a tall screen sees the floor
local AROUND = 700 -- the dark beyond a room's ends, short of the next room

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
local LIGHT, SHADOW = "#ffe8ac", "#1d0b0e"
-- assets/room/floor-honey.png: the pixel rows between its boards. Laid one board at a time, all come out as high.
local SEAMS, ART_W, ART_H = { 33, 51, 70.5, 91, 112, 134.5, 158, 182.5, 207.5 }, 512, 222

-- The quads of one room, given in its own units.
local function canvas(room)
  local out = { quads = {} }
  local function wx(x) return room.x0 + x * U end
  local function wy(y) return room.y0 + (FEET - y) * U end
  -- Any four corners, anticlockwise from the bottom left.
  function out.four(page, p, c, uv)
    local at = {}
    for k = 1, 8, 2 do at[k], at[k + 1] = wx(p[k]), wy(p[k + 1]) end
    out.quads[#out.quads + 1] = { page = page, p = at, uv = uv or { 0, 0, 1, 0, 1, 1, 0, 1 }, c = c }
  end
  -- x0..x1 across, y0 (upper) to y1 (lower); one colour, or a second one along its lower or right edge.
  function out.rect(page, x0, y0, x1, y1, c, low, right, uv)
    out.four(page, { x0, y1, x1, y1, x1, y0, x0, y0 }, { low or c, right or low or c, right or c, c }, uv)
  end
  return out
end

-- The wallpaper is a little lighter towards the ceiling, by the same rule on every piece of it.
local function paper_at(wall, y) return rgb(wall, 1.08 - 0.22 * y / FEET) end
local function paper(q, wall, p)
  local c, uv = {}, {}
  for k = 1, 4 do
    local x, y = p[k * 2 - 1], p[k * 2]
    c[k], uv[k * 2 - 1], uv[k * 2] = paper_at(wall, y), x / DAMASK_TILE, (FEET - y) / DAMASK_TILE
  end
  q.four(M.DAMASK, p, c, uv)
end

-- `count` floorboards from y0 down to y1, the nearer ones wider; `shift` starts the grain elsewhere.
local function boards(q, x0, x1, y0, y1, count, colour, shift)
  local y, sum = y0, 0
  for j = 1, count do sum = sum + 1 + 0.12 * j end
  for j = 1, count do
    local h = (y1 - y0) * (1 + 0.12 * j) / sum
    local n = (j - 1) % (#SEAMS - 1) + 1
    local wide = ART_W / (SEAMS[n + 1] - SEAMS[n]) * h -- the picture's width with its board this high
    local u0, u1 = x0 / wide + shift + j * 0.37, x1 / wide + shift + j * 0.37
    local top, foot = 1 - SEAMS[n] / ART_H, 1 - SEAMS[n + 1] / ART_H
    q.rect(M.WOOD, x0, y, x1, y + h, colour, nil, nil, { u0, foot, u1, foot, u1, top, u0, top })
    y = y + h
  end
end

-- A runner lying along the floor, its ends drawn in as they run back, with a gold line near its edge.
local function rug(q, x0, x1, colour)
  local function lay(c, ends, y0, y1, low)
    local function lean(y) return (y1 - y) * 0.35 end
    q.four(M.FLAT, { x0 + ends, y1, x1 - ends, y1, x1 - ends - lean(y0), y0, x0 + ends + lean(y0), y0 }, { low or c, low or c, c, c })
  end
  lay(rgb(SHADOW, 1, 0.22), -5, 891, 949)
  lay(rgb(colour, 0.72), 0, 888, 944)
  lay(GOLD, 6, 891, 940)
  lay(rgb(colour, 0.94), 8, 892.5, 938, rgb(colour, 1.08))
end

local function panelling(q, x0, x1)
  q.rect(M.FLAT, x0, RAIL, x1, FLOOR, WOOD)
  local n = math.max(1, math.floor((x1 - x0) / 118 + 0.5))
  local board = (x1 - x0) / n
  for i = 0, n - 1 do
    local a, b = x0 + i * board + 11, x0 + (i + 1) * board - 11
    q.rect(M.FLAT, a, RAIL + 20, b, FLOOR - 30, WOOD_DARK)
    q.rect(M.FLAT, a + 3, RAIL + 23, b, FLOOR - 30, WOOD_LIGHT, WOOD)
  end
  -- The skirting and the rail along the top.
  q.rect(M.FLAT, x0, FLOOR - 18, x1, FLOOR, WOOD_LIGHT, WOOD_DARK)
  q.rect(M.FLAT, x0, FLOOR - 20, x1, FLOOR - 18, WOOD_DARK)
  q.rect(M.FLAT, x0, RAIL, x1, RAIL + 5, GOLD)
  q.rect(M.FLAT, x0, RAIL + 5, x1, RAIL + 9, WOOD_DARK)
end

local function crown(q, x0, x1)
  local dark = rgb(SHADOW, 1, 0.3)
  q.rect(M.FLAT, x0, CROWN, x1, CROWN + 34, dark, clear(dark))
  q.rect(M.FLAT, x0, 0, x1, CROWN, CREAM, CREAM_LOW)
  q.rect(M.FLAT, x0, 13, x1, 16, CREAM_LOW)
  q.rect(M.FLAT, x0, CROWN - 4, x1, CROWN, CREAM_LINE)
end

-- Tinsel in whole swags from one end of the wall to the other.
local function garland(q, x0, x1)
  local n = math.max(1, math.floor((x1 - x0) / SWAG + 0.5))
  q.rect(M.GARLAND, x0, GARLAND_TOP, x1, GARLAND_TOP + (x1 - x0) / n / GARLAND_ASPECT, { 1, 1, 1, 1 }, nil, nil,
    { 0, 0, n, 0, n, 1, 0, 1 })
end

-- A soft pool of light, cut off at the room's ends.
local function glow(q, w, x, y, rx, ry, alpha)
  local a, b = math.max(x - rx, 0), math.min(x + rx, w)
  if b <= a then return end
  local u0, u1 = (a - x + rx) / (2 * rx), (b - x + rx) / (2 * rx)
  q.rect(M.GLOW, a, y - ry, b, y + ry, rgb(LIGHT, 1, alpha), nil, nil, { u0, 0, u1, 0, u1, 1, u0, 1 })
end

local function theme_beyond(plan, portal)
  for _, p in ipairs(plan.portals) do
    if p.id == portal.to then
      for _, r in ipairs(plan.rooms) do if r.id == p.room then return r.theme end end
    end
  end
end

-- What is seen through an arch below its curve: the room beyond, its floor running back to its wall, dimmer than here.
local function beyond(q, wall, x0, x1, top, foot)
  local far, rail = foot - 30, foot - 30 - 58
  paper(q, wall, { x0, rail, x1, rail, x1, top, x0, top })
  q.rect(M.FLAT, x0, rail, x1, far, WOOD_LIGHT, WOOD)
  q.rect(M.FLAT, x0, rail, x1, rail + 3, GOLD)
  q.rect(M.FLAT, x0, far - 9, x1, far, WOOD_DARK)
  boards(q, x0, x1, far, foot, 3, rgb("#cfa774", 0.9), 0.2)
end

-- The same for a back stair: a few steps climbing away under a warm light.
local LANDING = rgb("#8a5a3c")
local function upstairs(q, x0, x1, top, foot)
  local w = x1 - x0
  q.rect(M.FLAT, x0, top, x1, foot, LANDING, WOOD_DARK)
  q.rect(M.GLOW, x0, top - 0.3 * w, x1, top + 0.8 * w, rgb(LIGHT, 1, 0.75), nil, nil, { 0, 0, 1, 0, 1, 1, 0, 1 })
  local steps = 4
  for i = steps - 1, 0, -1 do
    local inset, y, h = w * 0.055 * i, foot - 18 * i, 18
    q.rect(M.FLAT, x0 + inset, y - h, x1 - inset, y, WOOD_LIGHT, WOOD)
    q.rect(M.FLAT, x0 + inset, y - h, x1 - inset, y - h + 4, rgb("#dfb180", 1 - 0.08 * i))
    -- The runner goes on up.
    q.rect(M.FLAT, x0 + inset + w * 0.24, y - h, x1 - inset - w * 0.24, y - h + 4, rgb("#96a27b"))
    q.rect(M.FLAT, x0 + inset + w * 0.24, y - h + 4, x1 - inset - w * 0.24, y, rgb("#86916d"), rgb("#66714f"))
  end
end

-- A softly rounded cream arch around an opening, and what is seen through it.
local STEPS = 14
local function arch(q, plan, room, portal)
  local back = portal.side == "back"
  local x, w, h = (portal.x - room.x0) / U, portal.w / U, portal.h / U
  local sill = FEET - (portal.y - room.y0) / U
  local foot, top = back and sill or FLOOR, sill - h
  local x0, x1 = x - w / 2, x + w / 2
  local trim, drop = back and 11 or 20, 0.36 * w
  local spring = top + drop
  -- f gets the ends of each piece of the curve, `by` further out than the opening's edge.
  local function curve(f)
    for i = 0, STEPS - 1 do
      local a, b = math.pi * (1 - i / STEPS), math.pi * (1 - (i + 1) / STEPS)
      f(function(by) return x + (w / 2 + by) * math.cos(a), spring - (drop + by) * math.sin(a) end,
        function(by) return x + (w / 2 + by) * math.cos(b), spring - (drop + by) * math.sin(b) end)
    end
  end
  local function band(from, to, c0, c1)
    curve(function(a, b)
      local ax, ay = a(from)
      local bx, by = b(from)
      local cx, cy = b(to)
      local dx, dy = a(to)
      q.four(M.FLAT, { ax, ay, bx, by, cx, cy, dx, dy }, { c0, c0, c1 or c0, c1 or c0 })
    end)
  end
  local wall = not back and plan.themes[theme_beyond(plan, portal)].wall
  curve(function(a, b)
    local ax, ay = a(0)
    local bx, by = b(0)
    local p = { ax, spring, bx, spring, bx, by, ax, ay }
    if wall then paper(q, wall, p) else q.four(M.FLAT, p, { LANDING, LANDING, LANDING, LANDING }) end
  end)
  if wall then beyond(q, wall, x0, x1, spring, foot) else upstairs(q, x0, x1, spring, foot) end
  -- The shade of the wall's thickness inside, then the trim.
  local deep = rgb(SHADOW, 1, 0.42)
  band(-0.16 * w, 0, clear(deep), deep)
  q.rect(M.FLAT, x0, spring, x0 + 0.16 * w, foot, deep, nil, clear(deep))
  q.rect(M.FLAT, x1 - 0.16 * w, spring, x1, foot, clear(deep), nil, deep)
  band(trim, trim + 3, CREAM_LINE)
  band(0, trim, CREAM)
  band(0, trim * 0.3, CREAM_LOW)
  band(-2.5, 0, CREAM_LINE)
  for _, side in ipairs { { x0, -1 }, { x1, 1 } } do
    local e, d = side[1], side[2]
    local function post(from, to, c, y0, y1) q.rect(M.FLAT, math.min(e + d * from, e + d * to), y0, math.max(e + d * from, e + d * to), y1, c) end
    post(-2.5, trim + 3, CREAM_LINE, spring, foot)
    post(0, trim, CREAM, spring, foot)
    post(0, trim * 0.3, CREAM_LOW, spring, foot)
    if not back then
      post(-5, trim + 7, CREAM_LINE, foot - 30, foot)
      post(-3, trim + 5, CREAM, foot - 28, foot - 2)
      post(-3, trim + 5, CREAM_LOW, foot - 8, foot - 2)
    end
  end
  if not back then
    -- Light from the next room on this floor.
    q.four(M.FLAT, { x0 - 24, foot + 66, x1 + 24, foot + 66, x1, foot, x0, foot },
      { rgb(LIGHT, 1, 0), rgb(LIGHT, 1, 0), rgb(LIGHT, 1, 0.3), rgb(LIGHT, 1, 0.3) })
  end
end

-- A room's end: its wall cut through, and the dark beyond.
local function wall_end(q, w, right)
  local a, b = right and w or -SIDE, right and w + SIDE or 0
  q.rect(M.FLAT, right and w or -AROUND, -HIGH, right and w + AROUND or 0, 2 * HIGH, OUTSIDE)
  q.rect(M.FLAT, a, -SIDE, b, DEEP, WOOD_DARK)
  q.rect(M.FLAT, a + 3, -SIDE + 3, b - 3, DEEP, WOOD, WOOD_DARK)
end

local function stair_foot(plan, id)
  local foot
  for _, s in ipairs(plan.surfaces) do
    if s.stair == id and not (foot and foot.x0 < s.x0) then foot = s end
  end
  return foot
end

-- assets/hall/loft-body.png and loft-rail.png: where the pictures' middle is from the stair's foot, and their size.
local ART = { x = 994 - 616, y = 900 - 742, w = 876, h = 348 }
-- Both stairs are the one drawing: { id, room, x, y, w, h }, in world units.
function M.stairs(plan)
  local out = {}
  for _, id in ipairs { "loft", "back" } do
    local foot = stair_foot(plan, id)
    out[#out + 1] = { id = id, room = foot.room, x = foot.x0 + ART.x * U, y = foot.y0 + ART.y * U, w = ART.w * U, h = ART.h * U }
  end
  return out
end

-- `lights`: { room, x } for each hung painting. Returns each room as { id, x0, x1, quads, front }: `front`, when there
-- is one, is drawn before the stairs' rail, where a stair's landing runs on into the room's end.
function M.build(plan, lights)
  local stairs = M.stairs(plan)
  local out = {}
  for _, room in ipairs(plan.rooms) do
    local q, w = canvas(room), room.w
    q.rect(M.FLAT, -AROUND, -HIGH, w + AROUND, 2 * HIGH, OUTSIDE)
    paper(q, plan.themes[room.theme].wall, { 0, RAIL, w, RAIL, w, 0, 0, 0 })
    for _, l in ipairs(lights) do if l.room == room.id then glow(q, w, (l.x - room.x0) / U, 400, 430, 400, 0.16) end end
    for _, l in ipairs(plan.sconces) do if l.room == room.id then glow(q, w, (l.x - room.x0) / U, FEET - (l.y - room.y0) / U, 230, 240, 0.2) end end
    panelling(q, 0, w)
    boards(q, 0, w, FLOOR, HIGH, 5, BOARDS, room.index * 0.23)
    boards(q, 0, w, HIGH, DEEP, 24, BOARDS, room.index * 0.23 + 0.4)
    for _, r in ipairs(plan.rugs) do if r.room == room.id then rug(q, (r.x0 - room.x0) / U, (r.x1 - room.x0) / U, r.colour) end end
    local dark, side = rgb(SHADOW, 1, 0.36), rgb(SHADOW, 1, 0.34)
    q.rect(M.FLAT, 0, FLOOR, w, FLOOR + 30, dark, clear(dark))
    for _, l in ipairs(lights) do if l.room == room.id then glow(q, w, (l.x - room.x0) / U, 946, 210, 48, 0.55) end end
    for _, p in ipairs(plan.portals) do if p.room == room.id then arch(q, plan, room, p) end end
    local front
    for _, s in ipairs(stairs) do
      if s.room == room.id then
        -- What the landing shades of the wall below it.
        local x0, x1 = (s.x - s.w / 2 - room.x0) / U + 517, (s.x + s.w / 2 - room.x0) / U - 26
        local ends, none = { x0, x0 + 60, x1 - 60, x1 }, clear(dark)
        for k = 1, 3 do
          local a, b = math.min(ends[k], w), math.min(ends[k + 1], w)
          q.four(M.FLAT, { a, 730, b, 730, b, 655, a, 655 }, { none, none, k == 3 and none or dark, k == 1 and none or dark })
        end
        if s.x + s.w / 2 > room.x1 then
          local f = canvas(room)
          wall_end(f, w, true)
          front = f.quads
        end
      end
    end
    -- The corners are in shade.
    q.rect(M.FLAT, 0, 0, 110, FLOOR, side, nil, clear(side))
    q.rect(M.FLAT, w - 110, 0, w, FLOOR, clear(side), nil, side)
    crown(q, 0, w)
    garland(q, 0, w)
    -- The ceiling cut through, then the ends.
    q.rect(M.FLAT, 0, -SIDE, w, 0, WOOD_DARK)
    q.rect(M.FLAT, 0, -SIDE + 3, w, -3, WOOD)
    wall_end(q, w, false)
    wall_end(q, w, true)
    out[#out + 1] = { id = room.id, x0 = room.x0, x1 = room.x1, quads = q.quads, front = front }
  end
  return out
end

return M
