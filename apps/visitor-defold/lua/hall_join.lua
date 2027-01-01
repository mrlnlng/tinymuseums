-- The hall's rooms side by side and cross-faded: which rooms fill which part of the screen, and the way between where
-- a thing stands in the world and where it is seen. Rooms stand apart in the world; nothing in it moves. No Defold calls.
local Plan = require "lua.hall_plan"
local Data = require "lua.hall_plan_data"
local M = {}

local CURVE = 0.39 -- lua/hall_shell.lua arch: how high its curve is, in its widths

local UP = Plan.UPSTAIRS
local caches = setmetatable({}, { __mode = "k" })

-- Per floor (1, 2), the room beyond a room's left and right end; and the ways between rooms by id.
local function cache(plan)
  local c = caches[plan]
  if c then return c end
  c = { left = { {}, {} }, right = { {}, {} }, portals = {} }
  for _, j in ipairs(plan.joins) do
    local floor = j.y > 0 and 2 or 1
    c.right[floor][j.left], c.left[floor][j.right] = plan.by_id[j.right], plan.by_id[j.left]
  end
  for _, p in ipairs(plan.portals) do c.portals[p.id] = p end
  caches[plan] = c
  return c
end

-- Which floor of this room a height is on: only the great hall has two.
function M.floor(room, y)
  if room.balcony then return y >= UP / 2 and 2 or 1 end
  return room.y0 > 0 and 2 or 1
end

-- The ends of the floor a room is part of, all its joined rooms laid end to end, measured in that room's own x.
function M.span(plan, room, floor)
  local c, x0, x1 = cache(plan), room.x0, room.x1
  local r = c.left[floor][room.id]
  while r do x0, r = x0 - (r.x1 - r.x0), c.left[floor][r.id] end
  r = c.right[floor][room.id]
  while r do x1, r = x1 + r.x1 - r.x0, c.right[floor][r.id] end
  return x0, x1
end

-- How much of the upper room shows this far up a stair (0..1).
function M.climb(k) return math.max(0, math.min(1, (k - 0.1) / 0.6)) end

-- Going through an arch the view goes with the visitor: the front room grows out of sight round the arch, and the back one,
-- seen small through it, comes up to its own size. Walking out again is the same backwards. `q`: 0 in front, 1 in the back.
-- Returns both zooms { s, tx, ty } (a place at x is drawn at x * s + tx), the opening as it is drawn, and how large the
-- visitor is: a little smaller while they are ahead of the view.
local FOOT, BEYOND, FAR = Data.back * Plan.U, 30 * Plan.U, 0.5
function M.doorway(cam, x, y, w, h, q)
  local e = q * q * (3 - 2 * q)
  local foot = y + FOOT
  local mid, top = foot + 0.42 * (y + h - foot), y + h
  -- The curve has passed every corner of the view at the end.
  local most = 1.5 * math.max(cam.w / w, cam.h / 2 / (mid - foot), cam.h / 2 / (top - mid))
  local s = most ^ e
  local front = { s, x + (cam.x - x) * e - x * s, mid + (cam.y - mid) * e - mid * s }
  local low = math.max(foot * s + front[3], cam.y - cam.h) -- below the view it does not matter how far
  local stands = foot + (low + BEYOND - foot) * (1 - e)
  local opens = top * s + front[3]
  -- Never so small that the dark over its cornice shows.
  local b = math.max(FAR ^ (1 - e), (math.min(opens, cam.y + cam.h / 2) - stands) / (Plan.WALL - FOOT))
  local back = { b, x - x * b, stands - foot * b }
  return front, back, { x = x * s + front[2], foot = foot * s + front[3], top = opens, half = w / 2 * s, curve = CURVE * w * s,
    alpha = math.min(1, q / 0.14), past = e }, 1 - 0.14 * math.sin(math.pi * q)
end

-- The part of the world a zoomed picture shows.
local function within(cam, z) return { x = (cam.x - z[2]) / z[1], y = (cam.y - z[3]) / z[1], w = cam.w / z[1], h = cam.h / z[1] } end

