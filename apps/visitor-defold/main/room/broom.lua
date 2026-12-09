-- The broom by the door: draws the owner's broom and dustpan in every personal room, the dust and
-- cobwebs the server grows while the owner is away, and the play-mode sweep (the owner taps the broom,
-- the character carries it, and every spot the feet pass over is swept). Visitors see the dust and the
-- broom but cannot sweep. The pure rules are lua/room_broom.lua; this file is the Defold half.
local Broom = require "lua.room_broom"
local Camera = require "lua.camera"
local Overlays = require "lua.overlays"
local Room = require "lua.room"
local Layout = require "lua.room_layout"
local Screen = require "lua.screen"

local M = {}
local GUI = "broom#broom"
local AUDIO = "bootstrap:/audio#audio"
local ECONOMY = "bootstrap:/economy#economy"
local WHITE = vmath.vector4(1, 1, 1, 1)
local GOLD = { 0xff / 255, 0xd6 / 255, 0x6e / 255 }
local INK = { 0x4a / 255, 0x2e / 255, 0x22 / 255 }
local REPAIRS = { stain = true, ["peeling-paper"] = true, boards = true, ["wall-wear"] = true, ["floor-wear"] = true }

-- The held broom: the single brush picture, about shoulder high, tilted with its bristles by the feet.
local HELD = { h = 1.25, tilt = math.rad(22), forward = 0.30, z = Room.CHARACTER_Z + 0.03 }
-- The off-screen arrows: a 52 px cream disc at either edge, at knee height over the floor.
-- Above the character (z 3.2) and the held broom: a screen-edge arrow, not a thing in the room.
local ARROW = { margin = 34, lift = 0.45, bottom_clear = 140, decorate_clear = 240, radius = 26, z = 3.45 }

local function play(name) msg.post(AUDIO, "play", { name = name }) end
local function probe(line)
  if html5 then html5.run("console.log(" .. string.format("%q", line) .. ")") else print(line) end
end

local function css_of(self, x, y)
  local S = Screen.live()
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

local function release_art(art)
  if not art then return end
  if art.go then pcall(go.delete, art.go) end
  if art.shadow then pcall(go.delete, art.shadow) end
  if art.glint then pcall(go.delete, art.glint) end
  if art.spark then pcall(go.delete, art.spark) end
end

local function clear_art(self)
  release_art(self.broom_art)
  self.broom_art = nil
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

local function broom_box(self)
  return Broom.broom_layout(self.broom_brush ~= nil)
end

local function has_repairs(self)
  for _, placement in ipairs(self.arrangement or {}) do
    if placement.kind == "mess" and REPAIRS[placement.ref] then return true end
  end
  return false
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

