-- Mixing-table geometry for the Paint feature: the "chip field" (mocks: output/paint-mocks/mixing-options/F2-painted-*.png).
-- Pure numbers, no Defold calls. M.compute(w, h, opts) returns screen-pixel rects { x, y, w, h }
-- (origin top-left, y grows downward) that palette.gui_script places nodes from.
--
-- Two reference frames, both copied from the mocks and scaled to fit:
--   upright phone (short side < 500, h >= w) -> "sheet": the cream sheet fills the bottom (382 x 774 ref), canvas = a sliver above;
--   sideways phone and tablet / desktop       -> "rail" / "dock": one wide card (733 x 259 ref), centred.
-- opts (all optional): safe = { l, t, r, b } insets in px; toolbar_h = strip kept under the sheet (default 0).
--
-- Result: mode, k (scale), panel, canvas, handle (sheet only), title, flower, close, cradle_a, cradle_b, result { cx, cy, d },
--   board, hole, field { x0, y0, dx, dy, d, rect } (centre of col 1 / row 1, pitch, daub diameter, drag area),
--   white / black { cx, cy, d } markers, rack{ rect, cells, per_row, rows, per_page, cell_w, cell_h, dots, tube_h, pips_y },
--   wells (12 rects) + well_d, wells_per, primary (Pour into well N), sparkles.
local M = {}

M.MIN_TOUCH = 44
M.DEFAULT_TOOLBAR_H = 0
M.PHONE_SHORT_SIDE = 500
M.WELLS = 12
M.COLS, M.ROWS = 9, 7

local function rect(x, y, w, h)
  return { x = math.floor(x + 0.5), y = math.floor(y + 0.5), w = math.floor(w + 0.5), h = math.floor(h + 0.5) }
end

local function clamp(v, lo, hi) return math.max(lo, math.min(hi, v)) end

local function r(x, y, w, h) return { x = x, y = y, w = w, h = h } end

-- Reference frames, relative to the panel's top-left. Numbers read off the F2 mocks (see build3.mjs).
local function upright_ref()
  local f = { pw = 382, ph = 774 }
  f.handle = r(159, 12, 64, 12)
  f.title = r(20, 30, 210, 40)
  f.flower = r(228, 23, 48, 39)
  f.close = r(318, 24, 48, 48)
  f.cradle_a, f.cradle_b = r(26, 88, 76, 98), r(280, 88, 76, 98)
  f.tube_h = 70
  f.result = { cx = 191, cy = 134, d = 96 }
  f.sparkles = { { cx = 146, cy = 90, w = 18 }, { cx = 242, cy = 180, w = 14 } }
  f.board = r(10, 204, 362, 268)
  f.hole = r(336, 444, 24, 18)
  f.white, f.black = { cx = 36, cy = 236, d = 20 }, { cx = 36, cy = 438, d = 20 }
  f.field = { x0 = 68, y0 = 238, dx = 32.4, dy = 33.2, d = 24 }
  f.rack = { x = 22, y = 487, pitch = 48.3, cell_w = 48, cell_h = 88, n = 7, tube_h = 58, tube_cy = 33, pips_y = 79 }
  f.wells = { x = 59, y = 594, pitch = 46, hit = 45, d = 34, cols = 6 }
  f.primary = r(20, 690, 342, 56)
  return f
end

local function wide_ref()
  local f = { pw = 733, ph = 259 }
  f.title = nil
  f.close = r(18, 14, 44, 44)
  f.cradle_a, f.cradle_b = r(22, 170, 58, 74), r(108, 170, 58, 74)
  f.tube_h = 52
  f.result = { cx = 100, cy = 122, d = 68 }
  f.board = r(182, 12, 288, 235)
  f.hole = r(442, 222, 24, 18)
  f.white, f.black = { cx = 200, cy = 38, d = 14 }, { cx = 200, cy = 220, d = 14 }
  f.field = { x0 = 224, y0 = 39, dx = 25.2, dy = 30.2, d = 18.5 }
  f.rack = { x = 478, y = 14, pitch = 49, cell_w = 48, cell_h = 84, n = 5, tube_h = 52, tube_cy = 30, pips_y = 74 }
  f.wells = { x = 486, y = 112, pitch = 40, hit = 39, d = 32, cols = 6 }
  f.primary = r(486, 194, 232, 46)
  return f
end

