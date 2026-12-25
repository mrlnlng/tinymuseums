local M = {}
M.INK, M.CREAM, M.PINK, M.WINE, M.GOLD = 0x502d27, 0xfff1da, 0xf7ccd0, 0x98284c, 0xffda77

function M.rgb(hex, alpha)
  return vmath.vector4(math.floor(hex / 65536) / 255, math.floor(hex / 256) % 256 / 255,
    hex % 256 / 255, alpha or 1)
end

function M.place(node, s, x, y, w, h)
  gui.set_position(node, vmath.vector3(s.left + (x + w / 2) * s.css, s.top - (y + h / 2) * s.css, 0))
  gui.set_size(node, vmath.vector3(w * s.css, h * s.css, 0))
end

function M.box(s, root, x, y, w, h, color)
  local n = gui.new_box_node(vmath.vector3(), vmath.vector3(1, 1, 0))
  gui.set_parent(n, root)
  gui.set_color(n, M.rgb(color))
  M.place(n, s, x, y, w, h)
  return n
end

function M.label(s, root, value, x, y, width, size, options)
  options = options or {}
  local n = gui.new_text_node(vmath.vector3(), value)
  gui.set_parent(n, root)
  gui.set_font(n, options.heading and "ui" or "body")
  gui.set_color(n, M.rgb(options.color or M.INK))
  gui.set_pivot(n, options.center and gui.PIVOT_N or gui.PIVOT_NW)
  local scale = s.css * size / 32
  gui.set_scale(n, vmath.vector3(scale, scale, 1))
  gui.set_position(n, vmath.vector3(s.left + (x + (options.center and width / 2 or 0)) * s.css, s.top - y * s.css, 0))
  gui.set_size(n, vmath.vector3(width * 32 / size, 80 * 32 / size, 0))
  if options.wrap then gui.set_line_break(n, true) end
  return n
end

