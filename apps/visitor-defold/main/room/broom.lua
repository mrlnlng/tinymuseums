-- The broom by the door: draws the owner's broom and dustpan in every personal room, the dust and
-- cobwebs the server grows while the owner is away, and the play-mode sweep (tap the broom, rub each
-- spot 2–3 times, the last one sends the free five-stamp claim). Visitors see the dust and the broom
-- but cannot sweep. The pure rules are lua/room_broom.lua; this file is the Defold half.
local Broom = require "lua.room_broom"
local Camera = require "lua.camera"
local Cursor = require "lua.cursor"
local Room = require "lua.room"
local Screen = require "lua.screen"

local M = {}
local GUI = "broom#broom"
local AUDIO = "bootstrap:/audio#audio"
local ECONOMY = "bootstrap:/economy#economy"
local GOLD = { 0xff / 255, 0xd6 / 255, 0x6e / 255 }
local REPAIRS = { stain = true, ["peeling-paper"] = true, boards = true, ["wall-wear"] = true, ["floor-wear"] = true }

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

local function release(self, art)
  if not art then return end
  if art.go then pcall(go.delete, art.go) end
  if art.shadow then pcall(go.delete, art.shadow) end
  if art.glint then pcall(go.delete, art.glint) end
  if art.spark then pcall(go.delete, art.spark) end
end

local function clear_art(self)
  release(self, self.broom_art)
  self.broom_art = nil
  for _, art in pairs(self.broom_dust_art or {}) do
    if art.go then pcall(go.delete, art.go) end
    if art.shadow then pcall(go.delete, art.shadow) end
  end
  self.broom_dust_art = {}
end

-- The spots this frame draws: the brush's remaining ones while sweeping, otherwise the server's.
function M.spots(self)
  if self.broom_brush then return self.broom_brush.spots end
  return self.broom_dust or {}
end

local function broom_box(self)
  local layout = Broom.broom_layout()
  return layout
end

local function has_repairs(self)
  for _, placement in ipairs(self.arrangement or {}) do
    if placement.kind == "mess" and REPAIRS[placement.ref] then return true end
  end
  return false
end

