-- The bakery's nodes. Everything is placed in CSS px from its parent's top-left (y down), like
-- main/odyssey/odyssey.gui_script; a pastry's own drawing is in pastry units (320 across, y up) inside its group.
local Dobo = require "main.ui_kit.dobo"
local Kit = require "lua.dobo_art"
local Catalog = require "lua.bakery_catalog"
local Icing = require "lua.bakery_icing"
local Layout = require "lua.bakery_layout"

local M = {}
local SIZE = { ui = 32, body = 32, title = 48 } -- the fonts' design sizes (main/gui/*.font)
local BG = { bg_counter = "bgc", bg_bench = "bgb", bg_table = "bgt" }

function M.hex(c, a)
  return vmath.vector4(math.floor(c / 65536) / 255, math.floor(c / 256) % 256 / 255, c % 256 / 255, a or 1)
end
M.INK, M.CREAM, M.WINE, M.GOLD = 0x502d27, 0xfff4de, 0x8c2447, 0xf2b84b

-- Each frosting: edge (the shadow under the line), body, and its shine, or a whipped one's ridges.
M.ICING = {
  berry = { 0x6d1732, 0xb42a55, 0xf0a0b4 },
  chocolate = { 0x35190f, 0x6f3a22, 0xc89a78 },
  vanilla = { 0xa87b45, 0xfff1d2, 0xf0d9ae },
  pistachio = { 0x55702f, 0xb4d088, 0x9fc074 },
}
function M.frosting(family) return family == "tart" and "chocolate" or "berry" end -- of a design on its own
-- The visible flat top of each 512 px picture, measured from it: centre x, y and radius. That centre is the
-- pastry space's (0, 0), and REACH units (the designs' 125 and a little) span the radius.
local TOP = { cookie = { 247, 233, 194 }, tart = { 256, 256, 169 }, cake = { 256, 232, 192 } }
local REACH = 128
M.RIM = 134 -- icing stops here, just past the flat top

function M.group(parent, x, y, k)
  local n = gui.new_box_node(vmath.vector3(x, -y, 0), vmath.vector3(1, 1, 0))
  gui.set_visible(n, false)
  gui.set_inherit_alpha(n, true)
  if k then gui.set_scale(n, vmath.vector3(k, k, 1)) end
  if parent then gui.set_parent(n, parent) end
  return n
end

function M.box(parent, art, b, color, alpha)
  local n = gui.new_box_node(vmath.vector3(b.x + b.w / 2, -b.y - b.h / 2, 0), vmath.vector3(b.w, b.h, 0))
  gui.set_size_mode(n, gui.SIZE_MODE_MANUAL)
  gui.set_inherit_alpha(n, true)
  if art then gui.set_texture(n, BG[art] or "art"); gui.play_flipbook(n, art) end
  if color or alpha then gui.set_color(n, M.hex(color or 0xffffff, alpha)) end
  gui.set_parent(n, parent)
  return n
end

-- A picture kept in proportion inside b, standing on its bottom edge when `stand` is set.
function M.picture(parent, art, b, aspect, stand)
  local w = math.min(b.w, b.h * aspect)
  local h = w / aspect
  return M.box(parent, art, { x = b.x + (b.w - w) / 2, y = b.y + (b.h - h) * (stand and 1 or 0.5), w = w, h = h })
end

function M.kit(parent, art, b)
  return Dobo.skin(M.box(parent, nil, b), art, b.w, b.h, 1, art:find("^btn") ~= nil or art:find("^bar") ~= nil)
end

function M.glyph(parent, name, cx, cy, size)
  local a = Kit.icons["i_" .. name]
  local w = size * a.w / a.h
  return M.kit(parent, "i_" .. name, { x = cx - w / 2, y = cy - size / 2, w = w, h = size })
end

-- A flat box with round corners of radius rad.
function M.round(parent, b, rad, color, alpha)
  local n = M.box(parent, "disc", b, color, alpha)
  local k = math.min(rad, b.w / 2, b.h / 2) / 32
  gui.set_slice9(n, vmath.vector4(32, 32, 32, 32))
  gui.set_size(n, vmath.vector3(b.w / k, b.h / k, 0))
  gui.set_scale(n, vmath.vector3(k, k, 1))
  return n
end

