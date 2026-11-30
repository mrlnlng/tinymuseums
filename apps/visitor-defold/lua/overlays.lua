-- Which full-screen overlays are open (the viewer, CoinFound, the guest board, a sheet, the games...), so a
-- room can stand still under them as the web's Museum.tsx isSuspended does. Each overlay calls set(name,
-- on) when it opens and closes; modules are shared across collections ([script] shared_state). No Defold calls.
local M = { open = {} }

function M.set(name, on) M.open[name] = on and true or nil end

function M.any()
  return next(M.open) ~= nil
end

return M
