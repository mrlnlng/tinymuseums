-- Where everything in the bakery sits: rects { x, y, w, h } in CSS px from the window's top-left, for a window of
-- W x H (inside the safe area). Plain Lua; main/bakery/bakery.gui_script draws and hits exactly these.
-- There are four regulars, so never more than four people: one being served and three waiting.
local M = {}
local min, max, floor = math.min, math.max, math.floor

local function r(x, y, w, h) return { x = x, y = y, w = w, h = h } end

function M.wide(W, H) return W > H * 1.1 end

function M.inside(b, x, y) return x >= b.x and x <= b.x + b.w and y >= b.y and y <= b.y + b.h end

-- A row (or, with down = true, a column) of n equal parts of a rect.
function M.split(b, n, gap, down)
  local out, size = {}, ((down and b.h or b.w) - gap * (n - 1)) / n
  for i = 1, n do
    local at = (i - 1) * (size + gap)
    out[i] = down and r(b.x, b.y + at, b.w, size) or r(b.x + at, b.y, size, b.h)
  end
  return out
end

-- One person's place at the counter: the order in a bubble over their head, them, and their patience on the
-- counter's edge. `line` is where the counter hides them.
local function place(b)
  local bar = max(15, min(24, b.h * 0.11))
  local bubble = min(b.w - 6, b.h * 0.42)
  local line = b.y + b.h - bar - 4
  local top = b.y + bubble + 6
  return { tap = b, line = line, bubble = r(b.x + (b.w - bubble) / 2, b.y, bubble, bubble),
    bust = r(b.x, top, b.w, line - top), bar = r(b.x + 3, line + 3, b.w - 6, bar) }
end

