-- What of the hall is in view (lua/hall_camera.lua).
local Camera = require "lua.hall_camera"
local Join = require "lua.hall_join"
local Mounts = require "lua.hall_mounts"
local Plan = require "lua.hall_plan"
local U, UP = Plan.U, Plan.UPSTAIRS
local plan = Plan.new { slots = 27, doors = 0 }
local R = plan.by_id
local SIZES = { { 1366, 768 }, { 1280, 720 }, { 1920, 1080 }, { 390, 844 }, { 844, 390 }, { 320, 568 }, { 2560, 1080 }, { 3440, 1440 } }
local function view(size, ratio) return Camera.view(size[1] * (ratio or 1), size[2] * (ratio or 1), size[2]) end

test("hall camera: cornice to below the feet, and enough across, closer on phones, at any pixel ratio", function()
  for _, size in ipairs(SIZES) do
    local w, h = view(size)
    near(w / h, size[1] / size[2], 1e-9)
    ok(h >= 792 * U - 1e-9)
    local least = math.min(size[1], size[2]) < 500 and 470 or 660
    near(h, math.max(792, least * size[2] / size[1]) * U, 1e-9)
    near(select(2, view(size, 3)), h, 1e-9)
  end
end)

test("hall camera: the cornice of the visitor's floor is at the top, with the feet on the way up a stair", function()
  for _, size in ipairs(SIZES) do
    local w, h = view(size)
    for _, y in ipairs { 0, UP / 3, UP } do
      local _, cy = Camera.target(plan, R.great.x0 + 1454 * U, y, w, h)
      near(cy + h / 2, y + Plan.WALL, 1e-9) ok(cy - h / 2 <= y - 52 * U + 1e-9)
    end
  end
end)

test("hall camera: along a whole floor the view moves the way the visitor walks, calmly, and stops at closed walls", function()
  for _, size in ipairs(SIZES) do
    local w, h = view(size)
    for _, d in ipairs(plan.destinations) do
      local x0, x1 = Join.span(plan, R[d.room], d.y > 0 and 2 or 1)
      local last
      for x = d.x0, d.x1, 2 * U do
        local cx = Camera.target(plan, x, d.y, w, h)
        if last then ok(cx - last >= -1e-9 and cx - last <= 4 * U + 1e-9, ("%s: %.1f U for 2"):format(d.id, (cx - last) / U)) end
        last = cx
        local left, right = cx - w / 2, cx - w / 2 + w
        ok(x >= left - 1e-9 and x <= right + 1e-9, "the visitor is out of view")
        if x1 - x0 > w then ok(left >= x0 - 1e-9 and right <= x1 + 1e-9, d.id .. " past the wall")
        else near((left + right) / 2, (x0 + x1) / 2, 1e-9, d.id) end
      end
    end
  end
end)

test("hall camera: the view runs on into a joined room without a seam", function()
  local w, h = view { 390, 844 }
  for _, j in ipairs(plan.joins) do
    local l, r = R[j.left], R[j.right]
    near(Camera.target(plan, l.x1, j.y, w, h) - l.x1, Camera.target(plan, r.x0, j.y, w, h) - r.x0, 1e-9)
  end
end)

test("hall camera: every painting is in view from its viewing spot, but for the great hall's tight corners on a phone", function()
  for _, size in ipairs(SIZES) do
    local w, h = view(size)
    for index = 0, 26 do
      local s = plan.stances[index]
      local cx, cy = Camera.target(plan, s.x, s.y, w, h)
      local m = Mounts.place(index, 1000, 1000)
      ok(math.abs(m.x - cx) < w / 2, index) ok(m.bottom >= cy - h / 2 and m.bottom + m.h <= cy + h / 2, index)
      if w >= 660 * U then ok(math.abs(m.x - cx) + m.w / 2 <= w / 2 + 1e-9, ("slot %d at %dx%d"):format(index, size[1], size[2])) end
    end
  end
  local w, h = view { 390, 844 }
  local s = plan.stances[7]
  ok(Camera.target(plan, s.x, s.y, w, h) > s.x + 40 * U, "leans toward the painting")
end)

test("hall camera: a point of the screen in the world", function()
  local x, y = Camera.world_point(1366, 0, 1366, 768, 768, 5, 6, 780 * U)
  near(x, 5 + 780 * U * 1366 / 768 / 2, 1e-9) near(y, 6 - 390 * U, 1e-9)
end)
