-- The chat button and its panel (ChatButton.tsx, WalkAlone.tsx; globals.css .chat-*, .walk-alone-*), for
-- presence.gui_script: the button with how many are here, and a panel with the room's recent messages,
-- muting (all chat, or one visitor) and visiting alone. There is no text box: the game has no text input
-- yet, so this side only reads. Layout in CSS pixels as measured from the web at 390x844.
local Here = require "main.presence.here"

local M = {}

local AUDIO = "bootstrap:/audio#audio"
local SAVE = sys.get_save_file("TinyMuseums", "presence")
local FONT_PX = 32
local INK = vmath.vector4(0x6d / 255, 0x40 / 255, 0x2e / 255, 1)
local INK_SOFT = vmath.vector4(154 / 255, 115 / 255, 97 / 255, 1)
local SCRIPT = vmath.vector4(194 / 255, 34 / 255, 82 / 255, 1)
local WALL = vmath.vector4(1, 241 / 255, 210 / 255, 1)
local PLAQUE = vmath.vector4(243 / 255, 221 / 255, 186 / 255, 1)
local SURROUND = vmath.vector4(227 / 255, 210 / 255, 182 / 255, 1)
local CLEAR = vmath.vector4(1, 1, 1, 0)
local BUTTON, RIGHT, BOTTOM = 40, 16, 18 -- .chrome-button at phone size, .chat-dock's offsets
local PANEL_W, HISTORY_MAX = 300, 154
local HISTORY_LIMIT, HISTORY_WINDOW = 20, 30 * 60 -- chat-history.ts, seconds

local function play(c, name) if not c.chat_muted then msg.post(AUDIO, "play", { name = name }) end end

local function art(anim, slice)
  local n = gui.new_box_node(vmath.vector3(), vmath.vector3(1, 1, 0))
  gui.set_texture(n, "presence")
  gui.play_flipbook(n, anim)
  if slice then gui.set_slice9(n, vmath.vector4(slice, slice, slice, slice)) end
  gui.set_scale(n, vmath.vector3(1 / 3, 1 / 3, 1))
  return n
end

local function text(font, px, color, pivot)
  local n = gui.new_text_node(vmath.vector3(), "")
  gui.set_font(n, font)
  gui.set_color(n, color)
  gui.set_scale(n, vmath.vector3(px / FONT_PX, px / FONT_PX, 1))
  gui.set_pivot(n, pivot or gui.PIVOT_W)
  return n
end

local function width(n, s)
  local px = gui.get_scale(n).x
  return resource.get_text_metrics(gui.get_font_resource(gui.get_font(n)), s).width * px
end

-- Wraps n to w CSS px; returns its height at line-height `lh` (px).
local function wrap(n, s, w, lh)
  local px = gui.get_scale(n).x
  local font = gui.get_font_resource(gui.get_font(n))
  gui.set_text(n, s)
  gui.set_line_break(n, true)
  gui.set_size(n, vmath.vector3(w / px, 0, 0))
  local one = resource.get_text_metrics(font, "Ag", { leading = 1 }).height
  local m = resource.get_text_metrics(font, s, { width = w / px, line_break = true, leading = 1 })
  local lines = math.max(1, math.floor(m.height / one + 0.5))
  gui.set_leading(n, lh / (one * px))
  return lines * lh
end

-- A box at (x, top) in CSS px, w x h, its art drawn at 3x.
local function place(c, n, x, top, w, h)
  gui.set_size(n, vmath.vector3(w * 3, h * 3, 0))
  gui.set_position(n, vmath.vector3(x + w / 2, c.H - top - h / 2, 0))
end

local function at(c, n, x, y) gui.set_position(n, vmath.vector3(x, c.H - y, 0)) end

local function inside(n, x, y) return gui.is_enabled(n) and gui.pick_node(n, x, y) end

