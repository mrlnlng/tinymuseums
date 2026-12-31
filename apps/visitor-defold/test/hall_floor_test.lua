-- Walking the hall's surfaces (lua/hall_floor.lua).
local Plan = require "lua.hall_plan"
local Floor = require "lua.hall_floor"
local U, UP = Plan.U, Plan.UPSTAIRS
local PLAN = Plan.new { slots = 26, doors = 0 }
local R = PLAN.by_id
local STAIR = math.sqrt(36 ^ 2 + 400 ^ 2) * U

local function at(id, rx, up) return R[id].x0 + rx * U, R[id].y0 + (up or 0) * U end
local function is(x, y, id, rx, up, name)
  local wx, wy = at(id, rx, up)
  near(x, wx, 1e-6, name) near(y, wy, 1e-6, name)
end
local function portal(plan, id) for _, p in ipairs(plan.portals) do if p.id == id then return p end end end
-- Follows the legs, each along a surface; returns the portals taken and the length.
local function follow(plan, x, y, gx, gy)
  local legs, taken, length = Floor.path(plan, x, y, gx, gy), {}, 0
  ok(#legs > 0, "no way")
  for _, p in ipairs(legs) do
    for i = 0, 20 do ok(plan.surface_at(x + (p.x - x) * i / 20, y + (p.y - y) * i / 20), "a leg leaves the surfaces") end
    length = length + math.sqrt((p.x - x) ^ 2 + (p.y - y) ^ 2)
    x, y = p.x, p.y
    if p.portal then
      local q = portal(plan, p.portal)
      taken[#taken + 1] = p.portal
      near(p.x, q.x) near(p.y, q.y)
      if q.kind == "arch" or q.kind == "runner" then length = length + 450 * U end
      x, y = portal(plan, q.to).arrive.x, portal(plan, q.to).arrive.y
    end
  end
  near(x, gx) near(y, gy)
  return table.concat(taken, " "), length
end

test("hall floor: sideways passes the foot of a stair, only a clear push along it climbs", function()
  local x, y = at("great", 1300)
  for _, d in ipairs { { 1, 0 }, { 0.8, 0.6 }, { 0.71, 0.7 } } do
    local nx, ny = x, y
    for _ = 1, 600 do nx, ny = Floor.advance(PLAN, nx, ny, d[1], d[2], U) end
    eq(ny, 0)
    ok(nx > R.great.x0 + 1600 * U, "past it")
  end
  local nx, ny = Floor.advance(PLAN, at("great", 1400), 0, 0, 1, (54 + 100) * U)
  near(ny, 100 * U * 400 / math.sqrt(36 ^ 2 + 400 ^ 2), 1e-6)
  eq(select(3, Floor.advance(PLAN, x, y, 0, 1, U)), 0, "out of reach of the stair")
  x, y = at("great", 1454)
  eq(select(3, Floor.advance(PLAN, x, y, 0, -1, U)), 0, "down on the floor")
  x, y = at("great", 1490, 400)
  eq(select(3, Floor.advance(PLAN, x, y, 0, 1, U)), 0, "up at the top")
  nx, ny = Floor.advance(PLAN, x, y, -1, 0, 50 * U)
  is(nx, ny, "great", 1440, 400, "along the balcony")
end)

test("hall floor: held up climbs each stair without a stop, down goes back", function()
  for _, s in ipairs(PLAN.stairs) do
    local x, y, walked = s.x, 0, 0
    while true do
      local nx, ny, moved = Floor.advance(PLAN, x, y, 0, 1, 5 * U)
      if moved == 0 then break end
      ok(ny > y and ny - y <= 5 * U + 1e-9, "stalled or leapt")
      ok(PLAN.surface_at(nx, ny), "off the stair")
      x, y, walked = nx, ny, walked + moved
    end
    near(x, s.top_x, 1e-9) near(y, UP) near(walked, STAIR, 1e-9)
    eq(PLAN.room_at(x).id, s.to)
    x, y, walked = Floor.advance(PLAN, x, y, 0, -1, 100)
    near(x, s.x, 1e-9) eq(y, 0) near(walked, STAIR, 1e-9)
    -- A stop half-way, either side of where the rooms change.
    for _, part in ipairs { 0.4, 0.5, 0.6 } do
      x, y = Floor.advance(PLAN, s.x, 0, 0, 1, STAIR * part)
      near(y, UP * part, 1e-9)
      near(select(2, Floor.advance(PLAN, x, y, 1, 0, 10)), y, 1e-9, "sideways does not move along it")
      near(select(2, Floor.advance(PLAN, x, y, 0, -1, STAIR * 0.3)), UP * (part - 0.3), 1e-9)
    end
  end
end)

test("hall floor: side doorways are walked straight through, closed walls stop the whole body", function()
  local plan = Plan.new { slots = 34, doors = 2 }
  for _, j in ipairs(plan.joins) do
    local l, r = plan.by_id[j.left], plan.by_id[j.right]
    local x, y, moved = Floor.advance(plan, l.x1 - 40 * U, j.y, 1, 0, 100 * U)
    near(x, r.x0 + 60 * U, 1e-9) eq(y, j.y) near(moved, 100 * U, 1e-9)
    x = Floor.advance(plan, x, y, -1, 0, 100 * U)
    near(x, l.x1 - 40 * U, 1e-9)
    local p, q = Floor.beyond(plan, l.id, r.id)
    near(p.x, l.x1) near(q.x, r.x0)
  end
  local walls = 0
  for _, d in ipairs(plan.destinations) do
    for _, side in ipairs { -1, 1 } do
      local open = false
      for _, j in ipairs(plan.joins) do
        open = open or j.y == d.y and (side == 1 and j.left or side == -1 and j.right) == d.room
      end
      if not open then
        walls = walls + 1
        local x = Floor.advance(plan, (d.x0 + d.x1) / 2, d.y, side, 0, d.x1 - d.x0)
        near(side == 1 and d.x1 - x or x - d.x0, 60 * U, 1e-9, d.id)
      end
    end
  end
  eq(walls, 2 * #plan.destinations - 2 * #plan.joins)
end)

test("hall floor: one big step ends where a hundred small ones do", function()
  math.randomseed(1)
  for _ = 1, 400 do
    local s = PLAN.surfaces[math.random(#PLAN.surfaces)]
    local t, angle, distance = math.random(), math.random(0, 15) * math.pi / 8, math.random() * 900 * U
    local x, y = s.x0 + (s.x1 - s.x0) * t, s.y0 + (s.y1 - s.y0) * t
    local dx, dy = math.cos(angle), math.sin(angle)
    if math.abs(math.abs(dx) - math.abs(dy)) < 0.01 then dy = dy * 0.9 end
    local bx, by, whole = Floor.advance(PLAN, x, y, dx, dy, distance)
    local sum = 0
    for _ = 1, 100 do
      local moved
      x, y, moved = Floor.advance(PLAN, x, y, dx, dy, distance / 100)
      sum = sum + moved
      ok(PLAN.surface_at(x, y), "off the floor")
    end
    near(x, bx, 1e-5) near(y, by, 1e-5) near(sum, whole, 1e-5)
  end
end)

test("hall floor: reach counts side doorways and stairs as floor, and an arch as a second and a half", function()
  local ponyo = PLAN.stances[7]
  local gx, gy = at("great", 590)
  near(Floor.reach(PLAN, gx, gy, ponyo.x, ponyo.y), (864 + 1015) * U + STAIR, 1e-6)
  near(Floor.reach(PLAN, ponyo.x - 0.5, ponyo.y, ponyo.x, ponyo.y), 0.5)
  near(Floor.reach(PLAN, R.fun.x1 - 50 * U, UP, R.great.x0 + 30 * U, UP), 80 * U, 1e-9)
  near(Floor.reach(PLAN, PLAN.stairs[2].x, 0, PLAN.stairs[2].top_x, UP), STAIR, 1e-9)
  near(Floor.reach(PLAN, R.foyer.x0 + 500 * U, 0, R.cafe.x0 + 540 * U, 0), 460 * U, 1e-9)
  eq(Floor.reach(PLAN, gx, 3, gx, 0), nil)
  eq(Floor.reach(PLAN, gx, 0, 1e6, 0), nil)
end)

test("hall floor: a route takes each doorway and stair that leads there", function()
  for _, p in ipairs(PLAN.portals) do
    local q = portal(PLAN, p.to)
    local x, y = Floor.nearest(PLAN, p.x + (p.side == "right" and -50 or 50) * U, p.y)
    local gx, gy = Floor.nearest(PLAN, q.x + (q.side == "right" and -50 or 50) * U, q.y)
    eq((follow(PLAN, x, y, gx, gy)), p.id)
  end
  local up = PLAN.stances[7]
  local legs = Floor.path(PLAN, R.great.x0 + 300 * U, 0, up.x, up.y)
  eq(#legs, 3) is(legs[1].x, legs[1].y, "great", 1454) is(legs[2].x, legs[2].y, "great", 1490, 400)
end)

test("hall floor: a route between any two places as long as reach says, and none off the surfaces", function()
  math.randomseed(2)
  local plan = Plan.new { slots = 60, doors = 8 }
  local function anywhere()
    local s = plan.surfaces[math.random(#plan.surfaces)]
    local t = math.random()
    return s.x0 + (s.x1 - s.x0) * t, s.y0 + (s.y1 - s.y0) * t
  end
  local start = os.clock()
  for _ = 1, 300 do
    local x, y = anywhere()
    local gx, gy = anywhere()
    local _, length = follow(plan, x, y, gx, gy)
    near(length, Floor.reach(plan, x, y, gx, gy), 1e-6)
  end
  ok((os.clock() - start) / 300 < 0.005, "slow routes")
  eq(#Floor.path(PLAN, PLAN.places.hero.x, 3, PLAN.places.hero.x, 0), 0)
  eq(#Floor.path(PLAN, PLAN.places.hero.x, 0, 1e6, 0), 0)
end)

test("hall floor: contains and nearest keep to the surfaces of the point's own room", function()
  local x, y = at("great", 800, 400)
  ok(Floor.contains(PLAN, x, y) and Floor.contains(PLAN, x, 0) and not Floor.contains(PLAN, x, y / 2))
  ok(not Floor.contains(PLAN, x, y + 0.4) and Floor.contains(PLAN, x, y + 0.4, 0.5))
  for _, bad in ipairs { 0 / 0, math.huge, -math.huge, 1e9 } do
    ok(not Floor.contains(PLAN, bad, 0, 1) and not Floor.contains(PLAN, x, bad, 1))
  end
  local nx, ny = Floor.nearest(PLAN, x, y * 0.6)
  is(nx, ny, "great", 800, 400)
  nx, ny = Floor.nearest(PLAN, x, y * 0.4)
  is(nx, ny, "great", 800, 0)
  nx, ny = Floor.nearest(PLAN, R.great.x1 + 5, 0)
  is(nx, ny, "great", 1640)
  nx, ny = Floor.nearest(PLAN, -500, 40)
  is(nx, ny, "foyer", 60)
end)

test("hall floor: a tap goes to the balcony for its boards from up there, and for what is above its rail from below", function()
  local function goes(id, rx, up, from, to_id, to_x, to_up)
    local wx = R[id].x0 + rx * U
    local x, y = Floor.tap(PLAN, id, wx, up * U, from * U)
    is(x, y, to_id, to_x, to_up, ("tap at %s %d, %d from %d"):format(id, rx, up, from))
  end
  goes("great", 800, 420, 400, "great", 800, 400) goes("great", 800, 365, 400, "great", 800, 400) goes("great", 800, 200, 400, "great", 800, 0)
  goes("great", 800, 420, 0, "great", 800, 0) goes("great", 800, 600, 0, "great", 800, 400) goes("great", 800, -20, 0, "great", 800, 0)
  goes("great", 1500, 10, 0, "great", 1454, 0) goes("great", 1400, 390, 0, "great", 1490, 400) goes("great", 1400, 200, 0, "great", 1472, 200)
  goes("cafe", 250, 390, 0, "fun", 348, 0)
  goes("great", 5, -20, 0, "great", 5, 0) goes("great", 1699, -20, 0, "great", 1640, 0) goes("party", 5, 430, 400, "party", 60, 0)
  local x, y = Floor.tap(PLAN, "cafe", R.cafe.x0 + 300 * U, 300 * U, 0)
  eq(PLAN.room_at(x).id, "fun") near(y, 300 * U) ok(PLAN.surface_at(x, y))
  local sx, sy = Floor.tap(PLAN, "fun", x, 100 * U, UP)
  eq(PLAN.room_at(sx).id, "cafe") ok(PLAN.surface_at(sx, sy))
end)

test("hall floor: a visitor stands back beside plants, and never behind a desk or a stair's foot", function()
  local function back(id, rx, up) local x, y = at(id, rx, up) return Floor.back(PLAN, x, y) / U end
  near(back("foyer", 330), 48) near(back("cafe", 1420), 0) near(back("fun", 1290), 0) near(back("great", 1454), 0)
  near(back("great", 1490, 400), 48, 1e-9, "at the top there is nothing to stand behind")
  for _, a in ipairs(PLAN.portals) do if a.kind == "arch" then near(Floor.back(PLAN, a.x, a.y), 48 * U, 1e-9, a.id) end end
end)

test("hall floor: standing and stepping make no garbage", function()
  local x, y = at("great", 1454)
  Floor.reach(PLAN, x, y, x, 0) Floor.back(PLAN, x, y)
  jit.off()
  collectgarbage() collectgarbage("stop")
  local before = collectgarbage("count")
  for i = 1, 2000 do
    x, y = Floor.advance(PLAN, x, y, i % 7 / 7 - 0.4, i % 400 < 200 and 1 or -1, 3 * U)
    Floor.contains(PLAN, x, y, 0.5)
    Floor.nearest(PLAN, x, y)
    Floor.reach(PLAN, x, y, R.fun.x0 + 9, UP)
  end
  local made = collectgarbage("count") - before
  collectgarbage("restart")
  jit.on()
  ok(made < 1, made .. " KB")
end)
