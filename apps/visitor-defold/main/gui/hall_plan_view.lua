-- Draws a plan laid out by lua/hall_minimap.lua: rooms, walls, openings, numbered stairs, the entrance, and a key in the
-- plan's empty corners. Everything hangs off one node at the map's top left, in CSS px, so sliding moves that node alone.
local Map = require "lua.hall_minimap"
local M = {}

local INK, PAPER, WHITE = 0x55312a, 0xfdf6e3, 0xffffff
local CRIMSON, PINK, BROWN = 0xad2e4b, 0xe5487a, 0x7a5a4e
local FONT_PX = 32 -- ui.font's own size
local WALL = Map.WALL
-- What stands for a room where its tile is large enough: animation, width over height, tint.
local PICTURES = {
  foyer = { "help-center", 811 / 1039 }, cafe = { "cup", 1, 0x8a4b2f }, gift = { "gift", 193 / 185 },
  green = { "lyre", 338 / 460 }, pond = { "koi", 2 }, fun = { "balloon", 121 / 306 }, party = { "stage", 931 / 879 },
  westbay = { "owl", 338 / 460 }, bluewest = { "frame", 415 / 294 }, blue = { "frame", 415 / 294 }, blueeast = { "helmet", 291 / 460 },
}

local function rgb(hex, a)
  if type(hex) == "string" then hex = tonumber(hex:sub(2), 16) end
  return vmath.vector4(math.floor(hex / 65536) / 255, math.floor(hex / 256) % 256 / 255, hex % 256 / 255, a or 1)
end
M.rgb = rgb

-- The lettering is all capitals; an accented letter comes small unless it is asked for large.
function M.capitals(value) return (value:gsub("é", "É")) end

local function hang(root, n, x, y, color)
  gui.set_parent(n, root)
  gui.set_position(n, vmath.vector3(x, -y, 0))
  gui.set_color(n, color)
  return n
end

-- Centred on x, y.
function M.box(root, x, y, w, h, color, a)
  return hang(root, gui.new_box_node(vmath.vector3(), vmath.vector3(w, h, 0)), x, y, rgb(color, a))
end

local function dot(root, x, y, d, color)
  local n = gui.new_pie_node(vmath.vector3(), vmath.vector3(d, d, 0))
  gui.set_perimeter_vertices(n, 20)
  return hang(root, n, x, y, rgb(color))
end

function M.picture(root, name, x, y, w, h, tint)
  local n = M.box(root, x, y, w, h, tint or WHITE)
  gui.set_texture(n, "map")
  gui.play_flipbook(n, name)
  return n
end

function M.width(value, px)
  return resource.get_text_metrics(gui.get_font_resource("ui"), value).width * px / FONT_PX
end

-- One label, `px` high or as much less as `most` wide asks for. at: "left", "right" or the middle.
function M.text(root, value, x, y, px, color, most, at)
  value = M.capitals(value)
  local wide = 0
  for line in value:gmatch("[^\n]+") do wide = math.max(wide, M.width(line, px)) end
  if most and wide > most then px = px * most / wide end
  local n = gui.new_text_node(vmath.vector3(), value)
  gui.set_font(n, "ui")
  gui.set_pivot(n, at == "left" and gui.PIVOT_W or at == "right" and gui.PIVOT_E or gui.PIVOT_CENTER)
  gui.set_shadow(n, vmath.vector4(0))
  gui.set_outline(n, vmath.vector4(0))
  gui.set_leading(n, 0.95)
  gui.set_scale(n, vmath.vector3(px / FONT_PX, px / FONT_PX, 1))
  return hang(root, n, x, y, rgb(color))
end

-- A room's name on one line or, where that would make it small, on the two most even ones.
local function name_lines(name, px, most)
  if M.width(name, px) <= most then return name, 1 end
  local best, least = name, M.width(name, px)
  for i = 1, #name do
    if name:sub(i, i) == " " then
      local w = math.max(M.width(name:sub(1, i - 1), px), M.width(name:sub(i + 1), px))
      if w < least then best, least = name:sub(1, i - 1) .. "\n" .. name:sub(i + 1), w end
    end
  end
  return best, best:find("\n") and 2 or 1
end

local function opening(root, o, big, len)
  local function part(along, off, l, t, color)
    if o.upright then return M.box(root, o.x + off, o.y + along, t, l, color) end
    return M.box(root, o.x + along, o.y + off, l, t, color)
  end
  part(0, 0, len, WALL + 1, PAPER)
  for _, s in ipairs { -1, 1 } do part(s * len / 2, 0, 3, WALL * 2.6, INK) end
  for i = big and -1 or 0, big and 1 or 0 do
    dot(root, o.x + (o.upright and i * 13 or 0), o.y + (o.upright and 0 or i * 13), big and 4 or 3.5, BROWN)
  end
