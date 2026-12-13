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

return M
