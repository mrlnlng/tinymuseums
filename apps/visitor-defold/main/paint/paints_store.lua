-- Step 2 of Ochre's "Paint your own": the Primary Pack, the Designer Series colour mixer and the Iridescent Series.
-- The top half is plain Lua (unit-tested in test/paints_store_test.lua); the drawing below it draws into the body
-- area that main/paint/supplies_store.lua leaves between the step bar and the basket bar.
local Store = require "main.paint.supplies_store"
local Designer = require "lua.paint_designer"
local Pigments = require "lua.paint_pigments"
local Mix = require "lua.paint_mix"

local M = {}

M.MAX_MIXES = 8
M.SERIES = {
  { id = "primary", name = "Primary Pack", ids = { 1, 0, 2, 4, 3 }, price = 10,
    text = "Red, yellow and blue, plus black and white. Mix them to make any color!" },
  { id = "designer", name = "Designer Series", price = 40, text = "Make your very own paint! Pick any color on the wheel." },
  { id = "iridescent", name = "Iridescent Series", ids = { 17, 18, 19, 20, 21, 22 }, price = 80,
    text = "Shiny colors that change and sparkle in the light!" },
}

-- Ochre's named colours (reference/data.js namedColors); the first 13 are the quick-start swatches.
M.NAMED = {
  { "Sap Green", "#5C8A2A" }, { "Olive Green", "#7D7B2E" }, { "Viridian", "#1C7A6A" }, { "Yellow Ochre", "#C99A3B" },
  { "Burnt Sienna", "#B0582F" }, { "Raw Umber", "#8A6A45" }, { "Burnt Umber", "#5B3826" }, { "Alizarin Crimson", "#B0213B" },
  { "Bordeaux", "#6B1630" }, { "Lapis Lazuli", "#2B4A9B" }, { "Amethyst", "#8A6A9E" }, { "Sleeping Beauty Turquoise", "#3FB7B0" },
  { "Garnet", "#7E2A38" }, { "Permanent Green Middle", "#2E9A4C" }, { "Primary Yellow", "#F6D21F" }, { "Primary Red", "#C41E3A" },
  { "Primary Blue", "#1F6FC5" }, { "Ivory Black", "#2A2624" }, { "Zinc White", "#F7F6F0" }, { "Opera Pink", "#F25BA8" },
  { "Lavender", "#B9A6E0" }, { "Mayan Orange", "#E9822E" },
}
M.QUICK = 13

local function hex_rgb(hex)
  return tonumber(hex:sub(2, 3), 16), tonumber(hex:sub(4, 5), 16), tonumber(hex:sub(6, 7), 16)
end

function M.hex_number(hex)
  local r, g, b = hex_rgb(hex)
  return r * 65536 + g * 256 + b
end

-- r, g, b bytes -> h degrees (0..359), s and l in percent.
function M.rgb_to_hsl(r, g, b)
  r, g, b = r / 255, g / 255, b / 255
  local hi, lo = math.max(r, g, b), math.min(r, g, b)
  local l = (hi + lo) / 2
  if hi == lo then return 0, 0, l * 100 end
  local d = hi - lo
  local s = l > 0.5 and d / (2 - hi - lo) or d / (hi + lo)
  local h
  if hi == r then h = (g - b) / d + (g < b and 6 or 0)
  elseif hi == g then h = (b - r) / d + 2
  else h = (r - g) / d + 4 end
  return (h * 60) % 360, s * 100, l * 100
end

-- The name of the nearest named colour by RGB distance. rgb = { r, g, b } bytes.
function M.nearest_name(rgb)
  local best, name = math.huge, M.NAMED[1][1]
  for _, entry in ipairs(M.NAMED) do
    local r, g, b = hex_rgb(entry[2])
    local d = (r - rgb[1]) ^ 2 + (g - rgb[2]) ^ 2 + (b - rgb[3]) ^ 2
    if d < best then best, name = d, entry[1] end
  end
  return name
end

