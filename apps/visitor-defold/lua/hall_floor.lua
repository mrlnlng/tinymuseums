-- Walking on a plan's surfaces (lua/hall_plan.lua), in world units. A room has a level floor (the great hall two) and at
-- most one stair, or half of one it shares with another room. The floor runs straight on through side doorways and up
-- those shared stairs; arches and their runners are steps from one room into another. No Defold calls.
local Plan = require "lua.hall_plan"
local M = {}

local U, UP = Plan.U, Plan.UPSTAIRS
local abs, min, max, sqrt = math.abs, math.min, math.max, math.sqrt
local ON = 0.02          -- feet this near a surface are on it
local STEP = 450 * U     -- an arch counts for as much as this much walking: a second and a half
local BOARDS = 48 * U    -- how far the boards of a floor reach down from where feet stand
local RAIL = 77 * U      -- how high the balcony's rail stands
M.BACK, M.FRONT = 48 * U, 7 * U -- how far back and forward a visitor may stand

-- What nobody stands behind: half its width as a share of its height. Plants and statues are passed behind.
local BLOCKS = { ["christmas-tree"] = 0.37, ["help-center"] = 0.38, signpost = 0.52, ["gift-left"] = 0.54, ["gift-right"] = 0.54,
  ["booth-stage"] = 0.53, ["booth-table"] = 0.62, ["cafe-front"] = 1.07, ["guestboard-sit-area"] = 0.89, ["sothebys-desk"] = 0.35,
  ["gift-shop"] = 0.67 }
local CLEAR = 60 * U     -- how gradually a visitor comes forward to pass in front of one

local caches = setmetatable({}, { __mode = "k" })

-- How far the walk is between two places of one room, each a level (or the stair, and how far up it) and an x.
local function inside(room, flat, x, along, to_flat, to_x, to_along)
  if flat and flat == to_flat then return abs(x - to_x) end
  local st = room.stair
  if not st then return math.huge end
  local far = 0
  if flat then along = flat == st.low and 0 or st.long; far = abs(x - (flat == st.low and st.x0 or st.x1)) end
  if to_flat then to_along = to_flat == st.low and 0 or st.long; far = far + abs(to_x - (to_flat == st.low and st.x0 or st.x1)) end
  return far + abs(along - to_along)
end

local function snap(c, plan, x, y)
  local r = plan.room_at(x)
  if not r then
    local least = math.huge
    for _, room in ipairs(plan.rooms) do
      local d = max(room.x0 - x, x - room.x1)
      if d < least then r, least = room, d end
    end
    if not r then return x, y, math.huge end
  end
  local room = c.rooms[r.id]
  local bx, by, least, flat, along = x, y, math.huge, nil, nil
  for i = 1, #room.flats do
    local f = room.flats[i]
    local px = max(f.x0, min(f.x1, x))
    local d = (px - x) ^ 2 + (f.y0 - y) ^ 2
    if d < least then bx, by, least, flat = px, f.y0, d, f end
  end
  local s = room.stair
  if s then
    local dx, dy = s.x1 - s.x0, s.y1 - s.y0
    local t = max(0, min(1, ((x - s.x0) * dx + (y - s.y0) * dy) / (s.long * s.long)))
    local px, py = s.x0 + dx * t, s.y0 + dy * t
    local d = (px - x) ^ 2 + (py - y) ^ 2
    -- Where the two meet it is the level one.
    if d < least - 1e-14 then bx, by, least, flat, along = px, py, d, nil, s.long * t end
  end
  return bx, by, sqrt(least), room, flat, along
end

