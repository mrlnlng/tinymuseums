-- Draws fishing in an upright window for main/pond/fishing.gui_script: the pond from its edge, the rod in the visitor's
-- paw, the handheld round them, and the catch card. Where things are: lua/pondupright.lua.
local U = require "lua.pondupright"
local G = require "lua.pondgame"
local V = require "lua.pondview"
local R = require "lua.pondrisk"
local T = require "lua.pondtables"
local P = require "lua.pondthumb"
local Share = require "lua.share"
local M = {}

local LINE, AMBIENT, GLINTS = 16, 4, 6
local K -- the fishing view's own drawing functions

local function art(self, name) return K.node(self, "upright", name) end

-- Called while the view is built, after everything in the water and before its words and cards.
function M.build(self, kit)
  K = kit
  local n = {}
  self.upn = n
  local first = #self.all + 1
  n.pond = art(self, "up-pond")
  n.sign = K.node(self, "fish", "fish-count-sign")
  n.sign_title = K.text(self, "count", K.rgb(0x6b3a22))
  n.sign_count = K.text(self, "count", K.rgb(0x6b3a22))
  n.glints, n.ambient, n.net_fish = {}, {}, {}
  for i = 1, GLINTS do n.glints[i] = K.node(self, "fish", "disc") end
  for i = 1, AMBIENT do n.ambient[i] = K.node(self, "fish", "fish-shadow"); gui.set_color(n.ambient[i], K.rgb(0x124e76, 0.28)) end
  for i = 1, #R.NET_SHADOWS do n.net_fish[i] = K.node(self, "fish", "fish-shadow"); gui.set_color(n.net_fish[i], K.rgb(0x124e76, 0.5)) end
  n.target = K.node(self, "fish", "fish-shadow"); gui.set_color(n.target, K.rgb(0x0c365c, 0.56))
  n.scoop = K.node(self, "fish", "scoop-spot")
  n.rings, n.splashes, n.dashes, n.line = {}, {}, {}, {}
  for i = 1, 3 do n.rings[i] = K.node(self, "fish", "ring") end
  n.event = K.node(self, "fish", "ring")
  for i = 1, #self.splash_nodes do n.splashes[i] = K.node(self, "fish", "fish-splash") end
  for i = 1, 14 do n.dashes[i] = K.node(self, "fish", "white") end
  n.focus = K.node(self, "fish", "focus")
  for i = 1, LINE do n.line[i] = K.node(self) end
  n.float = K.node(self, "fish", "fish-float")
  n.bubble = K.node(self, "fish", "bubble")
  n.bang_edge = K.node(self, "fish", "disc"); gui.set_color(n.bang_edge, K.rgb(0x50291d))
  n.bang = K.node(self, "fish", "disc"); gui.set_color(n.bang, K.rgb(0xffd84d))
  n.bang_mark = K.text(self, "title", K.rgb(0xb3261e))
  n.net = K.node(self, "fish", "fish-net")
  gui.set_pivot(n.net, gui.PIVOT_W)
  n.rod_pivot = K.node(self); gui.set_color(n.rod_pivot, vmath.vector4(0))
  n.rod = K.node(self, "fish", "fish-rod", n.rod_pivot)
  n.paw = art(self, "up-paw-bunny")
  n.shell = art(self, "cozy-hh-shell")
  n.top = K.node(self); gui.set_color(n.top, K.rgb(0x5a1730))
  n.grille = art(self, "cozy-hh-grille")
  n.pills, n.pill_words = {}, {}
  for i = 1, 2 do n.pills[i] = art(self, "cozy-hh-pill"); n.pill_words[i] = K.text(self, "ui", K.rgb(0x8f183c)) end
  n.first, n.last = first, #self.all
end

-- The frame lies over the cards, so their square corners stay under its round ones. Called last.
function M.build_frame(self)
  local n = self.upn
  n.bezel = art(self, "cozy-hh-bezel")
  gui.set_slice9(n.bezel, vmath.vector4(100, 100, 100, 100))
  n.brand = K.text(self, "title", K.rgb(0xf7c9d5))
