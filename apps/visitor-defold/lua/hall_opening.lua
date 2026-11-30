-- room.ts isReady/hallIsReady (apps/web/src/features/rooms/hall/opening.ts): when the hall's opening
-- curtain may lift. Times in seconds; no Defold calls.
local M = {}

M.COLD_DOOR_HOLD = 2.8 -- COLD_DOOR_HOLD_MS
M.MAX_WAIT = 5.0      -- OPENING_MAX_WAIT_MS

-- art: "pending" | "none" | "loading" | "ready".
function M.ready(o)
  if o.via_door and not o.warm and o.waited < M.COLD_DOOR_HOLD then return false end
  if o.waited > M.MAX_WAIT then return true end
  return o.fonts_ready and (o.art == "none" or o.art == "ready")
end

return M
