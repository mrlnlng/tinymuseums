-- The player card (mock 4/5) for presence.gui_script: tapping another visitor shows it over their name
-- tag with a pointer to them; the Online tab's house for someone out of view shows it centred near the
-- top. Their round portrait, name, "Visit or play a game!", and two actions: "Ask to visit their place"
-- (k.on_ask(pid), then "Asked! waiting..." until they answer) and "Rock, paper, scissors" (k.on_rps(pid)).
-- The red X or a press anywhere else puts it away. Drawn with main/presence/notice.lua's pieces; where it
-- sits and how big it draws come from lua/ask.lua.
local Ask = require "lua.ask"
local Notice = require "main.presence.notice"
local Screen = require "lua.screen"

local M = {}

local W, H = Ask.CARD_W, Ask.CARD_H

local function probe(line)
  if html5 then html5.run("console.log(" .. string.format("%q", line) .. ")") else print(line) end
end

function M.new()
  local k = { root = gui.new_box_node(vmath.vector3(), vmath.vector3(0, 0, 0)) }
  gui.set_color(k.root, vmath.vector4(1, 1, 1, 1))
  gui.set_enabled(k.root, false)
  return k
end

function M.shown_for(k) return k.pid end

function M.hide(k)
  if k.body then gui.delete_node(k.body) end
  k.body, k.pid, k.home, k.drawn, k.place = nil, nil, nil, nil, nil
  gui.set_enabled(k.root, false)
end

-- The ask action: "Ask to visit / their place", or "Asked! / waiting..." while we wait for them.
local function draw_ask(k, body, waiting)
  if waiting then
    Notice.badge(body, "timer", 41.5, 146.5, 42)
    Notice.text(body, "body", 16, Notice.PLUM, "Asked!", 75, 139)
    Notice.text(body, "body", 13, Notice.PLUM, "waiting...", 75, 157)
  else
    Notice.disc(body, "pink", "house", 41.5, 146.5, 48)
    Notice.text(body, "body", 16, Notice.PLUM, "Ask to visit", 75, 139)
    Notice.text(body, "body", 13, Notice.PLUM, "their place", 75, 157)
  end
end

-- The game action: "Rock, paper, scissors", or "Asked! / waiting..." while they decide.
local function draw_rps(k, body, waiting)
  if waiting then
    Notice.badge(body, "timer", 197, 146.5, 42)
    Notice.text(body, "body", 16, Notice.PLUM, "Asked!", 230, 139)
    Notice.text(body, "body", 13, Notice.PLUM, "waiting...", 230, 157)
  else
    Notice.disc(body, "yellow", "rps", 197, 146.5, 48)
    Notice.text(body, "body", 16, Notice.PLUM, "Rock, paper,", 230, 139)
    Notice.text(body, "body", 16, Notice.PLUM, "scissors", 230, 158)
  end
end

local function build(k, waiting, pointer)
  if k.body then gui.delete_node(k.body) end
  local body = gui.new_box_node(vmath.vector3(), vmath.vector3(0, 0, 0))
  gui.set_color(body, vmath.vector4(1, 1, 1, 1)) -- a zero-size box draws nothing; its alpha is inherited
  gui.set_parent(body, k.root)
  gui.set_inherit_alpha(body, true)
  k.body = body
  Notice.card(body, W, H)
  if pointer then k.tail = Notice.pic(body, "presence", "ask-tail", pointer - 11, H - 4.5, 22, 14) else k.tail = nil end
  Notice.portrait(body, k.kind, 56, 56, 76)
  -- A long name shrinks to fit beside the portrait.
  local px, room = 22, W - 109 - 30 - (k.verified and 26 or 0)
  local tw = Notice.text_width("body", px, k.label)
  if tw > room then px = math.max(13, px * room / tw) end
  Notice.text(body, "body", px, Notice.PLUM, k.label, 109, 44)
  if k.verified then Notice.pic(body, "presence", "verified", 109 + Notice.text_width("body", px, k.label) + 5, 33, 21, 21) end
  Notice.text(body, "body", 15, Notice.PLUM, "Visit or play a game!", 109, 71)
  Notice.dashes(body, 17, 108, W - 34)
  draw_ask(k, body, waiting == "visit")
  draw_rps(k, body, waiting == "rps")
  Notice.kit(body, "iconr_close", W - 6, 7, 39)
  k.drawn = { waiting = waiting, pointer = pointer and math.floor(pointer + 0.5) }
