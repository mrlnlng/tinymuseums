local HallPlan = require "lua.hall_plan"
local Shell = require "lua.hall_shell"
local S, K = HallPlan.S, HallPlan.K

local plan = HallPlan.new { slots = 26, doors = 0 }

test("hall shell: every quad is whole: four corners, uvs and colours, a known page", function()
  local quads = Shell.build(plan, { { x = 39, wall = 34.5 } })
  ok(#quads * 6 < 36000, "vertex budget: " .. #quads * 6)
  for i, q in ipairs(quads) do
    ok(q.page >= Shell.FLAT and q.page <= Shell.GARLAND, "page of " .. i)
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
    themes = plan.themes, portals = {}, corners = {}, arches = {}, garlands = {}, walls = {}, rugs = {}, sconces = {}, medallion = plan.medallion, view = plan.view,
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
  local base = { themes = plan.themes, portals = {}, corners = {}, arches = {}, garlands = {}, rugs = {}, sconces = {}, rooms = {}, medallion = plan.medallion, view = plan.view }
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

test("hall shell: an arch spans its passage, stands as high as its wall and leaves room to walk under", function()
  local arches = Shell.arches(plan)
  eq(#arches, #plan.arches)
  for i, a in ipairs(arches) do
    local p, x0, x1, top = plan.arches[i], math.huge, -math.huge, -math.huge
    for _, q in ipairs(a.quads) do
      for k = 1, 4 do eq(q.c[k][4], 1, "solid") end
      for k = 1, 7, 2 do
        x0, x1, top = math.min(x0, q.p[k]), math.max(x1, q.p[k]), math.max(top, q.p[k + 1])
        if math.abs(q.p[k] - (p.x0 + p.x1) / 2) < 0.8 * S then ok(q.p[k + 1] > p.y * K + 1.5 * S, "in the way") end
      end
    end
    ok(x0 <= p.x0 and x1 >= p.x1, "spans")
    near(top, p.y * K + p.high + 0.26 * S * K, 1e-6)
  end
end)

test("hall shell: every back wall and arch has its tinsel, in whole swags from end to end and round the corners", function()
  local function run(quads, name)
    local width, last = 0
    for _, q in ipairs(quads) do
      if q.page == Shell.GARLAND then
        width = width + q.p[3] - q.p[1]
        if q.uv[1] == 0 then
          if last then near(last.uv[3] % 1, 0, 1e-6, "cut short") end
        else
          near(q.uv[1], last.uv[3], 1e-6) near(q.p[1], last.p[3], 1e-6, name) near(q.p[2], last.p[4], 1e-6, name)
        end
        last = q
      end
    end
    return width
  end
  for _, p in ipairs { plan, HallPlan.new { slots = 60, doors = 8 } } do
    local wide = 0
    for _, w in ipairs(p.walls) do if w.facing == "S" then wide = wide + w.x1 - w.x0 end end
    near(run(Shell.build(p, {}), "wall"), wide, 1e-6)
    for i, a in ipairs(Shell.arches(p)) do near(run(a.quads, "arch"), p.arches[i].x1 - p.arches[i].x0, 1e-6) end
  end
end)

test("hall shell: every passage has a carpet running through its arch", function()
  for _, p in ipairs { plan, HallPlan.new { slots = 60, doors = 8 } } do
    ok(#p.arches >= 4)
    for _, a in ipairs(p.arches) do
      local found = false
      for _, r in ipairs(p.rugs) do found = found or (r.x0 > a.x0 and r.x1 < a.x1 and r.y0 < a.y and r.y1 > a.y + 3 * S) end
      ok(found, "bare arch at " .. a.x0 / S)
    end
  end
end)
