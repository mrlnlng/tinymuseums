-- Mixing-table geometry for the Paint feature (mocks: output/paint-mocks/02-mixing-*.png).
-- Pure numbers, no Defold calls. M.compute(w, h, opts) returns screen-pixel rects { x, y, w, h }
-- (origin top-left, y grows downward) that palette.gui_script places nodes from.
--
-- Modes: upright phone (short side < 500, h >= w) -> "sheet" (cream sheet filling the bottom, canvas sliver above);
--        sideways phone (short side < 500, w > h)  -> "rail" (two-column panel on the right, canvas beside it);
--        tablet / desktop (short side >= 500)       -> "dock" (the sheet docked left of the canvas).
--
-- opts (all optional): safe = { l, t, r, b } insets in px; toolbar_h = strip kept under the canvas (default 56).
--
-- Result: mode, panel, canvas, title, close, swatch, name, [card, kicker, bar, hint (sheet/dock only)],
--   rows[1..4] = { row, tube, name, pips, minus, count, plus }, uses (status/notice area),
--   tubes_label, rack{ rect, cells, per_row, rows, per_page, cell_w, cell_h, dots },
--   lighter, darker, wells_label, wells (wells_per rects), wells_per (12 sheet/dock, 4 rail: swipe for the rest),
--   primary (Save to well), pip (pip width, gap).
local M = {}

M.MIN_TOUCH = 44
M.LABEL_H = 18
M.DEFAULT_TOOLBAR_H = 56
M.PHONE_SHORT_SIDE = 500
M.WELLS = 12
M.ROWS = 4

local function rect(x, y, w, h)
  return { x = math.floor(x + 0.5), y = math.floor(y + 0.5), w = math.floor(w + 0.5), h = math.floor(h + 0.5) }
end

local function clamp(v, lo, hi) return math.max(lo, math.min(hi, v)) end

local function shift(t, dx, dy)
  if type(t) ~= "table" then return end
  if t.x and t.w then t.x, t.y = t.x + dx, t.y + dy; return end
  for _, v in pairs(t) do shift(v, dx, dy) end
end

-- Tubes in a row of 44+ px cells; more tubes than a page holds are reached by swiping over rack.rect.
local function rack(x, y, cw, cell_h, min_w)
  local n = math.max(1, math.floor(cw / min_w))
  local cell_w = math.floor(cw / n)
  local cells = {}
  for c = 0, n - 1 do cells[c + 1] = rect(x + c * cell_w, y, cell_w, cell_h) end
  return {
    rect = rect(x, y, cell_w * n, cell_h), cells = cells, cell_w = cell_w, cell_h = cell_h,
    per_row = n, rows = 1, per_page = n,
    dots = rect(x, y + cell_h, cw, 4),
  }
end

-- Pips are 10 per row (the part cap); fit them to the room beside the tube picture.
local function pip_size(room)
  local w = clamp(math.floor((room - 9 * 3) / 10), 6, 9)
  return { w = w, gap = clamp(math.floor((room - 10 * w) / 9), 2, 3) }
end

local function row_parts(x, y, w, pitch, name_x)
  local pad = 44
  local plus = rect(x + w - pad, y, pad, pad)
  local count = rect(plus.x - 36, y, 36, pad)
  local minus = rect(count.x - pad, y, pad, pad)
  return {
    row = rect(x, y, w, pitch - 4), tube = rect(x + 2, y + 2, 16, 40),
    name = rect(x + name_x, y + 3, minus.x - (x + name_x) - 4, 18),
    pips = rect(x + name_x, y + 24, minus.x - (x + name_x) - 4, 14),
    minus = minus, count = count, plus = plus,
  }
end

-- Vertical metrics, roomiest first; compute() takes the first that fits the room.
local LEVELS = {
  { top = 22, card = 92, hint = 54, pitch = 50, gap = 6, save = 52 },
  { top = 16, card = 86, hint = 50, pitch = 46, gap = 5, save = 48 },
  { top = 10, card = 76, hint = 44, pitch = 46, gap = 3, save = 44 },
}
local TUBE_H, PILL_H, WELL = 34, 20, 44

