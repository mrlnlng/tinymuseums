-- The camera window over a fixed list of items: which of them overlap it, and the exact camera-x span
-- over which that set does not change. Pure (no Defold calls), so main/hall.script can separate work
-- that follows a moving camera from work that only a real boundary crossing, a page, a resize or an
-- overlay change requires.
local M = {}

-- items: anything with x (centre, world units) and w (width). half: the window's half-width.
-- Returns lo, hi: the membership computed at cx is still the same set while lo <= cx <= hi. Each bound
-- is a real item edge (not a movement threshold), so a narrow item crops later than a wide one.
function M.bounds(items, cx, half)
  half = half or 0
  local lo, hi = -math.huge, math.huge
  for _, it in ipairs(items) do
    local l, r = it.x - it.w / 2, it.x + it.w / 2
    if r >= cx - half and l <= cx + half then
      -- In the window now: it leaves when the window's near edge passes its far edge.
      if r + half < hi then hi = r + half end
      if l - half > lo then lo = l - half end
    elseif l > cx + half then
      -- Ahead of the window: it enters when the window's right edge reaches its left edge.
      if l - half < hi then hi = l - half end
    else
      -- Behind the window: it enters when the window's left edge reaches its right edge.
      if r + half > lo then lo = r + half end
    end
  end
  return lo, hi
end

-- True when cx is outside the safe span (or the span was never computed).
function M.stale(lo, hi, cx)
  return lo == nil or hi == nil or cx < lo or cx > hi
end

-- Invalidation reasons: window (a real bound was crossed), page (a hall page arrived), epoch (the
-- walk reset), overlay (a card or the viewer opened/closed), resize (the canvas changed) and art (a
-- painting went placeholder -> preview -> ready while the camera was still).
local REASONS = { window = true, page = true, epoch = true, overlay = true, resize = true, art = true }

function M.new() return {} end

function M.invalidate(state, reason)
  assert(REASONS[reason], "unknown window invalidation reason: " .. tostring(reason))
  state[reason] = true
  return state
end

function M.pending(state) return next(state) ~= nil end

function M.clear(state) for k in pairs(state) do state[k] = nil end return state end

-- The pending reasons, then clear them: true when anything asked for a refresh.
function M.take(state)
  local any = next(state) ~= nil
  M.clear(state)
  return any
end

return M
