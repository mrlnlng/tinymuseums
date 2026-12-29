-- Where the hall's camera looks, in world units, y up. It never turns or zooms while walking. No Defold calls.
local Plan = require "lua.hall_plan"
local Data = require "lua.hall_plan_data".camera
local M = {}

local HIGH, NARROW = Data.high * Plan.S, Data.narrow * Plan.S
local RISE = Data.feet - 0.5 -- how far below the middle of the view the feet stay, of its height

-- Visible width and height for a window this many pixels wide and high.
function M.view(ww, wh)
  local vh = math.max(HIGH, NARROW * wh / ww)
  return vh * ww / wh, vh
end

local function bounded(c, size, lo, hi)
  if size >= hi - lo then return (lo + hi) / 2 end
  return math.max(lo + size / 2, math.min(hi - size / 2, c))
end

-- The camera's centre for a visitor whose feet are at this world point, kept inside the building.
function M.target(plan, wx, wy_feet, vw, vh)
  local v = plan.view
  return bounded(wx, vw, v.left, v.right), bounded(wy_feet + RISE * vh, vh, v.bottom, v.top)
end

-- The floor point a camera centred here keeps where the feet belong.
function M.looked_at(cx, cy, vh) return Plan.unworld(cx, cy - RISE * vh) end

function M.follow(c, t, dt) return c + (t - c) * (1 - math.exp(-Data.rate * dt)) end

-- A screen point (pixels, origin bottom left) in world units.
function M.world_point(sx, sy, ww, wh, cx, cy)
  local _, vh = M.view(ww, wh)
  local per_px = vh / wh
  return cx + (sx - ww / 2) * per_px, cy + (sy - wh / 2) * per_px
end

return M
