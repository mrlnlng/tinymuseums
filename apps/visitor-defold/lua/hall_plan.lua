-- The museum's plan: its rooms on two floors, the surfaces to walk on, the ways between rooms, and what stands and hangs
-- there, with the rooms that extra paintings and doors open. A place is x, y in world units, y the height of the surface
-- above the ground floor. Every room has a stretch of x of its own, so a place tells its room: rooms that adjoin on the
-- map do not in x (lua/hall_join.lua shows them side by side). No Defold calls.
local Data = require "lua.hall_plan_data"
local C = require "lua.config"
local M = {}

-- World units per room unit (lua/hall_plan_data.lua). Everyone in the shared hall must use the same one.
M.U = C.character.height / Data.visitor
-- Draw order, back to front. Props share one depth: each one's own `z` keeps what stands before another in front.
M.Z = { floor = -160, wall = -156, wall_art = -154, art = -150, label = -149, prop = -140, stair = -130,
  figure = -120, rail = -110 }

local U, Z = M.U, M.Z
local MOUNTS, ROOMS, ANNEX = #Data.mounts, #Data.rooms, Data.annex
local PER_COLUMN = #ANNEX.art.mounts
local UP, WALL = Data.upstairs * U, Data.wall * U

M.UPSTAIRS, M.WALL = UP, WALL

function M.world(x, y, h) return x, y + (h or 0) end
function M.unworld(wx, wy) return wx, wy end
-- Room units, up from the room's own floor, to a place.
function M.from_room(room, rx, up) return room.x0 + rx * U, room.y0 + (up or 0) * U end

-- Draw order of someone on their feet; `behind`: as far back as the furniture against the wall, so it hides them.
function M.z(behind) return behind and Z.prop - 1 or Z.figure end

-- How many extra rooms this many painting places need.
function M.columns(slots) return math.max(0, math.ceil((slots - MOUNTS) / PER_COLUMN)) end

local ORDER = {}
for i, r in ipairs(Data.rooms) do ORDER[r.id] = i - 1 end
local function left(index) return index * Data.pitch * U end
local function art_index(column) return ROOMS + ANNEX.door.most + column end

-- Where painting `index` hangs: its row of the layout, its room's id, that room's left end, and its floor's height.
function M.mount(index)
  local mount = Data.mounts[index + 1]
  if mount then
    local i = ORDER[mount.room]
    return mount, mount.room, left(i), (mount.balcony or Data.rooms[i + 1].floor == 2) and UP or 0
  end
  local column = math.floor((index - MOUNTS) / PER_COLUMN)
  mount = { x = ANNEX.art.mounts[(index - MOUNTS) % PER_COLUMN + 1] }
  return mount, "annex-" .. column, left(art_index(column)), 0
end

