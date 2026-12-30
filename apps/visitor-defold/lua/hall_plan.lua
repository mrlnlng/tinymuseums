-- The hall's plan: a row of rooms seen side-on, each with the surfaces to walk on, the ways out of it, and what stands
-- and hangs there, with the rooms that extra paintings and doors open. A place is x, y in world units: x along the
-- whole row, y the height of the surface above the ground floor. No Defold calls.
local Data = require "lua.hall_plan_data"
local C = require "lua.config"
local M = {}

-- World units per room unit (lua/hall_plan_data.lua). Everyone in the shared hall must use the same one.
M.U = C.character.height / Data.visitor
-- Draw order, back to front. Props share one depth: each one's own `z` keeps what stands before another in front.
M.Z = { floor = -160, rug = -158, wall = -156, wall_art = -154, art = -150, label = -149, prop = -140, stair = -130,
  upper = -120, rail = -110, lower = 0 }

local U, Z = M.U, M.Z
local MOUNTS, ROOMS, ANNEX = #Data.mounts, #Data.rooms, Data.annex
local PER_COLUMN = #ANNEX.art.mounts

function M.world(x, y, h) return x, y + (h or 0) end
function M.unworld(wx, wy) return wx, wy end
-- Room units, y down from the top of the room, to a place.
function M.from_room(room, rx, ry) return room.x0 + rx * U, (Data.wall - ry) * U end
-- Draw order of someone on their feet.
function M.z(y) return y > 0.02 and Z.upper or Z.lower end

-- How many extra rooms this many painting places need.
function M.columns(slots) return math.max(0, math.ceil((slots - MOUNTS) / PER_COLUMN)) end

local ORDER = {}
for i, r in ipairs(Data.rooms) do ORDER[r.id] = i - 1 end
local function left(index) return index * Data.pitch * U end
local function art_index(column) return ROOMS + ANNEX.door.most + column end

-- Where painting `index` hangs: its row of the layout, its room's id, and that room's left end.
function M.mount(index)
  local mount = Data.mounts[index + 1]
  if mount then return mount, mount.room, left(ORDER[mount.room]) end
  local column = math.floor((index - MOUNTS) / PER_COLUMN)
  mount = { x = ANNEX.art.mounts[(index - MOUNTS) % PER_COLUMN + 1], widest = ANNEX.art.widest }
  return mount, "annex-" .. column, left(art_index(column))
end

