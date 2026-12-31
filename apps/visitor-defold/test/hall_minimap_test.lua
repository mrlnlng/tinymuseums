local Map, Plan, Arrival = require "lua.hall_minimap", require "lua.hall_plan", require "lua.hall_arrival"

local WINDOWS = { { 288, 420 }, { 358, 700 }, { 812, 250, true }, { 1200, 540, true } }
local function each(plan, fn)
  for _, v in ipairs(WINDOWS) do fn(Map.new(plan, v[1], v[2], v[3], 40), v[1] .. "x" .. v[2], v[3]) end
end
local function floor_of(map, t) return t.place.floor end

test("map: thirteen tiles as the plan has them, big enough to tap and inside the window", function()
  local plan = Plan.new { slots = 26, doors = 0 }
  each(plan, function(map, name, wide)
    eq(#map.tiles, 13, name)
    for _, a in ipairs(map.tiles) do
      ok(a.w >= 40 and a.h >= 40, name .. " " .. a.id)
      eq(Map.hit(map, a.x + a.w / 2, a.y + a.h / 2), a, name)
      for _, b in ipairs(map.tiles) do
        if a ~= b then
          ok(a.x + a.w <= b.x + 1e-6 or b.x + b.w <= a.x + 1e-6 or a.y + a.h <= b.y + 1e-6 or b.y + b.h <= a.y + 1e-6, name .. " " .. a.id .. " over " .. b.id)
          if floor_of(map, a) == 1 and floor_of(map, b) == 2 then
            if wide then ok(a.x + a.w <= b.x, name) else ok(b.y + b.h <= a.y, name) end
          end
        end
      end
    end
    ok(map.w <= map.view_w + 1e-6 and map.h <= map.view_h + 1e-6, name .. " fits: " .. map.w .. "x" .. map.h)
    -- The front right cell is empty on both floors.
    for _, f in ipairs(map.floors) do eq(Map.hit(map, f.x + 2.5 * map.cw, f.y + 2.5 * map.ch), nil, name) end
  end)
end)

test("map: thirteen openings on the walls they are in, both ends of three stairs, and the entrance", function()
  each(Plan.new { slots = 26, doors = 0 }, function(map, name)
    eq(#map.openings, 13, name)
    local names = {}
    for _, o in ipairs(map.openings) do
      names[o.from .. "-" .. o.to] = o.upright
      local a, b = map.by_id[o.from], map.by_id[o.to]
      if o.upright then
        near(a.x + a.w, b.x, 1e-6, name); near(o.x, b.x, 1e-6, name)
      else
        near(b.y + b.h, a.y, 1e-6, name); near(o.y, a.y, 1e-6, name)
      end
      for _, t in ipairs { a, b } do ok(o.x >= t.x and o.x <= t.x + t.w and o.y >= t.y and o.y <= t.y + t.h, name .. " " .. o.from .. " " .. o.to) end
    end
    for _, n in ipairs { "foyer-cafe", "cafe-gift", "great-green", "green-pond", "fun-party", "balcony-westbay", "westbay-bluewest", "blueeast-blue" } do eq(names[n], false, n) end
    for _, n in ipairs { "foyer-great", "cafe-green", "fun-balcony", "westbay-blueeast", "bluewest-blue" } do eq(names[n], true, n) end
    local ends = {}
    for _, s in ipairs(map.stairs) do ends[#ends + 1] = s.n .. s.tile.id .. (s.up and "^" or "v") end
    eq(table.concat(ends, " "), "1great^ 1balconyv 2cafe^ 2funv 3pond^ 3bluev", name)
    local foyer = map.by_id.foyer
    ok(map.entrance.x > foyer.x and map.entrance.x < foyer.x + foyer.w, name); eq(map.entrance.y, foyer.y + foyer.h)
  end)
end)

test("map: the pin is on the visitor's tile, and moves all the way up a stair", function()
  local plan = Plan.new { slots = 26, doors = 0 }
  each(plan, function(map, name)
    for _, d in ipairs(plan.destinations) do
      local at = Arrival.place(plan, d.id)
      local x, y, t = Map.pin(map, at.x, at.y)
      eq(t.id, d.id, name); eq(Map.hit(map, x, y), t, name)
    end
    for _, s in ipairs(plan.surfaces) do
      if s.stair then
        local was, tile
        for k = 0, 0.98, 0.14 do
          local x, y, t = Map.pin(map, s.x0 + (s.x1 - s.x0) * k, s.y0 + (s.y1 - s.y0) * k)
          eq(Map.hit(map, x, y), t, name)
          if tile == t then ok(y < was - 0.3, name .. " " .. s.id .. " at " .. k) end
          was, tile = y, t
        end
      end
    end
    eq(Map.pin(map, -5, 0), nil)
  end)
end)

test("map: extra rooms lengthen it, leave the thirteen their size, and slide into view", function()
  local small, big = Plan.new { slots = 26, doors = 0 }, Plan.new { slots = 66, doors = 8 }
  each(big, function(map, name, wide)
    local before = Map.new(small, map.view_w, map.view_h, wide, 40)
    eq(#map.tiles, 13 + 8 + 10, name); eq(#map.openings, 13 + 18, name)
    ok(map.w > map.view_w, name)
    for _, t in ipairs(before.tiles) do near(map.by_id[t.id].w, t.w, 1e-6, name); near(map.by_id[t.id].h, t.h, 1e-6, name) end
    for _, t in ipairs(map.tiles) do
      local x, y = Map.show(map, t, 0, 0)
      ok(t.x >= x - 1e-6 and t.x + t.w <= x + map.view_w + 1e-6 and t.y >= y - 1e-6 and t.y + t.h <= y + map.view_h + 1e-6, name .. " " .. t.id)
    end
    eq(select(1, Map.slide(map, -50, 0)), 0); near(select(1, Map.slide(map, 1e6, 0)), map.w - map.view_w)
  end)
end)
