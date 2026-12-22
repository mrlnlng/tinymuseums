-- The painting screen's tools (Brush, Water, Eraser, Undo), their one slider, and where everything on the screen goes.
local Strokes = require "lua.paint_strokes"
local Dabs = require "lua.paint_dabs"

local M = {}
M.LIST = {
  { id = "brush", label = "Brush", hint = "Brush: paint with the color you picked." },
  { id = "water", label = "Water", hint = "Water makes paint less opaque, so colors underneath show through." },
  { id = "eraser", label = "Eraser", hint = "Eraser: rub paint away." },
  { id = "undo", label = "Undo" },
}
M.SIZE = { id = "size", label = "Size", min = 4, max = 40, start = 16 }
M.OPACITY = { id = "opacity", label = "Opacity", min = 10, max = 100, start = 50 }
M.PANEL_PAD, M.PANEL_ROW = 10, 46 -- the palette panel: its padding and its bottom row of buttons
M.BORDER, M.LEDGE = 5, 12 -- the canvas's border and the easel's ledge under it

function M.hint(tool)
  for _, t in ipairs(M.LIST) do if t.id == tool then return t.hint end end
end

-- Water thins the paint, so its slider is the opacity; the size stays as it was set.
function M.slider(tool) return tool == "water" and M.OPACITY or M.SIZE end

function M.at(slider, share)
  return math.floor(slider.min + math.max(0, math.min(1, share)) * (slider.max - slider.min) + 0.5)
end

function M.share(slider, value) return (value - slider.min) / (slider.max - slider.min) end

-- The slider's size is in screen px of the mock's 340 px wide canvas; a stroke is in canvas px.
function M.brush(size, canvas_w)
  return math.max(4, math.min(Strokes.MAX_BRUSH, math.floor(size * canvas_w / 340 + 0.5)))
end

-- What a stroke with this tool carries: well, brush, opacity.
function M.stroke(tool, well, size, opacity, canvas_w)
  local brush = M.brush(size, canvas_w)
  if tool == "eraser" then return Strokes.ERASER_WELL, brush, nil end
  return well, brush, tool == "water" and opacity < 100 and opacity or nil
end

local function palette_h(rows) return 2 * M.PANEL_PAD + rows * Dabs.CELL + 6 + M.PANEL_ROW end
local function palette_rows(room, most) return math.max(1, math.min(most, math.floor((room - palette_h(0)) / Dabs.CELL))) end

-- { art, hint, slider, tools, palette, stand, short }: css px rectangles. `art` is the canvas inside its border;
-- `hint` is missing when there is no room for the bubble (its words then go under the title).
function M.plan(width, height)
  local b = M.BORDER
  if width >= height then
    local top, tools_h, slider_h = 56, 63, 30
    local tall = height - top >= 420
    if tall then top, tools_h, slider_h = 66, 78, 34 end
    local side = width >= 1000 and 372 or width >= 700 and 300 or 260
    local room = height - top - 8
    local art_w = math.max(60, math.min(width - 36 - side - 2 * b, (room - 2 * b - M.LEDGE) * 4 / 3))
    local gx = (width - (art_w + 2 * b + 12 + side)) / 2
    local x = gx + art_w + 2 * b + 12
    local fixed = (tall and 64 or 0) + slider_h + 4 + tools_h + 4
    local rows = palette_rows(room - fixed, 6)
    local y = top + math.max(0, (room - fixed - palette_h(rows)) / 2)
    local out = { short = not tall }
    if tall then out.hint = { x = x, y = y, w = side, h = 56 }; y = y + 64 end
    out.slider = { x = x + 8, y = y, w = side - 16, h = slider_h }
    out.tools = { x = x + 4, y = y + slider_h + 4, w = side - 8, h = tools_h }
    out.palette = { x = x, y = y + slider_h + 4 + tools_h + 4, w = side, h = palette_h(rows) }
    local art_h = art_w * 0.75
    out.art = { x = gx + b, y = top + (room - art_h - M.LEDGE - 2 * b) / 2 + b, w = art_w, h = art_h }
    local sw = math.min(art_w * 0.7, (art_h + 60) * 337 / 470)
    out.stand = { x = out.art.x + (art_w - sw) / 2, y = out.art.y - b - 18, w = sw, h = height - out.art.y + b + 18 }
    return out
  end
  local col = math.min(width - 24, 560)
  local top = height >= 800 and 96 or 78
  local slider_h, tools_h, hint_h = 34, 78, 56
  local below = 2 * b + M.LEDGE + 6 + hint_h + 4 + slider_h + 6 + tools_h + 8 + 8
  local full = math.min(width - 40 - 2 * b, 700)
  local art_w = math.min(full, math.max(180, (height - top - below - palette_h(2)) * 4 / 3))
  local art_h = art_w * 0.75
  local rows = palette_rows(height - top - below - art_h, 6)
  local spare = math.max(0, height - top - below - art_h - palette_h(rows))
  if rows == 6 then top = top + spare * 0.4 end
  local x = (width - col) / 2
  local out = { art = { x = (width - art_w) / 2, y = top + b, w = art_w, h = art_h } }
  local y = out.art.y + art_h + b + M.LEDGE + 6
  out.hint = { x = x + 12, y = y, w = col - 24, h = hint_h }
  y = y + hint_h + 4
  out.slider = { x = x + 16, y = y, w = col - 32, h = slider_h }
  y = y + slider_h + 6
  out.tools = { x = x + 14, y = y, w = col - 28, h = tools_h }
  y = y + tools_h + 8
  out.palette = { x = x + 4, y = y, w = col - 8, h = palette_h(rows) }
  local sw = art_w * 0.92
  out.stand = { x = (width - sw) / 2, y = top - 26, w = sw, h = out.slider.y + slider_h - top + 26 }
  return out
end

return M
