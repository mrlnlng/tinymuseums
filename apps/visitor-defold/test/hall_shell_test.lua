local Plan = require "lua.hall_plan"
local Mounts = require "lua.hall_mounts"
local Shell = require "lua.hall_shell"
local U = Plan.U
local DEEP = 1000 * U -- how far below the feet a tall phone may see

local function lights(n)
  local out = {}
  for i = 1, n do out[i] = Mounts.place(i - 1, 1, 1.4) end
  return out
end
local plan = Plan.new { slots = 26, doors = 0 }
local big = Plan.new { slots = 60, doors = 8 }
local HALLS = { { plan = plan, rooms = Shell.build(plan, lights(26)) }, { plan = big, rooms = Shell.build(big, lights(60)) } }
local rooms = HALLS[1].rooms

local function box(q)
  local p = q.p
  return math.min(p[1], p[3], p[5], p[7]), math.min(p[2], p[4], p[6], p[8]), math.max(p[1], p[3], p[5], p[7]), math.max(p[2], p[4], p[6], p[8])
end
local function each(list, page, f)
  for _, q in ipairs(list) do if q.page == page then f(q, box(q)) end end
end
local function by_id(hall, id) for _, r in ipairs(hall.rooms) do if r.id == id then return r end end end
-- Whether another room adjoins this side of a room.
local function open(p, id, side)
  for _, j in ipairs(p.joins) do if j[side == "left" and "right" or "left"] == id then return true end end
  return false
end
local function levels(room) return room.balcony and { room.y0, room.balcony } or { room.y0 } end
-- A picture's u at a place along a quad's lower edge.
local function u_at(q, x) return q.uv[1] + (q.uv[3] - q.uv[1]) * (x - q.p[1]) / (q.p[3] - q.p[1]) end

