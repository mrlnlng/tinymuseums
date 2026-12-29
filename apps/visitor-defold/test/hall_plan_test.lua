-- The hall's plan, painting places, camera and floor (lua/hall_plan.lua, hall_mounts, hall_camera, hall_floor)
-- against the layout manifest's own numbers, in tiles with y down.
local Plan = require "lua.hall_plan"
local Mounts = require "lua.hall_mounts"
local Doors = require "lua.hall_doors"
local Camera = require "lua.hall_camera"
local S, K = Plan.S, Plan.K

-- The manifest's walls: facing, room, line, from, to, height.
local WALLS = {
  { "S", "gift", 1, 20, 32, 3.8 }, { "S", "blue", 8, 12, 20, 3.6 }, { "S", "blue", 8, 32, 40, 3.6 },
  { "S", "bluewest", 9, 1, 12, 3.6 }, { "S", "blueeast", 9, 40, 51, 3.6 }, { "S", "greenbay", 22, 0, 12, 3.6 },
  { "S", "pondbay", 22, 40, 52, 3.6 }, { "S", "green", 23, 12, 23, 3.6 }, { "S", "green", 23, 29, 40, 3.6 },
  { "S", "great", 37, 20, 32, 3.8 }, { "S", "cafe", 38, 3, 15, 3.6 }, { "S", "fun", 38, 37, 49, 3.6 },
  { "S", "dressing", 50, 5, 15, 3.2 }, { "S", "party", 50, 37, 47, 3.2 }, { "S", "lobby", 52, 15, 23, 3.2 },
  { "S", "lobby", 52, 29, 37, 3.2 }, { "N", "bluewest", 16, 1, 12, 0.2 }, { "N", "blueeast", 16, 40, 51, 0.2 },
  { "N", "blue", 17, 12, 23, 0.2 }, { "N", "blue", 17, 29, 40, 0.2 }, { "N", "greenbay", 29, 0, 12, 0.2 },
  { "N", "pondbay", 29, 40, 52, 0.2 }, { "N", "green", 31, 12, 15, 0.2 }, { "N", "green", 31, 20, 32, 0.2 },
  { "N", "green", 31, 37, 40, 0.2 }, { "N", "cafe", 45, 3, 15, 0.2 }, { "N", "fun", 45, 37, 49, 0.2 },
  { "N", "great", 47, 15, 23, 0.2 }, { "N", "great", 47, 29, 37, 0.2 }, { "N", "dressing", 57, 5, 15, 0.2 },
  { "N", "party", 57, 37, 47, 0.2 }, { "N", "lobby", 59, 15, 23, 0.2 }, { "N", "lobby", 59, 29, 37, 0.2 },
  { "E", "greenbay", 0, 22, 29, 3.6 }, { "E", "bluewest", 1, 9, 16, 3.6 }, { "E", "cafe", 3, 38, 45, 3.6 },
  { "E", "dressing", 5, 50, 57, 3.2 }, { "E", "blue", 12, 8, 9, 3.6 }, { "E", "blue", 12, 16, 17, 0.2 },
  { "E", "green", 12, 29, 31, 0.2 }, { "E", "westway", 15, 31, 38, 0.2 }, { "E", "great", 15, 45, 47, 0.2 },
  { "E", "lobby", 15, 57, 59, 0.2 }, { "E", "gift", 20, 1, 8, 3.8 }, { "E", "midway", 23, 17, 23, 0.2 },
  { "E", "steps", 23, 47, 52, 0.2 }, { "E", "threshold", 23, 59, 60, 0.2 }, { "E", "eastway", 32, 31, 37, 0.2 },
  { "E", "party", 37, 50, 52, 3.2 }, { "E", "pondbay", 40, 22, 23, 3.6 }, { "W", "greenbay", 12, 22, 23, 3.6 },
  { "W", "dressing", 15, 50, 52, 3.2 }, { "W", "westway", 20, 31, 37, 0.2 }, { "W", "midway", 29, 17, 23, 0.2 },
  { "W", "steps", 29, 47, 52, 0.2 }, { "W", "threshold", 29, 59, 60, 0.2 }, { "W", "gift", 32, 1, 8, 3.8 },
  { "W", "eastway", 37, 31, 38, 0.2 }, { "W", "great", 37, 45, 47, 0.2 }, { "W", "lobby", 37, 57, 59, 0.2 },
  { "W", "blue", 40, 8, 9, 3.6 }, { "W", "blue", 40, 16, 17, 0.2 }, { "W", "green", 40, 29, 31, 0.2 },
  { "W", "party", 47, 50, 57, 3.2 }, { "W", "fun", 49, 38, 45, 3.6 }, { "W", "blueeast", 51, 9, 16, 3.6 },
  { "W", "pondbay", 52, 22, 29, 3.6 },
}

