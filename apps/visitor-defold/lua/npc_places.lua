-- What a room tells the NPCs about its floor, built from the same layout the room draws
-- (apps/web/src/features/npcs/room-places.ts: roomPlaces, hallRoomInfo). No Defold calls.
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

return M
