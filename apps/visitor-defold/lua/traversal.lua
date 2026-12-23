-- Ports apps/web/src/features/hall/scene/traversal.ts (and rooms/frame-clock.ts movementSteps):
-- how the bunny walks, jumps and drags the camera along a bounded floor strip, in world units.
-- The DOM listeners become plain calls (key/press/drag/release/jump) the controller makes from
-- Defold input. Not ported yet: setLeashed (decorating); none is used by the one-bay hall.
local C = require "lua.config"

local M = {}
M.__index = M

local function clamp(v, lo, hi)
  if v < lo then return lo elseif v > hi then return hi end
  return v
end

local function sign(v)
  return v > 0 and 1 or (v < 0 and -1 or 0)
end

-- The longest step movement takes at once, so jumps behave as they do at 60fps.
M.MAX_STEP_SECONDS = 0.05
-- Longer than this between frames is a pause (a hidden tab, a stall), and is not caught up.
M.MAX_CATCH_UP_SECONDS = 0.25

-- How to move across `elapsed` seconds: `count` equal steps of `dt`, each at most MAX_STEP_SECONDS.
function M.steps(elapsed)
  if not (elapsed > 0) then return 1, 0 end
  if elapsed > M.MAX_CATCH_UP_SECONDS then return 1, M.MAX_STEP_SECONDS end
  local count = math.ceil(elapsed / M.MAX_STEP_SECONDS - 1e-9)
  return count, elapsed / count
end

-- The bunny first faces right, and turns only once it is really moving (character.ts).
M.FIRST_FACING = 1
function M.face(facing, velocity)
  if math.abs(velocity) > 0.12 then return sign(velocity) end
  return facing
end

function M.new()
  return setmetatable({
    camera_x = 0, x = 0, velocity = 0, walk_velocity = 0, idle_seconds = 0,
    height = 0, -- how far the bunny is off the floor
    keys = { left = false, right = false },
    -- The page's virtual joystick, -1..1: a held direction with a magnitude, unlike a key's -1/0/1.
    -- key_input reads the keyboard first, so a real key still wins while it is down.
    analog_x = 0,
    dragging = false, last_pointer_x = 0, drag_velocity = 0,
    suspended = false, last_foot_x = 0, walking = false, introducing = false,
    held_at = nil, following = false, -- hold: walked to a spot and kept there (sitting), the camera on it when following
    world_per_pixel = 0.0084, view_width = 9,
    steering = false, -- while the keys drive the bunny, the camera stops pulling it back to the middle
    stride = 0, rise = 0, jump_queued = false, jumped = false,
    jumps = 0, last_flip = false, -- jumps made here and whether the latest was the flip, for other visitors (lua/presence.lua)
    crouched_for = -1, landed_for = -1, jump_chain = 0, chain_direction = 0, grounded_for = 0,
    flip_jump = false, flip_direction = 0,
    -- A sideways flick walks the bunny like a held arrow key, until a jump-chain window passes without one.
    hop_direction = 0, hop_grounded = 0,
    pose = { squash = 0, rise = 0, lift = 0, airborne = false, flip = 0 },
  }, M)
end

-- name: "left" or "right".
function M:key(name, down)
  if down then self.idle_seconds, self.introducing = 0, false end
  self.keys[name] = down
end

function M:release_keys()
  self.keys.left, self.keys.right = false, false
  self.analog_x = 0
end

-- The virtual joystick's horizontal value, -1..1 (0 is centred or inside the dead zone). JS has already
-- applied the scaled radial dead zone; steer() turns the magnitude into a walk speed.
function M:analog(value)
  value = tonumber(value) or 0
  self.analog_x = clamp(value, -1, 1)
end

-- Pointer down/move/up, with x in screen pixels.
function M:press(screen_x)
  self.idle_seconds, self.introducing = 0, false
  if self:locked() then return end
  self.following = false
  self.steering = false
  self.dragging = true
  self.last_pointer_x = screen_x
  self.drag_velocity = 0
  self.velocity = 0
end

function M:drag(screen_x)
  if not self.dragging then return end
  local delta = -(screen_x - self.last_pointer_x) * self.world_per_pixel
  self.last_pointer_x = screen_x
  self.camera_x = self.camera_x + delta
  self.drag_velocity = delta * 60
end

function M:release()
  if not self.dragging then return end
  self.dragging = false
  self.velocity = clamp(self.drag_velocity, -C.move.maxScrollSpeed, C.move.maxScrollSpeed)
