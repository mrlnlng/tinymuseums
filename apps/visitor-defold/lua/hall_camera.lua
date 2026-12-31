-- How much of the hall is seen, and where the view belongs for a visitor at a place, in world units. No Defold calls.
local Plan = require "lua.hall_plan"
local Join = require "lua.hall_join"
local M = {}

local U = Plan.U
local HEIGHT = Plan.WALL + 52 * U            -- from the cornice to below the names at the floor's front
local WIDTH, PHONE_WIDTH = 660 * U, 470 * U  -- the least seen across
local PHONE = 500                            -- CSS px: a screen whose shorter side is less is a phone's

function M.view(ww, wh, css_h)
  local aspect = ww / wh
  local least = math.min(ww, wh) * css_h / wh < PHONE and PHONE_WIDTH or WIDTH
  local vh = math.max(HEIGHT, least / aspect)
  return vh * aspect, vh
end

-- The middle of the view for a visitor at x, y: on them, but no further than the ends of the floor their room runs on
-- into; the top of it is that floor's cornice. It depends on the place alone, so a visitor who stands still sees it still.
function M.target(plan, x, y, vw, vh)
  local room = plan.room_at(x)
  local x0, x1 = Join.span(plan, room, Join.floor(room, y))
  local cx = x1 - x0 <= vw and (x0 + x1) / 2 or math.max(x0 + vw / 2, math.min(x1 - vw / 2, x))
  return cx, y + Plan.WALL - vh / 2
end

function M.world_point(sx, sy, ww, wh, css_h, cx, cy, view_height)
  local per_px = (view_height or select(2, M.view(ww, wh, css_h))) / wh
  return cx + (sx - ww / 2) * per_px, cy + (sy - wh / 2) * per_px
end

return M
