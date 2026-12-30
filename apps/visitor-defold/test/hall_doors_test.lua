-- Where hall doors stand (lua/hall_doors.lua), on the cases the TypeScript twin also runs
-- (packages/core/src/rooms/doors.test.ts).
package.path = "./?.lua;" .. package.path
local HallDoors = require "lua.hall_doors"

-- Defold's json is not here; this file has no brackets or escapes inside its strings, so it reads as a Lua table.
local file = assert(io.open("test/hall-doors-cases.json", "rb"))
local source = file:read("*a"):gsub("%[", "{"):gsub("%]", "}"):gsub('"([%w-]+)"%s*:', '["%1"] =')
file:close()
local shared = assert(loadstring("return " .. source))()

for _, c in ipairs(shared.cases) do
  test("hall anchors: " .. c.name, function()
    local placed = HallDoors.place(c.doors)
    eq(#placed, #c.anchors)
    for i, place in ipairs(placed) do
      eq(place.door, c.doors[i])
      eq(place.anchor, c.anchors[i], place.door.id)
      if c.at then
        near(place.x, c.at[i][1])
        near(place.wall, c.at[i][2])
        near(place.stand.x, c.at[i][3])
        near(place.stand.y, c.at[i][4])
      end
    end
    eq(HallDoors.columns(placed), c.columns)
  end)
end

test("the Studio's floor plan is the hall's rooms", function()
  eq(#HallDoors.PLAN, #shared.plan)
  eq(#shared.annexX, HallDoors.MAX_SPOTS)
  for i, x in ipairs(shared.annexX) do
    local place = HallDoors.at("door-" .. (i - 1))
    eq(place.x, x)
    eq(place.wall, 0)
    eq(place.stand.x, x)
    eq(place.stand.y, 0)
  end
  for i, rect in ipairs(shared.plan) do
    for j = 1, 4 do eq(HallDoors.PLAN[i][j], rect[j]) end
  end
end)

test("door positions match the live plan, including the reserved west columns", function()
  local Plan = require "lua.hall_plan"
  for _, slots in ipairs({ 0, 26, 66 }) do
    local plan = Plan.new { slots = slots, doors = 8 }
    for _, rect in ipairs(HallDoors.PLAN) do
      local room = plan.room_at((rect[1] + rect[3]) / 2 * Plan.U, 0)
      near(room.x0, rect[1] * Plan.U)
      near(room.x1, rect[3] * Plan.U)
    end
    for _, key in ipairs({ "atelier", "pond" }) do
      local x, y = HallDoors.world(plan, HallDoors.at(key))
      near(x, plan.places[key].x)
      near(y, plan.places[key].y)
    end
    for n = 0, 23 do
      local x, y = HallDoors.world(plan, HallDoors.at("door-" .. n))
      local room = plan.room_at(x, y)
      eq(room.annex, "door")
      eq(room.column, math.floor(n / 3))
      ok(plan.surface_at(x, y))
    end
  end
end)
