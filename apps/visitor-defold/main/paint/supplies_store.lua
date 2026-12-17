-- Ochre's "Paint your own" screen: step 1 (easels and canvases), the step bar and the basket bar, plus the basket maths.
-- The maths (top half) is plain Lua and unit-tested; the drawing (bottom half) follows main/paint/art_store.lua.
-- Step 2 (paints) is drawn by the caller through `body` (main/paint/paints_store.lua).
local Designer = require "lua.paint_designer"

local M = {}

M.EASELS = { 150, 300, 500, 800 } -- the price of easel:3 .. easel:6, bought in order
M.BASE_EASELS = 2
M.MAX_CANVAS = 20 -- per size, per visit
M.MAX_TUBE = 10 -- per tube, per visit
M.CANVAS_ORDER = { "postcard2", "study2", "gallery2" }

function M.new_basket() return { easels = 0, canvases = {}, tubes = {} } end

-- Easels owned beyond the two every painter starts with. `owned` is the wallet's set of item ids.
function M.extra_easels(owned)
  local n = 0
  for i = 1, #M.EASELS do if owned and owned["easel:" .. (i + 2)] then n = n + 1 end end
  return n
end

function M.easel_slots(owned) return M.BASE_EASELS + M.extra_easels(owned) end

function M.easel_max(owned) return #M.EASELS - M.extra_easels(owned) end

-- The price of the k-th easel you would add (1 = the next one), or nil past the last.
function M.easel_price(owned, k) return M.EASELS[M.extra_easels(owned) + k] end

function M.easel_cost(owned, qty)
  local sum = 0
  for k = 1, qty do sum = sum + (M.easel_price(owned, k) or 0) end
  return sum
end

local function limit(kind, owned)
  if kind == "easel" then return M.easel_max(owned) end
  return kind == "canvas" and M.MAX_CANVAS or M.MAX_TUBE
end

function M.qty(basket, kind, id)
  if kind == "easel" then return basket.easels end
  return (kind == "canvas" and basket.canvases or basket.tubes)[id] or 0
end

-- Add delta (+1 / -1) to one line of the basket, kept between 0 and its limit. Returns the new quantity.
function M.change(basket, kind, id, delta, owned)
  local q = math.max(0, math.min(limit(kind, owned), M.qty(basket, kind, id) + delta))
  if kind == "easel" then basket.easels = q
  else (kind == "canvas" and basket.canvases or basket.tubes)[id] = q > 0 and q or nil end
  return q
end

local function sum(t)
  local n = 0
  for _, v in pairs(t) do n = n + v end
  return n
end

-- easels, canvases, paints in the basket.
function M.counts(basket) return basket.easels, sum(basket.canvases), sum(basket.tubes) end

function M.empty(basket)
  local e, c, p = M.counts(basket)
  return e + c + p == 0
end

-- A tube's price: the pigment's own (static row or designer), unless `prices.tube` overrides it.
function M.tube_price(id, prices)
  if prices.tube and prices.tube[id] then return prices.tube[id] end
  local row = Designer.pigment_of(id)
  return row and row.price or 0
end

