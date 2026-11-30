-- The beanbag by the guest board (hall/scene/sitting.ts): a tap walks the visitor to it and hops them on;
-- resting near the board long enough sits them down by themselves; walking, a tap, or the seat going out
-- of view gets them up. The room's one seat is shared (claim/taken). No Defold calls.
local C = require "lua.config"

local M = {}
M.__index = M

M.SIT = { hopSeconds = 0.45, hopLift = 0.35, idleSeconds = 10, nearDistance = 13.5 } -- config.ts sit
M.SEAT = { dx = -1.119, centerY = 0.893, height = 1.455 }                           -- config.ts guestBoard.seat
M.ART = { w = 515, h = 632 }                                                       -- bunny-sit.png
M.BEANBAG = { u = { 0, 0.44 }, v = { 0.029, 0.608 }, occupiedTop = 0.804 }         -- config.ts guestBoard.sitArea.beanbag

-- board_x: the guest board's x. share: { taken = fn() -> bool, claim = fn(on) } (always ours without one).
function M.new(board_x, share)
  local self = setmetatable({ state = "free", progress = 0, board_x = board_x,
    seat = { x = board_x + M.SEAT.dx, y = M.SEAT.centerY, height = M.SEAT.height },
    share = share or { taken = function() return false end, claim = function() end } }, M)
  self.seat_half_width = self.seat.height * M.ART.w / M.ART.h / 2
  return self
end

-- guestboard.ts hitTestBeanbag: (u, v) on the sit area's art, v up from its foot.
function M:on_beanbag(u, v)
  local occupied = self.state ~= "free" and self.state ~= "approaching"
  local b = M.BEANBAG
  return u >= b.u[1] and u <= b.u[2] and v >= b.v[1] and v <= (occupied and b.occupiedTop or b.v[2])
end

function M:approach(t, follow)
  self.state = "approaching"
  self.share.claim(true)
  t:hold(self.seat.x, follow)
end

function M:stand_up(t)
  self.state = "free"
  self.share.claim(false)
  self.perch = nil
  t:hold(nil)
end

-- What the character draws while perched: { x, y, height, seated } (nil standing); the image is the idle
-- frame on the way up and the sitting art once over halfway.
function M:hop(p)
  local eased = p < 0.5 and 2 * p * p or 1 - (-2 * p + 2) ^ 2 / 2
  local stand = C.character
  self.perch = {
    x = self.seat.x,
    y = stand.centerY + (self.seat.y - stand.centerY) * eased + M.SIT.hopLift * 4 * p * (1 - p),
    height = stand.height + (self.seat.height - stand.height) * eased,
    seated = p >= 0.5,
  }
end

-- character.ts attach on the sitting art: the cup in the paw (config.ts matcha.held.sit), in hall_carried's
-- pose terms (world units, rotation counter-clockwise).
M.CUP = { x = 455, y = 405, rotation = 10, width = 146 }
function M.cup_on(perch)
  local k = perch.height / M.ART.h
  return { x = perch.x + (M.CUP.x - M.ART.w / 2) * k, y = perch.y - (M.CUP.y - M.ART.h / 2) * k, width = M.CUP.width * k,
    rotation = -M.CUP.rotation, flip = 1 }
end

function M:seated() return self.perch ~= nil and self.perch.seated and self.state ~= "free" and self.state ~= "approaching" end

-- A tap on the beanbag; false lets the tap go on to what is behind it.
function M:tap(t, can_sit)
  if self.state == "free" and not can_sit then return false end
  if self.state == "free" and self.share.taken() then return true end
  if self.state == "free" then self:approach(t, false)
  elseif self.state == "approaching" then self:stand_up(t)
  elseif self.state == "seated" then self.state, self.progress = "leaving", 0 end
  return true
end

-- Returns "hop" on the frame the visitor hops up (the jump sound).
function M:update(dt, t, camera_x, half_view_width, can_sit)
  local taken = self.share.taken()
  if self.state == "free" then
    local near = math.abs(t.x - self.board_x) <= M.SIT.nearDistance
    if near and can_sit and t.idle_seconds >= M.SIT.idleSeconds and not taken then self:approach(t, true) end
    return
  end
  if taken and self.state ~= "leaving" then
    if self.state == "approaching" then return self:stand_up(t) end
    self.progress = self.state == "rising" and 1 - self.progress or 0
    self.state = "leaving"
  end
  if self.state == "approaching" and t:is_steered() then return self:stand_up(t) end
  local event
  if self.state == "approaching" then
    if not t:is_held() then return end
    self.state, self.progress, event = "rising", 0, "hop"
  end
  if self.state == "seated" then
    self:hop(1)
    if not can_sit or t:is_steered() or math.abs(camera_x - self.seat.x) > half_view_width + self.seat_half_width then
      self.state, self.progress = "leaving", 0
    end
    return
  end
  self.progress = math.min(1, self.progress + dt / M.SIT.hopSeconds)
  self:hop(self.state == "rising" and self.progress or 1 - self.progress)
  if self.progress < 1 then return event end
  if self.state == "rising" then self.state = "seated" else self:stand_up(t) end
  return event
end

return M