local function report_box(self)
  local box = broom_box(self)
  local x, y = css_of(self, box.x, box.y)
  local S = Screen.live()
  local fh = Camera.frustum_height(S.w, S.h)
  local per = S.css_h / fh
  local w, h = box.w * per, box.h * per
  local line = ("TM_BROOM box %.1f %.1f %.1f %.1f glint=%s"):format(
    x - w / 2, y - h / 2, w, h, tostring(#M.spots(self) > 0))
  if line ~= self.broom_box_probe then
    self.broom_box_probe = line
    probe(line)
  end
end

-- The stand: broom and dustpan together at rest, the dustpan alone while the broom is carried.
local function draw_stand(self)
  local box = broom_box(self)
  local shade = self.spawn("soft", box.x, Room.SPEC.floorY + 0.02, 0.185, box.w * 0.86, 0.16, false,
    vmath.vector4(0.25, 0.12, 0.08, 0.32))
  local id = self.spawn(box.image, box.x, box.y, 0.19, box.w, box.h, false, WHITE)
  local gx = box.x - box.w * (self.broom_brush and 0.18 or 0.27)
  local glint = self.spawn("soft", gx, box.y - box.h * 0.24, 0.195, 0.52, 0.52, false,
    vmath.vector4(GOLD[1], GOLD[2], GOLD[3], 0))
  local spark = self.spawn("broom-spark", gx + box.w * 0.06, box.y - box.h * 0.05, 0.2, 0.26, 0.26, false,
    vmath.vector4(1, 1, 1, 0))
  self.broom_art = { go = id, shadow = shade, glint = glint, spark = spark, box = box }
end

local function draw_spots(self)
  for _, spot in ipairs(M.spots(self)) do
    local layout = Broom.layout(spot, self.width or 12)
    if layout then
      local z = spot.zone == "wall" and 0.032 or 0.081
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

-- Draw the stand, then the dust. Any arrangement redraw calls this after the room's own props, so the
-- dust sits over the rug and the broom leans in front of the wall by the door.
function M.redraw(self)
  clear_art(self)
  report_box(self)
  draw_stand(self)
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

-- The held broom follows the character: in front of the body, tilted so the bristles brush the floor,
-- and hflipped with the character. The picture is the single brush (prop-broom), not the stand.
local function place_held(self)
  local hold = self.broom_hold
  if not hold then return end
  local b = self.bunny
  local t = self.t
  if not (b and t) then return end
  local sx = (self.facing or 1) < 0 and -1 or 1
  local feet = b.centerY + (t.height or 0) - b.height / 2
  local angle = HELD.tilt * sx
  local x = t.x + sx * HELD.forward + math.sin(angle) * HELD.h / 2
  local y = feet + 0.02 + math.cos(angle) * HELD.h / 2
  go.set_position(vmath.vector3(x, y, HELD.z), hold.go)
  go.set_rotation(vmath.quat_rotation_z(angle), hold.go)
  sprite.set_hflip(hold.url, sx < 0)
end

local function make_held(self)
  local go, url = self.spawn("prop-broom", 0, -100, HELD.z, HELD.h * 286 / 612, HELD.h, false, WHITE)
  self.broom_hold = { go = go, url = url }
  place_held(self)
end

local function release_held(self)
  if not self.broom_hold then return end
  pcall(go.delete, self.broom_hold.go)
  self.broom_hold = nil
end

local function finish(self)
  local brush = self.broom_brush
  if not brush then return end
  brush.finished = true
  brush.finished_at = self.broom_clock
  local origin
  for _, art in pairs(self.broom_dust_art or {}) do origin = { x = art.layout.x, y = art.layout.y } end
  self.broom_wave = { clock = 0, origin = origin or { x = self.width / 2, y = 1 } }
  play("harp")
  local ids = {}
  for _, spot in ipairs(brush.all) do ids[#ids + 1] = spot.id end
  self.broom_dust = {}
  for _, art in pairs(self.broom_dust_art or {}) do
    if art.go then pcall(go.delete, art.go) end
    if art.shadow then pcall(go.delete, art.shadow) end
  end
  self.broom_dust_art = {}
  msg.post(GUI, "chip", { left = 0, total = #brush.all })
  probe("TM_BROOM finish spots=" .. tostring(#ids))
  if not self.net or not self.net.member then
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

function M.start(self)
  if self.broom_brush then return end
  local spots = self.broom_dust or {}
  if not self.broom_can then
    play("click")
    probe("TM_BROOM click")
    return
  end
  if #spots == 0 then
    -- No dust to sweep: the same broom opens the repair bench for the big starting damage. The old
    -- drawer broom button still does this too until the GUI lane drops it.
    if has_repairs(self) then
      probe("TM_BROOM tidy")
      msg.post(".", "tidy")
    else
      play("click")
      probe("TM_BROOM no_dust")
    end
    return
  end
  local brush = { spots = {}, all = {}, left = #spots }
  for index, spot in ipairs(spots) do
    brush.spots[index] = spot
    brush.all[index] = spot
  end
  self.broom_brush = brush
  self.broom_walk_to = nil
  make_held(self)
  local box = broom_box(self)
  puff(self, box.x, box.y - box.h * 0.4)
  msg.post(GUI, "chip", { left = brush.left, total = brush.left })
  play("select")
  probe("TM_BROOM start spots=" .. tostring(brush.left))
  M.redraw(self)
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
  release_held(self)
  release_arrows(self)
  msg.post(GUI, "stop")
  play("click")
  probe("TM_BROOM stop")
  M.redraw(self)
end
M.release = function(self)
  self.broom_brush = nil
  stop_walk(self)
  release_held(self)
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
  if brush.left <= 0 then finish(self) end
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
  if not self.cam or not self.broom_brush or self.broom_brush.finished then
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
  self.broom_hold = nil
  self.broom_walk_to = nil
  self.broom_arrow_art, self.broom_arrow_hits, self.broom_targets = {}, nil, nil
  self.broom_dust_probe, self.broom_box_probe, self.broom_arrow_probe = nil, nil, nil
end

function M.update(self, dt)
  if not self.broom_art then return end
  self.broom_clock = (self.broom_clock or 0) + dt
  report_box(self)
  report_dust(self)
  local brush = self.broom_brush
  -- Decorate, any sheet or the chat panel covers the room: the broom goes back on its stand.
  if brush and (self.decor or Overlays.any() or Overlays.chat) then
    M.stop(self)
    return
  end
  -- The player takes over from an arrow walk without cancelling the sweep.
  if self.broom_walk_to and self.t then
    local t = self.t
    if t.held_at and (t:key_input() ~= 0 or t.dragging) then
      t:hold(nil)
      self.broom_walk_to = nil
    end
  end
  if brush and not brush.finished then
    local swept = {}
    for _, spot in ipairs(brush.spots) do
      if Broom.underfoot(spot, self.t.x, self.width or 12) then swept[#swept + 1] = spot end
    end
    for _, spot in ipairs(swept) do
      remove_spot(self, spot)
      if brush.finished then break end
    end
  end
  if self.broom_hold then place_held(self) end
  local glint = self.broom_art and self.broom_art.glint
  if glint then
    local alpha = Broom.glint(self.broom_clock, self.broom_brush ~= nil, #M.spots(self) > 0)
    go.set(msg.url(nil, glint, "sprite"), "tint.w", alpha)
    if self.broom_art.spark then
      local url = msg.url(nil, self.broom_art.spark, "sprite")
      go.set(url, "tint.w", alpha * 1.1)
      local size = 0.2 + 0.1 * alpha
      go.set(url, "size", vmath.vector3(size, size, 0))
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

function M.on_input(self, action_id, action)
  if self.decor or not self.broom_art then return false end
  if Overlays.any() then return false end
  if action_id ~= nil and action_id ~= hash("press") then return false end
  local kind = action_id == nil and "drag" or action.pressed and "press" or action.released and "release" or "hold"
  if kind ~= "press" then return false end
  local wx, wy
  if action.screen_x then wx, wy = world_at(self, action) end
  local on_broom = wx ~= nil and Broom.hit(self.broom_art.box, wx, wy, 0.08)
  local side
  for s, hit in pairs(self.broom_arrow_hits or {}) do
    if wx and Broom.disc_hit(hit.x, hit.y, hit.r, wx, wy) then side = s end
  end
  local what = Broom.pointer(kind, self.broom_brush ~= nil, self.broom_can, on_broom, side)
  if what == "pass" then return false end
  -- Every visitor may tap the stand, but only the owner's tap does anything: it never falls through
  -- to the door's own hit area behind it.
  if what == "click" then
    play("click")
    probe("TM_BROOM click")
  elseif what == "toggle" then
    if self.broom_brush then M.stop(self) else M.start(self) end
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