-- prices = { canvas = { [id] = stamps }, tube = { [pigment id] = stamps } }
function M.total(basket, owned, prices)
  local total = M.easel_cost(owned, basket.easels)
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
  local e, c, p = M.counts(basket)
  if e + c + p == 0 then return "Your basket is empty. Tap to add things!" end
  local parts = {}
  if e > 0 then parts[#parts + 1] = plural(e, "easel", "easels") end
  if c > 0 then parts[#parts + 1] = plural(c, "canvas", "canvases") end
  if p > 0 then parts[#parts + 1] = plural(p, "paint", "paints") end
  local text = "Basket: " .. table.concat(parts, " · ")
  local short = M.need(total, balance)
  if short > 0 then text = text .. " · you need " .. short .. " more stamps" end
  return text
end

-- The purchases to send as one request, in order: the next easels, canvases, then paints (one line per pigment id).
-- Each entry carries its kind and pigment/canvas id; `item` is what /api/paint/buy-basket expects.
function M.queue(basket, owned)
  local list = {}
  local extra = M.extra_easels(owned)
  for k = 1, basket.easels do
    list[#list + 1] = { kind = "easel", id = extra + k, item = "easel:" .. (extra + k + 2), qty = 1 }
  end
  for _, id in ipairs(M.CANVAS_ORDER) do
    local q = basket.canvases[id]
    if q and q > 0 then list[#list + 1] = { kind = "canvas", id = id, item = "canvas:" .. id, qty = q } end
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
function M.request_body(basket, owned)
  local items = {}
  for _, entry in ipairs(M.queue(basket, owned)) do items[#items + 1] = { item = entry.item, qty = entry.qty } end
  return { items = items }
end

-- A bought basket is empty again; its easels are owned from now on.
function M.clear(basket)
  basket.easels, basket.canvases, basket.tubes = 0, {}, {}
end

-- ---------------------------------------------------------------------------------------------------
-- Drawing
-- ---------------------------------------------------------------------------------------------------
local Dobo = require "main.ui_kit.dobo"
local UI = require "main.paint.ui"
local Paint = require "lua.paint_state"

local CREAM, WHITE, PINK, PLUM, REST, INK = 0xfcf1d1, 0xfefaf1, 0xe0668c, 0x7a1f3d, 0xead6b8, 0x4a2c22
local OUTLINE, SELECTED, PRIMARY, GREEN, GREEN_TEXT, SHORT = 0x70243a, 0xfff0f4, 0xf08aab, 0xcfe6d8, 0x2f5d46, 0xc2416b
local TEAL = "turquoise"
local STAMP = 68 / 78

local function sprite(s, root, atlas, name, x, y, w, h)
  local node = UI.box(s, root, x, y, w, h, 0xffffff)
  gui.set_texture(node, atlas)
  gui.play_flipbook(node, name)
  return node
end

local function add(self, x, y, w, h, action)
  if action then self.buttons[#self.buttons + 1] = { x = x, y = y, w = w, h = h, action = action } end
end

local function label(s, root, text, x, y, w, size, color, center)
  return UI.label(s, root, text, x, y, w, size, { center = center ~= false, color = color or PLUM, wrap = center ~= false })
end

local function left_label(s, root, text, x, y, w, size, color, wrap)
  return UI.label(s, root, text, x, y, w, size, { color = color or PLUM, wrap = wrap })
end

local function lines(text, size, w)
  return math.max(1, math.ceil(UI.text_width(text, size) * 1.08 / math.max(1, w)))
end

local function text_h(text, size, w) return lines(text, size, w) * size * 1.3 end

local function point(x, y, w, h) return { x = x + w / 2, y = y + h / 2 } end

local function button(self, s, root, text, x, y, w, h, action, primary, size)
  local _, face = Dobo.button(s, root, "pill", action and (primary and "pink" or "cream") or "gray", x, y, w, h)
  label(s, root, text, face.x, face.y + (face.h - (size or 16)) / 2 - 1, face.w, size or 16)
  add(self, x, y, w, h, action)
end

-- A chip: green "You have N".
local function chip(s, root, text, x, y, size)
  local w = UI.text_width(text, size) + 22
  UI.round(s, root, x, y, w, size + 10, (size + 10) / 2, GREEN)
  left_label(s, root, text, x + 11, y + 4, w, size, GREEN_TEXT)
  return w
end

local function stamp_price(s, root, x, y, h, value, size, color, fill)
  local text = tostring(value)
  local w = h * STAMP + 5 + UI.text_width(text, size) + 18
  if fill then UI.round(s, root, x, y, w, h, h / 2, fill) end
  local icon = UI.box(s, root, x + 9, y + 3, (h - 6) * STAMP, h - 6, 0xffffff)
  gui.set_texture(icon, "economy")
  gui.play_flipbook(icon, "stamp")
  left_label(s, root, text, x + 9 + (h - 6) * STAMP + 5, y + (h - size) / 2 - 2, w, size, color or INK)
  return w
end

-- − qty + controls, 116 css px wide, 44 tall. Hit areas are 44 px; the discs are 38.
-- `small` (short sideways phones): 94 wide, 36 tall, hit areas 36 px, discs 32.
local function controls(self, s, root, x, y, qty, minus, plus, small)
  local hit, d = small and 36 or 44, small and 32 or 38
  local function disc(cx, action, glyph)
    local node = Dobo.disc(s, root, "round", TEAL, cx, y + hit / 2, d)
    local bw, bt = d * 16 / 38, d * 3.5 / 38
    local bars = { UI.box(s, root, cx - bw / 2, y + hit / 2 - bt / 2, bw, bt, 0xffffff) }
    if glyph == "+" then bars[2] = UI.box(s, root, cx - bt / 2, y + hit / 2 - bw / 2, bt, bw, 0xffffff) end
    if not action then
      gui.set_alpha(node, 0.4)
      for _, bar in ipairs(bars) do gui.set_alpha(bar, 0.4) end
    end
    add(self, cx - hit / 2, y, hit, hit, action)
  end
  local plus_x = small and 58 or 72
  disc(x + hit / 2, minus, "-")
  label(s, root, tostring(qty), x + hit, y + hit / 2 - 9, small and 22 or 28, 18, INK)
  disc(x + plus_x + hit / 2, plus, "+")
  return { minus = point(x, y, hit, hit), plus = point(x + plus_x, y, hit, hit) }
end

local function card_box(s, root, x, y, w, h, selected)
  UI.round(s, root, x, y, w, h, 14, selected and SELECTED or WHITE, selected and PINK or REST, selected and 3 or 2)
end

local function step_button(self, s, root, x, y, w, h, number, text, on, done, size, action)
  UI.round(s, root, x, y, w, h, h / 2, on and SELECTED or WHITE, on and PINK or REST, on and 3 or 2)
  local d = h - 14
  UI.round(s, root, x + 8, y + 7, d, d, d / 2, done and 0x4f9a63 or PINK)
  if done then UI.tick(s, root, x + 8 + d / 2, y + 7 + d / 2, d * 0.62, 0xffffff)
  else label(s, root, tostring(number), x + 8, y + 7 + (d - 15) / 2 - 1, d, 15, 0xffffff) end
  left_label(s, root, text, x + 8 + d + 8, y + (h - size) / 2 - 2, w, size, PLUM)
  add(self, x, y, w, h, action)
end

local function easel_card_short(self, s, root, x, y, w, h, actions)
  local owned, q = self.owned, self.basket.easels
  card_box(s, root, x, y, w, h, q > 0)
  local ah = math.min(h - 16, 110)
  local aw = math.min(ah * 337 / 470, w * 0.38)
  ah = aw * 470 / 337
  sprite(s, root, "handoff", "easel", x + 8, y + (h - ah) / 2, aw, ah)
  local tx = x + 8 + aw + 8
  left_label(s, root, "Easel", tx, y + 8, w - (tx - x) - 6, 16)
  chip(s, root, "You have " .. M.easel_slots(owned), tx, y + 30, 12)
  local cy = y + h - 44
  local price = M.easel_price(owned, math.min(M.easel_max(owned), q + 1))
  if M.easel_max(owned) == 0 then
    left_label(s, root, "Max reached", tx, cy - 22, 90, 14, PLUM)
  else
    stamp_price(s, root, tx, cy - 32, 28, price, 14, INK, 0xf7ccd0)
  end
  local at_max = q >= M.easel_max(owned)
  return controls(self, s, root, x + w - 6 - 94, cy, q,
    q > 0 and function() actions.change("easel", nil, -1) end or nil,
    not at_max and function() actions.change("easel", nil, 1) end or nil, true)
end

local function easel_card(self, s, root, x, y, w, h, compact, actions)
  local owned, q = self.owned, self.basket.easels
  card_box(s, root, x, y, w, h, q > 0)
  local ah = math.min(h - 24, 150, w * 0.4 / 0.717)
  local aw = ah * 337 / 470
  sprite(s, root, "handoff", "easel", x + 12, y + (h - ah) / 2, aw, ah)
  local tx = x + 12 + aw + 14
  local tw = x + w - 12 - tx
  local size = compact and 12 or 13
  left_label(s, root, "Easel", tx, y + 10, tw, compact and 17 or 20)
  local body = "Holds one canvas while you paint. More easels let you work on more paintings at once."
  left_label(s, root, body, tx, y + (compact and 32 or 38), tw, size, INK, true)
    local by = y + (compact and 32 or 38) + text_h(body, size, tw) + 4
  chip(s, root, "You have " .. M.easel_slots(owned), tx, by, size)
  local cy = y + h - 54
  local price = M.easel_price(owned, math.min(M.easel_max(owned), q + 1))
  if M.easel_max(owned) == 0 then
    left_label(s, root, "Max reached", tx, cy + 12, 110, 14, PLUM)
  else
    stamp_price(s, root, tx, cy + 7, 30, price, 15, INK, 0xf7ccd0)
  end
  local px = x + w - 12 - 116
  local at_max = q >= M.easel_max(owned)
  return controls(self, s, root, math.max(px, tx + 90), cy, q,
    q > 0 and function() actions.change("easel", nil, -1) end or nil,
    not at_max and function() actions.change("easel", nil, 1) end or nil)
end

local function canvas_total(self)
  local total = 0
  for _, v in pairs(self.inventory.canvases or {}) do total = total + (tonumber(v) or 0) end
  return total
end

local function canvas_any(self)
  for _, id in ipairs(M.CANVAS_ORDER) do if (self.basket.canvases[id] or 0) > 0 then return true end end
  return false
end

-- The three size rows: name | price pill | − qty +, starting at (x, y) and `w` wide.
local function canvas_rows(self, s, root, x, y, w, row_h, small, actions)
  local points = {}
  for i, id in ipairs(M.CANVAS_ORDER) do
    local c = Paint.CANVASES[id]
    local ry = y + (i - 1) * row_h
    local q = self.basket.canvases[id] or 0
    local ctl_w = small and 94 or 116
    local ctl_h = small and 36 or 44
    local oy = (row_h - ctl_h) / 2
    if small then
      left_label(s, root, c.label, x, ry + row_h / 2 - 9, 60, 13, PLUM)
      stamp_price(s, root, x + 58, ry + row_h / 2 - 13, 26, c.price, 12, INK, 0xf7ccd0)
    else
      left_label(s, root, c.label, x, ry + row_h / 2 - 8, 70, 14, PLUM)
      stamp_price(s, root, x + 66, ry + row_h / 2 - 14, 28, c.price, 13, INK, 0xf7ccd0)
    end
    points[id] = controls(self, s, root, x + w - ctl_w, ry + oy, q,
      q > 0 and function() actions.change("canvas", id, -1) end or nil,
      q < M.MAX_CANVAS and function() actions.change("canvas", id, 1) end or nil, small)
  end
  return points
end

-- Short sideways phones: title and chip, then the rows. No art, no description.
local function canvas_card_short(self, s, root, x, y, w, h, actions)
  card_box(s, root, x, y, w, h, canvas_any(self))
  left_label(s, root, "Canvas", x + 10, y + 3, 90, 16)
  chip(s, root, "You have " .. canvas_total(self), x + 10 + UI.text_width("Canvas", 16, true) + 14, y + 2, 12)
  return canvas_rows(self, s, root, x + 10, y + 25, w - 20, 33, true, actions)
end

-- Upright phones: a small canvas stack beside the title, the rows use the full card width.
local function canvas_card_narrow(self, s, root, x, y, w, h, actions)
  card_box(s, root, x, y, w, h, canvas_any(self))
  local aw, ah = 36, 29
  for i = 1, 3 do
    UI.round(s, root, x + 14 + (3 - i) * 4, y + 10 + (i - 1) * 3, aw * 0.76, ah * 0.8, 3, i == 3 and WHITE or CREAM, OUTLINE, 2)
  end
  local tx = x + 14 + aw + 12
  left_label(s, root, "Canvas", tx, y + 12, 90, 17)
  chip(s, root, "You have " .. canvas_total(self), tx + UI.text_width("Canvas", 17, true) + 14, y + 12, 12)
  return canvas_rows(self, s, root, x + 14, y + 50, w - 28, 46, false, actions)
end

local function canvas_card(self, s, root, x, y, w, h, compact, actions)
  card_box(s, root, x, y, w, h, canvas_any(self))
  local aw = math.min(w * 0.26, 100)
  local ah = aw * 0.8
  local ax, ay = x + 14, y + (h - ah) / 2
  for i = 1, 3 do
    local bw, bh = aw * 0.76, ah * 0.8
    UI.round(s, root, ax + (3 - i) * aw * 0.12, ay + (i - 1) * ah * 0.1, bw, bh, 3, i == 3 and WHITE or CREAM, OUTLINE, 2.5)
  end
  local tx = x + 14 + aw + 14
  local tw = x + w - 12 - tx
  left_label(s, root, "Canvas", tx, y + 8, 90, compact and 17 or 20)
  chip(s, root, "You have " .. canvas_total(self), tx + UI.text_width("Canvas", compact and 17 or 20, true) + 26, y + 9, 12)
  local rows_h = 3 * 46
  local cursor = y + 8 + (compact and 24 or 28)
  local body = "Each painting needs a canvas. Swap canvases on your easel anytime and finish later."
  if h - (cursor - y) - rows_h - 10 >= text_h(body, 12, tw) then
    left_label(s, root, body, tx, cursor, tw, 12, INK, true)
    cursor = cursor + text_h(body, 12, tw) + 2
  end
  return canvas_rows(self, s, root, tx, math.min(cursor, y + h - 8 - rows_h), x + w - 12 - tx, 46, false, actions)
end

local function basket_bar(self, s, root, x, y, w, h, narrow, actions)
  local total = M.total(self.basket, self.owned, self.prices)
  local empty = M.empty(self.basket)
  local short = M.need(total, self.balance)
  UI.round(s, root, x, y, w, h, 14, WHITE, REST, 2)
  local bh = h - 14
  sprite(s, root, "artstore", "basket", x + 10, y + 7, bh * 259 / 223, bh)
  local buy_w = narrow and 78 or 100
  local bx = x + w - buy_w - 8
  local total_w = empty and 0 or (UI.text_width(tostring(total), 18) + h * 0.5 + 14)
  local tx = bx - total_w - 8
  local sx = x + 18 + bh * 259 / 223
  local size = narrow and 12 or 14
  left_label(s, root, M.summary(self.basket, total, self.balance), sx, y + (h - size * 1.3 * lines(M.summary(self.basket, total, self.balance), size, tx - sx - 6)) / 2 - 2,
    tx - sx - 6, size, INK, true)
  if not empty then
    local color = short > 0 and SHORT or INK
    local icon_h = 22
    local icon = UI.box(s, root, tx + 4, y + (h - icon_h) / 2, icon_h * STAMP, icon_h, 0xffffff)
    gui.set_texture(icon, "economy")
    gui.play_flipbook(icon, "stamp")
    left_label(s, root, tostring(total), tx + 4 + icon_h * STAMP + 5, y + (h - 18) / 2 - 2, total_w, 18, color)
  end
  local can = self.member and not self.waiting and not empty and short == 0
  button(self, s, root, self.waiting and "Buying…" or "Buy", bx, y + 4, buy_w, h - 8, can and actions.buy or nil, true)
  return { buy = point(bx, y + 4, buy_w, h - 8), total = total, short = short, summary = M.summary(self.basket, total, self.balance) }
end

-- self.shop_page is "paint1" (easels and canvases) or "paint2" (paints, drawn by body(x, y, w, h, narrow, compact, short)).
function M.draw(self, s, root, actions, body)
  local width, height = s.css_w, s.css_h
  local w, h = math.min(1110, width - 16), math.min(660, height - 16)
  local x, y = (width - w) / 2, (height - h) / 2
  local compact, narrow, short = h < 420, w < 600, h < 340
  local step = self.shop_page == "paint2" and 2 or 1
  gui.set_alpha(UI.box(s, root, 0, 0, width, height, 0x251611), 0.58)
  Dobo.panel(s, root, "box_cream", x, y, w, h)
  local points = {}
  sprite(s, root, "handoff", "close", x + w - 50, y + 8, 40, 42)
  add(self, x + w - 52, y + 7, 44, 44, actions.close)
  points.close = point(x + w - 52, y + 7, 44, 44)
  local tag = 0
  if self.balance then
    tag = math.min(87, w * 0.24)
    UI.round(s, root, x + w - 55 - tag, y + 13, tag, 30, 9, WHITE, REST, 1)
    label(s, root, tostring(self.balance) .. " stamps", x + w - 55 - tag, y + 17, tag, 13)
  end
  local row_y
  if compact then row_y = y + 6 else
    sprite(s, root, "handoff", "ochre", x + 12, y + 9, 43, 43)
    UI.label(s, root, "Ochre’s Art Store", x + 60, y + 18, w - 162, narrow and 17 or 23, { color = PLUM })
    row_y = y + 58
  end
  -- Back and the step bar.
  Dobo.disc(s, root, "round", "cream", x + 34, row_y + 22, 44)
  sprite(s, root, "handoff", "back", x + 28, row_y + 11, 12, 20)
  add(self, x + 12, row_y, 44, 44, actions.back)
  points.back = point(x + 12, row_y, 44, 44)
  local bar_x = x + 66
  local bar_w = (compact and x + w - 62 - tag - 8 or x + w - 12) - bar_x
  local size = narrow and 13 or 15
  local sh = 40
  local function width_of(text) return UI.text_width(text, size) + sh - 14 + 8 + 8 + 14 end
  local w1, w2 = width_of("Easels & canvases"), width_of("Paints")
  while w1 + w2 + 8 > bar_w and size > 11 do
    size = size - 1
    w1, w2 = width_of("Easels & canvases"), width_of("Paints")
  end
  local gap = narrow and 8 or 28
  local start_x = bar_x + math.max(0, (bar_w - (w1 + w2 + gap)) / 2)
  local e, c, p = M.counts(self.basket)
  step_button(self, s, root, start_x, row_y + 2, w1, sh, 1, "Easels & canvases", step == 1, e + c > 0, size, function() actions.step(1) end)
  if not narrow then UI.box(s, root, start_x + w1 + 4, row_y + 2 + sh / 2 - 1, gap - 8, 2, REST) end
  step_button(self, s, root, start_x + w1 + gap, row_y + 2, w2, sh, 2, "Paints", step == 2, p > 0, size, function() actions.step(2) end)
  points.steps = { point(start_x, row_y + 2, w1, sh), point(start_x + w1 + gap, row_y + 2, w2, sh) }
  -- Ochre's hint and Next (short panels drop both: the step bar already jumps to Paints).
  local hint_y = row_y + 52
  local top = hint_y + 50
  if short then top = row_y + 46 else
    local next_w = 136
    local hint = step == 1 and "Ochre: An easel holds one canvas. Get more canvases to start new paintings!"
      or "Ochre: Pick your colors. Tap a tube, or mix your own!"
    local hw = w - 24 - (step == 1 and next_w + 16 or 0)
    local hsize = narrow and 12 or 14
    left_label(s, root, hint, x + 14, hint_y + (44 - text_h(hint, hsize, hw)) / 2 - 1, hw, hsize, INK, true)
    if step == 1 then
      button(self, s, root, "Next: Paints", x + w - 12 - next_w - 8, hint_y, next_w, 44, function() actions.step(2) end, true, 15)
      sprite(s, root, "handoff", "chevron", x + w - 12 - 24, hint_y + 14, 9, 16)
      points.next = point(x + w - 12 - next_w - 8, hint_y, next_w, 44)
    end
  end
  -- Basket bar at the bottom, cards between.
  local bar_h = 54
  local bar_top = y + h - 12 - bar_h
  local area_h = bar_top - (short and 4 or 8) - top
  local cx, cw = x + 12, w - 24
  if step == 1 then
    local gapc = 12
    if short then
      local ew = math.floor((cw - gapc) * 0.42)
      points.easel = easel_card_short(self, s, root, cx, top, ew, area_h, actions)
      points.canvases = canvas_card_short(self, s, root, cx + ew + gapc, top, cw - ew - gapc, area_h, actions)
    elseif narrow then
      local ch = 50 + 3 * 46 + 10
      local eh = math.max(150, math.min(240, area_h - ch - gapc))
      points.easel = easel_card(self, s, root, cx, top, cw, eh, true, actions)
      points.canvases = canvas_card_narrow(self, s, root, cx, top + eh + gapc, cw, ch, actions)
    else
      local card_w = (cw - gapc) / 2
      local ch = math.min(300, area_h)
      points.easel = easel_card(self, s, root, cx, top, card_w, ch, compact, actions)
      points.canvases = canvas_card(self, s, root, cx + card_w + gapc, top, card_w, ch, compact, actions)
    end
  else
    points.paints = body(cx, top, cw, area_h, narrow, compact, short)
    points.tubes = points.paints.tubes
  end
  local bar = basket_bar(self, s, root, x + 12, bar_top, w - 24, bar_h, narrow, actions)
  points.buy, points.total, points.short, points.summary = bar.buy, bar.total, bar.short, bar.summary
  return points
end

return M