end

-- toggle(pid, name, home, clock, kind, verified): shows the card over this visitor, or hides it when it is theirs.
function M.toggle(k, pid, name, home, clock, kind, verified)
  if k.pid == pid and not k.centred then return M.hide(k) end
  M.hide(k)
  k.verified = verified == true
  k.pid, k.home, k.label, k.kind, k.shown_at, k.centred = pid, home, name, kind, clock, false
  probe("TM_CARD open " .. name .. " " .. tostring(home))
end

-- visit(pid, name, home, clock, kind, verified): the Online tab's house for a visitor out of view: the same card,
-- centred near the top.
function M.visit(k, pid, name, home, clock, kind, verified)
  M.hide(k)
  k.verified = verified == true
  k.pid, k.home, k.label, k.kind, k.shown_at, k.centred = pid, home, name, kind, clock, true
  probe("TM_CARD open " .. name .. " " .. tostring(home) .. " centred")
end

-- Every frame. at: the visitor's { x, tag_top } in CSS px, or nil when they cannot be seen (a centred
-- card stays; one over a visitor goes with them). waiting: what our open ask to them is ("visit" | "rps"), or nil. top: CSS y under the
-- top-right pill. avoid: the open chat panel (lua/ask.lua card_place).
function M.update(k, clock, at, waiting, top, avoid)
  if not k.pid then return end
  if not at and not k.centred then return M.hide(k) end
  local S = Screen.ui_live()
  local CW, CH = S.css_w or 390, S.css_h or 844
  local s = Ask.scale(CW, CH)
  local place = Ask.card_place(CW, CH, s, not k.centred and at.x or nil, at and at.tag_top, k.centred and top or Ask.MARGIN, avoid)
  local pointer = place.pointer and place.pointer / s
  if waiting == true then waiting = "visit" end
  waiting = waiting or false
  if not k.drawn or k.drawn.waiting ~= waiting or k.drawn.pointer ~= (pointer and math.floor(pointer + 0.5)) then
    build(k, waiting, pointer)
  end
  gui.set_enabled(k.root, true)
  local t = clock - k.shown_at
  local a, pop = math.min(1, t / 0.12), t < 0.12 and 0.9 + 0.1 * t / 0.12 or 1
  local unit = S.css * s
  k.S, k.s, k.place = S, s, place
  gui.set_position(k.root, vmath.vector3(S.left + (place.x + place.w * (1 - pop) / 2) * S.css, S.top - (place.y + place.h * (1 - pop)) * S.css, 0))
  gui.set_scale(k.root, vmath.vector3(unit * pop, unit * pop, 1))
  gui.set_alpha(k.root, a)
  if k.logged ~= k.shown_at then
    k.logged = k.shown_at
    probe(("TM_CARD at %.0f %.0f %.0fx%.0f"):format(place.x, place.y, place.w, place.h))
  end
end

local function within(lx, ly, x, y, w, h, grow)
  return lx >= x - grow and lx <= x + w + grow and ly >= y - grow and ly <= y + h + grow
end

-- A press in GUI units: the X closes, the actions call k.on_ask / k.on_rps; true when the card took it.
function M.press(k, gx, gy)
  if not k.pid or not k.place or not gui.is_enabled(k.root) then return false end
  local unit = k.S.css * k.s
  local p = gui.get_position(k.root)
  local lx, ly = (gx - p.x) / unit, (p.y - gy) / unit
  local grow = math.max(0, (44 / k.s - 48) / 2)
  if (lx - (W - 6)) ^ 2 + (ly - 7) ^ 2 <= (22 + grow) ^ 2 then
    probe("TM_CARD close")
    M.hide(k)
    return true
  end
  if within(lx, ly, 12, 120, 160, 54, grow) then
    local pid = k.pid
    if k.on_ask and not (k.drawn and k.drawn.waiting) then k.on_ask(pid, k.label, k.home, k.kind) end
    return true
  end
  if within(lx, ly, 170, 120, 160, 54, grow) then
    probe("TM_CARD rps " .. k.pid)
    if k.on_rps and not (k.drawn and k.drawn.waiting) then k.on_rps(k.pid, k.label, k.kind) end
    return true
  end
  return lx >= 0 and lx <= W and ly >= 0 and ly <= H + 14
end

return M
