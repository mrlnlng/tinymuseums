-- Another visitor's jumps, replayed with the local visitor's own jump (lua/traversal.lua update_jump and
-- jump_pose) from the moment each one leaves the floor. No Defold calls.
local Traversal = require "lua.traversal"
local C = require "lua.config"

local M = {}
M.__index = M

-- A jump this far past its time (a hidden tab, a stall) is not worth showing.
M.STALE = 0.5

function M.new() return setmetatable({ body = Traversal.new(), queue = {} }, M) end

-- at: when it leaves the floor; the crouch before it starts that much earlier.
function M:add(at, flip, direction)
  self.queue[#self.queue + 1] = { at = at - C.jump.crouchSeconds, flip = flip, direction = direction }
end

-- Moves to `now` (seconds); returns how far off the floor (world units) and the pose, as traversal's.
function M:update(now)
  local count, step = Traversal.steps(now - (self.now or now))
  self.now = now
  local t = self.body
  while self.queue[1] and now - self.queue[1].at > M.STALE do table.remove(self.queue, 1) end
  local next_leap = self.queue[1]
  if next_leap and now >= next_leap.at and t.height == 0 and t.crouched_for < 0 then
    table.remove(self.queue, 1)
    -- The flip is the last jump of a moving chain: put the chain one short of it.
    self.heading = next_leap.flip and next_leap.direction or 0
    t.jump_chain, t.chain_direction, t.grounded_for = next_leap.flip and C.jump.combo.count - 1 or 0, self.heading, 0
    t.jump_queued = true
  end
  for _ = 1, count do t:update_jump(step, self.heading or 0) end
  return t.height, t:jump_pose()
end

return M
