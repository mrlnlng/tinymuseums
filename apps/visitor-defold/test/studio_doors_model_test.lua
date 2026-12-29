-- The doors' model (lua/studio_doors_model.lua): the core checkDoors rules, pairs and free spots,
-- and the hall layout the wall draws (packages/core/src/rooms/doors.ts,
-- apps/web/src/features/hall/scene/layout.ts).
package.path = "./?.lua;" .. package.path
local M = require "lua.studio_doors_model"

local function door(over)
  local d = {
    id = "atelier", room = "hall", x = -9.1, label = "Costume Atelier", style = "gallery", scale = 1,
    to = "atelier", toDoor = "gallery", under = false, guide = nil,
  }
  for k, v in pairs(over or {}) do d[k] = v end
  return d
end

local function base()
  local list = {
    door(),
    door({ id = "gallery", room = "atelier", x = -3.1, label = "To the hall", to = "hall", toDoor = "atelier" }),
    door({ id = "hall", room = "pond", x = -5.6, label = "To the museum", style = "forest", to = "hall" }),
  }
  list[3].toDoor = nil
  return list
end

-- A door with no partner (a nil field cannot be written through a table constructor's override).
local function loose(over)
  local d = door(over)
  d.toDoor = nil
  return d
end

local function state(over)
  local s = {
    rooms = M.DOOR_ROOMS,
    styles = M.DOOR_STYLES,
    limits = M.LIMITS,
    doors = base(),
    published = base(),
    paintings = {},
    room = "hall",
  }
  for k, v in pairs(over or {}) do s[k] = v end
  return s
end

test("doors model: the web's constants and the door's width", function()
  eq(M.DOOR_ROOMS[1].id, "hall")
  eq(M.DOOR_ROOMS[1].minX, -9.1)
  eq(M.DOOR_ROOMS[1].maxX, 2000)
  eq(M.DOOR_ROOMS[2].maxX, 10.6)
  eq(M.DOOR_ROOMS[3].minX, -5.6)
  eq(#M.DOOR_STYLES, 3)
  near(M.door_width({ style = "gallery", scale = 1 }), 2.8 * 1112 / 1590, 1e-9)
  near(M.door_width({ style = "front", scale = 0.5 }), 2.8 * 0.5 * 633 / 858, 1e-9)
  eq(M.door_name({ label = "", to = "pond" }), "To pond")
  eq(M.door_name({ label = nil, to = "pond" }), "To pond")
  eq(M.is_fixed({ id = "hall", room = "pond" }), true)
  eq(M.is_fixed({ id = "hall", room = "hall" }), false)
end)

test("doors model: the built museum passes the core checks; a broken pair or a moved fixed door does not", function()
  local s = state()
  local doors, reason = M.check(s, base())
  ok(doors, reason)
  eq(#doors, 3)

  local unpaired = base()
  unpaired[1].toDoor = nil
  eq(M.check(s, unpaired), nil)
  local _, reason2 = M.check(s, unpaired)
  -- A door with no partner may stand on its own, but its partner points at it and breaks the pairing.
  eq(reason2, "unpaired")

  local fixed = base()
  fixed[3].x = -4
  local _, reason3 = M.check(s, fixed)
  eq(reason3, "fixed_door")

  local duplicated = base()
  duplicated[2].id = "atelier"
  local _, reason4 = M.check(s, duplicated)
  eq(reason4, "duplicate_id")
end)

test("doors model: a sign over 40 letters, a size out of range and a guide outside the hall are bad doors", function()
  local s = state()
  local long = base()
  long[1].label = string.rep("x", 41)
  local _, reason = M.check(s, long)
  eq(reason, "bad_door")

  local huge = base()
  huge[1].scale = 1.7
  eq(select(2, M.check(s, huge)), "bad_door")

  local guided = base()
  guided[2].guide = { npc = "opal", lines = { "hello" } }
  eq(select(2, M.check(s, guided)), "bad_door")

  local hall_guide = base()
  hall_guide[1].guide = { npc = "opal", lines = { " hello ", " again " } }
  local checked = M.check(s, hall_guide)
  ok(checked)
end)

test("doors model: freeSpot keeps a door clear of the others, nearest the wanted x", function()
  local s = state()
  local doors = { door({ id = "a", x = 0, style = "gallery", scale = 1 }) }
  local spot = M.free_spot(s, doors, "hall", 0)
  ok(spot)
  -- 0 itself is taken, so the nearest free spot is past the door's half-width plus the gap.
  ok(math.abs(spot) >= M.door_width(doors[1]) / 2 + M.DOOR_GAP - 1e-6)
  eq(M.free_spot(s, {}, "hall", 0.123), 0.12)
  eq(M.free_spot(s, {}, "hall", -100), -9.1)
end)

test("doors model: addPassage makes both doors, labels them for the other room and picks the style", function()
  local s = state()
  local doors, made = M.add_passage(s, "hall", "atelier", 2)
  ok(doors, made and made[1] and made[1].id)
  eq(#doors, 5)
  local added = doors[#doors - 1]
  local back = doors[#doors]
  eq(added.room, "hall")
  eq(added.to, "atelier")
  eq(added.label, "To the fashion area")
  eq(added.toDoor, back.id)
  eq(added.style, "gallery")
  eq(back.room, "atelier")
  eq(back.to, "hall")
  eq(back.toDoor, added.id)
  eq(back.label, "To the hall")
  eq(added.id, "hall-atelier-1")
  eq(back.id, "atelier-hall-1")
end)

test("doors model: a new door to the pond is the forest gate, and the gate's way back is not duplicated", function()
  local s = state()
  local doors, made = M.add_passage(s, "hall", "pond", 2)
  ok(doors)
  eq(#made, 1)
  eq(#doors, 4)
  eq(made[1].style, "forest")
  eq(made[1].toDoor, nil)
  eq(made[1].label, "To the pond")
end)

test("doors model: removeDoor takes the partner too, never the fixed gate", function()
  local s = state()
  local kept = M.remove_door(s, "atelier")
  eq(#kept, 1)
  eq(kept[1].id, "hall")

  local untouched = M.remove_door(s, "hall")
  eq(#untouched, 3)
  eq(untouched[3].id, "hall")
end)

test("doors model: editDoor moves one door and rejects a step onto its neighbour", function()
  local s = state({ doors = {
    loose({ id = "one", x = 0 }),
    loose({ id = "two", x = 5 }),
    loose({ id = "hall", room = "pond", x = -5.6, style = "forest", to = "hall", label = "To the museum" }),
  } })
  s.doors[1].toDoor, s.doors[2].toDoor = nil, nil
  local edited = M.edit_door(s, "one", { x = 1 })
  eq(edited[1].x, 1)
  local none, _, reason = M.edit_door(s, "one", { x = 4 })
  eq(none, nil)
  eq(reason, "too_close")
  local missing, _, why = M.edit_door(s, "nope", { x = 0 })
  eq(missing, nil)
  eq(why, "unknown_door")
end)

test("doors model: the hall layout matches computeLayout's painting centres and gift shop", function()
  local s = state({ doors = {} })
  local hall = M.compute_hall(s, {}, {})
  near(hall.total_length, 20.375, 1e-9)
  near(hall.guest_board_x, 8.525, 1e-9)
  near(hall.cafe_x, 14.725, 1e-9)
  near(hall.gift_shop_x, 20.375, 1e-9)
  eq(#hall.center_x, 0)

  -- A door standing between paintings moves them aside by the door's half-width plus clearance.
  local door_span = M.door_width({ style = "gallery", scale = 1 }) / 2 + M.DOOR_CLEARANCE
  local with_door = M.compute_hall(s, { loose({ id = "block", x = 8 }) }, { { w = 2, h = 1 } })
  near(with_door.center_x[1], 8 + door_span + 2 * M.PIECE_SCALE / 2, 1e-6)
  -- The Fun Zone and then the café start after that painting.
  local zone = with_door.center_x[1] + 2 * M.PIECE_SCALE / 2
  near(with_door.guest_board_x, zone + 1.775, 1e-6)
  near(with_door.cafe_x, zone + 1.775 + 2.8 + 3.4, 1e-6)
end)

-- The same numbers are in apps/web/src/features/studio/game-hall.test.ts: both editors and the game agree.
test("doors model: a door set under a painting stands under that painting in the game", function()
  local paintings = { { title = "Jiji Learns to Fish", w = 2.0525 }, { title = "Totoro's Starry Night", w = 2.0525 }, { title = "Mononoke's Meadow", w = 2.9 } }
  for i = 4, 14 do paintings[i] = { title = "p" .. i, w = i % 3 == 0 and 2.9 or 2.0525 } end
  local pond = loose({ id = "pond", room = "hall", x = 22.35, under = true, style = "forest", scale = 0.3 })
  local hall = M.compute_hall(state({ doors = {} }), { pond }, paintings)
  for i, x in ipairs({ 8.0636, 16.5989, 20.9685, 28.7131, 32.5403, 42.5099, 46.8795, 50.7067, 55.0763, 59.4459, 63.2731, 67.6427, 72.0123, 75.8395 }) do near(hall.center_x[i], x, 1e-3) end
  near(hall.guest_board_x, 24.5995, 1e-3); near(hall.cafe_x, 37.2539, 1e-3); near(hall.gift_shop_x, 79.4031, 1e-3)
  near(hall.odyssey_x, 10.8169, 1e-3)
  eq(hall.lift[2], 0); ok(hall.lift[3] > 0, "Mononoke's Meadow hangs over the pond door")
end)

test("doors model: a painting over a door hangs higher, and only a hall door can stand under one", function()
  local s = state({ doors = {} })
  local under = loose({ id = "under", x = 7, under = true, scale = 1 })
  local hall = M.compute_hall(s, { under }, { { w = 2, h = 1 } })
  -- The painting stays at its usual place (6.75 + half of 2 * 1.28): an under-door does not block it.
  near(hall.center_x[1], 6.75 + 2 * M.PIECE_SCALE / 2, 1e-9)
  near(hall.lift[1], M.HALL_DOOR_FOOT + M.DOOR_HEIGHT + M.UNDER_ROOM - M.DISPLAY_BOTTOM_Y, 1e-9)

  local bad = base()
  bad[2].under = true
  eq(select(2, M.check(s, bad)), "bad_door")
end)

test("doors model: the wall range runs past the gift shop, and past a door dragged beyond it", function()
  local s = state({ doors = {}, paintings = {} })
  local range = M.range(s, "hall")
  near(range.min, -9.1, 1e-9)
  near(range.max, 20.375 + 2, 1e-9)

  s.doors = { loose({ id = "far", room = "hall", x = 40 }) }
  range = M.range(s, "hall")
  near(range.max, 40 + M.door_width(s.doors[1]) + 2, 1e-9)
  eq(M.range(s, "atelier").max, 10.6)
  eq(M.range(s, "pond").min, -5.6)

  eq(M.clamp_x(s, "hall", -100), -9.1)
  eq(M.clamp_x(s, "atelier", 100), 10.6)
end)

test("doors model: anchors are checked as the server checks a save, on the shared cases", function()
  local file = assert(io.open("test/hall-doors-cases.json", "rb"))
  local source = file:read("*a"):gsub("%[", "{"):gsub("%]", "}"):gsub('"([%w-]+)"%s*:', '["%1"] =')
  file:close()
  for _, c in ipairs(assert(loadstring("return " .. source))().cases) do
    local doors = { base()[3] }
    for i, record in ipairs(c.doors) do
      doors[#doors + 1] = loose({ id = record.id, to = record.to, x = (i - 1) * 5, anchorId = record.anchorId })
    end
    local checked, reason = M.check(state(), doors)
    eq(reason, c.save, c.name)
    eq(checked ~= nil, c.save == nil, c.name)
  end
  local list = base()
  list[2].anchorId = "door-0"
  eq(select(2, M.check(state(), list)), "bad_anchor", "only a hall door stands at an anchor")
end)

test("doors model: the floor plan always offers a free annex place, up to the most doors there can be", function()
  local function spots(...)
    local placed = {}
    for _, anchor in ipairs({ ... }) do placed[#placed + 1] = { anchor = anchor } end
    return M.plan_anchors(placed)
  end
  eq(table.concat(spots(), " "), "atelier pond door-0 door-1 door-2")
  eq(#spots("door-4"), 8)
  eq(#spots("door-0", "door-1", "door-2"), 8)
  local all = {}
  for n = 0, 23 do all[#all + 1] = "door-" .. n end
  eq(#spots(unpack(all)), 26)
end)
