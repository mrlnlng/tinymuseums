-- The museum map card: where its parts go, and the trips it offers beside the hall's own rooms, which it draws from the
-- live plan (lua/hall_minimap.lua). No Defold calls.
local Map = require "lua.hall_minimap"
local M = {}

-- The hall's stops that a trip can name in Session.map_spot (main/hall.script map_trip_step, lua/hall_plan.lua spot).
-- Ochre's walks up to her and opens her store.
M.SPOTS = { entrance = true, gallery = true, odyssey = true, cafe = true, giftShop = true, ochre = true }

-- Anchor each trip to its place in the live plan. Paired doors run left to right in each room.
M.PLACES = {
  { id = "personal", anchor = "home", room = "personal", label = "Your Room", picture = "member-door", aspect = 515 / 813 },
  { id = "atelier", anchor = "atelier", room = "atelier", label = "Atelier", picture = "gallery-door", aspect = 716 / 1024 },
  { id = "odyssey", anchor = "odyssey", room = "hall", spot = "odyssey", label = "Odyssey Dash", picture = "odyssey-door", aspect = 501 / 640 },
  { id = "lily-pond", anchor = "pond", room = "pond", label = "Lily Pond", picture = "pond-forest-door", aspect = 490 / 640 },
  { id = "ochre", anchor = "ochre", room = "hall", spot = "ochre", label = "Ochre’s store", picture = "gift", aspect = 193 / 185 },
}

-- Leave the room name, centre and visitor pin clear above the pictures. Keep a full target
-- of breathing space for the room on narrow tiles, even when there is only one door.
local function doors(map, px)
  local places, target = {}, 44 * px
  for _, p in ipairs(M.PLACES) do
    local at = map.plan.places[p.anchor]
    local tile = at and Map.tile_at(map, at.x, at.y)
    if tile and tile.h >= 3 * target and tile.w >= 3 * target then
      tile.doors = tile.doors or {}
      local door = { id = p.id, place = p, tile = tile }
      table.insert(tile.doors, door)
      table.insert(places, door)
    end
  end
  for _, t in ipairs(map.tiles) do
    if t.doors then
      local count = #t.doors
      local step = math.min(104 * px, (t.w - 20 * px) / count)
      for i, d in ipairs(t.doors) do
        d.w, d.h = step - 8 * px, math.min(62 * px, t.h / 3)
        d.x = t.x + t.w / 2 + (i - (count + 1) / 2) * step - d.w / 2
        d.y = t.y + t.h - d.h - math.min(20 * px, t.h * 0.105)
      end
    end
  end
  return places
end

-- A missing map intent is ordinary play. A requested stop that expired or disappeared
-- during a room load must never open the old stop's interaction.
function M.destination(plan, intent, now)
  if intent == nil then return nil end
  if type(intent) ~= "table" or not M.SPOTS[intent.spot] or not tonumber(intent.at)
      or now - tonumber(intent.at) > 30 then return "entrance" end
  local place = require("lua.hall_plan").spot(intent.spot)
  return plan.places[place] and intent.spot or "entrance"
end

-- Your Room is only a signed-in member's: a guest sees the lock and the sign-in line instead of the trip.
function M.locked(room, guest) return guest == true and room == "personal" end

function M.where(tile)
  if not tile then return "Tap a room to go there." end
  return "You are in the " .. tile.name .. (tile.place.floor == 2 and ", upstairs." or ", ground floor.")
end

M.HEADER, M.PAD, M.LEAST = 48, 8, 40

-- The card in a w x h screen, its safe edges off: `px` is how many layout px one CSS px is, so that what is tapped is never
-- smaller than M.LEAST CSS px. `make(w, h, wide, least)` lays the plan out for a window of that size.
function M.card(w, h, safe, px, make)
  local least, pad = M.LEAST * px, M.PAD
  local left, top = (safe.left or 0) + 8, (safe.top or 0) + 8
  local room_w, room_h = w - left - (safe.right or 0) - 8, h - top - (safe.bottom or 0) - 8
  local cw = math.min(room_w, w > h and 1360 or 760)
  local fixed = pad * 2 + M.HEADER
  local map = make(cw - pad * 2, room_h - fixed, w > h, least)
  local ch = math.min(room_h, fixed + map.h)
  map.view_h = ch - fixed
  local card = { x = left + (room_w - cw) / 2, y = top + (room_h - ch) / 2, w = cw, h = ch, map = map }
  card.close = { id = "close", x = card.x + cw - 44 - 4, y = card.y + 6, w = 44, h = 44 }
  card.window = { x = card.x + pad, y = card.y + pad + M.HEADER, w = map.view_w, h = map.view_h }
  card.places = doors(map, px)
  return card
end

return M