test("hall shell: every room has its own mesh of whole quads: corners, uvs, colours, a known page", function()
  for _, hall in ipairs(HALLS) do
    eq(#hall.rooms, #hall.plan.rooms)
    for i, r in ipairs(hall.rooms) do
      eq(r.id, hall.plan.rooms[i].id); eq(r.x0, hall.plan.rooms[i].x0)
      eq(r.ceiling ~= nil, r.id == "great")
      ok(#r.quads * 6 < 4000, "vertex budget of " .. r.id)
      for _, list in ipairs { r.quads, r.ceiling or {} } do
        for _, q in ipairs(list) do
          ok(q.page >= Shell.FLAT and q.page <= Shell.SKIRT, "page")
          ok(#q.p == 8 and #q.uv == 8 and #q.c == 4, "size")
          for k = 1, 8 do ok(q.p[k] == q.p[k] and q.uv[k] == q.uv[k], "nan in " .. r.id) end
          for k = 1, 4 do for c = 1, 4 do ok(q.c[k][c] >= 0 and q.c[k][c] <= 1, "colour in " .. r.id) end end
        end
      end
    end
  end
end)

test("hall shell: nothing sticks out where a room adjoins another; past a closed wall it is dark, short of the next room", function()
  for _, hall in ipairs(HALLS) do
    for i, r in ipairs(hall.rooms) do
      local x0, x1 = math.huge, -math.huge
      for _, list in ipairs { r.quads, r.ceiling or {} } do
        for _, q in ipairs(list) do
          local a, _, b = box(q)
          x0, x1 = math.min(x0, a), math.max(x1, b)
        end
      end
      if open(hall.plan, r.id, "left") then near(x0, r.x0, 1e-6, r.id) else ok(x0 <= r.x0 - 200 * U, r.id .. " left") end
      if open(hall.plan, r.id, "right") then near(x1, r.x1, 1e-6, r.id) else ok(x1 >= r.x1 + 200 * U, r.id .. " right") end
      if hall.rooms[i + 1] then ok(x1 < hall.rooms[i + 1].x0, r.id .. " reaches the next room") end
      if hall.rooms[i - 1] then ok(x0 > hall.rooms[i - 1].x1, r.id .. " reaches the room before") end
    end
  end
end)

test("hall shell: the wallpaper is whole from the skirting to the top on both floors, the boards on down for a tall screen", function()
  for i, r in ipairs(rooms) do
    local room = plan.rooms[i]
    local function covered(page, from, to)
      local spans = {}
      each(r.quads, page, function(q, x0, y0, x1, y1)
        if x0 <= r.x0 + 1e-6 and x1 >= r.x1 - 1e-6 then spans[#spans + 1] = { y0, y1 } end
      end)
      table.sort(spans, function(a, b) return a[1] < b[1] end)
      local y = from
      for _, s in ipairs(spans) do if s[1] <= y + 1e-6 then y = math.max(y, s[2]) end end
      ok(y >= to - 1e-6, r.id .. " page " .. page .. " stops at " .. y / U)
    end
    for n, y in ipairs(levels(room)) do
      covered(Shell.DAMASK, y + 70 * U, n == 1 and room.balcony and 392 * U or room.y1)
      covered(Shell.SKIRT, y + 50 * U, y + 69 * U)
      covered(Shell.WOOD, n == 1 and y - DEEP or y - 7 * U, y + 49 * U)
    end
  end
end)

test("hall shell: wallpaper, boards, skirting and tinsel run on in phase from room to room", function()
  for _, hall in ipairs(HALLS) do
    ok(#hall.plan.joins >= 5)
    for _, j in ipairs(hall.plan.joins) do
      local l, r = by_id(hall, j.left), by_id(hall, j.right)
      -- What ends at the join, by page and height: its u there and the v of its lower and upper edge.
      local function edge(room, list, x)
        local out = {}
        for _, page in ipairs { Shell.DAMASK, Shell.WOOD, Shell.SKIRT, Shell.GARLAND } do
          each(list, page, function(q, x0, y0, x1, y1)
            if x0 <= room.x0 + 1e-6 and x1 >= room.x1 - 1e-6 then
              out[#out + 1] = { page = page, y0 = y0, y1 = y1, u = u_at(q, x), v = q.uv[2], per = (q.uv[8] - q.uv[2]) / (y1 - y0) }
            end
          end)
        end
        return out
      end
      local function own(room) return room.ceiling and j.y == 0 and room.ceiling or nil end
      local a, b = edge(l, l.quads, l.x1), edge(r, r.quads, r.x0)
      for _, pair in ipairs { { l, a, l.x1 }, { r, b, r.x0 } } do
        if own(pair[1]) then for _, e in ipairs(edge(pair[1], pair[1].ceiling, pair[3])) do pair[2][#pair[2] + 1] = e end end
      end
      local met = {}
      for _, p in ipairs(a) do
        for _, q in ipairs(b) do
          local low, high = math.max(p.y0, q.y0, j.y - 7 * U), math.min(p.y1, q.y1, j.y + Plan.WALL)
          if p.page == q.page and high - low > 1e-6 then
            met[p.page] = true
            local off = (p.u - q.u) % 1
            ok(math.min(off, 1 - off) < 1e-6, ("%s|%s page %d: u %f %f"):format(j.left, j.right, p.page, p.u, q.u))
            near(p.v + (low - p.y0) * p.per, q.v + (low - q.y0) * q.per, 1e-6, "v")
          end
        end
      end
      for _, page in ipairs { Shell.DAMASK, Shell.WOOD, Shell.SKIRT, Shell.GARLAND } do ok(met[page], j.left .. "|" .. j.right .. " page " .. page) end
    end
  end
end)

test("hall shell: tinsel hangs in whole swags from closed wall to closed wall", function()
  for i, r in ipairs(rooms) do
    each(r.quads, Shell.GARLAND, function(q, x0, _, x1, y1)
      if x0 > r.x0 + 1e-6 or x1 < r.x1 - 1e-6 then return end -- what goes on along the side wall
      ok(y1 < plan.rooms[i].y1 and y1 > plan.rooms[i].y1 - 36 * U, r.id)
      for side, u in pairs { left = q.uv[1], right = q.uv[3] } do
        if not open(plan, r.id, side) then near(u, math.floor(u + 0.5), 1e-6, r.id .. " " .. side) end
      end
    end)
  end
end)

test("hall shell: past a closed end its side wall goes on into the dark: paper, boards, skirting, cornice and tinsel, no void in view", function()
  local ends = 0
  for _, hall in ipairs(HALLS) do
    for i, r in ipairs(hall.rooms) do
      local room = hall.plan.rooms[i]
      for _, side in ipairs { "left", "right" } do
        if not open(hall.plan, r.id, side) then
          ends = ends + 1
          local d, x = side == "left" and -1 or 1, side == "left" and r.x0 or r.x1
          -- Whether some quad of the page (`solid`: a narrow opaque band) has this place in its box, just past the end and 330 (190 on the short side of the pond's gap) out.
          local function seen(list, page, at, y, solid)
            local hit = false
            each(list, page, function(q, x0, y0, x1, y1)
              if at >= x0 and at <= x1 and y >= y0 and y <= y1 and (not solid or q.c[1][4] == 1 and q.c[2][4] == 1 and y1 - y0 < 40 * U) then hit = true end
            end)
            return hit
          end
          local gap = side == "right" and hall.rooms[i + 1] and hall.rooms[i + 1].x0 - r.x1 or side == "left" and hall.rooms[i - 1] and r.x0 - hall.rooms[i - 1].x1 or 1e9
          for _, out in ipairs { 5, gap < 1000 * U and side == "left" and 190 or 330 } do
            local at, name = x + d * out * U, ("%s %s %d"):format(r.id, side, out)
            for _, up in ipairs { 100, 300, 500, 700 } do ok(seen(r.quads, Shell.DAMASK, at, room.y0 + up * U), name .. " wall at " .. up) end
            if room.balcony then ok(seen(r.quads, Shell.DAMASK, at, 1000 * U), name .. " wall over the balcony") end
            ok(seen(r.quads, Shell.WOOD, at, room.y0 - (out * 1.125 + 60) * U), name .. " floor")
            ok(seen(r.quads, Shell.SKIRT, at, room.y0 - (out * 1.125 - 10) * U), name .. " skirting")
            for _, list in ipairs { r.quads, r.ceiling } do
              local top = list == r.ceiling and Plan.WALL or room.y1
              ok(seen(list, Shell.FLAT, at, top - 10 * U, true) and seen(list, Shell.GARLAND, at, top - 40 * U), name .. " cornice and tinsel")
            end
          end
        end
      end
    end
  end
  ok(ends >= 14, ends)
end)

test("hall shell: light stays inside its room and goes on across a join", function()
  local across = 0
  for i, r in ipairs(rooms) do
    each(r.quads, Shell.GLOW, function(q, x0, y0, x1, y1)
      ok(x0 >= r.x0 - 1e-6 and x1 <= r.x1 + 1e-6 and y0 >= plan.rooms[i].y0 and y1 <= plan.rooms[i].y1, r.id)
      if math.abs(x0 - r.x0) < 1e-6 and q.uv[1] > 0.5 then across = across + 1 end
    end)
  end
  ok(across > 0, "some light comes from the room beside")
end)

test("hall shell: no cloth on any floor: light falls in over the front at each way out there, and fades before the wall", function()
  local ways = 0
  for i, r in ipairs(rooms) do
    local base = plan.rooms[i].y0
    for _, p in ipairs(plan.portals) do
      if p.room == r.id and p.kind == "runner" then
        ways = ways + 1
        local up, on
        each(r.quads, Shell.FLAT, function(q, x0, y0, x1, y1)
          if math.abs((x0 + x1) / 2 - p.x) > 1e-6 or q.c[1][1] < 0.99 or x1 - x0 < p.w then return end
          if y1 > base then up = q; ok(y0 < base and y1 < base + 60 * U, "over the floor only") else on = q end
        end)
        ok(up and on, p.id .. " has its light")
        ok(up.c[1][4] > 0.3 and up.c[1][4] < 1 and up.c[3][4] == 0, "strongest at the front")
      end
    end
    -- Nothing else flat and solid lies on the boards in front of the feet, but for a stairwell.
    local well = false
    for _, s in ipairs(plan.stairs) do well = well or s.to == r.id and s.room ~= r.id end
    if not well then
      each(r.quads, Shell.FLAT, function(q, x0, y0, x1, y1)
        if y1 < base and x0 >= r.x0 and x1 <= r.x1 and q.c[1][4] == 1 then ok(x1 - x0 <= 15 * U + 1e-6, r.id .. " has something on its floor") end
      end)
    end
  end
  eq(ways, 8)
end)

test("hall shell: a stair that leaves its room ends at a doorway between its posts, under the tinsel, and comes up through the floor", function()
  local door, ways = Shell.STAIR_DOOR, 0
  local low = math.huge
  each(by_id(HALLS[1], "cafe").quads, Shell.GARLAND, function(_, _, y0) low = math.min(low, y0) end)
  ok((door.top + door.trim) * U < low, "under the tinsel")
  for i, s in ipairs(Shell.stairs(plan)) do
    local r, room = by_id(HALLS[1], s.room), plan.by_id[s.room]
    local up = false
    for _, p in ipairs(plan.stairs) do up = up or p.room == s.room and p.to ~= s.room end
    -- The next room's boards and skirting show in the doorway, just over the last step.
    local boards = 0
    each(r.quads, Shell.WOOD, function(_, x0, y0, x1)
      if math.abs(x0 - s.x + door.w / 2 * U) < 1e-6 and math.abs(x1 - s.x - door.w / 2 * U) < 1e-6 and math.abs(y0 - door.foot * U) < 1e-6 then boards = boards + 1 end
    end)
    eq(boards, up and 1 or 0, s.room .. " " .. i)
    if up then
      ways = ways + 1
      ok(door.w / 2 + door.trim < 141, "its posts stand before the trim")
    elseif room.y0 > 0 then
      local well = 0
      each(r.quads, Shell.FLAT, function(q, x0, _, x1, y1)
        if q.c[1][4] == 1 and math.abs(y1 - door.foot * U) < 1e-6 and math.abs((x0 + x1) / 2 - s.x) < 1e-6 then well = well + 1 end
      end)
      eq(well, 1, s.room .. " stairwell")
    end
  end
  eq(ways, 2)
end)

test("hall shell: the stair's picture stands over every stair, and in the upper room of the two that change rooms", function()
  local stairs = Shell.stairs(plan)
  eq(#stairs, 5)
  local seen = {}
  for _, s in ipairs(stairs) do
    seen[s.room] = (seen[s.room] or 0) + 1
    near(s.w, 373 * U, 1e-9); near(s.h, 491 * U, 1e-9); near(s.y, 233 * U, 1e-9)
    local r = plan.by_id[s.room]
    ok(s.x - s.w / 2 > r.x0 and s.x + s.w / 2 < r.x1, s.room)
  end
  for _, id in ipairs { "great", "cafe", "fun", "pond", "blue" } do eq(seen[id], 1, id) end
  -- Its top posts close the gap in the rail.
  near(stairs[1].x, (plan.rail.gap0 + plan.rail.gap1) / 2, 1 * U)
end)

test("hall shell: the rail runs along the balcony, open where the stair comes up", function()
  local left, right = false, false
  for _, q in ipairs(Shell.rail(plan)) do
    local x0, y0, x1, y1 = box(q)
    ok(x0 >= plan.rail.x0 - 1e-6 and x1 <= plan.rail.x1 + 1e-6)
    ok(x1 <= plan.rail.gap0 + 1e-6 or x0 >= plan.rail.gap1 - 1e-6, "in the gap")
    ok(y0 > plan.rail.y - 10 * U and y1 < plan.rail.y + 80 * U)
    if math.abs(x0 - plan.rail.x0) < 1e-6 then left = true end
    if math.abs(x1 - plan.rail.x1) < 1e-6 then right = true end
  end
  ok(left and right)
end)
