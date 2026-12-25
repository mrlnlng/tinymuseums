-- What every page of Ochre's Art Store shares, as in the owner's mocks: the stitched panel with its header, and the
-- buttons, tags and lines the pages are made of. A big screen gets the mock's own sizes.
local UI = require "main.paint.ui"
local Kit = require "main.ui_kit.stitched"

local M = {}
M.CREAM, M.WHITE, M.PINK, M.PLUM, M.REST, M.INK = 0xfcf1d1, 0xfefaf1, 0xe0668c, 0x7a1f3d, 0xead6b8, 0x4a2c22
M.OUTLINE, M.SELECTED, M.LIP = 0x70243a, 0xfff0f4, 0xcfa584
M.STAMP = 68 / 78

M.sprite = Kit.sprite

function M.add(self, x, y, w, h, action)
  if action then self.buttons[#self.buttons + 1] = { x = x, y = y, w = w, h = h, action = action } end
end

function M.left(s, root, text, x, y, w, size, color, wrap)
  return UI.label(s, root, text, x, y, w, size, { color = color or M.PLUM, wrap = wrap })
end

function M.center(s, root, text, x, y, w, size, color)
  return UI.label(s, root, text, x, y, w, size, { center = true, color = color or M.PLUM, wrap = true })
end

function M.text_h(text, size, w)
  return math.max(1, math.ceil(UI.text_width(text, size) * 1.08 / math.max(1, w))) * size * 1.3
end

function M.stamp(s, root, x, y, h)
  M.sprite(s, root, "economy", "stamp", x, y, h * M.STAMP, h)
  return h * M.STAMP
end

-- A price tag on a pink pill. Returns its width.
function M.price(s, root, value, x, y, h, size)
  local ih = h - 10
  local tw = UI.text_width(tostring(value), size)
  local w = ih * M.STAMP + 5 + tw + 22
  UI.round(s, root, x, y, w, h, h / 2, 0xf2a5bd)
  M.stamp(s, root, x + 11, y + 5, ih)
  M.left(s, root, tostring(value), x + 16 + ih * M.STAMP, y + (h - size) / 2 - 2, tw + 4, size, M.INK)
  return w
end

-- A card: white, or pink when picked.
function M.card(s, root, x, y, w, h, r, picked)
  UI.round(s, root, x, y, w, h, r, picked and M.SELECTED or M.WHITE, picked and M.PINK or M.REST, 3)
end

-- A button with a lip; kind "pink" or "cream". icon = { texture, name, w, h }, drawn after the words when icon.after.
function M.button(self, s, root, text, x, y, w, h, action, kind, size, icon)
  local _, face = UI.pill(s, root, x, y, w, h, action and kind or "faded")
  local tw = UI.text_width(text, size)
  local iw = icon and icon.w + 8 or 0
  local tx = x + (w - tw - iw) / 2
  M.left(s, root, text, tx + (icon and not icon.after and iw or 0), y + (face - size) / 2 - 2, tw + 6, size,
    (kind == "pink" or not action) and M.WHITE or M.PLUM)
  if icon then
    M.sprite(s, root, icon[1], icon[2], icon.after and tx + tw + 8 or tx, y + (face - icon.h) / 2, icon.w, icon.h)
  end
  M.add(self, x, y, w, h, action)
end

function M.back(self, s, root, x, y, big, action)
  local w, h = big and 56 or 44, big and 62 or 49
  M.sprite(s, root, "handoff", "round-cream", x, y, w, h)
  local iw = w * 0.29
  M.sprite(s, root, "handoff", "back", x + (w - iw) / 2 - 1, y + (h * 0.87 - iw * 1.7) / 2, iw, iw * 1.7)
  M.add(self, x, y, w, h, action)
end

-- "Ochre: ..." with the name in plum; a line too long for w wraps in one colour.
function M.ochre(s, root, text, x, y, w, size)
  if UI.text_width("Ochre: " .. text, size) > w then
    return UI.label(s, root, "Ochre: " .. text, x, y, w, size, { color = M.INK, wrap = true })
  end
  local nw = UI.text_width("Ochre: ", size)
  M.left(s, root, "Ochre:", x, y, nw + 4, size)
  M.left(s, root, text, x + nw + size * 0.25, y, w, size, M.INK)
end

-- The panel and its header. Returns the inside of the panel, whether the mock's own sizes fit, and how much of the
-- header's right end is taken. bare(h) says whether a short panel drops the portrait and the title.
function M.draw(self, s, root, close, bare)
  local width, height = s.css_w, s.css_h
  local big = width >= 1000 and height >= 640
  local w, h = math.min(big and 1200 or 1110, width - 16), math.min(big and 708 or width < 600 and 760 or 660, height - 16)
  local x, y = (width - w) / 2, (height - h) / 2
  gui.set_alpha(UI.box(s, root, 0, 0, width, height, 0x251611), 0.58)
  Kit.nine(s, root, "ms_panel", x, y, w, h, big and 28 or h < 420 and 14 or 22)
  local m = big and 22 or h < 420 and 3 or 7
  x, y, w, h = x + m, y + m, w - 2 * m, h - 2 * m
  local f = { x = x, y = y, w = w, h = h, big = big }
  local cw, ch = big and 50 or 40, big and 53 or 42
  M.sprite(s, root, "handoff", "close", x + w - cw - (big and 12 or 10), y + (big and 10 or 8), cw, ch)
  M.add(self, x + w - 52 - (big and 10 or 0), y + 7, big and 54 or 44, big and 58 or 44, close)
  f.right = big and 78 or 55
  if self.balance then
    local size, th = big and 22 or 15, big and 48 or 32
    local text, ih = tostring(self.balance), big and 32 or 20
    local tag = ih * M.STAMP + 8 + UI.text_width(text, size) + (big and 30 or 22)
    local tx, ty = x + w - f.right - tag, y + (big and 12 or 12)
    UI.round(s, root, tx, ty, tag, th, th / 2, M.WHITE, M.REST, big and 3 or 2)
    M.stamp(s, root, tx + (big and 12 or 9), ty + (th - ih) / 2, ih)
    M.left(s, root, text, tx + (big and 12 or 9) + ih * M.STAMP + 8, ty + (th - size) / 2 - 2, tag, size, M.INK)
    f.right = f.right + tag
  end
  f.bare = bare(h)
  if not f.bare then
    local d = big and 76 or 43
    M.sprite(s, root, "handoff", "ochre", x + 12, y + (big and 0 or 9), d, d)
    local size, room = big and 30 or 23, w - f.right - d - 28
    size = math.min(size, size * room / UI.text_width("Ochre’s Art Store", size))
    M.left(s, root, "Ochre’s Art Store", x + d + (big and 28 or 18), y + (big and 38 or 30) - size / 2 - 3, room + 10, size)
  end
  f.top = f.bare and y + 6 or y + (big and 88 or 58)
  return f
end

return M
