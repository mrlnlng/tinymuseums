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
