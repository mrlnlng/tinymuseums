-- The museum's doors (packages/core/src/rooms/doors.ts) and the hall's layout
-- (apps/web/src/features/hall/scene/layout.ts), as plain Lua. No Defold calls and no HTTP, so
-- test/studio_doors_model_test.lua runs it under LuaJIT.
--
-- The server re-checks every save with the same core rules; this copy is what the editor uses to
-- keep a drag, a size step or a new pair sensible before it is sent.
local Hall = require "lua.hall"
local HallDoors = require "lua.hall_doors"
local Layout = require "lua.layout"

local M = {}

M.DOOR_ROOMS = {
  { id = "hall", label = "The hall", minX = -9.1, maxX = 2000 },
  { id = "atelier", label = "The fashion area", minX = -3.1, maxX = 10.6 },
  { id = "pond", label = "The pond", minX = -5.6, maxX = 12.6 },
}

M.DOOR_STYLES = {
  { id = "gallery", label = "Gold curtain arch" },
  { id = "forest", label = "Forest gate" },
  { id = "front", label = "Pink door" },
}

M.LIMITS = {
  minScale = 0.3,
  maxScale = 1.6,
  maxLabel = 40,
  maxDoors = 24,
  maxGuideLines = 6,
  maxGuideLine = 240,
}

M.DOOR_HEIGHT = 2.8
M.DOOR_ASPECT = { gallery = 1112 / 1590, forest = 1169 / 1740, front = 633 / 858 }
M.DOOR_GAP = 0.2
M.MAX_DOORS = 24
M.MIN_DOOR_SCALE = 0.3
M.MAX_DOOR_SCALE = 1.6
M.MAX_GUIDE_LINES = 6
M.MAX_GUIDE_LINE = 240

-- The pond's forest gate is painted into the hedge: it stays where it is.
M.FIXED_DOORS = {
  { id = "hall", room = "pond", x = -5.6, to = "hall", toDoor = nil },
}

-- Pixels per world unit on each room's wall, as the web editor's PIXELS table.
M.PIXELS = { hall = 46, atelier = 64, pond = 54 }
-- Where a painting's foot hangs above the floor, in world units.
M.PAINTING_FOOT = 0.7
-- The hall's painting scale (features/hall/scene/config.ts: CONFIG.piece.scale).
M.PIECE_SCALE = 1.28
M.HALL_DOOR_FOOT = -0.26
M.DOOR_CLEARANCE = 0.45
M.UNDER_ROOM = 0.08
M.DISPLAY_BOTTOM_Y = 0.47


-- What already stands in the entrance, drawn faintly so a door is not put in front of it.
M.ENTRANCE = {
  { x = -5.15, label = "photo booth", height = 4.84 },
  { x = -1.84, label = "pillar", height = 2.4 },
  { x = -0.09, label = "front door", height = 2.81 },
  { x = 2.02, label = "tree", height = 2.7 },
  { x = 4.39, label = "desk", height = 3.47 },
}

M.REASONS = {
  too_close = "Doors need a little space between them. Try a spot further along, or make one smaller.",
  no_room = "There is no free place on that wall for another door.",
  wrong_anchor = "That is the main door to another room. Choose a place in the west annex, or the main door to the room this one leads to.",
  bad_anchor = "The hall has no such place for a door.",
  anchor_taken = "Another door already stands there.",
  too_many = "That is as many doors as the museum can hold.",
  bad_door = "That is not quite right: a door has to stay on its wall, its sign can be at most 40 letters, and a guide says 1 to 6 things of up to 240 letters each.",
  fixed_door = "The pond's forest gate is part of the scenery and stays where it is.",
  same_room = "A door cannot open into the room it stands in.",
  duplicate_id = "Two doors cannot share a name.",
  unpaired = "Every door needs its way back.",
  not_a_list = "That is not a list of doors.",
  unknown_door = "That door no longer exists.",
}

function M.clone(value)
  if type(value) ~= "table" then return value end
  local out = {}
  for k, v in pairs(value) do out[k] = M.clone(v) end
  return out
