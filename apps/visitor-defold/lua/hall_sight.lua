-- What of the hall is on screen, through the strips that show its rooms side by side (lua/hall_join.lua). No Defold calls.
local Join = require "lua.hall_join"
local M = {}

-- The items on screen or within `margin` of it: only those of rooms that are shown, each measured where it is seen.
function M.near(strips, plan, items, cam, margin)
  local shown, out = {}, {}
  for _, s in ipairs(strips) do
    -- A room can be in two groups at once: both of its places count.
    local list = shown[s.room] or {}
    shown[s.room], list[#list + 1] = list, s
  end
  local y0, y1 = cam.y - cam.h / 2 - margin, cam.y + cam.h / 2 + margin
  for _, it in ipairs(items) do
    local room = it.y + it.h / 2 >= y0 and it.y - it.h / 2 <= y1 and plan.room_at(it.x)
    for _, s in ipairs(room and shown[room.id] or {}) do
      if it.x + it.w / 2 + s.dx >= s.x0 - margin and it.x - it.w / 2 + s.dx <= s.x1 + margin then out[#out + 1] = it break end
    end
  end
  return out
end

-- Which rooms are shown and which group of them counts (lua/hall_level.lua live), as text that changes when they do.
function M.signature(strips)
  local ids = {}
  for i, s in ipairs(strips) do ids[i] = s.room .. (s.over and (s.alpha >= 0.5 and "+" or "-") or "") end
  return table.concat(ids, " ")
end

-- The middle of an item in the main camera's coordinates, or nil when its room is not shown.
function M.at(strips, plan, it) return Join.seen(strips, plan, it.x, it.y) end

return M
