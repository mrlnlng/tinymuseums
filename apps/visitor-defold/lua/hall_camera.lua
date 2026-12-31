-- How much of the hall is seen, and where the view belongs for a visitor at a place, in world units. No Defold calls.
local Plan = require "lua.hall_plan"
local Join = require "lua.hall_join"
local M = {}

local U = Plan.U
local HEIGHT = Plan.WALL + 52 * U            -- from the cornice to below the names at the floor's front
local WIDTH, PHONE_WIDTH = 660 * U, 470 * U  -- the least seen across
local PHONE = 500                            -- CSS px: a screen whose shorter side is less is a phone's
-- Near a painting's viewing spot the view leans toward the painting: from this far, by this share, at most from this much.
local NEAR, LEAN, OFF = 260 * U, 0.85, 125 * U

function M.view(ww, wh, css_h)
  local aspect = ww / wh
  local least = math.min(ww, wh) * css_h / wh < PHONE and PHONE_WIDTH or WIDTH
  local vh = math.max(HEIGHT, least / aspect)
  return vh * aspect, vh
end

local caches = setmetatable({}, { __mode = "k" })
local function spots(plan)
  local list = caches[plan]
  if list then return list end
  list = {}
  for index, s in pairs(plan.stances) do
    local mount, _, x0 = Plan.mount(index)
    list[#list + 1] = { x = s.x, y = s.y, art = x0 + mount.x * U }
  end
  local boat = plan.fixed_painting
  list[#list + 1] = { x = boat.stance.x, y = boat.stance.y, art = boat.x }
  caches[plan] = list
  return list
end

-- The middle of the view for a visitor at x, y: on them, but no further than the ends of the floor their room runs on
-- into; the top of it is that floor's cornice. It depends on the place alone, so a visitor who stands still sees it still.
function M.target(plan, x, y, vw, vh)
  local room = plan.room_at(x)
  local x0, x1 = Join.span(plan, room, Join.floor(room, y))
  local cx = x
  if x1 - x0 <= vw then cx = (x0 + x1) / 2
  else
    for _, s in ipairs(spots(plan)) do
      local off = math.abs(x - s.x) / NEAR
      if off < 1 and s.y == y then cx = cx + LEAN * math.max(-OFF, math.min(OFF, s.art - x)) * (1 - off * off) ^ 2 end
    end
    cx = math.max(x0 + vw / 2, math.min(x1 - vw / 2, cx))
  end
  return cx, y + Plan.WALL - vh / 2
end

function M.world_point(sx, sy, ww, wh, css_h, cx, cy, view_height)
  local per_px = (view_height or select(2, M.view(ww, wh, css_h))) / wh
  return cx + (sx - ww / 2) * per_px, cy + (sy - wh / 2) * per_px
end

return M
