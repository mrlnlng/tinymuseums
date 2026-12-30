-- Fixed compositions in world units. A room change or resize can change scale, walking cannot.
local U = require "lua.hall_plan".U
local M = {}
local HEIGHT, WIDTH = 1000 * U, 660 * U
local ABOVE = 150 * U -- the most a taller view shows above the ceiling, for the toolbar; the floor fills the rest

-- `clear`: the share of the width, from the left, that no open panel covers. The room is framed in that part.
function M.view(ww, wh, css_h, room, clear)
  local full = ww / wh
  local aspect = full * (clear or 1)
  local width = room and room.x1 - room.x0 or 1700 * U
  local vh = math.max(HEIGHT, width / aspect)
  if HEIGHT / vh < 0.65 then
    vh = math.max(HEIGHT, WIDTH / aspect)
  end
  return vh * full, vh
end

function M.panels(plan, room, vw, vh, clear)
  local panels, covered = {}, vw * (1 - (clear or 1))
  vw = vw - covered
  local cy = 900 * U + math.min((vh - HEIGHT) / 2, ABOVE) - vh / 2
  local function add(cx)
    panels[#panels + 1] = { cx = cx + covered / 2, mid = cx, cy = cy, x0 = cx - vw / 2, x1 = cx + vw / 2 }
  end
  if room.x1 - room.x0 <= vw + 1e-6 then
    add((room.x0 + room.x1) / 2)
    return panels
  end

  -- Anchor cuts around viewing spots. The two end panels of Great already frame
  -- Meadow and Ponyo; the middle one is the whole stair with the passage at its top.
  local first, last = room.x0 + vw / 2, room.x1 - vw / 2
  local centers = { first, last }
  if room.id == "great" then
    if vw < 800 * U then centers[#centers + 1] = room.x0 + 870 * U end
  else
    for _, s in pairs(plan.stances) do
      if s.x > first + 48 * U and s.x < last - 48 * U then centers[#centers + 1] = s.x end
    end
    -- A level half landing is the centre of the two flights.
    for _, surface in ipairs(plan.surfaces) do
      if surface.stair and surface.y0 == surface.y1 then
        local x = (surface.x0 + surface.x1) / 2
        if x > first + 48 * U and x < last - 48 * U then centers[#centers + 1] = x end
      end
    end
  end
  table.sort(centers)
  add(first)
  for i = 2, #centers do
    local from, gap = centers[i - 1], centers[i] - centers[i - 1]
    local n = math.ceil(gap / (vw - 116 * U))
    for j = 1, n do add(from + gap * j / n) end
  end
  return panels
end

function M.pick(panels, x, y, current)
  local best = 1
  for i = 2, #panels do
    if math.abs(x - panels[i].mid) < math.abs(x - panels[best].mid) then best = i end
  end
  local p = panels[current]
  if p and math.abs(x - p.mid) <= math.abs(x - panels[best].mid) + 32 * U then return current end
  return best
end

-- Use the height actually rendered so picking also works in rooms of different widths.
function M.world_point(sx, sy, ww, wh, css_h, cx, cy, view_height)
  local per_px = (view_height or select(2, M.view(ww, wh, css_h))) / wh
  return cx + (sx - ww / 2) * per_px, cy + (sy - wh / 2) * per_px
end

return M
