-- What a room tells the NPCs about its floor, built from the same layout the room draws
-- (apps/web/src/features/npcs/room-places.ts roomPlaces), and the faces that keep a post there. No Defold calls.
local Cast = require "lua.npc_cast"
local Atelier = require "lua.atelier"
local M = {}

-- How far inside the floor each end place stands; an end this close to a door would leave the NPC
-- in the doorway.
local END_INSET, DOOR_CLEARANCE = 0.6, 1.5

-- Sorted, clipped places plus the two floor ends, skipping an end beside a door.
function M.room_places(min_x, max_x, places)
  local kept, doors = {}, {}
  for _, p in ipairs(places) do
    if p.x == p.x and p.x > -math.huge and p.x < math.huge and p.x >= min_x and p.x <= max_x then
      local c = { x = p.x, kind = p.kind, name = p.name }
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
  return { visits = visits, dwell = base.dwell, emote = base.emote, meet = base.meet,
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

-- Wade keeps a fixed post beside the fish journal's stump (lua/pondwalk.lua fishdex: x 12.6, visitors stand at
-- 11.3), looking at the journal, instead of wandering the bank.
function M.pond_keepers()
  return { { id = "moss", x = 10.2, facing = 1 } }
end
-- The atelier's only face is Percy, at a fixed post by the wardrobe rail.
function M.atelier_keepers()
  return { { id = "percy", x = Atelier.pano_x(Atelier.WARDROBE_X) + 0.9, facing = -1 } }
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
