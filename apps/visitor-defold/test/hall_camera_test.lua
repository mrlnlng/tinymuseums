local Camera = require "lua.hall_camera"
local Plan = require "lua.hall_plan"
local Walk = require "lua.hall_walk"
local U = Plan.U
local plan = Plan.new { slots = 27, doors = 0 }
local great = plan.rooms[2]
local sizes = { {1366, 768}, {1920, 1080}, {390, 844}, {844, 390}, {320, 568} }

local function view(size, room)
  return Camera.view(size[1], size[2], size[2], room)
end

test("hall camera: whole room at wide sizes, stable cuts with overlap on phones", function()
  for _, size in ipairs(sizes) do
    for _, room in ipairs(plan.rooms) do
      local w, h = view(size, room)
      near(w / h, size[1] / size[2])
      local panels = Camera.panels(plan, room, w, h)
      eq(#panels == 1, size[1] / size[2] * 1000 >= 0.65 * room.w)
      local current
      for x = room.x0, room.x1, 5 * U do
        current = Camera.pick(panels, x, 0, current)
        local p = panels[current]
        assert(p.x0 <= x and x <= p.x1)
        assert(p.cy - h / 2 <= -100 * U + 1e-8 and p.cy + h / 2 >= 900 * U - 1e-8)
      end
      for i = 2, #panels do
        local a, b = panels[i-1], panels[i]
        assert(a.x1 > b.x0)
        local cut = (a.cx + b.cx) / 2
        eq(Camera.pick(panels, cut + U, 0, i-1), i-1)
        eq(Camera.pick(panels, cut - U, 0, i), i)
        eq(Camera.pick(panels, cut + 24 * U, 0, i-1), i)
        eq(Camera.pick(panels, cut - 24 * U, 0, i), i-1)
      end
    end
  end
end)

test("hall camera: Great frames both pictures and the climb from either direction", function()
  for _, size in ipairs(sizes) do
    local w, h = view(size, great)
    local panels = Camera.panels(plan, great, w, h)
    for _, pose in ipairs({{548, 40, 620}, {829, 616, 1042}, {1212, 1225, 1508.1}}) do
      local x = great.x0 + pose[1] * U
      for _, from in ipairs({1, #panels}) do
        local p = panels[Camera.pick(panels, x, 0, from)]
        assert(p.x0 <= great.x0 + pose[2] * U and p.x1 >= great.x0 + pose[3] * U)
        local wx, wy = Camera.world_point(size[1], 0, size[1], size[2], size[2], p.cx, p.cy, h)
        near(wx, p.x1)
        near(wy, p.cy - h / 2)
      end
    end
  end
end)

test("hall camera: rotating mid-climb leaves the feet in place", function()
  local t = Walk.new(plan)
  t:reset(great.x0 + 829 * U, 140 * U)
  for _, size in ipairs(sizes) do
    local w, h = view(size, great)
    t:set_view(h / size[2], w, h)
    t:update(0)
    near(t.x, great.x0 + 829 * U)
    near(t.y, 140 * U)
    assert(math.abs(t.x - t.camera_x) < w / 2)
    assert(math.abs(t.y + 164 * U - t.camera_y) < h / 2)
  end
end)

test("hall camera: every framed mount fits at its stance, including expansion", function()
  local Mounts = require "lua.hall_mounts"
  for index = 0, 26 do
    local stance = plan.stances[index]
    local room = plan.room_at(stance.x, stance.y)
    for _, size in ipairs(sizes) do
      local w, h = view(size, room)
      local panels = Camera.panels(plan, room, w, h)
      for _, from in ipairs({1, #panels}) do
        local p = panels[Camera.pick(panels, stance.x, stance.y, from)]
        for _, ratio in ipairs({0.5, 1, 2}) do
          local m = Mounts.place(index, 1000 * ratio, 1000)
          local label = ("slot %d at %dx%d"):format(index, size[1], size[2])
          assert(m.x - m.w / 2 >= p.x0 - 1e-6 and m.x + m.w / 2 <= p.x1 + 1e-6, label)
          assert(m.bottom >= p.cy - h / 2 and m.bottom + m.h <= p.cy + h / 2, label)
          assert(stance.y >= p.cy - h / 2 and stance.y + 164 * U <= p.cy + h / 2, label)
        end
      end
    end
  end
end)
