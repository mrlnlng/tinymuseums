local Map = require "lua.hall_minimap"
local Museum = require "lua.museum_map"
local Plan = require "lua.hall_plan"
local Doors = require "lua.hall_doors"

test("hall map: phone strip pans to every room, named shortcut and door", function()
  local defs = {}
  for i = 0, 23 do
    defs[i + 1] = { id = "room-" .. i, to = "pond", anchorId = "door-" .. i }
  end
  for _, slots in ipairs({ 0, 26, 66 }) do
    local plan = Plan.new { slots = slots, doors = Doors.columns(Doors.place(defs)) }
    for _, w in ipairs({ 370, 700 }) do
      local map = Map.hall(plan, defs, w)
      eq(#map.rects, #plan.rooms)
      local seen, marks = {}, 0
      for i, r in ipairs(map.rects) do
        eq(map.by_id[r.room.id], r)
        if i == 1 then eq(r.room.id, "doors-7") end
        if i > 1 then near(map.rects[i - 1].x + map.rects[i - 1].w + 10, r.x) end
        local pan = Map.pan(map, r.x + (r.w - w) / 2)
        ok(r.x >= pan and r.x + r.w <= pan + w)
        for j, stop in ipairs(r.stops) do
          local x = r.x + (j - 0.5) * r.w / #r.stops
          eq(Map.shortcut(map, x, Map.HEIGHT - 22), stop)
          eq(Map.shortcut(map, x, Map.FLOOR), nil)
          seen[stop.id] = true
        end
        for _, m in ipairs(r.marks) do
          ok(m.x > r.x and m.x < r.x + r.w)
          marks = marks + 1
        end
      end
      eq(marks, #defs)
      for _, id in ipairs(Museum.SPOT_ORDER) do ok(seen[id], id) end
    end
  end
end)

test("hall map: separate floor and upper links, stair segments and pin heights", function()
  local plan = Plan.new { slots = 26, doors = 0 }
  local map = Map.hall(plan, {}, 370)
  local great, green = map.by_id.great, map.by_id.green
  for _, px in ipairs({ great.x, green.x + green.w }) do
    local offset = Map.follow(map, px)
    ok(great.x >= offset and green.x + green.w <= offset + map.width)
  end
  local x, y = Map.at(map, plan.stances[7].x, plan.stances[7].y)
  local below, floor = Map.at(map, plan.stances[7].x, 0)
  near(x, below)
  near(floor - y, 32)
  for _, r in ipairs({ great, green }) do
    local rising = false
    for _, line in ipairs(r.lines) do if line.dy < 0 then rising = true end end
    ok(rising)
  end
  local links = {}
  for _, l in ipairs(map.links) do
    if l.x >= great.x and l.x < green.x and l.x + l.w >= green.x then links[l.upper] = l.y end
  end
  near(links[true], y)
  near(links[false], floor)
end)
