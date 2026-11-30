-- The hall's opening state, shared by its script and the HUD (shared_state), so a message posted before
-- the HUD is created cannot strand the opening curtain. No Defold calls.
local M = { gen = 0, ready = false, failed = false }

function M.begin()
  M.gen = M.gen + 1
  M.ready, M.failed = false, false
end

function M.ready_now() M.ready = true end
function M.failed_now() M.failed = true end

return M
