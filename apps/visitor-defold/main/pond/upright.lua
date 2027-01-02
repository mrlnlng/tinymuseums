-- Draws fishing in an upright window for main/pond/fishing.gui_script: the pond from its edge, the rod in the visitor's
-- paw, and the catch card. Where things are: lua/pondupright.lua.
local U = require "lua.pondupright"
local G = require "lua.pondgame"
local Cinema = require "lua.pondcinema"
local V = require "lua.pondview"
local R = require "lua.pondrisk"
local T = require "lua.pondtables"
local Share = require "lua.share"
local Letters = require "lua.letters"
local M = {}

local LINE = 16
-- The designer's layout: x, then how far down the water (0 shore, 1 deep) or from the painting's top, then the width.
local SPARKLES = { { 246, 112, 24, 3 }, { 84, 208, 18, 3.8 }, { 340, 176, 20, 2.6 }, { 300, 236, 16, 3.4 } } -- and seconds
local PADS = { { "ripples", -38, 0.40, 126 }, { "plain", 186, 0.07, 62, true }, { "ripples", 322, 0.30, 104, true }, { "ripples", 168, 0.79, 112 } }
local FISH = { { "a", 112, 0.30, 62, 9 }, { "c", 262, 0.42, 74, 11 }, { "d", 196, 0.66, 92, 13 }, { "b", 34, 0.60, 58, 10 } }
local SHAPE = { a = 224 / 332, b = 297 / 364, c = 262 / 353, d = 164 / 466 }
local HOOKED = 2 -- the fish that bites
local PLUM = 0x4a1826
local K -- the fishing view's own drawing functions

local function art(self, name) return K.node(self, "upright", name) end

-- Called while the view is built, after everything in the water and before its words and cards.
function M.build(self, kit)
  K = kit
  local n = { sparkles = {}, fish = {}, pads = {}, net_fish = {}, rings = {}, splashes = {}, line = {} }
  self.upn = n
  n.first = #self.all + 1
  n.back = art(self, "up-back")
  for i = 1, #SPARKLES do n.sparkles[i] = art(self, "up-sparkle") end
  n.hanging = K.node(self, "fish", "fish-pond-sign")
  for i, f in ipairs(FISH) do n.fish[i] = art(self, "up-fish-" .. f[1]) end
  for i = 1, #R.NET_SHADOWS do n.net_fish[i] = art(self, "up-fish-a") end
  for i, p in ipairs(PADS) do n.pads[i] = art(self, p[1] == "plain" and "up-lily" or "up-lily-ripples") end
  n.stump = art(self, "up-stump")
  n.count = K.node(self, "fish", "fish-count-sign")
  n.count_fish = K.node(self, "fish")
  n.count_number, n.count_word = K.text(self, "hand", K.rgb(PLUM)), K.text(self, "body", K.rgb(PLUM))
  n.scoop = K.node(self, "fish", "scoop-spot")
  for i = 1, 3 do n.rings[i] = K.node(self, "fish", "ring") end
  for i = 1, #self.splash_nodes do n.splashes[i] = art(self, "up-splash") end
  for i = 1, LINE do n.line[i] = K.node(self) end
  n.splash = art(self, "up-splash")
  n.reel_cinema = K.cinema_pool(self, 26)
  n.float = art(self, "up-bobber")
  n.treasure = K.node(self, "fish", "bubble")
  n.net = K.node(self, "fish", "fish-net")
  gui.set_pivot(n.net, gui.PIVOT_W)
  n.rod = art(self, "up-rod")
  n.paw = art(self, "up-paw-bunny")
  n.bubble = art(self, "up-bubble")
  n.grass = art(self, "up-grass")
  n.last = #self.all
end

