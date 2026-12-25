-- Ochre's "Paint your own" screen: step 1 (canvases), the step bar and the basket bar, plus the basket maths.
-- The maths (top half) is plain Lua and unit-tested; the drawing (bottom half) follows main/paint/art_store.lua.
-- Step 2 (paints) is drawn by the caller through `body` (main/paint/paints_store.lua).
local Designer = require "lua.paint_designer"

local M = {}

M.MAX_CANVAS = 20 -- per visit
M.MAX_TUBE = 1 -- paint never runs out, so one tube of a colour is all anyone needs
M.CANVAS_ID = "gallery2" -- the one canvas on sale

function M.new_basket() return { canvases = {}, tubes = {} } end

-- Whether the paint is already the member's. `tubes` is the inventory's map, keyed by pigment id (a string from JSON).
function M.owns_paint(tubes, id) return tubes ~= nil and (tubes[id] or tubes[tostring(id)]) ~= nil end

local function limit(kind)
  return kind == "canvas" and M.MAX_CANVAS or M.MAX_TUBE
end

function M.qty(basket, kind, id)
  return (kind == "canvas" and basket.canvases or basket.tubes)[id] or 0
end

-- Add delta (+1 / -1) to one line of the basket, kept between 0 and its limit. Returns the new quantity.
function M.change(basket, kind, id, delta)
  local q = math.max(0, math.min(limit(kind), M.qty(basket, kind, id) + delta))
  local lines = kind == "canvas" and basket.canvases or basket.tubes
  lines[id] = q > 0 and q or nil
  return q
end

local function sum(t)
  local n = 0
  for _, v in pairs(t) do n = n + v end
  return n
end

-- canvases, paints in the basket.
function M.counts(basket) return sum(basket.canvases), sum(basket.tubes) end

function M.empty(basket)
  local c, p = M.counts(basket)
  return c + p == 0
end

-- A tube's price: the pigment's own (static row or designer), unless `prices.tube` overrides it.
function M.tube_price(id, prices)
  if prices.tube and prices.tube[id] then return prices.tube[id] end
  local row = Designer.pigment_of(id)
  return row and row.price or 0
end

-- prices = { canvas = { [id] = stamps }, tube = { [pigment id] = stamps } }
function M.total(basket, prices)
  local total = 0
  for id, q in pairs(basket.canvases) do total = total + q * (prices.canvas[id] or 0) end
  for id, q in pairs(basket.tubes) do total = total + q * M.tube_price(id, prices) end
  return total
end

-- Stamps still missing (0 when the wallet is unknown or covers the total).
function M.need(total, balance)
  if not balance then return 0 end
  return math.max(0, total - balance)
end

local function plural(n, one, many) return n .. " " .. (n == 1 and one or many) end

