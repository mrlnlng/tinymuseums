-- The museum map's layout: both floors of the live plan as tiles on one grid, in px, y down. No Defold calls.
local Plan = require "lua.hall_plan"
local M = {}

M.HEAD, M.FOOT, M.GAP = 26, 24, 16 -- a floor's heading, the entrance under the ground floor, between the floors
M.WALL = 5
local ROWS = 2 -- on each floor

-- `w`, `h`: the window the map shows through; `wide`: the ground floor beside Upstairs instead of under it; `least`: the
-- smallest a tile may be. The three main columns fill the window; extra rooms make the map longer.
function M.new(plan, w, h, wide, least)
  local lo, hi = { 0, 0 }, { 2, 2 }
  for _, d in ipairs(plan.destinations) do
    lo[d.floor], hi[d.floor] = math.min(lo[d.floor], d.column), math.max(hi[d.floor], d.column + d.columns - 1)
  end
  local across, down = wide and 6 or 3, wide and ROWS or 2 * ROWS
  local cw = (w - M.WALL - 2 - (wide and M.GAP or 0)) / across
  local ch = (h - M.HEAD * (wide and 1 or 2) - M.FOOT - (wide and 0 or M.GAP / 2)) / down
  ch = math.max(least, math.min(ch, cw * 1.1))
  cw = math.max(least, math.min(cw, ch * 2.2))
  local edge = M.WALL / 2 + 1
  local map = { plan = plan, cw = cw, ch = ch, view_w = w, view_h = h, tiles = {}, by_id = {}, openings = {}, stairs = {}, floors = {} }
  local ground, upper
  if wide then
    ground = { x = edge - lo[1] * cw, y = M.HEAD }
    upper = { x = ground.x + (hi[1] + 1 - lo[2]) * cw + M.GAP, y = M.HEAD }
    map.w, map.h = upper.x + (hi[2] + 1) * cw + edge, M.HEAD + ROWS * ch + M.FOOT
  else
    local first = math.min(lo[1], lo[2])
    upper = { x = edge - first * cw, y = M.HEAD }
    ground = { x = upper.x, y = M.HEAD + ROWS * ch + M.GAP / 2 + M.HEAD }
    map.w, map.h = ground.x + (math.max(hi[1], hi[2]) + 1) * cw + edge, ground.y + ROWS * ch + M.FOOT
  end
  map.floors = { ground, upper }
  for _, d in ipairs(plan.destinations) do
    local f = map.floors[d.floor]
    local t = { id = d.id, name = d.name, tint = d.tint, place = d, x = f.x + d.column * cw, y = f.y + (ROWS - d.row - d.rows) * ch,
      w = d.columns * cw, h = d.rows * ch }
    map.tiles[#map.tiles + 1], map.by_id[d.id] = t, t
  end

  local portals = {}
  for _, p in ipairs(plan.portals) do portals[p.id] = p end
  for _, p in ipairs(plan.portals) do
    if p.side == "back" or p.side == "right" then
      local a, to = M.tile_at(map, p.x, p.y), portals[p.to]
      local b = M.tile_at(map, to.x, to.y)
      -- In the middle of the wall the two share; `upright` when that wall runs up and down.
      local x0, x1 = math.max(a.x, b.x), math.min(a.x + a.w, b.x + b.w)
      local y0, y1 = math.max(a.y, b.y), math.min(a.y + a.h, b.y + b.h)
      map.openings[#map.openings + 1] = { x = (x0 + x1) / 2, y = (y0 + y1) / 2, upright = p.side == "right", from = a.id, to = b.id }
    end
  end
  for _, s in ipairs(plan.stairs) do
    for _, up in ipairs { true, false } do
      local x, y = up and s.x or s.top_x, up and s.y or s.top_y
      map.stairs[#map.stairs + 1] = { n = s.n, up = up, tile = M.tile_at(map, x, y), x = M.pin(map, x, y) }
    end
  end
  local door = plan.places.entrance
  map.entrance = { x = M.pin(map, door.x, door.y), y = map.by_id.foyer.y + map.by_id.foyer.h }
  return map
end

function M.tile_at(map, x, y)
  local d = map.plan.destination_at(x, y)
  return d and map.by_id[d.id]
end

-- Where the pin's tip goes for a place in the hall, and the tile it is on. On a stair it climbs with the visitor: off the
-- top of the lower room's half, and in from the bottom of the upper one's.
function M.pin(map, x, y)
  local t = M.tile_at(map, x, y)
  if not t then return nil end
  local d = t.place
  local along = math.max(0, math.min(1, (x - d.x0) / (d.x1 - d.x0)))
  local up = math.max(0, math.min(1, y / Plan.UPSTAIRS))
  local low = d.floor == 1 and 0.14 + 0.3 * up or 0.2 - 0.3 * (1 - up)
  local tip = t.y + t.h - low * map.ch
  if t.doors then tip = t.doors[1].y - 3 - 0.3 * up * map.ch end
  return t.x + 12 + along * (t.w - 24), tip, t
end

function M.hit(map, x, y)
  for _, t in ipairs(map.tiles) do
    if x >= t.x and x < t.x + t.w and y >= t.y and y < t.y + t.h then return t end
  end
end

-- How far the map is slid, kept inside its own ends; a map smaller than its window stays in the middle.
function M.slide(map, x, y)
  local function keep(at, size, view)
    if size <= view then return (size - view) / 2 end
    return math.max(0, math.min(size - view, at))
  end
  return keep(x, map.w, map.view_w), keep(y, map.h, map.view_h)
end

-- The least slide from x, y that shows a whole tile.
function M.show(map, t, x, y)
  x = math.min(t.x - 6, math.max(x, t.x + t.w + 6 - map.view_w))
  y = math.min(t.y - 6, math.max(y, t.y + t.h + 6 - map.view_h))
  return M.slide(map, x, y)
end

return M
