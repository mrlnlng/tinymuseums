-- What a room tells the NPCs about its floor, built from the same layout the room draws
-- (apps/web/src/features/npcs/room-places.ts: roomPlaces, hallRoomInfo). No Defold calls.
local Floor = require "lua.floor"
local Cast = require "lua.npc_cast"
local Booth = require "lua.booth"
local M = {}

-- How far inside the floor each end place stands; an end this close to a door would leave the NPC
-- in the doorway.
local END_INSET, DOOR_CLEARANCE = 0.6, 1.5
-- config.ts lobby (startX, booth.x, sign.x, post.x) and guestBoard.seat.dx.
local LOBBY = { startX = 0, booth = 4.39, sign = 0.165, post = 6.1, minX = -9.1 }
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
  local info = M.room_places(LOBBY.minX, layout.totalLength, places)
  info.pass_by = { Booth.X - 2.9, Booth.X + 2.9 } -- they cross the photo booth to the atelier door but never stop in it
  return info
end

-- The atelier's places come from lua/atelier.lua: the wardrobe's rail where it stands in the owner's mock, and
-- the first collection room's paintings in the older mock's pixels (atelier-layout.ts), which begins where
-- the entrance ends. atelierX(px) = (px - 297) / 198.
local Atelier = require "lua.atelier"
local function atelier_x(px) return (px - 297) / 198 end
local WARDROBE_X, ROOM_CENTER = Atelier.pano_x(Atelier.WARDROBE_X), Atelier.ENTRANCE_PX + 560
local CORNER_PAINTINGS = { 283, 520, 693 } -- Cheese's Corner, in the artist's mock's pixels
local ATELIER_PAINTINGS = { ROOM_CENTER - 371, ROOM_CENTER + 148, ROOM_CENTER + 336 }

