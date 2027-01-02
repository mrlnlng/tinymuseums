-- Hand-painted art helpers for the painting feature (see tools/export-paint-art.mjs).
-- The GUI that uses these needs a texture named "paintart" -> /assets/paint-art/paintart.atlas in its .gui file.
-- All x, y, w, h are css px in the owner's screen layout `s`, like main/paint/ui.lua. Single owner: do not edit
-- this file in a worker branch; report what is missing.
local UI = require "main.paint.ui"

local M = {}
M.TEXTURE = "paintart"

-- A picture stretched to (w, h); `color` (0xRRGGBB) tints the white fill layers, nil keeps it as drawn.
function M.image(s, root, name, x, y, w, h, color)
  local n = UI.box(s, root, x, y, w, h, color or 0xffffff)
  gui.set_texture(n, M.TEXTURE)
  gui.play_flipbook(n, name)
  return n
end

-- A round bowl/well of diameter d, centred on (cx, cy).
function M.bowl(s, root, cx, cy, d, color)
  local x, y = cx - d / 2, cy - d / 2
  local n = M.image(s, root, "bowl_fill", x, y, d, d, color)
  M.image(s, root, "bowl_line", x, y, d, d)
  M.image(s, root, "bowl_hl", x, y, d, d)
  return n
end

return M
