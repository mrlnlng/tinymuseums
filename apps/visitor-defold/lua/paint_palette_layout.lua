-- Palette / mixing sheet geometry for the Paint feature (spec: paint-and-auction-design.md section 3.4).
-- Pure numbers, no Defold calls. M.compute(w, h, opts) returns screen-pixel rects { x, y, w, h }
-- (origin top-left, y grows downward) that the GUI task places nodes from.
--
-- Modes: upright phone (short side < 500, h >= w) -> "sheet" (bottom sheet under the canvas);
--        sideways phone (short side < 500, w > h)  -> "rail" (right rail beside the canvas);
--        tablet / desktop (short side >= 500)       -> "dock" (panel docked left of the canvas).
--
-- opts (all optional):
--   safe       = { l, t, r, b }  safe-area insets in px, default all 0
--   toolbar_h  = height of the toolbar strip kept under the canvas, default 56.
--                sheet: the sheet sits above it. rail/dock: the panel runs the full safe height
--                (the toolbar is assumed to span only the canvas column); canvas.h excludes it.
--
-- Result fields: mode, panel, canvas, wells[1..12], well_labels[1..12], well_label_inside,
--   rack{ rect, cells[1..per_page], cell_w, cell_h, per_row, rows, per_page, dots },
--   swatch, parts_bar, stepper{ minus, value, plus }, chips[1..3], uses, primary, scrape.
-- Tubes beyond rack.per_page are reached by swiping / mouse-dragging / wheel over rack.rect; rack.dots is
-- the (non-interactive) page indicator strip. Wells are 6x2 (sheet, dock) or 4x3 (rail).
-- Text rects are at least LABEL_H tall: Sniglet body at ~14 px plus leading.
local M = {}

M.MIN_TOUCH = 44
M.LABEL_H = 18
M.DEFAULT_TOOLBAR_H = 56
M.PHONE_SHORT_SIDE = 500
M.WELLS = 12

local PAD, GAP, GRID_GAP = 8, 4, 6
local TUBE_MIN_W = 76

local function rect(x, y, w, h)
  return { x = math.floor(x + 0.5), y = math.floor(y + 0.5), w = math.floor(w + 0.5), h = math.floor(h + 0.5) }
end

local function clamp(v, lo, hi) return math.max(lo, math.min(hi, v)) end

-- Moves every rect inside t (nested tables allowed; plain numbers and flags are left alone).
local function shift(t, dx, dy)
  if type(t) ~= "table" then return end
  if t.x and t.w then t.x, t.y = t.x + dx, t.y + dy; return end
  for _, v in pairs(t) do shift(v, dx, dy) end
end

