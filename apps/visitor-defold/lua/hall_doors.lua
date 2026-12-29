-- Where the hall's doors stand: each at a named place on a wall (docs in packages/core/src/rooms/doors.ts,
-- its twin; both run test/hall-doors-cases.json). Plain Lua, no Defold calls. Positions are in the
-- hall layout's units, y down.
local M = {}

M.MAX_SPOTS = 24

-- The two main doors: each belongs to one destination, and `id` names the record that first claims it.
M.MAIN = {
  { to = "atelier", id = "atelier", x = 11.6, wall = 50, stand_y = 52.6 },
  { to = "pond", id = "hall-pond-1", x = 46, wall = 22, stand_y = 24.4 },
}

-- The hall's rooms as left, top, right, bottom, for the Studio's floor plan.
M.PLAN = {
  { 15, 52, 37, 59 }, { 5, 50, 15, 57 }, { 37, 50, 47, 57 }, { 23, 47, 29, 52 }, { 15, 37, 37, 47 },
  { 3, 38, 15, 45 }, { 37, 38, 49, 45 }, { 15, 31, 20, 37 }, { 32, 31, 37, 37 }, { 12, 23, 40, 31 },
  { 0, 22, 12, 29 }, { 40, 22, 52, 29 }, { 23, 17, 29, 23 }, { 12, 8, 40, 17 }, { 1, 9, 12, 16 },
  { 40, 9, 51, 16 }, { 20, 1, 32, 8 },
}

-- A west annex room, holding door-<3 * column> to door-<3 * column + 2>.
function M.annex_room(column)
  local left = -13 - 12 * column
  return { left, 9, left + 12, 16 }
end

-- The n of a door-<n> anchor, or nil for any other value.
local function annex_spot(anchor)
  local digits = type(anchor) == "string" and anchor:match("^door%-(%d%d?)$")
  if not digits or #digits == 2 and digits:sub(1, 1) == "0" then return nil end
  local n = tonumber(digits)
  return n < M.MAX_SPOTS and n or nil
end

-- Where an anchor is on the hall's walls: { x, wall, stand = { x, y } }, or nil when there is no such anchor.
function M.at(anchor)
  for _, main in ipairs(M.MAIN) do
    if main.to == anchor then return { x = main.x, wall = main.wall, stand = { x = main.x, y = main.stand_y } } end
  end
  local n = annex_spot(anchor)
  if not n then return nil end
  local room = M.annex_room(math.floor(n / 3))
  local x = room[1] + 10 - 4 * (n % 3)
  return { x = x, wall = room[2], stand = { x = x, y = room[2] + 1.6 } }
end

-- Why a door may not claim the anchor it names, other doors aside; nil when it may.
function M.problem(door)
  if (door.room or "hall") ~= "hall" or not M.at(door.anchorId) then return "bad_anchor" end
  if not annex_spot(door.anchorId) and door.anchorId ~= door.to then return "wrong_anchor" end
  return nil
end

-- Places hall doors, in the order given, as { door, anchor, x, wall, stand = { x, y } }. Every door
-- gets a place: one with no usable anchor is placed by its destination, never by its old x.
function M.place(doors)
  local by_id = {}
  for i, door in ipairs(doors) do by_id[i] = door end
  table.sort(by_id, function(a, b) return a.id < b.id end)
  local taken, anchors = {}, {}
  local function take(door, anchor)
    taken[anchor], anchors[door] = true, anchor
  end
  for _, door in ipairs(by_id) do
    if door.anchorId ~= nil and not taken[door.anchorId] and not M.problem(door) then take(door, door.anchorId) end
  end
  for _, main in ipairs(M.MAIN) do
    local first
    for _, door in ipairs(by_id) do
      if door.to == main.to and not anchors[door] and (not first or door.id == main.id) then first = door end
    end
    if first and not taken[main.to] then take(first, main.to) end
  end
  local n = 0
  for _, door in ipairs(by_id) do
    if not anchors[door] then
      while taken["door-" .. n] do n = n + 1 end
      take(door, "door-" .. n)
    end
  end
  local placed = {}
  for i, door in ipairs(doors) do
    local place = M.at(anchors[door])
    place.door, place.anchor = door, anchors[door]
    placed[i] = place
  end
  return placed
end

-- How many west annex rooms the placed doors need.
function M.columns(placed)
  local count = 0
  for _, place in ipairs(placed) do
    local n = annex_spot(place.anchor)
    if n then count = math.max(count, math.floor(n / 3) + 1) end
  end
  return count
end

return M
