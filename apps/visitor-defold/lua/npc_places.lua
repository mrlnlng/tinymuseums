-- What a room tells the NPCs about its floor, built from the same layout the room draws
-- (apps/web/src/features/npcs/room-places.ts: roomPlaces, hallRoomInfo). No Defold calls.
local Floor = require "lua.floor"
local M = {}

-- How far inside the floor each end place stands; an end this close to a door would leave the NPC
-- in the doorway.
local END_INSET, DOOR_CLEARANCE = 0.6, 1.5
-- config.ts lobby (startX, booth.x, sign.x, post.x) and guestBoard.seat.dx.
local LOBBY = { startX = 0, booth = 4.39, sign = 0.165, post = 6.1, minX = -3.6 }
local SEAT_DX = -1.119

-- Sorted, clipped places plus the two floor ends, skipping an end beside a door.
function M.room_places(min_x, max_x, places)
  local kept, doors = {}, {}
  for _, p in ipairs(places) do
    if p.x == p.x and p.x > -math.huge and p.x < math.huge and p.x >= min_x and p.x <= max_x then
      local c = { x = p.x, kind = p.kind, name = p.name, d = p.d }
      kept[#kept + 1] = c
      if c.kind == "door" then doors[#doors + 1] = c end
    end
  end
  if max_x - min_x >= END_INSET * 2 then
    for _, x in ipairs({ min_x + END_INSET, max_x - END_INSET }) do
      local by_door = false
      for _, d in ipairs(doors) do if math.abs(d.x - x) < DOOR_CLEARANCE then by_door = true end end
      if not by_door then kept[#kept + 1] = { x = x, kind = "end" } end
    end
  end
  table.sort(kept, function(a, b)
    if a.x ~= b.x then return a.x < b.x end
    if a.kind ~= b.kind then return a.kind < b.kind end
    return (a.name or "") < (b.name or "")
  end)
  return { minX = min_x, maxX = max_x, places = kept }
end

-- The hall's live layout (lua/layout.lua), with its entrance where a visitor from outside appears.
function M.hall_info(layout, atelier_x)
  local places = {
    { x = atelier_x, kind = "door", name = "atelier" },
    { x = LOBBY.startX, kind = "door", name = "entrance" },
  }
  for _, x in ipairs(layout.centerX) do places[#places + 1] = { x = x, kind = "painting" } end
  for _, x in ipairs(layout.pedestalX) do places[#places + 1] = { x = x, kind = "plinth" } end
  places[#places + 1] = { x = LOBBY.booth, kind = "desk" }
  places[#places + 1] = { x = LOBBY.sign, kind = "board" }
  places[#places + 1] = { x = LOBBY.post, kind = "board" }
  if layout.cafeX then places[#places + 1] = { x = layout.cafeX, kind = "desk" } end
  if layout.giftShopX then places[#places + 1] = { x = layout.giftShopX, kind = "desk" } end
  if layout.guestBoardX then
    places[#places + 1] = { x = layout.guestBoardX, kind = "board" }
    places[#places + 1] = { x = layout.guestBoardX + SEAT_DX, kind = "seat" }
  end
  return M.room_places(LOBBY.minX, layout.totalLength, places)
end

-- atelier-layout.ts in the mock's pixels (CONFIG.atelier.mock): ENTRANCE.endX 1497, one collection room
-- two swags wide; ROOM_TEMPLATE's walls and portrait. atelierX(px) = (px - 297) / 198.
local function atelier_x(px) return (px - 297) / 198 end
local WARDROBE_X, ROOM_CENTER = atelier_x(1100), 1497 + 560
local ATELIER_PAINTINGS = { ROOM_CENTER - 371, ROOM_CENTER + 148, ROOM_CENTER + 336 }

-- Each collection's wall paintings, its wardrobe rail and the door back to the hall (atelierRoomInfo).
-- max_x is CONFIG.atelier.max - 0.45 (lua/atelier.lua FLOOR.max).
function M.atelier_info(door_x, max_x)
  local places = { { x = door_x, kind = "door", name = "gallery" }, { x = WARDROBE_X, kind = "rail" } }
  for _, px in ipairs(ATELIER_PAINTINGS) do places[#places + 1] = { x = atelier_x(px), kind = "painting" } end
  return M.room_places(door_x, max_x, places)
end

-- The bank spots and the gate (pondRoomInfo). Only Wade works the pond; the visitor's shop counter
-- and boards are not NPC places, and Marlow's stall is drawn by the room itself.
local function pond_place(data, place)
  if not data.area then return place end
  local at = data.to_floor(place.x, place.d or 0)
  if Floor.contains(data.area, at) then return place end
  local near = Floor.nearest_inside(data.area, at)
  place.x, place.d = near.x, data.depth_of(near)
  return place
end
function M.pond_info(data)
  -- Wade is the pond's only NPC: its places are the gate and the ripples he works, not the
  -- visitor's bait-shop counter or noticeboards (Marlow stands at his stall separately).
  local places = { pond_place(data, { x = data.door_x, kind = "door", name = "hall", d = 0 }) }
  for _, spot in ipairs(data.spots or {}) do places[#places + 1] = pond_place(data, { x = spot.x, kind = "water", d = 0 }) end
  local info = M.room_places(data.min_x, data.max_x, places)
  if data.ground then info.ground = data.ground end
  return info
end

-- personal/room.ts PERSONAL_FURNITURE: the cozy props that give an NPC somewhere to sit or work.
local PERSONAL_FURNITURE = {
  chair = "seat", armchair = "seat", ["pillow-blue"] = "seat", ["pillow-red"] = "seat",
  ["round-table"] = "desk", ["side-table"] = "desk", cabinet = "desk", cubby = "desk",
  mirror = "board", shelf = "board", ["wall-shelf"] = "board", ["wall-hooks"] = "board",
}

-- The staff who stand in the owner's personal room (docs/staff-storyline.md): Gus by the Decorate/
-- shop end, Ned and Juno beside him, and Percy on the mailbox side, clear of the door and the broom
-- by it (the broom stands at x = 2.25 and must keep its tap). The three are one cel apart so each has
-- its own tap; Percy is only drawn when a letter waits (the caller decides that from lua/letters.lua).
local STAFF_GAP = 1.1
function M.personal_staff(info)
  local min_x, max_x = info.minX, info.maxX
  local right = max_x - 1.6
  local percy = math.min(max_x - 1.0, min_x + 2.6)
  return {
    { id = "bram", x = right },
    { id = "bun", x = right - STAFF_GAP },
    { id = "button", x = right - 2 * STAFF_GAP },
    { id = "percy", x = percy },
  }
end

-- A personal room's doors and the furniture that gives an NPC somewhere to sit or work (personalRoomInfo).
function M.personal_info(data)
  local places = {}
  for name, door in pairs(data.doors or {}) do places[#places + 1] = { x = door.x, kind = "door", name = name } end
  for _, p in ipairs(data.placements or {}) do
    if p.kind == "prop" then
      local kind = PERSONAL_FURNITURE[p.ref]
      if kind then places[#places + 1] = { x = p.x, kind = kind } end
    end
  end
  return M.room_places(data.min_x, data.max_x, places)
end

return M