function M.hide(self)
  local n = self.upn
  for i = n.first, n.last do gui.set_enabled(self.all[i], false) end
  for node, was in pairs({ [self.card_art_frame] = { "fishing_ui", "card-wood" }, [self.dim] = { "fish", "reveal-dim" }, [self.card_water] = { "fishing_water", "water" }, [self.close] = { "ui", "close" }, [self.gear] = { "ui", "settings" },
    [self.d_reel_track] = { "fishing_ui", "balance-frame" }, [self.d_meter_zone] = { "fishing_ui", "balance-zone" },
    [self.d_reel_art] = { "fishing_ui", "balance-marker" } }) do
    gui.set_texture(node, was[1])
    if was[2] then gui.play_flipbook(node, was[2]) end
  end
  for node, font in pairs({ [self.tut_title] = "ui", [self.d_button_label] = "ui", [self.card_kicker] = "ui", [self.catch_name] = "ui", [self.bank_label] = "ui", [self.card_share_label] = "ui", [self.card_journal_label] = "ui", [self.card_chain_label] = "ui",
    [self.variant] = "ui", [self.pearl_count] = "ui" }) do gui.set_font(node, font) end
  gui.set_color(self.tut_title, K.rgb(0xc22252)); gui.set_color(self.tut_note, K.rgb(0x6d402e))
  gui.set_color(self.dim, K.rgb(0xffffff))
  gui.set_rotation(self.d_button_icon, vmath.vector3())
  gui.move_below(self.card_water, self.card_edge); gui.move_below(self.dim, self.card_water)
end

-- What stays put: laid out when the window changes.
function M.layout_frame(self)
  local n, up, H = self.upn, self.up, self.H
  local function put(node, x, y, w, h) K.place(self, node, { x = x, y = y, w = w, h = h }); K.show(node, true) end
  -- A window wider than the pond shows all of it a little larger; one taller than the painting, more of its water.
  local wide, side, o = U.W + 2 * up.side, -up.side, up.o
  put(n.back, side, o, wide, math.max(874, H - 40 - o))
  put(n.grass, side, H - math.min(0, up.bottom - 34) - wide * 430 / 1206, wide, wide * 430 / 1206)
  put(n.hanging, 126, up.top - 54, 150, 127)
  for i, p in ipairs(PADS) do
    put(n.pads[i], p[2], up.shore + p[3] * (up.deep - up.shore), p[4], p[4] * (p[1] == "plain" and 204 / 330 or 245 / 390))
    gui.set_scale(n.pads[i], vmath.vector3(p[5] and -1 or 1, 1, 1))
  end
  put(n.stump, 8, 262 + o, 78, 78 * 269 / 330)
  -- The sign leans: today's fish (the one Wade's letter asks for), and how many were caught.
  put(n.count, 286, 158 + o, 104, 121)
  K.place_art(self, n.count_fish, "catch-" .. Letters.VALUES.fish_of_the_day, 316, 187 + o, 38, 44)
  for _, node in ipairs({ n.count_fish, n.count_number, n.count_word }) do gui.set_rotation(node, vmath.vector3(0, 0, -6)) end
  local kind = self.look and self.look.kind or "bunny"
  if not pcall(gui.play_flipbook, n.paw, "up-paw-" .. kind) then gui.play_flipbook(n.paw, "up-paw-bunny") end
  for node, name in pairs({ [self.close] = "up-close", [self.gear] = "up-gear", [self.d_reel_track] = "up-bar",
    [self.d_meter_zone] = "up-zone", [self.d_reel_art] = "up-marker" }) do
    gui.set_texture(node, "upright"); gui.play_flipbook(node, name)
  end
  gui.set_slice9(self.d_reel_track, vmath.vector4()); gui.set_scale(self.d_reel_track, vmath.vector3(1, 1, 1))
  -- A catch dims the pond and leaves the banner and the reel bright.
  gui.move_above(self.dim, n.grass); gui.move_above(self.card_water, self.dim)
  K.probe(("TM_FISH upright scale=%.4f button=%.1f,%.1f side=%.1f"):format(up.f, 322, up.low - 70, up.side))
end

