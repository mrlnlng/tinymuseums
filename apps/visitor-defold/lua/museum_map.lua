-- The museum map card: the art in assets/map (1600x1000 art space, y down) and the rooms' tap areas and
-- pin anchors from assets/map/rooms.json. The card always fits the art at its 16:10 aspect. No Defold calls.
local M = {}

M.ART_W, M.ART_H = 1600, 1000
M.ASPECT = M.ART_W / M.ART_H

-- assets/map/rooms.json, in the order the map's legend names them.
M.ROOMS = {
  atelier = { id = "atelier", label = "Atelier", rect = { 96, 286, 748, 190 }, anchor = { 230, 357 } },
  hall = { id = "hall", label = "The hall", rect = { 96, 526, 1148, 244 }, anchor = { 312, 598 } },
  pond = { id = "pond", label = "Lily Pond", rect = { 1260, 446, 220, 368 }, anchor = { 1370, 590 } },
  personal = { id = "personal", label = "Your Room", rect = { 1228, 228, 284, 204 }, anchor = { 1430, 290 } },
}
M.ORDER = { "hall", "atelier", "pond", "personal" }

-- The hall's sub-areas are one place on the map: a tap anywhere in the hall's tile goes to the hall.
M.ALIASES = {
  hall = "hall", entrance = "hall", gallery = "hall", odyssey = "hall", cafe = "hall", giftShop = "hall", ochre = "hall",
  atelier = "atelier", pond = "pond", personal = "personal",
}

-- The hall's tile in its parts, as the art labels them (x, y, w, h in art px, each the floor above its
-- label): a tap on one goes to the hall and on to that spot in it (main/hall.script map_trip,
-- lua/hall_plan.lua spot). Ochre keeps the gift shop's desk: her spot walks up to her and opens her store.
M.SPOTS = {
  entrance = { id = "entrance", label = "Entrance", room = "hall", rect = { 96, 526, 280, 244 } },
  gallery = { id = "gallery", label = "Gallery", room = "hall", rect = { 376, 526, 260, 244 } },
  odyssey = { id = "odyssey", label = "The Odyssey Dash", room = "hall", rect = { 636, 526, 140, 244 } },
  cafe = { id = "cafe", label = "Cafe", room = "hall", rect = { 776, 526, 150, 244 } },
  giftShop = { id = "giftShop", label = "Gift shop", room = "hall", rect = { 926, 526, 154, 244 } },
  ochre = { id = "ochre", label = "Ochre's Art Store", room = "hall", rect = { 1080, 526, 164, 244 } },
}
M.SPOT_ORDER = { "entrance", "gallery", "odyssey", "cafe", "giftShop", "ochre" }

-- A missing map intent is ordinary play. A requested stop that expired or disappeared
-- during a room load must never open the old stop's interaction.
function M.destination(plan, intent, now)
  if intent == nil then return nil end
  if type(intent) ~= "table" or not M.SPOTS[intent.spot] or not tonumber(intent.at)
      or now - tonumber(intent.at) > 30 then return "entrance" end
  local place = require("lua.hall_plan").spot(intent.spot)
  return plan.places[place] and intent.spot or "entrance"
end

-- The room a session room names, or nil when the screen has no pin on this map (the landing page, the
-- Studio).
function M.place(room)
  return room and M.ALIASES[room] or nil
end

-- A room's card rect: the art fitted at 16:10 inside w x h, less pad a side, centred.
function M.fit(w, h, pad)
  pad = pad or 0
  local avail_w, avail_h = math.max(0, w - pad * 2), math.max(0, h - pad * 2)
  local cw = avail_w
  local ch = cw / M.ASPECT
  if ch > avail_h then
    ch = avail_h
    cw = ch * M.ASPECT
  end
  return { x = (w - cw) / 2, y = (h - ch) / 2, w = cw, h = ch }
end

-- Art px (x, y down) to card px.
function M.point(card, x, y)
  return card.x + x / M.ART_W * card.w, card.y + y / M.ART_H * card.h
end

-- A room's (or a hall spot's) tap area in card px.
function M.rect(room, card)
  local r = (type(room) == "table" and room or M.ROOMS[room] or M.SPOTS[room]).rect
  local x, y = M.point(card, r[1], r[2])
  return x, y, r[3] / M.ART_W * card.w, r[4] / M.ART_H * card.h
end

-- A room's pin anchor (the tip of the pin) in card px.
function M.anchor(room, card)
  local a = (type(room) == "table" and room or M.ROOMS[room]).anchor
  return M.point(card, a[1], a[2])
end

-- The room at a card px point, or nil. card may be from M.fit.
function M.room_at(card, x, y)
  local ax = (x - card.x) / card.w * M.ART_W
  local ay = (y - card.y) / card.h * M.ART_H
  if ax < 0 or ay < 0 or ax > M.ART_W or ay > M.ART_H then return nil end
  for _, id in ipairs(M.ORDER) do
    local r = M.ROOMS[id].rect
    if ax >= r[1] and ax <= r[1] + r[3] and ay >= r[2] and ay <= r[2] + r[4] then return id end
  end
  return nil
end

-- The hall spot at a card px point, or nil (outside the hall's tile).
function M.spot_at(card, x, y)
  local ax = (x - card.x) / card.w * M.ART_W
  local ay = (y - card.y) / card.h * M.ART_H
  for _, id in ipairs(M.SPOT_ORDER) do
    local r = M.SPOTS[id].rect
    if ax >= r[1] and ax <= r[1] + r[3] and ay >= r[2] and ay <= r[2] + r[4] then return id end
  end
  return nil
end

-- Your Room is only a signed-in member's: a guest sees the lock and the sign-in line instead of the trip.
function M.locked(room, guest)
  return guest == true and room == "personal"
end

return M
