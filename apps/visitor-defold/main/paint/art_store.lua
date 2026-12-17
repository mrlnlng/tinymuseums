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

local function start(self, s, root, x, y, w, h, actions)
  label(s, root, "Hi, friend! Do you want to make paintings, or buy one?", x, y, w, 17)
  local narrow = w < 470
  local gap = 12
  local card_w = narrow and w or (w - gap) / 2
  local available = h - 50
  local card_h = math.min(350, narrow and (available - gap) / 2 or available)
  local art_h = math.max(30, card_h - (card_h >= 140 and 88 or 50))
  local paint_y = y + 44
  local art_x, art_y = narrow and x or x + card_w + gap, narrow and paint_y + card_h + gap or paint_y
  local function card(cx, cy, title, detail, action, wine)
    UI.round(s, root, cx, cy, card_w, card_h, 13, WHITE, REST, 2)
    UI.round(s, root, cx + 8, cy + 8, card_w - 16, art_h, 8, wine and 0x741633 or 0xead6b8)
    label(s, root, title, cx + 6, cy + art_h + 13, card_w - 12, 20)
    if card_h >= 140 then
      label(s, root, detail, cx + 14, cy + art_h + 41, card_w - 28, 15, 0x4a2c22)
    end
    add(self, cx, cy, card_w, card_h, action)
  end
  card(x, paint_y, "Paint your own", "Get easels, canvases, and paints.", actions.supplies, true)
  card(art_x, art_y, "Buy a painting", "Pick a painting by Marlene for your room.", actions.originals, false)
  local wood = Originals.frames[1]
  local eh = art_h * 0.89
  sprite(s, root, "handoff", "easel", x + card_w * 0.25 - eh * 0.36, paint_y + 8 + art_h * 0.05, eh * 0.72, eh)
  framed(s, root, Originals.paintings[1], wood, x + card_w * 0.25 - eh * 0.26, paint_y + 8 + art_h * 0.31, eh * 0.52, eh * 0.38)
  local ph = art_h * 0.57
  sprite(s, root, "handoff", "palette", x + card_w * 0.67 - ph * 0.5, paint_y + 8 + art_h * 0.25, ph, ph)
  local image_w = (card_w - 32) / 3
  for i = 1, 3 do
    framed(s, root, Originals.paintings[i], wood, art_x + 16 + (i - 1) * image_w, art_y + 12, image_w - 4, art_h - 8)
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
    framed(s, root, painting, owned or Originals.frames[1], cx + 6, cy + 4, cw - 12, math.max(18, ch - 54))
    label(s, root, painting.title, cx + 5, cy + ch - 46, cw - 10, compact and 12 or 14)
    label(s, root, owned and "Owned" or tostring(Catalog.price_of("prop:" .. framed_id(painting, Originals.frames[1]))) .. " stamps",
      cx + 4, cy + ch - 20, cw - 8, 12, owned and 0x2f5d46 or PLUM)
    add(self, cx, cy, cw, ch, function() actions.select(i) end)
    points.paintings[i] = { x = cx + cw / 2, y = cy + ch / 2 }
  end
  local px, py = narrow and x or x + grid_w + gap, narrow and y + 2 * ch + 2 * gap or y
  local pw, ph = narrow and w or w - grid_w - gap, narrow and h - (py - y) or h
  UI.round(s, root, px, py, pw, ph, 14, WHITE, REST, 2)
  local controls_h = compact and 144 or 175
  local preview_h = math.max(26, ph - controls_h)
  framed(s, root, art, frame, px + 12, py + 5, pw - 24, preview_h - 6)
  label(s, root, art.title, px + 6, py + preview_h + 2, pw - 12, compact and 13 or 19)
  label(s, root, "By Marlene · " .. art.size, px + 6, py + preview_h + (compact and 19 or 26), pw - 12, 12, 0x4a2c22)
  local frames_y = py + preview_h + (compact and 39 or 48)
  local fw = (pw - 24 - gap * 2) / 3
  for i, option in ipairs(Originals.frames) do
    local fx = px + 12 + (i - 1) * (fw + gap)
    local on = option.id == frame.id
    UI.round(s, root, fx, frames_y, fw, 44, 8, on and 0xfff0f4 or CREAM, on and PINK or REST, on and 3 or 1)
    label(s, root, option.label, fx + 3, frames_y + 4, fw - 6, compact and 11 or 12)
    label(s, root, option.price == 0 and "Included" or "+" .. option.price, fx + 3, frames_y + 24, fw - 6, 11)
    if not saved then add(self, fx, frames_y, fw, 44, function() actions.frame(i) end) end
    points.frames[i] = { x = fx + fw / 2, y = frames_y + 22 }
  end
  local short = self.balance ~= nil and math.max(0, price - self.balance)
  local text = saved and "Owned" or self.waiting and "Buying…" or not self.member and "Sign in to buy" or "Take it home"
  local affordable = self.member and short == 0 and not self.waiting and not self.loading and not saved
  local bx, by, bw = px + pw / 2, py + ph - 51, pw / 2 - 9
  button(self, s, root, text, bx, by, bw, 44,
    affordable and function() actions.buy(itemId, price) end or nil, true)
  label(s, root, saved and "" or (price .. " stamps"), px + 8, by + 4, pw / 2 - 15, 15)
  local status = self.status or (saved and "Find it in Wall decor.") or (short and short > 0 and (short .. " more needed"))
  if status then label(s, root, status, px + 8, by + (saved and 8 or 23), pw / 2 - 15, 12) end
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
    label(s, root, tostring(self.balance) .. " stamps", x + w - 55 - tag, y + 17, tag, 13)
  end
  if self.shop_page == "start" then
    return start(self, s, root, x + 12, y + 60, w - 24, h - 72, actions)
  end
  local back_x, back_y = x + 12, compact and y + 6 or y + 55
  Dobo.disc(s, root, "round", "cream", back_x + 22, back_y + 22, 44)
  sprite(s, root, "handoff", "back", back_x + 16, back_y + 11, 12, 20)
  add(self, back_x, back_y, 44, 44, actions.back)
  if not compact then UI.label(s, root, "Pick a painting, then a frame.", x + 65, y + 64, w - 76, 16) end
  local top = compact and 56 or 106
  return originals(self, s, root, x + 12, y + top, w - 24, h - top - 12, actions)
end

return M
