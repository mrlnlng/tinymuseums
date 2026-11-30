-- The hall's opening state, shared by its script and the opening curtain (main/gui/curtain.gui_script),
-- which polls it, so neither has to start first. No Defold calls.
local M = { gen = 0, ready = false, failed = nil }

function M.begin()
  M.gen = M.gen + 1
  M.ready, M.failed = false, nil
end

function M.ready_now() M.ready = true end
-- Museum.tsx: the hall could not start; `message` is shown in place of the hall.
function M.failed_now(message) M.failed = message end

return M
