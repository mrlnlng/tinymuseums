-- Walking the hall: left and right along its floors (lua/hall_floor.lua), a little back and forward on them, up and down
-- its stairs, and through its arches, with the view following. A swipe moves the view, and the visitor walks after it.
-- Traversal owns jumps and locks.
local C = require "lua.config"
local Traversal = require "lua.traversal"
local Plan = require "lua.hall_plan"
local Floor = require "lua.hall_floor"
local Camera = require "lua.hall_camera"
local Join = require "lua.hall_join"

local M = setmetatable({}, { __index = Traversal })
M.__index = M

local U, UP = Plan.U, Plan.UPSTAIRS
M.SPEED = 300 * U
M.STEP_SECONDS = 0.95         -- through an arch; twice that with reduced motion
local REACH = 90 * U          -- a tapped arch is taken from this near
local HOLD_SECONDS = 0.13     -- a push this long at an arch takes it
local DEPTH_SPEED = 0.6 * M.SPEED
local BEHIND = 30 * U         -- this far back is behind the plants
local OUT = 70 * U            -- this far past the view's edge nothing of the visitor shows
local EASE = 200 * U          -- how much walking it takes the view to come most of the way back to its place

local function clamp(v, lo, hi) return math.max(lo, math.min(hi, v)) end
local function toward(v, to, by) return v < to and math.min(to, v + by) or math.max(to, v - by) end

-- The nearest arch or runner on this floor within `reach`; `kind`: only that one.
local function portal_at(self, reach, kind)
  local best, distance = nil, reach
  for _, p in ipairs(self.plan.portals) do
    if (kind and p.kind == kind or not kind and (p.kind == "arch" or p.kind == "runner")) and math.abs(p.y - self.y) < 1e-6
      and math.abs(p.x - self.x) <= distance then best, distance = p, math.abs(p.x - self.x) end
  end
  return best
end

function M.new(plan)
  local t = setmetatable(Traversal.new(), M)
  t.plan, t.keys = plan, { left = false, right = false, up = false, down = false }
  t.spent = {}                       -- what was held through an arch or to a stair's end: it does nothing until let go
  t.y, t.vx, t.vy, t.analog_y = 0, 0, 0, 0
  t.depth, t.behind, t.pushed, t.pace = 0, false, 0, 0
  t.facing = Traversal.FIRST_FACING
  t.panned, t.trailing = false, false -- the view was swiped off the visitor; they are walking after it
  t.dragged = 0                      -- how far the finger took the view since the last step
  t.camera_x, t.camera_y = 0, 0      -- world
  t.view_width, t.view_height = Camera.view(1366, 768, 768)
  return t
end

-- A new hall may no longer have the room the visitor is in: they start again at the entrance.
function M:set_plan(plan)
  self.plan, self.room = plan, self.room and plan.room_at(self.x)
  if plan.surface_at(self.x, self.y) then return end
  if self.on_cancel then self.on_cancel() end
  self:reset(plan.places.entrance.x, plan.places.entrance.y)
end

function M:set_view(world_per_pixel, view_width, view_height)
  -- The canvas's resolution may change by itself: the odd pixel that rounds away is no new view.
  if math.abs(view_width / self.view_width - 1) > 0.01 or math.abs(view_height / self.view_height - 1) > 0.01 then self.room = nil end
  Traversal.set_view(self, world_per_pixel, view_width)
  if view_height and view_height > 0 and view_height < math.huge then self.view_height = view_height end
end

function M:release_keys()
  for name in pairs(self.keys) do self.keys[name] = false end
  self.analog_x, self.analog_y, self.spent = 0, 0, {}
end

function M:set_suspended(suspended)
  Traversal.set_suspended(self, suspended)
  if suspended then
    self.vx, self.vy = 0, 0
    self:cancel_drag()
    if not self.held_at then self.legs, self.walking = nil, false end
  end
end

