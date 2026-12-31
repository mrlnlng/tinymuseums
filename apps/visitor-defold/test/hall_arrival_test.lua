local Arrival, Plan, Floor = require "lua.hall_arrival", require "lua.hall_plan", require "lua.hall_floor"
local U = Plan.U

test("hall arrival: every destination is reached where the layout says", function()
  local plan = Plan.new { slots = 26, doors = 0 }
  local want = { foyer = 1797, great = 556, green = 1278, pond = 1710, cafe = 1337, gift = 750, balcony = 834,
    westbay = 942, bluewest = 1297, blue = 1459, blueeast = 1114, fun = 1527, party = 810 }
  local seen = 0
  for _, d in ipairs(plan.destinations) do
    local at = Arrival.place(plan, d.id)
    eq(math.floor((at.x - d.x0) / U + 0.5 + 1e-6), want[d.id], d.id)
    eq(at.y, d.y, d.id)
    eq(plan.destination_at(at.x, at.y).id, d.id)
    seen = seen + 1
  end
  eq(seen, 13)
end)

test("hall arrival: extra rooms too, always on the floor and clear of every way", function()
  local plan = Plan.new { slots = 40, doors = 8 }
  eq(#plan.destinations, 13 + 4 + 8)
  for _, d in ipairs(plan.destinations) do
    ok(Arrival.valid(plan, d.id), d.id)
    local at = Arrival.place(plan, d.id)
    eq(plan.destination_at(at.x, at.y).id, d.id)
    ok(Floor.contains(plan, at.x, at.y), d.id)
    for _, p in ipairs(plan.portals) do
      if p.room == d.room and math.abs(p.y - d.y) < 1e-6 then ok(math.abs(p.x - at.x) >= p.w / 2 + 60 * U - 1e-9, d.id .. " " .. p.id) end
    end
    for _, s in ipairs(plan.stairs) do
      if s.room == d.room and d.y == s.y then ok(math.abs(s.x - at.x) >= s.half + 60 * U, d.id .. " foot " .. s.n) end
      if s.to == d.room and d.y == s.top_y then ok(math.abs(s.top_x - at.x) >= s.half + 60 * U, d.id .. " top " .. s.n) end
    end
  end
end)

test("hall arrival: a room the plan does not have is nobody's", function()
  local plan = Plan.new { slots = 26, doors = 0 }
  for _, id in ipairs { "annex-0", "doors-0", "", "Foyer", "nowhere" } do
    eq(Arrival.valid(plan, id), false, id)
    eq(Arrival.place(plan, id), nil, id)
  end
  eq(Arrival.valid(plan, nil), false)
end)