local function rack(x, y, cw, rows)
  local n = math.max(1, math.floor((cw + GAP) / (TUBE_MIN_W + GAP)))
  local cell_w = math.floor((cw - (n - 1) * GAP) / n)
  local cell_h = M.MIN_TOUCH
  local cells = {}
  for r = 0, rows - 1 do
    for c = 0, n - 1 do
      cells[#cells + 1] = rect(x + c * (cell_w + GAP), y + r * (cell_h + GAP), cell_w, cell_h)
    end
  end
  local h = rows * cell_h + (rows - 1) * GAP
  return {
    rect = rect(x, y, cw, h), cells = cells, cell_w = cell_w, cell_h = cell_h,
    per_row = n, rows = rows, per_page = n * rows,
    dots = rect(x, y + h + 2, cw, 6),
  }, h + 2 + 6
end

local function stepper(x, y)
  return {
    minus = rect(x, y, 44, 44), value = rect(x + 48, y, 64, 44), plus = rect(x + 116, y, 44, 44),
  }
end

-- One column: wells (6x2, labels below), rack, recipe, stepper + chips, uses, button + scrape.
local function stack(x, y, cw, rack_rows)
  local out = { wells = {}, well_labels = {}, well_label_inside = false, chips = {} }
  local size = clamp(math.floor((cw - 5 * GRID_GAP) / 6), M.MIN_TOUCH, 56)
  local gx = x + math.floor((cw - (6 * size + 5 * GRID_GAP)) / 2)
  local pitch = size + M.LABEL_H + GAP
  for i = 0, M.WELLS - 1 do
    local c, r = i % 6, math.floor(i / 6)
    local wx, wy = gx + c * (size + GRID_GAP), y + r * pitch
    out.wells[i + 1] = rect(wx, wy, size, size)
    out.well_labels[i + 1] = rect(wx, wy + size, size, M.LABEL_H)
  end
  out.well_size = size
  local cy = y + 2 * pitch - GAP + GRID_GAP

  local rk, rh = rack(x, cy, cw, rack_rows)
  out.rack = rk
  cy = cy + rh + GRID_GAP

  out.swatch = rect(x, cy, 56, 56)
  out.parts_bar = rect(x + 64, cy + 6, cw - 64, 44)
  cy = cy + 56 + GRID_GAP

  out.stepper = stepper(x, cy)
  for i = 0, 2 do out.chips[i + 1] = rect(x + 168 + i * 54, cy, 48, 44) end
  cy = cy + 44 + GAP

  out.uses = rect(x, cy, cw, 40)
  cy = cy + 40 + GRID_GAP

  local pw = math.floor(cw * 0.6)
  out.primary = rect(x, cy, pw, 48)
  out.scrape = rect(x + pw + 8, cy, cw - pw - 8, 48)
  cy = cy + 48
  return out, cy - y
end

-- Right rail for sideways phones: column A = wells 4x3 (labels inside), chips, uses; column B = rack,
-- recipe, stepper, primary, scrape. Returns the content and the rail width.
local function rail(x, y, panel_h)
  local out = { wells = {}, well_labels = {}, well_label_inside = true, chips = {} }
  local inner_h = panel_h - 2 * 6
  local size = clamp(math.floor((inner_h - GAP - 44 - GAP - 54 - 2 * GAP) / 3), M.MIN_TOUCH, 48)
  local a_w = 4 * size + 3 * GAP
  local b_w = 3 * TUBE_MIN_W + 2 * GAP + 4
  local ax, by = x + PAD, y + 6
  for i = 0, M.WELLS - 1 do
    local c, r = i % 4, math.floor(i / 4)
    local wx, wy = ax + c * (size + GAP), by + r * (size + GAP)
    out.wells[i + 1] = rect(wx, wy, size, size)
    out.well_labels[i + 1] = rect(wx, wy + (size - M.LABEL_H) / 2, size, M.LABEL_H)
  end
  out.well_size = size
  local cy = by + 3 * size + 2 * GAP + GAP
  local chip_w = math.floor((a_w - 2 * GAP) / 3)
  for i = 0, 2 do out.chips[i + 1] = rect(ax + i * (chip_w + GAP), cy, chip_w, 44) end
  out.uses = rect(ax, cy + 44 + GAP, a_w, 54)

  local bx = ax + a_w + PAD
  local ry = by
  local rk, rh = rack(bx, ry, b_w, 1)
  out.rack = rk
  ry = ry + rh + GAP
  out.swatch = rect(bx, ry, 44, 44)
  out.parts_bar = rect(bx + 52, ry, b_w - 52, 44)
  ry = ry + 44 + GAP
  out.stepper = stepper(bx, ry)
  ry = ry + 44 + GAP
  out.primary = rect(bx, ry, b_w, 44)
  ry = ry + 44 + GAP
  out.scrape = rect(bx, ry, b_w, 44)
  return out, a_w + b_w + 3 * PAD
end

function M.compute(w, h, opts)
  opts = opts or {}
  local s = opts.safe or {}
  local safe = { l = s.l or 0, t = s.t or 0, r = s.r or 0, b = s.b or 0 }
  local toolbar_h = opts.toolbar_h or M.DEFAULT_TOOLBAR_H
  local uw, uh = w - safe.l - safe.r, h - safe.t - safe.b
  local layout, mode

  if math.min(w, h) >= M.PHONE_SHORT_SIDE then
    mode = "dock"
    local pw = clamp(math.floor(uw * 0.3 + 0.5), 360, 440)
    layout = stack(safe.l + 12, safe.t + 12, pw - 24, 2)
    layout.panel = rect(safe.l, safe.t, pw, uh)
    layout.canvas = rect(safe.l + pw, safe.t, uw - pw, uh - toolbar_h)
  elseif w > h then
    mode = "rail"
    local rail_w
    layout, rail_w = rail(0, safe.t, uh)
    -- content was laid out at x = 0 of the rail; shift to the right edge
    local rx = w - safe.r - rail_w
    shift(layout, rx, 0)
    layout.panel = rect(rx, safe.t, rail_w, uh)
    layout.canvas = rect(safe.l, safe.t, rx - safe.l, uh - toolbar_h)
  else
    mode = "sheet"
    local cw = uw - 24
    local content, ch = stack(0, 0, cw, 1)
    local ph = ch + 2 * PAD
    local py = h - safe.b - toolbar_h - ph
    shift(content, safe.l + 12, py + PAD)
    layout = content
    layout.panel = rect(safe.l, py, uw, ph)
    layout.canvas = rect(safe.l, safe.t, uw, py - safe.t)
  end

  layout.mode, layout.w, layout.h, layout.safe, layout.toolbar_h = mode, w, h, safe, toolbar_h
  return layout
end

-- Rects the player taps (each must be >= MIN_TOUCH). Returns { { name, rect }, ... }.
function M.interactive(l)
  local list = {}
  local function add(name, r) list[#list + 1] = { name = name, rect = r } end
  for i, r in ipairs(l.wells) do add("well" .. i, r) end
  for i, r in ipairs(l.rack.cells) do add("tube" .. i, r) end
  add("parts_bar", l.parts_bar)
  add("minus", l.stepper.minus)
  add("plus", l.stepper.plus)
  for i, r in ipairs(l.chips) do add("chip" .. i, r) end
  add("primary", l.primary)
  add("scrape", l.scrape)
  return list
end

-- Every rect that is drawn (interactive plus labels, swatch, value, uses, dots, panel, canvas).
function M.visible(l)
  local list = M.interactive(l)
  local function add(name, r) list[#list + 1] = { name = name, rect = r } end
  for i, r in ipairs(l.well_labels) do add("well_label" .. i, r) end
  add("rack", l.rack.rect)
  add("dots", l.rack.dots)
  add("swatch", l.swatch)
  add("value", l.stepper.value)
  add("uses", l.uses)
  add("panel", l.panel)
  add("canvas", l.canvas)
  return list
end

return M
