local Dobo = require "main.ui_kit.dobo"
local UI = require "main.paint.ui"
local Catalog = require "lua.catalog"
local Originals = require "lua.paint_originals"

local M = {}
local CREAM, WHITE, PINK, PLUM, REST = 0xfcf1d1, 0xfefaf1, 0xe0668c, 0x7a1f3d, 0xead6b8

local function sprite(s, root, atlas, name, x, y, w, h)
  local node = UI.box(s, root, x, y, w, h, 0xffffff)
  gui.set_texture(node, atlas)
  gui.play_flipbook(node, name)
  return node
end

local function add(self, x, y, w, h, action)
  if action then self.buttons[#self.buttons + 1] = { x = x, y = y, w = w, h = h, action = action } end
end

local function framed_id(art, frame)
  return "original-" .. art.id .. "-" .. frame.id
end

local function framed(s, root, art, frame, x, y, w, h)
  local ref = framed_id(art, frame)
  local spec = Originals.props[ref]
  local scale = math.min(w / spec.width, h / spec.height)
  local iw, ih = spec.width * scale, spec.height * scale
  sprite(s, root, "room", "prop-" .. ref, x + (w - iw) / 2, y + (h - ih) / 2, iw, ih)
end

local function label(s, root, text, x, y, w, size, color)
  UI.label(s, root, text, x, y, w, size, { center = true, color = color or PLUM, wrap = true })
end

-- One centred line that shrinks (down to 9 px) instead of wrapping under whatever sits below it.
local function fit(s, root, text, x, y, w, size, color)
  while size > 9 and UI.text_width(text, size) > w do size = size - 1 end
  UI.label(s, root, text, x, y, w, size, { center = true, color = color or PLUM })
end

local function button(self, s, root, text, x, y, w, h, action, primary)
  local _, face = Dobo.button(s, root, "pill", action and (primary and "pink" or "cream") or "gray", x, y, w, h)
  label(s, root, text, face.x, face.y + (face.h - 17) / 2 - 1, face.w, 16)
  add(self, x, y, w, h, action)
end

local function owned_frame(self, art)
  for _, frame in ipairs(Originals.frames) do
    if self.owned["prop:" .. framed_id(art, frame)] then return frame end
  end
end

local INK = 0x4a2c22

local function stamp(s, root, x, y, h)
  sprite(s, root, "handoff", "stamp", x, y, h * 0.875, h)
  return h * 0.875
end

local function tube(s, root, x, y, w, h, color)
  UI.round(s, root, x, y + h * 0.14, w, h * 0.86, 3, color)
  UI.round(s, root, x + w * 0.2, y, w * 0.6, h * 0.18, 2, UI.shade(color, 0.6))
  UI.box(s, root, x + 1, y + h * 0.86, w - 2, h * 0.08, 0xfefaf1)
end

local function chip(s, root, text, x, y, size)
  local cw = UI.text_width(text, size) + 22
  UI.round(s, root, x, y, cw, 28, 14, CREAM, REST, 1)
  UI.label(s, root, text, x + 11, y + (28 - size) / 2 - 1, cw, size, { color = INK })
  return cw
end

local function paint_scene(s, root, x, y, w, h)
  local fh = h * 0.17
  UI.round(s, root, x, y, w, h, 8, INK)
  UI.round(s, root, x, y, w, h - fh, 8, 0x741633)
  UI.box(s, root, x, y + h - fh - 10, w, 10, 0x741633)
  UI.box(s, root, x, y + h - fh, w, 2, 0x6e4636)
  local eh = h * 0.88
  local ex = x + w * 0.2
  sprite(s, root, "handoff", "easel", ex - eh * 0.36, y + h * 0.06, eh * 0.72, eh)
  framed(s, root, Originals.paintings[1], Originals.frames[1], ex - eh * 0.26, y + h * 0.06 + eh * 0.3, eh * 0.52, eh * 0.38)
  local ph = h * 0.46
  local px, py = x + w - ph - 10, y + h - fh * 0.4 - ph
  sprite(s, root, "handoff", "palette", px, py, ph, ph)
  local tw, th = ph * 0.3, ph * 0.82
  for i, color in ipairs({ 0x5b9be0, 0xf08aab, 0xf2d84c }) do
    tube(s, root, px - (4 - i) * (tw + 5) - 4, py + ph - th, tw, th, color)
  end
  local fs = math.max(11, math.min(20, h * 0.1))
  local bw, bh = UI.text_width("Be the artist!", fs) + 26, fs + 18
  local bx = math.max(x + w * 0.42 + bw / 2, x + w * 0.64)
  bx = math.min(bx, x + w - bw / 2 - 6)
  local box = UI.box(s, root, bx, y + h * 0.27, 0, 0, 0xffffff)
  gui.set_alpha(box, 0)
  UI.spin(box, 4)
  local rel = setmetatable({ left = 0, top = 0 }, { __index = s })
  UI.round(rel, box, -bw / 2, -bh / 2, bw, bh, bh / 2, CREAM, 0x70243a, 2)
  UI.label(rel, box, "Be the artist!", -bw / 2, -fs / 2 - 1, bw, fs, { center = true, color = PINK })
end

local function buy_scene(s, root, x, y, w, h)
  local fh = h * 0.2
  UI.round(s, root, x, y, w, h, 8, 0xa85d44)
  UI.round(s, root, x, y, w, h - fh, 8, 0xf7e8cf)
  UI.box(s, root, x, y + h - fh - 10, w, 10, 0xf7e8cf)
  local tile = fh - 3
  local tx = x + 3
  while tx < x + w - 3 do
    local tw2 = math.min(tile, x + w - 3 - tx)
    sprite(s, root, "handoff", "wood-panels", tx, y + h - fh, tw2, tile)
    tx = tx + tile
  end
  local wall_h = h - fh
  local specs = { { 4, 3, 0.2 }, { 1, 1, 0.42 }, { 2, 2, 0.22 } }
  local slot = (w - 24) / 0.84
  local cx = x + 12
  for _, spec in ipairs(specs) do
    local sw = slot * spec[3]
    framed(s, root, Originals.paintings[spec[1]], Originals.frames[spec[2]],
      cx + 2, y + 8, sw - 4, wall_h - 14)
    cx = cx + sw
  end
end

local function start(self, s, root, x, y, w, h, actions)
  local line = "Hi, friend! Do you want to make paintings, or buy one?"
  local lsize = math.min(16, (w - 40) / UI.text_width(line, 16) * 16)
  local pw = UI.text_width(line, lsize) + 36
  UI.round(s, root, x + (w - pw) / 2, y, pw, 34, 17, WHITE, REST, 2)
  UI.label(s, root, line, x + (w - pw) / 2, y + (34 - lsize) / 2 - 1, pw, lsize, { center = true, color = INK })
  local narrow = w < 470
  local gap = 12
  local card_w = narrow and w or (w - gap) / 2
  local available = h - 50
  local card_h = math.min(350, narrow and (available - gap) / 2 or available)
  local tags = card_h >= 200
  local art_h = math.max(30, card_h - (tags and 130 or card_h >= 140 and 88 or 50))
  local paint_y = y + 44
  local art_x, art_y = narrow and x or x + card_w + gap, narrow and paint_y + card_h + gap or paint_y
  local function card(cx, cy, title, detail, action)
    UI.round(s, root, cx, cy, card_w, card_h, 13, WHITE, REST, 2)
    label(s, root, title, cx + 6, cy + art_h + 13, card_w - 12, 20)
    if card_h >= 140 then
      label(s, root, detail, cx + 14, cy + art_h + 38, card_w - 28, 13, INK)
    end
    add(self, cx, cy, card_w, card_h, action)
  end
  card(x, paint_y, "Paint your own", "Get easels, canvases and paints. Then make your own paintings!", actions.supplies)
  card(art_x, art_y, "Buy a painting", "Pick a painting by Marlene. Hang it in your room!", actions.originals)
  paint_scene(s, root, x + 8, paint_y + 8, card_w - 16, art_h)
  buy_scene(s, root, art_x + 8, art_y + 8, card_w - 16, art_h)
  if tags then
    local size = 13
    local avail = card_w - 16
    local total = UI.text_width("Pick easels & canvases", size) + UI.text_width("Pick your paints", size) + 44 + 20
    if total > avail then size = math.max(10, size * avail / total) end
    local c1 = UI.text_width("Pick easels & canvases", size) + 22
    local c2 = UI.text_width("Pick your paints", size) + 22
    local tx = x + (card_w - (c1 + c2 + 20)) / 2
    local ty = paint_y + card_h - 40
    chip(s, root, "Pick easels & canvases", tx, ty, size)
    sprite(s, root, "handoff", "chevron", tx + c1 + 6, ty + 7, 8, 14)
    chip(s, root, "Pick your paints", tx + c1 + 20, ty, size)
    local ow = UI.text_width("Only one of each", size) + 22
    chip(s, root, "Only one of each", art_x + (card_w - ow) / 2, art_y + card_h - 40, size)
  end
  return { supplies = { x = x + card_w / 2, y = paint_y + card_h / 2 },
    originals = { x = art_x + card_w / 2, y = art_y + card_h / 2 } }
end

local function originals(self, s, root, x, y, w, h, actions)
  local art = Originals.paintings[self.painting_index]
  local saved = owned_frame(self, art)
  local frame = saved or Originals.frames[self.frame_index]
  local itemId = "prop:" .. framed_id(art, frame)
  local price = Catalog.price_of(itemId)
  local narrow, compact = w < 540 and h >= 340, h < 340
  local grid_w = narrow and w or w * 0.43
  local gap = 10
  local cw = (grid_w - gap) / 2
  local ch = narrow and math.min(138, math.max(76, (h - 315) / 2))
    or math.min(194, (h - gap) / 2)
  local points = { paintings = {}, frames = {} }
  for i, painting in ipairs(Originals.paintings) do
    local cx, cy = x + (i - 1) % 2 * (cw + gap), y + math.floor((i - 1) / 2) * (ch + gap)
    local selected = i == self.painting_index
    local owned = owned_frame(self, painting)
    UI.round(s, root, cx, cy, cw, ch, 12, selected and 0xfff0f4 or WHITE, selected and PINK or REST, selected and 3 or 2)
    local rows = compact and 38 or 52
    framed(s, root, painting, owned or Originals.frames[1], cx + 6, cy + 4, cw - 12, math.max(18, ch - rows - 14))
    local ty = cy + ch - rows - 6
    fit(s, root, painting.title, cx + 5, compact and ty + 6 or ty, cw - 10, compact and 12 or 13)
    if not compact then label(s, root, "by Marlene", cx + 5, ty + 16, cw - 10, 12, INK) end
    local py = cy + ch - 24
    if owned then
      local ow = 56
      UI.round(s, root, cx + (cw - ow) / 2, py, ow, 19, 9, 0xcfe6d8)
      label(s, root, "Owned", cx + (cw - ow) / 2, py + 3, ow, 12, 0x2f5d46)
    else
      local num = tostring(Catalog.price_of("prop:" .. framed_id(painting, Originals.frames[1])))
      local nw = UI.text_width(num, 13)
      local pw = nw + 16 + 17 + 4
      local px = cx + (cw - pw) / 2
      UI.round(s, root, px, py, pw, 19, 9, 0xf2a5bd)
      stamp(s, root, px + 8, py + 2, 15)
      UI.label(s, root, num, px + 8 + 13 + 4, py + 2, nw + 4, 13, { color = INK })
    end
    add(self, cx, cy, cw, ch, function() actions.select(i) end)
    points.paintings[i] = { x = cx + cw / 2, y = cy + ch / 2 }
  end
  local px, py = narrow and x or x + grid_w + gap, narrow and y + 2 * ch + 2 * gap or y
  local pw, ph = narrow and w or w - grid_w - gap, narrow and h - (py - y) or h
  UI.round(s, root, px, py, pw, ph, 14, WHITE, REST, 2)
  local frame_h = compact and 54 or ph < 300 and 58 or 84
  local controls_h = frame_h + (compact and 96 or 107)
  local preview_h = math.max(26, ph - controls_h)
  framed(s, root, art, frame, px + 12, py + 5, pw - 24, preview_h - 6)
  label(s, root, art.title, px + 6, py + preview_h + 2, pw - 12, compact and 13 or 19)
  label(s, root, "By Marlene · " .. art.size, px + 6, py + preview_h + (compact and 19 or 26), pw - 12, 12, INK)
  local frames_y = py + preview_h + (compact and 37 or 46)
  local fw = (pw - 24 - gap * 2) / 3
  for i, option in ipairs(Originals.frames) do
    local fx = px + 12 + (i - 1) * (fw + gap)
    local on = option.id == frame.id
    UI.round(s, root, fx, frames_y, fw, frame_h, 8, on and 0xfff0f4 or CREAM, on and PINK or REST, on and 3 or 1)
    local ph2 = frame_h - 34
    sprite(s, root, "handoff", "frame-" .. option.id, fx + fw / 2 - ph2 * 0.39, frames_y + 4, ph2 * 0.78, ph2)
    fit(s, root, compact and option.label:match("^%S+") or option.label, fx + 3, frames_y + frame_h - 30, fw - 6, compact and 11 or 12)
    if option.price == 0 then
      label(s, root, "Included", fx + 3, frames_y + frame_h - 15, fw - 6, 11, 0x2f5d46)
    else
      local num = "+" .. option.price
      local nw = UI.text_width(num, 11)
      local gx = fx + (fw - nw - 13) / 2
      stamp(s, root, gx, frames_y + frame_h - 17, 13)
      UI.label(s, root, num, gx + 15, frames_y + frame_h - 15, nw + 4, 11, { color = PLUM })
    end
    if on then sprite(s, root, "handoff", "check", fx + fw - 15, frames_y - 7, 22, 22) end
    if not saved then add(self, fx, frames_y, fw, frame_h, function() actions.frame(i) end) end
    points.frames[i] = { x = fx + fw / 2, y = frames_y + frame_h / 2 }
  end
  local short = self.balance ~= nil and math.max(0, price - self.balance)
  local text = saved and "Owned" or self.waiting and "Buying…" or not self.member and "Sign in to buy" or "Buy painting"
  local affordable = self.member and short == 0 and not self.waiting and not self.loading and not saved
  local bx, by, bw = px + pw / 2, py + ph - 51, pw / 2 - 9
  button(self, s, root, text, bx, by, bw, 44,
    affordable and function() actions.buy(itemId, price) end or nil, true)
  if not saved then
    local sw = stamp(s, root, px + 12, by + 2, 22)
    UI.label(s, root, tostring(price), px + 12 + sw + 6, by + 2, pw / 2 - 40, 22, { color = INK })
  end
  local status = self.status or (saved and "Find it in Wall decor.") or (short and short > 0 and (short .. " more needed"))
  if status then label(s, root, status, px + 8, by + (saved and 8 or 27), pw / 2 - 15, 12) end
  points.buy = { x = bx + bw / 2, y = by + 22 }
  points.item = itemId
  points.owned = saved ~= nil
  return points
end

function M.draw(self, s, root, actions)
  local width, height = s.css_w, s.css_h
  local w, h = math.min(1110, width - 16), math.min(660, height - 16)
  local x, y = (width - w) / 2, (height - h) / 2
  local compact = h < 360
  gui.set_alpha(UI.box(s, root, 0, 0, width, height, 0x251611), 0.58)
  Dobo.panel(s, root, "box_cream", x, y, w, h)
  if not compact or self.shop_page == "start" then
    sprite(s, root, "handoff", "ochre", x + 12, y + 9, 43, 43)
  end
  UI.label(s, root, "Ochre’s Art Store", x + 60, y + 18, w - 162, width < 425 and 17 or 23, { color = PLUM })
  sprite(s, root, "handoff", "close", x + w - 50, y + 8, 40, 42)
  add(self, x + w - 52, y + 7, 44, 44, actions.close)
  if self.balance then
    local tag = math.min(87, w * 0.24)
    UI.round(s, root, x + w - 55 - tag, y + 13, tag, 30, 9, WHITE, REST, 1)
    local text = tostring(self.balance)
    local tx = x + w - 55 - tag + (tag - 17.5 - 6 - UI.text_width(text, 15)) / 2
    stamp(s, root, tx, y + 18, 20)
    UI.label(s, root, text, tx + 23.5, y + 19, tag, 15, { color = INK })
  end
  if self.shop_page == "start" then
    return start(self, s, root, x + 12, y + 60, w - 24, h - 72, actions)
  end
  local back_x, back_y = x + 12, compact and y + 6 or y + 55
  Dobo.disc(s, root, "round", "cream", back_x + 22, back_y + 22, 44)
  sprite(s, root, "handoff", "back", back_x + 16, back_y + 11, 12, 20)
  add(self, back_x, back_y, 44, 44, actions.back)
  local top = compact and 56 or 106
  if not compact then
    local hint = "Ochre: There is only one of each. Pick a painting, then a frame!"
    local tw = UI.text_width("Paintings", 21)
    UI.label(s, root, "Paintings", x + 65, y + 62, tw + 6, 21, { color = PLUM })
    local hx = x + 65 + tw + 14
    if UI.text_width(hint, 14) <= x + w - 12 - hx then
      UI.label(s, root, hint, hx, y + 67, w - (hx - x), 14, { color = INK })
    else
      top = 120
      UI.label(s, root, hint, x + 65, y + 88, w - 77, 11, { color = INK, wrap = true })
    end
  end
  return originals(self, s, root, x + 12, y + top, w - 24, h - top - 12, actions)
end

return M