end

function M.room(id, specs)
  for _, spec in ipairs(specs or M.DOOR_ROOMS) do
    if spec.id == id then return spec end
  end
  return nil
end

function M.style(id, styles)
  for _, style in ipairs(styles or M.DOOR_STYLES) do
    if style.id == id then return style end
  end
  return nil
end

function M.room_label(state, id)
  local spec = M.room(id, state and state.rooms)
  return spec and spec.label or tostring(id or "")
end

function M.style_label(state, id)
  local style = M.style(id, state and state.styles)
  return style and style.label or tostring(id or "")
end

function M.lower_room(state, id)
  return (M.room_label(state, id):gsub("^The ", "the "))
end

function M.door_width(door)
  local aspect = M.DOOR_ASPECT[door.style] or M.DOOR_ASPECT.gallery
  return M.DOOR_HEIGHT * (tonumber(door.scale) or 1) * aspect
end

function M.door_name(door, state)
  if door and type(door.label) == "string" and door.label ~= "" then return door.label end
  local to = door and door.to or ""
  if state then return "To " .. M.lower_room(state, to) end
  return "To " .. tostring(to)
end

function M.is_fixed(door)
  for _, fixed in ipairs(M.FIXED_DOORS) do
    if fixed.id == door.id and fixed.room == door.room then return true end
  end
  return false
end

function M.guide_x(door)
  -- Wade (moss) waits on the door's left (lua/guide_talk.lua spot).
  local side = door.guide and door.guide.npc == "moss" and -1 or 1
  return door.x + side * (M.door_width(door) / 2 + 0.22)
end

function M.first_lines(state, door)
  return {
    "Hello there! This door leads to " .. M.lower_room(state, door.to) .. ".",
    "Would you like me to show you the way?",
  }
end

