-- The hall's rooms, ways between them and what is in them (lua/hall_plan.lua, lua/hall_plan_data.lua).
local Plan = require "lua.hall_plan"
local Mounts = require "lua.hall_mounts"
local Floor = require "lua.hall_floor"
local Doors = require "lua.hall_doors"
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

test("hall plan: the pictured room and the green one are where the drawing has them", function()
  eq(BASE.rooms[1].id .. " " .. BASE.rooms[2].id .. " " .. BASE.rooms[3].id, "foyer great green")
  local great, green = BASE.rooms[2], BASE.rooms[3]
  local function at(room, rx, ry, p, name)
    local x, y = Plan.from_room(room, rx, ry)
    near(p.x, x, 1e-9, name) near(p.y, y, 1e-9, name)
  end
  near(164 * U, 1.36)
  near(great.x0, 4000 * U) near(great.x1 - great.x0, 1700 * U)
  local surfaces = {}
  for _, s in ipairs(BASE.surfaces) do surfaces[s.id] = s end
  for id, want in pairs { ["loft-lower"] = { 616, 900, 780, 760 }, ["loft-landing"] = { 780, 760, 878, 760 }, ["loft-upper"] = { 878, 760, 1042, 620 },
    ["great-deck"] = { 1042, 620, 1400, 620 } } do
    local s = surfaces[id]
    at(great, want[1], want[2], { x = s.x0, y = s.y0 }, id)
    at(great, want[3], want[4], { x = s.x1, y = s.y1 }, id)
  end
  near(surfaces["back-lower"].x0, green.x0 + 1295 * U)
  at(great, 1212, 620, BASE.stances[7], "Ponyo")
  at(green, 490, 900, BASE.stances[22], "Sophie")
  at(green, 990, 900, BASE.stances[8], "Chihiro")
  at(great, 1570, 900, find(BASE.portals, "great-arch"), "arch")
  at(great, 1120, 620, find(BASE.portals, "great-back"), "back stairs")
  at(green, 95, 900, find(BASE.portals, "green-arch"), "green arch")
  eq(BASE.places.entrance.room, "great")
end)

test("hall plan: rooms never touch, and a place tells its room", function()
  each_size(function(plan, _, _, name)
    for i, r in ipairs(plan.rooms) do
      near(r.x0, r.index * 4000 * U, 1e-9, name .. r.id)
      ok(r.w < 3500 and plan.themes[r.theme] and r.name, name .. r.id)
      eq(plan.room_at((r.x0 + r.x1) / 2, 1), r)
      eq(plan.room_at(r.x1 + 1, 1), nil)
      for j = i + 1, #plan.rooms do ok(plan.rooms[j].id ~= r.id and plan.rooms[j].index ~= r.index, name .. r.id) end
    end
    eq(plan.room_at(-1, 0), nil)
    eq(plan.room_at(0 / 0, 0), nil)
  end)
  for _, p in ipairs { { 0, 0 }, { 39, 3.9 } } do
    local x, y = Plan.unworld(Plan.world(p[1], p[2]))
    eq(x, p[1]) eq(y, p[2])
  end
end)