local function open_rooms(plan, size)
  local by_index = {}
  local function add(index, r, extra)
    local x0 = left(index)
    local room = { id = extra and extra.id or r.id, name = r.name, theme = r.theme, index = index, w = r.w, x0 = x0, x1 = x0 + r.w * U,
      y0 = 0, y1 = Data.wall * U, annex = extra and extra.annex, column = extra and extra.column, has_loft = false }
    plan.rooms[#plan.rooms + 1], by_index[index] = room, room
  end
  for i, r in ipairs(Data.rooms) do add(i - 1, r) end
  for c = 0, size.doors - 1 do add(ROOMS + c, ANNEX.door, { id = "doors-" .. c, annex = "door", column = c }) end
  for c = 0, M.columns(size.slots) - 1 do add(art_index(c), ANNEX.art, { id = "annex-" .. c, annex = "art", column = c }) end
  return by_index
end

-- The floor stops short of a room's ends, so that a visitor there is still whole.
local function add_surfaces(plan, by_id)
  local decks = {}
  for _, s in ipairs(Data.stairs) do decks[s.room] = s; by_id[s.room].has_loft = true end
  local function add(id, room, x0, up0, x1, up1, stair)
    plan.surfaces[#plan.surfaces + 1] = { id = id, room = room.id, x0 = room.x0 + x0 * U, y0 = up0 * U, x1 = room.x0 + x1 * U, y1 = up1 * U, stair = stair }
  end
  for _, room in ipairs(plan.rooms) do
    add(room.id .. "-floor", room, Data.edge, 0, room.w - Data.edge, 0)
    local s = decks[room.id]
    if s then
      add(room.id .. "-deck", room, s[4][1], s[4][2], s.deck, s[4][2])
      for i, part in ipairs { "lower", "landing", "upper" } do
        add(s.id .. "-" .. part, room, s[i][1], s[i][2], s[i + 1][1], s[i + 1][2], s.id)
      end
    end
  end
end

local function add_portals(plan, by_id)
  local arch = Data.arch
  local function add(p)
    local room = by_id[p.room]
    local inward = p.facing or (p.side == "left" and 1 or -1)
    local y = (p.up or 0) * U
    plan.portals[#plan.portals + 1] = { id = p.id, room = p.room, x = room.x0 + p.x * U, y = y, to = p.to, side = p.side, label = p.label,
      w = (p.w or arch.w) * U, h = (p.h or arch.h) * U,
      arrive = { x = room.x0 + (p.arrive or p.x + inward * arch.reach) * U, y = y, facing = inward } }
  end
  for _, p in ipairs(Data.portals) do add(p) end
  -- Extra rooms run on in a line: more doors to the left, more paintings to the right.
  for _, room in ipairs(plan.rooms) do
    if room.annex then
      local out, back = "west", "east"
      if room.annex == "art" then out, back = back, out end
      local from = room.column == 0 and by_id[ANNEX[room.annex].from] or by_id[room.id:gsub("%d+$", room.column - 1)]
      local a, b = from.id .. "-" .. out, room.id .. "-" .. back
      local function at(r, side) return side == "west" and 120 or r.w - 120 end
      local function side(way) return way == "west" and "left" or "right" end
      add { id = a, room = from.id, x = at(from, out), to = b, side = side(out), label = room.name }
      add { id = b, room = room.id, x = at(room, back), to = a, side = side(back), label = from.name }
    end
  end
end

-- `slots`: painting places in all; `doors`: rooms of extra doors (lua/hall_doors.lua columns). A bigger hall is
-- another plan: nothing in the old one moves.
function M.new(size)
  local plan = { rooms = {}, surfaces = {}, portals = {}, stances = {}, places = {}, people = {}, themes = Data.themes }
  local by_index, by_id = open_rooms(plan, size), {}
  for _, r in ipairs(plan.rooms) do by_id[r.id] = r end
  add_surfaces(plan, by_id)
  add_portals(plan, by_id)

  -- One thing of the layout, placed: `y` is the height of its lower edge.
  local function put(item)
    return { id = item.id, sprite = item.sprite, text = item.text, room = item.room, x = by_id[item.room].x0 + item.x * U, y = (item.up or 0) * U,
      w = item.w and item.w * U, h = item.h and item.h * U, flat = item.flat, crop = item.crop, stand = item.stand }
  end
  local function each(list)
    local out = {}
    for i, item in ipairs(list) do out[i] = put(item) end
    return out
  end
  plan.stands, plan.wall_art, plan.signs = each(Data.stands), each(Data.wall_art), each(Data.signs)
  plan.sconces, plan.rugs = {}, {}
  for i, s in ipairs(Data.sconces) do plan.sconces[i] = put { id = "sconce-" .. i, room = s[1], x = s[2], up = s[3] } end
  local function rug(room, from, to, colour)
    plan.rugs[#plan.rugs + 1] = { id = "rug-" .. #plan.rugs + 1, room = room.id, x0 = room.x0 + from * U, x1 = room.x0 + to * U, colour = colour }
  end
  for _, r in ipairs(Data.rugs) do rug(by_id[r[1]], r[2], r[3], r[4]) end
  -- An extra room is furnished like the galleries it runs on from.
  for _, room in ipairs(plan.rooms) do
    local like = ANNEX[room.annex]
    if like then
      rug(room, 260, room.w - 260, like.colour)
      plan.stands[#plan.stands + 1] = put { id = room.id .. "-plant", sprite = "prop-plant", room = room.id, x = like.plant, h = 153 }
    end
  end
  for i, s in ipairs(plan.stands) do s.z = (s.flat and Z.rug + 0.5 or Z.prop) + 0.001 * i end
  plan.fixed_painting = put(Data.fixed_painting)
  plan.fixed_painting.label_y, plan.fixed_painting.label_w = Data.hang.plaque * U, Data.hang.plaque_w * U

  for index = 0, math.max(MOUNTS, size.slots) - 1 do
    local m, _, x0 = M.mount(index)
    local at = m.stand or m.x
    plan.stances[index] = { x = x0 + at * U, y = (m.on or 0) * U, facing = at > m.x and -1 or 1 }
  end
  for _, p in ipairs(Data.places) do
    plan.places[p.id] = { room = p.room, x = by_id[p.room].x0 + p.x * U, y = 0, facing = 1 }
  end
  for _, p in ipairs(Data.people) do
    local x0 = by_id[p.room].x0
    local person = p.walk and { walk = { { x = x0 + p.walk[1] * U, y = 0 }, { x = x0 + p.walk[2] * U, y = 0 } } } or { x = x0 + p.x * U, y = 0 }
    person.room, person.sprite, person.left, person.live = p.room, p.sprite, p.left or false, p.live
    plan.people[p.id] = person
  end

  plan.bounds = { x0 = 0, y0 = 0, x1 = plan.rooms[#plan.rooms].x1, y1 = Data.wall * U }
  plan.room_at = function(x, y)
    local r = by_index[math.floor(x / left(1))]
    return r and x <= r.x1 and y >= -Data.floor * U and y <= r.y1 and r or nil
  end
  -- The surface under these feet; where two meet, the level one.
  plan.surface_at = function(x, y)
    local best, least = nil, 0.02
    for _, s in ipairs(plan.surfaces) do
      if x >= s.x0 - 1e-6 and x <= s.x1 + 1e-6 then
        local off = math.abs(y - s.y0 - (s.y1 - s.y0) * (x - s.x0) / (s.x1 - s.x0))
        if off < least - 1e-9 then best, least = s, off end
      end
    end
    return best
  end
  return plan
end

local SPOTS = { gallery = "hero", giftShop = "gift" }
for _, id in ipairs { "entrance", "odyssey", "cafe", "ochre" } do SPOTS[id] = id end

-- The place (a key of plan.places) of one of the museum map's stops, or nil.
function M.spot(name) return SPOTS[name] end

return M
