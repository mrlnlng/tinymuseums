local UI = require "main.paint.ui"
local F = require "main.paint.store_frame"
local PaintsStore = require "main.paint.paints_store"
local Catalog = require "lua.catalog"
local Originals = require "lua.paint_originals"

local M = {}
local CREAM, WHITE, PINK, PLUM, REST, INK = F.CREAM, F.WHITE, F.PINK, F.PLUM, F.REST, F.INK
local sprite, add, label = F.sprite, F.add, F.center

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

-- One centred line that shrinks (down to 9 px) instead of wrapping under whatever sits below it.
local function fit(s, root, text, x, y, w, size, color)
  while size > 9 and UI.text_width(text, size) > w do size = size - 1 end
  UI.label(s, root, text, x, y, w, size, { center = true, color = color or PLUM })
end

local function owned_frame(self, art)
  for _, frame in ipairs(Originals.frames) do
    if self.owned["prop:" .. framed_id(art, frame)] then return frame end
  end
end

-- The two pictures of the start page are drawn in the mock's 448 x 196 box, scaled to fit and centred in w x h.
local function scene(s, root, x, y, w, h, wall, floor, floor_h, rim)
  local k = math.min(w / 448, h / 196)
  local r, b = 18 * k, 3 * math.max(0.6, k)
  UI.round(s, root, x, y, w, h, r, REST)
  UI.round(s, root, x + b, y + b, w - 2 * b, h - 2 * b, r - b, floor)
  local fy = y + h - floor_h * k
  UI.round(s, root, x + b, y + b, w - 2 * b, fy - y - b, r - b, wall)
  UI.box(s, root, x + b, fy - r, w - 2 * b, r, wall)
  UI.box(s, root, x + b, fy, w - 2 * b, 4 * k, rim)
  return k, x + (w - 448 * k) / 2, y + h
end

local function paint_scene(s, root, x, y, w, h)
  local k, left, floor = scene(s, root, x, y, w, h, 0x741633, INK, 24, 0x6e4636)
  local ex, ey = left + 34 * k, floor - 177 * k
  sprite(s, root, "handoff", "easel", ex, ey, 118 * k, 165 * k)
  UI.box(s, root, ex + 18 * k, ey + 43 * k, 82 * k, 86 * k, F.OUTLINE)
  sprite(s, root, "artstore", "start_hills", ex + 21 * k, ey + 46 * k, 76 * k, 80 * k)
  for i, rgb in ipairs({ { 91, 163, 224 }, { 240, 138, 171 }, { 246, 210, 31 } }) do
    PaintsStore.tube(s, root, left + (249 + (i - 1) * 37) * k, floor - 86 * k, 62 * k, 0, rgb)
  end
  UI.spin(sprite(s, root, "handoff", "palette", left + 368 * k, floor - 85 * k, 58 * k, 58 * k), 8)
  -- The bubble hangs on a turned node, so everything in it is placed from its middle.
  local fs = 26 * k
  local bw, bh = UI.text_width("Be the artist!", fs) + 48 * k, 48 * k
  local box = UI.box(s, root, left + 200 * k + bw / 2, y + 30 * k + bh / 2, 0, 0, 0xffffff)
  gui.set_alpha(box, 0)
  UI.spin(box, 4)
  local rel = setmetatable({ left = 0, top = 0 }, { __index = s })
  gui.set_alpha(UI.round(rel, box, -bw / 2, -bh / 2 + 4 * k, bw, bh, bh / 2, 0x000000), 0.25)
  UI.round(rel, box, -bw / 2, -bh / 2, bw, bh, bh / 2, WHITE, F.OUTLINE, 4 * k)
  UI.label(rel, box, "Be the artist!", -bw / 2, -fs / 2 - 2 * k, bw, fs, { center = true, color = PINK })
end

local function buy_scene(s, root, x, y, w, h)
  local k, left, floor = scene(s, root, x, y, w, h, 0xf7e8cf, 0xa85d44, 36, 0xa9714b)
  local tile, b = 30 * k, 3 * k
  local tx, stop = x + 12 * k, x + w - 12 * k
  while tx < stop do
    local tw = math.min(tile, stop - tx)
    sprite(s, root, "handoff", "wood-panels", tx, floor - tile - b, tw, tile)
    tx = tx + tile
  end
  local top = y + math.max(12 * k, (h - 36 * k - 117 * k) / 2)
  for _, p in ipairs({ { 4, 3, 51, 80, 108 }, { 1, 1, 153, 150, 117 }, { 2, 2, 325, 72, 94 } }) do
    framed(s, root, Originals.paintings[p[1]], Originals.frames[p[2]], left + p[3] * k, top, p[4] * k, p[5] * k)
  end