-- Words inside b, shrunk until they fit it. opts: font, color, left, top, wrap.
function M.text(parent, s, b, px, opts)
  opts = opts or {}
  local font = opts.font or "ui"
  local res = gui.get_font_resource(font)
  local k
  while true do
    k = px / SIZE[font]
    local m = resource.get_text_metrics(res, s, { width = b.w / k, line_break = opts.wrap or false })
    if px <= 8 or (m.width * k <= b.w + 0.5 and m.height * k <= b.h + 0.5) then break end
    px = px * 0.95
  end
  local px_x = opts.left and b.x or b.x + b.w / 2
  local n = gui.new_text_node(vmath.vector3(px_x, -(opts.top and b.y or b.y + b.h / 2), 0), s)
  gui.set_font(n, font)
  gui.set_scale(n, vmath.vector3(k, k, 1))
  gui.set_pivot(n, opts.top and (opts.left and gui.PIVOT_NW or gui.PIVOT_N) or (opts.left and gui.PIVOT_W or gui.PIVOT_CENTER))
  gui.set_size(n, vmath.vector3(b.w / k, b.h / k, 0))
  gui.set_line_break(n, opts.wrap or false)
  gui.set_color(n, M.hex(opts.color or M.INK))
  gui.set_shadow(n, vmath.vector4(0, 0, 0, 0))
  gui.set_inherit_alpha(n, true)
  gui.set_parent(n, parent)
  return n
end

---------------------------------------------------------------- icing

-- Put node n on the line (x1, y1)-(x2, y2), `w` wide with round ends, in pastry units.
local function lay(n, x1, y1, x2, y2, w)
  local dx, dy = x2 - x1, y2 - y1
  gui.set_position(n, vmath.vector3((x1 + x2) / 2, (y1 + y2) / 2, 0))
  gui.set_rotation(n, vmath.vector3(0, 0, math.deg(math.atan2(dy, dx))))
  gui.set_size(n, vmath.vector3((math.sqrt(dx * dx + dy * dy) + w) * 64 / w, 64, 0))
end

local function capsule(parent, w, color, alpha)
  local n = gui.new_box_node(vmath.vector3(), vmath.vector3(64, 64, 0))
  gui.set_size_mode(n, gui.SIZE_MODE_MANUAL)
  gui.set_texture(n, "art")
  gui.play_flipbook(n, "disc")
  gui.set_slice9(n, vmath.vector4(32, 0, 32, 0))
  gui.set_scale(n, vmath.vector3(w / 64, w / 64, 1))
  gui.set_color(n, M.hex(color, alpha))
  gui.set_inherit_alpha(n, true)
  gui.set_parent(n, parent)
  return n
end

-- A pastry filling the square b. Returns its group (pastry units, y up), and where (0, 0) is and px per unit.
function M.pastry(parent, family, b)
  local cx, cy, radius = unpack(TOP[family])
  local px = b.w / 512
  local x, y, unit = b.x + cx * px, b.y + cy * px, radius * px / REACH
  M.box(parent, "pastry_" .. family, b)
  return M.group(parent, x, y, unit), x, y, unit
end

local function draw_lines(g, lines, tol, w, color)
  for _, pts in ipairs(lines) do
    pts = Layout.simplify(pts, tol)
    for i = 2, #pts do lay(capsule(g, w, color), pts[i - 1][1], pts[i - 1][2], pts[i][1], pts[i][2], w) end
  end
end

-- In little a pale frosting needs its edge to show on a pale top.
local function lines_in(g, lines, w, frosting)
  local c = M.ICING[frosting]
  if Catalog.FROSTINGS[frosting].whipped then draw_lines(g, lines, 3, w + 12, c[1]) end
  draw_lines(g, lines, 3, w, c[2])
end

local function lines_of(id)
  local lines = {}
  for i, p in ipairs(Catalog.get(id).paths) do lines[i] = p.pts end
  return lines
end

-- A finished design in little (tickets, the shelf of new designs, the book), one node per straight piece.
function M.design(g, motif, w, frosting)
  lines_in(g, lines_of(motif.id), w or 15, frosting or M.frosting(motif.family))
end

-- The player's own strokes in little.
function M.piece(g, frosting, strokes)
  lines_in(g, Layout.lines(strokes), 14, frosting)
end

M.BIT = 36 -- a topping's size, in pastry units
function M.bits(g, bits, alpha)
  for _, b in ipairs(bits or {}) do
    M.box(g, "top_" .. b[1], { x = b[2] - M.BIT / 2, y = -b[3] - M.BIT / 2, w = M.BIT, h = M.BIT }, 0xffffff, alpha)
  end
end