end

function M.hide(self)
  local n = self.upn
  for i = n.first, n.last do gui.set_enabled(self.all[i], false) end
  gui.set_enabled(n.bezel, false); gui.set_enabled(n.brand, false)
  gui.set_rotation(self.d_button_icon, vmath.vector3())
end

-- The sign stands on the far bank, but under the tip where the screen is short.
function M.sign_y(H) return math.max(48, H - 404 + 58) end

-- What stays put: laid out when the window changes.
function M.layout_frame(self)
  local n, up, H = self.upn, self.up, self.H
  local k, win = up.k, up.window
  local function put(node, r) K.place(self, node, r); K.show(node, true) end
  put(n.pond, { x = 0, y = H - U.ART_H, w = U.W, h = U.ART_H })
  local sy = M.sign_y(H)
  put(n.sign, { x = 298, y = sy, w = 58, h = 67 })
  K.put_text(self, n.sign_title, "CAUGHT", 327, sy + 9, 10)
  gui.set_rotation(n.sign_title, vmath.vector3(0, 0, -6)); gui.set_rotation(n.sign_count, vmath.vector3(0, 0, -6))
  local kind = self.look and self.look.kind or "bunny"
  if not pcall(gui.play_flipbook, n.paw, "up-paw-" .. kind) then gui.play_flipbook(n.paw, "up-paw-bunny") end
  put(n.shell, { x = win.x, y = up.base - 1, w = win.w, h = win.y + win.h - up.base + 1 })
  put(n.top, { x = win.x, y = win.y, w = win.w, h = math.max(1, -12 * k - win.y + 1) })
  put(n.grille, { x = win.x + win.w - 74 * k, y = up.settings.y - 12 * k, w = 60 * k, h = 44 * k })
  for i, r in ipairs({ up.settings, up.leave }) do
    put(n.pills[i], r)
    K.put_text(self, n.pill_words[i], i == 1 and "Settings" or "Leave", r.x + r.w / 2, r.y + 35 * k, 15 * k)
  end
  local s, b = self.scale * k / 2, { x = win.x, y = -12 * k, w = win.w, h = up.base + 12 * k }
  put(n.bezel, b)
  gui.set_size(n.bezel, vmath.vector3(b.w * self.scale / s, b.h * self.scale / s, 0))
  gui.set_scale(n.bezel, vmath.vector3(s, s, 1))
  K.put_text(self, n.brand, "Tiny Museum", win.x + win.w / 2, up.base - 16 * k, 15 * k)
  local b = self.up.hit.leave
  K.probe(("TM_FISH upright %.2f,%.2f scale=%.4f button=%.1f leave=%.1f,%.1f"):format(-win.x, -win.y, up.f, up.controls + 73 * k, b.x + b.w / 2, b.y + b.h / 2))
end

local function oval(self, n, x, y, w, h, alpha)
  K.place(self, n, { x = x - w / 2, y = y - h / 2, w = w, h = h })
  if alpha then local c = gui.get_color(n); c.w = alpha; gui.set_color(n, c) end
  K.show(n, true)
end

-- A fish's shadow, head to the right unless it swims left.
local function shadow(self, n, x, y, w, left, turn)
  oval(self, n, x, y, w, w * 0.6)
  gui.set_scale(n, vmath.vector3(left and -1 or 1, 1, 1))
  gui.set_rotation(n, vmath.vector3(0, 0, turn or 0))
end

