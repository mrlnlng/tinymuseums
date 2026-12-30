-- Where the hall's doors stand: each at a named place on a wall (docs in packages/core/src/rooms/doors.ts,
-- its twin; both run test/hall-doors-cases.json). Plain Lua, no Defold calls. Coordinates are in room
-- units before scaling by Plan.U. Display order follows the arches, independently of world x.
local M = {}

M.MAX_SPOTS = 24
M.MAIN = {
  { to = "atelier", id = "atelier", x = 750 },
  { to = "pond", id = "hall-pond-1", x = 13780 },
}

local function rect(i, width)
  local left = 4000 * i
  return { left, 0, left + width, 1000 }
end

M.PLAN = {
  rect(11, 1500), rect(10, 1620), rect(9, 1920), rect(8, 2350),
  rect(0, 3210), rect(1, 1700), rect(2, 1950), rect(3, 2740),
  rect(4, 2080), rect(5, 2100), rect(6, 2200), rect(7, 1680),
}

function M.annex_room(column)
  return rect(#M.PLAN + column, 1700)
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
  local x
  for _, main in ipairs(M.MAIN) do
    if main.to == anchor then x = main.x end
  end
  if not x then
    local n = annex_spot(anchor)
    if not n then return nil end
    x = M.annex_room(math.floor(n / 3))[1] + 425 * (3 - n % 3)
  end
  return { x = x, wall = 0, stand = { x = x, y = 0 } }
end

-- The eight west annex columns have reserved world indices, independent of art expansion.
function M.world(plan, place)
  local x = place.x * require("lua.hall_plan").U
  if plan.room_at(x, 0) then return x, 0 end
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
