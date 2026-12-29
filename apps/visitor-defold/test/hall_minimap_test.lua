local Map = require "lua.hall_minimap"

local Plan = require "lua.hall_plan"
local Doors = require "lua.hall_doors"

-- The web's plan of the fashion area with the hall's sketch below it (scripts/minimap-web-ref.mjs).
local hall_rooms = { { key = "entrance", tint = "entrance", startX = -3.6, endX = 6.75 }, { key = "gallery-1", tint = "gallery", startX = 6.75, endX = 6.75 + 75.968 / 5 } }
local doors = { { id = "atelier", x = -3.6, to = "atelier" }, { id = "hall-pond-1", x = 17.3, to = "pond" } }

test("minimap: the hall below, the fashion area behind it, the passage between (minimap.ts planMap)", function()
  local plan = Map.plan({ hall = { rooms = hall_rooms, doors = Map.door_defs("hall", doors) },
    atelier = { rooms = Map.ATELIER_ROOMS, doors = Map.door_defs("atelier", Map.ATELIER_DOORS) } })
  local want = { { "hall", -18, 44, 51.75 }, { "hall", 33.75, 44, 75.968 }, { "atelier", -46.625, 0, 125 }, { "atelier", 78.375, 0, 58.28283 } }
  eq(#plan.rooms, 4) -- the atelier's two collections draw as one
  for i, w in ipairs(want) do
    local r = plan.rooms[i]
    eq(r.place, w[1]); near(r.x, w[2], 1e-3); near(r.y, w[3]); near(r.w, w[4], 1e-3); eq(r.h, 30)
  end
  eq(#plan.openings, 2); near(plan.openings[1].x, 33.75); near(plan.openings[1].y, 51.5)
  eq(#plan.passages, 1); near(plan.passages[1].x, -10); near(plan.passages[1].y, 30); near(plan.passages[1].h, 14)
  local f = Map.follow(plan, "hall", 0, 153.59, 90)
  near(f.pan_x, 54.625, 1e-3); near(f.pan_y, 8); near(f.pin_x, 54.625, 1e-3); near(f.pin_y, 67)
end)

test("minimap: joined rooms of one kind draw as one; a plan smaller than the window is centred", function()
  local rooms = { { key = "a", startX = 0, endX = 4 }, { key = "b", startX = 4, endX = 8 } }
  local plan = Map.plan({ hall = { rooms = rooms, doors = {} } })
  eq(#plan.rooms, 1); eq(#plan.rooms[1].keys, 2); near(plan.rooms[1].w, 40)
  near(Map.pan_to(20, 153.59, 0, 40, 8), (153.59 - 40) / 2)
  eq(Map.room_at(rooms, -5).key, "a"); eq(Map.room_at(rooms, 99).key, "b")
  eq(Map.brighter(249 / 255, 207 / 255, 219 / 255), 1)
end)

-- Every screen, with no annexes, with eight columns of paintings, and with eight of doors too.
local function each_map(f)
  local many = {}
  for i = 1, 24 do many[i] = { id = ("room-%02d"):format(i), to = "room-" .. i, x = 0 } end
  for _, s in ipairs({ { 390, 844 }, { 844, 390, true }, { 1366, 768 } }) do
    local board = Map.board(s[1], s[2], s[3], false)
    local w, h = board.w - 18, board.well
    for _, size in ipairs({ { 26, doors }, { 66, doors }, { 66, many } }) do
      local plan = Plan.new { slots = size[1], doors = Doors.columns(Doors.place(size[2])) }
      f(Map.hall(plan, size[2], w, h), plan, w, h, size[2], ("%dx%d %d %d"):format(s[1], s[2], size[1], #size[2]))
    end
  end
end

test("minimap: the hall's whole plan fits its card on every screen, with and without annexes", function()
  eq(Plan.columns(66), 8)
  each_map(function(map, _, w, h, defs, name)
    for _, r in ipairs(map.rects) do
      ok(r.x >= 1 and r.y >= Map.PIN - 1e-6 and r.x + r.w <= w - 1 and r.y + r.h <= h - 1, name)
      ok(r.w > 0 and r.h > 0, name)
    end
    eq(#map.marks, #defs, name)
    for _, m in ipairs(map.marks) do ok(m.x >= 2 and m.x <= w - 2 and m.y >= 1 and m.y <= h - 1, name) end
    ok(2 * #map.rects + #map.marks + 1 <= 110, name .. " draws few nodes")
  end)
end)

test("minimap: the pin is in the room the visitor is in, at every named place and room middle", function()
  each_map(function(map, plan, _, _, _, name)
    local function check(x, y)
      local px, py = Map.at(map, x, y)
      local room, inside = plan.room_at(x, y), false
      local x0, y0 = Map.at(map, room.x0, room.y1)
      ok(px >= x0 and px <= x0 + (room.x1 - room.x0) * map.k and py >= y0 and py <= y0 + (room.y1 - room.y0) * map.k, name)
      for _, r in ipairs(map.rects) do
        inside = inside or r.tint == Map.tint(room) and px >= r.x and px <= r.x + r.w and py >= r.y and py <= r.y + r.h
      end
      ok(inside, name .. " " .. room.id)
      ok(#Map.name(room) > 0)
    end
    for _, p in pairs(plan.places) do check(p.x, p.y) end
    for _, r in ipairs(plan.rooms) do check((r.x0 + r.x1) / 2, (r.y0 + r.y1) / 2) end
  end)
end)

test("minimap: the board keeps a computer's share of a sideways phone, not its 250 px clamp", function()
  local Map = require "lua.hall_minimap"
  -- Desktop and a tablet stay the web's size.
  local d = Map.board(1366, 768, false, false)
  eq(d.w, 250); eq(d.h, 137.83); eq(d.head, 34.83); eq(d.well, 90); eq(d.well_y, 48.83)
  eq(Map.board(1366, 768, false, true).w, 118)
  -- 844x390 and 932x430: under a quarter of the width, heading still a 44 px target, and the open
  -- well tall enough for both plan rows (2 * DEPTH + ROW_GAP = 74), inside half the short height.
  for _, s in ipairs({ { 844, 390 }, { 932, 430 }, { 828, 309 }, { 757, 283 } }) do
    local b = Map.board(s[1], s[2], true, false)
    ok(b.w <= 0.25 * s[1], ("%dx%d width %s"):format(s[1], s[2], b.w))
    ok(b.h <= 0.50 * s[2], ("%dx%d height %s"):format(s[1], s[2], b.h))
    eq(b.head, 44)
    ok(b.well >= 74, ("%dx%d well %s"):format(s[1], s[2], b.well))
    local f = Map.board(s[1], s[2], true, true)
    eq(f.head, 44); eq(f.h, 60); eq(f.well, 30)
  end
  -- The folded board is the heading plus the board's padding.
  eq(Map.board(844, 390, true, true).h, 60)
end)
