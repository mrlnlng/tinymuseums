-- Something the character picks up and carries (carried.ts): the matcha cup flies from the cafe counter
-- into the paw, rides there, and flies home when tapped again. Poses are in world units, y up:
-- { x, y, width, rotation (degrees, counter-clockwise, before mirroring), flip (1 or -1) }, x and y the
-- middle of the image. Draw it mirrored when flip is -1 and turned flip * rotation (CSS scale(flip) rotate()). No Defold calls.
local M = {}

M.FLIGHT = { seconds = 0.75, arc = 0.16, spin = 1 }   -- config.ts carry
-- config.ts matcha: the cup on the counter (its middle and width as shares of the counter's art) and the cup's facing.
M.MATCHA = { center = { 0.631, 0.536 }, width = 0.274 / 4.96, facing = 1, aspect = 225 / 155 }

function M.new(spec)
  return { state = "away", elapsed = 0, spec = spec or M.MATCHA }
end

-- A tap on it: away -> flying to the paw; held -> flying home. True when the tap did something.
function M.toggle(c)
  if c.state == "away" then c.state, c.elapsed = "to-bunny", 0; return true end
  if c.state == "held" then c.state, c.elapsed = "back", 0; return true end
  return false
end

function M.held(c) return c.state == "held" end

-- The cup's place on the cafe counter { x, y, w, h }.
function M.home(spec, counter)
  return { x = counter.x + (spec.center[1] - 0.5) * counter.w, y = counter.y + (spec.center[2] - 0.5) * counter.h,
    width = spec.width * counter.w, rotation = 0, flip = 1 }
end

-- rig.ts projectAttachment + character.ts attach: from the socket's two points in world space (already
-- mirrored with the model), the facing of the model (1 right, -1 left) and the anchor's own turn.
function M.on_paw(at, right, facing, anchor_rotation, spec)
  local dx, dy = right.x - at.x, right.y - at.y
  -- In screen terms (y down) as the web measures it, then back to the world's counter-clockwise degrees.
  local rig_rotation = math.deg(math.atan2(-dy * facing, dx * facing))
  local flip = facing == (spec or M.MATCHA).facing and 1 or -1
  local css = anchor_rotation + rig_rotation / flip
  return { x = at.x, y = at.y, width = math.sqrt(dx * dx + dy * dy), rotation = -css, flip = flip }
end

local function ease(p)
  if p < 0.5 then return 4 * p * p * p end
  return 1 - (-2 * p + 2) ^ 3 / 2
end

-- carried.ts between(): along an arc over both ends, turning once on the way.
function M.between(from, to, progress, view_h)
  local t = ease(progress)
  local u = 1 - t
  local cx, cy = (from.x + to.x) / 2, math.max(from.y, to.y) + 2 * M.FLIGHT.arc * view_h
  local turn = (to.x >= from.x and 1 or -1) * M.FLIGHT.spin * 360 * t
  return {
    x = u * u * from.x + 2 * u * t * cx + t * t * to.x,
    y = u * u * from.y + 2 * u * t * cy + t * t * to.y,
    width = from.width + (to.width - from.width) * t,
    flip = t < 0.5 and from.flip or to.flip,
    tall = (from.tall or 1) + ((to.tall or 1) - (from.tall or 1)) * t,
    rotation = from.rotation + (to.rotation - from.rotation) * t - turn,
  }
end

-- One frame: the pose to draw, or nil while it is away on the counter.
function M.update(c, dt, paw, home, view_h)
  if c.state == "away" then return nil end
  if c.state == "held" then return paw end
  c.elapsed = c.elapsed + dt
  local progress = math.min(1, c.elapsed / M.FLIGHT.seconds)
  if c.state == "to-bunny" then
    if progress >= 1 then c.state = "held" end
    return M.between(home, paw, progress, view_h)
  end
  local pose = M.between(paw, home, progress, view_h)
  if progress >= 1 then c.state = "away"; return nil end
  return pose
end

return M