-- Puts the visitor down, the camera on them at once.
function M:reset(x, y)
  Traversal.reset(self, x)
  self.spent, self.step, self.crossing, self.room = {}, nil, nil, nil
  self.depth, self.behind, self.pushed, self.pace = 0, false, 0, 0
  self:cancel_drag()
  self.x, self.y = Floor.nearest(self.plan, x, y)
  self.last_foot_x, self.last_foot_y = self.x, self.y
  self.vx, self.vy, self.analog_y = 0, 0, 0
  self.legs = nil
  self:aim()
end

local function route(self, x, y)
  local s = self.step
  -- From the middle of an arch the way goes on from the far side.
  local at = s and not s.entered and s.to.arrive or self
  self.legs = Floor.path(self.plan, at.x, at.y, x, y)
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
  self.idle_seconds, self.steering = 0, false
  self:cancel_drag()
  route(self, Floor.nearest(self.plan, x, y))
  return self.walking
end

function M:stand()
  self.held_at, self.following = nil, false
  self.legs, self.walking, self.vx, self.vy = nil, false, 0, 0
  self.nudged = false
  self:cancel_drag()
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
  route(self, to_x, to_y)
end

function M:press(screen_x, screen_y)
  self.idle_seconds, self.introducing = 0, false
  if self:locked() then return end
  self.following = false
  self.dragging = true
  self.last_pointer_x, self.last_pointer_y = screen_x, screen_y
  self.velocity, self.drag_velocity, self.dragged = 0, 0, 0
end

local function cancel_route(self)
  if not self.held_at then self.legs, self.walking = nil, false end
  if self.on_cancel then self.on_cancel() end
end

function M:key(name, down)
  Traversal.key(self, name, down)
  self.spent[name] = nil
  if down and not self.suspended then
    cancel_route(self)
    if not self.held_at then self.steering = true end
    self:cancel_drag()
  end
end

-- Moves the view along the floor the visitor is on, as far as its ends; returns how far it went.
local function look(self, dx)
  local x0, x1 = Join.span(self.plan, self.room, Join.floor(self.room, self.y))
  local half, was = self.view_width / 2, self.camera_x
  if x1 - x0 > self.view_width then self.camera_x = clamp(was + dx, math.min(was, x0 + half), math.max(was, x1 - half)) end
  return self.camera_x - was
end

-- The visitor swiped or scrolled the view by dx. Inside an arch and on a stair the view stays with them.
local function shift(self, dx)
  if self.step or not self.room or self.y > 0 and self.y < UP then return 0 end
  cancel_route(self)
  if self.held_at then self.nudged = true return 0 end
  self.steering = false
  local moved = look(self, dx)
  if moved ~= 0 then self.panned = true end
  return moved
end

function M:drag(screen_x, screen_y)
  if not self.dragging then return end
  local dx = -(screen_x - self.last_pointer_x) * self.world_per_pixel
  self.last_pointer_x, self.last_pointer_y = screen_x, screen_y
  if dx ~= 0 then self.dragged = self.dragged + shift(self, dx) end
end

function M:release()
  if not self.dragging then return end
  self.dragging = false
  self.velocity = self.panned and clamp(self.drag_velocity, -C.move.maxScrollSpeed, C.move.maxScrollSpeed) or 0
end

function M:cancel_drag()
  self.dragging, self.panned, self.trailing = false, false, false
  self.velocity, self.drag_velocity, self.dragged = 0, 0, 0
end

function M:rescale_pointer(fx, fy)
  Traversal.rescale_pointer(self, fx)
  if self.dragging and self.last_pointer_y then self.last_pointer_y = self.last_pointer_y * (fy or fx) end
end

-- The wheel's x and y in screen pixels, y down the page: the larger one moves the view, down to the right.
function M:wheel(dx, dy)
  self.idle_seconds, self.introducing = 0, false
  if self:locked() then return end
  self.following = false
  dy = dy or 0
  local step = (math.abs(dx) > math.abs(dy) and dx or dy) * self.world_per_pixel * C.move.wheelFactor
  if shift(self, step) ~= 0 then self.velocity = clamp(self.velocity + step * 8, -C.move.maxScrollSpeed, C.move.maxScrollSpeed) end
end

