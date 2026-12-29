-- The hall's plan, painting places, camera and floor (lua/hall_plan.lua, hall_mounts, hall_camera, hall_floor)
-- against the layout manifest's own numbers, in tiles with y down.
local Plan = require "lua.hall_plan"
local Mounts = require "lua.hall_mounts"
local Doors = require "lua.hall_doors"
local Camera = require "lua.hall_camera"
local Floor = require "lua.hall_floor"
local S, K = Plan.S, Plan.K

-- The manifest's walls: facing, room, line, from, to, height.
local WALLS = {
  { "S", "gift", 1, 20, 32, 3.89 }, { "S", "bluewest", 8, 1, 20, 3.89 }, { "S", "blue", 8, 32, 51, 3.89 },
  { "S", "greenbay", 23, 0, 23, 3.89 }, { "S", "green", 23, 29, 40, 3.89 }, { "S", "pondbay", 23, 40, 52, 3.89 },
  { "S", "cafe", 37, 3, 15, 3.89 }, { "S", "great", 37, 20, 32, 3.89 }, { "S", "fun", 37, 37, 49, 3.89 },
  { "S", "dressing", 52, 5, 15, 3.247 }, { "S", "lobby", 52, 15, 23, 3.247 }, { "S", "lobby", 52, 29, 37, 3.247 },
  { "S", "party", 52, 37, 47, 3.247 }, { "N", "bluewest", 17, 1, 23, 0.2 }, { "N", "blue", 17, 29, 51, 0.2 },
  { "N", "greenbay", 31, 0, 15, 0.2 }, { "N", "green", 31, 20, 32, 0.2 }, { "N", "green", 31, 37, 40, 0.2 },
  { "N", "pondbay", 31, 40, 52, 0.2 }, { "N", "cafe", 47, 3, 15, 0.2 }, { "N", "great", 47, 15, 23, 0.2 },
  { "N", "great", 47, 29, 37, 0.2 }, { "N", "fun", 47, 37, 49, 0.2 }, { "N", "dressing", 59, 5, 15, 0.2 },
  { "N", "lobby", 59, 15, 23, 0.2 }, { "N", "lobby", 59, 29, 37, 0.2 }, { "N", "party", 59, 37, 47, 0.2 },
  { "E", "greenbay", 0, 23, 31, 3.89 }, { "E", "bluewest", 1, 8, 17, 3.89 }, { "E", "cafe", 3, 37, 47, 3.89 },
  { "E", "dressing", 5, 52, 59, 3.247 }, { "E", "westway", 15, 31, 37, 0.2 }, { "E", "gift", 20, 1, 8, 3.89 },
  { "E", "midway", 23, 17, 23, 0.2 }, { "E", "steps", 23, 47, 52, 0.2 }, { "E", "threshold", 23, 59, 60, 0.2 },
  { "E", "eastway", 32, 31, 37, 0.2 }, { "W", "westway", 20, 31, 37, 0.2 }, { "W", "midway", 29, 17, 23, 0.2 },
  { "W", "steps", 29, 47, 52, 0.2 }, { "W", "threshold", 29, 59, 60, 0.2 }, { "W", "gift", 32, 1, 8, 3.89 },
  { "W", "eastway", 37, 31, 37, 0.2 }, { "W", "party", 47, 52, 59, 3.247 }, { "W", "fun", 49, 37, 47, 3.89 },
  { "W", "blueeast", 51, 8, 17, 3.89 }, { "W", "pondbay", 52, 23, 31, 3.89 },
}

