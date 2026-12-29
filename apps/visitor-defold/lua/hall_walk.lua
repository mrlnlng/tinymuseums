-- How the visitor walks the hall's floor in two directions (lua/hall_plan.lua floor units), and where the camera
-- looks. Jumps, flicks, the idle clock and the locks are lua/traversal.lua's own. No Defold calls.
local C = require "lua.config"
local Traversal = require "lua.traversal"
local Plan = require "lua.hall_plan"
local Floor = require "lua.hall_floor"
local Camera = require "lua.hall_camera"

local M = setmetatable({}, { __index = Traversal })
M.__index = M

M.SPEED = 4.6 * Plan.S
local ACCEL = M.SPEED * 6
local ARRIVE, CLOSE = 0.18, 0.02 -- seconds over which a walk slows to its end; a leg this near is done
local PULL, REPATH = 0.7, 0.15 -- how far a dragged view gets ahead before the visitor sets off, and how often they look again
local MAX_PAN = 60

local function clamp(v, lo, hi) return math.max(lo, math.min(hi, v)) end
local function toward(v, goal, most) return v + clamp(goal - v, -most, most) end

function M.new(plan)
  local t = setmetatable(Traversal.new(), M)
  t.plan, t.keys = plan, { left = false, right = false, up = false, down = false }
  t.y, t.vx, t.vy, t.analog_y = 0, 0, 0, 0
  t.look = { x = 0, y = 0 }          -- the floor point the camera keeps where the feet belong
  t.pan = { x = 0, y = 0 }           -- how fast a flung view still glides
  t.drag_pan = { x = 0, y = 0 }
  t.camera_x, t.camera_y = 0, 0      -- world
  t.view_width, t.view_height = 1, 1
  t.repath = 0
  return t
end

function M:set_plan(plan) self.plan = plan end

function M:set_view(world_per_pixel, view_width, view_height)
  Traversal.set_view(self, world_per_pixel, view_width)
  if view_height and view_height > 0 and view_height < math.huge then self.view_height = view_height end
end

function M:release_keys()
  for name in pairs(self.keys) do self.keys[name] = false end
  self.analog_x, self.analog_y = 0, 0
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
  self.x, self.y = Floor.nearest(self.plan, x, y)
  self.last_foot_x, self.last_foot_y = self.x, self.y
  self.vx, self.vy, self.analog_y, self.pan.x, self.pan.y = 0, 0, 0, 0, 0
  self.legs, self.look.x, self.look.y = nil, self.x, self.y
  self:aim(1e3)
end

local function route(self, x, y)
  self.legs = Floor.path(self.plan, self.x, self.y, x, y)
  self.walking = #self.legs > 0
end

-- Walk to a point and stay there (no point lets go); the camera comes along when following.
function M:hold(x, y, follow)
  if not x then return self:stand() end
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
  self:aim(1e3)
end

function M:press(screen_x, screen_y)
  self.idle_seconds, self.introducing = 0, false
  if self:locked() then return end
  self.following = false
  self.dragging = true
  self.last_pointer_x, self.last_pointer_y = screen_x, screen_y
  self.pan.x, self.pan.y, self.drag_pan.x, self.drag_pan.y = 0, 0, 0, 0
end

local function shift(self, dx, dy)
  self.nudged = self.held_at ~= nil -- a seated visitor gets up for it (lua/hall_sitting.lua)
  local b, look = self.plan.bounds, self.look
  if not self.panned then -- from where the camera really is, or a view held at the building's edge would not move at first
    look.x, look.y = Camera.looked_at(self.camera_x, self.camera_y, self.view_height)
    self.panned = true
  end
  look.x, look.y = clamp(look.x + dx, b.x0, b.x1), clamp(look.y + dy, b.y0, b.y1)
end

function M:drag(screen_x, screen_y)
  if not self.dragging then return end
  local dx = -(screen_x - self.last_pointer_x) * self.world_per_pixel
  local dy = -(screen_y - self.last_pointer_y) * self.world_per_pixel / Plan.K
  self.last_pointer_x, self.last_pointer_y = screen_x, screen_y
  if dx == 0 and dy == 0 then return end
  self.steering = false
  shift(self, dx, dy)
  self.drag_pan.x, self.drag_pan.y = dx * 60, dy * 60
end

function M:release()
  if not self.dragging then return end
  self.dragging = false
  self.pan.x, self.pan.y = clamp(self.drag_pan.x, -MAX_PAN, MAX_PAN), clamp(self.drag_pan.y, -MAX_PAN, MAX_PAN)
end