test("hall plan: nothing the hall had is missing", function()
  local function ids(list, want, name)
    local seen = {}
    for _, item in ipairs(list) do ok(not seen[item.id], name .. " " .. item.id) seen[item.id] = true end
    for id in want:gmatch("%S+") do ok(seen[id], name .. " " .. id) end
  end
  ids(BASE.stands, "christmas-tree gift-left gift-right help-cat help-center signpost atelier-column atelier-rule-book booth-rug booth-stage "
    .. "booth-santa booth-balloon-pink booth-balloon-yellow booth-table booth-party booth-glasses booth-moustache booth-bow cafe-cat-1 cafe-front "
    .. "booth-table-2 booth-table-3 guestboard-sit-area npc-sothebys sothebys-desk coin gift-shop npc-ochre prop-plant prop-plant-22", "stand")
  ids(BASE.wall_art, "entrance-door member-door member-padlock atelier-door atelier-sign odyssey-door pond-forest-door cafe-sign cafe-buy-matcha "
    .. "cafe-menu cafe-thanks-board guestboard-board gift-shop-button", "wall art")
  ids(BASE.signs, "visitor-center your-room the-odyssey-dash lily-pond fun-zone-sign gift-shop-sign gift-shop-note", "sign")
  eq(#BASE.stands, 62) eq(#BASE.sconces, 19) eq(#BASE.rugs, 14)
  for id in ("entrance atelier home help photo hero cafe fun auction odyssey pond green westbay bluewest blueeast gift ochre"):gmatch("%S+") do
    ok(BASE.places[id], id)
  end
  for id in ("percy moss kip pip opal bram button tuck sorrel"):gmatch("%S+") do ok(BASE.people[id], id) end
  local stands, plants = {}, 0
  for _, s in ipairs(BASE.stands) do
    if s.stand then stands[s.stand] = true end
    if s.sprite == "prop-plant" then plants = plants + 1 end
  end
  for n = 0, 11 do ok(stands[n], "stand " .. n) end
  eq(plants, 22)
  local themes = {}
  for _, r in ipairs(BASE.rooms) do themes[r.theme] = true end
  for theme in pairs(BASE.themes) do ok(themes[theme], theme) end
  for name, id in pairs { entrance = "entrance", gallery = "hero", odyssey = "odyssey", cafe = "cafe", giftShop = "gift", ochre = "ochre" } do
    eq(Plan.spot(name), id)
  end
  eq(Plan.spot("nowhere"), nil)
end)

test("hall plan: more doors and more paintings move nothing", function()
  each_size(function(plan, _, _, name)
    if #plan.rooms < #BASE.rooms then error(name) end
    for _, list in ipairs { "rooms", "wall_art", "signs", "sconces", "rugs", "stands" } do
      for i, item in ipairs(BASE[list]) do same(item, plan[list][i], name .. list .. i) end
    end
    for _, list in ipairs { "portals", "surfaces" } do
      for _, item in ipairs(BASE[list]) do same(item, find(plan[list], item.id), name .. item.id) end
    end
    for _, list in ipairs { "places", "people", "stances" } do same(BASE[list], plan[list], name .. list) end
  end)
  local doors, both = Plan.new { slots = 26, doors = 1 }, Plan.new { slots = 60, doors = 8 }
  eq(find(both.rooms, "doors-0").x0, find(doors.rooms, "doors-0").x0)
  eq(find(both.rooms, "annex-0").x0, find(Plan.new { slots = 27, doors = 0 }.rooms, "annex-0").x0)
end)

test("hall plan: portals come in pairs, and nobody arrives in reach of the way back", function()
  each_size(function(plan, _, _, name)
    local stair_ends = {}
    for _, s in ipairs(plan.surfaces) do if s.stair then stair_ends[#stair_ends + 1] = s.x0 end end
    for _, p in ipairs(plan.portals) do
      local other, room = find(plan.portals, p.to), find(plan.rooms, p.room)
      eq(other.to, p.id, name .. p.id)
      ok(other.room ~= p.room and p.label ~= "" and (p.side == "left" or p.side == "right" or p.side == "back"), name .. p.id)
      ok(p.x - p.w / 2 >= room.x0 and p.x + p.w / 2 <= room.x1, name .. p.id .. " opening")
      local a = p.arrive
      ok(plan.surface_at(p.x, p.y) and plan.surface_at(a.x, a.y), name .. p.id)
      eq(plan.room_at(a.x, a.y), room)
      ok(math.abs(a.x - p.x) > p.w / 2, name .. p.id .. " stands in its opening")
      ok((a.x - p.x) * a.facing > 0, name .. p.id .. " faces back")
      for _, q in ipairs(plan.portals) do
        local d = q.room == p.room and Floor.reach(plan, a.x, a.y, q.x, q.y)
        ok(not d or d > 90 * U, name .. p.id .. " arrives at " .. q.id)
      end
    end
  end)
end)

test("hall plan: everyone and everything to go to is on a surface and can be walked to from the entrance", function()
  each_size(function(plan, slots, doors, name)
    local e = plan.places.entrance
    local function to(p, what)
      what = name .. what
      ok(plan.surface_at(p.x, p.y), what .. " is off the floor")
      ok(#Floor.path(plan, e.x, e.y, p.x, p.y) > 0, "no way to " .. what)
      ok(#Floor.path(plan, p.x, p.y, e.x, e.y) > 0, "no way back from " .. what)
    end
    for id, p in pairs(plan.places) do to(p, id) end
    for id, p in pairs(plan.people) do
      if p.walk then
        to(p.walk[1], id) to(p.walk[2], id)
        eq(plan.surface_at(p.walk[1].x, p.walk[1].y), plan.surface_at(p.walk[2].x, p.walk[2].y), id)
      else to(p, id) end
    end
    for _, s in ipairs(plan.stands) do to({ x = s.x, y = 0 }, s.id) end
    for _, p in ipairs(plan.portals) do to(p, p.id) to(p.arrive, p.id .. " arrival") end
    for i = 0, math.max(25, slots - 1) do to(plan.stances[i], "painting " .. i) end
    for n = 0, doors * 3 - 1 do
      local x, y = Doors.world(plan, { anchor = "door-" .. n, x = Doors.at("door-" .. n).x })
      to({ x = x, y = y }, "door-" .. n)
    end
  end)
end)

test("hall plan: draw order", function()
  local Z, last = Plan.Z, -math.huge
  for _, layer in ipairs { "floor", "rug", "wall", "wall_art", "art", "label", "prop", "stair", "upper", "rail", "lower" } do
    ok(Z[layer] > last, layer)
    last = Z[layer]
  end
  eq(Plan.z(0), Z.lower) eq(Plan.z(0.1), Z.upper)
  local plan = Plan.new { slots = 60, doors = 8 }
  for _, s in ipairs(plan.stands) do ok(s.z < Z.stair and (s.flat and s.z < Z.wall or s.z > Z.label), s.id) end
  ok(find(plan.stands, "help-cat").z < find(plan.stands, "help-center").z)
  ok(find(plan.stands, "gift-shop").z < find(plan.stands, "npc-ochre").z)
end)

test("hall plan: with no painting places at all the numbered ones are still known", function()
  ok(Plan.new { slots = 0, doors = 0 }.stances[25])
  eq(Mounts.columns(0), 0)
end)
