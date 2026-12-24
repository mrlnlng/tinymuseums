-- My Studio, the easel's home screen: what is on it and where everything goes. Pure (no Defold calls); drawn by
-- main/paint/my_studio.lua. All sizes are css px. Places inside the scrolling part are measured from its top.
local M = {}

M.MAX = 24 -- finished paintings a member keeps, hung ones included (PORTFOLIO_CAP on the server)
M.MAX_BUY = 9
M.PAD = 18 -- a stitched panel's border
M.EASEL_W, M.EASEL_H = 104, 145

local GAP, CELL_GAP, ROW_GAP, NAME_H = 12, 8, 12, 22

-- Every blank canvas owned, and the kind to use first: the current size, then the older smaller ones.
function M.blanks(canvases, ids)
  local n, first = 0, nil
  for _, id in ipairs(ids) do
    local have = tonumber((canvases or {})[id]) or 0
    if have > 0 then n, first = n + have, first or id end
  end
  return n, first
end

-- The finished paintings, newest first, the ones on the wall marked. Nil until they have arrived.
function M.finished(view)
  if not view or not view.active then return nil end
  local list = {}
  local function add(from, hung)
    for _, p in ipairs(from or {}) do
      list[#list + 1] = { id = p.id, title = p.title, strokeCount = p.strokeCount, hung = hung, at = p.signedAt or p.createdAt or "", n = #list }
    end
  end
  add(view.portfolio, false)
  add(view.hung, true)
  table.sort(list, function(a, b)
    if a.at ~= b.at then return a.at > b.at end
    return a.n < b.n
  end)
  return list
end

-- What this device has already shown a member. The first look marks everything as seen, so only paintings finished
-- after it are new. seen: the saved ids, or nil. Returns the ids to save and whether they changed.
function M.seen(list, seen)
  local out, changed = {}, seen == nil
  for _, p in ipairs(list) do
    if seen == nil or seen[p.id] then out[p.id] = true end
  end
  for id in pairs(seen or {}) do if not out[id] then changed = true end end -- sold since
  return out, changed
end

-- How many canvases the member can buy at once.
function M.affordable(balance, price)
  return math.max(0, math.min(M.MAX_BUY, math.floor((balance or 0) / price)))
end

local function cells(x, y, w, n)
  local columns = math.max(3, math.floor((w + CELL_GAP) / (130 + CELL_GAP)))
  local cw = (w - (columns - 1) * CELL_GAP) / columns
  local pw = math.min(140, cw)
  local ph = pw * 0.86
  local out = {}
  for i = 1, n do
    local cx = x + (i - 1) % columns * (cw + CELL_GAP)
    out[i] = { x = cx, y = y + math.floor((i - 1) / columns) * (ph + NAME_H + ROW_GAP), w = cw, h = ph + NAME_H,
      px = cx + (cw - pw) / 2, pw = pw, ph = ph }
  end
  local rows = math.ceil(n / columns)
  return out, rows > 0 and rows * (ph + NAME_H + ROW_GAP) - ROW_GAP or 0
end

-- safe: { left, right, top, bottom }. o: { active, finished (counts), status (a line on top), note (text height under
-- the finished paintings, 0 for none) }.
function M.plan(width, height, safe, o)
  local short = height < 420
  local left, right = math.max(14, safe.left or 0), math.max(14, safe.right or 0)
  local room = width - left - right
  local wide = room >= 610
  local w = math.min(room, wide and 1100 or 520)
  local x = left + (room - w) / 2
  local at = { wide = wide, short = short, x = x, w = w }
  local top = math.max(short and 6 or 16, safe.top or 0)
  local hh = short and 46 or 60
  local rw = hh * 236 / 60
  at.ribbon = { x = x + (w - rw) / 2, y = top, w = rw, h = hh }
  at.close = { x = x + w - 50, y = top + (hh - 53) / 2, w = 50, h = 53 }
  local cy = top + hh + (short and 6 or 12)
  -- The clip runs to the bottom of the screen; the last row stays clear of the home bar.
  at.clip = { x = 0, y = cy, w = width, h = height - cy }

  local y0 = 0
  if o.status then at.status = { x = x, y = 0, w = w }; y0 = 30 end
  local lw = wide and math.max(306, math.min(440, w * 0.42)) or w
  local rx, rw2 = wide and x + lw + GAP or x, wide and w - lw - GAP or w
  local pad = M.PAD

  at.new = { x = x, y = y0, w = lw, h = M.EASEL_H + 2 * pad }
  local y = y0 + at.new.h
  if o.active > 0 then
    y = y + GAP
    local list, ch = cells(x + pad, y + pad + 38, lw - 2 * pad, o.active)
    at.active = { x = x, y = y, w = lw, h = 2 * pad + 38 + ch, cells = list }
    y = y + at.active.h
  end
  local fy = wide and y0 or y + GAP
  local list, ch = cells(rx + pad, fy + pad + 38, rw2 - 2 * pad, o.finished)
  local note = o.note or 0
  local inner = ch + (note > 0 and ch > 0 and 10 or 0) + note
  at.finished = { x = rx, y = fy, w = rw2, h = 2 * pad + 38 + inner, cells = list, note_y = fy + pad + 38 + ch + (ch > 0 and 10 or 0) }
  local bottom = math.max(y, fy + at.finished.h)
  at.content_h = bottom + math.max(short and 10 or 18, safe.bottom or 0)
  at.max_scroll = math.max(0, at.content_h - at.clip.h)
  return at
end

-- A sheet over the page: at the bottom of an upright phone, in the middle of anything bigger, and side by side on a
-- phone held sideways. body_h: how tall it is stacked. Returns the panel, whether it is side by side, and the close X.
function M.sheet(width, height, safe, body_h, side_h)
  local left, right = math.max(14, safe.left or 0), math.max(14, safe.right or 0)
  local stacked = body_h + 2 * M.PAD
  local side = stacked + 30 > height
  local w = math.min(width - left - right, side and 620 or 420)
  local h = side and side_h + 2 * M.PAD or stacked
  local x = left + (width - left - right - w) / 2
  local y = (side or width >= 600) and math.max(12, (height - h) / 2) or height - h - math.max(18, safe.bottom or 0)
  return { x = x, y = y, w = w, h = h, side = side, close = side and { x = x + w - 40, y = y - 12, w = 50, h = 53 }
    or { x = x + w - 58, y = y + 6, w = 50, h = 53 } }
end

-- One painting to look at, over the room: as large as fits, its name under it, and the close X on the corner.
function M.look(width, height, safe)
  local left, right = math.max(14, safe.left or 0), math.max(14, safe.right or 0)
  local top, bottom = math.max(22, (safe.top or 0) + 8), math.max(14, safe.bottom or 0)
  local name = height < 400 and 34 or 44
  local across, down = width - left - right - 2 * M.PAD, height - top - bottom - 2 * M.PAD - name
  local w = math.min(across, down * 236 / 204, 620)
  local h = w * 204 / 236
  local pw = math.min(width - left - right, math.max(w + 2 * M.PAD, 260))
  local ph = h + 2 * M.PAD + name
  local x, y = left + (width - left - right - pw) / 2, top + (height - top - bottom - ph) / 2
  return { x = x, y = y, w = pw, h = ph, art = { x = x + (pw - w) / 2, y = y + M.PAD, w = w, h = h },
    title = { x = x + M.PAD, y = y + M.PAD + h + name - (height < 400 and 23 or 30), w = pw - 2 * M.PAD, size = height < 400 and 19 or 24 },
    close = { x = x + pw - 38, y = y - 14, w = 50, h = 53 } }
end

-- The scroll that brings a row into view.
function M.reveal(scroll, view_h, max, y, h)
  if y - 12 < scroll then scroll = y - 12 elseif y + h + 12 > scroll + view_h then scroll = y + h + 12 - view_h end
  return math.max(0, math.min(max, scroll))
end

-- One line that fits w: a little smaller first, then cut with an ellipsis. measure(text, size) is its width.
function M.fit(text, size, w, measure, least)
  local tw = measure(text, size)
  if tw <= w then return text, size end
  local small = math.max(least or 12, size * w / tw)
  if measure(text, small) <= w then return text, small end
  local letters = {}
  for letter in text:gmatch("[%z\1-\127\194-\244][\128-\191]*") do letters[#letters + 1] = letter end
  for n = #letters - 1, 1, -1 do
    local cut = table.concat(letters, "", 1, n):gsub("%s+$", "") .. "…"
    if measure(cut, small) <= w then return cut, small end
  end
  return "…", small
end

return M