-- Which way the keys, the joystick or a sideways flick send the visitor, 1 long: they walk at one speed however far the
-- stick is pushed.
function M:direction()
  local k, spent = self.keys, self.spent
  local function on(name) return k[name] and not spent[name] and 1 or 0 end
  local x, y = on("right") - on("left"), on("up") - on("down")
  if x == 0 and y == 0 then
    if not spent.stick then x, y = self.analog_x or 0, spent.stick_y and 0 or -(self.analog_y or 0) end -- the page's stick is y down
    if x * x + y * y < 0.0004 then x, y = self.hop_direction, 0 end
  end
  local len = math.sqrt(x * x + y * y)
  if len > 0 then x, y = x / len, y / len end
  return x, y
end
function M:key_input_down()
  local k = self.keys
  return k.left or k.right or k.up or k.down or self.analog_x ~= 0 or self.analog_y ~= 0
end

-- What is held now does nothing more until it is let go; `along`: only up and down.
local function spend(self, along)
  for name, down in pairs(self.keys) do
    if down and (not along or name == "up" or name == "down") then self.spent[name] = true end
  end
  if along then self.spent.stick_y = self.analog_y ~= 0
  else
    self.spent.stick = self.analog_x ~= 0 or self.analog_y ~= 0
    self.hop_direction, self.jump_queued = 0, false
    self:cancel_drag()
  end
end

-- The visitor is in the next room from now on. They and the view move by the same amount, so nothing does on screen.
local function enter(self, p, q, x)
  local shift = q.x - p.x
  self.x = x
  self.camera_x, self.want_x, self.last_foot_x = self.camera_x + shift, self.want_x + shift, self.last_foot_x + shift
  self.room = self.plan.room_at(x)
  if self.on_enter then self.on_enter(p) end
end

local function portal(plan, id)
  for _, p in ipairs(plan.portals) do
    if p.id == id then return p end
  end
end

-- Starts the walk through an arch or a runner.
local function cross(self, p)
  spend(self)
  self.pushed, self.walking = 0, true
  self.step = { from = p, to = portal(self.plan, p.to), x = self.x, depth = self.depth }
  self.crossing = { from = p.id, to = p.to, k = 0, shift = self.step.to.x - p.x }
end

-- Goes on through the arch for `dt` seconds; returns what is left of them.
local function step_through(self, dt)
  local s, c = self.step, self.crossing
  local seconds = M.STEP_SECONDS * (self.still and 2 or 1)
  local used = math.min(dt, (1 - c.k) * seconds)
  c.k = c.k + used / seconds
  if c.k > 1 - 1e-9 then c.k = 1 end
  if not s.entered then self.x = s.x + (s.from.x - s.x) * math.min(1, c.k * 2) end
  if c.k >= 0.5 and not s.entered then
    s.entered = true
    self.y = s.to.arrive.y
    enter(self, s.from, s.to, s.to.arrive.x)
  end
  -- They end level with the floor's middle, whichever way they came.
  self.depth = s.depth * (1 - c.k * c.k * (3 - 2 * c.k))
  if c.k == 1 then
    self.step, self.crossing = nil, nil
    self.walking = self.legs ~= nil and #self.legs > 0
  end
  return dt - used
end

-- For a tapped arch. A route carries its own explicit portal legs.
function M:use_portal(id)
  if self.step or self:locked() or self.held_at then return false end
  local p = portal_at(self, REACH)
  if not p or p.id ~= id then return false end
  cancel_route(self)
  self:stand()
  cross(self, p)
  return true
end

function M:jump()
  if self.step then return false end
  return Traversal.jump(self)
end

