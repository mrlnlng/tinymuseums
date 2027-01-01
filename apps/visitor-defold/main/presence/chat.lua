-- The room chat behind the one bottom toolbar (web/engine_template.html #tm-toolbar): the room's
-- recent messages, the text box and Send (with the note when a message is turned down), muting (all
-- chat, or one visitor) and visiting alone. On the web the bar owns the input; the old in-scene chat
-- button/panel stay for native builds. Layout in CSS pixels as measured from the web at 390x844
-- (tools/presence-web-ref.mjs).
local Dobo = require "main.ui_kit.dobo"
local Here = require "main.presence.here"
local History = require "main.presence.history"
local ChatRules = require "lua.presence_chat"
local Toolbar = require "lua.toolbar"
local Letters = require "lua.letters"
local TextInput = require "lua.text_input"
local Wire = require "lua.presence_wire"
local Screen = require "lua.screen"
local Session = require "main.session"
local Account = require "main.account"
local Overlays = require "lua.overlays"

local M = {}

local AUDIO, HUD, HOME = "bootstrap:/audio#audio", "bootstrap:/hud#hud", "bootstrap:/home#home"
local TOOLBAR = "bootstrap:/toolbar#toolbar"
local SAVE = sys.get_save_file("TinyMuseums", "presence")
local FONT_PX = 32
local INK = vmath.vector4(0x6d / 255, 0x40 / 255, 0x2e / 255, 1)
local INK_SOFT = vmath.vector4(154 / 255, 115 / 255, 97 / 255, 1)
local SCRIPT = vmath.vector4(194 / 255, 34 / 255, 82 / 255, 1)
local WALL = vmath.vector4(1, 241 / 255, 210 / 255, 1)
local PLAQUE = vmath.vector4(243 / 255, 221 / 255, 186 / 255, 1)
local SURROUND = vmath.vector4(227 / 255, 210 / 255, 182 / 255, 1)
local PLACEHOLDER = vmath.vector4(117 / 255, 117 / 255, 117 / 255, 1) -- the browser's own ::placeholder grey
local CLEAR = vmath.vector4(1, 1, 1, 0)
local PHONE_BUTTON, COMPUTER_BUTTON, RIGHT, BOTTOM = 48, 56, 16, 18 -- globals.css:115/:2163, .chat-dock
local PANEL_W, HISTORY_MAX = 300, 154
local FORM_H, FORM_GAP = 44, 6
local GROUP = "tm-chat"
local FIELDS = { { id = "text", tag = "input", max = Wire.MESSAGE_MAX, label = "Say something to other visitors", autocomplete = "off" } }
local PLACEHOLDER_TEXT = "Say something…"
-- Below this a shrunken visual viewport is a browser bar, not a keyboard (KEYBOARD_MIN_PX).
local STATE_JS = "(function(){var v=window.visualViewport,a=document.activeElement;return (a&&a.id==='tm-chat-text'?'f':'')+"
  .. "(v&&window.innerHeight-v.height>=120?'k':'')})()"

local function probe(line)
  if html5 then html5.run("console.log(" .. Wire.quote(line) .. ")") else print(line) end
end

local function play(c, name) if not c.chat_muted then msg.post(AUDIO, "play", { name = name }) end end

-- Every node is a child of the screen, in CSS px from the visible window's top-left, converted to
-- GUI design units here (c.S.left/top + c.cs). Art nodes are scaled cs/3 so 3x atlas pixels still
-- land on CSS pixels at every window size.
local function art(c, anim, slice)
  local n = gui.new_box_node(vmath.vector3(), vmath.vector3(1, 1, 0))
  gui.set_texture(n, "presence")
  gui.play_flipbook(n, anim)
  if slice then gui.set_slice9(n, vmath.vector4(slice, slice, slice, slice)) end
  gui.set_scale(n, vmath.vector3(c.cs / 3, c.cs / 3, 1))
  c.art_nodes[#c.art_nodes + 1] = n
  return n
end

local function text(c, font, px, color, pivot)
  local n = gui.new_text_node(vmath.vector3(), "")
  gui.set_font(n, font)
  gui.set_color(n, color)
  -- px is a web CSS px; the node scale is GUI design units (the chat's boxes are placed the same way).
  gui.set_scale(n, vmath.vector3(px * c.cs / FONT_PX, px * c.cs / FONT_PX, 1))
  gui.set_pivot(n, pivot or gui.PIVOT_W)
  c.text_nodes[#c.text_nodes + 1] = { node = n, px = px }
  return n
end

local function width(c, n, s)
  local px = gui.get_scale(n).x
  -- CSS px: the font metrics are in font units, scaled into design units, then back to CSS.
  return resource.get_text_metrics(gui.get_font_resource(gui.get_font(n)), s).width * px / c.cs
end

-- Wraps n to w CSS px; returns its height at line-height `lh` (CSS px).
local function wrap(c, n, s, w, lh)
  local px = gui.get_scale(n).x
  local font = gui.get_font_resource(gui.get_font(n))
  gui.set_text(n, s)
  gui.set_line_break(n, true)
  -- The node's own units are font units; a CSS width is w * cs design units.
  local stretch = w * c.cs / px
  gui.set_size(n, vmath.vector3(stretch, 0, 0))
  local one = resource.get_text_metrics(font, "Ag", { leading = 1 }).height
  local m = resource.get_text_metrics(font, s, { width = stretch, line_break = true, leading = 1 })
  local lines = math.max(1, math.floor(m.height / one + 0.5))
  gui.set_leading(n, (lh * c.cs) / (one * px))
  return lines * lh
end

local function X(c, x) return c.S.left + x * c.cs end
local function Y(c, y) return c.S.top - y * c.cs end

-- A box at (x, top) in CSS px, w x h, its art drawn at 3x.
local function place(c, n, x, top, w, h)
  gui.set_size(n, vmath.vector3(w * 3, h * 3, 0))
  gui.set_position(n, vmath.vector3(X(c, x + w / 2), Y(c, top + h / 2), 0))
end

local function cozy(c, n, name, x, y, w, h, strip)
  place(c, n, x, y, w, h)
  Dobo.skin(n, name, w, h, c.cs, strip)
end

local function at(c, n, x, y) gui.set_position(n, vmath.vector3(X(c, x), Y(c, y), 0)) end

local function inside(n, action) return gui.is_enabled(n) and gui.pick_node(n, action.x, action.y) end

-- The button's disc: its art is wider than the round button, so only the disc (and the 3 px ring's
-- edge) counts, as for the press. Used for the web's :hover too.
local function on_button(c, action)
  if not gui.is_enabled(c.button) then return false end
  local gx, gy = Screen.press(action)
  if gx == nil then return false end
  if not gui.pick_node(c.button, action.x, action.y) then return false end
  local p = gui.get_position(c.button)
  local r = (c.button_size / 2 + 3) * c.cs
  return (gx - p.x) ^ 2 + (gy - p.y) ^ 2 <= r ^ 2
end

function M.new()
  local saved = sys.load(SAVE)
  local S = Screen.ui_live()
  local c = { open = false, chat_muted = saved.chat_muted == true, muted = {}, lines = {}, people = {}, people_pids = {},
    value = "", marked = "", S = S, cs = S.css, button_size = Screen.corner_px(S, COMPUTER_BUTTON, PHONE_BUTTON),
    art_nodes = {}, text_nodes = {},
    -- The chat strip's page exchange: the last successful/refused send event id and its note.
    strip_expanded = false, strip_focus = false, strip_ack = 0, strip_note_id = 0,
    strip_page_on = false, strip_button_probe = nil }
  Here.alone = saved.alone == true
  c.button = art(c, "chat")
  c.count = art(c, "count", 31)
  c.count_text = text(c, "ui", 11, WALL, gui.PIVOT_CENTER)
  c.panel = art(c, "panel", 54)
  c.offline = text(c, "body", 13, INK)
  c.here = text(c, "ui", 13, INK)
  c.mute_all = art(c, "outline", 54)
  c.mute_all_text = text(c, "ui", 12, SCRIPT, gui.PIVOT_CENTER)
  c.empty = text(c, "body", 12, INK_SOFT)
  c.field = art(c, "field", 66)
  c.ring = art(c, "ring", 75)
  c.typed = text(c, "body", 16, INK)
  c.placeholder = text(c, "body", 16, PLACEHOLDER)
  gui.set_text(c.placeholder, PLACEHOLDER_TEXT)
  c.caret = gui.new_box_node(vmath.vector3(), vmath.vector3(1.5, 19, 0))
  gui.set_color(c.caret, INK)
  c.send = art(c, "send", 66)
  c.send_text = text(c, "ui", 14, INK, gui.PIVOT_CENTER)
  gui.set_text(c.send_text, "Send")
  c.signin_button = art(c, "outline", 54)
  c.signin_text = text(c, "ui", 14, SCRIPT, gui.PIVOT_CENTER)
  c.signin_nodes = { c.signin_button, c.signin_text }
  c.note = text(c, "body", 12, INK_SOFT, gui.PIVOT_NW)
  c.rule = gui.new_box_node(vmath.vector3(), vmath.vector3(1, 1.5, 0))
  gui.set_color(c.rule, PLAQUE)
  c.track = art(c, "track")
  c.knob = art(c, "knob")
  c.alone_text = text(c, "ui", 14, INK)
  gui.set_text(c.alone_text, "Visit alone")
  c.hint = text(c, "body", 12, INK_SOFT, gui.PIVOT_N)
  gui.set_line_break(c.hint, true)
  c.switch = gui.new_box_node(vmath.vector3(), vmath.vector3(1, 1, 0))
  gui.set_color(c.switch, CLEAR)
  c.form_nodes = { c.field, c.ring, c.typed, c.placeholder, c.caret, c.send, c.send_text }
  c.panel_nodes = { c.panel, c.offline, c.here, c.mute_all, c.mute_all_text, c.empty, c.note, c.rule, c.track, c.knob, c.alone_text,
    c.hint, c.switch, c.signin_button, c.signin_text, c.field, c.ring, c.typed, c.placeholder, c.caret, c.send, c.send_text }
  -- The room turns a message down after it was sent: the panel says why, as the web's reportSay does.
  Here.refused = function(reason)
    play(c, "error")
    c.said_note = ChatRules.NOTES[reason]
    probe("TM_CHAT note " .. tostring(c.said_note))
  end
  return c
end

local function hide_field(c)
  if html5 then
    html5.run(TextInput.hide_js(GROUP, FIELDS))
    html5.run(TextInput.escape_js(GROUP, false))
  elseif c.focus then
    gui.hide_keyboard()
  end
  c.focus, c.field_box = false, nil
end

-- An installed app's keyboard goes away and typing focus drops; the panel stays as it is.
local function blur_native(c)
  if html5 or not c.focus then return end
  c.focus, c.typing = false, false
  gui.hide_keyboard()
end

function M.dispose(c)
  if c.open then M.set_open(c, false, true) end
  c.open = false
  Here.refused = nil
end

local function save(c)
  local saved = sys.load(SAVE)
  saved.chat_muted, saved.alone = c.chat_muted, Here.alone
  sys.save(SAVE, saved)
end

function M.muted(c, pid) return c.chat_muted or c.muted[pid] == true end

-- The HUD settings panel owns the Chat block now. It reaches this one chat instance through
-- Here.strip_chat (the same shared state the toolbar uses), so the mute state stays in one place.
local function chat(c) return c or Here.strip_chat end

function M.chat_muted(c)
  c = chat(c)
  return c ~= nil and c.chat_muted == true
end

function M.person_muted(c, pid)
  c = chat(c)
  return c ~= nil and pid ~= nil and c.muted[pid] == true
end

-- The old page event m: toggle all chat and save it in the presence file.
function M.set_chat_muted(c, on)
  c = chat(c)
  if not c then return false end
  c.chat_muted = on == true
  save(c)
  probe("TM_CHAT mute " .. (c.chat_muted and "on" or "off"))
  return true
end

-- The old page event p: hide one visitor's lines, for this visit.
function M.set_person_muted(c, pid, on)
  c = chat(c)
  if not c or not pid or pid == "" then return false end
  c.muted[pid] = on == true or nil
  probe("TM_CHAT person " .. pid .. (c.muted[pid] and " muted" or " unmuted"))
  return true
end

local function line_nodes(c, i)
  local l = c.lines[i]
  if not l then
    l = { who = text(c, "ui", 13, INK), text = text(c, "body", 13, INK, gui.PIVOT_NW) }
    gui.set_pivot(l.who, gui.PIVOT_NW)
    c.lines[i] = l
  end
  return l
end

local function person_nodes(c, i)
  local p = c.people[i]
  if not p then
    p = { name = text(c, "body", 13, INK), button = art(c, "outline", 54), label = text(c, "ui", 12, SCRIPT, gui.PIVOT_CENTER) }
    c.people[i] = p
  end
  return p
end

local function hide_from(list, first)
  for i = first, #list do for _, n in pairs(list[i]) do gui.set_enabled(n, false) end end
end

-- The tail of `s` that fits `w` px in node n (a long line scrolls left as the input does).
local function tail_fitting(c, n, s, w)
  if width(c, n, s) <= w then return s end
  local i = 1
  while i <= #s do
    i = i + 1
    while i <= #s and s:byte(i) >= 128 and s:byte(i) < 192 do i = i + 1 end
    local rest = s:sub(i)
    if width(c, n, rest) <= w then return rest end
  end
  return ""
end

-- The text box and Send, top `top`, from x0 across cw; the page's own field is moved over the box.
local function layout_form(c, x0, top, cw)
  for _, n in ipairs(c.form_nodes) do gui.set_enabled(n, true) end
  local sw = width(c, c.send_text, "Send") + 28
  local iw = cw - FORM_GAP - sw
  cozy(c, c.field, "box_cream", x0, top, iw, FORM_H)
  place(c, c.ring, x0 - 3, top - 3, iw + 6, FORM_H + 6)
  gui.set_enabled(c.ring, c.focus == true)
  cozy(c, c.send, "btn_rect_pink", x0 + iw + FORM_GAP, top, sw, FORM_H, true)
  at(c, c.send_text, x0 + iw + FORM_GAP + sw / 2, top + FORM_H * 0.43)
  local tx, tw = x0 + 13.5, iw - 27
  local shown = c.value .. c.marked
  gui.set_enabled(c.placeholder, shown == "")
  at(c, c.placeholder, tx, top + FORM_H / 2)
  if html5 then
    -- The page's input draws the typing; its box follows the panel.
    gui.set_enabled(c.typed, false)
    gui.set_enabled(c.caret, false)
    -- GUI design units: lua/text_input converts them through the frame and the canvas offset.
    -- Design-card units, x from the card's left and y down from its top (as sheets/guestboard pass).
    local box = { x = X(c, tx), y = (top + 1.5) * c.cs - c.S.oy / c.S.k, w = tw * c.cs,
      h = (FORM_H - 3) * c.cs, px = 16 * c.cs, line_height = "normal", color = "#6d402e", weight = "400" }
    local sig = ("%.2f %.2f %.2f %.2f %.2f"):format(box.x, box.y, box.w, c.cs, c.H)
    if sig ~= c.field_box or c.want_focus then
      local fx, fy = Screen.gui_to_css(box.x, 844 - box.y, c.S.w, c.S.h, c.S.page_dpr)
      -- Test builds: the field's drawn size in CSS px, for scripts/lab-screen.mjs.
      if Session.hooks then
        probe(("TM_CHAT field_css %.1f %.1f %.1f %.1f %.2f"):format(fx, fy, box.w / c.cs, box.h / c.cs, box.px / c.cs))
      end
      html5.run(TextInput.place_js(GROUP, FIELDS, { text = box }, c.reset, c.want_focus and "text" or nil))
      if not c.field_box then html5.run(("(function(){var e=document.getElementById(%s);if(e){e.enterKeyHint='send';e.placeholder=''}})()"):format(Wire.quote(GROUP .. "-text"))) end
      c.field_box, c.reset, c.want_focus = sig, false, false
    end
  else
    local visible = tail_fitting(c, c.typed, shown, tw - 2)
    gui.set_text(c.typed, visible)
    gui.set_enabled(c.typed, visible ~= "")
    at(c, c.typed, tx, top + FORM_H / 2)
    gui.set_enabled(c.caret, c.focus == true and (socket.gettime() % 1) < 0.5)
    gui.set_size(c.caret, vmath.vector3(1.5 * c.cs, 19 * c.cs, 0))
    at(c, c.caret, tx + width(c, c.typed, visible) + 1, top + FORM_H / 2)
  end
end

local function is_guest() return Session.guest(Account.version) == true end
M.guest = is_guest

-- Guests read the panel; the text box becomes the same sign-in pill the web toolbar shows.
local function layout_signin(c, x0, top, cw)
  for _, n in ipairs(c.signin_nodes) do gui.set_enabled(n, true) end
  local label = "Sign in to chat"
  gui.set_text(c.signin_text, label)
  local bw = math.min(cw, width(c, c.signin_text, label) + 44)
  cozy(c, c.signin_button, "btn_rect_cream", x0 + (cw - bw) / 2, top, bw, FORM_H, true)
  at(c, c.signin_text, x0 + cw / 2, top + FORM_H * 0.43)
end

-- Each section of the panel adds rows: f(top) places it once the panel's top is known, h its height.
local function sections(c, in_room, x0, cw)
  local rows, y = {}, 0
  local s = {}
  local function row(f, h) rows[#rows + 1] = { f = f, y = y }; y = y + h end
  function s.gap(h) y = y + h end
  function s.offline()
    gui.set_enabled(c.offline, true)
    local str = Here.alone and "You are visiting alone, so nobody can see you or your messages. Switch it off to chat."
      or "Finding the other visitors…"
    gui.set_pivot(c.offline, gui.PIVOT_NW)
    local h = wrap(c, c.offline, str, cw, 13 * 1.35)
    row(function(top) at(c, c.offline, x0, top) end, h + 10)
  end
  function s.head()
    for _, n in ipairs({ c.here, c.mute_all, c.mute_all_text }) do gui.set_enabled(n, true) end
    gui.set_text(c.here, (Here.here or 1) .. " here")
    local label = c.chat_muted and "Unmute chat" or "Mute chat"
    gui.set_text(c.mute_all_text, label)
    local mw = width(c, c.mute_all_text, label) + 23
    gui.set_color(c.mute_all_text, c.chat_muted and INK_SOFT or SCRIPT)
    gui.play_flipbook(c.mute_all, c.chat_muted and "field" or "outline")
    gui.set_color(c.mute_all, c.chat_muted and SURROUND or vmath.vector4(1))
    -- A sideways phone gets the 44 px touch target; the computer keeps the web's 36 px pill.
    local bh = c.S and c.S.mode == "phone_landscape" and 44 or 36
    row(function(top)
      at(c, c.here, x0 + 2, top + bh / 2)
      place(c, c.mute_all, x0 + cw - 2 - mw, top, mw, bh)
      at(c, c.mute_all_text, x0 + cw - 2 - mw / 2, top + bh / 2)
    end, bh + 8)
  end
  function s.history()
    local history = ChatRules.shown(Here.room and History.read(Here.room, History.now()) or {}, c.chat_muted, c.muted)
    if #history == 0 then
      gui.set_enabled(c.empty, true)
      gui.set_text(c.empty, c.chat_muted and "Chat is muted." or "No messages yet.")
      row(function(top) at(c, c.empty, x0 + 4, top + 7) end, 14 + 8)
      hide_from(c.lines, 1)
      return
    end
    -- Newest at the bottom; older lines beyond the list's 154 px are scrolled out of sight.
    local placed, total = {}, 0
    for i = #history, 1, -1 do
      local m = history[i]
      local l = line_nodes(c, #placed + 1)
      gui.set_text(l.who, m.name)
      gui.set_color(l.who, m.pid == "self" and SCRIPT or INK)
      local ww = width(c, l.who, m.name .. " ")
      local h = wrap(c, l.text, m.text, cw - 8 - ww, 13 * 1.3)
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
  function s.form() row(function(top) layout_form(c, x0, top, cw) end, FORM_H) end
  function s.signin() row(function(top) layout_signin(c, x0, top, cw) end, FORM_H) end
  -- .chat-note: margin 6px 4px 0 under the form (the sheet's: 4px 6px 6px).
  function s.note(sheet)
    if not c.said_note then return end
    gui.set_enabled(c.note, true)
    local mx, mt, mb = sheet and 6 or 4, sheet and 4 or 6, sheet and 6 or 0
    local h = wrap(c, c.note, c.said_note, cw - 2 * mx, 14)
    y = y + mt
    row(function(top) at(c, c.note, x0 + mx, top) end, h + mb)
  end
  function s.people()
    local people = Here.people or {}
    if #people == 0 then hide_from(c.people, 1) return end
    y = y + 8
    gui.set_enabled(c.rule, true)
    row(function(top) place(c, c.rule, x0, top, cw, 1.5); gui.set_size(c.rule, vmath.vector3(cw * c.cs, 1.5 * c.cs, 0)) end, 1.5 + 8)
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
      local bw = width(c, p.label, label) + 23
      c.people_pids[i] = person.pid
      local bh = c.S and c.S.mode == "phone_landscape" and 44 or 36
      row(function(top)
        at(c, p.name, x0 + 4, top + bh / 2)
        place(c, p.button, x0 + cw - bw, top, bw, bh)
        at(c, p.label, x0 + cw - bw / 2, top + bh / 2)
      end, bh + (i < #people and 2 or 0))
    end
    hide_from(c.people, #people + 1)
  end
  -- .walk-alone: the switch (track, then its label) centred, the hint under it.
  function s.alone()
    for _, n in ipairs({ c.track, c.knob, c.alone_text, c.hint, c.switch }) do gui.set_enabled(n, true) end
    y = y + 2
    local lw = width(c, c.alone_text, "Visit alone")
    local sw = 10 + 38 + 8 + lw + 10
    local hint = Here.alone and "You won't see other visitors, and they won't see you." or "Hide other visitors, and stop showing yourself to them."
    local hh = wrap(c, c.hint, hint, cw, 14)
    if Session.hooks then
      local lines = math.max(1, math.floor(hh / 14 + 0.5))
      if c.hint_lines ~= lines then
        c.hint_lines = lines
        if Session.hooks then probe(("TM_CHAT hint cw=%.1f lines=%d"):format(cw, lines)) end
      end
    end
    row(function(top)
      local sx = x0 + (cw - sw) / 2
      place(c, c.switch, sx, top, sw, 44)
      gui.set_size(c.switch, vmath.vector3(sw * c.cs, 44 * c.cs, 0))
      cozy(c, c.track, Here.alone and "toggle_on" or "toggle_off", sx + 10, top + 11, 38, 22)
      local kx = Here.alone and sx + 10 + 38 - 4 - 7 or sx + 10 + 4 + 7
      cozy(c, c.knob, "toggle_knob", kx - 8, top + 14, 16, 16)
      at(c, c.alone_text, sx + 10 + 38 + 8, top + 22)
      at(c, c.hint, x0 + cw / 2, top + 46)
    end, 44 + 2 + hh + 6)
  end
  function s.height() return y end
  function s.place(top) for _, r in ipairs(rows) do r.f(top + r.y) end end
  return s
end

local function layout_panel(c, in_room)
  for _, n in ipairs(c.panel_nodes) do gui.set_enabled(n, false) end
  gui.set_enabled(c.panel, true)
  if not in_room then hide_from(c.lines, 1); hide_from(c.people, 1) end
  local guest = is_guest()
  local typing = c.sheet and in_room and c.typing and not guest
  -- The sheet: 10 px from each side, 6 from the top, padding 8 (5 while typing); else 300 px over the button.
  local pad = (c.sheet and (typing and 5 or 8) or 10) + 2
  local pw = c.sheet and math.min(560, c.W - 20) or math.min(PANEL_W, c.W - 32)
  local safe = c.S and c.S.safe or {}
  local safe_right, safe_bottom, safe_top = safe.right or 0, safe.bottom or 0, safe.top or 0
  local px = c.sheet and (c.W - pw) / 2 or c.W - RIGHT - safe_right - pw
  local x0, cw = px + pad, pw - 2 * pad
  local s = sections(c, in_room, x0, cw)
  if not in_room then
    s.offline()
    s.alone()
  elseif c.sheet then
    if guest then s.signin() else s.form() end
    s.note(true)
    if typing then
      hide_from(c.lines, 1)
      hide_from(c.people, 1)
    else
      s.gap(8)
      s.head()
      s.history()
      s.people()
      s.alone()
    end
  else
    s.head()
    s.history()
    if guest then s.signin() else s.form() end
    s.note(false)
    s.people()
    s.alone()
  end
  local ph = s.height() + 2 * pad
  local ptop = c.sheet and (6 + safe_top) or c.H - BOTTOM - safe_bottom - c.button_size - 12 - ph
  cozy(c, c.panel, "box_cream", px, ptop, pw, ph)
  -- The room's broom chip reads this to stay out of the sheet; CSS px from the visible top-left.
  Here.chat_panel = { x = px, y = ptop, w = pw, h = ph }
  local psig = ("%.1f %.1f %.1f %.1f"):format(px, ptop, pw, ph)
  if psig ~= c.panel_sig then
    c.panel_sig = psig
    probe(("TM_CHAT rect panel %.1f %.1f %.1f %.1f"):format(px, ptop, pw, ph))
  end
  s.place(ptop + pad)
  if not in_room and c.field_box then hide_field(c) end
end

-- The page's field: what is typed and whether Enter or Escape was pressed (web build, once a frame).
local function read_field(c)
  if not html5 then return end
  -- Even with no page field (offline/waiting), Escape from the page must close the panel. The key
  -- is set by escape_js; read_js safely returns "" for fields that do not exist yet.
  if not c.field_box then
    local ok, v = pcall(json.decode, html5.run(TextInput.read_js(GROUP, FIELDS)) or "")
    local _, key = TextInput.parse_read(FIELDS, ok and v or nil)
    if key == "escape" then M.set_open(c, false) end
    return
  end
  local ok, v = pcall(json.decode, html5.run(TextInput.read_js(GROUP, FIELDS)) or "")
  local values, key = TextInput.parse_read(FIELDS, ok and v or nil)
  if not values then return end
  if values.text ~= c.value then c.value = values.text; c.said_note = nil end
  local state = html5.run(STATE_JS) or ""
  c.focus = state:find("f", 1, true) ~= nil
  -- The press that opened the panel hands focus back to the canvas when it ends: focus until it holds.
  if c.focusing and c.focusing > 0 then
    c.focusing = c.focusing - 1
    if not c.focus then html5.run(("(function(){var e=document.getElementById(%s);if(e)e.focus()})()"):format(Wire.quote(GROUP .. "-text"))) end
  end
  c.typing = c.sheet and state:find("k", 1, true) ~= nil
  if key == "submit" then M.submit(c) elseif key == "escape" then M.set_open(c, false) end
end

function M.update(c, W, H)
  local S = Screen.ui_live()
  c.S, c.cs, c.button_size = S, S.css, Screen.corner_px(S, COMPUTER_BUTTON, PHONE_BUTTON)
  -- The web lays the HUD out in CSS px of the visible window; the GUI design units are derived.
  W, H = S.css_w, S.css_h
  c.W, c.H = W, H
  for _, n in ipairs(c.art_nodes) do gui.set_scale(n, vmath.vector3(c.cs / 3, c.cs / 3, 1)) end
  for _, t in ipairs(c.text_nodes) do gui.set_scale(t.node, vmath.vector3(t.px * c.cs / FONT_PX, t.px * c.cs / FONT_PX, 1)) end
  local joined = Here.status ~= nil and Here.status ~= "off" and (Here.joined == true)
  local in_room = Here.status == "open"
  c.in_room = in_room
  -- The page owns the strip only when it actually fits (viewer, cast button, bar and keyboard checks).
  -- While it does, the in-scene chat button stands down; on a narrow bar/native it stays as today.
  local strip_owns = html5 and joined and not c.open
  if strip_owns ~= c.strip_button_probe then
    c.strip_button_probe = strip_owns
    probe("TM_CHAT button " .. (strip_owns and "hidden" or "shown"))
  end
  if strip_owns then
    c.hover = false
    gui.set_enabled(c.button, false)
    gui.set_enabled(c.count, false)
    gui.set_enabled(c.count_text, false)
    for _, n in ipairs(c.panel_nodes) do gui.set_enabled(n, false) end
    hide_from(c.lines, 1)
    hide_from(c.people, 1)
    return
  end
  if not joined then
    if c.open then M.set_open(c, false, true) end
    c.hover = false
    gui.set_enabled(c.button, false)
    gui.set_enabled(c.count, false)
    gui.set_enabled(c.count_text, false)
    for _, n in ipairs(c.panel_nodes) do gui.set_enabled(n, false) end
    hide_from(c.lines, 1)
    hide_from(c.people, 1)
    return
  end
  -- .chat-toggle is a .chrome-button (globals.css:1243,1578,2163): button-pulse 1 -> 1.035 over
  -- 2.4 s, :hover frozen at scale 1 with translateY(-1px) and brightness(1.08), :active scale(.92),
  -- and the 3 px var(--wall) box-shadow ring (56 + 6 = 62 px visual at d1080).
  local pressed = c.press ~= nil and c.press.button == true
  local hover = c.hover == true and not pressed
  local shine = c.hover == true and 1.08 or 1
  local pulse = 1 + 0.035 * (0.5 - 0.5 * math.cos(2 * math.pi * (socket.gettime() % 2.4) / 2.4))
  local k = pressed and 0.92 or hover and 1 or pulse
  local B = c.button_size
  local visual = B + 6
  local lift = hover and 1 or 0
  local safe = S.safe or {}
  local safe_right, safe_bottom = safe.right or 0, safe.bottom or 0
  local cx, cy = W - RIGHT - safe_right - B / 2, BOTTOM + safe_bottom + B / 2
  local rect_sig = ("%.1f %.1f %.2f %d"):format(W, H, c.cs, B)
  if rect_sig ~= c.rect_sig then
    c.rect_sig = rect_sig
    probe(("TM_CHAT rect button %.1f %.1f %.1f %.1f"):format(W - RIGHT - safe_right - B, H - BOTTOM - safe_bottom - B, B, B))
  end
  -- The installed app's chat lives in the toolbar pill (main/gui/toolbar.gui_script): no round button
  -- or badge there. The panel itself still opens from the toolbar and keeps its input below.
  gui.set_enabled(c.button, html5 ~= nil)
  local canvas = 92 * visual / 56 -- the art's disc is 56 of its 92 px
  gui.set_size(c.button, vmath.vector3(canvas * 3, canvas * 3, 0))
  gui.set_scale(c.button, vmath.vector3(k * c.cs / 3, k * c.cs / 3, 1))
  gui.set_color(c.button, vmath.vector4(shine, shine, shine, 1))
  gui.set_position(c.button, vmath.vector3(X(c, cx), Y(c, c.H - cy - lift), 0))
  local state = pressed and "press" or hover and "hover" or "rest"
  if state ~= c.visual_state then
    c.visual_state = state
    probe(("TM_CHAT visual %.2f state=%s"):format(visual * k, state))
  end
  gui.set_enabled(c.count, in_room and html5 ~= nil)
  gui.set_enabled(c.count_text, in_room and html5 ~= nil)
  if in_room and html5 ~= nil then
    local n = tostring(Here.here or 1)
    gui.set_text(c.count_text, n)
    local w = math.max(21, width(c, c.count_text, n) + 14)
    -- top: -3px; right: -3px of the button, pulsing with it.
    local bx = X(c, cx) + k * (B / 2 + 3 - w / 2) * c.cs
    local by = Y(c, c.H - cy - lift) + k * (B / 2 + 3 - 10.5) * c.cs
    gui.set_size(c.count, vmath.vector3(w * 3, 21 * 3, 0))
    gui.set_scale(c.count, vmath.vector3(k * c.cs / 3, k * c.cs / 3, 1))
    gui.set_position(c.count, vmath.vector3(bx, by, 0))
    gui.set_scale(c.count_text, vmath.vector3(k * 11 * c.cs / FONT_PX, k * 11 * c.cs / FONT_PX, 1))
    gui.set_position(c.count_text, vmath.vector3(bx, by, 0))
  end
  if c.open then
    read_field(c)
    if c.open then layout_panel(c, in_room) end
  end
  if not c.open then
    for _, n in ipairs(c.panel_nodes) do gui.set_enabled(n, false) end
    hide_from(c.lines, 1)
    hide_from(c.people, 1)
  end
end

local function focus_field(c)
  if html5 then c.want_focus, c.focusing = true, 30
  elseif not c.focus then
    c.focus = true
    gui.show_keyboard(gui.KEYBOARD_TYPE_DEFAULT, false)
  end
  c.typing = not html5 and c.sheet
end

-- quiet: closed because the room went away, without the close sound.
function M.set_open(c, open, quiet)
  if c.open == open then return end
  c.open = open
  -- The room's broom chip watches this shared flag: "N spots left" sat over the sheet's VISIT
  -- ALONE row on a phone (main/room/broom.gui_script hides itself only when the panel covers it).
  Here.chat_open = open
  -- The page's joystick hides while the chat panel or sheet covers the room (lua/joystick.lua).
  Overlays.set_chat(open)
  if not open then Here.chat_panel = nil end
  if open then
    -- The top sheet is the web's touch layout. A sideways phone is the exact desktop copy, so it uses
    -- the desktop panel; tablets and upright phones keep the sheet.
    c.sheet = not (c.S and c.S.sideways) and (not html5 or html5.run("matchMedia('(pointer: coarse)').matches?'1':''") == "1")
    if html5 then html5.run(TextInput.escape_js(GROUP, true)) end
    if not is_guest() then focus_field(c) end
  else
    hide_field(c)
    c.typing = false
  end
  if not quiet then play(c, open and "open" or "close") end
  -- A phone chat sheet covers the Home and gear buttons (z-index 1000 on the web, H2-4/R2-15): hide
  -- them while it is up, so they cannot be tapped through its top-right corner either.
  if c.sheet then
    msg.post(HUD, "chrome", { on = open })
    msg.post(HOME, "chrome", { on = open })
  end
  local lines = Here.room and #History.read(Here.room, History.now()) or 0
  probe(("TM_CHAT %s %d lines%s"):format(open and "open" or "closed", lines, c.sheet and open and " sheet" or ""))
end

-- Enter in the room (join-room.ts onKey): opens the panel with its text box focused, only while in a room.
function M.open_chat(c)
  if Here.status ~= "open" or c.open then return false end
  M.set_open(c, true)
  return true
end

-- The one send path for the panel and the strip: the room's own length/contact rules (Wire.tidy through
-- Here.say), the confirm/error sound and the refusal note. `true` means the room took it.
local function say(c, text)
  local said, why
  if Here.say then said, why = Here.say(text) else why = "closed" end
  if said then
    require("lua.visit").track("chat_message")
    play(c, "confirm")
    c.value, c.marked, c.said_note = "", "", nil
    if html5 then c.reset = true end
    return true, said
  end
  play(c, "error")
  c.said_note = ChatRules.NOTES[why]
  probe("TM_CHAT note " .. tostring(c.said_note))
  return false, why
end

-- Send: the tidied message goes out and the panel closes, or it stays open saying why not.
function M.submit(c)
  if is_guest() then return end
  local sent = say(c, c.value)
  if sent then M.set_open(c, false, true) end
  blur_native(c) -- Return/send put the keyboard away even when the room refused the text
end

-- A panel or full-screen view owns the stage: the bar stands down rather than covering its controls.
-- The settings panel is top-right and only collides on a short window, where it is hidden.
local function toolbar_hidden()
  if Session.game_link then return true end -- its buttons open the museum's cards, which are not here
  if Here.covered == true and not Overlays.toolbar_dim then return true end
  -- The home page has its own buttons and no bar on a fresh load; coming back to it from the hall
  -- (presence still running) used to leave the bar on it, over the desk.
  -- QA B6: settings' Entrance returns to the landing page while Session.room still names the room being
  -- left, so the bar stayed on the welcome screen. The landing page sets Session.landing for as long as it shows.
  if Session.room == "landing" or Session.landing == true then return true end
  if Overlays.decor or Overlays.pond_fish_modal or Overlays.pond_panel then return true end
  local o = Overlays.open
  if o.bag and not Overlays.toolbar_dim then return true end
  if o.paint or o.album or o.sheet or o.npctalk or o.guidetalk or o.arranger or o.coin or o.guestboard or o.backpack or o.museum_map or o.advent or o.odyssey or o.bakery or o.rps or o.connection then return true end
  local S = Screen.ui_live()
  local h = S.visible_h or S.css_h or 0
  -- The computer card leaves the bottom clear on a tall frame; on a short one its controls reach the
  -- bar. The viewer's plaque and actions reach the bottom edge at every shape, so it always stands down.
  if o.viewer then return true end
  if o.letters and h < 620 then return true end -- the letter scrolls to the bottom edge
  if o.minigames and h < 620 then return true end
  -- The settings card shares the pill's top-right corner; on a short frame it runs the full height and
  -- its own close button sits under the pill, so the bar stands down while it is open.
  if (o.hud_panel or Overlays.hud_panel) and h < 620 then return true end
  return false
end

-- A panel, sheet or the settings card is up: the chat panel under the pill (and its minimized bubble)
-- steps aside so it never covers that panel's own controls.
local function chat_quiet()
  if Overlays.hud_panel then return true end
  for _, on in pairs(Overlays.open or {}) do if on then return true end end
  return false
end

-- The one bar state both the page and the native GUI paint: the room lines, stamps, mail and chat.
local function strip_state(c)
  local history = {}
  local last_at = 0
  if Here.joined == true and Here.room then
    history = History.read(Here.room, History.now())
    for _, m in ipairs(history) do last_at = math.max(last_at, tonumber(m.at) or 0) end
  end
  if c.chat_seen_at == nil or last_at < c.chat_seen_at then c.chat_seen_at = last_at end
  if c.chat_expanded == true or c.chat_focused == true then c.chat_seen_at = last_at end
  local unread = 0
  for _, m in ipairs(history) do
    if (tonumber(m.at) or 0) > c.chat_seen_at then unread = unread + 1 end
  end
  local waiting = Session.letters and Letters.unopened_letters(Session.letters) or {}
  local st = Toolbar.build({
    -- Native builds paint this same state in main/gui/toolbar.gui_script; `on` is the bar's visibility
    -- there too, so both paths ask for the same picture.
    web = true, joined = Here.joined, status = Here.status, alone = Here.alone,
    guest = Session.guest(Account.version) == true,
    chat_muted = c.chat_muted, room = Here.room, scene = Session.room_slug,
    history = history, muted = c.muted, here = Here.here, people = Here.people or {},
    ack = c.strip_ack, refused = c.strip_note_id,
    note = c.strip_note_id > 0 and c.said_note or "",
    balance = Session.wallet and Session.wallet.balance,
    unopened = #waiting,
    hidden = toolbar_hidden(),
    expanded = c.chat_expanded == true, focused = c.chat_focused == true,
    unread = unread, draft = c.value or "",
    quiet = chat_quiet(), dim = Overlays.toolbar_dim, me_kind = Here.self and Here.self.look and Here.self.look.kind, me_verified = Here.own_verified,
  })
  return st, last_at
end

-- The ONE button dispatch: the page's queued press and the native toolbar both come through here.
-- A press the bar had queued before it stood down must not reach the room's controls (a Map press on
-- the welcome screen opened the map over the next visit), so the check lives here, not in a caller.
local function press_button(id)
  if toolbar_hidden() then id = "" end
  local dim = Overlays.toolbar_dim
  if dim and not (dim == 2 and id == "backpack") then id = "" end
  probe("TM_TOOLBAR press " .. id)
  if id == "signin" then
    msg.post("bootstrap:/sheets#sheets", "open", { sheet = "account", mode = "sign-in" })
  elseif id == "home" then
    -- The old house did nothing in the visitor's own room; the bar keeps that rule.
    if Session.in_own_room ~= true then msg.post(HOME, "go_home") end
  elseif id == "settings" then
    msg.post(HUD, "toolbar_settings")
  elseif id == "mail" then
    if Session.in_own_room == true then
      -- The owner's mailbox re-reads past letters in the room's own sheet.
      msg.post("controls#decor", "letter", {})
    else
      -- The bootstrap letter sheet works in any gallery: the toolbar's Percy opens it at once.
      msg.post("bootstrap:/letters#letters", "open", {})
    end
  elseif id == "backpack" then
    if dim then msg.post("bootstrap:/backpack#backpack", "open", { tab = "outfits" })
    else msg.post("bootstrap:/backpack#backpack", "toolbar_backpack") end
  elseif id == "map" or id == "camera" then
    msg.post("bootstrap:/museum_" .. id .. "#museum_" .. id, "toolbar_" .. id)
  end
end
M.press_button = press_button
-- main/gui/toolbar.gui_script polls this too: the state stops arriving when a room's presence leaves
-- (the landing/home page has none), and the native bar must stand down there like the page's.
M.toolbar_hidden = toolbar_hidden

-- One queued event, whichever surface sent it: the page's reply queue, the installed app's toolbar
-- GUI, or a test. Keeping this branch shared is what makes typing, send, expand/collapse, focus and
-- the settings' mute events behave exactly the same on both.
local function apply_strip_event(c, ev, st, last_at)
  if not ev or not ev.kind then return end
  if ev.kind == "s" then
    if st.on and st.chat.ready then
      local text = ev.text
      if text == nil then text = ev.arg end
      if text == nil then text = c.value end
      local ok = say(c, text)
      if ok then
        c.strip_ack, c.strip_note_id = ev.id or 0, 0
        c.chat_seen_at = last_at
      else
        c.strip_note_id = ev.id or 0
      end
      probe(("TM_TOOLBAR send %d %s"):format(ev.id or 0, ok and "ok" or "refused"))
    end
  elseif ev.kind == "t" then
    -- The installed app's keyboard edits the one draft the send path reads (lua/text_input.edit).
    c.value = TextInput.edit(c.value or "", ev.edit or "text", ev.text, Wire.MESSAGE_MAX, false)
    c.said_note = nil
  elseif ev.kind == "b" then
    press_button(ev.arg or "")
  elseif ev.kind == "e" then
    -- The Chat tab is showing on the open panel: its lines count as read. The panel stays open while
    -- the visitor walks, so only the field's focus (below) holds the room's keys.
    c.chat_expanded = true
    probe("TM_TOOLBAR chat expand")
  elseif ev.kind == "c" then
    c.chat_expanded = false
    probe("TM_TOOLBAR chat collapse")
  elseif ev.kind == "f" then
    c.chat_focused = ev.focus == true
    Overlays.set_chat(c.chat_focused) -- else the flag stays set and the joystick never returns
    probe("TM_TOOLBAR chat focus " .. (ev.focus and "on" or "off"))
  elseif ev.kind == "m" then
    c.chat_muted = not c.chat_muted
    save(c)
    probe("TM_TOOLBAR chat mute " .. (c.chat_muted and "on" or "off"))
  elseif ev.kind == "a" then
    Here.alone = not Here.alone
    save(c)
    probe("TM_TOOLBAR chat alone " .. (Here.alone and "on" or "off"))
  elseif ev.kind == "v" then
    -- The Online tab's house (or row): what tapping that visitor in the room does
    -- (main/presence/presence.gui_script shows their card, whose door visits).
    local pid = ev.arg
    if pid and pid ~= "" then
      Here.card_request = pid
      probe("TM_TOOLBAR chat visit " .. pid)
    end
  elseif ev.kind == "p" then
    local pid = ev.arg
    if pid and pid ~= "" then
      c.muted[pid] = not c.muted[pid] or nil
      probe("TM_TOOLBAR chat person " .. pid .. (c.muted[pid] and " muted" or " unmuted"))
    end
  end
end

-- The installed app's toolbar GUI calls this for every tap, keystroke and send. The queue is drained
-- by update_strip in the same frame beat as the page's, so both surfaces feed the one handler above.
function M.queue_strip_event(ev)
  local c = Here.strip_chat
  if not c or type(ev) ~= "table" then return false end
  c.strip_events = c.strip_events or {}
  c.strip_event_seq = (c.strip_event_seq or 0) + 1
  ev.id = ev.id or c.strip_event_seq
  c.strip_events[#c.strip_events + 1] = ev
  return true
end

-- Drain the installed app's queue into the shared branches; returns how many events were queued.
function M.drain_strip_events(c, st, last_at)
  local q = c.strip_events
  c.strip_events = {}
  if not q then return 0 end
  for _, ev in ipairs(q) do apply_strip_event(c, ev, st, last_at) end
  return #q
end

-- The page's one html5.run per frame; native builds drain the GUI's queue and post the same state to
-- the native GUI instead. Sends and chat settings go through the same paths as the old strip/panel.
function M.update_strip(c)
  local st, last_at = strip_state(c)
  if not html5 then
    -- Typing and presses happened since the last beat: apply them, then paint the resulting state.
    -- Only a changed picture needs a message (the GUI lays out on its own).
    if M.drain_strip_events(c, st, last_at) > 0 then st, last_at = strip_state(c) end
    if c.strip_native_sig ~= st.sig then
      c.strip_native_sig = st.sig
      msg.post(TOOLBAR, "state", st)
    end
    return
  end
  local q = Toolbar.parse_reply(html5.run(Toolbar.script(st)))
  c.strip_page_on = q.shown == true
  for _, ev in ipairs(q.events) do apply_strip_event(c, ev, st, last_at) end
end

local TEXT, MARKED, BACKSPACE, ENTER, BACK = hash("text"), hash("marked_text"), hash("backspace"), hash("enter"), hash("back")

-- An installed app's typing into the focused text box.
local function native_typing(c, action_id, action)
  if html5 or not c.open or not c.focus then return false end
  if action_id == MARKED then c.marked = action.text or "" return true end
  local kind
  if action_id == TEXT then kind = "text"; c.marked = ""
  elseif action_id == BACKSPACE and (action.pressed or action.repeated) then kind = "backspace"
  elseif action_id == ENTER and action.pressed then kind = "enter" end
  if not kind then return action_id == BACKSPACE or action_id == ENTER end
  local before = c.value
  local value, submit = TextInput.edit(c.value, kind, action.text, Wire.MESSAGE_MAX, false)
  c.value = value
  if value ~= before then c.said_note = nil end
  if submit then M.submit(c) end
  return true
end

-- The control under a press, so a release only acts when it is still on the one that was pressed
-- (dragging off cancels, as the web's buttons do).
local function open_account()
  if html5 then msg.post("bootstrap:/sheets#sheets", "open", { sheet = "account", mode = "sign-in" })
  else msg.post("bootstrap:/account#account", "sign_in") end
end

local function control_at(c, action)
  if inside(c.signin_button, action) then return { kind = "signin" } end
  if inside(c.send, action) then return { kind = "send" } end
  if inside(c.field, action) then return { kind = "field" } end
  if inside(c.mute_all, action) then return { kind = "mute_all" } end
  if inside(c.switch, action) then return { kind = "switch" } end
  for i, p in ipairs(c.people) do
    local pid = c.people_pids[i]
    if pid and inside(p.button, action) then return { kind = "person", pid = pid } end
  end
  return { kind = "panel" }
end

local function act_control(c, control)
  local kind = control.kind
  if kind == "signin" then open_account()
  elseif kind == "send" then M.submit(c)
  elseif kind == "field" then focus_field(c)
  elseif kind == "mute_all" then
    c.chat_muted = not c.chat_muted
    save(c)
  elseif kind == "switch" then
    Here.alone = not Here.alone
    save(c)
  elseif kind == "person" then
    c.muted[control.pid] = not c.muted[control.pid] or nil
  end
end

-- Presses on the button or the panel are the chat's; a press elsewhere closes the panel and goes on to
-- the room, as the web's pointerdown outside does. Controls act on release, and a release that has
-- wandered off its control cancels; every held frame is still consumed (D2-7, D2-11).
function M.input(c, action_id, action)
  if native_typing(c, action_id, action) then return true end
  if action_id == ENTER and action.pressed and not c.open and gui.is_enabled(c.button) then return M.open_chat(c) end
  if action_id == BACK and action.pressed and c.open and not html5 then M.set_open(c, false) return true end
  if action_id ~= hash("press") then
    -- A drag that started on the chat stays the chat's, so the hall cannot pan under it (D2-7).
    if c.press then
      if action_id == nil then return true end
      return false
    end
    -- The web's .chrome-button:hover: only a mouse hover restyles it (not a touch that lifted).
    if action_id == nil then
      local mouse = not html5 or html5.run("window.__tmPointerType||'mouse'") == "mouse"
      c.hover = mouse and on_button(c, action) or false
    end
    return false
  end
  -- With the native button gone, an open panel still takes its own presses.
  if not gui.is_enabled(c.button) and html5 ~= nil then return false end
  if not gui.is_enabled(c.button) and not c.open then return false end
  -- The button's art is wider than its disc: only the disc (and the ring) counts.
  local hit = on_button(c, action)
  local on_panel = c.open and gui.pick_node(c.panel, action.x, action.y)
  if not hit and not on_panel then
    -- A press that started here and wandered off is still the chat's: consume every frame and
    -- cancel on release, so the room never gets a release with no press behind it (D2-11).
    if c.press then
      if action.released then
        local was = c.press
        c.press = nil
        if was.control and was.control.kind ~= "field" then blur_native(c) end
        if Session.hooks then probe("TM_CHAT cancel") end
      end
      return true
    end
    if action.pressed and c.open then M.set_open(c, false) end
    return false
  end
  if action.pressed then
    c.press = { button = hit, control = hit and nil or control_at(c, action) }
    return true
  end
  -- Held frames are consumed; only the release acts.
  if not action.released then return c.press ~= nil end
  local was = c.press
  c.press = nil
  if not was then return true end
  c.hover = hit and (not html5 or html5.run("window.__tmPointerType||'mouse'") == "mouse") or false
  if was.button then
    if hit then
      c.said_note = nil
      M.set_open(c, not c.open)
    end
    return true
  end
  -- Any tap that did not start on the text field puts an installed app's keyboard away, even one
  -- dragged off the panel; the tap's own action still follows.
  if was.control and was.control.kind ~= "field" then blur_native(c) end
  if not on_panel then return true end -- dragged off the panel: cancel
  local now = control_at(c, action)
  if now.kind == was.control.kind and (now.kind ~= "person" or now.pid == was.control.pid) then
    act_control(c, now)
  end
  return true
end

return M
