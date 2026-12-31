local Stub, Plan, Arrival, Overlays = require "test.map_card_stub", require "lua.hall_plan", require "lua.hall_arrival", require "lua.overlays"

local MAIN = { "foyer", "great", "cafe", "green", "gift", "pond", "fun", "balcony", "westbay", "blueeast", "party", "bluewest", "blue" }
local function opened(w, h, o, fn)
  o = o or {}
  local plan = Plan.new { slots = o.slots or 26, doors = o.doors or 0 }
  local at = Arrival.place(plan, o.at or "foyer")
  local session = { room = o.room or "hall", guest = function() return o.guest == true end }
  local view = { plan = plan, player = { x = at.x, y = at.y } }
  local s = Stub(w, h, session, view)
  s.run(function()
    s.load()
    s.env.on_message(s.self, "toolbar_map")
    fn(s, session, view, plan)
    if s.self.open then s.input("back") end
    ok(not Overlays.open.museum_map and #s.nodes == 0, "closed, it leaves nothing")
  end)
end
local function rect(s, what)
  local x, y, w, h = s.last("^TM_MAPCARD " .. what:gsub("%-", "%%-") .. " %-?%d"):match("([-%d.]+) ([-%d.]+) ([-%d.]+) ([-%d.]+)$")
  return tonumber(x), tonumber(y), tonumber(w), tonumber(h)
end

test("map card: a tap goes to each of the thirteen rooms, in the hall at once and from elsewhere by its door", function()
  for _, size in ipairs { { 320, 568 }, { 1280, 720 } } do
    for _, id in ipairs(MAIN) do
      opened(size[1], size[2], nil, function(s)
        local x, y, w, h = rect(s, "room " .. id)
        s.press(x + w / 2, y + h / 2)
        ok(not s.self.open, id)
        local p = s.posts[#s.posts]
        eq(p.url, "hall:/hall#hall"); eq(p.id, "map_room"); eq(p.message.room, id); eq(#s.entered, 0)
      end)
      opened(size[1], size[2], { room = "atelier" }, function(s, session)
        ok(not s.last("^TM_MAPCARD pin"), "no pin outside the hall")
        session.map_spot = { spot = "ochre", at = 99 }
        local x, y, w, h = rect(s, "room " .. id)
        s.press(x + w / 2, y + h / 2)
        eq(session.hall_room, id); eq(session.map_spot, nil); eq(s.entered[1], "hall")
      end)
    end
  end
end)

test("map card: a drag slides the longer map and never travels; six px is still a tap", function()
  opened(390, 844, { slots = 40 }, function(s)
    local x, y, w, h = rect(s, "room green")
    local was = s.self.x
    s.press(x + w / 2, y + h / 2, -60, 0)
    ok(s.self.open and #s.entered == 0, "still open"); near(s.self.x, was + 60, 1e-6)
    near(select(1, rect(s, "room green")), x - 60, 0.11)
    s.press(x - 60 + w / 2, y + h / 2, 0, 7)
    s.press(x - 60 + w / 2, y + h / 2, 7, 0)
    ok(s.self.open, "seven px is a drag, though this map does not slide that way")
    x = rect(s, "room green")
    s.press(x + w / 2, y + h / 2, 6, 0)
    ok(not s.self.open, "six px is a tap"); eq(s.posts[#s.posts].message.room, "green")
  end)
end)

test("map card: Tab goes through the close button, every room and the places; Enter and Space choose; Escape closes", function()
  local seen = {}
  for i = 1, #MAIN + 1 do
    opened(320, 568, nil, function(s)
      for _ = 1, i do s.input("tab") end
      eq(s.input(i % 2 == 0 and "enter" or "space"), true)
      ok(not s.self.open)
      eq(s.input("jump"), true, "the same Space does not jump in the hall")
      s.env.update(s.self, 1 / 60)
      eq(s.input("jump"), false)
      local p = s.posts[#s.posts]
      if i == 1 then eq(p.id, "acquire_input_focus", "the first stop is the close button") else seen[p.message.room] = true end
    end)
  end
  for _, id in ipairs(MAIN) do ok(seen[id], id) end
  opened(390, 844, { slots = 66, doors = 8 }, function(s)
    for _ = 1, #s.self.stops do
      s.input("tab")
      local stop = s.self.stops[s.self.focus]
      local t = s.self.card.map.by_id[stop.id]
      if t then ok(t.x >= s.self.x - 1e-6 and t.x + t.w <= s.self.x + s.self.card.window.w + 1e-6, stop.id .. " slides into view") end
    end
    s.input("back"); ok(not s.self.open)
  end)
end)

test("map card: the other places keep their ways in, and a guest's room its lock", function()
  local function go(place, o, check)
    opened(1280, 720, o, function(s, session)
      local x, y, w, h = rect(s, "place " .. place)
      s.press(x + w / 2, y + h / 2)
      check(s, session, s.posts[#s.posts])
    end)
  end
  go("atelier", nil, function(s) eq(s.entered[1], "atelier") end)
  go("lily-pond", nil, function(s) eq(s.entered[1], "pond") end)
  go("personal", nil, function(s, _, p) eq(p.id, "go_home"); ok(not s.self.open) end)
  go("personal", { guest = true }, function(s, _, p) eq(p.id, "play"); ok(s.self.open); ok(s.self.where.text:find("Sign in")) end)
  go("ochre", nil, function(s, session) eq(session.map_spot.spot, "ochre"); eq(#s.entered, 0); ok(not s.self.open) end)
  go("odyssey", { room = "pond" }, function(s, session) eq(session.map_spot.spot, "odyssey"); eq(s.entered[1], "hall") end)
end)

test("map card: the pin and the line follow the visitor; walls do nothing, the scrim and the X close it", function()
  opened(1280, 720, nil, function(s, _, view, plan)
    eq(s.self.where.text, "You are in the Foyer, ground floor.")
    local stair = plan.stairs[1]
    view.player.x, view.player.y = stair.x, plan.stairs[1].top_y * 0.4
    s.env.update(s.self, 1 / 60)
    eq(s.self.where.text, "You are in the Great hall, ground floor."); ok(s.last("^TM_MAPCARD pin"):find("pin great"))
    view.player.x, view.player.y = stair.top_x, stair.top_y
    s.env.update(s.self, 1 / 60)
    eq(s.self.where.text, "You are in the Great hall balcony, upstairs."); ok(s.last("^TM_MAPCARD pin"):find("pin balcony"))
    local c = s.self.card
    s.press(c.x + c.w / 2, c.y + 20); ok(s.self.open, "the heading is not a button")
    s.press(2, 2); ok(not s.self.open, "the scrim")
    s.env.on_message(s.self, "toolbar_map")
    local x, y, w, h = rect(s, "close")
    s.press(x + w / 2, y + h / 2); ok(not s.self.open, "the X")
  end)
end)

test("map card: new galleries arriving while it is open are drawn", function()
  opened(390, 844, nil, function(s, _, view)
    ok(not s.last("room annex%-0"))
    view.plan = Plan.new { slots = 27, doors = 0 }
    s.env.update(s.self, 1 / 60)
    ok(s.last("room annex%-0"))
  end)
end)

test("map card: only drawn doors follow the rooms in Tab order", function()
  opened(390, 844, nil, function(s)
    eq(#s.self.stops, #MAIN + 1)
    ok(not s.last("^TM_MAPCARD place"))
  end)
  opened(1280, 720, { slots = 66, doors = 8 }, function(s)
    for _ = 1, #s.self.card.map.tiles + 1 do s.input("tab") end
    for _, id in ipairs { "personal", "atelier", "odyssey", "lily-pond", "ochre" } do
      s.input("tab")
      local d = s.self.stops[s.self.focus]
      eq(d.id, id)
      ok(d.ring.on)
      ok(d.x >= s.self.x and d.x + d.w <= s.self.x + s.self.card.window.w)
    end
    s.input("enter")
    ok(s.last("^TM_MAPCARD travel ochre"))
  end)
end)

test("map card: hover and press highlight the door's room, dragging a door never travels", function()
  opened(1280, 720, nil, function(s)
    local x, y, w, h = rect(s, "place lily-pond")
    local a = { screen_x = x + w / 2, screen_y = 720 - y - h / 2 }
    local fill = s.self.view.fills.pond
    local before = fill.color.x
    local odyssey, pond = unpack(s.self.card.map.by_id.pond.doors)
    ok(not pond.ring.on and not odyssey.ring.on)
    local ox, oy, ow, oh = rect(s, "place odyssey")
    s.input(nil, { screen_x = ox + ow / 2, screen_y = 720 - oy - oh / 2 })
    ok(odyssey.ring.on and not pond.ring.on)
    s.input(nil, a)
    ok(pond.ring.on and not odyssey.ring.on)
    ok(fill.color.x > before)
    a.pressed = true
    s.input("press", a)
    eq(require("lua.cursor").current(), "pointer")
    ok(fill.color.x > before)
    s.input("press", { released = true, screen_x = a.screen_x + 10, screen_y = a.screen_y })
    ok(s.self.open and not s.last("^TM_MAPCARD travel"))
  end)
end)

test("map card: the four hall doors share a height and keep their artwork proportions", function()
  opened(1280, 720, nil, function(s)
    local aspects = {
      ["member-door"] = 515 / 813, ["gallery-door"] = 716 / 1024,
      ["odyssey-door"] = 501 / 640, ["pond-forest-door"] = 490 / 640,
    }
    local height
    for _, n in ipairs(s.nodes) do
      local aspect = aspects[n.anim]
      if aspect then
        height = height or n.size.y
        eq(n.size.y, height)
        eq(n.size.x, height * aspect)
        aspects[n.anim] = nil
      end
    end
    ok(next(aspects) == nil, "missing door artwork")
  end)
end)