local function build(plan)
  local c = { rooms = {}, ways = {}, by_id = {}, far = {}, next = {} }
  for _, r in ipairs(plan.rooms) do c.rooms[r.id] = { flats = {}, ways = {}, blocks = {} } end
  for _, s in ipairs(plan.surfaces) do
    local room = c.rooms[s.room]
    if s.stair then
      room.stair = { x0 = s.x0, y0 = s.y0, x1 = s.x1, y1 = s.y1, long = sqrt((s.x1 - s.x0) ^ 2 + (s.y1 - s.y0) ^ 2), half = plan.stairs[s.stair].half }
    else
      room.flats[#room.flats + 1] = { x0 = s.x0, x1 = s.x1, y0 = s.y0 }
    end
  end
  for _, room in pairs(c.rooms) do
    local st = room.stair
    for _, f in ipairs(st and room.flats or {}) do
      if f.y0 == st.y0 then st.low = f elseif f.y0 == st.y1 then st.high = f end
    end
  end
  for _, r in ipairs(plan.rooms) do
    for _, st in ipairs(plan.stairs) do
      if st.room == r.id then table.insert(c.rooms[r.id].blocks, { x = st.x, y = 0, half = st.half - CLEAR }) end
    end
  end
  for _, s in ipairs(plan.stands) do
    if BLOCKS[s.sprite] then table.insert(c.rooms[s.room].blocks, { x = s.x, y = plan.by_id[s.room].y0, half = s.h * BLOCKS[s.sprite] }) end
  end
  for i, p in ipairs(plan.portals) do
    local x, _, _, room, flat, along = snap(c, plan, p.x, p.y)
    local way = { n = i, p = p, x = p.x, y = p.y, room = room, flat = flat, along = along, cost = (p.kind == "arch" or p.kind == "runner") and STEP or 0 }
    c.ways[i], c.by_id[p.id] = way, way
    room.ways[#room.ways + 1] = way
    if p.kind == "side" then flat[p.side] = way elseif p.kind == "stair" then room.stair.way = way end
  end
  for _, w in ipairs(c.ways) do w.out = c.by_id[w.p.to] end
  -- Every way's distance to every other, and the first step there: a walk is then looked up, not searched for.
  local n, far, nxt = #c.ways, c.far, c.next
  for i, a in ipairs(c.ways) do
    far[i], nxt[i] = {}, {}
    for j, b in ipairs(c.ways) do
      far[i][j] = i == j and 0 or a.room == b.room and inside(a.room, a.flat, a.x, a.along, b.flat, b.x, b.along) or math.huge
      nxt[i][j] = j
    end
    if a.cost < far[i][a.out.n] then far[i][a.out.n] = a.cost end
  end
  for k = 1, n do for i = 1, n do for j = 1, n do
    local d = far[i][k] + far[k][j]
    if d < far[i][j] - 1e-9 then far[i][j], nxt[i][j] = d, nxt[i][k] end
  end end end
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

-- The way out at a room's end that the floor runs on through, from the place `x, y` in one room to the room it is in now.
function M.beyond(plan, from, to)
  for _, w in ipairs(cache(plan).rooms[from].ways) do
    if w.cost == 0 and w.out.p.room == to then return w.p, w.out.p end
  end
end

-- How far back someone may stand here: in front of a desk, a sofa or the foot of a stair, not at all.
function M.back(plan, x, y)
  local room = plan.room_at(x)
  local most = M.BACK
  for _, b in ipairs(room and cache(plan).rooms[room.id].blocks or {}) do
    if abs(b.y - y) < ON then most = min(most, M.BACK * max(0, (abs(x - b.x) - b.half) / CLEAR)) end
  end
  return most
end

-- Does this push take the stair from here? Only a clear one along it does: up near its foot, down near its top.
-- Returns the x of that end, and how far off its reach still is.
local function to_stair(st, flat, x, dir_x, dir_y)
  if not st or abs(dir_y) <= abs(dir_x) then return nil end
  local at = flat == st.low and dir_y > 0 and st.x0 or flat == st.high and dir_y < 0 and st.x1
  if not at then return nil end
  local off = abs(at - x) - st.half
  return at, off > 1e-9 and off or 0
end

function M.takes_stair(plan, x, y, dir_x, dir_y)
  local _, _, _, room, flat = snap(cache(plan), plan, x, y)
  if not flat then return room ~= nil end
  local _, off = to_stair(room.stair, flat, x, dir_x, dir_y)
  return off == 0
end

-- Walk `distance` the way of dir_x, dir_y (y up) along the surfaces, on through side doorways and up shared stairs.
-- Returns x, y and how far it went.
function M.advance(plan, x, y, dir_x, dir_y, distance)
  local _, room, flat, along
  x, y, _, room, flat, along = snap(cache(plan), plan, x, y)
  local rest, gone = distance, 0
  local len = sqrt(dir_x * dir_x + dir_y * dir_y)
  if len == 0 or not room then return x, y, 0 end
  local level = abs(dir_x) / len
  while rest > 0 do
    local st = room.stair
    if not flat then
      if abs(dir_y) * 2 <= abs(dir_x) then break end
      local up = dir_y > 0
      local go = min(rest, up and st.long - along or along)
      rest, gone, along = rest - go, gone + go, along + (up and go or -go)
      if along <= 0 or along >= st.long then
        local on = along <= 0 and st.low or along > 0 and st.high
        if on then flat, x, y = on, along <= 0 and st.x0 or st.x1, on.y0
        elseif rest <= 0 or (along <= 0) == up then break
        else room = st.way.out.room; along = up and 0 or room.stair.long end
      end
    else
      local foot, off = to_stair(st, flat, x, dir_x, dir_y)
      if off == 0 then
        local go = min(rest, abs(foot - x))
        x, rest, gone = go < rest and foot or x + (foot > x and go or -go), rest - go, gone + go
        if rest > 0 then along, flat = flat == st.low and 0 or st.long, nil end
      else
        if level < 1e-6 then break end
        local go = min(rest * level, dir_x > 0 and flat.x1 - x or x - flat.x0)
        if foot and (foot - x) * dir_x > 0 then go = min(go, off) end
        x, rest, gone = x + (dir_x > 0 and go or -go), rest - go / level, gone + go
        if rest <= 1e-9 then break end
        if x == flat.x0 or x == flat.x1 or not foot then
          local way = flat[dir_x > 0 and "right" or "left"]
          if not way then break end
          room, flat, x = way.out.room, way.out.flat, way.out.x
        end
      end
    end
  end
  if not flat then
    local st = room.stair
    local t = along / st.long
    x, y = st.x0 + (st.x1 - st.x0) * t, st.y0 + (st.y1 - st.y0) * t
  end
  return x, y, gone
end

-- The shortest walk: its length, and the first and last ways between rooms it takes (none within one room).
local function walk(c, plan, x, y, gx, gy)
  local ax, _, off, room, flat, along = snap(c, plan, x, y)
  local bx, _, goal_off, goal, goal_flat, goal_along = snap(c, plan, gx, gy)
  if not room or not goal or not (off <= ON and goal_off <= ON) then return nil end
  local best, first, last = math.huge, nil, nil
  if room == goal then best = inside(room, flat, ax, along, goal_flat, bx, goal_along) end
  for i = 1, #room.ways do
    local a = room.ways[i]
    local before = inside(room, flat, ax, along, a.flat, a.x, a.along) + a.cost
    if before < best then
      for j = 1, #goal.ways do
        local b = goal.ways[j]
        local d = before + c.far[a.out.n][b.n] + inside(goal, b.flat, b.x, b.along, goal_flat, bx, goal_along)
        if d < best - 1e-9 then best, first, last = d, a, b end
      end
    end
  end
  if best == math.huge then return nil end
  return best, first, last
end

-- How far the walk is between two places, an arch counting as a second and a half of walking; nil when there is none.
function M.reach(plan, x, y, gx, gy) return (walk(cache(plan), plan, x, y, gx, gy)) end

-- Adds the straight legs of a walk inside one room, the goal last.
local function add_legs(c, plan, legs, x, y, gx, gy, portal)
  local _, _, _, room, flat = snap(c, plan, x, y)
  local _, _, _, _, goal_flat = snap(c, plan, gx, gy)
  local function to(px, py)
    if abs(px - x) + abs(py - y) > 1e-9 and abs(px - gx) + abs(py - gy) > 1e-9 then legs[#legs + 1] = { x = px, y = py } end
  end
  if flat ~= goal_flat then
    local st = room.stair
    if flat then to(flat == st.low and st.x0 or st.x1, flat.y0) end
    if goal_flat then to(goal_flat == st.low and st.x0 or st.x1, goal_flat.y0) end
  end
  legs[#legs + 1] = { x = gx, y = gy, portal = portal }
end

-- The shortest way from x, y to gx, gy as the points to go straight to in turn, the goal last. After one with a
-- `portal` the walker is at that portal's partner's `arrive`. {} when there is none or an end is off the surfaces.
function M.path(plan, x, y, gx, gy)
  local c = cache(plan)
  local length, first, last = walk(c, plan, x, y, gx, gy)
  if not length then return {} end
  x, y = M.nearest(plan, x, y)
  gx, gy = M.nearest(plan, gx, gy)
  local legs = {}
  local function through(w)
    add_legs(c, plan, legs, x, y, w.x, w.y, w.p.id)
    x, y = w.out.x, w.out.y
  end
  if first then
    through(first)
    local at = first.out
    while at ~= last do
      local to = c.ways[c.next[at.n][last.n]]
      if to == at.out then through(at) end
      at = to
    end
  end
  add_legs(c, plan, legs, x, y, gx, gy)
  return legs
end

-- Where a tap at world point x, y in this room (its id) sends a visitor who stands at height `from`: to a step of its
-- stair or the end it is near, up to the balcony for its boards and what is above its rail, otherwise along the floor.
function M.tap(plan, room, x, y, from)
  for _, s in ipairs(plan.stairs) do
    local lower = s.room == room
    if (lower or s.to == room) and y > 0 and y < UP then
      local t = y / UP
      local foot, top = s.x, s.top_x - s.shift
      local on = foot + (top - foot) * t
      if abs(x - (lower and 0 or s.shift) - on) <= s.half then
        if t < 0.1 then return s.x, 0 elseif t > 0.9 then return s.top_x, UP end
        return s.room ~= s.to and t > 0.5 and on + s.shift or on, y
      end
    end
  end
  local flats = cache(plan).rooms[room].flats
  local f = flats[1]
  if flats[2] and y >= UP + ((from or 0) >= UP / 2 and -BOARDS or RAIL) then f = flats[2] end
  return max(f.x0, min(f.x1, x)), f.y0
end

return M