end

local function tag(s, root, text, x, y, size)
  local w = UI.text_width(text, size) + 24
  UI.round(s, root, x, y, w, size + 15, (size + 15) / 2, CREAM, REST, 2)
  UI.label(s, root, text, x + 12, y + 5, w, size, { color = INK })
  return w
end

local function start(self, s, root, x, y, w, h, big, actions)
  local line = "Hi, friend! Do you want to make paintings, or buy one?"
  local lsize = math.min(big and 19 or 16, (w - 40) / UI.text_width(line, 16) * 16)
  local pw, ph = UI.text_width(line, lsize) + (big and 50 or 36), big and 50 or 34
  local narrow = w < 470 and h > w * 0.8
  local gap, under = big and 32 or 14, big and 22 or 10
  local card_w = narrow and w or math.min(500, (w - gap) / 2)
  local available = h - ph - under
  local card_h = math.min(big and 430 or 350, narrow and (available - gap) / 2 or available - 7)
  local tags = card_h >= 200
  if not narrow then y = y + math.max(0, (available - card_h - 7) / 2) end
  UI.round(s, root, x + (w - pw) / 2, y, pw, ph, math.min(18, ph / 2), WHITE, REST, big and 3 or 2)
  UI.label(s, root, line, x + (w - pw) / 2, y + (ph - lsize) / 2 - 2, pw, lsize, { center = true, color = INK })
  local pad = big and 22 or 9
  local art_h = math.max(30, card_h - (big and 234 or tags and 130 or card_h >= 140 and 88 or 50))
  if tags then art_h = math.min(art_h, (card_w - 2 * pad) * 196 / 448) end
  local paint_x, paint_y = x + (narrow and 0 or (w - 2 * card_w - gap) / 2), y + ph + under
  local art_x, art_y = narrow and x or paint_x + card_w + gap, narrow and paint_y + card_h + gap or paint_y
  local title, detail, chip = big and 28 or 20, big and 17 or 13, big and 15 or 12
  local function card(cx, cy, name, words, action)
    local lip = big and 7 or 4
    UI.round(s, root, cx, cy + lip, card_w, card_h, big and 26 or 18, F.LIP)
    UI.round(s, root, cx, cy, card_w, card_h, big and 26 or 18, WHITE, F.LIP, big and 4 or 3)
    local ty = cy + pad + art_h + (big and 14 or 6)
    fit(s, root, name, cx + 6, ty, card_w - 12, title)
    if card_h >= 140 then
      local tw = math.min(card_w - 28, 420)
      label(s, root, words, cx + (card_w - tw) / 2, ty + title * 1.3 + (big and 8 or 0), tw, detail, INK)
    end
    add(self, cx, cy, card_w, card_h + lip, action)
  end
  card(paint_x, paint_y, "Paint your own", "Get canvases and paints. Then make your own paintings!", actions.supplies)
  card(art_x, art_y, "Buy a painting", "Pick a painting by Marlene. Hang it in your room!", actions.originals)
  paint_scene(s, root, paint_x + pad, paint_y + pad, card_w - 2 * pad, art_h)
  buy_scene(s, root, art_x + pad, art_y + pad, card_w - 2 * pad, art_h)
  if tags then
    local down = card_h - chip - (big and 38 or 27)
    local c1, c2 = UI.text_width("Pick canvases", chip) + 24, UI.text_width("Pick your paints", chip) + 24
    local tx = paint_x + (card_w - c1 - c2 - 26) / 2
    tag(s, root, "Pick canvases", tx, paint_y + down, chip)
    sprite(s, root, "handoff", "chevron", tx + c1 + 8, paint_y + down + (chip + 15 - 17) / 2, 10, 17)
    tag(s, root, "Pick your paints", tx + c1 + 26, paint_y + down, chip)
    local ow = UI.text_width("Only one of each", chip) + 24
    tag(s, root, "Only one of each", art_x + (card_w - ow) / 2, art_y + down, chip)
  end
  return { supplies = { x = paint_x + card_w / 2, y = paint_y + card_h / 2 },
    originals = { x = art_x + card_w / 2, y = art_y + card_h / 2 } }
