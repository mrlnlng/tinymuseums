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
  for i, rect in ipairs(shared.plan) do
    for j = 1, 4 do eq(HallDoors.PLAN[i][j], rect[j]) end
  end
end)