-- Place a reference frame: scale k, panel top-left at (ox, oy).
local function place(f, k, ox, oy)
  local function R(a) return rect(ox + a.x * k, oy + a.y * k, a.w * k, a.h * k) end
  local function C(a) return { cx = ox + a.cx * k, cy = oy + a.cy * k, d = a.d * k } end
  local out = { k = k, panel = rect(ox, oy, f.pw * k, f.ph * k) }
  for _, key in ipairs({ "handle", "title", "flower", "close", "cradle_a", "cradle_b", "board", "hole", "primary" }) do
    if f[key] then out[key] = R(f[key]) end
  end
  out.result, out.white, out.black = C(f.result), C(f.white), C(f.black)
  out.sparkles = {}
  for i, sp in ipairs(f.sparkles or {}) do out.sparkles[i] = { cx = ox + sp.cx * k, cy = oy + sp.cy * k, w = sp.w * k } end
  out.tube_h = f.tube_h * k
  local fd = f.field
  out.field = { x0 = ox + fd.x0 * k, y0 = oy + fd.y0 * k, dx = fd.dx * k, dy = fd.dy * k, d = fd.d * k }
  out.field.rect = rect(out.field.x0 - out.field.dx / 2, out.field.y0 - out.field.dy / 2,
    out.field.dx * M.COLS, out.field.dy * M.ROWS)
  local rk = f.rack
  local cells = {}
  for c = 0, rk.n - 1 do cells[c + 1] = rect(ox + (rk.x + c * rk.pitch) * k, oy + rk.y * k, rk.cell_w * k, rk.cell_h * k) end
  out.rack = {
    rect = rect(ox + rk.x * k, oy + rk.y * k, (rk.pitch * (rk.n - 1) + rk.cell_w) * k, rk.cell_h * k),
    cells = cells, per_row = rk.n, rows = 1, per_page = rk.n, cell_w = cells[1].w, cell_h = cells[1].h,
    dots = rect(ox + rk.x * k, oy + (rk.y + rk.cell_h) * k, (rk.pitch * (rk.n - 1) + rk.cell_w) * k, 4),
    tube_h = rk.tube_h * k, tube_cy = rk.tube_cy * k, pips_y = rk.pips_y * k,
  }
  local wl = f.wells
  out.wells, out.wells_per, out.well_d = {}, M.WELLS, wl.d * k
  for i = 0, M.WELLS - 1 do
    local cx = wl.x + (i % wl.cols) * wl.pitch + wl.d / 2
    local cy = wl.y + math.floor(i / wl.cols) * wl.pitch + wl.d / 2
    out.wells[i + 1] = rect(ox + (cx - wl.hit / 2) * k, oy + (cy - wl.hit / 2) * k, wl.hit * k, wl.hit * k)
  end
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
    local f = wide_ref()
    local k = math.min(uw * 0.98 / f.pw, uh * 0.92 / f.ph, 1.5)
    layout = place(f, k, safe.l + (uw - f.pw * k) / 2, safe.t + (uh - f.ph * k) / 2)
  elseif w > h then
    mode = "rail"
    local f = wide_ref()
    local k = math.min(uw / f.pw, (uh - 1) / f.ph)
    layout = place(f, k, safe.l + (uw - f.pw * k) / 2, safe.t + 1 + (uh - 1 - f.ph * k) / 2)
  else
    mode = "sheet"
    local f = upright_ref()
    local bottom = h - safe.b - toolbar_h
    local k = math.min((uw - 8) / f.pw, (bottom - safe.t - 1) / f.ph)
    layout = place(f, k, safe.l + (uw - f.pw * k) / 2, bottom - f.ph * k)
  end
  local p = layout.panel
  -- the easel keeps a thin strip of canvas above the panel (a sliver; the card covers the rest)
  layout.canvas = rect(safe.l, safe.t, uw, math.max(1, math.min(p.y - safe.t, 1)))
  layout.mode, layout.w, layout.h, layout.safe, layout.toolbar_h = mode, w, h, safe, toolbar_h
  return layout
end

-- Rects the player taps. Returns { { name, rect }, ... }.
function M.interactive(l)
  local list = {}
  local function add(name, rc) list[#list + 1] = { name = name, rect = rc } end
  add("close", l.close)
  for i, rc in ipairs(l.wells) do add("well" .. i, rc) end
  for i, rc in ipairs(l.rack.cells) do add("tube" .. i, rc) end
  add("field", l.field.rect)
  add("primary", l.primary)
  return list
end

-- Every rect that is drawn (interactive plus the cradles, result, board, title and panel).
function M.visible(l)
  local list = M.interactive(l)
  local function add(name, rc) if rc then list[#list + 1] = { name = name, rect = rc } end end
  add("title", l.title)
  add("cradle_a", l.cradle_a)
  add("cradle_b", l.cradle_b)
  add("board", l.board)
  add("rack", l.rack.rect)
  add("panel", l.panel)
  add("canvas", l.canvas)
  return list
end

-- The field cell (col 1..COLS, row 1..ROWS) nearest a point inside l.field.rect, or nil outside it.
function M.cell_at(l, x, y)
  local f, rc = l.field, l.field.rect
  if x < rc.x or x >= rc.x + rc.w or y < rc.y or y >= rc.y + rc.h then return nil end
  return clamp(math.floor((x - rc.x) / f.dx) + 1, 1, M.COLS), clamp(math.floor((y - rc.y) / f.dy) + 1, 1, M.ROWS)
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
