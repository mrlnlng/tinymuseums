local Map = require "lua.hall_minimap"

-- The web's plan at the entrance (scripts/minimap-web-ref.mjs on the dev server's hall: the entrance and
-- one gallery, the atelier door at -3.6).
local hall_rooms = { { key = "entrance", kind = "entrance", startX = -3.6, endX = 6.75 }, { key = "gallery-1", kind = "gallery", startX = 6.75, endX = 6.75 + 75.968 / 5 } }
local doors = { { id = "atelier", x = -3.6, to = "atelier" }, { id = "hall-pond-1", x = 17.3, to = "pond" } }

test("minimap: the hall below, the fashion area behind it, the passage between (minimap.ts planMap)", function()
  local plan = Map.plan(Map.floors(hall_rooms, doors))
  local want = { { "hall", -18, 44, 51.75 }, { "hall", 33.75, 44, 75.968 }, { "atelier", -46.625, 0, 125 }, { "atelier", 78.375, 0, 58.28283 } }
  eq(#plan.rooms, 4) -- the atelier's two collections draw as one
  for i, w in ipairs(want) do
    local r = plan.rooms[i]
    eq(r.place, w[1]); near(r.x, w[2], 1e-3); near(r.y, w[3]); near(r.w, w[4], 1e-3); eq(r.h, 30)
  end
  eq(#plan.openings, 2); near(plan.openings[1].x, 33.75); near(plan.openings[1].y, 51.5)
  eq(#plan.passages, 1); near(plan.passages[1].x, -10); near(plan.passages[1].y, 30); near(plan.passages[1].h, 14)
  eq(plan.rooms[1].label, "The entrance"); eq(plan.rooms[2].label, "Gallery 1")
  local f = Map.follow(plan, "hall", 0, 153.59, 90)
  near(f.pan_x, 54.625, 1e-3); near(f.pan_y, 8); near(f.pin_x, 54.625, 1e-3); near(f.pin_y, 67)
end)

test("minimap: joined rooms of one kind draw as one; a plan smaller than the window is centred", function()
  local rooms = { { key = "gallery-1", kind = "gallery", startX = 0, endX = 4 }, { key = "gallery-2", kind = "gallery", startX = 4, endX = 8 } }
  local plan = Map.plan({ hall = { rooms = Map.floors(rooms, {}).hall.rooms, doors = {} } })
  eq(#plan.rooms, 1); eq(#plan.rooms[1].keys, 2); near(plan.rooms[1].w, 40)
  near(Map.pan_to(20, 153.59, 0, 40, 8), (153.59 - 40) / 2)
  eq(Map.room_at(rooms, -5).key, "gallery-1"); eq(Map.room_at(rooms, 99).key, "gallery-2")
  local r = Map.brighter(249 / 255, 207 / 255, 219 / 255)
  eq(r, 1)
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
