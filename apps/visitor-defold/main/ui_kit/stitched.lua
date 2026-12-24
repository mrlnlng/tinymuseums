-- The stitched cream look of the owner's My Studio and Costume Atelier mocks: panels, buttons, rows of words and
-- pictures. A gui that uses it names the textures "mystudio" and "handoff" ("doboicons" for the house) and the font "body".
local Plan = require "lua.my_studio"
local UI = require "main.paint.ui"

local M = {}
local TITLE, SOFT, PINK_INK = 0x7a1f3d, 0x7d5a47, 0x5e1530

function M.sprite(s, root, texture, name, x, y, w, h)
  local n = UI.box(s, root, x, y, w, h, 0xffffff)
  gui.set_texture(n, texture)
  gui.play_flipbook(n, name)
  return n
end

-- A stretched panel or button whose corners keep their shape. border: the corner's css px.
local NINE = { ms_panel = 48, ms_pink = 46, ms_gray = 46, ms_cream = 70 }
function M.nine(s, root, name, x, y, w, h, border)
  local n = M.sprite(s, root, "mystudio", name, x, y, w, h)
  local slice = NINE[name]
  local k = border / slice
  gui.set_slice9(n, vmath.vector4(slice, slice, slice, slice))
  gui.set_size(n, vmath.vector3(w / k, h / k, 0))
  gui.set_scale(n, vmath.vector3(k * s.css, k * s.css, 1))
  return n
end

function M.text_height(value, size, w)
  local font = gui.get_font_resource(hash("body"))
  return resource.get_text_metrics(font, value, { width = w * 32 / size, line_break = true }).height * size / 32
end

function M.label(s, root, value, x, y, w, size, color, center, wrap)
  return UI.label(s, root, value, x, y, w, size, { color = color, center = center, wrap = wrap })
end

function M.fitted(s, root, value, x, y, w, size, color)
  local text, at = Plan.fit(value, size, w, UI.text_width)
  M.label(s, root, text, x, y + (size - at) / 2, w, at, color, true)
end

local ICONS = {
  plus = { "mystudio", "ms_plus", 1 }, shop = { "handoff", "shop", 144 / 135 }, stamp = { "handoff", "stamp", 168 / 192 },
  house = { "doboicons", "i_home", 116 / 111 },
}
function M.icon(s, root, name, x, cy, h)
  local i = ICONS[name]
  return M.sprite(s, root, i[1], i[2], x, cy - h / 2, h * i[3], h)
end

-- Words and pictures in one centred line. parts: strings, or { icon, height }.
function M.row(s, root, parts, cx, cy, size, color, gap, max)
  gap = gap or 8
  local total = -gap
  for _, p in ipairs(parts) do
    total = total + gap + (type(p) == "string" and UI.text_width(p, size) or p[2] * ICONS[p[1]][3])
  end
  if max and total > max then -- all of it a little smaller
    local k, small = max / total, {}
    for i, p in ipairs(parts) do small[i] = type(p) == "string" and p or { p[1], p[2] * k } end
    return M.row(s, root, small, cx, cy, size * k, color, gap * k)
  end
  local x = cx - total / 2
  for _, p in ipairs(parts) do
    if type(p) == "string" then
      local tw = UI.text_width(p, size)
      M.label(s, root, p, x, cy - size / 2 - 2, tw + 4, size, color)
      x = x + tw + gap
    else
      M.icon(s, root, p[1], x, cy, p[2])
      x = x + p[2] * ICONS[p[1]][3] + gap
    end
  end
end

function M.press(self, b)
  self.buttons[#self.buttons + 1] = b
  return b
end

function M.button(self, root, kind, parts, x, y, w, h, size, action)
  local s = self.screen
  local n = M.nine(s, root, action and kind or "ms_gray", x, y, w, h, 18)
  M.row(s, root, parts, x + w / 2, y + (h - 6) / 2, size, not action and SOFT or kind == "ms_pink" and PINK_INK or TITLE, nil, w - 24)
  if action then
    local text = {}
    for _, p in ipairs(parts) do if type(p) == "string" then text[#text + 1] = p end end
    M.press(self, { node = n, label = table.concat(text, " "), x = x, y = y, w = w, h = h, action = action })
  end
  return n
end

function M.close_x(self, root, r, action)
  local n = M.sprite(self.screen, root, "handoff", "close", r.x, r.y, r.w, r.h)
  M.press(self, { node = n, label = "Close", x = r.x, y = r.y, w = r.w, h = r.h, action = action })
end

return M