-- The picked spot (h degrees, s and l percent) snapped to a designer id; also the colour that tube really has.
function M.snap(h, s, l)
  local id = Designer.designer_id(h, s, l)
  local sh, ss, sl = Designer.designer_hsl(id)
  return id, Designer.hsl_to_rgb8(sh, ss, sl)
end

function M.series_of(id)
  if id >= Designer.DESIGNER_BASE then return "designer" end
  if id >= 17 then return "iridescent" end
  return "primary"
end

-- How many paints of a series are in the basket (the badge on its tab).
function M.series_count(basket, series)
  local n = 0
  for id, q in pairs(basket.tubes) do if M.series_of(id) == series then n = n + q end end
  return n
end

-- A tap on a tube: in the basket (any quantity) goes out, otherwise one goes in.
function M.toggle(basket, id, owned)
  if (basket.tubes[id] or 0) > 0 then basket.tubes[id] = nil else Store.change(basket, "tube", id, 1, owned) end
end

-- Adds the snapped designer paint as one mix. False when eight mixes are there already or this colour is one of them.
function M.add_mix(basket, mixes, id, owned)
  if #mixes >= M.MAX_MIXES then return false end
  for _, have in ipairs(mixes) do if have == id then return false end end
  mixes[#mixes + 1] = id
  Store.change(basket, "tube", id, 1, owned)
  return true
end

function M.remove_mix(basket, mixes, index)
  local id = table.remove(mixes, index)
  if id then basket.tubes[id] = nil end
end

-- Drops mixes the basket no longer holds (after a purchase empties it).
function M.sync_mixes(basket, mixes)
  for i = #mixes, 1, -1 do
    if (basket.tubes[mixes[i]] or 0) == 0 then table.remove(mixes, i) end
  end
end

function M.new_state()
  local h, s, l = M.rgb_to_hsl(hex_rgb(M.NAMED[1][2]))
  return { series = "primary", h = h, s = s, l = math.max(20, math.min(80, l)), mixes = {} }
end

-- ---------------------------------------------------------------------------------------------------
-- Drawing
-- ---------------------------------------------------------------------------------------------------
local UI = require "main.paint.ui"
local F = require "main.paint.store_frame"

local WHITE, PINK, PLUM, REST, INK = F.WHITE, F.PINK, F.PLUM, F.REST, F.INK
local OUTLINE, SELECTED, TRACK = F.OUTLINE, F.SELECTED, 0x3b3b3b

local function sprite(s, root, name, x, y, w, h, color)
  local node = F.sprite(s, root, "artstore", name, x, y, w, h)
  if color then gui.set_color(node, UI.rgb(color)) end
  return node
end

local redraw -- set by M.draw: a tap changes state, then the screen is drawn again

local function add(self, x, y, w, h, action)
  if action then self.buttons[#self.buttons + 1] = { x = x, y = y, w = w, h = h, action = function() action(); redraw() end } end
end

local function button(self, s, root, text, x, y, w, h, action, ...)
  F.button(self, s, root, text, x, y, w, h, action and function() action(); redraw() end, ...)
end

local function label(s, root, text, x, y, w, size, color, center, wrap)
  return UI.label(s, root, text, x, y, w, size, { center = center, color = color or PLUM, wrap = wrap })
end

local text_h = F.text_h

local function clamp(v, lo, hi) return math.max(lo, math.min(hi, v)) end

local function number_of(rgb) return rgb[1] * 65536 + rgb[2] * 256 + rgb[3] end

local function dot(s, root, cx, cy, d, color)
  UI.circle(s, root, cx - d / 2 - 2, cy - d / 2 - 2, d + 4, OUTLINE)
  UI.circle(s, root, cx - d / 2, cy - d / 2, d, color)
end

-- A paint tube h css px tall. Static pigments take their mixed colour; the iridescent ones use a baked gradient.
function M.tube(s, root, x, y, h, id, rgb)
  local w = h * 132 / 252
  local row = Pigments.PIGMENTS[id + 1]
  sprite(s, root, "tube_base", x, y, w, h)
  if row and row.sheen then sprite(s, root, "irid_" .. id, x, y, w, h)
  else sprite(s, root, "tube_fill", x, y, w, h, number_of(rgb or Mix.mix_color({ { id, 1 } }))) end
  sprite(s, root, "tube_line", x, y, w, h)
  return w
end
local tube = M.tube

-- A tube's tile: tube art over its name; in the basket it gets the pink outline and a green tick.
local function tube_tile(self, s, root, x, y, w, h, id, name, qty, size, points)
  local owned = Store.owns_paint(self.inventory.tubes, id)
  local picked = qty > 0
  UI.round(s, root, x, y, w, h, 14, picked and SELECTED or F.CREAM, picked and PINK or REST, 3)
  local lh = text_h(name, size, w - 8)
  local drop = owned and 15 or 0 -- room for the "Yours" tag above the tube
  local th = clamp(h - lh - 18 - drop, 20, 70)
  local tw = th * 132 / 252
  tube(s, root, x + (w - tw) / 2, y + 9 + drop, th, id)
  if Pigments.PIGMENTS[id + 1] and Pigments.PIGMENTS[id + 1].sheen then
    local sw = math.min(th * 0.62, w * 0.3)
    sprite(s, root, "sparkles", x + w / 2 + tw / 2 - sw * 0.15, y + 4 + drop, sw, sw)
  end
  label(s, root, name, x + 4, y + 9 + drop + th + 2, w - 8, size, INK, true, true)
  if owned then
    local cw = UI.text_width("Yours", 11) + 12
    UI.round(s, root, x + (w - cw) / 2, y + 4, cw, 16, 8, 0xcfe6d8)
    label(s, root, "Yours", x + (w - cw) / 2, y + 5, cw, 11, 0x2f5d46, true)
    points.tubes[#points.tubes + 1] = { x = x + w / 2, y = y + h / 2, id = id, owned = true }
    return
  end
  if picked then
    local d = math.min(32, w * 0.36)
    F.sprite(s, root, "handoff", "check", x + w - d * 0.68, y - d * 0.36, d, d * 0.94)
  end
  add(self, x, y, w, h, function()
    if self.waiting then return end
    M.toggle(self.basket, id, self.owned)
  end)
  points.tubes[#points.tubes + 1] = { x = x + w / 2, y = y + h / 2, id = id }
end

local function tabs(self, s, root, x, y, w, th, state, points)
  local size = th < 40 and 12 or th > 44 and 17 or 14
  local pad, badge = 13, th * 0.7
  local function widths()
    local list, sum = {}, 0
    for i, ser in ipairs(M.SERIES) do
      list[i] = UI.text_width(ser.name, size) + 2 * pad + (M.series_count(self.basket, ser.id) > 0 and badge or 0)
      sum = sum + list[i]
    end
    return list, sum + (#M.SERIES - 1) * 6
  end
  local list, sum = widths()
  while sum > w - 8 and size > 10 do size = size - 1; list, sum = widths() end
  if sum > w - 8 then pad, badge = 8, 22; list, sum = widths() end
  while sum > w and size > 8 do size = size - 0.5; list, sum = widths() end
  local px = x + (w - sum) / 2
  points.tabs = {}
  for i, ser in ipairs(M.SERIES) do
    local on = state.series == ser.id
    local tw = list[i]
    UI.round(s, root, px, y, tw, th, th / 2, on and SELECTED or WHITE, on and PINK or REST, 3)
    local count = M.series_count(self.basket, ser.id)
    local text_w = tw - 2 * pad - (count > 0 and badge or 0)
    label(s, root, ser.name, px + pad, y + (th - size) / 2 - 2, text_w + 4, size, on and PLUM or INK, false)
    if count > 0 then
      local d = math.min(th * 0.52, badge - 4)
      local bx = px + pad + text_w + badge - d
      UI.round(s, root, bx, y + (th - d) / 2, d, d, d / 2, PINK)
      label(s, root, tostring(count), bx - 2, y + (th - 11) / 2 - 2, d + 4, 11, 0xffffff, true)
    end
    add(self, px, y, tw, th, function() state.series = ser.id end)
    points.tabs[ser.id] = { x = px + tw / 2, y = y + th / 2 }
    px = px + tw + 6
  end
end

local function series_card(s, root, x, y, w, h, ser, with_text, big)
  F.card(s, root, x, y, w, h, 16)
  local tiny = w < 100
  local pad = tiny and 7 or big and 20 or 14
  local size = big and 22 or h < 110 and (tiny and 12 or 16) or 20
  label(s, root, ser.name, x + pad, y + (big and 16 or 9), w - 2 * pad, size, PLUM, false, true)
  local cy = y + (big and 24 or 12) + text_h(ser.name, size, w - 2 * pad)
  local tsize = big and 16 or h < 110 and 12 or 13
  if with_text and not tiny and cy + text_h(ser.text, tsize, w - 2 * pad) <= y + h - 30 then
    label(s, root, ser.text, x + pad, cy, w - 2 * pad, tsize, INK, false, true)
  end
  local psize = big and 17 or tiny and 11 or 14
  local sw = F.stamp(s, root, x + pad, y + h - psize - (big and 20 or 13), psize + 3)
  label(s, root, ser.price .. " each", x + pad + sw + 6, y + h - psize - (big and 20 or 13), w - pad - sw - 6, psize, INK, false)
end

-- How tall that card is around its words.
local function series_h(ser, w)
  return 24 + text_h(ser.name, 22, w - 40) + text_h(ser.text, 16, w - 40) + 48
end

local function tube_grid(self, s, root, x, y, w, h, ids, cols, size, points, gap)
  gap = gap or 8
  local rows = math.ceil(#ids / cols)
  local tw = math.min(112, (w - (cols - 1) * gap) / cols)
  local th = math.min(#ids > cols and 118 or 126, (h - (rows - 1) * gap) / rows)
  for i, id in ipairs(ids) do
    local col, row = (i - 1) % cols, math.floor((i - 1) / cols)
    tube_tile(self, s, root, x + col * (tw + gap), y + row * (th + gap), tw, th, id, Pigments.PIGMENTS[id + 1].name,
      self.basket.tubes[id] or 0, size, points)
  end
  return cols * tw + (cols - 1) * gap
end

-- The wheel and its marker; a press or drag on it picks hue (angle from 3 o'clock, clockwise) and saturation (distance).
local function wheel(self, s, root, cx, cy, d, state, preview, points)
  local r = d / 2
  UI.circle(s, root, cx - r, cy - r + 5, d, F.LIP)
  sprite(s, root, "wheel", cx - r, cy - r, d, d)
  local dark = state.l < 50
  local alpha = math.abs(state.l - 50) / 30 * 0.75
  if alpha > 0 then
    local over = sprite(s, root, "wheel_disc", cx - r, cy - r, d, d, dark and 0x000000 or 0xffffff)
    gui.set_alpha(over, alpha)
  end
  local use = r * 120 / 128
  local a = math.rad(state.h)
  local mx, my = cx + math.cos(a) * state.s / 100 * use, cy + math.sin(a) * state.s / 100 * use
  UI.circle(s, root, mx - 15, my - 15, 30, OUTLINE)
  UI.circle(s, root, mx - 13, my - 13, 26, WHITE)
  UI.circle(s, root, mx - 10, my - 10, 20, number_of(preview))
  self.zones[#self.zones + 1] = { circle = true, x = cx, y = cy, r = r, fn = function(px, py)
    local dx, dy = px - cx, py - cy
    state.s = clamp(math.sqrt(dx * dx + dy * dy) / use * 100, 0, 100)
    state.h = math.deg(math.atan2(dy, dx)) % 360
  end }
  points.wheel = { x = cx, y = cy, r = use }
end

local function slider(self, s, root, x, y, w, hit, state, points)
  local cy = y + hit / 2
  local t = (state.l - 20) / 60
  UI.round(s, root, x, cy - 4, w, 8, 4, TRACK)
  UI.round(s, root, x, cy - 4, math.max(8, w * t), 8, 4, PINK)
  UI.circle(s, root, x + w * t - 8, cy - 8, 16, PINK)
  self.zones[#self.zones + 1] = { x = x - 10, y = y, w = w + 20, h = hit, fn = function(px)
    state.l = 20 + 60 * clamp((px - x) / w, 0, 1)
  end }
  points.slider = { x0 = x, x1 = x + w, y = cy }
end

local function swatches(self, s, root, x, y, per_row, cell, d, state, points)
  points.swatches = {}
  for i = 1, M.QUICK do
    local entry = M.NAMED[i]
    local col, row = (i - 1) % per_row, math.floor((i - 1) / per_row)
    local left = per_row - math.min(per_row, M.QUICK - row * per_row) -- a shorter last row sits in the middle
    local cx, cy = x + (col + left / 2) * cell + cell / 2, y + row * cell + cell / 2
    dot(s, root, cx, cy, d, M.hex_number(entry[2]))
    add(self, cx - cell / 2, cy - cell / 2, cell, cell, function()
      local h, sat, l = M.rgb_to_hsl(hex_rgb(entry[2]))
      state.h, state.s, state.l = h, sat, clamp(l, 20, 80)
      state.pane = nil
    end)
    points.swatches[i] = { x = cx, y = cy, name = entry[1] }
  end
end

local function add_button(self, s, root, x, y, w, h, state, id, points)
  local owned = Store.owns_paint(self.inventory.tubes, id)
  local can = #state.mixes < M.MAX_MIXES and not self.waiting and not owned
  local action = can and function() M.add_mix(self.basket, state.mixes, id, self.owned) end or nil
  local size = h < 44 and 13 or h > 50 and 19 or 17
  local d = h * 0.6
  button(self, s, root, owned and "You have this" or "Add to basket", x, y, w, h, action, "pink", size,
    { "mystudio", "ms_plus", w = d, h = d * 153 / 146 })
  points.add = { x = x + w / 2, y = y + h / 2, enabled = can }
end

-- "Your paints:" and one dot per mix; a tap on a dot takes that mix out of the basket.
local function mix_dots(self, s, root, x, y, cell, label_w, state, points)
  if label_w > 0 then
    label(s, root, "Your paints:", x, y + (cell - 14) / 2 - 2, label_w, 14, INK, false)
    if #state.mixes == 0 then label(s, root, "none yet", x + label_w, y + (cell - 14) / 2 - 2, 80, 14, 0x8a6a55, false) end
  end
  points.dots = {}
  local d = label_w == 0 and 20 or math.min(26, cell - 12)
  for i, id in ipairs(state.mixes) do
    local cx, cy = x + label_w + (i - 1) * cell + cell / 2, y + cell / 2
    local rgb = Designer.hsl_to_rgb8(Designer.designer_hsl(id))
    dot(s, root, cx, cy, d, number_of(rgb))
    add(self, cx - cell / 2, y, cell, cell, function() M.remove_mix(self.basket, state.mixes, i) end)
    points.dots[i] = { x = cx, y = cy, id = id }
  end
end

local function preview_card(self, s, root, x, y, w, h, state, name, rgb, id, slider_hit, points, bare)
  if not bare then F.card(s, root, x, y, w, h, 16) end
  local pad = bare and 0 or 12
  local th = math.min(bare and h or h - 20, 110)
  local tw = tube(s, root, x + pad, y + (bare and 0 or 10), th, id, rgb)
  local tx = x + pad + tw + 10
  local avail = x + w - (bare and 0 or 10) - tx
  local small = h < 90
  local big = w >= 300
  local ls, ns = small and 10 or big and 14 or 12, small and 13 or big and 20 or 18
  local top = y + (bare and 0 or big and 14 or 8)
  label(s, root, "Your new paint looks like", tx, top, avail, ls, INK, false, true)
  local ny = top + text_h("Your new paint looks like", ls, avail) + 1
  label(s, root, name, tx, ny, avail, ns, PLUM, false, true)
  if slider_hit then
    local dw = UI.text_width("Dark", 12) + 6
    local lw = UI.text_width("Light", 12) + 6
    local sy = y + h - slider_hit - (bare and 0 or 6)
    label(s, root, "Dark", tx, sy + (slider_hit - 12) / 2 - 2, dw, 12, INK, false)
    label(s, root, "Light", tx + avail - lw + 4, sy + (slider_hit - 12) / 2 - 2, lw, 12, INK, false)
    slider(self, s, root, tx + dw + 6, sy, math.max(40, avail - dw - lw - 14), slider_hit, state, points)
  end
end

-- A full-width Dark <-> Light row of `hit` px.
local function light_row(self, s, root, x, y, w, hit, state, points)
  local dw = UI.text_width("Dark", 12) + 6
  local lw = UI.text_width("Light", 12) + 6
  label(s, root, "Dark", x, y + (hit - 12) / 2 - 2, dw, 12, INK, false)
  label(s, root, "Light", x + w - lw + 4, y + (hit - 12) / 2 - 2, lw, 12, INK, false)
  slider(self, s, root, x + dw + 8, y, w - dw - lw - 24, hit, state, points)
end

-- The Designer Series page in three shapes.
local function designer(self, s, root, x, y, w, h, narrow, short, big, state, points)
  local id, rgb = M.snap(state.h, state.s, state.l)
  local name = M.nearest_name(rgb)
  local ser = M.SERIES[2]
  M.sync_mixes(self.basket, state.mixes)
  if short then
    -- The right side is three rows; the 13 swatches take its place when "Swatches" is tapped.
    local d, row = h - 6, math.min(36, h / 3)
    wheel(self, s, root, x + d / 2, y + d / 2, d, state, rgb, points)
    local rx = x + d + 10
    local rw = x + w - rx
    if state.pane == "swatches" then
      swatches(self, s, root, rx, y + h / 2 - 38, 7, 36, 22, state, points)
      button(self, s, root, "Mixer", rx + rw - 78, y + h / 2 - 20, 78, 36, function() state.pane = nil end, "cream", 13)
    else
      local add_w = 128
      preview_card(self, s, root, rx, y, rw - add_w - 8, row, state, name, rgb, id, nil, points, true)
      add_button(self, s, root, rx + rw - add_w, y, add_w, row + 2, state, id, points)
      local sw_w = 84
      light_row(self, s, root, rx, y + row + 1, rw - sw_w - 8, row, state, points)
      button(self, s, root, "Swatches", rx + rw - sw_w, y + row + 4, sw_w, row + 2, function() state.pane = "swatches" end, "cream", 12)
      points.swatch_toggle = { x = rx + rw - sw_w / 2, y = y + row * 1.5 + 4 }
      mix_dots(self, s, root, rx, y + 2 * row + 2, row, 0, state, points)
    end
  elseif narrow then
    local d = 128
    wheel(self, s, root, x + d / 2, y + d / 2, d, state, rgb, points)
    preview_card(self, s, root, x + d + 10, y, w - d - 10, d, state, name, rgb, id, nil, points)
    light_row(self, s, root, x, y + d + 4, w, 44, state, points)
    local sy = y + d + 52
    swatches(self, s, root, x + (w - 7 * 46) / 2, sy, 7, 46, 26, state, points)
    local ay = sy + 2 * 46 + 4
    add_button(self, s, root, x, ay, w, 44, state, id, points)
    mix_dots(self, s, root, x, ay + 48, math.min(40, h - (ay + 48 - y)), 86, state, points)
  elseif big then
    -- The mock's row: the card, the wheel over its swatches, the new paint; each centred top to bottom.
    local card_w, mid_w, right_w, gap = 230, 256, 304, 22
    local sx, mid = x + (w - card_w - mid_w - right_w - 2 * gap) / 2, y + h / 2
    local ch = series_h(ser, card_w)
    series_card(s, root, sx, mid - ch / 2, card_w, ch, ser, true, true)
    local d = math.min(218, h - 80)
    local mx, wy = sx + card_w + gap, mid - (d + 76) / 2
    wheel(self, s, root, mx + mid_w / 2, wy + d / 2, d, state, rgb, points)
    swatches(self, s, root, mx, wy + d + 12, 8, 32, 22, state, points)
    local rx, ry = mx + mid_w + gap, mid - 118
    preview_card(self, s, root, rx, ry, right_w, 134, state, name, rgb, id, 44, points)
    add_button(self, s, root, rx, ry + 146, right_w, 54, state, id, points)
    mix_dots(self, s, root, rx, ry + 208, 36, 90, state, points)
  else
    local right_w = math.min(290, w * 0.27)
    local card_w = math.min(210, w * 0.2)
    local mid_w = math.min(340, w - card_w - right_w - 32)
    local total = card_w + mid_w + right_w + 32
    local sx = x + (w - total) / 2
    series_card(s, root, sx, y + 6, card_w, 150, ser, true)
    local d = math.min(250, mid_w, h - 8 - 88)
    local mx = sx + card_w + 16
    wheel(self, s, root, mx + mid_w / 2, y + d / 2, d, state, rgb, points)
    local sw_x = mx + (mid_w - 7 * 44) / 2
    swatches(self, s, root, sw_x, y + d + 8, 7, 44, 30, state, points)
    local rx = mx + mid_w + 16
    local ph = 132
    preview_card(self, s, root, rx, y + 10, right_w, ph, state, name, rgb, id, 44, points)
    add_button(self, s, root, rx, y + 10 + ph + 10, right_w, 54, state, id, points)
    mix_dots(self, s, root, rx, y + 10 + ph + 74, 44, 92, state, points)
  end
end

-- Body of step 2 (x, y, w, h is the area between the step bar and the basket bar). Returns the tap points.
function M.draw(self, s, root, x, y, w, h, narrow, compact, short, big, draw_again)
  redraw = draw_again
  self.paints = self.paints or M.new_state()
  local state = self.paints
  M.sync_mixes(self.basket, state.mixes)
  local points = { tubes = {} }
  local th = short and 36 or big and 46 or 44
  local gap = short and 0 or 8
  local ser = M.SERIES[state.series == "primary" and 1 or state.series == "designer" and 2 or 3]
  if big and state.series ~= "designer" then -- the tabs and the tubes sit in the middle together
    y = y + math.max(0, (h - th - gap - (#ser.ids > 5 and 246 or 160)) / 2)
    h = #ser.ids > 5 and 246 + th + gap or 160 + th + gap
  end
  tabs(self, s, root, x, y, w, th, state, points)
  local cy, ch = y + th + gap, h - th - gap
  if state.series == "designer" then
    designer(self, s, root, x, cy + (short and 0 or 4), w, ch - (short and 0 or 4), narrow, short, big, state, points)
  else
    if short then
      local cw = 78
      series_card(s, root, x, cy + 2, cw, ch - 2, ser, false)
      tube_grid(self, s, root, x + cw + 6, cy + 2, w - cw - 6, ch - 2, ser.ids, #ser.ids, 9, points, 4)
    elseif narrow then
      series_card(s, root, x, cy, w, 100, ser, true)
      tube_grid(self, s, root, x, cy + 108, w, ch - 108, ser.ids, 3, 12, points)
    elseif big then
      local cw, gw, rows = 230, 5 * 112 + 40, math.ceil(#ser.ids / 5)
      local sx, sh = x + (w - cw - 20 - gw) / 2, series_h(ser, cw)
      local gh = rows > 1 and 246 or 126
      local mid = cy + 4 + math.max(sh, gh) / 2
      series_card(s, root, sx, mid - sh / 2, cw, sh, ser, true, true)
      tube_grid(self, s, root, sx + cw + 20, mid - gh / 2, gw, gh, ser.ids, 5, 13, points, 10)
    else
      local cw = math.min(210, w * 0.2)
      local gw = 5 * 112 + 4 * 8
      local sx = x + math.max(0, (w - cw - 12 - gw) / 2)
      series_card(s, root, sx, cy, cw, 150, ser, true)
      tube_grid(self, s, root, sx + cw + 12, cy, w - (sx - x) - cw - 12, ch, ser.ids, 5, 13, points)
    end
  end
  return points
end

return M
