-- The beanbag by the guest board (hall/scene/sitting.ts): a tap walks the visitor to it and hops them on;
-- resting near the board long enough sits them down by themselves; walking, a tap, moving the view, or the
-- seat going out of view gets them up. The room's one seat is shared (claim/taken). No Defold calls.
local Plan = require "lua.hall_plan"
local Floor = require "lua.hall_floor"

local M = {}
M.__index = M

M.SIT = { hopSeconds = 0.45, hopLift = 38 * Plan.U, idleSeconds = 10, nearDistance = 984 * Plan.U } -- config.ts sit
M.SEAT = { u = 0.228, v = 0.5, height = 0.589 } -- the seated visitor on the sit area's art: middle, and share of its height
M.STAND_H = 164 * Plan.U -- the visitor on their feet
M.ART = { w = 515, h = 632 }                                                       -- bunny-sit.png
M.BEANBAG = { u = { 0, 0.44 }, v = { 0.029, 0.608 }, occupiedTop = 0.804 }         -- config.ts guestBoard.sitArea.beanbag

-- item: the sit area (lua/hall_scene.lua "b3").
function M.seat(item)
  return { x = item.x + (M.SEAT.u - 0.5) * item.w, y = item.y + (M.SEAT.v - 0.5) * item.h, height = M.SEAT.height * item.h,
    z = item.z + 0.01 }
end

-- share: { taken = fn() -> bool, claim = fn(on) } (always ours without one).
function M.new(item, share)
  local self = setmetatable({ state = "free", progress = 0, seat = M.seat(item), at = item.approach,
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
  t:hold(self.at.x, self.at.y, follow)
  self.held = t.held_at
end

-- Something else took the visitor (a door, a map trip): the seat is free, the walk theirs.
function M:let_go()
  if self.state == "free" then return end
  self.state, self.perch = "free", nil
  self.share.claim(false)
end

function M:stand_up(t)
  self.state = "free"
  self.share.claim(false)
  self.perch = nil
  t:hold(nil)
end

-- What the character draws while perched, in world units: { x, y, height, z, seated } (nil standing); the image is
-- the idle frame on the way up and the sitting art once over halfway.
function M:hop(p, t)
  local eased = p < 0.5 and 2 * p * p or 1 - (-2 * p + 2) ^ 2 / 2
  local x, y = Plan.world(t.x, t.y, M.STAND_H / 2)
  local seat, perch = self.seat, self.perch or {}
  perch.x = x + (seat.x - x) * eased
  perch.y = y + (seat.y - y) * eased + M.SIT.hopLift * 4 * p * (1 - p)
  perch.height = M.STAND_H + (seat.height - M.STAND_H) * eased
  perch.z, perch.seated = seat.z, p >= 0.5
  self.perch = perch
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

-- Near enough to be sat down by resting: on the seat's own floor and in its room, and not at the end of a stair, where
-- someone may just be looking down it.
local function rests_near(t, at)
  local plan = t.plan
  if t.y ~= at.y or plan.room_at(t.x) ~= plan.room_at(at.x) then return false end
  for _, s in ipairs(plan.stairs) do
    if t.y == 0 and math.abs(t.x - s.x) <= s.half or t.y > 0 and math.abs(t.x - s.top_x) <= s.half then return false end
  end
  return Floor.reach(plan, t.x, t.y, at.x, at.y) <= M.SIT.nearDistance
end

-- t: lua/hall_walk.lua; view: the camera { x, y, w, h }. Returns "hop" on the frame the visitor hops up (the jump sound).
function M:update(dt, t, view, can_sit)
  local taken = self.share.taken()
  if self.state == "free" then
    if can_sit and t.idle_seconds >= M.SIT.idleSeconds and not taken then
      if rests_near(t, self.at) then self:approach(t, true) end
    end
    return
  end
  if t.held_at and t.held_at ~= self.held then -- a door or a map trip took the visitor: theirs to finish
    return self:let_go()
  end
  if taken and self.state ~= "leaving" then
    if self.state == "approaching" then return self:stand_up(t) end
    self.progress = self.state == "rising" and 1 - self.progress or 0
    self.state = "leaving"
  end
  if self.state == "approaching" and (t:is_steered() or t.nudged) then return self:stand_up(t) end
  local event
  if self.state == "approaching" then
    if not t:is_held() then return end
    self.state, self.progress, event = "rising", 0, "hop"
  end
  if self.state == "seated" then
    self:hop(1, t)
    local seat = self.seat
    if not can_sit or t:is_steered() or t.nudged or math.abs(view.x - seat.x) > view.w / 2 + self.seat_half_width
      or math.abs(view.y - seat.y) > (view.h + seat.height) / 2 then
      self.state, self.progress = "leaving", 0
    end
    return
  end
  self.progress = math.min(1, self.progress + dt / M.SIT.hopSeconds)
  self:hop(self.state == "rising" and self.progress or 1 - self.progress, t)
  if self.progress < 1 then return event end
  if self.state == "rising" then self.state = "seated" else self:stand_up(t) end
  return event
end

return M
