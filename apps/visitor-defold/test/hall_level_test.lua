-- lua/hall_level.lua: who shares a floor, and what of two cross-fading rooms counts.
local Level = require "lua.hall_level"
local Plan = require "lua.hall_plan"
local U = Plan.U

test("hall level: rooms that adjoin are one floor; arches, closed walls and the storey above are not", function()
  local plan = Plan.new { slots = 34, doors = 2 }
  local floors = { "foyer great", "cafe green", "fun balcony", "westbay blueeast", "bluewest blue", "doors-1 doors-0 gift", "pond annex-0 annex-1", "party" }
  local of, count = {}, 0
  for i, list in ipairs(floors) do for id in list:gmatch("%S+") do of[id] = i end end
  for _, a in ipairs(plan.destinations) do
    ok(of[a.id], a.id); count = count + 1
    for _, b in ipairs(plan.destinations) do
      eq(Level.apart(plan, (a.x0 + a.x1) / 2, a.y, (b.x0 + b.x1) / 2, b.y) ~= nil, of[a.id] == of[b.id], a.id .. " " .. b.id)
    end
  end
  eq(count, 17)
end)

test("hall level: the way across a join is measured as it is walked", function()
  local plan = Plan.new { slots = 26, doors = 0 }
  local fun, great = plan.by_id.fun, plan.by_id.great
  local dx, dy = Level.apart(plan, fun.x1 - 50 * U, Plan.UPSTAIRS, great.x0 + 30 * U, Plan.UPSTAIRS)
  near(dx, 80 * U, 1e-9); eq(dy, 0)
  near(Level.apart(plan, great.x0 + 30 * U, 0, plan.by_id.foyer.x1 - 50 * U, 0), -80 * U, 1e-9)
  ok(Level.within(plan, fun.x1 - 50 * U, Plan.UPSTAIRS, great.x0 + 30 * U, Plan.UPSTAIRS, 81 * U))
  ok(not Level.within(plan, fun.x1 - 50 * U, Plan.UPSTAIRS, great.x0 + 30 * U, Plan.UPSTAIRS, 79 * U))
  ok(not Level.within(plan, great.x0 + 300 * U, 0, great.x0 + 300 * U, Plan.UPSTAIRS, 1e9), "right above")
  eq(Level.apart(plan, -9, 0, great.x0, 0), nil, "outside the building")
end)

test("hall level: of two rooms cross-fading, the stronger counts, where they overlap", function()
  local base, over = { room = "a", x0 = 0, x1 = 10, alpha = 1 }, { room = "b", x0 = 0, x1 = 4, alpha = 0.4, over = true }
  local strips = { base, over }
  ok(Level.live(strips, base, 2) and not Level.live(strips, over, 2))
  over.alpha = 0.6
  ok(not Level.live(strips, base, 2) and Level.live(strips, over, 2) and Level.live(strips, base, 6))
end)

test("hall level: of two rooms cross-fading in one place, only the stronger one's things are shown", function()
  local plan = require("lua.hall_plan").new { slots = 26, doors = 0 }
  local low, up = plan.by_id.cafe, plan.by_id.fun
  local a, b = { x = low.x0 + 5 }, { x = up.x0 + 5 }
  local function strips(alpha)
    return { { room = "cafe", dx = 0, x0 = low.x0, x1 = low.x1, alpha = 1 }, { room = "fun", dx = low.x0 - up.x0, x0 = low.x0, x1 = low.x1, alpha = alpha, over = true } }
  end
  ok(Level.shows(strips(0.3), plan, a) and not Level.shows(strips(0.3), plan, b))
  ok(not Level.shows(strips(0.7), plan, a) and Level.shows(strips(0.7), plan, b))
end)
