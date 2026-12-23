-- Where everything on the Advent Hunt screens goes, in frame px (y down). A wide window gets the mocks'
-- 1366 x 768 frame, fitted and centred; the wall and floor run on to the window's edges. An upright one
-- (not in the mocks) gets the tree on top and a compact calendar, eight tiles to a row, under it.
-- No Defold calls.
local Advent = require "lua.advent"

local M = {}

local function tiles(x, y, w, cols, gap, tile_h)
  local out, tw = {}, (w - gap * (cols - 1)) / cols
  for day = 1, Advent.COUNT do
    local col, row = (day - 1) % cols, math.floor((day - 1) / cols)
    out[day] = { x = x + col * (tw + gap), y = y + row * (tile_h + gap), w = tw, h = tile_h }
  end
  return out
end

local function tree_in(x, y, w, h)
  local k = math.min(w / Advent.BOX.w, h / Advent.BOX.h)
  local tw, th = Advent.BOX.w * k, Advent.BOX.h * k
  return { x = x + (w - tw) / 2, y = y + h - th, w = tw, h = th }
end

-- view: "ask", "decorate" or "full". vw, vh: the visible window in CSS px. safe: its insets.
function M.build(view, vw, vh, safe)
  safe = safe or {}
  local l, r, t, b = safe.left or 0, safe.right or 0, safe.top or 0, safe.bottom or 0
  local aw, ah = vw - l - r, vh - t - b
  local L = {}
  local function frame(w, h)
    local k = math.min(aw / w, ah / h)
    -- ox, oy: the frame's corner in the window. The room is drawn past it on every side.
    L.frame = { k = k, w = w, h = h, ox = l + (aw - w * k) / 2, oy = t + (ah - h * k) / 2 }
  end
  if view == "ask" then
    local w, h = 380, 368
    local k = math.min(1.25, aw / (w + 28), ah / (h + 28))
    L.frame = { k = k, w = w, h = h, ox = l + (aw - w * k) / 2, oy = t + (ah - h * k) / 2 }
    L.card = { x = 0, y = 0, w = w, h = h }
    L.yes = { x = 90, y = 230, w = 200, h = 60 }
    L.no = { x = 120, y = 302, w = 140, h = 46 }
    return L
  end
  if aw >= ah * 1.1 then
    frame(1366, 768)
    L.baseboard = 628
    if view == "full" then
      L.tree = { x = 424, y = 20, w = 518, h = 745 }
      L.note = { x = 32, y = 24, w = 320, h = 80 }
      L.move = { x = 1010, y = 684, w = 176, h = 56 }
      L.done = { x = 1202, y = 684, w = 132, h = 56 }
      return L
    end
    L.tree = { x = 165, y = 91, w = 471, h = 677 }
    L.pill = { x = 32, y = 24, w = 220, h = 42, px = 18 }
    L.panel = { x = 712, y = 24, w = 626, h = 720 }
    L.title = { x = 742, y = 68, px = 38 }
    L.subtitle = { x = 742, y = 114, w = 360 }
    L.badge = { x = 1138, y = 60, w = 170, h = 38, px = 19 }
    L.tiles, L.tile_scale = tiles(742, 151, 566, 6, 10, 98), 1
    L.legend = { x = 742, y = 600 }
    L.tip = { x = 742, y = 660, w = 418, h = 58, px = 16 }
    L.done = { x = 1172, y = 660, w = 136, h = 58, px = 22 }
    return L
  end
  -- Upright: 390 px wide, as tall as the window allows (at least 600).
  local k = math.min(aw / 390, ah / 600)
  local W, H = aw / k, ah / k
  L.frame = { k = k, w = W, h = H, ox = l, oy = t }
  local x = (W - 390) / 2
  if view == "full" then
    L.note = { x = x + 45, y = 14, w = 300, h = 74 }
    L.tree = tree_in(x + 8, 100, 374, H - 100 - 84)
    L.move = { x = x + 24, y = H - 70, w = 180, h = 54 }
    L.done = { x = x + 220, y = H - 70, w = 146, h = 54 }
  else
    local top = H - 262
    L.panel = { x = x + 6, y = top, w = 378, h = 256 }
    L.pill = { x = x + 12, y = 12, w = 168, h = 34, px = 15 }
    L.title = { x = x + 22, y = top + 25, px = 25 }
    L.badge = { x = x + 236, y = top + 10, w = 134, h = 30, px = 15 }
    L.tiles, L.tile_scale = tiles(x + 18, top + 50, 354, 8, 6, 43), 0.62
    L.tip = { x = x + 18, y = top + 198, w = 236, h = 48, px = 14 }
    L.done = { x = x + 262, y = top + 198, w = 110, h = 48, px = 19 }
    L.tree = tree_in(x + 8, 52, 374, top - 52 - 6)
  end
  L.baseboard = L.tree.y + L.tree.h * 0.80
  return L
end

return M