-- Its paintings by slot index: room, x, wall, width, height, bottom.
local PAINTINGS = {
  { "green", 31.2, 23, 1.734, 2.45, 0.755 }, { "great", 21.7, 37, 1.734, 2.45, 0.855 }, { "great", 26, 37, 3.603, 2.55, 0.805 },
  { "great", 30.3, 37, 1.734, 2.45, 0.855 }, { "green", 14.4, 23, 1.734, 2.45, 0.755 }, { "greenbay", 5.2, 22, 2.755, 1.95, 0.9 },
  { "green", 17.4, 23, 1.734, 2.45, 0.755 }, { "green", 20.4, 23, 1.734, 2.45, 0.755 }, { "greenbay", 1.9, 22, 2.755, 1.95, 0.9 },
  { "bluewest", 8.1, 9, 2.755, 1.95, 0.9 }, { "greenbay", 8.1, 22, 1.734, 2.45, 0.755 }, { "greenbay", 10.5, 22, 1.734, 2.45, 0.755 },
  { "pondbay", 42, 22, 1.734, 2.45, 0.755 }, { "pondbay", 50, 22, 1.734, 2.45, 0.755 }, { "blue", 13.7, 8, 1.734, 2.45, 0.755 },
  { "blue", 16.1, 8, 1.734, 2.45, 0.755 }, { "blue", 18.5, 8, 1.734, 2.45, 0.755 }, { "blue", 33.5, 8, 1.734, 2.45, 0.755 },
  { "blue", 35.9, 8, 1.734, 2.45, 0.755 }, { "blue", 38.3, 8, 1.734, 2.45, 0.755 }, { "bluewest", 2.5, 9, 1.734, 2.45, 0.755 },
  { "bluewest", 5.1, 9, 1.734, 2.45, 0.755 }, { "bluewest", 10.9, 9, 1.734, 2.45, 0.755 }, { "blueeast", 42, 9, 1.734, 2.45, 0.755 },
  { "blueeast", 45.5, 9, 1.734, 2.45, 0.755 }, { "blueeast", 49, 9, 1.734, 2.45, 0.755 },
}

-- Its checked walks from the entrance.
local ROUTES = {
  { to = "atelier", { 26, 57.4 }, { 26, 56.2 }, { 11.6, 56.2 }, { 11.6, 52.6 } },
  { to = "home", { 26, 57.4 }, { 26, 56.2 }, { 7.6, 56.2 }, { 7.6, 52.6 } },
  { to = "help", { 26, 57.4 }, { 26, 55 }, { 33, 55 } },
  { to = "photo", { 26, 57.4 }, { 26, 56.2 }, { 42, 56.2 }, { 42, 54.2 } },
  { to = "hero", { 26, 57.4 }, { 26, 40.2 } },
  { to = "cafe", { 26, 57.4 }, { 26, 41.8 }, { 7.2, 41.8 } },
  { to = "fun", { 26, 57.4 }, { 26, 41.8 }, { 36, 41.8 }, { 42.4, 42.2 } },
  { to = "auction", { 26, 57.4 }, { 26, 41.8 }, { 36, 41.8 }, { 47, 42.2 } },
  { to = "odyssey", { 26, 57.4 }, { 26, 41.8 }, { 34.5, 41.8 }, { 34.5, 30 }, { 32.6, 30 }, { 32.6, 25.2 }, { 34.4, 25.2 } },
  { to = "pond", { 26, 57.4 }, { 26, 41.8 }, { 34.5, 41.8 }, { 34.5, 30 }, { 38, 30 }, { 38, 25.2 }, { 46, 25.2 }, { 46, 24.4 } },
  { to = "green", { 26, 57.4 }, { 26, 41.8 }, { 17.5, 41.8 }, { 17.5, 30 }, { 15.4, 30 }, { 15.4, 26 }, { 17.4, 26 } },
  { to = "westbay", { 26, 57.4 }, { 26, 41.8 }, { 17.5, 41.8 }, { 17.5, 30 }, { 15.4, 30 }, { 15.4, 25 }, { 6, 25 } },
  { to = "bluewest", { 26, 57.4 }, { 26, 41.8 }, { 34.5, 41.8 }, { 34.5, 30 }, { 26, 30 }, { 26, 15 }, { 14, 15 }, { 14, 12.2 }, { 7, 12.2 } },
  { to = "blueeast", { 26, 57.4 }, { 26, 41.8 }, { 34.5, 41.8 }, { 34.5, 30 }, { 26, 30 }, { 26, 15 }, { 38, 15 }, { 38, 12.2 }, { 45, 12.2 } },
  { to = "gift", { 26, 57.4 }, { 26, 41.8 }, { 34.5, 41.8 }, { 34.5, 30 }, { 26, 30 }, { 26, 15 }, { 26, 5 } },
}

