-- Where a visitor may stand and walk on a plan's floor (lua/hall_plan.lua), in floor units. A visitor is a square
-- reaching RADIUS each way from their feet. What depends on the plan alone is worked out once per plan. No Defold calls.
local Plan = require "lua.hall_plan"
local M = {}

local S, RADIUS = Plan.S, Plan.RADIUS
local floor, abs, min, max = math.floor, math.abs, math.min, math.max
-- Standing against a wall is free, to within TOUCH. Routes keep KEEP further off, so rounding never blocks one.
local TOUCH, KEEP = 1e-6, 1e-4
local REACH, ROOMY = RADIUS - TOUCH, RADIUS + KEEP
local STEP = RADIUS * 2 -- less than the thinnest thing a visitor could pass through
local ROW = 1000        -- tile keys: column + ROW * row; wider than any hall

local caches = setmetatable({}, { __mode = "k" })

local function inside(r, x, y) return x >= r.x0 and x <= r.x1 and y >= r.y0 and y <= r.y1 end

-- Does the straight line from a to b pass through this rect? Along its edge does not count.
local function hits(r, ax, ay, bx, by)
  local t0, t1 = 0, 1
  local dx, dy = bx - ax, by - ay
  if dx == 0 then
    if ax <= r.x0 or ax >= r.x1 then return false end
  else
    local a, b = (r.x0 - ax) / dx, (r.x1 - ax) / dx
    if a > b then a, b = b, a end
    t0, t1 = max(t0, a), min(t1, b)
  end
  if dy == 0 then
    if ay <= r.y0 or ay >= r.y1 then return false end
  else
    local a, b = (r.y0 - ay) / dy, (r.y1 - ay) / dy
    if a > b then a, b = b, a end
    t0, t1 = max(t0, a), min(t1, b)
  end
  return t1 - t0 > 1e-9
end

local function blocked(region, x, y)
  for _, b in ipairs(region.boxes) do
    if x > b.x0 and x < b.x1 and y > b.y0 and y < b.y1 then return true end
  end
  return false
end

local function open_line(region, ax, ay, bx, by)
  for _, b in ipairs(region.boxes) do
    if hits(b, ax, ay, bx, by) then return false end
  end
  return true
end

