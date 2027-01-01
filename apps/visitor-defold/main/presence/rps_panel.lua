-- The rock, paper, scissors panel (mocks 9 and 10) for presence.gui_script, drawn with
-- main/presence/notice.lua's pieces over a dimmed scene. What it shows comes from lua/rps.lua's game:
--   pick:    title, red X, the score strip (You a - b <Name>), "Pick one!", the three tiles, the rules line
--   waiting: the same, our tile highlighted, "Waiting for <Name>..."
--   result:  our tile (pink) VS theirs, captions, headline, reason, the winner's stamp chip, Play again / All done / leaderboard
-- Children are in CSS px at full size; the root scales like the notice card. Press returns "close",
-- "again", "done", "top10" or a choice ("rock" | "paper" | "scissors").
local Ask = require "lua.ask"
local Rps = require "lua.rps"
local Notice = require "main.presence.notice"
local Screen = require "lua.screen"

local M = {}

M.W = 630
local PICK_H, RESULT_H = 460, 609
local PLUM, GREEN = Notice.PLUM, Notice.GREEN
local SOFT = vmath.vector4(0x8a / 255, 0x4a / 255, 0x56 / 255, 1)
local CHOICE_W = { rock = 108, paper = 84, scissors = 100 }

function M.new()
  local p = { dim = gui.new_box_node(vmath.vector3(), vmath.vector3(1, 1, 0)), root = gui.new_box_node(vmath.vector3(), vmath.vector3(0, 0, 0)) }
  gui.set_color(p.dim, vmath.vector4(0.16, 0.04, 0.09, 0.45))
  gui.set_enabled(p.dim, false)
  gui.set_color(p.root, vmath.vector4(1, 1, 1, 1))
  gui.set_enabled(p.root, false)
  return p
end

function M.shown(p) return p.body ~= nil end

function M.hide(p)
  if p.body then gui.delete_node(p.body) end
  p.body, p.sig, p.hits, p.place = nil, nil, nil, nil
  gui.set_enabled(p.root, false)
  gui.set_enabled(p.dim, false)
end

-- A choice's picture on a tile `s` across at (x, y), pink when picked.
local function tile(body, choice, x, y, s, picked)
  Notice.pic(body, "presence", picked and "rps-tile-pink" or "rps-tile", x, y, s, s, 3, 60)
  local w = CHOICE_W[choice] * s / 138
  local h = w * (choice == "rock" and 217 / 300 or choice == "paper" and 300 / 270 or 280 / 300)
  Notice.pic(body, "presence", "rps-" .. choice, x + (s - w) / 2, y + (s * 0.94 - h) / 2, w, h, 300 / CHOICE_W[choice])
end

local function centred(body, px, color, s, cx, y)
  return Notice.text(body, "body", px, color, s, cx, y, gui.PIVOT_CENTER)
end

local D = 48 -- a round button
local function button_w(label) return D + 16 + Notice.text_width("body", 19, label) end

-- A round button and its label, returning its hit box.
local function button(body, color, icon, label, cx, cy)
  local d = D
  if icon == "again" then
    Notice.kit(body, "btn_round_pink", cx, cy + d * 0.06, d * 1.12)
    Notice.pic(body, "presence", "rps-again", cx - d * 0.25, cy - d * 0.04 - d * 0.25, d * 0.5, d * 0.5)
  else
    Notice.disc(body, color, icon, cx, cy, d)
  end
  local lw = Notice.text_width("body", 19, label)
  Notice.text(body, "body", 19, PLUM, label, cx + d / 2 + 12, cy, gui.PIVOT_W)
  return { x = cx - d / 2 - 4, y = cy - 28, w = d + 16 + lw, h = 56 }
end