end

-- The canvas changed width by factor f (new / old device pixels) mid-drag: the next move is measured
-- from the same finger position in the new pixels, so the camera does not jump.
function M:rescale_pointer(f)
  if self.dragging and self.last_pointer_x then self.last_pointer_x = self.last_pointer_x * f end
end

-- The mouse wheel or a trackpad: `amount` screen pixels (deltaY, or deltaX when larger) nudge the camera
-- and add to its glide (traversal.ts wheel).
function M:wheel(amount)
  self.idle_seconds, self.introducing = 0, false
  if self:locked() then return end
  self.following = false
  self.steering = false
  local step = amount * self.world_per_pixel * C.move.wheelFactor
  self.camera_x = self.camera_x + step
  self.velocity = clamp(self.velocity + step * 8, -C.move.maxScrollSpeed, C.move.maxScrollSpeed)
end

-- A drag cut off by focus loss or suspend: it stops where it is, with no fling.
function M:cancel_drag()
  self.dragging = false
  self.velocity, self.drag_velocity = 0, 0
end

-- traversal.ts locked: the intro walk, like a suspend, keeps the visitor's input off the bunny.
function M:locked() return self.suspended or self.introducing end

function M:set_suspended(suspended)
  self.suspended = suspended
  if suspended then
    self:clear_jump_chain()
    self:release_keys()
    self.hop_direction = 0
    self.dragging = false
    self.velocity = 0
    self.stride = 0
    self.jump_queued = false
  end
end

function M:set_view(world_per_pixel, view_width)
  if world_per_pixel > 0 and world_per_pixel < math.huge then self.world_per_pixel = world_per_pixel end
  if view_width > 0 and view_width < math.huge then self.view_width = view_width end
end

function M:reset(x)
  self.camera_x, self.x, self.last_foot_x = x, x, x
  self.velocity, self.walk_velocity = 0, 0
  self.walking, self.dragging, self.steering = false, false, false
  -- A placement starts a fresh rest, as a new traversal.ts does: a visitor set down by the beanbag does not sit at once.
  self.introducing, self.idle_seconds = false, 0
  self.stride, self.height, self.rise = 0, 0, 0
  self.crouched_for, self.landed_for = -1, -1
  self.jump_queued, self.jumped, self.flip_jump = false, false, false
  self.flip_direction, self.hop_direction, self.grounded_for = 0, 0, 0
  self.analog_x = 0
  self.held_at, self.following = nil, false
  self:clear_jump_chain()
end

-- traversal.ts hold: walk to x and stay there (nil lets go); follow keeps the camera on the bunny.
function M:hold(x, follow)
  if x then self:clear_jump_chain() end
  self.held_at = x
  self.following = x ~= nil and follow == true
  if x then self.steering, self.walking = false, true end
end

-- Lets go of a hold and stays where the bunny stands, the way a released arrow key leaves it: the
-- camera stops pulling it back to the middle until the visitor moves the camera or walks again. On a
-- window wider than the room's end allows, the camera cannot centre on a spot near that end, and a bare
-- hold(nil) would walk the bunny away from it to the middle of the view.
function M:stand()
  self.held_at, self.following = nil, false
  self.walking, self.stride = false, 0
  self.steering = true
end

-- A bunny left standing (a released key, stand()) that the view no longer shows, after a resize or a
-- turn of the phone narrowed it, walks back into the view: the camera pulls it again.
function M:keep_in_view(camera_x, half_width)
  if self.steering and self.stride == 0 and not self:key_input_down() and math.abs(self.x - camera_x) > half_width then
    self.steering = false
  end
end

function M:is_held() return self.held_at ~= nil and self.x == self.held_at and not self.walking end
function M:is_steered() return self:key_input() ~= 0 end
function M:is_intro() return self.introducing end

-- traversal.ts playIntro: the opening walk in from the front door, the camera already at the entrance.
function M:play_intro(start_x, target_x)
  self:clear_jump_chain()
  self.camera_x, self.x, self.last_foot_x = target_x, start_x, start_x
  self.velocity, self.walk_velocity = 0, 0
  self.walking, self.introducing, self.steering, self.stride = true, true, false, 0
end

