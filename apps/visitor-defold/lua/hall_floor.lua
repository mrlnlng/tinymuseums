-- Walking on a plan's surfaces (lua/hall_plan.lua), in world units. A room has one level floor, and may have one stair
-- up from somewhere along it to the end of a deck. No Defold calls.
local Plan = require "lua.hall_plan"
local M = {}

local U = Plan.U
local abs, min, max, sqrt = math.abs, math.min, math.max, math.sqrt
local ON = 0.02         -- feet this near a surface are on it
local GRAB = 90 * U     -- up or down alone finds a stair's end from this far along the floor
local DELIBERATE = 0.38 -- a stick this much more sideways than up walks past the stair
local BOARD, STEP = 37 * U, 30 * U -- how far below and above a step's walking line a tap is still on it

local caches = setmetatable({}, { __mode = "k" })

-- Per room: its level surfaces, and its stair as one line `length` long, going up to the `side`.
local function build(plan)
  local c = { rooms = {}, portals = {} }
  for _, r in ipairs(plan.rooms) do c.rooms[r.id] = { room = r, flats = {}, portals = {} } end
  for _, s in ipairs(plan.surfaces) do
    local room = c.rooms[s.room]
    if s.stair then
      local stair = room.stair or { room = room, length = 0 }
      room.stair = stair
      s = { x0 = s.x0, y0 = s.y0, x1 = s.x1, y1 = s.y1, from = stair.length, long = sqrt((s.x1 - s.x0) ^ 2 + (s.y1 - s.y0) ^ 2) }
      stair[#stair + 1], stair.length = s, stair.length + s.long
    else
      room.flats[#room.flats + 1] = s
    end
  end
  for _, room in pairs(c.rooms) do
    local st = room.stair
    if st then
      st.foot_x, st.top_x = st[1].x0, st[#st].x1
      st.floor, st.deck = room.flats[1], room.flats[2]
    end
  end
  for i, p in ipairs(plan.portals) do
    c.portals[p.id] = p
    p = { id = p.id, x = p.x, y = p.y, to = p.to, n = i }
    c.portals[i] = p
    table.insert(c.rooms[plan.portals[i].room].portals, p)
  end
  return c
end

local function cache(plan)
  local c = caches[plan]
  if not c then
    c = build(plan)
    caches[plan] = c
  end
  return c
end

-- The room a point is in, or the one whose floor is nearest.
local function room_of(c, plan, x)
  local best, least = nil, math.huge
  local r = plan.room_at(x, 0)
  if r then return c.rooms[r.id] end
  for _, room in ipairs(plan.rooms) do
    local d = max(room.x0 - x, x - room.x1)
    if d < least then best, least = room, d end
  end
  return best and c.rooms[best.id]
end

local function stair_point(st, along)
  for i = 1, #st do
    local s = st[i]
    if along <= s.from + s.long or i == #st then
      local t = min(1, (along - s.from) / s.long)
      return s.x0 + (s.x1 - s.x0) * t, s.y0 + (s.y1 - s.y0) * t
    end
  end
end

-- The nearest place to walk in the point's room: x, y, how far off, and where that is: a level surface, or the stair
-- and how far up it. Where the two meet it is the level one.
local function snap(c, plan, x, y)
  local room = room_of(c, plan, x)
  if not room then return x, y, math.huge end
  local bx, by, least, flat, stair, along = x, y, math.huge, nil, nil, nil
  for i = 1, #room.flats do
    local f = room.flats[i]
    local px = max(f.x0, min(f.x1, x))
    local d = (px - x) ^ 2 + (f.y0 - y) ^ 2
    if d < least then bx, by, least, flat = px, f.y0, d, f end
  end
  local st = room.stair
  for i = 1, st and #st or 0 do
    local s = st[i]
    local dx, dy = s.x1 - s.x0, s.y1 - s.y0
    local t = max(0, min(1, ((x - s.x0) * dx + (y - s.y0) * dy) / (s.long * s.long)))
    local px, py = s.x0 + dx * t, s.y0 + dy * t
    local d = (px - x) ^ 2 + (py - y) ^ 2
    if d < least - 1e-14 then bx, by, least, flat, stair, along = px, py, d, nil, st, s.from + s.long * t end
  end
  return bx, by, sqrt(least), flat, stair, along
end

function M.nearest(plan, x, y)
  local nx, ny = snap(cache(plan), plan, x, y)
  return nx, ny
end

-- Is this point on a surface, or within `slack` of one?
function M.contains(plan, x, y, slack)
  if x ~= x or y ~= y then return false end
  local _, _, off = snap(cache(plan), plan, x, y)
  return off <= max(slack or 0, ON)
end

-- Which way along a stair a direction leads: up (1), down (-1) or neither. Up and down outweigh left and right.
local function climb(st, dir_x, dir_y)
  local along = (st.top_x > st.foot_x and dir_x or -dir_x) + dir_y
  if abs(along) < 1e-6 then along = dir_y end
  return along > 1e-6 and 1 or along < -1e-6 and -1 or 0
end

-- Does this direction mean to take the stair from its foot (way 1) or its top (way -1), from the level at x?
-- Returns how far off that end is.
local function to_stair(st, way, x, dir_x, dir_y)
  local off = (way == 1 and st.foot_x or st.top_x) - x
  if dir_x == 0 then return dir_y * way > 0 and abs(off) <= GRAB and off or nil end
  if off * dir_x < 0 then return nil end
  if dir_y * way > DELIBERATE * abs(dir_x) and climb(st, dir_x, dir_y) == way
    and dir_x * way * (st.top_x - st.foot_x) >= 0 then return off end
  return nil
end

-- Walk `distance` the way of dir_x, dir_y (y up) along connected surfaces. Returns x, y and how far it went.
function M.advance(plan, x, y, dir_x, dir_y, distance)
  local nx, ny, _, flat, st, along = snap(cache(plan), plan, x, y)
  local rest = distance
  x, y = nx, ny
  if abs(dir_x) < 1e-6 then dir_x = 0 end
  while rest > 0 do
    if st then
      local way = climb(st, dir_x, dir_y)
      if way == 0 then break end
      local go = min(rest, way == 1 and st.length - along or along)
      along, rest = along + way * go, rest - go
      if rest <= 0 and along > 0 and along < st.length then break end
      if way == 1 then flat, x = st.deck, st.top_x else flat, x = st.floor, st.foot_x end
      y, st = flat.y0, nil
    else
      local stair = cache(plan).rooms[flat.room].stair
      local off, way
      if stair then
        way = flat == stair.floor and 1 or -1
        off = to_stair(stair, way, x, dir_x, dir_y)
      end
      if off and abs(off) <= rest then
        rest, st, along = rest - abs(off), stair, way == 1 and 0 or stair.length
        if rest <= 0 then x, st = x + off, nil end
      elseif off and dir_x == 0 then
        x, rest = x + (off > 0 and rest or -rest), 0
      elseif dir_x == 0 then break
      else
        local go = min(rest, dir_x > 0 and flat.x1 - x or x - flat.x0)
        x, rest = x + (dir_x > 0 and go or -go), rest - go
        if rest <= 0 then break end
        -- The end of a deck is the top of its stair: walking on goes down it.
        if not (stair and flat == stair.deck and abs(x - stair.top_x) < 1e-6 and climb(stair, dir_x, dir_y) == -1) then break end
        x, st, along = stair.top_x, stair, stair.length
      end
    end
  end
  if st then x, y = stair_point(st, along) end
  return x, y, distance - rest
end

-- Where a place is for measuring a walk in its room: how far up the stair's line, and how far from that line along the
-- floor or the deck. Without a stair in the room only the second counts.
local function measure(c, plan, x, y)
  local px, _, off, flat, stair, along = snap(c, plan, x, y)
  if off > ON then return nil end
  if stair then return stair.room, nil, px, along, 0 end
  local room = c.rooms[flat.room]
  local st = room.stair
  if not st then return room, flat, px, 0, 0 end
  if flat == st.floor then return room, flat, px, 0, abs(px - st.foot_x) end
  return room, flat, px, st.length, abs(px - st.top_x)
end

local function walk(c, plan, x, y, gx, gy)
  local room, flat, ax, along, beside = measure(c, plan, x, y)
  local goal, goal_flat, bx, goal_along, goal_beside = measure(c, plan, gx, gy)
  if not room or room ~= goal then return nil end
  if flat and flat == goal_flat then return abs(ax - bx) end
  return beside + abs(along - goal_along) + goal_beside
end

-- How far the walk is between two places of one room; nil when only a portal joins them.
function M.reach(plan, x, y, gx, gy) return walk(cache(plan), plan, x, y, gx, gy) end

-- Adds the straight legs of a walk inside one room, the goal last.
local function add_legs(c, plan, legs, x, y, gx, gy, portal)
  local room, flat, _, along = measure(c, plan, x, y)
  local _, goal_flat, _, goal_along = measure(c, plan, gx, gy)
  local st = room.stair
  if st and (not flat or flat ~= goal_flat) then
    local up = goal_along > along
    for i = 0, #st do
      local k = up and i or #st - i
      local at = k == 0 and 0 or st[k].from + st[k].long
      local px, py = st[1].x0, st[1].y0
      if k > 0 then px, py = st[k].x1, st[k].y1 end
      -- Both ends count when the walk goes on along the floor or the deck.
      local first, last = min(along, goal_along), max(along, goal_along)
      if at >= first - 1e-9 and at <= last + 1e-9 and abs(px - x) + abs(py - y) > 1e-9 and abs(px - gx) + abs(py - gy) > 1e-9 then
        legs[#legs + 1] = { x = px, y = py }
      end
    end
  end
  legs[#legs + 1] = { x = gx, y = gy, portal = portal }
end

-- The shortest way from x, y to gx, gy as the points to go straight to in turn, the goal last. After one with a
-- `portal` the walker is at that portal's partner's `arrive`. {} when there is none or an end is off the surfaces.
function M.path(plan, x, y, gx, gy)
  local c = cache(plan)
  local room, goal = measure(c, plan, x, y), measure(c, plan, gx, gy)
  if not room or not goal then return {} end
  x, y = M.nearest(plan, x, y)
  gx, gy = M.nearest(plan, gx, gy)
  local best, last = walk(c, plan, x, y, gx, gy) or math.huge, nil
  local cost, from, done = {}, {}, {}
  for _, p in ipairs(room.portals) do cost[p.n] = walk(c, plan, x, y, p.x, p.y) end
  while true do
    local n, least = nil, best
    for i = 1, #c.portals do
      if cost[i] and not done[i] and cost[i] < least then n, least = i, cost[i] end
    end
    if not n then break end
    done[n] = true
    local out = c.portals[c.portals[n].to]
    local at, there = out.arrive, c.rooms[out.room]
    if there == goal then
      local d = least + (walk(c, plan, at.x, at.y, gx, gy) or math.huge)
      if d < best then best, last = d, n end
    end
    for _, p in ipairs(there.portals) do
      local d = least + walk(c, plan, at.x, at.y, p.x, p.y)
      if not cost[p.n] or d < cost[p.n] then cost[p.n], from[p.n] = d, n end
    end
  end
  if best == math.huge then return {} end
  local way, legs = {}, {}
  while last do
    table.insert(way, 1, c.portals[last])
    last = from[last]
  end
  for _, p in ipairs(way) do
    add_legs(c, plan, legs, x, y, p.x, p.y, p.id)
    local at = c.portals[p.to].arrive
    x, y = at.x, at.y
  end
  add_legs(c, plan, legs, x, y, gx, gy)
  return legs
end

-- Where a tap at world point x, y in this room (its id) sends the visitor: up on the stair or the deck only when the tap
-- is on a step or the deck itself, otherwise along the floor.
function M.tap(plan, room, x, y)
  local r = cache(plan).rooms[room]
  if y > 0 then
    for i = 1, 1 + (r.stair and #r.stair or 0) do
      local s = i == 1 and r.flats[2] or r.stair and r.stair[i - 1]
      if s and x >= s.x0 and x <= s.x1 then
        local at = s.y0 + (s.y1 - s.y0) * (x - s.x0) / (s.x1 - s.x0)
        if y >= at - BOARD and y <= at + STEP then return x, at end
      end
    end
  end
  local f = r.flats[1]
  return max(f.x0, min(f.x1, x)), f.y0
end

return M
