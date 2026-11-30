-- First visit only: the swipe hint shows once per session, as SwipeHint.tsx's sessionStorage claim.
-- A module lives as long as the game session does, across room changes. No Defold calls.
local M = {}

M.claimed = false

function M.claim_swipe_hint()
  if M.claimed then return false end
  M.claimed = true
  return true
end

function M.reset() M.claimed = false end

-- SwipeHint.tsx's motion: in over 0.35 s (opacity 0 -> 1, 8 px down -> 0), shown 4.5 s, out over 0.35 s
-- (to 6 px up); the hand sways -45% -> 45% -> -45% of its width every 1.6 s, ease-in-out.
M.HINT_SECONDS, M.HINT_FADE = 4.5, 0.35
local function ease_in_out(t) return t * t * (3 - 2 * t) end
function M.hint_pose(shown_for, leaving_for)
  local alpha, dy
  if leaving_for then
    local k = math.min(1, leaving_for / M.HINT_FADE)
    alpha, dy = 1 - k, -6 * k
  else
    local k = math.min(1, shown_for / M.HINT_FADE)
    alpha, dy = k, 8 * (1 - k)
  end
  local phase = (shown_for % 1.6) / 0.8
  local sway = phase <= 1 and ease_in_out(phase) or ease_in_out(2 - phase)
  return { alpha = alpha, dy = dy, hand = -0.45 + 0.9 * sway }
end

return M
