-- One finger or mouse button: press, drag and tap, with the cases the plain events get wrong. A resize
-- mid-drag rescales the press point into the new pixel coordinates (rescale); focus loss or suspend
-- ends the drag cleanly and moves until the next press are ignored (interrupt). No Defold calls.
local M = {}

-- slop: how far (device pixels) a press may wander and still be a tap.
function M.new()
  return { down = false }
end

-- Each returns what the hall should do: "press", "drag", "release", "tap" or nil.
function M.press(p, x, y)
  p.down, p.x0, p.y0, p.tap = true, x, y, true
  return "press"
end

function M.move(p, x, y, slop)
  if not p.down then return nil end
  if math.abs(x - p.x0) >= slop or math.abs(y - p.y0) >= slop then p.tap = false end
  return "drag"
end

-- Returns "tap" when the press never wandered past the slop, else "release".
function M.release(p, x, y, slop)
  if not p.down then return nil end
  p.down = false
  if p.tap and math.abs(x - p.x0) < slop and math.abs(y - p.y0) < slop then return "tap" end
  return "release"
end

-- The canvas changed size by fx, fy (new / old device pixels), as the quality governor does mid-walk.
function M.rescale(p, fx, fy)
  if p.down then p.x0, p.y0 = p.x0 * fx, p.y0 * fy end
end

-- Focus loss or suspend.
function M.interrupt(p)
  if not p.down then return nil end
  p.down, p.tap = false, false
  return "release"
end

return M
