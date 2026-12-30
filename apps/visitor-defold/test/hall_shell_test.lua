local Plan = require "lua.hall_plan"
local Mounts = require "lua.hall_mounts"
local Shell = require "lua.hall_shell"
local U = Plan.U

local function lights(n)
  local out = {}
  for i = 1, n do out[i] = Mounts.place(i - 1, 1, 1.4) end
  return out
end
local plan = Plan.new { slots = 26, doors = 0 }
local big = Plan.new { slots = 60, doors = 8 }
local rooms = Shell.build(plan, lights(26))

local function box(q)
  return math.min(q.p[1], q.p[7]), math.min(q.p[2], q.p[4]), math.max(q.p[3], q.p[5]), math.max(q.p[6], q.p[8])
end

test("hall shell: every room has its own mesh of whole quads: corners, uvs, colours, a known page", function()
  for _, p in ipairs { { plan, 26 }, { big, 60 } } do
    local built = Shell.build(p[1], lights(p[2]))
    eq(#built, #p[1].rooms)
    for i, r in ipairs(built) do
      eq(r.id, p[1].rooms[i].id); eq(r.x0, p[1].rooms[i].x0)
      ok(#r.quads * 6 < 4000, "vertex budget of " .. r.id)
      for _, q in ipairs(r.quads) do
        ok(q.page >= Shell.FLAT and q.page <= Shell.GARLAND, "page")
        ok(#q.p == 8 and #q.uv == 8 and #q.c == 4, "size")
        for k = 1, 8 do ok(q.p[k] == q.p[k] and q.uv[k] == q.uv[k], "nan in " .. r.id) end
        for k = 1, 4 do
          for c = 1, 4 do ok(q.c[k][c] >= 0 and q.c[k][c] <= 1, "colour in " .. r.id) end
        end
      end
    end
  end
end)

test("hall shell: the dark round a room covers what a wide screen sees past its ends, and no other room", function()
  for i, r in ipairs(rooms) do
    local x0, y0, x1, y1 = box(r.quads[1])
    ok(x0 < r.x0 - 500 * U and x1 > r.x1 + 500 * U and y0 < -500 * U and y1 > 1400 * U, r.id)
    if rooms[i + 1] then ok(x1 < rooms[i + 1].x0, r.id .. " reaches the next room") end
  end
end)

test("hall shell: the floor runs from end to end, in front of the feet and a little behind them", function()
  for i, r in ipairs(rooms) do
    local low, high, seen = math.huge, -math.huge, 0
    for _, q in ipairs(r.quads) do
      local x0, y0, x1, y1 = box(q)
      if q.page == Shell.WOOD and math.abs(x1 - x0 - (r.x1 - r.x0)) < 1e-6 then
        low, high, seen = math.min(low, y0), math.max(high, y1), seen + 1
      end
    end
    eq(seen, 29, plan.rooms[i].id) -- and on down, for a tall screen
    near(low, -1000 * U, 1e-6); near(high, 16 * U, 1e-6)
  end
end)

test("hall shell: the wallpaper has its room's colour, and an arch shows the next room's", function()
  local function colours(r)
    local out = {}
    for _, q in ipairs(r.quads) do
      if q.page == Shell.DAMASK then
        local c = q.c[1]
        out[c[1] > c[2] and c[1] > c[3] and "red" or c[2] > c[3] and "green" or "blue"] = true
      end
    end
    return out
  end
  local great, green = colours(rooms[2]), colours(rooms[3])
  ok(great.red and great.green, "the great hall and the forest beyond its arch")
  ok(green.green and green.red, "and back")
end)

test("hall shell: tinsel hangs along the top of every wall in whole swags", function()
  for _, r in ipairs(rooms) do
    local count = 0
    for _, q in ipairs(r.quads) do
      if q.page == Shell.GARLAND then
        local x0, y0, x1, y1 = box(q)
        count = count + 1
        near(x0, r.x0, 1e-6); near(x1, r.x1, 1e-6)
        eq(q.uv[3] % 1, 0); ok(q.uv[3] >= 1)
        ok(y1 < 900 * U and y0 > 800 * U, "clear of the frames")
      end
    end
    eq(count, 1, r.id)
  end
end)

test("hall shell: light stays inside its room", function()
  for _, r in ipairs(rooms) do
    for _, q in ipairs(r.quads) do
      if q.page == Shell.GLOW then
        local x0, _, x1 = box(q)
        ok(x0 >= r.x0 - 1e-6 and x1 <= r.x1 + 1e-6, r.id)
      end
    end
  end
end)

test("hall shell: the stairs' pictures lie on their steps, and the back one runs into its room's end", function()
  local stairs = Shell.stairs(plan)
  eq(#stairs, 2); eq(stairs[1].room, "great"); eq(stairs[2].room, "green")
  -- Where the brief puts the loft in the drawing: its middle at (994, 742), 876 by 348.
  local x, y = Plan.from_room(plan.rooms[2], 994, 742)
  near(stairs[1].x, x, 1e-9); near(stairs[1].y, y, 1e-9)
  near(stairs[1].w, 876 * U, 1e-9); near(stairs[1].h, 348 * U, 1e-9)
  for i, r in ipairs(rooms) do eq(r.front ~= nil, plan.rooms[i].id == "green", r.id) end
  local x0, _, x1 = box(rooms[3].front[1])
  near(x0, rooms[3].x1, 1e-6)
  ok(x1 > stairs[2].x + stairs[2].w / 2, "the landing's end is covered")
  for _, q in ipairs(rooms[3].front) do for k = 1, 4 do eq(q.c[k][4], 1, "drawn after sprites, so solid") end end
end)