function M.summary(basket, total, balance)
  local c, p = M.counts(basket)
  if c + p == 0 then return "Your basket is empty. Tap to add things!" end
  local parts = {}
  if c > 0 then parts[#parts + 1] = plural(c, "canvas", "canvases") end
  if p > 0 then parts[#parts + 1] = plural(p, "paint", "paints") end
  local text = "Basket: " .. table.concat(parts, " · ")
  local short = M.need(total, balance)
  if short > 0 then text = text .. " · you need " .. short .. " more stamps" end
  return text
end

-- The purchases to send as one request, in order: canvases, then paints (one line per pigment id).
-- Each entry carries its kind and pigment/canvas id; `item` is what /api/paint/buy-basket expects.
function M.queue(basket)
  local list = {}
  local canvases = basket.canvases[M.CANVAS_ID] or 0
  if canvases > 0 then
    list[#list + 1] = { kind = "canvas", id = M.CANVAS_ID, item = "canvas:" .. M.CANVAS_ID, qty = canvases }
  end
  local ids = {}
  for id in pairs(basket.tubes) do ids[#ids + 1] = id end
  table.sort(ids)
  for _, id in ipairs(ids) do
    list[#list + 1] = { kind = "tube", id = id, item = "tube:" .. id, qty = basket.tubes[id], price = M.tube_price(id, {}) }
  end
  return list
end

-- The body of POST /api/paint/buy-basket.
function M.request_body(basket)
  local items = {}
  for _, entry in ipairs(M.queue(basket)) do items[#items + 1] = { item = entry.item, qty = entry.qty } end
  return { items = items }
end

-- A bought basket is empty again.
function M.clear(basket)
  basket.canvases, basket.tubes = {}, {}
end

-- ---------------------------------------------------------------------------------------------------
-- Drawing
-- ---------------------------------------------------------------------------------------------------
local UI = require "main.paint.ui"
local F = require "main.paint.store_frame"
local Paint = require "lua.paint_state"

local GREEN, GREEN_TEXT, SHORT = 0xcfe6d8, 0x2f5d46, 0xc2416b
local BLURB = "Each painting needs a canvas. Get more canvases to start new paintings!"

local function point(x, y, w, h) return { x = x + w / 2, y = y + h / 2 } end

-- A chip: green "You have N".
local function chip(s, root, text, x, y, size)
  local w = UI.text_width(text, size) + 24
  UI.round(s, root, x, y, w, size + 12, (size + 12) / 2, GREEN)
  F.left(s, root, text, x + 12, y + 4, w, size, GREEN_TEXT)
  return w
end

-- − qty + controls, 44 px targets (36 on short sideways phones, 48 on a big screen).
local function controls(self, s, root, x, y, qty, minus, plus, hit)
  local d, mid = hit >= 48 and 46 or hit - 4, hit * 0.75
  local function disc(at, action, name)
    local node = F.sprite(s, root, "mystudio", name, at + (hit - d) / 2, y + (hit - d) / 2, d, d * 153 / 146)
    if not action then gui.set_alpha(node, 0.4) end
    F.add(self, at, y, hit, hit, action)
  end
  disc(x, minus, "ms_minus")
  local size = hit >= 48 and 22 or 18
  F.center(s, root, tostring(qty), x + hit, y + (hit - size) / 2 - 2, mid, size, F.INK)
  disc(x + hit + mid, plus, "ms_plus")
  return { minus = point(x, y, hit, hit), plus = point(x + hit + mid, y, hit, hit) }
end

local function step_button(self, s, root, x, y, w, h, number, text, on, done, size, action)
  UI.round(s, root, x, y, w, h, h / 2, on and F.SELECTED or F.WHITE, on and F.PINK or F.REST, 3)
  local d = h * 0.62
  if done and not on then F.sprite(s, root, "handoff", "check", x + 8, y + (h - d * 0.94) / 2, d, d * 0.94)
  else
    UI.circle(s, root, x + 9, y + (h - d) / 2, d, F.PINK)
    F.center(s, root, tostring(number), x + 9, y + (h - d * 0.5) / 2 - 2, d, d * 0.5, F.WHITE)
  end
  F.left(s, root, text, x + 8 + d + 9, y + (h - size) / 2 - 2, w, size, F.INK)
  F.add(self, x, y, w, h, action)
end

local function canvas_total(self)
  local total = 0
  for _, v in pairs(self.inventory.canvases or {}) do total = total + (tonumber(v) or 0) end
  return total
end

-- Three blank sheets, one behind the other: 140 x 170 in the mock, here `w` wide.
local function canvas_stack(s, root, x, y, w)
  local k = w / 140
  local function sheet(at, down, fill)
    UI.round(s, root, x + at * k, y + down * k, 112 * k, 140 * k, 4 * k, fill, F.OUTLINE, math.max(2, 4 * k))
  end
  sheet(22, 0, 0xf3e6d2)
  sheet(12, 12, 0xfbf4e8)
  UI.round(s, root, x, y + 30 * k, 112 * k, 140 * k, 4 * k, 0xc9bfae)
  sheet(0, 26, F.REST)
  UI.box(s, root, x + 8 * k, y + 34 * k, 96 * k, 124 * k, 0xffffff)
end

-- Picture on the left; name, words, "You have N", then the price beside its − and +, all centred top to bottom.
local function canvas_card(self, s, root, x, y, w, h, big, short, actions)
  local q = self.basket.canvases[M.CANVAS_ID] or 0
  F.card(s, root, x, y, w, h, big and 24 or 16, q > 0)
  local pad = big and 24 or 14
  local aw = math.min(big and 140 or 104, w * 0.3, (h - 20) * 140 / 170)
  canvas_stack(s, root, x + pad, y + (h - aw * 170 / 140) / 2, aw)
  local tx = x + pad + aw + (big and 24 or 14)
  local tw = x + w - pad - tx
  local title, size = big and 26 or short and 16 or 20, big and 16 or 13
  local gap, hit = big and 10 or short and 4 or 7, big and 48 or short and 36 or 44
  local price = Paint.CANVASES[M.CANVAS_ID].price
  local blurb_h = short and 0 or F.text_h(BLURB, size, tw) + gap
  local total = title * 1.25 + gap + blurb_h + size + 12 + gap + hit
  local cy = y + (h - total) / 2
  F.left(s, root, "Canvas", tx, cy - 2, tw, title)
  cy = cy + title * 1.25 + gap
  if not short then
    F.left(s, root, BLURB, tx, cy - 2, tw, size, F.INK, true)
    cy = cy + blurb_h
  end
  local cw = chip(s, root, "You have " .. canvas_total(self), tx, cy, size - 1)
  if tw - cw - 8 >= UI.text_width(price .. " stamps each", size - 1) then
    F.left(s, root, price .. " stamps each", tx + cw + 8, cy + 4, tw - cw, size - 1, F.INK)
  end
  cy = cy + size + 12 + gap
  local ph = big and 32 or 28
  local pw = F.price(s, root, price, tx, cy + (hit - ph) / 2, ph, big and 17 or 14)
  return controls(self, s, root, tx + pw + (big and 16 or 8), cy, q,
    q > 0 and function() actions.change("canvas", M.CANVAS_ID, -1) end or nil,
    q < M.MAX_CANVAS and function() actions.change("canvas", M.CANVAS_ID, 1) end or nil, hit)
end

local function basket_bar(self, s, root, x, y, w, h, big, narrow, actions)
  local total = M.total(self.basket, self.prices)
  local empty = M.empty(self.basket)
  local short = M.need(total, self.balance)
  local summary = M.summary(self.basket, total, self.balance)
  UI.round(s, root, x, y, w, h, big and 20 or 16, F.WHITE, F.REST, 3)
  local ph = big and 43 or 34
  F.sprite(s, root, "artstore", "basket", x + (big and 20 or 10), y + (h - ph) / 2, ph * 259 / 223, ph)
  local buy_w, buy_h = big and 112 or narrow and 78 or 100, big and 54 or h - 8
  local bx, by = x + w - buy_w - (big and 8 or 6), y + (h - buy_h) / 2 + (big and 1 or 0)
  local tsize, ih = big and 22 or 18, big and 27 or 21
  local total_w = empty and 0 or (UI.text_width(tostring(total), tsize) + ih * F.STAMP + 14)
  local tx = bx - total_w - (big and 14 or 6)
  local sx = x + (big and 36 or 18) + ph * 259 / 223
  local size = big and 18 or narrow and 12 or 14
  F.left(s, root, summary, sx, y + (h - F.text_h(summary, size, tx - sx - 6)) / 2, tx - sx - 6, size, F.INK, true)
  if not empty then
    F.stamp(s, root, tx, y + (h - ih) / 2, ih)
    F.left(s, root, tostring(total), tx + ih * F.STAMP + 6, y + (h - tsize) / 2 - 2, total_w, tsize, short > 0 and SHORT or F.INK)
  end
  local can = self.member and not self.waiting and not empty and short == 0
  F.button(self, s, root, self.waiting and "Buying…" or "Buy", bx, by, buy_w, buy_h, can and actions.buy or nil, "pink",
    self.waiting and 15 or big and 21 or 17)
  return { buy = point(bx, by, buy_w, buy_h), total = total, short = short, summary = summary }
end

-- self.shop_page is "paint1" (canvases) or "paint2" (paints, drawn by body(x, y, w, h, narrow, compact, short, big)).
function M.draw(self, s, root, actions, body)
  local f = F.draw(self, s, root, actions.close, function(h) return h < 420 end)
  local x, y, w, h, big = f.x, f.y, f.w, f.h, f.big
  local compact, narrow, short = f.bare, w < 600, h < 340
  local step = self.shop_page == "paint2" and 2 or 1
  local points = { close = point(x + w - 52, y + 7, 44, 44) }
  -- Back and the step bar.
  local row_y = f.top
  F.back(self, s, root, x + 12, row_y, big, actions.back)
  points.back = point(x + 12, row_y, 44, 44)
  local bar_x = x + (big and 78 or 64)
  local bar_w = (compact and x + w - f.right - 8 or x + w - (big and 78 or 12)) - bar_x
  local size, sh = big and 19 or narrow and 13 or 15, big and 52 or 40
  local function width_of(text) return UI.text_width(text, size) + 8 + sh * 0.62 + 9 + (big and 20 or 14) end
  local w1, w2 = width_of("Canvases"), width_of("Paints")
  while w1 + w2 + 8 > bar_w and size > 11 do
    size = size - 1
    w1, w2 = width_of("Canvases"), width_of("Paints")
  end
  local gap = big and 64 or narrow and 8 or 36
  local start_x = bar_x + math.max(0, (bar_w - (w1 + w2 + gap)) / 2)
  local sy = row_y + (big and 4 or 2)
  local c, p = M.counts(self.basket)
  step_button(self, s, root, start_x, sy, w1, sh, 1, "Canvases", step == 1, c > 0, size, function() actions.step(1) end)
  if not narrow then
    UI.round(s, root, start_x + w1 + 8, sy + sh / 2 - 2, gap - 16, 4, 2, step == 2 and F.PINK or F.REST)
  end
  step_button(self, s, root, start_x + w1 + gap, sy, w2, sh, 2, "Paints", step == 2, p > 0, size, function() actions.step(2) end)
  points.steps = { point(start_x, sy, w1, sh), point(start_x + w1 + gap, sy, w2, sh) }
  -- Ochre's hint and Next (short panels drop both: the step bar already jumps to Paints).
  local hint_y = row_y + (big and 70 or 52)
  local top = hint_y + (big and (step == 1 and 56 or 40) or 50)
  if short then top = row_y + 46 else
    local next_w, next_h = big and 164 or 136, big and 50 or 44
    local hint = step == 1 and "Every new painting needs a canvas. How many would you like?"
      or "Pick your colors. Tap a tube, or mix your own!"
    local hw = w - 28 - (step == 1 and next_w + 16 or 0)
    local hsize = big and 18 or narrow and 12 or 14
    F.ochre(s, root, hint, x + (big and 18 or 14),
      hint_y + ((big and step == 2 and 30 or next_h) - F.text_h("Ochre: " .. hint, hsize, hw)) / 2, hw, hsize)
    if step == 1 then
      local nx = x + w - 12 - next_w
      F.button(self, s, root, "Next: Paints", nx, hint_y, next_w, next_h, function() actions.step(2) end, "cream", big and 18 or 15,
        { "handoff", "chevron", w = big and 13 or 10, h = big and 22 or 17, after = true })
      points.next = point(nx, hint_y, next_w, next_h)
    end
  end
  -- Basket bar at the bottom, cards between.
  local bar_h = big and 64 or 54
  local bar_top = y + h - (big and 8 or 10) - bar_h
  local area_h = bar_top - (short and 4 or 8) - top
  local cx, cw = x + 12, w - 24
  if step == 1 then
    local card_w, card_h = math.min(520, cw), math.min(big and 300 or 240, area_h)
    points.canvas = canvas_card(self, s, root, cx + (cw - card_w) / 2, top + (narrow and 0 or (area_h - card_h) / 2), card_w, card_h,
      big, short, actions)
  else
    points.paints = body(cx, top, cw, area_h, narrow, compact, short, big)
    points.tubes = points.paints.tubes
  end
  local bar = basket_bar(self, s, root, x + 12, bar_top, w - 24, bar_h, big, narrow, actions)
  points.buy, points.total, points.short, points.summary = bar.buy, bar.total, bar.short, bar.summary
  return points
end

return M