-- One line per paragraph: a blank line, or a new line, starts the next thing they say.
function M.lines_of(text)
  local lines = {}
  for line in (tostring(text or "") .. "\n"):gmatch("(.-)\n") do
    line = line:gsub("^%s+", ""):gsub("%s+$", "")
    if line ~= "" then lines[#lines + 1] = line end
  end
  return lines
end

function M.trim(s)
  return (tostring(s or ""):gsub("^%s+", ""):gsub("%s+$", ""))
end

function M.round2(x)
  return math.floor(x * 100 + 0.5) / 100
end

function M.round05(x)
  return math.floor(x / 0.05 + 0.5) * 0.05
end

function M.step(x, by)
  return M.round2((tonumber(x) or 0) + by)
end

local function same_lines(a, b)
  if type(a) ~= "table" or type(b) ~= "table" or #a ~= #b then return false end
  for i = 1, #a do if a[i] ~= b[i] then return false end end
  return true
end

function M.same_door(a, b)
  if type(a) ~= "table" or type(b) ~= "table" then return false end
  if a.id ~= b.id or a.room ~= b.room or a.x ~= b.x or a.label ~= b.label or a.style ~= b.style
    or a.scale ~= b.scale or a.to ~= b.to or a.toDoor ~= b.toDoor or a.under ~= b.under
    or a.anchorId ~= b.anchorId then return false end
  if (a.guide == nil) ~= (b.guide == nil) then return false end
  if a.guide and (a.guide.npc ~= b.guide.npc or not same_lines(a.guide.lines, b.guide.lines)) then return false end
  return true
end

function M.same_set(a, b)
  if type(a) ~= "table" or type(b) ~= "table" or #a ~= #b then return false end
  for i = 1, #a do if not M.same_door(a[i], b[i]) then return false end end
  return true
end

M.same_lines = same_lines

function M.changed(state, published)
  return not M.same_set(state.doors, published or state.published)
end

function M.room_changed(state, room)
  local draft, live = {}, {}
  for _, door in ipairs(state.doors or {}) do if door.room == room then draft[#draft + 1] = door end end
  for _, door in ipairs(state.published or {}) do if door.room == room then live[#live + 1] = door end end
  return not M.same_set(draft, live)
end

-- A door the editor may keep: every input the server's checkDoors would refuse is refused here.
function M.valid_door(state, door)
  local limits = state.limits or M.LIMITS
  if type(door) ~= "table" then return false end
  if type(door.id) ~= "string" or not door.id:match("^[a-z0-9%-]+$") or #door.id > 24 then return false end
  local spec = M.room(door.room, state.rooms)
  if not spec then return false end
  local to = M.room(door.to, state.rooms)
  if not to or door.to == door.room then return false end
  local x = tonumber(door.x)
  if not x or x < spec.minX - 1e-6 or x > spec.maxX + 1e-6 then return false end
  if type(door.label) ~= "string" or #door.label > (limits.maxLabel or 40) then return false end
  if not M.style(door.style, state.styles) then return false end
  local scale = tonumber(door.scale) or 1
  if scale < (limits.minScale or 0.3) - 1e-6 or scale > (limits.maxScale or 1.6) + 1e-6 then return false end
  if door.toDoor ~= nil and (type(door.toDoor) ~= "string" or not door.toDoor:match("^[a-z0-9%-]+$") or #door.toDoor > 24) then return false end
  if door.under ~= nil and type(door.under) ~= "boolean" then return false end
  if door.room ~= "hall" and door.under == true then return false end
  local guide = door.guide
  if guide ~= nil then
    if door.room ~= "hall" or type(guide) ~= "table" then return false end
    if type(guide.npc) ~= "string" or not guide.npc:match("^[a-z]+$") or #guide.npc > 24 then return false end
    local lines = guide.lines
    if type(lines) ~= "table" or #lines < 1 or #lines > (limits.maxGuideLines or 6) then return false end
    for _, line in ipairs(lines) do
      if type(line) ~= "string" then return false end
      line = M.trim(line)
      if line == "" or #line > (limits.maxGuideLine or 240) then return false end
    end
  end
  return true
end

local function too_close(a, b)
  return math.abs(a.x - b.x) < (M.door_width(a) + M.door_width(b)) / 2 + M.DOOR_GAP - 1e-6
end

-- Parses and checks a whole set: ids unique, pairs pointing at each other, fixed door unmoved,
-- doors not on top of one another. Returns the set, or nil and the reason.
function M.check(state, raw)
  local limits = state.limits or M.LIMITS
  if type(raw) ~= "table" or #raw > (limits.maxDoors or M.MAX_DOORS) then return nil, "not_a_list" end
  local by_id = {}
  for _, door in ipairs(raw) do
    if not M.valid_door(state, door) then return nil, "bad_door" end
    if by_id[door.id] then return nil, "duplicate_id" end
    by_id[door.id] = door
  end
  for _, fixed in ipairs(M.FIXED_DOORS) do
    local door = by_id[fixed.id]
    if not door or door.room ~= fixed.room or door.x ~= fixed.x or door.to ~= fixed.to or door.toDoor ~= fixed.toDoor then
      return nil, "fixed_door"
    end
  end
  for _, door in ipairs(raw) do
    if door.toDoor ~= nil then
      local partner = by_id[door.toDoor]
      if not partner or partner.room ~= door.to or partner.to ~= door.room or partner.toDoor ~= door.id then
        return nil, "unpaired"
      end
    end
  end
  for i, a in ipairs(raw) do
    for j, b in ipairs(raw) do
      if i ~= j and a.room == b.room and too_close(a, b) then return nil, "too_close" end
    end
  end
  local taken = {}
  for _, door in ipairs(raw) do
    if door.anchorId ~= nil then
      local reason = taken[door.anchorId] and "anchor_taken" or HallDoors.problem(door)
      if reason then return nil, reason end
      taken[door.anchorId] = true
    end
  end
  return raw
end

function M.place_hall(doors)
  local hall = {}
  for _, door in ipairs(doors) do if door.room == "hall" then hall[#hall + 1] = door end end
  return HallDoors.place(hall)
end

-- Writes on each hall door the anchor it stands at.
function M.anchor_doors(doors)
  for _, place in ipairs(M.place_hall(doors)) do place.door.anchorId = place.anchor end
  return doors
end

-- The places the floor plan offers: the main two, and the west annex up to its first room with a free place.
function M.plan_anchors(placed)
  local taken, list = {}, {}
  for _, place in ipairs(placed) do taken[place.anchor] = true end
  for _, main in ipairs(HallDoors.MAIN) do list[#list + 1] = main.to end
  local spots, free = math.max(1, HallDoors.columns(placed)) * 3, false
  for n = 0, spots - 1 do if not taken["door-" .. n] then free = true end end
  if not free then spots = math.min(HallDoors.MAX_SPOTS, spots + 3) end
  for n = 0, spots - 1 do list[#list + 1] = "door-" .. n end
  return list
end

function M.anchor_label(state, anchor)
  local n = anchor:match("^door%-(%d+)$")
  if n then return "west annex, place " .. (tonumber(n) + 1) end
  return "the main door to " .. M.lower_room(state, anchor)
end

local function fresh_id(doors, base)
  local taken = {}
  for _, door in ipairs(doors) do taken[door.id] = true end
  for n = 1, 100000 do
    local id = base .. "-" .. n
    if not taken[id] then return id end
  end
  return base .. "-1"
end

-- A place in `room` clear of its other doors, nearest the wanted x, for a door of the given look.
function M.free_spot(state, doors, room, wanted, look, ignore)
  look = look or { style = "gallery", scale = 1 }
  local spec = M.room(room, state.rooms)
  if not spec then return nil end
  local others = {}
  for _, door in ipairs(doors) do
    if door.room == room and door.id ~= ignore then others[#others + 1] = door end
  end
  local function fits(x)
    if x < spec.minX or x > spec.maxX then return false end
    for _, other in ipairs(others) do
      if too_close(other, { x = x, style = look.style, scale = look.scale }) then return false end
    end
    return true
  end
  local start = math.min(spec.maxX, math.max(spec.minX, wanted))
  for step = 0, 4000 do
    for _, x in ipairs({ start + step / 10, start - step / 10 }) do
      local rounded = M.round2(x)
      if fits(rounded) then return rounded end
    end
  end
  return nil
end

-- Adds a door in `room` to `to`, with its way back in `to`.
function M.add_passage(state, room, to, wanted)
  local doors = state.doors or {}
  if room == to then return nil, nil, "same_room" end
  local limits = state.limits or M.LIMITS
  if #doors + 2 > (limits.maxDoors or M.MAX_DOORS) then return nil, nil, "too_many" end
  local style = to == "pond" and "forest" or "gallery"
  local back_style = room == "pond" and "forest" or "gallery"
  local here = M.free_spot(state, doors, room, wanted, { style = style, scale = 1 })
  local fixed_back = false
  for _, fixed in ipairs(M.FIXED_DOORS) do
    if fixed.room == to and fixed.to == room then fixed_back = true end
  end
  local made = {}
  if fixed_back then
    if here == nil then return nil, nil, "no_room" end
    local id = fresh_id(doors, room .. "-" .. to)
    made[1] = {
      id = id, room = room, x = here, label = "To " .. M.lower_room(state, to), style = style, scale = 1, to = to,
      toDoor = nil, under = false, guide = nil,
    }
  else
    local back = M.free_spot(state, doors, to, M.room(to, state.rooms).minX, { style = back_style, scale = 1 })
    if here == nil or back == nil then return nil, nil, "no_room" end
    local id = fresh_id(doors, room .. "-" .. to)
    local back_id = fresh_id({ { id = id } }, to .. "-" .. room)
    made[1] = {
      id = id, room = room, x = here, label = "To " .. M.lower_room(state, to), style = style, scale = 1, to = to,
      toDoor = back_id, under = false, guide = nil,
    }
    made[2] = {
      id = back_id, room = to, x = back, label = "To " .. M.lower_room(state, room), style = back_style, scale = 1, to = room,
      toDoor = id, under = false, guide = nil,
    }
  end
  local next_doors = M.clone(doors)
  for _, door in ipairs(made) do next_doors[#next_doors + 1] = door end
  local checked, reason = M.check(state, next_doors)
  if not checked then return nil, nil, reason end
  return checked, made
end

-- Removes a door and its partner.
function M.remove_door(state, id)
  local door
  for _, candidate in ipairs(state.doors or {}) do if candidate.id == id then door = candidate end end
  if not door or M.is_fixed(door) then return M.clone(state.doors or {}) end
  for _, candidate in ipairs(state.doors or {}) do
    if candidate.id == door.toDoor and M.is_fixed(candidate) then return M.clone(state.doors or {}) end
  end
  local kept = {}
  for _, candidate in ipairs(state.doors or {}) do
    if candidate.id ~= id and candidate.id ~= door.toDoor then kept[#kept + 1] = candidate end
  end
  return kept
end

-- Changes one door's place, sign or look; its partner is untouched.
function M.edit_door(state, id, change)
  local found = false
  local next_doors = M.clone(state.doors or {})
  for i, door in ipairs(next_doors) do
    if door.id == id then
      found = true
      for k, v in pairs(change or {}) do
        if k == "guide" and v == false then door.guide = nil else door[k] = M.clone(v) end
      end
      door.label = M.trim(door.label)
      if door.guide then
        for j, line in ipairs(door.guide.lines or {}) do door.guide.lines[j] = M.trim(line) end
      end
      if door.under == nil then door.under = false end
    end
  end
  if not found then return nil, nil, "unknown_door" end
  local checked, reason = M.check(state, next_doors)
  return checked, nil, reason
end

-- The hall's painting positions as the game hangs them (lua/hall.lua layout_of), The Odyssey Dash's door
-- and its painting included, so a door set under a painting here stands under it in the museum.
function M.compute_hall(state, doors, paintings)
  doors = doors or state.doors
  paintings = paintings or state.paintings or {}
  local spans, widths, known = {}, {}, {}
  for _, door in ipairs(doors) do
    if door.room == "hall" then
      spans[#spans + 1] = Layout.door_span(door.x, M.door_width(door), door.under, door.scale, M.DOOR_HEIGHT)
    end
  end
  for i, painting in ipairs(paintings) do
    widths[i] = (painting.w or 0) * M.PIECE_SCALE
    known[i] = { display = { title = painting.title } }
  end
  local layout, odyssey = Hall.layout_of(known, widths, true, spans)
  return {
    center_x = layout.centerX,
    lift = layout.lift,
    total_length = layout.totalLength,
    cafe_x = layout.cafeX,
    guest_board_x = layout.guestBoardX,
    gift_shop_x = layout.giftShopX,
    odyssey_x = odyssey and odyssey.x,
    odyssey_painting_x = odyssey and odyssey.painting.x,
  }
end

-- Where a door may stand in its room right now. The hall runs as far as its paintings (plus a
-- little floor past a door that has been dragged beyond them), so the wall has room to scroll.
function M.range(state, room, doors)
  room = room or state.room
  doors = doors or state.doors
  local spec = M.room(room, state.rooms)
  if not spec then return { min = 0, max = 0 } end
  if room ~= "hall" then return { min = spec.minX, max = spec.maxX } end
  local hall = M.compute_hall(state, doors, state.paintings)
  local max = hall.total_length
  for _, door in ipairs(doors) do
    if door.room == "hall" then max = math.max(max, door.x + M.door_width(door)) end
  end
  return { min = spec.minX, max = math.max(max, hall.total_length) + 2 }
end

-- Clamp a door's x the way the editor does: to its room's limits, and in the hall also to the
-- scrolling wall's end.
function M.clamp_x(state, room, x)
  local spec = M.room(room, state.rooms)
  local range = M.range(state, room)
  return math.min(range.max, spec.maxX, math.max(spec.minX, x))
end

function M.reason_text(reason)
  return M.REASONS[reason] or "That change is not allowed."
end

return M