local function hold(self, lean, net)
  local n, H = self.upn, self.H
  local rod = U.rod(lean, H)
  K.show(n.rod_pivot, not net); K.show(n.rod, not net); K.show(n.net, net)
  local a = math.rad(rod.turn)
  if not net then
    local r, s = U.ROD, self.scale
    gui.set_position(n.rod_pivot, vmath.vector3(self.ox + rod.x * s, self.oy + (H - rod.y) * s, 0))
    gui.set_rotation(n.rod_pivot, vmath.vector3(0, 0, -rod.turn))
    gui.set_scale(n.rod_pivot, vmath.vector3(-r.scale * s, r.scale * s, 1))
    gui.set_size(n.rod, vmath.vector3(r.w, r.h, 0))
    gui.set_position(n.rod, vmath.vector3(r.w / 2 - r.grip.x, r.grip.y - r.h / 2, 0))
  end
  -- The paw closes a little way up the handle.
  local dx, dy = rod.tip.x - rod.x, rod.tip.y - rod.y
  local len = math.sqrt(dx * dx + dy * dy)
  local px, py = rod.x + dx / len * 34 - 24, rod.y + dy / len * 34 - 14
  if net then px, py = 252, H - 46 end
  K.place(self, n.paw, { x = px - 24, y = py - 24, w = 150, h = 170 })
  K.show(n.paw, true)
  return rod.tip, a
end

local function net_scene(self)
  local n, H = self.upn, self.H
  for i, spec in ipairs(R.NET_SHADOWS) do
    local seconds = self.clock - self.net_started
    local x, y = U.net_point(R.net_shadow_point(spec, seconds), R.SCOOP_SPOT, H)
    shadow(self, n.net_fish[i], x, y, spec.size == "tiny" and 50 or 76, math.cos(seconds / spec.period * math.pi * 2 + spec.phase) < 0)
  end
  local x, y = U.net_point(R.SCOOP_SPOT, R.SCOOP_SPOT, H)
  local w = R.SCOOP_REACH.x * U.NET.across * 2
  oval(self, n.scoop, x, y, w, R.SCOOP_REACH.y * U.NET.down * 2)
  -- The net reaches from the paw to the ring; a scoop dips it. Its handle starts at the picture's left, 119 of 204 down.
  hold(self, 28, true)
  local dip = self.net_dip_until and self.clock < self.net_dip_until
  local hx, hy, tx, ty = 276, H - 20, x, y + (dip and 6 or -34)
  local size = math.sqrt((tx - hx) ^ 2 + (ty - hy) ^ 2) / 130 * self.scale
  gui.set_position(n.net, vmath.vector3(self.ox + hx * self.scale, self.oy + (H - hy) * self.scale, 0))
  gui.set_size(n.net, vmath.vector3(200, 204, 0))
  gui.set_scale(n.net, vmath.vector3(size, -size, 1))
  gui.set_rotation(n.net, vmath.vector3(0, 0, math.deg(math.atan2(hy - ty, tx - hx))))
end

local IN_WATER = { waiting = true, bite = true, reeling = true, landing = true }

