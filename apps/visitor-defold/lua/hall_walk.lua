-- Hall movement follows connected surfaces. Traversal owns jumps and locks.
local C = require "lua.config"
local Traversal = require "lua.traversal"
local Plan = require "lua.hall_plan"
local Floor = require "lua.hall_floor"
local Camera = require "lua.hall_camera"

local M = setmetatable({}, { __index = Traversal })
M.__index = M

M.SPEED = 300 * Plan.U
local REACH = 90 * Plan.U

local function clamp(v, lo, hi) return math.max(lo, math.min(hi, v)) end
local function portal_at(self)
  local best, distance = nil, REACH
  for _, p in ipairs(self.plan.portals) do
    if math.abs(p.x - self.x) <= distance and math.abs(p.y - self.y) <= distance then
      local d = Floor.reach(self.plan, self.x, self.y, p.x, p.y)
      if d and d <= distance then best, distance = p, d end
    end
  end
  return best
end

function M.new(plan)
  local t = setmetatable(Traversal.new(), M)
  t.plan, t.keys = plan, { left = false, right = false, up = false, down = false }
  t.y, t.vx, t.vy, t.analog_y = 0, 0, 0, 0
  t.look = { x = 0, y = 0 }          -- panel selection point
  t.pan = { x = 0, y = 0 }           -- unspent drag distance
  t.drag_pan = { x = 0, y = 0 }
  t.camera_x, t.camera_y = 0, 0      -- world
  t.view_width, t.view_height = Camera.view(1366, 768, 768)
  return t
end

-- A new hall may no longer have the room the visitor is in: they start again at the entrance.
function M:set_plan(plan)
  self.plan, self.room = plan, nil
  if plan.surface_at(self.x, self.y) then return end
  if self.on_cancel then self.on_cancel() end
  self:reset(plan.places.entrance.x, plan.places.entrance.y)
end

function M:set_view(world_per_pixel, view_width, view_height)
  if view_width ~= self.view_width or view_height ~= self.view_height then self.room = nil end
  Traversal.set_view(self, world_per_pixel, view_width)
  if view_height and view_height > 0 and view_height < math.huge then self.view_height = view_height end
end

function M:release_keys()
  for name in pairs(self.keys) do self.keys[name] = false end
  self.analog_x, self.analog_y, self.blocked = 0, 0, false
end

function M:set_suspended(suspended)
  Traversal.set_suspended(self, suspended)
  if suspended then
    self.vx, self.vy, self.pan.x, self.pan.y = 0, 0, 0, 0
    if not self.held_at then self.legs, self.walking = nil, false end
  end
end

-- Puts the visitor down, the camera on them at once.
function M:reset(x, y)
  Traversal.reset(self, x)
  self.panned, self.blocked, self.panel = false, false, nil
  self:cancel_drag()
  self.x, self.y = Floor.nearest(self.plan, x, y)
  self.last_foot_x, self.last_foot_y = self.x, self.y
  self.vx, self.vy, self.analog_y, self.pan.x, self.pan.y = 0, 0, 0, 0, 0
  self.legs, self.look.x, self.look.y = nil, self.x, self.y
  self:aim(0)
end

local function route(self, x, y)
  self.legs = Floor.path(self.plan, self.x, self.y, x, y)
  self.walking = #self.legs > 0
end

-- Walk to a point and stay there (no point lets go); the camera comes along when following.
function M:hold(x, y, follow)
  if not x then return self:stand() end
  self:cancel_drag()
  self.nudged = false
  self:clear_jump_chain()
  x, y = Floor.nearest(self.plan, x, y)
  self.held_at, self.following, self.steering = { x = x, y = y }, follow == true, false
  self.vx, self.vy = 0, 0
  route(self, x, y)
end

-- A tap on the floor.
function M:go(x, y)
  if self:locked() then return false end
  if self.held_at then self.nudged = true return false end
  if self.on_cancel then self.on_cancel() end
  self.idle_seconds, self.steering, self.panned = 0, false, false
  self.pan.x, self.pan.y = 0, 0
  route(self, Floor.nearest(self.plan, x, y))
  return self.walking
end

function M:stand()
  self.held_at, self.following = nil, false
  self.legs, self.walking, self.vx, self.vy = nil, false, 0, 0
  self.panned, self.nudged = false, false
end

function M:is_held()
  local h = self.held_at
  return h ~= nil and not self.walking
end
function M:is_steered() local x, y = self:direction() return x ~= 0 or y ~= 0 end

