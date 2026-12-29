-- The hall's floor plan: rooms, walls, furniture and places in floor units (x right, y into the building, the
-- front threshold at 0), with the annexes that extra paintings and doors open. No Defold calls.
local Data = require "lua.hall_plan_data"
local Doors = require "lua.hall_doors"
local M = {}

-- Floor units per tile. Everyone in the shared hall must use the same one.
M.S = 1.5
M.K = Data.depth_factor
M.DEPTH = Data.doorway[4]
M.RADIUS = Data.radius * M.S
M.Z = { floor = -160, rug = -158, wall = -156, wall_art = -154, art = -150, label = -149 }

local S, K = M.S, M.K
local MOUNTS, PER_COLUMN = #Data.mounts, 5

function M.from_mock(mx, my) return mx * S, (M.DEPTH - my) * S end
function M.world(fx, fy, h) return fx, fy * K + (h or 0) end
function M.unworld(wx, wy) return wx, wy / K end
-- Draw order of a standing thing: the nearer its feet, the further in front.
function M.z(fy) return 12 - 0.4 * fy end

-- How many east annex columns this many painting places need.
function M.columns(slots) return math.max(0, math.ceil((slots - MOUNTS) / PER_COLUMN)) end

-- Where annex painting `index` hangs, in tiles: x, wall, room id.
function M.annex_mount(index)
  local column, r = math.floor((index - MOUNTS) / PER_COLUMN), (index - MOUNTS) % PER_COLUMN
  local left = 53 + 12 * column
  if r < 3 then return left + 2 + 4 * r, 9, "annex-" .. column .. "-back" end
  return left + 2 + 8 * (r - 3), 22, "annex-" .. column .. "-front"
end

