-- lua/advent.lua, lua/advent_store.lua and lua/advent_layout.lua: the Advent Hunt's rules, saves and screens.
local A = require "lua.advent"
local Store = require "lua.advent_store"
local Layout = require "lua.advent_layout"
local Plan = require "lua.hall_plan"
local Floor = require "lua.hall_floor"
local Scene = require "lua.hall_scene"
local Doors = require "lua.hall_doors"

local function doc(started, found, hung) return { started = started, found = found or {}, hung = hung or {} } end
local function at(x, y, t) return { v = x and { x = x, y = y } or false, at = t } end

test("advent: every treat hides in exactly one room", function()
  local seen, n = {}, 0
  for room, spots in pairs(A.SPOTS) do
    for _, s in ipairs(spots) do
      ok(A.ITEMS[s.day], room .. " has a real treat")
      ok(not seen[s.day], "treat " .. s.day .. " hides once")
      seen[s.day], n = true, n + 1
    end
  end
  eq(n, A.COUNT)
  eq(#A.ITEMS, A.COUNT)
end)

test("advent: nothing hides until the member starts, then all of a room's treats do", function()
  eq(#A.active(nil, "pond"), 0, "no doc")
  eq(#A.active(A.empty(), "pond"), 0, "not started")
  local d = A.start(A.empty(), 5)
  eq(d.started, 5)
  eq(A.start(d, 9), nil, "it starts once")
  eq(#A.active(d, "pond"), #A.SPOTS.pond)
  eq(#A.active(A.find(d, A.SPOTS.pond[1].day), "pond"), #A.SPOTS.pond - 1, "a found one is gone")
  eq(A.find(A.empty(), 1), nil, "nothing is found before the start")
end)

test("advent: the hall's ten treats wait for its plan, and stay where they are when it grows", function()
  local d = A.start(A.empty(), 5)
  eq(#A.active(d, "hall"), 0)
  local small, grown = A.active(d, "hall", Plan.new { slots = 26, doors = 0 }), A.active(d, "hall", Plan.new { slots = 66, doors = 8 })
  eq(#small, 10); eq(#grown, 10)
  local days = {}
  for i, it in ipairs(small) do
    days[i] = it.day
    eq(grown[i].day, it.day); eq(grown[i].x, it.x); eq(grown[i].y, it.y); eq(grown[i].z, it.z)
  end
  table.sort(days)
  eq(table.concat(days, " "), "1 3 7 11 13 15 16 17 19 20")
end)

test("advent: every hall treat stands on the floor in view, near where a visitor can walk, and takes no other tap", function()
  local plan = Plan.new { slots = 26, doors = 0 }
  local placed = Doors.place({ { id = "atelier", to = "atelier", x = 0, style = "gallery" }, { id = "hall-pond-1", to = "pond", x = 1, style = "forest" } })
  local scene = Scene.build { plan = plan, slots = {}, total = 26, doors = placed }
  local start, rooms, count = plan.places.entrance, {}, 0
  for _, it in ipairs(A.active(A.start(A.empty(), 5), "hall", plan)) do
    local name = "treat " .. it.day
    local room = plan.room_at(it.x, it.y)
    ok(room and it.x - it.w / 2 > room.x0 and it.x + it.w / 2 < room.x1, name .. " is clear of the side walls")
    ok(math.abs(it.y - it.h / 2 - it.at.y) < 26 * Plan.U, name .. " stands on what the visitor walks on")
    if not rooms[room.id] then rooms[room.id], count = true, count + 1 end
    ok(plan.surface_at(it.at.x, it.at.y), name .. " is on a surface"); near(it.at.x, it.x)
    ok(#Floor.path(plan, start.x, start.y, it.at.x, it.at.y) > 0, name .. " can be walked to")
    ok(A.in_reach(plan, it, it.at.x, it.at.y), name .. " can be taken there")
    local tap = A.MIN_TAP / (390 / (1000 * Plan.U)) / 2 -- a sideways phone, where the 44 px box is widest
    for _, o in ipairs(scene.items) do
      if o.z > it.z then
        local w = math.min(it.x + it.w / 2, o.x + o.w / 2) - math.max(it.x - it.w / 2, o.x - o.w / 2)
        local h = math.min(it.y + it.h / 2, o.y + o.h / 2) - math.max(it.y - it.h / 2, o.y - o.h / 2)
        ok(w <= 0 or h <= 0 or w * h <= 0.25 * it.w * it.h, name .. " shows past " .. o.key)
      end
      ok(not o.interactive or math.abs(o.x - it.x) > tap or math.abs(o.y - it.y) > tap, name .. " leaves " .. o.key .. " its tap")
    end
  end
  ok(count >= 8, "spread through the building")
end)

test("advent: a treat on the deck is not taken from the floor right below it, nor one from another room", function()
  local plan = Plan.new { slots = 26, doors = 0 }
  local deck, other = plan.stances[7], plan.places.green
  local treat = { at = { x = deck.x, y = deck.y } }
  ok(Floor.contains(plan, deck.x, 0), "there is floor below")
  ok(not A.in_reach(plan, treat, deck.x, 0)); ok(not A.in_reach(plan, treat, other.x, other.y))
  ok(A.in_reach(plan, treat, deck.x - 100 * Plan.U, deck.y))
end)

test("advent: a small treat still has a 44 px tap box", function()
  local treat = { { day = 1, hit = { x = 0, y = 0, w = 0.1, h = 0.1 } } }
  ok(A.pick(treat, 0.2, 0, 100), "0.22 units each way at 100 px a unit")
  eq(A.pick(treat, 0.3, 0, 100), nil)
end)

test("advent: hanging, moving and taking down", function()
  local d = A.find(A.start(A.empty(), 5), 3)
  eq(A.state(d, 3), "ready")
  eq(A.hang(d, 4, 1, 1, 10), nil, "not found yet")
  local up = A.hang(d, 3, 400.4, 1200, 10)
  eq(A.place(up, 3).x, 400); eq(A.place(up, 3).y, 1000)
  eq(A.state(up, 3), "hung")
  local moved = A.hang(up, 3, 1, 2, 4)
  eq(moved.hung["3"].at, 11, "a slow clock still counts as later")
  local down = A.take_down(moved, 3, 50)
  eq(A.state(down, 3), "ready")
  eq(A.take_down(down, 3, 60), nil)
  eq(A.state(d, 3), "ready", "the old doc is untouched")
end)

test("advent: two devices merge the same way round either way", function()
  local a = doc(9, { 1, 3 }, { ["1"] = at(5, 5, 10), ["3"] = at(1, 1, 7) })
  local b = doc(4, { 1, 2 }, { ["1"] = at(nil, nil, 11), ["3"] = at(2, 1, 7) })
  local ab, ba = A.merge_slot(a, b), A.merge_slot(b, a)
  eq(A.encode_slot(ab), A.encode_slot(ba))
  eq(A.encode_slot(ab), '{"started":4,"found":[1,2,3],"hung":{"1":{"v":null,"at":11},"3":{"v":{"x":2,"y":1},"at":7}}}')
  eq(A.merge_slot(A.empty(), a).started, 9)
  eq(A.encode_slot(A.empty()), '{"started":0,"found":[],"hung":{}}')
  eq(A.encode_slot(doc(1766400000000)), '{"started":1766400000000,"found":[],"hung":{}}', "a time in ms is written whole")
end)

test("advent: a bad doc is refused", function()
  for i, raw in ipairs({ {}, doc(-1), doc(1, { 0 }), doc(1, { 23 }), doc(1, { 2, 2 }), doc(1, {}, { x = at(1, 1, 1) }),
    doc(1, {}, { ["1"] = at(1, 1001, 1) }), doc(1, {}, { ["1"] = { v = { x = 1, y = 1 } } }), doc(1, {}, { ["1"] = { v = "a", at = 1 } }) }) do
    eq(A.parse_slot(raw), nil, "case " .. i)
  end
  ok(A.parse_slot(doc(1, { 1 }, { ["1"] = { at = 3 } })), "a missing v is JSON's null")
end)

test("advent: a drop lands on the tree, slides in from beside it, or misses", function()
  local x, y = A.land(500, 450)
  eq(x, 500); eq(y, 450)
  x = A.land(150, 450)
  ok(x and x > 180, "just beside the branches it slides onto them")
  eq(A.land(-50, 100), nil, "the wall is a miss")
  for day, it in ipairs(A.ITEMS) do ok(A.land(it.x, it.y), "treat " .. day .. "'s own spot is on the tree") end
end)

test("advent: the words follow the tree", function()
  local d = A.start(A.empty(), 5)
  eq(A.tip(d), "Wally says: 22 treats are still hiding. Go and look!")
  d = A.find(d, 14)
  eq(A.tip(d), "Wally says: Put your treat on the tree!")
  eq(A.found_line(14), "You found Santa! Hang it on your tree.")
  eq(A.found_line(1), "You found the snowman! Hang it on your tree.")
  eq(A.pill(A.hang(d, 14, 1, 1, 6)), "My tree · 1 treat")
  for day = 1, 22 do d = A.hang(A.find(d, day) or d, day, 1, 1, 6) end
  ok(A.complete(d))
  eq(A.tip(d), "Wally says: Your tree is beautiful!")
end)

local function store()
  local s = { sent = {}, clock = 100 }
  s.store = Store.new({ now = function() return s.clock end, on_change = function() end,
    request = function(method, path, body, done) s.sent[#s.sent + 1] = { method = method, path = path, body = body, done = done } end })
  return s, s.store
end

test("advent store: a guest has no doc and changes nothing", function()
  local s, st = store()
  st:set_member(nil)
  eq(st.state, "guest"); eq(st:apply("start"), false); eq(#s.sent, 0)
end)

test("advent store: a failed save goes again by itself, with what came after it", function()
  local s, st = store()
  st:set_member("m")
  eq(st:apply("start"), false, "not before the slot is read")
  s.sent[1].done(200, { slots = {} })
  ok(st:apply("start"))
  ok(st:apply("find", 7))
  eq(#s.sent, 2, "one save at a time")
  s.sent[2].done(503)
  st:update(Store.RETRY - 1); eq(#s.sent, 2)
  st:update(2); eq(#s.sent, 3)
  ok(s.sent[3].body:find('"found":[7]', 1, true))
  s.sent[3].done(200, { doc = doc(50, { 2, 7 }) })
  eq(#st.doc.found, 2, "another device's find joins in")
  eq(st.doc.started, 50)
end)

test("advent store: a change made during a save is sent after it and never undone", function()
  local s, st = store()
  st:set_member("m")
  s.sent[1].done(200, { slots = { advent = { doc = doc(1, { 1 }) } } })
  st:apply("hang", 1, 10, 10)
  s.clock = 200
  st:apply("hang", 1, 20, 20)
  s.sent[2].done(200, { doc = doc(1, { 1 }, { ["1"] = at(10, 10, 100) }) })
  eq(A.place(st.doc, 1).x, 20)
  eq(#s.sent, 3)
end)

test("advent store: an answer for the last member is dropped, and a failed read can go again", function()
  local s, st = store()
  st:set_member("a"); st:set_member("b")
  s.sent[1].done(200, { slots = { advent = { doc = doc(1, { 1 }) } } })
  eq(st.doc, nil)
  s.sent[2].done(500)
  eq(st.state, "failed"); eq(st:apply("start"), false)
  st:update(Store.RETRY + 1)
  s.sent[3].done(200, { slots = {} })
  eq(st.state, "ready")
end)

test("advent store: naming the same member again resends what the client dropped", function()
  local s, st = store()
  st:set_member("m"); st:set_member("m")
  eq(#s.sent, 2, "the read goes again")
  s.sent[2].done(200, { slots = {} })
  st:apply("start"); st:apply("find", 2)
  eq(#s.sent, 3)
  st:set_member("m")
  eq(#s.sent, 4, "so does the save")
  ok(s.sent[4].body:find('"found":[2]', 1, true))
end)

test("advent store: a doc this build cannot read is left alone", function()
  local s, st = store()
  st:set_member("m")
  s.sent[1].done(200, { slots = { advent = { doc = { started = "later" } } } })
  eq(st.state, "failed"); st:update(500); eq(#s.sent, 1)
end)

test("advent layout: everything is inside the window at every size", function()
  for _, size in ipairs({ { 375, 553 }, { 375, 667 }, { 390, 844 }, { 430, 932 }, { 820, 1180 }, { 1298, 600 }, { 1024, 768 }, { 1366, 768 }, { 3440, 1440 } }) do
    for _, view in ipairs({ "ask", "decorate", "full" }) do
      local L = Layout.build(view, size[1], size[2], { top = 10, bottom = 20 })
      local F = L.frame
      local boxes = { L.panel, L.pill, L.note, L.tree, L.done, L.move, L.card, L.yes, L.no, L.tip, L.badge }
      for i = 1, 11 do
        local r = boxes[i]
        if r then
          local where = ("%s %dx%d box %d"):format(view, size[1], size[2], i)
          ok(F.ox + r.x * F.k >= -0.5 and F.ox + (r.x + r.w) * F.k <= size[1] + 0.5, where .. " across")
          ok(F.oy + r.y * F.k >= 9.5 and F.oy + (r.y + r.h) * F.k <= size[2] - 19.5, where .. " down")
        end
      end
      for _, t in ipairs(L.tiles or {}) do
        ok(t.x >= L.panel.x and t.x + t.w <= L.panel.x + L.panel.w and t.y + t.h <= L.tip.y, "tiles stay in the panel")
      end
    end
  end
end)

test("advent room tree: owned from START, drawn with its hung treats", function()
  local Room = require "lua.room"
  local Decorate = require "lua.decorate"
  eq(A.owns_tree(nil), false); eq(A.owns_tree(A.empty()), false)
  local d = A.start(A.empty(), 5)
  ok(A.owns_tree(d))
  d = A.hang(A.find(d, 3), 3, 500, 0, 6)
  d = A.hang(A.find(d, 7), 7, 0, 1000, 7)
  local p = { id = "tree", kind = "prop", ref = A.TREE, zone = "floor", x = 6, d = 0.3 }
  local it = Room.items({ p }, 12, A.hung_list(d))[1]
  eq(it.image, "prop-advent-tree")
  eq(#it.treats, 2)
  ok(math.abs(it.treats[1].dx) < 1e-9 and math.abs(it.treats[1].dy - it.h / 2) < 1e-9, "top middle")
  ok(math.abs(it.treats[2].dx + it.w / 2) < 1e-9 and math.abs(it.treats[2].dy + it.h / 2) < 1e-9, "bottom left")
  eq(math.max(it.treats[1].w, it.treats[1].h), it.h * A.TREAT)
  p.flip = true
  ok(Room.items({ p }, 12, A.hung_list(d))[1].treats[2].dx > 0, "mirrored with the tree")
  eq(#Room.items({ p }, 12)[1].treats, 0, "bare without a hunt")
  local items = Room.items({ p }, 12)
  local t = items[1]
  eq(Room.tree_at(items, t.x, t.y), t, "a tap on the tree")
  eq(Room.tree_at(items, t.x, t.y - t.h * 0.45), t, "on its carpet")
  eq(Room.tree_at(items, t.x - t.w * 0.45, t.y + t.h * 0.45), nil, "not the clear corner beside the star")
  eq(Room.tree_at(items, t.x + t.w * 0.7, t.y), nil); eq(Room.tree_at(items, t.x, t.y + t.h * 0.6), nil)
  eq(Room.tree_at({}, 0, 0), nil)
  eq(Decorate.propLabel(A.TREE), "My Christmas tree")
  ok(math.abs(Room.SPEC.aspect[A.TREE] - A.BOX.w / A.BOX.h) < 0.005, "the picture is the hunt's box")
end)

test("advent store: the room tree is offered once the server has the start", function()
  local s, st = store()
  st:set_member("m")
  s.sent[1].done(200, { slots = {} })
  eq(st.tree, false)
  st:apply("start")
  eq(st.tree, false, "not while the save is on its way")
  s.sent[2].done(200, { doc = st.doc })
  eq(st.tree, true)
  st:set_member("n")
  eq(st.tree, false)
  s.sent[3].done(200, { slots = { advent = { version = 1, doc = { started = 5, found = {}, hung = {} } } } })
  eq(st.tree, true, "read from the server")
end)
