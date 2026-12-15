-- Ported from apps/web/src/features/rooms/camera-bounds.test.ts, plus the CameraRig.resize rule.
local Camera = require "lua.camera"
local Drawer = require "lua.room_drawer"
local Layout = require "lua.room_layout"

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

test("the full placement depth is visible above the expanded decoration tabs", function()
  for _, size in ipairs({ { 320, 640 }, { 390, 844 }, { 844, 390 }, { 1366, 768 } }) do
    local w, h = unpack(size)
    local fh = Camera.frustum_height(w, h)
    local cy = Camera.center_y(fh)
    local safe = { left = 12, right = 12, top = 15, bottom = 21 }
    local open = Drawer.layout(w, h, { safe = safe, min_target = 44 })
    local duck = Drawer.layout(w, h, { safe = safe, min_target = 44, duck = true })
    local edge = Drawer.room_edge(open)
    near(edge, open.tab_area.y)
    ok(edge < Drawer.room_edge(duck))
    local front = Layout.FLOOR_Y - Layout.LAYOUT.depthMax
    local edit_y = cy + Camera.editor_rise(fh, cy, h, edge, front)
    for _, d in ipairs({ 0, Layout.LAYOUT.depthMax / 2, Layout.LAYOUT.depthMax }) do
      local feet = Layout.FLOOR_Y - d
      local px = h / 2 + (feet - edit_y) * h / fh
      ok(h - px > safe.top and h - px < edge)
      local _, picked = Camera.world_point(w / 2, px, w, h, 5, edit_y)
      near(picked, feet)
    end
  end
end)