function M.new()
  local saved = sys.load(SAVE)
  local c = { open = false, chat_muted = saved.chat_muted == true, muted = {}, lines = {}, people = {}, people_pids = {} }
  Here.alone = saved.alone == true
  c.button = art("chat")
  c.count = art("count", 31)
  c.count_text = text("ui", 11, WALL, gui.PIVOT_CENTER)
  c.panel = art("panel", 54)
  c.offline = text("body", 13, INK)
  c.here = text("ui", 13, INK)
  c.mute_all = art("outline", 54)
  c.mute_all_text = text("ui", 12, SCRIPT, gui.PIVOT_CENTER)
  c.empty = text("body", 12, INK_SOFT)
  c.rule = gui.new_box_node(vmath.vector3(), vmath.vector3(1, 1.5, 0))
  gui.set_color(c.rule, PLAQUE)
  c.track = art("track")
  c.knob = art("knob")
  c.alone_text = text("ui", 14, INK)
  gui.set_text(c.alone_text, "Visit alone")
  c.hint = text("body", 12, INK_SOFT, gui.PIVOT_N)
  gui.set_line_break(c.hint, true)
  c.switch = gui.new_box_node(vmath.vector3(), vmath.vector3(1, 1, 0))
  gui.set_color(c.switch, CLEAR)
  c.panel_nodes = { c.panel, c.offline, c.here, c.mute_all, c.mute_all_text, c.empty, c.rule, c.track, c.knob, c.alone_text, c.hint, c.switch }
  return c
end

function M.dispose(c) c.open = false end

local function save(c)
  local saved = sys.load(SAVE)
  saved.chat_muted, saved.alone = c.chat_muted, Here.alone
  sys.save(SAVE, saved)
end