local function follow_legs(self, dt, speed)
  while dt > 1e-12 do
    local p = self.legs and self.legs[1]
    if self.step then dt = step_through(self, dt)
    elseif not p then break
    else
      local way = p.portal and portal(self.plan, p.portal)
      local arch = way and (way.kind == "arch" or way.kind == "runner")
      local back = arch and math.abs(p.x - self.x) < 150 * U and (way.kind == "arch" and Floor.BACK or -Floor.FRONT) or 0
      local dx, dy = p.x - self.x, p.y - self.y
      local d = math.sqrt(dx * dx + dy * dy)
      local used = math.min(dt, d / speed)
      -- At the end of the way they also come back to the middle of the floor.
      if d <= 1e-9 and not way and #self.legs == 1 then used = math.min(dt, math.abs(self.depth) / DEPTH_SPEED) end
      self.depth = toward(self.depth, back, DEPTH_SPEED * used)
      dt = dt - used
      if d > speed * used + 1e-9 then self.x, self.y = self.x + dx * speed * used / d, self.y + dy * speed * used / d
      else
        self.x, self.y = p.x, p.y
        if arch then table.remove(self.legs, 1) cross(self, way)
        elseif way then
          table.remove(self.legs, 1)
          local to = portal(self.plan, way.to)
          enter(self, way, to, to.x)
        elseif #self.legs > 1 or self.depth == 0 then table.remove(self.legs, 1) end
      end
    end
  end
  if not self.step and not (self.legs and self.legs[1]) then self.legs, self.walking = nil, false end
end

-- A push of this length and direction (1 long), over `dt` seconds.
local function push(self, x, y, length, dt)
  local plan, room, was = self.plan, self.room, self.y
  local clear = math.abs(y) > math.abs(x)
  if Floor.takes_stair(plan, self.x, self.y, x, y) then
    self.pushed, self.depth = 0, toward(self.depth, 0, DEPTH_SPEED * dt)
  else
    self.depth = clamp(self.depth + y * length * 0.6, -Floor.FRONT, Floor.BACK)
    local p = clear and portal_at(self, REACH, y > 0 and "arch" or "runner")
    self.pushed = p and self.pushed + dt or 0
    if self.pushed >= HOLD_SECONDS - 1e-9 then return cross(self, p) end
    -- A slant along the floor is as fast along it as going straight.
    if not clear then length = length / math.abs(x) end
  end
  local nx, ny = Floor.advance(plan, self.x, self.y, x, y, length)
  self.y = ny
  local now = plan.room_at(nx)
  if now ~= room then
    local p, q = Floor.beyond(plan, room.id, now.id)
    enter(self, p, q, nx)
  else self.x = nx end
  if was ~= ny and (ny == 0 or ny == UP) then spend(self, true) end
end

-- What shows of the room at the other end of a stair that two rooms share, by how far up it the visitor is.
local function on_stair(self)
  if self.y <= 0 or self.y >= UP or self.room.balcony then return nil end
  for _, s in ipairs(self.plan.stairs) do
    if s.room == self.room.id or s.to == self.room.id then
      local id = "stair-" .. s.n
      return { from = id .. "-up", to = id .. "-down", k = self.y / UP, shift = s.shift }
    end
  end
end

-- Unless it was swiped away, the view moves only while the visitor walks, the way they walk, and never so fast that they slip back across it. Where
-- it is off its place, as it can be past an arch, it eases back over the next steps. A new view is framed at once.
function M:aim()
  local want, cy = Camera.target(self.plan, self.x, self.y, self.view_width, self.view_height)
  if not self.room then
    self.room, self.camera_x = self.plan.room_at(self.x), want
  elseif not self.step and not self.panned then
    local walked = self.x - self.last_foot_x
    local far = math.abs(walked)
    if far > 1e-9 then
      local off = self.camera_x - self.want_x
      -- Ahead of its place it waits there for the visitor; behind, it catches up.
      local move = want + (off * walked < 0 and off * math.exp(-far / EASE) or 0) - self.camera_x
      self.camera_x = self.camera_x + (walked > 0 and clamp(move, 0, 2 * far) or clamp(move, -2 * far, 0))
    end
  end
  self.want_x, self.camera_y = want, cy
  self.at_portal = not self.step and portal_at(self, REACH) or nil
end

