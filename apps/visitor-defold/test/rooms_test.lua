-- main/rooms.script: Session.leave() posts the false sentinel, and a following Session.enter() of the
-- same room must unload then load it again (the arranger's Publish reloads the hall like the web reloads
-- the page). The controller once indexed that sentinel for its door breadcrumb, aborted the message and
-- stayed busy, so the hall never came back. The script needs Defold's msg/hash, stubbed here.
package.path = "./?.lua;" .. package.path

local function with_controller(fn)
  local names = { "main.session", "lua.route", "lua.wheel" }
  local saved = {}
  for _, name in ipairs(names) do
    saved[name] = package.loaded[name]
    package.loaded[name] = nil
  end
  -- main/session.lua reads sys.get_config_int at load; only gen and hooks are used by the controller.
  -- A test-hook build starts on the hall (a release native app now starts on the landing page).
  package.loaded["main.session"] = { gen = 0, hooks = true }
  local session = package.loaded["main.session"]

  local posts = {}
  local env = setmetatable({}, { __index = _G })
  env.html5 = nil
  env.sys = { get_config_int = function() return 0 end }
  env.hash = function(s) return "hash:" .. s end
  env.msg = {
    url = function(url) return url end,
    post = function(url, id, message) posts[#posts + 1] = { url = url, id = id, message = message } end,
  }
  local chunk = assert(loadfile("main/rooms.script"))
  setfenv(chunk, env)
  chunk()

  local ok, err = pcall(fn, env, posts, session)
  for _, name in ipairs(names) do package.loaded[name] = saved[name] end
  if not ok then error(err, 0) end
end

local function find(posts, id)
  for i = #posts, 1, -1 do if posts[i].id == id then return posts[i] end end
  return nil
end

local function clear(posts)
  for i = #posts, 1, -1 do posts[i] = nil end
end

test("rooms: leave then enter the same room unloads and loads it again", function()
  with_controller(function(env, posts, session)
    local self = {}
    env.init(self)
    -- The boot's hall.
    env.on_message(self, "hash:enter", find(posts, "enter").message, "#")
    env.on_message(self, "hash:proxy_loaded", {}, "#hall")
    env.update(self, 1 / 60)
    eq(self.room, "hall")
    eq(self.busy, false)

    -- Session.leave(): the false sentinel must not be indexed, and must unload the hall.
    clear(posts)
    local left, err = pcall(env.on_message, self, "hash:enter", {}, "#")
    ok(left, "Session.leave() aborted the controller: " .. tostring(err))
    -- The HUD dip (or its fallback) lets the unload start.
    env.update(self, 1)
    eq(find(posts, "unload") and find(posts, "unload").url, "#hall")
    eq(self.busy, true)

    env.on_message(self, "hash:proxy_unloaded", {}, "#hall")
    env.update(self, 1 / 60)
    eq(self.room, nil)
    eq(self.busy, false)

    -- Session.enter("hall") straight after the leave: the same place is loaded again, not dropped.
    clear(posts)
    session.enter("hall")
    env.on_message(self, "hash:enter", find(posts, "enter").message, "#")
    eq(find(posts, "async_load") and find(posts, "async_load").url, "#hall")
    env.on_message(self, "hash:proxy_loaded", {}, "#hall")
    env.update(self, 1 / 60)
    eq(self.room, "hall")
  end)
end)

test("rooms: a linked hall room is for the first hall only", function()
  with_controller(function(env, posts, session)
    local Route = require "lua.route"
    local initial = Route.initial
    Route.initial = function() return { room = "hall", hall_room = "gift" } end
    local self = {}
    env.init(self)
    Route.initial = initial
    eq(session.hall_room, "gift")
    env.on_message(self, "hash:enter", find(posts, "enter").message, "#")
    eq(session.hall_room, "gift", "still there for the hall being loaded, which takes it")
    env.on_message(self, "hash:proxy_loaded", {}, "#hall")
    env.update(self, 1 / 60)
    -- A trip to a hall room that is given up for another place is forgotten.
    session.hall_room = "blue"
    env.on_message(self, "hash:enter", { room = "atelier" }, "#")
    env.update(self, 1)
    env.on_message(self, "hash:proxy_unloaded", {}, "#hall")
    eq(find(posts, "async_load").url, "#atelier")
    eq(session.hall_room, nil)
  end)
end)