local SIZES = {} -- every hall size worth a look: painting places by west annex columns
for _, slots in ipairs { 0, 1, 25, 26, 27, 31, 60 } do
  for _, doors in ipairs { 0, 1, 8 } do SIZES[#SIZES + 1] = { slots = slots, doors = doors } end
end
local BASE = Plan.new { slots = 26, doors = 0 }

local function each_size(fn)
  for _, size in ipairs(SIZES) do fn(Plan.new(size), size, size.slots .. " slots, " .. size.doors .. " door rooms") end
end

local function find(list, id)
  for _, item in ipairs(list) do if item.id == id then return item end end
  error("no " .. id, 2)
end

test("hall plan: the rooms give the manifest's 67 walls, and no others", function()
  eq(#BASE.walls, #WALLS)
  for i, want in ipairs(WALLS) do
    local w, name = BASE.walls[i], "wall " .. i
    eq(w.facing, want[1], name)
    eq(w.room, want[2], name)
    near(w.high, want[6] * S, 1e-9, name)
    eq(w.kerb, want[6] == 0.2, name)
    ok(BASE.themes[w.theme], name)
    local along = want[1] == "S" or want[1] == "N"
    local x0, y0 = Plan.from_mock(along and want[4] or want[3], along and want[3] or want[5])
    local x1, y1 = Plan.from_mock(along and want[5] or want[3], along and want[3] or want[4])
    near(w.x0, x0, 1e-9, name) near(w.y0, y0, 1e-9, name)
    near(w.x1, x1, 1e-9, name) near(w.y1, y1, 1e-9, name)
  end
end)

test("hall plan: annexes open a gate in the bay's wall and move nothing else", function()
  local grown = Plan.new { slots = 60, doors = 8 }
  local function gone(plan, x, y0, y1)
    for _, w in ipairs(plan.walls) do
      if w.x0 == x * S and w.x1 == x * S and w.y0 < (60 - y0) * S and w.y1 > (60 - y1) * S then return false end
    end
    return true
  end
  ok(not gone(BASE, 51, 11, 14) and not gone(BASE, 1, 11, 14), "closed")
  ok(gone(grown, 51, 11, 14) and gone(grown, 1, 11, 14), "open")
  ok(not gone(grown, 51, 9, 11) and not gone(grown, 51, 14, 16), "beside the gate")
  for _, name in ipairs { "stands", "boxes", "wall_art", "signs", "sconces", "garlands", "rugs", "rooms" } do
    for i, item in ipairs(BASE[name]) do
      for k, v in pairs(item) do eq(grown[name][i][k], v, name .. " " .. i .. " " .. k) end
    end
  end
  for id, p in pairs(BASE.places) do eq(grown.places[id].x, p.x) eq(grown.places[id].y, p.y) end
  for id, p in pairs(BASE.people) do
    local a, b = p.walk and p.walk[2] or p, grown.people[id].walk and grown.people[id].walk[2] or grown.people[id]
    eq(a.x, b.x) eq(a.y, b.y)
  end
end)

test("hall plan: no full back wall hides floor behind it", function()
  each_size(function(plan, _, name)
    for _, w in ipairs(plan.walls) do
      if w.facing == "S" then
        for _, list in ipairs { plan.rooms, plan.portals } do
          for _, r in ipairs(list) do
            ok(r.x1 <= w.x0 or r.x0 >= w.x1 or r.y1 <= w.y0 or r.y0 >= w.y0 + w.high / K, name .. ": " .. w.room .. " hides " .. r.id)
          end
        end
      end
    end
  end)
end)

test("hall plan: ids are unique, twelve pedestals keep their stand numbers, and nothing without art is left in", function()
  for _, name in ipairs { "rooms", "portals", "stands", "wall_art", "signs", "sconces", "garlands", "rugs" } do
    local seen = {}
    for _, item in ipairs(BASE[name]) do ok(item.id and not seen[item.id], name .. " " .. tostring(item.id)) seen[item.id] = true end
  end
  local n = 0
  for _, s in ipairs(BASE.stands) do
    ok(s.sprite, s.id)
    if s.stand then eq(s.stand, n) n = n + 1 end
  end
  eq(n, 12)
  eq(#BASE.boxes, 48)
end)

test("hall plan: the guide's worked points, the way back, and the map's stops", function()
  local x, y = Plan.from_mock(26, 57.4)
  near(x, 39) near(y, 3.9)
  local _, wy = Plan.world(Plan.from_mock(46, 24.4))
  near(wy, 34.325, 0.001)
  for _, p in ipairs { { 0, 0 }, { 39, 3.9 }, { -150, 88.5 } } do
    local fx, fy = Plan.unworld(Plan.world(p[1], p[2]))
    near(fx, p[1]) near(fy, p[2])
  end
  for name, id in pairs { entrance = "entrance", gallery = "hero", odyssey = "odyssey", cafe = "cafe", giftShop = "gift", ochre = "ochre" } do
    eq(Plan.spot(name), id)
    ok(BASE.places[id], id)
  end
  eq(Plan.spot("nowhere"), nil)
  eq(BASE.room_at(39, 30).id, "great")
  eq(BASE.room_at(0, 0), nil)
  ok(Plan.z(3) > Plan.z(4) and Plan.z(90) > Plan.Z.label and Plan.z(0) < 24)
end)

test("hall mounts: today's paintings hang where the manifest has them, by index", function()
  for i, want in ipairs(PAINTINGS) do
    local m, name = Mounts.place(i - 1, want[4] * 400, want[5] * 400), "m" .. (i - 1)
    eq(m.room, want[1], name)
    for k, v in pairs { x = want[2], wall = 60 - want[3], w = want[4], h = want[5], bottom = want[6] } do
      near(m[k], v * S, 0.02 * S, name .. " " .. k)
    end
    eq(m.wide, want[4] > want[5])
  end
  local first, hero, odyssey = Mounts.place(0, 7, 10), Mounts.place(2, 14, 10), find(BASE.wall_art, "odyssey-door")
  eq(first.wall, odyssey.wall)
  near(odyssey.x - first.x, 3.2 * S)
  near(hero.x, BASE.places.hero.x)
end)

test("hall mounts: any shape is whole, on its own wall and clear of its neighbours", function()
  local function clear_of(a, b, gap, name)
    ok(math.abs(a.x - b.x) - (a.w + b.w) / 2 >= gap * S - 1e-9, name)
  end
  for _, shape in ipairs { { 3, 1 }, { 1.413, 1 }, { 1, 1 }, { 1, 1.413 }, { 1, 3 } } do
    local all = {}
    for i = 0, 59 do
      local m = Mounts.place(i, shape[1], shape[2])
      all[i] = m
      near(m.w / m.h, shape[1] / shape[2], 1e-9, "stretched " .. i)
      ok(m.bottom > 0.7 * S and m.bottom + m.h < 3.5 * S, "height " .. i)
      ok(m.label_w > 0 and m.label_w <= 3.603 * S)
    end
    local plan = Plan.new { slots = 60, doors = 0 }
    for i = 0, 59 do
      local room = find(plan.rooms, all[i].room)
      near(room.y1, all[i].wall)
      ok(all[i].x - all[i].w / 2 >= room.x0 + 0.19 * S and all[i].x + all[i].w / 2 <= room.x1 - 0.19 * S, "edge " .. i)
      for j = i + 1, 59 do if all[i].wall == all[j].wall then clear_of(all[i], all[j], 0.29, i .. " by " .. j) end end
    end
  end
  -- A wide one at m22 and a tall one at m02, the guide's own cases.
  near(Mounts.place(22, 1.413, 1).w, 1.8 * S)
  near(Mounts.place(2, 1, 1.413).h, 2.45 * S)
end)

test("hall mounts: the annex takes paintings from the 27th, five to a column", function()
  for slots, columns in pairs { [0] = 0, [26] = 0, [27] = 1, [31] = 1, [32] = 2, [60] = 7 } do eq(Mounts.columns(slots), columns) end
  for index, at in pairs { [26] = { 55, 9 }, [28] = { 63, 9 }, [29] = { 55, 22 }, [30] = { 63, 22 }, [31] = { 67, 9 }, [59] = { 127, 22 } } do
    local m = Mounts.place(index, 1, 1.4)
    near(m.x, at[1] * S, 1e-9, index) near(m.wall, (60 - at[2]) * S, 1e-9, index)
  end
  for slots = 0, 60 do
    local plan = Plan.new { slots = slots, doors = 0 }
    for i = 0, slots - 1 do find(plan.rooms, Mounts.place(i, 1, 1.4).room) end
    eq(#plan.rooms, 17 + math.max(0, math.ceil((slots - 26) / 5)) + math.max(0, math.floor((slots - 25) / 5)))
  end
end)

test("hall plan: the west annex is the doors' rooms, with every stand on its own wall", function()
  local list = {}
  for i = 1, Doors.MAX_SPOTS do list[i] = { id = "d" .. i, room = "hall", to = "x", anchorId = "door-" .. i - 1 } end
  local placed = Doors.place(list)
  eq(Doors.columns(placed), 8)
  local plan = Plan.new { slots = 26, doors = 8 }
  for n, place in ipairs(placed) do
    local room = find(plan.rooms, "doors-" .. math.floor((n - 1) / 3))
    local x, wall = Plan.from_mock(place.x, place.wall)
    ok(x > room.x0 and x < room.x1, place.anchor)
    near(wall, room.y1)
    eq(plan.room_at(Plan.from_mock(place.stand.x, place.stand.y)).id, room.id)
  end
  for _, main in ipairs(Doors.MAIN) do
    local place, x, y = BASE.places[main.to], Plan.from_mock(main.x, main.stand_y)
    near(place.x, x) near(place.y, y)
  end
  for i, rect in ipairs(Doors.PLAN) do
    local r = BASE.rooms[i]
    local x0, y1 = Plan.from_mock(rect[1], rect[2])
    near(r.x0, x0) near(r.y1, y1)
  end
end)

test("hall camera: 12.2 high, or as high as 11 across needs", function()
  for _, c in ipairs { { 1920, 1080, 21.69, 12.2 }, { 1024, 768, 16.27, 12.2 }, { 768, 1024, 11, 14.67 }, { 390, 844, 11, 23.81 }, { 844, 390, 26.4, 12.2 } } do
    local vw, vh = Camera.view(c[1], c[2])
    near(vw, c[3] * S, 0.01 * S) near(vh, c[4] * S, 0.01 * S)
  end
end)

test("hall camera: feet 70% down the screen, inside the building's edges, centred when the view is larger", function()
  local vw, vh = Camera.view(1920, 1080)
  local wx, wy = Plan.world(BASE.places.hero.x, BASE.places.hero.y)
  local cx, cy = Camera.target(BASE, wx, wy, vw, vh)
  near(cx, wx) near((cy + vh / 2 - wy) / vh, 0.7)
  each_size(function(plan)
    local v = plan.view
    for _, at in ipairs { { -1e4, -1e4 }, { 1e4, 1e4 } } do
      local x, y = Camera.target(plan, at[1], at[2], vw, vh)
      ok(x - vw / 2 >= v.left - 1e-9 and x + vw / 2 <= v.right + 1e-9 and y - vh / 2 >= v.bottom - 1e-9 and y + vh / 2 <= v.top + 1e-9)
    end
    local x, y = Camera.target(plan, 5, 5, 1e4, 1e4)
    near(x, (v.left + v.right) / 2) near(y, (v.bottom + v.top) / 2)
  end)
  near(BASE.view.right - BASE.view.left, 54 * S)
  near(BASE.view.top - BASE.view.bottom, 43.767257 * S, 1e-5)
end)

test("hall camera: the floor point it is aimed at is the one it was aimed from", function()
  local vw, vh = Camera.view(844, 390)
  local p = BASE.places.hero
  local wx, wy = Plan.world(p.x, p.y)
  local x, y = Camera.looked_at(select(1, Camera.target(BASE, wx, wy, vw, vh)), select(2, Camera.target(BASE, wx, wy, vw, vh)), vh)
  near(x, p.x) near(y, p.y)
  -- Unclamped: off the building it still answers, and aiming there gives the same camera back.
  x, y = Camera.looked_at(-500, 300, vh)
  local bx, by = Plan.world(x, y)
  near(bx, -500) near(by + 0.2 * vh, 300)
end)

test("hall camera: following does not depend on the frame rate, and screen points land in the world", function()
  local a, b = 0, Camera.follow(0, 10, 0.1)
  for _ = 1, 10 do a = Camera.follow(a, 10, 0.01) end
  near(a, b)
  near(b, 10 * (1 - math.exp(-0.9)))
  local vw, vh = Camera.view(390, 844)
  local x, y = Camera.world_point(195, 422, 390, 844, 7, 9)
  near(x, 7) near(y, 9)
  x, y = Camera.world_point(0, 844, 390, 844, 7, 9)
  near(x, 7 - vw / 2) near(y, 9 + vh / 2)
end)
