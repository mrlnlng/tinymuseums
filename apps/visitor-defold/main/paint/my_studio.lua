-- My Studio's drawing: one easel to start a painting on, the ones in progress, the finished ones, and two sheets (a
-- finished painting, buying a canvas). main/paint/easel.gui_script owns the state and passes what each press does.
-- The layout is lua/my_studio.lua's.
local Session = require "main.session"
local Screen = require "lua.screen"
local Plan = require "lua.my_studio"
local State = require "lua.paint_state"
local UI = require "main.paint.ui"

local M = {}
local WHITE, CREAM, PLUM, TITLE, INK, SOFT = 0xfefaf1, 0xfcf1d1, 0x70243a, 0x7a1f3d, 0x4a2c22, 0x7d5a47
local PINK_INK, BACK_SHEET = 0x5e1530, 0xf3e6d2
local CANVAS = "gallery2"

-- A phone held sideways gets its real css px, not the shrunk desktop stage: small hands need the size. A big desktop
-- window draws it larger instead of leaving most of the screen empty.
function M.screen()
  local s = Screen.ui_live()
  if s.sideways then return Screen.boosted(s, s.page_dpr / s.dpr) end
  local grow = math.min(1.6, s.css_w / 1130, s.css_h / 760)
  if grow > 1 then return Screen.boosted(s, grow) end
  return s
end

local function sprite(s, root, texture, name, x, y, w, h)
  local n = UI.box(s, root, x, y, w, h, 0xffffff)
  gui.set_texture(n, texture)
  gui.play_flipbook(n, name)
  return n
end

-- A stretched panel or button whose corners keep their shape. border: the corner's css px.
local NINE = { ms_panel = 48, ms_pink = 46, ms_gray = 46, ms_cream = 70 }
local function nine(s, root, name, x, y, w, h, border)
  local n = sprite(s, root, "mystudio", name, x, y, w, h)
  local slice = NINE[name]
  local k = border / slice
  gui.set_slice9(n, vmath.vector4(slice, slice, slice, slice))
  gui.set_size(n, vmath.vector3(w / k, h / k, 0))
  gui.set_scale(n, vmath.vector3(k * s.css, k * s.css, 1))
  return n
end

local function text_height(value, size, w)
  local font = gui.get_font_resource(hash("body"))
  return resource.get_text_metrics(font, value, { width = w * 32 / size, line_break = true }).height * size / 32
end

local function label(s, root, value, x, y, w, size, color, center, wrap)
  return UI.label(s, root, value, x, y, w, size, { color = color, center = center, wrap = wrap })
end

local function fitted(s, root, value, x, y, w, size, color)
  local text, at = Plan.fit(value, size, w, UI.text_width)
  label(s, root, text, x, y + (size - at) / 2, w, at, color, true)
end

local ICONS = {
  plus = { "mystudio", "ms_plus", 1 }, shop = { "handoff", "shop", 144 / 135 }, stamp = { "handoff", "stamp", 168 / 192 },
  house = { "doboicons", "i_home", 116 / 111 },
}
local function icon(s, root, name, x, cy, h)
  local i = ICONS[name]
  return sprite(s, root, i[1], i[2], x, cy - h / 2, h * i[3], h)
end

-- Words and pictures in one centred line. parts: strings, or { icon, height }.
local function row(s, root, parts, cx, cy, size, color, gap)
  gap = gap or 8
  local total = -gap
  for _, p in ipairs(parts) do
    total = total + gap + (type(p) == "string" and UI.text_width(p, size) or p[2] * ICONS[p[1]][3])
  end
  local x = cx - total / 2
  for _, p in ipairs(parts) do
    if type(p) == "string" then
      local tw = UI.text_width(p, size)
      label(s, root, p, x, cy - size / 2 - 2, tw + 4, size, color)
      x = x + tw + gap
    else
      icon(s, root, p[1], x, cy, p[2])
      x = x + p[2] * ICONS[p[1]][3] + gap
    end
  end
end

