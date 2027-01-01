-- The numbers behind the hall's joined rooms (lua/hall_join.lua's strips) for main/render/blur.render_script: which
-- window pixels each room fills, and the cut of the camera's orthographic projection to them. Defold has no scissor,
-- so a room is clipped by a viewport with the matching projection. No Defold calls.
local U = require("lua.hall_plan").U

local M = {
  MARGIN = 100 * U, -- a room's figures reach this far past its edge, so one standing across a join is whole
  BLEED = 1, -- pixels: a wall ends inside a pixel, and its neighbour's must fill the rest of it (smoothed edges)
  SCREEN_Z = 12.5, -- from here on it belongs to the screen, not to a room (lua/hall_fx.lua's dust and dimmed edges)
  BODY = 10, -- a crossing visitor's own depth, shadow and all
}

-- Each strip's first and last pixel edge, for a camera seeing `w` world units from `left` on `width` pixels.
-- Two rooms that meet share one rounded edge, whatever their sums' last digits say.
function M.spans(strips, left, w, width)
  local spans, exact, whole = {}, {}, {}
  local function edge(x)
    local px = math.max(0, math.min(width, (x - left) / w * width))
    for i, e in ipairs(exact) do if math.abs(e - px) < 0.01 then return whole[i] end end
    exact[#exact + 1], whole[#whole + 1] = px, math.floor(px + 0.5)
    return whole[#whole]
  end
  for i, s in ipairs(strips) do
    local z = s.zoom
    spans[i] = z and { edge(s.x0 * z[1] + z[2]), edge(s.x1 * z[1] + z[2]) } or { edge(s.x0), edge(s.x1) }
  end
  return spans
end

-- A span with `by` more pixels each side, inside the window.
function M.widen(span, by, width)
  return math.max(0, span[1] - by), math.min(width, span[2] + by)
end

-- An opening (lua/hall_join.lua doorway) in shares of the window, for a camera that sees w x h from left, bottom:
-- { middle, half its width, where its curve starts, its top }, and its foot.
function M.opening(door, left, bottom, w, h)
  return { (door.x - left) / w, door.half / w, (door.top - door.curve - bottom) / h, (door.top - bottom) / h }, (door.foot - bottom) / h
end

-- What turns the whole window's clip x into the span's: x * scale + shift.
function M.cut(px0, px1, width)
  local scale = width / (px1 - px0)
  return scale, (width - px0 - px1) / (px1 - px0)
end

-- The world depths of each pass, back to front, for a camera that sees from `bottom` to `top`.
function M.layers(split, visitor_z, bottom, top)
  local figures = visitor_z and visitor_z - M.BODY or M.SCREEN_Z
  return { back = { bottom, split }, front = { split, figures }, visitor = visitor_z and { figures, M.SCREEN_Z },
    screen = { M.SCREEN_Z, top } }
end

-- An orthographic projection's two depth numbers (m22, m23) for world depths z0..z1 seen from camera_z.
function M.depth(z0, z1, camera_z)
  local n, f = camera_z - z1, camera_z - z0
  return -2 / (f - n), -(f + n) / (f - n)
end

return M
