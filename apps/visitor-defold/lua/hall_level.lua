-- Who shares a floor in the hall: the rooms that run on into each other at one height, with no closed wall between, count
-- as one floor. Only what is on the visitor's own answers them. No Defold calls.
local M = {}

local caches = setmetatable({}, { __mode = "k" })

-- By destination: which floor it belongs to, and what to add to its x to lay that floor's rooms end to end.
local function build(plan)
  local at, of = {}, {}
  for i, d in ipairs(plan.destinations) do at[d] = { floor = i, shift = 0 }; of[d.room .. d.y] = d end
  for _, j in ipairs(plan.joins) do
    local l, r = of[j.left .. j.y], of[j.right .. j.y]
    local a, b = at[l], at[r]
    local move, floor = a.shift + l.x1 - r.x0 - b.shift, b.floor
    for _, p in pairs(at) do if p.floor == floor then p.floor, p.shift = a.floor, p.shift + move end end
  end
  return at
end

-- How far a walk along the floor from a to b goes, right and up; nil when b is on another floor or behind a wall.
function M.apart(plan, ax, ay, bx, by)
  local at = caches[plan]
  if not at then at = build(plan); caches[plan] = at end
  local a, b = at[plan.destination_at(ax, ay)], at[plan.destination_at(bx, by)]
  if not a or not b or a.floor ~= b.floor then return nil end
  return bx + b.shift - ax - a.shift, by - ay
end

function M.within(plan, ax, ay, bx, by, reach)
  local dx, dy = M.apart(plan, ax, ay, bx, by)
  return dx ~= nil and dx * dx + dy * dy <= reach * reach
end

-- Does what is seen at `sx` in this strip count (lua/hall_view.lua strips)? Of two rooms cross-fading, the stronger does.
function M.live(strips, strip, sx)
  if strip.over then return strip.alpha >= 0.5 end
  for _, s in ipairs(strips) do
    if s.over and s.alpha >= 0.5 and sx >= s.x0 and sx <= s.x1 then return false end
  end
  return true
end

-- Is this thing in a room that counts where it is seen? A room can be in both groups at once.
function M.shows(strips, plan, it)
  local room = plan.room_at(it.x)
  for _, s in ipairs(strips) do
    if room and s.room == room.id and M.live(strips, s, it.x + s.dx) then return true end
  end
  return false
end

return M
