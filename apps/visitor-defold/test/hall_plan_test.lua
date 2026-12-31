-- The hall's rooms, ways between them and what is in them (lua/hall_plan.lua, lua/hall_plan_data.lua).
local Plan = require "lua.hall_plan"
local Mounts = require "lua.hall_mounts"
local U = Plan.U

local BASE = Plan.new { slots = 26, doors = 0 }

local function each_size(fn)
  for _, slots in ipairs { 0, 1, 26, 27, 60 } do
    for _, doors in ipairs { 0, 1, 2, 8 } do fn(Plan.new { slots = slots, doors = doors }, slots, doors, slots .. " slots, " .. doors .. " door rooms: ") end
  end
end

local function find(list, id)
  for _, item in ipairs(list) do if item.id == id then return item end end
  error("no " .. tostring(id), 2)
end

-- Every value of `a` is in `b`, however deep.
local function same(a, b, name)
  for k, v in pairs(a) do
    if type(v) == "table" then same(v, b[k], name .. "." .. k) else eq(b[k], v, name .. "." .. k) end
  end
end

local PEOPLE = "percy moss kip pip opal bram button tuck sorrel"

test("hall plan: twelve rooms on two floors are thirteen places to go to", function()
  local want = { foyer = "1 0 0 1 1 3560", great = "1 1 0 1 1 1700", cafe = "1 0 1 1 1 2640", green = "1 1 1 2 1 1950", gift = "1 0 2 1 1 1500",
    pond = "1 1 2 2 1 3420", fun = "2 0 0 1 2 3020", balcony = "2 1 0 1 1 1700", westbay = "2 1 1 1 1 2760", blueeast = "2 2 1 1 1 2260",
    party = "2 0 2 1 1 1620", bluewest = "2 1 2 1 1 2560", blue = "2 2 2 1 1 2950" }
  eq(#BASE.rooms, 12) eq(#BASE.destinations, 13)
  local cells = {}
  for _, d in ipairs(BASE.destinations) do
    eq(("%d %d %d %d %d %d"):format(d.floor, d.column, d.row, d.columns, d.rows, (d.x1 - d.x0) / U + 0.5), want[d.id], d.id)
    for c = d.column, d.column + d.columns - 1 do for r = d.row, d.row + d.rows - 1 do
      local cell = d.floor .. " " .. c .. " " .. r
      ok(not cells[cell] and c < 3 and r < 3, d.id .. " is on another room at " .. cell)
      cells[cell] = d.id
    end end
    eq(BASE.destination_at((d.x0 + d.x1) / 2, d.y), d)
  end
  eq(cells["1 2 0"], nil) eq(cells["2 2 0"], nil)
  -- Saved doors go by a room's place in the list.
  local order = {}
  for i, r in ipairs(BASE.rooms) do order[i] = r.id end
  eq(table.concat(order, " "), "foyer great green pond westbay bluewest blue blueeast cafe fun party gift")
  near(164 * U, 1.36) near(Plan.UPSTAIRS, 400 * U) near(Plan.WALL, 740 * U)
end)

-- front room, arch x, back room, runner x
local ARCHES = { { "foyer", 490, "cafe", 540 }, { "cafe", 2260, "gift", 950 }, { "great", 850, "green", 700 }, { "green", 1080, "pond", 1348 },
  { "fun", 2600, "party", 1130 }, { "great", 1068, "westbay", 1320 }, { "westbay", 190, "bluewest", 190 }, { "blueeast", 1470, "blue", 1800 } }
local SIDES = { { "foyer", "great" }, { "cafe", "green" }, { "fun", "great" }, { "westbay", "blueeast" }, { "bluewest", "blue" } }

test("hall plan: thirteen doorways and three stairs, both ways, and no others", function()
  eq(#BASE.portals, 13 * 2 + 2 * 2) -- the great hall's own stair leaves no room
  local function both(a, b, kinds, sides, xa, xb)
    local p, q = find(BASE.portals, a .. "-" .. b), find(BASE.portals, b .. "-" .. a)
    eq(p.to, q.id) eq(q.to, p.id) eq(p.kind .. " " .. q.kind, kinds) eq(p.side .. " " .. q.side, sides)
    near((p.x - BASE.by_id[a].x0) / U, xa, 1e-6, p.id) near((q.x - BASE.by_id[b].x0) / U, xb, 1e-6, q.id)
    near(p.y, q.y, 1e-9, "a crossing never changes the height")
    return p
  end
  for _, a in ipairs(ARCHES) do
    local p = both(a[1], a[3], "arch runner", "back front", a[2], a[4])
    near(p.y, BASE.by_id[a[3]].y0) near(p.w, 200 * U) near(p.h, 280 * U)
  end
  for _, s in ipairs(SIDES) do both(s[1], s[2], "side side", "right left", BASE.by_id[s[1]].w, 0) end
  eq(#BASE.joins, 5)
  eq(#BASE.stairs, 3)
  for n, want in ipairs { { "great", "great", 1454, 1490 }, { "cafe", "fun", 210, 348 }, { "pond", "blue", 2950, 2730 } } do
    local s = BASE.stairs[n]
    eq(s.room, want[1]) eq(s.to, want[2])
    near((s.x - BASE.by_id[s.room].x0) / U, want[3], 1e-6) near((s.top_x - BASE.by_id[s.to].x0) / U, want[4], 1e-6)
    ok(BASE.surface_at(s.x, 0) and BASE.surface_at(s.top_x, Plan.UPSTAIRS), "stair " .. n)
  end
  for n = 2, 3 do
    local up, down = find(BASE.portals, "stair-" .. n .. "-up"), find(BASE.portals, "stair-" .. n .. "-down")
    near(up.x + BASE.stairs[n].shift, down.x) near(up.y, down.y) eq(up.to, down.id)
  end
end)

test("hall plan: a place tells its room, and a crossing lands on a surface", function()
  each_size(function(plan, _, _, name)
    for i, r in ipairs(plan.rooms) do
      near(r.x0, r.index * 4000 * U, 1e-9, name .. r.id)
      ok(r.w <= 3900 and r.name, name .. r.id)
      eq(plan.room_at((r.x0 + r.x1) / 2), r) eq(plan.room_at(r.x0), r) eq(plan.room_at(r.x1), r)
      eq(plan.room_at(r.x1 + 0.1), nil)
      for j = i + 1, #plan.rooms do ok(plan.rooms[j].id ~= r.id and plan.rooms[j].index ~= r.index, name .. r.id) end
    end
    eq(plan.room_at(-1), nil) eq(plan.room_at(0 / 0), nil)
    for _, p in ipairs(plan.portals) do
      eq(find(plan.portals, p.to).to, p.id)
      eq(plan.room_at(p.x).id, p.room, name .. p.id)
      ok(plan.surface_at(p.x, p.y) and plan.surface_at(p.arrive.x, p.arrive.y), name .. p.id)
    end
  end)
end)

test("hall plan: a closed wall stops the feet short, an open side does not", function()
  local plan = Plan.new { slots = 27, doors = 1 }
  local function ends(id, y)
    for _, s in ipairs(plan.surfaces) do
      local r = plan.by_id[s.room]
      if s.room == id and not s.stair and s.y0 == y then return (s.x0 - r.x0) / U > 1, (r.x1 - s.x1) / U > 1 end
    end
  end
  local up = Plan.UPSTAIRS
  for id, want in pairs { foyer = "true false", cafe = "true false", green = "false true", gift = "false true", pond = "true false", fun = "true false",
    westbay = "true false", blueeast = "false true", party = "true true", bluewest = "true false", blue = "false true", ["annex-0"] = "false true",
    ["doors-0"] = "true false" } do
    local a, b = ends(id, plan.by_id[id].y0)
    eq(tostring(a) .. " " .. tostring(b), want, id)
  end
  for _, y in ipairs { 0, up } do local a, b = ends("great", y); eq(a, false) eq(b, true) end
end)

test("hall plan: nothing the hall had is missing", function()
  local function ids(list, want, name)
    local seen = {}
    for _, item in ipairs(list) do ok(not seen[item.id], name .. " " .. item.id) seen[item.id] = true end
    for id in want:gmatch("%S+") do ok(seen[id], name .. " " .. id) end
  end
  ids(BASE.stands, "christmas-tree gift-left gift-right help-cat help-center signpost atelier-column atelier-rule-book booth-stage "
    .. "booth-santa booth-balloon-pink booth-balloon-yellow booth-table booth-party booth-glasses booth-moustache booth-bow cafe-cat-1 cafe-front "
    .. "guestboard-sit-area npc-sothebys sothebys-desk coin gift-shop npc-ochre", "stand")
  ids(BASE.wall_art, "entrance-door member-door member-padlock atelier-door atelier-sign odyssey-door pond-forest-door cafe-sign cafe-buy-matcha "
    .. "cafe-menu cafe-thanks-board guestboard-board gift-shop-button", "wall art")
  ids(BASE.signs, "visitor-center your-room the-odyssey-dash lily-pond fun-zone-sign gift-shop-sign gift-shop-note", "sign")
  eq(#BASE.stands, 37) eq(#BASE.sconces, 21)
  for id in ("entrance atelier home help photo hero cafe fun auction odyssey pond green westbay bluewest blueeast gift ochre"):gmatch("%S+") do
    ok(BASE.places[id], id)
  end
  for id in PEOPLE:gmatch("%S+") do ok(BASE.people[id], id) end
  local stands = {}
  for _, s in ipairs(BASE.stands) do
    if s.stand then stands[s.stand] = true end
    ok(not s.sprite:find("plant") and not s.sprite:find("rug"), s.id)
  end
  for n = 0, 11 do ok(stands[n], "stand " .. n) end
  for name, id in pairs { entrance = "entrance", gallery = "hero", odyssey = "odyssey", cafe = "cafe", giftShop = "gift", ochre = "ochre" } do
    eq(Plan.spot(name), id)
  end
  eq(Plan.spot("nowhere"), nil)
end)

test("hall plan: more doors and more paintings move nothing", function()
  each_size(function(plan, _, _, name)
    if #plan.rooms < #BASE.rooms then error(name) end
    for _, list in ipairs { "rooms", "wall_art", "signs", "sconces", "stands" } do
      for i, item in ipairs(BASE[list]) do same(item, plan[list][i], name .. list .. i) end
    end
    for _, item in ipairs(BASE.portals) do same(item, find(plan.portals, item.id), name .. item.id) end
    for i, item in ipairs(BASE.destinations) do same(item, plan.destinations[i], name .. item.id) end
    for _, list in ipairs { "places", "people", "stances" } do same(BASE[list], plan[list], name .. list) end
  end)
  local doors, both = Plan.new { slots = 26, doors = 1 }, Plan.new { slots = 60, doors = 8 }
  eq(find(both.rooms, "doors-0").x0, find(doors.rooms, "doors-0").x0)
  eq(find(both.rooms, "annex-0").x0, find(Plan.new { slots = 27, doors = 0 }.rooms, "annex-0").x0)
end)

test("hall plan: everyone and everything to go to is on a surface, clear of the ways", function()
  each_size(function(plan, slots, _, name)
    local function clear(at, what, gap)
      ok(plan.surface_at(at.x, at.y), name .. what .. " is off the floor")
      for _, p in ipairs(plan.portals) do
        if p.kind == "runner" and p.room == plan.room_at(at.x).id then ok(math.abs(p.x - at.x) > p.w / 2 + gap, name .. what .. " is on the runner " .. p.id) end
      end
    end
    for id, p in pairs(plan.places) do if id ~= "entrance" then clear(p, id, 0) end end
    for id, p in pairs(plan.people) do for _, q in ipairs(p.walk or { p }) do ok(plan.surface_at(q.x, q.y), id) end end
    for i = 0, math.max(26, slots) - 1 do clear(plan.stances[i], "stance " .. i, 0) end
  end)
  local e = BASE.places.entrance
  near((e.x - BASE.by_id.foyer.x0) / U, 1620) eq(e.room, "foyer")
end)

test("hall plan: the first eight paintings give each gallery one and the great hall two", function()
  local want = { [0] = "pond 820 695 0", "bluewest 540 415 400", "great 500 375 0", "green 520 395 0", "blueeast 1080 955 400", "westbay 590 465 400",
    "blue 1660 1535 400", "great 600 475 400", "green 1480 1355 0", "foyer 1245 1120 0", "westbay 1170 1045 400", "westbay 1740 1615 400", "pond 300 175 0",
    "pond 2400 2275 0", "westbay 2250 2125 400", "blue 500 375 400", "blue 1080 955 400", "blue 2240 2115 400", "fun 2130 2005 400", "bluewest 1050 925 400",
    "bluewest 1560 1435 400", "bluewest 2070 1945 400", "foyer 2920 2795 0", "blueeast 500 375 400", "cafe 690 815 0", "blueeast 1950 1825 400" }
  for i = 0, 25 do
    local m, at = Mounts.place(i, 1, 1.4), BASE.stances[i]
    local x0 = BASE.by_id[m.room].x0
    eq(("%s %d %d %d"):format(m.room, (m.x - x0) / U + 0.5, (at.x - x0) / U + 0.5, at.y / U + 0.5), want[i], "slot " .. i)
  end
end)

test("hall plan: five doors stand on the wall's line, and what stands about is between it and the row people walk on", function()
  local doors = 0
  for _, a in ipairs(BASE.wall_art) do
    if a.set_in then
      doors = doors + 1
      near(a.y - BASE.by_id[a.room].y0, 49.5 * U, 1e-9, a.id) -- where the arches stand
    end
  end
  eq(doors, 5)
  for _, s in ipairs(BASE.stands) do ok(s.y - BASE.by_id[s.room].y0 >= 18 * U - 1e-9, s.id) end
end)