-- The room's messages a visitor may see: the last 20 within half an hour, muted ones left out.
local function shown_history(c)
  local all, now, out = Here.history or {}, socket.gettime(), {}
  for i = math.max(1, #all - HISTORY_LIMIT + 1), #all do
    local m = all[i]
    if now - (m.wall or now) <= HISTORY_WINDOW and (m.pid == "self" or (not c.chat_muted and not c.muted[m.pid])) then
      out[#out + 1] = m
    end
  end
  return out
end

function M.muted(c, pid) return c.chat_muted or c.muted[pid] == true end

local function line_nodes(c, i)
  local l = c.lines[i]
  if not l then
    l = { who = text("ui", 13, INK), text = text("body", 13, INK, gui.PIVOT_NW) }
    gui.set_pivot(l.who, gui.PIVOT_NW)
    c.lines[i] = l
  end
  return l
end

local function person_nodes(c, i)
  local p = c.people[i]
  if not p then
    p = { name = text("body", 13, INK), button = art("outline", 54), label = text("ui", 12, SCRIPT, gui.PIVOT_CENTER) }
    c.people[i] = p
  end
  return p
end

local function hide_from(list, first)
  for i = first, #list do for _, n in pairs(list[i]) do gui.set_enabled(n, false) end end
end

-- The panel, its bottom 12 px over the button; returns nothing, places every node.
local function layout_panel(c, in_room)
  local pw = math.min(PANEL_W, c.W - 32)
  local px = c.W - RIGHT - pw
  local x0, cw = px + 12, pw - 24
  -- First pass measures top-down from 0; nodes are placed once the panel's top is known.
  local rows = {}
  local y = 0
  local function row(f, h) rows[#rows + 1] = { f = f, y = y }; y = y + h end
  for _, n in ipairs(c.panel_nodes) do gui.set_enabled(n, false) end
  gui.set_enabled(c.panel, true)
  gui.set_enabled(c.switch, true)
  for _, n in ipairs({ c.track, c.knob, c.alone_text, c.hint }) do gui.set_enabled(n, true) end
  local history = in_room and shown_history(c) or {}
  if not in_room then
    gui.set_enabled(c.offline, true)
    local s = Here.alone and "You are visiting alone, so nobody can see you or your messages. Switch it off to chat."
      or "Finding the other visitors…"
    gui.set_pivot(c.offline, gui.PIVOT_NW)
    local h = wrap(c.offline, s, cw, 13 * 1.35)
    row(function(top) at(c, c.offline, x0, top) end, h + 10)
    hide_from(c.lines, 1)
    hide_from(c.people, 1)
  else
    for _, n in ipairs({ c.here, c.mute_all, c.mute_all_text }) do gui.set_enabled(n, true) end
    gui.set_text(c.here, (Here.here or 1) .. " here")
    local label = c.chat_muted and "Unmute chat" or "Mute chat"
    gui.set_text(c.mute_all_text, label)
    local mw = width(c.mute_all_text, label) + 23
    gui.set_color(c.mute_all_text, c.chat_muted and INK_SOFT or SCRIPT)
    gui.play_flipbook(c.mute_all, c.chat_muted and "field" or "outline")
    gui.set_color(c.mute_all, c.chat_muted and SURROUND or vmath.vector4(1))
    row(function(top)
      at(c, c.here, x0 + 2, top + 18)
      place(c, c.mute_all, x0 + cw - 2 - mw, top, mw, 36)
      at(c, c.mute_all_text, x0 + cw - 2 - mw / 2, top + 18)
    end, 36 + 8)
    if #history == 0 then
      gui.set_enabled(c.empty, true)
      gui.set_text(c.empty, c.chat_muted and "Chat is muted." or "No messages yet.")
      row(function(top) at(c, c.empty, x0 + 4, top + 7) end, 14 + 8)
      hide_from(c.lines, 1)
    else
      -- Newest at the bottom; older lines beyond the list's 154 px are scrolled out of sight.
      local placed, total = {}, 0
      for i = #history, 1, -1 do
        local m = history[i]
        local l = line_nodes(c, #placed + 1)
        gui.set_text(l.who, m.name)
        gui.set_color(l.who, m.pid == "self" and SCRIPT or INK)
        local ww = width(l.who, m.name .. " ")
        local h = wrap(l.text, m.text, cw - 8 - ww, 13 * 1.3)
        local need = h + (#placed > 0 and 3 or 0)
        if total + need > HISTORY_MAX and #placed > 0 then break end
        total = total + need
        placed[#placed + 1] = { l = l, h = h, ww = ww }
      end
      hide_from(c.lines, #placed + 1)
      local yy = 0
      for i = #placed, 1, -1 do
        local p = placed[i]
        local off = yy
        gui.set_enabled(p.l.who, true)
        gui.set_enabled(p.l.text, true)
        row(function(top)
          at(c, p.l.who, x0 + 4, top + off)
          at(c, p.l.text, x0 + 4 + p.ww, top + off)
        end, 0)
        yy = yy + p.h + 3
      end
      y = y + total + 8
    end
    local people = Here.people or {}
    if #people > 0 then
      gui.set_enabled(c.rule, true)
      row(function(top) place(c, c.rule, x0, top, cw, 1.5); gui.set_size(c.rule, vmath.vector3(cw, 1.5, 0)) end, 1.5 + 8)
      for i, person in ipairs(people) do
        local p = person_nodes(c, i)
        for _, n in pairs(p) do gui.set_enabled(n, true) end
        local muted = c.muted[person.pid] == true
        local label = muted and "Unmute" or "Mute"
        gui.set_text(p.name, person.name)
        gui.set_text(p.label, label)
        gui.set_color(p.label, muted and INK_SOFT or SCRIPT)
        gui.play_flipbook(p.button, muted and "field" or "outline")
        gui.set_color(p.button, muted and SURROUND or vmath.vector4(1))
        local bw = width(p.label, label) + 23
        c.people_pids[i] = person.pid
        row(function(top)
          at(c, p.name, x0 + 4, top + 18)
          place(c, p.button, x0 + cw - bw, top, bw, 36)
          at(c, p.label, x0 + cw - bw / 2, top + 18)
        end, 36 + (i < #people and 2 or 0))
      end
      hide_from(c.people, #people + 1)
    else
      hide_from(c.people, 1)
    end
  end
  -- .walk-alone: the switch (track, then its label) centred, the hint under it.
  y = y + 2
  local lw = width(c.alone_text, "Visit alone")
  local sw = 10 + 38 + 8 + lw + 10
  local hint = Here.alone and "You won't see other visitors, and they won't see you." or "Hide other visitors, and stop showing yourself to them."
  local hh = wrap(c.hint, hint, cw, 14)
  gui.play_flipbook(c.track, Here.alone and "track-on" or "track")
  row(function(top)
    local sx = x0 + (cw - sw) / 2
    place(c, c.switch, sx, top, sw, 44)
    gui.set_size(c.switch, vmath.vector3(sw, 44, 0))
    place(c, c.track, sx + 10, top + 11, 38, 22)
    local kx = Here.alone and sx + 10 + 38 - 4 - 7 or sx + 10 + 4 + 7
    gui.set_size(c.knob, vmath.vector3(72, 72, 0))
    at(c, c.knob, kx, top + 22)
    at(c, c.alone_text, sx + 10 + 38 + 8, top + 22)
    at(c, c.hint, x0 + cw / 2, top + 46)
  end, 44 + 2 + hh + 6)
  local ph = y + 24
  local ptop = c.H - BOTTOM - BUTTON - 12 - ph
  place(c, c.panel, px, ptop, pw, ph)
  for _, r in ipairs(rows) do r.f(ptop + 12 + r.y) end
end

function M.update(c, W, H)
  c.W, c.H = W, H
  local joined = Here.status ~= nil and Here.status ~= "off" and (Here.joined == true)
  local in_room = Here.status == "open"
  c.in_room = in_room
  if not joined then
    if c.open then c.open = false end
    gui.set_enabled(c.button, false)
    gui.set_enabled(c.count, false)
    gui.set_enabled(c.count_text, false)
    for _, n in ipairs(c.panel_nodes) do gui.set_enabled(n, false) end
    hide_from(c.lines, 1)
    hide_from(c.people, 1)
    return
  end
  -- button-pulse: 1 to 1.035 and back every 2.4 s, eased.
  local k = 1 + 0.035 * (0.5 - 0.5 * math.cos(2 * math.pi * (socket.gettime() % 2.4) / 2.4))
  local cx, cy = W - RIGHT - BUTTON / 2, BOTTOM + BUTTON / 2
  gui.set_enabled(c.button, true)
  local canvas = 92 * BUTTON / 56 -- the art's disc is 56 of its 92 px
  gui.set_size(c.button, vmath.vector3(canvas * 3, canvas * 3, 0))
  gui.set_scale(c.button, vmath.vector3(k / 3, k / 3, 1))
  gui.set_position(c.button, vmath.vector3(cx, cy, 0))
  gui.set_enabled(c.count, in_room)
  gui.set_enabled(c.count_text, in_room)
  if in_room then
    local n = tostring(Here.here or 1)
    gui.set_text(c.count_text, n)
    local w = math.max(21, width(c.count_text, n) + 14)
    -- top: -3px; right: -3px of the button, pulsing with it.
    local bx = cx + k * (BUTTON / 2 + 3 - w / 2)
    local by = cy + k * (BUTTON / 2 + 3 - 10.5)
    gui.set_size(c.count, vmath.vector3(w * 3, 21 * 3, 0))
    gui.set_scale(c.count, vmath.vector3(k / 3, k / 3, 1))
    gui.set_position(c.count, vmath.vector3(bx, by, 0))
    gui.set_scale(c.count_text, vmath.vector3(k * 11 / FONT_PX, k * 11 / FONT_PX, 1))
    gui.set_position(c.count_text, vmath.vector3(bx, by, 0))
  end
  if c.open then layout_panel(c, in_room)
  else
    for _, n in ipairs(c.panel_nodes) do gui.set_enabled(n, false) end
    hide_from(c.lines, 1)
    hide_from(c.people, 1)
  end
end

function M.set_open(c, open)
  if c.open == open then return end
  c.open = open
  play(c, open and "open" or "close")
end

-- Presses on the button or the panel are the chat's; a press elsewhere closes the panel and goes on to
-- the room, as the web's pointerdown outside does.
function M.input(c, action_id, action)
  if action_id ~= hash("press") or not gui.is_enabled(c.button) then return false end
  local x, y = action.x, action.y
  local on_button = gui.pick_node(c.button, x, y)
  -- The button's art is wider than its disc: only the disc (and the badge) count.
  if on_button then
    local p = gui.get_position(c.button)
    on_button = (x - p.x) ^ 2 + (y - p.y) ^ 2 <= (BUTTON / 2 + 3) ^ 2
  end
  local on_panel = c.open and gui.pick_node(c.panel, x, y)
  if not on_button and not on_panel then
    if action.pressed and c.open then M.set_open(c, false) end
    return false
  end
  if action.pressed then
    if on_button then M.set_open(c, not c.open)
    elseif inside(c.mute_all, x, y) then
      c.chat_muted = not c.chat_muted
      save(c)
    elseif inside(c.switch, x, y) then
      Here.alone = not Here.alone
      save(c)
    else
      for i, p in ipairs(c.people) do
        local pid = c.people_pids[i]
        if pid and inside(p.button, x, y) then
          c.muted[pid] = not c.muted[pid] or nil
          break
        end
      end
    end
  end
  return true
end

return M