local function oval(self, n, x, y, w, h, alpha)
  K.place(self, n, { x = x - w / 2, y = y - h / 2, w = w, h = h })
  if alpha then local c = gui.get_color(n); c.w = alpha; gui.set_color(n, c) end
  K.show(n, true)
end

-- The paw closes on the handle of the rod, or of the net.
local function hold(self, rod, drop)
  local n, up = self.upn, self.up
  drop = drop or 0
  local k, x, y = up.tall and 1 or 108 / 128, rod.x - drop * .27, rod.y + drop
  K.place(self, n.rod, { x = rod.middle.x - rod.w / 2 - drop * .27, y = rod.middle.y - rod.h / 2 + drop, w = rod.w, h = rod.h })
  gui.set_rotation(n.rod, vmath.vector3(0, 0, -rod.turn))
  K.place(self, n.paw, { x = x - 3 - 112 * k, y = y - 2 - 55 * k, w = 190 * k, h = 260 * k })
  K.show(n.paw, true)
end

local function net_scene(self)
  local n, H = self.upn, self.H
  local seconds = self.clock - self.net_started
  for i, spec in ipairs(R.NET_SHADOWS) do
    local x, y = U.net_point(R.net_shadow_point(spec, seconds), R.SCOOP_SPOT, self.up)
    local w = spec.size == "tiny" and 50 or 76
    oval(self, n.net_fish[i], x, y, w, w * SHAPE.a)
    gui.set_scale(n.net_fish[i], vmath.vector3(math.cos(seconds / spec.period * math.pi * 2 + spec.phase) < 0 and 1 or -1, 1, 1))
  end
  local x, y = U.net_point(R.SCOOP_SPOT, R.SCOOP_SPOT, self.up)
  oval(self, n.scoop, x, y, R.SCOOP_REACH.x * U.NET.across * 2, R.SCOOP_REACH.y * U.NET.down * 2)
  -- The net reaches from the paw to the ring; a scoop dips it. Its handle starts at the picture's left, 119 of 204 down.
  local rod = U.rod(self.s, 0, self.up)
  hold(self, rod)
  local dip = self.net_dip_until and self.clock < self.net_dip_until
  local hx, hy, tx, ty = rod.x - 6, rod.y + 24, x, y + (dip and 6 or -34)
  local size = math.sqrt((tx - hx) ^ 2 + (ty - hy) ^ 2) / 130 * self.scale
  gui.set_position(n.net, vmath.vector3(self.ox + hx * self.scale, self.oy + (H - hy) * self.scale, 0))
  gui.set_size(n.net, vmath.vector3(200, 204, 0))
  gui.set_scale(n.net, vmath.vector3(size, -size, 1))
  gui.set_rotation(n.net, vmath.vector3(0, 0, math.deg(math.atan2(hy - ty, tx - hx))))
  K.show(n.net, true)
end

local IN_WATER = { waiting = true, bite = true, reeling = true, landing = true }