function M:cancel_drag()
  self.dragging = false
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
  shift(self, dx * k, -(dy or 0) * k / Plan.K)
end

-- Where the keys, the joystick or a sideways flick send the visitor: at most 1 long, so diagonals are no faster.
function M:direction()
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

local function steer(self, dt, x, y)
  self.steering, self.walking, self.legs, self.panned = true, false, nil, false
  self.pan.x, self.pan.y = 0, 0
  local speed = M.SPEED * self:jump_speed_multiplier()
  self.vx, self.vy = toward(self.vx, x * speed, ACCEL * dt), toward(self.vy, y * speed, ACCEL * dt)
  local nx, ny = Floor.slide(self.plan, self.x, self.y, self.x + self.vx * dt, self.y + self.vy * dt)
  if math.abs(nx - self.x) < 1e-6 then self.vx = 0 end
  if math.abs(ny - self.y) < 1e-6 then self.vy = 0 end
  self.x, self.y = nx, ny
end

-- Along the legs of the route, slowing into its end.
local function follow_legs(self, dt)
  local legs = self.legs
  if not legs or #legs == 0 then self.walking = false return end
  local rest, px, py = 0, self.x, self.y
  for _, p in ipairs(legs) do
    rest = rest + math.sqrt((p.x - px) ^ 2 + (p.y - py) ^ 2)
    px, py = p.x, p.y
  end
  local step = math.min(M.SPEED * self:jump_speed_multiplier(), math.max(rest / ARRIVE, 0.4)) * dt
  while step > 0 and legs[1] do
    local dx, dy = legs[1].x - self.x, legs[1].y - self.y
    local d = math.sqrt(dx * dx + dy * dy)
    if d <= math.max(step, CLOSE) then
      self.x, self.y = legs[1].x, legs[1].y
      table.remove(legs, 1)
      step = step - d
    else
      self.x, self.y, step = self.x + dx / d * step, self.y + dy / d * step, 0
    end
  end
  if #legs == 0 then self.legs, self.walking = nil, false end
end

-- A view dragged or flung away takes the visitor along, round the walls.
local function trail(self, dt)
  local pan, damp = self.pan, math.min(1, C.move.damping * dt)
  if not self.dragging and (pan.x ~= 0 or pan.y ~= 0) then
    shift(self, pan.x * dt, pan.y * dt)
    pan.x, pan.y = pan.x * (1 - damp), pan.y * (1 - damp)
    if math.abs(pan.x) + math.abs(pan.y) < 0.05 then pan.x, pan.y = 0, 0 end
  end
  if not self.panned then return end
  self.repath = self.repath - dt
  if self.repath > 0 then return end
  local gx, gy = Floor.nearest(self.plan, self.look.x, self.look.y)
  local from = self.legs and self.legs[#self.legs] or self
  if (gx - from.x) ^ 2 + (gy - from.y) ^ 2 > PULL ^ 2 then
    route(self, gx, gy)
    self.repath = REPATH
  end
end

-- The camera for this frame, in world units.
function M:aim(dt)
  local look = self.look
  if not self.panned and not self.introducing then look.x, look.y = self.x, self.y end
  local wx, wy = Plan.world(look.x, look.y)
  local tx, ty = Camera.target(self.plan, wx, wy, self.view_width, self.view_height, self.beyond)
  if self.panned then self.camera_x, self.camera_y = tx, ty return end
  self.camera_x, self.camera_y = Camera.follow(self.camera_x, tx, dt), Camera.follow(self.camera_y, ty, dt)
end

function M:update(dt)
  if self.hop_direction ~= 0 then
    if self.height == 0 and self.crouched_for < 0 then self.hop_grounded = self.hop_grounded + dt else self.hop_grounded = 0 end
    if self.hop_grounded > C.jump.combo.windowSeconds or self:locked() or self.held_at then self.hop_direction = 0 end
  end
  local x, y = self:direction()
  if not self:locked() and not self.held_at and (x ~= 0 or y ~= 0 or self.steering and (self.vx ~= 0 or self.vy ~= 0)) then
    steer(self, dt, x, y)
  elseif not self.suspended then
    if not self:locked() and not self.held_at then trail(self, dt) end
    if self.held_at then self.panned = false end
    follow_legs(self, dt)
  end
  local fx, fy = 0, 0
  if dt > 0 then fx, fy = (self.x - self.last_foot_x) / dt, (self.y - self.last_foot_y) / dt end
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

-- How fast the view glides, for what waits until it rests.
function M:gliding() return math.max(math.abs(self.pan.x), math.abs(self.pan.y)) end

return M