-- The walkable rects in tiles; those that are not rooms have `join`.
local function outline(slots, doors)
  local out = {}
  for _, r in ipairs(Data.rooms) do out[#out + 1] = { id = r.id, name = r.name, rect = r.rect, theme = r.theme, high = r.high } end
  local function add(id, rect, theme, annex, column, join)
    out[#out + 1] = { id = id, rect = rect, theme = theme, high = 3.6, annex = annex, column = column, join = join }
  end
  local columns = M.columns(slots)
  if columns > 0 then add("annex-gate", { 51, 11, 53, 14 }, "navy", "art", nil, true) end
  for c = 0, columns - 1 do
    local left = 53 + 12 * c
    add("annex-" .. c .. "-back", { left, 9, left + 12, 16 }, "navy", "art", c)
    if slots > MOUNTS + PER_COLUMN * c + 3 then
      add("annex-" .. c .. "-passage", { left + 4, 16, left + 8, 22 }, "navy", "art", c, true)
      add("annex-" .. c .. "-front", { left, 22, left + 12, 29 }, "pond", "art", c)
    end
  end
  if doors > 0 then add("doors-gate", { -1, 11, 1, 14 }, "navy", "door", nil, true) end
  for c = 0, doors - 1 do add("doors-" .. c, Doors.annex_room(c), "navy", "door", c) end
  out[#out + 1] = { id = "threshold", rect = Data.doorway, theme = "burgundy", high = 3.2, join = true, closed = true }
  return out
end

-- Every edge with no floor on its other side, neighbours in one line joined up, back walls first.
-- `side`: which edge of a rect; `lo`, `hi`: the rect's ends along it; `step`: the way out.
local SIDES = {
  { facing = "S", side = 2, other = 4, lo = 1, hi = 3 },
  { facing = "N", side = 4, other = 2, lo = 1, hi = 3 },
  { facing = "E", side = 1, other = 3, lo = 2, hi = 4 },
  { facing = "W", side = 3, other = 1, lo = 2, hi = 4 },
}

local function open_edges(rects, d)
  local edges = {}
  for _, r in ipairs(rects) do
    local at, gaps = r.rect[d.side], {}
    for _, o in ipairs(rects) do
      if o.rect[d.other] == at and o.rect[d.lo] < r.rect[d.hi] and o.rect[d.hi] > r.rect[d.lo] then
        gaps[#gaps + 1] = o.rect
      end
    end
    table.sort(gaps, function(a, b) return a[d.lo] < b[d.lo] end)
    local from = r.rect[d.lo]
    local function edge(to)
      if to > from then edges[#edges + 1] = { at = at, from = from, to = to, room = r } end
    end
    -- The threshold's front is the open door.
    if not (r.closed and d.facing == "N") then
      for _, g in ipairs(gaps) do
        edge(g[d.lo])
        from = math.max(from, g[d.hi])
      end
      edge(r.rect[d.hi])
    end
  end
  table.sort(edges, function(a, b)
    if a.at ~= b.at then return a.at < b.at end
    return a.from < b.from
  end)
  local out = {}
  for _, e in ipairs(edges) do
    local last = out[#out]
    if last and last.at == e.at and last.to == e.from and last.room.theme == e.room.theme and last.room.high == e.room.high then
      last.to = e.to
    else
      out[#out + 1] = e
    end
  end
  return out
end

local function covers(rects, x, y)
  for _, r in ipairs(rects) do
    if x > r.rect[1] and x < r.rect[3] and y > r.rect[2] and y < r.rect[4] then return true end
  end
  return false
end

local function build_walls(rects)
  local walls = {}
  for _, d in ipairs(SIDES) do
    for _, e in ipairs(open_edges(rects, d)) do
      local kerb = d.facing == "N"
      -- A side wall is cut down where floor goes on behind its far end, or it would hide that floor.
      if d.facing == "E" then kerb = covers(rects, e.at - 0.13, e.from - 0.01) end
      if d.facing == "W" then kerb = covers(rects, e.at + 0.13, e.from - 0.01) end
      local w = { facing = d.facing, room = e.room.id, theme = e.room.theme, kerb = kerb, high = (kerb and Data.kerb or e.room.high) * S }
      if d.lo == 1 then
        w.x0, w.y0 = M.from_mock(e.from, e.at)
        w.x1, w.y1 = M.from_mock(e.to, e.at)
      else
        w.x0, w.y0 = M.from_mock(e.at, e.to)
        w.x1, w.y1 = M.from_mock(e.at, e.from)
      end
      walls[#walls + 1] = w
    end
  end
  return walls
end

local function floor_rect(rect, out)
  out.x0, out.y0 = M.from_mock(rect[1], rect[4])
  out.x1, out.y1 = M.from_mock(rect[3], rect[2])
  return out
end

local function point(x, y)
  local fx, fy = M.from_mock(x, y)
  return { x = fx, y = fy }
end

-- Something flat on a wall: `wall` is the wall's floor line, `bottom` the height its lower edge hangs at.
local function on_wall(item)
  local x, wall = M.from_mock(item.x, item.wall)
  return { id = item.id, sprite = item.sprite, text = item.text, room = item.room, x = x, wall = wall,
    bottom = item.z * S, w = item.w and item.w * S, h = item.h * S }
end

local function map(list, f)
  local out = {}
  for i, item in ipairs(list) do out[i] = f(item, i) end
  return out
end

local function room_at(plan, x, y)
  for _, r in ipairs(plan.rooms) do
    if x >= r.x0 and x <= r.x1 and y >= r.y0 and y <= r.y1 then return r end
  end
  return nil
end

-- `slots`: painting places in all; `doors`: west annex columns (lua/hall_doors.lua columns). A bigger hall is
-- another plan: nothing in the old one moves.
function M.new(size)
  local rects = outline(size.slots, size.doors)
  local plan = { rooms = {}, portals = {}, boxes = {}, places = {}, people = {}, themes = Data.themes }
  for _, r in ipairs(rects) do
    local list = r.join and plan.portals or plan.rooms
    list[#list + 1] = floor_rect(r.rect, { id = r.id, name = r.name, theme = r.theme, high = r.high * S,
      annex = r.annex, column = r.column, closed = r.closed })
  end
  plan.walls = build_walls(rects)

  plan.stands = map(Data.stands, function(s)
    local p = point(s.x, s.y)
    if s.box then
      plan.boxes[#plan.boxes + 1] = floor_rect({ s.x - s.box[1] / 2, s.y - s.box[2], s.x + s.box[1] / 2, s.y }, { id = s.id })
    end
    return { id = s.id, sprite = s.sprite, x = p.x, y = p.y, h = s.h * S, lift = (s.lift or 0) * S, flat = s.flat,
      crop = s.crop, text = s.text, room = s.room, stand = s.stand }
  end)
  plan.wall_art = map(Data.wall_art, on_wall)
  plan.signs = map(Data.signs, on_wall)
  plan.fixed_painting = on_wall(Data.fixed_painting)
  plan.sconces = map(Data.sconces, function(l, i)
    local x, wall = M.from_mock(l[1], l[2])
    return { id = "sconce-" .. i, x = x, wall = wall }
  end)
  plan.garlands = map(Data.garlands, function(g, i)
    local x0, wall = M.from_mock(g[1], g[3])
    return { id = "garland-" .. i, x0 = x0, x1 = g[2] * S, wall = wall, high = g[4] * S }
  end)
  plan.rugs = map(Data.rugs, function(r, i) return floor_rect(r.rect, { id = "rug-" .. i, colour = r.colour }) end)
  plan.medallion = point(Data.medallion.x, Data.medallion.y)
  plan.medallion.radius = Data.medallion.radius * S

  for _, p in ipairs(Data.places) do
    local place = point(p.x, p.y)
    place.look = point(p.look[1], p.look[2])
    place.facing = place.look.x < place.x and -1 or 1
    plan.places[p.id] = place
  end
  for _, p in ipairs(Data.people) do
    local person = p.walk and { walk = { point(p.walk[1][1], p.walk[1][2]), point(p.walk[2][1], p.walk[2][2]) } } or point(p.x, p.y)
    person.sprite, person.left, person.live = p.sprite, p.left or false, p.live
    plan.people[p.id] = person
  end

  local b = { x0 = math.huge, y0 = 0, x1 = -math.huge, y1 = 0 }
  for _, r in ipairs(plan.rooms) do
    b.x0, b.x1, b.y1 = math.min(b.x0, r.x0), math.max(b.x1, r.x1), math.max(b.y1, r.y1)
  end
  plan.bounds = b
  local m = Data.margin
  plan.view = { left = b.x0 - m.left * S, right = b.x1 + m.right * S, bottom = -m.bottom * S, top = (M.DEPTH * K + m.top) * S }
  plan.room_at = function(x, y) return room_at(plan, x, y) end
  return plan
end

local SPOTS = { gallery = "hero", giftShop = "gift" }
for _, id in ipairs { "entrance", "odyssey", "cafe", "ochre" } do SPOTS[id] = id end

-- The place (a key of plan.places) of one of the museum map's stops, or nil.
function M.spot(name) return SPOTS[name] end

return M