end

local function stair_end(root, map, s)
  local t, big = s.tile, map.ch >= 90
  local h, high = math.max(16, math.min(24, map.ch * 0.18)), big and map.ch * 0.3 or 0
  local w = h * 1.75
  local x = math.max(t.x + w / 2 + WALL, math.min(t.x + t.w - w / 2 - WALL, s.x))
  local y = t.y + t.h - WALL - high - h / 2 - 1
  if big then M.picture(root, "stair", x, t.y + t.h - WALL / 2 - high / 2, high * 0.76, high) end
  for _, k in ipairs { { 3, WHITE }, { 0, CRIMSON } } do
    M.box(root, x, y, w - h, h + k[1], k[2])
    for _, side in ipairs { -1, 1 } do dot(root, x + side * (w - h) / 2, y, h + k[1], k[2]) end
  end
  M.text(root, tostring(s.n), x - w * 0.2, y, h * 0.72, WHITE)
  local arrow = M.box(root, x + w * 0.21, y, h * 0.62, h * 0.38, WHITE)
  gui.set_texture(arrow, "dobo")
  gui.play_flipbook(arrow, s.up and "arrow_up_cream" or "arrow_down_cream")
end

-- The two empty corners say what the marks mean.
local function key(root, map, stairs)
  local cw, ch = map.cw, map.ch
  local x, y = map.floors[1].x + 2 * cw + 10, map.floors[1].y + 2 * ch
  local px, most = math.max(11, math.min(15, ch * 0.13)), cw - 38
  local pin = M.picture(root, "pin", x + 10, y + ch * 0.3, 22, 22)
  M.text(root, "you are here", x + 25, y + ch * 0.3, px, INK, most, "left")
  opening(root, { x = x + 10, y = y + ch * 0.7 }, false, 14)
  M.text(root, "way through", x + 25, y + ch * 0.7, px, INK, most, "left")
  x, y = map.floors[2].x + 2 * cw + 10, map.floors[2].y + 2 * ch
  if cw < 150 or ch < 90 then
    return M.text(root, "Stairs join\nmatching\nnumbers", x, y + ch / 2 + 2, math.min(px, (ch - 6) / 3), INK, cw - 14, "left"), pin
  end
  M.text(root, "Stairs join", x, y + ch * 0.17, 15, INK, cw - 14, "left")
  for i, s in ipairs(stairs) do
    local at = y + ch * (0.17 + 0.22 * i)
    dot(root, x + 9, at, 19, CRIMSON)
    M.text(root, tostring(s.n), x + 9, at, 13, WHITE)
    M.text(root, s.from .. " · " .. s.to, x + 24, at, 13, INK, cw - 38, "left")
  end
end

