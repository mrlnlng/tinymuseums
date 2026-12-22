-- The dust: draws the dust and cobwebs the server grows in a personal room while the owner is away, and
-- the play-mode sweep (the owner taps a spot to sweep it; there is no broom to pick up). Visitors see
-- the dust but cannot sweep. A tap on damage fixes it in place. The pure rules are
-- lua/room_broom.lua; this file is the Defold half.
local Broom = require "lua.room_broom"
local Camera = require "lua.camera"
local Decorate = require "lua.decorate"
local Overlays = require "lua.overlays"
local Layout = require "lua.room_layout"
local Room = require "lua.room"
local Screen = require "lua.screen"
local Session = require "main.session"

local M = {}
local GUI = "broom#broom"
local AUDIO = "bootstrap:/audio#audio"
local ECONOMY = "bootstrap:/economy#economy"
local WHITE = vmath.vector4(1, 1, 1, 1)
local INK = { 0x4a / 255, 0x2e / 255, 0x22 / 255 }
local REPAIR_TARGET = 44

-- The off-screen arrows: a 52 px cream disc at either edge, at knee height over the floor.
-- Above the character (z 3.2) and the held broom: a screen-edge arrow, not a thing in the room.
local ARROW = { margin = 34, lift = 0.45, bottom_clear = 140, decorate_clear = 160, radius = 26, z = 3.45 }
-- A tap this far (world units) outside a spot's picture still sweeps it: a 2-3 cm spot is small for a finger.
local TAP_PAD = 0.14

local function play(name) msg.post(AUDIO, "play", { name = name }) end
local function probe(line)
  if html5 then html5.run("console.log(" .. string.format("%q", line) .. ")") else print(line) end
end

local function css_of(self, x, y, screen)
  local S = screen or Screen.live()
  local fh = Camera.frustum_height(S.w, S.h)
  local per = S.css_h / fh
  return S.css_w / 2 + (x - (self.cam and self.cam.cx or 0)) * per,
    S.css_h / 2 - (y - (self.cam and self.cam.cy or 0)) * per
end
M.css_of = css_of

local function world_at(self, action)
  if not self.cam then return nil end
  local ww, wh = window.get_size()
  return Camera.world_point(action.screen_x, action.screen_y, ww, wh, self.cam.cx, self.cam.cy)
end

local function tz()
  if html5 then return tonumber(html5.run("-new Date().getTimezoneOffset()")) or 0 end
  return 0
end

local function clear_art(self)
  for _, art in pairs(self.broom_dust_art or {}) do
    if art.go then pcall(go.delete, art.go) end
    if art.shadow then pcall(go.delete, art.shadow) end
  end
  self.broom_dust_art = {}
end

-- The spots this frame draws: the remaining ones while carrying, otherwise the server's.
function M.spots(self)
  if self.broom_brush then return self.broom_brush.spots end
  return self.broom_dust or {}
end