-- The view glides on after a swipe, and the visitor walks after it at their own speed.
local function trail(self, dt, speed)
  if self.dragging then
    if dt > 0 then self.drag_velocity = self.drag_velocity + (self.dragged / dt - self.drag_velocity) * math.min(1, 20 * dt) end
    self.dragged = 0
  elseif self.velocity ~= 0 then
    self.velocity = self.velocity * math.exp(-C.move.damping * dt)
    if math.abs(self.velocity) < 0.02 or look(self, self.velocity * dt) == 0 then self.velocity = 0 end
  end
  local gap = self.camera_x - self.x
  local way = gap < 0 and -1 or 1
  -- Left far behind, they wait just out of view.
  local lost = math.abs(gap) - self.view_width / 2 - OUT
  if lost > 0 then
    local step = self.x - self.last_foot_x
    while lost > 0 do
      push(self, way, 0, math.min(lost, 500 * U), 0)
      lost = lost - 500 * U
    end
    self.last_foot_x = self.x - step
    gap = self.camera_x - self.x
  end
  if math.abs(gap) > C.character.followStartDistance then self.trailing = true end
  if self.trailing then
    push(self, way, 0, math.min(math.abs(gap), speed * dt), dt)
    self.trailing = math.abs(gap) > speed * dt
  end
  self.panned = self.trailing or self.dragging or self.velocity ~= 0
end

function M:update(dt)
  if dt > Traversal.MAX_CATCH_UP_SECONDS then dt = Traversal.MAX_STEP_SECONDS end
  if self.analog_x == 0 and self.analog_y == 0 then self.spent.stick, self.spent.stick_y = nil, nil
  elseif math.abs(self.analog_y) <= math.abs(self.analog_x) then self.spent.stick_y = nil end
  if self.hop_direction ~= 0 then
    if self.height == 0 and self.crouched_for < 0 then self.hop_grounded = self.hop_grounded + dt else self.hop_grounded = 0 end
    if self.hop_grounded > C.jump.combo.windowSeconds or self:locked() or self.held_at then self.hop_direction = 0 end
  end
  if not self.room then self:aim() end
  local x, y = self:direction()
  local speed, depth = M.SPEED * self:jump_speed_multiplier(), self.depth
  local manual = not self:locked() and not self.held_at and not self.step
  local pushing = false
  if self.step then follow_legs(self, dt, speed)
  elseif manual and (x ~= 0 or y ~= 0) then
    if not self.steering or self.walking then cancel_route(self) end
    if self.panned then self:cancel_drag() end
    self.steering, pushing = true, true
    push(self, x, y, speed * dt, dt)
  elseif manual and self.panned then
    trail(self, dt, speed)
  elseif not self.suspended then
    self.steering = false
    follow_legs(self, dt, speed)
  end
  if not pushing then self.pushed = 0 end
  if not self.step then self.depth = math.min(self.depth, Floor.back(self.plan, self.x, self.y)) end
  local fx, fy = 0, 0
  if dt > 0 then
    fx, fy = (self.x - self.last_foot_x) / dt, (self.y - self.last_foot_y) / dt
    self.pace = self.step and M.SPEED * 0.6 or math.sqrt(fx * fx + (fy + (self.depth - depth) / dt) ^ 2)
  end
  self.vx, self.vy, self.facing = fx, fy, Traversal.face(self.facing, fx)
  -- The chain of hops that ends in a flip counts any way of moving; straight up or down it goes the way it last did.
  local along = math.abs(fx) > 0.12 and fx or math.abs(fy) > 0.12 and (self.chain_direction < 0 and -1 or 1) or 0
  self:update_jump(dt, along)
  self:aim()
  if not self.step then self.crossing = on_stair(self) end
  self.last_foot_x, self.last_foot_y, self.velocity_x, self.velocity_y = self.x, self.y, fx, fy
  local arch = self.depth > BEHIND and portal_at(self, 100 * U, "arch")
  self.behind = self.depth > BEHIND and not arch and not self.crossing
  if self.introducing and not self.walking then self.introducing = false end
  local resting = not self:locked() and not self.dragging and not self.walking and not self.step and not self:key_input_down()
    and self.hop_direction == 0 and self.height == 0 and not self.panned and self.vx == 0 and self.vy == 0
  self.idle_seconds = resting and self.idle_seconds + dt or 0
end

-- How fast the view glides after a swipe, for callers waiting for it to rest.
function M:gliding() return math.abs(self.velocity) end

return M