-- One column (sheet / dock): title + close, mix card, hint, rows, tubes, lighter / darker, wells, save.
local function stack(x, y, cw, m)
  local out = { wells = {}, wells_per = M.WELLS }
  local cy = y + m.top
  out.title = rect(x, cy, cw - 52, 44)
  out.close = rect(x + cw - 44, cy, 44, 44)
  cy = cy + 44 + m.gap
  out.card = rect(x, cy, cw, m.card)
  local sd = math.min(74, m.card - 12)
  out.swatch = rect(x + 13, cy + (m.card - sd) / 2, sd, sd)
  local tx, tw = x + 13 + sd + 9, cw - (13 + sd + 9) - 14
  out.kicker = rect(tx, cy + math.floor(m.card * 0.13), tw, 16)
  out.name = rect(tx, cy + math.floor(m.card * 0.13) + 18, tw, 24)
  out.bar = rect(tx, cy + m.card - math.floor(m.card * 0.3), tw, 10)
  cy = cy + m.card + m.gap
  out.hint = rect(x, cy, cw, m.hint)
  out.uses = out.hint
  cy = cy + m.hint + m.gap + 2
  out.rows = {}
  for i = 1, M.ROWS do out.rows[i] = row_parts(x, cy + (i - 1) * m.pitch, cw, m.pitch, 27) end
  out.pip = pip_size(out.rows[1].pips.w)
  cy = cy + M.ROWS * m.pitch + 2
  out.tubes_label = rect(x, cy, cw, M.LABEL_H)
  cy = cy + M.LABEL_H + 2
  out.rack = rack(x, cy, cw, TUBE_H + 4 + PILL_H, 46)
  cy = cy + TUBE_H + 4 + PILL_H + m.gap
  local bw = math.floor((cw - 12) / 2)
  out.lighter = rect(x, cy, bw, 44)
  out.darker = rect(x + cw - bw, cy, bw, 44)
  cy = cy + 44 + m.gap + 2
  out.wells_label = rect(x, cy, cw, M.LABEL_H)
  cy = cy + M.LABEL_H + 2
  local gap = (cw - 6 * WELL) / 5
  for i = 0, M.WELLS - 1 do
    out.wells[i + 1] = rect(x + (i % 6) * (WELL + gap), cy + math.floor(i / 6) * (WELL + 8), WELL, WELL)
  end
  cy = cy + 2 * WELL + 8 + m.gap + 2
  out.primary = rect(x, cy, cw, m.save)
  cy = cy + m.save
  return out, cy - y
end

-- Sideways phone: left column = swatch + title + the four part rows; right column = close, tubes,
-- lighter / darker, a four-well strip (swipe for the rest) and Save.
local function rail(x, y, panel_w, panel_h)
  local out = { wells = {}, wells_per = 4 }
  local pad, lw = 12, 246
  local lx, rx = x + pad, x + pad + lw + 10
  local rw = panel_w - (rx - x) - pad
  local ty = y + 6
  out.swatch = rect(lx, ty, 52, 52)
  out.title = rect(lx + 62, ty + 2, lw - 62, 24)
  out.name = rect(lx + 62, ty + 28, lw - 62, 22)
  out.rows = {}
  for i = 1, M.ROWS do out.rows[i] = row_parts(lx, ty + 60 + (i - 1) * 46, lw, 46, 27) end
  out.pip = pip_size(out.rows[1].pips.w)
  local r4 = out.rows[4].row
  out.uses = rect(r4.x, r4.y, r4.w, r4.h)
  out.tubes_label = rect(rx, ty + 2, rw - 52, M.LABEL_H)
  out.close = rect(rx + rw - 44, ty, 44, 44)
  local cy = ty + 44 + 2
  out.rack = rack(rx, cy, rw, 58, 44)
  cy = cy + 58 + 4
  local bw = math.floor((rw - 8) / 2)
  out.lighter = rect(rx, cy, bw, 44)
  out.darker = rect(rx + rw - bw, cy, bw, 44)
  cy = cy + 44 + 4
  local gap = (rw - 4 * WELL) / 3
  for i = 0, 3 do out.wells[i + 1] = rect(rx + i * (WELL + gap), cy, WELL, WELL) end
  out.wells_label = rect(rx, cy, rw, WELL)
  cy = cy + WELL + 4
  out.primary = rect(rx, cy, rw, 44)
  return out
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
    for i, m in ipairs(LEVELS) do
      layout = stack(safe.l + 21, safe.t, pw - 42, m)
      if i == #LEVELS or select(2, stack(0, 0, pw - 42, m)) + 12 <= uh then break end
    end
    layout.panel = rect(safe.l, safe.t, pw, uh)
    layout.canvas = rect(safe.l + pw, safe.t, uw - pw, uh - toolbar_h)
  elseif w > h then
    mode = "rail"
    local rail_w = clamp(uw - 170, 480, 512)
    layout = rail(0, safe.t, rail_w, uh)
    local rx = w - safe.r - rail_w
    shift(layout, rx, 0)
    layout.panel = rect(rx, safe.t, rail_w, uh)
    layout.canvas = rect(safe.l, safe.t, rx - safe.l, uh - toolbar_h)
  else
    mode = "sheet"
    local cw = uw - 42
    local m, ch
    for i, level in ipairs(LEVELS) do
      m = level
      local _, hh = stack(0, 0, cw, level)
      ch = hh + 12
      if i == #LEVELS or ch <= uh - toolbar_h - 8 then break end
    end
    local bottom = h - safe.b - toolbar_h
    local py = math.max(safe.t, bottom - ch)
    layout = stack(safe.l + 21, py, cw, m)
    layout.panel = rect(safe.l, py, uw, bottom - py)
    -- the sheet covers nearly everything (mock); the easel keeps a thin strip of canvas above it
    layout.canvas = rect(safe.l, safe.t, uw, math.max(1, py - safe.t))
  end

  layout.mode, layout.w, layout.h, layout.safe, layout.toolbar_h = mode, w, h, safe, toolbar_h
  return layout