-- A whole pastry in the square b: { family, frosting, bits, and design (an id) or strokes }.
function M.treat(parent, b, look)
  local family = look.family or "cookie"
  local g = M.pastry(parent, family, b)
  local frosting = look.frosting or M.frosting(family)
  if look.strokes then M.piece(g, frosting, look.strokes)
  elseif look.design then M.design(g, Catalog.get(look.design), nil, frosting) end
  M.bits(g, look.bits)
  return g
end

-- What was asked for, as a treat.
function M.wanted(order)
  local bits = {}
  if order.topping then for i, p in ipairs(Catalog.spots(order.motif)) do bits[i] = { order.topping, p[1], p[2] } end end
  return { family = order.family, frosting = order.frosting, design = order.motif, bits = bits }
end

-- The order as a pale shape to work over. The colors are mixed rather than see-through, so crossing pieces do not darken.
function M.shade(g, order)
  local c = M.ICING[order.frosting][Catalog.FROSTINGS[order.frosting].whipped and 1 or 2]
  local mixed = 0
  for _, unit in ipairs({ 65536, 256, 1 }) do
    local a, b = math.floor(c / unit) % 256, math.floor(0xf8e6c0 / unit) % 256
    mixed = mixed + math.floor(a * 0.3 + b * 0.7) * unit
  end
  draw_lines(g, lines_of(order.motif), 3, 15, mixed)
  M.bits(g, M.wanted(order).bits, 0.42)
end

function M.ghost(g, id, bold)
  for pass = 1, 2 do
    for _, d in ipairs(Icing.dashes(id, 9, 11)) do
      local w = pass == 1 and (bold and 11 or 7.5) or (bold and 5.5 or 4)
      lay(capsule(g, w, pass == 1 and (bold and 0x000000 or 0x9a6238) or 0xffffff, pass == 1 and not bold and 0.75 or 1),
        d[1], d[2], d[3], d[4], w)
    end
  end
end

-- How far from the line icing still counts (the shop's nozzle example).
function M.band(g, id, w)
  local lines = {}
  for i, p in ipairs(Catalog.get(id).paths) do lines[i] = p.pts end
  draw_lines(g, lines, 3, w, 0xfff0bd)
end

-- The raised line being piped: three stacked runs of capsules (edge, body, shine) that follow trace.segments.
-- Nodes are appended, and kept for reuse when the trace starts again (trace.version).
local PASS = { { 16, 0, -2.5 }, { 13, 0, 0 }, { 3.5, -2, 2.6 } } -- width, offset
function M.icing(g, frosting)
  local whipped = Catalog.FROSTINGS[frosting].whipped
  local ink = { nodes = { {}, {}, {} }, layers = {}, used = 0, done = 0 }
  for i = 1, 3 do ink.layers[i] = M.group(g, PASS[i][2], -PASS[i][3]) end
  function ink:sync(trace)
    if self.version ~= trace.version then
      for i = 1, 3 do for _, n in ipairs(self.nodes[i]) do gui.set_enabled(n, false) end end
      self.version, self.used, self.done, self.last = trace.version, 0, 0, nil
    end
    local segments = trace.segments
    for at = self.done + 1, #segments do
      local s, last = segments[at], self.last
      local joined = last and last[5] == s[5] and (s[1] - last[3]) ^ 2 + (s[2] - last[4]) ^ 2 < 64
      local x, y = s[1], s[2]
      if joined then x, y = last[3], last[4] end
      -- Steps of a few units make one capsule until it is long enough to show a corner.
      if joined and self.ax and (s[3] - self.ax) ^ 2 + (s[4] - self.ay) ^ 2 < 49 then x, y = self.ax, self.ay
      else
        self.used = self.used + 1
        self.ax, self.ay = x, y
      end
      for i = 1, 3 do
        local n = self.nodes[i][self.used]
        if not n then
          n = capsule(self.layers[i], PASS[i][1], M.ICING[frosting][i])
          self.nodes[i][self.used] = n
        end
        gui.set_enabled(n, true)
        if i == 3 and whipped then
          -- The ridges of a star tip: a slanted mark across the line.
          local dx, dy = s[3] - x, s[4] - y
          local d = math.max(1e-6, math.sqrt(dx * dx + dy * dy))
          local ax, ay = (dx - 1.6 * dy) / d * 2.6, (dy + 1.6 * dx) / d * 2.6
          lay(n, s[3] + 2 - ax, s[4] - 2.6 - ay, s[3] + 2 + ax, s[4] - 2.6 + ay, 2.6)
        else lay(n, x, y, s[3], s[4], PASS[i][1]) end
      end
      self.last = s
    end
    self.done = #segments
  end
  return ink
end

return M