-- The feet may be anywhere in a union of rects, `regions`: each room less a margin, and one across each opening.
-- `nodes` are the points a shortest walk can turn at: the ends of openings and the corners of boxes.
local function build(plan)
  local c = { tiles = {}, boxes = {}, regions = {}, nodes = {} }
  local rects = {}
  for _, list in ipairs { plan.rooms, plan.portals } do
    for _, r in ipairs(list) do if not r.closed then rects[#rects + 1] = r end end
  end
  local solid = {}
  for i, b in ipairs(plan.boxes) do
    solid[i] = { x0 = b.x0 - ROOMY, y0 = b.y0 - ROOMY, x1 = b.x1 + ROOMY, y1 = b.y1 + ROOMY }
    for tx = floor((b.x0 - RADIUS) / S), floor((b.x1 + RADIUS) / S) do
      for ty = floor((b.y0 - RADIUS) / S), floor((b.y1 + RADIUS) / S) do
        local key = tx + ROW * ty
        c.boxes[key] = c.boxes[key] or {}
        table.insert(c.boxes[key], b)
      end
    end
  end
  local function region(x0, y0, x1, y1)
    local r = { x0 = x0, y0 = y0, x1 = x1, y1 = y1, boxes = {}, next = {}, nodes = {} }
    for _, b in ipairs(solid) do
      if b.x0 < x1 and b.x1 > x0 and b.y0 < y1 and b.y1 > y0 then r.boxes[#r.boxes + 1] = b end
    end
    c.regions[#c.regions + 1] = r
    return r
  end
  local function node(x, y, a, b)
    if not inside(a, x, y) or blocked(a, x, y) or b and blocked(b, x, y) then return end
    local n = { x = x, y = y, a, b }
    c.nodes[#c.nodes + 1] = n
    for _, r in ipairs(n) do r.nodes[#r.nodes + 1] = n end
  end

  local rooms = {}
  for i, r in ipairs(rects) do
    rooms[i] = region(r.x0 + ROOMY, r.y0 + ROOMY, r.x1 - ROOMY, r.y1 - ROOMY)
    for tx = floor(r.x0 / S + 0.5), floor(r.x1 / S + 0.5) - 1 do
      for ty = floor(r.y0 / S + 0.5), floor(r.y1 / S + 0.5) - 1 do c.tiles[tx + ROW * ty] = rooms[i] end
    end
  end
  for i, a in ipairs(rects) do
    for j, b in ipairs(rects) do
      local x0, x1, y0, y1 = max(a.x0, b.x0), min(a.x1, b.x1), max(a.y0, b.y0), min(a.y1, b.y1)
      local gap
      if a.x1 == b.x0 and y1 > y0 then
        gap = region(a.x1 - ROOMY, y0 + ROOMY, a.x1 + ROOMY, y1 - ROOMY)
        for _, y in ipairs { gap.y0, (y0 + y1) / 2, gap.y1 } do
          node(gap.x0, y, gap, rooms[i])
          node(gap.x1, y, gap, rooms[j])
        end
      elseif a.y1 == b.y0 and x1 > x0 then
        gap = region(x0 + ROOMY, a.y1 - ROOMY, x1 - ROOMY, a.y1 + ROOMY)
        for _, x in ipairs { gap.x0, (x0 + x1) / 2, gap.x1 } do
          node(x, gap.y0, gap, rooms[i])
          node(x, gap.y1, gap, rooms[j])
        end
      end
      if gap then
        gap.next = { rooms[i], rooms[j] }
        table.insert(rooms[i].next, gap)
        table.insert(rooms[j].next, gap)
      end
    end
  end
  for _, r in ipairs(c.regions) do
    for _, b in ipairs(r.boxes) do
      node(b.x0, b.y0, r) node(b.x1, b.y0, r) node(b.x0, b.y1, r) node(b.x1, b.y1, r)
    end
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

local function on_floor(c, x, y) return c.tiles[floor(x / S) + ROW * floor(y / S)] ~= nil end

local function free(c, x, y)
  if not (on_floor(c, x - REACH, y - REACH) and on_floor(c, x + REACH, y - REACH)
    and on_floor(c, x - REACH, y + REACH) and on_floor(c, x + REACH, y + REACH)) then return false end
  local near = c.boxes[floor(x / S) + ROW * floor(y / S)]
  if near then
    for i = 1, #near do
      local b = near[i]
      if x + REACH > b.x0 and x - REACH < b.x1 and y + REACH > b.y0 and y - REACH < b.y1 then return false end
    end
  end
  return true
end

-- Is this point on the floor, or within `slack` of it (sideways and in depth each)?
function M.contains(plan, x, y, slack)
  local b, c = plan.bounds, cache(plan)
  slack = slack or 0
  if not (x >= b.x0 - slack and x <= b.x1 + slack and y >= b.y0 - slack and y <= b.y1 + slack) then return false end
  for tx = floor((x - slack) / S), floor((x + slack) / S) do
    for ty = floor((y - slack) / S), floor((y + slack) / S) do
      if c.tiles[tx + ROW * ty] then return true end
    end
  end
  return false
end

-- May a visitor stand here?
function M.free(plan, x, y) return free(cache(plan), x, y) end

-- The nearest point routes may use.
local function snap(c, x, y)
  local best, bx, by = math.huge, x, y
  local function try(r, px, py)
    local d = (px - x) ^ 2 + (py - y) ^ 2
    if d < best and not blocked(r, px, py) then best, bx, by = d, px, py end
  end
  for _, r in ipairs(c.regions) do try(r, max(r.x0, min(r.x1, x)), max(r.y0, min(r.y1, y))) end
  if best == 0 then return bx, by end
  -- Inside a box: beside it, level with the point or with the edge of the next box.
  for _, r in ipairs(c.regions) do
    local qx, qy = max(r.x0, min(r.x1, x)), max(r.y0, min(r.y1, y))
    if (qx - x) ^ 2 + (qy - y) ^ 2 < best and blocked(r, qx, qy) then
      local xs, ys = { qx }, { qy }
      for _, b in ipairs(r.boxes) do
        if b.x0 >= r.x0 then xs[#xs + 1] = b.x0 end
        if b.x1 <= r.x1 then xs[#xs + 1] = b.x1 end
        if b.y0 >= r.y0 then ys[#ys + 1] = b.y0 end
        if b.y1 <= r.y1 then ys[#ys + 1] = b.y1 end
      end
      for _, px in ipairs(xs) do for _, py in ipairs(ys) do try(r, px, py) end end
    end
  end
  return bx, by
end

function M.nearest(plan, x, y)
  local c = cache(plan)
  if free(c, x, y) then return x, y end
  return snap(c, x, y)
end

-- How far from x, y a visitor gets on the way dx, dy (one of them 0): 0 to 1.
local function reach(c, x, y, dx, dy)
  if free(c, x + dx, y + dy) then return 1 end
  local lo, hi = 0, 1
  for _ = 1, 20 do
    local t = (lo + hi) / 2
    if free(c, x + dx * t, y + dy * t) then lo = t else hi = t end
  end
  return lo
end

-- Move toward nx, ny, sliding along whatever is in the way.
function M.slide(plan, x, y, nx, ny)
  local c = cache(plan)
  if not free(c, x, y) then x, y = snap(c, x, y) end
  local dx, dy = nx - x, ny - y
  local n = math.ceil(max(abs(dx), abs(dy)) / STEP)
  dx, dy = dx / n, dy / n
  for _ = 1, n do
    if dx ~= 0 then x = x + dx * reach(c, x, y, dx, 0) end
    if dy ~= 0 then y = y + dy * reach(c, x, y, 0, dy) end
  end
  return x, y
end

-- The regions a point stands in.
local function regions_at(c, x, y)
  local out, home = {}, c.tiles[floor(x / S) + ROW * floor(y / S)]
  if not home then return out end
  if inside(home, x, y) then out[1] = home end
  for _, r in ipairs(home.next) do if inside(r, x, y) then out[#out + 1] = r end end
  return out
end

-- How much of the line from a to b is done when it leaves this region.
local function exit_at(r, ax, ay, dx, dy)
  local t = math.huge
  if dx ~= 0 then t = ((dx > 0 and r.x1 or r.x0) - ax) / dx end
  if dy ~= 0 then t = min(t, ((dy > 0 and r.y1 or r.y0) - ay) / dy) end
  return t
end

-- Is the straight walk from a to b clear? Goes from region to region along it.
local function sees(c, ax, ay, bx, by)
  local dx, dy = bx - ax, by - ay
  local options, t = regions_at(c, ax, ay), 0
  while true do
    local go, far = nil, t
    local px, py = ax + dx * t, ay + dy * t
    for _, r in ipairs(options) do
      if px > r.x0 - 1e-7 and px < r.x1 + 1e-7 and py > r.y0 - 1e-7 and py < r.y1 + 1e-7 then
        local e = exit_at(r, ax, ay, dx, dy)
        if e > far + 1e-9 then go, far = r, e end
      end
    end
    if not go or not open_line(go, ax, ay, bx, by) then return false end
    if far >= 1 - 1e-9 then return true end
    options, t = go.next, far
  end
end

local function distance(ax, ay, bx, by) return math.sqrt((ax - bx) ^ 2 + (ay - by) ^ 2) end

-- The nodes a straight walk away from this one, in its own regions; worked out when first needed.
local function links(n)
  if not n.links then
    n.links = {}
    for _, r in ipairs(n) do
      for _, m in ipairs(r.nodes) do
        if m ~= n and open_line(r, n.x, n.y, m.x, m.y) then
          n.links[#n.links + 1] = { node = m, d = distance(n.x, n.y, m.x, m.y) }
        end
      end
    end
  end
  return n.links
end

-- A* over the nodes, from the visitor to the goal: the points between, or nil.
local function search(c, sx, sy, gx, gy)
  local cost, from, open, done = {}, {}, {}, {}
  local goal = { x = gx, y = gy }
  local goal_regions = {}
  for _, r in ipairs(regions_at(c, gx, gy)) do goal_regions[r] = true end
  local function relax(m, d, n)
    if done[m] or cost[m] and cost[m] <= d then return end
    if not cost[m] then open[#open + 1] = m end
    cost[m], from[m] = d, n
  end
  for _, r in ipairs(regions_at(c, sx, sy)) do
    for _, m in ipairs(r.nodes) do
      if open_line(r, sx, sy, m.x, m.y) then relax(m, distance(sx, sy, m.x, m.y)) end
    end
  end
  local left = {} -- each open node's straight line to the goal
  while #open > 0 do
    local at, least = 1, math.huge
    for i = 1, #open do
      local n = open[i]
      local h = left[n]
      if not h then
        h = distance(n.x, n.y, gx, gy)
        left[n] = h
      end
      if cost[n] + h < least then at, least = i, cost[n] + h end
    end
    local n = open[at]
    open[at] = open[#open]
    open[#open] = nil
    if n == goal then
      local back = {}
      n = from[n]
      while n do
        table.insert(back, 1, n)
        n = from[n]
      end
      return back
    end
    done[n] = true
    for _, l in ipairs(links(n)) do relax(l.node, cost[n] + l.d, n) end
    for _, r in ipairs(n) do
      if goal_regions[r] and open_line(r, n.x, n.y, gx, gy) then relax(goal, cost[n] + distance(n.x, n.y, gx, gy), n) end
    end
  end
  return nil
end

-- The way to walk from x, y to gx, gy as the points to go straight to in turn, the goal last; {} when there is
-- none or either end is not free.
function M.path(plan, x, y, gx, gy)
  local c = cache(plan)
  if not free(c, x, y) or not free(c, gx, gy) then return {} end
  local sx, sy = snap(c, x, y)
  local ex, ey = snap(c, gx, gy)
  -- Free, yet in a crack too narrow for a route.
  if max(abs(sx - x), abs(sy - y), abs(ex - gx), abs(ey - gy)) > 2 * KEEP then return {} end
  if sx == ex and sy == ey or sees(c, sx, sy, ex, ey) then return { { x = gx, y = gy } } end
  local way = search(c, sx, sy, ex, ey)
  if not way then return {} end
  way[#way + 1] = { x = ex, y = ey }
  -- Cut the corners: skip every point that can be walked straight past.
  local out, px, py = {}, sx, sy
  local i = 1
  while i < #way do
    while i < #way and sees(c, px, py, way[i + 1].x, way[i + 1].y) do i = i + 1 end
    if i < #way then
      px, py = way[i].x, way[i].y
      out[#out + 1] = { x = px, y = py }
      i = i + 1
    end
  end
  out[#out + 1] = { x = gx, y = gy }
  return out
end

return M
