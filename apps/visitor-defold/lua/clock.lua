-- A wall clock that never runs backwards. The engine clips the dt it hands scripts at max_time_step,
-- so dt cannot tell a 0.3 s stall from a 3 s one; this can. source() returns seconds (socket.gettime).
local M = {}

function M.new(source)
  local last = source()
  return {
    now = function()
      local t = source()
      if t > last then last = t end -- a clock stepped back by the OS holds still instead
      return last
    end,
  }
end

return M
