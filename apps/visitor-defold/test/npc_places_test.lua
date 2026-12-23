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

test("npc places: the hall lists every painting, its desks, boards, seat and both doors once", function()
  local layout = { centerX = { 6, 9, 14 }, pedestalX = { 7.5 }, totalLength = 20, giftShopX = 20, cafeX = 14.5, guestBoardX = 16 }
  local info = Places.hall_info(layout, -3.6)
  eq(info.minX, -3.6); eq(info.maxX, 20)
  eq(xs(info, "painting"), "6,9,14"); eq(xs(info, "plinth"), "7.5")
  ok(xs(info, "desk"):find("14.5") and xs(info, "desk"):find("20"))
  ok(xs(info, "board"):find("16")); eq(xs(info, "seat"), tostring(16 - 1.119))
  local names = {}
  for _, p in ipairs(info.places) do if p.kind == "door" then names[#names + 1] = p.name end end
  eq(table.concat(names, ","), "atelier,entrance")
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

test("npc places: the atelier has its gallery door, wardrobe rail and both rooms' paintings", function()
  local A = require "lua.atelier"
  local E = A.ENTRANCE_PX
  local max_x = A.FLOOR.max
  local info = Places.atelier_info(-3.1, max_x)
  eq(info.minX, -3.1); near(info.maxX, max_x, 1e-9)
  eq(xs(info, "door"), "-3.1"); near(tonumber(xs(info, "rail")), A.pano_x(A.WARDROBE_X), 1e-9)
  local px = {}
  for _, p in ipairs(info.places) do if p.kind == "painting" then px[#px + 1] = p.x end end
  eq(#px, 6)
  near(px[1], (E + 560 - 371 - 297) / 198, 1e-9)
  near(px[2], (E + 560 + 148 - 297) / 198, 1e-9)
  near(px[3], (E + 560 + 336 - 297) / 198, 1e-9)
  near(px[4], A.pano_x(A.CORNER_PX + 283), 1e-9)
end)

test("npc places: the pond lists only its gate and ripples, and carries the ground", function()
  local data = {
    min_x = -5.6, max_x = 13, door_x = -5.6,
    spots = { { x = 3 }, { x = 5 } },
    landmarks = {
      { kind = "exit", x = -5.6 },
      { kind = "bounties", x = -2.7, stand_x = -1.8 },
      { kind = "fishmonger", x = 0.6, stand_x = 2.25 },
      { kind = "fishdex", x = 12.6, stand_x = 11.3 },
    },
    ground = { place = function() return { lift = 0, scale = 1 } end },
  }
  local info = Places.pond_info(data)
  eq(xs(info, "door"), "-5.6"); eq(xs(info, "water"), "3,5")
  eq(xs(info, "desk"), ""); eq(xs(info, "board"), "")
  ok(info.ground ~= nil)
end)

test("npc places: pond ripples are nudged back onto the walkable bank", function()
  local area = { outline = { { x = 0, d = 0 }, { x = 10, d = 0 }, { x = 10, d = 0.4 }, { x = 0, d = 0.4 } } }
  local info = Places.pond_info({
    min_x = -1, max_x = 11, door_x = -1, spots = { { x = 3 }, { x = 12 } }, area = area,
    to_floor = function(x, d) return { x = x, d = d } end,
    depth_of = function(p) return p.d end,
  })
  local door = info.places[1]
  eq(door.kind, "door"); near(door.x, 0, 0.001); near(door.d, 0, 0.001)
  for _, p in ipairs(info.places) do
    if p.kind == "water" then ok(p.x <= 10, p.x) end
  end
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
