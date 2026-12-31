-- Where the museum map or a room link sets a visitor down in the hall: worked out from the live plan, never from
-- coordinates in the link. No Defold calls.
local U = require("lua.hall_plan").U
local M = {}

local ALONG = { 1 / 2, 1 / 3, 2 / 3, 1 / 4, 3 / 4 }
local INSET = 33 * U -- a closed wall takes this much off the length the fractions are taken of
local CLEAR = 60 * U -- how far to stay from the edge of a stair or an opening

local function destination(plan, id)
  for _, d in ipairs(plan.destinations) do
    if d.id == id then return d end
  end
end

function M.valid(plan, id) return destination(plan, id) ~= nil end

-- { x, y, facing } in destination `id`, or nil when the plan has no such place.
function M.place(plan, id)
  local d = destination(plan, id)
  if not d then return nil end
  local x0, x1 = d.x0 + INSET, d.x1 - INSET
  local taken = {}
  local function keep_off(room, x, y, half)
    if room == d.room and math.abs(y - d.y) < 1e-6 then taken[#taken + 1] = { x = x, reach = half + CLEAR } end
  end
  for _, p in ipairs(plan.portals) do
    if p.kind == "side" and p.room == d.room and math.abs(p.y - d.y) < 1e-6 then
      if p.side == "left" then x0 = d.x0 else x1 = d.x1 end
    end
    keep_off(p.room, p.x, p.y, p.w / 2)
  end
  for _, s in ipairs(plan.stairs) do
    keep_off(s.room, s.x, s.y, s.half)
    keep_off(s.to, s.top_x, s.top_y, s.half)
  end
  for _, k in ipairs(ALONG) do
    local x, free = x0 + (x1 - x0) * k, true
    for _, t in ipairs(taken) do free = free and math.abs(x - t.x) >= t.reach end
    if free then return { x = x, y = d.y, facing = 1 } end
  end
  return { x = (x0 + x1) / 2, y = d.y, facing = 1 } -- no clear spot: still in the room that was asked for
end

return M