local function press(self, b)
  self.buttons[#self.buttons + 1] = b
  return b
end

local function button(self, root, kind, parts, x, y, w, h, size, action)
  local s = self.screen
  local n = nine(s, root, action and kind or "ms_gray", x, y, w, h, 18)
  row(s, root, parts, x + w / 2, y + (h - 6) / 2, size, not action and SOFT or kind == "ms_pink" and PINK_INK or TITLE)
  if action then
    local text = {}
    for _, p in ipairs(parts) do if type(p) == "string" then text[#text + 1] = p end end
    press(self, { node = n, label = table.concat(text, " "), x = x, y = y, w = w, h = h, action = action })
  end
  return n
end

local function close_x(self, root, r, action)
  local n = sprite(self.screen, root, "handoff", "close", r.x, r.y, r.w, r.h)
  press(self, { node = n, label = "Close", x = r.x, y = r.y, w = r.w, h = r.h, action = action })
end

-- The picture, or bare canvas until it is here. big: the full-size one, with the small one standing in.
local function picture(self, root, x, y, w, h, p, finished, big)
  local n = UI.box(self.screen, root, x, y, w, h, 0xffffff)
  local version = p.strokeCount or 0
  local name = big and self.big:texture(p.id, version, finished) or self.thumbs:texture(p.id, version, finished)
  if name then gui.set_texture(n, name) else gui.set_color(n, UI.rgb(WHITE)) end
  return n
end

local function bordered(s, root, x, y, w, h, bw, fill)
  UI.round(s, root, x, y, w, h, 4, fill or 0xffffff, PLUM, bw)
end

-- The wooden frame is painted upright; it hangs turned.
local function framed(self, root, x, y, w, h, p, big)
  local s = self.screen
  UI.box(s, root, x + w * 0.05, y + h * 0.08, w * 0.9, h * 0.84, 0xffffff)
  picture(self, root, x + w * 0.066, y + h * 0.10, w * 0.868, h * 0.802, p, true, big)
  local n = sprite(s, root, "handoff", "wood-frame", x + (w - h) / 2, y + (h - w) / 2, h, w)
  return UI.spin(n, -90)
end

local function title_of(p) return type(p.title) == "string" and p.title ~= "" and p.title or "My painting" end

local function stock(self)
  local ids = {}
  for _, id in ipairs(State.ORDER) do ids[#ids + 1] = id end
  local old = {}
  for id, c in pairs(State.CANVASES) do if c.legacy then old[#old + 1] = id end end
  table.sort(old)
  for _, id in ipairs(old) do ids[#ids + 1] = id end
  return Plan.blanks((self.state.view or {}).canvases, ids)
end

local function new_painting(self, root, at, dy, actions)
  local s, r = self.screen, at.new
  local y = r.y + dy
  nine(s, root, "ms_panel", r.x, y, r.w, r.h, Plan.PAD)
  local ex, ey = r.x + Plan.PAD, y + Plan.PAD
  sprite(s, root, "handoff", "easel", ex, ey, Plan.EASEL_W, Plan.EASEL_H)
  local n, id = stock(self)
  if n > 0 then bordered(s, root, ex + 2, ey + 30, 100, 80, 3) end
  local x = ex + Plan.EASEL_W + 16
  local w = r.x + r.w - Plan.PAD - x
  local words = n > 0 and ("You have %d blank %s"):format(n, n == 1 and "canvas" or "canvases")
    or self.practice and "Sign up to get more canvases" or "You need a blank canvas to paint on"
  local th = text_height(words, 16, w)
  local bh = 64
  local ty = y + (r.h - (24 + 8 + th + 10 + bh)) / 2
  label(s, root, "New painting", x, ty, w, 21, TITLE)
  label(s, root, words, x, ty + 32, w, 16, INK, false, true)
  local by, bw = ty + 42 + th, math.min(w, 260)
  local clip = at.clip_rect
  local function add(kind, parts, size, action)
    local count = #self.buttons
    button(self, root, kind, parts, x, by, bw, bh, size, action)
    local b = self.buttons[count + 1]
    if b then b.clip, b.content_y = clip, by - dy end
  end
  if n > 0 then
    add("ms_pink", { { "plus", 30 }, self.loading and "Opening…" or "Start" }, 20, function() actions.start(id) end)
  elseif self.practice then add("ms_pink", { "Sign up" }, 20, actions.sign_up)
  else add("ms_pink", { { "shop", 27 }, "Get a canvas" }, 18, actions.buy_sheet) end
  if Session.hooks and html5 then
    self.probe[n > 0 and "start" or "get"] = { x = x + bw / 2, y = by + bh / 2 }
    if n > 0 then html5.run(("window.__tmPaintCreate={x:%f,y:%f}"):format(x + bw / 2, by + bh / 2)) end
  end
end

-- A titled panel of paintings. Only the rows on the screen are drawn (a hidden picture is never fetched), but every
-- one can be reached with the Tab key.
local function gallery(self, root, at, part, dy, heading, list, draw_cell, action)
  local s = self.screen
  nine(s, root, "ms_panel", part.x, part.y + dy, part.w, part.h, Plan.PAD)
  label(s, root, heading, part.x + Plan.PAD, part.y + dy + Plan.PAD + 2, part.w - 2 * Plan.PAD, 20, TITLE)
  local clip = at.clip_rect
  for i, c in ipairs(part.cells) do
    local p, y = list[i], c.y + dy
    local node
    if y + c.h + 12 > clip.y and y - 12 < clip.y + clip.h then
      node = draw_cell(p, c.px, y, c.pw, c.ph)
      fitted(s, root, title_of(p), c.x, y + c.ph + 5, c.w, 14, TITLE)
    end
    press(self, { node = node, label = title_of(p), x = c.x, y = y, w = c.w, h = c.h, clip = clip, content_y = c.y,
      action = function() action(p) end })
  end
end

local function page(self, width, height, actions)
  local s, root, view = self.screen, self.controls, self.state.view or {}
  local st = self.studio
  local safe = {}
  for _, side in ipairs({ "left", "right", "top", "bottom" }) do safe[side] = Screen.safe_units(s, side) end
  self.safe = safe
  sprite(s, root, "mystudio", "ms_berry", 0, 0, width, height)
  local list = Plan.finished(view)
  local active = view.active or {}
  local status = not (self.loading and not list) and (actions.notice() or self.status) or nil
  local note, note_size = nil, 15
  if list and self.practice then note = "Sign up to keep your finished paintings here!"
  elseif list and #list < 3 then note = "Finish a painting and it lands here!" end
  local pad = Plan.PAD
  local o = { active = #active, finished = list and #list or 0, status = status and list, note = note and 24 or 0 }
  local at = Plan.plan(width, height, safe, o)
  if note then
    local need = text_height(note, note_size, at.finished.w - 2 * pad)
    if need > 24 then o.note = need + 4; at = Plan.plan(width, height, safe, o) end
  end
  st.max = list and at.max_scroll or 0
  st.scroll = math.max(0, math.min(st.max, st.scroll or 0))
  st.view_h = at.clip.h
  sprite(s, root, "handoff", "ribbon", at.ribbon.x, at.ribbon.y, at.ribbon.w, at.ribbon.h)
  local ts = at.short and 19 or 24
  label(s, root, "My Studio", at.ribbon.x, at.ribbon.y + (at.ribbon.h * 0.69 - ts) / 2 - 1, at.ribbon.w, ts, TITLE, true)
  close_x(self, root, at.close, actions.close)
  if not list then
    label(s, root, self.loading and "Loading…" or status or "Something went wrong. Please try again.", at.x, at.clip.y + 20, at.w, 17, CREAM, true, true)
    if not self.loading then
      button(self, root, "ms_cream", { "Try again" }, width / 2 - 85, at.clip.y + 68, 170, 60, 18, actions.retry)
    end
    return
  end

  local clip = UI.box(s, root, at.clip.x, at.clip.y, at.clip.w, at.clip.h, 0xffffff)
  gui.set_clipping_mode(clip, gui.CLIPPING_MODE_STENCIL)
  gui.set_clipping_visible(clip, false)
  local body = gui.new_box_node(-gui.get_position(clip), vmath.vector3())
  gui.set_parent(body, clip)
  at.clip_rect = at.clip
  st.clip = at.clip
  local dy = at.clip.y - st.scroll
  if at.status then label(s, body, status, at.status.x, at.status.y + dy + 2, at.status.w, 15, CREAM, true) end
  new_painting(self, body, at, dy, actions)
  if at.active then
    gallery(self, body, at, at.active, dy, "In progress", active, function(p, x, y, w, h)
      bordered(s, body, x, y, w, h, 3)
      if p.id == self.state.id and self.canvas then
        local n = UI.box(s, body, x + 3, y + 3, w - 6, h - 6, 0xffffff)
        gui.set_texture(n, "art")
        gui.play_flipbook(n, "canvas")
        gui.set_scale(n, vmath.vector3(1, -1, 1))
        return n
      end
      return picture(self, body, x + 3, y + 3, w - 6, h - 6, p, false)
    end, actions.keep_painting)
  end
  gallery(self, body, at, at.finished, dy, "Finished", list, function(p, x, y, w, h)
    local n = framed(self, body, x, y, w, h, p)
    if st.new and st.new[p.id] then sprite(s, body, "mystudio", "ms_new", x + w + 6 - 46, y - 9, 46, 46 * 129 / 217) end
    if p.hung then
      sprite(s, body, "handoff", "round-cream", x + w + 4 - 34, y + h + 6 - 38, 34, 38)
      icon(s, body, "house", x + w + 4 - 27.5, y + h + 6 - 22, 20)
    end
    return n
  end, actions.pick)
  if not self.practice then
    UI.label_right(s, body, #list .. " / " .. Plan.MAX, at.finished.x + at.finished.w - pad, at.finished.y + dy + pad + 4, 16, { color = SOFT })
  end
  if note then
    label(s, body, note, at.finished.x + pad, at.finished.note_y + dy + 1, at.finished.w - 2 * pad, note_size, SOFT, true, true)
  end
  if Session.hooks and html5 and at.active then
    local c = at.active.cells[1]
    html5.run(("window.__tmPaintResume={x:%f,y:%f}"):format(c.x + c.w / 2, c.y + dy + c.h / 2))
  end
end

-- The page goes dark behind a sheet, and a press beside the sheet closes it.
local function sheet(self, width, height, body_h, side_h, close)
  local s = self.screen
  self.buttons = {}
  gui.set_color(UI.box(s, self.controls, 0, 0, width, height, 0xffffff), UI.rgb(0x140408, 0.68))
  local p = Plan.sheet(width, height, self.safe, body_h, side_h)
  nine(s, self.controls, "ms_panel", p.x, p.y, p.w, p.h, Plan.PAD)
  close_x(self, self.controls, p.close, close)
  return p, function()
    press(self, { x = p.x, y = p.y, w = p.w, h = p.h, still = true, action = function() end })
    press(self, { x = 0, y = 0, w = width, h = height, still = true, action = close })
  end
end

local function finished_sheet(self, width, height, p, actions)
  local s, root = self.screen, self.controls
  local hung = p.hung
  local extra = hung and 14 + 50 or 0
  local at, done = sheet(self, width, height, 10 + 204 + 14 + 30 + 14 + 68 + 14 + 64 + extra, 34 + 60 + 8 + 56 + (hung and 8 + 48 or 0), actions.close_sheet)
  local x, y, w = at.x + Plan.PAD, at.y + Plan.PAD, at.w - 2 * Plan.PAD
  local hang = hung and "See it in my room" or "Hang in my room"
  local function go() if hung then actions.see(p) else actions.hang(p) end end
  local function down() actions.take_down(p) end
  if at.side then
    local fh = math.min(at.h - 2 * Plan.PAD, 204)
    local fw = math.min(fh * 236 / 204, w * 0.42)
    fh = fw * 204 / 236
    framed(self, root, x, at.y + (at.h - fh) / 2, fw, fh, p, true)
    local tx = x + fw + 18
    local tw = x + w - tx
    fitted(s, root, title_of(p), tx, y + 3, tw - 26, 22, TITLE)
    button(self, root, "ms_pink", { { "house", 28 }, hang }, tx, y + 34, tw, 60, 18, go)
    button(self, root, "ms_cream", { { "stamp", 24 }, "Sell to Sothebys" }, tx, y + 102, tw, 56, 17, function() actions.sell(p) end)
    if hung then button(self, root, "ms_cream", { self.busy and "Taking it down…" or "Take it down" }, tx, y + 166, tw, 48, 16, down) end
  else
    framed(self, root, at.x + (at.w - 236) / 2, y + 10, 236, 204, p, true)
    y = y + 10 + 204 + 14
    fitted(s, root, title_of(p), x, y, w, 24, TITLE)
    button(self, root, "ms_pink", { { "house", 32 }, hang }, x, y + 44, w, 68, 20, go)
    button(self, root, "ms_cream", { { "stamp", 25 }, "Sell to Sothebys" }, x, y + 126, w, 64, 18, function() actions.sell(p) end)
    if hung then button(self, root, "ms_cream", { self.busy and "Taking it down…" or "Take it down" }, x, y + 204, w, 50, 16, down) end
  end
  done()
end

local function buy_sheet(self, width, height, actions)
  local s, root, st = self.screen, self.controls, self.studio
  local price = State.CANVASES[CANVAS].price
  local most = Plan.affordable(st.balance, price)
  local known, can = st.balance ~= nil, most > 0
  st.qty = math.max(1, math.min(most, st.qty or 1))
  local at, done = sheet(self, width, height, 64 + 14 + 136 + 14 + 28 + 14 + (can and 64 or 0) + 68 + 14 + 20,
    28 + 8 + 50 + 8 + 60 + 10 + 20, actions.close_sheet)
  local x, y, w = at.x + Plan.PAD, at.y + Plan.PAD, at.w - 2 * Plan.PAD
  local words = st.failed or not known and "Counting your stamps…" or can and "You need a blank canvas to paint. Want one?"
    or ("You need %d more stamps for a canvas."):format(price - st.balance)
  local function says(sx, sy, sw)
    sprite(s, root, "handoff", "ochre", sx, sy, 64, 64)
    local size = 17
    while size > 12 and text_height(words, size, sw - 76) > 66 do size = size - 1 end
    label(s, root, words, sx + 76, sy + (64 - text_height(words, size, sw - 76)) / 2 - 2, sw - 76, size, INK, false, true)
  end
  local function canvases(cx, cy, k)
    bordered(s, root, cx + 20 * k, cy, 146 * k, 114 * k, 4, BACK_SHEET)
    bordered(s, root, cx + 2 * k, cy + 16 * k, 146 * k, 114 * k, 4)
  end
  local function stepper(cx, cy)
    local function one(name, bx, on, by)
      local n = sprite(s, root, "mystudio", name, bx, cy, 48, 50)
      if not on then gui.set_color(n, UI.rgb(0xffffff, 0.4)) return end
      press(self, { node = n, label = by > 0 and "One more canvas" or "One less canvas", x = bx - 4, y = cy, w = 56, h = 50,
        action = function() actions.quantity(by) end })
    end
    one("ms_minus", cx - 17 - 16 - 48, st.qty > 1, -1)
    label(s, root, tostring(st.qty), cx - 24, cy + 9, 48, 28, TITLE, true)
    one("ms_plus", cx + 17 + 16, st.qty < most, 1)
  end
  local function buy(bx, by, bw, bh)
    local parts = self.busy and { "Buying…" } or { "Buy for", { "stamp", 25 }, tostring(st.qty * price) }
    button(self, root, "ms_pink", parts, bx, by, bw, bh, 21, can and actions.buy or nil)
  end
  local function balance(cx, cy)
    if known then row(s, root, { "You have", { "stamp", 20 }, tostring(st.balance) }, cx, cy, 16, INK, 6) end
  end
  if at.side then
    local lw = (w - 18) / 2
    says(x, y, lw)
    local k = math.min(1, (at.h - 2 * Plan.PAD - 74) / 136)
    canvases(x + (lw - 168 * k) / 2, y + 74, k)
    local rx, cx = x + lw + 18, x + lw + 18 + lw / 2
    label(s, root, "Blank canvas", rx, y + 1, lw, 22, TITLE, true)
    if can then stepper(cx, y + 36) end
    buy(rx, y + 94, lw, 60)
    balance(cx, y + 174)
  else
    says(x, y, w - 44)
    canvases(at.x + (at.w - 168) / 2, y + 78, 1)
    local cx = at.x + at.w / 2
    label(s, root, "Blank canvas", x, y + 228, w, 24, TITLE, true)
    local by = y + 270
    if can then stepper(cx, by); by = by + 64 end
    buy(x, by, w, 68)
    balance(cx, by + 68 + 14 + 10)
  end
  done()
end

-- actions: close, retry, start(canvas), keep_painting(p), pick(p), buy_sheet, close_sheet, quantity(by), buy, hang(p),
-- see(p), take_down(p), sell(p), sign_up, notice() (the line to show, or nil).
function M.draw(self, width, height, actions)
  local st = self.studio
  self.probe = {}
  st.clip = nil
  page(self, width, height, actions)
  local picked
  if st.sheet == "finished" then
    for _, p in ipairs(Plan.finished(self.state.view) or {}) do if p.id == st.pick then picked = p end end
    if not picked and not self.loading then st.sheet = nil end
  end
  if picked then finished_sheet(self, width, height, picked, actions)
  elseif st.sheet == "buy" then buy_sheet(self, width, height, actions) end
  if Session.hooks and html5 then
    local areas = {}
    for _, b in ipairs(self.buttons) do
      if not b.still then areas[#areas + 1] = { label = b.label or "", x = b.x + b.w / 2, y = b.y + b.h / 2 } end
    end
    html5.run("window.__tmStudio=" .. json.encode({ sheet = st.sheet or "", buttons = areas, scroll = st.scroll, max = st.max,
      w = width, h = height, loading = self.loading == true }))
  end
end

return M