-- One movement step of `dt` seconds on the floor strip [min, max]. Call it M.steps(frame_dt) times.
function M:update(dt, min, max, external_velocity)
  if self.hop_direction ~= 0 then
    if self.height == 0 and self.crouched_for < 0 then self.hop_grounded = self.hop_grounded + dt
    else self.hop_grounded = 0 end
    if self.hop_grounded > C.jump.combo.windowSeconds or self:locked() or self.held_at then self.hop_direction = 0 end
  end
  local input = self:key_input()
  if not self:locked() and not self.held_at and (input ~= 0 or (self.steering and self.stride ~= 0)) then
    self:steer(dt, input, min, max)
  elseif not self:locked() then
    self:move_camera(dt, min, max)
  end
  if not self.steering then self:walk_toward(dt) end
  self:enforce_leash()
  local velocity = external_velocity or (dt > 0 and (self.x - self.last_foot_x) / dt or 0)
  self:update_jump(dt, velocity)
  if self.following then self.camera_x, self.velocity = self.x, 0 end

  self.walk_velocity = (self.walking or self.steering) and dt > 0 and (self.x - self.last_foot_x) / dt or 0
  self.last_foot_x = self.x
  if self.introducing and not self.walking then self.introducing = false end

  local resting = not self:locked() and not self.dragging and not self.walking
    and not self.keys.left and not self.keys.right and self.hop_direction == 0
    and math.abs(self.analog_x) < 0.02
    and self.height == 0 and math.abs(self.velocity) < 0.01
  self.idle_seconds = resting and self.idle_seconds + dt or 0
end

-- A jump from a flick: direction -1 or 1 also walks that way; 0 hops in place.
function M:hop(direction)
  if not self:jump() then return false end
  if direction ~= 0 then
    self.hop_direction = sign(direction)
    self.hop_grounded = 0
  end
  return true
end

-- Queues a jump; false when the bunny cannot jump now (suspended or in the air).
function M:jump()
  if self:locked() or self.held_at or self.height > 0 then return false end
  self.jump_queued = true
  self.idle_seconds = 0
  return true
end

-- True once for each jump that leaves the floor, for its sound.
function M:take_jump()
  local jumped = self.jumped
  self.jumped = false
  return jumped
end

function M:is_airborne()
  return self.height > 0
end

-- A little extra horizontal travel during the fourth moving jump.
function M:jump_speed_multiplier()
  return (self.flip_jump and self:is_airborne()) and C.jump.combo.speedMultiplier or 1
end

function M:clear_jump_chain()
  self.jump_chain = 0
  self.chain_direction = 0
end

-- The squash, stretch, height and flip (degrees) of the jump, for the bunny's pose.
function M:jump_pose()
  local J = C.jump
  local launch = math.sqrt(2 * J.gravity * J.height * (self.flip_jump and J.combo.heightMultiplier or 1))
  local pose = self.pose
  pose.airborne = self.height > 0
  pose.lift = self.height / J.height
  pose.rise = pose.airborne and clamp(self.rise / launch, -1, 1) or 0
  local progress = clamp((1 - self.rise / launch) / 2, 0, 1)
  pose.flip = (self.flip_jump and pose.airborne)
    and self.flip_direction * 360 * progress * progress * (3 - 2 * progress) or 0
  if self.crouched_for >= 0 then
    pose.squash = -J.squash * math.sin((math.pi / 2) * math.min(1, self.crouched_for / J.crouchSeconds))
  elseif pose.airborne then
    pose.squash = J.stretch * math.abs(pose.rise)
  elseif self.landed_for >= 0 then
    -- Squash on touching down, then a small overshoot back to standing.
    local t = self.landed_for / J.landSeconds
    pose.squash = -J.landSquash * math.cos(t * math.pi * 1.5) * (1 - t)
  else
    pose.squash = 0
  end
  return pose
end

