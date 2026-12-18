-- The player card (player-card.ts) for presence.gui_script: tapping another visitor who has a room shows
-- a card over their head with a window onto it (its wallpaper), its hearts and a door; the door is lit
-- when the room is Open and enters it (Session.visit). Asked again each time it opens, since the sign can
-- turn at any moment. A press anywhere else puts it away. Layout from lua/presence_card.lua.
local Card = require "lua.presence_card"
local Net = require "lua.net"
local Session = require "main.session"
local Site = require "main.site"
local Account = require "main.account"

local M = {}

local FONT_PX = 32
local NAME_INK = vmath.vector4(0x4a / 255, 0x2b / 255, 0x1f / 255, 1)
local HEART_FULL = vmath.vector4(0xe0 / 255, 0x45 / 255, 0x7a / 255, 1)
local HEART_EMPTY = vmath.vector4(0xea / 255, 0xd6 / 255, 0xc4 / 255, 1)
local TRACKING = 0.06 -- letter-spacing: 0.06em
local WINDOWS = { ["wallpaper-cream"] = true, ["wallpaper-plaster"] = true, ["wallpaper-peach-stripes"] = true,
  ["wallpaper-pink-stripes"] = true, ["wallpaper-blue-floral"] = true, ["wallpaper-ornate"] = true }

local function probe(line)
  if html5 then html5.run("console.log(" .. string.format("%q", line) .. ")") else print(line) end
end

local function art(anim, parent, slice)
  local n = gui.new_box_node(vmath.vector3(), vmath.vector3(1, 1, 0))
  gui.set_texture(n, "presence")
  gui.play_flipbook(n, anim)
  if slice then gui.set_slice9(n, vmath.vector4(slice, slice, slice, slice)) end
  gui.set_parent(n, parent)
  gui.set_inherit_alpha(n, true)
  return n
end

function M.new()
  local k = { hearts = {} }
  k.root = gui.new_box_node(vmath.vector3(), vmath.vector3(0, 0, 0))
  gui.set_color(k.root, vmath.vector4(1, 1, 1, 1))
  k.body = art("card", k.root, 90)
  k.tail = art("card-tail", k.root)
  k.window = art("window", k.root)
  k.name = gui.new_text_node(vmath.vector3(), "")
  gui.set_font(k.name, "ui")
  gui.set_color(k.name, NAME_INK)
  gui.set_pivot(k.name, gui.PIVOT_NW)
  gui.set_parent(k.name, k.root)
  gui.set_inherit_alpha(k.name, true)
  gui.set_line_break(k.name, true)
  gui.set_tracking(k.name, TRACKING)
  for i = 1, 5 do k.hearts[i] = art("heart", k.root) end
  k.glow = art("door-glow", k.root)
  k.door = art("door-shut", k.root)
  gui.set_enabled(k.root, false)
  local base = Site.base("tiny.api_base")
  k.net = base and Net.new(function(method, url, headers, body, done)
    http.request(url, method, function(_, _, r) done(r.status, r.response, r.headers) end, headers, body)
  end, base)
  return k
end

function M.shown_for(k) return k.pid end

function M.hide(k)
  k.pid, k.home, k.door_state, k.ask = nil, nil, nil, (k.ask or 0) + 1
  gui.set_enabled(k.root, false)
end

-- toggle(pid, name, home): shows the card for this visitor, or hides it when it is theirs already.
function M.toggle(k, pid, name, home, clock)
  if k.pid == pid then return M.hide(k) end
  k.pid, k.home, k.label, k.door_state, k.shown_at = pid, home, name, nil, clock
  k.ask = (k.ask or 0) + 1
  local mine = k.ask
  probe("TM_CARD open " .. name .. " " .. home)
  if not k.net then return end
  k.net:set_member(Account.member and Account.member.id or nil, Account.token)
  k.net:request({ path = "api/rooms/" .. home, done = function(r)
    if mine ~= k.ask then return end
    local ok, body = pcall(json.decode, r.body or "")
    k.door_state = Card.door(r.status, ok and body or nil)
    probe(("TM_CARD door %s %s %d/%d"):format(Card.door_label(k.door_state, name), tostring(k.door_state.wallpaper),
      k.door_state.hearts, k.door_state.max_hearts))
  end })
end