-- Each collection's wall paintings, its wardrobe rail and the door back to the hall (atelierRoomInfo).
-- max_x is CONFIG.atelier.max - 0.45 (lua/atelier.lua FLOOR.max).
function M.atelier_info(door_x, max_x)
  local places = { { x = door_x, kind = "door", name = "gallery" }, { x = WARDROBE_X, kind = "rail" } }
  for _, px in ipairs(ATELIER_PAINTINGS) do places[#places + 1] = { x = atelier_x(px), kind = "painting" } end
  for _, px in ipairs(CORNER_PAINTINGS) do places[#places + 1] = { x = Atelier.pano_x(Atelier.CORNER_PX + px), kind = "painting" } end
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

-- The staff who wander the owner's personal room (docs/staff-storyline.md): Gus, and Ned and Juno while they
-- build, pick a seat, desk or board to work at, or stroll into the open. They start one cel apart so each
-- has its own tap, and keep that spacing as they walk. Percy stays in the galleries: the room's mailbox
-- re-reads the letters he has already delivered.
local STAFF_GAP = 1.1
local function staff_job(id, visits, stroll)
  local base = Cast.JOBS[id]
  -- roam = 0: a staff face never heads for the door. stroll is the chance to choose open floor over
  -- furniture, so a stop is sometimes a seat/desk/board and sometimes just a spot to idle on.
  return { visits = visits, order = "errand", dwell = base.dwell, emote = base.emote, meet = base.meet,
    stand = base.stand, roam = 0, stroll = stroll, keep_out = true, gap = 0.75, staff = true }
end
local STAFF_JOBS = {
  bram = staff_job("bram", { "desk", "board", "seat" }, 0.35),
  button = staff_job("button", { "board", "seat" }, 0.4),
}
-- Gus lives in the room. Juno only comes in (`builders`) while she builds the furniture the owner
-- has just bought, then leaves again. Ned is now Ochre, the paint seller, and keeps the hall's shop.
function M.personal_staff(info, builders)
  local right = info.staffMaxX or (info.maxX - 1.6)
  local out = { { id = "bram", x = right, job = STAFF_JOBS.bram, wanders = true } }
  if builders then
    out[#out + 1] = { id = "button", x = right - STAFF_GAP, job = STAFF_JOBS.button, wanders = true }
  end
  return out
end
M.BUILDERS_SECONDS = 14

-- Hall keepers stand at a fixed post and never wander: `at` is the hall layout field of the desk they
-- keep, dx their offset from it, facing the way they face until a visitor talks to them.
-- The podium is 198 by 284 pixels, with its countertop at row 50 below the microphone.
M.SOTHEBYS_DESK = { dx = 2.55, foot_y = -0.53, h = 0.74, aspect = 198 / 284, top_at = 1 - 50 / 284 }
local podium = M.SOTHEBYS_DESK
M.HALL_KEEPERS = {
  { id = "bun", at = "giftShopX", dx = 0.09, facing = -1, floor_y = 0.85, counter_top = 1.1 },
  { id = "sprig", at = "guestBoardX", dx = podium.dx, facing = -1, floor_y = -0.08,
    counter_top = podium.foot_y + podium.h * podium.top_at },
  -- Percy waits just inside the Museum Entrance door (the hall's x = LOBBY.startX), turned to the door.
  { id = "percy", x = LOBBY.startX + 0.9, facing = -1 },
}
-- Wade keeps a fixed post beside the fish journal's stump (lua/pondwalk.lua fishdex: x 12.6, visitors stand at
-- 11.3), looking at the journal, instead of wandering the bank.
M.POND_KEEPERS = { { id = "moss", x = 10.2, facing = 1 } }
-- The atelier's only face is Percy, at a fixed post by the wardrobe rail.
function M.atelier_keepers()
  return { { id = "percy", x = WARDROBE_X + 0.9, facing = -1, wanders = false } }
end
function M.pond_keepers()
  local out = {}
  for _, k in ipairs(M.POND_KEEPERS) do out[#out + 1] = { id = k.id, x = k.x, facing = k.facing, wanders = false } end
  return out
end
-- Keepers are never also drawn from the shared schedule.
M.KEEPER_IDS = {}
for _, k in ipairs(M.HALL_KEEPERS) do M.KEEPER_IDS[k.id] = true end
-- The keepers whose desk the layout has built, in the shape the NPC layer's fixed staff faces take.
function M.hall_keepers(layout)
  local out = {}
  for _, k in ipairs(M.HALL_KEEPERS) do
    local x = k.x or layout[k.at]
    if x then
      out[#out + 1] = { id = k.id, x = x + (k.dx or 0), facing = k.facing, wanders = false,
        floor_y = k.floor_y, counter_top = k.counter_top }
    end
  end
  return out
end

-- The broom leans just inside the owner's door (lua/room_broom.lua M.BROOM.x), where staff must not
-- park: its tap belongs to the broom. Kept here so a personal room's NPC info carries its own
-- no-standing spots without the NPC layer knowing about the broom.
local BROOM_X, BROOM_CLEARANCE, DOOR_CLEARANCE = 2.25, 0.7, 0.9

-- A personal room's doors and the furniture that gives an NPC somewhere to sit or work (personalRoomInfo).
function M.personal_info(data)
  local places = {}
  local keep_out = {}
  for name, door in pairs(data.doors or {}) do
    places[#places + 1] = { x = door.x, kind = "door", name = name }
    if door.x >= data.min_x and door.x <= data.max_x then
      keep_out[#keep_out + 1] = { x = door.x, r = DOOR_CLEARANCE, what = name }
    end
  end
  for _, p in ipairs(data.placements or {}) do
    if p.kind == "prop" then
      local kind = PERSONAL_FURNITURE[p.ref]
      if kind then places[#places + 1] = { x = p.x, kind = kind } end
    end
  end
  local info = M.room_places(data.min_x, data.max_x, places)
  -- Keep the staff's wandering on the room side of the Decorate/chat corner; the original fixed row
  -- ended here, and a face walking further right sits under the owner's controls on a narrow desktop.
  info.staffMaxX = data.max_x - 1.6
  if BROOM_X >= data.min_x and BROOM_X <= data.max_x then
    keep_out[#keep_out + 1] = { x = BROOM_X, r = BROOM_CLEARANCE, what = "broom" }
  end
  info.keepOut = keep_out
  return info
end

return M
