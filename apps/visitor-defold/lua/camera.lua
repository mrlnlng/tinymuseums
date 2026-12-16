-- Ports apps/web/src/features/hall/scene/cameras.ts (CameraRig) and rooms/camera-bounds.ts.
-- World units throughout: y up, the floor line at y = 0. No Defold calls, so it runs under plain LuaJIT.
local C = require "lua.config"
local M = {}

-- Height of the visible world: at least viewHeight, taller on narrow (portrait) screens so the
-- visible width never drops below minVisibleWidth.
function M.frustum_height(width, height)
  return math.max(C.world.viewHeight, C.world.minVisibleWidth / (width / height))
end

function M.view_width(width, height)
  return M.frustum_height(width, height) * width / height
end

-- Camera centre y that keeps the floor line floorTopRatio of the way down from the top of the view.
function M.center_y(frustum_height)
  return frustum_height * (C.world.floorTopRatio - 0.5)
end

-- Keep the front of the usable floor above the expanded drawer and its tabs.
function M.editor_rise(frustum_height, center_y, viewport_height, drawer_top, floor_front_y)
  local target = math.max(0, drawer_top / viewport_height - 0.05)
  return math.min(0, floor_front_y + (target - 0.5) * frustum_height - center_y)
end

-- Screen pixels per world unit, for an orthographic camera's zoom.
function M.zoom(height, frustum_height)
  return height / frustum_height
end

-- Keeps the visible window inside [left, right]; a room narrower than the window stays centred.
function M.bounded_x(x, view_width, left, right)
  local inset = math.min(view_width / 2, (right - left) / 2)
  return math.max(left + inset, math.min(right - inset, x))
end

-- A screen point (pixels, origin bottom-left) to world units, for a camera centred on (cam_x, cam_y).
function M.world_point(sx, sy, width, height, cam_x, cam_y)
  local per_px = M.frustum_height(width, height) / height
  return cam_x + (sx - width / 2) * per_px, cam_y + (sy - height / 2) * per_px
end

return M
