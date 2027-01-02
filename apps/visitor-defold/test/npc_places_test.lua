-- lua/npc_places.lua and lua/npc_cast.lua against the web's room-places.test.ts and places.test.ts cases.
local Places = require "lua.npc_places"
local Cast = require "lua.npc_cast"

local function xs(info, kind)
  local out = {}
  for _, p in ipairs(info.places) do if not kind or p.kind == kind then out[#out + 1] = p.x end end
  return table.concat(out, ",")
end

test("npc places: clipped to the floor, sorted by x, deterministic", function()
  local input = { { x = 8, kind = "painting" }, { x = -3, kind = "door", name = "left" }, { x = 2, kind = "desk" },
    { x = 2, kind = "board" }, { x = 12, kind = "painting" } }
  local info = Places.room_places(-3, 10, input)
  eq(info.minX, -3); eq(info.maxX, 10)
  eq(xs(info), "-3,2,2,8,9.4")
  eq(info.places[2].kind, "board") -- ties by kind
  eq(xs(info, "door"), "-3"); eq(info.places[1].name, "left")
  eq(xs(Places.room_places(-3, 10, input)), xs(info))
end)

test("npc places: an end near a door is skipped; no doors keeps both ends", function()
  eq(xs(Places.room_places(0, 10, { { x = 9.9, kind = "door", name = "right" } }), "end"), "0.6")
  eq(xs(Places.room_places(0, 10, {}), "end"), "0.6,9.4")
end)

test("npc places: each room has a door and an end, and every resident has a room with work", function()
  for room, kinds in pairs(Cast.ROOM_KINDS) do
    ok(Cast.has(kinds, "door") and Cast.has(kinds, "end"), room)
  end
  for _, id in ipairs(Cast.RESIDENT_IDS) do
    local any = false
    for _, kinds in pairs(Cast.ROOM_KINDS) do
      for _, k in ipairs(kinds) do any = any or Cast.has(Cast.JOBS[id].visits, k) end
    end
    ok(any, id)
  end
end)

test("npc cast: the idle timeline holds neutral, breathes and blinks once per 3.2 s", function()
  eq(Cast.idle_cel(0), 0); eq(Cast.idle_cel(700), 1); eq(Cast.idle_cel(1500), 2); eq(Cast.idle_cel(2450), 3)
  eq(Cast.idle_cel(3200 + 700), 1)
  eq(Cast.member("pip").anchorX, 146)
  ok(not pcall(Cast.member, "nobody"))
end)

test("npc places: a personal room lists its hall door and only the seats, desks and boards", function()
  local info = Places.personal_info({
    doors = { hall = { x = 1.0 } }, min_x = 0.6, max_x = 19.4,
    placements = {
      { kind = "prop", ref = "chair", x = 4 }, { kind = "prop", ref = "round-table", x = 8 },
      { kind = "prop", ref = "mirror", x = 12 }, { kind = "prop", ref = "plant", x = 6 },
      { kind = "mess", ref = "dust", x = 7 },
    },
  })
  eq(xs(info, "door"), "1"); eq(xs(info, "seat"), "4"); eq(xs(info, "desk"), "8"); eq(xs(info, "board"), "12")
  eq(xs(info, "end"), "18.8")
  eq(#info.places, 5)
end)

test("npc places: Gus alone lives in the personal room; Juno comes only to build", function()
  local info = Places.personal_info({ doors = { hall = { x = 1.0 } }, min_x = 0.6, max_x = 12 - 0.6 })
  local alone = Places.personal_staff(info)
  eq(#alone, 1); eq(alone[1].id, "bram")
  eq(#Places.personal_staff(info, false), 1)
  local crew = Places.personal_staff(info, true)
  eq(#crew, 2); eq(crew[2].id, "button")
end)

test("npc places: the personal room's staff stand inside it, apart, and off the door", function()
  for _, width in ipairs({ 12, 15, 17.5, 20 }) do
    local info = Places.personal_info({ doors = { hall = { x = 1.0 } }, min_x = 0.6, max_x = width - 0.6 })
    local staff = Places.personal_staff(info, true)
    eq(#staff, 2, "the room holds only Gus and Juno")
    local ids, xs_ = {}, {}
    for i, s in ipairs(staff) do
      ids[i] = s.id; xs_[i] = s.x
      ok(s.x > info.minX and s.x < info.maxX, s.id .. " inside " .. width)
      ok(math.abs(s.x - 1.0) > 1.0, s.id .. " clear of the door")
      if i > 1 then ok(s.x < xs_[i - 1], s.id .. " stands left of the face before it") end
    end
    eq(table.concat(ids, ","), "bram,button")
    near(xs_[1] - xs_[2], 1.1, 1e-9)
  end
end)