function M:update_jump(dt, velocity)
  local J = C.jump
  local can_jump = not self:locked() and not self.held_at
  local direction = math.abs(velocity) > 0.12 and sign(velocity) or 0
  if self.height == 0 then
    self.grounded_for = self.grounded_for + dt
    if not can_jump or direction == 0 or direction ~= self.chain_direction or self.grounded_for > J.combo.windowSeconds then
      self:clear_jump_chain()
    end
  end
  if self.jump_queued and self.height == 0 and self.crouched_for < 0 and can_jump then self.crouched_for = 0 end
  self.jump_queued = false

  if self.crouched_for >= 0 then
    if not can_jump then
      self.crouched_for = -1
    else
      self.crouched_for = self.crouched_for + dt
      if self.crouched_for >= J.crouchSeconds then
        self.crouched_for = -1
        self.landed_for = -1
        self.jump_chain = direction == 0 and 0 or self.jump_chain + 1
        self.chain_direction = direction
        self.flip_jump = self.jump_chain == J.combo.count
        self.flip_direction = direction
        if self.flip_jump then self.jump_chain = 0 end
        self.rise = math.sqrt(2 * J.gravity * J.height * (self.flip_jump and J.combo.heightMultiplier or 1))
        self.height = self.rise * dt
        self.jumped = true
        self.jumps, self.last_flip = self.jumps + 1, self.flip_jump
      end
    end
  end

  if self.landed_for >= 0 then
    self.landed_for = self.landed_for + dt
    if self.landed_for >= J.landSeconds then self.landed_for = -1 end
  end
  if self.height == 0 then return end
  self.rise = self.rise - J.gravity * dt
  self.height = self.height + self.rise * dt
  if self.height <= 0 then
    self.height = 0
    self.rise = 0
    self.landed_for = 0
    self.grounded_for = 0
    self.flip_jump = false
  end
end

function M:key_input_down() return self.keys.left or self.keys.right or self.analog_x ~= 0 end

function M:key_input()
  local held = (self.keys.right and 1 or 0) - (self.keys.left and 1 or 0)
  if held ~= 0 then return held end
  -- The joystick is analog: steer() accelerates toward input * walkSpeed, so a small output is a slow
  -- walk and the dead-zone edge starts from rest (no jump from 0 to full speed).
  if math.abs(self.analog_x) > 0.02 then return self.analog_x end
  return self.hop_direction
end

function M:steer(dt, input, min, max)
  local mv = C.move
  self.steering = true
  self.walking = false
  self.velocity = 0

  local change = input * mv.walkSpeed * self:jump_speed_multiplier() - self.stride
  local most = mv.keyAccel * dt
  self.stride = self.stride + clamp(change, -most, most)
  self.x = self.x + self.stride * dt
  if self.x <= min or self.x >= max then
    self.x = clamp(self.x, min, max)
    self.stride = 0
  end

  -- The camera holds still until the bunny comes within lookAhead of the edge it walks toward.
  -- Near the room's ends the window narrows, so the camera still reaches the end walls.
  local slack = math.max(0, self.view_width / 2 - self.view_width * mv.lookAhead)
  local ahead = math.min(slack, self.x - min)
  local behind = math.min(slack, max - self.x)
  local want = clamp(self.camera_x, self.x - behind, self.x + ahead)
  local gap = want - self.camera_x
  -- A bunny already outside the window (after a drag) is caught up gently, not snapped to.
  local nxt = math.abs(gap) > 0.5 and self.camera_x + gap * math.min(1, dt * 12) or want
  self.camera_x = clamp(nxt, min, max)
end

function M:move_camera(dt, min, max)
  if not self.dragging then
    self.velocity = self.velocity - self.velocity * math.min(1, C.move.damping * dt)
  end
  self.velocity = clamp(self.velocity, -C.move.maxScrollSpeed, C.move.maxScrollSpeed)
  if not self.dragging then self.camera_x = self.camera_x + self.velocity * dt end

  if self.camera_x < min then
    self.camera_x = min
    self.velocity = 0
  elseif self.camera_x > max then
    self.camera_x = max
    self.velocity = 0
  end
end

function M:walk_toward(dt)
  if self.suspended then
    self.walking = false
    return
  end
  local ch = C.character
  local target = self.held_at or self.camera_x
  local gap = target - self.x
  local distance = math.abs(gap)

  if not self.walking and distance > ch.followStartDistance then self.walking = true end
  if self.walking and distance <= ch.followStopDistance then
    self.walking = false
    self.x = target
    return
  end
  if not self.walking then return end

  local speed = math.min(C.move.walkSpeed * self:jump_speed_multiplier(), distance / ch.arriveSeconds)
  local step = sign(gap) * speed * dt
  self.x = math.abs(step) >= distance and target or self.x + step
end

function M:enforce_leash()
  if self.steering or self.held_at then return end
  local max = C.character.maxTrailDistance
  local gap = self.camera_x - self.x
  if math.abs(gap) <= max then return end
  self.x = self.camera_x - sign(gap) * max
  self.walking = true
end

return M