-- Its paintings by slot index: room, x, wall, width, height, bottom.
local PAINTINGS = {
  { "green", 31.2, 23, 1.734, 2.45, 0.755 }, { "great", 21.7, 37, 1.734, 2.45, 0.855 }, { "great", 26, 37, 3.603, 2.55, 0.805 },
  { "great", 30.3, 37, 1.734, 2.45, 0.855 }, { "green", 14.4, 23, 1.734, 2.45, 0.755 }, { "greenbay", 5.2, 23, 2.755, 1.95, 0.9 },
  { "green", 17.4, 23, 1.734, 2.45, 0.755 }, { "green", 20.4, 23, 1.734, 2.45, 0.755 }, { "greenbay", 1.9, 23, 2.755, 1.95, 0.9 },
  { "bluewest", 8.1, 8, 2.755, 1.95, 0.9 }, { "greenbay", 8.1, 23, 1.734, 2.45, 0.755 }, { "greenbay", 10.5, 23, 1.734, 2.45, 0.755 },
  { "pondbay", 42, 23, 1.734, 2.45, 0.755 }, { "pondbay", 50, 23, 1.734, 2.45, 0.755 }, { "blue", 13.7, 8, 1.734, 2.45, 0.755 },
  { "blue", 16.1, 8, 1.734, 2.45, 0.755 }, { "blue", 18.5, 8, 1.734, 2.45, 0.755 }, { "blue", 33.5, 8, 1.734, 2.45, 0.755 },
  { "blue", 35.9, 8, 1.734, 2.45, 0.755 }, { "blue", 38.3, 8, 1.734, 2.45, 0.755 }, { "bluewest", 2.5, 8, 1.734, 2.45, 0.755 },
  { "bluewest", 5.1, 8, 1.734, 2.45, 0.755 }, { "bluewest", 10.9, 8, 1.734, 2.45, 0.755 }, { "blueeast", 42, 8, 1.734, 2.45, 0.755 },
  { "blueeast", 45.5, 8, 1.734, 2.45, 0.755 }, { "blueeast", 49, 8, 1.734, 2.45, 0.755 },
}