local function report_dust(self)
  local all = self.broom_brush and self.broom_brush.spots or self.broom_dust or {}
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
    x - w / 2, y - h / 2, w, h, tostring(#(self.broom_dust or {}) > 0))
  if line ~= self.broom_box_probe then
    self.broom_box_probe = line
    probe(line)
  end
end

-- Draw the broom and the dust. Any arrangement redraw calls this after the room's own props, so the
-- dust sits over the rug and the broom leans in front of the wall by the door.
function M.redraw(self)
  clear_art(self)
  report_box(self)
  local box = broom_box(self)
  local S = self.spawn("soft", box.x, Room.SPEC.floorY + 0.02, 0.185, box.w * 0.8, 0.16, false,
    vmath.vector4(0.25, 0.12, 0.08, 0.32))
  local id = self.spawn("broom", box.x, box.y, 0.19, box.w, box.h, false, vmath.vector4(1, 1, 1, 1))
  local glint = self.spawn("soft", box.x + box.w * 0.16, box.y + box.h * 0.30, 0.195, 0.52, 0.52, false,
    vmath.vector4(GOLD[1], GOLD[2], GOLD[3], 0))
  local spark = self.spawn("broom-spark", box.x + box.w * 0.05, box.y + box.h * 0.52, 0.2, 0.26, 0.26, false,
    vmath.vector4(1, 1, 1, 0))
  self.broom_art = { go = id, shadow = S, glint = glint, spark = spark, box = box }

  for _, spot in ipairs(M.spots(self)) do
    local layout = Broom.layout(spot, self.width or 12)
    if layout then
      local z = spot.zone == "wall" and 0.032 or 0.081
      local shadow = nil
      if spot.zone ~= "wall" then
        shadow = self.spawn("soft", layout.x, layout.y - layout.h / 2 + 0.02, z - 0.002,
          layout.w * 0.9, math.min(0.14, layout.h * 0.5), false, vmath.vector4(0.24, 0.12, 0.08, 0.18))
      end
      local go = self.spawn(layout.image, layout.x, layout.y, z, layout.w, layout.h, layout.flip, vmath.vector4(1, 1, 1, 1))
      self.broom_dust_art[spot.id] = { go = go, shadow = shadow, spot = spot, layout = layout }
    end
  end
  report_dust(self)
end

local function refresh_spots(self)
  for _, art in pairs(self.broom_dust_art or {}) do
    if art.go then pcall(go.delete, art.go) end
    if art.shadow then pcall(go.delete, art.shadow) end
  end
  self.broom_dust_art = {}
  for _, spot in ipairs(M.spots(self)) do
    local layout = Broom.layout(spot, self.width or 12)
    if layout then
      local z = spot.zone == "wall" and 0.032 or 0.081
      local shadow = nil
      if spot.zone ~= "wall" then
        shadow = self.spawn("soft", layout.x, layout.y - layout.h / 2 + 0.02, z - 0.002,
          layout.w * 0.9, math.min(0.14, layout.h * 0.5), false, vmath.vector4(0.24, 0.12, 0.08, 0.18))
      end
      local go = self.spawn(layout.image, layout.x, layout.y, z, layout.w, layout.h, layout.flip, vmath.vector4(1, 1, 1, 1))
      self.broom_dust_art[spot.id] = { go = go, shadow = shadow, spot = spot, layout = layout }
    end
  end
  report_dust(self)
end
M.refresh_spots = refresh_spots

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
  local brush = { spots = {}, all = {}, rubs = {}, left = #spots }
  for index, spot in ipairs(spots) do
    brush.spots[index] = spot
    brush.all[index] = spot
    brush.rubs[spot.id] = Broom.rubs_for(index)
  end
  self.broom_brush = brush
  Cursor.set("broom", Broom.cursor_css(), Cursor.P.world + 2)
  msg.post(GUI, "chip", { left = brush.left, total = brush.left })
  play("select")
  probe("TM_BROOM start spots=" .. tostring(brush.left))
  report_box(self)
end

function M.stop(self)
  if not self.broom_brush then return end
  self.broom_brush = nil
  self.broom_wave = nil
  Cursor.release("broom")
  msg.post(GUI, "stop")
  M.refresh_spots(self)
  play("click")
  probe("TM_BROOM stop")
  report_box(self)
end
M.release = function(self)
  if self.broom_brush then Cursor.release("broom") end
  msg.post(GUI, "stop")
  for _, p in ipairs(self.broom_puffs or {}) do pcall(go.delete, p.go) end
  for _, p in ipairs(self.broom_sparkles or {}) do pcall(go.delete, p.go) end
  self.broom_puffs, self.broom_sparkles = {}, {}
end

local function remove_spot(self, id)
  local brush = self.broom_brush
  if not brush then return end
  for i = #brush.spots, 1, -1 do
    if brush.spots[i].id == id then table.remove(brush.spots, i) end
  end
  brush.left = #brush.spots
  msg.post(GUI, "chip", { left = brush.left, total = #brush.all })
  refresh_spots(self)
  if brush.left <= 0 then finish(self) end
end

local function rub(self, spot)
  local brush = self.broom_brush
  if not brush or brush.finished then return end
  local left = brush.rubs[spot.id]
  if not left then return end
  left = left - 1
  brush.rubs[spot.id] = left
  play("transition") -- a short swish; the room has no dedicated rub sound
  local layout = Broom.layout(spot, self.width or 12)
  if layout then puff(self, layout.x, layout.y - layout.h * 0.1) end
  local art = self.broom_dust_art[spot.id]
  if art and art.go and left > 0 then
    local scale = Broom.spot_scale(left, Broom.rubs_for(#brush.all))
    go.set(msg.url(nil, art.go, "sprite"), "size", vmath.vector3(art.layout.w * scale, art.layout.h * scale, 0))
  end
  probe(("TM_BROOM rub %s left=%d"):format(spot.id, left))
  if left <= 0 then remove_spot(self, spot.id) end
end

local function spot_at(self, wx, wy)
  local best, best_area
  for _, spot in ipairs(M.spots(self)) do
    local layout = Broom.layout(spot, self.width or 12)
    if layout and Broom.hit(layout, wx, wy, 0.22) then
      local area = layout.w * layout.h
      if not best or area < best_area then best, best_area = spot, area end
    end
  end
  return best
end

function M.load(self, view)
  self.broom_dust = type(view.dust) == "table" and view.dust or {}
  self.broom_can = view.canEdit == true
  self.broom_clock = 0
  self.broom_puffs, self.broom_sparkles = {}, {}
  self.broom_brush, self.broom_wave = nil, nil
  self.broom_dust_probe, self.broom_box_probe = nil, nil
end

function M.update(self, dt)
  if not self.broom_art then return end
  self.broom_clock = (self.broom_clock or 0) + dt
  report_box(self)
  report_dust(self)
  local glint = self.broom_art.glint
  if glint then
    local alpha = Broom.glint(self.broom_clock, self.broom_brush ~= nil, #(self.broom_dust or {}) > 0)
    go.set(msg.url(nil, glint, "sprite"), "tint.w", alpha)
    if self.broom_art.spark then
      local url = msg.url(nil, self.broom_art.spark, "sprite")
      go.set(url, "tint.w", alpha * 1.1)
      local size = 0.2 + 0.1 * alpha
      go.set(url, "size", vmath.vector3(size, size, 0))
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
  local brush = self.broom_brush
  if brush and brush.finished and self.broom_clock - brush.finished_at > 2.4 then
    M.stop(self)
  end
end

function M.on_input(self, action_id, action)
  if self.decor or not self.broom_art then return false end
  local PRESS = hash("press")
  if action_id ~= nil and action_id ~= PRESS then return false end
  if not action.screen_x then return self.broom_brush ~= nil and action_id == PRESS end
  local wx, wy = world_at(self, action)
  if not wx then return false end
  if action_id == PRESS and action.pressed then
    local box = self.broom_art.box
    if Broom.hit(box, wx, wy, 0.08) then
      -- Every visitor may tap the broom, but only the owner's tap does anything: it never falls
      -- through to the door's own hit area behind it.
      if not self.broom_can then play("click"); return true end
      if self.broom_brush then M.stop(self) else M.start(self) end
      return true
    end
    if not self.broom_can then return false end
    if self.broom_brush and not self.broom_brush.finished then
      local spot = spot_at(self, wx, wy)
      if spot then
        rub(self, spot)
        return true
      end
    end
    return false
  end
  if not self.broom_can then return false end
  -- A rub is a drag over a spot too: children scrub rather than tap (mouse or touch).
  if action_id == nil and action.screen_x and self.broom_brush and not self.broom_brush.finished then
    local spot = spot_at(self, wx, wy)
    if spot then
      local now = self.broom_clock or 0
      self.broom_rub_at = self.broom_rub_at or {}
      if now - (self.broom_rub_at[spot.id] or -1) > 0.14 then
        self.broom_rub_at[spot.id] = now
        rub(self, spot)
        return true
      end
    end
  end
  return self.broom_brush ~= nil and action_id == PRESS
end

return M