function M.button(owner, root, value, x, y, w, h, action, options)
  options = options or {}
  local s = owner.screen
  local n = M.box(s, root, x, y, w, h, options.primary and M.WINE or (options.color or M.PINK))
  gui.set_texture(n, "talk")
  gui.play_flipbook(n, "pill")
  gui.set_slice9(n, vmath.vector4(27, 27, 27, 27))
  gui.set_size(n, vmath.vector3(w * s.css * 3, h * s.css * 3, 0))
  gui.set_scale(n, vmath.vector3(1 / 3, 1 / 3, 1))
  local size = options.size or 16
  M.label(s, root, value, x, y + (h - size) / 2 - 3, w, size, {
    center = true, color = options.primary and 0xfff6e8 or M.INK,
  })
  if action then owner.buttons[#owner.buttons + 1] = { node = n, action = action, label = value, x = x, y = y, w = w, h = h } end
  return n
end

function M.circle(s, root, x, y, size, color)
  local n = gui.new_pie_node(vmath.vector3(), vmath.vector3(1, 1, 0))
  gui.set_parent(n, root)
  gui.set_outer_bounds(n, gui.PIEBOUNDS_ELLIPSE)
  gui.set_fill_angle(n, 360)
  gui.set_color(n, M.rgb(color))
  M.place(n, s, x, y, size, size)
  return n
end

function M.point(s, gx, gy)
  return (gx - s.left) / s.css, (s.top - gy) / s.css
end

-- Shop helpers (additive): picture-first widgets drawn from boxes and circles.
function M.shade(hex, f)
  local r, g, b = math.floor(hex / 65536), math.floor(hex / 256) % 256, hex % 256
  return math.floor(r * f) * 65536 + math.floor(g * f) * 256 + math.floor(b * f)
end

function M.spin(node, deg)
  gui.set_rotation(node, vmath.vector3(0, 0, deg))
  return node
end

-- Invisible tap target registered with the owner's button list.
function M.hit_area(owner, x, y, w, h, action)
  if action then owner.buttons[#owner.buttons + 1] = { action = action, x = x, y = y, w = w, h = h } end
end

-- Stamp coin: a gold disc with a ring and just the number.
function M.coin(s, root, x, y, size, value, color)
  local gold = color or M.GOLD
  M.circle(s, root, x, y, size, M.shade(gold, 0.72))
  M.circle(s, root, x + size * 0.08, y + size * 0.08, size * 0.84, gold)
  M.circle(s, root, x + size * 0.18, y + size * 0.18, size * 0.64, M.shade(gold, 0.93))
  local text = tostring(value)
  local fs = math.max(8, size * (#text >= 3 and 0.38 or 0.46))
  M.label(s, root, text, x - size * 0.2, y + (size - fs) / 2 - 1, size * 1.4, fs, { center = true })
end

-- A row of small pips; the first `filled` are solid.
function M.pips(s, root, cx, y, n, filled, size)
  local gap = size * 0.55
  local x = cx - (n * size + (n - 1) * gap) / 2
  for i = 1, n do
    M.circle(s, root, x + (i - 1) * (size + gap), y, size, i <= filled and M.INK or 0xe3d5c2)
  end
end

-- Redesign helpers (additive). A rounded rectangle of true corner radius r, drawn from the economy atlas's white
-- pill (126x120, corners ~56 px, so a node radius of r is node scale r / 56; the owner's gui needs the "economy" texture). With `border` the
-- rectangle is a border-coloured one with a fill-coloured one inset by bw. Returns the outer node.
function M.round(s, root, x, y, w, h, r, fill, border, bw)
  local function one(nx, ny, nw, nh, nr, color)
    nr = math.max(1, math.min(nr, nw / 2, nh / 2))
    local n = M.box(s, root, nx, ny, nw, nh, color)
    gui.set_texture(n, "economy")
    gui.play_flipbook(n, "pill")
    gui.set_slice9(n, vmath.vector4(56, 56, 56, 56))
    local k = nr / 56
    gui.set_size(n, vmath.vector3(nw * s.css / (k * s.css), nh * s.css / (k * s.css), 0))
    gui.set_scale(n, vmath.vector3(k * s.css, k * s.css, 1))
    return n
  end
  if border and bw and bw > 0 then
    local outer = one(x, y, w, h, r, border)
    one(x + bw, y + bw, w - 2 * bw, h - 2 * bw, r - bw, fill)
    return outer
  end
  return one(x, y, w, h, r, fill)
end

-- The handoff's button: a pill standing on its lip, inside w x h. kind "pink", "faded" (a pink one that
-- can't be pressed), "cream" (tan edge) or "plum" (cream, plum edge). Returns its node and the height of its face.
local PILLS = { pink = { 0xf08aab, 0x70243a, 0x70243a }, faded = { 0xf7c9d3, 0xcfa3ac, 0xcfa3ac },
  cream = { 0xfefaf1, 0xcfa584, 0xcfa584 }, plum = { 0xfefaf1, 0x70243a, 0xcfa584 } }
function M.pill(s, root, x, y, w, h, kind)
  local c, face = PILLS[kind], h - (h >= 48 and 5 or 4)
  local group = gui.new_box_node(vmath.vector3(), vmath.vector3())
  gui.set_parent(group, root)
  M.round(s, group, x, y + h - face, w, face, face / 2, c[3])
  M.round(s, group, x, y, w, face, face / 2, c[1], c[2], 3)
  return group, face
end

-- Width in CSS px of a one-line string at font size `size` (labels are scaled from a 32 px font).
function M.text_width(value, size, heading)
  local font = gui.get_font_resource(hash(heading and "ui" or "body"))
  return resource.get_text_metrics(font, value).width * size / 32
end

-- A label whose right edge sits at xr (the width is measured, not estimated).
function M.label_right(s, root, value, xr, y, size, options)
  local width = M.text_width(value, size, options and options.heading)
  return M.label(s, root, value, xr - width - 2, y, width + 4, size, options)
end

return M