-- Its checked walks from the entrance.
local ROUTES = {
  { to = "atelier", { 26, 57.4 }, { 26, 56.2 }, { 11.6, 56.2 }, { 11.6, 54.6 } },
  { to = "home", { 26, 57.4 }, { 26, 56.2 }, { 7.6, 56.2 }, { 7.6, 54.6 } },
  { to = "help", { 26, 57.4 }, { 26, 55 }, { 33, 55 } },
  { to = "photo", { 26, 57.4 }, { 26, 56.2 }, { 42, 56.2 }, { 42, 56.2 } },
  { to = "hero", { 26, 57.4 }, { 26, 40.2 } },
  { to = "cafe", { 26, 57.4 }, { 26, 41.8 }, { 7.2, 40.8 } },
  { to = "fun", { 26, 57.4 }, { 26, 41.8 }, { 36, 41.8 }, { 42.4, 41.2 } },
  { to = "auction", { 26, 57.4 }, { 26, 41.8 }, { 36, 41.8 }, { 47, 41.2 } },
  { to = "odyssey", { 26, 57.4 }, { 26, 41.8 }, { 34.5, 41.8 }, { 34.5, 30 }, { 32.6, 30 }, { 32.6, 25.2 }, { 34.4, 25.2 } },
  { to = "pond", { 26, 57.4 }, { 26, 41.8 }, { 34.5, 41.8 }, { 34.5, 30 }, { 38, 30 }, { 38, 25.2 }, { 46, 25.2 }, { 46, 25.4 } },
  { to = "green", { 26, 57.4 }, { 26, 41.8 }, { 17.5, 41.8 }, { 17.5, 30 }, { 15.4, 30 }, { 15.4, 26 }, { 17.4, 26 } },
  { to = "westbay", { 26, 57.4 }, { 26, 41.8 }, { 17.5, 41.8 }, { 17.5, 30 }, { 15.4, 30 }, { 15.4, 26 }, { 6, 26 } },
  { to = "bluewest", { 26, 57.4 }, { 26, 41.8 }, { 34.5, 41.8 }, { 34.5, 30 }, { 26, 30 }, { 26, 15 }, { 14, 15 }, { 14, 11.2 }, { 7, 11.2 } },
  { to = "blueeast", { 26, 57.4 }, { 26, 41.8 }, { 34.5, 41.8 }, { 34.5, 30 }, { 26, 30 }, { 26, 15 }, { 38, 15 }, { 38, 11.2 }, { 45, 11.2 } },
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

test("hall plan: the rooms give the 47 walls the aligned rows have, and no others", function()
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
  ok(gone(grown, 51, 8.2, 10) and gone(grown, 1, 15, 16.8), "open all the way, so the walls run straight on")
  ok(gone(grown, 52, 24, 30), "the lower wing too")
  for _, name in ipairs { "stands", "boxes", "wall_art", "signs", "sconces", "rugs", "rooms" } do
    for i, item in ipairs(BASE[name]) do
      if not tostring(item.id):find("^corner%-") then -- a gate has corners of its own
        for k, v in pairs(item) do eq(grown[name][i][k], v, name .. " " .. i .. " " .. k) end
      end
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
            ok(r.x1 <= w.x0 or r.x0 >= w.x1 or r.y1 <= w.y0 or r.y0 >= w.y0 + w.high / K - 0.06 * S, -- its top just meets the front edge behind it
               name .. ": " .. w.room .. " hides " .. r.id)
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
  local furniture = 0
  for _, b in ipairs(BASE.boxes) do if not b.id:find("^corner%-") then furniture = furniture + 1 end end
  eq(furniture, 48)
end)

test("hall plan: a room's corners are rounded, and nobody stands in the part the curve took away", function()
  each_size(function(plan)
    local own, open = 0, 0
    for _, c in ipairs(plan.corners) do
      ok(c.r > 0 and c.r <= 1.2 * S)
      if c.out then open = open + 1 else
        own = own + 1
        ok(not Floor.free(plan, c.x + c.sx * 0.301 * S, c.y + c.sy * 0.301 * S) or c.r < 0.6 * S, "stands in a corner")
      end
    end
    ok(own >= 18 and open >= 12, own .. " " .. open)
  end)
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
  for index, at in pairs { [26] = { 55, 8 }, [28] = { 63, 8 }, [29] = { 55, 23 }, [30] = { 63, 23 }, [31] = { 67, 8 }, [59] = { 127, 23 } } do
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

test("hall camera: 10 high, or as high as 9.2 across needs; a phone is closer", function()
  for _, c in ipairs { { 1920, 1080, 17.78, 10 }, { 1024, 768, 13.33, 10 }, { 768, 1024, 9.2, 12.27 }, { 390, 844, 6.62, 14.34 }, { 844, 390, 17.31, 8 },
    { 1170, 2532, 6.62, 14.34, 844 }, { 2532, 1170, 17.31, 8, 390 } } do
    local vw, vh = Camera.view(c[1], c[2], c[5] or c[2])
    near(vw, c[3] * S, 0.01 * S) near(vh, c[4] * S, 0.01 * S)
  end
end)

test("hall camera: feet 70% down the screen, inside the building's edges, centred when the view is larger", function()
  local vw, vh = Camera.view(1920, 1080, 1080)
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
  -- A desktop's chat panel covers the right quarter: Sothebys' desk still comes out from behind it.
  local desk = Plan.world(BASE.places.auction.x, BASE.places.auction.y)
  local past = Camera.beyond(1366, 768, 768, vw)
  ok((desk - Camera.target(BASE, desk, wy, vw, vh, past)) / vw + 0.5 < 0.7)
  eq(Camera.beyond(844, 390, 390, vw), 0) eq(Camera.beyond(768, 1024, 1024, vw), 0)
  near(BASE.view.right - BASE.view.left, 54 * S)
  near(BASE.view.top - BASE.view.bottom, 43.767257 * S, 1e-5)
end)

test("hall camera: walking straight up never moves it sideways, nor walking across up or down", function()
  for _, size in ipairs { { 1366, 768, 768 }, { 390, 844, 844 }, { 844, 390, 390 } } do
    local vw, vh = Camera.view(size[1], size[2], size[3])
    for i = 1, 51, 5 do
      local x0 = Camera.target(BASE, i * S, 0, vw, vh)
      local _, y0 = Camera.target(BASE, 0, i * S * K, vw, vh)
      for j = 1, 59 do
        near((Camera.target(BASE, i * S, j * S * K, vw, vh)), x0)
        near(select(2, Camera.target(BASE, j * S, i * S * K, vw, vh)), y0)
      end
    end
  end
end)

test("hall camera: the floor point it is aimed at is the one it was aimed from", function()
  local vw, vh = Camera.view(844, 390, 390)
  local p = BASE.places.hero
  local wx, wy = Plan.world(p.x, p.y)
  local x, y = Camera.looked_at(select(1, Camera.target(BASE, wx, wy, vw, vh)), select(2, Camera.target(BASE, wx, wy, vw, vh)), vh)
  near(x, p.x) near(y, p.y)
  -- Unclamped: off the building it still answers, and aiming there gives the same camera back.
  x, y = Camera.looked_at(-500, 300, vh)
  local bx, by = Plan.world(x, y)
  near(bx, -500) near(by + 0.3 * vh, 300) -- a phone held sideways
end)

test("hall camera: following does not depend on the frame rate, and screen points land in the world", function()
  local a, b = 0, Camera.follow(0, 10, 0.1)
  for _ = 1, 10 do a = Camera.follow(a, 10, 0.01) end
  near(a, b)
  near(b, 10 * (1 - math.exp(-0.9)))
  local vw, vh = Camera.view(390, 844, 844)
  local x, y = Camera.world_point(195, 422, 390, 844, 844, 7, 9)
  near(x, 7) near(y, 9)
  x, y = Camera.world_point(0, 844, 390, 844, 844, 7, 9)
  near(x, 7 - vw / 2) near(y, 9 + vh / 2)
end)

-- The rule itself, the slow way: every corner of the square in a room or opening, and no box touched.
local function free_slowly(plan, x, y)
  local r = Plan.RADIUS - 1e-6
  for _, cx in ipairs { x - r, x + r } do
    for _, cy in ipairs { y - r, y + r } do
      local found = false
      for _, list in ipairs { plan.rooms, plan.portals } do
        for _, room in ipairs(list) do
          if not room.closed and cx >= room.x0 and cx <= room.x1 and cy >= room.y0 and cy <= room.y1 then found = true end
        end
      end
      if not found then return false end
    end
  end
  for _, b in ipairs(plan.boxes) do
    if x + r > b.x0 and x - r < b.x1 and y + r > b.y0 and y - r < b.y1 then return false end
  end
  return true
end

local function clear_leg(plan, x0, y0, x1, y1, name)
  local n = math.ceil(math.max(math.abs(x1 - x0), math.abs(y1 - y0)) / 0.05)
  for i = 0, n do
    local t = n == 0 and 0 or i / n
    local x, y = x0 + (x1 - x0) * t, y0 + (y1 - y0) * t
    if not Floor.free(plan, x, y) then error(("%s: blocked at tile %.2f, %.2f"):format(name, x / S, 60 - y / S), 2) end
  end
end

-- Walks there, checks every leg, and gives the length.
local function walk(plan, x, y, gx, gy, name)
  local legs, length = Floor.path(plan, x, y, gx, gy), 0
  ok(#legs > 0, name .. ": no way")
  for _, p in ipairs(legs) do
    clear_leg(plan, x, y, p.x, p.y, name)
    length = length + math.sqrt((p.x - x) ^ 2 + (p.y - y) ^ 2)
    x, y = p.x, p.y
  end
  eq(x, gx, name) eq(y, gy, name)
  return length
end

local function anywhere(plan)
  local b = plan.bounds
  return b.x0 - 3 + math.random() * (b.x1 - b.x0 + 6), b.y0 - 3 + math.random() * (b.y1 - b.y0 + 6)
end
local function anywhere_free(plan)
  while true do
    local x, y = anywhere(plan)
    if Floor.free(plan, x, y) then return x, y end
  end
end

test("hall floor: free is the four corners on the floor and no box touched", function()
  math.randomseed(1)
  for _, plan in ipairs { BASE, Plan.new { slots = 60, doors = 8 } } do
    for _ = 1, 20000 do
      local x, y = anywhere(plan)
      eq(Floor.free(plan, x, y), free_slowly(plan, x, y), x .. ", " .. y)
    end
    for _, b in ipairs(plan.boxes) do
      for _ = 1, 100 do
        local x, y = b.x0 - 1 + math.random() * (b.x1 - b.x0 + 2), b.y0 - 1 + math.random() * (b.y1 - b.y0 + 2)
        eq(Floor.free(plan, x, y), free_slowly(plan, x, y), b.id)
      end
    end
  end
end)

test("hall floor: contains is rooms and openings, not the threshold, with slack for other visitors", function()
  local x, y = Plan.from_mock(26, 58.9)
  ok(Floor.contains(BASE, x, y))
  x, y = Plan.from_mock(26, 59.5)
  ok(not Floor.contains(BASE, x, y) and not Floor.contains(BASE, x, y, 0.4 * S) and Floor.contains(BASE, x, y, 0.6 * S))
  x, y = Plan.from_mock(52, 12)
  ok(not Floor.contains(BASE, x, y) and Floor.contains(Plan.new { slots = 27, doors = 0 }, x, y))
  for _, bad in ipairs { 0 / 0, math.huge, -math.huge, 1e9 } do
    ok(not Floor.contains(BASE, bad, 30, 1) and not Floor.contains(BASE, 39, bad, 1))
  end
end)

test("hall floor: the manifest's checked walks are clear, and no route is longer", function()
  for _, r in ipairs(ROUTES) do
    local length, x, y = 0, Plan.from_mock(r[1][1], r[1][2])
    local sx, sy = x, y
    for i = 2, #r do
      local nx, ny = Plan.from_mock(r[i][1], r[i][2])
      clear_leg(BASE, x, y, nx, ny, r.to)
      length = length + math.sqrt((nx - x) ^ 2 + (ny - y) ^ 2)
      x, y = nx, ny
    end
    near(x, BASE.places[r.to].x) near(y, BASE.places[r.to].y)
    ok(walk(BASE, sx, sy, x, y, r.to) <= length + 0.01, r.to .. " is longer than the manifest's walk")
  end
end)

test("hall floor: in every size of hall everything can be walked to from the entrance", function()
  each_size(function(plan, size, name)
    local e = plan.places.entrance
    local function to(x, y, what) return walk(plan, e.x, e.y, x, y, name .. ", " .. what) end
    for id, p in pairs(plan.places) do to(p.x, p.y, id) end
    for id, p in pairs(plan.people) do
      local ends = p.walk or { p }
      for _, at in ipairs(ends) do to(at.x, at.y, id) end
      if p.walk then clear_leg(plan, ends[1].x, ends[1].y, ends[2].x, ends[2].y, id .. "'s walk") end
    end
    for _, s in ipairs(plan.stands) do
      local x, y = s.x, s.y - 0.35 * S
      if not s.stand then x, y = Floor.nearest(plan, x, y) end
      to(x, y, s.id)
    end
    for i = 0, size.slots - 1 do
      local m = Mounts.place(i, 1, 1.4)
      local x, y = Floor.nearest(plan, m.x, m.wall - 1.6 * S)
      ok(math.abs(x - m.x) < S and m.wall - y < 3 * S, name .. ", painting " .. i .. " out of reach")
      to(x, y, "painting " .. i)
    end
    for n = 0, size.doors * 3 - 1 do
      local stand = Doors.at("door-" .. n).stand
      local x, y = Plan.from_mock(stand.x, stand.y)
      to(x, y, "door-" .. n)
    end
  end)
end)

test("hall floor: a route between any two free points, clear all the way", function()
  math.randomseed(2)
  for _, plan in ipairs { BASE, Plan.new { slots = 60, doors = 8 } } do
    for i = 1, 400 do
      local x, y = anywhere_free(plan)
      local gx, gy = anywhere_free(plan)
      walk(plan, x, y, gx, gy, ("walk %d from %.3f, %.3f to %.3f, %.3f"):format(i, x, y, gx, gy))
    end
  end
  eq(#Floor.path(BASE, 39, 3.9, -40, 60), 0)
  local tree = BASE.boxes[1]
  eq(#Floor.path(BASE, 39, 3.9, tree.x0 + 0.1, tree.y0 + 0.1), 0)
  eq(#Floor.path(BASE, 39, 3.9, 39, 3.9), 1)
end)

test("hall floor: sliding never leaves free floor, passes through nothing, and stops against the wall", function()
  math.randomseed(3)
  for _, plan in ipairs { BASE, Plan.new { slots = 60, doors = 8 } } do
    local x, y = plan.places.entrance.x, plan.places.entrance.y
    for _ = 1, 20000 do
      local size = math.random() < 0.1 and 60 or 2
      x, y = Floor.slide(plan, x, y, x + (math.random() - 0.5) * size, y + (math.random() - 0.5) * size)
      if not free_slowly(plan, x, y) then error("off the floor at " .. x .. ", " .. y) end
    end
    for _ = 1, 500 do -- one axis at a time, the whole way must be clear
      local x0, y0 = anywhere_free(plan)
      local x1, y1 = Floor.slide(plan, x0, y0, x0 + (math.random() - 0.5) * 200, y0)
      clear_leg(plan, x0, y0, x1, y1, "across")
      x1, y1 = Floor.slide(plan, x0, y0, x0, y0 + (math.random() - 0.5) * 200)
      clear_leg(plan, x0, y0, x1, y1, "along")
    end
  end
  local x, y = Plan.from_mock(26, 40)
  local nx, ny = Floor.slide(BASE, x, y, x + 1, y + 100)
  near(nx, x + 1, 1e-6) near(ny, (60 - 37.3) * S, 1e-5)
  local again = select(2, Floor.slide(BASE, nx, ny, nx, ny + 0.2))
  near(again, ny, 1e-6)
  nx, ny = Floor.slide(BASE, x, y, x, y)
  eq(nx, x) eq(ny, y)
end)

test("hall floor: the nearest free point is free, and none nearer is", function()
  math.randomseed(4)
  for i = 1, 300 do
    local x, y = anywhere(BASE)
    if i <= #BASE.boxes then x, y = (BASE.boxes[i].x0 + BASE.boxes[i].x1) / 2, (BASE.boxes[i].y0 + BASE.boxes[i].y1) / 2 end
    local nx, ny = Floor.nearest(BASE, x, y)
    ok(free_slowly(BASE, nx, ny), "not free")
    local d = math.sqrt((nx - x) ^ 2 + (ny - y) ^ 2)
    for k = 1, 300 do
      local a, r = k * 2.399963, (d - 0.001) * math.sqrt(k / 300)
      ok(r <= 0 or not free_slowly(BASE, x + math.cos(a) * r, y + math.sin(a) * r), "nearer: " .. x .. ", " .. y)
    end
  end
end)

test("hall floor: standing and stepping make no garbage, and routes across the largest hall are quick", function()
  local plan = Plan.new { slots = 60, doors = 8 }
  local x, y = plan.places.hero.x, plan.places.hero.y
  Floor.free(plan, x, y)
  jit.off()
  collectgarbage() collectgarbage("stop")
  local before = collectgarbage("count")
  for i = 1, 2000 do
    Floor.contains(plan, x, y, 1)
    Floor.free(plan, x, y)
    x, y = Floor.slide(plan, x, y, x + (i % 7 - 3) * 0.3, y + (i % 5 - 2) * 0.4)
  end
  local made = collectgarbage("count") - before
  collectgarbage("restart")
  jit.on()
  ok(made < 1, made .. " KB")

  math.randomseed(5)
  local ends = {}
  for i = 1, 200 do ends[i] = { anywhere_free(plan) } end
  local fresh = Plan.new { slots = 60, doors = 8 }
  local start = os.clock()
  for i = 2, #ends do Floor.path(fresh, ends[i - 1][1], ends[i - 1][2], ends[i][1], ends[i][2]) end
  local ms = (os.clock() - start) * 1000 / (#ends - 1)
  ok(ms < 5, "a route takes " .. ms .. " ms")
end)

test("hall plan: no back wall ends in the open: it turns a corner to a full side wall, or an arch carries it on", function()
  each_size(function(plan)
    ok(#plan.arches >= 4, "arches")
    for _, w in ipairs(plan.walls) do
      if w.facing == "S" then
        for _, side in ipairs(plan.walls) do
          for _, e in ipairs { { "W", w.x0, "x1" }, { "E", w.x1, "x0" } } do
            if side.kerb and side.facing == e[1] and side.x0 == e[2] and side.y0 == w.y0 then
              local met = false
              for _, a in ipairs(plan.arches) do met = met or a[e[3]] == e[2] and math.abs(a.y - w.y0) <= S end
              ok(met, ("wall at %g, %g"):format(e[2] / S, w.y0 / S))
            end
          end
        end
      end
    end
  end)
end)
