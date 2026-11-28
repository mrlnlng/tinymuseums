-- Ported from apps/web/src/features/rooms/camera-bounds.test.ts, plus the CameraRig.resize rule.
local Camera = require "lua.camera"

test("the visible edges stop at the room ends on narrow and wide screens", function()
  for _, width in ipairs({ 3.6, 6.4, 12.8 }) do
    local left, right = -6.725, 13.5
    eq(Camera.bounded_x(-100, width, left, right) - width / 2, left)
    eq(Camera.bounded_x(100, width, left, right) + width / 2, right)
    eq(Camera.bounded_x(3, width, left, right), 3)
  end
end)

test("a resize contains an old camera position and a short room stays centred", function()
  local before = Camera.bounded_x(100, 3.6, -4.3, 20)
  local after = Camera.bounded_x(before, 12.8, -4.3, 20)
  eq(after + 6.4, 20)
  eq(Camera.bounded_x(-100, 12.8, -2, 2), 0)
  eq(Camera.bounded_x(100, 12.8, -2, 2), 0)
end)

test("wide screens see viewHeight; portrait screens grow taller to keep minVisibleWidth", function()
  eq(Camera.frustum_height(1280, 720), 6.4)
  near(Camera.view_width(1280, 720), 6.4 * 1280 / 720)
  -- 390x844: a phone held upright. 3.6 / (390/844) is taller than 6.4.
  near(Camera.frustum_height(390, 844), 3.6 * 844 / 390)
  near(Camera.view_width(390, 844), 3.6)
  near(Camera.view_width(300, 2000), 3.6)
end)

test("the floor line sits floorTopRatio of the way down the view at any aspect", function()
  for _, size in ipairs({ { 1280, 720 }, { 390, 844 } }) do
    local h = Camera.frustum_height(size[1], size[2])
    local top = Camera.center_y(h) + h / 2
    near(top / h, 0.7766)
  end
end)

test("screen points map to world units around the camera", function()
  local cy = Camera.center_y(Camera.frustum_height(390, 844))
  local wx, wy = Camera.world_point(195, 422, 390, 844, 2, cy)
  near(wx, 2); near(wy, cy)
  wx, wy = Camera.world_point(0, 0, 390, 844, 2, cy)
  near(wx, 2 - 1.8)
  near(wy, 0 - (1 - 0.7766) * 3.6 * 844 / 390)
  near(Camera.zoom(844, Camera.frustum_height(390, 844)), 390 / 3.6)
end)
