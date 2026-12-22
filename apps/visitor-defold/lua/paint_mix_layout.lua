-- Where everything goes on the "Mix a color" page and its Recipe guide sheet, in css px from the top left.
-- Upright: the handoff's single column. Sideways and desktop: the dish on the left, the paints on the right.
local M = {}
M.TAP = 44
M.ROWS = 7
local floor, max, min = math.floor, math.max, math.min

local function rect(x, y, w, h) return { x = x, y = y, w = w, h = h } end

local function grid(x, y, w, cols, rows, cw, ch, gx, gy)
  local cells, x0 = {}, x + (w - cols * cw - (cols - 1) * gx) / 2
  for i = 0, cols * rows - 1 do
    cells[#cells + 1] = rect(x0 + (i % cols) * (cw + gx), y + floor(i / cols) * (ch + gy), cw, ch)
  end
  return { cells = cells, per_page = #cells, area = rect(x, y, w, rows * ch + (rows - 1) * gy) }
end

-- The dish with its name and recipe line right under it, the three centred together between top and bottom.
local function dish(l, x, w, top, bottom, most, name_h)
  local under = 6 + name_h + 3 + 16
  local dh = min(most, bottom - top - under, (w - 20) / 1.2)
  local y = top + (bottom - top - dh - under) / 2
  l.dish = rect(x + (w - dh * 1.2) / 2, y, dh * 1.2, dh)
  l.name = rect(x, y + dh + 8 - 2, w, name_h)
  l.recipe = rect(x, l.name.y + name_h + 3, w, 16)
end

local function sheet(l, w, h, safe)
  local p = l.panel
  local compact = p.h < 560
  local sw = compact and min(w - safe.l - safe.r - 16, 720) or min(p.w, 480)
  local cols = compact and 2 or 1
  local lines = math.ceil(M.ROWS / cols)
  local head, hint, tips = compact and 44 or 46, compact and 0 or 22, compact and 0 or 66
  local pad, gap = compact and 6 or 14, compact and 4 or 7
  local room = h - safe.t - safe.b - 8 - head - hint - tips - 2 * pad - (lines - 1) * gap - (compact and 4 or 18)
  local rh = max(M.TAP, min(48, room / lines))
  local sh = head + hint + tips + 2 * pad + lines * rh + (lines - 1) * gap + (compact and 4 or 18)
  local x = p.x + (p.w - sw) / 2
  local y = compact and safe.t + (h - safe.t - safe.b - sh) / 2 or p.y + p.h - sh
  l.sheet = rect(x, y, sw, sh)
  l.sheet_close = rect(x + sw - pad - M.TAP, y + pad, M.TAP, M.TAP)
  l.sheet_title = rect(x + 14, y + pad, compact and 170 or sw - 80, head)
  l.sheet_hint = compact and rect(x + 190, y + pad + 14, sw - 190 - 60, 16) or rect(x + 16, y + pad + head + 2, sw - 32, 16)
  local top, rw = y + pad + head + hint + (compact and 4 or 6), (sw - 28 - (cols - 1) * 8) / cols
  l.sheet_rows = {}
  for i = 0, M.ROWS - 1 do
    l.sheet_rows[i + 1] = rect(x + 14 + floor(i / lines) * (rw + 8), top + (i % lines) * (rh + gap), rw, rh)
  end
  if tips > 0 then l.tips = rect(x + 14, y + sh - pad - tips, sw - 28, tips) end
end

function M.compute(w, h, opts)
  local safe = (opts or {}).safe or {}
  safe = { l = safe.l or 0, r = safe.r or 0, t = safe.t or 0, b = safe.b or 0 }
  local l = {}
  if h > w then
    local pw, ph = min(w - 16, 480), min(h - safe.t - safe.b - 16, 880)
    local px, py = (w - pw) / 2, safe.t + (h - safe.t - safe.b - ph) / 2
    l.panel = rect(px, py, pw, ph)
    local x, iw = px + 14, pw - 28
    local roomy = ph >= 760
    l.back, l.shop = rect(x, py + 10, 50, 52), rect(x + iw - 50, py + 10, 50, 52)
    local rw = min(iw - 116, 260)
    l.ribbon = rect(px + (pw - rw) / 2, py + 10, rw, 54)
    local y = py + 70
    l.guide = rect(x + iw - 150, y, 150, M.TAP)
    l.hint = rect(x, y, iw - 160, M.TAP)
    local bottom = py + ph - 14
    if roomy then
      l.over = rect(px + (pw - 156) / 2, bottom - 48, 156, 48)
      l.add = rect(x, l.over.y - 62, iw, 54)
    else
      l.over = rect(x, bottom - 50, 128, 50)
      l.add = rect(x + 136, bottom - 50, iw - 136, 50)
    end
    l.preview = rect(x, l.add.y - 28, iw, 18)
    local cw, ch = min(92, (iw - 24) / 4), roomy and 104 or 88
    l.dots = rect(x, l.preview.y - 14, iw, 6)
    local ty = l.dots.y - 6 - 2 * ch - 10
    l.tubes = grid(x, ty, iw, 4, 2, cw, ch, 8, 10)
    dish(l, x, iw, l.guide.y + M.TAP + 10, ty - 12, 230, 24)
  else
    local short = h < 420
    local gap = short and 8 or 24
    local pw, ph = min(w - safe.l - safe.r - gap, 900), min(h - safe.t - safe.b - gap, 620)
    local px, py = safe.l + (w - safe.l - safe.r - pw) / 2, safe.t + (h - safe.t - safe.b - ph) / 2
    l.panel = rect(px, py, pw, ph)
    local pad = short and 12 or 18
    local x, iw, hy = px + pad, pw - 2 * pad, py + (short and 6 or 14)
    local hh = short and M.TAP or 52
    l.back, l.shop = rect(x, hy, 48, hh), rect(x + iw - 48, hy, 48, hh)
    l.guide = rect(l.shop.x - 160, hy + (hh - M.TAP) / 2, 150, M.TAP)
    local rw = min(260, l.guide.x - x - 48 - 24)
    l.ribbon = rect(x + 48 + (l.guide.x - x - 48 - rw) / 2, hy, rw, hh)
    local top, bottom = hy + hh + (short and 6 or 12), py + ph - (short and 8 or 18)
    if not short then
      l.hint = rect(x, top, iw, 18)
      top = top + 30
    end
    local lw = floor(iw * (short and 0.35 or 0.4))
    local rx, rwide = x + lw + 14, iw - lw - 14
    l.preview = rect(x, bottom - 18, lw, 18)
    dish(l, x, lw, top, l.preview.y - (short and 3 or 14), 260, short and 18 or 24)
    local bh = short and M.TAP or 54
    local ow = short and min(136, floor(rwide * 0.42)) or 136
    l.over = rect(rx, bottom - bh, ow, bh)
    l.add = rect(rx + ow + 8, bottom - bh, rwide - ow - 8, bh)
    l.dots = rect(rx, l.add.y - 12, rwide, 6)
    local area = l.dots.y - 6 - top
    local rows = area >= 190 and 2 or 1
    if area >= 330 then rows = 3 end
    local ch = min(112, (area - (rows - 1) * 10) / rows)
    local cols = max(1, floor((rwide + 6) / (short and 66 or 92)))
    local gx = short and 6 or 8
    local cw = min(92, (rwide - (cols - 1) * gx) / cols)
    l.tubes = grid(rx, top + (area - rows * ch - (rows - 1) * 10) / 2, rwide, cols, rows, cw, min(ch, cw * 1.4), gx, 10)
  end
  sheet(l, w, h, safe)
  return l
end

return M
