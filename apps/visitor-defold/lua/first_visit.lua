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

return M