local function open_rooms(plan, size)
  local by_index = {}
  local function go_to(room, r, y, cell)
    plan.destinations[#plan.destinations + 1] = { id = r.id or room.id, name = r.name, room = room.id, x0 = room.x0, x1 = room.x1, y = y,
      floor = y > 0 and 2 or 1, column = cell[1], row = cell[2], columns = r.size and r.size[1] or 1, rows = r.size and r.size[2] or 1,
      tint = r.tint, extra = room.annex ~= nil }
  end
  local function add(index, r, extra)
    local x0, y0 = left(index), r.floor == 2 and UP or 0
    local room = { id = extra and extra.id or r.id, name = r.name, index = index, w = r.w, x0 = x0, x1 = x0 + r.w * U, y0 = y0,
      y1 = y0 + WALL + (r.balcony and UP or 0), balcony = r.balcony and UP or nil, annex = extra and extra.annex, column = extra and extra.column }
    plan.rooms[#plan.rooms + 1], by_index[index] = room, room
    go_to(room, r, y0, r.cell or extra.cell)
    if r.balcony then go_to(room, r.balcony, UP, r.balcony.cell) end
  end
  for i, r in ipairs(Data.rooms) do add(i - 1, r) end
  for c = 0, size.doors - 1 do add(ROOMS + c, ANNEX.door, { id = "doors-" .. c, annex = "door", column = c, cell = { -1 - c, 1 } }) end
  for c = 0, M.columns(size.slots) - 1 do add(art_index(c), ANNEX.art, { id = "annex-" .. c, annex = "art", column = c, cell = { 3 + c, 1 } }) end
  return by_index
end

local function add_ways(plan, by_id)
  local function pair(a, b)
    a.to, b.to = b.id, a.id
    plan.portals[#plan.portals + 1], plan.portals[#plan.portals + 2] = a, b
  end
  -- `arrive` is where someone coming in through it stands: on its own spot, so the floor or the step runs on.
  local function way(id, room, kind, side, x, y, label, facing, w, h)
    return { id = id, room = room.id, kind = kind, side = side, x = x, y = y, label = label, w = w or 0, h = h or 0, arrive = { x = x, y = y, facing = facing } }
  end
  local w, h = Data.arch.w * U, Data.arch.h * U
  for _, a in ipairs(Data.arches) do
    local front, back = by_id[a[1]], by_id[a[3]]
    pair(way(front.id .. "-" .. back.id, front, "arch", "back", front.x0 + a[2] * U, a.up and UP or front.y0, back.name, nil, w, h),
      way(back.id .. "-" .. front.id, back, "runner", "front", back.x0 + a[4] * U, back.y0, a.up and "Great hall balcony" or front.name, nil, w))
  end
  local function side(l, r)
    local y = math.max(l.y0, r.y0)
    plan.joins[#plan.joins + 1] = { left = l.id, right = r.id, y = y }
    pair(way(l.id .. "-" .. r.id, l, "side", "right", l.x1, y, y > r.y0 and "Great hall balcony" or r.name, -1),
      way(r.id .. "-" .. l.id, r, "side", "left", r.x0, y, l.name, 1))
  end
  for _, s in ipairs(Data.sides) do side(by_id[s[1]], by_id[s[2]]) end
  -- Extra rooms run on in a line: more doors to the left, more paintings to the right.
  for _, room in ipairs(plan.rooms) do
    if room.annex then
      local from = room.column == 0 and by_id[ANNEX[room.annex].from] or by_id[room.id:gsub("%d+$", room.column - 1)]
      if room.annex == "art" then side(from, room) else side(room, from) end
    end
  end
  for n, s in ipairs(Data.stairs) do
    local foot, upper = by_id[s.room], by_id[s.to]
    local top = foot == upper and s.top or s.foot + 36
    plan.stairs[n] = { n = n, room = foot.id, to = upper.id, x = foot.x0 + s.foot * U, y = 0, top_x = upper.x0 + s.top * U, top_y = UP,
      -- What to add to a place on the foot's side to get the same step as the upper room has it.
      shift = upper.x0 + s.top * U - (foot.x0 + top * U), half = Data.stair.half * U }
    if foot ~= upper then
      -- The two rooms share the stair: whoever is on its lower half is in the lower room.
      local mid = foot.x0 + (s.foot + top) / 2 * U
      pair(way("stair-" .. n .. "-up", foot, "stair", "up", mid, UP / 2, upper.name),
        way("stair-" .. n .. "-down", upper, "stair", "down", mid + plan.stairs[n].shift, UP / 2, foot.name))
    end
  end
end

-- The floor stops short of a closed wall, and runs right to the end where another room adjoins.
local function add_surfaces(plan, by_id)
  local open = {}
  for _, j in ipairs(plan.joins) do
    open[j.left .. "right" .. j.y], open[j.right .. "left" .. j.y] = true, true
  end
  local function add(id, room, x0, y0, x1, y1, stair)
    plan.surfaces[#plan.surfaces + 1] = { id = id, room = room.id, x0 = x0, y0 = y0, x1 = x1, y1 = y1, stair = stair }
  end
  local edge = Data.edge * U
  local function level(id, room, y)
    add(id, room, room.x0 + (open[room.id .. "left" .. y] and 0 or edge), y, room.x1 - (open[room.id .. "right" .. y] and 0 or edge), y)
  end
  for _, room in ipairs(plan.rooms) do
    level(room.id .. "-floor", room, room.y0)
    if room.balcony then level(room.id .. "-balcony", room, room.balcony) end
  end
  for n, s in ipairs(plan.stairs) do
    local top = s.top_x - s.shift
    if s.room == s.to then add("stair-" .. n, by_id[s.room], s.x, 0, top, UP, n)
    else
      local mid = (s.x + top) / 2
      add("stair-" .. n .. "-lower", by_id[s.room], s.x, 0, mid, UP / 2, n)
      add("stair-" .. n .. "-upper", by_id[s.to], mid + s.shift, UP / 2, s.top_x, UP, n)
    end
  end
end

-- `slots`: painting places in all; `doors`: rooms of extra doors (lua/hall_doors.lua columns). A bigger hall is
-- another plan: nothing in the old one moves.
function M.new(size)
  local plan = { rooms = {}, destinations = {}, joins = {}, stairs = {}, surfaces = {}, portals = {}, stances = {}, places = {}, people = {} }
  local by_index, by_id = open_rooms(plan, size), {}
  for _, r in ipairs(plan.rooms) do by_id[r.id] = r end
  add_ways(plan, by_id)
  add_surfaces(plan, by_id)
  plan.by_id = by_id
  local great = by_id.great
  plan.rail = { room = "great", x0 = great.x0, x1 = great.x1, y = UP, gap0 = great.x0 + Data.rail[1] * U, gap1 = great.x0 + Data.rail[2] * U }

  -- One thing of the layout, placed: `y` is the height of its lower edge.
  local function put(item, stands)
    local room = by_id[item.room]
    local deep = item.deep or stands and Data.deep or 0
    return { id = item.id, sprite = item.sprite, text = item.text, room = item.room, x = room.x0 + item.x * U,
      y = (item.balcony and UP or room.y0) + (deep + (item.up or item.set_in and Data.back or 0)) * U, w = item.w and item.w * U, h = item.h and item.h * U,
      crop = item.crop, stand = item.stand, set_in = item.set_in }
  end
  local function each(list, stands)
    local out = {}
    for i, item in ipairs(list) do out[i] = put(item, stands) end
    return out
  end
  plan.stands, plan.wall_art, plan.signs = each(Data.stands, true), each(Data.wall_art), each(Data.signs)
  -- A signpost, each board with the place it leads to.
  plan.posts = {}
  for i, p in ipairs(Data.posts) do
    local post = put { id = "post-" .. i, room = p.room, x = p.x, balcony = p.balcony, deep = Data.deep }
    post.floor, post.name, post.to = p.balcony and UP or by_id[p.room].y0, by_id[p.room].name, {}
    for n, b in ipairs(p.to) do post.to[n] = { text = b[1], place = b[2], colour = b[3] } end
    plan.posts[i] = post
  end
  plan.sconces = {}
  for i, s in ipairs(Data.sconces) do plan.sconces[i] = put { id = "sconce-" .. i, room = s[1], x = s[2], up = s[3], balcony = s.balcony } end
  for i, s in ipairs(plan.stands) do s.z = Z.prop + 0.001 * i end
  plan.fixed_painting = put(Data.fixed_painting)
  local boat, hang = plan.fixed_painting, Data.hang
  boat.label_y, boat.label_w, boat.label_h = by_id[boat.room].y0 + hang.plaque * U, hang.plaque_w * U, hang.plaque_w * U * hang.plaque_aspect
  boat.stance = { x = boat.x - hang.aside * U, y = by_id[boat.room].y0, facing = 1 }

  for index = 0, math.max(MOUNTS, size.slots) - 1 do
    local m, _, x0, floor = M.mount(index)
    local at = m.stand or m.x - Data.hang.aside
    plan.stances[index] = { x = x0 + at * U, y = floor, facing = at > m.x and -1 or 1 }
  end
  for _, p in ipairs(Data.places) do
    local room = by_id[p.room]
    plan.places[p.id] = { room = p.room, x = room.x0 + p.x * U, y = room.y0, facing = 1 }
  end
  for _, p in ipairs(Data.people) do
    local x0, y = by_id[p.room].x0, by_id[p.room].y0
    local person = p.walk and { walk = { { x = x0 + p.walk[1] * U, y = y }, { x = x0 + p.walk[2] * U, y = y } } } or { x = x0 + p.x * U, y = y }
    person.room, person.sprite, person.left, person.live = p.room, p.sprite, p.left or false, p.live
    plan.people[p.id] = person
  end

  plan.bounds = { x0 = 0, y0 = 0, x1 = plan.rooms[#plan.rooms].x1, y1 = UP + WALL }
  -- By x alone, a room and the gap after it: everything of a room, and nothing else, is over it.
  plan.room_at = function(x)
    local r = by_index[math.floor(x / left(1) + 1e-9)]
    return r and x <= r.x1 + 1e-9 and r or nil
  end
  -- The destination a place is in: on the great hall's stair, the balcony from its upper half on.
  plan.destination_at = function(x, y)
    local r = plan.room_at(x)
    for _, d in ipairs(r and plan.destinations or {}) do
      if d.room == r.id and (not r.balcony or (d.y > 0) == (y >= UP / 2)) then return d end
    end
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
