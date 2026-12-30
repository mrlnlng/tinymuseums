-- lua/museum_map.lua under plain LuaJIT: the art's 16:10 fit and the rooms' tap areas/anchors at
-- several card sizes (a portrait phone, a tablet, a computer, and the art's own 1600x1000 space).
package.path = "./?.lua;" .. package.path
local Map = require "lua.museum_map"

local function point(card, ax, ay) return Map.point(card, ax, ay) end

local SIZES = {
  { name = "portrait phone", w = 358, h = 223.75 },
  { name = "tablet", w = 800, h = 500 },
  { name = "computer", w = 1152, h = 720 },
  { name = "art", w = 1600, h = 1000 },
}

test("museum map: art fits at 16:10 inside the card at every size", function()
  for _, s in ipairs(SIZES) do
    local card = { x = 0, y = 0, w = s.w, h = s.h }
    near(card.w / card.h, Map.ASPECT, 1e-9, s.name)
  end
  local phone = Map.fit(390, 844, 16)
  eq(phone.x, 16)
  near(phone.w, 358, 1e-9) -- full card width on a portrait phone
  near(phone.h, 223.75, 1e-9)
  near(phone.y, (844 - 223.75) / 2, 1e-9)
  local desk = Map.fit(1366, 768, 24)
  near(desk.w, 1152, 1e-9)
  near(desk.h, 720, 1e-9)
  near(desk.x, 107, 1e-9)
  near(desk.y, 24, 1e-9)
  -- A wide, short window: the height sets the width.
  local short = Map.fit(2000, 1000, 8)
  near(short.w / short.h, Map.ASPECT, 1e-9)
  near(short.h, 984, 1e-9)
  near(short.w, 984 * Map.ASPECT, 1e-9)
end)

test("museum map: each room's anchor and centre tap its room at several card sizes", function()
  for _, s in ipairs(SIZES) do
    local card = { x = 0, y = 0, w = s.w, h = s.h }
    for _, id in ipairs(Map.ORDER) do
      local room = Map.ROOMS[id]
      local ax, ay = point(card, room.anchor[1], room.anchor[2])
      eq(Map.room_at(card, ax, ay), id, s.name .. " anchor " .. id)
      local r = room.rect
      local cx, cy = point(card, r[1] + r[3] / 2, r[2] + r[4] / 2)
      eq(Map.room_at(card, cx, cy), id, s.name .. " centre " .. id)
    end
  end
end)

test("museum map: the hall's sub-areas are all the hall", function()
  local card = { x = 0, y = 0, w = 1600, h = 1000 }
  for _, art_x in ipairs({ 160, 560, 910, 1010, 1160 }) do
    local x, y = point(card, art_x, 600)
    eq(Map.room_at(card, x, y), "hall", "hall at art x " .. art_x)
  end
  eq(Map.ALIASES.entrance, "hall")
  eq(Map.ALIASES.gallery, "hall")
  eq(Map.ALIASES.cafe, "hall")
  eq(Map.ALIASES.giftShop, "hall")
  eq(Map.ALIASES.ochre, "hall")
  eq(Map.place("entrance"), "hall")
  eq(Map.place("giftShop"), "hall")
  eq(Map.place("studio"), nil)
  eq(Map.place("landing"), nil)
  eq(Map.place(nil), nil)
end)

test("museum map: taps in the gaps and outside the art name no room", function()
  local card = { x = 10, y = 20, w = 800, h = 500 }
  local function at(ax, ay)
    local x, y = point(card, ax, ay)
    return Map.room_at(card, x, y)
  end
  eq(at(500, 500), nil) -- the gap between the atelier and the hall
  eq(at(1252, 600), nil) -- the gap between the hall and the pond: they are not joined
  eq(at(-1, 500), nil)
  eq(at(1601, 500), nil)
  eq(at(800, -1), nil)
  eq(at(800, 1001), nil)
  -- The card's own edges are inside the art, not a tap on the surrounding scrim.
  eq(Map.room_at(card, card.x, card.y), nil)
end)

test("museum map: rect and anchor follow the fitted card", function()
  local card = Map.fit(390, 844, 16)
  local x, y, w, h = Map.rect("hall", card)
  near(x, card.x + 96 / 1600 * card.w, 1e-9)
  near(y, card.y + 526 / 1000 * card.h, 1e-9)
  near(w, 1148 / 1600 * card.w, 1e-9)
  near(h, 244 / 1000 * card.h, 1e-9)
  local px, py = Map.anchor("pond", card)
  near(px, card.x + 1260 / 1600 * card.w + 110 / 1600 * card.w, 1e-9)
  near(py, card.y + 446 / 1000 * card.h + 144 / 1000 * card.h, 1e-9)
end)

test("museum map: Your Room is locked for a guest only", function()
  ok(Map.locked("personal", true))
  ok(not Map.locked("personal", false))
  ok(not Map.locked("hall", true))
  ok(not Map.locked("personal", nil))
end)

test("museum map: the hall's tile is in six spots, side by side, each going to the hall", function()
  local hall = Map.ROOMS.hall.rect
  local x = hall[1]
  for _, id in ipairs(Map.SPOT_ORDER) do
    local r = Map.SPOTS[id].rect
    eq(r[1], x, id .. " starts where the last spot ended")
    eq(r[2], hall[2], id); eq(r[4], hall[4], id)
    eq(Map.SPOTS[id].room, "hall", id)
    x = r[1] + r[3]
  end
  eq(x, hall[1] + hall[3], "the spots fill the hall's tile")
  for _, s in ipairs(SIZES) do
    local card = { x = 0, y = 0, w = s.w, h = s.h }
    for _, id in ipairs(Map.SPOT_ORDER) do
      local rx, ry, rw, rh = Map.rect(id, card)
      local cx, cy = rx + rw / 2, ry + rh / 2
      eq(Map.spot_at(card, cx, cy), id, s.name .. " spot " .. id)
      eq(Map.room_at(card, cx, cy), "hall", s.name .. " spot " .. id .. " is the hall")
    end
  end
end)

test("museum map: Gallery and The Odyssey Dash's door are where the art draws them", function()
  local card = { x = 0, y = 0, w = 1600, h = 1000 }
  eq(Map.spot_at(card, 506, 612), "gallery") -- the gallery's picture icon
  eq(Map.spot_at(card, 506, 732), "gallery") -- its label
  eq(Map.spot_at(card, 706, 612), "odyssey") -- the fish door icon
  eq(Map.spot_at(card, 706, 758), "odyssey") -- "DASH", its label's second line
  eq(Map.spot_at(card, 851, 612), "cafe")
  eq(Map.spot_at(card, 1003, 612), "giftShop")
  eq(Map.spot_at(card, 1160, 612), "ochre"); eq(Map.spot_at(card, 1160, 758), "ochre")
  eq(Map.spot_at(card, 238, 760), "entrance")
  eq(Map.spot_at(card, 350, 357), nil) -- the atelier is not a hall spot
end)

test("museum map: every spot in the hall is a place on its plan that a visitor can walk to", function()
  local Plan, Floor = require "lua.hall_plan", require "lua.hall_floor"
  local plan = Plan.new { slots = 26, doors = 0 }
  local from = plan.places.entrance
  eq(#Map.SPOT_ORDER, 6)
  for _, id in ipairs(Map.SPOT_ORDER) do
    local at = plan.places[Plan.spot(id)]
    ok(Floor.contains(plan, at.x, at.y), id)
    ok(#Floor.path(plan, from.x, from.y, at.x, at.y) > 0 or at == from, id)
  end
end)

test("museum map: stale or missing destinations return to the entrance", function()
  local Plan = require "lua.hall_plan"
  local plan = Plan.new { slots = 26, doors = 0 }
  eq(Map.destination(plan, nil, 60), nil)
  eq(Map.destination(plan, { spot = "ochre", at = 59 }, 60), "ochre")
  eq(Map.destination(plan, { spot = "ochre", at = 29 }, 60), "entrance")
  eq(Map.destination(plan, { spot = "removed", at = 59 }, 60), "entrance")
  plan.places[Plan.spot("ochre")] = nil
  eq(Map.destination(plan, { spot = "ochre", at = 59 }, 60), "entrance")
end)