local function report_dust(self)
  local all = M.spots(self)
  local seen = {}
  for _, spot in ipairs(all) do
    local layout = Broom.layout(spot, self.width or 12)
    if layout then
      local x, y = css_of(self, layout.x, layout.y)
      seen[#seen + 1] = ("%s:%s@%.0f,%.0f"):format(spot.id, spot.ref, x, y)
    end
  end
  local line = "TM_BROOM dust " .. table.concat(seen, " ")
  if line ~= self.broom_dust_probe then
    self.broom_dust_probe = line
    probe(line)
  end
end

local function draw_spots(self)
  for _, spot in ipairs(M.spots(self)) do
    local layout = Broom.layout(spot, self.width or 12)
    if layout then
      local z = Room.CHARACTER_Z - 0.06
      local shadow = nil
      if spot.zone ~= "wall" then
        shadow = self.spawn("soft", layout.x, layout.y - layout.h / 2 + 0.02, z - 0.002,
          layout.w * 0.9, math.min(0.14, layout.h * 0.5), false, vmath.vector4(0.24, 0.12, 0.08, 0.18))
      end
      local go = self.spawn(layout.image, layout.x, layout.y, z, layout.w, layout.h, layout.flip, WHITE)
      self.broom_dust_art[spot.id] = { go = go, shadow = shadow, spot = spot, layout = layout, alpha = 1,
        shadow_alpha = 0.18 }
    end
  end
end

-- Draw the dust. Any arrangement redraw calls this after the room's own props, so it sits over the rug.
function M.redraw(self)
  clear_art(self)
  self.broom_art = true
  draw_spots(self)
  report_dust(self)
end

local function puff(self, x, y)
  for i = 1, 5 do
    local angle = (i / 5) * math.pi * 2
    local size = 0.12 + 0.05 * ((i * 3) % 5)
    local go = self.spawn("soft", x, y, 0.9, size, size, false,
      vmath.vector4(0.98, 0.92, 0.78, 0.85))
    self.broom_puffs[#self.broom_puffs + 1] = {
      go = go, x = x, y = y, vx = math.cos(angle) * (0.55 + 0.1 * i), vy = math.sin(angle) * 0.45 + 0.3,
      t = 0, life = 0.55, size = size,
    }
  end
end

local function finish(self)
  local brush = self.broom_brush
  if not brush then return end
  brush.finished = true
  brush.finished_at = self.broom_clock
  local origin
  for _, art in pairs(self.broom_dust_art or {}) do origin = { x = art.layout.x, y = art.layout.y } end
  self.broom_wave = { clock = 0, origin = origin or { x = self.width / 2, y = 1 } }
  play("confirm-03")
  local ids = {}
  for _, spot in ipairs(brush.all) do ids[#ids + 1] = spot.id end
  self.broom_dust = {}
  for _, art in pairs(self.broom_dust_art or {}) do
    if art.go then pcall(go.delete, art.go) end
    if art.shadow then pcall(go.delete, art.shadow) end
  end
  self.broom_dust_art = {}
  -- The dust was the last thing left to clear: letter 5's "clean up your room" is done.
  if Room.is_spotless(self.arrangement, self.broom_dust) then
    msg.post("bootstrap:/quests#quests", "quest", { kind = "room-clean" })
  end
  msg.post(GUI, "chip", { left = 0, total = #brush.all })
  probe("TM_BROOM finish spots=" .. tostring(#ids))
  if not self.net or not (self.net.member or Session.in_demo) then
    probe("TM_BROOM reward skipped no_member")
    return
  end
  self.net:request({
    method = "POST",
    path = "api/rooms/" .. tostring(self.view.slug) .. "/sweep",
    headers = { ["Content-Type"] = "application/json" },
    body = json.encode({ ids = ids, done = true, tzOffset = tz() }),
    done = function(r)
      local body = nil
      if r.outcome == "ok" then
        local ok, value = pcall(json.decode, r.body or "")
        body = ok and value or nil
      end
      local reward = type(body) == "table" and body.reward or nil
      local granted = type(reward) == "table" and tonumber(reward.granted) or 0
      probe(("TM_BROOM reward granted=%s capped=%s status=%s"):format(
        tostring(granted), tostring(type(reward) == "table" and reward.capped == true), tostring(r.status)))
      if granted > 0 then
        play("success")
        msg.post(ECONOMY, "refresh")
        msg.post(GUI, "reward", { granted = granted })
      end
    end,
  })
end

-- The first tap on dust starts a sweep of every spot the server grew: the sweep is rewarded once, when the
-- last one is gone, so the chip counts them down.
local function begin(self)
  if self.broom_brush then return end
  local spots = self.broom_dust or {}
  local brush = { spots = {}, all = {}, left = #spots }
  for index, spot in ipairs(spots) do
    brush.spots[index] = spot
    brush.all[index] = spot
  end
  self.broom_brush = brush
  self.broom_walk_to = nil
  msg.post(GUI, "chip", { left = brush.left, total = brush.left })
  probe("TM_BROOM start spots=" .. tostring(brush.left))
end

-- The arrow walk is ours, so let it go when the broom is put back. A press or the joystick also
-- hands control back without cancelling the sweep (see M.update).
local function stop_walk(self)
  local t = self.t
  if not t then return end
  if self.broom_walk_to and t.held_at == self.broom_walk_to then t:hold(nil) end
  self.broom_walk_to = nil
end

local function release_arrows(self)
  for _, art in pairs(self.broom_arrow_art or {}) do
    if art.go then pcall(go.delete, art.go) end
    if art.shadow then pcall(go.delete, art.shadow) end
  end
  self.broom_arrow_art = {}
  self.broom_arrow_hits = nil
  self.broom_targets = nil
  if self.broom_arrow_probe ~= "TM_BROOM arrow none" then
    self.broom_arrow_probe = "TM_BROOM arrow none"
    probe(self.broom_arrow_probe)
  end
end

function M.stop(self)
  if not self.broom_brush then return end
  self.broom_brush = nil
  self.broom_wave = nil
  stop_walk(self)
  release_arrows(self)
  msg.post(GUI, "stop")
  probe("TM_BROOM stop")
  M.redraw(self)
end
M.release = function(self)
  self.broom_brush = nil
  stop_walk(self)
  release_arrows(self)
  msg.post(GUI, "stop")
  for _, p in ipairs(self.broom_puffs or {}) do pcall(go.delete, p.go) end
  for _, p in ipairs(self.broom_sparkles or {}) do pcall(go.delete, p.go) end
  self.broom_puffs, self.broom_sparkles = {}, {}
end

local function remove_spot(self, spot)
  local brush = self.broom_brush
  if not brush then return end
  for i = #brush.spots, 1, -1 do
    if brush.spots[i].id == spot.id then table.remove(brush.spots, i) end
  end
  brush.left = #brush.spots
  msg.post(GUI, "chip", { left = brush.left, total = #brush.all })
  local art = self.broom_dust_art[spot.id]
  if art then art.fade = 0 end
  local layout = Broom.layout(spot, self.width or 12)
  if layout then puff(self, layout.x, layout.y - layout.h * 0.1) end
  play("transition") -- a short swish; the room has no dedicated sweep sound
  probe(("TM_BROOM swept %s left=%d"):format(spot.id, brush.left))
  if brush.left <= 0 then
    finish(self)
  elseif self.net and (self.net.member or Session.in_demo) then
    self.net:request({
      method = "POST", path = "api/rooms/" .. self.view.slug .. "/sweep",
      headers = { ["Content-Type"] = "application/json" },
      body = json.encode({ ids = { spot.id }, done = false }),
    })
  end
end

-- The world geometry of an off-screen arrow. The camera follows the character, so these sit at the
-- screen's left/right edge, above the toolbar and clear of the joystick and Decorate button.
local function arrow_geom(self, side)
  local S = Screen.live()
  local fh = Camera.frustum_height(S.w, S.h)
  local per = fh / S.css_h
  local x_css = side == "left" and ARROW.margin or (S.css_w - ARROW.margin)
  local cy = self.cam and self.cam.cy or 0
  -- At knee height over the floor where the dust lies, kept clear of the top and the toolbar.
  local y_css = S.css_h / 2 - (Layout.FEET_Y + ARROW.lift - cy) / per
  local clear = side == "right" and ARROW.decorate_clear or ARROW.bottom_clear -- Decorate sits bottom right
  y_css = math.max(S.css_h * 0.2, math.min(S.css_h - clear, y_css))
  local x = (self.cam and self.cam.cx or 0) + (x_css - S.css_w / 2) * per
  local y = cy + (S.css_h / 2 - y_css) * per
  return x, y, per
end

-- One picture: the cream disc with a house-brown chevron, hflipped on the left. A soft shadow
-- behind it keeps the cream disc legible on the cream wallpaper.
local function make_arrow(self, side)
  local x, y, per = arrow_geom(self, side)
  local r = ARROW.radius * per
  local shadow = self.spawn("soft", x, y, ARROW.z - 0.01, r * 2.2, r * 2.2, false,
    vmath.vector4(INK[1], INK[2], INK[3], 0.30))
  local go = self.spawn("broom-arrow", x, y, ARROW.z, r * 2, r * 2, side == "left", WHITE)
  local art = { go = go, shadow = shadow, side = side }
  self.broom_arrow_art[side] = art
  return art
end

local function place_arrow(self, side, art)
  local x, y, per = arrow_geom(self, side)
  local r = ARROW.radius * per
  go.set_position(vmath.vector3(x, y, ARROW.z - 0.01), art.shadow)
  go.set(msg.url(nil, art.shadow, "sprite"), "size", vmath.vector3(r * 2.2, r * 2.2, 0))
  go.set_position(vmath.vector3(x, y, ARROW.z), art.go)
  go.set(msg.url(nil, art.go, "sprite"), "size", vmath.vector3(r * 2, r * 2, 0))
  sprite.set_hflip(msg.url(nil, art.go, "sprite"), side == "left")
end

local function update_arrows(self)
  local spots = M.spots(self)
  if not self.cam or not self.broom_can or #spots == 0 or (self.broom_brush and self.broom_brush.finished) then
    if self.broom_arrow_art or self.broom_targets then release_arrows(self) end
    return
  end
  local S = Screen.live()
  local fh = Camera.frustum_height(S.w, S.h)
  local view = fh * S.w / S.h
  local left, right = Broom.arrow_targets(M.spots(self), self.cam.cx, view, self.width or 12)
  if not self.broom_targets or self.broom_targets.left ~= left or self.broom_targets.right ~= right then
    self.broom_targets = { left = left, right = right }
  end
  self.broom_arrow_art = self.broom_arrow_art or {}
  self.broom_arrow_hits = {}
  local shown = {}
  for _, side in ipairs({ "left", "right" }) do
    local target
    if side == "left" then target = left else target = right end
    if target then
      local art = self.broom_arrow_art[side] or make_arrow(self, side)
      place_arrow(self, side, art)
      local x, y, per = arrow_geom(self, side)
      self.broom_arrow_hits[side] = { x = x, y = y, r = math.max(0.22, (ARROW.radius + 8) * per), spot = target }
      local gx, gy = css_of(self, x, y)
      shown[#shown + 1] = ("%s=%.1f,%.1f:%s"):format(side, gx, gy, target.id or "?")
    elseif self.broom_arrow_art[side] then
      local art = self.broom_arrow_art[side]
      if art.go then pcall(go.delete, art.go) end
      if art.shadow then pcall(go.delete, art.shadow) end
      self.broom_arrow_art[side] = nil
    end
  end
  local line = "TM_BROOM arrow" .. (#shown > 0 and (" " .. table.concat(shown, " ")) or " none")
  if line ~= self.broom_arrow_probe then
    self.broom_arrow_probe = line
    probe(line)
  end
end

function M.load(self, view)
  self.broom_dust = type(view.dust) == "table" and view.dust or {}
  self.broom_can = view.canEdit == true
  self.broom_clock = 0
  self.broom_puffs, self.broom_sparkles = {}, {}
  self.broom_brush, self.broom_wave = nil, nil
  self.broom_walk_to = nil
  self.broom_arrow_art, self.broom_arrow_hits, self.broom_targets = {}, nil, nil
  self.broom_dust_probe, self.broom_box_probe, self.broom_arrow_probe = nil, nil, nil
  self.repairs_pending, self.repair_error = {}, nil
end

function M.update(self, dt)
  if not self.broom_art then return end
  self.broom_clock = (self.broom_clock or 0) + dt
  report_dust(self)
  local brush = self.broom_brush
  -- The player takes over from an arrow walk without cancelling the sweep.
  if self.broom_walk_to and self.t then
    local t = self.t
    if t.held_at and (t:key_input() ~= 0 or t.dragging) then
      t:hold(nil)
      self.broom_walk_to = nil
    end
  end
  -- Swept spots fade out in place instead of blinking away.
  for id, art in pairs(self.broom_dust_art or {}) do
    if art.fade then
      art.fade = art.fade + dt
      local a = math.max(0, 1 - art.fade / 0.3)
      if art.go then pcall(go.set, msg.url(nil, art.go, "sprite"), "tint.w", art.alpha * a) end
      if art.shadow then pcall(go.set, msg.url(nil, art.shadow, "sprite"), "tint.w", art.shadow_alpha * a) end
      if art.fade >= 0.3 then
        if art.go then pcall(go.delete, art.go) end
        if art.shadow then pcall(go.delete, art.shadow) end
        self.broom_dust_art[id] = nil
      end
    end
  end
  for i = #(self.broom_puffs or {}), 1, -1 do
    local p = self.broom_puffs[i]
    p.t = p.t + dt
    if p.t >= p.life then
      pcall(go.delete, p.go)
      table.remove(self.broom_puffs, i)
    else
      p.x, p.y = p.x + p.vx * dt, p.y + p.vy * dt
      go.set_position(vmath.vector3(p.x, p.y, 0.9), p.go)
      go.set(msg.url(nil, p.go, "sprite"), "tint.w", 0.85 * (1 - p.t / p.life))
    end
  end
  if self.broom_wave then
    self.broom_wave.clock = self.broom_wave.clock + dt
    if #(self.broom_sparkles or {}) == 0 then
      for i = 1, 14 do
        local image = i % 2 == 0 and "soft" or "broom-spark"
        local go = self.spawn(image, 0, -100, 0.9, 0.1, 0.1, false, vmath.vector4(1, 1, 1, 0))
        self.broom_sparkles[#self.broom_sparkles + 1] = { go = go, star = image == "broom-spark" }
      end
    end
    local stars = Broom.wave(self.broom_wave.clock, self.broom_wave.origin, self.width or 12)
    for i, p in ipairs(self.broom_sparkles) do
      local star = stars[i]
      if star then
        go.set_position(vmath.vector3(star.x, star.y, 0.9), p.go)
        local url = msg.url(nil, p.go, "sprite")
        local size = p.star and star.size * 2.2 or star.size * 1.5
        go.set(url, "size", vmath.vector3(size, size, 0))
        go.set(url, "tint", vmath.vector4(1, 1, 1, math.max(0, star.alpha)))
      end
    end
    if self.broom_wave.clock >= Broom.WAVE_SECONDS then
      for _, p in ipairs(self.broom_sparkles) do pcall(go.delete, p.go) end
      self.broom_sparkles = {}
      self.broom_wave = nil
    end
  end
  update_arrows(self)
  if brush and brush.finished and self.broom_clock - brush.finished_at > 2.4 then
    M.stop(self)
  end
end

-- Mark whole-surface wear on the wall or floor itself. Other markers follow their damaged object.
function M.repair_targets(self)
  if not self.cam or not self.broom_can or self.decor or self.choose_paint_wall or Overlays.any() then return {} end
  local S = Screen.live()
  local per = S.css_h / Camera.frustum_height(S.w, S.h)
  local targets = {}
  for _, it in ipairs(self.items or {}) do
    local p = it.placement
    if p and p.kind == "mess" and Decorate.isRepair(p.ref) then
      local surface = Decorate.WEAR[p.ref]
      local x, y = it.x, it.y
      if surface then
        local offset = (surface == "wall" and 0.18 or -0.16) * S.css_w / per
        x = math.max(0.2, math.min(self.width - 0.2, self.cam.cx + offset))
        y = surface == "wall" and 3.42 or -0.47
      end
      local sx, sy = css_of(self, x, y, S)
      if sx >= 0 and sx <= S.css_w and sy >= 0 and sy < S.css_h - 72 then
        local cx = math.max(REPAIR_TARGET / 2, math.min(S.css_w - REPAIR_TARGET / 2, sx))
        local cy = math.max(REPAIR_TARGET / 2, sy)
        targets[#targets + 1] = {
          id = p.id, item = not surface and it or nil, x = x, y = y,
          cx = cx, cy = cy, u = cx / S.css_w, v = cy / S.css_h,
          pending = self.repairs_pending[p.id] == true,
        }
      end
    end
  end
  return targets
end

function M.repair(self, target)
  if not target or self.repairs_pending[target.id] then return end
  local id = target.id
  self.repairs_pending[id] = true
  play("click")
  self.net:request({
    method = "POST",
    path = "api/rooms/" .. self.view.slug .. "/repair",
    retry = false,
    headers = { ["Content-Type"] = "application/json" },
    body = json.encode({ id = id }),
    done = function(r)
      self.repairs_pending[id] = nil
      if r.outcome == "ok" then
        local kept = {}
        for _, p in ipairs(self.arrangement) do
          if p.id ~= id or p.kind ~= "mess" or not Decorate.isRepair(p.ref) then kept[#kept + 1] = p end
        end
        self.arrangement = kept
        self.redraw()
        puff(self, target.x, target.y)
        play("success")
        probe("TM_BROOM repaired " .. id)
        local remaining = false
        for _, p in ipairs(kept) do
          if p.kind == "mess" and Decorate.isRepair(p.ref) then remaining = true; break end
        end
        if not remaining then msg.post("controls#decor", "toast", { tone = "success", text = "All fixed!" })
        elseif self.repair_error == id then msg.post("controls#decor", "toast", {}) end
        if self.repair_error == id then self.repair_error = nil end
        if Room.is_spotless(kept, M.spots(self)) then
          msg.post("bootstrap:/quests#quests", "quest", { kind = "room-clean" })
        end
      else
        self.repair_error = id
        play("error")
        msg.post("controls#decor", "toast", { text = "Couldn’t save that repair. Tap to try again.", error = true })
        probe(("TM_BROOM repair failed %s %s"):format(id, tostring(r.status)))
      end
      if self.decorate_after_repairs and not next(self.repairs_pending) then
        local request = self.decorate_after_repairs
        self.decorate_after_repairs = nil
        msg.post(".", request.mode, { tab = request.tab })
      end
    end,
  })
end

local function repair_hit(self, wx, wy)
  local x, y = css_of(self, wx, wy)
  local targets = M.repair_targets(self)
  for _, target in ipairs(targets) do
    if Broom.disc_hit(target.cx, target.cy, REPAIR_TARGET / 2, x, y) then return target end
  end
  for _, target in ipairs(targets) do
    if target.item and Broom.hit(target.item, wx, wy, TAP_PAD) then return target end
  end
end

function M.on_input(self, action_id, action)
  if self.decor or not self.broom_art then return false end
  if Overlays.any() then return false end
  if action_id ~= nil and action_id ~= hash("press") then return false end
  local kind = action_id == nil and "drag" or action.pressed and "press" or action.released and "release" or "hold"
  if kind ~= "press" or not self.broom_can then return false end
  local wx, wy
  if action.screen_x then wx, wy = world_at(self, action) end
  if not wx then return false end
  local dust
  for _, spot in ipairs(M.spots(self)) do
    local layout = Broom.layout(spot, self.width or 12)
    if layout and Broom.hit(layout, wx, wy, TAP_PAD) then dust = spot end
  end
  local side
  for s, hit in pairs(self.broom_arrow_hits or {}) do
    if Broom.disc_hit(hit.x, hit.y, hit.r, wx, wy) then side = s end
  end
  local repair = repair_hit(self, wx, wy)
  local what = Broom.pointer(kind, self.broom_can, dust ~= nil, side, repair)
  if what == "pass" then return false end
  if what == "dust" then
    begin(self)
    local brush = self.broom_brush
    if brush and not brush.finished then
      for _, spot in ipairs(brush.spots) do
        if spot.id == dust.id then remove_spot(self, spot); break end
      end
    end
  elseif what == "repair" then
    M.repair(self, repair)
  elseif what == "arrow" and side then
    local hit = self.broom_arrow_hits and self.broom_arrow_hits[side]
    local layout = hit and Broom.layout(hit.spot, self.width or 12)
    if layout then
      local x = math.max(self.min_x or 0, math.min(self.max_x or (self.width or 12), layout.x))
      self.t:hold(x, true)
      self.broom_walk_to = x
      play("click")
      probe(("TM_BROOM walk %s x=%.2f"):format(side, x))
    end
  end
  return true
end

return M
