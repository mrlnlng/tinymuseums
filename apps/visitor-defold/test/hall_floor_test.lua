-- Walking the hall's surfaces (lua/hall_floor.lua).
local Plan = require "lua.hall_plan"
local Floor = require "lua.hall_floor"
local U = Plan.U
local PLAN = Plan.new { slots = 26, doors = 0 }
local GREAT, GREEN = PLAN.rooms[2], PLAN.rooms[3]

local function at(room, rx, ry) return Plan.from_room(room, rx, ry) end
local function is(x, y, room, rx, ry, name)
  local wx, wy = at(room, rx, ry)
  near(x, wx, 1e-6, name) near(y, wy, 1e-6, name)
end
local function portal(id) for _, p in ipairs(PLAN.portals) do if p.id == id then return p end end end
-- Follows the legs, each along a surface; returns the portals taken and the length.
local function follow(plan, x, y, gx, gy)
  local legs, taken, length = Floor.path(plan, x, y, gx, gy), {}, 0
  ok(#legs > 0, "no way")
  for _, p in ipairs(legs) do
    for i = 0, 20 do ok(plan.surface_at(x + (p.x - x) * i / 20, y + (p.y - y) * i / 20), "a leg leaves the surfaces") end
    length = length + math.sqrt((p.x - x) ^ 2 + (p.y - y) ^ 2)
    x, y = p.x, p.y
    if p.portal then
      taken[#taken + 1] = p.portal
      near(p.x, portal(p.portal).x) near(p.y, portal(p.portal).y)
      local a = portal(portal(p.portal).to).arrive
      x, y = a.x, a.y
    end
  end
  near(x, gx) near(y, gy)
  return table.concat(taken, " "), length
end
local STAIR = (2 * math.sqrt(164 ^ 2 + 140 ^ 2) + 98) * U -- foot to deck

test("hall floor: right past the foot of the stair stays down, up there climbs", function()
  local x, y = at(GREAT, 500, 900)
  local nx, ny, moved = Floor.advance(PLAN, x, y, 1, 0, 700 * U)
  is(nx, ny, GREAT, 1200, 900) near(moved, 700 * U)
  -- A stick a little off level still walks by, at any frame rate.
  nx, ny = x, y
  for _ = 1, 700 do nx, ny = Floor.advance(PLAN, nx, ny, 0.98, 0.2, U) end
  is(nx, ny, GREAT, 1200, 900)
  nx, ny = Floor.advance(PLAN, x, y, 0.7, 0.7, 200 * U)
  ok(ny > 0, "up and right takes the stair")
  nx, ny = Floor.advance(PLAN, nx, ny, 0, 1, 1000 * U)
  is(nx, ny, GREAT, 1042, 620, "stops on the deck")
  nx, ny, moved = Floor.advance(PLAN, nx, ny, 0, 1, U)
  is(nx, ny, GREAT, 1042, 620) eq(moved, 0)
  -- Up away from any stair, and down on the floor, do nothing.
  nx, ny, moved = Floor.advance(PLAN, x, y, 0, 1, U)
  is(nx, ny, GREAT, 500, 900) eq(moved, 0)
  x, y = at(GREAT, 616, 900)
  is(Floor.advance(PLAN, x, y, 0, -1, U), 0, GREAT, 616, 900)
  nx, ny = Floor.advance(PLAN, x, y, -0.7, 0.7, 50 * U)
  is(nx, ny, GREAT, 566, 900, "up and left walks on")
end)

test("hall floor: up from beside the foot goes to it and on up", function()
  for _, rx in ipairs { 540, 616, 690 } do
    local x, y = at(GREAT, rx, 900)
    local nx, ny = Floor.advance(PLAN, x, y, 0, 1, math.abs(616 - rx) * U + STAIR / 2)
    is(nx, ny, GREAT, 829, 760, "halfway from " .. rx)
  end
end)

test("hall floor: held up climbs the whole stair without a stop, down goes back", function()
  for _, stair in ipairs { { GREAT, 616, 1042 }, { GREEN, 1295, 1721 } } do
    local room, foot, top = stair[1], stair[2], stair[3]
    local x, y = at(room, foot, 900)
    local walked, flat = 0, 0
    while true do
      local nx, ny, moved = Floor.advance(PLAN, x, y, 0, 1, 5 * U)
      if moved == 0 then break end
      ok(nx > x and ny >= y, "stalled")
      ok(math.sqrt((nx - x) ^ 2 + (ny - y) ^ 2) <= 5 * U + 1e-9, "leapt")
      eq(PLAN.surface_at(nx, ny) ~= nil, true)
      if ny == y then flat = flat + moved end
      x, y, walked = nx, ny, walked + moved
    end
    is(x, y, room, top, 620)
    near(walked, STAIR, 1e-6) ok(flat > 85 * U, "the broad step is level")
    x, y = Floor.advance(PLAN, x, y, 0, -1, STAIR / 2)
    is(x, y, room, foot + 213, 760)
    local ux, uy = Floor.advance(PLAN, x, y, 0, 1, STAIR / 2)
    is(ux, uy, room, top, 620, "turned back halfway")
    x, y, walked = Floor.advance(PLAN, x, y, 0, -1, 10)
    is(x, y, room, foot, 900) near(walked, STAIR / 2, 1e-6)
  end
end)

test("hall floor: left and right follow the stair too, and past its ends", function()
  local x, y = at(GREAT, 829, 760)
  local nx, ny = Floor.advance(PLAN, x, y, 1, 0, STAIR / 2 + 100 * U)
  is(nx, ny, GREAT, 1142, 620)
  nx, ny = Floor.advance(PLAN, nx, ny, -1, 0, 100 * U + STAIR + 50 * U)
  is(nx, ny, GREAT, 566, 900)
  x, y = at(GREAT, 1100, 620)
  nx, ny = Floor.advance(PLAN, x, y, 0, -1, 58 * U + STAIR)
  is(nx, ny, GREAT, 616, 900, "down from beside the top")
  nx, ny = Floor.advance(PLAN, x, y, 1, 0, 100)
  is(nx, ny, GREAT, 1400, 620, "the rail")
  x, y = at(GREAT, 300, 900)
  nx = Floor.advance(PLAN, x, y, -1, 0, 100)
  near(nx, GREAT.x0 + 33 * U)
end)

test("hall floor: one big step ends where a hundred small ones do", function()
  math.randomseed(1)
  local starts = { { GREAT, 500, 900 }, { GREAT, 616, 900 }, { GREAT, 700, 900 }, { GREAT, 829, 760 }, { GREAT, 1042, 620 }, { GREAT, 1100, 620 },
    { GREAT, 1300, 620 }, { GREEN, 1200, 900 }, { GREEN, 1295, 900 }, { GREEN, 1500, 760 }, { GREEN, 1800, 620 }, { GREEN, 1800, 900 } }
  for _, s in ipairs(starts) do
    for _, d in ipairs { { 1, 0 }, { -1, 0 }, { 0, 1 }, { 0, -1 }, { 0.7, 0.7 }, { -0.7, 0.7 }, { 0.7, -0.7 }, { -0.7, -0.7 } } do
      for _ = 1, 5 do
        local distance = math.random() * 900 * U
        local x, y = at(s[1], s[2], s[3])
        local bx, by, whole = Floor.advance(PLAN, x, y, d[1], d[2], distance)
        local sum = 0
        for _ = 1, 100 do
          local moved
          x, y, moved = Floor.advance(PLAN, x, y, d[1], d[2], distance / 100)
          sum = sum + moved
        end
        local name = ("from %d, %d toward %g, %g by %g"):format(s[2], s[3], d[1], d[2], distance / U)
        near(x, bx, 1e-6, name) near(y, by, 1e-6, name) near(sum, whole, 1e-6, name)
        ok(PLAN.surface_at(x, y), name)
      end
    end
  end
end)

test("hall floor: under Ponyo is a long walk from its viewing place", function()
  local s = PLAN.stances[7]
  local direct = (1212 - 616) * U + STAIR + (1212 - 1042) * U
  near(Floor.reach(PLAN, s.x, 0, s.x, s.y), direct, 1e-6)
  near(Floor.reach(PLAN, s.x, s.y, s.x, 0), direct, 1e-6)
  near(Floor.reach(PLAN, s.x - 0.5, s.y, s.x, s.y), 0.5)
  near(Floor.reach(PLAN, GREAT.x0 + 616 * U, 0, GREAT.x0 + 829 * U, 140 * U), STAIR / 2, 1e-6)
  eq(Floor.reach(PLAN, s.x, 0, GREEN.x0 + 300 * U, 0), nil)
  eq(Floor.reach(PLAN, s.x, 3, s.x, 0), nil)
end)

test("hall floor: from the entrance to Ponyo is up the stair, bend by bend", function()
  local e, s = PLAN.places.entrance, PLAN.stances[7]
  local legs = Floor.path(PLAN, e.x, e.y, s.x, s.y)
  eq(#legs, 5)
  for i, p in ipairs { { 616, 900 }, { 780, 760 }, { 878, 760 }, { 1042, 620 }, { 1212, 620 } } do is(legs[i].x, legs[i].y, GREAT, p[1], p[2], "leg " .. i) end
  local taken, length = follow(PLAN, e.x, e.y, s.x, s.y)
  eq(taken, "") near(length, Floor.reach(PLAN, e.x, e.y, s.x, s.y), 1e-6)
  follow(PLAN, s.x, s.y, e.x, e.y)
  local hx, hy = at(GREAT, 829, 760)
  eq(#Floor.path(PLAN, hx, hy, s.x, s.y), 3)
  eq(#Floor.path(PLAN, hx, hy, hx, hy), 1)
end)

test("hall floor: the loop goes round both ways", function()
  local sophie, chihiro, ponyo = PLAN.stances[22], PLAN.stances[8], PLAN.stances[7]
  local ux, uy = portal("green-back").arrive.x, portal("green-back").arrive.y
  local below = GREAT.x0 + 1300 * U
  eq(follow(PLAN, below, 0, sophie.x, sophie.y), "great-arch")
  eq(follow(PLAN, sophie.x, sophie.y, chihiro.x, chihiro.y), "")
  eq(follow(PLAN, chihiro.x, chihiro.y, ux, uy), "")
  eq(follow(PLAN, ux, uy, ponyo.x, ponyo.y), "green-back")
  eq(follow(PLAN, ponyo.x, ponyo.y, chihiro.x, chihiro.y), "great-back")
  eq(follow(PLAN, sophie.x, sophie.y, below, 0), "green-arch")
end)

test("hall floor: a route between any two places, and none off the surfaces", function()
  math.randomseed(2)
  local plan = Plan.new { slots = 60, doors = 8 }
  local function anywhere()
    local s = plan.surfaces[math.random(#plan.surfaces)]
    local t = math.random()
    return s.x0 + (s.x1 - s.x0) * t, s.y0 + (s.y1 - s.y0) * t
  end
  local PLAN_WAS = PLAN
  PLAN = plan
  local start = os.clock()
  for _ = 1, 300 do
    local x, y = anywhere()
    follow(plan, x, y, anywhere())
  end
  ok((os.clock() - start) / 300 < 0.02, "slow routes")
  PLAN = PLAN_WAS
  eq(#Floor.path(PLAN, PLAN.places.hero.x, 3, PLAN.places.hero.x, 0), 0)
  eq(#Floor.path(PLAN, PLAN.places.hero.x, 0, 1e6, 0), 0)
end)

test("hall floor: contains and nearest keep to the surfaces of the point's own room", function()
  local x, y = at(GREAT, 1212, 620)
  ok(Floor.contains(PLAN, x, y) and Floor.contains(PLAN, x, 0) and not Floor.contains(PLAN, x, y / 2))
  ok(not Floor.contains(PLAN, x, y + 0.4) and Floor.contains(PLAN, x, y + 0.4, 0.5))
  for _, bad in ipairs { 0 / 0, math.huge, -math.huge, 1e9 } do
    ok(not Floor.contains(PLAN, bad, 0, 1) and not Floor.contains(PLAN, x, bad, 1))
  end
  local nx, ny = Floor.nearest(PLAN, x, y * 0.6)
  is(nx, ny, GREAT, 1212, 620)
  nx, ny = Floor.nearest(PLAN, x, y * 0.4)
  is(nx, ny, GREAT, 1212, 900)
  nx, ny = Floor.nearest(PLAN, GREAT.x1 + 5, 0)
  near(nx, GREAT.x1 - 33 * U) eq(ny, 0)
  nx, ny = Floor.nearest(PLAN, -500, 40)
  near(nx, 33 * U) eq(ny, 0)
end)

test("hall floor: a tap goes up only on a step or the deck itself", function()
  local function tap(rx, ry) return Floor.tap(PLAN, "great", at(GREAT, rx, ry)) end
  local function goes(rx, ry, to_x, to_y)
    local x, y = tap(rx, ry)
    is(x, y, GREAT, to_x, to_y, "tap at " .. rx .. ", " .. ry)
  end
  goes(1212, 640, 1212, 620) goes(829, 770, 829, 760) goes(1212, 600, 1212, 620)
  goes(1212, 940, 1212, 900) goes(1212, 890, 1212, 900) goes(1212, 750, 1212, 900) goes(1300, 300, 1300, 900)
  goes(640, 905, 640, 900) goes(300, 880, 300, 900) goes(5, 880, 33, 900)
  local x, y = Floor.tap(PLAN, "foyer", 10, 0.1)
  eq(x, 10) eq(y, 0)
end)

test("hall floor: standing and stepping make no garbage", function()
  local x, y = at(GREAT, 616, 900)
  Floor.advance(PLAN, x, y, 0, 1, U)
  jit.off()
  collectgarbage() collectgarbage("stop")
  local before = collectgarbage("count")
  for i = 1, 2000 do
    x, y = Floor.advance(PLAN, x, y, i % 7 / 7 - 0.4, i % 400 < 200 and 1 or -1, 3 * U)
    Floor.contains(PLAN, x, y, 0.5)
    Floor.nearest(PLAN, x, y)
    Floor.reach(PLAN, x, y, x, 0)
  end
  local made = collectgarbage("count") - before
  collectgarbage("restart")
  jit.on()
  ok(made < 1, made .. " KB")
end)