end

-- Rects the player taps (each must be >= MIN_TOUCH). Returns { { name, rect }, ... }.
function M.interactive(l)
  local list = {}
  local function add(name, r) list[#list + 1] = { name = name, rect = r } end
  add("close", l.close)
  for i, r in ipairs(l.wells) do add("well" .. i, r) end
  for i, r in ipairs(l.rack.cells) do add("tube" .. i, r) end
  for i, r in ipairs(l.rows) do add("minus" .. i, r.minus); add("plus" .. i, r.plus) end
  add("lighter", l.lighter)
  add("darker", l.darker)
  add("primary", l.primary)
  return list
end

-- Every rect that is drawn (interactive plus text, swatch, card, hint, panel, canvas).
function M.visible(l)
  local list = M.interactive(l)
  local function add(name, r) if r then list[#list + 1] = { name = name, rect = r } end end
  add("title", l.title)
  add("name", l.name)
  add("swatch", l.swatch)
  add("card", l.card)
  add("hint", l.hint)
  add("tubes_label", l.tubes_label)
  add("wells_label", l.mode ~= "rail" and l.wells_label or nil)
  add("rack", l.rack.rect)
  for i, r in ipairs(l.rows) do add("row" .. i, r.row) end
  add("panel", l.panel)
  add("canvas", l.canvas)
  return list
end

-- A name for a mix, worked out here from the mix colour (paint_mix.mix_color) and how many colours went in.
local HUES = {
  { 15, "A warm red" }, { 40, "A bright orange" }, { 68, "A sunny yellow" }, { 165, "A leafy green" },
  { 200, "A soft teal" }, { 255, "A clear blue" }, { 300, "A deep violet" }, { 345, "A rosy pink" }, { 361, "A warm red" },
}

function M.mix_name(rgb, colours)
  local r, g, b = rgb[1] / 255, rgb[2] / 255, rgb[3] / 255
  local hi, lo = math.max(r, g, b), math.min(r, g, b)
  local sat, d = hi == 0 and 0 or (hi - lo) / hi, hi - lo
  local hue = 0
  if d > 0 then
    if hi == r then hue = ((g - b) / d) % 6 elseif hi == g then hue = (b - r) / d + 2 else hue = (r - g) / d + 4 end
    hue = hue * 60
  end
  if colours >= 4 and sat < 0.65 then return "Muddy brown" end
  if hi < 0.2 then return "Near black" end
  if sat < 0.12 then return hi > 0.85 and "Soft white" or "A quiet grey" end
  if hue >= 15 and hue < 50 and hi < 0.62 then return "A warm brown" end
  for _, band in ipairs(HUES) do if hue < band[1] then return band[2] end end
  return "A warm red"
end

-- The family word for a pigment in the notebook line ("Sky Blue" -> "blue").
function M.family(name)
  return (name:match("(%S+)$") or name):lower()
end

return M
