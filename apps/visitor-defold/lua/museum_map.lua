-- The museum map card: the art in assets/map (1600x1000 art space, y down) and the rooms' tap areas and
-- pin anchors from assets/map/rooms.json. The card always fits the art at its 16:10 aspect. No Defold calls.
local M = {}

M.ART_W, M.ART_H = 1600, 1000
M.ASPECT = M.ART_W / M.ART_H

-- assets/map/rooms.json, in the order the map's legend names them.
M.ROOMS = {
  atelier = { id = "atelier", label = "Atelier", rect = { 236, 286, 748, 190 }, anchor = { 490, 357 } },
  hall = { id = "hall", label = "The hall", rect = { 236, 526, 988, 244 }, anchor = { 452, 598 } },
  pond = { id = "pond", label = "Lily Pond", rect = { 1316, 462, 188, 340 }, anchor = { 1410, 590 } },
  personal = { id = "personal", label = "Your Room", rect = { 1166, 258, 308, 202 }, anchor = { 1380, 320 } },
}
M.ORDER = { "hall", "atelier", "pond", "personal" }

-- The hall's sub-areas are one place on the map: a tap anywhere in the hall's tile goes to the hall.
M.ALIASES = {
  hall = "hall", entrance = "hall", gallery = "hall", cafe = "hall", giftShop = "hall",
  atelier = "atelier", pond = "pond", personal = "personal",
}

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

-- A room's tap area in card px.
function M.rect(room, card)
  local r = (type(room) == "table" and room or M.ROOMS[room]).rect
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

-- Your Room is only a signed-in member's: a guest sees the lock and the sign-in line instead of the trip.
function M.locked(room, guest)
  return guest == true and room == "personal"
end

return M
