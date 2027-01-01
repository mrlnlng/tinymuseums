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

test("hall plan: seven rooms on two floors are eight places to go to", function()
  local want = { foyer = "1 0 0 1 1 4200", great = "1 1 0 1 1 1880", cafe = "1 0 1 1 1 4250", pond = "1 1 1 2 1 4270",
    fun = "2 0 0 1 2 4120", balcony = "2 1 0 1 1 1880", west = "2 1 1 1 1 4170", east = "2 2 1 1 1 4170" }
  eq(#BASE.rooms, 7) eq(#BASE.destinations, 8)
  local cells = {}
  for _, d in ipairs(BASE.destinations) do
    eq(("%d %d %d %d %d %d"):format(d.floor, d.column, d.row, d.columns, d.rows, (d.x1 - d.x0) / U + 0.5), want[d.id], d.id)
    for c = d.column, d.column + d.columns - 1 do for r = d.row, d.row + d.rows - 1 do
      local cell = d.floor .. " " .. c .. " " .. r
      ok(not cells[cell] and c < 3 and r < 2, d.id .. " is on another room at " .. cell)
      cells[cell] = d.id
    end end
    eq(BASE.destination_at((d.x0 + d.x1) / 2, d.y), d)
  end
  eq(cells["1 2 0"], nil) eq(cells["2 2 0"], nil)
  -- Saved doors go by a room's place in the list.
  local order = {}
  for i, r in ipairs(BASE.rooms) do order[i] = r.id end
  eq(table.concat(order, " "), "foyer great pond west east cafe fun")
  near(164 * U, 1.36) near(Plan.UPSTAIRS, 400 * U) near(Plan.WALL, 740 * U)
end)

-- front room, arch x, back room, runner x
local ARCHES = { { "foyer", 490, "cafe", 2470 }, { "great", 1030, "pond", 1190 }, { "great", 1248, "west", 1690 } }
local SIDES = { { "foyer", "great" }, { "cafe", "pond" }, { "fun", "great" }, { "west", "east" } }

test("hall plan: seven doorways and three stairs, both ways, and no others", function()
  eq(#BASE.portals, 7 * 2 + 2 * 2) -- the great hall's own stair leaves no room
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
  eq(#BASE.joins, 4)
  eq(#BASE.stairs, 3)
  for n, want in ipairs { { "great", "great", 1634, 1670 }, { "cafe", "fun", 390, 348 }, { "pond", "east", 3800, 3950 } } do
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
      near(r.x0, r.index * 5000 * U, 1e-9, name .. r.id)
      ok(r.w <= 4800 and r.name, name .. r.id)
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
  for id, want in pairs { foyer = "true false", cafe = "false false", pond = "false false", fun = "true false", west = "true false", east = "false true",
    ["annex-0"] = "false true", ["doors-0"] = "true false" } do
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
  ids(BASE.stands, "christmas-tree gift-left gift-right help-cat help-center atelier-column atelier-rule-book booth-stage "
    .. "booth-santa booth-balloon-pink booth-balloon-yellow booth-table booth-party booth-glasses booth-moustache booth-bow cafe-cat-1 cafe-front "
    .. "guestboard-sit-area npc-sothebys sothebys-desk coin gift-shop npc-ochre", "stand")
  ids(BASE.wall_art, "entrance-door member-door member-padlock atelier-door atelier-sign odyssey-door pond-forest-door cafe-sign cafe-buy-matcha "
    .. "cafe-menu cafe-thanks-board guestboard-board gift-shop-button", "wall art")
  ids(BASE.signs, "visitor-center your-room the-odyssey-dash lily-pond fun-zone-sign gift-shop-sign gift-shop-note", "sign")
  eq(#BASE.stands, 36) eq(#BASE.sconces, 20)
  for id in ("entrance atelier home help photo hero cafe fun auction odyssey pond west east gift ochre"):gmatch("%S+") do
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
  near((e.x - BASE.by_id.foyer.x0) / U, 2030) eq(e.room, "foyer")
end)

test("hall plan: every painting slot keeps its place", function()
  local want = { [0] = "pond 1700 1575 0", "west 2210 2085 400", "great 680 555 0", "pond 320 195 0", "east 870 745 400",
    "west 320 195 400", "east 2830 2705 400", "great 780 655 400", "pond 900 775 0", "foyer 1245 1120 0",
    "west 900 775 400", "west 1410 1285 400", "cafe 3960 3835 0", "pond 3250 3125 0", "fun 3830 3705 400",
    "east 1450 1325 400", "east 2030 1905 400", "east 3410 3285 400", "fun 2130 2005 400", "west 2790 2665 400",
    "west 3300 3175 400", "west 3880 3755 400", "foyer 3330 3205 0", "east 290 165 400", "cafe 870 995 0",
    "foyer 3910 3785 0" }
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
