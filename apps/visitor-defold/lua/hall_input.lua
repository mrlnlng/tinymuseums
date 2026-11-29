-- The hall's pointer rules beyond walking (rooms/flick.ts, stage.ts handlePointerUp/handleClick/
-- handlePointerMove, traversal.ts wheel): an upward flick from the character hops, a tap on it jumps,
-- the mouse wheel walks, and the pointer cursor shows over what a tap opens. No Defold calls.
local M = {}

M.FLICK = { minUpPx = 30, maxMs = 350, steepness = 1.5, reach = 1.6, sidewaysPx = 12 }
-- A mouse wheel notch, in CSS pixels (a browser's deltaY for one notch).
M.WHEEL_PX = 100

-- dx, dy in CSS pixels, y down; ms the press's length.
function M.is_upward_flick(dx, dy, ms)
  local up = -dy
  return up >= M.FLICK.minUpPx and up > math.abs(dx) * M.FLICK.steepness and ms <= M.FLICK.maxMs
end

function M.flick_direction(dx)
  if math.abs(dx) < M.FLICK.sidewaysPx then return 0 end
  return dx > 0 and 1 or -1
end

-- character.ts isUnder, in world units: the middle of the body only, so the edges of doors and stands
-- behind stay tappable. figure = { x, y (its middle), height }.
function M.under(figure, wx, wy, reach)
  reach = reach or 1
  return math.abs(wx - figure.x) <= figure.height * 0.28 * reach and math.abs(wy - figure.y) <= figure.height * 0.45 * reach
end

-- What the cursor turns into over an item: on the web only the page's own links and buttons over the
-- canvas (the gift shop button, the cafe poster, a door's guide) show a pointer; the canvas never does.
function M.pointer_over(item)
  return item ~= nil and (item.url ~= nil or item.guide ~= nil)
end

return M