function M:play_intro(x, y, to_x, to_y)
  self:reset(x, y)
  self:clear_jump_chain()
  self.introducing = true
  self.look.x, self.look.y = to_x, to_y
  route(self, to_x, to_y)
  self:aim(0)
end

function M:press(screen_x, screen_y)
  self.idle_seconds, self.introducing = 0, false
  if self:locked() then return end
  self.following = false
  self.dragging = true
  self.last_pointer_x, self.last_pointer_y = screen_x, screen_y
  self.pan.x, self.pan.y, self.drag_pan.x, self.drag_pan.y = 0, 0, 0, 0
end

local function cancel_route(self)
  if not self.held_at then self.legs, self.walking = nil, false end
  if self.on_cancel then self.on_cancel() end
end

function M:key(name, down)
  Traversal.key(self, name, down)
  if down and not self.suspended and not self.blocked then
    cancel_route(self)
    if not self.held_at then self.steering, self.panned = true, false end
    self.pan.x, self.pan.y = 0, 0
  end
  if not self:key_input_down() then self.blocked = false end
end

-- Accumulate a drag in world units. Spend it at walking speed, even if the
-- platform reports the entire gesture in one event.
local function shift(self, dx, dy)
  cancel_route(self)
  if self.held_at then self.nudged = true return end
  self.panned = true
  local room = self.plan.room_at(self.x, self.y)
  local limit = room.x1 - room.x0
  self.pan.x = clamp(self.pan.x + dx, -limit, limit)
  self.pan.y = clamp(self.pan.y + dy, -limit, limit)
end

function M:drag(screen_x, screen_y)
  if not self.dragging then return end
  local dx = -(screen_x - self.last_pointer_x) * self.world_per_pixel
  local dy = -(screen_y - self.last_pointer_y) * self.world_per_pixel
  self.last_pointer_x, self.last_pointer_y = screen_x, screen_y
  if dx == 0 and dy == 0 then return end
  self.steering = false
  shift(self, dx, dy)
end

function M:release()
  if not self.dragging then return end
  self.dragging = false
end

function M:cancel_drag()
  self.dragging, self.panned = false, false
  self.pan.x, self.pan.y, self.drag_pan.x, self.drag_pan.y = 0, 0, 0, 0
end

function M:rescale_pointer(fx, fy)
  Traversal.rescale_pointer(self, fx)
  if self.dragging and self.last_pointer_y then self.last_pointer_y = self.last_pointer_y * (fy or fx) end
end

-- The wheel's x and y in screen pixels, y down the page.
function M:wheel(dx, dy)
  self.idle_seconds, self.introducing = 0, false
  if self:locked() then return end
  self.following, self.steering = false, false
  local k = self.world_per_pixel * C.move.wheelFactor
  shift(self, dx * k, -(dy or 0) * k)
end

-- Where the keys, the joystick or a sideways flick send the visitor: at most 1 long, so diagonals are no faster.
function M:direction()
  if self.blocked then return 0, 0 end
  local k = self.keys
  local x, y = (k.right and 1 or 0) - (k.left and 1 or 0), (k.up and 1 or 0) - (k.down and 1 or 0)
  if x == 0 and y == 0 then
    x, y = self.analog_x or 0, -(self.analog_y or 0) -- the page's stick is y down
    if x * x + y * y < 0.0004 then x, y = self.hop_direction, 0 end
  end
  local len = math.sqrt(x * x + y * y)
  if len > 1 then x, y = x / len, y / len end
  return x, y
end
function M:key_input_down()
  local k = self.keys
  return k.left or k.right or k.up or k.down or self.analog_x ~= 0 or self.analog_y ~= 0
end

local function portal(plan, id)
  for _, p in ipairs(plan.portals) do
    if p.id == id then return p end
  end
end

local function cross(self, id)
  local p = portal(self.plan, id)
  local dest = p and portal(self.plan, p.to)
  if not dest then return false end
  local a = dest.arrive
  self.x, self.y, self.facing = a.x, a.y, a.facing
  -- The gap between rooms contributes neither velocity nor stride.
  self.last_foot_x, self.last_foot_y = a.x, a.y
  self.velocity_x, self.velocity_y = 0, 0
  self.blocked = self:key_input_down()
  self.hop_direction, self.jump_queued = 0, false
  self:cancel_drag()
  self:aim(0)
  if self.on_enter then self.on_enter(p) end
  return true
end

