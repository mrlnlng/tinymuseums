-- A horizontal strip in CSS pixels. Omit the gaps between world rooms and exaggerate
-- height so both passages remain distinct even on the smallest screen.
local Plan = require "lua.hall_plan"
local Doors = require "lua.hall_doors"
local Museum = require "lua.museum_map"
local M = {}

M.HEIGHT, M.FLOOR = 132, 76

function M.at(map, x, y)
  local room = map.plan.room_at(x, y)
  local r = room and map.by_id[room.id]
  if not r then return nil end
  return r.x + (x - room.x0) * r.k, M.FLOOR - y * map.rise
end

function M.hall(plan, defs, width)
  local map = { plan = plan, width = width, rise = 32 / (280 * Plan.U),
    rects = {}, by_id = {}, length = 0, links = {} }
  -- Index order reserves room for expansion. Follow the actual floor arches west to east.
  local portals, east, west = {}, {}, {}
  for _, p in ipairs(plan.portals) do portals[p.id] = p end
  for _, p in ipairs(plan.portals) do
    if p.side == "right" then
      local next_id = portals[p.to].room
      east[p.room], west[next_id] = next_id, p.room
    end
  end
  local first
  for _, room in ipairs(plan.rooms) do
    map.by_id[room.id] = { room = room, stops = {}, marks = {}, lines = {} }
    if not west[room.id] then first = room.id end
  end
  while first do
    map.rects[#map.rects + 1] = map.by_id[first]
    first = east[first]
  end
  for _, id in ipairs(Museum.SPOT_ORDER) do
    local at = plan.places[Plan.spot(id)]
    local room = at and plan.room_at(at.x, at.y)
    if room then
      local stops = map.by_id[room.id].stops
      stops[#stops + 1] = Museum.SPOTS[id]
    end
  end
  local left = 0
  for _, r in ipairs(map.rects) do
    r.x, r.w = left, math.max(150, (r.room.id == "great" and 90 or 144) * #r.stops)
    r.k = r.w / (r.room.x1 - r.room.x0)
    left = left + r.w + 10
  end
  map.length = left - 10
  for _, s in ipairs(plan.surfaces) do
    local r = map.by_id[s.room]
    r.lines[#r.lines + 1] = { x = r.x + (s.x0 - r.room.x0) * r.k, y = M.FLOOR - s.y0 * map.rise,
      dx = (s.x1 - s.x0) * r.k, dy = (s.y0 - s.y1) * map.rise }
  end
  for _, p in ipairs(plan.portals) do
    local other = portals[p.to]
    if map.by_id[p.room].x < map.by_id[other.room].x then
      local x, y = M.at(map, p.x, p.y)
      local x1 = M.at(map, other.x, other.y)
      map.links[#map.links + 1] = { x = x, y = y, w = x1 - x, upper = p.y > 0 }
    end
  end
  for _, d in ipairs(Doors.place(defs)) do
    local x, y = Doors.world(plan, d)
    local room = x and plan.room_at(x, y)
    if room then
      local marks = map.by_id[room.id].marks
      marks[#marks + 1] = { x = M.at(map, x, y), to = d.door.to }
    end
  end
  return map
end

function M.pan(map, offset)
  return math.max(0, math.min(map.length - map.width, offset))
end

-- Keep both passages in view for the entire loop, including the ends of the decks.
function M.follow(map, px)
  local a, b = map.by_id.great, map.by_id.green
  local right = b.x + b.w
  if px >= a.x and px <= right and right - a.x <= map.width then
    px = (a.x + right) / 2
  end
  return M.pan(map, px - map.width / 2)
end

function M.shortcut(map, x, y)
  if y < M.HEIGHT - 44 or y > M.HEIGHT then return nil end
  for _, r in ipairs(map.rects) do
    if x >= r.x and x < r.x + r.w then
      return r.stops[1 + math.floor((x - r.x) * #r.stops / r.w)]
    end
  end
end

return M