local function build(p, g, me_kind, name, kind)
  if p.body then gui.delete_node(p.body) end
  local W = M.W
  local result = g.phase == "result"
  local H = result and RESULT_H or PICK_H
  local body = gui.new_box_node(vmath.vector3(), vmath.vector3(0, 0, 0))
  gui.set_color(body, vmath.vector4(1, 1, 1, 1))
  gui.set_parent(body, p.root)
  gui.set_inherit_alpha(body, true)
  p.body, p.h, p.hits = body, H, {}
  Notice.card(body, W, H)
  centred(body, 31, PLUM, "Rock, paper, scissors!", W / 2, 42)
  Notice.kit(body, "iconr_close", W - 35, 37, 46)
  p.hits[#p.hits + 1] = { id = "close", x = W - 62, y = 10, w = 54, h = 54 }
  -- The score strip.
  Notice.pic(body, "presence", "rps-strip", 28, 78, W - 56, 84, 3, 54)
  Notice.portrait(body, me_kind, 75, 120, 58)
  Notice.text(body, "body", 19, PLUM, "You", 113, 120)
  Notice.portrait(body, kind, W - 75, 120, 58)
  local nw = math.min(Notice.text_width("body", 19, name), 170)
  Notice.text(body, "body", 19 * nw / math.max(nw, Notice.text_width("body", 19, name)), PLUM, name, W - 113 - nw, 120)
  centred(body, 34, PLUM, ("%d - %d"):format(g.score[1], g.score[2]), W / 2, 118)
  if not result then
    local waiting = g.phase == "waiting"
    centred(body, 22, PLUM, waiting and ("Waiting for " .. name .. "...") or "Pick one!", W / 2, 198)
    for i, c in ipairs(Rps.CHOICES) do
      local cx = W / 2 + (i - 2) * 161
      tile(body, c, cx - 69, 228, 138, g.pick == c)
      centred(body, 20, PLUM, Rps.LABELS[c], cx, 386)
      if not waiting then p.hits[#p.hits + 1] = { id = c, x = cx - 72, y = 224, w = 144, h = 176 } end
    end
    centred(body, 15, SOFT, "Rock beats scissors \194\183 Scissors beat paper \194\183 Paper beats rock", W / 2, 424)
    return
  end
  local m = g.result
  tile(body, m.you, 91, 187, 158, true)
  tile(body, m.them, 359, 187, 158, false)
  centred(body, 30, PLUM, "VS", W / 2, 280)
  centred(body, 18, PLUM, "You picked " .. m.you, 170, 363)
  centred(body, 18, PLUM, name .. " picked " .. m.them, 438, 363)
  centred(body, 32, m.outcome == "win" and GREEN or PLUM, Rps.headline(m.outcome, name), W / 2, 409)
  centred(body, 18, PLUM, Rps.reason(m.you, m.them), W / 2, 442)
  if g.chip == "stamps" or g.chip == "great" then
    local label = g.chip == "stamps" and "+3 stamps!" or "Great game!"
    local lw = Notice.text_width("body", 20, label)
    local cw = lw + 62
    Notice.pic(body, "presence", "rps-chip", W / 2 - cw / 2, 466, cw, 44, 3, 60)
    Notice.pic(body, "presence", "rps-stamp", W / 2 - cw / 2 + 16, 476, 24, 24, 66 / 24)
    Notice.text(body, "body", 20, PLUM, label, W / 2 - cw / 2 + 48, 488)
  end
  local row = { { "red", "x", "All done", "done" }, { "yellow", "i_trophy", "Leaderboard", "top10" } }
  if g.again then centred(body, 18, PLUM, "Waiting for " .. name .. "...", W / 2, 528)
  else table.insert(row, 1, { "pink", "again", "Play again", "again" }) end
  local gap, total = 22, -22
  for _, b in ipairs(row) do total = total + button_w(b[3]) + gap end
  local x = (W - total) / 2
  for _, b in ipairs(row) do
    local r = button(body, b[1], b[2], b[3], x + 4 + D / 2, g.again and 570 or 555)
    r.id = b[4]
    p.hits[#p.hits + 1] = r
    x = x + r.w + gap
  end
end

-- Every frame while a game is on. top: the CSS y under the top-right pill.
function M.update(p, g, clock, top, me_kind, name, kind)
  if not Rps.playing(g) then return M.hide(p) end
  local sig = table.concat({ g.phase, g.round, g.score[1], g.score[2], tostring(g.pick), tostring(g.chip), tostring(g.again), name, tostring(kind), tostring(me_kind) }, "|")
  if sig ~= p.sig then
    p.sig = sig
    if not p.body then p.at = clock end
    build(p, g, me_kind, name, kind)
  end
  local S = Screen.ui_live()
  local CW, CH = S.css_w or 390, S.css_h or 844
  local k = math.min(1, (CW - 2 * Ask.MARGIN) / M.W, (CH - 2 * Ask.MARGIN) / p.h)
  local w, h = M.W * k, p.h * k
  -- Near the top on a computer (as drawn); centred on an upright phone.
  local want = CW < 600 and math.max(top, (CH - h) / 2) or top
  local y = math.max(Ask.MARGIN, math.min(want, CH - Ask.MARGIN - h))
  local place = { x = (CW - w) / 2, y = y, w = w, h = h }
  local t = clock - (p.at or clock)
  local a, s = math.min(1, t / 0.15), t < 0.15 and 0.92 + 0.08 * t / 0.15 or 1
  p.k, p.S, p.place = k, S, place
  local unit = S.css * k
  gui.set_enabled(p.dim, true)
  local GW, GH = gui.get_width(), gui.get_height()
  gui.set_position(p.dim, vmath.vector3(GW / 2, GH / 2, 0))
  gui.set_size(p.dim, vmath.vector3(GW * 4, GH * 4, 0))
  gui.set_alpha(p.dim, 0.45 * a)
  gui.set_enabled(p.root, true)
  gui.set_position(p.root, vmath.vector3(S.left + (place.x + w * (1 - s) / 2) * S.css, S.top - (place.y + h * (1 - s) / 2) * S.css, 0))
  gui.set_scale(p.root, vmath.vector3(unit * s, unit * s, 1))
  gui.set_alpha(p.root, a)
  if p.logged ~= sig and html5 then
    p.logged = sig
    html5.run(("console.log('TM_RPS panel %s at %.1f %.1f %.1f %.3f')"):format(g.phase, place.x, place.y, w, k))
  end
end

-- A press in GUI units: the id of what it hit, or true for the panel itself (the scene behind is
-- dimmed and takes no presses), or nil when there is no panel.
function M.press(p, gx, gy)
  if not p.body or not p.place then return nil end
  local unit = p.S.css * p.k
  local pos = gui.get_position(p.root)
  local lx, ly = (gx - pos.x) / unit, (pos.y - gy) / unit
  local grow = math.max(0, (44 / p.k - 52) / 2)
  for _, h in ipairs(p.hits or {}) do
    if lx >= h.x - grow and lx <= h.x + h.w + grow and ly >= h.y - grow and ly <= h.y + h.h + grow then return h.id end
  end
  return true
end

return M