end

local function originals(self, s, root, x, y, w, h, big, actions)
  local art = Originals.paintings[self.painting_index]
  local saved = owned_frame(self, art)
  local frame = saved or Originals.frames[self.frame_index]
  local itemId = "prop:" .. framed_id(art, frame)
  local price = Catalog.price_of(itemId)
  local narrow, compact = w < 540 and h >= 340, h < 340
  local gap = big and 14 or 10
  local grid_w = big and 434 or narrow and w or w * 0.43
  local cw = (grid_w - gap) / 2
  local ch = narrow and math.min(138, math.max(76, (h - 315) / 2))
    or math.min(big and 226 or 194, (h - gap) / 2)
  local points = { paintings = {}, frames = {} }
  for i, painting in ipairs(Originals.paintings) do
    local cx, cy = x + (i - 1) % 2 * (cw + gap), y + math.floor((i - 1) / 2) * (ch + gap)
    local selected = i == self.painting_index
    local owned = owned_frame(self, painting)
    F.card(s, root, cx, cy, cw, ch, big and 18 or 14, selected)
    local rows = compact and 38 or big and 82 or 52
    framed(s, root, painting, owned or Originals.frames[1], cx + 8, cy + (big and 14 or 6), cw - 16, math.max(18, ch - rows - (big and 22 or 16)))
    local ty = cy + ch - rows - 6
    fit(s, root, compact and painting.title:match("^[^,]+") or painting.title, cx + 5, compact and ty + 2 or ty, cw - 10, big and 16 or compact and 12 or 13)
    if not compact then label(s, root, "by Marlene", cx + 5, ty + (big and 24 or 16), cw - 10, big and 14 or 12, INK) end
    local th, tsize = big and 26 or 19, big and 14 or 12
    local py = cy + ch - th - (big and 12 or 6)
    if owned then
      local ow = UI.text_width("Owned", tsize) + 24
      UI.round(s, root, cx + (cw - ow) / 2, py, ow, th, th / 2, 0xcfe6d8)
      label(s, root, "Owned", cx + (cw - ow) / 2, py + (th - tsize) / 2 - 2, ow, tsize, 0x2f5d46)
    else
      local price_of = Catalog.price_of("prop:" .. framed_id(painting, Originals.frames[1]))
      local tag_w = (th - 10) * F.STAMP + 27 + UI.text_width(tostring(price_of), tsize)
      F.price(s, root, price_of, cx + (cw - tag_w) / 2, py, th, tsize)
    end
    add(self, cx, cy, cw, ch, function() actions.select(i) end)
    points.paintings[i] = { x = cx + cw / 2, y = cy + ch / 2 }
  end
  local px, py = narrow and x or x + grid_w + (big and 22 or gap), narrow and y + 2 * ch + 2 * gap or y
  local pw, ph = x + w - px, narrow and h - (py - y) or math.min(h, big and 2 * ch + gap or h)
  F.card(s, root, px, py, pw, ph, big and 22 or 16)
  local frame_h = big and 84 or compact and 54 or ph < 330 and 66 or 84
  local by = py + ph - (big and 70 or 53)
  local short = self.balance ~= nil and math.max(0, price - self.balance)
  local status = self.status or (saved and "Find it in Wall decor.") or (short and short > 0 and (short .. " more needed"))
  -- From the button up: the frames, "Pick a frame" (or what went wrong), the words, and the picture in what is left.
  local pick = (big or ph >= 330) and 24 or 0
  local frames_y = by - frame_h - (big and 14 or 9)
  local size = big and 24 or compact and 14 or 19
  local words_y = frames_y - pick - (big and 58 or compact and 34 or 42)
  framed(s, root, art, frame, px + 12, py + (big and 16 or 8), pw - 24, math.max(22, words_y - py - (big and 26 or 12)))
  fit(s, root, art.title, px + 6, words_y, pw - 12, size)
  label(s, root, "by Marlene · " .. art.size, px + 6, words_y + size * 1.25, pw - 12, big and 16 or 12, INK)
  if pick > 0 then label(s, root, status or "Pick a frame", px + 6, frames_y - 23, pw - 12, big and 15 or 13, status and PLUM or INK) end
  local fw = big and 118 or math.min(118, (pw - 24 - gap * 2) / 3)
  local fx0 = px + (pw - 3 * fw - 2 * gap) / 2
  for i, option in ipairs(Originals.frames) do
    local fx = fx0 + (i - 1) * (fw + gap)
    local on = option.id == frame.id
    UI.round(s, root, fx, frames_y, fw, frame_h, 12, on and F.SELECTED or CREAM, on and PINK or REST, on and 3 or 2)
    local ph2 = math.min(42, frame_h - 36)
    sprite(s, root, "handoff", "frame-" .. option.id, fx + fw / 2 - ph2 * 0.39, frames_y + (compact and 3 or 5), ph2 * 0.78, ph2)
    fit(s, root, compact and option.label:match("^%S+") or option.label, fx + 3, frames_y + frame_h - 32, fw - 6, compact and 11 or 12)
    if option.price == 0 then
      label(s, root, "Included", fx + 3, frames_y + frame_h - 18, fw - 6, 11, 0x2f5d46)
    else
      local num = "+" .. option.price
      local nw = UI.text_width(num, 11)
      local gx = fx + (fw - nw - 15) / 2
      F.stamp(s, root, gx, frames_y + frame_h - 19, 13)
      UI.label(s, root, num, gx + 15, frames_y + frame_h - 18, nw + 4, 11, { color = PLUM })
    end
    if on then sprite(s, root, "handoff", "check", fx + fw - 17, frames_y - 9, 26, 25) end
    if not saved then add(self, fx, frames_y, fw, frame_h, function() actions.frame(i) end) end
    points.frames[i] = { x = fx + fw / 2, y = frames_y + frame_h / 2 }
  end
  local text = saved and "Owned" or self.waiting and "Buying…" or not self.member and "Sign in to buy" or "Take it home"
  local affordable = self.member and short == 0 and not self.waiting and not self.loading and not saved
  local tsize, bh = big and 20 or 16, big and 54 or 44
  local bw = UI.text_width(text, tsize) + (big and 58 or 40)
  local vsize = big and 22 or 19
  local total_w = saved and 0 or (vsize + 5) * F.STAMP + 6 + UI.text_width(tostring(price), vsize) + 16
  local bx = px + (pw - bw - total_w) / 2 + total_w
  F.button(self, s, root, text, bx, by, bw, bh, affordable and function() actions.buy(itemId, price) end or nil, "pink", tsize)
  if not saved then
    local sw = F.stamp(s, root, bx - total_w, by + (bh - 4 - vsize - 5) / 2, vsize + 5)
    UI.label(s, root, tostring(price), bx - total_w + sw + 6, by + (bh - 4 - vsize) / 2 - 2, total_w, vsize, { color = INK })
  end
  -- No room above the frames: the status sits beside the button.
  if pick == 0 and status then
    UI.label(s, root, status, px + 10, by + 6, bx - total_w - px - 14, 11, { color = PLUM, wrap = true })
  end
  points.buy = { x = bx + bw / 2, y = by + bh / 2 }
  points.item = itemId
  points.owned = saved ~= nil
  return points
