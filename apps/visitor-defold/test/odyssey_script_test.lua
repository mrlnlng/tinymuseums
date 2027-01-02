-- main/odyssey/odyssey.gui_script played off-engine: a small stand-in for Defold's gui, vmath, msg and sys
-- records the nodes the script makes, so a test can tap what is drawn, play a run with the keys, pause it and
-- leave it, and read the words on screen. It checks the script's own logic (what shows, what a tap does, what
-- is claimed), not how it looks: that still needs a real build.
package.path = "./?.lua;" .. package.path

local Odyssey = require "lua.odyssey"

local V = {}
V.__index = V
local function vec(x, y, z, w) return setmetatable({ x = x or 0, y = y or 0, z = z or 0, w = w or 0 }, V) end
V.__mul = function(a, b)
  if type(a) == "number" then a, b = b, a end
  return vec(a.x * b, a.y * b, a.z * b, a.w * b)
end
V.__div = function(a, b) return vec(a.x / b, a.y / b, a.z / b, a.w / b) end
V.__add = function(a, b) return vec(a.x + b.x, a.y + b.y, a.z + b.z, a.w + b.w) end
V.__sub = function(a, b) return vec(a.x - b.x, a.y - b.y, a.z - b.z, a.w - b.w) end

-- Loads the script into a fresh environment. W x H is the window in CSS px (a phone held sideways by default).
local function harness(W, H)
  W, H = W or 667, H or 375
  local h = { posts = {}, probes = {}, clock = 100, nodes = {} }
  local names = { "lua.screen", "lua.wardrobe", "lua.owned", "main.session", "lua.overlays" }
  local saved = {}
  for _, n in ipairs(names) do saved[n] = package.loaded[n] end
  package.loaded["lua.screen"] = { live = function() return { css_w = W, css_h = H, css = 1, left = 0, top = 0 } end }
  package.loaded["lua.wardrobe"] = { look_of = function() return { kind = "bunny" } end }
  package.loaded["lua.owned"] = { owned_look = function(look) return look end }
  package.loaded["main.session"] = { hooks = true }
  package.loaded["lua.overlays"] = nil
  h.restore = function() for _, n in ipairs(names) do package.loaded[n] = saved[n] end end

  local function node(kind, pos, size, txt)
    local n = { kind = kind, pos = pos or vec(), size = size or vec(), scale = vec(1, 1, 1), enabled = true,
      visible = true, text = txt, color = vec(1, 1, 1, 1), children = {} }
    h.nodes[#h.nodes + 1] = n
    return n
  end
  local function live(n)
    assert(type(n) == "table" and n.kind, "not a node")
    assert(not n.deleted, "used a deleted node")
    return n
  end
  local function del(n)
    n.deleted = true
    for _, c in ipairs(n.children) do del(c) end
  end
  local gui = setmetatable({
    PIVOT_NW = "nw", PIVOT_CENTER = "c", PIVOT_S = "s", SIZE_MODE_MANUAL = 0,
    EASING_INOUTSINE = 1, EASING_OUTQUAD = 2, EASING_INQUAD = 3, EASING_OUTBACK = 4,
    PLAYBACK_LOOP_PINGPONG = 1, PLAYBACK_ONCE_PINGPONG = 2,
    new_box_node = function(pos, size) return node("box", pos, size) end,
    new_text_node = function(pos, s) return node("text", pos, nil, s) end,
    set_parent = function(n, p)
      live(n)
      if n.parent then
        for i, c in ipairs(n.parent.children) do if c == n then table.remove(n.parent.children, i); break end end
      end
      n.parent = p and live(p) or nil
      if p then p.children[#p.children + 1] = n end
    end,
    delete_node = function(n) live(n); del(n) end,
    set_enabled = function(n, on) live(n).enabled = on and true or false end,
    set_visible = function(n, on) live(n).visible = on end,
    set_text = function(n, s) live(n).text = s end,
    set_position = function(n, p) live(n).pos = p end,
    get_position = function(n) return live(n).pos end,
    set_size = function(n, s) live(n).size = s end,
    set_scale = function(n, s) live(n).scale = s end,
    get_scale = function(n) return live(n).scale end,
    set_color = function(n, c) live(n).color = c end,
    set_alpha = function(n, a) live(n).alpha = a end,
    animate = function(n) live(n) end,
    set_render_order = function() end,
  }, { __index = function() return function(n) if type(n) == "table" and n.kind then live(n) end end end })

  local env = setmetatable({}, { __index = _G })
  env.gui = gui
  env.vmath = { vector3 = function(x, y, z) return vec(x, y, z) end, vector4 = function(x, y, z, w) return vec(x, y, z, w) end }
  local dobo = setfenv(assert(loadfile("main/ui_kit/dobo.lua")), env)()
  env.require = function(name)
    if name == "main.ui_kit.dobo" then return dobo end
    if name == "main.probe" then return setfenv(assert(loadfile("main/probe.lua")), env)() end
    if name == "main.site" then return { base = function() end } end -- no server: the leaderboard stays away
    return require(name)
  end
  env.msg = { post = function(to, id, m) h.posts[#h.posts + 1] = { to = to, id = id, m = m or {} } end }
  env.hash = function(s) return s end
  env.resource = { get_text_metrics = function(_, s) return { width = #s * 16, height = 24 } end }
  env.sys = { get_save_file = function() return "odyssey-save" end, load = function() return h.saved or {} end, save = function(_, data) h.saved = data end }
  env.socket = { gettime = function() return h.clock end }
  env.html5 = nil
  env.print = function(line) h.probes[#h.probes + 1] = line end
  local chunk = assert(loadfile("main/odyssey/odyssey.gui_script"))
  setfenv(chunk, env)
  chunk()
  h.env, h.self = env, {}

  function h.shown(n)
    while n do
      if n.deleted or not n.enabled then return false end
      n = n.parent
    end
    return true
  end
  -- The words on screen now.
  function h.texts()
    local out = {}
    for _, n in ipairs(h.nodes) do if n.kind == "text" and n.text and h.shown(n) then out[#out + 1] = n.text end end
    return table.concat(out, " | ")
  end
  function h.frame(dt)
    dt = dt or 1 / 60
    h.clock = h.clock + dt
    env.update(h.self, dt)
  end
  function h.run(seconds) for _ = 1, math.floor(seconds * 60 + 0.5) do h.frame() end end
  function h.key(id) env.on_input(h.self, id, { pressed = true }) end
  -- A tap at CSS px (x, y), through the stretched 390x844 action point the script reads.
  function h.tap(x, y)
    local a = { x = x * 390 / W, y = (H - y) * 844 / H }
    env.on_input(h.self, "press", { pressed = true, x = a.x, y = a.y })
    env.on_input(h.self, "press", { released = true, x = a.x, y = a.y })
  end
  -- Taps what the script lists under that label (its hit list, as tools/lab-odyssey.mjs reads it).
  function h.press(label)
    for _, list in ipairs({ h.self.ui_hits or {}, h.self.hud_hits or {} }) do
      for _, hit in ipairs(list) do
        if hit.label == label then
          local at = h.self.up and h.self.up.screen or { x = 0, y = 0 }
          h.tap(at.x + hit.r.x + hit.r.w / 2, at.y + hit.r.y + hit.r.h / 2)
          return true
        end
      end
    end
    error("nothing to tap labelled " .. label .. " in phase " .. h.self.game.phase)
  end
  function h.turn() W, H = H, W; h.frame() end
  function h.labels()
    local out = {}
    for _, list in ipairs({ h.self.ui_hits or {}, h.self.hud_hits or {} }) do
      for _, hit in ipairs(list) do out[hit.label] = true end
    end
    return out
  end
  function h.posted(id)
    for _, p in ipairs(h.posts) do if p.id == id then return p end end
  end
  function h.probed(prefix)
    for _, l in ipairs(h.probes) do if l:sub(1, #prefix) == prefix then return l end end
  end
  return h
end

local function with(fn, W, H)
  local h = harness(W, H)
  local okay, err = pcall(fn, h)
  h.restore()
  if not okay then error(err, 0) end
end

-- Opens the game and sails into the sea.
local function sailing(h)
  h.env.init(h.self)
  h.run(0.3)
  h.press("start")
  h.press("tutorial_close")
  h.press("start")
  h.run(Odyssey.INTRO.total + 0.2)
  eq(h.self.game.phase, "playing")
end

test("odyssey script: the beach has a plain way back to the museum as well as START SAILING", function()
  with(function(h)
    h.env.init(h.self)
    h.run(0.3)
    local words = h.texts()
    ok(words:find("START SAILING", 1, true)); ok(words:find("Back to museum", 1, true))
    local l = h.labels(); ok(l.start); ok(l.museum); ok(l.close, "the round button is the way out on the beach")
    h.press("museum")
    ok(h.self.closing, "the game closes")
    ok(h.posted("close"), "and asks the loader to unload it")
    eq(h.posted("earn"), nil, "nothing to pay from the beach")
  end)
end)

test("odyssey script: first sail teaches three tips before the run and saves completion", function()
  with(function(h)
    h.saved = { best_points = 123 }
    h.env.init(h.self)
    h.press("start")
    ok(h.texts():find("Swipe up & down", 1, true))
    eq(h.labels().museum, nil)
    eq(h.labels().close, nil)
    h.press("tutorial_next")
    ok(h.texts():find("ride a new wave!", 1, true))
    h.key("up")
    h.run(2)
    eq(h.self.game.phase, "home")
    eq(h.self.game.elapsed, 0)
    h.key("enter")
    ok(h.texts():find("Catch the stars!", 1, true))
    h.press("tutorial_next")
    ok(h.texts():find("Rock ahead!", 1, true))
    h.press("tutorial_next")
    eq(h.self.game.phase, "intro")
    eq(h.saved.tutorial_seen, true)
    eq(h.saved.best_points, 123)

    h.env.final(h.self)
    h.self = {}
    h.env.init(h.self)
    h.press("how_to_play")
    h.press("tutorial_next")
    h.press("tutorial_close")
    eq(h.self.game.phase, "intro")
    h.env.final(h.self)
    h.self = {}
    h.env.init(h.self)
    h.press("start")
    eq(h.self.game.phase, "intro")
  end)
end)

test("odyssey script: during a run the round button pauses; the pause card goes on or goes back to the museum", function()
  with(function(h)
    sailing(h)
    h.run(3)
    ok(h.labels().pause, "a pause button while sailing")
    ok(h.texts():find("Stamps 0 · next in", 1, true), "the stamp meter under the points")
    h.press("pause")
    ok(h.self.game.paused)
    local words = h.texts()
    ok(words:find("Paused", 1, true)); ok(words:find("Keep sailing", 1, true)); ok(words:find("Back to museum", 1, true))
    local t = h.self.game.elapsed
    h.run(2)
    eq(h.self.game.elapsed, t, "the clock stops")
    h.key("up"); h.key("jump"); h.key("down")
    ok(h.self.game.paused, "steering keys do not resume")
    h.key("enter")
    eq(h.self.game.paused, false, "Enter does")
    h.run(1.5)
    ok(h.self.game.elapsed > t, "and the run goes on")
    h.press("pause")
    h.press("resume")
    eq(h.self.game.paused, false, "so does Keep sailing")
  end)
end)

test("odyssey script: leaving from the pause card ends the run and pays its stamps", function()
  with(function(h)
    sailing(h)
    h.run(1)
    h.self.game.points = 520
    h.press("pause")
    ok(h.texts():find("Leaving now still pays 3 stamps.", 1, true))
    h.press("museum")
    ok(h.self.closing)
    local earn = h.posted("earn")
    ok(earn, "the stamps are claimed"); eq(earn.m.game, "odyssey"); eq(earn.m.score, Odyssey.stamps_for(520))
    ok(h.probed("TM_ODYSSEY left points=520"))
  end)
end)

test("odyssey script: Esc still leaves straight away, mid-run, and pays", function()
  with(function(h)
    sailing(h)
    h.self.game.points = 300
    h.key("back")
    ok(h.self.closing); eq(h.posted("earn").m.score, 2)
  end)
end)

test("odyssey script: the game-over card offers Try again! and Back to museum, after its short lock", function()
  with(function(h)
    sailing(h)
    h.self.game.caught = { star = 9, bottle = 2, chest = 1 }
    h.env.on_message(h.self, "debug", { kind = "game_over" })
    for _ = 1, 120 do h.frame(); if h.self.game.phase == "game_over" then break end end
    eq(h.self.game.phase, "game_over")
    local words = h.texts()
    ok(words:find("Try again!", 1, true)); ok(words:find("Back to museum", 1, true))
    ok(words:find("stamps for your points", 1, true), words)
    ok(words:find("Barnacled chest", 1, true), "the book shows the most valuable find")
    ok(words:find("12 collected", 1, true), "the book counts all finds")
    ok(h.posted("earn"), "the run's stamps are claimed at game over")
    h.press("museum")
    eq(h.self.closing, nil, "the card waits a moment before it takes a tap")
    h.run(1)
    h.press("museum")
    ok(h.self.closing)
  end)
end)

test("odyssey script: Try again! starts a new run that is not paused", function()
  with(function(h)
    sailing(h)
    h.press("pause"); h.key("enter")
    h.run(1)
    h.env.on_message(h.self, "debug", { kind = "game_over" })
    for _ = 1, 120 do h.frame(); if h.self.game.phase == "game_over" then break end end
    h.run(1)
    h.press("retry")
    eq(h.self.game.phase, "playing"); eq(h.self.game.paused, false)
    ok(h.labels().pause)
  end)
end)

test("odyssey script: turning the phone mid-run pauses it, either way round", function()
  with(function(h)
    sailing(h)
    for _ = 1, 2 do
      h.turn()
      ok(h.self.game.paused)
      h.run(1)
      ok(h.self.game.paused, "it stays paused until the player goes on")
      h.press("resume")
      eq(h.self.game.paused, false)
    end
  end)
end)

test("odyssey script: upright, two fingers steer with the big buttons and a press counts once", function()
  with(function(h)
    sailing(h)
    h.run(1)
    local lanes = {}
    h.self.game.lane_change = function(_, dir) lanes[#lanes + 1] = dir; return true end
    local function at(name)
      local r = h.self.up[name]
      return { x = (r.x + r.w / 2) * 390 / 390, y = (664 - r.y - r.h / 2) * 844 / 664, pressed = true }
    end
    local up, down = at("up"), at("down")
    h.env.on_input(h.self, "paint_touch", { touch = { up } })
    h.env.on_input(h.self, "press", up) -- the same finger, reported as the mouse
    h.frame()
    eq(table.concat(lanes, ","), "-1")
    h.env.on_input(h.self, "paint_touch", { touch = { { x = up.x, y = up.y }, down } }) -- the first still down
    h.frame()
    eq(table.concat(lanes, ","), "-1,1")
  end, 390, 664)
end)

test("odyssey script: upright, one tap on Leave leaves a run", function()
  with(function(h)
    sailing(h)
    h.press("close")
    ok(h.posted("close"))
  end, 390, 664)
end)

test("odyssey script: a long run with steering on the keys and swipes never trips the script", function()
  for _, size in ipairs({ { 667, 375 }, { 1280, 720 }, { 1024, 768 }, { 390, 664 } }) do
    with(function(h)
      sailing(h)
      math.randomseed(7)
      for i = 1, 60 * 90 do
        if i % 23 == 0 then h.key(math.random() < 0.5 and "up" or "down") end
        if i % 97 == 0 then
          local x, y = size[1] * 0.6, size[2] * 0.5
          local a = { x = x * 390 / size[1], y = (size[2] - y) * 844 / size[2] }
          h.env.on_input(h.self, "press", { pressed = true, x = a.x, y = a.y })
          h.env.on_input(h.self, nil, { x = a.x, y = a.y + (math.random() < 0.5 and 40 or -40) })
          h.env.on_input(h.self, "press", { released = true, x = a.x, y = a.y })
        end
        if i % 1200 == 0 then h.press("pause"); h.run(0.5); h.key("enter") end
        h.frame()
        if h.self.game.phase ~= "playing" then break end
      end
      ok(h.self.game.phase == "playing" or h.self.game.phase == "game_over")
    end, size[1], size[2])
  end
end)
