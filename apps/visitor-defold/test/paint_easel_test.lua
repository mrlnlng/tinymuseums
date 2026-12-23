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

-- The "Your easels" sheet (main/paint/easel.gui_script draw_portfolio) played off-engine with a stand-in gui.
local function sheet_harness(W, H, view)
  local V = {}
  V.__index = V
  local function vec(x, y, z, w) return setmetatable({ x = x or 0, y = y or 0, z = z or 0, w = w or 0 }, V) end
  local h = { texts = {}, posts = {}, created = {}, resumed = {} }
  local function node(text) return { text = text, children = {} } end
  local gui = setmetatable({
    PIVOT_N = 1, PIVOT_NW = 2,
    new_box_node = function() return node() end,
    new_pie_node = function() return node() end,
    new_text_node = function(_, s) local n = node(s); h.texts[#h.texts + 1] = s; return n end,
    get_font_resource = function() return 0 end,
  }, { __index = function() return function() end end })
  local stubs = { "main.account", "main.session", "main.site", "lua.net", "lua.screen", "lua.overlays", "lua.paint_strokes",
    "lua.paint_mix", "lua.demo_paint", "main.paint.canvas", "main.paint.thumbs" }
  local saved = {}
  for _, n in ipairs(stubs) do saved[n] = package.loaded[n] end
  package.loaded["main.account"] = { version = 1 }
  package.loaded["main.session"] = {}
  package.loaded["main.site"] = {}
  package.loaded["lua.net"] = {}
  package.loaded["lua.screen"] = { ui_live = function() return { css_w = W, css_h = H, css = 1, left = 0, top = H } end, press = function() end }
  package.loaded["lua.overlays"] = { set = function() end }
  package.loaded["lua.paint_strokes"] = {}
  package.loaded["lua.paint_mix"] = {}
  package.loaded["lua.demo_paint"] = {}
  package.loaded["main.paint.canvas"] = {}
  package.loaded["main.paint.thumbs"] = {}
  package.loaded["main.paint.ui"] = nil
  local env = setmetatable({}, { __index = _G })
  env.gui, env.html5 = gui, nil
  env.vmath = { vector3 = vec, vector4 = vec }
  env.msg = { post = function(to, id, m) h.posts[#h.posts + 1] = { to = to, id = id, m = m } end }
  env.hash = function(s) return s end
  env.sys = { get_save_file = function() return "x" end }
  env.resource = { get_text_metrics = function(_, s) return { width = #s * 16 } end }
  env.socket = { gettime = function() return 0 end }
  local chunk = assert(loadfile("main/paint/easel.gui_script"))
  setfenv(chunk, env)
  chunk()
  package.loaded["main.paint.ui"], package.loaded["lua.paint_tools"] = nil, nil
  for _, n in ipairs(stubs) do package.loaded[n] = saved[n] end
  local state = { view = view, update = function() end, set_member = function() end, notice = nil,
    resume = function(_, id) h.resumed[#h.resumed + 1] = id end,
    create = function(_, size) h.created[#h.created + 1] = size end,
    request = function(_, method, path, body) h.posts[#h.posts + 1] = { method = method, path = path, body = body } end }
  local self = { open = true, dirty = true, portfolio = true, state = state, root = node(), background = node(), clip = node(),
    account = 1, buttons = {},
    thumbs = { asked = {}, update = function() end, clear = function() end,
      texture = function(t, id, _, finished) t.asked[id] = finished and "finished" or "strokes" end } }
  function h.redraw()
    local keep = { gui = _G.gui, vmath = _G.vmath, resource = _G.resource, hash = _G.hash }
    _G.gui, _G.vmath, _G.resource, _G.hash = gui, env.vmath, env.resource, env.hash
    package.loaded["main.paint.ui"] = nil
    local good, err = pcall(env.update, self, 0)
    _G.gui, _G.vmath, _G.resource, _G.hash = keep.gui, keep.vmath, keep.resource, keep.hash
    if not good then error(err, 0) end
  end
  h.redraw()
  function h.tap(label)
    for _, b in ipairs(self.buttons) do
      if b.label == label and b.action then b.action(); return b end
    end
  end
  function h.labels()
    local out = {}
    for _, b in ipairs(self.buttons) do out[#out + 1] = b.label or "?" end
    return out
  end
  h.self, h.env = self, env
  return h
end

local sheet_view = {
  slots = { total = 3, used = 1 }, canvases = { gallery2 = 1 },
  active = { { id = "a1", canvasId = "postcard2" } },
  hung = { { id = "h1", canvasId = "postcard2", title = "Sunny Pot" } },
  portfolio = { { id = "p1", canvasId = "postcard2", title = "Golden Field" }, { id = "p2", canvasId = "postcard2" } },
}

test("easels sheet shows the strip, the cards, the free easel and the price row", function()
  local h = sheet_harness(390, 844, sheet_view)
  local shown = table.concat(h.texts, "|")
  for _, word in ipairs({ "YOUR EASELS", "1 of 3 in use", "Easels 1/3", "On the easel", "No easel needed", "A free easel",
    "1 blank canvas", "Want another easel? The 4th costs", "300", "Portfolio", "2 / 24", "Golden Field" }) do
    ok(shown:find(word, 1, true), word)
  end
  for _, label in ipairs({ "Continue", "Take down", "Start", "At Ochre's" }) do
    local found = false
    for _, l in ipairs(h.labels()) do if l == label then found = true end end
    ok(found, label)
  end
  ok(shown:find("Hang in room", 1, true))
  eq(h.self.thumbs.asked.a1, "strokes"); eq(h.self.thumbs.asked.h1, "finished"); eq(h.self.thumbs.asked.p1, "finished")
  ok(not shown:find("Auction", 1, true))
end)

test("easels sheet keeps every action and every tap target is at least 44px", function()
  local h = sheet_harness(390, 844, sheet_view)
  for _, b in ipairs(h.self.buttons) do
    if b.label == "Continue" or b.label == "Take down" or b.label == "Start" or b.label == "Hang in room" then
      ok(b.h >= 44, b.label)
    end
  end
  h.tap("Continue")
  eq(h.resumed[1], "a1")
  ok(h.self.portfolio == false)
  h = sheet_harness(390, 844, sheet_view)
  h.tap("Take down")
  eq(h.posts[#h.posts].path, "/api/paint/paintings/h1/hang")
  h = sheet_harness(390, 844, sheet_view)
  h.tap("Start")
  eq(h.created[1], "gallery2")
  h = sheet_harness(390, 844, sheet_view)
  h.tap("At Ochre's")
  eq(h.posts[#h.posts].m.page, "easels")
end)

test("easels sheet fits the sideways phone and hangs only a picked portfolio painting", function()
  local h = sheet_harness(757, 283, sheet_view)
  ok(#h.texts > 10)
  ok(not h.tap("Hang in room"))
  h.self.portfolio_pick = "p1"
  h.self.dirty = true
  h.redraw()
  ok(h.tap("Hang in room"))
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
  sent[1].done(200, { tubes = {}, canvases = {}, pots = {}, active = {}, slots = { total = 2, used = 0 }, starterKitClaimed = false })
  eq(sent[2].method, "POST"); eq(sent[2].path, "/api/paint/starter-kit"); eq(result, nil)
  sent[2].done(200, { easelSlots = 2 })
  eq(sent[3].path, "/api/paint")
  local tubes = { ["0"] = 5, ["1"] = 5, ["2"] = 5, ["3"] = 5, ["4"] = 5 }
  sent[3].done(200, { tubes = tubes, canvases = { postcard2 = 1 }, pots = {}, active = {}, slots = { total = 2, used = 0 }, starterKitClaimed = true })
  eq(result[1], true); eq(result[2], true); eq(state.view.canvases.postcard2, 1); eq(state.view.slots.total, 2)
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
  sent[1].done(200, { slots = {}, starterKitClaimed = true })
  eq(#sent, 1); eq(calls, 1)
  state:open(function() calls = calls + 1 end)
  sent[2].done(200, { slots = {}, starterKitClaimed = false })
  sent[3].done(429, { error = "slow_down" })
  eq(calls, 2); eq(#sent, 3)
  state:open(function() calls = calls + 1 end)
  sent[4].done(0)
  eq(calls, 3); eq(state.notice, "offline")
end)

test("easel: with no canvas left the blank easel leads to Ochre's, and a failed load can be tried again", function()
  State.shop_ready = true
  local h = sheet_harness(390, 844, { slots = { total = 2, used = 0 }, canvases = {}, active = {}, hung = {} })
  h.self.portfolio, h.self.easels, h.self.dirty = false, true, true
  h.redraw()
  ok(h.tap("Get a canvas"))
  eq(h.posts[#h.posts].to, "bootstrap:/paintshop#paintshop")
  State.shop_ready = nil
  h = sheet_harness(390, 844, {})
  h.self.portfolio, h.self.easels, h.self.dirty, h.self.state.notice = false, true, true, "unauthorized"
  h.redraw()
  ok(table.concat(h.texts, "|"):find("Sign in again to paint.", 1, true))
  local opened
  h.self.state.open = function(_, done) opened = done end
  ok(h.tap("Try again")); ok(opened); eq(h.self.loading, true)
  opened(true)
  eq(h.self.loading, false)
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