-- The water, the line and the rod, every frame.
function M.layout_scene(self)
  local n, s, up, calm = self.upn, self.s, self.up, K.still(self)
  for _, list in ipairs({ n.net_fish, n.rings, n.splashes, n.line, n.fish }) do K.hide(list) end
  K.hide({ n.scoop, n.float, n.bubble, n.splash, n.treasure, n.net, n.rod, n.paw })
  -- 0 to 1 and back, every `seconds`.
  local function sway(seconds) return calm and 0 or (1 - math.cos(self.clock / seconds * math.pi * 2)) / 2 end
  local pop = self.score_at and self.clock - self.score_at < 0.6 and V.score_pop(self.clock - self.score_at, calm) or 1
  if self.score_seen ~= #self.kept then
    if #self.kept > 0 and self.score_seen then self.score_at = self.clock end
    self.score_seen = #self.kept
  end
  K.put_text(self, n.count_number, tostring(#self.kept), 362, 185 + up.o, 24 * pop)
  K.put_text(self, n.count_word, "caught", 360, 204 + up.o, 13)
  for i, k in ipairs(SPARKLES) do
    local t = sway(k[4])
    local w = k[3] * (1 - 0.4 * t)
    oval(self, n.sparkles[i], k[1] + k[3] / 2, k[2] + up.o + k[3] * 0.45, w, w * 110 / 122, 1 - 0.55 * t)
  end
  for i, node in ipairs(n.splashes) do
    local sp = self.splashes[i]
    local t = sp and (self.clock - sp.at) / sp.dur
    if sp and t < 1 then
      local x, y, k = U.water(sp.p, up)
      k = k * math.max(0.6, math.min(1.3, sp.scale))
      local rise = t < 0.55 and 0.2 + 0.8 * t / 0.55 or 1
      K.place(self, node, { x = x - 46 * k, y = y + 31 * k - 73 * k * rise, w = 92 * k, h = 73 * k * rise })
      gui.set_color(node, vmath.vector4(1, 1, 1, t < 0.55 and 1 or 1 - (t - 0.55) / 0.45))
      K.show(node, true)
    end
  end
  if K.net_mode(self) then
    K.finish_pool(n.reel_cinema)
    return net_scene(self)
  end

  if s.phase == "reveal" and self.reveal_fx then
    K.finish_pool(n.reel_cinema)
    local u = math.max(0, math.min(1, (self.clock - self.reveal_at) / .38))
    if u < 1 and not calm then
      local rod = U.rod(s, 0, up, nil, K.first_person(self))
      hold(self, rod, (1 - (1 - u) ^ 2) * self.H * .47)
      K.show(n.rod, true)
    end
    return
  end

  local tension, progress = s.reel and s.reel.tension or 0, s.reel and s.reel.progress or 0
  local flight = s.phase == "flying" and math.min(1, s.elapsed / G.FLIGHT_SECONDS) or 0
  local pose, style
  if not calm and s.reel and (s.phase == "reeling" or s.phase == "landing") then
    style = K.reel_style(self)
    pose = Cinema.reel_pose(style, progress, s.landing)
  end
  local first = K.first_person(self)
  local rod = U.rod(s, flight, up, pose and -pose.lean * .9, first)
  hold(self, rod); K.show(n.rod, true)
  local tip = rod.tip
  local x, y, k = U.water({ x = s.landing.x - progress * 0.2 }, up)
  -- Ease the float and its effects into the wider composition together.
  local enter = math.min(1, progress / .15)
  enter = enter * enter * (3 - 2 * enter)
  local function point(p)
    local sx, sy = U.water(p, up)
    local px, py = U.reel_point(p, s.landing, progress, up, first)
    return sx + (px - sx) * enter, sy + (py - sy) * enter
  end
  if pose then
    x, y = point(pose)
    local age = s.phase == "landing" and (self.clock - (self.land_fx_at or self.clock)) or 0
    Cinema.reel_layer(n.reel_cinema.paint, style, progress, s.landing, point, Cinema.reel_unit(self.W, self.H, true), age)
  end
  K.finish_pool(n.reel_cinema)
  local running = s.phase == "reeling" and s.reel and s.reel.run_active
  local in_water = IN_WATER[s.phase]
  local hooked = in_water and s.armed and s.shadow
  if hooked then self.armed_at = self.armed_at or self.clock elseif not in_water then self.armed_at = nil end
  for i, f in ipairs(FISH) do
    local w, fx, fy = f[4], f[2] - 26 * sway(f[5]), up.shore + f[3] * (up.deep - up.shore)
    if i == HOOKED and hooked then -- it comes in under the bobber, as large as the fish that bites
      local e = 1 - (1 - math.min(1, (self.clock - self.armed_at) / 1.6)) ^ 3
      local size = math.max(46, math.min(120, (V.SHADOW_W[s.shadow] or V.SHADOW_W.small) * 1000)) * k
      local beat = calm and 0 or 2 * math.sin(self.clock * (running and 24 or 11))
      w, fx, fy = w + (size - w) * e, fx + (x - 4 - fx) * e, fy + (y + 12 + beat - fy) * e
    end
    oval(self, n.fish[i], fx + w / 2, fy + w * SHAPE[f[1]] / 2, w, w * SHAPE[f[1]])
  end
  if in_water and not calm then
    if s.phase == "waiting" then y = y - 4 * sway(2.4) + (s.nibble_active and 7 or 0)
    elseif s.phase == "bite" then y = y + 11 * sway(0.35)
    elseif running then x = x + math.sin(self.clock * 28) * 4 end
  end
  if s.phase == "waiting" or s.phase == "reeling" then
    local _, still_y = U.water({ x = s.landing.x - progress * 0.2 }, up)
    for i, r in ipairs({ { 24, 7, 0.9 }, { 38, 12, 0.55 } }) do
      local grow = 1 + (s.phase == "reeling" and 0.25 * sway(0.75) or 0.08 * sway(2.4))
      oval(self, n.rings[i], x, still_y + 12, 2 * r[1] * k * grow, 2 * r[2] * k * grow, r[3])
    end
  end

  -- The bobber: on its way out or in, on the water, or hanging from the rod until the next cast.
  local hanging = not in_water and s.phase ~= "flying"
  if hanging then
    x, y, k = tip.x + 2 + (calm and 0 or math.sin(self.clock * 1.6) * 2), tip.y + 46, 1
  elseif s.phase == "flying" then
    local e = 1 - (1 - flight) ^ 3
    x, y, k = tip.x + (x - tip.x) * e, tip.y + (y - tip.y) * e - 50 * math.sin(math.pi * flight), 1
  elseif s.phase == "landing" and not pose then
    local e = math.min(1, (s.elapsed or 0) / 0.5)
    x, y, k = x + (tip.x - x) * e, y + (tip.y + 46 - y) * e, 1
  end
  if s.phase == "bite" then
    K.place(self, n.splash, { x = x - 47, y = y - 42, w = 92, h = 73 }); K.show(n.splash, true)
  end
  gui.play_flipbook(n.float, in_water and "up-bobber-in" or "up-bobber")
  K.place(self, n.float, { x = x - 20 * k, y = y - 22 * k, w = 40 * k, h = (in_water and 37 or 66) * k })
  local depth = pose and pose.depth or 0
  gui.set_color(n.float, K.rgb(0xffffff, 1 - depth * .92))
  K.show(n.float, true)

  -- The line: straight from the reel to the tip, then to the bobber, slack while nothing pulls.
  local ex, ey = x, y - (in_water and 20 or 18) * k
  local bx, by = (tip.x + ex) / 2, (tip.y + ey) / 2
  if in_water then
    local slack, taut = math.max(tip.y, ey) + 12, math.max(tip.y, ey) - 14
    bx = bx + 6
    by = s.phase == "bite" and taut or s.phase == "reeling" and slack + (by - slack) * tension or slack
  end
  local r, g, b = V.line_colour(tension)
  if pose and pose.wrap and tension < G.DANGER_TENSION then
    r, g, b = 1 - pose.wrap * .24, 1, 1 - pose.wrap * .35
  end
  local shake = V.line_shake(self.clock, running, calm)
  local thick = (pose and 3.1 or 2) + tension * 1.2
  local ax, ay = rod.reel.x, rod.reel.y
  for i, seg in ipairs(n.line) do
    local t = (i - 1) / (#n.line - 1)
    local zx = (1 - t) ^ 2 * tip.x + 2 * t * (1 - t) * bx + t * t * ex
    local zy = (1 - t) ^ 2 * tip.y + 2 * t * (1 - t) * by + t * t * ey
    if pose and pose.wrap then
      local lx, ly = point({ x = pose.lx, y = pose.ly })
      local pull = math.sin(math.pi * t) ^ 2 * pose.wrap
      zx = zx + (lx - (tip.x + 2 * bx + ex) / 4) * pull
      zy = zy + (ly - (tip.y + 2 * by + ey) / 4) * pull
    end
    local len = math.sqrt((zx - ax) ^ 2 + (zy - ay) ^ 2)
    K.place(self, seg, { x = (ax + zx - len - 0.6) / 2 + shake, y = (ay + zy - thick) / 2, w = len + 0.6, h = thick })
    gui.set_rotation(seg, vmath.vector3(0, 0, math.deg(math.atan2(ay - zy, zx - ax))))
    gui.set_color(seg, tension > 0 and vmath.vector4(r, g, b, 1) or vmath.vector4(1)); K.show(seg, true)
    ax, ay = zx, zy
  end
  if s.reel and s.reel.treasure_revealed and not s.reel.treasure_grabbed then oval(self, n.treasure, x + 44, y - 20, 50, 50) end
  if s.phase == "bite" then K.place(self, n.bubble, { x = x - 24, y = y - 84 - 4 * sway(0.4), w = 48, h = 56 }); K.show(n.bubble, true) end
end

-- The banner: two lines in the middle, shrunk to fit; a long second one takes two rows. lift: the reel's progress is under them.
function M.layout_hint(self, r, title, note, lift)
  local plate, cx, room = self.tut.fill, r.x + r.w / 2, r.w - 28
  gui.set_texture(plate, "upright"); gui.play_flipbook(plate, "up-hint")
  gui.set_slice9(plate, vmath.vector4()); gui.set_scale(plate, vmath.vector3(1, 1, 1)); gui.set_color(plate, vmath.vector4(1))
  K.place(self, plate, r); K.show(plate, true)
  gui.set_font(self.tut_title, "hand"); gui.set_color(self.tut_title, K.rgb(0x8e2340)); gui.set_color(self.tut_note, K.rgb(PLUM))
  local function line(n, s, y, px, wrap)
    K.put_text(self, n, s, 0, y, px)
    local k = wrap and 1 or math.min(1, room / K.width_of(self, n))
    K.put_text(self, n, s, wrap and r.x + 14 or cx - K.width_of(self, n) * k / 2, y, px * k, wrap)
  end
  K.put_text(self, self.tut_note, note or "", 0, 0, 15)
  local rows = K.width_of(self, self.tut_note) > room * 1.3
  lift = lift and 4 or 0
  line(self.tut_title, title, r.y + (rows and 15 or 20) - lift, rows and 16 or 19)
  line(self.tut_note, note or "", r.y + (rows and 37 or 40) - lift, rows and 12 or 15, rows and room or nil)
end

-- The reel: its face with a word on it, or the turning handle while a line is out.
function M.layout_reel(self, r, st, label, turning)
  local k = r.w / 136
  local lit = st.pressed and 0.92 or 1
  local colour = vmath.vector4(lit, lit, lit, 1)
  gui.set_texture(self.d_button, "upright"); gui.play_flipbook(self.d_button, turning and "up-reel-base" or "up-reel")
  gui.set_slice9(self.d_button, vmath.vector4()); gui.set_scale(self.d_button, vmath.vector3(1, 1, 1))
  K.place(self, self.d_button, r); gui.set_color(self.d_button, colour); K.show(self.d_button, true)
  K.show(self.d_button_icon, turning); K.show(self.d_button_label, not turning); K.show(self.d_button_sub, false)
  if turning then -- about its screw, 12, 58 in the 74 x 72 handle
    local hx, hy, a = r.x + 68 * k, r.y + 69 * k, math.rad(self.reel_turn or 0)
    local dx, dy = 25 * k, -22 * k
    gui.set_texture(self.d_button_icon, "upright"); gui.play_flipbook(self.d_button_icon, "up-handle")
    gui.set_scale(self.d_button_icon, vmath.vector3(1, 1, 1))
    K.place(self, self.d_button_icon, { x = hx + dx * math.cos(a) - dy * math.sin(a) - 37 * k,
      y = hy + dx * math.sin(a) + dy * math.cos(a) - 36 * k, w = 74 * k, h = 72 * k })
    gui.set_rotation(self.d_button_icon, vmath.vector3(0, 0, -(self.reel_turn or 0)))
    gui.set_color(self.d_button_icon, colour)
  else
    gui.set_font(self.d_button_label, "hand")
    gui.set_pivot(self.d_button_label, gui.PIVOT_CENTER); gui.set_color(self.d_button_label, K.rgb(0x5e1b2d))
    K.put_text(self, self.d_button_label, label, r.x + 68 * k, r.y + 66 * k, 24 * k)
    local w = K.width_of(self, self.d_button_label)
    if w > 64 * k then K.put_text(self, self.d_button_label, label, r.x + 68 * k, r.y + 66 * k, 24 * k * 64 * k / w) end
  end
end

-- The power bar: 200 px of water from 10 px under its top, filling from the bottom. While reeling it holds the tension.
function M.layout_meter(self, r, meter)
  K.place(self, self.d_reel_track, r); K.show(self.d_reel_track, true)
  local function y(v) return r.y + 10 + (1 - v) * 200 end
  local function band(n, lo, hi, color)
    K.place(self, n, { x = r.x + 6, y = y(hi), w = 17, h = y(lo) - y(hi) })
    if color then gui.set_color(n, K.rgb(color)) end
    K.show(n, true)
  end
  if meter.danger then band(self.d_meter_danger, meter.danger, 1, 0xd52f45) end
  band(self.d_meter_zone, meter.low, meter.high)
  if meter.treasure then band(self.d_meter_treasure, G.GOLD_BAND.low, G.GOLD_BAND.high, 0xffcc5c) end
  K.place(self, self.d_reel_art, { x = r.x - 3.5, y = y(meter.value) - 8.15, w = 36, h = 16.3 }); K.show(self.d_reel_art, true)
end

-- The catch in its frame over the dimmed pond, with its buttons under it. v: the reveal; o: what else it earned.
function M.layout_card(self, v, o)
  local H, up = self.H, self.up
  -- A short window has no room for two rows of buttons between the frame and the reel: there they are one row.
  local y = up.tall and 262 or 128
  local room = up.low - 139 - (y + 268)
  local short = room < 104
  if short then y = math.min(y, up.low - 139 - 268 - 52) end
  local full = { x = -up.side, y = 0, w = U.W + 2 * up.side, h = H }
  K.place(self, self.dim, full); K.show(self.dim, true)
  gui.set_texture(self.dim, "fish"); gui.play_flipbook(self.dim, "white"); gui.set_color(self.dim, K.rgb(0x1a3a54, 0.5))
  gui.set_texture(self.card_water, "upright"); gui.play_flipbook(self.card_water, "up-glow")
  K.place(self, self.card_water, { x = -49, y = y - 116, w = 500, h = 500 })
  gui.set_color(self.card_water, K.rgb(0xffffff)); K.show(self.card_water, true)
  gui.move_above(self.close, nil) -- the way out stays in sight
  K.hide({ self.stamps.shadow, self.stamps.edge, self.stamps.fill, self.stamps_icon, self.stamps_count })
  for _, c in ipairs(self.chips) do K.hide({ c.plate.shadow, c.plate.edge, c.plate.fill, c.icon, c.label }) end
  local card = { x = 62, y = y, w = 278, h = 268 }
  self.boxes.card = card
  gui.set_texture(self.card_art_frame, "upright"); gui.play_flipbook(self.card_art_frame, "up-card")
  K.place(self, self.card_art_frame, { x = 62, y = y - 14, w = 278, h = 282 }); K.show(self.card_art_frame, true)
  gui.move_above(self.card_kicker, self.card_art_frame)
  local function words(n, s, x, ty, px, color, room, wrap)
    gui.set_pivot(n, gui.PIVOT_CENTER); gui.set_color(n, K.rgb(color))
    K.put_text(self, n, s, x, ty, px, wrap)
    local w = room and K.width_of(self, n) or 0
    if room and w > room then K.put_text(self, n, s, x, ty, px * room / w) end
  end
  -- With more to say under it, the fish and its name move up a little.
  local more = o.extra ~= "" and 14 or 0
  local catch = V.catch_of(v.species, v.variant)
  K.place_art(self, self.catch_art, "catch-" .. catch.id, 201, y + 92 - more, 92 - more, 124)
  gui.set_font(self.card_kicker, "hand"); gui.set_font(self.catch_name, "hand")
  words(self.card_kicker, v.is_new_species and "New catch!" or "Nice catch!", 201, y + 9, 23, PLUM)
  words(self.catch_name, catch.name, 201, y + 160 - more * 1.5, 27, PLUM, 208)
  words(self.catch_size, ("%.1f cm"):format(v.size_cm or 0), 201, y + 190 - more * 1.7, 17, PLUM)
  if v.trophy then
    K.place_art(self, self.crown, "trophy-crown", 201 + K.width_of(self, self.catch_size) / 2 + 14, y + 190 - more * 1.7, 15, 18)
    gui.set_color(self.crown, K.rgb(0xc99528))
  end
  local chips, total = { { self.variant_pill, self.variant, o.variant, 0xf7d97a, 0x3a2418 }, { self.tier_pill, self.tier, o.tier, 0xd8ecd0, 0x2f4a1f } }, -6
  if not v.guest then chips[3] = { self.pearl_pill, self.pearl_count, "In your bucket", 0xf3c2d6, 0x5a1a28 } end
  for _, c in ipairs(chips) do
    gui.set_font(c[2], "body")
    words(c[2], c[3], 201, 0, 12, c[5]); c.w = K.width_of(self, c[2]) + 16
    total = total + c.w + 6
  end
  local cy = y + 219 - more * 2
  local cx, fit = 201 - math.min(206, total) / 2, math.min(1, 206 / total)
  for _, c in ipairs(chips) do
    local w = c.w * fit
    K.place_round(self, c[1], { x = cx, y = cy - 11, w = w, h = 22 }, 11)
    gui.set_color(c[1], K.rgb(c[4])); K.show(c[1], true)
    words(c[2], c[3], cx + w / 2, cy, 12 * fit, c[5])
    cx = cx + w + 6 * fit
  end
  if more > 0 then words(self.breakdown, o.extra, 201, y + 222, #o.extra > 70 and 10 or 12, 0x6e4a3a, nil, 204) end

  local row = { { "bank", self.bank, self.bank_label, "Fish again" } }
  if Share.available() then row[#row + 1] = { "share", self.card_share_plate, self.card_share_label, self.share_note or "Share" } end
  if not v.guest then row[#row + 1] = { "journal", self.card_journal_plate, self.card_journal_label, "Journal" } end
  if o.can_chain then row[#row + 1] = { "use_bait", self.card_chain, self.card_chain_label, self.chaining and "Hooking…" or "Use as bait" } end
  local function pills(from, to, py, h, px)
    local w = math.min(260, (374 - 8 * (to - from)) / (to - from + 1))
    local x = 201 - (w * (to - from + 1) + 8 * (to - from)) / 2
    for i = from, to do
      local b, r = row[i], { x = x + (i - from) * (w + 8), y = py, w = w, h = h }
      K.skin_plate(self, b[2], i == 1 and "btn_pill_pink" or "btn_pill_cream", r, true)
      gui.set_font(b[3], "hand")
      words(b[3], b[4], r.x + w / 2, py + h * 0.45, px, K.INK, w - 18)
      self.boxes[b[1]] = r
    end
  end
  if short then pills(1, #row, y + 268 + 4, 46, 16)
  else
    local gap = math.min(16, (room - 98) / 2)
    pills(1, 1, y + 268 + gap, 52, 20)
    if #row > 1 then pills(2, #row, y + 268 + gap + 56, 44, 16) end
  end
  return card
end

return M
