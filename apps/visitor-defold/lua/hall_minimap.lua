-- The map in the top-left corner (rooms/minimap.ts). In the hall: its whole floor plan (M.hall). In the
-- fashion area: the museum from above, joined by the passage through their doors, in a window that follows
-- the visitor's pin. Map units are CSS pixels. No Defold calls.
local Atelier = require "lua.atelier"
local Doors = require "lua.hall_doors"
local Plan = require "lua.hall_plan"
local M = {}

M.SCALE, M.DEPTH, M.ROW_GAP, M.PASSAGE, M.WALL = 5, 30, 14, 10, 3

-- The map's board in CSS px (museum.css .minimap). A computer keeps the web's 44 %-of-the-stage width
-- clamped to 168..250; a sideways phone is only 390-430 tall, where that clamp is 30 % of the width and
-- 35 % of the height (the owner's too-big map). There the board takes the computer's ~18-23 % share:
-- a 44 px heading (a real tap target) and a shallow window that follows the visitor's row.
function M.board(css_w, css_h, phone, folded)
  if phone then
    -- The folded card is only the place's name and the current room, so it takes the owner's
    -- narrower share of the width; the open map needs a readable plan and keeps the larger share.
    local w = folded and math.max(140, math.min(190, 0.17 * css_w)) or math.max(170, math.min(210, 0.225 * css_w))
    local head = 44
    if folded then return { w = w, h = head + 16, head = head, well = 30, well_y = 13 + head + 3 } end
    -- The open well must clear both map rows (hall + fashion area: 2 * DEPTH + ROW_GAP = 74 px)
    -- plus their walls. At 30 px it was exactly one row tall: the plan showed a single pink current
    -- room and nothing else (the owner's "almost empty bar"). 78 fits under half of a 283 px
    -- short phone, and the card starts folded.
    local well = math.max(30, math.min(78, css_h - (13 + head + 3) - 12))
    local well_y = 13 + head + 3
    return { w = w, h = well_y + well - 2, head = head, well = well, well_y = well_y }
  end
  local w = math.max(168, math.min(250, 0.44 * css_w))
  if folded then return { w = 118, h = 40.83, head = 34.83, well = 90, well_y = 48.83 } end
  return { w = w, h = 137.83, head = 34.83, well = 90, well_y = 48.83 }
end
local CLEAR = 0.85 -- rooms/doors.ts: how far in from a door a visitor coming through it stops

M.PLACES = {
  hall = { title = "The hall", theme = "hall", row = 0 },
  atelier = { title = "The fashion area", theme = "atelier", row = -1 },
}
M.ORDER = { "hall", "atelier" }

-- The atelier's rooms where lua/atelier.lua lays them out.
M.ATELIER_ROOMS = {
  { key = "entrance", label = "The entrance", tint = "atelierEntrance", startX = -10, endX = Atelier.END },
  { key = "bruce", label = "Bruce's Chronicles", tint = "collection", startX = Atelier.END, endX = Atelier.CORNER },
  { key = "cheese", label = "Cheese's Corner", tint = "collection", startX = Atelier.CORNER, endX = Atelier.CORNER_END },
}
-- core rooms/doors.ts DOOR_ROOMS maxX and the atelier's door back to the hall (DEFAULT_DOORS).
local MAX_X = { hall = 2000, atelier = 10.6 }
M.ATELIER_DOORS = { { id = "gallery", x = -3.1, to = "hall" } }

-- doors.ts doorDefs: { id -> { x, clearX, to } }.
function M.door_defs(place, doors)
  local out = {}
  for _, d in ipairs(doors) do
    if d.id then
      out[d.id] = { x = d.x, to = d.to, clearX = d.x + CLEAR <= MAX_X[place] + CLEAR / 2 and d.x + CLEAR or d.x - CLEAR }
    end
  end
  return out
end

-- links.ts linkedDoor. shortcut: GET /api/bootstrap sends the hall's doors without toDoor and none of the
-- atelier's, so a hall door into the atelier meets the atelier's default door, and that door meets the
-- hall door leading to the atelier; send toDoor from the server if doors ever move in the atelier.
function M.linked(floors, place, id)
  local d = floors[place] and floors[place].doors[id]
  if not d or not floors[d.to] then return nil end
  for other_id, o in pairs(floors[d.to].doors) do
    if o.to == place then return d.to, other_id end
  end
  return nil
end

function M.room_at(rooms, x)
  for _, r in ipairs(rooms) do if x >= r.startX and x < r.endX then return r end end
  if #rooms == 0 then return nil end
  return x < rooms[1].startX and rooms[1] or rooms[#rooms]
end

function M.door_point(floor, id)
  local d = floor.doors[id]
  if not d then return nil end
  local x = (d.x + d.clearX) / 2
  local room = M.room_at(floor.rooms, x)
  if not room then return x end
  local margin = (M.PASSAGE / 2 + M.WALL) / M.SCALE
  return math.min(room.endX - margin, math.max(room.startX + margin, x))
end

local function sorted_keys(t)
  local keys = {}
  for k in pairs(t) do keys[#keys + 1] = k end
  table.sort(keys)
  return keys
end

-- floors: { [place] = { rooms = { {key, label, tint, startX, endX, unknown?} }, doors = door_defs } }.
function M.plan(floors)
  local offsets, queue, links, linked = {}, {}, {}, {}
  if floors.hall then offsets.hall = 0; queue[1] = "hall" end
  while #queue > 0 do
    local id = table.remove(queue, 1)
    local floor = floors[id]
    for _, door in ipairs(sorted_keys(floor.doors)) do
      local to, to_door = M.linked(floors, id, door)
      if to then
        local a, b = id .. ":" .. door, to .. ":" .. to_door
        local key = a < b and a .. "|" .. b or b .. "|" .. a
        if not linked[key] then linked[key] = true; links[#links + 1] = { a = id, a_door = door, b = to, b_door = to_door } end
        if offsets[to] == nil then
          local here, there = M.door_point(floor, door), M.door_point(floors[to], to_door)
          if here and there then offsets[to] = here + offsets[id] - there; queue[#queue + 1] = to end
        end
      end
    end
  end

  local rows, row_of = {}, {}
  for _, id in ipairs(M.ORDER) do
    if floors[id] and offsets[id] and not row_of[M.PLACES[id].row] then row_of[M.PLACES[id].row] = true; rows[#rows + 1] = M.PLACES[id].row end
  end
  table.sort(rows)
  local row_y = {}
  for _, id in ipairs(M.ORDER) do
    if floors[id] and offsets[id] then
      for i, r in ipairs(rows) do if r == M.PLACES[id].row then row_y[id] = (i - 1) * (M.DEPTH + M.ROW_GAP) end end
    end
  end

  local rooms, openings, by_place = {}, {}, {}
  for _, id in ipairs(M.ORDER) do
    if row_y[id] then
      local offset, y, own = offsets[id], row_y[id], {}
      for _, room in ipairs(floors[id].rooms) do
        if room.endX > room.startX then
          local p = { place = id, key = room.key, keys = { room.key }, label = room.label,
            tint = room.tint or (id == "hall" and "gallery" or "collection"), unknown = room.unknown or false,
            x = (room.startX + offset) * M.SCALE, y = y, w = (room.endX - room.startX) * M.SCALE, h = M.DEPTH }
          local prev = own[#own]
          local merged = false
          if prev and math.abs(prev.x + prev.w - p.x) < 0.5 then
            if prev.tint == p.tint and prev.unknown == p.unknown then
              prev.w = prev.w + p.w
              prev.keys[#prev.keys + 1] = room.key
              merged = true
            else
              openings[#openings + 1] = { x = p.x, y = y + M.DEPTH * 0.25, h = M.DEPTH * 0.5, left = prev, right = p }
            end
          end
          if not merged then own[#own + 1] = p; rooms[#rooms + 1] = p end
        end
      end
      by_place[id] = own
    end
  end

  local passages = {}
  for _, l in ipairs(links) do
    local point = M.door_point(floors[l.a], l.a_door)
    if point and offsets[l.b] and row_y[l.a] and row_y[l.b] then
      local function near(place, door)
        local p = (M.door_point(floors[place], door) + offsets[place]) * M.SCALE
        for _, r in ipairs(by_place[place] or {}) do if p >= r.x and p <= r.x + r.w then return r end end
      end
      local ar, br = near(l.a, l.a_door), near(l.b, l.b_door)
      if ar and br then
        local front, back = ar, br
        if ar.y <= br.y then front, back = br, ar end
        passages[#passages + 1] = { x = (point + offsets[l.a]) * M.SCALE, y = back.y + back.h, h = front.y - (back.y + back.h), from = front, to = back }
      end
    end
  end

  local b = { left = math.huge, top = math.huge, right = -math.huge, bottom = -math.huge }
  for _, r in ipairs(rooms) do
    b.left, b.top = math.min(b.left, r.x), math.min(b.top, r.y)
    b.right, b.bottom = math.max(b.right, r.x + r.w), math.max(b.bottom, r.y + r.h)
  end
  return { rooms = rooms, openings = openings, passages = passages, offsets = offsets, row_y = row_y, bounds = b }
end

function M.pan_to(pin, size, start, finish, pad)
  if finish - start + pad * 2 <= size then return (size - (finish - start)) / 2 - start end
  return math.min(pad - start, math.max(size - pad - finish, size / 2 - pin))
end

-- The hall's plan (lua/hall_plan.lua) fitted whole in a window of w x h, room for the pin above its back row.
-- rects: { x, y, w, h, tint }, y down, joined where a row of annex rooms runs on. marks: the doors' middles.
M.PIN = 12
local EDGE = 4
local TINTS = { lobby = "entrance", cafe = "cafe", fun = "funZone", gift = "giftShop" }

-- The tile a room of the plan is drawn in.
function M.tint(room) return TINTS[room.id] or "gallery" end

function M.hall(plan, door_defs, w, h)
  local b = plan.bounds
  local k = math.min((w - EDGE * 2) / (b.x1 - b.x0), (h - M.PIN - EDGE) / (b.y1 - b.y0))
  local out = { k = k, left = (w - (b.x1 - b.x0) * k) / 2 - b.x0 * k, top = M.PIN + b.y1 * k, rects = {}, marks = {} }
  local rows = {}
  for _, list in ipairs({ plan.rooms, plan.portals }) do
    for _, r in ipairs(list) do
      local x, y = M.at(out, r.x0, r.y1)
      local right, row = x + (r.x1 - r.x0) * k, r.annex and list == plan.rooms and r.annex .. r.y0
      local o = row and rows[row]
      if o then
        right, o.x = math.max(right, o.x + o.w), math.min(x, o.x)
        o.w = right - o.x
      else
        o = { x = x, y = y, w = right - x, h = (r.y1 - r.y0) * k, tint = M.tint(r) }
        out.rects[#out.rects + 1] = o
        if row then rows[row] = o end
      end
    end
  end
  for i, d in ipairs(Doors.place(door_defs)) do
    local x, y = M.at(out, Plan.from_mock(d.x, d.wall))
    out.marks[i] = { x = x, y = y }
  end
  return out
end

-- A floor point on a map from M.hall.
function M.at(map, fx, fy) return map.left + fx * map.k, map.top - fy * map.k end

-- What the map calls a room of the hall's plan.
function M.name(room) return room.name or room.annex == "art" and "Gallery" or M.PLACES.hall.title end

-- The pin and the plan's slide for a visitor at x in place, in a window of size w x h.
function M.follow(plan, place, x, w, h)
  local offset, row_y = plan.offsets[place], plan.row_y[place]
  if not offset or not row_y then return nil end
  local pin_x, pin_y = (x + offset) * M.SCALE, row_y + M.DEPTH / 2
  local b = plan.bounds
  local pan_x, pan_y = M.pan_to(pin_x, w, b.left, b.right, 8), M.pan_to(pin_y, h, b.top, b.bottom, 8)
  return { pan_x = pan_x, pan_y = pan_y, pin_x = pin_x + pan_x, pin_y = pin_y + pan_y }
end

-- museum.css .map-room.is-current .map-floor: brightness(1.14) saturate(1.1), on 0..1 rgb.
function M.brighter(r, g, b)
  local function c(v) return math.max(0, math.min(1, v)) end
  r, g, b = c(r * 1.14), c(g * 1.14), c(b * 1.14)
  local s = 1.1
  local nr = (0.213 + 0.787 * s) * r + (0.715 - 0.715 * s) * g + (0.072 - 0.072 * s) * b
  local ng = (0.213 - 0.213 * s) * r + (0.715 + 0.285 * s) * g + (0.072 - 0.072 * s) * b
  local nb = (0.213 - 0.213 * s) * r + (0.715 - 0.715 * s) * g + (0.072 + 0.928 * s) * b
  return c(nr), c(ng), c(nb)
end

return M