-- The shop: the four places at the counter and the bench in one view, so nobody moves when an order starts.
-- Upright the counter is a strip across the top; on a wide window it is a panel at the left with two rows. Pip has
-- a place of his own when hired. Nothing else is under the pastry, so nothing is under the finger.
function M.shopfront(W, H, pip)
  local L, spots = {}, nil
  if M.wide(W, H) then
    local cw = max(102, min(190, W * 0.16))
    -- The drawer lies under the customers and the pastry, beside the buttons.
    local dh = H < 480 and 104 or 132
    local top = H - dh - 8
    L.tray = r(6, H - dh - 4, W - cw - 18, dh)
    local side = min(top - 10, W - cw - 190)
    local pw = min(W - side - cw - 30, 400)
    L.panel = r(0, 0, pw + 10, top)
    local foot = pip and max(50, top * 0.13) or 0
    spots = {}
    -- Two rows of two, or one of four where it is low.
    local rows = top < 420 and 1 or 2
    for _, row in ipairs(M.split(r(5, 8, pw, top - 14 - foot), rows, 6, true)) do
      for _, c in ipairs(M.split(row, 4 / rows, 0)) do spots[#spots + 1] = c end
    end
    if pip then L.pip = r(pw - foot * 0.95, top - foot - 2, foot * 0.95, foot) end
    if pip then L.pip_says = r(8, top - foot + 6, pw - foot - 8, foot - 14) end
    local rx = W - cw - 6
    L.pastry = r(L.panel.w + (rx - L.panel.w - side) / 2, (top - side) / 2, side, side)
    L.pause, L.shop = r(rx, 8, 48, 46), r(rx + cw - 48, 8, 48, 46)
    L.book = r(rx, 58, 48, 46)
    L.coins = r(rx + 52, 61, min(cw - 52, 90), 40)
    L.title = r(rx, 108, cw, 22)
    L.notice = r(rx, 132, cw, min(84, H - 164 - 138))
    L.serve = r(rx, H - 64, cw, 56)
    L.scrape = r(rx, H - 114, cw, 46)
    L.clear = r(rx, H - 164, cw, 46)
  else
    L.pause = r(8, 6, 44, 44)
    L.shop, L.book = r(W - 52, 6, 44, 44), r(W - 100, 6, 44, 44)
    L.coins = r(W - 190, 8, 82, 40)
    L.title = r(58, 6, W - 254, 44)
    local h = min(H * (H < 620 and 0.23 or 0.24), 250)
    local pw = pip and (W - 8) / 4.75 * 0.75 or 0
    local fw = min(W - 8 - pw, 720)
    local x = (W - fw - pw) / 2
    spots = M.split(r(x, 54, fw, h), 4, 0)
    L.panel = r(0, 0, W, 54 + h + 2)
    if pip then
      local p = place(r(x + fw, 54, pw, h))
      L.pip = r(p.bust.x, p.bust.y + p.bust.h * 0.15, p.bust.w, p.bust.h * 0.85)
      L.pip_says = r(x + fw + 2, p.bubble.y + 10, pw - 4, 30)
    end
    local cw = min(W - 16, 560)
    local cx = (W - cw) / 2
    L.notice = r(cx, L.panel.h + 6, cw, (H < 620 or W > 600) and 28 or 44)
    local half = cw / 2 - 4
    L.serve = r(cx + half + 8, H - 60, half, 52)
    L.clear = r(cx, H - 60, half / 2 - 3, 52)
    L.scrape = r(cx + half / 2 + 3, H - 60, half / 2 - 3, 52)
    local top, bottom = L.notice.y + L.notice.h + 4, 0
    local th = H < 620 and 100 or min(150, H * 0.14)
    L.tray = r(cx, H - 66 - th, cw, th)
    bottom = L.tray.y - 4
    local side = min(W - 8, bottom - top)
    L.pastry = r((W - side) / 2, top + (bottom - top - side) / 2, side, side)
  end
  L.places = {}
  for i, b in ipairs(spots) do L.places[i] = place(b) end
  -- The cat sits by the buttons when there is room.
  local p = L.pastry
  local above = M.wide(W, H) and L.clear or L.tray
  local floor_y = M.wide(W, H) and L.notice.y + L.notice.h or p.y + p.h
  local room = min(70, above.y - floor_y - 6)
  if room >= 40 then L.cat = r(above.x + above.w - room - 6, above.y - room - 2, room, room) end
  -- How the last order went, for a few seconds while the next is iced. It covers words or the cat, never a button
  -- or the pastry (whose picture starts a little under its square's top edge).
  local under = L.notice.y + L.notice.h + 6
  if M.wide(W, H) then
    if above.y - 6 - under < 150 then under = L.title.y end
    local h = min(236, above.y - 2 - under)
    L.slip = r(L.notice.x, above.y - 2 - h, L.notice.w, h)
  else
    L.slip = r(L.notice.x, L.notice.y, L.notice.w, min(84, p.y + p.h * 0.06 - L.notice.y))
  end
  -- While nobody is being served: the bell and the cat on the empty bench.
  L.still = r(p.x + p.w * 0.15, p.y + p.h * 0.34, p.w * 0.7, p.h * 0.32)
  return L
end

-- The drawer, like the one in the personal rooms: a tab for each kind of ingredient over a page of them, every
-- ingredient always in its own place. Where it is wide enough all four are open side by side; else `open` is.
M.KINDS = { { "base", 3 }, { "design", 5 }, { "frosting", 4 }, { "topping", 5 } }
function M.menu(b, open)
  local out = { tabs = {}, pages = {}, cells = {}, all = b.w >= 860 }
  local th = out.all and 30 or 44
  local y, h = b.y + th, b.h - th
  local x = b.x
  for i, kind in ipairs(M.KINDS) do
    local id, n = kind[1], kind[2]
    local w = out.all and (b.w - 18) * n / 17 or (b.w - 12) / 4
    out.tabs[id] = r(x, b.y, w, th)
    x = x + w + (out.all and 6 or 4)
    if out.all or id == open then
      local page = out.all and r(out.tabs[id].x, y, w, h) or r(b.x, y, b.w, h)
      out.pages[id] = page
      out.cells[id] = M.split(r(page.x + 5, page.y + 5, page.w - 10, page.h - 10), n, 4)
    end
  end
  return out
end

-- A paper card: the morning, the day's summary and the finale's introduction share it.
function M.card(W, H)
  local L = {}
  if M.wide(W, H) then
    local pw, ph = min(W - 16, 920), min(H - 16, 520)
    local p = r((W - pw) / 2, (H - ph) / 2, pw, ph)
    local half = pw / 2 - 30
    L.panel = p
    L.title = r(p.x + 20, p.y + 12, half, 40)
    L.sub = r(p.x + 20, p.y + 54, half, 24)
    L.row = r(p.x + 20, p.y + 88, half, ph - 88 - 82)
    L.primary = r(p.x + 20, p.y + ph - 68, half * 0.46, 54)
    L.shop = r(L.primary.x + L.primary.w + 8, L.primary.y + 3, half * 0.27 - 8, 48)
    L.book = r(L.shop.x + L.shop.w + 8, L.primary.y + 3, half * 0.27 - 8, 48)
    local rx = p.x + pw / 2 + 10
    L.art = r(rx + 40, p.y + 16, half - 80, (ph - 32) * 0.55)
    L.leave = r(p.x + pw - 52, p.y + 8, 44, 44)
    L.body = r(rx, p.y + 16 + (ph - 32) * 0.55 + 8, half, (ph - 32) * 0.45 - 8)
  else
    local pw, ph = min(W - 16, 560), min(H - 16, 780)
    local p = r((W - pw) / 2, (H - ph) / 2, pw, ph)
    L.panel = p
    local iw = pw - 28
    L.title = r(p.x + 54, p.y + 12, pw - 108, 36)
    L.sub = r(p.x + 14, p.y + 52, iw, 22)
    L.leave = r(p.x + pw - 50, p.y + 6, 44, 44)
    local rh = ph < 600 and 96 or 150
    L.row = r(p.x + 14, p.y + 76, iw, rh)
    L.primary = r(p.x + 14, p.y + ph - 118, iw, 54)
    L.shop = r(p.x + 14, p.y + ph - 58, iw / 2 - 4, 46)
    L.book = r(p.x + 18 + iw / 2, p.y + ph - 58, iw / 2 - 4, 46)
    local y, bottom = L.row.y + rh + 8, L.primary.y - 8
    local ah = (bottom - y) * 0.5
    L.art = r(p.x + 14, y, iw, ah)
    L.body = r(p.x + 14, y + ah + 4, iw, bottom - y - ah - 4)
  end
  return L
end

-- The shop: three offers, as rows on an upright window and columns on a wide one.
function M.shop(W, H)
  local wide = M.wide(W, H)
  local pw, ph = min(W - 16, wide and 980 or 560), min(H - 16, wide and 560 or 760)
  local p = r((W - pw) / 2, (H - ph) / 2, pw, ph)
  local L = { panel = p, close = r(p.x + pw - 54, p.y + 8, 46, 46), title = r(p.x + 16, p.y + 8, pw * 0.4, 44) }
  L.coins = r(p.x + pw - 150, p.y + 10, 88, 40)
  L.offers = {}
  local inner = r(p.x + 12, p.y + 60, pw - 24, ph - 72)
  if wide then
    for i, c in ipairs(M.split(inner, 3, 10)) do
      local text_y = c.y + 62
      local eh = i == 1 and min(150, c.h * 0.34) or 0
      L.offers[i] = { box = c, art = r(c.x + 8, c.y + 8, 48, 48), title = r(c.x + 62, c.y + 8, c.w - 70, 48),
        text = r(c.x + 10, text_y, c.w - 20, c.h - 62 - eh - 62), buy = r(c.x + 10, c.y + c.h - 56, c.w - 20, 48),
        example = i == 1 and r(c.x + 10, c.y + c.h - 62 - eh, c.w - 20, eh) or nil }
    end
  else
    local unit = (inner.h - 16) / 3.7
    local y = inner.y
    for i = 1, 3 do
      local h = i == 1 and unit * 1.7 or unit
      local c = r(inner.x, y, inner.w, h)
      local top = i == 1 and unit * 0.95 or h
      L.offers[i] = { box = c, art = r(c.x + 6, c.y + 8, 46, 46), title = r(c.x + 58, c.y + 6, c.w - 66, 24),
        text = r(c.x + 58, c.y + 30, c.w - 166, top - 36), buy = r(c.x + c.w - 102, c.y + top - 54, 94, 48),
        example = i == 1 and r(c.x + 8, c.y + top, c.w - 16, h - top - 6) or nil }
      y = y + h + 8
    end
  end
  return L
end

-- The pattern book: twelve cells.
function M.book(W, H)
  local wide = M.wide(W, H)
  local pw, ph = min(W - 16, wide and 1100 or 620), min(H - 16, wide and 600 or 860)
  local p = r((W - pw) / 2, (H - ph) / 2, pw, ph)
  local L = { panel = p, close = r(p.x + pw - 54, p.y + 8, 46, 46), title = r(p.x + 16, p.y + 8, pw - 80, 26),
    sub = r(p.x + 16, p.y + 34, pw - 80, 20), cells = {} }
  local rows, cols = wide and 2 or 4, wide and 6 or 3
  for _, row in ipairs(M.split(r(p.x + 12, p.y + 60, pw - 24, ph - 72), rows, 6, true)) do
    for _, c in ipairs(M.split(row, cols, 6)) do L.cells[#L.cells + 1] = c end
  end
  return L
end

function M.pause(W, H)
  local wide = M.wide(W, H)
  local pw, ph = min(W - 16, wide and 720 or 400), min(H - 16, wide and 374 or 520)
  local p = r((W - pw) / 2, (H - ph) / 2, pw, ph)
  local L = { panel = p, title = r(p.x + 16, p.y + 12, pw - 32, 36) }
  if wide then
    L.toggles = M.split(r(p.x + 16, p.y + 60, pw / 2 - 24, ph - 60 - 84), 3, 8, true)
    L.help = r(p.x + pw / 2 + 8, p.y + 60, pw / 2 - 24, ph - 60 - 84)
    local b = M.split(r(p.x + 16, p.y + ph - 70, pw - 32, 54), 2, 12)
    L.leave, L.resume = b[1], b[2]
  else
    L.toggles = M.split(r(p.x + 16, p.y + 54, pw - 32, 160), 3, 6, true)
    L.resume = r(p.x + 16, p.y + ph - 124, pw - 32, 54)
    L.leave = r(p.x + 16, p.y + ph - 64, pw - 32, 50)
    L.help = r(p.x + 16, p.y + 222, pw - 32, L.resume.y - p.y - 230)
  end
  return L
end

-- The neighborhood table. bg is the 1536 x 1024 scene; its cake stand's plate is centred at (760, 590), 590 wide.
function M.table(W, H)
  local wide = M.wide(W, H)
  local ch = min(wide and 116 or 170, H * 0.3)
  local cw = min(W - 16, 640)
  local L = { caption = r((W - cw) / 2, H - ch - 8, cw, ch) }
  local k = wide and max(W / 1536, H / 1024) or max(W / 690, 1.02 * (H - ch) / 1024)
  k = min(k, W / 640)
  local plate_y = wide and H * 0.42 or (H - ch) * 0.5
  local y = max(min(0, H - 1024 * k), min(0, plate_y - 590 * k))
  L.bg = r(W / 2 - 760 * k, y, 1536 * k, 1024 * k)
  local cake = 540 * k
  L.cake = { x = W / 2, y = y + 580 * k, side = cake }
  local bw = min(cw / 4, wide and H * 0.24 or 130)
  -- On a wide window the regulars stand two on each side of the cake; upright, in a row in front of the table.
  L.regulars = {}
  for i = 1, 4 do
    local x = wide and (i <= 2 and W / 2 - cake / 2 - (3 - i) * bw - 14 or W / 2 + cake / 2 + (i - 3) * bw + 14)
      or W / 2 + (i - 3) * bw
    L.regulars[i] = r(x, L.caption.y - bw * 1.15 + 4, bw, bw * 1.15)
  end
  local c = L.caption
  L.text = r(c.x + 14, c.y + 8, c.w - 28 - (wide and 170 or 0), wide and ch - 16 or ch - 74)
  L.next = wide and r(c.x + c.w - 164, c.y + ch / 2 - 27, 150, 54) or r(c.x + 14, c.y + ch - 62, c.w - 28, 52)
  return L
end

-- The part of the pointer's step (x0, y0) -> (x1, y1) that lies on a pastry of radius `rad`: the entry and exit
-- points and whether the step ends off the pastry; nil when it misses.
function M.on_pastry(x0, y0, x1, y1, rad)
  local dx, dy = x1 - x0, y1 - y0
  local a, b, c = dx * dx + dy * dy, x0 * dx + y0 * dy, x0 * x0 + y0 * y0 - rad * rad
  if a < 1e-9 then if c <= 0 then return x0, y0, x1, y1, false end return nil end
  local d = b * b - a * c
  if d <= 0 then return nil end
  d = math.sqrt(d)
  local t0, t1 = max(0, (-b - d) / a), min(1, (-b + d) / a)
  if t0 >= t1 then return nil end
  return x0 + dx * t0, y0 + dy * t0, x0 + dx * t1, y0 + dy * t1, t1 < 1
end

-- Fewer points for the same line (Douglas-Peucker): what a drawing costs in nodes.
function M.simplify(pts, tol)
  local keep = { [1] = true, [#pts] = true }
  local function cut(i, j)
    local a, b, far, at = pts[i], pts[j], tol, nil
    local dx, dy = b[1] - a[1], b[2] - a[2]
    local len2 = dx * dx + dy * dy
    for k = i + 1, j - 1 do
      local px, py = pts[k][1] - a[1], pts[k][2] - a[2]
      local t = len2 > 0 and max(0, min(1, (px * dx + py * dy) / len2)) or 0
      local ex, ey = px - dx * t, py - dy * t
      local d = math.sqrt(ex * ex + ey * ey)
      if d > far then far, at = d, k end
    end
    if at then keep[at] = true; cut(i, at); cut(at, j) end
  end
  if #pts > 2 then cut(1, #pts) end
  local out = {}
  for i = 1, #pts do if keep[i] then out[#out + 1] = pts[i] end end
  return out
end

-- Saved icing (lua/bakery_icing.lua segments) back into lines. A cell already iced adds no segment, so a stroke's
-- next segment may start a few units on; anything farther is a gap the player left.
function M.lines(segments)
  local out, line, last = {}, nil, nil
  for _, s in ipairs(segments) do
    if last and last[5] == s[5] and (s[1] - last[3]) ^ 2 + (s[2] - last[4]) ^ 2 < 64 then
      line[#line + 1] = { s[3], s[4] }
    else
      line = { { s[1], s[2] }, { s[3], s[4] } }
      out[#out + 1] = line
    end
    last = s
  end
  return out
end

return M
