local HallPlan = require "lua.hall_plan"
local Shell = require "lua.hall_shell"
local S, K = HallPlan.S, HallPlan.K

local plan = HallPlan.new { slots = 26, doors = 0 }

test("hall shell: every quad is whole: four corners, uvs and colours, a known page", function()
  local quads = Shell.build(plan, { { x = 39, wall = 34.5 } })
  ok(#quads * 6 < 30000, "vertex budget: " .. #quads * 6)
  for i, q in ipairs(quads) do
    ok(q.page >= Shell.FLAT and q.page <= Shell.WOOD, "page of " .. i)
    ok(#q.p == 8 and #q.uv == 8 and #q.c == 4, "size of " .. i)
    for k = 1, 8 do ok(q.p[k] == q.p[k] and q.uv[k] == q.uv[k], "nan in " .. i) end
    for k = 1, 4 do
      for c = 1, 4 do ok(q.c[k][c] >= 0 and q.c[k][c] <= 1, "colour of " .. i) end
    end
  end
end)

test("hall shell: the boards cover each room once, all the same height", function()
  local boards, area = 0, 0
  for _, q in ipairs(Shell.build({
    themes = plan.themes, portals = {}, walls = {}, rugs = {}, sconces = {}, medallion = plan.medallion, view = plan.view,
    rooms = { { id = "r", theme = "navy", x0 = 0, y0 = 0, x1 = 4 * S, y1 = 3 * S, high = 5 } },
  }, {})) do
    if q.page == Shell.WOOD then
      boards = boards + 1
      near(q.p[6] - q.p[4], S / 2 * K, 1e-9)
      area = area + (q.p[3] - q.p[1]) * (q.p[6] - q.p[4])
    end
  end
  eq(boards, 6)
  near(area, 12 * S * S * K, 1e-6)
end)

test("hall shell: back walls stand to their height and nothing of a kerb is taller than its top", function()
  local base = { themes = plan.themes, portals = {}, rugs = {}, sconces = {}, rooms = {}, medallion = plan.medallion, view = plan.view }
  local function top(w)
    base.walls = {}
    local bare = #Shell.build(base, {})
    base.walls = { w }
    local quads, high = Shell.build(base, {}), -math.huge
    for i = bare + 1, #quads do for k = 2, 8, 2 do high = math.max(high, quads[i].p[k]) end end
    return high
  end
  near(top { facing = "S", x0 = 0, x1 = 9, y0 = 30, y1 = 30, high = 5.4, theme = "navy" }, 30 * K + 5.4 + 0.26 * S * K, 1e-6)
  -- A kerb's floor shadow reaches further back than its top.
  near(top { facing = "N", x0 = 0, x1 = 9, y0 = 30, y1 = 30, high = 0.3, kerb = true, theme = "navy" }, math.max(30 * K + 0.3, (30 + 0.35 * S) * K), 1e-6)
end)

test("hall shell: garlands are whole swags that fill their wall and hang below its top", function()
  local width = 0
  for _, g in ipairs(plan.garlands) do width = width + g.x1 - g.x0 end
  for _, s in ipairs(Shell.swags(plan)) do
    width = width - s.w
    near(s.w / s.h, 2047 / 371, 1e-6)
  end
  near(width, 0, 1e-6)
end)

test("hall shell: a lamp by an outside wall does not light the ground outside", function()
  -- The cafe's corner lamp, 0.7 tiles from the building's edge.
  local cafe
  for _, r in ipairs(plan.rooms) do if r.id == "cafe" then cafe = r end end
  local seen = 0
  for _, q in ipairs(Shell.build(plan, {})) do
    if q.page == Shell.GLOW and q.p[1] < cafe.x0 + S and q.p[2] < cafe.y1 * K and q.p[2] > cafe.y0 * K then
      seen = seen + 1
      ok(q.p[1] >= cafe.x0, "light at " .. q.p[1])
    end
  end
  ok(seen > 0, "no lamp found")
end)
