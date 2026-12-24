local Raster = require "lua.paint_raster"
local State = require "lua.paint_state"

test("easel raster clips dirty bounds and carries big brushes over multiple frames", function()
  local calls = 0
  local raster = Raster.new(160, 120, function(x, y, _, alpha)
    ok(x >= 0 and x < 160 and y >= 0 and y < 120)
    ok(alpha > 0 and alpha <= 1)
    calls = calls + 1
  end)
  raster:push({ points = { {0, 0}, {159, 119}, {0, 119} }, width = 24, rgb = {0, 0, 0}, finished = true })
  local frames = 0
  while raster.head <= raster.tail do
    local x, y, w, h = raster:step()
    if x then ok(x + w <= 160 and y + h <= 120) end
    frames = frames + 1
    ok(frames < 20)
  end
  ok(frames > 1)
  ok(calls > 1000)
end)

test("easel outbox replays an acknowledged batch once after a lost response", function()
  local saved, sent = {}, {}
  local pots = { { recipe = {{0, 1}} } }
  local deps = {
    load = function() return saved end,
    save = function(value) saved = value end,
    redraw = function() end,
    request = function(method, path, body, done)
      sent[#sent + 1] = { method = method, path = path, body = body, done = done }
    end,
  }
  local function open()
    local state = State.new(deps)
    state:set_member("member")
    state.pots = pots
    state:resume("canvas")
    return state
  end
  local state = open()
  local painting = { canvasId = "postcard2", status = "active", undoFloor = 0 }
  sent[1].done(200, { painting = painting, batches = {} })
  ok(state:add({ well = 0, brush = 0, t = 0, points = { {8, 9} } }))
  ok(state:available(0), "the well still has its recipe; strokes cost nothing")
  state:flush()
  eq(#sent, 2)
  local batch = sent[2].body
  sent[2].done(0)
  local reopened = open()
  sent[3].done(200, { painting = painting, batches = { { seq = 0, data = batch.data, recipes = { ["0"] = {{0, 1}} } } } })
  eq(#reopened.entries, 1)
  eq(#reopened.pending, 0)
  eq(reopened.seq, 1)
end)

local function open_state(tubes)
  local sent = {}
  local state = State.new({ load = function() return {} end, save = function() end, redraw = function() end,
    request = function(method, path, body, done) sent[#sent + 1] = { method = method, path = path, body = body, done = done } end })
  state:set_member("member")
  state.pots = { { recipe = { { 0, 1 }, { 4, 2 } } } }
  state.view = { tubes = tubes }
  state:resume("canvas")
  sent[1].done(200, { painting = { canvasId = "postcard2", status = "active", undoFloor = 0 }, batches = {} })
  return state, sent
end

test("easel draws without any ink limit while every pigment has paintings left", function()
  local state = open_state({ [0] = 1, [4] = 1 })
  for i = 1, 200 do
    ok(state:add({ well = 0, brush = 3, t = 0, points = { {0, 0}, {159, 119}, {0, 119}, {159, 0} } }), "stroke " .. i)
  end
end)

test("easel refuses a stroke only for an empty well or a pigment with 0 uses", function()
  local state = open_state({ [0] = 3, ["4"] = 0 })
  local recipe, missing = state:available(0)
  ok(recipe)
  eq(#missing, 1); eq(missing[1], 4)
  eq(state:add({ well = 0, brush = 0, t = 0, points = { {8, 9} } }), nil)
  local none, nothing = state:available(5)
  eq(none, nil); eq(#nothing, 0)
  eq(state:add({ well = 5, brush = 0, t = 0, points = { {8, 9} } }), nil)
  state.view.tubes = { [0] = 3, [4] = 2 }
  ok(state:add({ well = 0, brush = 0, t = 0, points = { {8, 9} } }))
end)

test("sign refused with no_paint keeps the painting active and keeps the colours to show", function()
  local state, sent = open_state({ [0] = 1, [4] = 1 })
  local result
  state:finish("sign", { title = "t" }, function(ok_, r) result = { ok_, r } end)
  eq(sent[2].path, "/api/paint/paintings/canvas/sign")
  sent[2].done(409, { error = "no_paint", pigments = { 4 } })
  eq(result[1], false)
  eq(state.id, "canvas")
  eq(state.notice, "no_paint")
  eq(#state.notice_pigments, 1); eq(state.notice_pigments[1], 4)
  eq(sent[3].path, "/api/paint") -- tubes are refreshed
end)

-- My Studio (main/paint/easel.gui_script + main/paint/my_studio.lua) played off-engine with a stand-in gui.
local function studio_harness(W, H, view, o)
  o = o or {}
  local V = {}
  V.__index = V
  local function vec(x, y, z, w) return setmetatable({ x = x or 0, y = y or 0, z = z or 0, w = w or 0 }, V) end
  V.__unm = function(v) return vec(-v.x, -v.y, -v.z) end
  local h = { texts = {}, posts = {}, created = {}, resumed = {} }
  local function node(text) return { text = text, children = {} } end
  local gui = setmetatable({
    PIVOT_N = 1, PIVOT_NW = 2,
    new_box_node = function() return node() end,
    new_pie_node = function() return node() end,
    new_text_node = function(_, s) local n = node(s); h.texts[#h.texts + 1] = s; return n end,
    get_font_resource = function() return 0 end,
    get_position = function() return vec() end,
  }, { __index = function() return function() end end })
  local stubs = { "main.account", "main.session", "main.site", "lua.net", "lua.screen", "lua.overlays", "lua.paint_strokes",
    "lua.paint_mix", "lua.demo_paint", "main.paint.canvas", "main.paint.thumbs", "main.paint.my_studio" }
  local saved = {}
  for _, n in ipairs(stubs) do saved[n] = package.loaded[n] end
  package.loaded["main.account"] = { version = 1 }
  local session = o.session or {}
  package.loaded["main.session"] = session
  package.loaded["main.site"] = {}
  package.loaded["lua.net"] = {}
  package.loaded["lua.screen"] = { ui_live = function() return { css_w = W, css_h = H, css = 1, left = 0, top = H, safe = {} } end, press = function() end,
    safe_units = function() return 0 end, boosted = function(s) return s end }
  package.loaded["lua.overlays"] = { set = function() end }
  package.loaded["lua.paint_strokes"] = {}
  package.loaded["lua.paint_mix"] = {}
  package.loaded["lua.demo_paint"] = {}
  package.loaded["main.paint.canvas"] = {}
  package.loaded["main.paint.thumbs"] = {}
  package.loaded["main.paint.ui"], package.loaded["main.paint.my_studio"] = nil, nil
  local env = setmetatable({}, { __index = _G })
  env.gui, env.html5 = gui, nil
  env.vmath = { vector3 = vec, vector4 = vec }
  env.msg = { post = function(to, id, m) h.posts[#h.posts + 1] = { to = to, id = id, m = m } end,
    url = function(_, path, part) return path .. "#" .. part end }
  env.hash = function(s) return s end
  h.saved = o.saved or {}
  env.sys = { get_save_file = function() return "x" end, load = function() return h.saved end, save = function(_, d) h.saved = d end }
  env.resource = { get_text_metrics = function(_, s, opts)
    local lines = opts and math.ceil(#s * 16 / opts.width) or 1
    return { width = #s * 16, height = 40 * lines }
  end }
  env.socket = { gettime = function() return 0 end }
  local chunk = assert(loadfile("main/paint/easel.gui_script"))
  setfenv(chunk, env)
  local keep_g = { gui = _G.gui, vmath = _G.vmath, resource = _G.resource, hash = _G.hash }
  _G.gui, _G.vmath, _G.resource, _G.hash = gui, env.vmath, env.resource, env.hash
  chunk()
  _G.gui, _G.vmath, _G.resource, _G.hash = keep_g.gui, keep_g.vmath, keep_g.resource, keep_g.hash
  package.loaded["main.paint.ui"], package.loaded["lua.paint_tools"] = nil, nil
  for _, n in ipairs(stubs) do package.loaded[n] = saved[n] end
  local state = { view = view, update = function() end, set_member = function() end, notice = nil,
    resume = function(_, id) h.resumed[#h.resumed + 1] = id end,
    create = function(_, size) h.created[#h.created + 1] = size end,
    open = function(_, done) done(true) end, load = function(_, done) h.loads = (h.loads or 0) + 1; done(true) end, flush = function() end,
    request = function(_, method, path, body, done) h.posts[#h.posts + 1] = { method = method, path = path, body = body, done = done } end }
  local function pictures(asked)
    return { asked = asked, update = function() end, clear = function() end,
      texture = function(t, id, _, finished) t.asked[id] = finished and "finished" or "strokes" end }
  end
  local self = { state = state, root = node(), background = node(), clip = node(), wall_hint = node(), wall_label = node(),
    account = 1, buttons = {}, net = { set_member = function() end, update = function() end }, thumbs = pictures({}), big = pictures({}), studio = { scroll = 0 } }
  h.self, h.env, h.state = self, env, state
  -- The drawing helpers are modules of their own and look the engine up globally.
  function h.run(fn, ...)
    local keep = { gui = _G.gui, vmath = _G.vmath, resource = _G.resource, hash = _G.hash, socket = _G.socket }
    _G.gui, _G.vmath, _G.resource, _G.hash, _G.socket = gui, env.vmath, env.resource, env.hash, env.socket
    local good, err = pcall(fn, ...)
    _G.gui, _G.vmath, _G.resource, _G.hash, _G.socket = keep.gui, keep.vmath, keep.resource, keep.hash, keep.socket
    if not good then error(err, 0) end
  end
  function h.redraw()
    h.texts, self.dirty = {}, true
    h.run(env.update, self, 0)
    return table.concat(h.texts, "|")
  end
  function h.send(id, message, sender) h.run(env.on_message, self, id, message or {}, sender) end
  function h.last(id)
    for n = #h.posts, 1, -1 do if h.posts[n].id == id or h.posts[n].path == id then return h.posts[n] end end
  end
  h.send("open", o.open or { memberId = "m" }, "room")
  h.redraw()
  function h.tap(label)
    for _, b in ipairs(self.buttons) do
      if b.label == label and b.action then h.run(b.action); h.redraw(); return b end
    end
  end
  function h.labels()
    local out = {}
    for _, b in ipairs(self.buttons) do out[#out + 1] = b.label or "?" end
    return out
  end
  return h
end

local function studio_view(o)
  local view = { canvases = { gallery2 = 1 }, active = { { id = "a1", canvasId = "gallery2" } },
    hung = { { id = "h1", title = "Sunny Pot", signedAt = "2026-12-02" } },
    portfolio = { { id = "p1", title = "Golden Field", signedAt = "2026-12-03" }, { id = "p2", signedAt = "2026-12-01" } } }
  for k, v in pairs(o or {}) do view[k] = v end
  return view
end

test("my studio shows one easel, the paintings in progress and the finished ones", function()
  for _, size in ipairs({ { 390, 844 }, { 844, 390 }, { 1366, 768 } }) do
    local h = studio_harness(size[1], size[2], studio_view())
    local shown = h.redraw()
    for _, word in ipairs({ "My Studio", "New painting", "You have 1 blank canvas", "Start", "In progress", "Finished", "3 / 24", "Golden Field" }) do
      ok(shown:find(word, 1, true), word)
    end
    for _, gone in ipairs({ "Easel 1", "Portfolio", "Previous", "Next", "easels", "Ochre" }) do ok(not shown:find(gone, 1, true), gone) end
    for _, b in ipairs(h.self.buttons) do ok(b.still or b.h >= 44 and b.w >= 44, b.label) end
  end
  local h = studio_harness(390, 844, studio_view({ active = {} }))
  local shown = h.redraw()
  ok(not shown:find("In progress", 1, true)); ok(not shown:find("lands here", 1, true))
  h = studio_harness(390, 844, studio_view({ hung = {}, canvases = { gallery2 = 1, postcard2 = 2 } }))
  shown = h.redraw()
  ok(shown:find("Finish a painting and it lands here!", 1, true)); ok(shown:find("You have 3 blank canvases", 1, true))
end)

test("my studio: Start uses a blank canvas and a painting in progress is picked up again", function()
  local h = studio_harness(390, 844, studio_view())
  ok(h.tap("Start")); eq(h.created[1], "gallery2")
  ok(h.redraw():find("Opening", 1, true)); eq(#h.created, 1)
  h = studio_harness(390, 844, studio_view())
  ok(h.tap("My painting")); eq(h.resumed[1], "a1")
end)

test("my studio: a press survives a picture arriving under the finger", function()
  local h = studio_harness(390, 844, studio_view())
  for _, b in ipairs(h.self.buttons) do if b.label == "Start" then h.self.pressed = b end end
  h.redraw()
  eq(h.self.pressed.label, "Start")
  h.self.studio.sheet, h.self.studio.pick = "finished", "p1"
  h.redraw(); eq(h.self.pressed, nil, "another page's buttons are not it")
end)

test("my studio: a canvas is bought right there, never more than the stamps cover", function()
  local session = { wallet = { is_member = true, balance = 45 } }
  local h = studio_harness(390, 844, studio_view({ canvases = {} }), { session = session })
  ok(h.redraw():find("You need a blank canvas to paint on", 1, true))
  ok(h.tap("Get a canvas"))
  h.last("/api/wallet").done({ balance = 45 }, 200)
  ok(h.tap("One more canvas")); ok(not h.tap("One more canvas"), "45 stamps buy two")
  ok(h.tap("Buy for 40"))
  local order = h.last("/api/paint/buy-basket")
  eq(order.body.items[1].item, "canvas:gallery2"); eq(order.body.items[1].qty, 2)
  h.tap("Buying…"); h.tap("Close")
  eq(h.last("/api/paint/buy-basket"), order); eq(h.self.studio.sheet, "buy", "it stays until the answer")
  order.done({ canvases = { gallery2 = 2 }, balance = 5 }, 200)
  ok(h.redraw():find("You have 2 blank canvases", 1, true)); eq(h.self.studio.sheet, nil)
  eq(h.last("refresh").to, "bootstrap:/economy#economy")
  -- A lost answer counts the canvases and stamps again before a second try.
  h = studio_harness(844, 390, studio_view({ canvases = {} }), { session = session })
  h.tap("Get a canvas"); h.tap("Buy for 20")
  local loads = h.loads or 0
  h.last("/api/paint/buy-basket").done({}, 0)
  eq(h.loads, loads + 1); eq(h.posts[#h.posts].path, "/api/wallet"); ok(h.redraw():find("Try again!", 1, true))
end)

test("my studio: too few stamps says how many more and sells nothing", function()
  local h = studio_harness(390, 844, studio_view({ canvases = {} }), { session = { wallet = { is_member = true, balance = 8 } } })
  h.tap("Get a canvas")
  local shown = h.redraw()
  ok(shown:find("You need 12 more stamps for a canvas.", 1, true))
  ok(not h.tap("Buy for 20")); ok(not h.tap("One more canvas"))
end)

test("my studio: a finished painting can be hung, found, taken down or sold", function()
  local h = studio_harness(390, 844, studio_view())
  ok(h.tap("Golden Field")); eq(h.self.big.asked.p1, "finished")
  ok(not h.tap("Take it down"), "it is not up")
  ok(h.tap("Hang in my room"))
  eq(h.last("paint_wall").to, "room"); eq(h.self.open, false)
  eq(h.last("paint_wall").m.id, "p1"); eq(h.last("paint_wall").m.finished, true)
  h.send("wall_chosen", { x = 4, y = 2 })
  local hang = h.last("/api/paint/paintings/p1/hang")
  eq(hang.body.x, 4)
  h.run(hang.done, { error = "wall_busy" }, 409)
  h.send("wall_chosen", { x = 6, y = 2 }) -- a busy spot asks for another
  h.run(h.last("/api/paint/paintings/p1/hang").done, {}, 200)
  eq(h.last("paint_refresh").to, "room"); eq(h.self.open, false)

  h = studio_harness(844, 390, studio_view())
  h.tap("Sunny Pot"); ok(h.tap("Take it down"))
  local down = h.last("/api/paint/paintings/h1/hang")
  eq(down.body.takeDown, true)
  down.done({}, 200); eq(h.last("paint_refresh").to, "room")
  h.redraw(); h.tap("Sunny Pot"); h.tap("See it in my room")
  eq(h.last("paint_show").m.id, "h1"); eq(h.self.open, false)

  h = studio_harness(390, 844, studio_view())
  h.tap("Golden Field"); ok(h.tap("Sell to Sothebys"))
  eq(h.last("open").to, "bootstrap:/auction#auction"); eq(h.last("open").m.painting, "p1")
  h.state.view.portfolio = {}
  h.send("studio_refresh")
  h.redraw(); eq(h.self.studio.sheet, nil, "the sold painting's sheet is gone")
end)

test("a painting on the wall opens by itself, and closing it leaves the studio shut", function()
  local h = studio_harness(390, 844, studio_view())
  h.tap("Close"); eq(h.self.open, false)
  local loads = h.loads or 0
  h.send("look", { memberId = "m", id = "h1", title = "Sunny Pot" }, "room")
  local shown = h.redraw()
  ok(h.self.open); ok(shown:find("Sunny Pot", 1, true)); eq(h.self.big.asked.h1, "finished")
  for _, word in ipairs({ "My Studio", "New painting", "Finished", "See it in my room", "Sell to Sothebys", "Take it down" }) do
    ok(not shown:find(word, 1, true), word)
  end
  ok(h.tap("Close")); eq(h.self.open, false); eq(h.self.look, nil); eq(h.loads or 0, loads, "the studio is never fetched")
  h.send("open", { memberId = "m" }, "room")
  ok(h.redraw():find("My Studio", 1, true), "the easel still opens the studio")
end)

test("my studio: away from the room, hanging goes home first", function()
  local session = {}
  local h = studio_harness(390, 844, studio_view(), { session = session, open = { memberId = "m", from_room = false } })
  h.tap("Golden Field"); h.tap("Hang in my room")
  eq(session.paint_errand.hang, "p1"); eq(h.last("go_home").to, "bootstrap:/home#home"); eq(h.self.open, false)
  h.send("hang_here", { id = "p1" }, "my-room")
  eq(h.last("paint_wall").to, "my-room")
end)

test("my studio: what was finished since the last look is new until it is opened", function()
  local h = studio_harness(390, 844, studio_view())
  eq(next(h.self.studio.new), nil); ok(h.saved.m.p1)
  local again = studio_harness(390, 844, studio_view({ portfolio = { { id = "p9", title = "Fresh" }, { id = "p1" } } }), { saved = h.saved })
  eq(again.self.studio.new.p9, true); eq(again.self.studio.new.p1, nil)
  again.tap("Fresh")
  eq(again.self.studio.new.p9, nil); eq(again.saved.m.p9, true)
end)

test("my studio: hung paintings count toward the 24", function()
  local full = {}
  for i = 1, 23 do full[i] = { id = "p" .. i, title = "P" .. i } end
  local h = studio_harness(390, 844, studio_view({ portfolio = full }))
  ok(h.redraw():find("24 / 24", 1, true))
end)

test("my studio: a guest is asked to sign up for more", function()
  local h = studio_harness(390, 844, { canvases = { gallery2 = 0 }, active = {}, portfolio = {}, hung = {} }, { open = { memberId = "practice", practice = true } })
  local shown = h.redraw()
  ok(shown:find("Sign up to get more canvases", 1, true)); ok(not shown:find("/ 24", 1, true))
  h.tap("Sign up"); eq(h.last("open").m.sheet, "account")
end)

test("my studio: a failed load can be tried again", function()
  local h = studio_harness(390, 844, {})
  h.state.notice = "unauthorized"
  ok(h.redraw():find("Sign in again to paint.", 1, true))
  local opened
  h.state.open = function(_, done) opened = done end
  ok(h.tap("Try again")); eq(h.self.loading, true)
  h.state.view = studio_view()
  h.run(opened, true)
  eq(h.self.loading, false); ok(h.redraw():find("Finished", 1, true))
end)

-- A member who never had Ochre's free kit owns no canvas, paint or mixed colour: opening the easel must leave
-- them able to paint.
local function fresh_member()
  local sent = {}
  local state = State.new({ load = function() return {} end, save = function() end, redraw = function() end,
    request = function(method, path, body, done) sent[#sent + 1] = { method = method, path = path, body = body, done = done } end })
  state:set_member("friend")
  return state, sent
end

test("easel: a member without the starter kit gets it on opening, and can then paint", function()
  local state, sent = fresh_member()
  local result
  state:open(function(ok_, kit) result = { ok_, kit } end)
  sent[1].done(200, { tubes = {}, canvases = {}, pots = {}, active = {}, starterKitClaimed = false })
  eq(sent[2].method, "POST"); eq(sent[2].path, "/api/paint/starter-kit"); eq(result, nil)
  sent[2].done(200, {})
  eq(sent[3].path, "/api/paint")
  local tubes = { ["0"] = 5, ["1"] = 5, ["2"] = 5, ["3"] = 5, ["4"] = 5 }
  sent[3].done(200, { tubes = tubes, canvases = { postcard2 = 1 }, pots = {}, active = {}, starterKitClaimed = true })
  eq(result[1], true); eq(result[2], true); eq(state.view.canvases.postcard2, 1)
  state:create("postcard2", function() end)
  sent[4].done(201, { paintingId = "first", state = { pots = {}, tubes = tubes } })
  sent[5].done(200, { painting = { canvasId = "postcard2", status = "active" }, batches = {} })
  eq(next(state.pots), nil) -- so the easel opens the mixing table
  state.pots = State.wells({ ["0"] = { recipe = { { 0, 1 } } } })
  ok(state:add({ well = 0, brush = 0, t = 0, points = { { 8, 9 } } }), "the first stroke is taken")
end)

test("easel: the kit is asked for once, and a refused one never leaves the easel waiting", function()
  local state, sent = fresh_member()
  local calls = 0
  state:open(function() calls = calls + 1 end)
  sent[1].done(200, { starterKitClaimed = true })
  eq(#sent, 1); eq(calls, 1)
  state:open(function() calls = calls + 1 end)
  sent[2].done(200, { starterKitClaimed = false })
  sent[3].done(429, { error = "slow_down" })
  eq(calls, 2); eq(#sent, 3)
  state:open(function() calls = calls + 1 end)
  sent[4].done(0)
  eq(calls, 3); eq(state.notice, "offline")
end)

test("paint easel: a mix is in the palette at once, survives other answers, and strokes wait for it", function()
  local sent = {}
  local state = State.new({ load = function() end, save = function() end, redraw = function() end,
    request = function(method, path, body, done) sent[#sent + 1] = { path = path, body = body, done = done } end })
  state:set_member("m")
  state.id, state.canvas, state.seq, state.bytes, state.undo_floor, state.idle = "p", State.CANVASES.gallery2, 0, 0, 0, 0
  state.view = { tubes = { ["0"] = 1, ["1"] = 1 } }
  state:mix(0, { { 0, 1 } })
  state:mix(1, { { 1, 1 } })
  eq(#sent, 1); eq(sent[1].path, "/api/paint/pots/mix"); eq(state.pots[2].recipe[1][1], 1)
  ok(state:add({ well = 1, brush = 3, t = 5, points = { { 1, 1 }, { 4, 4 } } }))
  local saved = false
  state:flush(function() saved = true end)
  eq(#sent, 1, "no strokes before the server has the wells")
  sent[1].done(200, { pots = { ["0"] = { recipe = { { 0, 1 } } } } })
  eq(state.pots[2].recipe[1][1], 1, "the mix still on its way stays")
  eq(#sent, 2)
  sent[2].done(200, { pots = { ["0"] = { recipe = { { 0, 1 } } }, ["1"] = { recipe = { { 1, 1 } } } } })
  eq(sent[3].path, "/api/paint/paintings/p/strokes")
  sent[3].done(200, { seq = 1, pots = { ["1"] = { recipe = { { 1, 1 } } } } })
  ok(saved)
  state:mix(2, { { 0, 2 } })
  sent[4].done(0, {})
  eq(state.pots[3], nil); eq(state.notice, "offline")
end)