-- The water, the line and the rod, every frame.
function M.layout_scene(self)
  local n, s, H, calm = self.upn, self.s, self.H, K.still(self)
  local low = H - 404
  for _, list in ipairs({ n.net_fish, n.rings, n.splashes, n.dashes, n.line, n.glints, n.ambient }) do K.hide(list) end
  K.hide({ n.target, n.scoop, n.event, n.focus, n.float, n.bubble, n.bang, n.bang_edge, n.bang_mark })
  local pop = self.score_at and self.clock - self.score_at < 0.6 and V.score_pop(self.clock - self.score_at, calm) or 1
  if self.score_seen ~= #self.kept then
    if #self.kept > 0 and self.score_seen then self.score_at = self.clock end
    self.score_seen = #self.kept
  end
  K.put_text(self, n.sign_count, tostring(#self.kept), 326, M.sign_y(H) + 23, 20 * pop)
  for i, node in ipairs(n.glints) do
    local g = self.glint_specs and self.glint_specs[i]
    if g then
      local dx, sx, a = V.glint((self.clock - g.delay) / g.duration, calm)
      local w = 34 + 30 * (i % 3)
      oval(self, node, 24 + (i * 61) % 320 + dx * w, low + 176 + (i * 47) % 160, w * sx, 2.6, 0.55 * a)
    end
  end
  for i, node in ipairs(n.ambient) do
    local a = self.ambient_specs and self.ambient_specs[i]
    if a then
      local turn = (self.clock + a.delay) / a.duration * math.pi * 2
      local t = calm and 0 or math.sin(turn)
      shadow(self, node, 60 + i * 62 + t * 46, low + 168 + i * 34 + (calm and 0 or math.cos(turn * 0.7) * 6), 26 + i * 13, not calm and math.cos(turn) < 0)
    end
  end
  for i, node in ipairs(n.splashes) do
    local sp = self.splashes[i]
    local t = sp and (self.clock - sp.at) / sp.dur
    if sp and t < 1 then
      local x, y, k = U.water(sp.p, H)
      local w, h = 74 * k * math.max(0.6, math.min(1.3, sp.scale)), 58 * k * math.max(0.6, math.min(1.3, sp.scale))
      local up = t < 0.55 and 0.2 + 0.8 * t / 0.55 or 1
      K.place(self, node, { x = x - w / 2, y = y + 8 * k - h * 0.86 * up, w = w, h = h * up })
      gui.set_color(node, vmath.vector4(1, 1, 1, t < 0.55 and 1 or 1 - (t - 0.55) / 0.45))
      K.show(node, true)
    end
  end
  K.hide({ n.net, n.rod_pivot, n.rod })
  if K.net_mode(self) then return net_scene(self) end

  local tension = s.reel and s.reel.tension or 0
  local flight = s.phase == "flying" and math.min(1, s.elapsed / G.FLIGHT_SECONDS) or 0
  local tip = hold(self, V.rod_angle(s.phase, s.power, flight, tension))
  if s.phase == "charging" then
    local x, y, k = U.water(G.landing_for_power(s.power), H)
    for i, d in ipairs(P.ellipse_dashes(x, y, 40 * k, 14 * k, #n.dashes, 0.55)) do
      K.place(self, n.dashes[i], { x = d.x - d.w / 2, y = d.y - 1.5, w = d.w, h = 3 })
      gui.set_rotation(n.dashes[i], vmath.vector3(0, 0, -d.turn))
      gui.set_color(n.dashes[i], K.rgb(0xfff8ee, 0.95)); K.show(n.dashes[i], true)
    end
  end
  local progress = s.reel and s.reel.progress or 0
  local x, y, k = U.water({ x = s.landing.x - progress * 0.2 }, H)
  local running = s.phase == "reeling" and s.reel and s.reel.run_active
  if IN_WATER[s.phase] then
    if not calm then
      if s.phase == "waiting" then y = y + math.sin(self.clock * 2.3) * 1.5 + (s.nibble_active and 6 or 0)
      elseif s.phase == "bite" then x, y = x + math.sin(self.clock * 40) * 1.5, y + 7
      elseif running then x = x + math.sin(self.clock * 28) * 4 end
    end
    -- The hooked fish comes in under the float from deeper water.
    if s.armed and s.shadow then
      self.armed_at = self.armed_at or self.clock
      local e = 1 - (1 - math.min(1, (self.clock - self.armed_at) / 1.6)) ^ 3
      local size = (V.SHADOW_W[s.shadow] or V.SHADOW_W.small) * 1000 * k
      local beat = calm and 0 or 4 * math.sin(self.clock * (running and 24 or s.phase == "reeling" and 11 or 3.5))
      shadow(self, n.target, x - 14 * k - 150 * (1 - e), y + 26 * k, size, false, 14 + beat)
    end
    local waiting, churn = s.phase == "waiting" and not s.nibble_active, s.phase == "reeling"
    if waiting or churn then
      for i = 1, waiting and 2 or 3 do
        local period = waiting and 2.8 or 0.75
        local size, alpha = V.ripple(((self.clock + (i - 1) * period / (waiting and 2 or 3)) % period) / period, calm)
        oval(self, n.rings[i], x, y + 9 * k, 74 * k * size, 24 * k * size, alpha)
      end
    end
  else self.armed_at = nil end
  if s.phase == "bite" then
    oval(self, n.focus, x, y, 1170, 1170, calm and 1 or math.min(1, (s.bite_elapsed or 0) / 0.16))
  end
  local event = s.phase == "bite" and (s.bite_elapsed or 0) / 0.52 or s.nibble_active and (s.nibble_elapsed or 0) / 0.52 or nil
  if event and (calm or event < 1) then
    local size, alpha = V.event_ring(event, calm)
    oval(self, n.event, x, y + 9 * k, 50 * k * size, 18 * k * size, alpha)
  end

  -- The float: on its way out or in, on the water, or hanging from the rod until the next cast.
  local hanging = not IN_WATER[s.phase] and s.phase ~= "flying"
  if hanging then
    x, y, k = tip.x + (calm and 0 or math.sin(self.clock * 1.6) * 3), tip.y + (s.phase == "charging" and 26 or 52), 0.85
  elseif s.phase == "flying" then
    local e = 1 - (1 - flight) ^ 3
    x, y, k = tip.x + (x - tip.x) * e, tip.y + (y - tip.y) * e - 50 * math.sin(math.pi * flight), 0.85
  elseif s.phase == "landing" then
    local e = math.min(1, (s.elapsed or 0) / 0.5)
    x, y = x + (tip.x - x) * e, y + (tip.y + 40 - y) * e
  end
  local hook = hanging or s.phase == "flying"
  local w = 30 * k
  gui.play_flipbook(n.float, hook and "fish-float-hook" or "fish-float")
  K.place(self, n.float, { x = x - w / 2, y = y - w / 2, w = w, h = w * (hook and 124 or 80) / 84 })
  K.show(n.float, true)
  local ex, ey = x, y - w * 0.46
  local sag = (hanging or s.phase == "bite") and 0 or s.phase == "reeling" and 10 * (1 - tension) or 22
  local r, g, b = V.line_colour(tension)
  local shake = V.line_shake(self.clock, running, calm)
  local function at(t)
    return tip.x + (ex - tip.x) * t, tip.y + (ey - tip.y) * t + sag * 4 * t * (1 - t) / 2
  end
  local ax, ay = at(0)
  for i, seg in ipairs(n.line) do
    local zx, zy = at(i / #n.line)
    local len = math.sqrt((zx - ax) ^ 2 + (zy - ay) ^ 2)
    K.place(self, seg, { x = (ax + zx - len - 0.6) / 2 + shake, y = (ay + zy) / 2 - 1, w = len + 0.6, h = 1.8 + tension * 1.4 })
    gui.set_rotation(seg, vmath.vector3(0, 0, math.deg(math.atan2(ay - zy, zx - ax))))
    gui.set_color(seg, vmath.vector4(r, g, b, 0.95)); K.show(seg, true)
    ax, ay = zx, zy
  end
  if s.reel and s.reel.treasure_revealed and not s.reel.treasure_grabbed then oval(self, n.bubble, x + 44, y - 20, 50, 50) end
  if s.phase == "bite" then
    local d = 56 + (calm and 0 or math.sin(self.clock * 14))
    oval(self, n.bang_edge, x - 52, y - 44, d, d); oval(self, n.bang, x - 52, y - 44, d - 6, d - 6)
    K.put_text(self, n.bang_mark, "!", x - 52, y - 42, 38)
  end
end

-- The catch card on its own page, with its buttons under it. v: the reveal; extra: what else it earned.
function M.layout_card(self, v, o)
  local H = self.H
  local m = math.min(1, H / 396)
  local ox = (U.W - 366 * m) / 2
  local function X(x) return ox + x * m end
  K.place(self, self.dim, { x = 0, y = 0, w = U.W, h = H }); K.show(self.dim, true)
  K.place(self, self.card_water, { x = 0, y = 0, w = U.W, h = H })
  gui.set_color(self.card_water, K.rgb(0xffffff, 0.42)); K.show(self.card_water, true)
  local card = { x = X(10), y = 10 * m, w = 346 * m, h = 242 * m }
  self.boxes.card = card
  K.skin(self, self.card, "box_cream", card)
  local catch = V.catch_of(v.species, v.variant)
  K.place_art(self, self.card_art_frame, "card-wood", X(95), 104 * m, 164 * m, 140 * m)
  K.place_art(self, self.catch_art, "catch-" .. catch.id, X(95), 90 * m, 82 * m, 88 * m)
  local function words(n, s, x, y, px, color, pivot, wrap)
    gui.set_pivot(n, pivot or gui.PIVOT_W); gui.set_color(n, K.rgb(color))
    K.put_text(self, n, s, X(x), y * m, px * m, wrap and wrap * m)
  end
  K.place_art(self, self.card_fish_icon, "icon-fish", X(186), 36 * m, 15 * m, 15 * m)
  words(self.card_kicker, "YOU CAUGHT", 198, 36, 13, 0x7a2a3a)
  words(self.catch_name, catch.name, 178, 62, 24, 0x3a2418)
  local nw = K.width_of(self, self.catch_name) / m
  if nw > 166 then words(self.catch_name, catch.name, 178, 62, 24 * 166 / nw, 0x3a2418) end
  words(self.catch_size, ("%.1f cm"):format(v.size_cm or 0), 178, 88, 16, 0x6a4a3a)
  if v.trophy then
    K.place_art(self, self.crown, "trophy-crown", X(178) + K.width_of(self, self.catch_size) + 12 * m, 88 * m, 15 * m, 18 * m)
    gui.set_color(self.crown, K.rgb(0xc99528))
  end
  local cx, cy = 178, 102
  local function chip(pill, n, label, color, ink)
    words(n, label, 0, 0, 14, ink, gui.PIVOT_CENTER)
    local w = K.width_of(self, n) / m + 18
    if cx > 178 and cx + w > 346 then cx, cy = 178, cy + 29 end
    K.place_round(self, pill, { x = X(cx), y = cy * m, w = w * m, h = 24 * m }, 12 * m)
    gui.set_color(pill, K.rgb(color)); K.show(pill, true)
    words(n, label, cx + w / 2, cy + 12, 14, ink, gui.PIVOT_CENTER)
    cx = cx + w + 6
  end
  chip(self.variant_pill, self.variant, o.variant, 0xf7d97a, 0x3a2418)
  chip(self.tier_pill, self.tier, o.tier, 0xd8ecd0, 0x2f4a1f)
  if not v.guest then chip(self.pearl_pill, self.pearl_count, "In your bucket", 0xf3c2d6, 0x5a1a28) end
  if o.extra ~= "" then
    local junk = v.treasure and v.treasure.kind == "junk"
    if junk then K.place_art(self, self.treasure_icon, T.treasure_art(v.treasure), X(36), 204 * m, 18 * m, 18 * m) end
    words(self.breakdown, o.extra, junk and 52 or 28, 194, 14, 0x8a6a50, gui.PIVOT_NW, junk and 288 or 312)
  end
  local function pill(plate, n, skin, label, x, y, w, h, px)
    local r = { x = X(x), y = y * m, w = w * m, h = h * m }
    K.skin_plate(self, plate, skin, r, true)
    words(n, label, x + w / 2, y + h * 0.44, px, K.INK, gui.PIVOT_CENTER)
    return r
  end
  self.boxes.bank = pill(self.bank, self.bank_label, "btn_pill_pink", "Fish again", 18, 264, 330, 58, 21)
  local row = {}
  if not v.guest then row[#row + 1] = { "journal", self.card_journal_plate, self.card_journal_label, "Journal" } end
  if Share.available() then row[#row + 1] = { "share", self.card_share_plate, self.card_share_label, self.share_note or "Share" } end
  if o.can_chain then row[#row + 1] = { "use_bait", self.card_chain, self.card_chain_label, self.chaining and "Hooking…" or "Use as bait" } end
  local w = (330 - 8 * (#row - 1)) / math.max(1, #row)
  for i, b in ipairs(row) do
    self.boxes[b[1]] = pill(b[2], b[3], "btn_pill_cream", b[4], 18 + (i - 1) * (w + 8), 330, w, 52, #row > 2 and 14 or 17)
  end
  return card
end

return M
