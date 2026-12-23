-- Hand-painted art helpers for the painting feature (see lua/paint_art.lua and tools/export-paint-art.mjs).
-- The GUI that uses these needs a texture named "paintart" -> /assets/paint-art/paintart.atlas in its .gui file.
-- All x, y, w, h are css px in the owner's screen layout `s`, like main/paint/ui.lua. Single owner: do not edit
-- this file in a worker branch; report what is missing.
local UI = require "main.paint.ui"
local Art = require "lua.paint_art"

local M = {}
M.TEXTURE = "paintart"
local SCALE = Art.SCALE

-- A picture stretched to (w, h); `color` (0xRRGGBB) tints the white fill layers, nil keeps it as drawn.
function M.image(s, root, name, x, y, w, h, color, alpha)
  local n = UI.box(s, root, x, y, w, h, color or 0xffffff)
  gui.set_texture(n, M.TEXTURE)
  gui.play_flipbook(n, name)
  if alpha then gui.set_color(n, UI.rgb(color or 0xffffff, alpha)) end
  return n
end

-- A stretchable frame (sheet9, board9, cradle9, card9, card9_light, pill_*): 9-slice, borders keep their painted size.
function M.frame(s, root, name, x, y, w, h, color)
  local a = Art.art[name]
  local n = M.image(s, root, name, x, y, w, h, color)
  gui.set_slice9(n, vmath.vector4(a.slice, a.slice, a.slice, a.slice))
  gui.set_size(n, vmath.vector3(w * s.css * SCALE, h * s.css * SCALE, 0))
  gui.set_scale(n, vmath.vector3(1 / SCALE, 1 / SCALE, 1))
  return n
end

-- An image at its natural logical size, top-left at (x, y); `k` scales it.
function M.sprite(s, root, name, x, y, k, color)
  local a = Art.art[name]
  return M.image(s, root, name, x, y, a.w * (k or 1), a.h * (k or 1), color)
end

-- A paint tube `h` css px tall in pigment `color`; (x, y) is the top-left of its box (w = h * 44 / 84).
function M.tube(s, root, x, y, h, color)
  local w = h * 44 / 84
  local body = M.image(s, root, "tube_body", x, y, w, h, color)
  M.image(s, root, "tube_line", x, y, w, h)
  M.image(s, root, "tube_dot", x, y, w, h, color)
  return body, w
end

-- A daub of paint, diameter ~d css px, centred on (cx, cy). variant "a".."d", or "mix" (sharp when large, no ring); opts.line draws the brown outline,
-- opts.ring a pink selection ring behind it, opts.hl = false drops the two highlight dashes.
function M.daub(s, root, cx, cy, d, color, variant, opts)
  opts = opts or {}
  variant = variant or "a"
  local w, h = d * 64 / 50, d * 56 / 50
  if opts.ring then M.image(s, root, "daub_ring_" .. variant, cx - w * 76 / 64 / 2, cy - h * 68 / 56 / 2, w * 76 / 64, h * 68 / 56) end
  local fill = M.image(s, root, "daub_" .. variant, cx - w / 2, cy - h / 2, w, h, color)
  if opts.line then M.image(s, root, "daub_line_" .. variant, cx - w / 2, cy - h / 2, w, h) end
  if opts.hl ~= false then M.image(s, root, variant == "mix" and "daub_hl_mix" or "daub_hl", cx - w / 2, cy - h / 2, w, h) end
  return fill
end

-- A round bowl/well of diameter d, centred on (cx, cy). color nil = the dashed empty well with a plus.
function M.bowl(s, root, cx, cy, d, color, selected)
  local x, y = cx - d / 2, cy - d / 2
  if not color then return M.image(s, root, "bowl_empty", x, y, d, d) end
  if selected then M.image(s, root, "bowl_ring", cx - d * 68 / 56 / 2, cy - d * 68 / 56 / 2, d * 68 / 56, d * 68 / 56) end
  local n = M.image(s, root, "bowl_fill", x, y, d, d, color)
  M.image(s, root, "bowl_line", x, y, d, d)
  M.image(s, root, "bowl_hl", x, y, d, d)
  if selected then M.image(s, root, "check_white", cx - d * .25, cy - d * .21, d * .5, d * .43) end
  return n
end

-- Row of `total` hand-drawn pips centred on cx, the first `filled` dark.
function M.pips(s, root, cx, y, total, filled, size)
  size = size or 8
  local gap = size * .45
  local x0 = cx - (total * size + (total - 1) * gap) / 2
  for i = 1, total do
    M.image(s, root, i <= filled and "pip_on" or "pip_off", x0 + (i - 1) * (size + gap), y, size, size)
  end
end

return M