-- One floor's rooms across the whole view, from `room` seen shifted by `dx`. Neighbours share the very same edge.
local function group(c, out, cam, room, dx, floor, alpha, over, zoom)
  if zoom then cam = within(cam, zoom) end
  local x0, x1 = cam.x - cam.w / 2, cam.x + cam.w / 2
  local left, right = c.left[floor], c.right[floor]
  local function add(r, at, from, to)
    out[#out + 1] = { room = r.id, dx = at, dy = 0, x0 = math.max(x0, from or x0), x1 = math.min(x1, to or x1), alpha = alpha, over = over, zoom = zoom }
  end
  local from, to = left[room.id] and room.x0 + dx, right[room.id] and room.x1 + dx
  add(room, dx, from, to)
  local r, edge = left[room.id], from
  while r and edge > x0 do
    local at = edge - r.x1
    local next_edge = left[r.id] and r.x0 + at
    add(r, at, next_edge, edge)
    r, edge = left[r.id], next_edge
  end
  r, edge = right[room.id], to
  while r and edge < x1 do
    local at = edge - r.x0
    local next_edge = right[r.id] and r.x1 + at
    add(r, at, edge, next_edge)
    r, edge = right[r.id], next_edge
  end
end

-- What is on screen: the visitor's own room first, then the rooms beside it, then the picture fading in or out over them.
-- Going through an arch the front room comes first, whichever one the visitor is in.
-- With `still` (reduced motion) a way through an arch is a fade. `door` of the list: the opening of one that is not.
function M.strips(plan, cam, visitor, crossing, still)
  local c, out, room = cache(plan), {}, plan.room_at(visitor.x)
  if not room then return out end
  local from = crossing and c.portals[crossing.from]
  local to = from and c.portals[crossing.to]
  if to and (room.id == from.room or room.id == to.room) then
    local k = crossing.k
    if from.kind ~= "stair" and not still then
      local arch, runner, q = from, to, k
      if from.kind == "runner" then arch, runner, q = to, from, 1 - k end
      local x = room.id == arch.room and arch.x or runner.x -- where both are seen
      local front, back, door, size = M.doorway(cam, x, arch.y, arch.w, arch.h, q)
      door.visitor = { size, x - x * size, arch.y * (1 - size) }
      local there = plan.by_id[runner.room]
      local outer = plan.by_id[arch.room]
      group(c, out, cam, outer, x - arch.x, M.floor(outer, arch.y), 1, false, front)
      -- From half way on the back room is the one that counts (lua/hall_level.lua live).
      group(c, out, cam, there, x - runner.x, M.floor(there, runner.y), q >= 0.5 and 1 or 0.4, true, back)
      out.door = door
      return out
    end
    local share = from.kind == "stair" and (from.side == "up" and M.climb(k) or 1 - M.climb(1 - k)) or k * k * (3 - 2 * k)
    local here, there = from, to
    if room.id == to.room then here, there, share = to, from, 1 - share end
    group(c, out, cam, room, 0, M.floor(room, here.y), 1, false)
    if share > 0 then
      local other = plan.by_id[there.room]
      group(c, out, cam, other, here.x - there.x, M.floor(other, there.y), share, true)
    end
    return out
  end
  -- On the great hall's own stair the room beside it is the foyer below and the Fun Zone above: they fade by height.
  local up = room.balcony and M.climb(visitor.y / UP) or 0
  if up > 0 and up < 1 then
    group(c, out, cam, room, 0, 1, 1, false)
    -- Alone in view, the great hall looks the same either way.
    if #out > 1 then group(c, out, cam, room, 0, 2, up, true) end
  else
    group(c, out, cam, room, 0, M.floor(room, visitor.y), 1, false)
  end
  return out
end

-- Where a place in the world is seen, in the main camera's coordinates, and through which strip; nil when its room is
-- not shown. A room in both pictures is seen in the stronger one.
function M.seen(strips, plan, x, y)
  local room = plan.room_at(x)
  local best
  for _, s in ipairs(room and strips or {}) do
    if s.room == room.id and (not best or s.over and s.alpha >= 0.5) then best = s end
  end
  if best then return x + best.dx, y, best end
end

-- What place in the world is seen at a point of the view; nil in the dark past the building.
function M.world(strips, plan, sx, sy)
  local best
  for _, s in ipairs(strips) do
    if sx >= s.x0 and sx <= s.x1 and (not s.over and not best or s.over and s.alpha >= 0.5) then best = s end
  end
  if not best then return nil end
  local room, x = plan.by_id[best.room], sx - best.dx
  if x < room.x0 or x > room.x1 then return nil end
  return x, sy, best
end

function M.shows(strips, room_id)
  for _, s in ipairs(strips) do if s.room == room_id then return true end end
  return false
end

return M