-- Call once on the press edge. A route carries its own explicit portal legs.
function M:use_portal(id)
  if self.blocked or self:locked() or self.held_at then return false end
  local p = portal_at(self)
  if not p or p.id ~= id then return false end
  cancel_route(self)
  self:stand()
  return cross(self, id)
end

local function follow_legs(self, step)
  local legs = self.legs
  if not legs then return end
  while legs[1] do
    local p = legs[1]
    local dx, dy = p.x - self.x, p.y - self.y
    local d = math.sqrt(dx * dx + dy * dy)
    if d > step + 1e-9 then
      self.x, self.y = self.x + dx * step / d, self.y + dy * step / d
      return
    end
    self.x, self.y = p.x, p.y
    table.remove(legs, 1)
    step = math.max(0, step - d)
    if p.portal and not cross(self, p.portal) then break end
  end
  self.legs, self.walking = nil, false
end

function M:aim(dt)
  local room = self.plan.room_at(self.x, self.y)
  if not room then return end
  if room ~= self.room then
    self.room, self.panel = room, nil
    self.panels = Camera.panels(self.plan, room, self.view_width, self.view_height, self.clear)
  end
  self.at_portal = portal_at(self)
  local look = self.look
  if not self.introducing then look.x, look.y = self.x, self.y end
  if self.panned then
    look.x = clamp(self.x + self.pan.x, room.x0, room.x1)
  end
  local choice = Camera.pick(self.panels, look.x, look.y, self.panel)
  -- Even a long drag must not cut away from the visitor.
  local next_panel = self.panels[choice]
  if self.x < next_panel.x0 + 48 * Plan.U or self.x > next_panel.x1 - 48 * Plan.U then
    choice = Camera.pick(self.panels, self.x, self.y, self.panel)
  end
  self.panel = choice
  local p = self.panels[self.panel]
  self.camera_x, self.camera_y = p.cx, p.cy
end

function M:update(dt)
  if dt > Traversal.MAX_CATCH_UP_SECONDS then dt = Traversal.MAX_STEP_SECONDS end
  if not self:key_input_down() then self.blocked = false end
  if self.hop_direction ~= 0 then
    if self.height == 0 and self.crouched_for < 0 then self.hop_grounded = self.hop_grounded + dt else self.hop_grounded = 0 end
    if self.hop_grounded > C.jump.combo.windowSeconds or self:locked() or self.held_at then self.hop_direction = 0 end
  end
  local x, y = self:direction()
  local step = M.SPEED * self:jump_speed_multiplier() * dt
  local manual = not self:locked() and not self.held_at
  if manual and (x ~= 0 or y ~= 0) then
    if not self.steering or self.walking then cancel_route(self) end
    self.steering, self.panned = true, false
    self.pan.x, self.pan.y = 0, 0
    self.x, self.y = Floor.advance(self.plan, self.x, self.y, x, y, step * math.sqrt(x * x + y * y))
  elseif manual and self.panned then
    local dx, dy = self.pan.x, self.pan.y
    local d = math.sqrt(dx * dx + dy * dy)
    if d > 0 then
      local move = math.min(d, step)
      self.x, self.y = Floor.advance(self.plan, self.x, self.y, dx / d, dy / d, move)
      self.pan.x, self.pan.y = dx * (1 - move / d), dy * (1 - move / d)
    end
    self.panned = d > step
  elseif not self.suspended then
    self.steering, self.panned = false, false
    follow_legs(self, step)
  end
  local fx, fy = 0, 0
  if dt > 0 then fx, fy = (self.x - self.last_foot_x) / dt, (self.y - self.last_foot_y) / dt end
  self.vx, self.vy = fx, fy
  -- The chain of hops that ends in a flip counts any way of moving; straight up or down it goes the way it last did.
  local along = math.abs(fx) > 0.12 and fx or math.abs(fy) > 0.12 and (self.chain_direction < 0 and -1 or 1) or 0
  self:update_jump(dt, along)
  self.last_foot_x, self.last_foot_y, self.velocity_x, self.velocity_y = self.x, self.y, fx, fy
  if self.introducing and not self.walking then self.introducing = false end
  local resting = not self:locked() and not self.dragging and not self.walking and not self:key_input_down()
    and self.hop_direction == 0 and self.height == 0 and self.pan.x == 0 and self.pan.y == 0 and self.vx == 0 and self.vy == 0
  self.idle_seconds = resting and self.idle_seconds + dt or 0
  self:aim(dt)
end

-- Remaining drag for callers waiting for the view to rest.
function M:gliding() return math.max(math.abs(self.pan.x), math.abs(self.pan.y)) end

return M