-- visit(pid, name, home): the chat panel's house for a visitor out of view. There is no card to
-- show over them, so ask their door directly and go in when it is open (the card's door rule).
function M.visit(k, pid, name, home)
  probe("TM_CARD ask " .. name .. " " .. home)
  if not k.net then return end
  k.list_ask = (k.list_ask or 0) + 1
  local mine = k.list_ask
  k.net:set_member(Account.member and Account.member.id or nil, Account.token)
  k.net:request({ path = "api/rooms/" .. home, done = function(r)
    if mine ~= k.list_ask then return end
    local ok, body = pcall(json.decode, r.body or "")
    local door = Card.door(r.status, ok and body or nil)
    probe("TM_CARD door " .. Card.door_label(door, name))
    if door.open then
      probe("TM_CARD visit " .. home)
      if Session.visit then Session.visit(home) end
    end
  end })
end

local function name_size(k, label, px)
  local font = gui.get_font_resource(gui.get_font(k.name))
  local s = px / FONT_PX
  local m = resource.get_text_metrics(font, label, { width = Card.NAME_MAX / s, line_break = true, leading = 1, tracking = TRACKING })
  local one = resource.get_text_metrics(font, "AG", { leading = 1 }).height
  local lines = math.max(1, math.floor(m.height / one + 0.5))
  return m.width * s, lines * Card.NAME_LINE, lines, one
end

-- Keeps the card over its visitor (x, head in CSS px from the top left), or hides it when they have gone.
-- left and right bound the visible window in the same units (past 0..390 on a computer).
function M.update(k, dt, visitor, left, right, H, clock)
  if k.net then k.net:update(dt) end
  if not k.pid then return end
  if not visitor then return M.hide(k) end
  local handle = k.label:find("_", 1, true)
  local label = handle and k.label or k.label:upper()
  gui.set_font(k.name, handle and "body" or "ui")
  local nw, nh, lines, one = name_size(k, label, Card.NAME_PX)
  local door = k.door_state
  local L = Card.layout(nw, nh, door, visitor.x - left, visitor.head, right - left)
  local c = L.card
  local cx, cy = c.x + c.w / 2, c.y + c.h / 2
  local function put(n, b) gui.set_position(n, vmath.vector3(b.x + b.w / 2 - cx, cy - b.y - b.h / 2, 0)); gui.set_size(n, vmath.vector3(b.w, b.h, 0)) end
  gui.set_enabled(k.root, true)
  local alpha, scale = Card.pop(clock - k.shown_at)
  gui.set_position(k.root, vmath.vector3(cx + left, H - cy, 0))
  gui.set_scale(k.root, vmath.vector3(scale, scale, 1))
  gui.set_alpha(k.root, alpha)
  -- The body's art carries 12 px of shadow room about it, at 3x.
  gui.set_position(k.body, vmath.vector3(0, 0, 0))
  gui.set_size(k.body, vmath.vector3((c.w + 24) * 3, (c.h + 24) * 3, 0))
  gui.set_scale(k.body, vmath.vector3(1 / 3, 1 / 3, 1))
  gui.set_size(k.tail, vmath.vector3(60, 30, 0))
  gui.set_scale(k.tail, vmath.vector3(1 / 3, 1 / 3, 1))
  gui.set_position(k.tail, vmath.vector3(L.tail, -c.h / 2 - 4, 0))
  local pane = door and (door.open and (WINDOWS[door.wallpaper] and "window-" .. door.wallpaper:gsub("^wallpaper%-", "") or "window") or "window-closed") or "window"
  if pane ~= k.pane then k.pane = pane; gui.play_flipbook(k.window, pane) end
  put(k.window, L.window)
  gui.set_size(k.window, vmath.vector3(150, 174, 0))
  gui.set_scale(k.window, vmath.vector3(1 / 3, 1 / 3, 1))
  local s = Card.NAME_PX / FONT_PX
  gui.set_text(k.name, label)
  gui.set_scale(k.name, vmath.vector3(s, s, 1))
  gui.set_size(k.name, vmath.vector3(Card.NAME_MAX / s, 0, 0))
  gui.set_leading(k.name, Card.NAME_LINE / (one * s))
  -- Text nodes draw from their first line's top; the CSS line box puts a little air above the caps.
  gui.set_position(k.name, vmath.vector3(L.name.x - cx, cy - L.name.y - 0.6, 0))
  for i, n in ipairs(k.hearts) do
    local h = L.hearts[i]
    gui.set_enabled(n, h ~= nil)
    if h then
      gui.set_color(n, h.full and HEART_FULL or HEART_EMPTY)
      gui.set_size(n, vmath.vector3(24, 21, 0))
      gui.set_scale(n, vmath.vector3(1 / 3, 1 / 3, 1))
      gui.set_position(n, vmath.vector3(h.x + Card.HEART_W / 2 - cx, cy - h.y - 7.2, 0))
    end
  end
  local lit = door ~= nil and door.open
  gui.play_flipbook(k.door, lit and "door-open" or "door-shut")
  put(k.door, L.door)
  gui.set_size(k.door, vmath.vector3(162, 162, 0))
  gui.set_scale(k.door, vmath.vector3(1 / 3, 1 / 3, 1))
  -- Checking: the unlit door at 60 %; open: the lit one in its glow.
  gui.set_color(k.door, vmath.vector4(1, 1, 1, door == nil and 0.6 or 1))
  gui.set_enabled(k.glow, lit)
  if lit then
    put(k.glow, L.door)
    gui.set_size(k.glow, vmath.vector3(156, 156, 0))
    gui.set_scale(k.glow, vmath.vector3(1 / 3, 1 / 3, 1))
    gui.set_color(k.glow, vmath.vector4(1, 1, 1, Card.glow(clock)))
  end
  k.layout, k.lines, k.H, k.left = L, lines, H, left
  if lit and k.logged_door ~= k.ask then
    k.logged_door = k.ask
    probe(("TM_CARD lit door at %.1f %.1f"):format(left + L.door.x + L.door.w / 2, L.door.y + L.door.h / 2))
  end
end

-- A press on the card: the lit door visits, anything else on it is just the card's.
function M.press(k, x, y)
  if not k.pid or not gui.is_enabled(k.root) then return false end
  local p = gui.get_position(k.door)
  local root = gui.get_position(k.root)
  local dx, dy = x - (root.x + p.x), y - (root.y + p.y)
  if dx * dx + dy * dy <= 21 * 21 then
    if k.door_state and k.door_state.open then
      probe("TM_CARD visit " .. k.home)
      local home = k.home
      M.hide(k)
      if Session.visit then Session.visit(home) end
    end
    return true
  end
  local c = k.layout.card
  local top = k.H - y
  return x - k.left >= c.x and x - k.left <= c.x + c.w and top >= c.y and top <= c.y + c.h + 10
end

return M
