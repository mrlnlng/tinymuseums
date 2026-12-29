-- Why the hall must look again at what stands in its window (main/hall.script). No Defold calls.
local M = {}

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

return M
