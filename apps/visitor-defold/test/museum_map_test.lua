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
  for _, art_x in ipairs({ 300, 700, 1050, 1150 }) do
    local x, y = point(card, art_x, 600)
    eq(Map.room_at(card, x, y), "hall", "hall at art x " .. art_x)
  end
  eq(Map.ALIASES.entrance, "hall")
  eq(Map.ALIASES.gallery, "hall")
  eq(Map.ALIASES.cafe, "hall")
  eq(Map.ALIASES.giftShop, "hall")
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
  eq(at(1260, 600), nil) -- the gap between the hall and the pond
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
  near(x, card.x + 236 / 1600 * card.w, 1e-9)
  near(y, card.y + 526 / 1000 * card.h, 1e-9)
  near(w, 988 / 1600 * card.w, 1e-9)
  near(h, 244 / 1000 * card.h, 1e-9)
  local px, py = Map.anchor("pond", card)
  near(px, card.x + 1316 / 1600 * card.w + 94 / 1600 * card.w, 1e-9)
  near(py, card.y + 462 / 1000 * card.h + 128 / 1000 * card.h, 1e-9)
end)

test("museum map: Your Room is locked for a guest only", function()
  ok(Map.locked("personal", true))
  ok(not Map.locked("personal", false))
  ok(not Map.locked("hall", true))
  ok(not Map.locked("personal", nil))
end)