end

function M.draw(self, s, root, actions)
  local first = self.shop_page == "start"
  local f = F.draw(self, s, root, actions.close, function(h) return h < 360 and not first end)
  local x, y, w, h, big = f.x, f.y, f.w, f.h, f.big
  if first then return start(self, s, root, x + 12, f.top + 4, w - 24, h - (f.top - y) - 12, big, actions) end
  F.back(self, s, root, x + 12, f.top, big, actions.back)
  local top = f.top + (big and 74 or f.bare and 50 or 50)
  if not f.bare then
    local hint = "There is only one of each. Pick a painting, then a frame!"
    local size, hsize = big and 26 or 21, big and 18 or 14
    local tx, tw = x + (big and 86 or 65), UI.text_width("Paintings", size)
    local mid = f.top + (big and 27 or 21)
    UI.label(s, root, "Paintings", tx, mid - size / 2 - 3, tw + 6, size, { color = PLUM })
    local hx = tx + tw + (big and 20 or 14)
    if UI.text_width("Ochre: " .. hint, hsize) <= x + w - 12 - hx then
      F.ochre(s, root, hint, hx, mid - hsize / 2 - 2, x + w - hx, hsize)
    else
      top = top + 16
      UI.label(s, root, "Ochre: " .. hint, x + 14, f.top + 48, w - 26, 11, { color = INK, wrap = true })
    end
  end
  return originals(self, s, root, x + 12, top, w - 24, y + h - top - 10, big, actions)
end

return M