-- `root` is made under `parent`; returns the view the functions below move.
function M.new(parent, map)
  local root = gui.new_box_node(vmath.vector3(), vmath.vector3())
  gui.set_parent(root, parent)
  local view = { root = root, map = map }
  local big = map.ch >= 90
  for i, title in ipairs { "Ground floor", "Upstairs" } do
    M.text(root, title, map.floors[i].x + 1, map.floors[i].y - Map.HEAD / 2 - 2, 18, INK, nil, "left")
  end
  for _, t in ipairs(map.tiles) do M.box(root, t.x + t.w / 2 + 2, t.y + t.h / 2 + 4, t.w + WALL, t.h + WALL, INK, 0.16) end
  for _, t in ipairs(map.tiles) do M.box(root, t.x + t.w / 2, t.y + t.h / 2, t.w + WALL, t.h + WALL, INK) end
  view.fills = {}
  for _, t in ipairs(map.tiles) do view.fills[t.id] = M.box(root, t.x + t.w / 2, t.y + t.h / 2, t.w - WALL, t.h - WALL, t.tint) end
  -- The visitor's own room and the one the keyboard is on, each a frame inside the walls.
  local function frame(color, thick)
    local f = { thick = thick, color = color }
    for i = 1, 4 do f[i] = M.box(root, 0, 0, 1, 1, color) end
    return f
  end
  view.here, view.focus = frame(PINK, 3), frame(CRIMSON, 5)

  local staired = {}
  for _, s in ipairs(map.stairs) do staired[s.tile.id] = s end
  for _, t in ipairs(map.tiles) do
    local px = big and math.min(19, map.ch * 0.15) or 13.5
    local value, lines = name_lines(t.name, px, t.w - 16)
    local y = t.y + WALL + (big and map.ch * 0.1 or 1) + px * lines / 2
    M.text(root, value, t.x + t.w / 2, y, px, INK, t.w - 14)
    local art = PICTURES[t.id]
    if big and art and not t.doors then
      local h = math.min(map.ch * 0.42, (map.cw - (staired[t.id] and 80 or 30)) / art[2], map.cw * 0.45 / art[2])
      -- Beside the stair, on its free side.
      local s, x = staired[t.id], t.x + t.w * 0.5
      if s then x = s.x > x and t.x + (t.w - 56) / 2 or t.x + t.w - (t.w - 56) / 2 end
      local y = t.y + t.h - WALL - 13 - h / 2
      if art[1] == "frame" then
        M.box(root, x, y, h * art[2] * 0.8, h * 0.72, 0x5f86c4)
        M.box(root, x, y - h * 0.18, h * art[2] * 0.8, h * 0.36, 0xa9c8ee)
      end
      M.picture(root, art[1], x, y, h * art[2], h, art[3])
    end
  end
  for _, o in ipairs(map.openings) do opening(root, o, big, math.max(16, math.min(map.cw, map.ch) * 0.34)) end
  local e, w = map.entrance, math.max(20, map.ch * 0.34)
  M.box(root, e.x, e.y, w, WALL + 1, PAPER)
  for _, s in ipairs { -1, 1 } do M.box(root, e.x + s * w / 2, e.y, 3, WALL * 2.6, INK) end
  local arrow = M.box(root, e.x, e.y + 13, 15, 10, CRIMSON)
  gui.set_texture(arrow, "dobo")
  gui.play_flipbook(arrow, "arrow_up_red")
  gui.set_color(arrow, rgb(WHITE))
  M.text(root, "Entrance", e.x + 13, e.y + 14, 14, CRIMSON, nil, "left")
  local ends = {}
  for _, s in ipairs(map.stairs) do
    stair_end(root, map, s)
    ends[s.n] = ends[s.n] or { n = s.n }
    ends[s.n][s.up and "from" or "to"] = s.tile.name
  end
  key(root, map, ends)
  view.pin = M.picture(root, "pin", 0, 0, 1, 1)
  gui.set_pivot(view.pin, gui.PIVOT_S)
  return view
end

function M.door(view, d, locked)
  local p, root = d.place, view.root
  local x, floor = d.x + d.w / 2, d.y + d.h - 16
  local h = math.min(d.h - 17, (d.w - 4) / p.aspect)
  local y = floor - h / 2
  d.ring = dot(root, x, y, h + 8, PAPER)
  gui.set_enabled(d.ring, false)
  M.picture(root, p.picture, x, y, h * p.aspect, h)
  M.text(root, p.label, x, floor + 8, 14, INK, d.w - 6)
  if locked then
    local icon = M.box(root, x + h * p.aspect / 2 + 9, d.y + 9, 16, 16, WHITE)
    gui.set_texture(icon, "doboicons")
    gui.play_flipbook(icon, "i_lock")
  end
end

local function around(f, t, on)
  for _, n in ipairs(f) do gui.set_enabled(n, on ~= nil and on ~= false) end
  if not on then return end
  local x0, y0, w, h, k = t.x + WALL / 2, t.y + WALL / 2, t.w - WALL, t.h - WALL, f.thick
  local sides = { { x0 + w / 2, y0 + k / 2, w, k }, { x0 + w / 2, y0 + h - k / 2, w, k }, { x0 + k / 2, y0 + h / 2, k, h }, { x0 + w - k / 2, y0 + h / 2, k, h } }
  for i, s in ipairs(sides) do
    gui.set_position(f[i], vmath.vector3(s[1], -s[2], 0))
    gui.set_size(f[i], vmath.vector3(s[3], s[4], 0))
  end
end

-- Tile ids or nil: where the visitor is, what the mouse is over, what the keyboard is on.
function M.mark(view, here, over, focus, hovered_door)
  local by_id = view.map.by_id
  around(view.here, by_id[here], here and by_id[here])
  around(view.focus, by_id[focus], focus and by_id[focus])
  for id, n in pairs(view.fills) do
    local t = by_id[id]
    if t.doors then
      for _, d in ipairs(t.doors) do gui.set_enabled(d.ring, focus == d.id or hovered_door == d) end
    end
    local c = rgb(t.tint)
    if id == here or id == over then c = c + (vmath.vector4(1) - c) * 0.45 end
    gui.set_color(n, c)
  end
end

-- The tip at x, y of the map; nil hides it. The picture has a few px of air under the tip.
function M.pin(view, x, y, lift)
  gui.set_enabled(view.pin, x ~= nil)
  if not x then return end
  local d = view.map.ch >= 90 and 34 or 23
  gui.set_size(view.pin, vmath.vector3(d, d, 0))
  gui.set_position(view.pin, vmath.vector3(x, -(y + d * 0.06 - lift), 0))
end

return M
